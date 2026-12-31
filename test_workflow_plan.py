import unittest
from datetime import datetime
from workflow_plan import IST, plan
class TestPlans(unittest.TestCase):
    now=datetime(2026,12,30,17,6,tzinfo=IST)
    def p(self,event="workflow_dispatch",mode="auto",schedule="",msg="",slot="",old=None):
        return plan(event,mode,schedule,msg,slot,False,self.now,old or {})
    def test_hourly(self):
        x=self.p(mode="hourly",slot="2026-12-30T15:35");self.assertTrue(x["hourly"] and x["strategy"] and x["analysis"]);self.assertFalse(x["daily"] or x["momentum"] or x["resume"])
    def test_daily(self):
        for schedule in ("15 11 * * 1-5","35 11 * * 1-5"):
            x=self.p(event="schedule",schedule=schedule);self.assertEqual(x["slot"],"2026-12-30T16:45");self.assertTrue(x["daily"] and x["hourly"] and x["strategy"] and x["momentum"] and x["analysis"])
    def test_independent(self):
        x=self.p(mode="strategy");self.assertTrue(x["strategy"] and x["momentum"]);self.assertFalse(x["hourly"] or x["analysis"])
        x=self.p(mode="analysis");self.assertTrue(x["analysis"]);self.assertFalse(x["daily"] or x["hourly"] or x["strategy"])
        x=self.p(mode="publish");self.assertFalse(any(x[k] for k in ("daily","hourly","strategy","momentum","analysis")))
    def test_duplicate(self):
        slot="2026-12-30T15:35";key="hourly|"+slot
        x=self.p(mode="hourly",slot=slot,old={"slots":{key:{"state":"ready"}}});self.assertTrue(x["duplicate"]);self.assertFalse(x["hourly"]);self.assertTrue(x["publish"])
        self.assertTrue(self.p(mode="hourly",slot=slot,old={"slots":{key:{"state":"partial"}}})["hourly"])
    def test_push(self):
        self.assertEqual(self.p(event="push",msg="[pages-only]")["mode"],"publish")
        self.assertEqual(self.p(event="push",msg="[pages-only] [stock-analysis]")["mode"],"analysis")
    def test_replay(self):
        x=self.p(event="push",msg="[pages-only] [trailing-report]");self.assertEqual(x["mode"],"replay");self.assertTrue(x["strategy"] and x["publish"]);self.assertFalse(any(x[k] for k in ("daily","hourly","momentum","analysis","historical","resume")))
    def test_breakout(self):
        x=self.p(event="push",msg="[pages-only] [swing-breakout]");self.assertEqual(x["mode"],"breakout");self.assertTrue(x["breakout"] and x["publish"]);self.assertFalse(any(x[k] for k in ("daily","hourly","strategy","analysis","momentum")))
        self.assertTrue(self.p(mode="hourly",slot="2026-12-30T15:35")["breakout"])
        self.assertFalse(self.p(mode="publish")["breakout"])
    def test_evening_retries(self):
        now=datetime(2026,12,31,21,10,tzinfo=IST)
        for cron,clock in [("45 11 * * 1-5","17:15"),("30 12 * * 1-5","18:00"),("30 13 * * 1-5","19:00"),("30 14 * * 1-5","20:00"),("30 15 * * 1-5","21:00")]:
            x=plan("schedule","auto",cron,"","",False,now,{})
            self.assertEqual(x["slot"],"2026-12-31T"+clock);self.assertTrue(x["daily"]);self.assertEqual(x["final_daily"],clock=="21:00")
        slot="2026-12-31T21:00"
        ready={"last":{"nse_as_of":"2026-12-31","eod_ready":True,"state":"partial"}}
        x=plan("workflow_dispatch","daily","","",slot,False,now,ready);self.assertTrue(x["duplicate"]);self.assertFalse(x["daily"] or x["final_daily"])
        stale={"last":{"nse_as_of":"2026-12-30","eod_ready":True},"slots":{"daily|2026-12-31T20:00":{"state":"partial"}}}
        x=plan("workflow_dispatch","daily","","",slot,False,now,stale);self.assertTrue(x["daily"] and x["final_daily"])
        stale["slots"]["daily|"+slot]={"state":"partial"}
        self.assertTrue(plan("workflow_dispatch","daily","","",slot,False,now,stale)["duplicate"])
    def test_invalid_slot(self):
        with self.assertRaises(ValueError):self.p(mode="hourly",slot="2026-12-30T15:40")
if __name__=="__main__":unittest.main()
