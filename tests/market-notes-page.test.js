const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const catalog = require("../market-catalog");
const route = require("../market-route-core");
const workspace = require("../workspace-core");
const source = fs.readFileSync(require.resolve("../mercados.js"), "utf8");

function page(path, state, data = new Map()) {
  class Element {
    constructor() {
      this.value = ""; this.checked = false; this.hidden = false;
      this.children = []; this.attributes = {}; this.listeners = {}; this.dataset = {};
      const classes = new Set();
      this.classList = { add: value => classes.add(value), remove: value => classes.delete(value), contains: value => classes.has(value) };
    }
    setAttribute(name, value) { this.attributes[name] = value; }
    addEventListener(name, handler) { this.listeners[name] = handler; }
    append(...children) { this.children.push(...children); }
    appendChild(child) { this.append(child); }
    insertBefore(child, before) { this.children.splice(this.children.indexOf(before), 0, child); }
    replaceChildren(...children) { this.children = children; }
    querySelector() { return null; }
    fire(name) { return this.listeners[name]?.(); }
  }
  if (state) data.set(workspace.STORAGE_KEY, JSON.stringify({ ...state, version: 1, pulseMigrated: true }));
  const nodes = new Map(), events = {}, body = new Element();
  const node = selector => {
    if (!nodes.has(selector)) nodes.set(selector, new Element());
    return nodes.get(selector);
  };
  const selector = node("#market-symbol");
  selector.options = catalog.assets.map(asset => ({ value: asset.market, textContent: `${asset.name} · ${asset.market}`, dataset: {} }));
  selector.value = "NASDAQ:NVDA";
  node("#asset-note-link").hidden = true;
  const p = { node, body, data, blocked: false, location: new URL(path, "https://momentumvelo.invalid"), navigations: [] };
  p.location.assign = url => p.navigations.push(url);
  const document = { body, querySelector: node, createElement: () => new Element() };
  const window = {
    location: p.location, MomentumMarketRoute: route, MomentumMarketCatalog: catalog, MomentumWorkspace: workspace,
    history: { replaceState(_state, _title, url) { p.canonical = url; } },
    addEventListener(name, handler) { events[name] = handler; },
    setTimeout: () => 1, clearTimeout() {},
    localStorage: {
      getItem: key => data.get(key) ?? null,
      setItem(key, value) { if (p.blocked) throw new Error("storage full"); data.set(key, value); }
    }
  };
  vm.runInNewContext(source, { window, document, location: p.location });
  p.saved = () => JSON.parse(data.get(workspace.STORAGE_KEY));
  return p;
}

test("the individual note editor belongs to the selected asset and preserves other notes across save and reload", () => {
  const p = page(route.href("NASDAQ:AAPL"), { favorites: ["NASDAQ:AAPL"], notes: { "NASDAQ:AAPL": "Apple anterior", "NASDAQ:TSLA": "Tesla intacta" } });
  assert.equal(p.node("#market-symbol").value, "NASDAQ:AAPL");
  assert.equal(p.node("#workspace-title").textContent, "Mi nota sobre Apple");
  assert.equal(p.node("#asset-note-link").hidden, false);
  assert.equal(p.node("#market-note").value, "Apple anterior");
  p.node("#market-note").value = "Revisar el informe de Apple";
  p.node("#market-note").fire("input");
  assert.deepEqual(p.saved().notes, { "NASDAQ:AAPL": "Revisar el informe de Apple", "NASDAQ:TSLA": "Tesla intacta" });
  const reloaded = page(p.canonical, null, p.data);
  assert.equal(reloaded.node("#market-note").value, "Revisar el informe de Apple");
});

test("opening a saved non-favorite note navigates to that asset and retains the note anchor on reload", () => {
  const p = page("/mercados#seguimiento", { favorites: [], notes: { "NASDAQ:TSLA": "Nota sin favorito" } });
  p.node("#workspace-all-notes").children[0].children[0].fire("click");
  assert.deepEqual(p.navigations, [route.href("NASDAQ:TSLA", "seguimiento")]);
  const opened = page(p.navigations[0], null, p.data);
  assert.equal(opened.canonical, route.href("NASDAQ:TSLA", "seguimiento"));
  assert.equal(opened.node("#market-note").value, "Nota sin favorito");
  assert.equal(opened.node("#market-note-name").textContent, "Tesla");
});

test("removing an individual favorite keeps its note and asset selection", () => {
  const p = page(route.href("NASDAQ:AAPL"), { favorites: ["NASDAQ:AAPL"], notes: { "NASDAQ:AAPL": "Conservar mi nota" } });
  p.node("#market-favorite").fire("click");
  assert.deepEqual(p.saved().favorites, []);
  assert.equal(p.saved().notes["NASDAQ:AAPL"], "Conservar mi nota");
  assert.equal(p.node("#market-note").value, "Conservar mi nota");
  assert.equal(p.node("#market-symbol").value, "NASDAQ:AAPL");
});

test("a failed individual note save keeps the text available for retry without claiming persistence", () => {
  const p = page(route.href("NASDAQ:AAPL"), { favorites: [], notes: {} });
  p.blocked = true;
  p.node("#market-note").value = "Texto que no se debe perder";
  p.node("#market-note").fire("input");
  assert.match(p.node("#workspace-status").textContent, /solo durante esta visita/);
  assert.equal(p.saved().notes["NASDAQ:AAPL"], undefined);
  p.node("#market-retry").fire("click");
  assert.equal(p.node("#market-note").value, "Texto que no se debe perder");
  p.blocked = false;
  p.node("#market-note").fire("input");
  assert.equal(p.saved().notes["NASDAQ:AAPL"], "Texto que no se debe perder");
  assert.match(p.node("#workspace-status").textContent, /Cambios guardados/);
});

test("an unavailable asset has no note shortcut and never edits the default asset's note", () => {
  const p = page("/mercados?activo=BAD:UNKNOWN#seguimiento", { favorites: [], notes: { "NASDAQ:NVDA": "No tocar" } });
  assert.equal(p.body.classList.contains("asset-unavailable"), true);
  assert.equal(p.node("#asset-note-link").hidden, true);
  assert.equal(p.node("#market-note").value, "");
  assert.equal(p.saved().notes["NASDAQ:NVDA"], "No tocar");
  assert.equal(p.canonical, undefined);
});
