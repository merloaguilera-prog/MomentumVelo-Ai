'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { executionAudit } = require('../scripts/research-execution-audit.cjs');
const { auditOffsets } = require('../scripts/research-execution-offsets.cjs');
const { latest } = require('../anticipation-core.js');

const opts = { lookback: 5, horizon: 2, targetPercent: 3 };
function fixture() {
  // Synthetic prices only: an up move followed by a down move, each
  // returning to entry by its fixed-horizon exit.
  return Array.from({ length: 10 }, (_, i) => ({
    date: new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10),
    open: 100, close: i === 6 ? 104 : i === 8 ? 96 : 100, volume: 1000
  }));
}

test('fixed windows count hits, false alarms, missed moves and per-side costs', () => {
  const report = executionAudit(fixture(), () => ({ direction: 'up' }), opts, 5, [0, 50]);
  assert.equal(report.status, 'experimental-unvalidated');
  assert.equal(report.windows, 2);
  assert.deepEqual(report.results.candidate.up, { tp: 1, fp: 1, fn: 0, tn: 0, precision: .5, recall: 1 });
  assert.deepEqual(report.results.candidate.down, { tp: 0, fp: 0, fn: 1, tn: 1, precision: null, recall: 0 });
  assert.equal(report.results.candidate.trades, 2);
  assert.equal(report.results.candidate.grossSum, 0);
  assert.ok(Math.abs(report.results.candidate.netSum[1] + .02) < 1e-12);
  assert.deepEqual(report.results.candidate, report.results.alwaysUp);
  assert.equal(report.results.noSignal.trades, 0);
});

test('legitimate absent signal leaves false negatives, not trades', () => {
  for (const signal of [null, undefined]) {
    const report = executionAudit(fixture(), () => signal, opts, 5);
    assert.deepEqual(report.results.candidate, report.results.noSignal);
    assert.equal(report.results.candidate.up.fn, 1);
    assert.equal(report.results.candidate.down.fn, 1);
  }
});

test('invalid signal payloads fail rather than silently counting as no signal', () => {
  for (const signal of [{ direction: 'sideways' }, { direction: '' }, {}, { direction: null }, 'up', Promise.resolve(null)]) {
    assert.throws(() => executionAudit(fixture(), () => signal, opts, 5), /invalid candidate signal/i);
  }
});

test('down direction is measured against down targets', () => {
  const report = executionAudit(fixture(), () => ({ direction: 'down' }), opts, 5);
  assert.deepEqual(report.results.candidate, report.results.alwaysDown);
  assert.equal(report.results.candidate.down.tp, 1);
  assert.equal(report.results.candidate.up.fn, 1);
});

test('each call observes only prices through the fixed origin', () => {
  const rows = fixture();
  const snapshots = [];
  executionAudit(rows, past => {
    snapshots.push(past.map(r => r.close));
    return null;
  }, opts, 5);
  assert.deepEqual(snapshots, [rows.slice(0, 6).map(r => r.close), rows.slice(0, 8).map(r => r.close)]);
  const changed = fixture();
  changed[6].close = 500;
  let first;
  executionAudit(changed, past => {
    first ??= past.map(r => r.close);
    return null;
  }, opts, 5);
  assert.deepEqual(first, snapshots[0]);
});

test('candidate modifications cannot corrupt source rows, subsequent origins or audit configuration', () => {
  const rows = fixture(), config = { ...opts };
  const expected = executionAudit(fixture(), () => ({ direction: 'up' }), { ...opts }, 5);
  const seen = [];
  const report = executionAudit(rows, (past, candidateOptions) => {
    seen.push([past[0].close, candidateOptions.horizon]);
    past[0].close = 999;
    candidateOptions.horizon = 3;
    return { direction: 'up' };
  }, config, 5);
  assert.deepEqual(seen, [[100, 2], [100, 2]]);
  assert.deepEqual(rows, fixture());
  assert.deepEqual(config, opts);
  assert.deepEqual(report, expected);
});

test('offsets remain separate, with no incomplete windows', () => {
  const report = auditOffsets(fixture(), () => null, opts, 5);
  assert.deepEqual(report.offsets.map(r => [r.offset, r.windows]), [[0, 2], [1, 1]]);
  assert.equal(report.status, 'experimental-unvalidated');
  assert.throws(() => auditOffsets(fixture(), () => ({ direction: 'invalid' }), opts, 5), /invalid candidate signal/i);
});

test('actual experimental candidate integrates with evaluator using synthetic volume and price history', () => {
  const rows = fixture();
  [95, 96, 97, 98, 100, 99.5, 104, 100, 96, 100].forEach((close, i) => { rows[i].close = close; });
  rows[5].volume = 2000;
  assert.equal(latest(rows.slice(0, 6), opts).direction, 'up');
  const report = executionAudit(rows, latest, opts, 5);
  assert.equal(report.results.candidate.up.tp, 1);
  assert.equal(report.results.candidate.trades, 1);
  assert.equal(report.results.candidate.down.fn, 1);
});

test('fixed volume and volatility regimes classify using known signal-date data', () => {
  const rows = fixture();
  rows[5].volume = 2000; // 2x preceding mean; first window has flat past prices.
  const report = executionAudit(rows, () => ({ direction: 'up' }), opts, 5);
  assert.deepEqual(report.regimeThresholds, { relativeVolume: 1.5, dailyLogReturnStdDev: .02 });
  assert.equal(report.regimes.volume.elevated.windows, 1);
  assert.equal(report.regimes.volume.elevated.results.candidate.up.tp, 1);
  assert.equal(report.regimes.volume.belowThreshold.results.candidate.up.fp, 1);
  assert.equal(report.regimes.volatility.belowThreshold.results.candidate.up.tp, 1);
  assert.equal(report.regimes.volatility.elevated.results.candidate.up.fp, 1);
});

test('each regime dimension partitions windows and reproduces all aggregate accounting', () => {
  const report = executionAudit(fixture(), () => ({ direction: 'down' }), opts, 5);
  for (const dimension of Object.values(report.regimes)) {
    const groups = Object.values(dimension);
    const sum = fn => groups.reduce((s, g) => s + fn(g), 0);
    assert.equal(sum(g => g.windows), report.windows);
    for (const [name, expected] of Object.entries(report.results)) {
      for (const direction of ['up', 'down']) {
        for (const key of ['tp', 'fp', 'fn', 'tn']) {
          assert.equal(sum(g => g.results[name][direction][key]), expected[direction][key]);
        }
      }
      assert.equal(sum(g => g.results[name].trades), expected.trades);
      assert.ok(Math.abs(sum(g => g.results[name].grossSum) - expected.grossSum) < 1e-12);
      expected.netSum.forEach((value, j) => assert.ok(Math.abs(sum(g => g.results[name].netSum[j]) - value) < 1e-12));
    }
  }
});

test('future price and volume changes cannot alter the origin regime assignment', () => {
  const original = fixture().slice(0, 8);
  const changed = original.map((r, i) => i > 5 ? { ...r, close: 500, volume: 1000000 } : r);
  const a = executionAudit(original, () => null, opts, 5);
  const b = executionAudit(changed, () => null, opts, 5);
  const counts = r => Object.values(r.regimes).map(dim => Object.values(dim).map(g => g.windows));
  assert.deepEqual(counts(a), counts(b));
  assert.notDeepEqual(a.results, b.results);
});

test('zero reference volume and empty strata are explicitly unavailable, not successes', () => {
  const rows = fixture();
  rows.slice(0, 5).forEach(r => { r.volume = 0; });
  rows[7].volume = 100;
  const report = executionAudit(rows, () => null, opts, 5);
  assert.equal(report.regimes.volume.unavailable.windows, 1);
  assert.equal(report.regimes.volume.elevated.windows, 0);
  assert.equal(report.regimes.volume.elevated.results.candidate.up.precision, null);
  assert.equal(report.regimes.volume.elevated.results.candidate.up.recall, null);
});

test('primary execution counts down alerts but never opens a short; stress charges weekend days', () => {
  const rows = fixture().slice(0, 8);
  rows.forEach((r, i) => { r.date = new Date(Date.UTC(2025, 0, i < 7 ? i + 4 : i + 6)).toISOString().slice(0, 10); });
  // Entry Fri Jan 10, exit Mon Jan 13: inclusive four calendar days, despite two bars.
  rows[6].close = 96;
  rows[7].close = 95;
  const report = executionAudit(rows, () => ({ direction: 'down' }), opts, 5, [0, 50]);
  const s = report.results.candidate;
  assert.equal(report.executionPolicy.primary, 'long-only-down-alerts-not-trades');
  assert.equal(s.down.tp, 1);
  assert.deepEqual(s.longOnly, { trades: 0, downAlerts: 1, grossSum: 0, netSum: [0, 0] });
  assert.equal(s.hypotheticalShort.trades, 1);
  assert.equal(s.hypotheticalShort.borrowCalendarDays, 4);
  const approx = (x, y) => assert.ok(Math.abs(x - y) < 1e-12, x + ' != ' + y);
  approx(s.hypotheticalShort.grossSum, .05);
  const rates = s.hypotheticalShort.scenarios;
  assert.deepEqual(rates.map(x => x.rateBpsPerCalendarDay), [0,5,20]);
  approx(rates[0].netSum[0], .05);
  approx(rates[1].borrowCostSum, .002);
  approx(rates[2].netSum[0], .042);
  approx(rates[2].netSum[1], .05 - .005 * 1.95 - .008);
});

test('long costs remain unchanged and noSignal makes no trades or borrowing charges', () => {
  const r = executionAudit(fixture(), () => ({ direction: 'up' }), opts, 5);
  const s = r.results.candidate, n = r.results.noSignal;
  assert.deepEqual(s.longOnly.netSum, s.netSum);
  assert.equal(s.longOnly.trades, s.trades);
  assert.equal(s.hypotheticalShort.trades, 0);
  assert.equal(n.longOnly.trades, 0);
  assert.equal(n.longOnly.downAlerts, 0);
  assert.equal(n.hypotheticalShort.borrowCalendarDays, 0);
  assert.ok(n.hypotheticalShort.scenarios.every(s => s.borrowCostSum === 0 && s.netSum.every(v => v === 0)));
});

test('mixed signals partition primary long execution and hypothetical short diagnostics', () => {
  const report = executionAudit(fixture(), p => ({direction: p.length === 6 ? 'up' : 'down'}), opts, 5);
  const s = report.results.candidate;
  assert.equal(s.trades, 2);
  assert.equal(s.longOnly.trades, 1);
  assert.equal(s.longOnly.downAlerts, 1);
  assert.equal(s.hypotheticalShort.trades, 1);
  s.netSum.forEach((v, j) => assert.ok(Math.abs(v - s.longOnly.netSum[j] - s.hypotheticalShort.scenarios[0].netSum[j]) < 1e-12));
});

test('ambiguous two-target windows are counted separately from exclusive moves', () => {
  const rows = fixture();
  rows[6].close = 104; rows[7].close = 96;
  rows[8].close = 100; rows[9].close = 100;
  const report = executionAudit(rows, () => ({ direction: 'up' }), opts, 5);
  assert.deepEqual(report.targetCounts, { upOnly: 0, downOnly: 0, both: 1, neither: 1 });
  assert.equal(report.results.candidate.up.tp, 1); // inclusive metric
  assert.equal(report.results.candidate.down.fn, 1);
  for (const dimension of Object.values(report.regimes)) {
    for (const name of Object.keys(report.targetCounts)) {
      assert.equal(Object.values(dimension).reduce((s,g)=>s+g.targetCounts[name],0),report.targetCounts[name]);
    }
  }
});

test('both regime partitions preserve long-only and stressed short accounting', () => {
  const report = executionAudit(fixture(), p => ({direction: p.length === 6 ? 'up' : 'down'}), opts, 5);
  for (const dimension of Object.values(report.regimes)) {
    const groups = Object.values(dimension);
    const sum = fn => groups.reduce((s,g)=>s+fn(g.results.candidate),0);
    const a=report.results.candidate;
    for(const k of ['trades','downAlerts','grossSum']) assert.equal(sum(g=>g.longOnly[k]),a.longOnly[k]);
    for(const k of ['trades','borrowCalendarDays','grossSum']) assert.equal(sum(g=>g.hypotheticalShort[k]),a.hypotheticalShort[k]);
    for(let i=0;i<a.hypotheticalShort.scenarios.length;i++){
      assert.ok(Math.abs(sum(g=>g.hypotheticalShort.scenarios[i].borrowCostSum)-a.hypotheticalShort.scenarios[i].borrowCostSum)<1e-12);
      a.netSum.forEach((_,j)=>assert.ok(Math.abs(sum(g=>g.hypotheticalShort.scenarios[i].netSum[j])-a.hypotheticalShort.scenarios[i].netSum[j])<1e-12));
    }
  }
});
