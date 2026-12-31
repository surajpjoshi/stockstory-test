// Verify manifest/icon dimensions, native-prompt handshake, standalone UI, scope,
// online-only market navigation, offline warning and unchanged notification handler.
const fs=require("fs"),vm=require("vm"),assert=require("assert");
const manifest=JSON.parse(fs.readFileSync("manifest.webmanifest","utf8"));
assert.equal(manifest.display,"standalone");assert.equal(manifest.start_url,"./");assert.equal(manifest.scope,"./");
for(const i of [...manifest.icons,{src:"icons/stockstory-180.png",sizes:"180x180"}]){
 const b=fs.readFileSync(i.src),size=Number(i.sizes.split("x")[0]);assert.equal(b.toString("hex",0,8),"89504e470d0a1a0a");assert.equal(b.readUInt32BE(16),size);assert.equal(b.readUInt32BE(20),size);
}
const html=fs.readFileSync("index.html","utf8");for(const asset of ["manifest.webmanifest","icons/stockstory-180.png","installApp","refreshApp"])assert(html.includes(asset));
const src=fs.readFileSync("stockstory_ui.js","utf8"),body=src.slice(src.indexOf("function pwaInit(){"),src.indexOf("function init(){"));
function harness(standalone=false,apple=false){
 const nodes=Object.fromEntries(["installApp","refreshApp","installHelp","installHelpText","installHelpClose"].map(id=>[id,{hidden:true,textContent:"",focus(){}}]));
 const listeners={},media={matches:standalone,addEventListener(){}},state={registered:null,reload:false};
 const ctx={window:{isSecureContext:true,matchMedia:()=>media,addEventListener:(k,fn)=>listeners[k]=fn},navigator:{userAgent:apple?"iPhone":"Android",serviceWorker:{register:(path,o)=>{state.registered=[path,o];return Promise.resolve({active:true})}}},location:{protocol:"https:",reload:()=>state.reload=true},$:id=>nodes[id],alertReg:null};
 vm.createContext(ctx);vm.runInContext(body+"\npwaInit();",ctx);return {nodes,listeners,state,ctx};
}
(async()=>{
 let h=harness();assert.equal(h.nodes.installApp.hidden,false);assert.equal(h.nodes.refreshApp.hidden,true);assert.equal(h.state.registered[0],"./alerts-sw.js");await h.nodes.installApp.onclick();assert(!h.nodes.installHelp.hidden);assert(h.nodes.installHelpText.textContent.includes("Chrome"));
 let prevented=false,prompted=false;h.listeners.beforeinstallprompt({preventDefault:()=>prevented=true,prompt:async()=>prompted=true,userChoice:Promise.resolve({outcome:"accepted"})});await h.nodes.installApp.onclick();assert(prevented&&prompted);assert(h.nodes.installApp.hidden&&!h.nodes.refreshApp.hidden);h.nodes.refreshApp.onclick();assert(h.state.reload);
 h=harness(true);assert(h.nodes.installApp.hidden&&!h.nodes.refreshApp.hidden);h=harness(false,true);await h.nodes.installApp.onclick();assert(h.nodes.installHelpText.textContent.includes("Safari"));
 const handlers={};let fail=false,requests=0;
 const worker={self:{registration:{scope:"https://example.test/stockstory-test/"},addEventListener:(k,fn)=>handlers[k]=fn},URL,Response,fetch:async()=>{requests++;if(fail)throw Error("offline");return new Response("fresh")}};
 vm.createContext(worker);vm.runInContext(fs.readFileSync("alerts-sw.js","utf8"),worker);
 assert(handlers.notificationclick);
 async function navigate(path,mode="navigate"){let result;handlers.fetch({request:{url:"https://example.test/"+path,mode,method:"GET"},respondWith:p=>result=p});return result?await result:null}
 let response=await navigate("stockstory-test/");assert.equal(await response.text(),"fresh");
 assert.equal(await navigate("stockstory-test/data/alert_feed.json","cors"),null);
 assert.equal(await navigate("other/index.html"),null);fail=true;response=await navigate("stockstory-test/index.html");assert.equal(response.status,503);assert((await response.text()).includes("You are offline"));assert.equal(requests,2);
 console.log("PWA checks passed: valid manifest and PNG assets, installation prompt/fallback, standalone refresh, service worker scope, network-first navigation, offline notice, notification listener.");
})().catch(e=>{console.error(e);process.exit(1)});
