"""Read-only asset preparation for Antariksha Android mobile/ workspace.

Reads strictly from `final/v1.2` without modifying `final/v1.0`, `final/v1.2`, or root `server.py`.
Exports catalog/body/orbit metadata for pure-JS offline use, copies web & v2_cards assets
into `mobile/public/`, and partitions the full 1.21 GB curated OpenSpace bundle across two
Android Play Asset Delivery (`install-time`) pack folders without omitting any files.
"""

from __future__ import annotations

import json
import os
import shutil
import sys
from pathlib import Path

MOBILE_ROOT = Path(__file__).resolve().parent.parent
REPO_ROOT = MOBILE_ROOT.parent
V12_ROOT = REPO_ROOT / "final" / "v1.2"

if not (V12_ROOT / "server.py").is_file():
    raise FileNotFoundError(f"Expected read-only baseline at {V12_ROOT}")

sys.path.insert(0, str(V12_ROOT))
import server  # noqa: E402


def _copy_if_changed(src: Path, dst: Path) -> bool:
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.exists() and dst.stat().st_size == src.stat().st_size and int(dst.stat().st_mtime) == int(src.stat().st_mtime):
        return False
    shutil.copy2(src, dst)
    return True


def _copy_tree(src: Path, dst: Path) -> tuple[int, int]:
    count = 0
    bytes_total = 0
    if not src.exists():
        return count, bytes_total
    for p in src.rglob("*"):
        if not p.is_file() or "__pycache__" in p.parts:
            continue
        rel = p.relative_to(src)
        _copy_if_changed(p, dst / rel)
        count += 1
        bytes_total += p.stat().st_size
    return count, bytes_total


def export_metadata() -> None:
    out_dir = MOBILE_ROOT / "src" / "generated"
    out_dir.mkdir(parents=True, exist_ok=True)

    os_root = V12_ROOT / "data" / "openspace-0.22.1"
    point_catalogs = {}
    for cid, p in server.POINT_CATALOGS.items():
        if isinstance(p, Path) and p.is_file():
            point_catalogs[cid] = "/data/openspace-0.22.1/" + p.relative_to(os_root).as_posix()

    label_paths = {}
    for cid, p in server.CATALOG_LABEL_PATHS.items():
        if isinstance(p, Path) and p.is_file():
            label_paths[cid] = "/data/openspace-0.22.1/" + p.relative_to(os_root).as_posix()

    sat_feeds = {
        fid: {"label": label, "url": f"/data/openspace-0.22.1/sync/url/{rel}"}
        for fid, (label, rel) in server.SATELLITE_FEEDS.items()
    }

    orbital_elements = json.loads((V12_ROOT / "data" / "orbital_elements.json").read_text(encoding="utf-8"))

    # Pre-index OpenSpace 3D model inventory & catalog directory inventory for zero-lag Kotlin/JS startup
    models_inv = server.openspace_model_inventory()
    catalog_inv = server.openspace_inventory()

    payload = {
        "version": "1.2.0",
        "bodies": server.BODIES,
        "spiceTargets": server.SPICE_TARGETS,
        "catalogMeta": server.CATALOG_META,
        "constellationLookup": server.CONSTELLATION_LOOKUP,
        "zodiacConstellations": sorted(server.ZODIAC_CONSTELLATIONS),
        "pointCatalogUrls": point_catalogs,
        "labelPathUrls": label_paths,
        "satelliteFeeds": sat_feeds,
        "orbitalElements": orbital_elements,
        "modelsInventory": models_inv,
        "catalogInventory": catalog_inv,
    }
    meta_json = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    (out_dir / "atlas_metadata.json").write_text(meta_json, encoding="utf-8")
    pub_data = MOBILE_ROOT / "public" / "data"
    pub_data.mkdir(parents=True, exist_ok=True)
    (pub_data / "atlas_metadata.json").write_text(meta_json, encoding="utf-8")
    print(f"Exported metadata: {(out_dir / 'atlas_metadata.json').stat().st_size // 1024} KB")


def copy_base_public() -> None:
    pub = MOBILE_ROOT / "public"
    pub.mkdir(parents=True, exist_ok=True)
    for name in ("favicon.svg", "brand-icon.png", "brand-icon-192.png", "site.webmanifest"):
        _copy_if_changed(V12_ROOT / name, pub / name)

    c_v2, b_v2 = _copy_tree(V12_ROOT / "data" / "v2_cards", pub / "data" / "v2_cards")
    # Also copy tiny orbital_elements & draco/basis WASM decoders used by Three.js loaders
    _copy_if_changed(V12_ROOT / "data" / "orbital_elements.json", pub / "data" / "orbital_elements.json")
    for sub in ("draco", "basis"):
        _copy_tree(
            V12_ROOT / "vendor" / "three" / "examples" / "jsm" / "libs" / sub,
            pub / "vendor" / "three" / "examples" / "jsm" / "libs" / sub,
        )
    print(f"Base public synced: v2_cards={c_v2} files ({b_v2 / 1e6:.1f} MB)")


def split_openspace_pad_packs() -> None:
    src_os = V12_ROOT / "data" / "openspace-0.22.1"
    pack_media = MOBILE_ROOT / "android" / "pack_openspace_media" / "src" / "main" / "assets" / "data" / "openspace-0.22.1"
    pack_univ = MOBILE_ROOT / "android" / "pack_universe_catalogs" / "src" / "main" / "assets" / "data" / "openspace-0.22.1"

    m_files = m_bytes = u_files = u_bytes = 0
    manifest_map: dict[str, str] = {}

    for p in sorted(src_os.rglob("*")):
        if not p.is_file() or "__pycache__" in p.parts:
            continue
        rel = p.relative_to(src_os).as_posix()
        ext = p.suffix.lower()
        is_univ = ext in (".speck", ".off", ".label") or rel.startswith("sync/http/digitaluniverse_")
        # Keep constellation art PNGs/JPEGs with media while catalog text files go to universe
        if is_univ and not rel.startswith("sync/http/digitaluniverse_tully_textures"):
            dst = pack_univ / rel
            pack_name = "universe"
            u_files += 1
            u_bytes += p.stat().st_size
        else:
            dst = pack_media / rel
            pack_name = "media"
            m_files += 1
            m_bytes += p.stat().st_size
        _copy_if_changed(p, dst)
        manifest_map[f"data/openspace-0.22.1/{rel}"] = pack_name

    # Write a fast asset index inside base assets so lookup is O(1)
    idx_out = MOBILE_ROOT / "public" / "data" / "pad_index.json"
    idx_out.write_text(json.dumps(manifest_map, separators=(",", ":")), encoding="utf-8")
    print(f"PAD Pack Media   : {m_files} files ({m_bytes / (1024**2):.2f} MB)")
    print(f"PAD Pack Universe: {u_files} files ({u_bytes / (1024**2):.2f} MB)")
    assert m_bytes < 1500 * 1024 * 1024, "Media pack exceeded 1.5 GB PAD limit"
    assert u_bytes < 1500 * 1024 * 1024, "Universe pack exceeded 1.5 GB PAD limit"


if __name__ == "__main__":
    export_metadata()
    copy_base_public()
    split_openspace_pad_packs()
