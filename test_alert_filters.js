// Run the actual alert UI functions in a small DOM harness; no real notifications are sent.
const fs=require("fs"),vm=require("vm"),assert=require("assert");
const src=fs.readFileSync("stockstory_ui.js","utf8"),body=src.slice(src.indexOf("const alertKey="),src.indexOf("function viewForHash()"));
const html=fs.readFileSync("index.html","utf8");
class El{
 constructor(){this.children=[];this.hidden=false;this.value="";this.checked=false;this.events={};this._text=""}
 append(...c){this.children.push(...c)}replaceChildren(){this.children=[];this._text=""}
 set textContent(v){this._text=String(v);this.children=[]}get textContent(){return this._text+this.children.map(c=>c?.textContent||"").join(" ")}
 addEventListener(k,fn){this.events[k]=fn}
}
const selected=["alertTypesAll","alertTypesNone","alertTypesDefault","alertUseServerTypes","alertCopyConfig",...Array.from({length:9},(_,i)=>"alertType"+i)];
for(const id of selected)assert(html.includes('id="'+id+'"'));
const els=new Map(),node=(tag,cls,t)=>{const e=new El();e.textContent=t||"";return e},$=id=>{if(!els.has(id))els.set(id,new El());return els.get(id)};
$("alertStrategy").value="all";$("alertFrame").value="all";
const local=new Map(),storage={getItem:k=>local.get(k)||null,setItem:(k,v)=>local.set(k,v)};
const ctx={$,node,localStorage:storage,readPrefs:k=>JSON.parse(local.get(k)||"null"),dashCard(){},pbTime:t=>t,momStockCell:e=>node("td","",e.symbol),historyEmpty:(b,span,t)=>b.append(node("td","",t)),restoreChoice:(id,v)=>{if(v)$(id).value=v},readSearch:(id,p)=>{$(id).value=p[id]||""},Date,Notification:{permission:"granted"},console};
vm.createContext(ctx);vm.runInContext(body,ctx);
const time=new Date(Date.now()-30000).toISOString(),event={strategy:4,company:"Test",frame:"hourly",time,price:100,details:""};
ctx.fixture={schema:1,config:{notification_types:["BREAKOUT","PAPER SELL"],strategies:[4]},events:[{...event,id:"f",symbol:"FAILTEST",kind:"FAILED BREAKOUT",highVolume:true},{...event,id:"n",symbol:"NORMALTEST",kind:"BREAKOUT"},{...event,id:"h",symbol:"HIGHTEST",kind:"BREAKOUT",highVolume:true},{...event,id:"x",symbol:"SELLTEST",kind:"PAPER SELL",details:"Failed breakout"}]};
(async()=>{
 vm.runInContext("alertFeed=fixture; alertInit(); alertRender();",ctx);assert(!$("alertType8").checked);assert(!$("alertRows").textContent.includes("FAILTEST"));assert($("alertRows").textContent.includes("SELLTEST"));assert($("alertRows").textContent.includes("HIGH VOLUME BREAKOUT"));assert($("alertTypeCount").textContent.includes("3 of 4"));
 $("alertTypesAll").onclick();assert($("alertRows").textContent.includes("FAILTEST"));assert($("alertType8").checked);
 $("alertTypesNone").onclick();assert($("alertRows").textContent.includes("All matching alerts are hidden"));assert.equal(JSON.parse(local.get("stockstory.alerts.v1")).types.length,0);
 vm.runInContext("alertInit()",ctx);assert(!$("alertType4").checked);
 $("alertType5").checked=true;$("alertType5").events.change();assert($("alertRows").textContent.includes("HIGHTEST"));assert(!$("alertRows").textContent.includes("NORMALTEST"));
 $("alertUseServerTypes").onclick();assert.deepEqual(JSON.parse($("alertProfile").value).notification_types,["HIGH VOLUME BREAKOUT"]);assert($("alertProfileNote").textContent.includes("not changed yet"));
 $("alertTypesDefault").onclick();assert(!$("alertType8").checked);assert($("alertType0").checked);
 // Browser notification suppression and no replay when muted types are re-enabled.
 ctx.sent=[];vm.runInContext("alertNotify=async(title,body)=>{sent.push(body);return true};alertSave({enabled:true,enabledAt:Date.now()-90000,seen:[]});",ctx);
 await vm.runInContext("alertCheckBrowser()",ctx);assert.equal(ctx.sent.length,1);assert(!ctx.sent[0].includes("FAILTEST"));assert(ctx.sent[0].includes("HIGHTEST"));
 $("alertTypesAll").onclick();await vm.runInContext("alertCheckBrowser()",ctx);assert.equal(ctx.sent.length,1);
 console.log("Alert filter tests passed: default mute, individual controls, all/none, persistence, high-volume distinction, server draft, and browser notification suppression.");
})().catch(e=>{console.error(e);process.exit(1)});
