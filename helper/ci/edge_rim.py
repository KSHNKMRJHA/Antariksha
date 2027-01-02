"""The rim of the full screen in real Edge, with everything in Windows larger (125 %, 150 %, 175 %): nothing of Edge's title
bar may be left there. One row of it was enough for a red "Close" in the corner that ended the Studio at a click.
Run by helper.yml."""
import ctypes
import ctypes.wintypes as w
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

user, gdi = ctypes.windll.user32, ctypes.windll.gdi32
user.GetDC.argtypes, user.GetDC.restype = [w.HWND], w.HDC
user.ReleaseDC.argtypes = [w.HWND, w.HDC]
gdi.GetPixel.argtypes, gdi.GetPixel.restype = [w.HDC, ctypes.c_int, ctypes.c_int], w.DWORD
user.SendMessageW.argtypes, user.SendMessageW.restype = [w.HWND, w.UINT, w.WPARAM, w.LPARAM], ctypes.c_ssize_t
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
GREEN = 0x00FF00


class Page(BaseHTTPRequestHandler):
    def do_GET(self):
        body = b"<!doctype html><title>Antariksha Studio</title><body style='margin:0;background:#0f0'>"
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


def rim(bar, window):
    """On each side: how many points don't show the page, and what Windows says is there (1: the page, 20: the close button)."""
    left, top, right, bottom = bar._screen(window)
    user.SetCursorPos(right - 20, top + 300); time.sleep(0.2)
    user.SetCursorPos(right - 20, top); time.sleep(1.2)
    dc, out = user.GetDC(None), {}
    for side, points in {"top": [(x, top) for x in range(left, right, 7)], "right": [(right - 1, y) for y in range(top, bottom, 7)],
                         "bottom": [(x, bottom - 1) for x in range(left, right, 7)], "left": [(left, y) for y in range(top, bottom, 7)]}.items():
        other = sum(gdi.GetPixel(dc, x, y) != GREEN for x, y in points)
        there = sorted({user.SendMessageW(window, 0x84, 0, (y & 0xFFFF) << 16 | x & 0xFFFF) for x, y in points})
        out[side] = other, there
    user.ReleaseDC(None, dc)
    user.SetCursorPos(right // 2, bottom // 2)
    return out


def main():
    server, wrong, seen = ThreadingHTTPServer(("127.0.0.1", 0), Page), [], False
    threading.Thread(target=server.serve_forever, daemon=True).start()
    for scale in (1, 1.25, 1.5, 1.75):
        profile = Path(tempfile.mkdtemp()) / "app-window-profile"
        profile.mkdir()
        taskbar.quiet(profile)
        subprocess.Popen([EDGE, f"--app=http://127.0.0.1:{server.server_port}/", f"--user-data-dir={profile}", "--window-size=700,500",
                          f"--force-device-scale-factor={scale}", "--no-first-run", "--no-default-browser-check", *taskbar.QUIET])
        bar, end = taskbar._Taskbar(profile, ROOT / "web" / "antariksha.ico", ROOT / "Antariksha.exe"), time.time() + 40
        while not (found := bar.windows()) and time.time() < end:
            time.sleep(0.05)
        window = found[0]
        time.sleep(1.5)
        for over in (0, taskbar.OVER):
            keep, taskbar.OVER = taskbar.OVER, over
            while not bar.fill(window):
                time.sleep(0.05)
            taskbar.OVER = keep
            time.sleep(1)
            out = rim(bar, window)
            bad = any(other or there != [1] for other, there in out.values())
            print(f"{scale:.0%}, {over} dots over: {'WRONG' if bad else 'clean'} {out} page {bar._page(window)}", flush=True)
            if over and bad:
                wrong.append(f"{scale:.0%}")
            seen = seen or bad and not over
        user.PostMessageW(w.HWND(window), 0x10, 0, 0)
        time.sleep(1)
    if wrong:
        raise SystemExit("WRONG: something of Edge is left at the rim at " + ", ".join(wrong))
    print("The page reaches every rim", "" if seen else "(the fault itself did not show here)")


main()
