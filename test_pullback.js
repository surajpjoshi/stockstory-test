"use strict";
const assert=require("assert"),P=require("./pullback_engine"),E=require("./stockstory_engine");
const dates=["2025-01-01","2025-01-02","2025-01-03","2025-01-06","2025-01-07","2025-01-08","2025-01-09"];
const asset={key:"INE000000001",label:"TEST",company:"Test",record:{}};
const slots=["09:15","10:15","11:15","12:15","13:15","14:15","15:15"];
const bars=[];
for(const date of dates.slice(1))for(const slot of slots){const i=bars.length;const close=i<15?200-i*2:i===15?173:i===16?174:175+i;bars.push([date+"T"+slot+":00+05:30",close-.5,close]);}
function stub(cross="2025-01-01",exit=null){
 const timeline=dates.map(date=>({date,rsi:date<cross||exit&&date>=exit?68:75,crossDate:date<cross||exit&&date>=exit?null:cross}));
 return {latest:dates.at(-1),dates,monthlyRSIStrategy:()=>({rows:[{...asset,monthlyRSI:timeline.at(-1).rsi,crossDate:timeline.at(-1).crossDate,timeline}],total:1,qualified:1}),stockRSI:()=>({value:60}),latestOnOrBefore:d=>dates.filter(x=>x<=d).at(-1),covered:()=>true};
}
const asOf="2025-01-09T16:00:00+05:30",legacy={stop:0,target:0,rsi:0};
let r=P.evaluate(stub(),asset,bars,asOf,"2025-01-01",legacy);
const signals=r.events.filter(x=>x.type==="BUY SIGNAL"),entry=r.events.find(x=>x.type==="ENTRY");
assert.equal(signals.length,1);assert(signals[0].rsi>signals[0].previousRSI&&signals[0].previousRSI<30);assert(signals[0].setupTime<signals[0].time);assert(entry&&entry.time>=signals[0].time);assert.equal(r.position.signal,signals[0].time);
assert.equal(r.status,"PAPER HOLDING");
let exit=P.evaluate(stub("2025-01-01","2025-01-07"),asset,bars,asOf,"2025-01-01",legacy);assert.equal(exit.trades.length,1);assert.equal(exit.trades[0].exit,"2025-01-08T09:15:00+05:30");assert(!exit.position);
let late=P.evaluate(stub("2025-01-06"),asset,bars,asOf,"2025-01-01",legacy);assert.equal(late.events.filter(x=>x.type==="BUY SIGNAL").length,0,"no pre-crossover dip may trigger a buy");
let partial=P.evaluate(stub(),asset,bars,"2025-01-06T11:30:00+05:30");assert(partial.events.every(x=>Date.parse(x.time)<=Date.parse("2025-01-06T11:30:00+05:30")));
let gap=P.evaluate(stub(),asset,bars.filter((x,i)=>i!==16),asOf,"2025-01-01",legacy);assert.equal(gap.events.filter(x=>x.type==="ENTRY").length,0,"missing next candle blocks fill");
assert.equal(P.cleanBars([bars[0],bars[0],["2025-01-02T10:15:00+05:30",1,1]],"2025-01-02T10:20:00+05:30").length,1);
assert.equal(P.cleanBars([["2025-01-02T15:15:00+05:30",1,1]],"2025-01-02T15:29:00+05:30").length,0);
assert.equal(P.cleanBars([["2025-01-02T15:15:00+05:30",1,1]],"2025-01-02T15:30:00+05:30").length,1);
assert.equal(P.evaluate(stub(),asset,[],asOf).status,"NO HOURLY DATA");
console.log("Pullback engine passed: strict below-30 setup, later rising completed candle, next-open fill, monthly exit, no lookahead, missing candles, no hourly data.");

// 2026-only history plan: exclude stocks that qualified solely before 2026,
// keep qualifying carried-in runs, include two sessions for a potential exit.
const yrDays=["2025-11-28","2025-12-01","2025-12-30","2025-12-31","2026-01-01","2026-01-02","2026-01-05","2026-01-06","2026-01-07"];
const rows=[
 {key:"A",label:"A",timeline:yrDays.map((date,i)=>({date,rsi:i===3||i===4?75:65,crossDate:i===3||i===4?"2025-12-31":null}))},
 {key:"B",label:"B",timeline:yrDays.map((date,i)=>({date,rsi:i===1?75:65,crossDate:i===1?date:null}))},
 {key:"C",label:"C",timeline:yrDays.map((date,i)=>({date,rsi:i===5?75:65,crossDate:i===5?date:null}))},
 {key:"D",label:"D",timeline:yrDays.map(date=>({date,rsi:75,crossDate:null}))}
];
const target=P.plan2026({latest:yrDays.at(-1),dates:yrDays,monthlyRSIStrategy:()=>({rows})},[]);
assert.deepEqual(target.map(x=>x.key),["A","C"]);assert.equal(target[0].from,"2025-12-01");
assert.equal(target[0].to,"2026-01-05");assert.equal(target[1].from,"2025-12-03");assert.equal(target[1].to,"2026-01-06");
assert.equal(P.evaluate(stub(),asset,bars,asOf,"2026-01-01").events.length,0);
console.log("2026 planner passed: excludes old-only and unknown crossings; warm-up capped at December 2025; two exit sessions; no pre-start trades.");

// Dynamic thresholds share exactly the same verified entry opportunities.
const prepared=P.prepare(stub(),asset,bars,asOf);
const pt=P.replay(prepared,{stop:0,target:2,rsi:0});
assert.equal(pt.trades[0].reason,"Profit target");
assert(pt.trades[0].trigger<=pt.trades[0].exit);
const rsiExit=P.replay(prepared,{stop:0,target:0,rsi:40});
assert.equal(rsiExit.trades[0].reason,"Hourly RSI exit");
const modified=bars.map((b,i)=>i>=17?[b[0],b[1]*.8,b[2]*.8]:b);
const stopped=P.evaluate(stub(),asset,modified,asOf,"2025-01-01",{stop:5,target:0,rsi:0});
assert.equal(stopped.trades[0].reason,"Stop loss");
assert(stopped.trades[0].return<0);
assert.equal(P.replay(prepared,legacy).trades.length,0);
assert.equal(P.settings({stop:5,target:0,rsi:70}).target,0);
console.log("Flexible stop, target, hourly RSI exits and first-next-open fills passed.");

// Pure percentage exits must ignore both monthly and hourly RSI. Continuing
// after the monthly gate has failed must still permit a later profit target.
const afterGate=P.prepare(stub("2025-01-01","2025-01-06"),asset,bars,asOf);
const combined=P.replay(afterGate,{stop:0,target:0,rsi:0,mode:"combined"});
const perc=P.replay(afterGate,{stop:0,target:0,rsi:1,mode:"percentage"});
assert.equal(combined.trades[0].reason,"Monthly RSI no longer above 70");
assert.equal(perc.trades.length,0);assert(perc.position);
const laterTarget=P.replay(afterGate,{stop:0,target:15,rsi:1,mode:"percentage"});
assert.equal(laterTarget.trades[0].reason,"Profit target");
assert(laterTarget.trades[0].exit>combined.trades[0].exit);
assert.equal(P.plan2026({latest:yrDays.at(-1),dates:yrDays,monthlyRSIStrategy:()=>({rows})},[],true)[0].to,"2026-01-07");

const make=(key,entry,exit,price,exitPrice)=>({key,symbol:key,scenario:{mark:{time:"2026-01-20T15:30:00+05:30",price:exitPrice,day:"2026-01-20"},candidates:[{signal:{time:entry,type:"BUY SIGNAL",price,rsi:28,previousRSI:24},setups:[{time:entry.replace("10:15","09:15"),rsi:24}],entry:{time:entry,price},frontier:[{time:exit,ret:(exitPrice/price-1)*100,rsi:71,fill:{time:exit,price:exitPrice}}]}]}});
const start="2026-01-02T10:15:00+05:30",end="2026-01-05T10:15:00+05:30",start2="2026-01-06T10:15:00+05:30",end2="2026-01-07T10:15:00+05:30";
const a=make("A",start,end,100,110),b=make("B",start,end,100,110),c=make("C",start2,end2,100,110);
const p=P.portfolio([a,b,c],{stop:5,target:10,rsi:0,mode:"percentage"},{capital:100000,slots:1,fee:0});
assert.equal(p.fills,2);assert.equal(p.skipped,1);assert.equal(p.trades[0].qty,1000);assert.equal(p.trades[1].qty,1100);assert.equal(p.equity,121000);assert(Math.abs(p.return-21)<1e-8);
const q=P.portfolio([a,b],{stop:5,target:10,rsi:0,mode:"percentage"},{capital:100000,slots:2,fee:.15});
assert.equal(q.fills,2);assert(q.cash>=0);assert.equal(q.trades[0].qty,499);assert.equal(q.trades[1].qty,499);assert(Math.abs(q.equity-(100000+q.realized))<1e-8);
assert.equal(q.open.length,0);
const hold=P.portfolio([a],{stop:5,target:50,rsi:0,mode:"percentage"},{capital:100000,slots:1,fee:.15});
assert.equal(hold.open.length,1);assert(Math.abs(hold.equity-(hold.capital+hold.realized+hold.unrealized))<1e-8);
console.log("Percentage-only exits and extended history; cash/slot limits, compounding, fees, open marks and skipped trades passed.");
