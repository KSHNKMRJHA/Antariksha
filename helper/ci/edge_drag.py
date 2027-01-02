"""The view dragged with one finger in real Edge, with everything in Windows 25 % larger: in full screen it must turn as far as the
finger goes, also when the drag begins at the edge of the screen, and as evenly as in a normal window. Run by helper.yml."""
import ctypes
import json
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
SCALE = 1.25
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
        at = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        ok = carries[0] and taskbar.carry(profile, ROOT, (at["x"], at["y"]))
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
    time.sleep(0.2)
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
page = bar._page(window)
middle = (page[0] + page[2]) // 2, (page[1] + page[3]) // 2
print("normal window", drag(middle, (-6, 0), 40), flush=True)
while not bar.fill(window):
    time.sleep(0.05)
time.sleep(1)
left, top, right, bottom = bar._screen(window)
middle, wrong = ((left + right) // 2, (top + bottom) // 2), []
carries[0] = False
print("before: begun at the left edge, 600 further left:", drag((left, middle[1]), (-6, 0), 100), flush=True)
carries[0] = True
for name, start, step, times in (("middle, left", middle, (-9, 0), 400), ("middle, right", middle, (9, 0), 400), ("middle, up", middle, (0, -7), 300), ("slanting", middle, (-8, 5), 400),
                                 ("begun at the left edge", (left, middle[1]), (-6, 0), 100), ("begun in the corner", (right - 1, bottom - 1), (6, 6), 200), ("short, inside", middle, (3, 2), 30), ("again at once", middle, (-9, 0), 300)):
    x, y, most, count, at = drag(start, step, times)
    want = step[0] * times, step[1] * times
    slack = 150 if name.startswith("begun") else 40      # a tenth of a second passes at the edge before it goes on: that was no tap
    bad = abs(x - want[0]) > slack + abs(want[0]) * 0.03 or abs(y - want[1]) > slack + abs(want[1]) * 0.03 or most > 250 or count[0] != count[1] or count[2] or abs(at[0] - start[0]) > 3 + (abs(want[0]) if name == "short, inside" else 0)
    print("WRONG" if bad else "right", name, "told", want, "turned", (x, y), "largest step", most, count, "pointer at", at, flush=True)
    if bad:
        wrong.append(name)
user.SetCursorPos(right - 1, middle[1]); time.sleep(0.3); said.clear()
user.mouse_event(2, 0, 0, 0, 0); time.sleep(0.05); user.mouse_event(4, 0, 0, 0, 0); time.sleep(0.6)
at = bar.POINT(); user.GetCursorPos(ctypes.byref(at))
print("tap at the right edge: pointer", at.x, at.y, "moved", said, flush=True)
if at.x != right - 1 or not said or said[0][:2] != [0, 0]:
    wrong.append("tap at the edge")
user.PostMessageW(window, 0x10, 0, 0)
if wrong:
    raise SystemExit("WRONG: " + ", ".join(wrong))
