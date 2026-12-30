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
const DEFAULTS=Object.freeze({stop:5,target:10,rsi:70});
function settings(raw=DEFAULTS){
 const val=(key,max)=>{const x=Number(raw[key]);return Number.isFinite(x)&&x>=0&&x<=max?x:DEFAULTS[key]};
 return {stop:val("stop",99.99),target:val("target",10000),rsi:val("rsi",100)};
}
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
 const candidates=opportunities.map(({i,signal,setups})=>{
   const entryBar=bars[i+1],entry=entryBar?.cont&&entryBar.eligible?fill(entryBar):null;
   let forced=null,lo=0,hi=0,maxRSI=-1;const frontier=[];
   if(entry)for(let j=i+1;j<bars.length;j++){
     const b=bars[j];
     if(b.cont&&b.gate&&Number.isFinite(b.gate.rsi)&&b.gate.rsi<=70){forced=fill(b);break;}
     const ret=(b.close/entry.price-1)*100,rsi=b.rsi;
     if(ret<lo||ret>hi||(Number.isFinite(rsi)&&rsi>maxRSI)){
       frontier.push({time:b.end,ret,rsi,fill:nextFill[j]});lo=Math.min(lo,ret);hi=Math.max(hi,ret);if(Number.isFinite(rsi))maxRSI=Math.max(maxRSI,rsi);
     }
   }
   return {signal,setups,entry,frontier,forced,pending:!entry&&i===bars.length-1};
 });
 const meta={key:asset.key,symbol:asset.label,company:asset.company,isin:asset.isin,monthlyRSI:daily.monthlyRSI,crossDate:daily.crossDate,monthlyAsOf:engine.latest,weeklyRSI:engine.stockRSI(asset,"weekly",engine.latest).value,dailyRSI:engine.stockRSI(asset,"daily",engine.latest).value,hourlyRSI:lastRSI,previousHourlyRSI:prevRSI,hourlyAsOf:prev?.end||null,candleCount:bars.length,firstCandle:bars[0]?.time||null,gap};
 return {...meta,scenario:{candidates,tail:run,mark:prev?{time:prev.end,price:prev.close,day:prev.day}:null}};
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
   position={entry:c.entry.time,price:c.entry.price,signal:signal.time,crossDate:signal.crossDate,setupTime:setup.time};
   events.push({type:"ENTRY",time:position.entry,price:position.price,signal:signal.time});
   let reason=null,fill=null,trigger=null;
   for(const e of c.frontier){
     if(cfg.stop&&e.ret<=-cfg.stop+1e-10)reason="Stop loss";
     else if(cfg.target&&e.ret>=cfg.target-1e-10)reason="Profit target";
     else if(cfg.rsi&&Number.isFinite(e.rsi)&&e.rsi>=cfg.rsi)reason="Hourly RSI exit";
     if(reason){fill=e.fill;trigger=e.time;break}
   }
   if(!reason&&c.forced){reason="Monthly RSI no longer above 70";fill=c.forced;trigger=c.forced.time;}
   else if(reason&&c.forced&&(!fill||c.forced.time<fill.time)){fill=c.forced;}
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
 if(position&&(!gateNow||exitPending))status="EXIT WATCH";
 const marked=position&&mark?{...position,mark:mark.price,markTime:mark.time,return:(mark.price/position.price-1)*100,pnl:mark.price-position.price,...(exitPending?{exitPending}: {})}:null;
 return {...row,setup:setup||signal&&{time:signal.setupTime,rsi:null}||null,signal,position:marked,status,events,trades};
}
function evaluate(engine,asset,raw,asOf,from="2025-01-01",config=DEFAULTS){
 const row=prepare(engine,asset,raw,asOf,from);return row?replay(row,config):null;
}
function scan(engine,assets,data,asOf,from="2025-01-01",config=DEFAULTS){
 const initial=engine.monthlyRSIStrategy(assets,engine.latest),candidates=initial.rows.filter(r=>r.monthlyRSI>70||data[r.key]?.length);
 return {total:initial.total,qualified:initial.qualified,rows:candidates.map(a=>evaluate(engine,a,data[a.key],asOf,from,config)).filter(Boolean)};
}
// Plan the requested calendar-year backtest. A stock must have a verified
// above-70 run that is usable by a session in 2026. Include warm-up before
// its first qualifying date and sessions after its last qualifying close
// so a simulated position can exit without fetching all inactive symbols.
function plan2026(engine,assets){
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
   const to=days[Math.min(maxPos,lastMatch.i+2)]||end;
   out.push({key:a.key,symbol:a.label,from:requestedStart<warm?warm:requestedStart,to,first_qualified:firstMatch.t.date,last_qualified:lastMatch.t.date});
 }
 return out.sort((a,b)=>a.key.localeCompare(b.key));
}
return {cleanBars,evaluate,scan,plan2026,prepare,replay,settings,DEFAULTS};
});
