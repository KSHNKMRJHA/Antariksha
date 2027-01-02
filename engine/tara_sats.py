"""One satellite out of all that are working: by its name, or any one of a country or kind.

The names come from CelesTrak's list of active satellites, the owners and uses from the same tables as the filter on the
page (engine/satcat.py). "GSAT-8", "gsat 8" and "g sat eight" are one name.
"""
from __future__ import annotations

import re
from datetime import date
from pathlib import Path

import satcat
from tara_find import fold

USES = {"com": "communication", "nav": "navigation", "img": "pictures of Earth", "met": "weather", "sci": "science", "sig": "listening to signals", "crew": "people in space", "tech": "testing technology"}
DIGITS = {w: str(n) for n, row in enumerate(("zero", "one ek", "two do", "three tin teen", "four char", "five panch", "six chah", "seven", "eight ath", "nine nau", "ten das")) for w in row.split()}
LAST = r"(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|tin|char|panch|ath|nau|das)"
KIND = re.compile(r"\bsatt?ell?ites?\b|\bupgra?ha?\b|\bsatelites?\b|सैटेलाइट|सेटेलाइट|उपग्रह", re.I)
ONE = re.compile(r"\b(?:any ?one|any|one|single|a|an|some|random|ek|koi|kisi)\b|एक|कोई|किसी", re.I)
MANY = re.compile(r"\b(?:all|every|list|many|several|sabhi|sab|sare|saare)\b|\bsatt?ell?ites\b|सभी|सारे|सब", re.I)

_folder: Path | None = None
_kept: dict = {"mark": None, "names": {}}


def configure(data_root: Path) -> None:
    global _folder
    _folder = Path(data_root) / "satellites"


def _tight(name: str) -> str:
    words = re.sub(r"([a-z])(\d)", r"\1 \2", fold(name).replace("_", " ")).split()
    return "".join([DIGITS.get(w, w) if i else w for i, w in enumerate(words)])


def _names() -> dict[str, tuple[str, str]]:
    """Every way to write a name, and the number and the name of the satellite. The first one keeps it."""
    try:
        mark = satcat.stamp(_folder, "active")
        if mark != _kept["mark"]:
            out = {}
            for row in satcat.active_rows(_folder):
                name, number = (row.get("OBJECT_NAME") or "").strip(), (row.get("NORAD_CAT_ID") or "").strip()
                for way in (name, re.sub(r"\s*\(.*?\)", "", name), *re.findall(r"\(([^)]+)\)", name)):
                    if len(tight := _tight(way)) > 2:
                        out.setdefault(tight, (number, name))
            _kept.update(mark=mark, names=out)
    except (OSError, ValueError, KeyError, TypeError, IndexError, AttributeError):
        return {}
    return _kept["names"]


def _tell(number: str, name: str) -> dict:
    """What the page needs to go there, and one line about it."""
    entry = satcat.catalogue(_folder).get(number, {})
    use, _ = satcat.purpose_of(satcat.purposes(_folder), number, name)
    try:
        day = date.fromisoformat(entry.get("launched") or "")
        since = f", launched on {day.day} {day:%B %Y}"
    except ValueError:
        since = ""
    owner = re.sub(r"^(?=United|International|European)", "the ", entry.get("owner") or "")
    return {"do": "go", "key": f"sat:{number}", "name": name, "about": f"a satellite{f' of {owner}' if owner else ''}{f' for {USES[use]}' if use in USES else ''}{since}"}


def named(name: str) -> dict | None:
    """The satellite with just this name."""
    bare = re.sub(r"\b(?:the|satellite|upgrah|upgra?h)\b|उपग्रह|सैटेलाइट", " ", name, flags=re.I)
    hit = _names().get(_tight(bare)) or _names().get(_tight(name))
    return _tell(*hit) if hit else None


def spoken_of(text: str) -> dict | None:
    """A satellite that a sentence names. Many have everyday names ("Poem", "Aurora"), so a name without a number counts
    only when the sentence speaks of a satellite."""
    words, known = re.sub(r"([a-z])(\d)", r"\1 \2", fold(text)).split(), _names()
    for long in range(min(5, len(words)), 0, -1):
        for at in range(len(words) - long + 1):
            part = words[at:at + long]
            tight = "".join(part[:1] + [DIGITS.get(w, w) for w in part[1:]])
            if tight in known and not tight.isdigit() and (re.search(r"[a-z]{2}.*\d", tight) or len(tight) > 3 and KIND.search(text)):
                if KIND.fullmatch(part[0]) or KIND.fullmatch(part[-1]):
                    continue
                return _tell(*known[tight])
    return None


def orbit(text: str) -> str:
    """Height, time and tilt of the orbit of a satellite that a sentence names, worked out from its elements."""
    one = spoken_of(text)
    row = next((r for r in satcat.active_rows(_folder) if (r.get("NORAD_CAT_ID") or "").strip() == one["key"][4:]), None) if one else None
    try:
        turns, oval = float(row["MEAN_MOTION"]), float(row["ECCENTRICITY"])
        far = (398600.4418 * (86400 / turns / 6.283185307) ** 2) ** (1 / 3)
        low, high = far * (1 - oval) - 6378, far * (1 + oval) - 6378
        height = f"{(low + high) / 2:,.0f} km" if high - low < 0.03 * far else f"between {low:,.0f} and {high:,.0f} km"
        stays = " It turns with the Earth and stays over the same region (geostationary)." if abs(turns - 1.0027) < 0.01 and float(row["INCLINATION"]) < 8 and oval < 0.01 else ""
        return f"{one['name']}, {one['about']}. It flies {height} above the Earth, once around in {24 / turns:.1f} hours, tilted {float(row['INCLINATION']):.0f} degrees to the equator.{stays}"
    except (TypeError, ValueError, KeyError, ZeroDivisionError):
        return ""


def wants_one(text: str) -> bool:
    """"Any one Indian satellite" wants one of them, "Indian satellites" all."""
    return bool(ONE.search(text)) and not MANY.search(text)


def any_of(country: str, use: str = "") -> dict | None:
    """One satellite of a country, for a use if one is named: the newest that has a real name."""
    table = satcat.owner_table(_folder)
    want = fold({"usa": "United States", "us": "United States", "america": "United States", "uk": "United Kingdom", "england": "United Kingdom", "russia": "Russia"}.get(fold(country), country))
    places = {k for group in ("countries", "organisations") for k, v in table[group].items() if want and (fold(v) == want or fold(v).startswith(want) or k.lower() == want)}
    if want and not places:
        return None
    book, uses, best = satcat.catalogue(_folder), satcat.purposes(_folder), None
    for row in satcat.active_rows(_folder):
        name, number = (row.get("OBJECT_NAME") or "").strip(), (row.get("NORAD_CAT_ID") or "").strip()
        entry = book.get(number, {})
        if places and not places & set(entry.get("places") or ()) or re.search(r"OBJECT|TBA|UNKNOWN|DEB\b", name):
            continue
        what = satcat.purpose_of(uses, number, name)[0]
        if use and what != use:
            continue
        rank = (what not in ("", "tech"), entry.get("launched") or "")          # one with a known task tells more than a test
        if best is None or rank > best[0]:
            best = rank, number, name
    return _tell(*best[1:]) if best else None
