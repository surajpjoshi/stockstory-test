"use strict";
const fs=require("fs"),path=require("path"),E=require("./stockstory_engine.js"),P=require("./pullback_engine.js");
const root=__dirname,read=(name,fallback)=>{try{return JSON.parse(fs.readFileSync(path.join(root,name),"utf8"))}catch(e){if(e.code==="ENOENT")return fallback;throw e}};
const engine=E.createEngine(read("data/constituents.json",{}),read("data/price_history.json",{}));
const cache=read(".pullback-cache/hourly.json",{stocks:{},source:"Upstox V3 (NSE equity)",updated_at:null});
const assets=[...new Map([...engine.uniqueMembers(engine.official),...Object.keys(cache.stocks).map(k=>{const rec=engine.history.stocks?.[k];return rec?engine.stockAsset({symbol:rec.symbol,isin:k,company:rec.company}):null}).filter(Boolean)].filter(a=>/^IN[A-Z0-9]{10}$/.test(a.key)).map(a=>[a.key,a])).values()];
if(process.argv.includes("--plan-2026")){
 process.stdout.write(JSON.stringify(P.plan2026(engine,assets,true)));process.exit(0);
}
if(process.argv.includes("--list")){
 const current=engine.monthlyRSIStrategy(assets,engine.latest),prior=read("data/pullback_report.json",{rows:[]});
 const open=new Set((prior.rows||[]).filter(r=>r.position||r.status==="BUY SIGNAL"||r.scenario?.candidates?.some(c=>c.entry)).map(r=>r.key));
 // Historical-only cached instruments no longer inflate the hourly live sweep.
 const ids=current.rows.filter(a=>(a.monthlyRSI>70&&a.crossDate)||open.has(a.key)).map(a=>a.key);
 process.stdout.write(JSON.stringify(ids));process.exit(0);
}
const status=process.argv[2]||"manual",asOf=cache.updated_at||new Date().toISOString();
const scanned=P.scan(engine,assets,cache.stocks,asOf,"2026-01-01");
const {rows}=scanned,withCandles=rows.filter(a=>a.candleCount);
const report={schema:1,scenario_version:3,exit_settings:P.DEFAULTS,source:cache.source,generated_at:new Date().toISOString(),hourly_as_of:withCandles.map(a=>a.hourlyAsOf).filter(Boolean).sort().at(-1)||null,monthly_as_of:engine.latest,state:status,total:scanned.total,qualified:scanned.qualified,covered:withCandles.length,backfill_2026:cache.backfill_2026||null,first_hour:withCandles.map(a=>a.firstCandle).filter(Boolean).sort()[0]||null,rows,errors:cache.errors||[],notes:["Monthly gate uses the last verified NSE daily close; the current monthly candle is provisional until month-end. A same-day crossover is only eligible from the next session.","Hourly signals require contiguous completed regular-session candles; the last 15-minute bar completes at 15:30 IST. Missing bars reset RSI/setup. No fill is assumed across a missing candle.","Paper entries use the next contiguous candle open. The first completed-hour stop-loss, profit-target or hourly RSI exit triggers a simulated exit at the next verified contiguous candle open. Combined mode retains monthly RSI at or below 70 as a fallback. Percentage-only mode ignores both hourly and monthly RSI for exits; entry filters are unchanged. Trailing mode uses the highest observed completed hourly close since entry, never lowers the stop, and disables fixed targets. Activation by profit percentage or hourly RSI and optional RSI exits are configurable. Derived threshold events preserve first stop crossings; the raw hourly archive stays in the Actions cache. Gaps may hide a peak or breach. Historical windows extend to the available 2026 end for previous qualifying instruments. A missing next candle delays a triggered exit until a verified contiguous opening; actual fill returns may differ from thresholds. The signal ledger models one share; a separate cash-constrained paper portfolio uses user-selected capital, whole shares, vacancy sizing and estimated transaction costs. No dividends or slippage.","2026 backtest begins 1 January 2026. Earlier candles (December 2025 only) are RSI warm-up and cannot create trades. Historical coverage is limited to retrieved candles and current constituent membership; raw prices can be affected by corporate actions."]};
const dest=path.join(root,"data/pullback_report.json"),tmp=dest+".tmp";fs.writeFileSync(tmp,JSON.stringify(report));fs.renameSync(tmp,dest);
console.log("PULLBACK REPORT",status,"monthly",report.monthly_as_of,"hourly",report.hourly_as_of,"eligible",rows.filter(x=>x.monthlyRSI>70).length,"with candles",report.covered);
