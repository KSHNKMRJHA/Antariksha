"""Downloads of satellite data: finished pictures or raw files, and their automatic clearing.

Everything lands in ``user/satellite-data``. ``index.json`` there names each file that this program fetched,
and only those are ever deleted: a file that somebody else put into the folder is never touched. Automatic
clearing is off until the person switches it on, and a file marked "keep" stays whatever the rules say.
"""
from __future__ import annotations

import json
import re
import shutil
import sys
import threading
import time
import uuid
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import unquote, urlparse

import feeds
import ownfiles
import live
import sharp

UA = {"User-Agent": "Antariksha-Studio"}
SPARE = 1 << 30                                 # leave this much room on the disk
PIECE = 256 << 10
EVERY = {"start": None, "hour": 3600, "day": 86400, "week": 7 * 86400}
RULES = {"auto": False, "days": 30, "maxMB": 2000, "every": "day", "last": 0}

_folder: Path | None = None
_book: ownfiles.Book | None = None
_lock = threading.RLock()
_jobs: dict[str, dict] = {}


def configure(user_root: Path) -> None:
    global _folder, _book
    _folder = Path(user_root) / "satellite-data"
    _book = ownfiles.Book(_folder / "index.json", "the list of downloads", _clean)


def folder() -> Path:
    _folder.mkdir(parents=True, exist_ok=True)
    return _folder


# ── the list of files ─────────────────────────────────────────────────────
def _clean(raw) -> tuple[dict, int]:
    raw = {} if raw is None else raw
    number = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
    rules, files = raw.get("rules", {}), raw.get("files", [])
    good = [f for f in files if isinstance(f, dict) and isinstance(f.get("file"), str) and f["file"] and number(f.get("saved"))]
    kept = {k: v for k, v in rules.items() if k in RULES and (v in EVERY if k == "every" else isinstance(v, bool) if k == "auto" else number(v) and v >= 0)}
    return {"rules": {**RULES, **kept}, "files": good}, len(files) - len(good) + len(rules) - len(kept)


def _read() -> dict:
    return _book.read()


def _write(book: dict) -> None:
    _book.write(book)


def _path(name: str) -> Path | None:
    """A file of ours by its name; never a path, a link or the list itself."""
    if not re.fullmatch(r"[\w.()+-]+(?: [\w.()+-]+)*", name) or name.startswith(".") or name.startswith("index.json"):
        return None
    path = _folder / name
    return path if path.is_file() and not path.is_symlink() else None


def _present(book: dict) -> list[dict]:
    """The files that are still there, the newest first."""
    out = []
    for f in book["files"]:
        path = _path(f["file"])
        if path:
            out.append({**f, "bytes": path.stat().st_size})
    return sorted(out, key=lambda f: -f["saved"])


def due(files: list[dict], rules: dict, now: float | None = None) -> list[dict]:
    """What the rules would delete now: first what is too old, then the oldest until the rest fits."""
    now = now or time.time()
    out = [f for f in files if not f.get("keep") and rules["days"] and now - f["saved"] > rules["days"] * 86400]
    names = {f["file"] for f in out}
    rest = [f for f in files if f["file"] not in names]
    total = sum(f["bytes"] for f in rest)
    if rules["maxMB"]:
        for f in sorted(rest, key=lambda f: f["saved"]):
            if total <= rules["maxMB"] * 1_000_000:
                break
            if not f.get("keep"):
                out.append(f)
                total -= f["bytes"]
    return out


def status() -> dict:
    with _lock:
        book = _read()
        files = _present(book)
        rules = book["rules"]
        jobs = [dict(j) for j in _jobs.values()]
    waiting = due(files, rules)
    return {"folder": str(_folder), "rules": rules, "files": files, "total": sum(f["bytes"] for f in files),
            "free": shutil.disk_usage(_folder if _folder.is_dir() else _folder.parent).free, "jobs": jobs,
            "due": {"count": len(waiting), "bytes": sum(f["bytes"] for f in waiting)}, "next": _next_check(rules)}


def _next_check(rules: dict) -> float | None:
    step = EVERY.get(rules["every"])
    return rules["last"] + step if rules["auto"] and step else None


def _remove(names: set[str]) -> int:
    with _lock:
        book, gone = _read(), set()
        for f in book["files"]:
            if f["file"] in names and (path := _path(f["file"])):
                try:
                    path.unlink()
                    gone.add(f["file"])
                except OSError:                              # open in another program: it goes next time
                    pass
        book["files"] = [f for f in book["files"] if f["file"] not in gone]
        _write(book)
        return len(gone)


def clear_by_rules() -> int:
    with _lock:
        book = _read()
        if not book["rules"]["auto"]:
            return 0
        book["rules"]["last"] = time.time()
        _write(book)
        names = {f["file"] for f in due(_present(book), book["rules"])}
        return _remove(names) if names else 0


def _parts() -> Path:
    """Downloads that are still coming, away from the finished files. Each has a name of its own."""
    path = folder() / ".coming"
    path.mkdir(exist_ok=True)
    return path


def _keep_watch() -> None:
    if (_folder / ".coming").is_dir():                       # left behind when the Studio was closed
        for old in (_folder / ".coming").glob("*.part"):
            try:
                if old.stat().st_mtime < time.time() - 86400:
                    old.unlink()
            except OSError:
                pass
    first = (_folder / "index.json").is_file()
    while True:
        try:
            after = _next_check(_read()["rules"]) if not first else None
            if first or after and time.time() >= after:
                clear_by_rules()
        except Exception as exc:  # noqa: BLE001 - one bad round must not end the clearing for good
            print(f"store: clearing failed, tried again later: {exc!r}", file=sys.stderr, flush=True)
        first = False
        time.sleep(300)


def watch() -> None:
    threading.Thread(target=_keep_watch, name="store-watch", daemon=True).start()


# ── what can be fetched ───────────────────────────────────────────────────
def _newest_key(bucket: str, prefix, back_hours: int) -> str:
    """The newest file of an open store on Amazon. prefix(t) gives the folder of an hour or a day."""
    now, seen = datetime.now(timezone.utc), set()
    for h in range(0, back_hours + 1):
        p = prefix(now - timedelta(hours=h))
        if p in seen:
            continue
        seen.add(p)
        with urllib.request.urlopen(urllib.request.Request(f"https://{bucket}.s3.amazonaws.com/?list-type=2&prefix={p}", headers=UA), timeout=20) as reply:
            keys = re.findall(r"<Key>([^<]*)</Key>", reply.read().decode())
        if keys:
            return f"https://{bucket}.s3.amazonaws.com/{sorted(keys)[-1]}"
    raise ValueError("The source has no new file.")


def _epic() -> str:
    path, error = live._get("earth.json", *live.JSON_SOURCES["earth"])
    if not path:
        raise ValueError(error)
    r = json.loads(path.read_bytes())[-1]
    return f"{live.EPIC}/archive/natural/{r['date'][:10].replace('-', '/')}/png/{r['image']}.png"


# id: name, what it is, about how many MB, whose, the address or how to find it
RAW = {
    "goes-heat": ("The Americas, heat picture", "One moment of GOES-19 as numbers, NetCDF", 24, "NOAA GOES-19", lambda: _newest_key("noaa-goes19", lambda t: f"ABI-L2-CMIPF/{t:%Y/%j/%H}/OR_ABI-L2-CMIPF-M6C13", 3)),
    "goes-all": ("The Americas, all 16 colours", "Everything GOES-19 sees in one moment, NetCDF", 356, "NOAA GOES-19", lambda: _newest_key("noaa-goes19", lambda t: f"ABI-L2-MCMIPF/{t:%Y/%j/%H}/", 3)),
    "goes-lightning": ("Lightning, 20 seconds", "Every flash with place and strength, NetCDF", 0.2, "NOAA GOES-19 GLM", lambda: _newest_key("noaa-goes19", lambda t: f"GLM-L2-LCFA/{t:%Y/%j/%H}/", 2)),
    "goes-sun": ("The Sun in extreme ultraviolet", "One picture of the SUVI telescope as measured, NetCDF", 2.5, "NOAA GOES-19 SUVI", lambda: _newest_key("noaa-goes19", lambda t: f"SUVI-L1b-Fe171/{t:%Y/%j/%H}/", 3)),
    "sea": ("Temperature of the sea, one day", "The whole world on a grid of a quarter degree, NetCDF", 1.6, "NOAA OISST", lambda: _newest_key("noaa-cdr-sea-surface-temp-optimum-interpolation-pds", lambda t: f"data/v2.1/avhrr/{t:%Y%m}/", 24 * 28)),
    "epic": ("The whole Earth, full quality", "The newest picture of DSCOVR without loss, PNG", 3, "NASA EPIC", _epic),
    "fires20": ("Fires of 24 hours, NOAA-20", "One line for each hot spot, CSV", 4.8, "NASA FIRMS", feeds.FIRMS + feeds.FIRE_FILES["noaa20"]),
    "fires21": ("Fires of 24 hours, NOAA-21", "One line for each hot spot, CSV", 4.8, "NASA FIRMS", feeds.FIRMS + feeds.FIRE_FILES["noaa21"]),
    "xray": ("X-rays of the Sun, one week", "One value a minute, JSON", 5, "NOAA GOES-18", live.NOAA + "/json/goes/primary/xrays-7-day.json"),
    "protons": ("Protons from the Sun, one week", "One value every 5 minutes, JSON", 2, "NOAA GOES-18", live.NOAA + "/json/goes/primary/integral-protons-7-day.json"),
    "wind": ("Solar wind, the newest values", "One value a minute, JSON", 1, "NOAA", live.NOAA + "/json/rtsw/rtsw_wind_1m.json"),
    "satcat": ("Everything ever launched", "The catalogue of 70,000 objects, CSV", 7, "CelesTrak", "https://celestrak.org/pub/satcat.csv"),
}


def raw_list() -> list[dict]:
    return [{"id": f"raw:{k}", "name": r[0], "about": r[1], "mb": r[2], "credit": r[3]} for k, r in RAW.items()]


def _resolve(what: str) -> tuple[str, str, str, str] | None:
    """kind:id becomes address, file name, title and credit. Only what is on our own lists can be fetched."""
    kind, _, rest = what.partition(":")
    now = f"{datetime.now(timezone.utc):%Y-%m-%d_%H%M}"
    if kind == "raw" and rest in RAW:
        name, _, _, credit, source = RAW[rest]
        url = source() if callable(source) else source
        base = unquote(urlparse(url).path.rsplit("/", 1)[1])
        return url, base if callable(source) else f"{Path(base).stem}_{now}{Path(base).suffix}", name, credit
    if kind == "map":
        mid, _, when = rest.partition("@")
        url = feeds.map_url(mid, when, "large")
        return (url, f"map_{mid}_{re.sub(r'[^0-9]', '', when)}.png", f"{feeds.MAPS[mid][5]}, {when[:10]}", feeds.MAPS[mid][7]) if url else None
    if kind == "film" and (f := next((f for f in feeds.FILMS if f[0] == rest), None)):
        return feeds.SDO_FILMS % rest, f"sun_{rest}_{now}.mp4", f"{f[1]}, the last two days", "NASA SDO"
    if kind == "sound" and (s := next((s for s in feeds.SOUNDS if s[0].split("/")[0] == rest), None)):
        return feeds.IOWA + s[0] + ".mp3", f"sound_{rest}.mp3", s[1], "University of Iowa, CC BY 4.0"
    if kind == "radio" and (m := re.fullmatch(r"(\d{1,6})@(\d{1,12})", rest)):
        r = next((r for r in feeds.radio(int(m[1]))["list"] if r["id"] == int(m[2])), None)
        if r and r["sound"]:
            return r["sound"], f"radio_{m[1]}_{m[2]}{Path(urlparse(r['sound']).path).suffix or '.ogg'}", f"Radio of satellite {m[1]}, {r['start'][:16].replace('T', ' ')}", f"SatNOGS, {r['station']}, CC BY-SA 4.0"
    if kind == "radar" and (r := next((r for r in sharp.index()["radar"] if r["id"] == rest), None)):
        return r["picture"], f"radar_{re.sub(r'[^A-Za-z0-9]+', '-', r['name'])}_{r['date']}.png", f"{r['name']}, radar", "Capella Space, CC BY 4.0"
    if kind == "sharp" and (s := next((s for s in sharp.index()["sharp"] if s["id"] == rest), None)):
        return s["url"], f"sharp_{s['id']}_{s['date']}.tif", f"{s['name']}, full file", "Vantor Open Data, CC BY-NC 4.0"
    if kind == "group" and rest in feeds.GROUP_IDS:
        return feeds.CELESTRAK % rest, f"orbits_{rest}_{now}.csv", f"Orbits: {next(g[1] for _, l in feeds.GROUPS for g in l if g[0] == rest)}", "CelesTrak"
    if kind == "orbit" and re.fullmatch(r"\d{1,9}", rest):
        return f"https://celestrak.org/NORAD/elements/gp.php?CATNR={rest}&FORMAT=csv", f"orbit_{rest}_{now}.csv", f"Orbit of satellite {rest}", "CelesTrak"
    if kind == "picture" and re.fullmatch(r"[\w-]{3,60}", rest):
        return "", rest + ".jpg", "Picture " + rest, "See the window it came from"
    return None


# ── fetching ──────────────────────────────────────────────────────────────
def get(what: str) -> dict:
    with _lock:
        if (_jobs.get(what) or {}).get("state") == "coming":
            return dict(_jobs[what])
        for old in [k for k, j in _jobs.items() if j["state"] != "coming"]:
            _jobs.pop(old)
        job = _jobs[what] = {"id": what, "state": "coming", "name": "", "done": 0, "of": 0, "error": None}
    threading.Thread(target=_fetch, args=(what, job), name="store-get", daemon=True).start()
    return dict(job)


def cancel(what: str) -> None:
    with _lock:
        job = _jobs.get(what)
        if job and job["state"] == "coming":
            job["state"] = "stopped"


def _fetch(what: str, job: dict) -> None:
    part = None
    try:
        found = _resolve(what)
        if not found:
            raise ValueError("This can't be fetched.")
        url, name, title, credit = found
        name = re.sub(r"[^\w.()+-]+", "_", name)[-120:].lstrip(".")
        job["name"] = title
        target, part = folder() / name, _parts() / f"{uuid.uuid4().hex}.part"
        if not url:                                          # a picture that a window shows already
            path, error = live.picture(what.partition(":")[2])
            if not path:
                raise ValueError(error)
            shutil.copyfile(path, part)
        else:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as reply, part.open("wb") as out:
                job["of"] = int(reply.headers.get("Content-Length") or 0)
                if shutil.disk_usage(folder()).free - job["of"] < SPARE:
                    raise ValueError("Not enough room on this disk.")
                kind = (reply.headers.get("Content-Type") or "").lower()
                while piece := reply.read(PIECE):
                    if job["state"] != "coming":
                        raise InterruptedError
                    if not job["done"] and (kind.startswith("text/html") or (name.endswith(".png") and piece[:4] != b"\x89PNG")):
                        raise ValueError("The source sent something unexpected.")
                    out.write(piece)
                    job["done"] += len(piece)
                    if job["done"] % (64 << 20) < PIECE and shutil.disk_usage(folder()).free < SPARE:
                        raise ValueError("Not enough room on this disk.")
            if job["of"] and job["done"] != job["of"]:
                raise ValueError("The download broke off. Try it again.")
        with _lock:
            if job["state"] != "coming":                     # stopped in the last moment
                raise InterruptedError
            part.replace(target)
            book = _read()
            keep = any(f.get("keep") for f in book["files"] if f["file"] == name)
            book["files"] = [f for f in book["files"] if f["file"] != name]
            book["files"].append({"file": name, "name": title, "what": what, "raw": what.split(":")[0] in ("raw", "sharp", "group", "orbit"), "credit": credit, "saved": time.time(), "keep": keep})
            _write(book)
            job.update(state="here", done=target.stat().st_size, file=name)
        if _read()["rules"]["auto"]:
            clear_by_rules()
    except InterruptedError:
        job["state"] = "stopped"
    except Exception as exc:  # noqa: BLE001 - the window says why
        job.update(state="failed", error=live._reason(exc))
    finally:
        if part:
            try:
                part.unlink(missing_ok=True)
            except OSError:
                pass


# ── what the window asks for ──────────────────────────────────────────────
def _clean_rules(body: dict, old: dict) -> dict:
    out = dict(old)
    if isinstance(body.get("auto"), bool):
        out["auto"] = body["auto"]
    for key, top in (("days", 3650), ("maxMB", 2_000_000)):
        if isinstance(body.get(key), (int, float)) and not isinstance(body[key], bool):
            out[key] = max(0, min(top, body[key]))
    if body.get("every") in EVERY:
        out["every"] = body["every"]
    return out


def act(body: dict) -> dict | None:
    do = body.get("do")
    if do == "get" and isinstance(body.get("what"), str):
        return {"job": get(body["what"][:200])}
    if do == "cancel" and isinstance(body.get("what"), str):
        cancel(body["what"])
        return status()
    if do == "delete" and isinstance(body.get("files"), list):
        return {"deleted": _remove({f for f in body["files"] if isinstance(f, str)}), **status()}
    if do == "keep" and isinstance(body.get("file"), str):
        with _lock:
            book = _read()
            for f in book["files"]:
                if f["file"] == body["file"]:
                    f["keep"] = bool(body.get("keep"))
            _write(book)
        return status()
    if do in ("rules", "try"):                               # "try" only says what these rules would delete
        with _lock:
            book = _read()
            rules = _clean_rules(body.get("rules") if isinstance(body.get("rules"), dict) else {}, book["rules"])
            waiting = due(_present(book), rules) if rules["auto"] else []
            if do == "rules":
                book["rules"] = rules
                _write(book)
        if do == "try":
            return {"due": {"count": len(waiting), "bytes": sum(f["bytes"] for f in waiting)}}
        return {"deleted": clear_by_rules(), **status()}
    return None


def file(name: str) -> Path | None:
    return _path(name) if any(f["file"] == name for f in _read()["files"]) else None
