const test = require('node:test');
const assert = require('node:assert/strict');
const { latest, evaluate } = require('../anticipation-core');
function series(prices) { return prices.map((close, i) => ({ date: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0,10), close, volume: i === 5 ? 200 : 100 })); }
const options = { lookback: 5, horizon: 2, targetPercent: 3, volumeRatio: 1.5 };
const prefix = series([100, 101, 100, 102, 101, 101.8]);
test('experimental candidate uses only currently available closes, before the range breakout', () => {
  const s = latest(prefix, options);
  assert.equal(s.direction, 'up'); assert.equal(s.calibratedProbability, null);
  assert.ok(s.close < 102);
  assert.equal(latest(series([100,100,100,100,100,100]), options), null);
});
test('future outcomes cannot change an earlier signal; a full future horizon is required', () => {
  const win = series([100,101,100,102,101,101.8,106,107]);
  const loss = series([100,101,100,102,101,101.8,99,98]);
  const a = evaluate(win, options), b = evaluate(loss, options);
  assert.equal(a.signals[0].date, b.signals[0].date);
  assert.equal(a.signals[0].close, b.signals[0].close);
  assert.equal(a.hits, 1); assert.equal(a.averageLeadBars, 1);
  assert.equal(b.misses, 1); assert.equal(b.profitable, null);
  assert.equal(evaluate(prefix, options).pending, 1);
  assert.equal(evaluate(prefix, options).hitRate, null);
});
test('downside candidates, missing volume and invalid series are handled explicitly', () => {
  assert.equal(latest(series([102,101,102,100,101,100.2]), options).direction, 'down');
  assert.equal(latest(prefix.map(r => ({ ...r, volume: null })), options), null);
  assert.throws(() => latest([...prefix, prefix[0]], options));
  assert.throws(() => latest(prefix, { ...options, horizon: 0 }));
  assert.throws(() => latest([{date:'2026-02-31',close:1}], options));
});
test('reserved evaluation segment excludes earlier signals', () => {
  const rows = series([100,101,100,102,101,101.8,106,107]);
  assert.equal(evaluate(rows, options, { evaluationStartIndex: 6 }).resolved, 0);
});
test('every historical candidate matches the same prefix-only computation', () => {
  const rows = series([100,101,100,102,101,101.8,106,107]);
  for (const signal of evaluate(rows, options).signals) {
    const prefixSignal = latest(rows.slice(0, signal.index + 1), options);
    for (const key of ['date','close','direction','volumeRatio']) assert.equal(signal[key], prefixSignal[key]);
  }
  const result = evaluate(rows, options);
  assert.equal(result.baselinesAtSignalDates.alwaysUp.hitRate, 1);
  assert.equal(result.baselinesAtSignalDates.alwaysDown.hitRate, 0);
});
