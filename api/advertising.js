"use strict";
const { createClerkClient } = require("@clerk/backend");
const { clerkKeys } = require("./_clerk-config");
const { getAuthenticatedUser } = require("./_clerk");
const { campaignFromEnv, advertisingAllowed } = require("./_advertising");
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Vary", "Authorization");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ enabled: false });
  }
  const disabled = () => res.status(200).json({ enabled: false });
  const campaign = campaignFromEnv(process.env);
  if (!campaign || !clerkKeys().secretKey) return disabled();
  try {
    let user = null;
    if (req.headers.authorization) {
      const identity = await getAuthenticatedUser(req);
      if (!identity) return disabled();
      const clerk = createClerkClient({ secretKey: clerkKeys().secretKey });
      user = await clerk.users.getUser(identity.userId);
    }
    if (!advertisingAllowed(user)) return disabled();
    return res.status(200).json({ enabled: true, campaign });
  } catch (_) { return disabled(); }
};
