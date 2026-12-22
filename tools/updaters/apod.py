"""Astronomy Picture of the Day: new days since the gallery's newest day.

check() asks science.nasa.gov how many APOD posts are newer than the last day in media/apod/index.json.
apply() runs the existing pipeline instead of re-implementing it:
    apod_sync.py --new  ->  apod_thumbs.py  ->  apod_pack.py
New images go only into media/apod/images (nothing is written outside the Studio).
APOD is add-only: images are never replaced. Before the run, the files the pipeline rewrites
(index.json, text/*.json, new_days.json, download_log.csv) are copied to the run's backup, so a
rollback restores them and sets the run's new images and thumbnails aside.
The gallery reads index.json on load, so F5 shows the new days; no restart needed.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import urllib.parse
from datetime import date

INDEX = "media/apod/index.json"
REWRITTEN = ["media/apod/index.json", "tools/_apod/new_days.json", "tools/_apod/download_log.csv"]
DIRS = ["media/apod/images", "media/apod/thumbs"]
STEPS = [["apod_sync.py", "--new"], ["apod_thumbs.py"], ["apod_pack.py"]]


def _last_day(ctx) -> str | None:
    try:
        days = json.loads((ctx.studio / INDEX).read_text(encoding="utf-8"))["days"]
        return max(d["date"] for d in days)
    except (OSError, ValueError, KeyError):
        return None


def check(src, ctx):
    last = _last_day(ctx)
    if not last and not _names(ctx)["media/apod/images"]:
        return {"status": "absent", "summary": "the gallery is optional; add it with Antariksha Helper", "items": []}
    if not last:
        return {"status": "error", "summary": "media/apod/index.json is missing; run the APOD tools once first",
                "items": []}
    today = date.today().isoformat()
    if last >= today:
        return {"status": "current", "summary": f"up to date (newest day {last})", "items": []}
    q = urllib.parse.urlencode({"after": f"{last}T23:59:59", "before": f"{today}T23:59:59", "per_page": 100,
                                "search": "APOD", "_fields": "date,slug"})
    posts = json.loads(ctx.http_get(f"{src['api']}?{q}"))
    days = sorted({p["date"][:10] for p in posts if p.get("slug", "").startswith("apod-")} - {last})
    if not days:
        return {"status": "current", "summary": f"up to date (newest day {last}; NASA has nothing newer yet)",
                "items": []}
    items = [{"action": "add", "path": f"media/apod ({d})", "date": d} for d in days]
    span = days[0] if len(days) == 1 else f"{days[0]} to {days[-1]}"
    return {"status": "update", "summary": f"{len(days)} new day(s), {span} (refresh the page after applying)",
            "items": items, "upstream": "science.nasa.gov"}


def _names(ctx):
    out = {}
    for d in DIRS:
        p = ctx.studio / d
        out[d] = set(os.listdir(p)) if p.is_dir() else set()
    return out


def apply(src, result, run_id, ctx, engine):
    rec = {"run": run_id, "source": src["id"], "label": src["label"], "started": engine.now_iso(),
           "status": "running", "files": [], "errors": [], "restore": [],
           "before": json.loads(json.dumps(ctx.manifests.source_state(src["id"])))}
    backup = engine.BACKUP / run_id
    text_dir = ctx.studio / "media/apod/text"
    rewritten = REWRITTEN + [f"media/apod/text/{n}" for n in sorted(os.listdir(text_dir))] if text_dir.is_dir() \
        else list(REWRITTEN)
    for name in rewritten:
        f = ctx.studio / name
        if f.is_file():
            (backup / name).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(f, backup / name)
            rec["restore"].append(name)
    before = _names(ctx)
    last_before = _last_day(ctx)
    logdir = engine.UPD / "logs"
    logdir.mkdir(parents=True, exist_ok=True)
    logfile = logdir / f"{run_id}.log"
    rec["log"] = logfile.relative_to(ctx.studio).as_posix()

    with logfile.open("w", encoding="utf-8") as log:
        for n, step in enumerate(STEPS, 1):
            engine.progress(f"APOD: {step[0]}", n / (len(STEPS) + 1), run=run_id)
            ctx.log(f"  running {' '.join(step)}")
            log.write(f"\n== {' '.join(step)}\n")
            log.flush()
            proc = subprocess.run([sys.executable, str(ctx.studio / "tools" / step[0]), *step[1:]],
                                  cwd=str(ctx.studio), stdout=log, stderr=subprocess.STDOUT,
                                  env=dict(os.environ, PYTHONIOENCODING="utf-8",
                                           APOD_ARCHIVE=str(ctx.studio / "media" / "apod" / "images")))
            if proc.returncode != 0:
                rec["errors"].append(f"{step[0]} exited with {proc.returncode} (see {rec['log']})")
                break

    after = _names(ctx)
    for d in DIRS:
        for name in sorted(after[d] - before[d]):
            path = f"{d}/{name}"
            if engine.magic_ok(ctx.studio / path) is False:
                rec["errors"].append(f"{path}: file header does not match its type")
            rec["files"].append({"path": path, "action": "add", "backup": False, "old": {"main": None},
                                 "new": {"main": None}})
    last_after = _last_day(ctx)
    if rec["errors"] and any("exited" in e for e in rec["errors"]):
        # the pipeline stopped part-way: put the rewritten files back so the gallery stays consistent
        for name in rec["restore"]:
            shutil.copy2(backup / name, ctx.studio / name)
        rec["errors"].append("restored index.json and the APOD metadata files from before the run")
        rec["status"] = "partial" if rec["files"] else "failed"
    else:
        rec["status"] = "ok" if not rec["errors"] else "partial"
        st = ctx.manifests.source_state(src["id"])
        st.update({"applied": engine.now_iso(), "run": run_id, "latest": last_after})
        ctx.manifests.save()
    rec["summary"] = f"newest day {last_before} -> {last_after}, {len(rec['files'])} new file(s)"
    ctx.log(f"  {rec['summary']}")
    rec["finished"] = engine.now_iso()
    return rec
