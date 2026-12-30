// Minimal DOM harness to smoke-test the self-contained dashboard's client script.
// Full visual/browser-layout testing requires an installed browser.
const fs=require('fs'), vm=require('vm'), assert=require('assert');
const html=fs.readFileSync('nse-monitor.html','utf8');
const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
class El {
  constructor(tag){this.tagName=tag;this.children=[];this.textContent='';this.value='';this.className='';this.listeners={};this.attributes={};this.style={setProperty(){}}}
  get options(){return this.children.filter(e=>e.tagName==='option')}
  append(...els){this.children.push(...els)}
  replaceChildren(...els){this.children=[...els]}
  setAttribute(k,v){this.attributes[k]=v}
  addEventListener(k,fn){this.listeners[k]=fn}
  click(){this.onclick?.();this.listeners.click?.()}
  fire(k,event){this.listeners[k]?.(event)}
  focus(){}
  scrollIntoView(){}
  remove(){}
}
function makeControls(){const ids={};for(const m of html.matchAll(/<([a-z][\w-]*)\b[^>]*?\bid="([^"]+)"[^>]*>/gi))ids[m[2]]=new El(m[1]);
for(const m of html.matchAll(/<select\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/select>/gi)){const el=ids[m[1]];for(const o of m[2].matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi)){const opt=new El("option");opt.value=o[1].match(/value="([^"]*)"/)?.[1]||o[2];opt.textContent=o[2];el.append(opt);if(!el.value||/\bselected\b/.test(o[1]))el.value=opt.value}}
ids['nse-data'].textContent=scripts[0];ids['price-data'].textContent=scripts[1];ids.statusFilter.value='all';ids.sort.value='name';return ids}
let ids=makeControls();
const document={getElementById: id=>ids[id]||null,createElement: tag=>new El(tag),createTextNode:t=>t,body:new El('body')};
const storage=new Map();
const localStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)};
const ctx={document,Intl,URL,Blob,Date,console,setTimeout,localStorage,confirm:()=>true};
vm.createContext(ctx);vm.runInContext(scripts[2],ctx);
assert.equal(ids.indices.children.length,108);assert.equal(vm.runInContext('chartinkLabel("M&M").href',ctx),'https://chartink.com/stocks-new?symbol=M%26M');
assert.equal(ids.tiles.children.length,4);
assert.equal(ids.tiles.children[0].children[1].textContent,'34');
assert.equal(ids.tiles.children[1].children[1].textContent,'51');
assert.equal(ids.tiles.children[2].children[1].textContent,'23');
assert.equal(ids.tiles.children[3].children[1].textContent,'108');
ids.tiles.children[0].click();
assert.equal(ids.indices.children.length,34);
let row=ids.indices.children[0];
row.children[0].children[0].click();
assert.equal(ids.indices.children.length,35);
assert.equal(ids.indices.children[1].children[0].children[0].id,'expanded-details');
ids.tiles.children[3].click();
ids.search.value='RELIANCE';ids.search.fire('input');
assert(ids.indices.children.length>0 && ids.indices.children.length<108);
ids.search.value='not-real-company-xyz';ids.search.fire('input');
assert.equal(ids.indices.children[0].children[0].textContent,'No matching indices.');
ids.search.value='';ids.search.fire('input');
ids.statusFilter.value='unavailable';ids.statusFilter.fire('change');
const expected=JSON.parse(scripts[0]).indices.filter(i=>i.status==='unavailable').length;
assert.equal(ids.indices.children.length,Math.max(expected,1));
if(expected===0) assert.equal(ids.indices.children[0].children[0].textContent,"No matching indices.");
ids.statusFilter.value="monthly";ids.statusFilter.fire("change");
assert.equal(ids.indices.children.length,6);
// Personal watchlist feature.
ids.tabs.children[4].click();
assert.equal(ids.watchlistContent.hidden,false);
assert.equal(ids.indicesContent.hidden,true);
assert.equal(ids.watchRows.children[0].children[0].textContent,"No stocks tracked yet. Add your first stock above.");
ids.watchSymbolInput.value="RELIANCE,TCS,RELIANCE,TEST-OUTSIDE-UNIVERSE";
ids.watchAddForm.fire("submit",{preventDefault(){}});
assert.equal(ids.watchRows.children.length,3);
assert.equal(ids.tabs.children[4].children[0].textContent,"3");
assert.equal(ids.watchRows.children[0].children[0].children[0].textContent,"RELIANCE");assert.equal(ids.watchRows.children[0].children[0].children[0].href,"https://chartink.com/stocks-new?symbol=RELIANCE");assert.equal(ids.watchRows.children[0].children[1].children[0].href,"https://chartink.com/stocks-new?symbol=RELIANCE");
assert.notEqual(ids.watchRows.children[0].children[1].children[0].textContent,"—");
assert.equal(ids.watchRows.children[2].children[7].children[0].textContent,"Manual · not in index data");
assert.equal(JSON.parse(storage.get("nse-index-monitor.my-stocks.v1")).length,3);
ids.watchSearch.value="TCS";ids.watchSearch.fire("input");
assert.equal(ids.watchRows.children.length,1);
assert.equal(ids.watchRows.children[0].children[0].children[0].textContent,"TCS");
ids.watchSearch.value="";ids.watchSearch.fire("input");
ids.watchRows.children[2].children[8].children[0].click();
assert.equal(ids.watchRows.children.length,2);
assert.equal(JSON.parse(storage.get("nse-index-monitor.my-stocks.v1")).length,2);
ctx.testCSV="\uFEFFSymbol,Company Name\r\nRELIANCE,\"Reliance, Industries\"\r\nTCS,Tata Consultancy";
assert.deepEqual(Array.from(vm.runInContext("parseWatchCSV(testCSV)",ctx)),["RELIANCE","TCS"]);
ctx.testCSV="Symbol\nINFY\nHDFCBANK";
assert.deepEqual(Array.from(vm.runInContext("parseWatchCSV(testCSV)",ctx)),["INFY","HDFCBANK"]);
// Return to the original index tabs; track a constituent directly via its row.
ids.statusFilter.value="all";ids.tiles.children[0].click();
const first=ids.indices.children[0];if(first.children[0].children[0].attributes["aria-expanded"]!=="true")first.children[0].children[0].click();
const detail=ids.indices.children[1].children[0].children[0];
const stockWrap=detail.children.find(e=>e.className==="stock-wrap");
const firstStock=stockWrap.children[0].children[1].children[0];
const symbol=firstStock.children[1].children[0].textContent;
assert.equal(firstStock.children[1].children[0].href,"https://chartink.com/stocks-new?symbol="+encodeURIComponent(firstStock.children[1].children[0].textContent));const track=firstStock.children[6].children[0];track.click();
assert.equal(track.disabled,true);
assert(JSON.parse(storage.get("nse-index-monitor.my-stocks.v1")).some(r=>r.symbol===symbol));
ids.tabs.children[4].click();
assert(ids.watchRows.children.some(r=>r.children[0].children[0].textContent===symbol));
// Simulate a fresh page load using the same browser local storage.
const reload={document,Intl,URL,Blob,Date,console,setTimeout,localStorage,confirm:()=>true};
vm.createContext(reload);vm.runInContext(scripts[2],reload);
ids.tabs.children[4].click();
assert(ids.watchRows.children.some(r=>r.children[0].children[0].textContent===symbol));
assert.equal(ids.watchRows.children.length,JSON.parse(storage.get("nse-index-monitor.my-stocks.v1")).length);
console.log('UI smoke test passed: index views, add/remove, deduplication, search, CSV import parsing, constituent Track button and watchlist persistence.');
// Constituent history: shipped data has no fabricated events.
ids.tabs.children[6].click();
assert.equal(ids.changesContent.hidden,false);
assert.equal(ids.indicesContent.hidden,true);
assert.equal(ids.watchlistContent.hidden,true);
assert(ids.historyRows.children[0].children[0].textContent.includes("No constituent changes recorded yet"));
assert.equal(ids.historyAdded.textContent,"0");
assert.equal(ids.historyExport.disabled,true);
// Static HTML cannot run Python; click explains exactly how to start it.
ids.manualUpdate.click();
assert(ids.updateMessage.textContent.includes("start_dashboard.bat"));
assert.equal(ids.updateLink.href,"http://127.0.0.1:8765/");
// GitHub Pages action link is derived only from its own official repo URL.
reload.location={protocol:"https:",hostname:"surajpjoshi.github.io",pathname:"/NSE-Index-Monitor/",hash:""};
ids.manualUpdate.click();
assert.equal(ids.updateLink.href,"https://github.com/surajpjoshi/NSE-Index-Monitor/actions/workflows/update-nse.yml");
delete reload.location;
// Synthetic changes used exclusively inside this test VM, never saved.
const fixture=JSON.parse(scripts[0]),index=fixture.indices[0];
fixture.change_history=[
 {event_id:"test-added",observed_at:"2026-12-29T19:00:00+00:00",change:"Added",index_id:index.id,index_name:index.name,category:index.category,symbol:"TESTADD",company:"Fixture",source_kind:"csv"},
 {event_id:"test-removed",observed_at:"2026-12-28T10:00:00+00:00",change:"Removed",index_id:index.id,index_name:index.name,category:index.category,symbol:"TESTREMOVE",company:"Fixture",source_kind:"monthly_chart",source_as_of:"2026-11-30"}
];
ids["nse-data"].textContent=JSON.stringify(fixture);
const historyCtx={document,Intl,URL,Blob,Date,console,setTimeout,localStorage,confirm:()=>true};
vm.createContext(historyCtx);vm.runInContext(scripts[2],historyCtx);
ids.tabs.children[6].click();
assert.equal(ids.historyRows.children.length,2);
assert.equal(ids.historyAdded.textContent,"1");
assert.equal(ids.historyRemoved.textContent,"1");
ids.historyType.value="Added";ids.historyType.fire("change");
assert.equal(ids.historyRows.children.length,1);
assert.equal(ids.historyRows.children[0].children[4].children[0].textContent,"TESTADD");
ids.historyType.value="all";ids.historyType.fire("change");
ids.historyFrom.value="2026-12-30";ids.historyFrom.fire("change");
assert.equal(ids.historyRows.children.length,1);
assert.equal(ids.historyRows.children[0].children[4].children[0].textContent,"TESTADD");
ids.historyFrom.value="";ids.historyFrom.fire("change");
ids.historySearch.value="TESTREMOVE";ids.historySearch.fire("input");
assert.equal(ids.historyRows.children[0].children[4].children[0].textContent,"TESTREMOVE");
console.log("History UI smoke test passed: empty baseline, filters, IST date boundary, standalone update help and GitHub workflow link.");

// Price view smoke test with a synthetic compact history; test data never enters output.
const actualSnapshot=JSON.parse(scripts[0]);ids["nse-data"].textContent=scripts[0];
const fixturePrices={generated_at:"2026-12-28T12:00:00+00:00",dates:["2025-12-26","2025-12-31","2026-06-26","2026-09-28","2026-11-27","2026-12-18","2026-12-21","2026-12-22","2026-12-23","2026-12-24","2026-12-28"],coverage:{},indices:{},stocks:{}};
for(const d of fixturePrices.dates)fixturePrices.coverage[d]={index:"ok",stocks:"ok"};
for(const d of ["2025-12-27","2025-12-28","2026-06-27","2026-06-28","2026-11-28","2026-12-25","2026-12-26","2026-12-27","2026-12-19","2026-12-20"])fixturePrices.coverage[d]={index:"missing",stocks:"not_checked"};
const ix1=actualSnapshot.indices[0],ix2=actualSnapshot.indices[1];
fixturePrices.indices[ix1.id]={closes:[50,55,70,80,90,100,101,102,105,110,120]};
fixturePrices.indices[ix2.id]={closes:[150,145,130,120,115,110,109,108,105,100,90]};
const stocks=actualSnapshot.indices.flatMap(i=>i.stocks);const rel=stocks.find(s=>s.symbol==="RELIANCE"),tcs=stocks.find(s=>s.symbol==="TCS");
fixturePrices.stocks[rel.isin]={...rel,aliases:["RELIANCE"],closes:[50,55,70,80,90,100,101,102,105,110,120]};
fixturePrices.stocks[tcs.isin]={...tcs,aliases:["TCS"],closes:[150,145,130,120,115,110,109,108,105,100,90]};
ids["price-data"].textContent=JSON.stringify(fixturePrices);
const pricingCtx={document,Intl,URL,Blob,Date,console,setTimeout,localStorage,confirm:()=>true};
vm.createContext(pricingCtx);vm.runInContext(scripts[2],pricingCtx);
ids.tabs.children[7].click();
assert.equal(ids.performanceContent.hidden,false);
assert.equal(ids.indicesContent.hidden,true);
assert.equal(ids.perfGainCount.textContent,"1");
assert.equal(ids.perfLossCount.textContent,"1");
assert.equal(ids.perfGainers.children[0].children[4].textContent,"+9.09%");
assert.equal(ids.perfLosers.children[0].children[4].textContent,"-10.00%");
assert.equal(vm.runInContext('comparisonRange("1W").base',pricingCtx),"2026-12-18");
assert.equal(vm.runInContext('comparisonRange("1M").base',pricingCtx),"2026-11-27");
assert.equal(vm.runInContext('comparisonRange("3M").base',pricingCtx),"2026-09-28");
assert.equal(vm.runInContext('comparisonRange("6M").base',pricingCtx),"2026-06-26");
assert.equal(vm.runInContext('comparisonRange("1Y").base',pricingCtx),"2025-12-26");
assert.equal(vm.runInContext('comparisonRange("YTD").base',pricingCtx),"2025-12-31");
assert.equal(vm.runInContext('comparisonRange("Custom","2026-12-24","2026-12-28").base',pricingCtx),"2026-12-24");
assert(vm.runInContext('!!comparisonRange("Custom","2026-10-01","2026-12-28").error',pricingCtx));
ids.perfUniverse.value="watchlist";ids.perfUniverse.fire("change");
assert.equal(ids.perfMode.value,"stocks");
assert(ids.perfGainers.children[0].children[1].children[0].textContent==="RELIANCE");assert.equal(ids.perfGainers.children[0].children[1].children[0].href,"https://chartink.com/stocks-new?symbol=RELIANCE");
assert(ids.perfLosers.children[0].children[1].children[0].textContent==="TCS");
ids.perfUniverse.value="Sectoral";ids.perfUniverse.fire("change");ids.perfMode.value="indices";ids.perfMode.fire("change");
assert.equal(ids.perfGainCount.textContent,"1");assert.equal(ids.perfLossCount.textContent,"1");
console.log("Performance UI tests passed: all 8 periods, exact endpoints, positive/negative ranking, watchlist prices, missing-data guard and scope filters.");

// Custom sectors: setup, deduplication, coverage, member rankings, backups and reload.
ids.tabs.children[5].click();
assert.equal(ids.sectorsContent.hidden,false);
assert.equal(ids.sectorEmpty.hidden,false);
ids.sectorCreateName.value="Test Technology";
ids.sectorCreateForm.fire("submit",{preventDefault(){}});
assert.equal(ids.sectorDetailTitle.textContent,"Test Technology");
ids.sectorSymbolInput.value="RELIANCE,TCS,RELIANCE,UNKNOWN-TEST-SYMBOL";
ids.sectorAddForm.fire("submit",{preventDefault(){}});
const sector=JSON.parse(storage.get("nse-index-monitor.my-sectors.v1"))[0];
assert.equal(sector.symbols.length,3);
assert.equal(ids.sectorMembers.children.length,3);assert.equal(ids.sectorMembers.children[0].children[0].children[0].href,"https://chartink.com/stocks-new?symbol="+encodeURIComponent(ids.sectorMembers.children[0].children[0].children[0].textContent));
assert.equal(ids.sectorRows.children[0].children[2].children[1].textContent,"2/3 priced");
assert.equal(ids.sectorRows.children[0].children[2].children[0].textContent,"-0.45%");
const computed=vm.runInContext('sectorReturn(sectorAsset(customSectors[0]),comparisonRange("1D"))',pricingCtx);
assert.equal(computed.priced,2);assert.equal(computed.total,3);assert(Math.abs(computed.change-(-0.45454545454545))<1e-9);
for(const period of ["1D","1W","1M","3M","6M","1Y","YTD","Custom"]){
 pricingCtx.testPeriod=period;
 const r=vm.runInContext('sectorReturn(sectorAsset(customSectors[0]),comparisonRange(testPeriod,"2026-12-24","2026-12-28"))',pricingCtx);
 assert.equal(r.priced,2);assert.equal(r.total,3);assert(Math.abs(r.end-100-r.change)<1e-10);
}
ids.sectorRenameName.value="Custom Tech";ids.sectorRenameForm.fire("submit",{preventDefault(){}});
assert.equal(ids.sectorDetailTitle.textContent,"Custom Tech");
ids.sectorPerfBtn.click();
assert.equal(ids.perfUniverse.value,"sectors");assert.equal(ids.perfMode.value,"stocks");assert.equal(ids.perfIndex.value,sector.id);
assert.equal(ids.perfGainCount.textContent,"1");assert.equal(ids.perfLossCount.textContent,"1");assert.equal(ids.perfMissingCount.textContent,"1");
ids.perfMode.value="indices";ids.perfMode.fire("change");
assert.equal(ids.perfLossCount.textContent,"1");
assert.equal(ids.perfLosers.children[0].children[1].children[0].textContent,"Custom Tech");assert.notEqual(ids.perfLosers.children[0].children[1].children[0].tagName,"a");
assert(ids.perfLosers.children[0].children[1].children[1].textContent.includes("2/3 priced"));
assert.equal(ids.perfLosers.children[0].children[2].textContent,"100.00");
ids.perfUniverse.value="combined";ids.perfUniverse.fire("change");
assert.equal(ids.perfGainCount.textContent,"1");assert.equal(ids.perfLossCount.textContent,"2");
assert.equal(vm.runInContext("scopeUniverse().length",pricingCtx),109);
ids.perfUniverse.value="all";ids.perfUniverse.fire("change");
assert.equal(vm.runInContext("scopeUniverse().length",pricingCtx),108);
ids.tabs.children[5].click();
const result=vm.runInContext('importSectorBackup(JSON.stringify({schema_version:1,sectors:[{name:"Custom Tech",symbols:["TCS","INFY"]},{name:"Second Group",symbols:["TCS"]},{name:"Empty Group",symbols:[]}]}))',pricingCtx);
assert.equal(result.created,2);assert.equal(result.merged,1);assert.equal(result.added,2);
assert.equal(JSON.parse(storage.get("nse-index-monitor.my-sectors.v1")).length,3);
assert.throws(()=>vm.runInContext('importSectorBackup(JSON.stringify({schema_version:1,sectors:[{name:"Invalid",symbols:["bad symbol"]}]}))',pricingCtx),/invalid/i);
assert.equal(JSON.parse(storage.get("nse-index-monitor.my-sectors.v1")).length,3);
const backup=vm.runInContext("getSectorBackup()",pricingCtx);
assert.equal(backup.sectors.length,3);
assert.equal(backup.sectors[0].symbols.length,4);
assert.equal(backup.sectors[1].symbols[0],"TCS");
const latestReload={document,Intl,URL,Blob,Date,console,setTimeout,localStorage,confirm:()=>true};
vm.createContext(latestReload);vm.runInContext(scripts[2],latestReload);ids.tabs.children[5].click();
assert.equal(ids.sectorDetailTitle.textContent,"Custom Tech");
assert.equal(ids.sectorMembers.children.length,4);
ids.sectorMembers.children[2].children[7].children[0].click();
assert.equal(ids.sectorMembers.children.length,3);
ids.sectorRows.children[1].children[0].children[0].click();
assert.equal(ids.sectorDetailTitle.textContent,"Second Group");
ids.sectorDeleteBtn.click();
assert.equal(JSON.parse(storage.get("nse-index-monitor.my-sectors.v1")).length,2);
assert.equal(JSON.parse(storage.get("nse-index-monitor.my-stocks.v1")).length,3);
console.log("Custom sector tests passed: group CRUD, duplicate symbols, missing prices, equal weighting for all eight periods, custom/combined ranking, validated backup merge, reload, removal and watchlist isolation.");

// Validate the optional user-discussed example against the real bundled archive.
ids["price-data"].textContent=scripts[1];ids["nse-data"].textContent=scripts[0];
const actualStorage=new Map();
const actualCtx={document,Intl,URL,Blob,Date,console,setTimeout,localStorage:{getItem:k=>actualStorage.get(k)||null,setItem:(k,v)=>actualStorage.set(k,v)},confirm:()=>true};
vm.createContext(actualCtx);vm.runInContext(scripts[2],actualCtx);
ids.tabs.children[5].click();ids.sectorExampleBtn.click();
assert.equal(ids.sectorDetailTitle.textContent,"Cyber Security");
assert.equal(ids.sectorMembers.children.length,8);
assert.equal(vm.runInContext("sectorMemberAssets(customSectors[0]).filter(s=>s.record).length",actualCtx),8);
const real=vm.runInContext('sectorReturn(sectorAsset(customSectors[0]),comparisonRange("1D"))',actualCtx);
assert.equal(real.priced,8);assert.equal(real.total,8);
ids.sectorPerfBtn.click();assert.equal(ids.perfMissingCount.textContent,"0");
console.log("Bundled data check passed: all eight example symbols resolve and have valid daily comparison prices.");

// Reload the actual UI on a completely fresh DOM, reusing just browser localStorage.
const prefsStorage=new Map(),prefsStore={getItem:k=>prefsStorage.get(k)||null,setItem:(k,v)=>prefsStorage.set(k,v)};
function reopenManagement(hash="",store=prefsStore){ids=makeControls();const ctx={document,Intl,URL,Blob,Date,console,setTimeout,localStorage:store,confirm:()=>true,location:{hash,protocol:"https:",hostname:"example.github.io",pathname:"/stockstory-test/nse-monitor.html"},history:{replaceState(){}}};vm.createContext(ctx);vm.runInContext(scripts[2],ctx);return ctx}
const set=(id,value,event="change")=>{ids[id].value=value;ids[id].fire(event)};
const verify=expected=>{for(const [id,v] of Object.entries(expected))assert.equal(ids[id].value,v,id)};
const detailSearch=()=>ids.indices.children.find(t=>t.children[0].className==="details-cell").children[0].children[0].children.find(e=>e.className==="stock-filter").children[0];
reopenManagement();ids.tabs.children[1].click();set("statusFilter","verified");set("sort","count");set("search","Nifty Pharma","input");ids.indices.children[0].children[0].children[0].click();detailSearch().value="BIOCON";detailSearch().fire("input");
reopenManagement();assert.equal(ids.tabs.children[1].attributes["aria-pressed"],"true");verify({statusFilter:"verified",sort:"count",search:"Nifty Pharma"});assert.equal(detailSearch().value,"BIOCON");
ids.tabs.children[4].click();set("watchSearch","TCS","input");reopenManagement();assert.equal(ids.watchlistContent.hidden,false);verify({watchSearch:"TCS"});
ids.tabs.children[5].click();ids.sectorCreateName.value="Persistence test sector";ids.sectorCreateForm.fire("submit",{preventDefault(){}});ids.sectorSymbolInput.value="TCS,INFY";ids.sectorAddForm.fire("submit",{preventDefault(){}});set("sectorSearch","TCS","input");reopenManagement();assert.equal(ids.sectorsContent.hidden,false);assert.equal(ids.sectorDetailTitle.textContent,"Persistence test sector");verify({sectorSearch:"TCS"});assert.equal(ids.sectorMembers.children.length,1);
ids.tabs.children[6].click();set("historyType","Added");set("historyCategory","Thematic");set("historyFrom","2026-12-01");set("historyTo","2026-12-24");set("historySearch","TCS","input");reopenManagement();assert.equal(ids.changesContent.hidden,false);verify({historyType:"Added",historyCategory:"Thematic",historyFrom:"2026-12-01",historyTo:"2026-12-24",historySearch:"TCS"});
ids.tabs.children[7].click();set("perfUniverse","Sectoral");set("perfMode","stocks");set("perfIndex","sectoral-indices/nifty-pharma");set("perfLimit","20");ids.perfPeriods.children[7].click();set("perfFrom","2026-11-27");set("perfTo","2026-12-24");set("perfSearch","BIOCON","input");
reopenManagement();assert.equal(ids.performanceContent.hidden,false);assert.equal(ids.perfPeriods.children[7].attributes["aria-pressed"],"true");verify({perfUniverse:"Sectoral",perfMode:"stocks",perfIndex:"sectoral-indices/nifty-pharma",perfLimit:"20",perfFrom:"2026-11-27",perfTo:"2026-12-24",perfSearch:"BIOCON"});
ids.tabs.children[1].click();verify({statusFilter:"verified",sort:"count",search:"Nifty Pharma"});assert.equal(detailSearch().value,"BIOCON");
reopenManagement("#performance");assert.equal(ids.performanceContent.hidden,false);verify({perfSearch:"BIOCON"});assert.equal(ids.perfPeriods.children[7].attributes["aria-pressed"],"true");
prefsStorage.set("stockstory.management.settings.v1",JSON.stringify({active:"missing",sort:"invalid",expanded:"invalid",perfIndex:"removed",perfUniverse:"Sectoral"}));reopenManagement();assert.equal(ids.tabs.children[0].attributes["aria-pressed"],"true");verify({sort:"name",perfIndex:"all"});
reopenManagement("",{getItem:()=>"{corrupt",setItem:()=>{throw new Error("storage disabled")}});assert.equal(ids.indices.children.length,108);
console.log("Data Management filter persistence passed: category, expanded index and search, watchlist, custom sector, change history, Gainers & Losers and safe fallback.");
