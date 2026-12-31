import unittest
from unittest.mock import patch
from datetime import date
from corporate_actions import classify,parse_csv,parse_rows,refresh,merge_events,check_nse_url,request_rows,EmptyFilingsError,PAGE
from momentum_actions import audit_momentum
from stock_analysis_refresh import repair_daily

class CorporateTests(unittest.TestCase):
    def test_classify(self):
        self.assertEqual(classify("Bonus 1:1"),("Bonus",2))
        self.assertEqual(classify("Face Value Split (Sub-Division) - From Rs.10/- per share to Rs.2/- per share"),("Split",5))
        self.assertEqual(classify("Stock Split 1:10"),("Split",None))
        self.assertEqual(classify("Bonus 1:1 and Rights Issue"),("Restructuring",None))
        self.assertEqual(classify("Final Dividend Rs. 3"),("Dividend",None))
    def test_import_and_failure(self):
        csv="SYMBOL,SERIES,PURPOSE,EX-DATE\nTEST,EQ,Bonus 1:1,30-Dec-2026\n"
        events=parse_csv(csv);self.assertEqual(events[0]["factor"],2)
        self.assertEqual(len(merge_events(events,events)),1)
        with self.assertRaises(ValueError):parse_csv("some,random,columns\n1,2,3")
        h={"dates":["2026-12-29","2026-12-30"],"stocks":{"K":{"closes":[100,50]}}}
        refresh(h,lambda a,b:events,today=date(2026,12,31))
        self.assertEqual(h["corporate_actions"]["state"],"ready")
        def fail(a,b):raise OSError()
        refresh(h,fail,today=date(2026,12,31))
        self.assertEqual(h["corporate_actions"]["state"],"partial")
        self.assertEqual(len(h["corporate_actions"]["events"]),1)
        self.assertEqual(h["stocks"]["K"]["closes"],[100,50])
    def test_canonical_domain(self):
        self.assertTrue(PAGE.startswith("https://www.nseindia.in/"))
        for host in ("www.nseindia.in","www.nseindia.com"):
            check_nse_url("https://"+host+"/api/corporates-corporateActions")
        for url in ("http://www.nseindia.in/api","https://www.nseindia.in.example.org/api"):
            with self.assertRaises(ValueError):check_nse_url(url)
    def test_empty_recent_does_not_prevent_historical_refresh(self):
        h={"dates":["2026-12-29","2026-12-30"],"stocks":{}}
        def fetch(a,b):
            if b.year==2027:raise EmptyFilingsError("No data")
            return [{"symbol":"TEST","kind":"Bonus","factor":2,"ex_date":a.isoformat(),"purpose":"Bonus 1:1"}]
        refresh(h,fetch,today=date(2026,12,31))
        m=h["corporate_actions"]
        self.assertEqual(m["state"],"partial")
        self.assertEqual(m["ranges"]["recent"]["state"],"unavailable")
        self.assertGreater(len(m["events"]),0)
        self.assertIn("No data",m["errors"][0])
    def test_momentum(self):
        dates=["2026-12-29","2026-12-30"];q={dates[0]:{"K":[100,100,1]},dates[1]:{"K":[50,50,1]}};h={"stocks":{"K":{"symbol":"TEST"}}}
        self.assertEqual(audit_momentum(h,q,dates,{"K"})["K"],[(dates[1],None)])
        h["corporate_actions"]={"events":[{"symbol":"TEST","kind":"Bonus","factor":2,"ex_date":dates[1]}]}
        self.assertEqual(audit_momentum(h,q,dates,{"K"})["K"],[(dates[1],2)])
    def test_shared_daily(self):
        d="2026-12-31";key="INE000000001";history={"dates":[d],"coverage":{d:{"index":"ok","stocks":"ok"}},"stocks":{key:{"closes":[105],"series":"EQ"}}}
        rows={key:{"errors":[]}};plan={"stocks":[{"key":key}]}
        with patch("breakout_refresh.get_file",return_value=b"archive") as get,patch("breakout_refresh.parse_bhavcopy",return_value={key:{"isin":key,"open":100,"high":106,"low":99,"close":105,"volume":200}}):
            c=repair_daily(rows,plan,history,date.fromisoformat(d))
        self.assertEqual(c["aligned_daily"],1);self.assertEqual(get.call_count,1);self.assertEqual(rows[key]["nse_days"],[d])
if __name__=="__main__":unittest.main()
