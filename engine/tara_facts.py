"""Tara keeps watch: card values against JPL's tables, new satellites, and what is missing or out of date.

Nothing here changes a card or a file. Differences are shown with both values, and a correction comes with a
release, after a person has looked at it.
"""
from __future__ import annotations

import json
import re
import shutil
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import satcat
import tara_memory

SAME_SIZE, SAME_MASS = 0.01, 0.03               # differences below these are rounding
NEW_DAYS = 45
OLD_ORBITS = 5                                  # days after which positions of low satellites are clearly off
UP = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹", "0123456789")

_root: Path | None = None
_data: Path | None = None
_home: Path | None = None
_lock = threading.Lock()


def configure(root: Path, data_root: Path, home: Path) -> None:
    global _root, _data, _home
    _root, _data, _home = Path(root), Path(data_root), Path(home)


# ── cards against JPL ─────────────────────────────────────────────────────
def radius_of(text: str) -> float | None:
    """Mean radius in km from a line such as "Mean radius ~455 km" or "5,151 km diameter"."""
    if m := re.search(r"radius\s*~?\s*([\d,.]+)\s*km", text, re.I):
        return float(m[1].replace(",", ""))
    if m := re.search(r"([\d,.]+)\s*km\s*diameter", text, re.I):
        return float(m[1].replace(",", "")) / 2
    return None


def mass_of(text: str) -> float | None:
    m = re.search(r"([\d.]+)\s*×\s*10([⁰¹²³⁴⁵⁶⁷⁸⁹]+)\s*kg", text)
    return float(m[1]) * 10 ** int(m[2].translate(UP)) if m else None


def _temperatures(card: dict) -> set[int]:
    """Temperatures between 5,000 and 6,500 K that a card names: for the Sun there must be only one."""
    text = json.dumps(card, ensure_ascii=False)
    return {int(m.replace(",", "")) for m in re.findall(r"\b([56],?\d{3})\s*K\b", text)}


def check() -> dict:
    try:
        table = json.loads((_data / "tara" / "jpl.json").read_text("utf-8"))
    except (OSError, ValueError):
        return {"error": "JPL's table is missing from data/tara."}
    cards, found, looked = tara_memory.cards(), [], 0
    for key, world in table["worlds"].items():
        card = cards.get(key)
        if not card:
            continue
        for what, value, theirs, slack, form in (
            ("Mean radius", radius_of(card["metrics"].get("size", "")), world["km"], max(SAME_SIZE * world["km"], world["give"] or 0), "{:,.5g} km"),
            ("Mass", mass_of(card["metrics"].get("mass", "")), world["kg"], SAME_MASS * world["kg"], "{:.3g} kg"),
        ):
            if value is None or not theirs:
                continue
            looked += 1
            if abs(value - theirs) > slack:
                found.append({"key": f"card:{key}", "name": card["name"], "what": what, "card": _write(form, value), "jpl": _write(form, theirs), "off": round(100 * (value / theirs - 1), 1)})
    sun = _temperatures(cards.get("solar/sun", {}))
    if len(sun) > 1:
        found.append({"key": "card:solar/sun", "name": "Sun", "what": "Surface temperature", "card": " and ".join(f"{t:,} K" for t in sorted(sun)), "jpl": "The card names two values", "off": None})
    return {"looked": looked, "found": found, "fetched": table["fetched"], "sources": table["sources"]}


DOWN = str.maketrans("0123456789", "⁰¹²³⁴⁵⁶⁷⁸⁹")


def _write(form: str, value: float) -> str:
    if "km" in form:
        return f"{value:,.0f} km" if value >= 100 else f"{value:g} km"
    a, b = f"{value:.2e}".split("e")
    return f"{a} × 10{str(int(b)).translate(DOWN)} kg"


# ── new satellites ────────────────────────────────────────────────────────
USES = {"com": "Communication", "nav": "Navigation", "img": "Pictures of Earth", "met": "Weather", "sci": "Science", "sig": "Listening to signals", "crew": "People in space", "tech": "Technology test"}
WHO = {"amateur": "universities and amateurs", "business": "a company", "civil": "a civil agency", "defence": "the military"}


def new_satellites(now: datetime | None = None) -> dict:
    """Satellites launched lately, each with a short card, and how many came and went since the last look."""
    folder = _data / "satellites"
    now = now or datetime.now(timezone.utc)
    since = (now - timedelta(days=NEW_DAYS)).date().isoformat()
    rows, book, uses = satcat.active_rows(folder), satcat.catalogue(folder), satcat.purposes(folder)
    out, ids, newest = [], set(), ""
    for r in rows:
        number = (r.get("NORAD_CAT_ID") or "").strip()
        ids.add(number)
        newest = max(newest, (r.get("EPOCH") or "")[:19])
        entry = book.get(number, {})
        if (entry.get("launched") or "") >= since:
            use, who = satcat.purpose_of(uses, number, r.get("OBJECT_NAME") or "")
            out.append({"id": number, "name": (r.get("OBJECT_NAME") or "").strip(), "owner": entry.get("owner") or "", "launched": entry["launched"],
                        "use": USES.get(use, ""), "who": WHO.get(who, "")})
    out.sort(key=lambda s: (s["launched"], s["name"]), reverse=True)
    came = gone = 0
    with _lock:
        spot = _home / "satellites.json"
        try:
            last = json.loads(spot.read_text("utf-8"))
        except (OSError, ValueError):
            last = {}
        if last.get("newest") == newest:        # the same list as before: keep telling what changed then
            came, gone = last.get("came", 0), last.get("gone", 0)
        elif ids:
            if known := set(last.get("ids", [])):
                came, gone = len(ids - known), len(known - ids)
            spot.parent.mkdir(parents=True, exist_ok=True)
            spot.write_text(json.dumps({"newest": newest, "came": came, "gone": gone, "ids": sorted(ids)}), "utf-8")
    return {"total": len(ids), "newest": newest, "days": NEW_DAYS, "list": out[:400], "count": len(out), "came": came, "gone": gone}


# ── what is wrong and how to put it right ─────────────────────────────────
NEEDED = {
    "data/v2_cards/cards.json": "The texts of the cards",
    "data/satellites/satcat.csv.gz": "The owners of satellites",
    "data/openspace-0.22.1": "The planet, moon and star data",
    "missions": "The paths of the spacecraft",
    "vendor": "The 3D library",
}


def health(now: float | None = None) -> dict:
    """Quick look, well under a second: the thorough file check stays its own window."""
    now, out = now or time.time(), []
    for rel, name in NEEDED.items():
        spot = (_data / rel[5:]) if rel.startswith("data/") else _root / rel
        if not spot.exists():
            out.append({"id": f"missing:{rel}", "bad": True, "text": f"{name} can't be found.", "do": "act:file-check", "button": "Check the files"})
    try:
        newest = max((r.get("EPOCH") or "" for r in satcat.active_rows(_data / "satellites")), default="")[:19]
        age = (now - datetime.fromisoformat(newest).replace(tzinfo=timezone.utc).timestamp()) / 86400
        if age > OLD_ORBITS:
            out.append({"id": "orbits", "bad": False, "text": f"The satellite orbits are {age:.0f} days old, so positions are off.", "do": "act:update", "button": "Update them"})
    except ValueError:
        pass
    try:
        history = json.loads((_root / "user" / "updates" / "history.json").read_text("utf-8"))
        if history and history[-1].get("status") == "failed":
            out.append({"id": "update", "bad": False, "text": f"The last update of “{history[-1].get('label', 'data')}” did not work.", "do": "act:update", "button": "Try it again"})
    except (OSError, ValueError, AttributeError, KeyError):
        pass
    free = shutil.disk_usage(_home if _home.exists() else _root).free
    if free < 3e9:
        out.append({"id": "disk", "bad": False, "text": f"Only {free / 1e9:.1f} GB are free on this disk.", "do": "win:downloads", "button": "See the downloads"})
    return {"list": out}
