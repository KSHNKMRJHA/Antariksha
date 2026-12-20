"""Download spacecraft trajectory data from the OpenSpace sync server.

    python tools/fetch_missions.py            # all missions -> claude/missions/
    python tools/fetch_missions.py voyager1_spice newhorizons_kernels

Mirrors OpenSpace's HttpSynchronization: asks the repository for the file list
of (identifier, version) and downloads only what trajectories need:
SPK ephemerides (.bsp), frame/constant kernels (.tf/.tpc/.tls) and JPL
Horizons tables (.hrz). Attitude (.bc), instrument (.ti) and video files are
skipped. Resumable: files whose size already matches are not fetched again.
Files keep their original bytes; a manifest records source URL, size and SHA-256.
"""

from __future__ import annotations

import concurrent.futures as cf
import hashlib
import json
import sys
import time
import urllib.request
from pathlib import Path

REPO = "https://liu-se.bigbang.openspaceproject.com/request?identifier={}&file_version={}&application_version=1"
OUT = Path(__file__).resolve().parents[1] / "missions"
KEEP = {"bsp", "bpc", "tf", "tpc", "tls", "hrz"}
SETS = [
    ("voyager1_spice", 2), ("voyager2_spice", 2), ("voyager_horizons", 1),
    ("pioneer_10_spice", 1), ("pioneer_11_spice", 1), ("pioneer_horizons", 1),
    ("newhorizons_kernels", 1), ("newhorizons_horizons", 1), ("juno_kernels", 3),
    ("dawn_kernels", 3), ("vesta_kernels", 1), ("rosetta_kernels", 2), ("messenger_spice", 2),
    ("osirisrex_kernels", 4), ("juice_kernels", 2), ("bepicolombo_kernels", 1), ("insight_kernels", 1),
    ("perseverance_kernels", 2), ("solarorbiter_kernels", 1), ("soho_kernels", 1), ("sdo_kernels", 1),
    ("stereo_a_kernels", 1), ("apollo_spice", 2), ("apollo_11_spice", 1), ("artemis_1_kernels", 1),
    ("artemis_2_kernels", 1), ("oumuamua_horizons", 3), ("borisov_horizons", 3), ("atlas_horizons", 1),
]
UA = {"User-Agent": "AntarikshaStudio-sync/1.0"}
# Spacecraft / small-body 3D models (`--models`): GLB/FBX/OBJ+MTL with textures, files <= 96 MB.
MODEL_SETS = [
    ("voyager_model", 2), ("newhorizons_model", 2), ("juno_model", 2), ("dawn_model", 2), ("rosetta_model", 5),
    ("messenger_model", 2), ("osirisrex_models", 3), ("juice_models", 1), ("bepicolombo_models", 1),
    ("insight_models", 2), ("perseverance_models", 2), ("solarorbiter_models", 1), ("soho_models", 1),
    ("sdo_models", 1), ("stereo_a_models", 1), ("pioneer_10_11_model", 3), ("artemis_1_models", 1),
    ("artemis_2_models", 2), ("bennu_models", 2),
]
MODEL_KEEP = {"glb", "gltf", "bin", "fbx", "obj", "mtl", "png", "jpg", "jpeg"}
MODEL_MAX = 96 * 1024 * 1024


def file_list(ident: str, version: int) -> list[str]:
    req = urllib.request.Request(REPO.format(ident, version), headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        return [u for u in r.read().decode().split() if u.startswith("http")]


def fetch(url: str, dst: Path, max_bytes: int = 0) -> tuple[str, int, str]:
    req = urllib.request.Request(url, headers=UA)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                size = int(r.headers.get("Content-Length") or 0)
                if dst.is_file() and size and dst.stat().st_size == size:
                    return url, size, "skip"
                if max_bytes and size > max_bytes:
                    return url, 0, "too-big"
                dst.parent.mkdir(parents=True, exist_ok=True)
                tmp = dst.with_name(dst.name + ".part")
                with tmp.open("wb") as fh:
                    while chunk := r.read(1 << 20):
                        fh.write(chunk)
                if size and tmp.stat().st_size != size:
                    raise OSError("short read")
                tmp.replace(dst)
                return url, dst.stat().st_size, "ok"
        except OSError as exc:
            if attempt == 3:
                return url, 0, f"fail: {exc}"
            time.sleep(2 + attempt * 3)
    return url, 0, "fail"


def sha256(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 22), b""):
            h.update(chunk)
    return h.hexdigest()


def main(only: list[str]) -> None:
    models = "--models" in only
    only = [o for o in only if not o.startswith("--")]
    pool = MODEL_SETS if models else SETS
    keep = MODEL_KEEP if models else KEEP
    base = OUT / "models" if models else OUT
    sets = [s for s in pool if not only or s[0] in only]
    jobs = []
    for ident, version in sets:
        try:
            urls = file_list(ident, version)
        except OSError as exc:
            print(f"! {ident}: {exc}", flush=True)
            continue
        for u in urls:
            name = u.rsplit("/", 1)[-1]
            if name.rsplit(".", 1)[-1].lower() in keep:
                jobs.append((ident, version, u, base / ident / str(version) / name))
    print(f"{len(jobs)} files from {len(sets)} sets", flush=True)
    done, failed = 0, []
    manifest_path = base / "MANIFEST.json"
    manifest = json.loads(manifest_path.read_text("utf-8")) if manifest_path.is_file() else {}
    with cf.ThreadPoolExecutor(6) as ex:
        futs = {ex.submit(fetch, u, d, MODEL_MAX if models else 0): (i, v, u, d) for i, v, u, d in jobs}
        for fut in cf.as_completed(futs):
            ident, version, url, dst = futs[fut]
            _, size, status = fut.result()
            done += 1
            if status.startswith("fail"):
                failed.append(url)
            elif status == "too-big":
                pass
            else:
                rel = dst.relative_to(base).as_posix()
                if rel not in manifest or manifest[rel]["bytes"] != size:
                    manifest[rel] = {"set": ident, "version": version, "url": url, "bytes": size, "sha256": sha256(dst)}
            if done % 10 == 0 or done == len(jobs):
                print(f"  {done}/{len(jobs)} · {sum(m['bytes'] for m in manifest.values()) / 1e9:.2f} GB · {len(failed)} failed", flush=True)
    manifest_path.write_text(json.dumps(manifest, indent=1), encoding="utf-8")
    if failed:
        print("Failed:\n  " + "\n  ".join(failed))


if __name__ == "__main__":
    main(sys.argv[1:])
