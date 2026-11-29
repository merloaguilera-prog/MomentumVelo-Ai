const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../radar-resultados.js"), "utf8");

function page(blocked = false) {
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.value = ""; this.textContent = ""; }
    addEventListener(name, handler) { this.listeners[name] = handler; }
    appendChild(child) { this.children.push(child); }
    append(...children) { this.children.push(...children); }
    replaceChildren() { this.children = []; }
  }
  const nodes = Object.fromEntries(["add", "symbol", "items", "status"].map(id => [id, new Element()]));
  const storage = new Map();
  const state = { nodes, storage, blocked };
  vm.runInNewContext(source, { document: { getElementById: id => nodes[id], createElement: () => new Element() },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem(key, value) { if (state.blocked) throw new Error("storage blocked"); storage.set(key, value); }
    }
  });
  state.add = symbol => { nodes.symbol.value = symbol; nodes.add.listeners.submit({ preventDefault() {} }); };
  return state;
}

test("a failed favorite save keeps the storage warning and the item available for this visit", () => {
  const p = page(true);
  p.add("AAPL");
  assert.match(p.nodes.status.textContent, /no permite guardar/);
  assert.equal(p.nodes.items.children[0].children[0].textContent, "AAPL");
  assert.equal(p.storage.size, 0);
  p.blocked = false;
  p.add("MSFT");
  assert.deepEqual(JSON.parse([...p.storage.values()][0]), ["AAPL", "MSFT"]);
  assert.equal(p.nodes.status.textContent, "MSFT añadido.");
});

test("removing a favorite reports persistence success or failure instead of leaving an old success message", () => {
  for (const blocked of [false, true]) {
    const p = page();
    p.add("AAPL");
    p.blocked = blocked;
    p.nodes.items.children[0].children[1].listeners.click();
    assert.match(p.nodes.status.textContent, blocked ? /no permite guardar/ : /AAPL eliminado/);
    assert.equal(p.nodes.items.children[0].textContent, "Todavía no tienes empresas favoritas.");
    assert.deepEqual(JSON.parse([...p.storage.values()][0]), blocked ? ["AAPL"] : []);
  }
});

test("the native symbol pattern is valid in modern browsers and accepts dotted and hyphenated tickers", () => {
  const html = fs.readFileSync(require.resolve("../radar-resultados.html"), "utf8");
  const pattern = new RegExp(`^(?:${html.match(/pattern="([^"]+)"/)[1]})$`, "v");
  for (const symbol of ["AAPL", "bbva.mc", "BRK-B"]) assert.equal(pattern.test(symbol), true, symbol);
  for (const symbol of ["", "BAD/SYMBOL", "<script>", "A".repeat(21)]) assert.equal(pattern.test(symbol), false, symbol);
});
