# Folder layout (2026-12-20)

Three standalone folders under `D:\Project\solar_map\claude`. None of them reads from another, so any
one can be copied, moved or deleted on its own.

| Folder | What it is | Runs with |
|---|---|---|
| `Antariksha\` | the desktop Studio: server, engine, web UI, data, missions, media (cosmos films, APOD gallery), tools (update engine, APOD, voiceover, file check, `render4k`), docs, your prefs, and `legacy\mobile-v1.2` | `Launch_Antariksha_Studio.bat` |
| `android\` | the Android app: Capacitor project, `native\` (Gradle), `tools\`, `www\`, `core\`, `keystore\` (Play upload key, keep private), and `studio\`, its own copy of the Studio sources and data | `npm run apk` |
| `ios\` | the iOS app: its own Capacitor project, `native\` (Xcode), `build_ios.sh`, `ci\`, `core\`, and its own `studio\` | `build_ios.sh` on a Mac |

## Own files, shared bytes

Code, settings, docs and small files are real copies in each folder. Big binary files (kernels, the Milky
Way volume, APOD images over 4 MB, films, 3D models) are NTFS hard links: each folder has a complete
file of its own name, and deleting one folder leaves the other copies whole. The bytes are stored once,
so this saves about 40 GB. If you edit a big binary file in place, the change shows in every folder that
links it; tools that replace a file (write new, then rename) keep the folders separate.

Copying a folder to another drive turns its hard links into ordinary files, which is fine.

## Paths

- android and ios: `tools\paths.mjs`, `build_www.py`, `bake_data.py`, `push_pack.ps1` and the tests use
  `<folder>\studio` (`ANTARIKSHA_STUDIO` overrides it).
- android signs with `keystore\antariksha-keystore.properties`. Its `storeFile` is relative to that file
  (`ANTARIKSHA_KEYSTORE_PROPS` overrides it).
- ios: Xcode bundles `ios\core` (`../../core` from `native/App`), and `capacitor.config.json` uses `native`.
- Antariksha: `tools\apod_sync.py` uses `D:\Wallpaper\apod` while it exists, then `media\apod\images`
  (`APOD_ARCHIVE` overrides it). `tools\render4k\render.mjs` writes to `media\cosmos\video`.

To bring Studio changes into a mobile app, copy the changed files from `Antariksha\` into
`android\studio\` (or `ios\studio\`), then run `npm run www`.

## Still outside on purpose (build tools, not program files)

`D:\AndroidCache` (JDK 21, Gradle cache, emulators), Node.js, Google Chrome (render4k), Android Studio's
SDK, and a Mac with Xcode for iOS.

Backup of the code, settings and docs from before the split: `D:\Project\solar_map\backup\2026-12-20`.
