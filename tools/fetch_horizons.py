"""Download spacecraft paths from NASA/JPL Horizons for missions that have no SPICE kernels here.

    python tools/fetch_horizons.py                  # all missions -> data/horizons/
    python tools/fetch_horizons.py mangalyaan       # only this one

Each file is the answer of Horizons, byte for byte, only gzipped. Nothing is thinned or rounded;
engine/missions.py picks the points to draw. JPL allows one request at a time, so nothing here
runs in parallel.
"""
from __future__ import annotations

import gzip
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

API = "https://ssd.jpl.nasa.gov/api/horizons.api?"
OUT = Path(__file__).resolve().parents[1] / "data" / "horizons"
EARTH, SUN, DIDYMOS = "500@399", "500@10", "500@20065803"      # Didymos: the point its two bodies turn around

# mission id -> Horizons id, centre, [(start, stop, step)] in TDB; one file per span
PATHS = {
    "mangalyaan": ("-3", SUN, [("2013-11-05 09:55", "2013-12-05", "10m"), ("2013-12-05", "2022-04-01", "2h")]),
    "chandrayaan2": ("-152", EARTH, [("2019-07-22 09:32", "2019-09-07 00:00", "2m")]),
    "chandrayaan3": ("-158", EARTH, [("2023-07-14 09:26", "2023-08-23 12:33", "2m")]),
    "aditya": ("-156", EARTH, [("2023-09-02 07:26", "2023-09-20", "2m"), ("2023-09-20", "2027-03-23", "2h")]),
    "hayabusa2": ("-37", SUN, [("2014-12-03 06:30", "2027-03-05", "2h")]),
    "akatsuki": ("-5", SUN, [("2010-05-21 00:54", "2024-04-26", "2h")]),
    "slim": ("-240", EARTH, [("2023-09-07 00:33", "2024-01-19 15:21", "3m")]),
    "danuri": ("-155", EARTH, [("2022-08-04 23:52", "2022-12-31", "3m")]),
    "hope": ("-62", SUN, [("2020-07-19 23:08", "2026-04-15", "1h")]),
    "tianwen1": ("-9901491", SUN, [("2020-07-23 12:00", "2021-02-10 11:00", "1h")]),
    # Hera's file ends on 2027-01-13 and is a prediction after 2026-11-01: fetch it again when JPL has a longer one
    "hera": ("-91", SUN, [("2024-10-07 16:09", "2024-10-20", "10m"), ("2024-10-20", "2027-01-13", "1h")]),
    "herascene": ("-91", DIDYMOS, [("2026-10-20", "2027-01-13", "10m")]),
    "didymos": ("20065803", SUN, [("2021-11-25", "2027-01-13", "6h")]),
    "didymosbody": ("920065803", DIDYMOS, [("2026-10-20", "2027-01-13", "10m")]),
    "dimorphos": ("120065803", DIDYMOS, [("2026-10-20", "2027-01-13", "10m")]),
}


def query(ident: str, center: str, start: str, stop: str, step: str) -> bytes:
    q = {"format": "text", "COMMAND": f"'{ident}'", "OBJ_DATA": "'YES'", "MAKE_EPHEM": "'YES'", "EPHEM_TYPE": "'VECTORS'",
         "CENTER": f"'{center}'", "START_TIME": f"'{start}'", "STOP_TIME": f"'{stop}'", "STEP_SIZE": f"'{step}'",
         "REF_PLANE": "'ECLIPTIC'", "REF_SYSTEM": "'ICRF'", "OUT_UNITS": "'KM-S'", "VEC_TABLE": "'1'", "CSV_FORMAT": "'YES'"}
    with urllib.request.urlopen(API + urllib.parse.urlencode(q), timeout=300) as r:
        raw = r.read()
    if b"$$SOE" not in raw or b"$$EOE" not in raw:
        raise SystemExit(f"Horizons did not answer with a full table for {ident}:\n{raw[-900:].decode('utf-8', 'replace')}")
    return raw


def fetch(name: str) -> None:
    ident, center, spans = PATHS[name]
    OUT.mkdir(parents=True, exist_ok=True)
    for n, span in enumerate(spans, 1):
        raw = query(ident, center, *span)
        path = OUT / f"{name}-{n}.txt.gz"
        path.write_bytes(gzip.compress(raw, 9, mtime=0))
        rows = raw.split(b"$$SOE")[1].split(b"$$EOE")[0].count(b"\n") - 1
        print(f"{path.name}: {rows} positions, {len(raw) / 1e6:.1f} MB, {path.stat().st_size / 1e6:.1f} MB zipped", flush=True)
        time.sleep(1)


if __name__ == "__main__":
    for mission in sys.argv[1:] or PATHS:
        fetch(mission)
