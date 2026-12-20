"""Check the locale packs under web/packs/i18n/ against their English source.

Usage:  python tools/i18n_check.py            (checks every pack)
        python tools/i18n_check.py cosmos     (checks one pack)

For each pack folder the English file (en.json) is the reference. Every other
locale must parse as JSON, declare the same schema/pack, carry every "ui" key,
the same number of "axis" entries, and a title + text for every era id. It also
flags strings that are identical to English (often an untranslated leftover),
direction mistakes for right-to-left scripts, and unbalanced <sup> tags.

Exit code 0 means no errors (warnings are allowed); 1 means at least one error.
Standard library only, so it runs from the portable build without installs.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
I18N = ROOT / "web" / "packs" / "i18n"
RTL = {"ar", "ur", "fa", "he"}
# Short technical strings that are fine to leave identical to English.
SAME_OK = {"ΛCDM", "CMB", "JWST", "Video", "Planck", "a", "z"}


def check_pack(folder: Path) -> tuple[int, int]:
    errors = warnings = 0
    src_path = folder / "en.json"
    if not src_path.exists():
        print(f"[{folder.name}] ERROR: no en.json reference file")
        return 1, 0
    src = json.loads(src_path.read_text(encoding="utf-8"))
    ui_keys = set(src.get("ui", {}))
    era_ids = list(src.get("eras", {}))
    axis_n = len(src.get("axis", []))

    for path in sorted(folder.glob("*.json")):
        code = path.stem
        problems: list[str] = []
        notes: list[str] = []
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            print(f"[{folder.name}/{code}] ERROR: does not parse: {exc}")
            errors += 1
            continue

        if data.get("schema") != src.get("schema"):
            problems.append(f"schema {data.get('schema')!r} != {src.get('schema')!r}")
        if data.get("pack") != src.get("pack"):
            problems.append(f"pack {data.get('pack')!r} != {src.get('pack')!r}")
        if data.get("lang") != code:
            problems.append(f"lang {data.get('lang')!r} does not match file name")
        want_dir = "rtl" if code in RTL else "ltr"
        if data.get("dir") != want_dir:
            problems.append(f"dir {data.get('dir')!r}, expected {want_dir!r}")
        for field in ("name", "english", "status"):
            if not str(data.get(field, "")).strip():
                problems.append(f"missing {field!r}")

        ui = data.get("ui", {})
        missing = sorted(ui_keys - set(ui))
        extra = sorted(set(ui) - ui_keys)
        if missing:
            problems.append(f"ui keys missing: {', '.join(missing)}")
        if extra:
            notes.append(f"ui keys not in English: {', '.join(extra)}")
        empty = [k for k, v in ui.items() if not str(v).strip()]
        if empty:
            problems.append(f"empty ui strings: {', '.join(empty)}")

        axis = data.get("axis", [])
        if len(axis) != axis_n:
            problems.append(f"axis has {len(axis)} entries, expected {axis_n}")

        eras = data.get("eras", {})
        for era in era_ids:
            entry = eras.get(era)
            if not isinstance(entry, dict) or not str(entry.get("title", "")).strip() \
                    or not str(entry.get("text", "")).strip():
                problems.append(f"era {era!r} missing title or text")
        stray = sorted(set(eras) - set(era_ids))
        if stray:
            problems.append(f"unknown era ids: {', '.join(stray)}")

        if code != "en":
            same = [k for k, v in ui.items()
                    if v == src["ui"].get(k) and v not in SAME_OK and len(v) > 3]
            if len(same) > 6:
                notes.append(f"{len(same)} ui strings identical to English")

        blob = json.dumps(data, ensure_ascii=False)
        if blob.count("<sup>") != blob.count("</sup>"):
            problems.append("unbalanced <sup> tags")
        if re.search(r"\s—\s", blob):
            notes.append("contains a spaced em dash (house style avoids them)")

        tag = f"[{folder.name}/{code}]"
        if problems:
            errors += 1
            for p in problems:
                print(f"{tag} ERROR: {p}")
        for n in notes:
            warnings += 1
            print(f"{tag} warn: {n}")
        if not problems and not notes:
            print(f"{tag} ok ({data.get('status')})")
    return errors, warnings


def main(argv: list[str]) -> int:
    if not I18N.exists():
        print(f"no locale folder at {I18N}")
        return 1
    packs = [I18N / a for a in argv] if argv else sorted(p for p in I18N.iterdir() if p.is_dir())
    total_e = total_w = 0
    for folder in packs:
        if not folder.is_dir():
            print(f"no pack folder {folder}")
            total_e += 1
            continue
        e, w = check_pack(folder)
        total_e += e
        total_w += w
    print(f"\n{total_e} file(s) with errors, {total_w} warning(s)")
    return 1 if total_e else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
