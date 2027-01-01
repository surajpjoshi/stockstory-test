// Exercise generated HTML, UI event handlers, chart rendering calls and state using a compact DOM harness.
const fs=require("fs"),vm=require("vm"),assert=require("assert");
const html=fs.readFileSync("index.html","utf8");
const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
assert.equal(scripts.length,7);
let drawCalls=0,downloadBlob=null;
const ctx2d=new Proxy({}, {get:(target,key)=>key in target?target[key]:(...args)=>{if(key==="lineTo")drawCalls++},set:(target,key,value)=>{target[key]=value;return true}});
class El{
 constructor(tag="div"){this.tagName=tag.toLowerCase();this.children=[];this._value="";this._text="";this.className="";this.style={};this.attributes={};this.events={};this.dataset={};this.hidden=false;this.disabled=false;this.offsetWidth=180;this.offsetHeight=140;this.classList={contains:n=>this.className.split(" ").includes(n),add:n=>{if(!this.classList.contains(n))this.className=(this.className+" "+n).trim()},remove:n=>this.className=this.className.split(" ").filter(x=>x!==n).join(" "),toggle:n=>{if(this.classList.contains(n)){this.classList.remove(n);return false}this.classList.add(n);return true}}}
 get textContent(){return this._text+this.children.map(x=>typeof x==="string"?x:x.textContent).join("")}
 set textContent(v){this._text=String(v);this.children=[]}
 get text(){return this.textContent}
 get options(){return this.children.filter(c=>c.tagName==="option")}
 get selectedIndex(){return Math.max(0,this.options.findIndex(o=>o.value===this.value))}
 get value(){return this.tagName==="select"?(this._value||this.options[0]?.value||""):this._value}
 set value(v){this._value=String(v)}
 append(...c){for(const x of c){if(typeof x==="object")x.parent=this;this.children.push(x)}}
 replaceChildren(...c){this.children=[];this._text="";if(this.tagName==="select")this._value="";this.append(...c)}
 setAttribute(k,v){this.attributes[k]=String(v)}
 addEventListener(k,fn){this.events[k]=fn}
 fire(k,extra={}){this.events[k]?.({target:this,preventDefault(){},...extra})}
 click(){if(!this.disabled)this.onclick?.({preventDefault(){}})}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this)}
 getContext(){return ctx2d}
 getBoundingClientRect(){return {left:0,top:0,width:1200,height:425}}
 querySelector(q){return collapses.find(x=>q.includes(x.dataset.target))}
}
function makeControls(){const ids={};
for(const m of html.matchAll(/<([a-z][\w-]*)\b[^>]*?\bid="([^"]+)"[^>]*>/gi)){ids[m[2]]=new El(m[1]);if(/\bhidden\b/.test(m[0]))ids[m[2]].hidden=true}
for(const m of html.matchAll(/<select\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/select>/gi)){const el=ids[m[1]];for(const o of m[2].matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi)){const opt=new El("option");opt.value=o[1].match(/value="([^"]*)"/)?.[1]||o[2];opt.textContent=o[2].replaceAll("&gt;",">").replaceAll("&lt;","<");el.append(opt);if(/\bselected\b/.test(o[1]))el.value=opt.value}}
const collapses=["benchmarkBody","strengthBody","chartBody","rankingBody","volumeBody","indicatorsBody"].map(target=>{const el=new El("button");el.dataset.target=target;return el});return {ids,collapses}}
let {ids,collapses}=makeControls();
// Test-only volume fixtures; never written to the project's NSE snapshot.
const volFixture=JSON.parse(scripts[1]),volConstituents=JSON.parse(scripts[0]);
const volPharma=volConstituents.indices.find(i=>i.name==="Nifty Pharma"),volMembers=volPharma.stocks.filter(s=>volFixture.stocks[s.isin]).slice(0,2);
assert.equal(volMembers.length,2);
volFixture.volume_dates=volFixture.dates.slice(-21);volFixture.volumes={};
for(const date of volFixture.volume_dates)volFixture.coverage[date].volume="ok";
volMembers.forEach((stock,i)=>volFixture.volumes[stock.isin]=[...Array(20).fill(100),i===0?300:150]);
scripts[1]=JSON.stringify(volFixture);
ids["nse-data"].textContent=scripts[0];ids["price-data"].textContent=scripts[1];ids["momentum-data"].textContent=scripts[3];ids["pullback-data"].textContent=scripts[4];ids["stock-analysis-data"].textContent=scripts[5];
const document={getElementById:id=>ids[id]||null,createElement:t=>new El(t),querySelectorAll:()=>collapses,addEventListener(){},body:new El("body")};
const local=new Map([["nse-index-monitor.my-sectors.v1",JSON.stringify([{id:"custom-example",name:"Cyber Security",symbols:["QUICKHEAL","TAC","TECHD","EMUDHRA","IVALUE","ADSL","SECURKLOUD","SAKSOFT","UNKNOWN-SYMBOL"]}])],["nse-index-monitor.my-stocks.v1",JSON.stringify([{symbol:"TCS"},{symbol:"RELIANCE"}])]]);
const session=new Map(),store=map=>({getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)});
const context={document,console,Intl,Date,Blob,URL:{createObjectURL:b=>{downloadBlob=b;return "blob:test"},revokeObjectURL(){}},location:{protocol:"file:",hostname:"",pathname:"/Stock-Story-v1.0.html"},localStorage:store(local),sessionStorage:store(session),setTimeout:()=>0,clearTimeout(){},requestAnimationFrame:cb=>cb(),ResizeObserver:class{observe(){}},devicePixelRatio:1,addEventListener(){}};
context.window=context;vm.createContext(context);vm.runInContext(scripts[2],context);vm.runInContext(scripts[6],context);
assert.equal(ids.dashboardPage.hidden,false);assert.equal(ids.performancePage.hidden,true);assert.equal(ids.technicalPage.hidden,true);
assert.equal(ids.dashGroupRows.children.length,6);assert.equal(ids.dashLagRows.children.length,6);assert(ids.dashRegime&&ids.dashParticipation&&ids.dashSignalRows);assert(!ids.dashStrongest&&!ids.dashSetups);assert(!ids.dashStockCards&&!ids.dashStockLimit&&!ids.dashRS&&!ids.breadthTab);assert(!ids.breadthPage.hidden);assert(html.indexOf('id="dashboardPage"')<html.indexOf('id="breadthPage"')&&html.indexOf('id="breadthPage"')<html.indexOf('id="screenerPage"'));
assert(ids.dashMarketCards);assert(ids.dashRange.textContent.includes("5 trading intervals"));
const lastWeek=ids.dashEnd.value;
ids.dashPrev.click();assert.notEqual(ids.dashEnd.value,lastWeek);ids.dashNext.click();assert.equal(ids.dashEnd.value,lastWeek);
ids.dashGroupLimit.value="3";ids.dashGroupLimit.fire("change");assert.equal(ids.dashGroupRows.children.length,4);
const firstGroupLinks=ids.dashGroupRows.children[1].children[1],firstGroup=firstGroupLinks.children[0].textContent;
firstGroupLinks.children[1].click();assert.equal(ids.technicalPage.hidden,false);assert.equal(ids.dashboardPage.hidden,true);assert.equal(ids.performancePage.hidden,true);assert.equal(ids.performancePeriodFilter.hidden,true);assert(ids.indicatorSubtitle.textContent.includes(firstGroup));
assert.equal(ids.technicalEnd.value,lastWeek);
ids.dashboardTab.click();assert.equal(ids.dashboardPage.hidden,false);assert.equal(ids.analysisFilters.hidden,true);
ids.dashGroupRows.children[1].children[1].children[0].click();assert.equal(ids.performancePage.hidden,false);assert.equal(ids.period.value,"1W");assert(ids.chartTitle.textContent.includes(firstGroup));
ids.category.value="all";ids.category.fire("change");ids.group.value="sectoral-indices/nifty-pharma";ids.group.fire("change");ids.period.value="1M";ids.period.fire("change");
assert.equal(ids.group.value,"sectoral-indices/nifty-pharma");
assert.equal(ids.benchmarkSelected.children[1].textContent,"+8.83%");
assert.equal(ids.benchmark50.children[1].textContent,"-0.85%");
assert.equal(ids.benchmark500.children[1].textContent,"-0.89%");
assert.equal(ids.rankingRows.children.length,10);
assert.equal(ids.rankingRows.children[0].children[1].textContent,"SAILIFE");
assert.equal(ids.rankingRows.children[0].children[5].textContent,"+22.81%");
assert.equal(ids.chartLegend.children.length,13);assert(drawCalls>0);
ids.chartCanvas.fire("keydown",{key:"ArrowLeft"});assert.equal(ids.chartTooltip.hidden,false);assert(ids.chartTooltip.children.slice(1).every(x=>x.children[1].textContent==="0.00%"));
// Compare rendered hover labels with independently sorted real NSE returns
// at two different sessions, including benchmarks and the 13-series cap.
const E=require("./stockstory_engine.js"),engine=E.createEngine(JSON.parse(scripts[0]),JSON.parse(scripts[1]));
const group=engine.official.find(g=>g.label==="Nifty Pharma"),r=engine.range("1M");

// The new independent tab shows ranked sessions, leader frequency and a
// historical rank matrix; it does not change the active performance filters.
ids.historyTab.click();assert.equal(ids.historyPage.hidden,false);assert.equal(ids.performancePage.hidden,true);assert.equal(ids.analysisFilters.hidden,true);
assert.equal(ids.histGroup.value,engine.benchmark500.key);
assert.equal(ids.histWindow.value,"3M");assert.equal(ids.histPeriod.value,"1M");assert.equal(ids.histSummaryRows.children.length,20);
const actualHistory=engine.historicalRanking({assets:engine.members(engine.benchmark500),window:"3M",rankingPeriod:"1M",topN:10});
assert.equal(ids.histMatrixHead.children.length,actualHistory.sessions.length+1);
assert.equal(ids.histSummaryRows.children[0].children[0].children[0].textContent,actualHistory.rows[0].label);
assert.equal(ids.histSummaryRows.children[0].children[1].textContent,actualHistory.rows[0].appearances+" / "+actualHistory.validSessions);
assert.equal(ids.histDayRows.children.length,10);
ids.histWindow.value="10D";ids.histWindow.fire("change");assert.equal(ids.histMatrixHead.children.length,11);
ids.histWindow.value="30D";ids.histWindow.fire("change");assert.equal(ids.histMatrixHead.children.length,31);
ids.histNextPage.click();assert(ids.histResultCount.textContent.startsWith("21–"));
ids.histSearch.value="RELIANCE";ids.histSearch.fire("input");assert(ids.histSummaryRows.children[0].textContent.includes("RELIANCE"));assert.equal(ids.histSummaryRows.children[0].children[0].children[0].href,"https://chartink.com/stocks-new?symbol=RELIANCE");assert.equal(ids.histMatrixRows.children[0].children[0].children[0].href,"https://chartink.com/stocks-new?symbol=RELIANCE");
ids.histCsv.click();const histBlob=downloadBlob;histBlob.text().then(csv=>{assert(csv.includes("Top N appearances"));assert(csv.includes("Rank 2026-12-28"));assert(csv.includes("RELIANCE"))}).catch(e=>{console.error(e);process.exitCode=1});
ids.histSearch.value="";ids.histSearch.fire("input");ids.histMode.value="groups";ids.histMode.fire("change");assert(ids.histGroupField.hidden);assert.equal(ids.histScope.value,"Sectoral");assert.notEqual(ids.histSummaryRows.children[0].children[0].children[0].tagName,"a");assert(ids.histSummarySub.textContent.includes("Sectoral"));
ids.histFilter.value="consistent";ids.histFilter.fire("change");
ids.histThreshold.value="90";ids.histThreshold.fire("change");for(const row of ids.histSummaryRows.children)if(row.children.length===10)assert(row.children[0].textContent.includes("Consistent leader"));
ids.histMode.value="stocks";ids.histMode.fire("change");ids.histScope.value="watch";ids.histScope.fire("change");ids.histFilter.value="all";ids.histFilter.fire("change");assert.equal(ids.histSummaryRows.children.length,2);assert(ids.histWarning.textContent.includes("covers the entire universe"));
ids.performanceTab.click();assert.equal(ids.performancePage.hidden,false);assert.equal(ids.historyPage.hidden,true);

function expectedAt(index,limit,exclude=""){
 const stocks=engine.rankRows(engine.stockRanking(group,r).priced,"high",limit).rows.map(x=>({label:x.label,change:engine.stockSeries(x,r)[index]}));
 const benchmarks=[engine.benchmark50,group,engine.benchmark500].map(g=>({label:g.label,change:engine.groupSeries(engine.groupResult(g,r),r)[index]}));
 return [...stocks,...benchmarks].filter(x=>x.label!==exclude).sort((a,b)=>{const af=Number.isFinite(a.change),bf=Number.isFinite(b.change);return af!==bf?af?-1:1:af&&a.change!==b.change?b.change-a.change:a.label.localeCompare(b.label)});
}
function hoverAt(index){ids.chartCanvas.fire("pointermove",{clientX:65+(1200-65-22)*index/(r.dates.length-1),clientY:100})}
function renderedHoverLabels(){return ids.chartTooltip.children.filter(el=>el.className==="tooltip-row").map(el=>el.children[0].children[1].textContent)}
function assertHoverOrder(index,limit,exclude=""){
 hoverAt(index);const expected=expectedAt(index,limit,exclude);
 assert.deepEqual(renderedHoverLabels(),expected.slice(0,13).map(x=>x.label));
 if(expected.length>13)assert.equal(ids.chartTooltip.children.at(-1).textContent,"+"+(expected.length-13)+" more visible series");
 return renderedHoverLabels();
}
const mid=assertHoverOrder(2,10);
const end=assertHoverOrder(r.dates.length-1,10);assert(ids.chartTooltip.children.some(el=>el.className==="tooltip-row"&&el.children[0].children[1].tagName==="a"));
assert.notDeepEqual(mid,end,"hover order must depend on hovered session");
const hiddenLabel=ids.chartLegend.children[0].children[1].textContent;
const chartLink=(el,sym)=>{assert.equal(el.tagName,"a");assert.equal(el.href,"https://chartink.com/stocks-new?symbol="+encodeURIComponent(sym));assert.equal(el.target,"_blank");assert(el.rel.includes("noopener"));};
chartLink(ids.chartLegend.children[0].children[1],hiddenLabel);
ids.chartLegend.children[0].children[0].click();assert.equal(ids.chartLegend.children[0].children[0].attributes["aria-pressed"],"false");
assertHoverOrder(2,10,hiddenLabel);assert(!renderedHoverLabels().includes(hiddenLabel));
ids.showLines.click();assert.equal(ids.chartLegend.children[0].children[0].attributes["aria-pressed"],"true");
assert(ids.chartLegend.children.slice(-3).every(x=>x.tagName==="button"));
chartLink(ids.rankingRows.children[0].children[1].children[0],"SAILIFE");chartLink(ids.rankingRows.children[0].children[2].children[0],"SAILIFE");
ids.stockLimit.value="20";ids.stockLimit.fire("change");assert(ids.chartLegend.children.length>13);
assertHoverOrder(2,20);assertHoverOrder(r.dates.length-1,20);
ids.stockLimit.value="10";ids.stockLimit.fire("change");
console.log("Hover ranking verified: date-specific descending returns, benchmarks, hidden series, and highest-13 limit.");
ids.technicalTab.click();assert.equal(ids.performancePage.hidden,true);assert.equal(ids.technicalPage.hidden,false);assert.equal(ids.indicatorRows.children.length,engine.members(group).length);
assert.equal(ids.volumeFactor.value,"3");
ids.volumeScope.value="selected";ids.volumeScope.fire("change");assert.equal(ids.volumeRows.children.length,1);assert(ids.volumeRows.children[0].textContent.includes("3.00×"));chartLink(ids.volumeRows.children[0].children[0].children[0],volMembers[0].symbol);chartLink(ids.volumeRows.children[0].children[0].children[1],volMembers[0].symbol);
ids.volumeFactor.value="1.5";ids.volumeFactor.fire("change");assert.equal(ids.volumeRows.children.length,2);
assert(ids.volumeRows.children[1].textContent.includes("1.50×"));
ids.volumeSort.value="symbol";ids.volumeSort.fire("change");assert.equal(ids.volumeRows.children.length,2);
ids.volumeSearch.value=volMembers[0].symbol;ids.volumeSearch.fire("input");assert.equal(ids.volumeRows.children.length,1);
ids.volumeCsv.click();downloadBlob.text().then(csv=>{assert(csv.includes("Previous 20-session average volume"));assert(csv.includes(volMembers[0].symbol))}).catch(e=>{console.error(e);process.exitCode=1});
ids.volumeSearch.value="";ids.volumeSearch.fire("input");ids.volumeFactor.value="3";ids.volumeFactor.fire("change");ids.volumeSort.value="ratio";ids.volumeSort.fire("change");
ids.technicalEnd.value=volFixture.dates.at(-2);ids.technicalEnd.fire("change");assert(ids.volumeRows.textContent.includes("No stocks have a complete"));ids.technicalLatest.click();assert(ids.volumeRows.children[0].textContent.includes("3.00×"));
assert(ids.indicatorSectorHead.textContent.includes("Nifty Pharma"));assert(ids.indicatorAvailability.textContent.includes("Monthly RSI requires"));
const sampleIndicator=ids.indicatorRows.children[0];chartLink(sampleIndicator.children[0].children[0],sampleIndicator.children[0].children[0].textContent);assert.equal(sampleIndicator.children.length,13);assert.equal(sampleIndicator.children[12].textContent,"—");
ids.indicatorSearch.value="BIOCON";ids.indicatorSearch.fire("input");assert.equal(ids.indicatorRows.children.length,1);assert(ids.indicatorRows.children[0].children[0].textContent.includes("BIOCON"));
ids.indicatorSearch.value="";ids.indicatorSearch.fire("input");
ids.indicatorSort.value="9";ids.indicatorSort.fire("change");
const finiteRSI=ids.indicatorRows.children.map(r=>Number(r.children[10].textContent)).filter(Number.isFinite);assert(finiteRSI.every((v,i)=>i===0||finiteRSI[i-1]>=v));
ids.indicatorDirection.value="asc";ids.indicatorDirection.fire("change");
const ascending=ids.indicatorRows.children.map(r=>Number(r.children[10].textContent)).filter(Number.isFinite);assert(ascending.every((v,i)=>i===0||ascending[i-1]<=v));
ids.indicatorCsv.click();assert(downloadBlob);
downloadBlob.text().then(csv=>{assert(csv.includes("Vs Nifty 500 6M (pp)"));assert(csv.includes("Monthly RSI(14)"))}).catch(e=>{console.error(e);process.exitCode=1});
ids.performanceTab.click();assert.equal(ids.performancePage.hidden,false);assert.equal(ids.technicalPage.hidden,true);
const initialRange=ids.rangeNote.textContent;ids.prevPeriod.click();assert.notEqual(ids.rangeNote.textContent,initialRange);ids.nextPeriod.click();assert.equal(ids.rangeNote.textContent,initialRange);
ids.period.value="Custom";ids.period.fire("change");ids.from.value="2026-11-27";ids.from.fire("change");ids.to.value="2026-12-28";ids.to.fire("change");assert.equal(ids.benchmarkSelected.children[1].textContent,"+8.83%");
ids.search.value="BIOCON";ids.search.fire("input");assert.equal(ids.rankingRows.children.length,1);assert.equal(ids.rankingRows.children[0].children[1].textContent,"BIOCON");ids.downloadCsv.click();assert(downloadBlob);ids.search.value="";ids.search.fire("input");
ids.category.value="Sectoral";ids.category.fire("change");assert.equal(ids.group.options.length,34);ids.strengthRows.children[0].click();assert(ids.chartTitle.textContent.includes(ids.group.options[ids.group.selectedIndex].text));
ids.category.value="custom";ids.category.fire("change");assert.equal(ids.group.options.length,1);assert(ids.benchmarkSelected.children[2].textContent.includes("8/9"));assert.equal(ids.missingDetails.hidden,false);assert(ids.missingList.textContent.includes("UNKNOWN-SYMBOL"));
ids.period.value="1D";ids.period.fire("change");assert.equal(ids.benchmarkSelected.children[2].textContent,"Equal-weighted · 8/9 members priced");
ids.category.value="watch";ids.category.fire("change");assert.equal(ids.group.options.length,1);assert.equal(ids.rankingRows.children.length,2);ids.technicalTab.click();assert.equal(ids.indicatorRows.children.length,2);assert(ids.indicatorSectorHead.textContent.includes("My Stocks"));ids.performanceTab.click();
ids.category.value="combined";ids.category.fire("change");assert.equal(ids.group.options.length,109);
ids.stockMode.value="loss";ids.stockMode.fire("change");for(const row of ids.rankingRows.children)if(row.children.length===8)assert(row.children[5].textContent.startsWith("-"));
ids.fullscreen.click();assert(ids.chartSection.classList.contains("fullscreen"));ids.fullscreen.click();assert(!ids.chartSection.classList.contains("fullscreen"));collapses[0].click();assert(ids.benchmarkBody.hidden);collapses[0].click();assert(!ids.benchmarkBody.hidden);
ids.updatePrices.click();assert(ids.updateMessage.textContent.includes("start_dashboard.bat"));
ids.manageLink.click();assert(ids.updateMessage.textContent.includes("standalone preview"));
downloadBlob.text().then(csv=>{assert(csv.includes("BIOCON"));assert(csv.includes("Vs Nifty 50 (pp)"));console.log("Stock Story UI tests passed: real benchmark and ranking rendering, chart drawing/tooltip/legend, navigation, custom dates, filter/search/export, sector drilldown, custom groups, watchlist, combined universe, collapse/full-screen, and manual-update instructions.")}).catch(e=>{console.error(e);process.exitCode=1})

// Persist and reload every group of filters on a fresh DOM and session.
const change=(id,value,event="change")=>{ids[id].value=value;ids[id].fire(event)};
const capture=names=>Object.fromEntries(names.map(id=>[id,ids[id].value]));
const check=expected=>{for(const [id,v] of Object.entries(expected))assert.equal(ids[id].value,v,id)};
function reopen(hash="",pricesSource=scripts[1],legacySession=new Map(),preferences=local){
 ({ids,collapses}=makeControls());ids["nse-data"].textContent=scripts[0];ids["price-data"].textContent=pricesSource;ids["momentum-data"].textContent=scripts[3];ids["pullback-data"].textContent=scripts[4];ids["stock-analysis-data"].textContent=scripts[5];
 const fresh={...context,location:{...context.location,hash},localStorage:store(preferences),sessionStorage:store(legacySession)};
 fresh.window=fresh;vm.createContext(fresh);vm.runInContext(scripts[2],fresh);vm.runInContext(scripts[6],fresh);return fresh;
}
ids.dashboardTab.click();
change("dashScope","Thematic");change("dashGroupLimit","3");ids.dashPrev.click();
const dashPrefs=capture(["dashScope","dashGroupLimit","dashEnd"]);
ids.performanceTab.click();change("category","Sectoral");change("group",group.key);change("period","Custom");change("from","2026-11-27");change("to","2026-12-24");change("stockLimit","20");change("stockMode","high");change("strengthLimit","5");change("strengthMode","low");change("search","BIOCON","input");collapses[0].click();
const perfPrefs=capture(["category","group","period","from","to","stockLimit","stockMode","strengthLimit","strengthMode","search"]);
const originalLegend=ids.chartLegend.children[0].children[0];originalLegend.click();
ids.technicalTab.click();change("technicalEnd","2026-12-24");change("volumeScope","nifty500");change("volumeFactor","1.5");change("volumeSort","symbol");change("volumeSearch","TCS","input");change("indicatorSearch","BIOCON","input");change("indicatorSort","9");change("indicatorDirection","asc");
const techPrefs=capture(["technicalEnd","volumeScope","volumeFactor","volumeSort","volumeSearch","indicatorSearch","indicatorSort","indicatorDirection"]);
ids.historyTab.click();change("histMode","stocks");change("histScope","group");change("histGroup",group.key);change("histWindow","30D");change("histPeriod","1W");change("histTop","5");change("histEnd","2026-12-24");change("histThreshold","70");change("histFilter","leaders");change("histSort","average");change("histPageSize","10");change("histSearch","BIOCON","input");change("histSession",ids.histSession.options[5].value);
const histPrefs=capture(["histMode","histScope","histGroup","histWindow","histPeriod","histTop","histEnd","histThreshold","histFilter","histSort","histPageSize","histSearch","histSession"]);
reopen();assert.equal(ids.historyPage.hidden,false);check(histPrefs);ids.dashboardTab.click();check(dashPrefs);ids.performanceTab.click();check(perfPrefs);assert(ids.benchmarkBody.hidden);assert.equal(ids.chartLegend.children[0].children[0].attributes["aria-pressed"],"false");ids.technicalTab.click();check(techPrefs);ids.historyTab.click();check(histPrefs);
// Latest dates must roll forward without changing explicit history/custom dates.
ids.dashboardTab.click();ids.dashLatest.click();ids.technicalTab.click();ids.technicalLatest.click();ids.historyTab.click();ids.histLatest.click();
const newer=JSON.parse(scripts[1]);const newDate=E.shiftDays(newer.dates.at(-1),1);newer.dates.push(newDate);newer.coverage[newDate]={index:"ok",stocks:"ok",volume:"ok"};for(const a of [...Object.values(newer.indices),...Object.values(newer.stocks)])a.closes.push(a.closes.at(-1));
reopen("#history",JSON.stringify(newer));assert.equal(ids.histEnd.value,newDate);assert.equal(ids.histSession.value,newDate);ids.dashboardTab.click();assert.equal(ids.dashEnd.value,newDate);ids.technicalTab.click();assert.equal(ids.technicalEnd.value,newDate);ids.performanceTab.click();assert.equal(ids.to.value,perfPrefs.to);assert.equal(ids.from.value,perfPrefs.from);
// Existing v1.4.2 sessionStorage settings migrate; invalid option falls back.
const oldSession=new Map([["stockstory.view.v1",JSON.stringify({category:"Sectoral",group:group.key,period:"3M",stockLimit:"15",strengthMode:"not-valid"})]]);
const newStorage=new Map();
reopen("#performance",scripts[1],oldSession,newStorage);assert.equal(ids.period.value,"3M");assert.equal(ids.stockLimit.value,"15");assert.equal(ids.strengthMode.value,"high");assert(newStorage.has("stockstory.view.v1"));
reopen("#performance",scripts[1],new Map(),newStorage);assert.equal(ids.period.value,"3M");assert.equal(ids.stockLimit.value,"15");
reopen("#dashboard",scripts[1],new Map(),new Map([["stockstory.view.v1","malformed"]]));assert.equal(ids.dashGroupLimit.value,"5");
console.log("Filter persistence passed: Dashboard, Performance, Technical/volume, historical ranking/session, chart visibility, new session, legacy migration and latest date rollover.");


// The dashboard period is independent of the RS horizon and follows the
// selected date into both analysis views. Exercise every filter on reload.
const periodStorage=new Map();
reopen("#dashboard",scripts[1],new Map(),periodStorage);
assert.equal(ids.dashPeriod.value,"1W");
change("dashGroupLimit","3");
for(const period of E.DASHBOARD_PERIODS){
 change("dashPeriod",period);
 const data=engine.dashboardSummary(engine.official.filter(g=>g.category==="Sectoral"),engine.latest,3,0,period);
 const label=period==="1W"?"Weekly":period,top=data.groups[0],leader=ids.dashGroupRows.children[1];
 const pct=v=>(v>0?"+":"")+v.toFixed(2)+"%";
 assert.equal(ids.dashNifty50.children[1].textContent,pct(data.benchmark50.change));
 assert.equal(ids.dashNifty500.children[1].textContent,pct(data.benchmark500.change));
 assert(ids.dashLeadersTitle.textContent.includes(label));assert(ids.dashLeadersSub.textContent.includes(label));assert(ids.dashBreadth.children[2].textContent.includes(label));
 assert(ids.dashRange.textContent.includes((data.range.dates.length-1)+" trading intervals"));
 assert.equal(leader.children[1].children[0].textContent,top.group.label);
 assert.equal(leader.children[3].textContent,pct(top.group.change));
 assert.equal(top.stocks.length,0);
 leader.children[1].children[0].click();
 assert.equal(ids.period.value,period);assert.equal(ids.performancePage.hidden,false);assert(ids.chartTitle.textContent.includes(top.group.label));
 assert.equal(ids.rangeNote.textContent,ids.dashRange.textContent,"drill-down endpoints differ");
 ids.dashboardTab.click();
 ids.dashGroupRows.children[1].children[1].children[1].click();
 assert.equal(ids.technicalEnd.value,data.range.end);assert(ids.indicatorSubtitle.textContent.includes(top.group.label));
 ids.dashboardTab.click();
}
// A monthly Previous/Next round trip is exact after refreshing mid-navigation.
change("dashPeriod","1M");const periodEnd=ids.dashEnd.value;
ids.dashPrev.click();const previousEnd=ids.dashEnd.value;assert.notEqual(previousEnd,periodEnd);
reopen("#dashboard",scripts[1],new Map(),periodStorage);assert.equal(ids.dashPeriod.value,"1M");assert.equal(ids.dashEnd.value,previousEnd);
ids.dashNext.click();assert.equal(ids.dashEnd.value,periodEnd);
change("dashPeriod","YTD");reopen("#dashboard",scripts[1],new Map(),periodStorage);assert.equal(ids.dashPeriod.value,"YTD");
console.log("Dashboard period UI passed: all six periods, consistent labels/returns, leading-group rows, matching drill-down dates, persistent period and date navigation.");

// Strategy UI: synthetic price series only, using real constituent symbols.
const strategyStorage=new Map([["nse-index-monitor.my-stocks.v1",JSON.stringify([{symbol:"TCS"},{symbol:"RELIANCE"}])]]);
const stratSnapshot=JSON.parse(scripts[0]),stratHistory=JSON.parse(scripts[1]),stratDates=[],stratCoverage={};
for(let d="2024-01-01";d<="2025-04-07";d=E.shiftDays(d,1)){
 const dow=new Date(d+"T00:00:00Z").getUTCDay(),isSession=dow!==0&&dow!==6;stratCoverage[d]={index:isSession?"ok":"missing",stocks:isSession?"ok":"not_checked"};if(isSession)stratDates.push(d);
}
const stratPair=engine.members(engine.benchmark50).filter(a=>["TCS","RELIANCE"].includes(a.label));
assert.equal(stratPair.length,2);
const stratPrices={};for(const a of stratPair){
 const closes=stratDates.map((d,i)=>a.label==="RELIANCE"?100+i:d>="2025-04-04"?250:d==="2025-04-02"?250:d==="2025-04-03"?110:d==="2025-04-01"?100:((Number(d.slice(0,4))-2024)*12+Number(d.slice(5,7))-1)%2===0?100:110);
 stratPrices[a.key]={symbol:a.label,company:a.company,isin:a.isin,closes:closes.map(x=>x+200)};
}
const strategyFixture=JSON.stringify({...stratHistory,dates:stratDates,coverage:stratCoverage,stocks:stratPrices,indices:{},volume_dates:[],volumes:{}});
reopen("#strategy",strategyFixture,new Map(),strategyStorage);
assert.equal(ids.strategyPage.hidden,false);assert.equal(ids.dashboardPage.hidden,true);assert.equal(ids.analysisFilters.hidden,true);
change("strategyScope","watch");
assert.equal(ids.strategyRows.children.length,2);
assert(ids.strategyRows.children[0].textContent.includes("TCS"));assert(ids.strategyRows.children[0].textContent.includes("04 Apr 25"));assert(ids.strategyRows.children[0].textContent.includes("Above 70"));
chartLink(ids.strategyRows.children[0].children[0].children[0],"TCS");chartLink(ids.strategyRows.children[0].children[0].children[1],"TCS");
assert(ids.strategyRows.children[1].textContent.includes("Date unavailable"));
change("strategyCrossWindow","1");assert(ids.strategyRows.children[0].textContent.includes("No stocks match"));
change("strategyEnd","2025-04-04");assert.equal(ids.strategyRows.children.length,1);assert(ids.strategyRows.children[0].textContent.includes("New crossover"));
ids.strategyCsv.click();downloadBlob.text().then(csv=>{assert(csv.includes("2025-04-04"));assert(csv.includes("TCS"));assert(csv.includes("Crossed above 70 date"))}).catch(e=>{console.error(e);process.exitCode=1});
change("strategySearch","TCS","input");change("strategySort","rsi");
const savedStrategy=capture(["strategyRule","strategyScope","strategyGroup","strategyEnd","strategyCrossWindow","strategySort","strategySearch"]);
reopen("",strategyFixture,new Map(),strategyStorage);assert(!ids.strategyPage.hidden);check(savedStrategy);
change("strategyScope","group");assert(!ids.strategyGroupField.hidden);change("strategyGroup",engine.benchmark50.key);assert(ids.strategyAsOf.textContent.includes("Nifty 50"));
ids.strategyLatest.click();assert.equal(ids.strategyEnd.value,"2025-04-07");ids.dashboardTab.click();assert(ids.strategyPage.hidden);
console.log("Strategy UI passed: tab navigation, scope and date, new and unknown crossings, Chartink links, CSV, saved filters, and latest date.");

// Monthly Momentum report is independent of RSI filters and persists choices.
const momHolding={key:"I1",symbol:"TCS",company:"Tata Consultancy Services Ltd.",qty:10,entry:"2025-01-01",entry_price:100,cost:1001.5,close:110,value:1100,pnl:98.5,return:9.84,rank:5};
const momTrade={date:"2025-01-01",signal:"2024-12-31",action:"BUY",key:"I1",symbol:"TCS",company:momHolding.company,qty:10,price:100,gross:1000,fee:1.5,net:1001.5,pnl:null,rank:5,reason:"Highest eligible rank / vacancy"};
const momMonth={month:"2025-01",signal:"2024-12-31",execution:"2025-01-01",as_of:"2025-01-31",status:"complete",opening:1000000,closing:1000098.5,return:.00985,benchmark:1,excess:-.99015,cash:998998.5,fees:1.5,realized:0,unrealized:98.5,drawdown:0,buys:1,sells:0,holds:0,regime:"invest",nifty:24000,dma:23000,eligible:10,covered:20,universe_size:200,rankings:[{key:"I1",symbol:"TCS",company:momHolding.company,rank:5,return:15,turnover:300000000}],holdings:[momHolding],trades:[momTrade]};
const momP=(u,v)=>({universe:u,variant:v,status:"complete",summary:{value:1000098.5,cash:998998.5,return:.00985,benchmark:1,excess:-.99015,drawdown:0,realized:0,unrealized:98.5,fees:1.5,closed:0,wins:0,win_rate:null,as_of:"2025-01-31",holdings:1},months:[momMonth],trades:[momTrade],equity:[{date:"2025-01-01",value:1000000,benchmark:1000000},{date:"2025-01-31",value:1000098.5,benchmark:1010000}]});
const momData={schema:1,as_of:"2025-01-31",capital:1000000,sections:{backtest:["Nifty 200","Nifty 500"].flatMap(u=>["basic","filtered"].map(v=>momP(u,v))),paper:[]},preview:{"Nifty 500":{date:"2025-01-31",ranks:momMonth.rankings,eligible:10,coverage:20,universe_size:500,nifty:24000,dma:23000}},limitations:["Test data only"]};
scripts[3]=JSON.stringify(momData);
const momPrefs=new Map();reopen("#strategy",scripts[1],new Map(),momPrefs);
change("strategyRule","monthly-momentum");assert(!ids.momentumPanel.hidden);assert(ids.rsiStrategyPanel.hidden);
assert.equal(ids.momentumComparison.children.length,4);assert.equal(ids.momentumMonthlyRows.children.length,1);assert.equal(ids.momentumHoldRows.children.length,1);assert(ids.momentumTradeRows.children[0].textContent.includes("BUY"));chartLink(ids.momentumHoldRows.children[0].children[0].children[0],"TCS");
change("momentumUniverse","Nifty 500");change("momentumVariant","basic");change("momentumYear","2025");change("momentumMonth","2025-01");
const mPrefs=capture(["strategyRule","momentumMode","momentumUniverse","momentumVariant","momentumYear","momentumMonth"]);
ids.momentumMonthlyCsv.click();downloadBlob.text().then(csv=>assert(csv.includes("2025-01"))).catch(e=>{console.error(e);process.exitCode=1});
ids.momentumPreviewBtn.click();assert(ids.momentumRankSub.textContent.includes("PROVISIONAL"));
reopen("#strategy",scripts[1],new Map(),momPrefs);check(mPrefs);assert(!ids.momentumPanel.hidden);assert(ids.momentumHoldTitle.textContent.includes("2025-01"));
change("momentumMode","paper");assert(ids.momentumMonthlyRows.children[0].textContent.includes("No forward paper trade month yet"));
change("strategyRule","monthly-rsi-70");assert(ids.momentumPanel.hidden);assert(!ids.rsiStrategyPanel.hidden);
console.log("Momentum UI passed: comparison, selected monthly report, holdings/trades, Chartink links, export, provisional ranking, separate paper view and filter persistence.");

// Strategy 3: genuine watchlist calculation plus test-only derived hourly report.
// No synthetic records are written to the real site.
const pbAsset=stratPair.find(a=>a.label==="TCS");
scripts[4]=JSON.stringify({schema:1,state:"ready",hourly_as_of:"2025-04-07T12:15:00+05:30",first_hour:"2025-04-07T09:15:00+05:30",rows:[{key:pbAsset.key,symbol:"TCS",monthlyAsOf:"2025-04-07",hourlyRSI:27,previousHourlyRSI:24,hourlyAsOf:"2025-04-07T12:15:00+05:30",setup:{time:"2025-04-07T11:15:00+05:30"},signal:{time:"2025-04-07T12:15:00+05:30",price:250},status:"BUY SIGNAL",events:[{type:"BUY SIGNAL",time:"2025-04-07T12:15:00+05:30"}],trades:[]}],notes:["Test only"]});
const pbPrefs=new Map(strategyStorage);reopen("#strategy",strategyFixture,new Map(),pbPrefs);
change("strategyRule","monthly-hourly-pullback");assert(!ids.pullbackPanel.hidden&&ids.rsiStrategyPanel.hidden&&ids.momentumPanel.hidden);
change("pullbackUniverse","watch");assert(ids.pullbackRows.textContent.includes("BUY SIGNAL"));assert(ids.pullbackRows.textContent.includes("CROSS DATE UNKNOWN"));assert(ids.pullbackMonthlyRows.textContent.includes("2025-04"));chartLink(ids.pullbackRows.children[0].children[0].children[0],"TCS");
change("pullbackStatus","BUY SIGNAL");change("pullbackSearch","TCS","input");change("pullbackMonth","2025-04");
const pPrefs=capture(["strategyRule","pullbackUniverse","pullbackStatus","pullbackSearch","pullbackMonth"]);reopen("#strategy",strategyFixture,new Map(),pbPrefs);check(pPrefs);assert.equal(ids.pullbackRows.children.length,1);
scripts[4]=JSON.stringify({schema:1,state:"needs_token",rows:[]});reopen("#strategy",strategyFixture,new Map(),pbPrefs);change("pullbackStatus","all");assert(ids.pullbackWarning.textContent.includes("Hourly data not connected"));assert(ids.pullbackRows.textContent.includes("NO HOURLY DATA"));assert(ids.pullbackTradesCsv.disabled);
console.log("Pullback UI passed: third independent strategy, saved filters, Chartink links, monthly report, and unavailable-hourly-data state.");

// Replay a derived entry opportunity when the percentage / RSI controls change.
const testReplay=JSON.parse(JSON.stringify({schema:1,scenario_version:1,state:"ready",hourly_as_of:"2025-04-07T15:30:00+05:30",first_hour:"2025-04-07T09:15:00+05:30",rows:[{key:pbAsset.key,symbol:"TCS",monthlyAsOf:"2025-04-07",monthlyRSI:75,crossDate:"2025-04-04",hourlyRSI:72,previousHourlyRSI:55,hourlyAsOf:"2025-04-07T15:30:00+05:30",scenario:{tail:[],mark:{time:"2025-04-07T15:30:00+05:30",price:280,day:"2025-04-07"},candidates:[{signal:{type:"BUY SIGNAL",time:"2025-04-07T11:15:00+05:30",price:250,rsi:27,previousRSI:24,crossDate:"2025-04-04"},setups:[{time:"2025-04-07T10:15:00+05:30",rsi:24}],entry:{time:"2025-04-07T11:15:00+05:30",price:250},frontier:[{time:"2025-04-07T12:15:00+05:30",ret:5,rsi:45,fill:{time:"2025-04-07T12:15:00+05:30",price:262.5}},{time:"2025-04-07T13:15:00+05:30",ret:8,rsi:70,fill:{time:"2025-04-07T13:15:00+05:30",price:270}}]}]}}],notes:["Test only"]}));
scripts[4]=JSON.stringify(testReplay);reopen("#strategy",strategyFixture,new Map(),pbPrefs);
assert.equal(ids.pullbackStop.value,"5");assert.equal(ids.pullbackTarget.value,"10");assert.equal(ids.pullbackExitRSI.value,"70");
assert(ids.pullbackTradeRows.textContent.includes("Hourly RSI exit"));
ids.pullbackTarget.value="4";ids.pullbackApply.click();assert(ids.pullbackTradeRows.textContent.includes("Profit target"));
ids.pullbackStop.value="7.5";ids.pullbackExitRSI.value="80";ids.pullbackApply.click();
reopen("#strategy",strategyFixture,new Map(),pbPrefs);assert.equal(ids.pullbackStop.value,"7.5");assert.equal(ids.pullbackTarget.value,"4");assert.equal(ids.pullbackExitRSI.value,"80");assert(ids.pullbackTradeRows.textContent.includes("Profit target"));
ids.pullbackStop.value="-1";ids.pullbackApply.click();assert(ids.pullbackExitNote.textContent.includes("Previous settings retained"));
console.log("Strategy 3 flexible exits, instant recalculation, validation and saved settings passed.");

assert(ids.pbTradeCount.textContent.includes("1 BUY signals"));
assert(ids.pbReasonRows.textContent.includes("Profit target"));
assert(ids.pbGross.textContent.includes("12.50"));assert(ids.pbNet.textContent.includes("11.73"));
ids.pullbackFee.value="0";ids.pullbackFee.fire("change");assert(ids.pbNet.textContent.includes("12.50"));
reopen("#strategy",strategyFixture,new Map(),pbPrefs);assert.equal(ids.pullbackFee.value,"0");assert(ids.pbNet.textContent.includes("12.50"));
assert(!ids.pullbackAnalysisCsv.disabled);ids.pullbackAnalysisCsv.click();assert(downloadBlob);
console.log("Paper-trading analysis: summary, reason, cost math, saved fee and CSV passed.");
// Percentage-only mode and capital-based portfolio share the selected scenario.
testReplay.scenario_version=2;testReplay.rows[0].scenario.version=2;testReplay.rows[0].scenario.candidates[0].forced={time:"2025-04-07T13:15:00+05:30",price:270};
scripts[4]=JSON.stringify(testReplay);reopen("#strategy",strategyFixture,new Map(),pbPrefs);
assert.equal(ids.pullbackCapital.value,"100000");assert.equal(ids.pullbackSlots.value,"5");
ids.pullbackCapital.value="200000";ids.pullbackSlots.value="2";ids.pullbackTarget.value="20";ids.pullbackExitRSI.value="40";ids.pullbackExitMode.value="percentage";ids.pullbackExitMode.fire("change");ids.pullbackApply.click();
assert(ids.pullbackExitRSI.disabled);assert(ids.pfInitial.textContent.includes("2,00,000.00"));assert(ids.pbPortfolioRows.textContent.includes("400"));assert(ids.pbPortfolioRows.textContent.includes("Open"));assert(!ids.pbPortfolioRows.textContent.includes("Monthly RSI no longer above 70"));
reopen("#strategy",strategyFixture,new Map(),pbPrefs);assert.equal(ids.pullbackCapital.value,"200000");assert.equal(ids.pullbackSlots.value,"2");assert.equal(ids.pullbackExitMode.value,"percentage");
ids.pullbackExitMode.value="combined";ids.pullbackExitMode.fire("change");ids.pullbackApply.click();
assert(!ids.pullbackExitRSI.disabled);assert(ids.pbPortfolioRows.textContent.includes("Hourly RSI exit"));
ids.pbPortfolioCsv.click();assert(downloadBlob);
console.log("Capital and percentage-only mode UI, portfolio ledger, reload persistence, combined mode and CSV passed.");

// Derived v3 trail events are replayed without additional network requests.
testReplay.scenario_version=3;const ts=testReplay.rows[0].scenario;ts.version=3;
ts.trailEvents=[
 ["2025-04-07T12:15:00+05:30",265,45,"2025-04-07T12:15:00+05:30",265],
 ["2025-04-07T13:15:00+05:30",290,75,"2025-04-07T13:15:00+05:30",290],
 ["2025-04-07T14:15:00+05:30",275,60,"2025-04-07T14:15:00+05:30",274]
];ts.candidates[0].trail=[0,1,2];ts.yearEndMark=ts.mark;
scripts[4]=JSON.stringify(testReplay);reopen("#strategy",strategyFixture,new Map(),pbPrefs);
change("pullbackExitMode","trailing");assert(!ids.pbTrailActivationField.hidden&&ids.pullbackTarget.disabled);
ids.pullbackTrailTrigger.value="5";ids.pullbackTrailDistance.value="3";ids.pullbackApply.click();
assert(ids.pullbackTradeRows.textContent.includes("Trailing stop"));
assert.equal(ids.pbCompareRows.children.length,4);assert(ids.pbCompareRows.textContent.includes("Hourly RSI 70"));
assert(!ids.pbCompareCsv.disabled);ids.pbCompareCsv.click();assert(downloadBlob);
reopen("#strategy",strategyFixture,new Map(),pbPrefs);assert.equal(ids.pullbackExitMode.value,"trailing");assert.equal(ids.pullbackTrailDistance.value,"3");
change("pullbackTrailActivation","rsi");assert(ids.pbTrailTriggerField.hidden&&!ids.pbTrailRSIField.hidden);
ids.pullbackTrailRSI.value="65";ids.pullbackTrailHourlyExit.value="on";ids.pullbackTrailHourlyExit.fire("change");assert(!ids.pullbackExitRSI.disabled);
ids.pullbackTrailMonthlyExit.value="on";ids.pullbackApply.click();
reopen("#strategy",strategyFixture,new Map(),pbPrefs);assert.equal(ids.pullbackTrailActivation.value,"rsi");assert.equal(ids.pullbackTrailRSI.value,"65");assert.equal(ids.pullbackTrailMonthlyExit.value,"on");
console.log("Trailing UI controls, dynamic exits, four-way comparison, CSV, and saved settings passed.");
// Period switch filters only the report, not the current stock watchlist.
const oldWatch=ids.pullbackRows.textContent;
change("pullbackPeriod","forward");assert(ids.pbPortfolioSub.textContent.includes("2027+"));assert(ids.pfEquity.textContent.includes("2,00,000.00"));assert(ids.pbPortfolioRows.textContent.includes("No"));assert.equal(ids.pullbackRows.textContent,oldWatch);assert.equal(ids.pbCompareRows.children.length,4);
reopen("#strategy",strategyFixture,new Map(),pbPrefs);assert.equal(ids.pullbackPeriod.value,"forward");assert(ids.pbPortfolioSub.textContent.includes("2027+"));
change("pullbackPeriod","historical");assert(ids.pbPortfolioSub.textContent.includes("2026"));assert(!ids.pullbackTradesCsv.disabled);
console.log("Independent paper replay period filter, zero-trade forward starting balance, historical comparison and persistence passed.");


reopen("#analysis",scripts[1],new Map(),new Map());assert(!ids.analysisPage.hidden&&ids.strategyPage.hidden);assert.equal(ids.saRankRows.children.length,20);assert(ids.saStockTitle.textContent.length>0);assert(ids.saWarning.textContent.includes("unavailable"));change("saUniverse","Nifty 500");change("saPeriod","1M");assert.equal(ids.saRankRows.children.length,20);const saChoice=ids.saStock.options[2].value;change("saStock",saChoice);ids.saStop.value="7.5";ids.saStop.fire("change");assert(ids.saScenarios.textContent.includes("7.5%"));ids.saExport.click();assert(downloadBlob);assert(ids.saRankRows.children[2].className.includes("sa-selected"));
console.log("Stock Analysis tab, independent index selection, ranking period, stock detail, stop and CSV passed.");

// Strategy 4 lazy report loading and saved independent settings.
(async()=>{
 const be=context.StockStoryBreakout,assets=engine.members(engine.official.find(g=>g.label==="Nifty 500"));
 const r=be.leaders(engine,assets,"3M",engine.latest).rows[0];assert(r,"Need a verified Top 20 gainer fixture");
 const d=engine.latest,tm=d+"T15:30:00+05:30",pivot=E.shiftDays(d,-7)+"T15:30:00+05:30";
 const event={pivot,level:100,time:tm,price:105,volume:300,avg:100,lower:[3],entry:0,retest:null,fail:null};
 const frame={mark:{time:tm,price:105},levels:{3:{time:pivot,confirmed:tm,price:100,lower:true}},events:[event],entries:[{time:tm,open:null,frontier:[]}],variants:{"3|0":[0]},ranges:[[pivot,tm,3]],barCount:3};
 const data={schema:1,state:"partial",asOf:d,generatedAt:tm,coverage:{planned_daily:1,daily_checked:1,pending_hourly_ranges:1},rows:{[r.key]:{symbol:r.label,company:r.company,frames:{daily:frame}}}};
 context.fetch=async path=>({ok:path==="./data/breakout_report.json",json:async()=>data});
 const prefs=new Map(),fresh=reopen("#strategy",scripts[1],new Map(),prefs);
 change("strategyRule","swing-breakout");await new Promise(resolve=>setImmediate(resolve));
 assert(!ids.breakoutPanel.hidden&&ids.pullbackPanel.hidden&&ids.rsiStrategyPanel.hidden);
 assert(ids.boSignalRows.textContent.includes(r.label));assert(ids.boSignalRows.textContent.includes("3.00×"));assert(ids.boWatchRows.children[0].children[1].className.includes("stock-name-cell"));assert(ids.boSignalRows.children[0].children[0].className.includes("stock-name-cell"));assert(ids.boWarning.textContent.includes("PARTIAL"));
 assert(ids.boPaperRows.textContent.includes("daily"));
 ids.boSignalCsv.click();assert((await downloadBlob.text()).includes("BO volume"));
 change("boVolume","4");assert(ids.boSignalRows.textContent.includes("No matching"));
 change("boVolume","0");change("boFrame","daily");change("boCapital","250000");change("boBuffer","0.5");change("boMode","any");
 reopen("#strategy",scripts[1],new Map(),prefs);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(ids.strategyRule.value,"swing-breakout");assert.equal(ids.boFrame.value,"daily");assert.equal(ids.boCapital.value,"250000");assert.equal(ids.boBuffer.value,"0.5");assert.equal(ids.boMode.value,"any");
 change("boPeriod","Custom");assert(!ids.boCustomStartField.hidden&&!ids.boCustomEndField.hidden);
 // Sharded report loads only the saved selected timeframe and preserves metadata.
 const shardPath="data/breakout_shards/daily-000.json",metadata={...data,format:"sharded",shards:[{frame:"daily",path:shardPath,keys:[r.key]}],rows:{[r.key]:{symbol:r.label,company:r.company,frames:{daily:{mark:frame.mark,levels:frame.levels}}}}};
 const requests=[];context.fetch=async path=>{requests.push(path);return {ok:true,json:async()=>path.endsWith("breakout_report.json")?metadata:{schema:1,frame:"daily",rows:{[r.key]:frame}}}};
 reopen("#strategy",scripts[1],new Map(),new Map());change("strategyRule","swing-breakout");change("boFrame","daily");await new Promise(resolve=>setImmediate(resolve));
 assert(requests.includes("./"+shardPath));assert(ids.boSignalRows.textContent.includes(r.label));assert.equal(ids.boFrame.value,"daily");
 console.log("Swing Breakout UI: async report, historical signals, volume threshold, paper portfolio, CSV, custom date controls, persisted filters and timeframe shards passed.");
 // Health is a distinct page with data-only fetches; never loads replay shards.
 const healthRequests=[],healthPrefs=new Map(),receipt={schema:1,last:{mode:"daily",state:"partial",generated_at:tm,nse_as_of:d,stages:{prices:"success",analysis:"failure"},run_id:"123"},slots:{}};
 const boHealth={...metadata,rows:{[r.key]:{symbol:r.label,current:true,dailyVerified:d,frames:{daily:{mark:frame.mark}}}},freshness:{daily:{expected:d,latest:d,current:1,total:1},hourly:{latest:null,available:0,total:1}},coverage:{pending_hourly_ranges:3}};
 const delivery={schema:1,updatedAt:tm,channels:{telegram:{configured:true,enabled:true,status:"sent",lastSuccess:tm,sent:7,uncertain:0},email:{configured:true,enabled:true,status:"ready"}}};
 let failStatus=false;
 context.fetch=async path=>{healthRequests.push(path);const result=path.endsWith("update_status.json")&&!failStatus?receipt:path.endsWith("breakout_report.json")?boHealth:path.endsWith("alert_delivery.json")?delivery:path.endsWith("alert_feed.json")?{schema:1,generatedAt:tm,marketAsOf:d,sources:{3:"partial"},events:[]}:path.startsWith("https://api.github.com/")?{workflow_runs:[{id:123,display_title:"Stock Story daily",status:"in_progress",created_at:tm,updated_at:tm}]}:null;return {ok:!!result,json:async()=>result}};
 reopen("#health",scripts[1],new Map(),healthPrefs);await new Promise(resolve=>setImmediate(resolve));
 assert(!ids.healthPage.hidden&&ids.dashboardPage.hidden&&ids.analysisFilters.hidden);assert(ids.caStatus.textContent.includes("Unverified price gaps"));change("caFilter","Review");change("caSearch","TEST","input");assert.equal(ids.caFilter.value,"Review");
 assert(ids.healthSources.textContent.includes("Swing breakout hourly"));assert(ids.healthStages.textContent.includes("failure"));assert(ids.healthTelegram.textContent.includes("Sent"));assert(ids.healthGapScope.options.some(o=>o.value==="Swing breakout hourly"));assert(!healthRequests.some(p=>p.includes("breakout_shards")));assert(healthRequests.includes("./update_status.json"));
 change("healthState","issues");change("healthGapScope","Swing breakout hourly");change("healthGapSearch",r.label,"input");assert(ids.healthSources.textContent.includes("Partial")||ids.healthSources.textContent.includes("Unavailable"));assert(ids.healthGaps.textContent.includes(r.label));ids.healthSourceCsv.click();assert((await downloadBlob.text()).includes("Source"));ids.healthGapCsv.click();assert((await downloadBlob.text()).includes("Reason"));
 reopen("#health",scripts[1],new Map(),healthPrefs);await new Promise(resolve=>setImmediate(resolve));assert.equal(ids.healthState.value,"issues");assert.equal(ids.healthGapScope.value,"Swing breakout hourly");assert.equal(ids.healthGapSearch.value,r.label);assert.equal(ids.caFilter.value,"Review");assert.equal(ids.caSearch.value,"TEST");
 ids.healthGitHubCheck.click();await new Promise(resolve=>setImmediate(resolve));assert(ids.healthGitHubRows.textContent.includes("in_progress"));assert.equal(ids.healthGitHubWrap.hidden,false);
 failStatus=true;ids.healthRefresh.click();await new Promise(resolve=>setImmediate(resolve));assert(ids.healthFetchStatus.textContent.includes("update_status.json"));assert(ids.healthLatestRun.textContent.includes("Unavailable"));
 const originalUi=scripts[6];scripts[6]=originalUi.replace(/window\.StockStoryHealthReceipt=.*?;\n/,"window.StockStoryHealthReceipt="+JSON.stringify(receipt)+";\n");
 reopen("#health",scripts[1],new Map(),healthPrefs);await new Promise(resolve=>setImmediate(resolve));assert(ids.healthLatestRun.textContent.includes("PARTIAL"));assert(ids.healthFetchStatus.textContent.includes("embedded at website build time"));scripts[6]=originalUi;
 console.log("Data Health UI passed: navigation, evidence-only fetches, saved status/gap filters, coverage gaps, CSV, notification status, live GitHub status and missing report recovery.");

 // Portfolio Lab: independent filters, fixed published S2 capital and lazy S4 load.
 const labFixture={...momData,sections:{...momData.sections,backtest:momData.sections.backtest.map(p=>({...p,start:"2025-01-01",end:"2026-12-31",holdings:[momHolding]}))}};
 scripts[3]=JSON.stringify(labFixture);
 const labPrefs=new Map(),labFetches=[];
 context.fetch=async path=>{labFetches.push(path);return {ok:true,json:async()=>path.endsWith("breakout_report.json")?metadata:{schema:1,frame:"daily",rows:{[r.key]:frame}}}};
 reopen("#portfolio",scripts[1],new Map(),labPrefs);
 assert(!ids.portfolioPage.hidden&&ids.strategyPage.hidden&&ids.analysisFilters.hidden);
 assert.equal(ids.labComparisonRows.children.length,4);assert(ids.labComparisonRows.textContent.includes("Monthly Momentum"));
 assert(ids.labEquity.textContent.includes("10,00,098.50"));assert(ids.labHoldingRows.textContent.includes("TCS"));chartLink(ids.labHoldingRows.children[0].children[0].children[0],"TCS");
 assert(!labFetches.length,"Portfolio Lab must not load breakout shards until requested");
 ids.labCapital.value="250000";ids.labSlots.value="3";ids.labFee.value=".25";ids.labApply.click();assert(ids.labComparisonRows.textContent.includes("2,50,000.00"));assert(ids.labEquity.textContent.includes("10,00,098.50"));
 change("labUniverse","Nifty 200");change("labBenchmark","Nifty 500");change("labTradeStatus","Open");change("labSearch","TCS","input");assert(ids.labTradeRows.textContent.includes("TCS"));
 ids.labTradesCsv.click();assert((await downloadBlob.text()).includes("TCS"));ids.labExport.click();assert((await downloadBlob.text()).includes("Monthly Momentum"));
 reopen("#portfolio",scripts[1],new Map(),labPrefs);assert.equal(ids.labCapital.value,"250000");assert.equal(ids.labSlots.value,"3");assert.equal(ids.labFee.value,"0.25");assert.equal(ids.labUniverse.value,"Nifty 200");assert.equal(ids.labBenchmark.value,"Nifty 500");assert.equal(ids.labSearch.value,"TCS");assert.equal(ids.labTradeStatus.value,"Open");
 change("labUniverse","Nifty 500");change("labDetail","breakout");change("labFrame","daily");ids.labLoad.click();await new Promise(resolve=>setImmediate(resolve));
 assert(labFetches.includes("./"+shardPath));assert(!labFetches.some(p=>p.includes("hourly-")));assert(ids.labDetailNote.textContent.includes("Swing High Breakout"));
 change("labMode","forward");assert(ids.labComparisonRows.textContent.includes("Pending"));assert(ids.labEquity.textContent.includes("—"));
 ids.strategyTab.click();assert(!ids.strategyPage.hidden);assert.equal(ids.boCapital.value,"100000","Lab capital must not overwrite strategy controls");
 console.log("Portfolio Lab UI passed: navigation, independent capital, fixed momentum report, benchmarks, Chartink links, CSV, saved filters, selected-frame lazy load and separate forward period.");

 // Signal Analytics: real UI wiring with isolated verified-price fixtures.
 const sigFixture=JSON.parse(scripts[1]),sigEnd=sigFixture.dates.at(-1),sigStart=sigFixture.dates.at(-6),sigStock=engine.members(engine.benchmark500).find(a=>a.label==="TCS");
 assert(sigStock&&sigStart);
 sigFixture.stocks[sigStock.key].closes=sigFixture.dates.map((_,i)=>i<sigFixture.dates.length-6?100:[100,110,94,102,104,106][i-(sigFixture.dates.length-6)]);
 // Test-only fixture establishes official filing coverage and verified stock closes.
 sigFixture.corporate_actions={schema:1,state:"ready",events:[],ranges:{test:{start:sigStart,end:sigEnd,state:"ok"}}};
 for(const d of sigFixture.dates.slice(-6)){sigFixture.coverage[d].index="ok";sigFixture.coverage[d].stocks="ok"}
 for(let d=sigStart;d<=sigEnd;d=E.shiftDays(d,1))if(!sigFixture.dates.includes(d))sigFixture.coverage[d]={index:"missing",stocks:"missing"};
 const sigEvent=(id,d,extra={})=>({id,strategy:4,kind:"BREAKOUT",stockKey:sigStock.key,symbol:"TCS",company:"Tata Consultancy Services",time:d+"T15:30:00+05:30",frame:"daily",price:100,...extra});
 const sigFeed={schema:1,session:sigEnd,generatedAt:sigEnd+"T20:00:00+05:30",marketAsOf:sigEnd,events:[sigEvent("s1",sigStart),sigEvent("s2",sigEnd,{strategy:3,kind:"BUY SIGNAL",frame:"hourly"})],config:{universe:"Nifty 500"},sources:{}};
 sigFeed.signalAnalytics=require("./signal_analytics").archive(sigFeed,[],sigFeed.generatedAt,sigFeed.config);
 const sigPrefs=new Map();context.fetch=async path=>({ok:true,json:async()=>path.endsWith("alert_feed.json")?sigFeed:{schema:1}});
 reopen("#signals",JSON.stringify(sigFixture),new Map(),sigPrefs);await new Promise(resolve=>setImmediate(resolve));
 assert(!ids.signalsPage.hidden&&ids.portfolioPage.hidden&&ids.analysisFilters.hidden);assert(ids.sigSource.textContent.includes("Persistent archive"));
 assert.equal(ids.sigCount.children[1].textContent,"2");assert.equal(ids.sigCompleted.children[1].textContent,"1");assert(ids.sigCompleted.textContent.includes("1 pending"));assert.equal(ids.sigAvg.children[1].textContent,"+6.00%");assert.equal(ids.sigWin.children[1].textContent,"100.00%");
 assert.equal(ids.sigHorizonRows.children.length,5);assert.equal(ids.sigJournalRows.children.length,2);chartLink(ids.sigJournalRows.children[0].children[0].children[0],"TCS");
 change("sigStatus","pending");assert.equal(ids.sigJournalRows.children.length,1);assert.equal(ids.sigCount.children[1].textContent,"2");
 change("sigStatus","all");change("sigStrategy","4");assert.equal(ids.sigCount.children[1].textContent,"1");change("sigHorizon","5");
 ids.sigTarget.value="8";ids.sigStop.value="4";ids.sigApply.click();assert(ids.sigTargetRate.textContent.includes("+8%"));assert(ids.sigStopRate.textContent.includes("−4%"));
 ids.sigExport.click();const sCsv=await downloadBlob.text();assert(sCsv.includes("60S return %")&&sCsv.includes("TCS")&&sCsv.includes("Selected horizon"));
 ids.sigMonthlyCsv.click();assert((await downloadBlob.text()).includes("Mean MFE %"));
 reopen("#signals",JSON.stringify(sigFixture),new Map(),sigPrefs);await new Promise(resolve=>setImmediate(resolve));assert.equal(ids.sigStrategy.value,"4");assert.equal(ids.sigTarget.value,"8");assert.equal(ids.sigStop.value,"4");assert.equal(ids.sigHorizon.value,"5");
 ids.alertsTab.click();assert(!ids.alertsPage.hidden);assert(ids.signalsPage.hidden);
 console.log("Signal Analytics UI passed: navigation, feed archive, mature/pending outcomes, all horizons, Chartink, independent persisted filters, thresholds, journal status and CSV.");

 // Market Breadth UI: verified synthetic fixture on the existing Nifty 50 cohort.
 const mbFixture=JSON.parse(scripts[1]),mbSnapshot=JSON.parse(scripts[0]),mbBaseEngine=E.createEngine(mbSnapshot,mbFixture),mbGroup=mbBaseEngine.benchmark50,mbAssets=mbBaseEngine.members(mbGroup),mbDates=mbFixture.dates;
 for(let d=mbDates[0];d<=mbDates.at(-1);d=E.shiftDays(d,1))mbFixture.coverage[d]=mbDates.includes(d)?{...mbFixture.coverage[d],index:"ok",stocks:"ok"}:{index:"missing",stocks:"missing"};
 mbFixture.corporate_actions={schema:1,state:"ready",events:[],ranges:{test:{start:mbDates[0],end:mbDates.at(-1),state:"ok"}}};
 for(const [i,a] of mbAssets.entries())if(mbFixture.stocks[a.key])mbFixture.stocks[a.key].closes=mbDates.map((_,j)=>100+j*(i%5===0?-.1:.2));
 mbFixture.indices[mbGroup.key].closes=mbDates.map((_,j)=>1000+j);
 const mbTestEngine=E.createEngine(mbSnapshot,mbFixture),MB=require("./breadth_engine"),mbExpected=MB.aggregate(mbTestEngine,mbTestEngine.members(mbTestEngine.benchmark50)),mbLast=mbExpected.rows.at(-1);
 const mbPrefs=new Map([["stockstory.market-breadth.settings.v1",JSON.stringify({mbUniverse:mbGroup.key,mbWindow:"30D"})]]);let mbFetches=0;
 context.fetch=async path=>{mbFetches++;return {ok:true,json:async()=>sigFeed}};
 const priorDrawCalls=drawCalls;
 reopen("#breadth",JSON.stringify(mbFixture),new Map(),mbPrefs);
 assert(!ids.dashboardPage.hidden&&!ids.breadthPage.hidden&&ids.signalsPage.hidden&&ids.analysisFilters.hidden);
 assert.equal(ids.mbUniverse.value,mbGroup.key);assert.equal(ids.mbWindow.value,"30D");assert.equal(ids.mbAbove200.children[1].textContent,mbLast.maz[2].percent.toFixed(1)+"%");assert(ids.mbRegime.textContent.includes("Bullish"));assert.equal(ids.mbRSIBins.children.length,4);assert.equal(ids.mbHistoryRows.children.length,25);assert(drawCalls>priorDrawCalls);
 assert.equal(mbFetches,0);
 assert.equal(ids.dashRegime.children[1].textContent,"Bullish");assert.equal(ids.dashParticipation.children[1].textContent,mbLast.advance+" ↑ / "+mbLast.decline+" ↓");
 const detailDate=ids.mbEnd.value;ids.dashPrev.click();const dashDate=ids.dashEnd.value,dashBreadthExpected=mbExpected.rows.find(r=>r.date===dashDate);
 assert.notEqual(dashDate,detailDate);assert.equal(ids.mbEnd.value,detailDate);assert.equal(ids.dashParticipation.children[1].textContent,dashBreadthExpected.advance+" ↑ / "+dashBreadthExpected.decline+" ↓");
 ids.mbUseDashboard.click();assert.equal(ids.mbEnd.value,dashDate);ids.mbLatest.click();ids.dashLatest.click();
 for(const panel of ["mbSettingsPanel","mbIndicatorsPanel","mbTrendsPanel","mbRSIPanel","mbRotationPanel","mbHistoryPanel","mbStockPanel","mbContextPanel"])assert.equal(ids[panel].tagName,"details");
 ids.mbHistNext.click();assert(ids.mbHistPage.textContent.includes("26–30"));assert(ids.mbRotationRows.children.length>0);
 change("mbStockFilter","all");change("mbStockSearch","TCS","input");assert(ids.mbStockRows.textContent.includes("TCS"));chartLink(ids.mbStockRows.children[0].children[0].children[0],"TCS");
 ids.mbStockCSV.click();assert((await downloadBlob.text()).includes("TCS"));ids.mbExport.click();assert((await downloadBlob.text()).includes("Eligible 200 DMA"));ids.mbRotationCSV.click();assert((await downloadBlob.text()).includes("RS change pp"));
 ids.mbContextLoad.click();await new Promise(resolve=>setImmediate(resolve));assert.equal(mbFetches,1);assert(ids.mbContextNote.textContent.includes("matching events"));assert(ids.mbContextRows.textContent.includes("RSI Hourly Pullback"));ids.mbContextCSV.click();assert((await downloadBlob.text()).includes("Prior session regime"));
 change("mbThreshold","65");change("mbCoverage","70");change("mbRotationPeriod","3M");change("mbQuadrant","Leading");change("mbSignalHorizon","10");
 reopen("#breadth",JSON.stringify(mbFixture),new Map(),mbPrefs);assert.equal(ids.mbUniverse.value,mbGroup.key);assert.equal(ids.mbThreshold.value,"65");assert.equal(ids.mbCoverage.value,"70");assert.equal(ids.mbRotationPeriod.value,"3M");assert.equal(ids.mbQuadrant.value,"Leading");assert.equal(ids.mbStockSearch.value,"TCS");assert.equal(ids.mbSignalHorizon.value,"10");
 ids.dashboardTab.click();assert(!ids.dashboardPage.hidden&&!ids.breadthPage.hidden);console.log("Market Breadth UI passed: historical charts, denominators, rotation, RSI, Chartink, lazy signal context, CSV and persisted filters.");

 // Workbench uses a test-only verified window, never overwrites live data.
 const rwGroup=mbTestEngine.benchmark500,rwAssets=mbTestEngine.members(rwGroup),rwAsset=rwAssets.find(a=>mbFixture.stocks[a.key]),rwDay=mbDates.at(-12);
 for(const [i,a] of rwAssets.entries())if(mbFixture.stocks[a.key])mbFixture.stocks[a.key].closes=mbDates.map((_,j)=>100+j*(i%5===0?-.1:.2));
 const rwFeed={schema:1,signalAnalytics:{schema:1,startedAt:rwDay+"T09:00:00+05:30",events:[{id:"research-one",strategy:4,kind:"BREAKOUT",stockKey:rwAsset.key,symbol:rwAsset.label,time:rwDay+"T10:00:00+05:30",price:100,firstSeenAt:rwDay+"T11:00:00+05:30"}]}};
 context.fetch=async path=>({ok:true,json:async()=>path.includes("research_report")?{schema:1,asOf:mbDates.at(-1),generatedAt:rwDay,rows:[{label:"Daily",from:rwDay,to:rwDay,nifty50:1,nifty500:2,entries:1,coverage:"Test"}]}:rwFeed});
 const rwPrefs=new Map(),rwContext=reopen("#research",JSON.stringify(mbFixture),new Map(),rwPrefs);
 assert(!ids.researchPage.hidden&&ids.breadthPage.hidden);change("rwFrom",rwDay);change("rwcapital","200000");change("rwhold","2");ids.rwRun.click();await new Promise(resolve=>setImmediate(resolve));
 assert(ids.rwStatus.textContent.includes("1 matching signals"),ids.rwStatus.textContent);assert(ids.rwJournalRows.textContent.includes(rwAsset.label));assert(ids.rwCompareRows.children.length>=6);
 ids.rwTradesCsv.click();assert((await downloadBlob.text()).includes(rwAsset.label));
 change("rwMode","screen");ids.rwScreenRun.click();assert(ids.rwScreenRows.children.length===20);assert(ids.rwScreenNote.textContent.includes("complete scores"));
 change("rwSearch",rwAsset.label,"input");assert(ids.rwScreenRows.textContent.includes(rwAsset.label));ids.rwScreenCsv.click();assert((await downloadBlob.text()).includes("Input coverage"));
 change("rwMode","rotation");ids.rwRotationRun.click();assert(ids.rwRotationRows.children.length>0);
 change("rwMode","research");ids.rwStockRun.click();assert(ids.rwReportBody.textContent.includes("Analysis date"));
 ids.rwImportData.value='{"fundamentals":[],"events":[]}';ids.rwDataApply.click();assert(ids.rwDataNote.textContent.includes("Saved"));
 change("rwMode","reports");ids.rwReportLoad.click();await new Promise(resolve=>setImmediate(resolve));assert(ids.rwPublishedRows.textContent.includes("Daily"));ids.rwBackup.click();const backup=JSON.parse(await downloadBlob.text());assert(backup.preferences["stockstory.research.settings.v1"]);assert(!Object.keys(backup.preferences).some(k=>k.includes("token")));
 ids.rwBackupInput.value=JSON.stringify(backup);ids.rwBackupPreview.click();assert(!ids.rwBackupApply.disabled);
 reopen("#research",JSON.stringify(mbFixture),new Map(),rwPrefs);assert.equal(ids.rwMode.value,"reports");assert.equal(ids.rwcapital.value,"200000");assert.equal(ids.rwSearch.value,rwAsset.label);ids.dashboardTab.click();assert(ids.researchPage.hidden&&!ids.dashboardPage.hidden);
 console.log("Research Workbench UI passed: independent simulation, comparisons, leadership screens, filter persistence, stock report, imports, rotation trail, periodic reports and portable settings.");


 // Consolidated navigation and master screen: test with a small saved watchlist.
 const scPrefs=new Map([["nse-index-monitor.my-stocks.v1",JSON.stringify([{symbol:rwAsset.label}])]]);
 reopen("#screener",JSON.stringify(mbFixture),new Map(),scPrefs);
 assert(!ids.screenerPage.hidden&&ids.performancePage.hidden);
 change("scUniverse","watch");assert(ids.scUniverseCount.children[1].textContent==="1");
 assert(ids.scMatches.children[1].textContent==="1");assert(ids.scRows.children[0].children[0].textContent.includes(rwAsset.label));
 ids["sc-monthly"].checked=true;ids["sc-monthly"].fire("change");assert(ids.scSelected.textContent.includes("1 conditions"));
 reopen("#screener",JSON.stringify(mbFixture),new Map(),scPrefs);assert.equal(ids.scUniverse.value,"watch");assert(ids["sc-monthly"].checked);
 ids.scReset.click();assert(!ids["sc-monthly"].checked);ids["module-dashboard"].click();assert(!ids.dashboardPage.hidden);
 ids["dq-1D"].click();assert.equal(ids.dashPeriod.value,"1D");assert.equal(ids["dq-1D"].attributes["aria-pressed"],"true");
 assert(ids.dashRotationBars.children.length===5);assert(ids.dashPaperRows.children.length>0);assert(ids.dashDataStatus.textContent.includes("NSE close"));
 ids["dq-Custom"].click();assert(!ids.dashFromField.hidden);change("dashFrom",mbDates.at(-4));assert(ids.dashRange.textContent.includes("3 trading intervals"));
 ids["module-performance"].click();assert(!ids.performancePage.hidden&&!ids.breadthTab&&ids.breadthPage.hidden&&ids.technicalTab.hidden);
 // Dashboard shows enabled events in descending time order and only saved watchlist stocks.
 const dashFeed={...sigFeed,events:[...sigFeed.events,sigEvent("mute",sigEnd,{kind:"FAILED BREAKOUT",observedAt:sigEnd+"T16:00:00+05:30"})]};
 context.fetch=async path=>({ok:true,json:async()=>path.endsWith("alert_feed.json")?dashFeed:{schema:1}});
 const dashLocal=new Map([["nse-index-monitor.my-stocks.v1",JSON.stringify([{symbol:"TCS"}])]]);
 reopen("#alerts",JSON.stringify(mbFixture),new Map(),dashLocal);await new Promise(resolve=>setImmediate(resolve));ids.dashboardTab.click();
 assert.equal(ids.dashSignalRows.children.length,2);assert(ids.dashSignalRows.children[0].textContent.includes("RSI pullback buy signal"));assert(!ids.dashSignalRows.textContent.includes("Failed breakout"));chartLink(ids.dashSignalRows.children[0].children[0].children[0],"TCS");
 assert(ids.dashWatchRows.textContent.includes("TCS"));chartLink(ids.dashWatchRows.children[0].children[0].children[0],"TCS");
 ids.alertsTab.click();ids.alertTypesNone.click();ids.dashboardTab.click();assert(ids.dashSignalRows.textContent.includes("All alert types are hidden"));
 console.log("Dashboard redesign: overview historical date, independent breadth settings, expandable reports, laggards, saved-stock watchlist, enabled alert types and Chartink links passed.");
 console.log("Grouped navigation, dashboard daily/custom/rotation, master screener results and persistent filters passed.");
})().catch(e=>{console.error(e);process.exitCode=1});
