"use strict";
const assert=require("assert"),B=require("./breakout_engine"),E=require("./stockstory_engine");
const day=i=>E.shiftDays("2026-01-01",i),stamp=(i,t="15:30")=>day(i)+"T"+t+":00+05:30";
const bar=(i,h,c,lo=c-1,v=100)=>({day:day(i),time:stamp(i),openTime:stamp(i,"09:15"),open:c,high:h,low:lo,close:c,volume:v,segment:1,cont:i>0});
// 20 warm-up bars; major high then lower high; BO above 105 + buffer, retest, failure and next verified open.
const bars=Array.from({length:22},(_,i)=>bar(i,102,100));
bars.push(bar(22,120,115),bar(23,112,108),bar(24,108,104),bar(25,110,107),bar(26,106,103),bar(27,105,102),bar(28,112,111,110,300),bar(29,114,113,109.9),bar(30,109,108,106),bar(31,100,99));
const f=B.derive(bars),events=f.variants[B.variant(1,0)].map(i=>f.events[i]),e=events.find(x=>x.pivot===stamp(25)&&x.time===stamp(28));
assert(e);assert.equal(e.level,110);assert(e.lower.includes(1));assert.equal(e.volume,300);assert.equal(e.avg,100);assert.equal(e.retest,stamp(29));assert.equal(e.fail[0],stamp(30));assert.equal(e.fail[1],stamp(31,"09:15"));assert.deepEqual(f.entries[e.entry].open,[stamp(29,"09:15"),113]);assert.equal(B.visibleState(e,day(29)),"Retested");assert.equal(B.visibleState(e,day(30)),"Failed");
assert(f.variants[B.variant(1,.5)].some(i=>f.events[i].time===stamp(28)));assert(!f.variants[B.variant(1,1)].some(i=>f.events[i].time===stamp(28)),"strict close above buffered high");
assert(!B.derive(bars.slice(0,26)).variants["1|0"].some(i=>f.events[i]?.pivot===stamp(25)),"unconfirmed pivot cannot generate event");
const gap=bars.map(x=>({...x}));for(let i=28;i<gap.length;i++)gap[i].segment=2;gap[28].cont=false;assert(!B.derive(gap).events.some(x=>x.time===stamp(28)),"no signal after missing bars");
const later=B.derive(bars,day(29));assert(!later.variants["1|0"].some(i=>later.events[i].pivot===stamp(25)&&later.events[i].time>stamp(28)),"prior breakout consumes the swing before backtest start");
const dates=Array.from({length:60},(_,i)=>day(i)),coverage=Object.fromEntries(dates.map(d=>[d,{index:"ok",stocks:"ok"}]));
const history={dates,coverage,stocks:{A:{symbol:"A",closes:dates.map((_,i)=>100+i)}}};
const engine=E.createEngine({indices:[]},history);
const r={range:{},rows:[{key:"A",rank:1,change:10}]};
const fake={...engine,range:(p,anchor,from,to)=>({baseIndex:0,endIndex:dates.indexOf(p==="Custom"?to:anchor),base:dates[0],end:anchor}),rankRows:engine.rankRows};
const assets=[{key:"A",label:"A",record:history.stocks.A}];
assert.equal(B.ranker(fake,assets,"3M")(stamp(28),"hourly").get("A").rankDate,day(27));assert.equal(B.ranker(fake,assets,"3M")(stamp(28),"daily").get("A").rankDate,day(28));
const report={rows:{A:{symbol:"A",company:"A Ltd",frames:{daily:f}}}};
const opts={period:"3M",frame:"daily",width:1,buffer:0,mode:"lower",volume:2,from:day(0),to:day(31),capital:100000,slots:1,stop:5,target:10,failExit:true,fee:0};
const signals=B.signalRows(report,fake,assets,opts);assert(signals.some(x=>x.time===stamp(28)&&x.ratio===3));assert(!B.signalRows(report,fake,assets,{...opts,volume:4}).length);
const p=B.simulate(signals,fake,opts,"daily");assert(p.trades.length>=1);const t=p.trades.find(x=>x.signal===stamp(28));assert(t&&t.qty<=Math.floor(100000/113));assert.equal(t.exitTime,stamp(31,"09:15"));assert(t.net<0);assert(p.cash>=0);
const earlier=B.simulate(signals.filter(x=>x.time<=stamp(28)),fake,{...opts,to:day(28)},"daily");assert.equal(earlier.trades.length,0);assert.equal(earlier.open.length,0);assert.equal(earlier.noFill,1);
const hraw=[["2026-01-02T09:15:00+05:30",100,105,99,103,500],["2026-01-02T10:15:00+05:30",103,107,102,105,600]];
assert.equal(B.hourlyBars(hraw,fake,"2026-01-02T10:20:00+05:30").length,1);
const draw=[["2026-01-02T00:00:00+05:30",101,108,99,101,123],["2026-01-03T00:00:00+05:30",101,108,99,999,123]];assert.equal(B.dailyBars(draw,fake,"A").length,1);
console.log("Swing Breakout passed: confirmed pivots, lower highs, strict buffer, breakout candle volume, retest, failure, gaps, prior signal consumption, historical rank alignment, next-open portfolio, no lookahead, completed hourly OHLCV and NSE alignment.");
const wd=["2026-01-05","2026-01-06","2026-01-07","2026-01-08","2026-01-09","2026-01-12","2026-01-13"];
const wc=Object.fromEntries(wd.map(d=>[d,{index:"ok",stocks:"ok"}]));wc["2026-01-10"]={index:"missing"};wc["2026-01-11"]={index:"missing"};
const we={dates:wd,earliest:wd[0],latest:wd.at(-1),coverage:wc,covered:(a,b)=>{for(let d=a;d<=b;d=E.shiftDays(d,1))if(!wc[d])return false;return true}};
const wb=wd.map((d,i)=>({day:d,time:d+"T15:30:00+05:30",openTime:d+"T09:15:00+05:30",open:100+i,high:110+i,low:90+i,close:105+i,volume:100,segment:1,cont:i>0}));
const weekly=B.aggregate(wb,"weekly",we,"2026-01-13T16:00:00+05:30");
assert.equal(weekly.length,1);assert.equal(weekly[0].volume,500);assert.equal(weekly[0].high,114);assert.equal(weekly[0].low,90);assert.equal(weekly[0].close,109);assert.equal(weekly[0].nextOpen[0],"2026-01-12T09:15:00+05:30");
console.log("Weekly aggregation, rejection of unfinished week, summed BO volume and next period verified opening passed.");

// A same-day 404 cannot confirm a month end; only a verified closing candle can.
const dec=["2026-12-28","2026-12-29","2026-12-30"],dc=Object.fromEntries(dec.map(d=>[d,{index:"ok",stocks:"ok"}]));dc["2026-12-31"]={index:"missing"};
const de={dates:dec,earliest:"2026-12-28",latest:dec.at(-1),coverage:dc,covered:()=>true};
const db=dec.map((d,i)=>({day:d,time:d+"T15:30:00+05:30",openTime:d+"T09:15:00+05:30",open:100,high:110,low:90,close:105,volume:100,segment:1,cont:i>0}));
assert.equal(B.expectedPeriodDate("monthly",de,"2026-12-31T17:00:00+05:30"),null);assert.equal(B.aggregate(db,"monthly",de,"2026-12-31T17:00:00+05:30").length,0);
// Verified end of December is recognized; Thursday does not close the week.
dec.push("2026-12-31");de.latest=dec.at(-1);dc[de.latest]={index:"ok",stocks:"ok"};assert.equal(B.expectedPeriodDate("monthly",de,"2026-12-31T20:00:00+05:30"),"2026-12-31");assert.equal(B.expectedPeriodDate("weekly",de,"2026-12-31T20:00:00+05:30"),null);
console.log("Missing month-end archive remains unconfirmed until the final NSE session is verified.");

// The retest uses the actual subsequent completed candle and cannot jump a gap.
assert.deepEqual(e.retestBar,{time:stamp(29),low:109.9,close:113,volume:100,avg:110});
const broken=bars.slice(0,30).map((b,i)=>i===29?{...b,cont:false,segment:2}:b);
const brokenEvent=B.derive(broken).events.find(x=>x.pivot===stamp(25)&&x.time===stamp(28));
assert(brokenEvent);assert.equal(brokenEvent.retest,null);assert.equal(brokenEvent.retestBar,null);
const failedFirst=B.derive([...bars.slice(0,29),bar(29,112,109,108),bar(30,114,113,109.9)]).events.find(x=>x.pivot===stamp(25)&&x.time===stamp(28));
assert(failedFirst.fail);assert.equal(failedFirst.retest,null);
const pending=B.derive(bars.slice(0,29)),pendingOptions={width:1,buffer:0,mode:"lower",periods:["3M"]};
assert(B.pendingRetestKeys([["A",pending]],fake,assets,pendingOptions).has("A"));
assert(!B.pendingRetestKeys([["A",f]],fake,assets,pendingOptions).has("A"));
assert(!B.pendingRetestKeys([["A",B.derive(broken)]],fake,assets,pendingOptions).has("A"));
assert(!B.pendingRetestKeys([["A",pending]],fake,assets,{...pendingOptions,frames:["daily"]}).has("A"));
console.log("Retest evidence: first completed retest, actual OHLC/volume, failed/gap suppression and monitoring by original rank.");
const driftAssets=[{...assets[0],record:{...assets[0].record,closes:assets[0].record.closes.map((v,i)=>i===dates.length-1?90:v)}}];
assert.equal(B.leaders(fake,driftAssets,"3M",dates.at(-1)).rows.length,0);
assert(B.pendingRetestKeys([["A",pending]],fake,driftAssets,pendingOptions).has("A"));
