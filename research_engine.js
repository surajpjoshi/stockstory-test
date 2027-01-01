/* v4 Research Workbench: conservative close-to-close hypothetical execution.
   No live orders, no guessed prices, no credential access. */
(function(root,factory){
 const api=factory(typeof module==="object"&&module.exports?require("./breadth_engine"):root.StockStoryBreadth,typeof module==="object"&&module.exports?require("./signal_analytics"):root.StockStorySignals,typeof module==="object"&&module.exports?require("./stockstory_engine"):root.StockStoryEngine);
 if(typeof module==="object"&&module.exports)module.exports=api;else root.StockStoryResearch=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(MB,SIG,E){
"use strict";
const finite=Number.isFinite,pos=x=>finite(x)&&x>0,avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null,ret=(a,b)=>pos(a)&&finite(b)?100*(b/a-1):null;
const DEFAULT={capital:100000,slots:5,risk:1,sectorCap:40,stop:5,target:10,trail:0,activate:5,hold:20,fee:.15,slippage:.1};
const names={1:"Monthly RSI cross",2:"Monthly momentum",3:"RSI hourly pullback",4:"Swing high breakout",5:"Research: 20-session close breakout",6:"Research: monthly RSI cross"};
function options(o={}){
 const q={...DEFAULT,...o},bounds={capital:[1000,1e9],slots:[1,100],risk:[.1,100],sectorCap:[1,100],stop:[.1,99],target:[.1,500],trail:[0,99],activate:[0,500],hold:[1,250],fee:[0,10],slippage:[0,10]};
 for(const [k,[lo,hi]] of Object.entries(bounds)){q[k]=Number(q[k]);if(!finite(q[k])||q[k]<lo||q[k]>hi||(["slots","hold"].includes(k)&&!Number.isInteger(q[k])))throw Error("Invalid "+k)}
 return q;
}
function istDay(t){const ms=Date.parse(t);return finite(ms)?new Date(ms+19800000).toISOString().slice(0,10):null}
function recorded(events,assets){
 const keys=new Set(assets.map(a=>a.key)),seen=new Set();
 return (events||[]).filter(e=>SIG.eligible(e)&&keys.has(e.stockKey)&&!seen.has(e.id)&&seen.add(e.id)).map(e=>{
  const day=istDay(e.time),observed=istDay(e.observedAt||e.time),first=istDay(e.firstSeenAt||e.observedAt||e.time);
  return {id:e.id,key:e.stockKey,symbol:e.symbol,company:e.company||"",strategy:e.strategy,type:SIG.type(e),signalDate:day,date:[day,observed,first].filter(Boolean).sort().at(-1),source:"Recorded",signalPrice:e.price};
 }).filter(x=>E.dateOK(x.date));
}
function observedCohort(engine,group){
 const current=engine.members(group),base=istDay(engine.snapshot.history_baseline_at);
 const history=(engine.snapshot.change_history||[]).filter(e=>e.index_id===group.key&&e.source_kind==="csv"&&["Added","Removed"].includes(e.change));
 if(!E.dateOK(base)||group.source_kind!=="csv"||group.status!=="verified")return {available:false,current,assets:current,baseline:null,memberOn:()=>false,note:"Verified CSV membership audit unavailable."};
 const all=new Map(current.map(a=>[a.key,a])),changes=[];
 for(const e of history){const a=engine.stockAsset(e),day=istDay(e.observed_at);if(!a||!E.dateOK(day))continue;all.set(a.key,all.get(a.key)||a);changes.push({key:a.key,day,change:e.change})}
 changes.sort((a,b)=>b.day.localeCompare(a.day));
 // Reverse observed changes strictly after the evaluated close. On the
 // observation day itself, conservatively keep the prior composition.
 const initial=new Set(current.map(a=>a.key)),byDate=new Map();
 const baseline=E.shiftDays(base,1);
 function memberOn(key,date){if(date<baseline)return false;if(!byDate.has(date)){const set=new Set(initial);for(const e of changes)if(e.day>=date){if(e.change==="Added")set.delete(e.key);else set.add(e.key)}byDate.set(date,set)}return byDate.get(date).has(key)}
 return {available:true,current,assets:[...all.values()],baseline,memberOn,note:"Observed CSV membership changes since "+baseline+" (observation date, not exchange-effective date). Prior history unavailable."};
}
function prepare(engine,assets,benchmark=engine.benchmark50,regimeAssets=assets){
 const plan=MB.sessionPlan(engine),joined=MB.join(MB.aggregate(engine,regimeAssets,plan),MB.benchmarkTrack(engine,benchmark,plan),{threshold:60,minCoverage:80});
 const sectors=new Map(),keys=new Set(assets.map(a=>a.key));
 // Deterministic display bucket, not a claim of unique NSE sector membership.
 for(const g of engine.official.filter(g=>g.category==="Sectoral").sort((a,b)=>a.label.localeCompare(b.label)))for(const a of engine.members(g))if(keys.has(a.key)&&!sectors.has(a.key))sectors.set(a.key,g.label);
 const tracks=new Map();
 for(const a of assets){const t=[];MB.stockTrack(engine,a,plan,(v,i,raw)=>t.push({...v,raw}));tracks.set(a.key,t)}
 const index=new Map(engine.dates.map((d,i)=>[d,i]));
 return {engine,assets,plan,joined,sectors,tracks,index};
}
function researchSignals(ctx,threshold=70){
 const {engine,assets,tracks}=ctx,dates=engine.dates,out=[],known={breakout:0,monthly:0};
 for(const a of assets){
  const t=tracks.get(a.key),window=[];
  for(let i=0;i<t.length;i++){
   const v=t[i];if(!pos(v.close)||!finite(v.change)){window.length=0;if(pos(v.close))window.push(v.close);continue}
   if(window.length===20){known.breakout++;if(v.close>Math.max(...window)&&v.close>v.ma[1])out.push({id:"close20:"+a.key+":"+dates[i],key:a.key,symbol:a.label,company:a.company,strategy:5,type:names[5],date:dates[i],signalDate:dates[i],source:"Reconstructed EOD close"});window.shift()}
   window.push(v.close);
  }
 }
 // Existing point-in-time evolving-month RSI computation; additionally require
 // verified filing coverage and uninterrupted known stock observations.
 const m=engine.monthlyRSIStrategy(assets,engine.latest,threshold,true),corp=SIG.corporateCoverage(engine.actions.feed);
 for(const a of m.rows)for(const x of a.timeline||[]){if(!finite(x.rsi)||!corp(engine.earliest,x.date))continue;known.monthly++;if(x.crossDate===x.date)out.push({id:"monthly:"+a.key+":"+x.date,key:a.key,symbol:a.label,company:a.company,strategy:6,type:names[6],date:x.date,signalDate:x.date,source:"Reconstructed evolving monthly RSI"});}
 return {events:out,known};
}
function stats(trades,curve,initial,complete){
 const closed=trades.filter(t=>t.status==="Closed"),p=closed.filter(t=>t.pnl>0),l=closed.filter(t=>t.pnl<0),gain=p.reduce((s,t)=>s+t.pnl,0),loss=-l.reduce((s,t)=>s+t.pnl,0);
 let peak=initial,dd=0;for(const r of curve)if(finite(r.value)){peak=Math.max(peak,r.value);dd=Math.min(dd,ret(peak,r.value))}
 const equity=curve.at(-1)?.value??null;
 return {equity,ret:ret(initial,equity),closed:closed.length,win:closed.length?100*p.length/closed.length:null,pf:loss?gain/loss:null,profitNoLoss:gain>0&&!loss,realized:closed.reduce((s,t)=>s+t.pnl,0),drawdown:complete&&curve.length?dd:null,observedDrawdown:curve.some(r=>finite(r.value))?dd:null,avgPnl:avg(closed.map(t=>t.pnl))};
}
function simulate(ctx,events,o={}){
 const p=options(o),{engine,tracks,joined,index,sectors}=ctx,dates=engine.dates,from=o.from||engine.earliest,to=o.to||engine.latest;
 if(!E.dateOK(from)||!E.dateOK(to)||from>to)throw Error("Invalid analysis dates");
 const first=dates.findIndex(d=>d>=from),last=dates.findLastIndex(d=>d<=to),positions=new Map(),trades=[],curve=[],queue=new Map(),skips={},monthMap=new Map(),closedRegime={};
 const count=(reason,n=1)=>skips[reason]=(skips[reason]||0)+n;
 const filtered=(events||[]).filter(e=>e.date>=from&&e.date<=to&&tracks.has(e.key)&&(!o.memberOn||o.memberOn(e.key,e.date))).sort((a,b)=>a.date.localeCompare(b.date)||a.strategy-b.strategy||a.key.localeCompare(b.key)||a.id.localeCompare(b.id));
 for(const e of filtered){
  // Signal is known only on its effective date. Missing dates cannot be
  // silently moved backward; next actual NSE session is the earliest fill.
  const i=dates.findIndex(d=>d>e.date),s=index.get(e.date);
  if(i<0||i>last){count("Waiting for next session");continue}
  if(s===undefined||!ctx.plan[i].continuous||!ctx.plan[i].corporateContinuous||!pos(tracks.get(e.key)[s]?.raw)){count("Unverified signal / session");continue}
  // Classify using the close PRECEDING the signal date, even for EOD signals.
  const regime=joined[s-1]?.regime?.kind||"unavailable";
  if(o.regime&&o.regime!=="all"&&regime!==o.regime){count("Regime excluded");continue}
  const items=queue.get(i)||[];items.push({...e,regime});queue.set(i,items);
 }
 let cash=p.capital,fees=0,complete=true;
 const cost=p.fee/100,slip=p.slippage/100;
 const price=(k,i)=>tracks.get(k)?.[i]?.raw;
 const ok=(k,i)=>ctx.plan[i]?.stocksOK&&ctx.plan[i]?.corporate&&pos(price(k,i));
 const closePosition=(t,i,reason)=>{
  const fill=price(t.key,i)*(1-slip),fee=t.qty*fill*cost,proceeds=t.qty*fill-fee;cash+=proceeds;fees+=fee;
  t.exit=dates[i];t.exitPrice=fill;t.exitFee=fee;t.fees=t.entryFee+fee;t.pnl=proceeds-t.cost;t.return=ret(t.cost,proceeds);t.status="Closed";t.reason=reason;t.sessions=i-t.entryIndex;trades.push(t);positions.delete(t.key);
 };
 if(first<0||last<first)return {...stats([],[],p.capital,false),trades,curve,skips,signals:filtered.length,cash,fees,complete:false,months:[],open:[],settings:p};
 for(let i=first;i<=last;i++){
  const d=dates[i],a=ctx.plan[i],prev=dates[i-1];let valid=a.stocksOK&&a.corporate&&(i===first||a.continuous&&a.corporateContinuous);
  if(!valid)complete=false;
  // A missing observation/quantity-altering action freezes that position;
  // subsequent raw marks cannot safely reconstruct its path or quantity.
  for(const t of [...positions.values()]){
   if(t.review||!ok(t.key,i)||!a.continuous||!a.corporateContinuous||engine.actions.between(t.key,prev,d).length){t.review=true;valid=false;complete=false;continue}
   const c=price(t.key,i),v=ret(t.entryPrice,c);t.mfe=Math.max(t.mfe,v);t.mae=Math.min(t.mae,v);t.peak=Math.max(t.peak,c);
   if(t.exitOrder){closePosition(t,i,t.exitOrder);continue}
   if(v<=-p.stop)t.exitOrder="Stop close";
   else if(v>=p.target)t.exitOrder="Target close";
   else if(p.trail>0&&ret(t.entryPrice,t.peak)>=p.activate&&ret(t.peak,c)<=-p.trail)t.exitOrder="Trailing close";
   else if(i-t.entryIndex>=p.hold)t.exitOrder="Maximum holding sessions";
  }
  // Current closing prices can be used for a post-close capital assessment;
  // order sizing uses prior verified equity/marks, not this fill's close.
  const previous=curve.at(-1)?.value??(i===first?p.capital:null);
  const sectorValue=new Map();for(const t of positions.values()){const v=t.review?null:price(t.key,i-1);if(!pos(v)){valid=false;continue}sectorValue.set(t.sector,(sectorValue.get(t.sector)||0)+t.qty*v)}
  for(const e of queue.get(i)||[]){
   if(!valid||!pos(previous)||!ok(e.key,i)||!ok(e.key,i-1)||engine.actions.between(e.key,prev,d).length){count("Unverified fill / portfolio");continue}
   if(positions.has(e.key)){count("Duplicate stock");continue}
   if(positions.size>=p.slots){count("No vacancy");continue}
   const sector=sectors.get(e.key)||"Unclassified",fill=price(e.key,i)*(1+slip),unit=fill*(1+cost);
   const allocated=Math.min(previous/p.slots,previous*p.risk/p.stop,Math.max(0,previous*p.sectorCap/100-(sectorValue.get(sector)||0)),cash);
   // Notional order budget is fixed using prior equity; whole-share
   // quantity is calculated from the simulated closing execution price.
   const qty=Math.floor(allocated/unit);
   if(qty<1||qty*unit>cash+1e-8||qty*unit>allocated+1e-8){count("Risk/cash cap at fill");continue}
   const entryFee=qty*fill*cost,spent=qty*unit;cash-=spent;fees+=entryFee;
   sectorValue.set(sector,(sectorValue.get(sector)||0)+qty*fill);
   positions.set(e.key,{...e,sector,entry:d,entryIndex:i,entryPrice:fill,qty,entryFee,cost:spent,peak:fill,mfe:0,mae:0,status:"Open"});
  }
  let value=cash;for(const t of positions.values()){if(t.review||!ok(t.key,i)){valid=false;continue}value+=t.qty*price(t.key,i)}
  if(!valid)complete=false;
  curve.push({date:d,value:valid?value:null,cash,open:positions.size,regime:joined[i]?.regime?.kind||"unavailable"});
 }
 const open=[...positions.values()].map(t=>({...t,status:t.review?"Review":"Open",mark:t.review?null:price(t.key,last),value:t.review?null:t.qty*price(t.key,last),pnl:t.review?null:t.qty*price(t.key,last)-t.cost,reason:t.review?"Unverified data or corporate action; frozen":t.exitOrder?"Exit pending next close":"Marked at final close"}));
 const all=[...trades,...open];let prevValue=p.capital;
 for(const r of curve){const m=r.date.slice(0,7);if(!monthMap.has(m))monthMap.set(m,{month:m,opening:prevValue,closing:null,missing:0});const x=monthMap.get(m);x.closing=r.value;if(!finite(r.value))x.missing++;prevValue=r.value}
 for(const m of monthMap.values())m.return=m.missing?null:ret(m.opening,m.closing);
 const result=stats(all,curve,p.capital,complete);
 return {...result,trades:all,curve,skips,signals:filtered.length,cash,fees,complete,months:[...monthMap.values()],open,settings:p};
}
function compare(ctx,events,opts){
 const reg=["all","bullish","mixed","bearish","unavailable"].map(regime=>({label:regime,...simulate(ctx,events,{...opts,regime})}));
 const strategies=[1,2,3,4,5,6].filter(s=>events.some(e=>e.strategy===s)).map(s=>({label:names[s],...simulate(ctx,events.filter(e=>e.strategy===s),{...opts,regime:"all"})}));
 return {regimes:reg,strategies};
}
function walkForward(ctx,events,o,folds=3){
 const ds=ctx.engine.dates.filter(d=>d>=o.from&&d<=o.to),chunk=Math.floor(ds.length/(folds+1)),res=[];
 if(chunk<20)return res;
 for(let k=0;k<folds;k++){
  const trainFrom=ds[k*chunk],trainTo=ds[(k+1)*chunk-1],testFrom=ds[(k+1)*chunk],testTo=ds[k===folds-1?ds.length-1:(k+2)*chunk-1];
  const candidates=[];
  const stops=[3,5,8],targets=[6,10,15];
  for(const stop of stops)for(const target of targets){
   const result=simulate(ctx,events,{...o,from:trainFrom,to:trainTo,stop,target});
   candidates.push({stop,target,ret:result.ret,closed:result.closed,valid:result.complete&&result.closed>=5&&!result.open.length&&finite(result.ret)});
  }
  const best=candidates.filter(c=>c.valid).sort((a,b)=>b.ret-a.ret||a.stop-b.stop||a.target-b.target)[0];
  const test=best?simulate(ctx,events,{...o,from:testFrom,to:testTo,stop:best.stop,target:best.target}):null;
  res.push({trainFrom,trainTo,testFrom,testTo,candidates,best:test?best:null,test});
 }
 return res;
}
function correlation(ctx,k1,k2,asOf,n=60){
 const i=ctx.index.get(asOf);if(i===undefined)return {value:null,n:0};
 const a=ctx.tracks.get(k1)||[],b=ctx.tracks.get(k2)||[],x=[],y=[];
 for(let j=Math.max(0,i-n+1);j<=i;j++)if(finite(a[j]?.change)&&finite(b[j]?.change)){x.push(a[j].change);y.push(b[j].change)}
 if(x.length<20)return {value:null,n:x.length};
 const mx=avg(x),my=avg(y);let cov=0,vx=0,vy=0;
 for(let j=0;j<x.length;j++){const dx=x[j]-mx,dy=y[j]-my;cov+=dx*dy;vx+=dx*dx;vy+=dy*dy}
 return {value:vx&&vy?cov/Math.sqrt(vx*vy):null,n:x.length};
}
// Close-only screeners deliberately do not claim OHLC-based patterns.
function screen(ctx,asOf){
 const {engine,assets,tracks,index,sectors}=ctx,i=index.get(asOf);if(i===undefined)return [];
 const ranked=engine.historicalRanking({assets,window:"3M",rankingPeriod:"3M",anchor:asOf,topN:20}),leaders=new Map(ranked.rows.map(r=>[r.key,r.consistency]));
 const ind=engine.stockIndicators(engine.benchmark500,asOf,assets),inds=new Map(ind.rows.map(r=>[r.key,r]));
 const volume=new Map(engine.volumeScan(assets,asOf).rows.map(r=>[r.key,r])),rotation=MB.rotation(engine,engine.official.filter(g=>g.category==="Sectoral"),engine.benchmark50,"3M",asOf),rot=new Map(rotation.rows.map(r=>[r.label,r]));
 const corp=SIG.corporateCoverage(engine.actions.feed);
 const clipped=(x,a,b)=>Math.max(a,Math.min(b,x)),norm=x=>finite(x)?clipped((x+20)/40,0,1):null;
 function ema(values,n){if(values.length<n)return null;let v=avg(values.slice(0,n));for(const x of values.slice(n))v+=2/(n+1)*(x-v);return v}
 return assets.map(a=>{
  const t=tracks.get(a.key),now=t[i],prior=t[i-1],x=inds.get(a.key),v=volume.get(a.key),sector=sectors.get(a.key)||"Unclassified",sr=rot.get(sector);
  let seq=[];for(let j=i;j>=0&&pos(t[j]?.close);j--){seq.unshift(t[j].close);if(!finite(t[j].change))break}
  const price=now?.raw,strict=pos(price)&&pos(now.close),prior20=seq.slice(-21,-1),high20=prior20.length===20?Math.max(...prior20):null,high52=seq.length>=253?Math.max(...seq.slice(-253,-1)):null;
  const ma=now?.ma||[],e21=ema(seq,21),e34=ema(seq,34),prev21=ema(seq.slice(0,-1),21),prev34=ema(seq.slice(0,-1),34);
  const moves=t.slice(Math.max(0,i-59),i+1).map(y=>y.change),volatility=m=>m.every(finite)&&m.length?Math.sqrt(avg(m.map(z=>(z-avg(m))**2))):null,short=volatility(moves.slice(-10)),long=volatility(moves.slice(-60,-10));
  const rsi=x?.rsi?.map((z,j)=>j===2&&!corp(engine.earliest,asOf)?null:z.value)||[],components=[norm(x?.relative?.[1]),finite(leaders.get(a.key))?leaders.get(a.key)/100:null,rsi.every(finite)&&rsi.length===3?avg(rsi)/100:null,ma.every(pos)?ma.filter(m=>now.close>m).length/3:null,finite(v?.ratio)?clipped(v.ratio/3,0,1):null,norm(sr?.rs)],weights=[25,20,20,15,10,10],covered=components.reduce((n,c,j)=>n+(finite(c)?weights[j]:0),0),score=covered===100?components.reduce((n,c,j)=>n+c*weights[j],0):null;
  let obv=null,obvCount=0;const vd=engine.history.volume_dates||[],vol=engine.history.volumes?.[a.key]||[];let total=0;
  for(let j=Math.max(1,i-19);j<=i;j++){const k=vd.indexOf(engine.dates[j]),q=vol[k];if(!finite(t[j]?.change)||k<0||engine.coverage[engine.dates[j]]?.volume!=="ok"||!Number.isSafeInteger(q)||q<0||engine.actions.between(a.key,engine.dates[j-1],engine.dates[j]).length){obvCount=0;break}total+=Math.sign(t[j].change)*q;obvCount++}
  if(obvCount===20)obv=total;
  // Confirmed local closing lows: pivot requires 2 bars on either side.
  // Compare RSI on the pivot dates, not later reversal bars.
  const lows=[];
  for(let j=Math.max(2,i-60);j<=i-2;j++){
    const a=t[j];if(!pos(a?.close)||!finite(a.rsi)||![t[j-2],t[j-1],t[j+1],t[j+2]].every(z=>pos(z?.close)&&finite(z.change)))continue;
    if([t[j-2],t[j-1],t[j+1],t[j+2]].every(z=>a.close<z.close))lows.push(a);
  }
  const pair=lows.slice(-2),divergence=pair.length===2?pair[1].close<pair[0].close&&pair[1].rsi>pair[0].rsi:null;
  const baseBreak=prior20.length===20&&strict?(Math.max(...prior20)/Math.min(...prior20)-1)<=.08&&now.close>Math.max(...prior20):null;

  return {key:a.key,symbol:a.label,company:a.company,sector,price:strict?price:null,score,covered,rs:x?.relative?.[1]??null,consistency:leaders.get(a.key)??null,rsi,ratio:v?.ratio??null,sectorRS:sr?.rs??null,obv,
   breakout20:strict&&pos(high20)?now.close>high20:null,high52:strict&&pos(high52)?now.close>high52:null,emaCross:strict&&[e21,e34,prev21,prev34].every(pos)?e21>e34&&prev21<=prev34:null,stage2:strict&&ma.every(pos)&&pos(prior?.ma?.[2])?now.close>ma[1]&&ma[1]>ma[2]&&ma[2]>prior.ma[2]:null,contraction:finite(short)&&pos(long)&&moves.length===60?short/long<.6:null,divergence,baseBreak,archiveHigh:seq.length>=60?now.close>Math.max(...seq.slice(0,-1)):null};
 }).sort((a,b)=>(b.score??-1)-(a.score??-1)||(b.rs??-1e9)-(a.rs??-1e9)||a.symbol.localeCompare(b.symbol));
}
return {DEFAULT,names,options,recorded,observedCohort,prepare,researchSignals,simulate,compare,walkForward,correlation,screen};
});
