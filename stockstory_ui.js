/* Stock Story v1.7 interactive frontend. No third-party browser dependencies. */
(function(){
"use strict";
const $=id=>document.getElementById(id),E=window.StockStoryEngine;
const snapshot=JSON.parse($("nse-data").textContent),prices=JSON.parse($("price-data").textContent),engine=E.createEngine(snapshot,prices);
const node=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=String(txt);return e};
// Stock names are external Chartink links; index/group names remain ordinary labels.
function chartinkLabel(symbol,cls="",label=symbol){
 const sym=E.nrm(symbol);
 if(!E.validSymbol(sym)||!label||label==="—")return node("span",cls,label||"—");
 const a=node("a",(cls?cls+" ":"")+"chartink-link",label);
 a.href="https://chartink.com/stocks-new?symbol="+encodeURIComponent(sym);
 a.target="_blank";a.rel="noopener noreferrer";a.title="Open "+sym+" chart in Chartink (new tab)";
 return a;
}
function chartinkCell(symbol,cls,label){const cell=node("td",cls);cell.append(chartinkLabel(symbol,"",label));return cell}
function chartinkStockPair(asset,symbolClass="indicator-symbol",companyClass="indicator-company"){
 return [chartinkLabel(asset.label,symbolClass),chartinkLabel(asset.label,companyClass,asset.company||"—")];
}
function assetLabel(asset,cls="",label=asset.label){return asset.kind==="stock"?chartinkLabel(asset.label,cls,label):node("span",cls,label)}
function chartinkList(el,assets){el.replaceChildren();assets.forEach((asset,i)=>{if(i)el.append(node("span","",", "));el.append(assetLabel(asset))})}
function chartinkCardDetail(id,asset,tail){const detail=$(id).children[2];detail.replaceChildren(assetLabel(asset),node("span","",tail))}
const money=new Intl.NumberFormat("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const shortDate=new Intl.DateTimeFormat("en-GB",{timeZone:"UTC",day:"2-digit",month:"short",year:"2-digit"});
const ist=new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:true});
const dateLabel=d=>d?shortDate.format(new Date(d+"T00:00:00Z")):"—";
const percent=(v,suffix="%")=>Number.isFinite(v)?(v>0?"+":"")+v.toFixed(2)+suffix:"—";
const sign=v=>Number.isFinite(v)?v>0?"pos":v<0?"neg":"neutral":"neutral";
const storage={sector:"nse-index-monitor.my-sectors.v1",watch:"nse-index-monitor.my-stocks.v1",view:"stockstory.view.v1"};
function readLocal(key){try{const x=JSON.parse(localStorage.getItem(key)||"[]");return Array.isArray(x)?x:[]}catch(e){return []}}
let custom=[],watch=null,groupList=[],selected=null,rangeState=null,selectionRows=[],rankingAll=[],currentSelectedReturn=null,benchmark50=null,benchmark500=null,backStack=[],endAnchor=engine.latest,plotAll=false,viewSearch="";
let lineData=[],hiddenLines=new Set(),hoverIndex=null,layout=null,resizePending=false;
const palette=["#2563eb","#d43e38","#008e78","#d17b13","#7945d2","#098b9b","#ce3970","#6b9a20","#9f45bc","#596579","#ad6b16","#1973a5","#9b5748","#4869b2","#1c9273","#d259a1","#687b2d","#7846a0","#25849d","#ad4744"];
const colorAt=i=>i<palette.length?palette[i]:"hsl("+Math.round((i*137.507)%360)+" 63% 43%)";
let stateReady=false,lastSignature="";
let activeView="dashboard",dashboardData=null,dashBackStack=[];
// Persist the last-used filters on this browser, not in the NSE snapshots.
const viewSelects=["category","period","stockLimit","stockMode","strengthLimit","strengthMode","dashScope","dashPeriod","dashGroupLimit","indicatorSort","indicatorDirection"];
const viewSearches=["search","indicatorSearch"];
function readPrefs(key,session=false){try{const p=JSON.parse((session?sessionStorage:localStorage).getItem(key)||"null");return p&&typeof p==="object"&&!Array.isArray(p)?p:null}catch(e){return null}}
function readView(){return readPrefs(storage.view)||readPrefs(storage.view,true)||{}}
function validDate(d){return E.dateOK(d)&&d>=engine.earliest&&d<=engine.latest}
function restoreDate(id,d,latestSeen,followLatest=false){if(followLatest&&d&&d===latestSeen)$(id).value=engine.latest;else if(validDate(d))$(id).value=d}
function restoreChoice(id,value){if(typeof value==="string"&&[...$(id).options].some(o=>o.value===value))$(id).value=value}
function readSearch(id,prefs){if(typeof prefs[id]==="string")$(id).value=prefs[id]}
function snapshotView(){return {latestSeen:engine.latest,activeView,technicalEnd:$("technicalEnd").value,dashEnd:$("dashEnd").value,dashFrom:$("dashFrom").value,dashBackStack,group:$("group").value,endAnchor,from:$("from").value,to:$("to").value,backStack,plotAll,hiddenLines:[...hiddenLines],collapsed:[...document.querySelectorAll(".collapse")].filter(b=>$(b.dataset.target).hidden).map(b=>b.dataset.target),...Object.fromEntries([...viewSelects,...viewSearches].map(id=>[id,$(id).value]))}}
function persistView(){if(!stateReady)return;try{localStorage.setItem(storage.view,JSON.stringify(snapshotView()))}catch(e){}}
function updateAndSave(fn){return (...args)=>{fn(...args);persistView()}}
function groupsFor(scope){switch(scope){case "all":return engine.official;case "custom":return custom;case "watch":return [watch];case "combined":return [...engine.official,...custom];default:return engine.official.filter(i=>i.category===scope)}}
function refreshPersonal(){custom=engine.customGroups(readLocal(storage.sector));watch=engine.watchGroup(readLocal(storage.watch))}
function applyGroupOptions(prior){
 refreshPersonal();const scope=$("category").value||"all";groupList=groupsFor(scope)||[];
 const list=$("group");list.replaceChildren();for(const g of [...groupList].sort((a,b)=>a.label.localeCompare(b.label))){const opt=node("option","",g.label+(g.kind==="custom"&&scope==="combined"?" (My Sector)":""));opt.value=g.key;list.append(opt)}
 if(!groupList.length){const opt=node("option","","No custom sectors created yet");opt.value="";list.append(opt);list.disabled=true;selected=null}
 else {list.disabled=false;let fallback=groupList.find(g=>g.label==="Nifty Pharma")||groupList[0];list.value=groupList.some(g=>g.key===prior)?prior:fallback.key;selected=groupList.find(g=>g.key===list.value)||fallback}
 $("categoryNote").textContent=scope==="watch"?"Your personal watchlist · managed in NSE Monitor":scope==="custom"?custom.length+" personal sector"+(custom.length===1?"":"s")+" · managed in NSE Monitor":groupList.length+" monitored "+(scope==="combined"?"official / custom groups":"official indices");
}
function currentSelection(){return groupList.find(g=>g.key===$("group").value)||null}
function currentRange(){return engine.range($("period").value,endAnchor,$("from").value,$("to").value)}
function prevWindow(r){if(r.error)return null;if($("period").value==="Custom"){const f=$("from").value,t=$("to").value,n=E.dayDiff(f,t);if(n<=0)return null;const prev={from:E.shiftDays(f,-n),to:f};return engine.range("Custom",null,prev.from,prev.to).error?null:prev}
 const prev={endAnchor:r.base};return engine.range($("period").value,prev.endAnchor).error?null:prev}
function futureCustom(){if($("period").value!=="Custom")return null;const f=$("from").value,t=$("to").value;if(!E.dateOK(f)||!E.dateOK(t)||t>=engine.latest||f>=t)return null;const n=E.dayDiff(f,t),nextDate=E.shiftDays(t,n),next={from:t,to:nextDate>engine.latest?engine.latest:nextDate};return engine.range("Custom",null,next.from,next.to).error?null:next}
function applyWindow(w){if(w.endAnchor)endAnchor=w.endAnchor;if(w.from)$("from").value=w.from;if(w.to)$("to").value=w.to}
function updateNavigation(r){$("prevPeriod").disabled=!prevWindow(r);$("nextPeriod").disabled=!backStack.length&&!futureCustom()}
function resetWindow(){backStack=[];endAnchor=engine.latest;if($("period").value==="Custom"&&(!E.dateOK($("from").value)||!E.dateOK($("to").value))){$("from").value=engine.earliest||"";$("to").value=engine.latest||""}}
function benchmarkCard(id,group,result,ranked){const el=$(id);el.replaceChildren();el.append(node("div","benchmark-title",group?.label||"Selected sector"),node("div","benchmark-return "+sign(result?.change),percent(result?.change)));let detail="No valid comparison prices";if(result){detail=result.kind==="official"?money.format(result.base)+" → "+money.format(result.end)+" · Official NSE close":"Equal-weighted · "+result.priced+"/"+result.total+" members priced";if(id==="benchmarkSelected"&&ranked&&result.kind==="official")detail+=" · "+ranked.priced.length+"/"+ranked.total+" member stocks priced"}else if(group?.kind==="custom")detail="No members with both closing prices";el.append(node("div","benchmark-detail",detail))}
function warnings(r,ranked){const list=[];if(r.error)list.push(r.error);if(!selected)list.push("Create a sector in Manage indices & lists (NSE Monitor), then return to this page.");else if(selected.kind==="official"&&selected.status==="stale")list.push("This index is using its last verified constituent list.");else if(selected.kind==="official"&&selected.status==="monthly")list.push("This index uses a month-end constituent snapshot ("+(selected.source_as_of||"date not reported")+").");
 if(!r.error){if(r.indexGap)list.push("Some archive dates are unresolved; the chart uses published sessions only.");if(r.stockGap)list.push("Stock reports are incomplete for one or more selected sessions; missing observations are not filled.");if(ranked?.missing.length)list.push(ranked.missing.length+" member(s) lack valid comparison closes or span an unresolved corporate-action gap and are excluded.");if(currentSelectedReturn?.kind==="custom"&&currentSelectedReturn.priced<currentSelectedReturn.total)list.push("Custom sector return covers "+currentSelectedReturn.priced+"/"+currentSelectedReturn.total+" unique members.");if(selected&&!currentSelectedReturn)list.push("Selected sector has no valid benchmark close or member return for this window.")}
 const el=$("dataWarning");el.hidden=!list.length;el.className="alert"+(r.error?" error":"");el.textContent=list.join("  ");
}
function emptyStrength(message){$("strengthRows").replaceChildren(node("div","empty",message));$("strengthFoot").textContent=""}
function renderStrength(r){if(r.error||!groupList.length){emptyStrength(r.error?"Select a valid comparison period.":"No groups in this category.");return}
 const result=engine.strength(groupList,r,$("strengthMode").value,$("strengthLimit").value),rows=result.rows,el=$("strengthRows");el.replaceChildren();$("strengthSubtitle").textContent=($("strengthMode").value==="low"?"Weakest":"Strongest")+" groups in "+$("category").options[$("category").selectedIndex].text+" · click a row to analyse its stocks.";
 if(!rows.length){emptyStrength("No groups have valid endpoint prices.");$("strengthFoot").textContent=result.missing.length+" group(s) missing data.";return}
 const lo=Math.min(0,...rows.map(a=>a.change)),hi=Math.max(0,...rows.map(a=>a.change)),span=hi-lo||1,zero=100*(0-lo)/span;
 rows.forEach((a,i)=>{const row=node("button","strength-row"+(selected?.key===a.key?" active":""));row.type="button";row.setAttribute("aria-label","Select "+a.label+", return "+percent(a.change));const name=node("span","strength-name",a.label);if(a.kind==="custom")name.append(node("small","",a.priced+"/"+a.total+" members priced"));const track=node("span","strength-track"),axis=node("span","zero"),bar=node("span","strength-fill"+(a.change<0?" down":""));axis.style.left=zero+"%";const val=100*(a.change-lo)/span;bar.style.left=Math.min(zero,val)+"%";bar.style.width=Math.abs(val-zero)+"%";if(a.change===0)bar.style.width="0";track.append(axis,bar);row.append(node("span","strength-rank",i+1),name,track,node("span","strength-value "+sign(a.change),percent(a.change)));row.onclick=()=>{$("group").value=a.key;render()};el.append(row)});
 $("strengthFoot").textContent="Showing "+rows.length+" of "+result.priced.length+" priced groups · "+result.missing.length+" missing comparison data · official closing levels / equal-weighted custom groups.";
}
function renderTable(){const q=$("search").value.trim().toLowerCase(),rows=rankingAll.filter(x=>!q||[x.label,x.company,x.isin].some(v=>String(v||"").toLowerCase().includes(q)));selectionRows=rows;const body=$("rankingRows");body.replaceChildren();
 if(!rows.length){const tr=node("tr"),td=node("td","empty",rangeState?.error?"Choose a valid comparison period.":q?"No matches in selected ranking.":"No stocks match this ranking and period.");td.colSpan=8;tr.append(td);body.append(tr)}
 for(const x of rows){const tr=node("tr"),vs50=benchmark50?x.change-benchmark50.change:null,vsSector=currentSelectedReturn?x.change-currentSelectedReturn.change:null;tr.append(node("td","rank",x.rank),chartinkCell(x.label,"symbol",x.label),chartinkCell(x.label,"company",x.company||"—"),node("td","num",money.format(x.base)),node("td","num",money.format(x.end)),node("td","num return-col "+sign(x.change),percent(x.change)),node("td","num return-col "+sign(vs50),percent(vs50," pp")),node("td","num return-col "+sign(vsSector),percent(vsSector," pp")));body.append(tr)}
 $("rankingCount").textContent=rows.length+" of "+rankingAll.length+" selected stocks";$("downloadCsv").disabled=!rows.length;
}
function chooseRows(r,ranked){const result=engine.rankRows(ranked.priced,$("stockMode").value,$("stockLimit").value);rankingAll=result.rows.map((x,i)=>({...x,rank:i+1}));$("stockNote").textContent=ranked.priced.length+" priced / "+ranked.total+" members · "+result.matching+" matching";$("rankingSubtitle").textContent=(selected?.label||"Selected group")+" · "+result.rows.length+" of "+result.matching+" matching stocks · Rs closing prices, relative return in percentage points";$("missingDetails").hidden=!ranked.missing.length;$("missingTitle").textContent=ranked.missing.length+" missing comparison price(s)";chartinkList($("missingList"),ranked.missing);renderTable()}
// Dedicated latest-close indicators, not constrained by the chart's top-N filter.
let indicatorData=null,indicatorVisible=[];
function indicatorValue(row,index){return index<9?row.relative[index]:row.rsi[index-9]?.value}
function indicatorClass(v){return v>=70?"above":v>=50?"mid":v>=30?"weak":"below"}
function renderIndicatorTable(){
 const q=$("indicatorSearch").value.trim().toLowerCase(),sort=$("indicatorSort").value,asc=$("indicatorDirection").value==="asc";
 const rows=(indicatorData?.rows||[]).filter(r=>!q||[r.label,r.company,r.isin].some(v=>String(v||"").toLowerCase().includes(q)));
 rows.sort((a,b)=>{
   if(sort==="symbol")return (asc?1:-1)*a.label.localeCompare(b.label);
   const av=indicatorValue(a,Number(sort)),bv=indicatorValue(b,Number(sort)),af=Number.isFinite(av),bf=Number.isFinite(bv);
   return af!==bf?af?-1:1:af&&av!==bv?(asc?av-bv:bv-av):a.label.localeCompare(b.label)
 });
 indicatorVisible=rows;const body=$("indicatorRows");body.replaceChildren();
 if(!rows.length){const tr=node("tr"),td=node("td","empty",selected?"No matching member stocks.":"Select a group to view its members.");td.colSpan=13;tr.append(td);body.append(tr)}
 for(const row of rows){
   const tr=node("tr"),stock=node("td");stock.append(...chartinkStockPair(row));stock.title=row.company||row.label;tr.append(stock);
   for(const v of row.relative){const td=node("td","num return-col "+sign(v),percent(v,""));if(!Number.isFinite(v))td.title="Missing stock or benchmark closing prices";tr.append(td)}
   for(const rsi of row.rsi){const td=node("td","num");const v=rsi.value,valid=Number.isFinite(v);td.append(node("span",valid?"rsi-pill "+indicatorClass(v):"rsi-none",valid?v.toFixed(2):"—"));td.title=valid?rsi.bars+" consecutive closing periods":rsi.bars+" consecutive closing periods; at least 15 required";tr.append(td)}
   body.append(tr)
 }
 $("indicatorCount").textContent=rows.length+" of "+(indicatorData?.rows.length||0)+" member stocks · all members, independent of chart ranking";
 $("indicatorCsv").disabled=!rows.length||!!indicatorData?.error;
}
function renderIndicators(){
 indicatorData=selected?engine.stockIndicators(selected,$("technicalEnd").value):null;
 const groupName=selected?.label||"Selected group",date=indicatorData?.asOf,rows=indicatorData?.rows||[];
 $("indicatorSubtitle").textContent=groupName+" · NSE closing session "+dateLabel(date)+(selected?.kind==="custom"?" · equal-weighted group benchmark":" · official index benchmark");
 $("indicatorSectorHead").textContent="vs "+groupName+" (pp)";
 const ranges=indicatorData?.ranges||[];
 $("indicatorWindows").textContent=ranges.map((r,i)=>E.INDICATOR_PERIODS[i]+": "+(r.error?"Unavailable":dateLabel(r.base))).join(" · ")+(date?" → "+dateLabel(date):"");
 const available=E.RSI_PERIODS.map((frame,i)=>frame+" "+rows.filter(r=>Number.isFinite(r.rsi[i].value)).length+"/"+rows.length);
 const completeRS=rows.filter(r=>r.relative.every(Number.isFinite)).length;
 $("indicatorAvailability").textContent=indicatorData?.error?indicatorData.error:rows.length?"Full RS coverage: "+completeRS+"/"+rows.length+" · RSI available: "+available.join(", ")+(rows.every(r=>r.rsi[2].value===null)?" · Monthly RSI requires at least 15 valid monthly closes. An earlier archive date or recent listing may have insufficient data.":""):"";
 renderIndicatorTable();
 renderVolume();
}
function exportIndicators(){
 if(!indicatorVisible.length||indicatorData?.error)return;
 const group=selected?.label||"",headers=["Symbol","Company","ISIN","Group","As of",...["Nifty 50","Nifty 500",group].flatMap(b=>E.INDICATOR_PERIODS.map(p=>"Vs "+b+" "+p+" (pp)")),"Daily RSI(14)","Weekly RSI(14)","Monthly RSI(14)"];
 const precision=v=>Number.isFinite(v)?Number(v.toFixed(6)):"";
 const data=[headers,...indicatorVisible.map(r=>[r.label,r.company,r.isin,group,indicatorData?.asOf,...r.relative.map(precision),...r.rsi.map(x=>precision(x.value))])];
 const blob=new Blob(["\uFEFF"+data.map(r=>r.map(csvCell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=node("a");
 a.download="Stock-Story-RS-RSI-"+group.replace(/[^a-z0-9-]+/gi,"-")+"-"+(indicatorData?.asOf||engine.latest)+".csv";a.href=url;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
// Independent volume scanner in the Technical Overview tab. Universe can
// be the currently selected group or the de-duplicated monitoring universe.
let volumeData=null,volumeVisible=[],volumeScopeLabel="";
const volumeInteger=new Intl.NumberFormat("en-IN",{maximumFractionDigits:0});
const volumeAverage=new Intl.NumberFormat("en-IN",{maximumFractionDigits:2});
function volumeAssets(){
 const scope=$("volumeScope").value;
 if(scope==="selected"){volumeScopeLabel=selected?.label||"Selected group";return selected?engine.members(selected):[]}
 if(scope==="nifty500"){volumeScopeLabel="Nifty 500";return engine.benchmark500?engine.members(engine.benchmark500):[]}
 if(scope==="all"){volumeScopeLabel="All monitored stocks";return engine.uniqueMembers([...engine.official,...custom,...(watch?[watch]:[])])}
 volumeScopeLabel=$("volumeScope").options[$("volumeScope").selectedIndex]?.textContent||scope;
 return engine.uniqueMembers(groupsFor(scope).filter(Boolean))
}
function renderVolume(){
 volumeData=engine.volumeScan(volumeAssets(),$("technicalEnd").value);
 $("volumeSubtitle").textContent=volumeScopeLabel+" · NSE closing session "+dateLabel(volumeData.asOf);
 $("volumeWindow").textContent=volumeData.base?"Average: "+dateLabel(volumeData.base)+" – "+dateLabel(volumeData.lastBase)+" · 20 prior sessions":"20 prior trading sessions required";
 $("volumeAvailability").textContent=volumeData.error||(volumeData.availableSessions<21?("Volume archive coverage: "+volumeData.availableSessions+"/21 required sessions. Recent Bhavcopies populate volume history automatically; older closing dates may not have volume data."):(volumeData.total-volumeData.qualified)+" stocks excluded due to missing quantities or a zero average.");
 renderVolumeTable();
}
function renderVolumeTable(){
 const factor=Number($("volumeFactor").value)||3,q=$("volumeSearch").value.trim().toLowerCase(),sort=$("volumeSort").value;
 const valid=(volumeData?.rows||[]).filter(r=>Number.isFinite(r.ratio));
 const top=[...valid].sort((a,b)=>b.ratio-a.ratio||a.label.localeCompare(b.label))[0];
 const matching=valid.filter(r=>r.ratio>=factor),rows=matching.filter(r=>!q||[r.label,r.company,r.isin].some(v=>String(v||"").toLowerCase().includes(q)));
 rows.sort((a,b)=>{if(sort==="symbol")return a.label.localeCompare(b.label);const av=a[sort],bv=b[sort],af=Number.isFinite(av),bf=Number.isFinite(bv);return af!==bf?af?-1:1:af&&av!==bv?bv-av:a.label.localeCompare(b.label)});
 volumeVisible=rows;
 dashCard("volumeMatches","Stocks meeting threshold",matching.length,">= "+factor+"× average over previous 20 sessions",matching.length?"pos":"");
 dashCard("volumeCovered","Stocks with valid data",(volumeData?.qualified||0)+" / "+(volumeData?.total||0),"21 session quantities and positive average");
 dashCard("volumeHighest","Highest volume multiple",top?top.ratio.toFixed(2)+"×":"—",top?top.label+" · "+volumeInteger.format(top.current)+" shares/units":"No valid volume comparison");
 if(top)chartinkCardDetail("volumeHighest",top," · "+volumeInteger.format(top.current)+" shares/units");
 $("volumeCount").textContent=rows.length+" displayed · "+matching.length+" meet "+factor+"× threshold";
 const body=$("volumeRows");body.replaceChildren();
 if(!rows.length){const tr=node("tr"),td=node("td","empty",!valid.length?"No stocks have a complete 21-session volume history for this date.":q?"No matching stocks for this search.":"No stocks meet the selected multiplier.");td.colSpan=5;tr.append(td);body.append(tr)}
 for(const row of rows){
   const tr=node("tr"),stock=node("td");stock.append(...chartinkStockPair(row));tr.append(stock);
   tr.append(node("td","num",volumeInteger.format(row.current)),node("td","num",volumeAverage.format(row.average)));
   const ratio=node("td","num");ratio.append(node("span","volume-ratio",row.ratio.toFixed(2)+"×"));tr.append(ratio,node("td","num "+sign(row.change),percent(row.change)));body.append(tr)
 }
 $("volumeCsv").disabled=!rows.length;
}
function exportVolume(){
 if(!volumeVisible.length)return;
 const headers=["Symbol","Company","ISIN","Universe","Closing date","Volume","Previous 20-session average volume","Volume multiple","Daily return (%)","Minimum multiplier","Average start","Average end"];
 const data=[headers,...volumeVisible.map(r=>[r.label,r.company,r.isin,volumeScopeLabel,volumeData.asOf,r.current,r.average,r.ratio,r.change,Number($("volumeFactor").value),volumeData.base,volumeData.lastBase])];
 const blob=new Blob(["\uFEFF"+data.map(r=>r.map(csvCell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=node("a");
 a.download="Stock-Story-Volume-"+volumeData.asOf+".csv";a.href=url;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function saveVolumePrefs(){try{localStorage.setItem("stockstory.volume.settings.v1",JSON.stringify(Object.fromEntries(["volumeScope","volumeFactor","volumeSort","volumeSearch"].map(id=>[id,$(id).value]))))}catch(e){}}
function restoreVolumePrefs(){const prefs=readPrefs("stockstory.volume.settings.v1")||{};for(const id of ["volumeScope","volumeFactor","volumeSort"])restoreChoice(id,prefs[id]);readSearch("volumeSearch",prefs)}
function colorForBenchmark(role){return role==="50"?"#202936":role==="500"?"#b77932":"#0b846d"}
function makeLines(){const r=rangeState;if(!r||r.error)return [];const stockLimit=plotAll?rankingAll.length:Math.min(50,rankingAll.length),list=rankingAll.slice(0,stockLimit).map((x,i)=>({key:"stock:"+x.key,label:x.label,values:engine.stockSeries(x,r),color:colorAt(i),bench:false}));const seen=new Set();
 for(const [result,role] of [[benchmark50,"50"],[currentSelectedReturn,"selected"],[benchmark500,"500"]]){if(!result||seen.has(result.key))continue;seen.add(result.key);list.push({key:"bench:"+result.key,label:result.label,values:engine.groupSeries(result,r),color:colorForBenchmark(role),bench:true})}return list}
function renderLegend(){
 const el=$("chartLegend");el.replaceChildren();
 for(const series of lineData){
   const off=hiddenLines.has(series.key),b=node("button","legend-item"+(series.bench?" bench":"")+(off?" off":""));
   b.type="button";b.title=(off?"Show ":"Hide ")+series.label+" line";
   const sw=node("span","legend-line");sw.style.borderColor=series.color;b.append(sw);
   b.setAttribute("aria-pressed",String(!off));b.setAttribute("aria-label",b.title);
   b.onclick=()=>{if(hiddenLines.has(series.key))hiddenLines.delete(series.key);else hiddenLines.add(series.key);renderLegend();hideTooltip();drawChart();persistView()};
   if(series.bench){b.append(node("span","",series.label));el.append(b)}
   else {const item=node("span","chart-legend-stock"+(off?" off":""));b.className+=" legend-toggle";item.append(b,chartinkLabel(series.label,"legend-stock-name"));el.append(item)}
 }
 $("showLines").disabled=!lineData.length
}
function renderChart(){lineData=makeLines();hiddenLines=new Set([...hiddenLines].filter(k=>lineData.some(s=>s.key===k)));const periodName=E.PERIODS.find(x=>x[0]===$("period").value)?.[1]||"";$("chartTitle").textContent=(selected?.label||"Stock performance")+" — "+periodName;$("chartSubtitle").textContent=rangeState?.error?"No valid comparison selected.":rankingAll.length+" selected stock(s) · "+rangeState.dates.length+" trading sessions · normalized to 0% at "+dateLabel(rangeState.base);$("plotAll").hidden=rankingAll.length<=50;$("plotAll").textContent=plotAll?"Limit chart to first 50 stocks":"Plot all "+rankingAll.length+" selected stocks";$("chartNote").textContent=rankingAll.length>50&&!plotAll?"Chart shows the first 50 ranked stocks; ranking table and CSV include all selected results. Click names for Chartink, line markers to toggle visibility, or the chart to pin its tooltip.":"Click a stock name to open Chartink; click its colored line marker to toggle visibility. Hover or use arrow keys for date-specific rankings; click the chart to pin the tooltip.";$("chartEmpty").hidden=!!lineData.length;renderLegend();hideTooltip();drawChart()}
function niceStep(span,target){const raw=span/target,p=Math.pow(10,Math.floor(Math.log10(raw||1))),f=raw/p;return (f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*p}
// At the hovered session, sort actual finite returns high to low; missing observations last.
function rankHoveredSeries(series,index){
 return [...series].sort((a,b)=>{
   const av=a.values[index],bv=b.values[index],af=Number.isFinite(av),bf=Number.isFinite(bv);
   if(af!==bf)return af?-1:1;
   if(af&&av!==bv)return bv-av;
   return a.label.localeCompare(b.label);
 });
}
function drawChart(){
 const canvas=$("chartCanvas"),shell=$("chartShell");if(activeView!=="performance"||$("chartBody").hidden)return;const box=shell.getBoundingClientRect(),w=Math.floor(box.width),h=Math.floor(box.height);if(w<80||h<80)return;
 const dpr=Math.min(window.devicePixelRatio||1,2);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);const ctx=canvas.getContext("2d");if(!ctx)return;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
 const visible=lineData.filter(x=>!hiddenLines.has(x.key)),r=rangeState;if(!r||r.error||!lineData.length){layout=null;return}
 let lo=0,hi=0;for(const s of visible)for(const v of s.values)if(Number.isFinite(v)){lo=Math.min(lo,v);hi=Math.max(hi,v)}
 if(hi===lo){hi+=1;lo-=1}const pad=(hi-lo)*.055;lo-=lo<0?pad:0;hi+=hi>0?pad:0;const step=niceStep(hi-lo,6),min=Math.floor(lo/step)*step,max=Math.ceil(hi/step)*step;
 const left=w<500?46:65,right=w<500?12:22,top=14,bottom=43,pw=Math.max(10,w-left-right),ph=Math.max(10,h-top-bottom),n=r.dates.length,x=i=>left+pw*i/Math.max(1,n-1),y=v=>top+(max-v)*ph/(max-min||1);
 layout={w,h,left,right,top,bottom,pw,ph,n,x,y};ctx.font=(w<500?10:11)+"px system-ui, sans-serif";ctx.lineWidth=1;
 for(let v=min,k=0;v<=max+step*.001&&k<30;v+=step,k++){const yy=y(v);ctx.strokeStyle=Math.abs(v)<1e-9?"#bec9d5":"#e7ebf0";ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(w-right,yy);ctx.stroke();ctx.fillStyle="#627185";ctx.textAlign="right";ctx.textBaseline="middle";ctx.fillText((Math.abs(v)<1e-9?0:Number(v.toFixed(step<1?2:1)))+"%",left-8,yy)}
 ctx.save();ctx.translate(13,top+ph/2);ctx.rotate(-Math.PI/2);ctx.fillStyle="#627185";ctx.textAlign="center";ctx.textBaseline="middle";if(w>=500)ctx.fillText("Price return (%)",0,0);ctx.restore();
 const count=Math.min(n,Math.max(2,Math.floor(pw/(w<500?82:112))+1)),ticks=new Set();for(let k=0;k<count;k++)ticks.add(Math.round(k*(n-1)/Math.max(1,count-1)));
 ctx.fillStyle="#627185";ctx.textBaseline="top";for(const i of ticks){ctx.textAlign=i===0?"left":i===n-1?"right":"center";ctx.fillText(dateLabel(r.dates[i]),x(i),h-bottom+12)}
 ctx.save();ctx.beginPath();ctx.rect(left,top,pw,ph);ctx.clip();for(const s of visible){ctx.lineWidth=s.bench?2.25:visible.length>32?1:1.65;ctx.strokeStyle=s.color;ctx.setLineDash(s.bench?[5,4]:[]);ctx.beginPath();let started=false;for(let i=0;i<s.values.length;i++){const v=s.values[i];if(!Number.isFinite(v)){started=false;continue}if(!started){ctx.moveTo(x(i),y(v));started=true}else ctx.lineTo(x(i),y(v))}ctx.stroke()}ctx.setLineDash([]);
 if(hoverIndex!==null&&hoverIndex>=0&&hoverIndex<n){const xx=x(hoverIndex);ctx.strokeStyle="#8a98a9";ctx.lineWidth=1;ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(xx,top);ctx.lineTo(xx,top+ph);ctx.stroke();ctx.setLineDash([]);for(const s of rankHoveredSeries(visible,hoverIndex).slice(0,26)){const v=s.values[hoverIndex];if(!Number.isFinite(v))continue;ctx.beginPath();ctx.fillStyle=s.color;ctx.arc(xx,y(v),3,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#fff";ctx.lineWidth=1;ctx.stroke()}}
 ctx.restore();
}
let tooltipPinned=false;
function hideTooltip(){tooltipPinned=false;hoverIndex=null;$("chartTooltip").hidden=true}
function showTooltip(index,mouseY){if(!layout||!rangeState||rangeState.error)return;hoverIndex=Math.max(0,Math.min(layout.n-1,index));drawChart();const tip=$("chartTooltip");tip.replaceChildren(node("div","tooltip-date",dateLabel(rangeState.dates[hoverIndex])));const visible=lineData.filter(s=>!hiddenLines.has(s.key)),display=rankHoveredSeries(visible,hoverIndex).slice(0,13);for(const s of display){const row=node("div","tooltip-row"),label=node("span","tooltip-label"),swatch=node("i","tooltip-swatch");swatch.style.background=s.color;label.append(swatch,s.bench?node("span","",s.label):chartinkLabel(s.label));row.append(label,node("span","tooltip-value",percent(s.values[hoverIndex])));tip.append(row)}if(visible.length>display.length)tip.append(node("div","","+"+(visible.length-display.length)+" more visible series"));tip.hidden=false;const tw=tip.offsetWidth||180,th=tip.offsetHeight||180,xx=layout.x(hoverIndex);tip.style.left=Math.max(3,Math.min(layout.w-tw-3,xx+14>layout.w-tw?xx-tw-14:xx+14))+"px";tip.style.top=Math.max(3,Math.min(layout.h-th-3,(mouseY??layout.top+8)))+"px"}
function queueDraw(){if(resizePending)return;resizePending=true;requestAnimationFrame(()=>{resizePending=false;drawChart()})}
function renderPerformance(){
 selected=currentSelection();const r=rangeState=currentRange();$("customDates").hidden=$("period").value!=="Custom";$("rangeNote").textContent=r.error?r.error:dateLabel(r.base)+" → "+dateLabel(r.end)+" · "+(r.dates.length-1)+" trading intervals";
 updateNavigation(r);const signature=JSON.stringify([selected?.key,r.base,r.end,$("stockLimit").value,$("stockMode").value]);if(signature!==lastSignature){if(lastSignature){plotAll=false;hiddenLines.clear()}lastSignature=signature}
 const ranked=selected&&!r.error?engine.stockRanking(selected,r):{assets:[],priced:[],missing:[],total:selected?engine.members(selected).length:0};
 currentSelectedReturn=selected&&!r.error?engine.groupResult(selected,r):null;benchmark50=!r.error?engine.groupResult(engine.benchmark50,r):null;benchmark500=!r.error?engine.groupResult(engine.benchmark500,r):null;
 $("groupNote").textContent=selected?engine.members(selected).length+" unique member securities · "+(selected.kind==="custom"?"Personal group":selected.category+(selected.status==="monthly"?" · month-end list":"")):"Create a group using Manage indices & lists.";benchmarkCard("benchmark50",engine.benchmark50,benchmark50);benchmarkCard("benchmarkSelected",selected,currentSelectedReturn,ranked);benchmarkCard("benchmark500",engine.benchmark500,benchmark500);warnings(r,ranked);renderStrength(r);chooseRows(r,ranked);renderChart();
}
// Dashboard and analysis tabs share the same data engine and existing personal lists.
const alertKey="stockstory.alerts.v1",alertNames={1:"Monthly RSI",2:"Monthly Momentum",3:"RSI Hourly Pullback",4:"Swing High Breakout"};
const alertTypes=[["MONTHLY RSI CROSS","Monthly RSI crossover"],["BUY SIGNAL","RSI pullback buy signal"],["PAPER BUY","Paper buy"],["PAPER SELL","Paper sell / exit"],["BREAKOUT","Fresh breakout"],["HIGH VOLUME BREAKOUT","High-volume breakout"],["RETEST","Confirmed breakout retest"],["MULTI-TIMEFRAME BREAKOUT","Multi-timeframe breakout"],["FAILED BREAKOUT","Failed breakout"]];
const DEFAULT_ALERT_TYPES=alertTypes.map(x=>x[0]).filter(t=>t!=="FAILED BREAKOUT");
function alertEventType(e){return e.kind==="BREAKOUT"&&e.highVolume?"HIGH VOLUME BREAKOUT":e.kind}
function alertValidTypes(value){return Array.isArray(value)?alertTypes.map(x=>x[0]).filter(x=>value.includes(x)):DEFAULT_ALERT_TYPES.slice()}
function alertSelectedTypes(){return alertValidTypes(alertPrefs().types)}
function alertTypeAllowed(e,types=alertSelectedTypes()){return types.includes(alertEventType(e))}
let alertFeed=null,alertDelivery=null,alertBusy=false,alertError="",alertProfileLoaded=false,alertReg=null;
function alertPrefs(){return readPrefs(alertKey)||{}}
function alertSave(p){try{localStorage.setItem(alertKey,JSON.stringify({...alertPrefs(),...p}))}catch(e){}}
function alertApplyTypes(types){
 const valid=alertValidTypes(types);
 for(let i=0;i<alertTypes.length;i++)$("alertType"+i).checked=valid.includes(alertTypes[i][0]);
 // Suppressed published events are marked seen, preventing a pop-up flood if a type is re-enabled.
 const p=alertPrefs(),seen=new Set(p.seen||[]);
 if(p.enabled)for(const e of alertFeed?.events||[])if(!alertTypeAllowed(e,valid))seen.add(e.id);
 alertSave({types:valid,seen:[...seen].slice(-4000)});alertRenderRows();
}
function alertProfileConfig(){
 const cfg=JSON.parse($("alertProfile").value),allowed={...(alertFeed?.config||{}),notification_types:[]};
 if(!cfg||typeof cfg!=="object"||Array.isArray(cfg)||Object.keys(cfg).some(k=>!Object.hasOwn(allowed,k)))throw Error("Invalid");
 if(!Array.isArray(cfg.notification_types)||cfg.notification_types.some(t=>!alertTypes.some(x=>x[0]===t)))throw Error("Invalid alert types");
 return cfg;
}
function alertBrowserSupported(){return typeof Notification!=="undefined"}
function alertBrowserStatus(){
 const p=alertPrefs(),perm=alertBrowserSupported()?Notification.permission:"unsupported";
 dashCard("alertBrowser","Browser",!alertBrowserSupported()?"Unavailable":perm==="denied"?"Blocked":p.enabled&&perm==="granted"?"Enabled":"Disabled","Only while this page is open");
 $("alertEnable").textContent=p.enabled&&perm==="granted"?"Disable browser notifications":"Enable browser notifications";
 $("alertBrowserNote").textContent=perm==="denied"?"Allow notifications in your browser's site settings, then enable again.":perm==="unsupported"?"This browser does not offer notification permission here. Use Telegram or email.":"New events are checked every minute, with local duplicate protection. Enabling does not replay old signals.";
}
function alertChannel(id,ch,title){
 const s=alertDelivery?.channels?.[ch];const labels={disabled:"Disabled",not_configured:"Not configured",ready:"Ready",sent:"Delivered",rejected:"Rejected",uncertain:"Unconfirmed",reserved:"Pending"};
 dashCard(id,title,s?labels[s.status]||s.status:"Awaiting status",s?.lastSuccess?"Last delivery "+pbTime(s.lastSuccess):ch==="email"?"Daily summary after verified NSE close":"New strategy events",s?.status==="sent"?"positive":"");
}
function alertRenderRows(){
 const b=$("alertRows");b.replaceChildren();const q=$("alertSearch").value.trim().toLowerCase(),n=$("alertStrategy").value,f=$("alertFrame").value;
 const matching=(alertFeed?.events||[]).filter(e=>(n==="all"||String(e.strategy)===n)&&(f==="all"||e.frame===f)&&(!q||(e.symbol+" "+e.company).toLowerCase().includes(q)));
 const types=alertSelectedTypes(),rows=matching.filter(e=>alertTypeAllowed(e,types));
 $("alertTypeCount").textContent=alertFeed?rows.length+" of "+matching.length+" matching alerts shown · "+(matching.length-rows.length)+" hidden by type · "+types.length+"/9 types enabled":types.length+"/9 alert types enabled";
 for(const e of rows){const tr=node("tr");tr.append(node("td","",pbTime(e.observedAt||e.time)),node("td","",alertNames[e.strategy]||"Strategy "+e.strategy),momStockCell(e),node("td","",alertEventType(e)),node("td","",e.frame),node("td","num",Number.isFinite(e.price)?"₹"+e.price.toLocaleString("en-IN",{maximumFractionDigits:2}):"—"),node("td","",(e.ranks?.join(", ")||"")+(e.ranks?.length?" · ":"")+(e.details||"")));b.append(tr)}
 if(!rows.length)historyEmpty(b,7,alertError?"Feed unavailable. Try Refresh alerts.":alertFeed?matching.length?"All matching alerts are hidden by your alert-type filter. Select more types to view them.":"No matching published alerts. Missing source coverage is not a verified no-signal result.":"Loading alert feed…");
}
function alertRender(){
 alertChannel("alertTelegram","telegram","Telegram");alertChannel("alertEmail","email","Email");alertBrowserStatus();
 $("alertWarning").hidden=!alertError;$("alertWarning").textContent=alertError;
 if(alertFeed){$("alertAsOf").textContent="Published "+pbTime(alertFeed.generatedAt)+" · NSE as of "+(alertFeed.marketAsOf||"unavailable")+" · Sources: "+Object.entries(alertFeed.sources||{}).map(([k,v])=>"S"+k+" "+v).join(" | ");
 const c=alertFeed.config||{};$("alertProfileSummary").textContent="Universe: "+c.universe+" · strategies "+(c.strategies||[]).join(", ")+" · breakout "+(c.breakout_periods||[]).join(", ")+" · "+(c.breakout_frames||[]).join(", ")+" · volume ≥ "+c.breakout_min_volume+"× · paper capital ₹"+Number(c.paper_capital||0).toLocaleString("en-IN")+" · daily email "+c.email_after_ist+" IST.";
 $("alertChartProfile").textContent=(c.telegram_chart_cards===false?"Telegram text alerts":"Telegram chart cards on · up to "+(c.telegram_photo_limit??10)+" photos per run, remaining as text")+" · "+((c.telegram_followup_sessions??7)>0?"follow-up after "+(c.telegram_followup_sessions??7)+" trading sessions":"follow-ups off")+". Edit server profile to change.";
 const serverTypes=alertValidTypes(c.notification_types),disabled=alertTypes.filter(x=>!serverTypes.includes(x[0])).map(x=>x[1]);
 $("alertServerTypes").textContent="Telegram & email: "+serverTypes.length+"/9 types enabled"+(disabled.length?" · muted: "+disabled.join(", "):" · all enabled")+".";
 if(!alertProfileLoaded){$("alertProfile").value=JSON.stringify({...c,notification_types:serverTypes},null,2);alertProfileLoaded=true}}
 alertRenderRows();
}
async function alertNotify(title,body,tag){
 if(!alertBrowserSupported()||Notification.permission!=="granted")return false;
 try{
  if(typeof navigator!=="undefined"&&navigator.serviceWorker&&location.protocol!=="file:"){
   alertReg=alertReg||await navigator.serviceWorker.register("./alerts-sw.js");const ready=alertReg.active?alertReg:await navigator.serviceWorker.ready;await ready.showNotification(title,{body,tag,data:{url:"#alerts"}});return true;
  }
 }catch(e){}
 try{const n=new Notification(title,{body,tag});n.onclick=()=>{location.hash="#alerts";window.focus?.();n.close()};return true}catch(e){return false}
}
async function alertCheckBrowser(){
 const p=alertPrefs();if(!p.enabled||!alertBrowserSupported()||Notification.permission!=="granted"||!alertFeed)return;
 const recent=(alertFeed.events||[]).filter(e=>Date.parse(e.observedAt||e.time)>=Number(p.enabledAt||0)-120000&&Date.parse(e.observedAt||e.time)>Date.now()-24*3600000);
 const seen=new Set(p.seen||[]),types=alertSelectedTypes(),muted=recent.filter(e=>!alertTypeAllowed(e,types)&&!seen.has(e.id));
 if(muted.length){for(const e of muted)seen.add(e.id);alertSave({seen:[...seen].slice(-4000)})}
 const unseen=recent.filter(e=>!seen.has(e.id)&&alertTypeAllowed(e,types));
 if(!unseen.length)return;
 const deliver=async()=>{
  const current=new Set(alertPrefs().seen||[]);const batch=unseen.filter(e=>!current.has(e.id)&&alertTypeAllowed(e));if(!batch.length)return;
  const title=batch.length===1?"Stock Story · "+batch[0].symbol:"Stock Story · "+batch.length+" new alerts",body=batch.slice(0,5).map(e=>e.symbol+" · "+alertEventType(e)+" · "+e.frame).join("\n")+(batch.length>5?"\nOpen Alerts for more":"");
  if(await alertNotify(title,body,"stockstory-"+batch[0].id))alertSave({seen:[...current,...batch.map(e=>e.id)].slice(-4000)});
 };
 if(typeof navigator!=="undefined"&&navigator.locks)await navigator.locks.request("stockstory-notify",deliver);else await deliver();
}
async function alertLoad(){
 if(alertBusy)return;alertBusy=true;alertError="";
 try{
  const r=await fetch("./data/alert_feed.json",{cache:"no-store"});if(!r.ok)throw Error("Unavailable");const feed=await r.json();if(feed.schema!==1||!Array.isArray(feed.events))throw Error("Invalid");alertFeed=feed;
  try{const d=await fetch("./data/alert_delivery.json",{cache:"no-store"});if(d.ok)alertDelivery=await d.json()}catch(e){}
  await alertCheckBrowser();
 }catch(e){alertError="Alert feed not available yet. The site must publish a successful update."}
 finally{alertBusy=false;if(activeView==="alerts")alertRender();else if(activeView==="signals")sigRender();else if(activeView==="dashboard"&&dashboardData)suiteLiveDashboard(dashboardData.range)}
}
function renderAlerts(){alertRender();if(!alertFeed&&!alertBusy)alertLoad()}
function alertInit(){
 const p=alertPrefs(),selectedTypes=alertSelectedTypes();
 for(let i=0;i<alertTypes.length;i++){
  const cb=$("alertType"+i);cb.checked=selectedTypes.includes(alertTypes[i][0]);
  cb.addEventListener("change",()=>alertApplyTypes(alertTypes.filter((x,j)=>$("alertType"+j).checked).map(x=>x[0])));
 }
 $("alertTypesAll").onclick=()=>alertApplyTypes(alertTypes.map(x=>x[0]));
 $("alertTypesNone").onclick=()=>alertApplyTypes([]);
 $("alertTypesDefault").onclick=()=>alertApplyTypes(DEFAULT_ALERT_TYPES);
 $("alertUseServerTypes").onclick=()=>{
  if(!alertFeed){$("alertTypeCount").textContent="Refresh alerts first to load the current server profile.";return}
  try{const cfg=JSON.parse($("alertProfile").value);cfg.notification_types=alertSelectedTypes();$("alertProfile").value=JSON.stringify(cfg,null,2);$("alertServerDetails").open=true;$("alertProfileNote").textContent="Selection copied to server profile draft. Copy/download the configuration and commit alert_config.json to GitHub to apply it to Telegram/email. Broadcast settings have not changed yet.";$("alertServerDetails").scrollIntoView?.({block:"nearest",behavior:"smooth"})}catch(e){$("alertProfileNote").textContent="Server profile JSON is invalid. Correct it before applying the selection."}
 };
 $("alertCopyConfig").onclick=async()=>{try{const cfg=alertProfileConfig();await navigator.clipboard.writeText(JSON.stringify(cfg,null,2)+"\n");$("alertProfileNote").textContent="Configuration copied. Open Edit GitHub configuration, paste it, and commit the change."}catch(e){$("alertProfileNote").textContent="Could not copy configuration; check the profile or use Download configuration."}};
 for(const id of ["alertStrategy","alertFrame"]){restoreChoice(id,p[id]);$(id).addEventListener("change",()=>{alertSave({[id]:$(id).value});alertRenderRows()})}
 readSearch("alertSearch",p);$("alertSearch").addEventListener("input",()=>{alertSave({alertSearch:$("alertSearch").value});alertRenderRows()});
 $("alertRefresh").onclick=alertLoad;
 $("alertEnable").onclick=async()=>{
  if(!alertBrowserSupported()){alertBrowserStatus();return}
  if(alertPrefs().enabled&&Notification.permission==="granted"){alertSave({enabled:false});alertBrowserStatus();return}
  try{if(await Notification.requestPermission()!=="granted"){alertBrowserStatus();return}
   if(!alertFeed)await alertLoad();alertSave({enabled:true,enabledAt:Date.now(),seen:(alertFeed?.events||[]).map(e=>e.id).slice(-4000)});await alertNotify("Stock Story","Browser notifications enabled.","stockstory-enabled");
  }catch(e){}alertBrowserStatus();
 };
 $("alertTestBrowser").onclick=async()=>{if(!await alertNotify("Stock Story","Test notification — no trading signal.","stockstory-test"))$("alertBrowserNote").textContent="Enable browser notifications and allow permission first."};
 $("alertDownload").onclick=()=>{try{const cfg=alertProfileConfig();const url=URL.createObjectURL(new Blob([JSON.stringify(cfg,null,2)+"\n"],{type:"application/json"})),a=node("a");a.href=url;a.download="alert_config.json";document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);$("alertProfileNote").textContent="Download ready. Commit alert_config.json to GitHub to apply it."}catch(e){$("alertProfileNote").textContent="Invalid profile JSON. Use only existing profile keys."}};
 if(typeof setInterval==="function"){setInterval(()=>{if(activeView==="alerts"||activeView==="signals"||alertPrefs().enabled)alertLoad()},60000);window.addEventListener("focus",()=>{if(activeView==="alerts"||activeView==="signals"||alertPrefs().enabled)alertLoad()})}
 if(p.enabled&&alertBrowserSupported())alertLoad();
}

function viewForHash(){const h=(location.hash||"").slice(1);return h==="screener"?"screener":h==="research"?"research":h==="breadth"?"dashboard":h==="performance"||h==="chartSection"?"performance":h==="technical"||h==="indicatorsSection"?"technical":h==="history"?"history":h==="strategy"?"strategy":h==="analysis"?"analysis":h==="portfolio"?"portfolio":h==="signals"?"signals":h==="alerts"?"alerts":h==="health"?"health":h==="dashboard"?"dashboard":!h?readView().activeView||"dashboard":"dashboard"}
function groupNote(){if(selected)$("groupNote").textContent=engine.members(selected).length+" unique member securities · "+(selected.kind==="custom"?"Personal group":selected.category);else $("groupNote").textContent="Create a group in Data Management."}
function setView(view,updateHash=false){
 if(view==="breadth")view="dashboard"; // Migrate existing saved views and bookmarks.
 activeView=["dashboard","research","performance","technical","history","strategy","portfolio","signals","analysis","alerts","health","screener"].includes(view)?view:"dashboard";
 if(updateHash&&location.hash!=="#"+activeView)location.hash="#"+activeView;
 if(updateHash)window.scrollTo?.(0,0);
 for(const v of ["dashboard","research","performance","technical","history","strategy","portfolio","signals","analysis","alerts","health","screener"]){
   const link=$(v+"Tab"),current=v===activeView;link.className="suite-link"+(current?" active":"");link.setAttribute("aria-current",current?"page":"false");$(v+"Page").hidden=!current;
 }
 $("breadthPage").hidden=activeView!=="dashboard";
 suiteSelect(activeView);
 $("analysisFilters").hidden=activeView!=="performance"&&activeView!=="technical";$("analysisFilters").className=activeView==="technical"?"technical-filters":"";
 $("performancePeriodFilter").hidden=activeView!=="performance";$("performanceStockFilter").hidden=activeView!=="performance";
 if(activeView!=="performance"){$("chartSection").classList.remove("fullscreen");$("fullscreen").textContent="⛶ Full screen";hideTooltip()}
 render();
 if(activeView==="performance")queueDraw();
}
function render(){
 selected=currentSelection();groupNote();
 if(activeView==="dashboard"){if(!mbWindowResult)mbRender();renderDashboard();mbDrawTrends();mbDrawRotation();mbContextRender()}
 else if(activeView==="screener")scRender();
 else if(activeView==="research")rwRender();
 else if(activeView==="history")renderHistory();
 else if(activeView==="strategy")renderStrategy();
 else if(activeView==="analysis")renderStockAnalysis();
 else if(activeView==="portfolio")renderLab();
 else if(activeView==="signals")renderSignals();
 else if(activeView==="alerts")renderAlerts();
 else if(activeView==="health")renderHealth();
 else if(activeView==="technical")renderIndicators();
 else renderPerformance();
 if(stateReady)persistView();
}
function dashCard(id,label,value,detail,cls=""){
 const box=$(id);box.replaceChildren(node("div","market-card-label",label),node("div","market-card-value "+cls,value),node("div","market-card-detail",detail));
}
function dashButton(label,callback,cls="small-btn"){const b=node("button",cls,label);b.type="button";b.onclick=callback;return b}
function drillGroup(g,tab,range){
 // Preserve the selected dashboard period, its exact closing date and index.
 const scope=$("dashScope").value;let groupScope=scope;
 if(!groupsFor(scope).some(x=>x.key===g.key))groupScope=g.kind==="official"?"all":g.key==="mine:watchlist"?"watch":"custom";
 $("category").value=groupScope;applyGroupOptions(g.key);$("group").value=g.key;
 if(tab==="performance"){$("period").value=range.period;endAnchor=range.end;backStack=[];if(range.period==="Custom"){$("from").value=range.baseTarget;$("to").value=range.endTarget}}
 if(tab==="technical"){$("technicalEnd").value=range.end;$("indicatorSearch").value=""}
 setView(tab,true);
}
function dashboardTarget(direction){
 const period=$("dashPeriod").value,end=$("dashEnd").value;if(period==="Custom")return null;
 if(direction>0&&dashBackStack.length){
   const target=dashBackStack.at(-1);
   if(validDate(target)&&target>end&&!engine.range(period,target).error)return target;
 }
 return engine.dashboardAdjacent(period,end,direction);
}
function dashboardDateStep(direction){
 const target=dashboardTarget(direction);if(!target)return;
 if(direction<0)dashBackStack.push($("dashEnd").value);
 else if(dashBackStack.at(-1)===target)dashBackStack.pop();else dashBackStack=[];
 $("dashEnd").value=target;renderDashboard();persistView();
}
function renderDashboard(){
 const universe=groupsFor($("dashScope").value),groupLimit=Number($("dashGroupLimit").value)||5;
 const period=$("dashPeriod").value,periodLabel=period==="1W"?"Weekly":period;
 dashboardData=engine.dashboardSummary(universe,$("dashEnd").value,groupLimit,0,period,$("dashFrom").value);
 const {range:r,groups:leaders,ranked,benchmark50:b50,benchmark500:b500}=dashboardData;
 const list=$("dashGroupRows"),lag=$("dashLagRows"),error=$("dashWarning");list.replaceChildren();lag.replaceChildren();
 $("dashPrev").disabled=!dashboardTarget(-1);$("dashNext").disabled=!dashboardTarget(1);$("dashLatest").disabled=$("dashEnd").value===engine.latest;
 $("dashRange").textContent=r.error?"No valid "+periodLabel+" window":dateLabel(r.base)+" → "+dateLabel(r.end)+" · "+(r.dates.length-1)+" trading intervals";
 const message=r.error||(!universe.length?"No groups available. Add a custom sector or stocks in Data Management.":r.stockGap?"Some stock archives are incomplete. Missing closing prices and technical values are not filled.":"");
 error.hidden=!message;error.textContent=message;
 const name=$("dashScope").options[$("dashScope").selectedIndex]?.text||"Selected universe";
 $("dashLeadersTitle").textContent=($("dashScope").value==="Sectoral"?"Sector leadership & rotation":"Group leadership & rotation")+" · "+periodLabel;
 $("dashLeadersSub").textContent=name+" · "+periodLabel+" returns vs Nifty 50";
 $("dashCoverage").textContent=ranked?ranked.priced.length+" of "+ranked.total+" groups priced":"No valid comparison";
 dashCard("dashNifty50","Nifty 50 · "+periodLabel,percent(b50?.change),"Official index close",sign(b50?.change));
 dashCard("dashNifty500","Nifty 500 · "+periodLabel,percent(b500?.change),"Official index close",sign(b500?.change));
 const positive=ranked?.priced.filter(g=>g.change>0).length;
 dashCard("dashBreadth","Groups advancing",ranked?positive+" / "+ranked.priced.length:"—",ranked?"Positive "+periodLabel+" returns among priced groups":"No valid comparison");
 mbOverview(r);suiteDashboard(r,universe);
 const bottom=ranked?engine.rankRows(ranked.priced,"low",groupLimit).rows.map(g=>({group:g,relative50:b50?g.change-b50.change:null})):[],all=[...leaders,...bottom];
 const lo=Math.min(0,...all.map(x=>x.group.change)),hi=Math.max(0,...all.map(x=>x.group.change)),span=hi-lo||1,zero=100*(0-lo)/span;
 function groupList(target,entries){
  if(!entries.length){target.append(node("div","empty",r.error||"No priced groups in this universe."));return}
  const hh=node("div","dash-group-row dash-group-head");hh.append(node("div","","#"),node("div","","Group"),node("div","dash-bar-cell","Return"),node("div","dash-num",periodLabel+" %"),node("div","dash-num","vs Nifty 50"));target.append(hh);
  entries.forEach((entry,i)=>{
   const g=entry.group,groupRow=node("div","dash-group-row"),name=node("div","dash-group-name"),barCell=node("div","dash-bar-cell"),track=node("div","strength-track"),bar=node("span","strength-fill"+(g.change<0?" down":"")),axis=node("span","zero");
   const value=100*(g.change-lo)/span;axis.style.left=zero+"%";bar.style.left=Math.min(zero,value)+"%";bar.style.width=Math.abs(zero-value)+"%";
   track.append(axis,bar);barCell.append(track);name.append(dashButton(g.label,()=>drillGroup(g,"performance",r),"dash-group-link"),dashButton("RS & RSI ↗",()=>drillGroup(g,"technical",r),"dash-group-technical"));
   groupRow.append(node("span","dash-rank",i+1),name,barCell,node("span","dash-num "+sign(g.change),percent(g.change)),node("span","dash-num "+sign(entry.relative50),percent(entry.relative50," pp")));target.append(groupRow);
  });
 }
 groupList(list,leaders);groupList(lag,bottom.filter(x=>!leaders.some(y=>y.group.key===x.group.key)));
 if(bottom.length&&lag.children.length===1)lag.replaceChildren(node("div","empty","All priced groups are already shown in the leading list."));

}
// Historical Ranking & Leadership — stocks or index groups, independent of the chart.
let historyData=null,historyFiltered=[],historyPage=0,historyModeSeen=null,historySessionPref=null;
const stockScopes=[["group","Selected index / group"],["all","All monitored stocks (unique)"],["Sectoral","Sectoral constituents (unique)"],["Thematic","Thematic constituents (unique)"],["Broad Market","Broad-market constituents (unique)"],["watch","My Stocks"],["custom","My Sectors (combined)"],["combined","Official + My Sectors (unique)"]];
const groupScopes=[["Sectoral","Sectoral indices"],["Thematic","Thematic indices"],["Broad Market","Broad-market indices"],["all","All 108 official indices"],["custom","My Sectors"],["combined","Official + My Sectors"]];
function addOptions(select,options,value){
 select.replaceChildren();for(const [key,label] of options){const op=node("option","",label);op.value=key;select.append(op)}
 if(options.some(o=>o[0]===value))select.value=value;else if(options.length)select.value=options[0][0];
}
function updateHistoryChoices(force=false){
 const mode=$("histMode").value,scope=$("histScope"),group=$("histGroup"),oldScope=scope.value,oldGroup=group.value;
 if(force||mode!==historyModeSeen){addOptions(scope,mode==="groups"?groupScopes:stockScopes,mode==="groups"?"Sectoral":"group");historyModeSeen=mode}
 else if(!scope.options.length)addOptions(scope,mode==="groups"?groupScopes:stockScopes,oldScope);
 const options=[...engine.official,...custom,watch].sort((a,b)=>a.label.localeCompare(b.label)).map(g=>[g.key,g.label+(g.kind==="custom"&&g.key!=="mine:watchlist"?" (My Sector)":"")]);
 const defaultGroup=engine.benchmark500?.key||engine.benchmark50?.key||options[0]?.[0];
 addOptions(group,options,options.some(o=>o[0]===oldGroup)?oldGroup:defaultGroup);
 $("histGroupField").hidden=mode!=="stocks"||scope.value!=="group";
}
const historyPrefsKey="stockstory.history.settings.v1";
function saveHistoryPrefs(){
 try{const last=historyData?.sessions.at(-1)?.date,session=$("histSession").value;const prefs={anchor:$("histEnd").value===engine.latest?null:$("histEnd").value,session:session===last?null:session,page:historyPage};for(const id of ["histMode","histScope","histGroup","histWindow","histPeriod","histTop","histThreshold","histFilter","histSort","histPageSize","histSearch"])prefs[id]=$(id).value;localStorage.setItem(historyPrefsKey,JSON.stringify(prefs))}catch(e){}
}
function restoreHistoryPrefs(){
 const prefs=readPrefs(historyPrefsKey)||{};
 const choose=id=>{if([...$(id).options].some(o=>o.value===prefs[id]))$(id).value=prefs[id]};
 choose("histMode");updateHistoryChoices(true);choose("histScope");choose("histGroup");
 for(const id of ["histWindow","histPeriod","histTop","histThreshold","histFilter","histSort","histPageSize"])choose(id);
 if(validDate(prefs.anchor))$("histEnd").value=prefs.anchor;readSearch("histSearch",prefs);historySessionPref=validDate(prefs.session)?prefs.session:null;historyPage=Number.isInteger(prefs.page)&&prefs.page>=0?prefs.page:0;
 $("histGroupField").hidden=$("histMode").value!=="stocks"||$("histScope").value!=="group";
}
function historyUniverse(){
 const mode=$("histMode").value,scope=$("histScope").value;
 if(mode==="groups")return {assets:groupsFor(scope),label:$("histScope").options[$("histScope").selectedIndex]?.text||"Indices"};
 if(scope==="group"){const g=[...engine.official,...custom,watch].find(g=>g.key===$("histGroup").value);return {assets:g?engine.members(g):[],label:g?.label||"No selected group"}}
 return {assets:engine.uniqueMembers(groupsFor(scope)),label:$("histScope").options[$("histScope").selectedIndex]?.text||"Stocks"}
}
function historyThreshold(){return Number($("histThreshold").value)||50}
function isConsistent(row){return Number.isFinite(row.consistency)&&row.appearances>0&&row.consistency>=historyThreshold()}
function historyPercent(v){return Number.isFinite(v)?v.toFixed(1)+"%":"—"}
function historyRank(v){return Number.isFinite(v)?String(v):"—"}
function historyLabel(row){const cell=node("td"),label=assetLabel(row,"hist-name");cell.append(label);if(row.company&&row.company!==row.label)cell.append(assetLabel(row,"hist-company",row.company));else if(row.category)cell.append(node("span","hist-company",row.category));if(isConsistent(row))cell.append(node("span","leader-label","Consistent leader"));return cell}
function historyEmpty(body,span,msg){const row=node("tr"),td=node("td","empty",msg);td.colSpan=span;row.append(td);body.append(row)}
function renderHistory(resetSession=false){
 updateHistoryChoices();const {assets,label}=historyUniverse(),topN=Number($("histTop").value)||10,mode=$("histMode").value;
 historyData=engine.historicalRanking({assets,mode,window:$("histWindow").value,rankingPeriod:$("histPeriod").value,anchor:$("histEnd").value,topN});
 historyData.label=label;if(resetSession)historyPage=0;
 const w=historyData.window,rows=historyData.rows,valid=historyData.validSessions;
 $("histRange").textContent=w.error?"No valid historical window":dateLabel(w.start)+" → "+dateLabel(w.end)+" · "+w.dates.length+" trading sessions";
 const warnings=[];
 if(historyData.error)warnings.push(historyData.error);
 else {
   if(w.short)warnings.push("The archive does not cover the entire requested history window. Only available sessions are shown.");
   if(!assets.length)warnings.push("No assets in the selected universe. Add your lists in Data Management or choose another universe.");
   else if(!valid)warnings.push("No sessions have valid ranking prices for the selected return period.");
   else if(valid<w.dates.length)warnings.push((w.dates.length-valid)+" session(s) have no valid comparison data and are excluded from the consistency denominator.");
   if(valid&&assets.length<=topN)warnings.push("Top "+topN+" covers the entire universe of "+assets.length+" assets. Choose a smaller Top N or a larger universe to distinguish leaders.");
 }
 $("histWarning").hidden=!warnings.length;$("histWarning").textContent=warnings.join("  ");
 $("histLatest").disabled=$("histEnd").value===engine.latest;
 const prev=historySessionPref||$("histSession").value;historySessionPref=null;const options=historyData.sessions.slice().reverse().map(s=>[s.date,dateLabel(s.date)+(s.priced?" · "+s.priced+" ranked":" · no rank")]);
 addOptions($("histSession"),options,resetSession?options[0]?.[0]:options.some(o=>o[0]===prev)?prev:options[0]?.[0]);
 $("histSession").disabled=!options.length;
 renderHistoryCards();renderHistoryTables();renderHistoryDay();saveHistoryPrefs();
}
function renderHistoryCards(){
 const d=historyData,rows=d?.rows||[],valid=d?.validSessions||0,lead=rows.find(x=>x.appearances>0),n=rows.filter(isConsistent).length,top=d?.topN||Number($("histTop").value)||10;
 dashCard("histSessionsCard","Ranked trading sessions",valid+" / "+(d?.window?.dates?.length||0),"Valid sessions in selected history");
 dashCard("histLeadersCard","Unique Top "+top+" assets",String(d?.leaders||0),(d?.eligibleAssets||0)+" of "+rows.length+" assets ranked at least once");
 dashCard("histConsistentCard","Consistent leaders",String(n),"Top "+top+" in ≥ "+historyThreshold()+"% of ranked sessions","pos");
 dashCard("histStrongestCard","Most consistent asset",lead?historyPercent(lead.consistency):"—",lead?lead.label+" · "+lead.appearances+"/"+valid+" sessions":"No Top N appearances",lead?"pos":"");
 if(lead?.kind==="stock")chartinkCardDetail("histStrongestCard",lead," · "+lead.appearances+"/"+valid+" sessions");
 $("histSummarySub").textContent=(d?.label||"Selected universe")+" · "+(E.PERIODS.find(p=>p[0]===d?.rankingPeriod)?.[1]||"Selected")+" return · Top "+top+" consistency threshold "+historyThreshold()+"%";
}
function renderHistoryTables(){
 const data=historyData,top=data?.topN||Number($("histTop").value),total=data?.validSessions||0,q=$("histSearch").value.trim().toLowerCase(),filter=$("histFilter").value,sort=$("histSort").value;
 let list=(data?.rows||[]).filter(row=>(!q||[row.label,row.company,row.isin,row.category].some(x=>String(x||"").toLowerCase().includes(q)))&&(filter!=="leaders"||row.appearances>0)&&(filter!=="consistent"||isConsistent(row)));
 const cmp=(a,b)=>{
   if(sort==="symbol")return a.label.localeCompare(b.label)||a.key.localeCompare(b.key);
   let diff=0;if(sort==="streak")diff=b.longestStreak-a.longestStreak;
   else if(sort==="current")diff=b.currentStreak-a.currentStreak;
   else if(sort==="latest")diff=(a.latestRank??Infinity)-(b.latestRank??Infinity);
   else if(sort==="average")diff=(a.averageRank??Infinity)-(b.averageRank??Infinity);
   return diff||b.appearances-a.appearances||(a.averageRank??Infinity)-(b.averageRank??Infinity)||a.label.localeCompare(b.label)||a.key.localeCompare(b.key)
 };list.sort(cmp);historyFiltered=list;
 const size=Number($("histPageSize").value)||20,maxPage=Math.max(0,Math.ceil(list.length/size)-1);historyPage=Math.max(0,Math.min(maxPage,historyPage));
 const first=historyPage*size,shown=list.slice(first,first+size),body=$("histSummaryRows"),matrix=$("histMatrixRows"),header=$("histMatrixHead"),sessions=data?.sessions||[];
 body.replaceChildren();matrix.replaceChildren();header.replaceChildren(node("th","","Stock / group"));
 for(const session of sessions.slice().reverse()){const th=node("th",session.priced?"":"unranked",dateLabel(session.date));th.title=session.priced?session.priced+" assets ranked · base "+dateLabel(session.base):session.error||"No valid ranking";header.append(th)}
 if(!shown.length){historyEmpty(body,10,"No matching assets.");historyEmpty(matrix,Math.max(1,sessions.length+1),"No ranking history for this selection.")}
 for(const r of shown){
   const row=node("tr"),v=r.consistency,cons=node("td"),wrap=node("div","consistency-cell"),track=node("span","consistency-track"),fill=node("span","consistency-fill");fill.style.width=(Number.isFinite(v)?v:0)+"%";track.append(fill);wrap.append(track,node("span","consistency-num "+(isConsistent(r)?"pos":""),historyPercent(v)));cons.append(wrap);
   row.append(historyLabel(r),node("td","num",r.appearances+" / "+total),cons,node("td","num",r.eligible+" / "+total),node("td","num "+(r.latestRank!==null&&r.latestRank<=top?"pos":""),historyRank(r.latestRank)),node("td","num",historyRank(r.bestRank)),node("td","num",Number.isFinite(r.averageRank)?r.averageRank.toFixed(1):"—"),node("td","num",r.longestStreak),node("td","num",r.currentStreak),node("td","num",dateLabel(r.lastTop)));body.append(row);
   const line=node("tr"),label=node("td");label.append(assetLabel(r));label.title=r.company||r.label;line.append(label);
   for(let k=sessions.length-1;k>=0;k--){const value=r.ranks[k],periodReturn=r.returns[k],kind=value===null?"missing":value<=Math.min(3,top)?"elite":value<=top?"leader":"other";const cell=node("td",kind,historyRank(value));cell.title=dateLabel(sessions[k].date)+" · "+(value===null?"No rank":("Rank "+value+" of "+sessions[k].priced+" · return "+percent(periodReturn)));line.append(cell)}matrix.append(line);
 }
 $("histResultCount").textContent=(list.length?first+1:0)+"–"+Math.min(first+size,list.length)+" of "+list.length+" assets";
 $("histPrevPage").disabled=historyPage===0;$("histNextPage").disabled=historyPage>=maxPage;$("histCsv").disabled=!list.length||!total;
 $("histMatrixSub").textContent=shown.length+" assets · "+sessions.length+" sessions · most recent dates first";
}
function renderHistoryDay(){
 const data=historyData,day=data?.sessions.find(x=>x.date===$("histSession").value),body=$("histDayRows");body.replaceChildren();
 if(!day||!day.priced){$("histDaySub").textContent=day?.error||"Select a valid ranked trading session.";historyEmpty(body,4,"No ranked assets for this session.");return}
 $("histDaySub").textContent=dateLabel(day.base)+" → "+dateLabel(day.date)+" · "+day.priced+" assets ranked · Top "+data.topN;
 const lookup=new Map(data.rows.map(r=>[r.key,r]));
 for(const item of day.leaders){const r=lookup.get(item.key),tr=node("tr");tr.append(node("td","num",item.rank),historyLabel(r),node("td","num return-col "+sign(item.change),percent(item.change)),node("td","num "+(isConsistent(r)?"pos":""),historyPercent(r.consistency)));body.append(tr)}
}
function exportHistory(){
 const d=historyData;if(!d?.validSessions||!historyFiltered.length)return;
 const header=["Symbol / Group","Company","ISIN","Universe","Ranking period","Top N","Window start","Window end","Valid ranked sessions","Ranked asset sessions","Top N appearances","Consistency %","Latest rank","Best rank","Average rank","Longest streak","Current streak","Last Top N date",...d.sessions.slice().reverse().map(s=>"Rank "+s.date)];
 const round=x=>Number.isFinite(x)?Number(x.toFixed(4)):"";
 const rows=[header,...historyFiltered.map(r=>[r.label,r.company,r.isin,d.label,d.rankingPeriod,d.topN,d.window.start,d.window.end,d.validSessions,r.eligible,r.appearances,round(r.consistency),r.latestRank??"",r.bestRank??"",round(r.averageRank),r.longestStreak,r.currentStreak,r.lastTop||"",...r.ranks.slice().reverse().map(x=>x??"")])];
 const blob=new Blob(["\uFEFF"+rows.map(r=>r.map(csvCell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=node("a");a.download="Stock-Story-Leadership-"+d.window.end+".csv";a.href=url;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
// Strategy registry: each scanner has its own controls and results.
const strategyPrefsKey="stockstory.strategy.settings.v1";
const strategySelects=["strategyRule","strategyScope","strategyGroup","strategyCrossWindow","strategySort"];
let strategyData=null,strategyVisible=[],strategyScopeLabel="";
const strategyRules={"monthly-rsi-70":{scan:(assets,anchor)=>engine.monthlyRSIStrategy(assets,anchor,70)}};
function updateStrategyChoices(prior=$("strategyGroup").value){
 const groups=[...engine.official,...custom,watch].filter(Boolean).sort((a,b)=>a.label.localeCompare(b.label));
 addOptions($("strategyGroup"),groups.map(g=>[g.key,g.label+(g.kind==="custom"&&g.key!=="mine:watchlist"?" (My Sector)":"")]),groups.some(g=>g.key===prior)?prior:engine.benchmark500?.key||groups[0]?.key);
 $("strategyGroupField").hidden=$("strategyScope").value!=="group";
}
function saveStrategyPrefs(){
 const p={anchor:$("strategyEnd").value===engine.latest?null:$("strategyEnd").value,strategySearch:$("strategySearch").value};
 for(const id of strategySelects)p[id]=$(id).value;
 try{localStorage.setItem(strategyPrefsKey,JSON.stringify(p))}catch(e){}
}
function restoreStrategyPrefs(){
 const p=readPrefs(strategyPrefsKey)||{};
 for(const id of strategySelects.filter(x=>x!=="strategyGroup"))restoreChoice(id,p[id]);
 updateStrategyChoices(p.strategyGroup);
 if(validDate(p.anchor))$("strategyEnd").value=p.anchor;
 readSearch("strategySearch",p);
}
function strategyUniverse(){
 const scope=$("strategyScope").value;
 strategyScopeLabel=$("strategyScope").options[$("strategyScope").selectedIndex]?.textContent||"Stocks";
 if(scope==="group"){
   const g=[...engine.official,...custom,watch].find(g=>g?.key===$("strategyGroup").value);
   strategyScopeLabel=g?.label||"Selected group";return g?engine.members(g):[];
 }
 if(scope==="nifty500")return engine.benchmark500?engine.members(engine.benchmark500):[];
 if(scope==="all")return engine.uniqueMembers([...engine.official,...custom,...(watch?[watch]:[])]);
 return engine.uniqueMembers(groupsFor(scope).filter(Boolean));
}
function renderStrategy(){
 const momentum=$("strategyRule").value==="monthly-momentum",pullback=$("strategyRule").value==="monthly-hourly-pullback",breakout=$("strategyRule").value==="swing-breakout";
 $("rsiStrategyPanel").hidden=momentum||pullback||breakout;$("momentumPanel").hidden=!momentum;$("pullbackPanel").hidden=!pullback;$("breakoutPanel").hidden=!breakout;
 if(breakout){renderBO();saveStrategyPrefs();return}
 if(pullback){renderPullback();saveStrategyPrefs();return}
 if(momentum){renderMomentum();saveStrategyPrefs();return}
 updateStrategyChoices();
 const rule=strategyRules[$("strategyRule").value]||strategyRules["monthly-rsi-70"];
 strategyData=rule.scan(strategyUniverse(),$("strategyEnd").value);
 $("strategyAsOf").textContent=strategyScopeLabel+" · "+dateLabel(strategyData.asOf);
 renderStrategyTable();saveStrategyPrefs();
}
function renderStrategyTable(){
 const d=strategyData;
 const above=(d?.rows||[]).filter(r=>Number.isFinite(r.monthlyRSI)&&r.monthlyRSI>70),fresh=above.filter(r=>r.crossedToday),unknown=above.filter(r=>!r.crossDate).length;
 const q=$("strategySearch").value.trim().toLowerCase(),window=$("strategyCrossWindow").value,sort=$("strategySort").value;
 const rows=above.filter(r=>(window==="all"||window==="unknown"&&!r.crossDate||Number.isFinite(r.sessionsAbove)&&r.sessionsAbove<=Number(window))&&(!q||[r.label,r.company,r.isin].some(v=>String(v||"").toLowerCase().includes(q))));
 rows.sort((a,b)=>{
   const tie=b.monthlyRSI-a.monthlyRSI||a.label.localeCompare(b.label);
   if(sort==="symbol")return a.label.localeCompare(b.label);
   if(sort==="rsi")return tie;
   if(sort==="duration")return (b.sessionsAbove??-1)-(a.sessionsAbove??-1)||tie;
   return (b.crossDate||"").localeCompare(a.crossDate||"")||tie;
 });
 strategyVisible=rows;
 dashCard("strategyAbove","Monthly RSI above 70",above.length,"Current qualifying stocks",above.length?"pos":"");
 dashCard("strategyNew","New crossovers",fresh.length,"Crossed on "+dateLabel(d?.asOf),fresh.length?"pos":"");
 dashCard("strategyCovered","Stocks with valid Monthly RSI",(d?.qualified||0)+" / "+(d?.total||0),"Minimum 15 valid monthly closes");
 const warnings=[];
 if(d?.error)warnings.push(d.error);
 else if(d?.total>d?.qualified)warnings.push((d.total-d.qualified)+" stocks lack sufficient valid monthly history or a closing price and are excluded.");
 if(unknown)warnings.push(unknown+" qualifying stocks have no verifiable crossover date in the continuous archive.");
 $("strategyWarning").hidden=!warnings.length;$("strategyWarning").textContent=warnings.join(" ");
 $("strategyCount").textContent=rows.length+" displayed · "+above.length+" above 70 · "+fresh.length+" new";
 const body=$("strategyRows");body.replaceChildren();
 if(!rows.length)historyEmpty(body,7,d?.error||(!d?.qualified?"No stocks have a valid Monthly RSI for this closing date.":!above.length?"No stocks have Monthly RSI above 70.":"No stocks match the selected crossover filter or search."));
 const rsiText=x=>Number.isFinite(x)?x.toFixed(2):"—";
 for(const row of rows){
   const tr=node("tr"),stock=node("td","stock-name-cell"),status=node("td");
   stock.append(...chartinkStockPair(row));
   status.append(node("span","strategy-status"+(!row.crossDate?" unknown":""),row.crossedToday?"New crossover":row.crossDate?"Above 70":"Date unavailable"));
   tr.append(stock,node("td","num pos",rsiText(row.monthlyRSI)),node("td","num",rsiText(row.previousRSI)),node("td","strategy-date",row.crossDate?dateLabel(row.crossDate):"—"),node("td","num",rsiText(row.crossRSI)),node("td","num",row.sessionsAbove??"—"),status);body.append(tr);
 }
 $("strategyCsv").disabled=!rows.length;
}
function exportStrategy(){
 if(!strategyVisible.length)return;
 const header=["Strategy","Universe","As of date","Symbol","Company","ISIN","Monthly RSI (14)","Previous session Monthly RSI","Crossed above 70 date","RSI at crossover","Trading sessions above 70","Status"];
 const data=[header,...strategyVisible.map(r=>["Monthly RSI (14) above 70",strategyScopeLabel,strategyData.asOf,r.label,r.company,r.isin,r.monthlyRSI,r.previousRSI,r.crossDate,r.crossRSI,r.sessionsAbove,r.crossedToday?"New crossover":r.crossDate?"Above 70":"Date unavailable"])];
 const blob=new Blob(["\uFEFF"+data.map(r=>r.map(csvCell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=node("a");
 a.download="Stock-Story-Monthly-RSI-70-"+strategyData.asOf+".csv";a.href=url;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
// Monthly momentum is generated by the verified NSE backtest backend.
const momentumReport=JSON.parse($("momentum-data").textContent||"{}");
const momentumPrefsKey="stockstory.momentum.settings.v1",momentumSelects=["momentumMode","momentumUniverse","momentumVariant","momentumYear","momentumMonth"];
let momentumCurrent=null,momentumMonths=[],momentumSelected=null,momentumTradeRows=[],momentumPreview=false;
function saveMomentumPrefs(){try{localStorage.setItem(momentumPrefsKey,JSON.stringify(Object.fromEntries(momentumSelects.map(id=>[id,$(id).value]))))}catch(e){}}
function restoreMomentumPrefs(){
 const p=readPrefs(momentumPrefsKey)||{};for(const id of momentumSelects.slice(0,3))restoreChoice(id,p[id]);
 updateMomentumYears(p.momentumYear);updateMomentumMonths(p.momentumMonth);
}
function momentumPortfolios(){return momentumReport.sections?.[$("momentumMode").value]||[]}
function momentumPortfolio(){return momentumPortfolios().find(p=>p.universe===$("momentumUniverse").value&&p.variant===$("momentumVariant").value)||null}
function updateMomentumYears(prior=$("momentumYear").value){
 const mode=$("momentumMode").value,years=mode==="backtest"?["2025","2026"]:[...new Set(momentumPortfolios().flatMap(p=>p.months.map(m=>m.month.slice(0,4))))].sort();
 addOptions($("momentumYear"),[["all","All available years"],...years.map(y=>[y,y])],prior||"all");
}
function filteredMomentumMonths(p){const y=$("momentumYear").value;return (p?.months||[]).filter(m=>y==="all"||m.month.startsWith(y))}
function updateMomentumMonths(prior=$("momentumMonth").value){
 const months=filteredMomentumMonths(momentumPortfolio());
 addOptions($("momentumMonth"),[["latest","Latest available"],...months.slice().reverse().map(r=>[r.month,r.month+(r.status==="unavailable"?" · unavailable":r.status==="partial"?" · partial":"")])],prior||"latest");
}
const rsMoney=v=>Number.isFinite(v)?"₹"+money.format(v):"—";
const numMoney=v=>Number.isFinite(v)?money.format(v):"—";
const momStatus=s=>({complete:"Complete",partial:"Partial",blocked:"Blocked",pending:"Pending",unavailable:"Unavailable"}[s]||"Unavailable");
const momVariant=v=>v==="filtered"?"With 200 DMA":"Basic";
const momCell=(v,cls="")=>node("td",cls,v??"—");
function momStockCell(r){const td=node("td","stock-name-cell");td.append(...chartinkStockPair({label:r.symbol,company:r.company}));return td}
function momStatusCell(s){return momCell(momStatus(s),"momentum-status "+(s==="complete"?"good":s==="blocked"||s==="unavailable"?"bad":""))}
function renderMomentum(){
 updateMomentumYears();updateMomentumMonths();
 momentumCurrent=momentumPortfolio();momentumMonths=filteredMomentumMonths(momentumCurrent);
 const p=momentumCurrent,sum=p?.summary||{},mode=$("momentumMode").value,portfolios=momentumPortfolios();
 const asOf=momentumReport.as_of;
 $("strategyAsOf").textContent="Momentum · "+(asOf?dateLabel(asOf):"Data preparation pending");
 const warn=[];
 if(!p)warn.push("Momentum archive preparation is pending. No performance figures are assumed.");
 else if(mode==="paper"&&p.status==="pending")warn.push("Forward paper portfolios start at ₹10 lakh each on the first verified trading session in January 2027. Until then use the historical backtest and latest provisional ranking.");
 else if(p.warning)warn.push(p.warning+(sum.as_of?" · Last verified valuation: "+dateLabel(sum.as_of):""));
 if(momentumReport.archive_pending)warn.push(momentumReport.archive_pending+" archive requests unavailable; the daily refresh retries missing inputs.");
 if(momentumReport.as_of&&engine.latest&&momentumReport.as_of<engine.latest)warn.push("Momentum archive is older than the main NSE stock snapshot.");
 warn.push(momentumReport.corporate_accuracy===1?"Ranking returns use verified share factors. Raw simulated buys/sells remain unchanged; open holdings spanning capital events need reconciliation. Dividends excluded.":"This was generated before the corporate-action safeguards. Results remain provisional until the next Momentum refresh; original trades are preserved.");
 $("momentumWarning").hidden=!warn.length;$("momentumWarning").textContent=warn.join(" ");
 const d=sum.as_of?dateLabel(sum.as_of):p?.status==="pending"?"Initial virtual capital":"No verified valuation";
 dashCard("momentumValue","Portfolio value",rsMoney(sum.value),d);
 dashCard("momentumReturn","Cumulative return",percent(sum.return),"Nifty 50 "+percent(sum.benchmark)+" · excess "+percent(sum.excess," pp"),sign(sum.return));
 dashCard("momentumCash","Cash balance",rsMoney(sum.cash),(sum.holdings??0)+" / 5 positions");
 dashCard("momentumDrawdown","Maximum drawdown",percent(sum.drawdown),"Available daily valuations",sign(sum.drawdown));
 dashCard("momentumRealized","Realized P&L",rsMoney(sum.realized),(sum.closed??0)+" closed trades",sign(sum.realized));
 dashCard("momentumUnrealized","Unrealized P&L",rsMoney(sum.unrealized),"Open portfolio",sign(sum.unrealized));
 dashCard("momentumWinRate","Win rate",Number.isFinite(sum.win_rate)?sum.win_rate.toFixed(1)+"%":"—",(sum.wins??0)+" winners / "+(sum.closed??0)+" exits");
 dashCard("momentumFees","Estimated trade costs",rsMoney(sum.fees),"0.15% per buy or sell");
 const compare=$("momentumComparison");compare.replaceChildren();
 if(!portfolios.length)historyEmpty(compare,9,"Waiting for the archive and generated portfolio report.");
 for(const item of portfolios){
   const t=item.summary||{},tr=node("tr");
   tr.append(momCell(item.universe+" · "+momVariant(item.variant)),momCell(dateLabel(t.as_of)),momCell(numMoney(t.value),"num"),momCell(percent(t.return),"num "+sign(t.return)),momCell(percent(t.benchmark),"num "+sign(t.benchmark)),momCell(percent(t.excess," pp"),"num "+sign(t.excess)),momCell(percent(t.drawdown),"num "+sign(t.drawdown)),momCell(numMoney(t.cash),"num"),momStatusCell(item.status));compare.append(tr)
 }
 const body=$("momentumMonthlyRows");body.replaceChildren();
 if(!momentumMonths.length)historyEmpty(body,11,mode==="paper"?"No forward paper trade month yet.":"No verified historical report months yet.");
 for(const m of momentumMonths){
   const tr=node("tr"),label=node("td"),b=dashButton(m.month,()=>{$("momentumMonth").value=m.month;momentumPreview=false;renderMomentumDetails();saveMomentumPrefs()},"small-btn");label.append(b);
   const dates=(m.signal?dateLabel(m.signal):"—")+" → "+dateLabel(m.execution);
   tr.append(label,momCell(dates),momCell(m.regime==="cash"?"Cash":m.regime==="invest"?"Invest":"—"),momCell(numMoney(m.opening),"num"),momCell(numMoney(m.closing),"num"),momCell(percent(m.return),"num "+sign(m.return)),momCell(percent(m.benchmark),"num "+sign(m.benchmark)),momCell(numMoney(m.cash),"num"),momCell(m.buys+" / "+m.sells+" / "+m.holds,"num"),momCell(numMoney(m.fees),"num"),momStatusCell(m.status));if(m.warning)tr.title=m.warning;body.append(tr)
 }
 $("momentumMonthlySub").textContent=(p?p.universe+" · "+momVariant(p.variant):"Selected portfolio")+" · "+momentumMonths.length+" report months · partial months are provisional";
 $("momentumMonthlyCsv").disabled=!momentumMonths.length;
 renderMomentumDetails();drawMomentum();saveMomentumPrefs();
}
function renderMomentumDetails(){
 const p=momentumCurrent,key=$("momentumMonth").value,m=key==="latest"?momentumMonths.at(-1):momentumMonths.find(r=>r.month===key);
 momentumSelected=m||null;
 const summaryDate=m?.as_of||p?.summary?.as_of;
 $("momentumHoldTitle").textContent="Portfolio holdings"+(m?" · "+m.month:"");
 $("momentumHoldSub").textContent=m?.warning|| (summaryDate?"Valued at "+dateLabel(summaryDate)+" · "+(m?.status==="unavailable"?"unavailable":momVariant(p?.variant)):"No simulated holdings yet");
 if(m&&m.status!=="unavailable")$("momentumHoldSub").textContent+=" · realized "+rsMoney(m.realized)+" · unrealized "+rsMoney(m.unrealized)+" · excess "+percent(m.excess," pp")+" · drawdown "+percent(m.drawdown);
 const hold=$("momentumHoldRows");hold.replaceChildren();
 const rows=m?.holdings||[];
 if(!rows.length)historyEmpty(hold,11,m?.status==="unavailable"?"Holdings unavailable for this report month.":m?.regime==="cash"?"Portfolio in cash.":"No holdings for the selected report.");
 const buys=new Set((m?.trades||[]).filter(t=>t.action==="BUY").map(t=>t.key));
 for(const h of rows){
   const tr=node("tr");tr.append(momStockCell(h),momCell(dateLabel(h.entry)),momCell(h.rank,"num"),momCell(String(h.qty),"num"),momCell(numMoney(h.entry_price),"num"),momCell(numMoney(h.close),"num"),momCell(numMoney(h.cost),"num"),momCell(numMoney(h.value),"num"),momCell(numMoney(h.pnl),"num "+sign(h.pnl)),momCell(percent(h.return),"num "+sign(h.return)),momCell(buys.has(h.key)?"BUY":"HOLD","momentum-status good"));hold.append(tr)
 }
 momentumTradeRows=m?.trades||[];
 $("momentumTradeSub").textContent=(m?.month||"No month selected")+" · "+momentumTradeRows.length+" simulated trades · Export Trades CSV includes the selected report year.";
 const trades=$("momentumTradeRows");trades.replaceChildren();
 if(!momentumTradeRows.length)historyEmpty(trades,11,m?.status==="unavailable"?"No trades assumed because required inputs are unavailable.":"No simulated trades for this month.");
 for(const t of momentumTradeRows){
   const tr=node("tr");tr.append(momStockCell(t),momCell(t.action,t.action==="BUY"?"pos":"neg"),momCell(dateLabel(t.date)),momCell(dateLabel(t.signal)),momCell(t.rank,"num"),momCell(String(t.qty),"num"),momCell(numMoney(t.price),"num"),momCell(numMoney(t.gross),"num"),momCell(numMoney(t.fee),"num"),momCell(numMoney(t.pnl),"num "+sign(t.pnl)),momCell(t.reason));trades.append(tr)
 }
 $("momentumTradeCsv").disabled=!momentumMonths.some(x=>x.trades?.length);
 const preview=momentumPreview||!m;
 const sig=preview?momentumReport.preview?.[$("momentumUniverse").value]:{date:m.signal,ranks:m.rankings,eligible:m.eligible,coverage:m.covered,universe_size:m.universe_size,nifty:m.nifty,dma:m.dma,regime:m.regime,rank_error:m.warning};
 $("momentumPreviewBtn").textContent=preview&&m?"Selected month-end ranking":"Latest provisional ranking";
 $("momentumRankSub").textContent=sig?(preview?"PROVISIONAL — not an order · ":"Month-end signal · ")+dateLabel(sig.date)+" · "+(sig.eligible??"—")+" eligible / "+(sig.coverage??"—")+" priced / "+(sig.universe_size??"—")+" members · Nifty "+numMoney(sig.nifty)+" / 200 DMA "+numMoney(sig.dma)+(sig.rank_error?" · "+sig.rank_error:""):"Ranking archive unavailable.";
 const rank=$("momentumRankRows");rank.replaceChildren();
 if(!sig?.ranks?.length)historyEmpty(rank,4,"No eligible rankings available.");
 for(const r of sig?.ranks||[]){const tr=node("tr");tr.append(momStockCell(r),momCell(r.rank,"num"),momCell(percent(r.return),"num "+sign(r.return)),momCell(Number.isFinite(r.turnover)?(r.turnover/10000000).toFixed(2):"—","num"));rank.append(tr)}
 $("momentumLimitations").textContent=(momentumReport.limitations||[]).join("  ")+" All trades are virtual; latest price marks can change until the month is complete.";
}
function drawMomentum(){
 const canvas=$("momentumChart"),box=$("momentumChartWrap"),ctx=canvas.getContext("2d");if(!ctx||!box)return;
 const b=box.getBoundingClientRect(),w=Math.max(280,b.width||900),h=Math.max(210,b.height||300),dpr=Math.min(2,window.devicePixelRatio||1);
 canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
 const universe=$("momentumUniverse").value,ps=momentumPortfolios().filter(p=>p.universe===universe),base=momentumReport.capital||1000000;
 const data=ps.flatMap(p=>p.equity||[]),dates=[...new Set(data.map(x=>x.date))].sort();
 const values=data.flatMap(x=>[x.value,x.benchmark]).filter(Number.isFinite).map(x=>(x/base-1)*100);
 if(!dates.length||!values.length){ctx.font="13px sans-serif";ctx.fillStyle="#607084";ctx.textAlign="center";ctx.fillText("Equity curve pending verified portfolio valuations",w/2,h/2);$("momentumChartNote").textContent="No verified equity curve yet.";return}
 const min=Math.min(0,...values),max=Math.max(0,...values),pad=Math.max(1,(max-min)*.08),lo=min-pad,hi=max+pad,left=52,right=14,top=10,bottom=31,gw=w-left-right,gh=h-top-bottom,map=new Map(dates.map((d,i)=>[d,i]));
 const x=d=>left+map.get(d)/Math.max(1,dates.length-1)*gw,y=v=>top+(hi-v)/(hi-lo)*gh;
 ctx.font="11px sans-serif";ctx.textAlign="right";ctx.strokeStyle="#e2e8f0";ctx.fillStyle="#64748b";
 for(let i=0;i<=4;i++){const v=lo+(hi-lo)*i/4,yy=y(v);ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(w-right,yy);ctx.stroke();ctx.fillText(v.toFixed(1)+"%",left-6,yy+4)}
 ctx.textAlign="center";for(let i=0;i<5;i++){const j=Math.round(i*(dates.length-1)/4);ctx.fillText(dateLabel(dates[j]),x(dates[j]),h-8)}
 const line=(arr,key,color,dashed)=>{ctx.strokeStyle=color;ctx.lineWidth=1.8;ctx.setLineDash(dashed?[5,4]:[]);ctx.beginPath();let started=false;for(const row of arr){if(!Number.isFinite(row[key])){started=false;continue}const xx=x(row.date),yy=y((row[key]/base-1)*100);if(started)ctx.lineTo(xx,yy);else ctx.moveTo(xx,yy);started=true}ctx.stroke();ctx.setLineDash([])};
 for(const p of ps)line(p.equity||[],"value",p.variant==="filtered"?"#168363":"#2563eb",false);
 const benchmark=[...new Map(data.filter(x=>Number.isFinite(x.benchmark)).map(x=>[x.date,x])).values()].sort((a,b)=>a.date.localeCompare(b.date));line(benchmark,"benchmark","#7d8795",true);
 $("momentumChartNote").textContent="Cumulative return from ₹10 lakh · "+dateLabel(dates[0])+" to "+dateLabel(dates.at(-1))+" · gaps are not filled.";
}
function momentumDownload(rows,filename){
 const blob=new Blob(["\uFEFF"+rows.map(r=>r.map(csvCell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=node("a");a.download=filename;a.href=url;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function exportMomentumMonthly(){
 const p=momentumCurrent;if(!p||!momentumMonths.length)return;
 const cols=["month","signal","execution","as_of","status","regime","nifty","dma","eligible","covered","universe_size","opening","closing","return","benchmark","excess","cash","realized","unrealized","drawdown","fees","buys","sells","holds","warning"];
 momentumDownload([["Universe","Variant",...cols],...momentumMonths.map(m=>[p.universe,p.variant,...cols.map(k=>m[k])])],"Stock-Story-Momentum-"+p.universe.replace(" ","-")+"-"+p.variant+"-monthly.csv")
}
function exportMomentumTrades(){
 const p=momentumCurrent;if(!p)return;const ts=momentumMonths.flatMap(m=>m.trades||[]);if(!ts.length)return;
 const cols=["date","signal","action","symbol","company","key","rank","qty","price","gross","fee","net","pnl","entry","return","reason"];
 momentumDownload([["Universe","Variant",...cols],...ts.map(t=>[p.universe,p.variant,...cols.map(k=>t[k])])],"Stock-Story-Momentum-"+p.universe.replace(" ","-")+"-"+p.variant+"-trades.csv")
}
// Strategy 3 has independent filters. Monthly data is calculated from verified NSE closes;
// the derived hourly report is optional, never synthesized from daily prices.
const pullbackPrefsKey="stockstory.pullback.settings.v1",pullbackSelects=["pullbackUniverse","pullbackStatus","pullbackMonth","pullbackPeriod"];
const pbExitIds={stop:"pullbackStop",target:"pullbackTarget",rsi:"pullbackExitRSI",trailTrigger:"pullbackTrailTrigger",trailRSI:"pullbackTrailRSI",trailDistance:"pullbackTrailDistance"},pbDefaults={...StockStoryPullback.DEFAULTS,mode:"combined"},pbMin={trailRSI:1,trailDistance:.01},pbMax={stop:99.99,target:10000,rsi:100,trailTrigger:10000,trailRSI:100,trailDistance:99.99};
let pbComparison=[],pbComparisonMemo=null;
let pbConfig={...pbDefaults},pbFee=0.15,pbCapital=100000,pbSlots=5,pbAnalysis=null,pbPortfolio=null,pbPortfolioVisible=[];
let pullbackReport={rows:[],state:"needs_token"},pullbackVisible=[],pullbackMonthly=[],pullbackTrades=[],pullbackMemo=null;
try{pullbackReport=JSON.parse($("pullback-data").textContent)}catch(e){}
const pbTime=t=>t&&Number.isFinite(Date.parse(t))?ist.format(new Date(t)):"—";
const pbNumber=v=>Number.isFinite(v)?v.toFixed(2):"—";
function savePullbackPrefs(){const p=Object.fromEntries(pullbackSelects.map(id=>[id,$(id).value]));p.pullbackSearch=$("pullbackSearch").value;p.exitSettings=pbConfig;p.fee=pbFee;p.capital=pbCapital;p.slots=pbSlots;try{localStorage.setItem(pullbackPrefsKey,JSON.stringify(p))}catch(e){}}
function pbSyncControls(){
 const trailing=$("pullbackExitMode").value==="trailing",byRSI=$("pullbackTrailActivation").value==="rsi";
 for(const id of ["pbTrailActivationField","pbTrailDistanceField","pbTrailHourlyField","pbTrailMonthlyField"])$(id).hidden=!trailing;
 $("pbTrailTriggerField").hidden=!trailing||byRSI;$("pbTrailRSIField").hidden=!trailing||!byRSI;
 $("pullbackTarget").disabled=trailing;
 $("pullbackExitRSI").disabled=$("pullbackExitMode").value==="percentage"||trailing&&$("pullbackTrailHourlyExit").value!=="on";
}
function pbSetControls(cfg){
 $("pullbackExitMode").value=cfg.mode;$("pullbackTrailActivation").value=cfg.trailActivation;$("pullbackTrailHourlyExit").value=cfg.trailHourlyExit?"on":"off";$("pullbackTrailMonthlyExit").value=cfg.trailMonthlyExit?"on":"off";
 for(const [key,id] of Object.entries(pbExitIds))$(id).value=String(cfg[key]);pbSyncControls();
}
function restorePullbackPrefs(){const p=readPrefs(pullbackPrefsKey)||{};for(const id of pullbackSelects.slice(0,2))restoreChoice(id,p[id]);readSearch("pullbackSearch",p);restoreChoice("pullbackPeriod",p.pullbackPeriod||StockStoryPullback.livePeriod([engine.latest,pullbackReport.hourly_as_of?.slice(0,10)].filter(Boolean).sort().at(-1)||""));pbConfig=StockStoryPullback.settings(p.exitSettings||pbDefaults);if(pbConfig.mode==="percentage"&&!(pullbackReport.scenario_version>=2)||pbConfig.mode==="trailing"&&!(pullbackReport.scenario_version>=3))pbConfig.mode="combined";pbFee=typeof p.fee==="number"&&p.fee>=0&&p.fee<=10?p.fee:0.15;$("pullbackFee").value=String(pbFee);pbCapital=Number.isFinite(p.capital)&&p.capital>=1&&p.capital<=1e10?p.capital:100000;pbSlots=Number.isInteger(p.slots)&&p.slots>=1&&p.slots<=100?p.slots:5;$("pullbackCapital").value=String(pbCapital);$("pullbackSlots").value=String(pbSlots);pbSetControls(pbConfig);return p.pullbackMonth}
function applyPullbackSettings(){
 const next={mode:$("pullbackExitMode").value,trailActivation:$("pullbackTrailActivation").value,trailHourlyExit:$("pullbackTrailHourlyExit").value==="on",trailMonthlyExit:$("pullbackTrailMonthlyExit").value==="on"};
 const capital=Number($("pullbackCapital").value),slots=Number($("pullbackSlots").value);
 if(!Number.isFinite(capital)||capital<1||capital>1e10||!Number.isInteger(slots)||slots<1||slots>100){$("pullbackExitNote").textContent="Enter starting capital from ₹1 to ₹10,000,000,000 and 1–100 whole positions. Previous settings retained.";return}
 for(const [key,id] of Object.entries(pbExitIds)){
   const raw=$(id).value.trim(),v=Number(raw),min=pbMin[key]??0;
   if(!raw||!Number.isFinite(v)||v<min||v>pbMax[key]){$("pullbackExitNote").textContent="Enter a valid "+key+" value ("+min+"–"+pbMax[key]+"). Previous settings retained.";return}
   next[key]=v;
 }
 if(next.mode==="percentage"&&!(next.stop||next.target)){$("pullbackExitNote").textContent="Enable at least one percentage exit. Previous settings retained.";return}
 if(next.mode==="percentage"&&!(pullbackReport.scenario_version>=2)){$("pullbackExitNote").textContent="Percentage-only exits require extended hourly history. Wait for the next backfill report.";return}
 if(next.mode==="trailing"&&!(pullbackReport.scenario_version>=3)){$("pullbackExitNote").textContent="Trailing exits require the upgraded hourly report (v3). Wait for the next Strategy refresh. Previous settings retained.";return}
 if(!pullbackReport.scenario_version){$("pullbackExitNote").textContent="Custom exits require the next hourly report refresh. Existing report retained.";return}
 pbConfig=StockStoryPullback.settings(next);pbCapital=capital;pbSlots=slots;pbSetControls(pbConfig);pullbackMemo=null;renderPullback();
}
const pbConfigLabel=(c=pbConfig)=>c.mode==="trailing"?["Trailing profit","Stop "+(c.stop?c.stop+"%":"off"),"Activate "+(c.trailActivation==="rsi"?"hourly RSI "+c.trailRSI:c.trailTrigger+"% profit"),"Trail "+c.trailDistance+"%","Fixed target off",c.trailHourlyExit&&c.rsi?"Hourly RSI exit "+c.rsi:"Hourly RSI exit off",c.trailMonthlyExit?"Monthly exit on":"Monthly exit off"].join(" · "):[c.mode==="percentage"?"Percentage only":"Combined exits","Stop "+(c.stop?c.stop+"%":"off"),"Target "+(c.target?c.target+"%":"off"),c.mode==="percentage"?"RSI exits off":"Hourly RSI "+(c.rsi||"off")].join(" · ");
const pbExitColumns=["Exit mode","Stop loss %","Profit target %","Hourly RSI exit","Monthly RSI exit","Trailing activation","Activation profit %","Activation RSI","Trail distance %"];
const pbExitValues=(c=pbConfig)=>[c.mode,c.stop,c.mode==="trailing"?"Disabled":c.target,c.mode==="combined"||c.mode==="trailing"&&c.trailHourlyExit?c.rsi:"Disabled",c.mode==="combined"||c.mode==="trailing"&&c.trailMonthlyExit?"Enabled":"Disabled",c.mode==="trailing"?c.trailActivation:"—",c.mode==="trailing"&&c.trailActivation==="profit"?c.trailTrigger:"—",c.mode==="trailing"&&c.trailActivation==="rsi"?c.trailRSI:"—",c.mode==="trailing"?c.trailDistance:"—"];
let pbPriorMonth=null;
function pullbackUniverse(){
 const scope=$("pullbackUniverse").value;
 if(scope==="nifty200"||scope==="nifty500"){const g=engine.official.find(x=>x.label===(scope==="nifty200"?"Nifty 200":"Nifty 500"));return g?engine.members(g):[]}
 if(scope==="watch")return watch?engine.members(watch):[];
 if(scope==="custom")return engine.uniqueMembers(custom);
 return engine.uniqueMembers([...engine.official,...custom,...(watch?[watch]:[])]);
}
function pullbackRowsForScope(){
 const assets=pullbackUniverse(),key=assets.map(a=>a.key).sort().join("|")+JSON.stringify(pbConfig);
 if(pullbackMemo?.key===key)return pullbackMemo;
 const d=engine.monthlyRSIStrategy(assets,engine.latest),raw=pullbackReport.rows||[],live=StockStoryPullback.livePeriod([engine.latest,pullbackReport.hourly_as_of?.slice(0,10)].filter(Boolean).sort().at(-1)||"");
 const liveRows=pullbackReport.scenario_version?StockStoryPullback.reportRows(raw,live,engine):raw;
 const lookup=new Map(liveRows.map(r=>[r.key,pullbackReport.scenario_version?StockStoryPullback.replay(r,pbConfig):r]));
 const assetKeys=new Set(assets.map(a=>a.key));
 const reportRows=raw.filter(r=>assetKeys.has(r.key));
 const rows=d.rows.filter(a=>a.monthlyRSI>70||lookup.get(a.key)?.position||lookup.get(a.key)?.events?.length||lookup.get(a.key)?.scenario?.candidates?.length).map(a=>{
   const h=lookup.get(a.key),current=a.monthlyRSI>70,cross=a.crossDate,hasHours=!!h?.hourlyAsOf;
   const stale=hasHours&&(h.hourlyAsOf.slice(0,10)<engine.latest||h.monthlyAsOf!==engine.latest||["needs_token","authentication_required"].includes(pullbackReport.state));
   const status=h?.position?.actionBoundary?"CORPORATE ACTION REVIEW":!current&&!h?.position?"NOT ELIGIBLE":stale?"STALE HOURLY":h?.position&&(h.position.exitPending||(!current&&(pbConfig.mode==="combined"||pbConfig.mode==="trailing"&&pbConfig.trailMonthlyExit)))?"EXIT WATCH":h?.position?"PAPER HOLDING":!cross?"CROSS DATE UNKNOWN":!hasHours?"NO HOURLY DATA":h.status;
   return {...h,key:a.key,symbol:a.label,company:a.company,isin:a.isin,monthlyRSI:a.monthlyRSI,crossDate:cross,weeklyRSI:engine.stockRSI(a,"weekly").value,dailyRSI:engine.stockRSI(a,"daily").value,status};
 });
 return pullbackMemo={key,rows,reportRows,total:d.total,qualified:d.qualified};
}
function pbTradeStats(ts){
 const sum=(arr,k)=>arr.reduce((n,t)=>n+(Number.isFinite(t[k])?t[k]:0),0);
 const w=ts.filter(t=>t.return>1e-8),l=ts.filter(t=>t.return<-1e-8),n=ts.length;
 const gross=sum(ts,"pnl"),gain=sum(w,"pnl"),loss=-sum(l,"pnl"),fee=ts.reduce((s,t)=>s+(t.price+t.exitPrice)*pbFee/100,0);
 const avg=n?sum(ts,"return")/n:null,netAvg=n?ts.reduce((s,t)=>s+t.return-pbFee*(1+t.exitPrice/t.price),0)/n:null;
 const days=n?ts.reduce((s,t)=>s+(Date.parse(t.exit)-Date.parse(t.entry))/86400000,0)/n:null;
 return {n,w:w.length,l:l.length,flat:n-w.length-l.length,win:n?100*w.length/n:null,gross,gain,loss,fee,net:gross-fee,avg,netAvg,days,pf:loss>0?gain/loss:null,avgWin:w.length?sum(w,"return")/w.length:null,avgLoss:l.length?sum(l,"return")/l.length:null};
}
function renderPullbackAnalysis(trades,months,month){
 const closed=trades.filter(t=>t.exit&&Number.isFinite(t.return)&&Number.isFinite(t.pnl)),open=trades.filter(t=>!t.exit&&Number.isFinite(t.pnl)),s=pbTradeStats(closed);
 const signals=months.reduce((n,m)=>n+m.signals,0),entries=months.reduce((n,m)=>n+m.entries,0),openPnl=open.reduce((n,t)=>n+t.pnl,0),openAvg=open.length?open.reduce((n,t)=>n+t.return,0)/open.length:null;
 const reasons=[...new Set(closed.map(t=>t.reason||"Unspecified"))].map(reason=>({reason,...pbTradeStats(closed.filter(t=>(t.reason||"Unspecified")===reason))})).sort((a,b)=>b.n-a.n);
 const ranked=[...closed].sort((a,b)=>b.return-a.return),best=ranked.slice(0,Math.min(5,Math.ceil(ranked.length/2))),worst=[...ranked.slice(best.length)].reverse().slice(0,5);
 const moneyLabel=v=>Number.isFinite(v)?"₹"+numMoney(v):"—";
 $("pullbackAnalysisSub").textContent=(month==="all"?"All available months":month)+" · "+$("pullbackUniverse").options[$("pullbackUniverse").selectedIndex].textContent+" · "+(pullbackReport.scenario_version?pbConfigLabel():"Original exit rules")+" · "+(pullbackReport.state==="partial"?"Partial data":"Available history");
 dashCard("pbTradeCount","Closed trades",s.n,signals+" BUY signals · "+entries+" entries");
 dashCard("pbWinRate","Win rate",s.n?pbNumber(s.win)+"%":"—",s.w+" wins · "+s.l+" losses · "+s.flat+" flat");
 dashCard("pbGross","Realized P&L · gross",s.n?moneyLabel(s.gross):"—","Profit "+moneyLabel(s.gain)+" · Loss "+moneyLabel(s.loss),sign(s.gross));
 dashCard("pbNet","Estimated net P&L",s.n?moneyLabel(s.net):"—","Estimated costs "+moneyLabel(s.fee),sign(s.net));
 dashCard("pbProfitFactor","Gross profit factor",s.loss>0?pbNumber(s.pf):s.gain>0?"No gross losses":"—","Winning gross P&L ÷ absolute losing gross P&L");
 dashCard("pbAverage","Average return / trade",percent(s.avg),"After estimated costs "+percent(s.netAvg),sign(s.avg));
 dashCard("pbHolding","Average calendar days",pbNumber(s.days),"Avg win "+percent(s.avgWin)+" · Avg loss "+percent(s.avgLoss));
 dashCard("pbOpen","Open positions",open.length,open.length?moneyLabel(openPnl)+" unrealized · "+percent(openAvg)+" avg return":"No open positions",sign(openPnl));
 const beyond=closed.filter(t=>pbConfig.stop>0&&t.return< -pbConfig.stop).length;
 $("pbAnalysisNote").textContent="One share per trade, not a fixed-capital portfolio. Costs are an illustrative "+pbFee+"% on entry and exit value; not actual broker charges. Month groups by exit for closed trades and entry for currently open positions; marks are latest available, not historical month-end. Watchlist search/status apply only to watchlist. "+(s.n&&pbConfig.stop?beyond+" trades finished below the selected stop threshold; gaps and next-open execution can exceed it. ":"")+"Raw prices may contain corporate actions; unusually large gains/losses require validation.";
 const reasonBody=$("pbReasonRows");reasonBody.replaceChildren();
 if(!reasons.length)historyEmpty(reasonBody,6,"No closed trades in this selection.");
 for(const r of reasons){const tr=node("tr");tr.append(momCell(r.reason),momCell(r.n,"num"),momCell(pbNumber(r.win)+"%","num"),momCell(percent(r.avg),"num "+sign(r.avg)),momCell(numMoney(r.gross),"num "+sign(r.gross)),momCell(numMoney(r.net),"num "+sign(r.net)));reasonBody.append(tr)}
 const top=$("pbTopRows");top.replaceChildren();if(!ranked.length)historyEmpty(top,7,"No closed trades in this selection.");
 for(const [label,ls] of [["Best",best],["Worst",worst]])for(const t of ls){const tr=node("tr");tr.append(momCell(label),momStockCell(t),momCell(pbTime(t.entry)),momCell(pbTime(t.exit)),momCell(percent(t.return),"num "+sign(t.return)),momCell(numMoney(t.pnl),"num "+sign(t.pnl)),momCell(t.reason||"—"));top.append(tr)}
 pbAnalysis={month,signals,entries,open:open.length,openPnl,...s,reasons};
 $("pullbackAnalysisCsv").disabled=!closed.length&&!open.length;
}
function exportPullbackAnalysis(){
 if(!pbAnalysis)return;const a=pbAnalysis,scope=$("pullbackUniverse").value,rows=[["Scope","Month","Cost per side %",...pbExitColumns,"Signals","Entries","Closed","Wins","Losses","Flat","Open","Open gross P&L","Win rate %","Gross P&L","Est. costs","Est. net P&L","Profit factor","Average gross return %","Average net return %","Average calendar days"],[scope,a.month,pbFee,...pbExitValues(),a.signals,a.entries,a.n,a.w,a.l,a.flat,a.open,a.openPnl,a.win,a.gross,a.fee,a.net,a.pf,a.avg,a.netAvg,a.days],[],["Exit reason","Trades","Win rate %","Average return %","Gross P&L","Estimated net P&L"],...a.reasons.map(r=>[r.reason,r.n,r.win,r.avg,r.gross,r.net])];momentumDownload(rows,"Stock-Story-Pullback-"+$("pullbackPeriod").value+"-Analysis.csv");
}
function renderPBPortfolio(all,monthFilter){
 const ready=!!pullbackReport.scenario_version;
 const p=ready?StockStoryPullback.portfolio(all,pbConfig,{capital:pbCapital,slots:pbSlots,fee:pbFee}):null;
 pbPortfolio=p;const rup=v=>Number.isFinite(v)?"₹"+numMoney(v):"—";
 const source=pullbackReport.hourly_as_of||"",stale=p?p.open.filter(t=>!t.markTime||t.markTime<source).length:0;
 $("pbPortfolioSub").textContent=(ready?pbConfigLabel():"Scenario history not connected")+" · "+($("pullbackPeriod").value==="forward"?"2027+ independent paper replay":"2026 historical backtest")+" · Cost "+pbFee+"% per side";
 dashCard("pfInitial","Initial capital",rup(pbCapital),pbSlots+" maximum positions");
 dashCard("pfEquity","Portfolio equity",rup(p?.equity),stale?stale+" marks older than latest hourly snapshot":"Cash + latest marked holdings",sign(p?.equity-pbCapital));
 dashCard("pfReturn","Portfolio total return",percent(p?.return),"Net of executed trade costs",sign(p?.return));
 dashCard("pfCash","Cash available",rup(p?.cash),"Holdings market value "+rup(p?.marketValue));
 dashCard("pfRealized","Realized net P&L",rup(p?.realized),"Closed trades after estimated fees",sign(p?.realized));
 dashCard("pfUnrealized","Unrealized P&L",rup(p?.unrealized),"After entry fees; before any exit fee",sign(p?.unrealized));
 dashCard("pfTrades","Executed trades",p?p.fills:"—",p?p.trades.length+" closed · "+p.skipped+" skipped (cash/slots)":"Scenario report required");
 dashCard("pfOpen","Open positions",p?p.open.length:"—",p?p.signals+" eligible signals · "+p.noFill+" without verified fill":"Scenario report required");
 $("pbPortfolioNote").textContent="Each selected period starts with fresh cash and no carried holdings or setups. This adjustable replay is not an immutable forward ledger. Starting cash is divided among vacant slots at each eligible opening; existing holdings are retained. Whole shares, no leverage; same-time entries use symbol/ISIN sort order. Stops, trailing levels and targets trigger on completed hourly closes and fill at the next verified opening; actual execution can differ. Equity uses latest available marks, which can be stale. Paper fills use raw execution prices. Open positions spanning a corporate-action review boundary have no valuation until share quantities are reconciled. Review partial history and costs. "+(p&&stale?stale+" open position marks are older than the latest hourly snapshot. ":"");
 const mbody=$("pbPortfolioMonthRows");mbody.replaceChildren();const months=(p?.months||[]).filter(m=>monthFilter==="all"||m.month===monthFilter);
 if(!months.length)historyEmpty(mbody,8,"No executed portfolio activity in this selection.");
 for(const m of months){const tr=node("tr");tr.append(momCell(m.month),momCell(m.signals,"num"),momCell(m.entries,"num"),momCell(m.exits,"num"),momCell(m.skipped,"num"),momCell(numMoney(m.gross),"num "+sign(m.gross)),momCell(numMoney(m.fees),"num"),momCell(numMoney(m.net),"num "+sign(m.net)));mbody.append(tr)}
 pbPortfolioVisible=p?[...p.trades.map(t=>({...t,status:"Closed"})),...p.open.map(t=>({...t,status:t.markTime&&t.markTime>=source?"Open":"Open · stale mark"}))].filter(t=>monthFilter==="all"||(t.exit||t.entry).startsWith(monthFilter)).sort((a,b)=>(b.exit||b.entry).localeCompare(a.exit||a.entry)):[];
 const body=$("pbPortfolioRows");body.replaceChildren();if(!pbPortfolioVisible.length)historyEmpty(body,13,"No verified portfolio fills in this selection.");
 for(const t of pbPortfolioVisible){const tr=node("tr");tr.append(momStockCell(t),momCell(pbTime(t.entry)),momCell(t.qty,"num"),momCell(numMoney(t.price),"num"),momCell(pbTime(t.exit||t.markTime)),momCell(numMoney(t.exitPrice??t.mark),"num"),momCell(numMoney(t.grossPnl),"num "+sign(t.grossPnl)),momCell(numMoney(t.netPnl),"num "+sign(t.netPnl)),momCell(t.reason||"—"),momCell(numMoney(t.trailing?.peak),"num"),momCell(numMoney(t.trailing?.stopPrice),"num"),momCell(t.trailing?t.trailing.activated?"Active":"Awaiting activation":"—"),momCell(t.status));body.append(tr)}
 $("pbPortfolioCsv").disabled=!p||!pbPortfolioVisible.length;
}
function exportPBPortfolio(){
 if(!pbPortfolio)return;
 const p=pbPortfolio,rows=[["Capital","Max positions",...pbExitColumns,"Fee per side %","Portfolio equity","Cash","Total return %","Realized net","Unrealized"],[p.capital,p.limit,...pbExitValues(),pbFee,p.equity,p.cash,p.return,p.realized,p.unrealized],[],["Symbol","Company","Entry","Quantity","Entry price","Exit/mark","Exit/mark price","Gross P&L","Net P&L","Reason","Peak close","Stop level","Trailing activated","Activation time","Status"],...pbPortfolioVisible.map(t=>[t.symbol,t.company,t.entry,t.qty,t.price,t.exit||t.markTime,t.exitPrice??t.mark,t.grossPnl,t.netPnl,t.reason,t.trailing?.peak,t.trailing?.stopPrice,t.trailing?.activated,t.trailing?.activationTime,t.status])];momentumDownload(rows,"Stock-Story-Paper-Portfolio-"+$("pullbackPeriod").value+".csv");
}
function renderPBComparison(all){
 const body=$("pbCompareRows");body.replaceChildren();
 const ready=pullbackReport.scenario_version>=3,scope=$("pullbackUniverse").options[$("pullbackUniverse").selectedIndex].textContent||$("pullbackUniverse").value;
 $("pbCompareSub").textContent="2026 · "+scope+" · same ₹"+numMoney(pbCapital)+" starting capital, "+pbSlots+" slots, "+pbFee+"% cost per side, "+pbConfig.stop+"% initial stop · RSI entry rules unchanged";
 if(!ready){historyEmpty(body,9,"Trailing comparison becomes available after the upgraded hourly report is generated.");$("pbCompareNote").textContent="The older report does not contain sufficient trailing-stop observations. No results are estimated.";pbComparison=[];$("pbCompareCsv").disabled=true;return}
 const end=(pullbackReport.hourly_as_of||"").slice(0,10),through=[end,engine.latest,"2026-12-31"].filter(Boolean).sort()[0];
 const memoKey=[scope,pbCapital,pbSlots,pbFee,pbConfig.stop].join("|");
 if(pbComparisonMemo?.key===memoKey&&pbComparisonMemo.all===all)pbComparison=pbComparisonMemo.rows;
 else{
   const rows=StockStoryPullback.reportRows(all,"historical",engine),opts={capital:pbCapital,slots:pbSlots,fee:pbFee},pos=new Map(engine.dates.map((d,i)=>[d,i]));
   const close=(key,date)=>engine.coverage[date]?.stocks==="ok"?engine.history.stocks?.[key]?.closes?.[pos.get(date)]:null;
   pbComparison=StockStoryPullback.comparisonConfigs(pbConfig).map(v=>{
     const p=StockStoryPullback.portfolio(rows,v.config,opts);
     if(!p)return {...v,p:null};
     const draw=StockStoryPullback.dailyDrawdown(p,engine.dates,close,"2026-01-01",through),n=p.trades.length;
     return {...v,p,draw,win:n?100*p.trades.filter(t=>t.netPnl>0).length/n:null,avg:n?p.realized/n:null};
   });pbComparisonMemo={key:memoKey,all,rows:pbComparison};
 }
 for(const v of pbComparison){const p=v.p,tr=node("tr"),action=node("td");action.append(dashButton("Use "+v.id,()=>{pbSetControls(StockStoryPullback.settings(v.config));applyPullbackSettings()}));tr.append(momCell(v.id+" · "+v.label),momCell(numMoney(p?.equity),"num"),momCell(percent(p?.return),"num "+sign(p?.return)),momCell(Number.isFinite(v.draw?.drawdown)?percent(v.draw.drawdown)+(v.draw.missing?"*":""):"—","num neg"),momCell(p?.trades.length,"num"),momCell(Number.isFinite(v.win)?v.win.toFixed(2)+"%":"—","num"),momCell(numMoney(v.avg),"num "+sign(v.avg)),momCell(p?.open.length,"num"),action);body.append(tr)}
 const incomplete=pbComparison.filter(v=>v.draw?.missing>0).map(v=>v.id+" ("+v.draw.missing+")");
 $("pbCompareNote").textContent="Four independent portfolios, all available 2026 history through "+dateLabel(through)+". Fixed 10% is percentage-only; trailing variants have no fixed target or optional RSI exits (D uses RSI for activation). Drawdown is calculated from daily NSE close-marked cash and holdings, not intraday drawdown. "+(incomplete.length?"Missing marks: "+incomplete.join(", ")+". Drawdown unavailable for these variants. ":"")+"Net win rate and average profit use closed trades after estimated costs. Results are provisional if hourly history is partial; price gaps can cause worse exits. No real orders.";
 $("pbCompareCsv").disabled=!pbComparison.some(v=>v.p);
}
function exportPBComparison(){
 const cols=["Version","Rule","Capital","Slots","Cost % per side",...pbExitColumns,"Equity","Total return %","Max EOD drawdown %","Valid EOD days","Missing EOD marks","Closed trades","Net win rate %","Avg net P&L","Open positions"];
 if(pbComparison.length)momentumDownload([cols,...pbComparison.map(v=>[v.id,v.label,pbCapital,pbSlots,pbFee,...pbExitValues(v.config),v.p?.equity,v.p?.return,v.draw?.drawdown,v.draw?.days,v.draw?.missing,v.p?.trades.length,v.win,v.avg,v.p?.open.length])],"Stock-Story-2026-Exit-Comparison.csv");
}
function renderPullback(){
 const d=pullbackRowsForScope(),all=d.rows,above=all.filter(r=>r.monthlyRSI>70),period=$("pullbackPeriod").value,periodLabel=period==="forward"?"2027+ independent paper replay":"2026 historical backtest";
 const selected=StockStoryPullback.reportRows(d.reportRows,period,engine);
 const reportRows=pullbackReport.scenario_version?selected.map(r=>StockStoryPullback.replay(r,pbConfig)):period==="historical"?selected:[];
 const state=pullbackReport.state,hrs=pullbackReport.hourly_as_of,warning=[];
 $("pullbackExitNote").textContent=pullbackReport.scenario_version?pbConfigLabel()+" · 0 disables an adjustable exit. "+(pbConfig.mode==="trailing"?"Trailing uses highest completed hourly close; fixed target disabled. RSI exit options are independent of entry rules.":pbConfig.mode==="percentage"?"Both RSI exit conditions are ignored; RSI entry rules remain active.":"Monthly RSI ≤70 remains an exit.")+" Recalculated for the selected period.": "Custom exits are available after the next hourly report refresh; existing report shown.";
 $("strategyAsOf").textContent="Hourly pullback · NSE "+dateLabel(engine.latest);
 if(state==="needs_token"||!hrs)warning.push("Hourly data not connected: add UPSTOX_ACCESS_TOKEN as a GitHub Actions repository secret or import actual hourly candles. Monthly watchlist is available; no BUY signals are assumed.");
 if(state==="authentication_required")warning.push("Upstox authentication failed or expired. Renew the GitHub secret; cached historical signals are not current.");
 if(state==="partial")warning.push("Hourly collection is partial; only verified candles are used.");
 const bf=pullbackReport.backfill_2026;if(bf)warning.push("2026 historical data: "+bf.completed_chunks+" / "+bf.planned_chunks+" date ranges checked across "+bf.candidate_count+" qualifying stocks. "+(bf.remaining_chunks?bf.remaining_chunks+" ranges pending; report results are provisional.":"All planned API date ranges checked; missing or empty candles may still limit results."));
 if(["percentage","trailing"].includes(pbConfig.mode)&&(!bf?.extended_for_percentage_exits||bf.remaining_chunks))warning.push("Extended-exit history is provisional; some post-qualification candle ranges may be missing. Open marks may be stale.");
 if(hrs&&hrs.slice(0,10)<engine.latest)warning.push("Hourly report is older than the latest NSE closing snapshot.");
 warning.push("Latest monthly close: "+dateLabel(engine.latest)+" · Latest completed hourly candle: "+pbTime(hrs)+" IST. Watchlist is current; the portfolio and report use the selected period. Paper trade history reflects available candles only.");
 $("pullbackWarning").textContent=warning.join(" ");
 const validHours=above.filter(r=>Number.isFinite(r.hourlyRSI)&&r.status!=="STALE HOURLY");
 dashCard("pullbackAbove","Monthly RSI > 70",above.length,d.qualified+" / "+d.total+" stocks with monthly RSI","pos");
 dashCard("pullbackCoverage","Valid hourly RSI",validHours.length+" / "+above.length,"Current qualifying watchlist");
 dashCard("pullbackSetup","Active setups",above.filter(r=>r.status==="SETUP").length,"Hourly RSI below 30");
 dashCard("pullbackBuy","BUY signals / holdings",above.filter(r=>r.status==="BUY SIGNAL").length+" / "+all.filter(r=>r.status==="PAPER HOLDING").length,"Pending simulated fills / holdings");
 const query=$("pullbackSearch").value.trim().toLowerCase(),filter=$("pullbackStatus").value,priority={"BUY SIGNAL":0,"SETUP":1,"PAPER HOLDING":2,"EXIT WATCH":3,"WATCH":4,"NO HOURLY DATA":5,"WARM-UP":6,"CROSS DATE UNKNOWN":7,"STALE HOURLY":8,"NOT ELIGIBLE":9};
 pullbackVisible=all.filter(r=>(r.monthlyRSI>70||r.position||r.status==="BUY SIGNAL")&&(filter==="all"||r.status===filter)&&(!query||[r.symbol,r.company,r.isin].some(v=>String(v||"").toLowerCase().includes(query)))).sort((a,b)=>(priority[a.status]??99)-(priority[b.status]??99)||(b.monthlyRSI??-1)-(a.monthlyRSI??-1)||a.symbol.localeCompare(b.symbol));
 const body=$("pullbackRows");body.replaceChildren();
 if(!pullbackVisible.length)historyEmpty(body,12,"No stocks match this filter or valid monthly RSI data is unavailable.");
 for(const r of pullbackVisible){
   const line=node("tr");line.append(momStockCell(r),momCell(pbNumber(r.monthlyRSI),"num"),momCell(dateLabel(r.crossDate)),momCell(pbNumber(r.weeklyRSI),"num"),momCell(pbNumber(r.dailyRSI),"num"),momCell(pbNumber(r.hourlyRSI),"num"),momCell(pbNumber(r.previousHourlyRSI),"num"),momCell(pbTime(r.hourlyAsOf)),momCell(pbTime(r.setup?.time)),momCell(pbTime(r.signal?.time)),momCell(numMoney(r.signal?.price),"num"),momCell(r.status,"momentum-status "+(r.status==="BUY SIGNAL"||r.status==="PAPER HOLDING"?"good":r.status==="STALE HOURLY"||r.status==="NO HOURLY DATA"?"bad":"")));body.append(line);
 }
 $("pullbackCount").textContent=pullbackVisible.length+" displayed · "+above.length+" above 70 · "+above.filter(r=>!r.crossDate).length+" unknown cross dates";
 $("pullbackCsv").disabled=!pullbackVisible.length;
 const months=new Map(),ledger=[];
 const month=k=>{if(!months.has(k))months.set(k,{month:k,signals:0,entries:0,exits:0,pnl:0,wins:0,returns:0});return months.get(k)};
 for(const r of reportRows){
   for(const e of r.events||[]){if(e.type==="BUY SIGNAL")month(e.time.slice(0,7)).signals++;if(e.type==="ENTRY")month(e.time.slice(0,7)).entries++}
   for(const t of r.trades||[]){const m=month(t.exit.slice(0,7));m.exits++;m.pnl+=t.pnl;m.wins+=t.return>0?1:0;m.returns+=t.return;ledger.push({...t,symbol:r.symbol,company:r.company,status:"Closed"})}
   if(r.position)ledger.push({...r.position,symbol:r.symbol,company:r.company,status:r.status==="STALE HOURLY"?"Open · stale mark":"Open"});
 }
 pullbackMonthly=[...months.values()].sort((a,b)=>b.month.localeCompare(a.month));
 const wanted=pbPriorMonth||$("pullbackMonth").value;pbPriorMonth=null;
 addOptions($("pullbackMonth"),[["all","All available months"],...pullbackMonthly.map(m=>[m.month,m.month])],wanted||"all");
 const monthFilter=$("pullbackMonth").value;
 const monthlyBody=$("pullbackMonthlyRows");monthlyBody.replaceChildren();
 const selectedMonths=pullbackMonthly.filter(m=>monthFilter==="all"||m.month===monthFilter);
 if(!selectedMonths.length)historyEmpty(monthlyBody,7,"No verified paper signals for this selection.");
 for(const m of selectedMonths){const tr=node("tr");tr.append(momCell(m.month),momCell(m.signals,"num"),momCell(m.entries,"num"),momCell(m.exits,"num"),momCell(numMoney(m.pnl),"num "+sign(m.pnl)),momCell(m.exits?pbNumber(m.wins/m.exits*100)+"%":"—","num"),momCell(m.exits?percent(m.returns/m.exits):"—","num"));monthlyBody.append(tr)}
 pullbackTrades=ledger.filter(t=>monthFilter==="all"||(t.exit||t.entry||"").startsWith(monthFilter)).sort((a,b)=>(b.exit||b.entry).localeCompare(a.exit||a.entry));
 renderPBComparison(d.reportRows);renderPBPortfolio(reportRows,monthFilter);renderPullbackAnalysis(pullbackTrades,selectedMonths,monthFilter);
 const tradeBody=$("pullbackTradeRows");tradeBody.replaceChildren();
 if(!pullbackTrades.length)historyEmpty(tradeBody,10,"No verified simulated trade fills.");
 for(const t of pullbackTrades){const tr=node("tr");tr.append(momStockCell(t),momCell(pbTime(t.signal)),momCell(pbTime(t.entry)),momCell(numMoney(t.price),"num"),momCell(pbTime(t.exit||t.markTime)),momCell(numMoney(t.exitPrice??t.mark),"num"),momCell(numMoney(t.pnl),"num "+sign(t.pnl)),momCell(percent(t.return),"num "+sign(t.return)),momCell(t.reason||t.exitPending?.reason||"—"),momCell(t.status));tradeBody.append(tr)}
 $("pullbackReportSub").textContent=periodLabel+" · Available candle data (all periods): "+pbTime(pullbackReport.first_hour)+" → "+pbTime(hrs)+" · "+pullbackTrades.length+" displayed trades · "+(pullbackReport.scenario_version?pbConfigLabel():"Original exit rules")+(bf&&bf.remaining_chunks?" · provisional / backfill pending":"");
 $("pullbackNotes").textContent=(pullbackReport.notes||["No hourly history has been connected."]).join(" ");
 $("pullbackReportCsv").disabled=!selectedMonths.length;$("pullbackTradesCsv").disabled=!pullbackTrades.length;
 savePullbackPrefs();
}
function exportPullback(){momentumDownload([["Symbol","Company","Monthly RSI","Cross date","Weekly RSI","Daily RSI","Hourly RSI","Previous hourly RSI","Hourly candle IST","Setup IST","Signal IST","Signal close","Status"],...pullbackVisible.map(r=>[r.symbol,r.company,r.monthlyRSI,r.crossDate,r.weeklyRSI,r.dailyRSI,r.hourlyRSI,r.previousHourlyRSI,r.hourlyAsOf,r.setup?.time,r.signal?.time,r.signal?.price,r.status])],"Stock-Story-Pullback-Watchlist.csv")}
function exportPullbackMonthly(){const m=$("pullbackMonth").value;momentumDownload([["Month","BUY signals","Entries","Exits","Gross realized P&L (one share)","Win rate %","Average return %",...pbExitColumns],...pullbackMonthly.filter(x=>m==="all"||x.month===m).map(x=>[x.month,x.signals,x.entries,x.exits,x.pnl,x.exits?100*x.wins/x.exits:null,x.exits?x.returns/x.exits:null,...pbExitValues()])],"Stock-Story-Pullback-"+$("pullbackPeriod").value+"-Monthly.csv")}
function exportPullbackTrades(){momentumDownload([["Symbol","Company","Signal","Entry","Entry price","Exit/mark","Exit/mark price","Gross P&L","Return %","Exit reason","Status","Peak close","Stop level","Trail active",...pbExitColumns],...pullbackTrades.map(t=>[t.symbol,t.company,t.signal,t.entry,t.price,t.exit||t.markTime,t.exitPrice??t.mark,t.pnl,t.return,t.reason||t.exitPending?.reason,t.status,t.trailing?.peak,t.trailing?.stopPrice,t.trailing?.activated,...pbExitValues()])],"Stock-Story-Pullback-"+$("pullbackPeriod").value+"-Trades.csv")}

function csvCell(v){if(typeof v==="number")return Number.isFinite(v)?String(v):"";let s=String(v??"");if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
function exportCSV(){if(!selectionRows.length||rangeState.error)return;const data=[["Rank","Symbol","Company","ISIN","Group","Base Date","End Date","Base Close","End Close","Return %","Vs Nifty 50 (pp)","Vs Sector (pp)"]];for(const x of selectionRows)data.push([x.rank,x.label,x.company,x.isin,selected?.label,rangeState.base,rangeState.end,x.base,x.end,Number(x.change.toFixed(6)),benchmark50?Number((x.change-benchmark50.change).toFixed(6)):"",currentSelectedReturn?Number((x.change-currentSelectedReturn.change).toFixed(6)):""]);
 const blob=new Blob(["\uFEFF"+data.map(r=>r.map(csvCell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=node("a");a.download="Stock-Story-"+(selected?.label||"ranking").replace(/[^a-z0-9-]+/gi,"-")+"-"+rangeState.end+".csv";a.href=url;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function localDashboard(){return location.protocol==="http:"&&["127.0.0.1","localhost"].includes(location.hostname)}
function githubWorkflow(){if(!location.hostname.endsWith(".github.io"))return "";const owner=location.hostname.slice(0,-10),repo=location.pathname.split("/").filter(Boolean)[0]||owner+".github.io";return /^[a-z0-9_-]+$/i.test(owner)&&/^[a-z0-9_.-]+$/i.test(repo)?"https://github.com/"+owner+"/"+repo+"/actions/workflows/update-nse.yml":""}
let polling=null;
function updateBox(message,kind="info",link="",label=""){const el=$("updateStatus");el.hidden=false;el.className="alert "+kind;$("updateMessage").textContent=message;$("updateLink").hidden=!link;if(link){$("updateLink").href=link;$("updateLink").textContent=label}$("updateProgress").hidden=true;$("updateLog").hidden=true}
async function status(){const res=await fetch("/api/update/status",{cache:"no-store",credentials:"same-origin"});if(!res.ok)throw Error("Updater unavailable.");return res.json()}
function showStatus(s){const running=s.phase==="running",done=s.phase==="completed"||s.phase==="partial";updateBox(s.message||"Checking NSE reports…",s.phase==="failed"?"error":s.phase==="partial"?"":"info");$("updatePrices").disabled=running;$("updateDismiss").disabled=running;$("updateProgress").hidden=!running;$("updateProgress").max=Math.max(1,s.total||1);$("updateProgress").value=s.processed||0;$("updateLog").hidden=!(s.log?.length);$("updateLog").textContent=(s.log||[]).slice(-8).join("\n");
 if(running){clearTimeout(polling);polling=setTimeout(poll,1200)}else if(done&&((s.price_generated_at&&s.price_generated_at!==prices.generated_at)||(s.snapshot_generated_at&&s.snapshot_generated_at!==snapshot.generated_at))){persistView();updateBox("New verified NSE snapshot saved. Reloading Stock Story…");setTimeout(()=>location.reload(),350)}}
async function poll(){try{showStatus(await status())}catch(e){$("updatePrices").disabled=false;$("updateDismiss").disabled=false;updateBox("Connection interrupted. Keep the local Python terminal open and reload the page.","error")}}
async function manualUpdate(){if(!localDashboard()){const link=githubWorkflow();updateBox(link?"Open the repository workflow, select Run workflow, then reload after the deployment finishes.":"For one-click updates, extract the full Stock Story project and double-click start_dashboard.bat. On GitHub Pages, run the configured Refresh NSE constituents and prices workflow from your repository Actions tab.","info",link||"http://127.0.0.1:8765/",link?"Open GitHub update workflow ↗":"Open local dashboard ↗");return}
 $("updatePrices").disabled=true;try{const before=await status();if(before.phase==="running"){showStatus(before);return}const res=await fetch("/api/prices/start",{method:"POST",headers:{"X-NSE-Update-Token":before.token},credentials:"same-origin"});if(!res.ok&&res.status!==409)throw Error("Unable to start update.");showStatus(await res.json())}catch(e){$("updatePrices").disabled=false;updateBox("Could not start the local updater. Run start_dashboard.bat and try again.","error")}}
// Strategy 4 — independent persisted filters and lazy-loaded derived event report.
const BO=window.StockStoryBreakout,boKey="stockstory.breakout.settings.v1";
const boSelects=["boUniverse","boPeriod","boFrame","boMode","boWidth","boBuffer","boStatus","boPageSize","boFailExit"];
const boNumbers={boVolume:[0,0,100],boCapital:[100000,1000,100000000],boSlots:[5,1,20],boStop:[5,0,99],boTarget:[10,0,1000],boFee:[.15,0,10]};
const boDates=["boCustomFrom","boCustomTo","boFrom","boTo"];
let boReport=null,boLoading=false,boError="",boSignals=[],boVisible=[],boWatch=[],boPortfolios=[],boPage=0,boOptions=null,boFollowLatest=true,boLoadedFrames=new Set();
function boLatestDate(){return [engine.latest,...Object.values(boReport?.rows||{}).map(r=>r.frames?.hourly?.mark?.time?.slice(0,10))].filter(Boolean).sort().at(-1)||"2026-12-31"}
function boRestore(){const p=readPrefs(boKey)||{};boFollowLatest=p.followLatest!==false;for(const id of boSelects)restoreChoice(id,p[id]);for(const [id,[def,min,max]] of Object.entries(boNumbers)){const v=Number(p[id]);$(id).value=String(p[id]!==undefined&&Number.isFinite(v)&&v>=min&&v<=max?v:def)}
 const latest=engine.latest||"2026-12-31",earliest=engine.earliest||BO.START;
 for(const [id,def] of Object.entries({boCustomFrom:E.shiftMonths(latest,-3),boCustomTo:latest,boFrom:BO.START,boTo:latest})){const saved=p[id],v=(id==="boTo"||id==="boCustomTo")&&saved===p.latestSeen?latest:E.dateOK(saved)?saved:def;$(id).value=v<earliest?earliest:v>latest?latest:v;$(id).max=latest;$(id).min=earliest}
 $("boSearch").value=typeof p.boSearch==="string"?p.boSearch:"";
}
function boSave(){const p={latestSeen:boLatestDate(),followLatest:boFollowLatest};for(const id of [...boSelects,...Object.keys(boNumbers),...boDates,"boSearch"])p[id]=$(id).value;try{localStorage.setItem(boKey,JSON.stringify(p))}catch(e){}}
function boRead(){
 for(const [id,[def,min,max]] of Object.entries(boNumbers)){let v=Number($(id).value);if(!$(id).value.trim()||!Number.isFinite(v)||v<min||v>max)v=def;if(id==="boSlots")v=Math.trunc(v);$(id).value=String(v)}
 const o={universe:$("boUniverse").value,period:$("boPeriod").value,frame:$("boFrame").value,mode:$("boMode").value,width:Number($("boWidth").value)||3,buffer:Number($("boBuffer").value)||0,volume:Number($("boVolume").value),customFrom:$("boCustomFrom").value,customTo:$("boCustomTo").value,from:$("boFrom").value,to:$("boTo").value,capital:Number($("boCapital").value),slots:Number($("boSlots").value),stop:Number($("boStop").value),target:Number($("boTarget").value),fee:Number($("boFee").value),failExit:$("boFailExit").value==="on"};
 return o;
}
function boAssets(o){return engine.members(o.universe==="My Stocks"?watch:engine.official.find(g=>g.label===o.universe)||{kind:"official",stocks:[]})}
function boWantedFrames(){return $("boFrame").value==="all"?BO.FRAMES:[$("boFrame").value]}
async function boLoad(refresh=false,frames=boWantedFrames(),source="strategy"){
 if(boLoading)return;boLoading=true;boError="";$("boWarning").textContent="Loading verified breakout report…";if(source==="lab"){$("labStatus").textContent="Loading selected breakout timeframe…";$("labLoad").disabled=true;}
 try{
   if(refresh||!boReport||boReport.state==="unavailable"){
     const r=await fetch("./data/breakout_report.json",{cache:"no-cache"});if(!r.ok)throw Error("Report not published");const v=await r.json();if(v.schema!==1||!v.rows)throw Error("Invalid report");boReport=v;boLoadedFrames=new Set(v.format==="sharded"?[]:BO.FRAMES);
   }
   if(source==="strategy"){$("boTo").max=boLatestDate();if(boFollowLatest)$("boTo").value=boLatestDate();}
   if(boReport.format==="sharded")for(const frame of frames.filter(f=>!boLoadedFrames.has(f))){
     const list=(boReport.shards||[]).filter(s=>s.frame===frame);
     for(let i=0;i<list.length;i+=4){await Promise.all(list.slice(i,i+4).map(async shard=>{
       if(!/^data\/breakout_shards\/(hourly|daily|weekly|monthly)-\d{3}\.json$/.test(shard.path))throw Error("Invalid shard path");
       const r=await fetch("./"+shard.path,{cache:"no-cache"});if(!r.ok)throw Error("Missing report shard");const data=await r.json();if(data.schema!==1||data.frame!==frame)throw Error("Invalid report shard");
       for(const [key,f] of Object.entries(data.rows||{}))if(boReport.rows[key])boReport.rows[key].frames[frame]=f;
     }))}
     boLoadedFrames.add(frame);
   }
 }catch(e){boError="Some breakout report data could not be loaded. Reload the report; missing candles are not treated as no breakout.";if(!boReport)boReport={schema:1,state:"unavailable",rows:{},coverage:{}}}
 finally{boLoading=false;if(activeView==="strategy"&&$("strategyRule").value==="swing-breakout")renderBO();else if(activeView==="portfolio")renderLab()}
}
function boStamp(t){return t?pbTime(t):"—"}
function boVolumeLabel(e){if(!Number.isFinite(e.ratio))return "Unavailable";return e.ratio>=3?"Very high":e.ratio>=2?"High":e.ratio>=1.5?"Elevated":e.ratio>=1?"Moderate":"Below average"}
function boMark(row,o){const d=engine.latestOnOrBefore(o.to),h=boReport?.rows?.[row.key]?.frames?.hourly?.mark;if(h?.time?.slice(0,10)<=o.to&&h.time.slice(0,10)>d)return h.price;return engine.history.stocks?.[row.key]?.closes?.[engine.dates.indexOf(d)]}
function boStateCell(f,e,o,frame,record){
 const td=node("td");if(!f?.mark){td.append(node("span","momentum-status bad","No candle data"));return td}
 const expected=boReport?.freshness?.[frame]?.expected,latestView=o.to>=engine.latest,stale=latestView&&expected&&(f.mark.time.slice(0,10)!==expected||frame==="daily"&&record?.dailyVerified!==expected);
 if(stale&&!e){td.append(node("span","momentum-status bad","Awaiting verified candle"),node("div","muted","Data "+boStamp(f.mark.time)));return td}
 if(e){const state=BO.visibleState(e,o.to);td.append(node("div","momentum-status "+(state==="Failed"?"bad":"good"),state),node("div","muted",boStamp(e.time)),...(state==="Retested"?[node("div","muted","Retest "+boStamp(e.retest)+(Number.isFinite(e.retestBar?.close)?" · ₹"+numMoney(e.retestBar.close):""))]:[]),node("div","muted",Number.isFinite(e.ratio)?e.ratio.toFixed(2)+"× volume":"Volume —"))}
 else {const level=f.levels?.[o.width],available=level&&level.confirmed?.slice(0,10)<=o.to&&(o.mode!=="lower"||level.lower),gap=available&&f.mark.time.slice(0,10)<=o.to&&Number.isFinite(f.mark.price)&&level.price>0?(level.price-f.mark.price)/level.price*100:null,near=Number.isFinite(gap)&&gap>=0&&gap<=5;td.append(node("div",near?"momentum-status good":"",available?(near?"Approaching BO · "+gap.toFixed(2)+"% below":"Watch")+" ₹"+numMoney(level.price):"No matching BO"),node("div","muted","Data "+boStamp(f.mark.time)))}
 if(e){const level=f.levels?.[o.width],gap=level&&level.time!==e.pivot&&level.confirmed?.slice(0,10)<=o.to&&(o.mode!=="lower"||level.lower)&&f.mark.time.slice(0,10)<=o.to&&level.price>0?(level.price-f.mark.price)/level.price*100:null;if(Number.isFinite(gap)&&gap>=0&&gap<=5)td.append(node("div","momentum-status good","Approaching new BO · "+gap.toFixed(2)+"% below ₹"+numMoney(level.price)));td.append(node("div","muted","Data "+boStamp(f.mark.time)))}
 if(stale)td.append(node("span","momentum-status bad","Stale · awaiting "+dateLabel(expected)));
 return td;
}
function renderBO(){
 const o=boOptions=boRead(),custom=o.period==="Custom";$("boCustomStartField").hidden=$("boCustomEndField").hidden=!custom;boSave();
 $("strategyAsOf").textContent="Swing High Breakout · "+o.universe+" · "+o.period;
 if(!boLoading&&!boError&&(!boReport||boReport.format==="sharded"&&boWantedFrames().some(f=>!boLoadedFrames.has(f)))){boLoad()}
 const report=boReport||{rows:{},coverage:{}},validDates=E.dateOK(o.from)&&E.dateOK(o.to)&&o.from<=o.to&&o.to<=boLatestDate()&&o.from>=engine.earliest&&(!custom||E.dateOK(o.customFrom)&&E.dateOK(o.customTo)&&o.customFrom<o.customTo&&o.customTo<=engine.latest);
 const assets=boAssets(o),rankAnchor=custom?o.customTo:engine.latest,ranking=validDates?BO.leaders(engine,assets,o.period,rankAnchor,o.customFrom,o.customTo):{rows:[],error:"Choose valid ranking and backtest dates."};
 boWatch=ranking.rows;boSignals=validDates&&!boLoading?BO.signalRows(report,engine,assets,o):[];
 const byKey=new Map();for(const e of boSignals){if(!byKey.has(e.key))byKey.set(e.key,new Map());const m=byKey.get(e.key);if(!m.has(e.frame))m.set(e.frame,e)}
 const active=boWatch.filter(a=>byKey.has(a.key)),high=active.filter(a=>[...byKey.get(a.key).values()].some(e=>e.ratio>=2)),multi=active.filter(a=>byKey.get(a.key).size>1);
 const covered=boWatch.filter(a=>report.rows?.[a.key]?.frames?.daily?.mark).length,hrs=boWatch.filter(a=>report.rows?.[a.key]?.frames?.hourly?.mark).length;
 dashCard("boMonitored","Top 20 gainers",String(boWatch.length),covered+" daily OHLCV · "+hrs+" hourly");
 dashCard("boBreakouts","Stocks with a signal",String(active.length),"Current Top 20 · selected history","pos");
 dashCard("boHighVol","High-volume breakouts",String(high.length),"Breakout candle ≥2× average","pos");
 dashCard("boMulti","Multi-timeframe",String(multi.length),"Signals in 2 or more selected timeframes","pos");
 const c=report.coverage||{};
 const freshness=$("boFreshness");freshness.replaceChildren();
 for(const [label,frame] of [["Verified NSE close","nse"],["Latest hourly candle","hourly"],["Daily OHLCV","daily"],["Last completed week","weekly"],["Last completed month","monthly"]]){
   const card=node("div","market-card"),f=report.freshness?.[frame];
   const verifiedNse=[...engine.dates].reverse().find(d=>engine.coverage[d]?.index==="ok"&&engine.coverage[d]?.stocks==="ok");
   const expected=frame==="nse"?verifiedNse:frame==="hourly"?f?.latest:f?.expected;
   const count=frame==="nse"?null:boWatch.filter(a=>{const r=report.rows?.[a.key];return expected&&(frame==="hourly"?r?.frames?.hourly?.mark?.time===expected:r?.frames?.[frame]?.mark?.time?.slice(0,10)===expected)&&(frame!=="daily"||r.dailyVerified===expected)}).length;
   const verified=engine.latest&&engine.coverage[engine.latest]?.index==="ok"&&engine.coverage[engine.latest]?.stocks==="ok";
   const detail=frame==="nse"?(verified?"Index and stock closes verified":"NSE data incomplete"):!expected?"Awaiting freshness report":count+" / "+boWatch.length+" selected stocks current"+(count===boWatch.length?"":" · pending candles");
   card.append(node("div","market-card-label",label),node("div","market-card-value "+(frame==="nse"?verified?"pos":"neg":expected&&count===boWatch.length?"pos":"neg"),expected?(frame==="hourly"?boStamp(expected):dateLabel(expected)):"—"),node("div","market-card-detail",detail));freshness.append(card);
 }
 $("boWarning").textContent=boLoading?"Loading verified breakout report…":boError||ranking.error||(!validDates?"Invalid dates.":("Source: "+(report.source||"OHLCV not connected")+" · "+(report.generatedAt?boStamp(report.generatedAt):"Awaiting first update")+" · "+(report.state||"unavailable").toUpperCase()+". Historical collection: "+(c.daily_checked??0)+"/"+(c.planned_daily??0)+" daily histories; "+(c.pending_hourly_ranges??"—")+" hourly ranges pending. "+(c.pending_retest_outside_top20??0)+" additional former leaders monitored for hourly retests. Results are provisional until complete. Raw-price events spanning corporate actions are suppressed; open shares require reconciliation."));
 $("boCoverageNote").textContent="Current ranking uses "+(ranking.range?dateLabel(ranking.range.base)+" → "+dateLabel(ranking.range.end):"available endpoints")+". "+(boWatch.length-covered)+" selected stock(s) lack daily OHLCV; "+(boWatch.length-hrs)+" lack hourly data. Custom periods and My Stocks are calculated locally; only historical eligibility under server-configured selections is collected and published. To enable missing symbols or a new custom window, download collection settings and replace breakout_config.json in the repository, then run the Swing Breakout Update. The browser cannot transmit saved My Stocks to the private collector automatically.";
 $("boWatchSub").textContent=boWatch.length+" gainers · "+(ranking.priced??0)+"/"+assets.length+" priced · latest qualifying signal through "+dateLabel(o.to);
 const body=$("boWatchRows");body.replaceChildren();
 for(const a of boWatch){const record=report.rows?.[a.key],m=byKey.get(a.key)||new Map(),tr=node("tr");tr.append(momCell(a.rank,"num"),momStockCell({symbol:a.label,company:a.company}),momCell(percent(a.change),"num "+sign(a.change)),momCell(numMoney(boMark(a,o)),"num"));
   for(const f of BO.FRAMES){const td=boStateCell(record?.frames?.[f],m.get(f),o,f,record);if(o.frame!=="all"&&o.frame!==f){td.replaceChildren(node("span","","Not selected"))}tr.append(td)}
   const hr=record?.frames?.hourly;tr.append(momCell(hr?.mark?.time?.slice(0,10)<=o.to?saNum(hr.rsi):"—","num"));for(const f of ["daily","weekly","monthly"])tr.append(momCell(saNum(engine.stockRSI(a,f,engine.latestOnOrBefore(o.to)).value),"num"));body.append(tr)}
 if(!boWatch.length)historyEmpty(body,12,ranking.error||"No positive gainers with verified ranking endpoints.");
 $("boWatchCsv").disabled=!boWatch.length;
 renderBOSignals();
 const frames=o.frame==="all"?BO.FRAMES:[o.frame];boPortfolios=validDates&&boReport&&!boLoading&&Object.values(report.rows).some(r=>r.frames?.daily?.mark||r.frames?.hourly?.mark)?frames.filter(f=>(report.format!=="sharded"||boLoadedFrames.has(f))&&assets.some(a=>report.rows?.[a.key]?.frames?.[f]?.mark)).map(f=>BO.simulate(boSignals,engine,o,f)):[];
 renderBOPaper();boSave();
}
function renderBOSignals(){
 const o=boOptions;if(!o)return;const filter=$("boStatus").value,q=$("boSearch").value.trim().toUpperCase(),size=Number($("boPageSize").value)||50;
 boVisible=boSignals.filter(e=>(filter==="all"||BO.visibleState(e,o.to)===filter)&&(!q||(e.symbol+" "+e.company).toUpperCase().includes(q)));const pages=Math.max(1,Math.ceil(boVisible.length/size));boPage=Math.min(Math.max(0,boPage),pages-1);
 $("boSignalSub").textContent=boVisible.length+" matching / "+boSignals.length+" historical eligible signals · rank at signal, not today's Top 20";
 $("boPageInfo").textContent="Page "+(boPage+1)+" of "+pages;$("boPrev").disabled=boPage===0;$("boNext").disabled=boPage>=pages-1;
 const body=$("boSignalRows");body.replaceChildren();
 for(const e of boVisible.slice(boPage*size,(boPage+1)*size)){const last=boMark(e,o),state=BO.visibleState(e,o.to),tr=node("tr"),ratio=Number.isFinite(e.ratio)?e.ratio.toFixed(2)+"× · "+boVolumeLabel(e):"—";tr.append(momStockCell(e),momCell(e.frame),momCell(e.rank+" · "+dateLabel(e.rankDate)),momCell(boStamp(e.pivot)),momCell(numMoney(e.level),"num"),momCell(boStamp(e.time)),momCell(numMoney(e.price),"num"),momCell(percent(E.returnPct(e.level,e.price)),"num pos"),momCell(e.volume==null?"—":Math.round(e.volume).toLocaleString("en-IN"),"num"),momCell(e.avg==null?"—":Math.round(e.avg).toLocaleString("en-IN"),"num"),momCell(ratio,"num"),momCell(e.retest?.slice(0,10)<=o.to?boStamp(e.retest):"—"),momCell(e.fail?.[0]?.slice(0,10)<=o.to?boStamp(e.fail[0]):"—"),momCell(state,"momentum-status "+(state==="Failed"?"bad":"good")),momCell(numMoney(last),"num"),momCell(percent(E.returnPct(e.price,last)),"num "+sign(E.returnPct(e.price,last))));body.append(tr)}
 if(!boVisible.length)historyEmpty(body,16,boLoading?"Loading derived breakout signals…":"No matching verified breakouts in the available candle history.");
 $("boSignalCsv").disabled=!boVisible.length;boSave();
}
function renderBOPaper(){
 const o=boOptions,body=$("boPaperRows"),monthly=$("boMonthlyRows"),trades=$("boTradeRows");body.replaceChildren();monthly.replaceChildren();trades.replaceChildren();
 $("boPaperSub").textContent="₹"+numMoney(o.capital)+" per independent timeframe · "+o.slots+" slots · "+o.fee+"% per side · "+dateLabel(o.from)+" → "+dateLabel(o.to)+" · "+(boReport?.state||"unavailable")+" coverage";
 const ledger=[];for(const p of boPortfolios){const tr=node("tr");tr.append(momCell(p.frame),momCell(numMoney(p.equity),"num"),momCell(percent(p.ret),"num "+sign(p.ret)),momCell(p.closed,"num"),momCell(Number.isFinite(p.win)?p.win.toFixed(2)+"%":"—","num"),momCell(p.open.length,"num"),momCell(p.skipped+" / "+p.noFill,"num"),momCell(numMoney(p.realized),"num "+sign(p.realized)),momCell(numMoney(p.fees),"num"));body.append(tr);
   for(const m of p.monthly){const line=node("tr");line.append(momCell(p.frame),momCell(m.month),momCell(m.signals,"num"),momCell(m.buys,"num"),momCell(m.sells,"num"),momCell(numMoney(m.net),"num "+sign(m.net)));monthly.append(line)}ledger.push(...p.trades,...p.open)}
 if(!boPortfolios.length)historyEmpty(body,9,"Backtest unavailable until the derived candle report is collected.");
 if(!monthly.children.length)historyEmpty(monthly,6,"No completed or pending signals for these settings.");
 ledger.sort((a,b)=>b.entry.localeCompare(a.entry));$("boLedgerSub").textContent=ledger.length+" simulated positions · latest 100 shown; CSV includes all";
 for(const t of ledger.slice(0,100)){const tr=node("tr");tr.append(momStockCell(t),momCell(t.frame),momCell(boStamp(t.entry)),momCell(t.qty,"num"),momCell(numMoney(t.price),"num"),momCell(boStamp(t.exitTime||t.markTime)),momCell(numMoney(t.exitPrice??t.markPrice),"num"),momCell(numMoney(t.net),"num "+sign(t.net)),momCell(percent(t.ret),"num "+sign(t.ret)),momCell(t.status+(t.reason?" · "+t.reason:"")));trades.append(tr)}
 if(!ledger.length)historyEmpty(trades,10,"No simulated entries in this report.");
 $("boTradeCsv").disabled=!ledger.length;$("boMonthlyCsv").disabled=!boPortfolios.some(p=>p.monthly.length);
}
function boExportSignals(){const o=boOptions;momentumDownload([["Stock","Company","Timeframe","Rank at signal","Rank date","Rank return %","Swing high date","Swing high","BO time","BO close","BO %","BO volume","Average previous 20","Volume ratio","Retest","Failed","Status","Latest close","Since BO %","Pivot width","Buffer %","Mode","Volume filter"],...boVisible.map(e=>[e.symbol,e.company,e.frame,e.rank,e.rankDate,e.change,e.pivot,e.level,e.time,e.price,E.returnPct(e.level,e.price),e.volume,e.avg,e.ratio,e.retest?.slice(0,10)<=o.to?e.retest:null,e.fail?.[0]?.slice(0,10)<=o.to?e.fail[0]:null,BO.visibleState(e,o.to),boMark(e,o),E.returnPct(e.price,boMark(e,o)),o.width,o.buffer,o.mode,o.volume])],"Stock-Story-Breakout-Signals.csv")}
function boExportWatch(){const o=boOptions;momentumDownload([["Rank","Symbol","Company","Period return","Latest close",...BO.FRAMES.flatMap(f=>[f+" last signal",f+" state",f+" OHLCV as of"])],...boWatch.map(a=>[a.rank,a.label,a.company,a.change,boMark(a,o),...BO.FRAMES.flatMap(f=>{const e=boSignals.find(e=>e.key===a.key&&e.frame===f);return [e?.time,e?BO.visibleState(e,o.to):null,boReport?.rows?.[a.key]?.frames?.[f]?.mark?.time]})])],"Stock-Story-Breakout-Watchlist.csv")}
function boExportTrades(){const o=boOptions;momentumDownload([["Stock","Company","Timeframe","Signal","Entry","Quantity","Entry price","Exit time","Exit price","Mark time","Mark price","Net P&L","Net return %","Status","Reason","Initial capital","Slots","Stop %","Target %","Failed BO exit","Fee % per side"],...boPortfolios.flatMap(p=>[...p.trades,...p.open].map(t=>[t.symbol,t.company,t.frame,t.signal,t.entry,t.qty,t.price,t.exitTime,t.exitPrice,t.markTime,t.markPrice,t.net,t.ret,t.status,t.reason,o.capital,o.slots,o.stop,o.target,o.failExit,o.fee]))],"Stock-Story-Breakout-Trades.csv")}
function boExportMonthly(){momentumDownload([["Timeframe","Month","Signals","Buys","Sells","Realized net P&L"],...boPortfolios.flatMap(p=>p.monthly.map(m=>[p.frame,m.month,m.signals,m.buys,m.sells,m.net]))],"Stock-Story-Breakout-Monthly.csv")}
function boExportCollection(){const o=boOptions,config=boReport?.config||{},ranges=[...(config.custom_ranges||[])];if(o.period==="Custom"&&!ranges.some(x=>x.universe===o.universe&&x.from===o.customFrom&&x.to===o.customTo))ranges.push({universe:o.universe,from:o.customFrom,to:o.customTo});const out={watch_symbols:[...new Set([...(config.watch_symbols||[]),...watch.symbols])],custom_ranges:ranges.slice(-12)};const a=node("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(out,null,2)],{type:"application/json"}));a.download="breakout_config.json";document.body.append(a);a.click();a.remove();URL.revokeObjectURL(a.href)}
function boInit(){boRestore();for(const id of [...boSelects.filter(i=>!["boStatus","boPageSize"].includes(i)),...Object.keys(boNumbers),...boDates])$(id).addEventListener("change",()=>{if(id==="boTo")boFollowLatest=$("boTo").value===boLatestDate();boPage=0;renderBO()});for(const id of ["boStatus","boPageSize","boSearch"])$(id).addEventListener(id==="boSearch"?"input":"change",()=>{boPage=0;renderBOSignals()});$("boPrev").onclick=()=>{boPage--;renderBOSignals()};$("boNext").onclick=()=>{boPage++;renderBOSignals()};$("boLatest").onclick=()=>{boFollowLatest=true;$("boTo").value=boLatestDate();if($("boPeriod").value==="Custom")$("boCustomTo").value=engine.latest;renderBO()};$("boRetry").onclick=()=>boLoad(true);$("boSignalCsv").onclick=boExportSignals;$("boWatchCsv").onclick=boExportWatch;$("boTradeCsv").onclick=boExportTrades;$("boMonthlyCsv").onclick=boExportMonthly;$("boCollection").onclick=boExportCollection}

// Market Breadth & Regime: independent saved controls and verified EOD research.
const MB=window.StockStoryBreadth,mbKey="stockstory.market-breadth.settings.v1",mbPageSize=25,mbColors=["#2563eb","#07876a","#bf8130"],mbRegimeColors={Leading:"#087c61",Improving:"#2563eb",Weakening:"#bf8130",Lagging:"#b93842"};
const mbSelects=["mbUniverse","mbBenchmark","mbWindow","mbThreshold","mbCoverage","mbRotationPeriod","mbRotationScope","mbQuadrant","mbRotationSort","mbStockFilter","mbStockSort","mbSignalHorizon"];
let mbPlan=null,mbCache=null,mbBenchmarkCache=new Map(),mbCurrent=null,mbHistory=[],mbStocks=[],mbVisibleStocks=[],mbRotation=null,mbVisibleRotation=[],mbJoined=[],mbCohort=[],mbWindowResult=null,mbHistPage=0,mbStockPage=0,mbPlotPoints=[],mbFeed=null,mbFeedBusy=false,mbFeedError="",mbContext=[];
const mbRate=v=>Number.isFinite(v)?v.toFixed(1)+"%":"—",mbCount=n=>Number.isFinite(n)?n.toLocaleString("en-IN"):"—";
const mbRatio=r=>!r?.adEligible?"—":r.decline===0?(r.advance>0?"No declines":"—"):r.adRatio.toFixed(2)+"×";
const mbRegimeClass=r=>r?.kind==="bullish"?"pos":r?.kind==="bearish"?"neg":r?.kind==="mixed"?"mb-regime-mixed":"neutral";
function mbSave(){try{localStorage.setItem(mbKey,JSON.stringify({...Object.fromEntries(mbSelects.map(id=>[id,$(id).value])),mbEnd:$("mbEnd").value,latestSeen:engine.latest,mbStockSearch:$("mbStockSearch").value}))}catch(e){}}
function mbRestore(){
 const select=$("mbUniverse"),p=readPrefs(mbKey)||{};
 for(const g of engine.official.filter(g=>g.category==="Broad Market").sort((a,b)=>a.label.localeCompare(b.label))){const opt=node("option","",g.label);opt.value=g.key;select.append(opt)}
 select.value=engine.benchmark500?.key||"all";
 for(const id of mbSelects)restoreChoice(id,p[id]);readSearch("mbStockSearch",p);
 $("mbEnd").min=engine.earliest||"";$("mbEnd").max=engine.latest||"";
 $("mbEnd").value=engine.latest||"";restoreDate("mbEnd",p.mbEnd,p.latestSeen,true);
}
function mbPageButtons(prefix,count,page){
 const max=Math.max(0,Math.ceil(count/mbPageSize)-1);page=Math.min(Math.max(0,page),max);
 $(prefix+"Prev").disabled=page===0;$(prefix+"Next").disabled=page>=max;
 $(prefix+"Page").textContent=count?(page*mbPageSize+1)+"–"+Math.min(count,(page+1)*mbPageSize)+" of "+count:"0 rows";return page;
}
function mbRegimeNode(r){return node("span","mb-regime mb-regime-"+(r?.kind||"unavailable"),r?.name||"Insufficient data")}
function mbAboveCell(m){const td=node("td","num",mbRate(m?.percent));td.append(node("span","mb-sub",m?m.above+"/"+m.eligible+" eligible · "+mbRate(m.coverage):"—"));return td}
// Dashboard overview follows the selected return endpoint, not the independent detail date.
let mbOverviewCache=null;
function mbOverview(range){
 const end=range?.error?null:range?.end,universe=$("mbUniverse").value,group=engine.indexMap.get(universe),label=group?.label||"All monitored stocks",bench=$("mbBenchmark").value==="Nifty 500"?engine.benchmark500:engine.benchmark50,opts={threshold:Number($("mbThreshold").value),minCoverage:Number($("mbCoverage").value)};
 let row=null,reg=null;
 if(end){
  if(!mbPlan)mbPlan=MB.sessionPlan(engine);
  const cache=mbCache?.key.startsWith(universe+"|")?mbCache:mbOverviewCache?.key.startsWith(universe+"|")?mbOverviewCache:null;
  if(!cache){const assets=group?engine.members(group):universe==="all"?engine.uniqueMembers(engine.official):[];mbOverviewCache={key:universe+"|"+end,agg:MB.aggregate(engine,assets,mbPlan,end)}}
  row=(cache||mbOverviewCache).agg.rows.find(x=>x.date===end);
  const bk=bench?.key||"none";if(!mbBenchmarkCache.has(bk))mbBenchmarkCache.set(bk,MB.benchmarkTrack(engine,bench,mbPlan));
  reg=MB.regime(row,mbBenchmarkCache.get(bk).find(x=>x.date===end),opts);
 }
 const when=end?dateLabel(end):"No valid date";
 dashCard("dashRegime","Market regime",reg?.name||"—",label+" · "+$("mbBenchmark").value+" · "+when,mbRegimeClass(reg));
 if(row){const detail=node("div","dash-signal-sub","Above 50 DMA "+mbRate(row.maz[1]?.percent)+" · 200 DMA "+mbRate(row.maz[2]?.percent));$("dashRegime").append(detail)}
 dashCard("dashParticipation","Daily market breadth",row?.adEligible?row.advance+" ↑ / "+row.decline+" ↓":"—",label+" · "+when+(row?.adEligible?" · "+row.flat+" flat · "+mbRate(row.adCoverage)+" coverage"+(row.adCoverage<opts.minCoverage?" · low coverage":""):" · No verified comparisons"),sign(row?.net));
 if(row?.adEligible){const track=node("div","rotation-track"),adv=node("span","rotation-fill", ""),dec=node("span","rotation-fill",""),flat=node("span","rotation-fill","");track.style.display="flex";track.style.marginTop="9px";for(const [part,count,color] of [[adv,row.advance,"#087c61"],[dec,row.decline,"#c65b60"],[flat,row.flat,"#a1a8b0"]]){part.style.width=100*count/row.adEligible+"%";part.style.background=color;track.append(part)}$("dashParticipation").append(track)}
}
function mbCardValues(r,n,minCoverage){
 if(!r){for(const [id,name] of [["mbRegime","Market regime"],["mbBench","Benchmark trend"],["mbADRatio","Advance / decline ratio"],["mbADCounts","Advances / declines / flat"],["mbAbove20","Above 20 DMA"],["mbAbove50","Above 50 DMA"],["mbAbove200","Above 200 DMA"],["mbRSI70","Daily RSI ≥70"]])dashCard(id,name,"—","No verified selected session");return}
 const b=r.benchmark,reg=r.regime;
 dashCard("mbRegime","Market regime",reg.name,reg.note,mbRegimeClass(reg));
 const trend=b?.above?.[1]!==null&&b?.above?.[2]!==null&&Number.isFinite(b?.ma?.[1])&&Number.isFinite(b?.ma?.[2])?(b.close>b.ma[1]&&b.close>b.ma[2]?"Above both":b.close<b.ma[1]&&b.close<b.ma[2]?"Below both":"Mixed / equal"):"Insufficient history";
 dashCard("mbBench",$("mbBenchmark").value+" trend",trend,Number.isFinite(b?.close)?"Close "+money.format(b.close)+" · 50 DMA "+(Number.isFinite(b.ma[1])?money.format(b.ma[1]):"—")+" · 200 DMA "+(Number.isFinite(b.ma[2])?money.format(b.ma[2]):"—"):"No verified benchmark close",trend==="Above both"?"pos":trend==="Below both"?"neg":"neutral");
 dashCard("mbADRatio","Advance / decline ratio",mbRatio(r),r.adEligible+"/"+n+" eligible · "+mbRate(r.adCoverage)+" coverage"+(r.adEligible&&r.adCoverage<minCoverage?" · low coverage":""),r.adRatio>1?"pos":r.adRatio<1&&r.adRatio!==null?"neg":"neutral");
 dashCard("mbADCounts","Advances / declines / flat",r.adEligible?r.advance+" / "+r.decline+" / "+r.flat:"—",r.adEligible?"Net "+(r.net>0?"+":"")+r.net+" · "+(n-r.adEligible)+" not comparable":"No consecutive verified prices",sign(r.net));
 MB.PERIODS.forEach((p,i)=>{const m=r.maz[i];dashCard("mbAbove"+p,"Above "+p+" DMA",mbRate(m.percent),m.above+" / "+m.eligible+" eligible · "+mbRate(m.coverage)+" of cohort"+(m.eligible&&m.coverage<minCoverage?" · low coverage":""),m.percent>=Number($("mbThreshold").value)?"pos":m.percent<=100-Number($("mbThreshold").value)&&m.percent!==null?"neg":"neutral")});
 dashCard("mbRSI70","Daily RSI ≥70",mbRate(r.rsiEligible?r.rsi[3]/r.rsiEligible*100:null),r.rsi[3]+" / "+r.rsiEligible+" eligible · "+mbRate(r.rsiCoverage)+" of cohort");
}
function mbRSIRender(r){
 const body=$("mbRSIBins");body.replaceChildren();$("mbRSINote").textContent=r?r.rsiEligible+" of "+r.total+" stocks with 14 consecutive verified daily RSI changes; "+(r.total-r.rsiEligible)+" unavailable.":"No verified RSI sample.";
 for(const [i,label] of MB.RSI_BINS.entries()){const count=r?.rsi[i]||0,v=r?.rsiEligible?count/r.rsiEligible*100:null,row=node("div","mb-rsi-row"),track=node("div","mb-rsi-track"),bar=node("div","mb-rsi-bar");bar.style.background=["#b93842","#d9a241","#72a9d5","#07876a"][i];bar.style.width=(v||0)+"%";track.append(bar);row.append(node("span","",label),track,node("span","mb-rsi-value",count+" · "+mbRate(v)));body.append(row)}
}
function mbHistoryRender(){
 const body=$("mbHistoryRows");body.replaceChildren();const list=[...mbHistory].reverse();mbHistPage=mbPageButtons("mbHist",list.length,mbHistPage);
 for(const r of list.slice(mbHistPage*mbPageSize,(mbHistPage+1)*mbPageSize)){
  const tr=node("tr"),reg=node("td");reg.append(mbRegimeNode(r.regime));const b=r.benchmark;
  tr.append(node("td","",dateLabel(r.date)),reg,node("td","num",r.adEligible?r.advance+" / "+r.decline+" / "+r.flat:"—"),node("td","num",r.adEligible+" / "+r.total),node("td","num",mbRatio(r)),node("td","num",mbCount(r.adLine)),...r.maz.map(mbAboveCell),node("td","num",r.rsiEligible?r.rsi[3]+"/"+r.rsiEligible+" · "+mbRate(r.rsi[3]/r.rsiEligible*100):"—"),node("td","num",Number.isFinite(b?.close)?money.format(b.close):"—"),...([1,2].map(i=>node("td","num",Number.isFinite(b?.ma?.[i])?money.format(b.ma[i]):"—"))));body.append(tr);
 }
 if(!list.length)historyEmpty(body,13,"No historical session within the selected window.");
 const cnt=Object.fromEntries(["bullish","bearish","mixed","unavailable"].map(k=>[k,list.filter(r=>r.regime.kind===k).length]));
 $("mbHistoryNote").textContent=(mbWindowResult?.start?dateLabel(mbWindowResult.start)+" → "+dateLabel(mbWindowResult.end)+" · ":"")+list.length+" market sessions · "+cnt.bullish+" bullish · "+cnt.bearish+" bearish · "+cnt.mixed+" mixed · "+cnt.unavailable+" insufficient data.";
 $("mbExport").disabled=!list.length;
}
function mbStockRender(){
 const filter=$("mbStockFilter").value,q=$("mbStockSearch").value.trim().toLowerCase(),sort=$("mbStockSort").value;
 const match=r=>filter==="advance"?r.change>0:filter==="decline"?r.change<0:filter==="above200"?r.above[2]===true:filter==="below200"?r.above[2]===false:filter==="rsi70"?r.rsi!==null&&r.rsi>=70:filter==="rsi30"?r.rsi!==null&&r.rsi<30:filter==="missing"?r.change===null||r.rsi===null||r.above.some(v=>v===null):true;
 mbVisibleStocks=mbStocks.filter(r=>match(r)&&(!q||(r.symbol+" "+r.company).toLowerCase().includes(q))).sort((a,b)=>{
  if(sort==="symbol")return a.symbol.localeCompare(b.symbol);const k=sort==="rsi"?"rsi":"change",x=a[k],y=b[k];return Number.isFinite(x)!==Number.isFinite(y)?Number.isFinite(x)?-1:1:Number.isFinite(x)&&x!==y?sort==="low"?x-y:y-x:a.symbol.localeCompare(b.symbol);
 });
 const body=$("mbStockRows");body.replaceChildren();mbStockPage=mbPageButtons("mbStock",mbVisibleStocks.length,mbStockPage);
 for(const r of mbVisibleStocks.slice(mbStockPage*mbPageSize,(mbStockPage+1)*mbPageSize)){const tr=node("tr");tr.append(momStockCell(r),node("td","num",Number.isFinite(r.close)?"₹"+money.format(r.close):"—"),node("td","num "+sign(r.change),percent(r.change)),...r.above.map(v=>node("td",v===true?"pos":v===false?"neutral":"muted",v===true?"Above":v===false?"At / below":"—")),node("td","num",Number.isFinite(r.rsi)?r.rsi.toFixed(2):"—"));body.append(tr)}
 if(!mbVisibleStocks.length)historyEmpty(body,7,"No stocks match the selected filters.");
 $("mbStockNote").textContent=mbVisibleStocks.length+" of "+mbStocks.length+" current cohort members · values as of "+(mbCurrent?dateLabel(mbCurrent.date):"—")+". Missing indicators remain blank.";
 $("mbStockCSV").disabled=!mbVisibleStocks.length;
}
function mbRotationRender(){
 const rows=mbRotation?.rows||[],filter=$("mbQuadrant").value,sort=$("mbRotationSort").value;
 mbVisibleRotation=rows.filter(r=>filter==="all"||r.quadrant===filter).sort((a,b)=>{
  if(sort==="name")return a.label.localeCompare(b.label);const k=sort==="return"?"change":sort==="delta"?"delta":"rs",x=a[k],y=b[k];return Number.isFinite(x)!==Number.isFinite(y)?Number.isFinite(x)?-1:1:Number.isFinite(x)&&x!==y?y-x:a.label.localeCompare(b.label)
 });
 const body=$("mbRotationRows");body.replaceChildren();
 for(const r of mbVisibleRotation){const tr=node("tr"),g=engine.indexMap.get(r.key),label=node("td");label.append(g&&!mbRotation.current.error?dashButton(r.label,()=>drillGroup(g,"performance",mbRotation.current),"lab-select"):node("span","",r.label));tr.append(label,node("td","mb-regime mb-quadrant-"+r.quadrant.toLowerCase(),r.quadrant),node("td","num "+sign(r.change),percent(r.change)),node("td","num "+sign(r.previous),percent(r.previous)),node("td","num "+sign(r.rs),percent(r.rs," pp")),node("td","num "+sign(r.priorRS),percent(r.priorRS," pp")),node("td","num "+sign(r.delta),percent(r.delta," pp")));body.append(tr)}
 if(!mbVisibleRotation.length)historyEmpty(body,7,"No official indices match this rotation filter.");
 const q=$("mbQuadrants");q.replaceChildren();for(const phase of ["Leading","Improving","Weakening","Lagging"]){const el=node("div","mb-quadrant-card");el.append(node("span","mb-quadrant-"+phase.toLowerCase(),phase),node("strong","",rows.filter(r=>r.quadrant===phase).length));q.append(el)}
 const w=mbRotation?.current,p=mbRotation?.prior,range=r=>r&&!r.error?dateLabel(r.base)+" → "+dateLabel(r.end):"Unavailable";
 $("mbRotationNote").textContent="Current "+range(w)+" · previous "+range(p)+" · vs "+$("mbBenchmark").value+" · "+rows.filter(r=>r.quadrant==="Unavailable").length+" missing quadrant(s) · "+mbVisibleRotation.length+" displayed.";
 $("mbRotationCSV").disabled=!mbVisibleRotation.length;mbDrawRotation();
}
function mbCanvas(id){
 const canvas=$(id),rect=canvas.getBoundingClientRect(),w=Math.max(260,rect.width||500),h=Math.max(180,rect.height||260),dpr=window.devicePixelRatio||1;
 canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);const ctx=canvas.getContext("2d");if(!ctx)return null;
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);ctx.font="11px system-ui, sans-serif";ctx.fillStyle="#607084";return {canvas,ctx,w,h};
}
function mbLineChart(id,rows,series,{min,max,suffix="",thresholds=[]}={}){
 const box=mbCanvas(id);if(!box)return;const {ctx,w,h}=box,left=48,right=15,top=14,bottom=30,pw=w-left-right,ph=h-top-bottom,vals=rows.flatMap(r=>series.map(s=>s.value(r))).filter(Number.isFinite);
 if(!vals.length){ctx.textAlign="center";ctx.fillText("Insufficient verified coverage for this chart.",w/2,h/2);return}
 if(min===undefined){min=Math.min(0,...vals);max=Math.max(0,...vals);if(min===max){min--;max++}else{const pad=Math.max(1,(max-min)*.08);min-=pad;max+=pad}}
 const x=i=>left+(rows.length===1?pw/2:i/(rows.length-1)*pw),y=v=>top+(max-v)/(max-min)*ph;
 ctx.textAlign="right";ctx.strokeStyle="#e2e8ef";ctx.lineWidth=1;for(let i=0;i<=4;i++){const v=min+(max-min)*i/4,yy=y(v);ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(w-right,yy);ctx.stroke();ctx.fillText(v.toFixed(0)+suffix,left-5,yy+4)}
 for(const t of thresholds){if(t<=min||t>=max)continue;ctx.setLineDash([4,4]);ctx.strokeStyle="#a5afba";ctx.beginPath();ctx.moveTo(left,y(t));ctx.lineTo(w-right,y(t));ctx.stroke();ctx.setLineDash([])}
 ctx.textAlign="center";const ticks=Math.min(rows.length,w<480?3:5);for(let i=0;i<ticks;i++){const j=ticks===1?0:Math.round(i*(rows.length-1)/(ticks-1));ctx.fillText(dateLabel(rows[j].date),Math.max(left,Math.min(w-30,x(j))),h-8)}
 for(const s of series){
  ctx.strokeStyle=s.color;ctx.fillStyle=s.color;ctx.lineWidth=2;ctx.beginPath();let prior=false,lastSegment=null;
  for(const [i,r] of rows.entries()){const v=s.value(r),segment=s.segment?.(r);if(!Number.isFinite(v)){prior=false;lastSegment=null;continue}if(prior&&(!s.segment||lastSegment===segment))ctx.lineTo(x(i),y(v));else ctx.moveTo(x(i),y(v));prior=true;lastSegment=segment}ctx.stroke();
  for(const [i,r] of rows.entries()){const v=s.value(r);if(!Number.isFinite(v))continue;const p=rows[i-1],q=rows[i+1];if((!p||!Number.isFinite(s.value(p)))&&(!q||!Number.isFinite(s.value(q)))){ctx.beginPath();ctx.arc(x(i),y(v),2.5,0,Math.PI*2);ctx.fill()}}
 }
}
function mbDrawTrends(){
 const minCoverage=Number($("mbCoverage").value),threshold=Number($("mbThreshold").value);
 mbLineChart("mbMAChart",mbHistory,MB.PERIODS.map((p,i)=>({color:mbColors[i],value:r=>Number.isFinite(r.maz[i].coverage)&&r.maz[i].coverage>=minCoverage?r.maz[i].percent:null})),{min:0,max:100,suffix:"%",thresholds:[100-threshold,threshold]});
 mbLineChart("mbADChart",mbHistory,[{color:"#087c61",value:r=>r.adLine,segment:r=>r.adSegment}]);
 $("mbMANote").textContent="Dashed guides: "+(100-threshold)+"% / "+threshold+"%. Lines break wherever eligible coverage is below "+minCoverage+"%; observed denominators remain visible in the table.";
 const segments=new Set(mbHistory.map(r=>r.adSegment).filter(s=>s!==null));
 $("mbADNote").textContent="Coverage ≥"+minCoverage+"% · "+segments.size+" valid segment(s). Each segment starts from zero then adds that session's net advances; missing/low-coverage sessions break the line.";
}
function mbDrawRotation(){
 const box=mbCanvas("mbRotationChart");if(!box)return;const {ctx,w,h}=box,rows=mbVisibleRotation.filter(r=>Number.isFinite(r.rs)&&Number.isFinite(r.delta)),left=48,right=16,top=20,bottom=30,pw=w-left-right,ph=h-top-bottom;mbPlotPoints=[];
 if(!rows.length){ctx.textAlign="center";ctx.fillText("No complete comparable-period relative strength.",w/2,h/2);return}
 const xl=Math.max(1,...rows.map(r=>Math.abs(r.rs)))*1.08,yl=Math.max(1,...rows.map(r=>Math.abs(r.delta)))*1.08,x=v=>left+(v/xl+1)*pw/2,y=v=>top+(1-v/yl)*ph/2,x0=x(0),y0=y(0);
 ctx.fillStyle="#eaf6ef";ctx.fillRect(x0,top,w-right-x0,y0-top);ctx.fillStyle="#eaf1ff";ctx.fillRect(left,top,x0-left,y0-top);ctx.fillStyle="#fff5e6";ctx.fillRect(x0,y0,w-right-x0,h-bottom-y0);ctx.fillStyle="#fbeeee";ctx.fillRect(left,y0,x0-left,h-bottom-y0);
 ctx.strokeStyle="#9da9b5";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(left,y0);ctx.lineTo(w-right,y0);ctx.moveTo(x0,top);ctx.lineTo(x0,h-bottom);ctx.stroke();
 ctx.fillStyle="#607084";ctx.textAlign="center";ctx.fillText("Relative strength (pp) →",w/2,h-5);ctx.textAlign="left";ctx.fillText("RS change (pp)",left,12);
 ctx.textAlign="right";ctx.fillText(yl.toFixed(1),left-4,top+8);ctx.fillText((-yl).toFixed(1),left-4,h-bottom);ctx.textAlign="center";ctx.fillText((-xl).toFixed(1),left,h-bottom+13);ctx.fillText(xl.toFixed(1),w-right,h-bottom+13);
 for(const r of rows){const xx=x(r.rs),yy=y(r.delta);ctx.beginPath();ctx.arc(xx,yy,4,0,Math.PI*2);ctx.fillStyle=mbRegimeColors[r.quadrant]||"#607084";ctx.fill();ctx.strokeStyle="#fff";ctx.lineWidth=1;ctx.stroke();mbPlotPoints.push({x:xx,y:yy,row:r})}
}
function mbContextRender(){
 const body=$("mbContextRows");body.replaceChildren();mbContext=[];
 if(!mbFeed||!mbWindowResult||mbWindowResult.error){historyEmpty(body,7,mbFeedBusy?"Loading published signal archive…":mbFeedError||"Select Load signal comparison to retrieve actual published entry signals.");$("mbContextNote").textContent=mbFeedError||"Recorded signals in the selected cohort; uses the previous session's descriptive regime.";$("mbContextCSV").disabled=true;return}
 const archive=mbFeed.signalAnalytics,archived=archive?.schema===1&&Array.isArray(archive.events),events=archived?archive.events:SIG.archive({...mbFeed,signalAnalytics:undefined},[],mbFeed.generatedAt,mbFeed.config).events,n=Number($("mbSignalHorizon").value);
 mbContext=MB.signalContext(engine,events,mbCohort,mbJoined,mbWindowResult.end,mbWindowResult.start,n,$("mbBenchmark").value);
 for(const x of mbContext){const tr=node("tr"),label=node("td");label.append(node("strong","",x.strategy),node("span","mb-sub",x.type));tr.append(node("td","",x.regime),label,node("td","num",x.complete+" / "+x.total),node("td","num",x.pending),node("td","num",x.unavailable),node("td","num "+sign(x.avg),percent(x.avg)),node("td","num",mbRate(x.win)));body.append(tr)}
 if(!mbContext.length)historyEmpty(body,7,"No recorded entry signals match this cohort and date window.");
 $("mbContextNote").textContent=(archived?"Persistent signal archive":"Recent-feed preview")+" · "+mbContext.reduce((n,x)=>n+x.total,0)+" matching events · "+n+"-session horizon · outcomes observed only through "+dateLabel(mbWindowResult.end)+" · overlapping events are not independent trades."+ (mbFeedError?" "+mbFeedError:"");
 $("mbContextCSV").disabled=!mbContext.length;
}
async function mbLoadContext(){
 if(mbFeedBusy)return;mbFeedBusy=true;mbFeedError="";$("mbContextLoad").disabled=true;mbContextRender();
 try{const res=await fetch("./data/alert_feed.json",{cache:"no-store"});if(!res.ok)throw Error("Unavailable");const feed=await res.json();if(feed.schema!==1||!Array.isArray(feed.events))throw Error("Invalid");mbFeed=feed}
 catch(e){mbFeedError="Signal archive unavailable; try again after successful website publication."}
 finally{mbFeedBusy=false;$("mbContextLoad").disabled=false;if(activeView==="dashboard")mbContextRender()}
}
function mbRender(){
 const universe=$("mbUniverse").value,group=engine.indexMap.get(universe),bench=$("mbBenchmark").value==="Nifty 500"?engine.benchmark500:engine.benchmark50,opts={threshold:Number($("mbThreshold").value),minCoverage:Number($("mbCoverage").value)},w=engine.historyWindow($("mbWindow").value,$("mbEnd").value);
 mbWindowResult=w;const messages=[];mbHistPage=0;mbStockPage=0;
 if(w.error){mbCurrent=null;mbHistory=[];mbStocks=[];mbCohort=[];mbJoined=[];mbRotation=null;messages.push(w.error)}
 else{
  $("mbEnd").value=w.end;
  if(!mbPlan)mbPlan=MB.sessionPlan(engine);
  const cacheKey=universe+"|"+w.end;
  if(!mbCache||mbCache.key!==cacheKey){
   const assets=group?engine.members(group):universe==="all"?engine.uniqueMembers(engine.official):[];
   mbCache={key:cacheKey,assets,agg:MB.aggregate(engine,assets,mbPlan,w.end)};
  }
  mbCohort=mbCache.assets;
  const bk=bench?.key||"none";if(!mbBenchmarkCache.has(bk))mbBenchmarkCache.set(bk,MB.benchmarkTrack(engine,bench,mbPlan));
  mbJoined=MB.join(mbCache.agg,mbBenchmarkCache.get(bk),opts);mbCurrent=mbJoined.find(r=>r.date===w.end)||null;mbStocks=mbCache.agg.detail;
  const windowDates=new Set(w.dates);mbHistory=MB.adLine(mbJoined.filter(r=>windowDates.has(r.date)),opts.minCoverage);
  const scope=$("mbRotationScope").value,groups=engine.official.filter(g=>(scope==="all"||g.category===scope)&&g.key!==bench?.key);
  mbRotation=MB.rotation(engine,groups,bench,$("mbRotationPeriod").value,w.end);
  if(w.short)messages.push("The requested history window extends before the available NSE archive.");
  if(!mbCurrent?.corp)messages.push("Verified corporate-action filing coverage is missing on the selected date.");
  if(mbCurrent?.regime.kind==="unavailable")messages.push("Regime classification is withheld; check 50/200 DMA eligibility, corporate-action continuity and benchmark history.");
  if(group?.status==="stale"||group?.status==="monthly")messages.push("The selected current membership list is "+group.status+"; historical breadth is not point-in-time.");
 }
 $("mbSource").textContent=(group?.label||"All monitored unique stocks")+" · "+mbCohort.length+" current constituents · as of "+(mbCurrent?dateLabel(mbCurrent.date):"—")+" · latest NSE close "+(engine.latest?dateLabel(engine.latest):"—")+". Historical metrics use current membership.";
 $("mbWarning").hidden=!messages.length;$("mbWarning").textContent=messages.join(" ");
 mbCardValues(mbCurrent,mbCohort.length,opts.minCoverage);mbRSIRender(mbCurrent);mbHistoryRender();mbStockRender();mbRotationRender();mbDrawTrends();mbContextRender();mbOverview(dashboardData?.range);mbSave();
}
function mbExportHistory(){
 const head=["Universe","Benchmark","Date","Current constituents","Verified action-checked closes","Advances","Declines","Flat","AD eligible","AD coverage %","AD ratio","Net advances","AD line","AD segment",...MB.PERIODS.flatMap(p=>["Above "+p+" DMA","Eligible "+p+" DMA","Above "+p+" DMA %","Coverage "+p+" DMA %"]),"RSI eligible",...MB.RSI_BINS,"Benchmark close","Benchmark 50 DMA","Benchmark 200 DMA","Regime","Bullish threshold %","Min coverage %","Classification note"];
 momentumDownload([head,...mbHistory.map(r=>[$("mbUniverse").options[$("mbUniverse").selectedIndex]?.text,$("mbBenchmark").value,r.date,r.total,r.priced,r.adEligible?r.advance:null,r.adEligible?r.decline:null,r.adEligible?r.flat:null,r.adEligible,r.adCoverage,r.adRatio,r.net,r.adLine,r.adSegment,...r.maz.flatMap(m=>[m.above,m.eligible,m.percent,m.coverage]),r.rsiEligible,...r.rsi,r.benchmark?.close,r.benchmark?.ma[1],r.benchmark?.ma[2],r.regime.name,$("mbThreshold").value,$("mbCoverage").value,r.regime.note])],"Stock-Story-Market-Breadth.csv");
}
function mbExportRotation(){const r=mbRotation;if(!r)return;momentumDownload([["Index","Category","Benchmark","Period","Current start","Current end","Previous start","Previous end","Current return %","Previous return %","Current RS pp","Previous RS pp","RS change pp","Quadrant"],...mbVisibleRotation.map(x=>[x.label,x.category,$("mbBenchmark").value,$("mbRotationPeriod").value,r.current?.base,r.current?.end,r.prior?.base,r.prior?.end,x.change,x.previous,x.rs,x.priorRS,x.delta,x.quadrant])],"Stock-Story-Sector-Rotation.csv")}
function mbExportStocks(){momentumDownload([["Date","Stock","Company","Stock ID","Close","Daily return %","Above 20 DMA","Above 50 DMA","Above 200 DMA","Daily RSI"],...mbVisibleStocks.map(r=>[mbCurrent?.date,r.symbol,r.company,r.key,r.close,r.change,...r.above.map(v=>v===null?"":v?"Yes":"No"),r.rsi])],"Stock-Story-Breadth-Stocks.csv")}
function mbExportContext(){momentumDownload([["Current cohort","Benchmark","As of","History start","Horizon","Prior session regime","Strategy","Signal type","Total","Completed","Pending","Needs review","Mean return %","Positive return rate %"],...mbContext.map(x=>[$("mbUniverse").options[$("mbUniverse").selectedIndex]?.text,$("mbBenchmark").value,mbWindowResult?.end,mbWindowResult?.start,$("mbSignalHorizon").value,x.regime,x.strategy,x.type,x.total,x.complete,x.pending,x.unavailable,x.avg,x.win])],"Stock-Story-Signal-Regime.csv")}
function mbInit(){
 mbRestore();
 for(const id of ["mbTrendsPanel","mbRotationPanel"])$(id).addEventListener("toggle",()=>{if(activeView==="dashboard"&&$(id).open){mbDrawTrends();mbDrawRotation()}});
 $("mbUseDashboard").onclick=()=>{const end=dashboardData?.range?.end;if(end){$("mbEnd").value=end;mbRender()}};
 for(const id of ["mbUniverse","mbBenchmark","mbWindow","mbThreshold","mbCoverage","mbRotationPeriod","mbRotationScope","mbEnd"])$(id).addEventListener("change",mbRender);
 for(const id of ["mbQuadrant","mbRotationSort"])$(id).addEventListener("change",()=>{mbRotationRender();mbSave()});
 for(const id of ["mbStockFilter","mbStockSort","mbStockSearch"])$(id).addEventListener(id==="mbStockSearch"?"input":"change",()=>{mbStockPage=0;mbStockRender();mbSave()});
 $("mbSignalHorizon").addEventListener("change",()=>{mbContextRender();mbSave()});
 $("mbLatest").onclick=()=>{$("mbEnd").value=engine.latest||"";mbRender()};$("mbContextLoad").onclick=mbLoadContext;
 $("mbHistPrev").onclick=()=>{mbHistPage--;mbHistoryRender()};$("mbHistNext").onclick=()=>{mbHistPage++;mbHistoryRender()};
 $("mbStockPrev").onclick=()=>{mbStockPage--;mbStockRender()};$("mbStockNext").onclick=()=>{mbStockPage++;mbStockRender()};
 $("mbExport").onclick=mbExportHistory;$("mbRotationCSV").onclick=mbExportRotation;$("mbStockCSV").onclick=mbExportStocks;$("mbContextCSV").onclick=mbExportContext;
 $("mbRotationChart").addEventListener("pointermove",e=>{const rect=$("mbRotationChart").getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;let best=null,d=100;for(const p of mbPlotPoints){const dist=(p.x-x)**2+(p.y-y)**2;if(dist<d){d=dist;best=p.row}}$("mbRotationHover").textContent=best?best.label+" · "+best.quadrant+" · RS "+percent(best.rs," pp")+" · change "+percent(best.delta," pp"):"Hover over a point to identify its index."});
 $("mbRotationChart").addEventListener("pointerleave",()=>{$("mbRotationHover").textContent="Hover over a point to identify its index."});
 window.addEventListener("resize",()=>{if(activeView==="dashboard"){mbDrawTrends();mbDrawRotation()}});
}

// Signal Analytics: persistent server-published event archive, read-only browser analysis.
const SIG=window.StockStorySignals,sigKey="stockstory.signal-analytics.settings.v1",sigPageSize=25;
const sigSelects=["sigStrategy","sigUniverse","sigType","sigFrame","sigHorizon","sigBenchmark","sigStatus","sigSort"],sigInputs=["sigFrom","sigTo","sigSearch"];
let sigThresholds={target:10,stop:5},sigPage=0,sigCohort=[],sigJournal=[],sigMonths=[],sigMemo=null,sigInputError="";
const sigPct=v=>finiteSig(v)?v.toFixed(2)+"%":"—",finiteSig=Number.isFinite;
function sigSave(){try{localStorage.setItem(sigKey,JSON.stringify({...Object.fromEntries([...sigSelects,...sigInputs].map(id=>[id,$(id).value])),...sigThresholds}))}catch(e){}}
function sigRestore(){
 const p=readPrefs(sigKey)||{};for(const id of sigSelects)restoreChoice(id,p[id]);for(const id of sigInputs)readSearch(id,p);
 for(const [k,id,def,max] of [["target","sigTarget",10,10000],["stop","sigStop",5,99.9]]){const v=p[k];sigThresholds[k]=finiteSig(v)&&v>=.1&&v<=max?v:def;$(id).value=String(sigThresholds[k])}
}
function sigApply(){
 const raw=[$("sigTarget").value,$("sigStop").value],values=raw.map(Number),[target,stop]=values;
 if(raw.some(v=>!v.trim())||!finiteSig(target)||target<.1||target>10000||!finiteSig(stop)||stop<.1||stop>99.9){sigInputError="Enter target 0.1–10,000% and adverse move 0.1–99.9%. Previous thresholds retained.";sigRender();return}
 sigInputError="";sigThresholds={target,stop};sigMemo=null;sigPage=0;sigRender();sigSave();
}
function sigStatusLabel(s){return ({complete:"Completed",pending:"Pending",unavailable:"Needs review"})[s]||"Unavailable"}
function sigStatusNode(s){return node("span","health-status health-"+(s==="complete"?"current":s==="pending"?"awaiting":"unavailable"),sigStatusLabel(s))}
function sigSummaryCells(m){
 const cells=[node("td","num",m.complete+" / "+m.total),node("td","num "+sign(m.avg),percent(m.avg)),node("td","num",sigPct(m.win)),node("td","num "+sign(m.avgMfe),percent(m.avgMfe)),node("td","num "+sign(m.avgMae),percent(m.avgMae)),node("td","num",sigPct(m.targetFirst)),node("td","num",sigPct(m.stopFirst))];return cells;
}
function sigBucket(rows,keyFn){const groups=new Map();for(const r of rows){const k=keyFn(r),a=groups.get(k)||[];a.push(r);groups.set(k,a)}return [...groups].sort((a,b)=>a[0].localeCompare(b[0]))}
function sigGroups(rows,n){
 const h=$("sigHorizonRows"),g=$("sigGroupRows"),m=$("sigMonthRows");h.replaceChildren();g.replaceChildren();m.replaceChildren();sigMonths=[];
 for(const days of SIG.HORIZONS){const x=SIG.summarize(rows,days),tr=node("tr");tr.append(node("td","",days+" sessions"),node("td","num",x.complete+" / "+x.total),node("td","num",x.pending),node("td","num",x.unavailable),node("td","num "+sign(x.avg),percent(x.avg)),node("td","num",sigPct(x.win)),node("td","num",sigPct(x.target)),node("td","num",sigPct(x.stop)));h.append(tr)}
 const groups=sigBucket(rows,r=>JSON.stringify([r.strategy,r.type,r.event.portfolio||r.event.frame,r.event.universe]));
 for(const [,list] of groups){const r=list[0],x=SIG.summarize(list,n),tr=node("tr"),a=node("td");a.append(node("strong","",r.strategy),node("span","sig-meta",r.type));tr.append(a,node("td","",(r.event.portfolio||r.event.frame)+" · "+(r.event.portfolio?"recorded portfolio":r.event.universe||"Unknown")),...sigSummaryCells(x));g.append(tr)}
 if(!groups.length)historyEmpty(g,9,"No recorded entry signals match these filters.");
 for(const [month,list] of sigBucket(rows,r=>r.date.slice(0,7)).reverse()){const x=SIG.summarize(list,n);sigMonths.push({month,...x});const tr=node("tr");tr.append(node("td","",month),node("td","num",x.total),node("td","num",x.complete),node("td","num",x.pending),node("td","num",x.unavailable),node("td","num "+sign(x.avg),percent(x.avg)),node("td","num",sigPct(x.win)),node("td","num",sigPct(x.target)),node("td","num",sigPct(x.stop)));m.append(tr)}
 if(!sigMonths.length)historyEmpty(m,9,"Monthly cohorts will appear as entry signals are recorded.");
}
function sigJournalRender(){
 const n=Number($("sigHorizon").value),status=$("sigStatus").value,sort=$("sigSort").value;
 sigJournal=sigCohort.filter(r=>status==="all"||r.marks[n].status===status).sort((a,b)=>{
  if(sort==="symbol")return a.event.symbol.localeCompare(b.event.symbol)||b.event.time.localeCompare(a.event.time);
  if(sort==="high"||sort==="low"){const x=a.marks[n].ret,y=b.marks[n].ret;if(finiteSig(x)!==finiteSig(y))return finiteSig(x)?-1:1;if(finiteSig(x)&&x!==y)return sort==="high"?y-x:x-y}
  return b.event.time.localeCompare(a.event.time)||a.event.id.localeCompare(b.event.id);
 });
 const body=$("sigJournalRows");body.replaceChildren();const lastPage=Math.max(0,Math.ceil(sigJournal.length/sigPageSize)-1);sigPage=Math.min(Math.max(sigPage,0),lastPage);
 for(const r of sigJournal.slice(sigPage*sigPageSize,(sigPage+1)*sigPageSize)){
  const e=r.event,x=r.marks[n],tr=node("tr"),label=node("td"),state=node("td"),latest=node("td","num "+sign(r.latest?.ret)),hits=node("td"),context=node("td");
  label.append(node("strong","",r.type),node("span","sig-meta",pbTime(e.observedAt||e.time)));
  if(e.portfolio)label.append(node("span","sig-meta",e.portfolio));
  state.append(sigStatusNode(x.status),node("span","sig-meta",x.date?dateLabel(x.date):x.reason));
  if(x.date&&x.reason)state.append(node("span","sig-meta",x.reason));
  latest.append(node("strong","",percent(r.latest?.ret)));
  if(r.latest)latest.append(node("span","sig-meta",(r.latest.stale?"Last valid · ":"")+r.latest.sessions+"S · "+dateLabel(r.latest.date)));
  if(x.status==="complete")hits.append(node("span","",x.targetHit?"Target "+dateLabel(x.targetHit):"Target —"),node("span","sig-meta",x.stopHit?"Adverse "+dateLabel(x.stopHit):"Adverse —"),node("span","sig-meta",x.firstHit?"First: "+x.firstHit:"Neither reached"));
  else hits.append(node("span","muted","—"));
  const details=[e.ranks?.join(", "),finiteSig(e.volumeRatio)?e.volumeRatio.toFixed(2)+"× volume":"",e.details].filter(Boolean).join(" · ");
  context.append(node("span","",details||e.universe||"—"),node("span","sig-meta",e.origin==="retained feed"?"Seeded from retained published feed":"Recorded from published feed"));
  tr.append(momStockCell(e),label,node("td","",e.frame),node("td","num",finiteSig(e.price)?"₹"+money.format(e.price):"—"),...SIG.HORIZONS.map(k=>node("td","num "+sign(r.marks[k].ret),percent(r.marks[k].ret))),state,latest,node("td","num "+sign(x.mfe),percent(x.mfe)),node("td","num "+sign(x.mae),percent(x.mae)),hits,node("td","num "+sign(x.excess),percent(x.excess," pp")),context);body.append(tr);
 }
 if(!sigJournal.length)historyEmpty(body,16,"No matching signal outcomes. Pending signals appear when their evaluation dates mature.");
 $("sigPrev").disabled=sigPage===0;$("sigNext").disabled=sigPage>=lastPage;$("sigPageInfo").textContent=sigJournal.length?(sigPage*sigPageSize+1)+"–"+Math.min(sigJournal.length,(sigPage+1)*sigPageSize)+" of "+sigJournal.length:"0 signals";
 $("sigJournalNote").textContent=sigJournal.length+" matching journal entries · "+n+"-session outcome shown · all five horizon returns visible.";
 $("sigExport").disabled=!sigJournal.length;
}
function sigRender(){
 const n=Number($("sigHorizon").value)||5,from=$("sigFrom").value,to=$("sigTo").value,q=$("sigSearch").value.trim().toLowerCase(),benchmark=$("sigBenchmark").value;
 const invalidDates=(from&&!E.dateOK(from))||(to&&!E.dateOK(to))||(from&&to&&from>to);
 const archive=alertFeed?.signalAnalytics,usable=archive?.schema===1&&Array.isArray(archive.events),warnings=[sigInputError,alertError].filter(Boolean);
 let records=[];
 if(usable)records=archive.events.filter(SIG.eligible);
 else if(alertFeed){
  records=SIG.archive({...alertFeed,signalAnalytics:undefined},[],alertFeed.generatedAt,alertFeed.config).events;
  warnings.push("Persistent archive not published yet. Showing only recent-feed preview; refresh after the next successful publication.");
 }
 if(archive&&!usable)warnings.push("The published signal archive is not readable.");
 if(invalidDates)warnings.push("Choose valid signal dates with From on or before To.");
 if(alertFeed?.marketAsOf&&engine.latest&&alertFeed.marketAsOf>engine.latest)warnings.push("Signal feed is newer than this page's price snapshot. Refresh the whole page to load the latest published closes.");
 if(!alertFeed&&!alertError)$("sigSource").textContent="Loading recorded signals…";
 else if(!alertFeed)$("sigSource").textContent="Signal archive unavailable · NSE price snapshot "+(engine.latest||"unavailable");
 else{
  const first=records.at(-1)?.time;
  $("sigSource").textContent=(usable?"Persistent archive":"Retained feed preview")+" · "+records.length+" entry observation(s) · earliest "+(first?dateLabel(first.slice(0,10)):"—")+" · feed updated "+pbTime(archive?.updatedAt||alertFeed.generatedAt)+" · NSE closes through "+(engine.latest?dateLabel(engine.latest):"—")+".";
 }
 $("sigWarning").hidden=!warnings.length;$("sigWarning").textContent=warnings.join("  ");
 const cohort=invalidDates?[]:records.filter(e=>($("sigStrategy").value==="all"||String(e.strategy)===$("sigStrategy").value)&&($("sigUniverse").value==="all"||(e.universe||"Unknown")===$("sigUniverse").value)&&($("sigType").value==="all"||SIG.type(e)===$("sigType").value)&&($("sigFrame").value==="all"||e.frame===$("sigFrame").value)&&(!from||e.time.slice(0,10)>=from)&&(!to||e.time.slice(0,10)<=to)&&(!q||(e.symbol+" "+e.company).toLowerCase().includes(q)));
 const cacheKey=JSON.stringify([sigThresholds,benchmark]);
 // Reuse expensive coverage/return calculations across local filters and sort changes.
 if(!sigMemo||sigMemo.feed!==alertFeed||sigMemo.key!==cacheKey){sigMemo={feed:alertFeed,key:cacheKey,rows:SIG.evaluate(engine,records,{...sigThresholds,benchmark})}}
 const included=new Set(cohort.map(e=>e.id));sigCohort=sigMemo.rows.filter(r=>included.has(r.event.id));
 const x=SIG.summarize(sigCohort,n),sample=x.complete+" completed at "+n+"S";
 dashCard("sigCount","Recorded observations",String(x.total),"Entry events, not unique stocks");
 dashCard("sigCompleted","Completed at "+n+"S",String(x.complete),x.pending+" pending · "+x.unavailable+" need review");
 dashCard("sigAvg","Mean forward return",percent(x.avg),sample,sign(x.avg));
 dashCard("sigWin","Positive return rate",sigPct(x.win),sample);
 dashCard("sigTargetRate","Target +"+sigThresholds.target+"% hit",sigPct(x.target),sample+" · close-based");
 dashCard("sigStopRate","Adverse −"+sigThresholds.stop+"% hit",sigPct(x.stop),sample+" · close-based");
 dashCard("sigMfe","Mean favorable move",percent(x.avgMfe),sample+" · EOD MFE",sign(x.avgMfe));
 dashCard("sigMae","Mean adverse move",percent(x.avgMae),sample+" · EOD MAE",sign(x.avgMae));
 $("sigGroupNote").textContent=n+"-session outcomes · same-stock or overlapping timeframe / portfolio signals are separate observations, not independent trades.";
 sigGroups(sigCohort,n);sigJournalRender();$("sigMonthlyCsv").disabled=!sigMonths.length;
}
function sigExport(){
 const n=Number($("sigHorizon").value),benchmark=$("sigBenchmark").value;
 const heads=["Signal ID","Strategy","Signal type","Symbol","Company","Original stock ID","Signal time","First recorded in feed","Origin","Timeframe","Recorded universe","Portfolio","Reference price","Breakout volume ratio","Breakout ranks",...SIG.HORIZONS.flatMap(h=>[h+"S status",h+"S date",h+"S return %",h+"S unavailable reason"]),"Selected horizon","MFE %","MAE %","Target threshold %","Adverse threshold %","Target hit date","Adverse hit date","First close-based hit","Benchmark","Benchmark close return %","Close-to-close excess pp","Latest valid session","Latest valid date","Latest valid move %","Latest stale"];
 momentumDownload([heads,...sigJournal.map(r=>{const e=r.event,x=r.marks[n];return [e.id,r.strategy,r.type,e.symbol,e.company,e.stockKey,e.time,e.firstSeenAt,e.origin,e.frame,e.universe,e.portfolio,e.price,e.volumeRatio,e.ranks?.join("; "),...SIG.HORIZONS.flatMap(h=>{const m=r.marks[h];return [m.status,m.date,m.ret,m.reason]}),n,x.mfe,x.mae,sigThresholds.target,sigThresholds.stop,x.targetHit,x.stopHit,x.firstHit,benchmark,x.benchmark,x.excess,r.latest?.sessions,r.latest?.date,r.latest?.ret,r.latest?.stale?"yes":"no"]})],"Stock-Story-Signal-Analytics.csv");
}
function sigMonthlyExport(){const n=Number($("sigHorizon").value);momentumDownload([["Signal month","Horizon sessions","Target %","Adverse threshold %","Total","Completed","Pending","Needs review","Mean return %","Positive return rate %","Target hit %","Adverse hit %","Mean MFE %","Mean MAE %","Target first %","Adverse first %"],...sigMonths.map(x=>[x.month,n,sigThresholds.target,sigThresholds.stop,x.total,x.complete,x.pending,x.unavailable,x.avg,x.win,x.target,x.stop,x.avgMfe,x.avgMae,x.targetFirst,x.stopFirst])],"Stock-Story-Signal-Monthly.csv")}
function renderSignals(){sigRender();if(!alertFeed&&!alertBusy)alertLoad()}
function sigInit(){
 sigRestore();
 for(const id of [...sigSelects,...sigInputs])$(id).addEventListener(id==="sigSearch"?"input":"change",()=>{sigPage=0;sigRender();sigSave()});
 $("sigApply").onclick=sigApply;$("sigResetDates").onclick=()=>{$("sigFrom").value="";$("sigTo").value="";sigPage=0;sigRender();sigSave()};
 $("sigRefresh").onclick=alertLoad;$("sigExport").onclick=sigExport;$("sigMonthlyCsv").onclick=sigMonthlyExport;
 $("sigPrev").onclick=()=>{sigPage--;sigJournalRender()};$("sigNext").onclick=()=>{sigPage++;sigJournalRender()};
}

// Portfolio Lab — independent, read-only comparison of existing simulated strategies.
const LAB=window.StockStoryPortfolio,labKey="stockstory.portfolio-lab.settings.v1";
const labSelects=["labMode","labUniverse","labBenchmark","labFrame","labRankPeriod","labDetail","labTradeStatus","labSort"];
let labSettings={capital:100000,slots:5,fee:.15},labModels=[],labCurrent=null,labVisible=[],labMonthPrior="all",labPrefsReady=false,labModelKey="",labComputed=null,labError="";
const labFrameLabel=f=>f[0].toUpperCase()+f.slice(1);
const labDate=t=>t?String(t).includes("T")?pbTime(t):dateLabel(t):"—";
const labStatusLabel=s=>({ready:"Ready",complete:"Complete",partial:"Partial",blocked:"Blocked",pending:"Pending",unavailable:"Unavailable",not_loaded:"Not loaded"}[s]||s||"Unavailable");
function labStatusCell(s){const td=node("td");td.append(node("span","health-status health-"+(s==="ready"||s==="complete"?"current":s==="partial"?"partial":s==="blocked"||s==="unavailable"?"unavailable":"awaiting"),labStatusLabel(s)));return td}
function labSave(){
 if(!labPrefsReady)return;
 try{localStorage.setItem(labKey,JSON.stringify({...Object.fromEntries(labSelects.map(id=>[id,$(id).value])),labMonth:$("labMonth").value||labMonthPrior,labSearch:$("labSearch").value,...labSettings}))}catch(e){}
}
function labRestore(){
 const p=readPrefs(labKey)||{};
 for(const id of labSelects)restoreChoice(id,p[id]);readSearch("labSearch",p);labMonthPrior=p.labMonth||"all";
 for(const [key,id,def,min,max] of [["capital","labCapital",Math.max(1000,Math.min(1e8,pbCapital)),1000,1e8],["slots","labSlots",Math.min(20,pbSlots),1,20],["fee","labFee",pbFee,0,10]]){
   const v=p[key];labSettings[key]=Number.isFinite(v)&&v>=min&&v<=max&&(key!=="slots"||Number.isInteger(v))?v:def;$(id).value=String(labSettings[key]);
 }
 labPrefsReady=true;
}
function labApply(){
 const raw=["labCapital","labSlots","labFee"].map(id=>$(id).value.trim()),[capital,slots,fee]=raw.map(Number);
 if(raw.some(v=>!v)||!Number.isFinite(capital)||capital<1000||capital>1e8||!Number.isInteger(slots)||slots<1||slots>20||!Number.isFinite(fee)||fee<0||fee>10){$("labStatus").textContent="Enter capital ₹1,000–₹10 crore, 1–20 whole positions and 0–10% estimated cost. Previous applied settings retained.";return}
 labSettings={capital,slots,fee};labModelKey="";renderLab();labSave();
}
function labEmpty(meta,status,note){return {...meta,status,note,ledger:[],curve:[],months:[],metrics:LAB.risk([],[],meta.initial,false)}}
function labModelsForSelection(){
 const universe=$("labUniverse").value,forward=$("labMode").value==="forward",frame=$("labFrame").value,rankPeriod=$("labRankPeriod").value,latest=engine.latest;
 const start=forward?"2027-01-01":"2026-01-01",end=forward?latest:"2026-12-31",through=[latest,end].filter(Boolean).sort()[0],mode=forward?"paper":"backtest",assets=engine.members(engine.official.find(g=>g.label===universe)||{kind:"official",stocks:[]}),keys=new Set(assets.map(a=>a.key));
 const base={universe,start,end,initial:labSettings.capital,fee:labSettings.fee};
 const models=["basic","filtered"].map(variant=>{
   const p=(momentumReport.sections?.[mode]||[]).find(r=>r.universe===universe&&r.variant===variant);
   return p?LAB.momentum(momentumReport,p):labEmpty({id:"momentum-"+variant,name:"Monthly Momentum · "+(variant==="filtered"?"200 DMA filter":"Basic"),strategy:"S2",universe,start:forward?start:"2025-01-01",end,initial:momentumReport.capital||1000000,settings:"Published portfolio · fixed capital"},"unavailable","Published momentum report unavailable.");
 });
 const prs=pullbackReport,pset=pbConfigLabel(),pmeta={...base,id:"pullback",strategy:"S3",name:"RSI Hourly Pullback",settings:pset+" · "+labSettings.slots+" slots · "+labSettings.fee+"% cost/side"};
 const ph=prs.hourly_as_of?.slice(0,10),pbThrough=ph&&through?[ph,through].sort()[0]:null;
 if(!through||through<start)models.push(labEmpty(pmeta,"pending","Awaiting the first verified session of the selected period."));
 else if(!prs.scenario_version||!ph||!Array.isArray(prs.rows))models.push(labEmpty(pmeta,"unavailable","Hourly scenario report not available."));
 else if(!prs.rows.some(r=>keys.has(r.key)&&r.scenario))models.push(labEmpty(pmeta,"unavailable","No validated scenario rows for this selected universe."));
 else if(!pbThrough||pbThrough<start)models.push(labEmpty(pmeta,"pending","Hourly history has not reached the selected period."));
 else{
   const rows=StockStoryPullback.reportRows(prs.rows.filter(r=>keys.has(r.key)),forward?"forward":"historical",engine);
   const backfill=prs.backfill_2026,complete=prs.state==="ready"&&(!forward?!!backfill&&!backfill.remaining_chunks:true)&&(!forward&&!["percentage","trailing"].includes(pbConfig.mode)||forward||backfill?.extended_for_percentage_exits)&&pbThrough===through;
   const note="Hourly report "+(prs.state||"unavailable")+" through "+ph+(backfill&&!forward?" · "+(backfill.remaining_chunks??"unknown")+" historical ranges pending":"")+". Uses selected index membership and saved RSI exit rules. EOD marks can differ from the Strategy tab's latest hourly marks.";
   try{const p=StockStoryPullback.portfolio(rows,pbConfig,{capital:labSettings.capital,slots:labSettings.slots,fee:labSettings.fee});models.push(p?LAB.replay(p,{...pmeta,asOf:pbThrough,status:complete?"ready":"partial",note},engine,"pullback"):labEmpty(pmeta,"unavailable","The available scenario report cannot evaluate these exit rules."))}
   catch(e){models.push(labEmpty(pmeta,"unavailable","Replay could not be validated. Review Strategy 3 data coverage."))}
 }
 const bmeta={...base,id:"breakout",strategy:"S4",name:"Swing High Breakout · "+labFrameLabel(frame),settings:rankPeriod+" Top 20 · "+$("boWidth").value+"-candle pivot · "+$("boMode").value+" swing mode · "+$("boBuffer").value+"% buffer · "+$("boVolume").value+"× volume threshold · "+$("boStop").value+"% stop · "+$("boTarget").value+"% target · failed BO exit "+$("boFailExit").value+" · "+labSettings.slots+" slots · "+labSettings.fee+"% cost/side"};
 if(!through||through<start)models.push(labEmpty(bmeta,"pending","Awaiting the first verified session of the selected period."));
 else if(!boReport||!boLoadedFrames.has(frame)||boLoading)models.push(labEmpty(bmeta,boError?"unavailable":"not_loaded",boError||"Load this timeframe's report to calculate the replay. Only selected timeframe shards are fetched."));
 else {
   const rep=boReport,asOf=rep.asOf,frameLast=rep.freshness?.[frame]?.latest?.slice(0,10),bt=[through,asOf,...(["hourly","daily"].includes(frame)?[frameLast]:[])].filter(Boolean).sort()[0];
   if(!asOf||!bt||bt<start)models.push(labEmpty(bmeta,"pending","The breakout report has not reached this period."));
   else if(!assets.some(a=>rep.rows?.[a.key]?.frames?.[frame]?.mark))models.push(labEmpty(bmeta,"unavailable","No verified breakout candle history for this universe/timeframe."));
   else{
     const o={universe,period:rankPeriod,frame,mode:$("boMode").value,width:Number($("boWidth").value)||3,buffer:Number($("boBuffer").value)||0,volume:Number($("boVolume").value)||0,from:start,to:bt,capital:labSettings.capital,slots:labSettings.slots,fee:labSettings.fee,stop:Number($("boStop").value),target:Number($("boTarget").value),failExit:$("boFailExit").value==="on"};
     const c=rep.coverage||{},complete=rep.state==="ready"&&bt===through&&(!c.errors)&&c.daily_checked===c.planned_daily&&(frame!=="hourly"||c.pending_hourly_ranges===0);
     const note="Candle report "+rep.state+" · "+(c.daily_checked??"—")+"/"+(c.planned_daily??"—")+" planned daily histories checked"+(frame==="hourly"?" · "+(c.pending_hourly_ranges??"—")+" hourly ranges pending":"")+". Uses rank at signal, current constituents and saved swing rules; incomplete eligible history may undercount trades.";
     try{const signals=BO.signalRows(rep,engine,assets,o),p=BO.simulate(signals,engine,o,frame);models.push(LAB.replay(p,{...bmeta,asOf:bt,status:complete?"ready":"partial",note},engine,"breakout"))}
     catch(e){models.push(labEmpty(bmeta,"unavailable","Breakout replay could not be validated. Review Strategy 4 coverage."))}
   }
 }
 return models;
}
function labModelSignature(){return JSON.stringify([$("labMode").value,$("labUniverse").value,$("labFrame").value,$("labRankPeriod").value,labSettings,pbConfig,["boWidth","boBuffer","boMode","boVolume","boStop","boTarget","boFailExit"].map(id=>$(id).value),boReport?.generatedAt,[...boLoadedFrames],boError,boLoading])}
function labComparison(){
 const body=$("labComparisonRows");body.replaceChildren();
 for(const p of labModels){
   const tr=node("tr"),title=node("td"),button=dashButton(p.name,()=>{$("labDetail").value=p.id;labRenderDetail();labSave()},"lab-select"),b=LAB.benchmark(p,engine,$("labBenchmark").value);
   title.append(button,node("span","lab-sub",p.settings||p.strategy));
   if($("labDetail").value===p.id)tr.className="lab-active";
   const duration=node("td");duration.append(node("div","",p.start+" → "+(p.end&&p.end>=p.start?p.end:"Pending")),node("span","lab-sub","Valued through "+(p.asOf||"—")));
   const status=labStatusCell(p.status);if(p.note)status.append(node("span","lab-sub",p.note));
   const available=p.curve.length>0;
   tr.append(title,duration,status,momCell(rsMoney(p.initial),"num"),momCell(rsMoney(p.equity),"num"),momCell(percent(p.ret),"num "+sign(p.ret)),momCell(percent(b.excess," pp"),"num "+sign(b.excess)),momCell(percent(p.metrics.drawdown),"num neg"),momCell(available?p.metrics.closed:"—","num"),momCell(percent(p.metrics.win),"num"),momCell(available?p.ledger.filter(t=>t.status!=="Closed").length:"—","num"));body.append(tr);
 }
 $("labCompareNote").textContent="Monthly Momentum uses its published 2025–2026 backtest or separate frozen 2027+ paper portfolios at ₹10 lakh. Adjustable replay settings apply to RSI Pullback and Swing Breakout only. A blocked, pending or incomplete report is not a zero-return portfolio. Benchmark excess uses each portfolio's own interval; no pooled return or strategy ranking.";
}
function labDraw(){
 const p=labCurrent,canvas=$("labChart");if(!p||!canvas)return;
 const rect=canvas.getBoundingClientRect(),w=Math.max(280,rect.width||600),h=Math.max(180,rect.height||270),dpr=window.devicePixelRatio||1;
 canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);const ctx=canvas.getContext("2d");if(!ctx)return;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
 const rows=LAB.benchmark(p,engine,$("labBenchmark").value).rows,valid=rows.flatMap(r=>[r.return,r.benchmarkReturn]).filter(Number.isFinite);
 ctx.font="12px system-ui, sans-serif";ctx.fillStyle="#607084";
 if(!valid.length){ctx.textAlign="center";ctx.fillText("No verified equity curve for this portfolio.",w/2,h/2);$("labChartNote").textContent=p.note||"Awaiting verified report data.";return}
 const lo=Math.min(0,...valid),hi=Math.max(0,...valid),pad=Math.max(1,(hi-lo)*.1),min=lo-pad,max=hi+pad,left=54,right=12,top=14,bottom=29,pw=w-left-right,ph=h-top-bottom;
 const x=i=>left+(rows.length===1?pw/2:i/(rows.length-1)*pw),y=v=>top+(max-v)/(max-min)*ph;
 ctx.strokeStyle="#e3e8ee";ctx.lineWidth=1;ctx.textAlign="right";for(let i=0;i<=4;i++){const v=min+(max-min)*i/4,yy=y(v);ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(w-right,yy);ctx.stroke();ctx.fillText(v.toFixed(0)+"%",left-5,yy+4)}
 ctx.textAlign="center";const ticks=Math.min(rows.length,w<500?3:5);for(let i=0;i<ticks;i++){const j=ticks===1?0:Math.round(i*(rows.length-1)/(ticks-1));ctx.fillText(dateLabel(rows[j].date),Math.max(left,Math.min(w-30,x(j))),h-8)}
 for(const [key,color,dashed] of [["return","#087c61",false],["benchmarkReturn","#66768d",true]]){ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=2;ctx.setLineDash(dashed?[5,4]:[]);ctx.beginPath();let prior=false;for(const [i,r] of rows.entries()){const v=r[key];if(!Number.isFinite(v)){prior=false;continue}if(prior)ctx.lineTo(x(i),y(v));else ctx.moveTo(x(i),y(v));prior=true}ctx.stroke();ctx.setLineDash([])}
 $("labChartNote").textContent=rows[0].date+" → "+rows.at(-1).date+" · Cumulative return relative to starting capital; missing EOD marks break the line. "+p.metrics.missing+" missing valuation day(s). Benchmarks use official index closes.";
}
function labRenderJournal(){
 const p=labCurrent,month=$("labMonth").value||"all",status=$("labTradeStatus").value,q=$("labSearch").value.trim().toLowerCase(),sort=$("labSort").value,date=t=>String(t.exit||t.entry||"");
 labVisible=(p?.ledger||[]).filter(t=>(month==="all"||date(t).startsWith(month))&&(status==="all"||t.status===status)&&(!q||[t.symbol,t.company,t.key].some(s=>String(s||"").toLowerCase().includes(q))));
 labVisible.sort((a,b)=>sort==="recent"?date(b).localeCompare(date(a))||a.symbol.localeCompare(b.symbol):Number.isFinite(a.pnl)&&Number.isFinite(b.pnl)?(sort==="profit"?b.pnl-a.pnl:a.pnl-b.pnl):Number.isFinite(a.pnl)?-1:Number.isFinite(b.pnl)?1:date(b).localeCompare(date(a)));
 const body=$("labTradeRows");body.replaceChildren();
 for(const t of labVisible.slice(0,250)){const tr=node("tr");tr.append(momStockCell(t),momCell(labDate(t.entry)),momCell(t.qty,"num"),momCell(numMoney(t.entryPrice),"num"),momCell(labDate(t.exit||t.markDate)),momCell(numMoney(t.exit?t.exitPrice:t.mark),"num"),momCell(rsMoney(t.pnl),"num "+sign(t.pnl)),momCell(percent(t.ret),"num "+sign(t.ret)),momCell(rsMoney(t.fees),"num"),momCell(t.status+(t.reason?" · "+t.reason:"")));body.append(tr)}
 if(!labVisible.length)historyEmpty(body,10,"No verified positions match these filters.");
 $("labTradeCount").textContent=labVisible.length+" / "+(p?.ledger.length||0)+" positions · first 250 visible; CSV includes every matching record.";
 $("labTradesCsv").disabled=!labVisible.length;labMonthPrior=month;labSave();
}
function labRenderDetail(){
 labCurrent=labModels.find(p=>p.id===$("labDetail").value)||labModels[0];const p=labCurrent;if(!p)return;labComparison();const m=p.metrics,b=LAB.benchmark(p,engine,$("labBenchmark").value),holds=p.ledger.filter(t=>t.status!=="Closed"),market=holds.every(t=>Number.isFinite(t.value))?holds.reduce((a,t)=>a+t.value,0):null;
 $("labDetailNote").textContent=p.name+" · "+p.universe+" · "+labStatusLabel(p.status)+" · "+(p.asOf?"Valued "+p.asOf:"Not yet valued")+" · "+(p.note||p.settings||"");
 dashCard("labEquity","Portfolio equity",rsMoney(p.equity),"Initial "+rsMoney(p.initial),sign(p.ret));
 dashCard("labReturn","Net total return",percent(p.ret),$("labBenchmark").value+" "+percent(b.value)+" · excess "+percent(b.excess," pp"),sign(p.ret));
 dashCard("labCash","Cash",rsMoney(p.cash),"Invested value "+rsMoney(p.curve.length?market:null));
 dashCard("labRealized","Realized net P&L",rsMoney(p.realized),"All executed costs "+rsMoney(p.fees),sign(p.realized));
 dashCard("labUnrealized","Unrealized P&L",rsMoney(p.unrealized),holds.length+" open / review positions",sign(p.unrealized));
 dashCard("labDrawdown","Max EOD drawdown",percent(m.drawdown),m.missing?m.missing+" missing marks · not estimated":m.drawdown===null?"Unverified / incomplete history":"Peak-to-trough on daily equity","neg");
 dashCard("labProfitFactor","Net profit factor",Number.isFinite(m.profitFactor)?m.profitFactor.toFixed(2):m.noLosses?"No losses":"—","Closed net gains ÷ absolute losses");
 dashCard("labWin","Net win rate",percent(m.win),m.closed+" closed · "+m.wins+" wins · "+m.losses+" losses");
 const risks=$("labRiskDetail");risks.replaceChildren();for(const [label,value] of [["Average net P&L / trade",rsMoney(m.avg)],["Average holding days",Number.isFinite(m.avgDays)?m.avgDays.toFixed(1):"—"],["Best closed trade P&L",rsMoney(m.best)],["Worst closed trade P&L",rsMoney(m.worst)],["Capital invested",Number.isFinite(market)&&p.equity>0?percent(market/p.equity*100):"—"],["Skipped / no verified fill",p.skipped===undefined?"—":p.skipped+" / "+p.noFill]]){const cell=node("div");cell.append(node("span","lab-card-caption",label),node("strong","",value));risks.append(cell)}
 const monthly=$("labMonthlyRows");monthly.replaceChildren();for(const r of p.months){const tr=node("tr"),delta=Number.isFinite(r.opening)&&Number.isFinite(r.closing)?r.closing-r.opening:null;tr.append(momCell(r.month),labStatusCell(r.status),momCell(rsMoney(r.opening),"num"),momCell(rsMoney(r.closing),"num"),momCell(rsMoney(delta),"num "+sign(delta)),momCell(percent(r.ret),"num "+sign(r.ret)),momCell(rsMoney(r.realized),"num "+sign(r.realized)),momCell(rsMoney(r.fees),"num"),momCell(r.buys,"num"),momCell(r.sells,"num"));if(r.note)tr.title=r.note;monthly.append(tr)}
 if(!p.months.length)historyEmpty(monthly,10,"No verified monthly results yet.");
 $("labMonthlyCsv").disabled=!p.months.length;
 const held=$("labHoldingRows");held.replaceChildren();for(const t of holds.sort((a,b)=>(b.value??-1)-(a.value??-1))){const weight=Number.isFinite(t.value)&&p.equity>0?t.value/p.equity*100:null,tr=node("tr");tr.append(momStockCell(t),momCell(labDate(t.entry)),momCell(t.qty,"num"),momCell(numMoney(t.entryPrice),"num"),momCell(numMoney(t.mark),"num"),momCell(rsMoney(t.value),"num"),momCell(percent(weight),"num"),momCell(rsMoney(t.pnl),"num "+sign(t.pnl)),momCell(t.status+(t.reason?" · "+t.reason:"")));held.append(tr)}
 if(!holds.length)historyEmpty(held,9,p.curve.length?"No open positions in this portfolio.":"No verified holdings data.");
 $("labHoldingsNote").textContent=holds.length+" positions · "+holds.filter(t=>t.status==="Review").length+" needing review · weights use verified portfolio equity.";
 const monthOptions=[...new Set(p.ledger.map(t=>String(t.exit||t.entry||"").slice(0,7)).filter(Boolean))].sort().reverse();
 addOptions($("labMonth"),[["all","All months"],...monthOptions.map(m=>[m,m])],labMonthPrior);
 labDraw();labRenderJournal();labSave();
}
function renderLab(){
 const key=labModelSignature();if(labModelKey!==key||!labComputed){labModels=labModelsForSelection();labModelKey=key;labComputed=true}
 $("labStatus").textContent=(boLoading?"Loading breakout report… ":boError?boError+" ":"")+"Replay capital, slots and costs are independent of existing Strategy settings. RSI / swing rules follow your saved settings. No real orders.";
 $("labLoad").disabled=boLoading;$("labLoad").textContent=boLoadedFrames.has($("labFrame").value)?"Reload breakout replay":"Load breakout replay";
 labRenderDetail();labSave();
}
function labExportReport(){
 const bName=$("labBenchmark").value;
 momentumDownload([["Strategy","Portfolio","Universe","Status","Start","End","Valued through","Initial capital","Equity","Return %","Benchmark","Benchmark return %","Excess pp","Drawdown %","Missing EOD marks","Cash","Realized net P&L","Unrealized P&L","Fees","Closed","Win rate %","Net profit factor","Settings","Data notes"],...labModels.map(p=>{const b=LAB.benchmark(p,engine,bName);return [p.strategy,p.name,p.universe,p.status,p.start,p.end,p.asOf,p.initial,p.equity,p.ret,bName,b.value,b.excess,p.metrics.drawdown,p.metrics.missing,p.cash,p.realized,p.unrealized,p.fees,p.curve.length?p.metrics.closed:null,p.metrics.win,p.metrics.profitFactor,p.settings,p.note]})],"Stock-Story-Portfolio-Lab-"+$("labMode").value+".csv");
}
function labExportMonthly(){const p=labCurrent;if(!p)return;momentumDownload([["Portfolio","Universe","Month","Status","Opening equity","Closing equity","Return %","Realized net P&L","Fees","Buys","Sells","Notes"],...p.months.map(m=>[p.name,p.universe,m.month,m.status,m.opening,m.closing,m.ret,m.realized,m.fees,m.buys,m.sells,m.note])],"Stock-Story-Portfolio-Monthly.csv")}
function labExportTrades(){const p=labCurrent;if(!p)return;momentumDownload([["Portfolio","Universe","Symbol","Company","ISIN","Entry","Entry price","Qty","Exit","Exit price","Mark date","Mark price","P&L","Return %","Fees","Status","Reason","Settings"],...labVisible.map(t=>[p.name,p.universe,t.symbol,t.company,t.key,t.entry,t.entryPrice,t.qty,t.exit,t.exitPrice,t.markDate,t.mark,t.pnl,t.ret,t.fees,t.status,t.reason,p.settings])],"Stock-Story-Portfolio-Trades.csv")}
function labInit(){
 labRestore();
 for(const id of ["labMode","labUniverse","labFrame","labRankPeriod"])$(id).addEventListener("change",()=>{labMonthPrior="all";renderLab();labSave()});
 $("labBenchmark").addEventListener("change",()=>{labRenderDetail();labSave()});$("labDetail").addEventListener("change",()=>{labRenderDetail();labSave()});
 for(const id of ["labMonth","labTradeStatus","labSort","labSearch"])$(id).addEventListener(id==="labSearch"?"input":"change",labRenderJournal);
 $("labApply").onclick=labApply;$("labLoad").onclick=()=>boLoad(boLoadedFrames.has($("labFrame").value),[$("labFrame").value],"lab");
 $("labExport").onclick=labExportReport;$("labMonthlyCsv").onclick=labExportMonthly;$("labTradesCsv").onclick=labExportTrades;
 window.addEventListener("resize",()=>{if(activeView==="portfolio")labDraw()});
}

// Stock Analysis — independent ranking and report filters.
const SA=window.StockStoryAnalysis,saPrefsKey="stockstory.analysis.settings.v1",saData=JSON.parse($("stock-analysis-data").textContent);
let saRows=[],saSelectedBy={},saStop=5;
const saNum=v=>Number.isFinite(v)?v.toFixed(2):"—";
function saSave(){try{localStorage.setItem(saPrefsKey,JSON.stringify({universe:$("saUniverse").value,period:$("saPeriod").value,selected:saSelectedBy,stop:saStop}))}catch(e){}}
function saRestore(){const p=readPrefs(saPrefsKey)||{};restoreChoice("saUniverse",p.universe);restoreChoice("saPeriod",p.period);saSelectedBy=p.selected&&typeof p.selected==="object"?p.selected:{};if(Number.isFinite(p.stop)&&p.stop>=.1&&p.stop<=99)saStop=p.stop;$("saStop").value=String(saStop)}
function saRow(body,values){const tr=node("tr");for(const [v,cls] of values)tr.append(momCell(v,cls));body.append(tr)}
function saMetric(body,label,value,detail,width,kind){
 const row=node("div","sa-metric"),head=node("div","sa-metric-head");head.append(node("span","",label),node("span","",value+(detail?" · "+detail:"")));row.append(head);
 const track=node("div","sa-track"+(kind==="rsi"?" sa-rsi-track":""));if(Number.isFinite(width)){const fill=node("div",kind==="rsi"?"sa-marker":"sa-fill "+(kind||""));fill.style[kind==="rsi"?"left":"width"]=Math.max(0,Math.min(100,width))+"%";track.append(fill)}row.append(track);body.append(row)
}
function saRSI(v){return !Number.isFinite(v)?"Unavailable":v>=70?"Above 70":v>=60?"Bullish":v>=50?"Positive":v<=30?"Oversold":"Below 50"}
function saLevel(body,level,kind){const row=node("div","sa-level "+kind);row.append(node("strong","",rsMoney(level[1])),node("span","",level[0]));body.append(row)}
function renderStockAnalysis(){
 const universe=$("saUniverse").value,period=$("saPeriod").value,key=universe+"|"+period,ranked=SA.leaders(engine,universe,period);
 saRows=ranked.rows.map((asset,i)=>({...SA.report(engine,asset,saData.rows?.[asset.key]||{}),rank:i+1}));
 $("saCoverage").textContent=ranked.error||universe+" · "+dateLabel(ranked.range.base)+" → "+dateLabel(ranked.range.end)+" · "+ranked.priced+"/"+ranked.total+" members priced · "+saRows.length+" ranked · "+saRows.filter(r=>r.hrFresh&&Number.isFinite(r.hourly?.rsi)).length+" with current hourly RSI";
 addOptions($("saStock"),saRows.map(r=>[r.asset.key,r.rank+". "+r.asset.label+" — "+r.asset.company]),saSelectedBy[key]);const selectedKey=$("saStock").value;
 const body=$("saRankRows");body.replaceChildren();$("saExport").disabled=!saRows.length;$("saDetail").hidden=!saRows.length;
 if(!saRows.length){historyEmpty(body,9,ranked.error||"No ranked stocks available.");saSave();return}
 saSelectedBy[key]=selectedKey;
 for(const r of saRows){const tr=node("tr",r.asset.key===selectedKey?"sa-selected":"");const cell=node("td");cell.append(dashButton("View report",()=>{saSelectedBy[key]=r.asset.key;renderStockAnalysis();$("saReportHeading").scrollIntoView?.({block:"start"})}));tr.append(momStockCell({symbol:r.asset.label,company:r.asset.company}),momCell(r.rank,"num"),momCell(percent(r.asset.change),"num "+sign(r.asset.change)),momCell(saNum(r.rsi.monthly),"num"),momCell(saNum(r.rsi.weekly),"num"),momCell(saNum(r.rsi.daily),"num"),momCell(r.hrFresh?saNum(r.hourly?.rsi):"—","num"),momCell(r.status),cell);body.append(tr)}
 const r=saRows.find(x=>x.asset.key===selectedKey)||saRows[0];renderSAReport(r);saSave();
}
function renderSAReport(r){
 const a=r.asset,d=r.daily,h=r.hourly,actual=r.ohlc,highLabel=actual?"52-week high":"52-week closing high",lowLabel=actual?"52-week low":"52-week closing low",highPeriod=d.full52?"Full year coverage":"Partial history";
 $("saStockTitle").replaceChildren(chartinkLabel(a.label,"",a.label+" — "+a.company));
 $("saMeta").textContent="Rank "+r.rank+" · NSE close "+dateLabel(r.end)+" · Hourly candle "+pbTime(h?.asOf)+" IST · "+(actual?"Upstox OHLC aligned; RSI uses provider warm-up":"NSE closing prices only");
 $("saStatus").textContent=r.status;
 const warnings=[];if(!actual)warnings.push("Synchronized daily OHLC unavailable: high/low and swing levels use closing prices only; ADX and Supertrend are unavailable.");
 if(!r.hrFresh||!Number.isFinite(h?.rsi))warnings.push(h?"Hourly RSI is stale, incomplete for the NSE close, or has insufficient contiguous candle history. It is excluded from current strategy validation.":"Hourly candles unavailable. Hourly indicators and conditions remain unverified.");
 if(!d.full52)warnings.push("52-week coverage incomplete; displayed extremes cover available history only.");
 const extra=saData.rows?.[a.key];if(extra?.errors?.length)warnings.push("Data refresh: "+extra.errors.join("; ")+".");
 $("saWarning").hidden=!warnings.length;$("saWarning").textContent=warnings.join(" ");
 dashCard("saPrice","Latest close",rsMoney(r.close),percent(r.dayReturn)+" daily · "+r.trend,sign(r.dayReturn));dashCard("saHigh",highLabel,rsMoney(d.high),highPeriod+" · from "+dateLabel(d.highLowFrom));dashCard("saLow",lowLabel,rsMoney(d.low),highPeriod);dashCard("saCorrection","Correction from available high",percent(r.correct),actual?"Intraday high reference":"Closing high reference",sign(r.correct));
 let body=$("saRsiRows");body.replaceChildren();for(const [label,value] of [["Monthly RSI",r.rsi.monthly],["Weekly RSI",r.rsi.weekly],["Daily RSI",r.rsi.daily],["Hourly RSI",r.hrFresh?h?.rsi:null]])saMetric(body,label,saNum(value),saRSI(value),value,"rsi");
 $("saHourlyObs").textContent=r.hrFresh&&Number.isFinite(h?.rsi)?(h.dip?"Recent oversold candle: "+saNum(h.dip.value)+" ("+pbTime(h.dip.time)+" IST) → latest "+saNum(h.rsi)+" ("+pbTime(h.asOf)+" IST). "+(h.recovering?"RSI rising from recent oversold setup.":"Recovery condition not confirmed."):"No RSI below 30 observed in the previous 20 completed candles. Latest RSI "+saNum(h.rsi)+" · "+pbTime(h.asOf)+" IST."):"Latest synchronized hourly RSI observation unavailable.";
 body=$("saLevels");body.replaceChildren();for(const level of [...r.resist].reverse())saLevel(body,level,"res");saLevel(body,["Latest close",r.close],"current");for(const level of r.support)saLevel(body,level,"sup");
 $("saLevelNote").textContent=actual?"Daily OHLC: 20/60-session swings, moving averages and verified available high/low.":"Close-based reference levels; true intraday highs/lows unavailable.";
 body=$("saIndicators");body.replaceChildren();const priceStatus=v=>Number.isFinite(v)&&Number.isFinite(r.close)?r.close>v?"Above":"Below":"Unavailable",trendStatus=v=>Number.isFinite(v)?v>0?"Positive":v<0?"Negative":"Flat":"Unavailable";
 for(const [name,v,status,isPrice] of [["20 EMA",d.ema20,priceStatus(d.ema20),true],["50 EMA",d.ema50,priceStatus(d.ema50),true],["200 EMA",d.ema200,priceStatus(d.ema200),true],["200 DMA",d.sma200,priceStatus(d.sma200),true],["Supertrend (10,3)",d.supertrend?.value,d.supertrend?.bull===true?"Uptrend":d.supertrend?.bull===false?"Downtrend":"Unavailable",true],["ADX (14)",d.adx,Number.isFinite(d.adx)?d.adx>=25?"Strong trend":"Weak trend":"Unavailable",false],["+DI / -DI",null,Number.isFinite(d.plusDI)&&Number.isFinite(d.minusDI)?saNum(d.plusDI)+" / "+saNum(d.minusDI):"Unavailable",false],["Daily MACD line",d.macd?.line,trendStatus(d.macd?.hist),false],["Daily MACD histogram",d.macd?.hist,trendStatus(d.macd?.hist),false],["Hourly MACD line",r.hrFresh?h?.macd?.line:null,trendStatus(r.hrFresh?h?.macd?.hist:null),false],["Hourly MACD histogram",r.hrFresh?h?.macd?.hist:null,trendStatus(r.hrFresh?h?.macd?.hist:null),false]])saRow(body,[[name],[isPrice?rsMoney(v):saNum(v),"num"],[status]]);
 $("saIndicatorNote").textContent=(actual?"Daily OHLC as of "+dateLabel(d.asOf):"EMA, SMA and MACD calculated from NSE consecutive closes")+" · MACD (12,26,9)";
 body=$("saPerformance");body.replaceChildren();const scale=Math.max(1,...Object.values(r.ret).filter(Number.isFinite).map(Math.abs));for(const p of SA.periods){const v=r.ret[p];saMetric(body,p,percent(v),"",Number.isFinite(v)?100*Math.abs(v)/scale:null,sign(v))}
 body=$("saValidation");body.replaceChildren();for(const [label,v,ok] of r.validation)saRow(body,[[label],[label.includes("200 DMA")?rsMoney(v):saNum(v)+(Number.isFinite(v)&&label.includes("volume")?"×":""),"num"],[ok===true?"Pass":ok===false?"Not met":"Unverified",ok===true?"pos":ok===false?"neg":"sa-muted"]]);
 const passed=r.validation.filter(x=>x[2]===true).length,unknown=r.validation.filter(x=>x[2]===null).length;
 $("saAssessment").textContent=r.status+" · "+passed+" of "+r.validation.length+" checks met; "+unknown+" unverified. Monthly RSI, weekly RSI and hourly recovery are strict conditions; the checklist is a research screen, not an automatic order.";
 const pull=r.support[0]?.[1],breakout=r.resist[0]?.[1]??(d.high>r.close?d.high:null),risk=x=>Number.isFinite(x)?x*saStop/100:null,project=(x,k)=>Number.isFinite(x)?rsMoney(x+k*risk(x)):"—";
 body=$("saScenarios");body.replaceChildren();
 for(const [label,p,b] of [["Reference price",rsMoney(pull),rsMoney(breakout)],["Reference source",r.support[0]?.[0]||"Unavailable",r.resist[0]?.[0]||"Available high / unavailable"],["Confirmation","Support holds; bullish reversal","Completed daily close above level"],["Stop loss",saStop+"% · "+project(pull,-1),saStop+"% · "+project(breakout,-1)],["Target 1 (1R)",project(pull,1),project(breakout,1)],["Target 2 (2R)",project(pull,2),project(breakout,2)],["Target 3 (3R)",project(pull,3),project(breakout,3)]])saRow(body,[[label],[p],[b]]);
 body=$("saRatings");body.replaceChildren();for(const [label,s] of r.ratings)saMetric(body,label,Number.isFinite(s.value)?s.value.toFixed(1)+"/10":"Unavailable",s.known+"/"+s.total+" inputs known",Number.isFinite(s.value)?s.value*10:null,s.value>=7.5?"pos":s.value!==null?"neutral":"");
 $("saOverall").textContent=Number.isFinite(r.overall)?r.overall.toFixed(1)+"/10":"Not rated";$("saScoreNote").textContent="Equal-weighted categories, each based on the proportion of its predefined tests passed. A score is shown only when all inputs in that category are known; no missing inputs are counted as failures or fabricated. Overall requires all five scores.";
}
function exportSA(){if(!saRows.length)return;const cols=["Rank","Symbol","Company","Date","Return %","Monthly RSI","Weekly RSI","Daily RSI","Hourly RSI","Hourly candle IST","52w high / available high","52w low / available low","Intraday OHLC","52w full coverage","Correction %","EMA20","EMA50","EMA200","SMA200","ADX","Supertrend","Daily MACD","Hourly MACD","Status","Score /10",...saRows[0].validation.map(x=>x[0])];
 momentumDownload([cols,...saRows.map(r=>[r.rank,r.asset.label,r.asset.company,r.end,r.asset.change,r.rsi.monthly,r.rsi.weekly,r.rsi.daily,r.hrFresh?r.hourly?.rsi:null,r.hourly?.asOf,r.daily.high,r.daily.low,r.ohlc,r.daily.full52,r.correct,r.daily.ema20,r.daily.ema50,r.daily.ema200,r.daily.sma200,r.daily.adx,r.daily.supertrend?.value,r.daily.macd?.line,r.hrFresh?r.hourly?.macd?.line:null,r.status,r.overall,...r.validation.map(x=>x[2]===true?"Pass":x[2]===false?"Not met":"Unverified")])],"Stock-Story-Analysis-"+$("saUniverse").value.replace(" ","-")+"-"+$("saPeriod").value+".csv")
}

// Installable Stock Story web app. Reuse the notifications worker so permissions and
// notification-click behavior remain unchanged; no stale market snapshots are cached.
function pwaInit(){
 const install=$("installApp"),refresh=$("refreshApp"),help=$("installHelp");
 if(typeof navigator==="undefined"||!["https:","http:"].includes(location.protocol)||!window.isSecureContext)return;
 let deferred=null,installed=false;
 const media=typeof window.matchMedia==="function"?window.matchMedia("(display-mode: standalone)"):null;
 const standalone=()=>installed||!!media?.matches||navigator.standalone===true;
 function sync(){install.hidden=standalone();refresh.hidden=!standalone();if(standalone())help.hidden=true}
 function showHelp(){
  const agent=navigator.userAgent||"",apple=/iPhone|iPad|iPod/i.test(agent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
  $("installHelpText").textContent=apple?"In Safari, tap Share → Add to Home Screen. If shown, turn on Open as Web App, then tap Add.":/Android/i.test(agent)?"In Chrome, tap the three-dot menu → Install app or Add to Home screen, then confirm.":"In Chrome or Edge, use the install icon in the address bar or the browser menu's Install app option. If the install option is not available, reload this page once.";
  help.hidden=false;help.scrollIntoView?.({block:"nearest",behavior:"smooth"});
 }
 window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferred=e;sync()});
 window.addEventListener("appinstalled",()=>{deferred=null;installed=true;sync()});
 media?.addEventListener?.("change",sync);
 install.onclick=async()=>{
  if(deferred){const prompt=deferred;deferred=null;try{await prompt.prompt();const choice=await prompt.userChoice;if(choice?.outcome==="accepted"){installed=true;sync();return}}catch(e){}}
  showHelp();
 };
 $("installHelpClose").onclick=()=>{help.hidden=true;install.focus?.()};
 refresh.onclick=()=>location.reload();
 if(navigator.serviceWorker){navigator.serviceWorker.register("./alerts-sw.js",{updateViaCache:"none"}).then(reg=>{alertReg=reg}).catch(()=>{});}
 sync();
}

// Data Health reads published evidence independently of alert delivery and scanners.
const HEALTH=window.StockStoryHealth,healthPrefsKey="stockstory.health.settings.v1";
const healthEmbedded=window.StockStoryHealthReceipt?.schema===1?window.StockStoryHealthReceipt:null;
let healthRemote=healthEmbedded?{status:healthEmbedded}:{},healthStatusFallback=false,healthBusy=false,healthLoaded=false,healthErrors=[],healthModel=null,healthChecked=null,healthDesiredGapScope=null;
const healthFmt=x=>!x?"—":/^\d{4}-\d{2}-\d{2}$/.test(x)?dateLabel(x):Number.isFinite(Date.parse(x))?ist.format(new Date(x)):"—";
const healthSlot=x=>x?x.replace("T"," ")+" IST":"—";
const healthChip=state=>node("span","health-status health-"+String(state).toLowerCase().replace(/[^a-z]+/g,"-"),state||"Unknown");
const healthRepo="surajpjoshi/stockstory-test";
function healthRunCell(id){const td=node("td","health-timestamp","—");if(/^\d+$/.test(String(id||""))){const a=node("a","chartink-link","Run ↗");a.href="https://github.com/"+healthRepo+"/actions/runs/"+id;a.target="_blank";a.rel="noopener noreferrer";td.replaceChildren(a)}return td}
function healthSave(){try{localStorage.setItem(healthPrefsKey,JSON.stringify({healthState:$("healthState").value,healthGapScope:$("healthGapScope").value,healthGapSearch:$("healthGapSearch").value,caFilter:$("caFilter").value,caSearch:$("caSearch").value}))}catch(e){}}
function healthRenderGaps(){
 if(!healthModel)return;const scope=$("healthGapScope").value,q=$("healthGapSearch").value.trim().toLowerCase(),all=healthModel.gaps.filter(r=>(scope==="all"||r.source===scope)&&(!q||[r.name,r.symbol,r.reason,r.source].some(v=>String(v||"").toLowerCase().includes(q))));
 const body=$("healthGaps");body.replaceChildren();for(const r of all.slice(0,100)){const tr=node("tr"),stock=node("td");stock.append(r.symbol?chartinkLabel(r.symbol,"",r.name):node("span","",r.name));tr.append(momCell(r.source),stock,momCell(healthFmt(r.asOf),"health-timestamp"),momCell(r.reason,"health-detail"));body.append(tr)}
 if(!all.length)historyEmpty(body,4,"No matching gaps in the available reports.");$("healthGapCount").textContent=Math.min(100,all.length)+" displayed · "+all.length+" matching · "+healthModel.gaps.length+" total";$("healthGapCsv").disabled=!all.length;
}
function healthRenderSources(){if(!healthModel)return;const val=$("healthState").value,body=$("healthSources");body.replaceChildren();
 for(const r of healthModel.rows.filter(r=>val==="all"||val==="issues"&&["Partial","Awaiting","Auth required","Unavailable"].includes(r.state)||val===r.state)){const tr=node("tr"),label=node("td"),st=node("td");label.append(node("strong","",r.name),node("small","",r.provider));st.append(healthChip(r.state));tr.append(label,st,momCell(healthFmt(r.actual),"health-timestamp"),momCell(healthFmt(r.expected),"health-timestamp"),momCell(r.coverage),momCell(r.detail,"health-detail"));body.append(tr)}
 if(!body.children.length)historyEmpty(body,6,"No matching source states.");
}
let caFiltered=[];
function caRender(){
 const audit=engine.actions,feed=audit.feed||{},events=audit.rows,filter=$("caFilter").value,q=$("caSearch").value.trim().toLowerCase();
 const adjusted=events.filter(r=>r.status==="Adjusted").length,review=events.filter(r=>r.status==="Review").length;
 dashCard("caAdjusted","Verified capital adjustments",String(adjusted),"Same ISIN · share factors verified with raw closes",adjusted?"pos":"neutral");
 dashCard("caReview","Events needing review",String(review),"Unexplained gaps or ambiguous filings",review?"neg":"pos");
 dashCard("caFeed","NSE filings source",feed.state||"Not collected",feed.last_success?"Last success "+healthFmt(feed.last_success):"Awaiting first verified source refresh",feed.state==="ready"?"pos":"neutral");
 $("caStatus").textContent=(feed.last_attempt?"Last attempted "+healthFmt(feed.last_attempt)+". ":"Official filings have not yet been collected. ")+(feed.last_import?"CSV imported "+healthFmt(feed.last_import)+". ":"")+(feed.errors?.length?"Source error: "+feed.errors.join(", ")+". ":"")+"Unverified price gaps are detected from the existing NSE closing archive, even if the filings source is unavailable. Only matching historical securities are listed.";
 caFiltered=events.filter(r=>(filter==="all"||r.status===filter)&&(!q||[r.symbol,r.kind,r.reason,r.purpose,r.key].some(v=>String(v||"").toLowerCase().includes(q))));
 const body=$("caRows");body.replaceChildren();
 for(const r of caFiltered.slice(0,200)){
   const tr=node("tr"),stock=node("td"),state=node("td");stock.append(chartinkLabel(r.symbol,"",r.key||r.symbol));const chip=healthChip(r.status==="Adjusted"?"Current":r.status==="Review"?"Partial":r.status);chip.textContent=r.status;state.append(chip);
   tr.append(momCell(healthFmt(r.ex_date)),stock,momCell(r.kind),state,momCell(percent(r.observed),"num "+sign(r.observed)),momCell(Number.isFinite(r.factor)?String(Number(r.factor.toFixed(6)))+"×":"—"),momCell(r.reason+(r.purpose?" · "+r.purpose:"")+" · "+r.source,"health-detail"));body.append(tr)
 }
 if(!caFiltered.length)historyEmpty(body,7,"No matching corporate-action or gap observations.");
 $("caCount").textContent=Math.min(caFiltered.length,200)+" displayed · "+caFiltered.length+" matching · "+events.length+" total";$("caCsv").disabled=!caFiltered.length;
}
function healthRender(){
 const now=new Date(),expectedPeriods=Object.fromEntries(["weekly","monthly"].map(frame=>[frame,BO.expectedPeriodDate(frame,engine,now.toISOString())]));
 healthModel=HEALTH.summarize({snapshot,prices,pullback:pullbackReport,analysis:saData,momentum:momentumReport,breakout:healthRemote.breakout||null,corporateActions:engine.actions,status:healthRemote.status||null,feed:healthRemote.feed||null,delivery:healthRemote.delivery||null,expectedPeriods,now});const m=healthModel;
 dashCard("healthNse","Latest jointly verified NSE close",healthFmt(m.joint),"Index + equity archives · target "+healthFmt(m.targetDaily),m.joint&&m.joint>=m.targetDaily?"pos":"neutral");
 dashCard("healthHour","Nominal completed hourly target",m.hrTarget?healthFmt(m.hrTarget).replace(/:\d{2} (am|pm)$/i," $1"):"—","Hourly coverage assessed per monitored universe");
 dashCard("healthIssues","Sources needing attention",String(m.issues),m.rows.length+" source/report checks · not investment signals",m.issues?"neg":"pos");
 dashCard("healthLatestRun","Last recorded refresh",m.last?String(m.last.state||"Unknown").toUpperCase():"Unavailable",m.last?(m.last.mode||"unknown")+" · "+healthFmt(m.last.generated_at):"No public refresh receipt",m.last?.state==="ready"?"pos":m.last?"neg":"neutral");
 const messages=[healthBusy?"Refreshing public evidence…":healthChecked?"Status files checked "+healthFmt(healthChecked)+".":"Published status files have not been checked.","Embedded NSE snapshot generated "+healthFmt(m.priceGenerated)+"."];
 if(healthStatusFallback)messages.push("Live workflow receipt unavailable; showing the last receipt embedded at website build time. Reload app after deployment for a newer snapshot.");
 if(healthErrors.length)messages.push("Could not read: "+healthErrors.join(", ")+". Missing evidence is not treated as current.");
 const newerHour=(recent,embedded)=>recent&&(!embedded||Date.parse(recent)>Date.parse(embedded)),analysisLatest=Object.values(saData.rows||{}).map(r=>r.hourly?.asOf).filter(Boolean).sort().at(-1);
 if(m.last&&(m.last.nse_as_of&&(!m.joint||m.last.nse_as_of>m.joint)||newerHour(m.last.strategy_hourly_as_of,pullbackReport.hourly_as_of)||newerHour(m.last.analysis_hourly_as_of,analysisLatest)))messages.push("A newer workflow receipt exists: reload the app to load its embedded market and strategy reports.");
 $("healthFetchStatus").textContent=messages.join(" ");$("healthRefresh").disabled=healthBusy;
 healthRenderSources();caRender();
 $("healthNextHourly").textContent="Next nominal: "+healthFmt(m.schedule.nextHourly);$("healthHourlySlots").textContent=m.schedule.hourlySlots.join(" · ")+" IST";
 $("healthNextDaily").textContent="Next nominal: "+healthFmt(m.schedule.nextDaily);$("healthDailySlots").textContent=m.schedule.dailySlots.join(" · ")+" IST";
 const observed=(r)=>r?"Last recorded slot: "+healthSlot(r.slot)+" · "+r.state:"No scheduled slot receipt in the retained history.";
 $("healthHourlyObserved").textContent=observed(m.hourlySlot);$("healthDailyObserved").textContent=observed(m.dailySlot);
 $("healthScheduleNote").textContent=(m.eodReady?"Current-date EOD readiness recorded; remaining evening downloads may be skipped. ":"")+"Weekday schedule, subject to holidays, delayed dispatch and provider publication. Apps Script installation, primary/fallback setting and live trigger status are not remotely verified.";
 const stages=$("healthStages");stages.replaceChildren();for(const r of m.stages){const tr=node("tr"),st=node("td");st.append(healthChip(r.attempt?.outcome||"Unknown"));tr.append(momCell(r.label),st,momCell(healthFmt(r.attempt?.at)),momCell(healthFmt(r.success?.at)),healthRunCell(r.attempt?.run_id));stages.append(tr)}
 const slots=$("healthSlots");slots.replaceChildren();for(const r of m.slots){const tr=node("tr"),st=node("td");st.append(healthChip(r.state||"Unknown"));tr.append(momCell(healthSlot(r.slot)),momCell(r.mode),st,momCell(healthFmt(r.generated_at)),momCell((r.issues||[]).join("; ")||"—","health-detail"),healthRunCell(r.run_id));slots.append(tr)}if(!m.slots.length)historyEmpty(slots,6,"No recorded scheduled slots.");
 const notices=$("healthNotifications");notices.replaceChildren();for(const c of m.channels){const name=c.key==="telegram"?"Telegram":"Email",id=c.key==="telegram"?"healthTelegram":"healthEmail",state=c.enabled===false?"Disabled":c.configured===false?"Not configured":c.status||"Unknown";dashCard(id,name,state==="sent"?"Sent":state.replaceAll("_"," "),c.lastSuccess?"Last success "+healthFmt(c.lastSuccess):"No acknowledged success recorded",state==="sent"?"pos":state==="rejected"||state==="uncertain"?"neg":"neutral");const tr=node("tr");tr.append(momCell(name),momCell(healthFmt(c.lastAttempt)),momCell(healthFmt(c.lastSuccess)),momCell(c.sent??"—"),momCell(c.uncertain??"—"));notices.append(tr)}
 const alert=m.rows.find(r=>r.key==="alerts");dashCard("healthAlertFeed","Alert feed",alert?.state||"Unknown",alert?.actual?"Generated "+healthFmt(alert.actual):"No published feed",alert?.state==="Current"?"pos":"neutral");
 const desired=healthDesiredGapScope||$("healthGapScope").value||"all";addOptions($("healthGapScope"),[["all","All sources"],...[...new Set(m.gaps.map(r=>r.source))].sort().map(x=>[x,x])],desired);if(healthLoaded||$("healthGapScope").value===desired)healthDesiredGapScope=null;healthRenderGaps();
}
async function healthLoad(){
 if(healthBusy)return;healthBusy=true;healthRender();healthErrors=[];
 const feeds=[["status","update_status.json"],["breakout","breakout_report.json"],["feed","alert_feed.json"],["delivery","alert_delivery.json"]];
 await Promise.all(feeds.map(async ([key,name])=>{
 const paths=key==="status"?["./update_status.json","./data/"+name]:["./data/"+name];
 for(const path of paths){try{const r=await fetch(path,{cache:"no-store"});if(!r.ok)throw Error("Not published");const value=await r.json();if(!value||value.schema!==1)throw Error("Invalid report");healthRemote[key]=value;if(key==="status")healthStatusFallback=false;return}catch(e){}}
 if(key==="status"&&healthEmbedded){healthRemote.status=healthEmbedded;healthStatusFallback=true}else{delete healthRemote[key];healthErrors.push(name)}
 }));
 healthChecked=new Date().toISOString();healthLoaded=true;healthBusy=false;if(activeView==="health")healthRender();
}
function renderHealth(){healthRender();if(!healthBusy&&(!healthLoaded||Date.now()-Date.parse(healthChecked)>60000))healthLoad()}
async function healthCheckGitHub(){
 const button=$("healthGitHubCheck");button.disabled=true;$("healthGitHubStatus").textContent="Checking public GitHub workflow runs…";
 try{const res=await fetch("https://api.github.com/repos/"+healthRepo+"/actions/runs?branch=master&per_page=20",{cache:"no-store",headers:{Accept:"application/vnd.github+json"}});if(!res.ok)throw Error("HTTP "+res.status);const r=await res.json();if(!Array.isArray(r.workflow_runs))throw Error("Unexpected response");
 const body=$("healthGitHubRows");body.replaceChildren();const runs=r.workflow_runs;for(const run of runs){const tr=node("tr"),st=node("td");st.append(healthChip(run.status==="completed"?run.conclusion||"completed":run.status||"unknown"));tr.append(momCell(run.display_title||run.name||"GitHub workflow"),st,momCell(healthFmt(run.created_at)),momCell(healthFmt(run.updated_at)),healthRunCell(run.id));body.append(tr)}if(!runs.length)historyEmpty(body,5,"No workflow runs returned.");$("healthGitHubWrap").hidden=false;$("healthGitHubStatus").textContent="Public API checked "+healthFmt(new Date().toISOString())+" · "+runs.filter(r=>r.status!=="completed").length+" queued/running in latest "+runs.length+" runs. GitHub success is not a market-data guarantee.";
 }catch(e){$("healthGitHubWrap").hidden=true;$("healthGitHubStatus").textContent="Live GitHub status unavailable (network, access or public rate limit). Use the GitHub Actions link; published stage receipts remain visible."}finally{button.disabled=false}
}
function healthInit(){
 const p=readPrefs(healthPrefsKey)||{};healthDesiredGapScope=p.healthGapScope||null;restoreChoice("healthState",p.healthState);readSearch("healthGapSearch",p);restoreChoice("caFilter",p.caFilter);readSearch("caSearch",p);
 $("healthRefresh").onclick=healthLoad;$("healthReload").onclick=()=>{persistView();location.reload()};$("healthManualPrices").onclick=manualUpdate;$("healthGitHubCheck").onclick=healthCheckGitHub;
 $("healthState").addEventListener("change",()=>{healthRenderSources();healthSave()});$("healthGapScope").addEventListener("change",()=>{healthDesiredGapScope=null;healthRenderGaps();healthSave()});$("healthGapSearch").addEventListener("input",()=>{healthRenderGaps();healthSave()});
 if(typeof setInterval==="function")setInterval(()=>{if(activeView==="health"&&!healthBusy)healthLoad()},60000);
 $("caFilter").addEventListener("change",()=>{caRender();healthSave()});$("caSearch").addEventListener("input",()=>{caRender();healthSave()});
 $("caCsv").onclick=()=>momentumDownload([["Ex date","Symbol","ISIN","Type","Status","Raw return %","Prior raw close","Ex date raw close","Share factor","Source","Reason","Purpose"],...caFiltered.map(r=>[r.ex_date,r.symbol,r.key,r.kind,r.status,r.observed,r.prior,r.after,r.factor,r.source,r.reason,r.purpose])],"Stock-Story-Corporate-Actions.csv");
 $("healthSourceCsv").onclick=()=>{if(healthModel)momentumDownload([["Source","Provider","State","Data through","Expected","Coverage","Diagnostics"],...healthModel.rows.map(r=>[r.name,r.provider,r.state,r.actual,r.expected,r.coverage,r.detail])],"Stock-Story-Data-Health.csv")};
 $("healthGapCsv").onclick=()=>{if(healthModel)momentumDownload([["Source","Stock or index","Symbol","As of","Reason"],...healthModel.gaps.map(r=>[r.source,r.name,r.symbol,r.asOf,r.reason])],"Stock-Story-Coverage-Gaps.csv")};
}

/* __RESEARCH_UI__ */
/* __SUITE_UI__ */
function init(){
 healthInit();
 const latest=engine.latest;$("latestDate").textContent="Latest NSE close: "+(latest?dateLabel(latest):"not available");$("updatedAt").textContent="Price snapshot updated: "+(prices.generated_at&&Number.isFinite(Date.parse(prices.generated_at))?ist.format(new Date(prices.generated_at))+" IST":"—");
 for(const id of ["from","to","dashEnd","dashFrom","technicalEnd","histEnd","strategyEnd"]){$(id).min=engine.earliest||"";$(id).max=latest||""}
 $("strategyEnd").value=latest||"";
 $("dashEnd").value=latest||"";$("dashFrom").value=latest?E.shiftMonths(latest,-1):"";$("technicalEnd").value=latest||"";$("histEnd").value=latest||"";
 $("from").value=latest?engine.latestOnOrBefore(E.shiftMonths(latest,-1))||engine.earliest:"";$("to").value=latest||"";
 const prior=readView();
 for(const key of viewSelects)restoreChoice(key,prior[key]);for(const id of viewSearches)readSearch(id,prior);
 for(const id of ["dashEnd","technicalEnd"])restoreDate(id,prior[id],prior.latestSeen,true);
 restoreDate("dashFrom",prior.dashFrom,prior.latestSeen,false);
 if([...E.DASHBOARD_PERIODS,"1D"].includes(prior.dashPeriod)&&Array.isArray(prior.dashBackStack))dashBackStack=prior.dashBackStack.filter(validDate);
 if(validDate(prior.endAnchor))endAnchor=prior.endAnchor===prior.latestSeen&&!prior.backStack?.length?latest:prior.endAnchor;
 for(const id of ["from","to"])restoreDate(id,prior[id],prior.latestSeen);
 if(Array.isArray(prior.backStack))backStack=prior.backStack.filter(x=>x&&typeof x==="object"&&(validDate(x.endAnchor)||validDate(x.from)&&validDate(x.to)));
 applyGroupOptions(prior.group||"sectoral-indices/nifty-pharma");
 plotAll=prior.plotAll===true;
 if(Array.isArray(prior.hiddenLines))hiddenLines=new Set(prior.hiddenLines.filter(x=>typeof x==="string"));
 if(Array.isArray(prior.collapsed))for(const b of document.querySelectorAll(".collapse")){const el=$(b.dataset.target);el.hidden=prior.collapsed.includes(b.dataset.target);b.textContent=el.hidden?"Show":"Hide";b.setAttribute("aria-expanded",String(!el.hidden))}
 $("category").addEventListener("change",()=>{applyGroupOptions($("group").value);render()});$("group").addEventListener("change",render);$("period").addEventListener("change",()=>{resetWindow();render()});for(const id of ["from","to"])$(id).addEventListener("change",()=>{backStack=[];render()});for(const id of ["stockLimit","stockMode","strengthLimit","strengthMode"])$(id).addEventListener("change",render);
 $("prevPeriod").onclick=()=>{const w=prevWindow(rangeState);if(!w)return;backStack.push({endAnchor,from:$("from").value,to:$("to").value});applyWindow(w);render()};$("nextPeriod").onclick=()=>{const w=backStack.pop()||futureCustom();if(w){applyWindow(w);render()}};
 $("search").addEventListener("input",updateAndSave(renderTable));$("downloadCsv").onclick=exportCSV;
 restoreVolumePrefs();
 $("volumeScope").addEventListener("change",()=>{renderVolume();saveVolumePrefs()});
 for(const id of ["volumeFactor","volumeSort"])$(id).addEventListener("change",()=>{renderVolumeTable();saveVolumePrefs()});
 $("volumeSearch").addEventListener("input",()=>{renderVolumeTable();saveVolumePrefs();persistView()});$("volumeCsv").onclick=exportVolume;
 $("indicatorSearch").addEventListener("input",updateAndSave(renderIndicatorTable));for(const id of ["indicatorSort","indicatorDirection"])$(id).addEventListener("change",updateAndSave(renderIndicatorTable));$("indicatorCsv").onclick=exportIndicators;
 for(const b of document.querySelectorAll(".collapse"))b.onclick=()=>{const el=$(b.dataset.target);el.hidden=!el.hidden;b.textContent=el.hidden?"Show":"Hide";b.setAttribute("aria-expanded",String(!el.hidden));if(b.dataset.target==="chartBody"){if(el.hidden){$("chartSection").classList.remove("fullscreen");$("fullscreen").textContent="⛶ Full screen"}else queueDraw()}persistView()};
 $("showLines").onclick=()=>{hiddenLines.clear();renderLegend();hideTooltip();drawChart();persistView()};$("plotAll").onclick=()=>{plotAll=!plotAll;renderChart();persistView()};$("fullscreen").onclick=()=>{const chart=$("chartSection");$("chartBody").hidden=false;const toggle=chart.querySelector('[data-target="chartBody"]');toggle.textContent="Hide";toggle.setAttribute("aria-expanded","true");const expanded=chart.classList.toggle("fullscreen");$("fullscreen").textContent=expanded?"Exit full screen":"⛶ Full screen";queueDraw();persistView()};
 $("chartCanvas").addEventListener("pointermove",e=>{if(tooltipPinned||!layout||!lineData.length)return;const b=$("chartCanvas").getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;if(x<layout.left||x>layout.w-layout.right||y<layout.top||y>layout.h-layout.bottom){hideTooltip();drawChart();return}showTooltip(Math.round((x-layout.left)/layout.pw*(layout.n-1)),y)});$("chartCanvas").addEventListener("pointerleave",e=>{if(tooltipPinned||e.relatedTarget&&$("chartTooltip").contains?.(e.relatedTarget))return;hideTooltip();drawChart()});
 $("chartTooltip").addEventListener("pointerleave",e=>{if(tooltipPinned||e.relatedTarget===$("chartCanvas"))return;hideTooltip();drawChart()});
 $("chartCanvas").addEventListener("click",e=>{if(tooltipPinned){hideTooltip();drawChart();return}if(!layout||!lineData.length)return;const b=$("chartCanvas").getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;if(x<layout.left||x>layout.w-layout.right||y<layout.top||y>layout.h-layout.bottom)return;showTooltip(Math.round((x-layout.left)/layout.pw*(layout.n-1)),y);tooltipPinned=true});$("chartCanvas").addEventListener("keydown",e=>{if(!layout)return;if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();showTooltip((hoverIndex??0)+(e.key==="ArrowLeft"?-1:1))}if(e.key==="Escape"){hideTooltip();drawChart()}});
 document.addEventListener("keydown",e=>{if(e.key==="Escape"&&tooltipPinned){hideTooltip();drawChart()}if(e.key==="Escape"&&$("chartSection").classList.contains("fullscreen")){$("chartSection").classList.remove("fullscreen");$("fullscreen").textContent="⛶ Full screen";queueDraw()}});
 if(typeof ResizeObserver==="function")new ResizeObserver(queueDraw).observe($("chartShell"));else window.addEventListener("resize",queueDraw);
 $("updatePrices").onclick=manualUpdate;$("updateDismiss").onclick=()=>{$("updateStatus").hidden=true};if(localDashboard())status().then(s=>{if(s.phase!=="idle")showStatus(s)}).catch(()=>{});
 $("manageLink").onclick=e=>{if(location.protocol==="file:"&&!location.pathname.endsWith("/index.html")){e.preventDefault();updateBox("Extract the complete Stock Story project and launch start_dashboard.bat to manage your personal lists and NSE constituents. The standalone preview contains the analysis snapshot only.","info","http://127.0.0.1:8765/","Open local dashboard ↗")}};
 window.addEventListener("storage",e=>{if(e.key===storage.sector||e.key===storage.watch){applyGroupOptions($("group").value);render()}});
 window.addEventListener("pageshow",e=>{if(e.persisted){applyGroupOptions($("group").value);render()}});
 for(const v of ["dashboard","research","performance","technical","history","strategy","portfolio","signals","analysis","alerts","health","screener"])$(v+"Tab").onclick=e=>{e.preventDefault();setView(v,true)};
 window.addEventListener("hashchange",()=>{const v=viewForHash();if(v!==activeView)setView(v);if(location.hash==="#breadth")$("breadthPage").scrollIntoView?.({block:"start"})});
 $("dashRotationLink").onclick=e=>{e.preventDefault();location.hash="#breadth";$("breadthPage").scrollIntoView?.({block:"start"})};
 for(const id of ["dashScope","dashGroupLimit"])$(id).addEventListener("change",updateAndSave(renderDashboard));
 for(const id of ["dashPeriod","dashEnd","dashFrom"])$(id).addEventListener("change",()=>{dashBackStack=[];renderDashboard();persistView()});
 $("dashPrev").onclick=()=>dashboardDateStep(-1);$("dashNext").onclick=()=>dashboardDateStep(1);$("dashLatest").onclick=()=>{dashBackStack=[];$("dashEnd").value=engine.latest;renderDashboard();persistView()};
 $("technicalEnd").addEventListener("change",()=>{renderIndicators();persistView()});$("technicalLatest").onclick=()=>{$("technicalEnd").value=engine.latest;renderIndicators();persistView()};
 updateHistoryChoices(true);restoreHistoryPrefs();
 $("histMode").addEventListener("change",()=>{updateHistoryChoices(true);renderHistory(true)});
 for(const id of ["histScope","histGroup","histWindow","histPeriod","histTop","histEnd"])$(id).addEventListener("change",()=>renderHistory(true));
 $("histLatest").onclick=()=>{$("histEnd").value=engine.latest;renderHistory(true)};
 for(const id of ["histFilter","histSort","histPageSize"])$(id).addEventListener("change",()=>{historyPage=0;renderHistoryTables();saveHistoryPrefs()});
 $("histSearch").addEventListener("input",()=>{historyPage=0;renderHistoryTables();saveHistoryPrefs()});
 $("histThreshold").addEventListener("change",()=>{historyPage=0;renderHistoryCards();renderHistoryTables();renderHistoryDay();saveHistoryPrefs()});
 $("histSession").addEventListener("change",()=>{renderHistoryDay();saveHistoryPrefs()});
 $("histPrevPage").onclick=()=>{historyPage--;renderHistoryTables();saveHistoryPrefs()};$("histNextPage").onclick=()=>{historyPage++;renderHistoryTables();saveHistoryPrefs()};
 $("histCsv").onclick=exportHistory;
 restoreStrategyPrefs();restoreMomentumPrefs();pbPriorMonth=restorePullbackPrefs();boInit();labInit();sigInit();mbInit();rwInit();
 $("pullbackApply").onclick=applyPullbackSettings;$("pbPortfolioCsv").onclick=exportPBPortfolio;for(const id of ["pullbackExitMode","pullbackTrailActivation","pullbackTrailHourlyExit"])$(id).addEventListener("change",pbSyncControls);$("pbCompareCsv").onclick=exportPBComparison;$("pullbackAnalysisCsv").onclick=exportPullbackAnalysis;$("pullbackFee").addEventListener("change",()=>{const v=Number($("pullbackFee").value);if($("pullbackFee").value.trim()&&Number.isFinite(v)&&v>=0&&v<=10)pbFee=v;else $("pullbackFee").value=String(pbFee);renderPullback()});for(const id of pullbackSelects)$(id).addEventListener("change",renderPullback);$("pullbackSearch").addEventListener("input",renderPullback);
 $("pullbackCsv").onclick=exportPullback;$("pullbackReportCsv").onclick=exportPullbackMonthly;$("pullbackTradesCsv").onclick=exportPullbackTrades;
 for(const id of ["momentumMode","momentumUniverse","momentumVariant","momentumYear"])$(id).addEventListener("change",()=>{momentumPreview=false;renderMomentum()});
 $("momentumMonth").addEventListener("change",()=>{momentumPreview=false;renderMomentumDetails();saveMomentumPrefs()});
 $("momentumPreviewBtn").onclick=()=>{momentumPreview=!momentumPreview;renderMomentumDetails()};
 $("momentumMonthlyCsv").onclick=exportMomentumMonthly;$("momentumTradeCsv").onclick=exportMomentumTrades;
 window.addEventListener("resize",()=>{if(activeView==="strategy"&&$("strategyRule").value==="monthly-momentum")drawMomentum()});
 for(const id of ["strategyRule","strategyScope","strategyGroup","strategyEnd"])$(id).addEventListener("change",renderStrategy);
 for(const id of ["strategyCrossWindow","strategySort"])$(id).addEventListener("change",()=>{renderStrategyTable();saveStrategyPrefs()});
 $("strategySearch").addEventListener("input",()=>{renderStrategyTable();saveStrategyPrefs()});
 $("strategyLatest").onclick=()=>{$("strategyEnd").value=engine.latest;renderStrategy()};
 $("strategyCsv").onclick=exportStrategy;
 saRestore();for(const id of ["saUniverse","saPeriod"])$(id).addEventListener("change",renderStockAnalysis);$("saStock").addEventListener("change",()=>{saSelectedBy[$("saUniverse").value+"|"+$("saPeriod").value]=$("saStock").value;renderStockAnalysis()});$("saStop").addEventListener("change",()=>{const v=Number($("saStop").value);if(Number.isFinite(v)&&v>=.1&&v<=99)saStop=v;$("saStop").value=String(saStop);renderStockAnalysis()});$("saExport").onclick=exportSA;
 pwaInit();alertInit();stateReady=true;suiteInit();
 setView(viewForHash());
 if(location.hash==="#breadth")requestAnimationFrame(()=>$("breadthPage").scrollIntoView?.({block:"start"}));
}
init();
})();
