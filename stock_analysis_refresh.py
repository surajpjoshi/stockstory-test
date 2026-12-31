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
def main():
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
        if not ((previous.get("daily") or {}).get("aligned") and previous["daily"].get("asOf")==str(end)):
            record["daily"]=fetch("daily",BASE+f"{instr}/days/1/{end}/{end-timedelta(days=1461)}")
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
    state="unavailable" if not token else "partial" if any(v["errors"] for v in rows.values()) else "ready"
    raw={"state":state,"asOf":now.isoformat(),"rows":rows}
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
