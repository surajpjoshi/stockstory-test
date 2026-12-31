/* Strategy 3: completed hourly bars, monthly gate known at the previous NSE close.
   Pure evaluator; never invokes a brokerage or creates a real order. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.StockStoryPullback=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const SLOT=["09:15","10:15","11:15","12:15","13:15","14:15","15:15"];
const positive=x=>typeof x==="number"&&Number.isFinite(x)&&x>0;
const stamp=(day,time)=>day+"T"+time+":00+05:30";
const endOf=(day,slot)=>stamp(day,slot===6?"15:30":SLOT[slot+1]);
function cleanBars(raw,asOf){
 const map=new Map();
 for(const v of raw||[]){
  if(!Array.isArray(v)||v.length<3||!positive(v[1])||!positive(v[2]))continue;
  const d=new Date(v[0]);if(!Number.isFinite(+d))continue;
  const local=new Date(+d+19800000).toISOString(),day=local.slice(0,10),slot=SLOT.indexOf(local.slice(11,16));
  if(slot<0||local.slice(17,19)!=="00"||Date.parse(endOf(day,slot))>Date.parse(asOf))continue;
  const time=stamp(day,SLOT[slot]);map.set(time,{time,day,slot,end:endOf(day,slot),open:v[1],close:v[2]});
 }
 return [...map.values()].sort((a,b)=>a.time.localeCompare(b.time));
}
// Only simulated entry opportunities, threshold-crossing frontiers and marks
// are published. The full Upstox hourly candle archive stays in the private cache.
const DEFAULTS=Object.freeze({stop:5,target:10,rsi:70,trailActivation:"profit",trailTrigger:5,trailRSI:70,trailDistance:3,trailHourlyExit:false,trailMonthlyExit:false});
function settings(raw=DEFAULTS){
 const val=(key,max)=>{const x=Number(raw[key]);return Number.isFinite(x)&&x>=0&&x<=max?x:DEFAULTS[key]};
 return {stop:val("stop",99.99),target:val("target",10000),rsi:val("rsi",100),mode:["percentage","trailing"].includes(raw.mode)?raw.mode:"combined",trailActivation:raw.trailActivation==="rsi"?"rsi":"profit",trailTrigger:val("trailTrigger",10000),trailRSI:Math.max(1,val("trailRSI",100)),trailDistance:Math.max(.01,val("trailDistance",99.99)),trailHourlyExit:raw.trailHourlyExit===true,trailMonthlyExit:raw.trailMonthlyExit===true};
}
// A new peak or RSI record can activate a trailing rule. Between such
// records only progressively lower closes can be the first stop breach.
// Keep those derived points, not a full candle archive per opportunity.
function trailingFrontier(){let peak=0,maxRSI=-1,segmentMin=Infinity,first=true;return (ret,rsi)=>{
 const reset=first||ret>peak||(Number.isFinite(rsi)&&rsi>maxRSI);
 const keep=reset||ret<segmentMin;
 if(reset)segmentMin=ret;else segmentMin=Math.min(segmentMin,ret);
 peak=Math.max(peak,ret);if(Number.isFinite(rsi))maxRSI=Math.max(maxRSI,rsi);first=false;return keep;
}}
function prepare(engine,asset,raw,asOf,from="2025-01-01"){
 const daily=engine.monthlyRSIStrategy([asset],engine.latest,70,true).rows[0];
 if(!daily)return null;
 const byDate=new Map((daily.timeline||[]).map(x=>[x.date,x])),sessions=engine.dates;
 const bars=cleanBars(raw,asOf),positions=new Map(sessions.map((d,i)=>[d,i]));
 const priorGate=day=>{
   const i=positions.get(day),previous=i===undefined?engine.latestOnOrBefore(day):sessions[i-1];
   if(!previous||previous>=day||Date.parse(day)-Date.parse(previous)>4*86400000)return null;
   if(i!==undefined&&!engine.covered(previous,day))return null;
   if(i===undefined&&(previous!==engine.latest||day<=engine.latest))return null;
   return byDate.get(previous)||null;
 };
 const adjacent=(a,b)=>{
   if(!a)return false;
   if(a.day===b.day)return b.slot===a.slot+1;
   if(engine.actions?.between(asset.key,a.day,b.day).length)return false;
   if(a.slot!==6||b.slot!==0)return false;
   const i=positions.get(b.day);
   return i===undefined?a.day===engine.latest&&priorGate(b.day)!==null:sessions[i-1]===a.day&&engine.covered(a.day,b.day);
 };
 let prev=null,prevClose=null,gain=0,loss=0,n=0,lastRSI=null,prevRSI=null,gap=false,run=[];
 const opportunities=[];
 for(let i=0;i<bars.length;i++){
   const b=bars[i],gate=priorGate(b.day),cont=adjacent(prev,b);
   b.cont=cont;b.gate=gate;b.eligible=!!(gate&&Number.isFinite(gate.rsi)&&gate.rsi>70&&gate.crossDate&&gate.crossDate<b.day);
   if(!cont){prevClose=null;gain=loss=n=0;lastRSI=null;run=[];if(prev)gap=true;}
   if(!b.eligible||prev?.gate?.crossDate!==gate?.crossDate)run=[];
   prevRSI=lastRSI;
   if(prevClose!==null){const delta=b.close-prevClose,up=Math.max(0,delta),down=Math.max(0,-delta);if(n<14){gain+=up;loss+=down;n++;if(n===14){gain/=14;loss/=14}}else{gain=(gain*13+up)/14;loss=(loss*13+down)/14}}
   prevClose=b.close;b.rsi=lastRSI=n<14?null:loss===0?(gain===0?50:100):100-100/(1+gain/loss);
   if(b.day>=from&&b.eligible&&Number.isFinite(lastRSI)){
     if(run.length&&cont&&Number.isFinite(prevRSI)&&lastRSI>prevRSI){
       opportunities.push({i,signal:{type:"BUY SIGNAL",time:b.end,price:b.close,rsi:lastRSI,previousRSI:prevRSI,crossDate:gate.crossDate},setups:run});
       run=[];
     }
     // When flat after a previous ignored signal, the current below-30
     // candle itself can start a new candidate. Replay blocks duplicates.
     if(lastRSI<30)run=[...run,{time:b.end,rsi:lastRSI}];
   }
   prev=b;
 }
 const fill=b=>b?{time:b.time,price:b.open}:null;
 // A threshold trigger cannot be filled across a missing expected bar.
 // Wait for the first subsequent opening that has a verified predecessor.
 const nextFill=new Array(bars.length);let next=null;
 for(let i=bars.length-1;i>=0;i--){nextFill[i]=next;if(bars[i].cont)next=fill(bars[i]);}
 // Shared derived threshold-event dictionary: compact integer references
 // avoid duplicating an identical close/RSI/fill observation for each entry.
 const trailEvents=[],eventIndex=new Map();
 const trailPoint=(j,b)=>{if(!eventIndex.has(j)){const f=nextFill[j];eventIndex.set(j,trailEvents.length);trailEvents.push([b.end,b.close,b.rsi,f?.time||null,f?.price??null])}return eventIndex.get(j)};
 const candidates=opportunities.map(({i,signal,setups})=>{
   const entryBar=bars[i+1],entry=entryBar?.cont&&entryBar.eligible?fill(entryBar):null;
   let forced=null,lo=0,hi=0,maxRSI=-1;const frontier=[],trail=[],keep=trailingFrontier();
   if(entry)for(let j=i+1;j<bars.length;j++){
     const b=bars[j];
     if(!forced&&b.cont&&b.gate&&Number.isFinite(b.gate.rsi)&&b.gate.rsi<=70)forced=fill(b);
     const ret=(b.close/entry.price-1)*100,rsi=b.rsi;
     if(keep(ret,rsi))trail.push(trailPoint(j,b));
     if(ret<lo||ret>hi||(Number.isFinite(rsi)&&rsi>maxRSI)){
       frontier.push({time:b.end,ret,rsi,fill:nextFill[j]});lo=Math.min(lo,ret);hi=Math.max(hi,ret);if(Number.isFinite(rsi))maxRSI=Math.max(maxRSI,rsi);
     }
   }
   return {signal,setups,entry,frontier,trail,forced,pending:!entry&&i===bars.length-1};
 });
 const meta={key:asset.key,symbol:asset.label,company:asset.company,isin:asset.isin,monthlyRSI:daily.monthlyRSI,crossDate:daily.crossDate,monthlyAsOf:engine.latest,weeklyRSI:engine.stockRSI(asset,"weekly",engine.latest).value,dailyRSI:engine.stockRSI(asset,"daily",engine.latest).value,hourlyRSI:lastRSI,previousHourlyRSI:prevRSI,hourlyAsOf:prev?.end||null,candleCount:bars.length,firstCandle:bars[0]?.time||null,gap};
 const yearEnd=bars.findLast(b=>b.day<="2026-12-31");
 return {...meta,scenario:{version:3,candidates,trailEvents,yearEndMark:yearEnd?{time:yearEnd.end,price:yearEnd.close,day:yearEnd.day}:null,tail:run,mark:prev?{time:prev.end,price:prev.close,day:prev.day}:null}};
}
// Entries always use the monthly gate. Only exit rules change.
function candidateExit(c,rawSettings=DEFAULTS,trailEvents=null){
 const cfg=settings(rawSettings);
 if(cfg.mode==="trailing"){
   if(!c.entry||!Array.isArray(c.trail)||!Array.isArray(trailEvents))return {reason:null,fill:null,trigger:null,unavailable:true};
   const entry=c.entry.price,initial=cfg.stop?entry*(1-cfg.stop/100):null,forced=cfg.trailMonthlyExit?c.forced:null;
   let peak=entry,active=cfg.trailActivation==="profit"&&cfg.trailTrigger===0,activationTime=active?c.entry.time:null,stopPrice=initial,reason=null,fill=null,trigger=null;
   const ratchet=()=>{if(active)stopPrice=Math.max(stopPrice??0,peak*(1-cfg.trailDistance/100))};
   ratchet();
   for(const idx of c.trail){
     const point=trailEvents[idx];if(!point)continue;
     const [time,close,rsi,fillTime,fillPrice]=point;
     if(forced&&time>forced.time)break;
     if(!positive(close))continue;
     peak=Math.max(peak,close);
     if(!active&&(cfg.trailActivation==="rsi"?Number.isFinite(rsi)&&rsi>=cfg.trailRSI:(peak/entry-1)*100>=cfg.trailTrigger-1e-10)){active=true;activationTime=time}
     ratchet();
     if(stopPrice!==null&&close<=stopPrice+1e-10)reason=active&&(initial===null||stopPrice>initial+1e-10)?"Trailing stop":"Stop loss";
     else if(cfg.trailHourlyExit&&cfg.rsi&&Number.isFinite(rsi)&&rsi>=cfg.rsi)reason="Hourly RSI exit";
     if(reason){fill=fillTime&&positive(fillPrice)?{time:fillTime,price:fillPrice}:null;trigger=time;break}
   }
   if(!reason&&forced){reason="Monthly RSI no longer above 70";fill=forced;trigger=forced.time}
   else if(reason&&forced&&(!fill||forced.time<fill.time))fill=forced;
   if(c.actionBoundary&&fill?.time.slice(0,10)>=c.actionBoundary)fill=null;
   return {reason,fill,trigger,trailing:{peak,stopPrice,activated:active,activationTime}};
 }
 const forced=cfg.mode==="combined"?c.forced:null;
 let reason=null,fill=null,trigger=null;
 for(const e of c.frontier||[]){
   // Monthly gate exit is known at this opening; later bars cannot override it.
   if(forced&&e.time>forced.time)break;
   if(cfg.stop&&e.ret<=-cfg.stop+1e-10)reason="Stop loss";
   else if(cfg.target&&e.ret>=cfg.target-1e-10)reason="Profit target";
   else if(cfg.mode==="combined"&&cfg.rsi&&Number.isFinite(e.rsi)&&e.rsi>=cfg.rsi)reason="Hourly RSI exit";
   if(reason){fill=e.fill;trigger=e.time;break}
 }
 if(!reason&&forced){reason="Monthly RSI no longer above 70";fill=forced;trigger=forced.time}
 else if(reason&&forced&&(!fill||forced.time<fill.time))fill=forced;
 if(c.actionBoundary&&fill?.time.slice(0,10)>=c.actionBoundary)fill=null;
 return {reason,fill,trigger};
}
// Chronological cash-constrained paper portfolio. Independent candidate signals
// are reconsidered after rejected orders so unavailable cash never creates phantom holdings.
function portfolio(rows,rawSettings=DEFAULTS,opts={}){
 const cfg=settings(rawSettings),capital=Number(opts.capital),limit=Math.trunc(Number(opts.slots)),feePct=Number(opts.fee);
 if(!positive(capital)||!Number.isSafeInteger(limit)||limit<1||limit>100||!Number.isFinite(feePct)||feePct<0||feePct>10)return null;
 if(cfg.mode==="trailing"&&(rows||[]).some(r=>r.scenario?.candidates?.some(c=>c.entry&&(!Array.isArray(c.trail)||!Array.isArray(r.scenario.trailEvents)))))return null;
 const fee=feePct/100,positions=new Map(),states=new Map(),events=[],schedule=[],trades=[],months=new Map();
 let cash=capital,signals=0,fills=0,skipped=0,noFill=0;
 const month=t=>{const k=t.slice(0,7);if(!months.has(k))months.set(k,{month:k,signals:0,entries:0,exits:0,skipped:0,gross:0,fees:0,net:0,cash:null});return months.get(k)};
 for(const row of rows||[])for(const c of row.scenario?.candidates||[]){
   if(!c.signal||!c.setups?.length)continue;
   const key=row.key||row.symbol; schedule.push({type:"signal",time:c.signal.time,key,row,c});
   if(c.entry)schedule.push({type:"entry",time:c.entry.time,key,row,c});
 }
 schedule.sort((a,b)=>a.time.localeCompare(b.time)||(a.type===b.type?0:a.type==="signal"?-1:1)||a.key.localeCompare(b.key));
 const state=k=>{if(!states.has(k))states.set(k,{exitAt:"",blocked:"",pending:null});return states.get(k)};
 const flush=until=>{
   const due=[...positions.entries()].filter(([k,p])=>p.out.fill&&p.out.fill.time<=until).sort((a,b)=>a[1].out.fill.time.localeCompare(b[1].out.fill.time)||a[0].localeCompare(b[0]));
   for(const [k,p] of due){
     const {fill,reason,trigger,trailing}=p.out,proceeds=p.qty*fill.price,exitFee=proceeds*fee,gross=p.qty*(fill.price-p.price),fees=p.entryFee+exitFee,net=gross-fees;
     cash+=proceeds-exitFee;positions.delete(k);state(k).exitAt=fill.time;
     const {out,mark,...holding}=p,t={...holding,exit:fill.time,exitPrice:fill.price,reason,trigger,...(trailing?{trailing}:{}),grossPnl:gross,fees,netPnl:net,return:100*(fill.price/p.price-1),netReturn:100*net/(p.qty*p.price+p.entryFee),cashAfter:cash};
     trades.push(t);events.push({type:"SELL",time:fill.time,price:fill.price,key:k});
     const m=month(fill.time);m.exits++;m.gross+=gross;m.fees+=fees;m.net+=net;m.cash=cash;
   }
 };
 for(const e of schedule){
   flush(e.time);
   const st=state(e.key),c=e.c;
   if(e.type==="signal"){
     if(positions.has(e.key)||st.pending)continue;
     const setup=c.setups.find(x=>x.time>st.exitAt&&x.time>st.blocked);
     if(!setup||c.signal.time<=st.blocked)continue;
     st.blocked=c.signal.time;signals++;month(e.time).signals++;
     events.push({...c.signal,key:e.key,setupTime:setup.time});
     if(c.entry)st.pending={candidate:c,setupTime:setup.time};else noFill++;
   }else{
     if(st.pending?.candidate!==c)continue;
     const setupTime=st.pending.setupTime;st.pending=null;
     const vacancies=limit-positions.size,price=c.entry.price,qty=positive(price)&&vacancies>0?Math.floor((cash/vacancies+1e-8)/(price*(1+fee))):0;
     if(qty<1||positions.has(e.key)||qty*price*(1+fee)>cash+1e-7){skipped++;month(e.time).skipped++;continue}
     const entryFee=qty*price*fee;cash=Math.max(0,cash-qty*price-entryFee);fills++;
     const p={key:e.key,symbol:e.row.symbol,company:e.row.company,entry:c.entry.time,price,qty,entryFee,signal:c.signal.time,setupTime,out:candidateExit(c,cfg,e.row.scenario.trailEvents),mark:c.actionBoundary?null:e.row.scenario.mark,actionBoundary:c.actionBoundary||null};
     positions.set(e.key,p);events.push({type:"ENTRY",time:p.entry,price,key:e.key,qty});const m=month(p.entry);m.entries++;m.cash=cash;
   }
 }
 flush("9999");
 const open=[...positions.values()].map(p=>{
   const {out,mark,...holding}=p,usable=mark&&positive(mark.price)&&mark.time>=p.entry,markPrice=usable?mark.price:null;
   return {...holding,...(out.trailing?{trailing:out.trailing}:{}),mark:markPrice,markTime:usable?mark.time:null,markValue:usable?p.qty*markPrice:null,grossPnl:usable?p.qty*(markPrice-p.price):null,netPnl:usable?p.qty*(markPrice-p.price)-p.entryFee:null,return:usable?100*(markPrice/p.price-1):null,reason:p.actionBoundary?"Corporate action review; valuation withheld":out.reason?out.reason+" · pending fill":null};
 });
 const sum=(xs,k)=>xs.reduce((n,x)=>n+(Number.isFinite(x[k])?x[k]:0),0),valued=open.every(p=>p.markValue!==null),marketValue=valued?sum(open,"markValue"):null,equity=valued?cash+marketValue:null;
 return {capital,limit,feePct,cash,marketValue,equity,return:equity===null?null:100*(equity/capital-1),realized:sum(trades,"netPnl"),unrealized:valued?sum(open,"netPnl"):null,signals,fills,skipped,noFill,trades,open,events,months:[...months.values()].sort((a,b)=>a.month.localeCompare(b.month))};
}
function replay(row,rawSettings=DEFAULTS){
 const cfg=settings(rawSettings),scenario=row.scenario;
 if(!scenario)return row;
 const events=[],trades=[];let exitAt="",blockedThrough="",position=null,pending=null,signal=null,exitPending=null;
 for(const c of scenario.candidates){
   if(position||pending)break;
   const setup=c.setups.find(s=>s.time>exitAt&&s.time>blockedThrough);
   if(!setup||c.signal.time<=blockedThrough)continue;
   signal={...c.signal,setupTime:setup.time};events.push(signal);
   // A signal consumes its setup. An unfilled signal is not treated as a trade.
   blockedThrough=signal.time;
   if(!c.entry){if(c.pending)pending=signal;else signal=null;continue;}
   position={entry:c.entry.time,price:c.entry.price,signal:signal.time,crossDate:signal.crossDate,setupTime:setup.time,actionBoundary:c.actionBoundary||null};
   events.push({type:"ENTRY",time:position.entry,price:position.price,signal:signal.time});
   const {reason,fill,trigger,trailing}=candidateExit(c,cfg,scenario.trailEvents);
   if(trailing)position.trailing=trailing;
   if(reason&&fill){
     const ret=(fill.price/position.price-1)*100;
     trades.push({...position,exit:fill.time,exitPrice:fill.price,return:ret,reason,trigger,pnl:fill.price-position.price});
     events.push({type:"SELL",time:fill.time,price:fill.price,reason});exitAt=fill.time;position=null;signal=null;continue;
   }
   if(reason)exitPending={reason,trigger};
 }
 const mark=scenario.mark,gateNow=row.monthlyRSI>70&&row.crossDate;
 const setup=!position&&!pending?scenario.tail.find(s=>s.time>exitAt&&s.time>blockedThrough)||null:null;
 let status=!gateNow?(row.monthlyRSI>70?"CROSS DATE UNKNOWN":"NOT ELIGIBLE"):!mark?"NO HOURLY DATA":row.crossDate>=mark.day?"WATCH":row.hourlyRSI===null?"WARM-UP":position?"PAPER HOLDING":pending?"BUY SIGNAL":setup?"SETUP":"WATCH";
 if(position)status=exitPending||(!gateNow&&(cfg.mode==="combined"||cfg.mode==="trailing"&&cfg.trailMonthlyExit))?"EXIT WATCH":"PAPER HOLDING";
 const marked=position&&position.actionBoundary?{...position,mark:null,markTime:null,return:null,pnl:null}:position&&mark?{...position,mark:mark.price,markTime:mark.time,return:(mark.price/position.price-1)*100,pnl:mark.price-position.price,...(exitPending?{exitPending}: {})}:null;if(position?.actionBoundary)status="CORPORATE ACTION REVIEW";
 return {...row,setup:setup||signal&&{time:signal.setupTime,rsi:null}||null,signal,position:marked,status,events,trades};
}
function evaluate(engine,asset,raw,asOf,from="2025-01-01",config=DEFAULTS){
 const row=prepare(engine,asset,raw,asOf,from);return row?{...replay(guardRows([row],engine)[0],config),scenario:row.scenario}:null;
}
function scan(engine,assets,data,asOf,from="2025-01-01",config=DEFAULTS){
 const initial=engine.monthlyRSIStrategy(assets,engine.latest),candidates=initial.rows.filter(r=>r.monthlyRSI>70||data[r.key]?.length);
 return {total:initial.total,qualified:initial.qualified,rows:candidates.map(a=>evaluate(engine,a,data[a.key],asOf,from,config)).filter(Boolean)};
}
// Plan the requested calendar-year backtest. A stock must have a verified
// above-70 run that is usable by a session in 2026. Include warm-up before
// its first qualifying date and sessions after its last qualifying close
// so a simulated position can exit without fetching all inactive symbols.
function plan2026(engine,assets,extended=false){
 const first="2026-01-01",last="2026-12-31",warm="2025-12-01";
 const end=engine.latest&&engine.latest<last?engine.latest:last;
 if(!end||end<first)return [];
 const data=engine.monthlyRSIStrategy(assets,engine.latest,70,true),days=engine.dates;
 const maxPos=days.findLastIndex(d=>d<=end);
 const prevPos=days.findLastIndex(d=>d<first);
 const out=[];
 for(const a of data.rows){
   const matches=(a.timeline||[]).map((t,i)=>({t,i})).filter(({t,i})=>i>=prevPos&&i<=maxPos&&t.rsi>70&&t.crossDate&&t.date<=end);
   if(!matches.length)continue;
   const firstMatch=matches[0],lastMatch=matches.at(-1);
   const startDate=new Date(firstMatch.t.date+"T00:00:00Z");startDate.setUTCDate(startDate.getUTCDate()-30);
   const requestedStart=startDate.toISOString().slice(0,10);
   const to=extended?end:(days[Math.min(maxPos,lastMatch.i+2)]||end);
   out.push({key:a.key,symbol:a.label,from:requestedStart<warm?warm:requestedStart,to,first_qualified:firstMatch.t.date,last_qualified:lastMatch.t.date});
 }
 return out.sort((a,b)=>a.key.localeCompare(b.key));
}

// Reconstruct daily marked equity from fills and verified NSE closing prices.
// No forward fill over missing prices; drawdown unavailable across missing days.
function dailyDrawdown(p,dates,getClose,from="2026-01-01",through="2026-12-31"){
 if(!p||!positive(p.capital)||p.open?.some(x=>x.actionBoundary))return {drawdown:null,days:0,missing:0};
 const orders=[];for(const t of [...p.trades,...p.open]){
   orders.push({date:t.entry.slice(0,10),time:t.entry,side:"entry",trade:t});
   if(t.exit)orders.push({date:t.exit.slice(0,10),time:t.exit,side:"exit",trade:t});
 }
 orders.sort((a,b)=>a.time.localeCompare(b.time)||(a.side===b.side?0:a.side==="exit"?-1:1));
 let cash=p.capital,peak=p.capital,drawdown=0,i=0,days=0,missing=0;const open=new Map();
 for(const date of dates){
   if(date<from||date>through)continue;
   while(i<orders.length&&orders[i].date<=date){const e=orders[i++],t=e.trade,key=t.key+"|"+t.entry;
     if(e.side==="entry"){cash-=t.qty*t.price+t.entryFee;open.set(key,t)}
     else{cash+=t.qty*t.exitPrice-(t.fees-t.entryFee);open.delete(key)}
   }
   let equity=cash,valid=true;
   for(const t of open.values()){const close=getClose(t.key,date);if(!positive(close)){valid=false;break}equity+=t.qty*close}
   if(!valid){missing++;continue}days++;peak=Math.max(peak,equity);drawdown=Math.min(drawdown,(equity/peak-1)*100);
 }
 return {drawdown:days&&missing===0?drawdown:null,days,missing,observed:days?drawdown:null};
}

// The historical 2026 simulation and the independent 2027+ replay must
// never share positions, cash or fills. Preserve December's last mark rather
// than incorrectly valuing a historical portfolio using a January close.
const HISTORICAL_END="2026-12-31T23:59:59+05:30",FORWARD_START="2027-01-01T00:00:00+05:30";
function comparisonRows2026(rows){
 return (rows||[]).map(r=>{
   const s=r.scenario;if(!s)return r;
   const end=HISTORICAL_END;
   const events=(s.trailEvents||[]).map(x=>x[0]<=end?[x[0],x[1],x[2],x[3]&&x[3]<=end?x[3]:null,x[3]&&x[3]<=end?x[4]:null]:x);
   const candidates=s.candidates.filter(c=>c.signal.time<=end).map(c=>({...c,entry:c.entry?.time<=end?c.entry:null,forced:c.forced?.time<=end?c.forced:null,frontier:(c.frontier||[]).filter(x=>x.time<=end).map(x=>({...x,fill:x.fill?.time<=end?x.fill:null})),trail:c.trail?.filter(i=>events[i]?.[0]<=end),pending:c.pending||!!(c.entry&&c.entry.time>end)}));
   const mark=s.mark?.time<=end?s.mark:s.yearEndMark||null;
   return {...r,scenario:{...s,candidates,trailEvents:events,mark,tail:(s.tail||[]).filter(x=>x.time<=end)}};
 });
}
function forwardRows2027(rows){
 return (rows||[]).map(r=>{
   const s=r.scenario;if(!s)return {...r,events:[],trades:[],position:null,signal:null,setup:null};
   const candidates=s.candidates.filter(c=>c.signal.time>=FORWARD_START).map(c=>({...c,setups:(c.setups||[]).filter(x=>x.time>=FORWARD_START)})).filter(c=>c.setups.length);
   return {...r,scenario:{...s,candidates,mark:s.mark?.time>=FORWARD_START?s.mark:null,tail:(s.tail||[]).filter(x=>x.time>=FORWARD_START)}};
 });
}
function guardRows(rows,engine){
 if(!engine?.actions)return rows;
 return rows.map(r=>{
   const s=r.scenario;if(!s)return r;
   const list=engine.actions.byKey.get(r.key)||[];
   if(!list.length)return r;
   const day=t=>String(t||"").slice(0,10),firstAffected=(from,to)=>list.find(a=>a.ex_date>day(from)&&a.ex_date<=day(to));
   const candidates=[];
   for(const c of s.candidates||[]){
     // The archived scenario may predate this audit. Reject a setup formed
     // across a capital event or within three trading sessions of its date.
     const signalDay=day(c.signal?.time),i=engine.dates.findLastIndex(d=>d<=signalDay),warm=engine.dates[Math.max(0,i-3)]||signalDay;
     const recent=list.some(a=>a.ex_date>=warm&&a.ex_date<=signalDay);
     if(recent||firstAffected(c.setups?.[0]?.time||c.signal?.time,c.signal?.time))continue;
     if(!c.entry){candidates.push(c);continue}
     const cross=firstAffected(c.signal.time,c.entry.time);
     if(cross)continue;
     const boundary=firstAffected(c.entry.time,s.mark?.time||engine.latest);
     if(!boundary){candidates.push(c);continue}
     const before=t=>t&&day(t)<boundary.ex_date,trailEvents=s.trailEvents||[];
     candidates.push({...c,actionBoundary:boundary.ex_date,forced:before(c.forced?.time)?c.forced:null,
       frontier:(c.frontier||[]).filter(x=>before(x.time)).map(x=>({...x,fill:before(x.fill?.time)?x.fill:null})),
       trail:c.trail?.filter(i=>before(trailEvents[i]?.[0]))});
   }
   // Trail points are shared; null only a candidate's cross-boundary fill
   // at evaluation time (guarded in candidateExit).
   return {...r,corporateReview:true,scenario:{...s,candidates}};
 });
}
function reportRows(rows,period,engine){return guardRows(period==="forward"?forwardRows2027(rows):comparisonRows2026(rows),engine)}
function livePeriod(day){return day>="2027-01-01"?"forward":"historical"}

function comparisonConfigs(base=DEFAULTS){
 const common={...settings(base),mode:"percentage",target:10,rsi:0};
 return [
  {id:"A",label:"Fixed 10% target",config:common},
  {id:"B",label:"Profit 5% · trail 3%",config:{...common,mode:"trailing",trailActivation:"profit",trailTrigger:5,trailDistance:3,trailHourlyExit:false,trailMonthlyExit:false}},
  {id:"C",label:"Profit 10% · trail 5%",config:{...common,mode:"trailing",trailActivation:"profit",trailTrigger:10,trailDistance:5,trailHourlyExit:false,trailMonthlyExit:false}},
  {id:"D",label:"Hourly RSI 70 · trail 5%",config:{...common,mode:"trailing",trailActivation:"rsi",trailRSI:70,trailDistance:5,trailHourlyExit:false,trailMonthlyExit:false}}
 ];
}

return {cleanBars,evaluate,scan,plan2026,prepare,replay,settings,candidateExit,portfolio,dailyDrawdown,comparisonRows2026,forwardRows2027,reportRows,livePeriod,comparisonConfigs,trailingFrontier,DEFAULTS};
});
