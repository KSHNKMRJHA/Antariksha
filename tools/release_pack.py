#!/usr/bin/env python3
"""Pack the standalone Antariksha folder into GitHub-Release-sized zip parts.

    python tools/release_pack.py --out D:\\release\\v2.0.0 [--version v2.0.0] [--dry-run]
    python tools/release_pack.py --out D:\\release\\v2.0.0 --root ..\\android --name android --link-to .
    python tools/release_pack.py --out D:\\release\\v2.0.0 --root ..\\ios --name ios --link-to .

For the Antariksha folder two sets of parts are written:

  Antariksha-<ver>-core-NN.zip   everything the Studio needs (code, data, missions, films)
  Antariksha-<ver>-apod-NN.zip   the optional APOD gallery (media/apod)

For android / ios one set, Antariksha-<ver>-<name>-NN.zip. With --link-to, files that are hard links
of a file in the Antariksha folder are not packed again; they are listed in <name>/LINKED_FILES.json
and restore_data.py copies them from the restored Antariksha folder.

plus Antariksha-<ver>-SHA256SUMS.txt and Antariksha-<ver>-parts.json (read by restore_data.py).
Each part stays under GitHub's 2 GiB asset limit; a file is never split across parts.
Private files are never packed: keystores, signing properties, .env, the app-window browser
profile and everything else under user/. Nothing in the source folder is changed.
"""
from __future__ import annotations

import argparse
import fnmatch
import hashlib
import json
import os
import sys
import zipfile
from pathlib import Path

GITHUB_LIMIT = 2 * 1024**3          # 2 GiB per release asset
HARD_MAX = GITHUB_LIMIT - 64 * 1024**2  # keep 64 MiB headroom for zip headers
TARGET = 1_900_000_000               # aim for 1.9 GB parts

# Never packed (matched against the path relative to the root, with forward slashes).
EXCLUDE_DIRS = {
    "user",                 # prefs, bookmarks, captures, cache, app-window browser profile
    ".git", "node_modules", "__pycache__", ".gradle", ".ruff_cache", ".pytest_cache",
    "keystore",
}
EXCLUDE_PATHS = [
    "bin/*",                           # personal takes and film previews, see its .gitignore
    "legacy/mobile-v1.2/releases/*",   # the v1.2.0 APK/AAB are already on the v1.2.0 release
    "native/app/build/*", "native/build/*", "native/*/build/*", "native/App/DerivedData/*",  # build output
]
EXCLUDE_FILES = [
    "*.jks", "*.keystore", "*keystore*.properties", "keystore.properties", "local.properties",
    ".env", ".env.*", "*.pyc", "*.log", "Thumbs.db", ".DS_Store", "desktop.ini",
]
# Already-compressed formats are stored, everything else deflated.
STORED_EXT = {".mp4", ".m4a", ".mp3", ".webm", ".jpg", ".jpeg", ".png", ".webp", ".gif", ".zip",
              ".gz", ".glb", ".ktx2", ".bsp", ".bc", ".raw", ".whl", ".apk", ".aab"}

APOD_PREFIX = "media/apod/"


def excluded(rel: str, is_dir: bool) -> bool:
    parts = rel.split("/")
    if any(p in EXCLUDE_DIRS for p in (parts if is_dir else parts[:-1])):
        return True
    if any(fnmatch.fnmatch(rel, pat) for pat in EXCLUDE_PATHS):
        return True
    if not is_dir and any(fnmatch.fnmatch(parts[-1].lower(), pat.lower()) for pat in EXCLUDE_FILES):
        return True
    return False


def scan(root: Path, skip_ids=None, linked=None):
    files = []
    for dirpath, dirnames, filenames in os.walk(root):
        rel_dir = Path(dirpath).relative_to(root).as_posix()
        rel_dir = "" if rel_dir == "." else rel_dir + "/"
        dirnames[:] = sorted(d for d in dirnames if not excluded(rel_dir + d, True))
        for name in sorted(filenames):
            rel = rel_dir + name
            if excluded(rel, False):
                continue
            full = Path(dirpath) / name
            if full.is_symlink():
                continue
            st = full.stat()
            if skip_ids is not None and st.st_nlink > 1 and (st.st_dev, st.st_ino) in skip_ids:
                linked[rel] = skip_ids[(st.st_dev, st.st_ino)]
                continue
            files.append((rel, st.st_size))
    return files


def plan_parts(files):
    """Group files into parts of at most TARGET bytes, keeping folder order."""
    parts, cur, size = [], [], 0
    for rel, n in files:
        if n > HARD_MAX:
            sys.exit(f"{rel} is {n:,} bytes, over the 2 GiB GitHub asset limit; split it first.")
        if cur and size + n > TARGET:
            parts.append(cur)
            cur, size = [], 0
        cur.append((rel, n))
        size += n
    if cur:
        parts.append(cur)
    return parts


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for block in iter(lambda: fh.read(8 * 1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", default=str(Path(__file__).resolve().parent.parent),
                    help="the Antariksha folder (default: this script's parent folder)")
    ap.add_argument("--out", required=True, help="folder for the zip parts (needs ~as much free space as the data)")
    ap.add_argument("--version", default="v2.0.0")
    ap.add_argument("--name", default="Antariksha", help="Antariksha, android or ios")
    ap.add_argument("--link-to", help="the Antariksha folder, to skip files hard-linked from it")
    ap.add_argument("--dry-run", action="store_true", help="only print the plan")
    a = ap.parse_args(argv)

    root, out = Path(a.root).resolve(), Path(a.out).resolve()
    if out == root or root in out.parents:
        sys.exit("--out must be outside the Antariksha folder.")
    linked = {}
    skip_ids = None
    if a.link_to:
        studio = Path(a.link_to).resolve()
        skip_ids = {}
        for rel, _n in scan(studio):
            st = (studio / rel).stat()
            if st.st_nlink > 1:
                skip_ids[(st.st_dev, st.st_ino)] = rel
    files = scan(root, skip_ids, linked)
    if a.name == "Antariksha":
        core = [f for f in files if not f[0].startswith(APOD_PREFIX)]
        apod = [f for f in files if f[0].startswith(APOD_PREFIX)]
        sets = {"core": plan_parts(core), "apod": plan_parts(apod)}
    else:
        sets = {a.name: plan_parts(files)}
    if linked:
        print(f"{len(linked):,} files are hard links of Antariksha files and will be copied on restore")

    total = sum(n for _, n in files)
    print(f"root {root}\n{len(files):,} files, {total/1e9:.2f} GB")
    for kind, parts in sets.items():
        for i, p in enumerate(parts, 1):
            print(f"  {kind}-{i:02d}: {len(p):6,} files {sum(n for _, n in p)/1e9:6.2f} GB  first {p[0][0]}")
    if a.dry_run:
        return
    if not files:
        sys.exit("Nothing to pack.")
    if a.name == "Antariksha" and a.link_to:
        sys.exit("--link-to is only for the android and ios folders.")

    out.mkdir(parents=True, exist_ok=True)
    free = __import__("shutil").disk_usage(out).free
    if free < total * 1.02:
        sys.exit(f"Not enough free space in {out}: {free/1e9:.1f} GB free, {total/1e9:.1f} GB needed.")

    parts_path = out / f"Antariksha-{a.version}-parts.json"
    manifest = json.loads(parts_path.read_text(encoding="utf-8")) if parts_path.exists() else {"version": a.version, "sets": {}}
    for kind, parts in sets.items():
        entries = []
        for i, p in enumerate(parts, 1):
            name = f"Antariksha-{a.version}-{kind}-{i:02d}.zip"
            top = a.name + "/"
            dest = out / name
            tmp = dest.with_suffix(".zip.part")
            with zipfile.ZipFile(tmp, "w", allowZip64=True) as z:
                for rel, _n in p:
                    comp = zipfile.ZIP_STORED if Path(rel).suffix.lower() in STORED_EXT else zipfile.ZIP_DEFLATED
                    z.write(root / rel, top + rel, compress_type=comp, compresslevel=6)
                if linked and i == 1:
                    z.writestr(top + "LINKED_FILES.json", json.dumps(linked, indent=1))
            os.replace(tmp, dest)
            size = dest.stat().st_size
            if size >= GITHUB_LIMIT:
                sys.exit(f"{name} came out at {size:,} bytes, over 2 GiB. Lower TARGET and run again.")
            digest = sha256(dest)
            entries.append({"name": name, "bytes": size, "sha256": digest, "files": len(p)})
            print(f"wrote {name} {size/1e9:.2f} GB")
        manifest["sets"][kind] = entries
    sums = [f"{e['sha256']}  {e['name']}" for v in manifest["sets"].values() for e in v]
    (out / f"Antariksha-{a.version}-SHA256SUMS.txt").write_text("\n".join(sums) + "\n", encoding="utf-8")
    parts_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"done: {sum(len(v) for v in manifest['sets'].values())} parts in {out}")


if __name__ == "__main__":
    main()
