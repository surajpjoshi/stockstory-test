/* Portfolio Lab — independent replay/report analysis. No order routing or network. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.StockStoryPortfolio=api})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const finite=Number.isFinite,positive=v=>finite(v)&&v>0,day=t=>String(t||"").slice(0,10),sum=(xs,k)=>xs.reduce((n,x)=>n+x[k],0);
const pct=(a,b)=>positive(a)&&finite(b)?100*(b/a-1):null;
function risk(trades,curve,initial,complete=true){
 const closed=trades.filter(t=>t.status==="Closed"&&finite(t.pnl)),n=closed.length,w=closed.filter(t=>t.pnl>0),l=closed.filter(t=>t.pnl<0);
 const gain=sum(w,"pnl"),loss=-sum(l,"pnl");
 let peak=initial,dd=0,missing=0,known=0;
 for(const r of curve){if(!finite(r.value)||r.value<0){missing++;continue}known++;peak=Math.max(peak,r.value);if(peak>0)dd=Math.min(dd,pct(peak,r.value))}
 return {closed:n,wins:w.length,losses:l.length,win:n?100*w.length/n:null,profitFactor:loss>0?gain/loss:null,noLosses:gain>0&&loss===0,avg:n?sum(closed,"pnl")/n:null,avgDays:n?closed.reduce((a,t)=>a+(Date.parse(day(t.exit))-Date.parse(day(t.entry)))/86400000,0)/n:null,
  best:n?Math.max(...closed.map(t=>t.pnl)):null,worst:n?Math.min(...closed.map(t=>t.pnl)):null,drawdown:complete&&known&&!missing?dd:null,observedDrawdown:known?dd:null,missing,known};
}
function momentum(report,p){
 const initial=report.capital,summary=p.summary||{},entry=new Map(),ledger=[];
 for(const t of p.trades||[]){
   const k=t.key+"|"+(t.entry||t.date);
   if(t.action==="BUY")entry.set(k,t);
   if(t.action==="SELL"){const b=entry.get(k);ledger.push({key:t.key,symbol:t.symbol,company:t.company,entry:t.entry,entryPrice:b?.price??null,exit:t.date,exitPrice:t.price,qty:t.qty,pnl:t.pnl,ret:t.return,fees:b&&finite(b.fee)&&finite(t.fee)?b.fee+t.fee:null,status:"Closed",reason:t.reason});entry.delete(k)}
 }
 for(const h of p.holdings||[]){const b=entry.get(h.key+"|"+h.entry);ledger.push({key:h.key,symbol:h.symbol,company:h.company,entry:h.entry,entryPrice:h.entry_price,qty:h.qty,exit:null,markDate:summary.as_of,mark:h.close,value:h.value,pnl:h.pnl,ret:h.return,fees:b?.fee??null,status:finite(h.value)?"Open":"Review",reason:finite(h.value)?"":"Valuation unavailable; verify corporate actions and price coverage"})}
 const curve=(p.equity||[]).map(e=>({date:e.date,value:finite(e.value)?e.value:null,benchmark:finite(e.benchmark)?e.benchmark:null}));
 const status=p.status||"unavailable",pending=status==="pending",metrics=risk(ledger,curve,initial,status!=="blocked"&&status!=="unavailable");
 // A pending paper portfolio has allocated capital but no measured performance.
 return {id:"momentum-"+p.variant,name:"Monthly Momentum · "+(p.variant==="filtered"?"200 DMA filter":"Basic"),strategy:"S2",universe:p.universe,initial,start:p.start,end:p.end,asOf:summary.as_of,status,note:p.warning||"",settings:"Published ₹"+Number(initial||0).toLocaleString("en-IN")+" · Top 5 / retain Top 10 · ₹20 crore turnover · "+(p.variant==="filtered"?"200 DMA filter":"no market filter"),
 equity:pending?null:summary.value,ret:pending?null:summary.return,cash:summary.cash,realized:pending?null:summary.realized,unrealized:pending?null:summary.unrealized,fees:pending?null:summary.fees,ledger,curve,metrics,
 months:(p.months||[]).map(m=>({month:m.month,status:m.status,opening:m.opening,closing:m.closing,ret:m.return,realized:m.realized,fees:m.fees,buys:m.buys,sells:m.sells,note:m.warning}))};
}
function replayLedger(p,kind,start,through,fee){
 const src=[...(p.trades||[]),...(p.open||[])],out=[];
 for(const t of src){
   const entry=t.entry,exit=kind==="pullback"?t.exit:t.exitTime,entryPrice=t.price,exitPrice=t.exitPrice,qty=t.qty;
   if(day(entry)<start||day(entry)>through)continue;
   if(!positive(entryPrice)||!Number.isInteger(qty)||qty<=0||!finite(t.entryFee)||t.entryFee<0)throw Error("Invalid replay fill");
   const closed=!!exit&&day(exit)<=through;
   if(closed&&!positive(exitPrice))throw Error("Invalid replay exit");
   const exitFee=closed?(kind==="pullback"&&finite(t.fees)?t.fees-t.entryFee:qty*exitPrice*fee/100):0;
   if(!finite(exitFee)||exitFee< -1e-7)throw Error("Invalid replay cost");
   const fees=t.entryFee+exitFee,pnl=closed?qty*(exitPrice-entryPrice)-fees:null;
   out.push({key:t.key,symbol:t.symbol,company:t.company,entry,entryPrice,exit:closed?exit:null,exitPrice:closed?exitPrice:null,qty,entryFee:t.entryFee,exitFee,fees,pnl,ret:closed?pct(qty*entryPrice+t.entryFee,qty*exitPrice-exitFee):null,status:closed?"Closed":"Open",reason:closed?t.reason||"":t.actionBoundary?"Corporate action quantity review":exit?"Exit after valuation cutoff":""});
 }
 return out;
}
function markReplay(ledger,initial,start,through,engine){
 const dates=engine.dates.filter(d=>d>=start&&d<=through),positions=new Map(),orders=[],curve=[],pos=new Map(engine.dates.map((d,i)=>[d,i]));
 for(const [i,t] of ledger.entries()){
   orders.push({i,time:t.entry,side:"buy",t});if(t.exit)orders.push({i,time:t.exit,side:"sell",t});
 }
 orders.sort((a,b)=>a.time.localeCompare(b.time)||(a.side===b.side?0:a.side==="sell"?-1:1)||a.i-b.i);
 let cash=initial,idx=0,last=null,realized=0,feeTotal=0;
 const mark=(t,d)=>{const c=engine.history.stocks?.[t.key]?.closes?.[pos.get(d)];return engine.coverage[d]?.stocks==="ok"&&positive(c)&&!engine.actions?.between(t.key,day(t.entry),d).length?c:null};
 for(const date of dates){
   let buys=0,sells=0,fees=0,net=0;
   while(idx<orders.length&&day(orders[idx].time)<=date){const o=orders[idx++],t=o.t;
     if(o.side==="buy"){cash-=t.qty*t.entryPrice+t.entryFee;positions.set(o.i,t);buys++;fees+=t.entryFee}
     else{cash+=t.qty*t.exitPrice-t.exitFee;positions.delete(o.i);sells++;fees+=t.exitFee;net+=t.pnl}
   }
   realized+=net;feeTotal+=fees;
   let value=cash,valid=true;
   for(const t of positions.values()){const c=mark(t,date);if(!positive(c)){valid=false;break}value+=t.qty*c}
   if(engine.coverage[date]?.index!=="ok"||engine.coverage[date]?.stocks!=="ok")valid=false;
   if(curve.length&&typeof engine.covered==="function"&&!engine.covered(curve.at(-1).date,date))valid=false;
   curve.push({date,value:valid?value:null,buys,sells,fees,realized:net,cash});last=date;
 }
 const holdings=[...positions.values()].map(t=>{const c=last?mark(t,last):null,value=positive(c)?t.qty*c:null,pnl=finite(value)?value-t.qty*t.entryPrice-t.entryFee:null;return {...t,mark:c,markDate:last,value,pnl,ret:finite(value)?pct(t.qty*t.entryPrice+t.entryFee,value):null,status:finite(value)?"Open":"Review",reason:finite(value)?t.reason:"Unverified daily close or corporate action; valuation withheld"}});
 const closed=ledger.filter(t=>t.exit&&last&&day(t.exit)<=last);
 const equity=curve.at(-1)?.value??null;
 return {curve,ledger:[...closed,...holdings],asOf:last,equity,cash:dates.length?cash:initial,realized:dates.length?realized:null,fees:dates.length?feeTotal:null,unrealized:finite(equity)?equity-cash-holdings.reduce((s,t)=>s+t.qty*t.entryPrice+t.entryFee,0):null};
}
function monthlyCurve(curve,initial,complete){
 const months=new Map();let previous=initial;
 for(const row of curve){
   const m=row.date.slice(0,7);if(!months.has(m))months.set(m,{month:m,opening:previous,closing:null,ret:null,realized:0,fees:0,buys:0,sells:0,missing:0,status:"partial"});
   const group=months.get(m);group.closing=row.value;group.realized+=row.realized;group.fees+=row.fees;group.buys+=row.buys;group.sells+=row.sells;if(!finite(row.value))group.missing++;previous=row.value;
 }
 const xs=[...months.values()];for(const [i,m] of xs.entries()){m.ret=pct(m.opening,m.closing);m.status=complete&&i<xs.length-1&&!m.missing&&finite(m.ret)?"complete":"partial";}
 return xs;
}
function replay(p,{id,name,strategy,universe,start,end,asOf,initial,fee,status,note,settings},engine,kind){
 if(!p||!asOf||asOf<start)return {id,name,strategy,universe,start,end,asOf:null,initial,status:status==="unavailable"?"unavailable":"pending",note,settings,ledger:[],curve:[],months:[],metrics:risk([],[],initial,false)};
 const ledger=replayLedger(p,kind,start,asOf,fee);
 // A closed fill crossing an identified capital event must never produce a
 // plausible-looking realized profit on unreconciled quantities.
 if(ledger.some(t=>t.exit&&engine.actions?.between(t.key,day(t.entry),day(t.exit)).length))throw Error("Unreconciled closed capital action");
 const result=markReplay(ledger,initial,start,asOf,engine);
 const metrics=risk(result.ledger,result.curve,initial,status==="ready"&&result.asOf===asOf);
 return {id,name,strategy,universe,start,end,initial,settings,status:status==="ready"&&metrics.missing===0&&finite(result.equity)? "ready":"partial",note,...result,ret:pct(initial,result.equity),months:monthlyCurve(result.curve,initial,status==="ready"),metrics,skipped:p.skipped,noFill:p.noFill};
}
function benchmark(portfolio,engine,name){
 const g=name==="Nifty 500"?engine.benchmark500:engine.benchmark50,key=g?.key,closes=engine.history.indices?.[key]?.closes||[],idx=new Map(engine.dates.map((d,i)=>[d,i]));
 const prior=[...engine.dates].reverse().find(d=>d<portfolio.start),base=closes[idx.get(prior)],priorValid=engine.coverage[prior]?.index==="ok"&&positive(base);
 const rows=portfolio.curve.map(r=>{
   const c=closes[idx.get(r.date)],server=portfolio.strategy==="S2"&&name==="Nifty 50"?r.benchmark:null;
   return {...r,return:pct(portfolio.initial,r.value),benchmarkReturn:positive(server)?pct(portfolio.initial,server):priorValid&&engine.coverage[r.date]?.index==="ok"&&positive(c)?pct(base,c):null};
 });
 const last=rows.at(-1);return {rows,value:last?.benchmarkReturn??null,excess:finite(portfolio.ret)&&finite(last?.benchmarkReturn)?portfolio.ret-last.benchmarkReturn:null,baseDate:priorValid?prior:null};
}
return {risk,momentum,replayLedger,markReplay,monthlyCurve,replay,benchmark};
});
