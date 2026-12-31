"""Choose one serialized refresh pipeline. No external credentials needed."""
import json,os,re
from datetime import datetime,time,timedelta,timezone
from pathlib import Path
IST=timezone(timedelta(hours=5,minutes=30))
HOURS=("10:20","11:20","12:20","13:20","14:20","15:20","15:35")
DAILY_SLOTS=("16:45","17:15","18:00","19:00","20:00","21:00")
DAILY_CRONS={"15 11 * * 1-5":"16:45","35 11 * * 1-5":"16:45","45 11 * * 1-5":"17:15","30 12 * * 1-5":"18:00","30 13 * * 1-5":"19:00","30 14 * * 1-5":"20:00","30 15 * * 1-5":"21:00"}
MODES=("auto","daily","hourly","strategy","analysis","publish","full","replay","breakout","alert-test")
def select_mode(event,mode,schedule,message):
    if mode not in MODES:raise ValueError("Unsupported refresh mode")
    if mode!="auto":return mode
    if event=="schedule":return "daily" if schedule in DAILY_CRONS else "hourly"
    if event=="push":
        if "[backfill-rsi]" in message:return "full"
        if "[trailing-report]" in message:return "replay"
        if "[swing-breakout]" in message:return "breakout"
        if "[pages-only]" in message:return "analysis" if "[stock-analysis]" in message else "publish"
    return "full"
def scheduled_slot(now,mode,schedule=""):
    choices=(DAILY_CRONS[schedule],) if mode=="daily" and schedule in DAILY_CRONS else DAILY_SLOTS if mode=="daily" else HOURS
    dates=[now.date(),now.date()-timedelta(days=1),now.date()-timedelta(days=2),now.date()-timedelta(days=3)]
    possible=[datetime.combine(d,time.fromisoformat(t),IST) for d in dates if d.weekday()<5 for t in choices]
    past=[d for d in possible if d<=now]
    return max(past).strftime("%Y-%m-%dT%H:%M") if past else ""
def plan(event,mode,schedule,message,slot,historical,now,prior):
    mode=select_mode(event,mode,schedule,message)
    if slot:
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}",slot):raise ValueError("Slot must be YYYY-MM-DDTHH:MM IST")
        t=datetime.fromisoformat(slot).replace(tzinfo=IST)
        if t>now+timedelta(minutes=2):raise ValueError("Scheduled slot is in the future")
        if mode in ("daily","hourly"):
            valid=DAILY_SLOTS if mode=="daily" else HOURS
            if t.weekday()>=5 or slot[-5:] not in valid:raise ValueError("Unexpected market slot")
    elif event=="schedule":slot=scheduled_slot(now,mode,schedule)
    else:slot=""
    key=mode+"|"+slot if slot else ""
    # A later successful data refresh also covers an earlier requested slot.
    old=prior.get("slots",{})
    # Daily readiness is evidence-based and can be satisfied by an earlier
    # scheduled slot OR a successful manual/full refresh of the same session.
    entries=[prior.get("last",{}),*old.values()]
    eod_done=mode=="daily" and slot and any(v.get("eod_ready") is True and v.get("nse_as_of")==slot[:10] for v in entries)
    duplicate=bool(eod_done or (key and mode=="hourly" and any(k.startswith(mode+"|") and k>=key and v.get("state")=="ready" for k,v in old.items())))
    # One collection per evening retry slot. The next timed slot gets a fresh
    # attempt, even if a provider returned HTTP success but stale market data.
    if key and mode=="daily" and slot[-5:]!="16:45" and key in old:duplicate=True
    d=mode in ("daily","full") and not duplicate
    h=mode in ("daily","full","hourly") and not duplicate
    s=(h or mode in ("strategy","replay")) and not duplicate
    a=(mode in ("daily","full","hourly","analysis")) and not duplicate
    return {"mode":mode,"slot":slot,"key":key,"duplicate":duplicate,"daily":d,"hourly":h,"strategy":s,"momentum":s and mode not in ("hourly","replay"),"analysis":a,"breakout":(a or mode in ("strategy","breakout")) and not duplicate,"historical":h and historical,"resume":h and mode!="hourly","publish":True,"final_daily":bool(mode=="daily" and slot and slot[-5:]=="21:00" and not duplicate)}
def main():
    p=Path("data/update_status.json");prior=json.loads(p.read_text()) if p.exists() else {}
    result=plan(os.getenv("EVENT_NAME","workflow_dispatch"),os.getenv("REQUEST_MODE","auto") or "auto",os.getenv("EVENT_SCHEDULE",""),os.getenv("COMMIT_MESSAGE",""),os.getenv("REQUEST_SLOT",""),os.getenv("HISTORICAL","false")=="true",datetime.now(IST),prior)
    print("REFRESH PLAN",json.dumps(result))
    with open(os.environ["GITHUB_OUTPUT"],"a") as f:
        for k,v in result.items():f.write(f"{k}={str(v).lower() if isinstance(v,bool) else v}\n")
if __name__=="__main__":main()
