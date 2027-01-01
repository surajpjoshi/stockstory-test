const assert=require("assert"),E=require("./stockstory_engine"),B=require("./breadth_engine");
const dates=[],coverage={},start="2025-10-01";
let d=start;while(dates.length<260){const trading=![0,6].includes(new Date(d+"T00:00:00Z").getUTCDay());coverage[d]={index:trading?"ok":"missing",stocks:trading?"ok":"missing"};if(trading)dates.push(d);d=E.shiftDays(d,1)}
const keys=["INE000A01001","INE000A01002","INE000A01003","INE000A01004","INE000A01005"];
const series=[dates.map((_,i)=>100+i),dates.map((_,i)=>100+i*.5),dates.map((_,i)=>300-i*.5),dates.map(()=>100),dates.map((_,i)=>100+i*.25)];
const members=keys.map((isin,i)=>({isin,symbol:"STOCK"+i,company:"Stock "+i}));
const indices=[{id:"bench",name:"Nifty 50",category:"Broad Market",stocks:members},{id:"sector",name:"Nifty Example",category:"Sectoral",stocks:members}];
const snapshot={indices};
const make=()=>({dates:[...dates],coverage:JSON.parse(JSON.stringify(coverage)),stocks:Object.fromEntries(keys.map((k,i)=>[k,{symbol:members[i].symbol,closes:[...series[i]]}])),indices:{bench:{closes:dates.map((_,i)=>1000+i)},sector:{closes:dates.map((_,i)=>1000+i*3)}},corporate_actions:{schema:1,state:"ready",events:[],ranges:{all:{start:dates[0],end:dates.at(-1),state:"ok"}}}});
const calc=(h,anchor=dates.at(-1))=>{const e=E.createEngine(snapshot,h),plan=B.sessionPlan(e),cohort=e.members(e.benchmark50),agg=B.aggregate(e,cohort,plan,anchor),bench=B.benchmarkTrack(e,e.benchmark50,plan),joined=B.join(agg,bench,{threshold:60,minCoverage:80});return {e,agg,bench,joined,cohort}};
const near=(x,y)=>assert(Math.abs(x-y)<1e-8,x+" != "+y);
let h=make(),r=calc(h),last=r.joined.at(-1);
assert.equal(last.total,5);assert.equal(last.adEligible,5);assert.equal(last.advance,3);assert.equal(last.decline,1);assert.equal(last.flat,1);near(last.adRatio,3);near(last.netPct,40);
for(const m of last.maz){assert.equal(m.eligible,5);assert.equal(m.above,3);near(m.percent,60)}
assert.deepEqual(last.rsi,[1,0,1,3]);assert.equal(last.regime.name,"Bullish");assert.equal(r.joined[198].maz[2].eligible,0);assert.equal(r.joined[199].maz[2].eligible,5);assert.equal(r.joined[198].regime.name,"Insufficient data");assert.equal(r.agg.detail.length,5);
const stock=r.agg.detail.find(x=>x.key===keys[0]);near(stock.rsi,100);near(stock.change,(359/358-1)*100);
for(let i=0;i<3;i++){const m=B.PERIODS[i],expected=h.indices.bench.closes.slice(-m).reduce((a,b)=>a+b,0)/m;near(r.bench.at(-1).ma[i],expected)}
// Rolling values match brute force across the 200-session ring buffer.
const rr=B.rolling(),prices=dates.map((_,i)=>100+Math.sin(i/5)*10+i*.05);
for(const [i,p] of prices.entries()){const o=rr.push(p);for(const [j,n] of B.PERIODS.entries()){if(i+1<n)assert.equal(o.ma[j],null);else near(o.ma[j],prices.slice(i+1-n,i+1).reduce((a,b)=>a+b,0)/n)}nearOrNull(o.rsi,E.wilderRSI(prices.slice(0,i+1)))}
function nearOrNull(x,y){if(y===null)assert.equal(x,null);else near(x,y)}
// A registered, independently verified split should not produce a fake decline.
h=make();const s=keys[0],cross=230;h.stocks[s].closes=h.stocks[s].closes.map((p,i)=>i>=cross?p/2:p);h.corporate_actions.events=[{symbol:members[0].symbol,isin:s,ex_date:dates[cross],kind:"Split",factor:2}];r=calc(h);
assert.equal(r.joined[cross].advance,3);assert.equal(r.joined[cross].maz[2].eligible,5);near(r.agg.detail[0].change,(359/358-1)*100);
h.corporate_actions.events[0].factor=null;r=calc(h);assert.equal(r.joined[cross].adEligible,4);assert.equal(r.joined.at(-1).maz[2].eligible,4);assert.equal(r.joined.at(-1).maz[2].above,2);
// Missing stock mark restarts the affected indicators, not other stocks.
h=make();h.stocks[keys[0]].closes[255]=null;r=calc(h);assert.equal(r.joined[255].adEligible,4);assert.equal(r.joined[256].adEligible,4);assert.equal(r.joined[257].adEligible,5);assert.equal(r.joined.at(-1).maz[0].eligible,4);assert.equal(r.joined.at(-1).rsiEligible,4);
// Unverified filing range or market-session gap blocks continuity and regime.
h=make();h.corporate_actions.ranges={all:{start:dates[0],end:dates[258],state:"ok"}};r=calc(h);assert.equal(r.joined.at(-1).adEligible,0);assert.equal(r.joined.at(-1).maz[2].percent,null);assert.equal(r.joined.at(-1).regime.kind,"unavailable");
h=make();h.coverage[dates[250]].stocks="error";r=calc(h);assert.equal(r.joined[250].adEligible,0);assert.equal(r.joined[251].adEligible,0);assert.equal(r.joined[252].adEligible,5);assert.equal(r.joined.at(-1).maz[0].eligible,0);assert.equal(r.joined.at(-1).regime.kind,"unavailable");
// Coverage threshold is explicit and adjustable; bear/mixed/equality cases.
const row={stocksOK:true,corp:true,maz:[{}, {percent:30,coverage:90},{percent:40,coverage:80}]},bench={close:90,ma:[null,95,100]};
assert.equal(B.regime(row,bench).name,"Bearish");assert.equal(B.regime(row,bench,{threshold:60,minCoverage:90}).kind,"unavailable");
assert.equal(B.regime(row,{...bench,close:100}).kind,"mixed");assert.equal(B.regime(row,{...bench,close:110}).kind,"mixed");
const ad=B.adLine([{continuous:true,adCoverage:100,net:5},{continuous:true,adCoverage:100,net:-2},{continuous:true,adCoverage:70,net:100},{continuous:true,adCoverage:80,net:4}],80);
assert.deepEqual(ad.map(x=>x.adLine),[5,3,null,4]);assert.deepEqual(ad.map(x=>x.adSegment),[1,1,null,2]);
assert.equal(B.quadrant(1,2),"Leading");assert.equal(B.quadrant(1,-1),"Weakening");assert.equal(B.quadrant(-1,2),"Improving");assert.equal(B.quadrant(-1,-1),"Lagging");assert.equal(B.quadrant(1,null),"Unavailable");
h=make();r=calc(h);const rotation=B.rotation(r.e,r.e.official.filter(g=>g.key==="sector"),r.e.benchmark50,"1M",dates.at(-1));assert(!rotation.current.error&&!rotation.prior.error);const g=rotation.rows[0];near(g.rs,g.change-rotation.benchmark);near(g.delta,g.rs-g.priorRS);assert.equal(rotation.current.base,rotation.prior.end);
const ev={id:"e",strategy:4,kind:"BREAKOUT",stockKey:keys[0],symbol:members[0].symbol,price:series[0][220],time:dates[220]+"T10:15:00+05:30",frame:"hourly"};
let context=B.signalContext(r.e,[ev],r.cohort,r.joined,dates[222],dates[210],5,"Nifty 50");assert.equal(context.length,1);assert.equal(context[0].regime,"Bullish");assert.equal(context[0].pending,1);assert.equal(context[0].complete,0);
context=B.signalContext(r.e,[ev],r.cohort,r.joined,dates[230],dates[210],5,"Nifty 50");assert.equal(context[0].complete,1);assert(context[0].avg>0);
assert.equal(B.signalContext(r.e,[ev],[],r.joined,dates[230],dates[210],5,"Nifty 50").length,0);
console.log("Breadth engine passed: exact denominators, RSI/rolling averages, A/D line, verified split, gap resets, coverage-aware regime, rotation windows/quadrants and prior-regime signal censoring.");
