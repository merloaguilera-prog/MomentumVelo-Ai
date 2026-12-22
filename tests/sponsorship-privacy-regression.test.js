"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { campaignFromEnv, advertisingAllowed } = require("../api/_advertising");
const env = { SPONSORSHIP_ENABLED: "true", SPONSORSHIP_NAME: "Sponsor", SPONSORSHIP_TEXT: "Example", SPONSORSHIP_URL: "https://example.com/" };
test("sponsorship rejects tracking URLs and credentials", () => {
  for (const url of ["http://example.com/", "https://example.com/?id=123", "https://example.com/#id", "https://user:pass@example.com/", "https://example.com:8443/"]) {
    assert.equal(campaignFromEnv({...env, SPONSORSHIP_URL: url}), null, url);
  }
  assert.equal(campaignFromEnv({...env, SPONSORSHIP_ENABLED: "false"}), null);
  assert.deepEqual(campaignFromEnv(env), {name:"Sponsor", text:"Example", url:"https://example.com/"});
});
test("premium transitions and account deletion suppress sponsorship", () => {
  assert.equal(advertisingAllowed(null), true);
  assert.equal(advertisingAllowed({publicMetadata:{plan:"free"}}), true);
  assert.equal(advertisingAllowed({publicMetadata:{plan:"premium"}}), false);
  assert.equal(advertisingAllowed({publicMetadata:{}}), false);
  for (const premiumStatus of ["active","trialing","past_due","unpaid","incomplete","paused"]) {
    assert.equal(advertisingAllowed({publicMetadata:{plan:"free",premiumStatus}}), false, premiumStatus);
  }
  assert.equal(advertisingAllowed({publicMetadata:{plan:"free"},privateMetadata:{accountDeletionStartedAt:"2026-12-22"}}), false);
});
