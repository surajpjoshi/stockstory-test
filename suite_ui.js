/* Consolidated navigation, dashboard and master screener. */
const suiteModules={dashboard:["dashboard"],performance:["performance","history"],screener:["screener","technical","analysis"],strategy:["strategy"],portfolio:["portfolio","research"],alerts:["alerts","signals"],health:["health"]};
const suitePeriods=["1D","1W","1M","3M","6M","YTD","1Y","Custom"];
function suiteSelect(view){
 const key=Object.keys(suiteModules).find(k=>suiteModules[k].includes(view))||"dashboard";
 for(const [k,views] of Object.entries(suiteModules)){
  const a=$("module-"+k);a.className="module-link"+(k===key?" active":"");a.setAttribute("aria-current",k===key?"page":"false");
  for(const v of views)$(v+"Tab").hidden=k!==key;
 }
 $("manageLink").hidden=key!=="health";$("watchlistLink").hidden=key!=="alerts";$("sectorsLink").hidden=key!=="alerts";
 $("moduleSubnav").hidden=key==="dashboard";
}
let suiteFeed=null,suiteFeedState="idle",suiteBreakout=null,suiteBreakoutState="idle";
function suiteLoadFeed(){
 if(suiteFeedState!=="idle"||typeof fetch!=="function"||location.protocol==="file:")return;
 suiteFeedState="loading";fetch("./data/alert_feed.json",{cache:"no-cache"}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(r=>{if(r.schema!==1||!Array.isArray(r.events))throw Error();suiteFeed=r;suiteFeedState="ready"}).catch(()=>suiteFeedState="unavailable").finally(()=>{if(activeView==="dashboard"&&dashboardData)suiteLiveDashboard(dashboardData.range)});
}
function suiteLoadBreakout(){
 if(boReport?.rows){suiteBreakout=boReport;suiteBreakoutState="ready";return}
 if(suiteBreakoutState!=="idle"||typeof fetch!=="function"||location.protocol==="file:")return;
 suiteBreakoutState="loading";fetch("./data/breakout_report.json",{cache:"no-cache"}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(r=>{if(r.schema!==1||!r.rows)throw Error();suiteBreakout=r;suiteBreakoutState="ready"}).catch(()=>suiteBreakoutState="unavailable").finally(()=>{if(activeView==="screener")scRender(false);else if(activeView==="dashboard"&&dashboardData)suiteLiveDashboard(dashboardData.range)});
}
function suiteRows(id,items){
 const el=$(id);el.replaceChildren();
 for(const [label,value,cls] of items){const row=node("div","insight-row");row.append(node("span","",label),node("strong",cls||"",value));el.append(row)}
}
const suiteRupees=v=>Number.isFinite(v)?"₹"+money.format(v):"—";
function suiteLiveDashboard(r){
 const feed=alertFeed||suiteFeed,enabled=alertSelectedTypes(),events=(feed?.events||[]).filter(e=>alertTypeAllowed(e,enabled)).sort((a,b)=>(Date.parse(b.observedAt||b.time)||0)-(Date.parse(a.observedAt||a.time)||0)),signalLabel=e=>alertTypes.find(x=>x[0]===alertEventType(e))?.[1]||alertEventType(e);
 const signals=$("dashSignalRows");signals.replaceChildren();
 $("dashSignalNote").textContent=feed?"Latest "+Math.min(5,events.length)+" of "+events.length+" enabled alerts · published "+pbTime(feed.generatedAt)+" · not tied to dashboard date":suiteFeedState==="idle"||suiteFeedState==="loading"?"Waiting for published alerts…":"Published alert feed unavailable";
 for(const e of events.slice(0,5)){
  const row=node("div","dash-signal-row"),stock=node("div",""),type=node("div",""),price=node("div",""),date=node("div","dash-signal-date");
  stock.append(chartinkLabel(e.symbol,"",""+e.symbol),node("span","dash-signal-sub",e.company||""));
  type.append(node("strong","",signalLabel(e)),node("span","dash-signal-sub",(alertNames[e.strategy]||"Strategy "+e.strategy)+" · "+(e.frame||"—")));
  price.append(node("strong","",suiteRupees(e.price)));
  date.append(node("span","",pbTime(e.observedAt||e.time)));
  if(e.observedAt&&e.time&&e.observedAt!==e.time)date.append(node("span","dash-signal-sub","Candle "+pbTime(e.time)));
  row.append(stock,type,price,date);signals.append(row);
 }
 if(!events.length)signals.append(node("div","empty",feed?enabled.length?"No published alerts match your selected types.":"All alert types are hidden in your preferences.":suiteFeedState==="idle"||suiteFeedState==="loading"?"Waiting for published signal data.":"No alert feed available."));
 // Only show personal saved stocks. Prioritize verified recent published observations.
 const saved=engine.members(watch),watchRows=$("dashWatchRows"),report=boReport||suiteBreakout,ep=engine.dates.indexOf(engine.latest);
 $("dashWatchNote").textContent=saved.length+" saved stocks · latest published data, independent of dashboard period";
 watchRows.replaceChildren();
 const prioritized=saved.map(asset=>{
  const event=events.find(e=>E.nrm(e.symbol)===asset.label);
  const pb=(pullbackReport.rows||[]).find(x=>x.key===asset.key||E.nrm(x.symbol)===asset.label),pbValid=pullbackReport.monthly_as_of===engine.latest&&pb?.monthlyRSI>70&&pb.crossDate&&pb.hourlyAsOf===pullbackReport.hourly_as_of&&["BUY SIGNAL","SETUP"].includes(pb.status);
  const daily=report?.rows?.[asset.key],frame=daily?.frames?.daily,pivot=frame?.levels?.[3],close=asset.record?.closes?.[ep],end=engine.latest;
  const gap=daily?.dailyVerified===end&&frame?.mark?.time?.slice(0,10)===end&&pivot?.confirmed?.slice(0,10)<=end&&E.validPrice(pivot?.price)&&E.validPrice(close)&&!engine.actions.review(asset.key,pivot.time.slice(0,10),end)&&!engine.actions.between(asset.key,pivot.time.slice(0,10),end).length?(pivot.price-close)/pivot.price*100:null;
  if(pbValid)return {asset,priority:0,label:pb.status==="SETUP"?"Hourly RSI pullback setup":"Hourly RSI buy signal",detail:pbTime(pb.hourlyAsOf)};
  if(event&&String(event.time||"").slice(0,10)===feed.session)return {asset,priority:1,label:signalLabel(event),detail:pbTime(event.observedAt||event.time)};
  if(Number.isFinite(gap)&&gap>=0&&gap<=5)return {asset,priority:2,label:"Approaching daily breakout",detail:gap.toFixed(2)+"% below ₹"+money.format(pivot.price)+" · "+end};
  if(event)return {asset,priority:3,label:"Last alert: "+signalLabel(event),detail:pbTime(event.observedAt||event.time)};
  return {asset,priority:4,label:"Watching",detail:"No verified priority setup shown"};
 }).sort((a,b)=>a.priority-b.priority||a.asset.label.localeCompare(b.asset.label));
 for(const x of prioritized.slice(0,5)){const row=node("div","dash-watch-row"),stock=node("div",""),status=node("div","");stock.append(chartinkLabel(x.asset.label),node("span","dash-signal-sub",x.asset.company||""));status.append(node("strong","",x.label),node("span","dash-signal-sub",x.detail));row.append(stock,status);watchRows.append(row)}
 if(!saved.length)watchRows.append(node("div","empty","Add stocks to My Stocks to see your personal watchlist here."));
 else{if(prioritized.length>5)watchRows.append(node("div","section-foot","Showing 5 priority stocks · open My Stocks for all "+saved.length+"."));watchRows.append(node("div","section-foot","Daily breakout proximity and RSI setups are shown only when verified report coverage is available."));}
 const portfolio=(momentumReport.sections?.paper||[]).find(p=>/500/.test(String(p.universe))&&p.variant==="filtered")||(momentumReport.sections?.paper||[]).find(p=>/500/.test(String(p.universe)))||(momentumReport.sections?.paper||[])[0];
 if(portfolio){const model=LAB.momentum(momentumReport,portfolio),pnl=Number.isFinite(model.equity)&&Number.isFinite(model.initial)?model.equity-model.initial:null;$("dashPaperNote").textContent=(model.name||"Monthly momentum")+" · "+(portfolio.summary?.as_of||momentumReport.as_of||"date unavailable")+" · "+model.status;
 suiteRows("dashPaperRows",[["Initial capital",suiteRupees(model.initial)],["Available cash",suiteRupees(model.cash)],["Net P&L",suiteRupees(pnl),sign(pnl)],["Open / review positions",String(model.ledger.filter(t=>t.status!=="Closed").length)],["Maximum drawdown",percent(model.metrics?.drawdown)]])}
 else{$("dashPaperNote").textContent="Monthly momentum · paper only";suiteRows("dashPaperRows",[["Published portfolio","Unavailable"]])}
 $("dashDataStatus").textContent="NSE close: "+(engine.latest||"unavailable")+"  ·  Upstox hourly: "+(pullbackReport.hourly_as_of?pbTime(pullbackReport.hourly_as_of):"unavailable")+"  ·  Strategy feed: "+(feed?.generatedAt?pbTime(feed.generatedAt):"unavailable")+(r?.end&&r.end!==engine.latest?"  ·  Watchlist and portfolio use latest published data, not the selected historical date.":"");
}
function suiteDashboard(r,universe){
 for(const p of suitePeriods)$("dq-"+p).setAttribute("aria-pressed",String($("dashPeriod").value===p));
 $("dashFromField").hidden=$("dashPeriod").value!=="Custom";
 // Count stock advances by identical endpoints; do not conflate stock and sector breadth.
 for(const [id,group] of [["dashNifty50",engine.benchmark50],["dashNifty500",engine.benchmark500]]){
  if(r.error||r.indexGap||!group)continue;const x=engine.stockRanking(group,r);$(id).children[2].textContent="Official index close · "+x.priced.filter(a=>a.change>0).length+" / "+x.priced.length+" priced members advancing ("+x.total+" members)";
 }
 const classes=["Leading","Improving","Weakening","Lagging","Unavailable"],counts=Object.fromEntries(classes.map(k=>[k,0]));let prior=null;
 if(!r.error){
  if(r.period==="Custom"){const i=r.baseIndex-(r.endIndex-r.baseIndex);if(i>=0)prior=engine.range("Custom",null,engine.dates[i],r.base)}
  else prior=engine.range(r.period,r.base);
 }
 const val=(g,w)=>w&&!w.error&&!w.indexGap?engine.groupResult(g,w)?.change??null:null;
 const b=val(engine.benchmark50,r),prev=val(engine.benchmark50,prior);
 for(const g of universe){const a=val(g,r),p=val(g,prior);let q="Unavailable";if([a,p,b,prev].every(Number.isFinite)){const rs=a-b,delta=rs-(p-prev);q=rs>=0?(delta>=0?"Leading":"Weakening"):(delta>=0?"Improving":"Lagging")}counts[q]++}
 const colors=["#087c61","#3b82b8","#c28a22","#c65b60","#a1a8b0"],bars=$("dashRotationBars");bars.replaceChildren();
 for(const [i,k] of classes.entries()){const row=node("div","rotation-row"),track=node("div","rotation-track"),fill=node("span","rotation-fill");fill.style.width=(universe.length?100*counts[k]/universe.length:0)+"%";fill.style.background=colors[i];track.append(fill);row.append(node("span","",k),track,node("strong","",counts[k]));bars.append(row)}
 $("dashRotationNote").textContent="Relative return vs Nifty 50 and change in relative return compared with the preceding equivalent window · "+universe.length+" groups; "+counts.Unavailable+" missing.";
 suiteLiveDashboard(r);suiteLoadFeed();if(watch.symbols.length)suiteLoadBreakout();
}
const SC=window.StockStoryScreener,scKey="stockstory.master-screener.v1",scFields=["scUniverse","scGroup","scMatch","scTop","scRS","scSearch","scShow"];
let scData=null,scPage=0,scVisible=[],scGroupPref="all";
const scNames={rank3:"3M rank",rank6:"6M rank",rankY:"YTD rank",monthly:"Monthly RSI",weekly:"Weekly RSI",hourly:"Hourly recovery",volume:"Volume",rs:"RS",swing:"Swing gap",turnover:"Turnover"};
function scSave(){try{localStorage.setItem(scKey,JSON.stringify({fields:Object.fromEntries(scFields.map(id=>[id,$(id).value])),rules:SC.rules.filter(k=>$("sc-"+k).checked),values:Object.fromEntries(Object.keys(SC.defaults).map(k=>[k,$("scVal-"+k).value]))}))}catch(e){}}
function scRestore(){const p=readPrefs(scKey)||{};scGroupPref=p.fields?.scGroup||"all";for(const id of scFields.filter(id=>id!=="scGroup")){if(id==="scSearch")$(id).value=p.fields?.[id]||"";else restoreChoice(id,p.fields?.[id])}for(const k of SC.rules)$("sc-"+k).checked=(p.rules||[]).includes(k);for(const [k,v] of Object.entries(SC.defaults))$( "scVal-"+k).value=String(p.values?.[k]??v)}
function scOptions(){
 const scope=$("scUniverse").value,select=$("scGroup"),selected=scGroupPref||select.value;select.replaceChildren();const all=node("option","","All personal sectors");all.value="all";select.append(all);
 for(const g of custom){const op=node("option","",g.label);op.value=g.key;select.append(op)}select.value=custom.some(g=>g.key===selected)?selected:"all";select.disabled=!["custom","personal"].includes(scope);scGroupPref=select.value;
}
function scAssets(){const scope=$("scUniverse").value,g=custom.filter(g=>$("scGroup").value==="all"||g.key===$("scGroup").value);if(scope==="watch")return engine.members(watch);if(scope==="custom")return engine.uniqueMembers(g);if(scope==="personal")return engine.uniqueMembers([watch,...g]);if(scope==="all")return engine.uniqueMembers(engine.official);const group=engine.official.find(g=>g.label===(scope==="nifty200"?"Nifty 200":"Nifty 500"));return group?engine.members(group):[]}
function scRender(reset=true){
 if(reset)scPage=0;scOptions();const selected=SC.rules.filter(k=>$("sc-"+k).checked),thresholds={};
 for(const [k,v] of Object.entries(SC.defaults)){const el=$("scVal-"+k),n=el.value===""?v:Number(el.value),min=Number(el.min),max=Number(el.max);thresholds[k]=Number.isFinite(n)?Math.min(Number.isFinite(max)?max:Infinity,Math.max(Number.isFinite(min)?min:-Infinity,n)):v;el.value=String(thresholds[k])}
 $("scSelected").textContent=selected.length+" conditions selected";scLoadIfNeeded(selected);
 scData=SC.scan(engine,scAssets(),{rules:selected,thresholds,top:Number($("scTop").value),rsPeriod:$("scRS").value,match:$("scMatch").value},{pullback:pullbackReport,analysis:saData,breakout:boReport||suiteBreakout});
 $("scAsOf").textContent="NSE close · "+(scData.end||"Unavailable");
 for(const k of SC.rules)$("scCoverage-"+k).textContent=scData.coverage[k]+"/"+scData.total+" evaluated";
 dashCard("scMatches","Matched stocks",String(scData.matched),"Verified by selected rules","pos");dashCard("scUnknown","Needs data",String(scData.unknown),"Cannot resolve selected rules");dashCard("scUniverseCount","Stock universe",String(scData.total),"Unique securities");
 scTable();scSave();
}
function scLoadIfNeeded(selected){if(selected.includes("swing")||suiteBreakoutState==="idle")suiteLoadBreakout()}
const scValue=v=>Number.isFinite(v)?v.toFixed(2):"—";
function scTable(){
 if(!scData)return;const search=$("scSearch").value.trim().toLowerCase(),show=$("scShow").value;
 scVisible=scData.rows.filter(r=>(show==="all"||r.status===show)&&(!search||(r.asset.label+" "+r.asset.company).toLowerCase().includes(search)));
 const size=50;scPage=Math.min(Math.max(0,scPage),Math.max(0,Math.ceil(scVisible.length/size)-1));const body=$("scRows");body.replaceChildren();
 for(const r of scVisible.slice(scPage*size,(scPage+1)*size)){const tr=node("tr"),name=node("td");name.append(...chartinkStockPair(r.asset));tr.append(name,node("td","sc-"+r.status,r.status==="match"?"Match":r.status==="unknown"?"Needs data":"Not matched"));for(const k of ["rank3","rank6","rankY"])tr.append(node("td","num",r[k]??"—"));for(const k of ["monthly","weekly","hourly","volume","rs","swing","turnover"]){const td=node("td","num",scValue(r[k]));if(k==="hourly"&&r.hourlyTime)td.title=r.hourlyTime;tr.append(td)}tr.append(node("td","",scData.checks.map(k=>scNames[k]+": "+(r.tests[k]===null?"?":r.tests[k]?"✓":"✕")).join(" · ")||"No filters"));body.append(tr)}
 if(!scVisible.length)historyEmpty(body,13,"No stocks in this result category. Change filters or view needs-data stocks.");
 $("scStatus").textContent=scVisible.length+" shown in selected result category · "+scData.matched+" matched · "+scData.unknown+" unresolved"+(suiteBreakoutState==="loading"?" · Loading breakout coverage…":suiteBreakoutState==="unavailable"?" · Breakout report unavailable":"");
 $("scPageNote").textContent=scVisible.length?(scPage*size+1)+"–"+Math.min(scVisible.length,(scPage+1)*size)+" of "+scVisible.length:"0 results";$("scPrev").disabled=scPage===0;$("scNext").disabled=(scPage+1)*size>=scVisible.length;$("scCsv").disabled=!scData.matched;
}
function scReset(example){for(const k of SC.rules)$("sc-"+k).checked=example&&["rank3","rank6","monthly","weekly","hourly","rs","turnover"].includes(k);for(const [k,v] of Object.entries(SC.defaults))$("scVal-"+k).value=String(v);$("scShow").value="match";$("scSearch").value="";$("scTop").value="20";$("scRS").value="3M";$("scMatch").value="all";scRender()}
function suiteInit(){
 for(const k of Object.keys(suiteModules))$("module-"+k).onclick=e=>{e.preventDefault();setView(k,true)};
 for(const p of suitePeriods)$("dq-"+p).onclick=()=>{$("dashPeriod").value=p;dashBackStack=[];renderDashboard();persistView()};
 scRestore();for(const id of scFields.filter(id=>!["scSearch","scShow"].includes(id)))$(id).addEventListener("change",()=>{if(id==="scGroup")scGroupPref=$(id).value;scRender()});
 for(const id of ["scSearch","scShow"])$(id).addEventListener(id==="scSearch"?"input":"change",()=>{scPage=0;scTable();scSave()});
 for(const k of SC.rules)$("sc-"+k).addEventListener("change",()=>scRender());for(const k of Object.keys(SC.defaults))$("scVal-"+k).addEventListener("change",()=>scRender());
 $("scRun").onclick=()=>{if(suiteBreakoutState==="unavailable")suiteBreakoutState="idle";scRender()};$("scReset").onclick=()=>scReset(false);$("scExample").onclick=()=>scReset(true);
 $("scPrev").onclick=()=>{scPage--;scTable()};$("scNext").onclick=()=>{scPage++;scTable()};
 $("scCsv").onclick=()=>{if(!scData)return;momentumDownload([["Symbol","Company","As of","3M rank","6M rank","YTD rank","Monthly RSI","Weekly RSI","Hourly RSI","Hourly timestamp","Volume multiple","RS pp","Swing gap %","Avg NSE turnover crore","Conditions"],...scData.rows.filter(r=>r.status==="match").map(r=>[r.asset.label,r.asset.company,scData.end,r.rank3,r.rank6,r.rankY,r.monthly,r.weekly,r.hourly,r.hourlyTime,r.volume,r.rs,r.swing,r.turnover,scData.checks.map(k=>k+":"+r.tests[k]).join("; ")])],"stockstory-master-screener-"+scData.end+".csv")};
}
