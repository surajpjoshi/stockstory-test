// Test pure schedule logic and API dispatch generation with mock services.
const vm=require('vm'),fs=require('fs'),assert=require('assert');
let state=new Map([['GITHUB_TOKEN','test-token-not-real']]),calls=[],runs=[],ledger={slots:{}},triggers=[],transportFailures=0,plainOnly=false,postFails=false;
const tzParts=d=>{const t=new Date(+d+330*60000).toISOString();return {date:t.slice(0,10),clock:t.slice(11,16)}};
const ctx={console:{log(){},warn(){},error(){}},Utilities:{sleep(){},formatDate(d,tz,f){return f==='yyyy-MM-dd'?tzParts(d).date:tzParts(d).clock}},PropertiesService:{getScriptProperties(){return {getProperty:k=>state.get(k),setProperty:(k,v)=>state.set(k,v),getProperties:()=>Object.fromEntries(state),deleteProperty:k=>state.delete(k)}}},UrlFetchApp:{fetch(url,opt){calls.push([url,opt]);if(opt.method==='post'&&postFails)throw Error('Address unavailable');if(opt.method==='get'&&url.includes('/actions/runs')&&(transportFailures>0||plainOnly&&url.includes('?'))){transportFailures=Math.max(0,transportFailures-1);throw Error('Address unavailable');}let body= url.includes('/contents/')?ledger:url.includes('/actions/runs')?{workflow_runs:runs}:null;return {getResponseCode:()=>opt.method==='post'?204:200,getContentText:()=>body?JSON.stringify(body):''}}},LockService:{getScriptLock(){return {tryLock:()=>true,releaseLock(){}}}},ScriptApp:{getProjectTriggers:()=>triggers,deleteTrigger(t){triggers=triggers.filter(x=>x!==t)},newTrigger(name){return {timeBased(){return this},everyMinutes(n){assert.equal(n,5);return this},create(){triggers.push({getHandlerFunction:()=>name})}}}}};
vm.createContext(ctx);vm.runInContext(fs.readFileSync(__dirname+'/Code.gs','utf8'),ctx);
const at=s=>vm.runInContext('due_(new Date('+JSON.stringify(s)+'))',ctx);
assert.equal(at('2026-12-30T10:19:00+05:30'),null);
assert.equal(at('2026-12-30T10:24:00+05:30').slot,'2026-12-30T10:20');
assert.equal(at('2026-12-30T15:39:00+05:30').slot,'2026-12-30T15:35');
assert.equal(at('2026-12-30T16:45:00+05:30').mode,'daily');
for(const clock of ['17:15','18:00','19:00','20:00','21:00'])assert.equal(at('2026-12-30T'+clock+':00+05:30').slot,'2026-12-30T'+clock);
assert.equal(at('2026-12-27T11:00:00+05:30'),null);
vm.runInContext('installScheduler(); installScheduler(); runWebsitePublishing()',ctx);assert.equal(triggers.length,1);let post=calls.find(([u,o])=>o.method==='post');assert(post[0].endsWith('website-publishing.yml/dispatches'));assert.equal(JSON.parse(post[1].payload).ref,'master');
runs=[{path:'.github/workflows/hourly-candles.yml',status:'in_progress'}];assert.throws(()=>vm.runInContext('runDailyUpdate()',ctx),/active/);
console.log('Apps Script scheduler: IST slots, weekday guards, trigger deduplication, correct endpoint and active-run guard passed.');

runs=[];transportFailures=2;calls=[];vm.runInContext('testConnection()',ctx);assert.equal(calls.filter(([u,o])=>u.includes('/actions/runs')).length,3);
plainOnly=true;calls=[];vm.runInContext('testConnection()',ctx);assert.equal(calls.filter(([u,o])=>u.includes('/actions/runs')).length,4);assert(calls.at(-1)[0].endsWith('/actions/runs'));plainOnly=false;
calls=[];vm.runInContext('testNetwork()',ctx);assert(calls.every(([u,o])=>!o.headers.Authorization));
postFails=true;calls=[];assert.throws(()=>vm.runInContext('runWebsitePublishing()',ctx),/outcome is unknown/);assert.equal(calls.filter(([u,o])=>o.method==='post').length,1);
console.log('Transport retry, query-free fallback, no credentials in network test and no duplicate POST retry passed.');
