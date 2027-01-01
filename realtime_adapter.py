"""Provider-neutral future realtime adapter (no network, orders, or tokens).
Connect only from a private backend after validating provider contract.
Caller supplies a verified session and trusted exchange timestamps."""
from dataclasses import dataclass
from datetime import datetime,timedelta
from math import isfinite
@dataclass(frozen=True)
class Session:
    opens: datetime
    closes: datetime
    def __post_init__(self):
        if self.opens.tzinfo is None or self.closes.tzinfo is None or self.opens>=self.closes:
            raise ValueError("Timezone-aware verified session required")
class HourlyCandles:
    """Build observed price-only candles; emit only complete, continuous buckets.
    Use provider-supplied completed OHLCV for reconciliation; never infer volume.
    Duplicate or out-of-order ticks are rejected. Any disconnect invalidates
    the current bucket and all subsequent buckets until a newly verified start.
    """
    def __init__(self,session):
        self.session=session;self.rows={};self.last={};self.invalid=set();self.available=True
    def bucket(self,t):
        if t.tzinfo is None:raise ValueError("Timezone required")
        if not self.session.opens<=t<self.session.closes:return None
        start=self.session.opens+timedelta(hours=(t-self.session.opens)//timedelta(hours=1))
        return start,min(start+timedelta(hours=1),self.session.closes)
    def tick(self,instrument,t,price):
        if not self.available or not isinstance(instrument,str) or not instrument or not isinstance(price,(int,float)) or not isfinite(price) or price<=0:return False
        b=self.bucket(t)
        if not b:return False
        if instrument in self.last and t<=self.last[instrument]:
            self.invalid.add((instrument,b[0]));return False
        self.last[instrument]=t;k=(instrument,b[0])
        if k not in self.rows:self.rows[k]={"instrument":instrument,"start":b[0],"end":b[1],"open":price,"high":price,"low":price,"close":price,"volume":None,"count":1}
        else:
            r=self.rows[k];r.update(high=max(r["high"],price),low=min(r["low"],price),close=price,count=r["count"]+1)
        return True
    def disconnect(self,t):
        b=self.bucket(t);self.available=False
        # A live transport loss could hide ticks in any current symbol.
        if b:
            for key in self.rows:
                if key[1]>=b[0]:self.invalid.add(key)
    def completed(self,watermark,verified_buckets):
        """verified_buckets is asserted by caller only after confirmed complete
        subscription/candle coverage. Missing volume remains null."""
        if watermark.tzinfo is None:raise ValueError("Timezone required")
        verified=set(verified_buckets)
        return [dict(r,quality="observed_price_only") for k,r in sorted(self.rows.items()) if r["end"]<=watermark and k in verified and k not in self.invalid]
