'use strict';
const { executionAudit } = require('./research-execution-audit.cjs');
// Each offset is a separate sensitivity analysis, not independent evidence.
function auditOffsets(rows, latest, options, start = Math.floor(rows.length * .7), costs = [0,10,25,50]) {
  const h = options.horizon;
  if (!Number.isInteger(h) || h < 1 || h > 20 || !Number.isInteger(start) || start < 0 || start > rows.length) throw Error('Invalid horizon or start');
  const first = Math.max(start, options.lookback);
  const offsets = Array.from({length:h}, (_, offset) => ({
    offset,
    ...executionAudit(rows, latest, options, Math.min(rows.length, first + offset), costs)
  }));
  return {status:'experimental-unvalidated', offsets, interpretation:'Separate fixed-grid sensitivity reports; overlapping offsets are dependent. Do not pool trade returns or select the best offset after observing outcomes.'};
}
module.exports = { auditOffsets };
