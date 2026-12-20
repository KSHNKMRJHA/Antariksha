"""True planetary-moon ephemerides for Antariksha Studio (merged engine module).

Uses every JPL satellite SPK kernel in the OpenSpace pack, including the
irregular-moon swarms (jup347, sat454/455, ura184 parts 1-3, nep104):
~420 moons of Earth, Mars, Jupiter, Saturn, Uranus, Neptune and Pluto through
the same spiceypy runtime and SPICE lock as the planetary DE430 engine.

Priority rule: satellite kernels also carry SUN/EARTH/barycentre segments and
SPICE gives the most recently loaded kernel priority, so each system's kernels
are loaded oldest-first (the best kernel for a body last), then DE430 is
re-loaded last. Planet positions therefore stay DE430 exactly.
"""

from __future__ import annotations

import math
from datetime import datetime, timezone

import atlas_core as core

KM_PER_AU = 149597870.7
ROMAN = [(100, "C"), (90, "XC"), (50, "L"), (40, "XL"), (10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")]

# kernels: oldest/least preferred first; the last kernel that covers a body wins.
# radius/gm: IAU/JPL planet values (km, km^3/s^2); pole: IAU 2015 J2000 RA/Dec of the north pole (deg).
MOON_SYSTEMS: dict[str, dict] = {
    "earth": {"center": 399, "digit": 3, "kernels": [], "radius": 6371.0, "gm": 403503.2, "pole": (0.0, 90.0)},
    "mars": {"center": 499, "digit": 4, "kernels": ["mars_kernels/1/mar097.bsp"],
             "radius": 3389.5, "gm": 42828.37, "pole": (317.681, 52.887)},
    "jupiter": {"center": 599, "digit": 5,
                "kernels": ["jupiter_kernels/3/jup347.bsp", "jupiter_kernels/3/jup365.bsp"],
                "radius": 69911.0, "gm": 126686534.0, "pole": (268.057, 64.495)},
    "saturn": {"center": 699, "digit": 6,
               "kernels": ["saturn_kernels/3/sat455.bsp", "saturn_kernels/3/sat454.bsp",
                           "saturn_kernels/3/sat415.bsp", "saturn_kernels/3/sat441.bsp"],
               "radius": 58232.0, "gm": 37931207.0, "pole": (40.589, 83.537)},
    "uranus": {"center": 799, "digit": 7,
               "kernels": ["uranus_kernels/3/ura111.bsp", "uranus_kernels/3/ura184_part-1.bsp",
                           "uranus_kernels/3/ura184_part-2.bsp", "uranus_kernels/3/ura184_part-3.bsp"],
               # IAU "north" pole flipped to the rotational pole (Uranus spins retrograde).
               "radius": 25362.0, "gm": 5793951.0, "pole": (77.311, 15.175)},
    "neptune": {"center": 899, "digit": 8,
                "kernels": ["neptune_kernels/3/nep095.bsp", "neptune_kernels/3/nep104.bsp",
                            "neptune_kernels/3/nep101xl-802.bsp", "neptune_kernels/3/nep097.bsp"],
                "radius": 24622.0, "gm": 6836527.0, "pole": (299.36, 43.46)},
    "pluto": {"center": 999, "digit": 9, "kernels": ["pluto_kernels/1/ssd_jpl_nasa_gov_plu043.bsp"],
              "radius": 1188.3, "gm": 975.5, "pole": (132.993, -6.163)},
}

# Moons the 3D scene draws (kept small for per-frame updates).
MAJOR = {
    "earth": [301], "mars": [401, 402], "jupiter": [501, 502, 503, 504, 505, 514, 515, 516],
    "saturn": [601, 602, 603, 604, 605, 606, 607, 608, 609], "uranus": [701, 702, 703, 704, 705],
    "neptune": [801, 802], "pluto": [901, 902, 903, 904, 905],
}

# Mean radii (km) of moons with measured sizes (JPL SSD); others use a small default.
RADII = {
    301: 1737.4, 401: 11.1, 402: 6.2, 501: 1821.6, 502: 1560.8, 503: 2631.2, 504: 2410.3, 505: 83.5,
    506: 85, 507: 43, 508: 30, 509: 19, 510: 18, 511: 23, 512: 14, 513: 10, 514: 49.3, 515: 8.2, 516: 21.5,
    601: 198.2, 602: 252.1, 603: 531.1, 604: 561.4, 605: 763.8, 606: 2574.7, 607: 135, 608: 734.5, 609: 106.5,
    610: 89.5, 611: 58.1, 615: 15.1, 616: 43.1, 617: 40.7, 618: 14.1, 701: 578.9, 702: 584.7, 703: 788.9,
    704: 761.4, 705: 235.8, 715: 81, 801: 1352.6, 802: 170, 808: 210, 901: 606, 902: 19, 903: 19,
    904: 6, 905: 5,
}

_LOADED: set[str] = set()
_CATALOG: dict[str, list[dict]] = {}


def _kernel(rel: str):
    return core.OPENSPACE_HTTP / rel


def available_systems() -> list[str]:
    if core.spice is None:
        return []
    return [s for s, spec in MOON_SYSTEMS.items() if all(_kernel(k).is_file() for k in spec["kernels"][-1:])]


def _reassert_de430() -> None:
    de430 = str(core.SPICE_KERNELS[1])
    core.spice.unload(de430)
    core.spice.furnsh(de430)


def reassert_priority() -> None:
    """Re-furnish every loaded moon system's kernels (oldest first), then DE430 (caller holds SPICE_LOCK).

    Spacecraft kernels often bundle older planet/moon ephemerides; loading them later would
    outrank these. Calling this after any foreign kernel load restores the intended priority.
    """
    for system, spec in MOON_SYSTEMS.items():
        if system not in _LOADED:
            continue
        for k in spec["kernels"]:
            f = _kernel(k)
            if f.is_file():
                core.spice.unload(str(f))
                core.spice.furnsh(str(f))
    _reassert_de430()


def _roman(n: int) -> str:
    out = ""
    for value, sym in ROMAN:
        while n >= value:
            out += sym
            n -= value
    return out


def _name(system: str, body: int) -> str:
    try:
        return core.spice.bodc2n(body).title()
    except core.spice.utils.exceptions.SpiceyError:
        pass
    if body < 1000:
        return f"{system.title()} {_roman(body % 100)}"
    return f"{system.title()} provisional {body}"


def _ensure_loaded(system: str) -> list[dict]:
    """Load a system's kernels (caller holds SPICE_LOCK) and build its moon catalogue."""
    if system in _LOADED:
        return _CATALOG[system]
    core._ensure_spice_loaded()
    spec = MOON_SYSTEMS[system]
    files = [str(_kernel(k)) for k in spec["kernels"] if _kernel(k).is_file()]
    for f in files:
        core.spice.furnsh(f)
    _reassert_de430()
    digit = spec["digit"]
    coverage: dict[int, list[float]] = {}
    sources = files or [str(core.SPICE_KERNELS[1])]
    for f in sources:
        ids = core.spice.spkobj(f, core.spice.cell_int(4000))
        for body in ids:
            is_moon = (100 * digit < body < 100 * digit + 99) or (digit * 10000 + 5000 < body < digit * 10000 + 6000)
            if not is_moon:
                continue
            cov = core.spice.spkcov(f, body, core.spice.cell_double(4000))
            n = core.spice.wncard(cov)
            if n == 0:
                continue
            lo, hi = core.spice.wnfetd(cov, 0)[0], core.spice.wnfetd(cov, n - 1)[1]
            cur = coverage.setdefault(body, [lo, hi])
            cur[0], cur[1] = min(cur[0], lo), max(cur[1], hi)
    catalog = []
    for body in sorted(coverage):
        lo, hi = coverage[body]
        catalog.append({
            "naif": body, "name": _name(system, body), "et": (lo, hi),
            "major": body in MAJOR.get(system, []), "radiusKm": RADII.get(body),
        })
    _CATALOG[system] = catalog
    _LOADED.add(system)
    return catalog


def _to_ecliptic(vec) -> tuple[float, float, float]:
    x, y, z = vec
    c, s = math.cos(core.OBLIQUITY), math.sin(core.OBLIQUITY)
    return (x, c * y + s * z, -s * y + c * z)


def _pole_ecliptic(system: str) -> tuple[float, float, float]:
    ra, dec = (math.radians(v) for v in MOON_SYSTEMS[system]["pole"])
    return _to_ecliptic((math.cos(dec) * math.cos(ra), math.cos(dec) * math.sin(ra), math.sin(dec)))


def _parse_epoch(epoch: str | None) -> datetime:
    if not epoch:
        return datetime.now(timezone.utc)
    date = datetime.fromisoformat(epoch.replace("Z", "+00:00"))
    if date.tzinfo is None:
        date = date.replace(tzinfo=timezone.utc)
    return date.astimezone(timezone.utc)


def _elements(system: str, pos, vel, et: float) -> dict:
    """Osculating planet-centred elements (J2000 ecliptic) plus classification."""
    spec = MOON_SYSTEMS[system]
    mu = spec["gm"]
    rp, ecc, inc, node, argp, m0, _t0, _mu = core.spice.oscelt(list(pos) + list(vel), et, mu)[:8]
    hx = pos[1] * vel[2] - pos[2] * vel[1]
    hy = pos[2] * vel[0] - pos[0] * vel[2]
    hz = pos[0] * vel[1] - pos[1] * vel[0]
    hn = math.sqrt(hx * hx + hy * hy + hz * hz) or 1.0
    px, py, pz = _pole_ecliptic(system)
    inc_eq = math.degrees(math.acos(max(-1.0, min(1.0, (hx * px + hy * py + hz * pz) / hn))))
    out = {"e": round(ecc, 6), "iDeg": round(math.degrees(inc), 4), "nodeDeg": round(math.degrees(node), 4),
           "argpDeg": round(math.degrees(argp), 4), "m0Deg": round(math.degrees(m0), 4),
           "incEquatorDeg": round(inc_eq, 2)}
    if ecc < 1:
        a = rp / (1 - ecc)
        out["aKm"] = round(a, 1)
        out["periodDays"] = round(2 * math.pi * math.sqrt(a ** 3 / mu) / 86400, 5)
        out["group"] = "irregular" if a > 60 * spec["radius"] else "regular"
    else:
        out["aKm"] = None
        out["periodDays"] = None
        out["group"] = "unbound"
    # Regular moons: sense relative to the planet's equator. Irregular moons are
    # conventionally classed against the ecliptic (their Laplace plane is near it).
    out["retrograde"] = (inc_eq if out["group"] == "regular" else math.degrees(inc)) > 90
    return out


def moon_states(epoch: str | None, systems: list[str] | None = None, *, everything: bool = False,
                elements: bool = False) -> dict:
    """Planet-centred J2000-ecliptic state vectors (km, km/s).

    By default only the scene's major moons; ``everything=True`` returns every
    moon in the kernels (irregular swarms included); ``elements=True`` adds
    osculating elements, inclination to the planet's equator and a
    regular/irregular, prograde/retrograde classification.
    """
    if core.spice is None:
        raise ValueError("The SPICE runtime is unavailable; moon ephemerides need spiceypy.")
    date = _parse_epoch(epoch)
    wanted = [s for s in (systems or available_systems()) if s in MOON_SYSTEMS]
    result: dict[str, dict] = {}
    skipped: dict[str, str] = {}
    with core.SPICE_LOCK:
        core._ensure_spice_loaded()
        et = core.spice.utc2et(date.strftime("%Y-%m-%dT%H:%M:%S"))
        for system in wanted:
            spec = MOON_SYSTEMS[system]
            catalog = _ensure_loaded(system)
            moons = []
            outside = 0
            for entry in catalog:
                if not (everything or entry["major"]):
                    continue
                lo, hi = entry["et"]
                if not lo <= et <= hi:
                    outside += 1
                    continue
                try:
                    state, _lt = core.spice.spkez(entry["naif"], et, "J2000", "NONE", spec["center"])
                except core.spice.utils.exceptions.SpiceyError as exc:  # gap inside the span
                    skipped[f"{system}/{entry['naif']}"] = str(exc).splitlines()[0][:120]
                    continue
                pos = _to_ecliptic(state[:3])
                vel = _to_ecliptic(state[3:])
                dist = math.sqrt(sum(v * v for v in pos))
                speed = math.sqrt(sum(v * v for v in vel))
                item = {
                    "id": entry["name"].lower().replace(" ", "-"),
                    "naif": entry["naif"],
                    "name": entry["name"],
                    "major": entry["major"],
                    "radiusKm": entry["radiusKm"],
                    "positionKm": [round(v, 3) for v in pos],
                    "velocityKmS": [round(v, 6) for v in vel],
                    "distanceKm": round(dist, 1),
                    "speedKmS": round(speed, 4),
                }
                if elements:
                    item["elements"] = _elements(system, pos, vel, et)
                moons.append(item)
            if outside:
                skipped[system] = f"{outside} moon(s) outside kernel coverage at this epoch"
            result[system] = {
                "center": spec["center"],
                "planetRadiusKm": spec["radius"],
                "gm": spec["gm"],
                "poleEcliptic": [round(v, 6) for v in _pole_ecliptic(system)],
                "kernels": [k.rsplit("/", 1)[-1] for k in spec["kernels"]] or ["de430.bsp"],
                "moonCount": len(catalog),
                "moons": moons,
            }
    return {
        "epoch": date.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "frame": "J2000 ecliptic, planet-centred",
        "units": {"position": "km", "velocity": "km/s"},
        "model": "JPL satellite SPK kernels via NAIF SPICE",
        "systems": result,
        "skipped": skipped,
    }


def catalog_summary() -> dict:
    """Moon counts per system (loads kernels; used by the info endpoint lazily)."""
    with core.SPICE_LOCK:
        return {s: len(_ensure_loaded(s)) for s in available_systems()}
