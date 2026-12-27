"""File check engine: confirm every file Antariksha Studio uses is present, intact and inside this folder.

Scope: the desktop Studio only, i.e. the program folder this file sits in (claude/Antariksha).
The Android and iOS apps (claude/android, claude/ios) are separate projects and are never scanned;
inside this folder, legacy/ (the old v1.2 mobile sources) and any android/, ios/ or mobile/ folder are
skipped too, because the Studio does not run from them.

Read-only. It never moves, writes or deletes a program file; the only thing it can write is the
report you ask for with --json.

Checks
  roots      where data/, vendor/, media/, missions/ and user/ resolve (env overrides included),
             and whether each one is inside the Studio folder
  engine     every file the Python engine names: SPICE and moon kernels, star/DSO catalogues,
             satellite feeds, encyclopedia cards, mission kernel sets
  web        every file the page references (index.html, JS imports and string paths, CSS url(),
             import map), resolved the way studio_server.py serves them, plus whether the server's
             static allowlist will actually serve it; card images referenced from cards.json
  external   absolute paths in code and launchers, links/junctions that leave the folder,
             hard-linked files that share bytes with a copy elsewhere
  manifest   MANIFEST.json and missions/MANIFEST.json: missing files, wrong size, wrong SHA-256
             (quick mode hashes files up to 4 MB, --deep hashes all of them), files not listed
  integrity  zero-byte files, files whose header does not match their extension (PNG, JPEG, GLB,
             MP4, WebM, MP3, OGG, WAV, FLAC, SPICE DAF and text kernels ...), JSON that does not parse

Usage
  python tools/file_check.py              quick check (1 to 10 minutes, depending on folder size and disk load)
  python tools/file_check.py --deep       hash every manifest file (several minutes)
  python tools/file_check.py --json out.json
Exit code: 0 clean, 1 warnings only, 2 errors.

The Studio runs the same engine from the command palette ("File check") via /api/studio/filecheck.
"""
from __future__ import annotations

import argparse
import ast
import hashlib
import json
import os
import re
import stat
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path
from typing import Callable

STUDIO = Path(__file__).resolve().parents[1]
WORKSPACE = STUDIO.parent
QUICK_HASH_LIMIT = 4 * 1024 * 1024
MAX_PER_CHECK = 300          # findings kept per check; the rest are counted
JSON_PARSE_LIMIT = 40 * 1024 * 1024

SKIP_DIRS = {"__pycache__", ".git", "node_modules", ".gradle", "intermediates"}
# Top-level folders that are not part of the desktop Studio program (mobile apps, archived sources).
NOT_STUDIO_TOP = {"legacy", "android", "ios", "mobile"}
CODE_PREFIXES = ("web/", "engine/", "tools/", "docs/")
CODE_FILES = {"studio_server.py", "README.md", "LICENSE", "THIRD_PARTY_NOTICES.md", "requirements.txt", "VERSION",
              "Launch_Antariksha_Studio.bat", "Launch_Antariksha_Studio.command", "launch_antariksha_studio.sh"}
TEXT_SCAN_EXT = {".py", ".js", ".mjs", ".html", ".css", ".bat", ".cmd", ".sh", ".command", ".ps1", ".webmanifest"}
# Big data trees: scanned for integrity, never for text references.
NO_TEXT_SCAN = ("data/", "missions/", "media/", "vendor/", "user/")
SYSTEM_PATH_HINTS = ("program files", "programfiles", "c:/program", "c:\\program", "localappdata", "appdata", "\\windows\\", "/applications/",
                     "/usr/", "/opt/", "/bin/", "/system/", "/library/", "%")

WEB_REF_EXT = ("js", "mjs", "css", "json", "svg", "png", "jpg", "jpeg", "webp", "gif", "glb", "gltf", "fbx", "obj",
               "mtl", "ktx2", "wasm", "woff", "woff2", "ttf", "otf", "vtt", "srt", "mp3", "mp4", "webm", "ogg",
               "wav", "m4a", "html", "webmanifest", "ico", "speck", "label", "csv", "txt")
RE_JS_STR = re.compile(r"""(["'`])((?:\.{1,2}/|/)?[A-Za-z0-9_\-][A-Za-z0-9_\-./]*\.(?:%s))\1""" % "|".join(WEB_REF_EXT))
RE_HTML_ATTR = re.compile(r"""\b(?:src|href)\s*=\s*["']([^"'#?]+)""", re.IGNORECASE)
RE_CSS_URL = re.compile(r"""url\(\s*["']?([^"')#?]+)""", re.IGNORECASE)
RE_IMPORTMAP = re.compile(r"""<script\s+type=["']importmap["']\s*>(.*?)</script>""", re.IGNORECASE | re.DOTALL)
RE_WIN_ABS = re.compile(r"""(?<![A-Za-z0-9_])([A-Z]:(?:\\\\|\\|/)[A-Za-z0-9_$%][^\s"'`<>|*?\r\n]*)""")
RE_POSIX_ABS = re.compile(r"""(?<![\w.:/])(/(?:Users|home|mnt|Volumes)/[^\s"'`<>]*)""")
# Kernels tools/make_portable.py deliberately leaves out (natural-body copies the engine never loads).
UNSHIPPED_MISSION_KERNEL = re.compile(r"^(de4\d\d.*|NavPE_.*|NavSE_.*|mar085s|jup3\d\d.*|earthstns_.*|estrack_.*|msgr_de405_de423s|ssd_jpl_nasa_gov_plu043)\.bsp$", re.IGNORECASE)
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp"}
EMPTY_BY_DESIGN = {"__init__.py", "Three.Legacy.js", "cordova.js", "cordova_plugins.js", "py.typed", "REQUESTED", ".gitkeep"}


def _magic_ok(ext: str, head: bytes) -> bool | None:
    """True/False when the header proves or disproves the type, None when this type is not checked."""
    e = ext.lower()
    if e == ".png":
        return head.startswith(b"\x89PNG\r\n\x1a\n")
    if e in (".jpg", ".jpeg"):
        return head.startswith(b"\xff\xd8\xff")
    if e == ".gif":
        return head.startswith((b"GIF87a", b"GIF89a"))
    if e == ".webp":
        return head[:4] == b"RIFF" and head[8:12] == b"WEBP"
    if e == ".glb":
        return head.startswith(b"glTF")
    if e in (".mp4", ".m4v", ".m4a", ".mov", ".3gp"):
        return head[4:8] in (b"ftyp", b"moov", b"mdat", b"wide", b"free", b"skip")
    if e in (".webm", ".mkv", ".weba"):
        return head.startswith(b"\x1a\x45\xdf\xa3")
    if e in (".ogg", ".opus", ".oga"):
        return head.startswith(b"OggS")
    if e == ".wav":
        return head[:4] == b"RIFF" and head[8:12] == b"WAVE"
    if e == ".flac":
        return head.startswith(b"fLaC")
    if e == ".mp3":
        return head.startswith(b"ID3") or (len(head) > 1 and head[0] == 0xFF and (head[1] & 0xE0) == 0xE0)
    if e in (".bsp", ".bpc", ".bc", ".bds", ".bdb", ".bes"):
        return head.startswith((b"DAF/", b"NAIF/DAF"))
    if e in (".tls", ".tpc", ".tf", ".ti", ".tsc", ".tm"):
        # Text kernels: any plain text (many start with a comment, not KPL/), or a binary DAF PCK.
        return b"\x00" not in head or head.startswith((b"DAF/", b"NAIF/DAF"))
    if e == ".ktx2":
        return head.startswith(b"\xabKTX 20\xbb")
    if e == ".woff2":
        return head.startswith(b"wOF2")
    if e == ".woff":
        return head.startswith(b"wOFF")
    if e == ".svg":
        return b"<svg" in head.lower() or head.lstrip(b"\xef\xbb\xbf \t\r\n").startswith((b"<?xml", b"<!--", b"<!doctype"))
    if e == ".vtt":
        return head.lstrip(b"\xef\xbb\xbf").startswith(b"WEBVTT")
    return None


# Extensions where an empty file is certainly broken (data, media, kernels, code the app loads).
MUST_HAVE_BYTES = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".glb", ".gltf", ".fbx", ".obj", ".mp4", ".m4v",
                   ".m4a", ".mov", ".webm", ".mkv", ".ogg", ".opus", ".wav", ".flac", ".mp3", ".bsp", ".bpc", ".bc",
                   ".tls", ".tpc", ".tf", ".ti", ".tsc", ".json", ".speck", ".label", ".off", ".js", ".css", ".html",
                   ".py", ".vtt", ".srt", ".txt", ".csv", ".ktx2", ".woff2", ".raw", ".dat", ".bin"}


def _left_out() -> tuple[str, ...]:
    """Folders that the user chose not to install (tools/choices.json), as the helper recorded them."""
    try:
        record = json.loads((STUDIO / "user/updates/release/installed.json").read_text("utf-8"))
        return tuple(record.get("skipPaths") or ())
    except (OSError, ValueError, AttributeError):
        return ()


class Report:
    def __init__(self, deep: bool):
        self.started = time.time()
        self.deep = deep
        self.findings: list[dict] = []
        self.overflow: Counter = Counter()
        self.kept: Counter = Counter()
        self.levels: Counter = Counter()
        self.checks: dict[str, dict] = {}
        self.roots: list[dict] = []
        self.stats: dict = {}
        self.left_out = _left_out()

    def add(self, level: str, check: str, path: str, detail: str) -> None:
        if ("missing" in detail or "no file at" in detail) and self.left_out and path.lstrip("/").startswith(self.left_out):
            return      # the user left this part out in the helper
        self.levels[level] += 1
        self.checks.setdefault(check, {"error": 0, "warn": 0, "info": 0})[level] += 1
        if self.kept[check] >= MAX_PER_CHECK:
            self.overflow[check] += 1
            return
        self.kept[check] += 1
        self.findings.append({"level": level, "check": check, "path": path, "detail": detail})

    def touch(self, check: str) -> None:
        self.checks.setdefault(check, {"error": 0, "warn": 0, "info": 0})

    def to_dict(self) -> dict:
        order = {"error": 0, "warn": 1, "info": 2}
        status = "error" if self.levels["error"] else "warn" if self.levels["warn"] else "ok"
        return {
            "tool": "file_check", "version": 1, "root": str(STUDIO), "mode": "deep" if self.deep else "quick",
            "started": time.strftime("%Y-%m-%dT%H:%M:%S%z", time.localtime(self.started)),
            "seconds": round(time.time() - self.started, 1), "status": status,
            "summary": {"errors": self.levels["error"], "warnings": self.levels["warn"], "info": self.levels["info"], **self.stats},
            "roots": self.roots,
            "checks": {k: {**v, "status": "error" if v["error"] else "warn" if v["warn"] else "ok", "notShown": self.overflow[k]}
                       for k, v in self.checks.items()},
            "findings": sorted(self.findings, key=lambda f: (order[f["level"]], f["check"], f["path"])),
        }


def rel(p: Path) -> str:
    try:
        return p.resolve().relative_to(STUDIO).as_posix()
    except ValueError:
        return str(p)


def inside(p: Path) -> bool:
    try:
        p.resolve().relative_to(STUDIO)
        return True
    except ValueError:
        return False


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# ── roots ─────────────────────────────────────────────────────────────────
def resolve_roots(r: Report) -> dict[str, Path]:
    def shared(env: str, folder: str, marker: str) -> tuple[Path, str]:
        if os.getenv(env):
            return Path(os.environ[env]).resolve(), f"env {env}"
        for cand in (STUDIO / folder, WORKSPACE / folder):
            if (cand / marker).exists():
                return cand.resolve(), "default" if cand.parent == STUDIO else "fallback to parent folder"
        return (WORKSPACE / folder).resolve(), "not found"

    def plain(env: str | None, folder: str) -> tuple[Path, str]:
        if env and os.getenv(env):
            return Path(os.environ[env]).resolve(), f"env {env}"
        return (STUDIO / folder).resolve(), "default"

    spec = {
        "data": (shared("ANTARIKSHA_DATA", "data", "orbital_elements.json"), True),
        "vendor": (shared("ANTARIKSHA_VENDOR", "vendor", "three"), True),
        "media": (plain("ANTARIKSHA_MEDIA_DIR", "media"), False),
        "missions": (plain(None, "missions"), False),
        "user": (plain("ANTARIKSHA_USER_DIR", "user"), False),
    }
    roots = {}
    r.touch("roots")
    for name, ((path, source), required) in spec.items():
        ok_inside, exists = inside(path), path.is_dir()
        roots[name] = path
        r.roots.append({"name": name, "path": str(path), "source": source, "exists": exists, "inside": ok_inside})
        if not exists:
            r.add("error" if required else "warn", "roots", name + "/", f"folder not found at {path}")
        elif not ok_inside:
            lvl = "warn" if name == "user" else "error"
            r.add(lvl, "roots", name + "/", f"resolves OUTSIDE the Studio folder: {path} ({source})")
    return roots


# ── engine references ────────────────────────────────────────────────────
def check_engine(r: Report, roots: dict[str, Path]) -> None:
    r.touch("engine")
    engine_dir = str(STUDIO / "engine")
    if engine_dir not in sys.path:
        sys.path.insert(0, engine_dir)
    try:
        import atlas_core as core  # noqa: E402  (read-only import; loads orbital_elements.json)
        import moons
        import missions
    except Exception as exc:  # a missing data file makes the engine itself fail to import
        r.add("error", "engine", "engine/atlas_core.py", f"engine failed to import: {type(exc).__name__}: {exc}")
        return

    def need(path: Path, level: str, what: str) -> None:
        p = Path(path)
        if not p.exists():
            r.add(level, "engine", rel(p), f"missing: {what}")
        elif not inside(p):
            r.add("error", "engine", str(p), f"used from outside the Studio folder: {what}")

    need(core.DATA_ROOT / "orbital_elements.json", "error", "orbital elements (engine cannot start without it)")
    for k in core.SPICE_KERNELS:
        need(k, "error", "core SPICE kernel (planet positions)")
    for name, p in core.POINT_CATALOGS.items():
        need(p, "error", f"point catalogue '{name}'")
    for name, p in core.CATALOG_LABEL_PATHS.items():
        need(p, "warn", f"catalogue labels '{name}'")
    for feed, (label, relp) in core.SATELLITE_FEEDS.items():
        need(core.OPENSPACE_URL / relp, "warn", f"satellite feed '{label}'")
    need(core.V2_CARDS_DIR / "cards.json", "error", "encyclopedia cards")
    need(core.V2_CARDS_DIR / "sky_catalog.json", "error", "J2000 sky catalogue")
    for sysname, spec in moons.MOON_SYSTEMS.items():
        for k in spec.get("kernels", []):
            need(moons._kernel(k), "error", f"{sysname} moon kernel")
    for mid, spec in missions.MISSIONS.items():
        for s in spec.get("sets", []):
            d = missions.MISSIONS_ROOT / s
            if not d.is_dir():
                r.add("warn", "engine", rel(d) + "/", f"mission kernel set missing for {spec.get('name', mid)}")
    r.stats["engineRefs"] = (len(core.SPICE_KERNELS) + len(core.POINT_CATALOGS) + len(core.CATALOG_LABEL_PATHS)
                             + len(core.SATELLITE_FEEDS) + 3 + sum(len(s.get("kernels", [])) for s in moons.MOON_SYSTEMS.values()))


# ── web references ───────────────────────────────────────────────────────
def _literal(tree: ast.Module, name: str):
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == name for t in node.targets):
            try:
                return ast.literal_eval(node.value)
            except ValueError:
                return None
    return None


def server_allowlist() -> tuple[set, tuple]:
    files, prefixes = set(), ()
    for src in (STUDIO / "engine" / "atlas_core.py", STUDIO / "studio_server.py"):
        try:
            tree = ast.parse(src.read_text(encoding="utf-8"))
        except (OSError, SyntaxError):
            continue
        for n in ("ALLOWED_STATIC_FILES", "STUDIO_STATIC_FILES"):
            files |= set(_literal(tree, n) or ())
        for n in ("ALLOWED_STATIC_PREFIXES", "STUDIO_STATIC_PREFIXES"):
            prefixes += tuple(_literal(tree, n) or ())
    return files, prefixes


def url_to_file(url: str, roots: dict[str, Path]) -> Path:
    parts = [p for p in url.split("/") if p and p not in (".", "..")]
    if len(parts) > 1 and parts[0] == "missions" and parts[1] == "models":
        return roots["missions"].joinpath(*parts[1:])
    head = parts[0] if parts else ""
    if head == "data":
        return roots["data"].joinpath(*parts[1:])
    if head == "vendor":
        return roots["vendor"].joinpath(*parts[1:])
    if head == "media":
        return roots["media"].joinpath(*parts[1:])
    return (STUDIO / "web").joinpath(*parts)


def check_web(r: Report, roots: dict[str, Path]) -> None:
    r.touch("web")
    web = STUDIO / "web"
    if not (web / "index.html").is_file():
        r.add("error", "web", "web/index.html", "missing: the page itself")
        return
    allowed_files, allowed_prefixes = server_allowlist()
    importmap: dict[str, str] = {}
    m = RE_IMPORTMAP.search((web / "index.html").read_text(encoding="utf-8", errors="replace"))
    if m:
        try:
            importmap = json.loads(m.group(1)).get("imports", {})
        except json.JSONDecodeError:
            r.add("error", "web", "web/index.html", "import map is not valid JSON")

    refs: dict[str, set[str]] = defaultdict(set)   # url -> referencing files

    def add_ref(raw: str, src: Path) -> None:
        raw = raw.strip()
        if not raw or "${" in raw or raw.startswith(("http:", "https:", "data:", "blob:", "mailto:", "//", "#", "javascript:")):
            return
        for key, target in importmap.items():
            if raw == key or (key.endswith("/") and raw.startswith(key)):
                raw = target + raw[len(key):]
                break
        if raw.startswith("/"):
            url = raw
        elif raw.startswith(("./", "../")) or src.suffix in (".html", ".css"):
            base = "/" + src.parent.relative_to(web).as_posix() if src.parent != web else ""
            url = os.path.normpath(base + "/" + raw).replace("\\", "/")
            if not url.startswith("/"):
                url = "/" + url
        else:
            return  # bare names ("earth.jpg") are joined to a base path at run time
        refs[url].add(src.relative_to(STUDIO).as_posix())

    sources = [web / "index.html"]
    for p in web.rglob("*"):
        if p.is_file() and p.suffix in (".js", ".mjs", ".css", ".html") and "vendor" not in p.relative_to(web).parts:
            sources.append(p)
    for src in dict.fromkeys(sources):
        text = src.read_text(encoding="utf-8", errors="replace")
        if src.suffix == ".html":
            for v in RE_HTML_ATTR.findall(text):
                add_ref(v, src)
        if src.suffix == ".css":
            for v in RE_CSS_URL.findall(text):
                add_ref(v, src)
        if src.suffix in (".js", ".mjs", ".html"):
            for _, v in RE_JS_STR.findall(text):
                add_ref(v, src)

    for url, srcs in sorted(refs.items()):
        f = url_to_file(url, roots)
        who = ", ".join(sorted(srcs)[:3]) + (" …" if len(srcs) > 3 else "")
        if not f.is_file():
            r.add("error", "web", url, f"referenced by {who} but no file at {rel(f)}")
            continue
        if not inside(f):
            r.add("error", "web", url, f"served from outside the Studio folder: {f}")
        if not url.startswith("/media/") and url not in allowed_files and not url.startswith(tuple(allowed_prefixes)):
            r.add("error", "web", url, f"file exists but the server's static allowlist refuses it (404); referenced by {who}")
    r.stats["webRefs"] = len(refs)

    # Encyclopedia card images: "media/..." relative to data/v2_cards.
    cards = roots["data"] / "v2_cards" / "cards.json"
    if cards.is_file():
        text = cards.read_text(encoding="utf-8", errors="replace")
        imgs = set(re.findall(r'"(media/[^"]+\.(?:svg|png|jpe?g|webp|gif))"', text))
        for img in sorted(imgs):
            if not (cards.parent / img).is_file():
                r.add("warn", "web", "data/v2_cards/" + img, "card image named in cards.json is missing")
        r.stats["cardImages"] = len(imgs)


# ── external references and links ────────────────────────────────────────
def check_external_text(r: Report) -> None:
    r.touch("external")
    me = Path(__file__).resolve()
    for p in iter_files(STUDIO):
        relp = p.relative_to(STUDIO).as_posix()
        if relp.startswith(NO_TEXT_SCAN) and not relp.startswith("web/"):
            continue
        if p.suffix.lower() not in TEXT_SCAN_EXT or p.resolve() == me or "/vendor/" in "/" + relp or "/backup" in relp:
            continue
        try:
            lines = p.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            continue
        for i, line in enumerate(lines, 1):
            if len(line) > 2000:
                continue
            for hit in RE_WIN_ABS.findall(line) + RE_POSIX_ABS.findall(line):
                low = hit.lower()
                if low.startswith(("c:/windows", "c:\\windows")) or any(h in low for h in SYSTEM_PATH_HINTS):
                    continue
                if re.match(r"^[a-z]:[\\/]*$", low):
                    continue
                r.add("warn", "external", f"{relp}:{i}", f"absolute path in code: {hit[:160]}")
        if p.suffix == ".py" and relp.startswith("engine/"):
            for i, line in enumerate(lines, 1):
                if "WORKSPACE_ROOT" in line and "=" in line and "def " not in line and not line.lstrip().startswith("#"):
                    if "for candidate" in line:
                        r.add("info", "external", f"{relp}:{i}", "engine falls back to the parent folder when data/ or vendor/ is missing here")


def iter_files(base: Path, links: list | None = None):
    """Walk without following links; record links (symlinks and junctions) in ``links``."""
    stack = [base]
    skip_top = NOT_STUDIO_TOP if base == STUDIO else set()
    while stack:
        d = stack.pop()
        try:
            it = os.scandir(d)
        except OSError:
            continue
        with it:
            for e in it:
                if e.name in SKIP_DIRS or (d == base and e.name.lower() in skip_top):
                    continue
                try:
                    is_link = e.is_symlink() or (hasattr(os.path, "isjunction") and os.path.isjunction(e.path))
                except OSError:
                    is_link = False
                if is_link:
                    if links is not None:
                        links.append(Path(e.path))
                    continue
                if e.is_dir(follow_symlinks=False):
                    stack.append(Path(e.path))
                elif e.is_file(follow_symlinks=False):
                    yield Path(e.path)


# ── manifest + integrity (one walk) ──────────────────────────────────────
def load_manifests(r: Report) -> tuple[dict[str, dict], float | None]:
    entries: dict[str, dict] = {}
    built = None
    main = STUDIO / "MANIFEST.json"
    r.touch("manifest")
    if main.is_file():
        try:
            data = json.loads(main.read_text(encoding="utf-8"))
            for k, v in data.get("files", {}).items():
                entries[k] = v
            try:
                built = time.mktime(time.strptime(data.get("built", "")[:19], "%Y-%m-%dT%H:%M:%S"))
            except ValueError:
                pass
            r.stats["manifestBuilt"] = data.get("built")
        except (OSError, json.JSONDecodeError) as exc:
            r.add("error", "manifest", "MANIFEST.json", f"cannot read: {exc}")
    else:
        r.add("warn", "manifest", "MANIFEST.json", "no manifest: sizes and hashes cannot be checked (tools/make_portable.py writes it)")
    mm = STUDIO / "missions" / "MANIFEST.json"
    if mm.is_file():
        try:
            for k, v in json.loads(mm.read_text(encoding="utf-8")).items():
                if isinstance(v, dict) and "sha256" in v:
                    entries.setdefault("missions/" + k, v)
        except (OSError, json.JSONDecodeError) as exc:
            r.add("error", "manifest", "missions/MANIFEST.json", f"cannot read: {exc}")
    return entries, built


def is_code(relp: str) -> bool:
    return relp in CODE_FILES or relp.startswith(CODE_PREFIXES)


def check_files(r: Report, progress: Callable[[str, float], None] | None) -> None:
    r.touch("integrity")
    entries, built = load_manifests(r)
    links: list[Path] = []
    seen: set[str] = set()
    unlisted: Counter = Counter()
    unlisted_examples: dict[str, list[str]] = defaultdict(list)
    hardlinked: Counter = Counter()
    total_files = total_bytes = hashed = 0
    files = list(iter_files(STUDIO, links))
    n = len(files) or 1
    for idx, p in enumerate(files):
        relp = p.relative_to(STUDIO).as_posix()
        if progress and idx % 250 == 0:
            progress(f"Checking {relp}", idx / n)
        top = relp.split("/", 1)[0]
        if top == "user":
            continue
        try:
            st = p.stat()
        except OSError as exc:
            r.add("error", "integrity", relp, f"cannot stat: {exc}")
            continue
        total_files += 1
        total_bytes += st.st_size
        if st.st_nlink > 1:
            hardlinked[top] += 1
        ext = p.suffix.lower()
        if st.st_size == 0:
            listed_empty = (entries.get(relp) or {}).get("bytes") == 0
            if ext in MUST_HAVE_BYTES and p.name not in EMPTY_BY_DESIGN and not listed_empty:
                r.add("error", "integrity", relp, "zero-byte file")
            else:
                r.add("info", "integrity", relp, "empty file")
        else:
            try:
                with p.open("rb") as f:
                    head = f.read(64)
            except OSError as exc:
                r.add("error", "integrity", relp, f"cannot read: {exc}")
                continue
            ok = _magic_ok(ext, head)
            if ok is False and ext in IMAGE_EXT and any(_magic_ok(x, head) for x in IMAGE_EXT - {ext}):
                r.add("warn", "integrity", relp, f"mislabelled image: the bytes are a different image type than {ext} "
                      "(browsers still show it)")
            elif ok is False:
                r.add("error", "integrity", relp, f"header does not match {ext} (corrupt or mislabelled): {head[:12]!r}")
            if ext == ".json" and st.st_size <= JSON_PARSE_LIMIT and relp != "MANIFEST.json":
                try:
                    json.loads(p.read_text(encoding="utf-8-sig"))
                except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                    r.add("error", "integrity", relp, f"JSON does not parse: {str(exc)[:120]}")

        meta = entries.get(relp)
        if relp in ("MANIFEST.json", "missions/MANIFEST.json"):
            continue
        if meta is None:
            if entries:
                unlisted[top] += 1
                if len(unlisted_examples[top]) < 5:
                    unlisted_examples[top].append(relp)
            continue
        seen.add(relp)
        code = is_code(relp)
        edited = built is not None and st.st_mtime > built + 60
        if meta.get("bytes") is not None and meta["bytes"] != st.st_size:
            if code or edited:
                r.add("warn", "manifest", relp, f"changed since the manifest was built ({meta['bytes']} → {st.st_size} bytes)")
            else:
                r.add("error", "manifest", relp, f"size {st.st_size} bytes, manifest says {meta['bytes']} (truncated or replaced)")
            continue
        if meta.get("sha256") and (r.deep or st.st_size <= QUICK_HASH_LIMIT):
            hashed += 1
            try:
                digest = sha256(p)
            except OSError as exc:
                r.add("error", "manifest", relp, f"cannot hash: {exc}")
                continue
            if digest != meta["sha256"]:
                if code or edited:
                    r.add("warn", "manifest", relp, "content changed since the manifest was built (same size)")
                else:
                    r.add("error", "manifest", relp, "SHA-256 does not match the manifest (corrupt)")

    for relp in sorted(set(entries) - seen):
        if relp.split("/", 1)[0].lower() in NOT_STUDIO_TOP:
            continue
        if not (STUDIO / relp).is_file() and relp.split("/", 1)[0] != "user":
            if relp.startswith("missions/") and UNSHIPPED_MISSION_KERNEL.match(relp.rsplit("/", 1)[-1]):
                r.add("info", "manifest", relp, "not shipped on purpose (natural-body kernel the engine never loads)")
                continue
            r.add("error", "manifest", relp, "listed in the manifest but missing on disk")
    for top, count in sorted(unlisted.items()):
        r.add("info", "manifest", top + "/", f"{count} file(s) not in the manifest (added after the build), e.g. "
              + ", ".join(unlisted_examples[top][:3]))

    r.touch("external")
    for link in links:
        try:
            target = Path(os.path.realpath(link))
        except OSError:
            target = None
        relp = link.relative_to(STUDIO).as_posix()
        if target is None or not target.exists():
            r.add("error", "external", relp, "link/junction points to nothing")
        elif not inside(target):
            r.add("error", "external", relp, f"link/junction leads OUTSIDE the Studio folder → {target}")
        else:
            r.add("info", "external", relp, f"link/junction inside the folder → {rel(target)}")
    for top, count in sorted(hardlinked.items()):
        r.add("info", "external", top + "/", f"{count} hard-linked file(s): bytes are inside this folder but shared with "
              "a copy elsewhere, so editing either changes both")
    r.stats.update({"filesScanned": total_files, "bytesScanned": total_bytes, "hashed": hashed,
                    "manifestEntries": len(entries)})


# ── entry points ─────────────────────────────────────────────────────────
def run(deep: bool = False, progress: Callable[[str, float], None] | None = None) -> dict:
    r = Report(deep)
    steps = [("Resolving folders", None), ("Engine references", check_engine), ("Web references", check_web),
             ("External paths", None), ("Files, sizes and hashes", None)]
    roots = resolve_roots(r)
    for label, fn in steps[1:3]:
        if progress:
            progress(label, 0.0)
        fn(r, roots)
    if progress:
        progress("External paths", 0.0)
    check_external_text(r)
    check_files(r, progress)
    if progress:
        progress("Done", 1.0)
    return r.to_dict()


def print_report(rep: dict, verbose: bool) -> None:
    icon = {"error": "ERROR", "warn": "WARN ", "info": "info "}
    print(f"\nAntariksha Studio file check ({rep['mode']}) · {rep['root']}")
    for root in rep["roots"]:
        where = "inside" if root["inside"] else "OUTSIDE"
        print(f"  {root['name']:<9}{'ok ' if root['exists'] else '-- '}{where:<8}{root['path']}  [{root['source']}]")
    print()
    for f in rep["findings"]:
        if f["level"] == "info" and not verbose:
            continue
        print(f"  {icon[f['level']]} {f['check']:<10}{f['path']}\n{'':>18}{f['detail']}")
    print()
    for name, c in rep["checks"].items():
        more = f" (+{c['notShown']} not listed)" if c["notShown"] else ""
        print(f"  {name:<10}{c['status']:<6} {c['error']} errors, {c['warn']} warnings, {c['info']} info{more}")
    s = rep["summary"]
    gb = s.get("bytesScanned", 0) / 1e9
    print(f"\n{rep['status'].upper()} · {s['errors']} errors · {s['warnings']} warnings · {s.get('filesScanned', 0)} files "
          f"({gb:.2f} GB) · {s.get('hashed', 0)} hashed · {rep['seconds']} s")
    if not verbose and s["info"]:
        print(f"({s['info']} info notes hidden; add -v to see them)")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--deep", action="store_true", help="hash every manifest file, not only those up to 4 MB")
    ap.add_argument("--json", type=Path, help="also write the full report to this file")
    ap.add_argument("-v", "--verbose", action="store_true", help="show info notes too")
    args = ap.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    last = [0.0]

    def progress(label: str, frac: float) -> None:
        if time.time() - last[0] > 2:
            last[0] = time.time()
            print(f"  … {frac * 100:5.1f}%  {label[:90]}", file=sys.stderr, flush=True)

    rep = run(args.deep, progress)
    print_report(rep, args.verbose)
    if args.json:
        args.json.write_text(json.dumps(rep, indent=1), encoding="utf-8")
        print(f"Report written to {args.json}")
    return 2 if rep["summary"]["errors"] else 1 if rep["summary"]["warnings"] else 0


if __name__ == "__main__":
    sys.exit(main())
