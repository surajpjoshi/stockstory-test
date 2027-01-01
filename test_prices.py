import csv, io, unittest, zipfile
from datetime import date
from update_prices import parse_index_report,parse_bhavcopy,merge,blank_history,month_shift,seed_dates,report_name,volume_value

class PriceTests(unittest.TestCase):
    def test_aliases(self):
        self.assertEqual(report_name("Nifty Healthcare"),report_name("Nifty Healthcare Index"))
        self.assertEqual(report_name("Nifty Oil and Gas"),report_name("Nifty Oil & Gas"))
        self.assertEqual(report_name("Nifty Non-Cyclical Consumer Index"),report_name("Nifty Non-Cyclical Consumer"))
        self.assertEqual(report_name("Nifty500 Multicap India Manufaturing 50:30:20"),report_name("Nifty500 Multicap India Manufacturing 50:30:20"))
    def test_date_lookbacks(self):
        self.assertEqual(month_shift(date(2026,3,31),1),date(2026,2,28))
        self.assertIn(date(2026,12,28),seed_dates(date(2026,12,28)))
    def test_merge_and_missing_alignment(self):
        def result(day,v,stock=None):
            return {"date":day,"index":"ok","stocks":"ok" if stock else "missing","indices":{"i":v},"securities":{"ISIN":stock} if stock else {},"error":""}
        def stock(sym,price):return {"symbol":sym,"isin":"ISIN","series":"EQ","company":"Test","close":price}
        d=blank_history()
        d=merge(d,[result("2026-12-28",105,stock("NEW",110)),result("2026-12-24",100)])
        d=merge(d,[result("2026-12-23",95,stock("OLD",90))])
        self.assertEqual(d["dates"],["2026-12-23","2026-12-24","2026-12-28"])
        self.assertEqual(d["indices"]["i"]["closes"],[95,100,105])
        self.assertEqual(d["stocks"]["ISIN"]["closes"],[90,None,110])
        self.assertEqual(d["stocks"]["ISIN"]["symbol"],"NEW")
        self.assertEqual(set(d["stocks"]["ISIN"]["aliases"]),{"OLD","NEW"})
        d=merge(d,[{"date":"2026-12-28","index":"error","stocks":"not_checked","indices":{},"securities":{},"error":"offline"}])
        self.assertEqual(d["stocks"]["ISIN"]["closes"][-1],110)
        self.assertEqual(d["coverage"]["2026-12-28"]["stocks"],"ok")
    def test_index_report_date(self):
        names=[{"id":str(i),"name":f"Index {i}"} for i in range(12)]
        buf="Index Name,Index Date,Closing Index Value\n"+"".join(f"Index {i},28-12-2026,{100+i}\n" for i in range(12))
        self.assertEqual(len(parse_index_report(buf.encode(),date(2026,12,28),names)),12)
        with self.assertRaises(ValueError):parse_index_report(buf.encode(),date(2026,12,29),names)
    def test_actual_turnover_sparse_merge(self):
        from update_prices import turnover_value
        self.assertEqual(turnover_value("12345678.34"),12345678.34)
        self.assertIsNone(turnover_value("bad"))
        def result(day,value):
            return {"date":day,"index":"ok","stocks":"ok","indices":{"i":100},"securities":{"ISIN":{"symbol":"SYM","isin":"ISIN","series":"EQ","company":"Test","close":100,"turnover":value}},"error":""}
        h=merge(blank_history(),[result("2026-12-28",300000000)])
        h=merge(h,[result("2026-12-24",100000000)])
        self.assertEqual(h["turnover_dates"],["2026-12-24","2026-12-28"])
        self.assertEqual(h["turnovers"]["ISIN"],[100000000,300000000])
        h=merge(h,[result("2026-12-28",None)])
        self.assertEqual(h["turnovers"]["ISIN"],[100000000,300000000])
        self.assertNotIn("turnover",h["stocks"]["ISIN"])
    def test_volume_values_and_sparse_merge(self):
        for v,w in [("0",0),(0,0),("123.000",123),("1,000",1000),("",None),("-1",None),("1.25",None),("nan",None)]:
            self.assertEqual(volume_value(v),w)
        def result(day,volume,close=100):
            return {"date":day,"index":"ok","stocks":"ok","indices":{"i":100},"securities":{"ISIN":{"symbol":"SYM","isin":"ISIN","series":"EQ","company":"Test","close":close,"volume":volume}},"error":""}
        h=merge(blank_history(),[result("2026-12-28",300),result("2026-12-24",None,90)])
        h=merge(h,[result("2026-12-24",100,90),result("2026-12-29",0,102)])
        self.assertEqual(h["volume_dates"],["2026-12-24","2026-12-28","2026-12-29"])
        self.assertEqual(h["volumes"]["ISIN"],[100,300,0])
        self.assertEqual(h["stocks"]["ISIN"]["closes"],[90,100,102])
        self.assertNotIn("volume",h["stocks"]["ISIN"])
        h=merge(h,[result("2026-12-28",None)])
        self.assertEqual(h["volumes"]["ISIN"],[100,300,0])
    def test_bhavcopy_price_series(self):
        out=io.StringIO();w=csv.writer(out);w.writerow(["TradDt","ISIN","TckrSymb","SctySrs","ClsPric","FinInstrmNm","TtlTradgVol","OpnPric","HghPric","LwPric"])
        for i in range(110):w.writerow(["2026-12-28",f"ISIN{i}",f"SYM{i}","EQ",100+i,f"Stock {i}",1000+i,99+i,102+i,98+i])
        w.writerow(["2026-12-28","ISIN0","SYM0","BE",200,"Test",9999,199,202,198])
        b=io.BytesIO()
        with zipfile.ZipFile(b,"w") as z:z.writestr("bhav.csv",out.getvalue())
        records=parse_bhavcopy(b.getvalue(),date(2026,12,28))
        self.assertEqual(parse_bhavcopy(b.getvalue(),date(2026,12,28),include_ohlc=True)["ISIN0"]["high"],102);self.assertNotIn("high",records["ISIN0"]);
        self.assertEqual(len(records),110);self.assertEqual(records["ISIN0"]["close"],100);self.assertEqual(records["ISIN0"]["volume"],1000)
if __name__=="__main__":unittest.main()
