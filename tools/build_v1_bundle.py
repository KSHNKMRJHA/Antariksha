"""Package Antariksha v1.2 as a self-contained standalone distribution.

Creates ``final/v1.2`` (by default) containing the runtime code, web assets,
v2 354-card NASA/IAU encyclopedia (`data/v2_cards/`), bundled JS/Python dependencies,
documentation, cloud configs, launch helpers, and curated OpenSpace data actually
required by Antariksha (~1.3 GB instead of the 14+ GB raw OpenSpace mirror).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import server  # noqa: E402

APP_FILES = [
    "server.py",
    "index.html",
    "app.js",
    "scene.js",
    "styles.css",
    "favicon.svg",
    "brand-icon.png",
    "brand-icon-192.png",
    "site.webmanifest",
    "README.md",
    "HOSTING.md",
    "CHANGELOG.md",
    "CONTRIBUTING.md",
    "DATA_OPERATIONS.md",
    "RESEARCH_AND_ROADMAP.md",
    "LICENSE",
    "requirements.txt",
    "requirements-offline.txt",
    ".env.example",
    "Dockerfile",
    ".dockerignore",
    "render.yaml",
    "Launch_Antariksha.bat",
    "start.sh",
]

OPENSPACE_REQUIRED_DIRS = (
    "sync/http/digitaluniverse_constellations_data",
    "sync/http/constellation_images",
    "sync/http/digitaluniverse_tully_textures",
    "sync/http/digitaluniverse_starlabels_speck",
    "sync/http/iss_model",
    "sync/http/tiangong_model",
    "sync/http/phobos_model",
    "sync/http/deimos_model",
    "sync/http/userinterface_maps",
    "attribution",
    "assets",
)

LITE_OMIT_OVER_BYTES = 25 * 1024 * 1024  # 25 MB cap for lightweight web sharing


def _collect_openspace_files(profile: str) -> list[Path]:
    os_root = ROOT / "data" / "openspace-0.22.1"
    if not os_root.is_dir():
        return []
    files: set[Path] = set()

    for kernel_path in server.SPICE_KERNELS:
        if kernel_path.is_file():
            files.add(kernel_path)

    for _, rel in server.SATELLITE_FEEDS.values():
        candidate = server.OPENSPACE_URL / rel
        if candidate.is_file():
            files.add(candidate)

    for key, catalog_path in server.POINT_CATALOGS.items():
        if key.startswith("speck:"):
            continue
        if catalog_path.is_file():
            files.add(catalog_path)

    for label_path in server.CATALOG_LABEL_PATHS.values():
        if label_path.is_file():
            files.add(label_path)

    for rel_dir in OPENSPACE_REQUIRED_DIRS:
        folder = os_root / rel_dir
        if folder.is_dir():
            for p in folder.rglob("*"):
                if p.is_file() and "__pycache__" not in p.parts:
                    files.add(p)

    # Scan server.py, scene.js, and app.js for every literal sync/... asset path
    for filename in ("server.py", "scene.js", "app.js"):
        source_file = ROOT / filename
        if not source_file.is_file():
            continue
        text = source_file.read_text(encoding="utf-8", errors="ignore")
        for match in re.findall(r"sync/[A-Za-z0-9_./()-]+", text):
            candidate = os_root / match
            if candidate.is_file():
                files.add(candidate)

    result = []
    for path in sorted(files):
        if profile == "lite" and path.stat().st_size > LITE_OMIT_OVER_BYTES:
            continue
        result.append(path)
    return result


def _copy_tree(src: Path, dst: Path) -> tuple[int, int]:
    count = 0
    total_bytes = 0
    if not src.exists():
        return count, total_bytes
    for path in src.rglob("*"):
        if not path.is_file() or "__pycache__" in path.parts or path.suffix == ".pyc":
            continue
        rel = path.relative_to(src)
        target = dst / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, target)
        count += 1
        total_bytes += path.stat().st_size
    return count, total_bytes


def build_bundle(dest: Path, profile: str = "full", clean: bool = True) -> dict:
    if clean and dest.exists():
        shutil.rmtree(dest)
    dest.mkdir(parents=True, exist_ok=True)

    copied = 0
    total_bytes = 0

    for filename in APP_FILES:
        src = ROOT / filename
        if src.is_file():
            shutil.copy2(src, dest / filename)
            copied += 1
            total_bytes += src.stat().st_size

    for subdir in ("tests", "vendor/three", "vendor/python", "data/kernels", "data/v2_cards"):
        c, b = _copy_tree(ROOT / subdir, dest / subdir)
        copied += c
        total_bytes += b

    oe_src = ROOT / "data" / "orbital_elements.json"
    if oe_src.is_file():
        (dest / "data").mkdir(parents=True, exist_ok=True)
        shutil.copy2(oe_src, dest / "data" / "orbital_elements.json")
        copied += 1
        total_bytes += oe_src.stat().st_size

    os_files = _collect_openspace_files(profile)
    os_bytes = 0
    for src in os_files:
        rel = src.relative_to(ROOT)
        target = dest / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, target)
        copied += 1
        sz = src.stat().st_size
        total_bytes += sz
        os_bytes += sz

    manifest = {
        "name": "Antariksha",
        "version": "1.2.0",
        "profile": profile,
        "filesCopied": copied,
        "totalBytes": total_bytes,
        "totalMB": round(total_bytes / (1024 * 1024), 2),
        "openSpaceCuratedFiles": len(os_files),
        "openSpaceCuratedMB": round(os_bytes / (1024 * 1024), 2),
        "entrypoint": "python server.py",
        "checksumSha256": {
            fn: hashlib.sha256((dest / fn).read_bytes()).hexdigest()
            for fn in ("server.py", "index.html", "app.js", "scene.js", "styles.css")
            if (dest / fn).is_file()
        },
    }
    (dest / "PACKAGE_MANIFEST.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description="Build standalone Antariksha v1.2 bundle")
    parser.add_argument("--dest", default="final/v1.2", help="Destination folder (relative to repo root or absolute)")
    parser.add_argument("--profile", choices=("full", "lite"), default="full", help="full (~1.25 GB curated standalone) or lite (<100 MB)")
    parser.add_argument("--no-clean", action="store_true", help="Do not clear destination directory before copying")
    args = parser.parse_args()

    dest_path = Path(args.dest)
    if not dest_path.is_absolute():
        dest_path = ROOT / dest_path
    summary = build_bundle(dest_path, profile=args.profile, clean=not args.no_clean)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
