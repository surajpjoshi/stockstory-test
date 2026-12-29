"""Integration-test the local refresh API using an isolated fake updater."""
import json, threading, tempfile, time, urllib.request, urllib.error, unittest
from pathlib import Path
from http.server import ThreadingHTTPServer
from dashboard_server import UpdateController, make_handler

class ManualRefreshTests(unittest.TestCase):
    def test_local_request_and_progress(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/"index.html").write_text("<!doctype html><title>Test</title>",encoding="utf-8")
            (root/"nse-monitor.html").write_text("<!doctype html><title>Index monitor</title>",encoding="utf-8")
            (root/"data").mkdir()
            (root/"data/constituents.json").write_text('{"generated_at":"baseline"}')
            (root/"update_constituents.py").write_text(
                'import time,json\nfrom pathlib import Path\nprint("Refreshing 2 indices (universe 2)",flush=True)\nprint("[1/2] Test index: verified (1)",flush=True)\ntime.sleep(.25)\nprint("[2/2] Test index: verified (1)",flush=True)\nPath("data/constituents.json").write_text(json.dumps({"generated_at":"refreshed"}))\nprint("CHANGES 1 added, 0 removed",flush=True)\n',encoding="utf-8")
            (root/"update_prices.py").write_text(
                'import time,json\nfrom pathlib import Path\nprint("[1/2] 2026-12-24: index=ok (1), stocks=ok (1)",flush=True)\ntime.sleep(.25)\nprint("[2/2] 2026-12-28: index=ok (1), stocks=ok (1)",flush=True)\nPath("data/price_history.json").write_text(json.dumps({"generated_at":"prices-refreshed"}))\nprint("PRICE RESULT 2 market sessions; 1 indices; 1 securities",flush=True)\n',encoding="utf-8")
            (root/"validate_snapshot.py").write_text('print("Validated")\n',encoding="utf-8")
            controller=UpdateController(root)
            server=ThreadingHTTPServer(("127.0.0.1",0),make_handler(controller))
            thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            url=f"http://127.0.0.1:{server.server_port}"
            try:
                with urllib.request.urlopen(url+"/nse-monitor.html") as r:self.assertIn(b"Index monitor",r.read())
                with urllib.request.urlopen(url+"/") as r:self.assertIn(b"Test",r.read())
                def status():
                    with urllib.request.urlopen(url+"/api/update/status") as r:return json.load(r)
                self.assertEqual(status()["phase"],"idle")
                token=status()["token"]
                bad=urllib.request.Request(url+"/api/update/start",method="POST",headers={"Origin":"https://example.test","X-NSE-Update-Token":token})
                with self.assertRaises(urllib.error.HTTPError) as cm:urllib.request.urlopen(bad)
                self.assertEqual(cm.exception.code,403)
                good=lambda:urllib.request.Request(url+"/api/update/start",method="POST",headers={"Origin":url,"X-NSE-Update-Token":token})
                with urllib.request.urlopen(good()) as r:self.assertEqual(r.status,202)
                with self.assertRaises(urllib.error.HTTPError) as cm:urllib.request.urlopen(good())
                self.assertEqual(cm.exception.code,409)
                for _ in range(100):
                    state=status()
                    if state["phase"]!="running":break
                    time.sleep(.05)
                self.assertEqual(state["phase"],"completed")
                self.assertEqual(state["processed"],2)
                self.assertEqual(state["snapshot_generated_at"],"refreshed")
                self.assertTrue(any("CHANGES 1 added" in line for line in state["log"]))
                price_req=urllib.request.Request(url+"/api/prices/start",method="POST",headers={"Origin":url,"X-NSE-Update-Token":token})
                with urllib.request.urlopen(price_req) as r:self.assertEqual(r.status,202)
                for _ in range(100):
                    state=status()
                    if state["phase"]!="running":break
                    time.sleep(.05)
                self.assertEqual(state["phase"],"completed")
                self.assertEqual(state["kind"],"prices")
                self.assertEqual(state["processed"],2)
                self.assertEqual(state["price_generated_at"],"prices-refreshed")
            finally:
                server.shutdown();server.server_close();thread.join(timeout=2)
if __name__=="__main__":unittest.main()
