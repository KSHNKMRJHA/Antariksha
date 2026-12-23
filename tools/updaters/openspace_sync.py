"""Versioned file sets from the OpenSpace sync server (mission kernels, Horizons tables, 3D models).

A set's files never change inside one version, so a check looks for two things:
  * a newer version of the set (probe version + 1): its files are added under <set>/<v+1>/ and the old
    version's files are moved to the run's backup (the engine loads every .bsp it finds, so two
    versions side by side would both load);
  * files of the current version that are missing locally (an interrupted or partial earlier fetch).
This is the same request tools/fetch_missions.py makes; that tool still works for first-time downloads.
The engine loads kernels and models at startup, so restart the Studio after applying.
"""
from __future__ import annotations

import concurrent.futures as cf
import re
import urllib.error
import urllib.request

UA = {"User-Agent": "AntarikshaStudio-update/1.0"}


def _list(src, ident, version):
    """File URLs of (ident, version), or None when that version does not exist."""
    url = src["repo"].format(id=ident, version=version)
    req = urllib.request.Request(url, headers=UA)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return [u for u in r.read().decode().split() if u.startswith("http")]
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return None
        raise


def _size(url):
    req = urllib.request.Request(url, headers=UA, method="HEAD")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return int(r.headers.get("Content-Length") or 0) or None
    except OSError:
        return None


def _excluded(src):
    """Files left out on purpose: the registry's 'exclude' regex, plus the kernels make_portable.py never
    shipped (file_check.UNSHIPPED_MISSION_KERNEL) when 'skip_unshipped' is set."""
    pats = [re.compile(src["exclude"], re.IGNORECASE)] if src.get("exclude") else []
    if src.get("skip_unshipped"):
        try:
            from file_check import UNSHIPPED_MISSION_KERNEL
            pats.append(UNSHIPPED_MISSION_KERNEL)
        except Exception:
            pass
    return lambda name: any(p.search(name) for p in pats)


def _versions(src, ctx):
    pinned = {k: v for k, v in src["sets"]}
    pinned.update(ctx.manifests.source_state(src["id"]).get("sets", {}))
    return pinned


def _check_set(src, ctx, ident, version, pool):
    keep = set(src["keep"])
    excluded = _excluded(src)
    root = ctx.studio / src["root"]
    max_b = int(src.get("max_file_mb") or 0) * 1024**2
    items, skipped = [], 0
    newer = _list(src, ident, version + 1)
    if newer:
        target, files = version + 1, newer
    else:
        target, files = version, _list(src, ident, version) or []
    wanted = []
    for u in files:
        name = u.rsplit("/", 1)[-1]
        if name.rsplit(".", 1)[-1].lower() not in keep or excluded(name):
            continue
        if not (root / ident / str(target) / name).is_file():
            wanted.append((u, name))
    # sizes only where a size limit applies (models); the download itself checks the length otherwise
    sizes = list(pool.map(_size, [u for u, _ in wanted])) if max_b else [None] * len(wanted)
    for (u, name), size in zip(wanted, sizes):
        if max_b and size and size > max_b:
            skipped += 1
            continue
        items.append({"action": "add", "path": f"{src['root']}/{ident}/{target}/{name}", "url": u, "bytes": size,
                      "set": ident, "version": target,
                      "extra_entry": {"set": ident, "version": target, "url": u}})
    if newer and items:
        old_dir = root / ident / str(version)
        if old_dir.is_dir():
            for f in sorted(old_dir.rglob("*")):
                if f.is_file():
                    items.append({"action": "remove", "path": f.relative_to(ctx.studio).as_posix(),
                                  "set": ident, "version": version})
    return ident, version, target, items, skipped


def check(src, ctx):
    versions = _versions(src, ctx)
    items, newer, partial, skipped, errors = [], [], [], 0, []
    with cf.ThreadPoolExecutor(8) as ex, cf.ThreadPoolExecutor(8) as heads:
        futs = [ex.submit(_check_set, src, ctx, i, v, heads) for i, v in versions.items()]
        for fut in cf.as_completed(futs):
            try:
                ident, version, target, its, sk = fut.result()
            except Exception as exc:
                errors.append(str(exc))
                continue
            skipped += sk
            if its:
                items += its
                (newer if target != version else partial).append(
                    f"{ident} v{version}->v{target}" if target != version else ident)
    items.sort(key=lambda i: (i["action"] != "remove", i["path"]))
    if errors and not items:
        return {"status": "error", "summary": f"no answer from the data server: {errors[0]}", "items": []}
    note = f"; {skipped} file(s) over {src.get('max_file_mb')} MB left out" if skipped else ""
    if not items:
        return {"status": "current", "summary": f"all {len(versions)} sets at their newest version{note}", "items": []}
    parts = []
    if newer:
        parts.append(f"new version: {', '.join(sorted(newer))}")
    if partial:
        parts.append(f"missing files in {', '.join(sorted(partial))}")
    return {"status": "update", "summary": "; ".join(parts) + note + " (restart the Studio after applying)",
            "items": items, "upstream": "OpenSpace sync server"}


def accept(good, removes, errors, src):
    """Never half-swap a set: drop a set whose download or verification failed for any file."""
    failed = {e.split("/")[len(src["root"].split("/"))] for e in errors if e.startswith(src["root"] + "/")}
    good = [i for i in good if i["set"] not in failed]
    removes = [i for i in removes if i["set"] not in failed and any(g["set"] == i["set"] for g in good)]
    return good, removes


def after_swap(src, done, state, ctx):
    sets = state.setdefault("sets", {})
    pinned = dict((k, v) for k, v in src["sets"])
    for entry in done:
        if entry["action"] != "add":
            continue
        parts = entry["path"][len(src["root"]) + 1:].split("/")
        ident, version = parts[0], int(parts[1])
        if version > sets.get(ident, pinned.get(ident, 0)):
            sets[ident] = version
