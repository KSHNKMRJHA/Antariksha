"""Names on other worlds: the official IAU gazetteer, and NASA's full-size maps of the Moon.

data/names/<world>.zip are the gazetteer's own files (USGS Astrogeology, shapefiles of the centre
points); the attribute table (.dbf) is read directly from the zip. Only the zip compression differs
from the downloads.

The maps of the Moon (NASA's Scientific Visualization Studio, CGI Moon Kit) are read in pieces, byte
for byte as NASA serves them. A piece comes from data/moonmap/ when the whole file was downloaded
(Updates panel), else from user/cache/moonmap, else from NASA, and is then kept in the cache.
"""
from __future__ import annotations

import re
import struct
import threading
import unicodedata
import urllib.error
import urllib.request
import zipfile
from functools import lru_cache
from pathlib import Path

MOON_KIT = "https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004700/a004720/"
# name: size in bytes
MOON_FILES = {
    "lroc_color_poles.tif": 518090428,      # colour, 27360 x 13680
    "lroc_color_poles_4k.tif": 13095388,    # the same map as NASA reduced it, 4096 x 2048
    "ldem_64_uint.tif": 530934146,          # heights, 23040 x 11520
    "ldem_16_uint.tif": 33201026,           # heights, 5760 x 2880
}
MAX_PIECE = 40 << 20

_names_dir: Path | None = None
_map_dir: Path | None = None
_cache_dir: Path | None = None
_locks: dict[str, threading.Lock] = {}
_locks_guard = threading.Lock()
_online = threading.Semaphore(4)


def configure(data_dir: Path, cache_dir: Path) -> None:
    global _names_dir, _map_dir, _cache_dir
    _names_dir, _map_dir, _cache_dir = data_dir / "names", data_dir / "moonmap", Path(cache_dir) / "moonmap"


# ── names ─────────────────────────────────────────────────────────────────
def _table(path: Path):
    """The rows of the attribute table (dBASE III) as dicts of text."""
    with zipfile.ZipFile(path) as z:
        raw = z.read(next(n for n in z.namelist() if n.endswith(".dbf")))
    count, start, width = struct.unpack("<IHH", raw[4:12])
    columns, at, offset = [], 32, 1
    while raw[at] != 13:
        name = raw[at:at + 11].split(b"\0")[0].decode("ascii")
        columns.append((name, offset, raw[at + 16]))
        offset += raw[at + 16]
        at += 32
    for i in range(count):
        row = raw[start + i * width:start + (i + 1) * width]
        if row[:1] != b"*":
            yield {n: row[a:a + size].decode("utf-8", "replace").strip() for n, a, size in columns}


def _plain(text: str) -> str:
    text = unicodedata.normalize("NFKD", text.replace("’", "'").replace("ʻ", "'"))
    return "".join(c for c in text if not unicodedata.combining(c)).casefold()


def _year(text: str) -> int | None:
    found = re.match(r"(\d{4})", text)
    return int(found[1]) if found else None


@lru_cache(maxsize=64)
def names(world: str) -> list[dict]:
    path = _names_dir / f"{world}.zip"
    if not re.fullmatch(r"[a-z]+", world) or not path.is_file():
        return []
    out = []
    for row in _table(path):
        try:
            lat, lon = float(row["center_lat"]), float(row["center_lon"])
        except ValueError:
            continue
        kind = row["type"].split(",")[0]
        out.append({
            "name": row["name"] or row["clean_name"], "plain": _plain(row["clean_name"] or row["name"]),
            "lat": round(lat, 5), "lon": round((lon + 180) % 360 - 180, 5),
            "km": round(float(row["diameter"] or 0), 3), "type": kind, "origin": row["origin"],
            "year": _year(row["approvaldt"]), "link": row["link"].replace("http://", "https://"),
        })
    out.sort(key=lambda n: -n["km"])
    return out


@lru_cache(maxsize=1)
def name_counts() -> dict[str, int]:
    return {p.stem: len(names(p.stem)) for p in sorted(_names_dir.glob("*.zip"))} if _names_dir.is_dir() else {}


def search(query: str, limit: int = 60) -> list[dict]:
    """Names on every world: whole name first, then beginnings, then anywhere in it; larger ones first."""
    q = _plain(query.strip())
    if not q:
        return []
    hits = []
    for world in name_counts():
        for i, n in enumerate(names(world)):
            at = n["plain"].find(q)
            if at < 0:
                continue
            rank = 0 if n["plain"] == q else 1 if at == 0 else 2 if not n["plain"][at - 1].isalnum() else 3
            hits.append((rank, -n["km"], world, i))
    hits.sort()
    return [{"world": w, "index": i, **{k: names(w)[i][k] for k in ("name", "lat", "lon", "km", "type")}}
            for _, _, w, i in hits[:limit]]


# ── the Moon's maps ───────────────────────────────────────────────────────
def moon_state() -> dict:
    files = {n: (_map_dir / n).is_file() and (_map_dir / n).stat().st_size == size for n, size in MOON_FILES.items()}
    return {"files": files, "complete": all(files[n] for n in ("lroc_color_poles.tif", "ldem_64_uint.tif")),
            "bytes": MOON_FILES["lroc_color_poles.tif"] + MOON_FILES["ldem_64_uint.tif"]}


def moon_piece(name: str, start: int, length: int) -> tuple[bytes | None, str | None]:
    """Bytes of one of NASA's files, and why they could not be had."""
    size = MOON_FILES.get(name)
    if size is None or start < 0 or not 0 < length <= MAX_PIECE or start + length > size:
        return None, "No such piece."
    whole = _map_dir / name
    if whole.is_file() and whole.stat().st_size == size:
        with whole.open("rb") as f:
            f.seek(start)
            return f.read(length), None
    kept = _cache_dir / name / f"{start}-{length}.bin"
    with _locks_guard:
        lock = _locks.setdefault(str(kept), threading.Lock())
    with lock:
        if kept.is_file() and kept.stat().st_size == length:
            return kept.read_bytes(), None
        try:
            request = urllib.request.Request(MOON_KIT + name, headers={
                "User-Agent": "Antariksha-Studio", "Range": f"bytes={start}-{start + length - 1}"})
            with _online, urllib.request.urlopen(request, timeout=60) as reply:
                if reply.status != 206 or not reply.headers.get("Content-Range", "").endswith(f"/{size}"):
                    return None, "NASA's file has changed. An update of the Studio is needed for the sharp map."
                data = reply.read()
        except urllib.error.HTTPError as exc:
            return None, f"NASA's server answered with error {exc.code}."
        except OSError:
            return None, "NASA's server could not be reached. Check the internet connection."
        if len(data) != length:
            return None, "The connection was cut."
        kept.parent.mkdir(parents=True, exist_ok=True)
        part = kept.with_suffix(".part")
        part.write_bytes(data)
        part.replace(kept)
        return data, None
