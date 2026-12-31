#!/usr/bin/env node
"use strict";
// Verify the exact checked-out website independently of the installed TWA.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { _android: android } = require("playwright-core");
const { CANDIDATE_ORIGIN, protectCandidateContext, verifyCandidateNavigation } = require("./web-qa-core.cjs");

const output = path.resolve(process.argv[2] || "android/qa-output");
fs.mkdirSync(output, { recursive: true });
const reportFile = path.join(output, "candidate-web-startup.json");
const report = {
  passed: false,
  candidate_web_navigation_verified: false,
  scope: "Exact checkout in Chrome on API 36; isolated HTTP responses, no live provider, registration or payments",
  candidate_web_checks: [],
  stage: "emulator_guard"
};
const save = () => fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
const stage = name => { report.stage = name; save(); console.log("Candidate web stage: " + name); };
function adb(...args) {
  return execFileSync("adb", args, { encoding: "utf8", timeout: 30000 });
}

async function main() {
  let serial, device, context, page, emulatorGuardPassed = false;
  try {
    stage("emulator_guard");
    const connected = adb("devices").split("\n").slice(1)
      .map(line => line.trim().split(/\s+/)).filter(parts => parts[1] === "device");
    assert.equal(connected.length, 1, "Exactly one isolated emulator is required");
    serial = connected[0][0];
    assert.match(serial, /^emulator-\d+$/);
    assert.equal(adb("-s", serial, "shell", "getprop", "ro.kernel.qemu").trim(), "1");
    assert.equal(adb("-s", serial, "shell", "getprop", "ro.build.version.sdk").trim(), "36");
    const native = JSON.parse(fs.readFileSync(path.join(output, "native-startup.json"), "utf8"));
    const production = JSON.parse(fs.readFileSync(path.join(output, "web-startup.json"), "utf8"));
    assert.equal(native.passed, true);
    assert.equal(production.passed, true);
    assert.equal(native.apk_sha256, production.apk_sha256);
    report.api = native.api;
    report.apk_sha256 = native.apk_sha256;
    emulatorGuardPassed = true;

    // This is the disposable CI emulator only, never a user's phone.
    stage("fresh_chrome_profile");
    adb("-s", serial, "shell", "am", "force-stop", "com.android.chrome");
    assert.match(adb("-s", serial, "shell", "pm", "clear", "com.android.chrome"), /Success/);
    adb("-s", serial, "shell", "am", "set-debug-app", "--persistent", "com.android.chrome");
    stage("android_driver");
    [device] = await android.devices();
    assert.equal(device.serial(), serial);
    device.setDefaultTimeout(45000);
    stage("chrome_launch");
    context = await device.launchBrowser({ serviceWorkers: "block" });
    context.setDefaultTimeout(20000);
    context.setDefaultNavigationTimeout(25000);
    stage("isolated_routes");
    await protectCandidateContext(context, path.resolve(__dirname, ".."));
    stage("candidate_blank_tab");
    page = context.pages().find(tab => !tab.isClosed() && tab.url() === "about:blank");
    if (!page) page = await context.newPage();
    await verifyCandidateNavigation(page, CANDIDATE_ORIGIN, report.candidate_web_checks, stage);
    stage("candidate_screenshot");
    await page.screenshot({ path: path.join(output, "candidate-web-return-home.png"), timeout: 15000 });
    report.candidate_web_navigation_verified = true;
    report.passed = true;
    stage("complete");
  } catch (error) {
    report.failure_stage = report.stage;
    report.failure = error.name === "TimeoutError" ? "Timed out waiting for required browser state" : "Required candidate Android check failed";
    process.exitCode = 1;
    save();
    if (emulatorGuardPassed) {
      // Native screenshot works even if the browser never exposed a page.
      try {
        fs.writeFileSync(path.join(output, "candidate-web-emulator-failure.png"),
          execFileSync("adb", ["-s", serial, "exec-out", "screencap", "-p"], { timeout: 10000, maxBuffer: 8 * 1024 * 1024 }));
      } catch {}
    }
  } finally {
    await context?.close().catch(() => {});
    await device?.close().catch(() => {});
    if (emulatorGuardPassed) {
      try { adb("-s", serial, "shell", "am", "clear-debug-app"); } catch {}
    }
    save();
    console.log(JSON.stringify(report));
  }
}
main().catch(() => { process.exitCode = 1; });
