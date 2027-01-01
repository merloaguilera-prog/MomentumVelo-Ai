'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { parseResearchCSV, reportManifest } = require('../scripts/research-execution-cli.cjs');
const day = i => new Date(Date.UTC(2020, 0, i + 1)).toISOString().slice(0, 10);
const hash = data => createHash('sha256').update(data).digest('hex');
function csv({ shift = 0, count = 138, highLow = false } = {}) {
  const rows = Array.from({ length: count }, (_, i) => {
    const open = 100 + shift + (i % 7), close = open + 0.25, volume = 100 + (i % 11) * 25;
    return highLow ? [day(i), open, close + 1, open - 1, close, volume].join(',') : [day(i), open, close, volume].join(',');
  });
  return (highLow ? 'date,open,high,low,close,volume' : 'date,open,close,volume') + '\n' + rows.join('\n') + '\n';
}
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mv-execution-cli-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const filename = path.join(dir, 'manifest.json'), data = csv();
  fs.writeFileSync(path.join(dir, 'one.csv'), data);
  const manifest = {
    version: 1, mode: 'synthetic', asOf: day(138), evaluationStart: day(80),
    assets: [{ symbol: 'SYN-A', file: 'one.csv', sha256: hash(data), source: 'Generated test fixture', permission: 'Original synthetic records', priceBasis: 'synthetic' }]
  };
  const save = () => fs.writeFileSync(filename, JSON.stringify(manifest, null, 2));
  save();
  return { dir, filename, data, manifest, save };
}

test('complete local manifest produces deterministic reports, fixed costs and separate offsets', t => {
  const { filename } = fixture(t);
  const report = reportManifest(filename, day(140));
  assert.deepEqual(report, reportManifest(filename, day(140)));
  assert.equal(report.status, 'experimental-unvalidated');
  assert.equal(report.dataMode, 'synthetic');
  assert.equal(report.manifestSha256, hash(fs.readFileSync(filename)));
  assert.deepEqual(report.costsBpsPerSide, [0, 10, 25, 50]);
  const [a] = report.assets;
  assert.equal(a.rows, 138);
  assert.equal(a.actualEvaluationStart, day(80));
  assert.equal(a.primaryOffset, 0);
  assert.deepEqual(a.offsets.map(o => [o.offset, o.windows]), [[0, 11], [1, 11], [2, 11], [3, 10], [4, 10]]);
  assert.ok(a.offsets[0].regimes.volume);
  assert.equal(a.relativeAudit.model, 'relative-analog-lift-v1');
  for (const o of a.relativeAudit.offsets) {
    assert.equal(o.decisionLedger.length, o.windows);
    assert.equal(Object.values(o.decisionReasons).reduce((a,b)=>a+b,0), o.windows);
    assert.equal(o.coverage, o.results.candidate.trades/o.windows);
    assert.deepEqual(o.targetCounts, a.offsets[o.offset].targetCounts);
    assert.ok(o.decisionLedger.every(d=>d.calibratedProbability===null));
  }
  assert.match(report.warning, /not independently verified/);
});
test('multiple assets remain separate, not pooled as independent evidence', t => {
  const f = fixture(t), data = csv({ shift: 5, highLow: true });
  fs.writeFileSync(path.join(f.dir, 'two.csv'), data);
  f.manifest.assets.push({ ...f.manifest.assets[0], symbol: 'SYN-B', file: 'two.csv', sha256: hash(data) });
  f.save();
  const report = reportManifest(f.filename, day(140));
  assert.deepEqual(report.assets.map(a => a.symbol), ['SYN-A', 'SYN-B']);
  assert.ok(!('combinedResults' in report));
});
test('modified bytes cannot silently enter the frozen evaluation', t => {
  const f = fixture(t);
  fs.appendFileSync(path.join(f.dir, 'one.csv'), '\n');
  assert.throws(() => reportManifest(f.filename, day(140)), /SHA-256 mismatch/);
});
test('rejects future or unfinished latest bars and future asOf', t => {
  const f = fixture(t);
  f.manifest.asOf = day(137); f.save();
  assert.throws(() => reportManifest(f.filename, day(140)), /latest bar/i);
  f.manifest.asOf = day(141); f.save();
  assert.throws(() => reportManifest(f.filename, day(140)), /future asOf/);
});
test('strict chronological reserve requires prehistory and enough future rows', t => {
  const f = fixture(t);
  f.manifest.evaluationStart = day(10); f.save();
  assert.throws(() => reportManifest(f.filename, day(140)), /prehistory/);
  f.manifest.evaluationStart = day(120); f.save();
  assert.throws(() => reportManifest(f.filename, day(140)), /future rows/);
});
test('CSV rejects missing opening price and missing volume rather than fabricating them', () => {
  const input = csv();
  assert.throws(() => parseResearchCSV(Buffer.from(input.replace('date,open,close,volume', 'date,close,volume'))), /expected date/i);
  assert.throws(() => parseResearchCSV(Buffer.from(input.replace('2020-01-01,100,100.25,100', '2020-01-01,100,100.25,'))), /non-empty decimal/);
});
test('CSV rejects duplicate dates, reverse chronology, impossible dates and inconsistent highs', () => {
  const input = csv();
  assert.throws(() => parseResearchCSV(Buffer.from(input.replace(day(1), day(0)))), /strictly ordered/);
  assert.throws(() => parseResearchCSV(Buffer.from(input.replace(day(1), '2019-12-31'))), /strictly ordered/);
  assert.throws(() => parseResearchCSV(Buffer.from(input.replace(day(1), '2020-02-31'))), /ISO dates/);
  assert.throws(() => parseResearchCSV(Buffer.from(csv({ highLow: true }).replace('2020-01-01,100,101.25,99,100.25,100', '2020-01-01,100,100,99,100.25,100'))), /OHLC range/);
});
test('historical mode requires explicit source, permission and price basis without claiming verification', t => {
  const f = fixture(t);
  f.manifest.mode = 'historical'; f.save();
  assert.throws(() => reportManifest(f.filename, day(140)), /HTTPS/);
  f.manifest.assets[0].source = 'https://example.invalid/test-fixture'; f.save();
  assert.throws(() => reportManifest(f.filename, day(140)), /price adjustment/);
  f.manifest.assets[0].priceBasis = 'consistent-adjusted';
  f.manifest.assets[0].permission = ''; f.save();
  assert.throws(() => reportManifest(f.filename, day(140)), /permission declaration/);
});
test('identical asset files and duplicate symbols cannot multiply the evidence', t => {
  const f = fixture(t);
  f.manifest.assets.push({ ...f.manifest.assets[0] }); f.save();
  assert.throws(() => reportManifest(f.filename, day(140)), /duplicate symbol/i);
  f.manifest.assets[1].symbol = 'SYN-B'; f.save();
  assert.throws(() => reportManifest(f.filename, day(140)), /duplicate asset content hash/i);
});
test('path traversal beyond the manifest directory is rejected', t => {
  const f = fixture(t);
  const outer = fs.mkdtempSync(path.join(os.tmpdir(), 'mv-outer-'));
  t.after(() => fs.rmSync(outer, { recursive: true, force: true }));
  fs.writeFileSync(path.join(outer, 'outside.csv'), f.data);
  fs.symlinkSync(path.join(outer, 'outside.csv'), path.join(f.dir, 'outside.csv'));
  f.manifest.assets[0].file = 'outside.csv'; f.save();
  assert.throws(() => reportManifest(f.filename, day(140)), /inside the manifest directory/);
});
test('CLI emits valid JSON on success and nonzero status on invalid input', t => {
  const f = fixture(t), script = path.join(__dirname, '../scripts/research-execution-cli.cjs');
  const ok = spawnSync(process.execPath, [script, f.filename], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).dataMode, 'synthetic');
  const err = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.equal(err.status, 1);
  assert.equal(err.stdout, '');
  assert.match(err.stderr, /Usage/);
});

test('manifest compares alternative model on the identical grids and counts abstention reasons', t => {
  const { filename } = fixture(t);
  const report = reportManifest(filename, day(140));
  const [asset] = report.assets;
  assert.equal(report.adaptiveRule.name, 'adaptive-analogs-v1');
  for (const [i, offset] of asset.adaptiveAudit.offsets.entries()) {
    assert.equal(offset.windows, asset.offsets[i].windows);
    assert.deepEqual(offset.results.noSignal, asset.offsets[i].results.noSignal);
    assert.equal(Object.values(offset.decisionReasons).reduce((s, v) => s + v, 0), offset.windows);
    assert.equal(offset.decisionReasons['insufficient-resolved-history'], offset.windows);
  }
});

test('manifest exposes identical explicit short policy on both model reports and all offsets', t => {
  const { filename } = fixture(t);
  const report = reportManifest(filename, day(140));
  assert.equal(report.executionPolicy.primary, 'long-only-down-alerts-not-trades');
  assert.deepEqual(report.executionPolicy.shortCostBpsPerCalendarDay, [0,5,20]);
  for (const asset of report.assets) {
    for(const offset of [...asset.offsets,...asset.adaptiveAudit.offsets]) {
      assert.deepEqual(offset.executionPolicy, report.executionPolicy);
      assert.equal(Object.values(offset.targetCounts).reduce((s,n)=>s+n,0),offset.windows);
      assert.equal(offset.results.alwaysDown.longOnly.trades,0);
      assert.equal(offset.results.alwaysDown.longOnly.downAlerts,offset.windows);
      assert.equal(offset.results.alwaysDown.hypotheticalShort.trades,offset.windows);
    }
  }
});

test('seeded synthetic negative control runs both candidates on a nontrivial reserved grid', t => {
  const f=fixture(t), n=1000;
  let p=100, seed=427193;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  const lines=['date,open,close,volume'];
  for(let i=0;i<n;i++){
    const open=p;
    p*=1+(rand()-.5)*.08;
    lines.push([day(i),open.toFixed(8),p.toFixed(8),Math.round(1000+rand()*200)].join(','));
  }
  const bytes=lines.join('\n')+'\n';
  fs.writeFileSync(path.join(f.dir,'one.csv'),bytes);
  f.manifest.assets[0].sha256=hash(bytes);
  f.manifest.asOf=day(n);
  f.manifest.evaluationStart='2021-01-01';
  f.save();
  const report=reportManifest(f.filename,day(n+1)), a=report.assets[0];
  const base=a.offsets[0], learner=a.adaptiveAudit.offsets[0];
  assert.equal(report.dataMode,'synthetic');
  assert.equal(base.windows,126);
  assert.equal(learner.windows,126);
  assert.deepEqual(base.targetCounts,{upOnly:53,downOnly:42,both:6,neither:25});
  assert.deepEqual(learner.targetCounts,base.targetCounts);
  // This is a fixed negative control, not a market accuracy estimate.
  assert.equal(base.results.candidate.trades,0);
  assert.equal(learner.results.candidate.up.fp,1);
  assert.equal(learner.results.candidate.down.fp,5);
  assert.equal(learner.results.candidate.up.tp+learner.results.candidate.down.tp,0);
  assert.equal(learner.results.candidate.down.fn,48);
});

test('published price index cannot be mislabeled as tradable, split-adjusted or true instrument volume', t => {
  const f=fixture(t), a=f.manifest.assets[0];
  f.manifest.mode='historical'; a.source='https://example.invalid/synthetic-metadata-test';
  a.priceBasis='published-price-index'; f.save();
  assert.throws(()=>reportManifest(f.filename,day(140)),/explicit non-tradable-index/);
  a.instrumentType='non-tradable-index'; a.volumeBasis='instrument-volume'; f.save();
  assert.throws(()=>reportManifest(f.filename,day(140)),/volume proxy/);
  a.volumeBasis='market-wide-share-volume-proxy'; f.save();
  const result=reportManifest(f.filename,day(140)).assets[0];
  assert.equal(result.returnsAreExecutable,false);
  assert.equal(result.volumeBasis,'market-wide-share-volume-proxy');
  assert.match(result.instrumentWarning,/cannot be traded directly/);
  a.priceBasis='consistent-adjusted'; f.save();
  assert.throws(()=>reportManifest(f.filename,day(140)),/explicit non-tradable-index/);
});
