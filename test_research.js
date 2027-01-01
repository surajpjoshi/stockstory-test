"use strict";
const assert=require("assert"),E=require("./stockstory_engine"),R=require("./research_engine"),REPORT=require("./research_report");
const dates=[],coverage={};let d="2025-01-01";
while(dates.length<400){const tr=![0,6].includes(new Date(d+"T00:00:00Z").getUTCDay());coverage[d]={index:tr?"ok":"missing",stocks:tr?"ok":"missing",volume:tr?"ok":"missing"};if(tr)dates.push(d);d=E.shiftDays(d,1)}
const keys=["INE000A01001","INE000A01002","INE000A01003"],members=keys.map((isin,i)=>({isin,symbol:"STOCK"+i,company:"Stock "+i}));
const idx=[{id:"bench",name:"Nifty 50",category:"Broad Market",stocks:members},{id:"five",name:"Nifty 500",category:"Broad Market",stocks:members},{id:"sector",name:"Nifty Example",category:"Sectoral",stocks:members}];
function make(){return {dates,coverage:JSON.parse(JSON.stringify(coverage)),stocks:Object.fromEntries(keys.map((k,i)=>[k,{symbol:members[i].symbol,closes:dates.map((_,j)=>100+j*.2*(i+1))}])),indices:Object.fromEntries(idx.map(g=>[g.id,{closes:dates.map((_,j)=>1000+j)}])),volume_dates:dates,volumes:Object.fromEntries(keys.map(k=>[k,dates.map(()=>1000)])),corporate_actions:{schema:1,state:"ready",events:[],ranges:{all:{start:dates[0],end:dates.at(-1),state:"ok"}}}}}
function ctx(h=make()){const e=E.createEngine({indices:idx},h);return R.prepare(e,e.members(e.benchmark500))}
const ev=(i,k=0,strategy=4)=>({id:k+"|"+i,key:keys[k],symbol:members[k].symbol,strategy,date:dates[i],signalDate:dates[i]});
const membershipSnapshot={indices:idx.map(g=>g.id==="five"?{...g,source_kind:"csv",status:"verified",stocks:members.slice(1)}:g),history_baseline_at:dates[210]+"T12:00:00+05:30",change_history:[{index_id:"five",source_kind:"csv",change:"Removed",isin:keys[0],symbol:"STOCK0",observed_at:dates[230]+"T12:00:00+05:30"}]};
const me=E.createEngine(membershipSnapshot,make()),mc=R.observedCohort(me,me.benchmark500);assert(mc.available);assert(mc.assets.some(a=>a.key===keys[0]));assert(!mc.memberOn(keys[0],dates[210]));assert(mc.memberOn(keys[0],dates[229]));assert(!mc.memberOn(keys[0],dates[231]));
const c=ctx(),opts={from:dates[220],to:dates[250],capital:100000,slots:2,risk:10,sectorCap:100,stop:5,target:50,hold:2,fee:.15,slippage:.1};
let result=R.simulate(c,[ev(220),ev(220),ev(220,1),ev(220,2)],opts);
assert.equal(result.trades.length,2);assert.equal(result.skips["Duplicate stock"],1);assert.equal(result.skips["No vacancy"],1);
for(const t of result.trades){assert.equal(t.entry,dates[221]);assert.equal(t.exit,dates[224]);assert(t.qty>0);assert(t.fees>0);assert.equal(t.regime,"bullish");assert.equal(t.reason,"Maximum holding sessions");assert(Math.abs(t.pnl-(t.qty*t.exitPrice-t.exitFee-t.cost))<1e-8)}
assert(Math.abs(result.equity-(opts.capital+result.realized))<1e-6);assert(result.complete);assert.equal(result.closed,2);
let x=R.simulate(c,[ev(250)],opts);assert.equal(x.trades.length,0);assert.equal(x.skips["Waiting for next session"],1);
x=R.simulate(c,[ev(220)],{...opts,regime:"bearish"});assert(!x.trades.length);assert.equal(x.skips["Regime excluded"],1);
x=R.simulate(c,[ev(220)],{...opts,to:dates[221]});assert.equal(x.open.length,1);assert.equal(x.closed,0);
const recorded=R.recorded([{id:"arch",strategy:4,kind:"BREAKOUT",stockKey:keys[0],symbol:"STOCK0",time:dates[220]+"T10:00:00+05:30",firstSeenAt:dates[222]+"T03:00:00Z"}],c.assets);
assert.equal(recorded[0].date,dates[222]);assert.equal(R.simulate(c,recorded,opts).trades[0].entry,dates[223]);
const broken=make();broken.stocks[keys[0]].closes[222]=null;x=R.simulate(ctx(broken),[ev(220)],opts);assert(!x.complete);assert.equal(x.open[0].status,"Review");assert.equal(x.equity,null);assert.equal(x.drawdown,null);assert.equal(x.closed,0);
const action=make();action.stocks[keys[0]].closes=action.stocks[keys[0]].closes.map((v,i)=>i>=222?v/2:v);action.corporate_actions.events=[{isin:keys[0],symbol:"STOCK0",ex_date:dates[222],kind:"Split",factor:2}];x=R.simulate(ctx(action),[ev(220)],opts);assert.equal(x.open[0].status,"Review");
const corr=R.correlation(c,keys[0],keys[1],dates[250]);assert.equal(corr.n,60);assert(corr.value>.99);
const reconstructed=R.researchSignals(c);assert(reconstructed.events.some(e=>e.strategy===5));assert(reconstructed.known.breakout>0);
const screen=R.screen(c,dates[399]);assert.equal(screen.length,3);assert(screen.every(r=>r.high52===true&&r.breakout20===true&&r.ratio===1&&r.stage2===true));assert(screen.every(r=>r.sector==="Nifty Example"));
const folds=R.walkForward(c,Array.from({length:25},(_,i)=>ev(210+i*5)),{...opts,from:dates[200],to:dates[399],slots:1,hold:1,fee:0,slippage:0});
assert.equal(folds.length,3);assert(folds.some(f=>f.best));for(const f of folds){assert(f.trainTo<f.testFrom);assert.equal(f.candidates.length,9);if(f.test)assert(f.test.trades.every(t=>t.entry>=f.testFrom&&t.entry<=f.testTo))}
const report=REPORT.build(c.engine,{signalAnalytics:{schema:1,startedAt:dates[210],events:[]}});
assert.equal(report.rows.length,5);assert.equal(report.asOf,dates.at(-1));assert(report.rows.every(r=>r.entries===0));assert(report.rows.some(r=>Number.isFinite(r.nifty50)));
assert.throws(()=>R.options({stop:0}));
console.log("Research tests passed: next-close fills, causal regime, effective archive date, independent risk/cash accounting, pending, frozen missing/action holdings, screens, correlation, chronological optimization and periodic reporting.");
