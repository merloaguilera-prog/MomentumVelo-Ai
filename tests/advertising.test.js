const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { campaignFromEnv, advertisingAllowed } = require('../api/_advertising');
const campaign = { SPONSORSHIP_ENABLED: 'true', SPONSORSHIP_NAME: 'Empresa', SPONSORSHIP_TEXT: 'Patrocinio', SPONSORSHIP_URL: 'https://example.com/oferta' };
test('direct sponsorship needs explicit activation and safe complete campaign', () => {
  assert.equal(campaignFromEnv({}), null);
  assert.equal(campaignFromEnv({ ...campaign, SPONSORSHIP_ENABLED: 'false' }), null);
  for (const url of ['javascript:alert(1)', 'http://example.com', 'https://user:pass@example.com', 'https://example.com/?email=x', 'https://example.com/#x']) {
    assert.equal(campaignFromEnv({ ...campaign, SPONSORSHIP_URL: url }), null);
  }
  assert.equal(campaignFromEnv({ ...campaign, SPONSORSHIP_NAME: '' }), null);
  assert.equal(campaignFromEnv(campaign).name, 'Empresa');
});
test('Premium and unresolved or transitional plans never receive advertisements', () => {
  assert.equal(advertisingAllowed(null), true);
  assert.equal(advertisingAllowed({ publicMetadata: { plan: 'free' } }), true);
  for (const user of [{}, { publicMetadata: { plan: 'premium' } }, { publicMetadata: { plan: 'pro' } },
    { publicMetadata: { plan: 'free', premiumStatus: 'active' } },
    { publicMetadata: { plan: 'free', premiumStatus: 'past_due' } },
    { publicMetadata: { plan: 'free' }, privateMetadata: { accountDeletionStartedAt: 'today' } }]) {
    assert.equal(advertisingAllowed(user), false);
  }
});
function api({ identity = { userId: 'u1' }, user = { publicMetadata: { plan: 'premium' } }, error = false } = {}) {
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(require.resolve('../api/advertising'), 'utf8'), {
    module, process: { env: campaign }, require(name) {
      if (name === '@clerk/backend') return { createClerkClient: () => ({ users: { getUser: async () => { if (error) throw Error(); return user; } } }) };
      if (name === './_clerk-config') return { clerkKeys: () => ({ secretKey: 'configured' }) };
      if (name === './_clerk') return { getAuthenticatedUser: async () => identity };
      return { campaignFromEnv, advertisingAllowed };
    }
  });
  return async (headers = {}, method = 'GET') => {
    const res = { headers: {}, setHeader(k,v) { this.headers[k]=v; }, status(s) { this.code=s; return this; }, json(v) { this.body=v; return this; } };
    await module.exports({ headers, method }, res);
    return res;
  };
}
test('API verifies account server-side and fails closed on invalid sessions and lookup errors', async () => {
  for (const options of [{}, { identity: null }, { error: true }]) {
    const res = await api(options)({ authorization: 'Bearer supplied' });
    assert.equal(res.body.enabled, false);
    assert.equal(res.headers['Cache-Control'], 'private, no-store');
  }
  assert.equal((await api({ user: { publicMetadata: { plan: 'free' } } })({ authorization: 'Bearer supplied' })).body.enabled, true);
  assert.equal((await api()()).body.enabled, true);
  assert.equal((await api()({}, 'POST')).code, 405);
});
test('unavailable authentication never loads an advertisement', async () => {
  const slot = { hidden: true };
  let requests = 0;
  await vm.runInNewContext(fs.readFileSync(require.resolve('../advertising'), 'utf8'), {
    window: { MomentumVeloAuthReady: Promise.resolve('unavailable') }, document: { querySelector: () => slot },
    fetch() { requests++; }
  });
  assert.equal(requests, 0);
  assert.equal(slot.hidden, true);
});
test('ad placement is confined to home, away from detector and account journeys', () => {
  assert.match(fs.readFileSync(require.resolve('../index.html'), 'utf8'), /data-sponsored-placement hidden/);
  for (const file of ['radar.html', 'mercados.html', 'login.html', 'premium.html']) {
    assert.doesNotMatch(fs.readFileSync(require.resolve('../'+file), 'utf8'), /data-sponsored-placement|src="\/advertising.js"/);
  }
});
