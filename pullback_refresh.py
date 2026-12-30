#!/usr/bin/env python3
"""Fetch only read-only Upstox candle endpoints; no brokerage orders.
Raw hour cache is local / optional Actions cache. Publish the derived report only.
"""
from __future__ import annotations
import argparse,csv,json,math,os,re,subprocess,time
from datetime import date,datetime,timedelta,timezone
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request,urlopen
from urllib.error import HTTPError
ROOT=Path(__file__).resolve().parent
CACHE=ROOT/".pullback-cache"/"hourly.json"
IST=timezone(timedelta(hours=5,minutes=30))
BASE="https://api.upstox.com/v3/historical-candle/"
def load():
    if CACHE.exists():return json.loads(CACHE.read_text(encoding="utf-8"))
    return {"stocks":{},"updated_at":None,"source":"Upstox V3 (NSE equity)","errors":[]}
def save(d):
    CACHE.parent.mkdir(parents=True,exist_ok=True)
    tmp=CACHE.with_suffix(".tmp");tmp.write_text(json.dumps(d,separators=(",",":")),encoding="utf-8");tmp.replace(CACHE)
def report(state):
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
def main():
    p=argparse.ArgumentParser();p.add_argument("--csv");p.add_argument("--historical",action="store_true");p.add_argument("--max-requests",type=int,default=400);a=p.parse_args()
    cache=load()
    if a.csv:return import_csv(a.csv,cache)
    token=os.getenv("UPSTOX_ACCESS_TOKEN","").strip()
    if not token:
        print("No UPSTOX_ACCESS_TOKEN configured; hourly signals unavailable until connected or imported.")
        report("needs_token");return
    keys=json.loads(subprocess.check_output(["node","pullback_report.js","--list"]+(["--historical"] if a.historical else []),cwd=ROOT))
    asof=datetime.now(IST);today=asof.date();budget=min(400,max(1,a.max_requests));errors=[];calls=0
    # Incremental recent refresh, optional historical chunks <= 80 days (API permits a quarter).
    start=date(2024,12,1) if a.historical else today-timedelta(days=60)
    auth_rejected=False
    fetched=cache.setdefault("historical_chunks",{})
    for key in keys:
        if calls>=budget:break
        old=cache["stocks"].get(key,[]);added=[];first=start
        chunks=fetched.setdefault(key,[])
        if old and not a.historical:first=max(first,date.fromisoformat(old[-1][0][:10])-timedelta(days=2))
        instr=quote("NSE_EQ|"+key,safe="")
        try:
            d=first
            while d<today and calls<budget:
                end=min(d+timedelta(days=79),today-timedelta(days=1))
                # Historical already-covered ranges can be skipped on repeated manual runs.
                if a.historical and f"{d}/{end}" in chunks:
                    d=end+timedelta(days=1);continue
                calls+=1;added+=get(token,BASE+f"{instr}/hours/1/{end}/{d}")
                if a.historical:chunks.append(f"{d}/{end}")
                time.sleep(.15);d=end+timedelta(days=1)
            if calls<budget and not a.historical:
                calls+=1;added+=get(token,BASE+f"intraday/{instr}/hours/1");time.sleep(.15)
        except HTTPError as exc:
            errors.append({"isin":key,"message":f"HTTP {exc.code}"})
            if exc.code in (401,403):auth_rejected=True;break
            if exc.code==429:break
        except Exception as exc:errors.append({"isin":key,"message":type(exc).__name__})
        cache["stocks"][key]=merge(old,added)
        if calls%50==0:save(cache)
    cache["errors"]=errors
    cache["updated_at"]=asof.isoformat()
    if cache["stocks"] or not auth_rejected:save(cache)
    report("authentication_required" if auth_rejected else "partial" if errors or calls>=budget else "ready")
    print("Hourly requests:",calls,"candidate instruments:",len(keys),"errors:",len(errors))
if __name__=="__main__":main()
