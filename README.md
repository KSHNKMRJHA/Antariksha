# Antariksha Studio

**Follow Antariksha:** [Instagram](https://www.instagram.com/antariksha_studio/) · [Threads](https://www.threads.com/@antariksha_studio) · [YouTube](https://www.youtube.com/channel/UC-jWdSu_Okr7nxWPtESNPCw)

## Download

This repository holds the **code** of the v2 desktop Studio. The full Studio with all its data (about 22 GB,
plus an optional 12 GB NASA APOD gallery) is on the
[latest release](https://github.com/KSHNKMRJHA/Antariksha/releases/latest).

**Windows:** download `AntarikshaHelper.exe` from that page and open it. It downloads the parts, checks and
unpacks them into the folder you choose. From v2.0.2 on, the Studio
updates itself and brings back missing files: **File → Check for updates**. Opening the helper again does the same. Windows may
warn that the program is from an unknown publisher: choose **More info → Run anyway**.

**Any system with Python:** download `restore_data.py` from there and run:

```bash
python restore_data.py --without-apod   # Studio only (~22 GB)
python restore_data.py --with-apod      # Studio + APOD gallery (~34 GB)
```

See [DOWNLOAD_V2.md](DOWNLOAD_V2.md) for downloading the parts by hand.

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

---

## Credits

Created by **Kishan J.** ([KSHNKMRJHA](https://github.com/KSHNKMRJHA)).

Data and imagery come from:

- **NASA / JPL Solar System Dynamics and NAIF** — DE430 planetary ephemeris and planet/moon satellite kernels (SPICE).
- **OpenSpace** (0.22.1) — data-pack layout, textures, models and the Milky Way volume method.
- **AMNH Hayden Planetarium, Digital Universe** — star, galaxy and survey catalogs (via OpenSpace).
- **National Astronomical Observatory of Japan (NAOJ)** — Milky Way RGBA volume (via OpenSpace).
- **NASA, JPL, USGS, ESA, STScI, ESO** — planet and moon textures and imagery.
- **CelesTrak** (T.S. Kelso) — satellite element sets.
- **IAU** — constellation boundaries.
- **NASA Astronomy Picture of the Day (APOD)** — the optional gallery; each picture is credited to its
  author in `media/apod/index.json`.

## Licences

- Antariksha Studio's own code: **MIT**, © 2026 Kishan J. — see [LICENSE](LICENSE).
- Bundled components keep their own licences:

| Component | Licence |
|---|---|
| three.js r172 | MIT |
| OpenSpace 0.22.1 (data layout and methods) | MIT |
| NumPy | BSD-3-Clause |
| python-sgp4 | MIT |
| SpiceyPy | MIT |
| NAIF CSPICE | NAIF rules: free to use and redistribute, no warranty |

- Data terms: NASA/JPL data is US Government work (public domain in the US; credit NASA/JPL).
  Digital Universe catalogs require attribution and are for non-commercial, educational use.
  ESO images are CC BY 4.0. NAOJ volume: credit "NAOJ / OpenSpace". CelesTrak: free use with attribution.

Full notices and licence texts: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) (also in the app under
**Studio → Open source**).

## Disclaimer

Antariksha Studio is an independent, non-commercial educational project. It is **not affiliated with,
endorsed by or sponsored by** NASA, JPL, ESA, AMNH, NAOJ, the OpenSpace project or any other organisation
named above. Their names are used only to credit the source of the data.

The software and data are provided **"as is", without warranty of any kind**. Positions, eclipses, events
and other results are computed for education and visualisation and may contain errors; do not rely on
them for navigation, safety, scientific publication or any other critical purpose.

APOD pictures are the property of their credited authors. Many are copyrighted and are included in the
optional gallery only for personal, non-commercial, educational viewing. Do not reuse them elsewhere
without the author's permission. If you are a rights holder and want an image removed, please
[open an issue](https://github.com/KSHNKMRJHA/Antariksha/issues).
