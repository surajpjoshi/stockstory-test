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
