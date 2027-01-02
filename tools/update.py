"""Update engine: check for and pull new releases and new data into Antariksha Studio, safely.

Every source in tools/update_sources.json goes through the same steps:
  check     ask upstream what exists now (or, for TLEs, how old the local copy is); no downloads
  plan      the file-by-file diff: add, replace, remove (a removed file is moved to backup, never deleted)
  apply     download into user/updates/staging/<run>/, verify (size, header, source rules),
            move the old files to user/updates/backup/<run>/, swap the new ones in, update MANIFEST.json,
            re-verify the live files and roll back on any mismatch
  rollback  put a run's backed-up files back and restore the manifest entries

  python tools/update.py check [source ...]           what is new, and how big
  python tools/update.py plan  [source ...]           file-by-file diff, no downloads
  python tools/update.py apply [source ...] [--yes]   apply (auto sources need no --yes)
  python tools/update.py apply --auto                 only the 'auto' sources (satellites, apod); safe to schedule
  python tools/update.py apply studio --yes           update the Studio itself and restore missing files
  python tools/update.py history                      past runs
  python tools/update.py rollback <run>               undo a run
  python tools/update.py clean [--keep 3]             remove old staging/backup folders, keep the newest runs
  Add --json for machine-readable output (the Studio panel uses it).

Everything stays inside the Studio folder. MANIFEST.json is shared with tools/file_check.py: per-file
'bytes' + 'sha256' keep their meaning; this engine adds a top-level "sources" block and per-file
"source" / "url" / "updated" fields, which file_check ignores.
Exit code: 0 ok / up to date, 1 updates available or partly failed, 2 error.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib
import json
import os
import shutil
import socket
import stat
import sys
import time
import urllib.request
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

STUDIO = Path(__file__).resolve().parents[1]
TOOLS = STUDIO / "tools"
REGISTRY = TOOLS / "update_sources.json"
MANIFEST = STUDIO / "MANIFEST.json"
UPD = STUDIO / "user" / "updates"
STAGING = UPD / "staging"
BACKUP = UPD / "backup"
HISTORY = UPD / "history.json"
STATE = UPD / "state.json"
PROGRESS = UPD / "progress.json"
LOCK = UPD / "lock"
JOURNAL = UPD / "swap.json"          # exists only while files are being swapped; names what to undo after a cut
PENDING = UPD / "release" / "pending.json"       # the same for an update of the Studio itself (updaters/studio_release.py)
UA = {"User-Agent": "AntarikshaStudio-update/1.0"}
FREE_MARGIN = 2 * 1024**3          # keep at least 2 GB free after a download
ASK_ABOVE = 500 * 1024**2          # downloads bigger than this always need --yes

sys.path.insert(0, str(TOOLS))

# Try IPv4 addresses first. On this network IPv6 routes to some upstreams (the OpenSpace sync server)
# time out after ~20 s before urllib falls back, which made a full check take minutes.
_getaddrinfo = socket.getaddrinfo


def _ipv4_first(*args, **kwargs):
    return sorted(_getaddrinfo(*args, **kwargs), key=lambda ai: ai[0] != socket.AF_INET)


socket.getaddrinfo = _ipv4_first


# ── small helpers ────────────────────────────────────────────────────────
def now_iso() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def read_json(path: Path, fallback):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return fallback


def write_json(path: Path, data, indent=1, tries: int = 10) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(data, indent=indent, ensure_ascii=False), encoding="utf-8")
    patiently(lambda: os.replace(tmp, path), tries)


def patiently(change, tries: int = 10) -> None:
    """Windows refuses to replace or delete a file while someone reads it, and the Studio's server reads
    user/updates/ whenever the panel asks. Such a read takes milliseconds, so try again for about 2 s."""
    for n in range(tries):
        try:
            return change()
        except PermissionError:
            if n == tries - 1:
                raise
            time.sleep(min(0.01 * 2 ** n, 0.4))


def _over(new: Path, live: Path) -> None:
    """new takes the place of live. Windows refuses that for a write-protected file, so the protection goes first."""
    if live.exists() and not live.stat().st_mode & stat.S_IWRITE:
        live.chmod(live.stat().st_mode | stat.S_IWRITE)
    try:
        os.replace(new, live)
    except PermissionError:
        if live.suffix.lower() != ".exe" or not live.exists():
            raise
        aside = live.with_name(live.name + ".old")       # a program that is running can be renamed, not replaced: Antariksha.exe
        aside.unlink(missing_ok=True)
        os.rename(live, aside)
        os.replace(new, live)


def _keep(live: Path, spare: Path) -> None:
    """A second name for the live file in the backup folder, without taking it away. Not every disk has hard
    links (exFAT, network): there it is copied."""
    spare.parent.mkdir(parents=True, exist_ok=True)
    spare.unlink(missing_ok=True)
    try:
        os.link(live, spare)
    except OSError:
        part = spare.with_name(spare.name + ".part")     # a copy that was cut off must not look like a backup
        shutil.copy2(live, part)
        os.replace(part, spare)


def _write_journal(data: dict) -> None:
    """On the disk, not only on its way there, before the first file is touched."""
    JOURNAL.parent.mkdir(parents=True, exist_ok=True)
    tmp = JOURNAL.with_name(JOURNAL.name + ".tmp")
    with tmp.open("w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False)
        fh.flush()
        os.fsync(fh.fileno())
    patiently(lambda: os.replace(tmp, JOURNAL))


def sha256(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 22), b""):
            h.update(chunk)
    return h.hexdigest()


def human(n: int | None) -> str:
    if n is None:
        return "?"
    for unit in ("B", "KB", "MB", "GB"):
        if abs(n) < 1024 or unit == "GB":
            return f"{n:.0f} {unit}" if unit == "B" else f"{n:.1f} {unit}"
        n /= 1024
    return str(n)


def rel(p: Path) -> str:
    return p.resolve().relative_to(STUDIO).as_posix()


def inside_studio(p: Path) -> bool:
    try:
        p.resolve().relative_to(STUDIO)
        return True
    except ValueError:
        return False


def http_get(url: str, timeout: int = 60) -> bytes:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


received = None      # apply_source() sets this while it fetches a file: called with the bytes so far and in all


def download(url: str, dst: Path, expect: int | None = None, max_bytes: int = 0) -> int:
    """Stream url into dst (a staging path). Retries; raises OSError on failure."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    last: Exception | None = None
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=120) as r:
                size = int(r.headers.get("Content-Length") or 0)
                if max_bytes and size > max_bytes:
                    raise OSError(f"{human(size)} is over the {human(max_bytes)} limit")
                tmp = dst.with_name(dst.name + ".part")
                have = 0
                with tmp.open("wb") as fh:
                    while chunk := r.read(1 << 18):
                        fh.write(chunk)
                        have += len(chunk)
                        if received:
                            received(have, expect or size)
                got = tmp.stat().st_size
                if size and got != size:
                    raise OSError(f"short read {got}/{size}")
                if expect and got != expect:
                    raise OSError(f"size {got}, expected {expect}")
                os.replace(tmp, dst)
                return got
        except OSError as exc:
            last = exc
            if "limit" in str(exc):
                raise
            time.sleep(2 + attempt * 3)
    raise OSError(f"download failed: {last}")


def magic_ok(path: Path) -> bool | None:
    try:
        from file_check import _magic_ok          # same header rules the file check engine uses
    except Exception:                               # file_check missing or broken: skip this one rule
        return None
    with path.open("rb") as f:
        head = f.read(64)
    return _magic_ok(path.suffix, head)


# ── registry, manifest, state ────────────────────────────────────────────
def load_registry() -> dict[str, dict]:
    reg = read_json(REGISTRY, {})
    return {k: dict(v, id=k) for k, v in reg.items() if not k.startswith("_")}


def adapter(src: dict):
    return importlib.import_module(f"updaters.{src['adapter']}")


class Manifests:
    """MANIFEST.json (shared with file_check) plus a source's own manifest (e.g. missions/MANIFEST.json)."""

    def __init__(self) -> None:
        self.main = read_json(MANIFEST, None)
        self.extra: dict[str, dict] = {}

    def extra_for(self, src: dict) -> tuple[str, dict] | None:
        m = src.get("manifest")
        if not m:
            return None
        if m not in self.extra:
            self.extra[m] = read_json(STUDIO / m, {})
        return m, self.extra[m]

    def source_state(self, sid: str) -> dict:
        if self.main is None:
            return {}
        return self.main.setdefault("sources", {}).setdefault(sid, {})

    def get(self, path: str, src: dict) -> dict:
        """Both manifest entries for a Studio-relative path: {'main': entry|None, '<extra>': entry|None}."""
        out = {"main": (self.main or {}).get("files", {}).get(path)}
        ex = self.extra_for(src)
        if ex:
            name, data = ex
            base = str(Path(name).parent.as_posix())
            out[name] = data.get(path[len(base) + 1:]) if path.startswith(base + "/") else None
        return out

    def set(self, path: str, src: dict, entries: dict) -> None:
        for name, entry in entries.items():
            if name == "main":
                if self.main is None:
                    continue
                files = self.main.setdefault("files", {})
                if entry is None:
                    files.pop(path, None)
                else:
                    files[path] = entry
            else:
                data = self.extra.setdefault(name, read_json(STUDIO / name, {}))
                key = path[len(str(Path(name).parent.as_posix())) + 1:]
                if entry is None:
                    data.pop(key, None)
                else:
                    data[key] = entry

    def save(self) -> None:
        if self.main is not None:
            files = self.main.get("files", {})
            self.main["fileCount"] = len(files)
            self.main["totalBytes"] = sum(int(v.get("bytes") or 0) for v in files.values())
            # keep "files" last so the file still reads top-down like make_portable.py wrote it
            files = self.main.pop("files", {})
            self.main["files"] = files
            write_json(MANIFEST, self.main)
        for name, data in self.extra.items():
            write_json(STUDIO / name, data)


def new_entries(path: str, src: dict, old: dict, live: Path, item: dict) -> dict:
    """Manifest entries for a freshly swapped-in file."""
    size, digest = live.stat().st_size, sha256(live)
    out = {}
    for name, prev in old.items():
        if name == "main":
            if prev is None and not src.get("manifest_add", True):
                out[name] = None
                continue
            out[name] = {"bytes": size, "sha256": digest, "source": src["id"],
                         "url": item.get("url"), "updated": now_iso()}
        else:
            entry = dict(item.get("extra_entry") or {})
            entry.update({"bytes": size, "sha256": digest})
            if item.get("url"):
                entry["url"] = item["url"]
            out[name] = entry
    return out


def _running(pid) -> bool:
    """Is the update that wrote the lock still alive? Closing the Studio can cut one off."""
    if not isinstance(pid, int) or pid <= 0:
        return True                                  # not readable (yet): let the lock's age decide
    if os.name == "nt":                              # os.kill(pid, 0) would end the process there
        import ctypes
        k = ctypes.WinDLL("kernel32", use_last_error=True)
        k.OpenProcess.restype = ctypes.c_void_p
        h = k.OpenProcess(0x1000, False, pid)        # PROCESS_QUERY_LIMITED_INFORMATION
        if not h:
            return ctypes.get_last_error() == 5      # access denied: it exists
        code = ctypes.c_ulong()
        ok = k.GetExitCodeProcess(ctypes.c_void_p(h), ctypes.byref(code))
        k.CloseHandle(ctypes.c_void_p(h))
        return not ok or code.value == 259           # STILL_ACTIVE
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except OSError:
        pass
    return True


@contextmanager
def run_lock():
    UPD.mkdir(parents=True, exist_ok=True)
    try:
        fd = os.open(LOCK, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    except FileExistsError:
        age = time.time() - LOCK.stat().st_mtime
        if age < 6 * 3600 and _running(read_json(LOCK, 0)):
            raise SystemExit("An update is already running. Please wait until it is done.")
        patiently(lambda: LOCK.unlink(missing_ok=True))
        fd = os.open(LOCK, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    os.write(fd, str(os.getpid()).encode())
    os.close(fd)
    try:
        yield
    finally:
        patiently(lambda: LOCK.unlink(missing_ok=True))


job_step: dict = {}  # which of several sources is being updated; the panel shows it with every progress note


def progress(text: str, frac: float | None = None, **extra) -> None:
    """Only what the panel shows meanwhile: never a reason to stop a check or an update.
    Without a fraction the panel shows that work is going on, but no percentage. Bytes go in done and total."""
    try:
        write_json(PROGRESS, {"text": text, "fraction": frac, "time": now_iso(), **job_step, **extra}, tries=4)
    except OSError:
        pass


def clear_progress() -> None:
    try:
        patiently(lambda: PROGRESS.unlink(missing_ok=True))
    except OSError:                                  # the panel shows it only while a job runs
        pass


# ── check / plan ─────────────────────────────────────────────────────────
class Ctx:
    """What adapters get: paths, manifests, helpers."""
    studio = STUDIO
    download = staticmethod(download)
    http_get = staticmethod(http_get)
    sha256 = staticmethod(sha256)

    def __init__(self, manifests: Manifests, log=print):
        self.manifests = manifests
        self.log = log


def check_sources(ids: list[str], quiet=False) -> dict[str, dict]:
    reg = load_registry()
    unknown = [i for i in ids if i not in reg]
    if unknown:
        raise SystemExit(f"unknown source(s): {', '.join(unknown)}. Known: {', '.join(reg)}")
    m = Manifests()
    ctx = Ctx(m, log=(lambda *a: None) if quiet else print)
    state = read_json(STATE, {})
    results = {}
    ids = ids or list(reg)
    for n, sid in enumerate(ids):
        src = reg[sid]
        progress(f"Checking {src['label']}", n / len(ids) if len(ids) > 1 else None)
        try:
            res = adapter(src).check(src, ctx)
        except Exception as exc:                    # one broken upstream must not stop the others
            res = {"status": "error", "summary": f"{type(exc).__name__}: {exc}", "items": []}
        res.setdefault("items", [])
        # an adapter that fetches packed files knows better than the sum of their sizes
        res.setdefault("download", sum(int(i.get("bytes") or 0) for i in res["items"] if i.get("action") != "remove"))
        res["checked"] = now_iso()
        res["label"] = src["label"]
        res["mode"] = src.get("mode", "preview")
        results[sid] = res
        state.setdefault("sources", {})[sid] = {k: v for k, v in res.items() if k != "items"} | {
            "count": len(res["items"]), "lastApplied": m.source_state(sid).get("applied")}
    state["checked"] = now_iso()
    write_json(STATE, state)
    clear_progress()
    return results


# ── apply ────────────────────────────────────────────────────────────────
def verify_staged(item: dict, staged: Path, src: dict, mod) -> str | None:
    if not staged.is_file():
        return "not downloaded"
    if staged.stat().st_size == 0:
        return "empty file"
    if item.get("bytes") and staged.stat().st_size != item["bytes"]:
        return f"size {staged.stat().st_size}, upstream says {item['bytes']}"
    if item.get("sha256") and sha256(staged) != item["sha256"]:
        return "SHA-256 does not match upstream"
    if magic_ok(staged) is False:
        return "file header does not match its type"
    if hasattr(mod, "verify"):
        return mod.verify(item, staged, src)
    return None


def _download_note(path: str, n: int, files: int, before: int | None, need: int, run_id: str):
    """Reports a download about twice a second. The download is the first nine tenths of the bar; before is None when
    upstream does not say how big all files are, and then every file counts the same."""
    last = 0.0

    def note(have: int, size: int) -> None:
        nonlocal last
        now = time.monotonic()
        if have and have != size and now - last < 0.5:
            return
        last = now
        share = min(1.0, have / size) if size else 0.0
        if before is None:
            frac, amount = (n - 1 + share) / files, {"done": have, "total": size}
        else:
            frac, amount = min(1.0, (before + have) / need), {"done": before + have, "total": need}
        progress(f"Downloading {path}", 0.9 * frac, run=run_id, file=n, files=files, **amount)

    return note


def apply_source(src: dict, items: list[dict], run_id: str, log=print) -> dict:
    """Generic stage -> verify -> swap for file items. Returns the history record."""
    global received
    mod = adapter(src)
    m = Manifests()
    ctx = Ctx(m, log)
    stage_root, backup_root = STAGING / run_id, BACKUP / run_id
    record = {"run": run_id, "source": src["id"], "label": src["label"], "started": now_iso(),
              "status": "running", "files": [], "errors": [],
              "before": json.loads(json.dumps(m.source_state(src["id"])))}
    fetch_items = [i for i in items if i["action"] in ("add", "replace")]
    need = sum(int(i.get("bytes") or 0) for i in fetch_items)
    free = shutil.disk_usage(STUDIO).free
    if need and free - need < FREE_MARGIN:
        record.update(status="failed", errors=[f"not enough disk space: need {human(need)}, {human(free)} free"])
        return record

    # 1. download into staging
    staged: dict[str, Path] = {}
    known = bool(fetch_items) and all(i.get("bytes") for i in fetch_items)   # then the whole download can be measured
    before = 0
    for n, item in enumerate(fetch_items, 1):
        dst = stage_root / item["path"]
        note = _download_note(item["path"], n, len(fetch_items), before if known else None, need, run_id)
        note(0, item.get("bytes") or 0)
        try:
            received = note
            if hasattr(mod, "fetch"):
                mod.fetch(item, dst, src, ctx)
            else:
                download(item["url"], dst, item.get("bytes"), int(src.get("max_file_mb") or 0) * 1024**2)
            staged[item["path"]] = dst
        except Exception as exc:
            record["errors"].append(f"{item['path']}: {exc}")
            log(f"  ! {item['path']}: {exc}")
        finally:
            received = None
        before += int(item.get("bytes") or 0)

    # 2. verify; a set-level adapter can reject the whole batch (e.g. half a kernel set)
    if fetch_items:
        progress("Checking the downloaded files", 0.92, run=run_id)
    good = []
    for item in fetch_items:
        dst = staged.get(item["path"])
        if dst is None:
            continue
        err = verify_staged(item, dst, src, mod)
        if err:
            record["errors"].append(f"{item['path']}: {err}")
            log(f"  ! {item['path']}: {err}")
        else:
            good.append(item)
    if hasattr(mod, "accept"):
        good, removes = mod.accept(good, [i for i in items if i["action"] == "remove"], record["errors"], src)
    else:
        removes = [i for i in items if i["action"] == "remove"] if not record["errors"] else []

    progress("Putting files in place", 0.96, run=run_id)

    # 3. swap. The live name always holds a whole file: the old one gets a second name in the backup folder, then
    #    one os.replace puts the new one in its place. The journal lists every file before the first one is touched.
    done = [{"path": i["path"], "action": i["action"], "backup": (STUDIO / i["path"]).exists(), "old": m.get(i["path"], src)}
            for i in good + removes]
    items_by = {i["path"]: i for i in good + removes}
    try:
        for entry in done:
            if not inside_studio(STUDIO / entry["path"]):
                raise OSError(f"{entry['path']} is outside the Studio folder")
        if done:
            _write_journal({"run": run_id, "source": src["id"], "files": done, "before": record["before"]})
        for entry in done:
            path = entry["path"]
            live, spare = STUDIO / path, backup_root / path
            if entry["action"] == "remove":
                if entry["backup"]:
                    spare.parent.mkdir(parents=True, exist_ok=True)
                    patiently(lambda: os.replace(live, spare))
                entry["new"] = {k: None for k in entry["old"]}
            else:
                if entry["backup"]:
                    _keep(live, spare)
                live.parent.mkdir(parents=True, exist_ok=True)
                patiently(lambda: _over(staged[path], live))
                entry["new"] = new_entries(path, src, entry["old"], live, items_by[path])
                entry["sha256"] = (entry["new"].get("main") or {}).get("sha256") or sha256(live)
            m.set(path, src, entry["new"])
        # 4. re-verify what is live now
        for entry in done:
            if entry["action"] == "remove":
                continue
            live = STUDIO / entry["path"]
            if not live.is_file() or sha256(live) != entry["sha256"]:
                raise OSError(f"{entry['path']} changed while being swapped in")
        if done:
            st = m.source_state(src["id"])
            st.update({"applied": now_iso(), "run": run_id})
            if hasattr(mod, "after_swap"):
                mod.after_swap(src, done, st, ctx)
            m.save()
    except Exception as exc:
        problems = _undo_swap({"run": run_id, "source": src["id"], "files": done, "before": record["before"]}, src)
        record["errors"].append(f"{exc}. " + ("Not everything could be put back." if problems else "Everything was put back."))
        record["errors"] += problems
        record.update(status="failed", files=[], finished=now_iso())
        shutil.rmtree(stage_root, ignore_errors=True)
        return record                                # the journal stays when something could not be put back

    record["files"] = done
    record["status"] = "ok" if not record["errors"] else ("partial" if done else "failed")
    record["finished"] = now_iso()
    shutil.rmtree(stage_root, ignore_errors=True)
    return record


def _undo_swap(cut: dict, src: dict) -> list[str]:
    """Files, manifest entries and source state as they were before the run. May run twice."""
    problems = _undo_files(cut["files"], cut["run"])
    m = Manifests()
    for entry in cut["files"]:
        m.set(entry["path"], src, entry["old"])
    if m.main is not None:
        m.main.setdefault("sources", {})[cut["source"]] = cut["before"]
    try:
        m.save()
    except OSError as exc:
        problems.append(f"MANIFEST.json: {exc}")
    if not problems:
        patiently(lambda: JOURNAL.unlink(missing_ok=True))
    return problems


def recover(log=print) -> dict | None:
    """Undoes a swap that was cut off (Studio closed, power gone). Call it with the lock held, before any check."""
    if half := read_json(PENDING, None):             # the Studio's own update: its helper was stopped half way
        problems = importlib.import_module("updaters.studio_release")._put_back(half["run"], Ctx(Manifests(), log), sys.modules[__name__])
        if problems:
            raise SystemExit("An update of the Studio that was cut off could not be undone yet: " + "; ".join(problems))
        patiently(lambda: PENDING.unlink(missing_ok=True))
        log("The Studio's last update was cut off, the old files were put back")
    cut = read_json(JOURNAL, None)
    if not cut:
        return None
    history = read_json(HISTORY, [])
    if any(r["run"] == cut["run"] and r.get("files") for r in history):     # it had ended: only the journal was left
        patiently(lambda: JOURNAL.unlink(missing_ok=True))
        return None
    src = load_registry().get(cut["source"], {"id": cut["source"]})
    problems = _undo_swap(cut, src)
    shutil.rmtree(STAGING / cut["run"], ignore_errors=True)
    if held := [p for p in problems if "backup copy is missing" not in p]:      # in use just now: the next start tries again
        raise SystemExit("An update that was cut off could not be undone yet: " + "; ".join(held))
    patiently(lambda: JOURNAL.unlink(missing_ok=True))
    log(f"{src.get('label', cut['source'])}: the last update was cut off, the old files were put back")
    rec = {"run": cut["run"], "source": cut["source"], "label": src.get("label", cut["source"]), "status": "failed",
           "started": now_iso(), "finished": now_iso(), "files": [], "errors": ["cut off before its end; the old files were put back", *problems]}
    write_json(HISTORY, [r for r in history if r["run"] != cut["run"]] + [rec])
    return rec


def _undo_files(entries: list[dict], run_id: str) -> list[str]:
    """Reverse a list of swap entries. Files a run added are moved aside, never deleted."""
    problems = []
    backup_root = BACKUP / run_id
    aside = backup_root / "_rolled_back"
    for entry in reversed(entries):
        live, spare, dst = STUDIO / entry["path"], backup_root / entry["path"], aside / entry["path"]
        try:
            if entry.get("backup"):
                if not spare.exists():               # no old copy: this file was not reached, or its backup is gone.
                    if not live.exists() or "new" in entry:
                        problems.append(f"{entry['path']}: backup copy is missing")
                    continue                         # never take away what is there
                if live.exists():
                    if os.path.samefile(live, spare):    # its turn was cut between the two steps
                        spare.unlink()
                        continue
                    _keep(live, dst)                 # the run's new copy: set aside, not deleted
                live.parent.mkdir(parents=True, exist_ok=True)
                patiently(lambda: _over(spare, live))
            elif entry["action"] != "remove" and live.exists():
                dst.parent.mkdir(parents=True, exist_ok=True)
                patiently(lambda: os.replace(live, dst))
        except OSError as exc:
            problems.append(f"{entry['path']}: {exc}")
    return problems


def run_apply(ids: list[str], yes: bool, auto: bool, log=print) -> list[dict]:
    reg = load_registry()
    if auto:
        ids = [k for k, v in reg.items() if v.get("mode") == "auto"]
    ids = ids or list(reg)
    records = []
    with run_lock():
        recover(log)
        results = check_sources(ids, quiet=True)
        history = read_json(HISTORY, [])
        wanted = [sid for sid in ids if results[sid]["status"] == "update"]
        for sid in ids:
            src, res = reg[sid], results[sid]
            job_step.clear()
            if sid in wanted:
                job_step.update(label=src["label"], step=wanted.index(sid) + 1, steps=len(wanted))
            if res["status"] != "update":
                log(f"{src['label']}: {res['summary']}")
                continue
            if src.get("mode") != "auto" and not yes:
                log(f"{src['label']}: {res['summary']} (preview source: run again with --yes to apply)")
                continue
            if res["download"] > ASK_ABOVE and not yes:
                log(f"{src['label']}: {human(res['download'])} to download; run again with --yes to apply")
                continue
            run_id = datetime.now().strftime("%Y%m%d-%H%M%S") + "-" + sid
            size = f", {human(res['download'])}" if res["download"] else ""
            log(f"{src['label']}: applying {len(res['items'])} change(s){size}  [run {run_id}]")
            mod = adapter(src)
            if hasattr(mod, "apply"):
                rec = mod.apply(src, res, run_id, Ctx(Manifests(), log), sys.modules[__name__])
            else:
                rec = apply_source(src, res["items"], run_id, log)
            for e in rec.get("errors", []):
                log(f"  ! {e}")
            log(f"  -> {rec['status']}: {rec.get('summary') or str(len(rec.get('files', []))) + ' file(s) changed'}")
            records.append(rec)
            history.append(rec)
            write_json(HISTORY, history)
            if not rec.get("errors") or rec.get("files"):    # this record is the end of the run: nothing to undo any more
                patiently(lambda: JOURNAL.unlink(missing_ok=True))
        job_step.clear()
        clear_progress()
    if records:
        check_sources([r["source"] for r in records], quiet=True)   # refresh the panel's state
    return records


def rollback(run_id: str, log=print) -> dict:
    history = read_json(HISTORY, [])
    rec = next((r for r in history if r["run"] == run_id), None)
    if rec is None:
        raise SystemExit(f"no run {run_id} in user/updates/history.json")
    if rec.get("rolledBack"):
        raise SystemExit(f"run {run_id} was already rolled back on {rec['rolledBack']}")
    later = [r for r in history if r["source"] == rec["source"] and r["run"] > run_id
             and r.get("files") and not r.get("rolledBack")]
    if later:
        raise SystemExit(f"roll back the later {rec['source']} run(s) first: {', '.join(r['run'] for r in later)}")
    reg = load_registry()
    src = reg.get(rec["source"], {"id": rec["source"]})
    mod = adapter(src) if "adapter" in src else None      # before a rollback of the Studio itself swaps the code
    gone = [e["path"] for e in rec.get("files", []) if e.get("backup") and not (BACKUP / run_id / e["path"]).exists()]
    if gone:
        raise SystemExit(f"run {run_id} cannot be rolled back: its old files were cleared ({len(gone)}, first {gone[0]})")
    with run_lock():
        recover(log)
        problems = _undo_files(rec.get("files", []), run_id)
        m = Manifests()
        for entry in rec.get("files", []):
            m.set(entry["path"], src, entry["old"])
        for name in rec.get("restore", []):          # whole files an adapter backed up (APOD index)
            b = BACKUP / run_id / name
            if b.exists():
                (STUDIO / name).parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(b, STUDIO / name)
        st = m.source_state(rec["source"])
        if "before" in rec:
            fetched = st.get("fetched")          # when upstream was last asked: kept, so rate limits hold
            st.clear()
            st.update(rec["before"])
            if fetched:
                st["fetched"] = fetched
        if hasattr(mod, "after_rollback"):
            mod.after_rollback(rec, m, Ctx(m, log))
        m.save()
        state = read_json(STATE, {})             # the last check describes the files before the rollback
        if state.get("sources", {}).pop(rec["source"], None):
            write_json(STATE, state)
    rec["rolledBack"] = now_iso()
    rec["rollbackProblems"] = problems
    write_json(HISTORY, history)
    for p in problems:
        log(f"  ! {p}")
    log(f"rolled back {run_id}: {len(rec.get('files', []))} file(s) restored")
    return rec


def clean(keep: int, log=print) -> None:
    runs = sorted({p.name for d in (STAGING, BACKUP) if d.is_dir() for p in d.iterdir() if p.is_dir()})
    drop = runs[:-keep] if keep else runs
    freed = 0
    for r in drop:
        for d in (STAGING / r, BACKUP / r):
            if d.is_dir():
                freed += sum(f.stat().st_size for f in d.rglob("*") if f.is_file())
                shutil.rmtree(d, ignore_errors=True)
    log(f"removed {len(drop)} old run folder(s), freed {human(freed)}; kept {min(keep, len(runs))}")


# ── CLI ──────────────────────────────────────────────────────────────────
def main() -> int:
    ap = argparse.ArgumentParser(description="Antariksha Studio update engine")
    ap.add_argument("command", choices=["check", "plan", "apply", "history", "rollback", "clean", "sources", "recover"])
    ap.add_argument("args", nargs="*")
    ap.add_argument("--yes", action="store_true", help="apply preview sources and large downloads")
    ap.add_argument("--auto", action="store_true", help="apply only the auto sources")
    ap.add_argument("--keep", type=int, default=3)
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    out = (lambda *x: None) if a.json else print

    if a.command == "recover":                       # the Studio calls this at its start
        with run_lock():
            rec = recover(out)
        if a.json:
            print(json.dumps(rec))
        return 0
    if a.command == "sources":
        reg = load_registry()
        if a.json:
            print(json.dumps(reg, indent=1))
        for k, v in reg.items():
            out(f"{k:12} {v.get('mode', 'preview'):8} {v['label']}")
        return 0
    if a.command in ("check", "plan"):
        res = check_sources(a.args, quiet=a.json)
        if a.json:
            print(json.dumps(res if a.command == "plan" else
                             {k: {x: y for x, y in v.items() if x != "items"} | {"count": len(v["items"])}
                              for k, v in res.items()}, indent=1))
        else:
            for sid, r in res.items():
                mark = {"current": "ok ", "update": "NEW", "error": "ERR", "waiting": "...", "absent": " - "}.get(r["status"], "?  ")
                size = f", {human(r['download'])}" if r["download"] else ""
                print(f"[{mark}] {sid:11} {r['summary']}{size}")
                if a.command == "plan":
                    for i in r["items"]:
                        print(f"        {i['action']:7} {i['path']}  {human(i.get('bytes')) if i.get('bytes') else ''}")
        if any(r["status"] == "error" for r in res.values()):
            return 2
        return 1 if any(r["status"] == "update" for r in res.values()) else 0
    if a.command == "apply":
        recs = run_apply(a.args, a.yes, a.auto, out)
        if a.json:
            print(json.dumps(recs, indent=1))
        return 0 if all(r["status"] == "ok" for r in recs) else (2 if any(r["status"] == "failed" for r in recs) else 1)
    if a.command == "history":
        hist = read_json(HISTORY, [])
        if a.json:
            print(json.dumps(hist, indent=1))
        for r in hist[-30:]:
            rb = "  (rolled back)" if r.get("rolledBack") else ""
            print(f"{r['run']:32} {r['status']:8} {len(r.get('files', [])):5} file(s){rb}")
        return 0
    if a.command == "rollback":
        if not a.args:
            raise SystemExit("usage: update.py rollback <run>   (see: update.py history)")
        rec = rollback(a.args[0], out)
        if a.json:
            print(json.dumps(rec, indent=1))
        return 0 if not rec.get("rollbackProblems") else 1
    if a.command == "clean":
        clean(a.keep, out)
        return 0
    return 2


if __name__ == "__main__":
    sys.exit(main())
