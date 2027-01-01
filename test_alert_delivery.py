import os, tempfile, unittest
from pathlib import Path
from datetime import datetime
from unittest.mock import patch
import alert_delivery as a
class AlertTests(unittest.TestCase):
    def test_frame_and_strategy_scoped_alerts(self):
        event={"strategy":4,"kind":"BREAKOUT","frame":"hourly"}
        cfg={"strategies":[4],"notification_types":["BREAKOUT"],"notification_frames":["daily"]}
        self.assertFalse(a.enabled_event(event,cfg))
        cfg["notification_frames"]=["hourly"]
        cfg["strategy_notification_types"]={"4":["HIGH VOLUME BREAKOUT"]}
        self.assertFalse(a.enabled_event(event,cfg))
        cfg["strategy_notification_types"]={"4":["BREAKOUT"]}
        self.assertTrue(a.enabled_event(event,cfg))
    def test_periodic_mail_dedup(self):
        old=os.getcwd()
        with tempfile.TemporaryDirectory() as tmp:
            os.chdir(tmp)
            try:
                now=datetime(2027,1,4,17,0,tzinfo=a.IST)
                a.write(a.FEED,{"schema":1,"session":"2027-01-04","marketAsOf":"2027-01-04","marketReady":True,"config":{"strategies":[4],"telegram":False,"email":True,"periodic_email":True},"events":[]})
                a.write(Path("data/research_report.json"),{"asOf":"2027-01-04","rows":[{"label":"Previous completed week","from":"2026-12-28","to":"2027-01-03","coverage":"Verified index window; partial signal archive","entries":7,"nifty50":1,"nifty500":2}]})
                cfg={"telegram":False,"email":True}
                a.prepare(now,"daily",cfg)
                self.assertEqual(len(a.read(a.OUTBOX,[])),2)
                with patch.object(a,"email",return_value="sent"):a.send(now,cfg)
                a.prepare(now,"daily",cfg)
                self.assertEqual(len(a.read(a.OUTBOX,[])),0)
            finally:os.chdir(old)
    def test_reserve_retry_and_eod(self):
        old=os.getcwd()
        with tempfile.TemporaryDirectory() as tmp:
            os.chdir(tmp)
            try:
                now=datetime(2026,12,31,16,50,tzinfo=a.IST)
                feed={"schema":1,"session":"2026-12-31","marketAsOf":"2026-12-31","marketReady":True,"config":{"strategies":[4],"telegram":True,"email":True},"events":[{"id":"fresh","strategy":4,"kind":"BREAKOUT","symbol":"EXAMPLE","frame":"hourly","time":"2026-12-31T15:30:00+05:30","price":100,"details":"test"},{"id":"old","strategy":4,"kind":"BREAKOUT","symbol":"OLD","frame":"hourly","time":"2026-12-31T10:15:00+05:30","price":100,"details":"old"}]}
                a.write(a.FEED,feed);cfg={"telegram":True,"email":True}
                a.prepare(now,"publish",cfg);self.assertEqual(len(a.read(a.OUTBOX,[])),0)
                a.prepare(now,"hourly",cfg);self.assertEqual(len(a.read(a.OUTBOX,[])),2)
                with patch.object(a,"telegram",return_value="sent"),patch.object(a,"email",return_value="sent"):a.send(now,cfg)
                a.prepare(now,"daily",cfg);self.assertEqual(len(a.read(a.OUTBOX,[])),0)
                a.prepare(now,"alert-test",cfg);self.assertEqual(len(a.read(a.OUTBOX,[])),2)
                a.prepare(now,"alert-test",cfg);self.assertEqual(len(a.read(a.OUTBOX,[])),0)
                status=a.read(a.STATUS,{})
                self.assertTrue(status["channels"]["email"]["configured"])
                self.assertEqual(status["channels"]["telegram"]["uncertain"],1)
            finally:os.chdir(old)
    def test_notification_type_preferences(self):
        old=os.getcwd()
        with tempfile.TemporaryDirectory() as tmp:
            os.chdir(tmp)
            try:
                now=datetime(2026,12,31,16,50,tzinfo=a.IST)
                event={"strategy":4,"frame":"hourly","time":"2026-12-31T15:30:00+05:30","price":100,"details":"test"}
                events=[
                    dict(event,id="failure",kind="FAILED BREAKOUT",symbol="FAILTEST",highVolume=True),
                    dict(event,id="normal",kind="BREAKOUT",symbol="NORMALTEST"),
                    dict(event,id="high",kind="BREAKOUT",symbol="HIGHTEST",highVolume=True),
                    dict(event,id="exit",kind="PAPER SELL",symbol="SELLTEST",details="Failed breakout · net P&L")
                ]
                cfg={"strategies":[4],"telegram":True,"email":True}
                feed={"schema":1,"session":"2026-12-31","marketAsOf":"2026-12-31","marketReady":True,"config":cfg,"events":events}
                configured={"telegram":True,"email":True}
                self.assertEqual([e["id"] for e in a.eligible(feed,now,cfg)],["normal","high","exit"])
                a.write(a.FEED,feed);a.prepare(now,"hourly",configured);out=a.read(a.OUTBOX,[])
                self.assertEqual(len(out),4)
                self.assertTrue(all("FAILTEST" not in row["body"] for row in out))
                summary=next(x["body"] for x in out if x["channel"]=="email")
                self.assertIn("SELLTEST",summary);self.assertIn("HIGHTEST",summary)
                self.assertEqual(len(a.read(a.FEED,{})["events"]),4)
                cfg["notification_types"]=["HIGH VOLUME BREAKOUT"];self.assertEqual([e["id"] for e in a.eligible(feed,now,cfg)],["high"])
                cfg["notification_types"]=["FAILED BREAKOUT"];self.assertEqual([e["id"] for e in a.eligible(feed,now,cfg)],["failure"])
                cfg["notification_types"]=[];self.assertEqual(a.eligible(feed,now,cfg),[])
            finally:os.chdir(old)
    def test_final_daily_notice(self):
        old=os.getcwd()
        with tempfile.TemporaryDirectory() as tmp:
            os.chdir(tmp)
            try:
                now=datetime(2026,12,31,21,10,tzinfo=a.IST);configured={"telegram":True,"email":False}
                a.write(a.FEED,{"session":"2026-12-31","config":{"telegram":True,"notification_types":[]}})
                entry={"slot":"2026-12-31T21:00","eod_ready":False,"nse_as_of":"2026-12-30","issues":["NSE close not yet current"]}
                a.write(Path("data/update_status.json"),{"last":entry})
                with patch.dict(os.environ,{"FINAL_DAILY_RETRY":"false"}):a.prepare(now,"daily",configured);self.assertFalse(a.read(a.OUTBOX,[]))
                with patch.dict(os.environ,{"FINAL_DAILY_RETRY":"true"}):
                    a.prepare(now,"daily",configured);out=a.read(a.OUTBOX,[]);self.assertEqual(len(out),1);self.assertIn("final 21:00",out[0]["body"]);self.assertNotIn("chart",out[0])
                    a.prepare(now,"daily",configured);self.assertFalse(a.read(a.OUTBOX,[]))
                    entry["eod_ready"]=True;a.write(Path("data/update_status.json"),{"last":entry});a.prepare(now,"daily",configured);self.assertFalse(a.read(a.OUTBOX,[]))
            finally:os.chdir(old)
    def test_missing_secrets(self):
        with patch.dict(os.environ,{},clear=True):self.assertEqual(a.setting(),{"telegram":False,"email":False})
if __name__=="__main__":unittest.main()
