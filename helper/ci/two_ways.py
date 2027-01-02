# Two parts in full screen, one after the other: as it is, then drawn through Windows' own desktop. See below for what is written down:
# touchpad reports, mouse movement, pointer place. No keys, no titles, no screen picture. At the end the window is as before.
import ctypes as C, ctypes.wintypes as W, json, os, sys, time, winsound
PART = float(sys.argv[1]) if len(sys.argv) > 1 else 25
here = os.path.dirname(os.path.abspath(__file__)); tag = time.strftime("%H%M%S")
u = C.WinDLL("user32", use_last_error=True); P = C.c_void_p
try: C.windll.shcore.SetProcessDpiAwareness(2)
except Exception: pass
class RID(C.Structure): _fields_ = [("page", C.c_ushort), ("usage", C.c_ushort), ("flags", W.DWORD), ("hwnd", W.HWND)]
class CI(C.Structure): _fields_ = [("size", W.DWORD), ("flags", W.DWORD), ("h", P), ("pt", W.POINT)]
u.CreateWindowExW.restype = W.HWND
u.CreateWindowExW.argtypes = [W.DWORD, W.LPCWSTR, W.LPCWSTR, W.DWORD] + [C.c_int] * 4 + [P, P, P, P]
u.GetRawInputData.argtypes = [P, C.c_uint, P, C.POINTER(C.c_uint), C.c_uint]
u.GetForegroundWindow.restype = W.HWND
u.GetWindowLongPtrW.argtypes, u.GetWindowLongPtrW.restype = [W.HWND, C.c_int], C.c_ssize_t
u.SetWindowLongPtrW.argtypes, u.SetWindowLongPtrW.restype = [W.HWND, C.c_int, C.c_ssize_t], C.c_ssize_t
u.SetLayeredWindowAttributes.argtypes = [W.HWND, W.DWORD, C.c_ubyte, W.DWORD]
VISIT = C.WINFUNCTYPE(W.BOOL, W.HWND, W.LPARAM)

def studio():
    wide, high, found = u.GetSystemMetrics(0), u.GetSystemMetrics(1), []
    def visit(h, _):
        b = C.create_unicode_buffer(200); r = W.RECT()
        u.GetClassNameW(W.HWND(h), b, 200)
        if b.value == "Chrome_WidgetWin_1" and u.IsWindowVisible(W.HWND(h)) and not u.IsIconic(W.HWND(h)):
            u.GetWindowTextW(W.HWND(h), b, 200); u.GetWindowRect(W.HWND(h), C.byref(r))
            if "Antariksha" in b.value and r.left <= 0 and r.top <= 0 and r.right >= wide and r.bottom >= high: found.append(h)
        return True
    u.EnumWindows(VISIT(visit), 0)
    return found

def beep(n):
    if "quiet" not in sys.argv:
        for _ in range(n): winsound.Beep(880, 160); time.sleep(0.06)

found = studio()
if len(found) != 1: sys.exit(f"{len(found)} Studio windows in full screen: nothing was done")
win = found[0]; before = u.GetWindowLongPtrW(win, -20)
if before & 0x80000: sys.exit("the window is already layered: nothing was done")
hwnd = u.CreateWindowExW(0, "STATIC", "rec", 0, 0, 0, 0, 0, P(-3), None, None, None)
for page, usage in ((1, 2), (13, 5)):
    r = RID(page, usage, 0x100, hwnd); print("listen", page, usage, bool(u.RegisterRawInputDevices(C.byref(r), 1, C.sizeof(r))), flush=True)
out = open(os.path.join(here, f"rec-{tag}.jsonl"), "w"); w = lambda *a: out.write(json.dumps(a) + "\n")
w("start", time.time()); beep(1)
t0 = time.perf_counter(); last = None; nexts = prev = 0; part = 1; msg = W.MSG()
try:
    while (t := time.perf_counter() - t0) < 2 * PART:
        if part == 1 and t >= PART:
            part = 2; u.SetWindowLongPtrW(win, -20, before | 0x80000); ok = bool(u.SetLayeredWindowAttributes(win, 0, 254, 2))
            w("part 2", round(t, 3), ok); print("part 2", ok, flush=True); beep(2); t = time.perf_counter() - t0
        elif t - prev > 0.05: w("gap", round(t, 4), round(t - prev, 4))
        prev = t
        while u.PeekMessageW(C.byref(msg), None, 0, 0, 1):
            if msg.message != 0xFF: u.DispatchMessageW(C.byref(msg)); continue
            n = C.c_uint(); u.GetRawInputData(P(msg.lParam), 0x10000003, None, C.byref(n), 24)
            b = C.create_string_buffer(n.value); u.GetRawInputData(P(msg.lParam), 0x10000003, b, C.byref(n), 24); d = b.raw; kind = d[0]
            num = lambda a, z, s=False: int.from_bytes(d[a:z], "little", signed=s)
            if kind == 0: w("mouse", round(t, 4), num(24, 26), num(28, 30), num(36, 40, True), num(40, 44, True))
            elif kind == 2: w("pad", round(t, 4), d[32:].hex())
        if t >= nexts:
            nexts = t + 0.01; ci = CI(C.sizeof(CI)); u.GetCursorInfo(C.byref(ci))
            now = [ci.pt.x, ci.pt.y, ci.flags, u.GetForegroundWindow() == win]
            if now != last: w("at", round(t, 4), *now); last = now
        time.sleep(0.002)
finally:
    u.SetWindowLongPtrW(win, -20, before); u.RedrawWindow(W.HWND(win), None, None, 0x485)
    print("window as before", u.GetWindowLongPtrW(win, -20) == before, flush=True); out.close(); beep(3)
print("done", tag)
