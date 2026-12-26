"""Make data/satellites/groups.json.gz and groups-extra.csv.gz: which satellite is in which group of CelesTrak.

One request for each group, with a pause in between; run it again after a break and it goes on where it stopped. Members that are not among the working satellites
(pieces, rockets, unnamed objects) are kept with their orbits, as CelesTrak sent them.

    python tools/fetch_groups.py
"""
import csv
import gzip
import io
import json
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "engine"))
import feeds  # noqa: E402
import satcat  # noqa: E402

FOLDER = ROOT / "data" / "satellites"
KEPT = ROOT / "user" / "cache" / "groups"        # today's answers, so that a second run asks for no list twice
PAUSE = 20                                      # CelesTrak closes the line when questions come faster


def answer(gid: str) -> str:
    kept = KEPT / f"{gid}.csv"
    if kept.is_file() and time.time() - kept.stat().st_mtime < 20 * 3600:
        return kept.read_text("utf-8")
    with urllib.request.urlopen(urllib.request.Request(feeds.CELESTRAK % gid, headers=feeds.UA), timeout=60) as reply:
        text = reply.read().decode("utf-8-sig")
    if not text.startswith("OBJECT_NAME"):
        raise SystemExit(f"{gid}: {text[:200]}")
    KEPT.mkdir(parents=True, exist_ok=True)
    kept.write_bytes(text.encode())
    time.sleep(PAUSE)
    return text


def main() -> None:
    working = {r["NORAD_CAT_ID"] for r in satcat.active_rows(FOLDER)}
    members, extra, columns = {}, {}, None
    for gid in sorted(feeds.GROUP_IDS - {"active"}):
        text = answer(gid)
        rows = list(csv.DictReader(io.StringIO(text)))
        columns = columns or list(rows[0])
        members[gid] = sorted(int(r["NORAD_CAT_ID"]) for r in rows)
        extra.update({r["NORAD_CAT_ID"]: r for r in rows if r["NORAD_CAT_ID"] not in working})
        print(f"{gid:22}{len(rows):6}", flush=True)
    today = datetime.now(timezone.utc).date().isoformat()
    (FOLDER / "groups.json.gz").write_bytes(gzip.compress(json.dumps({"date": today, "groups": members}, separators=(",", ":")).encode(), 9, mtime=0))
    out = io.StringIO()
    writer = csv.DictWriter(out, columns, lineterminator="\r\n")
    writer.writeheader()
    writer.writerows(extra[k] for k in sorted(extra, key=int))
    (FOLDER / "groups-extra.csv.gz").write_bytes(gzip.compress(out.getvalue().encode(), 9, mtime=0))
    print(f"{len(members)} groups, {len(extra)} members that are not working satellites")


if __name__ == "__main__":
    main()
