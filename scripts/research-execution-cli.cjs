'use strict';
// Local, offline research only. No fetching, trading, or production integrations.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { latest, defaults } = require('../anticipation-core.js');
const { auditOffsets } = require('./research-execution-offsets.cjs');
const { executionPolicy } = require('./research-execution-audit.cjs');
const { adaptiveDecision, ADAPTIVE } = require('./research-adaptive-candidate.cjs');
const { relativeDecision, RELATIVE } = require('./research-relative-analog.cjs');

const COSTS = Object.freeze([0, 10, 25, 50]);
const MAX_ROWS = 10000;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const validDate = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
const requireValue = (condition, message) => { if (!condition) throw Error(message); };

function textOf(bytes) {
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}
function boundedRead(file, maxBytes) {
  const stat = fs.statSync(file);
  requireValue(stat.isFile() && stat.size <= maxBytes, 'Expected a regular file within the size limit');
  const bytes = fs.readFileSync(file);
  requireValue(bytes.length <= maxBytes, 'File exceeds the size limit');
  return bytes;
}
function parseResearchCSV(bytes) {
  const lines = textOf(bytes).replace(/\r\n/g, '\n').trim().split('\n');
  const header = lines.shift().trim().toLowerCase();
  const ohlc = header === 'date,open,high,low,close,volume';
  requireValue(ohlc || header === 'date,open,close,volume', 'Expected date,open,close,volume or date,open,high,low,close,volume');
  requireValue(lines.length >= 100 && lines.length <= MAX_ROWS, 'Expected 100 to 10000 daily rows per asset');
  let previous = '';
  const numeric = (value, positive) => {
    requireValue(/^\d+(?:\.\d+)?$/.test(value), 'Expected a non-empty decimal without thousands separators');
    const n = Number(value);
    requireValue(Number.isFinite(n) && (positive ? n > 0 : n >= 0), 'Invalid price or volume');
    return n;
  };
  return lines.map((line, i) => {
    try {
      const fields = line.split(',').map(s => s.trim());
      requireValue(fields.length === (ohlc ? 6 : 4), 'Wrong number of CSV fields');
      const date = fields[0];
      requireValue(validDate(date) && date > previous, 'Expected unique, strictly ordered ISO dates');
      previous = date;
      const open = numeric(fields[1], true);
      const close = numeric(fields[ohlc ? 4 : 2], true);
      const volume = numeric(fields[ohlc ? 5 : 3], false);
      if (ohlc) {
        const high = numeric(fields[2], true), low = numeric(fields[3], true);
        requireValue(low <= Math.min(open, close) && high >= Math.max(open, close), 'Inconsistent OHLC range');
      }
      return { date, open, close, volume };
    } catch (error) { throw Error('CSV row ' + (i + 2) + ': ' + error.message); }
  });
}

function resolveRelative(directory, filename) {
  requireValue(typeof filename === 'string' && filename.trim() && !path.isAbsolute(filename), 'Expected a relative CSV path');
  const result = fs.realpathSync(path.resolve(directory, filename));
  requireValue(result.startsWith(directory + path.sep), 'CSV path must stay inside the manifest directory');
  return result;
}
function checkManifest(m, today) {
  requireValue(m && m.version === 1 && ['synthetic', 'historical'].includes(m.mode), 'Expected manifest version 1 and explicit mode');
  requireValue(validDate(today) && validDate(m.asOf) && m.asOf <= today, 'Invalid or future asOf date');
  requireValue(validDate(m.evaluationStart) && m.evaluationStart < m.asOf, 'Invalid evaluationStart date');
  requireValue(Array.isArray(m.assets) && m.assets.length > 0 && m.assets.length <= 50, 'Expected 1 to 50 assets');
  const symbols = new Set(), hashes = new Set();
  for (const asset of m.assets) {
    requireValue(asset && typeof asset.symbol === 'string' && /^[A-Z0-9][A-Z0-9._:/-]{0,39}$/.test(asset.symbol), 'Invalid asset symbol');
    requireValue(!symbols.has(asset.symbol), 'Duplicate symbol');
    symbols.add(asset.symbol);
    requireValue(typeof asset.sha256 === 'string' && /^[0-9a-f]{64}$/.test(asset.sha256), 'Expected lowercase SHA-256 for each asset');
    requireValue(!hashes.has(asset.sha256), 'Duplicate asset content hash');
    hashes.add(asset.sha256);
    requireValue(typeof asset.source === 'string' && asset.source.trim() && typeof asset.permission === 'string' && asset.permission.trim(),
      'A source and permission declaration are required');
    if (m.mode === 'historical') {
      let source;
      try { source = new URL(asset.source); } catch { }
      requireValue(source?.protocol === 'https:' && !source.username && !source.password, 'Historical source must be a public HTTPS reference without credentials');
      if (asset.priceBasis === 'published-price-index' || asset.instrumentType === 'non-tradable-index') {
        requireValue(asset.priceBasis === 'published-price-index' &&
          asset.instrumentType === 'non-tradable-index' &&
          asset.volumeBasis === 'market-wide-share-volume-proxy',
          'A published index requires explicit non-tradable-index and market-wide volume proxy declarations');
      } else {
        requireValue(['consistent-adjusted', 'raw-no-corporate-actions'].includes(asset.priceBasis), 'Declare consistent price adjustment or absence of corporate actions');
        requireValue(asset.instrumentType === undefined && asset.volumeBasis === undefined, 'Unsupported instrument or volume proxy declaration');
      }
    } else {
      requireValue(asset.priceBasis === 'synthetic' && asset.instrumentType === undefined && asset.volumeBasis === undefined, 'Synthetic data must be explicitly labelled');
    }
  }
}

function reportManifest(filename, today = new Date().toISOString().slice(0, 10)) {
  const realManifest = fs.realpathSync(filename), directory = path.dirname(realManifest);
  const bytes = boundedRead(realManifest, 128000);
  const manifest = JSON.parse(textOf(bytes));
  checkManifest(manifest, today);
  const assets = manifest.assets.map(asset => {
    const data = boundedRead(resolveRelative(directory, asset.file), 2000000);
    requireValue(sha256(data) === asset.sha256, 'SHA-256 mismatch for ' + asset.symbol);
    const rows = parseResearchCSV(data);
    requireValue(rows.at(-1).date < manifest.asOf, 'Latest bar must precede the asOf date: ' + asset.symbol);
    const start = rows.findIndex(row => row.date >= manifest.evaluationStart);
    requireValue(start >= defaults.lookback && rows.length - start - 1 >= 30,
      'Need full prehistory and at least 30 future rows after the first reserved origin: ' + asset.symbol);
    const audit = auditOffsets(rows, latest, { ...defaults }, start, [...COSTS]);
    const reasons = Array.from({ length: defaults.horizon }, () => ({}));
    const adaptiveAudit = auditOffsets(rows, (past, options) => {
      const decision = adaptiveDecision(past, options);
      const offset = (past.length - 1 - start) % defaults.horizon;
      reasons[offset][decision.reason] = (reasons[offset][decision.reason] || 0) + 1;
      return decision.direction === null ? null : decision;
    }, { ...defaults }, start, [...COSTS]);
    const relativeReasons = Array.from({ length: defaults.horizon }, () => ({}));
    const relativeLedger = Array.from({ length: defaults.horizon }, () => []);
    const relativeAudit = auditOffsets(rows, (past, options) => {
      const decision = relativeDecision(past, options);
      const offset = (past.length - 1 - start) % defaults.horizon;
      relativeReasons[offset][decision.reason] = (relativeReasons[offset][decision.reason] || 0) + 1;
      relativeLedger[offset].push({ date: past.at(-1).date, ...decision });
      return decision.direction === null ? null : decision;
    }, { ...defaults }, start, [...COSTS]);
    return {
      symbol: asset.symbol, sha256: asset.sha256, source: asset.source, permissionDeclaration: asset.permission,
      priceBasis: asset.priceBasis,
      ...(asset.priceBasis === 'published-price-index' ? {
        instrumentType: asset.instrumentType, volumeBasis: asset.volumeBasis,
        returnsAreExecutable: false,
        instrumentWarning: 'Published price-index changes only; index cannot be traded directly, market-wide shares traded are an activity proxy, cash dividends affect this index, and neither long nor short return diagnostics represent executable positions.'
      } : {}),
      rows: rows.length, firstDate: rows[0].date, lastDate: rows.at(-1).date,
      actualEvaluationStart: rows[start].date,
      primaryOffset: 0,
      ...audit,
      adaptiveAudit: { ...adaptiveAudit, model: ADAPTIVE.name,
        offsets: adaptiveAudit.offsets.map(result => ({ ...result, decisionReasons: reasons[result.offset] })) },
      relativeAudit: { ...relativeAudit, model: RELATIVE.name,
        offsets: relativeAudit.offsets.map(result => ({ ...result, decisionReasons: relativeReasons[result.offset],
          coverage: result.windows ? result.results.candidate.trades / result.windows : null,
          decisionLedger: relativeLedger[result.offset] })) }
    };
  });
  return {
    status: 'experimental-unvalidated',
    dataMode: manifest.mode,
    manifestSha256: sha256(bytes),
    asOf: manifest.asOf,
    evaluationStart: manifest.evaluationStart,
    rule: { ...defaults },
    adaptiveRule: { ...ADAPTIVE },
    relativeRule: { ...RELATIVE },
    costsBpsPerSide: [...COSTS],
    executionPolicy,
    warning: 'Local research only. Synthetic inputs are not market evidence. Historical provenance, rights, corporate actions, calendar completeness, independent selection and point-in-time validity are declarations, not independently verified by this tool. Offset 0 is primary; other offsets are sensitivity analyses, not independent samples. The adaptive model is walk-forward, learning only from outcome windows resolved by each origin; parameters remain fixed. The relative analog candidate uses fixed shrinkage and directional lift thresholds with resolved historical labels only; scores are not calibrated probabilities. Down alerts are not executed in the primary long-only policy; short scenarios are hypothetical stress tests, not observed financing costs. No pooling across assets or offsets; no parameter selection or investment recommendation.',
    assets
  };
}

if (require.main === module) {
  try {
    requireValue(process.argv.length === 3, 'Usage: node scripts/research-execution-cli.cjs manifest.json');
    process.stdout.write(JSON.stringify(reportManifest(process.argv[2])) + '\n');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = { parseResearchCSV, reportManifest };
