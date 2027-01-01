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
from update_prices import get_file,parse_bhavcopy,ARCHIVE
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
def merge_daily(old,new,protected=()):
    protected=set(protected);out={}
    for raw in old or []:
        c=normalize(raw)
        if c:c[0]=c[0][:10]+"T00:00:00+05:30";out[c[0][:10]]=c
    for raw in new or []:
        c=normalize(raw)
        if c and c[0][:10] not in protected:
            c[0]=c[0][:10]+"T00:00:00+05:30";out[c[0][:10]]=c
    return [out[d] for d in sorted(out)]
def aligned_candle(row,key,day,history,positions):
    i=positions.get(day);closes=history.get("stocks",{}).get(key,{}).get("closes",[])
    if i is None or i>=len(closes) or history.get("coverage",{}).get(day,{}).get("stocks")!="ok":return False
    close=closes[i]
    if not isinstance(close,(int,float)) or not math.isfinite(close) or close<=0:return False
    for raw in reversed(row.get("daily",[])):
        if raw[0][:10]<day:break
        if raw[0][:10]!=day:continue
        c=normalize(raw)
        if c and c[5] is not None and abs(c[4]-close)<=max(.06,close*.002):return True
    return False
def official_candle(key,entry,day,history,positions):
    if entry.get("isin")!=key or history.get("coverage",{}).get(day,{}).get("index")!="ok":return None
    c=normalize([day+"T00:00:00+05:30",entry.get("open"),entry.get("high"),entry.get("low"),entry.get("close"),entry.get("volume")])
    if not c or not aligned_candle({"daily":[c]},key,day,history,positions):return None
    close=history["stocks"][key]["closes"][positions[day]]
    # Official data must match the archived NSE close, not merely be near it.
    if abs(c[4]-close)>max(.01,close*1e-8):return None
    return c
def import_nse(rows,stock_by,current,history,end,positions):
    # One official archive per needed day, shared by the full leader union.
    # Repair at most the five latest verified sessions; older history stays cached.
    dates=[d for d in history.get("dates",[]) if d<=str(end) and all(history.get("coverage",{}).get(d,{}).get(x)=="ok" for x in ("index","stocks"))][-5:]
    series={r.get("series") for r in history.get("stocks",{}).values() if r.get("series")}
    count=0;attempts=0;errors=0
    for day in reversed(dates):
        if not any((not aligned_candle(rows.get(k,{}),k,day,history,positions) or day==str(end) and day not in rows.get(k,{}).get("nse_days",[])) for k in current):continue
        attempts+=1
        try:
            raw=get_file(ARCHIVE+"/content/cm/BhavCopy_NSE_CM_0_0_0_"+day.replace("-","")+"_F_0000.csv.zip")
            if raw is None:raise ValueError("NSE archive unavailable")
            entries=parse_bhavcopy(raw,date.fromisoformat(day),series,include_ohlc=True)
            for key in stock_by:
                c=official_candle(key,entries.get(key,{}),day,history,positions)
                if c is None:continue
                r=rows.setdefault(key,{})
                r["daily"]=merge_daily(r.get("daily",[]),[c]);r["nse_days"]=sorted(set(r.get("nse_days",[]))|{day});count+=1
        except Exception as exc:
            errors+=1;print("NSE OHLCV",day,type(exc).__name__,flush=True)
    return count,attempts,errors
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
    history=json.loads((ROOT/"data/price_history.json").read_text());positions={d:i for i,d in enumerate(history.get("dates",[]))}
    current=[x for x in plan["stocks"] if x["current"]]
    current_keys=[x["key"] for x in current]
    # Reuse full OHLCV already obtained by the existing hourly Stock Analysis.
    # Only retain the intersection with this strategy's Top 20 leader plan.
    if IMPORT.exists():
        try:
            raw=json.loads(IMPORT.read_text());source_date=raw.get("asOf","")[:10]
            for key,u in raw.get("rows",{}).items():
                if key not in stock_by:continue
                r=rows.setdefault(key,{})
                for frame in ("daily","hourly"):
                    if u.get(frame):r[frame]=merge_daily(r.get(frame,[]),u[frame],r.get("nse_days",[])) if frame=="daily" else merge(r.get(frame,[]),u[frame])
                if u.get("daily"):
                    if u.get("daily_provider",not u.get("nse_days")):r["daily_history_requested"]=True
                    # The analysis stage already downloaded and verified these
                    # official archive dates; preserve them without another fetch.
                    rows_for_day={c[0][:10]:c for c in u["daily"]}
                    for d in u.get("nse_days",[]):
                        c=rows_for_day.get(d)
                        if c and aligned_candle({"daily":[c]},key,d,history,positions):
                            r["daily"]=merge_daily(r.get("daily",[]),[c]);r["nse_days"]=sorted(set(r.get("nse_days",[]))|{d})
                if u.get("hourly") and source_date==str(today):
                    r["live_checked"]=raw.get("asOf")
                    # Do not claim coverage for missing/unverified dates; the
                    # derived report explicitly tracks gaps in the observations.
        finally:IMPORT.unlink(missing_ok=True)
    nse_count,nse_attempts,nse_errors=import_nse(rows,stock_by,current_keys,history,end,positions)
    for k in stock_by:
        r=rows.setdefault(k,{})
        if aligned_candle(r,k,str(end),history,positions):r["daily_checked"]=str(end)
        else:r.pop("daily_checked",None)
    save(cache)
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
                r[kind]=merge_daily(r.get(kind,[]),data,r.get("nse_days",[])) if kind=="daily" else merge(r.get(kind,[]),data)
                if frame=="daily":
                    if data:r["daily_history_requested"]=True
                    if aligned_candle(r,key,str(end),history,positions):r["daily_checked"]=str(end)
                    else:r.pop("daily_checked",None)
                elif frame=="hourly":done.setdefault(key,[]).append([left,right])
                else:r["live_checked"]=now.isoformat()
        save(cache)
    # Prioritize today's real candles for the current leader union.
    first_jobs=[];daily_jobs=[];history_jobs=[];live_jobs=[]
    yesterday=today-timedelta(days=1)
    for item in plan["stocks"]:
        k=item["key"];r=rows.setdefault(k,{})
        old=r.get("daily",[])
        need_history=not r.get("daily_history_requested") and (len(old)<30 or old[0][0][:10]>str(end-timedelta(days=90)))
        if r.get("daily_checked")!=str(end) or need_history:
            start=years_before(end) if need_history or not old else max(years_before(end),date.fromisoformat(old[-1][0][:10])-timedelta(days=7))
            target=(k,"daily",str(start),str(end))
            (first_jobs if item["current"] else daily_jobs).append(target)
        if item["current"] or item.get("retestPending"):
            recent=r.get("hourly",[])
            # If stock analysis fetched current historical observations, use them.
            latest=recent[-1][0][:10] if recent else ""
            oldest=recent[0][0][:10] if recent else "9999"
            recent_start=yesterday-timedelta(days=35)
            if (latest<str(end if end<today else yesterday) or oldest>str(recent_start+timedelta(days=7))) and not covered(done.get(k,[]),str(recent_start),str(yesterday)):
                first_jobs.append((k,"hourly",str(recent_start),str(yesterday)))
            asof=r.get("live_checked","")
            if now.weekday()<5 and now.hour>=9 and (not asof or asof[:13]!=now.isoformat()[:13]):live_jobs.append((k,"intraday","",""))
        # Historical leaders: only fetch periods beginning before their first
        # observed Top 20 eligibility, then through the current end for exits.
        start=max(date(2025,12,1),date.fromisoformat(item["first"])-timedelta(days=35))
        for left,right in chunks(start,min(end,yesterday)):
            for a,b in missing_ranges(done.get(k,[]),left,right):history_jobs.append((k,"hourly",a,b))
    # Live candles for current leaders and pending retests first; the same request cap applies.
    run_jobs(live_jobs);run_jobs(first_jobs);run_jobs(daily_jobs)
    history_jobs=[(j[0],j[1],a,b) for j in history_jobs for a,b in missing_ranges(done.get(j[0],[]),j[2],j[3])]
    run_jobs(history_jobs)
    pending=sum(not covered(done.get(j[0],[]),j[2],j[3]) for j in history_jobs)
    daily_complete=sum(bool(rows.get(x["key"],{}).get("daily_checked")==str(end)) for x in plan["stocks"])
    current_hourly=sum(bool(rows.get(x["key"],{}).get("hourly")) for x in current)
    coverage={"planned_daily":len(stock_by),"current_daily":sum(rows.get(x["key"],{}).get("daily_checked")==str(end) for x in current),"daily_checked":daily_complete,"current_hourly":current_hourly,"current_count":len(current),"pending_retest_stocks":sum(bool(x.get("retestPending")) for x in plan["stocks"]),"pending_retest_outside_top20":sum(bool(x.get("retestPending")) and not x["current"] for x in plan["stocks"]),"pending_hourly_ranges":pending,"requests":requests,"errors":len(errors),"nse_ohlcv_candles":nse_count,"nse_ohlcv_requests":nse_attempts,"nse_ohlcv_errors":nse_errors,"nse_current_daily":sum(str(end) in rows.get(k,{}).get("nse_days",[]) and aligned_candle(rows.get(k,{}),k,str(end),history,positions) for k in current_keys)}
    state="needs_token" if not token else "partial" if errors or nse_errors or pending or daily_complete<len(stock_by) or current_hourly<len(current) else "ready"
    print("BREAKOUT COLLECTION",state,json.dumps(coverage),flush=True)
    # Save only private, normalized candles. Reports contain derived events.
    save(cache)
    with tempfile.NamedTemporaryFile(mode="w",suffix=".json",delete=False) as f:
        json.dump({"asOf":now.isoformat(),"state":state,"coverage":coverage,"rows":{k:v for k,v in rows.items() if k in stock_by}},f,separators=(",",":"));path=f.name
    try:subprocess.run(["node","breakout_report.js",path],cwd=ROOT,check=True)
    finally:Path(path).unlink(missing_ok=True)
if __name__=="__main__":main()
