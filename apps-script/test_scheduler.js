// Test pure schedule logic and API dispatch generation with mock services.
const vm=require('vm'),fs=require('fs'),assert=require('assert');
let state=new Map([['GITHUB_TOKEN','test-token-not-real']]),calls=[],runs=[],ledger={slots:{}},triggers=[];
const tzParts=d=>{const t=new Date(+d+330*60000).toISOString();return {date:t.slice(0,10),clock:t.slice(11,16)}};
const ctx={console:{log(){},warn(){}},Utilities:{formatDate(d,tz,f){return f==='yyyy-MM-dd'?tzParts(d).date:tzParts(d).clock}},PropertiesService:{getScriptProperties(){return {getProperty:k=>state.get(k),setProperty:(k,v)=>state.set(k,v),getProperties:()=>Object.fromEntries(state),deleteProperty:k=>state.delete(k)}}},UrlFetchApp:{fetch(url,opt){calls.push([url,opt]);let body= url.includes('/contents/')?ledger:url.includes('/actions/runs?')?{workflow_runs:runs}:null;return {getResponseCode:()=>opt.method==='post'?204:200,getContentText:()=>body?JSON.stringify(body):''}}},LockService:{getScriptLock(){return {tryLock:()=>true,releaseLock(){}}}},ScriptApp:{getProjectTriggers:()=>triggers,deleteTrigger(t){triggers=triggers.filter(x=>x!==t)},newTrigger(name){return {timeBased(){return this},everyMinutes(n){assert.equal(n,5);return this},create(){triggers.push({getHandlerFunction:()=>name})}}}}};
vm.createContext(ctx);vm.runInContext(fs.readFileSync(__dirname+'/Code.gs','utf8'),ctx);
const at=s=>vm.runInContext('due_(new Date('+JSON.stringify(s)+'))',ctx);
assert.equal(at('2026-12-30T10:19:00+05:30'),null);
assert.equal(at('2026-12-30T10:24:00+05:30').slot,'2026-12-30T10:20');
assert.equal(at('2026-12-30T15:39:00+05:30').slot,'2026-12-30T15:35');
assert.equal(at('2026-12-30T16:45:00+05:30').mode,'daily');
assert.equal(at('2026-12-27T11:00:00+05:30'),null);
vm.runInContext('installScheduler(); installScheduler(); runWebsitePublishing()',ctx);assert.equal(triggers.length,1);let post=calls.find(([u,o])=>o.method==='post');assert(post[0].endsWith('website-publishing.yml/dispatches'));assert.equal(JSON.parse(post[1].payload).ref,'master');
runs=[{path:'.github/workflows/hourly-candles.yml',status:'in_progress'}];assert.throws(()=>vm.runInContext('runDailyUpdate()',ctx),/active/);
console.log('Apps Script scheduler: IST slots, weekday guards, trigger deduplication, correct endpoint and active-run guard passed.');
