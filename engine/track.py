"""Positions of the Solar System at many moments in one answer.

The window moves the planets smoothly by drawing between these samples, so that a
playing clock or a drag along the timeline needs no request for every picture.
Same sources as /api/positions: DE430 through SPICE, JPL Horizons tables, or the
Kepler formulas when those are chosen or missing.
"""
from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone

import atlas_core as core

MAX_SAMPLES = 240
UNIX = datetime(1970, 1, 1, tzinfo=timezone.utc)


def _range(spice: bool) -> tuple[datetime, datetime]:
    first, last = (1850, 2150) if spice else (1800, 2050)
    return datetime(first, 1, 1, tzinfo=timezone.utc), datetime(last, 12, 31, tzinfo=timezone.utc)


def track(start_ms: float, step_s: float, count: int, model: str = "spice") -> dict:
    """Heliocentric ecliptic AU of every body at start, start + step, …"""
    if not (math.isfinite(start_ms) and math.isfinite(step_s)):
        raise ValueError("Give the start and the step as numbers.")
    count = max(1, min(MAX_SAMPLES, count))
    spice = model == "spice" and core._spice_ready()
    first, last = _range(spice)
    ends = [start_ms / 1000, start_ms / 1000 + step_s * (count - 1)]
    if max(ends) < (first - UNIX).total_seconds() or min(ends) > (last - UNIX).total_seconds():
        raise ValueError(f"These positions are known from {first.year} to {last.year} only.")
    dates = [min(last, max(first, UNIX + timedelta(milliseconds=start_ms, seconds=step_s * i))) for i in range(count)]
    if not spice:
        rows = [core.positions_for(d.strftime("%Y-%m-%d %H:%M"))["positions"] for d in dates]
        ids = [p["id"] for p in rows[0]]
        samples = [[v for p in row for v in (p["x"], p["y"], p["z"])] for row in rows]
    else:
        small = [b for b in core.ORBIT_DATA["small_bodies"] if b not in core.SPICE_TARGETS]
        ids = ["sun", *core.SPICE_TARGETS, *small]
        samples = []
        with core.SPICE_LOCK:
            core._ensure_spice_loaded()
            for d in dates:
                et = core.spice.utc2et(d.strftime("%Y-%m-%dT%H:%M:%S.%f"))
                row = [0.0, 0.0, 0.0]
                for target in core.SPICE_TARGETS.values():
                    row.extend(core._spice_body_ecliptic(target, et))
                jd = core.julian_date(d)
                for body in small:
                    row.extend(core.small_body(body, jd)[0])
                samples.append([round(v, 9) for v in row])
    return {
        "ids": ids,
        "times": [(d - UNIX).total_seconds() * 1000 for d in dates],
        "samples": samples,
        "model": "spice" if spice else "kepler",
    }
