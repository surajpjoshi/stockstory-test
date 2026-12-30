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
function evaluate(engine,asset,raw,asOf,from="2025-01-01"){
 const daily=engine.monthlyRSIStrategy([asset],engine.latest,70,true).rows[0];
 if(!daily)return null;
 const timeline=daily.timeline||[],byDate=new Map(timeline.map(x=>[x.date,x])),sessions=engine.dates;
 const bars=cleanBars(raw,asOf),days=[...new Set(bars.map(b=>b.day))],positions=new Map(sessions.map((d,i)=>[d,i]));
 const priorGate=day=>{
   // Signals from a daily close become available on the following session, not earlier that day.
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
   return i===undefined? a.day===engine.latest&&priorGate(b.day)!==null : sessions[i-1]===a.day&&engine.covered(a.day,b.day);
 };
 let prevBar=null,prevClose=null,gain=0,loss=0,n=0,lastRSI=null,prevRSI=null,setup=null,position=null,pending=null,signal=null,lastGate=null,lastGap=false;
 const events=[],trades=[];
 for(const b of bars){
   const cont=adjacent(prevBar,b),gate=priorGate(b.day),eligible=gate&&Number.isFinite(gate.rsi)&&gate.rsi>70&&gate.crossDate&&gate.crossDate<b.day;
   if(!cont){prevClose=null;gain=loss=n=0;lastRSI=null;prevRSI=null;setup=null;if(prevBar){lastGap=true;if(pending)pending=null;}}
   if(!eligible||lastGate!==gate?.crossDate)setup=null;
   if(position&&gate&&Number.isFinite(gate.rsi)&&gate.rsi<=70&&b.day>=from&&cont){
     const ret=(b.open/position.price-1)*100;
     trades.push({...position,exit:b.time,exitPrice:b.open,return:ret,reason:"Monthly RSI no longer above 70",pnl:b.open-position.price});
     events.push({type:"SELL",time:b.time,price:b.open,reason:"Monthly RSI no longer above 70"});position=null;pending=null;signal=null;
   }
   if(pending&&cont&&eligible&&!position&&b.day>=from){
     position={entry:b.time,price:b.open,signal:pending.time,crossDate:pending.crossDate,setupTime:pending.setupTime};
     events.push({type:"ENTRY",time:b.time,price:b.open,signal:pending.time});pending=null;
   }else if(pending&&!eligible){pending=null;signal=null}
   prevRSI=lastRSI;
   if(prevClose!==null){const delta=b.close-prevClose,up=Math.max(0,delta),down=Math.max(0,-delta);if(n<14){gain+=up;loss+=down;n++;if(n===14){gain/=14;loss/=14}}else{gain=(gain*13+up)/14;loss=(loss*13+down)/14}}
   prevClose=b.close;lastRSI=n<14?null:loss===0?(gain===0?50:100):100-100/(1+gain/loss);
   if(eligible&&Number.isFinite(lastRSI)){
     // Arm on a strict dip; one setup per cycle until a recovery, with re-entry disabled during a position.
     if(b.day>=from&&!position&&!pending&&lastRSI<30&&!setup)setup={time:b.end,rsi:lastRSI,crossDate:gate.crossDate};
     if(setup&&setup.time<b.end&&!position&&!pending&&cont&&Number.isFinite(prevRSI)&&lastRSI>prevRSI&&b.day>=from){
       signal={type:"BUY SIGNAL",time:b.end,price:b.close,rsi:lastRSI,previousRSI:prevRSI,crossDate:gate.crossDate,setupTime:setup.time};
       events.push(signal);pending=signal;setup=null;
     }
   }
   lastGate=gate?.crossDate||null;prevBar=b;
 }
 const gateNow=daily.monthlyRSI>70&&daily.crossDate;
 let status=!gateNow?(daily.monthlyRSI>70?"CROSS DATE UNKNOWN":"NOT ELIGIBLE"):!bars.length?"NO HOURLY DATA":daily.crossDate>=prevBar.day?"WATCH":lastRSI===null?"WARM-UP":position?"PAPER HOLDING":pending?"BUY SIGNAL":setup?"SETUP":"WATCH";
 if(position&&!gateNow)status="EXIT WATCH";
 const mark=position&&prevBar?{...position,mark:prevBar.close,markTime:prevBar.end,return:(prevBar.close/position.price-1)*100,pnl:prevBar.close-position.price}:null;
 return {key:asset.key,symbol:asset.label,company:asset.company,isin:asset.isin,monthlyRSI:daily.monthlyRSI,crossDate:daily.crossDate,monthlyAsOf:engine.latest,weeklyRSI:engine.stockRSI(asset,"weekly",engine.latest).value,dailyRSI:engine.stockRSI(asset,"daily",engine.latest).value,hourlyRSI:lastRSI,previousHourlyRSI:prevRSI,hourlyAsOf:prevBar?.end||null,candleCount:bars.length,firstCandle:bars[0]?.time||null,setup:setup||signal&&{time:signal.setupTime,rsi:null}||null,signal,position:mark,status,events,trades,gap:lastGap};
}
function scan(engine,assets,data,asOf,from="2025-01-01"){
 const initial=engine.monthlyRSIStrategy(assets,engine.latest),candidates=initial.rows.filter(r=>r.monthlyRSI>70||data[r.key]?.length);
 return {total:initial.total,qualified:initial.qualified,rows:candidates.map(a=>evaluate(engine,a,data[a.key],asOf,from)).filter(Boolean)};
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
return {cleanBars,evaluate,scan,plan2026};
});
