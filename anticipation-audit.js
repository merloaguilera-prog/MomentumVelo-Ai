'use strict';
const { latest, defaults } = require('./anticipation-core');
// Fixed, non-overlapping future windows; origins never depend on outcomes/signals.
function audit(rows, options = {}, { evaluationStartIndex = 0 } = {}) {
  const o = { ...defaults, ...options };
  latest(rows, o); // Validate data and parameters, including an empty series.
  if (!Number.isInteger(evaluationStartIndex) || evaluationStartIndex < 0 || evaluationStartIndex > rows.length)
    throw Error('Inicio de evaluación incorrecto.');
  const metrics = () => ({ truePositive: 0, falsePositive: 0, falseNegative: 0, trueNegative: 0, precision: null, recall: null });
  const result = { status: 'experimental-unvalidated', windows: [], up: metrics(), down: metrics(), options: o,
    interpretation: 'Ventanas futuras fijas, no todos los giros del mercado. Cierres diarios, sin rentabilidad ni probabilidad calibrada.' };
  for (let i = Math.max(o.lookback, evaluationStartIndex); i + o.horizon < rows.length; i += o.horizon) {
    const signal = latest(rows.slice(0, i + 1), o);
    const row = { date: rows[i].date, through: rows[i + o.horizon].date, signal: signal?.direction || null };
    for (const direction of ['up', 'down']) {
      const sign = direction === 'up' ? 1 : -1;
      const hitIndex = rows.slice(i + 1, i + o.horizon + 1)
        .findIndex(r => sign * (r.close / rows[i].close - 1) * 100 >= o.targetPercent);
      const actual = hitIndex >= 0, predicted = signal?.direction === direction;
      const key = predicted ? actual ? 'truePositive' : 'falsePositive' : actual ? 'falseNegative' : 'trueNegative';
      result[direction][key]++;
      row[direction] = { targetReached: actual, leadBars: actual ? hitIndex + 1 : null, classification: key };
    }
    result.windows.push(row);
  }
  for (const direction of ['up', 'down']) {
    const m = result[direction], predicted = m.truePositive + m.falsePositive, actual = m.truePositive + m.falseNegative;
    m.precision = predicted ? m.truePositive / predicted : null;
    m.recall = actual ? m.truePositive / actual : null;
  }
  return result;
}
module.exports = { audit };
