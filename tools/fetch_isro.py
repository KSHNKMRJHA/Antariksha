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
    {"id": "aditya", "title": "Aditya-L1", "mission": "aditya", "page": "Aditya_L1_SUIT.html", "credit": "ISRO, IUCAA and the SUIT team",
     "about": "The whole Sun in ultraviolet light, seen by the telescope SUIT on 6 December 2023. Each filter shows a different layer."},
]

# What a picture shows, where ISRO's own page gives no title. Taken from the pictures and the dates written on them.
CAPTIONS = {
    "Ch3_lander_Left.png": "Vikram in 3D, for red and cyan glasses, with ISRO's explanation", "Ch3_lander_Right.jpg": "Vikram in 3D, for red and cyan glasses, 30 August 2023",
    "R_img10.jpeg.webp": "The landing site, just after landing", "R_img9.jpeg.webp": "The far side of the Moon, 19 August 2023, with the crater Boss L",
    "R_img8.jpeg.webp": "The far side of the Moon, 19 August 2023, with the crater Hayn", "R_img7.jpeg.webp": "The far side of the Moon, 19 August 2023, with the crater Bel'kovich",
    "R_img6.jpeg.webp": "The far side of the Moon, 19 August 2023, with Mare Humboldtianum", "R_img1.jpeg.webp": "Vikram seen by the rover Pragyan, 30 August 2023, with two instruments marked",
    "R_img2.png.webp": "Vikram seen by the rover Pragyan, 30 August 2023", "R_img4.png.webp": "Vikram seen by the rover Pragyan, 30 August 2023, with place and time",
    "Rover_Inplace_turn.webp": "Pragyan turns on the spot, seen from the lander", "Rover_first_movement_with_Indian_emblem_and_flag.webp": "Pragyan's first metres on the Moon, seen from the lander",
    "ShivShakti_point.webp": "Shiv Shakti point, the landing place, seen from above by Chandrayaan-2",
    "LHVC_9_Aug_23.png.webp": "The Moon, 9 August 2023, during the approach", "LI1_mode_00_Frame_001_insta.png.webp": "Earth, seen by Chandrayaan-3 on launch day, 14 July 2023",
    "moon_lhvc_blue_cent.png.webp": "The Moon, 6 August 2023, one day after arriving in orbit",
    **{f: "Launch, 14 July 2023" for f in ("A31I2097.JPG.webp", "A31I2226.JPG.webp", "DKS_9683Copy.JPG.webp", "ANN_9685.JPG.webp", "MRM_4847.JPG.webp", "KP_C2162.jpg.webp", "MRM_8583.JPG.webp")},
    "acoustic_test.jpg.webp": "Test with the noise of a launch", "Vib_long_axis.jpg.webp": "Shaking test, up and down", "Vib_lateral_axis.jpg.webp": "Shaking test, from side to side",
    **{f"ch3_{i}.jpg.webp": "The lander Vikram in the clean room" for i in (1, 2, 3, 4)},
    **{f"ch3_{i}.jpg.webp": "Lander on top of the propulsion module" for i in (6, 7, 9, 10)}, "ch3_8.jpg.webp": "Before the nose cone closes round the craft",
    "P15.jpg.webp": "Putting the rocket together", "P12.jpg.webp": "Parts of the rocket LVM3 M4", "P13.jpg.webp": "A stage of the rocket on its way",
    **{f"P{i}.jpg.webp": "The nose cone with Chandrayaan-3 on the road" for i in (1, 2, 3, 4)}, "P5.jpg.webp": "The nose cone with Chandrayaan-3 in the assembly building",
    "P6.jpg.webp": "The rocket in the assembly building", "P14.jpg.webp": "The rocket in the assembly building",
    **{f"P{i}.jpg.webp": "The rocket rolls out to the launch pad" for i in (7, 8, 9, 10, 11)}, **{f"P{i}.jpg.webp": "On the launch pad" for i in (16, 17, 18, 19, 20, 21)},
    "vallesmarineris.jpg.webp": "Valles Marineris",
    "NB1_8.png": "214 nm, the visible surface with spots", "NB2_9.png": "276 nm, the visible surface with spots", "NB3_7.png": "279 nm (Mg II k), the layer above the surface",
    "NB4_5.png": "280 nm (Mg II h), the layer above the surface", "NB4_labelled_6.png": "280 nm (Mg II h), with sunspots, bright regions and quiet Sun marked",
    "NB5_4.png": "283 nm, the visible surface with spots", "NB6_3.png": "300 nm, the visible surface with spots", "NB7_2.png": "388 nm, the visible surface with spots",
    "NB8_1.png": "396.8 nm (Ca II h), the layer above the surface", "BB1_11.png": "200 to 242 nm, the visible surface", "BB2_12.png": "242 to 300 nm, the visible surface", "BB3_10.png": "320 to 360 nm, the visible surface",
}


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
    for link in re.findall(r'<img\b[^>]*src="(/media_isro/image/index/Aditya-L1/[NB]B[^"]+)"', page):
        if link not in [f[0] for f in found]:
            found.append((link, ""))
    return found


def small(source: Path, target: Path) -> None:
    """A little copy for the shelf; a click opens the file itself."""
    if not target.is_file():
        target.parent.mkdir(parents=True, exist_ok=True)
        with Image.open(source) as picture:
            picture = picture.convert("RGB")
            picture.thumbnail((480, 480))
            picture.save(target, "JPEG", quality=84)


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
                own = CAPTIONS.get(name)
                rows.append({"file": name, "title": own or title or album["title"], **({"ours": True} if own else {}), "w": picture.width, "h": picture.height, "bytes": target.stat().st_size})
            small(target, folder / "small" / f"{name}.jpg")
        index["albums"].append({**album, "page": f"{SITE}/{album['page']}", "pictures": rows})
        print(album["id"], len(rows), f"{sum(r['bytes'] for r in rows) / 1e6:.1f} MB")
    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
