'use strict';
// Research only. Compare directional target occurrence to its own historical
// base rate. No majority vote across the much larger no-event class.
const { defaults } = require('../anticipation-core.js');
const { analogFeatures } = require('./research-adaptive-candidate.cjs');
const RELATIVE = Object.freeze({
  name: 'relative-analog-lift-v1',
  minTraining: 40, maxTraining: 120, maxDistance: 1.75, bandwidth: 0.75,
  minEffectiveNeighbors: 12, priorStrength: 8, minPositiveNeighbors: 3,
  minScore: 0.18, minAbsoluteLift: 0.04, minRelativeLift: 1.25,
  minDirectionalMargin: 0.04
});
const dirs = ['up', 'down'];
const validPrice = x => Number.isFinite(x) && x > 0;
const config = options => {
  const o = { ...defaults, ...options };
  if (!Number.isInteger(o.lookback) || o.lookback < 10 || o.lookback > 252 ||
      !Number.isInteger(o.horizon) || o.horizon < 1 || o.horizon > 20 ||
      !Number.isFinite(o.targetPercent) || o.targetPercent <= 0 || o.targetPercent > 50)
    throw Error('Invalid relative analog configuration');
  return o;
};

// Both directions can occur in one window; train two separate binary targets.
// No label is computed for a window beyond the currently available prefix.
function binaryTargets(rows, i, o) {
  const future = rows.slice(i + 1, i + o.horizon + 1);
  if (future.length !== o.horizon || !future.every(b => validPrice(b.open) && validPrice(b.close))) return null;
  const entry = future[0].open;
  const ratios = future.map(b => b.close / entry - 1);
  if (!ratios.every(Number.isFinite)) return null;
  const t = o.targetPercent / 100;
  return { up: ratios.some(r => r >= t), down: ratios.some(r => -r >= t) };
}
const result = (direction, reason, extra = {}) => ({
  direction, reason, model: RELATIVE.name, status: 'experimental-unvalidated',
  calibratedProbability: null, ...extra
});

// Scores are shrinkage estimates of target frequency, not calibrated forecasts.
function scoreAnalogs(training) {
  const diagnostics = { trainingCount: training.length };
  if (training.length < RELATIVE.minTraining) return result(null, 'insufficient-resolved-history', diagnostics);
  const local = training.filter(x => x.distance <= RELATIVE.maxDistance).map(x => ({
    ...x, weight: Math.exp(-0.5 * (x.distance / RELATIVE.bandwidth) ** 2)
  }));
  const weight = local.reduce((sum, x) => sum + x.weight, 0);
  const weightSquared = local.reduce((sum, x) => sum + x.weight ** 2, 0);
  const effective = weightSquared > 0 ? weight ** 2 / weightSquared : 0;
  // Normalize weight to Kish effective sample size before adding the prior.
  // This avoids treating many tiny weights as many independent observations.
  const metrics = Object.fromEntries(dirs.map(d => {
    const baseEvents = training.filter(x => x.targets[d]).length;
    const baseRate = baseEvents / training.length;
    const localEvents = local.filter(x => x.targets[d]).length;
    const weightedEvents = local.reduce((sum, x) => sum + (x.targets[d] ? x.weight : 0), 0);
    const localRate = weight > 0 ? weightedEvents / weight : null;
    const score = localRate === null ? null :
      (effective * localRate + RELATIVE.priorStrength * baseRate) / (effective + RELATIVE.priorStrength);
    return [d, { baseEvents, baseRate, localEvents, localRate, score,
      absoluteLift: score === null ? null : score - baseRate,
      relativeLift: baseRate > 0 && score !== null ? score / baseRate : null }];
  }));
  const details = { ...diagnostics, neighbors: local.length, effectiveNeighbors: effective, metrics };
  if (effective < RELATIVE.minEffectiveNeighbors) return result(null, 'insufficient-effective-neighbors', details);
  const qualifies = d => {
    const m = metrics[d];
    return m.localEvents >= RELATIVE.minPositiveNeighbors && m.score >= RELATIVE.minScore &&
      m.absoluteLift >= RELATIVE.minAbsoluteLift && m.relativeLift !== null && m.relativeLift >= RELATIVE.minRelativeLift;
  };
  const eligible = dirs.filter(qualifies);
  if (!eligible.length) return result(null, 'insufficient-directional-lift', details);
  // No forced signal when strong estimates disagree or both directions qualify.
  const direction = eligible.length === 1 ? eligible[0] : null;
  if (!direction || metrics[direction].score - metrics[direction === 'up' ? 'down' : 'up'].score < RELATIVE.minDirectionalMargin)
    return result(null, 'ambiguous-direction', details);
  return result(direction, 'directional-lift-with-support', details);
}

function relativeDecision(rows, options = {}) {
  const o = config(options);
  if (!Array.isArray(rows) || rows.length > 10000) throw Error('Invalid relative analog series');
  const i = rows.length - 1, current = analogFeatures(rows, i, o.lookback);
  if (!current) return result(null, 'insufficient-or-invalid-origin-data');
  const training = [];
  for (let j = i - o.horizon, n = 0; j >= o.lookback && n < RELATIVE.maxTraining; j -= o.horizon, n++) {
    const vector = analogFeatures(rows, j, o.lookback), targets = binaryTargets(rows, j, o);
    if (!vector || !targets) continue;
    const distance = Math.sqrt(vector.reduce((s, v, k) => s + (v - current[k]) ** 2, 0) / current.length);
    training.push({ origin: j, through: j + o.horizon, targets, distance });
  }
  return { ...scoreAnalogs(training), trainingThrough: training.length ? training[0].through : null };
}
function relativeLatest(rows, options) {
  const d = relativeDecision(rows, options);
  return d.direction === null ? null : d;
}
module.exports = { RELATIVE, relativeDecision, relativeLatest, scoreAnalogs, binaryTargets };
