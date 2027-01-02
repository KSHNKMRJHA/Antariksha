"""The Studio itself: new releases, and files of the release that went missing.

The work is done by Antariksha Helper, the same program people download to install the Studio. It knows
the zips of every GitHub release, fetches single files out of them, checks each one, leaves alone what
the user edited and what the other sources here brought in, and keeps MANIFEST.json current.
  check()   AntarikshaHelper.exe --plan             compares every file, changes nothing
  apply()   AntarikshaHelper.exe --install --undo   moves replaced files to this run's backup folder
The helper is fetched from the newest GitHub release that carries it, checked against the SHA-256 that
GitHub lists and, once tools/updaters/release_keys.txt names a key, against the maker's signature; it is kept in
user/updates/release/. It is a Windows program; elsewhere this source reports
"waiting" and restore_data.py does the job. ANTARIKSHA_HELPER can name another build of it.

An update is all or nothing: when one file cannot be replaced, the others are put back. Restored files
(missing before the run) are not part of a rollback.
Program files load at startup, so restart the Studio after applying.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import time
from pathlib import Path

import sign                                # tools/sign.py

WORK = "user/updates/release"
RECORD = f"{WORK}/installed.json"          # the helper's list of installed parts and files
PENDING = f"{WORK}/pending.json"           # names the run while an update is being applied
EXE = "AntarikshaHelper.exe"
ROOTS = [("ANTARIKSHA_DATA", "data", "orbital_elements.json"), ("ANTARIKSHA_VENDOR", "vendor", "three"),
         ("ANTARIKSHA_MEDIA_DIR", "media", None)]       # the same rules as in file_check.resolve_roots
MAX_HELPER_MB = 100


def _exe(src, ctx) -> Path | None:
    """The helper to run, fetched or refreshed when GitHub has another build. None: not for this system."""
    own = os.environ.get("ANTARIKSHA_HELPER")
    if own:
        return Path(own)
    if os.name != "nt":
        return None
    exe = ctx.studio / WORK / EXE
    signature = exe.with_name(EXE + ".sig")

    def kept() -> bool:                    # the copy we have: still the one that was signed?
        return exe.is_file() and (not sign.keys() or signature.is_file() and sign.good(exe.read_bytes(), signature.read_bytes()))

    try:
        releases = json.loads(ctx.http_get(f"https://api.github.com/repos/{src['repo']}/releases?per_page=30"))
    except (OSError, ValueError):
        if kept():                         # GitHub's hourly limit: the copy we have still works
            return exe
        raise
    asset, rest = next(((a, r["assets"]) for r in releases if not r.get("draft") and not r.get("prerelease")
                  for a in r.get("assets", []) if a["name"] == EXE), (None, []))
    digest = (asset or {}).get("digest") or ""
    if not digest.startswith("sha256:"):
        raise OSError(f"no {EXE} with a checksum was found on GitHub")
    want = digest.removeprefix("sha256:")
    if not kept() or ctx.sha256(exe) != want:
        new = exe.with_name(EXE + ".new")
        ctx.download(asset["browser_download_url"], new, asset.get("size"), MAX_HELPER_MB * 1024**2)
        if ctx.sha256(new) != want:
            new.unlink()
            raise OSError(f"{EXE} does not match the SHA-256 on GitHub")
        if sign.keys():
            at = next((a["browser_download_url"] for a in rest if a["name"] == EXE + ".sig"), None)
            own = ctx.http_get(at) if at else b""
            if not sign.good(new.read_bytes(), own):
                new.unlink()
                raise OSError(f"{EXE} does not carry the signature of Antariksha's maker, so it is not used")
            signature.write_bytes(own)
        os.replace(new, exe)
    return exe


def _command(exe: Path, ctx, *args) -> list[str]:
    return [str(exe), *args, "--dir", str(ctx.studio)] + (["--apod"] if _has_apod(ctx) else [])


def _has_apod(ctx) -> bool:
    """The gallery is optional. A handful of pictures only means the APOD source fetched recent days."""
    try:
        parts = json.loads((ctx.studio / RECORD).read_text(encoding="utf-8"))["parts"].values()
        if any(p["kind"] == "apod" for p in parts):
            return True
    except (OSError, ValueError, KeyError):
        pass
    images = ctx.studio / "media/apod/images"
    return images.is_dir() and len(os.listdir(images)) > 1000


HIDDEN = {"creationflags": getattr(subprocess, "CREATE_NO_WINDOW", 0)}


def _plan(exe: Path, ctx) -> dict:
    proc = subprocess.run(_command(exe, ctx, "--plan"), capture_output=True, text=True, encoding="utf-8",
                          errors="replace", timeout=1800, **HIDDEN)
    try:
        plan = json.loads(proc.stdout)
    except ValueError:
        raise OSError((proc.stderr.strip().splitlines() or [f"the helper stopped with code {proc.returncode}"])[0]) from None
    if "error" in plan:
        raise OSError(plan["error"])
    return plan


def _elsewhere(ctx) -> list[str]:
    """Folders the Studio reads from another place. Their files must not be downloaded a second time."""
    out = []
    for env, name, marker in ROOTS:
        here, up = ctx.studio / name, ctx.studio.parent / name
        if os.environ.get(env):
            if Path(os.environ[env]).resolve() != here.resolve():
                out.append(name)
        elif marker and not (here / marker).exists() and (up / marker).exists():
            out.append(name)
    return out


def _files(n: int) -> str:
    return f"{n:,} file" + ("" if n == 1 else "s")


def check(src, ctx):
    moved = _elsewhere(ctx)
    if moved:
        return {"status": "waiting", "items": [],
                "summary": f"this Studio reads {' and '.join(moved)} from another folder, so its files are not compared"}
    exe = _exe(src, ctx)
    if exe is None:
        return {"status": "waiting", "items": [],
                "summary": "on this system, download the newest release from GitHub and run its restore_data.py"}
    plan = _plan(exe, ctx)
    if not plan["changes"]:                # an update that was cut off, but only after its last file
        (ctx.studio / PENDING).unlink(missing_ok=True)
    count = {a: sum(c["action"] == a for c in plan["changes"]) for a in ("add", "replace", "remove", "restore")}
    changed = count["add"] + count["replace"] + count["remove"]
    said = []
    if changed:
        have = f"you have {plan['version']}" if plan["version"] not in ("", plan["latest"]) else "yours is older"
        said.append(f"{plan['latest']} is out, {have}: {_files(changed)} to update")
    if count["restore"]:
        said.append(f"{_files(count['restore'])} missing or empty, to be restored")
    if not said:
        said.append(f"{plan['latest']}, complete")
    if plan["otherCount"]:
        said.append(f"kept as you changed {'it' if plan['otherCount'] == 1 else 'them'}: {_files(plan['otherCount'])} ({', '.join(plan['other'][:3])}"
                    + (", ..." if plan["otherCount"] > 3 else "") + ")")
    return {"status": "update" if plan["changes"] else "current", "summary": "; ".join(said),
            "items": plan["changes"], "download": plan["download"], "latest": plan["latest"], "upstream": "GitHub"}


# ── apply ────────────────────────────────────────────────────────────────
def _changes(undo: Path) -> list[dict]:
    """What the helper changed. It lists a file before moving it, so an entry whose copy never arrived
    in the backup folder was not touched."""
    out = []
    try:
        lines = (undo / "changes.jsonl").read_text(encoding="utf-8").splitlines()
    except OSError:
        return out
    for line in lines:
        try:
            c = json.loads(line)
        except ValueError:                 # the last line of a run that was cut off
            continue
        if c["action"] != "restore" and (not c.get("backup") or (undo / c["path"]).exists()):
            out.append({"path": c["path"], "action": c["action"], "backup": bool(c.get("backup"))})
    return out


def _put_back(run: str, ctx, engine) -> list[str]:
    undo = engine.BACKUP / run
    if not undo.is_dir():
        return []
    problems = engine._undo_files(_changes(undo), run)
    record, saved = ctx.studio / RECORD, undo / RECORD
    if saved.is_file():
        shutil.copy2(saved, record)
    else:
        record.unlink(missing_ok=True)
    return problems


def _run(cmd: list[str], run: str, engine) -> list[str]:
    """Run the helper to its end; returns what went wrong."""
    try:
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding="utf-8",
                                errors="replace", **HIDDEN)
    except OSError as exc:                 # for example, blocked by a virus scanner
        return [f"the helper could not start: {exc}"]
    s, stuck = {}, None
    try:
        for line in proc.stdout:
            try:
                s = json.loads(line)
            except ValueError:
                continue
            if "error" in s:
                return [s["error"]]
            total, done = s.get("total") or 0, s.get("done") or 0
            if s.get("checking"):
                engine.progress("Comparing the Studio's files with the release", None, run=run)
            elif done < total:
                engine.progress("Downloading the files that changed", 0.9 * done / total, run=run, done=done, total=total)
            else:
                engine.progress("Putting files in place", 0.95, run=run)
            if s.get("blocked") != "space":
                stuck = None
            elif stuck is None:
                stuck = time.monotonic()
            elif time.monotonic() - stuck > 15:
                return ["not enough free disk space"]
        proc.wait()
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait()
    if s.get("state") == "done":
        return []
    return [f"{p['name']}: {p['error']}" for p in s.get("parts", []) if p.get("error")] or [f"the helper stopped with code {proc.returncode}"]


def apply(src, result, run_id, ctx, engine):
    rec = {"run": run_id, "source": src["id"], "label": src["label"], "started": engine.now_iso(), "status": "running",
           "files": [], "errors": [], "restore": [], "before": dict(ctx.manifests.source_state(src["id"])),
           "releaseBefore": (ctx.manifests.main or {}).get("release")}
    exe = _exe(src, ctx)
    pending = ctx.studio / PENDING
    cut = engine.read_json(pending, None)
    if cut:                                # the Studio was closed in the middle of an update
        _put_back(cut["run"], ctx, engine)
    undo = engine.BACKUP / run_id
    undo.mkdir(parents=True, exist_ok=True)
    if (ctx.studio / RECORD).is_file():
        (undo / RECORD).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ctx.studio / RECORD, undo / RECORD)
        rec["restore"].append(RECORD)
    engine.write_json(pending, {"run": run_id})

    rec["errors"] = _run(_command(exe, ctx, "--install", "--undo", str(undo), "--zips", "auto",
                                  "--downloads", "4", "--unpacks", "2"), run_id, engine)
    if rec["errors"]:
        rec["errors"] += _put_back(run_id, ctx, engine)
        rec.update(status="failed", summary="nothing was changed")
    else:
        now = engine.Manifests()           # the helper has just updated MANIFEST.json
        for entry in _changes(undo):
            entry["old"], entry["new"] = ctx.manifests.get(entry["path"], src), now.get(entry["path"], src)
            rec["files"].append(entry)
        restored = sum(c["action"] == "restore" for c in result["items"])
        rec["summary"] = "; ".join(([f"now {result['latest']}"] if rec["files"] else [])
                                   + ([f"{_files(restored)} restored"] if restored else []))
        now.source_state(src["id"]).update({"applied": engine.now_iso(), "run": run_id, "version": result["latest"]})
        now.save()
        rec["status"] = "ok"
    pending.unlink(missing_ok=True)
    rec["finished"] = engine.now_iso()
    return rec


def after_rollback(rec, manifests, ctx):
    """update.py has put the files and their manifest entries back; the installed version follows."""
    if manifests.main is not None:
        if rec.get("releaseBefore"):
            manifests.main["release"] = rec["releaseBefore"]
        else:
            manifests.main.pop("release", None)
    if RECORD not in rec.get("restore", []):
        (ctx.studio / RECORD).unlink(missing_ok=True)
