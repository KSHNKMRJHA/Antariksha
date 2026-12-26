"""What satellites measure, hear and film: the lists behind the maps, fires, lightning, sounds and films.

Works like engine/live.py and shares its cache: nothing is asked online before a window asks for it, the
answers are kept unchanged, and no source is asked more often than its data changes.
"""
from __future__ import annotations

import base64
import csv
import gzip
import io
import json
import re
import threading
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote

import numpy as np

import live

DAY, HOUR, MINUTE = 86400, 3600, 60
LEGENDS = "https://gibs.earthdata.nasa.gov/legends/"
EUMETSAT = "https://view.eumetsat.int/geoserver/wms"
CELESTRAK = "https://celestrak.org/NORAD/elements/gp.php?GROUP=%s&FORMAT=csv"
FIRMS = "https://firms.modaps.eosdis.nasa.gov/data/active_fire/"
SATNOGS = "https://network.satnogs.org/api/observations/?format=json&status=good&norad_cat_id=%d"
SDO_FILMS = "https://sdo.gsfc.nasa.gov/assets/img/latest/mpeg/latest_1024_%s.mp4"
IOWA = "https://space.physics.uiowa.edu/plasma-wave/space-audio/sounds/"
UA = {"User-Agent": "Antariksha-Studio"}
KEEP_MAPS_DAYS = 14

# ── maps of the whole Earth ───────────────────────────────────────────────
# id: layer, detail of its list of days, colour key, days back, whether today is still being measured,
# name, what it shows, whose data
MAPS = {
    "rain": ("IMERG_Precipitation_Rate_30min", "2km", "GPM_Precipitation_Rate_H.png", 2, False, "Rain and snow",
             "How much falls in an hour. A new map every 30 minutes, about 5 hours after it was measured.", "NASA and JAXA, GPM IMERG"),
    "clouds": ("mumi:worldcloudmap_ir108", "", "", 3, False, "Clouds of the whole world",
               "Heat pictures of five weather satellites put together, every 3 hours. The colder and higher a cloud, the brighter it is.", "EUMETSAT, with NOAA and JMA"),
    "sea": ("GHRSST_L4_MUR_Sea_Surface_Temperature", "1km", "GHRSST_Sea_Surface_Temperature_H.png", 30, False, "Temperature of the sea",
            "The top layer of the water, every day.", "NASA JPL, GHRSST MUR"),
    "sea-change": ("GHRSST_L4_MUR_Sea_Surface_Temperature_Anomalies", "1km", "GHRSST_Sea_Surface_Temperature_Anomalies_H.png", 30, False,
                   "Sea warmer or colder than usual", "Compared with the same day in other years. El Niño and La Niña show here, west of South America.", "NASA JPL, GHRSST MUR"),
    "land": ("VIIRS_NOAA20_L3_Land_Surface_Temp_Daily_Day", "1km", "MODIS_Land_Surface_Temp_H.png", 30, False, "Temperature of the ground",
             "How hot the ground itself is in the early afternoon. Clouds leave gaps.", "NASA and NOAA, NOAA-20 VIIRS"),
    "green": ("MODIS_Terra_NDVI_8Day", "250m", "MODIS_NDVI_H.png", 60, False, "How green the land is",
              "Plants, put together from 8 days.", "NASA, Terra MODIS"),
    "soil": ("SMAP_L4_Analyzed_Surface_Soil_Moisture", "2km", "SMAP_Analyzed_Soil_Moisture_H.png", 30, False, "Water in the soil",
             "How wet the top 5 cm of the ground are. Measured by radio waves, so clouds don't matter.", "NASA, SMAP"),
    "ice": ("GHRSST_L4_MUR_Sea_Ice_Concentration", "1km", "GHRSST_Sea_Ice_Concentration_H.png", 30, False, "Ice on the sea",
            "How much of the sea is covered by ice, every day.", "NASA JPL, GHRSST MUR"),
    "snow": ("VIIRS_NOAA20_NDSI_Snow_Cover", "500m", "MODIS_NDSI_Snow_Cover_H.png", 30, True, "Snow on the land",
             "Seen by day, where no cloud is in the way.", "NASA and NOAA, NOAA-20 VIIRS"),
    "algae": ("VIIRS_NOAA20_Chlorophyll_a", "1km", "VIIRS_Chlorophyll_H.png", 30, True, "Life in the sea",
              "Tiny green algae, the food of nearly everything in the sea.", "NASA and NOAA, NOAA-20 VIIRS"),
    "dust": ("MODIS_Combined_Value_Added_AOD", "2km", "MODIS_Combined_Value_Added_AOD_H.png", 30, True, "Dust, smoke and haze",
             "How much light the dust in the air takes away.", "NASA, Terra and Aqua MODIS"),
    "monoxide": ("AIRS_L2_Carbon_Monoxide_500hPa_Volume_Mixing_Ratio_Day", "2km", "AIRS_Carbon_Monoxide_Volume_Mixing_Ratio_H.png", 30, True,
                 "Carbon monoxide", "The gas of fires and exhausts, about 5 km up.", "NASA, Aqua AIRS"),
}
MAP_SIZES = {"view": (4096, 2048), "large": (8192, 4096)}

# ── films, sounds ─────────────────────────────────────────────────────────
FILMS = [
    ("0171", "The Sun's corona", "Gas of 600,000 degrees on its loops"), ("0193", "The hot corona", "1.2 million degrees. The dark parts are holes from which the solar wind flows"),
    ("0304", "Flames at the edge", "50,000 degrees. Look for arches of gas at the edge"), ("0131", "Flares", "10 million degrees, only seen in the brightest moments"),
    ("0211", "Active regions", "2 million degrees, above the sunspots"), ("1600", "Close to the surface", "Where the corona begins"),
    ("HMIIC", "Sunspots", "What a normal eye would see with a dark filter"), ("HMIB", "Magnetic map", "White points towards us, black away from us"),
]
SOUNDS = [
    ("EarthChorus/earchor", "Dawn chorus of the Earth", "Electrons in the radiation belts sing like birds in the morning."),
    ("EarthWhistlers/ewhist", "Whistlers", "Lightning on Earth sends radio waves far out into space. High tones arrive first."),
    ("EarthMultiHop/ear-mhop", "Whistlers that come back", "The same flash of lightning, running between north and south again and again."),
    ("ProtonWhistlers/epwhist", "Proton whistlers", "A rising tone, made when lightning meets hydrogen high above us."),
    ("EarthAKR/earthakr", "Radio waves of the northern lights", "Auroras are strong radio stations. From far away the Earth sounds like this."),
    ("ClusterWhistler/cluster34", "A whistler in stereo", "Heard by two Cluster satellites at once, one in each ear."),
    ("ClusterAKR/akrstereo34", "Northern lights in stereo", "Two Cluster satellites, one in each ear."),
    ("JupiterWhistlers/jwhist", "Lightning on Jupiter", "Voyager 1 heard these in 1979. They were the first proof of lightning on another world."),
    ("JupiterChorus/jov-chor", "Chorus of Jupiter", "The radiation belts of Jupiter, heard by Voyager 1."),
    ("JupiterFce/jcyclo", "Electrons round Jupiter", "Electrons that turn round the lines of its magnetic field."),
    ("JupiterBowShock/jovbow", "Into Jupiter's shield", "Voyager flies through the place where the solar wind hits Jupiter's magnetic field."),
    ("JupiterIonAcoustic/jovupiac", "In front of Jupiter", "Waves in the solar wind, a little before the shield."),
]
RADIO = [
    (25544, "International Space Station", "Voices of the crew and data"), (57166, "Meteor-M2 3", "Russian weather satellite, sends its pictures as it takes them"),
    (59051, "Meteor-M2 4", "Russian weather satellite, sends its pictures as it takes them"), (27607, "SaudiSat 1C (SO-50)", "Radio amateurs talk through it"),
    (43017, "Fox-1B (AO-91)", "A small satellite of radio amateurs"), (48274, "Tiangong", "The Chinese space station"),
]

# ── groups of CelesTrak ───────────────────────────────────────────────────
GROUPS = [
    ("Interesting", [
        ("last-30-days", "New in the last 30 days", "Everything launched in the last month"), ("stations", "Space stations", "ISS, Tiangong and the ships that visit them"),
        ("visual", "The brightest ones", "About 150 that you can see without a telescope")]),
    ("Earth and weather", [
        ("weather", "Weather", "Clouds, wind and temperature"), ("resource", "Earth pictures", "Fields, forests, cities and coasts"), ("sar", "Radar pictures", "They see by night and through clouds"),
        ("dmc", "Disaster watch", "Pictures after floods and earthquakes"), ("sarsat", "Search and rescue", "They hear emergency beacons"), ("argos", "Tracking animals and buoys", "They collect signals from buoys, ships and animals"),
        ("planet", "Planet", "Photograph the whole land every day"), ("spire", "Spire", "Weather and ships, from small satellites")]),
    ("Internet, phone and TV", [
        ("starlink", "Starlink", "Internet from SpaceX"), ("oneweb", "OneWeb", "Internet"), ("qianfan", "Qianfan", "Internet from Shanghai"), ("hulianwang", "Hulianwang", "Internet, China's state network"),
        ("kuiper", "Kuiper", "Internet from Amazon"), ("iridium-NEXT", "Iridium", "Satellite phones, everywhere on Earth"), ("globalstar", "Globalstar", "Phones and trackers"), ("orbcomm", "Orbcomm", "Messages between machines"),
        ("geo", "Above one place", "All that turn with the Earth, 35,786 km up"), ("intelsat", "Intelsat", "TV and data"), ("ses", "SES", "TV and data"), ("eutelsat", "Eutelsat", "TV and data"), ("telesat", "Telesat", "TV and data, Canada"),
        ("x-comm", "Trial networks", "Tests of new kinds of radio"), ("other-comm", "Other radio", "Smaller radio satellites"), ("tdrss", "NASA's relays", "They pass on the calls of the ISS and Hubble"),
        ("amateur", "Radio amateurs", "Anyone with a licence may use them"), ("satnogs", "Heard by SatNOGS", "Volunteers listen to these")]),
    ("Finding the way", [
        ("gnss", "All of them", "Every navigation satellite"), ("gps-ops", "GPS", "United States"), ("glo-ops", "GLONASS", "Russia"), ("galileo", "Galileo", "Europe"), ("beidou", "BeiDou", "China"), ("sbas", "Helpers", "They make GPS more exact, India's GAGAN too")]),
    ("Science and others", [
        ("science", "Science", "Hubble and other observatories"), ("geodetic", "Measuring the Earth", "Balls with mirrors, for laser light"), ("engineering", "Tests of technology", "New parts are tried out"), ("education", "Universities", "Built by students"),
        ("military", "Military", "Those whose orbits are public"), ("radar", "To test radars", "Known shapes that radars look at"), ("cubesat", "CubeSats", "Not much larger than a milk carton")]),
    ("Pieces and unknowns", [
        ("fengyun-1c-debris", "Pieces of Fengyun-1C", "China shot this old satellite in 2007"), ("cosmos-2251-debris", "Pieces of Cosmos 2251", "It hit Iridium 33 in 2009"), ("iridium-33-debris", "Pieces of Iridium 33", "It was hit by Cosmos 2251 in 2009"),
        ("analyst", "Not yet named", "Seen by radar, but nobody knows for sure what they are")]),
    ("Everything", [("active", "All that work", "Every satellite that is switched on")]),
]
GROUP_IDS = {g[0] for _, groups in GROUPS for g in groups}
GROUP_AGE = 20 * HOUR                       # CelesTrak asks not to fetch a list more often than every 2 hours

_data: Path | None = None


def configure(data_dir: Path) -> None:
    global _data
    _data = Path(data_dir)


def catalogue() -> dict:
    return {
        "maps": [{"id": k, "name": m[5], "about": m[6], "credit": m[7], "legend": bool(m[2])} for k, m in MAPS.items()],
        "films": [{"id": i, "name": n, "about": a, "url": SDO_FILMS % i} for i, n, a in FILMS],
        "sounds": [{"id": i.split("/")[0], "name": n, "about": a, "url": IOWA + i + ".mp3"} for i, n, a in SOUNDS],
        "radio": [{"id": i, "name": n, "about": a} for i, n, a in RADIO],
    }


# ── maps ──────────────────────────────────────────────────────────────────
def _parse(text: str) -> datetime:
    return datetime.strptime(text[:19].rstrip("Z"), "%Y-%m-%dT%H:%M:%S" if "T" in text else "%Y-%m-%d")


_STEP = {"P1D": timedelta(days=1), "PT30M": timedelta(minutes=30)}


def _spans(domain: str, first: datetime) -> list[datetime]:
    """'2026-12-24/2026-12-26T11:30:00Z/PT30M,...' as single moments, none before first."""
    out = []
    for span in filter(None, domain.split(",")):
        ends = span.split("/")
        t, stop, step = _parse(ends[0]), _parse(ends[1] if len(ends) > 1 else ends[0]), _STEP.get(ends[2] if len(ends) > 2 else "P1D", timedelta(days=1))
        while t <= stop:
            if t >= first:
                out.append(t)
            t += step
    return out


def map_times(mid: str) -> dict | None:
    """The moments a map exists for, the newest last. The source itself lists them."""
    if mid not in MAPS:
        return None
    layer, detail, _, back, partial = MAPS[mid][:5]
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    if not detail:                                        # EUMETSAT: every 3 hours, ready about 2 hours later
        newest = (now - timedelta(hours=2)).replace(minute=0, second=0, microsecond=0)
        newest -= timedelta(hours=newest.hour % 3)
        return {"map": mid, "times": [f"{newest - timedelta(hours=3 * n):%Y-%m-%dT%H:%M:%SZ}" for n in reversed(range(back * 8))], "error": None}
    fine = mid == "rain"
    first = (now - timedelta(days=back)).replace(hour=0, minute=0, second=0, microsecond=0)
    span = f"{first:%Y-%m-%d}T00:00:00Z--{now:%Y-%m-%d}T23:59:00Z" if fine else f"{first:%Y-%m-%d}--{now:%Y-%m-%d}"
    path, error = live._get(f"times-{mid}.xml", f"{live.WMTS}/{layer}/default/{detail}/all/{span}.xml", 20 * MINUTE if fine else 3 * HOUR)
    found = re.search(r"<Domain>([^<]*)</Domain>", path.read_text("utf-8")) if path else None
    times = _spans(found[1], first) if found else []
    if partial:                                            # today's map still has holes where the satellite has yet to fly
        times = [t for t in times if t.date() < now.date()] or times
    return {"map": mid, "times": [f"{t:%Y-%m-%dT%H:%M:%SZ}" if fine else f"{t:%Y-%m-%d}" for t in times], "error": error}


def map_url(mid: str, when: str, size: str = "view") -> str | None:
    if mid not in MAPS or size not in MAP_SIZES or not re.fullmatch(r"\d{4}-\d\d-\d\d(T\d\d:\d\d:\d\dZ)?", when):
        return None
    layer, detail = MAPS[mid][:2]
    w, h = MAP_SIZES[size]
    if not detail:
        w, h = 3000, 1500                                  # the source has no more detail than this
    base = live.GIBS if detail else EUMETSAT
    return (f"{base}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS={layer}&STYLES=&SRS=EPSG:4326&BBOX=-180,-90,180,90"
            f"&WIDTH={w}&HEIGHT={h}&FORMAT=image/png&TRANSPARENT=TRUE&TIME={when}")


def map_picture(mid: str, when: str) -> tuple[Path | None, str | None]:
    url = map_url(mid, when)
    if not url:
        return None, "Unknown map."
    _tidy()
    return live._get(f"map-{mid}-{re.sub(r'[^0-9]', '', when)}.png", url, 365 * DAY)


def legend(mid: str) -> tuple[Path | None, str | None]:
    if mid not in MAPS or not MAPS[mid][2]:
        return None, "This map has no colour key."
    return live._get(f"legend-{mid}.png", LEGENDS + MAPS[mid][2], 60 * DAY)


def _tidy() -> None:
    now = time.time()
    for pattern, age in (("map-*.png", KEEP_MAPS_DAYS * DAY), ("glm-*.nc", HOUR)):
        for path in live._cache_dir.glob(pattern):
            try:
                if now - path.stat().st_mtime > age:
                    path.unlink()
            except OSError:
                pass


# ── fires and lightning ───────────────────────────────────────────────────
FIRE_FILES = {"noaa20": "noaa-20-viirs-c2/csv/J1_VIIRS_C2_Global_24h.csv", "noaa21": "noaa-21-viirs-c2/csv/J2_VIIRS_C2_Global_24h.csv"}


@lru_cache(maxsize=2)
def _fire_rows(path: Path, _stamp: int) -> np.ndarray:
    rows = []
    with path.open("r", encoding="utf-8", newline="") as source:
        for r in csv.DictReader(source):
            if r["confidence"] == "low":
                continue
            t = datetime.strptime(r["acq_date"] + r["acq_time"].zfill(4), "%Y-%m-%d%H%M").replace(tzinfo=timezone.utc)
            rows.append((float(r["latitude"]), float(r["longitude"]), float(r["frp"]), t.timestamp()))
    return np.array(rows, dtype=np.float64).reshape(-1, 4)


def fires() -> dict:
    """Hot spots of the last 24 hours: latitude, longitude, strength in megawatts, hours ago."""
    parts, error = [], None
    for name, rest in FIRE_FILES.items():
        path, problem = live._get(f"fires-{name}.csv", FIRMS + rest, HOUR)
        error = error or problem
        if path:
            parts.append(_fire_rows(path, path.stat().st_mtime_ns))
    if not parts:
        return {"count": 0, "points": "", "error": error}
    all_ = np.concatenate(parts)
    newest = float(all_[:, 3].max()) if len(all_) else time.time()
    out = all_.copy()
    out[:, 3] = (time.time() - all_[:, 3]) / 3600
    return {"count": len(out), "newest": datetime.fromtimestamp(newest, timezone.utc).isoformat(timespec="minutes").replace("+00:00", "Z"),
            "points": base64.b64encode(out.astype("<f4").tobytes()).decode("ascii"), "error": error}


_flash_cache: dict = {"at": 0.0, "answer": None}
_flash_guard = threading.Lock()


def _newest_flash_files(bucket: str, count: int) -> list[str]:
    now, keys = datetime.now(timezone.utc), []
    for back in (0, 1):
        t = now - timedelta(hours=back)
        url = f"https://{bucket}.s3.amazonaws.com/?list-type=2&prefix=GLM-L2-LCFA/{t:%Y}/{t:%j}/{t:%H}/"
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as reply:
            keys = sorted(re.findall(r"<Key>([^<]*)</Key>", reply.read().decode())) + keys
        if len(keys) >= count:
            break
    return [f"https://{bucket}.s3.amazonaws.com/{k}" for k in keys[-count:]]


def _flashes(url: str) -> np.ndarray:
    import pyfive

    path = live._cache_dir / ("glm-" + url.rsplit("/", 1)[1])
    if not path.is_file():
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as reply:
            data = reply.read()
        if data[:4] != b"\x89HDF":
            raise ValueError("The source sent something unexpected.")
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_name(path.name + ".part")
        part.write_bytes(data)
        part.replace(path)
    start = re.search(r"_s(\d{13})", path.name)[1]
    t = datetime.strptime(start, "%Y%j%H%M%S").replace(tzinfo=timezone.utc).timestamp()
    with pyfive.File(str(path)) as f:
        lat, lon, energy = f["flash_lat"][:], f["flash_lon"][:], f["flash_energy"]
        scale, offset = (float(np.ravel(energy.attrs[k])[0]) for k in ("scale_factor", "add_offset"))
        joules = (energy[:].astype("u2") * scale + offset) * 1e15
    return np.column_stack([lat, lon, joules, np.full(len(lat), t)]).astype(np.float64)


def lightning() -> dict:
    """Flashes that GOES-19 and GOES-18 saw in the last few minutes: latitude, longitude, femtojoules, seconds ago."""
    with _flash_guard:
        if _flash_cache["answer"] and time.time() - _flash_cache["at"] < 20:
            return _flash_cache["answer"]
        parts, error = [], None
        try:
            with ThreadPoolExecutor(6) as pool:
                files = [u for urls in pool.map(lambda b: _newest_flash_files(b, 9), ("noaa-goes19", "noaa-goes18")) for u in urls]
                parts = [p for p in pool.map(_flashes, files) if len(p)]
            _tidy()
        except Exception as exc:  # noqa: BLE001 - the window says why
            error = live._reason(exc)
        if not parts:
            return {"count": 0, "points": "", "error": error or "No flash in the last three minutes."}
        all_ = np.concatenate(parts)
        newest = float(all_[:, 3].max()) + 20
        out = all_.copy()
        out[:, 3] = newest - all_[:, 3]
        answer = {"count": len(out), "newest": datetime.fromtimestamp(newest, timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
                  "points": base64.b64encode(out.astype("<f4").tobytes()).decode("ascii"), "error": error}
        _flash_cache.update(at=time.time(), answer=answer)
        return answer


# ── readings of GOES ──────────────────────────────────────────────────────
READINGS = {"xray": "xrays", "protons": "integral-protons", "electrons": "integral-electrons", "field": "magnetometers"}


def _series(rows: list[dict], key: str, want: str | None, minutes: int, highest: bool) -> list[list]:
    """One value for every few minutes; for X-rays the highest one, so that no short flare is lost."""
    out: dict[str, float] = {}
    for r in rows:
        if want and r.get("energy") != want:
            continue
        v = live._num(r.get(key))
        if v is None or (key == "flux" and v <= 0):
            continue
        t = r["time_tag"]
        slot = f"{t[:14]}{int(t[14:16]) // minutes * minutes:02d}:00Z"
        out[slot] = max(out.get(slot, v), v) if highest else v
    return [[t, out[t]] for t in sorted(out)]


def readings() -> dict:
    out, error = {}, None
    for name, file in READINGS.items():
        path, problem = live._get(f"goes-{name}.json", f"{live.NOAA}/json/goes/primary/{file}-1-day.json", 5 * MINUTE)
        error = error or problem
        rows = json.loads(path.read_bytes()) if path else []
        if rows:
            out["satellite"] = rows[-1].get("satellite")
        if name == "xray":
            out["xrayLong"] = _series(rows, "flux", "0.1-0.8nm", 5, True)
            out["xrayShort"] = _series(rows, "flux", "0.05-0.4nm", 5, True)
        elif name == "protons":
            out["protons10"] = _series(rows, "flux", ">=10 MeV", 5, False)
            out["protons100"] = _series(rows, "flux", ">=100 MeV", 5, False)
        elif name == "electrons":
            out["electrons"] = _series(rows, "flux", ">=2 MeV", 5, False)
        else:
            out["field"] = _series(rows, "Hp", None, 5, False)
    return {"data": out, "error": error}


# ── satellite radio ───────────────────────────────────────────────────────
def _web(url) -> str | None:
    return url if isinstance(url, str) and url.startswith("https://") else None


def radio(norad: int) -> dict:
    """What volunteers of SatNOGS lately heard from one satellite."""
    if not 0 < norad < 1_000_000:
        return {"list": [], "error": "Unknown satellite."}
    path, error = live._get(f"radio-{norad}.json", SATNOGS % norad, 15 * MINUTE)
    rows = json.loads(path.read_bytes()) if path else []
    out = []
    for r in rows if isinstance(rows, list) else []:
        sound, picture = _web(r.get("payload") or r.get("archive_url")), _web(r.get("waterfall"))
        if r.get("norad_cat_id") != norad or not (sound or picture):
            continue
        out.append({"id": r["id"], "start": r["start"], "end": r["end"], "station": r.get("station_name") or "", "lat": live._num(r.get("station_lat")),
                    "lon": live._num(r.get("station_lng")), "mode": r.get("transmitter_mode") or "", "what": r.get("transmitter_description") or "",
                    "hz": live._num(r.get("observation_frequency") or r.get("transmitter_downlink_low")), "sound": sound, "picture": picture,
                    "page": f"https://network.satnogs.org/observations/{r['id']}/"})
    return {"list": out, "error": error}


# ── groups of satellites ──────────────────────────────────────────────────
@lru_cache(maxsize=1)
def _shipped_groups() -> dict:
    path = _data / "satellites" / "groups.json.gz"
    return json.loads(gzip.decompress(path.read_bytes())) if path.is_file() else {"date": None, "groups": {}}


def _group_cache(gid: str) -> Path:
    return live._cache_dir / f"group-{gid}.csv"


def group_file(gid: str) -> Path | None:
    """CelesTrak's own list of a group with its orbits, if it was fetched on this PC."""
    path = _group_cache(gid)
    return path if gid in GROUP_IDS and path.is_file() else None


def extra_file() -> Path:
    """Orbits of what is in a group but not among the working satellites: pieces, rockets, unnamed objects."""
    return _data / "satellites" / "groups-extra.csv.gz"


@lru_cache(maxsize=80)
def _ids_in(path: Path, _stamp: int) -> tuple[str, ...]:
    with path.open("r", encoding="utf-8-sig", newline="") as source:
        return tuple(r["NORAD_CAT_ID"] for r in csv.DictReader(source))


def group_ids(gid: str) -> set[str] | None:
    """Catalogue numbers of a group; None means every working satellite."""
    if gid == "active":
        return None
    path = group_file(gid)
    return set(_ids_in(path, path.stat().st_mtime_ns)) if path else {str(i) for i in _shipped_groups()["groups"].get(gid, [])}


def groups() -> dict:
    out = []
    for title, items in GROUPS:
        rows = []
        for gid, name, about in items:
            ids = group_ids(gid)
            rows.append({"id": gid, "name": name, "about": about, "count": None if ids is None else len(ids)})
        out.append({"title": title, "groups": rows})
    return {"sections": out, "date": _shipped_groups()["date"]}


def refresh_group(gid: str) -> dict:
    """Bring one group's list up to date when it is older than 20 hours. Only the group that somebody opens
    is asked for: CelesTrak closes the line to programs that fetch many lists in a row."""
    if gid not in GROUP_IDS or gid == "active":
        return {"changed": False, "error": None}
    before = group_file(gid)
    stamp = before.stat().st_mtime_ns if before else None
    path, error = live._get(f"group-{gid}.csv", CELESTRAK % quote(gid), GROUP_AGE)
    return {"changed": bool(path) and path.stat().st_mtime_ns != stamp, "error": error}


def read_csv(path: Path) -> list[dict]:
    raw = path.read_bytes()
    text = (gzip.decompress(raw) if path.suffix == ".gz" else raw).decode("utf-8-sig")
    return list(csv.DictReader(io.StringIO(text)))
