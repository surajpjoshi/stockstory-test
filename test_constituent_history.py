"""Offline history tests: no synthetic events are written to production data."""
import unittest
from copy import deepcopy
from constituent_history import append_history

STAMP1="2026-12-01T11:00:00+00:00"
STAMP2="2026-12-02T11:00:00+00:00"
STAMP3="2026-12-03T11:00:00+00:00"

def stock(symbol,isin=""):
    return {"symbol":symbol,"isin":isin,"company":symbol,"series":"EQ","industry":"Test"}

def index(stocks,stamp,kind="csv",status=None,as_of=None,hash_=""):
    return {"id":"test/index","name":"Test Index","category":"Sectoral","stocks":stocks,"last_verified":stamp,"source_kind":kind,"status":status or ("monthly" if kind=="monthly_chart" else "verified"),"sha256":hash_ or stamp,"source_as_of":as_of,"source_modified":stamp}

def snap(prior,history=None):
    return {"generated_at":STAMP1,"indices":[prior],"change_history":history or [],"history_baseline_at":STAMP1}

class HistoryTests(unittest.TestCase):
    def setUp(self):
        self.a=stock("ALPHA","ISINA")
        self.b=stock("BETA","ISINB")
        self.c=stock("GAMMA","ISINC")
        self.prior=index([self.a,self.b],STAMP1)
        self.current=index([self.a,self.c],STAMP2)
    def test_added_removed(self):
        history,baseline,events=append_history(snap(self.prior),[self.current],STAMP2)
        self.assertEqual({(r["change"],r["symbol"]) for r in events},{("Added","GAMMA"),("Removed","BETA")})
        self.assertEqual(len(history),2)
        self.assertEqual(baseline,STAMP1)
        self.assertTrue(all(r["observed_at"]==STAMP2 for r in history))
    def test_failure_no_removals(self):
        stale=index([self.a,self.b],STAMP1,status="stale")
        unavailable=index([],None,status="unavailable")
        self.assertEqual(append_history(snap(self.prior),[stale],STAMP2)[2],[])
        self.assertEqual(append_history(snap(self.prior),[unavailable],STAMP2)[2],[])
    def test_prior_stale_recovered(self):
        stale=deepcopy(self.prior);stale["status"]="stale"
        self.assertEqual(len(append_history(snap(stale),[self.current],STAMP2)[2]),2)
    def test_first_snapshot_is_baseline(self):
        self.assertEqual(append_history({},[self.current],STAMP2)[2],[])
    def test_same_or_replayed(self):
        history,_,_=append_history(snap(self.prior),[self.current],STAMP2)
        self.assertEqual(append_history(snap(self.current,history),[self.current],STAMP3)[2],[])
        self.assertEqual(append_history(snap(self.prior,history),[self.current],STAMP3)[2],[])
    def test_symbol_rename_and_isin_update_not_membership(self):
        new=index([stock("RENAMED","ISINB"),stock("ALPHA","NEWISINA")],STAMP2)
        self.assertEqual(append_history(snap(self.prior),[new],STAMP2)[2],[])
    def test_source_transition_not_comparable(self):
        monthly=index([self.a,self.b],STAMP1,"monthly_chart",as_of="2026-11-30")
        self.assertEqual(append_history(snap(monthly),[self.current],STAMP2)[2],[])
    def test_monthly_date_and_stale_guard(self):
        a=index([self.a,self.b],STAMP1,"monthly_chart",as_of="2026-11-30")
        b=index([self.a,self.c],STAMP2,"monthly_chart",as_of="2026-12-31")
        history,_,events=append_history(snap(a),[b],STAMP2)
        self.assertEqual(len(events),2)
        self.assertTrue(all(r["source_as_of"]=="2026-12-31" for r in history))
        self.assertEqual(append_history(snap(b),[a],STAMP3)[2],[])

if __name__=="__main__":unittest.main()
