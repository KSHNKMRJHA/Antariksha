# Antariksha v2 — full standalone download

Version 2 is the standalone **Antariksha** desktop Studio.
The full Studio with all data is about 22 GB, plus an optional 12 GB APOD picture gallery, so it ships as
zip parts on the [v2.0.0 release](https://github.com/KSHNKMRJHA/Antariksha/releases/tag/v2.0.0)
(each part is under GitHub's 2 GiB limit).

## Easiest on Windows: the Antariksha Helper

Download `AntarikshaHelper.exe` from the release page and open it. Choose the folder, with or without the
APOD gallery, and how many files to download at once. It resumes after an interruption, uses zips you
already downloaded, and restores missing or deleted files later. Source: [helper/](helper/README.md).

## The restore script (any system)

Needs only Python 3.8+.

```bash
python restore_data.py                    # asks whether to include APOD
python restore_data.py --without-apod     # Studio only
python restore_data.py --with-apod        # Studio + APOD gallery
```

It downloads each part, checks its SHA-256, unpacks it and resumes if interrupted. Then start the Studio with
`Antariksha/Launch_Antariksha_Studio.bat` (Windows), `.command` (macOS) or `launch_antariksha_studio.sh` (Linux).

## By hand

| Parts | What |
|---|---|
| `Antariksha-v2.0.0-core-NN.zip` | the Studio: code, engine, SPICE/OpenSpace data, missions, cosmos films (960p and 4K) |
| `Antariksha-v2.0.0-apod-NN.zip` | optional: the NASA APOD gallery (`media/apod`) |
| `Antariksha-v2.0.0-SHA256SUMS.txt` | checksums |
| `Antariksha-v2.0.0-parts.json` | part list read by `restore_data.py` |

Download the parts you want and unzip them all into the same folder.

APOD images are credited to their photographers in `media/apod/index.json`; many are copyrighted by them
and are included for non-commercial, educational use. Not included anywhere: signing keys, personal
settings and browser profiles.

Maintainers: the parts are built with `tools/release_pack.py` (see its header).
