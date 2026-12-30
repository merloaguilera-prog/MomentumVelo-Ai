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
  const secretMode = /^sk_(live|test)_/.exec(secretKey)?.[1];
  const publicMode = /^pk_(live|test)_/.exec(publishableKey)?.[1];
  if (!secretMode || ((requirePublishableKey || publishableKey) && publicMode !== secretMode)) return null;
  if (["preview", "development"].includes(env.VERCEL_ENV) && secretMode !== "test") return null;
  return secretMode;
}

module.exports = { clerkKeys, clerkMode };
