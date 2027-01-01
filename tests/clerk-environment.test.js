"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const authConfig = require("../api/auth-config");
const proxy = require("../api/clerk-proxy");

const key = mode => `pk_${mode}_${Buffer.from("example.clerk.accounts.dev$").toString("base64")}`;
const secret = mode => `sk_${mode}_fixture`;

function response() {
  return { headers: {}, setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.code = code; return this; }, json(data) { this.body = data; return this; },
    end(data) { this.body = data; return this; } };
}
async function withEnv(env, run) {
  const prior = { ...process.env };
  try {
    Object.assign(process.env, {
      CLERK_USE_PROXY: "true", CLERK_SECRET_KEY: "", NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "",
      MOMENTUM_CLERK_SECRET_KEY: "", NEXT_PUBLIC_MOMENTUM_CLERK_PUBLISHABLE_KEY: "",
      PREMIUM_SALES_ENABLED: "false", MOMENTUM_LOCAL_DEMO: "false"
    }, env);
    await run();
  } finally { process.env = prior; }
}

const credentials = mode => ({ CLERK_SECRET_KEY: secret(mode), NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: key(mode),
  MOMENTUM_CLERK_SECRET_KEY: secret(mode), NEXT_PUBLIC_MOMENTUM_CLERK_PUBLISHABLE_KEY: key(mode) });

test("Preview and development reject live Clerk identities in both access modes", async () => {
  for (const stage of ["preview", "development"]) {
    for (const direct of ["true", "false"]) {
      await withEnv({ ...credentials("live"), VERCEL_ENV: stage, CLERK_USE_PROXY: direct }, async () => {
        const res = response();
        await authConfig({ method: "GET" }, res);
        assert.equal(res.code, 503);
        assert.equal(res.headers["Cache-Control"], "no-store");
        assert.equal(res.body.publishableKey, undefined);
        assert.doesNotMatch(JSON.stringify(res.body), /sk_live|pk_live/);
      });
    }
  }
});

test("matching test credentials still open the preview form, and production live access remains compatible", async () => {
  for (const [mode, stage] of [["test", "preview"], ["test", "development"], ["live", "production"]]) {
    for (const direct of ["true", "false"]) {
      await withEnv({ ...credentials(mode), VERCEL_ENV: stage, CLERK_USE_PROXY: direct }, async () => {
        const res = response();
        await authConfig({ method: "GET" }, res);
        assert.equal(res.code, 200);
        assert.equal(res.body.enabled, true);
        assert.equal(res.body.publishableKey, key(mode));
        assert.equal(res.body.demoAllowed, false);
        assert.equal(res.body.premiumSalesEnabled, false);
        assert.equal(res.body.proxyEnabled, direct === "true");
      });
    }
  }
});

test("legacy proxy rejects live nonproduction and inconsistent keys before any upstream call", async () => {
  const previous = global.fetch;
  let calls = 0;
  global.fetch = async () => { calls++; throw Error("Unexpected upstream access"); };
  try {
    for (const env of [
      { ...credentials("live"), VERCEL_ENV: "preview" },
      { ...credentials("live"), VERCEL_ENV: "development" },
      { ...credentials("test"), NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: key("live"), VERCEL_ENV: "production" }
    ]) {
      await withEnv(env, async () => {
        for (const method of ["GET", "POST"]) {
          const res = response();
          await proxy({ method, headers: {}, url: "/__clerk/v1/client", query: { path: "v1/client" } }, res);
          assert.equal(res.code, 503);
          assert.equal(res.headers["Cache-Control"], "no-store");
          assert.doesNotMatch(JSON.stringify(res.body), /sk_live|pk_live|sk_test|pk_test/);
        }
      });
    }
    assert.equal(calls, 0);
  } finally { global.fetch = previous; }
});

test("legacy proxy keeps working for the correct preview test instance", async () => {
  const previous = global.fetch;
  let calls = 0;
  global.fetch = async (target, init) => {
    calls++;
    assert.equal(target, "https://frontend-api.clerk.dev/v1/client");
    assert.equal(init.headers["Clerk-Secret-Key"], secret("test"));
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    await withEnv({ ...credentials("test"), VERCEL_ENV: "preview" }, async () => {
      const res = response();
      await proxy({ method: "GET", headers: { host: "preview.example" }, url: "/__clerk/v1/client",
        query: { path: "v1/client" } }, res);
      assert.equal(res.code, 200);
    });
    assert.equal(calls, 1);
  } finally { global.fetch = previous; }
});

test("server-side identity validation never verifies a production token using a live key in Preview", async () => {
  const filename = require.resolve("../api/_clerk");
  const original = Module._load;
  let checks = 0;
  Module._load = function (name, parent, main) {
    if (parent?.filename === filename && name === "@clerk/backend") return {
      verifyToken: async () => { checks++; return { sub: "user_fixture", sid: "sess_fixture" }; }
    };
    return original.call(this, name, parent, main);
  };
  let auth;
  try { delete require.cache[filename]; auth = require(filename); }
  finally { Module._load = original; }
  const req = { headers: { authorization: "Bearer fixture" } };
  for (const direct of ["true", "false"]) {
    await withEnv({ ...credentials("live"), VERCEL_ENV: "preview", CLERK_USE_PROXY: direct }, async () => {
      assert.equal(await auth.getAuthenticatedUser(req), null);
    });
  }
  for (const [mode, stage] of [["test", "production"], ["live", "staging"]]) {
    await withEnv({ ...credentials(mode), VERCEL_ENV: stage }, async () => {
      assert.equal(await auth.getAuthenticatedUser(req), null);
    });
  }
  assert.equal(checks, 0);
  await withEnv({ ...credentials("test"), VERCEL_ENV: "preview" }, async () => {
    assert.equal((await auth.getAuthenticatedUser(req)).userId, "user_fixture");
  });
  assert.equal(checks, 1);
});

test("production cannot bootstrap a test Clerk instance, including through the legacy proxy", async () => {
  const previous = global.fetch;
  let calls = 0;
  global.fetch = async () => { calls++; return new Response("{}", { status: 200 }); };
  try {
    for (const direct of ["true", "false"]) {
      await withEnv({ ...credentials("test"), VERCEL_ENV: "production", CLERK_USE_PROXY: direct }, async () => {
        const res = response();
        await authConfig({ method: "GET" }, res);
        assert.equal(res.code, 503);
        assert.equal(res.body.publishableKey, undefined);
        if (direct === "true") {
          const upstream = response();
          await proxy({ method: "GET", headers: {}, url: "/__clerk/v1/client", query: { path: "v1/client" } }, upstream);
          assert.equal(upstream.code, 503);
        }
      });
    }
    assert.equal(calls, 0);
  } finally { global.fetch = previous; }
});

test("unidentified environments cannot use live Clerk and unusable key prefixes never enable access", async () => {
  for (const stage of ["", "staging", "unexpected"]) {
    await withEnv({ ...credentials("live"), VERCEL_ENV: stage }, async () => {
      const res = response(); await authConfig({ method: "GET" }, res); assert.equal(res.code, 503);
    });
  }
  for (const [publicKey, secretKey] of [["pk_test_",secret("test")], [key("test"),"sk_test_"], [key("test"),"sk_test_fixture with space"]]) {
    await withEnv({ VERCEL_ENV: "preview", NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: publicKey, CLERK_SECRET_KEY: secretKey }, async () => {
      const res = response(); await authConfig({ method: "GET" }, res); assert.equal(res.code, 503);
    });
  }
});
