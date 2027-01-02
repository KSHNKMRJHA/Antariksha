"""The photo shelves: ISRO's own photos, and the big pictures of Roman, Webb and Hubble.

data/isro/ holds the files of ISRO's website as they are. data/pictures/ holds good-sized copies of
pictures of Roman, Webb and Hubble; the originals (TIFF, 0.1 to 6.4 GB each) stay at NASA and ESA until somebody
asks for one. Then the untouched file is fetched into data/pictures/originals/, checked against its SHA-256,
and web/pictures-worker.js reads it in pieces.
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import threading
import urllib.error
import urllib.request
from functools import lru_cache
from pathlib import Path

UA = {"User-Agent": "Antariksha-Studio"}
MAX_PIECE = 128 << 20
SPARE = 2 << 30                      # leave this much room on the disk
_data: Path | None = None
_jobs: dict[str, dict] = {}
_guard = threading.Lock()


def configure(data_dir: Path) -> None:
    global _data
    _data = Path(data_dir)


@lru_cache(maxsize=1)
def _index() -> dict[str, dict]:
    path = _data / "pictures" / "index.json"
    return {p["id"]: p for p in json.loads(path.read_text("utf-8"))["pictures"]} if path.is_file() else {}


def _file(pid: str) -> Path:
    return _data / "pictures" / "originals" / f"{pid}.tif"


def _ready(pid: str) -> bool:
    file = _file(pid)
    return "bytes" in _index()[pid] and file.is_file() and file.stat().st_size == _index()[pid]["bytes"]


def shelves() -> dict:
    isro = _data / "isro" / "index.json"
    return {"isro": json.loads(isro.read_text("utf-8")) if isro.is_file() else {"albums": []},
            "deep": [{**p, **state(p["id"])} for p in _index().values()]}


def state(pid: str) -> dict:
    """state: away (at NASA or ESA), coming (being fetched), here, or failed; done: bytes so far. none: a clip, it has no original."""
    if "bytes" not in _index()[pid]:
        return {"state": "none", "done": 0}
    job = _jobs.get(pid)
    if job and job["state"] == "coming":
        return {"state": "coming", "done": job["done"]}
    if _ready(pid):
        return {"state": "here", "done": _index()[pid]["bytes"]}
    part = _file(pid).with_suffix(".part")
    out = {"state": "failed" if job and job.get("error") else "away", "done": part.stat().st_size if part.is_file() else 0}
    if job and job.get("error"):
        out["error"] = job["error"]
    return out


def act(pid: str, what: str) -> dict | None:
    if pid not in _index():
        return None
    if "bytes" not in _index()[pid]:
        return state(pid)
    if what == "get":
        with _guard:
            job = _jobs.get(pid)
            if not _ready(pid) and not (job and job["state"] == "coming"):
                job = _jobs[pid] = {"state": "coming", "done": 0, "stop": False, "error": ""}
                threading.Thread(target=_fetch, args=(pid, job), daemon=True, name=f"picture-{pid}").start()
    elif what == "stop" and pid in _jobs:
        _jobs[pid]["stop"] = True
    elif what == "remove" and _jobs.get(pid, {}).get("state") != "coming":
        for file in (_file(pid), _file(pid).with_suffix(".part")):
            file.unlink(missing_ok=True)
        _jobs.pop(pid, None)
    return state(pid)


def _fetch(pid: str, job: dict) -> None:
    facts, file = _index()[pid], _file(pid)
    maker = facts.get("from", "ESA")
    part = file.with_suffix(".part")
    try:
        file.parent.mkdir(parents=True, exist_ok=True)
        have = part.stat().st_size if part.is_file() else 0
        if have > facts["bytes"]:
            part.unlink()
            have = 0
        if shutil.disk_usage(file.parent).free < facts["bytes"] - have + facts["w"] * facts["h"] + SPARE:      # w * h: the smaller sizes that the worker keeps
            raise ValueError("There is not enough room on this disk.")
        digest = job["sum"] = hashlib.sha256()
        if have:
            with part.open("rb") as f:
                while block := f.read(1 << 22):
                    digest.update(block)
        job["done"] = have
        sources = [[[facts["original"], facts["bytes"]]], *([facts["copies"]] if facts.get("copies") else [])]
        for pieces in sources:
            try:
                _pour(pieces, part, job)
                break
            except (urllib.error.URLError, ConnectionError, TimeoutError):      # our own copy, where there is one
                if pieces is sources[-1]:
                    raise
        if job["stop"] and job["done"] < facts["bytes"]:
            job["state"] = "stopped"
            return
        if job["done"] < facts["bytes"]:
            raise OSError("The connection was cut. Try again, it goes on where it stopped.")
        if job["sum"].hexdigest() != facts["sha256"]:
            part.unlink(missing_ok=True)
            raise ValueError(f"{maker}'s file is not the one this version knows. An update of the Studio is needed.")
        os.replace(part, file)
        job["state"] = "done"
    except urllib.error.HTTPError as exc:
        job.update(state="failed", error=f"{maker}'s server answered with error {exc.code}.")
    except urllib.error.URLError:
        job.update(state="failed", error=f"{maker}'s server could not be reached. Check the internet connection.")
    except (OSError, ValueError) as exc:
        job.update(state="failed", error=str(exc))


def _pour(pieces: list, part: Path, job: dict) -> None:
    """Goes on with the download where it stands. pieces: address and size of each, one after the other they give the file."""
    start = 0
    for url, size in pieces:
        skip = job["done"] - start
        start += size
        if skip >= size:
            continue
        headers = {**UA, "Range": f"bytes={skip}-"} if skip else UA
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as reply:
            if skip and reply.status != 206:      # the server starts this piece again from its beginning
                if len(pieces) > 1:
                    raise OSError("The copy's server can't go on in the middle of a file.")
                job["sum"], job["done"] = hashlib.sha256(), 0
            with part.open("ab" if job["done"] else "wb") as f:
                while job["done"] < start and (block := reply.read(min(1 << 20, start - job["done"]))):
                    f.write(block)
                    job["sum"].update(block)
                    job["done"] += len(block)
                    if job["stop"]:
                        return
        if job["done"] < start:
            return


def piece(pid: str, start: int, length: int) -> bytes | None:
    """Bytes of an original that is on this computer."""
    if pid not in _index() or not _ready(pid) or start < 0 or not 0 < length <= MAX_PIECE or start + length > _index()[pid]["bytes"]:
        return None
    with _file(pid).open("rb") as f:
        f.seek(start)
        return f.read(length)
