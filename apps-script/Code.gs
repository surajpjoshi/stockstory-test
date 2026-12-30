/**
 * Stock Story v2.1 — Google Apps Script scheduler.
 * Put a repository-scoped fine-grained GitHub token in Script Properties:
 * GITHUB_TOKEN (Actions: read/write; Contents: read). Keep this project private.
 * Do not place credentials in this file or in logs.
 */
const SS = Object.freeze({
  repository: 'surajpjoshi/stockstory-test',
  branch: 'master',
  timezone: 'Asia/Kolkata',
  hourly: ['10:20','11:20','12:20','13:20','14:20','15:20','15:35'],
  daily: '16:45',
  handlers: {daily:'nse-daily.yml',hourly:'hourly-candles.yml',strategy:'strategy-update.yml',analysis:'stock-analysis.yml',publish:'website-publishing.yml'},
  maxAttempts: 2,
  retryMinutes: 10,
  pollMinutes: 5
});
function gh_(method, path, body, raw) {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) throw new Error('Set GITHUB_TOKEN in Project Settings > Script properties.');
  const options = {method:method, headers:{Authorization:'Bearer '+token,Accept:raw?'application/vnd.github.raw+json':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},muteHttpExceptions:true,followRedirects:false};
  if (body) {options.contentType='application/json';options.payload=JSON.stringify(body);}
  const response=UrlFetchApp.fetch('https://api.github.com/repos/'+SS.repository+path,options);
  const code=response.getResponseCode();
  if(code===404 && raw)return null;
  if(code<200||code>=300)throw new Error('GitHub '+method.toUpperCase()+' failed: HTTP '+code+'. Verify repository access, permissions, token expiry and rate limits.');
  const s=response.getContentText();
  return s?JSON.parse(s):null;
}
function due_(now) {
  const date=Utilities.formatDate(now,SS.timezone,'yyyy-MM-dd');
  const clock=Utilities.formatDate(now,SS.timezone,'HH:mm');
  const day=new Date(date+'T00:00:00Z').getUTCDay();
  if(day===0||day===6||clock<'10:20')return null;
  if(clock>=SS.daily)return {mode:'daily',slot:date+'T'+SS.daily};
  const time=SS.hourly.filter(t=>t<=clock).pop();
  return time?{mode:'hourly',slot:date+'T'+time}:null;
}
function relevant_(run) {
  const names=['update-nse.yml'].concat(Object.values(SS.handlers));
  return names.some(n=>String(run.path||'').split('@')[0].endsWith('/'+n)) ||
    /^Stock Story (?:auto|daily|hourly|strategy|analysis|publish|full)\b/.test(String(run.display_title||''));
}
function recentRuns_() {
  const data=gh_('get','/actions/runs?branch='+encodeURIComponent(SS.branch)+'&per_page=50');
  return (data.workflow_runs||[]).filter(relevant_);
}
function trigger_(mode,slot) {
  if(!SS.handlers[mode])throw new Error('Invalid Stock Story workflow mode.');
  const body={ref:SS.branch,inputs:{slot:slot||''}};
  const response=gh_('post','/actions/workflows/'+encodeURIComponent(SS.handlers[mode])+'/dispatches',body);
  console.log('Requested '+mode+' '+(slot||'manual')+(response&&response.workflow_run_id?' run '+response.workflow_run_id:''));
  return response;
}
function ledger_() {
  try{return gh_('get','/contents/data/update_status.json?ref='+encodeURIComponent(SS.branch),null,true)||{slots:{}};}
  catch(e){throw new Error('Unable to read refresh status. '+e.message);}
}
function schedulerTick() {
  const due=due_(new Date());if(!due)return;
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1000))return;
  try{
    const p=PropertiesService.getScriptProperties(),key='SS_SLOT_'+due.mode+'_'+due.slot;
    const runs=recentRuns_(),title='Stock Story '+due.mode+' '+due.slot;
    // Do not introduce another writer while any Stock Story pipeline is active.
    if(runs.some(r=>r.status!=='completed')){console.log('Waiting for active Stock Story workflow.');return;}
    const ledger=ledger_(),entries=ledger.slots||{},id=due.mode+'|'+due.slot;
    // If a later successful refresh covers this slot, no extra data fetch is needed.
    const ready=Object.entries(entries).filter(([k,v])=>k.startsWith(due.mode+'|')&&k>=id&&v.state==='ready').sort((a,b)=>b[0].localeCompare(a[0]))[0];
    if(ready){
      const runId=ready[1].run_id;
      const run=runs.find(r=>String(r.id)===String(runId))||(runId?gh_('get','/actions/runs/'+encodeURIComponent(runId)):null);
      if(run&&run.status==='completed'&&run.conclusion==='success'){console.log('Already refreshed '+id);return;}
      // A retry can republish without fetching data again; coordinator deduplicates.
    }
    const priorRuns=runs.filter(r=>r.display_title===title);
    const local=JSON.parse(p.getProperty(key)||'{"attempts":0,"last":0}');
    const attempts=Math.max(local.attempts,priorRuns.length);
    if(attempts>=SS.maxAttempts){console.warn('Retry limit reached for '+id+'; inspect update_status.json / Actions.');return;}
    const now=Date.now(),lastRemote=Math.max(0,...priorRuns.map(r=>Date.parse(r.created_at)||0));
    const latestAttempt=Math.max(local.last||0,lastRemote);
    if(latestAttempt&&now-latestAttempt<SS.retryMinutes*60*1000)return;
    // Save before dispatch: if the HTTP acknowledgement is lost, the next tick
    // checks GitHub runs before deciding whether another dispatch is necessary.
    p.setProperty(key,JSON.stringify({attempts:attempts+1,last:now}));
    trigger_(due.mode,due.slot);
    for(const k of Object.keys(p.getProperties()))if(k.startsWith('SS_SLOT_')&&!k.includes(due.slot.slice(0,10)))p.deleteProperty(k);
  }finally{lock.releaseLock();}
}
function testConnection(){
  const runs=recentRuns_();
  console.log('GitHub connection OK; '+runs.length+' recent Stock Story runs. No workflow triggered.');
}
function installScheduler(){
  testConnection();
  for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==='schedulerTick')ScriptApp.deleteTrigger(t);
  ScriptApp.newTrigger('schedulerTick').timeBased().everyMinutes(SS.pollMinutes).create();
  console.log('Installed one 5-minute scheduler. Weekday market slots are evaluated in Asia/Kolkata.');
}
function removeScheduler(){
  for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==='schedulerTick')ScriptApp.deleteTrigger(t);
  console.log('Removed Stock Story time trigger.');
}
function manual_(mode){
  const lock=LockService.getScriptLock();if(!lock.tryLock(1000))throw new Error('Scheduler is busy; try again.');
  try{if(recentRuns_().some(r=>r.status!=='completed'))throw new Error('Another Stock Story workflow is active. Try later.');return trigger_(mode,'');}finally{lock.releaseLock();}
}
function runDailyUpdate(){return manual_('daily');}
function runHourlyUpdate(){return manual_('hourly');}
function runStrategyUpdate(){return manual_('strategy');}
function runStockAnalysisUpdate(){return manual_('analysis');}
function runWebsitePublishing(){return manual_('publish');}
