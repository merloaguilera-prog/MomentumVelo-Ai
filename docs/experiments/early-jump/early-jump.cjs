'use strict';
// Research only. No imports from or exports to the production application.
const crypto = require('node:crypto');
const fs = require('node:fs');
const CFG = Object.freeze({lookback:20, horizon:5, minLead:2, barrier:0.03,
  priorRangeLimit:0.75, minFit:60, minFitClass:8, minCal:30, minTest:30,
  iterations:500, rate:0.07, lambda:0.03,
  eventGrid:Object.freeze([0.25,0.35,0.45,0.55,0.65]),
  directionGrid:Object.freeze([0.55,0.60,0.65,0.70]),
  minCalAlerts:6, minCalDirectionAlerts:2, minCalDirectionRecall:0.10});
const LABELS = ['up','down','none','too_soon','ambiguous'];
const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));
const mean = a => a.reduce((s,x)=>s+x,0)/a.length;
const sd = a => { const m=mean(a);return Math.sqrt(mean(a.map(x=>(x-m)**2))); };
const sigmoid = x => 1/(1+Math.exp(-clamp(x,-40,40)));
const dot = (a,b) => a.reduce((s,x,i)=>s+x*b[i],0);
const lr = (p,q) => Math.log(p/q);
const valid = n => typeof n === 'number' && Number.isFinite(n);

function validateBars(bars) {
  if (!Array.isArray(bars) || bars.length < CFG.lookback+CFG.horizon+1) throw Error('insufficient bars');
  let prior=-Infinity;
  for (const [i,b] of bars.entries()) {
    if (!b || !Number.isSafeInteger(b.t) || b.t<=prior) throw Error('non-increasing timestamps at '+i);
    if (!['open','high','low','close','volume'].every(k=>valid(b[k]))) throw Error('invalid numeric fields at '+i);
    if (b.low<=0 || b.open<b.low || b.close<b.low || b.open>b.high || b.close>b.high || b.volume<0) throw Error('invalid OHLCV at '+i);
    prior=b.t;
  }
}
function features(bars,t) {
  if (t<CFG.lookback) throw Error('insufficient history');
  const w=bars.slice(t-CFG.lookback,t+1);
  const c=w.map(b=>b.close), returns=c.slice(1).map((v,i)=>lr(v,c[i]));
  const recent=w.slice(-3), close=c.at(-1), max=Math.max(...recent.map(b=>b.high)), min=Math.min(...recent.map(b=>b.low));
  const recentRange=(max-min)/close;
  const vol=w.slice(0,-1).map(b=>Math.log1p(b.volume));
  const range=w.slice(0,-1).map(b=>lr(b.high,b.low));
  const sigma=sd(returns), sigma5=sd(returns.slice(-5));
  const volumeZ=clamp((Math.log1p(w.at(-1).volume)-mean(vol))/Math.max(sd(vol),0.05),-6,6);
  const last=w.at(-1);
  // Candle position is NOT order-flow imbalance. No order book is inferred from OHLCV.
  return {eligible:recentRange<=CFG.priorRangeLimit*CFG.barrier,
    x:[lr(close,c.at(-2)),lr(close,c.at(-4)),lr(close,c.at(-6)),lr(close,c[0]),
      Math.log((sigma5+1e-6)/(sigma+1e-6)),sigma,mean(range),recentRange,volumeZ,
      (last.close-last.open)/Math.max(last.high-last.low,close*1e-6),
      (close-min)/Math.max(max-min,close*1e-6)-0.5]};
}
function firstCross(bars,t) {
  if (t+CFG.horizon>=bars.length) throw Error('unresolved outcome');
  const p=bars[t].close, upper=p*(1+CFG.barrier), lower=p*(1-CFG.barrier);
  for (let k=1;k<=CFG.horizon;k++) {
    const b=bars[t+k];
    const up=b.high>=upper, down=b.low<=lower;
    if (!up&&!down) continue;
    if (k<CFG.minLead) return {y:'too_soon',lead:k};
    if (up&&down) return {y:'ambiguous',lead:k};
    return {y:up?'up':'down',lead:k};
  }
  return {y:'none',lead:null};
}
function makeRows(bars, bounds) {
  // Fixed grid anchored once to first complete feature, including excluded origins.
  // Outcomes cross neither window boundaries nor fit/calibration/test cuts.
  const rows={fit:[],cal:[],test:[]};
  for(let t=CFG.lookback;t+CFG.horizon<bars.length;t+=CFG.horizon+1) {
    const ti=bars[t].t, end=bars[t+CFG.horizon].t;
    let split;
    if(end<bounds.calStart) split='fit';
    else if(ti>=bounds.calStart&&end<bounds.testStart) split='cal';
    else if(ti>=bounds.testStart&&end<bounds.endExclusive) split='test';
    else continue;
    rows[split].push({...features(bars,t),...firstCross(bars,t)});
  }
  return rows;
}
function fitLogistic(rows,label) {
  const x=rows.map(r=>r.x), y=rows.map(label), n=x.length;
  const positive=y.reduce((a,b)=>a+b,0);
  if(positive<CFG.minFitClass || n-positive<CFG.minFitClass) throw Error('insufficient class support');
  const mu=x[0].map((_,i)=>mean(x.map(v=>v[i])));
  const scale=mu.map((_,i)=>Math.max(sd(x.map(v=>v[i])),1e-8));
  const standard=v=>[1,...v.map((q,i)=>clamp((q-mu[i])/scale[i],-6,6))];
  const z=x.map(standard), w=Array(z[0].length).fill(0);
  w[0]=Math.log((positive+0.5)/(n-positive+0.5));
  for(let i=0;i<CFG.iterations;i++){
    const g=Array(w.length).fill(0);
    for(let j=0;j<n;j++){
      const e=sigmoid(dot(z[j],w))-y[j];
      for(let k=0;k<w.length;k++) g[k]+=e*z[j][k]/n;
    }
    for(let k=0;k<w.length;k++) w[k]-=CFG.rate*(g[k]+(k?CFG.lambda*w[k]:0));
  }
  return v=>sigmoid(dot(standard(v),w));
}
const directional=r=>r.y==='up'||r.y==='down';
function train(rows) {
  const eligible=rows.filter(r=>r.eligible);
  if(eligible.length<CFG.minFit) throw Error('insufficient eligible fit windows');
  const event=fitLogistic(eligible,r=>Number(directional(r)));
  const dir=fitLogistic(eligible.filter(directional),r=>Number(r.y==='up'));
  return r=>({event:event(r.x),up:dir(r.x)});
}
function decision(row,score,threshold) {
  if(!row.eligible || !threshold) return null;
  if(score.event<threshold.event) return null;
  if(score.up>=threshold.direction) return 'up';
  if(score.up<=1-threshold.direction) return 'down';
  return null;
}
function metrics(rows,predict) {
  const counts=Object.fromEntries(LABELS.map(k=>[k,0]));
  const excluded=Object.fromEntries(LABELS.map(k=>[k,0]));
  const directions={up:{tp:0,fp:0,fn:0,alerts:0},down:{tp:0,fp:0,fn:0,alerts:0}};
  const leads=[]; let alerts=0, hits=0, tooSoonAlerts=0, ambiguousAlerts=0;
  for(const r of rows){
    counts[r.y]++;
    if(!r.eligible) excluded[r.y]++;
    const p=predict(r);
    if(p!==null && p!=='up' && p!=='down') throw Error('unexpected prediction');
    if(p) {
      alerts++; directions[p].alerts++;
      if(r.y===p){hits++;directions[p].tp++;leads.push(r.lead);}
      else directions[p].fp++;
      if(r.y==='too_soon') tooSoonAlerts++;
      if(r.y==='ambiguous') ambiguousAlerts++;
    }
    if(directional(r)&&r.y!==p) directions[r.y].fn++;
  }
  for(const d of Object.values(directions)){
    d.precision=d.alerts?d.tp/d.alerts:null;
    d.recall=d.tp+d.fn?d.tp/(d.tp+d.fn):null;
  }
  leads.sort((a,b)=>a-b);
  return {windows:rows.length,eligible:rows.filter(r=>r.eligible).length,counts,excluded,
    alerts,hits,falseAlerts:alerts-hits,coverage:rows.length?alerts/rows.length:null,
    precision:alerts?hits/alerts:null,directions,tooSoonAlerts,ambiguousAlerts,
    leadBars:leads.length?{min:leads[0],median:leads.length%2?leads[(leads.length-1)/2]:(leads[leads.length/2-1]+leads[leads.length/2])/2,max:leads.at(-1)}:null};
}
function calibrate(rows,score) {
  if(rows.length<CFG.minCal) throw Error('insufficient calibration windows');
  let selected=null, best=-Infinity;
  // Fixed finite grid and metric; no test records supplied or considered.
  for(const event of CFG.eventGrid) for(const direction of CFG.directionGrid){
    const t={event,direction}, m=metrics(rows,r=>decision(r,score(r),t));
    if(m.alerts<CFG.minCalAlerts || Object.values(m.directions).some(d=>d.alerts<CFG.minCalDirectionAlerts || d.recall===null || d.recall<CFG.minCalDirectionRecall)) continue;
    const recall=(m.directions.up.recall+m.directions.down.recall)/2;
    const f=2*m.precision*recall/Math.max(1e-12,m.precision+recall);
    if(f>best){best=f;selected=t;}
  }
  return selected;
}
function evaluate(bars,bounds) {
  validateBars(bars);
  if(!bounds || !['calStart','testStart','endExclusive'].every(k=>Number.isSafeInteger(bounds[k])) ||
     !(bounds.calStart<bounds.testStart&&bounds.testStart<bounds.endExclusive)) throw Error('invalid frozen split');
  const rows=makeRows(bars,bounds);
  if(rows.test.length<CFG.minTest) throw Error('insufficient test windows');
  const score=train(rows.fit), threshold=calibrate(rows.cal,score);
  const m=metrics(rows.test,r=>decision(r,score(r),threshold));
  return {version:'early-jump-two-stage-v0',status:threshold?'experimental':'abstain-calibration-failed',
    config:CFG,bounds,threshold,fitWindows:rows.fit.length,calWindows:rows.cal.length,
    candidate:m,
    baselines:{momentum3:metrics(rows.test,r=>r.eligible&&r.x[1]!==0?(r.x[1]>0?'up':'down'):null),
      alwaysUp:metrics(rows.test,r=>r.eligible?'up':null),alwaysDown:metrics(rows.test,r=>r.eligible?'down':null),
      noAlert:metrics(rows.test,()=>null)}};
}
module.exports={CFG,validateBars,features,firstCross,makeRows,train,decision,metrics,calibrate,evaluate};
if(require.main===module){
  // Input contains private, separately rights-verified, chronologically sorted data.
  // Only aggregated results and hashes are printed. No source raw data is emitted.
  try{
    if(process.argv.length!==3) throw Error('Usage: node early-jump.cjs private-input.json');
    const raw=fs.readFileSync(process.argv[2]), input=JSON.parse(raw);
    const out=evaluate(input.bars,input.bounds);
    console.log(JSON.stringify({...out,inputSha256:crypto.createHash('sha256').update(raw).digest('hex'),
      codeSha256:crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex')},null,2));
  }catch(e){console.error('Research run stopped:',e.message);process.exitCode=1;}
}
