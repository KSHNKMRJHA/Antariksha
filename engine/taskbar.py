"""Windows: Antariksha's own logo and name in the taskbar.

The Studio's window is drawn by the browser engine on the PC (Edge, Chrome or Brave). Windows takes such a
window for a part of that browser: it groups it under the browser's name, and a pinned button gets the
browser's icon and opens the browser. This gives the window what a program of its own has: an application
id, the logo, a name and the command that starts it.

Edge sets its own values when a window opens and when the page changes its icon, so a small background
thread looks every two seconds and puts ours back. Only windows of the Studio's own browser profile are
touched. Everything here is optional: if a step fails, the Studio runs as before.
"""
from __future__ import annotations

import os
import sys
import threading
import time
from pathlib import Path

APP_ID = "Antariksha.Studio"
NAME = "Antariksha Studio"


def keep_icon(profile: Path, root: Path, full=lambda: False) -> None:
    """Start the background thread (does nothing except on Windows)."""
    if sys.platform != "win32":
        return
    icon, starter = root / "web" / "antariksha.ico", root / "Antariksha.exe"
    if not starter.is_file():
        starter = root / "Launch_Antariksha_Studio.bat"
    if icon.is_file():
        threading.Thread(target=_watch, args=(profile, icon, starter, full), name="taskbar-icon", daemon=True).start()


def press_f11(profile: Path, root: Path) -> bool:
    """Full screen on or off for the Studio's window, if it is the one in front. False where that is not possible."""
    if sys.platform != "win32":
        return False
    try:
        taskbar = _Taskbar(profile, root / "web" / "antariksha.ico", root / "Antariksha.exe")
        return any(taskbar.f11(window) for window in taskbar.windows())
    except (OSError, AttributeError, ValueError):
        return False


def _watch(profile: Path, icon: Path, starter: Path, full) -> None:
    try:
        taskbar, met = _Taskbar(profile, icon, starter), {}
        while True:
            for window in taskbar.windows():
                taskbar.dress(window)
                # an Edge that was running already may not listen to --start-fullscreen: the second look makes up for it
                met[window] = met.get(window, 0) + 1
                if met[window] == 2 and full() and not taskbar.fills_screen(window):
                    taskbar.f11(window)
            time.sleep(2)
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

        self.RECT, self.MONITOR = w.RECT, MONITOR
        self.user = u = c.WinDLL("user32", use_last_error=True)
        u.GetForegroundWindow.restype = w.HWND
        u.GetWindowRect.argtypes = [w.HWND, c.POINTER(w.RECT)]
        u.MonitorFromWindow.argtypes, u.MonitorFromWindow.restype = [w.HWND, w.DWORD], w.HANDLE
        u.GetMonitorInfoW.argtypes = [w.HANDLE, c.POINTER(MONITOR)]
        u.keybd_event.argtypes = [w.BYTE, w.BYTE, w.DWORD, c.c_size_t]
        self.shell, self.ole = c.WinDLL("shell32"), c.WinDLL("ole32")
        self.VISIT = c.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
        u.FindWindowExW.argtypes, u.FindWindowExW.restype = [w.HWND, w.HWND, w.LPCWSTR, w.LPCWSTR], w.HWND
        u.GetWindowTextW.argtypes = u.GetClassNameW.argtypes = [w.HWND, w.LPWSTR, c.c_int]
        u.GetWindowThreadProcessId.argtypes = [w.HWND, c.POINTER(w.DWORD)]
        u.EnumWindows.argtypes = [self.VISIT, w.LPARAM]
        u.IsWindowVisible.argtypes = [w.HWND]
        u.LoadImageW.argtypes = [w.HINSTANCE, w.LPCWSTR, w.UINT, c.c_int, c.c_int, w.UINT]
        u.LoadImageW.restype = w.HANDLE
        u.SendMessageTimeoutW.argtypes = [w.HWND, w.UINT, w.WPARAM, w.LPARAM, w.UINT, w.UINT, c.POINTER(c.c_size_t)]
        self.shell.SHGetPropertyStoreForWindow.argtypes = [w.HWND, c.POINTER(GUID), c.POINTER(c.c_void_p)]
        self.ole.PropVariantClear.argtypes = [c.POINTER(VALUE)]
        self.ole.CoInitializeEx(None, 0)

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

    def windows(self) -> list[int]:
        browser, found = self._browser(), []
        if not browser:
            return found

        def visit(window, _):
            if (self.user.IsWindowVisible(window) and self._process(window) == browser
                    and self._text(self.user.GetClassNameW, window).startswith("Chrome_WidgetWin_")
                    and self._text(self.user.GetWindowTextW, window).startswith("Antariksha")):
                found.append(window)
            return True

        self.user.EnumWindows(self.VISIT(visit), 0)
        return found

    def f11(self, window: int) -> bool:
        """The key goes to the window in front, so it is only pressed when that is ours."""
        if self.user.GetForegroundWindow() != window:
            return False
        for up in (0, 2):
            self.user.keybd_event(0x7A, 0, up, 0)
        return True

    def fills_screen(self, window: int) -> bool:
        have, screen = self.RECT(), self.MONITOR(size=self.c.sizeof(self.MONITOR))
        self.user.GetWindowRect(window, self.c.byref(have))
        self.user.GetMonitorInfoW(self.user.MonitorFromWindow(window, 2), self.c.byref(screen))
        m = screen.monitor
        return have.left <= m.left and have.top <= m.top and have.right >= m.right and have.bottom >= m.bottom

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
