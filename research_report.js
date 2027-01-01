/* Periodic, read-only market/recorded-entry summary; no data fetching. */
"use strict";
const fs=require("fs"),E=require("./stockstory_engine"),S=require("./signal_analytics");
function build(engine,feed,now=new Date()){
 const end=engine.latest;
 if(!E.dateOK(end))return {schema:1,generatedAt:now.toISOString(),asOf:null,archiveSince:null,rows:[]};
 const archive=feed?.signalAnalytics?.schema===1&&Array.isArray(feed.signalAnalytics.events)?feed.signalAnalytics:null;
 const events=(archive?.events||[]).filter(S.eligible);
 const weekStart=E.shiftDays(end,-((new Date(end+"T00:00:00Z").getUTCDay()+6)%7)),monthStart=end.slice(0,7)+"-01";
 const priorWeek=E.shiftDays(weekStart,-7),priorMonth=E.shiftMonths(monthStart,-1);
 const periods=[["Daily",end,end],["Week to date",weekStart,end],["Month to date",monthStart,end],["Previous completed week",priorWeek,E.shiftDays(weekStart,-1)],["Previous completed month",priorMonth,E.shiftDays(monthStart,-1)]];
 const rows=periods.map(([label,from,to])=>{
  const base=engine.latestOnOrBefore(E.shiftDays(from,-1)),actual=engine.latestOnOrBefore(to),valid=base&&actual&&actual>=from&&engine.covered(base,to)&&engine.coverage[base]?.index==="ok"&&engine.coverage[actual]?.index==="ok";
  const r=valid?engine.range("Custom",null,base,actual):null;
  const benchmark=g=>r&&!r.error&&!r.indexGap?engine.groupResult(g,r)?.change??null:null;
  const matched=events.filter(e=>e.time.slice(0,10)>=from&&e.time.slice(0,10)<=to),counts={};
  for(const e of matched)counts[e.strategy]=(counts[e.strategy]||0)+1;
  const first=archive?.startedAt?.slice(0,10),coverage=(valid?"Verified index window":"Incomplete index window")+"; "+(!archive?"archive unavailable":first&&first<from?"recorded archive spans period (not all signals guaranteed)":"recorded archive starts within/after period");
  return {label,from,to,actual:actual>=from?actual:null,nifty50:benchmark(engine.benchmark50),nifty500:benchmark(engine.benchmark500),entries:archive?matched.length:null,counts,coverage};
 });
 const watchlist=[];
 for(const universe of [engine.official.find(g=>g.label==="Nifty 200"),engine.benchmark500].filter(Boolean)){
  const r=engine.range("3M",end),verified=!r.error&&!r.indexGap&&S.corporateCoverage(engine.actions.feed)(r.base,r.end);
  if(!verified)continue;
  const ranking=engine.stockRanking(universe,r);
  for(const [i,a] of ranking.priced.sort((a,b)=>b.change-a.change||a.label.localeCompare(b.label)).slice(0,20).entries())watchlist.push({universe:universe.label,rank:i+1,symbol:a.label,company:a.company,return:a.change,base:r.base,asOf:r.end});
 }
 return {schema:1,generatedAt:now.toISOString(),asOf:end,archiveSince:archive?.startedAt||null,rows,watchlist};
}
function main(){
 const read=(p,f)=>fs.existsSync(p)?JSON.parse(fs.readFileSync(p,"utf8")):f;
 const engine=E.createEngine(read("data/constituents.json",{}),read("data/price_history.json",{})),report=build(engine,read("data/alert_feed.json",null));
 const p="data/research_report.json";fs.writeFileSync(p+".tmp",JSON.stringify(report));fs.renameSync(p+".tmp",p);
 console.log("Research reports",report.asOf,report.rows.length);
}
if(require.main===module)main();
module.exports={build};
