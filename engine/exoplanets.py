"""Measured orbits of the planets of other stars.

Raw file: data/exoplanets/systems-exoplanetarchive.xml.gz, unchanged, from the Open Exoplanet Catalogue (MIT
licence), which takes its numbers from the NASA Exoplanet Archive. Names are compared without blanks and marks,
because the star catalogue of the Studio writes some of them in another way.
"""
from __future__ import annotations

import gzip
import re
import xml.etree.ElementTree as ElementTree
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "data" / "exoplanets"
SOURCE = "NASA Exoplanet Archive, through the Open Exoplanet Catalogue"
JUPITER_IN_EARTHS = 11.209  # radius


def key(name: str) -> str:
    return re.sub(r"[^a-z0-9+]", "", str(name).casefold())


def _number(node, tag: str) -> float | None:
    try:
        value = float(node.findtext(tag) or "")
    except ValueError:
        return None
    return value if value == value and abs(value) < 1e12 else None


def _planet(node, mass: float | None) -> dict:
    size = node.find("radius")
    radius, period, far = _number(node, "radius"), _number(node, "period"), _number(node, "semimajoraxis")
    worked_out = False
    if not far and period and mass:  # Kepler's third law
        far, worked_out = (mass * (period / 365.25) ** 2) ** (1 / 3), True
    year = node.findtext("discoveryyear") or ""
    return {
        "name": node.findtext("name") or "",
        "au": round(far, 5) if far else None,
        "auWorkedOut": worked_out,
        "periodDays": period,
        "eccentricity": min(0.97, max(0.0, _number(node, "eccentricity") or 0.0)),
        "periastron": _number(node, "periastron"),
        "earthRadii": round(radius * JUPITER_IN_EARTHS, 2) if radius else None,
        # the archive works a size out from the weight where nobody has measured one; only a measured one has an error
        "sizeMeasured": bool(radius and size is not None and size.get("errorplus")),
        "found": int(year) if year.isdigit() else None,
    }


@lru_cache(maxsize=1)
def systems() -> dict[str, dict]:
    path = ROOT / "systems-exoplanetarchive.xml.gz"
    if not path.is_file():
        return {}
    out: dict[str, dict] = {}
    for system in ElementTree.fromstring(gzip.decompress(path.read_bytes())).iter("system"):
        for star in system.iter("star"):
            found = star.findall("planet")
            if not found:
                continue
            mass = _number(star, "mass")
            planets = [_planet(p, mass) for p in found]
            planets.sort(key=lambda p: p["au"] or 1e9)
            entry = {
                "name": star.findtext("name") or system.findtext("name") or "",
                "star": {"temperature": _number(star, "temperature"), "radius": _number(star, "radius"), "mass": mass},
                "planets": planets,
                "source": SOURCE,
            }
            for name in [n.text for n in star.findall("name")] + [n.text for n in system.findall("name")]:
                if name:
                    out.setdefault(key(name), entry)
    return out


def system(name: str) -> dict:
    """The planets of one star, the nearest to it first. An empty list: nothing is known about this name."""
    return systems().get(key(name)) or {"name": name, "star": {}, "planets": [], "source": SOURCE}
