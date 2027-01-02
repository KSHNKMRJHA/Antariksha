"""Spacecraft missions for Antariksha Studio: trajectories and 3D models.

Data comes from ``tools/fetch_missions.py`` (OpenSpace sync server, original
bytes) into ``claude/missions/``:

* SPK kernels (.bsp) are loaded into the same SPICE pool as DE430 (DE430 is
  re-asserted last, so planets keep DE430 exactly). Each mission's trajectory is
  sampled heliocentric in J2000-ecliptic AU across its full kernel coverage,
  with adaptive density around planetary flybys.
* JPL Horizons tables (.hrz) cover spans with no SPK (Voyager, Pioneer and
  New Horizons beyond their kernels, plus the interstellar objects), and the
  missions of India, Japan, Korea, the UAE and China (``data/horizons/``).
* 3D models (GLB/FBX/OBJ+MTL) are added to the 3D Models gallery.
"""

from __future__ import annotations

import gzip
import heapq
import math
import re
import threading
from datetime import datetime
from functools import lru_cache
from pathlib import Path

import atlas_core as core
import moons

try:
    import numpy as np
except ImportError:
    np = None

MISSIONS_ROOT = Path(__file__).resolve().parents[1] / "missions"
HORIZONS_ROOT = Path(__file__).resolve().parents[1] / "data" / "horizons"   # tools/fetch_horizons.py
KM_PER_AU = 149597870.7
# Models that come with the Studio itself (tools/convert_nasa_models.py). NASA's 3D collection is free of copyright.
OWN_MODELS = Path(__file__).resolve().parents[1] / "data" / "models"
NASA_3D = "NASA 3D Resources"
OWN_NAMES = {
    "apollo-lunar-module": "Apollo Lunar Module", "curiosity": "Curiosity", "ingenuity": "Ingenuity",
    "spirit-opportunity": "Spirit and Opportunity", "viking-lander": "Viking lander",
}
ON_THE_GROUND = {"insight_models", "perseverance_models"}

# id -> display, NAIF id, kernel sets, Horizons file stem, colour, one-line story
MISSIONS: dict[str, dict] = {
    "mangalyaan": {"name": "Mangalyaan (Mars Orbiter Mission)", "naif": -3, "sets": [], "hrz": "mangalyaan", "color": "#ff9933", "agency": "ISRO · India",
                   "blurb": "India's first mission to another planet. Launched 5 November 2013, it entered Mars orbit on 24 September 2014 at the first attempt and worked there until 2022."},
    "chandrayaan2": {"name": "Chandrayaan-2", "naif": -152, "sets": [], "hrz": "chandrayaan2", "center": "EARTH", "color": "#ffc46b", "agency": "ISRO · India",
                     "blurb": "Raised its orbit step by step and reached the Moon in August 2019. The Vikram lander was lost on 6 September 2019; the orbiter still maps the Moon. The path ends at the landing attempt."},
    "chandrayaan3": {"name": "Chandrayaan-3", "naif": -158, "sets": [], "hrz": "chandrayaan3", "center": "EARTH", "color": "#ffa94d", "agency": "ISRO · India",
                     "blurb": "On 23 August 2023 Vikram made the first landing near the Moon's south pole, and the Pragyan rover drove out. India became the fourth country to land softly on the Moon."},
    "aditya": {"name": "Aditya-L1", "naif": -156, "sets": [], "hrz": "aditya", "center": "EARTH", "moon": False, "color": "#ffe066", "agency": "ISRO · India",
               "blurb": "India's first solar observatory. Since January 2024 it has circled the L1 point, 1.5 million km from Earth towards the Sun, so its view of the Sun is never blocked."},
    "hayabusa2": {"name": "Hayabusa2", "naif": -37, "sets": [], "hrz": "hayabusa2", "color": "#ff8fa3", "agency": "JAXA · Japan",
                  "blurb": "Took samples from asteroid Ryugu in 2019 and dropped them to Earth in December 2020. It flew past asteroid Torifune in July 2026 and is on its way to a tiny asteroid, 1998 KY26."},
    "akatsuki": {"name": "Akatsuki", "naif": -5, "sets": [], "hrz": "akatsuki", "color": "#f7b2ff", "agency": "JAXA · Japan",
                 "blurb": "Missed Venus in December 2010 when its main engine failed, circled the Sun for five years, then entered Venus orbit on small thrusters in December 2015 and studied its clouds until 2024."},
    "slim": {"name": "SLIM (Moon Sniper)", "naif": -240, "sets": [], "hrz": "slim", "center": "EARTH", "color": "#ffd6e0", "agency": "JAXA · Japan",
             "blurb": "Took a slow, fuel-saving route to the Moon and landed on 19 January 2024 within about 100 m of its target, tipped on its nose. Japan's first soft landing on the Moon."},
    "danuri": {"name": "Danuri", "naif": -155, "sets": [], "hrz": "danuri", "center": "EARTH", "color": "#7be0d6", "agency": "KARI · South Korea",
               "blurb": "South Korea's first Moon orbiter. It flew about 1.5 million km out towards the Sun before falling back to the Moon in December 2022, which saves fuel."},
    "hope": {"name": "Hope (Al-Amal)", "naif": -62, "sets": [], "hrz": "hope", "color": "#ff7a6b", "agency": "UAE Space Agency",
             "blurb": "The first mission of an Arab country to another planet. In Mars orbit since 9 February 2021, high enough to see the weather of the whole planet."},
    "tianwen1": {"name": "Tianwen-1", "naif": -9901491, "sets": [], "hrz": "tianwen1", "color": "#ff5c5c", "agency": "CNSA · China",
                 "blurb": "China's first Mars mission. Arrived on 10 February 2021 and landed the Zhurong rover that May. This path to Mars was worked out by volunteers who tracked its signal; it is not an official one."},
    "hera": {"name": "Hera", "naif": -91, "sets": [], "hrz": "hera", "color": "#5fd0ff", "agency": "ESA · Europe", "closeup": True,
             "blurb": "On its way since October 2024 to see what NASA's DART did to the small asteroid Dimorphos. It passed Mars in March 2025 and arrived on 4 November 2026. JPL's path is a prediction after 1 November 2026 and ends on 13 January 2027."},
    "marsexpress": {"name": "Mars Express", "naif": -41, "sets": [], "hrz": "marsexpress", "color": "#ff9a76", "agency": "ESA · Europe",
                    "blurb": "Europe's first mission to another planet. In Mars orbit since 25 December 2003 and still at work: its camera maps the ground in colour and its radar looks for ice below it. The Beagle 2 lander it carried was lost."},
    "euclid": {"name": "Euclid", "naif": -680, "sets": [], "hrz": "euclid", "center": "EARTH", "moon": False, "color": "#b9a5ff", "agency": "ESA · Europe",
               "blurb": "A space telescope that maps galaxies over a third of the sky, to find out what dark matter and dark energy do. It circles the L2 point, 1.5 million km from Earth on the side away from the Sun. The path after 15 December 2026 is a prediction."},
    "didymos": {"name": "Didymos and Dimorphos", "naif": None, "sets": [], "hrz": "didymos", "color": "#c8b08a", "agency": "Asteroid pair",
                "blurb": "Hera's target. DART hit the smaller one, Dimorphos, on 26 September 2022 and shortened its orbit by about half an hour: the first time people changed the path of a natural body in space."},
    "voyager1": {"name": "Voyager 1", "naif": -31, "sets": ["voyager1_spice"], "hrz": "voyager_1", "color": "#ffd27a",
                 "blurb": "Launched 1977; Jupiter 1979, Saturn/Titan 1980; crossed the heliopause in 2012, now the farthest human-made object."},
    "voyager2": {"name": "Voyager 2", "naif": -32, "sets": ["voyager2_spice"], "hrz": "voyager_2", "color": "#ffb45c",
                 "blurb": "The Grand Tour: Jupiter 1979, Saturn 1981, Uranus 1986, Neptune 1989. The only probe to visit the ice giants."},
    "pioneer10": {"name": "Pioneer 10", "naif": -23, "sets": ["pioneer_10_spice"], "hrz": "pioneer_10", "color": "#9fd8ff",
                  "blurb": "First through the asteroid belt and first to Jupiter (1973). Carries the Pioneer plaque."},
    "pioneer11": {"name": "Pioneer 11", "naif": -24, "sets": ["pioneer_11_spice"], "hrz": "pioneer_11", "color": "#7fc3ff",
                  "blurb": "Jupiter 1974, then the first Saturn flyby in 1979."},
    "newhorizons": {"name": "New Horizons", "naif": -98, "sets": ["newhorizons_kernels"], "hrz": "newhorizons", "color": "#c9b8ff",
                    "blurb": "Fastest launch ever (2006); Pluto flyby July 2015, Arrokoth January 2019."},
    "juno": {"name": "Juno", "naif": -61, "sets": ["juno_kernels"], "color": "#84e7c4",
             "blurb": "Solar-powered Jupiter polar orbiter since 2016; studies the interior, magnetosphere and Galilean moons."},
    "dawn": {"name": "Dawn", "naif": -203, "sets": ["dawn_kernels", "vesta_kernels"], "hrz": "dawn", "flown": True, "color": "#ff9fb0",
             "blurb": "Ion-propelled; orbited Vesta (2011-12) and then Ceres (2015-18), the first to orbit two bodies."},
    "rosetta": {"name": "Rosetta", "naif": -226, "sets": ["rosetta_kernels"], "color": "#ffcf78",
                "blurb": "ESA comet chaser; orbited 67P/Churyumov-Gerasimenko and landed Philae in 2014."},
    "messenger": {"name": "MESSENGER", "naif": -236, "sets": ["messenger_spice"], "color": "#ffa37a",
                  "blurb": "First Mercury orbiter (2011-15) after six planetary flybys."},
    "osirisrex": {"name": "OSIRIS-REx", "naif": -64, "sets": ["osirisrex_kernels"], "hrz": "osirisrex", "flown": True, "color": "#b3f0a0",
                  "blurb": "Sampled asteroid Bennu in 2020 and returned the sample to Earth in 2023."},
    "juice": {"name": "JUICE", "naif": -28, "sets": ["juice_kernels"], "color": "#8ad0ff",
              "blurb": "ESA Jupiter Icy Moons Explorer, launched 2023; reaches Jupiter in 2031, then orbits Ganymede."},
    "bepicolombo": {"name": "BepiColombo", "naif": -121, "sets": ["bepicolombo_kernels"], "color": "#e7c3ff",
                    "blurb": "ESA/JAXA Mercury mission, launched 2018 with nine planetary flybys."},
    "perseverance": {"name": "Perseverance", "naif": -168, "sets": ["perseverance_kernels"], "color": "#ff6f6f",
                     "blurb": "Mars 2020 rover in Jezero crater, caching samples; flew the Ingenuity helicopter."},
    "solarorbiter": {"name": "Solar Orbiter", "naif": -144, "sets": ["solarorbiter_kernels"], "color": "#ffe08a",
                     "blurb": "ESA/NASA probe imaging the Sun's poles from inside Mercury's orbit."},
    "soho": {"name": "SOHO", "naif": -21, "sets": ["soho_kernels"], "color": "#ffd0a0",
             "blurb": "Solar observatory at the Sun-Earth L1 point since 1996; discovered 5,000+ comets."},
    "stereoa": {"name": "STEREO-A", "naif": -234, "sets": ["stereo_a_kernels"], "color": "#ffc6e0",
                "blurb": "Twin of STEREO-B; views the Sun from ahead of Earth for 3D views of solar storms."},
    "apollo8": {"name": "Apollo 8", "naif": -908, "sets": ["apollo_spice"], "center": "EARTH", "color": "#f4f4f4",
                "blurb": "December 1968: first humans to orbit the Moon; the 'Earthrise' photo."},
    "apollo11": {"name": "Apollo 11", "naif": -911, "sets": ["apollo_11_spice"], "center": "EARTH", "color": "#ffffff",
                 "blurb": "July 1969: Armstrong and Aldrin land on the Moon (lunar-orbit arc from the mission kernels)."},
    "apollo15": {"name": "Apollo 15", "naif": -915, "sets": ["apollo_spice"], "center": "EARTH", "color": "#e8e8ff",
                 "blurb": "July 1971: first lunar rover; lunar-orbit arc from the mission kernels."},
    "artemis1": {"name": "Artemis I", "naif": -1023, "sets": ["artemis_1_kernels"], "center": "EARTH", "color": "#d8e6ff",
                 "blurb": "Uncrewed Orion around the Moon, Nov-Dec 2022."},
    "artemis2": {"name": "Artemis II", "naif": -1024, "sets": ["artemis_2_kernels"], "center": "EARTH", "color": "#aac8ff",
                 "blurb": "First crewed Orion lunar flyby (planned trajectory)."},
    "oumuamua": {"name": "1I/'Oumuamua", "naif": None, "sets": [], "hrz": "oumuamua", "color": "#ff7f50",
                 "blurb": "First known interstellar object, discovered 2017 passing through the inner Solar System."},
    "borisov": {"name": "2I/Borisov", "naif": None, "sets": [], "hrz": "borisov", "color": "#7fffd4",
                "blurb": "First interstellar comet, discovered in 2019 by Gennady Borisov."},
    "atlas3i": {"name": "3I/ATLAS", "naif": None, "sets": [], "hrz": "atlas", "color": "#ffa0ff",
                "blurb": "Third interstellar object, discovered July 2025."},
}

MODEL_NAMES = {
    "voyager_model": "Voyager", "newhorizons_model": "New Horizons", "juno_model": "Juno", "dawn_model": "Dawn",
    "rosetta_model": "Rosetta", "messenger_model": "MESSENGER", "osirisrex_models": "OSIRIS-REx", "juice_models": "JUICE",
    "bepicolombo_models": "BepiColombo", "insight_models": "InSight", "perseverance_models": "Perseverance",
    "solarorbiter_models": "Solar Orbiter", "soho_models": "SOHO", "sdo_models": "SDO", "stereo_a_models": "STEREO",
    "pioneer_10_11_model": "Pioneer 10/11", "artemis_1_models": "Artemis I", "artemis_2_models": "Orion (Artemis II)",
    "bennu_models": "Bennu",
}
MODEL_EXT = {".glb": "glTF Binary", ".gltf": "glTF", ".fbx": "Autodesk FBX", ".obj": "Wavefront OBJ"}
_LOCK = threading.Lock()
_LOADED = False


# ─── 3D models ──────────────────────────────────────────────────────────────
# Which OBJ files make up each spacecraft (as OpenSpace's assets assemble them); a set with
# several parts becomes one gallery entry whose parts load into one group.
OBJ_PARTS = {
    "messenger_model": r"^MessengerProbe_",
    "insight_models": r"^insight_lander_(deck|legs_deploy|panels_deploy)",
    "osirisrex_models": r"^orx_(base|polycam|rexis)_resized",
    "newhorizons_model": r"^NewHorizonsCleanModel$",
    "juno_model": r"^Juno$",
    "perseverance_models": r"^Perseverance$",
    "bennu_models": r"^Bennu_v20_200k_an$",
}


def _mtl_for(path: Path) -> str | None:
    with path.open("r", encoding="utf-8", errors="ignore") as fh:
        head = "".join(fh.readline() for _ in range(40))
    m = re.search(r"^mtllib\s+(.+)$", head, re.MULTILINE)
    mtl = path.parent / m.group(1).strip() if m else path.with_suffix(".mtl")
    return "/missions/" + mtl.relative_to(MISSIONS_ROOT).as_posix() if mtl.is_file() else None


def model_inventory() -> list[dict]:
    root = MISSIONS_ROOT / "models"
    out = []
    for stem, name in OWN_NAMES.items():
        path = OWN_MODELS / f"{stem}.glb"
        if path.is_file():
            rel = "data/models/" + path.name
            out.append({"id": rel, "name": name, "format": "glTF Binary", "extension": ".glb", "bytes": path.stat().st_size,
                        "path": rel, "url": "/" + rel, "group": "Rovers and landers", "mission": name, "credit": NASA_3D})
    if not root.is_dir():
        return out
    by_set: dict[str, list[Path]] = {}
    for path in sorted(root.rglob("*")):
        if path.is_file() and path.suffix.lower() in MODEL_EXT:
            by_set.setdefault(path.relative_to(root).parts[0], []).append(path)
    for ident, files in sorted(by_set.items(), key=lambda kv: MODEL_NAMES.get(kv[0], kv[0])):
        mission = MODEL_NAMES.get(ident, ident)
        group = "Small bodies" if ident == "bennu_models" else "Rovers and landers" if ident in ON_THE_GROUND else "Spacecraft"
        objs = [f for f in files if f.suffix.lower() == ".obj"]
        others = [f for f in files if f.suffix.lower() != ".obj"]
        for f in others:
            rel = f.relative_to(MISSIONS_ROOT).as_posix()
            label = {"lander": "Philae lander (Rosetta)", "rosetta": "Rosetta"}.get(f.stem.lower())
            name = label or (mission if len(others) == 1 else f"{mission} · {f.stem.replace('_', ' ')}")
            out.append({"id": "missions/" + rel, "name": name,
                        "format": MODEL_EXT[f.suffix.lower()], "extension": f.suffix.lower(), "bytes": f.stat().st_size,
                        "path": "missions/" + rel, "url": "/missions/" + rel, "group": group, "mission": mission})
        pattern = OBJ_PARTS.get(ident)
        parts = [f for f in objs if pattern and re.search(pattern, f.stem)] if pattern else objs
        if not parts:
            continue
        first = parts[0]
        rel = first.relative_to(MISSIONS_ROOT).as_posix()
        item = {"id": "missions/" + rel, "name": mission, "format": "Wavefront OBJ" + (f" · {len(parts)} parts" if len(parts) > 1 else ""),
                "extension": ".obj", "bytes": sum(f.stat().st_size for f in parts), "path": "missions/" + rel,
                "url": "/missions/" + rel, "mtl": _mtl_for(first), "group": group, "mission": mission}
        if len(parts) > 1:
            item["parts"] = [{"url": "/missions/" + f.relative_to(MISSIONS_ROOT).as_posix(), "mtl": _mtl_for(f)} for f in parts]
        out.append(item)
    return out


# ─── trajectories ───────────────────────────────────────────────────────────
def _kernels_for(mission: dict) -> list[Path]:
    files = []
    if mission.get("flown") and _hrz_files(mission["hrz"]):
        return files  # the kernels hold plans from before the launch; the table is the path it flew
    for s in mission["sets"]:
        files += _spk(MISSIONS_ROOT / s)
    return files


def _spk(folder: Path) -> list[Path]:
    """The .bsp kernels of a folder; ESA writes the ending of Rosetta's in capitals."""
    return sorted(p for p in folder.rglob("*") if p.suffix.lower() == ".bsp")


def _ensure_loaded() -> None:
    """Furnish the spacecraft kernels once (caller holds SPICE_LOCK).

    Kernels holding only natural bodies (copies of DE4xx, mar085, jup343, plu043, ground
    stations) are skipped. Kernels that hold a spacecraft *and* planets or moons are loaded,
    then the moon-system kernels and DE430 are re-furnished so they keep priority.
    """
    global _LOADED
    if _LOADED:
        return
    core._ensure_spice_loaded()
    # Lunar body-fixed frames (MOON_PA/MOON_ME) for the Apollo lunar-orbit arcs: only these two.
    for pattern in ("moon_pa_de421_1900-2050.bpc", "moon_080317.tf"):
        found = sorted(MISSIONS_ROOT.rglob(pattern))
        if found:
            core.spice.furnsh(str(found[0]))
    for f in _spk(MISSIONS_ROOT):
        if "models" in f.relative_to(MISSIONS_ROOT).parts:
            continue
        try:
            ids = core.spice.spkobj(str(f), core.spice.cell_int(2000))
            if not any(i < 0 or i >= 1_000_000 for i in ids):
                continue
            core.spice.furnsh(str(f))
        except core.spice.utils.exceptions.SpiceyError:
            continue
    moons.reassert_priority()
    _LOADED = True


def _coverage(files: list[Path], naif: int) -> list[tuple[float, float]]:
    windows = []
    for f in files:
        try:
            ids = core.spice.spkobj(str(f), core.spice.cell_int(1000))
            if naif not in ids:
                continue
            cov = core.spice.spkcov(str(f), naif, core.spice.cell_double(20000))
            for i in range(core.spice.wncard(cov)):
                windows.append(tuple(core.spice.wnfetd(cov, i)))
        except core.spice.utils.exceptions.SpiceyError:
            continue
    windows.sort()
    merged: list[list[float]] = []
    for a, b in windows:
        if merged and a <= merged[-1][1] + 60:
            merged[-1][1] = max(merged[-1][1], b)
        else:
            merged.append([a, b])
    return [(a, b) for a, b in merged]


def _ecl(vec) -> tuple[float, float, float]:
    x, y, z = vec
    c, s = math.cos(core.OBLIQUITY), math.sin(core.OBLIQUITY)
    return (x / KM_PER_AU, (c * y + s * z) / KM_PER_AU, (-s * y + c * z) / KM_PER_AU)


_HRZ_JD = re.compile(r"^\s*(\d{7}\.\d+)\s*=")
_NUM = re.compile(r"[-+]?\d+\.\d+(?:[Ee][-+]?\d+)?")


# Times (TDB) when a source has wrong positions. The raw files keep them; the path is left open there.
# SLIM: JPL's own header names the first two as "unresolved defects in the JAXA trajectory data"; the
# third, seven minutes long, jumps 900,000 km and back.
GAPS = {
    "slim": (("2023-09-11 02:41:30", "2023-09-11 03:02:00"), ("2023-12-25 23:50:30", "2024-01-09 00:00:30"),
             ("2024-01-13 15:56:30", "2024-01-13 16:03:30")),
}


def _gaps(mission_id: str) -> list[tuple[float, float]]:
    j2000 = datetime(2000, 1, 1, 12)
    return [tuple((datetime.fromisoformat(t) - j2000).total_seconds() for t in span) for span in GAPS.get(mission_id, ())]


def _runs(rows, gaps: list) -> list[list]:
    """The rows outside the gaps, one list per unbroken stretch."""
    runs, last = [], None
    for row in rows:
        if any(a < row[0] < b for a, b in gaps):
            continue
        part = sum(row[0] >= b for _, b in gaps)
        if part != last:
            runs.append([])
            last = part
        runs[-1].append(row)
    return runs


def _hrz_files(stem: str) -> list[Path]:
    return sorted(HORIZONS_ROOT.glob(f"{stem}-*.txt.gz")) or sorted(MISSIONS_ROOT.rglob(f"*{stem}*.hrz"))


def _horizons_csv(path: Path) -> list[list[float]]:
    """Every row of an unchanged Horizons answer (CSV vectors, km) as et, x, y, z in AU."""
    text = gzip.decompress(path.read_bytes()).decode("utf-8", "replace")
    rows = []
    for line in text.partition("$$SOE")[2].split("$$EOE", 1)[0].splitlines():
        f = line.split(",")
        if len(f) >= 5:
            rows.append([(float(f[0]) - 2451545.0) * 86400.0] + [float(v) / KM_PER_AU for v in f[2:5]])
    return rows


def _thin(rows: list, limit: int, tol: float = 15 / KM_PER_AU) -> list:
    """The rows to draw: those a straight line between their neighbours cannot replace.

    Keeps the tight turns near a planet that evenly spaced picking would cut off. The data on disk
    stays complete; the error starts at "tol" (15 km) and grows only until the path fits the limit.
    One pass finds the rows in the order of their error, so a wider tolerance needs no new start.
    """
    if len(rows) <= limit:
        return rows
    if np is None:
        return rows[::len(rows) // limit + 1] + [rows[-1]]
    a = np.array(rows)
    t, xyz = a[:, 0], a[:, 1:4]
    waiting: list = []                  # (-error, from, worst row, to), the largest error first

    def look(i: int, j: int, most: float) -> None:
        if j - i < 2:
            return
        f = ((t[i + 1:j] - t[i]) / (t[j] - t[i]))[:, None]
        off = ((xyz[i + 1:j] - xyz[i] - f * (xyz[j] - xyz[i])) ** 2).sum(axis=1)
        k = int(off.argmax())
        # a row counts only if the rows it was split from count too: its error is at most theirs
        heapq.heappush(waiting, (-min(float(off[k]), most), i, i + 1 + k, j))

    look(0, len(rows) - 1, math.inf)
    found = []                          # (error, row)
    while waiting and len(found) <= limit and -waiting[0][0] > tol * tol:
        error, i, k, j = heapq.heappop(waiting)
        found.append((-error, k))
        look(i, k, -error)
        look(k, j, -error)
    while True:
        keep = [k for error, k in found if error > tol * tol]
        if len(keep) + 2 <= limit:
            return [rows[i] for i in sorted({0, len(rows) - 1, *keep})]
        tol *= 1.5


@lru_cache(maxsize=32)
def _horizons(stem: str) -> tuple:
    """Rows (et, x, y, z) in J2000-ecliptic AU from JPL Horizons tables, seen from the Sun or, if the header says so, Earth.

    The tables are 'vector' exports: a JD line, then an X Y Z line in km, ecliptic J2000.
    The centre is read from the header; barycentric rows are shifted to the Sun with DE430.
    """
    rows, barycentric = [], False
    for f in _hrz_files(stem):
        if f.suffix == ".gz":
            rows += _horizons_csv(f)
            continue
        text = f.read_text(encoding="utf-8", errors="ignore")
        header, _, rest = text.partition("$$SOE")
        body = rest.split("$$EOE", 1)[0]
        km = "KM" in (re.search(r"Output units\s*:\s*(\S+)", header) or [None, "KM"])[1].upper()
        barycentric = bool(re.search(r"Center body name:\s*Solar System Barycenter", header))
        jd = None
        for line in body.splitlines():
            m = _HRZ_JD.match(line)
            if m:
                jd = float(m.group(1))
                continue
            if jd is None:
                continue
            nums = _NUM.findall(line)
            if len(nums) >= 3:
                x, y, z = (float(v) for v in nums[:3])
                k = 1 / KM_PER_AU if km else 1.0
                rows.append([(jd - 2451545.0) * 86400.0, x * k, y * k, z * k])
                jd = None
    rows.sort()
    rows = [r for i, r in enumerate(rows) if not i or r[0] > rows[i - 1][0]]   # spans share their end
    if rows and core.spice is not None:
        # barycentre -> Sun (DE430 Sun offset, < 0.01 AU); outside DE430 keep barycentric
        with core.SPICE_LOCK:
            core._ensure_spice_loaded()
            for r in rows:
                if not barycentric:
                    break
                try:
                    sun, _ = core.spice.spkpos("SUN", r[0], "ECLIPJ2000", "NONE", "SOLAR SYSTEM BARYCENTER")
                except core.spice.utils.exceptions.SpiceyError:
                    continue
                r[1] -= sun[0] / KM_PER_AU
                r[2] -= sun[1] / KM_PER_AU
                r[3] -= sun[2] / KM_PER_AU
    return tuple(tuple(r) for r in rows)


@lru_cache(maxsize=64)
def trajectory(mission_id: str, max_points: int = 6000) -> dict:
    mission = MISSIONS[mission_id]
    center = mission.get("center", "SUN")
    points: list[list[float]] = []
    moon_track: list[list[float]] = []
    sources = []
    span = [None, None]
    with core.SPICE_LOCK:
        if mission["naif"] is not None and _kernels_for(mission):
            _ensure_loaded()
            windows = _coverage(_kernels_for(mission), mission["naif"])
            total = sum(b - a for a, b in windows) or 1
            for a, b in windows:
                n = max(16, int(max_points * (b - a) / total))
                step = (b - a) / n
                t = a
                while t <= b:
                    try:
                        st, _lt = core.spice.spkezr(str(mission["naif"]), t, "J2000", "NONE", center)
                    except core.spice.utils.exceptions.SpiceyError:
                        t += step
                        continue
                    x, y, z = _ecl(st[:3])
                    nd = 6 if center == "SUN" else 8
                    points.append([round(t, 1), round(x, nd), round(y, nd), round(z, nd)])
                    if center == "EARTH":
                        mv, _ = core.spice.spkpos("MOON", t, "J2000", "NONE", "EARTH")
                        points[-1] += [round(c, 8) for c in _ecl(mv)]
                    # adaptive: denser sampling during fast heliocentric flybys
                    v = math.sqrt(st[3] ** 2 + st[4] ** 2 + st[5] ** 2)
                    t += step / 4 if center == "SUN" and v > 25 else step
                points.append([None])  # gap marker between windows
            if windows:
                span = [windows[0][0], windows[-1][1]]
                sources.append(f"SPK {mission['naif']} · {len(_kernels_for(mission))} kernels")
    if mission.get("hrz"):
        rows = _horizons(mission["hrz"])
        if rows:
            own = _hrz_files(mission["hrz"])[0].suffix == ".gz"
            runs = _runs(rows, _gaps(mission_id))
            picked = [p for run in runs for p in _thin(run, max(2, max_points * len(run) // len(rows)))] if own else rows[::max(1, len(rows) // max_points)]
            hz = []
            for et, x, y, z in picked:
                if span[0] is not None and span[0] <= et <= span[1]:
                    continue  # SPK already covers this time
                nd = 6 if center == "SUN" else 8
                hz.append([round(et, 1), round(x, nd), round(y, nd), round(z, nd)])
            if center == "EARTH" and mission.get("moon", True) and core.spice is not None:
                with core.SPICE_LOCK:
                    core._ensure_spice_loaded()
                    for p in hz:
                        mv, _ = core.spice.spkpos("MOON", p[0], "J2000", "NONE", "EARTH")
                        p += [round(c, 8) for c in _ecl(mv)]
            if hz:
                points = sorted([p for p in points if p[0] is not None] + hz, key=lambda p: p[0])
                sources.append(f"JPL Horizons table ({len(rows)} rows)")
                span = [min(points[0][0], span[0] or points[0][0]), max(points[-1][0], span[1] or points[-1][0])]
    clean = [p for p in points if p[0] is not None]
    if len(clean) > max_points * 1.4:
        # keep the payload light: uniform decimation, always keeping the last point
        k = len(clean) / max_points
        idx = sorted({int(i * k) for i in range(max_points)} | {len(clean) - 1})
        clean = [clean[i] for i in idx]
    if center == "EARTH":
        moon_track = [p[4:7] for p in clean if len(p) == 7]
        clean = [p[:4] for p in clean]

    def utc(et):
        if et is None or not core.spice:
            return None
        with core.SPICE_LOCK:                                # SPICE is not made for two threads at once
            return core.spice.et2utc(et, "ISOC", 0) + "Z"

    return {
        "id": mission_id, "name": mission["name"], "color": mission["color"], "blurb": mission["blurb"], "agency": mission.get("agency"),
        "naif": mission["naif"], "sources": sources, "points": clean,
        "center": center.lower(), "moon": moon_track or None,
        "gaps": _gaps(mission_id),
        "start": utc(span[0]), "end": utc(span[1]),
        "frame": f"{'geocentric' if center == 'EARTH' else 'heliocentric'} J2000 ecliptic, AU; t = TDB seconds past J2000",
    }


def available() -> list[dict]:
    out = []
    for mid, m in MISSIONS.items():
        has_spk = any((MISSIONS_ROOT / s).is_dir() for s in m["sets"])
        has_hrz = bool(m.get("hrz")) and bool(_hrz_files(m["hrz"]))
        if has_spk or has_hrz:
            out.append({"id": mid, "name": m["name"], "color": m["color"], "blurb": m["blurb"], "agency": m.get("agency"), "closeup": m.get("closeup", False)})
    return out


@lru_cache(maxsize=2)
def closeup(mission_id: str) -> dict | None:
    """A craft at its asteroids: km from the point that both turn around, ecliptic axes, t = TDB seconds past J2000."""
    if mission_id != "hera":
        return None

    def table(stem, digits, near=float("inf")):
        rows = [r for f in _hrz_files(stem) for r in _horizons_csv(f)]
        rows = [[round(r[0])] + [v * KM_PER_AU for v in r[1:]] for r in rows]
        return [[r[0]] + [round(v, digits) for v in r[1:]] for r in rows if math.dist(r[1:], (0, 0, 0)) < near]

    craft = table("herascene", 3, 200)
    if not craft:
        return None
    return {
        "craft": craft, "arrival": "4 November 2026", "arrivalTime": "2026-11-04T12:00:00Z", "end": "13 January 2027",
        "predictedFrom": (datetime(2026, 11, 1) - datetime(2000, 1, 1, 12)).total_seconds(),
        # mean diameters after DART's measurements
        "bodies": [{"name": "Didymos", "km": 0.76, "color": "#b8a88c", "rows": table("didymosbody", 5)},
                   {"name": "Dimorphos", "km": 0.151, "color": "#d8c8a8", "rows": table("dimorphos", 5), "turnDays": 11.37 / 24}],
    }


def position(mission_id: str, et: float) -> tuple[float, float, float] | None:
    m = MISSIONS[mission_id]
    if m["naif"] is None:
        return None
    with core.SPICE_LOCK:
        _ensure_loaded()
        try:
            st, _ = core.spice.spkezr(str(m["naif"]), et, "J2000", "NONE", "SUN")
        except core.spice.utils.exceptions.SpiceyError:
            return None
    return _ecl(st[:3])
