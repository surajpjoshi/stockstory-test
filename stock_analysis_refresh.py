"""Read-only analysis for unique Top 20 leaders across supported ranking periods.
Publish derived indicators, never API token or raw hourly/daily candle archive.
"""
import json,os,subprocess,tempfile,time,threading
from pathlib import Path
from datetime import datetime,timedelta,timezone,date
from concurrent.futures import ThreadPoolExecutor,as_completed
from urllib.parse import quote
from urllib.request import Request,urlopen
from urllib.error import HTTPError
ROOT=Path(__file__).resolve().parent
BASE="https://api.upstox.com/v3/historical-candle/"
IST=timezone(timedelta(hours=5,minutes=30))
def repair_daily(rows,plan,history,end,cached=None):
    """Share verified official recent OHLCV across the entire leader union."""
    from breakout_refresh import import_nse,merge_daily,aligned_candle
    keys={x["key"]:x for x in plan["stocks"]};positions={d:i for i,d in enumerate(history.get("dates",[]))}
    work={}
    for k in keys:
        source=(cached or {}).get(k,{})
        work[k]={"daily":merge_daily(source.get("daily",[]),rows.get(k,{}).get("daily",[]),source.get("nse_days",[])),"nse_days":source.get("nse_days",[])}
    count,requests,errors=import_nse(work,keys,list(keys),history,end,positions)
    for k,r in work.items():
        if r.get("daily"):
            rows.setdefault(k,{"errors":[]})["daily"]=r["daily"]
            rows[k]["nse_days"]=r.get("nse_days",[])
    return {"official_ohlcv":count,"archive_requests":requests,"archive_errors":errors,
            "aligned_daily":sum(aligned_candle(r,k,str(end),history,positions) for k,r in work.items())}

def main():
    # Bootstrap filing evidence once for an older published archive. Daily
    # refresh owns subsequent scheduled attempts; no extra hourly requests.
    history_path=ROOT/"data/price_history.json"
    bootstrap=json.loads(history_path.read_text(encoding="utf-8"))
    from corporate_actions import PAGE,refresh
    prior=bootstrap.get("corporate_actions",{})
    if not prior.get("last_attempt") or prior.get("source")!=PAGE:
        from update_constituents import atomic_json
        refresh(bootstrap,today=datetime.now(IST).date());atomic_json(history_path,bootstrap)
    plan=json.loads(subprocess.check_output(["node","stock_analysis_report.js","--plan"],cwd=ROOT))
    token=os.environ.get("UPSTOX_ACCESS_TOKEN","").strip()
    old_path=ROOT/"data/stock_analysis_report.json"
    old=json.loads(old_path.read_text()) if old_path.exists() else {"rows":{}}
    now=datetime.now(IST);today=now.date();end=date.fromisoformat(plan["asOf"]) if plan["asOf"] else today
    stop=threading.Event();lock=threading.Lock();next_at=0.0
    def get(url):
        nonlocal next_at
        with lock:
            if stop.is_set():raise RuntimeError("request paused")
            pause=next_at-time.monotonic()
            if pause>0:time.sleep(pause)
            next_at=time.monotonic()+.25
        try:
            with urlopen(Request(url,headers={"Authorization":"Bearer "+token,"Accept":"application/json","User-Agent":"StockStory/2.0"}),timeout=25) as res:
                if res.geturl().split("/")[2]!="api.upstox.com":raise ValueError("unexpected redirect")
                data=json.load(res)
            if data.get("status")!="success":raise ValueError("API unsuccessful")
            return data["data"]["candles"]
        except HTTPError as e:
            if e.code in (401,403,429):stop.set()
            raise
    def worker(item):
        key=item["key"];instr=quote("NSE_EQ|"+key,safe="");record={"errors":[]};previous=old.get("rows",{}).get(key,{})
        def fetch(name,url):
            try:
                result=get(url)
                if not result:record["errors"].append(name+": empty response")
                return result
            except HTTPError as e:record["errors"].append(name+": HTTP "+str(e.code))
            except Exception as e:record["errors"].append(name+": "+type(e).__name__)
            return None
        if not token:return key,{"errors":["Upstox token unavailable"]}
        if not ((previous.get("daily") or {}).get("aligned") and previous["daily"].get("asOf")==str(end) and previous["daily"].get("bars",0)>=200):
            record["daily"]=fetch("daily",BASE+f"{instr}/days/1/{end}/{end-timedelta(days=1461)}");record["daily_provider"]=bool(record["daily"])
        hist=fetch("hourly",BASE+f"{instr}/hours/1/{today-timedelta(days=1)}/{today-timedelta(days=35)}")
        if hist:
            # Today's completed intraday candles are optional. A failed call
            # keeps the historical observations and visible source timestamps.
            intraday=fetch("intraday",BASE+f"intraday/{instr}/hours/1") if now.hour>=9 else []
            record["hourly"]=hist+(intraday or [])
        return key,record
    rows={}
    with ThreadPoolExecutor(max_workers=5) as pool:
        for future in as_completed([pool.submit(worker,x) for x in plan["stocks"]]):
            k,v=future.result();rows[k]=v
    history=json.loads((ROOT/"data/price_history.json").read_text(encoding="utf-8"))
    from breakout_refresh import load
    coverage=repair_daily(rows,plan,history,end,load().get("rows",{}))
    state="unavailable" if not token and not coverage["aligned_daily"] else "partial" if not token or coverage["archive_errors"] or coverage["aligned_daily"]<len(rows) or any(v["errors"] for v in rows.values()) else "ready"
    raw={"state":state,"asOf":now.isoformat(),"rows":rows,"coverage":coverage}
    print("STOCK ANALYSIS NSE OHLC",json.dumps(coverage),flush=True)
    # Reuse successful full OHLCV responses in Strategy 4 during the same
    # coordinated workflow. This handoff is private and never staged or hosted.
    handoff=ROOT/".breakout-cache"/"analysis-import.json"
    handoff.parent.mkdir(parents=True,exist_ok=True)
    handoff.write_text(json.dumps(raw,separators=(",",":")),encoding="utf-8")
    with tempfile.NamedTemporaryFile(mode="w",encoding="utf-8",suffix=".json",delete=False) as f:
        json.dump(raw,f,separators=(",",":"));path=f.name
    try:subprocess.run(["node","stock_analysis_report.js",path],cwd=ROOT,check=True)
    finally:Path(path).unlink(missing_ok=True)
if __name__=="__main__":main()
