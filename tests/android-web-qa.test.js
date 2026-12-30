"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { isAndroidStartUrl, chromeForeground, waitForProbe, staticPath, startCandidateServer } = require("../android/web-qa-core.cjs");

test("only the production Android start URL (not a previous asset or another origin) matches", () => {
  assert.equal(isAndroidStartUrl("https://momentumvelo.app/mercados?source=android"), true);
  for (const value of ["https://momentumvelo.app/mercados", "https://momentumvelo.app/mercados?source=android&activo=NASDAQ:AAPL",
    "https://momentumvelo.app/mercados?source=android&tvwidgetsymbol=AAPL", "https://momentumvelo.app.evil.test/mercados?source=android",
    "https://momentumvelo.app/login?source=android", "not a URL"])
    assert.equal(isAndroidStartUrl(value), false, value);
});

test("Chrome handoff prefers the top resumed activity and rejects first-run and stale Chrome tasks", () => {
  assert.equal(chromeForeground("topResumedActivity=ActivityRecord{ com.android.chrome/.CustomTabActivity}"), true);
  assert.equal(chromeForeground("mResumedActivity: ActivityRecord{ com.android.chrome/.Main}"), true);
  assert.equal(chromeForeground("mResumedActivity: com.android.chrome/.Main\ntopResumedActivity= com.android.launcher/.Launcher"), false);
  assert.equal(chromeForeground("topResumedActivity=com.android.chrome/.FirstRunActivity"), false);
  assert.equal(chromeForeground(""), false);
});

test("bounded polling waits for a delayed handoff instead of failing immediately", async () => {
  let clock = 0, calls = 0;
  const actual = await waitForProbe(() => ++calls >= 3 && "visible", {
    timeout: 2000, interval: 500, now: () => clock, pause: ms => { clock += ms; }
  });
  assert.equal(actual, "visible");
  assert.equal(calls, 3);
  assert.equal(clock, 1000);
});

test("a persistent failure still rejects; unexpected exceptions are not hidden by retries", async () => {
  let clock = 0;
  await assert.rejects(() => waitForProbe(() => false, {
    timeout: 1000, interval: 500, now: () => clock, pause: ms => { clock += ms; }
  }), /timeout/);
  assert.equal(clock, 1000);
  await assert.rejects(() => waitForProbe(() => { throw Error("command failed"); }), /command failed/);
});

test("checkout serving resolves clean public routes without exposing private paths", () => {
  for (const [url, file] of [["/", "index.html"], ["/mercados?source=android", "mercados.html"], ["/login?mode=login", "login.html"], ["/login/index.html","login/index.html"],
    ["/vendor/clerk-es-ES.js", "vendor/clerk-es-ES.js"], ["/icons/icon-192.png", "icons/icon-192.png"]]) assert.equal(staticPath(url), file);
  for (const value of ["/.env", "/.git/config", "/api/auth-config.js", "/node_modules/pkg/index.js", "/android/private/upload-key.jks",
    "/package.json", "/%2e%2e%2f.git/config", "//elsewhere.example/index.html", "/invalid%XX"])
    assert.equal(staticPath(value), null, value);
});

test("candidate loopback server returns actual files, rejects writes, does not simulate authentication", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mv-android-qa-"));
  await fs.writeFile(path.join(dir, "index.html"), '<h1 id="mv-title">Fixture</h1>');
  await fs.writeFile(path.join(dir, "mercados.html"), '<h1 id="markets-title">Mercados</h1>');
  await fs.writeFile(path.join(dir, ".env"), "SECRET=not-exposed");
  const server = await startCandidateServer(dir);
  try {
    let r = await fetch(server.origin + "/mercados?source=android");
    assert.equal(r.status, 200);
    assert.match(await r.text(), /markets-title/);
    assert.match(r.headers.get("cache-control"), /no-store/);
    r = await fetch(server.origin + "/api/auth-config");
    assert.equal(r.status, 503);
    assert.equal((await r.json()).enabled, undefined);
    r = await fetch(server.origin + "/api/advertising");
    assert.deepEqual(await r.json(), { enabled: false });
    assert.equal((await fetch(server.origin + "/.env")).status, 404);
    assert.equal((await fetch(server.origin + "/api/checkout", { method:"POST" })).status, 405);
  } finally { await server.close(); await fs.rm(dir, {recursive:true,force:true}); }
});

test("actual checked-out candidate exposes the controls required by the Android journey", async () => {
  const root = path.join(__dirname, "..");
  const checks = {
    "index.html": [/id="mv-title"/, /class="mv-neon-button" href="\/mercados"/, /data-auth-link/, /class="mv-tool-grid/, /href="\/radar"/, /href="\/practica"/, /href="\/comparar"/],
    "mercados.html": [/id="markets-title"/, /id="global-search"/, /id="global-assets"/, /id="quote-title"/, /id="market-note"/],
    "radar.html": [/id="radar-title"/], "practica.html": [/id="practice-title"/], "comparar.html": [/id="compare-title"/],
    "login.html": [/data-auth-connection/, /data-auth-retry hidden/, /data-auth-view/, /class="auth-back"/]
  };
  for (const [file, patterns] of Object.entries(checks)) {
    const content = await fs.readFile(path.join(root, file), "utf8");
    for (const pattern of patterns) assert.match(content, pattern, file);
  }
});
