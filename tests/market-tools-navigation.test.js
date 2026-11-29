const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../mercados-detector.js"), "utf8");

function page(hash = "") {
  class Element {
    constructor() {
      this.listeners = {};
      this.dataset = {};
      this.children = [];
      this.classList = { add() {}, remove() {} };
      this.isOpen = false;
    }
    addEventListener(name, handler) { (this.listeners[name] ||= []).push(handler); }
    fire(name) { (this.listeners[name] || []).forEach(handler => handler()); }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    get open() { return this.isOpen; }
    set open(value) { if (this.isOpen !== value) { this.isOpen = value; this.fire("toggle"); } }
  }
  const nodes = new Map(), events = {}, link = new Element();
  const node = id => { if (!nodes.has(id)) nodes.set(id, new Element()); return nodes.get(id); };
  const location = { hash };
  const document = {
    getElementById: node,
    createElement: () => new Element(),
    querySelectorAll: selector => selector.includes('href="#mapa"') ? [link] : []
  };
  const window = { location, addEventListener(name, handler) { (events[name] ||= []).push(handler); } };
  vm.runInNewContext(source, { window, location, document, localStorage: { getItem: () => null },
    setTimeout: () => 1, clearTimeout() {} });
  return { node, link, navigate(hash) { location.hash = hash; (events.hashchange || []).forEach(handler => handler()); } };
}

test("opening a direct map link expands the section and starts its provider once", () => {
  const p = page("#mapa");
  assert.equal(p.node("mapa").open, true);
  assert.equal(p.node("heatmap-widget").dataset.generation, "1");
  assert.match(p.node("heatmap-widget").children[0].children.at(-1).src, /stock-heatmap\.js$/);
  p.navigate("#mapa");
  assert.equal(p.node("heatmap-widget").dataset.generation, "1");
});

test("map navigation expands a collapsed map and leaves other sections alone", () => {
  const p = page("#global");
  assert.equal(p.node("mapa").open, false);
  assert.equal(p.node("heatmap-widget").dataset.generation, undefined);
  p.navigate("#mapa");
  assert.equal(p.node("mapa").open, true);
  p.node("mapa").open = false;
  p.link.fire("click");
  assert.equal(p.node("mapa").open, true);
  assert.equal(p.node("heatmap-widget").dataset.generation, "1");
});
