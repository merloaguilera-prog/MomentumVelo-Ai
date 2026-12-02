const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

test("the local demonstration's recovery link does not put its account email in a URL", async () => {
  const timers = [], writes = [], email = "private-person@example.com";
  function element() {
    return { events: {}, textContent: "", classList: { toggle() {}, remove() {} }, focus() {},
      addEventListener(name, fn) { this.events[name] = fn; },
      querySelector() { return element(); }
    };
  }
  const signup = element(), login = element(), forgot = element();
  const nodes = {
    "[data-auth-view]": element(), "[data-account-view]": element(), "[data-auth-title]": element(),
    "[data-auth-eyebrow]": element(), "[data-auth-description]": element(),
    "[data-forgot-password]": forgot
  };
  const window = {
    MomentumVeloAuthReady: Promise.resolve("demo"),
    location: { search: "?mode=login", href: "https://momentumvelo.invalid/login?mode=login" },
    setTimeout(fn) { timers.push(fn); },
    localStorage: {
      getItem(key) { return key === "momentumvelo.accounts.v1" ? JSON.stringify({ [email]: { email } }) : null; },
      setItem(key, value) { writes.push({ key, value }); }
    }
  };
  await vm.runInNewContext(fs.readFileSync(require.resolve("../auth.js"), "utf8"), {
    window, URLSearchParams,
    document: {
      getElementById(id) { return id === "signup-form" ? signup : id === "login-form" ? login
        : id === "login-email" ? { value: email } : element(); },
      querySelector(selector) { return nodes[selector] || null; },
      querySelectorAll() { return []; }
    }
  });
  forgot.events.click();
  for (const timer of timers) timer();
  assert.equal(window.location.href, "/ayuda?tema=cuenta#contacto");
  assert.equal(writes.length, 0);
});
