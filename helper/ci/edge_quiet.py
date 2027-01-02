"""Edge with a small page and the Studio's web/ui/program.js: no menu, note, bar or bubble of the browser may open.
Each of those is a window of its own in Windows, so they are counted. Run by helper.yml."""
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
PAGE = """<!doctype html><title>Antariksha</title><script src="/program.js"></script>
<body style="margin:0;font:28px sans-serif;background:#123;color:#fff"><p style="position:absolute;left:100px;top:150px;margin:0">Jupiter is the biggest planet and has many moons.</p>
<a id="a" href="https://example.com/long/address" target="_blank" title="A note" style="position:absolute;left:100px;top:280px;color:gold">A link to somewhere else</a>
<input name="email" style="position:absolute;left:100px;top:380px;font-size:28px"><script>let mic = '-'; addEventListener('dblclick', (e) => { if (e.target.name) navigator.mediaDevices.getUserMedia({ audio: true }).then((s) => { mic = 'open'; s.getTracks().forEach((t) => t.stop()) }, (x) => { mic = x.name }) }); let n = 0, k = ''; addEventListener('keydown', (e) => { n++; k = e.key + (e.defaultPrevented ? ' off' : ' on') });
setInterval(() => { document.title = ['Antariksha', matchMedia('(display-mode: browser)').matches ? 'TAB' : 'PROGRAM', 'chosen=' + getSelection(), 'mic=' + mic, 'href=' + a.hasAttribute('href'), 'loads=' + performance.timeOrigin, n, k, innerWidth + 'x' + innerHeight].join(' | ') }, 100)</script>"""


class Files(BaseHTTPRequestHandler):
    def do_GET(self):
        body = (ROOT / "web" / "ui" / "program.js").read_bytes() if self.path == "/program.js" else PAGE.encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/javascript" if self.path == "/program.js" else "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


def press(*keys):
    for k in keys:
        user.keybd_event(k, 0, 0, 0)
    time.sleep(0.1)
    for k in reversed(keys):
        user.keybd_event(k, 0, 2, 0)


def click(x, y, times=1, right=False):
    user.SetCursorPos(x, y)
    time.sleep(0.3)
    for _ in range(times):
        user.mouse_event(8 if right else 2, 0, 0, 0, 0)
        user.mouse_event(16 if right else 4, 0, 0, 0, 0)
        time.sleep(0.05)


def names():
    """What Edge calls its switches, to find the one for a new kind of pop-up."""
    import glob
    import re
    found = set()
    for f in glob.glob(r"C:\Program Files (x86)\Microsoft\Edge\Application\*\msedge.dll"):
        found |= {m.decode() for m in re.findall(rb"[A-Za-z0-9_.\-]*(?:[Mm]ini_?-?[Mm]enu|quick_search|QuickSearch)[A-Za-z0-9_.\-]*", Path(f).read_bytes())}
    print("\n".join(sorted(n for n in found if len(n) < 90)))


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), Files)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    profile = Path(tempfile.mkdtemp()) / "app-window-profile"
    profile.mkdir()
    taskbar.quiet(profile, f"http://127.0.0.1:{server.server_port}/", True)
    taskbar.keep_icon(profile, ROOT, lambda: True)
    edge = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
    subprocess.Popen([edge, f"--app=http://127.0.0.1:{server.server_port}/", f"--user-data-dir={profile}", "--window-size=1600,960",
                      "--no-first-run", "--no-default-browser-check", "--use-fake-device-for-media-stream", *taskbar.QUIET])
    bar, end = taskbar._Taskbar(profile, ROOT / "web" / "antariksha.ico", ROOT / "Antariksha.exe"), time.time() + 60
    while not (found := bar.windows()) and time.time() < end:
        time.sleep(0.1)
    window, wrong = found[0], []
    time.sleep(6)

    def others():
        browser, seen = bar._browser(), []

        def visit(w, _):
            if w != window and user.IsWindowVisible(ctypes.c_void_p(w)) and bar._process(w) == browser:
                left, top, right, bottom = bar._box(w)
                if right - left > 2 and bottom - top > 2:
                    seen.append((bar._text(bar.user.GetClassNameW, w), bar._text(bar.user.GetWindowTextW, w)[:60], (left, top, right, bottom)))
            return True

        bar.user.EnumWindows(bar.VISIT(visit), 0)
        return seen

    def look(name):
        time.sleep(1.6)
        seen, title = others(), bar._text(bar.user.GetWindowTextW, window)
        print(f"{name}: {title}\n    other windows: {seen}", flush=True)
        if seen or bar._page(window) != bar._screen(window):
            wrong.append(name)
        return title

    loads = look("open").split("loads=")[1].split(" ")[0]
    click(160, 165, 2)
    look("a word chosen")
    click(160, 165, right=True)
    look("right button on it")
    user.SetCursorPos(600, 600); time.sleep(0.3); user.SetCursorPos(180, 295); time.sleep(0.2); user.SetCursorPos(184, 297)
    look("pointer on a link")
    click(200, 400)
    look("in a field")
    click(200, 400, 2)
    if "mic=open" not in look("the microphone"):
        wrong.append("the microphone did not open")
    for name, keys in {"Ctrl F": (0x11, 0x46), "Ctrl P": (0x11, 0x50), "F5": (0x74,), "Ctrl R": (0x11, 0x52), "Ctrl +": (0x11, 0xBB), "F12": (0x7B,), "Ctrl S": (0x11, 0x53), "Ctrl H": (0x11, 0x48),
                       "Ctrl J": (0x11, 0x4A), "Ctrl N": (0x11, 0x4E), "Ctrl T": (0x11, 0x54), "Ctrl W": (0x11, 0x57), "F7": (0x76,), "Ctrl Shift S": (0x11, 0x10, 0x53), "Alt": (0x12,), "Esc": (0x1B,)}.items():
        press(*keys)
        title = look(name)
        if loads not in title:
            wrong.append(f"{name} loaded the page anew")
    user.PostMessageW(ctypes.c_void_p(window), 0x10, 0, 0)
    time.sleep(2)
    if wrong:
        raise SystemExit("WRONG: " + ", ".join(wrong))
    print("Nothing of the browser showed")


names() if "--names" in sys.argv else main()
