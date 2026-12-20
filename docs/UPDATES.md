# Updating data (update engine)

`tools\update.py` checks for and pulls new data from upstream into this folder. It downloads to a staging
folder first, verifies the files, keeps the old files as a backup, and can undo any run.

```
python tools\update.py check                 what is new, and how big (about 15 s)
python tools\update.py plan missions         file-by-file list, no downloads
python tools\update.py apply --auto          satellites + APOD (safe to run daily)
python tools\update.py apply missions --yes  preview sources need --yes
python tools\update.py history               past runs
python tools\update.py rollback <run>        undo a run
python tools\update.py clean --keep 3        delete old backups, keep the newest 3 runs
```

| Source | Upstream | Mode | After applying |
|---|---|---|---|
| `satellites` | CelesTrak GP CSV (OpenSpace relay as fallback); 8 feeds | auto; stale after 24 h; one download per feed every 2 h at most | nothing, the engine re-reads changed feeds |
| `apod` | science.nasa.gov; runs `apod_sync.py --new`, `apod_thumbs`, `apod_pack`; images go only into `media\apod\images` | auto | refresh the page (F5) |
| `missions` | OpenSpace sync server, 29 kernel/Horizons sets | preview | restart the Studio |
| `models` | OpenSpace sync server, 19 model sets (files over 96 MB left out) | preview | restart the Studio |

Sources are listed in `tools\update_sources.json`; adapters are in `tools\updaters\`.

**Where things go.** All inside this folder: `user\updates\staging\<run>` (downloads),
`user\updates\backup\<run>` (the files a run replaced; files a rollback takes out go to `_rolled_back`),
`user\updates\history.json`, `state.json`, `logs\`. Nothing is deleted except by `clean`.

**Manifest.** `MANIFEST.json` stays shared with `tools\file_check.py`: an updated file gets fresh `bytes` and
`sha256` (plus `source`, `url`, `updated`), and a top-level `"sources"` block records each source's last
run, fetch times and applied set versions. `missions\MANIFEST.json` and `missions\models\MANIFEST.json`
are kept in step.

**Hard links.** Files are swapped by rename, never written in place, so an update here does not change
the hard-linked copies in `android\studio` or `ios\studio`.

## In the Studio

Command palette → **Check for updates** opens the Updates panel: one row per source with its status,
download size and an **Update** button, **Update all**, recent runs with **Roll back**, and an opt-in
**Keep satellites and APOD updated** switch (stored in `user\updates\settings.json`; the server then runs
`apply --auto` at most once a day while it is open). The panel calls `/api/studio/updates` (localhost
only), which runs `tools\update.py` as a background process, so the CLI and the panel share one lock,
state and history. Pressing Update is the go-ahead, so preview sources apply without `--yes`.
