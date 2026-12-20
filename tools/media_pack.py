"""Antariksha Studio — content-pack tool (documentary video + narration + music).

One JSON pack (web/packs/<id>.json) is the source of truth for the app *and* the
production script, so timings never drift. Commands:

    python tools/media_pack.py retime                 # chapter lengths from the EN/HI narration text
    python tools/media_pack.py retime --from-audio    # ... or from recorded narration in media/<id>/voice/
    python tools/media_pack.py script                 # media/<id>/SCRIPT.md, prompts.csv, captions/*.vtt
    python tools/media_pack.py captions               # per-chapter caption files the app loads (EN, HI)
    python tools/media_pack.py captions --template ja # ... English text + timings for a translator
    python tools/media_pack.py captions --split subs.vtt --lang ja   # whole-video subtitles -> per chapter
    python tools/media_pack.py check                  # which videos / voices / music / captions are present
    python tools/media_pack.py placeholders           # preview clips (ffmpeg) for chapters without video
    python tools/media_pack.py voice --lang en        # draft narration with an installed Windows voice

Options: --pack cosmos (default), --media <folder> (default: claude/media or ANTARIKSHA_MEDIA_DIR).
The pack file is only rewritten by `retime` (just the "duration" numbers, layout kept).
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

STUDIO = Path(__file__).resolve().parents[1]
PACKS = STUDIO / "web" / "packs"
VIDEO_EXT = ["webm", "mp4", "m4v", "mov", "mkv", "ogv"]
AUDIO_EXT = ["m4a", "mp3", "ogg", "opus", "oga", "wav", "flac", "aac", "weba"]


# ── pack helpers (mirror web/media.js so the app and the script agree) ───────
def load_pack(pack_id: str) -> tuple[dict, Path]:
    path = PACKS / f"{pack_id}.json"
    return json.loads(path.read_text(encoding="utf-8")), path


def sentences(text: str) -> list[str]:
    out: list[str] = []

    def split(s: str) -> None:
        if len(s) <= 120:
            out.append(s)
            return
        cut = max(s.rfind(", ", 0, 110), s.rfind("; ", 0, 110), s.rfind(" — ", 0, 110))
        if cut < 30:
            out.append(s)
            return
        split(s[: cut + 1].strip())
        split(re.sub(r"^—\s*", "", s[cut + 1:].strip()))

    for part in re.split(r"(?<=[.!?।])\s+", text or ""):
        if part.strip():
            split(part.strip())
    return out


def estimate_speech(text: str, lang: str) -> float:
    words = len((text or "").split())
    return words / (2.5 if lang == "hi" else 2.35) + len(sentences(text)) * 0.2


def lead_tail(pack: dict) -> tuple[float, float]:
    v = pack.get("media", {}).get("voice", {})
    return float(v.get("lead", 0.6)), float(v.get("tail", 1.4))


def starts_of(pack: dict) -> list[float]:
    acc, out = 0.0, []
    for c in pack["chapters"]:
        out.append(acc)
        acc += float(c["duration"])
    out.append(acc)
    return out


def stems(i: int, chapter: dict) -> list[str]:
    nn = f"{i:02d}"
    return [f"{nn}-{chapter['id']}", nn, chapter["id"]]


def find(folder: Path, names: list[str], exts: list[str]) -> Path | None:
    for n in names:
        for e in exts:
            p = folder / f"{n}.{e}"
            if p.is_file():
                return p
    return None


def media_root(arg: str | None) -> Path:
    return Path(arg or os.getenv("ANTARIKSHA_MEDIA_DIR") or STUDIO / "media").resolve()


def fmt_t(s: float) -> str:
    s = max(0.0, s)
    return f"{int(s // 60)}:{s % 60:04.1f}"


def vtt_t(s: float) -> str:
    s = max(0.0, s)
    h, rem = divmod(s, 3600)
    m, sec = divmod(rem, 60)
    return f"{int(h):02d}:{int(m):02d}:{sec:06.3f}"


def audio_seconds(path: Path) -> float | None:
    if path.suffix.lower() == ".wav":
        try:
            with wave.open(str(path)) as w:
                return w.getnframes() / float(w.getframerate())
        except (wave.Error, EOFError, OSError):
            pass
    probe = shutil.which("ffprobe")
    if not probe:
        return None
    try:
        out = subprocess.run([probe, "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(path)],
                             capture_output=True, text=True, timeout=30).stdout.strip()
        return float(out) if out else None
    except (ValueError, OSError, subprocess.SubprocessError):
        return None


# ── retime ───────────────────────────────────────────────────────────────────
def cmd_retime(pack: dict, path: Path, media: Path, from_audio: bool) -> None:
    lead, tail = lead_tail(pack)
    root = media / pack.get("media", {}).get("root", pack["id"])
    vdir = pack.get("media", {}).get("voice", {}).get("dir", "voice")
    new = []
    for i, c in enumerate(pack["chapters"]):
        need = max(estimate_speech(c["narration"].get(lang, ""), lang) for lang in ("en", "hi"))
        src = "text"
        if from_audio:
            secs = [audio_seconds(p) for lang in ("en", "hi") if (p := find(root / vdir / lang, stems(i, c), AUDIO_EXT))]
            secs = [s for s in secs if s]
            if secs:
                need, src = max(secs), "audio"
        dur = max(12, math.ceil(lead + need + tail + 0.5))
        new.append(dur)
        print(f"  {i:02d} {c['id']:<20} {dur:>3} s  ({src})")
    text = path.read_text(encoding="utf-8")
    it = iter(new)
    text, n = re.subn(r'("duration":\s*)\d+(?:\.\d+)?', lambda m: f"{m.group(1)}{next(it)}", text)
    if n != len(new):
        sys.exit(f"Expected {len(new)} chapter durations in {path.name}, found {n}; nothing written.")
    path.write_text(text, encoding="utf-8")
    print(f"Total {fmt_t(sum(new))} ({sum(new)} s) written to {path.relative_to(STUDIO)}")


# ── script / prompts / captions ──────────────────────────────────────────────
def act_of(pack: dict, i: int) -> dict | None:
    ids = [c["id"] for c in pack["chapters"]]
    for a in pack.get("acts", []):
        if ids.index(a["from"]) <= i <= ids.index(a["to"]):
            return a
    return None


def caption_cues(pack: dict, lang: str, voice_secs: dict[int, float] | None = None) -> list[tuple[float, float, str]]:
    lead, _ = lead_tail(pack)
    starts = starts_of(pack)
    cues = []
    for i, c in enumerate(pack["chapters"]):
        text = c["narration"].get(lang, "")
        parts = sentences(text)
        if not parts:
            continue
        span = (voice_secs or {}).get(i) or min(estimate_speech(text, lang), max(1.0, float(c["duration"]) - lead - 0.5))
        total = sum(len(s) + 12 for s in parts)
        t = starts[i] + lead
        for s in parts:
            d = (len(s) + 12) / total * span
            cues.append((t, t + d, s))
            t += d
    return cues


def when(at: float) -> str:
    return f"{abs(at):g} s before the chapter ends" if at < 0 else f"{at:g} s into the chapter"


def write_vtt(path: Path, cues: list[tuple[float, float, str]]) -> None:
    lines = ["WEBVTT", ""]
    for n, (a, b, s) in enumerate(cues, 1):
        lines += [str(n), f"{vtt_t(a)} --> {vtt_t(b)}", s, ""]
    path.write_text("\n".join(lines), encoding="utf-8")


# ── per-chapter caption files (what the app loads) ───────────────────────────
# captions/<lang>/<NN-id>.vtt, one per chapter. Times count from the start of that chapter's narration
# (time 0 = the first sound of voice/<lang>/<NN-id>.*), so they stay right whatever the pace or stretch.
LANG_CODE = re.compile(r"^[a-z]{2,3}(-[a-z0-9]{2,8})?$")


def chapter_cues(pack: dict, i: int, lang: str, root: Path) -> list[tuple[float, float, str]]:
    c = pack["chapters"][i]
    text = c["narration"].get(lang, "")
    parts = sentences(text)
    if not parts:
        return []
    lead, _ = lead_tail(pack)
    vdir = pack.get("media", {}).get("voice", {}).get("dir", "voice")
    voice = find(root / vdir / lang, stems(i, c), AUDIO_EXT)
    span = (audio_seconds(voice) if voice else None) or min(estimate_speech(text, lang), max(1.0, float(c["duration"]) - lead - 0.5))
    total = sum(len(s) + 12 for s in parts)
    t, cues = 0.0, []
    for s in parts:
        d = (len(s) + 12) / total * span
        cues.append((t, t + d, s))
        t += d
    return cues


def write_chapter_vtt(path: Path, cues: list, overwrite: bool, note: str = "") -> bool:
    if path.exists() and not overwrite:
        print(f"  keep  {path.name} (exists; --overwrite to replace)")
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = ["WEBVTT", ""] + ([f"NOTE {note}", ""] if note else [])
    for n, (a, b, s) in enumerate(cues, 1):
        lines += [str(n), f"{vtt_t(a)} --> {vtt_t(b)}", s, ""]
    path.write_text("\n".join(lines), encoding="utf-8")
    print(f"  wrote {path.relative_to(path.parents[2])}")
    return True


def parse_vtt(text: str) -> list[tuple[float, float, str]]:
    """WebVTT or SubRip → [(start, end, text)] in seconds (mirrors parseCaptions in web/media.js)."""
    def sec(v: str) -> float | None:
        m = re.match(r"^\s*(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})", v)
        return int(m[1] or 0) * 3600 + int(m[2]) * 60 + int(m[3]) + int(m[4].ljust(3, "0")) / 1000 if m else None
    cues = []
    for block in re.split(r"\n{2,}", text.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")):
        lines = block.split("\n")
        k = next((n for n, l in enumerate(lines) if "-->" in l), -1)
        if k < 0:
            continue
        a, b = (sec(x) for x in lines[k].split("-->", 1))
        body = re.sub(r"<[^>]*>", "", "\n".join(lines[k + 1:])).strip()
        if body and a is not None and b is not None and b > a:
            cues.append((a, b, body))
    return sorted(cues)


def cmd_captions(pack: dict, media: Path, template: str | None, split: str | None, lang: str | None, overwrite: bool, only: list[str]) -> None:
    root = media / pack.get("media", {}).get("root", pack["id"])
    cdir = root / pack.get("media", {}).get("captions", {}).get("dir", "captions")
    chapters = pack["chapters"]
    pick = [i for i, c in enumerate(chapters) if not only or c["id"] in only or f"{i:02d}" in only or str(i) in only]
    name = lambda i: f"{i:02d}-{chapters[i]['id']}.vtt"  # noqa: E731
    if split:
        if not lang or not LANG_CODE.match(lang):
            sys.exit("--split needs --lang with a language code such as ja, fr or pt-br.")
        cues = parse_vtt(Path(split).read_text(encoding="utf-8-sig"))
        lead, _ = lead_tail(pack)
        starts = starts_of(pack)
        print(f"Splitting {len(cues)} cues of {split} at the planned chapter starts ({fmt_t(starts[-1])} in all):")
        for i in pick:
            mine = [(a, b, s) for a, b, s in cues if starts[i] <= a < starts[i + 1]]
            if mine:
                off = starts[i] + lead
                write_chapter_vtt(cdir / lang / name(i), [(max(0.0, a - off), max(0.05, b - off), s) for a, b, s in mine], overwrite)
        return
    if template:
        if not LANG_CODE.match(template):
            sys.exit("--template needs a language code such as ja, fr or pt-br.")
        print(f"Translation templates in {cdir / template} (English text and timings; replace the text lines, keep the times):")
        for i in pick:
            write_chapter_vtt(cdir / template / name(i), chapter_cues(pack, i, "en", root), overwrite,
                              f"Template for '{template}'. Replace each English line with its translation; keep the times.")
        return
    langs = [lang] if lang else sorted({l for c in chapters for l in c.get("narration", {})})
    for l in langs:
        print(f"Captions {l} -> {cdir / l}")
        for i in pick:
            cues = chapter_cues(pack, i, l, root)
            if cues:
                write_chapter_vtt(cdir / l / name(i), cues, overwrite)


def cmd_script(pack: dict, media: Path) -> None:
    root = media / pack.get("media", {}).get("root", pack["id"])
    (root / "captions").mkdir(parents=True, exist_ok=True)
    prod = pack.get("production", {})
    lead, tail = lead_tail(pack)
    starts = starts_of(pack)
    total = starts[-1]
    chapters = pack["chapters"]
    shot_len = 8.0

    # prompts.csv — one row per shot, ready for batch generation
    with (root / "prompts.csv").open("w", newline="", encoding="utf-8-sig") as fh:
        w = csv.writer(fh)
        w.writerow(["chapter", "id", "shot", "start_s", "length_s", "camera", "prompt", "negative", "palette", "output_file"])
        for i, c in enumerate(chapters):
            n = max(1, math.ceil(float(c["duration"]) / shot_len))
            for k in range(n):
                shot = c["shots"][min(k, len(c["shots"]) - 1)]
                ln = min(shot_len, float(c["duration"]) - k * shot_len)
                cont = "" if k < len(c["shots"]) else " Continue the previous shot seamlessly."
                w.writerow([f"{i:02d}", c["id"], k + 1, round(starts[i] + k * shot_len, 2), round(ln, 2), shot["camera"],
                            f"{shot['prompt']}{cont} {prod.get('style', '')} {prod.get('composition', '')}".strip(),
                            prod.get("negative", ""), " ".join(c.get("palette", [])), f"video/shots/{i:02d}-{c['id']}-s{k + 1}.mp4"])

    for lang in ("en", "hi"):
        write_vtt(root / "captions" / f"{lang}.vtt", caption_cues(pack, lang))

    t = pack.get("title", {})
    md = [
        f"# {t.get('en', pack['id'])} — documentary script (video + audio)",
        f"### {t.get('hi', '')}",
        "",
        f"Pack `{pack['id']}` v{pack.get('version', '1')} · {len(chapters)} chapters · total **{fmt_t(total)}** "
        f"({round(total)} s) at the planned pace. Generated by `tools/media_pack.py script` from `web/packs/{pack['id']}.json`; "
        "edit the pack, not this file, and regenerate.",
        "",
        "**How it plays in the app.** Cosmic History (key `B`) turns each era into one chapter. While it plays, the app shows the "
        "chapter's video *under* its own star animation (both opacities are adjustable), plays the narration in the chosen language "
        "(English or हिन्दी) with captions, and plays the music for the act. Every file is optional: missing files are skipped, so you "
        "can add chapters one at a time. If a recorded narration is longer than planned, the app stretches that chapter to fit.",
        "",
        "## 1. Timeline",
        "",
        "| # | File stem | Chapter | हिन्दी | Starts | Length | Video | Stars | Act |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for i, c in enumerate(chapters):
        look = {**pack.get("defaults", {}), **c.get("look", {})}
        a = act_of(pack, i)
        md.append(f"| {i:02d} | `{i:02d}-{c['id']}` | {c['title']['en']} | {c['title'].get('hi', '')} | {fmt_t(starts[i])} | {c['duration']} s | "
                  f"{round(look.get('videoOpacity', 0.8) * 100)}% | {round(look.get('starOpacity', 1) * 100)}% | {a['id'] if a else ''} |")
    md += [
        "",
        "## 2. Production specs",
        "",
        f"- **Video:** {prod.get('video_spec', '')}",
        f"- **Composition (important):** {prod.get('composition', '')}",
        f"- **Style suffix for every prompt:** {prod.get('style', '')}",
        f"- **Negative prompt:** {prod.get('negative', '')}",
        f"- **Narration:** {prod.get('voice_spec', '')} Narration starts {lead} s into each chapter and should end at least {tail} s before it ends.",
        f"- **English voice:** {prod.get('voices', {}).get('en', '')}",
        f"- **Hindi voice:** {prod.get('voices', {}).get('hi', '')}",
        f"- **Pronunciation:** {prod.get('pronunciation', '')}",
        f"- **Music:** {prod.get('music_spec', '')}",
        "",
        "### File names (put them in `media/cosmos/`)",
        "",
        "| What | Path | Accepted formats |",
        "|---|---|---|",
        "| Chapter video | `video/NN-id.mp4` (e.g. `video/07-cmb.mp4`) | " + ", ".join(pack["media"]["video"]["formats"]) + " |",
        "| English narration | `voice/en/NN-id.m4a` | " + ", ".join(pack["media"]["voice"]["formats"]) + " |",
        "| Hindi narration | `voice/hi/NN-id.m4a` | same as above |",
        "| Music per act | `music/act1.m4a` … `music/act5.m4a` | " + ", ".join(pack["media"]["music"]["formats"]) + " |",
        "| Sound effects | `sfx/<id>.wav` (e.g. `sfx/bang.wav`) | " + ", ".join(pack["media"]["sfx"]["formats"]) + " |",
        "",
        "`NN-id` is the file stem from the timeline above (for example `07-cmb`); `NN.ext` or `id.ext` alone also work.",
        "",
        "### Workflow",
        "",
        "1. Generate the shots from `prompts.csv` (8-second shots; one row per shot, already including the style and composition text). "
        "If your generator supports image-to-video, start each shot from the last frame of the previous one for continuity.",
        "2. Join the shots of a chapter and trim to its length, for example:",
        "   `ffmpeg -f concat -safe 0 -i list.txt -t <length> -an -c:v libx264 -crf 18 -pix_fmt yuv420p video/07-cmb.mp4`",
        "3. Record or synthesise narration per chapter and language; `python tools/media_pack.py voice --lang en` makes drafts with an installed Windows voice.",
        "4. Drop the files into `media/cosmos/` and run `python tools/media_pack.py check`. In the app, open Cosmic History → ⋯ → Rescan.",
        "5. When the final narration is recorded: `python tools/media_pack.py retime --from-audio` then `script` to refresh timings and captions.",
        "",
        "## 3. Chapters",
        "",
    ]
    for i, c in enumerate(chapters):
        look = {**pack.get("defaults", {}), **c.get("look", {})}
        a = act_of(pack, i)
        dur = float(c["duration"])
        md += [
            f"### {i:02d} · {c['title']['en']} — {c['title'].get('hi', '')}",
            "",
            f"`{fmt_t(starts[i])}–{fmt_t(starts[i + 1])}` · **{c['duration']} s** · {a['title']['en'] if a else ''} · "
            f"in-app look: video {round(look.get('videoOpacity', 0.8) * 100)}%, stars {round(look.get('starOpacity', 1) * 100)}%, "
            f"plasma {round(look.get('plasma', 1) * 100)}% · palette " + " ".join(f"`{h}`" for h in c.get("palette", [])),
            "",
            f"Files: `video/{i:02d}-{c['id']}.mp4` · `voice/en/{i:02d}-{c['id']}.m4a` · `voice/hi/{i:02d}-{c['id']}.m4a`",
            "",
            "| Shot | Time in chapter | Camera | Prompt |",
            "|---|---|---|---|",
        ]
        n = max(1, math.ceil(dur / shot_len))
        for k in range(n):
            shot = c["shots"][min(k, len(c["shots"]) - 1)]
            a0, a1 = k * shot_len, min(dur, (k + 1) * shot_len)
            prompt = shot["prompt"] + ("" if k < len(c["shots"]) else " *(continue the previous shot seamlessly)*")
            md.append(f"| {k + 1} | {a0:.0f}–{a1:.0f} s | {shot['camera']} | {prompt} |")
        for lang, label in (("en", "Narration — English"), ("hi", "नैरेशन — हिन्दी")):
            text = c["narration"].get(lang, "")
            md += ["", f"**{label}** · starts at {lead} s · {len(text.split())} words · ≈{estimate_speech(text, lang):.0f} s", "", f"> {text}"]
        cues = [s for s in pack.get("sfx", []) if s["chapter"] == c["id"]]
        if cues:
            md += [""] + [f"*SFX `sfx/{s['id']}`, {when(s['at'])}: {s['brief']}*" for s in cues]
        md.append("")
    md += ["## 4. Music cue sheet", "", "| Act | Chapters | Starts | Length | Brief | Prompt for a music generator |", "|---|---|---|---|---|---|"]
    ids = [c["id"] for c in chapters]
    for a in pack.get("acts", []):
        i0, i1 = ids.index(a["from"]), ids.index(a["to"])
        md.append(f"| `music/{a['music']}` — {a['title']['en']} / {a['title'].get('hi', '')} | {i0:02d}–{i1:02d} | {fmt_t(starts[i0])} | "
                  f"{fmt_t(starts[i1 + 1] - starts[i0])} | {a['brief']} | `{a['prompt']}` |")
    md += ["", "Music loops if it is shorter than its act and is ducked to "
           f"{round(pack['media']['music'].get('duck', 0.35) * 100)}% under narration.", "",
           "## 5. Sound effects", "", "| File | Chapter | When | Brief |", "|---|---|---|---|"]
    for s in pack.get("sfx", []):
        md.append(f"| `sfx/{s['id']}` | {s['chapter']} | {when(s['at'])} | {s['brief']} |")
    md += ["", "## 6. Captions", "",
           "`captions/en.vtt` and `captions/hi.vtt` are timed to the planned durations (useful as subtitle tracks in a video editor "
           "or on YouTube). The app builds its own captions from the pack and re-times them to recorded narration automatically.", "",
           "## 7. Licences", "",
           "Use generators, voices, music and stock footage whose terms allow your intended use (check commercial rights), and keep "
           "a note of the tool and licence for each file. Real data in the app (the Planck CMB map) keeps its own credit.", ""]
    (root / "SCRIPT.md").write_text("\n".join(md), encoding="utf-8")
    print(f"Wrote {root / 'SCRIPT.md'}\n      {root / 'prompts.csv'}\n      {root / 'captions' / 'en.vtt'} · hi.vtt")


# ── check ────────────────────────────────────────────────────────────────────
def cmd_check(pack: dict, media: Path) -> None:
    m = pack.get("media", {})
    root = media / m.get("root", pack["id"])
    print(f"Media folder: {root}{'' if root.is_dir() else '  (missing)'}")
    counts = {"video": 0, "en": 0, "hi": 0}
    for i, c in enumerate(pack["chapters"]):
        v = find(root / m["video"]["dir"], stems(i, c), m["video"]["formats"])
        en = find(root / m["voice"]["dir"] / "en", stems(i, c), m["voice"]["formats"])
        hi = find(root / m["voice"]["dir"] / "hi", stems(i, c), m["voice"]["formats"])
        counts["video"] += bool(v); counts["en"] += bool(en); counts["hi"] += bool(hi)
        mark = lambda p: "✓" if p else "·"  # noqa: E731
        print(f"  {i:02d} {c['id']:<20} video {mark(v)}  voice-en {mark(en)}  voice-hi {mark(hi)}")
    music = [a for a in pack.get("acts", []) if find(root / m["music"]["dir"], [a["music"], a["id"]], m["music"]["formats"])]
    sfx = [s for s in pack.get("sfx", []) if find(root / m["sfx"]["dir"], [s.get("file") or s["id"]], m["sfx"]["formats"])]
    n = len(pack["chapters"])
    print(f"Videos {counts['video']}/{n} · English voice {counts['en']}/{n} · Hindi voice {counts['hi']}/{n} · "
          f"music {len(music)}/{len(pack.get('acts', []))} · sfx {len(sfx)}/{len(pack.get('sfx', []))}")
    cdir = root / m.get("captions", {}).get("dir", "captions")
    langs = sorted(d.name for d in cdir.iterdir() if d.is_dir()) if cdir.is_dir() else []
    caps = {l: sum(bool(find(cdir / l, stems(i, c), ["vtt", "srt"])) for i, c in enumerate(pack["chapters"])) for l in langs}
    print("Caption files: " + (", ".join(f"{l} {k}/{n}" for l, k in caps.items()) or "none (python tools/media_pack.py captions)"))


# ── placeholders (ffmpeg) ────────────────────────────────────────────────────
def cmd_placeholders(pack: dict, media: Path, size: str, overwrite: bool, only: list[str]) -> None:
    ff = shutil.which("ffmpeg")
    if not ff:
        sys.exit("ffmpeg not found on PATH.")
    m = pack["media"]
    out = media / m.get("root", pack["id"]) / m["video"]["dir"]
    out.mkdir(parents=True, exist_ok=True)
    font = next((f for f in (Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts" / "segoeui.ttf",
                             Path("/System/Library/Fonts/Supplemental/Arial.ttf"), Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"))
                 if f.is_file()), None)
    ffpath = lambda p: str(p).replace("\\", "/").replace(":", "\\:")  # noqa: E731 — filter-graph path escaping
    tmp = Path(tempfile.mkdtemp(prefix="antariksha-ph-"))
    for i, c in enumerate(pack["chapters"]):
        if only and c["id"] not in only and f"{i:02d}" not in only:
            continue
        existing = find(out, stems(i, c), m["video"]["formats"])
        if existing and not overwrite:
            print(f"  {i:02d} {c['id']:<20} kept {existing.name}")
            continue
        pal = (c.get("palette") or ["#05070F", "#3A2E5C"]) + ["#05070F"]
        c0, c1 = pal[0].lstrip("#"), pal[1].lstrip("#")
        dur = float(c["duration"])
        vf = "vignette=PI/4"
        if font:
            fp = ffpath(font)
            title = tmp / f"{i:02d}.txt"   # textfile: no escaping of ':' or quotes in titles
            title.write_text(f"{i:02d}  {c['title']['en']}", encoding="utf-8")
            vf += (f",drawtext=fontfile='{fp}':textfile='{ffpath(title)}':x=(w-tw)/2:y=h*0.42:fontsize=h/14:fontcolor=white@0.85"
                   f",drawtext=fontfile='{fp}':text='placeholder video':x=(w-tw)/2:y=h*0.42+h/11:fontsize=h/32:fontcolor=white@0.5")
        target = out / f"{i:02d}-{c['id']}.mp4"
        cmd = [ff, "-v", "error", "-y", "-f", "lavfi",
               "-i", f"gradients=s={size}:c0=0x{c0}:c1=0x{c1}:speed=0.015:duration={dur}:rate=24",
               "-vf", vf, "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "30", "-pix_fmt", "yuv420p",
               "-movflags", "+faststart", str(target)]
        r = subprocess.run(cmd, capture_output=True, text=True)
        print(f"  {i:02d} {c['id']:<20} {'made ' + target.name if r.returncode == 0 else 'FAILED: ' + r.stderr.strip()[:200]}")
    shutil.rmtree(tmp, ignore_errors=True)


# ── voice drafts (Windows OneCore voices via WinRT) ──────────────────────────
VOICE_PS = r"""
param([string]$JobPath)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }
$job = Get-Content -Raw -Encoding UTF8 $JobPath | ConvertFrom-Json
$all = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices
$voice = $all | Where-Object { $_.Language -like ($job.lang + '*') -and ($job.voice -eq '' -or $_.DisplayName -like ('*' + $job.voice + '*')) } | Select-Object -First 1
if (-not $voice) { Write-Output ('NOVOICE ' + (($all | ForEach-Object { $_.DisplayName + ' (' + $_.Language + ')' }) -join '; ')); exit 3 }
$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$synth.Voice = $voice
Write-Output ('VOICE ' + $voice.DisplayName + ' (' + $voice.Language + ')')
foreach ($item in $job.items) {
  $stream = Await ($synth.SynthesizeSsmlToStreamAsync($item.ssml)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  $src = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
  $fs = [System.IO.File]::Create($item.out)
  $src.CopyTo($fs); $fs.Close(); $src.Dispose(); $stream.Dispose()
  Write-Output ('WROTE ' + $item.out)
}
"""


def cmd_voice(pack: dict, media: Path, lang: str, voice: str, rate: int, overwrite: bool, only: list[str]) -> None:
    if sys.platform != "win32":
        sys.exit("Draft voices use Windows speech; on other systems record or synthesise the files and drop them in media/.")
    m = pack["media"]
    out = media / m.get("root", pack["id"]) / m["voice"]["dir"] / lang
    out.mkdir(parents=True, exist_ok=True)
    xml_lang = "hi-IN" if lang == "hi" else "en-US"
    items = []
    for i, c in enumerate(pack["chapters"]):
        if only and c["id"] not in only and f"{i:02d}" not in only:
            continue
        existing = find(out, stems(i, c), m["voice"]["formats"])
        if existing and not overwrite:
            print(f"  {i:02d} {c['id']:<20} kept {existing.name}")
            continue
        text = c["narration"].get(lang, "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        ssml = (f"<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='{xml_lang}'>"
                f"<prosody rate='{rate:+d}%'>{text}</prosody></speak>")
        items.append({"ssml": ssml, "out": str(out / f"{i:02d}-{c['id']}.wav")})
    if not items:
        print("Nothing to synthesise.")
        return
    with tempfile.TemporaryDirectory() as tmp:
        job = Path(tmp) / "job.json"
        script = Path(tmp) / "voice.ps1"
        job.write_text(json.dumps({"lang": lang, "voice": voice or "", "items": items}, ensure_ascii=False), encoding="utf-8")
        script.write_text(VOICE_PS, encoding="utf-8-sig")
        r = subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(script), "-JobPath", str(job)],
                           capture_output=True, text=True, encoding="utf-8", errors="replace")
    for line in r.stdout.splitlines():
        if line.startswith("NOVOICE"):
            sys.exit(f"No installed Windows voice for '{lang}'. Installed: {line[8:]}\n"
                     "Add one in Settings → Time & language → Speech → Add voices (e.g. Hindi), then run this again.")
        print("  " + line)
    if r.returncode != 0:
        sys.exit(r.stderr.strip()[:600] or f"PowerShell exited with {r.returncode}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("command", choices=["retime", "script", "captions", "check", "placeholders", "voice"])
    ap.add_argument("--pack", default="cosmos")
    ap.add_argument("--media", help="media folder (default claude/media or ANTARIKSHA_MEDIA_DIR)")
    ap.add_argument("--from-audio", action="store_true", help="retime: use recorded narration lengths")
    ap.add_argument("--size", default="1280x720", help="placeholders: frame size")
    ap.add_argument("--lang", help="voice: en or hi (default en); captions: one language only, or the --split language")
    ap.add_argument("--template", help="captions: write translation templates for this language code")
    ap.add_argument("--split", help="captions: a whole-documentary .vtt/.srt to cut into per-chapter files (with --lang)")
    ap.add_argument("--voice", default="", help="voice: part of the voice name, e.g. Mark or Kalpana")
    ap.add_argument("--rate", type=int, default=-8, help="voice: speaking rate change in percent")
    ap.add_argument("--only", nargs="*", default=[], help="chapter ids or numbers to process")
    ap.add_argument("--overwrite", action="store_true")
    a = ap.parse_args()
    pack, path = load_pack(a.pack)
    media = media_root(a.media)
    if a.command == "retime":
        cmd_retime(pack, path, media, a.from_audio)
    elif a.command == "script":
        cmd_script(pack, media)
    elif a.command == "captions":
        cmd_captions(pack, media, a.template, a.split, a.lang, a.overwrite, a.only)
    elif a.command == "check":
        cmd_check(pack, media)
    elif a.command == "placeholders":
        cmd_placeholders(pack, media, a.size, a.overwrite, a.only)
    else:
        if (a.lang or "en") not in ("en", "hi"):
            sys.exit("voice: --lang must be en or hi.")
        cmd_voice(pack, media, a.lang or "en", a.voice, a.rate, a.overwrite, a.only)


if __name__ == "__main__":
    main()
