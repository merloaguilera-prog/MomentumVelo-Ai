"use strict";
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");

const PRODUCTION = "https://momentumvelo.app";
const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".webmanifest": "application/manifest+json",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2"
};

function isAndroidStartUrl(value) {
  try {
    const url = new URL(value);
    return url.origin === PRODUCTION && url.pathname === "/mercados"
      && url.searchParams.get("source") === "android"
      && !url.searchParams.has("activo") && !url.searchParams.has("tvwidgetsymbol");
  } catch { return false; }
}

function chromeForeground(activities) {
  const component = activities.match(/topResumedActivity[^\n]*/)?.[0]
    || activities.match(/mResumedActivity[^\n]*/)?.[0] || "";
  return /com\.android\.chrome\//.test(component) && !/FirstRun/.test(component);
}

// Bounded polling accounts for the native-to-browser handoff taking a few
// frames on a loaded emulator. A real timeout remains a test failure.
async function waitForProbe(probe, { timeout = 20000, interval = 250, now = Date.now, pause = delay } = {}) {
  const deadline = now() + timeout;
  do {
    const result = await probe();
    if (result) return result;
    if (now() >= deadline) break;
    await pause(interval);
  } while (now() <= deadline);
  throw new Error("Required Android state was not reached before timeout");
}

function staticPath(requestPath) {
  let pathname;
  try {
    const url = new URL(requestPath, "http://127.0.0.1");
    if (url.origin !== "http://127.0.0.1") return null;
    pathname = decodeURIComponent(url.pathname);
  } catch { return null; }
  if (pathname === "/") return "index.html";
  if (pathname === "/login/index.html") return "login/index.html";
  // Only public page names or public static assets. No .env, source-control,
  // dependency directories, private Android signing files or arbitrary JSON.
  if (/^\/[a-z][a-z0-9-]*$/.test(pathname)) return pathname.slice(1) + ".html";
  if (!/^\/(?:[A-Za-z0-9][A-Za-z0-9._-]*|(?:images|icons|vendor)\/[A-Za-z0-9][A-Za-z0-9._-]*)$/.test(pathname))
    return null;
  return Object.hasOwn(CONTENT_TYPES, path.extname(pathname)) ? pathname.slice(1) : null;
}

async function startCandidateServer(root) {
  root = await fs.realpath(root);
  const server = http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405).end(); return; }
    // Real candidate front-end, deliberately no credentials, vendors or writes.
    let requestUrl;
    try { requestUrl = new URL(req.url, "http://127.0.0.1"); } catch { res.writeHead(400).end(); return; }
    if (requestUrl.origin !== "http://127.0.0.1") { res.writeHead(404).end(); return; }
    if (requestUrl.pathname === "/api/auth-config") {
      res.writeHead(503, { "Content-Type": "application/json" }).end('{"error":"Access deliberately unavailable in isolated candidate check"}');
      return;
    }
    if (requestUrl.pathname === "/api/advertising" || requestUrl.pathname === "/api/contact") {
      res.writeHead(200, { "Content-Type": "application/json" }).end(requestUrl.pathname === "/api/contact" ? '{"available":false}' : '{"enabled":false}');
      return;
    }
    try {
      const file = staticPath(req.url);
      if (!file) { res.writeHead(404).end(); return; }
      const resolved = await fs.realpath(path.join(root, file));
      if (!resolved.startsWith(root + path.sep)) { res.writeHead(404).end(); return; }
      const data = await fs.readFile(resolved);
      res.writeHead(200, { "Content-Type": CONTENT_TYPES[path.extname(file)] });
      res.end(req.method === "HEAD" ? undefined : data);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  return { port, origin: "http://127.0.0.1:" + port, close: () => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  }) };
}

async function verifyCandidateNavigation(page, origin, checks = []) {
  const matches = pathname => url => url.origin === origin && url.pathname === pathname;
  const marker = async (pathname, selector) => {
    await page.waitForURL(matches(pathname), { waitUntil: "domcontentloaded" });
    await page.locator(selector).waitFor({ state: "visible", timeout: 15000 });
  };
  // Only the checked-out web assets are exercised here. The separately
  // reported production TWA smoke test still uses the real provider.
  await page.route("**/*", route => {
    try {
      if (new URL(route.request().url()).origin === origin) return route.continue();
    } catch {}
    return route.abort("blockedbyclient");
  });
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await marker("/", "#mv-title");
  const privacy = page.locator(".privacy-notice button");
  if (await privacy.isVisible()) await privacy.click();
  await page.locator(".mv-neon-button[href='/mercados']").click();
  await marker("/mercados", "#markets-title");
  await page.locator("#global-assets a").first().waitFor({state:"visible"});
  checks.push("home_to_markets");
  await page.locator("#global-search").fill("Apple");
  await page.locator("#global-assets").getByRole("link", { name: "Apple", exact: true }).click();
  await page.waitForURL(url => matches("/mercados")(url) && url.searchParams.get("activo") === "NASDAQ:AAPL");
  await page.locator("#market-note").waitFor({ state: "visible" });
  assert.match(await page.locator("#quote-title").innerText(), /Apple/);
  checks.push("asset_detail");
  await page.goBack({ waitUntil: "domcontentloaded" });
  await marker("/mercados", "#global-search");
  assert.equal(new URL(page.url()).searchParams.has("activo"), false);
  await page.goForward({ waitUntil: "domcontentloaded" });
  await page.waitForURL(url => matches("/mercados")(url) && url.searchParams.get("activo") === "NASDAQ:AAPL");
  await page.locator("#market-note").waitFor({ state: "visible" });
  checks.push("back_forward");
  await page.locator("a.brand").click();
  await marker("/", "#mv-title");
  for (const [pathname, title] of [["/radar", "#radar-title"], ["/practica", "#practice-title"], ["/comparar", "#compare-title"]]) {
    await page.locator('.mv-tool-grid a[href="' + pathname + '"]').click();
    await marker(pathname, title);
    checks.push(pathname.slice(1));
    await page.goBack({ waitUntil: "domcontentloaded" });
    await marker("/", "#mv-title");
  }
  await page.locator("[data-auth-link]").click();
  await marker("/login", "[data-auth-connection]");
  await page.locator("[data-auth-retry]").waitFor({ state: "visible", timeout: 15000 });
  assert.equal(await page.locator("[data-auth-view]").isVisible(), false);
  assert.equal(await page.locator("[data-managed-auth]").isVisible(), false);
  checks.push("auth_unavailable_fails_closed");
  await page.locator(".auth-back").click();
  await marker("/", "#mv-title");
  checks.push("return_to_home");
  return checks;
}

module.exports = { isAndroidStartUrl, chromeForeground, waitForProbe, staticPath, startCandidateServer, verifyCandidateNavigation };
