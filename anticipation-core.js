(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MomentumAnticipation = factory();
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  // Experimental daily-close rule. A candidate is NOT a calibrated probability.
  const defaults = Object.freeze({ lookback: 20, horizon: 5, targetPercent: 3, proximityPercent: 1, volumeRatio: 1.5 });
  function config(options) {
    const o = { ...defaults, ...options };
    if (!Number.isInteger(o.lookback) || o.lookback < 5 || o.lookback > 252
      || !Number.isInteger(o.horizon) || o.horizon < 1 || o.horizon > 20
      || ![o.targetPercent, o.proximityPercent, o.volumeRatio].every(Number.isFinite)
      || o.targetPercent <= 0 || o.targetPercent > 50 || o.proximityPercent <= 0
      || o.proximityPercent > 5 || o.volumeRatio < 1 || o.volumeRatio > 10) throw Error('Parámetros experimentales incorrectos.');
    return o;
  }
  function validate(rows) {
    if (!Array.isArray(rows) || rows.length > 10000) throw Error('Serie incorrecta.');
    rows.forEach((r, i) => {
      if (!r || typeof r.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)
        || !Number.isFinite(Date.parse(r.date)) || new Date(r.date).toISOString().slice(0, 10) !== r.date
        || !Number.isFinite(r.close) || r.close <= 0
        || (r.volume != null && (!Number.isFinite(r.volume) || r.volume < 0))
        || (i > 0 && r.date <= rows[i - 1].date)) throw Error('Fechas únicas ordenadas y precios positivos requeridos.');
    });
    if (rows.length && !Number.isFinite(Math.max(...rows.map(r => r.close)) / Math.min(...rows.map(r => r.close)) * 100))
      throw Error('Escala de precios fuera de rango.');
  }
  function candidate(rows, index, o) {
    if (index < o.lookback) return null;
    const past = rows.slice(index - o.lookback, index), last = rows[index];
    if (last.volume == null || !past.every(r => r.volume != null)) return null;
    const average = past.reduce((s, r) => s + r.volume / o.lookback, 0);
    if (average <= 0 || last.volume / average < o.volumeRatio) return null;
    const high = Math.max(...past.map(r => r.close)), low = Math.min(...past.map(r => r.close));
    if (high === low) return null;
    const recent = (last.close / rows[index - 3].close - 1) * 100;
    // Candidate BEFORE a closing-price breakout, with directional momentum + volume.
    const up = last.close <= high && last.close >= high * (1 - o.proximityPercent / 100) && recent > 0;
    const down = last.close >= low && last.close <= low * (1 + o.proximityPercent / 100) && recent < 0;
    if (![recent, last.volume / average].every(Number.isFinite) || up === down) return null;
    return { date: last.date, index, close: last.close, direction: up ? 'up' : 'down',
      horizon: o.horizon, targetPercent: o.targetPercent, volumeRatio: last.volume / average,
      status: 'experimental', calibratedProbability: null };
  }
  function latest(rows, options = {}) {
    validate(rows);
    return candidate(rows, rows.length - 1, config(options));
  }
  function evaluate(rows, options = {}, { evaluationStartIndex = 0 } = {}) {
    validate(rows); const o = config(options);
    if (!Number.isInteger(evaluationStartIndex) || evaluationStartIndex < 0 || evaluationStartIndex > rows.length)
      throw Error('Inicio de evaluación incorrecto.');
    const signals = [];
    let nextEligible = Math.max(o.lookback, evaluationStartIndex);
    for (let i = nextEligible; i < rows.length; i++) {
      if (i < nextEligible) continue;
      const signal = candidate(rows, i, o);
      if (!signal) continue;
      // Do not count overlapping horizons as independent evidence.
      nextEligible = i + o.horizon + 1;
      if (i + o.horizon >= rows.length) { signals.push({ ...signal, outcome: 'pending', leadBars: null }); continue; }
      const sign = signal.direction === 'up' ? 1 : -1;
      const future = rows.slice(i + 1, i + o.horizon + 1);
      const hitIndex = future.findIndex(r => sign * (r.close / signal.close - 1) * 100 >= o.targetPercent);
      signals.push({ ...signal, outcome: hitIndex >= 0 ? 'hit' : 'miss', leadBars: hitIndex >= 0 ? hitIndex + 1 : null,
        evaluatedThrough: future.at(-1).date });
    }
    const resolved = signals.filter(s => s.outcome !== 'pending');
    const hits = resolved.filter(s => s.outcome === 'hit');
    const baseline = direction => {
      const sign = direction === 'up' ? 1 : -1;
      const hits = resolved.filter(signal => rows.slice(signal.index + 1, signal.index + o.horizon + 1)
        .some(r => sign * (r.close / signal.close - 1) * 100 >= o.targetPercent)).length;
      return { hits, count: resolved.length, hitRate: resolved.length ? hits / resolved.length : null };
    };
    return { status: 'experimental-unvalidated', signals, resolved: resolved.length, hits: hits.length,
      misses: resolved.length - hits.length, pending: signals.length - resolved.length,
      hitRate: resolved.length ? hits.length / resolved.length : null,
      averageLeadBars: hits.length ? hits.reduce((s, r) => s + r.leadBars, 0) / hits.length : null,
      baselinesAtSignalDates: { alwaysUp: baseline('up'), alwaysDown: baseline('down') },
      profitable: null, options: o };
  }
  return { latest, evaluate, defaults };
});
