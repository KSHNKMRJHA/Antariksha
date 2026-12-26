#!/usr/bin/env python3
"""Makes data/ground/: the Moon's ground close up, for web/ground.js.

    python tools/fetch_ground.py southpole|chandrayaan3|change6 [--raw FOLDER]

Sources (public domain, NASA):
  southpole     LOLA height map of the south polar region, 40 m, slope corrected (Barker et al. 2023,
                doi.org/10.60903/gsfcpgda-lola-spole) and the map of places that never see the Sun (20 m)
  chandrayaan3  LROC NAC height model VIKRAMSITE1, 3 m, and its photo map M1443025251, 1 m
  change6       LROC NAC height model CHANGE6, 4 m, and its photo map M1487691414, 1.1 m

Next to the place itself the numbers are those of the source files, bit for bit. The land around it is
averaged to bigger steps. Heights are stored as float32 in .hgt files: every row as differences of the raw
bits, the four bytes in planes, zlib. Photos are 8-bit PNG files. Only what is needed is fetched; LROC allows
few requests an hour, so its files are fetched whole, one after the other, and kept in the raw folder.
Needs numpy, pillow, tifffile, imagecodecs.
"""
from __future__ import annotations

import argparse
import io
import json
import time
import urllib.request
import zlib
from concurrent.futures import ThreadPoolExecutor
from math import cos, radians, sin, sqrt, tan, pi
from pathlib import Path

import numpy as np
import tifffile
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "data" / "ground"
UA = {"User-Agent": "Antariksha-Studio"}
MOON = 1737400.0
LOLA = "https://pgda.gsfc.nasa.gov/data/LOLA_20mpp/"
LROC = "https://pds.lroc.im-ldi.com/data/LRO-L-LROC-5-RDR-V1.0/LROLRC_2001/"
Image.MAX_IMAGE_PIXELS = None

SITES = {
    "chandrayaan3": {"dtm": "DATA/SDP/NAC_DTM/VIKRAMSITE1/NAC_DTM_VIKRAMSITE1.TIF", "photo": "EXTRAS/BROWSE/NAC_DTM/VIKRAMSITE1/NAC_DTM_VIKRAMSITE1_M1443025251_100CM.TIF", "lat": -69.3733, "lon": 32.3189},
    "change6": {"dtm": "DATA/SDP/NAC_DTM/CHANGE6/NAC_DTM_CHANGE6.TIF", "photo": "EXTRAS/BROWSE/NAC_DTM/CHANGE6/NAC_DTM_CHANGE6_M1487691414_110CM.TIF", "lat": -41.6385, "lon": 206.0148},
}


# ── files ─────────────────────────────────────────────────────────────────
class Far(io.RawIOBase):
    """A file on a server, read in ranges."""

    def __init__(self, url: str):
        self.url, self.at, self.kept = url, 0, {}
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA, method="HEAD"), timeout=60) as r:
            self.size = int(r.headers["Content-Length"])

    def readable(self): return True
    def seekable(self): return True
    def tell(self): return self.at

    def seek(self, offset, whence=0):
        self.at = offset + (0, self.at, self.size)[whence]
        return self.at

    def fetch(self, start: int, length: int) -> bytes:
        for attempt in range(4):
            try:
                with urllib.request.urlopen(urllib.request.Request(self.url, headers={**UA, "Range": f"bytes={start}-{start + length - 1}"}), timeout=90) as r:
                    return r.read()
            except OSError:
                time.sleep(2 ** attempt)
        raise OSError(f"no answer for {self.url}")

    def readinto(self, buffer):
        length = min(len(buffer), self.size - self.at)
        block = self.at >> 20
        if (self.at + length - 1) >> 20 == block:
            if block not in self.kept:
                self.kept[block] = self.fetch(block << 20, min(1 << 20, self.size - (block << 20)))
            data = self.kept[block][self.at - (block << 20):][:length]
        else:
            data = self.fetch(self.at, length)
        buffer[:len(data)] = data
        self.at += len(data)
        return len(data)


def window(url: str, x0: int, y0: int, w: int, h: int) -> np.ndarray:
    """A piece of a tiled GeoTIFF on a server."""
    far = Far(url)
    page = tifffile.TiffFile(far).pages[0]
    th, tw = page.tile
    across = -(-page.shape[1] // tw)
    out = np.empty((h, w), page.dtype)

    def tile(rc):
        i = rc[0] * across + rc[1]
        return rc, np.squeeze(page.decode(far.fetch(page.dataoffsets[i], page.databytecounts[i]), i)[0])

    cells = [(r, c) for r in range(y0 // th, (y0 + h - 1) // th + 1) for c in range(x0 // tw, (x0 + w - 1) // tw + 1)]
    with ThreadPoolExecutor(4) as pool:
        for (r, c), data in pool.map(tile, cells):
            ya, yb, xa, xb = max(y0, r * th), min(y0 + h, r * th + th), max(x0, c * tw), min(x0 + w, c * tw + tw)
            out[ya - y0:yb - y0, xa - x0:xb - x0] = data[ya - r * th:yb - r * th, xa - c * tw:xb - c * tw]
    return out


def whole(url: str, path: Path) -> Path:
    if not path.is_file():
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_suffix(".part")
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r, part.open("wb") as f:
            while block := r.read(1 << 22):
                f.write(block)
        part.rename(path)
        time.sleep(20)
    return path


def heights(path: Path, a: np.ndarray) -> int:
    bits = np.ascontiguousarray(a, "<f4").view("<u4")
    step = bits.copy()
    step[:, 1:] -= bits[:, :-1]
    data = zlib.compress(step.view("u1").reshape(-1, 4).T.tobytes(), 9)
    path.write_bytes(data)
    back = np.frombuffer(zlib.decompress(data), "u1").reshape(4, -1).T.copy().view("<u4").reshape(a.shape)
    assert np.array_equal(np.cumsum(back, axis=1, dtype="u4"), bits), "not lossless"
    return len(data)


def coarse(a: np.ndarray, k: int) -> np.ndarray:
    """Averages of k by k cells; cells without data (NaN) do not count."""
    h, w = a.shape[0] // k, a.shape[1] // k
    out = np.full((h, w), np.nan, "f4")
    with np.errstate(all="ignore"):
        import warnings
        warnings.simplefilter("ignore", RuntimeWarning)
        for y in range(h):
            out[y] = np.nanmean(a[y * k:y * k + k, :w * k].reshape(k, w, k), axis=(0, 2))
    return out


def calm(a: np.ndarray, limit: float) -> np.ndarray:
    """Takes out single towers of the averaged land: faults at the edge of the photo pair, not mountains."""
    shifted = [np.roll(a, (dy, dx), (0, 1)) for dy in (-2, 0, 2) for dx in (-2, 0, 2) if dy or dx]
    with np.errstate(all="ignore"):
        middle = np.nanmedian(np.stack(shifted), axis=0)
    return np.where(np.abs(a - middle) > limit, np.float32("nan"), a)


def polar(lat: float, lon: float) -> tuple[float, float]:
    """South polar stereographic, metres, true scale at the pole."""
    r = 2 * MOON * tan((pi / 2 + radians(lat)) / 2)
    return r * sin(radians(lon)), r * cos(radians(lon))


# ── the places ────────────────────────────────────────────────────────────
def southpole(_raw: Path) -> dict:
    out = OUT / "southpole"
    out.mkdir(parents=True, exist_ok=True)
    near = window(LOLA + "LDEM_80S_40MPP_ADJ.TIF", 7600 - 2560, 7600 - 2560, 5120, 5120)
    heights(out / "near.hgt", near)
    all_ = window(LOLA + "LDEM_80S_80MPP_ADJ.TIF", 0, 0, 7600, 7600)
    far = coarse(all_, 4)
    heights(out / "far.hgt", far)
    dark = window(LOLA + "LPSR_80S_20MPP_ADJ.TIF", 15200 - 5120, 15200 - 5120, 10240, 10240)
    dark = coarse(np.nan_to_num(dark).astype("f4"), 2)
    Image.fromarray((np.clip(dark, 0, 1) * 255).round().astype("u1")).save(out / "dark.png", optimize=True)
    return {"near": {"file": "near.hgt", "x": -102400, "y": 102400, "step": 40, "w": 5120, "h": 5120},
            "far": {"file": "far.hgt", "x": -304000, "y": 304000, "step": 320, "w": 1900, "h": 1900},
            "dark": {"file": "dark.png", "x": -102400, "y": 102400, "step": 40, "w": 5120, "h": 5120},
            "source": [LOLA + n for n in ("LDEM_80S_40MPP_ADJ.TIF", "LDEM_80S_80MPP_ADJ.TIF", "LPSR_80S_20MPP_ADJ.TIF")]}


def grid(page) -> dict:
    """Place of the first cell's corner and how the map is drawn, from the GeoTIFF tags."""
    tags = {t.code: t.value for t in page.tags if t.code in (33550, 33922, 34735, 34736)}
    keys = tags[34735]
    return {"x": tags[33922][3], "y": tags[33922][4], "step": tags[33550][0], "keys": dict(zip(keys[4::4], zip(keys[5::4], keys[7::4]))), "doubles": tags[34736]}


def project(g: dict, lat: float, lon: float) -> tuple[float, float]:
    """The place of a point on the map, metres, with the projection of the file."""
    kind = g["keys"][3075][1]
    val = lambda key, default=0.0: g["doubles"][g["keys"][key][1]] if key in g["keys"] else default
    if kind == 15:                     # polar stereographic, true scale at its own latitude
        lat0, lon0 = val(3081), val(3095)
        k = (1 + sin(abs(radians(lat0)))) / 2
        r = 2 * MOON * k * tan((pi / 2 - abs(radians(lat))) / 2)
        a = radians(lon - lon0)
        return r * sin(a), r * cos(a) * (1 if lat0 < 0 else -1)
    if kind == 17:                     # equirectangular
        lat1, lon0 = val(3078), val(3088, val(3080))
        return MOON * radians((lon - lon0 + 180) % 360 - 180) * cos(radians(lat1)), MOON * radians(lat - val(3081))
    raise SystemExit(f"projection {kind} is new here: {g}")


def site(name: str, raw: Path) -> dict:
    s, out = SITES[name], OUT / name
    out.mkdir(parents=True, exist_ok=True)
    with tifffile.TiffFile(whole(LROC + s["dtm"], raw / name / "dtm.tif")) as f:
        page = f.pages[0]
        g, land = grid(page), page.asarray().astype("f4", copy=False)
    land = np.where(land < -1e30, np.float32("nan"), land)
    cx, cy = project(g, s["lat"], s["lon"])
    print(name, g, "lander at", cx, cy, "heights", land.shape, np.nanmin(land), np.nanmax(land))

    def cut(g: dict, shape, size: int):
        col = max(0, min(shape[1] - size, round((cx - g["x"]) / g["step"]) - size // 2))
        row = max(0, min(shape[0] - size, round((g["y"] - cy) / g["step"]) - size // 2))
        return row, col, {"x": g["x"] + col * g["step"], "y": g["y"] - row * g["step"], "step": g["step"], "w": size, "h": size}

    row, col, near = cut(g, land.shape, 2048)
    heights(out / "near.hgt", land[row:row + 2048, col:col + 2048])
    far = calm(coarse(land, 8), 4 * 8 * g["step"] / 3)
    heights(out / "far.hgt", far)
    facts = {"near": {"file": "near.hgt", **near}, "far": {"file": "far.hgt", "x": g["x"], "y": g["y"], "step": g["step"] * 8, "w": far.shape[1], "h": far.shape[0]},
             "lander": [cx, cy], "source": [LROC + s["dtm"], LROC + s["photo"]]}
    del land
    with tifffile.TiffFile(whole(LROC + s["photo"], raw / name / "photo.tif")) as f:
        page = f.pages[0]
        p, photo = grid(page), page.asarray()
    print("photo", p["x"], p["y"], p["step"], photo.shape, photo.dtype, photo.min(), photo.max())
    if photo.dtype != np.uint8:
        raise SystemExit("the photo is not 8 bit: look at it first")
    row, col, place = cut(p, photo.shape, 4096)
    Image.fromarray(photo[row:row + 4096, col:col + 4096]).save(out / "photo.png", optimize=True)
    facts["levels"] = [round(float(v) / 255, 3) for v in np.percentile(photo[row:row + 4096, col:col + 4096], (0.3, 99.7))]
    k = 8
    wide = photo[:photo.shape[0] // k * k, :photo.shape[1] // k * k]
    wide = wide.reshape(wide.shape[0] // k, k, -1, k).mean((1, 3)).round().astype("u1")
    Image.fromarray(wide).save(out / "wide.png", optimize=True)
    facts["photo"] = {"file": "photo.png", **place}
    facts["wide"] = {"file": "wide.png", "x": p["x"], "y": p["y"], "step": p["step"] * k, "w": wide.shape[1], "h": wide.shape[0]}
    return facts


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("place", choices=["southpole", *SITES])
    ap.add_argument("--raw", type=Path, default=Path("raw-ground"))
    args = ap.parse_args()
    facts = southpole(args.raw) if args.place == "southpole" else site(args.place, args.raw)
    (OUT / args.place / "grid.json").write_text(json.dumps(facts, indent=1) + "\n", "utf-8")
    for f in sorted((OUT / args.place).iterdir()):
        print(f.name, f"{f.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
