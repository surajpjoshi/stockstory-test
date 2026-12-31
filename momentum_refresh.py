#!/usr/bin/env python3
"""Refresh separate NSE momentum inputs, persist paper signals, generate report.

One immutable cache per verified NSE market date; failed dates remain retryable.
Uses exchange EOD files only, never places trades, never substitutes close for open.
"""
from __future__ import annotations
import argparse,csv,gzip,io,json,math,os,sys,zipfile
from concurrent.futures import ThreadPoolExecutor,as_completed
from datetime import date,datetime,timedelta
from pathlib import Path
from update_prices import ARCHIVE, get_file,close_value,SERIES_PRIORITY,IST,normal
from update_constituents import ROOT,atomic_json,now,render,update_lock
DATA=ROOT/"data"
from momentum_engine import build_report,days,valid

CACHE=DATA/"momentum_market.json.gz"
PAPER=DATA/"momentum_paper.json"
REPORT=DATA/"momentum_report.json"
INDEX_START="2024-02-01"
STOCK_START="2024-06-01"
LEGACY_END=date(2024,7,7)

def load_json(path,default):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default

def load_cache():
    if not CACHE.exists():return {"schema":1,"index":{},"closed":[],"quotes":{}}
    with gzip.open(CACHE,"rt",encoding="utf-8") as f:return json.load(f)

def save_cache(cache):
    CACHE.parent.mkdir(parents=True,exist_ok=True)
    tmp=CACHE.with_suffix(".tmp")
    with open(tmp,"wb") as f:
        with gzip.GzipFile(fileobj=f,mode="wb",mtime=0,compresslevel=3) as gz:
            with io.TextIOWrapper(gz,encoding="utf-8") as txt:json.dump(cache,txt,separators=(",",":"),ensure_ascii=False,allow_nan=False)
    tmp.replace(CACHE)

def nonnegative(v):
    try:
        n=float(str(v).replace(",",""))
        return round(n,2) if math.isfinite(n) and n>=0 else None
    except (ValueError,TypeError):return None

def payload_csv(raw):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        files=[x for x in z.infolist() if x.filename.lower().endswith(".csv") and not x.is_dir()]
        if len(files)!=1 or files[0].file_size>30_000_000:raise ValueError("Unexpected NSE equity archive")
        return z.read(files[0]).decode("utf-8-sig",errors="replace")

def parse_stock_file(raw,day,legacy=False):
    reader=csv.DictReader(io.StringIO(payload_csv(raw)))
    if legacy:
        keys=("TIMESTAMP","ISIN","SERIES","OPEN","CLOSE","TOTTRDVAL")
    else:
        keys=("TradDt","ISIN","SctySrs","OpnPric","ClsPric","TtlTrfVal")
    if not set(keys).issubset(reader.fieldnames or []):raise ValueError("Expected actual opening price and turnover fields not present")
    dt,isin,series,op,cl,tv=keys;chosen={}
    for r in reader:
        stamp=(r.get(dt) or "").strip()
        try:actual=datetime.strptime(stamp,"%d-%b-%Y").date() if legacy else date.fromisoformat(stamp)
        except ValueError:raise ValueError("Invalid bhavcopy trade date")
        if actual!=day:raise ValueError("Bhavcopy trade date mismatch")
        k=(r.get(isin) or "").strip().upper();s=(r.get(series) or "").strip().upper()
        if not k or s not in SERIES_PRIORITY:continue
        opening=close_value(r.get(op));closing=close_value(r.get(cl));value=nonnegative(r.get(tv))
        if closing is None:continue
        priority=SERIES_PRIORITY[s]
        if k in chosen and chosen[k][0]<=priority:continue
        chosen[k]=(priority,[opening,closing,value])
    records={k:v[1] for k,v in chosen.items()}
    if sum(v[0] is not None and v[2] is not None for v in records.values())<100:
        raise ValueError("Too few verified NSE equity open/turnover records")
    return records

def parse_nifty(raw,day):
    reader=csv.DictReader(io.StringIO(raw.decode("utf-8-sig",errors="replace")))
    for r in reader:
        if normal(r.get("Index Name",""))!="nifty50":continue
        sd=(r.get("Index Date") or "").strip()
        actual=None
        for fmt in ("%d-%m-%Y","%d-%b-%Y","%Y-%m-%d"):
            try:actual=datetime.strptime(sd,fmt).date();break
            except ValueError:pass
        if actual!=day:raise ValueError("Nifty index report date mismatch")
        value=close_value(r.get("Closing Index Value"))
        if value is not None:return value
    raise ValueError("Nifty 50 closing index unavailable")

def fetch_one(d,known_index,need_stocks):
    day=date.fromisoformat(d);idx=known_index;quotes=None
    if idx is None:
        try:
            raw=get_file(ARCHIVE+"/content/indices/ind_close_all_"+day.strftime("%d%m%Y")+".csv")
            if raw is None:return d,None,None,"closed",None
            idx=parse_nifty(raw,day)
        except Exception as exc:return d,None,None,"error",str(exc)[:180]
    if need_stocks:
        try:
            legacy=day<=LEGACY_END
            if legacy:
                mon=day.strftime("%b").upper()
                url=ARCHIVE+f"/content/historical/EQUITIES/{day.year}/{mon}/cm{day.day:02d}{mon}{day.year}bhav.csv.zip"
            else:url=ARCHIVE+"/content/cm/BhavCopy_NSE_CM_0_0_0_"+day.strftime("%Y%m%d")+"_F_0000.csv.zip"
            raw=get_file(url)
            if raw is None:raise ValueError("Equity bhavcopy not published / unavailable")
            quotes=parse_stock_file(raw,day,legacy)
        except Exception as exc:return d,idx,None,"stock_error",str(exc)[:180]
    return d,idx,quotes,"verified",None

def refresh(workers):
    snapshot=load_json(DATA/"constituents.json",{"indices":[]})
    history=load_json(DATA/"price_history.json",{"dates":[],"coverage":{},"indices":{}})
    cache=load_cache();paper=load_json(PAPER,{"members":{},"signals":{}})
    idx=cache["index"];quotes=cache["quotes"];closed=set(cache["closed"])
    nifty=next((i["id"] for i in snapshot["indices"] if i.get("name","").casefold()=="nifty 50"),None)
    hidx=history.get("indices",{}).get(nifty,{}).get("closes",[])
    hdates=history.get("dates",[])
    for d,v in zip(hdates,hidx):
        if d>=INDEX_START and valid(v):idx[d]=v;closed.discard(d)
    for d,c in history.get("coverage",{}).items():
        if d>=INDEX_START and c.get("index")=="missing" and d not in idx:closed.add(d)
    # Only collect through the latest published main price snapshot (never
    # host clock/future dates). Cache keeps prior successful data indefinitely.
    end=hdates[-1] if hdates else max(idx,default=None)
    if not end:
        report=build_report(cache,snapshot,paper,now(),history);atomic_json(REPORT,report);render(snapshot);return 2
    pending=[]
    for d in days(INDEX_START,end):
        if d in closed and d not in idx:continue
        need=d>=STOCK_START and d not in quotes
        if d not in idx or need:pending.append((d,idx.get(d),need))
    # Older warm-up first so any partial archive can still produce the
    # earliest verified portion of the 2025–2026 backtest.
    print(f"Momentum: refreshing {len(pending)} NSE market dates (one-time backfill, then incremental)",flush=True)
    failed=[]
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures=[pool.submit(fetch_one,*item) for item in pending]
        for n,f in enumerate(as_completed(futures),1):
            d,v,stock,status,error=f.result()
            if valid(v):idx[d]=v;closed.discard(d)
            elif status=="closed":closed.add(d)
            if stock is not None:quotes[d]=stock
            if error:failed.append({"date":d,"status":status,"error":error})
            if error or n%25==0 or n==len(futures):print(f"Momentum [{n}/{len(futures)}] {d}: {status}"+(" — "+error if error else ""),flush=True)
            if n%100==0:
                cache["closed"]=sorted(closed);save_cache(cache)
    cache["closed"]=sorted(closed);save_cache(cache)
    # Index-only verified history remains useful even if some stocks failed.
    report=build_report(cache,snapshot,paper,now(),history)
    report["archive_errors"]=sorted(failed,key=lambda r:r["date"])
    report["archive_pending"]=len(failed)
    atomic_json(PAPER,paper);atomic_json(REPORT,report);render(snapshot)
    print("MOMENTUM RESULT",len(idx),"index sessions;",len(quotes),"equity sessions;",len(failed),"unavailable archive requests",flush=True)
    for section,portfolios in report["sections"].items():
        for p in portfolios:print(section,p["universe"],p["variant"],p["status"],p["summary"].get("as_of"),p["warning"],flush=True)
    return 2 if failed else 0

def main():
    p=argparse.ArgumentParser();p.add_argument("--workers",type=int,choices=range(1,9),default=5);args=p.parse_args()
    with update_lock():return refresh(args.workers)
if __name__=="__main__":sys.exit(main())
