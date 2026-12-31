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
