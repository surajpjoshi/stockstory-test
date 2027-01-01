import unittest
from datetime import datetime,timedelta,timezone
from realtime_adapter import Session,HourlyCandles
class TestAdapter(unittest.TestCase):
    def test_verified_completed_only(self):
        t=datetime(2026,12,31,9,15,tzinfo=timezone(timedelta(hours=5,minutes=30)))
        c=HourlyCandles(Session(t,t+timedelta(hours=6,minutes=15)))
        self.assertTrue(c.tick("X",t,10));self.assertTrue(c.tick("X",t+timedelta(minutes=20),12))
        self.assertFalse(c.completed(t+timedelta(minutes=59),[("X",t)]))
        self.assertFalse(c.completed(t+timedelta(hours=1),[]))
        r=c.completed(t+timedelta(hours=1),[("X",t)])[0]
        self.assertEqual((r["open"],r["high"],r["low"],r["close"],r["volume"]),(10,12,10,12,None))
        self.assertFalse(c.tick("X",t+timedelta(minutes=10),13))
        self.assertFalse(c.completed(t+timedelta(hours=1),[("X",t)]))
    def test_disconnect_and_session_edges(self):
        t=datetime(2026,12,31,9,15,tzinfo=timezone.utc);end=t+timedelta(hours=6,minutes=15)
        c=HourlyCandles(Session(t,end));last=t+timedelta(hours=6)
        self.assertFalse(c.tick("X",end,100));self.assertTrue(c.tick("X",last,100))
        self.assertFalse(c.completed(last+timedelta(minutes=14),[("X",last)]))
        self.assertEqual(c.completed(end,[("X",last)])[0]["end"],end)
        c.disconnect(last+timedelta(minutes=5));self.assertFalse(c.completed(end,[("X",last)]))
        self.assertFalse(c.tick("X",last+timedelta(minutes=10),101))
