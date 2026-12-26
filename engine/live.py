"""Space right now: live data from NOAA, NASA and JPL for the Studio.

Nothing is asked online until the panel asks for it. Every answer is kept unchanged in
``user/cache/live``, so the raw file can be opened and the last good data still shows without
internet. Each agency gets one request at a time, and no source is asked more often than its
own data changes (``ttl``).
"""
from __future__ import annotations

import base64
import gzip
import json
import re
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote, urlencode, urlparse

NOAA = "https://services.swpc.noaa.gov"
JPL = "https://ssd-api.jpl.nasa.gov"
HORIZONS = "https://ssd.jpl.nasa.gov/api/horizons.api?"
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
    "risk": (JPL + "/sentry.api", 24 * HOUR),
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
    # EUMETSAT's own map server, with the satellite that stands above the Indian Ocean
    "india-now": ("msg_iodc:ir108", "40,-15,110,45", (1610, 1380), 30, 24),
    "india-colour": ("msg_iodc:rgb_naturalenhncd", "40,-15,110,45", (1610, 1380), 30, 24),
    "india-dust": ("msg_iodc:rgb_dust", "20,-5,110,50", (1640, 1000), 30, 24),
    "europe": ("mtg_fd:rgb_geocolour", "-35,-40,60,70", (1400, 1620), 30, 24),
    "world-clouds": ("mumi:worldcloudmap_ir108", "-180,-75,180,75", (2400, 1000), 180, 168),
}
EUMETSAT = "https://view.eumetsat.int/geoserver/wms"
EUMETSAT_DELAY = 60                                 # minutes until a picture is there
# Rows of ready pictures at NOAA: folder, name of a file with the time in it, how to read that time, at most so many
FILM_FEEDS = {
    "corona-film": ("ccor1/", r"(\d{8}_\d{4})_ccor1_1024by960\.jpg", "%Y%m%d_%H%M", 96),
    "wide-corona-film": ("lasco-c3/", r"(\d{8}_\d{4})_c3_512\.jpg", "%Y%m%d_%H%M", 96),
    "wind-film": ("enlil/", r"enlil_com2_\d+_(\d{8}T\d{4})00\.jpg", "%Y%m%dT%H%M", 170),
    "aurora-film": ("ovation/north/", r"aurora_N_(\d{4}-\d\d-\d\d_\d{4})\.jpg", "%Y-%m-%d_%H%M", 96),
    "aurora-south-film": ("ovation/south/", r"aurora_S_(\d{4}-\d\d-\d\d_\d{4})\.jpg", "%Y-%m-%d_%H%M", 96),
}
SUN_VIEWS = {"0171": "Corona", "0193": "Hot corona", "0304": "Flames at the edge", "HMIIC": "Sunspots", "HMIB": "Magnetic map"}
PARTS = ("wind", "aurora", "sun", "asteroids", "risk", "fireballs", "earth")
# Answers that come with the Studio (tools/fetch_risk.py), for the first start without internet.
SHIPPED = Path(__file__).resolve().parents[1] / "data" / "risk"
RISK_SHOWN = 60

_cache_dir: Path | None = None
_host_locks: dict[str, threading.Lock] = {}
_locks_guard = threading.Lock()
_failed: dict[str, tuple[float, str]] = {}


def configure(cache_dir: Path) -> None:
    global _cache_dir
    _cache_dir = Path(cache_dir) / "live"


def _host_lock(url: str) -> threading.Lock:
    with _locks_guard:
        host = urlparse(url).netloc
        # JPL allows one request at a time over all of its services
        return _host_locks.setdefault("jpl.nasa.gov" if host.endswith("jpl.nasa.gov") else host, threading.Lock())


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
    if name.endswith(".txt"):
        return b"$$SOE" in data and b"$$EOE" in data
    if name.endswith(".png"):
        return data[:4] == b"\x89PNG"
    if name.endswith(".csv"):
        return data[:12].lstrip(b"\xef\xbb\xbf").startswith((b"OBJECT_NAME", b"latitude"))
    if name.endswith(".html"):
        return b"<a href=" in data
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
        ours = _shipped(name + ".json")
        if ours:
            ages.append(ours[1])
            return json.loads(ours[0])
        return None
    ages.append(path.stat().st_mtime)
    return json.loads(path.read_bytes())


def _shipped(name: str) -> tuple[bytes, float] | None:
    """An answer that came with the Studio, and when it was fetched."""
    path, dates = SHIPPED / (name + ".gz"), SHIPPED / "fetched.json"
    if not path.is_file() or not dates.is_file():
        return None
    return gzip.decompress(path.read_bytes()), datetime.fromisoformat(json.loads(dates.read_bytes())["fetched"]).timestamp()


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


# ── asteroids with a small chance of hitting Earth ───────────────────────
def _risk_row(r: dict) -> dict:
    """One line of JPL's Sentry list. No Torino number: the possible dates lie more than 100 years ahead."""
    size = _num(r.get("diameter"))
    first, _, last = (r.get("range") or "").partition("-")
    return {"des": r["des"], "name": re.sub(r"^\((.*)\)$", r"\1", r["fullname"].strip()), "chance": _num(r["ip"]), "dates": int(r["n_imp"]),
            "first": first, "last": last or first, "torino": None if r.get("ts_max") is None else int(r["ts_max"]),
            "palermo": _num(r["ps_cum"]), "sizeM": size * 1000 if size else None, "seen": (r.get("last_obs") or "")[:10].rstrip(".")}


def _risk(errors, ages) -> dict:
    raw = _json("risk", errors, ages)
    if not raw:
        return {}
    rows = [_risk_row(r) for r in raw["data"]]
    # Torino is the scale made for everybody, so it leads; Palermo, which experts use, sorts the many zeros
    rows.sort(key=lambda r: (-(r["torino"] or 0), -(r["palermo"] if r["palermo"] is not None else -99)))
    return {"total": len(rows), "raised": [r["des"] for r in rows if r["torino"]], "list": rows[:RISK_SHOWN]}


def _risk_key(des: str) -> str | None:
    """The name of an object as part of a file name, or None when it is not on the list."""
    raw = _json("risk", [], [])
    if not raw or des not in {r["des"] for r in raw["data"]}:
        return None
    return re.sub(r"[^A-Za-z0-9]+", "-", des)


def risk_dates(des: str) -> dict | None:
    """Every date on which this object could hit, the likeliest first."""
    key = _risk_key(des)
    if not key:
        return None
    path, error = _get(f"risk-{key}.json", f"{JPL}/sentry.api?des={quote(des)}", 24 * HOUR)
    data = path.read_bytes() if path else (_shipped(f"risk-{key}.json") or (b"{}", 0))[0]
    raw = json.loads(data)
    if raw.get("removed"):
        return {"des": des, "removed": raw["removed"][:10], "dates": [], "error": error}
    rows = [{"date": r["date"], "chance": _num(r["ip"])} for r in raw.get("data") or []]
    rows.sort(key=lambda r: -(r["chance"] or 0))
    s = raw.get("summary") or {}
    return {"des": des, "dates": rows, "observations": s.get("nobs"), "days": s.get("darc"), "kms": _num(s.get("v_imp")), "error": error}


def risk_span() -> tuple[int, int]:
    """The years that a path covers: the last one, this one and the next four."""
    year = datetime.now(timezone.utc).year
    return year - 1, year + 5


def risk_query(des: str, first: int, last: int) -> str:
    q = {"format": "text", "COMMAND": f"'{des};'" if des.isdigit() else f"'DES={des};'", "OBJ_DATA": "'YES'", "MAKE_EPHEM": "'YES'", "EPHEM_TYPE": "'VECTORS'",
         "CENTER": "'500@10'", "START_TIME": f"'{first}-01-01'", "STOP_TIME": f"'{last}-01-01'", "STEP_SIZE": "'4d'",
         "REF_PLANE": "'ECLIPTIC'", "REF_SYSTEM": "'ICRF'", "OUT_UNITS": "'KM-S'", "VEC_TABLE": "'1'", "CSV_FORMAT": "'YES'"}
    return HORIZONS + urlencode(q)


def risk_path(des: str) -> dict | None:
    """Where the object goes round the Sun: JPL Horizons, every fourth day, in AU on the ecliptic of J2000."""
    key = _risk_key(des)
    if not key:
        return None
    first, last = risk_span()
    path, error = _get(f"riskpath-{key}-{first}.txt", risk_query(des, first, last), 60 * 24 * HOUR)
    ours = None if path else _shipped(f"riskpath-{key}.txt")
    if not path and not ours:
        return {"error": error}
    text = (path.read_bytes() if path else ours[0]).decode("utf-8", "replace")
    rows = []
    for line in text.partition("$$SOE")[2].split("$$EOE", 1)[0].splitlines():
        f = line.split(",")
        if len(f) >= 5:
            rows.append([round((float(f[0]) - 2451545.0) * 86400.0)] + [round(float(v) / AU_KM, 7) for v in f[2:5]])
    return {"des": des, "points": rows, "error": None}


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
    data = {"wind": _wind, "aurora": _aurora, "sun": _sun, "asteroids": _asteroids, "risk": _risk, "fireballs": _fireballs, "earth": _earth}[name](errors, ages)
    stamp = datetime.fromtimestamp(min(ages), timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z") if ages else None
    return {"part": name, "fetched": stamp, "error": errors[0] if errors else None, "data": data if ages else None}


# ── pictures from satellites ──────────────────────────────────────────────
def feed(name: str) -> dict:
    """The moments one satellite has pictures of, the newest last. The source itself lists them."""
    if name in FILM_FEEDS:
        return _film_feed(name)
    layer, _area, _size, minutes, back = FEEDS[name]
    now = datetime.now(timezone.utc)
    if not minutes:
        # the newest day that the satellite has covered completely
        days = [(now - timedelta(days=n + 1)).strftime("%Y-%m-%d") for n in range(back)]
        return {"feed": name, "frames": [{"id": f"feed-{name}-{d}", "time": d} for d in reversed(days)], "error": None}
    if ":" in layer:                                # EUMETSAT, on a fixed timetable
        last = now - timedelta(minutes=EUMETSAT_DELAY if minutes < 60 else 120)
        last -= timedelta(minutes=(last.hour * 60 + last.minute) % minutes)
        times = [last - timedelta(minutes=minutes * n) for n in reversed(range(back * 60 // minutes))]
        return {"feed": name, "frames": [{"id": f"feed-{name}-{t:%Y%m%d%H%M}", "time": f"{t:%Y-%m-%dT%H:%M:00Z}"} for t in times], "error": None}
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


def _film_list(name: str) -> tuple[list[tuple[str, datetime]], str | None]:
    folder, pattern, form, most = FILM_FEEDS[name]
    path, error = _get(f"list-{name}.html", f"{NOAA}/images/animations/{folder}", 10 * MINUTE)
    found = {m[0]: datetime.strptime(m[1], form) for m in re.finditer(r'(?<=href=")' + pattern, path.read_text("utf-8", "replace"))} if path else {}
    rows = sorted(found.items(), key=lambda r: r[1])
    step = -(-len(rows) // most) if rows else 1
    return rows[::-1][::step][::-1], error


def _film_feed(name: str) -> dict:
    rows, error = _film_list(name)
    return {"feed": name, "frames": [{"id": f"film-{name}-{t:%Y%m%d%H%M}", "time": f"{t:%Y-%m-%dT%H:%M:00Z}"} for _, t in rows], "error": error}


def _film_picture(pid: str) -> tuple[Path | None, str | None] | None:
    m = re.fullmatch(r"film-([a-z-]+)-(\d{12})", pid)
    if not m or m[1] not in FILM_FEEDS:
        return None
    file = next((f for f, t in _film_list(m[1])[0] if f"{t:%Y%m%d%H%M}" == m[2]), None)
    if not file:
        return None, "This picture is no longer there."
    _tidy()
    return _get(pid + ".jpg", f"{NOAA}/images/animations/{FILM_FEEDS[m[1]][0]}{file}", 365 * 24 * HOUR)


def _feed_picture(pid: str) -> tuple[Path | None, str | None] | None:
    m = re.fullmatch(r"feed-([a-z-]+?)-(\d{12}|\d{4}-\d\d-\d\d)", pid)
    if not m or m[1] not in FEEDS:
        return None
    layer, area, (width, height), minutes, _ = FEEDS[m[1]]
    if bool(minutes) != (len(m[2]) == 12):
        return None
    when = f"{datetime.strptime(m[2], '%Y%m%d%H%M'):%Y-%m-%dT%H:%M:00Z}" if minutes else m[2]
    _tidy()
    return _get(pid + ".jpg", f"{EUMETSAT if ':' in layer else GIBS}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS={layer}&STYLES=&SRS=EPSG:4326"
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
        return _get(pid + ".jpg", f"{EUMETSAT if ':' in layer else GIBS}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS={GLOBE_LAYER}&STYLES=&SRS=EPSG:4326"
                                  f"&BBOX=-180,-90,180,90&WIDTH=4096&HEIGHT=2048&FORMAT=image/jpeg&TIME={pid[6:]}", 365 * 24 * HOUR)
    if pid == "sun-crown":
        return _get(pid + ".jpg", NOAA + "/images/animations/ccor1/latest.jpg", 15 * MINUTE)
    return _film_picture(pid) or _feed_picture(pid) or (None, "Unknown picture.")


def raw_file(name: str) -> Path | None:
    path = _cache_dir / (name + ".json")
    return path if name in JSON_SOURCES and path.is_file() else None


def _tidy() -> None:
    limit = time.time() - KEEP_PICTURES_DAYS * 24 * HOUR
    for path in [*_cache_dir.glob("earth-*.jpg"), *_cache_dir.glob("globe-*.jpg"), *_cache_dir.glob("feed-*.jpg"), *_cache_dir.glob("film-*.jpg")]:
        try:
            if path.stat().st_mtime < limit:
                path.unlink()
        except OSError:
            pass
