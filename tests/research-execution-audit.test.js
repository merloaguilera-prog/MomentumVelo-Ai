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
