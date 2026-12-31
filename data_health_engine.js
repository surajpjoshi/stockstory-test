/* Data health: pure, read-only diagnostics. No provider requests or credentials. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.StockStoryHealth=api})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const HOUR_SLOTS=["10:20","11:20","12:20","13:20","14:20","15:20","15:35"],HOUR_END=["10:15","11:15","12:15","13:15","14:15","15:15","15:30"],DAILY_SLOTS=["16:45","17:15","18:00","19:00","20:00","21:00"];
const STAGES={constituents:"NSE constituents",constituents_retry:"Constituent retry",prices:"NSE prices & volume",hourly:"Hourly candle collection",strategy:"RSI strategy report",momentum:"Monthly momentum",analysis:"Stock analysis",breakout:"Swing breakout"};
const validDate=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z")),stamp=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))?Date.parse(v):NaN,date=v=>typeof v==="string"?v.slice(0,10):null;
const latest=xs=>xs.filter(v=>typeof v==="string"&&Number.isFinite(Date.parse(v))).sort((a,b)=>Date.parse(a)-Date.parse(b)).at(-1)||null;
const finite=x=>typeof x==="number"&&Number.isFinite(x),positive=x=>finite(x)&&x>0,n=x=>Number.isSafeInteger(x)&&x>=0?x:null;
const shift=(d,i)=>new Date(Date.parse(d+"T00:00:00Z")+i*86400000).toISOString().slice(0,10);
const weekday=d=>![0,6].includes(new Date(d+"T00:00:00Z").getUTCDay()),at=(d,t)=>d+"T"+t+":00+05:30";
function schedule(now=new Date()){
 const local=new Date(+now+19800000).toISOString(),today=local.slice(0,10),time=local.slice(11,16);
 const completed=(slots,labels)=>{for(let i=0;i<8;i++){const d=shift(today,-i);if(!weekday(d))continue;for(let j=slots.length-1;j>=0;j--)if(i||slots[j]<=time)return at(d,labels[j])}return null};
 const next=slots=>{for(let i=0;i<8;i++){const d=shift(today,i);if(!weekday(d))continue;for(const t of slots)if(i||t>time)return at(d,t)}return null};
 return {today,time,hourlyTarget:completed(HOUR_SLOTS,HOUR_END),dailyTarget:date(completed([DAILY_SLOTS[0]],["15:30"])),nextHourly:next(HOUR_SLOTS),nextDaily:next(DAILY_SLOTS),hourlySlots:HOUR_SLOTS,dailySlots:DAILY_SLOTS};
}
const asDay=(v,target)=>validDate(date(v))&&validDate(target)&&date(v)>=target;
const asTime=(v,target)=>finite(stamp(v))&&finite(stamp(target))&&stamp(v)>=stamp(target);
const coverageText=(a,b)=>n(a)!==null&&n(b)!==null?a+"/"+b:"Unknown";
function stageHistory(status={}){
 const result={};
 const consider=(stage,rec)=>{
  if(!STAGES[stage]||!rec||!["success","failure","cancelled","timed_out"].includes(rec.outcome)||!finite(stamp(rec.at)))return;
  const item=result[stage]??={};
  if(!item.attempt||stamp(rec.at)>=stamp(item.attempt.at))item.attempt=rec;
  if(rec.outcome==="success"&&(!item.success||stamp(rec.at)>=stamp(item.success.at)))item.success=rec;
 };
 for(const [stage,info] of Object.entries(status.stage_history||{})){consider(stage,info.success);consider(stage,info.attempt)}
 for(const e of [...Object.values(status.slots||{}),status.last].filter(Boolean))for(const [stage,outcome] of Object.entries(e.stages||{}))consider(stage,{outcome,at:e.generated_at,slot:e.slot,mode:e.mode,run_id:e.run_id,event:e.event});
 return Object.entries(STAGES).map(([key,label])=>({key,label,...result[key]}));
}
function summarize({snapshot={},prices={},pullback={},analysis={},momentum={},breakout=null,corporateActions=null,status=null,feed=null,delivery=null,expectedPeriods=null,now=new Date()}={}){
 const s=schedule(now),rows=[],gaps=[],add=(key,name,provider,state,actual,expected,coverage,detail)=>rows.push({key,name,provider,state,actual:actual||null,expected:expected||null,coverage,detail});
 const idx=Array.isArray(snapshot.indices)?snapshot.indices:[],members=new Map();
 for(const i of idx)for(const x of i.stocks||[])if(x.isin)members.set(x.isin,x.symbol);
 const verified=idx.filter(i=>i.status==="verified").length,monthly=idx.filter(i=>i.status==="monthly").length,unavailable=idx.length-verified-monthly;
 const lastBy=field=>[...(prices.dates||[])].reverse().find(d=>prices.coverage?.[d]?.[field]==="ok")||null;
 const stockDay=lastBy("stocks"),indexDay=lastBy("index"),volumeDay=lastBy("volume"),joint=[...(prices.dates||[])].reverse().find(d=>prices.coverage?.[d]?.index==="ok"&&prices.coverage?.[d]?.stocks==="ok")||null;
 const targetDaily=[s.dailyTarget,joint].filter(Boolean).sort().at(-1)||null,expectedAsOf=joint;
 if(corporateActions){
   const f=corporateActions.feed||{},events=corporateActions.rows||[],reviews=events.filter(r=>r.status==="Review"),adjusted=events.filter(r=>r.status==="Adjusted");
   add("corporateActions","Corporate actions","NSE corporate filings / close audit",!f.last_success?"Unavailable":f.state!=="ready"||reviews.length?"Partial":asDay(f.last_success,expectedAsOf)?"Current":"Awaiting",f.last_success,expectedAsOf,adjusted.length+" adjusted · "+reviews.length+" review",f.state?f.state+" · split/bonus price factors only; dividend income excluded":"First official filing refresh pending; raw-price anomalies checked independently");
   for(const r of reviews)gaps.push({source:"Corporate action review",name:r.symbol,symbol:r.symbol,asOf:r.ex_date,reason:r.reason});
 }

 const constituentsDay=date(latest(idx.map(i=>i.last_verified))),constituentsTarget=targetDaily;
 // A fresh snapshot can still contain individual stale or unavailable lists.
 const staleCsv=idx.filter(i=>i.status==="verified"&&(!asDay(i.last_verified,constituentsTarget))).length;
 for(const i of idx.filter(i=>!["verified","monthly"].includes(i.status)))gaps.push({source:"NSE constituents",name:i.name,symbol:"",asOf:i.last_verified||null,reason:"List "+(i.status||"unavailable")});
 add("constituents","Index constituents","NSE Indices",!idx.length?"Unavailable":unavailable||staleCsv?"Partial":asDay(constituentsDay,constituentsTarget)?"Current":"Awaiting",snapshot.generated_at,constituentsTarget,coverageText(verified+monthly,idx.length),verified+" daily CSV · "+monthly+" month-end lists · "+unavailable+" stale/unavailable · "+staleCsv+" CSV verification(s) behind target");
 const indexCount=(day)=>idx.filter(i=>positive(prices.indices?.[i.id]?.closes?.[(prices.dates||[]).indexOf(day)])).length;
 const stockCount=(day)=>[...members.keys()].filter(k=>positive(prices.stocks?.[k]?.closes?.[(prices.dates||[]).indexOf(day)])).length;
 const volumeCount=(day)=>[...members.keys()].filter(k=>finite(prices.volumes?.[k]?.[(prices.volume_dates||[]).indexOf(day)])&&prices.volumes[k][prices.volume_dates.indexOf(day)]>=0).length;
 const sessionState=(day,count,total)=>!day||!total?"Unavailable":!asDay(day,targetDaily)?"Awaiting":count<total?"Partial":"Current";
 const ic=indexCount(indexDay),sc=stockCount(stockDay),vc=volumeCount(volumeDay);
 add("index","Index closing prices","NSE index archive",sessionState(indexDay,ic,idx.length),indexDay,targetDaily,coverageText(ic,idx.length),"Verified daily index session; latest archive coverage, not an intraday quote.");
 add("prices","Stock closing prices","NSE equity bhavcopy",sessionState(stockDay,sc,members.size),stockDay,targetDaily,coverageText(sc,members.size),"Unique official index members; missing stock prices are not filled.");
 add("volume","Daily traded quantity","NSE equity bhavcopy",sessionState(volumeDay,vc,members.size),volumeDay,targetDaily,coverageText(vc,members.size),"Latest session with verified volume archive. Coverage counts actual recorded quantities.");
 for(const [key,symbol] of members){if(stockDay&&!positive(prices.stocks?.[key]?.closes?.[(prices.dates||[]).indexOf(stockDay)]))gaps.push({source:"Stock closing prices",name:symbol,symbol,asOf:stockDay,reason:"No valid close in latest stock archive"});if(volumeDay&&!(finite(prices.volumes?.[key]?.[(prices.volume_dates||[]).indexOf(volumeDay)])&&prices.volumes[key][prices.volume_dates.indexOf(volumeDay)]>=0))gaps.push({source:"Daily traded quantity",name:symbol,symbol,asOf:volumeDay,reason:"No recorded quantity in latest volume archive"})}
 // Use the latest nominal completed candle after its scheduling grace period.
 // On exchange holidays the target remains nominal; don't claim a fault.
 const hrTarget=latest([s.hourlyTarget,joint?at(joint,"15:30"):null]);
 const eligible=(pullback.rows||[]).filter(r=>r.monthlyRSI>70&&r.crossDate),pbFresh=eligible.filter(r=>finite(r.hourlyRSI)&&asTime(r.hourlyAsOf,hrTarget)).length;
 const pbAbove=(pullback.rows||[]).filter(r=>r.monthlyRSI>70).length;
 const providerState=(source,actual,current,total)=>["needs_token","authentication_required"].includes(source)?"Auth required":!actual?"Unavailable":!total?"Unavailable":current<total||source==="partial"?"Partial":"Current";
 const pbState=providerState(pullback.state,pullback.hourly_as_of,pbFresh,eligible.length);
 add("pullbackHourly","RSI pullback hourly candles","Upstox",eligible.length===0&&pullback.state==="ready"?"Not due":pbState,pullback.hourly_as_of,hrTarget,coverageText(pbFresh,eligible.length),pbAbove+" monthly RSI >70 · "+eligible.length+" verified crossover candidates · "+(pullback.errors||[]).length+" reported errors");
 for(const r of eligible.filter(r=>!finite(r.hourlyRSI)||!asTime(r.hourlyAsOf,hrTarget)))gaps.push({source:"RSI pullback hourly",name:r.symbol,symbol:r.symbol,asOf:r.hourlyAsOf,reason:!finite(r.hourlyRSI)?"Hourly RSI unavailable/warm-up":"Candle behind nominal target"});
 const bf=pullback.backfill_2026;
 add("backfill","2026 RSI historical ranges","Upstox",!bf||n(bf.remaining_chunks)===null?"Unavailable":bf.remaining_chunks>0?"Partial":"Current",bf?.through,"2026-12-31",bf?coverageText(bf.completed_chunks,bf.planned_chunks):"Unknown",bf?bf.remaining_chunks+" pending ranges across "+bf.candidate_count+" candidates; checked ranges may contain missing candles.":"No backfill progress report published.");
 const sa=Object.values(analysis.rows||{}),saTotal=n(analysis.planned)??sa.length,saFresh=sa.filter(r=>finite(r.hourly?.rsi)&&asTime(r.hourly?.asOf,hrTarget)).length,saDaily=sa.filter(r=>r.daily?.aligned&&asDay(r.daily?.asOf,expectedAsOf)).length;
 const saHourLatest=latest(sa.map(r=>r.hourly?.asOf)),saDayLatest=latest(sa.map(r=>r.daily?.aligned?r.daily?.asOf:null));
 add("analysisHourly","Stock analysis hourly RSI","Upstox",providerState(analysis.state,saHourLatest,saFresh,saTotal),saHourLatest,hrTarget,coverageText(saFresh,saTotal),"Unique ranked leader union (not all NSE stocks). "+sa.filter(r=>(r.errors||[]).length).length+" instruments with reported errors.");
 add("analysisDaily","Stock analysis daily OHLC","NSE / Upstox",providerState(analysis.state,saDayLatest,saDaily,saTotal),saDayLatest,expectedAsOf,coverageText(saDaily,saTotal),"OHLC must be aligned to latest verified NSE close.");
 for(const r of sa.filter(r=>!r.daily?.aligned||!asDay(r.daily?.asOf,expectedAsOf)))gaps.push({source:"Stock analysis daily OHLC",name:r.symbol,symbol:r.symbol,asOf:r.daily?.asOf,reason:!r.daily?.aligned?"Daily OHLC not aligned to verified NSE close":"Daily candle behind verified NSE close"});
 for(const r of sa.filter(r=>!finite(r.hourly?.rsi)||!asTime(r.hourly?.asOf,hrTarget)))gaps.push({source:"Stock analysis hourly",name:r.symbol,symbol:r.symbol,asOf:r.hourly?.asOf,reason:!finite(r.hourly?.rsi)?"Hourly RSI unavailable/warm-up":"Candle behind nominal target"});
 const fresh=breakout?.freshness||status?.last?.breakout_freshness||{},boState=breakout?.state||status?.last?.breakout_state,boCov=breakout?.coverage||status?.last?.breakout_coverage||{};
 const currentBO=Object.values(breakout?.rows||{}).filter(r=>r.current===true),boHr=fresh.hourly||{},boHrTotal=n(boHr.total)??n(boCov.current_count),boHrCurrent=breakout?.rows?currentBO.filter(r=>asTime(r.frames?.hourly?.mark?.time,hrTarget)).length:null;
 add("breakoutHourly","Swing breakout hourly","Upstox",["needs_token","authentication_required"].includes(boState)?"Auth required":boHrCurrent===null?"Unavailable":providerState(boState,boHr.latest,boHrCurrent,boHrTotal),boHr.latest,hrTarget,coverageText(boHrCurrent,boHrTotal),"Current leader union; "+(n(boHr.available)??"unknown")+" have any hourly candle. Historical ranges: "+(n(boCov.pending_hourly_ranges)??"unknown")+" pending.");
 for(const r of currentBO.filter(r=>!asTime(r.frames?.hourly?.mark?.time,hrTarget)))gaps.push({source:"Swing breakout hourly",name:r.symbol,symbol:r.symbol,asOf:r.frames?.hourly?.mark?.time,reason:"Hourly candle missing or behind nominal target"});
 for(const frame of ["daily","weekly","monthly"]){
  const f=fresh[frame]||{},closed=frame!=="daily",actual=f.latest,expected=closed?(expectedPeriods?expectedPeriods[frame]:f.expected):expectedAsOf;
  const aligned=!!expected&&f.expected===expected&&f.current===f.total&&n(f.total)>0;
  // Weekly/monthly expected values come from the completed-period engine, not a calendar guess.
  const state=!expected||!actual?"Unavailable":aligned?"Current":"Partial";
  add("breakout"+frame[0].toUpperCase()+frame.slice(1),"Swing breakout "+frame,closed?"Completed NSE periods":"NSE / Upstox",state,actual,expected,coverageText(f.expected===expected?f.current:null,f.total),closed?"Last completed period only. The current unfinished "+(frame==="weekly"?"week":"month")+" is excluded.":"Verified day; "+(n(boCov.nse_current_daily)??"unknown")+" recent official NSE OHLCV candles.");
  if(expected)for(const r of currentBO.filter(r=>date(r.frames?.[frame]?.mark?.time)!==expected||(frame==="daily"&&r.dailyVerified!==expected)))gaps.push({source:"Swing breakout "+frame,name:r.symbol,symbol:r.symbol,asOf:r.frames?.[frame]?.mark?.time,reason:"Expected verified "+frame+" candle missing"});
 }
 const crossState=feed?.sources?.["1"];
 add("monthlyRSI","Monthly RSI crossover watchlist","Derived from NSE closes",!stockDay?"Unavailable":!asDay(stockDay,targetDaily)?"Awaiting":sc<members.size?"Partial":"Current",stockDay,targetDaily,coverageText(sc,members.size),"Calculated from available stock closing history; RSI needs sufficient history. Server crossover alert source: "+(crossState||"unknown")+".");
 add("momentum","Monthly momentum report","NSE archive",!momentum.as_of?"Unavailable":!asDay(momentum.as_of,expectedAsOf)||momentum.archive_pending>0?"Partial":"Current",momentum.as_of,expectedAsOf,n(momentum.archive_pending)!==null?momentum.archive_pending+" pending":"Unknown","Archive sessions: "+(n(momentum.stock_sessions)??"unknown")+" stock · "+(n(momentum.market_sessions)??"unknown")+" index. Generated report is not an executed trade.");
 add("pullback","RSI strategy report","Derived signals / paper replay",["authentication_required","needs_token"].includes(pullback.state)?"Auth required":!pullback.generated_at?"Unavailable":pullback.state!=="ready"||!asDay(pullback.monthly_as_of,expectedAsOf)||pbFresh<eligible.length?"Partial":"Current",pullback.generated_at,expectedAsOf,n(bf?.remaining_chunks)!==null?bf.remaining_chunks+" history ranges pending":"Unknown","Monthly gate as of "+(pullback.monthly_as_of||"unknown")+"; latest hourly "+(pullback.hourly_as_of||"unavailable")+".");
 add("alerts","Strategy alert feed","Derived alerts",!feed?.generatedAt?"Unavailable":Object.values(feed.sources||{}).some(x=>["partial","unavailable","needs_token","authentication_required"].includes(x))||!asDay(feed.marketAsOf,expectedAsOf)?"Partial":"Current",feed?.generatedAt,expectedAsOf,Array.isArray(feed?.events)?feed.events.length+" retained events":"Unknown","Sources: "+Object.entries(feed?.sources||{}).map(([k,v])=>"S"+k+" "+v).join(" · ")+". No new alerts is not a delivery failure.");
 const channels=["telegram","email"].map(key=>({key,...(delivery?.channels?.[key]||{})}));
 const issues=rows.filter(r=>["Partial","Awaiting","Auth required","Unavailable"].includes(r.state)).length;
 const entries=[...Object.values(status?.slots||{}),status?.last].filter(Boolean);
 const slotRecords=[...new Map(entries.filter(r=>r.slot).map(r=>[(r.mode||"")+"|"+r.slot,r])).values()].sort((a,b)=>stamp(b.generated_at)-stamp(a.generated_at)).slice(0,20);
 const hourlySlot=slotRecords.find(r=>r.mode==="hourly"),dailySlot=slotRecords.find(r=>r.mode==="daily");
 return {schedule:s,rows,gaps,issues,joint,targetDaily,hrTarget,stages:stageHistory(status||{}),slots:slotRecords,channels,hourlySlot,dailySlot,last:status?.last||null,eodReady:entries.some(r=>r.eod_ready===true&&r.nse_as_of===s.today),priceGenerated:prices.generated_at,deliveryUpdated:delivery?.updatedAt||null,nseIndexCount:idx.length};
}
return {schedule,summarize,stageHistory,STAGES,asTime,asDay};
});
