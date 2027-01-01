/* Swing High Breakout — derived, completed-candle events; no order routing. */
(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory(require("./stockstory_engine"),require("./pullback_engine"));else root.StockStoryBreakout=factory(root.StockStoryEngine,root.StockStoryPullback)})(typeof globalThis!=="undefined"?globalThis:this,function(E,P){
"use strict";
const FRAMES=["hourly","daily","weekly","monthly"],PERIODS=["3M","6M","YTD"],WIDTHS=Array.from({length:10},(_,i)=>i+1),BUFFERS=[0,.5,1],START="2026-01-01",valid=E.validPrice,finite=Number.isFinite;
const stamp=(d,t="15:30")=>d+"T"+t+":00+05:30",day=t=>String(t||"").slice(0,10),mean=x=>x.reduce((a,b)=>a+b,0)/x.length;
const week=d=>{const dt=new Date(d+"T00:00:00Z");return E.shiftDays(d,-((dt.getUTCDay()+6)%7))};
const endOf=(d,frame)=>frame==="weekly"?E.shiftDays(week(d),4):frame==="monthly"?E.shiftDays(E.shiftMonths(d.slice(0,7)+"-01",1),-1):d;
function priceRow(c){if(!Array.isArray(c)||c.length<5)return null;const [open,high,low,close]=c.slice(1,5).map(Number),volume=c[5]!=null&&finite(Number(c[5]))&&Number(c[5])>=0?Number(c[5]):null;if(![open,high,low,close].every(valid)||high<Math.max(open,low,close)||low>Math.min(open,high,close))return null;return {open,high,low,close,volume}}
function dailyBars(raw,engine,key){
 const map=new Map(),pos=new Map(engine.dates.map((d,i)=>[d,i])),record=engine.history.stocks?.[key];
 for(const c of raw||[]){const d=day(c[0]),v=priceRow(c);if(!v||!E.dateOK(d)||d>engine.latest)continue;
   if(d>=engine.earliest){const i=pos.get(d),close=record?.closes?.[i];if(i===undefined||engine.coverage[d]?.stocks!=="ok"||!valid(close)||Math.abs(v.close-close)>Math.max(.06,close*.002))continue}
   map.set(d,{...v,day:d,time:stamp(d),openTime:stamp(d,"09:15")});
 }
 const bars=[...map.values()].sort((a,b)=>a.day.localeCompare(b.day));let segment=0;
 for(let i=0;i<bars.length;i++){const b=bars[i],a=bars[i-1];const pi=pos.get(b.day);b.cont=!!a&&!engine.actions?.between(key,a.day,b.day).length&&(pi===undefined||a.day<engine.earliest?E.dayDiff(a.day,b.day)<=5:engine.dates[pi-1]===a.day&&engine.covered(a.day,b.day));if(!b.cont)segment++;b.segment=segment}
 return bars;
}
function hourlyBars(raw,engine,asOf,key){
 const map=new Map();
 for(const c of raw||[]){const v=priceRow(c);if(!v)continue;const b=P.cleanBars([[c[0],v.open,v.close]],asOf)[0];if(b)map.set(b.time,{...v,day:b.day,slot:b.slot,time:b.end,openTime:b.time})}
 const bars=[...map.values()].sort((a,b)=>a.time.localeCompare(b.time)),pos=new Map(engine.dates.map((d,i)=>[d,i]));let segment=0;
 for(let i=0;i<bars.length;i++){const b=bars[i],a=bars[i-1],p=pos.get(b.day);b.cont=!!a&&(b.day===a.day?b.slot===a.slot+1:a.slot===6&&b.slot===0&&(p!==undefined?engine.dates[p-1]===a.day&&engine.covered(a.day,b.day):b.day>engine.latest&&a.day===engine.latest&&E.dayDiff(a.day,b.day)<=4));if(a&&key&&engine.actions?.between(key,a.day,b.day).length)b.cont=false;if(!b.cont)segment++;b.segment=segment}
 return bars;
}
function periodCutoff(d,frame){let cutoff=endOf(d,frame);while([0,6].includes(new Date(cutoff+"T00:00:00Z").getUTCDay()))cutoff=E.shiftDays(cutoff,-1);return cutoff}
function expectedPeriodDate(frame,engine,asOf){
 if(frame==="daily")return engine.latest;
 // A missing same-day index report is not proof of a market holiday. If a
 // holiday ends a week/month, wait for a subsequent verified trading session.
 for(let i=engine.dates.length-1;i>=0;i--){const d=engine.dates[i],cutoff=periodCutoff(d,frame);if(engine.latest>=cutoff&&day(asOf)>=cutoff&&Date.parse(asOf)>=Date.parse(stamp(cutoff))&&engine.covered(d,cutoff))return d}
 return null;
}
function aggregate(bars,frame,engine,asOf){
 const key=d=>frame==="weekly"?week(d):d.slice(0,7),groups=new Map(),pos=new Map(engine.dates.map((d,i)=>[d,i]));
 for(const b of bars){const k=key(b.day);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(b)}
 const out=[];let segment=0,prev=null;
 const keys=[...groups.keys()];
 for(let i=0;i<keys.length;i++){
   const k=keys[i],xs=groups.get(k),first=xs[0],last=xs.at(-1);
   const cutoff=periodCutoff(last.day,frame);
   // Once a subsequent period is present the preceding period is closed.
   // For the latest period require the verified NSE calendar through its end.
   const done=i<keys.length-1||engine.latest>=cutoff&&day(asOf)>=cutoff&&Date.parse(asOf)>=Date.parse(stamp(cutoff))&&engine.covered(last.day,cutoff);
   const start=frame==="weekly"?k:k+"-01";
   let complete=xs.every(x=>x.segment===first.segment);
   if(first.day>=engine.earliest){
     const expected=engine.dates.filter(d=>d>=start&&d<=cutoff);complete=complete&&engine.covered(start,cutoff)&&expected.length===xs.length&&expected.every((d,j)=>d===xs[j].day);
   }else if(i===0)complete=false; // do not treat a partial first provider period as a complete candle
   if(!done||!complete){prev=null;continue}
   const adjacent=!!prev&&first.cont&&prev.last.day===bars[bars.indexOf(first)-1]?.day&&first.segment===prev.last.segment;
   if(!adjacent)segment++;
   const b={day:last.day,time:last.time,openTime:first.openTime,open:first.open,high:Math.max(...xs.map(x=>x.high)),low:Math.min(...xs.map(x=>x.low)),close:last.close,volume:xs.every(x=>finite(x.volume))?xs.reduce((s,x)=>s+x.volume,0):null,segment,cont:adjacent};
   const following=bars[bars.indexOf(last)+1];if(following?.cont)b.nextOpen=[following.openTime,following.open];out.push(b);prev={last};
 }
 return out;
}
const variant=(width,buffer)=>width+"|"+buffer;
function derive(bars,from=START,eligible=()=>true){
 const events=[],entries=[],entryIndex=new Map(),eventIndex=new Map(),variants={},levels={};
 const next=new Array(bars.length);let f=null;
 for(let i=bars.length-1;i>=0;i--){next[i]=bars[i].nextOpen||f;if(bars[i].cont)f=[bars[i].openTime,bars[i].open]}
 const avg=bars.map((b,i)=>{const a=bars.slice(Math.max(0,i-20),i);return a.length===20&&a.every(v=>v.segment===b.segment&&finite(v.volume))&&mean(a.map(v=>v.volume))>0?mean(a.map(v=>v.volume)):null});
 // Shared entry frontier holds first new return extrema for adjustable stops/targets.
 const entryId=i=>{
   if(entryIndex.has(i))return entryIndex.get(i);
   const open=bars[i].nextOpen||(bars[i+1]?.cont?[bars[i+1].openTime,bars[i+1].open]:null),frontier=[];
   if(open){let hi=0,lo=0;for(let j=i+1;j<bars.length;j++){const ret=(bars[j].close/open[1]-1)*100;if(ret>hi||ret<lo){frontier.push([bars[j].time,bars[j].close,...(next[j]||[null,null])]);hi=Math.max(hi,ret);lo=Math.min(lo,ret)}}}
   const idx=entries.length;entries.push({time:bars[i].time,open,frontier});entryIndex.set(i,idx);return idx;
 };
 function eventId(p,i,w,lower){
   const key=p+"|"+i;if(eventIndex.has(key)){const id=eventIndex.get(key);if(lower&&!events[id].lower.includes(w))events[id].lower.push(w);return id}
   const b=bars[i],pivot=bars[p],level=pivot.high;let fail=null,retest=null,retestBar=null,continuous=true;
   // Retest is a subsequent wick to the level (or up to 0.5% above), with close holding it.
   // A missing candle or corporate-action segment invalidates the retest path, not the legacy exit logic.
   // Failure is the first subsequent completed close below the unbuffered level.
   for(let j=i+1;j<bars.length;j++){const q=bars[j];continuous=continuous&&q.cont&&q.segment===b.segment;if(q.close<level){fail=[q.time,...(next[j]||[null,null])];break}if(!retest&&continuous&&q.low<=level*1.005&&q.close>=level){retest=q.time;retestBar={time:q.time,low:q.low,close:q.close,volume:q.volume,avg:avg[j]}}}
   const idx=events.length;events.push({pivot:pivot.time,level,time:b.time,price:b.close,volume:b.volume,avg:avg[i],lower:lower?[w]:[],entry:entryId(i),retest,retestBar,fail});eventIndex.set(key,idx);return idx;
 }
 for(const w of WIDTHS){
   let pivot=-1,prior=-1,confirmed=null,seg=null,fired=new Set();
   for(const buffer of BUFFERS)variants[variant(w,buffer)]=[];
   for(let i=0;i<bars.length;i++){
     const b=bars[i];if(b.segment!==seg){seg=b.segment;pivot=prior=-1;confirmed=null;fired=new Set()}
     const p=i-w,left=p-w;
     if(left>=0&&bars[left].segment===seg){const h=bars[p].high;let peak=true;for(let j=left;j<=i;j++)if(j!==p&&bars[j].high>=h){peak=false;break}if(peak){prior=pivot;pivot=p;confirmed=b.time;fired=new Set()}}
     if(pivot<0||!b.cont)continue;
     const lower=prior>=0&&bars[pivot].high<bars[prior].high;
     for(const buffer of BUFFERS){const threshold=bars[pivot].high*(1+buffer/100);if(!fired.has(buffer)&&bars[i-1].close<=threshold&&b.close>threshold){fired.add(buffer);if(day(b.time)>=from&&eligible(b.time))variants[variant(w,buffer)].push(eventId(pivot,i,w,lower))}}
   }
   if(pivot>=0)levels[w]={time:bars[pivot].time,confirmed,price:bars[pivot].high,lower:prior>=0&&bars[pivot].high<bars[prior].high};
 }
 const mark=bars.length?{time:bars.at(-1).time,price:bars.at(-1).close}:null;const rsi=bars.length?E.wilderRSI(bars.filter(b=>b.segment===bars.at(-1).segment).map(b=>b.close)):null;
 const ranges=[];for(const b of bars){if(!ranges.length||!b.cont)ranges.push([b.time,b.time,1]);else{const a=ranges.at(-1);a[1]=b.time;a[2]++}}
 return {first:bars[0]?.time||null,mark,rsi,barCount:bars.length,ranges,levels,events,entries,variants};
}
function leaders(engine,assets,period,anchor=engine.latest,customFrom="",customTo=anchor){
 if(!anchor)return {rows:[],total:assets.length,priced:0,error:"No NSE closing data"};
 const r=engine.range(period,anchor,customFrom,customTo);
 if(r.error||r.stockGap||r.indexGap)return {rows:[],total:assets.length,priced:0,error:r.error||"NSE ranking archive incomplete",range:r};
 const ranked=[];for(const a of assets){const c=a.record?.closes,x=E.returnPct(c?.[r.baseIndex],c?.[r.endIndex]);if(x!==null)ranked.push({...a,change:x})}
 const rows=engine.rankRows(ranked,"gain",20).rows.map((a,i)=>({...a,rank:i+1}));return {rows,total:assets.length,priced:ranked.length,range:r};
}
function ranker(engine,assets,period,customFrom="",customTo=engine.latest){
 const cache=new Map(),pos=new Map(engine.dates.map((x,i)=>[x,i]));
 return (timestamp,frame)=>{
   const d=day(timestamp);let anchor=engine.latestOnOrBefore(d);if(frame==="hourly"&&anchor===d)anchor=engine.dates[pos.get(d)-1];
   if(!anchor||period==="Custom"&&(anchor<=customFrom||anchor>customTo))return null;
   // If daily archive hasn't caught up, only use a verified immediately prior session.
   if(frame==="hourly"&&E.dayDiff(anchor,d)>4)return null;
   if(!cache.has(anchor)){const r=leaders(engine,assets,period,anchor,customFrom,anchor);cache.set(anchor,new Map(r.rows.map(x=>[x.key,{rank:x.rank,change:x.change,rankDate:anchor}])))}
   return cache.get(anchor);
 };
}
function plan(engine,config={}){
 const list=new Map(),scopes=["Nifty 200","Nifty 500"].map(name=>({assets:engine.members(engine.official.find(x=>x.label===name)||{kind:"official",stocks:[]}),periods:PERIODS}));
 if(Array.isArray(config.watch_symbols)&&config.watch_symbols.length)scopes.push({assets:engine.members(engine.watchGroup(config.watch_symbols.slice(0,500))),periods:PERIODS});
 const add=(a,d,current)=>{if(!/^IN[A-Z0-9]{10}$/.test(a.key))return;const old=list.get(a.key)||{key:a.key,symbol:a.label,company:a.company||"",first:d,last:d,current:false,rankDays:new Set()};old.rankDays.add(d);old.first=d<old.first?d:old.first;old.last=d>old.last?d:old.last;old.current=old.current||current;list.set(a.key,old)};
 const dates=engine.dates.filter(d=>d>=START);
 for(const scope of scopes)for(const period of scope.periods)for(const d of dates){for(const a of leaders(engine,scope.assets,period,d).rows)add(a,d,d===engine.latest)}
 for(const c of (Array.isArray(config.custom_ranges)?config.custom_ranges:[]).slice(0,12)){
   if(!c||!E.dateOK(c.from)||!E.dateOK(c.to)||c.from>=c.to||c.to>engine.latest)continue;const group=c.universe==="My Stocks"?engine.watchGroup(config.watch_symbols||[]):engine.official.find(g=>g.label===(c.universe==="Nifty 200"?"Nifty 200":"Nifty 500"));
   if(!group)continue;const assets=engine.members(group),end=engine.latestOnOrBefore(c.to);
   for(const d of dates.filter(d=>d>c.from&&d<=end))for(const a of leaders(engine,assets,"Custom",d,c.from,d).rows)add(a,d,d===end);
 }
 return [...list.values()].map(a=>({...a,rankDays:[...a.rankDays].sort()})).sort((a,b)=>Number(b.current)-Number(a.current)||b.last.localeCompare(a.last)||a.key.localeCompare(b.key));
}
// Use the original breakout-date eligibility, not the latest Top 20 membership.
 // This picks unresolved hourly setups from the previous verified, continuous
 // segment. A new intraday candle is then fetched even after rank rotation.
 function pendingRetestKeys(frames,engine,assets,opts={}){
  if(Array.isArray(opts.frames)&&!opts.frames.includes("hourly"))return new Set();
  const allowed=new Set(assets.map(a=>a.key)),width=opts.width??3,buffer=opts.buffer??0,volume=opts.volume??0,mode=opts.mode||"lower";
  const rankers=(opts.periods||PERIODS).map(period=>ranker(engine,assets,period));
  const result=new Set();
  for(const [key,f] of frames){
   if(!allowed.has(key)||!f?.mark||!f.ranges?.length)continue;
   const lastRange=f.ranges.at(-1);
   for(const idx of f.variants?.[variant(width,buffer)]||[]){
    const e=f.events?.[idx];if(!e||e.retest||e.fail||e.time<lastRange[0]||e.time>lastRange[1]||day(e.time)<START||mode==="lower"&&!e.lower?.includes(width))continue;
    const ratio=finite(e.volume)&&valid(e.avg)?e.volume/e.avg:null;
    if(volume>0&&(!finite(ratio)||ratio<volume))continue;
    if(engine.actions?.between(key,day(e.pivot),engine.latest||day(e.time)).length)continue;
    if(rankers.some(rank=>rank(e.time,"hourly")?.has(key))){result.add(key);break}
   }
  }
  return result;
 }
function signalRows(report,engine,assets,opts){
 const rank=ranker(engine,assets,opts.period,opts.customFrom,opts.customTo),allowed=new Set(assets.map(a=>a.key)),frames=opts.frame==="all"?FRAMES:[opts.frame],rows=[];
 for(const [key,record] of Object.entries(report.rows||{})){if(!allowed.has(key))continue;
   for(const frame of frames){const f=record.frames?.[frame];if(!f)continue;
     for(const idx of f.variants?.[variant(opts.width,opts.buffer)]||[]){const e=f.events[idx];if(!e||day(e.time)<opts.from||day(e.time)>opts.to||opts.mode==="lower"&&!e.lower.includes(opts.width))continue;
       const r=rank(e.time,frame)?.get(key);if(!r)continue;
       const ratio=finite(e.volume)&&valid(e.avg)?e.volume/e.avg:null;if(opts.volume>0&&(!finite(ratio)||ratio<opts.volume))continue;
       const actions=engine.actions,all=actions?.byKey.get(key)||[],signalDay=day(e.time),i=engine.dates.findLastIndex(d=>d<=signalDay),warm=engine.dates[Math.max(0,i-(frame==="monthly"?420:frame==="weekly"?105:frame==="daily"?20:4))]||signalDay;
       if(all.some(a=>a.ex_date>=warm&&a.ex_date<=signalDay)||actions?.between(key,day(e.pivot),signalDay).length)continue;
       const until=all.find(a=>a.ex_date>signalDay&&a.ex_date<=opts.to)?.ex_date||null,before=t=>!until||day(t)<until;
       const rawFill=f.entries[e.entry],fill=rawFill?{...rawFill,open:rawFill.open&&before(rawFill.open[0])?rawFill.open:null,frontier:(rawFill.frontier||[]).filter(x=>before(x[0])).map(x=>[x[0],x[1],x[2]&&before(x[2])?x[2]:null,x[2]&&before(x[2])?x[3]:null])}:null;
       const fail=e.fail&&before(e.fail[0])?[e.fail[0],e.fail[1]&&before(e.fail[1])?e.fail[1]:null,e.fail[1]&&before(e.fail[1])?e.fail[2]:null]:null;
       rows.push({...e,key,symbol:record.symbol,company:record.company,frame,ratio,rank:r.rank,change:r.change,rankDate:r.rankDate,fill,mark:f.mark&&before(f.mark.time)?f.mark:null,fail,retest:e.retest&&before(e.retest)?e.retest:null,retestBar:e.retestBar&&e.retestBar.time===e.retest&&before(e.retest)?e.retestBar:null,actionBoundary:until});
     }
   }
 }
 return rows.sort((a,b)=>b.time.localeCompare(a.time)||a.rank-b.rank||a.key.localeCompare(b.key));
}
function visibleState(e,to){const end=to+"T23:59:59+05:30";return e.fail?.[0]<=end?"Failed":e.retest&&e.retest<=end?"Retested":"Breakout"}
function simulate(rows,engine,opts,frame){
 const selected=rows.filter(r=>r.frame===frame),end=opts.to+"T23:59:59+05:30",cash0=opts.capital,fee=opts.fee/100,positions=new Map(),trades=[],orders=[],months=new Map();let cash=cash0,skipped=0,noFill=0,signals=0,fees=0;
 const month=t=>{const k=day(t).slice(0,7);if(!months.has(k))months.set(k,{month:k,signals:0,buys:0,sells:0,net:0});return months.get(k)};
 for(const e of selected){signals++;month(e.time).signals++;const open=e.fill?.open;if(!open||open[0]>end){noFill++;continue}orders.push({e,open})}
 orders.sort((a,b)=>a.open[0].localeCompare(b.open[0])||a.e.rank-b.e.rank||a.e.key.localeCompare(b.e.key));
 function exitFor(e,open){
   let result=null;
   for(const f of e.fill.frontier||[]){if(f[0]>end)break;const ret=(f[1]/open[1]-1)*100;if(opts.stop>0&&ret<=-opts.stop+1e-9||opts.target>0&&ret>=opts.target-1e-9){result={time:f[0],fill:f[2]&&f[2]<=end?[f[2],f[3]]:null,reason:ret<0?"Stop loss":"Target"};break}}
   if(opts.failExit&&e.fail&&e.fail[0]<=end&&(!result||e.fail[0]<result.time))result={time:e.fail[0],fill:e.fail[1]&&e.fail[1]<=end?[e.fail[1],e.fail[2]]:null,reason:"Failed breakout"};
   return result;
 }
 function flush(until){const due=[...positions.values()].filter(t=>t.exit?.fill&&t.exit.fill[0]<=until).sort((a,b)=>a.exit.fill[0].localeCompare(b.exit.fill[0])||a.key.localeCompare(b.key));for(const t of due){const [exitTime,exitPrice]=t.exit.fill,proceeds=t.qty*exitPrice,exitFee=proceeds*fee,net=proceeds-t.qty*t.price-t.entryFee-exitFee;cash+=proceeds-exitFee;fees+=exitFee;positions.delete(t.key);trades.push({...t,exitTime,exitPrice,net,status:"Closed",reason:t.exit.reason,ret:net/(t.qty*t.price+t.entryFee)*100});const m=month(exitTime);m.sells++;m.net+=net}}
 for(const {e,open} of orders){flush(open[0]);const vacancies=opts.slots-positions.size,qty=vacancies>0&&!positions.has(e.key)?Math.floor(cash/vacancies/(open[1]*(1+fee))):0;if(qty<1){skipped++;continue}const entryFee=qty*open[1]*fee;cash-=qty*open[1]+entryFee;fees+=entryFee;month(open[0]).buys++;positions.set(e.key,{key:e.key,symbol:e.symbol,company:e.company,frame,signal:e.time,entry:open[0],price:open[1],qty,entryFee,exit:exitFor(e,open),mark:e.mark,actionBoundary:e.actionBoundary||null})}
 flush(end);
 const ix=engine.dates.indexOf(engine.latestOnOrBefore(opts.to)),markDate=engine.dates[ix];
 const open=[...positions.values()].map(t=>{let mark=null,time=null;const c=engine.history.stocks?.[t.key]?.closes?.[ix];if(valid(c)&&markDate>=day(t.entry)&&engine.coverage[markDate]?.stocks==="ok"){mark=c;time=stamp(markDate)}if(t.mark?.time<=end&&t.mark.time>=t.entry&&(!time||t.mark.time>time)){mark=t.mark.price;time=t.mark.time}if(t.actionBoundary){mark=null;time=null}const net=valid(mark)?t.qty*(mark-t.price)-t.entryFee:null;return {...t,status:t.actionBoundary?"Corporate action review":t.exit?"Exit pending":"Open",reason:t.actionBoundary?"Valuation withheld pending quantity reconciliation":t.exit?.reason||"",exitTime:null,exitPrice:null,markPrice:mark,markTime:time,net,ret:finite(net)?net/(t.qty*t.price+t.entryFee)*100:null}});
 const equity=open.every(t=>valid(t.markPrice))?cash+open.reduce((s,t)=>s+t.qty*t.markPrice,0):null,realized=trades.reduce((s,t)=>s+t.net,0);
 return {frame,capital:cash0,equity,ret:finite(equity)?(equity/cash0-1)*100:null,cash,fees,signals,skipped,noFill,closed:trades.length,win:trades.length?100*trades.filter(t=>t.net>0).length/trades.length:null,realized,trades,open,monthly:[...months.values()].sort((a,b)=>a.month.localeCompare(b.month))};
}
return {FRAMES,PERIODS,WIDTHS,BUFFERS,START,variant,dailyBars,hourlyBars,aggregate,expectedPeriodDate,derive,leaders,ranker,plan,pendingRetestKeys,signalRows,visibleState,simulate};
});
