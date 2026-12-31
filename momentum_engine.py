"""Deterministic, long-only monthly momentum simulator (no brokerage connection).

Market archive: dates and actual NSE equity open/close/turnover, keyed by ISIN.
Only data available at the previous month-end may determine next-open orders.
"""
from __future__ import annotations
from bisect import bisect_right
from collections import defaultdict
from datetime import date, timedelta
import calendar
import math

CAPITAL=1_000_000.0
COST_RATE=.0015  # estimated all-in one-way cost; not a broker tariff
LIQUIDITY=200_000_000.0
TOP=5
BUFFER=10
BACKTEST_START="2025-01-01"
BACKTEST_END="2026-12-31"
PAPER_START="2027-01-01"
UNIVERSES=("Nifty 200","Nifty 500")
VARIANTS=("basic","filtered")

def valid(v):
    return isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v) and v>0

def amt(v):
    return round(v,2) if v is not None and math.isfinite(v) else None

def pct(a,b):
    return round((a/b-1)*100,6) if valid(b) and isinstance(a,(int,float)) and math.isfinite(a) else None

def shift_month(s,n):
    d=date.fromisoformat(s); y,m=divmod(d.year*12+d.month-1+n,12); m+=1
    return date(y,m,min(d.day,calendar.monthrange(y,m)[1])).isoformat()

def days(a,b):
    start=date.fromisoformat(a); end=date.fromisoformat(b)
    for k in range((end-start).days+1):yield (start+timedelta(days=k)).isoformat()

def month_last(m):
    a=date.fromisoformat(m+"-01")
    return date(a.year,a.month,calendar.monthrange(a.year,a.month)[1]).isoformat()

def member_groups(snapshot):
    out={}
    for name in UNIVERSES:
        idx=next((i for i in snapshot.get("indices",[]) if i.get("name","").casefold()==name.casefold()),{})
        out[name]={str(s["isin"]).upper():{"symbol":s["symbol"],"company":s.get("company","")} for s in idx.get("stocks",[]) if s.get("isin") and s.get("symbol")}
    return out

class Market:
    def __init__(self,cache,history=None,keys=()):
        self.index={d:v for d,v in cache.get("index",{}).items() if valid(v)}
        self.dates=sorted(self.index)
        self.pos={d:i for i,d in enumerate(self.dates)}
        self.closed=set(cache.get("closed",[]))
        self.quotes=cache.get("quotes",{})
        from momentum_actions import audit_momentum
        self.actions=audit_momentum(history,self.quotes,self.dates,set(keys)) if history is not None else {}
        self.months=defaultdict(list)
        for d in self.dates:self.months[d[:7]].append(d)
    def known(self,a,b):
        return bool(a and b and a<=b and all(d in self.index or d in self.closed for d in days(a,b)))
    def before(self,d):
        j=bisect_right(self.dates,d)-1
        return self.dates[j] if j>=0 else None
    def price(self,d,k,col):
        row=self.quotes.get(d,{}).get(k,[])
        v=row[col] if len(row)>col else None
        return v if valid(v) else None
    def turnover(self,d,k):
        row=self.quotes.get(d,{}).get(k,[])
        v=row[2] if len(row)>2 else None
        return v if isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v) and v>=0 else None
    def action_between(self,k,a,b):
        return [(day,f) for day,f in self.actions.get(k,[]) if a<day<=b]
    def adjusted_return(self,k,a,b):
        start,end=self.price(a,k,1),self.price(b,k,1)
        if not valid(start) or not valid(end):return None
        for day,factor in self.action_between(k,a,b):
            if not valid(factor):return None
            start/=factor
        return 100*(end/start-1)
    def signal(self,d,members):
        result={"date":d,"universe_size":len(members),"eligible":0,"coverage":0,"ranks":[],"base":None,"dma":None,"nifty":self.index.get(d),"regime":None,"rank_error":None}
        if d not in self.pos:
            result["rank_error"]="Month-end index close unavailable";return result
        i=self.pos[d];dma_days=self.dates[max(0,i-199):i+1]
        if len(dma_days)==200 and self.known(dma_days[0],d):
            dma=sum(self.index[x] for x in dma_days)/200
            result["dma"]=round(dma,6);result["regime"]="invest" if self.index[d]>dma else "cash"
        target=shift_month(d,-6);base=self.before(target);turn_days=self.dates[max(0,i-19):i+1]
        result["base"]=base
        if not members:result["rank_error"]="No verified index members";return result
        if not base or len(turn_days)!=20 or not self.known(base,d):
            result["rank_error"]="Six-month / 20-session calendar history incomplete";return result
        if base not in self.quotes or any(x not in self.quotes for x in turn_days):
            result["rank_error"]="Required stock archive dates unavailable";return result
        for k,meta in members.items():
            change=self.adjusted_return(k,base,d)
            values=[self.turnover(x,k) for x in turn_days]
            if change is None or any(x is None for x in values):continue
            result["coverage"]+=1
            average=sum(values)/20
            if average<=LIQUIDITY:continue
            result["ranks"].append({"key":k,**meta,"return":round(change,6),"turnover":amt(average)})
        # Rank on unrounded precision; tie-break by symbol/ISIN.
        result["ranks"].sort(key=lambda r:(-self.adjusted_return(r["key"],base,d),r["symbol"],r["key"]))
        for n,r in enumerate(result["ranks"],1):r["rank"]=n
        result["eligible"]=len(result["ranks"])
        if not result["coverage"]:result["rank_error"]="No members with both closes and 20 valid turnover values"
        return result
    def prior_signal_date(self,month,first):
        prev=shift_month(month+"-01",-1)[:7]
        ds=self.months.get(prev,[])
        if not ds:return None
        d=ds[-1]
        return d if self.known(d,first) and self.known(prev+"-01",month_last(prev)) else None

def blank_summary():
    return {"value":CAPITAL,"cash":CAPITAL,"return":0,"benchmark":None,"excess":None,
            "drawdown":0,"realized":0,"unrealized":0,"fees":0,"wins":0,"closed":0,"win_rate":None,"as_of":None,"holdings":0}

def simulate(market,universe,variant,start,end,signals):
    """Run portfolio in date order; block at incomplete decision/fill, never
    invent a zero return or skip a required rebalance and claim it was valid."""
    out={"universe":universe,"variant":variant,"start":start,"end":end,"status":"pending",
         "warning":None,"summary":blank_summary(),"months":[],"trades":[],"equity":[],"holdings":[]}
    dates=[d for d in market.dates if start<=d<=end]
    if not dates:return out
    bymonth=defaultdict(list)
    for d in dates:bymonth[d[:7]].append(d)
    cash=CAPITAL;holds={};peak=CAPITAL;maxdd=0.;realized=fees=0.;wins=closed=0
    prevval=CAPITAL;benchmark_base=None;last_mark=None;rankmap={};missing_marks=0
    def mark(d):
        rows=[];total=cash
        for key,h in holds.items():
            price=None if market.action_between(key,h["entry"],d) else market.price(d,key,1)
            value=amt(price*h["qty"]) if price is not None else None
            total=total+value if total is not None and value is not None else None
            rows.append({**h,"close":price,"value":value,"pnl":amt(value-h["cost"]) if value is not None else None,
                         "return":pct(value,h["cost"]),"rank":rankmap.get(key)})
        return amt(total),rows

    stopped=False
    for month,ds in bymonth.items():
        first,last=ds[0],ds[-1];sd=market.prior_signal_date(month,first)
        row={"month":month,"signal":sd,"execution":first,"as_of":last,"status":"unavailable","opening":prevval,"closing":None,"return":None,
             "benchmark":None,"excess":None,"cash":None,"fees":None,"realized":None,"unrealized":None,"drawdown":None,
             "buys":0,"sells":0,"holds":0,"regime":None,"nifty":None,"dma":None,"eligible":None,"covered":None,"universe_size":None,
             "rankings":[],"holdings":[],"trades":[],"warning":None}
        if stopped:
            row["warning"]="Blocked by an earlier unavailable rebalance";out["months"].append(row);continue
        sig=signals.get(sd) if sd else None
        riskoff=bool(sig and variant=="filtered" and sig.get("regime")=="cash")
        error=None
        if not sig:error="Previous month-end signal is not available"
        elif not market.known(first,last):error="Unresolved market calendar gap in this month"
        elif variant=="filtered" and sig.get("regime") not in ("invest","cash"):error="200-session Nifty SMA unavailable"
        elif not riskoff and sig.get("rank_error"):error=sig["rank_error"]
        if sig:
            row.update(regime=("cash" if riskoff else "invest" if variant=="basic" or sig.get("regime")=="invest" else None),
                       nifty=sig.get("nifty"),dma=sig.get("dma"),eligible=sig.get("eligible"),covered=sig.get("coverage"),
                       universe_size=sig.get("universe_size"),rankings=sig.get("ranks",[])[:20])
        if not error and any(market.action_between(k,h["entry"],first) for k,h in holds.items()):error="Corporate action in an open holding; quantity reconciliation required before rebalance"
        if not error:
            rankmap={r["key"]:r["rank"] for r in sig["ranks"]}
            exits=[k for k in holds if riskoff or rankmap.get(k,BUFFER+1)>BUFFER]
            retained=[k for k in holds if k not in exits]
            vacancies=TOP-len(retained)
            buys=[] if riskoff else [r for r in sig["ranks"] if r["key"] not in retained][:vacancies]
            if any(market.price(first,k,0) is None for k in exits) or any(market.price(first,r["key"],0) is None for r in buys):
                error="Required next-session opening price unavailable; no trades assumed"
        if error:
            stopped=True;row["warning"]=error;out["warning"]=f"{month}: {error}";out["months"].append(row);continue
        if benchmark_base is None:benchmark_base=market.index[sd]
        month_trades=[];month_realized=month_fees=0.
        for k in exits:
            h=holds.pop(k);price=market.price(first,k,0);gross=amt(price*h["qty"]);fee=amt(gross*COST_RATE);net=amt(gross-fee)
            gain=amt(net-h["cost"]);cash=amt(cash+net);realized+=gain;month_realized+=gain;fees+=fee;month_fees+=fee;closed+=1;wins+=gain>0
            t={"date":first,"signal":sd,"action":"SELL","key":k,"symbol":h["symbol"],"company":h["company"],"qty":h["qty"],"price":price,
                "gross":gross,"fee":fee,"net":net,"pnl":gain,"rank":rankmap.get(k),"reason":"Nifty ≤ 200 DMA" if riskoff else "Outside eligible Top 10",
                "entry":h["entry"],"return":pct(net,h["cost"])}
            month_trades.append(t)
        budget=cash/vacancies if vacancies else 0
        for r in buys:
            k=r["key"];price=market.price(first,k,0)
            qty=math.floor(min(cash,budget)/(price*(1+COST_RATE)))
            if qty<=0:continue
            gross=amt(qty*price);fee=amt(gross*COST_RATE);cost=amt(gross+fee)
            if cost>cash:continue
            cash=amt(cash-cost);fees+=fee;month_fees+=fee
            h={"key":k,"symbol":r["symbol"],"company":r["company"],"qty":qty,"entry":first,"entry_price":price,"cost":cost}
            holds[k]=h
            month_trades.append({"date":first,"signal":sd,"action":"BUY","key":k,"symbol":h["symbol"],"company":h["company"],"qty":qty,
                                 "price":price,"gross":gross,"fee":fee,"net":cost,"pnl":None,"rank":r["rank"],"reason":"Highest eligible rank / vacancy",
                                 "entry":first,"return":None})
        out["trades"].extend(month_trades)
        month_peak=prevval if valid(prevval) else CAPITAL;month_dd=0.;valid_marks=0
        for d in ds:
            value,holdrows=mark(d)
            if value is not None:
                valid_marks+=1;peak=max(peak,value);maxdd=min(maxdd,pct(value,peak));month_peak=max(month_peak,value);month_dd=min(month_dd,pct(value,month_peak))
            else:missing_marks+=1
            out["equity"].append({"date":d,"value":value,"benchmark":amt(CAPITAL*market.index[d]/benchmark_base)})
            last_mark=(d,value,holdrows)
        closing=last_mark[1];holdrows=last_mark[2]
        monthly_ret=pct(closing,prevval);bret=pct(market.index[last],market.index[sd])
        # A current, unfinished month is explicitly provisional until the next
        # month's first official session establishes the preceding month-end.
        nextmonth=shift_month(month+"-01",1)[:7]
        complete=bool(market.months.get(nextmonth)) and market.known(last,month_last(month))
        row.update(status="complete" if complete and valid_marks==len(ds) and monthly_ret is not None else "partial",
                   closing=closing,return_=monthly_ret,benchmark=bret,excess=round(monthly_ret-bret,6) if monthly_ret is not None and bret is not None else None,
                   cash=cash,fees=amt(month_fees),realized=amt(month_realized),unrealized=amt(sum(h["pnl"] for h in holdrows)) if all(h["pnl"] is not None for h in holdrows) else None,
                   drawdown=month_dd if valid_marks else None,buys=sum(t["action"]=="BUY" for t in month_trades),
                   sells=len(exits),holds=len(retained),holdings=holdrows,trades=month_trades)
        row["return"]=row.pop("return_")
        if valid_marks!=len(ds):row["warning"]="Some held-stock marks unavailable (missing prices or corporate-action quantity review); daily values/drawdown incomplete"
        out["months"].append(row);prevval=closing
    if last_mark:
        d,value,holdrows=last_mark; benchmark=pct(market.index[d],benchmark_base);r=pct(value,CAPITAL)
        out["holdings"]=holdrows
        out["summary"]={"value":value,"cash":cash,"return":r,"benchmark":benchmark,"excess":round(r-benchmark,6) if r is not None and benchmark is not None else None,
                        "drawdown":maxdd,"realized":amt(realized),"unrealized":amt(sum(h["pnl"] for h in holdrows)) if all(h["pnl"] is not None for h in holdrows) else None,
                        "fees":amt(fees),"wins":wins,"closed":closed,"win_rate":round(100*wins/closed,2) if closed else None,"as_of":d,"holdings":len(holds)}
    elif stopped:
        # No performance result exists yet: show only the configured initial
        # capital, not a misleading zero-return backtest.
        out["summary"].update(value=None,cash=None,return_=None,drawdown=None)
        out["summary"]["return"]=out["summary"].pop("return_")
    out["status"]="blocked" if stopped else "partial" if missing_marks or out["months"][-1]["status"]=="partial" else "complete"
    if missing_marks and not out["warning"]:out["warning"]=f"{missing_marks} daily valuations unavailable; return/drawdown use available marks"
    return out

def build_report(cache,snapshot,paper,generated,history=None):
    groups=member_groups(snapshot);keys=set().union(*(set(x) for x in groups.values()))
    for captured in paper.get("members",{}).values():
        for g in captured.get("groups",{}).values():keys.update(g)
    m=Market(cache,history,keys); latest=m.dates[-1] if m.dates else None
    paper.setdefault("members",{});paper.setdefault("signals",{})
    if latest and latest>="2026-12-01" and all(groups.values()):
        month=latest[:7]
        old=paper["members"].get(month,{})
        if old.get("as_of","")<=latest:
            paper["members"][month]={"as_of":latest,"captured_at":generated,"groups":groups}
    historical={u:{} for u in UNIVERSES};live={u:{} for u in UNIVERSES}
    for month,ds in sorted(m.months.items()):
        if not ds or ds[0]<BACKTEST_START or (latest and ds[0]>latest):continue
        first=ds[0];sd=m.prior_signal_date(month,first)
        if not sd:continue
        if first<=BACKTEST_END:
            for u in UNIVERSES:historical[u][sd]=m.signal(sd,groups[u])
        if first>=PAPER_START:
            captured=paper["members"].get(sd[:7])
            for u in UNIVERSES:
                key=u+"|"+sd
                existing=paper["signals"].get(key)
                if not existing and captured and captured["as_of"]<=sd:
                    candidate=m.signal(sd,captured["groups"][u])
                    if not candidate["rank_error"] and candidate.get("regime"):
                        candidate["membership_as_of"]=captured["as_of"];candidate["captured_at"]=captured["captured_at"]
                        paper["signals"][key]=candidate;existing=candidate
                if existing:live[u][sd]=existing
    sections={"backtest":[],"paper":[]}
    for u in UNIVERSES:
        for v in VARIANTS:
            sections["backtest"].append(simulate(m,u,v,BACKTEST_START,min(BACKTEST_END,latest or BACKTEST_END),historical[u]))
            sections["paper"].append(simulate(m,u,v,PAPER_START,latest or PAPER_START,live[u]))
    preview={u:m.signal(latest,groups[u]) for u in UNIVERSES} if latest else {}
    for u,s in preview.items():s["ranks"]=s["ranks"][:20]
    return {"schema":1,"corporate_accuracy":1 if history is not None else 0,"generated_at":generated,"as_of":latest,"first_index":m.dates[0] if m.dates else None,
            "first_stock":min(m.quotes,default=None),"market_sessions":len(m.dates),"stock_sessions":len(m.quotes),
            "capital":CAPITAL,"cost_rate":COST_RATE,"liquidity":LIQUIDITY,"paper_start":PAPER_START,
            "sections":sections,"preview":preview,"limitations":["Historical rankings use current Nifty constituent membership, not point-in-time membership (survivorship bias).",
            "Portfolio execution prices remain raw NSE quotes; verified same-ISIN share factors adjust ranking returns. Capital actions affecting an open holding withhold valuation/rebalance pending quantity review; dividends are not included.",
            "Estimated costs are 0.15% on each buy and sell. No modeled slippage, separate tax calculation, dividend or cash interest.",
            "Paper portfolios start separately at ₹10 lakh on the first verified 2027 session; dated membership and signals are frozen. Trades are simulated, never placed."]}
