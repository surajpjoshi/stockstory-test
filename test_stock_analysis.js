const assert=require("assert"),E=require("./stockstory_engine"),A=require("./stock_analysis_engine");
const engine=E.createEngine(require("./data/constituents.json"),require("./data/price_history.json"));
for(const u of A.universes){for(const p of A.periods){const l=A.leaders(engine,u,p);if(!l.error){assert(l.rows.length<=20);assert(l.rows.every((v,i)=>!i||l.rows[i-1].change>=v.change));}}const ranked=A.leaders(engine,u,"3M");assert.equal(ranked.rows.length,20);const r=A.report(engine,ranked.rows[0]);assert.equal(r.ret["3M"],ranked.rows[0].change);assert.equal(r.ohlc,false);assert.equal(r.overall,null);assert.equal(r.validation[2][2],null)}
const plan=A.plan(engine);assert.equal(new Set(plan.map(x=>x.key)).size,plan.length);
const asc=Array.from({length:260},(_,i)=>({open:100+i,high:102+i,low:99+i,close:101+i}));
assert.equal(A.sma([1,2,3,4],3),3);assert.equal(A.ema([1,2],3),null);assert(A.directional(asc).adx>90);assert(A.supertrend(asc).bull);assert(A.macd(asc.map(b=>b.close)).line>0);
const a=A.leaders(engine,"Nifty 200","3M").rows[0];
const raw=engine.dates.map((date,i)=>{const c=a.record.closes[i];return [date+"T00:00:00+05:30",c,c*1.01,c*.99,c,1000]});
const d=A.dailyFromOHLC(engine,a,raw);assert(d.aligned);assert(d.high>=a.end);assert(d.ema20>0);assert(d.rsi.daily!==null);assert.equal(d.volume.ratio,1);
const mismatch=raw.map(x=>[...x]);mismatch.at(-1)[1]*=2;mismatch.at(-1)[2]*=2;mismatch.at(-1)[3]*=2;mismatch.at(-1)[4]*=2;assert(!A.dailyFromOHLC(engine,a,mismatch).aligned);
const hours=[];for(const date of engine.dates.slice(-8))for(let j=0;j<7;j++){let c=200-hours.length+(hours.length>=52?(hours.length-52)*3:0);hours.push([date+"T"+String(9+j).padStart(2,"0")+":15:00+05:30",c,c+1,c-1,c,1000])}
const h=A.hourlyFrom(engine,hours,engine.latest+"T15:31:00+05:30");assert(h.bars===56);assert(h.rsi>h.previous);assert(h.dip&&h.recovering);assert(A.report(engine,a,{daily:d,hourly:h}).hrFresh);assert(!A.report(engine,a,{daily:d,hourly:{...h,asOf:engine.dates.at(-2)+"T15:30:00+05:30"}}).hrFresh);
console.log("Stock Analysis tests passed:",plan.length,"unique leaders; OHLC alignment, indicators, hourly recovery and unavailable data");
