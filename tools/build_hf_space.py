"""Build a standalone Hugging Face Spaces (Docker) bundle in ``hf-space/``.

Leaves ``final/v1.0`` completely untouched. Keeps the Space Git/LFS repository
under Hugging Face's 1 GB Space storage cap while retaining 100% of Antariksha's
features (DE430 SPICE, all 34 Digital Universe catalogs, 8 satellite feeds,
ISS.fbx, tiangong.glb, constellations, and high-res planetary/sky textures) by:
  1. Omitting Windows-only ``vendor/python`` wheels (Linux Docker installs via requirements.txt)
     and unused ``vendor/three/src`` / raw ``openspace-0.22.1/assets`` Lua files.
  2. Gzip-compressing large plain-text catalogs (>= 20 MB) for Git LFS storage and
     unpacking them cleanly on container startup via ``hf_boot.py``.
"""

from __future__ import annotations

import argparse
import gzip
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import build_v1_bundle as base_builder  # noqa: E402

HF_ROOT_FILES = [
    "server.py",
    "index.html",
    "app.js",
    "scene.js",
    "styles.css",
    "favicon.svg",
    "brand-icon.png",
    "brand-icon-192.png",
    "site.webmanifest",
    "HOSTING.md",
    "CHANGELOG.md",
    "DATA_OPERATIONS.md",
    "RESEARCH_AND_ROADMAP.md",
    "LICENSE",
    "requirements.txt",
]

GZ_THRESHOLD_BYTES = 20 * 1024 * 1024  # Compress large text catalogs (>= 20 MB)

HF_README = """---
title: Antariksha Cosmic Observatory
emoji: "\U0001FA90"
colorFrom: indigo
colorTo: yellow
sdk: docker
app_port: 7860
pinned: true
license: mit
short_description: 3D Solar System, 34 Deep-Sky Catalogs, SGP4 Satellites & OpenSpace Assets
---

# Antariksha · Cosmic Observatory (v1.0.0)

Live Docker Space deployment of **Antariksha** — an offline-first 3D Solar System, Deep Universe, Earth Satellite (`SGP4`), and OpenSpace (`DE430 SPICE` + 34 Digital Universe catalogs + `ISS`/`Tiangong` 3D models) cosmic observatory.

- Powered by Python (`server.py` + `hf_boot.py`) and Three.js `0.172.0` WebGL2.
- Automatically unpacks bundled `.gz` star/galaxy catalogs on container boot into runtime disk storage.
"""

HF_GITATTRIBUTES = """data/** filter=lfs diff=lfs merge=lfs -text
vendor/three/**/*.wasm filter=lfs diff=lfs merge=lfs -text
brand-icon.png filter=lfs diff=lfs merge=lfs -text
brand-icon-192.png filter=lfs diff=lfs merge=lfs -text
"""

HF_GITIGNORE = """__pycache__/
*.py[cod]
.env
"""

HF_DOCKERIGNORE = """.git
.gitignore
.gitattributes
__pycache__
*.pyc
.env
"""

HF_DOCKERFILE = """FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \\
    PYTHONUNBUFFERED=1 \\
    PORT=7860 \\
    ATLAS_HOST=0.0.0.0 \\
    HF_REMOVE_GZ=1

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

RUN useradd -m -u 1000 user
COPY --chown=user:user . /app

USER user
EXPOSE 7860

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \\
  CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.getenv(\\"PORT\\", \\"7860\\")}/health', timeout=4)" || exit 1

CMD ["python", "hf_boot.py"]
"""

HF_BOOT_PY = """\"\"\"Container boot helper for Antariksha Hugging Face Docker Space.

Decompresses any `.gz` catalog/data files under `data/` onto the 50 GB runtime
disk on container startup, then execs `server.py`.
\"\"\"

from __future__ import annotations

import gzip
import os
import runpy
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def unpack_gzip_assets() -> None:
    data_dir = ROOT / "data"
    if not data_dir.is_dir():
        return
    remove_gz = os.getenv("HF_REMOVE_GZ", "0") == "1"
    for gz_path in sorted(data_dir.rglob("*.gz")):
        target = gz_path.with_suffix("")
        if not target.is_file():
            tmp = target.with_suffix(target.suffix + ".tmp")
            print(f"[hf_boot] Unpacking {gz_path.relative_to(ROOT)} ...", flush=True)
            with gzip.open(gz_path, "rb") as src, tmp.open("wb") as dst:
                shutil.copyfileobj(src, dst, length=1024 * 1024)
            tmp.replace(target)
        if remove_gz:
            gz_path.unlink(missing_ok=True)


def main() -> None:
    unpack_gzip_assets()
    server_path = ROOT / "server.py"
    if os.name != "nt" and hasattr(os, "execv"):
        import sys

        os.execv(sys.executable, [sys.executable, str(server_path)])
    runpy.run_path(str(server_path), run_name="__main__")


if __name__ == "__main__":
    main()
"""


def build_hf_space(dest: Path, clean: bool = True) -> dict:
    if clean and dest.exists():
        shutil.rmtree(dest)
    dest.mkdir(parents=True, exist_ok=True)

    copied = 0
    compressed = 0
    total_bytes = 0

    for fn in HF_ROOT_FILES:
        src = ROOT / fn
        if src.is_file():
            shutil.copy2(src, dest / fn)
            copied += 1
            total_bytes += src.stat().st_size

    # Copy vendor/three excluding raw src/ folder (runtime only imports build/ + examples/)
    for subdir in ("build", "examples"):
        c, b = base_builder._copy_tree(
            ROOT / "vendor" / "three" / subdir, dest / "vendor" / "three" / subdir
        )
        copied += c
        total_bytes += b
    for meta in ("LICENSE", "package.json"):
        src = ROOT / "vendor" / "three" / meta
        if src.is_file():
            (dest / "vendor" / "three").mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dest / "vendor" / "three" / meta)
            copied += 1
            total_bytes += src.stat().st_size

    c, b = base_builder._copy_tree(ROOT / "tests", dest / "tests")
    copied += c
    total_bytes += b

    c, b = base_builder._copy_tree(ROOT / "data" / "kernels", dest / "data" / "kernels")
    copied += c
    total_bytes += b
    oe_src = ROOT / "data" / "orbital_elements.json"
    if oe_src.is_file():
        (dest / "data").mkdir(parents=True, exist_ok=True)
        shutil.copy2(oe_src, dest / "data" / "orbital_elements.json")
        copied += 1
        total_bytes += oe_src.stat().st_size

    # Curated OpenSpace assets (skip raw OpenSpace Lua `assets/` scripts; keep all data/models/textures)
    os_files = base_builder._collect_openspace_files("full")
    for src in os_files:
        rel = src.relative_to(ROOT)
        if rel.as_posix().startswith("data/openspace-0.22.1/assets/"):
            continue
        target = dest / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        if (
            src.suffix.lower() in (".speck", ".off")
            and src.stat().st_size >= GZ_THRESHOLD_BYTES
        ):
            gz_target = target.with_suffix(target.suffix + ".gz")
            with src.open("rb") as f_in, gzip.open(gz_target, "wb", compresslevel=6) as f_out:
                shutil.copyfileobj(f_in, f_out, length=1024 * 1024)
            copied += 1
            compressed += 1
            total_bytes += gz_target.stat().st_size
        else:
            shutil.copy2(src, target)
            copied += 1
            total_bytes += target.stat().st_size

    # Write Hugging Face Space metadata & container files
    (dest / "README.md").write_text(HF_README, encoding="utf-8")
    (dest / ".gitattributes").write_text(HF_GITATTRIBUTES, encoding="utf-8")
    (dest / ".gitignore").write_text(HF_GITIGNORE, encoding="utf-8")
    (dest / ".dockerignore").write_text(HF_DOCKERIGNORE, encoding="utf-8")
    (dest / "Dockerfile").write_text(HF_DOCKERFILE, encoding="utf-8")
    (dest / "hf_boot.py").write_text(HF_BOOT_PY, encoding="utf-8")
    for meta in ("README.md", ".gitattributes", ".gitignore", ".dockerignore", "Dockerfile", "hf_boot.py"):
        total_bytes += (dest / meta).stat().st_size

    summary = {
        "name": "Antariksha-HF-Space",
        "version": "1.0.0",
        "dest": str(dest),
        "filesWritten": copied + 6,
        "gzippedCatalogs": compressed,
        "totalMB": round(total_bytes / (1024 * 1024), 2),
        "under1GBLimit": total_bytes < 980 * 1024 * 1024,
    }
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Build standalone Hugging Face Space folder")
    parser.add_argument("--dest", default="hf-space", help="Destination folder (default: hf-space)")
    parser.add_argument("--no-clean", action="store_true")
    args = parser.parse_args()
    dest = Path(args.dest)
    if not dest.is_absolute():
        dest = ROOT / dest
    print(json.dumps(build_hf_space(dest, clean=not args.no_clean), indent=2))


if __name__ == "__main__":
    main()
