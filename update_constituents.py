#!/usr/bin/env python3
"""Download official NIFTY index constituents; no API key required."""
from __future__ import annotations
import argparse, csv, email.utils, io, json, re, sys, time, hashlib, os
from contextlib import contextmanager
from constituent_history import append_history
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import quote, urljoin, urlparse, urlunparse
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
BASE = "https://www.niftyindices.com"
CATALOG = ROOT / "catalog.json"
DATA = ROOT / "data" / "constituents.json"
CATEGORIES = {"sectoral-indices": "Sectoral", "thematic-indices": "Thematic", "broad-based-indices": "Broad Market"}
EXPECTED = {"Sectoral": 34, "Thematic": 51, "Broad Market": 23}
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; NSE-Index-Monitor/1.0)", "Accept": "*/*"}
def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")
def clean(s):
    return " ".join(str(s or "").split())
def safe_url(url):
    p = urlparse(url)
    if p.scheme != "https" or p.hostname not in {"niftyindices.com", "www.niftyindices.com", "liveindexsa.niftyindices.com"}:
        raise ValueError(f"Not an authorized NSE Indices URL: {url}")
    # Some official download links contain an unescaped space. Encode the path.
    return urlunparse(p._replace(path=quote(p.path, safe="/%:@!$&'()*+,;=-._~")))
def fetch(url, attempts=2):
    url = safe_url(url)
    for attempt in range(attempts):
        try:
            with urlopen(Request(url, headers=HEADERS), timeout=25) as r:
                safe_url(r.geturl())
                b = r.read(15_000_001)
                if len(b) > 15_000_000: raise ValueError("Response too large")
                return b, r.headers.get("Last-Modified"), r.geturl()
        except Exception:
            if attempt + 1 == attempts: raise
            time.sleep(1.5 * (attempt + 1))
def parse_modified(value):
    try:
        return email.utils.parsedate_to_datetime(value).astimezone(timezone.utc).isoformat(timespec="seconds") if value else None
    except (ValueError, TypeError, OverflowError):
        return None
class Links(HTMLParser):
    def __init__(self):
        super().__init__(); self.links=[]; self.current=None
    def handle_starttag(self, tag, attrs):
        if tag == "a": self.current=[dict(attrs), ""]
    def handle_data(self, data):
        if self.current is not None: self.current[1] += data
    def handle_endtag(self, tag):
        if tag=="a" and self.current is not None:
            self.links.append((self.current[0], clean(self.current[1]))); self.current=None
def links(html):
    p=Links(); p.feed(html.decode("utf-8","replace") if isinstance(html,bytes) else html); return p.links
def title_name(s):
    if s.upper()!=s:return s
    s=s.title()
    for word in ["Nifty","Nifty100","Nifty50","Nifty500","Nifty1000","Fmcg","It","Nbfc","Psu","Cpse","Pse","Mnc","Esg","Ipo","Sme","Fpi","Ai","Ev","Maatr","Reits","Invits"]:
        if word.lower().startswith("nifty"): continue
        s=re.sub(r"\b"+word+r"\b", {"Reits":"REITs","Invits":"InvITs"}.get(word,word.upper()),s)
    return s.replace("Midcap","Midcap").replace("Midsmall","MidSmall")
def discover_catalog(html):
    found = {}
    for attrs,label in links(html):
        href=attrs.get("href","")
        m=re.match(r"^/indices/equity/(sectoral-indices|thematic-indices|broad-based-indices)/([^?#]+)$",href,re.I)
        if m and label:
            cat=CATEGORIES[m[1].lower()]
            key=m[1].lower()+"/"+m[2].lower()
            found[key]={"id":key,"name":title_name(label),"category":cat,"page_url":urljoin(BASE,href)}
    # The public thematic menu currently uses a broken GUID link for this index.
    ah="thematic-indices/nifty500-ahimsa"
    found.setdefault(ah,{"id":ah,"name":"Nifty500 Ahimsa","category":"Thematic","page_url":BASE+"/indices/equity/"+ah})
    counts={c:sum(x["category"]==c for x in found.values()) for c in EXPECTED}
    if counts!=EXPECTED:raise ValueError(f"NSE index catalog changed: {counts}; expected {EXPECTED}. Review before changing the monitoring universe.")
    return sorted(found.values(),key=lambda r:(list(EXPECTED).index(r["category"]),r["name"].casefold()))
def discover_source(page_url):
    body,_,_=fetch(page_url)
    candidates=[]
    for a,label in links(body):
        href=a.get("href","")
        if not href:continue
        target=urljoin(page_url,href)
        try:target=safe_url(target)
        except ValueError:continue
        if ".csv" in urlparse(target).path.lower() and ("constituent" in label.lower() or "indexconstituent" in target.lower()):
            candidates.append(target)
    if candidates:return "csv",candidates[0]
    # The official detail page exposes a sector-distribution chart for some indices
    # without a public constituent CSV. Its public JSONP file is a month-end snapshot.
    html=body.decode("utf-8","replace")
    m=re.search(r'<[^>]+id=["\']selectedindexdetail["\'][^>]*>([^<]+)</',html,re.I)
    if m and "Sectoral Distribution" in html:
        from html import unescape
        name=clean(unescape(m.group(1))).upper()
        url="https://liveindexsa.niftyindices.com/jsonfiles/Sector/SectorialIndexData"+quote(name,safe="")+"_Sector.js"
        return "monthly_chart",safe_url(url)
    raise ValueError("No public constituent CSV or sector distribution chart found on official index page")
def norm(s):return re.sub(r"[^a-z0-9]","",str(s or "").lower())
def parse_csv(body):
    try: text=body.decode("utf-8-sig")
    except UnicodeDecodeError: text=body.decode("cp1252")
    reader=csv.DictReader(io.StringIO(text))
    fields={norm(k):k for k in (reader.fieldnames or [])}
    symbol=fields.get("symbol") or fields.get("ticker")
    company=fields.get("companyname") or fields.get("company") or fields.get("name")
    if not symbol or not company:raise ValueError("CSV missing expected Symbol / Company Name fields")
    def val(row,*keys):
        return next((clean(row.get(fields[key])) for key in keys if key in fields),"")
    out=[]; seen=set()
    for row in reader:
        s=clean(row.get(symbol)); c=clean(row.get(company))
        if not s and not c:continue
        if not s or not c:raise ValueError("Incomplete constituent row")
        item={"symbol":s,"company":c,"industry":val(row,"industry","sector"),"series":val(row,"series"),"isin":val(row,"isincode","isin")}
        key=(s,item["series"],item["isin"])
        if key in seen:continue
        seen.add(key);out.append(item)
    if not out:raise ValueError("Empty constituent CSV")
    return sorted(out,key=lambda v:v["symbol"].casefold())
def parse_monthly_chart(body):
    # Parse data only; never execute the JSONP wrapper.
    text=body.decode("utf-8-sig").strip().rstrip(";")
    m=re.fullmatch(r"modelDataAvailable\s*\((.*)\)",text,re.S)
    if not m:raise ValueError("Unexpected sector-distribution source format")
    cleaned=re.sub(r",\s*([}\]])",r"\1",m.group(1))
    payload,end=json.JSONDecoder().raw_decode(cleaned)
    if cleaned[end:].strip() and not cleaned[end:].lstrip().startswith(","):
        raise ValueError("Unexpected trailing sector chart data")
    def label(s):
        match=re.fullmatch(r"(.+?)\s+[-+]?\d+(?:\.\d+)?%",clean(s))
        if not match:raise ValueError("Unexpected sector chart label")
        return match.group(1)
    stocks=[];dates=set();seen=set()
    for sector in payload.get("groups",[]):
        industry=label(sector["label"])
        for item in sector.get("groups",[]):
            symbol=label(item["label"])
            date=datetime.strptime(item["date"],"%d-%m-%Y").date().isoformat()
            if symbol in seen:raise ValueError("Duplicate symbol in sector-distribution chart")
            seen.add(symbol);dates.add(date)
            stocks.append({"symbol":symbol,"company":"","industry":industry,"series":"","isin":""})
    if not stocks or len(dates)!=1:raise ValueError("Incomplete or mixed-date sector-distribution chart")
    return sorted(stocks,key=lambda s:s["symbol"].casefold()),dates.pop()
def enrich_monthly(ordered):
    master={}
    for i in ordered:
        if i.get("source_kind")=="csv":
            for stock in i["stocks"]:
                if stock["isin"]:
                    master.setdefault(stock["symbol"],{})[stock["isin"]]=stock
    # Enrich only exact, unambiguous symbol matches from the verified CSVs.
    for i in ordered:
        if i.get("source_kind")=="monthly_chart":
            for s in i["stocks"]:
                options=master.get(s["symbol"],{})
                if len(options)==1:
                    match=next(iter(options.values()))
                    s.update({k:match[k] for k in ("company","series","isin")})
def atomic_json(path,value):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix(path.suffix+".tmp")
    tmp.write_text(json.dumps(value,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    tmp.replace(path)
def render(snapshot):
    """Render both frontends from the same authoritative JSON snapshots."""
    data=json.dumps(snapshot,ensure_ascii=False,separators=(",",":")).replace("<","\\u003c").replace("\u2028","\\u2028").replace("\u2029","\\u2029")
    prices=ROOT/"data"/"price_history.json"
    payload=prices.read_text(encoding="utf-8") if prices.exists() else '{"dates":[],"coverage":{},"indices":{},"stocks":{},"generated_at":null}'
    payload=payload.replace("<","\\u003c").replace("\u2028","\\u2028").replace("\u2029","\\u2029")
    for template_name,output_name in (("index.template.html","index.html"),("nse-monitor.template.html","nse-monitor.html")):
        template=ROOT/template_name
        if not template.exists():continue
        source=template.read_text(encoding="utf-8").replace("__CORPORATE_ACTIONS_ENGINE__",(ROOT/"corporate_actions_engine.js").read_text(encoding="utf-8"))
        if template_name=="index.template.html":
            report=ROOT/"data"/"momentum_report.json"
            momentum=report.read_text(encoding="utf-8") if report.exists() else '{"schema":1,"sections":{"backtest":[],"paper":[]},"preview":{},"limitations":[]}'
            momentum=momentum.replace("<","\\u003c").replace("\u2028","\\u2028").replace("\u2029","\\u2029")
            source=source.replace("__MOMENTUM_DATA__",momentum)
            pullback_path=ROOT/"data"/"pullback_report.json"
            pullback=pullback_path.read_text(encoding="utf-8") if pullback_path.exists() else '{"schema":1,"state":"needs_token","rows":[]}'
            pullback=pullback.replace("<","\\u003c").replace("\u2028","\\u2028").replace("\u2029","\\u2029")
            source=source.replace("__PULLBACK_DATA__",pullback)
            analysis_path=ROOT/"data"/"stock_analysis_report.json"
            analysis=analysis_path.read_text(encoding="utf-8") if analysis_path.exists() else '{"schema":1,"state":"unavailable","rows":{}}'
            analysis=analysis.replace("<","\\u003c").replace("\u2028","\\u2028").replace("\u2029","\\u2029")
            source=source.replace("__STOCK_ANALYSIS_DATA__",analysis)
            # The same public receipt is available in the page if a status-file fetch fails.
            try:
                receipt=json.loads((ROOT/"data"/"update_status.json").read_text(encoding="utf-8"))
                if not isinstance(receipt,dict) or receipt.get("schema")!=1:receipt=None
            except (OSError,ValueError):receipt=None
            receipt_json=json.dumps(receipt,ensure_ascii=True,separators=(",",":")).replace("<","\\u003c")
            source=source.replace("__STOCKSTORY_ENGINE__",(ROOT/"corporate_actions_engine.js").read_text(encoding="utf-8")+"\n"+(ROOT/"stockstory_engine.js").read_text(encoding="utf-8")+"\n"+(ROOT/"pullback_engine.js").read_text(encoding="utf-8")+"\n"+(ROOT/"stock_analysis_engine.js").read_text(encoding="utf-8")+"\n"+(ROOT/"breakout_engine.js").read_text(encoding="utf-8")+"\n"+(ROOT/"data_health_engine.js").read_text(encoding="utf-8")+"\n"+(ROOT/"portfolio_lab.js").read_text(encoding="utf-8")+"\n"+(ROOT/"signal_analytics.js").read_text(encoding="utf-8")+"\n"+(ROOT/"breadth_engine.js").read_text(encoding="utf-8")+"\n"+(ROOT/"research_engine.js").read_text(encoding="utf-8")+"\n"+(ROOT/"master_screener.js").read_text(encoding="utf-8")).replace("__STOCKSTORY_UI__","window.StockStoryHealthReceipt="+receipt_json+";\n"+(ROOT/"stockstory_ui.js").read_text(encoding="utf-8").replace("/* __RESEARCH_UI__ */",(ROOT/"research_ui.js").read_text(encoding="utf-8")).replace("/* __SUITE_UI__ */",(ROOT/"suite_ui.js").read_text(encoding="utf-8")))
        output=ROOT/output_name
        tmp=output.with_suffix(".html.tmp")
        tmp.write_text(source.replace("__NSE_EMBEDDED_DATA__",data).replace("__NSE_PRICE_DATA__",payload),encoding="utf-8")
        tmp.replace(output)
def sync_one(entry,prev):
    attempted=now(); csv_url=prev.get("csv_url")
    try:
        kind="csv"; as_of=None
        if csv_url:
            try:body,modified,download_url=fetch(csv_url,attempts=1); stocks=parse_csv(body)
            except Exception:
                kind,source=discover_source(entry["page_url"]);body,modified,download_url=fetch(source)
                if kind=="csv": stocks=parse_csv(body)
                else:stocks,as_of=parse_monthly_chart(body)
        else:
            kind,source=discover_source(entry["page_url"]);body,modified,download_url=fetch(source)
            if kind=="csv":stocks=parse_csv(body)
            else:stocks,as_of=parse_monthly_chart(body)
        if prev.get("source_kind")=="csv" and kind=="monthly_chart":
            raise ValueError("Previously verified CSV is no longer published; retained instead of substituting older monthly chart data")
        if kind=="monthly_chart" and prev.get("source_kind")==kind and prev.get("source_as_of") and as_of < prev["source_as_of"]:
            raise ValueError("Older NSE month-end snapshot received; retained previous list")
        source_modified=parse_modified(modified)
        if kind=="csv" and prev.get("source_kind")==kind and source_modified and prev.get("source_modified") and source_modified < prev["source_modified"] and hashlib.sha256(body).hexdigest()!=prev.get("sha256"):
            raise ValueError("Older NSE source file received; retained previous list")
        if prev.get("stocks") and len(stocks)<len(prev["stocks"])*0.4:
            raise ValueError("Unexpectedly large drop in constituents; previous list retained for review")
        return {**entry,"csv_url":download_url if kind=="csv" else None,"source_url":download_url,"source_kind":kind,
                "source_as_of":as_of,"source_modified":parse_modified(modified),"last_verified":now(),"last_attempt":attempted,
                "status":"verified" if kind=="csv" else "monthly","stocks":stocks,"sha256":hashlib.sha256(body).hexdigest(),"error":None}
    except Exception as exc:
        return {**entry,"csv_url":csv_url,"source_url":prev.get("source_url") or csv_url,"source_kind":prev.get("source_kind") or ("csv" if csv_url else None),
                "source_as_of":prev.get("source_as_of"),"source_modified":prev.get("source_modified"),"last_verified":prev.get("last_verified"),
                "last_attempt":attempted,"status":"stale" if prev.get("stocks") else "unavailable","stocks":prev.get("stocks",[]),
                "sha256":prev.get("sha256"),"error":clean(str(exc))[:300]}
@contextmanager
def update_lock():
    """One writer per project on Windows/Linux/macOS; OS releases the lock on exit."""
    lock=ROOT/".nse-update.lock"
    with lock.open("a+b") as f:
        if lock.stat().st_size==0:
            f.write(b"0");f.flush()
        f.seek(0)
        try:
            if os.name=="nt":
                import msvcrt
                msvcrt.locking(f.fileno(),msvcrt.LK_NBLCK,1)
            else:
                import fcntl
                fcntl.flock(f.fileno(),fcntl.LOCK_EX|fcntl.LOCK_NB)
        except OSError:
            print("Another NSE update is already running in this project folder.",flush=True)
            raise SystemExit(3)
        try: yield
        finally:
            f.seek(0)
            if os.name=="nt":
                import msvcrt
                msvcrt.locking(f.fileno(),msvcrt.LK_UNLCK,1)
            else:
                import fcntl
                fcntl.flock(f.fileno(),fcntl.LOCK_UN)

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--workers",type=int,default=5,choices=range(1,9))
    ap.add_argument("--render-only",action="store_true")
    ap.add_argument("--refresh-catalog",action="store_true")
    ap.add_argument("--retry-unavailable",action="store_true",help="Only retry unavailable/stale indices")
    a=ap.parse_args()
    with update_lock():
        run_update(a)

def run_update(a):
    if a.render_only:
        render(json.loads(DATA.read_text(encoding="utf-8")));return
    if a.refresh_catalog or not CATALOG.exists():
        raw,_,_=fetch(BASE+"/indices/equity/sectoral-indices")
        atomic_json(CATALOG,discover_catalog(raw))
    entries=json.loads(CATALOG.read_text(encoding="utf-8"))
    old=json.loads(DATA.read_text(encoding="utf-8")) if DATA.exists() else {}
    previous={x["id"]:x for x in old.get("indices",[])}
    result={}
    if a.retry_unavailable:
        result={i:p for i,p in previous.items() if p.get("status") in {"verified","monthly"}}
    start=now()
    pending=[x for x in entries if x["id"] not in result]
    print(f"Refreshing {len(pending)} indices (universe {len(entries)})",flush=True)
    with ThreadPoolExecutor(max_workers=a.workers) as pool:
        futures={pool.submit(sync_one,x,previous.get(x["id"],{})):x for x in pending}
        for n,f in enumerate(as_completed(futures),1):
            row=f.result();result[row["id"]]=row
            print(f"[{n}/{len(pending)}] {row['name']}: {row['status']} ({len(row['stocks'])})"+(f" — {row['error']}" if row["error"] else ""),flush=True)
    ordered=[result[x["id"]] for x in entries]
    for row in ordered:
        # Migrate existing snapshots created before chart-source support.
        if row.get("csv_url") and not row.get("source_kind"):
            row.update({"source_kind":"csv","source_url":row["csv_url"],"source_as_of":None})
    enrich_monthly(ordered)
    generated=now()
    history,baseline,new_events=append_history(old,ordered,generated)
    snapshot={"schema_version":3,"source":"NSE Indices Limited","source_url":BASE,"started_at":start,"generated_at":generated,"indices":ordered,
              "history_baseline_at":baseline,"change_history":history}
    atomic_json(DATA,snapshot);render(snapshot)
    print("RESULT", {status:sum(i["status"]==status for i in ordered) for status in ["verified","monthly","stale","unavailable"]},flush=True)
    print("Constituent memberships:",sum(len(i["stocks"]) for i in ordered),flush=True)
    print("CHANGES",f"{sum(e['change']=='Added' for e in new_events)} added, {sum(e['change']=='Removed' for e in new_events)} removed; {len(history)} historical events",flush=True)
    if any(i["status"] in {"stale","unavailable"} for i in ordered):sys.exit(2)
if __name__=="__main__":main()
