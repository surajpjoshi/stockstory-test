const assert=require("assert"),E=require("./stockstory_engine"),snapshot=require("./data/constituents.json"),history=require("./data/price_history.json");
const e=E.createEngine(snapshot,history),pharma=e.official.find(i=>i.label==="Nifty Pharma"),near=(a,b)=>assert(Math.abs(a-b)<1e-9,`${a} != ${b}`);
assert.equal(e.official.length,108);assert.equal(e.dates.length,271);
const r=e.range("Custom",null,"2026-11-27","2026-12-28");
assert.equal(r.base,"2026-11-27");assert.equal(r.end,"2026-12-28");assert.equal(r.dates.length,21);
const index=e.groupResult(pharma,r),n50=e.groupResult(e.benchmark50,r),n500=e.groupResult(e.benchmark500,r);
near(index.change,8.825463224216579);near(n50.change,-0.8456605954575203);near(n500.change,-0.8854102512176665);
near(e.groupSeries(index,r)[0],0);near(e.groupSeries(index,r).at(-1),index.change);
const ranking=e.stockRanking(pharma,r),top=e.rankRows(ranking.priced,"high",10);
assert.equal(top.rows.length,10);assert.equal(top.rows[0].label,"SAILIFE");
for(const row of top.rows){const s=e.stockSeries(row,r);near(s[0],0);near(s.at(-1),row.change);near(row.change-n50.change,row.change-(-0.8456605954575203))}
assert.equal(e.rankRows(ranking.priced,"low",10).rows[0].change,Math.min(...ranking.priced.map(a=>a.change)));
assert(e.rankRows(ranking.priced,"gain","all").rows.every(a=>a.change>0));
assert(e.rankRows(ranking.priced,"loss","all").rows.every(a=>a.change<0));
for(const [period] of E.PERIODS){const current=e.range(period,e.latest,"2026-12-24","2026-12-28");assert(!current.error,period+": "+current.error);assert(current.baseIndex<current.endIndex);const result=e.groupResult(pharma,current);assert(result);near(e.groupSeries(result,current).at(-1),result.change)}
assert.equal(e.range("1D").base,"2026-12-24");assert.equal(e.range("1W").base,"2026-12-18");assert.equal(e.range("YTD").base,"2025-12-31");
assert(e.range("Custom",null,"2027-01-01","2027-01-02").error);assert(e.range("Custom",null,"2026-12-27","2026-12-28").base==="2026-12-24");assert(e.range("Custom",null,"2026-12-24","2026-12-27").error);
const custom=e.customGroups([{id:"test",name:"Cyber",symbols:["QUICKHEAL","TAC","TECHD","EMUDHRA","IVALUE","ADSL","SECURKLOUD","SAKSOFT","TAC","NO-PRICE-TEST"]}])[0];
const cr=e.groupResult(custom,e.range("1D"));assert.equal(cr.priced,8);assert.equal(cr.total,9);near(cr.change,cr.cohort.reduce((a,b)=>a+b.change,0)/8);near(e.groupSeries(cr,e.range("1D")).at(-1),cr.change);
const str=e.strength([...e.official,custom],r,"high","all");assert.equal(str.total,109);assert(str.priced.some(x=>x.key===pharma.key&&x.change===index.change));assert(str.priced.some(x=>x.key===custom.key));
const watch=e.watchGroup([{symbol:"TCS"},{symbol:"TCS"},{symbol:"RELIANCE"}]);assert.equal(e.members(watch).length,2);assert.equal(e.stockRanking(watch,r).priced.length,2);
const fixture={indices:[{id:"i",name:"Test",category:"Sectoral",stocks:[{symbol:"ONE",isin:"1"},{symbol:"TWO",isin:"2"},{symbol:"MISSING",isin:"3"}]}]};
const days=["2026-01-01","2026-01-02","2026-01-03"],f=E.createEngine(fixture,{dates:days,coverage:Object.fromEntries(days.map(d=>[d,{index:"ok",stocks:"ok"}])),indices:{i:{closes:[100,104,110]}},stocks:{"1":{symbol:"ONE",closes:[100,null,120]},"2":{symbol:"TWO",closes:[100,95,90]},"3":{symbol:"MISSING",closes:[100,101,null]}}});
const fr=f.range("Custom",null,days[0],days[2]),cg=f.customGroups([{id:"g",name:"Group",symbols:["ONE","TWO","MISSING"]}])[0],cv=f.groupResult(cg,fr);
near(cv.change,5);assert.equal(cv.priced,2);assert.equal(cv.total,3);assert.equal(f.groupSeries(cv,fr)[1],null);near(f.groupSeries(cv,fr)[2],5);assert.equal(f.stockRanking(f.official[0],fr).missing.length,1);
console.log("Stock Story calculations passed: exact real NSE benchmarks and ranks, all eight ranges, normalized series, gain/loss sorting, fixed-cohort custom returns, missing data, duplicate members and combined group strength.");

const indicators=e.stockIndicators(pharma);
assert.equal(indicators.rows.length,e.members(pharma).length);
assert.equal(indicators.ranges.length,3);
for(const stock of indicators.rows){
 for(let k=0;k<9;k++){
  const range=indicators.ranges[k%3],bench=[e.benchmark50,e.benchmark500,pharma][Math.floor(k/3)],actual=e.groupResult(bench,range);
  const closes=stock.record?.closes,change=closes?E.returnPct(closes[range.baseIndex],closes[range.endIndex]):null;
  if(actual&&change!==null)near(stock.relative[k],change-actual.change);else assert.strictEqual(stock.relative[k],null);
 }
 assert.equal(stock.rsi.length,3);
 for(const x of stock.rsi)assert(x.value===null||x.value>=0&&x.value<=100);
 assert.strictEqual(stock.rsi[2].value,null,"14 monthly closes are insufficient");
}
const inc=Array.from({length:20},(_,i)=>i+100),dec=[...inc].reverse();
near(E.wilderRSI(inc),100);near(E.wilderRSI(dec),0);near(E.wilderRSI(Array(20).fill(100)),50);
assert.strictEqual(E.wilderRSI(inc.slice(0,14)),null);
assert.strictEqual(E.wilderRSI([...inc,null,100,101]),null);
near(E.wilderRSI([...inc,null,...dec]),0);
// Seed RSI and apply a single Wilder update using a hand-calculated result.
const changes=[1,-1,2,-2,3,-3,4,-4,5,-5,6,-6,7,-7,7],seq=[100];
for(const change of changes)seq.push(seq.at(-1)+change);
near(E.wilderRSI(seq),100-100/(1+(2*13+7)/(2*13)));
const allDates=[],coverage={};for(let d="2025-01-01";d<="2026-04-17";d=E.shiftDays(d,1)){
 const dow=new Date(d+"T00:00:00Z").getUTCDay(), trading=dow!==0&&dow!==6;
 coverage[d]={index:trading?"ok":"missing",stocks:trading?"ok":"not_checked"};if(trading)allDates.push(d)
}
const closes=allDates.map((_,i)=>100+i),one=e.official[0];
const stockFixture={indices:[{id:"g",name:"Nifty 50",stocks:[{symbol:"ONE",isin:"123"}]}]};
const re=E.createEngine(stockFixture,{dates:allDates,coverage,stocks:{"123":{symbol:"ONE",closes}},indices:{g:{closes}}});
const a=re.members(re.official[0])[0];near(re.stockRSI(a,"daily").value,100);near(re.stockRSI(a,"weekly").value,100);near(re.stockRSI(a,"monthly").value,100);assert.equal(re.stockRSI(a,"monthly").bars,16);
// A missing month-end stock close does not search backwards to substitute a stale price.
const missingCloses=closes.slice();missingCloses[allDates.indexOf("2026-03-31")]=null;
const miss=E.createEngine(stockFixture,{dates:allDates,coverage,stocks:{"123":{symbol:"ONE",closes:missingCloses}},indices:{g:{closes}}});
assert.strictEqual(miss.stockRSI(miss.members(miss.official[0])[0],"monthly").value,null);
assert.equal(miss.stockRSI(miss.members(miss.official[0])[0],"monthly").bars,1);
console.log("RS and Wilder RSI verified: nine exact NSE excess returns; seed, smoothing, flat/gain/loss, missing prices, 16-month calendar candles and incomplete history.");

const universe=e.official.filter(g=>g.category==="Sectoral");
const summary=e.dashboardSummary(universe,e.latest,5,5);
assert.equal(summary.range.period,"1W");assert.equal(summary.range.dates.length,6);
assert.equal(summary.groups.length,5);
const expected=e.strength(universe,e.range("1W"),"high",5).rows;
assert.deepEqual(summary.groups.map(x=>x.group.key),expected.map(x=>x.key));
for(const row of summary.groups){
 const top=e.rankRows(e.stockRanking(row.group,summary.range).priced,"high",5).rows;
 assert.deepEqual(row.stocks.map(x=>x.key),top.map(x=>x.key));
 assert.deepEqual(row.stocks.map(x=>x.change),top.map(x=>x.change));
 const indicator=e.stockIndicators(row.group,summary.range.end);
 for(const stock of row.stocks){
  const technical=indicator.rows.find(x=>x.key===stock.key);
  assert.deepEqual(stock.relative,technical.relative);assert.deepEqual(stock.rsi,technical.rsi);
 }
}
const oldEnd=e.dates.at(-16),oldSummary=e.dashboardSummary(universe,oldEnd,3,10);
assert.equal(oldSummary.range.end,oldEnd);assert.equal(oldSummary.range.dates.length,6);assert.equal(oldSummary.groups.length,3);
// A historical candle must stop exactly at its anchor and must not include
// a future bar, including when the end is in the middle of a week or month.
const midEnd="2026-04-08",cut=allDates.indexOf(midEnd)+1;
const alternating=allDates.map((_,i)=>100+Math.floor(i/3)*.3+Math.sin(i*.3)*8);
const full=E.createEngine(stockFixture,{dates:allDates,coverage,stocks:{"123":{symbol:"ONE",closes:alternating}},indices:{g:{closes}}});
const truncated=E.createEngine(stockFixture,{dates:allDates.slice(0,cut),coverage,stocks:{"123":{symbol:"ONE",closes:alternating.slice(0,cut)}},indices:{g:{closes:closes.slice(0,cut)}}});
for(const frame of E.RSI_PERIODS){const result=full.stockRSI(full.members(full.official[0])[0],frame,midEnd),expected=truncated.stockRSI(truncated.members(truncated.official[0])[0],frame);near(result.value,expected.value);assert.equal(result.bars,expected.bars)}
const oldTech=full.stockIndicators(full.official[0],midEnd),truncTech=truncated.stockIndicators(truncated.official[0]);
assert.deepEqual(oldTech.rows[0].relative,truncTech.rows[0].relative);
assert.deepEqual(oldTech.rows[0].rsi,truncTech.rows[0].rsi);
assert.equal(oldTech.asOf,midEnd);
assert(e.dashboardSummary(universe,"2035-01-01").range.error);
assert(e.stockIndicators(pharma,"2035-01-01").error);
// The same period must drive benchmarks, group ranking, stock ranking and
// indicator as-of dates for all six dashboard horizons.
assert.deepEqual(E.DASHBOARD_PERIODS,["1W","1M","3M","6M","YTD","1Y"]);
for(const period of E.DASHBOARD_PERIODS){
 const window=e.range(period,e.latest),data=e.dashboardSummary(universe,e.latest,5,5,period);
 assert.deepEqual(data.range,window,period);
 near(data.benchmark50.change,e.groupResult(e.benchmark50,window).change);
 near(data.benchmark500.change,e.groupResult(e.benchmark500,window).change);
 const leaders=e.strength(universe,window,"high",5).rows;
 assert.deepEqual(data.groups.map(x=>x.group.key),leaders.map(x=>x.key),period);
 for(const entry of data.groups){
   const candidates=e.stockRanking(entry.group,window),top=e.rankRows(candidates.priced,"high",5).rows;
   assert.deepEqual(entry.stocks.map(x=>[x.key,x.change]),top.map(x=>[x.key,x.change]));
   near(entry.relative50,entry.group.change-data.benchmark50.change);
   assert.deepEqual(entry.stocks.map(x=>x.rsi),e.stockIndicators(entry.group,window.end,top).rows.map(x=>x.rsi));
 }
 const previous=e.dashboardAdjacent(period,e.latest,-1);
 if(previous){assert.equal(previous,window.base);assert(!e.range(period,previous).error);assert(e.dashboardAdjacent(period,previous,1)>previous)}
 else assert(e.range(period,window.base).error);
 assert.equal(e.dashboardAdjacent(period,e.latest,1),null);
}
assert(e.dashboardSummary(universe,e.latest,5,5,"Custom").range.error);
assert.equal(e.dashboardAdjacent("Custom",e.latest,-1),null);
assert.equal(re.dashboardAdjacent("YTD","2026-04-17",-1),null); // earlier YTD has no 2024 baseline
assert.equal(e.dashboardAdjacent("1W","2035-01-01",1),null);
// Multi-year fixture exercises year/YTD navigation where both windows exist.
const longDates=[],longCoverage={};
for(let d="2023-01-01";d<="2026-12-28";d=E.shiftDays(d,1)){
 const dow=new Date(d+"T00:00:00Z").getUTCDay(),trade=dow!==0&&dow!==6;
 longCoverage[d]={index:trade?"ok":"missing",stocks:trade?"ok":"not_checked"};if(trade)longDates.push(d);
}
const longer=E.createEngine(stockFixture,{dates:longDates,coverage:longCoverage,stocks:{},indices:{}});
assert.equal(longer.dashboardAdjacent("YTD","2026-12-28",-1),"2025-12-31");
assert.equal(longer.dashboardAdjacent("YTD","2025-12-31",1),"2026-12-28");
assert.equal(longer.dashboardAdjacent("1Y","2026-12-28",-1),"2025-12-26");
assert.equal(longer.dashboardAdjacent("1Y","2025-12-26",1),"2026-12-25");
console.log("Dashboard tests passed: all six periods, benchmarks, exact group and stock ranks, RS/RSI as of end, valid period navigation, missing archive warnings, and no historical look-ahead.");

// Hand-checkable daily rankings: A leads 7 of 10 sessions, B leads 3,
// C is missing at two adjacent comparisons. No missing ranks are filled.
const rankDates=Array.from({length:12},(_,i)=>E.shiftDays("2026-01-01",i)),rankCoverage=Object.fromEntries(rankDates.map(d=>[d,{index:"ok",stocks:"ok"}]));
const aCloses=[100,110,121,121,133.1,133.1,146.41,161.051,161.051,177.1561,194.87171,214.358881];
const bCloses=[100,100,100,120,120,144,144,144,172.8,172.8,172.8,172.8];
const cCloses=rankDates.map((_,i)=>100-i);cCloses[5]=null;
const hSnapshot={indices:[{id:"a",name:"Nifty 500",category:"Broad Market",stocks:[{symbol:"A",isin:"A1"},{symbol:"B",isin:"B1"},{symbol:"C",isin:"C1"}]},{id:"b",name:"Test B",category:"Sectoral",stocks:[{symbol:"B",isin:"B1"}]}]};
const hHistory={dates:rankDates,coverage:rankCoverage,stocks:{A1:{symbol:"A",closes:aCloses},B1:{symbol:"B",closes:bCloses},C1:{symbol:"C",closes:cCloses}},indices:{a:{closes:aCloses},b:{closes:bCloses}}};
const he=E.createEngine(hSnapshot,hHistory),ha=he.uniqueMembers(he.official);
assert.equal(ha.length,3,"overlapping index membership must deduplicate");
const hist=he.historicalRanking({assets:[...ha,ha[0]],window:"10D",rankingPeriod:"1D",topN:1});
assert.equal(hist.window.dates.length,10);assert.equal(hist.validSessions,10);assert.equal(hist.rows.length,3);
const aa=hist.rows.find(x=>x.label==="A"),bb=hist.rows.find(x=>x.label==="B"),cc=hist.rows.find(x=>x.label==="C");
assert.equal(aa.appearances,7);near(aa.consistency,70);near(aa.averageRank,1.3);assert.equal(aa.longestStreak,3);assert.equal(aa.currentStreak,3);assert.equal(aa.latestRank,1);assert.equal(aa.lastTop,rankDates.at(-1));
assert.equal(bb.appearances,3);near(bb.consistency,30);assert.equal(bb.currentStreak,0);
assert.equal(cc.eligible,8);assert.equal(cc.consistency,0);assert.equal(cc.ranks[3],null);assert.equal(cc.ranks[4],null);
assert.deepEqual(hist.sessions.map(x=>x.leaders[0].label),["A","B","A","B","A","A","B","A","A","A"]);
const past=he.historicalRanking({assets:ha,window:"10D",rankingPeriod:"1D",topN:1,anchor:rankDates[8]});
assert.equal(past.window.end,rankDates[8]);assert.equal(past.sessions.at(-1).leaders[0].label,"B");assert(past.window.short);assert.equal(past.validSessions,8);
const groupHist=he.historicalRanking({assets:he.official,mode:"groups",window:"10D",rankingPeriod:"1D",topN:1});
assert.deepEqual(groupHist.sessions.map(x=>x.leaders[0].key),["a","b","a","b","a","a","b","a","a","a"]);
assert(he.historicalRanking({assets:ha,anchor:"2040-01-01"}).error);
const noPrice=he.historicalRanking({assets:[],window:"10D",topN:5,rankingPeriod:"1D"});assert.equal(noPrice.validSessions,0);assert.equal(noPrice.rows.length,0);
for(const [window,n] of [["10D",10],["30D",30]])assert.equal(e.historyWindow(window).dates.length,n);
for(const [window,months] of [["3M",3],["6M",6],["1Y",12]]){const win=e.historyWindow(window);assert.equal(win.end,e.latest);assert(win.start>=E.shiftMonths(e.latest,-months));assert(win.dates.length>30)}
const realHist=e.historicalRanking({assets:e.members(e.benchmark500),window:"3M",rankingPeriod:"1M",topN:10});
assert(realHist.validSessions>40);
for(const session of [realHist.sessions[0],realHist.sessions[15],realHist.sessions.at(-1)]){
 const direct=e.rankRows(e.stockRanking(e.benchmark500,e.range("1M",session.date)).priced,"high",10).rows;
 assert.deepEqual(session.leaders.map(x=>x.key),direct.map(x=>x.key));
 for(let i=0;i<direct.length;i++){near(session.leaders[i].change,direct[i].change);assert.equal(session.leaders[i].rank,i+1)}
}
for(const stock of realHist.rows){assert(stock.appearances<=stock.eligible);assert(stock.eligible<=realHist.validSessions);near(stock.consistency,stock.appearances*100/realHist.validSessions);assert.equal(stock.appearances,stock.ranks.filter(r=>r!==null&&r<=10).length)}
console.log("Historical leadership passed: all five windows, exact date-specific rankings, consistency, eligibility, best/average/latest, current and longest streak, missing data, deduplication, historical no look-ahead, and stock/index modes.");
