/* Stock Story — data and calculation engine, independent of the browser. */
(function(root,factory){const api=factory(typeof module==="object"&&module.exports?require("./corporate_actions_engine"):root.StockStoryCorporateActions);if(typeof module==="object"&&module.exports)module.exports=api;else root.StockStoryEngine=api;})(typeof globalThis!=="undefined"?globalThis:this,function(CA){
"use strict";
const PERIODS=[["1D","Daily"],["1W","Weekly"],["1M","Monthly"],["3M","3 Months"],["6M","6 Months"],["1Y","Yearly"],["YTD","YTD"],["Custom","Custom"]];
const DASHBOARD_PERIODS=["1W","1M","3M","6M","YTD","1Y"];
const nrm=s=>String(s??"").trim().toUpperCase();
const validSymbol=s=>/^[A-Z0-9][A-Z0-9&._-]{0,39}$/.test(s);
const validPrice=v=>typeof v==="number"&&Number.isFinite(v)&&v>0;
const iso=d=>d.toISOString().slice(0,10);
function dateOK(s){return typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&iso(new Date(s+"T00:00:00Z"))===s}
function shiftDays(s,n){const d=new Date(s+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return iso(d)}
function shiftMonths(s,n){const d=new Date(s+"T00:00:00Z"),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+n);d.setUTCDate(Math.min(day,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));return iso(d)}
function dayDiff(a,b){return Math.round((Date.parse(b+"T00:00:00Z")-Date.parse(a+"T00:00:00Z"))/86400000)}
function returnPct(base,end){if(!validPrice(base)||!validPrice(end))return null;const p=(end/base-1)*100;return Math.abs(p)<1e-10?0:p}
function compare(a,b,direction){return direction==="low"?a.change-b.change||a.label.localeCompare(b.label):b.change-a.change||a.label.localeCompare(b.label)}
// Wilder RSI: seed with the arithmetic mean of the first 14 changes,
 // then apply Wilder smoothing. A missing observation starts a new segment.
 function wilderRSI(closes,period=14){
   let previous=null,gain=0,loss=0,count=0;
   for(const close of closes){
     if(!validPrice(close)){previous=null;gain=loss=count=0;continue}
     if(previous===null){previous=close;continue}
     const diff=close-previous,up=Math.max(diff,0),down=Math.max(-diff,0);previous=close;
     if(count<period){gain+=up;loss+=down;count++;if(count===period){gain/=period;loss/=period}}
     else {gain=(gain*(period-1)+up)/period;loss=(loss*(period-1)+down)/period}
   }
   if(count<period)return null;
   if(loss===0)return gain===0?50:100;
   return 100-100/(1+gain/loss);
 }
 const INDICATOR_PERIODS=["1M","3M","6M"];
 const RSI_PERIODS=["daily","weekly","monthly"];
function createEngine(snapshot,history){
 const official=(snapshot.indices||[]).map(i=>({...i,kind:"official",label:i.name,key:i.id})),dates=history.dates||[],datePos=new Map(dates.map((d,i)=>[d,i])),coverage=history.coverage||{},stockPrices=history.stocks||{},indexPrices=history.indices||{},latest=dates.at(-1)||null,earliest=dates[0]||null;
 const actions=CA.audit(history);
 const indexMap=new Map(official.map(i=>[i.id,i])),symbolMap=new Map(),aliasMap=new Map(),memberMaster=new Map();
 for(const [id,p] of Object.entries(stockPrices)){
   const sym=nrm(p.symbol);if(sym){const keys=symbolMap.get(sym)||[];keys.push(id);symbolMap.set(sym,keys)}
   for(const alt of p.aliases||[]){const a=nrm(alt),keys=aliasMap.get(a)||[];if(!keys.includes(id))keys.push(id);aliasMap.set(a,keys)}
 }
 for(const i of official)for(const s of i.stocks||[]){
   const sym=nrm(s.symbol);if(!validSymbol(sym))continue;
   const prior=memberMaster.get(sym)||new Map(),id=s.isin||"";
   if(!prior.has(id)||(!prior.get(id).company&&s.company))prior.set(id,s);memberMaster.set(sym,prior)
 }
 function resolveStock(s){const isin=nrm(s.isin);if(isin)return stockPrices[isin]?isin:null;
   const sym=nrm(s.symbol),exact=symbolMap.get(sym)||[],aliases=aliasMap.get(sym)||[];
   return exact.length===1?exact[0]:!exact.length&&aliases.length===1?aliases[0]:null}
 function personalStock(symbol){const sym=nrm(symbol),candidates=memberMaster.get(sym),known=candidates?[...candidates.values()].filter(s=>s.isin):[];return known.length===1?known[0]:{symbol:sym,company:known[0]?.company||"",isin:""}}
 function stockAsset(s){const symbol=nrm(s.symbol);if(!validSymbol(symbol))return null;const id=resolveStock(s),record=id?stockPrices[id]:null,key=id||nrm(s.isin)||symbol;return {key,label:symbol,kind:"stock",company:s.company||record?.company||"",isin:s.isin||record?.isin||"",record}}
 function members(group){const source=group.kind==="official"?(group.stocks||[]):(group.symbols||[]).map(personalStock),map=new Map();for(const s of source){const a=stockAsset(s);if(a&&!map.has(a.key))map.set(a.key,a)}return [...map.values()]}
 function customGroups(config){return (config||[]).filter(g=>g&&typeof g.name==="string"&&g.name.trim()&&Array.isArray(g.symbols)&&typeof g.id==="string").map(g=>({key:"mine:"+g.id,id:"mine:"+g.id,kind:"custom",category:"My Sectors",label:g.name.trim(),symbols:[...new Set(g.symbols.map(nrm).filter(validSymbol))]}))}
 function watchGroup(config){return {key:"mine:watchlist",id:"mine:watchlist",kind:"custom",category:"My Stocks",label:"My Stocks",symbols:[...new Set((config||[]).map(r=>nrm(typeof r==="string"?r:r?.symbol)).filter(validSymbol))]}}
 function latestOnOrBefore(s){let lo=0,hi=dates.length-1,best=-1;while(lo<=hi){const m=(lo+hi)>>1;if(dates[m]<=s){best=m;lo=m+1}else hi=m-1}return best<0?null:dates[best]}
 function covered(a,b){if(!dateOK(a)||!dateOK(b)||a>b)return false;for(let d=b,n=0;d>=a&&n<5000;n++,d=shiftDays(d,-1)){const state=coverage[d]?.index;if(state!=="ok"&&state!=="missing")return false;if(state==="ok"&&!datePos.has(d))return false;if(d===a)return true}return false}
 function boundary(target){if(!dateOK(target))return {error:"Enter valid comparison dates."};if(!latest||target>latest)return {error:"Date exceeds the latest archived market session."};const actual=latestOnOrBefore(target);if(!actual)return {error:"No loaded trading session on or before "+target+"."};if(!covered(actual,target))return {error:"Archive coverage is incomplete around "+target+". Update Prices to retry."};return {date:actual}}
 function range(period,endAnchor=latest,customFrom="",customTo=""){
   if(!latest)return {error:"No historical closing prices loaded. Update Prices first."};
   if(!PERIODS.some(p=>p[0]===period))return {error:"Invalid period."};
   let endTarget=period==="Custom"?customTo:endAnchor,baseTarget,base,end;
   const endResolved=boundary(endTarget);if(endResolved.error)return endResolved;end=endResolved.date;
   if(period==="Custom"){
     if(!dateOK(customFrom)||customFrom>=customTo)return {error:"Choose a start date before the end date."};baseTarget=customFrom;
   }else if(period==="1D"||period==="1W"){
     const offset=period==="1D"?1:5,pos=datePos.get(end)-offset;if(pos<0)return {error:"Not enough historical trading sessions."};baseTarget=dates[pos];if(!covered(baseTarget,end))return {error:"An unresolved archive gap exists in this trading-session period. Update Prices to retry."};
   }else if(period==="YTD"){baseTarget=String(Number(end.slice(0,4))-1)+"-12-31"}
   else baseTarget=shiftMonths(end,-({"1M":1,"3M":3,"6M":6,"1Y":12}[period]));
   const resolved=boundary(baseTarget);if(resolved.error)return resolved;base=resolved.date;
   if(base>=end)return {error:"Both dates resolve to the same NSE trading session. Widen the range."};
   const baseIndex=datePos.get(base),endIndex=datePos.get(end);
   return {period,base,end,baseTarget,endTarget,baseIndex,endIndex,dates:dates.slice(baseIndex,endIndex+1),indexGap:!covered(base,end),stockGap:dates.slice(baseIndex,endIndex+1).some(d=>coverage[d]?.stocks!=="ok")}
 }
 function assetReturn(asset,r){if(!asset||r.error)return null;const base=asset.record?.closes?.[r.baseIndex],end=asset.record?.closes?.[r.endIndex],change=actions.returns(asset.key,r.baseIndex,r.endIndex);return change===null?null:{...asset,base,end,change}}
 function stockRanking(group,r){const assets=members(group),priced=[],missing=[];for(const asset of assets){const data=assetReturn(asset,r);if(data)priced.push(data);else missing.push(asset)}return {assets,priced,missing,total:assets.length}}
 function rankRows(priced,mode="high",limit=10){const filtered=priced.filter(x=>mode==="gain"?x.change>0:mode==="loss"?x.change<0:true).sort((a,b)=>compare(a,b,mode==="low"||mode==="loss"?"low":"high"));return {rows:filtered.slice(0,limit==="all"?Infinity:Math.max(0,Number(limit)||10)),matching:filtered.length}}
 function groupResult(group,r){
   if(!group||r.error)return null;
   if(group.kind==="official"){const rec=indexPrices[group.key],base=rec?.closes?.[r.baseIndex],end=rec?.closes?.[r.endIndex],change=returnPct(base,end);return change===null?null:{...group,base,end,change,total:members(group).length,method:"Official NSE index close",record:rec}}
   const {priced,total}=stockRanking(group,r);if(!priced.length)return null;const change=priced.reduce((n,x)=>n+x.change,0)/priced.length;return {...group,base:100,end:100+change,change,total,priced:priced.length,cohort:priced,method:"Equal-weighted member return"}
 }
 function groupSeries(result,r){
   if(!result)return [];
   if(result.kind==="official")return r.dates.map((_,j)=>returnPct(result.base,result.record?.closes?.[r.baseIndex+j]));
   // Use the exact same fixed endpoint-valid cohort throughout the chart.
   return r.dates.map((_,j)=>{const vals=result.cohort.map(x=>actions.returns(x.key,r.baseIndex,r.baseIndex+j));return vals.some(v=>v===null)?null:vals.reduce((a,v)=>a+v,0)/vals.length})
 }
 function stockSeries(x,r){return r.dates.map((_,j)=>actions.returns(x.key,r.baseIndex,r.baseIndex+j))}
 function strength(groups,r,mode="high",limit=10){const priced=[],missing=[];for(const g of groups){const row=groupResult(g,r);if(row)priced.push(row);else missing.push(g)}return {...rankRows(priced,mode,limit),priced,missing,total:groups.length}}
 const benchmark50=official.find(i=>nrm(i.name)==="NIFTY 50"),benchmark500=official.find(i=>nrm(i.name)==="NIFTY 500");
 // Use the final *market session* of each calendar period, never the last
 // available stock price when that security is missing on the final session.
 // The current week/month is included as a live, incomplete candle.
 const rsiCache=new Map(),rsiPlans=new Map();
 function rsiPlan(frame,end){
   const planKey=frame+"|"+end;if(rsiPlans.has(planKey))return rsiPlans.get(planKey);
   const endPos=datePos.get(end);if(endPos===undefined)return [];
   const bucket=d=>frame==="daily"?d:frame==="monthly"?d.slice(0,7):shiftDays(d,-((new Date(d+"T00:00:00Z").getUTCDay()+6)%7));
   const positions=[];
   for(let j=0;j<=endPos;j++){
     if(j===endPos||bucket(dates[j])!==bucket(dates[j+1]))positions.push(j);
   }
   const plan=positions.map((pos,k)=>({pos,date:dates[pos],breakBefore:k>0&&!covered(dates[positions[k-1]],dates[pos])||coverage[dates[pos]]?.stocks!=="ok"}));
   if(rsiPlans.size>180)rsiPlans.clear();rsiPlans.set(planKey,plan);return plan;
 }
 function stockRSI(asset,frame,end=latest){
   if(!asset?.record||!RSI_PERIODS.includes(frame)||!datePos.has(end))return {value:null,bars:0};
   const key=asset.key+"|"+frame+"|"+end;if(rsiCache.has(key))return rsiCache.get(key);
   const closes=[];let bars=0;
   for(const item of rsiPlan(frame,end)){
     if(item.breakBefore){closes.push(null);bars=0}
     const close=coverage[item.date]?.stocks==="ok"?actions.price(asset.key,item.pos,end):null;
     closes.push(close);bars=validPrice(close)?bars+1:0;
   }
   const result={value:wilderRSI(closes),bars};if(rsiCache.size>30000)rsiCache.clear();rsiCache.set(key,result);return result;
 }
 // Reconstruct the evolving monthly candle at EVERY archived market close
 // without using a future month-end price. Only a completed month advances
 // Wilder's monthly sequence; daily closes within a month replace its last bar.
 // A crossing requires two consecutive known market-session RSI values.
 function monthlyRSIStrategy(assets,anchor=latest,threshold=70,includeTimeline=false){
   const resolved=boundary(anchor),end=resolved.date||null;
   const source=[...new Map((assets||[]).filter(a=>a&&a.key).map(a=>[a.key,a])).values()];
   if(resolved.error)return {rows:[],total:source.length,qualified:0,asOf:end,error:resolved.error};
   const endPos=datePos.get(end),plan=[];let monthGap=false;
   for(let j=0;j<=endPos;j++){
     const date=dates[j],newMonth=j>0&&date.slice(0,7)!==dates[j-1].slice(0,7);
     const adjacent=j>0&&covered(dates[j-1],date);
     if(newMonth)monthGap=false;
     if(j>0&&!adjacent)monthGap=true;
     plan.push({date,newMonth,adjacent,breakBefore:monthGap,valid:coverage[date]?.stocks==="ok"});
   }
   const rows=source.map(asset=>{
     const prices=asset.record?.closes||[],finished=[],timeline=[];let lastClose=null,lastBreak=false,previousRSI=null,current=null,crossDate=null,crossRSI=null,crossPos=null,prior=null;
     for(let j=0;j<plan.length;j++){
       const item=plan[j];
       const changes=j?actions.between(asset.key,plan[j-1].date,item.date):[];
       const factor=changes.filter(e=>e.status==="Adjusted").reduce((n,e)=>n*e.factor,1);
       if(factor!==1){for(let k=0;k<finished.length;k++)if(validPrice(finished[k]))finished[k]/=factor;if(validPrice(lastClose))lastClose/=factor}
       if(changes.some(e=>e.status!=="Adjusted")){finished.length=0;lastClose=null;previousRSI=null;crossDate=null;crossRSI=null;crossPos=null;}
       if(item.newMonth){
         if(lastBreak)finished.push(null);
         finished.push(lastClose);
       }
       lastClose=item.valid&&validPrice(prices[j])?prices[j]:null;
       lastBreak=item.breakBefore||!item.valid;
       // Missing month-end closes reset Wilder's series, as in stockRSI.
       current=wilderRSI(lastBreak?[...finished,null,lastClose]:[...finished,lastClose]);
       prior=item.adjacent?previousRSI:null;
       if(current===null||current<=threshold||prior===null){
         crossDate=null;crossRSI=null;crossPos=null;
       } else if(prior<=threshold){
         crossDate=item.date;crossRSI=current;crossPos=j;
       }
       previousRSI=current;
       if(includeTimeline)timeline.push({date:item.date,rsi:current,crossDate});
     }
     return {...asset,monthlyRSI:current,previousRSI:prior,crossDate,crossRSI,
       sessionsAbove:crossPos===null?null:endPos-crossPos+1,
       crossedToday:crossDate===end,...(includeTimeline?{timeline}:{}),close:plan[endPos]?.valid&&validPrice(prices[endPos])?prices[endPos]:null};
   });
   return {rows,total:source.length,qualified:rows.filter(r=>Number.isFinite(r.monthlyRSI)).length,asOf:end,threshold,error:null};
 }
 // Same endpoint return convention as the existing ranking summary (pp).
 // Technical overview defaults to latest close; a historical end uses only data known on that date.
 function stockIndicators(group,anchor=latest,assets=members(group)){
   const resolved=boundary(anchor),end=resolved.date||null;
   const ranges=INDICATOR_PERIODS.map(period=>end?range(period,end):{error:resolved.error});
   const benchmarks=[benchmark50,benchmark500,group].map(g=>ranges.map(r=>groupResult(g,r)));
   const rows=assets.map(asset=>{
     const returns=ranges.map(r=>assetReturn(asset,r)?.change??null);
     const relative=benchmarks.flatMap(b=>b.map((result,i)=>result&&returns[i]!==null?returns[i]-result.change:null));
     const rsi=RSI_PERIODS.map(frame=>stockRSI(asset,frame,end));
     return {...asset,returns,relative,rsi};
   });
   return {rows,ranges,benchmarks,asOf:end,error:resolved.error};
 }

 // Compare the selected session against exactly the preceding 20 market
 // sessions, not 20 available observations or including the selected day.
 const volumePos=new Map((history.volume_dates||[]).map((d,i)=>[d,i]));
 const validVolume=v=>Number.isSafeInteger(v)&&v>=0;
 function volumeScan(assets,anchor=latest){
   const resolved=boundary(anchor),end=resolved.date||null,ep=datePos.get(end);
   const source=[...new Map((assets||[]).filter(a=>a&&a.key).map(a=>[a.key,a])).values()];
   if(resolved.error)return {rows:[],total:source.length,qualified:0,asOf:end,error:resolved.error};
   if(ep<20)return {rows:[],total:source.length,qualified:0,asOf:end,error:"At least 21 archived market sessions are required."};
   const previous=dates.slice(ep-20,ep),base=previous[0];
   if(!covered(base,end))return {rows:[],total:source.length,qualified:0,asOf:end,base,error:"An archive gap affects the preceding 20 sessions. Update Prices to retry."};
   const seq=[...previous,end],availableSessions=seq.filter(d=>volumePos.has(d)&&coverage[d]?.volume==="ok").length;
   const rows=source.map(asset=>{
     const data=history.volumes?.[asset.key]||[];
     const values=seq.map(d=>coverage[d]?.volume==="ok"?data[volumePos.get(d)]:null);
     const current=validVolume(values[20])?values[20]:null;
     const count=values.slice(0,20).filter(validVolume).length;
     const average=count===20&&!actions.review(asset.key,seq[0],end)?values.slice(0,20).reduce((a,b,i)=>a+b*actions.factor(asset.key,seq[i],end),0)/20:null;
     const ratio=current!==null&&average!==null&&average>0?current/average:null;
     const change=actions.returns(asset.key,ep-1,ep);
     return {...asset,current,average,ratio,count,change};
   });
   const qualified=rows.filter(r=>Number.isFinite(r.ratio)).length;
   return {rows,total:source.length,qualified,asOf:end,base,lastBase:previous[19],availableSessions,error:null};
 }

 // Dashboard groups, benchmarks and their stock leaders all use the same
 // period endpoints. Technical indicators use the resolved end session.
 function dashboardSummary(groups,anchor=latest,groupLimit=5,stockLimit=5,period="1W",customFrom=""){
   const r=period==="Custom"?range(period,null,customFrom,anchor):[...DASHBOARD_PERIODS,"1D"].includes(period)?range(period,anchor):{error:"Invalid dashboard period."};
   if(r.error)return {range:r,groups:[],ranked:null,benchmark50:null,benchmark500:null};
   const ranked=strength(groups,r,"high",groupLimit);
   const b50=groupResult(benchmark50,r),b500=groupResult(benchmark500,r);
   const leaders=ranked.rows.map(g=>{
     if(stockLimit===0)return {group:g,relative50:b50?g.change-b50.change:null,stocks:[]};
     const stocks=stockRanking(g,r),top=rankRows(stocks.priced,"high",stockLimit).rows;
     const technical=stockIndicators(g,r.end,top);
     return {group:g,relative50:b50?g.change-b50.change:null,stocks:technical.rows,priced:stocks.priced.length,total:stocks.total};
   });
   return {range:r,groups:leaders,ranked,benchmark50:b50,benchmark500:b500};
 }

 // The previous period ends at the current base. Forwards step by the same
 // nominal period (YTD uses calendar-year boundaries), capped at latest data.
 // The UI separately remembers exact dates visited with Previous.
 function dashboardAdjacent(period,anchor,direction){
   if(![...DASHBOARD_PERIODS,"1D"].includes(period)||!dateOK(anchor)||!latest||anchor<earliest||anchor>latest)return null;
   const end=latestOnOrBefore(anchor);if(!end)return null;
   let target;
   if(direction<0){
     const current=range(period,anchor);if(current.error)return null;
     target=current.base;
   }else{
     if(end>=latest)return null;
     if(period==="1W"||period==="1D")target=dates[Math.min(dates.length-1,datePos.get(end)+(period==="1D"?1:5))];
     else if(period==="YTD")target=String(Number(end.slice(0,4))+1)+"-12-31";
     else target=shiftMonths(end,{"1M":1,"3M":3,"6M":6,"1Y":12}[period]);
     target=latestOnOrBefore(target>latest?latest:target);
   }
   if(!target||target===end||range(period,target).error)return null;
   return target;
 }

 // Historical ranking uses the same current constituent universe at every
 // session. It never uses future prices, and keeps missing ranks as null.
 const HISTORY_WINDOWS=["10D","30D","3M","6M","1Y"];
 function historyWindow(window,anchor=latest){
   const b=boundary(anchor);if(b.error)return b;
   if(!HISTORY_WINDOWS.includes(window))return {error:"Invalid history window."};
   const end=b.date,last=datePos.get(end);
   let start=0,target=null,short=false;
   if(window==="10D"||window==="30D"){
     const n=window==="10D"?10:30;start=Math.max(0,last-n+1);short=last+1<n;
   }else{
     target=shiftMonths(end,-({"3M":3,"6M":6,"1Y":12}[window]));
     start=dates.findIndex(d=>d>=target);start=Math.max(0,start);short=earliest>target;
   }
   return {start:dates[start],end,dates:dates.slice(start,last+1),short,target};
 }
 function uniqueMembers(groups){
   const unique=new Map();for(const g of groups)for(const a of members(g))if(!unique.has(a.key))unique.set(a.key,a);
   return [...unique.values()];
 }
 function historicalRanking({assets=[],mode="stocks",window="3M",rankingPeriod="1M",anchor=latest,topN=10}={}){
   const w=historyWindow(window,anchor);if(w.error)return {error:w.error,window:w,rows:[],sessions:[],validSessions:0};
   if(!PERIODS.some(p=>p[0]===rankingPeriod&&p[0]!=="Custom"))return {error:"Invalid ranking period.",window:w,rows:[],sessions:[],validSessions:0};
   topN=Math.max(1,Math.min(100,Math.floor(Number(topN)||10)));
   const items=[...new Map(assets.filter(a=>a&&a.key).map(a=>[a.key,a])).values()];
   const customMembers=new Map();
   if(mode==="groups")for(const a of items)if(a.kind!=="official")customMembers.set(a.key,members(a));
   const rows=items.map(a=>({key:a.key,label:a.label,company:a.company||"",isin:a.isin||"",kind:a.kind,category:a.category||"",ranks:Array(w.dates.length).fill(null),returns:Array(w.dates.length).fill(null),appearances:0,eligible:0,rankSum:0,bestRank:null,streak:0,longestStreak:0,lastTop:null}));
   const sessions=[];let validSessions=0;
   for(let j=0;j<w.dates.length;j++){
     const date=w.dates[j],r=range(rankingPeriod,date),ranked=[];
     if(!r.error){
       for(let k=0;k<items.length;k++){
         const a=items[k];let change=null;
         if(mode==="groups"){
           if(a.kind==="official"){const c=indexPrices[a.key]?.closes;change=returnPct(c?.[r.baseIndex],c?.[r.endIndex])}
           else {let sum=0,n=0;for(const stock of customMembers.get(a.key)||[]){const v=actions.returns(stock.key,r.baseIndex,r.endIndex);if(v!==null){sum+=v;n++}}if(n)change=sum/n}
         }else{change=actions.returns(a.key,r.baseIndex,r.endIndex)}
         if(change!==null)ranked.push({k,label:a.label,key:a.key,change});
       }
     }
     ranked.sort((a,b)=>b.change-a.change||a.label.localeCompare(b.label)||a.key.localeCompare(b.key));
     if(ranked.length)validSessions++;
     const top=ranked.slice(0,topN);sessions.push({date,base:r.base||null,priced:ranked.length,error:r.error||(!ranked.length?"No assets with valid endpoint prices.":null),leaders:top.map((a,i)=>({key:a.key,label:a.label,rank:i+1,change:a.change}))});
     for(const row of rows)if(j===0||!Number.isFinite(row.ranks[j-1])||row.ranks[j-1]>topN)row.streak=0;
     for(let i=0;i<ranked.length;i++){
       const a=ranked[i],row=rows[a.k],rank=i+1;row.ranks[j]=rank;row.returns[j]=a.change;row.eligible++;row.rankSum+=rank;row.bestRank=row.bestRank===null?rank:Math.min(row.bestRank,rank);
       if(rank<=topN){row.appearances++;row.streak++;row.longestStreak=Math.max(row.longestStreak,row.streak);row.lastTop=date}
       else row.streak=0;
     }
     // An unavailable comparison or missing security breaks a known streak.
     for(const row of rows)if(row.ranks[j]===null)row.streak=0;
   }
   for(const row of rows){
     row.consistency=validSessions?100*row.appearances/validSessions:null;
     row.averageRank=row.eligible?row.rankSum/row.eligible:null;
     row.latestRank=row.ranks.at(-1)??null;row.latestReturn=row.returns.at(-1)??null;
     row.currentStreak=row.streak;delete row.rankSum;delete row.streak;
   }
   rows.sort((a,b)=>b.appearances-a.appearances||(a.averageRank??Infinity)-(b.averageRank??Infinity)||a.label.localeCompare(b.label)||a.key.localeCompare(b.key));
   return {window:w,rows,sessions,validSessions,topN,rankingPeriod,mode,eligibleAssets:rows.filter(r=>r.eligible>0).length,leaders:rows.filter(r=>r.appearances>0).length};
 }

 return {official,indexMap,dates,latest,earliest,coverage,history,snapshot,actions,benchmark50,benchmark500,resolveStock,stockAsset,members,customGroups,watchGroup,range,stockRanking,rankRows,groupResult,groupSeries,stockSeries,strength,latestOnOrBefore,covered,stockIndicators,stockRSI,monthlyRSIStrategy,volumeScan,dashboardSummary,dashboardAdjacent,historyWindow,uniqueMembers,historicalRanking};
}
return {PERIODS,DASHBOARD_PERIODS,INDICATOR_PERIODS,RSI_PERIODS,wilderRSI,createEngine,returnPct,validPrice,shiftDays,shiftMonths,dayDiff,dateOK,validSymbol,nrm};
});
