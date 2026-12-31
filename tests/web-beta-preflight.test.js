'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PAGES, validateOrigin, runPreflight } = require('../scripts/web-beta-preflight.cjs');
const origin = 'https://candidate.example.test';
function mock({ overrides = {}, pending = false, deployment = origin } = {}) {
  const seen = [];
  const payloads = Object.fromEntries(PAGES.map(([path, marker]) => [path, '<html>' + marker +
    (path === '/legal' && pending ? ' Identificación y contacto del responsable pendientes.' : '') + '</html>']));
  Object.assign(payloads, {
    '/api/auth-config': { enabled: true, publishableKey: 'pk_test_do_not_print', proxyEnabled:true, premiumSalesEnabled: false, demoAllowed: false },
    '/api/advertising': { enabled: false },
    '/api/contact': { available: true },
    ...overrides
  });
  const fetcher = async (url, opts) => {
    assert.equal(url.origin, deployment);
    assert.equal(opts.method, 'GET');
    assert.equal(opts.credentials, 'omit');
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.body, undefined);
    const path = url.pathname + url.search;
    seen.push(path);
    const entry = payloads[path];
    if (entry instanceof Error) throw entry;
    if (entry === undefined) return new Response('Not found', { status: 404 });
    return new Response(typeof entry === 'string' ? entry : JSON.stringify(entry), {
      headers: {'Content-Type': typeof entry === 'string' ? 'text/html' : 'application/json'}
    });
  };
  return { fetcher, seen };
}
test('all checks use read-only GET and never include configuration keys in output', async () => {
  const { fetcher, seen } = mock();
  const report = await runPreflight(origin, fetcher);
  assert.equal(report.publicReadOnlySmokePassed, true);
  assert.equal(report.technicalReleaseGatePassed, true);
  assert.equal(seen.length, PAGES.length + 3);
  assert.ok(report.manualChecksRequired.length > 0);
  assert.doesNotMatch(JSON.stringify(report), /pk_test_do_not_print/);
});
test('pending support and legal identity allow public browse but block technical release', async () => {
  const m = mock({pending:true, overrides:{'/api/contact':{available:false}}});
  const report = await runPreflight(origin, m.fetcher);
  assert.equal(report.publicReadOnlySmokePassed, true);
  assert.equal(report.technicalReleaseGatePassed, false);
  assert.equal(report.checks.contactConfigured, false);
  assert.equal(report.checks.legalPendingNoticeAbsent, false);
});
test('demo mode, active checkout or sponsorship never pass the free beta gate', async () => {
  for (const overrides of [
    {'/api/auth-config':{enabled:false,publishableKey:null,demoAllowed:true,premiumSalesEnabled:false}},
    {'/api/auth-config':{enabled:true,publishableKey:'pk_live_fixture',premiumSalesEnabled:true}},
    {'/api/advertising':{enabled:true}}
  ]) {
    const report = await runPreflight(origin,mock({overrides}).fetcher);
    assert.equal(report.publicReadOnlySmokePassed,false);
    assert.equal(report.technicalReleaseGatePassed,false);
  }
});
test('wrong content, route error and network errors fail without leaking response/exceptions', async () => {
  const m = mock({overrides:{'/radar':'<html>generic page</html>', '/legal':undefined,
    '/api/contact':new Error('secret_should_not_appear'), '/api/advertising':'<html>proxy page</html>'}});
  const report = await runPreflight(origin,m.fetcher);
  assert.equal(report.checks.publicRoutes,false);
  assert.equal(report.checks.legalPendingNoticeAbsent,false);
  assert.equal(report.checks.contactConfigured,false);
  assert.equal(report.checks.sponsorshipDisabled,false);
  assert.doesNotMatch(JSON.stringify(report),/secret_should_not_appear|generic page|proxy page/);
});
test('origin validation rejects insecure, non-origin and credential inputs', () => {
  assert.equal(validateOrigin(origin),origin);
  for(const url of ['http://candidate.example.test','https://user:pass@example.test','https://example.test/other','https://example.test/?q=1','https://example.test:444','https://example.test/#q'])
    assert.throws(()=>validateOrigin(url));
});

test('preflight rejects unsafe or incomplete identity configuration on Preview', async () => {
  const valid = {enabled:true,publishableKey:'pk_test_fixture',proxyEnabled:true,demoAllowed:false,premiumSalesEnabled:false};
  for (const patch of [
    {demoAllowed:undefined}, {demoAllowed:'false'}, {proxyEnabled:undefined},
    {proxyEnabled:'true'}, {publishableKey:'pk_test_'}, {publishableKey:'pk_live_fixture'}
  ]) {
    const report = await runPreflight(origin,mock({overrides:{'/api/auth-config':{...valid,...patch}}}).fetcher);
    assert.equal(report.publicReadOnlySmokePassed,false,JSON.stringify(patch));
    assert.equal(report.technicalReleaseGatePassed,false,JSON.stringify(patch));
  }
});
test('preflight distinguishes production from Preview credentials and never displays keys', async () => {
  for (const deployment of ['https://momentumvelo.app','https://www.momentumvelo.app','https://momentum-velo.vercel.app',origin]) {
    const production = deployment !== origin;
    const goodKey = production ? 'pk_live_fixture' : 'pk_test_fixture';
    const badKey = production ? 'pk_test_wrong' : 'pk_live_wrong';
    for (const [key,expected] of [[goodKey,true],[badKey,false]]) {
      const fixture=mock({deployment,overrides:{'/api/auth-config':{
        enabled:true,publishableKey:key,proxyEnabled:!production,premiumSalesEnabled:false,demoAllowed:false
      }}});
      const report=await runPreflight(deployment,fixture.fetcher);
      assert.equal(report.publicReadOnlySmokePassed,expected);
      assert.equal(report.technicalReleaseGatePassed,expected);
      assert.doesNotMatch(JSON.stringify(report),/pk_(?:test|live)_/);
    }
  }
});
