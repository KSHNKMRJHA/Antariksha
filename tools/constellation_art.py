"""Build light copies of the OpenSpace constellation art plates.

The 85 OpenSpace plates are 2048 x 2048 RGBA PNGs (14 MB on disk, about 1.4 GB
of GPU memory if all are drawn at full size). The Studio draws the whole sky
from 512 px copies and swaps in the 2048 px original only for the plate in focus.

    python tools/constellation_art.py            # build missing copies
    python tools/constellation_art.py --force    # rebuild all
    python tools/constellation_art.py --check    # report only, exit 1 if any are missing

Source (read-only): data/openspace-0.22.1/sync/http/constellation_images/4/
Output:             data/constellation_art/512/<Abbr>.png + manifest.json
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "data" / "openspace-0.22.1" / "sync" / "http" / "constellation_images" / "4"
OUT = ROOT / "data" / "constellation_art"
SIZES = (512,)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--force", action="store_true", help="rebuild existing copies")
    ap.add_argument("--check", action="store_true", help="report missing copies without writing")
    args = ap.parse_args()

    if not SRC.is_dir():
        print(f"Source folder not found: {SRC}")
        return 2
    sources = sorted(SRC.glob("*.png"))
    missing = [(p, OUT / str(s) / p.name) for s in SIZES for p in sources
               if args.force or not (OUT / str(s) / p.name).is_file()
               or (OUT / str(s) / p.name).stat().st_mtime < p.stat().st_mtime]
    if args.check:
        print(f"{len(sources)} plates, {len(missing)} copies missing or stale")
        return 1 if missing else 0

    from PIL import Image  # only needed when building

    for size in SIZES:
        (OUT / str(size)).mkdir(parents=True, exist_ok=True)
    for src, dst in missing:
        size = int(dst.parent.name)
        with Image.open(src) as im:
            im = im.convert("RGBA")
            im.thumbnail((size, size), Image.LANCZOS)
            im.save(dst, optimize=True)
    manifest = {
        "source": "OpenSpace constellation_images v4 (AMNH / James Hedberg, CC-BY)",
        "sizes": list(SIZES),
        "plates": [p.name for p in sources],
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")
    total = sum(f.stat().st_size for f in OUT.rglob("*.png"))
    print(f"{len(missing)} built, {len(sources)} plates, {total / 1e6:.1f} MB in {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
