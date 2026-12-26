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
    "mangalyaan": ("-3", SUN, [("2013-11-05 09:55", "2013-12-05", "10m"), ("2013-12-05", "2022-04-01", "2h"),
                               ("2014-09-22", "2014-10-08", "5m"), ("2013-11-05 09:55", "2013-12-02", "2m")]),
    "chandrayaan2": ("-152", EARTH, [("2019-07-22 09:32", "2019-09-07 00:00", "2m")]),
    "chandrayaan3": ("-158", EARTH, [("2023-07-14 09:26", "2023-08-23 12:33", "2m")]),
    "aditya": ("-156", EARTH, [("2023-09-02 07:26", "2023-09-20", "2m"), ("2023-09-20", "2027-03-23", "2h")]),
    "hayabusa2": ("-37", SUN, [("2014-12-03 06:30", "2027-03-05", "2h"), ("2014-12-03 06:30", "2014-12-06", "10m"),
                              ("2015-12-01", "2015-12-06", "10m"), ("2020-12-04", "2020-12-07", "5m")]),
    "akatsuki": ("-5", SUN, [("2010-05-21 00:54", "2024-04-26", "2h"), ("2010-05-21 00:54", "2010-05-24", "10m"),
                            ("2010-12-05", "2010-12-09", "5m"), ("2015-12-05", "2016-01-10", "10m")]),
    "slim": ("-240", EARTH, [("2023-09-07 00:33", "2024-01-19 15:21", "3m")]),
    "danuri": ("-155", EARTH, [("2022-08-04 23:52", "2022-12-31", "3m")]),
    "hope": ("-62", SUN, [("2020-07-19 23:08", "2026-04-15", "1h"), ("2020-07-19 23:08", "2020-07-22", "10m"), ("2021-02-08", "2021-02-24", "10m")]),
    "tianwen1": ("-9901491", SUN, [("2020-07-23 12:00", "2021-02-10 11:00", "1h")]),
    # flown paths; the kernels in missions/ hold the plans from before the launch for most of the way
    "dawn": ("-203", SUN, [("2007-09-27 13:30", "2018-11-01", "4h"), ("2009-02-16", "2009-02-20", "10m")]),
    "osirisrex": ("-64", SUN, [("2016-09-08 23:10", "2027-12-31", "2h"), ("2016-09-08 23:10", "2016-09-11", "10m"),
                               ("2017-09-21", "2017-09-25", "10m"), ("2023-09-22", "2023-09-26", "5m")]),
    # Hera's file ends on 2027-01-13 and is a prediction after 2026-11-01: fetch it again when JPL has a longer one
    "hera": ("-91", SUN, [("2024-10-07 16:09", "2024-10-20", "10m"), ("2024-10-20", "2027-01-13", "1h"), ("2025-03-10", "2025-03-15", "10m")]),
    # Mars Express: 23 years round Mars. The whole way in 6-hour rows, and each step of the guide closely
    "marsexpress": ("-41", SUN, [("2003-06-02 19:14", "2032-12-31", "6h"), ("2003-06-02 19:14", "2003-06-05", "10m"),
                                 ("2003-12-19", "2004-02-05", "5m"), ("2013-12-29", "2013-12-30", "1m"),
                                 ("2026-12-01", "2026-12-04", "2m")]),
    "euclid": ("-680", EARTH, [("2023-07-01 15:54", "2023-07-29", "10m"), ("2023-07-29", "2031-10-05", "3h")]),
    "target-phobos": ("401", SUN, [("2013-12-29", "2013-12-30", "1m")]),       # Mars Express passed it that day
    "herascene": ("-91", DIDYMOS, [("2026-10-20", "2027-01-13", "10m")]),
    "didymos": ("20065803", SUN, [("2021-11-25", "2027-01-13", "6h")]),
    "didymosbody": ("920065803", DIDYMOS, [("2026-10-20", "2027-01-13", "10m")]),
    "dimorphos": ("120065803", DIDYMOS, [("2026-10-20", "2027-01-13", "10m")]),
}

# Ceres, Vesta, the far dwarf planets and Halley: position and speed for the whole range of the atlas (engine/smallbodies.py)
BODIES = {"ceres": ("DES=20000001;", "10d"), "vesta": ("DES=20000004;", "10d"), "halley": ("DES=1P;CAP;", "4d"),
          **{name: (f"DES={ident};", "60d") for name, ident in (("orcus", 20090482), ("haumea", 20136108), ("quaoar", 20050000), ("makemake", 20136472),
                                                                 ("gonggong", 20225088), ("eris", 20136199), ("sedna", 20090377))}}
for _name, (_ident, _step) in BODIES.items():
    PATHS[f"body-{_name}"] = (_ident, SUN, [("1849-12-01", "2150-03-01", _step)])


# The small bodies that missions flew to: where they were while the craft was on its way (engine/guide.py)
TARGETS = {"ryugu": ("DES=20162173;", "2014-12-01", "2020-12-10"), "torifune": ("DES=20098943;", "2020-12-01", "2027-03-05"),
           "bennu": ("DES=20101955;", "2016-09-01", "2023-10-01"), "churyumov": ("DES=67P;CAP;", "2004-03-01", "2016-10-05"),
           "arrokoth": ("DES=20486958;", "2006-01-15", "2019-02-01")}
for _name, (_ident, _start, _stop) in TARGETS.items():
    PATHS[f"target-{_name}"] = (_ident, SUN, [(_start, _stop, "4d")])


def query(ident: str, center: str, start: str, stop: str, step: str, table: str = "1") -> bytes:
    q = {"format": "text", "COMMAND": f"'{ident}'", "OBJ_DATA": "'YES'", "MAKE_EPHEM": "'YES'", "EPHEM_TYPE": "'VECTORS'",
         "CENTER": f"'{center}'", "START_TIME": f"'{start}'", "STOP_TIME": f"'{stop}'", "STEP_SIZE": f"'{step}'",
         "REF_PLANE": "'ECLIPTIC'", "REF_SYSTEM": "'ICRF'", "OUT_UNITS": "'KM-S'", "VEC_TABLE": f"'{table}'", "CSV_FORMAT": "'YES'"}
    with urllib.request.urlopen(API + urllib.parse.urlencode(q), timeout=300) as r:
        raw = r.read()
    if b"$$SOE" not in raw or b"$$EOE" not in raw:
        raise SystemExit(f"Horizons did not answer with a full table for {ident}:\n{raw[-900:].decode('utf-8', 'replace')}")
    return raw


def fetch(name: str) -> None:
    ident, center, spans = PATHS[name]
    OUT.mkdir(parents=True, exist_ok=True)
    for n, span in enumerate(spans, 1):
        raw = query(ident, center, *span, table="2" if name.startswith("body-") else "1")
        path = OUT / f"{name}-{n}.txt.gz"
        path.write_bytes(gzip.compress(raw, 9, mtime=0))
        rows = raw.split(b"$$SOE")[1].split(b"$$EOE")[0].count(b"\n") - 1
        print(f"{path.name}: {rows} positions, {len(raw) / 1e6:.1f} MB, {path.stat().st_size / 1e6:.1f} MB zipped", flush=True)
        time.sleep(1)


if __name__ == "__main__":
    for mission in sys.argv[1:] or PATHS:
        fetch(mission)
