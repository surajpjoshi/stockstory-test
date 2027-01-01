#!/usr/bin/env python3
"""Download official NSE end-of-day index and stock closes into a compact history."""
from __future__ import annotations
import argparse, calendar, csv, hashlib, io, json, math, re, sys, time, zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from urllib.parse import urlparse
from update_constituents import ROOT, DATA, CATALOG, atomic_json, now, render, update_lock

PRICE_DATA=ROOT/"data"/"price_history.json"
ARCHIVE="https://nsearchives.nseindia.com"
IST=timezone(timedelta(hours=5,minutes=30))
SERIES_PRIORITY={v:i for i,v in enumerate(("EQ","BE","BZ","SM","ST","IV","RR"))}
ALIASES={"niftyhealthcare":"niftyhealthcareindex","niftyoilandgas":"niftyoilgas",
         "niftynoncyclicalconsumerindex":"niftynoncyclicalconsumer",
         "nifty500multicapindiamanufaturing503020":"nifty500multicapindiamanufacturing503020"}
def normal(s):return re.sub(r"[^a-z0-9]","",str(s or "").lower())
def report_name(s):
    name=normal(s)
    return ALIASES.get(name,name)
def iso(d):return d.isoformat()
def get_file(url):
    for attempt in range(2):
        try:
            with urlopen(Request(url,headers={"User-Agent":"Mozilla/5.0 (compatible; NSE-Index-Monitor/2.0)","Accept":"*/*"}),timeout=25) as r:
                if urlparse(r.geturl()).hostname!="nsearchives.nseindia.com":raise ValueError("Unexpected archive redirect")
                data=r.read(30_000_001)
                if len(data)>30_000_000:raise ValueError("Archive response too large")
                return data
        except HTTPError as exc:
            if exc.code in (404,410):return None
            if attempt:raise
        except Exception:
            if attempt:raise
        time.sleep(1.5)
def close_value(v):
    try:
        f=float(str(v).replace(",",""))
        return round(f,6) if math.isfinite(f) and f>0 else None
    except (TypeError,ValueError):return None
def turnover_value(v):
    try:
        n=float(str(v).replace(",",""))
        return round(n,2) if math.isfinite(n) and 0<=n<=9007199254740991 else None
    except (TypeError,ValueError):return None
def volume_value(v):
    # UDiFF TtlTradgVol is the number of shares/units traded, not turnover.
    s=str(v if v is not None else "").strip().replace(",","")
    if not re.fullmatch(r"[0-9]+(?:\.0+)?",s):return None
    n=int(s.split(".")[0])
    return n if n<=9007199254740991 else None
def parse_index_report(raw,day,catalog):
    text=raw.decode("utf-8-sig",errors="replace")
    reader=csv.DictReader(io.StringIO(text))
    required={"Index Name","Index Date","Closing Index Value"}
    if not required.issubset(reader.fieldnames or []):raise ValueError("Unexpected index report format")
    mapped={report_name(i["name"]):i["id"] for i in catalog}
    closes={}
    for r in reader:
        key=report_name(r.get("Index Name"))
        if key not in mapped:continue
        date_text=(r.get("Index Date") or "").strip()
        if date_text:
            actual=None
            for fmt in ("%d-%m-%Y","%d-%b-%Y","%Y-%m-%d","%d/%m/%Y"):
                try:actual=datetime.strptime(date_text,fmt).date();break
                except ValueError:pass
            if actual!=day:raise ValueError("Index report date mismatch")
        value=close_value(r.get("Closing Index Value"))
        if value is not None:closes[mapped[key]]=value
    if len(closes)<10:raise ValueError("Index report contains too few recognized monitored indices")
    return closes
def parse_bhavcopy(raw,day,extra_series=(),include_ohlc=False):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        files=[x for x in z.infolist() if x.filename.lower().endswith(".csv") and not x.is_dir()]
        if len(files)!=1 or files[0].file_size>30_000_000:raise ValueError("Unexpected Bhavcopy archive")
        content=z.read(files[0]).decode("utf-8-sig",errors="replace")
    reader=csv.DictReader(io.StringIO(content));required={"TradDt","ISIN","TckrSymb","SctySrs","ClsPric","FinInstrmNm"}
    if not required.issubset(reader.fieldnames or []):raise ValueError("Unexpected NSE UDiFF bhavcopy format")
    permitted=set(SERIES_PRIORITY)|set(extra_series)
    selected={}
    for r in reader:
        if (r.get("TradDt") or "").strip()!=day.isoformat():raise ValueError("Bhavcopy trade date mismatch")
        series=(r.get("SctySrs") or "").strip().upper()
        if series not in permitted:continue
        symbol=(r.get("TckrSymb") or "").strip().upper()
        isin=(r.get("ISIN") or "").strip().upper()
        value=close_value(r.get("ClsPric"))
        if not symbol or value is None:continue
        key=isin or "SYMBOL:"+symbol
        rank=SERIES_PRIORITY.get(series,99)
        existing=selected.get(key)
        if existing and existing[0]<=rank:continue
        selected[key]=(rank,{"symbol":symbol,"isin":isin,"series":series,"company":(r.get("FinInstrmNm") or "").strip(),"close":value,"volume":volume_value(r.get("TtlTradgVol")),"turnover":turnover_value(r.get("TtlTrfVal"))})
        if include_ohlc:
            selected[key][1].update(open=close_value(r.get("OpnPric")),high=close_value(r.get("HghPric")),low=close_value(r.get("LwPric")))
    if len(selected)<100:raise ValueError("Bhavcopy has too few eligible securities")
    return {k:v[1] for k,v in selected.items()}
def fetch_day(day,catalog,extra_series):
    d=iso(day);result={"date":d,"index":"missing","stocks":"not_checked","indices":{},"securities":{},"error":""}
    try:
        a=get_file(ARCHIVE+"/content/indices/ind_close_all_"+day.strftime("%d%m%Y")+".csv")
        if a is None:return result
        result["indices"]=parse_index_report(a,day,catalog);result["index"]="ok"
    except Exception as exc:
        result["index"]="error";result["error"]=str(exc)[:200];return result
    try:
        b=get_file(ARCHIVE+"/content/cm/BhavCopy_NSE_CM_0_0_0_"+day.strftime("%Y%m%d")+"_F_0000.csv.zip")
        if b is None:
            result["stocks"]="missing";return result
        result["securities"]=parse_bhavcopy(b,day,extra_series);result["stocks"]="ok"
    except Exception as exc:
        result["stocks"]="error";result["error"]=str(exc)[:200]
    return result
def blank_history():
    return {"schema_version":1,"source":"Official NSE daily index reports and CM UDiFF Bhavcopy","generated_at":None,"dates":[],"coverage":{},"indices":{},"stocks":{},"volume_dates":[],"volumes":{}}
def merge(history,results):
    old_dates=history.get("dates",[])
    new_dates=sorted(set(old_dates)|{r["date"] for r in results if r["index"]=="ok"})
    lookup={d:j for j,d in enumerate(new_dates)}
    old_positions=[lookup[d] for d in old_dates]
    for collection in ("indices","stocks"):
        records=history.setdefault(collection,{})
        if new_dates!=old_dates:
            for record in records.values():
                prev=record.get("closes",[]);arr=[None]*len(new_dates)
                for pos,v in zip(old_positions,prev):arr[pos]=v
                record["closes"]=arr
    history["dates"]=new_dates
    # Store quantity histories on their own compact session axis. Existing
    # price-only archives keep all their original closing prices.
    old_volume_dates=history.get("volume_dates",[])
    volume_dates=sorted(set(old_volume_dates)|{r["date"] for r in results if r["index"]=="ok" and any(v.get("volume") is not None for v in r["securities"].values())})
    volume_lookup={d:i for i,d in enumerate(volume_dates)}
    volumes=history.setdefault("volumes",{})
    if volume_dates!=old_volume_dates:
        old_volume_positions=[volume_lookup[d] for d in old_volume_dates]
        for key,prev in volumes.items():
            arr=[None]*len(volume_dates)
            for pos,v in zip(old_volume_positions,prev):arr[pos]=v
            volumes[key]=arr
    history["volume_dates"]=volume_dates
    # Recent actual traded value in rupees, independent of quantity history.
    old_turnover_dates=history.get("turnover_dates",[])
    cutoff=(date.fromisoformat(new_dates[-1])-timedelta(days=60)).isoformat() if new_dates else ""
    turnover_dates=sorted(d for d in set(old_turnover_dates)|{r["date"] for r in results if r["index"]=="ok" and any(v.get("turnover") is not None for v in r["securities"].values())} if d>=cutoff)
    turnover_lookup={d:i for i,d in enumerate(turnover_dates)}
    turnovers=history.setdefault("turnovers",{})
    if turnover_dates!=old_turnover_dates:
        for key,prev in list(turnovers.items()):
            arr=[None]*len(turnover_dates)
            for d,v in zip(old_turnover_dates,prev):
                if d in turnover_lookup:arr[turnover_lookup[d]]=v
            if any(v is not None for v in arr):turnovers[key]=arr
            else:del turnovers[key]
    history["turnover_dates"]=turnover_dates
    for r in results:
        d=r["date"];previous=history["coverage"].get(d,{})
        # Old successfully downloaded prices must survive a subsequent partial/failure.
        coverage={"index":r["index"],"stocks":r["stocks"],"checked_at":now(),"error":r["error"]}
        for field in ("index","stocks"):
            if previous.get(field)=="ok" and coverage[field]!="ok":coverage[field]="ok"
        valid_quantities=sum(v.get("volume") is not None for v in r["securities"].values())
        coverage["volume"]="ok" if r["index"]=="ok" and r["stocks"]=="ok" and valid_quantities>=100 else previous.get("volume","missing")
        coverage["turnover"]="ok" if r["index"]=="ok" and r["stocks"]=="ok" and sum(v.get("turnover") is not None for v in r["securities"].values())>=100 else previous.get("turnover","missing")
        history["coverage"][d]=coverage
        if r["index"]!="ok":continue
        pos=lookup[d]
        for key,value in r["indices"].items():
            history["indices"].setdefault(key,{"closes":[None]*len(new_dates)})["closes"][pos]=value
        for key,entry in r["securities"].items():
            rec=history["stocks"].setdefault(key,{"closes":[None]*len(new_dates),"aliases":[],"last_date":""})
            rec["closes"][pos]=entry["close"]
            if entry["symbol"] not in rec["aliases"]:rec["aliases"].append(entry["symbol"])
            if entry.get("volume") is not None:
                volumes.setdefault(key,[None]*len(volume_dates))[volume_lookup[d]]=entry["volume"]
            if d in turnover_lookup and entry.get("turnover") is not None:
                turnovers.setdefault(key,[None]*len(turnover_dates))[turnover_lookup[d]]=entry["turnover"]
            if d>=rec["last_date"]:
                rec.update({k:v for k,v in entry.items() if k not in ("close","volume","turnover")});rec["last_date"]=d
    history["generated_at"]=now()
    return history
def month_shift(day,n):
    y,m=day.year,day.month-n;y+=(m-1)//12;m=(m-1)%12+1
    return date(y,m,min(day.day,calendar.monthrange(y,m)[1]))
def seed_dates(end):
    # Prioritize the most recent trading week and calendar comparison boundaries.
    targets=[end,month_shift(end,1),month_shift(end,3),month_shift(end,6),month_shift(end,12),date(end.year-1,12,31)]
    return sorted({t-timedelta(days=i) for t in targets for i in range(14 if t==end else 5)})
def run(args):
    catalog=json.loads(CATALOG.read_text(encoding="utf-8"))
    snapshot=json.loads(DATA.read_text(encoding="utf-8"))
    series={s["series"] for i in snapshot["indices"] for s in i["stocks"] if s.get("series")}
    current=datetime.now(IST)
    end=date.fromisoformat(args.end) if args.end else current.date()-(timedelta(days=1) if current.hour<16 else timedelta(0))
    start=date.fromisoformat(args.start) if args.start else end-timedelta(days=args.lookback_days)
    if start>end:raise ValueError("Start date must not be after end date")
    history=json.loads(PRICE_DATA.read_text(encoding="utf-8")) if PRICE_DATA.exists() else blank_history()
    candidates=seed_dates(end) if args.seed else [start+timedelta(days=k) for k in range((end-start).days+1)]
    # Latest boundary dates first; then recent history, then the rest.
    priority=set(seed_dates(end))
    candidates=sorted([d for d in candidates if start<=d<=end],key=lambda d:(d not in priority,-d.toordinal()))
    pending=[]
    for d in candidates:
        status=history["coverage"].get(iso(d),{})
        # Re-read recent previously verified bhavcopies once to seed volume.
        # Do not re-download the entire price history merely for volume.
        need_volume=d>=end-timedelta(days=60) and (status.get("volume")!="ok" or status.get("turnover")!="ok")
        if status.get("index")=="ok" and status.get("stocks")=="ok" and not need_volume:continue
        if status.get("index")=="missing" and d<end-timedelta(days=10) and not args.retry_missing:continue
        pending.append(d)
    print(f"Refreshing {len(pending)} market dates (NSE price history)",flush=True)
    results=[]
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures={pool.submit(fetch_day,d,catalog,series):d for d in pending}
        for n,f in enumerate(as_completed(futures),1):
            r=f.result();results.append(r)
            print(f"[{n}/{len(pending)}] {r['date']}: index={r['index']} ({len(r['indices'])}), stocks={r['stocks']} ({len(r['securities'])})"+(" — "+r["error"] if r["error"] else ""),flush=True)
            # Checkpoint verified daily data periodically, independent from the page.
            if len(results)>=20:
                history=merge(history,results);atomic_json(PRICE_DATA,history);results=[]
    if results:history=merge(history,results)
    if not history["generated_at"]:history["generated_at"]=now()
    from corporate_actions import refresh as refresh_corporate_actions
    refresh_corporate_actions(history,today=current.date())
    atomic_json(PRICE_DATA,history);render(snapshot)
    print("PRICE RESULT",len(history["dates"]),"market sessions;",len(history["indices"]),"indices;",len(history["stocks"]),"securities;",len(history.get("volume_dates",[])),"volume sessions",flush=True)
    errors=[d for d,c in history["coverage"].items() if start.isoformat()<=d<=end.isoformat() and (c["index"]=="error" or (c["index"]=="ok" and c["stocks"]!="ok"))]
    if errors:print("Incomplete price dates:",", ".join(sorted(errors)),flush=True);sys.exit(2)
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--lookback-days",type=int,default=800)
    p.add_argument("--start")
    p.add_argument("--end")
    p.add_argument("--workers",type=int,default=5,choices=range(1,9))
    p.add_argument("--seed",action="store_true",help="Only download comparison boundary dates for an initial preview")
    p.add_argument("--retry-missing",action="store_true",help="Recheck older dates with unpublished index reports")
    args=p.parse_args()
    if args.lookback_days<1: p.error("lookback days must be positive")
    with update_lock():run(args)
if __name__=="__main__":main()
