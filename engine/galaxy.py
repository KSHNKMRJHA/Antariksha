"""Milky Way volume levels for the Studio ray-marcher.

Source: OpenSpace ``milkyway_volume_data/1/MilkyWayRGBAVolume1024x1024x128.raw``
(NAOJ simulation, RGBA8, x fastest then y then z, values square-root encoded).

Levels (the source file is never modified; downsampled copies are cached):
  low     256 x 256 x 32    8 MB   (any GPU)
  medium  512 x 512 x 64   64 MB   (OpenSpace's own default is 0.4x = 410x410x51)
  full   1024 x 1024 x 128 512 MB  (the original file, streamed as-is)

Downsampling averages in linear space (square, mean, square root) so the
encoding the shader expects is preserved and bright arms are not dimmed.
"""

from __future__ import annotations

import threading
from pathlib import Path

import atlas_core as core

DIMS = (1024, 1024, 128)
LEVELS = {"low": 4, "medium": 2, "full": 1}
_LOCK = threading.Lock()


def source() -> Path:
    return core.OPENSPACE_HTTP / "milkyway_volume_data" / "1" / "MilkyWayRGBAVolume1024x1024x128.raw"


def available() -> bool:
    return source().is_file() and source().stat().st_size == DIMS[0] * DIMS[1] * DIMS[2] * 4


def dims(level: str) -> tuple[int, int, int]:
    f = LEVELS[level]
    return DIMS[0] // f, DIMS[1] // f, DIMS[2] // f


def level_path(level: str, cache_dir: Path) -> Path:
    """Return the file for a level, building the cached downsample if needed."""
    if level not in LEVELS:
        raise ValueError(f"Unknown level {level!r}; use one of {', '.join(LEVELS)}.")
    if not available():
        raise FileNotFoundError("Milky Way volume data is not installed.")
    f = LEVELS[level]
    if f == 1:
        return source()
    nx, ny, nz = dims(level)
    out = cache_dir / f"milkyway_{nx}x{ny}x{nz}.raw"
    with _LOCK:
        if out.is_file() and out.stat().st_size == nx * ny * nz * 4:
            return out
        import numpy as np

        cache_dir.mkdir(parents=True, exist_ok=True)
        src = np.memmap(source(), dtype=np.uint8, mode="r").reshape(DIMS[2], DIMS[1], DIMS[0], 4)
        tmp = out.with_suffix(".part")
        with tmp.open("wb") as fh:
            for z in range(nz):
                slab = src[z * f:(z + 1) * f].astype(np.float32) / 255.0
                slab *= slab
                block = slab.reshape(f, ny, f, nx, f, 4).mean(axis=(0, 2, 4))
                fh.write((np.sqrt(block) * 255.0 + 0.5).clip(0, 255).astype(np.uint8).tobytes())
        tmp.replace(out)
        return out
