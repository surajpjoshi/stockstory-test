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
const asOf="2025-01-09T16:00:00+05:30";
let r=P.evaluate(stub(),asset,bars,asOf);
const signals=r.events.filter(x=>x.type==="BUY SIGNAL"),entry=r.events.find(x=>x.type==="ENTRY");
assert.equal(signals.length,1);assert(signals[0].rsi>signals[0].previousRSI&&signals[0].previousRSI<30);assert(signals[0].setupTime<signals[0].time);assert(entry&&entry.time>=signals[0].time);assert.equal(r.position.signal,signals[0].time);
assert.equal(r.status,"PAPER HOLDING");
let exit=P.evaluate(stub("2025-01-01","2025-01-07"),asset,bars,asOf);assert.equal(exit.trades.length,1);assert.equal(exit.trades[0].exit,"2025-01-08T09:15:00+05:30");assert(!exit.position);
let late=P.evaluate(stub("2025-01-06"),asset,bars,asOf);assert.equal(late.events.filter(x=>x.type==="BUY SIGNAL").length,0,"no pre-crossover dip may trigger a buy");
let partial=P.evaluate(stub(),asset,bars,"2025-01-06T11:30:00+05:30");assert(partial.events.every(x=>Date.parse(x.time)<=Date.parse("2025-01-06T11:30:00+05:30")));
let gap=P.evaluate(stub(),asset,bars.filter((x,i)=>i!==16),asOf);assert.equal(gap.events.filter(x=>x.type==="ENTRY").length,0,"missing next candle blocks fill");
assert.equal(P.cleanBars([bars[0],bars[0],["2025-01-02T10:15:00+05:30",1,1]],"2025-01-02T10:20:00+05:30").length,1);
assert.equal(P.cleanBars([["2025-01-02T15:15:00+05:30",1,1]],"2025-01-02T15:29:00+05:30").length,0);
assert.equal(P.cleanBars([["2025-01-02T15:15:00+05:30",1,1]],"2025-01-02T15:30:00+05:30").length,1);
assert.equal(P.evaluate(stub(),asset,[],asOf).status,"NO HOURLY DATA");
console.log("Pullback engine passed: strict below-30 setup, later rising completed candle, next-open fill, monthly exit, no lookahead, missing candles, no hourly data.");
