"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { isAndroidStartUrl, chromeForeground, waitForProbe, staticPath, CANDIDATE_ORIGIN, candidateResponse, protectCandidateContext } = require("../android/web-qa-core.cjs");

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

test("candidate interception serves checkout bytes, rejects writes and fails closed for authentication", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mv-android-qa-"));
  await fs.writeFile(path.join(dir, "index.html"), '<h1 id="mv-title">Fixture</h1>');
  await fs.writeFile(path.join(dir, "mercados.html"), '<h1 id="markets-title">Mercados</h1>');
  await fs.writeFile(path.join(dir, ".env"), "SECRET=not-exposed");
  await fs.symlink(__filename, path.join(dir, "escape.js"));
  const request = (url, method = "GET") => candidateResponse(dir, CANDIDATE_ORIGIN + url, method);
  try {
    let r = await request("/mercados?source=android");
    assert.equal(r.status, 200);
    assert.match(r.body.toString(), /markets-title/);
    assert.equal(r.headers["cache-control"], "no-store");
    assert.equal(r.headers["content-security-policy"], "connect-src 'self'");
    assert.equal((await request("/mercados", "HEAD")).body, "");
    r = await request("/api/auth-config");
    assert.equal(r.status, 503);
    assert.equal(JSON.parse(r.body).enabled, undefined);
    r = await request("/api/advertising");
    assert.deepEqual(JSON.parse(r.body), { enabled: false });
    assert.equal((await request("/.env")).status, 404);
    assert.equal((await request("/escape.js")).status, 404);
    assert.equal((await request("/api/checkout", "POST")).status, 405);
    assert.equal(await candidateResponse(dir, "https://momentumvelo.app/api/auth-config", "GET"), null);
    assert.equal(await candidateResponse(dir, CANDIDATE_ORIGIN + ".evil.example/", "GET"), null);
  } finally { await fs.rm(dir, {recursive:true,force:true}); }
});

test("context routing intercepts the complete journey, never forwards external HTTP requests", async () => {
  const root = path.join(__dirname, "..");
  let handler;
  await protectCandidateContext({route: async (glob, fn) => { assert.equal(glob, "**/*"); handler = fn; }}, root);
  const simulate = async (url, method = "GET") => {
    let result;
    await handler({request: () => ({url: () => url, method: () => method}),
      abort: async reason => { result = {reason}; },
      fulfill: async response => { result = response; },
      continue: () => { throw Error("Candidate network request escaped interception"); }});
    return result;
  };
  const page = await simulate(CANDIDATE_ORIGIN + "/");
  assert.equal(page.status, 200);
  assert.match(page.body.toString(), /id="mv-title"/);
  assert.equal((await simulate(CANDIDATE_ORIGIN + "/api/auth-config")).status, 503);
  assert.equal((await simulate("https://momentumvelo.app/")).reason, "blockedbyclient");
  assert.equal((await simulate("https://checkout.stripe.com/", "POST")).reason, "blockedbyclient");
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
