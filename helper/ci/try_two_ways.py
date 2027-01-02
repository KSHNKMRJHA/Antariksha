import ctypes as C, ctypes.wintypes as W, subprocess, sys, tempfile, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]; sys.path.insert(0, str(ROOT / "engine"))
import taskbar
u, g = C.windll.user32, C.windll.gdi32
u.GetDC.restype = W.HDC; u.GetDC.argtypes = [W.HWND]; g.GetPixel.argtypes = [W.HDC, C.c_int, C.c_int]; g.GetPixel.restype = W.DWORD
count = {"n": 0}
PAGE = b"""<!doctype html><title>Antariksha Studio</title><body style='margin:0;background:#0f0;overflow:hidden'><canvas id=c style='position:fixed;inset:0'></canvas><script>
let m=0,f=0;c.width=innerWidth;c.height=innerHeight;const g=c.getContext('webgl');(function d(){f++;g.clearColor(f%2,0,1,1);g.clear(16384);requestAnimationFrame(d)})();
addEventListener('pointermove',()=>m++);setInterval(()=>{fetch('/n?m='+m+'&f='+f);},500)</script>"""
class H(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/n"): count["last"] = self.path; b = b""
        else: b = PAGE
        self.send_response(200); self.send_header("Content-Type", "text/html"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def log_message(self, *_): pass
s = ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=s.serve_forever, daemon=True).start()
p = Path(tempfile.mkdtemp()) / "app-window-profile"; p.mkdir(); taskbar.quiet(p)
subprocess.Popen([r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", f"--app=http://127.0.0.1:{s.server_port}/", f"--user-data-dir={p}", "--no-first-run", "--no-default-browser-check", *taskbar.QUIET])
bar = taskbar._Taskbar(p, ROOT / "web" / "antariksha.ico", ROOT / "Antariksha.exe")
while not (found := bar.windows()): time.sleep(0.05)
time.sleep(2)
while not bar.fill(found[0]): time.sleep(0.05)
time.sleep(1)
t = subprocess.Popen([sys.executable, str(Path(__file__).with_name("two_ways.py")), "6", "quiet"])
dc = u.GetDC(None); t0 = time.time(); k = 0
while t.poll() is None:
    u.mouse_event(1, 5 if k // 40 % 2 else -5, 2 if k // 20 % 2 else -2, 0, 0); k += 1; time.sleep(0.02)
    if k % 50 == 0: print(f"{time.time()-t0:5.1f} sent {k} page {count.get('last')} colours {sorted({hex(g.GetPixel(dc, 200 + i * 90, 300)) for i in range(5)})}", flush=True)
time.sleep(1); print("after", count.get("last"), hex(g.GetPixel(dc, 300, 300)))
import glob, collections, json
for f in glob.glob(str(Path(__file__).parent / "rec-*.jsonl")): print(collections.Counter(json.loads(l)[0] for l in open(f)))
sys.exit(t.returncode)
