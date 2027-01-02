"""Windows: one finger on the touchpad moves the pointer in the Studio, and nothing else.

Windows has "tap twice and drag": a short tap, the finger back on the pad, and the button counts as held for as long as the
finger stays there. In the Studio everybody taps a planet and moves on at once. The view was dragged along then, and no name
and no planet answered any more. A page can't tell such a hold from a pressed button, so it is switched off while the
Studio is the program in front. In every other program it is as the person has set it. Pressing the pad still drags.

The setting belongs to the person: a note in the user folder says that it has to be put back, should the Studio end without
doing so. Windows 11 since 24H2 offers this; where it doesn't, nothing happens.
"""
from __future__ import annotations

import atexit
import sys
import threading
import time
from pathlib import Path

GET, SET = 0x00AE, 0x00AF           # SPI_GETTOUCHPADPARAMETERS, SPI_SETTOUCHPADPARAMETERS
WORDS = 11                          # TOUCHPAD_PARAMETERS, version 1: eleven numbers of four bytes
PRESENT, TAP_AND_DRAG = 1, 1 << 3   # in the fourth and in the fifth of them


class Touchpad:
    """Switches tap-and-drag off and back to what it was. `ask(action, numbers)` is Windows; the tests bring their own."""

    def __init__(self, note: Path, ask=None) -> None:
        self.note, self.ask, self.off = note, ask or _windows(), note.exists()

    def _read(self):
        numbers = [1] + [0] * (WORDS - 1)
        return numbers if self.ask(GET, numbers) and numbers[3] & PRESENT else None

    def quiet(self) -> None:
        if self.off:
            return
        numbers = self._read()
        if not numbers or not numbers[4] & TAP_AND_DRAG:
            return                          # no such touchpad, or switched off by the person: then it is not ours to put back
        self.note.parent.mkdir(parents=True, exist_ok=True)
        self.note.write_text("Windows' \"tap twice and drag\" is off while Antariksha Studio is in front.\n", "utf-8")
        numbers[4] &= ~TAP_AND_DRAG
        self.off = bool(self.ask(SET, numbers))
        if not self.off:
            self.note.unlink(missing_ok=True)

    def back(self) -> None:
        if not self.off:
            return
        numbers = self._read()
        if not numbers:
            return
        numbers[4] |= TAP_AND_DRAG
        if self.ask(SET, numbers):
            self.off = False
            self.note.unlink(missing_ok=True)


def _windows():
    import ctypes
    call = ctypes.WinDLL("user32").SystemParametersInfoW
    call.argtypes, call.restype = [ctypes.c_uint, ctypes.c_uint, ctypes.c_void_p, ctypes.c_uint], ctypes.c_int

    def ask(action: int, numbers: list) -> bool:
        held = (ctypes.c_uint32 * WORDS)(*numbers)
        good = bool(call(action, ctypes.sizeof(held), held, 0))      # 0: for now, not written down as the person's choice
        numbers[:] = held
        return good
    return ask


def watch(note: Path, in_front) -> None:
    """In the background until the Studio ends. `in_front()` says whether its window is the one in front."""
    if sys.platform != "win32":
        return
    try:
        pad, lock, ended = Touchpad(note), threading.Lock(), threading.Event()
    except (OSError, AttributeError):
        return

    def end() -> None:
        ended.set()
        with lock:
            pad.back()

    def look() -> None:
        while not ended.is_set():
            try:
                front = in_front()
                with lock:
                    if not ended.is_set():
                        pad.quiet() if front else pad.back()
            except (OSError, AttributeError, ValueError):
                pass
            time.sleep(0.15)
    atexit.register(end)
    threading.Thread(target=look, name="touchpad", daemon=True).start()
