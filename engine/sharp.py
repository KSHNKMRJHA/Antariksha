"""Very sharp pictures of the ground, read piece by piece from the files of the satellite company.

data/sharp/index.json lists the scenes. Each one is a large GeoTIFF (about 17,400 by 17,400 pixels) that
holds smaller copies of itself, cut into JPEG squares of 512 pixels. So nothing has to be loaded as a whole:
the head of the file says where each square lies, and one short request brings one square.
"""
from __future__ import annotations

import json
import struct
import threading
import urllib.request
from collections import OrderedDict
from functools import lru_cache
from pathlib import Path

UA = {"User-Agent": "Antariksha-Studio"}
FIRST_PIECE = 128 << 10
KEEP = 400                           # squares kept in memory, about 50 KB each
_data: Path | None = None
_squares: OrderedDict[tuple, bytes] = OrderedDict()
_guard = threading.Lock()


def configure(data_dir: Path) -> None:
    global _data
    _data = Path(data_dir)


@lru_cache(maxsize=1)
def index() -> dict:
    path = _data / "sharp" / "index.json"
    return json.loads(path.read_text("utf-8")) if path.is_file() else {"sharp": [], "radar": []}


def _piece(url: str, start: int, length: int) -> bytes:
    req = urllib.request.Request(url, headers={**UA, "Range": f"bytes={start}-{start + length - 1}"})
    with urllib.request.urlopen(req, timeout=30) as reply:
        if reply.status != 206:
            raise ValueError("The source does not send pieces.")
        return reply.read(length)


class _Head:
    """The start of the file, and more of it when it is asked for."""

    def __init__(self, url: str):
        self.url, self.data = url, _piece(url, 0, FIRST_PIECE)

    def __call__(self, start: int, length: int) -> bytes:
        if start + length <= len(self.data):
            return self.data[start:start + length]
        return _piece(self.url, start, length)


@lru_cache(maxsize=32)
def levels(url: str) -> list[dict]:
    """The copies of the picture, the largest first: size, and where each square lies."""
    head = _Head(url)
    big = {b"II*\0": False, b"II+\0": True}.get(head(0, 4))      # BigTIFF counts with 8 bytes instead of 4
    if big is None:
        raise ValueError("The source sent something unexpected.")
    step, count_at, entry = (20, 8, "<HHQQ") if big else (12, 2, "<HHII")
    word, letter = (8, "Q") if big else (4, "I")
    out, at = [], struct.unpack("<" + letter, head(8 if big else 4, word))[0]
    while at and len(out) < 40:
        count = struct.unpack("<Q" if big else "<H", head(at, count_at))[0]
        if count > 200:
            raise ValueError("The source sent something unexpected.")
        raw, tags = head(at + count_at, count * step + word), {}
        for i in range(count):
            tag, kind, n, value = struct.unpack(entry, raw[i * step:(i + 1) * step])
            size = {1: 1, 2: 1, 3: 2, 4: 4, 7: 1, 16: 8}.get(kind, 8) * n
            inside = raw[i * step + step - word:i * step + step - word + size] if size <= word else None
            tags[tag] = (kind, n, value, inside)
        at = struct.unpack("<" + letter, raw[-word:])[0]
        if 347 not in tags or 324 not in tags:
            continue                                     # a mask, not a picture

        def numbers(tag):
            kind, n, value, inside = tags[tag]
            code = {3: "H", 4: "I", 16: "Q"}[kind]
            size = struct.calcsize(code)
            return struct.unpack(f"<{n}{code}", inside if inside is not None else head(value, n * size))

        if numbers(259)[0] != 7:
            continue
        _, n, value, _ = tags[347]
        out.append({"w": numbers(256)[0], "h": numbers(257)[0], "tile": numbers(322)[0], "starts": numbers(324), "sizes": numbers(325),
                    "tables": head(value, n)})
    return out


def scene(sid: str) -> dict | None:
    s = next((x for x in index()["sharp"] if x["id"] == sid), None)
    if not s:
        return None
    return {**s, "levels": [{"w": x["w"], "h": x["h"], "tile": x["tile"]} for x in levels(s["url"])]}


def square(sid: str, level: int, x: int, y: int) -> bytes | None:
    """One square as a JPEG file of its own. The tables that all squares share are put back in."""
    key = (sid, level, x, y)
    with _guard:
        if key in _squares:
            _squares.move_to_end(key)
            return _squares[key]
    s = next((v for v in index()["sharp"] if v["id"] == sid), None)
    if not s:
        return None
    all_ = levels(s["url"])
    if not 0 <= level < len(all_):
        return None
    lv = all_[level]
    across, down = -(-lv["w"] // lv["tile"]), -(-lv["h"] // lv["tile"])
    if not (0 <= x < across and 0 <= y < down) or not lv["sizes"][y * across + x]:
        return None
    raw = _piece(s["url"], lv["starts"][y * across + x], lv["sizes"][y * across + x])
    data = lv["tables"][:-2] + raw[2:]                   # tables without their end mark, square without its start mark
    with _guard:
        _squares[key] = data
        while len(_squares) > KEEP:
            _squares.popitem(last=False)
    return data
