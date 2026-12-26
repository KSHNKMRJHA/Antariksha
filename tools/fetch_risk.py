"""Download NASA/JPL's list of asteroids that could hit Earth, for the first start without internet.

    python tools/fetch_risk.py          # -> data/risk/

The list is JPL's Sentry answer, byte for byte, only gzipped. For the first ones in the order of the panel
"Space right now" the possible dates and the path (JPL Horizons) come with it. The Studio asks JPL again
once a day when it is online (engine/live.py). JPL allows one request at a time, so nothing runs in parallel.
"""
from __future__ import annotations

import gzip
import json
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "engine"))
import live  # noqa: E402

FIRST = 24


def get(url: str) -> bytes:
    time.sleep(0.7)
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Antariksha-Studio"}), timeout=120) as r:
        return r.read()


def keep(name: str, data: bytes) -> None:
    if not live._looks_right(name, data):
        raise SystemExit(f"JPL sent something unexpected for {name}:\n{data[-600:].decode('utf-8', 'replace')}")
    (live.SHIPPED / (name + ".gz")).write_bytes(gzip.compress(data, 9, mtime=0))


if __name__ == "__main__":
    live.SHIPPED.mkdir(parents=True, exist_ok=True)
    for old in live.SHIPPED.glob("*.gz"):
        old.unlink()
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    keep("risk.json", get(live.JSON_SOURCES["risk"][0]))
    (live.SHIPPED / "fetched.json").write_text(json.dumps({"fetched": now}) + "\n", encoding="utf-8")
    live._json = lambda *_: json.loads(live._shipped("risk.json")[0])
    for row in live._risk([], [])["list"][:FIRST]:
        key = live._risk_key(row["des"])
        keep(f"risk-{key}.json", get(f"{live.JPL}/sentry.api?des={quote(row['des'])}"))
        keep(f"riskpath-{key}.txt", get(live.risk_query(row["des"], *live.risk_span())))
        print(row["des"], flush=True)
