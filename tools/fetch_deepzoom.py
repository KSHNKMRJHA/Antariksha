"""The big pictures of Webb and Hubble: small copies to ship, and the facts about the originals.

    python tools/fetch_deepzoom.py [--keep folder] [id ...]

Reads ESA's own lists (esawebb.org, esahubble.org) and picture pages. Writes data/pictures/<id>.jpg, the
publication copy exactly as ESA serves it, and data/pictures/index.json with size, SHA-256 and place on
the sky of each original. The originals (0.1 to 1.7 GB each) are not shipped: the Studio fetches them one
by one when somebody asks for the full picture. Licence of all of them: CC BY 4.0.
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
import urllib.request
from pathlib import Path

from fetch_isro import small

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "pictures"
UA = {"User-Agent": "Antariksha-Studio"}

# title and text: ours. card: the atlas card the picture belongs to, if there is one.
PICTURES = {
    "weic2205a": ("Cosmic Cliffs, Carina Nebula", "The edge of a giant hollow that young, very hot stars have blown into a cloud of gas and dust. The highest peaks are about 7 light-years tall. New stars are being born inside the wall."),
    "weic2216b": ("Pillars of Creation", "Columns of cold gas and dust in the Eagle Nebula, about 6,500 light-years away. Webb's infrared eye looks through much of the dust, so the stars behind it show up. The red glow at the tips comes from stars that are still forming."),
    "weic2316a": ("Rho Ophiuchi", "The closest place to us where stars like the Sun are being born, 390 light-years away. The red jets come from baby stars. This picture marked Webb's first year of work."),
    "weic2208a": ("Stephan's Quintet", "Five galaxies that look like a group. Four of them really dance around each other, 290 million light-years away. The fifth, on the left, is far closer to us and only happens to be in the same direction."),
    "weic2305a": ("Pandora's Cluster", "Three clusters of galaxies on their way to becoming one, 4 billion light-years away. Their gravity bends the light behind them, so far more distant galaxies appear as stretched arcs."),
    "heic2501a": ("Andromeda Galaxy", "Our nearest large neighbour, 2.5 million light-years away, put together from more than 600 Hubble views taken over ten years. Zoom in and the haze turns into single stars, about 200 million of them."),
    "heic1901a": ("Triangulum Galaxy", "The third large galaxy of our neighbourhood, about 3 million light-years away. Hubble could tell 10 to 15 million single stars apart here. The pink patches are clouds where stars are born."),
    "heic0506a": ("Whirlpool Galaxy", "A spiral galaxy seen from above, with a small companion passing at the tip of one arm. The pull of the companion helps to keep the arms so sharp."),
    "heic0710a": ("Bode's Galaxy, M81", "A spiral galaxy 11.6 million light-years away. The arms wind all the way to the bright centre, where a black hole of about 70 million Suns sits."),
    "heic0601a": ("Orion Nebula", "The nearest large star factory, about 1,300 light-years away and visible to the naked eye as a hazy spot in Orion's sword. More than 3,000 stars of all sizes are in this picture."),
    "heic1206a": ("Tarantula Nebula", "The brightest star-forming region of our galactic neighbourhood. It lies in the Large Magellanic Cloud, 170,000 light-years away, and holds some of the most massive stars known."),
    "heic0611b": ("Hubble Ultra Deep Field", "A patch of sky smaller than a tenth of the full Moon that looks empty from the ground. Hubble stared at it for 11 days and found about 10,000 galaxies, some from the first billion years."),
}


def read(url: str) -> bytes:
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as reply:
        return reply.read()


def listed(site: str, wanted: set[str]) -> dict:
    found, page = {}, 1
    while wanted - set(found):
        block = json.loads(read(f"https://{site}/images/d2d/?page={page}"))
        found.update({c["ID"]: c for c in block["Collections"] if c["ID"] in wanted})
        if not block.get("Next"):
            break
        page += 1
    return found


def place(site: str, name: str) -> dict:
    text = html.unescape(re.sub(r"<[^>]+>", " ", read(f"https://{site}/images/{name}/").decode("utf-8")))
    text = re.sub(r"\s+", " ", text)
    ra = re.search(r"Position \(RA\): (\d+) (\d+) ([\d.]+)", text)
    dec = re.search(r"Position \(Dec\): ([-+]?)(\d+)° (\d+)' ([\d.]+)", text)
    view = re.search(r"Field of view: ([\d.]+) x ([\d.]+) arcminutes", text)
    turn = re.search(r"Orientation: North is ([\d.]+)° (left|right) of vertical", text)
    degrees = lambda m, i: int(m[i]) + int(m[i + 1]) / 60 + float(m[i + 2]) / 3600
    return {"ra": round(degrees(ra, 1) * 15, 6), "dec": round(degrees(dec, 2) * (-1 if dec[1] == "-" else 1), 6),
            "arcmin": [float(view[1]), float(view[2])], "north": float(turn[1]) * (1 if turn[2] == "right" else -1)}


def original(url: str, keep: Path | None) -> tuple[int, str]:
    digest, size = hashlib.sha256(), 0
    out = keep.open("wb") if keep else None
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as reply:
        while block := reply.read(1 << 22):
            digest.update(block)
            size += len(block)
            if out:
                out.write(block)
        want = int(reply.headers.get("Content-Length") or size)
    if out:
        out.close()
    if size != want:
        raise OSError(f"{url}: {size} of {want} bytes")
    return size, digest.hexdigest()


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--keep", type=Path, help="also keep the originals in this folder")
    p.add_argument("ids", nargs="*", help="only these pictures")
    a = p.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    index = OUT / "index.json"
    known = {r["id"]: r for r in json.loads(index.read_text("utf-8"))["pictures"]} if index.is_file() else {}
    others = [r for i, r in known.items() if i not in PICTURES]      # tools/fetch_roman.py
    todo = [i for i in PICTURES if i in (a.ids or PICTURES)]
    feed = {}
    for site, first in (("esawebb.org", "w"), ("esahubble.org", "h")):
        feed.update(listed(site, {i for i in todo if i[0] == first}))
    for name in todo:
        site = "esawebb.org" if name[0] == "w" else "esahubble.org"
        source = next(r for g in feed[name]["Assets"] for r in g["Resources"] if r["ResourceType"] == "Original")
        copy = OUT / f"{name}.jpg"
        if not copy.is_file():
            copy.write_bytes(read(f"https://cdn.{site}/archives/images/publicationjpg/{name}.jpg"))
        small(copy, OUT / "small" / f"{name}.jpg")
        size, digest = original(source["URL"], a.keep / f"{name}.tif" if a.keep else None)
        title, text = PICTURES[name]
        known[name] = {"id": name, "title": title, "text": text, "telescope": "Webb" if name[0] == "w" else "Hubble",
                       "official": feed[name]["Title"], "credit": re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", feed[name]["Credit"])).strip(),
                       "page": f"https://{site}/images/{name}/", "original": source["URL"], "bytes": size, "sha256": digest,
                       "w": source["Dimensions"][0], "h": source["Dimensions"][1], **place(site, name)}
        rows = others + [known[i] for i in PICTURES if i in known]
        index.write_text(json.dumps({"licence": "CC BY 4.0", "pictures": rows}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
        print(name, title, f"{size / 1e6:.0f} MB", known[name]["ra"], known[name]["dec"], flush=True)


if __name__ == "__main__":
    main()
