"""Plans of Tara: flights between worlds, and explorations with a few stops.

A flight is worked out here, not by the language model. For every day of departure and every length of the flight the
path that joins the two worlds is found (Lambert's problem, one way round the Sun), and the pair that needs the least
change of speed wins. The worlds move on JPL's approximate orbits, so a date is right to a few days: good for learning
and planning, not for a real launch.
"""
from __future__ import annotations

import json
import math
from datetime import date, timedelta

import tara_memory
from tara_find import fold

MU = 1.32712440018e11                                  # Sun, km³/s²
AU, DAY = 149597870.7, 86400.0
# id: name, gravity km³/s², radius km, height of the parking orbit km, days of one trip round the Sun
WORLDS = {
    "mercury": ("Mercury", 22031.9, 2439.7, 300, 87.97), "venus": ("Venus", 324858.6, 6051.8, 300, 224.70),
    "earth": ("Earth", 398600.4, 6378.1, 300, 365.26), "mars": ("Mars", 42828.4, 3389.5, 300, 686.98),
    "jupiter": ("Jupiter", 126712764.1, 69911.0, 200000, 4332.59), "saturn": ("Saturn", 37940584.8, 58232.0, 200000, 10759.22),
    "uranus": ("Uranus", 5794556.4, 25362.0, 50000, 30688.5), "neptune": ("Neptune", 6836527.1, 24622.0, 50000, 60182.0),
}
MOST_LEGS, STAY = 4, 30
_data = None
_orbits: dict = {}


def configure(data_root) -> None:
    global _data
    _data = data_root
    _orbits.clear()


def _jd(day: date) -> float:
    return day.toordinal() + 1721424.5


def place(world: str, jd: float) -> tuple[float, float, float]:
    """Place around the Sun in km, on the plane of the Earth's orbit (J2000)."""
    if not _orbits:
        _orbits.update(json.loads((_data / "orbital_elements.json").read_text("utf-8"))["planets"])
    o = _orbits["earth_moon_barycenter" if world == "earth" else world]
    c = (jd - 2451545.0) / 36525.0
    a, e, i, long, peri, node = (o[k] + o["rates"][k] * c for k in ("a", "e", "i", "L", "peri", "node"))
    m = math.radians((long - peri + 180) % 360 - 180)
    x = m + e * math.sin(m)
    for _ in range(12):
        step = (x - e * math.sin(x) - m) / (1 - e * math.cos(x))
        x -= step
        if abs(step) < 1e-11:
            break
    u, v = a * (math.cos(x) - e), a * math.sqrt(1 - e * e) * math.sin(x)
    w, n, i = math.radians(peri - node), math.radians(node), math.radians(i)
    cw, sw, cn, sn, ci, si = math.cos(w), math.sin(w), math.cos(n), math.sin(n), math.cos(i), math.sin(i)
    return (AU * ((cw * cn - sw * sn * ci) * u + (-sw * cn - cw * sn * ci) * v),
            AU * ((cw * sn + sw * cn * ci) * u + (-sw * sn + cw * cn * ci) * v), AU * (sw * si * u + cw * si * v))


def _speed(world: str, jd: float) -> tuple[float, ...]:
    a, b = place(world, jd - 0.5), place(world, jd + 0.5)
    return tuple((q - p) / DAY for p, q in zip(a, b))


def lambert(r1, r2, seconds: float):
    """The speeds at both ends of the path from r1 to r2 in this time, the way the planets go round. None if there is none."""
    d1, d2 = math.dist(r1, (0, 0, 0)), math.dist(r2, (0, 0, 0))
    turn = math.acos(max(-1, min(1, sum(p * q for p, q in zip(r1, r2)) / d1 / d2)))
    if r1[0] * r2[1] - r1[1] * r2[0] < 0:
        turn = 2 * math.pi - turn
    if abs(math.sin(turn)) < 0.02:                     # exactly opposite: the plane of the path is not defined
        return None
    k = math.sin(turn) * math.sqrt(d1 * d2 / (1 - math.cos(turn)))
    low, high, z = -4 * math.pi ** 2, 4 * math.pi ** 2 * 0.999, 0.0
    for _ in range(60):
        if z > 1e-6:
            s = math.sqrt(z)
            c2, c3 = (1 - math.cos(s)) / z, (s - math.sin(s)) / s ** 3
        elif z < -1e-6:
            s = math.sqrt(-z)
            c2, c3 = (1 - math.cosh(s)) / z, (math.sinh(s) - s) / s ** 3
        else:
            c2, c3 = 0.5, 1 / 6
        y = d1 + d2 + k * (z * c3 - 1) / math.sqrt(c2)
        t = -1.0 if y < 0 else ((y / c2) ** 1.5 * c3 + k * math.sqrt(y)) / math.sqrt(MU)
        if abs(t - seconds) < 1e-5 * seconds:
            break
        low, high = (z, high) if t < seconds else (low, z)
        z = (low + high) / 2
    else:
        return None
    f, g, h = 1 - y / d1, k * math.sqrt(y / MU), 1 - y / d2
    return tuple((q - f * p) / g for p, q in zip(r1, r2)), tuple((h * q - p) / g for p, q in zip(r1, r2))


def _burn(world: str, fast: float) -> float:
    """Change of speed between a round orbit near the world and leaving it with ``fast`` km/s to spare."""
    _, mu, radius, height, _ = WORLDS[world]
    r = radius + height
    return math.sqrt(fast ** 2 + 2 * mu / r) - math.sqrt(mu / r)


def _try(a: str, b: str, start: float, days: float, kept: dict) -> tuple | None:
    def at(w: str, jd: float):
        if (w, jd) not in kept:
            kept[w, jd] = (place(w, jd), _speed(w, jd))
        return kept[w, jd]
    (p, vp), (q, vq) = at(a, start), at(b, start + days)
    if not (path := lambert(p, q, days * DAY)):
        return None
    out, into = math.dist(path[0], vp), math.dist(path[1], vq)
    return _burn(a, out) + _burn(b, into), out, into, start, days, p, path[0]


def leg(a: str, b: str, after: date, quick: bool = False) -> dict:
    """The best flight from a to b that leaves after this day, within one round of the two worlds."""
    ta, tb = WORLDS[a][4], WORLDS[b][4]
    again = 1 / abs(1 / ta - 1 / tb)                   # days until both stand in the same way again
    ra, rb = (t ** (2 / 3) for t in (ta, tb))
    half = 0.5 * ((ra + rb) / 2) ** 1.5                # the slow way: half an ellipse that touches both orbits
    lengths = [half * f for f in ((0.35, 0.45, 0.55, 0.65) if quick else (0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2, 1.35, 1.5))]
    first, kept = _jd(after), {}
    span = min(again * 1.05, 900)
    grid = [r for s in range(0, 91) for n in lengths if (r := _try(a, b, first + round(span * s / 90), round(n), kept))]
    cost = lambda r: r[0]
    if not grid:
        raise ValueError("I found no path between these worlds.")
    best = min(grid, key=cost)
    step, stretch = span / 90, half * 0.06
    while step > 0.6 or stretch > 0.6:                 # look closer around the best one
        near = [r for i in (-1, 0, 1) for j in (-1, 0, 1) if (d := best[3] + round(i * step)) >= first and (n := round(best[4] + j * stretch)) > 5 and (not quick or n <= lengths[-1]) and (r := _try(a, b, d, n, kept))]
        better = min([best, *near], key=cost)
        if better is best or better[3:5] == best[3:5]:
            step, stretch = step / 2, stretch / 2
        best = better
    total, out, into, start, days, p, v = best
    go = date.fromordinal(round(start - 1721424.5))
    return {"from": a, "to": b, "leave": go.isoformat(), "arrive": (go + timedelta(days=int(days))).isoformat(), "days": int(days),
            "out": round(_burn(a, out), 2), "in": round(_burn(b, into), 2), "path": _points(p, v, days),
            "far": round(math.dist(place(b, start + days), place("earth", start + days)) / AU, 3) if b != "earth" else 0}


def _points(p, v, days: float, many: int = 90) -> list:
    """The path itself, in AU: a plain two-body orbit, a point for each part of the time."""
    out, r0 = [], math.dist(p, (0, 0, 0))
    vr, alpha = sum(a * b for a, b in zip(p, v)) / r0, 2 / r0 - sum(x * x for x in v) / MU
    x = 0.0
    for n in range(many + 1):
        t = days * DAY * n / many
        if n:
            x += math.sqrt(MU) * days * DAY / many / math.dist(q, (0, 0, 0))
        for _ in range(40):
            z = alpha * x * x
            if z > 1e-9:
                s = math.sqrt(z); c2, c3 = (1 - math.cos(s)) / z, (s - math.sin(s)) / s ** 3
            elif z < -1e-9:
                s = math.sqrt(-z); c2, c3 = (1 - math.cosh(s)) / z, (math.sinh(s) - s) / s ** 3
            else:
                c2, c3 = 0.5, 1 / 6
            far = r0 * vr / math.sqrt(MU) * x * (1 - z * c3) + (1 - alpha * r0) * x * x * c2 + r0
            miss = r0 * vr / math.sqrt(MU) * x * x * c2 + (1 - alpha * r0) * x ** 3 * c3 + r0 * x - math.sqrt(MU) * t
            x -= miss / far
            if abs(miss / far) < 1e-7 * (1 + abs(x)):
                break
        z = alpha * x * x
        s = math.sqrt(abs(z)) or 1
        c2, c3 = ((1 - math.cos(s)) / z, (s - math.sin(s)) / s ** 3) if z > 1e-9 else ((1 - math.cosh(s)) / z, (math.sinh(s) - s) / s ** 3) if z < -1e-9 else (0.5, 1 / 6)
        f, g = 1 - x * x * c2 / r0, t - x ** 3 * c3 / math.sqrt(MU)
        q = tuple(f * a + g * b for a, b in zip(p, v))
        out.append([round(c / AU, 5) for c in q])
    return out


def world_of(key: str | None) -> tuple[str, str] | None:
    """The planet that a flight can go to for this object, and a note when it is one of its moons."""
    kind, _, rest = (key or "").partition(":")
    if kind != "card":
        return None
    name = rest.split("/")[-1]
    if name in WORLDS:
        return name, ""
    card = tara_memory.cards().get(rest, {})
    if card.get("category") == "Moon":
        text = f"{card.get('metrics', {}).get('distance', '')} {card.get('subtitle', '')} {card.get('about', '')}"
        near = [(text.find(n), i) for i, (n, *_) in WORLDS.items() if n in text]
        if near and (home := min(near)[1]) != "earth":
            return home, f"{card['name']} circles {WORLDS[home][0]}, so the flight goes there."
    return None


def route(body: dict) -> dict:
    """{"worlds": ["earth", "mars"], "after": "2027-01-01", "quick": false} → the flights, one after the other."""
    worlds, notes = body.get("worlds"), body.get("notes")
    if not isinstance(worlds, list) or not 2 <= len(worlds) <= MOST_LEGS + 1 or any(w not in WORLDS for w in worlds):
        return {"error": f"Name two to {MOST_LEGS + 1} planets for a flight."}
    if any(a == b for a, b in zip(worlds, worlds[1:])):
        return {"error": "A flight needs two different worlds."}
    try:
        day = date.fromisoformat(str(body.get("after")))
        if not 1900 <= day.year <= 2100:
            raise ValueError
    except ValueError:
        return {"error": "This date can't be used for a flight. Choose one between 1900 and 2100."}
    legs, after = [], day
    for a, b in zip(worlds, worlds[1:]):
        try:
            legs.append(leg(a, b, after, body.get("quick") is True))
        except (ValueError, ZeroDivisionError, OverflowError):
            return {"error": f"I found no flight from {WORLDS[a][0]} to {WORLDS[b][0]} for these dates."}
        after = date.fromisoformat(legs[-1]["arrive"]) + timedelta(days=STAY)
    names = [WORLDS[w][0] for w in worlds]
    return {"do": "route", "name": " to ".join(names), "worlds": worlds, "names": names, "after": day.isoformat(), "quick": body.get("quick") is True, "legs": legs,
            "notes": [str(n)[:160] for n in notes[:4]] if isinstance(notes, list) else []}


def asked(target: str, find, after: date, quick: bool) -> dict:
    """The flight that the model understood: "Earth > Mars > Jupiter"."""
    names = [n.strip() for n in target.replace("→", ">").replace(" to ", " > ").split(">") if n.strip()]
    worlds, notes = [], []
    for n in names[:MOST_LEGS + 1]:
        hit = world_of(find(n))
        if not hit:
            if n.lower() in ("moon", "the moon", "chand", "chaand"):
                return {"do": "note", "text": "The Moon circles the Earth, so a flight there needs no wait for the right year: about 3 days, on almost any day. I plan flights between planets."}
            return {"do": "note", "text": f"I can plan flights between the eight planets and their moons, but not to “{n[:40]}”."}
        if not worlds or worlds[-1] != hit[0]:
            worlds.append(hit[0])
        if hit[1]:
            notes.append(hit[1])
    if len(worlds) == 1 and worlds[0] != "earth":
        worlds.insert(0, "earth")
    out = route({"worlds": worlds, "after": after.isoformat(), "quick": quick, "notes": notes})
    return {"do": "note", "text": out["error"]} if "error" in out else out
