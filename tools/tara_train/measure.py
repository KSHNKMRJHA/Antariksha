#!/usr/bin/env python3
"""Measure Tara with the requests in held_out.json, through the same code that the Studio uses.

    python tools/tara_train/measure.py                       # models in user/tara/models
    python tools/tara_train/measure.py --home D:\\x\\tara --only actions
"""
import argparse
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))
import tara  # noqa: E402
import tara_ask  # noqa: E402
import tara_files  # noqa: E402
import tara_find  # noqa: E402


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--home", default=str(ROOT / "user" / "tara"))
    ap.add_argument("--only", choices=["actions", "facts", "absent", "search"])
    ap.add_argument("--set", default=str(Path(__file__).with_name("held_out.json")))
    a = ap.parse_args()
    tara.configure(ROOT, ROOT / "data", Path(a.home).parent)
    while tara_files.ready("find") and not tara_find.corpus([]).get("meaning"):
        time.sleep(1)
    book, took = json.loads(Path(a.set).read_text("utf-8")), []

    def ask(q: str) -> dict:
        out = tara_ask.ask({"q": q, "today": "2026-12-26"})
        took.append(out.get("ms") or 0)
        return out

    try:
        if a.only == "search":
            pairs = json.loads(Path(__file__).with_name("search_set.json").read_text("utf-8"))["search"]
            places = []
            for q, want in pairs:
                keys = [hit["key"] for hit in tara_find.find(q)["hits"]]
                places.append(keys.index(want) if want in keys else 99)
            print(f"search: {places.count(0)} first and {sum(n < 5 for n in places)} in the first five, of {len(pairs)}")
            return
        if a.only in (None, "actions"):
            right = 0
            for q, want in book["actions"]:
                got = ask(q)
                ok = all(got.get(k) == v for k, v in want.items())
                right += ok
                if not ok:
                    print(f"  {q} -> {json.dumps({k: v for k, v in got.items() if k not in ('stops', 'sources', 'answer')}, ensure_ascii=False)}")
            print(f"actions: {right} of {len(book['actions'])}")
        if a.only in (None, "facts"):
            right = 0
            tara_ask.warm()
            for q, words in book["facts"]:
                got = ask(q)
                ok = got.get("do") == "answer" and any(w.lower() in got["answer"].lower() for w in words)
                right += ok
                print(f"  {'ok ' if ok else 'BAD'} {q} -> [{got.get('how') or got.get('do')}] {got.get('answer') or got.get('error', '')} {got.get('sum', '')} {(got.get('ms') or 0) / 1000:.0f} s")
            print(f"facts: {right} of {len(book['facts'])}")
        if a.only in (None, "absent"):
            right = 0
            for q in book["absent"]:
                got = ask(q)
                ok = got.get("do") in ("unclear", "find") or got.get("how") == "absent"
                right += ok
                print(f"  {'ok ' if ok else 'BAD'} {q} -> [{got.get('how') or got.get('do')}] {got.get('answer', '')}")
            print(f"no invented answers: {right} of {len(book['absent'])}")
        took.sort()
        print(f"typical time {took[len(took) // 2] / 1000:.1f} s, slowest {took[-1] / 1000:.1f} s")
    finally:
        tara.close()


if __name__ == "__main__":
    main()
