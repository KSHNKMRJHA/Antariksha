"""The first pictures of the Nancy Grace Roman Space Telescope: previews to ship, and the facts about the two sizes to fetch.

    python tools/fetch_roman.py [--keep folder] [id ...]

Six large pictures and one short clip, released by NASA on 7 December 2026. Writes data/pictures/preview/<id>.jpg,
a small copy made here, and puts size, SHA-256 and place in the sky of each picture into
data/pictures/index.json, in front of Webb and Hubble (tools/fetch_deepzoom.py). Two sizes are not shipped,
the Studio fetches them one by one when somebody asks: the good size (data/pictures/<id>.jpg, NASA's own
JPG, 26 to 40 MB) and the original (1.1 to 6.4 GB). Both are also in the release studio-roman of antariksha-data.

The place in the sky is read from the original itself (the AVM tags that STScI writes into it). Checked
against Gaia's stars: right to a few arcseconds.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import struct
import urllib.request
from pathlib import Path

from PIL import Image

from fetch_deepzoom import OUT, UA, original, read
from fetch_isro import small

SITE = "https://assets.science.nasa.gov/content/dam/science/missions/rst"
TEAM = "NASA, STScI, Caltech/IPAC; image processing: "
COPIES = "https://github.com/KSHNKMRJHA/antariksha-data/releases/download/studio-roman/"
PREVIEW = 2000                 # longer side of the copy that is shipped
PART = 1900 << 20              # GitHub takes files under 2 GiB; tools/studio_roman.py of antariksha-data cuts there
LICENCE = "Free to use with credit to NASA and STScI"

# title and text: ours. official, credit, page, file: NASA's. print: the largest untouched file NASA offers.
PICTURES = {
    "roman-carina": {
        "title": "Carina Nebula and Gum 31", "official": "Carina Nebula Complex",
        "text": "A wide view of more than a billion pixels, taken in about nine hours. In the middle is Gum 31, a bubble that young, hot stars have blown into the gas around them. Webb's Cosmic Cliffs are only a small piece of its lower edge: find them and go in.",
        "credit": TEAM + "Joseph DePasquale, Alyssa Pagan, Dario Fadda (STScI), Robert Hurt (Caltech/IPAC), Maxime Rizzo (NASA-GSFC)",
        "page": "carina-nebula-complex", "file": "STScI-01M9127D0NP9VQR3GVYXKY7AYM"},
    "roman-milkyway": {
        "title": "Heart of the Milky Way", "official": "Galactic Center",
        "text": "About 300 million stars around the centre of our galaxy, 26,000 light-years away, put together from 28 views. The dark shapes are clouds of dust in front of the stars. The largest file NASA offers for download is half the size of the full picture, and that is the one you get here.",
        "credit": TEAM + "Alyssa Pagan, Joseph DePasquale, Dario Fadda (STScI), Robert Hurt (Caltech/IPAC), Maxime Rizzo (NASA-GSFC)",
        "page": "galactic-center", "file": "STScI-01M91239P2E7R443PXVB8R7Y3H", "print": "50-Full-Res-For-Print.tif"},
    "roman-lmc": {
        "title": "Core of the Large Magellanic Cloud", "official": "Large Magellanic Cloud",
        "text": "The crowded middle of a small galaxy that travels with ours, 163,000 light-years away. Roman could tell 10 to 15 million stars apart here in about 28 hours. The violet arcs are clouds of glowing gas.",
        "credit": TEAM + "Alyssa Pagan, Joseph DePasquale, Dario Fadda, Andrea Bellini (STScI), Robert Hurt, Rachel Akeson (Caltech/IPAC), Maxime Rizzo (NASA-GSFC)",
        "page": "large-magellanic-cloud", "file": "STScI-01M912A0QA0JKBN3A99GAVHWZQ"},
    "roman-orion": {
        "title": "Orion Nebula, the wide view", "official": "Orion Nebula",
        "text": "Orion's great star factory together with the clouds around it, from eight views taken in 11 hours. The picture is more than three full Moons wide. The blue patch near the top is the Running Man Nebula.",
        "credit": TEAM + "Joseph DePasquale, Alyssa Pagan, Dario Fadda (STScI), Robert Hurt (Caltech/IPAC), Maxime Rizzo (NASA-GSFC)",
        "page": "orion-nebula", "file": "STScI-01M912197P56F57W76FA1F75HH"},
    "roman-fornaxa": {
        "title": "Fornax A", "official": "Fornax A",
        "text": "A large galaxy about 60 million light-years away, seen in one single view. The faint shells and loops around it are stars left over from smaller galaxies that it has swallowed. The little spiral beside it is NGC 1317.",
        "credit": TEAM + "Alyssa Pagan, Joseph DePasquale, Dario Fadda (STScI), Robert Hurt (Caltech/IPAC), Maxime Rizzo (NASA-GSFC)",
        "page": "fornax-a", "file": "STScI-01M90ZZTSTZEH4SZN6SVCJZVN4"},
    "roman-abell3128": {
        "title": "Abell 3128", "official": "Abell 3128",
        "text": "A cluster of a few hundred galaxies, about 800 million light-years away. Behind it lie hundreds of thousands of galaxies that are much farther. The points with twelve rays are stars of our own galaxy.",
        "credit": "NASA, Caltech/IPAC, STScI; image processing: Robert Hurt, Vihang Mehta (Caltech/IPAC), Alyssa Pagan, Joseph DePasquale, Dario Fadda (STScI), Maxime Rizzo (NASA-GSFC)",
        "page": "abell-3128", "file": "STScI-01M8YEM6DKGDVYNZAXYC0F3DBX"},
    "roman-betacarinae": {
        "title": "Beta Carinae, its light blocked", "official": "Roman Cancels Out Beta Carinae's Light",
        "text": "A test, not a view: this clip shows how Roman hides the glare of a bright star, 113 light-years away. More than 99.9999 percent of its light was blocked. One day planets beside other stars may show up in such a dark ring.",
        "credit": "NASA, Caltech/IPAC, STScI; image processing: Garreth Ruane (JPL), Joon Seo (JPL)",
        "page": "roman-cancels-out-beta-carinaes-light", "still": "Roman-Beta-Carina-Thumb.jpg", "clip": "Coronagraph%20CLIP.mp4",
        "ra": 138.3, "dec": -69.717194},
}


def copies(name: str, size: int) -> list[list]:
    """Our copy of the original, for the day NASA's address no longer works."""
    if size <= PART:
        return [[f"{COPIES}{name}.tif", size]]
    return [[f"{COPIES}{name}.tif.part{i + 1}", min(PART, size - i * PART)] for i in range(-(-size // PART))]


def good(copy: Path, url: str) -> dict:
    """The good size: our copy of NASA's JPG, and NASA's own address for the day ours doesn't answer."""
    data = copy.read_bytes()
    with Image.open(copy) as im:
        w, h = im.size
    return {"url": f"{COPIES}{copy.name}", "original": url, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "w": w, "h": h}


def preview(copy: Path, out: Path) -> None:
    with Image.open(copy) as im:
        keep = im.info.get("icc_profile")
        im.thumbnail((PREVIEW, PREVIEW), Image.LANCZOS)
        out.parent.mkdir(exist_ok=True)
        im.convert("RGB").save(out, quality=88, optimize=True, progressive=True, **({"icc_profile": keep} if keep else {}))


def part(url: str, start: int, length: int) -> bytes:
    ask = urllib.request.Request(url, headers={**UA, "Range": f"bytes={start}-{start + length - 1}"})
    with urllib.request.urlopen(ask, timeout=90) as reply:
        return reply.read()


def tags(url: str) -> dict[int, bytes | int]:
    """Width, height and the XMP text of a TIFF, classic or BigTIFF (little-endian, as STScI writes them)."""
    head = part(url, 0, 16)
    big = head[2] == 43
    at = struct.unpack("<Q", head[8:16])[0] if big else struct.unpack("<I", head[4:8])[0]
    start, one, wide = (8, 20, "<Q") if big else (2, 12, "<I")
    count = struct.unpack("<Q" if big else "<H", part(url, at, start))[0]
    block, out = part(url, at + start, count * one), {}
    for i in range(count):
        e = block[i * one:(i + 1) * one]
        tag, kind = struct.unpack("<HH", e[:4])
        n, value = struct.unpack(wide, e[4:4 + one // 2 - 2])[0], e[4 + one // 2 - 2:]
        if tag in (256, 257):
            out[tag] = struct.unpack("<H" if kind == 3 else "<I", value[:2 if kind == 3 else 4])[0]
        if tag == 700:
            out[tag] = part(url, struct.unpack(wide, value)[0], n)
    return out


def place(xmp: str) -> dict:
    """The sky behind the picture. wcs: the point (0 to 1, from the top left) where the projection touches the sky."""
    def numbers(name: str) -> list[float]:
        found = re.search(rf"<avm:Spatial\.{name}>(.*?)</avm:Spatial\.{name}>", xmp, re.S)
        return [float(v) for v in re.findall(r"-?\d[\d.e+-]*", re.sub(r"<[^>]+>", " ", found[1]))] if found else []
    (ra, dec), (w, h), (px, py), turn = numbers("ReferenceValue"), numbers("ReferenceDimension"), numbers("ReferencePixel"), numbers("Rotation")[0]
    scale = abs(numbers("Scale")[1])
    cd = numbers("CDMatrix")
    north = math.degrees(math.atan2(cd[2], cd[3])) if cd else turn
    # FITS counts pixels from 1 and from the bottom
    wcs = {"ra": round(ra, 7), "dec": round(dec, 7), "x": round((px - 0.5) / w, 7), "y": round(1 - (py - 0.5) / h, 7), "north": round(north, 5)}
    size = (w * scale * 60, h * scale * 60)
    mid = sky(wcs, size, 0.5, 0.5)
    # north at the middle: in which direction does the declination grow?
    step = 1e-4
    right, up = (sky(wcs, size, 0.5 + step * h / w, 0.5)[1] - mid[1]), (sky(wcs, size, 0.5, 0.5 - step)[1] - mid[1])
    return {"ra": round(mid[0], 6), "dec": round(mid[1], 6), "arcmin": [round(v, 3) for v in size],
            "north": round(math.degrees(math.atan2(right, up)), 2), "wcs": wcs}


def sky(wcs: dict, arcmin: tuple[float, float], x: float, y: float) -> tuple[float, float]:
    """The same sum as skyAt in web/pictures.js."""
    right, up = math.radians((x - wcs["x"]) * arcmin[0] / 60), math.radians((wcs["y"] - y) * arcmin[1] / 60)
    t, d0 = math.radians(wcs["north"]), math.radians(wcs["dec"])
    n, e = right * math.sin(t) + up * math.cos(t), up * math.sin(t) - right * math.cos(t)
    r = math.hypot(n, e)
    if not r:
        return wcs["ra"], wcs["dec"]
    c = math.atan(r)
    dec = math.asin(math.cos(c) * math.sin(d0) + n * math.sin(c) * math.cos(d0) / r)
    ra = math.atan2(e * math.sin(c), r * math.cos(d0) * math.cos(c) - n * math.sin(d0) * math.sin(c))
    return (wcs["ra"] + math.degrees(ra)) % 360, math.degrees(dec)


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--keep", type=Path, help="also keep the originals in this folder")
    p.add_argument("ids", nargs="*", help="only these pictures")
    a = p.parse_args()
    index = OUT / "index.json"
    have = json.loads(index.read_text("utf-8"))
    known = {r["id"]: r for r in have["pictures"]}
    for name, f in PICTURES.items():
        if a.ids and name not in a.ids:
            continue
        row = {"id": name, "title": f["title"], "text": f["text"], "telescope": "Roman", "official": f["official"], "credit": f["credit"],
               "from": "NASA", "licence": LICENCE, "page": f"https://science.nasa.gov/asset/roman/{f['page']}/"}
        copy = OUT / f"{name}.jpg"
        if "clip" in f:
            base = f"{SITE}/science/first-images/beta-carinae/"
            for url, file in ((base + f["still"], copy), (base + f["clip"], OUT / f"{name}.mp4")):
                if not file.is_file():
                    file.write_bytes(read(url))
            known[name] = {**row, "clip": f"{name}.mp4", "ra": f["ra"], "dec": f["dec"]}
        else:
            base = f"{SITE}/releases/2026/12/{f['file']}.jpg"
            if not copy.is_file():
                copy.write_bytes(read(base))
            url = f"{base}/jcr:content/renditions/{f.get('print', 'Full-Res-For-Print.tif')}"
            t = tags(url)
            size, digest = original(url, a.keep / f"{name}.tif" if a.keep else None)
            preview(copy, OUT / "preview" / f"{name}.jpg")
            known[name] = {**row, "good": good(copy, base), "original": url, "bytes": size, "sha256": digest, "copies": copies(name, size), "w": t[256], "h": t[257], **place(t[700].decode("utf-8", "replace"))}
        small(copy, OUT / "small" / f"{name}.jpg")
        rows = [known[i] for i in PICTURES if i in known] + [r for r in have["pictures"] if r["id"] not in PICTURES]
        index.write_text(json.dumps({**have, "pictures": rows}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
        print(name, known[name].get("bytes", "clip"), known[name]["ra"], known[name]["dec"], known[name].get("north"), flush=True)


if __name__ == "__main__":
    main()
