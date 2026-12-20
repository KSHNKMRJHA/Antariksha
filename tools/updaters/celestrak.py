"""Satellite orbits (GP elements as CSV) from CelesTrak, with the OpenSpace relay as a fallback.

check() needs no network: it reads the newest orbit epoch in each local feed and calls the feed stale
after `stale_hours`. CelesTrak asks clients not to re-download a group more than once every two hours,
so a feed fetched less than `min_interval_hours` ago is never fetched again.
The engine re-reads a feed when its file changes, so no Studio restart is needed.
"""
from __future__ import annotations

import csv
import io
from datetime import datetime, timedelta, timezone

REQUIRED = {"OBJECT_NAME", "NORAD_CAT_ID", "EPOCH", "MEAN_MOTION", "ECCENTRICITY", "INCLINATION"}


def _epoch(s: str) -> datetime | None:
    try:
        return datetime.fromisoformat(s.strip()).replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _parse(text: str) -> tuple[list[dict], str | None]:
    rows = list(csv.DictReader(io.StringIO(text.lstrip("\ufeff"))))
    if not rows:
        return [], "no satellites in the file"
    missing = REQUIRED - set(rows[0])
    if missing:
        return rows, f"not a GP CSV (missing {', '.join(sorted(missing))})"
    bad = sum(_epoch(r.get("EPOCH") or "") is None for r in rows)
    if bad:
        return rows, f"{bad} row(s) with an unreadable EPOCH"
    return rows, None


def _local(path) -> tuple[int, datetime | None]:
    try:
        rows, err = _parse(path.read_text(encoding="utf-8-sig"))
    except OSError:
        return 0, None
    if err:
        return len(rows), None
    return len(rows), max(_epoch(r["EPOCH"]) for r in rows)


def check(src, ctx):
    now = datetime.now(timezone.utc)
    fetched = ctx.manifests.source_state(src["id"]).get("fetched", {})
    items, ages, waiting, next_ok = [], [], 0, None
    for feed in src["feeds"]:
        path = f"{src['root']}/{feed['file']}"
        n, newest = _local(ctx.studio / path)
        age_h = (now - newest).total_seconds() / 3600 if newest else None
        if age_h is not None:
            ages.append(age_h)
        stale = age_h is None or age_h > src.get("stale_hours", 24)
        last = fetched.get(feed["id"])
        if last:
            ready = datetime.fromisoformat(last) + timedelta(hours=src.get("min_interval_hours", 2))
            if now < ready:
                if stale:
                    waiting += 1
                    next_ok = min(next_ok or ready, ready)
                continue
        if stale:
            items.append({"action": "replace" if n else "add", "path": path, "feed": feed["id"],
                          "url": src["urls"][0].format(query=feed["query"]), "query": feed["query"], "oldRows": n})
    oldest = max(ages) if ages else None
    age = "no local orbits" if oldest is None else (
        f"oldest feed is {oldest / 24:.1f} days old" if oldest >= 48 else f"oldest feed is {oldest:.0f} h old")
    if items:
        return {"status": "update", "summary": f"{len(items)} of {len(src['feeds'])} feeds stale ({age})",
                "items": items, "upstream": "CelesTrak GP"}
    if waiting:
        local = next_ok.astimezone().strftime("%H:%M")
        return {"status": "waiting", "items": [],
                "summary": f"{waiting} feed(s) stale ({age}) but fetched recently; CelesTrak allows the next download after {local}"}
    return {"status": "current", "summary": f"all {len(src['feeds'])} feeds fresh ({age})", "items": []}


def fetch(item, dst, src, ctx):
    errors = []
    for template in src["urls"]:
        url = template.format(query=item["query"])
        try:
            ctx.download(url, dst)
            _, err = _parse(dst.read_text(encoding="utf-8-sig", errors="replace"))
            if err is None:
                item["url"] = url
                return
            errors.append(f"{url.split('/')[2]}: {err}")
        except OSError as exc:
            errors.append(f"{url.split('/')[2]}: {exc}")
    raise OSError("; ".join(errors))


def verify(item, staged, src):
    rows, err = _parse(staged.read_text(encoding="utf-8-sig", errors="replace"))
    if err:
        return err
    old = item.get("oldRows") or 0
    if old >= 10 and len(rows) < old * 0.5:
        return f"only {len(rows)} satellites (was {old}): looks truncated, kept the old feed"
    return None


def after_swap(src, done, state, ctx):
    stamp = datetime.now(timezone.utc).isoformat(timespec="seconds")
    fetched = state.setdefault("fetched", {})
    by_path = {f"{src['root']}/{f['file']}": f["id"] for f in src["feeds"]}
    for entry in done:
        if entry["path"] in by_path:
            fetched[by_path[entry["path"]]] = stamp
