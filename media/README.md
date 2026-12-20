# Antariksha Studio — media folder

Everything here is optional. The app finds files by name, so you can add a few at a time. Missing
files are skipped.

| Folder | What goes in it | Used by |
|---|---|---|
| `cosmos/video/` | One clip per chapter: `00-planck.mp4` … `23-heat-death.mp4` | Cosmic History (key B): plays under the star animation |
| `cosmos/voice/en/` | English narration per chapter: `00-planck.m4a` … | Cosmic History, when the language is EN |
| `cosmos/voice/hi/` | Hindi narration per chapter (same names) | Cosmic History, when the language is हिन्दी |
| `cosmos/music/` | `act1.m4a` … `act5.m4a`, one per act | Cosmic History; lowered under narration |
| `cosmos/sfx/` | `bang.wav`, `release.wav`, `ignite.wav`, `last-light.wav` | Cosmic History sound effects |
| `cosmos/captions/<lang>/` | One caption file per chapter: `ja/00-planck.vtt` … (`.vtt` or `.srt`) | Cosmic History captions in that language, with or without a recording in it |
| `cosmos/captions/` | `en.vtt`, `hi.vtt` (whole documentary, generated) | Subtitles for a video editor or YouTube; the app does not read these |
| `library/` | Your own videos and music, any names, any subfolders | Media panel (key P): screen, sky, history background, music bed |

**Start here:** `cosmos/SCRIPT.md` is the full production script. It has the timeline, AI video
prompts for every shot, English and Hindi narration, music and sound-effect cues, file specs and the
workflow. `cosmos/prompts.csv` has the same shots, one row each, for batch generation.

## Tools

```
python tools/media_pack.py check                 # what is present / missing
python tools/media_pack.py placeholders          # labelled preview clips for chapters without video
python tools/media_pack.py voice --lang en       # draft narration with an installed Windows voice
python tools/media_pack.py retime --from-audio   # fit chapter lengths to recorded narration
python tools/media_pack.py script                # regenerate SCRIPT.md, prompts.csv, captions
python tools/media_pack.py captions              # per-chapter caption files for EN and HI
python tools/media_pack.py captions --template ja             # ja/ files with the English text, to translate
python tools/media_pack.py captions --split ja.srt --lang ja  # cut a whole-film subtitle file into chapters
```

**Caption files.** `<lang>` is a language code (`ja`, `fr`, `pt-br` …). Times in each file count from
the start of that chapter's narration. A language with files appears in Cosmic History's caption
choices on its own, so you can show, for example, Japanese captions under English narration. To add
one: run `captions --template ja`, replace each English line with its translation (keep the times),
then press "Rescan media folder" in Cosmic History's media sources (or restart). `captions` keeps files that already exist
unless you add `--overwrite`. `--split` cuts a subtitle file made for the whole documentary at the
chapter starts the pack plans. If recordings are added later, run `captions` again (with `--overwrite`
for generated files) so the times follow the recorded lengths.

The script text lives in `web/packs/cosmos.json`. Edit it there, then run `script`. To override the
pack without touching the app, put a copy at `media/cosmos/pack.json`; the app prefers it.

## Formats that play

* **Video:** MP4 (H.264, or HEVC where Windows has the extension), WebM (VP9/AV1), MOV/M4V (H.264).
  For underlays: 1920×1080 to 3840×2160, 24–30 fps, no audio track.
* **Audio:** M4A/AAC, MP3, OGG/Opus, WAV, FLAC.
* **Links:** direct `.mp4`/`.webm`/`.mp3` URLs, YouTube, Vimeo. YouTube and Vimeo play only in the
  floating screen, never under the scene: their players must stay visible and unobscured.

Use the environment variable `ANTARIKSHA_MEDIA_DIR` to keep media on another drive.

`apod/` holds the APOD gallery (hard links to D:\Wallpaper\apod, thumbnails, index). It is rebuilt by the tools in `tools/apod_*.py`; see `docs/GALLERY.md`.
