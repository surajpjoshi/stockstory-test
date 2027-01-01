"""Reserve notification IDs before network delivery. Never publish secrets or recipients."""
import argparse, json, os, ssl, smtplib, urllib.request, urllib.error, uuid
from alert_images import Archive, render_card, eligible_followup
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
    frames=cfg.get("notification_frames")
    per_strategy=cfg.get("strategy_notification_types",{})
    specific=per_strategy.get(str(event.get("strategy"))) if isinstance(per_strategy,dict) else None
    return (event.get("strategy") in cfg.get("strategies",[]) and event_type(event) in types
            and (not isinstance(frames,list) or event.get("frame") in frames)
            and (not isinstance(specific,list) or event_type(event) in specific))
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
    state["records"]=records={k:v for k,v in records.items() if v["updated"]>= (now-timedelta(days=95 if k.startswith("email:periodic:") else 60 if v.get("tracked_event") or k.startswith("telegram:outcome:") else 14)).isoformat()}
    out=[]
    photo_limit=max(0,min(30,int(cfg.get("telegram_photo_limit",10)))) if cfg.get("telegram_chart_cards",True) else 0
    photos=0
    followup_sessions=max(0,min(30,int(cfg.get("telegram_followup_sessions",7))))
    def reserve(ch,key,subject,body,event=None,outcome=None,track=False,photo_test=False):
        nonlocal photos
        k=ch+":"+key;old=records.get(k)
        if old and (old["status"]!="rejected" or old.get("attempts",1)>=3):return False
        records[k]={"channel":ch,"status":"reserved","updated":now.isoformat(),"attempts":(old or {}).get("attempts",0)+1}
        item={"channel":ch,"id":k,"subject":subject,"body":body}
        if ch=="telegram" and track and event and eligible_followup(event):
            records[k]["tracked_event"]=dict(event)
        if ch=="telegram" and photos<photo_limit and (event or photo_test):
            photos+=1;item.update(chart=True,event=event,outcome=outcome,photo_test=photo_test)
        out.append(item)
        return True
    # Operational notice only, independent of trading-alert type preferences.
    # The same delivery ledger suppresses duplicate alerts on recurring runners.
    if mode=="daily" and os.getenv("FINAL_DAILY_RETRY")=="true" and configured["telegram"] and cfg.get("telegram",True):
        update=read(Path("data/update_status.json"),{}).get("last",{})
        day=now.date().isoformat();slot=day+"T21:00"
        if update.get("slot")==slot and not update.get("eod_ready"):
            reasons=[str(x) for x in update.get("issues",[]) if "NSE" in str(x) or "Breakout" in str(x) or "prices failed" in str(x) or "breakout failed" in str(x)]
            last=update.get("nse_as_of") or "unavailable"
            reserve("telegram","refresh-status:"+day,"Stock Story data refresh delayed",f"Stock Story · Data refresh delayed\n{day} · final 21:00 IST retry completed\nLatest verified NSE close: {last}\n"+"; ".join(reasons or ["Current NSE or breakout candles not verified"])+"\nA market holiday or provider delay may be the cause. No missing candle is assumed.\n"+SITE)
    test=mode=="alert-test"
    if test:
        for ch in ("telegram","email"):
            if configured[ch]:reserve(ch,"test:"+os.getenv("GITHUB_RUN_ID",now.isoformat()),"Stock Story notification test","Stock Story test notification. This is not a trading signal.\n"+SITE,photo_test=ch=="telegram")
    elif mode not in ("publish","replay") and feed.get("session")==now.date().isoformat():
        if configured["telegram"] and cfg.get("telegram",True):
            for e in eligible(feed,now,cfg):
                reserve("telegram",e["id"],"Stock Story alert","Stock Story · paper / research alert\n"+event_text(e)+"\n"+SITE,event=e,track=True)
        if configured["telegram"] and cfg.get("telegram",True) and followup_sessions and feed.get("marketReady") and feed.get("marketAsOf")==now.date().isoformat() and now.strftime("%H:%M")>=cfg.get("email_after_ist","16:45"):
            try:
                archive=Archive()
                tracked=[(key,v["tracked_event"]) for key,v in records.items() if v.get("channel")=="telegram" and v.get("status")=="sent" and v.get("tracked_event") and enabled_event(v["tracked_event"],cfg)]
                grouped={}
                for key,e in tracked:
                    g=(e.get("strategy"),event_type(e),e.get("frame"),e["time"][:10])
                    group=grouped.setdefault(g,{})
                    symbol=e.get("stockKey") or e.get("symbol")
                    if symbol not in group or e["time"]<group[symbol]["time"]:group[symbol]=e
                for key,e in tracked:
                    outcome=archive.outcome(e,followup_sessions)
                    if not outcome:continue
                    g=(e.get("strategy"),event_type(e),e.get("frame"),e["time"][:10]);sample=list(grouped[g].values())
                    measured=[o for event in sample if (o:=archive.outcome(event,followup_sessions)) is not None]
                    winners=sum(o["returnPct"]>0 for o in measured)
                    outcome["group"]=f"Same-day delivered cohort: {winners}/{len(measured)} stocks up; {len(measured)}/{len(sample)} measured"
                    body=(f"Stock Story · Before → After\n{e['symbol']} | {event_type(e)} | {e['frame']}\n"
                          f"Alert {e['time'][:10]} · NSE close {outcome['asOf']}\n"
                          f"₹{e['price']:,.2f} → ₹{outcome['close']:,.2f} · {outcome['returnPct']:+.2f}% in {followup_sessions} subsequent sessions\n"
                          f"{outcome['group']}.\nRaw price movement, not paper-trade P&L or a forecast. Corporate actions can affect raw prices.\n"
                          f"https://chartink.com/stocks-new?symbol={quote(e['symbol'],safe='')}\n{SITE}")
                    reserve("telegram",f"outcome:{followup_sessions}:{e['id']}","Stock Story follow-up",body,event=e,outcome=outcome)
            except Exception as exc:
                # Missing analytics cannot block today's normal stock alerts.
                print("Follow-up evaluation unavailable:",type(exc).__name__)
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
            # Optional period summary, first fresh close after calendar period
            # completion. Existing daily/Telegram behavior is unchanged.
            if cfg.get("periodic_email") is True:
                report=read(Path("data/research_report.json"),{})
                if report.get("asOf")==now.date().isoformat():
                    for r in report.get("rows",[]):
                        if r.get("label") not in ("Previous completed week","Previous completed month"):continue
                        if not str(r.get("coverage","")).startswith("Verified index window"):continue
                        period=r["label"]+" "+r["from"]+" to "+r["to"]
                        def p(v):return f"{v:+.2f}%" if isinstance(v,(int,float)) else "unavailable"
                        body=(f"Stock Story · {period}\nNifty 50: {p(r.get('nifty50'))}\nNifty 500: {p(r.get('nifty500'))}\n"
                              f"Recorded entries: {r.get('entries')} · {r.get('coverage')}\n"
                              "Entry-event count is not paper portfolio P&L. No live orders.\n"+SITE.replace("#alerts","#research"))
                        reserve("email","periodic:"+r["label"]+":"+r["from"],"Stock Story · "+period,body)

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
def telegram_photo(photo,caption,event=None):
    """Returns 'fallback' only for explicit media rejection; uncertain network sends are never repeated."""
    token=os.environ["TELEGRAM_BOT_TOKEN"];chat=os.environ["TELEGRAM_CHAT_ID"]
    boundary="StockStory"+uuid.uuid4().hex
    buttons=[]
    if event and event.get("symbol"):
        buttons.append({"text":"Open Chartink","url":"https://chartink.com/stocks-new?symbol="+quote(event["symbol"],safe="")})
    buttons.append({"text":"Open Stock Story","url":SITE})
    fields={"chat_id":chat,"caption":caption[:950],"reply_markup":json.dumps({"inline_keyboard":[buttons]})}
    chunks=[]
    for name,value in fields.items():
        chunks.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode("utf-8"))
    chunks.append(f'--{boundary}\r\nContent-Disposition: form-data; name="photo"; filename="stockstory.png"\r\nContent-Type: image/png\r\n\r\n'.encode()+photo+b"\r\n")
    chunks.append(f"--{boundary}--\r\n".encode())
    request=urllib.request.Request("https://api.telegram.org/bot"+token+"/sendPhoto",data=b"".join(chunks),headers={"Content-Type":"multipart/form-data; boundary="+boundary},method="POST")
    try:
        with urllib.request.urlopen(request,timeout=30) as r:
            return "sent" if json.load(r).get("ok") else "fallback"
    except urllib.error.HTTPError as e:
        if e.code in (400,413):return "fallback"
        return "rejected" if 400<=e.code<500 else "uncertain"
    except Exception:return "uncertain"
def send_telegram_batch(batch,archive):
    x=batch[0]
    if x.get("chart") and len(batch)==1:
        try:photo=render_card(x.get("event") or {},archive,x.get("outcome"),x.get("photo_test",False))
        except Exception as exc:
            print("Chart rendering unavailable:",type(exc).__name__);photo=None
        if photo:
            # Links are in the inline keyboard; keep the caption short and plain.
            caption="\n".join(line for line in x["body"].splitlines() if not line.startswith("https://"))
            result=telegram_photo(photo,caption,x.get("event"))
            if result!="fallback":return result
    return telegram("\n\n".join(t["body"] for t in batch))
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
    archive=Archive() if any(x.get("chart") for x in out) else None
    for x in out:
        if state["records"].get(x["id"],{}).get("status")!="reserved":continue
        if x["channel"]=="telegram" and not x.get("chart") and batches and batches[-1][0]["channel"]=="telegram" and not batches[-1][0].get("chart") and sum(len(t["body"])+2 for t in batches[-1])+len(x["body"])<=3800:
            batches[-1].append(x)
        else:batches.append([x])
    for batch in batches:
        ch=batch[0]["channel"]
        try:
            result=(send_telegram_batch(batch,archive) if ch=="telegram" else email(batch[0]["subject"],batch[0]["body"])) if configured[ch] else "rejected"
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
