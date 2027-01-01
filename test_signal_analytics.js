const assert=require("assert"),S=require("./signal_analytics"),E=require("./stockstory_engine");
const start="2026-09-01",calendar=[],dates=[],coverage={};
for(let i=0;i<100;i++){const d=new Date(Date.parse(start+"T00:00:00Z")+86400000*i),s=d.toISOString().slice(0,10),trading=![0,6].includes(d.getUTCDay());calendar.push(s);coverage[s]={index:trading?"ok":"missing",stocks:trading?"ok":"missing"};if(trading)dates.push(s)}
const KEY="INE000A01000",indexKey="nifty-50",stock={symbol:"TEST",company:"Test Ltd.",isin:KEY,closes:dates.map((_,i)=>[100,110,94,102,104,106][i]??106)},indices=[{id:indexKey,name:"Nifty 50",stocks:[]}];
const makeHistory=()=>({dates:[...dates],coverage:JSON.parse(JSON.stringify(coverage)),indices:{[indexKey]:{closes:dates.map((_,i)=>1000+i)}},stocks:{[KEY]:JSON.parse(JSON.stringify(stock))},corporate_actions:{schema:1,state:"ready",ranges:{all:{start:calendar[0],end:calendar.at(-1),state:"ok"}},events:[]}});
const event=(id,over={})=>({id,strategy:4,kind:"BREAKOUT",stockKey:KEY,symbol:"TEST",company:"Test Ltd.",time:dates[0]+"T12:15:00+05:30",price:100,frame:"hourly",...over});
const now=dates[0]+"T17:00:00+05:30",original=event("a",{price:100}),late=event("b",{time:dates.at(-1)+"T15:30:00+05:30"});
let previous={generatedAt:now,config:{universe:"Nifty 500"},events:[original,event("failed",{kind:"FAILED BREAKOUT"}),event("sell",{kind:"PAPER SELL"}),event("duplicate",{kind:"PAPER BUY"}),event("s2",{strategy:2,kind:"PAPER BUY",portfolio:"Nifty 200 basic"}),event("cross",{strategy:1,kind:"MONTHLY RSI CROSS",frame:"monthly"}),event("rsi",{strategy:3,kind:"BUY SIGNAL"}),event("multi",{kind:"MULTI-TIMEFRAME BREAKOUT",frame:"multiple"})]};
let archive=S.archive(previous,[event("a",{price:200}),late,event("volume",{highVolume:true})],dates[1]+"T17:00:00+05:30",{universe:"Nifty 200"});
assert.equal(archive.events.length,7);assert.equal(archive.events.find(e=>e.id==="a").price,100);assert.equal(archive.events.find(e=>e.id==="a").origin,"retained feed");assert.equal(archive.events.find(e=>e.id==="s2").universe,"Nifty 200");assert.equal(archive.events.find(e=>e.id==="b").universe,"Nifty 200");assert.equal(S.type(archive.events.find(e=>e.id==="volume")),"High volume breakout");
const first=archive.startedAt;archive=S.archive({signalAnalytics:archive,events:[]},[],dates[40]+"T17:00:00+05:30");assert.equal(archive.events.length,7);assert.equal(archive.startedAt,first);
assert.throws(()=>S.archive({signalAnalytics:{schema:1,events:[{id:"bad"}]}},[],"now"),/refusing/);
const evalRows=(h,events=[original],opts={})=>S.evaluate(E.createEngine({indices},h),events,{target:10,stop:5,...opts});
let h=makeHistory(),[r]=evalRows(h);
const near=(a,b)=>assert(Math.abs(a-b)<1e-8,a+" != "+b);
near(r.marks[1].ret,10);near(r.marks[5].ret,6);near(r.marks[5].mfe,10);near(r.marks[5].mae,-6);
assert.equal(r.marks[5].targetHit,dates[1]);assert.equal(r.marks[5].stopHit,dates[2]);assert.equal(r.marks[5].firstHit,"target");assert.equal(r.marks[5].date,dates[5]);assert.equal(r.marks[60].status,"complete");assert.equal(r.latest.sessions,60);near(r.marks[5].excess,5.5);
let rows=evalRows(h,[original,late,event("no-price",{price:null})]);let summary=S.summarize(rows,5);assert.equal(summary.total,3);assert.equal(summary.complete,1);assert.equal(summary.pending,1);assert.equal(summary.unavailable,1);near(summary.win,100);near(summary.target,100);near(summary.stop,100);near(summary.targetFirst,100);near(summary.stopFirst,0);
assert.equal(S.summarize(rows.filter(x=>x.event.id==="b"),5).win,null);
// Missing interior session cannot be skipped; earlier complete horizon stays intact.
h=makeHistory();h.stocks[KEY].closes[3]=null;[r]=evalRows(h);assert.equal(r.marks[1].status,"complete");assert.equal(r.marks[5].status,"unavailable");assert.equal(r.latest.stale,true);assert.equal(r.latest.sessions,2);
h=makeHistory();h.coverage[calendar[6]].index="error";[r]=evalRows(h);assert.equal(r.marks[5].status,"unavailable");
h=makeHistory();h.corporate_actions.ranges={short:{state:"ok",start:dates[0],end:dates[2]}};[r]=evalRows(h);assert.equal(r.marks[1].status,"complete");assert.equal(r.marks[5].status,"unavailable");assert.match(r.marks[5].reason,/filing coverage/);
// Official split, verified raw closes, correct conversion from initial reference into end-day units.
h=makeHistory();h.stocks[KEY].closes=h.stocks[KEY].closes.map((v,i)=>i>=3?v/2:v);h.corporate_actions.events=[{symbol:"TEST",isin:KEY,ex_date:dates[3],kind:"Split",factor:2}];
[r]=evalRows(h);near(r.marks[5].ret,6);near(r.marks[5].mfe,10);near(r.marks[5].mae,-6);
h.corporate_actions.events[0].factor=null;[r]=evalRows(h);assert.equal(r.marks[5].status,"unavailable");assert.match(r.marks[5].reason,/corporate action/);
// Intraday reference price is not used for the close-aligned benchmark comparison.
h=makeHistory();[r]=evalRows(h,[event("intraday",{price:105})]);near(r.marks[5].ret,(106/105-1)*100);near(r.marks[5].excess,5.5);
h=makeHistory();delete h.indices[indexKey];[r]=evalRows(h);assert.equal(r.marks[5].status,"complete");assert.equal(r.marks[5].excess,null);
console.log("Signal archive & analytics passed: retained feed seed, stable IDs, exclusions, immutable reference, 60 sessions, pending/review denominators, target/stop, split correction, gap rejection and benchmark alignment.");
