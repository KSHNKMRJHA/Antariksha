"""What Tara can look up in the Studio's own calculations and live readings.

One line for each source: a name, what it is good for, and where it comes from. A source added here, or a sheet added in
web/ui/glass/tarasees.js, can be used at once, with no new training of the model. Whatever comes back is shortened to
plain lines, so no source needs its own words.
"""
from __future__ import annotations

from collections.abc import Callable
from datetime import datetime, timezone

LONG = 1500                                     # letters of one answer
ROWS = 7


def _live(part: str) -> Callable:
    def get(_):
        import live
        d = live.part(part)
        if not d.get("data"):
            raise OSError(d.get("error") or "No reading has arrived.")
        return {"as of": d.get("fetched")} | d["data"]
    return get


def _eclipses(place: dict) -> dict:
    import atlas_core
    import events
    if atlas_core.spice is None:
        raise OSError("The eclipse finder can't run on this PC.")
    site = {"lat": place["lat"], "lon": place["lon"], "altKm": 0} if "lat" in place else None
    return {"list": "\n".join(_eclipse_line(e) for e in events.eclipses(datetime.now(timezone.utc), 2.5, site)["events"][:ROWS])}


REGIONS = """Iceland 65 -18;Spain 40 -4;northern Europe 60 15;central Europe 49 14;Greenland 72 -40;Algeria 28 3;Egypt 26 32;West Africa 10 -5;East Africa 0 37;southern Africa -25 25;Saudi Arabia 24 45;Turkey 39 35;Iran 32 53;India 22 79;Sri Lanka 7 81;
Central Asia 45 68;Siberia 62 100;Mongolia 46 104;China 34 108;Japan 37 139;South-east Asia 14 102;Indonesia -3 118;Australia -25 134;New Zealand -42 173;Alaska 64 -152;Canada 56 -100;United States 39 -98;Mexico 23 -102;Central America 12 -85;the Caribbean 19 -72;
Brazil -10 -52;Peru -10 -75;Argentina -36 -65;Chile -33 -71;Antarctica -80 0;the North Pole 88 0;the North Atlantic 35 -40;the South Atlantic -25 -12;the Indian Ocean -15 78;the North Pacific 30 -165;the central Pacific 0 -150;the South Pacific -30 -120;the western Pacific 10 160"""


def _aurora(place: dict) -> dict:
    """The reading of NOAA, and in plain words whether it can be seen from the user's place: the percent are for the poles."""
    told = _live("aurora")(place)
    if "lat" in place:
        far = abs(float(place["lat"]))
        told["from the user's own place"] = ("not visible: aurora stays near the poles, and this place is too far from them" if far < 45 else "only in a strong storm, Kp 7 or more" if far < 55 else "possible on a dark, clear night")
    return told


def _near(lat: float, lon: float) -> str:
    """The part of the world that is nearest, in words."""
    from math import cos, radians, sin
    at = lambda a, b: (cos(radians(a)) * cos(radians(b)), cos(radians(a)) * sin(radians(b)), sin(radians(a)))
    here = at(lat, lon)
    rows = [r.strip().rsplit(" ", 2) for r in REGIONS.replace("\n", "").split(";")]
    return max(rows, key=lambda r: sum(x * y for x, y in zip(here, at(float(r[1]), float(r[2])))))[0]


def _eclipse_line(e: dict) -> str:
    day, seen, spot = datetime.fromisoformat(str(e["maximum"]).replace("Z", "+00:00")), e.get("local") or {}, e.get("greatestEclipse") or {}
    text = f"{day:%d %B %Y}, {day:%H:%M} UTC: {e['kind']} eclipse of the {'Sun' if e['type'] == 'solar' else 'Moon'}"
    if e["type"] == "solar" and spot.get("latDeg") is not None:
        text += f", greatest near {_near(float(spot['latDeg']), float(spot['lonDeg']))}"
    if seen:
        part = f" as {seen['kind']}, {round(100 * float(seen['magnitude']))}% of the Sun's width covered" if seen.get("visible") and seen.get("kind") and seen.get("magnitude") is not None else ""
        text += f". From the user's own place: {'visible' + part if seen.get('visible') else 'not visible'}"
    return text + "."


SOURCES: dict[str, tuple[str, Callable]] = {
    "eclipses": ("the next eclipses of the Sun and Moon, and if they can be seen from here", _eclipses),
    "solar_wind": ("solar wind (speed km/s) and magnetic storms (Kp 5 or more is a storm) now", _live("wind")),
    "aurora": ("chance of aurora now near the poles, in percent, and if it can be seen from the user's place", _aurora),
    "sunspots": ("sunspot groups on the Sun today", _live("sun")),
    "asteroids": ("asteroids passing Earth in these days (km = distance, moons = the same in distances of the Moon, kms = speed in km/s, guessM = size in metres)", _live("asteroids")),
    "asteroid_risk": ("asteroids that might hit Earth some day", _live("risk")),
    "fireballs": ("the latest large meteors (kt = energy in kilotons of TNT)", _live("fireballs")),
}


def sheets(sent) -> dict[str, dict]:
    """The sheets that the page worked out itself: {name: {about, rows}}."""
    out = {}
    for name, s in (sent.items() if isinstance(sent, dict) else ()):
        if isinstance(s, dict) and isinstance(s.get("rows"), list) and len(out) < 24:
            out[str(name)[:24]] = {"about": str(s.get("about") or "")[:120], "rows": [str(r)[:160] for r in s["rows"][:40]]}
    return out


def names(sent) -> dict[str, str]:
    return {k: s["about"] for k, s in sheets(sent).items()} | {k: about for k, (about, _) in SOURCES.items()}


# a question that belongs to one of these windows gets its numbers right away, so that nothing has to be guessed
WINDOWS = {"place:win:rise": "rise_and_set", "place:tool:panchang": "hindu_calendar", "place:tool:events": "eclipses", "in:The Sun today": "sunspots", "in:Solar wind now": "solar_wind", "in:Aurora now, northern and southern lights": "aurora",
           "in:Asteroids passing Earth": "asteroids", "in:Asteroids we are watching": "asteroid_risk", "in:Fireballs": "fireballs"}


def of_window(key: str, sent, place) -> str:
    name = WINDOWS.get(key)
    if not name or name not in names(sent):
        return ""
    told = look(name, sent, place)
    return "" if told.startswith("Not available") else f"{names(sent)[name]}:\n{told}"


def look(name: str, sent, place) -> str:
    if mine := sheets(sent).get(name):
        return "\n".join(mine["rows"])[:LONG]
    if name not in SOURCES:
        return "There is no such source."
    try:
        return short(SOURCES[name][1](place if isinstance(place, dict) and isinstance(place.get("lat"), (int, float)) and isinstance(place.get("lon"), (int, float)) else {}))
    except (OSError, ValueError, KeyError, TypeError, RuntimeError) as exc:
        return f"Not available now: {str(exc)[:160]}"


def _empty(v) -> bool:
    return v is None or (isinstance(v, (str, list, tuple, dict)) and not v)        # numpy numbers must not be compared with a list


def _word(v) -> str:
    if isinstance(v, float):
        return f"{v:.3g}" if abs(v) < 100 else f"{v:,.0f}"
    if isinstance(v, dict):
        return "{" + ", ".join(f"{k} {_word(x)}" for k, x in v.items() if not _empty(x)) + "}"
    if isinstance(v, (list, tuple)):
        return " to ".join(_word(x) for x in v) if len(v) == 2 else ", ".join(_word(x) for x in v[:ROWS])
    return str(v)


def _from_now(rows: list[dict]) -> list[dict]:
    """A list in order of time begins with the last thing that has happened."""
    stamp = next((k for k in ("t", "time") if isinstance(rows[0].get(k), str)), None)
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if not stamp or not str(rows[0][stamp]) < now < str(rows[-1].get(stamp)):
        return rows
    return rows[max(0, sum(str(r.get(stamp)) <= now for r in rows) - 1):]


def short(data: dict) -> str:
    """Any answer as a few lines: rows of readings become the last one with the lowest and highest, long lists their first rows."""
    lines = []
    for name, v in data.items():
        if name == "list" and isinstance(v, str):
            lines.append(v)
            continue
        if _empty(v) or isinstance(v, str) and len(v) > 200:
            continue
        if isinstance(v, list) and all(isinstance(r, (list, tuple)) and len(r) == 2 and isinstance(r[1], (int, float, type(None))) for r in v):
            good = [r for r in v if r[1] is not None]
            if good:
                low, high = min(r[1] for r in good), max(r[1] for r in good)
                lines.append(f"{name}: {_word(good[-1][1])} at {good[-1][0]}; from {_word(low)} to {_word(high)} since {good[0][0]}")
        elif isinstance(v, list) and v and isinstance(v[0], dict):
            lines += [f"{name}, the next or latest of {len(v)} readings:"] + [_word(r)[1:-1] for r in _from_now(v)[:ROWS]]
        else:
            lines.append(f"{name}: {_word(v)}")
    return "\n".join(lines)[:LONG]
