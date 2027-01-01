"""Validate the generated HTML payload and the 108-index data snapshot."""
from pathlib import Path
import json, re
from collections import Counter
from datetime import datetime
ROOT=Path(__file__).resolve().parent
data=json.loads((ROOT/"data/constituents.json").read_text(encoding="utf-8"))
indices=data["indices"]
assert len(indices)==108
assert Counter(i["category"] for i in indices)=={"Sectoral":34,"Thematic":51,"Broad Market":23}
assert len({i["id"] for i in indices})==108
for i in indices:
    assert i["status"] in {"verified","monthly","stale","unavailable"}
    assert i["name"] and i["page_url"].startswith("https://www.niftyindices.com/")
    if i["status"] in {"verified","monthly","stale"}:
        assert i["stocks"] and i["last_verified"]
        assert i["source_url"] and i["sha256"]
        if i["source_kind"]=="monthly_chart": assert i["source_as_of"]
        else: assert i["csv_url"]
    else:
        assert not i["stocks"] and i["last_verified"] is None
    for k in ("source_modified","last_verified","last_attempt"):
        if i.get(k):assert datetime.fromisoformat(i[k]).tzinfo is not None
    unique=set()
    for s in i["stocks"]:
        assert s["symbol"] and (s["company"] or i["source_kind"]=="monthly_chart")
        key=(s["symbol"],s["isin"],s["series"])
        assert key not in unique
        unique.add(key)
history=data.get("change_history",[])
assert isinstance(history,list)
assert len({e["event_id"] for e in history})==len(history)
if data.get("history_baseline_at"):
    assert datetime.fromisoformat(data["history_baseline_at"]).tzinfo is not None
for e in history:
    assert e["change"] in {"Added","Removed"} and e["index_id"] in {i["id"] for i in indices}
    assert e["symbol"] and datetime.fromisoformat(e["observed_at"]).tzinfo is not None
    assert e["source_kind"] in {"csv","monthly_chart"}
    if e["source_kind"]=="monthly_chart": assert e["source_as_of"]
html=(ROOT/"index.html").read_text(encoding="utf-8")
payload=re.search(r'<script id="nse-data" type="application/json">(.*?)</script>',html,re.S).group(1)
assert json.loads(payload)==data
monitor_html=(ROOT/"nse-monitor.html").read_text(encoding="utf-8")
assert json.loads(re.search(r'<script id="nse-data" type="application/json">(.*?)</script>',monitor_html,re.S).group(1))==data
print("Validated:",dict(Counter(i["status"] for i in indices)))
print("Memberships:",sum(len(i["stocks"]) for i in indices))
print("Unique securities:",len({s["isin"] or s["symbol"] for i in indices for s in i["stocks"]}))
print("Constituent change history:",len(history),"events")

prices=ROOT/"data/price_history.json"
if prices.exists():
    p=json.loads(prices.read_text(encoding="utf-8"))
    dates=p["dates"]
    assert dates==sorted(set(dates))
    for collection in ("stocks","indices"):
        for key,record in p[collection].items():
            assert len(record["closes"])==len(dates),key
            assert all(v is None or (isinstance(v,(int,float)) and v>0) for v in record["closes"]),key
    for d in dates:assert p["coverage"][d]["index"]=="ok"
    volume_dates=p.get("volume_dates",[])
    assert volume_dates==sorted(set(volume_dates)) and set(volume_dates)<=set(dates)
    for key,values in p.get("volumes",{}).items():
        assert key in p["stocks"] and len(values)==len(volume_dates),key
        assert all(v is None or (type(v) is int and 0<=v<=9007199254740991) for v in values),key
    turnover_dates=p.get("turnover_dates",[])
    assert turnover_dates==sorted(set(turnover_dates)) and set(turnover_dates)<=set(dates)
    for key,values in p.get("turnovers",{}).items():
        assert key in p["stocks"] and len(values)==len(turnover_dates),key
        assert all(v is None or (isinstance(v,(int,float)) and 0<=v<=9007199254740991) for v in values),key
    ca=p.get("corporate_actions")
    if ca:
        assert ca.get("schema")==1 and isinstance(ca.get("events"),list) and isinstance(ca.get("ranges"),dict)
        for e in ca["events"]:
            assert e.get("kind") in ("Split","Bonus","Dividend","Restructuring")
            assert isinstance(e.get("symbol"),str) and isinstance(e.get("ex_date"),str)
            assert e.get("factor") is None or isinstance(e["factor"],(int,float)) and 0.01<=e["factor"]<=100 and e["factor"]!=1
    print("Volume history:",len(volume_dates),"sessions,",len(p.get("volumes",{})),"securities")
    embedded=re.search(r'<script id="price-data" type="application/json">(.*?)</script>',html,re.S).group(1)
    assert json.loads(embedded)==p
    assert json.loads(re.search(r'<script id="price-data" type="application/json">(.*?)</script>',monitor_html,re.S).group(1))==p
    print("Price history:",len(dates),"sessions,",len(p["indices"]),"indices,",len(p["stocks"]),"securities")

# The generated Momentum data must match the separately persisted report.
report=ROOT/"data/momentum_report.json"
embedded=re.search(r'<script id="momentum-data" type="application/json">(.*?)</script>',html,re.S)
assert embedded, "Missing Momentum report payload"
mr=json.loads(embedded.group(1))
if report.exists():
    assert mr==json.loads(report.read_text(encoding="utf-8"))
    for mode in ("backtest","paper"):
        portfolios=mr["sections"][mode]
        assert len(portfolios)==4
        assert len({(p["universe"],p["variant"]) for p in portfolios})==4
        for p in portfolios:
            assert len(p["holdings"])<=5
            for t in p["trades"]:
                assert t["qty"]>0 and t["price"]>0 and t["date"]>t["signal"]
                assert t["action"] in ("BUY","SELL")
            for m in p["months"]:
                assert len(m["holdings"])<=5
                assert m["cash"] is None or m["cash"]>=0
                if m["status"]=="unavailable":assert not m["trades"]
    print("Momentum report validated:",mr.get("stock_sessions",0),"equity archive sessions")

# Published Strategy 3 report must match the derived report, never raw candles.
pb_path=ROOT/"data"/"pullback_report.json"
pb_embedded=re.search(r'<script id="pullback-data" type="application/json">(.*?)</script>',html,re.S)
assert pb_embedded, "Missing Strategy 3 report"
pb=json.loads(pb_embedded.group(1))
if pb_path.exists():
    assert pb==json.loads(pb_path.read_text(encoding="utf-8"))
    assert pb.get("schema")==1
    for stock in pb["rows"]:
        for event in stock["events"]:
            if event["type"]=="BUY SIGNAL":
                assert event["rsi"]>event["previousRSI"] and event["setupTime"]<event["time"]
        for t in stock["trades"]:
            assert t["signal"]<=t["entry"]<t["exit"] and t["price"]>0 and t["exitPrice"]>0
        if pb.get("scenario_version",0)>=3:
            scenario=stock["scenario"]
            assert scenario["version"]==3
            points=scenario["trailEvents"]
            for point in points:
                assert len(point)==5 and isinstance(point[0],str) and point[1]>0
                assert point[2] is None or 0<=point[2]<=100
                assert (point[3] is None and point[4] is None) or (point[3]>=point[0] and point[4]>0)
            for c in scenario["candidates"]:
                refs=c["trail"]
                assert all(type(i)==int and 0<=i<len(points) for i in refs)
                times=[points[i][0] for i in refs]
                assert times==sorted(set(times))
                if c["entry"] is None:assert not refs
    print("Strategy 3 report validated:",pb["covered"],"stocks with hourly candles; replay version",pb.get("scenario_version",1))

# Stock Analysis derived metrics must match the embedded report.
sa_embedded=re.search(r'<script id="stock-analysis-data" type="application/json">(.*?)</script>',html,re.S)
assert sa_embedded, "Missing Stock Analysis report"
sa=json.loads(sa_embedded.group(1))
assert sa.get("schema")==1 and isinstance(sa.get("rows"),dict)
sa_path=ROOT/"data"/"stock_analysis_report.json"
if sa_path.exists():
    assert sa==json.loads(sa_path.read_text(encoding="utf-8"))
    assert len(sa["rows"])==sa["planned"]
print("Stock Analysis report validated:",len(sa["rows"]),"unique ranked leaders")

# Strategy 4 is a lazily loaded, derived event report, not the private raw candles.
bo_path=ROOT/"data"/"breakout_report.json"
if bo_path.exists():
    assert bo_path.stat().st_size<90_000_000
    bo=json.loads(bo_path.read_text(encoding="utf-8"))
    assert bo["schema"]==1 and isinstance(bo["rows"],dict)
    def validate_frame(frame,f):
        assert frame in ("hourly","daily","weekly","monthly")
        for e in f["events"]:
            assert e["pivot"]<e["time"] and e["price"]>e["level"]>0
            assert 0<=e["entry"]<len(f["entries"])
            assert f["entries"][e["entry"]]["time"]==e["time"]
            assert e["volume"] is None or e["volume"]>=0
            assert e["avg"] is None or e["avg"]>0
            if e["retest"]:assert e["retest"]>e["time"]
            if e["fail"]:assert e["fail"][0]>e["time"]
        for entry in f["entries"]:
            if entry["open"]:assert entry["open"][0]>=entry["time"] and entry["open"][1]>0
            for x in entry["frontier"]:
                assert x[0]>=entry["time"] and x[1]>0
                if x[2]:assert x[2]>=x[0] and x[3]>0
        for variant,ids in f["variants"].items():
            assert re.fullmatch(r"(?:[1-9]|10)\|(?:0|0\.5|1)",variant)
            assert len(ids)==len(set(ids)) and all(type(i)==int and 0<=i<len(f["events"]) for i in ids)
    for key in bo["rows"]:assert re.fullmatch(r"IN[A-Z0-9]{10}",key)
    if bo.get("format")=="sharded":
        seen=set()
        for shard in bo["shards"]:
            assert re.fullmatch(r"data/breakout_shards/(hourly|daily|weekly|monthly)-\d{3}\.json",shard["path"])
            sp=ROOT/shard["path"];assert sp.stat().st_size==shard["bytes"]<85_000_000
            payload=json.loads(sp.read_text(encoding="utf-8"));frame=shard["frame"]
            assert payload["schema"]==1 and payload["frame"]==frame and set(payload["rows"])==set(shard["keys"])
            for key,f in payload["rows"].items():
                assert (key,frame) not in seen;seen.add((key,frame))
                assert bo["rows"][key]["frames"][frame]["mark"]==f["mark"]
                validate_frame(frame,f)
        assert seen=={(key,frame) for key,r in bo["rows"].items() for frame in r["frames"]}
    else:
        for key,row in bo["rows"].items():
            for frame,f in row["frames"].items():validate_frame(frame,f)
    print("Swing Breakout validated:",len(bo["rows"]),"planned or historical leaders",bo["state"])
