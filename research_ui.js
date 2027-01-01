/* Research Workbench uses the existing UI helpers and embedded snapshot. */
const RW=window.StockStoryResearch,rwKey="stockstory.research.settings.v1",rwDataKey="stockstory.research.import.v1",rwFields=["rwMode","rwUniverse","rwFrom","rwTo","rwSource","rwStrategy","rwMembership","rwRegime","rwMonthly","rwScreenFilter","rwSearch","rwLimit","rwRotationType","rwRotationGroup","rwRotationPeriod","rwStock",...Object.keys(RW.DEFAULT).map(k=>"rw"+k)];
const rwModes=["backtest","screen","rotation","research","reports"];
let rwCache=null,rwResult=null,rwCompare=[],rwFolds=[],rwScreen=[],rwScreenKey="",rwRotationRows=[],rwReportText="",rwPublished=[],rwBackupDraft=null,rwBusy=false,rwLastChoice={};
const rwDisplay=v=>Number.isFinite(v)?v.toLocaleString("en-IN",{maximumFractionDigits:2}):"—",rwMoney=v=>Number.isFinite(v)?"₹"+money.format(v):"—",rwFlag=v=>v===true?"Yes":v===false?"No":"—";
function rwSave(){try{localStorage.setItem(rwKey,JSON.stringify({...Object.fromEntries(rwFields.map(id=>[id,$(id).value])),latestSeen:engine.latest}))}catch(e){}}
function rwAssets(){const g=engine.official.find(g=>g.label===$("rwUniverse").value);return g?engine.members(g):[]}
function rwContext(forTest=false){const group=engine.official.find(g=>g.label===$("rwUniverse").value),observed=forTest&&$("rwMembership").value==="observed",key=$("rwUniverse").value+"|"+observed;
 if(!rwCache||rwCache.key!==key){const current=rwAssets(),cohort=observed?RW.observedCohort(engine,group):{assets:current,current};if(observed&&!cohort.available)throw Error(cohort.note);rwCache={key,ctx:RW.prepare(engine,cohort.assets,engine.benchmark50,cohort.current),cohort,research:new Map()}}
 return rwCache.ctx
}
function rwDates(){
 const from=$("rwFrom").value,to=engine.latestOnOrBefore($("rwTo").value);
 if(!validDate(from)||!validDate($("rwTo").value)||!to||from>to)throw Error("Choose valid dates within the published NSE archive.");
 return {from,to};
}
function rwSettings(){
 const dates=rwDates(),p=RW.options(Object.fromEntries(Object.keys(RW.DEFAULT).map(k=>[k,$("rw"+k).value])));
 if(!$("rwcapital").value||Object.keys(RW.DEFAULT).some(k=>String($("rw"+k).value).trim()===""))throw Error("All numeric parameters are required.");
 return {...p,...dates,regime:$("rwRegime").value};
}
function rwTable(id,rows,empty,n){const body=$(id);body.replaceChildren();if(!rows.length){historyEmpty(body,n,empty);return}for(const cells of rows){const tr=node("tr");for(const c of cells)tr.append(typeof c==="object"&&c?.tagName?c:node("td","",String(c??"—")));body.append(tr)}}
function rwStockCell(r){const td=node("td");td.append(...chartinkStockPair({label:r.symbol,company:r.company||""}));return td}
function rwChoices(id,items,prior){const sel=$(id),old=prior||sel.value;sel.replaceChildren();for(const [key,label] of items){const o=node("option","",label);o.value=key;sel.append(o)}if(items.some(([key])=>key===old))sel.value=old;else if(items.length)sel.value=items[0][0]}
function rwUpdateChoices(){
 const assets=rwAssets(),ss=assets.map(a=>[a.key,a.label+" — "+a.company]).sort((a,b)=>a[1].localeCompare(b[1]));
 rwChoices("rwStock",ss,rwLastChoice.rwStock);rwLastChoice.rwStock="";
 const items=$("rwRotationType").value==="stocks"?ss:engine.official.filter(g=>g.category==="Sectoral").map(g=>[g.key,g.label]).sort((a,b)=>a[1].localeCompare(b[1]));
 rwChoices("rwRotationGroup",items,rwLastChoice.rwRotationGroup);rwLastChoice.rwRotationGroup="";
}
function rwRender(){
 for(const mode of rwModes)$("rw"+mode+"Panel").hidden=mode!==$("rwMode").value;
 $("rwCoverage").textContent="NSE archive "+dateLabel(engine.earliest)+" → "+dateLabel(engine.latest)+" · "+rwAssets().length+" current members · historical membership may differ. Run a calculation explicitly; no existing strategy settings are changed.";
 $("rwStrategy").disabled=$("rwSource").value!=="recorded";
 if($("rwMode").value==="backtest"&&rwResult)rwDraw();
 if($("rwMode").value==="rotation"&&rwRotationRows.length)rwDrawRotation();
 rwSave();
}
async function rwEvents(ctx){
 const src=$("rwSource").value,strat=$("rwStrategy").value;
 if(src==="recorded"){
  const res=await fetch("./data/alert_feed.json",{cache:"no-store"});if(!res.ok)throw Error("Published signal archive unavailable.");
  const f=await res.json();if(f.signalAnalytics?.schema!==1||!Array.isArray(f.signalAnalytics.events))throw Error("Persistent recorded-signal archive unavailable.");
  const events=RW.recorded(f.signalAnalytics.events,ctx.assets);
  return {events:strat==="all"?events:events.filter(e=>String(e.strategy)===strat),coverage:"Recorded archive since "+(f.signalAnalytics.startedAt?ist.format(new Date(f.signalAnalytics.startedAt))+" IST":"unknown")+". "+events.length+" archived eligible events in this universe (including those known after the selected date). Archive is not a reconstruction of older signals."};
 }
 const threshold=Number($("rwMonthly").value);if(!Number.isFinite(threshold)||threshold<1||threshold>99)throw Error("RSI threshold must be between 1 and 99.");
 if(!rwCache.research.has(threshold))rwCache.research.set(threshold,RW.researchSignals(ctx,threshold));
 const h=rwCache.research.get(threshold),s=src==="close"?5:6;
 return {events:h.events.filter(e=>e.strategy===s),coverage:s===5?"Separate close-only breakout research model: 20 previous closes and 50 DMA, not your original swing-high OHLC strategy. "+h.known.breakout+" eligible stock-sessions.":"Separate evolving-month RSI reconstruction; "+h.known.monthly+" eligible stock-sessions with filing coverage."};
}
function rwDraw(){const r=rwResult;if(!r)return;mbLineChart("rwChart",r.curve,[{color:"#087c61",value:x=>Number.isFinite(x.value)?(x.value/r.settings.capital-1)*100:null}],{suffix:"%"})}
function rwBacktestDisplay(r,ctx){
 const noFill=!r.trades.length,note=noFill?"No simulated fills; not a performance sample.":r.complete?"Verified close marks":"Partial / frozen marks; inspect coverage.";
 for(const [id,label,val,detail] of [["rwEquity","Ending equity",rwMoney(r.equity),note],["rwReturn","Net return",noFill?"—":percent(r.ret),note],["rwWin","Closed-trade win rate",percent(r.win),r.closed+" closed"],["rwPF","Profit factor",r.profitNoLoss?"No losses":rwDisplay(r.pf),"Net realized P&L"],["rwDD","Max drawdown",noFill?"—":percent(r.drawdown),r.complete?"EOD marks":"Incomplete marks"],["rwCash","Cash",rwMoney(r.cash),r.open.length+" open / review"],["rwClosed","Closed trades",r.closed,rwMoney(r.realized)+" realized"],["rwFees","Estimated fees",rwMoney(r.fees),"Slippage in fills"]])dashCard(id,label,String(val),detail);
 rwDraw();
 $("rwSkips").textContent=Object.entries(r.skips).map(([k,v])=>k+": "+v).join(" · ")||"No rejected or pending fills.";
 rwTable("rwMonthRows",r.months.map(m=>[m.month,rwMoney(m.opening),rwMoney(m.closing),percent(m.return),m.missing]),"No sessions in this window.",5);
 const exposure=new Map();for(const t of r.open){const x=exposure.get(t.sector)||{n:0,value:0,unknown:false};x.n++;if(Number.isFinite(t.value))x.value+=t.value;else x.unknown=true;exposure.set(t.sector,x)}
 rwTable("rwExposureRows",[...exposure].map(([k,x])=>[k,x.n,x.unknown?"—":rwMoney(x.value),!x.unknown&&r.equity>0?percent(100*x.value/r.equity):"—"]),"No open positions.",4);
 $("rwExposureNote").textContent="Exposure uses an alphabetical first sectoral membership bucket (unclassified grouped together), not unique economic sectors. Entry risk caps are not guaranteed stop losses. Correlations use paired verified close returns, minimum 20.";
 const pairs=[];for(let i=0;i<Math.min(20,r.open.length);i++)for(let j=i+1;j<Math.min(20,r.open.length);j++){const a=r.open[i],b=r.open[j],c=RW.correlation(ctx,a.key,b.key,r.curve.at(-1)?.date);pairs.push([chartinkCell(a.symbol),chartinkCell(b.symbol),c.n,rwDisplay(c.value)])}
 rwTable("rwCorrRows",pairs,"Fewer than two open positions.",4);
 $("rwJournalNote").textContent=r.trades.length+" positions · latest 100 displayed (CSV includes all). Daily-close MFE/MAE are price returns before exit costs. Chartink links open current charts, not historical replay snapshots.";
 rwTable("rwJournalRows",r.trades.slice().reverse().slice(0,100).map(t=>[rwStockCell(t),(RW.names[t.strategy]||t.type)+" / "+t.regime,t.date+" → "+t.entry,t.qty,rwMoney(t.entryPrice),(t.exit||r.curve.at(-1)?.date||"")+" · "+rwMoney(t.exitPrice??t.mark),rwMoney(t.pnl),percent(t.mfe),percent(t.mae),t.status+" · "+(t.reason||"")]),"No simulated positions.",10);
}
function rwCompareDisplay(){rwTable("rwCompareRows",rwCompare.map(x=>[x.label,x.signals,x.closed,x.open.length,x.trades.length?percent(x.ret):"—",percent(x.win),x.profitNoLoss?"No losses":rwDisplay(x.pf),x.trades.length?percent(x.drawdown):"—",x.complete?"Verified marks":"Partial"]),"Run a backtest.",9)}
async function rwRun(walk=false){
 if(rwBusy)return;
 rwBusy=true;$("rwRun").disabled=$("rwWalk").disabled=true;$("rwStatus").textContent="Loading verified data and calculating…";rwSave();
 try{
  const inputs=JSON.stringify(rwFields.map(id=>$(id).value)),o=rwSettings(),ctx=rwContext(true),cohort=rwCache.cohort,{events,coverage}=await rwEvents(ctx);
  if(cohort.memberOn){if(o.from<cohort.baseline)throw Error("Observed membership is only supported from "+cohort.baseline+". Select a later start or current cohort.");o.memberOn=cohort.memberOn}
  if(inputs!==JSON.stringify(rwFields.map(id=>$(id).value)))throw Error("Filters changed during loading; run again.");
  rwResult=RW.simulate(ctx,events,o);
  const c=RW.compare(ctx,events,o);rwCompare=[...c.regimes,...c.strategies];rwCompareDisplay();rwBacktestDisplay(rwResult,ctx);
  $("rwStatus").textContent=(cohort.note?cohort.note+" Regime still uses the current cohort. ":"Current-cohort historical bias. ")+coverage+" · "+rwResult.signals+" matching signals; "+rwResult.trades.length+" simulated positions; "+(rwResult.complete?"verified session marks":"partial marks, results require review")+". The original strategy exit rules remain in Portfolio Lab.";
  rwFolds=[];if(walk){rwFolds=RW.walkForward(ctx,events,o);$("rwWalkNote").textContent=rwFolds.length?"Each fold uses a separately initialized training and test portfolio. No held-out return determines parameter selection.":"At least 80 archived sessions required for three folds."}
  else $("rwWalkNote").textContent="Select Run walk-forward validation to test the grid.";
  rwTable("rwWalkRows",rwFolds.map(f=>[f.trainFrom+" → "+f.trainTo,f.testFrom+" → "+f.testTo,f.best?f.best.stop+" / "+f.best.target+"%":"—",percent(f.best?.ret),f.best?.closed??"—",f.test?.trades.length?percent(f.test.ret):"—",f.test?.closed??"—",percent(f.test?.drawdown),f.test?(f.test.complete?"Test measured":"Test partial"):"Insufficient training trades/coverage"]),"No completed validation.",9);
 }catch(e){rwResult=null;rwCompare=[];rwFolds=[];rwCompareDisplay();$("rwStatus").textContent="Cannot calculate: "+e.message;for(const id of ["rwEquity","rwReturn","rwWin","rwPF","rwDD","rwCash","rwClosed","rwFees"])$(id).replaceChildren(node("span","","—"));for(const id of ["rwJournalRows","rwMonthRows","rwExposureRows","rwCorrRows","rwWalkRows"])$(id).replaceChildren();mbLineChart("rwChart",[],[])}
 finally{rwBusy=false;$("rwRun").disabled=$("rwWalk").disabled=false}
}
function rwScreenCalculate(){
 const d=rwDates().to,key=$("rwUniverse").value+"|"+d;
 if(rwScreenKey!==key){rwScreen=RW.screen(rwContext(),d);rwScreenKey=key}
 return rwScreen;
}
function rwScreenSelection(){
 const q=$("rwSearch").value.trim().toLowerCase(),f=$("rwScreenFilter").value;
 return rwScreen.filter(r=>(!q||(r.symbol+" "+r.company).toLowerCase().includes(q))&&(f==="all"||(f==="obv"?Number.isFinite(r.obv)&&r.obv>0:r[f]===true)));
}
function rwScreenRender(){
 const rows=rwScreenSelection(),limit=Number($("rwLimit").value)||20;
 const scored=rwScreen.filter(r=>Number.isFinite(r.score)).length;
 $("rwScreenNote").textContent=(rwScreenKey||"Not calculated")+" · "+rows.length+" matches · "+scored+"/"+rwScreen.length+" complete scores. Missing inputs stay unavailable. Close-only trend and contraction proxies are not OHLC patterns.";
 rwTable("rwScreenRows",rows.slice(0,limit).map(r=>[rwStockCell(r),rwDisplay(r.score),r.covered+"%",rwDisplay(r.rs),percent(r.consistency),r.rsi.map(rwDisplay).join(" / "),rwDisplay(r.ratio),rwDisplay(r.obv),...["breakout20","high52","emaCross","stage2","contraction","divergence","baseBreak","archiveHigh"].map(k=>rwFlag(r[k]))]),"Calculate the screen or change the filters.",16);
}
function rwRotationRun(){
 try{const {from,to}=rwDates(),period=$("rwRotationPeriod").value,g=engine.official.find(g=>g.key===$("rwRotationGroup").value),a=rwAssets().find(a=>a.key===$("rwRotationGroup").value),ds=engine.dates.filter(d=>d>=from&&d<=to);rwRotationRows=[];
  const anchors=ds.filter((d,i)=>i===ds.length-1||d.slice(0,7)!==ds[i+1].slice(0,7)).slice(-36);
  function val(r){if(r.error||r.indexGap)return null;if($("rwRotationType").value==="sectors")return engine.groupResult(g,r)?.change??null;return a?engine.actions.returns(a.key,r.baseIndex,r.endIndex):null}
  function pair(r){const x=val(r),b=engine.groupResult(engine.benchmark50,r)?.change;return {value:x,rs:Number.isFinite(x)&&Number.isFinite(b)?x-b:null}}
  for(const date of anchors){const current=engine.range(period,date),previous=current.error?{error:true}:engine.range(period,current.base),x=pair(current),y=pair(previous),delta=Number.isFinite(x.rs)&&Number.isFinite(y.rs)?x.rs-y.rs:null;rwRotationRows.push({date,value:x.value,rs:x.rs,delta,quadrant:MB.quadrant(x.rs,delta)})}
  rwTable("rwRotationRows",rwRotationRows.slice().reverse().map(r=>[r.date,percent(r.value),rwDisplay(r.rs),rwDisplay(r.delta),r.quadrant]),"No valid historical rotation.",5);rwDrawRotation();
 }catch(e){rwRotationRows=[];rwTable("rwRotationRows",[],e.message,5);rwDrawRotation()}
}
function rwDrawRotation(){
 const canvas=mbCanvas("rwRotationChart");if(!canvas)return;
 const {ctx,w,h}=canvas,rows=rwRotationRows.filter(r=>Number.isFinite(r.rs)&&Number.isFinite(r.delta));
 if(!rows.length){ctx.fillText("Insufficient verified rotation data.",22,h/2);return}
 const left=52,right=22,top=28,bottom=36,maxX=Math.max(1,...rows.map(r=>Math.abs(r.rs)))*1.18,maxY=Math.max(1,...rows.map(r=>Math.abs(r.delta)))*1.18;
 const x=v=>left+(v+maxX)/(2*maxX)*(w-left-right),y=v=>top+(maxY-v)/(2*maxY)*(h-top-bottom);
 ctx.strokeStyle="#a5afba";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x(0),top);ctx.lineTo(x(0),h-bottom);ctx.moveTo(left,y(0));ctx.lineTo(w-right,y(0));ctx.stroke();
 ctx.fillStyle="#607084";ctx.textAlign="left";ctx.fillText("Improving",left,top-10);ctx.fillText("Lagging",left,h-bottom+12);ctx.textAlign="right";ctx.fillText("Leading",w-right,top-10);ctx.fillText("Weakening",w-right,h-bottom+12);ctx.textAlign="center";ctx.fillText("RS vs Nifty 50 (pp)",(left+w-right)/2,h-5);ctx.fillText("Δ RS (pp)",left+16,12);
 ctx.strokeStyle="#2563eb";ctx.lineWidth=2;ctx.beginPath();let prior=false;
 for(const r of rwRotationRows){if(!Number.isFinite(r.rs)||!Number.isFinite(r.delta)){prior=false;continue}if(prior)ctx.lineTo(x(r.rs),y(r.delta));else ctx.moveTo(x(r.rs),y(r.delta));prior=true}ctx.stroke();
 for(const [i,r] of rows.entries()){ctx.fillStyle=i===rows.length-1?"#087c61":"#2563eb";ctx.beginPath();ctx.arc(x(r.rs),y(r.delta),i===rows.length-1?5:3,0,Math.PI*2);ctx.fill();if(i===0||i===rows.length-1){ctx.textAlign="left";ctx.fillText(dateLabel(r.date),Math.min(w-65,x(r.rs)+6),Math.max(top+10,y(r.delta)-8))}}
}
function rwDownload(text,filename,kind="text/plain"){const url=URL.createObjectURL(new Blob([text],{type:kind})),a=node("a");a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url)}
function rwImportValidate(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw)||!Array.isArray(raw.fundamentals)||!Array.isArray(raw.events)||raw.fundamentals.length>5000||raw.events.length>10000)throw Error("Expected fundamentals and events arrays.");
 const clean=(s,max)=>{if(typeof s!=="string"||!s.trim()||s.length>max)throw Error("Invalid text/source");return s.trim()};
 const symbol=s=>{s=E.nrm(s);if(!E.validSymbol(s))throw Error("Invalid NSE symbol");return s};
 const date=d=>{if(!E.dateOK(d))throw Error("Invalid date");return d};
 const fields=["revenueGrowth","profitGrowth","roe","roce","debtEquity","promoterHolding","pledged"];
 const fundamentals=raw.fundamentals.map(r=>{const x={symbol:symbol(r.symbol),asOf:date(r.asOf),source:clean(r.source,300)};for(const f of fields){const v=r[f];if(v!==null&&v!==undefined&&!Number.isFinite(v))throw Error("Numeric or null fundamental values required");x[f]=v??null}return x});
 const events=raw.events.map(r=>({symbol:symbol(r.symbol),date:date(r.date),type:clean(r.type,100),title:clean(r.title,500),source:clean(r.source,300)}));
 return {fundamentals,events};
}
function rwImported(){try{return rwImportValidate(JSON.parse(localStorage.getItem(rwDataKey)||'{"fundamentals":[],"events":[]}'))}catch(e){return {fundamentals:[],events:[]}}}
function rwStockReport(){
 try{const asOf=rwDates().to,r=rwScreenCalculate().find(x=>x.key===$("rwStock").value);if(!r)throw Error("Select a stock.");
  const b=rwImported(),fund=b.fundamentals.filter(x=>x.symbol===r.symbol&&x.asOf<=asOf).sort((a,b)=>b.asOf.localeCompare(a.asOf))[0],ca=(engine.actions.byKey.get(r.key)||[]).filter(e=>e.ex_date<=asOf),events=b.events.filter(e=>e.symbol===r.symbol&&e.date<=asOf).sort((a,b)=>b.date.localeCompare(a.date));
  rwReportText=[r.symbol+" — "+r.company,"Analysis date: "+asOf,"NSE close: "+rwMoney(r.price),"Sector bucket: "+r.sector,"Complete leadership score: "+rwDisplay(r.score)+" / 100 ("+r.covered+"% inputs available)","3M RS vs Nifty 50: "+rwDisplay(r.rs)+" pp; Top-20 consistency: "+percent(r.consistency),"RSI D / W / M: "+r.rsi.map(rwDisplay).join(" / "),"Relative volume: "+rwDisplay(r.ratio)+"×; 20-session OBV change: "+rwDisplay(r.obv),"20-session close breakout: "+rwFlag(r.breakout20)+"; 52-week close high: "+rwFlag(r.high52),"EMA crossover: "+rwFlag(r.emaCross)+"; Stage 2 trend proxy: "+rwFlag(r.stage2)+"; volatility contraction proxy: "+rwFlag(r.contraction),"Confirmed closing-low RSI divergence: "+rwFlag(r.divergence)+"; closing-base breakout: "+rwFlag(r.baseBreak)+"; available-history high: "+rwFlag(r.archiveHigh),"Chartink: https://chartink.com/stocks-new?symbol="+encodeURIComponent(r.symbol),"Rule-based observations, not predictive or a trade recommendation."].join("\n");
  $("rwReportBody").replaceChildren(chartinkLabel(r.symbol,"indicator-symbol"),node("div","",rwReportText));
  $("rwFundData").textContent=fund?"Imported source: "+fund.source+" · period "+fund.asOf+"\n"+Object.entries(fund).filter(([k])=>!["symbol","asOf","source"].includes(k)).map(([k,v])=>k+": "+rwDisplay(v)).join(" · ")+"\nImported figures are user-supplied; not independently verified or point-in-time publication dates.":"No imported fundamental data for this stock / date.";
  rwTable("rwEventRows",[...ca.map(e=>[e.ex_date,chartinkCell(r.symbol),"Corporate action",String(e.reason||e.purpose||e.status||"Review"),"NSE action audit"]),...events.map(e=>[e.date,chartinkCell(r.symbol),e.type,e.title,e.source])].sort((a,b)=>String(b[0]).localeCompare(String(a[0]))),"No matching recorded or imported events; not evidence that no announcement exists.",5);
 }catch(e){rwReportText="";$("rwReportBody").textContent=e.message;$("rwFundData").textContent="";$("rwEventRows").replaceChildren()}
}
const rwBackupKeys=[storage.sector,storage.watch,storage.view,"stockstory.management.settings.v1","stockstory.volume.settings.v1","stockstory.history.settings.v1","stockstory.strategy.settings.v1","stockstory.momentum.settings.v1","stockstory.pullback.settings.v1","stockstory.breakout.settings.v1","stockstory.analysis.settings.v1","stockstory.health.settings.v1","stockstory.market-breadth.settings.v1","stockstory.portfolio-lab.settings.v1","stockstory.signal-analytics.settings.v1",rwKey];
function rwBackupValidate(s){
 if(s.length>2e6)throw Error("Backup too large.");const x=JSON.parse(s);if(x.schema!==1||x.app!=="Stock Story preferences"||!x.preferences||typeof x.preferences!=="object"||Array.isArray(x.preferences))throw Error("Not a Stock Story preference backup.");
 const clean={};for(const [k,v] of Object.entries(x.preferences)){if(!rwBackupKeys.includes(k)||typeof v!=="string"||v.length>500000)throw Error("Unexpected preference key/value");const obj=JSON.parse(v);if(k===storage.sector||k===storage.watch){if(!Array.isArray(obj))throw Error("Invalid list")}else if(!obj||typeof obj!=="object"||Array.isArray(obj))throw Error("Invalid preference object");clean[k]=v}return clean;
}
async function rwReportLoad(){
 $("rwPublishedNote").textContent="Loading published reports…";try{const res=await fetch("./data/research_report.json",{cache:"no-store"});if(!res.ok)throw Error("Report unavailable until next successful publish.");const f=await res.json();if(f.schema!==1||!Array.isArray(f.rows))throw Error("Invalid report");rwPublished=f.rows;
 $("rwPublishedNote").textContent="Generated "+(f.generatedAt?ist.format(new Date(f.generatedAt))+" IST":"unavailable")+" · market snapshot "+f.asOf+" · recorded archive since "+(f.archiveSince?ist.format(new Date(f.archiveSince))+" IST":"unavailable")+". Entry events are not independent trades.";
 rwTable("rwPublishedRows",rwPublished.map(r=>[r.label,r.from+" → "+r.to,percent(r.nifty50),percent(r.nifty500),r.entries??"—",Object.entries(r.counts||{}).map(([k,v])=>"S"+k+": "+v).join(" · ")||"—",r.coverage]),"No report periods.",7);
 rwTable("rwWatchRows",(Array.isArray(f.watchlist)?f.watchlist:[]).map(r=>[r.universe,r.rank,rwStockCell(r),percent(r.return),r.asOf]),"No verified watchlist data.",5);
 }catch(e){rwPublished=[];$("rwPublishedNote").textContent=e.message;rwTable("rwPublishedRows",[],e.message,7);rwTable("rwWatchRows",[],e.message,5)}
}
function rwInit(){
 for(const [k,v] of Object.entries(RW.DEFAULT))$("rw"+k).value=String(v);$("rwMonthly").value="70";
 for(const id of ["rwFrom","rwTo"]){$(id).min=engine.earliest;$(id).max=engine.latest}
 $("rwFrom").value=engine.earliest&&engine.earliest>"2026-01-01"?engine.earliest:"2026-01-01";$("rwTo").value=engine.latest;
 const p=readPrefs(rwKey)||{};for(const id of rwFields){if(["rwStock","rwRotationGroup"].includes(id)){rwLastChoice[id]=p[id];continue}if($(id).tagName.toLowerCase()==="select")restoreChoice(id,p[id]);else if(typeof p[id]==="string"&&!["rwFrom","rwTo"].includes(id))$(id).value=p[id]}
 restoreDate("rwFrom",p.rwFrom,p.latestSeen);restoreDate("rwTo",p.rwTo,p.latestSeen,true);rwUpdateChoices();
 for(const id of rwFields)$(id).addEventListener("change",()=>{if(id==="rwUniverse"||id==="rwRotationType")rwUpdateChoices();if(["rwUniverse","rwFrom","rwTo"].includes(id)){rwScreen=[];rwScreenKey="";rwScreenRender()}if(id!=="rwMode"&&!["rwScreenFilter","rwSearch","rwLimit","rwRotationType","rwRotationGroup","rwRotationPeriod","rwStock"].includes(id)&&rwResult){$("rwStatus").textContent="Settings changed. Previous results remain displayed; run again to apply current settings."}if(id==="rwMode"||id==="rwSource")rwRender();rwSave();if(["rwScreenFilter","rwSearch","rwLimit"].includes(id))rwScreenRender()});
 $("rwSearch").addEventListener("input",()=>{rwSave();rwScreenRender()});
 $("rwRun").onclick=()=>rwRun();$("rwWalk").onclick=()=>rwRun(true);$("rwScreenRun").onclick=()=>{try{rwScreenCalculate();rwScreenRender()}catch(e){$("rwScreenNote").textContent=e.message}};
 $("rwRotationRun").onclick=rwRotationRun;$("rwStockRun").onclick=rwStockReport;$("rwReportLoad").onclick=rwReportLoad;
 $("rwDataApply").onclick=()=>{try{const cleaned=rwImportValidate(JSON.parse($("rwImportData").value)),prior=rwImported();const map=(rows,key)=>[...new Map(rows.map(x=>[key(x),x])).values()];const next={fundamentals:map([...prior.fundamentals,...cleaned.fundamentals],x=>x.symbol+"|"+x.asOf+"|"+x.source),events:map([...prior.events,...cleaned.events],x=>[x.symbol,x.date,x.title,x.source].join("|"))};rwImportValidate(next);localStorage.setItem(rwDataKey,JSON.stringify(next));$("rwDataNote").textContent="Saved "+next.fundamentals.length+" fundamentals and "+next.events.length+" events locally; source accuracy is your responsibility.";rwStockReport()}catch(e){$("rwDataNote").textContent="Import rejected: "+e.message}};
 $("rwBackup").onclick=()=>{rwSave();persistView();const preferences={};for(const k of rwBackupKeys){const v=localStorage.getItem(k);if(v!==null)preferences[k]=v}rwDownload(JSON.stringify({schema:1,app:"Stock Story preferences",preferences},null,2),"stockstory-preferences.json","application/json")};
 $("rwBackupPreview").onclick=()=>{try{rwBackupDraft=rwBackupValidate($("rwBackupInput").value);$("rwBackupNote").textContent=Object.keys(rwBackupDraft).length+" preference entries validated. Restore replaces those keys only; save your current backup first.";$("rwBackupApply").disabled=false}catch(e){rwBackupDraft=null;$("rwBackupApply").disabled=true;$("rwBackupNote").textContent=e.message}};
 $("rwBackupInput").addEventListener("input",()=>{rwBackupDraft=null;$("rwBackupApply").disabled=true});
 $("rwBackupApply").onclick=()=>{if(!rwBackupDraft)return;try{const old=Object.fromEntries(Object.keys(rwBackupDraft).map(k=>[k,localStorage.getItem(k)]));try{for(const [k,v] of Object.entries(rwBackupDraft))localStorage.setItem(k,v)}catch(e){for(const [k,v] of Object.entries(old)){if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v)}throw e}$("rwBackupApply").disabled=true;$("rwBackupNote").textContent="Preferences restored; refreshing.";location.reload()}catch(e){$("rwBackupNote").textContent="Unable to restore: "+e.message}};
 $("rwTradesCsv").onclick=()=>{if(rwResult)momentumDownload([["Symbol","Strategy","Signal date","Available date","Prior regime","Entry","Entry price","Quantity","Exit","Exit fill","Mark","Net P&L","MFE %","MAE %","Status","Reason"],...rwResult.trades.map(t=>[t.symbol,RW.names[t.strategy],t.signalDate,t.date,t.regime,t.entry,t.entryPrice,t.qty,t.exit,t.exitPrice,t.mark,t.pnl,t.mfe,t.mae,t.status,t.reason])],"Stock-Story-Research-Trades.csv")};
 $("rwCompareCsv").onclick=()=>momentumDownload([["Model","Signals","Closed","Open / review","Return %","Win %","Profit factor","Max drawdown %","Coverage"],...rwCompare.map(x=>[x.label,x.signals,x.closed,x.open.length,x.trades.length?x.ret:null,x.win,x.pf,x.trades.length?x.drawdown:null,x.complete])],"Stock-Story-Research-Comparison.csv");
 $("rwWalkCsv").onclick=()=>momentumDownload([["Train from","Train through","Test from","Test through","Stop %","Target %","Train return %","Train trades","Test return %","Test trades","Test drawdown %","Selected"],...rwFolds.flatMap(f=>f.candidates.map(c=>[f.trainFrom,f.trainTo,f.testFrom,f.testTo,c.stop,c.target,c.ret,c.closed,f.best===c?f.test?.ret:null,f.best===c?f.test?.closed:null,f.best===c?f.test?.drawdown:null,f.best===c]))],"Stock-Story-Walk-Forward.csv");
 $("rwScreenCsv").onclick=()=>momentumDownload([["Stock","Company","Sector","Score","Input coverage","3M RS","Consistency","Daily RSI","Weekly RSI","Monthly RSI","Volume ratio","20D OBV","20D breakout","52W close high","EMA crossover","Trend","Contraction","RSI divergence","Base breakout","Available-history high"],...rwScreenSelection().map(r=>[r.symbol,r.company,r.sector,r.score,r.covered,r.rs,r.consistency,...r.rsi,r.ratio,r.obv,r.breakout20,r.high52,r.emaCross,r.stage2,r.contraction,r.divergence,r.baseBreak,r.archiveHigh])],"Stock-Story-Leadership.csv");
 $("rwRotationCsv").onclick=()=>momentumDownload([["Date","Return %","RS pp","RS change pp","Quadrant"],...rwRotationRows.map(r=>[r.date,r.value,r.rs,r.delta,r.quadrant])],"Stock-Story-Rotation-Trail.csv");
 $("rwReportCsv").onclick=()=>{if(rwReportText)rwDownload(rwReportText,"Stock-Story-Research.txt")};
 $("rwPublishedCsv").onclick=()=>momentumDownload([["Period","From","Through","Nifty 50 %","Nifty 500 %","Recorded entries","Coverage"],...rwPublished.map(r=>[r.label,r.from,r.to,r.nifty50,r.nifty500,r.entries,r.coverage])],"Stock-Story-Periodic-Reports.csv");
}
