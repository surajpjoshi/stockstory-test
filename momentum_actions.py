"""Independent raw-fill safety for momentum portfolios.
Never change a stored quote, frozen signal, fill, or quantity.
"""
from collections import defaultdict
import math
def valid(x):return isinstance(x,(int,float)) and not isinstance(x,bool) and math.isfinite(x) and x>0

def audit_momentum(history,quotes,dates,keys):
    stocks=history.get("stocks",{});events=history.get("corporate_actions",{}).get("events",[])
    matching=defaultdict(set)
    for k,r in stocks.items():
        for s in {str(r.get("symbol","")).upper(),*(str(x).upper() for x in r.get("aliases",[]))}:
            if s:matching[s].add(k)
    bydate=defaultdict(list)
    for e in events:
        if e.get("kind") not in {"Split","Bonus","Restructuring"}:continue
        for k in matching.get(e.get("symbol","").upper(),set()) | ({e["isin"]} if e.get("isin") in stocks else set()):
            if k in keys:bydate[(k,e["ex_date"])].append(e)
    out=defaultdict(list)
    def close(d,k):
        values=quotes.get(d,{}).get(k,[])
        return values[1] if len(values)>1 and valid(values[1]) else None
    pos={d:i for i,d in enumerate(dates)}
    for (k,d),es in bydate.items():
        i=pos.get(d);factor=es[0].get("factor")
        old=close(dates[i-1],k) if i is not None and i>0 else None
        new=close(d,k) if i is not None else None
        same=all(e.get("kind")==es[0].get("kind") and e.get("factor")==factor for e in es)
        unique=len(matching.get(es[0].get("symbol","").upper(),set()))==1
        confirmed=same and unique and valid(factor) and factor!=1 and valid(old) and valid(new) and abs(new/(old/factor)-1)<=.25
        out[k].append((d,factor if confirmed else None))
    for k in keys:
        known={d for d,f in out[k]};prev=None
        for d in dates:
            c=close(d,k)
            if valid(c) and valid(prev) and (c/prev<=.60 or c/prev>=1.65) and d not in known:out[k].append((d,None))
            prev=c
    return {k:sorted(v) for k,v in out.items() if v}
