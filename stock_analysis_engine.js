/* Stock Analysis — deterministic technical research, no trade execution. */
(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory(require("./stockstory_engine"),require("./pullback_engine"));else root.StockStoryAnalysis=factory(root.StockStoryEngine,root.StockStoryPullback);})(typeof globalThis!=="undefined"?globalThis:this,function(E,P){
"use strict";
const periods=["1D","1W","1M","3M","6M","1Y","YTD"],universes=["Nifty 200","Nifty 500"],valid=E.validPrice,finite=Number.isFinite;
const last=a=>a.at(-1)??null,mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
function leaders(engine,universe,period){
 const group=engine.official.find(g=>g.label===universe),range=engine.range(period);
 if(!group||range.error)return {rows:[],total:group?engine.members(group).length:0,priced:0,range,error:range.error||"Index constituents unavailable."};
 const ranked=engine.stockRanking(group,range);
 return {rows:engine.rankRows(ranked.priced,"high",20).rows,total:ranked.total,priced:ranked.priced.length,range,error:null};
}
function plan(engine){const map=new Map();for(const u of universes)for(const p of periods)for(const a of leaders(engine,u,p).rows)if(/^IN[A-Z0-9]{10}$/.test(a.key))map.set(a.key,{key:a.key,symbol:a.label});return [...map.values()].sort((a,b)=>a.key.localeCompare(b.key))}
function emaSeries(xs,n){let v=null,seed=[];return xs.map(x=>{if(!finite(x)){v=null;seed=[];return null}if(v===null){seed.push(x);if(seed.length<n)return null;v=mean(seed)}else v+=(x-v)*2/(n+1);return v})}
function ema(xs,n){return last(emaSeries(xs,n))}
function sma(xs,n){const a=xs.slice(-n);return a.length===n&&a.every(finite)?mean(a):null}
function macd(xs){const a=emaSeries(xs,12),b=emaSeries(xs,26),line=a.map((x,i)=>finite(x)&&finite(b[i])?x-b[i]:null),sig=emaSeries(line,9),l=last(line),s=last(sig),hist=finite(l)&&finite(s)?l-s:null,pr=line.at(-2),ps=sig.at(-2);return {line:l,signal:s,hist,previousHistogram:finite(pr)&&finite(ps)?pr-ps:null}}
function ohlc(raw,end){
 const m=new Map();for(const c of raw||[]){if(!Array.isArray(c)||c.length<5)continue;const date=String(c[0]).slice(0,10),[o,h,l,close]=c.slice(1,5).map(Number);if(date>end||!E.dateOK(date)||![o,h,l,close].every(valid)||h<Math.max(o,l,close)||l>Math.min(o,h,close))continue;m.set(date,{date,open:o,high:h,low:l,close,volume:c[5]!=null&&finite(Number(c[5]))&&Number(c[5])>=0?Number(c[5]):null})}return [...m.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
function wilder(xs,n){let value=null,seed=[];return xs.map(x=>{if(!finite(x)){value=null;seed=[];return null}if(value===null){seed.push(x);if(seed.length<n)return null;value=mean(seed)}else value=(value*(n-1)+x)/n;return value})}
function directional(bars,n=14){
 const tr=[],plus=[],minus=[];for(let i=0;i<bars.length;i++){const b=bars[i],p=bars[i-1];if(!p){tr.push(null);plus.push(null);minus.push(null);continue}tr.push(Math.max(b.high-b.low,Math.abs(b.high-p.close),Math.abs(b.low-p.close)));const up=b.high-p.high,down=p.low-b.low;plus.push(up>down&&up>0?up:0);minus.push(down>up&&down>0?down:0)}
 const atr=wilder(tr,n),p=wilder(plus,n),m=wilder(minus,n),pdi=p.map((v,i)=>finite(v)&&atr[i]>0?100*v/atr[i]:null),mdi=m.map((v,i)=>finite(v)&&atr[i]>0?100*v/atr[i]:null),dx=pdi.map((v,i)=>finite(v)&&finite(mdi[i])?(v+mdi[i]>0?100*Math.abs(v-mdi[i])/(v+mdi[i]):0):null);
 return {adx:last(wilder(dx,n)),plusDI:last(pdi),minusDI:last(mdi),atr:last(atr)};
}
function supertrend(bars,n=10,m=3){
 const trs=bars.map((b,i)=>i?Math.max(b.high-b.low,Math.abs(b.high-bars[i-1].close),Math.abs(b.low-bars[i-1].close)):b.high-b.low),atr=wilder(trs,n);
 let upper=null,lower=null,bull=null,value=null;
 for(let i=0;i<bars.length;i++){if(!finite(atr[i]))continue;const b=bars[i],mid=(b.high+b.low)/2,u=mid+m*atr[i],l=mid-m*atr[i],prev=bars[i-1]?.close;const ou=upper,ol=lower;upper=ou===null||u<ou||prev>ou?u:ou;lower=ol===null||l>ol||prev<ol?l:ol;
 if(bull===null)bull=b.close>=mid;else if(bull&&b.close<lower)bull=false;else if(!bull&&b.close>upper)bull=true;value=bull?lower:upper}
 return {value,bull};
}
function closesFor(engine,a){return engine.dates.map((d,i)=>engine.coverage[d]?.stocks==="ok"?engine.actions.price(a.key,i,engine.latest):null)}
function tail(xs){const out=[];for(let i=xs.length-1;i>=0&&valid(xs[i]);i--)out.push(xs[i]);return out.reverse()}
function dailyFromOHLC(engine,asset,raw){
 const end=engine.latest,all=ohlc(raw,end),currentRaw=last(all),pos=new Map(engine.dates.map((d,i)=>[d,i])),close=last(asset?.record?.closes||[]);
 const bars=[];let mismatched=0,adjusted=0;
 for(const b of all){
   const i=pos.get(b.date),rawClose=asset?.record?.closes?.[i],normalized=engine.actions.price(asset?.key,i,end);
   if(i===undefined||engine.coverage[b.date]?.stocks!=="ok"||!valid(normalized)||!valid(rawClose)){mismatched++;continue}
   const near=(a,c)=>Math.abs(a-c)<=Math.max(.06,c*.002),f=engine.actions.factor(asset.key,b.date,end);
   // Provider history may already be adjusted. Accept only a basis that
   // agrees with a verified NSE observation and a known share factor.
   const rawBasis=near(b.close,rawClose),adjustedBasis=f!==1&&near(b.close,normalized);
   if(!rawBasis&&!adjustedBasis){mismatched++;continue}
   const scale=rawBasis?1/f:1,volume=rawBasis&&finite(b.volume)?b.volume*f:f===1?b.volume:null;
   if(scale!==1)adjusted++;
   bars.push({...b,open:b.open*scale,high:b.high*scale,low:b.low*scale,close:b.close*scale,volume});
 }
 const current=last(bars);
 if(!current||current.date!==end||!valid(close))return {asOf:currentRaw?.date||null,aligned:false,mismatched,reason:!currentRaw?"No OHLC response":"Daily OHLC not synchronized with NSE closing snapshot"};
 const map=new Map(bars.map(b=>[b.date,b]));let contiguous=[];for(const d of engine.dates){if(d<bars[0].date)continue;const bar=map.get(d);if(!bar||engine.coverage[d]?.stocks!=="ok")contiguous=[];else contiguous.push(bar)}
 // Use the actual provider OHLC trailing segment; no invented candles.
 const from=E.shiftMonths(end,-12),year=bars.filter(b=>b.date>=from),expected=engine.dates.filter(d=>d>=from),full=bars[0].date<=E.shiftDays(from,7)&&expected.length>0&&engine.earliest<=E.shiftDays(from,7)&&expected.every(d=>map.has(d)&&engine.coverage[d]?.stocks==="ok");
 const win=(n,key,fn)=>contiguous.length>=n?fn(...contiguous.slice(-n).map(b=>b[key])):null;
 const c=contiguous.map(b=>b.close);
 const frameRSI=key=>{const grouped=new Map();for(const b of contiguous)grouped.set(key(b.date),b.close);return E.wilderRSI([...grouped.values()])};
 const weekKey=date=>{const d=new Date(date+"T00:00:00Z");d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10)};
 const rsi={monthly:frameRSI(d=>d.slice(0,7)),weekly:frameRSI(weekKey),daily:E.wilderRSI(c)};
 const di=directional(contiguous),st=supertrend(contiguous),prior=contiguous.at(-2);
 const volumes=contiguous.slice(-21,-1).map(b=>b.volume),volume=current.volume!==null&&volumes.length===20&&volumes.every(x=>finite(x))&&mean(volumes)>0?{ratio:current.volume/mean(volumes),bullish:current.close>current.open,average:mean(volumes),current:current.volume}:null;
 return {asOf:end,aligned:true,mismatched,adjusted,first:bars[0].date,bars:contiguous.length,rsi,high:year.length?Math.max(...year.map(b=>b.high)):null,low:year.length?Math.min(...year.map(b=>b.low)):null,full52:full,highLowFrom:year[0]?.date||null,ema20:ema(c,20),ema50:ema(c,50),ema200:ema(c,200),sma200:sma(c,200),macd:macd(c),...di,supertrend:st,swingHigh20:win(20,"high",Math.max),swingLow20:win(20,"low",Math.min),swingHigh60:win(60,"high",Math.max),swingLow60:win(60,"low",Math.min),volume,previousClose:prior?.close||null};
}
function hourlyFrom(engine,raw,asOf,key){
 const bars=P.cleanBars((raw||[]).map(c=>[c[0],Number(c[1]),Number(c[4])]),asOf),lastBar=last(bars);if(!lastBar)return null;
 let series=[];for(let i=0;i<bars.length;i++){const b=bars[i],p=bars[i-1];let cont=!p||b.day===p.day&&b.slot===p.slot+1;if(p&&b.day!==p.day){const at=engine.dates.indexOf(b.day);cont=p.slot===6&&b.slot===0&&(at>0?engine.dates[at-1]===p.day:b.day>engine.latest&&p.day===engine.latest&&E.dayDiff(p.day,b.day)<=4)}if(p&&key&&engine.actions.between(key,p.day,b.day).length)cont=false;if(!cont)series=[];series.push(b)}
 const c=series.map(b=>b.close),rsi=E.wilderRSI(c),previous=E.wilderRSI(c.slice(0,-1)),recent=series.slice(-21,-1);let dip=null;
 for(let i=c.length-recent.length-1;i<c.length-1;i++){if(i<0)continue;const v=E.wilderRSI(c.slice(0,i+1));if(finite(v)&&v<30)dip={value:v,time:series[i].end}}
 return {asOf:lastBar.end,previousAsOf:series.at(-2)?.end||null,bars:c.length,rsi,previous,dip,recovering:finite(rsi)&&finite(previous)&&!!dip&&rsi>previous,macd:macd(c)};
}
function report(engine,asset,extra={}){
 const end=engine.latest,series=closesFor(engine,asset),c=tail(series),close=last(c),prior=c.at(-2)??null,ret={};for(const p of periods){ret[p]=((r)=>r.error?null:engine.actions.returns(asset.key,r.baseIndex,r.endIndex))(engine.range(p))}
 const rsi={monthly:engine.stockRSI(asset,"monthly").value,weekly:engine.stockRSI(asset,"weekly").value,daily:engine.stockRSI(asset,"daily").value};
 const from=E.shiftMonths(end,-12),idx=engine.dates.findIndex(d=>d>=from),year=idx>=0?series.slice(idx).filter(valid):[],full=idx>=0&&engine.earliest<=E.shiftDays(from,7)&&series.slice(idx).every(valid);
 const daily=extra.daily?.aligned&&extra.daily.asOf===end&&(extra.daily.mismatched!==undefined||!engine.actions.between(asset.key,extra.daily.first||engine.earliest,end).length)?extra.daily:null,hourly=extra.hourly||null,hrFresh=!!hourly&&(hourly.asOf?.slice(0,10)>end||hourly.asOf?.slice(0,10)===end&&hourly.asOf?.slice(11,16)==="15:30");
 if(daily?.rsi)for(const f of ["monthly","weekly","daily"])if(finite(daily.rsi[f]))rsi[f]=daily.rsi[f];
 const fallback={ema20:ema(c,20),ema50:ema(c,50),ema200:ema(c,200),sma200:sma(c,200),macd:macd(c),high:year.length?Math.max(...year):null,low:year.length?Math.min(...year):null,full52:full,highLowFrom:idx>=0?engine.dates[idx+series.slice(idx).findIndex(valid)]:null,swingHigh20:c.length>=20?Math.max(...c.slice(-20)):null,swingLow20:c.length>=20?Math.min(...c.slice(-20)):null,swingHigh60:c.length>=60?Math.max(...c.slice(-60)):null,swingLow60:c.length>=60?Math.min(...c.slice(-60)):null,volume:null};
 const d=daily?{...fallback,...daily,...Object.fromEntries(["ema20","ema50","ema200","sma200"].filter(k=>daily[k]===null&&finite(fallback[k])).map(k=>[k,fallback[k]]))}:fallback;
 const check=(v,f)=>finite(v)?f(v):null,above=v=>finite(close)&&finite(v)?close>v:null,h=hrFresh?hourly:null;
 const validation=[["Monthly RSI > 70",rsi.monthly,check(rsi.monthly,v=>v>70)],["Weekly RSI > 60",rsi.weekly,check(rsi.weekly,v=>v>60)],["Hourly RSI below 30 (recent 20 candles)",h?.dip?.value??(finite(h?.rsi)&&h.rsi<30?h.rsi:null),h&&finite(h.rsi)?!!h.dip||h.rsi<30:null],["Hourly RSI recovery",h?.rsi??null,h&&finite(h.rsi)&&finite(h.previous)?h.recovering:null],["Bullish volume confirmation ≥1.5× 20-session average",d.volume?.ratio??null,d.volume?d.volume.ratio>=1.5&&d.volume.bullish:null],["Price above 200 DMA",d.sma200??null,above(d.sma200)]];
 const levels=[["52-week "+(daily?"intraday":"closing")+" high",d.high],["60-session swing high",d.swingHigh60],["20-session swing high",d.swingHigh20],["20 EMA",d.ema20],["50 EMA",d.ema50],["200 EMA",d.ema200],["200 DMA",d.sma200],["Supertrend (10,3)",d.supertrend?.value],["20-session swing low",d.swingLow20],["60-session swing low",d.swingLow60],["52-week low",d.low]].filter(x=>valid(x[1])&&valid(close));
 const resist=levels.filter(x=>x[1]>close).sort((a,b)=>a[1]-b[1]),support=levels.filter(x=>x[1]<close).sort((a,b)=>b[1]-a[1]);
 const distinct=a=>a.filter((x,i)=>!a.slice(0,i).some(y=>Math.abs(y[1]-x[1])/x[1]<.001)).slice(0,4);
 const score=tests=>{let known=tests.filter(x=>x!==null&&x!==undefined);return {value:known.length===tests.length?10*known.filter(Boolean).length/known.length:null,known:known.length,total:tests.length}};
 const ratings=[["Long-term trend",score([above(d.ema200),above(d.sma200),check(rsi.monthly,v=>v>60),finite(d.ema50)&&finite(d.ema200)?d.ema50>d.ema200:null])],["Weekly trend",score([check(rsi.weekly,v=>v>50),check(rsi.weekly,v=>v>60),check(ret["1M"],v=>v>0),check(ret["3M"],v=>v>0)])],["Daily momentum",score([check(rsi.daily,v=>v>50),above(d.ema20),check(d.macd?.hist,v=>v>0),check(ret["1W"],v=>v>0)])],["Price structure",score([above(d.ema50),above(d.ema200),valid(d.high)&&valid(close)?close>=d.high*.9:null,daily&&typeof d.supertrend?.bull==="boolean"?d.supertrend.bull:null])],["Strategy readiness",score(validation.map(x=>x[2]))]];
 const strict=validation.slice(0,4).every(x=>x[2]===true),watch=check(rsi.weekly,v=>v>60)===true&&check(rsi.monthly,v=>v>60)===true;
 return {end,asset,close,change:valid(close)&&valid(prior)?close-prior:null,dayReturn:ret["1D"],ret,rsi,daily:d,ohlc:!!daily,hourly,hrFresh,validation,resist:distinct(resist),support:distinct(support),ratings,overall:ratings.every(x=>finite(x[1].value))?mean(ratings.map(x=>x[1].value)):null,trend:above(d.ema50)&&above(d.ema200)?"Above major averages":above(d.ema50)===false&&above(d.ema200)===false?"Below major averages":"Mixed / insufficient data",status:strict?"RSI conditions met":watch?"Pullback watch":"Monitor / conditions unmet",correct:valid(close)&&valid(d.high)?E.returnPct(d.high,close):null};
}
return {periods,universes,leaders,plan,ema,sma,macd,ohlc,directional,supertrend,dailyFromOHLC,hourlyFrom,report};
});
