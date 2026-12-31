const assert=require("assert"),E=require("./stockstory_engine");
const dates=[],coverage={};
for(let d="2024-01-01";d<="2025-05-12";d=E.shiftDays(d,1)){
 const day=new Date(d+"T00:00:00Z").getUTCDay(),trading=day!==0&&day!==6;
 coverage[d]={index:trading?"ok":"missing",stocks:trading?"ok":"not_checked"};
 if(trading)dates.push(d);
}
const base=dates.map(d=>{const m=(Number(d.slice(0,4))-2024)*12+Number(d.slice(5,7))-1;return m%2===0?100:110});
const changes={"2025-04-01":100,"2025-04-02":250,"2025-04-03":110,"2025-04-04":250};
const cross=dates.map((d,i)=>200+(changes[d]??(d>"2025-04-04"?250:base[i])));
const allUp=dates.map((d,i)=>100+i);
const missing=cross.slice();missing[dates.indexOf("2025-04-07")]=null;
const insufficient=dates.map((d,i)=>d<"2025-01-01"?null:cross[i]);
const data={dates,coverage,indices:{},stocks:Object.fromEntries([["CROSS",cross],["UP",allUp],["MISSING",missing],["SHORT",insufficient]].map(([symbol,closes])=>[symbol,{symbol,closes}]))};
const snapshot={indices:[{id:"g",name:"Nifty 500",stocks:Object.keys(data.stocks).map(symbol=>({symbol,isin:symbol}))}]};
const e=E.createEngine(snapshot,data),assets=e.members(e.official[0]),row=(date,symbol="CROSS")=>e.monthlyRSIStrategy(assets,date).rows.find(r=>r.label===symbol);
const near=(a,b)=>assert(Math.abs(a-b)<1e-9,`${a} != ${b}`);
assert(row("2025-04-01").monthlyRSI<=70);
const first=row("2025-04-02");assert(first.monthlyRSI>70);assert(first.previousRSI<=70);assert.equal(first.crossDate,"2025-04-02");assert(first.crossedToday);assert.equal(first.sessionsAbove,1);near(first.crossRSI,first.monthlyRSI);
assert(row("2025-04-03").monthlyRSI<=70);assert.equal(row("2025-04-03").crossDate,null);
const repeat=row("2025-04-04");assert.equal(repeat.crossDate,"2025-04-04");assert(repeat.crossedToday);
assert.equal(row("2025-04-07").crossDate,"2025-04-04");assert.equal(row("2025-04-07").sessionsAbove,2);assert(!row("2025-04-07").crossedToday);
assert.equal(row("2025-05-12").crossDate,"2025-04-04");
assert(row("2025-05-12","UP").monthlyRSI>70);assert.equal(row("2025-05-12","UP").crossDate,null);
assert.equal(row("2025-04-07","MISSING").monthlyRSI,null);assert(row("2025-04-08","MISSING").monthlyRSI>70);assert.equal(row("2025-04-08","MISSING").crossDate,null);
assert.equal(row("2025-05-12","SHORT").monthlyRSI,null);
assert(e.monthlyRSIStrategy(assets,"2030-01-01").error);
assert.equal(e.monthlyRSIStrategy([...assets,...assets]).total,4);
for(const d of dates.filter(d=>d>="2025-02-01")){
 const result=e.monthlyRSIStrategy(assets,d);
 for(const r of result.rows){const expected=e.stockRSI(r,"monthly",d).value;if(expected===null)assert.equal(r.monthlyRSI,null);else near(r.monthlyRSI,expected)}
}
const cut=dates.indexOf("2025-04-04")+1;
const truncated=E.createEngine(snapshot,{...data,dates:dates.slice(0,cut),stocks:Object.fromEntries(Object.entries(data.stocks).map(([k,v])=>[k,{...v,closes:v.closes.slice(0,cut)}]))});
const limited=truncated.monthlyRSIStrategy(truncated.members(truncated.official[0])).rows.find(r=>r.label==="CROSS");
assert.equal(limited.crossDate,repeat.crossDate);near(limited.monthlyRSI,repeat.monthlyRSI);
// No inference across an unresolved market date or first calculable RSI.
const gap=JSON.parse(JSON.stringify(data));gap.coverage["2025-04-05"].index="error";
const eg=E.createEngine(snapshot,gap);assert.equal(eg.monthlyRSIStrategy(eg.members(eg.official[0]),"2025-04-07").rows[0].monthlyRSI,null);
// Exactly equal to threshold is not above; the next close may cross.
const equalThreshold=first.monthlyRSI;
assert.equal(e.monthlyRSIStrategy(assets,"2025-04-02",equalThreshold).rows[0].crossDate,null);
console.log("Monthly RSI strategy passed: daily provisional monthly candle, exact cross date, re-cross, consecutive sessions, gap and IPO/short history, first observable above, deduplication, strict threshold, no look-ahead, and matching Technical RSI.");
