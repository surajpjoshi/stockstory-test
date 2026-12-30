import csv,io,json,unittest,zipfile,tempfile
from pathlib import Path
from unittest.mock import patch
import momentum_refresh as refresh_module
from datetime import date
from momentum_engine import *
from momentum_refresh import parse_stock_file,parse_nifty

def fixture(start="2024-02-01",end="2025-04-10"):
    cache={"index":{},"closed":[],"quotes":{}}
    k=0
    for d in days(start,end):
        if date.fromisoformat(d).weekday()>=5:cache["closed"].append(d);continue
        k+=1;cache["index"][d]=1000+k
        cache["quotes"][d]={f"I{i}":[100+k*(i+1)*.05,101+k*(i+1)*.05,300_000_000 if i!=11 else LIQUIDITY] for i in range(12)}
    members={f"I{i}":{"symbol":f"S{i}","company":f"Stock {i}"} for i in range(12)}
    return cache,members

def signal(m,date,ordering,regime="invest"):
    rs=[{"key":f"I{i}","symbol":f"S{i}","company":f"Stock {i}","rank":n,"return":20-n,"turnover":300_000_000} for n,i in enumerate(ordering,1)]
    return {"date":date,"universe_size":12,"eligible":len(rs),"coverage":12,"ranks":rs,"base":"2024-06-28","dma":m.index[date]-10,"nifty":m.index[date],"regime":regime,"rank_error":None}

class MomentumTests(unittest.TestCase):
    def test_exact_signal_sma_turnover_no_lookahead(self):
        cache,mem=fixture();m=Market(cache);d="2024-12-31";s=m.signal(d,mem)
        self.assertEqual(s["base"],"2024-06-28");self.assertEqual(s["coverage"],12);self.assertEqual(s["eligible"],11)
        self.assertEqual(s["ranks"][0]["key"],"I10");self.assertEqual(s["regime"],"invest")
        window=m.dates[m.pos[d]-199:m.pos[d]+1];self.assertEqual(len(window),200)
        self.assertAlmostEqual(s["dma"],sum(m.index[x] for x in window)/200,places=6)
        # Modify the future without changing any month-end signal.
        cache["quotes"]["2025-01-01"]["I0"]=[1,100000,1]
        self.assertEqual(s,Market(cache).signal(d,mem))
        # Do not treat exactly INR 20 crore as above the threshold.
        self.assertNotIn("I11",[r["key"] for r in s["ranks"]])
        del cache["quotes"]["2024-12-30"]
        self.assertIn("archive",Market(cache).signal(d,mem)["rank_error"])
    def test_buffer_cash_filter_fees_next_open(self):
        cache,mem=fixture();m=Market(cache)
        sigs={"2024-12-31":signal(m,"2024-12-31",list(range(12))),
              "2025-01-31":signal(m,"2025-01-31",[5,6,7,8,9,1,2,3,4,10,0,11]),
              "2025-02-28":signal(m,"2025-02-28",[5,6,7,8,9,1,2,3,4,10,0,11],"cash"),
              "2025-03-31":signal(m,"2025-03-31",list(range(12)))}
        p=simulate(m,"Nifty 200","filtered","2025-01-01","2025-03-31",sigs)
        jan,feb,mar=p["months"]
        self.assertEqual(jan["buys"],5);self.assertEqual(jan["execution"],"2025-01-01")
        first=jan["trades"][0];self.assertEqual(first["price"],cache["quotes"]["2025-01-01"]["I0"][0])
        self.assertEqual(first["qty"],math.floor(200000/(first["price"]*(1+COST_RATE))))
        self.assertAlmostEqual(first["fee"],amt(first["gross"]*COST_RATE))
        self.assertEqual((feb["buys"],feb["sells"],feb["holds"]),(1,1,4))
        self.assertEqual([t["key"] for t in feb["trades"] if t["action"]=="SELL"],["I0"])
        self.assertEqual([t["key"] for t in feb["trades"] if t["action"]=="BUY"],["I5"])
        self.assertEqual(set(h["key"] for h in feb["holdings"]),{"I1","I2","I3","I4","I5"})
        self.assertEqual(mar["regime"],"cash");self.assertEqual((mar["sells"],mar["buys"]),(5,0))
        self.assertEqual(mar["cash"],mar["closing"]);self.assertEqual(len(p["holdings"]),0)
        self.assertEqual(p["summary"]["closed"],6)
        basic=simulate(m,"Nifty 200","basic","2025-01-01","2025-03-31",sigs)
        self.assertEqual(basic["months"][2]["sells"],0);self.assertEqual(len(basic["holdings"]),5)
        self.assertAlmostEqual(p["summary"]["return"],pct(p["summary"]["value"],CAPITAL))
        self.assertEqual(p["summary"]["fees"],amt(sum(t["fee"] for t in p["trades"])))
        apr=simulate(m,"Nifty 200","filtered","2025-01-01","2025-04-10",sigs)
        self.assertEqual(apr["months"][-1]["buys"],5);self.assertEqual(apr["months"][-1]["status"],"partial")
    def test_missing_fill_blocks_without_fake_trade(self):
        cache,mem=fixture();m=Market(cache);sd="2024-12-31";sig=signal(m,sd,list(range(12)))
        cache["quotes"]["2025-01-01"]["I0"][0]=None
        p=simulate(Market(cache),"Nifty 200","basic","2025-01-01","2025-03-31",{sd:sig})
        self.assertEqual(p["status"],"blocked");self.assertEqual(p["trades"],[])
        self.assertIsNone(p["summary"]["return"]);self.assertIn("opening price",p["warning"])
        self.assertIsNone(p["months"][0]["closing"])
    def test_pending_paper_and_four_portfolios(self):
        cache,mem=fixture();snapshot={"indices":[{"name":u,"stocks":[{"isin":k,**v} for k,v in mem.items()]} for u in UNIVERSES]}
        report=build_report(cache,snapshot,{},"test")
        self.assertEqual(len(report["sections"]["backtest"]),4);self.assertEqual(len(report["sections"]["paper"]),4)
        self.assertTrue(all(p["status"]=="pending" for p in report["sections"]["paper"]))
        self.assertTrue(all(p["summary"]["value"]==CAPITAL for p in report["sections"]["paper"]))
        # No look-ahead: paper uses archived, dated month-end membership.
        cache2,mem2=fixture("2024-02-01","2027-01-05")
        paper={"members":{"2026-12":{"as_of":"2026-12-31","captured_at":"2026-12-31","groups":{u:mem2 for u in UNIVERSES}}},"signals":{}}
        report2=build_report(cache2,snapshot,paper,"test2")
        self.assertEqual(len(paper["signals"]),2)
        self.assertTrue(all(p["trades"][0]["date"]=="2027-01-01" for p in report2["sections"]["paper"]))
        before=json.dumps(paper["signals"],sort_keys=True)
        snapshot["indices"][0]["stocks"]=[]
        build_report(cache2,snapshot,paper,"test3")
        self.assertEqual(before,json.dumps(paper["signals"],sort_keys=True))
    def test_refresh_paths_and_persist_report(self):
        self.assertEqual(refresh_module.DATA,refresh_module.ROOT/"data")
        cache,mem=fixture()
        snapshot={"indices":[{"name":u,"stocks":[{"isin":k,**v} for k,v in mem.items()]} for u in UNIVERSES]+[{"id":"n50","name":"Nifty 50"}]}
        ds=sorted(cache["index"])
        history={"dates":ds,"coverage":{},"indices":{"n50":{"closes":[cache["index"][d] for d in ds]}}}
        with tempfile.TemporaryDirectory() as td:
            folder=Path(td)
            (folder/"constituents.json").write_text(json.dumps(snapshot));(folder/"price_history.json").write_text(json.dumps(history))
            with patch.multiple(refresh_module,DATA=folder,CACHE=folder/"momentum_market.json.gz",PAPER=folder/"momentum_paper.json",REPORT=folder/"momentum_report.json",render=lambda s:None):
                refresh_module.save_cache(cache)
                self.assertEqual(refresh_module.load_cache()["index"],cache["index"])
                self.assertEqual(refresh_module.refresh(1),0)
                report=json.loads((folder/"momentum_report.json").read_text())
                self.assertEqual(len(report["sections"]["backtest"]),4)
                self.assertTrue((folder/"momentum_paper.json").is_file())
                self.assertTrue(report["stock_sessions"]>0)
    def test_udiff_legacy_parsers(self):
        for legacy in (False,True):
            d=date(2024,6,28) if legacy else date(2026,12,29)
            headers=["TIMESTAMP","ISIN","SERIES","OPEN","CLOSE","TOTTRDVAL"] if legacy else ["TradDt","ISIN","SctySrs","OpnPric","ClsPric","TtlTrfVal"]
            f=io.StringIO();w=csv.writer(f);w.writerow(headers)
            for i in range(110):w.writerow([d.strftime("%d-%b-%Y") if legacy else d.isoformat(),f"I{i}","EQ",100,110,300000000])
            w.writerow([d.strftime("%d-%b-%Y") if legacy else d.isoformat(),"I0","BE",200,220,500000000])
            b=io.BytesIO()
            with zipfile.ZipFile(b,"w") as z:z.writestr("bhav.csv",f.getvalue())
            self.assertEqual(parse_stock_file(b.getvalue(),d,legacy)["I0"],[100,110,300000000])
            with self.assertRaises(ValueError):parse_stock_file(b.getvalue(),date(2026,1,1),legacy)
        self.assertEqual(parse_nifty(b"Index Name,Index Date,Closing Index Value\nNifty 50,29-12-2026,25000\n",date(2026,12,29)),25000)
if __name__=="__main__":unittest.main()
