/* Step 5: append-only archive of published long-side entry events and EOD outcome analysis.
   No network, no orders, no hypothetical reconstruction of older signals. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.StockStorySignals=api})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const HORIZONS=[1,5,10,20,60],finite=Number.isFinite,positive=x=>finite(x)&&x>0;
const day=t=>typeof t==="string"?t.slice(0,10):"",validDay=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+"T00:00:00Z"))&&new Date(d+"T00:00:00Z").toISOString().slice(0,10)===d;
const nextDay=d=>new Date(Date.parse(d+"T00:00:00Z")+86400000).toISOString().slice(0,10);
const strategyNames={1:"Monthly RSI cross",2:"Monthly Momentum",3:"RSI Hourly Pullback",4:"Swing High Breakout"};
function type(e){
 if(e.strategy===1&&e.kind==="MONTHLY RSI CROSS")return "Monthly RSI cross";
 if(e.strategy===2&&e.kind==="PAPER BUY")return "Momentum paper buy";
 if(e.strategy===3&&e.kind==="BUY SIGNAL")return "RSI buy signal";
 if(e.strategy===4&&(e.kind==="BREAKOUT"||e.kind==="HIGH VOLUME BREAKOUT"))return e.highVolume||e.kind==="HIGH VOLUME BREAKOUT"?"High volume breakout":"Breakout";
 if(e.strategy===4&&e.kind==="MULTI-TIMEFRAME BREAKOUT")return "Multi-timeframe confirmation";
 return null;
}
const eligible=e=>e&&type(e)&&typeof e.id==="string"&&e.id.length>0&&typeof e.stockKey==="string"&&e.stockKey.length>0&&validDay(day(e.time))&&Number.isFinite(Date.parse(e.time));
function capture(e,seen,origin,config={}){
 return {id:e.id,strategy:e.strategy,kind:e.kind,stockKey:e.stockKey,symbol:String(e.symbol||e.stockKey),company:String(e.company||""),time:e.time,observedAt:e.observedAt||e.time,frame:e.frame||"unknown",price:positive(e.price)?e.price:null,details:String(e.details||""),portfolio:String(e.portfolio||""),universe:e.strategy===2?String(e.portfolio||"").match(/^Nifty (?:200|500)/)?.[0]||"Unknown":String(config?.universe||"Unknown"),ranks:Array.isArray(e.ranks)?e.ranks.map(String):[],volumeRatio:positive(e.volumeRatio)||e.volumeRatio===0?e.volumeRatio:null,level:positive(e.level)?e.level:null,highVolume:e.highVolume===true,firstSeenAt:seen||null,origin};
}
function archive(previous,events,now,config={}){
 const old=previous?.signalAnalytics;
 // A corrupt versioned archive is a hard error, not permission to replace the ledger.
 if(old&&(old.schema!==1||!Array.isArray(old.events)||old.events.some(e=>!eligible(e))))throw Error("Invalid signal archive; refusing to overwrite recorded history");
 const records=new Map();
 for(const e of old?.events||[])if(!records.has(e.id))records.set(e.id,e);
 const add=(e,seen,origin,cfg)=>{if(eligible(e)&&!records.has(e.id))records.set(e.id,capture(e,seen,origin,cfg))};
 // Seed the still-available feed before its normal retention removes older alerts.
 for(const e of previous?.events||[])add(e,previous.generatedAt||now,"retained feed",previous.config);
 for(const e of events||[])add(e,now,"recorded",config);
 return {schema:1,startedAt:old?.startedAt||now,updatedAt:now,events:[...records.values()].sort((a,b)=>b.time.localeCompare(a.time)||a.id.localeCompare(b.id))};
}
function corporateCoverage(feed){
 const ranges=Object.values(feed?.ranges||{}).filter(r=>r.state==="ok"&&validDay(r.start)&&validDay(r.end)&&r.start<=r.end).sort((a,b)=>a.start.localeCompare(b.start)),merged=[];
 for(const r of ranges){const last=merged.at(-1);if(last&&r.start<=nextDay(last.end)){if(r.end>last.end)last.end=r.end}else merged.push({start:r.start,end:r.end})}
 return (a,b)=>merged.some(r=>r.start<=a&&r.end>=b);
}
const result=(status,reason="",extra={})=>({status,reason,date:null,ret:null,mfe:null,mae:null,targetHit:null,stopHit:null,firstHit:null,benchmark:null,excess:null,...extra});
function evaluate(engine,events,{target=10,stop=5,benchmark="Nifty 50"}={}){
 if(!positive(target)||!positive(stop)||stop>=100)throw Error("Invalid observation thresholds");
 const {dates,coverage,history,actions,latest}=engine,pos=new Map(dates.map((d,i)=>[d,i])),corp=corporateCoverage(actions.feed),benchKey=(benchmark==="Nifty 500"?engine.benchmark500:engine.benchmark50)?.key;
 const all=[],rangeCache=new Map(),isCovered=(a,b)=>{const k=a+"|"+b;if(!rangeCache.has(k))rangeCache.set(k,engine.covered(a,b));return rangeCache.get(k)};
 for(const event of (events||[]).filter(eligible)){
  const date=day(event.time),p=pos.get(date),rec=history.stocks?.[event.stockKey],row={event,type:type(event),strategy:strategyNames[event.strategy],date,marks:{},latest:null,sessions:0};
  let issue=null;
  if(!positive(event.price))issue="Signal reference price unavailable";
  else if(!latest||date>latest){for(const n of HORIZONS)row.marks[n]=result("pending","Waiting for signal-date NSE close");all.push(row);continue}
  else if(p===undefined)issue="Signal date missing from verified NSE sessions";
  else if(!rec)issue="Original stock identifier unavailable";
  else if(coverage[date]?.index!=="ok"||coverage[date]?.stocks!=="ok"||!positive(rec.closes?.[p]))issue="Signal-date NSE close not verified";
  else if((actions.byKey.get(event.stockKey)||[]).some(x=>x.ex_date===date&&x.status==="Review"))issue="Unresolved corporate action on signal date";
  const baseClose=rec?.closes?.[p],bench=history.indices?.[benchKey]?.closes,benchBase=bench?.[p];
  let mfe=0,mae=0,targetHit=null,stopHit=null,firstHit=null,previous=date;
  const count=p===undefined?0:Math.min(60,dates.length-1-p);row.sessions=count;
  if(!issue)for(let j=1;j<=count;j++){
    const i=p+j,d=dates[i],raw=rec.closes?.[i];
    if(!isCovered(previous,d)||coverage[d]?.index!=="ok"||coverage[d]?.stocks!=="ok"||!positive(raw))issue="Missing verified NSE session or stock close";
    else if(!corp(date,d))issue="Corporate-action filing coverage incomplete";
    else if(actions.review(event.stockKey,date,d))issue="Unresolved corporate action or unusual price gap";
    const factor=issue?null:actions.factor(event.stockKey,date,d);
    if(!issue&&!positive(factor))issue="Invalid verified share factor";
    if(issue){for(const n of HORIZONS.filter(n=>n>=j))row.marks[n]=result("unavailable",issue,{date:dates[p+n]||null});break}
    const ret=(raw*factor/event.price-1)*100;
    if(!finite(ret)){issue="Invalid return";break}
    mfe=Math.max(mfe,ret);mae=Math.min(mae,ret);
    if(!targetHit&&ret>=target-1e-9){targetHit=d;firstHit=firstHit||"target"}
    if(!stopHit&&ret<=-stop+1e-9){stopHit=d;firstHit=firstHit||"stop"}
    const benchmarkReturn=positive(benchBase)&&positive(bench?.[i])?(bench[i]/benchBase-1)*100:null;
    const alignedStockCloseReturn=positive(baseClose)?(raw*factor/baseClose-1)*100:null;
    const mark=result("complete","",{date:d,ret,mfe,mae,targetHit,stopHit,firstHit,benchmark:benchmarkReturn,excess:finite(benchmarkReturn)&&finite(alignedStockCloseReturn)?alignedStockCloseReturn-benchmarkReturn:null});
    if(HORIZONS.includes(j))row.marks[j]=mark;
    row.latest={...mark,sessions:j};previous=d;
  }
  for(const n of HORIZONS)if(!row.marks[n])row.marks[n]=issue?result("unavailable",issue,{date:p===undefined?null:dates[p+n]||null}):result("pending","Waiting for "+(n-count)+" further trading session(s)");
  // A last-valid observation is not a current mark if a subsequent day is unavailable.
  if(issue&&row.latest)row.latest={...row.latest,stale:true};
  all.push(row);
 }
 return all;
}
function summarize(rows,n){
 const marks=rows.map(r=>r.marks[n]),done=marks.filter(m=>m?.status==="complete"),pending=marks.filter(m=>m?.status==="pending").length,unavailable=marks.filter(m=>m?.status==="unavailable").length;
 const avg=key=>{const vals=done.map(m=>m[key]).filter(finite);return vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null};
 const ratio=fn=>done.length?done.filter(fn).length/done.length*100:null;
 return {total:rows.length,complete:done.length,pending,unavailable,avg:avg("ret"),avgMfe:avg("mfe"),avgMae:avg("mae"),avgExcess:avg("excess"),benchmarkCount:done.filter(m=>finite(m.excess)).length,win:ratio(m=>m.ret>0),target:ratio(m=>!!m.targetHit),stop:ratio(m=>!!m.stopHit),targetFirst:ratio(m=>m.firstHit==="target"),stopFirst:ratio(m=>m.firstHit==="stop")};
}
return {HORIZONS,strategyNames,type,eligible,archive,corporateCoverage,evaluate,summarize};
});
