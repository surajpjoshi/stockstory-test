"""Reserve notification IDs before network delivery. Never publish secrets or recipients."""
import argparse, json, os, ssl, smtplib, urllib.request, urllib.error
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from pathlib import Path
from urllib.parse import quote
IST=timezone(timedelta(hours=5,minutes=30))
STATE=Path("data/alert_state.json")
FEED=Path("data/alert_feed.json")
STATUS=Path("data/alert_delivery.json")
OUTBOX=Path(".alert-cache/outbox.json")
SITE="https://surajpjoshi.github.io/stockstory-test/#alerts"
NAMES={1:"Monthly RSI above 70",2:"Monthly Momentum",3:"Monthly RSI / Hourly Pullback",4:"Swing High Breakout"}
# These are notification preferences only; the source feed and simulation stay intact.
ALERT_TYPES=['MONTHLY RSI CROSS', 'BUY SIGNAL', 'PAPER BUY', 'PAPER SELL', 'BREAKOUT', 'HIGH VOLUME BREAKOUT', 'RETEST', 'MULTI-TIMEFRAME BREAKOUT', 'FAILED BREAKOUT']
DEFAULT_ALERT_TYPES=[t for t in ALERT_TYPES if t!="FAILED BREAKOUT"]
def event_type(event):
    return "HIGH VOLUME BREAKOUT" if event.get("kind")=="BREAKOUT" and event.get("highVolume") else event.get("kind")
def enabled_event(event,cfg):
    types=cfg.get("notification_types",DEFAULT_ALERT_TYPES)
    if not isinstance(types,list):types=DEFAULT_ALERT_TYPES
    return event.get("strategy") in cfg.get("strategies",[]) and event_type(event) in types
def read(p, default):
    return json.loads(p.read_text()) if p.exists() else default
def write(p,v):
    p.parent.mkdir(parents=True,exist_ok=True)
    tmp=p.with_suffix(".tmp")
    tmp.write_text(json.dumps(v,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    tmp.replace(p)
def setting():
    return {"telegram":bool(os.getenv("TELEGRAM_BOT_TOKEN") and os.getenv("TELEGRAM_CHAT_ID")),
        "email":all(os.getenv(k) for k in ("ALERT_EMAIL_USER","ALERT_EMAIL_APP_PASSWORD","ALERT_EMAIL_TO"))}
def event_text(e):
    time=datetime.fromisoformat(e.get("observedAt") or e["time"]).astimezone(IST).strftime("%d %b %H:%M IST")
    kind=("HIGH VOLUME " if e.get("highVolume") and e["kind"]=="BREAKOUT" else "")+e["kind"]
    price=f" · ₹{e['price']:,.2f}" if isinstance(e.get("price"),(int,float)) else ""
    ranks=" · "+", ".join(e["ranks"]) if e.get("ranks") else ""
    return f"{e['symbol']} | {kind} | {e['frame']}{price}\n{time} · Strategy {e['strategy']}{ranks}\n{e.get('details','')}\nhttps://chartink.com/stocks-new?symbol={quote(e['symbol'],safe='')}"
def publish_state(state,configured,cfg,now):
    channels={}
    for ch in ("telegram","email"):
        records=[v for v in state["records"].values() if v["channel"]==ch]
        successes=[v["updated"] for v in records if v["status"]=="sent"]
        latest=max(records,key=lambda v:v["updated"],default={})
        channels[ch]={"configured":configured[ch],"enabled":cfg.get(ch,True),
            "status":"disabled" if not cfg.get(ch,True) else "not_configured" if not configured[ch] else latest.get("status","ready"),
            "lastSuccess":max(successes,default=None),"lastAttempt":latest.get("updated"),
            "uncertain":sum(v["status"] in ("reserved","uncertain") for v in records),
            "sent":sum(v["status"]=="sent" for v in records)}
    write(STATUS,{"schema":1,"updatedAt":now.isoformat(),"channels":channels})
def eligible(feed,now,cfg):
    if feed.get("session")!=now.date().isoformat():return []
    results=[]
    for e in feed.get("events",[]):
        t=datetime.fromisoformat(e.get("observedAt") or e["time"]).astimezone(IST)
        if t.date()!=now.date() or t>now:continue
        if e["frame"]=="hourly" and now-t>timedelta(minutes=cfg.get("hourly_max_age_minutes",180)):continue
        if enabled_event(e,cfg):results.append(e)
    return results
def prepare(now,mode,configured):
    feed=read(FEED,{});cfg=feed.get("config",{})
    state=read(STATE,{"schema":1,"records":{}})
    records=state["records"]
    # A prior reservation may have been delivered before a runner crashed. Never resend it automatically.
    for v in records.values():
        if v["status"]=="reserved":v["status"]="uncertain"
    state["records"]=records={k:v for k,v in records.items() if v["updated"]>= (now-timedelta(days=14)).isoformat()}
    out=[]
    def reserve(ch,key,subject,body):
        k=ch+":"+key;old=records.get(k)
        if old and (old["status"]!="rejected" or old.get("attempts",1)>=3):return
        records[k]={"channel":ch,"status":"reserved","updated":now.isoformat(),"attempts":(old or {}).get("attempts",0)+1}
        out.append({"channel":ch,"id":k,"subject":subject,"body":body})
    test=mode=="alert-test"
    if test:
        for ch in ("telegram","email"):
            if configured[ch]:reserve(ch,"test:"+os.getenv("GITHUB_RUN_ID",now.isoformat()),"Stock Story notification test","Stock Story test notification. This is not a trading signal.\n"+SITE)
    elif mode not in ("publish","replay") and feed.get("session")==now.date().isoformat():
        if configured["telegram"] and cfg.get("telegram",True):
            for e in eligible(feed,now,cfg):
                reserve("telegram",e["id"],"Stock Story alert","Stock Story · paper / research alert\n"+event_text(e)+"\n"+SITE)
        if configured["email"] and cfg.get("email",True) and feed.get("marketReady") and feed.get("marketAsOf")==now.date().isoformat() and now.strftime("%H:%M")>=cfg.get("email_after_ist","16:45"):
            today=[e for e in feed["events"] if e["time"][:10]==now.date().isoformat() and enabled_event(e,cfg)]
            lines=["Stock Story — daily paper-trading / research summary",now.date().isoformat()+" · IST",""]
            for n,name in NAMES.items():
                es=[e for e in today if e["strategy"]==n]
                lines.append(f"Strategy {n}: {name} — {len(es)} events; source: {feed.get('sources',{}).get(str(n),'unavailable')}")
            lines += ["","Hourly and historical coverage may be incomplete. No real orders are submitted.",""]
            lines += [event_text(e) for e in today[:200]]
            if len(today)>200:lines.append(f"{len(today)-200} additional events on website.")
            lines += ["",SITE]
            reserve("email","daily:"+now.date().isoformat(),"Stock Story daily summary · "+now.date().isoformat(),"\n\n".join(lines))
    write(OUTBOX,out);write(STATE,state);publish_state(state,configured,cfg,now)
    print("Notification reservations:",len(out))
def telegram(body):
    token=os.environ["TELEGRAM_BOT_TOKEN"];chat=os.environ["TELEGRAM_CHAT_ID"]
    # Token appears only in the HTTPS request. No request URLs or response contents are logged.
    request=urllib.request.Request("https://api.telegram.org/bot"+token+"/sendMessage",data=json.dumps({"chat_id":chat,"text":body[:3900],"disable_web_page_preview":True}).encode(),headers={"Content-Type":"application/json"},method="POST")
    try:
        with urllib.request.urlopen(request,timeout=25) as r:
            return "sent" if json.load(r).get("ok") else "rejected"
    except urllib.error.HTTPError as e:
        return "rejected" if 400<=e.code<500 else "uncertain"
    except Exception:return "uncertain"
def email(subject,body):
    msg=EmailMessage();msg["Subject"]=subject;msg["From"]=os.environ["ALERT_EMAIL_USER"];msg["To"]=os.environ["ALERT_EMAIL_TO"];msg.set_content(body)
    try:
        with smtplib.SMTP(os.getenv("ALERT_EMAIL_HOST") or "smtp.gmail.com",587,timeout=30) as server:
            server.starttls(context=ssl.create_default_context());server.login(os.environ["ALERT_EMAIL_USER"],os.environ["ALERT_EMAIL_APP_PASSWORD"])
            refused=server.send_message(msg)
            return "rejected" if refused else "sent"
    except (smtplib.SMTPAuthenticationError,smtplib.SMTPRecipientsRefused,smtplib.SMTPSenderRefused):return "rejected"
    except Exception:return "uncertain"
def send(now,configured):
    state=read(STATE,{"records":{}});cfg=read(FEED,{}).get("config",{})
    out=read(OUTBOX,[])
    # Batch Telegram notifications to minimize messages and rate limits; record each event separately.
    batches=[]
    for x in out:
        if state["records"].get(x["id"],{}).get("status")!="reserved":continue
        if x["channel"]=="telegram" and batches and batches[-1][0]["channel"]=="telegram" and sum(len(t["body"])+2 for t in batches[-1])+len(x["body"])<=3800:
            batches[-1].append(x)
        else:batches.append([x])
    for batch in batches:
        ch=batch[0]["channel"]
        try:
            result=(telegram("\n\n".join(x["body"] for x in batch)) if ch=="telegram" else email(batch[0]["subject"],batch[0]["body"])) if configured[ch] else "rejected"
        except Exception:result="uncertain"
        for x in batch:
            state["records"][x["id"]].update(status=result,updated=datetime.now(IST).isoformat())
        write(STATE,state)
        print(ch,"delivery",result,"events",len(batch))
        if ch=="telegram" and len(batches)>1:
            import time;time.sleep(1.1)
    OUTBOX.unlink(missing_ok=True);publish_state(state,configured,cfg,datetime.now(IST))
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("action",choices=["prepare","send"]);a=p.parse_args()
    now=datetime.now(IST);configured=setting()
    if a.action=="prepare":prepare(now,os.getenv("REFRESH_MODE","publish"),configured)
    else:send(now,configured)
