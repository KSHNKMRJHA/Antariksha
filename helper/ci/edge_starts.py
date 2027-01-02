"""Many starts of the window in real Edge while the engine calculates, and the taskbar: it must stay behind the Studio.
Run by helper.yml."""
import ctypes
import ctypes.wintypes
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
user.WindowFromPoint.argtypes, user.WindowFromPoint.restype = [ctypes.wintypes.POINT], ctypes.c_void_p
user.GetAncestor.argtypes, user.GetAncestor.restype = [ctypes.c_void_p, ctypes.c_uint], ctypes.c_void_p
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
slow = 0.0


class Page(BaseHTTPRequestHandler):
    def do_GET(self):
        time.sleep(slow)
        body = b"<!doctype html><title>Antariksha Studio</title><body style='background:#123'>"
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


def start(server):
    profile = Path(tempfile.mkdtemp()) / "app-window-profile"
    profile.mkdir()
    taskbar.quiet(profile)
    taskbar.keep_icon(profile, ROOT, lambda: True)
    subprocess.Popen([EDGE, f"--app=http://127.0.0.1:{server.server_port}/", f"--user-data-dir={profile}", "--window-size=900,600",
                      "--no-first-run", "--no-default-browser-check", *taskbar.QUIET])
    bar, end = taskbar._Taskbar(profile, ROOT / "web" / "antariksha.ico", ROOT / "Antariksha.exe"), time.time() + 40
    while not (found := bar.windows(early=True)) and time.time() < end:
        time.sleep(0.01)
    return bar, found[0]


def until(what, seconds):
    began = time.time()
    while not what():
        if time.time() - began > seconds:
            return None
        time.sleep(0.01)
    return round(time.time() - began, 2)


def main():
    global slow
    wrong, server = [], ThreadingHTTPServer(("127.0.0.1", 0), Page)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    sys.setswitchinterval(0.0005)
    busy = [True]

    def work():
        while busy[0]:
            sum(i * i for i in range(20000))

    threading.Thread(target=work, daemon=True).start()
    for n, slow in enumerate((0, 0, 4, 0, 4, 0)):
        bar, window = start(server)
        covered = until(lambda: bar.covers(window), 10)
        exact = until(lambda: bar._page(window) == bar._screen(window), 15)
        print(f"start {n + 1}, page after {slow} s: covers the screen after {covered} s, exact {exact} s later", flush=True)
        if covered is None or covered > 1.5 or exact is None:
            wrong.append(f"start {n + 1}")
        if n < 5:
            user.PostMessageW(ctypes.c_void_p(window), 0x10, 0, 0)
            time.sleep(1)
    busy[0] = False

    def front():
        """Whose window is seen at the bottom, where the taskbar lies."""
        left, _, right, bottom = bar._screen(window)
        seen = []
        for x in (left + 20, (left + right) // 2, right - 20):
            top = user.GetAncestor(user.WindowFromPoint(ctypes.wintypes.POINT(x, bottom - 12)), 2)
            seen.append("studio" if top == window else bar._text(bar.user.GetClassNameW, top))
        return seen

    def away_and_back():
        other = subprocess.Popen(["notepad.exe"])
        time.sleep(2.5)
        between = front()
        other.kill()
        time.sleep(0.5)
        user.keybd_event(0x12, 0, 0, 0); user.keybd_event(0x12, 0, 2, 0)       # lets this program choose the window in front
        user.SetForegroundWindow(ctypes.c_void_p(window))
        time.sleep(1.5)
        return between, front(), user.GetForegroundWindow() == window

    with taskbar._lock:                     # the watch waits meanwhile
        bar._mark(window, False)
        print("not told the taskbar:", away_and_back())
    time.sleep(2.5)
    told = away_and_back()
    print("told the taskbar:", told)
    if told[1] != ["studio"] * 3:
        wrong.append("the taskbar lies over the Studio")
    user.keybd_event(0x5B, 0, 0, 0); user.keybd_event(0x5B, 0, 2, 0); time.sleep(2)
    print("start menu open:", front())
    user.keybd_event(0x5B, 0, 0, 0); user.keybd_event(0x5B, 0, 2, 0); time.sleep(3)
    print("start menu closed:", front(), user.GetForegroundWindow() == window)
    user.PostMessageW(ctypes.c_void_p(window), 0x10, 0, 0)
    time.sleep(1)
    if wrong:
        raise SystemExit("WRONG: " + ", ".join(wrong))
    print("Every start filled the screen, and the taskbar stays behind")


main()
