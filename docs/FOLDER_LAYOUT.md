# Folder layout (2026-12-20)

This repository is the standalone desktop **Antariksha Studio**. The folder is self-contained: copy or
move it anywhere and start it with the launcher for your system.

| Part | What it is |
|---|---|
| `studio_server.py`, `engine\` | the local Python server and the ephemeris/event engine |
| `web\` | the browser UI |
| `data\` | ephemeris kernels, OpenSpace data, catalogs and encyclopedia cards (big files ship in the release) |
| `missions\` | spacecraft kernels and models (shipped in the release) |
| `media\` | cosmos films and voice tracks, and the optional APOD gallery (shipped in the release) |
| `tools\` | update engine, APOD, voiceover, file check, `render4k`, release packer |
| `docs\` | documentation |
| `user\` | your prefs, bookmarks and captures (created on first run, never uploaded) |

Start with `Launch_Antariksha_Studio.bat` (Windows), `Launch_Antariksha_Studio.command` (macOS) or
`launch_antariksha_studio.sh` (Linux).

## Getting the data

The code is on `main`; the data (about 21 GB, plus 12 GB for the optional APOD gallery) is in zip parts
on the [v2.0.0 release](https://github.com/KSHNKMRJHA/Antariksha/releases/tag/v2.0.0). Run
`python restore_data.py --with-apod` or `--without-apod`; see `DOWNLOAD_V2.md`.

## Paths

- `tools\apod_sync.py` uses `D:\Wallpaper\apod` while it exists, then `media\apod\images`
  (`APOD_ARCHIVE` overrides it).
- `tools\render4k\render.mjs` writes to `media\cosmos\video`.
- Copying the folder to another drive turns any NTFS hard links into ordinary files, which is fine.
