'use strict';
// Read-only smoke test for the free web release. No sign-in, secrets, forms,
// checkout, notifications or writes. It cannot certify accounts or legal text.
const PAGES = Object.freeze([
  ['/', 'id="mv-title"'], ['/mercados', 'id="markets-title"'],
  ['/radar', 'id="radar-title"'], ['/practica', 'id="practice-title"'],
  ['/comparar', 'id="compare-title"'], ['/login?mode=login', 'data-clerk-mount'],
  ['/login?mode=signup', 'data-clerk-mount'], ['/ayuda', 'id="contacto"'],
  ['/legal', 'id="privacidad"'], ['/eliminar-cuenta', 'id="deletion-title"']
]);
const DEFAULT_ORIGIN = 'https://momentumvelo.app';
// Only these established production entry points may report live credentials.
// A different HTTPS origin is treated as an isolated review deployment.
const PRODUCTION_ORIGINS = new Set([DEFAULT_ORIGIN, 'https://www.momentumvelo.app', 'https://momentum-velo.vercel.app']);
function validateOrigin(value) {
  const u = new URL(value);
  if (u.protocol !== 'https:' || u.username || u.password || u.port ||
      u.pathname !== '/' || u.search || u.hash) throw new Error('Expected an HTTPS deployment origin without path or credentials');
  return u.origin;
}
async function request(fetcher, origin, path, kind) {
  try {
    const response = await fetcher(new URL(path, origin), {
      method: 'GET', redirect: 'error', credentials: 'omit',
      cache: 'no-store', signal: AbortSignal.timeout(12000),
      headers: { Accept: kind === 'json' ? 'application/json' : 'text/html' }
    });
    const status = response.status;
    if (status !== 200) return { status, error: 'http-status' };
    const type = String(response.headers.get('content-type') || '').toLowerCase();
    if (!type.includes(kind === 'json' ? 'application/json' : 'text/html'))
      return { status, error: 'unexpected-content-type' };
    const declared = Number(response.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > 500000) return { status, error: 'oversize' };
    const text = await response.text();
    if (Buffer.byteLength(text) > 500000) return { status, error: 'oversize' };
    return { status, value: kind === 'json' ? JSON.parse(text) : text };
  } catch (_) {
    // Never print provider bodies, keys, headers, URLs or exception messages.
    return { status: null, error: 'request-or-parse-failed' };
  }
}
async function runPreflight(origin = DEFAULT_ORIGIN, fetcher = globalThis.fetch) {
  origin = validateOrigin(origin);
  const routes = [];
  let legalPending = null;
  for (const [path, marker] of PAGES) {
    const r = await request(fetcher, origin, path, 'html');
    const pageOk = typeof r.value === 'string' && r.value.includes(marker);
    routes.push({ path, status: r.status, ok: pageOk,
      ...(pageOk ? {} : { reason: r.error || 'page-marker-absent' }) });
    if (path === '/legal' && pageOk)
      legalPending = /identificaci[oó]n y contacto (?:definitivos |del responsable )?pendientes/i.test(r.value);
  }
  const auth = await request(fetcher, origin, '/api/auth-config', 'json');
  const ads = await request(fetcher, origin, '/api/advertising', 'json');
  const contact = await request(fetcher, origin, '/api/contact', 'json');
  const config = auth.value;
  const keyMode = typeof config?.publishableKey === 'string'
    ? /^pk_(live|test)_[A-Za-z0-9_+/=-]+$/.exec(config.publishableKey)?.[1] : undefined;
  const expectedKeyMode = PRODUCTION_ORIGINS.has(origin) ? 'live' : 'test';
  const checks = {
    publicRoutes: routes.every(r => r.ok),
    managedAuthConfigured: config?.enabled === true &&
      Boolean(keyMode) && typeof config.proxyEnabled === 'boolean' &&
      config.demoAllowed === false,
    authEnvironmentIsolated: keyMode === expectedKeyMode,
    premiumSalesDisabled: config?.premiumSalesEnabled === false,
    sponsorshipDisabled: ads.value?.enabled === false,
    contactConfigured: contact.value?.available === true,
    legalPendingNoticeAbsent: legalPending === false
  };
  return {
    origin, routes, checks,
    expectedAuthMode: expectedKeyMode,
    publicReadOnlySmokePassed: checks.publicRoutes && checks.managedAuthConfigured &&
      checks.authEnvironmentIsolated && checks.premiumSalesDisabled && checks.sponsorshipDisabled,
    technicalReleaseGatePassed: Object.values(checks).every(Boolean),
    manualChecksRequired: [
      'Managed signup, email verification, sign-in, session and sign-out using an authorized test account.',
      'Support message delivery, approved contact/owner details and legal review.',
      'Browser interaction, real market-provider availability and mobile review on the release candidate.'
    ],
    scope: 'Read-only indicators, not authorization to release; no payments or predictive alerts activated.'
  };
}
if (require.main === module) {
  if (process.argv.length > 3) {
    console.error('Usage: node scripts/web-beta-preflight.cjs [https://deployment-origin]');
    process.exitCode = 2;
  } else {
    runPreflight(process.argv[2]).then(result => {
      process.stdout.write(JSON.stringify(result, null, 2) + '\n');
      if (!result.technicalReleaseGatePassed) process.exitCode = 1;
    }).catch(() => { console.error('Invalid origin or preflight error.'); process.exitCode = 2; });
  }
}
module.exports = { PAGES, validateOrigin, runPreflight };
