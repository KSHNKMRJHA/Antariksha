# Antariksha Helper

A small Windows program that downloads, unpacks, checks and repairs Antariksha Studio. Users need
only `AntarikshaHelper.exe`; it has 7-Zip built in and keeps no installer or service behind.

## What it does

- Installs the Studio into the exact folder the user chooses.
- Lets the user leave out large parts (the 4K film, the moons of each giant planet, the ISRO gallery, the Webb and Hubble
  pictures, the Moon's ground) and add extras (the APOD gallery, the Webb and Hubble originals, Tara's models).
- Downloads 1 to 8 files and unpacks 1 to 4 zips at the same time. Both can be changed while it runs.
- Checks every zip against its SHA-256 before unpacking, and every unpacked file before it goes in place.
- Deletes zips after the user confirms, one at a time or all, beside the running downloads.
- Continues after a pause, a lost connection, a restart or a crash.
- Checks a folder that already has files. What is complete stays, and missing or deleted files are
  restored one by one, without downloading their whole zip. Files that differ from the release are
  listed and kept unless the user asks for the release version.
- Uses zips the user already downloaded (program folder, its parent, Downloads) and never deletes those.

## Layout

| Path | What |
|---|---|
| `engine/` | the engine, with no user interface: `release.go` finds a release, `folder.go` inspects the target, `engine.go` schedules, `download.go`, `unpack.go`, `index.go`, `choices.go` and `repair.go` do the work |
| `ui/` | the page shown in the window (the Studio's clear glass, night and daylight). `earth.js` draws the Earth behind it from NASA's Blue Marble and Black Marble, and stops moving on a PC without a graphics card |
| `window.go`, `sys_windows.go` | the WebView2 window, folder dialog, shortcut. Without WebView2 the page opens in the default browser |
| `main.go` | start-up and the command line |
| `assets/` | 7-Zip 26.06 (`7za.exe`, x64) with its licence, and the icon |

The helper's own files inside a program folder are under `user/updates/release/`, next to the
Studio's update engine. `installed.json` there lists the installed parts and files.

## From another program

    AntarikshaHelper.exe --check   --dir D:\Antariksha --apod
    AntarikshaHelper.exe --install --dir D:\Antariksha --apod --downloads 4 --unpacks 2 --zips auto
    AntarikshaHelper.exe --plan    --dir D:\Antariksha --apod

`--check` prints one JSON object and exits with 0 (complete), 1 (something to fetch) or 2 (problem).
`--install` prints one JSON snapshot per line, once a second, and exits with 0 or 2. When a newer
release exists, it downloads only the files that changed.
`--skip film-4k,moons-uranus` leaves parts out, `--skip none` brings everything, and without `--skip` the folder's own
record decides, so an update never brings back what the user left out. `--with originals,tara-ask` adds extras.
`--plan` is the thorough form of `--check` for an installed Studio: it looks at every file and prints
the changes (add, replace, remove, restore) and the bytes to download, without changing anything.
`--install --undo FOLDER` moves replaced files to that folder and lists every change in its
`changes.jsonl`, so the caller can put them back.

The Studio's Updates panel works this way: `tools/updaters/studio_release.py` fetches the newest
`AntarikshaHelper.exe` from the GitHub releases and runs it. Every release must therefore carry the
helper, version 1.1.0 or later.

In `parts.json`, a part may carry `"release": "v2.0.0"` to point at a zip of an older release. A code-only
update then uploads one new zip and lists the unchanged ones.

### Choices

`tools/choices.json` names what can be left out or added. `tools/release_update.py` works out the sizes and writes the list
into `parts.json` as `choices`, so a release can add a choice without a new helper. `engine/choices.json` is the same list
for releases up to v3.2.0, which carry none; it was made with `--choices FILE --base v3.2.0 --coming tara`, and what only the next
Studio brings is marked `early` there. Extra files are pinned by size and SHA-256, come only from the addresses in
`engine/choices.go`, and go only into `user/tara/` or `data/pictures/originals/`. A choice that is switched off is no longer
downloaded or updated; files already on the PC stay. `installed.json` keeps the decision (`skip`, `skipPaths`).

## Build and test

    go test ./engine
    go run github.com/tc-hib/go-winres@v0.3.3 make --arch amd64
    GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w -H windowsgui" -o AntarikshaHelper.exe .

    cd studio && go run github.com/tc-hib/go-winres@v0.3.3 make --arch amd64
    GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w -H windowsgui" -o Antariksha.exe ./studio

`studio/` is the Studio's program, `Antariksha.exe` in the Studio's folder. It starts the engine without a console, shows
the page in an app window of Edge and ends the engine when the window is closed. `--window own` draws the page with
WebView2 in a window of its own instead. That one has only the voices of Windows, not Edge's natural ones, so it is not
the default yet. What the engine says goes to `user/studio.log`.

`.github/workflows/helper.yml` does the same on Windows. `rsrc_windows_amd64.syso` holds the icon,
version and manifest; rebuild it after a change in `winres/`.
