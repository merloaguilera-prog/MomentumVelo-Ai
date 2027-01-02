'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('./early-jump.cjs');
const bars=(n=100)=>Array.from({length:n},(_,i)=>({t:1000+i*1000,open:100,high:100.1,low:99.9,close:100,volume:100+i%7}));
test('rejects duplicate timestamps and invalid OHLCV',()=>{
  let a=bars(); a[4].t=a[3].t; assert.throws(()=>M.validateBars(a),/timestamps/);
  a=bars(); a[4].high=99; assert.throws(()=>M.validateBars(a),/OHLCV/);
  a=bars(); a[4].volume=NaN; assert.throws(()=>M.validateBars(a),/numeric/);
});
test('features depend only on completed prefix, not future data',()=>{
  const a=bars(), b=structuredClone(a); b[23].high=300; b[23].volume=1e9;
  assert.deepEqual(M.features(a,20),M.features(b,20));
  b[20].high=104; assert.equal(M.features(b,20).eligible,false);
});
test('first crossing distinguishes timely up/down, immediate and ambiguous',()=>{
  let a=bars(); a[22].high=104; a[24].low=90; assert.deepEqual(M.firstCross(a,20),{y:'up',lead:2});
  a=bars();a[23].low=96;assert.deepEqual(M.firstCross(a,20),{y:'down',lead:3});
  a=bars();a[21].high=104;assert.deepEqual(M.firstCross(a,20),{y:'too_soon',lead:1});
  a=bars();a[24].high=105;a[24].low=95;assert.deepEqual(M.firstCross(a,20),{y:'ambiguous',lead:4});
  assert.deepEqual(M.firstCross(bars(),20),{y:'none',lead:null});
  assert.throws(()=>M.firstCross(a,97),/unresolved/);
});
test('split uses disjoint windows and excludes boundary-crossing outcomes',()=>{
  const a=bars(500),b={calStart:a[160].t,testStart:a[300].t,endExclusive:a[499].t};
  const r=M.makeRows(a,b);
  assert.equal(r.fit.length,23); // origins 20...152, outcome ends 157
  assert.ok(r.cal.length>0&&r.test.length>0);
  assert.ok(Object.values(r).flat().length<=Math.floor((a.length-M.CFG.lookback)/6));
  const later=structuredClone(a);later[310].high=120;
  const r2=M.makeRows(later,b);
  assert.deepEqual(r.fit,r2.fit);assert.deepEqual(r.cal,r2.cal);
});
test('two stage and abstention gates are direction symmetric',()=>{
  const r={eligible:true},t={event:0.4,direction:0.6};
  assert.equal(M.decision(r,{event:0.7,up:0.8},t),'up');
  assert.equal(M.decision(r,{event:0.7,up:0.2},t),'down');
  assert.equal(M.decision(r,{event:0.3,up:0.9},t),null);
  assert.equal(M.decision(r,{event:0.7,up:0.51},t),null);
  assert.equal(M.decision({eligible:false},{event:0.9,up:0.99},t),null);
  assert.equal(M.decision(r,{event:1,up:1},null),null);
});
test('metrics count missed signals, wrong direction, exclusions and lead',()=>{
  const r=[{y:'up',eligible:true,lead:3,p:'up'},{y:'down',eligible:true,lead:5,p:'up'},
    {y:'down',eligible:false,lead:2,p:null},{y:'none',eligible:true,p:'down'},
    {y:'too_soon',eligible:true,p:'up'},{y:'ambiguous',eligible:true,p:'down'}];
  const m=M.metrics(r,r=>r.p);
  assert.equal(m.hits,1);assert.equal(m.falseAlerts,4);assert.equal(m.directions.down.fn,2);
  assert.equal(m.excluded.down,1);assert.equal(m.tooSoonAlerts,1);assert.equal(m.ambiguousAlerts,1);
  assert.deepEqual(m.leadBars,{min:3,median:3,max:3});
});
function syntheticRows(n=120){
  return Array.from({length:n},(_,i)=>{
    const y=['up','down','none'][i%3];
    return {eligible:true,y,lead:y==='none'?null:3,x:[i%3===0?2:i%3===1?-2:0,i%3===2?0:3]};
  });
}
test('training and calibration run deterministically on synthetic labels',()=>{
  const rows=syntheticRows(), score=M.train(rows);
  assert.ok(score(rows[0]).up>score(rows[1]).up);
  assert.ok(score(rows[0]).event>score(rows[2]).event);
  const a=M.calibrate(rows,score),b=M.calibrate(rows,M.train(rows));
  assert.ok(a);assert.deepEqual(a,b);
  assert.throws(()=>M.train(rows.slice(0,20)),/insufficient/);
  assert.equal(M.calibrate(rows,()=>({event:0.1,up:0.5})),null);
});
test('end-to-end synthetic only: aggregated result, no records, repeatable',()=>{
  const a=bars(2100);
  for(let t=20;t+5<a.length;t+=6){
    const j=(t-20)/6;
    a[t].volume=j%3===2?10:500;
    if(j%3===0) a[t+2].high=104;
    if(j%3===1) a[t+3].low=96;
  }
  const b={calStart:a[900].t,testStart:a[1500].t,endExclusive:a.at(-1).t+1};
  const r=M.evaluate(a,b);
  assert.ok(r.candidate.windows>=30);assert.ok(r.fitWindows>=60);
  assert.ok(r.baselines.momentum3);assert.ok(!('rows' in r));
  assert.equal(r.candidate.counts.up+r.candidate.counts.down+r.candidate.counts.none,r.candidate.windows);
  assert.deepEqual(r,M.evaluate(a,b));
});
