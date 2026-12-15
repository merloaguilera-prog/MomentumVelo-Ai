const test = require('node:test');
const assert = require('node:assert/strict');
const { audit } = require('../anticipation-audit');
const rows = prices => prices.map((close,i) => ({date: new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),close,volume:i===5?200:100}));
const options = {lookback:5,horizon:2,targetPercent:3};
test('audit counts missed movements even without any issued alert', () => {
  const r = audit(rows([100,101,100,102,101,101.8,106,107]).map(r=>({...r,volume:100})),options);
  assert.equal(r.up.falseNegative,1); assert.equal(r.up.recall,0); assert.equal(r.up.precision,null);
});
test('audit reports a true warning and delay measured in later closes', () => {
  const r=audit(rows([100,101,100,102,101,101.8,106,107]),options);
  assert.equal(r.up.truePositive,1); assert.equal(r.up.precision,1); assert.equal(r.windows[0].up.leadBars,1);
});
test('audit counts false alerts and excludes unresolved future windows', () => {
  const r=audit(rows([100,101,100,102,101,101.8,99,98]),options);
  assert.equal(r.up.falsePositive,1); assert.equal(r.up.precision,0);
  assert.equal(audit(rows([100,101,100,102,101,101.8]),options).windows.length,0);
});
test('origin dates are independent of future outcomes and follow a fixed grid', () => {
  const a=rows([100,101,100,102,101,101.8,106,107,108,109]);
  const b=a.map((r,i)=>({...r,close:i>5?100:r.close}));
  const x=audit(a,options),y=audit(b,options);
  assert.deepEqual(x.windows.map(r=>r.date),y.windows.map(r=>r.date));
  assert.equal(x.windows.length,2);
  assert.throws(()=>audit(a,options,{evaluationStartIndex:-1}));
});
