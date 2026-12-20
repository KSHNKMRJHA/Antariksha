#!/usr/bin/env python3
"""Object voiceover pack: export the script for recording, link recorded audio, check languages.

The script lives in web/packs/voiceover/<lang>.json (one entry per selectable object, keyed by
its v2 card id). Until an entry has "audio", the app reads its "text" with the browser voice.

  python tools/voiceover_pack.py stats  [--lang en]
      entries, words and characters (ElevenLabs bills by character)

  python tools/voiceover_pack.py export [--lang en] [--only card|hand] [--out media/voiceover/en/script.csv]
      CSV for recording: file,key,title,category,characters,text. "file" is the name to save
      each take as (solar--mars.mp3); drop the takes in media/voiceover/<lang>/.

  python tools/voiceover_pack.py link   [--lang en] [--dir media/voiceover/en]
      sets "audio" on every entry whose file exists (mp3, m4a, ogg, wav), clears it where the
      file is gone. Run after adding or removing recordings; reload the app.

  python tools/voiceover_pack.py new    --lang xx [--name "Name"]
      starts web/packs/voiceover/xx.json: English "ui" and "templates" to translate, no
      entries yet. Add translated entries under the same keys as en.json; anything missing
      falls back to English (with an English voice) in the app. 24 languages already exist.

  python tools/voiceover_pack.py index
      rebuilds index.json (the language list and coverage % shown in Settings → Voiceover).
      Every command that writes a pack does this too.

  python tools/voiceover_pack.py check  [--lang hi]
      keys missing or extra against English, entries still "todo", empty text.
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACKS = ROOT / "web" / "packs" / "voiceover"
MEDIA = ROOT / "media" / "voiceover"
AUDIO_EXT = (".mp3", ".m4a", ".ogg", ".wav")


def slug(key: str) -> str:
    """solar/mars -> solar--mars (file-system safe, reversible)."""
    return key.replace("/", "--")


def load(lang: str) -> dict:
    path = PACKS / f"{lang}.json"
    if not path.is_file():
        sys.exit(f"No pack {path.relative_to(ROOT)}. Start one with: python tools/voiceover_pack.py new --lang {lang}")
    return json.loads(path.read_text(encoding="utf-8"))


def save(lang: str, doc: dict) -> None:
    path = PACKS / f"{lang}.json"
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {path.relative_to(ROOT)}")
    write_index()


def write_index() -> None:
    """index.json: languages offered in Settings, with how many entries each has translated."""
    path = PACKS / "index.json"
    old = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
    order = [l["code"] for l in old.get("languages", [])]
    total = len(load("en")["entries"])
    langs = []
    for f in sorted(PACKS.glob("*.json"), key=lambda f: (order.index(f.stem) if f.stem in order else 999, f.stem)):
        if f.stem == "index":
            continue
        d = json.loads(f.read_text(encoding="utf-8"))
        n = sum(1 for v in d.get("entries", {}).values() if v.get("source") != "todo" and v.get("text", "").strip())
        langs.append({"code": f.stem, "name": d.get("name", f.stem), "entries": n, "total": total})
    import datetime
    doc = {**old, "schema": "antariksha.voiceover-index/1", "updated": datetime.date.today().isoformat(), "total": total, "languages": langs}
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {path.relative_to(ROOT)}")


def cmd_stats(a):
    doc = load(a.lang)
    e = doc["entries"]
    by = {}
    for v in e.values():
        by.setdefault(v.get("source", "?"), 0)
        by[v.get("source", "?")] += 1
    chars = sum(len(v["text"]) for v in e.values())
    words = sum(len(v["text"].split()) for v in e.values())
    linked = sum(bool(v.get("audio")) for v in e.values())
    print(f"{a.lang}: {len(e)} entries {by}, {words:,} words, {chars:,} characters, {linked} with audio")
    print(f"about {words / 150:.0f} minutes of narration at 150 words a minute")


def cmd_export(a):
    doc = load(a.lang)
    out = Path(a.out) if a.out else MEDIA / a.lang / "script.csv"
    out.parent.mkdir(parents=True, exist_ok=True)
    n = 0
    with out.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["file", "key", "title", "category", "characters", "text"])
        for key, v in doc["entries"].items():
            if a.only and v.get("source") != a.only:
                continue
            w.writerow([slug(key) + ".mp3", key, v["title"], v.get("category", ""), len(v["text"]), v["text"]])
            n += 1
    print(f"{n} lines -> {out.relative_to(ROOT) if out.is_relative_to(ROOT) else out}")


def cmd_link(a):
    doc = load(a.lang)
    folder = Path(a.dir) if a.dir else MEDIA / a.lang
    found = {p.stem: p.name for p in folder.glob("*") if p.suffix.lower() in AUDIO_EXT} if folder.is_dir() else {}
    added = cleared = 0
    for key, v in doc["entries"].items():
        name = found.get(slug(key))
        if name and v.get("audio") != name:
            v["audio"] = name
            added += 1
        elif not name and v.get("audio"):
            v["audio"] = None
            cleared += 1
    doc["audioBase"] = f"/media/voiceover/{a.lang}/"
    save(a.lang, doc)
    print(f"linked {added}, cleared {cleared}, {sum(bool(v.get('audio')) for v in doc['entries'].values())} of {len(doc['entries'])} entries have audio")
    stray = set(found) - {slug(k) for k in doc["entries"]}
    if stray:
        print("files with no matching entry:", ", ".join(sorted(stray)[:20]))


def cmd_new(a):
    if (PACKS / f"{a.lang}.json").exists():
        sys.exit(f"{a.lang}.json already exists")
    en = load("en")
    doc = dict(en)
    doc.update(lang=a.lang, name=a.name or a.lang, audioBase=f"/media/voiceover/{a.lang}/",
               tts={"lang": a.lang, "rate": 1.0, "pitch": 1.0, "prefer": []})
    doc["entries"] = {}
    save(a.lang, doc)


def cmd_check(a):
    en, doc = load("en"), load(a.lang)
    ek, dk = set(en["entries"]), set(doc["entries"])
    todo = [k for k, v in doc["entries"].items() if v.get("source") == "todo"]
    empty = [k for k, v in doc["entries"].items() if not v.get("text", "").strip()]
    print(f"{a.lang}: {len(dk)} entries; missing {len(ek - dk)}, extra {len(dk - ek)}, todo {len(todo)}, empty {len(empty)}")
    for label, keys in (("missing", sorted(ek - dk)), ("extra", sorted(dk - ek)), ("empty", empty)):
        if keys:
            print(f"  {label}: {', '.join(keys[:15])}{' …' if len(keys) > 15 else ''}")
    missing_ui = set(en.get("ui", {})) - set(doc.get("ui", {}))
    if missing_ui:
        print("  ui strings missing:", ", ".join(sorted(missing_ui)))
    return 1 if (ek - dk or empty) else 0


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    for name in ("stats", "export", "link", "new", "check", "index"):
        s = sub.add_parser(name)
        s.add_argument("--lang", default="en")
        if name == "export":
            s.add_argument("--out")
            s.add_argument("--only", choices=["hand", "card", "todo"])
        if name == "link":
            s.add_argument("--dir")
        if name == "new":
            s.add_argument("--name")
    a = p.parse_args()
    return {"stats": cmd_stats, "export": cmd_export, "link": cmd_link, "new": cmd_new, "check": cmd_check, "index": lambda a: write_index()}[a.cmd](a) or 0


if __name__ == "__main__":
    sys.exit(main())
