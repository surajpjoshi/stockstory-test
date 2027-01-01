const assert=require("assert"),fs=require("fs"),{build,config}=require("./alert_report");
const snapshot=JSON.parse(fs.readFileSync("data/constituents.json")),history=JSON.parse(fs.readFileSync("data/price_history.json"));
const now=new Date("2026-12-31T16:50:00+05:30"),trades=[{date:"2026-12-31",action:"BUY",symbol:"EXAMPLE",key:"KEY",price:100,qty:10},{date:"2026-12-30",action:"BUY",symbol:"OLD",key:"OLD",price:100,qty:2}];
const args={snapshot,history,momentum:{sections:{paper:[{universe:"Nifty 500",variant:"A",trades}],backtest:[{universe:"Nifty 500",variant:"B",trades}]}},cfg:{strategies:[2]},now};
const feed=build(args);assert.equal(feed.events.length,1);assert.equal(feed.events[0].symbol,"EXAMPLE");assert.equal(feed.events[0].kind,"PAPER BUY");assert.equal(build(args).events[0].id,feed.events[0].id);assert.equal(feed.marketReady,false);
assert.equal(build({...args,cfg:{strategies:[]}}).events.length,0);assert.equal(config({breakout_min_volume:-1}).breakout_min_volume,0);
assert.equal(build({...args,now:new Date("2027-01-01T16:50:00+05:30"),previous:feed}).events.length,1);
console.log("Alert feed tests passed: stable IDs, current-day events, excludes backtests, configurable strategies and retention.");

assert.equal(config({}).notification_types.includes("FAILED BREAKOUT"),false);assert.deepStrictEqual(config({notification_types:[]}).notification_types,[]);assert.deepStrictEqual(config({notification_types:["HIGH VOLUME BREAKOUT","HIGH VOLUME BREAKOUT","invalid"]}).notification_types,["HIGH VOLUME BREAKOUT"]);
assert.equal(feed.config.notification_types.includes("PAPER BUY"),true);
console.log("Notification profile defaults and type validation passed.");

// Rollover starts the server-side modeled portfolio fresh while retaining
// previously published December alerts. A January exit of a December
// historical holding must not send a forward paper-sell.
const E=require("./stockstory_engine"),e=E.createEngine(snapshot,history),g=e.official.find(x=>x.label==="Nifty 500"),stock=e.members(g)[0];
const dc="2026-12-31",jn="2027-01-04",tm=(d,h)=>d+"T"+h+":00+05:30";
const makeSignal=(d,h,setup,price)=>({signal:{time:tm(d,h),type:"BUY SIGNAL",price,rsi:27,previousRSI:24},setups:[{time:setup,rsi:24}],entry:{time:tm(d,h),price},frontier:[]});
const historical=makeSignal(dc,"14:15",tm(dc,"13:15"),100);
historical.frontier=[{time:tm(dc,"15:30"),ret:-9,rsi:24,fill:{time:tm(jn,"09:15"),price:90}}];
const fresh=makeSignal(jn,"12:15",tm(jn,"11:15"),100);
const pullback={state:"ready",rows:[{key:stock.key,symbol:stock.label,scenario:{candidates:[historical,fresh],mark:{time:tm(jn,"15:30"),price:100},yearEndMark:{time:tm(dc,"15:30"),price:91}}}]};
const yearFeed=build({...args,pullback,cfg:{strategies:[3]},now:new Date(jn+"T16:50:00+05:30")});
assert.equal(yearFeed.events.filter(x=>x.kind==="PAPER SELL").length,0);
assert.equal(yearFeed.events.filter(x=>x.kind==="PAPER BUY").length,1);
assert.equal(yearFeed.events.find(x=>x.kind==="PAPER BUY").time,tm(jn,"12:15"));
console.log("Rollover alert profile excludes historical holdings and emits fresh 2027 entries.");

assert.equal(feed.signalAnalytics.events.length,1);assert.equal(feed.signalAnalytics.events[0].price,100);
const longLater=build({...args,now:new Date("2027-02-01T16:50:00+05:30"),previous:feed});assert.equal(longLater.events.length,0);assert.equal(longLater.signalAnalytics.events.length,1);
console.log("Alert feed retention remains seven days; signal archive persists independently.");
