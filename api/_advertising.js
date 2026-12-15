"use strict";
// Direct sponsorship only: no third-party SDK, pixels or advertising cookies.
function campaignFromEnv(env) {
  if (env.SPONSORSHIP_ENABLED !== "true") return null;
  const name = env.SPONSORSHIP_NAME?.trim();
  const text = env.SPONSORSHIP_TEXT?.trim();
  try {
    const url = new URL(env.SPONSORSHIP_URL);
    if (!name || name.length > 80 || !text || text.length > 200
        || url.protocol !== "https:" || url.username || url.password || url.port
        || url.search || url.hash) return null;
    return { name, text, url: url.href };
  } catch (_) { return null; }
}
function advertisingAllowed(user) {
  // Unknown plans and all Premium accounts are protected, including payment transitions.
  return user === null || (user.publicMetadata?.plan === "free"
    && !user.privateMetadata?.accountDeletionStartedAt
    && !["active", "trialing", "past_due", "unpaid", "incomplete", "paused"]
      .includes(user.publicMetadata?.premiumStatus));
}
module.exports = { campaignFromEnv, advertisingAllowed };
