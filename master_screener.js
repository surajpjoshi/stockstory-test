/* Combined research filters: explicit unknown state, never infer missing market data. */
(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory(require("./stockstory_engine"));else root.StockStoryScreener=factory(root.StockStoryEngine)})(typeof globalThis!=="undefined"?globalThis:this,function(E){
"use strict";
const rules=["rank3","rank6","rankY","monthly","weekly","hourly","volume","rs","swing","turnover"],finite=Number.isFinite;
const defaults={monthly:70,weekly:60,hourly:30,volume:2,rs:0,swing:5,turnover:20};
function combine(values,mode){if(!values.length)return "match";if(mode==="any")return values.includes(true)?"match":values.includes(null)?"unknown":"fail";return values.includes(false)?"fail":values.includes(null)?"unknown":"match"}
function scan(engine,assets,options={},sources={}){
 const end=engine.latest,ep=engine.dates.indexOf(end),cohort=[...new Map(assets.map(a=>[a.key,a])).values()];
 const cfg={...defaults,...options.thresholds},checks=(options.rules||[]).filter(k=>rules.includes(k)),top=Math.max(1,Math.min(100,Number(options.top)||20));
 const periods={rank3:"3M",rank6:"6M",rankY:"YTD"},windows=Object.fromEntries(["3M","6M","YTD","1M"].map(p=>[p,engine.range(p,end)]));
 const ret=(a,r)=>!r||r.error||r.indexGap||engine.coverage[r.base]?.stocks!=="ok"||engine.coverage[r.end]?.stocks!=="ok"?null:engine.actions.returns(a.key,r.baseIndex,r.endIndex);
 const mapRanks={},rankCoverage={};
 for(const [k,p] of Object.entries(periods)){
  const vals=cohort.map(a=>({key:a.key,label:a.label,value:ret(a,windows[p])})),valid=vals.filter(v=>finite(v.value));
  valid.sort((a,b)=>b.value-a.value||a.label.localeCompare(b.label)||a.key.localeCompare(b.key));
  mapRanks[k]=new Map(valid.map((v,i)=>[v.key,{rank:v.value>0?i+1:null,value:v.value}]));rankCoverage[k]=valid.length;
 }
 const rw=windows[options.rsPeriod]||windows["3M"],bench=!rw.error&&!rw.indexGap?engine.groupResult(engine.benchmark50,rw)?.change:null;
 const vols=new Map(engine.volumeScan(cohort,end).rows.map(r=>[r.key,r])),vp=new Map((engine.history.turnover_dates||[]).map((d,i)=>[d,i])),prev=engine.dates.slice(Math.max(0,ep-20),ep),pb=new Map((sources.pullback?.rows||[]).map(r=>[r.key,r]));
 // For NSE EOD comparisons require the complete latest-session hourly close; a later intraday observation is not silently mixed into an EOD scan.
 const fresh=t=>typeof t==="string"&&t.slice(0,16)===end+"T15:30";
 const metric=(v,test)=>finite(v)?test(v):null;
 const turnover=a=>{
  if(prev.length!==20||!engine.covered(prev[0],end))return null;
  let sum=0;for(let i=0;i<prev.length;i++){const d=prev[i],q=engine.history.turnovers?.[a.key]?.[vp.get(d)];if(engine.coverage[d]?.turnover!=="ok"||!finite(q)||q<0)return null;sum+=q}
  return sum/20/1e7;
 };
 const rows=cohort.map(a=>{
  const a3=mapRanks.rank3.get(a.key),a6=mapRanks.rank6.get(a.key),ay=mapRanks.rankY.get(a.key),monthly=engine.stockRSI(a,"monthly",end).value,weekly=engine.stockRSI(a,"weekly",end).value;
  const pr=pb.get(a.key),sa=sources.analysis?.rows?.[a.key]?.hourly;
  const h=fresh(sa?.asOf)&&finite(sa?.rsi)&&finite(sa?.previous)?{value:sa.rsi,previous:sa.previous,dip:sa.dip?.value??null,time:sa.asOf}:fresh(pr?.hourlyAsOf)&&finite(pr.hourlyRSI)&&finite(pr.previousHourlyRSI)?{value:pr.hourlyRSI,previous:pr.previousHourlyRSI,dip:null,time:pr.hourlyAsOf}:null;
  // The analysis report records the last <30 dip in the preceding 21 candles (if present).
  // Other threshold values can be confirmed by the immediately preceding candle.
  let hr=null;if(h){if(h.value<=h.previous)hr=false;else if(h.previous<cfg.hourly||finite(h.dip)&&h.dip<cfg.hourly)hr=true;else if(cfg.hourly===30&&sa&&h.time===sa.asOf&&sa.bars>=36)hr=false}
  const daily=sources.breakout?.rows?.[a.key],frame=daily?.frames?.daily,pivot=frame?.levels?.[3],close=a.record?.closes?.[ep];
  const swing=daily?.dailyVerified===end&&frame?.mark?.time?.slice(0,10)===end&&pivot?.confirmed?.slice(0,10)<=end&&E.validPrice(pivot?.price)&&E.validPrice(close)&&!engine.actions.review(a.key,pivot.time.slice(0,10),end)&&!engine.actions.between(a.key,pivot.time.slice(0,10),end).length?(pivot.price-close)/pivot.price*100:null;
  const rr=ret(a,rw),rs=finite(rr)&&finite(bench)?rr-bench:null,volume=vols.get(a.key)?.ratio??null,turn=turnover(a);
  const checkRank=x=>x?x.rank!==null&&x.rank<=top:null;
  const tests={rank3:checkRank(a3),rank6:checkRank(a6),rankY:checkRank(ay),monthly:metric(monthly,v=>v>cfg.monthly),weekly:metric(weekly,v=>v>cfg.weekly),hourly:hr,volume:metric(volume,v=>v>=cfg.volume),rs:metric(rs,v=>v>cfg.rs),swing:metric(swing,v=>v>=0&&v<=cfg.swing),turnover:metric(turn,v=>v>=cfg.turnover)};
  return {asset:a,rank3:a3?.rank??null,rank6:a6?.rank??null,rankY:ay?.rank??null,monthly,weekly,hourly:h?.value??null,hourlyTime:h?.time??null,volume,rs,swing,turnover:turn,tests,status:combine(checks.map(k=>tests[k]),options.match)};
 });
 rows.sort((a,b)=>(a.rank3??Infinity)-(b.rank3??Infinity)||a.asset.label.localeCompare(b.asset.label));
 return {end,rows,checks,rankCoverage,coverage:Object.fromEntries(rules.map(k=>[k,rows.filter(r=>r.tests[k]!==null).length])),matched:rows.filter(r=>r.status==="match").length,unknown:rows.filter(r=>r.status==="unknown").length,total:rows.length};
}
return {rules,defaults,combine,scan};
});
