"""Space right now: live data from NOAA, NASA and JPL for the Studio.

Nothing is asked online until the panel asks for it. Every answer is kept unchanged in
``user/cache/live``, so the raw file can be opened and the last good data still shows without
internet. Each agency gets one request at a time, and no source is asked more often than its
own data changes (``ttl``).
"""
from __future__ import annotations

import base64
import json
import re
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse

NOAA = "https://services.swpc.noaa.gov"
JPL = "https://ssd-api.jpl.nasa.gov"
SDO = "https://sdo.gsfc.nasa.gov/assets/img/latest/latest_1024_%s.jpg"
EPIC = "https://epic.gsfc.nasa.gov"
GIBS = "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi"
GLOBE_LAYER = "VIIRS_NOAA20_CorrectedReflectance_TrueColor"

MINUTE, HOUR = 60, 3600
AU_KM = 149597870.7
MOON_KM = 384400.0
TDB_MINUS_UTC = 69.2        # seconds
RETRY_AFTER = 60            # after a failed request, wait this long before the next one
KEEP_PICTURES_DAYS = 14

# name: (address, seconds an answer stays fresh)
JSON_SOURCES = {
    "wind": (NOAA + "/json/rtsw/rtsw_wind_1m.json", 5 * MINUTE),
    "mag": (NOAA + "/json/rtsw/rtsw_mag_1m.json", 5 * MINUTE),
    "aurora": (NOAA + "/json/ovation_aurora_latest.json", 5 * MINUTE),
    "kp": (NOAA + "/products/noaa-planetary-k-index-forecast.json", 30 * MINUTE),
    "scales": (NOAA + "/products/noaa-scales.json", 10 * MINUTE),
    "flares": (NOAA + "/json/goes/primary/xray-flares-latest.json", 5 * MINUTE),
    "regions": (NOAA + "/json/solar_regions.json", 3 * HOUR),
    "asteroids": (JPL + "/cad.api?date-min=now&date-max=%2B60&dist-max=0.05&fullname=true&diameter=true&sort=date", 12 * HOUR),
    "fireballs": (JPL + "/fireball.api?limit=100&req-loc=true", 12 * HOUR),
    "earth": (EPIC + "/api/natural", 3 * HOUR),
}
WMTS = "https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/1.0.0"
# What a satellite sees, picture by picture: GIBS layer, area (west, south, east, north), size, minutes between
# pictures (0: one a day), hours or days back.
FEEDS = {
    "east": ("GOES-East_ABI_GeoColor", "-150,-70,0,70", (1500, 1400), 30, 24),
    "west": ("GOES-West_ABI_GeoColor", "-180,-70,-65,70", (1150, 1400), 30, 24),
    "himawari": ("Himawari_AHI_Band13_Clean_Infrared", "70,-70,180,70", (1100, 1400), 30, 24),
    "india": ("VIIRS_NOAA20_CorrectedReflectance_TrueColor", "62,4,100,40", (1900, 1800), 0, 14),
    "india-night": ("VIIRS_NOAA20_DayNightBand", "62,4,100,40", (1900, 1800), 0, 14),
    "globe": ("VIIRS_NOAA20_CorrectedReflectance_TrueColor", "-180,-90,180,90", (2400, 1200), 0, 14),
}
SUN_VIEWS = {"0171": "Corona", "0193": "Hot corona", "0304": "Flames at the edge", "HMIIC": "Sunspots", "HMIB": "Magnetic map"}
PARTS = ("wind", "aurora", "sun", "asteroids", "fireballs", "earth")

_cache_dir: Path | None = None
_host_locks: dict[str, threading.Lock] = {}
_locks_guard = threading.Lock()
_failed: dict[str, tuple[float, str]] = {}


def configure(cache_dir: Path) -> None:
    global _cache_dir
    _cache_dir = Path(cache_dir) / "live"


def _host_lock(url: str) -> threading.Lock:
    with _locks_guard:
        return _host_locks.setdefault(urlparse(url).netloc, threading.Lock())


def _reason(exc: Exception) -> str:
    if isinstance(exc, urllib.error.HTTPError):
        return f"The source answered with error {exc.code}."
    if isinstance(exc, (urllib.error.URLError, TimeoutError, OSError)):
        return "The source could not be reached. Check the internet connection."
    return str(exc)


def _looks_right(name: str, data: bytes) -> bool:
    if name.startswith("feed-") and name.endswith(".jpg") and len(data) < 30_000:
        return False                                # an empty picture: listed already, not there yet
    if name.endswith(".json"):
        try:
            json.loads(data)
            return True
        except ValueError:
            return False
    return data[:5] == b"<Doma" or b"<Domains" in data[:200] if name.endswith(".xml") else data[:2] == b"\xff\xd8"


def _get(name: str, url: str, ttl: float) -> tuple[Path | None, str | None]:
    """The cached file, renewed when it is older than ttl, and why it could not be renewed."""
    path = _cache_dir / name

    def fresh() -> bool:
        return path.is_file() and time.time() - path.stat().st_mtime < ttl

    if fresh():
        return path, None
    with _host_lock(url):
        if fresh():                                     # another request brought it meanwhile
            return path, None
        when, error = _failed.get(name, (0.0, ""))
        if time.time() - when > RETRY_AFTER:
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "Antariksha-Studio"})
                with urllib.request.urlopen(req, timeout=30) as reply:
                    data = reply.read()
                if not _looks_right(name, data):
                    raise ValueError("The source sent something unexpected.")
                path.parent.mkdir(parents=True, exist_ok=True)
                part = path.with_name(path.name + ".part")
                part.write_bytes(data)
                part.replace(path)
                _failed.pop(name, None)
                return path, None
            except Exception as exc:  # noqa: BLE001 - any failure falls back to the last good file
                error = _reason(exc)
                _failed[name] = (time.time(), error)
    return (path if path.is_file() else None), error


def _json(name: str, errors: list[str], ages: list[float]):
    url, ttl = JSON_SOURCES[name]
    path, error = _get(name + ".json", url, ttl)
    if error and error not in errors:
        errors.append(error)
    if not path:
        return None
    ages.append(path.stat().st_mtime)
    return json.loads(path.read_bytes())


def _iso(t: str) -> str:
    """NOAA and NASA leave out the time zone, which is always UTC."""
    t = t.strip().replace(" ", "T")
    return t if t.endswith("Z") else t + "Z"


def _num(v):
    try:
        return None if v is None else float(v)
    except (TypeError, ValueError):
        return None


# ── parts of the panel ────────────────────────────────────────────────────
def _wind(errors, ages) -> dict:
    out: dict = {}
    for name, fields in (("wind", {"speed": "proton_speed", "density": "proton_density"}),
                         ("mag", {"bz": "bz_gsm", "bt": "bt"})):
        rows = sorted((r for r in _json(name, errors, ages) or [] if r.get("active")), key=lambda r: r["time_tag"])
        for key, field in fields.items():
            out[key] = [[_iso(r["time_tag"]), v] for r in rows if (v := _num(r.get(field))) is not None]
        if rows:
            out["craft"] = rows[-1].get("source")
    kp = _json("kp", errors, ages) or []
    out["kp"] = [{"t": _iso(r["time_tag"]), "kp": _num(r["kp"]), "seen": r.get("observed") != "predicted"}
                 for r in kp if _num(r.get("kp")) is not None]
    now = (_json("scales", errors, ages) or {}).get("0") or {}
    out["scales"] = {k: {"level": int(_num((now.get(k) or {}).get("Scale")) or 0), "text": (now.get(k) or {}).get("Text")}
                     for k in "RSG" if k in now}
    return out


def _aurora(errors, ages) -> dict:
    raw = _json("aurora", errors, ages)
    if not raw:
        return {}
    grid = bytearray(360 * 181)             # rows from 90 N to 90 S, columns from 0 to 359 E, percent
    for lon, lat, chance in raw["coordinates"]:
        grid[(90 - int(lat)) * 360 + int(lon) % 360] = max(0, min(100, int(chance)))
    return {"observed": raw.get("Observation Time"), "forecast": raw.get("Forecast Time"),
            "north": max(grid[:360 * 90]), "south": max(grid[360 * 91:]),
            "grid": base64.b64encode(bytes(grid)).decode("ascii")}


def _sun(errors, ages) -> dict:
    flare = (_json("flares", errors, ages) or [None])[-1]
    regions = _json("regions", errors, ages) or []
    day = max((r["observed_date"] for r in regions), default=None)
    out: dict = {"views": [{"id": k, "name": v} for k, v in SUN_VIEWS.items()], "regionsDate": day,
                 "regions": [{"region": r["region"], "location": r.get("location"), "area": r.get("area"), "spots": r.get("number_spots")}
                             for r in regions if r["observed_date"] == day]}
    if flare:
        out["now"] = {"time": flare.get("time_tag"), "class": flare.get("current_class")}
        out["flare"] = {"time": flare.get("max_time"), "class": flare.get("max_class")}
    return out


def _table(raw) -> list[dict]:
    return [dict(zip(raw["fields"], row)) for row in (raw or {}).get("data") or []]


def _asteroids(errors, ages) -> dict:
    out = []
    for r in _table(_json("asteroids", errors, ages)):
        utc = datetime(2000, 1, 1, 12, tzinfo=timezone.utc) + timedelta(days=float(r["jd"]) - 2451545.0, seconds=-TDB_MINUS_UTC)
        h, size = _num(r.get("h")), _num(r.get("diameter"))
        # no measured size: the brightness allows this range, for a bright (25%) or a dark (5%) surface
        guess = [1329e3 / albedo ** 0.5 * 10 ** (-h / 5) for albedo in (0.25, 0.05)] if h is not None else None
        out.append({"name": (r.get("fullname") or r["des"]).strip(), "time": utc.isoformat(timespec="seconds").replace("+00:00", "Z"),
                    "km": float(r["dist"]) * AU_KM, "moons": float(r["dist"]) * AU_KM / MOON_KM, "kms": _num(r["v_rel"]),
                    "sizeM": size * 1000 if size else None, "guessM": None if size else guess})
    return {"list": out}


def _fireballs(errors, ages) -> dict:
    out = []
    for r in _table(_json("fireballs", errors, ages)):
        if r.get("lat") is None or r.get("lon") is None:
            continue
        out.append({"time": _iso(r["date"]), "lat": float(r["lat"]) * (-1 if r["lat-dir"] == "S" else 1),
                    "lon": float(r["lon"]) * (-1 if r["lon-dir"] == "W" else 1),
                    "kt": _num(r.get("impact-e")), "alt": _num(r.get("alt")), "kms": _num(r.get("vel"))})
    return {"list": out}


def _globe_day() -> str:
    """Yesterday (UTC): the newest day that the satellite has covered completely."""
    return (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%Y-%m-%d")


def _earth(errors, ages) -> dict:
    return {"pictures": [{"id": r["identifier"], "time": _iso(r["date"]), "lat": r["centroid_coordinates"]["lat"], "lon": r["centroid_coordinates"]["lon"]}
                         for r in _json("earth", errors, ages) or []],
            "globeDay": _globe_day()}


def part(name: str) -> dict:
    errors: list[str] = []
    ages: list[float] = []
    data = {"wind": _wind, "aurora": _aurora, "sun": _sun, "asteroids": _asteroids, "fireballs": _fireballs, "earth": _earth}[name](errors, ages)
    stamp = datetime.fromtimestamp(min(ages), timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z") if ages else None
    return {"part": name, "fetched": stamp, "error": errors[0] if errors else None, "data": data if ages else None}


# ── pictures from satellites ──────────────────────────────────────────────
def feed(name: str) -> dict:
    """The moments one satellite has pictures of, the newest last. The source itself lists them."""
    layer, _area, _size, minutes, back = FEEDS[name]
    now = datetime.now(timezone.utc)
    if not minutes:
        # the newest day that the satellite has covered completely
        days = [(now - timedelta(days=n + 1)).strftime("%Y-%m-%d") for n in range(back)]
        return {"feed": name, "frames": [{"id": f"feed-{name}-{d}", "time": d} for d in reversed(days)], "error": None}
    span = f"{now - timedelta(hours=back):%Y-%m-%dT%H:00:00Z}--{now:%Y-%m-%dT%H:59:00Z}"
    path, error = _get(f"feed-{name}.xml", f"{WMTS}/{layer}/default/2km/all/{span}.xml", 10 * MINUTE)
    times: list[datetime] = []
    found = re.search(r"<Domain>([^<]*)</Domain>", path.read_text("utf-8")) if path else None
    for part_ in (found[1].split(",") if found and found[1] else []):
        ends = part_.split("/")
        t, stop = (datetime.strptime(x, "%Y-%m-%dT%H:%M:%SZ") for x in (ends[0], ends[1] if len(ends) > 1 else ends[0]))
        while t <= stop:
            times.append(t)
            t += timedelta(minutes=10)
    wanted = [t for t in times if t.minute % minutes == 0]
    if times and times[-1] not in wanted:
        wanted.append(times[-1])                    # the very newest one always counts
    return {"feed": name, "frames": [{"id": f"feed-{name}-{t:%Y%m%d%H%M}", "time": f"{t:%Y-%m-%dT%H:%M:00Z}"} for t in wanted], "error": error}


def _feed_picture(pid: str) -> tuple[Path | None, str | None] | None:
    m = re.fullmatch(r"feed-([a-z-]+?)-(\d{12}|\d{4}-\d\d-\d\d)", pid)
    if not m or m[1] not in FEEDS:
        return None
    layer, area, (width, height), minutes, _ = FEEDS[m[1]]
    if bool(minutes) != (len(m[2]) == 12):
        return None
    when = f"{datetime.strptime(m[2], '%Y%m%d%H%M'):%Y-%m-%dT%H:%M:00Z}" if minutes else m[2]
    _tidy()
    return _get(pid + ".jpg", f"{GIBS}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS={layer}&STYLES=&SRS=EPSG:4326"
                              f"&BBOX={area}&WIDTH={width}&HEIGHT={height}&FORMAT=image/jpeg&TIME={when}", 365 * 24 * HOUR)


# ── files ─────────────────────────────────────────────────────────────────
def picture(pid: str) -> tuple[Path | None, str | None]:
    """sun-<view>, earth-<EPIC identifier> or globe-<date>; anything else is refused."""
    if (m := re.fullmatch(r"sun-(\w+)", pid)) and m[1] in SUN_VIEWS:
        return _get(pid + ".jpg", SDO % m[1], 15 * MINUTE)
    if m := re.fullmatch(r"earth-((\d{4})(\d\d)(\d\d)\d{6})", pid):
        _tidy()
        return _get(pid + ".jpg", f"{EPIC}/archive/natural/{m[2]}/{m[3]}/{m[4]}/jpg/epic_1b_{m[1]}.jpg", 365 * 24 * HOUR)
    if pid == "globe-" + _globe_day():
        _tidy()
        return _get(pid + ".jpg", f"{GIBS}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS={GLOBE_LAYER}&STYLES=&SRS=EPSG:4326"
                                  f"&BBOX=-180,-90,180,90&WIDTH=4096&HEIGHT=2048&FORMAT=image/jpeg&TIME={pid[6:]}", 365 * 24 * HOUR)
    if pid == "sun-crown":
        return _get(pid + ".jpg", NOAA + "/images/animations/ccor1/latest.jpg", 15 * MINUTE)
    return _feed_picture(pid) or (None, "Unknown picture.")


def raw_file(name: str) -> Path | None:
    path = _cache_dir / (name + ".json")
    return path if name in JSON_SOURCES and path.is_file() else None


def _tidy() -> None:
    limit = time.time() - KEEP_PICTURES_DAYS * 24 * HOUR
    for path in [*_cache_dir.glob("earth-*.jpg"), *_cache_dir.glob("globe-*.jpg"), *_cache_dir.glob("feed-*.jpg")]:
        try:
            if path.stat().st_mtime < limit:
                path.unlink()
        except OSError:
            pass
