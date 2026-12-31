"use strict";
const assert=require("assert"),P=require("./pullback_engine"),E=require("./stockstory_engine");
const dates=["2025-01-01","2025-01-02","2025-01-03","2025-01-06","2025-01-07","2025-01-08","2025-01-09"];
const asset={key:"INE000000001",label:"TEST",company:"Test",record:{}};
const slots=["09:15","10:15","11:15","12:15","13:15","14:15","15:15"];
const bars=[];
for(const date of dates.slice(1))for(const slot of slots){const i=bars.length;const close=i<15?200-i*2:i===15?173:i===16?174:175+i;bars.push([date+"T"+slot+":00+05:30",close-.5,close]);}
function stub(cross="2025-01-01",exit=null){
 const timeline=dates.map(date=>({date,rsi:date<cross||exit&&date>=exit?68:75,crossDate:date<cross||exit&&date>=exit?null:cross}));
 return {latest:dates.at(-1),dates,monthlyRSIStrategy:()=>({rows:[{...asset,monthlyRSI:timeline.at(-1).rsi,crossDate:timeline.at(-1).crossDate,timeline}],total:1,qualified:1}),stockRSI:()=>({value:60}),latestOnOrBefore:d=>dates.filter(x=>x<=d).at(-1),covered:()=>true};
}
const asOf="2025-01-09T16:00:00+05:30",legacy={stop:0,target:0,rsi:0};
let r=P.evaluate(stub(),asset,bars,asOf,"2025-01-01",legacy);
const signals=r.events.filter(x=>x.type==="BUY SIGNAL"),entry=r.events.find(x=>x.type==="ENTRY");
assert.equal(signals.length,1);assert(signals[0].rsi>signals[0].previousRSI&&signals[0].previousRSI<30);assert(signals[0].setupTime<signals[0].time);assert(entry&&entry.time>=signals[0].time);assert.equal(r.position.signal,signals[0].time);
assert.equal(r.status,"PAPER HOLDING");
let exit=P.evaluate(stub("2025-01-01","2025-01-07"),asset,bars,asOf,"2025-01-01",legacy);assert.equal(exit.trades.length,1);assert.equal(exit.trades[0].exit,"2025-01-08T09:15:00+05:30");assert(!exit.position);
let late=P.evaluate(stub("2025-01-06"),asset,bars,asOf,"2025-01-01",legacy);assert.equal(late.events.filter(x=>x.type==="BUY SIGNAL").length,0,"no pre-crossover dip may trigger a buy");
let partial=P.evaluate(stub(),asset,bars,"2025-01-06T11:30:00+05:30");assert(partial.events.every(x=>Date.parse(x.time)<=Date.parse("2025-01-06T11:30:00+05:30")));
let gap=P.evaluate(stub(),asset,bars.filter((x,i)=>i!==16),asOf,"2025-01-01",legacy);assert.equal(gap.events.filter(x=>x.type==="ENTRY").length,0,"missing next candle blocks fill");
assert.equal(P.cleanBars([bars[0],bars[0],["2025-01-02T10:15:00+05:30",1,1]],"2025-01-02T10:20:00+05:30").length,1);
assert.equal(P.cleanBars([["2025-01-02T15:15:00+05:30",1,1]],"2025-01-02T15:29:00+05:30").length,0);
assert.equal(P.cleanBars([["2025-01-02T15:15:00+05:30",1,1]],"2025-01-02T15:30:00+05:30").length,1);
assert.equal(P.evaluate(stub(),asset,[],asOf).status,"NO HOURLY DATA");
console.log("Pullback engine passed: strict below-30 setup, later rising completed candle, next-open fill, monthly exit, no lookahead, missing candles, no hourly data.");

// 2026-only history plan: exclude stocks that qualified solely before 2026,
// keep qualifying carried-in runs, include two sessions for a potential exit.
const yrDays=["2025-11-28","2025-12-01","2025-12-30","2025-12-31","2026-01-01","2026-01-02","2026-01-05","2026-01-06","2026-01-07"];
const rows=[
 {key:"A",label:"A",timeline:yrDays.map((date,i)=>({date,rsi:i===3||i===4?75:65,crossDate:i===3||i===4?"2025-12-31":null}))},
 {key:"B",label:"B",timeline:yrDays.map((date,i)=>({date,rsi:i===1?75:65,crossDate:i===1?date:null}))},
 {key:"C",label:"C",timeline:yrDays.map((date,i)=>({date,rsi:i===5?75:65,crossDate:i===5?date:null}))},
 {key:"D",label:"D",timeline:yrDays.map(date=>({date,rsi:75,crossDate:null}))}
];
const target=P.plan2026({latest:yrDays.at(-1),dates:yrDays,monthlyRSIStrategy:()=>({rows})},[]);
assert.deepEqual(target.map(x=>x.key),["A","C"]);assert.equal(target[0].from,"2025-12-01");
assert.equal(target[0].to,"2026-01-05");assert.equal(target[1].from,"2025-12-03");assert.equal(target[1].to,"2026-01-06");
assert.equal(P.evaluate(stub(),asset,bars,asOf,"2026-01-01").events.length,0);
console.log("2026 planner passed: excludes old-only and unknown crossings; warm-up capped at December 2025; two exit sessions; no pre-start trades.");

// Dynamic thresholds share exactly the same verified entry opportunities.
const prepared=P.prepare(stub(),asset,bars,asOf);
const pt=P.replay(prepared,{stop:0,target:2,rsi:0});
assert.equal(pt.trades[0].reason,"Profit target");
assert(pt.trades[0].trigger<=pt.trades[0].exit);
const rsiExit=P.replay(prepared,{stop:0,target:0,rsi:40});
assert.equal(rsiExit.trades[0].reason,"Hourly RSI exit");
const modified=bars.map((b,i)=>i>=17?[b[0],b[1]*.8,b[2]*.8]:b);
const stopped=P.evaluate(stub(),asset,modified,asOf,"2025-01-01",{stop:5,target:0,rsi:0});
assert.equal(stopped.trades[0].reason,"Stop loss");
assert(stopped.trades[0].return<0);
assert.equal(P.replay(prepared,legacy).trades.length,0);
assert.equal(P.settings({stop:5,target:0,rsi:70}).target,0);
console.log("Flexible stop, target, hourly RSI exits and first-next-open fills passed.");

// Pure percentage exits must ignore both monthly and hourly RSI. Continuing
// after the monthly gate has failed must still permit a later profit target.
const afterGate=P.prepare(stub("2025-01-01","2025-01-06"),asset,bars,asOf);
const combined=P.replay(afterGate,{stop:0,target:0,rsi:0,mode:"combined"});
const perc=P.replay(afterGate,{stop:0,target:0,rsi:1,mode:"percentage"});
assert.equal(combined.trades[0].reason,"Monthly RSI no longer above 70");
assert.equal(perc.trades.length,0);assert(perc.position);
const laterTarget=P.replay(afterGate,{stop:0,target:15,rsi:1,mode:"percentage"});
assert.equal(laterTarget.trades[0].reason,"Profit target");
assert(laterTarget.trades[0].exit>combined.trades[0].exit);
assert.equal(P.plan2026({latest:yrDays.at(-1),dates:yrDays,monthlyRSIStrategy:()=>({rows})},[],true)[0].to,"2026-01-07");

const make=(key,entry,exit,price,exitPrice)=>({key,symbol:key,scenario:{mark:{time:"2026-01-20T15:30:00+05:30",price:exitPrice,day:"2026-01-20"},candidates:[{signal:{time:entry,type:"BUY SIGNAL",price,rsi:28,previousRSI:24},setups:[{time:entry.replace("10:15","09:15"),rsi:24}],entry:{time:entry,price},frontier:[{time:exit,ret:(exitPrice/price-1)*100,rsi:71,fill:{time:exit,price:exitPrice}}]}]}});
const start="2026-01-02T10:15:00+05:30",end="2026-01-05T10:15:00+05:30",start2="2026-01-06T10:15:00+05:30",end2="2026-01-07T10:15:00+05:30";
const a=make("A",start,end,100,110),b=make("B",start,end,100,110),c=make("C",start2,end2,100,110);
const p=P.portfolio([a,b,c],{stop:5,target:10,rsi:0,mode:"percentage"},{capital:100000,slots:1,fee:0});
assert.equal(p.fills,2);assert.equal(p.skipped,1);assert.equal(p.trades[0].qty,1000);assert.equal(p.trades[1].qty,1100);assert.equal(p.equity,121000);assert(Math.abs(p.return-21)<1e-8);
const q=P.portfolio([a,b],{stop:5,target:10,rsi:0,mode:"percentage"},{capital:100000,slots:2,fee:.15});
assert.equal(q.fills,2);assert(q.cash>=0);assert.equal(q.trades[0].qty,499);assert.equal(q.trades[1].qty,499);assert(Math.abs(q.equity-(100000+q.realized))<1e-8);
assert.equal(q.open.length,0);
const hold=P.portfolio([a],{stop:5,target:50,rsi:0,mode:"percentage"},{capital:100000,slots:1,fee:.15});
assert.equal(hold.open.length,1);assert(Math.abs(hold.equity-(hold.capital+hold.realized+hold.unrealized))<1e-8);
console.log("Percentage-only exits and extended history; cash/slot limits, compounding, fees, open marks and skipped trades passed.");

// Trailing stop operates on completed closes and the next verified open.
const te=(i,close,rsi,fillPrice=close)=>["2026-01-02T"+String(10+i).padStart(2,"0")+":15:00+05:30",close,rsi,"2026-01-02T"+String(10+i).padStart(2,"0")+":15:00+05:30",fillPrice];
let trailPoints=[te(0,1020,45),te(1,1050,55),te(2,1100,66),te(3,1200,75),te(4,1180,67),te(5,1155,60,1150)];
const candidate={entry:{time:"2026-01-02T09:15:00+05:30",price:1000},trail:trailPoints.map((_,i)=>i)};
const trailCfg={stop:5,target:10,mode:"trailing",trailTrigger:5,trailDistance:3};
const tx=P.candidateExit(candidate,trailCfg,trailPoints);
assert.equal(tx.reason,"Trailing stop");assert.equal(tx.fill.price,1150);assert.equal(tx.trailing.peak,1200);assert(Math.abs(tx.trailing.stopPrice-1164)<1e-8);assert.equal(tx.trailing.activationTime,trailPoints[1][0]);
const init=P.candidateExit({...candidate,trail:[0]},{...trailCfg},[te(0,949,40,945)]);assert.equal(init.reason,"Stop loss");assert.equal(init.trailing.activated,false);
const rx=P.candidateExit({...candidate,trail:[0,1,2]},{...trailCfg,trailActivation:"rsi",trailRSI:70,trailDistance:5},[te(0,1200,60),te(1,1150,70),te(2,1135,64)]);assert.equal(rx.reason,"Trailing stop");assert.equal(rx.trailing.peak,1200);assert.equal(rx.trailing.activationTime,te(1,1,1)[0]);
const opt=P.candidateExit(candidate,{...trailCfg,trailHourlyExit:true,rsi:70},trailPoints);assert.equal(opt.reason,"Hourly RSI exit");
const mx=P.candidateExit({...candidate,forced:{time:trailPoints[1][0],price:1040}},{...trailCfg,trailMonthlyExit:true},trailPoints);assert.equal(mx.reason,"Monthly RSI no longer above 70");
assert(P.candidateExit({...candidate,trail:undefined},trailCfg,trailPoints).unavailable);
// Compression equivalence against full hourly observations across varied rules.
let seed=42;const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
for(let run=0;run<100;run++){
 const observations=[],compact=[],keep=P.trailingFrontier();let price=1000;
 for(let i=0;i<100;i++){price*=1+(rng()-.46)*.05;const rsi=rng()*100,stamp=new Date(Date.UTC(2026,0,2,0,i)).toISOString();observations.push([stamp,price,rsi,stamp,price*(.999+rng()*.002)]);if(keep((price/1000-1)*100,rsi))compact.push(i)}
 for(const activation of ["profit","rsi"])for(const distance of [1,3,5,10])for(const trigger of [0,5,10,20]){
   const cfg={...trailCfg,trailActivation:activation,trailDistance:distance,trailTrigger:trigger,trailRSI:40+trigger*2,trailHourlyExit:run%2===0,rsi:90};
   const full=P.candidateExit({...candidate,trail:observations.map((_,i)=>i)},cfg,observations),mini=P.candidateExit({...candidate,trail:compact},cfg,observations);
   assert.deepEqual(mini,full);
 }
}
const ddP={capital:1000,trades:[],open:[{key:"A",entry:"2026-01-02T09:15:00+05:30",price:100,qty:10,entryFee:0}]};
const ddDates=["2026-01-02","2026-01-05","2026-01-06"],dd=P.dailyDrawdown(ddP,ddDates,(_,date)=>[110,90,120][ddDates.indexOf(date)]);
assert(Math.abs(dd.drawdown-(-18.1818181818))<1e-7);assert.equal(dd.days,3);
assert.equal(P.dailyDrawdown(ddP,ddDates,(_,date)=>date===ddDates[1]?null:100).drawdown,null);
assert.deepEqual(P.comparisonConfigs(trailCfg).map(v=>v.id),["A","B","C","D"]);
const cut=P.comparisonRows2026([{scenario:{mark:{time:"2027-01-04T10:15:00+05:30",price:150},yearEndMark:{time:"2026-12-31T15:30:00+05:30",price:120},candidates:[{signal:{time:"2026-12-31T14:15:00+05:30"},entry:{time:"2026-12-31T14:15:00+05:30",price:100},frontier:[],trail:[0,1]}],trailEvents:[["2026-12-31T15:30:00+05:30",120,72,"2027-01-04T09:15:00+05:30",110],["2027-01-04T10:15:00+05:30",150,80,null,null]]}}])[0].scenario;
assert.equal(cut.mark.price,120);assert.deepEqual(cut.candidates[0].trail,[0]);assert.equal(cut.trailEvents[0][3],null);
console.log("Trailing stop activation, monotonic ratchet, optional RSI exits, no target, 3200 compressed/full replay comparisons, daily drawdown, 2026 cutoff passed.");

// Dec–Jan boundary: January execution cannot close a December trade in
// historical results, and January starts from independent cash and setups.
const byTime=(day,h)=>day+"T"+h+":00+05:30";
const dec="2026-12-31",jan="2027-01-04";
const cand=(sd,st,ed,et,setup,entryPrice)=>({signal:{type:"BUY SIGNAL",time:byTime(sd,st),price:entryPrice,rsi:28,previousRSI:24},setups:[{time:setup,rsi:24}],entry:{time:byTime(ed,et),price:entryPrice},frontier:[],trail:[]});
const decTrade=cand(dec,"14:15",dec,"14:15",byTime(dec,"13:15"),100);
decTrade.frontier=[{time:byTime(dec,"15:30"),ret:-6,rsi:25,fill:{time:byTime(jan,"09:15"),price:90}}];
const carrySetup=cand(jan,"10:15",jan,"10:15",byTime(dec,"15:30"),90);
const newTrade=cand(jan,"12:15",jan,"12:15",byTime(jan,"11:15"),100);
newTrade.frontier=[{time:byTime(jan,"13:15"),ret:10,rsi:71,fill:{time:byTime(jan,"13:15"),price:110}}];
const boundary=[{key:"X",symbol:"X",monthlyRSI:75,crossDate:dec,scenario:{candidates:[decTrade,carrySetup,newTrade],mark:{time:byTime(jan,"15:30"),price:120},yearEndMark:{time:byTime(dec,"15:30"),price:94},trailEvents:[],tail:[]}}];
const original=JSON.stringify(boundary);
const hist=P.reportRows(boundary,"historical"),fwd=P.reportRows(boundary,"forward");
assert.equal(hist[0].scenario.candidates.length,1);assert.equal(hist[0].scenario.candidates[0].frontier[0].fill,null);assert.equal(hist[0].scenario.mark.price,94);
assert.equal(fwd[0].scenario.candidates.length,1);assert.equal(fwd[0].scenario.candidates[0].signal.time,byTime(jan,"12:15"));
const historicalPortfolio=P.portfolio(hist,{stop:5,target:10,mode:"percentage"},{capital:100000,slots:1,fee:0});
const forwardPortfolio=P.portfolio(fwd,{stop:5,target:10,mode:"percentage"},{capital:100000,slots:1,fee:0});
assert.equal(historicalPortfolio.trades.length,0);assert.equal(historicalPortfolio.open.length,1);assert.equal(historicalPortfolio.equity,94000);
assert.equal(forwardPortfolio.trades.length,1);assert.equal(forwardPortfolio.trades[0].qty,1000);assert.equal(forwardPortfolio.equity,110000);
assert.equal(JSON.stringify(boundary),original);
const empty=P.portfolio(P.reportRows([{...boundary[0],scenario:{...boundary[0].scenario,candidates:[decTrade],mark:boundary[0].scenario.yearEndMark}}],"forward"),P.DEFAULTS,{capital:100000,slots:5,fee:.15});
assert.equal(empty.equity,100000);assert.equal(empty.fills,0);assert.equal(P.livePeriod(dec),"historical");assert.equal(P.livePeriod(jan),"forward");
console.log("Year rollover passed: historical cutoff, no cross-year fills/setups/cash, independent capital, zero-trade pre-start state.");
