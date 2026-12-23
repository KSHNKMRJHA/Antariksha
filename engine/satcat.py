"""Who owns which satellite: CelesTrak's satellite catalogue (SATCAT) joined to the orbits by NORAD number.

Two raw files, exactly as CelesTrak serves them, are used:
  active   every active satellite (GP orbital elements, the same CSV as the other orbit groups)
  satcat   the catalogue: owner code, launch date and status of every object ever tracked
They ship compressed in data/satellites/ and can be refreshed from the Updates panel, which writes plain
CSV files to data/satellites/current/. The newer of the two copies is used.
data/satellites/owners.json turns the 130 owner codes into countries and organisations.
"""

from __future__ import annotations

import csv
import gzip
import io
import json
import threading
from pathlib import Path

NOT_GIVEN = "none"
NOT_GIVEN_NAME = "Country not given"
STATUS = {
    "+": "Operational",
    "P": "Partly operational",
    "B": "Backup",
    "S": "Spare",
    "X": "Extended mission",
    "-": "Not operational",
    "D": "Decayed",
}
_LOCK = threading.Lock()
_CACHE: dict[str, tuple] = {}


def _files(folder: Path, name: str) -> list[Path]:
    return [
        path
        for path in (folder / "current" / f"{name}.csv", folder / f"{name}.csv.gz")
        if path.is_file()
    ]


def _read(path: Path) -> str:
    raw = path.read_bytes()
    if path.suffix == ".gz":
        raw = gzip.decompress(raw)
    return raw.decode("utf-8-sig", errors="replace")


def _rows(path: Path) -> list[dict]:
    return list(csv.DictReader(io.StringIO(_read(path), newline="")))


def _newest(folder: Path, name: str, measure) -> list[dict]:
    """Rows of the copy with the highest measure; a damaged copy counts as absent."""
    best, best_value = [], None
    for path in _files(folder, name):
        try:
            rows = _rows(path)
            value = measure(rows)
        except (OSError, EOFError, ValueError, KeyError, csv.Error):
            continue
        if best_value is None or value > best_value:
            best, best_value = rows, value
    return best


def stamp(folder: Path, name: str) -> tuple:
    """Changes whenever one of the copies does."""
    return tuple((str(p), p.stat().st_mtime_ns, p.stat().st_size) for p in _files(folder, name))


def _cached(key: str, mark: tuple, build):
    with _LOCK:
        hit = _CACHE.get(key)
        if hit and hit[0] == mark:
            return hit[1]
        value = build()
        _CACHE[key] = (mark, value)
        return value


def active_rows(folder: Path) -> list[dict]:
    # Compared by the middle epoch: some elements are predictions dated a day or two ahead.
    return _newest(folder, "active", lambda rows: sorted(r["EPOCH"] for r in rows)[len(rows) // 2])


def owner_table(folder: Path) -> dict:
    path = folder / "owners.json"
    mark = (path.stat().st_mtime_ns,) if path.is_file() else ()

    def build():
        empty = {"countries": {}, "organisations": {}, "owners": {}}
        try:
            return {**empty, **json.loads(path.read_text(encoding="utf-8"))}
        except (OSError, ValueError):
            return empty

    return _cached("owners", mark, build)


def catalogue(folder: Path) -> dict[str, dict]:
    """NORAD number -> places (ids), owner text, launch date and status."""
    table = owner_table(folder)
    names = {**table["countries"], **table["organisations"]}

    def build():
        rows = _newest(folder, "satcat", len)
        found = {}
        for row in rows:
            number = (row.get("NORAD_CAT_ID") or "").strip()
            if not number:
                continue
            places = tuple(table["owners"].get(row.get("OWNER") or "", ()))
            found[number] = {
                "places": places,
                "owner": " and ".join(names[p] for p in places if p in names),
                "launched": row.get("LAUNCH_DATE") or "",
                "status": STATUS.get(row.get("OPS_STATUS_CODE") or "", ""),
            }
        return found

    return _cached("satcat", (stamp(folder, "satcat"), id(table)), build)


def place_list(folder: Path, counts: dict[str, int]) -> list[dict]:
    """The entries of the country menu, most satellites first."""
    table = owner_table(folder)
    entries = []
    for place, count in counts.items():
        if place in table["countries"]:
            kind, name = "country", table["countries"][place]
        elif place in table["organisations"]:
            kind, name = "organisation", table["organisations"][place]
        else:
            kind, name = "none", NOT_GIVEN_NAME
        entries.append({"id": place, "name": name, "kind": kind, "count": count})
    return sorted(entries, key=lambda e: (-e["count"], e["name"]))
