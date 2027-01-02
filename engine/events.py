"""Sky-event finders for Antariksha Studio (DE430 + Jovian satellite kernels).

* Solar and lunar eclipses (global type, magnitude, greatest-eclipse point,
  contact times, and local circumstances for an observer site).
* Galilean moon phenomena seen from Earth: transits, shadow transits,
  occultations and eclipses of Io, Europa, Ganymede and Callisto.

Geometry is done here from SPICE state vectors (no GPL code involved):
shadow cones for eclipses, apparent disc overlap for local circumstances.
Both bodies are taken where they are seen (light time and aberration), Earth is the
WGS84 ellipsoid turned by its real rotation (precession, Delta T). Against JPL Horizons the
local maximum is right to a few seconds. Times are UTC as SPICE counts it, like the clock.
"""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from functools import lru_cache

import atlas_core as core
import moons

R_SUN, R_EARTH, R_MOON = 696000.0, 6378.137, 1737.4
R_JUP = 69911.0
FLAT = 1 / 298.257223563         # WGS84
EARTH_ATMOSPHERE = 1.01          # Danjon's enlargement of Earth's shadow, as in NASA's lunar eclipse canon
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


# TT minus UT1 in seconds every ten years, from JPL Horizons (measured to 2020). Later: today's value plus the
# slow braking of the Earth by the tides. Nobody can know it better; 60 s move an eclipse path by 0.25 degrees of longitude.
DELTA_T = (9.5, 9.1, 2.4, -3.2, -3.8, -1.9, 11.2, 21.6, 24.4, 24.4, 28.9, 33.1, 40.2, 51.2, 56.2, 64.2, 66.2, 69.2)


def _delta_t(et: float) -> float:
    x = max(0.0, (et / 31557600.0 + 150.0) / 10.0)
    i = int(x)
    if i >= len(DELTA_T) - 1:
        return DELTA_T[-1] + 0.325 * max(0.0, x - 17.6) ** 2
    return DELTA_T[i] + (x - i) * (DELTA_T[i + 1] - DELTA_T[i])


def _gmst_rad(et: float) -> float:
    d = (et - _delta_t(et)) / 86400.0
    t = et / 3155760000.0
    return (280.46061837 + 360.98564736629 * d + 0.000387933 * t * t) % 360 * DEG


@lru_cache(maxsize=4096)
def _earth_axes(et: float) -> tuple:
    """Rows of the matrix J2000 -> Earth-fixed: IAU 1976 precession, then sidereal time (nutation left out, under 0.3 km)."""
    t = et / 3155760000.0
    arcsec = DEG / 3600
    zeta = (2306.2181 * t + 0.30188 * t * t + 0.017998 * t ** 3) * arcsec
    z = (2306.2181 * t + 1.09468 * t * t + 0.018203 * t ** 3) * arcsec
    theta = (2004.3109 * t - 0.42665 * t * t - 0.041833 * t ** 3) * arcsec
    cz, sz, ct, st = math.cos(zeta), math.sin(zeta), math.cos(theta), math.sin(theta)
    a = _gmst_rad(et) - z
    ca, sa = math.cos(a), math.sin(a)
    # before the last turn: x' and y' along the equator of date, z' to its pole
    x, y, pole = (cz * ct, -sz * ct, -st), (sz, cz, 0.0), (cz * st, -sz * st, ct)
    return (tuple(ca * x[i] + sa * y[i] for i in range(3)), tuple(ca * y[i] - sa * x[i] for i in range(3)), pole)


def _fixed(vec, et: float):
    return tuple(_dot(row, vec) for row in _earth_axes(et))


def _subpoint(vec, et: float) -> dict:
    """Geodetic latitude and longitude of a place on the ground, or under a J2000 direction."""
    x, y, z = _fixed(vec, et)
    lat = math.degrees(math.atan2(z, math.hypot(x, y) * (1 - FLAT) ** 2))
    return {"latDeg": round(lat, 2), "lonDeg": round(math.degrees(math.atan2(y, x)), 2)}


def _observer(lat: float, lon: float, alt_km: float, et: float):
    """The place in J2000 axes (km), and the direction straight up."""
    la, lo = lat * DEG, lon * DEG
    up = (math.cos(la) * math.cos(lo), math.cos(la) * math.sin(lo), math.sin(la))
    e2 = FLAT * (2 - FLAT)
    n = R_EARTH / math.sqrt(1 - e2 * up[2] ** 2)
    p = ((n + alt_km) * up[0], (n + alt_km) * up[1], (n * (1 - e2) + alt_km) * up[2])
    m = _earth_axes(et)
    return tuple(tuple(sum(m[k][i] * v[k] for k in range(3)) for i in range(3)) for v in (p, up))


def _altitude(obs, up, target) -> float:
    return 90 - math.degrees(_angle(up, _sub(target, obs)))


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
    moon, _ = _pos("MOON", et, "EARTH", "LT+S")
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
    begins, ends = contacts["P"][:2] if "P" in contacts else (_utc(et), _utc(et))
    event = {
        "type": "lunar", "kind": kind, "maximum": _utc(et), "begins": begins, "ends": ends,
        "umbralMagnitude": round(umag, 4), "penumbralMagnitude": round(pmag, 4),
        "subLunarPoint": _subpoint(g["moon"], et),
        "phases": {
            "penumbral": contacts.get("P") and {"start": contacts["P"][0], "end": contacts["P"][1], "minutes": round(contacts["P"][2], 1)},
            "partial": contacts.get("U") and {"start": contacts["U"][0], "end": contacts["U"][1], "minutes": round(contacts["U"][2], 1)},
            "total": contacts.get("T") and {"start": contacts["T"][0], "end": contacts["T"][1], "minutes": round(contacts["T"][2], 1)},
        },
    }
    if site:
        alt = _altitude(*_observer(site["lat"], site["lon"], site.get("altKm", 0), et), g["moon"])
        event["local"] = {"moonAltitudeDeg": round(alt, 1), "visible": alt > 0}
    return event


# --------------------------------------------------------------------------- solar eclipses
def _solar_geom(et: float) -> dict:
    sun, _ = _pos("SUN", et, "EARTH", "LT+S")
    moon, _ = _pos("MOON", et, "EARTH", "LT+S")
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
    def at(t):
        obs, up = _observer(site["lat"], site["lon"], site.get("altKm", 0), t)
        g = _solar_geom(t)
        sun, moon = _sub(g["sun"], obs), _sub(g["moon"], obs)
        return _angle(sun, moon), math.asin(R_SUN / _norm(sun)), math.asin(R_MOON / _norm(moon)), _altitude(obs, up, g["sun"])

    def apart(t):                       # below 0 while the discs overlap
        d, rs, rm, _ = at(t)
        return d - rs - rm

    t = _golden_min(lambda x: at(x)[0], et_max - 4 * 3600, et_max + 4 * 3600, 1.0)
    d, rs, rm, sun_alt = at(t)
    if d >= rs + rm:
        return {"visible": False, "reason": "outside the Moon's penumbra", "sunAltitudeDeg": round(sun_alt, 1)}
    horizon = -0.833                    # refraction and the Sun's radius
    edge = None
    if sun_alt < horizon:
        # The deepest moment is below the horizon. The Sun can still set or rise eclipsed: then that is the best view.
        for name, other in (("sunset", _root(apart, t - 3 * 3600, t, 1.0)), ("sunrise", _root(apart, t, t + 3 * 3600, 1.0))):
            if other and at(other)[3] > horizon:
                edge, t = name, _root(lambda x: at(x)[3] - horizon, min(t, other), max(t, other), 1.0)
                d, rs, rm, sun_alt = at(t)
                break
        else:
            return {"visible": False, "reason": "Sun below the horizon", "sunAltitudeDeg": round(sun_alt, 1)}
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
    out = {"visible": True, "kind": kind, "maximum": _utc(t), "magnitude": round(mag, 4),
           "obscuration": round(obscuration, 4), "sunAltitudeDeg": round(sun_alt, 1)}
    if edge:
        out["at"] = edge                # the numbers are those of that moment
    return out


def _axis_on_ground(g: dict, et: float):
    """The shadow's axis against the ellipsoid: (below 1 when it meets the ground, the place where it does or comes nearest,
    its distance from there in km, radius of the umbra there: above 0 total, below 0 annular)."""
    m = _earth_axes(et)
    pole, k = m[2], 1 / (1 - FLAT) - 1

    def stretch(v, f):                  # along the pole, so that the ellipsoid becomes a sphere (and back)
        h = _dot(v, pole) * f
        return tuple(v[i] + h * pole[i] for i in range(3))

    p, w = stretch(g["moon"], k), stretch(g["w"], k)
    n = _norm(w)
    w = tuple(c / n for c in w)
    b = _dot(p, w)
    near = tuple(p[i] - b * w[i] for i in range(3))
    miss = _norm(near)
    if miss < R_EARTH:
        s = math.sqrt(R_EARTH ** 2 - miss ** 2)
        ground = tuple(near[i] - s * w[i] for i in range(3))
    else:
        ground = tuple(c * R_EARTH / miss for c in near)
    ground = stretch(ground, -FLAT)
    rel = _sub(ground, g["moon"])
    along = _dot(rel, g["w"])
    off = 0.0 if miss < R_EARTH else _norm(_sub(rel, tuple(along * c for c in g["w"])))
    umbra = R_MOON - along * (R_SUN - R_MOON) / _norm(_sub(g["moon"], g["sun"]))
    return miss / R_EARTH, ground, off, umbra


def _solar_at(et: float, site: dict | None) -> dict | None:
    g = _solar_geom(et)
    miss, ground, off, umbra = _axis_on_ground(g, et)

    def touch(t):                       # below 0 while the penumbra lies on Earth
        q = _solar_geom(t)
        return _axis_on_ground(q, t)[2] - q["pen"]

    if touch(et) >= 0:
        return None
    central = miss < 1
    greatest = _subpoint(ground, et)
    if central:
        kinds = {umbra > 0}
        if abs(g["umbra"]) < 40:        # the shadow's tip is near Earth: it can reach the ground at noon and miss it at sunrise
            on = lambda t: _axis_on_ground(_solar_geom(t), t)[0] - 1
            a, b = _root(on, et - 4 * 3600, et, 1.0), _root(on, et, et + 4 * 3600, 1.0)
            if a and b:
                kinds |= {_axis_on_ground(_solar_geom(t), t)[3] > 0 for t in (a + (b - a) * i / 24 for i in range(25))}
        kind = "hybrid" if len(kinds) == 2 else "total" if umbra > 0 else "annular"
        slant = abs(_dot(g["w"], ground)) / _norm(ground)
        greatest["pathWidthKm"] = round(abs(2 * umbra) / max(0.05, slant), 0)   # the shadow lies obliquely on the ground
    elif off < abs(umbra):
        kind = "total" if umbra > 0 else "annular"      # the axis misses Earth, the edge of the shadow does not
    else:
        kind = "partial"
    north = _dot(_sub(g["moon"], tuple(_dot(g["moon"], g["w"]) * c for c in g["w"])), _earth_axes(et)[2])
    begin, end = _root(touch, et - 5 * 3600, et), _root(touch, et, et + 5 * 3600)
    event = {"type": "solar", "kind": kind, "central": central, "maximum": _utc(et),
             "begins": _utc(begin or et), "ends": _utc(end or et),
             "gamma": round(math.copysign(g["perp"] / R_EARTH, north), 4), "greatestEclipse": greatest}
    if site:
        event["local"] = _local_solar(et, site)
    return event


# --------------------------------------------------------------------------- search
MONTH = 29.530588861 * 86400


def _eclipses_between(et0: float, et1: float, site: dict | None = None) -> list[dict]:
    """Every eclipse with its maximum in [et0, et1): from mean new moon to mean full moon and on, no gate on samples."""
    first = (2451550.09766 - 2451545.0) * 86400
    found = []
    k = math.floor((et0 - first) / MONTH * 2) - 2          # half months; even: new moon, odd: full moon
    while (t := first + k * MONTH / 2) < et1 + 86400:
        # The Moon's distance from its node: an eclipse needs |sin| < 0.36 (Meeus, chapter 54)
        if abs(math.sin((160.7108 + 390.67050284 * k / 2) * DEG)) < 0.42:
            geom, at = (_lunar_geom, _lunar_at) if k % 2 else (_solar_geom, _solar_at)
            tm = _golden_min(lambda x, geom=geom: geom(x)["perp"], t - 86400, t + 86400, 2.0)
            if et0 <= tm < et1 and (ev := at(tm, site)):
                found.append(ev)
        k += 1
    return found


def eclipses(start: datetime, years: float = 5.0, site: dict | None = None, clock: datetime | None = None) -> dict:
    """The eclipses from start on. One that goes on at clock (without it: at start) carries "now": True."""
    with core.SPICE_LOCK:
        core._ensure_spice_loaded()
        et0 = _et(start)
        begin, now = _utc(et0), _utc(_et(clock)) if clock else _utc(et0)
        found = [e for e in _eclipses_between(et0 - 6 * 3600, et0 + years * 365.25 * 86400, site) if e["ends"] > begin]
    for e in found:
        if e["begins"] <= now < e["ends"]:
            e["now"] = True
    return {
        "from": start.strftime("%Y-%m-%dT%H:%M:%SZ"), "years": years, "site": site,
        "model": "JPL DE430 via SPICE; shadow cones on the WGS84 ellipsoid; Earth's shadow after Danjon (1%)",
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

        planet: dict = {}               # Jupiter is the same for all four moons

        def jupiter(t: float) -> tuple:
            if t not in planet:
                jup_e, lt = _pos("JUPITER", t, "EARTH", "LT")
                tj = t - lt  # emission time at Jupiter
                jup_s, _ = _pos("JUPITER", tj, "SUN", "NONE")
                far_e, far_s = _norm(jup_e), _norm(jup_s)
                planet[t] = jup_e, jup_s, tj, far_e, far_s, math.asin(R_JUP / far_e), math.asin(R_JUP / far_s)
            return planet[t]

        def state(name: str, t: float) -> dict:
            jup_e, jup_s, tj, far_e, far_s, r_e, r_s = jupiter(t)
            moon_e, _ = _pos(name, t, "EARTH", "LT")
            moon_s, _ = _pos(name, tj, "SUN", "NONE")
            return {
                "front": _norm(moon_e) < far_e, "sepE": _angle(jup_e, moon_e) - r_e,
                "sunside": _norm(moon_s) < far_s, "sepS": _angle(jup_s, moon_s) - r_s,
            }

        for name, _naif in GALILEANS:
            known: dict = {}

            def at(i: int) -> dict:
                if i not in known:
                    known[i] = state(name, et0 + i * step)
                return known[i]

            # Every tenth minute first. The two-minute steps are taken only where an edge can be crossed:
            # the sign changes, or the distance turns round (it does so once in many hours, never twice here).
            marks = [*range(0, n, 5), n]
            for q in range(len(marks) - 1):
                i, j = marks[q], marks[q + 1]
                close = q == 0 or q >= len(marks) - 3
                if not close:
                    before, a, b, after = at(marks[q - 1]), at(i), at(j), at(marks[q + 2])
                    close = any((a[k] < 0) != (b[k] < 0) or (before[k] - a[k]) * (a[k] - b[k]) <= 0
                                or (a[k] - b[k]) * (b[k] - after[k]) <= 0 for k in ("sepE", "sepS"))
                if not close:
                    continue
                for m in range(i + 1, j + 1):
                    prev, cur, t = at(m - 1), at(m), et0 + m * step
                    for key, side, when_true, when_false in (("sepE", "front", "transit", "occultation"),
                                                             ("sepS", "sunside", "shadow transit", "eclipse")):
                        if (prev[key] < 0) != (cur[key] < 0):
                            tc = _root(lambda x, k=key, nm=name: state(nm, x)[k], t - step, t, 5.0) or t
                            kind = when_true if cur[side] else when_false
                            events.append({"moon": name.title(), "event": kind,
                                           "phase": "start" if cur[key] < 0 else "end", "et": tc, "utc": _utc(tc)})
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
CATALOG_VERSION = 4
PLANETS = {"MERCURY": ("Mercury", 2439.7), "VENUS": ("Venus", 6051.8), "MARS BARYCENTER": ("Mars", 3389.5),
           "JUPITER BARYCENTER": ("Jupiter", 69911.0), "SATURN BARYCENTER": ("Saturn", 58232.0),
           "URANUS BARYCENTER": ("Uranus", 25362.0), "NEPTUNE BARYCENTER": ("Neptune", 24622.0)}


def _extrema(fn, et0: float, et1: float, step: float, want: str):
    """Yield refined local minima ('min') or maxima ('max') of fn in [et0, et1); looks two steps past both ends."""
    sgn = 1.0 if want == "min" else -1.0
    a = b = None
    t = et0 - 2 * step
    while t <= et1 + 2 * step:
        v = sgn * fn(t)
        if a is not None and b is not None and b[1] < a[1] and b[1] <= v:
            tm = _golden_min(lambda x: sgn * fn(x), b[0] - step, b[0] + step, 30.0)
            if et0 <= tm < et1:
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
        with core.SPICE_LOCK:
            core._ensure_spice_loaded()
            et0 = _et(start)
            et1 = _et(datetime(year + span, 1, 1, tzinfo=timezone.utc))
            ecl = _eclipses_between(et0, et1)
            for e in ecl:
                e["title"] = f"{e['kind'].capitalize()} {e['type']} eclipse"
            events_all += ecl
            events_all += _transits(et0, et1) + _oppositions(et0, et1) + _conjunctions(et0, et1)
        year += span
        if progress:
            progress(year)
    events_all.sort(key=lambda e: e["maximum"])
    # the closest 15% of all Mars oppositions get a flag
    mars = sorted((e for e in events_all if e["type"] == "opposition" and e["body"] == "Mars"), key=lambda e: e["distanceAu"])
    for e in mars[: len(mars) * 15 // 100]:
        e["highlight"] = "perihelic"
    counts: dict[str, int] = {}
    for e in events_all:
        counts[e["type"]] = counts.get(e["type"], 0) + 1
    return {"version": CATALOG_VERSION, "from": "1850-01-01", "to": "2150-01-01", "count": len(events_all),
            "counts": counts, "model": "JPL DE430 via SPICE; shadow cones; apparent-disc geometry", "events": events_all}


def local_circumstances(event: dict, site: dict) -> dict | None:
    """Observer-specific details for one catalogue event (eclipses and transits)."""
    with core.SPICE_LOCK:
        core._ensure_spice_loaded()
        et = core.spice.utc2et(event["maximum"].rstrip("Z"))
        if event["type"] == "solar":
            return _local_solar(et, site)
        if event["type"] == "lunar":
            moon, _ = _pos("MOON", et, "EARTH", "LT+S")
            alt = _altitude(*_observer(site["lat"], site["lon"], site.get("altKm", 0), et), moon)
            return {"visible": alt > 0, "moonAltitudeDeg": round(alt, 1)}
        if event["type"] in ("transit", "opposition", "conjunction"):
            sun, _ = _pos("SUN", et, "EARTH", "LT+S")
            return {"sunAltitudeDeg": round(_altitude(*_observer(site["lat"], site["lon"], site.get("altKm", 0), et), sun), 1)}
    return None
