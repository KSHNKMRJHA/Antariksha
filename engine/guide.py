"""The mission guide: each step of a mission as seen from the body that matters in it, in kilometres.

The atlas draws planets far larger than they are, so a path that ends at the Moon or Mars disappears in
their globes. Here every step has its own centre and true distances. The craft's positions are the raw rows
of JPL Horizons, or the mission's own SPICE kernels read closely enough for each turn; nothing is smoothed.
The planets and the Moon come from DE430, small bodies from their Horizons tables. The steps and their texts
are in mission_steps.py.
"""

from __future__ import annotations

import math
from functools import lru_cache

import numpy as np

import atlas_core as core
import missions
import smallbodies
from mission_steps import STEPS

KM = missions.KM_PER_AU
DAY = 86400.0
MU_RATIO = 3.0404e-6      # mass of Earth and Moon against the Sun: L1 and L2 lie at about (MU_RATIO / 3) ** (1/3) of the distance

# name, SPICE target, mean radius in km, days for one turn round its parent, parent
BODIES = {
    "sun": ("Sun", "SUN", 695700, None, None),
    "mercury": ("Mercury", "MERCURY", 2439.7, 87.97, "sun"),
    "venus": ("Venus", "VENUS", 6051.8, 224.7, "sun"),
    "earth": ("Earth", "EARTH", 6371.0, 365.26, "sun"),
    "moon": ("Moon", "MOON", 1737.4, 27.32, "earth"),
    "mars": ("Mars", "MARS BARYCENTER", 3389.5, 686.98, "sun"),
    "jupiter": ("Jupiter", "JUPITER BARYCENTER", 69911, 4332.6, "sun"),
    "saturn": ("Saturn", "SATURN BARYCENTER", 58232, 10759.2, "sun"),
    "uranus": ("Uranus", "URANUS BARYCENTER", 25362, 30688.5, "sun"),
    "neptune": ("Neptune", "NEPTUNE BARYCENTER", 24622, 60182, "sun"),
    "pluto": ("Pluto", "PLUTO BARYCENTER", 1188.3, 90560, "sun"),
    "ceres": ("Ceres", None, 469.7, 1681, "sun"),
    "vesta": ("Vesta", None, 262.7, 1325.8, "sun"),
    "ryugu": ("Ryugu", None, 0.45, 473.9, "sun"),
    "torifune": ("Torifune", None, 0.23, None, "sun"),
    "bennu": ("Bennu", None, 0.245, 436.6, "sun"),
    "didymos": ("Didymos", None, 0.38, 769.0, "sun"),
    "churyumov": ("Comet 67P", None, 2.0, 2354.0, "sun"),
    "arrokoth": ("Arrokoth", None, 9.0, None, "sun"),
    "phobos": ("Phobos", None, 11.1, 0.3189, "mars"),
    "l1": ("L1, an empty point", None, 0.0, None, "earth"),
    "l2": ("L2, an empty point", None, 0.0, None, "earth"),
}


def _ecl_rows(vectors) -> np.ndarray:
    return np.asarray(vectors, dtype=float).reshape(-1, 3)


def _table_at(stem: str, times: np.ndarray) -> np.ndarray:
    """Position in a Horizons table: the cubic through the four rows around each time; NaN outside the table."""
    rows = np.array(missions._horizons(stem))
    out = np.full((len(times), 3), np.nan)
    if len(rows) < 4:
        return out
    t, xyz = rows[:, 0], rows[:, 1:4] * KM
    inside = (times >= t[0]) & (times <= t[-1])
    i = np.clip(np.searchsorted(t, times[inside]) - 2, 0, len(t) - 4)
    total = 0.0
    for a in range(4):
        weight = 1.0
        for b in range(4):
            if a != b:
                weight = weight * (times[inside] - t[i + b]) / (t[i + a] - t[i + b])
        total = total + weight[:, None] * xyz[i + a]
    out[inside] = total
    return out


def _body(body: str, times: np.ndarray, center: str) -> np.ndarray:
    """Positions of a body seen from a centre (km, ecliptic of J2000). The caller holds SPICE_LOCK."""
    if body == center:
        return np.zeros((len(times), 3))
    if body == "l2":
        r = (MU_RATIO / 3) ** (1 / 3)
        return _body("sun", times, "earth") * -r * (1 + r / 3) - (0 if center == "earth" else _body(center, times, "earth"))
    if body == "l1":
        sun = _body("sun", times, "earth")
        return sun * (MU_RATIO / 3) ** (1 / 3) - (0 if center == "earth" else _body(center, times, "earth"))
    target = BODIES[body][1]
    if target:
        return _ecl_rows(core.spice.spkpos(target, times, "ECLIPJ2000", "NONE", BODIES[center][1])[0])
    if body in ("ceres", "vesta"):
        at = [smallbodies.position(body, 2451545.0 + t / DAY - smallbodies.TDB_MINUS_UTC) for t in times]
        helio = np.array([p or (np.nan,) * 3 for p in at]) * KM
    else:
        helio = _table_at("didymos" if body == "didymos" else f"target-{body}", times)
    return helio - _body(center, times, "sun")


def _craft(mission_id: str, start: float, end: float, center: str) -> np.ndarray:
    """Rows of et, x, y, z (km from the centre) from start to end. The caller holds SPICE_LOCK."""
    mission = missions.MISSIONS[mission_id]
    parts = []
    windows = []
    if mission["naif"] is not None and missions._kernels_for(mission):
        for a, b in missions._coverage(missions._kernels_for(mission), mission["naif"]):
            a, b = max(a, start), min(b, end)
            if b <= a:
                continue
            rows, t = [], a
            shortest = (b - a) / 12000
            while True:
                try:
                    state, _ = core.spice.spkezr(str(mission["naif"]), t, "ECLIPJ2000", "NONE", BODIES[center][1])
                except core.spice.utils.exceptions.SpiceyError:
                    state = None
                if state is not None:
                    rows.append([t, *state[:3]])
                    # one or two degrees of the way round the centre at a time
                    step = 0.025 * math.dist(state[:3], (0, 0, 0)) / max(1e-6, math.dist(state[3:], (0, 0, 0)))
                else:
                    step = shortest
                if t >= b:
                    break
                t = min(b, t + min(max(step, shortest), (b - a) / 200))
            if rows:
                parts.append(np.array(rows))
                windows.append((rows[0][0], rows[-1][0]))   # a kernel can cover less than it claims
    if mission.get("hrz"):
        rows = np.array(missions._horizons(mission["hrz"]))
        if len(rows):
            t = rows[:, 0]
            near = rows[max(0, np.searchsorted(t, start) - 1):np.searchsorted(t, end, side="right") + 1]
            own = "earth" if mission.get("center") == "EARTH" else "sun"
            if len(near) > 1:
                # the two ends of the step lie between rows: on the straight line that the atlas draws too
                t = near[:, 0]
                ends = [v for v in (start, end) if t[0] < v < t[-1]]
                times = np.concatenate([t[(t >= start) & (t <= end)], ends])
                times = np.unique(times)
                times = times[[not any(a <= v <= b for a, b in windows) for v in times]]
                xyz = np.stack([np.interp(times, near[:, 0], near[:, k]) for k in (1, 2, 3)], axis=1) * KM
                if len(times):
                    seen = xyz if own == center else xyz - _body(center, times, own)
                    parts.append(np.column_stack([times, seen]))
    parts = [p for p in parts if len(p)]
    if not parts:
        return np.empty((0, 4))
    rows = np.concatenate(parts)
    return rows[np.argsort(rows[:, 0], kind="stable")]


def _spin(times: np.ndarray, xyz: np.ndarray) -> np.ndarray:
    """Turned about the ecliptic pole so that the Sun, seen from Earth, always lies towards -x."""
    sun = _body("sun", times, "earth")
    a = math.pi - np.arctan2(sun[:, 1], sun[:, 0])
    c, s = np.cos(a), np.sin(a)
    return np.column_stack([c * xyz[:, 0] - s * xyz[:, 1], s * xyz[:, 0] + c * xyz[:, 1], xyz[:, 2]])


def _pack(rows: np.ndarray) -> list:
    """Whole kilometres far out, metres close by: finer than the source knows them."""
    reach = np.nanmax(np.abs(rows[:, 1:])) if len(rows) else 0
    digits = 3 if reach < 1e5 else 1 if reach < 1e7 else 0
    return [[round(float(r[0]), 1)] + [round(float(v), digits) for v in r[1:]] for r in rows if np.isfinite(r).all()]


def _track(body: str, center: str, start: float, end: float, spin: bool) -> list:
    period = BODIES[body][3] or 400
    if BODIES[center][4] == "sun" and body == "sun":
        period = BODIES[center][3]
    n = int(min(1600, max(8, 90 * (end - start) / (period * DAY)))) + 1
    times = np.linspace(start, end, n)
    xyz = _body(body, times, center)
    return _pack(np.column_stack([times, _spin(times, xyz) if spin else xyz]))


def _light(center: str, et: float, spin: bool) -> list | None:
    """Direction from the centre to the Sun."""
    if center == "sun":
        return None
    way = [-1.0, 0.0, 0.0] if spin else _body("sun", np.array([et]), center)[0]
    return [round(float(v), 4) for v in way / np.linalg.norm(way)]


def _ring(body: str, center: str, start: float, end: float) -> list | None:
    """One turn of a body round its parent, for the thin line of its orbit."""
    period, parent = BODIES[body][3], BODIES[body][4]
    if not period or parent != center:
        return None
    turn = period * DAY
    first = min(max((start + end - turn) / 2, core.spice.str2et("1850-01-01")), core.spice.str2et("2149-01-01") - turn)
    if BODIES[body][1] is None and body not in ("ceres", "vesta"):
        rows = missions._horizons("didymos" if body == "didymos" else f"target-{body}")
        if not rows:
            return None
        first = max(rows[0][0], min(first, rows[-1][0] - turn))
    times = np.linspace(first, first + turn, 181)
    return [p[1:] for p in _pack(np.column_stack([times, _body(body, times, center)]))]


@lru_cache(maxsize=24)
def guide(mission_id: str) -> dict | None:
    """Everything the guide draws for one mission, or None when it has no steps or no path here."""
    mission, steps = missions.MISSIONS.get(mission_id), STEPS.get(mission_id)
    if not mission or not steps or core.spice is None:
        return None
    out, used = [], set()
    # read first: _horizons takes the lock itself when it opens a table
    if mission.get("hrz"):
        missions._horizons(mission["hrz"])
    for step in steps:
        for body in (step[1], step[4].get("to"), step[4].get("with"), *step[4].get("show", ())):
            if body in BODIES and BODIES[body][1] is None and body not in ("l1", "l2", "ceres", "vesta"):
                missions._horizons("didymos" if body == "didymos" else f"target-{body}")
    with core.SPICE_LOCK:
        missions._ensure_loaded()
        starts = [core.spice.str2et(s[0]) for s in steps]
        for i, (_, around, title, text, more) in enumerate(steps):
            start = starts[i]
            end = core.spice.str2et(more["until"]) if "until" in more else starts[i + 1] if i + 1 < len(steps) else math.inf
            spin = around == "sunline"
            center = "earth" if spin else around
            rows = _craft(mission_id, start, min(end, core.spice.str2et("2149-12-01")), center)
            gaps = missions._gaps(mission_id)
            rows = rows[[not any(a < t < b for a, b in gaps) for t in rows[:, 0]]] if gaps and len(rows) else rows
            if len(rows) < 2:
                continue
            start, end = float(rows[0, 0]), float(rows[-1, 0])
            if spin:
                rows[:, 1:] = _spin(rows[:, 0], rows[:, 1:])
            reach = float(np.linalg.norm(rows[:, 1:], axis=1).max())
            points = np.array(missions._thin([tuple(r) for r in rows], 6000, max(0.02, reach / 20000)))
            others = {"sun": ["sun"], "earth": ["moon"], "moon": ["earth"]}.get(center, [])
            others = ["sun", "moon", "l2" if more.get("to") == "l2" else "l1"] if spin else others
            other = more.get("to") or more.get("with")
            if center == "sun" and reach < 3e9:
                others = ["earth"]      # where people are, and mostly where the trip began
            show = list(dict.fromkeys([center, *others, *([other] if other else []), *more.get("show", ())]))
            used.update(show)
            out.append({
                "index": i, "start": start, "end": end, "from": core.spice.et2utc(start, "ISOC", 0) + "Z", "until": core.spice.et2utc(end, "ISOC", 0) + "Z",
                "around": center, "spin": spin, "title": title, "text": text, "to": other, "goal": "to" in more, "plan": bool(more.get("plan")), "near": bool(more.get("near")),
                "light": _light(center, (start + end) / 2, spin),
                "points": _pack(points),
                "gaps": [g for g in gaps if g[1] > start and g[0] < end],
                "tracks": {b: _track(b, center, start, end, spin) for b in show if b != center},
                "rings": {} if spin else {b: ring for b in show if b != center and (ring := _ring(b, center, start, end))},
            })
    if not out:
        return None
    return {
        "id": mission_id, "name": mission["name"], "agency": mission.get("agency"), "color": mission["color"], "steps": out,
        "bodies": {b: {"name": BODIES[b][0], "radius": BODIES[b][2]} for b in used},
        "source": "JPL Horizons, positions as JPL gives them" if not missions._kernels_for(mission) else "the mission's own SPICE files",
    }


def step_list(mission_id: str) -> list[dict]:
    """Title and date of each step, for the mission's card."""
    return [{"date": s[0] + "Z", "title": s[2]} for s in STEPS.get(mission_id, [])]
