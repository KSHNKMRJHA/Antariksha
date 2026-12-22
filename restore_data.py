#!/usr/bin/env python3
"""Download and unpack the full Antariksha Studio from a GitHub release.

    python restore_data.py                  # asks whether to include the APOD gallery
    python restore_data.py --with-apod      # core + APOD (~+12 GB)
    python restore_data.py --without-apod   # core only
    python restore_data.py --with-apod --mobile   # also the android and ios project folders
    python restore_data.py --from-dir D:\\downloads   # use zips you already downloaded

Needs only Python 3.8+. Every zip is checked against its SHA-256 before it is unpacked.
Downloads resume if interrupted. The result is an `Antariksha` folder in --dest; start it with
Launch_Antariksha_Studio.bat (Windows), .command (macOS) or launch_antariksha_studio.sh (Linux).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
import urllib.request
import zipfile
from pathlib import Path

REPO = "KSHNKMRJHA/Antariksha"
DEFAULT_VERSION = "v2.0.0"


def url(version: str, name: str) -> str:
    return f"https://github.com/{REPO}/releases/download/{version}/{name}"


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for block in iter(lambda: fh.read(8 * 1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def download(src: str, dest: Path, expected_bytes: int | None = None) -> None:
    have = dest.stat().st_size if dest.exists() else 0
    if expected_bytes and have == expected_bytes:
        return
    req = urllib.request.Request(src, headers={"User-Agent": "antariksha-restore"})
    if have:
        req.add_header("Range", f"bytes={have}-")
    with urllib.request.urlopen(req) as r:
        mode = "ab" if have and r.status == 206 else "wb"
        total = int(r.headers.get("Content-Length") or 0) + (have if mode == "ab" else 0)
        done = have if mode == "ab" else 0
        with dest.open(mode) as fh:
            while True:
                block = r.read(4 * 1024 * 1024)
                if not block:
                    break
                fh.write(block)
                done += len(block)
                if total:
                    print(f"\r  {dest.name}: {done/1e9:.2f} / {total/1e9:.2f} GB", end="", flush=True)
    print()


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--with-apod", action="store_true")
    g.add_argument("--without-apod", action="store_true")
    ap.add_argument("--version", default=DEFAULT_VERSION)
    ap.add_argument("--dest", default=".", help="where to create the Antariksha folder")
    ap.add_argument("--from-dir", help="folder that already holds the downloaded zips")
    ap.add_argument("--mobile", action="store_true", help="also restore the android and ios folders")
    ap.add_argument("--keep-zips", action="store_true", help="keep the zips after unpacking")
    a = ap.parse_args(argv)

    dest = Path(a.dest).resolve()
    work = Path(a.from_dir).resolve() if a.from_dir else dest / f"antariksha-{a.version}-download"
    work.mkdir(parents=True, exist_ok=True)

    parts_name = f"Antariksha-{a.version}-parts.json"
    parts_file = work / parts_name
    if not parts_file.exists():
        download(url(a.version, parts_name), parts_file)
    manifest = json.loads(parts_file.read_text(encoding="utf-8"))
    sets = manifest["sets"]

    def gb(kind):
        return sum(p["bytes"] for p in sets.get(kind, [])) / 1e9

    with_apod = a.with_apod
    if not a.with_apod and not a.without_apod:
        ans = input(f"Core is {gb('core'):.1f} GB. Also get the APOD gallery ({gb('apod'):.1f} GB)? [y/N] ")
        with_apod = ans.strip().lower().startswith("y")
    kinds = ["core"] + (["apod"] if with_apod else []) + ([k for k in ("android", "ios") if k in sets] if a.mobile else [])

    # A small update release lists the unchanged zips of an older release, then one zip with the
    # changed files. The list order matters: the update zip comes last and replaces older files.
    for kind in kinds:
        for p in sets.get(kind, []):
            zpath = work / p["name"]
            if not (zpath.exists() and zpath.stat().st_size == p["bytes"]):
                if a.from_dir and not zpath.exists():
                    sys.exit(f"{p['name']} is missing from {work}.")
                download(url(p.get("release", a.version), p["name"]), zpath, p["bytes"])
            print(f"checking {p['name']} ...", end=" ", flush=True)
            if sha256(zpath) != p["sha256"]:
                zpath.unlink()
                sys.exit(f"\n{p['name']} is damaged (SHA-256 mismatch) and was deleted. Run again to re-download.")
            print("ok, unpacking")
            with zipfile.ZipFile(zpath) as z:
                for info in z.infolist():
                    target = (dest / info.filename).resolve()
                    if dest not in target.parents:
                        sys.exit(f"Unsafe path in {p['name']}: {info.filename}")
                z.extractall(dest)
            if not a.keep_zips and not a.from_dir:
                zpath.unlink()
    for old in manifest.get("removed", []):
        target = (dest / "Antariksha" / old["p"]).resolve()
        if dest in target.parents and target.is_file() and target.stat().st_size == old["s"]:
            target.unlink()
    for kind in kinds:
        links = dest / kind / "LINKED_FILES.json"
        if kind in ("android", "ios") and links.exists():
            mapping = json.loads(links.read_text(encoding="utf-8"))
            copied = 0
            for rel, src_rel in mapping.items():
                src, dst = dest / "Antariksha" / src_rel, dest / kind / rel
                if src.exists() and not dst.exists():
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(src, dst)
                    copied += 1
            print(f"{kind}: copied {copied:,} shared data files from Antariksha")
    print(f"\nDone. Studio is in {dest / 'Antariksha'}"
          + ("" if with_apod else "  (APOD gallery not included; run again with --with-apod to add it)"))


if __name__ == "__main__":
    main()
