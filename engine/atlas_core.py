"""Offline-first web server with a local Keplerian ephemeris model."""

from __future__ import annotations

import json
import math
import os
import re
import csv
import threading
from collections import OrderedDict
from functools import lru_cache
from itertools import islice
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs, unquote

import sys

import own_packages

own_packages.on_path()          # before the first import that needs numpy

import feeds
import exoplanets
import gaia
import satcat
import smallbodies
from version import VERSION

# ── Antariksha Studio (claude edition) path model ─────────────────────────
# Engine code lives in claude/engine/. Heavy data (14 GB OpenSpace pack) and
# vendored runtimes are SHARED with the workspace root rather than copied.
# Override with ANTARIKSHA_DATA / ANTARIKSHA_VENDOR for a standalone bundle.
ROOT = Path(__file__).resolve().parent
STUDIO_ROOT = ROOT.parent
WORKSPACE_ROOT = STUDIO_ROOT.parent


def _resolve_shared(env_name: str, folder: str, marker: str) -> Path:
    explicit = os.getenv(env_name)
    if explicit:
        return Path(explicit).resolve()
    for candidate in (STUDIO_ROOT / folder, WORKSPACE_ROOT / folder):
        if (candidate / marker).exists():
            return candidate.resolve()
    return (WORKSPACE_ROOT / folder).resolve()


DATA_ROOT = _resolve_shared("ANTARIKSHA_DATA", "data", "orbital_elements.json")
VENDOR_ROOT = _resolve_shared("ANTARIKSHA_VENDOR", "vendor", "three")
HOST = os.getenv("ATLAS_HOST") or ("0.0.0.0" if os.getenv("PORT") else "127.0.0.1")
PORT = int(os.getenv("ATLAS_PORT") or os.getenv("PORT") or "8020")
ORBIT_DATA = json.loads(
    (DATA_ROOT / "orbital_elements.json").read_text(encoding="utf-8")
)
OPENSPACE_ROOT = DATA_ROOT / "openspace-0.22.1"
OPENSPACE_HTTP = OPENSPACE_ROOT / "sync" / "http"
OPENSPACE_URL = OPENSPACE_ROOT / "sync" / "url"
SATELLITE_DATA = DATA_ROOT / "satellites"
OPENSPACE_ASSETS = OPENSPACE_ROOT / "assets"
try:
    import spiceypy as spice
except ImportError:
    spice = None
try:
    import numpy as np
    from sgp4.api import Satrec, SatrecArray, jday
    from sgp4 import omm
    from sgp4.api import WGS72

    def greenwich_sidereal(julian_day_value: float) -> float:
        centuries = (julian_day_value - 2451545.0) / 36525.0
        seconds = (
            67310.54841
            + (876600.0 * 3600 + 8640184.812866) * centuries
            + 0.093104 * centuries**2
            - 6.2e-6 * centuries**3
        )
        return math.radians((seconds / 240.0) % 360.0)
except ImportError:
    Satrec = jday = omm = greenwich_sidereal = None

SGP4_DAY_ZERO = datetime(1949, 12, 31)
SPICE_LOCK = threading.Lock()
SPICE_LOADED = False
SPICE_KERNELS = [
    OPENSPACE_ROOT / "sync" / "http" / "general_lsk" / "1" / "naif0012.tls",
    OPENSPACE_ROOT / "sync" / "http" / "general_spk" / "2" / "de430.bsp",
]
SPICE_TARGETS = {
    "mercury": "MERCURY BARYCENTER",
    "venus": "VENUS BARYCENTER",
    "earth": "EARTH",
    "moon": "MOON",
    "mars": "MARS BARYCENTER",
    "jupiter": "JUPITER BARYCENTER",
    "saturn": "SATURN BARYCENTER",
    "uranus": "URANUS BARYCENTER",
    "neptune": "NEPTUNE BARYCENTER",
    "pluto": "PLUTO BARYCENTER",
}
SATELLITE_FEEDS = {
    "iss": ("ISS", "satellite_csv_data_iss(1422539175240588927)/files/ISS.txt"),
    "starlink": (
        "Starlink",
        "satellite_csv_data_starlink(15120895087744267922)/files/starlink.txt",
    ),
    "tle-new": (
        "Other satellites",
        "satellite_csv_data_tle-new(17296602295330536450)/files/tle-new.txt",
    ),
    "stations": (
        "Space stations",
        "satellite_csv_data_stations(8089358108886193617)/files/stations.txt",
    ),
    "tiangong": (
        "Tiangong",
        "satellite_csv_data_tiangong(10882534229838897244)/files/Tiangong.txt",
    ),
    "geo": (
        "Geostationary",
        "satellite_csv_data_geo(16058965990266638861)/files/geo.txt",
    ),
    "gps-ops": (
        "GPS satellites",
        "satellite_csv_data_gps-ops(4584885560482357445)/files/gps-ops.txt",
    ),
    "visual": (
        "Visible satellites",
        "satellite_csv_data_visual(14860697665364177022)/files/visual.txt",
    ),
    # Every active satellite of every country: data/satellites/ (engine/satcat.py)
    "active": ("Active satellites", ""),
}
POINT_CATALOGS = {
    "stars": OPENSPACE_HTTP / "stars_du" / "7" / "stars.speck",
    "milky-way": OPENSPACE_HTTP / "milkyway_volume_data" / "1" / "MilkyWayPoints.off",
    "exoplanets": OPENSPACE_HTTP
    / "digitaluniverse_exoplanets_speck"
    / "6"
    / "expl.speck",
    "exoplanet-candidates": OPENSPACE_HTTP
    / "digitaluniverse_exoplanets_candidates_speck"
    / "4"
    / "expl_candidates.speck",
    "white-dwarfs": OPENSPACE_HTTP
    / "digitaluniverse_white_dwarfs_speck"
    / "1"
    / "wd.speck",
    "h2-regions": OPENSPACE_HTTP / "digitaluniverse_h2regions_speck" / "4" / "h2.speck",
    "ob-associations": OPENSPACE_HTTP
    / "digitaluniverse_obassociations_speck"
    / "4"
    / "ob.speck",
    "galaxies": OPENSPACE_HTTP / "digitaluniverse_tully_speck" / "4" / "tully.speck",
    "abell-clusters": OPENSPACE_HTTP / "digitaluniverse_abell_speck" / "3" / "abell.speck",
    "superclusters": OPENSPACE_HTTP
    / "digitaluniverse_superclusters_speck"
    / "2"
    / "superclust.speck",
    "cosmic-voids": OPENSPACE_HTTP / "digitaluniverse_voids_speck" / "2" / "voids.speck",
    "wmap-cmb": OPENSPACE_HTTP
    / "digitaluniverse_backgroundradiation_speck"
    / "1"
    / "wmap.speck",
    "quasars": OPENSPACE_HTTP / "digitaluniverse_quasars_speck" / "3" / "qso.speck",
    "pulsars": OPENSPACE_HTTP / "digitaluniverse_pulsars_speck" / "3" / "pulsars.speck",
    "globular-clusters": OPENSPACE_HTTP
    / "digitaluniverse_globularclusters_speck"
    / "3"
    / "gc.speck",
    "open-clusters": OPENSPACE_HTTP
    / "digitaluniverse_openclusters_speck"
    / "5"
    / "oc.speck",
    "nebulae": OPENSPACE_HTTP
    / "digitaluniverse_planetarynebulae_speck"
    / "3"
    / "pn.speck",
    "supernova-remnants": OPENSPACE_HTTP
    / "digitaluniverse_supernovaremnants_speck"
    / "3"
    / "snr.speck",
    "brown-dwarfs": OPENSPACE_HTTP
    / "digitaluniverse_brown_dwarfs_speck"
    / "3"
    / "bd.speck",
    "nearby-galaxies": OPENSPACE_HTTP
    / "digitaluniverse_localdwarfs_speck"
    / "2"
    / "localgroup.speck",
    "2mass": OPENSPACE_HTTP / "digitaluniverse_2mass_speck" / "2" / "2MASS.speck",
    "sloan-dss": OPENSPACE_HTTP / "digitaluniverse_sloandss_speck" / "4" / "sdss.speck",
    "6df": OPENSPACE_HTTP / "digitaluniverse_6dF_speck" / "3" / "6dF.speck",
    "2df": OPENSPACE_HTTP / "digitaluniverse_2dF_speck" / "3" / "2dF.speck",
    "named-stars": OPENSPACE_HTTP / "digitaluniverse_alternatestarlabels_speck" / "3" / "stars_alt_labels.label",
    "sun-neighborhood": OPENSPACE_HTTP / "digitaluniverse_sunstar_speck" / "1" / "sunstar.speck",
    "local-home": OPENSPACE_HTTP / "digitaluniverse_home_speck" / "1" / "home.speck",
    "star-orbits": OPENSPACE_HTTP / "digitaluniverse_starorbits_speck" / "2" / "starorbits-Sun.speck",
    "star-uncertainty": OPENSPACE_HTTP / "digitaluniverse_star_uncertainty_data" / "1" / "star_uncertainty.speck",
    "galaxy-groups": OPENSPACE_HTTP / "digitaluniverse_groups_speck" / "1" / "groups.label",
    "galaxy-clusters": OPENSPACE_HTTP / "digitaluniverse_clusters_speck" / "2" / "galclust.label",
    "exgal-milkyway": OPENSPACE_HTTP / "digitaluniverse_backgroundradiation_speck" / "1" / "mwVisibleExgal.speck",
    "planck-cmb": OPENSPACE_HTTP / "digitaluniverse_backgroundradiation_speck" / "1" / "planck.speck",
    "cobe-cmb": OPENSPACE_HTTP / "digitaluniverse_backgroundradiation_speck" / "1" / "cobe.speck",
}
CATALOG_LABEL_PATHS = {
    "exoplanets": OPENSPACE_HTTP / "digitaluniverse_exoplanets_speck" / "6" / "expl.label",
    "galaxies": OPENSPACE_HTTP / "digitaluniverse_tully_speck" / "4" / "tully.label",
    "abell-clusters": OPENSPACE_HTTP / "digitaluniverse_abell_speck" / "3" / "abell.label",
    "open-clusters": OPENSPACE_HTTP / "digitaluniverse_openclusters_speck" / "5" / "oc.label",
    "pulsars": OPENSPACE_HTTP / "digitaluniverse_pulsars_speck" / "3" / "pulsars.label",
    "nebulae": OPENSPACE_HTTP / "digitaluniverse_planetarynebulae_speck" / "3" / "pn.label",
    "brown-dwarfs": OPENSPACE_HTTP / "digitaluniverse_brown_dwarfs_speck" / "3" / "bd.label",
    "globular-clusters": OPENSPACE_HTTP / "digitaluniverse_globularclusters_speck" / "3" / "gc.label",
    "h2-regions": OPENSPACE_HTTP / "digitaluniverse_h2regions_speck" / "4" / "h2.label",
    "nearby-galaxies": OPENSPACE_HTTP / "digitaluniverse_localdwarfs_speck" / "2" / "localgroup.label",
    "supernova-remnants": OPENSPACE_HTTP / "digitaluniverse_supernovaremnants_speck" / "3" / "snr.label",
    "ob-associations": OPENSPACE_HTTP / "digitaluniverse_obassociations_speck" / "4" / "ob.label",
    "superclusters": OPENSPACE_HTTP / "digitaluniverse_superclusters_speck" / "2" / "superclust.label",
    "cosmic-voids": OPENSPACE_HTTP / "digitaluniverse_voids_speck" / "2" / "voids.label",
    "sun-neighborhood": OPENSPACE_HTTP / "digitaluniverse_sunstar_speck" / "1" / "sunstar.label",
    "local-home": OPENSPACE_HTTP / "digitaluniverse_home_speck" / "1" / "home.label",
    "star-uncertainty": OPENSPACE_HTTP / "digitaluniverse_star_uncertainty_data" / "1" / "star_uncertainty.label",
}
for _speck_path in OPENSPACE_HTTP.rglob("*.speck") if OPENSPACE_HTTP.is_dir() else ():
    _relative_speck = _speck_path.relative_to(OPENSPACE_HTTP).as_posix()
    if _speck_path not in POINT_CATALOGS.values():
        POINT_CATALOGS[f"speck:{_relative_speck}"] = _speck_path
# our own star data (engine/gaia.py); the older files stay as a fallback
if gaia.available():
    for _star_layer in ("stars", "named-stars", "star-uncertainty"):
        POINT_CATALOGS[_star_layer] = gaia.ROOT / "stars.csv.gz"
POINT_CACHE: OrderedDict[tuple[str, int], list[dict]] = OrderedDict()
MAX_POINT_CACHE = 4
POINT_CACHE_LOCK = threading.Lock()
TLE_CACHE: dict[tuple[str, int], list[dict]] = {}
TLE_LOCK = threading.Lock()
MODEL_EXTENSIONS = {".glb": "glTF Binary", ".gltf": "glTF", ".fbx": "Autodesk FBX"}

# Horizons major-body IDs. Small-body IDs use the unambiguous semicolon form.
BODIES = [
    {
        "id": "sun",
        "name": "Sun",
        "kind": "Star",
        "horizons": "10",
        "color": "#ffd16b",
        "symbol": "☼",
        "about": "The star at the center of our planetary system. Its gravity holds the planets, asteroids, and comets in orbit.",
        "facts": [
            ("Mean radius", "695,700 km", "measured"),
            ("Age", "about 4.6 billion years", "estimated"),
        ],
        "sources": [
            ("NASA Sun overview", "https://science.nasa.gov/sun/"),
            ("NASA Solar System Exploration", "https://science.nasa.gov/solar-system/"),
        ],
    },
    {
        "id": "mercury",
        "name": "Mercury",
        "kind": "Terrestrial planet",
        "horizons": "199",
        "color": "#b9a9a0",
        "symbol": "☿",
        "about": "A small, rocky world with a heavily cratered surface. Mercury completes an orbit around the Sun in about 88 Earth days.",
        "facts": [
            ("Mean radius", "2,439.7 km", "measured"),
            ("Orbital period", "87.97 Earth days", "measured"),
        ],
        "sources": [("NASA Mercury facts", "https://science.nasa.gov/mercury/facts/")],
    },
    {
        "id": "venus",
        "name": "Venus",
        "kind": "Terrestrial planet",
        "horizons": "299",
        "color": "#f2bd79",
        "symbol": "♀",
        "about": "A rocky planet wrapped in a thick carbon-dioxide atmosphere. Its cloud tops hide a surface hot enough to melt lead.",
        "facts": [
            ("Mean radius", "6,051.8 km", "measured"),
            ("Orbital period", "224.7 Earth days", "measured"),
        ],
        "sources": [
            ("NASA Venus facts", "https://science.nasa.gov/venus/venus-facts/")
        ],
    },
    {
        "id": "earth",
        "name": "Earth",
        "kind": "Terrestrial planet",
        "horizons": "399",
        "color": "#70c7ff",
        "symbol": "♁",
        "about": "Our home world, and the only world currently known to support life. Liquid water covers most of its surface.",
        "facts": [
            ("Mean radius", "6,371 km", "measured"),
            ("Orbital period", "365.26 days", "measured"),
        ],
        "sources": [("NASA Earth facts", "https://science.nasa.gov/earth/facts/")],
    },
    {
        "id": "moon",
        "name": "Moon",
        "kind": "Natural satellite",
        "horizons": "301",
        "color": "#e7e8f2",
        "symbol": "☾",
        "about": "Earth’s natural satellite. Its familiar phases come from the changing portion of its sunlit half visible from Earth.",
        "facts": [
            ("Mean radius", "1,737.4 km", "measured"),
            ("Mean distance from Earth", "384,400 km", "measured"),
        ],
        "sources": [("NASA Moon facts", "https://science.nasa.gov/moon/facts/")],
    },
    {
        "id": "mars",
        "name": "Mars",
        "kind": "Terrestrial planet",
        "horizons": "499",
        "color": "#ff876e",
        "symbol": "♂",
        "about": "A cold desert planet with ancient river valleys, polar ice, and the largest volcano known in the Solar System.",
        "facts": [
            ("Mean radius", "3,389.5 km", "measured"),
            ("Orbital period", "686.98 Earth days", "measured"),
        ],
        "sources": [("NASA Mars facts", "https://science.nasa.gov/mars/facts/")],
    },
    {
        "id": "jupiter",
        "name": "Jupiter",
        "kind": "Gas giant",
        "horizons": "599",
        "color": "#e9b282",
        "symbol": "♃",
        "about": "The largest planet. Jupiter is a gas giant with faint rings and many moons, including the four large moons first observed by Galileo.",
        "facts": [
            ("Mean radius", "69,911 km", "measured"),
            ("Orbital period", "11.86 Earth years", "measured"),
        ],
        "sources": [
            ("NASA Jupiter facts", "https://science.nasa.gov/jupiter/jupiter-facts/")
        ],
    },
    {
        "id": "saturn",
        "name": "Saturn",
        "kind": "Gas giant",
        "horizons": "699",
        "color": "#f2d59b",
        "symbol": "♄",
        "about": "A gas giant surrounded by bright rings made mostly of countless pieces of ice and rock.",
        "facts": [
            ("Mean radius", "58,232 km", "measured"),
            ("Orbital period", "29.45 Earth years", "measured"),
        ],
        "sources": [("NASA Saturn facts", "https://science.nasa.gov/saturn/facts/")],
    },
    {
        "id": "uranus",
        "name": "Uranus",
        "kind": "Ice giant",
        "horizons": "799",
        "color": "#98e5df",
        "symbol": "⛢",
        "about": "An ice giant with a blue-green atmosphere and a dramatically tilted rotation axis. It rotates almost on its side.",
        "facts": [
            ("Mean radius", "25,362 km", "measured"),
            ("Orbital period", "84.02 Earth years", "measured"),
        ],
        "sources": [("NASA Uranus facts", "https://science.nasa.gov/uranus/facts/")],
    },
    {
        "id": "neptune",
        "name": "Neptune",
        "kind": "Ice giant",
        "horizons": "899",
        "color": "#759cff",
        "symbol": "♆",
        "about": "A distant, windy ice giant. Neptune was the first planet located through mathematical prediction before it was seen through a telescope.",
        "facts": [
            ("Mean radius", "24,622 km", "measured"),
            ("Orbital period", "164.8 Earth years", "measured"),
        ],
        "sources": [("NASA Neptune facts", "https://science.nasa.gov/neptune/facts/")],
    },
    {
        "id": "pluto",
        "name": "Pluto",
        "kind": "Dwarf planet",
        "horizons": "999",
        "color": "#d6a795",
        "symbol": "✦",
        "about": "A small, icy dwarf planet in the Kuiper Belt. NASA’s New Horizons spacecraft revealed mountains, glaciers, and a complex atmosphere.",
        "facts": [
            ("Mean radius", "1,188.3 km", "measured"),
            ("Orbital period", "247.9 Earth years", "measured"),
        ],
        "sources": [
            ("NASA Pluto facts", "https://science.nasa.gov/dwarf-planets/pluto/facts/")
        ],
    },
    {
        "id": "ceres",
        "name": "Ceres",
        "kind": "Dwarf planet · asteroid belt",
        "horizons": "1;",
        "color": "#c4b7a8",
        "symbol": "✧",
        "about": "The largest object in the asteroid belt between Mars and Jupiter. Ceres is the only dwarf planet in the inner Solar System.",
        "facts": [
            ("Mean radius", "about 469.7 km", "measured"),
            ("Region", "Main asteroid belt", "catalogued"),
        ],
        "sources": [
            ("NASA Ceres facts", "https://science.nasa.gov/dwarf-planets/ceres/")
        ],
    },
    {
        "id": "vesta",
        "name": "4 Vesta",
        "kind": "Minor world · main belt",
        "horizons": "20000004;",
        "color": "#c8c5d4",
        "symbol": "✦",
        "about": "The second-most massive body in the main asteroid belt and a differentiated rocky protoplanet visited by NASA's Dawn mission.",
        "facts": [
            ("Mean radius", "262.7 km", "measured"),
            ("Region", "Main asteroid belt", "catalogued"),
        ],
        "sources": [("NASA Vesta facts", "https://science.nasa.gov/solar-system/asteroids/4-vesta/")],
    },
    {
        "id": "orcus",
        "name": "90482 Orcus",
        "kind": "Dwarf planet",
        "horizons": "20090482;",
        "color": "#9db4d2",
        "symbol": "✧",
        "about": "A large Kuiper belt plutino locked in a 2:3 orbital resonance with Neptune, accompanied by its moon Vanth.",
        "facts": [
            ("Mean radius", "about 455 km", "estimated"),
            ("Semi-major axis", "39.1 AU", "measured"),
        ],
        "sources": [("NASA Small-Body Database", "https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=Orcus")],
    },
    {
        "id": "haumea",
        "name": "Haumea",
        "kind": "Dwarf planet",
        "horizons": "20136108;",
        "color": "#dff0ff",
        "symbol": "✧",
        "about": "A fast-spinning rugby-ball-shaped dwarf planet in the Kuiper belt with crystalline water ice, two moons, and a ring.",
        "facts": [
            ("Rotation period", "3.9 hours", "measured"),
            ("Semi-major axis", "42.9 AU", "measured"),
        ],
        "sources": [("NASA Haumea facts", "https://science.nasa.gov/dwarf-planets/haumea/")],
    },
    {
        "id": "quaoar",
        "name": "50000 Quaoar",
        "kind": "Dwarf planet",
        "horizons": "20050000;",
        "color": "#d4a89c",
        "symbol": "✧",
        "about": "A classical Kuiper belt dwarf planet candidate possessing an unexpected dense ring well outside its Roche limit.",
        "facts": [
            ("Mean radius", "about 555 km", "estimated"),
            ("Semi-major axis", "43.5 AU", "measured"),
        ],
        "sources": [("NASA Small-Body Database", "https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=Quaoar")],
    },
    {
        "id": "makemake",
        "name": "Makemake",
        "kind": "Dwarf planet",
        "horizons": "20136472;",
        "color": "#e8b48e",
        "symbol": "✧",
        "about": "One of the brightest objects in the Kuiper belt, covered in frozen methane, ethane, and reddish tholins.",
        "facts": [
            ("Mean radius", "about 715 km", "measured"),
            ("Semi-major axis", "45.3 AU", "measured"),
        ],
        "sources": [("NASA Makemake facts", "https://science.nasa.gov/dwarf-planets/makemake/")],
    },
    {
        "id": "gonggong",
        "name": "225088 Gonggong",
        "kind": "Dwarf planet",
        "horizons": "20225088;",
        "color": "#df8e7f",
        "symbol": "✧",
        "about": "A reddish scattered-disk dwarf planet with a highly eccentric orbit reaching beyond 100 AU at aphelion.",
        "facts": [
            ("Mean radius", "about 615 km", "estimated"),
            ("Semi-major axis", "67.3 AU", "measured"),
        ],
        "sources": [("NASA Small-Body Database", "https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=Gonggong")],
    },
    {
        "id": "eris",
        "name": "Eris",
        "kind": "Dwarf planet",
        "horizons": "20136199;",
        "color": "#edf2fc",
        "symbol": "✧",
        "about": "The most massive known dwarf planet in the Solar System, orbiting in the scattered disk with its moon Dysnomia.",
        "facts": [
            ("Mean radius", "1,163 km", "measured"),
            ("Orbital period", "559 Earth years", "measured"),
        ],
        "sources": [("NASA Eris facts", "https://science.nasa.gov/dwarf-planets/eris/")],
    },
    {
        "id": "sedna",
        "name": "90377 Sedna",
        "kind": "Dwarf planet",
        "horizons": "20090377;",
        "color": "#e37e69",
        "symbol": "✧",
        "about": "A detached extreme trans-Neptunian dwarf planet whose 11,400-year orbit bridges the Kuiper belt and inner Oort cloud.",
        "facts": [
            ("Perihelion / Aphelion", "76 / ~937 AU", "measured"),
            ("Orbital period", "about 11,400 years", "estimated"),
        ],
        "sources": [("NASA Small-Body Database", "https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=Sedna")],
    },
    {
        "id": "halley",
        "name": "1P/Halley",
        "kind": "Periodic comet",
        "horizons": "DES=1P/Halley;",
        "color": "#a9ffe0",
        "symbol": "☄",
        "about": "A short-period comet visible from Earth about once every 76 years. Its orbit carries it from the inner Solar System far beyond Neptune.",
        "facts": [
            ("Orbital period", "about 76 years", "estimated"),
            ("Last perihelion", "1986", "measured"),
        ],
        "sources": [
            (
                "NASA Solar System Exploration",
                "https://science.nasa.gov/solar-system/comets/1p-halley/",
            )
        ],
    },
]

_body_by_id = {body["id"]: body for body in BODIES}

# Physical and observational profile fields used by the object cards and the
# field-note panel. Values are rounded public reference values, kept local so
# the atlas remains offline. Distances are mean orbital radii in AU.
BODY_DETAILS = {
    "sun": {
        "image": "sun.jpg",
        "radiusKm": 695700,
        "massKg": 1.989e30,
        "gravity": 274.0,
        "dayHours": 609.12,
        "yearDays": 0.0,
        "tempC": 5505,
        "moons": 0,
        "magnitude": -26.74,
        "distanceAu": 0.0,
        "funFact": "Every second the Sun converts about 600 million tonnes of hydrogen into helium in its core.",
    },
    "mercury": {
        "image": "mercury.jpg",
        "radiusKm": 2439.7,
        "massKg": 3.301e23,
        "gravity": 3.7,
        "dayHours": 1407.6,
        "yearDays": 87.97,
        "tempC": 167,
        "moons": 0,
        "magnitude": -2.48,
        "distanceAu": 0.387,
        "funFact": "A day on Mercury lasts about two-thirds of its year, so sunrise to sunrise takes two Mercurian years.",
    },
    "venus": {
        "image": "venus.jpg",
        "radiusKm": 6051.8,
        "massKg": 4.867e24,
        "gravity": 8.87,
        "dayHours": -5832.5,
        "yearDays": 224.7,
        "tempC": 464,
        "moons": 0,
        "magnitude": -4.92,
        "distanceAu": 0.723,
        "funFact": "Venus spins backwards compared with almost every other planet, and its day is longer than its year.",
    },
    "earth": {
        "image": "earth.jpg",
        "radiusKm": 6371,
        "massKg": 5.972e24,
        "gravity": 9.81,
        "dayHours": 23.93,
        "yearDays": 365.26,
        "tempC": 15,
        "moons": 1,
        "magnitude": -3.99,
        "distanceAu": 1.0,
        "funFact": "Earth is the only place where liquid water is known to be stable on the surface for long periods.",
    },
    "moon": {
        "image": "moon.jpg",
        "radiusKm": 1737.4,
        "massKg": 7.342e22,
        "gravity": 1.62,
        "dayHours": 708.7,
        "yearDays": 27.32,
        "tempC": -20,
        "moons": 0,
        "magnitude": -12.74,
        "distanceAu": 1.0,
        "funFact": "The Moon is drifting away from Earth by about 3.8 cm every year.",
    },
    "mars": {
        "image": "mars.jpg",
        "radiusKm": 3389.5,
        "massKg": 6.417e23,
        "gravity": 3.71,
        "dayHours": 24.62,
        "yearDays": 686.98,
        "tempC": -65,
        "moons": 2,
        "magnitude": -2.94,
        "distanceAu": 1.524,
        "funFact": "Olympus Mons on Mars rises roughly 22 km, nearly three times the height of Mount Everest.",
    },
    "jupiter": {
        "image": "jupiter.jpg",
        "radiusKm": 69911,
        "massKg": 1.898e27,
        "gravity": 24.79,
        "dayHours": 9.93,
        "yearDays": 4332.59,
        "tempC": -110,
        "moons": 115,   # known moons of the planets: ssd.jpl.nasa.gov/sats/discovery.html, December 2026
        "magnitude": -2.94,
        "distanceAu": 5.203,
        "funFact": "Jupiter is more massive than every other planet in the Solar System combined.",
    },
    "saturn": {
        "image": "saturn.jpg",
        "radiusKm": 58232,
        "massKg": 5.683e26,
        "gravity": 10.44,
        "dayHours": 10.7,
        "yearDays": 10759.22,
        "tempC": -140,
        "moons": 293,
        "magnitude": 0.46,
        "distanceAu": 9.537,
        "funFact": "Saturn's average density is lower than water, so it would float in a sufficiently large ocean.",
    },
    "uranus": {
        "image": "uranus.jpg",
        "radiusKm": 25362,
        "massKg": 8.681e25,
        "gravity": 8.87,
        "dayHours": -17.24,
        "yearDays": 30688.5,
        "tempC": -195,
        "moons": 29,
        "magnitude": 5.38,
        "distanceAu": 19.19,
        "funFact": "Uranus is tilted almost 98 degrees, so it rolls around the Sun on its side.",
    },
    "neptune": {
        "image": "neptune.jpg",
        "radiusKm": 24622,
        "massKg": 1.024e26,
        "gravity": 11.15,
        "dayHours": 16.11,
        "yearDays": 60182.0,
        "tempC": -200,
        "moons": 16,
        "magnitude": 7.67,
        "distanceAu": 30.07,
        "funFact": "Neptune has the fastest winds in the Solar System, reaching more than 2,000 km/h.",
    },
    "pluto": {
        "image": "pluto.jpg",
        "radiusKm": 1188.3,
        "massKg": 1.303e22,
        "gravity": 0.62,
        "dayHours": 153.3,
        "yearDays": 90560.0,
        "tempC": -225,
        "moons": 5,
        "magnitude": 14.0,
        "distanceAu": 39.48,
        "funFact": "Pluto's heart-shaped nitrogen glacier, Sputnik Planitia, is larger than the state of Texas.",
    },
    "ceres": {
        "image": "ceres.jpg",
        "radiusKm": 469.7,
        "massKg": 9.384e20,
        "gravity": 0.27,
        "dayHours": 9.07,
        "yearDays": 1681.63,
        "tempC": -105,
        "moons": 0,
        "magnitude": 7.6,
        "distanceAu": 2.77,
        "funFact": "Ceres holds about one quarter of the estimated total mass of the asteroid belt.",
    },
    "halley": {
        "image": "halley.jpg",
        "radiusKm": 5.5,
        "massKg": 2.2e14,
        "gravity": 0.0005,
        "dayHours": 52.8,
        "yearDays": 27480.0,
        "tempC": -70,
        "moons": 0,
        "magnitude": 15.0,
        "distanceAu": 17.8,
        "funFact": "Halley's Comet returns roughly every 76 years; the next perihelion is expected around 2061.",
    },
    "vesta": {"image": "vesta.jpg", "radiusKm": 262.7, "massKg": 2.59e20, "gravity": 0.25, "dayHours": 5.34, "yearDays": 1326.8, "tempC": -188, "moons": 0, "magnitude": 5.2, "distanceAu": 2.36, "funFact": "Rheasilvia, a giant impact crater on Vesta's south pole, rises higher than Mauna Kea from its floor."},
    "orcus": {"image": "charon.jpg", "radiusKm": 455.0, "massKg": 6.3e20, "gravity": 0.20, "dayHours": 13.19, "yearDays": 89359.0, "tempC": -229, "moons": 1, "magnitude": 19.1, "distanceAu": 39.12, "funFact": "Orcus orbits nearly opposite Pluto in the same 2:3 resonance with Neptune, earning it the nickname 'anti-Pluto'."},
    "haumea": {"image": "enceladus.jpg", "radiusKm": 780.0, "massKg": 4.01e21, "gravity": 0.40, "dayHours": 3.92, "yearDays": 102662.0, "tempC": -241, "moons": 2, "magnitude": 17.3, "distanceAu": 42.91, "funFact": "Haumea spins so fast that centrifugal force stretches it into a triaxial ellipsoid nearly twice as long as it is tall."},
    "quaoar": {"image": "pluto.jpg", "radiusKm": 555.0, "massKg": 1.2e21, "gravity": 0.26, "dayHours": 17.68, "yearDays": 104692.0, "tempC": -229, "moons": 1, "magnitude": 18.6, "distanceAu": 43.47, "funFact": "Quaoar hosts an outer ring over seven planetary radii away, defying the classical Roche limit."},
    "makemake": {"image": "mars.jpg", "radiusKm": 715.0, "massKg": 3.1e21, "gravity": 0.50, "dayHours": 22.83, "yearDays": 111233.0, "tempC": -239, "moons": 1, "magnitude": 17.0, "distanceAu": 45.26, "funFact": "Makemake is the second brightest object in the Kuiper Belt after Pluto and glows with frozen methane."},
    "gonggong": {"image": "mars.jpg", "radiusKm": 615.0, "massKg": 1.75e21, "gravity": 0.30, "dayHours": 22.40, "yearDays": 201583.0, "tempC": -243, "moons": 1, "magnitude": 21.3, "distanceAu": 67.28, "funFact": "Its red surface color is thought to come from methane frost darkened by cosmic irradiation into reddish hydrocarbons."},
    "eris": {"image": "pluto.jpg", "radiusKm": 1163.0, "massKg": 1.646e22, "gravity": 0.82, "dayHours": 25.9, "yearDays": 205472.0, "tempC": -243, "moons": 1, "magnitude": 18.7, "distanceAu": 68.15, "funFact": "The discovery of Eris in 2005 prompted the IAU to establish the formal 'dwarf planet' classification."},
    "sedna": {"image": "mars.jpg", "radiusKm": 497.5, "massKg": 1.0e21, "gravity": 0.27, "dayHours": 10.27, "yearDays": 4485811.0, "tempC": -261, "moons": 0, "magnitude": 20.8, "distanceAu": 532.3, "funFact": "A full orbital year on Sedna lasts over 11,400 Earth years, carrying it out to nearly 940 AU."},
}
for _body in BODIES:
    _body.update(BODY_DETAILS.get(_body["id"], {}))
    _image = _body.get("image")
    if (
        _image
        and (
            OPENSPACE_ROOT / "sync" / "http" / "userinterface_maps" / "1" / _image
        ).is_file()
    ):
        _body["imageUrl"] = (
            "/data/openspace-0.22.1/sync/http/userinterface_maps/1/" + _image
        )
    if (DATA_ROOT / "worldmaps" / f"{_body['id']}.png").is_file():
        _body["imageUrl"] = f"/data/worldmaps/{_body['id']}.png"
    if not _body.get("imageUrl") and _body["id"] == "sun":
        _body["imageUrl"] = "/data/openspace-0.22.1/sync/http/sun_textures/4/sun.jpg"

CATALOG_META = {
    "stars": {"label": "Star", "unit": "pc", "frame": "Galactic"},
    "exoplanets": {"label": "Exoplanet system", "unit": "pc", "frame": "Galactic"},
    "exoplanet-candidates": {"label": "Exoplanet candidate", "unit": "pc", "frame": "Galactic"},
    "white-dwarfs": {"label": "White dwarf", "unit": "pc", "frame": "Galactic"},
    "h2-regions": {"label": "H II star-forming region", "unit": "pc", "frame": "Galactic"},
    "ob-associations": {"label": "OB stellar association", "unit": "pc", "frame": "Galactic"},
    "milky-way": {"label": "Milky Way structure point", "unit": "kpc", "frame": "Galactocentric"},
    "galaxies": {"label": "Galaxy", "unit": "Mpc", "frame": "Supergalactic"},
    "abell-clusters": {"label": "Abell galaxy cluster", "unit": "Mpc", "frame": "Supergalactic"},
    "superclusters": {"label": "Galaxy supercluster", "unit": "Mpc", "frame": "Galactic"},
    "cosmic-voids": {"label": "Cosmic void", "unit": "Mpc", "frame": "Galactic"},
    "wmap-cmb": {"label": "WMAP CMB source", "unit": "Mpc", "frame": "Galactic"},
    "quasars": {"label": "Quasar", "unit": "Mpc", "frame": "Galactic"},
    "pulsars": {"label": "Pulsar", "unit": "pc", "frame": "Galactic"},
    "globular-clusters": {"label": "Globular cluster", "unit": "pc", "frame": "Galactic"},
    "open-clusters": {"label": "Open cluster", "unit": "pc", "frame": "Galactic"},
    "nebulae": {"label": "Planetary nebula", "unit": "pc", "frame": "Galactic"},
    "supernova-remnants": {"label": "Supernova remnant", "unit": "pc", "frame": "Galactic"},
    "brown-dwarfs": {"label": "Brown dwarf", "unit": "pc", "frame": "Galactic"},
    "nearby-galaxies": {"label": "Nearby galaxy", "unit": "Mpc", "frame": "Galactic"},
    "2mass": {"label": "2MASS source", "unit": "Mpc", "frame": "Galactic"},
    "sloan-dss": {"label": "SDSS source", "unit": "Mpc", "frame": "Galactic"},
    "6df": {"label": "6dF source", "unit": "Mpc", "frame": "Galactic"},
    "2df": {"label": "2dF source", "unit": "Mpc", "frame": "Galactic"},
    "named-stars": {"label": "Named star", "unit": "pc", "frame": "Galactic"},
    "sun-neighborhood": {"label": "Nearby star", "unit": "pc", "frame": "Galactic"},
    "local-home": {"label": "Local home", "unit": "Mpc", "frame": "Supergalactic"},
    "star-orbits": {"label": "Galactic star orbit", "unit": "pc", "frame": "Galactic"},
    "star-uncertainty": {"label": "Parallax track", "unit": "pc", "frame": "Galactic"},
    "galaxy-groups": {"label": "Galaxy group", "unit": "Mpc", "frame": "Supergalactic"},
    "galaxy-clusters": {"label": "Galaxy cluster", "unit": "Mpc", "frame": "Supergalactic"},
    "exgal-milkyway": {"label": "Extragalactic Milky Way", "unit": "Mpc", "frame": "Galactic"},
    "planck-cmb": {"label": "Planck CMB sphere", "unit": "Mpc", "frame": "Galactic"},
    "cobe-cmb": {"label": "COBE CMB sphere", "unit": "Mpc", "frame": "Galactic"},
}
CATALOG_LABELS = {key: meta["label"] for key, meta in CATALOG_META.items()}

# IAU constellation abbreviations and full names, used by the local
# boundary-line renderer and the in-scene constellation labels.
CONSTELLATION_NAMES = {
    "And": "Andromeda",
    "Ant": "Antlia",
    "Aps": "Apus",
    "Aqr": "Aquarius",
    "Aql": "Aquila",
    "Ara": "Ara",
    "Ari": "Aries",
    "Aur": "Auriga",
    "Boo": "Boötes",
    "Cae": "Caelum",
    "Cam": "Camelopardalis",
    "Cap": "Capricornus",
    "Car": "Carina",
    "Cas": "Cassiopeia",
    "Cen": "Centaurus",
    "Cep": "Cepheus",
    "Cet": "Cetus",
    "Cha": "Chamaeleon",
    "Cir": "Circinus",
    "CMa": "Canis Major",
    "CMi": "Canis Minor",
    "Cnc": "Cancer",
    "Col": "Columba",
    "Com": "Coma Berenices",
    "CrA": "Corona Australis",
    "CrB": "Corona Borealis",
    "Crt": "Crater",
    "Cru": "Crux",
    "Crv": "Corvus",
    "CVn": "Canes Venatici",
    "Cyg": "Cygnus",
    "Del": "Delphinus",
    "Dor": "Dorado",
    "Dra": "Draco",
    "Equ": "Equuleus",
    "Eri": "Eridanus",
    "For": "Fornax",
    "Gem": "Gemini",
    "Gru": "Grus",
    "Her": "Hercules",
    "Hor": "Horologium",
    "Hya": "Hydra",
    "Hyi": "Hydrus",
    "Ind": "Indus",
    "Lac": "Lacerta",
    "Leo": "Leo",
    "LMi": "Leo Minor",
    "Lep": "Lepus",
    "Lib": "Libra",
    "Lup": "Lupus",
    "Lyn": "Lynx",
    "Lyr": "Lyra",
    "Men": "Mensa",
    "Mic": "Microscopium",
    "Mon": "Monoceros",
    "Mus": "Musca",
    "Nor": "Norma",
    "Oct": "Octans",
    "Oph": "Ophiuchus",
    "Ori": "Orion",
    "Pav": "Pavo",
    "Peg": "Pegasus",
    "Per": "Perseus",
    "Phe": "Phoenix",
    "Pic": "Pictor",
    "Psc": "Pisces",
    "PsA": "Piscis Austrinus",
    "Pup": "Puppis",
    "Pyx": "Pyxis",
    "Ret": "Reticulum",
    "Scl": "Sculptor",
    "Sco": "Scorpius",
    "Sct": "Scutum",
    "Ser": "Serpens",
    "Sex": "Sextans",
    "Sge": "Sagitta",
    "Sgr": "Sagittarius",
    "Tau": "Taurus",
    "Tel": "Telescopium",
    "Tri": "Triangulum",
    "TrA": "Triangulum Australe",
    "Tuc": "Tucana",
    "UMa": "Ursa Major",
    "UMi": "Ursa Minor",
    "Vel": "Vela",
    "Vir": "Virgo",
    "Vol": "Volans",
    "Vul": "Vulpecula",
}
CONSTELLATION_LOOKUP = {
    **{key.upper(): value for key, value in CONSTELLATION_NAMES.items()},
    "SER1": "Serpens Caput",
    "SER2": "Serpens Cauda",
}


def julian_date(value: datetime) -> float:
    return value.timestamp() / 86400.0 + 2440587.5


OBLIQUITY = math.radians(23.439291111)

# IAU/SPICE rotation matrix from Galactic (l=0, b=0 along +X; l=90 along +Y)
# to Equatorial J2000 / ICRS.
GALACTIC_TO_J2000 = (
    (-0.054875539390, 0.494109453633, -0.867666135681),
    (-0.873437104725, -0.444829594298, -0.198076389622),
    (-0.483834991775, 0.746982248696, 0.455983794523),
)

# OpenSpace Digital Universe Supergalactic basis vectors (rows of transforms.asset)
# transposed into column vectors mapping Supergalactic XYZ -> Galactic XYZ.
SUPERGALACTIC_TO_GALACTIC = (
    (-0.7357425748, -0.074553778365, 0.67314530211),
    (0.67726129641, -0.080991471307, 0.73127116582),
    (0.0, 0.9939225904, 0.11008126223),
)


def supergalactic_to_galactic(x: float, y: float, z: float) -> tuple[float, float, float]:
    m = SUPERGALACTIC_TO_GALACTIC
    return (
        m[0][0] * x + m[0][1] * y + m[0][2] * z,
        m[1][0] * x + m[1][1] * y + m[1][2] * z,
        m[2][0] * x + m[2][1] * y + m[2][2] * z,
    )


def galactic_to_equatorial(x: float, y: float, z: float) -> tuple[float, float]:
    """RA/Dec in degrees (J2000) for a Galactic Cartesian vector."""
    m = GALACTIC_TO_J2000
    eq_x = m[0][0] * x + m[0][1] * y + m[0][2] * z
    eq_y = m[1][0] * x + m[1][1] * y + m[1][2] * z
    eq_z = m[2][0] * x + m[2][1] * y + m[2][2] * z
    radius = math.sqrt(eq_x * eq_x + eq_y * eq_y + eq_z * eq_z) or 1.0
    ra = math.degrees(math.atan2(eq_y, eq_x)) % 360.0
    dec = math.degrees(math.asin(max(-1.0, min(1.0, eq_z / radius))))
    return ra, dec


def equatorial_angles(x: float, y: float, z: float) -> tuple[float, float]:
    """RA/Dec in degrees for an ecliptic J2000 vector."""
    y_eq = math.cos(OBLIQUITY) * y - math.sin(OBLIQUITY) * z
    z_eq = math.sin(OBLIQUITY) * y + math.cos(OBLIQUITY) * z
    radius = math.sqrt(x * x + y_eq * y_eq + z_eq * z_eq) or 1.0
    ra = math.degrees(math.atan2(y_eq, x)) % 360.0
    dec = math.degrees(math.asin(max(-1.0, min(1.0, z_eq / radius))))
    return ra, dec


def gmst_degrees(julian_day: float) -> float:
    centuries = (julian_day - 2451545.0) / 36525.0
    theta = (
        280.46061837
        + 360.98564736629 * (julian_day - 2451545.0)
        + 0.000387933 * centuries * centuries
        - centuries**3 / 38710000.0
    )
    return theta % 360.0


def horizontal_angles(
    ra_deg: float, dec_deg: float, julian_day: float, lat: float, lon: float
) -> tuple[float, float]:
    lst = gmst_degrees(julian_day) + lon
    hour_angle = math.radians((lst - ra_deg) % 360.0)
    ra, dec, latitude = map(math.radians, (ra_deg, dec_deg, lat))
    altitude = math.asin(
        math.sin(latitude) * math.sin(dec)
        + math.cos(latitude) * math.cos(dec) * math.cos(hour_angle)
    )
    azimuth = math.atan2(
        -math.sin(hour_angle) * math.cos(dec),
        math.sin(dec) * math.cos(latitude)
        - math.cos(dec) * math.sin(latitude) * math.cos(hour_angle),
    )
    return math.degrees(altitude), math.degrees(azimuth) % 360.0


def clock_label(hours: float) -> str:
    hours = hours % 24.0
    minutes = int(round(hours * 60)) % (24 * 60)
    return f"{minutes // 60:02d}:{minutes % 60:02d} UTC"


def rise_set_for(
    ra_deg: float,
    dec_deg: float,
    date: datetime,
    lat: float,
    lon: float,
    is_sun: bool = False,
) -> dict:
    """Scan a UTC day for altitude crossings; robust for circumpolar objects."""
    midnight = date.replace(hour=0, minute=0, second=0, microsecond=0)
    jd0 = julian_date(midnight)
    horizon = -0.833
    rise = set_time = None
    transit_hour = 0.0
    transit_alt = -90.0
    previous = None
    for step in range(0, 24 * 60 + 5, 5):
        hour = step / 60.0
        altitude, azimuth = horizontal_angles(
            ra_deg, dec_deg, jd0 + hour / 24.0, lat, lon
        )
        if altitude > transit_alt:
            transit_alt, transit_hour = altitude, hour
        if previous is not None and previous[1] < horizon <= altitude:
            fraction = (horizon - previous[1]) / max(1e-9, altitude - previous[1])
            rise = previous[0] + (hour - previous[0]) * fraction
        if previous is not None and previous[1] >= horizon > altitude:
            fraction = (previous[1] - horizon) / max(1e-9, previous[1] - altitude)
            set_time = previous[0] + (hour - previous[0]) * fraction
        previous = (hour, altitude, azimuth)
    if rise is None and set_time is None:
        if transit_alt >= horizon:
            status = (
                "Midnight sun · above horizon 24h"
                if is_sun
                else "Circumpolar · above the horizon all day"
            )
            rise_label = set_label = "Circumpolar"
        else:
            status = (
                "Polar night · below horizon"
                if is_sun
                else "Below the horizon all day"
            )
            rise_label = set_label = "Not visible"
    else:
        rise_label = clock_label(rise) if rise is not None else "Already risen"
        set_label = clock_label(set_time) if set_time is not None else "Stays up"
        if is_sun:
            status = "Above horizon today" if transit_alt > horizon else "Briefly above horizon"
        else:
            status = "Visible tonight" if transit_alt > horizon else "Briefly visible"
    return {
        "rise": rise_label,
        "set": set_label,
        "transit": clock_label(transit_hour),
        "transitAltitude": round(transit_alt, 1),
        "status": status,
    }


def attach_observing(payload: dict, lat: float, lon: float) -> None:
    """Add topocentric RA/Dec and rise/set notes to a positions payload."""
    positions = payload.get("positions") or []
    by_id = {item["id"]: item for item in positions}
    earth = by_id.get("earth")
    if earth is None:
        return
    date = datetime.fromisoformat(payload["epoch"]).replace(tzinfo=timezone.utc)
    midnight = date.replace(hour=0, minute=0, second=0, microsecond=0)
    jd_now = julian_date(date)
    for record in positions:
        body_id = record["id"]
        if body_id == "earth":
            continue
        if body_id == "sun":
            gx, gy, gz = (-earth["x"], -earth["y"], -earth["z"])
        else:
            gx = record["x"] - earth["x"]
            gy = record["y"] - earth["y"]
            gz = record["z"] - earth["z"]
        ra, dec = equatorial_angles(gx, gy, gz)
        altitude, azimuth = horizontal_angles(ra, dec, jd_now, lat, lon)
        record["observing"] = {
            "ra": round(ra, 4),
            "dec": round(dec, 4),
            "altitude": round(altitude, 2),
            "azimuth": round(azimuth, 2),
            **rise_set_for(ra, dec, midnight, lat, lon, is_sun=(body_id == "sun")),
        }
    payload["observer"] = {
        "latitude": round(lat, 4),
        "longitude": round(lon, 4),
        "timezone": "UTC",
    }


def wrap_radians(value: float) -> float:
    return value % (2.0 * math.pi)


def solve_kepler(mean_anomaly: float, eccentricity: float) -> float:
    """Solve E - e sin(E) = M with Newton iteration; angles are radians."""
    mean_anomaly = (mean_anomaly + math.pi) % (2.0 * math.pi) - math.pi
    eccentric_anomaly = (
        mean_anomaly
        if eccentricity < 0.8
        else math.copysign(math.pi, mean_anomaly or 1.0)
    )
    for _ in range(20):
        delta = (
            eccentric_anomaly
            - eccentricity * math.sin(eccentric_anomaly)
            - mean_anomaly
        ) / (1.0 - eccentricity * math.cos(eccentric_anomaly))
        eccentric_anomaly -= delta
        if abs(delta) < 1e-13:
            break
    return eccentric_anomaly


def orbital_plane_xyz(
    a: float,
    e: float,
    inclination_deg: float,
    node_deg: float,
    argument_deg: float,
    eccentric_anomaly: float,
) -> tuple[float, float, float]:
    inclination, node, argument = map(
        math.radians, (inclination_deg, node_deg, argument_deg)
    )
    x_orbit = a * (math.cos(eccentric_anomaly) - e)
    y_orbit = a * math.sqrt(max(0.0, 1.0 - e * e)) * math.sin(eccentric_anomaly)
    cw, sw = math.cos(argument), math.sin(argument)
    ci, si = math.cos(inclination), math.sin(inclination)
    cn, sn = math.cos(node), math.sin(node)
    x = (cw * cn - sw * sn * ci) * x_orbit + (-sw * cn - cw * sn * ci) * y_orbit
    y = (cw * sn + sw * cn * ci) * x_orbit + (-sw * sn + cw * cn * ci) * y_orbit
    z = (sw * si) * x_orbit + (cw * si) * y_orbit
    return x, y, z


def rotate_orbital_plane(
    a: float,
    e: float,
    inclination_deg: float,
    node_deg: float,
    argument_deg: float,
    mean_anomaly_deg: float,
) -> tuple[float, float, float]:
    eccentric_anomaly = solve_kepler(math.radians(mean_anomaly_deg), e)
    return orbital_plane_xyz(
        a, e, inclination_deg, node_deg, argument_deg, eccentric_anomaly
    )


def planet_position(key: str, julian_day: float) -> tuple[float, float, float]:
    base = ORBIT_DATA["planets"][key]
    rates = base["rates"]
    centuries = (julian_day - 2451545.0) / 36525.0
    values = {
        name: base[name] + rates[name] * centuries
        for name in ("a", "e", "i", "L", "peri", "node")
    }
    argument = values["peri"] - values["node"]
    mean_anomaly = values["L"] - values["peri"]
    return rotate_orbital_plane(
        values["a"], values["e"], values["i"], values["node"], argument, mean_anomaly
    )


def moon_relative_position(julian_day: float) -> tuple[float, float, float]:
    elements = ORBIT_DATA["moon"]
    days = julian_day - 2451545.0
    longitude = (
        elements["mean_longitude_deg"] + elements["mean_longitude_rate_deg_day"] * days
    )
    perihelion = (
        elements["longitude_perihelion_deg"]
        + elements["longitude_perihelion_rate_deg_day"] * days
    )
    node = (
        elements["ascending_node_deg"] + elements["ascending_node_rate_deg_day"] * days
    )
    return rotate_orbital_plane(
        elements["a_au"],
        elements["e"],
        elements["i_deg"],
        node,
        perihelion - node,
        longitude - perihelion,
    )


def small_body_position(
    elements: dict, julian_day: float
) -> tuple[float, float, float]:
    days = julian_day - elements["epoch_jd_tdb"]
    mean_motion = math.degrees(0.01720209895 / (elements["a_au"] ** 1.5))
    mean_anomaly = elements["mean_anomaly_deg"] + mean_motion * days
    return rotate_orbital_plane(
        elements["a_au"],
        elements["e"],
        elements["i_deg"],
        elements["node_deg"],
        elements["argument_perihelion_deg"],
        mean_anomaly,
    )


def small_body(body_id: str, jd: float) -> tuple[tuple[float, float, float], str]:
    """Position in AU and where it comes from: JPL's path, or a two-body orbit without it."""
    xyz = smallbodies.position(body_id, jd)
    if xyz:
        return xyz, smallbodies.SOURCE
    elements = smallbodies.elements(body_id, jd) or ORBIT_DATA["small_bodies"][body_id]
    return small_body_position(elements, jd), "JPL osculating elements; two-body propagation"


def vector_record(object_id: str, xyz: tuple[float, float, float], method: str) -> dict:
    x, y, z = (float(value) for value in xyz)
    return {
        "id": object_id,
        "x": x,
        "y": y,
        "z": z,
        "distanceAu": math.sqrt(x * x + y * y + z * z),
        "method": method,
        "status": "modelled",
    }


def positions_for(epoch: str) -> dict:
    date = datetime.fromisoformat(epoch).replace(tzinfo=timezone.utc)
    if not 1800 <= date.year <= 2050:
        raise ValueError(
            "The local planet model is fitted for dates from 1800 through 2050. Choose a date in that range."
        )
    jd = julian_date(date)
    model = ORBIT_DATA["position_model"]
    emb = planet_position("earth_moon_barycenter", jd)
    moon_relative = moon_relative_position(jd)
    moon_mass_fraction = 0.0121505856
    earth = tuple(
        emb[index] - moon_mass_fraction * moon_relative[index] for index in range(3)
    )
    moon = tuple(
        emb[index] + (1.0 - moon_mass_fraction) * moon_relative[index]
        for index in range(3)
    )
    positions = [vector_record("sun", (0.0, 0.0, 0.0), "heliocentric origin")]
    for body in BODIES:
        body_id = body["id"]
        if body_id in ("sun", "moon"):
            continue
        if body_id == "earth":
            xyz, method = (
                earth,
                "JPL Earth-Moon barycenter elements with local lunar correction",
            )
        elif body_id in ORBIT_DATA["planets"]:
            xyz, method = (
                planet_position(body_id, jd),
                "JPL approximate planetary elements; Keplerian model",
            )
        elif body_id in ORBIT_DATA["small_bodies"]:
            xyz, method = small_body(body_id, jd)
        else:
            continue
        positions.append(vector_record(body_id, xyz, method))
    positions.append(vector_record("moon", moon, "simplified local lunar mean orbit"))
    return {
        "epoch": epoch,
        "source": "Local parameter files",
        "model": "Keplerian approximation",
        "validRange": "1800-2050",
        "parameterSnapshot": model["planet_source"],
        "parameterSnapshotDate": ORBIT_DATA["snapshot_date"],
        "calculatedAt": datetime.now(timezone.utc).isoformat(),
        "positions": positions,
        "errors": [],
    }


def _spice_ready() -> bool:
    return spice is not None and all(p.is_file() for p in SPICE_KERNELS)


def _ensure_spice_loaded() -> None:
    global SPICE_LOADED
    if spice is None:
        raise ValueError("The bundled SPICE runtime is unavailable.")
    if not SPICE_LOADED:
        missing = [str(path) for path in SPICE_KERNELS if not path.is_file()]
        if missing:
            raise ValueError(
                "A required local SPICE kernel is missing: " + ", ".join(missing)
            )
        for path in SPICE_KERNELS:
            spice.furnsh(str(path))
        SPICE_LOADED = True


def _spice_body_ecliptic(target: str, et: float) -> tuple[float, float, float]:
    state = spice.spkezr(target, et, "J2000", "NONE", "SUN")[0]
    x, y, z = state[:3]
    return (
        x / 149597870.7,
        (math.cos(OBLIQUITY) * y + math.sin(OBLIQUITY) * z) / 149597870.7,
        (-math.sin(OBLIQUITY) * y + math.cos(OBLIQUITY) * z) / 149597870.7,
    )


def spice_positions_for(epoch: str) -> dict:
    if spice is None:
        raise ValueError("The bundled SPICE runtime is unavailable.")
    date = datetime.fromisoformat(epoch).replace(tzinfo=timezone.utc)
    if not 1850 <= date.year <= 2150:
        raise ValueError("The local DE430 kernel covers dates from 1850 through 2150.")
    with SPICE_LOCK:
        _ensure_spice_loaded()
        et = spice.utc2et(date.strftime("%Y-%m-%dT%H:%M:%S"))
        positions = [vector_record("sun", (0.0, 0.0, 0.0), "DE430 heliocentric origin")]
        for body_id, target in SPICE_TARGETS.items():
            positions.append(
                vector_record(
                    body_id,
                    _spice_body_ecliptic(target, et),
                    "JPL DE430 SPICE kernel; geometric J2000 vector from Sun",
                )
            )
        jd = julian_date(date)
        for body_id in ORBIT_DATA["small_bodies"]:
            if body_id in SPICE_TARGETS:
                continue
            positions.append(vector_record(body_id, *small_body(body_id, jd)))
    return {
        "epoch": epoch,
        "source": "Bundled OpenSpace DE430 SPK and NAIF leap-seconds kernel",
        "model": "JPL DE430 SPICE ephemeris; JPL Horizons paths for small bodies",
        "validRange": "1850-2150",
        "parameterSnapshot": "DE430 planetary ephemeris kernel",
        "parameterSnapshotDate": "DE430",
        "calculatedAt": datetime.now(timezone.utc).isoformat(),
        "positions": positions,
        "errors": [],
    }


def orbit_paths_for(epoch: str, samples: int = 180) -> dict:
    """Return full osculating Kepler paths in heliocentric AU coordinates."""
    date = datetime.fromisoformat(epoch.replace("Z", "+00:00"))
    if date.tzinfo is None:
        date = date.replace(tzinfo=timezone.utc)
    jd = julian_date(date)
    paths = []
    for body_id, element_key in (
        (key, key) for key in ORBIT_DATA["planets"] if key != "earth_moon_barycenter"
    ):
        base = ORBIT_DATA["planets"][element_key]
        centuries = (jd - 2451545.0) / 36525.0
        rates = base["rates"]
        values = {
            name: base[name] + rates[name] * centuries
            for name in ("a", "e", "i", "L", "peri", "node")
        }
        current_anomaly = values["L"] - values["peri"]
        xyz = [
            rotate_orbital_plane(
                values["a"],
                values["e"],
                values["i"],
                values["node"],
                values["peri"] - values["node"],
                current_anomaly + 360.0 * index / samples,
            )
            for index in range(samples + 1)
        ]
        paths.append(
            {
                "id": body_id,
                "points": xyz,
                "source": "JPL approximate osculating elements",
            }
        )

    earth_base = ORBIT_DATA["planets"]["earth_moon_barycenter"]
    centuries = (jd - 2451545.0) / 36525.0
    earth_values = {
        name: earth_base[name] + earth_base["rates"][name] * centuries
        for name in ("a", "e", "i", "L", "peri", "node")
    }
    earth_anomaly = earth_values["L"] - earth_values["peri"]
    earth_path = [
        rotate_orbital_plane(
            earth_values["a"],
            earth_values["e"],
            earth_values["i"],
            earth_values["node"],
            earth_values["peri"] - earth_values["node"],
            earth_anomaly + 360.0 * index / samples,
        )
        for index in range(samples + 1)
    ]
    paths.append(
        {
            "id": "earth",
            "points": earth_path,
            "source": "JPL approximate Earth-Moon barycenter elements",
        }
    )

    for body_id, stored in ORBIT_DATA["small_bodies"].items():
        elements = smallbodies.elements(body_id, jd) or stored
        start_e = solve_kepler(
            math.radians(elements["mean_anomaly_deg"]), elements["e"]
        )
        xyz = [
            orbital_plane_xyz(
                elements["a_au"],
                elements["e"],
                elements["i_deg"],
                elements["node_deg"],
                elements["argument_perihelion_deg"],
                start_e + 2.0 * math.pi * index / samples,
            )
            for index in range(samples + 1)
        ]
        paths.append(
            {"id": body_id, "points": xyz, "source": "JPL osculating elements"}
        )

    moon = ORBIT_DATA["moon"]
    lunar_days = jd - 2451545.0
    moon_longitude = (
        moon["mean_longitude_deg"] + moon["mean_longitude_rate_deg_day"] * lunar_days
    )
    moon_perihelion = (
        moon["longitude_perihelion_deg"]
        + moon["longitude_perihelion_rate_deg_day"] * lunar_days
    )
    moon_node = (
        moon["ascending_node_deg"] + moon["ascending_node_rate_deg_day"] * lunar_days
    )
    moon_anomaly = moon_longitude - moon_perihelion
    earth_now = planet_position("earth_moon_barycenter", jd)
    moon_relative = [
        rotate_orbital_plane(
            moon["a_au"],
            moon["e"],
            moon["i_deg"],
            moon_node,
            moon_perihelion - moon_node,
            moon_anomaly + 360.0 * index / samples,
        )
        for index in range(samples + 1)
    ]
    paths.append(
        {
            "id": "moon",
            "points": [
                tuple(earth_now[i] + p[i] for i in range(3)) for p in moon_relative
            ],
            "source": "Simplified local lunar mean orbit",
        }
    )
    return {
        "epoch": epoch,
        "units": "AU",
        "model": "Keplerian osculating orbit paths",
        "samples": samples,
        "paths": paths,
    }


def _single_kepler_position(
    object_id: str, jd: float
) -> tuple[tuple[float, float, float], str] | None:
    if object_id == "sun":
        return (0.0, 0.0, 0.0), "heliocentric origin"
    if object_id in ("earth", "moon"):
        emb = planet_position("earth_moon_barycenter", jd)
        moon_relative = moon_relative_position(jd)
        moon_mass_fraction = 0.0121505856
        if object_id == "earth":
            return (
                tuple(emb[i] - moon_mass_fraction * moon_relative[i] for i in range(3)),
                "JPL Earth-Moon barycenter elements with local lunar correction",
            )
        return (
            tuple(
                emb[i] + (1.0 - moon_mass_fraction) * moon_relative[i]
                for i in range(3)
            ),
            "simplified local lunar mean orbit",
        )
    if object_id in ORBIT_DATA["planets"]:
        return (
            planet_position(object_id, jd),
            "JPL approximate planetary elements; Keplerian model",
        )
    if object_id in ORBIT_DATA["small_bodies"]:
        return small_body(object_id, jd)
    return None


def trajectory_for(
    epoch: str, object_id: str, model: str, days: int = 365, samples: int = 120
) -> dict:
    """Propagate one local object through a trailing time window."""
    if object_id not in _body_by_id:
        raise ValueError("Unknown Solar System object.")
    date = datetime.fromisoformat(epoch.replace("Z", "+00:00"))
    if date.tzinfo is None:
        date = date.replace(tzinfo=timezone.utc)
    else:
        date = date.astimezone(timezone.utc)
    days = min(3650, max(1, int(days)))
    default_cap = 480 if object_id in ("moon", "mercury") and days >= 90 else 240
    samples = min(default_cap, max(24, int(samples)))
    use_spice = model == "spice" and spice is not None
    min_year, max_year = (1850, 2150) if use_spice else (1800, 2050)
    min_date = datetime(min_year, 1, 1, 0, 0, tzinfo=timezone.utc)
    max_date = datetime(max_year, 12, 31, 23, 59, tzinfo=timezone.utc)
    if date < min_date or date > max_date:
        raise ValueError(
            f"The selected model covers dates from {min_year} through {max_year}."
        )
    start_date = max(min_date, date - timedelta(days=days))
    span_seconds = (date - start_date).total_seconds()
    if span_seconds <= 0:
        raise ValueError("Not enough date range inside the active model span.")
    track = []
    source = ""
    if use_spice and object_id in SPICE_TARGETS:
        target = SPICE_TARGETS[object_id]
        with SPICE_LOCK:
            _ensure_spice_loaded()
            for index in range(samples + 1):
                sample_date = start_date + timedelta(
                    seconds=span_seconds * (index / samples)
                )
                et = spice.utc2et(sample_date.strftime("%Y-%m-%dT%H:%M:%S"))
                xyz = _spice_body_ecliptic(target, et)
                track.append([float(xyz[0]), float(xyz[1]), float(xyz[2])])
        source = "JPL DE430 SPICE kernel; geometric J2000 vector from Sun"
    elif use_spice and object_id == "sun":
        track = [[0.0, 0.0, 0.0], [0.0, 0.0, 0.0]]
        source = "DE430 heliocentric origin"
    else:
        for index in range(samples + 1):
            sample_date = start_date + timedelta(
                seconds=span_seconds * (index / samples)
            )
            result = _single_kepler_position(object_id, julian_date(sample_date))
            if result:
                xyz, source = result
                track.append([float(xyz[0]), float(xyz[1]), float(xyz[2])])
    return {
        "id": object_id,
        "epoch": epoch,
        "days": days,
        "units": "AU",
        "source": source,
        "points": track,
    }


def _clean_speck_name(raw_label: str) -> str:
    if not raw_label:
        return ""
    for part in raw_label.split("|"):
        candidate = part.strip()
        if candidate and candidate not in ("-", "--"):
            return candidate
    return ""


def _catalog_frame_and_unit(catalog_id: str) -> tuple[str, str, str]:
    meta = CATALOG_META.get(catalog_id)
    if meta:
        return meta["label"], meta["unit"], meta["frame"]
    lower = catalog_id.lower()
    if any(
        key in lower
        for key in ("tully", "abell", "clusters", "home_speck")
    ):
        return "Catalog object", "Mpc", "Supergalactic"
    if any(
        key in lower
        for key in ("qso", "sdss", "2mass", "6df", "2df", "localdwarfs", "exgal", "superclust", "voids", "groups")
    ):
        return "Catalog object", "Mpc", "Galactic"
    return "Catalog object", "pc", "Galactic"


def speck_record(
    line: str, catalog_id: str, texture_map: dict[int, str] | None = None
) -> dict | tuple | None:
    line = line.strip()
    if not line or line.startswith(("#", "datavar", "texture", "polyorivar", "maxcomment")):
        return None
    data, _, comment_label = line.partition("#")
    values = data.split()
    if len(values) < 3:
        return None
    try:
        x, y, z = map(float, values[:3])
    except ValueError:
        return None
    if not all(math.isfinite(v) for v in (x, y, z)):
        return None
    extras: list[float] = []
    inline_start = len(values)
    for idx in range(3, len(values)):
        try:
            extras.append(float(values[idx]))
        except ValueError:
            inline_start = idx
            break
    raw_label = comment_label.strip()
    if not raw_label and inline_start < len(values):
        raw_label = " ".join(values[inline_start:]).strip()
    name = _clean_speck_name(raw_label)
    _, _, frame = _catalog_frame_and_unit(catalog_id)
    if frame == "Supergalactic":
        x, y, z = supergalactic_to_galactic(x, y, z)
    if catalog_id == "stars":
        return {
            "x": x,
            "y": y,
            "z": z,
            "name": name,
            "colorIndex": extras[0] if len(extras) > 0 else 0.65,
            "luminosity": extras[1] if len(extras) > 1 else None,
            "absoluteMagnitude": extras[2] if len(extras) > 2 else None,
            "apparentMagnitude": extras[3] if len(extras) > 3 else 8.0,
            "distanceLy": math.sqrt(x * x + y * y + z * z) * 3.26156,
        }
    if catalog_id == "exoplanets":
        return {
            "x": x,
            "y": y,
            "z": z,
            "name": name,
            "discoveryMethod": int(extras[0]) if len(extras) > 0 else 0,
            "discoveryYear": int(extras[1]) if len(extras) > 1 else 0,
            "planetCount": int(extras[2]) if len(extras) > 2 else 0,
            "distanceLy": math.sqrt(x * x + y * y + z * z) * 3.26156,
        }
    if catalog_id == "galaxies":
        record: dict = {
            "x": x,
            "y": y,
            "z": z,
            "name": name,
            "proxMpc": round(extras[1], 2) if len(extras) > 1 else 8.0,
            "diamKpc": round(extras[3], 2) if len(extras) > 3 else 18.0,
        }
        if texture_map and len(extras) > 6:
            tex_name = texture_map.get(int(extras[6]))
            if tex_name:
                record["textureFile"] = tex_name
        if len(extras) >= 16 and max(abs(v) for v in extras[10:16]) <= 1.2:
            ux, uy, uz = supergalactic_to_galactic(extras[10], extras[11], extras[12])
            vx, vy, vz = supergalactic_to_galactic(extras[13], extras[14], extras[15])
            record["orientation"] = [
                round(ux, 4),
                round(uy, 4),
                round(uz, 4),
                round(vx, 4),
                round(vy, 4),
                round(vz, 4),
            ]
        return record
    return (x, y, z, name)


def _parse_label_file(path: Path, frame: str = "Galactic") -> list[tuple[float, float, float, str]]:
    if not path.is_file():
        return []
    entries: list[tuple[float, float, float, str]] = []
    with path.open("r", encoding="utf-8", errors="replace") as source:
        for line in source:
            fields = line.split()
            if "text" not in fields:
                continue
            marker = fields.index("text")
            if marker < 3:
                continue
            try:
                x, y, z = map(float, fields[:3])
            except ValueError:
                continue
            if not all(math.isfinite(v) for v in (x, y, z)):
                continue
            if frame == "Supergalactic":
                x, y, z = supergalactic_to_galactic(x, y, z)
            name = " ".join(fields[marker + 1 :]).strip()
            if name:
                entries.append((x, y, z, name))
    return entries


def _attach_label_names(rows: list, labels: list[tuple[float, float, float, str]], tol: float = 0.75) -> None:
    if not labels or not rows:
        return
    cell = max(0.5, tol * 1.5)
    grid: dict[tuple[int, int, int], list[tuple[float, float, float, str]]] = {}
    for x, y, z, name in labels:
        key = (math.floor(x / cell), math.floor(y / cell), math.floor(z / cell))
        grid.setdefault(key, []).append((x, y, z, name))
    tol_sq = tol * tol
    for idx, row in enumerate(rows):
        if isinstance(row, tuple):
            x, y, z = row[0], row[1], row[2]
        else:
            if row.get("properName"):
                continue
            x, y, z = row["x"], row["y"], row["z"]
        bx, by, bz = math.floor(x / cell), math.floor(y / cell), math.floor(z / cell)
        best = None
        best_distance = tol_sq
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    for lx, ly, lz, name in grid.get((bx + dx, by + dy, bz + dz), ()):
                        distance = (x - lx) ** 2 + (y - ly) ** 2 + (z - lz) ** 2
                        if distance <= best_distance:
                            best_distance = distance
                            best = name
        if best:
            if isinstance(row, tuple):
                rows[idx] = (row[0], row[1], row[2], row[3], best)
            else:
                row["properName"] = best


def _parse_catalog_cached(catalog_id: str) -> tuple[list, float]:
    if catalog_id == "milky-way":
        sampled, _, max_radius = parse_milkyway_points()
        return sampled, max_radius
    path = POINT_CATALOGS.get(catalog_id)
    if path is None or not path.is_file():
        raise ValueError("Unknown or unavailable universe dataset.")
    cache_key = (catalog_id, path.stat().st_mtime_ns)
    with POINT_CACHE_LOCK:
        cached = POINT_CACHE.get(cache_key)
        if cached is not None:
            POINT_CACHE.move_to_end(cache_key)
            return cached
    if path.parent == gaia.ROOT:
        result = gaia.points(catalog_id)
        with POINT_CACHE_LOCK:
            POINT_CACHE[cache_key] = result
        return result
    rows: list = []
    max_radius = 0.0
    texture_map: dict[int, str] = {}
    _, unit, frame = _catalog_frame_and_unit(catalog_id)
    if path.suffix.lower() == ".label":
        for lx, ly, lz, lname in _parse_label_file(path, frame):
            radius = math.sqrt(lx * lx + ly * ly + lz * lz)
            if radius > max_radius:
                max_radius = radius
            rows.append((lx, ly, lz, lname, lname))
    elif catalog_id == "star-orbits":
        for orbit_file in sorted(path.parent.glob("starorbits-*.speck")):
            star_label = orbit_file.stem.replace("starorbits-", "").replace("_", " ")
            with orbit_file.open("r", encoding="utf-8", errors="replace") as source:
                step = 0
                for line in source:
                    record = speck_record(line, catalog_id, None)
                    if record is None:
                        continue
                    step += 1
                    if step % 10 != 1:
                        continue
                    rx, ry, rz, rname = record
                    radius = math.sqrt(rx * rx + ry * ry + rz * rz)
                    if radius > max_radius:
                        max_radius = radius
                    label_name = f"{star_label} ({rname})" if rname else star_label
                    rows.append((rx, ry, rz, label_name, star_label if step == 1 else ""))
    else:
        with path.open("r", encoding="utf-8", errors="replace") as source:
            for line in source:
                stripped = line.strip()
                if catalog_id == "galaxies" and stripped.startswith("texture "):
                    parts = stripped.split()
                    if len(parts) >= 3 and parts[1].lstrip("-").isdigit():
                        texture_map[int(parts[1])] = parts[2]
                    continue
                record = speck_record(line, catalog_id, texture_map or None)
                if record is not None:
                    if isinstance(record, tuple):
                        rx, ry, rz = record[0], record[1], record[2]
                    else:
                        rx, ry, rz = record["x"], record["y"], record["z"]
                    radius = math.sqrt(rx * rx + ry * ry + rz * rz)
                    if radius > max_radius:
                        max_radius = radius
                    rows.append(record)
    if catalog_id == "stars":
        attach_star_names(rows)
        alt_labels = _parse_label_file(POINT_CATALOGS["named-stars"], "Galactic")
        _attach_label_names(rows, alt_labels, tol=0.75)
        rows.sort(key=lambda point: point.get("apparentMagnitude", 99))
    elif catalog_id in CATALOG_LABEL_PATHS:
        label_entries = _parse_label_file(CATALOG_LABEL_PATHS[catalog_id], frame)
        tol = 0.08 if unit == "Mpc" else 0.75
        _attach_label_names(rows, label_entries, tol=tol)
    result = (rows, max_radius)
    with POINT_CACHE_LOCK:
        POINT_CACHE[cache_key] = result
        POINT_CACHE.move_to_end(cache_key)
        while len(POINT_CACHE) > MAX_POINT_CACHE:
            POINT_CACHE.popitem(last=False)
    return result


def parse_speck(catalog_id: str) -> list[dict]:
    rows, _ = _parse_catalog_cached(catalog_id)
    if rows and isinstance(rows[0], tuple):
        return [{"x": r[0], "y": r[1], "z": r[2], "name": r[3]} for r in rows]
    return rows


@lru_cache(maxsize=1)
def star_name_labels() -> list[tuple[float, float, float, str]]:
    """Named stars from the local AMNH label file, in catalog-parsec positions."""
    path = OPENSPACE_HTTP / "digitaluniverse_starlabels_speck" / "3" / "stars.label"
    if not path.is_file():
        return []
    names = []
    with path.open("r", encoding="utf-8", errors="replace") as source:
        for line in source:
            fields = line.split()
            if "text" not in fields:
                continue
            marker = fields.index("text")
            if marker < 3:
                continue
            try:
                x, y, z = map(float, fields[:3])
            except ValueError:
                continue
            name = " ".join(fields[marker + 1 :]).strip()
            if name:
                names.append((x, y, z, name))
    return names


def attach_star_names(rows: list[dict]) -> None:
    """Attach the nearest named star within 0.75 pc using a small spatial grid."""
    labels = star_name_labels()
    if not labels:
        return
    cell = 1.0
    grid: dict[tuple[int, int, int], list[tuple[float, float, float, str]]] = {}
    for x, y, z, name in labels:
        key = (math.floor(x / cell), math.floor(y / cell), math.floor(z / cell))
        grid.setdefault(key, []).append((x, y, z, name))
    for row in rows:
        x, y, z = row["x"], row["y"], row["z"]
        bx, by, bz = math.floor(x / cell), math.floor(y / cell), math.floor(z / cell)
        best = None
        best_distance = 0.75**2
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    for lx, ly, lz, name in grid.get((bx + dx, by + dy, bz + dz), ()):
                        distance = (x - lx) ** 2 + (y - ly) ** 2 + (z - lz) ** 2
                        if distance <= best_distance:
                            best_distance = distance
                            best = name
        if best:
            row["properName"] = best


def _milkyway_sample(path: Path):
    """The number of points, and every tenth one as (its number, its line)."""
    lines = spaces = 0
    with path.open("rb") as source:
        next(source, None)  # COFF
        next(source, None)  # source vertex count
        start = source.tell()
        while block := source.read(1 << 20):
            lines += block.count(b"\n")
            spaces += block.count(b" ")
            last = block
        if lines and spaces == 6 * lines and last.endswith(b"\n"):      # seven values in each line: no need to read them all
            source.seek(start)
            return lines, list(zip(range(10, lines + 1, 10), islice(source, 9, None, 10)))
        source.seek(start)
        full = [line for line in source if len(line.split()) >= 6]
        return len(full), list(zip(range(10, len(full) + 1, 10), full[9::10]))


@lru_cache(maxsize=1)
def parse_milkyway_points() -> tuple[list[dict], int, float]:
    """Read a 10% sample of OpenSpace's local Milky Way OFF point model."""
    path = POINT_CATALOGS["milky-way"]
    if not path.is_file():
        return [], 0, 0.0
    points = []
    max_radius = 0.0
    total, sample = _milkyway_sample(path)
    for number, line in sample:
        try:
            x, y, z, red, green, blue = map(float, line.split()[:6])
        except ValueError:
            continue
        radius = math.sqrt(x * x + y * y + z * z)
        max_radius = max(max_radius, radius)
        points.append(
            {
                "x": x,
                "y": y,
                "z": z,
                "name": f"Milky Way point {number:,}",
                "red": min(1.0, math.sqrt(max(0.0, red) / 255.0)),
                "green": min(1.0, math.sqrt(max(0.0, green) / 255.0)),
                "blue": min(1.0, math.sqrt(max(0.0, blue) / 255.0)),
            }
        )
    return points, total, max_radius


def _build_universe_record(row, label: str, catalog_id: str, unit: str, raw_frame: str, unit_to_pc: float, fallback_name: str) -> dict:
    if isinstance(row, tuple):
        record = {"x": row[0], "y": row[1], "z": row[2], "name": row[3]}
        if len(row) > 4 and row[4]:
            record["properName"] = row[4]
    else:
        record = dict(row)
    if not record.get("name"):
        record["name"] = fallback_name
    record["catalogLabel"] = label
    record["catalogId"] = catalog_id
    record["unit"] = unit
    record["frame"] = "Galactic" if raw_frame == "Supergalactic" else raw_frame
    radius = math.hypot(record["x"], record["y"], record["z"])
    distance_pc = radius * unit_to_pc
    record["distancePc"] = distance_pc
    record["distanceLy"] = distance_pc * 3.26156
    if unit == "Mpc":
        record["distanceMpc"] = radius
    if raw_frame != "Galactocentric" and radius > 0:
        ra, dec = galactic_to_equatorial(record["x"], record["y"], record["z"])
        record["ra"] = round(ra, 4)
        record["dec"] = round(dec, 4)
    return record


def universe_points(catalog_id: str, offset: int, limit: int, query: str = "") -> dict:
    path = POINT_CATALOGS.get(catalog_id)
    if path is None or not path.is_file():
        raise ValueError("Unknown or unavailable universe dataset.")
    label, unit, raw_frame = _catalog_frame_and_unit(catalog_id)
    needle = query.casefold()
    rows, cached_max_radius = _parse_catalog_cached(catalog_id)
    if needle and isinstance(rows, gaia.Stars):
        found = rows.search(needle)
        total = len(found)
        max_radius = max((float(rows.c["pc"][i]) for i in found), default=0.0)
        raw_page = [rows.record(i) for i in found[offset : offset + limit]]
    elif needle:
        filtered = []
        max_radius = 0.0
        for row in rows:
            if isinstance(row, tuple):
                rx, ry, rz, rname = row[0], row[1], row[2], row[3]
                rpname = row[4] if len(row) > 4 else ""
                if needle not in rname.casefold() and needle not in rpname.casefold():
                    continue
            else:
                rname = row.get("name", "")
                if (
                    needle not in rname.casefold()
                    and needle not in row.get("properName", "").casefold()
                ):
                    continue
                rx, ry, rz = row["x"], row["y"], row["z"]
            radius = math.sqrt(rx * rx + ry * ry + rz * rz)
            if radius > max_radius:
                max_radius = radius
            filtered.append(row)
        total = len(filtered)
        raw_page = filtered[offset : offset + limit]
    else:
        total = len(rows)
        max_radius = cached_max_radius
        raw_page = rows[offset : offset + limit]

    unit_to_pc = 1_000_000.0 if unit == "Mpc" else 1000.0 if unit == "kpc" else 1.0
    page = [
        _build_universe_record(row, label, catalog_id, unit, raw_frame, unit_to_pc, f"{label} {offset + index + 1:,}")
        for index, row in enumerate(raw_page)
    ]

    unit_label = (
        "kiloparsecs (OpenSpace model coordinates)"
        if catalog_id == "milky-way"
        else "megaparsecs"
        if unit == "Mpc"
        else "parsecs"
    )
    return {
        "catalog": catalog_id,
        "total": total,
        "offset": offset,
        "nextOffset": offset + len(page) if offset + len(page) < total else None,
        "maxRadius": max_radius,
        "points": page,
        "units": unit_label,
        "frame": "Galactic (from Supergalactic)"
        if raw_frame == "Supergalactic"
        else raw_frame,
        "source": "OpenSpace local 3D Milky Way OFF point model"
        if catalog_id == "milky-way"
        else gaia.SOURCE
        if path.parent == gaia.ROOT
        else "OpenSpace Digital Universe local SPECK catalog",
    }


def universe_columns(offset: int, limit: int, query: str = "") -> bytes | None:
    """The answer of universe_points("stars", ...) as whole columns, for the page (web/ui/starpack.js).

    The same numbers bit for bit, in about a fifth of the size: 4 bytes with the length of the header, the
    header (JSON, filled up with spaces to a multiple of 8), then each column. None if there are no such stars.
    """
    path = POINT_CATALOGS.get("stars")
    if path is None or not path.is_file():
        return None
    rows, radius = _parse_catalog_cached("stars")
    if not isinstance(rows, gaia.Stars):
        return None
    if query:
        found = rows.search(query.casefold())
        total, page = len(found), found[offset : offset + limit]
        radius = max((float(rows.c["pc"][i]) for i in found), default=0.0)
    else:
        total = len(rows)
        page = range(total)[offset : offset + limit]
    label, unit, frame = _catalog_frame_and_unit("stars")
    columns, words = rows.columns(page, galactic_to_equatorial)
    index, place = [], 0
    for name, column in columns.items():
        index.append([name, column.dtype.str[1:], place])
        place += column.nbytes + -column.nbytes % 8
    header = json.dumps({
        "catalog": "stars", "total": total, "offset": offset,
        "nextOffset": offset + len(page) if offset + len(page) < total else None,
        "maxRadius": radius, "units": "parsecs", "frame": frame, "source": gaia.SOURCE,
        "count": len(page), "columns": index, **words,
        "same": {"catalogLabel": label, "catalogId": "stars", "unit": unit, "frame": frame},
    }, ensure_ascii=False, allow_nan=False).encode("utf-8")
    header += b" " * (-(len(header) + 4) % 8)
    parts = [len(header).to_bytes(4, "little"), header]
    for column in columns.values():
        parts += [column.tobytes(), bytes(-column.nbytes % 8)]
    return b"".join(parts)


def universe_object_names(catalog_id: str, query: str = "", limit: int = 2500) -> dict:
    """Return deduplicated named records for easy object-name selection in Universe mode."""
    path = POINT_CATALOGS.get(catalog_id)
    if path is None or not path.is_file():
        raise ValueError("Unknown or unavailable universe dataset.")
    label, unit, raw_frame = _catalog_frame_and_unit(catalog_id)
    unit_to_pc = 1_000_000.0 if unit == "Mpc" else 1000.0 if unit == "kpc" else 1.0
    rows, _ = _parse_catalog_cached(catalog_id)
    needle = query.casefold()
    seen: set[str] = set()
    items: list[dict] = []
    if isinstance(rows, gaia.Stars):
        found = rows.search(needle) if needle else rows.named()
        rows = [rows.record(i) for i in found]
        needle = ""
    for index, row in enumerate(rows):
        if isinstance(row, tuple):
            raw_name = row[3] or ""
            proper = row[4] if len(row) > 4 else ""
        else:
            raw_name = row.get("name", "")
            proper = row.get("properName", "")
        display = proper or raw_name
        if not display or display.startswith(("Milky Way point ", "Point ", "Catalog ", "--")):
            continue
        if needle and needle not in display.casefold() and needle not in raw_name.casefold():
            continue
        dedup_key = display.casefold()
        if dedup_key in seen:
            continue
        seen.add(dedup_key)
        rec = _build_universe_record(row, label, catalog_id, unit, raw_frame, unit_to_pc, display)
        rec["displayName"] = display
        items.append(rec)
    # Prioritize proper-named objects first, then alphabetical
    items.sort(key=lambda item: (0 if item.get("properName") else 1, item["displayName"].casefold()))
    return {
        "catalog": catalog_id,
        "totalNamed": len(items),
        "items": items[:limit],
    }


def _active_group(name: str, mean_motion: float) -> str:
    """Orbit group of a satellite that only the "all active satellites" list has."""
    if name.startswith("STARLINK"):
        return "Starlink"
    if name.startswith("NAVSTAR"):
        return "GPS satellites"
    if 0.99 < mean_motion < 1.01:
        return "Geostationary"
    return "Active satellites"


def _start_satellite(satrec, row: dict) -> None:
    """omm.initialize() of the sgp4 package, sum for sum; only the date is read by a faster function."""
    text = row["EPOCH"]
    if len(text) != 26 or text[10] != "T" or text[19] != ".":
        return omm.initialize(satrec, row)
    satrec.classification = row["CLASSIFICATION_TYPE"]
    satrec.intldesg = row["OBJECT_ID"][2:].replace("-", "")
    satrec.ephtype = int(row["EPHEMERIS_TYPE"])
    satrec.elnum = int(row["ELEMENT_SET_NO"])
    satrec.revnum = int(row["REV_AT_EPOCH"])
    epoch = (datetime.fromisoformat(text) - SGP4_DAY_ZERO).total_seconds() / 86400.0
    argpo = float(row["ARG_OF_PERICENTER"]) * (math.pi / 180.0)
    bstar = float(row["BSTAR"])
    ecco = float(row["ECCENTRICITY"])
    inclo = float(row["INCLINATION"]) * (math.pi / 180.0)
    mo = float(row["MEAN_ANOMALY"]) * (math.pi / 180.0)
    nddot = float(row["MEAN_MOTION_DDOT"]) / (2985984000.0 / 2.0 / math.pi)
    ndot = float(row["MEAN_MOTION_DOT"]) / (1036800.0 / math.pi)
    no_kozai = float(row["MEAN_MOTION"]) / 720.0 * math.pi
    nodeo = float(row["RA_OF_ASC_NODE"]) * (math.pi / 180.0)
    satrec.sgp4init(WGS72, "i", int(row["NORAD_CAT_ID"]), epoch, bstar, ndot, nddot, ecco,
                    argpo, inclo, mo, no_kozai, nodeo)


def _load_satellite_feed(feed_id: str) -> list[dict]:
    label, relative_path = SATELLITE_FEEDS.get(feed_id, ("Other objects", ""))
    if feed_id.startswith("group:"):
        # one of CelesTrak's groups (engine/feeds.py), or "extra": members that are no working satellites
        path = feeds.extra_file() if feed_id == "group:extra" else feeds.group_file(feed_id[6:])
        if not path or not path.is_file():
            return []
        cache_key = (feed_id, path.stat().st_mtime_ns)
    elif feed_id == "active":
        mark = satcat.stamp(SATELLITE_DATA, "active")
        if not mark:
            return []
        cache_key = (feed_id, mark)
    else:
        path = OPENSPACE_URL / relative_path
        if not path.is_file():
            return []
        cache_key = (feed_id, path.stat().st_mtime_ns)
    with TLE_LOCK:
        cached = TLE_CACHE.get(cache_key)
        if cached is not None:
            return cached
    records = []
    if feed_id == "active":
        rows = satcat.active_rows(SATELLITE_DATA)
    elif feed_id.startswith("group:"):
        rows = feeds.read_csv(path)
    else:
        with path.open("r", encoding="utf-8-sig", newline="") as source:
            rows = list(csv.DictReader(source))
    for row in rows:
        try:
            satrec = Satrec()
            _start_satellite(satrec, row)
            identity = (
                row.get("NORAD_CAT_ID")
                or row.get("OBJECT_ID")
                or row.get("OBJECT_NAME")
            )
            epoch_dt = datetime.fromisoformat(
                row["EPOCH"].replace("Z", "+00:00")
            ).replace(tzinfo=timezone.utc)
            mean_motion = float(row.get("MEAN_MOTION") or 0.0)
            eccentricity = float(row.get("ECCENTRICITY") or 0.0)
            inclination = float(row.get("INCLINATION") or 0.0)
            raan = float(row.get("RA_OF_ASC_NODE") or 0.0)
            argp = float(row.get("ARG_OF_PERICENTER") or 0.0)
            period_min = 1440.0 / mean_motion if mean_motion > 0.0 else 95.0
            if mean_motion > 0.0:
                n_rad = mean_motion * 2.0 * math.pi / 86400.0
                semi_major = (398600.4418 / (n_rad * n_rad)) ** (1.0 / 3.0)
                perigee_km = semi_major * (1.0 - eccentricity) - 6371.0
                apogee_km = semi_major * (1.0 + eccentricity) - 6371.0
            else:
                perigee_km = apogee_km = 0.0
            records.append(
                {
                    "name": row.get("OBJECT_NAME", "Satellite"),
                    "id": str(identity),
                    "objectId": row.get("OBJECT_ID") or "",
                    "feed": _active_group(row.get("OBJECT_NAME") or "", mean_motion)
                    if feed_id == "active" or feed_id.startswith("group:")
                    else label,
                    "epoch": epoch_dt,
                    "satrec": satrec,
                    "inclinationDeg": inclination,
                    "eccentricity": eccentricity,
                    "raanDeg": raan,
                    "argPerigeeDeg": argp,
                    "meanMotion": mean_motion,
                    "periodMinutes": period_min,
                    "perigeeKm": perigee_km,
                    "apogeeKm": apogee_km,
                }
            )
        except (KeyError, TypeError, ValueError):
            continue
    with TLE_LOCK:
        for old_key in [k for k in TLE_CACHE if k[0] == feed_id and k != cache_key]:
            TLE_CACHE.pop(old_key, None)
        TLE_CACHE[cache_key] = records
    return records


def _select_satellites(
    selected_feed: str, query: str, country: str = ""
) -> tuple[dict[str, dict], list[dict], dict[str, int]]:
    """Newest elements of every satellite in the group, the ones that match, and how many each country has.

    The counts ignore the chosen country, so the country menu can always show all of them.
    """
    group = selected_feed[6:] if selected_feed.startswith("group:") else ""
    members = feeds.group_ids(group) if group in feeds.GROUP_IDS else None
    if group in feeds.GROUP_IDS:
        feed_ids = ["active"] if members is None else ["active", "group:extra", selected_feed]
    else:
        feed_ids = [selected_feed] if selected_feed in SATELLITE_FEEDS else list(SATELLITE_FEEDS)
    latest_by_id: dict[str, dict] = {}
    for feed_id in feed_ids:
        for item in _load_satellite_feed(feed_id):
            if members is not None and item["id"] not in members:
                continue
            existing = latest_by_id.get(item["id"])
            if existing and existing["epoch"] >= item["epoch"]:
                continue
            if existing and feed_id == "active":
                item = {**item, "feed": existing["feed"]}
            latest_by_id[item["id"]] = item
    owners = satcat.catalogue(SATELLITE_DATA)
    needle = query.strip().casefold()
    chosen = []
    counts: dict[str, int] = {}
    for item in latest_by_id.values():
        record = owners.get(item["id"], {})
        if needle and not any(
            needle in text.casefold()
            for text in (item["name"], item["id"], item["feed"], record.get("owner", ""))
        ):
            continue
        places = record.get("places") or (satcat.NOT_GIVEN,)
        for place in places:
            counts[place] = counts.get(place, 0) + 1
        if not country or country in places:
            chosen.append(item)
    return latest_by_id, chosen, counts


_SWARMS: dict[tuple, dict] = {}        # the last few selections, ready to be moved to another moment


def _swarm(candidates: list[dict], choice: tuple) -> dict:
    """Everything about these satellites that does not change with the time, worked out once."""
    owners = satcat.catalogue(SATELLITE_DATA)
    uses = satcat.purposes(SATELLITE_DATA)
    satrecs = [item["satrec"] for item in candidates]
    kept = _SWARMS.pop(choice, None)
    if kept is None or kept["satrecs"] != satrecs or kept["owners"] is not owners or kept["uses"] is not uses:
        before, after = [], []
        for item in candidates:
            record = owners.get(item["id"], {})
            use, user = satcat.purpose_of(uses, item["id"], item["name"])
            before.append(
                {
                    "id": item["id"],
                    "objectId": item["objectId"],
                    "name": item["name"],
                    "group": item["feed"],
                    "owner": record.get("owner") or satcat.NOT_GIVEN_NAME,
                    "launched": record.get("launched", ""),
                    "status": record.get("status", ""),
                    "places": record.get("places") or (satcat.NOT_GIVEN,),
                    "use": use,
                    "user": user,
                }
            )
            after.append(
                {
                    "inclinationDeg": round(item["inclinationDeg"], 2),
                    "eccentricity": round(item["eccentricity"], 5),
                    "periodMinutes": round(item["periodMinutes"], 1),
                    "perigeeKm": round(item["perigeeKm"], 1),
                    "apogeeKm": round(item["apogeeKm"], 1),
                    "raanDeg": round(item["raanDeg"], 2),
                    "argPerigeeDeg": round(item["argPerigeeDeg"], 2),
                }
            )
        kept = {
            "satrecs": satrecs,
            "owners": owners,
            "uses": uses,
            "array": SatrecArray(satrecs),
            "before": before,
            "after": after,
            "epochs": [item["epoch"].isoformat() for item in candidates],
            "seconds": np.array([item["epoch"].timestamp() for item in candidates]),
        }
    _SWARMS[choice] = kept                   # the newest goes to the end
    while len(_SWARMS) > 4:
        del _SWARMS[next(iter(_SWARMS))]
    return kept


def _satellites_at(candidates: list[dict], choice: tuple, when: datetime, jd: float, fr: float) -> list[dict]:
    """All satellites at one moment, computed together. Those that SGP4 cannot place are left out."""
    swarm = _swarm(candidates, choice)
    theta = greenwich_sidereal(jd + fr)
    error, position, velocity = swarm["array"].sgp4(np.array([jd]), np.array([fr]))
    good = np.flatnonzero(error[:, 0] == 0)
    r, v = position[good, 0], velocity[good, 0]
    cos_t, sin_t = math.cos(theta), math.sin(theta)
    x, y, z = cos_t * r[:, 0] + sin_t * r[:, 1], -sin_t * r[:, 0] + cos_t * r[:, 1], r[:, 2]
    vx, vy, vz = cos_t * v[:, 0] + sin_t * v[:, 1], -sin_t * v[:, 0] + cos_t * v[:, 1], v[:, 2]
    e2 = 6.69437999014e-3                    # WGS 84
    p = np.hypot(x, y)
    lat = np.arctan2(z, p * (1.0 - e2))
    for _ in range(5):
        n = 6378.137 / np.sqrt(1.0 - e2 * np.sin(lat) ** 2)
        alt = p / np.maximum(1e-12, np.cos(lat)) - n
        lat = np.arctan2(z, p * (1.0 - e2 * n / (n + alt)))
    n = 6378.137 / np.sqrt(1.0 - e2 * np.sin(lat) ** 2)
    alt = p / np.maximum(1e-12, np.cos(lat)) - n
    columns = (
        np.degrees(lat),
        np.degrees(np.arctan2(y, x)),
        alt,
        (when.timestamp() - swarm["seconds"][good]) / 3600.0,
        np.sqrt(vx * vx + vy * vy + vz * vz).round(2),
        vx.round(3),
        vy.round(3),
        vz.round(3),
    )
    before, after, epochs = swarm["before"], swarm["after"], swarm["epochs"]
    return [
        {**before[i], "latitude": la, "longitude": lo, "altitudeKm": al, "epoch": epochs[i], "ageHours": age,
         "speedKmS": speed, "vx": a, "vy": b, "vz": c, **after[i]}
        for i, la, lo, al, age, speed, a, b, c in zip(good.tolist(), *(column.tolist() for column in columns))
    ]


ORBITS_GOOD_FOR = 60  # days: from there on a satellite would be drawn somewhere on its orbit, not where it was


def _known_then(satellites: list[dict], when: datetime, now: datetime | None = None) -> tuple[list[dict], dict | None]:
    """Without the satellites that were not in space yet at this date, and those whose orbit data is for another time.
    Today they all stay, however old the data on this PC is: "stale" says so then."""
    day = when.date().isoformat()
    kept = [s for s in satellites if (s.get("launched") or "") <= day]
    future, old = len(satellites) - len(kept), 0
    if abs((when - (now or datetime.now(timezone.utc))).days) > ORBITS_GOOD_FOR:
        near = [s for s in kept if abs(s["ageHours"]) <= ORBITS_GOOD_FOR * 24]
        old, kept = len(kept) - len(near), near
    return kept, {"old": old, "future": future} if old or future else None


def satellite_positions(
    epoch: str, selected_feed: str = "all", query: str = "", country: str = ""
) -> dict:
    if Satrec is None:
        raise ValueError("The bundled SGP4 runtime is unavailable.")
    when = datetime.fromisoformat(epoch).replace(tzinfo=timezone.utc)
    if not 1800 <= when.year <= 2200:       # SGP4 walks to a far date in small steps, for minutes
        raise ValueError("Choose a date between 1800 and 2200.")
    _, candidates, counts = _select_satellites(selected_feed, query, country)
    jd, fr = jday(
        when.year,
        when.month,
        when.day,
        when.hour,
        when.minute,
        when.second + when.microsecond / 1e6,
    )
    with TLE_LOCK:
        satellites = _satellites_at(candidates, (selected_feed, query, country), when, jd, fr) if candidates else []
    errors = len(candidates) - len(satellites)
    satellites, hidden = _known_then(satellites, when)
    # The middle one: some elements are predictions dated a day or two ahead, a few are weeks old.
    element_epochs = sorted(item["epoch"] for item in candidates)
    typical_epoch = element_epochs[len(element_epochs) // 2] if element_epochs else None
    ages = sorted(abs(item["ageHours"]) for item in satellites)
    return {
        "epoch": when.isoformat(),
        "source": "OpenSpace TLE/OMM snapshot propagated with SGP4",
        "tleSnapshotDate": typical_epoch.date().isoformat() if typical_epoch else None,
        "count": len(satellites),
        "propagationErrors": errors,
        # A few satellites always wait days for new elements, so the typical age decides.
        "stale": bool(ages) and ages[len(ages) // 2] > 72,
        "hidden": hidden,
        "countries": satcat.place_list(SATELLITE_DATA, counts),
        "satellites": satellites,
    }


def _sample_satellite_orbit_points(
    satrec, when: datetime, theta: float, period_minutes: float, samples: int
) -> list[list[float]]:
    """Sample one full osculating SGP4 orbit backward from `when` in Earth-fixed radius units."""
    period_seconds = max(300.0, min(period_minutes * 60.0, 172800.0))
    cos_t = math.cos(theta)
    sin_t = math.sin(theta)
    points: list[list[float]] = []
    for step in range(samples + 1):
        sample_dt = when - timedelta(seconds=period_seconds * (step / samples))
        jd_s, fr_s = jday(
            sample_dt.year,
            sample_dt.month,
            sample_dt.day,
            sample_dt.hour,
            sample_dt.minute,
            sample_dt.second + sample_dt.microsecond / 1e6,
        )
        err, pos, _ = satrec.sgp4(jd_s, fr_s)
        if err:
            continue
        x_rot = cos_t * pos[0] + sin_t * pos[1]
        y_rot = -sin_t * pos[0] + cos_t * pos[1]
        z_rot = pos[2]
        r_km = math.sqrt(x_rot * x_rot + y_rot * y_rot + z_rot * z_rot) or 6371.0
        scale = (1.0 + max(0.0, r_km - 6371.0) / 6371.0) / r_km
        points.append(
            [
                round(x_rot * scale, 5),
                round(z_rot * scale, 5),
                round(-y_rot * scale, 5),
            ]
        )
    return points


def satellite_orbit_tracks(
    epoch: str,
    selected_feed: str = "all",
    query: str = "",
    target_id: str = "",
    max_orbits: int = 72,
    samples: int = 64,
    country: str = "",
) -> dict:
    if Satrec is None:
        raise ValueError("The bundled SGP4 runtime is unavailable.")
    when = datetime.fromisoformat(epoch).replace(tzinfo=timezone.utc)
    latest_by_id, candidates, _ = _select_satellites(selected_feed, query, country)
    if target_id:
        match = latest_by_id.get(target_id)
        chosen = [match] if match else []
    else:
        featured = []
        rest = []
        for item in candidates:
            if item["name"].startswith(("ISS (", "CSS (", "HST", "TIANGONG")):
                featured.append(item)
            else:
                rest.append(item)
        slots = max(0, max_orbits - len(featured))
        if slots and len(rest) > slots:
            stride = len(rest) / slots
            picked = [rest[int(i * stride)] for i in range(slots)]
        else:
            picked = rest[:slots]
        chosen = featured[:max_orbits] + picked
    jd, fr = jday(
        when.year,
        when.month,
        when.day,
        when.hour,
        when.minute,
        when.second + when.microsecond / 1e6,
    )
    theta = greenwich_sidereal(jd + fr)
    orbits = []
    with TLE_LOCK:
        for item in chosen:
            pts = _sample_satellite_orbit_points(
                item["satrec"], when, theta, item["periodMinutes"], samples
            )
            if len(pts) < 4:
                continue
            orbits.append(
                {
                    "id": item["id"],
                    "name": item["name"],
                    "group": item["feed"],
                    "inclinationDeg": round(item["inclinationDeg"], 2),
                    "periodMinutes": round(item["periodMinutes"], 1),
                    "perigeeKm": round(item["perigeeKm"], 1),
                    "apogeeKm": round(item["apogeeKm"], 1),
                    "points": pts,
                }
            )
    return {
        "epoch": when.isoformat(),
        "count": len(orbits),
        "orbits": orbits,
        "source": "OpenSpace TLE/OMM real-time SGP4 orbital curves",
    }


@lru_cache(maxsize=1)
def openspace_inventory() -> dict:
    roots = {
        "assets": OPENSPACE_ROOT / "assets",
        "full OpenSpace data directory": OPENSPACE_ROOT / "openspace-data",
        "profiles": OPENSPACE_ROOT / "profiles",
        "sync/http": OPENSPACE_HTTP,
        "sync/url": OPENSPACE_URL,
        "cache": OPENSPACE_ROOT / "cache",
        "temp": OPENSPACE_ROOT / "temp",
    }
    groups = []
    for name, root in roots.items():
        if not root.is_dir():
            continue
        files = [path for path in root.rglob("*") if path.is_file()]
        groups.append(
            {
                "name": name,
                "files": len(files),
                "bytes": sum(path.stat().st_size for path in files),
            }
        )
    datasets = []
    if OPENSPACE_HTTP.is_dir():
        for folder in sorted(
            path for path in OPENSPACE_HTTP.iterdir() if path.is_dir()
        ):
            files = [path for path in folder.rglob("*") if path.is_file()]
            datasets.append(
                {
                    "id": folder.name,
                    "name": folder.name.replace("_", " "),
                    "files": len(files),
                    "bytes": sum(path.stat().st_size for path in files),
                    "url": "/data/openspace-0.22.1/sync/http/" + folder.name + "/",
                }
            )
    assets = []
    if (OPENSPACE_ROOT / "assets").is_dir():
        for path in (OPENSPACE_ROOT / "assets").rglob("*.asset"):
            assets.append(
                {"name": path.stem, "path": path.relative_to(OPENSPACE_ROOT).as_posix()}
            )
    return {
        "version": "OpenSpace 0.22.1 data bundle",
        "groups": groups,
        "datasets": datasets,
        "assets": assets,
        "pointCatalogs": [
            {
                "id": key,
                "name": "Milky Way 3D structure"
                if key == "milky-way"
                else f"Gaia DR4 {key.replace('-', ' ')}"
                if value.parent == gaia.ROOT
                else value.stem.replace("_", " "),
                "path": value.relative_to(OPENSPACE_ROOT if value.is_relative_to(OPENSPACE_ROOT) else gaia.ROOT.parents[1]).as_posix(),
                "available": value.is_file(),
                "curated": key in CATALOG_META,
                "bytes": value.stat().st_size if value.is_file() else 0,
            }
            for key, value in POINT_CATALOGS.items()
        ],
        "satelliteFeeds": [
            {
                "id": key,
                "name": value[0],
                "available": bool(satcat.stamp(SATELLITE_DATA, "active"))
                if key == "active"
                else (OPENSPACE_URL / value[1]).is_file(),
            }
            for key, value in SATELLITE_FEEDS.items()
        ],
        "ephemeris": {
            "spiceAvailable": _spice_ready(),
            "spiceRange": "1850-2150",
            "defaultModel": "DE430 with Keplerian fallback",
        },
    }


@lru_cache(maxsize=1)
def openspace_model_inventory() -> dict:
    by_name = {}
    for root in (OPENSPACE_HTTP, OPENSPACE_ROOT / "cache"):
        if not root.is_dir():
            continue
        for path in root.rglob("*"):
            if path.is_file() and path.suffix.lower() in MODEL_EXTENSIONS:
                relative = path.relative_to(OPENSPACE_ROOT).as_posix()
                item = {
                    "id": relative,
                    "name": path.stem.replace("_", " "),
                    "format": MODEL_EXTENSIONS[path.suffix.lower()],
                    "extension": path.suffix.lower(),
                    "bytes": path.stat().st_size,
                    "path": relative,
                    "url": "/data/openspace-0.22.1/" + relative,
                }
                key = (path.stem.casefold(), path.suffix.casefold())
                previous = by_name.get(key)
                if previous is None or (
                    previous["path"].startswith("cache/"),
                    -previous["bytes"],
                ) > (relative.startswith("cache/"), -item["bytes"]):
                    by_name[key] = item
    models = list(by_name.values())
    models.sort(
        key=lambda item: (
            item["name"].casefold(),
            item["path"].startswith("cache/"),
            item["path"],
        )
    )
    return {
        "models": models,
        "count": len(models),
        "source": "Local OpenSpace 0.22.1 model files",
    }


ZODIAC_CONSTELLATIONS = {
    "ARI",
    "TAU",
    "GEM",
    "CNC",
    "LEO",
    "VIR",
    "LIB",
    "SCO",
    "SGR",
    "CAP",
    "AQR",
    "PSC",
}


def _j2000_unit_from_galactic(gx: float, gy: float, gz: float, radius: float = 80.0) -> list[float]:
    ra_deg, dec_deg = galactic_to_equatorial(gx, gy, gz)
    ra, dec = math.radians(ra_deg), math.radians(dec_deg)
    return [
        radius * math.cos(dec) * math.cos(ra),
        radius * math.sin(dec),
        -radius * math.cos(dec) * math.sin(ra),
    ]


@lru_cache(maxsize=1)
def openspace_constellations() -> dict:
    path = OPENSPACE_HTTP / "digitaluniverse_constellations_data" / "1" / "bound_20.dat"
    if not path.is_file():
        return {"lines": [], "boundaries": [], "figures": [], "artwork": [], "source": "Constellation boundary data unavailable"}
    groups: dict[str, list[list[float]]] = {}
    with path.open("r", encoding="utf-8", errors="replace") as source:
        for line in source:
            fields = line.split()
            if len(fields) < 3:
                continue
            try:
                ra_hours, dec_degrees = float(fields[0]), float(fields[1])
            except ValueError:
                continue
            name = fields[2].upper()
            ra, dec = math.radians(ra_hours * 15), math.radians(dec_degrees)
            radius = 80.0
            point = [
                radius * math.cos(dec) * math.cos(ra),
                radius * math.sin(dec),
                -radius * math.cos(dec) * math.sin(ra),
            ]
            groups.setdefault(name, []).append(point)
    lines = []
    boundaries = []
    for key, points in groups.items():
        if len(points) < 2:
            continue
        is_zodiac = key in ZODIAC_CONSTELLATIONS
        segments = [[points[0]]]
        for previous, point in zip(points, points[1:]):
            chord = math.dist(previous, point)
            if chord > 20.0:
                segments.append([point])
            else:
                segments[-1].append(point)
        for segment in segments:
            if len(segment) > 1:
                entry = {"id": key, "zodiac": is_zodiac, "points": segment}
                lines.append(entry)
                boundaries.append(entry)
        centroid = [sum(p[i] for p in points) / len(points) for i in range(3)]
        length = math.hypot(*centroid) or 1.0
        sky_idx = v2_sky_catalog()
        abbr_map = sky_idx.get("abbrToCardId", {})
        lines.append(
            {
                "id": key,
                "name": CONSTELLATION_LOOKUP.get(key, key),
                "abbr": key,
                "cardId": abbr_map.get(key),
                "zodiac": is_zodiac,
                "centroid": [
                    centroid[0] / length * 80.0,
                    centroid[1] / length * 80.0,
                    centroid[2] / length * 80.0,
                ],
                "label": True,
            }
        )

    figures = []
    lines_speck = OPENSPACE_HTTP / "digitaluniverse_constellations_data" / "3" / "constellation_lines.speck"
    if lines_speck.is_file():
        in_mesh = False
        cur_color = 1
        cur_id = ""
        cur_pts: list[list[float]] = []
        skip_count = False
        with lines_speck.open("r", encoding="utf-8", errors="replace") as source:
            for raw in source:
                stripped = raw.strip()
                if not stripped or stripped.startswith("#"):
                    continue
                if stripped.startswith("mesh "):
                    in_mesh = True
                    skip_count = True
                    cur_pts = []
                    cur_id = ""
                    parts = stripped.split()
                    if "-c" in parts:
                        try:
                            cur_color = int(parts[parts.index("-c") + 1])
                        except (ValueError, IndexError):
                            cur_color = 1
                    else:
                        cur_color = 1
                    continue
                if in_mesh:
                    if stripped.startswith("}"):
                        if len(cur_pts) > 1:
                            abbr = cur_id.upper() or "UNK"
                            figures.append(
                                {
                                    "id": abbr,
                                    "name": CONSTELLATION_LOOKUP.get(abbr, abbr),
                                    "zodiac": cur_color == 2 or abbr in ZODIAC_CONSTELLATIONS,
                                    "points": cur_pts,
                                }
                            )
                        in_mesh = False
                        continue
                    if stripped.startswith("id "):
                        cur_id = stripped.split()[1]
                        continue
                    data_part = stripped.partition("#")[0].split()
                    if skip_count and len(data_part) == 1 and data_part[0].isdigit():
                        skip_count = False
                        continue
                    skip_count = False
                    if len(data_part) >= 3:
                        try:
                            gx, gy, gz = map(float, data_part[:3])
                            cur_pts.append(_j2000_unit_from_galactic(gx, gy, gz, 80.5))
                        except ValueError:
                            continue

    artwork = []
    art_csv = OPENSPACE_HTTP / "constellation_images" / "4" / "constellation_data.csv"
    if art_csv.is_file():
        with art_csv.open("r", encoding="utf-8", errors="replace") as source:
            next(source, None)
            for row in csv.reader(source):
                if len(row) < 12:
                    continue
                group, abbr, cname = row[0].strip(), row[1].strip().upper(), row[2].strip()
                img_name = row[7].strip()
                img_path = OPENSPACE_HTTP / "constellation_images" / "4" / img_name
                if not img_path.is_file():
                    continue
                try:
                    gx, gy, gz = float(row[3]), float(row[4]), float(row[5])
                    scale = float(row[6])
                    rx, ry, rz = float(row[8]), float(row[9]), float(row[10])
                except ValueError:
                    continue
                # Studio: plate orientation as OpenSpace builds it. StaticRotation
                # {rx,ry,rz} is glm::quat(euler) = Rz*Ry*Rx in the galactic frame;
                # the plane spans local X (right) and Y (up). Both axes are mapped
                # to the scene's J2000 frame so the client needs no frame maths.
                cx_, sx_ = math.cos(rx), math.sin(rx)
                cy_, sy_ = math.cos(ry), math.sin(ry)
                cz_, sz_ = math.cos(rz), math.sin(rz)
                axis_u = [cz_ * cy_, sz_ * cy_, -sy_]
                axis_v = [cz_ * sy_ * sx_ - sz_ * cx_, sz_ * sy_ * sx_ + cz_ * cx_, cy_ * sx_]
                artwork.append(
                    {
                        "id": abbr,
                        "name": CONSTELLATION_LOOKUP.get(abbr, cname or abbr),
                        "group": group or "all",
                        "zodiac": group == "zodiac" or abbr in ZODIAC_CONSTELLATIONS,
                        "origin": row[12].strip() if len(row) > 12 else "",
                        "imageUrl": f"/data/openspace-0.22.1/sync/http/constellation_images/4/{img_name}",
                        "position": _j2000_unit_from_galactic(gx, gy, gz, 90.0),
                        "scale": scale,
                        "rot": [rx, ry, rz],
                        "axisU": _j2000_unit_from_galactic(*axis_u, 1.0),
                        "axisV": _j2000_unit_from_galactic(*axis_v, 1.0),
                        # OpenSpace: Size = 1e17*scale*3.2/10 m at 3.2 pc, as a half-width.
                        "halfAngle": math.degrees(math.atan(1e17 * scale * 3.2 / 10 / (3.0856776e16 * 3.2))),
                        "thumbUrl": f"/data/constellation_art/512/{img_name}",
                    }
                )

    return {
        "lines": lines,
        "boundaries": boundaries,
        "figures": figures,
        "artwork": artwork,
        "frame": "J2000",
        "source": "OpenSpace IAU boundaries, AMNH constellation figures, and illustrated sky plates",
    }


V2_CARDS_DIR = DATA_ROOT / "v2_cards"


@lru_cache(maxsize=1)
def v2_sky_catalog() -> dict:
    """Load precomputed J2000 bright-star and constellation sky index for v1.2."""
    path = V2_CARDS_DIR / "sky_catalog.json"
    if not path.is_file():
        return {
            "stars": [],
            "constellationStars": {},
            "cardSkyCoords": {},
            "abbrToCardId": {},
            "cardToSolarBody": {},
            "showerSlugMap": {},
        }
    return json.loads(path.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def v2_cards_bundle() -> dict:
    """Load the standalone verified v2 encyclopedia cards and attach sky metadata."""
    cards_path = V2_CARDS_DIR / "cards.json"
    if not cards_path.is_file():
        return {"cards": [], "totalCards": 0, "mediaPolicy": "", "byId": {}}
    raw = json.loads(cards_path.read_text(encoding="utf-8"))
    cards = raw.get("cards", raw) if isinstance(raw, dict) else raw
    sky = v2_sky_catalog()
    coords = sky.get("cardSkyCoords", {})
    solar_map = sky.get("cardToSolarBody", {})
    const_stars = sky.get("constellationStars", {})
    shower_map = sky.get("showerSlugMap", {})

    abbr_by_cid = {
        v: k for k, v in sky.get("abbrToCardId", {}).items() if k not in ("SER",)
    }
    enriched = []
    for card in cards:
        item = dict(card)
        cid = item["id"]
        if item.get("imageFile"):
            item["imageUrl"] = f"/data/v2_cards/{item['imageFile'].lstrip('/')}"
        if cid in coords:
            item["sky"] = coords[cid]
        if cid in solar_map:
            item["solarBodyId"] = solar_map[cid]
        if cid in shower_map:
            item["showerId"] = shower_map[cid]
        abbr = abbr_by_cid.get(cid)
        if abbr:
            item["constAbbr"] = abbr
            item["memberStars"] = const_stars.get(abbr, [])[:14]
        enriched.append(item)

    manifest_path = V2_CARDS_DIR / "MEDIA_LICENSE_MANIFEST.json"
    policy = ""
    if manifest_path.is_file():
        policy = json.loads(manifest_path.read_text(encoding="utf-8")).get("policy", "")

    return {
        "version": "1.2.0",
        "language": "en",
        "totalCards": len(enriched),
        "mediaPolicy": policy,
        "abbrToCardId": sky.get("abbrToCardId", {}),
        "cardToSolarBody": solar_map,
        "showerSlugMap": shower_map,
        "cards": enriched,
    }


ALLOWED_STATIC_FILES = {
    "/",
    "/index.html",
    "/app.js",
    "/scene.js",
    "/styles.css",
    "/favicon.svg",
    "/brand-icon.png",
    "/brand-icon-192.png",
    "/site.webmanifest",
}
ALLOWED_STATIC_PREFIXES = (
    "/vendor/three/",
    "/data/openspace-0.22.1/",
    "/data/v2_cards/",
)


WINDOWS = os.name == "nt"
_DEVICE = re.compile(r"(con|prn|aux|nul|conin\$|conout\$|(com|lpt)[0-9\u00b9\u00b2\u00b3]) *(\..*)?", re.IGNORECASE | re.DOTALL)


def safe_parts(text: str) -> list[str] | None:
    """The names in a decoded address, or None when one of them could lead somewhere else than below its folder. The check
    and the opening of a file both use this list, so they can't disagree. Windows reads more into a name than other
    systems: a drive (C:), another stream of a file (a:b), a device (NUL), dots and blanks at the end that vanish."""
    parts = [part for part in text.split("/") if part not in ("", ".")]
    for part in parts:
        if part.startswith(".") or "\\" in part or "\0" in part:
            return None
        if WINDOWS and (part[-1] in ". " or re.search(r'[\x00-\x1f:*?"<>|]', part) or _DEVICE.fullmatch(part)):
            return None
    return parts


class AtlasHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".svg": "image/svg+xml",
        ".json": "application/json; charset=utf-8",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".glb": "model/gltf-binary",
        ".gltf": "model/gltf+json",
        ".webmanifest": "application/manifest+json",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_HEAD(self):
        parsed = urlparse(self.path)
        if parsed.path == "/health":
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return
        if not self._is_allowed_static_path(parsed.path):
            self.send_error(404)
            return
        super().do_HEAD()

    @staticmethod
    def _is_allowed_static_path(path: str) -> bool:
        parts = safe_parts(unquote(path))
        if parts is None:
            return False
        decoded = "/" + "/".join(parts)
        if decoded == "/":
            return True
        if decoded in ALLOWED_STATIC_FILES:
            return True
        return any(
            decoded == prefix.rstrip("/") or decoded.startswith(prefix)
            for prefix in ALLOWED_STATIC_PREFIXES
        )

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/health":
            return self.send_json(
                {
                    "status": "ok",
                    "version": VERSION,
                    "service": "antariksha-engine",
                    "openSpaceData": OPENSPACE_ROOT.is_dir(),
                    "v2Cards": (V2_CARDS_DIR / "cards.json").is_file(),
                    "v2SkyCatalog": (V2_CARDS_DIR / "sky_catalog.json").is_file(),
                    "spice": spice is not None,
                    "sgp4": Satrec is not None,
                }
            )
        if parsed.path == "/api/catalog":
            return self.send_json(
                {
                    "objects": BODIES,
                    "source": "NASA and JPL object reference pages",
                    "scope": "Selected Solar System objects",
                }
            )
        if parsed.path == "/api/v2/cards":
            query = parse_qs(parsed.query)
            card_id = query.get("id", [""])[0].strip()
            cat_filter = query.get("category", [""])[0].strip().lower()
            needle = query.get("q", [""])[0].strip().lower()
            bundle = v2_cards_bundle()
            if card_id:
                match = next((c for c in bundle["cards"] if c["id"] == card_id), None)
                if not match:
                    return self.send_json({"error": "Card not found."}, 404)
                return self.send_json({"card": match})
            filtered = bundle["cards"]
            if cat_filter and cat_filter != "all":
                filtered = [c for c in filtered if c.get("category", "").lower() == cat_filter]
            if needle:
                filtered = [
                    c
                    for c in filtered
                    if needle in f"{c.get('name','')} {c.get('category','')} {c.get('subtitle','')} {c.get('about','')} {c.get('constAbbr','')}".lower()
                ]
            return self.send_json(
                {
                    "version": bundle["version"],
                    "language": bundle["language"],
                    "totalCards": len(filtered),
                    "mediaPolicy": bundle["mediaPolicy"],
                    "abbrToCardId": bundle.get("abbrToCardId", {}),
                    "cardToSolarBody": bundle.get("cardToSolarBody", {}),
                    "showerSlugMap": bundle.get("showerSlugMap", {}),
                    "cards": filtered,
                }
            )
        if parsed.path == "/api/v2/sky-stars":
            return self.send_json(v2_sky_catalog())
        if parsed.path == "/api/v2/faint-stars":
            return self.send_json({"stars": gaia.faint() if gaia.available() else [], "source": "ESA, Hipparcos"})
        if parsed.path == "/api/exoplanets/system":
            return self.send_json(exoplanets.system(parse_qs(parsed.query).get("name", [""])[0][:120]))
        if parsed.path == "/api/openspace/catalog":
            return self.send_json(openspace_inventory())
        if parsed.path == "/api/openspace/models":
            return self.send_json(openspace_model_inventory())
        if parsed.path == "/api/openspace/constellations":
            return self.send_json(openspace_constellations())
        if parsed.path == "/api/openspace/universe":
            query = parse_qs(parsed.query)
            catalog_id = query.get("catalog", ["stars"])[0]
            try:
                offset = max(0, int(query.get("offset", ["0"])[0]))
                limit = min(50000, max(1, int(query.get("limit", ["20000"])[0])))
                if catalog_id == "stars" and query.get("form", [""])[0] == "columns":
                    packed = universe_columns(offset, limit, query.get("q", [""])[0])
                    if packed is not None:
                        return self.send_bytes(packed, "application/octet-stream")
                return self.send_json(
                    universe_points(catalog_id, offset, limit, query.get("q", [""])[0])
                )
            except ValueError as exc:
                return self.send_json({"error": str(exc)}, 400)
        if parsed.path == "/api/openspace/universe-names":
            query = parse_qs(parsed.query)
            catalog_id = query.get("catalog", ["stars"])[0]
            try:
                limit = min(5000, max(1, int(query.get("limit", ["2500"])[0])))
                return self.send_json(
                    universe_object_names(catalog_id, query.get("q", [""])[0], limit)
                )
            except ValueError as exc:
                return self.send_json({"error": str(exc)}, 400)
        if parsed.path == "/api/openspace/satellites":
            query = parse_qs(parsed.query)
            epoch = query.get("epoch", [datetime.now(timezone.utc).isoformat()])[0]
            feed = query.get("feed", ["all"])[0]
            try:
                parsed_epoch = datetime.fromisoformat(epoch.replace("Z", "+00:00"))
                if parsed_epoch.tzinfo is None:
                    parsed_epoch = parsed_epoch.replace(tzinfo=timezone.utc)
                epoch = parsed_epoch.astimezone(timezone.utc).isoformat()
                return self.send_json(
                    satellite_positions(
                        epoch, feed, query.get("q", [""])[0], query.get("country", [""])[0]
                    )
                )
            except (ValueError, OverflowError) as exc:
                return self.send_json({"error": str(exc)}, 400)
        if parsed.path == "/api/openspace/satellite-orbits":
            query = parse_qs(parsed.query)
            epoch = query.get("epoch", [datetime.now(timezone.utc).isoformat()])[0]
            feed = query.get("feed", ["all"])[0]
            target_id = query.get("id", [""])[0]
            try:
                parsed_epoch = datetime.fromisoformat(epoch.replace("Z", "+00:00"))
                if parsed_epoch.tzinfo is None:
                    parsed_epoch = parsed_epoch.replace(tzinfo=timezone.utc)
                epoch = parsed_epoch.astimezone(timezone.utc).isoformat()
                max_orbits = max(1, min(120, int(query.get("limit", ["72"])[0])))
                samples = max(24, min(180, int(query.get("samples", ["64"])[0])))
                return self.send_json(
                    satellite_orbit_tracks(
                        epoch, feed, query.get("q", [""])[0], target_id, max_orbits, samples,
                        query.get("country", [""])[0],
                    )
                )
            except (ValueError, OverflowError) as exc:
                return self.send_json({"error": str(exc)}, 400)
        if parsed.path == "/api/positions":
            epoch = parse_qs(parsed.query).get("epoch", [""])[0]
            query = parse_qs(parsed.query)
            model = query.get("model", ["kepler"])[0]
            try:
                parsed_epoch = datetime.fromisoformat(epoch.replace("Z", "+00:00"))
                if parsed_epoch.tzinfo is None:
                    parsed_epoch = parsed_epoch.replace(tzinfo=timezone.utc)
                epoch = parsed_epoch.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M")
            except ValueError:
                return self.send_json({"error": "Use an ISO 8601 date and time."}, 400)
            try:
                use_spice = model == "spice" and _spice_ready()
                payload = (
                    spice_positions_for(epoch)
                    if use_spice
                    else positions_for(epoch)
                )
                if model == "spice" and not use_spice:
                    payload["fallbackFrom"] = "spice"
                try:
                    latitude = float(query.get("lat", ["-6.2088"])[0])
                    longitude = float(query.get("lon", ["106.8456"])[0])
                except ValueError:
                    latitude, longitude = -6.2088, 106.8456
                attach_observing(
                    payload,
                    max(-89.5, min(89.5, latitude)),
                    ((longitude + 180.0) % 360.0) - 180.0,
                )
                return self.send_json(payload)
            except ValueError as exc:
                return self.send_json({"error": str(exc)}, 400)
        if parsed.path == "/api/riseset":
            query = parse_qs(parsed.query)
            try:
                ra = float(query.get("ra", ["0"])[0]) % 360.0
                dec = max(-89.9, min(89.9, float(query.get("dec", ["0"])[0])))
                epoch = query.get(
                    "epoch", [datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M")]
                )[0]
                parsed_epoch = datetime.fromisoformat(epoch.replace("Z", "+00:00"))
                if parsed_epoch.tzinfo is None:
                    parsed_epoch = parsed_epoch.replace(tzinfo=timezone.utc)
                parsed_epoch = parsed_epoch.astimezone(timezone.utc)
                latitude = float(query.get("lat", ["-6.2088"])[0])
                longitude = float(query.get("lon", ["106.8456"])[0])
            except ValueError:
                return self.send_json(
                    {"error": "Provide numeric RA/Dec and a valid ISO 8601 epoch."},
                    400,
                )
            lat_clamped = max(-89.5, min(89.5, latitude))
            lon_wrapped = ((longitude + 180.0) % 360.0) - 180.0
            midnight = parsed_epoch.replace(hour=0, minute=0, second=0, microsecond=0)
            window = rise_set_for(ra, dec, midnight, lat_clamped, lon_wrapped)
            altitude, azimuth = horizontal_angles(
                ra, dec, julian_date(parsed_epoch), lat_clamped, lon_wrapped
            )
            return self.send_json(
                {
                    "ra": round(ra, 4),
                    "dec": round(dec, 4),
                    "altitude": round(altitude, 2),
                    "azimuth": round(azimuth, 2),
                    "epoch": parsed_epoch.strftime("%Y-%m-%d %H:%M"),
                    **window,
                }
            )
        if parsed.path == "/api/orbits":
            query = parse_qs(parsed.query)
            epoch = query.get("epoch", [""])[0]
            try:
                parsed_epoch = datetime.fromisoformat(epoch.replace("Z", "+00:00"))
                if parsed_epoch.tzinfo is None:
                    parsed_epoch = parsed_epoch.replace(tzinfo=timezone.utc)
                samples = min(360, max(48, int(query.get("samples", ["180"])[0])))
                return self.send_json(
                    orbit_paths_for(
                        parsed_epoch.astimezone(timezone.utc).isoformat(), samples
                    )
                )
            except (ValueError, OverflowError) as exc:
                return self.send_json({"error": str(exc)}, 400)
        if parsed.path == "/api/trajectory":
            query = parse_qs(parsed.query)
            epoch = query.get("epoch", [""])[0]
            object_id = query.get("id", [""])[0]
            try:
                parsed_epoch = datetime.fromisoformat(epoch.replace("Z", "+00:00"))
                if parsed_epoch.tzinfo is None:
                    parsed_epoch = parsed_epoch.replace(tzinfo=timezone.utc)
                days = int(query.get("days", ["365"])[0])
                samples = int(query.get("samples", ["120"])[0])
                model = query.get("model", ["spice"])[0]
                if not object_id:
                    raise ValueError("Select an object to draw its trajectory.")
                effective_model = (
                    "spice" if (model == "spice" and _spice_ready()) else "kepler"
                )
                result = trajectory_for(
                    parsed_epoch.astimezone(timezone.utc).isoformat(),
                    object_id,
                    effective_model,
                    days,
                    samples,
                )
                if len(result["points"]) < 2:
                    raise ValueError(
                        "The selected object has no local trajectory for that date range."
                    )
                return self.send_json(result)
            except (ValueError, OverflowError) as exc:
                return self.send_json({"error": str(exc)}, 400)
        if not self._is_allowed_static_path(parsed.path):
            return self.send_json({"error": "Not found."}, 404)
        return super().do_GET()

    def send_json(self, payload: dict, status: int = 200):
        data = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode("utf-8")   # no browser can read NaN
        self.send_bytes(data, "application/json; charset=utf-8", status)

    def send_bytes(self, data: bytes, kind: str, status: int = 200):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    print(f"Open Cosmic Atlas running at http://{HOST}:{PORT}")
    ThreadingHTTPServer((HOST, PORT), AtlasHandler).serve_forever()
