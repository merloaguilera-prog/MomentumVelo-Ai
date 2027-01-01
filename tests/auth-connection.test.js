const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const providerSource = fs.readFileSync(path.join(__dirname, '../auth-provider.js'), 'utf8');
const localeSource = fs.readFileSync(path.join(__dirname, '../vendor/clerk-es-ES.js'), 'utf8');
const localAuthSource = fs.readFileSync(path.join(__dirname, '../auth.js'), 'utf8');
const headerSource = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const authConfig = require('../api/auth-config');
const publishableKey = `pk_live_${Buffer.from('clerk.example.com$').toString('base64')}`;

function element(hidden = false) {
  return {
    hidden, textContent: '', attributes: {}, listeners: {},
    setAttribute(name, value) { this.attributes[name] = value; },
    getAttribute(name) { return this.attributes[name] ?? null; },
    addEventListener(name, callback) { this.listeners[name] = callback; }
  };
}

function browser({ config = { enabled: true, publishableKey }, responseOk = true, fetchFailure = false, scriptFailure = false, loadFailure = false, pendingConfig = false, signedIn = false, origin = 'https://momentumvelo.app', search = '?mode=login', tabMode = 'login', stageDelays = {}, pendingLoad = false, pendingForm = false, mountFailure = false } = {}) {
  const nodes = {
    '[data-auth-view]': element(true), '[data-managed-auth]': element(true),
    '[data-account-view]': element(true), '[data-auth-connection]': element(),
    '[data-auth-connection-message]': element(), '[data-auth-retry]': element(true),
    '[data-auth-temporary]': element(true), '[data-auth-temporary-link]': element()
  };
  const mount = element();
  let formReady = false;
  mount.querySelector = () => formReady ? element() : null;
  nodes['[data-managed-auth]'].querySelector = () => mount;
  const tab = element();
  tab.disabled = true;
  tab.dataset = { authMode: tabMode };
  tab.classList = { toggle() {} };
  const scripts = [], requests = [], redirects = [], timers = new Map(), observers = new Set(), unmounted = [];
  const timerDurations = [];
  let clock = 0;
  class ClockDate extends Date { static now() { return clock; } }
  let timerId = 0, reloads = 0, storageReads = 0, storageWrites = 0, mounted = '', mountOptions, loadOptions;
  function renderForm() {
    formReady = true;
    for (const observer of observers) observer.callback();
  }
  function mountForm(mode, options) {
    mounted = mode;
    mountOptions = options;
    if (mountFailure) throw new Error('vendor render failure');
    clock += stageDelays.form || 0;
    if (!pendingForm) renderForm();
  }
  const window = {
    location: { origin, href: `${origin}/login${search}`, search, reload() { reloads++; }, assign(url) { redirects.push(url); } },
    atob: (value) => Buffer.from(value, 'base64').toString('utf8'),
    setTimeout(callback, duration) { timerDurations.push(duration); timers.set(++timerId, callback); return timerId; },
    clearTimeout(id) { timers.delete(id); },
    MutationObserver: class {
      constructor(callback) { this.callback = callback; }
      observe() { observers.add(this); }
      disconnect() { observers.delete(this); }
    },
    localStorage: { getItem() { storageReads++; return null; }, setItem() { storageWrites++; } },
    __internal_ClerkUICtor: {}
  };
  const document = {
    querySelector: (selector) => nodes[selector] || null,
    querySelectorAll(selector) {
      if (selector === '[data-auth-mode]') return [tab];
      if (selector === '[data-auth-view], [data-managed-auth], [data-account-view]') return [nodes['[data-auth-view]'], nodes['[data-managed-auth]'], nodes['[data-account-view]']];
      return [];
    },
    getElementById: () => null,
    createElement: () => element(),
    head: { appendChild(script) {
      scripts.push(script);
      clock += stageDelays[script.src.includes('ui.browser.js') ? 'ui' : 'sdk'] || 0;
      queueMicrotask(() => {
        if (scriptFailure) { script.listeners.error(); return; }
        if (script.src.includes('clerk.browser.js')) {
          // Model the vendor contract: proxyUrl is read when the script runs,
          // before load(), whose UI options cannot change this constructor value.
          const proxyUrl = script.getAttribute('data-clerk-proxy-url');
          window.Clerk = {
            isSignedIn: signedIn,
            async load(options) {
              loadOptions = options;
              const sdkOrigin = new URL(script.src).origin;
              requests.push(`${proxyUrl || sdkOrigin}/v1/client`);
              if (loadFailure) throw new Error('host_invalid');
              if (pendingLoad) return new Promise(() => {});
            },
            mountSignIn(_target, options) { mountForm('login', options); },
            mountSignUp(_target, options) { mountForm('signup', options); },
            unmountSignIn() { unmounted.push('login'); },
            unmountSignUp() { unmounted.push('signup'); }
          };
        }
        script.listeners.load();
      });
    } }
  };
  const context = vm.createContext({
    window, document, URL, URLSearchParams, Date: ClockDate, console: { warn() {} },
    async fetch(url) {
      requests.push(url);
      clock += stageDelays.config || 0;
      if (fetchFailure) throw new Error('offline');
      if (pendingConfig) return new Promise(() => {});
      return { ok: responseOk, json: async () => { clock += stageDelays.json || 0; return config; } };
    }
  });
  vm.runInContext(localeSource, context);
  vm.runInContext(providerSource, context);
  return {
    window, nodes, tab, scripts, requests, redirects, timers, timerDurations, context, observers, unmounted, mount, renderForm,
    get loadOptions() { return loadOptions; },
    get mounted() { return mounted; }, get mountOptions() { return mountOptions; }, get reloads() { return reloads; },
    get storageReads() { return storageReads; }, get storageWrites() { return storageWrites; }
  };
}

test('Clerk session requests use the current origin proxy from SDK construction', async () => {
  const page = browser();
  assert.equal(await page.window.MomentumVeloAuthReady, 'managed');
  assert.ok(page.requests.includes('https://momentumvelo.app/__clerk/v1/client'));
  assert.ok(page.scripts.every(script => script.src.startsWith('https://momentumvelo.app/__clerk/')));
  assert.equal(page.mounted, 'login');
  assert.equal(page.nodes['[data-auth-view]'].hidden, true);
  assert.equal(page.nodes['[data-managed-auth]'].hidden, false);
  assert.equal(page.nodes['[data-auth-connection]'].hidden, true);
  assert.equal(page.tab.disabled, false);
  assert.equal(page.timers.size, 0);
  await vm.runInContext(localAuthSource, page.context);
  vm.runInContext(headerSource, page.context);
  await Promise.resolve();
  assert.equal(page.storageReads, 0);
  assert.equal(page.storageWrites, 0);
});

test('deletion login returns only to the fixed deletion page and cannot accept an arbitrary redirect', async () => {
  for (const mode of ['login', 'signup']) {
    const page = browser({ search: `?mode=${mode}&returnTo=delete-account&redirect=https://attacker.example` });
    assert.equal(await page.window.MomentumVeloAuthReady, 'managed');
    assert.equal(page.mountOptions.forceRedirectUrl, '/eliminar-cuenta');
  }
  const other = browser({ search: '?mode=login&returnTo=https://attacker.example' });
  assert.equal(await other.window.MomentumVeloAuthReady, 'managed');
  assert.equal(other.mountOptions.forceRedirectUrl, undefined);
  const signedIn = browser({ signedIn: true, search: '?mode=login&returnTo=delete-account' });
  assert.equal(await signedIn.window.MomentumVeloAuthReady, 'managed');
  assert.deepEqual(signedIn.redirects, ['/eliminar-cuenta']);
});

for (const [name, options] of Object.entries({
  'configuration outage': { responseOk: false },
  'network outage': { fetchFailure: true },
  'script failure': { scriptFailure: true },
  'Clerk host rejection': { loadFailure: true },
  'partial configuration': { config: { enabled: false, publishableKey } },
  'invalid configuration': { config: {} }
})) {
  test(`${name} blocks local signup and offers retry and help`, async () => {
    const page = browser(options);
    assert.equal(await page.window.MomentumVeloAuthReady, 'unavailable');
    await vm.runInContext(localAuthSource, page.context);
    vm.runInContext(headerSource, page.context);
    await Promise.resolve();
    assert.equal(page.nodes['[data-auth-view]'].hidden, true);
    assert.equal(page.nodes['[data-managed-auth]'].hidden, true);
    assert.equal(page.nodes['[data-account-view]'].hidden, true);
    assert.equal(page.nodes['[data-auth-connection]'].hidden, false);
    assert.match(page.nodes['[data-auth-connection-message]'].textContent, /No hemos podido conectar/);
    assert.equal(page.nodes['[data-auth-retry]'].hidden, false);
    assert.equal(page.tab.disabled, !['script failure', 'Clerk host rejection'].includes(name));
    assert.equal(page.storageReads, 0);
    assert.equal(page.storageWrites, 0);
    page.nodes['[data-auth-retry]'].listeners.click();
    assert.equal(page.reloads, 1);
    assert.equal(page.timers.size, 0);
  });
}

test('a stalled connection reaches an actionable error instead of waiting forever', async () => {
  const page = browser({ pendingConfig: true });
  assert.equal(page.nodes['[data-auth-view]'].hidden, true);
  for (const callback of page.timers.values()) callback();
  assert.equal(await page.window.MomentumVeloAuthReady, 'unavailable');
  assert.equal(page.nodes['[data-auth-retry]'].hidden, false);
  assert.equal(page.timers.size, 0);
});

test('only explicit local demo opt-in on loopback allows the demo', async () => {
  const page = browser({ origin: 'http://localhost:3000', config: { enabled: false, publishableKey: null, demoAllowed: true } });
  assert.equal(await page.window.MomentumVeloAuthReady, 'demo');
  assert.equal(page.nodes['[data-auth-view]'].hidden, false);
  assert.equal(page.nodes['[data-auth-connection]'].hidden, true);
  assert.equal(page.scripts.length, 0);
});

test('a canonical-domain failure offers the same application signup without redirecting or forwarding URL data', async () => {
  const page = browser({ loadFailure: true, search: '?mode=signup&redirect=https://other.example&token=private&plan=premium' });
  assert.equal(await page.window.MomentumVeloAuthReady, 'unavailable');
  assert.equal(page.nodes['[data-auth-temporary]'].hidden, false);
  assert.equal(page.nodes['[data-auth-temporary-link]'].href, 'https://momentum-velo.vercel.app/login?mode=signup');
  assert.match(page.nodes['[data-auth-temporary-link]'].textContent, /Crear cuenta/);
  assert.match(page.window.location.href, /^https:\/\/momentumvelo.app\//);
  assert.equal(page.storageWrites, 0);
  assert.deepEqual(page.redirects, []);
  page.tab.listeners.click();
  assert.deepEqual(page.redirects, ['https://momentum-velo.vercel.app/login?mode=login']);
  assert.equal(page.mounted, '');
});

test('account and unrecognized modes use only the fixed temporary sign-in URL', async () => {
  for (const search of ['?mode=account', '?mode=https://other.example', '']) {
    const page = browser({ loadFailure: true, search });
    assert.equal(await page.window.MomentumVeloAuthReady, 'unavailable');
    assert.equal(page.nodes['[data-auth-temporary-link]'].href, 'https://momentum-velo.vercel.app/login?mode=login');
  }
});

test('both error-page tabs open only the fixed corresponding temporary mode on explicit click', async () => {
  for (const mode of ['login', 'signup']) {
    const page = browser({ loadFailure: true, tabMode: mode, search: '?mode=signup&email=private&session_id=secret&redirect=https://other.example' });
    assert.equal(await page.window.MomentumVeloAuthReady, 'unavailable');
    assert.deepEqual(page.redirects, []);
    assert.equal(page.tab.disabled, false);
    page.tab.listeners.click();
    assert.deepEqual(page.redirects, [`https://momentum-velo.vercel.app/login?mode=${mode}`]);
    assert.equal(page.storageWrites, 0);
    assert.equal(page.nodes['[data-auth-view]'].hidden, true);
  }
});

test('a working canonical connection hides the temporary route', async () => {
  const page = browser();
  assert.equal(await page.window.MomentumVeloAuthReady, 'managed');
  assert.equal(page.nodes['[data-auth-temporary]'].hidden, true);
});

test('the temporary origin and preview failures never offer a self-loop or production transfer', async () => {
  for (const origin of ['https://momentum-velo.vercel.app', 'https://preview.vercel.app', 'https://momentumvelo.app.other.example']) {
    const page = browser({ loadFailure: true, origin });
    assert.equal(await page.window.MomentumVeloAuthReady, 'unavailable');
    assert.equal(page.nodes['[data-auth-temporary]'].hidden, true);
    assert.equal(page.nodes['[data-auth-temporary-link]'].href, undefined);
    assert.equal(page.tab.disabled, true);
    assert.deepEqual(page.redirects, []);
  }
});

test('a missing auth provider cannot enable local signup', async () => {
  let queries = 0;
  const context = vm.createContext({ window: {}, document: { getElementById() { queries++; } } });
  await vm.runInContext(localAuthSource, context);
  assert.equal(queries, 0);
});

test('auth config rejects either missing key and never returns the secret', async () => {
  const previous = { ...process.env };
  try {
    delete process.env.MOMENTUM_LOCAL_DEMO;
    delete process.env.CLERK_USE_PROXY;
    process.env.VERCEL_ENV = 'production';
    for (const [publicKey, secretKey, expectedCode] of [[publishableKey, '', 503], ['', 'sk_test_secret', 503], [publishableKey, 'sk_live_fixture', 200], ['', '', 503]]) {
      process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = publicKey;
      process.env.CLERK_SECRET_KEY = secretKey;
      const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; }, setHeader() {} };
      await authConfig({ method: 'GET' }, res);
      assert.equal(res.code, expectedCode);
      assert.equal(JSON.stringify(res.body).includes('sk_test_secret'), false);
      if (expectedCode === 200) {
        assert.equal(res.body.enabled, Boolean(publicKey && secretKey));
        assert.equal(res.body.demoAllowed, false);
      }
    }
  } finally { process.env = previous; }
});


test('mixed live and test Clerk keys stop login bootstrap without exposing credentials', async () => {
  const previous = { ...process.env };
  try {
    for (const [publicKey, secretKey] of [
      [publishableKey, 'sk_test_secret'],
      [publishableKey.replace('pk_live_', 'pk_test_'), 'sk_live_secret']
    ]) {
      process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = publicKey;
      process.env.CLERK_SECRET_KEY = secretKey;
      const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; }, setHeader() {} };
      await authConfig({ method: 'GET' }, res);
      assert.equal(res.code, 503);
      assert.match(res.body.error, /configuración de acceso seguro/);
      assert.equal(res.body.enabled, undefined);
      assert.equal(res.body.publishableKey, undefined);
      assert.equal(JSON.stringify(res.body).includes(secretKey), false);
    }
  } finally { process.env = previous; }
});


test('direct Clerk loads bundles and sessions from the configured domain without a proxy', async () => {
  for (const domain of ['clerk.momentumvelo.app', 'dev-example.clerk.accounts.dev']) {
    const key = `pk_live_${Buffer.from(`${domain}$`).toString('base64')}`;
    const page = browser({ config: { enabled: true, publishableKey: key, proxyEnabled: false } });
    assert.equal(await page.window.MomentumVeloAuthReady, 'managed');
    assert.ok(page.scripts.every(script => new URL(script.src).origin === `https://${domain}`));
    assert.ok(page.scripts.every(script => script.getAttribute('data-clerk-proxy-url') === null));
    assert.ok(page.requests.includes(`https://${domain}/v1/client`));
    assert.equal(page.mounted, 'login');
  }
});

test('direct auth failure never offers login to the old separate Clerk application', async () => {
  const key = `pk_live_${Buffer.from('clerk.momentumvelo.app$').toString('base64')}`;
  const page = browser({ config: { enabled: true, publishableKey: key, proxyEnabled: false }, loadFailure: true });
  assert.equal(await page.window.MomentumVeloAuthReady, 'unavailable');
  assert.equal(page.nodes['[data-auth-temporary]'].hidden, true);
  assert.equal(page.nodes['[data-auth-temporary-link]'].href, undefined);
  assert.equal(page.tab.disabled, true);
  assert.deepEqual(page.redirects, []);
});

test('direct SDK loading rejects untrusted or malformed domains before loading a script', async () => {
  for (const domain of ['evil.example', 'clerk.momentumvelo.app.evil.example', 'clerk.momentumvelo.app/path', 'clerk.momentumvelo.app@evil.example']) {
    const key = `pk_live_${Buffer.from(`${domain}$`).toString('base64')}`;
    const page = browser({ config: { enabled: true, publishableKey: key, proxyEnabled: false } });
    assert.equal(await page.window.MomentumVeloAuthReady, 'unavailable');
    assert.equal(page.scripts.length, 0);
    assert.equal(page.nodes['[data-auth-temporary]'].hidden, true);
  }
});

test('public config enables direct Clerk only with an explicit false proxy flag', async () => {
  const previous = { ...process.env };
  try {
    process.env.VERCEL_ENV = 'production';
    process.env.CLERK_SECRET_KEY = 'sk_live_legacy_fixture';
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = publishableKey;
    for (const flag of ['true', '', 'false']) {
      process.env.CLERK_USE_PROXY = flag;
      process.env.MOMENTUM_CLERK_SECRET_KEY = 'sk_live_direct_fixture';
      process.env.NEXT_PUBLIC_MOMENTUM_CLERK_PUBLISHABLE_KEY = publishableKey;
      const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; }, setHeader() {} };
      await authConfig({ method: 'GET' }, res);
      assert.equal(res.body.proxyEnabled, flag !== 'false');
    }
  } finally {
    process.env = previous;
  }
});

test('CSP permits the direct custom Clerk domain for SDK, network, images and frames', () => {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../vercel.json'), 'utf8'));
  const csp = config.headers[0].headers.find(header => header.key === 'Content-Security-Policy').value;
  for (const directive of ['script-src', 'connect-src', 'frame-src', 'img-src']) {
    const value = csp.split('; ').find(value => value.startsWith(`${directive} `));
    assert.ok(value.split(' ').includes('https://clerk.momentumvelo.app'));
  }
});


test('slow bootstrap stages share a 20-second budget instead of accumulating separate waits', async () => {
  const page = browser({ stageDelays: { config: 7000, json: 1000, ui: 6000, sdk: 5000 }, pendingLoad: true });
  for (let i = 0; i < 30; i++) await Promise.resolve();
  assert.equal(page.timerDurations.at(-1), 1000);
  assert.match(page.nodes['[data-auth-connection-message]'].textContent, /Conectando con tu cuenta/);
  for (const callback of page.timers.values()) callback();
  assert.equal(await page.window.MomentumVeloAuthReady, 'unavailable');
  assert.equal(page.nodes['[data-auth-connection]'].getAttribute('data-stage'), 'session');
  assert.match(page.nodes['[data-auth-connection-message]'].textContent, /proveedor no ha confirmado/);
  assert.equal(page.timers.size, 0);
  assert.equal(page.storageWrites, 0);
});

test('connection errors distinguish configuration, form download and session without exposing vendor details', async () => {
  for (const [options, stage, phrase] of [
    [{ responseOk: false }, 'configuration', /comprobar la configuración/],
    [{ scriptFailure: true }, 'scripts', /cargar el formulario/],
    [{ loadFailure: true }, 'session', /proveedor no ha confirmado/]
  ]) {
    const page = browser(options);
    assert.equal(await page.window.MomentumVeloAuthReady, 'unavailable');
    assert.equal(page.nodes['[data-auth-connection]'].getAttribute('data-stage'), stage);
    assert.match(page.nodes['[data-auth-connection-message]'].textContent, phrase);
    assert.doesNotMatch(page.nodes['[data-auth-connection-message]'].textContent, /host_invalid|pk_live|sk_live/);
  }
});

test('Spanish covers login, signup, verification, recovery and common validation errors', async () => {
  for (const mode of ['login', 'signup']) {
    const page = browser({ search: `?mode=${mode}` });
    assert.equal(await page.window.MomentumVeloAuthReady, 'managed');
    const locale = page.loadOptions.localization;
    assert.equal(locale.locale, 'es-ES');
    assert.equal(locale.formFieldLabel__emailAddress, 'Correo electrónico');
    assert.equal(locale.formButtonPrimary, 'Continuar');
    assert.equal(locale.formFieldInputPlaceholder__signUpPassword, 'Crea una contraseña');
    assert.match(locale.signIn.start.title, /Entrar|sesión/);
    assert.match(locale.signUp.start.title, /cuenta/);
    assert.match(locale.signUp.emailCode.title, /correo/);
    assert.match(locale.signIn.forgotPassword.title, /contraseña/);
    assert.match(locale.unstable__errors.form_password_incorrect, /incorrecta/);
    assert.match(locale.unstable__errors.form_code_incorrect, /incorrecto/);
    assert.match(locale.unstable__errors.form_identifier_exists__email_address, /cuenta/);
  }
});

test('both login entry pages provide the locale before the managed provider', () => {
  for (const name of ['login.html', 'login/index.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
    assert.ok(html.indexOf('src="/vendor/clerk-es-ES.js" defer') >= 0);
    assert.ok(html.indexOf('src="/vendor/clerk-es-ES.js" defer') < html.indexOf('src="/auth-provider.js" defer'));
  }
});

test('connection stays busy until the asynchronously mounted form has a control', async () => {
  for (const mode of ['login', 'signup']) {
    const page = browser({ search: `?mode=${mode}`, pendingForm: true });
    for (let i = 0; i < 40; i++) await Promise.resolve();
    assert.equal(page.mounted, mode);
    assert.equal(page.nodes['[data-auth-connection]'].hidden, false);
    assert.equal(page.mount.getAttribute('aria-busy'), 'true');
    assert.equal(page.tab.disabled, true);
    assert.equal(page.observers.size, 1);
    page.renderForm();
    assert.equal(await page.window.MomentumVeloAuthReady, 'managed');
    assert.equal(page.nodes['[data-auth-connection]'].hidden, true);
    assert.equal(page.mount.getAttribute('aria-busy'), 'false');
    assert.equal(page.tab.disabled, false);
    assert.equal(page.observers.size, 0);
    assert.equal(page.timers.size, 0);
  }
});

test('an empty vendor mount times out in the remaining budget and cannot revive after failure', async () => {
  for (const mode of ['login', 'signup']) {
    const page = browser({ search: `?mode=${mode}`, pendingForm: true,
      stageDelays: { config: 7000, json: 1000, ui: 6000, sdk: 5000 } });
    for (let i = 0; i < 40; i++) await Promise.resolve();
    assert.equal(page.timerDurations.at(-1), 1000);
    for (const callback of page.timers.values()) callback();
    assert.equal(await page.window.MomentumVeloAuthReady, 'unavailable');
    assert.equal(page.nodes['[data-auth-connection]'].getAttribute('data-stage'), 'form');
    assert.match(page.nodes['[data-auth-connection-message]'].textContent, /abrir el formulario/);
    assert.equal(page.nodes['[data-auth-retry]'].hidden, false);
    assert.equal(page.nodes['[data-managed-auth]'].hidden, true);
    assert.equal(page.nodes['[data-auth-view]'].hidden, true);
    assert.equal(page.observers.size, 0);
    assert.equal(page.timers.size, 0);
    assert.deepEqual(page.unmounted, [mode]);
    page.renderForm();
    assert.equal(page.nodes['[data-auth-connection]'].hidden, false);
    assert.equal(page.nodes['[data-managed-auth]'].hidden, true);
    assert.equal(page.storageWrites, 0);
  }
});

test('a synchronous mount error also cleans up and leaves an actionable form error', async () => {
  const page = browser({ mountFailure: true });
  assert.equal(await page.window.MomentumVeloAuthReady, 'unavailable');
  assert.equal(page.nodes['[data-auth-connection]'].getAttribute('data-stage'), 'form');
  assert.equal(page.nodes['[data-auth-retry]'].hidden, false);
  assert.equal(page.observers.size, 0);
  assert.equal(page.timers.size, 0);
  assert.deepEqual(page.unmounted, ['login']);
  assert.doesNotMatch(page.nodes['[data-auth-connection-message]'].textContent, /vendor render failure/);
});


test('hosted or ambiguous demo responses cannot create accounts or read local storage', async () => {
  for (const origin of ['https://momentumvelo.app', 'https://www.momentumvelo.app', 'https://momentum-velo.vercel.app', 'https://preview.vercel.app', 'http://localhost.evil.example', 'http://127.0.0.1.evil.example']) {
    const page = browser({ origin, config: { enabled: false, publishableKey: null, demoAllowed: true } });
    assert.equal(await page.window.MomentumVeloAuthReady, 'unavailable');
    await vm.runInContext(localAuthSource, page.context);
    vm.runInContext(headerSource, page.context);
    await Promise.resolve();
    assert.equal(page.nodes['[data-auth-view]'].hidden, true);
    assert.equal(page.scripts.length, 0);
    assert.equal(page.storageReads, 0);
    assert.equal(page.storageWrites, 0);
  }
  const stale = browser({ origin: 'http://localhost:3000', config: { enabled: false, publishableKey: null } });
  assert.equal(await stale.window.MomentumVeloAuthReady, 'unavailable');
});

test('server denies missing credentials in production and preview even with accidental demo flag', async () => {
  const previous = { ...process.env };
  try {
    for (const key of ['CLERK_SECRET_KEY', 'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'CLERK_USE_PROXY', 'NODE_ENV', 'VERCEL_ENV']) delete process.env[key];
    process.env.MOMENTUM_LOCAL_DEMO = 'true';
    for (const env of ['production', 'preview']) {
      process.env.VERCEL_ENV = env;
      const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
      await authConfig({ method: 'GET' }, res);
      assert.equal(res.code, 503);
      assert.equal(res.body.demoAllowed, undefined);
    }
    process.env.VERCEL_ENV = 'development';
    for (const [nodeEnv, proxy, expected] of [['production', 'true', 503], ['development', 'false', 503], ['development', 'true', 200]]) {
      process.env.NODE_ENV = nodeEnv;
      process.env.CLERK_USE_PROXY = proxy;
      const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
      await authConfig({ method: 'GET' }, res);
      assert.equal(res.code, expected);
      if (expected === 200) {
        assert.equal(res.body.demoAllowed, true);
        assert.equal(res.body.enabled, false);
        assert.equal(res.body.premiumSalesEnabled, false);
      }
    }
    process.env.CLERK_SECRET_KEY = 'sk_test_partial';
    const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
    await authConfig({ method: 'GET' }, res);
    assert.equal(res.code, 503);
  } finally { process.env = previous; }
});
