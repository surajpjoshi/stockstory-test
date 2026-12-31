#!/usr/bin/env python3
"""Local-only NSE dashboard with a safe manual refresh endpoint; Python stdlib."""
from __future__ import annotations
import argparse
import json
import os
import re
import secrets
import subprocess
import sys
import threading
import webbrowser
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT=Path(__file__).resolve().parent
def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")

class UpdateController:
    def __init__(self, root=ROOT):
        self.root=Path(root)
        self.token=secrets.token_urlsafe(32)
        self.lock=threading.Lock()
        self.state={"phase":"idle","kind":"constituents","run_id":None,"processed":0,"total":108,"message":"Ready to update from NSE.","log":[],"exit_code":None,"started_at":None,"finished_at":None,"snapshot_generated_at":None}
    def snapshot_time(self,filename="constituents.json"):
        try:return json.loads((self.root/"data"/filename).read_text(encoding="utf-8")).get("generated_at")
        except (OSError,ValueError,TypeError):return None
    def status(self):
        with self.lock:
            return {**self.state,"log":list(self.state["log"]),"token":self.token}
    def start(self,kind="constituents"):
        with self.lock:
            if self.state["phase"]=="running":
                return False
            run_id=secrets.token_hex(12)
            self.state={"phase":"running","kind":kind,"run_id":run_id,"processed":0,"total":108 if kind=="constituents" else 401,"message":"Connecting to official NSE sources…","log":[],"exit_code":None,"started_at":now(),"finished_at":None,"snapshot_generated_at":None,"price_generated_at":None}
            threading.Thread(target=self._run,args=(kind,),daemon=True).start()
            return True
    def _line(self,line):
        line=line.strip()
        if not line:return
        with self.lock:
            log=self.state["log"];log.append(line[:1000]);del log[:-12]
            match=re.match(r"\[(\d+)/(\d+)\]",line)
            if match:
                self.state.update(processed=int(match.group(1)),total=int(match.group(2)),message=line[:300])
            elif line.startswith("Refreshing "):
                match=re.match(r"Refreshing (\d+) (?:indices|market dates)",line)
                if match:self.state["total"]=int(match.group(1))
            elif line.startswith(("RESULT","CHANGES","PRICE RESULT")):
                self.state["message"]=line[:300]
    def _run(self,kind):
        code=None
        env={**os.environ,"PYTHONIOENCODING":"utf-8","PYTHONUNBUFFERED":"1"}
        try:
            script="update_prices.py" if kind=="prices" else "update_constituents.py"
            with subprocess.Popen([sys.executable,"-u",script,"--workers","5"],cwd=self.root,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding="utf-8",errors="replace",env=env,bufsize=1) as proc:
                for line in proc.stdout:
                    self._line(line)
                code=proc.wait()
            if code in (0,2):
                validation=subprocess.run([sys.executable,"validate_snapshot.py"],cwd=self.root,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding="utf-8",errors="replace",env=env,timeout=60)
                for line in validation.stdout.splitlines():self._line(line)
                if validation.returncode:
                    raise RuntimeError("The updated snapshot did not pass consistency validation.")
                phase="completed" if code==0 else "partial"
                message=("NSE price update completed." if kind=="prices" else "NSE constituent update completed.") if code==0 else "NSE update completed with some failed requests. Previous verified data were retained."
            else:
                phase="failed"
                message="Another update is already running." if code==3 else f"NSE update failed (exit code {code}). Check the log."
        except Exception as exc:
            phase="failed";message=f"Update failed: {exc}"
            self._line(message)
        with self.lock:
            self.state.update(phase=phase,exit_code=code,finished_at=now(),message=message,snapshot_generated_at=self.snapshot_time(),price_generated_at=self.snapshot_time("price_history.json"))

def make_handler(controller):
    class Handler(BaseHTTPRequestHandler):
        def _allowed_host(self):
            port=self.server.server_address[1]
            return self.headers.get("Host","").lower() in {f"127.0.0.1:{port}",f"localhost:{port}"}
        def _reply(self,status,body,content_type):
            self.send_response(status)
            self.send_header("Content-Type",content_type)
            self.send_header("Content-Length",str(len(body)))
            self.send_header("Cache-Control","no-store")
            self.send_header("X-Content-Type-Options","nosniff")
            self.send_header("X-Frame-Options","DENY")
            self.send_header("Referrer-Policy","no-referrer")
            self.end_headers()
            try:self.wfile.write(body)
            except (BrokenPipeError,ConnectionResetError):pass
        def _json(self,status,data):
            self._reply(status,json.dumps(data,ensure_ascii=False).encode("utf-8"),"application/json; charset=utf-8")
        def do_GET(self):
            if not self._allowed_host():
                self._json(403,{"error":"Only the local dashboard host is allowed."});return
            path=urlsplit(self.path).path
            if path=="/api/update/status":
                self._json(200,controller.status());return
            if path in {"/","/index.html","/nse-monitor.html"}:
                try:self._reply(200,(controller.root/("nse-monitor.html" if path=="/nse-monitor.html" else "index.html")).read_bytes(),"text/html; charset=utf-8")
                except OSError:self._json(503,{"error":"Dashboard is not generated. Run update_constituents.py first."})
                return
            if path=="/manifest.webmanifest" or re.fullmatch(r"/icons/stockstory-(180|192|512)\.png",path):
                try:self._reply(200,(controller.root/path.lstrip("/")).read_bytes(),"application/manifest+json" if path.endswith(".webmanifest") else "image/png")
                except OSError:self._json(404,{"error":"App asset unavailable."})
                return
            if path=="/alerts-sw.js":
                try:self._reply(200,(controller.root/"alerts-sw.js").read_bytes(),"text/javascript; charset=utf-8")
                except OSError:self._json(404,{"error":"Service worker unavailable."})
                return
            if path in {"/data/breakout_report.json","/data/alert_feed.json","/data/alert_delivery.json","/data/update_status.json","/alert_config.json"} or re.fullmatch(r"/data/breakout_shards/(hourly|daily|weekly|monthly)-\d{3}\.json",path):
                try:self._reply(200,(controller.root/path.lstrip("/")).read_bytes(),"application/json; charset=utf-8")
                except OSError:self._json(404,{"error":"Breakout report not generated yet."})
                return
            if path=="/favicon.ico":
                self._reply(204,b"","image/x-icon");return
            self._json(404,{"error":"Not found."})
        def do_POST(self):
            if not self._allowed_host():
                self._json(403,{"error":"Only the local dashboard host is allowed."});return
            path=urlsplit(self.path).path
            if path not in {"/api/update/start","/api/prices/start"}:
                self._json(404,{"error":"Not found."});return
            origin=f"http://{self.headers.get('Host')}"
            if self.headers.get("Origin")!=origin or not secrets.compare_digest(self.headers.get("X-NSE-Update-Token",""),controller.token):
                self._json(403,{"error":"Refresh requests must come from the local dashboard."});return
            if self.headers.get("Content-Length","0")!="0":
                self._json(400,{"error":"Request body is not required."});return
            started=controller.start("prices" if path=="/api/prices/start" else "constituents")
            self._json(202 if started else 409,controller.status())
        def log_message(self,format,*args):
            # Terminal remains readable while the web client polls.
            if not self.path.startswith("/api/update/status"):
                super().log_message(format,*args)
    return Handler

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port",type=int,default=8765)
    parser.add_argument("--no-browser",action="store_true")
    args=parser.parse_args()
    controller=UpdateController()
    server=ThreadingHTTPServer(("127.0.0.1",args.port),make_handler(controller))
    address=f"http://127.0.0.1:{server.server_port}/"
    print(f"Stock Story: {address}",flush=True)
    print("Keep this terminal open. Click Update from NSE or Update Prices on the dashboard. Press Ctrl+C to stop.",flush=True)
    if not args.no_browser:webbrowser.open(address)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close()
if __name__=="__main__":main()
