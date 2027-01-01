// Select the complete pair together: never mix the independent application
// with credentials managed by the legacy Marketplace integration.
function clerkKeys(env = process.env) {
  const direct = env.CLERK_USE_PROXY === "false";
  return {
    secretKey: (direct ? env.MOMENTUM_CLERK_SECRET_KEY : env.CLERK_SECRET_KEY) || "",
    publishableKey: (direct ? env.NEXT_PUBLIC_MOMENTUM_CLERK_PUBLISHABLE_KEY : env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) || ""
  };
}

// Use the same environment boundary for the public form, proxy and token verification.
function clerkMode(env = process.env, { requirePublishableKey = true } = {}) {
  const { secretKey, publishableKey } = clerkKeys(env);
  // A prefix alone is not a key; reject whitespace/control characters rather
  // than returning enabled for configuration that cannot establish a session.
  const valid = value => typeof value === "string" && !/[^\x21-\x7e]/.test(value);
  const secretMode = valid(secretKey) ? /^sk_(live|test)_[!-~]+$/.exec(secretKey)?.[1] : null;
  const publicMode = valid(publishableKey) ? /^pk_(live|test)_[!-~]+$/.exec(publishableKey)?.[1] : null;
  if (!secretMode || ((requirePublishableKey || publishableKey) && publicMode !== secretMode)) return null;
  // Match support and release preflight: live only in explicitly identified
  // Production. Preview, local development and unidentified environments are test-only.
  const expectedMode = env.VERCEL_ENV === "production" ? "live" : "test";
  return secretMode === expectedMode ? secretMode : null;
}

module.exports = { clerkKeys, clerkMode };
