"use strict";
const fs=require("fs"),E=require("./stockstory_engine"),B=require("./breakout_engine");
function read(p,f){try{return JSON.parse(fs.readFileSync(p,"utf8"))}catch(e){if(e.code==="ENOENT")return f;throw e}}
const engine=E.createEngine(read("data/constituents.json",{}),read("data/price_history.json",{})),config=read("breakout_config.json",{}),plan=B.plan(engine,config);
if(process.argv.includes("--plan")){
 const i=process.argv.indexOf("--plan"),old=read("data/breakout_report.json",{rows:{}}),alert=read("alert_config.json",{});
 const group=engine.official.find(g=>g.label===(alert.universe==="Nifty 200"?"Nifty 200":"Nifty 500")),assets=group?engine.members(group):[];
 function* hourlyFrames(){
  if(old.format==="sharded"){
   for(const shard of old.shards||[]){if(shard.frame!=="hourly")continue;if(!/^data\/breakout_shards\/hourly-\d{3}\.json$/.test(shard.path))throw Error("Invalid hourly breakout shard path");const data=read(shard.path,null);if(!data)continue;yield* Object.entries(data.rows||{})}
  }else for(const [key,r] of Object.entries(old.rows||{}))if(r.frames?.hourly)yield [key,r.frames.hourly];
 }
 const pending=(Array.isArray(alert.strategies)&&!alert.strategies.includes(4))?new Set():B.pendingRetestKeys(hourlyFrames(),engine,assets,{width:alert.breakout_pivot,buffer:alert.breakout_buffer,mode:alert.breakout_mode,volume:alert.breakout_min_volume,periods:alert.breakout_periods,frames:alert.breakout_frames});
 const output=JSON.stringify({asOf:engine.latest,stocks:plan.map(({rankDays,...x})=>({...x,retestPending:pending.has(x.key)}))});fs.writeFileSync(process.argv[i+1]||1,output);process.exit(0)
}
const input=read(process.argv[2],{}),old=read("data/breakout_report.json",{rows:{}}),rows={...old.rows};
const asOf=input.asOf||new Date().toISOString(),pos=new Map(engine.dates.map((d,i)=>[d,i]));
for(const r of Object.values(rows))r.current=false;
// Restore previously published derived history if the private candle cache is lost.
for(const shard of old.shards||[]){
 if(!/^data\/breakout_shards\/(hourly|daily|weekly|monthly)-\d{3}\.json$/.test(shard.path))throw Error("Invalid breakout shard path");
 const data=read(shard.path,null);if(!data)throw Error("Missing prior breakout shard");
 for(const [key,frame] of Object.entries(data.rows))if(rows[key])rows[key].frames[shard.frame]=frame;
}
for(const item of plan){
 const r=input.rows?.[item.key],previous=rows[item.key]||{},frames={...(previous.frames||{})},rankDays=new Set(item.rankDays);
 // Only publish actual signals for at least one watched Top 20 selection at
 // their historical signal date. Pivot state and exit monitoring still use
 // all genuine observed candles, including warm-up and later exit windows.
 const eligible=(time,frame)=>{const d=time.slice(0,10);if(frame!=="hourly")return rankDays.has(d);let prior=engine.latestOnOrBefore(d);if(prior===d)prior=engine.dates[pos.get(d)-1];return rankDays.has(prior)};
 if(r?.daily?.length){
   const daily=B.dailyBars(r.daily,engine,item.key);
   for(const [frame,bars] of [["daily",daily],["weekly",B.aggregate(daily,"weekly",engine,asOf)],["monthly",B.aggregate(daily,"monthly",engine,asOf)]]){
     const f=B.derive(bars,B.START,t=>eligible(t,frame));if(f.mark&&(!frames[frame]?.mark||f.mark.time>=frames[frame].mark.time)&&(!frames[frame]?.first||f.first<=frames[frame].first))frames[frame]=f;
   }
 }
 if(r?.hourly?.length){const f=B.derive(B.hourlyBars(r.hourly,engine,asOf,item.key),B.START,t=>eligible(t,"hourly"));if(f.mark&&(!frames.hourly?.mark||f.mark.time>=frames.hourly.mark.time)&&(!frames.hourly?.first||f.first<=frames.hourly.first))frames.hourly=f}
 rows[item.key]={symbol:item.symbol,company:item.company,frames,firstRank:item.first,lastRank:item.last,current:item.current,dailyVerified:r?.daily_checked||null,errors:r?.errors||[]};
}
const coverage=input.coverage||{},current=plan.filter(x=>x.current),freshness={};
for(const frame of ["daily","weekly","monthly"]){const expected=B.expectedPeriodDate(frame,engine,asOf);const dates=current.map(x=>rows[x.key]?.frames?.[frame]?.mark?.time?.slice(0,10)||null);freshness[frame]={expected,current:expected?dates.filter((d,i)=>d===expected&&(frame!=="daily"||rows[current[i].key]?.dailyVerified===expected)).length:0,total:current.length,latest:dates.filter(Boolean).sort().at(-1)||null,oldest:dates.filter(Boolean).sort()[0]||null};}
const hourDates=current.map(x=>rows[x.key]?.frames?.hourly?.mark?.time).filter(Boolean).sort();freshness.hourly={latest:hourDates.at(-1)||null,oldest:hourDates[0]||null,total:current.length,available:hourDates.length};
coverage.current_daily=freshness.daily.current;
const fresh=Object.values(freshness).slice(0,3).every(f=>!f.expected||f.current===f.total);
const counts=Object.fromEntries(B.FRAMES.map(f=>[f,Object.values(rows).filter(r=>r.frames[f]?.mark).length]));
// Send small watchlist metadata first; split full derived replay data into
// bounded files. A large historic hourly backfill can never make index.html
// or a single report exceed GitHub's file limit.
const dir="data/breakout_shards";fs.mkdirSync(dir,{recursive:true});const shards=[],keep=new Set(),meta={};
for(const [key,r] of Object.entries(rows)){meta[key]={...r,frames:{}};for(const [frame,f] of Object.entries(r.frames)){const {events,entries,variants,...head}=f;meta[key].frames[frame]=head}}
for(const frame of B.FRAMES){
 let batch={},bytes=0,n=0;
 const flush=()=>{if(!Object.keys(batch).length)return;const path=dir+"/"+frame+"-"+String(n++).padStart(3,"0")+".json",text=JSON.stringify({schema:1,frame,rows:batch});if(Buffer.byteLength(text)>85_000_000)throw Error("Single breakout shard exceeds safe size");fs.writeFileSync(path+".tmp",text);fs.renameSync(path+".tmp",path);shards.push({path,frame,keys:Object.keys(batch),bytes:Buffer.byteLength(text)});keep.add(path.split("/").at(-1));batch={};bytes=0};
 for(const key of Object.keys(rows).sort()){const f=rows[key].frames[frame];if(!f)continue;const size=Buffer.byteLength(JSON.stringify(f))+key.length+20;if(bytes+size>12_000_000&&bytes)flush();batch[key]=f;bytes+=size}flush();
}
const out={schema:1,format:"sharded",source:"Official NSE daily OHLCV when verified; Upstox hourly and historical OHLCV aligned to NSE",asOf:engine.latest,generatedAt:asOf,state:input.state==="ready"&&!fresh?"partial":input.state||"partial",freshness,coverage,config,planned:plan.length,current:plan.filter(x=>x.current).length,rows:meta,shards};
const text=JSON.stringify(out);fs.writeFileSync("data/breakout_report.json.tmp",text);fs.renameSync("data/breakout_report.json.tmp","data/breakout_report.json");
for(const name of fs.readdirSync(dir))if(/^(hourly|daily|weekly|monthly)-\d{3}\.json$/.test(name)&&!keep.has(name))fs.unlinkSync(dir+"/"+name);
console.log("BREAKOUT REPORT",out.state,"planned",out.planned,"current",out.current,"covered",JSON.stringify(counts),"manifest bytes",Buffer.byteLength(text),"shards",shards.length,"derived bytes",shards.reduce((n,s)=>n+s.bytes,0),"coverage",JSON.stringify(coverage));
