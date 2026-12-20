'use strict';
// Offline research only; no production imports.
function executionAudit(rows, latest, options={lookback:20,horizon:5,targetPercent:3}, start=Math.floor(rows.length*.7), costs=[0,10,25,50]) {
  if (!Array.isArray(rows)||!Number.isInteger(start)||start<0||start>rows.length||!Number.isInteger(options.lookback)||options.lookback<5||!Number.isInteger(options.horizon)||options.horizon<1||!Number.isFinite(options.targetPercent)||options.targetPercent<=0||!costs.length||costs.some(c=>!Number.isFinite(c)||c<0||c>=10000)) throw Error('Invalid audit configuration');
  rows.forEach((r,i)=>{if(!r||!Number.isFinite(r.open)||r.open<=0||!Number.isFinite(r.close)||r.close<=0||!Number.isFinite(r.volume)||r.volume<0||typeof r.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isFinite(Date.parse(r.date))||new Date(r.date).toISOString().slice(0,10)!==r.date||(i&&r.date<=rows[i-1].date))throw Error('Ordered daily open, close and volume required');});
  const names=['candidate','momentum3','alwaysUp','alwaysDown','noSignal'];
  const results=Object.fromEntries(names.map(n=>[n,{up:{tp:0,fp:0,fn:0,tn:0},down:{tp:0,fp:0,fn:0,tn:0},trades:0,grossSum:0,netSum:costs.map(()=>0)}]));
  let windows=0;
  for(let i=Math.max(start,options.lookback);i+options.horizon<rows.length;i+=options.horizon){
    // The research callback receives only its own copy of the historical
    // market rows and configuration; it must not change later audit windows.
    const past=rows.slice(0,i+1).map(r=>({...r})), entry=rows[i+1].open, exit=rows[i+options.horizon].close;
    const returns=rows.slice(i+1,i+options.horizon+1).map(r=>r.close/entry-1);
    const actual={up:returns.some(x=>x>=options.targetPercent/100),down:returns.some(x=>-x>=options.targetPercent/100)};
    const m=Math.sign(rows[i].close-rows[i-3].close);
    const signal=latest(past,{...options});
    const direction=signal==null?null:signal.direction;
    // Only null/undefined means no signal. Malformed results would skew
    // precision/recall, so stop instead of silently treating them as misses.
    if(signal!=null&&direction!=='up'&&direction!=='down')throw Error('Invalid candidate signal: expected up, down or no signal');
    const predictions={candidate:direction,momentum3:m>0?'up':m<0?'down':null,alwaysUp:'up',alwaysDown:'down',noSignal:null};
    windows++;
    for(const n of names){
      const p=predictions[n], s=results[n];
      for(const d of ['up','down'])s[d][p===d?(actual[d]?'tp':'fp'):(actual[d]?'fn':'tn')]++;
      if(p==='up'||p==='down'){
        const sign=p==='up'?1:-1, ratio=exit/entry, gross=sign*(ratio-1);
        s.trades++;s.grossSum+=gross;
        costs.forEach((c,j)=>s.netSum[j]+=gross-c/10000*(1+ratio));
      }
    }
  }
  for(const s of Object.values(results))for(const d of ['up','down']){const m=s[d];m.precision=m.tp+m.fp?m.tp/(m.tp+m.fp):null;m.recall=m.tp+m.fn?m.tp/(m.tp+m.fn):null;}
  return {status:'experimental-unvalidated',windows,costBpsPerSide:costs,results,interpretation:'Next open entry; fixed horizon close exit; sums of returns on entry notional, not compounded portfolio returns. Down is hypothetical short, excluding borrow and financing.'};
}
module.exports = { executionAudit };
