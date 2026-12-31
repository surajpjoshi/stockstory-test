"""Publish compact data-freshness and stage metadata; never publish credentials."""
import json,os
from datetime import datetime,timedelta,timezone
from pathlib import Path
ROOT=Path("data"); IST=timezone(timedelta(hours=5,minutes=30))
def read(name,default):
    p=ROOT/name
    return json.loads(p.read_text()) if p.exists() else default
def stage_history(old,entry):
    """Keep last attempted/successful time per stage even after slots roll off.
    Stage success describes the job exit status, not data freshness.
    """
    records={}
    def consider(stage,record):
        if not isinstance(record,dict) or record.get("outcome") not in ("success","failure","cancelled","timed_out"):return
        try:when=datetime.fromisoformat(record.get("at",""));when.timestamp()
        except (ValueError,TypeError,OverflowError):return
        if when.tzinfo is None:return
        item=records.setdefault(stage,{})
        for kind in ("attempt","success") if record["outcome"]=="success" else ("attempt",):
            previous=item.get(kind)
            if not previous or when>=datetime.fromisoformat(previous["at"]):
                item[kind]={k:record.get(k) for k in ("outcome","at","slot","mode","run_id","event")}
    for stage,history in old.get("stage_history",{}).items():
        if isinstance(history,dict):
            consider(stage,history.get("success"));consider(stage,history.get("attempt"))
    for receipt in [*old.get("slots",{}).values(),old.get("last"),entry]:
        if not isinstance(receipt,dict):continue
        for stage,outcome in receipt.get("stages",{}).items():
            consider(stage,{"outcome":outcome,"at":receipt.get("generated_at"),"slot":receipt.get("slot"),"mode":receipt.get("mode"),"run_id":receipt.get("run_id"),"event":receipt.get("event")})
    return records
def status():
    old=read("update_status.json",{"schema":1,"slots":{}})
    mode=os.getenv("REFRESH_MODE","unknown");slot=os.getenv("REFRESH_SLOT","");key=os.getenv("REFRESH_KEY","")
    if os.getenv("DUPLICATE")=="true":
        print("Slot already processed; retaining refresh status and republishing if needed.");return
    h=read("price_history.json",{});dates=h.get("dates",[]);coverage=h.get("coverage",{})
    latest=next((d for d in reversed(dates) if coverage.get(d,{}).get("stocks")=="ok" and coverage.get(d,{}).get("index")=="ok"),None)
    pb=read("pullback_report.json",{});sa=read("stock_analysis_report.json",{});rows=list(sa.get("rows",{}).values())
    stamps=[r.get("hourly",{}).get("asOf") for r in rows if isinstance(r.get("hourly"),dict) and r["hourly"].get("asOf")]
    last=max(stamps,default=None)
    stages={s:os.getenv(s.upper()+"_OUTCOME","skipped") for s in ("constituents","constituents_retry","prices","hourly","strategy","momentum","analysis","breakout")}
    issues=[]
    for s,v in stages.items():
        if v=="failure" and not (s=="constituents" and stages["constituents_retry"]=="success"):issues.append(s+" failed")
    if mode in ("hourly","daily","full","analysis"):
        if sa.get("state")!="ready":issues.append("Stock Analysis: "+str(sa.get("state","missing")))
        if pb.get("state") in ("needs_token","authentication_required"):issues.append("Strategy hourly token unavailable")
        if pb.get("errors"):issues.append("Strategy hourly source reported errors")
    bo=read("breakout_report.json",{})
    if mode=="breakout" and stages["breakout"]=="success" and bo.get("state")!="ready":issues.append("Swing Breakout: "+str(bo.get("state","missing")))
    freshness=bo.get("freshness",{});daily=freshness.get("daily",{})
    complete=bool(latest and bo.get("asOf")==latest and daily.get("expected")==latest and isinstance(daily.get("total"),int) and daily.get("current")==daily.get("total"))
    for frame in ("weekly","monthly"):
        f=freshness.get(frame,{})
        if f.get("expected") and f.get("current")!=f.get("total"):complete=False
    if stages["breakout"]=="failure":complete=False
    if mode in ("daily","full","breakout") and not complete:issues.append("Breakout daily/closed-period candles not current")
    required=None;current=0
    if slot and mode in ("daily","hourly"):
        t=datetime.fromisoformat(slot).replace(tzinfo=IST)
        if mode=="daily":
            if latest!=slot[:10]:issues.append("NSE close not yet current")
            required=t.replace(hour=15,minute=30)
        else:required=t-timedelta(minutes=5)
        for stamp in stamps:
            try:
                if datetime.fromisoformat(stamp)>=required:current+=1
            except ValueError:pass
        if not rows or current<len(rows):issues.append("Hourly candle coverage incomplete")
    eod_ready=bool(complete and latest==datetime.now(IST).date().isoformat())
    entry={"eod_ready":eod_ready,"breakout_freshness":freshness,"mode":mode,"slot":slot or None,"state":"partial" if issues else "ready","issues":issues,"generated_at":datetime.now(IST).isoformat(),"nse_as_of":latest,"strategy_hourly_as_of":pb.get("hourly_as_of"),"strategy_state":pb.get("state"),"analysis_hourly_as_of":last,"analysis_state":sa.get("state"),"analysis_planned":len(rows),"breakout_state":bo.get("state"),"breakout_generated_at":bo.get("generatedAt"),"breakout_coverage":bo.get("coverage"),"hourly_current":current if required else None,"expected_hourly":required.isoformat() if required else None,"stages":stages,"run_id":os.getenv("GITHUB_RUN_ID"),"event":os.getenv("GITHUB_EVENT_NAME")}
    slots=old.get("slots",{})
    if key:
        slots[key]=entry
        slots=dict(sorted(slots.items(),key=lambda kv:kv[0].split("|")[-1])[-48:])
    out={"schema":1,"last":entry,"slots":slots,"stage_history":stage_history(old,entry)}
    p=ROOT/"update_status.json";tmp=p.with_suffix(".tmp");tmp.write_text(json.dumps(out,separators=(",",":")));tmp.replace(p)
    print("REFRESH STATUS",json.dumps(entry))
if __name__=="__main__":status()
