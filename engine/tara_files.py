"""The two models of Tara and the programs that run them: fetched only when asked for, and checked.

Every file is pinned: a fixed https address and its SHA-256. A file with another sum is thrown away and never
opened. The one exception is the llama.cpp program: GitHub states its sum for the pinned release, that sum is asked
for over https and kept, and later copies must match it.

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
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import zipfile
from pathlib import Path
from urllib.parse import urlparse

HF = "https://huggingface.co"
GRANITE = f"{HF}/ibm-granite/granite-embedding-97m-multilingual-r2/resolve/main"
LLAMA = "b13723"                                # the build of llama.cpp that Tara was tested with
HOSTS = ("huggingface.co", ".hf.co", "github.com", "api.github.com", ".githubusercontent.com")
UA = {"User-Agent": "Antariksha-Studio"}
SPARE = 2 << 30                                 # leave this much room on the disk
PIECE = 1 << 20
PACKAGES = ("onnxruntime>=1.20", "tokenizers>=0.20")

FILES = {
    "find": [
        {"name": "granite-97m.onnx", "url": f"{GRANITE}/onnx/model_quint8_avx2.onnx", "bytes": 98247878,
         "sha256": "a6022dd8220ea6f6595562a1328ee216f4a94faa55362f2f4747c80f1e78772e"},
        {"name": "granite-97m-tokens.json", "url": f"{GRANITE}/tokenizer.json", "bytes": 25301672,
         "sha256": "4f2842d568e2724370aec203652a42ac783c7937f8347a1a2cc7506d71f1582f"},
    ],
    "ask": [
        {"name": "tara-base-q4.gguf", "url": f"{HF}/unsloth/Qwen3.5-4B-GGUF/resolve/main/Qwen3.5-4B-Q4_K_M.gguf", "bytes": 2740937888,
         "sha256": "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4"},
    ],
}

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


def _whole(what: str) -> bool:
    return all(path(f["name"]).is_file() and path(f["name"]).stat().st_size == f["bytes"] for f in FILES[what])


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
    return {what: {"ready": ready(what), "bytes": sum(f["bytes"] for f in FILES[what]), "job": _jobs.get(what)} for what in FILES}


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
    """The program for this PC in the pinned release, with the sum that GitHub states for it."""
    kept = _home / "llama" / f"{LLAMA}.json"
    try:
        return json.loads(kept.read_text("utf-8"))
    except (OSError, ValueError):
        pass
    arm = platform.machine().lower() in ("arm64", "aarch64")
    want = {"win32": f"bin-win-{'cpu-arm64' if arm else 'vulkan-x64'}.zip"}.get(sys.platform)
    if not want:
        raise OSError("Tara's program is fetched by itself on Windows only. Install llama.cpp and set ANTARIKSHA_LLAMA_SERVER to its llama-server.")
    with _open(f"https://api.github.com/repos/ggml-org/llama.cpp/releases/tags/{LLAMA}") as answer:
        release = json.load(answer)
    hit = next((a for a in release.get("assets", []) if a["name"] == f"llama-{LLAMA}-{want}"), None)
    if not hit or not re.fullmatch(r"sha256:[0-9a-f]{64}", hit.get("digest") or ""):
        raise OSError("The program that runs the model was not found on GitHub.")
    asset = {"url": hit["browser_download_url"], "bytes": hit["size"], "sha256": hit["digest"][7:]}
    kept.parent.mkdir(parents=True, exist_ok=True)
    kept.write_text(json.dumps(asset), "utf-8")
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
            if path(f["name"]).is_file() and path(f["name"]).stat().st_size == f["bytes"]:
                job["done"] += f["bytes"]
            else:
                _fetch(job, f["url"], path(f["name"]), f["bytes"], f["sha256"])
        if what == "find" and not packages():
            _packages(job)
        if what == "ask" and server() is None:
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
        if what == "ask":
            stop()
        for f in FILES[what]:                   # only files that Tara fetched, by name
            for name in (f["name"], f["name"] + ".part"):
                path(name).unlink(missing_ok=True)
        _jobs.pop(what, None)
        return {"ok": True}
    return None
