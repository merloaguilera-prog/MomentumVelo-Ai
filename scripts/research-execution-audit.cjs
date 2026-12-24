'use strict';
// Offline research only; no production imports.
// Fixed stress scenarios, not observed borrow rates or a broker quotation.
const SHORT_COST_BPS_PER_CALENDAR_DAY = Object.freeze([0,5,20]);
const executionPolicy = Object.freeze({
  primary: 'long-only-down-alerts-not-trades',
  shortSensitivity: 'hypothetical-only',
  shortCostBpsPerCalendarDay: SHORT_COST_BPS_PER_CALENDAR_DAY,
  borrowDayCount: 'inclusive UTC calendar dates from next open through exit close',
  shortCostBasis: 'fixed entry notional; simple non-compounding stress cost',
  limitations: 'No verified borrow availability, actual rates, funding cash flows, margin, liquidation, dividends, tax, spread or impact. Not executable short returns.'
});
const emptyTargets=()=>({upOnly:0,downOnly:0,both:0,neither:0});
function executionAudit(rows, latest, options={lookback:20,horizon:5,targetPercent:3}, start=Math.floor(rows.length*.7), costs=[0,10,25,50]) {
  if (!Array.isArray(rows)||!Number.isInteger(start)||start<0||start>rows.length||!Number.isInteger(options.lookback)||options.lookback<5||!Number.isInteger(options.horizon)||options.horizon<1||!Number.isFinite(options.targetPercent)||options.targetPercent<=0||!costs.length||costs.some(c=>!Number.isFinite(c)||c<0||c>=10000)) throw Error('Invalid audit configuration');
  rows.forEach((r,i)=>{if(!r||!Number.isFinite(r.open)||r.open<=0||!Number.isFinite(r.close)||r.close<=0||!Number.isFinite(r.volume)||r.volume<0||typeof r.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isFinite(Date.parse(r.date))||new Date(r.date).toISOString().slice(0,10)!==r.date||(i&&r.date<=rows[i-1].date))throw Error('Ordered daily open, close and volume required');});
  const names=['candidate','momentum3','alwaysUp','alwaysDown','noSignal'];
  const makeResults=()=>Object.fromEntries(names.map(n=>[n,{
    up:{tp:0,fp:0,fn:0,tn:0},down:{tp:0,fp:0,fn:0,tn:0},
    // Legacy friction-only bidirectional diagnostics retained for comparability.
    trades:0,grossSum:0,netSum:costs.map(()=>0),
    longOnly:{trades:0,downAlerts:0,grossSum:0,netSum:costs.map(()=>0)},
    hypotheticalShort:{trades:0,borrowCalendarDays:0,grossSum:0,
      scenarios:SHORT_COST_BPS_PER_CALENDAR_DAY.map(rate=>({
        rateBpsPerCalendarDay:rate,borrowCostSum:0,netSum:costs.map(()=>0)
      }))}
  }]));
  const makeGroup=()=>({windows:0,targetCounts:emptyTargets(),results:makeResults()});
  const results=makeResults(), targetCounts=emptyTargets();
  // Fixed research thresholds, not fitted to outcomes: current volume vs
  // preceding lookback mean, and population SD of trailing daily log returns.
  const thresholds={relativeVolume:1.5,dailyLogReturnStdDev:0.02};
  const regimes={
    volume:{elevated:makeGroup(),belowThreshold:makeGroup(),unavailable:makeGroup()},
    volatility:{elevated:makeGroup(),belowThreshold:makeGroup()}
  };
  function record(groupResults,predictions,actual,ratio,borrowDays){
    for(const n of names){
      const p=predictions[n], s=groupResults[n];
      for(const d of ['up','down'])s[d][p===d?(actual[d]?'tp':'fp'):(actual[d]?'fn':'tn')]++;
      if(p==='up'||p==='down'){
        const sign=p==='up'?1:-1, gross=sign*(ratio-1);
        s.trades++;s.grossSum+=gross;
        costs.forEach((c,j)=>s.netSum[j]+=gross-c/10000*(1+ratio));
        if(p==='up'){
          const l=s.longOnly;
          l.trades++;l.grossSum+=gross;
          costs.forEach((c,j)=>l.netSum[j]+=gross-c/10000*(1+ratio));
        }else{
          s.longOnly.downAlerts++;
          const short=s.hypotheticalShort;
          short.trades++;short.borrowCalendarDays+=borrowDays;short.grossSum+=gross;
          for(const scenario of short.scenarios){
            const borrowCost=scenario.rateBpsPerCalendarDay*borrowDays/10000;
            scenario.borrowCostSum+=borrowCost;
            costs.forEach((c,j)=>scenario.netSum[j]+=gross-c/10000*(1+ratio)-borrowCost);
          }
        }
      }
    }
  }
  function finalize(groupResults){
    for(const s of Object.values(groupResults))for(const d of ['up','down']){const m=s[d];m.precision=m.tp+m.fp?m.tp/(m.tp+m.fp):null;m.recall=m.tp+m.fn?m.tp/(m.tp+m.fn):null;}
  }
  let windows=0;
  for(let i=Math.max(start,options.lookback);i+options.horizon<rows.length;i+=options.horizon){
    // The research callback receives only its own copy of the historical
    // market rows and configuration; it must not change later audit windows.
    const past=rows.slice(0,i+1).map(r=>({...r})), entry=rows[i+1].open, exit=rows[i+options.horizon].close;
    const returns=rows.slice(i+1,i+options.horizon+1).map(r=>r.close/entry-1);
    const actual={up:returns.some(x=>x>=options.targetPercent/100),down:returns.some(x=>-x>=options.targetPercent/100)};
    const history=rows.slice(i-options.lookback,i+1);
    const avgVolume=history.slice(0,-1).reduce((sum,r)=>sum+r.volume/options.lookback,0);
    const logReturns=history.slice(1).map((r,j)=>Math.log(r.close)-Math.log(history[j].close));
    const mean=logReturns.reduce((sum,r)=>sum+r/options.lookback,0);
    const volatility=Math.sqrt(logReturns.reduce((sum,r)=>sum+(r-mean)**2/options.lookback,0));
    const volumeRegime=avgVolume===0?'unavailable':rows[i].volume/avgVolume>=thresholds.relativeVolume?'elevated':'belowThreshold';
    const volatilityRegime=volatility>=thresholds.dailyLogReturnStdDev?'elevated':'belowThreshold';
    const m=Math.sign(rows[i].close-rows[i-3].close);
    const signal=latest(past,{...options});
    const direction=signal==null?null:signal.direction;
    // Only null/undefined means no signal. Malformed results would skew
    // precision/recall, so stop instead of silently treating them as misses.
    if(signal!=null&&direction!=='up'&&direction!=='down')throw Error('Invalid candidate signal: expected up, down or no signal');
    const predictions={candidate:direction,momentum3:m>0?'up':m<0?'down':null,alwaysUp:'up',alwaysDown:'down',noSignal:null};
    windows++;
    const ratio=exit/entry;
    // Daily bars do not give intraday fill timestamps. Charging both entry and
    // exit dates makes this a conservative calendar-day stress convention.
    const borrowDays=1+(Date.parse(rows[i+options.horizon].date)-Date.parse(rows[i+1].date))/86400000;
    const targetType=actual.up?(actual.down?'both':'upOnly'):(actual.down?'downOnly':'neither');
    targetCounts[targetType]++;
    record(results,predictions,actual,ratio,borrowDays);
    for(const group of [regimes.volume[volumeRegime],regimes.volatility[volatilityRegime]]){
      group.windows++;group.targetCounts[targetType]++;
      record(group.results,predictions,actual,ratio,borrowDays);
    }
  }
  finalize(results);
  for(const dimension of Object.values(regimes))for(const group of Object.values(dimension))finalize(group.results);
  return {status:'experimental-unvalidated',windows,costBpsPerSide:costs,executionPolicy,targetCounts,results,regimes,regimeThresholds:thresholds,regimeInterpretation:'Fixed descriptive strata computed through the signal date only. Volatility uses the population standard deviation of daily log returns over the lookback; volume compares the origin volume to preceding average volume. Zero preceding mean is unavailable. Each dimension partitions all windows separately; do not combine counts across dimensions or select thresholds after observing results.',interpretation:'Next open entry; fixed horizon close exit; sums of returns on entry notional, not compounded portfolio returns. Primary longOnly treats down as alert only; hypotheticalShort gives separate borrow stress scenarios. Legacy trades/grossSum/netSum are friction-only bidirectional diagnostics; they exclude borrow and are not executable performance. targetCounts separates ambiguous both-target windows; confusion metrics remain inclusive per direction.'};
}
module.exports = { executionAudit, executionPolicy };
