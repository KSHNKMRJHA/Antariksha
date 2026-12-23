"""Ceres, Vesta, the far dwarf planets and Halley's Comet on JPL's own paths.

``data/horizons/body-<name>-1.txt.gz`` hold the raw answers of JPL Horizons (tools/fetch_horizons.py):
position and speed from December 1849 to March 2150. Between two rows the path is a cubic curve through
both positions with both speeds. Before 1849 the first row is carried on as a two-body orbit.
"""

from __future__ import annotations

import gzip
import math
from functools import lru_cache
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1] / "data" / "horizons"
KM_PER_AU = 149597870.7
GM_SUN = 1.32712440018e11  # km^3/s^2
DAY = 86400.0
TDB_MINUS_UTC = 69.184 / DAY
SOURCE = "JPL Horizons path (planets and largest asteroids included)"


@lru_cache(maxsize=None)
def _table(name: str) -> np.ndarray | None:
    """Rows of JD (TDB), x, y, z in km and vx, vy, vz in km/s; None when the file is missing or damaged."""
    try:
        text = gzip.decompress((ROOT / f"body-{name}-1.txt.gz").read_bytes()).decode("utf-8")
        lines = text.partition("$$SOE")[2].partition("$$EOE")[0].strip().splitlines()
        rows = np.array([[float(v) for i, v in enumerate(line.split(",")[:8]) if i != 1] for line in lines])
        return rows if rows.shape[0] > 1 and rows.shape[1] == 7 else None
    except (OSError, EOFError, ValueError, IndexError):
        return None


def _elements(row: np.ndarray) -> dict:
    """Two-body orbit through one row, in the form of data/orbital_elements.json."""
    r, v = row[1:4], row[4:7]
    dist = np.linalg.norm(r)
    h = np.cross(r, v)
    ecc = np.cross(v, h) / GM_SUN - r / dist
    e = float(np.linalg.norm(ecc))
    a = 1.0 / (2.0 / dist - v @ v / GM_SUN)
    node = math.atan2(h[0], -h[1])
    towards_node = np.array([math.cos(node), math.sin(node), 0.0])
    across = np.cross(h / np.linalg.norm(h), towards_node)
    argument = math.atan2(ecc @ across, ecc @ towards_node)
    eccentric = math.atan2((r @ v) / math.sqrt(GM_SUN * a), 1.0 - dist / a)
    return {
        "epoch_jd_tdb": float(row[0]),
        "a_au": float(a / KM_PER_AU),
        "e": e,
        "i_deg": math.degrees(math.acos(h[2] / np.linalg.norm(h))),
        "node_deg": math.degrees(node) % 360.0,
        "argument_perihelion_deg": math.degrees(argument) % 360.0,
        "mean_anomaly_deg": math.degrees(eccentric - e * math.sin(eccentric)) % 360.0,
    }


def state(name: str, jd_utc: float) -> np.ndarray | None:
    """JD (TDB), position in km and speed in km/s; None outside the table."""
    rows = _table(name)
    jd = jd_utc + TDB_MINUS_UTC
    if rows is None or not rows[0, 0] <= jd <= rows[-1, 0]:
        return None
    k = min(int(np.searchsorted(rows[:, 0], jd, side="right")) - 1, len(rows) - 2)
    a, b = rows[k], rows[k + 1]
    h = (b[0] - a[0]) * DAY
    s = (jd - a[0]) / (b[0] - a[0])
    p0, v0, p1, v1 = a[1:4], a[4:7] * h, b[1:4], b[4:7] * h
    c2, c3 = 3 * (p1 - p0) - 2 * v0 - v1, 2 * (p0 - p1) + v0 + v1
    return np.concatenate(([jd], p0 + s * (v0 + s * (c2 + s * c3)), (v0 + s * (2 * c2 + 3 * s * c3)) / h))


def position(name: str, jd_utc: float) -> tuple[float, float, float] | None:
    """Heliocentric ecliptic J2000 position in AU, or None outside the table."""
    row = state(name, jd_utc)
    return None if row is None else tuple(float(v) for v in row[1:4] / KM_PER_AU)


def elements(name: str, jd_utc: float) -> dict | None:
    """The orbit at this moment; outside the table the orbit at its nearer end. None without a table."""
    rows = _table(name)
    if rows is None:
        return None
    row = state(name, jd_utc)
    if row is None:
        row = rows[0] if jd_utc < rows[0, 0] else rows[-1]
    return _elements(row)
