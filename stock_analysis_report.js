"use strict";
const fs=require("fs"),E=require("./stockstory_engine"),A=require("./stock_analysis_engine");
const read=(path,fallback)=>{try{return JSON.parse(fs.readFileSync(path,"utf8"))}catch(e){if(e.code==="ENOENT")return fallback;throw e}};
const engine=E.createEngine(read("data/constituents.json",{}),read("data/price_history.json",{})),plan=A.plan(engine);
if(process.argv.includes("--plan")){process.stdout.write(JSON.stringify({asOf:engine.latest,stocks:plan}));process.exit(0)}
const raw=JSON.parse(fs.readFileSync(process.argv[2],"utf8")),prior=read("data/stock_analysis_report.json",{rows:{}}),rows={};
const assets=new Map(engine.official.filter(g=>A.universes.includes(g.label)).flatMap(g=>engine.members(g)).map(a=>[a.key,a]));
for(const {key,symbol} of plan){
 const u=raw.rows[key]||{},old=prior.rows?.[key]||{},asset=assets.get(key);
 const daily=u.daily?A.dailyFromOHLC(engine,asset,u.daily):old.daily||null;
 const hourly=(u.hourly?A.hourlyFrom(engine,u.hourly,raw.asOf,key):null)||old.hourly||null;
 rows[key]={symbol,daily,hourly,errors:u.errors||[]};
}
const out={schema:1,source:"NSE EOD and Upstox V3 OHLC",asOf:engine.latest,generatedAt:new Date().toISOString(),state:raw.state,coverage:raw.coverage||{},planned:plan.length,rows};
fs.writeFileSync("data/stock_analysis_report.json.tmp",JSON.stringify(out));fs.renameSync("data/stock_analysis_report.json.tmp","data/stock_analysis_report.json");
console.log("STOCK ANALYSIS",out.state,"ranked union",plan.length,"aligned daily",Object.values(rows).filter(x=>x.daily?.aligned&&x.daily.asOf===engine.latest).length,"hourly",Object.values(rows).filter(x=>x.hourly?.asOf?.slice(0,10)>=engine.latest).length);
