"""Antariksha Studio — desktop edition server (claude workspace).

Runs the unchanged v1.2 astrometry engine (``engine/atlas_core.py``: DE430
SPICE, Kepler, SGP4, OpenSpace catalogs, v2 cards) and layers Studio features
on top:

* serves the Studio web UI from ``web/`` while mapping ``/data`` and ``/vendor``
  to the shared workspace folders (the 14 GB OpenSpace pack is never copied);
* ``/api/moons``            true moon ephemerides, 423 moons incl. irregular swarms
  (``set=all``, ``elements=1`` for osculating elements and classification);
* ``/api/events/eclipses``  solar/lunar eclipse finder with local circumstances;
* ``/api/events/galilean``  transits, shadows, occultations, eclipses of Jupiter's moons;
* ``/api/milkyway/volume``  Milky Way RGBA volume (``level=low|medium|full``);
* ``/api/studio/info``      edition, version, engine and data health;
* ``/api/studio/prefs``     GET/POST persistent UI preferences (``user/prefs.json``);
* ``/api/studio/bookmarks`` GET/POST saved views (``user/bookmarks.json``);
* ``/api/studio/state``     both of them for the page, and single changes to them (``engine/ownfiles.py``);
* ``/api/studio/capture``   POST a PNG/JPEG data URL -> ``user/captures/``;
* ``/api/studio/film``      POST the next piece of a film that is being recorded -> ``user/captures/``;
* ``/api/studio/open-captures`` reveals the captures folder (localhost only);
* ``/api/tara``                 The smart engine: memory, search by meaning, requests in words (localhost only);
* ``/api/studio/shutdown``      Safe exit: stops this server after the page has saved (localhost only);
* ``/api/studio/filecheck``     GET state/report, POST {"deep": bool} starts tools/file_check.py (read-only, localhost only);
* ``/api/studio/updates``       GET sources, last check, history, running job; POST {"action": "check"|"apply"|"rollback"|
  "settings", ...} runs tools/update.py in the background (localhost only);
* ``/api/live``             Space right now: ``?part=wind|aurora|sun|asteroids|fireballs|earth`` (asks NOAA, NASA or JPL);
  ``/api/live/feed?name=`` lists the pictures one satellite took lately;
  ``/api/live/picture?id=`` and ``/api/live/raw?name=`` give the files as the agencies sent them;
* ``/api/missions/guide``    one mission told in steps, each seen from the body that matters in it (``?id=``);
* ``/api/worlds``           names on 50 worlds: ``/names?world=``, ``/search?q=``; ``/moon?name=&from=&length=`` gives a
  piece of NASA's full-size Moon maps (from ``data/moonmap``, the cache or NASA);
* ``/media/...``            video, audio and captions from ``media/`` (or ``ANTARIKSHA_MEDIA_DIR``),
  with HTTP Range so players can seek;
* ``/api/studio/media``     lists the media files under ``?dir=`` (e.g. ``cosmos``, ``library``).

Usage::

    python studio_server.py              # opens a desktop app window
    python studio_server.py --no-window  # server only
    python studio_server.py --port 8030 --browser
"""

from __future__ import annotations

import argparse
import base64
import contextlib
import errno
import hashlib
import ipaddress
import json
import math
import os
import re
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import traceback
import urllib.request
import webbrowser
from datetime import datetime, timezone
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

STUDIO_ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(STUDIO_ROOT / "engine"))

import own_packages
if _lost := own_packages.missing(own_packages.REQUIRED):
    sys.exit(own_packages.explain(_lost))

import atlas_core as core
import events
import galaxy
import moons

import feeds
import guide
import live
import missions
import landings
import ownfiles
import track
import version
import pictures
import sharp
import store
import tara
import worlds
import taskbar
import touchpad

STUDIO_VERSION = version.VERSION   # from the file VERSION, see engine/version.py
STUDIO_EDITION = "Antariksha Studio"
WEB_ROOT = STUDIO_ROOT / "web"
USER_ROOT = Path(os.getenv("ANTARIKSHA_USER_DIR") or STUDIO_ROOT / "user").resolve()
APP_PROFILE = USER_ROOT / "app-window-profile"     # of the browser that draws the window; nothing of the person's own browser is in it
CAPTURE_DIR = USER_ROOT / "captures"
MAX_JSON_BODY = 256 * 1024
MAX_SPEECH_BODY = 2 * 1024 * 1024            # half a minute of speech for Tara
MAX_CAPTURE_BODY = 40 * 1024 * 1024
MAX_FILM_PIECE = 256 * 1024 * 1024
CACHE_DIR = USER_ROOT / "cache"
STARTED_AT = time.time()
live.configure(CACHE_DIR)
core.gaia.configure(CACHE_DIR)
core.satcat.configure(CACHE_DIR)
worlds.configure(core.DATA_ROOT, CACHE_DIR)
pictures.configure(core.DATA_ROOT)
landings.configure(core.DATA_ROOT)
feeds.configure(core.DATA_ROOT)
sharp.configure(core.DATA_ROOT)
ownfiles.configure(USER_ROOT)
store.configure(USER_ROOT)
tara.configure(STUDIO_ROOT, core.DATA_ROOT, USER_ROOT)


def _code_build() -> str:
    """Fingerprint of the server code: a relaunch can tell a current instance from a stale one."""
    digest = hashlib.sha1()
    for f in [Path(__file__).resolve(), STUDIO_ROOT / "VERSION", *sorted((STUDIO_ROOT / "engine").glob("*.py"))]:
        try:
            digest.update(f.read_bytes())
        except OSError:
            pass
    return digest.hexdigest()[:12]


BUILD_ID = _code_build()
_WRITE_LOCK = threading.Lock()

# Media packs (documentary video, narration, music) and the user's own library. Large files
# stay outside the app; point ANTARIKSHA_MEDIA_DIR at a shared folder to avoid copying them.
MEDIA_ROOT = Path(os.getenv("ANTARIKSHA_MEDIA_DIR") or STUDIO_ROOT / "media").resolve()
MEDIA_TYPES = {
    ".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime",
    ".mkv": "video/x-matroska", ".ogv": "video/ogg",
    ".m4a": "audio/mp4", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".oga": "audio/ogg", ".opus": "audio/ogg",
    ".wav": "audio/wav", ".flac": "audio/flac", ".aac": "audio/aac", ".weba": "audio/webm",
    ".vtt": "text/vtt; charset=utf-8", ".srt": "text/plain; charset=utf-8", ".json": "application/json; charset=utf-8",
    ".md": "text/markdown; charset=utf-8", ".csv": "text/csv; charset=utf-8",
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
    ".gif": "image/gif",   # APOD gallery: about 300 archive pictures are GIFs
}
MEDIA_LIST_LIMIT = 5000

STUDIO_STATIC_FILES = {
    "/studio.css", "/studio.js", "/instruments.js", "/explorer.js", "/wow.js", "/sonify.js",
    "/cosmos.js", "/missions.js", "/scrubber.js", "/brand/wordmark.svg",
    "/transport.js", "/media.js", "/spacenow.js", "/closeup.js", "/guide.js",
    "/worlds.js", "/worlds-map.js", "/pictures.js", "/pictures-worker.js", "/ground.js",
}
core.ALLOWED_STATIC_FILES = set(core.ALLOWED_STATIC_FILES) | STUDIO_STATIC_FILES
# /ui/ holds the shared interface kit (web/ui: interaction kit, languages). New files there are
# served without another allowlist change, so later UI modules need only a reload, not a restart.
STUDIO_STATIC_PREFIXES = ("/missions/models/", "/packs/", "/ui/", "/data/constellation_art/", "/data/models/", "/data/isro/", "/data/pictures/", "/data/ground/", "/data/worldmaps/")
core.ALLOWED_STATIC_PREFIXES = tuple(core.ALLOWED_STATIC_PREFIXES) + STUDIO_STATIC_PREFIXES

# 3D Models gallery: OpenSpace sync models + downloaded mission spacecraft models.
_base_models = core.openspace_model_inventory


def _all_models() -> dict:
    base = _base_models()
    extra = missions.model_inventory()
    pretty = {"iss": "ISS · International Space Station", "tiangong": "Tiangong space station"}
    for m in base.get("models", []):
        m.setdefault("group", "Moons & stations" if re.search(r"deimos|phobos", m["name"], re.IGNORECASE) else "Space stations")
        m["name"] = pretty.get(m["name"].lower(), re.sub(r"\s+\d+\s+\d+$", "", m["name"]))
    models = base.get("models", []) + extra
    return {**base, "models": models, "count": len(models)}


core.openspace_model_inventory = _all_models

# ── 1850–2150 event catalogue: comes with the Studio (tools/event_list.py); without it, built once in the background ──
EVENTS_READY = core.DATA_ROOT / "events" / "1850-2150.json"
EVENTS_CACHE = CACHE_DIR / f"events_1850_2150_v{events.CATALOG_VERSION}.json"
_events_state = {"catalog": None, "building": False, "year": None, "error": None}
_events_lock = threading.Lock()


def _events_catalog():
    with _events_lock:
        if _events_state["catalog"] is not None or _events_state["building"]:
            return _events_state["catalog"]
        for place in (EVENTS_READY, EVENTS_CACHE):
            cached = _read_json(place, None)
            if cached and cached.get("version") == events.CATALOG_VERSION:
                _events_state["catalog"] = cached
                return cached
        _events_state["building"] = True

    def work():
        try:
            cat = events.build_catalog(lambda y: _events_state.__setitem__("year", y))
            _write_json_atomic(EVENTS_CACHE, cat)
            _events_state["catalog"] = cat
        except Exception as exc:  # noqa: BLE001 - reported to the client, never fatal
            _events_state["error"] = str(exc)
        finally:
            _events_state["building"] = False

    threading.Thread(target=work, name="events-catalog", daemon=True).start()
    return None


LAST_ASKED = [0.0]      # when the page asked for something last


def _wait_for_calm(calm: float, most: float) -> None:
    """Work that nobody waits for begins when the page has what it asked for. Python does one thing at a time: calculating
    while the window opens kept the page without its files, and the window stayed black."""
    began = time.monotonic()
    while (now := time.monotonic()) - began < most and not (LAST_ASKED[0] and now - LAST_ASKED[0] > calm):
        time.sleep(0.1)


def _join_stars() -> None:
    """The first start after an update joins the star tables once, so that the star layer opens at once later."""
    try:
        if core.gaia.available() and not core.gaia.kept():
            _wait_for_calm(5, 90)
            core.gaia.join()
    except Exception as exc:  # noqa: BLE001 - the layer tries again when it is opened
        print(f"Stars: {exc}")


# File check engine (tools/file_check.py): one read-only run at a time, in a background thread.
FILECHECK = {"state": "idle", "label": "", "progress": 0.0, "report": None, "error": None}
FILECHECK_LOCK = threading.Lock()


def _filecheck_start(deep: bool) -> dict:
    with FILECHECK_LOCK:
        if FILECHECK["state"] == "running":
            return dict(FILECHECK, report=None)
        FILECHECK.update(state="running", label="Starting", progress=0.0, error=None, deep=deep)

    def work():
        try:
            sys.path.insert(0, str(STUDIO_ROOT / "tools"))
            import file_check
            report = file_check.run(deep, lambda label, frac: FILECHECK.update(label=label, progress=round(frac, 3)))
            FILECHECK.update(state="done", report=report, progress=1.0, label="Done")
        except Exception as exc:  # report the failure to the page instead of dying silently
            FILECHECK.update(state="failed", error=f"{type(exc).__name__}: {exc}")

    threading.Thread(target=work, name="file-check", daemon=True).start()
    return dict(FILECHECK, report=None)


# Update engine (tools/update.py): one job at a time, run as a child process so a slow upstream never
# blocks the server. The CLI and this panel share user/updates/ (state, history, progress, lock).
UPDATES = {"state": "idle", "action": None, "sources": [], "result": None, "error": None, "started": None}
UPDATES_LOCK = threading.Lock()
UPDATES_DIR = STUDIO_ROOT / "user" / "updates"
UPDATES_SETTINGS = UPDATES_DIR / "settings.json"


def _updates_start(action: str, sources: list[str], run: str | None = None, auto: bool = False) -> dict:
    cmd = [sys.executable, str(STUDIO_ROOT / "tools" / "update.py")]
    if action == "check":
        cmd += ["check", *sources, "--json"]
    elif action == "apply":
        # pressing Update is the go-ahead, so preview sources and big downloads get --yes
        cmd += ["apply", *sources, "--json"] + (["--auto"] if auto else ["--yes"])
    elif action == "rollback" and run and re.fullmatch(r"[0-9]{8}-[0-9]{6}-[a-z0-9_-]+", run):
        cmd += ["rollback", run, "--json"]
    else:
        return {"error": "Unknown update action."}
    with UPDATES_LOCK:
        if UPDATES["state"] == "running":
            return dict(UPDATES)
        UPDATES.update(state="running", action=action, sources=sources, result=None, error=None,
                       started=datetime.now(timezone.utc).isoformat(timespec="seconds"))

    def work():
        try:
            proc = subprocess.run(cmd, cwd=str(STUDIO_ROOT), capture_output=True, text=True, encoding="utf-8",
                                  errors="replace", env=dict(os.environ, PYTHONIOENCODING="utf-8"), timeout=6 * 3600)
            try:
                result = json.loads(proc.stdout) if proc.stdout.strip() else None
            except ValueError:
                result = None
            err = None
            if result is None:
                err = (proc.stderr or proc.stdout or f"update.py exited with {proc.returncode}").strip()[-600:]
            UPDATES.update(state="done" if err is None else "failed", result=result, error=err)
        except Exception as exc:
            UPDATES.update(state="failed", error=f"{type(exc).__name__}: {exc}")

    threading.Thread(target=work, name="update-engine", daemon=True).start()
    return dict(UPDATES)


def _updates_status() -> dict:
    try:
        sources = json.loads((STUDIO_ROOT / "tools" / "update_sources.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        sources = {}
    history = _read_json(UPDATES_DIR / "history.json", [])
    return {
        "job": dict(UPDATES),
        "sources": {k: {"label": v.get("label", k), "mode": v.get("mode", "preview")}
                    for k, v in sources.items() if not k.startswith("_")},
        "state": _read_json(UPDATES_DIR / "state.json", {}),
        "progress": _read_json(UPDATES_DIR / "progress.json", None) if UPDATES["state"] == "running" else None,
        "history": [{k: r.get(k) for k in ("run", "source", "label", "status", "started", "finished", "rolledBack",
                                             "summary", "errors")} | {"files": len(r.get("files") or [])}
                    for r in history[-12:]][::-1],
        "settings": _read_json(UPDATES_SETTINGS, {"auto": False}),
    }


def _updates_auto_loop() -> None:
    """Opt-in only ("Keep satellites and APOD updated"): apply the auto sources at most once a day."""
    time.sleep(90)                                   # let the Studio finish starting first
    while True:
        settings = _read_json(UPDATES_SETTINGS, {})
        if settings.get("auto"):
            last = settings.get("lastAuto")
            due = True
            if last:
                try:
                    due = (datetime.now(timezone.utc) - datetime.fromisoformat(last)).total_seconds() > 20 * 3600
                except ValueError:
                    pass
            if due and UPDATES["state"] != "running":
                settings["lastAuto"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
                _write_json_atomic(UPDATES_SETTINGS, settings)
                _updates_start("apply", [], auto=True)
        time.sleep(3600)


def _read_json(path: Path, fallback):            # for files that can be made again; the person's own files go through ownfiles.py
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return fallback


def _write_json_atomic(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with _WRITE_LOCK:
        tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        for wait in (0.01, 0.03, 0.1, 0.3, None):    # Windows refuses while another request reads the file
            try:
                return os.replace(tmp, path)
            except PermissionError:
                if wait is None:
                    raise
                time.sleep(wait)


def _media_path(rel: str) -> Path | None:
    """Resolve a path under MEDIA_ROOT; None for dot-files, '..' or anything that escapes it."""
    parts = core.safe_parts(rel.replace("\\", "/"))
    if parts is None:
        return None
    target = MEDIA_ROOT.joinpath(*parts) if parts else MEDIA_ROOT
    try:
        target.resolve().relative_to(MEDIA_ROOT)
    except (ValueError, OSError):
        return None
    return target


def _parse_range(header: str, size: int) -> tuple[int, int] | None:
    """One 'bytes=a-b' range -> (start, end) inclusive; None if unsatisfiable or malformed."""
    m = re.fullmatch(r"bytes=(\d*)-(\d*)", header.strip())
    if not m or not (m.group(1) or m.group(2)):
        return None
    if m.group(1):
        start = int(m.group(1))
        end = min(int(m.group(2)), size - 1) if m.group(2) else size - 1
    else:
        start, end = max(0, size - int(m.group(2))), size - 1
    return (start, end) if start <= end and start < size else None


def _is_loopback(address: str) -> bool:
    return address in ("127.0.0.1", "::1", "localhost") or address.startswith("127.")


# Pages that a link on another site may open. Everything else answers the Studio's own page only.
PAGES = ("/", "/index.html", "/ui/render/", "/ui/render/index.html", "/ui/render/still.html")
# What belongs to the person: never for another computer, also with --host.
PRIVATE = ("/api/studio/prefs", "/api/studio/bookmarks", "/api/studio/captures", "/api/studio/filecheck",
           "/api/studio/updates", "/api/studio/state", "/api/store", "/api/tara")
NUMBERS = ("lat", "lon", "alt", "ra", "dec", "years", "start", "step")
GONE = (BrokenPipeError, ConnectionResetError, ConnectionAbortedError)
OWN_ONLY = "Only the Studio itself may ask for this."


def _netloc(url: str) -> str:
    try:
        return urlparse(url).netloc.lower()
    except ValueError:
        return ""


def _query_error(query: dict) -> str | None:
    """Numbers and dates that no route can use, refused in one place."""
    for key in NUMBERS:
        for text in query.get(key, ()):
            try:
                if not math.isfinite(float(text)):
                    raise ValueError
            except ValueError:
                return f"Give {key} as a number."
    for text in query.get("epoch", ()):
        try:
            when = datetime.fromisoformat(text.replace("Z", "+00:00"))
            year = (when if when.tzinfo is None else when.astimezone(timezone.utc)).year
        except ValueError:
            continue                                 # the route says what it expects
        except OverflowError:
            year = 0
        if not 1800 <= year <= 2200:
            return "The Studio covers the years 1850 to 2150."
    return None


class StudioHandler(core.AtlasHandler):
    """AtlasHandler + Studio static mapping and APIs."""

    server_version = "AntarikshaStudio/" + STUDIO_VERSION
    own_names = frozenset({"localhost"})             # main() adds the computer's name when --host opens the network
    _begun = False

    # ── one way in ────────────────────────────────────────────────────────
    def do_GET(self):
        self._answer(self._get)

    def do_HEAD(self):
        self._answer(self._head)

    def do_POST(self):
        self._answer(self._post)

    def _answer(self, route) -> None:
        """Every request passes here: first who asks and for what, then the route, and an answer in any case."""
        self._begun = False
        LAST_ASKED[0] = time.monotonic()
        try:
            refused = self._refusal()
            if refused:
                self._drain()
                self.send_json({"error": refused[1]}, refused[0])
            else:
                route()
        except GONE:
            self.close_connection = True             # the page moved on
        except Exception as exc:  # noqa: BLE001 - said to the page and written down here
            self.close_connection = True
            print(f"{self.command} {self.path[:200]} failed\n{traceback.format_exc()}", file=sys.stderr, flush=True)
            if not self._begun:
                self._headers_buffer = []
                with contextlib.suppress(*GONE):
                    self.send_json({"error": f"The Studio could not do this ({type(exc).__name__})."}, 500)

    def _refusal(self) -> tuple[int, str] | None:
        """A foreign page can point its own name at this PC or send a form here. It can't change what the browser
        writes into Host, Origin and Sec-Fetch-Site. An address can't be pointed elsewhere, a name can."""
        host = (self.headers.get("Host") or "").lower()
        try:
            name = urlparse(f"//{host}").hostname or ""
            target = urlparse(self.path)
        except ValueError:
            return 400, "Bad address."
        if name not in self.own_names:
            try:
                ipaddress.ip_address(name)
            except ValueError:
                return 403, "Open the Studio at 127.0.0.1 or localhost."
        origin = self.headers.get("Origin")
        if origin is not None and _netloc(origin) != host:
            return 403, OWN_ONLY
        if self.headers.get("Sec-Fetch-Site") in ("cross-site", "same-site") and not (
                self.command == "GET" and target.path in PAGES and self.headers.get("Sec-Fetch-Dest") == "document"):
            return 403, OWN_ONLY
        near = _is_loopback(self.client_address[0])
        if not near and (self.command == "POST" or any(target.path == p or target.path.startswith(p + "/") for p in PRIVATE)):
            return 403, "Only on the computer where the Studio runs."
        problem = _query_error(parse_qs(target.query)) if self.command == "GET" else None
        return (400, problem) if problem else None

    def _drain(self) -> None:
        """Read a small body that is refused: closing with unread data makes the system drop the answer too."""
        with contextlib.suppress(ValueError, OSError):
            length = int(self.headers.get("Content-Length") or 0)
            if 0 < length <= 1 << 20:
                self.connection.settimeout(2)
                self.rfile.read(length)

    def list_directory(self, path):
        self.send_error(404)
        return None

    def translate_path(self, path: str) -> str:
        parts = core.safe_parts(unquote(urlparse(path).path))
        if parts is None:
            return str(WEB_ROOT / "not-found")
        if len(parts) > 1 and parts[0] == "missions" and parts[1] == "models":
            base, rest = missions.MISSIONS_ROOT, parts[1:]
        elif parts and parts[0] == "data":
            base, rest = core.DATA_ROOT, parts[1:]
        elif parts and parts[0] == "vendor":
            base, rest = core.VENDOR_ROOT, parts[1:]
        else:
            base, rest = WEB_ROOT, parts
        target = base.joinpath(*rest) if rest else base
        return str(target)

    def end_headers(self):
        # Studio UI files change often during development; never cache them.
        if self._is_ui_file():
            self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "frame-ancestors 'self'")   # no other site may show it inside itself
        super().end_headers()
        self._begun = True

    def _is_ui_file(self) -> bool:
        path = urlparse(self.path).path
        return (path in ("/", "/index.html", "/app.js", "/scene.js", "/styles.css") or path in STUDIO_STATIC_FILES
                or path.startswith(("/packs/", "/ui/")))

    def send_head(self):
        # An update can bring files with an older date than the ones they replace. By date alone the
        # window would be told "not modified" and keep showing the old Studio, so always send these.
        if self._is_ui_file():
            del self.headers["If-Modified-Since"]
        return super().send_head()

    # ── HEAD ──────────────────────────────────────────────────────────────
    def _head(self):
        if urlparse(self.path).path.startswith("/media/"):
            return self._serve_media(head_only=True)
        return super().do_HEAD()

    # ── GET ───────────────────────────────────────────────────────────────
    def _get(self):
        path = urlparse(self.path).path
        if path.startswith("/media/"):
            return self._serve_media()
        if path == "/api/studio/media":
            return self._media_list(parse_qs(urlparse(self.path).query))
        if path == "/api/studio/info":
            info = self._studio_info()
            if not _is_loopback(self.client_address[0]):     # folders carry the person's name
                info = {k: v for k, v in info.items() if k not in ("root", "paths")}
            return self.send_json(info)
        if path == "/api/studio/prefs":
            return self.send_json({"prefs": ownfiles.state()["settings"]})
        if path == "/api/studio/bookmarks":
            return self.send_json({"bookmarks": ownfiles.views.read()})
        if path == "/api/studio/state":
            return self.send_json(ownfiles.state((parse_qs(urlparse(self.path).query).get("tag") or [""])[0]))
        if path == "/api/studio/filecheck":
            return self.send_json(dict(FILECHECK))
        if path == "/api/studio/updates":
            return self.send_json(_updates_status())
        if path == "/api/moons":
            query = parse_qs(urlparse(self.path).query)
            epoch = query.get("epoch", [""])[0] or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")
            systems = [s for s in query.get("systems", [""])[0].split(",") if s] or None
            everything = query.get("set", ["major"])[0] == "all"
            with_elements = query.get("elements", ["0"])[0] in ("1", "true")
            try:
                return self.send_json(moons.moon_states(epoch, systems, everything=everything, elements=with_elements))
            except (ValueError, OverflowError) as exc:
                return self.send_json({"error": str(exc)}, 400)
        if path == "/api/track":
            query = parse_qs(urlparse(self.path).query)
            try:
                return self.send_json(track.track(float(query.get("start", [""])[0]), float(query.get("step", ["0"])[0]),
                                                  int(query.get("count", ["1"])[0]), query.get("model", ["spice"])[0]))
            except (ValueError, OverflowError) as exc:
                return self.send_json({"error": str(exc)}, 400)
        if path == "/api/live":
            name = parse_qs(urlparse(self.path).query).get("part", [""])[0]
            if name not in live.PARTS:
                return self.send_json({"error": "Unknown part."}, 404)
            return self.send_json(live.part(name))
        if path in ("/api/live/risk", "/api/live/risk-path"):
            des = parse_qs(urlparse(self.path).query).get("des", [""])[0]
            answer = (live.risk_path if path.endswith("-path") else live.risk_dates)(des)
            return self.send_json(answer or {"error": "This asteroid is not on the list."}, 200 if answer else 404)
        if path == "/api/live/feed":
            name = parse_qs(urlparse(self.path).query).get("name", [""])[0]
            return self.send_json(live.feed(name)) if name in (live.FEEDS.keys() | live.FILM_FEEDS.keys()) else self.send_json({"error": "Unknown feed."}, 404)
        if path in ("/api/live/picture", "/api/live/raw"):
            return self._live_file(path, parse_qs(urlparse(self.path).query))
        if path.startswith("/api/feeds"):
            return self._feeds(path, parse_qs(urlparse(self.path).query))
        if path == "/api/store":
            return self.send_json(store.status() | {"raw": store.raw_list()})
        if path == "/api/store/file":
            return self._store_file(parse_qs(urlparse(self.path).query).get("name", [""])[0])
        if path.startswith("/api/tara"):
            return self._tara(path, parse_qs(urlparse(self.path).query))
        if path == "/api/worlds":
            return self.send_json({"names": worlds.name_counts(), "moon": worlds.moon_state()})
        if path == "/api/worlds/names":
            world = parse_qs(urlparse(self.path).query).get("world", [""])[0]
            return self.send_json({"names": worlds.names(world), "sites": landings.sites().get(world, [])})
        if path == "/api/worlds/search":
            text = parse_qs(urlparse(self.path).query).get("q", [""])[0]
            return self.send_json({"hits": worlds.search(text), "landings": landings.search(text)})
        if path == "/api/worlds/moon":
            return self._moon_piece(parse_qs(urlparse(self.path).query))
        if path == "/api/pictures":
            return self.send_json(pictures.shelves())
        if path == "/api/pictures/bytes":
            return self._picture_piece(parse_qs(urlparse(self.path).query))
        if path == "/api/missions":
            return self.send_json({"missions": [{**m, "steps": guide.step_list(m["id"])} for m in missions.available()]})
        if path == "/api/missions/guide":
            if core.spice is None:
                return self.send_json({"error": "The mission guide needs the SPICE runtime (spiceypy)."}, 503)
            told = guide.guide(parse_qs(urlparse(self.path).query).get("id", [""])[0])
            return self.send_json(told or {"error": "No guide for this mission."}, 200 if told else 404)
        if path == "/api/missions/trajectory":
            query = parse_qs(urlparse(self.path).query)
            mid = query.get("id", [""])[0]
            if mid not in missions.MISSIONS:
                return self.send_json({"error": "Unknown mission."}, 404)
            if core.spice is None:
                return self.send_json({"error": "Trajectories need the SPICE runtime (spiceypy)."}, 503)
            return self.send_json(missions.trajectory(mid))
        if path == "/api/missions/closeup":
            near = missions.closeup(parse_qs(urlparse(self.path).query).get("id", [""])[0])
            return self.send_json(near or {"error": "No close path for this mission."}, 200 if near else 404)
        if path == "/api/events/catalog":
            return self._events_catalog_page(parse_qs(urlparse(self.path).query))
        if path.startswith("/api/events/"):
            return self._events(path, parse_qs(urlparse(self.path).query))
        if path == "/api/milkyway/volume":
            return self._milkyway(parse_qs(urlparse(self.path).query))
        if path == "/api/studio/captures":
            return self.send_json({"captures": self._list_captures(), "folder": str(CAPTURE_DIR)})
        return super().do_GET()

    def _feeds(self, path: str, query: dict):
        """Maps, fires, lightning, readings, radio, groups and sharp pictures from satellites."""
        first = {k: v[0] for k, v in query.items()}
        what = path[len("/api/feeds"):].strip("/")
        if what == "":
            index = sharp.index()
            hidden = ("url", "picture")
            return self.send_json(feeds.catalogue() | {k: [{a: b for a, b in s.items() if a not in hidden} for s in index[k]] for k in ("sharp", "radar")})
        plain = {"fires": feeds.fires, "lightning": feeds.lightning, "readings": feeds.readings, "groups": feeds.groups}
        if what in plain:
            return self.send_json(plain[what]())
        if what == "times":
            answer = feeds.map_times(first.get("map", ""))
            return self.send_json(answer or {"error": "Unknown map."}, 200 if answer else 404)
        if what == "radio":
            return self.send_json(feeds.radio(int(first["id"])) if re.fullmatch(r"[0-9]{1,9}", first.get("id", "")) else {"error": "Give a number."})
        if what in ("map", "legend"):
            file, error = feeds.legend(first.get("map", "")) if what == "legend" else feeds.map_picture(first.get("map", ""), first.get("time", ""))
            return self._send_file(file, "image/png", keep=True) if file else self.send_json({"error": error}, 502)
        try:
            if what == "scene":
                answer = sharp.scene(first.get("id", ""))
                return self.send_json(answer or {"error": "Unknown picture."}, 200 if answer else 404)
            if what == "square":
                data = sharp.square(first.get("id", ""), *(int(first.get(k, "-1")) for k in ("level", "x", "y")))
                return self._send_bytes(data, "image/jpeg") if data else self.send_json({"error": "Nothing there."}, 404)
            if what == "radar":
                shot = next((r for r in sharp.index()["radar"] if r["id"] == first.get("id")), None)
                file, error = live._get(f"radar-{shot['id']}.png", shot["picture"], 365 * 86400) if shot else (None, "Unknown picture.")
                return self._send_file(file, "image/png", keep=True) if file else self.send_json({"error": error}, 502)
        except (ValueError, OSError) as exc:
            return self.send_json({"error": live._reason(exc)}, 502)
        return self.send_json({"error": "Not found."}, 404)

    def _store_file(self, name: str):
        file = store.file(name)
        ctype = {".png": "image/png", ".jpg": "image/jpeg", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".mp4": "video/mp4"}.get(file.suffix.lower()) if file else None
        return self._send_file(file, ctype) if ctype else self.send_json({"error": "Not found."}, 404)

    def _moon_piece(self, query: dict):
        try:
            start, length = (int(query.get(k, [""])[0]) for k in ("from", "length"))
        except ValueError:
            return self.send_json({"error": "Give from and length."}, 400)
        data, error = worlds.moon_piece(query.get("name", [""])[0], start, length)
        if data is None:
            return self.send_json({"error": error}, 502)
        return self._send_bytes(data)

    def _picture_piece(self, query: dict):
        try:
            start, length = (int(query.get(k, [""])[0]) for k in ("from", "length"))
        except ValueError:
            return self.send_json({"error": "Give from and length."}, 400)
        data = pictures.piece(query.get("id", [""])[0], start, length)
        return self._send_bytes(data) if data is not None else self.send_json({"error": "This picture is not on this computer."}, 404)

    def _send_bytes(self, data: bytes, ctype: str = "application/octet-stream") -> None:
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass  # the view moved on
        return None

    def _live_file(self, path: str, query: dict):
        if path == "/api/live/raw":
            file, error = live.raw_file(query.get("name", [""])[0]), "Nothing is stored yet."
        else:
            file, error = live.picture(query.get("id", [""])[0])
        if not file:
            return self.send_json({"error": error}, 404)
        data = file.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "image/jpeg" if file.suffix == ".jpg" else "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _events(self, path: str, query: dict):
        if core.spice is None:
            return self.send_json({"error": "Event finders need the SPICE runtime (spiceypy)."}, 503)
        try:
            start = events.parse_start(query.get("from", [""])[0])
            if path == "/api/events/eclipses":
                years = max(0.1, min(float(query.get("years", ["5"])[0]), 20.0))
                site = None
                if query.get("lat") and query.get("lon"):
                    site = {"lat": float(query["lat"][0]), "lon": float(query["lon"][0]),
                            "altKm": float(query.get("alt", ["0"])[0]) / 1000.0}
                clock = events.parse_start(query["clock"][0]) if query.get("clock") else None
                return self.send_json(events.eclipses(start, years, site, clock))
            if path == "/api/events/galilean":
                return self.send_json(events.galilean_events(start, int(query.get("days", ["3"])[0])))
        except (ValueError, OverflowError) as exc:
            return self.send_json({"error": str(exc)}, 400)
        except core.spice.utils.exceptions.SpiceyError as exc:
            return self.send_json({"error": "Outside ephemeris coverage: " + str(exc).splitlines()[0][:160]}, 400)
        return self.send_json({"error": "Unknown event finder."}, 404)

    def _events_catalog_page(self, query: dict):
        if core.spice is None:
            return self.send_json({"error": "Event finders need the SPICE runtime (spiceypy)."}, 503)
        cat = _events_catalog()
        if cat is None:
            return self.send_json({"building": True, "year": _events_state["year"], "error": _events_state["error"],
                                   "from": 1850, "to": 2150})
        try:
            y0 = int(query.get("fromYear", ["1850"])[0])
            y1 = int(query.get("toYear", ["2150"])[0])
            limit = max(1, min(int(query.get("limit", ["200"])[0]), 1000))
            offset = max(0, int(query.get("offset", ["0"])[0]))
        except ValueError:
            return self.send_json({"error": "Bad range."}, 400)
        types = {t for t in query.get("types", [""])[0].split(",") if t}
        kinds = {k for k in query.get("kinds", [""])[0].split(",") if k}
        rows = [e for e in cat["events"]
                if y0 <= int(e["maximum"][:4]) <= y1
                and (not types or e["type"] in types)
                and (not kinds or e.get("kind") in kinds)]
        page = [dict(e) for e in rows[offset:offset + limit]]
        if query.get("lat") and query.get("lon"):
            site = {"lat": float(query["lat"][0]), "lon": float(query["lon"][0]),
                    "altKm": float(query.get("alt", ["0"])[0]) / 1000.0}
            for e in page:
                try:
                    e["local"] = events.local_circumstances(e, site)
                except core.spice.utils.exceptions.SpiceyError:
                    e["local"] = None
        return self.send_json({"total": len(rows), "offset": offset, "events": page, "counts": cat["counts"],
                               "from": cat["from"], "to": cat["to"], "model": cat["model"]})

    def _milkyway(self, query: dict):
        level = query.get("level", ["low"])[0]
        try:
            file = galaxy.level_path(level, CACHE_DIR)
        except ValueError as exc:
            return self.send_json({"error": str(exc)}, 400)
        except (FileNotFoundError, ImportError) as exc:
            return self.send_json({"error": str(exc)}, 404)
        nx, ny, nz = galaxy.dims(level)
        size = file.stat().st_size
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(size))
        self.send_header("X-Volume-Dims", f"{nx},{ny},{nz}")
        self.send_header("Access-Control-Expose-Headers", "X-Volume-Dims")
        self.send_header("Cache-Control", "max-age=86400")
        self.end_headers()
        with file.open("rb") as fh:
            shutil.copyfileobj(fh, self.wfile, 4 * 1024 * 1024)
        return None

    def _tara(self, path: str, query: dict | None):
        """The smart engine knows what the person looked at: PRIVATE and _refusal keep it for this PC."""
        part = path[len("/api/tara"):].strip("/")
        if query is not None:
            answer = tara.get(part, query)
        else:
            body = self._read_body_json(MAX_SPEECH_BODY if part in ("hear", "chats") else MAX_JSON_BODY)
            if not isinstance(body, dict):
                return self.send_json({"error": "Expected a JSON object."}, 400)
            answer = tara.post(part, body)
        return self.send_json(answer or {"error": "Unknown request."}, 200 if answer else 404)

    # ── POST ──────────────────────────────────────────────────────────────
    def _post(self):
        path = urlparse(self.path).path
        if path == "/api/studio/prefs":
            body = self._read_body_json()
            if not isinstance(body, dict):
                return self.send_json({"error": "Preferences must be a JSON object."}, 400)
            ownfiles.old_prefs(body)
            return self.send_json({"ok": True})
        if path == "/api/studio/bookmarks":
            body = self._read_body_json()
            if not isinstance(body, list) or len(body) > 200:
                return self.send_json({"error": "Bookmarks must be a JSON list (max 200)."}, 400)
            return self.send_json({"ok": True, "count": ownfiles.old_views(body)})
        if path == "/api/studio/state":
            body = self._read_body_json()
            try:
                answer, code = ownfiles.act(body) if isinstance(body, dict) else ({"error": "Expected a JSON object."}, 400)
            except OSError as exc:
                full = exc.errno == errno.ENOSPC
                answer, code = {"error": "This disk is full." if full else f"The folder of your settings can't be written: {USER_ROOT}"}, 507 if full else 500
            return self.send_json(answer, code)
        if path == "/api/feeds/groups":
            body = self._read_body_json()
            return self.send_json(feeds.refresh_group(str(body.get("id"))) if isinstance(body, dict) else {"error": "Give a group."})
        if path == "/api/store":
            body = self._read_body_json()
            if isinstance(body, dict) and body.get("do") == "open":
                _reveal_folder(store.folder())
                return self.send_json({"ok": True})
            answer = store.act(body) if isinstance(body, dict) else None
            return self.send_json(answer or {"error": "Unknown request."}, 200 if answer else 400)
        if path.startswith("/api/tara/"):
            if (self.headers.get("Content-Type") or "").split(";")[0].strip().lower() != "application/json":
                return self.send_json({"error": "Send JSON."}, 415)
            return self._tara(path, None)
        if path == "/api/pictures":
            body = self._read_body_json()
            answer = pictures.act(str(body.get("id")), str(body.get("do")), str(body.get("size") or "original")) if isinstance(body, dict) else None
            return self.send_json(answer or {"error": "Unknown picture."}, 200 if answer else 404)
        if path == "/api/studio/filecheck":
            body = self._read_body_json()
            return self.send_json(_filecheck_start(bool(isinstance(body, dict) and body.get("deep"))))
        if path == "/api/studio/updates":
            body = self._read_body_json()
            if not isinstance(body, dict):
                return self.send_json({"error": "Expected a JSON object."}, 400)
            action = str(body.get("action") or "")
            if action == "settings":
                settings = _read_json(UPDATES_SETTINGS, {})
                settings["auto"] = bool(body.get("auto"))
                _write_json_atomic(UPDATES_SETTINGS, settings)
                return self.send_json({"ok": True, "settings": settings})
            asked, run, known = body.get("sources") or [], body.get("run"), set(_updates_status()["sources"])
            if not isinstance(asked, list) or not isinstance(run, str | None) or any(x not in known for x in map(str, asked)):
                return self.send_json({"error": "Unknown update source."}, 400)
            return self.send_json(_updates_start(action, asked, run=run))
        if path == "/api/studio/capture":
            return self._save_capture()
        if path == "/api/studio/film":
            return self._save_film()
        if path == "/api/studio/shutdown":
            # Safe exit: the page has already saved everything; answer, then stop serving.
            body = self._read_body_json()
            if not isinstance(body, dict) or body.get("confirm") is not True:
                return self.send_json({"error": "Send {\"confirm\": true}."}, 400)
            if (self.headers.get("Content-Type") or "").split(";")[0].strip().lower() != "application/json":
                return self.send_json({"error": "Shutdown is only accepted from the app itself."}, 403)    # a second lock: a web page can't send JSON here without being asked first
            self.send_json({"ok": True})
            print("\nSafe exit requested from the app: settings saved, stopping.", flush=True)
            threading.Thread(target=self.server.shutdown, name="safe-exit", daemon=True).start()
            return None
        if path == "/api/studio/full":
            # only the system can let a window cover the screen without the browser's full screen and its note about Esc
            body = self._read_body_json()
            if not isinstance(body, dict) or not isinstance(body.get("on"), bool):
                return self.send_json({"error": "Send {\"on\": true} or false."}, 400)
            return self.send_json({"ok": _is_loopback(self.client_address[0]) and taskbar.full_screen(APP_PROFILE, STUDIO_ROOT, body["on"])})
        if path == "/api/studio/pointer-notes":                       # test version only
            body, file = self._read_body_json(), USER_ROOT / "pointer-notes.txt"
            if isinstance(body, dict) and isinstance(body.get("text"), str) and (not file.exists() or file.stat().st_size < 8_000_000):
                with file.open("a", encoding="utf-8") as out:
                    out.write(body["text"] + "\n" + f"== page {body.get('at')} {taskbar.pointer_now(APP_PROFILE)}\n")
            return self.send_json({"ok": True})
        if path == "/api/studio/mic-settings":
            if sys.platform != "win32" or not _is_loopback(self.client_address[0]):
                return self.send_json({"ok": False})
            os.startfile("ms-settings:privacy-microphone")
            return self.send_json({"ok": True})
        if path == "/api/studio/open-link":
            body = self._read_body_json()
            url = body.get("url") if isinstance(body, dict) else None
            if not isinstance(url, str) or len(url) > 4000 or not re.fullmatch(r"https?://[^\s\"<>\\^`{|}\x00-\x1f]+", url):
                return self.send_json({"error": "Only web addresses can be opened."}, 400)
            if (self.headers.get("Content-Type") or "").split(";")[0].strip().lower() != "application/json" or not _is_loopback(self.client_address[0]):
                return self.send_json({"error": "Links are only opened for the app itself."}, 403)
            return self.send_json({"ok": sys.platform == "win32" and webbrowser.open(url)})
        if path == "/api/studio/open-captures":
            CAPTURE_DIR.mkdir(parents=True, exist_ok=True)
            _reveal_folder(CAPTURE_DIR)
            return self.send_json({"ok": True, "folder": str(CAPTURE_DIR)})
        return self.send_json({"error": "Not found."}, 404)

    # ── media ─────────────────────────────────────────────────────────────
    def _serve_media(self, head_only: bool = False):
        """Stream a file from MEDIA_ROOT with single-range support (video seeking needs 206)."""
        target = _media_path(unquote(urlparse(self.path).path)[len("/media/"):])
        ctype = MEDIA_TYPES.get(target.suffix.lower()) if target is not None else None
        if target is None or ctype is None or not target.is_file():
            return self.send_json({"error": "Not found."}, 404)
        return self._send_file(target, ctype, head_only)

    def _send_file(self, target: Path, ctype: str, head_only: bool = False, keep: bool = False):
        st = target.stat()
        start, end, status = 0, st.st_size - 1, 200
        header = self.headers.get("Range")
        if header:
            span = _parse_range(header, st.st_size)
            if span is None:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{st.st_size}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return None
            (start, end), status = span, 206
        length = max(0, end - start + 1)
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{st.st_size}")
        self.send_header("Last-Modified", self.date_time_string(int(st.st_mtime)))
        self.send_header("Cache-Control", "max-age=86400" if keep else "no-cache")
        self.end_headers()
        if head_only or length == 0:
            return None
        try:
            with target.open("rb") as fh:
                fh.seek(start)
                remaining = length
                while remaining > 0:
                    chunk = fh.read(min(1 << 20, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass  # players abort range requests whenever they seek
        return None

    def _media_list(self, query: dict):
        sub = query.get("dir", [""])[0].strip("/")
        base = _media_path(sub)
        if base is None:
            return self.send_json({"error": "Bad folder."}, 400)
        files = []
        if base.is_dir():
            for p in sorted(base.rglob("*")):
                if len(files) >= MEDIA_LIST_LIMIT:
                    break
                rel = p.relative_to(base)
                if p.is_file() and p.suffix.lower() in MEDIA_TYPES and not any(part.startswith(".") for part in rel.parts):
                    files.append({"path": rel.as_posix(), "bytes": p.stat().st_size})
        return self.send_json({"root": str(MEDIA_ROOT) if _is_loopback(self.client_address[0]) else "", "dir": sub, "exists": base.is_dir(), "files": files})

    # ── helpers ───────────────────────────────────────────────────────────
    def _read_body(self, limit: int) -> bytes:
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > limit:
            self._drain()
            raise ValueError("Request body is empty or too large.")
        return self.rfile.read(length)

    def _read_body_json(self, most: int = MAX_JSON_BODY):
        try:
            body = json.loads(self._read_body(most).decode("utf-8"))
            json.dumps(body, allow_nan=False)        # NaN or 1e999 would be stored and then never be read again
            return body
        except (ValueError, RecursionError):
            return None

    def _save_capture(self):
        try:
            body = self._read_body_json(MAX_CAPTURE_BODY)
            data_url = str(body.get("image") or "") if isinstance(body, dict) else ""
            match = re.match(r"^data:image/(png|jpeg);base64,(.+)$", data_url, re.DOTALL)
            if not match:
                raise ValueError("Expected a PNG or JPEG data URL.")
            ext = "jpg" if match.group(1) == "jpeg" else "png"
            raw = base64.b64decode(match.group(2), validate=True)
        except (ValueError, UnicodeDecodeError, AttributeError) as exc:
            return self.send_json({"error": str(exc)}, 400)
        label = re.sub(r"[^A-Za-z0-9_-]+", "-", str(body.get("label") or "view")).strip("-")[:40] or "view"
        stamp = datetime.now().astimezone().strftime("%Y%m%d-%H%M%S")
        CAPTURE_DIR.mkdir(parents=True, exist_ok=True)
        target = CAPTURE_DIR / f"antariksha-{label}-{stamp}.{ext}"
        n = 1
        while target.exists():
            target = CAPTURE_DIR / f"antariksha-{label}-{stamp}-{n}.{ext}"
            n += 1
        target.write_bytes(raw)
        return self.send_json({"ok": True, "file": target.name, "folder": str(CAPTURE_DIR), "bytes": len(raw)})

    def _save_film(self):
        """One more piece of a film that is being recorded: appended where the last one ended."""
        query = parse_qs(urlparse(self.path).query)
        name = (query.get("name") or [""])[0]
        try:
            if not re.fullmatch(r"antariksha-film-[0-9-]{8,30}\.(mp4|webm)", name):
                raise ValueError("Not a film of this program.")
            start = int((query.get("from") or ["0"])[0])
            CAPTURE_DIR.mkdir(parents=True, exist_ok=True)
            if shutil.disk_usage(CAPTURE_DIR).free < store.SPARE:
                return self.send_json({"error": "Not enough room on this disk."}, 507)
            raw = self._read_body(MAX_FILM_PIECE)
        except ValueError as exc:
            return self.send_json({"error": str(exc)}, 400)
        target = CAPTURE_DIR / name
        if start != (target.stat().st_size if target.exists() else 0):
            return self.send_json({"error": "The pieces do not follow each other."}, 409)
        with target.open("ab") as film:
            film.write(raw)
        return self.send_json({"ok": True, "file": name, "bytes": start + len(raw)})

    @staticmethod
    def _list_captures():
        if not CAPTURE_DIR.is_dir():
            return []
        files = sorted(CAPTURE_DIR.glob("antariksha-*.*"), key=lambda p: p.stat().st_mtime, reverse=True)
        return [{"file": p.name, "bytes": p.stat().st_size} for p in files[:50]]

    @staticmethod
    def _studio_info():
        return {
            "edition": STUDIO_EDITION,
            "version": STUDIO_VERSION,
            "build": BUILD_ID,
            "root": str(STUDIO_ROOT),
            "engine": f"Antariksha engine {STUDIO_VERSION}",
            "python": sys.version.split()[0],
            "uptimeSeconds": round(time.time() - STARTED_AT, 1),
            "paths": {
                "data": str(core.DATA_ROOT),
                "vendor": str(core.VENDOR_ROOT),
                "user": str(USER_ROOT),
                "media": str(MEDIA_ROOT),
            },
            "capabilities": {
                "openSpaceData": core.OPENSPACE_ROOT.is_dir(),
                "de430": all(k.is_file() for k in core.SPICE_KERNELS),
                "spice": core.spice is not None,
                "sgp4": core.Satrec is not None,
                "v2Cards": (core.V2_CARDS_DIR / "cards.json").is_file(),
                "skyCatalog": (core.V2_CARDS_DIR / "sky_catalog.json").is_file(),
                "moonSystems": moons.available_systems(),
                "milkyWayVolume": galaxy.available(),
                "eventFinders": core.spice is not None,
                "almanac": _events_state["catalog"] is not None or EVENTS_CACHE.is_file(),
                "missions": len(missions.available()),
                "missionModels": len(missions.model_inventory()),
                "mediaFolder": MEDIA_ROOT.is_dir(),
            },
        }


def _reveal_folder(folder: Path) -> None:
    try:
        if sys.platform == "win32":
            os.startfile(str(folder))
        elif sys.platform == "darwin":
            subprocess.Popen(["open", str(folder)])
        else:
            subprocess.Popen(["xdg-open", str(folder)])
    except OSError:
        pass


def _port_free(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            sock.bind((host, port))
            return True
        except OSError:
            return False


def _port_listening(host: str, port: int) -> bool:
    """True when something already accepts connections on the port. A bind test alone is not
    enough on Windows, where SO_REUSEADDR lets a second server bind a port that another is
    listening on (both then answer at random)."""
    try:
        with socket.create_connection((host, port), timeout=0.5):
            return True
    except OSError:
        return False


def _running_studio(host: str, port: int) -> dict | None:
    """The /api/studio/info of an Antariksha Studio already serving on the port, if any."""
    try:
        with urllib.request.urlopen(f"http://{host}:{port}/api/studio/info", timeout=2) as reply:
            info = json.loads(reply.read().decode("utf-8"))
    except (OSError, ValueError):
        return None
    return info if isinstance(info, dict) and info.get("edition") == STUDIO_EDITION else None


def _retire(host: str, port: int) -> bool:
    """Ends an engine of this folder that was left over from before an update, without a window. True when it is gone."""
    try:
        ask = urllib.request.Request(f"http://{host}:{port}/api/studio/shutdown", b'{"confirm": true}', {"Content-Type": "application/json"})
        urllib.request.urlopen(ask, timeout=3).close()
    except (OSError, ValueError):
        return False
    for _ in range(50):
        if not _port_listening(host, port):
            print("An engine from before the update was still running without a window. It has ended.")
            return True
        time.sleep(0.1)
    return False


def _find_app_browser() -> str | None:
    """Chromium-family browser that supports --app (frameless desktop window)."""
    candidates = []
    if sys.platform == "win32":
        for env in ("PROGRAMFILES(X86)", "PROGRAMFILES", "LOCALAPPDATA"):
            base = os.environ.get(env)
            if not base:
                continue
            candidates += [
                Path(base) / "Microsoft/Edge/Application/msedge.exe",
                Path(base) / "Google/Chrome/Application/chrome.exe",
                Path(base) / "BraveSoftware/Brave-Browser/Application/brave.exe",
            ]
    elif sys.platform == "darwin":
        candidates += [
            Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
            Path("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"),
        ]
    for c in candidates:
        if c.is_file():
            return str(c)
    for name in ("chromium", "chromium-browser", "google-chrome", "microsoft-edge"):
        found = shutil.which(name)
        if found:
            return found
    return None


def _pref(name: str):
    try:
        return json.loads((USER_ROOT / "prefs.json").read_text("utf-8")).get(name)
    except (OSError, ValueError, AttributeError):
        return None


def _starts_full() -> bool:
    """Settings, "Open in full screen": on unless it was switched off."""
    return _pref("startFull") is not False


def _open_window(url: str, prefer_app: bool) -> None:
    exe = _find_app_browser() if prefer_app else None
    if exe:
        profile = APP_PROFILE
        profile.mkdir(parents=True, exist_ok=True)
        subprocess.Popen(
            [
                exe,
                f"--app={url}",
                f"--user-data-dir={profile}",
                "--window-size=1600,960",
                *(["--start-fullscreen"] if _starts_full() and sys.platform != "win32" else []),     # on Windows taskbar.py fills the screen
                *taskbar.QUIET,
                "--no-first-run",
                "--no-default-browser-check",
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    else:
        webbrowser.open(url)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Antariksha Studio desktop server")
    parser.add_argument("--host", default=os.getenv("ATLAS_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.getenv("ATLAS_PORT", "8020")))
    parser.add_argument("--no-window", action="store_true", help="do not open any window")
    parser.add_argument("--browser", action="store_true", help="open a normal browser tab instead of an app window")
    args = parser.parse_args(argv)

    sys.setswitchinterval(0.0005)      # an answer to the page waits ten times less for its turn while something calculates
    url_host = "127.0.0.1" if args.host in ("0.0.0.0", "::") else args.host
    port = args.port
    if _port_listening(url_host, port):
        running = _running_studio(url_host, port)
        if running and running.get("build") == BUILD_ID and running.get("root") == str(STUDIO_ROOT):
            # Single instance: this copy is already running with the same code, so just show it.
            url = f"http://{url_host}:{port}/"
            print(f"{STUDIO_EDITION} is already running at {url}" + ("" if args.no_window else " - opening a window."))
            if not args.no_window:
                _open_window(url, not args.browser)
            return
        if running and running.get("root") == str(STUDIO_ROOT) and taskbar.nobody_looks(APP_PROFILE) and _retire(url_host, port):
            running = None
        if running:
            print(f"Note: an older or different {STUDIO_EDITION} is still running on port {port}.")
            print("      Close its console window to stop it; this one starts on the next free port.")
    while (_port_listening(url_host, port) or not _port_free(args.host, port)) and port < args.port + 20:
        port += 1
    url = f"http://{url_host}:{port}/"

    if any((STUDIO_ROOT / "user" / "updates" / n).is_file() for n in ("swap.json", "release/pending.json")):   # an update was cut off
        subprocess.run([sys.executable, str(STUDIO_ROOT / "tools" / "update.py"), "recover"], cwd=str(STUDIO_ROOT), timeout=600, check=False)

    # A longer accept backlog than socketserver's 5: the APOD gallery grid and the app ask for
    # dozens of small files at once, and on Windows a full backlog refuses the connection.
    ThreadingHTTPServer.request_queue_size = 128
    if not _is_loopback(args.host):
        own = socket.gethostname().lower()
        StudioHandler.own_names = frozenset({"localhost", args.host.lower(), own, own + ".local"})
        print("Note: other computers in this network can open this Studio. Settings, saved views and downloads stay on this one.")
    server = ThreadingHTTPServer((args.host, port), StudioHandler)
    print(f"{STUDIO_EDITION} {STUDIO_VERSION}")
    if os.name == "nt":
        try:
            import ctypes
            ctypes.windll.kernel32.SetConsoleTitleW(f"{STUDIO_EDITION} {STUDIO_VERSION}")
        except (OSError, AttributeError):
            pass
    print(f"  UI      {url}")
    print(f"  data    {core.DATA_ROOT}")
    print(f"  vendor  {core.VENDOR_ROOT}")
    print(f"  user    {USER_ROOT}")
    print(f"  media   {MEDIA_ROOT}")
    print(f"  engine  SPICE={'yes' if core.spice else 'no'}  SGP4={'yes' if core.Satrec else 'no'}")
    print("  Ctrl+C to stop.")
    # Warm the SPICE kernels (DE430 + moon kernels) off the request path so the
    # first view after launch is instant even on a cold disk.
    def _prewarm() -> None:
        _wait_for_calm(1.5, 20)
        try:
            now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")
            core.spice_positions_for(now[:16])
            moons.moon_states(now, everything=True)
            if galaxy.available():
                galaxy.level_path("low", CACHE_DIR)
                galaxy.level_path("medium", CACHE_DIR)
            _events_catalog()
            threading.Thread(target=_join_stars, name="stars", daemon=True).start()
        except (ValueError, OSError):
            pass

    threading.Thread(target=_prewarm, name="spice-prewarm", daemon=True).start()
    threading.Thread(target=_updates_auto_loop, name="update-auto", daemon=True).start()
    store.watch()
    taskbar.quiet(APP_PROFILE, url, _pref("mic") != "no")
    taskbar.keep_icon(APP_PROFILE, STUDIO_ROOT, _starts_full)
    touchpad.watch(USER_ROOT / "touchpad-note.txt", taskbar.in_front(APP_PROFILE))
    if not args.no_window:
        threading.Timer(0.6, _open_window, args=(url, not args.browser)).start()
    with contextlib.suppress(ValueError, OSError):  # ended by the system: close Tara's program too
        signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    try:
        server.serve_forever()
        print("Antariksha Studio stopped (safe exit).")
    except KeyboardInterrupt:
        print("\nStopping Antariksha Studio.")
    finally:
        tara.close()
        server.server_close()


if __name__ == "__main__":
    main()
