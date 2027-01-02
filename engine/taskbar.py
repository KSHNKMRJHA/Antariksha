"""Windows: Antariksha's own logo and name in the taskbar, and its full screen.

The Studio's window is drawn by the browser engine on the PC (Edge, Chrome or Brave). Windows takes such a
window for a part of that browser: it groups it under the browser's name, and a pinned button gets the
browser's icon and opens the browser. This gives the window what a program of its own has: an application
id, the logo, a name and the command that starts it.

Edge sets its own values when a window opens and when the page changes its icon, so a small background
thread looks every two seconds and puts ours back. Only windows of the Studio's own browser profile are
touched.

Full screen: the browser's own shows a note ("To exit full screen, press and hold Esc") and ends with Esc. Nothing switches
that off, so it is not used. The window is made a little bigger than the screen instead, with its title bar and its borders
outside, and the page covers the screen exactly. To the browser it stays a normal window.

Everything here is optional: if a step fails, the Studio runs as before.
"""
from __future__ import annotations

import json
import os
import sys
import threading
import time
from pathlib import Path

APP_ID = "Antariksha.Studio"
NAME = "Antariksha Studio"
# What the browser would show by itself in the Studio's window: offers, translation, "restore pages", pinch and swipe.
# SkiaGraphite and the last one: a page that covers the screen would go to it past Windows' own picture of the desktop. On some PCs (seen with a
# Radeon 780M) the drawn pointer then stands still somewhere, while the real one moves on unseen. Like this, full screen is
# drawn as any other window. The same list stands in helper/studio/window_windows.go.
QUIET = ["--hide-crash-restore-bubble", "--disable-pinch", "--overscroll-history-navigation=0", "--disable-features=Translate,SkiaGraphite", "--disable-direct-composition"]
_filled: dict[int, dict] = {}       # windows that cover the screen: where they were, and where they were put
_early: dict[int, tuple] = {}        # the same before their page was there
OVER = 2                            # dots that the page reaches past the screen on each side: where Windows shows everything larger
                                    # (125 %), Edge draws it up to a dot beside the place it tells, and its title bar would look in
_lock = threading.RLock()
_carry = threading.Lock()           # one drag at a time


def keep_icon(profile: Path, root: Path, full=lambda: False) -> None:
    """Start the background thread (does nothing except on Windows)."""
    if sys.platform != "win32":
        return
    icon, starter = root / "web" / "antariksha.ico", root / "Antariksha.exe"
    if not starter.is_file():
        starter = root / "Launch_Antariksha_Studio.bat"
    if icon.is_file():
        threading.Thread(target=_watch, args=(profile, icon, starter, full), name="taskbar-icon", daemon=True).start()


def quiet(profile: Path, page: str = "", mic: bool = False) -> None:
    """Two settings of Edge that have no switch for the command line, in the Studio's own profile, which nobody browses with.
    They are written before the window opens. The person's own Edge is not touched.

    The bar over chosen text is off. The microphone: the Studio asks in a card of its own (web/ui/glass/mic.js), so Edge need
    not ask once more. ``page`` is the only address that gets it, and not when it was switched off in the Studio's settings."""
    file = profile / "Default" / "Preferences"
    try:
        if sys.platform == "win32" and _Taskbar(profile, profile, profile)._browser():
            return      # it is open: Edge would write its own copy over this one
        before = file.read_text("utf-8") if file.is_file() else "{}"
        kept = json.loads(before)
        kept.setdefault("edge_quick_search", {})["show_mini_menu"] = False
        if page:
            given = kept
            for name in ("profile", "content_settings", "exceptions", "media_stream_mic"):
                given = given.setdefault(name, {})
            name = page.rstrip("/") + ",*"
            if not mic:
                given.pop(name, None)
            elif (given.get(name) or {}).get("setting") != 1:       # Edge counts microseconds since 1601
                given[name] = {"last_modified": str(int((time.time() + 11644473600) * 1_000_000)), "setting": 1}
        if kept == json.loads(before):
            return
        file.parent.mkdir(parents=True, exist_ok=True)
        new = file.with_name("Preferences.studio")
        new.write_text(json.dumps(kept, ensure_ascii=False, separators=(",", ":")), "utf-8")
        os.replace(new, file)
    except (OSError, ValueError, AttributeError, TypeError):
        pass        # then Edge shows its bar and asks itself, as before


def carry(profile: Path, root: Path, at=(0.5, 0.5)) -> bool:
    """The view is being dragged in full screen: until the button is let go, a pointer that reaches the edge of the screen goes on
    from the other side. Otherwise the drag ends there, and the next one, begun at the edge, does nothing at all. The page takes
    the jump out again and hides the pointer (web/ui/glass/edge.js); at the end it stands where the
    drag began (``at``, as shares of the page)."""
    if sys.platform != "win32" or not _filled or not _carry.acquire(timeout=0.2):
        return False
    try:
        threading.Thread(target=_carrying, args=(profile, root, at), daemon=True).start()
        return True
    except RuntimeError:
        _carry.release()
        return False


def _carrying(profile: Path, root: Path, began: tuple) -> None:
    jumped = False
    try:
        taskbar = _Taskbar(profile, root / "web" / "antariksha.ico", root / "Antariksha.exe")       # in this thread: it counts in real dots
        user, at = taskbar.user, taskbar.POINT()
        window = user.GetForegroundWindow()
        if window not in _filled:
            return
        left, top, right, bottom = taskbar._screen(window)
        page = taskbar._aim(window)
        began = (min(max(round(page[0] + began[0] * (page[2] - page[0])), left + 2), right - 3),
                 min(max(round(page[1] + began[1] * (page[3] - page[1])), top + 2), bottom - 3))
        held = lambda: any(user.GetAsyncKeyState(key) & 0x8000 for key in (1, 2, 4))
        tap = time.monotonic() + 0.12   # a tap at the edge stays a tap: the button is up again by then
        while held() and time.monotonic() < tap:
            time.sleep(0.004)
        end = time.monotonic() + 600
        while held() and user.GetForegroundWindow() == window and time.monotonic() < end:
            if user.GetCursorPos(taskbar.c.byref(at)):
                x, y = (_across(v, a, b) for v, a, b in ((at.x, left, right), (at.y, top, bottom)))
                if (x, y) != (at.x, at.y):
                    user.SetCursorPos(x, y)
                    jumped = True
            time.sleep(0.004)
        if jumped and user.GetForegroundWindow() == window:
            time.sleep(0.03)                    # the page hears of the release first, at the place where it happened
            user.SetCursorPos(*began)
    except (OSError, AttributeError, ValueError):
        return
    finally:
        _carry.release()


def _across(at: int, first: int, end: int) -> int:
    """Where a pointer goes on: at an edge on the other side, a tenth inside, and anywhere else where it is."""
    inside = (end - first) // 10
    return end - 1 - inside if at <= first else first + inside if at >= end - 1 else at


def full_screen(profile: Path, root: Path, on: bool) -> bool:
    """The Studio's window over the whole screen or back, if it is the one in front. False where that is not possible."""
    if sys.platform != "win32":
        return False
    try:
        taskbar = _Taskbar(profile, root / "web" / "antariksha.ico", root / "Antariksha.exe")
        front = taskbar.user.GetForegroundWindow()
        if front not in taskbar.windows():
            return False
        if on:
            return taskbar.fill(front)
        return taskbar.unfill(front) or taskbar.f11(front)      # the key: full screen of the browser itself, from an older start
    except (OSError, AttributeError, ValueError):
        return False


def nobody_looks(profile: Path) -> bool:
    """True when it is sure that no window of the Studio is open. Only Windows can tell."""
    if sys.platform != "win32":
        return False
    try:
        return not _Taskbar(profile, profile, profile).windows(early=True)
    except (OSError, AttributeError, ValueError):
        return False


def _watch(profile: Path, icon: Path, starter: Path, full) -> None:
    try:
        taskbar, met, began = _Taskbar(profile, icon, starter), set(), time.monotonic()
        while True:
            windows = taskbar.windows(early=True)
            for window in windows:
                if window in _early or window not in met and full() and not taskbar.covers(window):
                    # at once, still empty, by what its frame measures; exactly as soon as the page is in it
                    if not taskbar.fill(window) and time.monotonic() - began < 30:
                        continue
                met.add(window)
                taskbar.dress(window)
                taskbar.stay(window)
            # quick until the window is there, so that it is not seen small first
            time.sleep(2 if met and met.issuperset(windows) else 0.03 if time.monotonic() - began < 60 else 0.5)
    except (OSError, AttributeError, ValueError):
        return


class _Taskbar:
    def __init__(self, profile: Path, icon: Path, starter: Path) -> None:
        import ctypes
        from ctypes import wintypes as w

        self.c = c = ctypes
        self.profile = os.path.normcase(os.path.abspath(profile))
        self.icon = str(icon)
        shell = os.environ.get("COMSPEC") or "cmd.exe"
        self.command = f'"{starter}"' if starter.suffix == ".exe" else f'"{shell}" /c ""{starter}""'
        self.icons: dict[int, int] = {}

        class GUID(c.Structure):
            _fields_ = [("a", w.DWORD), ("b", w.WORD), ("c", w.WORD), ("d", c.c_ubyte * 8)]

        class KEY(c.Structure):
            _fields_ = [("group", GUID), ("number", w.DWORD)]

        class VALUE(c.Structure):  # PROPVARIANT holding a text
            _fields_ = [("kind", w.WORD), ("r1", w.WORD), ("r2", w.WORD), ("r3", w.WORD),
                        ("text", c.c_void_p), ("rest", c.c_void_p)]

        self.VALUE = VALUE
        group = GUID(0x9F4C2855, 0x9F79, 0x4B39, (c.c_ubyte * 8)(0xA8, 0xD0, 0xE1, 0xD4, 0x2D, 0xE1, 0xD5, 0xF3))
        self.keys = {name: KEY(group, number) for name, number in
                     (("command", 2), ("icon", 3), ("name", 4), ("id", 5))}
        self.store_type = GUID(0x886D8EEB, 0x8CF2, 0x4446, (c.c_ubyte * 8)(0x8D, 0x02, 0xCD, 0xBA, 0x1D, 0xBD, 0xCF, 0x99))

        class MONITOR(c.Structure):
            _fields_ = [("size", w.DWORD), ("monitor", w.RECT), ("work", w.RECT), ("flags", w.DWORD)]

        self.RECT, self.MONITOR, self.POINT = w.RECT, MONITOR, w.POINT
        self.user = u = c.WinDLL("user32", use_last_error=True)
        try:        # real pixels, whatever the size of text in Windows; only for this thread
            u.SetThreadDpiAwarenessContext.argtypes, u.SetThreadDpiAwarenessContext.restype = [c.c_void_p], c.c_void_p
            u.SetThreadDpiAwarenessContext(c.c_void_p(-4))
        except AttributeError:
            pass
        u.SetWindowPos.argtypes = [w.HWND, w.HWND, c.c_int, c.c_int, c.c_int, c.c_int, w.UINT]
        u.GetCursorPos.argtypes, u.SetCursorPos.argtypes = [c.POINTER(w.POINT)], [c.c_int, c.c_int]
        u.GetAsyncKeyState.argtypes, u.GetAsyncKeyState.restype = [c.c_int], c.c_short
        u.ShowWindow.argtypes = [w.HWND, c.c_int]
        u.IsZoomed.argtypes = u.IsIconic.argtypes = [w.HWND]
        u.GetForegroundWindow.restype = w.HWND
        u.GetWindowRect.argtypes = [w.HWND, c.POINTER(w.RECT)]
        u.MonitorFromWindow.argtypes, u.MonitorFromWindow.restype = [w.HWND, w.DWORD], w.HANDLE
        u.GetMonitorInfoW.argtypes = [w.HANDLE, c.POINTER(MONITOR)]
        u.keybd_event.argtypes = [w.BYTE, w.BYTE, w.DWORD, c.c_size_t]
        self.shell, self.ole, self.dwm = c.WinDLL("shell32"), c.WinDLL("ole32"), c.WinDLL("dwmapi")
        self.dwm.DwmSetWindowAttribute.argtypes = [w.HWND, w.DWORD, c.c_void_p, w.DWORD]
        self.VISIT = c.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
        u.FindWindowExW.argtypes, u.FindWindowExW.restype = [w.HWND, w.HWND, w.LPCWSTR, w.LPCWSTR], w.HWND
        u.GetWindowTextW.argtypes = u.GetClassNameW.argtypes = [w.HWND, w.LPWSTR, c.c_int]
        u.GetWindowThreadProcessId.argtypes = [w.HWND, c.POINTER(w.DWORD)]
        u.EnumWindows.argtypes = [self.VISIT, w.LPARAM]
        u.EnumChildWindows.argtypes = [w.HWND, self.VISIT, w.LPARAM]
        u.IsWindowVisible.argtypes = [w.HWND]
        u.GetWindowLongW.argtypes = [w.HWND, c.c_int]
        u.GetWindow.argtypes, u.GetWindow.restype = [w.HWND, w.UINT], w.HWND
        u.LoadImageW.argtypes = [w.HINSTANCE, w.LPCWSTR, w.UINT, c.c_int, c.c_int, w.UINT]
        u.LoadImageW.restype = w.HANDLE
        u.SendMessageTimeoutW.argtypes = [w.HWND, w.UINT, w.WPARAM, w.LPARAM, w.UINT, w.UINT, c.POINTER(c.c_size_t)]
        self.shell.SHGetPropertyStoreForWindow.argtypes = [w.HWND, c.POINTER(GUID), c.POINTER(c.c_void_p)]
        self.ole.PropVariantClear.argtypes = [c.POINTER(VALUE)]
        self.ole.CoInitializeEx(None, 0)
        self.list = None
        self.LIST = GUID(0x56FDF344, 0xFD6D, 0x11D0, (c.c_ubyte * 8)(0x95, 0x8A, 0x00, 0x60, 0x97, 0xC9, 0xA0, 0x90))
        self.LIST2 = GUID(0x602D4995, 0xB13A, 0x429B, (c.c_ubyte * 8)(0xA6, 0x6E, 0x19, 0x35, 0xE4, 0x4F, 0x43, 0x17))
        self.ole.CoCreateInstance.argtypes = [c.POINTER(GUID), c.c_void_p, w.DWORD, c.POINTER(GUID), c.POINTER(c.c_void_p)]

        call = c.WINFUNCTYPE
        self.release = call(c.c_ulong, c.c_void_p)
        self.read = call(c.c_long, c.c_void_p, c.POINTER(KEY), c.POINTER(VALUE))
        self.write = call(c.c_long, c.c_void_p, c.POINTER(KEY), c.POINTER(VALUE))
        self.commit = call(c.c_long, c.c_void_p)

    # -- finding the windows ---------------------------------------------------------------------------
    def _text(self, ask, window) -> str:
        room = self.c.create_unicode_buffer(1024)
        ask(window, room, 1024)
        return room.value

    def _process(self, window) -> int:
        number = self.c.c_ulong()
        self.user.GetWindowThreadProcessId(window, self.c.byref(number))
        return number.value

    def _browser(self) -> int:
        """The browser process that uses the Studio's profile: it owns a hidden window named after it."""
        hidden, window = self.c.c_void_p(-3), None  # -3: windows that only receive messages
        while True:
            window = self.user.FindWindowExW(hidden, window, "Chrome_MessageWindow", None)
            if not window:
                return 0
            if os.path.normcase(self._text(self.user.GetWindowTextW, window)) == self.profile:
                return self._process(window)

    def windows(self, early: bool = False) -> list[int]:
        """The Studio's windows. ``early``: also one whose page has not told its name yet."""
        # Only windows of this class are asked for. Going through all windows of the PC takes a thousand calls, and each one
        # waits for its turn while the engine calculates: at the start that took many seconds.
        browser, found, window = self._browser(), [], None
        while browser:
            window = self.user.FindWindowExW(None, window, "Chrome_WidgetWin_1", None)
            if not window:
                break
            if self._process(window) != browser or not self.user.IsWindowVisible(window):
                continue
            if self._text(self.user.GetWindowTextW, window).startswith("Antariksha") or (
                    early and self.user.GetWindowLongW(window, -16) & 0xC00000 == 0xC00000 and not self.user.GetWindow(window, 4)):     # a title bar, and nobody's pop-up
                found.append(window)
        return found

    def f11(self, window: int) -> bool:
        """The key goes to the window in front, so it is only pressed when that is ours."""
        if self.user.GetForegroundWindow() != window:
            return False
        for up in (0, 2):
            self.user.keybd_event(0x7A, 0, up, 0)
        return True

    def _box(self, window) -> tuple:
        r = self.RECT()
        self.user.GetWindowRect(window, self.c.byref(r))
        return r.left, r.top, r.right, r.bottom

    def _screen(self, window) -> tuple:
        info = self.MONITOR(size=self.c.sizeof(self.MONITOR))
        self.user.GetMonitorInfoW(self.user.MonitorFromWindow(window, 2), self.c.byref(info))
        m = info.monitor
        return m.left, m.top, m.right, m.bottom

    def _aim(self, window) -> tuple:
        """Where the page belongs in full screen."""
        left, top, right, bottom = self._screen(window)
        return left - OVER, top - OVER, right + OVER, bottom + OVER

    def _page(self, window) -> tuple | None:
        """Where the page is in the window: everything but the title bar and the borders."""
        found = []

        def visit(child, _):
            if self._text(self.user.GetClassNameW, child) == "Chrome_RenderWidgetHostHWND" and self.user.IsWindowVisible(child):
                found.append(self._box(child))
            return True

        self.user.EnumChildWindows(window, self.VISIT(visit), 0)
        found = [b for b in found if b[2] - b[0] > 200 and b[3] - b[1] > 200]
        return max(found, key=lambda b: (b[2] - b[0]) * (b[3] - b[1])) if found else None

    def covers(self, window: int) -> bool:
        have, want = self._box(window), self._screen(window)
        return have[0] <= want[0] and have[1] <= want[1] and have[2] >= want[2] and have[3] >= want[3]

    def _edges(self, window: int, plain: bool) -> None:
        """Windows 11: no round corners and no line around a window that fills the screen."""
        for what, value in ((33, 1 if plain else 0), (34, 0xFFFFFFFE if plain else 0xFFFFFFFF)):
            v = self.c.c_uint32(value)
            self.dwm.DwmSetWindowAttribute(window, what, self.c.byref(v), 4)

    def _put(self, window: int, box: tuple) -> None:
        # NOACTIVATE, NOSENDCHANGING: Windows would otherwise keep the window to the size of the screen
        self.user.SetWindowPos(window, None, box[0], box[1], box[2] - box[0], box[3] - box[1], 0x10 | 0x400 | 0x4)

    def fill(self, window: int) -> bool:
        with _lock:
            zoomed = bool(self.user.IsZoomed(window))
            if zoomed:
                self.user.ShowWindow(window, 9)     # SW_RESTORE: a maximized window can't be put anywhere
            have, page, screen = self._box(window), self._page(window), self._screen(window)
            self._edges(window, True)
            if not page:
                if window not in _early:        # the page is not in it yet: nearly right now, exactly a moment later
                    _early[window] = have
                    side, top = self._frame(window)
                    self._put(window, (screen[0] - side - OVER, screen[1] - top - OVER, screen[2] + side + OVER, screen[3] + side + OVER))
                    self._mark(window, True)
                return False
            have = _early.pop(window, have)
            aim = self._aim(window)
            for _ in range(2):      # the borders can change with the place, on screens of different sharpness
                box = tuple(s + h - p for s, h, p in zip(aim, self._box(window), page))
                self._put(window, box)
                for _ in range(20):     # the page follows a moment later
                    page = self._page(window) or page
                    if page == aim:
                        break
                    time.sleep(0.02)
                if page == aim:
                    break
            _filled[window] = {"before": (_filled.get(window) or {}).get("before") or have, "zoomed": zoomed, "box": self._box(window), "screen": screen}
            self._mark(window, True)
            return True

    def _frame(self, window: int) -> tuple:
        """Width of the border, and height of the title bar with it."""
        try:
            dots = self.user.GetDpiForWindow(self.c.c_void_p(window)) or 96
            size = lambda n: self.user.GetSystemMetricsForDpi(n, dots)
        except AttributeError:
            size = self.user.GetSystemMetrics
        return size(32) + size(92), size(33) + size(92) + size(4)

    def _mark(self, window: int, on: bool) -> None:
        """Tells the taskbar that this window fills the screen. Without it the taskbar stays in front: the window still has a
        title bar, and Windows only takes windows without one for full screen."""
        if not self.list:
            made = self.c.c_void_p()
            if self.ole.CoCreateInstance(self.c.byref(self.LIST), None, 1, self.c.byref(self.LIST2), self.c.byref(made)) or not made:
                return
            self.list = made
            table = self.c.cast(self.c.cast(made, self.c.POINTER(self.c.c_void_p))[0], self.c.POINTER(self.c.c_void_p))
            self.c.WINFUNCTYPE(self.c.c_long, self.c.c_void_p)(table[3])(made)
            self.tell = self.c.WINFUNCTYPE(self.c.c_long, self.c.c_void_p, self.c.c_void_p, self.c.c_int)(table[8])
        self.tell(self.list, window, int(on))

    def unfill(self, window: int) -> bool:
        with _lock:
            was = _filled.pop(window, None)
            if not was:
                return False
            self._edges(window, False)
            self._mark(window, False)
            left, top, right, bottom = self._screen(window)
            box = was["before"]
            wide, high = box[2] - box[0], box[3] - box[1]
            if wide > (right - left) * 0.95 or high > (bottom - top) * 0.92 or box[1] < top or box[0] < left or box[0] + 200 > right:
                wide, high = round((right - left) * 0.8), round((bottom - top) * 0.8)       # it had no place of its own yet
                box = (left + (right - left - wide) // 2, top + (bottom - top - high) // 3)
            self._put(window, (box[0], box[1], box[0] + wide, box[1] + high))
            if was["zoomed"]:
                self.user.ShowWindow(window, 3)
            return True

    def stay(self, window: int) -> None:
        """Another size of the screen: fill the new one. Moved by the person (Windows key and arrow): no longer full screen."""
        with _lock:
            was = _filled.get(window)
            if not was or self.user.IsIconic(window):
                return
            if self._box(window) == was["box"]:
                if self.user.GetForegroundWindow() == window:
                    self._mark(window, True)        # the taskbar forgets it when Explorer starts anew
                return
            if self._screen(window) != was["screen"]:
                self.fill(window)
            else:
                del _filled[window]
                self._edges(window, False)
                self._mark(window, False)

    # -- dressing one ----------------------------------------------------------------------------------
    def dress(self, window: int) -> None:
        self._identity(window)
        for which, small in ((1, False), (0, True)):  # ICON_BIG for the taskbar, ICON_SMALL for the title bar
            wanted = self._load(window, small)
            if wanted and self._send(window, 0x7F, which) != wanted:  # WM_GETICON
                self._send(window, 0x80, which, wanted)  # WM_SETICON

    def _send(self, window, message, first, second=0) -> int:
        answer = self.c.c_size_t()
        self.user.SendMessageTimeoutW(window, message, first, second, 2, 500, self.c.byref(answer))
        return answer.value

    def _load(self, window, small: bool) -> int:
        try:
            dots = self.user.GetDpiForWindow(self.c.c_void_p(window)) or 96
        except AttributeError:  # before Windows 10
            dots = 96
        size = round((16 if small else 32) * dots / 96)
        if size not in self.icons:
            self.icons[size] = self.user.LoadImageW(None, self.icon, 1, size, size, 0x10) or 0  # from a file
        return self.icons[size]

    def _identity(self, window) -> None:
        c, store = self.c, self.c.c_void_p()
        if self.shell.SHGetPropertyStoreForWindow(window, c.byref(self.store_type), c.byref(store)) or not store:
            return
        table = c.cast(c.cast(store, c.POINTER(c.c_void_p))[0], c.POINTER(c.c_void_p))
        try:
            now = self.VALUE()
            self.read(table[5])(store, c.byref(self.keys["id"]), c.byref(now))
            same = now.kind == 31 and now.text and c.wstring_at(now.text) == APP_ID
            self.ole.PropVariantClear(c.byref(now))
            if same:
                return
            # The id comes last: Windows reads the others when it changes.
            for key, text in (("command", self.command), ("name", NAME), ("icon", f"{self.icon},0"), ("id", APP_ID)):
                held = c.create_unicode_buffer(text)
                value = self.VALUE(kind=31, text=c.addressof(held))
                self.write(table[6])(store, c.byref(self.keys[key]), c.byref(value))
            self.commit(table[7])(store)
        finally:
            self.release(table[2])(store)
