"""Offline-first web server with a local Keplerian ephemeris model."""

from __future__ import annotations

import json
import math
import os
import csv
import threading
from functools import lru_cache
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs

import sys

ROOT = Path(__file__).resolve().parent
HOST = os.getenv("ATLAS_HOST", "127.0.0.1")
PORT = int(os.getenv("ATLAS_PORT", "8000"))
ORBIT_DATA = json.loads((ROOT / "data" / "orbital_elements.json").read_text(encoding="utf-8"))
OPENSPACE_ROOT = ROOT / "data" / "openspace-0.22.1"
OPENSPACE_HTTP = OPENSPACE_ROOT / "sync" / "http"
OPENSPACE_URL = OPENSPACE_ROOT / "sync" / "url"
OPENSPACE_ASSETS = OPENSPACE_ROOT / "assets"
sys.path.insert(0, str(ROOT / "vendor" / "python"))
try:
    import spiceypy as spice
except ImportError:
    spice = None
try:
    from sgp4.api import Satrec, jday
    from sgp4 import omm
    def greenwich_sidereal(julian_day_value: float) -> float:
        centuries = (julian_day_value - 2451545.0) / 36525.0
        seconds = (67310.54841 + (876600.0 * 3600 + 8640184.812866) * centuries
                   + 0.093104 * centuries ** 2 - 6.2e-6 * centuries ** 3)
        return math.radians((seconds / 240.0) % 360.0)
except ImportError:
    Satrec = jday = omm = greenwich_sidereal = None

SPICE_LOCK = threading.Lock()
SPICE_LOADED = False
SPICE_KERNELS = [
    OPENSPACE_ROOT / "sync" / "http" / "general_lsk" / "1" / "naif0012.tls",
    OPENSPACE_ROOT / "sync" / "http" / "general_spk" / "2" / "de430.bsp",
]
SPICE_TARGETS = {
    "mercury": "MERCURY BARYCENTER", "venus": "VENUS BARYCENTER",
    "earth": "EARTH", "moon": "MOON", "mars": "MARS BARYCENTER",
    "jupiter": "JUPITER BARYCENTER", "saturn": "SATURN BARYCENTER",
    "uranus": "URANUS BARYCENTER", "neptune": "NEPTUNE BARYCENTER",
    "pluto": "PLUTO BARYCENTER",
}
SATELLITE_FEEDS = {
    "iss": ("ISS", "satellite_csv_data_iss(1422539175240588927)/files/ISS.txt"),
    "starlink": ("Starlink", "satellite_csv_data_starlink(15120895087744267922)/files/starlink.txt"),
    "tle-new": ("Other satellites", "satellite_csv_data_tle-new(17296602295330536450)/files/tle-new.txt"),
    "stations": ("Space stations", "satellite_csv_data_stations(8089358108886193617)/files/stations.txt"),
    "tiangong": ("Tiangong", "satellite_csv_data_tiangong(10882534229838897244)/files/Tiangong.txt"),
    "geo": ("Geostationary", "satellite_csv_data_geo(16058965990266638861)/files/geo.txt"),
    "gps-ops": ("GPS satellites", "satellite_csv_data_gps-ops(4584885560482357445)/files/gps-ops.txt"),
    "visual": ("Visible satellites", "satellite_csv_data_visual(14860697665364177022)/files/visual.txt"),
}
POINT_CATALOGS = {
    "stars": OPENSPACE_HTTP / "stars_du" / "7" / "stars.speck",
    "exoplanets": OPENSPACE_HTTP / "digitaluniverse_exoplanets_speck" / "6" / "expl.speck",
    "galaxies": OPENSPACE_HTTP / "digitaluniverse_tully_speck" / "4" / "tully.speck",
    "quasars": OPENSPACE_HTTP / "digitaluniverse_quasars_speck" / "3" / "qso.speck",
    "pulsars": OPENSPACE_HTTP / "digitaluniverse_pulsars_speck" / "3" / "pulsars.speck",
    "globular-clusters": OPENSPACE_HTTP / "digitaluniverse_globularclusters_speck" / "3" / "gc.speck",
    "open-clusters": OPENSPACE_HTTP / "digitaluniverse_openclusters_speck" / "5" / "oc.speck",
    "nebulae": OPENSPACE_HTTP / "digitaluniverse_planetarynebulae_speck" / "3" / "pn.speck",
    "supernova-remnants": OPENSPACE_HTTP / "digitaluniverse_supernovaremnants_speck" / "3" / "snr.speck",
    "brown-dwarfs": OPENSPACE_HTTP / "digitaluniverse_brown_dwarfs_speck" / "3" / "bd.speck",
    "nearby-galaxies": OPENSPACE_HTTP / "digitaluniverse_localdwarfs_speck" / "2" / "localgroup.speck",
    "2mass": OPENSPACE_HTTP / "digitaluniverse_2mass_speck" / "2" / "2MASS.speck",
    "sloan-dss": OPENSPACE_HTTP / "digitaluniverse_sloandss_speck" / "4" / "sdss.speck",
    "6df": OPENSPACE_HTTP / "digitaluniverse_6dF_speck" / "3" / "6dF.speck",
    "2df": OPENSPACE_HTTP / "digitaluniverse_2dF_speck" / "3" / "2dF.speck",
}
for _speck_path in OPENSPACE_HTTP.rglob("*.speck") if OPENSPACE_HTTP.is_dir() else ():
    _relative_speck = _speck_path.relative_to(OPENSPACE_HTTP).as_posix()
    if _speck_path not in POINT_CATALOGS.values():
        POINT_CATALOGS[f"speck:{_relative_speck}"] = _speck_path
POINT_CACHE = {}
TLE_CACHE = None
MODEL_EXTENSIONS = {".glb": "glTF Binary", ".gltf": "glTF", ".fbx": "Autodesk FBX"}

# Horizons major-body IDs. Small-body IDs use the unambiguous semicolon form.
BODIES = [
    {"id":"sun","name":"Sun","kind":"Star","horizons":"10","color":"#ffd16b","symbol":"☼","about":"The star at the center of our planetary system. Its gravity holds the planets, asteroids, and comets in orbit.","facts":[("Mean radius","695,700 km","measured"),("Age","about 4.6 billion years","estimated")],"sources":[("NASA Sun overview","https://science.nasa.gov/sun/"),("NASA Solar System Exploration","https://science.nasa.gov/solar-system/")]},
    {"id":"mercury","name":"Mercury","kind":"Terrestrial planet","horizons":"199","color":"#b9a9a0","symbol":"☿","about":"A small, rocky world with a heavily cratered surface. Mercury completes an orbit around the Sun in about 88 Earth days.","facts":[("Mean radius","2,439.7 km","measured"),("Orbital period","87.97 Earth days","measured")],"sources":[("NASA Mercury facts","https://science.nasa.gov/mercury/facts/")]},
    {"id":"venus","name":"Venus","kind":"Terrestrial planet","horizons":"299","color":"#f2bd79","symbol":"♀","about":"A rocky planet wrapped in a thick carbon-dioxide atmosphere. Its cloud tops hide a surface hot enough to melt lead.","facts":[("Mean radius","6,051.8 km","measured"),("Orbital period","224.7 Earth days","measured")],"sources":[("NASA Venus facts","https://science.nasa.gov/venus/venus-facts/")]},
    {"id":"earth","name":"Earth","kind":"Terrestrial planet","horizons":"399","color":"#70c7ff","symbol":"♁","about":"Our home world, and the only world currently known to support life. Liquid water covers most of its surface.","facts":[("Mean radius","6,371 km","measured"),("Orbital period","365.26 days","measured")],"sources":[("NASA Earth facts","https://science.nasa.gov/earth/facts/")]},
    {"id":"moon","name":"Moon","kind":"Natural satellite","horizons":"301","color":"#e7e8f2","symbol":"☾","about":"Earth’s natural satellite. Its familiar phases come from the changing portion of its sunlit half visible from Earth.","facts":[("Mean radius","1,737.4 km","measured"),("Mean distance from Earth","384,400 km","measured")],"sources":[("NASA Moon facts","https://science.nasa.gov/moon/facts/")]},
    {"id":"mars","name":"Mars","kind":"Terrestrial planet","horizons":"499","color":"#ff876e","symbol":"♂","about":"A cold desert planet with ancient river valleys, polar ice, and the largest volcano known in the Solar System.","facts":[("Mean radius","3,389.5 km","measured"),("Orbital period","686.98 Earth days","measured")],"sources":[("NASA Mars facts","https://science.nasa.gov/mars/facts/")]},
    {"id":"jupiter","name":"Jupiter","kind":"Gas giant","horizons":"599","color":"#e9b282","symbol":"♃","about":"The largest planet. Jupiter is a gas giant with faint rings and many moons, including the four large moons first observed by Galileo.","facts":[("Mean radius","69,911 km","measured"),("Orbital period","11.86 Earth years","measured")],"sources":[("NASA Jupiter facts","https://science.nasa.gov/jupiter/jupiter-facts/")]},
    {"id":"saturn","name":"Saturn","kind":"Gas giant","horizons":"699","color":"#f2d59b","symbol":"♄","about":"A gas giant surrounded by bright rings made mostly of countless pieces of ice and rock.","facts":[("Mean radius","58,232 km","measured"),("Orbital period","29.45 Earth years","measured")],"sources":[("NASA Saturn facts","https://science.nasa.gov/saturn/facts/")]},
    {"id":"uranus","name":"Uranus","kind":"Ice giant","horizons":"799","color":"#98e5df","symbol":"⛢","about":"An ice giant with a blue-green atmosphere and a dramatically tilted rotation axis. It rotates almost on its side.","facts":[("Mean radius","25,362 km","measured"),("Orbital period","84.02 Earth years","measured")],"sources":[("NASA Uranus facts","https://science.nasa.gov/uranus/facts/")]},
    {"id":"neptune","name":"Neptune","kind":"Ice giant","horizons":"899","color":"#759cff","symbol":"♆","about":"A distant, windy ice giant. Neptune was the first planet located through mathematical prediction before it was seen through a telescope.","facts":[("Mean radius","24,622 km","measured"),("Orbital period","164.8 Earth years","measured")],"sources":[("NASA Neptune facts","https://science.nasa.gov/neptune/facts/")]},
    {"id":"pluto","name":"Pluto","kind":"Dwarf planet","horizons":"999","color":"#d6a795","symbol":"✦","about":"A small, icy dwarf planet in the Kuiper Belt. NASA’s New Horizons spacecraft revealed mountains, glaciers, and a complex atmosphere.","facts":[("Mean radius","1,188.3 km","measured"),("Orbital period","247.9 Earth years","measured")],"sources":[("NASA Pluto facts","https://science.nasa.gov/dwarf-planets/pluto/facts/")]},
    {"id":"ceres","name":"Ceres","kind":"Dwarf planet · asteroid belt","horizons":"1;","color":"#c4b7a8","symbol":"✧","about":"The largest object in the asteroid belt between Mars and Jupiter. Ceres is the only dwarf planet in the inner Solar System.","facts":[("Mean radius","about 469.7 km","measured"),("Region","Main asteroid belt","catalogued")],"sources":[("NASA Ceres facts","https://science.nasa.gov/dwarf-planets/ceres/")]},
    {"id":"halley","name":"1P/Halley","kind":"Periodic comet","horizons":"DES=1P/Halley;","color":"#a9ffe0","symbol":"☄","about":"A short-period comet visible from Earth about once every 76 years. Its orbit carries it from the inner Solar System far beyond Neptune.","facts":[("Orbital period","about 76 years","estimated"),("Last perihelion","1986","measured")],"sources":[("NASA Solar System Exploration","https://science.nasa.gov/solar-system/comets/1p-halley/")]},
]

_body_by_id = {body["id"]: body for body in BODIES}
def julian_date(value: datetime) -> float:
    return value.timestamp() / 86400.0 + 2440587.5


def wrap_radians(value: float) -> float:
    return value % (2.0 * math.pi)


def solve_kepler(mean_anomaly: float, eccentricity: float) -> float:
    """Solve E - e sin(E) = M with Newton iteration; angles are radians."""
    mean_anomaly = (mean_anomaly + math.pi) % (2.0 * math.pi) - math.pi
    eccentric_anomaly = mean_anomaly if eccentricity < 0.8 else math.copysign(math.pi, mean_anomaly or 1.0)
    for _ in range(20):
        delta = (eccentric_anomaly - eccentricity * math.sin(eccentric_anomaly) - mean_anomaly) / (1.0 - eccentricity * math.cos(eccentric_anomaly))
        eccentric_anomaly -= delta
        if abs(delta) < 1e-13:
            break
    return eccentric_anomaly


def rotate_orbital_plane(a: float, e: float, inclination_deg: float, node_deg: float, argument_deg: float, mean_anomaly_deg: float) -> tuple[float, float, float]:
    inclination, node, argument = map(math.radians, (inclination_deg, node_deg, argument_deg))
    eccentric_anomaly = solve_kepler(math.radians(mean_anomaly_deg), e)
    x_orbit = a * (math.cos(eccentric_anomaly) - e)
    y_orbit = a * math.sqrt(max(0.0, 1.0 - e * e)) * math.sin(eccentric_anomaly)
    cw, sw = math.cos(argument), math.sin(argument)
    ci, si = math.cos(inclination), math.sin(inclination)
    cn, sn = math.cos(node), math.sin(node)
    x = (cw*cn - sw*sn*ci)*x_orbit + (-sw*cn - cw*sn*ci)*y_orbit
    y = (cw*sn + sw*cn*ci)*x_orbit + (-sw*sn + cw*cn*ci)*y_orbit
    z = (sw*si)*x_orbit + (cw*si)*y_orbit
    return x, y, z


def planet_position(key: str, julian_day: float) -> tuple[float, float, float]:
    base = ORBIT_DATA["planets"][key]
    rates = base["rates"]
    centuries = (julian_day - 2451545.0) / 36525.0
    values = {name: base[name] + rates[name] * centuries for name in ("a", "e", "i", "L", "peri", "node")}
    argument = values["peri"] - values["node"]
    mean_anomaly = values["L"] - values["peri"]
    return rotate_orbital_plane(values["a"], values["e"], values["i"], values["node"], argument, mean_anomaly)


def moon_relative_position(julian_day: float) -> tuple[float, float, float]:
    elements = ORBIT_DATA["moon"]
    days = julian_day - 2451545.0
    longitude = elements["mean_longitude_deg"] + elements["mean_longitude_rate_deg_day"] * days
    perihelion = elements["longitude_perihelion_deg"] + elements["longitude_perihelion_rate_deg_day"] * days
    node = elements["ascending_node_deg"] + elements["ascending_node_rate_deg_day"] * days
    return rotate_orbital_plane(elements["a_au"], elements["e"], elements["i_deg"], node, perihelion - node, longitude - perihelion)


def small_body_position(elements: dict, julian_day: float) -> tuple[float, float, float]:
    days = julian_day - elements["epoch_jd_tdb"]
    mean_motion = math.degrees(0.01720209895 / (elements["a_au"] ** 1.5))
    mean_anomaly = elements["mean_anomaly_deg"] + mean_motion * days
    return rotate_orbital_plane(elements["a_au"], elements["e"], elements["i_deg"], elements["node_deg"], elements["argument_perihelion_deg"], mean_anomaly)


def vector_record(object_id: str, xyz: tuple[float, float, float], method: str) -> dict:
    x, y, z = (float(value) for value in xyz)
    return {"id": object_id, "x": x, "y": y, "z": z, "distanceAu": math.sqrt(x*x + y*y + z*z), "method": method, "status": "modelled"}


def positions_for(epoch: str) -> dict:
    date = datetime.fromisoformat(epoch).replace(tzinfo=timezone.utc)
    if not 1800 <= date.year <= 2050:
        raise ValueError("The local planet model is fitted for dates from 1800 through 2050. Choose a date in that range.")
    jd = julian_date(date)
    model = ORBIT_DATA["position_model"]
    emb = planet_position("earth_moon_barycenter", jd)
    moon_relative = moon_relative_position(jd)
    moon_mass_fraction = 0.0121505856
    earth = tuple(emb[index] - moon_mass_fraction * moon_relative[index] for index in range(3))
    moon = tuple(emb[index] + (1.0 - moon_mass_fraction) * moon_relative[index] for index in range(3))
    positions = [vector_record("sun", (0.0, 0.0, 0.0), "heliocentric origin")]
    for body in BODIES:
        body_id = body["id"]
        if body_id in ("sun", "moon"):
            continue
        if body_id == "earth":
            xyz, method = earth, "JPL Earth-Moon barycenter elements with local lunar correction"
        elif body_id in ORBIT_DATA["planets"]:
            xyz, method = planet_position(body_id, jd), "JPL approximate planetary elements; Keplerian model"
        elif body_id in ORBIT_DATA["small_bodies"]:
            xyz, method = small_body_position(ORBIT_DATA["small_bodies"][body_id], jd), "JPL SBDB osculating elements; two-body propagation"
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


def spice_positions_for(epoch: str) -> dict:
    global SPICE_LOADED
    if spice is None:
        raise ValueError("The bundled SPICE runtime is unavailable.")
    date = datetime.fromisoformat(epoch).replace(tzinfo=timezone.utc)
    if not 1850 <= date.year <= 2150:
        raise ValueError("The local DE430 kernel covers dates from 1850 through 2150.")
    with SPICE_LOCK:
        if not SPICE_LOADED:
            missing = [str(path) for path in SPICE_KERNELS if not path.is_file()]
            if missing:
                raise ValueError("A required local SPICE kernel is missing: " + ", ".join(missing))
            for path in SPICE_KERNELS:
                spice.furnsh(str(path))
            SPICE_LOADED = True
        et = spice.utc2et(date.strftime("%Y-%m-%dT%H:%M:%S"))
        positions = [vector_record("sun", (0.0, 0.0, 0.0), "DE430 heliocentric origin")]
        for body_id, target in SPICE_TARGETS.items():
            state = spice.spkezr(target, et, "J2000", "NONE", "SUN")[0]
            x, y, z = state[:3]
            obliquity = math.radians(23.439291111)
            xyz = (x / 149597870.7,
                   (math.cos(obliquity) * y + math.sin(obliquity) * z) / 149597870.7,
                   (-math.sin(obliquity) * y + math.cos(obliquity) * z) / 149597870.7)
            positions.append(vector_record(body_id, xyz, "JPL DE430 SPICE kernel; geometric J2000 vector from Sun"))
        jd = julian_date(date)
        for body_id in ("ceres", "halley"):
            xyz = small_body_position(ORBIT_DATA["small_bodies"][body_id], jd)
            positions.append(vector_record(body_id, xyz, "JPL SBDB osculating elements; local two-body fallback"))
    return {
        "epoch": epoch, "source": "Bundled OpenSpace DE430 SPK and NAIF leap-seconds kernel",
        "model": "JPL DE430 SPICE ephemeris with two-body small-body fallback", "validRange": "1850-2150",
        "parameterSnapshot": "DE430 planetary ephemeris kernel",
        "parameterSnapshotDate": "DE430", "calculatedAt": datetime.now(timezone.utc).isoformat(),
        "positions": positions, "errors": [],
    }


def orbit_paths_for(epoch: str, samples: int = 180) -> dict:
    """Return full osculating Kepler paths in heliocentric AU coordinates."""
    date = datetime.fromisoformat(epoch.replace("Z", "+00:00"))
    if date.tzinfo is None:
        date = date.replace(tzinfo=timezone.utc)
    jd = julian_date(date)
    paths = []
    for body_id, element_key in ((key, key) for key in ORBIT_DATA["planets"] if key != "earth_moon_barycenter"):
        base = ORBIT_DATA["planets"][element_key]
        centuries = (jd - 2451545.0) / 36525.0
        rates = base["rates"]
        values = {name: base[name] + rates[name] * centuries for name in ("a", "e", "i", "L", "peri", "node")}
        current_anomaly = values["L"] - values["peri"]
        xyz = [rotate_orbital_plane(values["a"], values["e"], values["i"], values["node"], values["peri"] - values["node"], current_anomaly + 360.0 * index / samples) for index in range(samples + 1)]
        paths.append({"id": body_id, "points": xyz, "source": "JPL approximate osculating elements"})

    earth_base = ORBIT_DATA["planets"]["earth_moon_barycenter"]
    centuries = (jd - 2451545.0) / 36525.0
    earth_values = {name: earth_base[name] + earth_base["rates"][name] * centuries for name in ("a", "e", "i", "L", "peri", "node")}
    earth_anomaly = earth_values["L"] - earth_values["peri"]
    earth_path = [rotate_orbital_plane(earth_values["a"], earth_values["e"], earth_values["i"], earth_values["node"], earth_values["peri"] - earth_values["node"], earth_anomaly + 360.0 * index / samples) for index in range(samples + 1)]
    paths.append({"id": "earth", "points": earth_path, "source": "JPL approximate Earth-Moon barycenter elements"})

    for body_id, elements in ORBIT_DATA["small_bodies"].items():
        anomaly = elements["mean_anomaly_deg"]
        xyz = [rotate_orbital_plane(elements["a_au"], elements["e"], elements["i_deg"], elements["node_deg"], elements["argument_perihelion_deg"], anomaly + 360.0 * index / samples) for index in range(samples + 1)]
        paths.append({"id": body_id, "points": xyz, "source": "JPL SBDB osculating elements"})

    moon = ORBIT_DATA["moon"]
    lunar_days = jd - 2451545.0
    moon_longitude = moon["mean_longitude_deg"] + moon["mean_longitude_rate_deg_day"] * lunar_days
    moon_perihelion = moon["longitude_perihelion_deg"] + moon["longitude_perihelion_rate_deg_day"] * lunar_days
    moon_node = moon["ascending_node_deg"] + moon["ascending_node_rate_deg_day"] * lunar_days
    moon_anomaly = moon_longitude - moon_perihelion
    earth_now = planet_position("earth_moon_barycenter", jd)
    moon_relative = [rotate_orbital_plane(moon["a_au"], moon["e"], moon["i_deg"], moon_node, moon_perihelion - moon_node, moon_anomaly + 360.0 * index / samples) for index in range(samples + 1)]
    paths.append({"id": "moon", "points": [tuple(earth_now[i] + p[i] for i in range(3)) for p in moon_relative], "source": "Simplified local lunar mean orbit"})
    return {"epoch": epoch, "units": "AU", "model": "Keplerian osculating orbit paths", "samples": samples, "paths": paths}


def trajectory_for(epoch: str, object_id: str, model: str, days: int = 365, samples: int = 120) -> dict:
    """Propagate one local object through a trailing time window."""
    date = datetime.fromisoformat(epoch.replace("Z", "+00:00"))
    if date.tzinfo is None:
        date = date.replace(tzinfo=timezone.utc)
    days = min(3650, max(1, int(days)))
    samples = min(240, max(24, int(samples)))
    positions_at = spice_positions_for if model == "spice" else positions_for
    track = []
    source = ""
    for index in range(samples + 1):
        sample_date = date - timedelta(days=days * (1.0 - index / samples))
        result = positions_at(sample_date.strftime("%Y-%m-%dT%H:%M"))
        match = next((item for item in result["positions"] if item["id"] == object_id), None)
        if match:
            track.append([match["x"], match["y"], match["z"]])
            source = match["method"]
    return {"id": object_id, "epoch": epoch, "days": days, "units": "AU", "source": source, "points": track}


def speck_record(line: str, catalog_id: str) -> dict | None:
    line = line.strip()
    if not line or line.startswith(("#", "datavar", "texture", "polyorivar")):
        return None
    data, _, label = line.partition("#")
    values = data.split()
    if len(values) < 3:
        return None
    try:
        x, y, z = map(float, values[:3])
        extras = list(map(float, values[3:]))
    except ValueError:
        return None
    if not all(math.isfinite(v) for v in (x, y, z)):
        return None
    name = label.strip().split("|")[0].strip() if label.strip() else ""
    record = {"x": x, "y": y, "z": z, "name": name}
    if catalog_id == "stars":
        record.update({"colorIndex": extras[0] if len(extras) > 0 else 0.65,
                       "apparentMagnitude": extras[3] if len(extras) > 3 else 8.0,
                       "distanceLy": math.sqrt(x*x + y*y + z*z) * 3.26156})
    elif catalog_id == "exoplanets":
        record.update({"discoveryMethod": int(extras[0]) if len(extras) > 0 else 0,
                       "discoveryYear": int(extras[1]) if len(extras) > 1 else 0,
                       "planetCount": int(extras[2]) if len(extras) > 2 else 0,
                       "distanceLy": math.sqrt(x*x + y*y + z*z) * 3.26156})
    return record


def parse_speck(catalog_id: str) -> list[dict]:
    path = POINT_CATALOGS.get(catalog_id)
    if path is None or not path.is_file():
        raise ValueError("Unknown or unavailable universe dataset.")
    cache_key = (catalog_id, path.stat().st_mtime_ns)
    if cache_key in POINT_CACHE:
        return POINT_CACHE[cache_key]
    rows = []
    with path.open("r", encoding="utf-8", errors="replace") as source:
        for line in source:
            record = speck_record(line, catalog_id)
            if record is not None:
                rows.append(record)
    if catalog_id == "stars":
        rows.sort(key=lambda point: point.get("apparentMagnitude", 99))
    POINT_CACHE[cache_key] = rows
    return rows


def universe_points(catalog_id: str, offset: int, limit: int, query: str = "") -> dict:
    path = POINT_CATALOGS.get(catalog_id)
    if path is None or not path.is_file():
        raise ValueError("Unknown or unavailable universe dataset.")
    needle = query.casefold()
    if catalog_id in {"stars", "exoplanets"}:
        rows = parse_speck(catalog_id)
        if needle:
            rows = [row for row in rows if needle in row.get("name", "").casefold()]
        total = len(rows)
        page = rows[offset:offset + limit]
        max_radius = max((math.hypot(row["x"], row["y"], row["z"]) for row in rows), default=0.0)
    else:
        total = 0
        page = []
        max_radius = 0.0
        with path.open("r", encoding="utf-8", errors="replace") as source:
            for line in source:
                record = speck_record(line, catalog_id)
                if record is None or (needle and needle not in record["name"].casefold()):
                    continue
                max_radius = max(max_radius, math.hypot(record["x"], record["y"], record["z"]))
                if offset <= total < offset + limit:
                    page.append(record)
                total += 1
    return {"catalog": catalog_id, "total": total, "offset": offset,
            "nextOffset": offset + len(page) if offset + len(page) < total else None,
            "maxRadius": max_radius,
            "points": page, "units": "parsecs" if catalog_id in {"stars", "exoplanets"} else "native catalog coordinates",
            "source": "OpenSpace Digital Universe local SPECK catalog"}


def satellite_positions(epoch: str, selected_feed: str = "all", query: str = "") -> dict:
    if Satrec is None:
        raise ValueError("The bundled SGP4 runtime is unavailable.")
    when = datetime.fromisoformat(epoch).replace(tzinfo=timezone.utc)
    feed_ids = [selected_feed] if selected_feed in SATELLITE_FEEDS else list(SATELLITE_FEEDS)
    latest_by_id = {}
    for feed_id in feed_ids:
        label, relative_path = SATELLITE_FEEDS[feed_id]
        path = OPENSPACE_URL / relative_path
        if not path.is_file():
            continue
        with path.open("r", encoding="utf-8-sig", newline="") as source:
            for row in csv.DictReader(source):
                try:
                    satrec = Satrec()
                    omm.initialize(satrec, row)
                    identity = row.get("NORAD_CAT_ID") or row.get("OBJECT_ID") or row.get("OBJECT_NAME")
                    epoch_dt = datetime.fromisoformat(row["EPOCH"].replace("Z", "+00:00")).replace(tzinfo=timezone.utc)
                    existing = latest_by_id.get(identity)
                    if existing and existing["epoch"] >= epoch_dt:
                        continue
                    latest_by_id[identity] = {"name": row.get("OBJECT_NAME", "Satellite"), "id": str(identity),
                                              "feed": label, "epoch": epoch_dt, "satrec": satrec}
                except (KeyError, TypeError, ValueError):
                    continue
    jd, fr = jday(when.year, when.month, when.day, when.hour, when.minute, when.second + when.microsecond / 1e6)
    theta = greenwich_sidereal(jd + fr)
    satellites = []
    errors = 0
    needle = query.casefold()
    for item in latest_by_id.values():
        if needle and needle not in item["name"].casefold() and needle not in item["id"].casefold() and needle not in item["feed"].casefold():
            continue
        error, position, _ = item["satrec"].sgp4(jd, fr)
        if error:
            errors += 1
            continue
        x_teme, y_teme, z_teme = position
        x = math.cos(theta) * x_teme + math.sin(theta) * y_teme
        y = -math.sin(theta) * x_teme + math.cos(theta) * y_teme
        z = z_teme
        p = math.hypot(x, y)
        lat = math.atan2(z, p * (1.0 - 6.69437999014e-3))
        for _ in range(5):
            n = 6378.137 / math.sqrt(1.0 - 6.69437999014e-3 * math.sin(lat) ** 2)
            alt = p / max(1e-12, math.cos(lat)) - n
            lat = math.atan2(z, p * (1.0 - 6.69437999014e-3 * n / (n + alt)))
        n = 6378.137 / math.sqrt(1.0 - 6.69437999014e-3 * math.sin(lat) ** 2)
        alt = p / max(1e-12, math.cos(lat)) - n
        age_hours = (when - item["epoch"]).total_seconds() / 3600.0
        satellites.append({"id": item["id"], "name": item["name"], "group": item["feed"],
                           "latitude": math.degrees(lat), "longitude": math.degrees(math.atan2(y, x)),
                           "altitudeKm": alt, "epoch": item["epoch"].isoformat(), "ageHours": age_hours})
    latest_element_epoch = max((item["epoch"] for item in latest_by_id.values()), default=None)
    return {"epoch": when.isoformat(), "source": "OpenSpace TLE/OMM snapshot propagated with SGP4",
            "tleSnapshotDate": latest_element_epoch.date().isoformat() if latest_element_epoch else None,
            "count": len(satellites), "propagationErrors": errors,
            "stale": any(abs(item["ageHours"]) > 72 for item in satellites), "satellites": satellites}


@lru_cache(maxsize=1)
def openspace_inventory() -> dict:
    roots = {"assets": OPENSPACE_ROOT / "assets", "full OpenSpace data directory": OPENSPACE_ROOT / "openspace-data",
             "profiles": OPENSPACE_ROOT / "profiles",
             "sync/http": OPENSPACE_HTTP, "sync/url": OPENSPACE_URL,
             "cache": OPENSPACE_ROOT / "cache", "temp": OPENSPACE_ROOT / "temp"}
    groups = []
    for name, root in roots.items():
        if not root.is_dir():
            continue
        files = [path for path in root.rglob("*") if path.is_file()]
        groups.append({"name": name, "files": len(files), "bytes": sum(path.stat().st_size for path in files)})
    datasets = []
    if OPENSPACE_HTTP.is_dir():
        for folder in sorted(path for path in OPENSPACE_HTTP.iterdir() if path.is_dir()):
            files = [path for path in folder.rglob("*") if path.is_file()]
            datasets.append({"id": folder.name, "name": folder.name.replace("_", " "),
                             "files": len(files), "bytes": sum(path.stat().st_size for path in files),
                             "url": "/data/openspace-0.22.1/sync/http/" + folder.name + "/"})
    assets = []
    if (OPENSPACE_ROOT / "assets").is_dir():
        for path in (OPENSPACE_ROOT / "assets").rglob("*.asset"):
            assets.append({"name": path.stem, "path": path.relative_to(OPENSPACE_ROOT).as_posix()})
    return {"version": "OpenSpace 0.22.1 data bundle", "groups": groups,
            "datasets": datasets, "assets": assets,
            "pointCatalogs": [{"id": key, "name": value.stem.replace("_", " "),
                               "path": value.relative_to(OPENSPACE_ROOT).as_posix(),
                               "available": value.is_file(), "bytes": value.stat().st_size if value.is_file() else 0}
                              for key, value in POINT_CATALOGS.items()],
            "satelliteFeeds": [{"id": key, "name": value[0], "available": (OPENSPACE_URL / value[1]).is_file()}
                               for key, value in SATELLITE_FEEDS.items()],
            "ephemeris": {"spiceAvailable": spice is not None and all(p.is_file() for p in SPICE_KERNELS),
                          "spiceRange": "1850-2150", "defaultModel": "DE430 with Keplerian fallback"}}


@lru_cache(maxsize=1)
def openspace_model_inventory() -> dict:
    models = []
    for root in (OPENSPACE_HTTP, OPENSPACE_ROOT / "cache"):
        if not root.is_dir():
            continue
        for path in root.rglob("*"):
            if path.is_file() and path.suffix.lower() in MODEL_EXTENSIONS:
                relative = path.relative_to(OPENSPACE_ROOT).as_posix()
                models.append({"id": relative, "name": path.stem.replace("_", " "),
                               "format": MODEL_EXTENSIONS[path.suffix.lower()],
                               "extension": path.suffix.lower(), "bytes": path.stat().st_size,
                               "path": relative, "url": "/data/openspace-0.22.1/" + relative})
    models.sort(key=lambda item: (item["name"].casefold(), item["path"].startswith("cache/"), item["path"]))
    return {"models": models, "count": len(models), "source": "Local OpenSpace 0.22.1 model files"}


class AtlasHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/health":
            return self.send_json({"status": "ok", "service": "open-cosmic-atlas",
                                   "openSpaceData": OPENSPACE_ROOT.is_dir(),
                                   "spice": spice is not None, "sgp4": Satrec is not None})
        if parsed.path == "/api/catalog":
            return self.send_json({"objects": BODIES, "source": "NASA and JPL object reference pages", "scope": "Selected Solar System objects"})
        if parsed.path == "/api/openspace/catalog":
            return self.send_json(openspace_inventory())
        if parsed.path == "/api/openspace/models":
            return self.send_json(openspace_model_inventory())
        if parsed.path == "/api/openspace/universe":
            query = parse_qs(parsed.query)
            catalog_id = query.get("catalog", ["stars"])[0]
            try:
                offset = max(0, int(query.get("offset", ["0"])[0]))
                limit = min(50000, max(1, int(query.get("limit", ["20000"])[0])))
                return self.send_json(universe_points(catalog_id, offset, limit, query.get("q", [""])[0]))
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
                return self.send_json(satellite_positions(epoch, feed, query.get("q", [""])[0]))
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
                return self.send_json(spice_positions_for(epoch) if model == "spice" else positions_for(epoch))
            except ValueError as exc:
                return self.send_json({"error": str(exc)}, 400)
        if parsed.path == "/api/orbits":
            query = parse_qs(parsed.query)
            epoch = query.get("epoch", [""])[0]
            try:
                parsed_epoch = datetime.fromisoformat(epoch.replace("Z", "+00:00"))
                if parsed_epoch.tzinfo is None:
                    parsed_epoch = parsed_epoch.replace(tzinfo=timezone.utc)
                samples = min(360, max(48, int(query.get("samples", ["180"])[0])))
                return self.send_json(orbit_paths_for(parsed_epoch.astimezone(timezone.utc).isoformat(), samples))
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
                result = trajectory_for(parsed_epoch.astimezone(timezone.utc).isoformat(), object_id, model, days, samples)
                if len(result["points"]) < 2:
                    raise ValueError("The selected object has no local trajectory for that date range.")
                return self.send_json(result)
            except (ValueError, OverflowError) as exc:
                return self.send_json({"error": str(exc)}, 400)
        return super().do_GET()

    def send_json(self, payload: dict, status: int = 200):
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    print(f"Open Cosmic Atlas running at http://{HOST}:{PORT}")
    ThreadingHTTPServer((HOST, PORT), AtlasHandler).serve_forever()
