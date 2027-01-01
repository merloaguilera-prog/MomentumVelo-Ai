"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");

const PRODUCTION = "https://momentumvelo.app";
const CANDIDATE_ORIGIN = "https://candidate.momentumvelo.invalid";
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
    const url = new URL(requestPath, CANDIDATE_ORIGIN);
    if (url.origin !== CANDIDATE_ORIGIN) return null;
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

// Intercept the candidate origin in the browser itself. No emulator TCP
// forwarding, listening server, production APIs, credentials or writes.
async function candidateResponse(root, requestUrl, method) {
  const response = (status, body = "", type = "text/plain; charset=utf-8") => ({
    status, headers: { "cache-control": "no-store", "content-type": type,
      "content-security-policy": "connect-src 'self'" },
    body: method === "HEAD" ? "" : body
  });
  let url;
  try { url = new URL(requestUrl); } catch { return response(400); }
  if (url.origin !== CANDIDATE_ORIGIN || url.username || url.password) return null;
  if (method !== "GET" && method !== "HEAD") return response(405);
  if (url.pathname === "/api/auth-config") {
    return response(503, '{"error":"Access deliberately unavailable in isolated candidate check"}', "application/json");
  }
  if (url.pathname === "/api/advertising" || url.pathname === "/api/contact") {
    return response(200, url.pathname === "/api/contact" ? '{"available":false}' : '{"enabled":false}', "application/json");
  }
  try {
    const file = staticPath(url.pathname + url.search);
    if (!file) return response(404);
    const resolved = await fs.realpath(path.join(root, file));
    if (!resolved.startsWith(root + path.sep) || resolved !== path.join(root, file)) return response(404);
    return response(200, await fs.readFile(resolved), CONTENT_TYPES[path.extname(file)]);
  } catch { return response(404); }
}

async function protectCandidateContext(context, root) {
  root = await fs.realpath(root);
  await context.route("**/*", async route => {
    const request = route.request();
    const response = await candidateResponse(root, request.url(), request.method());
    if (response === null) return route.abort("blockedbyclient");
    return route.fulfill(response);
  });
}

async function verifyCandidateNavigation(page, origin, checks = [], stage = () => {}) {
  const matches = pathname => url => url.origin === origin && url.pathname === pathname;
  const marker = async (pathname, selector) => {
    await page.waitForURL(matches(pathname), { waitUntil: "domcontentloaded" });
    await page.locator(selector).waitFor({ state: "visible", timeout: 15000 });
  };
  stage("candidate_home");
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await marker("/", "#mv-title");
  const privacy = page.locator(".privacy-notice button");
  if (await privacy.isVisible()) await privacy.click();
  stage("home_to_markets");
  await page.locator(".mv-neon-button[href='/mercados']").click();
  await marker("/mercados", "#markets-title");
  await page.locator("#global-assets a").first().waitFor({state:"visible"});
  checks.push("home_to_markets");
  stage("asset_detail");
  await page.locator("#global-search").fill("Apple");
  await page.locator("#global-assets").getByRole("link", { name: "Apple", exact: true }).click();
  await page.waitForURL(url => matches("/mercados")(url) && url.searchParams.get("activo") === "NASDAQ:AAPL");
  await page.locator("#market-note").waitFor({ state: "visible" });
  assert.match(await page.locator("#quote-title").innerText(), /Apple/);
  checks.push("asset_detail");
  stage("back_forward");
  await page.goBack({ waitUntil: "domcontentloaded" });
  await marker("/mercados", "#global-search");
  assert.equal(new URL(page.url()).searchParams.has("activo"), false);
  await page.goForward({ waitUntil: "domcontentloaded" });
  await page.waitForURL(url => matches("/mercados")(url) && url.searchParams.get("activo") === "NASDAQ:AAPL");
  await page.locator("#market-note").waitFor({ state: "visible" });
  checks.push("back_forward");
  stage("tools_home");
  await page.locator("a.brand").click();
  await marker("/", "#mv-title");
  for (const [pathname, title] of [["/radar", "#radar-title"], ["/practica", "#practice-title"], ["/comparar", "#compare-title"]]) {
    stage("tool_" + pathname.slice(1));
    await page.locator('.mv-tool-grid a[href="' + pathname + '"]').click();
    await marker(pathname, title);
    checks.push(pathname.slice(1));
    await page.goBack({ waitUntil: "domcontentloaded" });
    await marker("/", "#mv-title");
  }
  stage("auth_unavailable_fails_closed");
  await page.locator("[data-auth-link]").click();
  await marker("/login", "[data-auth-connection]");
  await page.locator("[data-auth-retry]").waitFor({ state: "visible", timeout: 15000 });
  assert.equal(await page.locator("[data-auth-view]").isVisible(), false);
  assert.equal(await page.locator("[data-managed-auth]").isVisible(), false);
  checks.push("auth_unavailable_fails_closed");
  stage("return_to_home");
  await page.locator(".auth-back").click();
  await marker("/", "#mv-title");
  checks.push("return_to_home");
  return checks;
}

module.exports = { isAndroidStartUrl, chromeForeground, waitForProbe, staticPath, CANDIDATE_ORIGIN, candidateResponse, protectCandidateContext, verifyCandidateNavigation };
