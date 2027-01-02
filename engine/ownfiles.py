"""The person's own data: one owner for every file of it, and one way in for the Studio's page.

``Book`` is one JSON file. Missing, damaged and "can't be read just now" are three different things here:
  missing          the empty value
  damaged          put aside under another name, the last good copy takes its place, and the person is told
  not readable     an error for the caller; nothing is written over a file that nobody could read
Every change is read, made and written under one lock, and is on the disk before the old file goes.

``act`` takes changes from the page, never a whole copy: single settings with the time of the change, and views to add or
to remove. A change that arrives twice or late does no harm, so the page may send again whatever got no answer.
prefs.json and bookmarks.json keep the shape that older versions read.
"""
from __future__ import annotations

import contextlib
import hashlib
import json
import os
import re
import shutil
import threading
import time
from pathlib import Path

WAITS = (0.02, 0.1, 0.3, None)                  # Windows refuses while somebody else has the file open
MOST_VIEWS = 200
OPTION = re.compile(r"^[A-Za-z]\w{0,40}$")
OWN = re.compile(r"^antariksha\.[\w.-]{1,60}$")  # what the page kept in the browser before
VIEW_ID = re.compile(r"^[\w-]{6,40}$")
MODES = ("solar", "universe", "satellites", "models")
SHAPE = (ValueError, TypeError, KeyError, AttributeError, RecursionError)

notices: list[dict] = []                        # what the person should know about damaged files


def patiently(step):
    for wait in WAITS:
        try:
            return step()
        except FileNotFoundError:
            raise
        except OSError:
            if wait is None:
                raise
            time.sleep(wait)


class _Turn:
    """One at a time, also between two Studios that use the same folder: after an update the old one may still be open.
    Another Studio is waited for, but not for ever. Where the folder takes no lock file, this PC's own lock has to do."""

    def __init__(self, path: Path):
        self.path, self.own, self.deep, self.file = path, threading.RLock(), 0, None

    def __enter__(self):
        self.own.acquire()
        self.deep += 1
        if self.deep == 1:
            with contextlib.suppress(OSError):
                self.file = open(self.path, "ab")
                for _ in range(1000):
                    with contextlib.suppress(OSError):
                        _hold(self.file)
                        break
                    time.sleep(0.005)

    def __exit__(self, *_):
        self.deep -= 1
        if not self.deep and self.file:
            self.file.close()                   # this also ends the lock
            self.file = None
        self.own.release()


if os.name == "nt":
    import msvcrt

    def _hold(file) -> None:
        file.seek(0)
        msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
else:
    import fcntl

    def _hold(file) -> None:
        fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)


class Book:
    """clean(raw) gives (value, number of entries it had to leave out) and raises when the whole is something else."""

    def __init__(self, path: Path, name: str, clean):
        self.path, self.name, self.clean = Path(path), name, clean
        self.copy = self.path.with_name(self.path.name + ".copy")
        self.lock = _Turn(self.path.with_name(self.path.name + ".lock"))
        for old in self.path.parent.glob(self.path.name + ".*.part"):       # the Studio was ended in the middle of writing
            with contextlib.suppress(OSError):
                if old.stat().st_mtime < time.time() - 3600:
                    old.unlink()

    def _parse(self, path: Path):
        raw = patiently(path.read_bytes)
        return self.clean(json.loads(raw.decode("utf-8-sig")))     # Notepad may put a mark in front

    def read(self):
        with self.lock:
            try:
                value, lost = self._parse(self.path)
            except FileNotFoundError:
                return self.clean(None)[0]
            except SHAPE:
                return self._rescue()
            if lost:
                self._replace(value)
                notices.append({"what": self.name, "lost": lost})
            return value

    def _replace(self, value) -> str:
        """Keep a copy of the damaged file, then put value in its place. If one of the two fails, all stays as it was."""
        n = int(time.time())
        while (target := self.path.with_name(f"{self.path.stem}-unreadable-{n}{self.path.suffix}")).exists():
            n += 1
        try:
            patiently(lambda: shutil.copyfile(self.path, target))
            self._put(value)
        except OSError:
            with contextlib.suppress(OSError):
                target.unlink()
            raise
        return target.name

    def _rescue(self):
        try:
            value, back = self._parse(self.copy)[0], True
        except (OSError, *SHAPE):
            value, back = self.clean(None)[0], False
        notices.append({"what": self.name, "file": self._replace(value), "back": back})
        return value

    def _put(self, value) -> None:
        part = self.path.with_name(f"{self.path.name}.{os.getpid()}.part")
        try:
            with part.open("w", encoding="utf-8") as out:
                json.dump(value, out, ensure_ascii=False, indent=1, allow_nan=False)
                out.flush()
                os.fsync(out.fileno())          # else a power cut can leave an empty file under the right name
            patiently(lambda: os.replace(part, self.path))
        except BaseException:
            with contextlib.suppress(OSError):
                part.unlink()
            raise

    def write(self, value) -> None:
        with self.lock:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            self._put(value)
            try:
                patiently(lambda: shutil.copyfile(self.path, self.copy))    # after the file itself: at any moment one of the two is whole
            except OSError:
                patiently(lambda: self.copy.unlink(missing_ok=True))        # an old copy would bring deleted things back

    @contextlib.contextmanager
    def change(self):
        """with book.change() as value: ...   written at the end when something is different."""
        with self.lock:
            value = self.read()
            was = json.dumps(value, sort_keys=True)
            yield value
            if json.dumps(value, sort_keys=True) != was:
                self.write(value)


# ── settings and saved views ──────────────────────────────────────────────
def _clean_prefs(raw):
    if raw is None:
        return {}, 0
    if not isinstance(raw, dict):
        raise ValueError
    for key in ("_at", "_keep"):
        if not isinstance(raw.get(key, {}), dict):
            raise ValueError
    return raw, 0


def _view_id(view: dict) -> str:
    return "v" + hashlib.sha1(json.dumps(view, sort_keys=True).encode()).hexdigest()[:15]


def _clean_views(raw):
    if raw is None:
        return [], 0
    good = [v if isinstance(v.get("id"), str) else {**v, "id": _view_id(v)} for v in list(raw) if isinstance(v, dict) and isinstance(v.get("name"), str)] if isinstance(raw, list) else None
    if good is None:
        raise ValueError
    return good, len(raw) - len(good)


prefs: Book
views: Book


def configure(user_root: Path) -> None:
    global prefs, views
    prefs = Book(Path(user_root) / "prefs.json", "settings", _clean_prefs)
    views = Book(Path(user_root) / "bookmarks.json", "saved views", _clean_views)


def _tag() -> str:
    out = []
    for book in (prefs, views):
        try:
            s = book.path.stat()
            out.append(f"{s.st_mtime_ns:x}.{s.st_size:x}")
        except OSError:
            out.append("0")
    return "-".join(out)


def state(tag: str = "") -> dict:
    if tag and tag == _tag() and not notices:
        return {"same": True, "tag": tag}
    with prefs.lock, views.lock:
        book, mine = prefs.read(), views.read()
        return {"tag": _tag(), "settings": {k: v for k, v in book.items() if k not in ("_at", "_keep")}, "keep": book.get("_keep", {}),
                "views": mine, "notices": list(notices)}


def _set(book: dict, changes: dict, reset: int, now: int) -> list[str]:
    """Each setting has the time of its last change; what is older than that came late and is left out."""
    times, refused = book.setdefault("_at", {}), []
    past = lambda k: t if isinstance(t := times.get(k, 0), int) and t <= now + 60_000 else 0      # the PC's clock was wrong once
    if reset and reset >= past("*"):
        for k in [k for k in book if not k.startswith("_") and past(k) <= reset]:
            del book[k]
            times.pop(k, None)
        times["*"] = reset
    for key, (value, at) in changes.items():
        at = min(at, now)
        own = OWN.match(key)
        if not own and key != "_v" and not OPTION.match(key):
            refused.append(f"Unknown setting {key[:60]}.")
            continue
        if own and not (value is None or isinstance(value, str)) or len(json.dumps(value)) > 60_000:
            refused.append(f"This value can't be kept: {key[:60]}.")
            continue
        place = book.setdefault("_keep", {}) if own else book
        if key == "_v":
            place[key] = value
        elif at == 0 and key in place or at and at < max(past(key), 0 if own else past("*")):
            continue                            # 0: found in a browser from before, only when nothing is known yet
        else:
            place[key] = value
            if at:
                times[key] = at
    return refused


def _pairs(changes) -> dict | None:
    if not isinstance(changes, dict) or len(changes) > 300:
        return None
    ok = all(isinstance(k, str) and isinstance(c, list) and len(c) == 2 and type(c[1]) is int and c[1] >= 0 for k, c in changes.items())
    return changes if ok else None


def _view(body) -> dict | None:
    if not isinstance(body, dict) or not isinstance(body.get("name"), str) or not body["name"].strip() or body.get("mode") not in MODES:
        return None
    if not (isinstance(body.get("id"), str) and VIEW_ID.match(body["id"])) or len(json.dumps(body)) > 4000:
        return None
    return {**body, "name": body["name"].strip()[:60]}


def act(body: dict) -> tuple[dict, int]:
    refused: list[str] = []                     # one bad change must not hold up the good ones that came with it
    now, changes, reset = int(time.time() * 1000), _pairs(body.get("set", {})), body.get("reset", 0)
    steps = body.get("views", [])
    if changes is None or type(reset) is not int or not isinstance(steps, list):
        return {"error": "This change can't be read."}, 400
    if body.get("told") is True:
        notices.clear()
    if changes or reset:
        with prefs.lock:
            book = prefs.read()
            was = json.dumps(book, sort_keys=True)
            refused += _set(book, changes, min(reset, now), now)
            if json.dumps(book, sort_keys=True) != was:
                prefs.write(book)
    if steps:
        with views.change() as mine:
            for step in steps[:MOST_VIEWS]:
                if isinstance(step, dict) and isinstance(step.get("remove"), str):
                    mine[:] = [v for v in mine if v["id"] != step["remove"]]
                elif view := _view(step.get("add") if isinstance(step, dict) else None):
                    if any(v["id"] == view["id"] for v in mine):
                        continue                # sent again because the first answer got lost
                    if len(mine) >= MOST_VIEWS:
                        refused.append(f"There are already {MOST_VIEWS} saved views. Remove one first.")
                        continue
                    mine.insert(0, view)
                else:
                    refused.append("This view can't be saved.")
    return {"ok": not refused, "refused": refused, **state()}, 200


# ── a window that was open since before the update ────────────────────────
def old_prefs(body: dict) -> None:
    now = int(time.time() * 1000)
    with prefs.change() as book:
        times = book.setdefault("_at", {})
        for k, v in body.items():
            if not k.startswith("_") and book.get(k) != v:
                book[k], times[k] = v, now
        if "_v" in body:
            book["_v"] = body["_v"]


def old_views(body: list) -> int:
    """It sends the whole list it knows. What is new in it is added; nothing goes, because it can't say what it removed."""
    with views.change() as mine:
        known = {v["id"] for v in mine} | {v.get("savedAt") for v in mine if v.get("savedAt")}
        fresh = [v for v in _clean_views(body)[0] if v["id"] not in known and v.get("savedAt") not in known]
        mine[:0] = fresh[:max(0, MOST_VIEWS - len(mine))]
        return len(mine)
