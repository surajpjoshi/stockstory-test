"use strict";
const fs=require("fs"),E=require("./stockstory_engine"),B=require("./breakout_engine");
function read(p,f){try{return JSON.parse(fs.readFileSync(p,"utf8"))}catch(e){if(e.code==="ENOENT")return f;throw e}}
const engine=E.createEngine(read("data/constituents.json",{}),read("data/price_history.json",{})),config=read("breakout_config.json",{}),plan=B.plan(engine,config);
if(process.argv.includes("--plan")){process.stdout.write(JSON.stringify({asOf:engine.latest,stocks:plan}));process.exit(0)}
const input=read(process.argv[2],{}),old=read("data/breakout_report.json",{rows:{}}),rows={...old.rows};
const asOf=input.asOf||new Date().toISOString();
for(const item of plan){
 const r=input.rows?.[item.key],previous=rows[item.key]||{},frames={...(previous.frames||{})};
 if(r?.daily?.length){
   const daily=B.dailyBars(r.daily,engine,item.key);
   for(const [frame,bars] of [["daily",daily],["weekly",B.aggregate(daily,"weekly",engine,asOf)],["monthly",B.aggregate(daily,"monthly",engine,asOf)]]){
     const f=B.derive(bars);if(f.mark&&(!frames[frame]?.mark||f.mark.time>=frames[frame].mark.time)&&(!frames[frame]?.first||f.first<=frames[frame].first))frames[frame]=f;
   }
 }
 if(r?.hourly?.length){const f=B.derive(B.hourlyBars(r.hourly,engine,asOf));if(f.mark&&(!frames.hourly?.mark||f.mark.time>=frames.hourly.mark.time)&&(!frames.hourly?.first||f.first<=frames.hourly.first))frames.hourly=f}
 rows[item.key]={symbol:item.symbol,company:item.company,frames,firstRank:item.first,lastRank:item.last,current:item.current,errors:r?.errors||[]};
}
const out={schema:1,source:"Upstox OHLCV; daily closes aligned to available NSE archive",asOf:engine.latest,generatedAt:asOf,state:input.state||"partial",coverage:input.coverage||{},config,planned:plan.length,current:plan.filter(x=>x.current).length,rows};
const counts=Object.fromEntries(B.FRAMES.map(f=>[f,Object.values(rows).filter(r=>r.frames[f]?.mark).length]));
const text=JSON.stringify(out);if(Buffer.byteLength(text)>90_000_000)throw Error("Breakout derived report exceeds safe GitHub file size; prior report retained");
fs.writeFileSync("data/breakout_report.json.tmp",text);fs.renameSync("data/breakout_report.json.tmp","data/breakout_report.json");
console.log("BREAKOUT REPORT",out.state,"planned",out.planned,"current",out.current,"covered",JSON.stringify(counts),"bytes",Buffer.byteLength(text),"coverage",JSON.stringify(out.coverage));
