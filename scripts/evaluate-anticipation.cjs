'use strict';
const fs = require('node:fs');
const { parseCSV } = require('../detector-core');
const { evaluate } = require('../anticipation-core');
const path = process.argv[2];
if (!path) {
  console.error('Uso: node scripts/evaluate-anticipation.cjs historico.csv');
  process.exitCode = 1;
} else {
  try {
    const rows = parseCSV(fs.readFileSync(path, 'utf8'));
    if (rows.length < 100) throw Error('Se necesitan al menos 100 cierres diarios con volumen para reservar una evaluación cronológica.');
    const start = Math.floor(rows.length * 0.7);
    const result = evaluate(rows, {}, { evaluationStartIndex: start });
    console.log(JSON.stringify({
      warning: 'Experimento sin validación predictiva. No es una estrategia de inversión ni acredita rentabilidad. No ajustar parámetros después de ver esta evaluación.',
      data: { count: rows.length, firstDate: rows[0].date, lastDate: rows.at(-1).date, evaluationStart: rows[start].date },
      ...result
    }, null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
