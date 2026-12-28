"""The models of Tara and the programs that run them: fetched only when asked for, and checked.

Every file is pinned in data/tara/downloads.json: a fixed https address and its SHA-256. A file with another sum is
thrown away and never opened.

Search by meaning also needs onnxruntime and tokenizers. pip brings them from PyPI over https, wheels only, into
Tara's own folder; pip checks them against the sums that PyPI states, they are not pinned here.

Models are GGUF and ONNX files, which hold numbers and no program code.
"""
from __future__ import annotations

import hashlib
import importlib
import importlib.util
import json
import os
import platform
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import zipfile
from pathlib import Path
from urllib.parse import urlparse

LIST = json.loads((Path(__file__).resolve().parents[1] / "data" / "tara" / "downloads.json").read_text("utf-8"))   # also read by AntarikshaHelper
FILES = {what: part["files"] for what, part in LIST["parts"].items()}
PACKAGES = tuple(LIST["packages"])
LLAMA = LIST["llama"]["build"]                  # the build of llama.cpp that Tara was tested with
HOSTS = ("huggingface.co", ".hf.co", "github.com", ".githubusercontent.com")
UA = {"User-Agent": "Antariksha-Studio"}
SPARE = 2 << 30                                 # leave this much room on the disk
PIECE = 1 << 20

_home: Path | None = None
_lock = threading.RLock()
_jobs: dict[str, dict] = {}


def configure(home: Path) -> None:
    global _home
    _home = Path(home)


def folder() -> Path:
    return _home / "models"


def path(name: str) -> Path:
    return folder() / name


def trained() -> list[str]:
    """What our own training made (tools/tara_train): the whole model, or only the part that was learned, laid over the free model."""
    if (whole := path("tara-4b-q4_k_m.gguf")).is_file():
        return ["--model", str(whole)]
    if (part := path("tara-learned.gguf")).is_file():
        return ["--model", str(path("tara-base-q4.gguf")), "--lora", str(part)]
    return []


def _here(f: dict) -> bool:
    return path(f["name"]).is_file() and path(f["name"]).stat().st_size == f["bytes"]


def _whole(what: str) -> bool:
    return all(_here(f) for f in FILES[what] if not f.get("extra"))


def _more(what: str) -> int:
    """Bytes of the files that are not needed but make her better, such as her training, when they are not here yet."""
    return sum(f["bytes"] for f in FILES[what] if f.get("extra") and not _here(f))


def packages() -> bool:
    """Are the two packages for search there, in the program's Python or in Tara's own folder?"""
    own = str(_home / "python")
    if own not in sys.path and Path(own).is_dir():
        sys.path.append(own)
    importlib.invalidate_caches()
    return all(importlib.util.find_spec(p.split(">")[0]) for p in PACKAGES)


def server() -> Path | None:
    """llama-server: the one named in ANTARIKSHA_LLAMA_SERVER, or the one that Tara fetched."""
    named = os.getenv("ANTARIKSHA_LLAMA_SERVER")
    if named:
        return Path(named) if Path(named).is_file() else None
    name = "llama-server.exe" if os.name == "nt" else "llama-server"
    return next(iter(sorted((_home / "llama" / LLAMA).rglob(name))), None)


def ready(what: str) -> bool:
    return _whole(what) and (packages() if what == "find" else server() is not None)


def status() -> dict:
    return {what: {"ready": ready(what), "bytes": sum(f["bytes"] for f in FILES[what]), "more": _more(what), "job": _jobs.get(what)} for what in FILES}


# ── fetching ──────────────────────────────────────────────────────────────
class _Stopped(Exception):
    pass


def _allowed(url: str) -> bool:
    u = urlparse(url)
    return u.scheme == "https" and any(u.hostname == h or (h[0] == "." and (u.hostname or "").endswith(h)) for h in HOSTS)


class _SameHosts(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not _allowed(newurl):
            raise OSError(f"The download was sent on to an unknown address ({urlparse(newurl).hostname}).")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _open(url: str, headers: dict | None = None):
    if not _allowed(url):
        raise OSError("This address is not on Tara's list.")
    return urllib.request.build_opener(_SameHosts).open(urllib.request.Request(url, headers=UA | (headers or {})), timeout=60)


def _sum(file: Path) -> str:
    h = hashlib.sha256()
    with file.open("rb") as fh:
        while piece := fh.read(8 * PIECE):
            h.update(piece)
    return h.hexdigest()


def _fetch(job: dict, url: str, target: Path, size: int, sha256: str) -> None:
    """Goes on where a broken download stopped. The file gets its name only after its sum is right."""
    target.parent.mkdir(parents=True, exist_ok=True)
    part = target.with_name(target.name + ".part")
    have = part.stat().st_size if part.exists() else 0
    if have > size:
        part.unlink()
        have = 0
    if shutil.disk_usage(target.parent).free < size - have + SPARE:
        raise OSError(f"Not enough room on the disk: {(size - have + SPARE) / 1e9:.1f} GB are needed.")
    base = job["done"]
    if have < size:
        with _open(url, {"Range": f"bytes={have}-"} if have else None) as answer:
            if have and answer.status != 206:
                have = 0
            with part.open("ab" if have else "wb") as out:
                job["done"] = base + have
                while piece := answer.read(PIECE):
                    if job["state"] != "coming":
                        raise _Stopped
                    if have + len(piece) > size:
                        raise OSError(f"{target.name} is larger than it should be.")
                    out.write(piece)
                    have += len(piece)
                    job["done"] = base + have
    if have != size:
        raise OSError("The connection broke. Press again, it goes on where it stopped.")
    job["note"] = "Checking"
    if _sum(part) != sha256:
        part.unlink()
        raise OSError(f"{target.name} is not the file that was expected, so it was thrown away.")
    job["note"] = ""
    part.replace(target)


def _llama_asset() -> dict:
    """The program for this PC, from the pinned release."""
    arm = platform.machine().lower() in ("arm64", "aarch64")
    asset = LIST["llama"]["files"].get("win-arm64" if arm else "win-x64") if sys.platform == "win32" else None
    if not asset:
        raise OSError("Tara's program is fetched by itself on Windows PCs with an Intel or AMD processor only. Install llama.cpp and set ANTARIKSHA_LLAMA_SERVER to its llama-server.")
    return asset


def _unpack(archive: Path, target: Path) -> None:
    half = target.with_name(target.name + ".part")
    shutil.rmtree(half, ignore_errors=True)
    with zipfile.ZipFile(archive) as z:
        root = half.resolve()
        for name in z.namelist():
            if not (half / name).resolve().is_relative_to(root):
                raise OSError("The archive holds a file outside its folder.")
        z.extractall(half)
    shutil.rmtree(target, ignore_errors=True)
    half.replace(target)
    archive.unlink()


def _packages(job: dict) -> None:
    job["note"] = "Installing two Python packages"
    done = subprocess.run([sys.executable, "-m", "pip", "install", "--only-binary=:all:", "--disable-pip-version-check", "--no-input",
                           "--target", str(_home / "python"), *PACKAGES], capture_output=True, text=True, errors="replace", timeout=1200)
    if done.returncode or not packages():
        raise OSError("The packages for search could not be installed: " + (done.stderr.strip().splitlines() or ["no reason given"])[-1][:200])


def _work(what: str, job: dict) -> None:
    try:
        for f in FILES[what]:
            if _here(f):
                job["done"] += f["bytes"]
            else:
                _fetch(job, f["url"], path(f["name"]), f["bytes"], f["sha256"])
        if what == "find" and not packages():
            _packages(job)
        if what in ("ask", "hear") and server() is None:
            asset = _llama_asset()
            job["of"] += asset["bytes"]
            archive = _home / "llama" / "llama.zip"
            _fetch(job, asset["url"], archive, asset["bytes"], asset["sha256"])
            _unpack(archive, _home / "llama" / LLAMA)
        job.update(state="here", note="")
    except _Stopped:
        job.update(state="stopped", note="")
    except Exception as exc:                    # shown to the person, never a dead thread
        job.update(state="failed", note="", error=str(exc) or type(exc).__name__)


def act(body: dict, stop=lambda: None) -> dict | None:
    what, do = body.get("what"), body.get("do")
    if what not in FILES:
        return None
    if do == "get":
        with _lock:
            job = _jobs.get(what)
            if not job or job["state"] != "coming":
                job = _jobs[what] = {"state": "coming", "done": 0, "of": sum(f["bytes"] for f in FILES[what]), "note": "", "since": time.time()}
                threading.Thread(target=_work, args=(what, job), name=f"tara-{what}", daemon=True).start()
        return {"job": job}
    if do == "cancel":
        if (job := _jobs.get(what)) and job["state"] == "coming":
            job["state"] = "stopping"
        return {"job": job}
    if do == "remove":
        if (job := _jobs.get(what)) and job["state"] in ("coming", "stopping"):
            return {"error": "Stop the download first."}
        if what in ("ask", "hear"):
            stop()
        for f in FILES[what]:                   # only files that Tara fetched, by name
            for name in (f["name"], f["name"] + ".part"):
                path(name).unlink(missing_ok=True)
        _jobs.pop(what, None)
        return {"ok": True}
    return None
