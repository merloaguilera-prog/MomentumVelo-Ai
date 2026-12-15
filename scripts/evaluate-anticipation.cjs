'use strict';
const fs = require('node:fs');
const { parseCSV } = require('../detector-core');
const { evaluate } = require('../anticipation-core');
const { audit } = require('../anticipation-audit');
const path = process.argv[2];
if (!path) {
  console.error('Uso: node scripts/evaluate-anticipation.cjs historico.csv');
  process.exitCode = 1;
} else {
  try {
    const { rows, symbol } = parseCSV(fs.readFileSync(path, 'utf8'));
    if (rows.length < 100) throw Error('Se necesitan al menos 100 cierres diarios con volumen para reservar una evaluación cronológica.');
    if (rows.some(row => row.volume == null)) throw Error('Se necesita volumen en todas las filas; sin él no se puede evaluar esta hipótesis.');
    const start = Math.floor(rows.length * 0.7);
    const result = evaluate(rows, {}, { evaluationStartIndex: start });
    console.log(JSON.stringify({
      warning: 'Experimento sin validación predictiva. No es una estrategia de inversión ni acredita rentabilidad. No ajustar parámetros después de ver esta evaluación.',
      data: { symbol, count: rows.length, firstDate: rows[0].date, lastDate: rows.at(-1).date, evaluationStart: rows[start].date },
      ...result,
      fixedWindowAudit: audit(rows, {}, { evaluationStartIndex: start })
    }, null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
