"""Fetch the photos ISRO shows on its own website, exactly as it serves them.

    python tools/fetch_isro.py

Writes data/isro/<album>/<file> (the bytes of the website, never encoded again) and data/isro/index.json
with the title ISRO gives each picture. ISRO's website policy: the material may be reproduced free of
charge, accurately and with the source prominently acknowledged. No logos, nothing of a third party.
"""
from __future__ import annotations

import html
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "isro"
SITE = "https://www.isro.gov.in"
ALBUMS = [
    {"id": "chandrayaan3", "title": "Chandrayaan-3", "mission": "chandrayaan3", "page": "chandrayaan3_gallery.html",
     "about": "The lander Vikram and the rover Pragyan: building, launch, landing and the days on the Moon in 2023."},
    {"id": "mangalyaan", "title": "Mars Orbiter Mission", "mission": "mangalyaan", "page": "mission_Pictures_from_Mars_Colour_Camera.html",
     "about": "Mars through the Mars Colour Camera of India's first spacecraft at another planet."},
]


def fetch(path: str) -> bytes:
    url = urllib.parse.urljoin(SITE + "/", urllib.parse.quote(path, safe="/:%"))
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Antariksha-Studio"}), timeout=60) as reply:
        return reply.read()


def pictures(page: str) -> list[tuple[str, str]]:
    found = []
    for tag in re.findall(r'<a\b[^>]*class="gallery-lightbox"[^>]*>', page):
        link, title = re.search(r'href="([^"]+)"', tag), re.search(r'title="([^"]*)"', tag)
        if link and link[1] not in [f[0] for f in found]:
            found.append((link[1].strip(), re.sub(r"\s+", " ", html.unescape(title[1] if title else "")).strip()))
    return found


def main() -> int:
    index = {"credit": "ISRO", "source": SITE, "policy": f"{SITE}/Copyright_Policy.html", "fetched": time.strftime("%Y-%m-%d"), "albums": []}
    for album in ALBUMS:
        folder = OUT / album["id"]
        folder.mkdir(parents=True, exist_ok=True)
        rows = []
        for link, title in pictures(fetch(album["page"]).decode("utf-8", "replace")):
            name = link.rsplit("/", 1)[-1]
            target = folder / name
            if not target.is_file():
                try:
                    target.write_bytes(fetch(link))
                except OSError as exc:
                    print(f"  {name}: {exc}")
                    continue
                time.sleep(0.4)
            with Image.open(target) as picture:
                rows.append({"file": name, "title": "" if title in ("", album["title"]) else title, "w": picture.width, "h": picture.height, "bytes": target.stat().st_size})
        index["albums"].append({**album, "page": f"{SITE}/{album['page']}", "pictures": rows})
        print(album["id"], len(rows), f"{sum(r['bytes'] for r in rows) / 1e6:.1f} MB")
    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
