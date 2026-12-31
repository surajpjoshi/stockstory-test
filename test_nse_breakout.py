import unittest
from unittest.mock import patch
from datetime import date
from breakout_refresh import aligned_candle, official_candle, merge_daily, import_nse
class NSEBreakoutTests(unittest.TestCase):
    key='INE000000001'; old='2026-12-30'; day='2026-12-31'
    def setUp(self):
        self.history={'dates':[self.old,self.day],'coverage':{d:{'index':'ok','stocks':'ok'} for d in [self.old,self.day]},'stocks':{self.key:{'closes':[100,105],'series':'EQ'}}}
        self.pos={self.old:0,self.day:1}
        self.entry={'isin':self.key,'open':100,'high':110,'low':98,'close':105,'volume':900}
    def test_stale_and_invalid(self):
        row={'daily':[[self.old+'T00:00:00+05:30',100,101,99,100,100]],'daily_checked':self.day}
        self.assertFalse(aligned_candle(row,self.key,self.day,self.history,self.pos))
        for changes in [{'close':99},{'high':103},{'volume':None},{'isin':'WRONG'}]:self.assertIsNone(official_candle(self.key,{**self.entry,**changes},self.day,self.history,self.pos))
        self.assertIsNotNone(official_candle(self.key,self.entry,self.day,self.history,self.pos))
    def test_official_import_and_protection(self):
        raw=[self.old+'T09:15:00+05:30',100,101,99,100,100]
        rows={self.key:{'daily':[raw]}}
        with patch('breakout_refresh.get_file',return_value=b'archive') as get,patch('breakout_refresh.parse_bhavcopy',return_value={self.key:self.entry}):
            n,attempts,errors=import_nse(rows,{self.key:{}},[self.key],self.history,date.fromisoformat(self.day),self.pos)
            self.assertEqual((n,attempts,errors),(1,1,0));self.assertEqual(get.call_count,1)
            self.assertEqual(import_nse(rows,{self.key:{}},[self.key],self.history,date.fromisoformat(self.day),self.pos),(0,0,0))
        r=rows[self.key];self.assertTrue(aligned_candle(r,self.key,self.day,self.history,self.pos))
        stale=[self.day+'T09:15:00+05:30',100,110,98,104,100]
        merged=merge_daily(r['daily'],[stale],r['nse_days']);self.assertEqual(len(merged),2);self.assertEqual(merged[-1][4:], [105,900])
if __name__=='__main__':unittest.main()
