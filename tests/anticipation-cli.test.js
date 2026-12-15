const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
function runCSV({ count = 100, volume = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mv-anticipation-'));
  try {
    const file = path.join(dir,'data.csv');
    const rows = Array.from({length: count}, (_,i) => `${new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10)},100${volume ? ',100' : ''}`);
    fs.writeFileSync(file, `date,close${volume ? ',volume' : ''}\n${rows.join('\n')}`);
    return spawnSync(process.execPath, [path.join(__dirname,'../scripts/evaluate-anticipation.cjs'),file], { encoding:'utf8' });
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}
test('CSV experiment preserves the reserved period and does not invent success when no signals exist', () => {
  const r = runCSV(); assert.equal(r.status,0,r.stderr);
  const report = JSON.parse(r.stdout);
  assert.equal(report.data.evaluationStart,'2026-03-12');
  assert.equal(report.fixedWindowAudit.windows.length,5);
  assert.equal(report.fixedWindowAudit.up.precision,null);
  assert.equal(report.resolved,0); assert.equal(report.hitRate,null); assert.equal(report.profitable,null);
});
test('CSV experiment rejects missing volume rather than reporting zero signals as evidence', () => {
  const r = runCSV({ volume:false }); assert.equal(r.status,1); assert.match(r.stderr,/volumen/);
});
test('CSV experiment rejects a history too short for the reserved evaluation', () => {
  const r = runCSV({count:50}); assert.equal(r.status,1); assert.match(r.stderr,/100 cierres/);
});
