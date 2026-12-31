"""Chart cards for Telegram. Read existing authorized cache/archive only; never fetch prices.
When full OHLC is unavailable, display actual closes as a line, not invented candles.
"""
from __future__ import annotations
import gzip, io, json, math
from datetime import datetime,date,timedelta,timezone
from pathlib import Path
IST=timezone(timedelta(hours=5,minutes=30))
ENTRY_TYPES={"MONTHLY RSI CROSS","BUY SIGNAL","PAPER BUY","BREAKOUT","HIGH VOLUME BREAKOUT","MULTI-TIMEFRAME BREAKOUT"}
def positive(v):return isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v) and v>0
def stamp(t):
    try:
        d=datetime.fromisoformat(str(t).replace("Z","+00:00"))
        return d.astimezone(IST) if d.tzinfo else d.replace(tzinfo=IST)
    except (TypeError,ValueError):return None
def load(path,default):
    try:
        p=Path(path)
        if not p.exists():return default
        with (gzip.open(p,"rt",encoding="utf-8") if p.suffix==".gz" else p.open(encoding="utf-8")) as f:return json.load(f)
    except (OSError,ValueError,TypeError):return default
def hour_end(t):
    if t.strftime("%H:%M") not in ("09:15","10:15","11:15","12:15","13:15","14:15","15:15"):return None
    return min(t+timedelta(hours=1),t.replace(hour=15,minute=30))
def event_type(e):return "HIGH VOLUME BREAKOUT" if e.get("kind")=="BREAKOUT" and e.get("highVolume") else e.get("kind","SIGNAL")
def eligible_followup(e):return event_type(e) in ENTRY_TYPES and positive(e.get("price")) and bool(stamp(e.get("time")))
class Archive:
    def __init__(self,history=None,breakout=None,pullback=None):
        self.h=history if history is not None else load("data/price_history.json",{})
        self._breakout=breakout;self._pullback=pullback
        self.dates=self.h.get("dates",[]);self.coverage=self.h.get("coverage",{});self.stocks=self.h.get("stocks",{})
        self.by_symbol={}
        for key,r in self.stocks.items():
            for symbol in [r.get("symbol")]+(r.get("aliases") or []):
                if isinstance(symbol,str):self.by_symbol.setdefault(symbol,set()).add(key)
    def key(self,e):
        k=e.get("stockKey")
        if k in self.stocks:return k
        keys=self.by_symbol.get(e.get("symbol"),set())
        return next(iter(keys)) if len(keys)==1 else None
    def daily(self,e,until):
        k=self.key(e)
        if not k:return []
        return [(d,float(c)) for d,c in zip(self.dates,self.stocks[k].get("closes",[])) if d<=until and self.coverage.get(d,{}).get("stocks")=="ok" and positive(c)]
    def breakout(self):
        if self._breakout is None:self._breakout=load(".breakout-cache/candles.json.gz",{}).get("rows",{})
        return self._breakout
    def pullback(self):
        if self._pullback is None:self._pullback=load(".pullback-cache/hourly.json",{}).get("stocks",{})
        return self._pullback
    def candles(self,e,asof,daily=False):
        k=self.key(e)
        if not k:return []
        data=self.breakout().get(k,{}).get("daily" if daily else "hourly",[])
        daily_closes=dict(self.daily(e,asof.date().isoformat())) if daily else {}
        rows={}
        for raw in data:
            if not isinstance(raw,list) or len(raw)<5:continue
            t=stamp(raw[0])
            if not t:continue
            o,h,l,c=raw[1:5]
            if not all(positive(v) for v in (o,h,l,c)) or h<max(o,l,c) or l>min(o,h,c):continue
            end=t.replace(hour=15,minute=30,second=0,microsecond=0) if daily else hour_end(t)
            if not end or end>asof:continue
            d=t.date().isoformat()
            if daily and (d not in daily_closes or abs(daily_closes[d]-c)>max(.06,c*.002)):continue
            rows[end]=(end,float(o),float(h),float(l),float(c))
        return sorted(rows.values())
    def hour_line(self,e,asof):
        k=self.key(e)
        if not k:return []
        rows={}
        for raw in self.pullback().get(k,[]):
            if not isinstance(raw,list) or len(raw)<3:continue
            t=stamp(raw[0]);end=hour_end(t) if t else None
            if end and end<=asof and positive(raw[2]):rows[end]=(end,float(raw[2]))
        return sorted(rows.values())
    def chart(self,e,outcome=None):
        at=stamp(e.get("observedAt") or e.get("time"))
        if not at:return None
        asof=stamp(outcome["asOf"]+"T15:30:00+05:30") if outcome else at
        if not outcome and e.get("frame")=="hourly":
            raw=self.candles(e,asof)
            if len(raw)>=8 and (asof-raw[-1][0]).total_seconds()<=3600:
                return {"rows":raw[-42:],"candles":True,"source":"Hourly OHLC · completed Upstox candles","hourly":True}
            raw=self.hour_line(e,asof)
            if len(raw)>=8 and (asof-raw[-1][0]).total_seconds()<=3600:
                return {"rows":raw[-42:],"candles":False,"source":"Hourly closing prices · Upstox","hourly":True}
        # Follow-ups always show daily context. Non-hourly or incomplete intraday source also uses daily context.
        raw=self.candles(e,asof,daily=True)
        ds=self.daily(e,asof.date().isoformat())
        # Never use an EOD close on an intraday fresh alert (look-ahead).
        ds=[(d,c) for d,c in ds if stamp(d+"T15:30:00+05:30")<=asof]
        # Candles must match the latest verified daily archive and cover the complete displayed daily window.
        expected=[d for d,c in ds[-42:]]
        if len(expected)>=8 and [r[0].date().isoformat() for r in raw[-len(expected):]]==expected:
            return {"rows":raw[-len(expected):],"candles":True,"source":"Daily OHLC · matched NSE archive","hourly":False}
        if len(ds)>=3:
            return {"rows":[(stamp(d+"T15:30:00+05:30"),c) for d,c in ds[-42:]],"candles":False,"source":"Daily closing prices · NSE archive","hourly":False}
        return None
    def outcome(self,e,sessions):
        if not eligible_followup(e):return None
        start=stamp(e["time"]).date().isoformat()
        if start not in self.dates:return None
        ix=self.dates.index(start)
        if ix+sessions>=len(self.dates):return None
        end=self.dates[ix+sessions]
        # Unknown calendar coverage is not counted as a trading session.
        d=date.fromisoformat(start)+timedelta(days=1)
        while d.isoformat()<=end:
            state=self.coverage.get(d.isoformat(),{}).get("index")
            if state not in ("ok","missing"):return None
            d+=timedelta(days=1)
        closes=dict(self.daily(e,end));c=closes.get(end)
        if not positive(c):return None
        return {"asOf":end,"sessions":sessions,"close":c,"returnPct":100*(c/e["price"]-1)}
def render_card(e,archive,outcome=None,test=False):
    try:
        from PIL import Image,ImageDraw,ImageFont
    except ImportError:return None
    if test:
        # Synthetic TEST image only; no real symbols or market events.
        start=stamp("2026-01-01T15:30:00+05:30")
        vals=[98,99,97,100,101,99,103,106,104,108,110,107,112,115]
        series={"rows":[(start+timedelta(days=i),v) for i,v in enumerate(vals)],"candles":False,"hourly":False,"source":"Illustrative sample · not market data"}
        e={"symbol":"DEMO","kind":"TEST","frame":"daily","time":"2026-01-08T15:30:00+05:30","price":106,"details":"Notification test only"}
    else:series=archive.chart(e,outcome)
    if not series:return None
    rows=series["rows"]; is_candles=series["candles"]
    W,H=1000,760;bg="#122036";panel="#192b43";muted="#a8b8ca";white="#f3f7fb";teal="#50d4ac";red="#f27d88";blue="#7faaff";gold="#f0c86a"
    im=Image.new("RGB",(W,H),bg);d=ImageDraw.Draw(im)
    def font(size,bold=False):
        for path in (f"/usr/share/fonts/truetype/dejavu/DejaVuSans{'-Bold' if bold else ''}.ttf",f"/usr/share/fonts/truetype/liberation2/LiberationSans-{'Bold' if bold else 'Regular'}.ttf"):
            if Path(path).exists():return ImageFont.truetype(path,size)
        try:return ImageFont.load_default(size=size)
        except TypeError:return ImageFont.load_default()
    def txt(x,y,s,size=23,color=white,bold=False,anchor=None):
        d.text((x,y),str(s),font=font(size,bold),fill=color,anchor=anchor)
    def fit(x,y,s,max_width,size=23,color=white,bold=False):
        s=str(s)
        while size>15 and d.textlength(s,font=font(size,bold))>max_width:size-=1
        if d.textlength(s,font=font(size,bold))>max_width:
            while len(s)>1 and d.textlength(s+"…",font=font(size,bold))>max_width:s=s[:-1]
            s+="…"
        txt(x,y,s,size,color,bold)
    typ=event_type(e);at=stamp(e.get("observedAt") or e.get("time"))
    txt(40,29,"STOCK STORY",22,teal,True);txt(960,30,"TEST CARD" if test else "FOLLOW-UP" if outcome else "NEW ALERT",20,gold,True,"ra")
    headline=(f"{e['symbol']}  {outcome['returnPct']:+.2f}%  /  {outcome['sessions']} sessions" if outcome else f"{e['symbol']}  |  {typ}")
    fit(40,68,headline,920,40,teal if outcome and outcome["returnPct"]>=0 else red if outcome else white,True)
    subtitle=f"{e.get('frame','').capitalize()} · {at.strftime('%d %b %Y, %H:%M IST')}" if at else e.get("frame","")
    if outcome:subtitle=f"{typ} · alert {at.strftime('%d %b %Y')} · close {outcome['asOf']}"
    fit(40,126,subtitle,920,21,muted)
    d.rounded_rectangle((40,171,960,586),radius=15,fill=panel)
    x0,x1,y0,y1=65,866,202,548
    values=[v for r in rows for v in (r[2:4] if is_candles else r[1:2])]
    if positive(e.get("price")):values.append(e["price"])
    if positive(e.get("level")):values.append(e["level"])
    low,high=min(values),max(values);span=max(high-low,high*.015,.01);low-=span*.10;high+=span*.10
    y=lambda v:y1-(v-low)/(high-low)*(y1-y0)
    x=lambda i:x0+(x1-x0)*i/max(1,len(rows)-1)
    for i in range(5):
        price=low+(high-low)*i/4;yy=y(price);d.line((x0,yy,x1,yy),fill="#334761",width=1);txt(947,yy,f"{price:,.1f}",17,muted,False,"rm")
    # Mark the signal's position only when the time/date exists in the plotted series.
    ix=next((i for i,r in enumerate(rows) if (r[0]>=at if series["hourly"] else r[0].date()>=at.date())),None) if at else None
    if ix is not None and (series["hourly"] and rows[ix][0].date()==at.date() or not series["hourly"] and rows[ix][0].date()==at.date()):
        xx=x(ix);d.line((xx,y0,xx,y1),fill=gold,width=3);txt(max(x0,min(xx-13,x1-60)),y0-23,"ALERT",15,gold,True)
    elif at and rows[-1][0]<at:txt(x1,y0-23,"Context before alert",15,gold,False,"ra")
    if positive(e.get("price")):
        yy=y(e["price"])
        for xx in range(x0,x1,14):d.line((xx,yy,min(xx+7,x1),yy),fill=gold,width=1)
    if positive(e.get("level")):
        yy=y(e["level"])
        for xx in range(x0,x1,12):d.line((xx,yy,min(xx+5,x1),yy),fill=blue,width=1)
    if is_candles:
        width=max(3,min(13,int((x1-x0)/len(rows)*.63)))
        for i,(_,o,h,l,c) in enumerate(rows):
            xx=x(i);color=teal if c>=o else red;d.line((xx,y(h),xx,y(l)),fill=color,width=2);d.rectangle((xx-width/2,min(y(o),y(c)),xx+width/2,max(min(y(o),y(c))+2,max(y(o),y(c)))),fill=color)
    else:
        points=[(x(i),y(r[1])) for i,r in enumerate(rows)];d.line(points,fill=teal,width=4,joint="curve")
        for xx,yy in (points[0],points[-1]):d.ellipse((xx-4,yy-4,xx+4,yy+4),fill=teal)
    for i in sorted(set([0,len(rows)//2,len(rows)-1])):
        t=rows[i][0];txt(x(i),563,t.strftime("%d %b %H:%M" if series["hourly"] else "%d %b"),15,muted,False,"ma")
    txt(40,606,series["source"],19,muted)
    if outcome:
        fit(40,640,f"Signal ₹{e['price']:,.2f}  →  NSE close ₹{outcome['close']:,.2f}",920,27,white,True)
        if outcome.get("group"):fit(40,679,outcome["group"],920,19,muted)
    else:
        primary=(f"Signal ₹{e['price']:,.2f}" if positive(e.get("price")) else "Signal price unavailable")
        if positive(e.get("level")):primary+=f"   |   Swing high ₹{e['level']:,.2f}"
        if isinstance(e.get("volumeRatio"),(int,float)) and math.isfinite(e["volumeRatio"]):primary+=f"   |   Volume {e['volumeRatio']:.2f}×"
        fit(40,640,primary,920,26,white,True)
        fit(40,679,e.get("details",""),920,17,muted)
    txt(40,724,"Research / paper signals · raw prices · not a forecast",16,muted)
    out=io.BytesIO();im.save(out,"PNG",optimize=True);return out.getvalue()
