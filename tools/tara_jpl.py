#!/usr/bin/env python3
"""Fetch JPL's tables of sizes and masses into data/tara/jpl.json, which Tara compares the cards with.

    python tools/tara_jpl.py
"""
import html
import json
import re
import urllib.request
from datetime import date
from pathlib import Path

PLANETS = "https://ssd.jpl.nasa.gov/planets/phys_par.html"
MOONS = "https://ssd.jpl.nasa.gov/sats/phys_par/"
OUT = Path(__file__).resolve().parents[1] / "data" / "tara" / "jpl.json"
G = 6.6743e-20                                  # km3 / kg / s2


def rows(url: str) -> list[list[str]]:
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Antariksha-Studio"}), timeout=60) as r:
        text = r.read().decode("utf-8", "replace")
    clean = lambda cell: html.unescape(re.sub(r"<[^>]+>|\s+", " ", cell)).strip()
    return [[clean(c) for c in re.findall(r"<t[dh].*?</t[dh]>", row, re.S)] for row in re.findall(r"<tr.*?</tr>", text, re.S)]


def first(cell: str) -> float:
    m = re.match(r"-?\d[\d.]*", cell)
    return float(m[0]) if m else 0.0            # 0: not measured, and then not compared


def main() -> None:
    found, unit = {}, 1e24
    for r in rows(PLANETS):
        if r and r[0] == "Dwarf Planet":
            unit = 1e18
        if len(r) == 11 and re.match(r"[\d.]+", r[2] or "x"):
            spread = re.search(r"±([\d.]+)", r[2])
            found[f"solar/{r[0].lower()}"] = {"km": first(r[2]), "give": float(spread[1]) if spread else 0, "kg": first(r[3]) * unit}
    for r in rows(MOONS):
        if len(r) == 6 and re.match(r"[\d.]+\s+[\d.]+", r[4]):
            km, give = (float(x) for x in r[4].split()[:2])
            key = "solar/moon" if r[1] == "Moon" else f"moon/{r[1].lower()}"
            found[key] = {"km": km, "give": give, "kg": first(r[3]) / G}
    if len(found) < 40:
        raise SystemExit(f"Only {len(found)} worlds read: JPL's pages have changed, nothing was written.")
    OUT.write_text(json.dumps({"fetched": date.today().isoformat(), "sources": [PLANETS, MOONS], "worlds": found}, indent=1), "utf-8")
    print(f"{len(found)} worlds written to {OUT}")


if __name__ == "__main__":
    main()
