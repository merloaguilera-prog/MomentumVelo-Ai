'use strict';
// Experimental analog-based, walk-forward candidate. No production imports.
const { defaults } = require('../anticipation-core.js');
const ADAPTIVE = Object.freeze({
  name: 'adaptive-analogs-v1',
  minTraining: 40,
  maxTraining: 120,
  neighbors: 15,
  minVotes: 10,
  minMargin: 5,
  maxDistance: 1.5
});
const clip = (x, bound = 3) => Math.max(-bound, Math.min(bound, x));
const validBar = r => r && Number.isFinite(r.open) && r.open > 0 &&
  Number.isFinite(r.close) && r.close > 0 && Number.isFinite(r.volume) && r.volume >= 0;
const logReturn = (a, b) => Math.log(a) - Math.log(b);

function config(options) {
  const o = { ...defaults, ...options };
  if (!Number.isInteger(o.lookback) || o.lookback < 10 || o.lookback > 252 ||
      !Number.isInteger(o.horizon) || o.horizon < 1 || o.horizon > 20 ||
      !Number.isFinite(o.targetPercent) || o.targetPercent <= 0 || o.targetPercent > 50)
    throw Error('Invalid adaptive candidate configuration');
  return o;
}

// Features use only data available at the candidate origin (including its close).
function features(rows, i, lookback) {
  if (i < lookback) return null;
  const bars = rows.slice(i - lookback, i + 1);
  if (!bars.every(validBar)) return null;
  const origin = bars.at(-1), past = bars.slice(0, -1);
  const meanVolume = past.reduce((s, b) => s + b.volume / lookback, 0);
  if (!(meanVolume > 0) || !(origin.volume > 0)) return null;
  const returns = bars.slice(1).map((b, j) => logReturn(b.close, bars[j].close));
  const mean = returns.reduce((s, v) => s + v / lookback, 0);
  const sigma = Math.sqrt(returns.reduce((s, v) => s + (v - mean) ** 2 / lookback, 0));
  const norm = Math.max(sigma, 0.002); // Numerical floor, not fitted to outcomes.
  const logPrices = past.map(b => Math.log(b.close));
  const high = Math.max(...logPrices), low = Math.min(...logPrices);
  const range = high - low;
  const position = range > 0 ? 2 * (Math.log(origin.close) - low) / range - 1 : 0;
  const vector = [
    clip(logReturn(origin.close, rows[i - 3].close) / (Math.sqrt(3) * norm)),
    clip(logReturn(origin.close, rows[i - 10].close) / (Math.sqrt(10) * norm)),
    clip(logReturn(origin.close, origin.open) / norm),
    clip(position),
    clip(Math.log(origin.volume) - Math.log(meanVolume)),
    clip(Math.log(norm / 0.02))
  ];
  return vector.every(Number.isFinite) ? vector : null;
}

// Label from precisely the same next-open / future-close target as the audit.
// A window hitting both directions is ambiguous, not an up or down vote.
function resolvedLabel(rows, i, o) {
  const future = rows.slice(i + 1, i + o.horizon + 1);
  if (future.length !== o.horizon || !future.every(validBar)) return null;
  const entry = future[0].open;
  const changes = future.map(b => b.close / entry - 1);
  if (!changes.every(Number.isFinite)) return null;
  const target = o.targetPercent / 100;
  const up = changes.some(v => v >= target), down = changes.some(v => -v >= target);
  return up === down ? 'neutral' : up ? 'up' : 'down';
}

function adaptiveDecision(rows, options = {}) {
  const o = config(options);
  if (!Array.isArray(rows) || rows.length > 10000) throw Error('Invalid adaptive series');
  const i = rows.length - 1, current = features(rows, i, o.lookback);
  const abstain = (reason, extra = {}) => ({ direction: null, reason, model: ADAPTIVE.name,
    status: 'experimental-unvalidated', calibratedProbability: null, ...extra });
  if (!current) return abstain('insufficient-or-invalid-origin-data');
  const training = [];
  // Training labels end no later than the current close. Backwards stride
  // equals horizon: past outcome windows are disjoint, not daily duplicates.
  for (let j = i - o.horizon, n = 0; j >= o.lookback && n < ADAPTIVE.maxTraining; j -= o.horizon, n++) {
    const vector = features(rows, j, o.lookback);
    const label = resolvedLabel(rows, j, o);
    if (!vector || !label) continue;
    const distance = Math.sqrt(vector.reduce((s, v, k) => s + (v - current[k]) ** 2, 0) / current.length);
    training.push({ origin: j, through: j + o.horizon, label, distance });
  }
  const diagnostics = { trainingCount: training.length, trainingThrough: training.length ? training[0].through : null };
  if (training.length < ADAPTIVE.minTraining) return abstain('insufficient-resolved-history', diagnostics);
  // Fixed distance and consensus parameters; no tuning on the evaluation data.
  const nearest = training.filter(row => row.distance <= ADAPTIVE.maxDistance)
    .sort((a, b) => a.distance - b.distance || b.origin - a.origin)
    .slice(0, ADAPTIVE.neighbors);
  const votes = { up: 0, down: 0, neutral: 0 };
  for (const row of nearest) votes[row.label]++;
  const details = { ...diagnostics, neighbors: nearest.length, votes };
  if (nearest.length < ADAPTIVE.neighbors) return abstain('insufficient-similar-patterns', details);
  const direction = votes.up > votes.down ? 'up' : 'down';
  const other = direction === 'up' ? 'down' : 'up';
  if (votes[direction] < ADAPTIVE.minVotes || votes[direction] - votes[other] < ADAPTIVE.minMargin)
    return abstain('no-directional-consensus', details);
  return { direction, reason: 'historical-analog-consensus', model: ADAPTIVE.name,
    status: 'experimental-unvalidated', calibratedProbability: null, ...details };
}

function adaptiveLatest(rows, options) {
  const decision = adaptiveDecision(rows, options);
  return decision.direction === null ? null : decision;
}

module.exports = { adaptiveDecision, adaptiveLatest, ADAPTIVE, analogFeatures: features };
