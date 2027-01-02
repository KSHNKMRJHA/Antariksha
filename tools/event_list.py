"""Write data/events/1850-2150.json: every eclipse, transit, opposition and conjunction, worked out ahead of time.

    python tools/event_list.py            takes about a minute; commit the result

The Studio reads this file instead of doing the same work on every PC. Run it again whenever CATALOG_VERSION in
engine/events.py goes up; a list of another version is ignored and the Studio then computes its own, as before.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "engine"))
import events                       # noqa: E402

whole = events.build_catalog(lambda year: print(year, flush=True))
rows = whole.pop("events")
head = json.dumps(whole, ensure_ascii=False)[:-1]
text = head + ', "events": [\n' + ",\n".join(json.dumps(e, ensure_ascii=False) for e in rows) + "\n]}\n"
target = ROOT / "data" / "events" / "1850-2150.json"
target.parent.mkdir(parents=True, exist_ok=True)
target.write_text(text, encoding="utf-8", newline="\n")
print(f"{len(rows)} events, {len(text) / 1e6:.1f} MB")
