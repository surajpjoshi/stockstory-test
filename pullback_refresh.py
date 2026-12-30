#!/usr/bin/env python3
"""Fetch only read-only Upstox candle endpoints; no brokerage orders.
Raw hour cache is local / optional Actions cache. Publish the derived report only.
"""
from __future__ import annotations
import argparse,csv,json,math,os,re,subprocess,time,threading
from concurrent.futures import ThreadPoolExecutor,as_completed
from datetime import date,datetime,timedelta,timezone
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request,urlopen
from urllib.error import HTTPError
ROOT=Path(__file__).resolve().parent
CACHE=ROOT/".pullback-cache"/"hourly.json"
IST=timezone(timedelta(hours=5,minutes=30))
DEFER_REPORT=False
REPORT_STATE=ROOT/".pullback-cache"/"report-state.json"
BASE="https://api.upstox.com/v3/historical-candle/"
def load():
    if CACHE.exists():return json.loads(CACHE.read_text(encoding="utf-8"))
    return {"stocks":{},"updated_at":None,"source":"Upstox V3 (NSE equity)","errors":[]}
def save(d):
    CACHE.parent.mkdir(parents=True,exist_ok=True)
    tmp=CACHE.with_suffix(".tmp");tmp.write_text(json.dumps(d,separators=(",",":")),encoding="utf-8");tmp.replace(CACHE)
def report(state):
    if DEFER_REPORT:
        REPORT_STATE.parent.mkdir(parents=True,exist_ok=True)
        REPORT_STATE.write_text(json.dumps({"state":state}),encoding="utf-8")
        return
    prior=ROOT/"data"/"pullback_report.json"
    # Losing the Actions cache or token must not erase an existing derived ledger.
    if state in ("needs_token","authentication_required") and prior.exists() and not CACHE.exists():
        old=json.loads(prior.read_text(encoding="utf-8"))
        if old.get("state")!=state:
            old["state"]=state;tmp=prior.with_suffix(".tmp");tmp.write_text(json.dumps(old,separators=(",",":")),encoding="utf-8");tmp.replace(prior)
        return
    subprocess.run(["node","pullback_report.js",state],cwd=ROOT,check=True)
def valid(c):
    try:
        dt=datetime.fromisoformat(str(c[0]).replace("Z","+00:00"))
        if dt.tzinfo is None:return False
        return all(math.isfinite(float(x)) and float(x)>0 for x in c[1:3])
    except (ValueError,TypeError,IndexError):return False
def merge(old,new):
    rows={}
    for c in [*old,*new]:
        if valid(c):
            t=datetime.fromisoformat(c[0].replace("Z","+00:00")).astimezone(IST).isoformat()
            rows[t]=[t,float(c[1]),float(c[2])]
    return [rows[t] for t in sorted(rows)]
def get(token,url):
    req=Request(url,headers={"Authorization":"Bearer "+token,"Accept":"application/json","User-Agent":"StockStory/1.7"})
    with urlopen(req,timeout=25) as response:
        if response.geturl().split("/")[2]!="api.upstox.com":raise ValueError("unexpected redirect")
        data=json.load(response)
    if data.get("status")!="success":raise ValueError("API unsuccessful")
    return [[c[0],c[1],c[4]] for c in data["data"]["candles"] if len(c)>=5]
def import_csv(p,cache):
    with open(p,encoding="utf-8-sig",newline="") as f:
        reader=csv.DictReader(f)
        if not {"isin","timestamp","open","close"}.issubset(reader.fieldnames or []):raise ValueError("CSV requires isin,timestamp,open,close")
        batch={}
        for i,r in enumerate(reader,2):
            k=r["isin"].strip().upper();row=[r["timestamp"],r["open"],r["close"]]
            if not re.fullmatch(r"IN[A-Z0-9]{10}",k) or not valid(row):raise ValueError(f"Invalid row {i}; use ISIN, offset-aware candle start, and positive prices")
            batch.setdefault(k,[]).append(row)
    for k,values in batch.items():cache["stocks"][k]=merge(cache["stocks"].get(k,[]),values)
    cache["source"]="User imported hourly NSE candles (and cached Upstox candles, if any)"
    cache["errors"]=[];cache["updated_at"]=datetime.now(timezone.utc).isoformat();save(cache);report("imported")
def history_plan():
    return json.loads(subprocess.check_output(["node","pullback_report.js","--plan-2026"],cwd=ROOT))
def plan_chunks(plan,today):
    jobs=[]
    for row in plan:
        d=date.fromisoformat(row["from"]);last=min(date.fromisoformat(row["to"]),today-timedelta(days=1))
        while d<=last:
            end=min(d+timedelta(days=79),last)
            jobs.append((row["key"],str(d),str(end)))
            d=end+timedelta(days=1)
    return jobs
def completed(fetched,job):
    key,start,end=job
    # Successful ranges may overlap or cover a later, shorter plan.
    ranges=sorted(v.split("/") for v in fetched.get(key,[]) if "/" in v)
    cursor=date.fromisoformat(start);last=date.fromisoformat(end)
    for left,right in ranges:
        a,b=date.fromisoformat(left),date.fromisoformat(right)
        if b<cursor:continue
        if a>cursor:return False
        cursor=b+timedelta(days=1)
        if cursor>last:return True
    return False
def collect_2026(cache,token,today,budget):
    plan=history_plan()
    jobs=plan_chunks(plan,today)
    fetched=cache.setdefault("historical_chunks",{})
    empty=cache.setdefault("historical_empty",{})
    missing=[job for job in jobs if not completed(fetched,job)]
    stop=threading.Event();lock=threading.Lock();next_request=[0.0]
    errors=[];auth_rejected=False;calls=0
    def progress():
        checked=sum(completed(fetched,j) for j in jobs)
        return {"year":2026,"from":"2026-01-01","through":max((j[2] for j in jobs),default=None),
                "warmup_from":"2025-12-01","extended_for_percentage_exits":True,"candidate_count":len(plan),"planned_chunks":len(jobs),
                "completed_chunks":checked,"remaining_chunks":len(jobs)-checked,
                "empty_responses":sum(len(v) for v in empty.values()),"requested":True}
    cache["backfill_2026"]=progress();save(cache)
    print("2026 plan:",len(plan),"qualifying instruments;",len(jobs),"chunks;",len(missing),"pending",flush=True)
    def request(job):
        key,first,last=job
        if stop.is_set():return job,None,"stopped"
        # Limit aggregate request starts to ~240/min, below the provider's 500/min.
        with lock:
            wait=max(0,next_request[0]-time.monotonic())
            if wait:time.sleep(wait)
            if stop.is_set():return job,None,"stopped"
            next_request[0]=time.monotonic()+.25
        instr=quote("NSE_EQ|"+key,safe="")
        try:return job,get(token,BASE+f"{instr}/hours/1/{last}/{first}"),None
        except HTTPError as exc:
            if exc.code in (401,403,429):stop.set()
            return job,None,f"HTTP {exc.code}"
        except Exception as exc:return job,None,type(exc).__name__
    with ThreadPoolExecutor(max_workers=5) as pool:
        for future in as_completed([pool.submit(request,job) for job in missing[:budget]]):
            job,bars,error=future.result();key,first,last=job
            if error=="stopped":continue
            calls+=1
            if error:
                errors.append({"isin":key,"from":first,"to":last,"message":error})
                if error in ("HTTP 401","HTTP 403"):auth_rejected=True
            else:
                cache["stocks"][key]=merge(cache["stocks"].get(key,[]),bars)
                fetched.setdefault(key,[]).append(f"{first}/{last}")
                if not bars:empty.setdefault(key,[]).append(f"{first}/{last}")
            if calls%50==0:
                cache["backfill_2026"]=progress();save(cache)
                print(f"2026 backfill: {calls} requests this run; {cache['backfill_2026']['completed_chunks']}/{len(jobs)} chunks checked; {len(errors)} errors",flush=True)
    cache["backfill_2026"]=progress()
    cache["errors"]=errors;cache["updated_at"]=datetime.now(IST).isoformat();save(cache)
    state="authentication_required" if auth_rejected else "partial" if errors or cache["backfill_2026"]["remaining_chunks"] else "ready"
    report(state);print("2026 backfill result:",cache["backfill_2026"],"errors:",len(errors),flush=True)
def main():
    global DEFER_REPORT
    p=argparse.ArgumentParser();p.add_argument("--csv");p.add_argument("--historical",action="store_true");p.add_argument("--max-requests",type=int,default=600);p.add_argument("--resume-2026",action="store_true");p.add_argument("--collect-only",action="store_true");p.add_argument("--report-only",action="store_true");a=p.parse_args()
    if a.collect_only and a.report_only:p.error("Choose one stage")
    if a.report_only:
        if REPORT_STATE.exists():
            state=json.loads(REPORT_STATE.read_text(encoding="utf-8"))["state"];report(state);REPORT_STATE.unlink(missing_ok=True)
        elif CACHE.exists():
            prior=ROOT/"data"/"pullback_report.json";state=json.loads(prior.read_text(encoding="utf-8")).get("state","partial") if prior.exists() else "partial";report(state)
        else:
            print("No hourly cache available; keeping previous strategy report");raise SystemExit(2)
        return
    DEFER_REPORT=a.collect_only
    if DEFER_REPORT:REPORT_STATE.unlink(missing_ok=True)
    cache=load()
    if a.csv:return import_csv(a.csv,cache)
    token=os.getenv("UPSTOX_ACCESS_TOKEN","").strip()
    if not token:
        print("No UPSTOX_ACCESS_TOKEN configured; hourly signals unavailable until connected or imported.")
        report("needs_token");return
    asof=datetime.now(IST);today=asof.date()
    if a.historical:
        return collect_2026(cache,token,today,min(1200,max(1,a.max_requests)))
    keys=json.loads(subprocess.check_output(["node","pullback_report.js","--list"],cwd=ROOT))
    budget=min(600,max(1,a.max_requests));errors=[];calls=0
    start=max(date(2025,12,1),today-timedelta(days=60));auth_rejected=False
    fetched=cache.setdefault("historical_chunks",{})
    for key in keys:
        if calls>=budget:break
        old=cache["stocks"].get(key,[]);added=[];first=start
        if old:first=max(first,date.fromisoformat(old[-1][0][:10])-timedelta(days=2))
        instr=quote("NSE_EQ|"+key,safe="")
        try:
            d=first
            while d<today and calls<budget:
                end=min(d+timedelta(days=79),today-timedelta(days=1))
                calls+=1;added+=get(token,BASE+f"{instr}/hours/1/{end}/{d}")
                fetched.setdefault(key,[]).append(f"{d}/{end}")
                time.sleep(.15);d=end+timedelta(days=1)
            if calls<budget:
                calls+=1;added+=get(token,BASE+f"intraday/{instr}/hours/1");time.sleep(.15)
        except HTTPError as exc:
            errors.append({"isin":key,"message":f"HTTP {exc.code}"})
            if exc.code in (401,403):auth_rejected=True;break
            if exc.code==429:break
        except Exception as exc:errors.append({"isin":key,"message":type(exc).__name__})
        cache["stocks"][key]=merge(old,added)
        if calls%50==0:save(cache)
    cache["errors"]=errors;cache["updated_at"]=asof.isoformat()
    if cache["stocks"] or not auth_rejected:save(cache)
    report("authentication_required" if auth_rejected else "partial" if errors or calls>=budget else "ready")
    print("Hourly requests:",calls,"candidate instruments:",len(keys),"errors:",len(errors))
    # Resume remaining one-time 2026 backfill after normal live updates. Keep
    # the incremental candles and avoid fetching completed historical windows.
    if a.resume_2026 and not auth_rejected and not errors and cache.get("backfill_2026",{}).get("requested") and (cache["backfill_2026"].get("remaining_chunks") or (today.year==2026 and cache["backfill_2026"].get("through") and cache["backfill_2026"]["through"]<str(today-timedelta(days=1)))):
        collect_2026(cache,token,today,min(400,max(1,budget-calls)))
if __name__=="__main__":main()
