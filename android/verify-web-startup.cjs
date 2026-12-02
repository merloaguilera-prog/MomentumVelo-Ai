#!/usr/bin/env node
// Exercise the website reached by the APK, on a disposable emulator only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { _android: android } = require('playwright-core');

const PACKAGE = 'app.momentumvelo';
const ORIGIN = 'https://momentumvelo.app';
const output = path.resolve(process.argv[2] || 'android/qa-output');
const report = {
  passed: false,
  web_target: ORIGIN,
  browser_preparation: 'Disposable emulator; Chrome first-run disabled by test flags',
  native_launches: [],
  asset_navigation_verified: false,
  note_persistence_verified: false,
  note_cleanup_verified: false,
  login_form_verified: false,
  authentication_verified: false,
  play_signing_verified: false,
};
fs.mkdirSync(output, { recursive: true });

function adb(...args) {
  return execFileSync('adb', args, { encoding: 'utf8', timeout: 30000 });
}

async function waitForAppPage(context) {
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    const page = context.pages().find(p => {
      try {
        const url = new URL(p.url());
        return url.origin === ORIGIN && url.pathname === '/mercados';
      } catch { return false; }
    });
    if (page) return page;
    await delay(250);
  }
  throw new Error('The APK did not open the expected MomentumVelo page');
}

async function verifyMarketPage(page) {
  await page.waitForLoadState('domcontentloaded');
  await page.locator('#global-assets a').first().waitFor({ state: 'visible', timeout: 45000 });
  assert.equal(new URL(page.url()).origin, ORIGIN);
  assert.match(await page.title(), /MomentumVelo/);
  assert.match(await page.locator('#markets-title').innerText(), /Tus mercados/);
  assert.equal(await page.locator('#global-search').isEditable(), true);
}

function verifyNoNativeCrash(serial) {
  const runtime = adb('-s', serial, 'logcat', '-d', '-v', 'brief', 'AndroidRuntime:E', '*:S');
  fs.writeFileSync(path.join(output, 'web-android-runtime.txt'), runtime);
  for (const block of runtime.split('FATAL EXCEPTION:').slice(1)) {
    assert.doesNotMatch(block, /Process:\s*app\.momentumvelo(?:,|\s)/);
  }
  const exits = adb('-s', serial, 'shell', 'dumpsys', 'activity', 'exit-info', PACKAGE);
  fs.writeFileSync(path.join(output, 'web-process-exit-info.txt'), exits);
  assert.doesNotMatch(exits, /reason=\s*[456]\b/);
}

async function main() {
  let device, context, page, serial, stage = 'emulator_guard';
  try {
    // Validate before Playwright installs its automation driver on any device.
    const connected = adb('devices').split('\n').slice(1)
      .map(line => line.trim().split(/\s+/)).filter(parts => parts[1] === 'device');
    assert.equal(connected.length, 1, 'Exactly one isolated emulator is required');
    serial = connected[0][0];
    assert.match(serial, /^emulator-\d+$/);
    assert.equal(adb('-s', serial, 'shell', 'getprop', 'ro.kernel.qemu').trim(), '1');
    assert.equal(adb('-s', serial, 'shell', 'getprop', 'ro.build.version.sdk').trim(), '36');
    const native = JSON.parse(fs.readFileSync(path.join(output, 'native-startup.json'), 'utf8'));
    assert.equal(native.passed, true, 'The same APK must pass the native check first');
    report.apk_sha256 = native.apk_sha256;
    report.api = native.api;
    report.abi = native.abi;

    stage = 'browser_preparation';
    [device] = await android.devices();
    assert.equal(device.serial(), serial);
    device.setDefaultTimeout(60000);
    // Chromium's testing entry point; no consent screens or Google account used.
    adb('-s', serial, 'shell', 'am', 'set-debug-app', '--persistent', 'com.android.chrome');
    // Playwright supplies --disable-fre and --no-default-browser-check itself.
    context = await device.launchBrowser();
    context.setDefaultTimeout(45000);
    adb('-s', serial, 'logcat', '-c');

    for (let number = 1; number <= 3; number++) {
      stage = `web_launch_${number}`;
      adb('-s', serial, 'shell', 'am', 'force-stop', PACKAGE);
      const launched = adb('-s', serial, 'shell', 'am', 'start', '-W',
        '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER',
        '-f', '0x10200000', '-n', `${PACKAGE}/.LauncherActivity`);
      assert.match(launched, /^Status:\s*ok\s*$/m);
      assert.doesNotMatch(launched, /Error:|Exception/);
      page = await waitForAppPage(context);
      await verifyMarketPage(page);
      const activities = adb('-s', serial, 'shell', 'dumpsys', 'activity', 'activities');
      const foreground = activities.match(/(?:mResumedActivity|topResumedActivity)[^\n]*/)?.[0] || '';
      assert.match(foreground, /com\.android\.chrome\//);
      assert.doesNotMatch(foreground, /FirstRun/);
      verifyNoNativeCrash(serial);
      await page.screenshot({ path: path.join(output, `web-startup-${number}.png`) });
      report.native_launches.push({ number, web_content_verified: true, browser_first_run: false });
      adb('-s', serial, 'shell', 'input', 'keyevent', 'KEYCODE_HOME');
    }

    stage = 'asset_navigation';
    // Bring the app back after the last background/resume check.
    adb('-s', serial, 'shell', 'am', 'start', '-W', '-a', 'android.intent.action.MAIN',
      '-c', 'android.intent.category.LAUNCHER', '-f', '0x10200000', '-n', `${PACKAGE}/.LauncherActivity`);
    page = await waitForAppPage(context);
    await page.locator('#global-search').fill('Apple');
    await page.locator('#global-assets').getByRole('link', { name: 'Apple', exact: true }).click();
    await page.waitForURL(url => url.origin === ORIGIN && url.searchParams.get('activo') === 'NASDAQ:AAPL');
    await page.locator('#market-note').waitFor({ state: 'visible' });
    assert.match(await page.locator('#quote-title').innerText(), /Apple/);
    report.asset_navigation_verified = true;

    stage = 'note_persistence';
    const original = await page.locator('#market-note').inputValue();
    assert.equal(original, '', 'This test requires an empty, disposable browser profile');
    const fixture = 'QA Android: nota temporal del emulador';
    await page.locator('#market-note').fill(fixture);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#market-note').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#market-note').inputValue(), fixture);
    report.note_persistence_verified = true;
    await page.locator('#market-note').fill('');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#market-note').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#market-note').inputValue(), '');
    report.note_cleanup_verified = true;
    await page.locator('#asset-view-tools').getByRole('link', { name: 'Volver a Mercados' }).click();
    await verifyMarketPage(page);

    stage = 'login_form';
    await page.locator('a.brand').click();
    await page.locator('[data-auth-link]').click();
    await page.waitForURL(url => url.origin === ORIGIN && url.pathname === '/login');
    await page.locator('[data-clerk-mount] input[name="identifier"], [data-clerk-mount] input[name="emailAddress"]')
      .first().waitFor({ state: 'visible', timeout: 45000 });
    assert.equal(await page.locator('[data-auth-view]').isVisible(), false);
    assert.equal(await page.locator('[data-auth-retry]').isVisible(), false);
    await page.screenshot({ path: path.join(output, 'android-login-form.png') });
    report.login_form_verified = true;
    verifyNoNativeCrash(serial);
    report.passed = true;
  } catch (error) {
    report.failure_stage = stage;
    // Do not put vendor request URLs, headers or cookies in public CI logs.
    report.failure = error.name === 'TimeoutError' ? 'Timed out waiting for the required page control' : 'Required Android web check failed';
    if (page && !page.isClosed()) await page.screenshot({ path: path.join(output, 'web-failure.png') }).catch(() => {});
    process.exitCode = 1;
  } finally {
    await context?.close().catch(() => {});
    await device?.close().catch(() => {});
    if (serial) {
      try { adb('-s', serial, 'shell', 'am', 'clear-debug-app'); } catch {}
    }
    fs.writeFileSync(path.join(output, 'web-startup.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report));
  }
}

main();
