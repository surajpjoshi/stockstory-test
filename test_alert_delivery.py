import os, tempfile, unittest
from pathlib import Path
from datetime import datetime
from unittest.mock import patch
import alert_delivery as a
class AlertTests(unittest.TestCase):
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
    def test_missing_secrets(self):
        with patch.dict(os.environ,{},clear=True):self.assertEqual(a.setting(),{"telegram":False,"email":False})
if __name__=="__main__":unittest.main()
