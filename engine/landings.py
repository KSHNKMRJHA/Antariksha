"""Where craft from Earth came down on other worlds.

Raw file: data/landings/landercat.tsv, unchanged, from Jonathan McDowell's General Catalog of Artificial
Space Objects (planet4589.org/space/gcat, CC BY 4.0). It lists every piece: lander, rover, backpack,
heat shield. Here the pieces of one landing become one place on the map; nothing is left out of the card.
"""
from __future__ import annotations

import math
import re
from functools import lru_cache
from pathlib import Path

COUNTRIES = {"US": "United States", "SU": "Soviet Union", "RU": "Russia", "CN": "China", "J": "Japan", "IN": "India", "I-ESA": "Europe (ESA)",
             "UK": "United Kingdom", "D": "Germany", "IL": "Israel", "UAE": "United Arab Emirates", "MX": "Mexico"}
# The catalogue files DART under the pair's name; it hit the smaller one.
WORLDS = {"Luna": "moon", "Didymos": "dimorphos"}
MONTHS = {m: i for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), 1)}
KIND = {"L": "Landed", "I": "Hit the ground", "R": "Fell from orbit"}
# The catalogue gives factory names; these are the names people know. First match wins.
TITLES = [
    (r"^LM 5 DS", "Apollo 11"), (r"^LM 6 DS", "Apollo 12"), (r"^LM 8 DS", "Apollo 14"), (r"^LM 10 DS", "Apollo 15"), (r"^LM 11 DS", "Apollo 16"), (r"^LM 12$", "Apollo 17"),
    (r"^Saturn S-IVB", "{apollo} rocket stage"),
    *[(f"^{ship}$", f"Apollo {n} ascent stage ({ship})") for n, ship in ((11, "Eagle"), (12, "Intrepid"), (14, "Antares"), (15, "Falcon"), (16, "Orion"), (17, "Challenger"))],
    (r"Luna-2 R/B", "Luna 2 rocket stage"), (r"^AMS E-1A", "Luna 2"), (r"^Ranger Capsule 13", "Ranger 4"), (r"Luna-(\d+)( VA| VS| KT| ALS| \(|\)|$)", "Luna {1}"),
    (r"Veneri-(\d+)", "Venera {1}"), (r"SA Marsa-(\d+)", "Mars {1}"), (r"^SA Vega-(\d)", "Vega {1} lander"), (r"^AZ Vega-(\d)", "Vega {1} balloon"),
    (r"^(Sounder|North|Day|Night) Probe", "Pioneer Venus {1} Probe"), (r"^Lunar Orbiter I$", "Lunar Orbiter 1"),
    (r"^Sagan Memorial", "Mars Pathfinder"), (r"^Columbia Memorial", "Spirit"), (r"^Challenger Memorial", "Opportunity"),
    (r"^MSL Descent", "Curiosity"), (r"^Mars 2020 Descent", "Perseverance"), (r"^Mars InSight Lander", "InSight"), (r"^Tianwen-1 Lander", "Tianwen-1 and Zhurong"),
    (r"^DS2 (\w+)", "Deep Space 2 ({1})"), (r"^MIP$", "Chandrayaan-1 Moon Impact Probe"), (r"^Vikram$", "Chandrayaan-2 Vikram"), (r"^Chandrayaan-3", "Chandrayaan-3 Vikram"),
    (r"^LCROSS EDUS", "LCROSS rocket stage"), (r"^LCROSS", "LCROSS"), (r"^(Ebb|Flow)$", "GRAIL {1}"), (r"^B'reshit", "Beresheet"),
    (r"^Chang'e-(\d) Zhuolu", "Chang'e-{1}"), (r"^Chang'e-(\d) Shangsheng", "Chang'e-{1} ascent stage"), (r"^CZ-3C", "Chang'e-5 T1 rocket stage"),
    (r"^Hakuto-R M1", "Hakuto-R Mission 1"), (r"^IM-1$", "Odysseus (IM-1)"), (r"^IM-2 Athena", "Athena (IM-2)"), (r"^Messenger", "MESSENGER"),
    (r"^SCI$", "Hayabusa2 impactor"), (r"^Hayabusa-2$", "Hayabusa2"), (r"^Okina$", "Okina (Kaguya)"), (r"^DI Impactor", "Deep Impact"), (r"^Galileo Probe", "Galileo probe"),
]

# The 3D model of the gallery (engine/missions.py) that stands at a landing site.
MODELS = [(r"^Apollo 1[124567]$", "Apollo Lunar Module"), (r"^Viking Lander", "Viking lander"), (r"^(Spirit|Opportunity)$", "Spirit and Opportunity"),
          (r"^Curiosity$", "Curiosity"), (r"^Perseverance$", "Perseverance"), (r"^InSight$", "InSight")]

_file: Path | None = None


def configure(data_dir: Path) -> None:
    global _file
    _file = data_dir / "landings" / "landercat.tsv"


def _number(text: str) -> float | None:
    try:
        return float(text.strip().rstrip("?"))
    except ValueError:
        return None


def _date(text: str) -> str:
    """'1969 Jul 20 2017:40' -> '1969-07-20'; as much of it as the catalogue knows."""
    m = re.match(r"\s*(\d{4})(?:\s+([A-Z][a-z]{2}))?(?:\s+(\d{1,2}))?", text)
    if not m:
        return ""
    return m[1] + (f"-{MONTHS[m[2]]:02d}" if m[2] in MONTHS else "") + (f"-{int(m[3]):02d}" if m[2] in MONTHS and m[3] else "")


def _title(row: dict, apollo: str) -> str:
    for pattern, title in TITLES:
        m = re.search(pattern, row["Name"])
        if m:
            return title.replace("{1}", m[1] if m.groups() else "").replace("{apollo}", apollo or "Apollo")
    return row["Name"]


@lru_cache(maxsize=1)
def sites() -> dict[str, list[dict]]:
    """world -> places, oldest first. lat and lon are None where nobody knows the place."""
    if not _file or not _file.is_file():
        return {}
    lines = _file.read_text(encoding="utf-8", errors="replace").splitlines()
    head = lines[0].lstrip("#").split("\t")
    launches: dict[tuple, list[dict]] = {}
    for line in lines[1:]:
        if line.startswith("#"):
            continue
        row = {k: v.strip() for k, v in zip(head, line.split("\t"))}
        if row.get("Status", "")[:1] not in KIND:
            continue                      # flew past, or still in orbit
        row["lat"], row["lon"] = _number(row["Lat"]), _number(row["Lon"])
        if row["lat"] is None or row["lon"] is None or (row["Status"] == "R" and not row["lat"] and not row["lon"]):
            row["lat"] = row["lon"] = None
        launches.setdefault((row["World"], row["LaunchDate"][:11]), []).append(row)
    out: dict[str, list[dict]] = {}
    for (world, _), rows in launches.items():
        text = " ".join(r["Comment"] for r in rows)
        apollo = (re.search(r"Apollo \d+", text) or [""])[0]
        mains = [r for r in rows if r["LType"] != "C" and len(r["Status"]) == 1] or [r for r in rows if len(r["Status"]) == 1 and r["Status"] != "R"][:1]
        # two rows for one touchdown (a lander and the return stage still on it) are one place
        places: list[dict] = []
        for r in mains:
            twin = next((p for p in places if p["row"]["LandDate"][:11] == r["LandDate"][:11] and p["row"]["lat"] == r["lat"] and p["row"]["lon"] == r["lon"] and r["LType"] == "AV"), None)
            if twin:
                twin["parts"].append(r)
            else:
                places.append({"row": r, "parts": []})
        for r in rows:
            if any(r is p["row"] or any(r is x for x in p["parts"]) for p in places) or not places:
                continue

            def far(p, r=r):
                a = p["row"]
                same_day = a["LandDate"][:11] == r["LandDate"][:11]
                apart = math.hypot(a["lat"] - r["lat"], a["lon"] - r["lon"]) if None not in (a["lat"], r["lat"]) else 99
                return (not same_day, apart)
            min(places, key=far)["parts"].append(r)
        for p in places:
            r = p["row"]
            rover = next((x for x in p["parts"] if x["LType"] == "RO"), None)
            if rover and "Descent stage" in r["Name"]:       # the crane flew on and crashed; the rover marks the landing
                p["parts"][p["parts"].index(rover)] = r
                r = {**rover, "Status": "L", "Comment": "Rover, set down by its flying crane", "title": _title(r, apollo)}
            crew = [x["Comment"] for x in p["parts"] if x["LType"] == "H"]
            lon = None if r["lon"] is None else round((r["lon"] + 180) % 360 - 180, 5)
            name = r.get("title") or _title(r, apollo)
            out.setdefault(WORLDS.get(world, world.strip("/").lower()), []).append({
                "name": name, "model": next((m for p, m in MODELS if re.search(p, name)), None), "catalogName": r["Name"], "id": r["JCAT"], "country": COUNTRIES.get(r["State"], r["State"]), "date": _date(r["LandDate"]) or _date(r["OffDate"]),
                "how": KIND[r["Status"]], "landed": r["Status"] == "L", "lat": r["lat"], "lon": lon, "place": "" if r["LSite"] == "-" else r["LSite"],
                "note": re.sub(r"^ander ", "Lander ", r["Comment"]), "crew": crew,
                "parts": [{"name": x["Name"], "country": COUNTRIES.get(x["State"], x["State"]), "note": x["Comment"]} for x in p["parts"] if x["LType"] != "H"]})
    for places in out.values():
        places.sort(key=lambda s: s["date"])
    return out


def search(query: str, limit: int = 40) -> list[dict]:
    """Landings by name, crew, country or part (a rover, a camera)."""
    q = query.strip().casefold()
    if len(q) < 2:
        return []
    hits = []
    for world, places in sites().items():
        for i, s in enumerate(places):
            words = [s["name"], s["catalogName"], s["country"], s["place"], *s["crew"], *(p["name"] for p in s["parts"])]
            found = [w.casefold().find(q) for w in words]
            if max(found) >= 0:
                hits.append((0 if found[0] == 0 else 1 if found[0] > 0 else 2, not s["landed"], s["date"], {"world": world, "site": i, "name": s["name"], "date": s["date"], "country": s["country"], "how": s["how"]}))
    return [h for *_, h in sorted(hits, key=lambda h: h[:3])[:limit]]
