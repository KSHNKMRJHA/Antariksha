"""Satellite orbits (GP elements as CSV) from CelesTrak, with the OpenSpace relay as a fallback.

check() needs no network: it reads the typical (middle) orbit epoch in each local feed and calls the feed stale
after `stale_hours`. CelesTrak asks clients not to re-download a group more than once every two hours,
so a feed fetched less than `min_interval_hours` ago is never fetched again.
The engine re-reads a feed when its file changes, so no Studio restart is needed.

Two entries keep their own file ("path") and start from a compressed copy that ships with the Studio
("shipped"): "active", every active satellite, and "satcat" (kind "catalogue"), the list of owners and
launch dates. The catalogue has no orbit epoch, so its newest launch date is used, and it has its own,
longer waiting times.
"""
from __future__ import annotations

import csv
import gzip
import io
from datetime import datetime, timedelta, timezone

REQUIRED = {"OBJECT_NAME", "NORAD_CAT_ID", "EPOCH", "MEAN_MOTION", "ECCENTRICITY", "INCLINATION"}
CATALOGUE = {"OBJECT_NAME", "NORAD_CAT_ID", "OWNER", "LAUNCH_DATE", "OPS_STATUS_CODE"}


def _epoch(s: str) -> datetime | None:
    try:
        return datetime.fromisoformat(s.strip()).replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _parse(text: str, catalogue: bool = False) -> tuple[list[dict], str | None]:
    rows = list(csv.DictReader(io.StringIO(text.lstrip("\ufeff"))))
    if not rows:
        return [], "no satellites in the file"
    missing = (CATALOGUE if catalogue else REQUIRED) - set(rows[0])
    if missing:
        return rows, f"not a {'catalogue' if catalogue else 'GP'} CSV (missing {', '.join(sorted(missing))})"
    if catalogue:
        return rows, None
    bad = sum(_epoch(r.get("EPOCH") or "") is None for r in rows)
    if bad:
        return rows, f"{bad} row(s) with an unreadable EPOCH"
    return rows, None


def _local(path, catalogue: bool = False) -> tuple[int, datetime | None]:
    try:
        raw = path.read_bytes()
        rows, err = _parse((gzip.decompress(raw) if path.suffix == ".gz" else raw).decode("utf-8-sig"), catalogue)
    except (OSError, EOFError, UnicodeDecodeError):
        return 0, None
    if err:
        return len(rows), None
    dates = sorted(d for d in (_epoch(r["LAUNCH_DATE" if catalogue else "EPOCH"] or "") for r in rows) if d)
    if not dates:
        return len(rows), None
    # Orbits: the middle epoch, because some elements are predictions dated a day or two ahead.
    return len(rows), dates[-1] if catalogue else dates[len(dates) // 2]


def _path(src, feed) -> str:
    return feed.get("path") or f"{src['root']}/{feed['file']}"


def _newest_local(src, feed, ctx) -> tuple[int, datetime | None]:
    """The better of the downloaded copy and the one that ships with the Studio."""
    catalogue = feed.get("kind") == "catalogue"
    copies = [_local(ctx.studio / p, catalogue) for p in (_path(src, feed), feed.get("shipped")) if p]
    return max(copies, key=lambda c: (c[1] is not None, c[1] or datetime.min.replace(tzinfo=timezone.utc), c[0]))


def check(src, ctx):
    now = datetime.now(timezone.utc)
    fetched = ctx.manifests.source_state(src["id"]).get("fetched", {})
    items, ages, waiting, next_ok = [], [], 0, None
    for feed in src["feeds"]:
        path = _path(src, feed)
        n, newest = _newest_local(src, feed, ctx)
        age_h = (now - newest).total_seconds() / 3600 if newest else None
        if age_h is not None and feed.get("kind") != "catalogue":
            ages.append(age_h)
        stale = age_h is None or age_h > feed.get("stale_hours", src.get("stale_hours", 24))
        last = fetched.get(feed["id"])
        if last:
            ready = datetime.fromisoformat(last) + timedelta(
                hours=feed.get("min_interval_hours", src.get("min_interval_hours", 2)))
            if now < ready:
                if stale:
                    waiting += 1
                    next_ok = min(next_ok or ready, ready)
                continue
        if stale:
            urls = [feed["url"]] if feed.get("url") else [u.format(query=feed["query"]) for u in src["urls"]]
            items.append({"action": "replace" if (ctx.studio / path).is_file() else "add", "path": path,
                          "feed": feed["id"], "kind": feed.get("kind", ""), "url": urls[0], "urls": urls, "oldRows": n})
    oldest = max(ages) if ages else None
    age = "no local orbits" if oldest is None else (
        f"oldest feed is {oldest / 24:.1f} days old" if oldest >= 48 else f"oldest feed is {oldest:.0f} h old")
    if items:
        return {"status": "update", "summary": f"{len(items)} of {len(src['feeds'])} lists are old ({age})",
                "items": items, "upstream": "CelesTrak GP"}
    if waiting:
        local = next_ok.astimezone().strftime("%H:%M")
        return {"status": "waiting", "items": [],
                "summary": f"{waiting} feed(s) stale ({age}) but fetched recently; CelesTrak allows the next download after {local}"}
    return {"status": "current", "summary": f"all {len(src['feeds'])} feeds fresh ({age})", "items": []}


def fetch(item, dst, src, ctx):
    errors = []
    for url in item["urls"]:
        try:
            ctx.download(url, dst)
            _, err = _parse(dst.read_text(encoding="utf-8-sig", errors="replace"), item["kind"] == "catalogue")
            if err is None:
                item["url"] = url
                return
            errors.append(f"{url.split('/')[2]}: {err}")
        except OSError as exc:
            errors.append(f"{url.split('/')[2]}: {exc}")
    raise OSError("; ".join(errors))


def verify(item, staged, src):
    rows, err = _parse(staged.read_text(encoding="utf-8-sig", errors="replace"), item["kind"] == "catalogue")
    if err:
        return err
    old = item.get("oldRows") or 0
    if old >= 10 and len(rows) < old * 0.5:
        return f"only {len(rows)} satellites (was {old}): looks truncated, kept the old feed"
    return None


def after_swap(src, done, state, ctx):
    stamp = datetime.now(timezone.utc).isoformat(timespec="seconds")
    fetched = state.setdefault("fetched", {})
    by_path = {_path(src, f): f["id"] for f in src["feeds"]}
    for entry in done:
        if entry["path"] in by_path:
            fetched[by_path[entry["path"]]] = stamp
