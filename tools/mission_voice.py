#!/usr/bin/env python3
"""Spoken story of the spacecraft missions: build it from the scripts, check it, export it for recording.

The scripts are plain text, one file per mission and language: tools/mission_script/<lang>/<mission>.md

    # Title
    > said before the first step
    ## Title of step 1          (as many steps as the mission has in engine/mission_steps.py)
    words, with an empty line between paragraphs
    < said after the last step

"{1990-02-14}" in front of a word ties it to that day: the picture is at that day when the word is said.

  python tools/mission_voice.py build
      writes web/packs/missions/<lang>.json, which web/ui/mission-voice.js reads. Linked recordings stay linked
      as long as their words are the same.

  python tools/mission_voice.py check
      missions without a story, steps that do not match engine/mission_steps.py, days outside their step.
      Run it after every new mission or changed step. Ends with an error when something is wrong.

  python tools/mission_voice.py stats
      words, characters (ElevenLabs bills by character) and minutes for each language

  python tools/mission_voice.py export --lang hi [--mission chandrayaan3]
      media/voiceover/missions/<lang>/script.csv: one row for each file to record

  python tools/mission_voice.py link --lang hi
      links every recording that lies in media/voiceover/missions/<lang>/ (mp3, m4a, ogg, wav), unlinks missing ones.
      A file of the same name ending in .words.json, [[word, start, end], ...] in seconds as ElevenLabs gives them,
      tells when each sentence begins; without it that is guessed from the number of letters.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "tools" / "mission_script"
PACKS = ROOT / "web" / "packs" / "missions"
MEDIA = ROOT / "media" / "voiceover" / "missions"
AUDIO = (".mp3", ".m4a", ".ogg", ".wav")
DAY = re.compile(r"\{(\d{4}-\d\d-\d\d)\}\s*")

sys.path.insert(0, str(ROOT / "engine"))
from mission_steps import STEPS  # noqa: E402

# "rate" slows the voice down: these stories are for learning
LANGS = {
    "hi": {
        "name": "हिन्दी", "tts": {"lang": "hi-IN", "rate": 0.9},
        "ui": {"locale": "hi-IN", "step": "चरण {n} / {of}", "range": "{a} से {b}", "next": "आगे", "later": "{title}, {span} बाद", "end": "समाप्त", "last": "यह आख़िरी चरण है।",
               "units": {"minute": "मिनट", "hour": "घंटे", "day": "दिन", "month": "महीने", "year": "साल"}},
    },
    "en": {
        "name": "English", "tts": {"lang": "en-IN", "rate": 0.92, "prefer": ["Google UK English Female", "Microsoft Neerja", "Microsoft Aria", "Samantha", "Google US English"]},
        "ui": {"locale": "en-GB", "step": "Step {n} of {of}", "range": "{a} to {b}", "next": "Next", "later": "{title}, {span} later", "end": "End", "last": "This is the last step."},
    },
}


def spoken(text: str) -> str:
    return DAY.sub("", text)


def read(path: Path) -> dict:
    """One script file as {title, intro, steps: [{title, text}], end}."""
    title, steps, intro, end, words = "", [], [], [], []
    for line in [*path.read_text(encoding="utf-8").splitlines(), "## "]:
        line = line.strip()
        if line.startswith("##"):
            if steps:
                steps[-1]["text"] = "\n".join(words)
            words = []
            steps.append({"title": line[2:].strip()})
        elif line.startswith("# "):
            title = line[2:].strip()
        elif line.startswith("> "):
            intro.append(line[2:].strip())
        elif line.startswith("< "):
            end.append(line[2:].strip())
        elif line:
            words.append(line)
    return {"title": title, "intro": {"text": "\n".join(intro)}, "steps": steps[:-1], "end": {"text": "\n".join(end)}}


def scripts(lang: str) -> dict:
    """In the order of the missions."""
    return {m: read(p) for m in STEPS if (p := SCRIPTS / lang / f"{m}.md").is_file()}


def parts(lang: str, mission: str, story: dict):
    """(file name without ending, title, part): everything that is said, in order."""
    yield f"{mission}-0", story["title"], story["intro"]
    for i, step in enumerate(story["steps"], 1):
        yield f"{mission}-{i}", step["title"], step
    yield f"{mission}-end", story["title"], story["end"]


def times(text: str, words: list) -> list[float] | None:
    """When each sentence begins, and last when the recording ends. None if the words are not those of the script."""
    words = [w for w in words if not re.fullmatch(r"\[.*\]", w[0])]        # [slowly] is an instruction, nobody says it
    lines = [line.split() for line in spoken(text).split("\n")]
    if [w[0] for w in words] != [w for line in lines for w in line]:
        return None
    out, n = [], 0
    for line in lines:
        for i, word in enumerate(line):
            if i == 0 or line[i - 1][-1] in ".!?।":
                out.append(words[n][1])
            n += 1
    return [*out, words[-1][2]]


def pack_path(lang: str) -> Path:
    return PACKS / f"{lang}.json"


def load(lang: str) -> dict:
    return json.loads(pack_path(lang).read_text(encoding="utf-8")) if pack_path(lang).is_file() else {}


def save(lang: str, pack: dict) -> None:
    PACKS.mkdir(parents=True, exist_ok=True)
    pack_path(lang).write_text(json.dumps(pack, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"wrote {pack_path(lang).relative_to(ROOT)}: {len(pack['missions'])} missions")


def cmd_build(_a) -> None:
    for lang, head in LANGS.items():
        stories, old = scripts(lang), load(lang).get("missions", {})
        for mission, story in stories.items():
            before = {name: part for name, _, part in parts(lang, mission, old[mission])} if mission in old else {}
            for name, _, part in parts(lang, mission, story):
                was = before.get(name, {})
                if was.get("audio") and was.get("text") == part["text"]:
                    part.update({k: was[k] for k in ("audio", "times") if k in was})
        save(lang, {"schema": "antariksha.mission-voice/1", "lang": lang, **head, "audioBase": f"/media/voiceover/missions/{lang}/", "missions": stories})


def cmd_check(_a) -> None:
    wrong = []
    for lang in LANGS:
        stories, built = scripts(lang), load(lang).get("missions", {})
        for mission, steps in STEPS.items():
            story = stories.get(mission)
            if not story:
                wrong.append(f"{lang} {mission}: no story yet")
                continue
            bare = {**story, "steps": [{k: s[k] for k in ("title", "text")} for s in story["steps"]]}
            made = built.get(mission)
            if not made or [p["text"] for _, _, p in parts(lang, mission, made)] != [p["text"] for _, _, p in parts(lang, mission, bare)]:
                wrong.append(f"{lang} {mission}: the pack is older than the script, run build")
            if len(story["steps"]) != len(steps):
                wrong.append(f"{lang} {mission}: {len(story['steps'])} steps told, the mission has {len(steps)}")
                continue
            for i, (step, told) in enumerate(zip(steps, story["steps"])):
                until = step[4].get("until") or (steps[i + 1][0] if i + 1 < len(steps) else "9999")
                days = DAY.findall(told["text"])
                if days != sorted(days) or any(not step[0][:10] <= d <= until[:10] for d in days):
                    wrong.append(f"{lang} {mission} step {i + 1}: {days} not in order or outside {step[0][:10]} to {until[:10]}")
            for name, _, part in parts(lang, mission, story):
                if not part["text"].strip():
                    wrong.append(f"{lang} {name}: no words")
        for path in sorted((SCRIPTS / lang).glob("*.md")):
            if path.stem not in STEPS:
                wrong.append(f"{lang} {path.stem}: a story without a mission")
    print("\n".join(wrong) or f"{len(STEPS)} missions, {len(LANGS)} languages: all told")
    sys.exit(bool(wrong))


def cmd_stats(_a) -> None:
    for lang in LANGS:
        texts = [spoken(p["text"]) for m, s in scripts(lang).items() for _, _, p in parts(lang, m, s)]
        words = sum(len(t.split()) for t in texts)
        print(f"{lang}: {len(texts)} parts, {words:,} words, {sum(map(len, texts)):,} characters, about {words / 125:.0f} minutes")


def cmd_export(a) -> None:
    out = MEDIA / a.lang / "script.csv"
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", encoding="utf-8-sig", newline="") as fh:
        rows = csv.writer(fh)
        rows.writerow(["file", "mission", "title", "characters", "text"])
        for mission, story in scripts(a.lang).items():
            if a.mission in (None, mission):
                for name, title, part in parts(a.lang, mission, story):
                    text = spoken(part["text"])
                    rows.writerow([f"{name}.mp3", mission, title, len(text), text])
    print(f"wrote {out.relative_to(ROOT)}")


def cmd_link(a) -> None:
    pack = load(a.lang)
    count = 0
    for mission, story in pack["missions"].items():
        for name, _, part in parts(a.lang, mission, story):
            part.pop("audio", None)
            part.pop("times", None)
            file = next((f for e in AUDIO if (f := MEDIA / a.lang / f"{name}{e}").is_file()), None)
            if file:
                part["audio"] = file.name
                heard = file.with_suffix(".words.json")
                if heard.is_file() and (found := times(part["text"], json.loads(heard.read_text(encoding="utf-8")))):
                    part["times"] = found
                count += 1
    save(a.lang, pack)
    print(f"{count} recordings linked")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    for name, run in (("build", cmd_build), ("check", cmd_check), ("stats", cmd_stats), ("export", cmd_export), ("link", cmd_link)):
        s = sub.add_parser(name)
        s.set_defaults(run=run)
        if name in ("export", "link"):
            s.add_argument("--lang", choices=LANGS, required=True)
        if name == "export":
            s.add_argument("--mission", choices=STEPS)
    a = p.parse_args()
    a.run(a)


if __name__ == "__main__":
    main()
