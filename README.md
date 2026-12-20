# Antariksha Studio

## Download

This repository holds the **code** of the v2 desktop Studio. The full Studio with all its data (about 22 GB,
plus an optional 12 GB NASA APOD gallery) is on the
[v2.0.0 release](https://github.com/KSHNKMRJHA/Antariksha/releases/tag/v2.0.0).
Download `restore_data.py` from there and run:

```bash
python restore_data.py --without-apod   # Studio only (~22 GB)
python restore_data.py --with-apod      # Studio + APOD gallery (~34 GB)
```

See [DOWNLOAD_V2.md](DOWNLOAD_V2.md) for downloading the parts by hand. The previous version (v1.2) stays
available at tag [v1.2.0](https://github.com/KSHNKMRJHA/Antariksha/tree/v1.2.0).

---

# Antariksha Studio — portable build

Self-contained: app, engine, data (DE430 + 423-moon kernels + Milky Way volume + 34 catalogs + 354 cards),
three.js and launchers. Move or copy this folder anywhere (other drive, USB, another PC).

| System | Start |
|---|---|
| Windows | double-click `Launch_Antariksha_Studio.bat` |
| macOS | double-click `Launch_Antariksha_Studio.command` (first time: right-click → Open) |
| Linux | `./launch_antariksha_studio.sh` |

Needs Python 3.10+. Windows + Python 3.14 uses the bundled wheels (fully offline).
Other systems install `numpy`, `sgp4`, `spiceypy` once (`pip install --user -r requirements.txt`);
without them the app still runs with the Kepler ephemeris (1800–2050).

Options: `--browser` (normal tab), `--no-window` (server only), `--port 8030`.
Your settings, saved views and snapshots live in `user/` inside this folder.
Video and audio: documentary files go in `media/cosmos/` (file names, AI prompts and the
English/Hindi script are in `media/cosmos/SCRIPT.md`), your own clips and music in
`media/library/`; play them from the Media panel (key P). Later builds keep files you add there.
`MANIFEST.json` lists every file with its SHA-256; verify with
`python tools/make_portable.py --verify --out <this folder>` from the source workspace.

Created by Kishan J. — https://github.com/KSHNKMRJHA · MIT licence.
