"""The photo shelves: ISRO's own photos, and the big pictures of Webb and Hubble.

data/isro/ holds the files of ISRO's website as they are. data/pictures/ holds the publication copies of
twelve Webb and Hubble pictures; the originals (TIFF, 0.1 to 1.7 GB each) stay at ESA until somebody asks
for one. Then the untouched file is fetched into data/pictures/originals/, checked against its SHA-256,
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
    return file.is_file() and file.stat().st_size == _index()[pid]["bytes"]


def shelves() -> dict:
    isro = _data / "isro" / "index.json"
    return {"isro": json.loads(isro.read_text("utf-8")) if isro.is_file() else {"albums": []},
            "deep": [{**p, **state(p["id"])} for p in _index().values()]}


def state(pid: str) -> dict:
    """state: away (at ESA), coming (being fetched), here, or failed; done: bytes so far."""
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
    part = file.with_suffix(".part")
    try:
        file.parent.mkdir(parents=True, exist_ok=True)
        have = part.stat().st_size if part.is_file() else 0
        if have > facts["bytes"]:
            part.unlink()
            have = 0
        if shutil.disk_usage(file.parent).free < facts["bytes"] - have + SPARE:
            raise ValueError("There is not enough room on this disk.")
        digest = hashlib.sha256()
        if have:
            with part.open("rb") as f:
                while block := f.read(1 << 22):
                    digest.update(block)
        job["done"] = have
        if have < facts["bytes"]:
            headers = {**UA, "Range": f"bytes={have}-"} if have else UA
            with urllib.request.urlopen(urllib.request.Request(facts["original"], headers=headers), timeout=60) as reply:
                if have and reply.status != 206:      # the server starts again from the beginning
                    have, digest = 0, hashlib.sha256()
                    job["done"] = 0
                with part.open("ab" if have else "wb") as f:
                    while block := reply.read(1 << 20):
                        f.write(block)
                        digest.update(block)
                        job["done"] += len(block)
                        if job["stop"]:
                            job["state"] = "stopped"
                            return
        if job["done"] < facts["bytes"]:
            raise OSError("The connection was cut. Try again, it goes on where it stopped.")
        if digest.hexdigest() != facts["sha256"]:
            part.unlink(missing_ok=True)
            raise ValueError("ESA's file is not the one this version knows. An update of the Studio is needed.")
        os.replace(part, file)
        job["state"] = "done"
    except urllib.error.HTTPError as exc:
        job.update(state="failed", error=f"ESA's server answered with error {exc.code}.")
    except urllib.error.URLError:
        job.update(state="failed", error="ESA's server could not be reached. Check the internet connection.")
    except (OSError, ValueError) as exc:
        job.update(state="failed", error=str(exc))


def piece(pid: str, start: int, length: int) -> bytes | None:
    """Bytes of an original that is on this computer."""
    if pid not in _index() or not _ready(pid) or start < 0 or not 0 < length <= MAX_PIECE or start + length > _index()[pid]["bytes"]:
        return None
    with _file(pid).open("rb") as f:
        f.seek(start)
        return f.read(length)
