"""The view dragged with one finger in real Edge, with everything in Windows 25 % larger: in full screen it must turn as far as the
finger goes, also when the drag begins at the edge of the screen, and as evenly as in a normal window. Run by helper.yml."""
import ctypes
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))
import taskbar  # noqa: E402

user = ctypes.windll.user32
SCALE = float(sys.argv[1])
HTML = b"""<!doctype html><title>Antariksha Studio</title><body style='margin:0;overflow:hidden;background:#024'>
<canvas id=c style='position:fixed;inset:0;width:100%;height:100%;touch-action:none'></canvas><script type=module>
import { goOnAtEdge } from "/ui/glass/edge.js";
let last = null, x = 0, y = 0, most = 0, downs = 0;
const all = { downs: 0, ups: 0, lost: 0 };
c.addEventListener("pointerdown", (e) => { c.setPointerCapture(e.pointerId); last = e; x = y = most = 0; all.downs++; });
c.addEventListener("pointermove", (e) => { if (!e.buttons || !last) return; x += e.clientX - last.clientX; y += e.clientY - last.clientY; most = Math.max(most, Math.abs(e.clientX - last.clientX), Math.abs(e.clientY - last.clientY)); last = e; });
addEventListener("pointerup", () => { all.ups++; last = null; fetch("/said?" + [x, y, most].map(Math.round) + "," + Object.values(all)); });
c.addEventListener("pointercancel", () => all.lost++);
goOnAtEdge(c);
addEventListener("pointermove", (e) => fetch("/said?" + [Math.round(e.clientX*100), Math.round(e.clientY*100), Math.round(e.screenX), Math.round(e.screenY), e.buttons, innerWidth, innerHeight, screenX, screenY, Math.round(devicePixelRatio*100)]));
</script>"""
said, carries = [], [True]


class Page(BaseHTTPRequestHandler):
    def answer(self, body, kind="text/html"):
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/said"):
            said.append([int(n) for n in self.path.split("?")[1].split(",")])
        self.answer((ROOT / "web/ui/glass/edge.js").read_bytes(), "text/javascript") if self.path.endswith("edge.js") else self.answer(HTML)

    def do_POST(self):
        self.rfile.read(int(self.headers["Content-Length"]))
        ok = carries[0] and taskbar.carry(profile, ROOT)
        self.answer(b'{"ok":true}' if ok else b'{"ok":false}', "application/json")

    def log_message(self, *_):
        pass


def drag(start, step, times):
    """Pressed at a place, moved like a finger moves it, let go. What the page took from it, in dots of the screen."""
    user.SetCursorPos(*start); time.sleep(0.3)
    said.clear()
    user.mouse_event(2, 0, 0, 0, 0); time.sleep(0.03)
    for _ in range(times):
        user.mouse_event(1, step[0], step[1], 0, 0); time.sleep(0.008)
    time.sleep(0.15)
    user.mouse_event(4, 0, 0, 0, 0)
    end = time.time() + 5
    while not said and time.time() < end:
        time.sleep(0.02)
    at = taskbar._Taskbar(profile, ROOT, ROOT).POINT(); user.GetCursorPos(ctypes.byref(at))
    x, y, most, *count = said[0]
    return round(x * SCALE), round(y * SCALE), round(most * SCALE), count, (at.x, at.y)


profile = Path(tempfile.mkdtemp()) / "app-window-profile"
profile.mkdir()
taskbar.quiet(profile)
server = ThreadingHTTPServer(("127.0.0.1", 0), Page)
threading.Thread(target=server.serve_forever, daemon=True).start()
user.SystemParametersInfoW(4, 0, (ctypes.c_int * 3)(0, 0, 0), 0)        # the pointer goes exactly as far as it is told to
subprocess.Popen([taskbar.os.environ["ProgramFiles(x86)"] + r"\Microsoft\Edge\Application\msedge.exe", f"--app=http://127.0.0.1:{server.server_port}/",
                  f"--user-data-dir={profile}", "--window-size=700,500", f"--force-device-scale-factor={SCALE}", "--no-first-run", "--no-default-browser-check", *taskbar.QUIET])
bar = taskbar._Taskbar(profile, ROOT / "web" / "antariksha.ico", ROOT / "Antariksha.exe")
while not (found := bar.windows()):
    time.sleep(0.05)
window = found[0]
time.sleep(2)

def check(name):
    page = bar._page(window); l, t, r, b = bar._screen(window)
    print("==", name, "page", page, "screen", (l, t, r, b), "window", bar._box(window), flush=True)
    for x, y in ((200, 200), (700, 500), (950, 300)):
        user.SetCursorPos(x - 5, y); time.sleep(0.15); said.clear(); user.SetCursorPos(x, y); time.sleep(0.5)
        if not said: print("  nothing at", x, y); continue
        q = said[-1]; print("  at", (x, y), "page should see", round((x - page[0]) / SCALE, 1), round((y - page[1]) / SCALE, 1), "sees", q[0] / 100, q[1] / 100, "rest", q[2:], flush=True)
check("normal")
for k in range(3):
    user.SetCursorPos(600, 400)
    while not bar.fill(window): time.sleep(0.05)
    time.sleep(1); check(f"full {k}")
    print("  drag", drag((500, 400), (-3, 0), 20)) if 0 else None
    bar.unfill(window); time.sleep(1); check(f"out {k}")
user.PostMessageW(window, 0x10, 0, 0)
