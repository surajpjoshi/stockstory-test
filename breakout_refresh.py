"""Collect authorized OHLCV for historical/current Top 20 leaders only.
Raw candle cache is private; only derived swing events and exit frontiers are published.
"""
import argparse,gzip,json,math,os,re,subprocess,tempfile,threading,time
from pathlib import Path
from datetime import datetime,date,timedelta,timezone
from concurrent.futures import ThreadPoolExecutor,as_completed
from urllib.parse import quote
from urllib.request import Request,urlopen
from urllib.error import HTTPError
ROOT=Path(__file__).resolve().parent
CACHE=ROOT/".breakout-cache"/"candles.json.gz"
IMPORT=CACHE.parent/"analysis-import.json"
BASE="https://api.upstox.com/v3/historical-candle/"
IST=timezone(timedelta(hours=5,minutes=30))
def load():
    if CACHE.exists():
        with gzip.open(CACHE,"rt",encoding="utf-8") as f:return json.load(f)
    return {"rows":{},"chunks":{}}
def save(cache):
    CACHE.parent.mkdir(parents=True,exist_ok=True);tmp=CACHE.with_suffix(".tmp")
    with gzip.open(tmp,"wt",encoding="utf-8",compresslevel=3) as f:json.dump(cache,f,separators=(",",":"),allow_nan=False)
    tmp.replace(CACHE)
def normalize(c):
    try:
        t=datetime.fromisoformat(str(c[0]).replace("Z","+00:00"))
        if t.tzinfo is None:return None
        o,h,l,cl=map(float,c[1:5])
        if not all(math.isfinite(v) and v>0 for v in (o,h,l,cl)) or h<max(o,l,cl) or l>min(o,h,cl):return None
        v=float(c[5]) if len(c)>5 and c[5] is not None else None
        if v is not None and (not math.isfinite(v) or v<0):v=None
        return [t.astimezone(IST).isoformat(),o,h,l,cl,v]
    except (ValueError,TypeError,IndexError):return None
def merge(old,new):
    out={c[0]:c for c in old}
    for c in new or []:
        x=normalize(c)
        if x:out[x[0]]=x
    return [out[k] for k in sorted(out)]
def years_before(end):
    return end-timedelta(days=1461)
def chunks(start,end):
    while start<=end:
        # Upstox hourly history chunks are capped below 80 calendar days.
        last=min(end,start+timedelta(days=79));yield (str(start),str(last));start=last+timedelta(days=1)
def covered(ranges,a,b):
    cursor=date.fromisoformat(a);end=date.fromisoformat(b)
    for left,right in sorted(ranges):
        l,r=date.fromisoformat(left),date.fromisoformat(right)
        if r<cursor:continue
        if l>cursor:return False
        cursor=r+timedelta(days=1)
        if cursor>end:return True
    return False
def missing_ranges(ranges,start,end):
    cursor=date.fromisoformat(start);last=date.fromisoformat(end)
    for left,right in sorted(ranges):
        l,r=date.fromisoformat(left),date.fromisoformat(right)
        if r<cursor:continue
        if l>last:break
        if l>cursor:yield str(cursor),str(min(last,l-timedelta(days=1)))
        cursor=max(cursor,r+timedelta(days=1))
        if cursor>last:return
    if cursor<=last:yield str(cursor),str(last)
def main():
    ap=argparse.ArgumentParser();ap.add_argument("--max-requests",type=int,default=240);a=ap.parse_args()
    # File handoff avoids Node stdout pipe truncation on large historical plans.
    with tempfile.TemporaryDirectory() as work:
        plan_file=Path(work)/"plan.json"
        subprocess.run(["node","breakout_report.js","--plan",str(plan_file)],cwd=ROOT,check=True)
        plan=json.loads(plan_file.read_text(encoding="utf-8"))
    now=datetime.now(IST);today=now.date();end=date.fromisoformat(plan["asOf"]) if plan["asOf"] else today
    stock_by={x["key"]:x for x in plan["stocks"]};cache=load();rows=cache["rows"];done=cache["chunks"]
    # Reuse full OHLCV already obtained by the existing hourly Stock Analysis.
    # Only retain the intersection with this strategy's Top 20 leader plan.
    if IMPORT.exists():
        try:
            raw=json.loads(IMPORT.read_text());source_date=raw.get("asOf","")[:10]
            for key,u in raw.get("rows",{}).items():
                if key not in stock_by:continue
                r=rows.setdefault(key,{})
                for frame in ("daily","hourly"):
                    if u.get(frame):r[frame]=merge(r.get(frame,[]),u[frame])
                if u.get("daily"):r["daily_checked"]=str(end)
                if u.get("hourly") and source_date==str(today):
                    r["live_checked"]=raw.get("asOf")
                    # Do not claim coverage for missing/unverified dates; the
                    # derived report explicitly tracks gaps in the observations.
        finally:IMPORT.unlink(missing_ok=True)
    token=os.getenv("UPSTOX_ACCESS_TOKEN","").strip();stop=threading.Event();lock=threading.Lock();next_at=0.0
    errors=[];requests=0;budget=max(1,min(600,a.max_requests))
    def get(url):
        nonlocal next_at
        with lock:
            if stop.is_set():raise RuntimeError("paused")
            delay=next_at-time.monotonic()
            if delay>0:time.sleep(delay)
            next_at=time.monotonic()+.25
        try:
            with urlopen(Request(url,headers={"Authorization":"Bearer "+token,"Accept":"application/json","User-Agent":"StockStory/2.3"}),timeout=25) as res:
                if res.geturl().split("/")[2]!="api.upstox.com":raise ValueError("unexpected redirect")
                data=json.load(res)
            if data.get("status")!="success":raise ValueError("API unsuccessful")
            return data["data"]["candles"]
        except HTTPError as e:
            if e.code in (401,403,429):stop.set()
            raise
    def fetch(job):
        key,frame,left,right=job;instr=quote("NSE_EQ|"+key,safe="")
        url=BASE+f"intraday/{instr}/hours/1" if frame=="intraday" else BASE+f"{instr}/{'days' if frame=='daily' else 'hours'}/1/{right}/{left}"
        try:return job,get(url),None
        except HTTPError as e:return job,None,"HTTP "+str(e.code)
        except Exception as e:return job,None,type(e).__name__
    def run_jobs(jobs):
        nonlocal requests
        if not token or stop.is_set():return
        batch=jobs[:max(0,budget-requests)]
        requests+=len(batch)
        with ThreadPoolExecutor(max_workers=5) as pool:
            for future in as_completed([pool.submit(fetch,j) for j in batch]):
                job,data,error=future.result();key,frame,left,right=job;r=rows.setdefault(key,{})
                if error:
                    if error!="RuntimeError":errors.append(key+" "+frame+" "+error)
                    continue
                kind="hourly" if frame=="intraday" else frame
                r[kind]=merge(r.get(kind,[]),data)
                if frame=="daily":
                    if data:r["daily_checked"]=str(end)
                elif frame=="hourly":done.setdefault(key,[]).append([left,right])
                else:r["live_checked"]=now.isoformat()
        save(cache)
    current=[x for x in plan["stocks"] if x["current"]]
    # Prioritize today's real candles for the current leader union.
    first_jobs=[];daily_jobs=[];history_jobs=[]
    yesterday=today-timedelta(days=1)
    for item in plan["stocks"]:
        k=item["key"];r=rows.setdefault(k,{})
        if r.get("daily_checked")!=str(end):
            old=r.get("daily",[]);start=years_before(end) if not old else max(years_before(end),date.fromisoformat(old[-1][0][:10])-timedelta(days=7))
            target=(k,"daily",str(start),str(end))
            (first_jobs if item["current"] else daily_jobs).append(target)
        if item["current"]:
            recent=r.get("hourly",[])
            # If stock analysis fetched current historical observations, use them.
            latest=recent[-1][0][:10] if recent else ""
            oldest=recent[0][0][:10] if recent else "9999"
            recent_start=yesterday-timedelta(days=35)
            if (latest<str(end if end<today else yesterday) or oldest>str(recent_start+timedelta(days=7))) and not covered(done.get(k,[]),str(recent_start),str(yesterday)):
                first_jobs.append((k,"hourly",str(recent_start),str(yesterday)))
            asof=r.get("live_checked","")
            if now.weekday()<5 and now.hour>=9 and (not asof or asof[:13]!=now.isoformat()[:13]):first_jobs.append((k,"intraday","",""))
        # Historical leaders: only fetch periods beginning before their first
        # observed Top 20 eligibility, then through the current end for exits.
        start=max(date(2025,12,1),date.fromisoformat(item["first"])-timedelta(days=35))
        for left,right in chunks(start,min(end,yesterday)):
            for a,b in missing_ranges(done.get(k,[]),left,right):history_jobs.append((k,"hourly",a,b))
    # Current leaders first, then historical daily and hourly coverage in batches.
    run_jobs(first_jobs);run_jobs(daily_jobs)
    history_jobs=[(j[0],j[1],a,b) for j in history_jobs for a,b in missing_ranges(done.get(j[0],[]),j[2],j[3])]
    run_jobs(history_jobs)
    pending=sum(not covered(done.get(j[0],[]),j[2],j[3]) for j in history_jobs)
    daily_complete=sum(bool(rows.get(x["key"],{}).get("daily_checked")==str(end)) for x in plan["stocks"])
    current_hourly=sum(bool(rows.get(x["key"],{}).get("hourly")) for x in current)
    coverage={"planned_daily":len(stock_by),"current_daily":sum(rows.get(x["key"],{}).get("daily_checked")==str(end) for x in current),"daily_checked":daily_complete,"current_hourly":current_hourly,"current_count":len(current),"pending_hourly_ranges":pending,"requests":requests,"errors":len(errors)}
    state="needs_token" if not token else "partial" if errors or pending or daily_complete<len(stock_by) or current_hourly<len(current) else "ready"
    print("BREAKOUT COLLECTION",state,json.dumps(coverage),flush=True)
    # Save only private, normalized candles. Reports contain derived events.
    if token:save(cache)
    with tempfile.NamedTemporaryFile(mode="w",suffix=".json",delete=False) as f:
        json.dump({"asOf":now.isoformat(),"state":state,"coverage":coverage,"rows":{k:v for k,v in rows.items() if k in stock_by}},f,separators=(",",":"));path=f.name
    try:subprocess.run(["node","breakout_report.js",path],cwd=ROOT,check=True)
    finally:Path(path).unlink(missing_ok=True)
if __name__=="__main__":main()
