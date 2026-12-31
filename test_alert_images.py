import io,os,tempfile,unittest,json
from datetime import datetime,date,timedelta
from pathlib import Path
from unittest.mock import patch
from PIL import Image
from alert_images import Archive,render_card,IST
import alert_delivery as delivery

def fixture():
    days=[(date(2026,12,1)+timedelta(days=i)).isoformat() for i in range(12)]
    h={"dates":days,"coverage":{d:{"index":"ok","stocks":"ok"} for d in days},"stocks":{"INEDEMO":{"symbol":"DEMO","aliases":[],"closes":[100+i for i in range(12)]}}}
    e={"id":"demo","strategy":4,"kind":"BREAKOUT","symbol":"DEMO","stockKey":"INEDEMO","company":"Synthetic","time":days[3]+"T11:15:00+05:30","frame":"hourly","price":103.,"level":102.,"volumeRatio":2.4,"highVolume":True,"details":"Synthetic fixture"}
    candles=[]
    for i in range(10):
        # All before signal except final bars, which end after cutoff.
        d=days[2] if i<7 else days[3]
        slot=i if i<7 else i-7
        t=f"{d}T{9+slot:02d}:15:00+05:30"
        p=100+i*.25
        candles.append([t,p,p+1,p-1,p+.3,1000])
    return h,e,candles
class Cards(unittest.TestCase):
    def test_real_candle_and_close_fallback(self):
        h,e,candles=fixture()
        a=Archive(h,{"INEDEMO":{"hourly":candles}}, {})
        raw=a.chart(e)
        self.assertTrue(raw["candles"]);self.assertEqual(len(raw["rows"]),9)
        self.assertEqual(raw["rows"][-1][0].strftime("%H:%M"),"11:15")
        photo=render_card(e,a);self.assertEqual(Image.open(io.BytesIO(photo)).size,(1000,760))
        a=Archive(h,{},{});line=a.chart(e);self.assertFalse(line["candles"]);self.assertEqual(line["rows"][-1][0].date().isoformat(),h["dates"][2])
        self.assertEqual(Image.open(io.BytesIO(render_card(e,a))).size,(1000,760))
    def test_followup_fixed_session_computation(self):
        h,e,_=fixture();a=Archive(h,{},{});out=a.outcome(e,7)
        self.assertEqual(out["asOf"],h["dates"][10]);self.assertAlmostEqual(out["returnPct"],100*(110/103-1));self.assertEqual(out["sessions"],7)
        self.assertIsNone(a.outcome(e,30))
        photo=render_card(e,a,out);self.assertGreater(len(photo),1000)
        h["coverage"][h["dates"][8]]["index"]="error";self.assertIsNone(a.outcome(e,7))
    def test_followup_reservation_and_photo_transport(self):
        h,e,_=fixture();cfg={"strategies":[4],"telegram":True,"email":False,"notification_types":["HIGH VOLUME BREAKOUT"],"telegram_chart_cards":True,"telegram_photo_limit":10,"telegram_followup_sessions":7}
        now=datetime.fromisoformat(h["dates"][-1]+"T17:00:00+05:30");old=os.getcwd()
        with tempfile.TemporaryDirectory() as tmp:
            os.chdir(tmp)
            try:
                delivery.write(Path("data/price_history.json"),h)
                delivery.write(delivery.FEED,{"schema":1,"session":h["dates"][-1],"marketAsOf":h["dates"][-1],"marketReady":True,"config":cfg,"events":[]})
                delivery.write(delivery.STATE,{"schema":1,"records":{"telegram:demo":{"channel":"telegram","status":"sent","updated":e["time"],"attempts":1,"tracked_event":e}}})
                channels={"telegram":True,"email":False};delivery.prepare(now,"daily",channels);items=delivery.read(delivery.OUTBOX,[])
                self.assertEqual(len(items),1);self.assertTrue(items[0]["chart"]);self.assertIn("Before → After",items[0]["body"]);self.assertEqual(items[0]["outcome"]["sessions"],7)
                with patch.object(delivery,"telegram_photo",return_value="sent") as p,patch.object(delivery,"telegram") as t:
                    delivery.send(now,channels);p.assert_called_once();t.assert_not_called()
                delivery.prepare(now,"daily",channels);self.assertEqual(delivery.read(delivery.OUTBOX,[]),[])
                # Text fallback only on confirmed photo rejection, not uncertain send.
                archive=Archive()
                with patch.object(delivery,"telegram_photo",return_value="fallback"),patch.object(delivery,"telegram",return_value="sent") as t:
                    self.assertEqual(delivery.send_telegram_batch(items,archive),"sent");t.assert_called_once()
                with patch.object(delivery,"telegram_photo",return_value="uncertain"),patch.object(delivery,"telegram") as t:
                    self.assertEqual(delivery.send_telegram_batch(items,archive),"uncertain");t.assert_not_called()
            finally:os.chdir(old)
    def test_test_card_multipart(self):
        photo=render_card({},Archive({}, {}, {}),test=True);self.assertEqual(Image.open(io.BytesIO(photo)).size,(1000,760))
        class MockResponse:
            def __enter__(self):return io.BytesIO(b'{"ok":true}')
            def __exit__(self,*a):pass
        with patch.dict(os.environ,{"TELEGRAM_BOT_TOKEN":"TEST-ONLY","TELEGRAM_CHAT_ID":"123"}),patch.object(delivery.urllib.request,"urlopen",return_value=MockResponse()) as call:
            self.assertEqual(delivery.telegram_photo(photo,"Synthetic test",{"symbol":"DEMO"}),"sent")
            req=call.call_args.args[0];self.assertIn("/sendPhoto",req.full_url);self.assertIn(b"image/png",req.data);self.assertIn(b"Open Chartink",req.data)
if __name__=="__main__":unittest.main()
