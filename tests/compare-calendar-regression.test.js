const test = require("node:test");
const assert = require("node:assert/strict");
const { compare } = require("../comparador-core");
const series = (rows, adjustment = "raw") => ({ asset: "A", source: "fixture", currency: "EUR", adjustment, rows });
const a = series([{date:"2025-01-01",close:100},{date:"2025-01-02",close:120},{date:"2025-01-03",close:90}]);
const b = series([{date:"2025-01-01",close:50},{date:"2025-01-03",close:55}]);
test("comparison aligns actual shared dates without inventing closes", () => {
  const result = compare(a,b,"all","2025-01-04");
  assert.equal(result.commonCount,2);
  assert.equal(result.omittedA,1);
  assert.equal(result.omittedB,0);
  assert.deepEqual(result.rows.map(row => row.date),["2025-01-01","2025-01-03"]);
  assert.ok(Math.abs(result.difference + 20) < 1e-8);
});
test("comparison rejects mismatched adjustment metadata", () => {
  assert.throws(() => compare(a,{...b,adjustment:"adjusted"},"all","2025-01-04"), /mismo tipo de cierre/);
});
