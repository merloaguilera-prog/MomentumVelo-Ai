'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { adaptiveDecision, adaptiveLatest, ADAPTIVE } = require('../scripts/research-adaptive-candidate.cjs');
const { executionAudit } = require('../scripts/research-execution-audit.cjs');
const { latest, defaults } = require('../anticipation-core.js');

// Deliberate synthetic repeating motifs, not market evidence.
function motif(n, sign) {
  let price = 100;
  return Array.from({ length: n }, (_, i) => {
    const open = price;
    price *= 1 + (i % 5 === 1 ? .05 * sign : -.01 * sign);
    return { date: new Date(Date.UTC(2020, 0, i + 1)).toISOString().slice(0, 10),
      open, close: price, volume: 1000 };
  });
}
test('learns an exclusive upward target from resolved synthetic analogs', () => {
  const d = adaptiveDecision(motif(301, 1));
  assert.equal(d.direction, 'up');
  assert.equal(d.calibratedProbability, null);
  assert.equal(d.votes.up, ADAPTIVE.neighbors);
  assert.equal(d.status, 'experimental-unvalidated');
});
test('learns downward targets separately from upward targets', () => {
  assert.equal(adaptiveLatest(motif(301, -1)).direction, 'down');
});
test('flat histories do not manufacture a directional alert', () => {
  const d = adaptiveDecision(motif(301, 0));
  assert.equal(d.direction, null);
  assert.equal(d.reason, 'no-directional-consensus');
  assert.equal(d.votes.neutral, ADAPTIVE.neighbors);
});
test('missing origin volume or insufficient resolved history suppress signals', () => {
  const rows = motif(301, 1);
  rows.at(-1).volume = 0;
  assert.equal(adaptiveDecision(rows).reason, 'insufficient-or-invalid-origin-data');
  assert.equal(adaptiveDecision(motif(100, 1)).reason, 'insufficient-resolved-history');
  assert.equal(adaptiveLatest(motif(100, 1)), null);
});
test('past resolved labels end no later than origin and learning uses a bounded trailing grid', () => {
  const d = adaptiveDecision(motif(1001, 1));
  assert.equal(d.trainingCount, ADAPTIVE.maxTraining);
  assert.equal(d.trainingThrough, 1000);
  assert.ok(d.trainingCount >= ADAPTIVE.minTraining);
});
test('future bars cannot affect a decision at the same origin; input not mutated', () => {
  const a = motif(306, 1), b = structuredClone(a);
  for (const row of b.slice(301)) {
    row.open *= 3;
    row.close *= .1;
    row.volume = 99999;
  }
  const prefix = a.slice(0, 301), snapshot = structuredClone(prefix);
  assert.deepEqual(adaptiveDecision(prefix), adaptiveDecision(b.slice(0, 301)));
  assert.deepEqual(prefix, snapshot);
  const x = executionAudit(a, adaptiveLatest, defaults, 300);
  const y = executionAudit(b, adaptiveLatest, defaults, 300);
  assert.equal(x.windows, 1);
  assert.equal(y.windows, 1);
  assert.equal(x.results.candidate.trades, 1);
  assert.equal(y.results.candidate.trades, 1);
  assert.notDeepEqual(x.results.candidate, y.results.candidate); // only outcome changes
});
test('price and volume rescaling do not change the analog voting decision', () => {
  const a = motif(301, -1);
  const b = a.map(r => ({ ...r, open: r.open * 100, close: r.close * 100, volume: r.volume * 20 }));
  const x = adaptiveDecision(a), y = adaptiveDecision(b);
  assert.equal(x.direction, y.direction);
  assert.deepEqual(x.votes, y.votes);
});
test('both candidates use identical target windows, reference methods and costs', () => {
  const rows = motif(351, 1), existing = executionAudit(rows, latest, defaults, 300);
  const adaptive = executionAudit(rows, adaptiveLatest, defaults, 300);
  assert.equal(adaptive.windows, existing.windows);
  assert.equal(adaptive.windows, 10);
  for (const name of ['momentum3', 'alwaysUp', 'alwaysDown', 'noSignal']) {
    assert.deepEqual(adaptive.results[name], existing.results[name]);
  }
  assert.deepEqual(adaptive.costBpsPerSide, existing.costBpsPerSide);
  assert.equal(adaptive.results.candidate.up.tp, 10);
});

test('two-sided whipsaw patterns produce neutral analog labels and abstention', () => {
  const rows = Array.from({length:301}, (_,i)=>({
    date: new Date(Date.UTC(2020,0,i+1)).toISOString().slice(0,10),
    open:100, close:i%2?104:96, volume:1000
  }));
  const d=adaptiveDecision(rows);
  assert.equal(d.direction,null);
  assert.equal(d.reason,'no-directional-consensus');
  assert.equal(d.votes.neutral,ADAPTIVE.neighbors);
  const a=executionAudit(rows.concat(rows.slice(0,5).map((r,i)=>({...r,date:new Date(Date.UTC(2020,0,302+i)).toISOString().slice(0,10)}))),adaptiveLatest,defaults,300);
  assert.equal(a.windows,1);
  assert.equal(a.targetCounts.both,1);
  assert.equal(a.results.candidate.up.fn,1);
  assert.equal(a.results.candidate.down.fn,1);
  assert.equal(a.results.candidate.longOnly.trades,0);
});
