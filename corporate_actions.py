#!/usr/bin/env python3
"""Best-effort official NSE corporate-filings ingestion. Never alter raw quotes.

Use the NSE corporate-filings export as evidence, not a guessed price ratio.
The public web endpoint is not a guaranteed API; a validated CSV can be imported
when unavailable. A failed request preserves all old events and coverage.
"""
from __future__ import annotations
import argparse,csv,io,json,re,urllib.request,urllib.parse,http.cookiejar
from datetime import date,datetime,timedelta
from copy import deepcopy
from pathlib import Path
from update_constituents import atomic_json,now,ROOT,update_lock

NSE="https://www.nseindia.in"
NSE_HOSTS={"www.nseindia.in","www.nseindia.com"}
PAGE=NSE+"/companies-listing/corporate-filings-actions"
ENDPOINT=NSE+"/api/corporates-corporateActions"
PRICE=ROOT/"data"/"price_history.json"
FIELDS={"symbol","purpose","exdate"}
def norm(v):return re.sub(r"[^a-z0-9]","",str(v or "").lower())
def parsedate(v):
    for fmt in ("%Y-%m-%d","%d-%b-%Y","%d-%m-%Y","%d/%m/%Y"):
        try:return datetime.strptime(str(v).strip(),fmt).date()
        except ValueError:pass
    return None
def classify(purpose):
    t=purpose.lower()
    # Combined capital restructurings cannot be resolved by a single factor.
    bonus=bool(re.search(r"\bbonus\b",t))
    split=bool(re.search(r"\b(?:split|sub[ -]?division|consolidation)\b",t))
    complex_=bool(re.search(r"\b(?:rights?|de[ -]?merger|merger|amalgamation|restructur\w*|capital reduction)\b",t))
    if complex_ or bonus and split:return "Restructuring",None
    if bonus:
        ratios=re.findall(r"(\d+)\s*:\s*(\d+)",t)
        if len(set(ratios))==1:
            a,b=map(int,ratios[0])
            if a>0 and b>0 and 1<(a+b)/b<=100:return "Bonus",(a+b)/b
        return "Bonus",None
    if split:
        # Explicit old-to-new face values eliminate ambiguous split ratios.
        m=re.search(r"\bfrom\s*(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)\s*(?:/-)?\s*(?:(?:each|per\s+(?:equity\s+)?share)\s*)?to\s*(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)",t)
        if m:
            a,b=map(float,m.groups())
            if a>0 and b>0 and .01<=a/b<=100 and a!=b:return "Split",a/b
        return "Split",None
    if "dividend" in t:return "Dividend",None
    return "Other",None
def parse_rows(rows,source,start=None,end=None):
    if not isinstance(rows,list):raise ValueError("Not a row list")
    result={}
    for r in rows:
        if not isinstance(r,dict):raise ValueError("Invalid corporate-action row")
        m={norm(k):str(v or "").strip() for k,v in r.items()}
        if "symbol" not in m or not any(k in m for k in ("subject","purpose")) or "exdate" not in m:
            raise ValueError("Corporate-action fields missing")
        sym=m["symbol"].upper();purpose=m.get("subject") or m.get("purpose") or "";d=parsedate(m["exdate"])
        if not d or not re.fullmatch(r"[A-Z0-9][A-Z0-9&._-]{0,39}",sym) or not purpose:continue
        if (start and d<start) or (end and d>end):continue
        series=m.get("series","").upper()
        if series and series not in {"EQ","BE","BZ","SM","ST","IV","RR"}:continue
        isin=m.get("isin","").upper()
        if not re.fullmatch(r"IN[A-Z0-9]{10}",isin):isin=""
        kind,factor=classify(purpose)
        if kind=="Other":continue
        key=(sym,d.isoformat(),kind,purpose.casefold())
        result[key]={"symbol":sym,"isin":isin,"ex_date":d.isoformat(),"kind":kind,"factor":factor,"purpose":purpose[:300],"source":source}
    return list(result.values())
def parse_csv(text):
    reader=csv.DictReader(io.StringIO(text.lstrip("\ufeff")))
    if not FIELDS.issubset({norm(k) for k in reader.fieldnames or []}):raise ValueError("Expected NSE CSV columns Symbol, Purpose, Ex-Date")
    return parse_rows(list(reader),"NSE CSV import")
def merge_events(old,new):
    # Duplicate exports and overlapping downloads must never compound ratios.
    items={}
    for e in [*old,*new]:
        k=(e["symbol"],e["ex_date"],e["kind"],e["purpose"].casefold())
        if k not in items or e.get("isin"):items[k]=e
    return sorted(items.values(),key=lambda e:(e["ex_date"],e["symbol"],e["kind"],e["purpose"]))
class EmptyFilingsError(ValueError):
    """No recognizable filing evidence for this interval."""
def check_nse_url(url):
    parsed=urllib.parse.urlparse(url)
    if parsed.scheme!="https" or parsed.hostname not in NSE_HOSTS:
        raise ValueError("Unexpected NSE redirect")
def source_error(exc):
    # Only controlled diagnostics; never include response body, cookies or URLs.
    if isinstance(exc,urllib.error.HTTPError):return "HTTP "+str(exc.code)
    if type(exc) in (ValueError,EmptyFilingsError):return type(exc).__name__+": "+str(exc)[:160]
    if isinstance(exc,json.JSONDecodeError):return "Invalid NSE JSON response"
    return type(exc).__name__
def request_rows(start,end,opener):
    params=urllib.parse.urlencode({"index":"equities","from_date":start.strftime("%d-%m-%Y"),"to_date":end.strftime("%d-%m-%Y")})
    req=urllib.request.Request(ENDPOINT+"?"+params,headers={"User-Agent":"Mozilla/5.0","Accept":"application/json","Referer":PAGE})
    with opener.open(req,timeout=12) as res:
        check_nse_url(res.geturl())
        payload=res.read(12_000_001)
        if len(payload)>12_000_000:raise ValueError("NSE response too large")
        rows=json.loads(payload)
    # Empty replies cannot distinguish an unannounced/blocked dataset from no actions.
    if isinstance(rows,dict) and rows.get("data")==[] and str(rows.get("msg","")).strip().lower()=="no data found":
        raise EmptyFilingsError("No verified corporate-action response")
    if not isinstance(rows,list):raise ValueError("Unexpected corporate-action JSON schema")
    if not rows:raise EmptyFilingsError("No verified corporate-action response")
    events=parse_rows(rows,"NSE corporate filings",start,end)
    if not events:raise EmptyFilingsError("No recognizable capital/dividend actions in requested interval")
    return events
def refresh(history,fetcher=None,today=None):
    dates=history.get("dates",[])
    if not dates:return history
    latest=date.fromisoformat(dates[-1]);today=today or datetime.now().date()
    # Include the momentum backtest warm-up (2024) and near-term ex-dates.
    start=min(date.fromisoformat(dates[0]),date(2024,6,1))
    old=deepcopy(history.get("corporate_actions") or {})
    events=old.get("events",[]);ranges=old.get("ranges",{})
    recent=max(start,latest-timedelta(days=45));future=max(latest,today)+timedelta(days=14)
    jobs=[(recent,future,"recent")]
    cursor=start
    while cursor<recent:
        right=min(recent-timedelta(days=1),date(cursor.year,12,31))
        k=cursor.isoformat()+"_"+right.isoformat()
        # The tail year grows with time; re-download only if its existing
        # successful range does not cover the requested historical interval.
        covered=any(v.get("state")=="ok" and v.get("start","")<=str(cursor) and v.get("end","")>=str(right) for v in ranges.values())
        if not covered:jobs.append((cursor,right,k))
        cursor=right+timedelta(days=1)
    errors=[];success=0
    try:
        if fetcher is None:
            opener=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
            with opener.open(urllib.request.Request(PAGE,headers={"User-Agent":"Mozilla/5.0","Accept":"text/html"}),timeout=12) as res:
                check_nse_url(res.geturl())
                res.read(1024)
            fetcher=lambda a,b:request_rows(a,b,opener)
        for a,b,k in jobs[:5]:
            try:
                incoming=fetcher(a,b)
                if not isinstance(incoming,list) or not incoming:raise EmptyFilingsError("Empty response not verified")
                events=merge_events(events,incoming)
                ranges[k]={"start":str(a),"end":str(b),"state":"ok","checked_at":now()}
                success+=1
            except Exception as exc:
                errors.append(source_error(exc))
                # Do not erase a prior successful range when a retry fails.
                if k not in ranges:ranges[k]={"start":str(a),"end":str(b),"state":"unavailable","checked_at":now()}
                if k=="recent" and not isinstance(exc,EmptyFilingsError):break
                if isinstance(exc,urllib.error.HTTPError) and exc.code in (401,403,429):break
    except Exception as exc:errors.append(source_error(exc))
    state="ready" if success==len(jobs) else "partial" if events else "unavailable"
    history["corporate_actions"]={"schema":1,"source":PAGE,"state":state,"last_attempt":now(),"last_success":now() if success else old.get("last_success"),"ranges":ranges,"events":events,"errors":errors}
    print("CORPORATE ACTIONS",state,len(events),"events",success,"ranges fetched","; ".join(errors),flush=True)
    return history
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--csv",type=Path,help="Import official NSE corporate-filings CSV; does not claim full date coverage");a=p.parse_args()
    with update_lock():
        h=json.loads(PRICE.read_text(encoding="utf-8"))
        if a.csv:
            events=parse_csv(a.csv.read_text(encoding="utf-8-sig"));m=h.setdefault("corporate_actions",{"schema":1,"source":PAGE,"state":"partial","ranges":{},"events":[]})
            m["events"]=merge_events(m.get("events",[]),events);m["last_import"]=now();print("Imported",len(events),"official filing rows")
        else:refresh(h)
        atomic_json(PRICE,h)
if __name__=="__main__":main()
