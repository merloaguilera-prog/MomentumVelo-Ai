'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { RELATIVE, relativeDecision, relativeLatest, scoreAnalogs, binaryTargets } = require('../scripts/research-relative-analog.cjs');
const { executionAudit } = require('../scripts/research-execution-audit.cjs');
const { defaults, latest } = require('../anticipation-core.js');

function sample(signal) {
  return Array.from({ length: 60 }, (_, i) => ({
    distance: i < 20 ? .2 : 2,
    targets: { up: i < 12 && (signal === 'up' || signal === 'both'),
      down: i < 12 && (signal === 'down' || signal === 'both') }
  }));
}
test('rare direction can qualify without a majority of all historical windows', () => {
  for (const dir of ['up', 'down']) {
    const d = scoreAnalogs(sample(dir));
    assert.equal(d.direction, dir);
    assert.equal(d.metrics[dir].baseEvents, 12);
    assert.equal(d.metrics[dir].baseRate, .2);
    assert.ok(d.metrics[dir].score > d.metrics[dir].baseRate);
    assert.ok(d.metrics[dir].score < d.metrics[dir].localRate);
    assert.equal(d.calibratedProbability, null);
  }
});
test('neutral, conflicting, insufficient or nonlocal evidence cannot force an alert', () => {
  assert.equal(scoreAnalogs(sample('none')).reason, 'insufficient-directional-lift');
  assert.equal(scoreAnalogs(sample('both')).reason, 'ambiguous-direction');
  assert.equal(scoreAnalogs(sample('up').slice(0, 20)).reason, 'insufficient-resolved-history');
  const far = sample('up').map(x => ({ ...x, distance: 2 }));
  assert.equal(scoreAnalogs(far).reason, 'insufficient-effective-neighbors');
  const uniform = sample('up').map(x => ({ ...x, distance: .2 }));
  assert.equal(scoreAnalogs(uniform).reason, 'insufficient-directional-lift');
});
const day = i => new Date(Date.UTC(2020, 0, i + 1)).toISOString().slice(0, 10);
function bars(n) {
  let price = 100;
  return Array.from({ length: n }, (_, i) => {
    const open = price, sign = i < 200 ? 0 : i < 400 ? -1 : 1;
    price *= 1 + (i % 5 === 1 ? .05 * sign : -.01 * sign);
    return { date: day(i), open, close: price, volume: 1000 + (i % 5) * 50 };
  });
}
test('independent labels preserve a both-target window and require resolved future', () => {
  const x = [{open:100, close:100},{open:100,close:104},{open:104,close:96},
    {open:96,close:100},{open:100,close:100},{open:100,close:100}];
  assert.deepEqual(binaryTargets(x, 0, defaults), {up:true, down:true});
  assert.equal(binaryTargets(x.slice(0,5), 0, defaults), null);
});
test('walk-forward ledger uses only resolved history; scaling and future mutation cannot change a decision', () => {
  const all = bars(706), prefix = all.slice(0, 701), snapshot = structuredClone(prefix);
  const a = relativeDecision(prefix);
  assert.equal(a.trainingCount, RELATIVE.maxTraining);
  assert.equal(a.trainingThrough, 700);
  const altered = structuredClone(all);
  altered.slice(701).forEach(b => { b.open *= 2; b.close *= 3; b.volume = 99999; });
  assert.deepEqual(a, relativeDecision(altered.slice(0,701)));
  assert.deepEqual(snapshot, prefix);
  const scaled = relativeDecision(prefix.map(b => ({...b,open:b.open*5,close:b.close*5,volume:b.volume*10})));
  assert.equal(a.direction, scaled.direction);
  assert.equal(a.reason, scaled.reason);
  for (const d of ['up','down']) assert.ok(Math.abs(a.metrics[d].score-scaled.metrics[d].score)<1e-10);
  const reference = executionAudit(all, latest, defaults, 700);
  const candidate = executionAudit(all, relativeLatest, defaults, 700);
  assert.equal(candidate.windows, 1);
  assert.deepEqual(candidate.targetCounts, reference.targetCounts);
  for (const name of ['momentum3','alwaysUp','alwaysDown','noSignal']) assert.deepEqual(candidate.results[name],reference.results[name]);
});
test('invalid recent bars or short history abstain explicitly', () => {
  const x = bars(701);
  x.at(-1).volume = 0;
  assert.equal(relativeDecision(x).reason, 'insufficient-or-invalid-origin-data');
  assert.equal(relativeDecision(bars(100)).reason, 'insufficient-resolved-history');
});
