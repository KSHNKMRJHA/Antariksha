"""The Studio's stars: Gaia DR4 with ESA's Hipparcos catalogue for the brightest ones.

``data/gaia/`` holds the raw answers of ESA's Gaia archive (tools/fetch_gaia.py) and star names by Hipparcos
number (d3-celestial, BSD). This module joins them when the star layer is first opened:

* A Hipparcos star and a Gaia star are the same one when they lie within 4 arcseconds after the
  Hipparcos place is carried to Gaia's epoch, and their brightness agrees.
* The distance comes from the parallax with the smaller error, Gaia's (after its published bias
  correction) or Hipparcos'. Stars whose parallax is not at least five times its error are left out,
  because their place in space is not really known.
* Gaia has no V magnitude and no B-V. Where Hipparcos has none either, they are worked out from
  Gaia's G and BP-RP.
"""

from __future__ import annotations

import gzip
import json
import math
import os
import re
import threading
import zipfile
from functools import lru_cache
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1] / "data" / "gaia"
_kept: Path | None = None  # the joined stars, once configure() has named a folder
_JOINING = threading.Lock()
SOURCE = "Gaia DR4 (ESA/Gaia/DPAC) and Hipparcos (ESA)"
LY = 3.26156
# rows: galactic x, y, z axes in the ICRS (Hipparcos catalogue, vol. 1, 1.5.11)
TO_GALACTIC = np.array([
    [-0.0548755604, -0.8734370902, -0.4838350155],
    [0.4941094279, -0.4448296300, 0.7469822445],
    [-0.8676661490, -0.1980763734, 0.4559837762],
])
GREEK = dict(zip("αβγδεζηθικλμνξοπρστυφχψω", (
    "Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho Sigma Tau "
    "Upsilon Phi Chi Psi Omega").split()))
FIELDS = {"source_id": "i8", "matched_source_id": "i8", "hip": "i8", "hd": "i8"}


def configure(cache_dir: Path) -> None:
    global _kept
    _kept = Path(cache_dir) / "stars.npz"


def available() -> bool:
    return all((ROOT / f"{n}.csv.gz").is_file() for n in ("stars", "hipparcos"))


def _lines(name: str) -> list[str]:
    path = ROOT / f"{name}.csv.gz"
    return gzip.decompress(path.read_bytes()).decode("utf-8").splitlines() if path.is_file() else []


def _table(name: str, wanted: tuple[str, ...]) -> dict[str, np.ndarray]:
    """Number columns of one answer; an empty field is NaN (0 for the whole-number ids)."""
    lines = _lines(name)
    if len(lines) < 2:
        return {c: np.zeros(0, FIELDS.get(c, "f8")) for c in wanted}
    header = lines[0].split(",")
    where = [header.index(c) for c in wanted]
    columns = list(zip(*[[r[i] for i in where] for r in (line.split(",") for line in lines[1:])]))
    out = {}
    for c, values in zip(wanted, columns):
        whole = c in FIELDS
        if c == "unreliable_astrometry":
            out[c] = np.array(values) != "false"
        else:
            out[c] = np.array([v or ("0" if whole else "nan") for v in values]).astype(FIELDS.get(c, "f8"))
    return out


def _unit(ra: np.ndarray, dec: np.ndarray) -> np.ndarray:
    a, d = np.radians(ra), np.radians(dec)
    return np.stack([np.cos(d) * np.cos(a), np.cos(d) * np.sin(a), np.sin(d)], axis=-1)


def _nearest(ra, dec, mag, to_ra, to_dec, to_mag, radius: float, spread: float) -> np.ndarray:
    """For every place the index of the closest target within radius (arcsec) and spread (mag), or -1."""
    order = np.argsort(to_dec)
    target, places = _unit(to_ra[order], to_dec[order]), _unit(ra, dec)
    first = np.searchsorted(to_dec[order], dec - radius / 3600)
    last = np.searchsorted(to_dec[order], dec + radius / 3600)
    limit = (math.radians(radius / 3600)) ** 2
    best, found = np.full(len(ra), limit), np.full(len(ra), -1)
    for step in range(int((last - first).max(initial=0))):
        at = first + step
        rows = np.nonzero(at < last)[0]
        at = at[rows]
        gap = ((target[at] - places[rows]) ** 2).sum(axis=1)
        same = (gap < best[rows]) & ~(np.abs(to_mag[order[at]] - mag[rows]) > spread)
        best[rows[same]] = gap[same]
        found[rows[same]] = order[at[same]]
    return found


def visual(g: np.ndarray, colour: np.ndarray) -> np.ndarray:
    """V from G and BP-RP (Gaia documentation, photometric relations with Johnson-Cousins)."""
    x = np.clip(np.nan_to_num(colour, nan=0.8), -0.5, 5.0)
    return g + 0.02704 - 0.01424 * x + 0.2156 * x**2 - 0.01426 * x**3


class Stars:
    """All stars, brightest first. Behaves like a list of records, which are made only when asked for."""

    def __init__(self, columns: dict[str, np.ndarray], names: dict[int, tuple[str, str]], kinds: dict[int, str]):
        self.c = columns
        self.names = names  # row -> (proper name or designation, every name)
        self.kinds = kinds  # hip -> spectral type
        self._runs: dict[tuple[int, int], tuple] = {}  # see columns()
        self.radius = float(np.percentile(columns["pc"], 50)) if len(columns["pc"]) else 0.0

    def __len__(self) -> int:
        return len(self.c["pc"])

    def __iter__(self):
        return (self.record(i) for i in range(len(self)))

    def __getitem__(self, key):
        if isinstance(key, slice):
            return [self.record(i) for i in range(*key.indices(len(self)))]
        return self.record(key if key >= 0 else len(self) + key)

    def record(self, i: int) -> dict:
        c = self.c
        hip, hd, gaia = int(c["hip"][i]), int(c["hd"][i]), int(c["source_id"][i])
        pc, v, plx = float(c["pc"][i]), float(c["v"][i]), float(c["plx"][i])
        absolute = v - 5 * math.log10(pc) + 5
        ids = [f"HIP {hip}" if hip else "", f"HD {hd}" if hd else "", f"Gaia DR4 {gaia}" if gaia else ""]
        out = {
            "x": float(c["x"][i]), "y": float(c["y"][i]), "z": float(c["z"][i]),
            "name": next(n for n in ids if n),
            "identifiers": " · ".join(n for n in ids if n),
            "colorIndex": round(float(c["bv"][i]), 3),
            "luminosity": 10 ** (0.4 * (4.83 - absolute)),
            "absoluteMagnitude": absolute,
            "apparentMagnitude": v,
            "distanceLy": pc * LY,
            "parallax": plx, "parallaxError": float(c["err"][i]),
            "distanceFrom": "Gaia DR4" if c["from_gaia"][i] else "Hipparcos",
        }
        teff, speed, kind = float(c["teff"][i]), float(c["rv"][i]), self.kinds.get(hip, "")
        if math.isfinite(teff):
            out["temperature"] = round(teff)
        if math.isfinite(speed):
            out["radialVelocity"] = round(speed, 2)
        if kind:
            out["spectralType"] = kind
        if i in self.names:
            out["properName"] = self.names[i][0]
        return out

    def columns(self, rows, direction) -> tuple[dict[str, np.ndarray], dict]:
        """What record() gives, for many stars at once: number columns, and the few words that go with them.

        The sums are those of record(), by the same functions, so that not one bit differs; a run of stars is
        remembered because the page asks for it each time the layer opens. "direction" gives RA and Dec.
        """
        run = (rows.start, rows.stop) if isinstance(rows, range) else None
        hit = self._runs.get(run) if run else None
        if hit:
            return hit
        seats = np.arange(rows.start, rows.stop) if run else np.array(rows, "i8")
        c = {k: a[seats] for k, a in self.c.items()}
        x, y, z = (c[k].tolist() for k in "xyz")
        absolute = [v - 5 * math.log10(pc) + 5 for v, pc in zip(c["v"].tolist(), c["pc"].tolist())]
        sky = [direction(*p) for p in zip(x, y, z)]
        kinds = [self.kinds.get(h, "") for h in c["hip"].tolist()]
        listed = sorted(set(kinds) - {""})
        number = {kind: i + 1 for i, kind in enumerate(listed)}
        number[""] = 0
        nan = math.nan
        out = {
            "x": c["x"], "y": c["y"], "z": c["z"],
            "source_id": c["source_id"], "hip": c["hip"].astype("i4"), "hd": c["hd"].astype("i4"),
            "colorIndex": np.array([round(v, 3) for v in c["bv"].tolist()], "f8"),
            "luminosity": np.array([10 ** (0.4 * (4.83 - a)) for a in absolute], "f8"),
            "absoluteMagnitude": np.array(absolute, "f8"), "apparentMagnitude": c["v"],
            "parallax": c["plx"], "parallaxError": c["err"],
            "temperature": np.array([round(v) if math.isfinite(v) else nan for v in c["teff"].tolist()], "f4"),
            "radialVelocity": np.array([round(v, 2) if math.isfinite(v) else nan for v in c["rv"].tolist()], "f8"),
            "distancePc": np.array([math.hypot(*p) for p in zip(x, y, z)], "f8"),
            "ra": np.array([round(p[0], 4) for p in sky], "f8"), "dec": np.array([round(p[1], 4) for p in sky], "f8"),
            "kind": np.array([number[k] for k in kinds], "u2"), "from_gaia": c["from_gaia"].astype("u1"),
        }
        words = {"kinds": listed, "named": {str(k): self.names[i][0] for k, i in enumerate(seats.tolist()) if i in self.names}}
        if run:
            if len(self._runs) >= 8:
                self._runs.pop(next(iter(self._runs)), None)
            self._runs[run] = out, words
        return out, words

    def search(self, needle: str) -> list[int]:
        """Rows whose name holds the text, or whose HIP, HD or Gaia number is the number in it."""
        needle = needle.casefold().strip()
        rows = {i for i, (_, every) in self.names.items() if needle in every}
        number = re.fullmatch(r"(hip|hd|gaia(?: ?dr4)?)?[ _]*(\d{1,19})", needle)
        if number:
            kind, value = number[1] or "", int(number[2])
            for column, prefix in (("hip", "hip"), ("hd", "hd"), ("source_id", "gaia")):
                if value and value < 2**63 and (not kind or kind.startswith(prefix)):
                    rows.update(np.nonzero(self.c[column] == value)[0].tolist())
        return sorted(rows)

    def named(self) -> list[int]:
        return sorted(self.names)


def _designation(entry: dict) -> str:
    """'Alpha Orionis' style is long; the maps use 'Alpha Ori' and '61 Cyg'."""
    letter = entry.get("bayer", "")
    greek = GREEK.get(letter[:1], letter[:1]) + (f" {letter[1:]}" if letter[1:] else "") if letter else ""
    first = greek or entry.get("flam", "")
    return f"{first} {entry.get('c', '')}".strip() if first else ""


def _stamp() -> str:
    parts = sorted(ROOT.glob("*.gz")) + [Path(__file__)]
    return "|".join(f"{f.name}:{f.stat().st_size}:{f.stat().st_mtime_ns}" for f in parts)


def kept() -> dict[str, np.ndarray] | None:
    """The joined stars of an earlier start, if no file has changed since."""
    if _kept is None:
        return None
    try:
        with np.load(_kept, allow_pickle=False) as file:
            if str(file["stamp"]) == _stamp():
                return {k: file[k] for k in file.files if k != "stamp"}
    except (OSError, ValueError, KeyError, EOFError, zipfile.BadZipFile):
        pass
    return None


def join() -> dict[str, np.ndarray]:
    """Join the tables, which takes some seconds, and keep the result in user/cache/."""
    with _JOINING:
        c = kept()
        if c is not None:
            return c
        c = _join()
        if _kept is not None:
            try:
                _kept.parent.mkdir(parents=True, exist_ok=True)
                new = _kept.with_name(f"stars-{os.getpid()}.npz")
                np.savez(new, stamp=np.array(_stamp()), **c)
                new.replace(_kept)
            except OSError:
                pass  # a read-only folder: join again next time
        return c


@lru_cache(maxsize=1)
def stars() -> Stars:
    c = join()
    return Stars(c, _names(c), _spectral_types())


def _join() -> dict[str, np.ndarray]:
    star = ("source_id", "ra", "dec", "parallax", "parallax_error", "tentative_parallax_bias", "radial_velocity", "phot_g_mean_mag", "bp_rp", "teff", "ruwe", "unreliable_astrometry")
    g = _table("stars", star)
    g["plx"] = g["parallax"] - np.nan_to_num(g["tentative_parallax_bias"])
    # Stars that the archive warns about are mostly double stars. Against Hipparcos their distances are as
    # good as the others', but the stated errors are too small: widened by the misfit of the solution (RUWE).
    warned = g["unreliable_astrometry"]
    g["parallax_error"][warned] *= np.maximum(np.nan_to_num(g["ruwe"][warned], nan=np.inf), 1.0)
    hip = _table("hipparcos", ("hip", "ra", "de", "plx", "e_plx", "pmra", "pmde", "vmag", "b_v", "hd", "plx2", "e_plx2"))
    # two reductions of the same data (1997 and 2007): the one with the smaller error
    newer = np.isfinite(hip["plx2"]) & (hip["e_plx2"] > 0) & ~(hip["e_plx"] <= hip["e_plx2"])
    hip["plx"], hip["e_plx"] = np.where(newer, hip["plx2"], hip["plx"]), np.where(newer, hip["e_plx2"], hip["e_plx"])
    keep = np.isfinite(hip["ra"]) & np.isfinite(hip["vmag"])
    hip = {c: v[keep] for c, v in hip.items()}

    # Hipparcos places are for 1991.25, Gaia's for 2017.5
    years = 2017.5 - 1991.25
    dec = hip["de"] + np.nan_to_num(hip["pmde"]) * years / 3.6e6
    ra = (hip["ra"] + np.nan_to_num(hip["pmra"]) * years / 3.6e6 / np.maximum(np.cos(np.radians(dec)), 1e-6)) % 360.0
    v = visual(g["phot_g_mean_mag"], g["bp_rp"])
    match = _nearest(ra, dec, hip["vmag"], g["ra"], g["dec"], v, 4.0, 1.5)
    taken: set[int] = set()
    for k in np.argsort(hip["vmag"], kind="stable"):  # a Gaia star belongs to the brighter of two
        if match[k] >= 0:
            if match[k] in taken:
                match[k] = -1
            taken.add(int(match[k]))
    pairs = np.nonzero(match >= 0)[0]
    n, alone = len(g["ra"]), np.nonzero(match < 0)[0]
    total = n + len(alone)

    def column(gaia_values, hip_values, over: bool, kind="f8"):
        """Gaia's value, then the stars only Hipparcos has; 'over' puts Hipparcos' value on shared stars."""
        out = np.zeros(total, kind)
        out[:n] = gaia_values
        if over:
            good = pairs[np.isfinite(hip_values[pairs].astype("f8"))]
            out[match[good]] = hip_values[good]
        out[n:] = hip_values[alone]
        return out

    blank, none = np.full(len(ra), np.nan), np.zeros(n)
    colour = g["bp_rp"]
    c = {
        "source_id": column(g["source_id"], np.zeros(len(ra)), False, "i8"),
        "hip": column(none, hip["hip"], True, "i8"), "hd": column(none, hip["hd"], True, "i8"),
        "ra": column(g["ra"], ra, False), "dec": column(g["dec"], dec, False),
        "v": column(v, hip["vmag"], True),
        "bv": column(np.where(np.isfinite(colour), _colour_index(colour), 0.65), np.nan_to_num(hip["b_v"], nan=0.65), True),
        "teff": column(g["teff"], blank, False), "rv": column(g["radial_velocity"], blank, False),
        "plx": column(g["plx"], hip["plx"], False), "err": column(g["parallax_error"], hip["e_plx"], False),
        "from_gaia": np.arange(total) < n,
    }
    # Gaia's special measurements of the very brightest stars
    extra = _table("brightest", ("source_id", "ra", "dec", "parallax", "parallax_error"))
    if len(extra["ra"]):
        seat = _nearest(extra["ra"], extra["dec"], np.zeros(len(extra["ra"])), c["ra"], c["dec"], np.where(c["v"] < 4, 0.0, 99.0), 5.0, 1.0)
        for k in np.nonzero(seat >= 0)[0]:
            i = seat[k]
            c["source_id"][i] = extra["source_id"][k]
            if not c["err"][i] <= extra["parallax_error"][k]:
                c["plx"][i], c["err"][i], c["from_gaia"][i] = extra["parallax"][k], extra["parallax_error"][k], True
    # ESA's own list of everything within ten parsecs, with companions solved for
    extra = _table("tenparsecs", ("source_id", "hip", "parallax", "parallax_error"))
    for key in ("source_id", "hip"):
        seats = {int(v): i for i, v in enumerate(c[key]) if v}
        for value, plx, err in zip(extra[key], extra["parallax"], extra["parallax_error"]):
            i = seats.get(int(value))
            if i is not None and err > 0 and not c["err"][i] <= err:
                c["plx"][i], c["err"][i], c["from_gaia"][i] = plx, err, True
    # where Hipparcos measured the distance better than Gaia
    i, better = match[pairs], hip["e_plx"][pairs]
    use = ~(c["err"][i] <= better) & (better > 0)
    c["plx"][i[use]], c["err"][i[use]], c["from_gaia"][i[use]] = hip["plx"][pairs][use], better[use], False

    # 0.02 mas: what may still be left of the bias after its correction
    known = (c["err"] > 0) & (c["plx"] >= 5 * np.hypot(c["err"], 0.02))
    order = np.nonzero(known)[0]
    order = order[np.argsort(c["v"][order], kind="stable")]
    c = {k: a[order] for k, a in c.items()}
    c["pc"] = 1000.0 / c["plx"]
    place = _unit(c["ra"], c["dec"]) @ TO_GALACTIC.T * c["pc"][:, None]
    c["x"], c["y"], c["z"] = place.T
    return c


def _colour_index(colour: np.ndarray) -> np.ndarray:
    """B-V from BP-RP: the middle of the Hipparcos stars that Gaia measured too."""
    return np.interp(colour, BP_RP, B_V)


BP_RP = (-0.6, -0.242, -0.068, 0.09, 0.297, 0.516, 0.679, 0.873, 1.133, 1.275, 1.491, 1.69, 1.892, 2.088, 2.29, 3.5, 5.0)
B_V = (-0.3, -0.161, -0.06, 0.06, 0.218, 0.387, 0.528, 0.701, 0.976, 1.129, 1.335, 1.492, 1.595, 1.64, 1.655, 1.7, 2.0)


def _spectral_types() -> dict[int, str]:
    lines = _lines("hipparcos")
    header = lines[0].split(",")
    hip, kind = header.index("hip"), header.index("sptype")
    rows = (line.split(",") for line in lines[1:])
    return {int(r[hip]): r[kind].strip(" .") for r in rows if r[kind].strip()}


def _names(c: dict[str, np.ndarray]) -> dict[int, tuple[str, str]]:
    path = ROOT / "names.json.gz"
    table = json.loads(gzip.decompress(path.read_bytes())) if path.is_file() else {}
    by_hip = {int(h): i for i, h in enumerate(c["hip"]) if h}
    by_gaia = {int(s): i for i, s in enumerate(c["source_id"]) if s}
    out: dict[int, tuple[str, str]] = {}
    for key, entry in table.items():
        i = by_hip.get(int(key)) if key.isdigit() else None
        designation = _designation(entry)
        shown = entry.get("name") or designation
        if i is None or not shown:
            continue
        gliese = entry.get("gl", "").replace("\u2009", " ")
        every = [entry.get("name", ""), designation, re.sub(r" \d+ ", " ", designation), f"{entry.get('flam', '')} {entry.get('c', '')}", gliese]
        out[i] = (shown, " | ".join(e for e in every if e.strip()).casefold())
    lines = _lines("tenparsecs")
    if lines:
        header = lines[0].split(",")
        a, b, d = header.index("source_id"), header.index("common_name"), header.index("gliese")
        for line in lines[1:]:
            fields = line.split(",")
            i = by_gaia.get(int(fields[a] or 0))
            name = fields[b].strip('" ')
            if i is None or not name:
                continue
            old = out.get(i)
            out[i] = (old[0] if old else name, " | ".join(filter(None, [old[1] if old else "", name.casefold(), fields[d].casefold()])))
    return out


def points(catalog_id: str) -> tuple[object, float]:
    """The three star layers of the universe view: all stars, those with a name, and how sure their distances are."""
    every = stars()
    if catalog_id == "stars":
        return every, every.radius
    rows = []
    for i in every.named():
        star = every.record(i)
        x, y, z = star["x"], star["y"], star["z"]
        if catalog_id == "named-stars":
            rows.append((x, y, z, star["name"], star["properName"]))
            continue
        # the nearest and the farthest place that the error of the parallax allows
        spread = star["parallaxError"] / star["parallax"]
        for scale, side in ((1 / (1 + spread), "nearest"), (1 / (1 - spread), "farthest")):
            ly = star["distanceLy"] * scale
            rows.append((x * scale, y * scale, z * scale, f"{star['properName']}: {side} {ly:,.1f} ly", star["properName"] if side == "nearest" else ""))
    return rows, max((math.hypot(*r[:3]) for r in rows), default=0.0)


@lru_cache(maxsize=1)
def faint(brighter: float = 5.59, limit: float = 7.0) -> list[float]:
    """The real stars behind the bright ones of the sky (data/v2_cards/sky_catalog.json ends at 5.59): right ascension,
    declination, V and B-V of each in one flat list, brightest first."""
    c = _table("hipparcos", ("ra", "de", "vmag", "b_v"))
    good = np.flatnonzero((c["vmag"] > brighter) & (c["vmag"] <= limit) & np.isfinite(c["ra"]) & np.isfinite(c["de"]))
    good = good[np.argsort(c["vmag"][good], kind="stable")]
    rows = np.stack([c["ra"][good].round(4), c["de"][good].round(4), c["vmag"][good].round(2), np.nan_to_num(c["b_v"][good], nan=0.6).round(2)], axis=1)
    return rows.ravel().tolist()
