# APOD gallery

The gallery shows 30 years of NASA's Astronomy Picture of the Day inside the Studio, from 1995 to the latest day synced. Pictures are tied to the objects in the encyclopedia. Open it with the **Gallery** top pill, the **G** key or the palette (search "APOD").

## Where the files live

| Path | What it is |
|---|---|
| `D:\Wallpaper\apod` | the master archive. The Studio never writes here |
| `media/apod/images/` | **hard links** to every file in the archive (same volume, no extra space). Never edit these in place: an edit changes the original too |
| `media/apod/thumbs/<name>.jpg` | 480 px thumbnails (about 310 MB) |
| `media/apod/index.json` | days, files, roles, objects, `byObject`, `objectNames` (about 3.3 MB) |
| `media/apod/text/YYYY.json` | explanations, one file per year, loaded only when needed |
| `web/ui/gallery.js`, `web/ui/gallery.css` | the gallery UI |
| `tools/_apod/` | sync state (`files.csv`, logs), backups, test screenshots |

## Adding new days

Run these in order from `Antariksha-Studio`. Every step only adds, and every step can be re-run safely.

1. `python tools/apod_sync.py`: downloads new days, hi-res only, into `D:\Wallpaper\apod`. It never overwrites or deletes.
2. `python tools/apod_link.py`: hard-links the new files into `media/apod/images/`.
3. `python tools/apod_thumbs.py`: makes thumbnails for the new files (`--size 480 --quality 78`).
4. `python tools/apod_pack.py`: rebuilds `index.json` and `text/`.
5. Optional: `python tools/apod_inventory.py` refreshes `tools/_apod/files.csv`.

After step 4, a **reload** (F5) of the Studio is enough. The server does not need a restart.

## The index

- `days[]`: `{date, title, credit, media_type, page, files:[{name, w, h, bytes, role, thumb?}], objects:[cardId]}`
  - `role` is `main` or `variant`.
  - Files with no thumbnail carry `thumb:false`.
- `unsorted[]`: files that could not be tied to a day (79).
- `byObject{cardId: [date…]}` and `objectNames{cardId: name}`.

### How pictures are tied to objects

`apod_pack.py` matches aliases from `cards.json`, the voiceover scripts and an extra alias list:

- The longest name wins: "Orion Nebula" beats "Orion".
- Weak names (Sun, Moon, Earth…) count only in titles.
- Constellations count in an explanation only when written as "constellation X" or "X constellation".
- Planets and moons need two mentions when they appear only in the explanation.

## How the gallery connects to the rest of the Studio

| From | To | How |
|---|---|---|
| Anywhere | gallery | `window.dispatchEvent(new CustomEvent("antariksha:gallery", {detail:{cardId}\|{date}\|{today:true}\|{shuffle:true}}))` |
| Object card (inspector) | gallery | "APOD photos (n)" button, added on `antariksha:select` |
| Voiceover card | gallery | "APOD photos (n)" chip |
| Media hub | gallery | Gallery tab (on this day); "On screen" shows a still on the media screen |
| Gallery object chip | the object | closes the gallery; switches to solar mode first for planets and moons; then calls `window.__antariksha.selectCard(id)` |
| Read aloud | voiceover | `window.__antarikshaVoice.speak({title, text})` |

The gallery's API is `window.__antarikshaGallery`: `open`, `close`, `toggle`, `ready`, `countFor`, `onThisDay`, `isOpen`, `index`.

## Server and portable build

- `studio_server.py`:
  - serves `.gif`;
  - the accept backlog is 128, because a grid of thumbnails opens many connections at once and the Windows default of 5 refused some.
- `MEDIA_LIST_LIMIT` does not apply: the gallery reads `index.json` and never lists `media/apod`.
- `claude/tools/make_portable.py` ships the gallery: `media/apod` and the three `apod_*.py` tools.
  - It takes them from `claude/` when they are there, otherwise from this portable Studio.
  - Building this Studio itself copies nothing ("media/apod: already in the build").
  - For another `--out` it is 25,697 files, 12.1 GB:
    - 11.8 GB of images;
    - 324 MB of thumbnails;
    - the index and the text files.
  - Files are copied by default, so the build gets real bytes.
  - `--link-media` hard-links new `media/` files instead, when `--out` is on the same drive. If it can't, it copies.
  - The manifest SHA-256 of `media/apod` adds about 30 s to 1 min at 400 MB/s.

## Limits

- `.tif`, `.wmv` and `.mpg` files are listed but cannot be shown by the browser.
- Some credits are blank in the source data. The gallery then shows "NASA / public domain unless noted on the APOD page".
- About 96 explanations are empty or very short in the source data.
