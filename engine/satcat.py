"""Who owns which satellite: CelesTrak's satellite catalogue (SATCAT) joined to the orbits by NORAD number.

Two raw files, exactly as CelesTrak serves them, are used:
  active   every active satellite (GP orbital elements, the same CSV as the other orbit groups)
  satcat   the catalogue: owner code, launch date and status of every object ever tracked
They ship compressed in data/satellites/ and can be refreshed from the Updates panel, which writes plain
CSV files to data/satellites/current/. The newer of the two copies is used.
data/satellites/psatcat.tsv.gz is the payload table of Jonathan McDowell's General Catalog of Artificial
Space Objects, unchanged (CC BY 4.0): what each satellite is for and who uses it.
data/satellites/owners.json turns the 130 owner codes into countries and organisations.
"""

from __future__ import annotations

import csv
import gzip
import io
import json
import os
import threading
from pathlib import Path

NOT_GIVEN = "none"
_KEPT_FORM = 1         # raise it when a kept table below changes its form or its meaning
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
_kept: Path | None = None


def configure(cache_dir: Path) -> None:
    """Where ready-made copies of the tables are kept. The raw files themselves are only ever read."""
    global _kept
    _kept = Path(cache_dir) / "satellites"


def _ready(name: str, mark: tuple, pack, unpack, build):
    """The table from its ready-made copy; built from the raw files, and kept, if they have changed since."""
    path = _kept / f"{name}.json" if _kept else None
    seal = json.loads(json.dumps([_KEPT_FORM, mark]))
    if path:
        try:
            kept = json.loads(path.read_bytes())
            if kept["seal"] == seal:
                return unpack(kept["table"])
        except (OSError, ValueError, KeyError, TypeError, IndexError):
            pass
    value = build()
    if path and value:
        part = None
        try:
            table = pack(value)
            if table is not None and unpack(table) == value:     # kept only if it gives back exactly the same
                path.parent.mkdir(parents=True, exist_ok=True)
                part = path.with_name(f"{name}.{os.getpid()}.{threading.get_ident()}.part")
                part.write_text(json.dumps({"seal": seal, "table": table}, ensure_ascii=False), encoding="utf-8")
                part.replace(path)
        except (OSError, TypeError, ValueError, KeyError, AttributeError):
            if part:
                part.unlink(missing_ok=True)
    return value


def _pack_rows(rows: list[dict]) -> dict | None:
    fields = list(rows[0])
    if any(list(row) != fields for row in rows):
        return None
    return {"fields": fields, "columns": [[row[f] for row in rows] for f in fields]}


def _unpack_rows(table: dict) -> list[dict]:
    return [dict(zip(table["fields"], row)) for row in zip(*table["columns"], strict=True)]


def _pack_catalogue(found: dict[str, dict]) -> dict:
    owners = {key: i for i, key in enumerate(dict.fromkeys((v["places"], v["owner"]) for v in found.values()))}
    return {"owners": list(owners), "number": list(found), "owner": [owners[v["places"], v["owner"]] for v in found.values()],
            "launched": [v["launched"] for v in found.values()], "status": [v["status"] for v in found.values()]}


def _unpack_catalogue(table: dict) -> dict[str, dict]:
    owners = [(tuple(places), owner) for places, owner in table["owners"]]
    return {number: {"places": owners[i][0], "owner": owners[i][1], "launched": launched, "status": status}
            for number, i, launched, status in zip(table["number"], table["owner"], table["launched"], table["status"], strict=True)}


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


def stamp_of(path: Path) -> tuple:
    return (str(path), path.stat().st_mtime_ns, path.stat().st_size) if path.is_file() else ()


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
    return _ready("active", stamp(folder, "active"), _pack_rows, _unpack_rows, lambda: _newest(
        folder, "active", lambda rows: sorted(r["EPOCH"] for r in rows)[len(rows) // 2]))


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

    mark = (stamp(folder, "satcat"), stamp_of(folder / "owners.json"))
    return _cached("satcat", (stamp(folder, "satcat"), id(table)),
                   lambda: _ready("catalogue", mark, _pack_catalogue, _unpack_catalogue, build))


# What a satellite is for: the first word of its category in the payload table.
PURPOSES = {
    "COM": "com", "NAV": "nav", "IMG": "img", "IMG-R": "img", "MET": "met", "MET-RO": "met", "EOSCI": "sci",
    "SCI": "sci", "AST": "sci", "GEOD": "sci", "MGRAV": "sci", "BIO": "sci", "PLAN": "sci", "SIG": "sig", "EW": "sig",
    "SS": "crew", "TECH": "tech", "CAL": "tech", "TARG": "tech", "EDU": "tech",
}
USERS = {"A": "amateur", "B": "business", "C": "civil", "D": "defence"}
# Series launched too recently for the table, or listed there without a number yet.
SERIES = {"STARLINK": "com", "ONEWEB": "com", "KUIPER": "com", "QIANFAN": "com", "HULIANWANG": "com"}


def purposes(folder: Path) -> dict[str, tuple[str, str]]:
    """NORAD number -> purpose and kind of user."""
    path = folder / "psatcat.tsv.gz"
    mark = (path.stat().st_mtime_ns,) if path.is_file() else ()

    def build():
        found = {}
        try:
            lines = _read(path).splitlines()
        except (OSError, EOFError, ValueError):
            return found
        columns = lines[0].lstrip("#").split("\t")
        number, kind, use = columns.index("JCAT"), columns.index("Class"), columns.index("Category")
        for line in lines[1:]:
            cells = line.split("\t")
            if len(cells) <= use or not cells[number].startswith("S") or not cells[number][1:].strip().isdigit():
                continue
            first = cells[use].strip().split("/")[0].rstrip("?*")
            found[str(int(cells[number][1:]))] = (
                PURPOSES.get(first, ""),
                USERS.get(cells[kind].strip()[:1], ""),
            )
        return found

    return _cached("psatcat", mark, lambda: _ready(
        "purposes", stamp_of(path), lambda t: [list(t), *map(list, zip(*t.values()))],
        lambda t: dict(zip(t[0], zip(t[1], t[2], strict=True), strict=True)), build))


def purpose_of(table: dict, number: str, name: str) -> tuple[str, str]:
    use, user = table.get(number.lstrip("0"), ("", ""))
    series = SERIES.get(name.upper().split("-")[0].split(" ")[0], "")
    return use or series, user or ("business" if series == "com" else "")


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
