"""Fetch the raw star data of the Studio from ESA's Gaia archive into data/gaia/.

    python tools/fetch_gaia.py            # everything
    python tools/fetch_gaia.py hipparcos  # one set

The files are the archive's own CSV answers, zipped; engine/gaia.py reads them. Without an account the
archive stops a question after a minute, so the stars are asked for one patch of sky at a time: the
upper bits of a Gaia number are the star's place on the sky. Finished patches are kept in a folder for
temporary files, so a stopped run goes on where it was. It takes about half an hour.
"""

from __future__ import annotations

import gzip
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "data" / "gaia"
PARTS = Path(tempfile.gettempdir()) / "antariksha-gaia"
TAP = "https://gea.esac.esa.int/tap-server/tap/sync"
LIMIT = 50000  # rows in one answer
PATCH = 1 << 55  # Gaia numbers in one of the 192 patches (HEALPix level 2)
STARS = ("SELECT source_id, ra, dec, parallax, parallax_error, tentative_parallax_bias, pmra, pmdec, radial_velocity, "
         "phot_g_mean_mag, bp_rp, teff, ruwe, unreliable_astrometry FROM gaiadr4.gaia_source "
         "WHERE source_id >= {} AND source_id < {} AND (phot_g_mean_mag < 10 OR "
         "(parallax > 50 AND parallax_over_error > 10 AND unreliable_astrometry = 'false' AND phot_g_mean_mag IS NOT NULL))")
HIPPARCOS = ("SELECT h.hip, h.ra, h.de, h.plx, h.e_plx, h.pmra, h.pmde, h.vmag, h.b_v, h.hd, h.sptype, n.plx AS plx2, n.e_plx AS e_plx2 "
             "FROM public.hipparcos AS h LEFT JOIN public.hipparcos_newreduction AS n ON n.hip = h.hip WHERE h.hip >= {} AND h.hip < {}")
SETS = {
    # name: (query, slices)
    "stars": (STARS, [(PATCH * k, PATCH * (k + 1)) for k in range(192)]),
    "hipparcos": (HIPPARCOS, [(0, 40000), (40000, 80000), (80000, 130000)]),
    "brightest": ("SELECT source_id, ra, dec, parallax, parallax_error, pmra, pmdec, ref_epoch, matched_source_id "
                  "FROM gaiadr4.bright_source_astrometry WHERE parallax IS NOT NULL", [(0, 0)]),
    "tenparsecs": ("SELECT source_id, dr3_source_id, common_name, gliese, hip, sys, objtype, sptype, ra, dec, ref_epoch, distance_pc, "
                   "distance_pc_error, parallax, parallax_error, g_mag, bp_rp, mass, radius, teff FROM gaiadr4.nearest_stars_dynamics", [(0, 0)]),
}


def ask(query: str) -> list[bytes] | None:
    """The rows of the archive's answer, header first; None when it took the archive too long."""
    body = urllib.parse.urlencode({"REQUEST": "doQuery", "LANG": "ADQL", "FORMAT": "csv", "QUERY": query}).encode()
    for attempt in range(5):
        try:
            with urllib.request.urlopen(TAP, body, timeout=300) as reply:
                rows = reply.read().splitlines()
            if rows and b"," in rows[0] and not rows[0].startswith(b"<"):
                return rows
        except urllib.error.HTTPError as exc:
            if exc.code == 408:
                return None
            print("   ", exc, flush=True)
        except OSError as exc:
            print("   ", exc, flush=True)
        time.sleep(15 * (attempt + 1))
    raise SystemExit("The archive does not answer.")


def part(name: str, query: str, low: int, high: int) -> list[bytes]:
    """One slice, from the temporary folder if it is there; halved when it is too much for one question."""
    kept = PARTS / f"{name}-{low}-{high}.csv"
    if kept.is_file():
        return kept.read_bytes().splitlines()
    rows = ask(query.format(low, high))
    if rows is None or len(rows) > LIMIT:
        middle = (low + high) // 2
        if middle == low:
            raise SystemExit(f"{name}: the archive cannot answer this question.")
        rows = part(name, query, low, middle) + part(name, query, middle, high)[1:]
    print(f"    {name} {low}: {len(rows) - 1} rows", flush=True)
    new = kept.with_suffix(".new")
    new.write_bytes(b"\n".join(rows) + b"\n")
    new.replace(kept)
    return rows


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    PARTS.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or SETS:
        query, slices = SETS[name]
        with ThreadPoolExecutor(2) as pool:  # two questions at a time, no more
            answers = list(pool.map(lambda s: part(name, query, *s), slices))
        rows = answers[0] + [row for more in answers[1:] for row in more[1:]]
        path = OUT / f"{name}.csv.gz"
        path.write_bytes(gzip.compress(b"\n".join(rows) + b"\n", 9, mtime=0))
        print(f"{path.name}: {len(rows) - 1} rows, {path.stat().st_size / 1e6:.1f} MB", flush=True)


if __name__ == "__main__":
    main()
