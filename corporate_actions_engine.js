/* Corporate-action audit. No network, no mutation of NSE archive, no guessed factors. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.StockStoryCorporateActions=api})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const valid=x=>typeof x==="number"&&Number.isFinite(x)&&x>0;
const dateOK=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||"")&&Number.isFinite(Date.parse(s+"T00:00:00Z"));
const symbol=s=>String(s||"").trim().toUpperCase();
const capital=new Set(["Split","Bonus","Restructuring"]);
function audit(history={}){
 const dates=history.dates||[],pos=new Map(dates.map((d,i)=>[d,i])),stocks=history.stocks||{},latest=dates.at(-1)||null,feed=history.corporate_actions||{},matches=new Map(),byKey=new Map(),rows=[],groups=new Map();
 for(const [key,r] of Object.entries(stocks))for(const sym of new Set([r.symbol,...r.aliases||[]].map(symbol).filter(Boolean))){const a=matches.get(sym)||[];a.push(key);matches.set(sym,a)}
 const put=(row,key)=>{rows.push(row);if(key&&["Adjusted","Review","Upcoming"].includes(row.status)){const a=byKey.get(key)||[];a.push(row);byKey.set(key,a)}};
 for(const e of feed.events||[]){
   if(!dateOK(e.ex_date)||!e.symbol||!["Split","Bonus","Restructuring","Dividend"].includes(e.kind))continue;
   const sym=symbol(e.symbol),keys=matches.get(sym)||[];
   // An exact ISIN may identify one record; ambiguity from a split-related
   // ISIN change must still be reviewed when there are multiple share records.
   const exact=e.isin&&stocks[e.isin]?[e.isin]:[],all=[...new Set([...keys,...exact])];
   if(!all.length)continue;
   const groupKey=sym+"|"+e.ex_date;
   const xs=groups.get(groupKey)||[];xs.push({...e,symbol:sym,keys:all});groups.set(groupKey,xs);
 }
 for(const xs of groups.values()){
   const caps=xs.filter(e=>capital.has(e.kind)),divs=xs.filter(e=>e.kind==="Dividend");
   for(const e of divs.slice(0,1))put({...e,key:e.keys.length===1?e.keys[0]:"",status:"Dividend",observed:null,reason:"Cash distribution recorded; price returns exclude dividend income"},null);
   if(!caps.length)continue;
   const e=caps[0],all=[...new Set(caps.flatMap(x=>x.keys))],i=pos.get(e.ex_date),same=caps.every(x=>x.kind===e.kind&&x.factor===e.factor),factor=same&&valid(e.factor)&&e.factor>=.01&&e.factor<=100&&e.factor!==1?e.factor:null;
   for(const key of all){
     const r=stocks[key],prior=i>0?r.closes?.[i-1]:null,after=i!==undefined?r.closes?.[i]:null,observed=valid(prior)&&valid(after)?(after/prior-1)*100:null;
     const expected=valid(prior)&&factor?prior/factor:null,aligned=valid(expected)&&valid(after)&&Math.abs(after/expected-1)<=.25;
     const verified=i>0&&history.coverage?.[dates[i-1]]?.stocks==="ok"&&history.coverage?.[e.ex_date]?.stocks==="ok";
     let status="Review",reason="NSE filing needs manual ratio or price verification";
     if(latest&&e.ex_date>latest){status="Upcoming";reason="Declared ex-date after latest archived session; no adjustment applied"}
     else if(all.length!==1){reason="Multiple ISIN records share this symbol; continuity needs review"}
     else if(!same){reason="Conflicting or combined capital-action filings"}
     else if(!factor){reason="No unambiguous official share factor"}
     else if(!verified||!aligned){reason="Raw pre/ex-date closes do not verify the declared factor"}
     else{status="Adjusted";reason="Official share factor and same-ISIN pre/ex-date closes agree"}
     put({key,symbol:e.symbol,ex_date:e.ex_date,kind:e.kind,factor,status,observed,prior:valid(prior)?prior:null,after:valid(after)?after:null,source:e.source||"NSE filing",purpose:e.purpose||"",reason},key);
   }
 }
 // Large single-session jumps are evidence only, never enough to infer a split.
 // Scan verified neighboring market sessions on the same ISIN.
 for(const [key,r] of Object.entries(stocks)){
   const c=r.closes||[],known=new Set((byKey.get(key)||[]).map(e=>e.ex_date));
   for(let i=1;i<dates.length;i++){
     if(!valid(c[i-1])||!valid(c[i])||history.coverage?.[dates[i-1]]?.stocks!=="ok"||history.coverage?.[dates[i]]?.stocks!=="ok")continue;
     const ratio=c[i]/c[i-1];
     if((ratio<=.60||ratio>=1.65)&&!known.has(dates[i]))put({key,symbol:r.symbol||key,ex_date:dates[i],kind:"Unusual price gap",status:"Review",factor:null,observed:(ratio-1)*100,prior:c[i-1],after:c[i],source:"NSE close comparison",purpose:"",reason:"Large move; no verified share factor. May be genuine trading, corporate action or a data issue."},key);
   }
 }
 for(const list of byKey.values())list.sort((a,b)=>a.ex_date.localeCompare(b.ex_date));
 rows.sort((a,b)=>b.ex_date.localeCompare(a.ex_date)||a.symbol.localeCompare(b.symbol)||a.key.localeCompare(b.key));
 const between=(key,from,to)=>from&&to?(byKey.get(key)||[]).filter(e=>e.ex_date>from&&e.ex_date<=to):[];
 const review=(key,from,to)=>between(key,from,to).some(e=>e.status!=="Adjusted");
 const factor=(key,from,to)=>between(key,from,to).reduce((f,e)=>e.status==="Adjusted"?f*e.factor:f,1);
 const price=(key,index,end=latest)=>{
   const d=dates[index],v=stocks[key]?.closes?.[index];if(!d||!valid(v)||!end||d>end||review(key,d,end))return null;
   return v/factor(key,d,end);
 };
 const returns=(key,a,b)=>{const base=price(key,a,dates[b]),end=stocks[key]?.closes?.[b];return valid(base)&&valid(end)?(end/base-1)*100:null};
 return {rows,byKey,between,review,factor,price,returns,feed,latest};
}
return {audit};
});
