"""Sky-event finders for Antariksha Studio (DE430 + Jovian satellite kernels).

* Solar and lunar eclipses (global type, magnitude, greatest-eclipse point,
  contact times, and local circumstances for an observer site).
* Galilean moon phenomena seen from Earth: transits, shadow transits,
  occultations and eclipses of Io, Europa, Ganymede and Callisto.

Geometry is done here from SPICE state vectors (no GPL code involved):
shadow cones for eclipses, apparent disc overlap for local circumstances.
Times are UTC; accuracy is about a minute, enough for planning observations.
"""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from functools import lru_cache

import atlas_core as core
import moons

R_SUN, R_EARTH, R_MOON = 696000.0, 6378.137, 1737.4
R_JUP = 69911.0
EARTH_ATMOSPHERE = 1.02          # Chauvenet enlargement of Earth's shadow
DEG = math.pi / 180


# --------------------------------------------------------------------------- vector helpers
def _sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _norm(a):
    return math.sqrt(_dot(a, a))


def _angle(a, b):
    return math.acos(max(-1.0, min(1.0, _dot(a, b) / (_norm(a) * _norm(b)))))


def _pos(target: str, et: float, observer: str, abcorr: str = "NONE"):
    state, lt = core.spice.spkezr(target, et, "J2000", abcorr, observer)
    return (state[0], state[1], state[2]), lt


def _utc(et: float) -> str:
    return core.spice.et2utc(et, "ISOC", 0) + "Z"


def _et(date: datetime) -> float:
    return core.spice.utc2et(date.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S"))


def _gmst_rad(et: float) -> float:
    jd_ut = 2451545.0 + (et - 69.2) / 86400.0
    d = jd_ut - 2451545.0
    return (280.46061837 + 360.98564736629 * d) % 360 * DEG


def _subpoint(vec, et: float) -> dict:
    """Latitude/longitude directly under a J2000 direction (spherical Earth, GMST)."""
    x, y, z = vec
    lat = math.degrees(math.atan2(z, math.hypot(x, y)))
    lon = math.degrees(math.atan2(y, x) - _gmst_rad(et))
    lon = (lon + 540) % 360 - 180
    return {"latDeg": round(lat, 2), "lonDeg": round(lon, 2)}


def _observer(lat: float, lon: float, alt_km: float, et: float):
    r = R_EARTH + alt_km
    theta = _gmst_rad(et) + lon * DEG
    return (r * math.cos(lat * DEG) * math.cos(theta), r * math.cos(lat * DEG) * math.sin(theta), r * math.sin(lat * DEG))


def _altitude(obs, target) -> float:
    rel = _sub(target, obs)
    return 90 - math.degrees(_angle(obs, rel))


def _golden_min(f, a: float, b: float, tol: float = 20.0) -> float:
    g = (math.sqrt(5) - 1) / 2
    c, d = b - g * (b - a), a + g * (b - a)
    fc, fd = f(c), f(d)
    while b - a > tol:
        if fc < fd:
            b, d, fd = d, c, fc
            c = b - g * (b - a)
            fc = f(c)
        else:
            a, c, fc = c, d, fd
            d = a + g * (b - a)
            fd = f(d)
    return (a + b) / 2


def _root(f, a: float, b: float, tol: float = 5.0) -> float | None:
    fa, fb = f(a), f(b)
    if fa * fb > 0:
        return None
    while b - a > tol:
        m = (a + b) / 2
        fm = f(m)
        if fa * fm <= 0:
            b, fb = m, fm
        else:
            a, fa = m, fm
    return (a + b) / 2


# --------------------------------------------------------------------------- lunar eclipses
def _lunar_geom(et: float) -> dict:
    sun, _ = _pos("SUN", et, "EARTH", "LT+S")
    moon, _ = _pos("MOON", et, "EARTH", "LT")
    ds = _norm(sun)
    u = tuple(-c / ds for c in sun)
    x = _dot(moon, u)
    perp = _norm(_sub(moon, tuple(x * c for c in u)))
    r_umbra = R_EARTH * EARTH_ATMOSPHERE - x * (R_SUN - R_EARTH) / ds
    r_pen = R_EARTH * EARTH_ATMOSPHERE + x * (R_SUN + R_EARTH) / ds
    return {"perp": perp, "umbra": r_umbra, "pen": r_pen, "moon": moon}


def _lunar_at(et: float, site: dict | None) -> dict | None:
    g = _lunar_geom(et)
    perp, ru, rp = g["perp"], g["umbra"], g["pen"]
    if perp - R_MOON >= rp:
        return None
    umag = (ru - perp + R_MOON) / (2 * R_MOON)
    pmag = (rp - perp + R_MOON) / (2 * R_MOON)
    kind = "total" if perp + R_MOON <= ru else "partial" if perp - R_MOON < ru else "penumbral"

    def contact(radius_fn, sign):
        f = lambda t: _lunar_geom(t)["perp"] - radius_fn(_lunar_geom(t)) + sign * R_MOON
        lo = _root(f, et - 6 * 3600, et)
        hi = _root(f, et, et + 6 * 3600)
        return lo, hi

    contacts = {}
    for label, fn, sign in (("P", lambda g: g["pen"], -1), ("U", lambda g: g["umbra"], -1), ("T", lambda g: g["umbra"], 1)):
        lo, hi = contact(fn, sign)
        if lo and hi:
            contacts[label] = (_utc(lo), _utc(hi), (hi - lo) / 60)
    event = {
        "type": "lunar", "kind": kind, "maximum": _utc(et),
        "umbralMagnitude": round(umag, 4), "penumbralMagnitude": round(pmag, 4),
        "subLunarPoint": _subpoint(g["moon"], et),
        "phases": {
            "penumbral": contacts.get("P") and {"start": contacts["P"][0], "end": contacts["P"][1], "minutes": round(contacts["P"][2], 1)},
            "partial": contacts.get("U") and {"start": contacts["U"][0], "end": contacts["U"][1], "minutes": round(contacts["U"][2], 1)},
            "total": contacts.get("T") and {"start": contacts["T"][0], "end": contacts["T"][1], "minutes": round(contacts["T"][2], 1)},
        },
    }
    if site:
        obs = _observer(site["lat"], site["lon"], site.get("altKm", 0), et)
        alt = _altitude(obs, g["moon"])
        event["local"] = {"moonAltitudeDeg": round(alt, 1), "visible": alt > 0}
    return event


# --------------------------------------------------------------------------- solar eclipses
def _solar_geom(et: float) -> dict:
    sun, _ = _pos("SUN", et, "EARTH", "LT+S")
    moon, _ = _pos("MOON", et, "EARTH", "LT")
    axis = _sub(moon, sun)
    dsm = _norm(axis)
    w = tuple(c / dsm for c in axis)
    p = tuple(-c for c in moon)          # Moon -> Earth centre
    along = _dot(p, w)
    perp_vec = _sub(p, tuple(along * c for c in w))
    perp = _norm(perp_vec)
    r_umbra = R_MOON - along * (R_SUN - R_MOON) / dsm
    r_pen = R_MOON + along * (R_SUN + R_MOON) / dsm
    return {"perp": perp, "umbra": r_umbra, "pen": r_pen, "moon": moon, "sun": sun, "w": w}


def _local_solar(et_max: float, site: dict) -> dict:
    def sep(t):
        obs = _observer(site["lat"], site["lon"], site.get("altKm", 0), t)
        g = _solar_geom(t)
        return _angle(_sub(g["sun"], obs), _sub(g["moon"], obs)), g, obs

    t = _golden_min(lambda x: sep(x)[0], et_max - 4 * 3600, et_max + 4 * 3600, 10)
    d, g, obs = sep(t)
    rs = math.asin(R_SUN / _norm(_sub(g["sun"], obs)))
    rm = math.asin(R_MOON / _norm(_sub(g["moon"], obs)))
    sun_alt = _altitude(obs, g["sun"])
    if sun_alt < -1.0:
        # the Sun is below the horizon at maximum: nothing to see (overlap through the Earth is meaningless)
        return {"visible": False, "reason": "Sun below the horizon", "sunAltitudeDeg": round(sun_alt, 1)}
    if d >= rs + rm:
        return {"visible": False, "reason": "outside the Moon's penumbra", "sunAltitudeDeg": round(sun_alt, 1)}
    mag = (rs + rm - d) / (2 * rs)
    if d <= abs(rm - rs):
        overlap = math.pi * min(rs, rm) ** 2
    else:
        a1 = rs * rs * math.acos((d * d + rs * rs - rm * rm) / (2 * d * rs))
        a2 = rm * rm * math.acos((d * d + rm * rm - rs * rs) / (2 * d * rm))
        a3 = 0.5 * math.sqrt(max(0.0, (-d + rs + rm) * (d + rs - rm) * (d - rs + rm) * (d + rs + rm)))
        overlap = a1 + a2 - a3
    obscuration = min(1.0, overlap / (math.pi * rs * rs))
    kind = "total" if d <= rm - rs else "annular" if d <= rs - rm else "partial"
    return {"visible": sun_alt > 0, "kind": kind, "maximum": _utc(t), "magnitude": round(mag, 4),
            "obscuration": round(obscuration, 4), "sunAltitudeDeg": round(sun_alt, 1)}


def _solar_at(et: float, site: dict | None) -> dict | None:
    g = _solar_geom(et)
    perp, ru, rp = g["perp"], g["umbra"], g["pen"]
    if perp >= R_EARTH + rp:
        return None
    gamma = perp / R_EARTH
    if perp < R_EARTH:
        kind = "total" if ru > 0 else "annular"
        # Greatest eclipse: where the shadow axis meets Earth's surface (near side).
        m = g["moon"]
        w = g["w"]
        b = _dot(m, w)
        c = _dot(m, m) - R_EARTH * R_EARTH
        s = -b - math.sqrt(max(0.0, b * b - c))
        point = tuple(m[i] + s * w[i] for i in range(3))
        width = abs(2 * (R_MOON - (_norm(_sub(point, m))) * (R_SUN - R_MOON) / _norm(_sub(m, g["sun"]))))
        width /= max(0.05, abs(_dot(w, point)) / R_EARTH)   # shadow lies obliquely on the ground
        greatest = _subpoint(point, et)
        greatest["pathWidthKm"] = round(width, 0)
    else:
        kind = "partial"
        # The shadow's axis misses Earth: the eclipse is deepest at the edge of the globe nearest to it, with the Sun on the horizon.
        m, w = g["moon"], g["w"]
        along = _dot(m, w)
        greatest = _subpoint(tuple(m[i] - along * w[i] for i in range(3)), et)
    event = {"type": "solar", "kind": kind, "maximum": _utc(et), "gamma": round(gamma, 4), "greatestEclipse": greatest}
    if site:
        event["local"] = _local_solar(et, site)
    return event


# --------------------------------------------------------------------------- search
def eclipses(start: datetime, years: float = 5.0, site: dict | None = None) -> dict:
    with core.SPICE_LOCK:
        core._ensure_spice_loaded()
        et0 = _et(start)
        et1 = et0 + years * 365.25 * 86400
        step = 6 * 3600.0
        found = []
        prev = None
        t = et0
        # syzygy finder: elongation minima (new moon) and maxima (full moon)
        while t <= et1:
            sun, _ = _pos("SUN", t, "EARTH", "NONE")
            moon, _ = _pos("MOON", t, "EARTH", "NONE")
            elong = _angle(sun, moon)
            if prev is not None:
                p_t, p_e, pp_e = prev
                if pp_e is not None and p_e < pp_e and p_e <= elong and p_e < 2.0 * DEG:
                    tm = _golden_min(lambda x: _solar_geom(x)["perp"], p_t - step, p_t + step)
                    ev = _solar_at(tm, site)
                    if ev:
                        found.append(ev)
                if pp_e is not None and p_e > pp_e and p_e >= elong and p_e > math.pi - 2.0 * DEG:
                    tm = _golden_min(lambda x: _lunar_geom(x)["perp"], p_t - step, p_t + step)
                    ev = _lunar_at(tm, site)
                    if ev:
                        found.append(ev)
                prev = (t, elong, p_e)
            else:
                prev = (t, elong, None)
            t += step
    return {
        "from": start.strftime("%Y-%m-%dT%H:%M:%SZ"), "years": years, "site": site,
        "model": "JPL DE430 via SPICE; shadow-cone geometry; Earth shadow enlarged 2%",
        "events": found,
    }


GALILEANS = [("IO", 501), ("EUROPA", 502), ("GANYMEDE", 503), ("CALLISTO", 504)]


@lru_cache(maxsize=16)
def _galilean_cached(day_key: str, days: int) -> tuple:
    start = datetime.fromisoformat(day_key).replace(tzinfo=timezone.utc)
    events = []
    with core.SPICE_LOCK:
        moons._ensure_loaded("jupiter")
        et0 = _et(start)
        step = 120.0
        n = int(days * 86400 / step)

        def state(name: str, t: float) -> dict:
            jup_e, lt = _pos("JUPITER", t, "EARTH", "LT")
            moon_e, _ = _pos(name, t, "EARTH", "LT")
            tj = t - lt  # emission time at Jupiter
            jup_s, _ = _pos("JUPITER", tj, "SUN", "NONE")
            moon_s, _ = _pos(name, tj, "SUN", "NONE")
            r_e = math.asin(R_JUP / _norm(jup_e))
            r_s = math.asin(R_JUP / _norm(jup_s))
            return {
                "front": _norm(moon_e) < _norm(jup_e), "sepE": _angle(jup_e, moon_e) - r_e,
                "sunside": _norm(moon_s) < _norm(jup_s), "sepS": _angle(jup_s, moon_s) - r_s,
            }

        for name, _naif in GALILEANS:
            prev = state(name, et0)
            for i in range(1, n + 1):
                t = et0 + i * step
                cur = state(name, t)
                for key, side, when_true, when_false in (("sepE", "front", "transit", "occultation"),
                                                         ("sepS", "sunside", "shadow transit", "eclipse")):
                    if (prev[key] < 0) != (cur[key] < 0):
                        k = key
                        tc = _root(lambda x, k=k, nm=name: state(nm, x)[k], t - step, t, 5.0) or t
                        kind = when_true if cur[side] else when_false
                        events.append({"moon": name.title(), "event": kind,
                                       "phase": "start" if cur[key] < 0 else "end", "et": tc, "utc": _utc(tc)})
                prev = cur
        # observability: Jupiter's solar elongation from Earth
        for ev in events:
            jup, _ = _pos("JUPITER", ev["et"], "EARTH", "LT")
            sun, _ = _pos("SUN", ev["et"], "EARTH", "LT")
            ev["jupiterElongationDeg"] = round(math.degrees(_angle(jup, sun)), 1)
    events.sort(key=lambda e: e["et"])
    for ev in events:
        ev.pop("et")
    return tuple(events)


def galilean_events(start: datetime, days: int = 3) -> dict:
    day_key = start.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:00:00")
    days = max(1, min(int(days), 14))
    events = list(_galilean_cached(day_key, days))
    return {
        "from": day_key + "Z", "days": days,
        "model": "JPL jup365 + DE430 via SPICE; light-time corrected; sphere R=69,911 km",
        "note": "Times are as seen from Earth (UTC). Unobservable when Jupiter's elongation is under ~15°.",
        "events": events,
    }


def parse_start(value: str | None) -> datetime:
    if not value:
        return datetime.now(timezone.utc) - timedelta(hours=1)
    date = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return (date if date.tzinfo else date.replace(tzinfo=timezone.utc)).astimezone(timezone.utc)


# --------------------------------------------------------------------------- 1850–2150 catalogue
# Everything the engine can compute exactly from DE430 over its whole window, computed once
# (about 30–60 s on one core), cached on disk and served in filtered pages:
#   eclipses (solar + lunar), transits of Mercury and Venus, oppositions of Mars–Neptune,
#   Jupiter–Saturn great conjunctions and the closest Venus–Jupiter conjunctions.
CATALOG_START = datetime(1850, 1, 1, tzinfo=timezone.utc)
CATALOG_END = datetime(2150, 1, 1, tzinfo=timezone.utc)
CATALOG_VERSION = 3
PLANETS = {"MERCURY": ("Mercury", 2439.7), "VENUS": ("Venus", 6051.8), "MARS BARYCENTER": ("Mars", 3389.5),
           "JUPITER BARYCENTER": ("Jupiter", 69911.0), "SATURN BARYCENTER": ("Saturn", 58232.0),
           "URANUS BARYCENTER": ("Uranus", 25362.0), "NEPTUNE BARYCENTER": ("Neptune", 24622.0)}


def _extrema(fn, et0: float, et1: float, step: float, want: str):
    """Yield refined local minima ('min') or maxima ('max') of fn over [et0, et1]."""
    sgn = 1.0 if want == "min" else -1.0
    a = b = None
    t = et0
    while t <= et1:
        v = sgn * fn(t)
        if a is not None and b is not None and b[1] < a[1] and b[1] <= v:
            tm = _golden_min(lambda x: sgn * fn(x), b[0] - step, b[0] + step, 30.0)
            yield tm
        a, b = b, (t, v)
        t += step


def _transits(et0: float, et1: float) -> list[dict]:
    out = []
    for body in ("MERCURY", "VENUS"):
        name, radius = PLANETS[body]

        def sep(t, body=body):
            return _angle(_pos("SUN", t, "EARTH", "LT+S")[0], _pos(body, t, "EARTH", "LT+S")[0])

        for tm in _extrema(sep, et0, et1, 86400.0, "min"):
            sun, _ = _pos("SUN", tm, "EARTH", "LT+S")
            pl, _ = _pos(body, tm, "EARTH", "LT+S")
            if _norm(pl) > _norm(sun):
                continue  # superior conjunction
            d = _angle(sun, pl)
            rs = math.asin(R_SUN / _norm(sun))
            rp = math.asin(radius / _norm(pl))
            if d < rs + rp:
                # duration from the relative motion near minimum
                d2 = _angle(_pos("SUN", tm + 3600, "EARTH", "LT+S")[0], _pos(body, tm + 3600, "EARTH", "LT+S")[0])
                rate = math.sqrt(max(1e-18, d2 * d2 - d * d)) / 3600.0
                half = math.sqrt(max(0.0, (rs + rp) ** 2 - d * d)) / rate if rate > 0 else 0
                out.append({"type": "transit", "kind": name.lower(), "body": name, "maximum": _utc(tm),
                            "separationArcsec": round(d / DEG * 3600, 1), "durationHours": round(2 * half / 3600, 2),
                            "title": f"Transit of {name}"})
    return out


def _oppositions(et0: float, et1: float) -> list[dict]:
    out = []
    for body in ("MARS BARYCENTER", "JUPITER BARYCENTER", "SATURN BARYCENTER", "URANUS BARYCENTER", "NEPTUNE BARYCENTER"):
        name, radius = PLANETS[body]

        def elong(t, body=body):
            return _angle(_pos("SUN", t, "EARTH", "NONE")[0], _pos(body, t, "EARTH", "NONE")[0])

        step = 2 * 86400.0 if name == "Mars" else 5 * 86400.0
        for tm in _extrema(elong, et0, et1, step, "max"):
            if elong(tm) < 170 * DEG:
                continue
            p, _ = _pos(body, tm, "EARTH", "NONE")
            dist_au = _norm(p) / 149597870.7
            diam = 2 * math.asin(radius / _norm(p)) / DEG * 3600
            out.append({"type": "opposition", "kind": name.lower(), "body": name, "maximum": _utc(tm),
                        "distanceAu": round(dist_au, 4), "diameterArcsec": round(diam, 1),
                        "title": f"{name} at opposition"})
    # perihelic Mars oppositions: the closest 15% get a flag
    mars = sorted((e for e in out if e["body"] == "Mars"), key=lambda e: e["distanceAu"])
    for e in mars[: max(1, len(mars) * 15 // 100)]:
        e["highlight"] = "perihelic"
    return out


def _conjunctions(et0: float, et1: float) -> list[dict]:
    out = []
    for a, b, limit, label in (("JUPITER BARYCENTER", "SATURN BARYCENTER", 1.3, "Great conjunction"),
                               ("VENUS", "JUPITER BARYCENTER", 0.25, "Venus–Jupiter conjunction")):
        na, nb = PLANETS[a][0], PLANETS[b][0]

        def sep(t, a=a, b=b):
            return _angle(_pos(a, t, "EARTH", "LT+S")[0], _pos(b, t, "EARTH", "LT+S")[0])

        for tm in _extrema(sep, et0, et1, 2 * 86400.0, "min"):
            d = sep(tm) / DEG
            if d > limit:
                continue
            elong = _angle(_pos("SUN", tm, "EARTH", "NONE")[0], _pos(a, tm, "EARTH", "NONE")[0]) / DEG
            out.append({"type": "conjunction", "kind": "great" if label.startswith("Great") else "venus-jupiter",
                        "body": f"{na} & {nb}", "maximum": _utc(tm), "separationDeg": round(d, 3),
                        "elongationDeg": round(elong, 1), "title": f"{label} ({na}–{nb})"})
    return out


def build_catalog(progress=None) -> dict:
    """Compute the whole 1850–2150 catalogue in decade chunks (SPICE lock released between)."""
    events_all: list[dict] = []
    year = CATALOG_START.year
    while year < CATALOG_END.year:
        start = datetime(year, 1, 1, tzinfo=timezone.utc)
        span = min(10, CATALOG_END.year - year)
        ecl = eclipses(start, span * 365.2425 / 365.25 - 1e-6)["events"]
        for e in ecl:
            e["title"] = f"{e['kind'].capitalize()} {e['type']} eclipse"
        events_all += ecl
        with core.SPICE_LOCK:
            et0 = _et(start)
            et1 = _et(datetime(year + span, 1, 1, tzinfo=timezone.utc))
            events_all += _transits(et0, et1) + _oppositions(et0, et1) + _conjunctions(et0, et1)
        year += span
        if progress:
            progress(year)
    events_all.sort(key=lambda e: e["maximum"])
    # de-duplicate events found on both sides of a chunk boundary
    dedup, seen = [], set()
    for e in events_all:
        key = (e["type"], e.get("kind"), e.get("body"), e["maximum"][:13])
        if key not in seen:
            seen.add(key)
            dedup.append(e)
    counts: dict[str, int] = {}
    for e in dedup:
        counts[e["type"]] = counts.get(e["type"], 0) + 1
    return {"version": CATALOG_VERSION, "from": "1850-01-01", "to": "2150-01-01", "count": len(dedup),
            "counts": counts, "model": "JPL DE430 via SPICE; shadow cones; apparent-disc geometry", "events": dedup}


def local_circumstances(event: dict, site: dict) -> dict | None:
    """Observer-specific details for one catalogue event (eclipses and transits)."""
    with core.SPICE_LOCK:
        core._ensure_spice_loaded()
        et = core.spice.utc2et(event["maximum"].rstrip("Z"))
        if event["type"] == "solar":
            return _local_solar(et, site)
        if event["type"] == "lunar":
            obs = _observer(site["lat"], site["lon"], site.get("altKm", 0), et)
            moon, _ = _pos("MOON", et, "EARTH", "LT")
            alt = _altitude(obs, moon)
            return {"visible": alt > 0, "moonAltitudeDeg": round(alt, 1)}
        if event["type"] in ("transit", "opposition", "conjunction"):
            obs = _observer(site["lat"], site["lon"], site.get("altKm", 0), et)
            sun, _ = _pos("SUN", et, "EARTH", "NONE")
            return {"sunAltitudeDeg": round(_altitude(obs, sun), 1)}
    return None
