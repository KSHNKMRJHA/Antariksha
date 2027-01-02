<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/readme/logo-dark.png">
    <img src=".github/readme/logo-light.png" alt="Antariksha" width="460">
  </picture>
</p>

<h3 align="center">The space station flies the distance from Kanyakumari to Kashmir in 7 minutes.<br>Ride along with it.</h3>

<p align="center">
  Antariksha is a free, open source 3D space app for your PC, made in India.<br>
  You do the flying. The positions are real.
</p>

<p align="center">
  <a href="https://github.com/KSHNKMRJHA/Antariksha/releases/latest"><b>Download for Windows</b></a>
  &nbsp;·&nbsp; <a href="#get-it">macOS and Linux</a>
  &nbsp;·&nbsp; <a href="https://github.com/KSHNKMRJHA/Antariksha/releases/latest">What is new in version 3</a>
</p>

![The International Space Station above the Earth, with thousands of satellites behind it](.github/readme/station.jpg)

**Follow Antariksha:** [Instagram](https://www.instagram.com/antariksha_studio/) · [Threads](https://www.threads.com/@antariksha_studio) · [YouTube](https://www.youtube.com/channel/UC-jWdSu_Okr7nxWPtESNPCw)

## Five things to try first

**1. Find out who is above you.** About 17,000 working satellites, each one where it is this minute. Filter them by
country, purpose or orbit, click one, and the camera goes along with it. Then scroll out until the Earth is a dot
among the planets. The satellite dashboard sorts them into 46 groups and shows which ones are in sunlight right now.

![Working satellites around the Earth](.github/readme/satellites.jpg)

**2. Land with Chandrayaan-3.** Its loops round the Earth, the long coast, the moment the Moon catches it: seven
steps, at true distances, with the real dates. There are 38 journeys in all, from Apollo 8 and Voyager to Mangalyaan
and Aditya-L1.

![Chandrayaan-3 as the Moon catches it, step 4 of 7](.github/readme/mission.jpg)

**3. Look for Vikram.** The Moon alone has more than 9,000 named places here, and landing sites from every country
that got there. Another 49 worlds have their names too, down to the asteroid Bennu.

![Names and landing sites on the Moon](.github/readme/names.jpg)

**4. Count Jupiter's moons.** 98 of them move on their real orbits, and most go round the wrong way. In total 423
moons are waiting, with day and night on the correct side.

![Jupiter and its moons](.github/readme/moons.jpg)

**5. Drag the date.** The timeline runs from 1850 to 2150 in one pull. Go to an eclipse your grandparents saw, or one
your grandchildren will. The Panchang is in there as well, worked out from the same positions.

![Saturn with its rings and moons](.github/readme/saturn.jpg)

Satellites also bring news of the Earth itself: rain, sea temperature, ice, fires and lightning on the globe, the clouds
over India every half hour, films of the Sun, and live 4K video from the space station. You can save the raw data too.

**Or just ask Tara.** She is the Studio's own assistant. Write or speak to her in English, Hindi or Hinglish: "take me to
Titan", "when does the Moon rise today?", "turn off names and orbits". The model runs on your PC, and what you say is not
sent to us or to anyone else. Only when she looks something up do the search words go to the web, and you can switch that
off. She is an extra download of about 2.8 GB, or 3.9 GB with speech, and she can be wrong, so check what matters.

There is more when you want it: 386,568 stars measured by ESA, all 88 constellations, tonight's rising times for your
town, the Sun and the solar wind right now, and Cosmic History, which starts at the Big Bang and does not stop at today.

## Real, and where it is not

- Planets and moons come from NASA/JPL's own position files (DE430 and the satellite kernels). Satellites come from
  CelesTrak's orbit data.
- The Sun lights every world from the right side for the date you chose.
- Space is mostly empty, so some things are drawn larger than they are: planets in the overview, the space station and
  the spacecraft. The mission screen tells you when that happens.
- Some mission paths, such as JUICE after 2024, are flight plans and are marked as plans.

## Get it

**Windows**

1. Download `AntarikshaHelper.exe` from the [latest release](https://github.com/KSHNKMRJHA/Antariksha/releases/latest)
   and open it.
2. Choose a folder. It fetches about 21 GB, because the maps, orbits and films come with it. NASA's picture of the day
   gallery is another 12 GB, if you want it. The helper also lets you leave parts out, such as the 4K film, and add
   Tara.
3. Open `Antariksha.exe` in that folder. Closing its window ends the program. Nothing is installed, and an update never
   asks for the place again.

It needs Python 3.10 or newer; the helper tells you if that is missing and where to get it. Windows may warn about an
unknown publisher: choose **More info**, then **Run anyway**.

**macOS and Linux**

Download `restore_data.py` from the same page and run:

```bash
python restore_data.py --without-apod   # the app, about 21 GB
python restore_data.py --with-apod      # the app and the picture gallery, about 33 GB
```

Then start `Launch_Antariksha_Studio.command` (macOS; the first time right-click it and choose Open) or
`./launch_antariksha_studio.sh` (Linux).

**Already have it?** In version 2, choose **File**, then **Check for updates**. In version 3 it is in **Settings**, under
**Updates and help**. Only the changed files are downloaded.

Prefer to fetch the parts by hand? See [DOWNLOAD_V2.md](DOWNLOAD_V2.md).

## Tell me what you think

Found something wrong, or missing a mission? [Open an issue](https://github.com/KSHNKMRJHA/Antariksha/issues). If you
like looking up, a star on this page helps other people find it.

## For developers

This repository holds the code; the data comes with the release. The screen is plain JavaScript with three.js, the
engine is Python, and nothing has to be compiled. Only the Windows window (`helper/studio`) and the download helper are
written in Go; `Launch_Antariksha_Studio.bat` starts the Studio without them, with a console.

- Start options: `--browser` (a normal tab), `--no-window` (server only), `--port 8030`.
- Tara, the smart engine, is `engine/tara*.py` with `data/tara/`. What she remembers and her optional downloads live in `user/tara/`. `tools/tara_train/measure.py` scores her on fixed lists of requests.
- Settings, saved views and snapshots live in `user/` inside the app folder. Copy the folder and everything moves with it.
- Windows with Python 3.14 uses the bundled packages. Other systems install `numpy`, `sgp4` and `spiceypy` once
  into `user/packages/`, which needs the internet that one time. numpy is required; without the other two there are no satellites or moons.
- `MANIFEST.json` lists every file with its SHA-256. How releases are made is in [DOWNLOAD_V2.md](DOWNLOAD_V2.md).

---

## Credits

Created by **Kishan J.** ([KSHNKMRJHA](https://github.com/KSHNKMRJHA)).

Data and imagery come from:

- **NASA / JPL Solar System Dynamics and NAIF** — DE430 planetary ephemeris and planet/moon satellite kernels (SPICE).
- **OpenSpace** (0.22.1) — data-pack layout, textures, models and the Milky Way volume method.
- **ESA/Gaia/DPAC and ESA Hipparcos** — the measured stars (CC BY-NC 3.0 IGO, non-commercial use only).
- **AMNH Hayden Planetarium, Digital Universe** — galaxy and survey catalogs (via OpenSpace).
- **Axel Mellinger** — the Milky Way panorama behind the stars (via OpenSpace).
- **National Astronomical Observatory of Japan (NAOJ)** — Milky Way RGBA volume (via OpenSpace).
- **NASA, JPL, USGS, ESA, STScI, ESO** — planet and moon textures and imagery.
- **CelesTrak** (T.S. Kelso) — satellite element sets.
- **IAU and USGS** — constellation boundaries and the names of places on other worlds.
- **Jonathan McDowell, GCAT** — landing and impact sites (CC BY 4.0).
- **ISRO** — photos of Chandrayaan-3, Mangalyaan and Aditya-L1 (free with credit).
- **ESA/Webb, ESA/Hubble, NASA, CSA, STScI** — twelve pictures for deep zoom (CC BY 4.0).
- **NASA LRO, camera and laser altimeter teams** — landing sites in 3D and the lunar south pole.
- **NOAA SWPC, NASA/JPL CNEOS, NASA SDO, EPIC and GIBS** — live space weather, asteroid flybys and pictures.
- **NASA FIRMS, NOAA GOES, EUMETSAT, SOHO (ESA and NASA)** — fires, lightning, clouds and the Sun's corona, asked live.
- **University of Iowa** (sounds of space, CC BY 4.0), **SatNOGS** (satellite radio, CC BY-SA 4.0), **Capella Space**
  (radar, CC BY 4.0), **Vantor Open Data** (very sharp pictures, CC BY-NC 4.0).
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
  Gaia and Hipparcos stars are for non-commercial use only. Digital Universe catalogs require attribution and are for non-commercial, educational use.
  ESO images are CC BY 4.0. NAOJ volume: credit "NAOJ / OpenSpace". CelesTrak: free use with attribution.

Full notices and licence texts: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) (also in the app under
**Library**, **Sources and data**).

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
