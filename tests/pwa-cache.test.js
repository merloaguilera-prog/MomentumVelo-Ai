const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "../service-worker.js"), "utf8");

function worker() {
  const listeners = {}, writes = [], reads = [];
  const cache = {
    addAll: async paths => { reads.push(...paths); },
    put: async (...args) => {
      if (state.writeError) throw new Error("cache full");
      writes.push(args);
    },
    match: async key => state.missing.has(key) ? undefined : ({ saved: key })
  };
  const state = { offline: false, openError: false, writeError: false, missing: new Set(), cache, listeners, writes, reads };
  vm.runInNewContext(source, { URL,
    self: { location: { origin: "https://momentumvelo.app" }, clients: { claim: async () => {} },
      addEventListener: (name, listener) => { listeners[name] = listener; } },
    caches: { open: async () => {
      if (state.openError) throw new Error("cache unavailable");
      return cache;
    }, keys: async () => [], delete: async () => {} },
    fetch: async () => {
      if (state.offline) throw new Error("offline");
      return { ok: true, type: "basic", fresh: true, clone: () => ({ copied: true }) };
    }
  });
  state.request = (url, method = "GET", mode = "navigate") => {
    let result;
    listeners.fetch({ request: { url, method, mode }, respondWith: value => { result = value; } });
    return result;
  };
  return state;
}

test("offline installation only stores existing public pages and their assets", async () => {
  const state = worker();
  let installation;
  state.listeners.install({ waitUntil: operation => { installation = operation; } });
  await installation;
  for (const url of state.reads) {
    const local = path.join(__dirname, "..", url);
    assert.ok(fs.existsSync(local) || fs.existsSync(local + ".html"), url);
    assert.doesNotMatch(url, /\/api\/|login|checkout|success|auth-provider/);
  }
  for (const name of ["mercados", "radar", "practica", "comparar"]) {
    const html = fs.readFileSync(path.join(__dirname, `../${name}.html`), "utf8");
    for (const asset of html.matchAll(/(?:src|href)="(\/[^"?#]+\.(?:js|css))[^"\s]*"/g)) {
      assert.ok(state.reads.includes(asset[1]), `${name}: ${asset[1]}`);
    }
  }
});

test("identity, payment, API and third-party requests never use the public offline cache", () => {
  const state = worker();
  for (const url of ["/api/auth-config", "/api/subscription?session_id=private", "/api/checkout",
    "/__clerk/v1/client", "/login", "/success?session_id=private", "/auth-provider.js"]) {
    assert.equal(state.request("https://momentumvelo.app" + url), undefined, url);
  }
  assert.equal(state.request("https://www.tradingview-widget.com/mercados"), undefined);
  assert.equal(state.request("https://momentumvelo.app/mercados", "POST"), undefined);
  assert.equal(state.writes.length, 0);
});

test("an offline public page can reopen without reusing a quote or account response", async () => {
  const state = worker();
  await state.request("https://momentumvelo.app/mercados?source=android");
  assert.equal(state.writes[0][0], "/mercados");
  state.offline = true;
  const response = await state.request("https://momentumvelo.app/mercados?source=android");
  assert.equal(response.saved, "/mercados");
  assert.equal(state.request("https://momentumvelo.app/api/subscription"), undefined);
});

test("unavailable cache storage cannot block a successful network response", async () => {
  const state = worker();
  state.openError = true;
  const response = await state.request("https://momentumvelo.app/mercados");
  assert.equal(response.fresh, true);
});

test("a full cache cannot replace a fresh page or script with an older saved response", async () => {
  const state = worker();
  state.writeError = true;
  for (const path of ["/mercados", "/radar.js"]) {
    const response = await state.request("https://momentumvelo.app" + path);
    assert.equal(response.fresh, true, path);
    assert.equal(response.saved, undefined, path);
  }
});

test("home and operations navigation use the offline page without caching their online response", async () => {
  const state = worker();
  for (const path of ["/", "/centro-operaciones"]) {
    const response = await state.request("https://momentumvelo.app" + path);
    assert.equal(response?.fresh, true, path);
  }
  assert.equal(state.writes.length, 0);
  state.offline = true;
  for (const path of ["/", "/centro-operaciones"]) {
    const response = await state.request("https://momentumvelo.app" + path);
    assert.equal(response?.saved, "/offline", path);
  }
  assert.equal(state.request("https://momentumvelo.app/", "GET", "cors"), undefined);
  assert.equal(state.request("https://momentumvelo.app/login"), undefined);
});

test("a missing saved page falls back to the offline document but a missing script never receives HTML", async () => {
  const state = worker();
  state.offline = true;
  state.missing.add("/mercados");
  state.missing.add("/radar.js");
  assert.equal((await state.request("https://momentumvelo.app/mercados")).saved, "/offline");
  await assert.rejects(state.request("https://momentumvelo.app/radar.js", "GET", "cors"), /offline/);
});

test("network and storage failures preserve the network error when no fallback can be read", async () => {
  const state = worker();
  state.offline = true;
  state.openError = true;
  await assert.rejects(state.request("https://momentumvelo.app/mercados"), /offline/);
  state.openError = false;
  state.missing.add("/mercados");
  state.missing.add("/offline");
  await assert.rejects(state.request("https://momentumvelo.app/mercados"), /offline/);
});
