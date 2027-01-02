# Antariksha: the full download, part by part

How the **Antariksha** desktop app is packed since version 2.
The full Studio with all data is about 22 GB, plus an optional 12 GB APOD picture gallery, so it ships as
zip parts on the [releases page](https://github.com/KSHNKMRJHA/Antariksha/releases/latest)
(each part is under GitHub's 2 GiB limit).

## Easiest on Windows: the Antariksha Helper

Download `AntarikshaHelper.exe` from the release page and open it. Choose the folder, the parts you want
(such as the 4K film, the moons of each giant planet or the APOD gallery), and how many files to download at once. It resumes after an interruption, uses zips you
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

Run it again in the same place to repeat the whole download with the newest version. To update without
downloading everything again, use the helper.

## By hand

The big zips are on the [v2.0.0 release](https://github.com/KSHNKMRJHA/Antariksha/releases/tag/v2.0.0). Newer releases
add one small zip with the files that changed since.

| Parts | What |
|---|---|
| `Antariksha-v2.0.0-core-NN.zip` | the Studio: code, engine, SPICE/OpenSpace data, missions, cosmos films (960p and 4K) |
| `Antariksha-v2.0.0-apod-NN.zip` | optional: the NASA APOD gallery (`media/apod`) |
| `Antariksha-<latest>-update-01.zip` | fixes since v2.0.0; unzip it **last** and let it replace files |
| `Antariksha-<version>-SHA256SUMS.txt` | checksums |
| `Antariksha-<version>-parts.json` | part list read by the helper and `restore_data.py` |

Unzip everything into the same folder. To update by hand, unzip only the newest update zip over your Studio.

APOD images are credited to their photographers in `media/apod/index.json`; many are copyrighted by them
and are included for non-commercial, educational use. Not included anywhere: signing keys, personal
settings and browser profiles.

## Maintainers: publishing a fix

A fix never needs the big zips again. Every update zip holds all changes since v2.0.0, so there is no chain.

1. Merge the fix into `main` and run `git fetch`.
2. `python tools/release_update.py v2.0.2 --out D:\release\v2.0.2 --dry-run` lists what will ship; run it again
   without `--dry-run` to write the files. `--window Antariksha.exe` adds the Studio's own window; it and
   `AntarikshaHelper.exe` come from the newest *Antariksha Helper* workflow run on `main`.
3. Create a **draft** release `v2.0.2` and upload everything from that folder, plus `AntarikshaHelper.exe`
   and its signature.
4. Check the draft, then publish it as **Latest**. Installed helpers offer the update the next time they open.

**Signatures.** `python tools/sign.py new-key` makes the key, once, on the maintainer's own PC. From the next release
on, `release_update.py` signs the parts list on that PC, and `python tools/sign.py sign AntarikshaHelper.exe` signs the
helper; upload both `.sig` files too. A Studio that knows the key takes no update without them.

New downloads that people should be able to choose go into `tools/choices.json`; the helper then shows them by itself.

The version number needs no editing: `release_update.py` writes it into the file `VERSION`, and the window title, the
brand, Settings, the About page and the engine all read it from there.

Never delete the v2.0.0 release: newer ones use its zips. A new set of big zips is only worth it when large data
files change; `tools/release_pack.py` builds those (see its header).
