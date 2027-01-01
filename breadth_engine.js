/* EOD market breadth and descriptive regime classification.
   A fixed CURRENT constituent cohort is evaluated at each historical date.
   Missing verified sessions, marks and unresolved actions restart indicators. */
(function(root,factory){const api=factory(typeof module==="object"&&module.exports?require("./signal_analytics"):root.StockStorySignals);if(typeof module==="object"&&module.exports)module.exports=api;else root.StockStoryBreadth=api})(typeof globalThis!=="undefined"?globalThis:this,function(SIG){
"use strict";
const PERIODS=[20,50,200],RSI_BINS=["Below 30","30–<50","50–<70","70 and above"],finite=Number.isFinite,positive=x=>finite(x)&&x>0;
const pct=(a,b)=>b>0?a/b*100:null;
const blank=()=>({close:null,change:null,ma:PERIODS.map(()=>null),above:PERIODS.map(()=>null),rsi:null});
function rolling(){
 let values=[],sums=PERIODS.map(()=>0),prev=null,gain=0,loss=0,changes=0;
 function reset(){values=[];sums=PERIODS.map(()=>0);prev=null;gain=loss=changes=0}
 function push(close){
  const out=blank();if(!positive(close)){reset();return out}
  const previous=prev;out.close=close;out.change=positive(previous)?(close/previous-1)*100:null;
  if(finite(out.change)&&Math.abs(out.change)<1e-9)out.change=0;
  if(previous!==null){const diff=close-previous,up=Math.max(0,diff),dn=Math.max(0,-diff);
   if(changes<14){gain+=up;loss+=dn;changes++;if(changes===14){gain/=14;loss/=14}}
   else{gain=(gain*13+up)/14;loss=(loss*13+dn)/14}
  }
  prev=close;values.push(close);
  for(let i=0;i<PERIODS.length;i++){const p=PERIODS[i];sums[i]+=close;if(values.length>p)sums[i]-=values[values.length-p-1];if(values.length>=p){out.ma[i]=sums[i]/p;out.above[i]=close/out.ma[i]-1>1e-10}}
  if(values.length>200)values.shift();
  if(changes>=14)out.rsi=loss===0?(gain===0?50:100):100-100/(1+gain/loss);
  return out;
 }
 return {reset,push};
}
function sessionPlan(engine){
 const corp=SIG.corporateCoverage(engine.actions.feed);
 return engine.dates.map((d,i)=>{
  const prev=engine.dates[i-1],indexOK=engine.coverage[d]?.index==="ok",stocksOK=indexOK&&engine.coverage[d]?.stocks==="ok",continuous=!!prev&&engine.covered(prev,d);
  return {date:d,indexOK,stocksOK,continuous,corporate:corp(d,d),corporateContinuous:!!prev&&corp(prev,d)};
 });
}
function stockTrack(engine,asset,plan,collect){
 const raw=asset.record?.closes||[],rollingState=rolling();let scale=1;
 for(let i=0;i<plan.length;i++){
  const p=plan[i],prior=plan[i-1];
  if(!p.continuous||!p.corporateContinuous||!p.stocksOK||!p.corporate||!prior?.stocksOK||!prior?.corporate){rollingState.reset();scale=1}
  const events=prior?engine.actions.between(asset.key,prior.date,p.date):[];
  // An unresolved action or unexplained price jump breaks continuity. For
  // events on a missing day, also suppress the first archived post-action mark.
  const review=events.some(x=>x.status!=="Adjusted")||(!prior&&(engine.actions.byKey.get(asset.key)||[]).some(x=>x.ex_date===p.date&&x.status==="Review"));
  if(review||!p.stocksOK||!p.corporate||!positive(raw[i])){rollingState.reset();scale=1;collect(blank(),i,null);continue}
  if(prior&&p.continuous&&p.corporateContinuous&&prior.stocksOK&&prior.corporate)for(const e of events)if(e.status==="Adjusted")scale*=e.factor;
  const scaled=raw[i]*scale;
  if(!positive(scaled)){rollingState.reset();scale=1;collect(blank(),i,null);continue}
  const v=rollingState.push(scaled);collect(v,i,raw[i]);
 }
}
function aggregate(engine,assets,plan=sessionPlan(engine),anchor=engine.latest){
 const cohort=[...new Map((assets||[]).filter(x=>x?.key).map(x=>[x.key,x])).values()],total=cohort.length,at=engine.dates.indexOf(anchor);
 const rows=plan.map(p=>({date:p.date,total,priced:0,advance:0,decline:0,flat:0,adEligible:0,maz:PERIODS.map(()=>({above:0,eligible:0})),rsi:RSI_BINS.map(()=>0),rsiEligible:0,corp:p.corporate,indexOK:p.indexOK,stocksOK:p.stocksOK,continuous:p.continuous}));
 const detail=[];
 for(const asset of cohort)stockTrack(engine,asset,plan,(v,i,raw)=>{
  const r=rows[i];if(positive(raw))r.priced++;
  if(finite(v.change)){r.adEligible++;if(v.change>0)r.advance++;else if(v.change<0)r.decline++;else r.flat++}
  v.above.forEach((above,j)=>{if(above!==null){r.maz[j].eligible++;if(above)r.maz[j].above++}});
  if(finite(v.rsi)){r.rsiEligible++;r.rsi[v.rsi<30?0:v.rsi<50?1:v.rsi<70?2:3]++}
  if(i===at)detail.push({key:asset.key,symbol:asset.label,company:asset.company,close:raw,change:v.change,above:v.above,rsi:v.rsi});
 });
 for(const r of rows){
  r.adRatio=r.decline>0?r.advance/r.decline:null;r.net=r.adEligible?r.advance-r.decline:null;r.netPct=pct(r.advance-r.decline,r.adEligible);
  r.maz.forEach(m=>{m.percent=pct(m.above,m.eligible);m.coverage=pct(m.eligible,total)});
  r.adCoverage=pct(r.adEligible,total);r.rsiCoverage=pct(r.rsiEligible,total);
 }
 return {rows,total,detail,anchor};
}
function benchmarkTrack(engine,group,plan=sessionPlan(engine)){
 const closes=engine.history.indices?.[group?.key]?.closes||[],rollingState=rolling();
 return plan.map((p,i)=>{
  if(!p.continuous||!p.indexOK)rollingState.reset();
  const v=rollingState.push(p.indexOK?closes[i]:null);
  return {date:p.date,close:v.close,change:v.change,ma:v.ma,above:v.above};
 });
}
function regime(r,b,{threshold=60,minCoverage=80}={}){
 const a=r?.maz?.[1],z=r?.maz?.[2],adequate=m=>finite(m?.coverage)&&m.coverage>=minCoverage&&finite(m.percent);
 if(!r?.stocksOK||!r?.corp||!adequate(a)||!adequate(z)||!positive(b?.close)||!positive(b?.ma?.[1])||!positive(b?.ma?.[2]))return {name:"Insufficient data",kind:"unavailable",note:"Requires verified 50/200-session stock breadth at the coverage threshold and benchmark 50/200 DMA."};
 const over50=b.close/b.ma[1]-1,over200=b.close/b.ma[2]-1;
 if(over50>1e-10&&over200>1e-10&&a.percent>=threshold&&z.percent>=threshold)return {name:"Bullish",kind:"bullish",note:"Benchmark above both 50/200 DMA; both breadth readings at or above "+threshold+"%."};
 if(over50< -1e-10&&over200< -1e-10&&a.percent<=100-threshold&&z.percent<=100-threshold)return {name:"Bearish",kind:"bearish",note:"Benchmark below both 50/200 DMA; both breadth readings at or below "+(100-threshold)+"%."};
 return {name:"Mixed / transitional",kind:"mixed",note:"Benchmark and participation do not jointly satisfy bullish or bearish conditions."};
}
function join(agg,bench,opts){
 return agg.rows.map((r,i)=>({...r,benchmark:bench[i],regime:regime(r,bench[i],opts)}));
}
// Advance/decline line is rebased at the visible window start and at each
// break. A run with no eligible comparisons is missing, not unchanged.
function adLine(rows,minCoverage){
 let level=0,started=false,segment=0;
 return rows.map(r=>{
  if(!r.continuous||!finite(r.net)||!finite(r.adCoverage)||r.adCoverage<minCoverage){started=false;return {...r,adLine:null,adSegment:null}}
  if(!started){level=0;segment++;started=true}
  level+=r.net;return {...r,adLine:level,adSegment:segment};
 });
}
const quadrant=(rs,delta)=>!finite(rs)||!finite(delta)?"Unavailable":rs>=0?(delta>=0?"Leading":"Weakening"):(delta>=0?"Improving":"Lagging");
function rotation(engine,groups,benchmark,period,anchor){
 const current=engine.range(period,anchor),prior=current.error?{error:"Current window unavailable"}:engine.range(period,current.base);
 const valid=r=>r&&!r.error&&!r.indexGap;
 const value=(g,r)=>valid(r)?engine.groupResult(g,r)?.change??null:null;
 const b=value(benchmark,current),p=value(benchmark,prior);
 const rows=groups.map(g=>{
  const change=value(g,current),previous=value(g,prior),rs=finite(change)&&finite(b)?change-b:null,priorRS=finite(previous)&&finite(p)?previous-p:null,delta=finite(rs)&&finite(priorRS)?rs-priorRS:null;
  return {key:g.key,label:g.label,category:g.category,change,previous,rs,priorRS,delta,quadrant:quadrant(rs,delta)};
 });
 return {current,prior,benchmark:b,previousBenchmark:p,rows};
}
// Signal study assigns ONLY the prior market-session regime, never the
// signal-day close regime. Outcomes that mature after a historical anchor
// are censored to pending; no future return enters an as-of summary.
function signalContext(engine,events,cohort,joined,anchor,start,n,benchmark,opts={}){
 const ids=new Set(cohort.map(a=>a.key)),pos=new Map(engine.dates.map((d,i)=>[d,i])),groups=new Map();
 const eligible=(events||[]).filter(e=>SIG.eligible(e)&&ids.has(e.stockKey)&&e.time.slice(0,10)>=start&&e.time.slice(0,10)<=anchor);
 for(const r of SIG.evaluate(engine,eligible,{target:opts.target||10,stop:opts.stop||5,benchmark})){
  const i=pos.get(r.date),prev=i>0&&engine.covered(engine.dates[i-1],r.date)?joined[i-1]:null,name=prev?.regime?.name||"Insufficient data";
  const mark=r.marks[n],anchorPos=pos.get(anchor);if((i!==undefined&&anchorPos!==undefined&&i+n>anchorPos)||(mark?.date&&mark.date>anchor))r.marks[n]={status:"pending",reason:"Not mature by selected date"};
  const k=JSON.stringify([name,r.strategy,r.type]),list=groups.get(k)||[];list.push(r);groups.set(k,list);
 }
 return [...groups].map(([k,rows])=>{const [regime,strategy,type]=JSON.parse(k);return {regime,strategy,type,...SIG.summarize(rows,n)}}).sort((a,b)=>a.regime.localeCompare(b.regime)||a.strategy.localeCompare(b.strategy)||a.type.localeCompare(b.type));
}
return {PERIODS,RSI_BINS,rolling,sessionPlan,stockTrack,aggregate,benchmarkTrack,regime,join,adLine,quadrant,rotation,signalContext};
});
