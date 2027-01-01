/* Public, read-only event feed. Uses the same strategy engines as Stock Story. */
"use strict";
const fs=require("fs"),crypto=require("crypto"),E=require("./stockstory_engine"),P=require("./pullback_engine"),B=require("./breakout_engine"),SA=require("./signal_analytics");
const read=(path,def=null)=>fs.existsSync(path)?JSON.parse(fs.readFileSync(path,"utf8")):def;
const day=t=>String(t||"").slice(0,10),stamp=d=>d+"T15:30:00+05:30",ist=d=>new Date(+d+19800000).toISOString().slice(0,10);
const number=(x,d,min,max)=>typeof x==="number"&&Number.isFinite(x)&&x>=min&&x<=max?x:d;
const ALERT_TYPES=["MONTHLY RSI CROSS", "BUY SIGNAL", "PAPER BUY", "PAPER SELL", "BREAKOUT", "HIGH VOLUME BREAKOUT", "RETEST", "MULTI-TIMEFRAME BREAKOUT", "FAILED BREAKOUT"];
const DEFAULT_ALERT_TYPES=ALERT_TYPES.filter(t=>t!=="FAILED BREAKOUT");
function config(raw){
 const list=(x,allowed,def)=>Array.isArray(x)?[...new Set(x.filter(v=>allowed.includes(v)))]:def;
 const opt=(x,allowed,d)=>allowed.includes(x)?x:d;
 return {
 telegram:raw.telegram!==false,email:raw.email!==false,periodic_email:raw.periodic_email===true,notification_frames:list(raw.notification_frames,["hourly","daily","weekly","monthly","multiple"],["hourly","daily","weekly","monthly","multiple"]),strategy_notification_types:Object.fromEntries([1,2,3,4].filter(n=>Array.isArray(raw.strategy_notification_types?.[n])).map(n=>[n,list(raw.strategy_notification_types[n],ALERT_TYPES,DEFAULT_ALERT_TYPES)])),telegram_chart_cards:raw.telegram_chart_cards!==false,telegram_photo_limit:Math.floor(number(raw.telegram_photo_limit,10,0,30)),telegram_followup_sessions:Math.floor(number(raw.telegram_followup_sessions,7,0,30)),notification_types:list(raw.notification_types,ALERT_TYPES,DEFAULT_ALERT_TYPES),strategies:list(raw.strategies,[1,2,3,4],[1,2,3,4]),
 universe:opt(raw.universe,["Nifty 200","Nifty 500"],"Nifty 500"),momentum_universes:list(raw.momentum_universes,["Nifty 200","Nifty 500"],["Nifty 200","Nifty 500"]),
 breakout_periods:list(raw.breakout_periods,B.PERIODS,B.PERIODS),breakout_frames:list(raw.breakout_frames,B.FRAMES,B.FRAMES),
 breakout_pivot:opt(raw.breakout_pivot,B.WIDTHS,3),breakout_buffer:opt(raw.breakout_buffer,B.BUFFERS,0),breakout_mode:opt(raw.breakout_mode,["lower","any"],"lower"),
 breakout_min_volume:number(raw.breakout_min_volume,0,0,100),breakout_high_volume:number(raw.breakout_high_volume,2,0,100),breakout_paper_period:opt(raw.breakout_paper_period,B.PERIODS,"3M"),
 paper_capital:number(raw.paper_capital,100000,1000,1e9),paper_slots:Math.floor(number(raw.paper_slots,5,1,100)),paper_fee:number(raw.paper_fee,.15,0,10),paper_stop:number(raw.paper_stop,5,0,99),paper_target:number(raw.paper_target,10,0,10000),
 pullback_exit:opt(raw.pullback_exit,["combined","percentage","trailing"],"combined"),pullback_rsi:number(raw.pullback_rsi,70,1,100),
 trail_activation:opt(raw.trail_activation,["profit","rsi"],"profit"),trail_trigger:number(raw.trail_trigger,5,0,10000),trail_rsi:number(raw.trail_rsi,70,1,100),trail_distance:number(raw.trail_distance,3,.01,99.99),trail_hourly_exit:raw.trail_hourly_exit===true,trail_monthly_exit:raw.trail_monthly_exit===true,
 breakout_failed_exit:raw.breakout_failed_exit!==false,hourly_max_age_minutes:number(raw.hourly_max_age_minutes,180,30,1440),email_after_ist:/^(1[6-9]|2[0-3]):[0-5][0-9]$/.test(raw.email_after_ist||"")?raw.email_after_ist:"16:45"};
}
function loadBreakout(c){
 const r=read("data/breakout_report.json");if(!r)return null;
 if(r.format==="sharded")for(const s of r.shards||[]){
  if(!c.breakout_frames.includes(s.frame))continue;
  if(!/^data\/breakout_shards\/(hourly|daily|weekly|monthly)-\d{3}\.json$/.test(s.path))throw Error("Invalid breakout shard");
  const x=read(s.path);if(x?.schema!==1||x.frame!==s.frame)throw Error("Missing breakout shard");
  for(const [k,f] of Object.entries(x.rows||{}))if(r.rows[k])r.rows[k].frames[s.frame]=f;
 }
 return r;
}
const money=x=>Number.isFinite(x)?x.toFixed(2):"unavailable";
function build({snapshot,history,momentum,pullback,breakout,previous,cfg,now}){
 const c=config(cfg),engine=E.createEngine(snapshot,history),today=ist(now),cutoff=new Date(+now-7*86400000).toISOString().slice(0,10);
 const group=engine.official.find(g=>g.label===c.universe),assets=group?engine.members(group):[],map=new Map(assets.map(a=>[a.key,a])),events=new Map(),source={},paper={capital:c.paper_capital,slots:c.paper_slots,fee:c.paper_fee};
 const emit=(strategy,kind,a,time,frame,price,details,identity="",extra={})=>{
  if(day(time)!==today||!Number.isFinite(Date.parse(time))||Date.parse(time)>+now+1000)return;
  const key=a.key||a.symbol; if((engine.actions.byKey.get(key)||[]).some(x=>x.ex_date===day(time)))return;const id=crypto.createHash("sha256").update(JSON.stringify([strategy,kind,key,frame,frame==="multiple"?day(time):time,identity])).digest("hex").slice(0,32);
  const old=events.get(id);
  if(old&&extra.ranks){old.ranks=[...new Set([...old.ranks,...extra.ranks])];return;}
  events.set(id,{id,strategy,kind,stockKey:key,symbol:a.symbol||a.label||key,company:a.company||"",time,frame,price:Number.isFinite(price)?price:null,details,...extra});
 };
 const run=(n,fn)=>{if(!c.strategies.includes(n)){source[n]="disabled";return}try{fn()}catch(e){source[n]="unavailable";console.warn("Alert source "+n+" unavailable:",e.name)}};
 run(1,()=>{
  source[1]=engine.latest===today&&engine.coverage[today]?.stocks==="ok"?"ready":"waiting for verified daily close";
  if(source[1]!=="ready")return;
  for(const a of engine.monthlyRSIStrategy(assets,engine.latest,70).rows)if(a.crossDate===today)emit(1,"MONTHLY RSI CROSS",a,stamp(today),"monthly",a.record?.closes?.[engine.dates.indexOf(today)],"Monthly RSI "+money(a.monthlyRSI)+" crossed above 70 (provisional until month end).");
 });
 run(2,()=>{
  source[2]=momentum?.sections?.paper?"available (forward paper only)":"unavailable";
  for(const p of momentum?.sections?.paper||[])if(c.momentum_universes.includes(p.universe))for(const t of p.trades||[])emit(2,"PAPER "+t.action,t,t.date+"T09:15:00+05:30","monthly",t.price,p.universe+" · "+p.variant+" · "+t.qty+" shares · "+(t.reason||"monthly rebalance"),p.universe+"|"+p.variant,{portfolio:p.universe+" "+p.variant,qty:t.qty});
 });
 run(3,()=>{
  source[3]=pullback?.state||"unavailable";
  if(!pullback?.rows)return;
  const rows=P.reportRows(pullback.rows.filter(r=>map.has(r.key)),P.livePeriod(today),engine),p=P.portfolio(rows,{stop:c.paper_stop,target:c.paper_target,rsi:c.pullback_rsi,mode:c.pullback_exit,trailActivation:c.trail_activation,trailTrigger:c.trail_trigger,trailRSI:c.trail_rsi,trailDistance:c.trail_distance,trailHourlyExit:c.trail_hourly_exit,trailMonthlyExit:c.trail_monthly_exit},paper);
  if(!p){source[3]="unavailable (portfolio data incomplete)";return}
  for(const e of p.events){const a=map.get(e.key)||e,t=e.type==="SELL"?p.trades.find(t=>t.key===e.key&&t.exit===e.time):null;
   emit(3,e.type==="ENTRY"?"PAPER BUY":e.type==="SELL"?"PAPER SELL":e.type,a,e.time,"hourly",e.price,t?(t.reason+" · net P&L ₹"+money(t.netPnl)):e.type==="ENTRY"?e.qty+" shares · simulated entry":"Hourly RSI "+money(e.previousRSI)+" → "+money(e.rsi), "",{qty:e.qty??t?.qty??null});
  }
 });
 run(4,()=>{
  source[4]=breakout?.state||"unavailable";if(!breakout?.rows)return;
  const allBySymbol=new Map();
  for(const period of [...new Set([...c.breakout_periods,c.breakout_paper_period])]){
   const o={period,frame:"all",width:c.breakout_pivot,buffer:c.breakout_buffer,mode:c.breakout_mode,volume:c.breakout_min_volume,from:B.START,to:today,capital:paper.capital,slots:paper.slots,fee:paper.fee,stop:c.paper_stop,target:c.paper_target,failExit:c.breakout_failed_exit};
   const rows=B.signalRows(breakout,engine,assets,o).filter(e=>c.breakout_frames.includes(e.frame));
   if(c.breakout_periods.includes(period))for(const e of rows){
    const frame=e.frame,extra={ranks:[period+" #"+e.rank],volumeRatio:e.ratio,level:e.level,highVolume:Number.isFinite(e.ratio)&&e.ratio>=c.breakout_high_volume};
    const detail="Swing high ₹"+money(e.level)+" · breakout candle volume "+money(e.ratio)+"× prior 20";
    emit(4,"BREAKOUT",e,e.time,frame,e.price,detail,"",extra);
    if(day(e.time)===today&&Date.parse(e.time)<=+now){if(!allBySymbol.has(e.key))allBySymbol.set(e.key,new Map());allBySymbol.get(e.key).set(frame,e)}
    if(e.retest&&e.retestBar?.time===e.retest&&Number.isFinite(e.retestBar.close)&&Number.isFinite(e.retestBar.low)&&e.retestBar.close>=e.level&&e.retestBar.low<=e.level*1.005&&Date.parse(e.retest)>Date.parse(e.time)){
     const b=e.retestBar,retRatio=Number.isFinite(b.volume)&&Number.isFinite(b.avg)&&b.avg>0?b.volume/b.avg:null,fmt=t=>t.slice(0,10)+" "+t.slice(11,16)+" IST";
     const retDetail="Confirmed retest of ₹"+money(e.level)+" · breakout "+fmt(e.time)+" @ ₹"+money(e.price)+" · retest "+fmt(b.time)+" low ₹"+money(b.low)+", close ₹"+money(b.close)+" · breakout volume "+money(e.ratio)+"× prior 20 · retest volume "+money(retRatio)+"× prior 20";
     emit(4,"RETEST",e,e.retest,frame,b.close,retDetail,e.time,{...extra,breakoutTime:e.time,breakoutPrice:e.price,retestLow:b.low,retestClose:b.close,retestVolumeRatio:retRatio});
    }
    if(e.fail?.[0])emit(4,"FAILED BREAKOUT",e,e.fail[0],frame,null,detail,e.time,{...extra});
   }
   if(period===c.breakout_paper_period)for(const frame of c.breakout_frames){
    const forward=P.livePeriod(today)==="forward",paperOptions=forward?{...o,from:"2027-01-01"}:o;
    const p=B.simulate(forward?rows.filter(e=>day(e.time)>=paperOptions.from):rows,engine,paperOptions,frame);
    for(const t of [...p.trades,...p.open]){
     emit(4,"PAPER BUY",t,t.entry,frame,t.price,t.qty+" shares · "+period+" paper portfolio","",{qty:t.qty});
     if(t.exitTime)emit(4,"PAPER SELL",t,t.exitTime,frame,t.exitPrice,t.reason+" · net P&L ₹"+money(t.net),"",{qty:t.qty});
    }
   }
  }
  for(const m of allBySymbol.values())if(m.size>=2){
   const items=[...m.values()].sort((a,b)=>a.time.localeCompare(b.time)),last=items.at(-1);
   // One stable same-session confirmation per symbol; use date rather than latest changing candle.
   emit(4,"MULTI-TIMEFRAME BREAKOUT",last,last.time,"multiple",last.price,[...m.keys()].join(", ")+" breakouts on the same session","",{observedAt:last.time});
  }
 });
 const retained=(previous?.events||[]).filter(e=>day(e.time)>=cutoff&&day(e.time)<today);
 const marketReady=engine.latest===today&&engine.coverage[today]?.stocks==="ok"&&engine.coverage[today]?.index==="ok";
 return {schema:1,generatedAt:now.toISOString(),session:today,marketAsOf:engine.latest,marketReady,config:c,sources:source,events:[...events.values(),...retained].sort((a,b)=>(b.observedAt||b.time).localeCompare(a.observedAt||a.time)),signalAnalytics:SA.archive(previous,[...events.values()],now.toISOString(),c)};
}
function main(){const cfg=read("alert_config.json",{}),c=config(cfg);let breakout=null;try{if(c.strategies.includes(4))breakout=loadBreakout(c)}catch(e){console.warn("Breakout alert data unavailable",e.name)}const feed=build({snapshot:read("data/constituents.json"),history:read("data/price_history.json"),momentum:read("data/momentum_report.json"),pullback:read("data/pullback_report.json"),breakout,previous:read("data/alert_feed.json"),cfg,now:new Date()});fs.writeFileSync("data/alert_feed.json.tmp",JSON.stringify(feed));fs.renameSync("data/alert_feed.json.tmp","data/alert_feed.json");console.log("Alert feed:",feed.session,feed.events.length,"events",JSON.stringify(feed.sources));}
if(require.main===module)main();module.exports={build,config,loadBreakout};
