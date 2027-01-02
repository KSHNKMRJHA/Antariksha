#!/usr/bin/env python3
"""Build a small update release: one zip with only the files that changed since the big release.

    python tools/release_update.py v2.0.1 --out D:\\release\\v2.0.1            # from origin/main
    python tools/release_update.py v2.0.1 --out D:\\release\\v2.0.1 --dry-run  # only list the changes
    python tools/release_update.py v2.0.2 --out ... --remove docs/old.md     # also retire a file

It compares the code on GitHub with the file lists of the published zips (it reads only the lists, a
few MB) and writes, ready to upload as the assets of the new release:

  Antariksha-<ver>-update-01.zip   new and changed files. Always everything since the big release, so
                                   a new install needs the big zips and this one, never a chain.
  Antariksha-<ver>-parts.json      the big zips, which stay on their old release ("release": "v2.0.0"),
                                   then the update zip with
                                     paths  the files in it; they win over the same files in other zips
                                     old    earlier published versions of those files (size, CRC-32), so
                                            the helper can tell an old file from one the user edited
  Antariksha-<ver>-SHA256SUMS.txt
  restore_data.py                  for macOS and Linux, set to this version

The number of the release goes into the file VERSION of the zip; the Studio shows it wherever it names itself.

The releases that hold the big zips must stay online. Nothing is uploaded or changed by this script.

Left out: MANIFEST.json (the Studio's updater writes to it; the helper updates its entries), files that
belong to the repository only, and files that differ from the release only in their line endings.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import subprocess
import sys
import time
import urllib.request
import zipfile
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

REPO = "KSHNKMRJHA/Antariksha"
ROOT = "Antariksha/"
STUDIO = Path(__file__).resolve().parents[1]
REPO_ONLY = (".github/", "helper/", "tests/", "tools/tara_train/", ".gitignore", ".gitattributes", "MANIFEST.json", "DOWNLOAD_V2.md", "restore_data.py")
# Files of the v2.0.0 zips that nothing in the Studio uses. The zips stay as they are; every update lists these files as
# removed, so the helper neither fetches them nor calls them missing, and takes away copies that are still as shipped.
RETIRED = (
    "bin/.gitignore",
    "bin/ElevenLabs_2026-12-19T07_19_20_Tara - Calm & Cinematic Ad_pvc_s50_sim75_v4 (1).mp3",
    "bin/ElevenLabs_2026-12-19T07_19_20_Tara - Calm & Cinematic Ad_pvc_s50_sim75_v4.mp3",
    "bin/cosmos-film-preview-960p.mp4",
    "web/mediahub.js",
    "web/spotlight.js",
)
STORED = {".mp4", ".m4a", ".mp3", ".webm", ".jpg", ".jpeg", ".png", ".webp", ".gif", ".zip", ".gz", ".glb", ".ktx2", ".bsp"}


def get(url: str, first: int | None = None, last: int | None = None) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "antariksha-release"})
    if first is not None:
        req.add_header("Range", f"bytes={first}-{last}")
    with urllib.request.urlopen(req, timeout=60) as r:
        if first is not None and r.status != 206:
            raise OSError(f"{url} cannot be read in pieces")
        return r.read()


def asset(tag: str, name: str) -> str:
    return f"https://github.com/{REPO}/releases/download/{tag}/{name}"


class RemoteZip(io.RawIOBase):
    """Just enough of a file for zipfile to read the file list at the end of a remote zip."""

    def __init__(self, url: str, size: int):
        self.url, self.size, self.pos = url, size, 0
        self.start = max(0, size - 3_000_000)
        self.tail = get(url, self.start, size - 1)

    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.pos

    def seek(self, offset, whence=0):
        self.pos = offset + (0, self.pos, self.size)[whence]
        return self.pos

    def read(self, n=-1):
        end = self.size if n is None or n < 0 else min(self.size, self.pos + n)
        if self.pos >= end:
            return b""
        data = (self.tail[self.pos - self.start:end - self.start] if self.pos >= self.start
                else get(self.url, self.pos, end - 1))
        self.pos = end
        return data


def file_list(tag: str, part: dict) -> dict[str, dict]:
    z = zipfile.ZipFile(RemoteZip(asset(part.get("release", tag), part["name"]), part["bytes"]))
    part["packed"] = {i.filename[len(ROOT):]: i.compress_size for i in z.infolist() if not i.is_dir()}
    return {i.filename[len(ROOT):]: {"p": i.filename[len(ROOT):], "s": i.file_size, "c": i.CRC}
            for i in z.infolist() if not i.is_dir()}


def choices(ref: str, packed: dict[str, dict[str, int]], coming: str | None = None) -> list[dict]:
    """What the helper offers to leave out or add (tools/choices.json), with sizes for this release.

    packed: zip name -> file -> bytes in the zip. Files that an update zip replaces do not count in the big zips.
    coming: a branch with things this release does not have yet; what is listed only there is marked "early".
    """
    def read(path: str, ref: str) -> dict | None:
        found = git("ls-tree", "--name-only", ref, "--", path).strip()
        return json.loads(git("show", f"{ref}:{path}")) if found else None

    out = []
    for c in json.loads((STUDIO / "tools/choices.json").read_text("utf-8"))["choices"]:
        source, part = c.pop("from", None), c.pop("part", None)
        if source:
            data = read(source, ref)
            if data is None and coming:
                data, c["early"] = read(source, coming), True
            if data is None:
                continue
            c["files"] = _tara(data, part) if part else _originals(data)
        else:
            sizes = {zip_name: sum(n for f, n in files.items() if f.startswith(tuple(c["paths"]))) for zip_name, files in packed.items()}
            c["in"] = {k: v for k, v in sizes.items() if v}
            if not c["in"]:
                sys.exit(f"tools/choices.json: no file of this release is in {c['paths']}")
        out.append(c)
    return out


def _originals(index: dict) -> list[dict]:
    # ESA's own files; the copies in the data repository have the same SHA-256 and a steadier server.
    # Roman's come from NASA, a server that helpers up to 1.3.0 refuse; the Studio fetches them by itself.
    at = "https://github.com/KSHNKMRJHA/antariksha-data/releases/download/studio-webb-hubble"
    return [{"path": f"data/pictures/originals/{p['id']}.tif", "url": f"{at}/{p['id']}.tif", "bytes": p["bytes"], "sha256": p["sha256"]}
            for p in index["pictures"] if p["telescope"] != "Roman"]


def _tara(data: dict, part: str) -> list[dict]:
    want = data["parts"][part]
    files = [{"path": f"user/tara/models/{f['name']}", "url": f["url"], "bytes": f["bytes"], "sha256": f["sha256"]} for f in want["files"]]
    if "llama" in want.get("needs", []):
        llama = data["llama"]
        files.append({"path": f"user/tara/llama/{llama['build']}", "holds": "llama-server.exe", **llama["files"]["win-x64"]})
    return files


def latest_tag() -> str:
    for r in json.loads(get(f"https://api.github.com/repos/{REPO}/releases?per_page=30")):
        if not r["draft"] and not r["prerelease"] and any(a["name"].endswith("-parts.json") for a in r["assets"]):
            return r["tag_name"]
    sys.exit("No published Studio release was found.")


def git(*args: str) -> bytes:
    return subprocess.run(["git", "-C", str(STUDIO), *args], check=True, capture_output=True).stdout


def repo_files(ref: str) -> dict[str, bytes]:
    """The committed bytes, not the working copy, whose line endings depend on the PC."""
    out = {}
    for line in git("ls-tree", "-r", "-z", ref).decode("utf-8").split("\0"):
        if line:
            meta, path = line.split("\t", 1)
            mode, kind, sha = meta.split()
            if kind == "blob" and mode != "120000" and not path.startswith(REPO_ONLY) and not path.startswith("user/"):
                out[path] = sha
    feed = "".join(s + "\n" for s in out.values()).encode()
    raw = subprocess.run(["git", "-C", str(STUDIO), "cat-file", "--batch"], input=feed, check=True, capture_output=True).stdout
    pos = 0
    for path in out:
        end = raw.index(b"\n", pos)
        size = int(raw[pos:end].split()[2])
        out[path] = raw[end + 1:end + 1 + size]
        pos = end + size + 2
    return out


def _packed(parts: list[dict]) -> dict[str, dict[str, int]]:
    newer = {f for p in parts for f in p.get("paths", [])}
    return {p["name"]: {f: n for f, n in p.pop("packed").items() if "paths" in p or f not in newer} for p in parts}


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("version", help="tag of the new release, such as v2.0.1")
    ap.add_argument("--out")
    ap.add_argument("--ref", default="origin/main", help="git commit to ship (default: origin/main; run git fetch first)")
    ap.add_argument("--base", help="release to build on (default: the latest published one)")
    ap.add_argument("--remove", action="append", default=[], metavar="PATH", help="file of the big zips to retire")
    ap.add_argument("--window", metavar="FILE", help="Antariksha.exe, built by the workflow from helper/studio; left out, the one of the release before stays")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--choices", metavar="FILE", help="only write the list of choices for the published release --base")
    ap.add_argument("--coming", metavar="REF", help="with --choices: also list what only this branch has, marked as early")
    a = ap.parse_args(argv)
    if not re.fullmatch(r"v\d+\.\d+\.\d+", a.version):
        ap.error("the version must look like v2.0.1")

    if not a.out and not a.choices:
        ap.error("--out is needed")

    base = a.base or latest_tag()
    prev = json.loads(get(asset(base, f"Antariksha-{base}-parts.json")))
    core = prev["sets"]["core"]
    if a.choices:       # for the helper itself: the choices of a release that does not list them
        with ThreadPoolExecutor(6) as pool:
            list(pool.map(lambda p: file_list(base, p), core))
        text = json.dumps(choices(a.ref, _packed(core), a.coming), indent=1, ensure_ascii=False) + "\n"
        Path(a.choices).write_text(text, encoding="utf-8", newline="\n")
        return
    with ThreadPoolExecutor(6) as pool:
        lists = list(pool.map(lambda p: file_list(base, p), core))
    shipped: dict[str, dict] = {}       # what the big zips hold
    history: dict[str, list] = {}       # every published version of a file
    for part, files in zip(core, lists):
        for entry in part.get("old", []):
            history.setdefault(entry["p"], []).append(entry)
        for path, entry in files.items():
            history.setdefault(path, []).append(entry)
            if "paths" not in part:
                shipped[path] = entry
    removed = {e["p"]: e for e in prev.get("removed", [])}
    for path in a.remove:
        if path not in shipped:
            sys.exit(f"--remove {path}: the big zips have no such file.")
    retired = sorted({*a.remove, *(p for p in RETIRED if p in shipped)} - set(removed))
    for path in retired:
        removed[path] = shipped[path]

    update: dict[str, bytes] = {}
    endings = 0
    for path, data in repo_files(a.ref).items():
        was = shipped.get(path)
        if path in removed:
            continue
        if was and (was["s"], was["c"]) == (len(data), zlib.crc32(data)):
            continue
        if was and b"\0" not in data:
            crlf = data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
            if (was["s"], was["c"]) == (len(crlf), zlib.crc32(crlf)):
                endings += 1
                continue
        if path.endswith((".bat", ".cmd")):     # cmd.exe needs CRLF
            data = data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
        update[path] = data
    if a.window:
        program = Path(a.window).read_bytes()
        if program[:2] != b"MZ":
            sys.exit(f"{a.window} is not a Windows program.")
        update["Antariksha.exe"] = program
    elif "Antariksha.exe" in history:
        sys.exit("The last release has Antariksha.exe. Name it with --window, or this update would leave it out.")
    if not update and not retired:
        sys.exit(f"Nothing changed since {base}.")
    # The one place that names the version (engine/version.py): window title, brand, Settings and About page read it.
    update["VERSION"] = f"{a.version.removeprefix('v')}\n".encode()

    for path in sorted(update):
        print(f"  {'changed' if path in shipped else 'new    '}  {len(update[path]):>10,}  {path}")
    for path in retired:
        print(f"  removed               {path}")
    print(f"{len(update)} files, {sum(map(len, update.values())) / 1e6:.1f} MB "
          f"({endings} files differ only in line endings and were left out)")
    if a.dry_run:
        return

    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    name = f"Antariksha-{a.version}-update-01.zip"
    # Date the files by their commit: the same input still gives the same zip, and an updated file is
    # never older than the one it replaces (the Studio's window tells old from new files by date).
    dated = time.gmtime(int(git("log", "-1", "--format=%ct", a.ref)))[:6]
    with zipfile.ZipFile(out / name, "w") as z:
        for path in sorted(update):
            info = zipfile.ZipInfo(ROOT + path, dated)
            info.external_attr = (0o755 if path.endswith((".sh", ".command")) else 0o644) << 16
            info.compress_type = zipfile.ZIP_STORED if Path(path).suffix.lower() in STORED else zipfile.ZIP_DEFLATED
            z.writestr(info, update[path])
    blob = (out / name).read_bytes()
    old = []
    for path in sorted(update):
        now = (len(update[path]), zlib.crc32(update[path]))
        seen = {(e["s"], e["c"]) for e in history.get(path, [])} - {now}
        old += [{"p": path, "s": s, "c": c} for s, c in sorted(seen)]

    sets = {kind: [{**{k: v for k, v in p.items() if k != "packed"}, "release": p.get("release", base)} for p in parts if "paths" not in p]
            for kind, parts in prev["sets"].items()}
    sets["core"].append({"name": name, "bytes": len(blob), "sha256": hashlib.sha256(blob).hexdigest(),
                         "files": len(update), "paths": sorted(update), "old": old})
    with zipfile.ZipFile(out / name) as z:
        packed = {i.filename[len(ROOT):]: i.compress_size for i in z.infolist()}
    parts = [{"name": p["name"], "packed": p["packed"]} for p in core if "paths" not in p]
    parts.append({"name": name, "packed": packed, "paths": sorted(update)})
    parts_name = f"Antariksha-{a.version}-parts.json"
    manifest = {"version": a.version, "sets": sets, "removed": sorted(removed.values(), key=lambda e: e["p"]),
                "choices": choices(a.ref, _packed(parts))}
    (out / parts_name).write_text(json.dumps(manifest, indent=1), encoding="utf-8", newline="\n")
    script = git("show", f"{a.ref}:restore_data.py").decode("utf-8").replace("\r\n", "\n")
    script, n = re.subn(r'(?m)^DEFAULT_VERSION = .*$', f'DEFAULT_VERSION = "{a.version}"', script)
    if n != 1 or 'p.get("release"' not in script:
        sys.exit(f"restore_data.py in {a.ref} does not understand update releases; merge the new one first.")
    (out / "restore_data.py").write_text(script, encoding="utf-8", newline="\n")
    sums = [f"{p['sha256']}  {p['name']}" for k in sets.values() for p in k]
    sums += [f"{hashlib.sha256((out / f).read_bytes()).hexdigest()}  {f}" for f in (parts_name, "restore_data.py")]
    (out / f"Antariksha-{a.version}-SHA256SUMS.txt").write_text("\n".join(sums) + "\n", encoding="utf-8", newline="\n")
    import sign
    if sign.keys():
        if sign.SECRET.is_file():
            sign.sign_file(out / parts_name)
            print(f"\nSigned {parts_name}. If this release carries AntarikshaHelper.exe, sign it too: python tools/sign.py sign AntarikshaHelper.exe")
        else:
            print(f"\nNOT SIGNED, and every Studio with the key will refuse it. On the PC with the key: python tools/sign.py sign {out / parts_name}")
    print(f"\nWrote {out}. Upload its files to a draft release {a.version}, check it, then publish it as Latest.")


if __name__ == "__main__":
    main()
