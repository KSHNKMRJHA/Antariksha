"""The Studio's updater with a real helper and a small stand-in for GitHub: update, repair, roll back.

    python helper/ci/updater_test.py helper/AntarikshaHelper.exe
"""
import hashlib
import http.server
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import zipfile
import zlib
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
HELPER = Path(sys.argv[1]).resolve()
OLD = {"web/index.html": b"<html>", "web/old.js": b"broken!", "web/gone.js": b"gone", "web/mine.js": b"shipped",
       "data/a.bin": os.urandom(300_000), "data/b.bin": os.urandom(300_000)}
NEW = {"web/index.html": b"<HTML>", "web/old.js": b"fixed", "web/mine.js": b"shipped, newer", "web/new.css": b"new"}

assets, live = {}, "v2.0.0"


def make_zip(files):
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in files.items():
            z.writestr("Antariksha/" + name, data)
    return b.getvalue()


def part(tag, name, data, **more):
    assets[f"{tag}/{name}"] = data
    return {"name": name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), **more}


def entry(path):
    return {"p": path, "s": len(OLD[path]), "c": zlib.crc32(OLD[path])}


class GitHub(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def do_GET(self):
        if self.path.startswith("/repos/"):
            body = json.dumps([{"tag_name": live, "assets": [{"name": f"Antariksha-{live}-parts.json"}]}]).encode()
        else:
            body = assets.get("/".join(self.path.split("/")[-2:]))
        if body is None:
            return self.send_error(404)
        r, total = re.fullmatch(r"bytes=(\d+)-(\d*)", self.headers.get("Range") or ""), len(body)
        self.send_response(206 if r else 200)
        if r:
            a, z = int(r[1]), min(total - 1, int(r[2] or total))
            body = body[a:z + 1]
            self.send_header("Content-Range", f"bytes {a}-{z}/{total}")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def snapshot(root):
    return {f.relative_to(root).as_posix(): f.read_bytes() for f in root.rglob("*")
            if f.is_file() and f.relative_to(root).parts[0] in ("web", "data")}


def main():
    global live
    root = Path(tempfile.mkdtemp(prefix="studio updater "))
    studio = root / "Antariksha"
    OLD["studio_server.py"] = b"# stand-in\n"
    for f in [REPO / "tools/update.py", REPO / "tools/update_sources.json", REPO / "tools/file_check.py", REPO / "tools/sign.py",
              REPO / "tools/updaters/release_keys.txt", *(REPO / "tools/updaters").glob("*.py")]:
        OLD[f.relative_to(REPO).as_posix()] = f.read_bytes()
    OLD["MANIFEST.json"] = json.dumps({"files": {p: {"bytes": len(d), "sha256": hashlib.sha256(d).hexdigest()} for p, d in OLD.items()}}).encode()
    core = part("v2.0.0", "Antariksha-v2.0.0-core-01.zip", make_zip(OLD))
    update = part("v2.0.1", "Antariksha-v2.0.1-update-01.zip", make_zip(NEW), paths=list(NEW), old=[entry(p) for p in NEW if p in OLD])
    assets["v2.0.0/Antariksha-v2.0.0-parts.json"] = json.dumps({"version": "v2.0.0", "sets": {"core": [core]}}).encode()
    assets["v2.0.1/Antariksha-v2.0.1-parts.json"] = json.dumps(
        {"version": "v2.0.1", "sets": {"core": [core | {"release": "v2.0.0"}, update]}, "removed": [entry("web/gone.js")]}).encode()
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), GitHub)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"

    # The updater runs the helper by itself; a wrapper points it at the stand-in.
    if os.name == "nt":
        wrapper = root / "helper.cmd"
        wrapper.write_text(f'@"{HELPER}" %* --api {url} --web {url}\n')
    else:
        wrapper = root / "helper.sh"
        wrapper.write_text(f'#!/bin/sh\nexec "{HELPER}" "$@" --api {url} --web {url}\n')
        wrapper.chmod(0o755)
    env = dict(os.environ, ANTARIKSHA_HELPER=str(wrapper), PYTHONIOENCODING="utf-8")
    subprocess.run([str(wrapper), "--install", "--dir", str(studio), "--zips", "auto"], check=True, stdout=subprocess.DEVNULL)

    def updater(*args):
        p = subprocess.run([sys.executable, str(studio / "tools/update.py"), *args, "--json"], capture_output=True, text=True, encoding="utf-8", env=env)
        assert p.stdout.strip(), p.stderr
        return json.loads(p.stdout)

    # The panel polls these files while the updater rewrites them, which Windows can refuse.
    stop = threading.Event()

    def poll():
        while not stop.is_set():
            for name in ("progress.json", "state.json", "history.json"):
                try:
                    (studio / "user/updates" / name).read_bytes()
                except OSError:
                    pass

    poller = threading.Thread(target=poll, daemon=True)
    poller.start()
    for _ in range(8):
        assert updater("check", "studio")["studio"]["status"] == "current"

    (studio / "web/mine.js").write_bytes(b"my own")
    before = snapshot(studio)
    (studio / "data/b.bin").unlink()
    live = "v2.0.1"
    found = updater("check", "studio")["studio"]
    print(found["summary"])
    assert found["status"] == "update" and found["count"] == 5, found
    run, = updater("apply", "studio", "--yes")
    print(run["status"], run["summary"], run["errors"])
    after = snapshot(studio)
    want = {**before, **{p: d for p, d in NEW.items() if p != "web/mine.js"}}
    del want["web/gone.js"]
    assert run["status"] == "ok" and after == want, sorted(after)
    assert json.loads((studio / "MANIFEST.json").read_text("utf-8"))["release"] == "v2.0.1"
    assert updater("check", "studio")["studio"]["status"] == "current"

    updater("rollback", run["run"])
    assert snapshot(studio) == before, "the rollback did not restore the files"
    found = updater("check", "studio")["studio"]
    assert found["status"] == "update" and found["count"] == 4, found

    if os.name == "nt":                    # a file another program holds open: nothing may change
        import ctypes
        from ctypes import wintypes
        opened = ctypes.WinDLL("kernel32").CreateFileW
        opened.restype = wintypes.HANDLE
        handle = opened(str(studio / "web/index.html"), 0x80000000, 1, None, 3, 0, None)  # shared for reading only
        run, = updater("apply", "studio", "--yes")
        ctypes.WinDLL("kernel32").CloseHandle(wintypes.HANDLE(handle))
        print(run["status"], run["errors"])
        assert run["status"] == "failed" and snapshot(studio) == before
        run, = updater("apply", "studio", "--yes")
        assert run["status"] == "ok" and snapshot(studio) == want
    stop.set()
    poller.join()
    server.shutdown()
    shutil.rmtree(root, ignore_errors=True)
    print("ok Studio update, repair and rollback")


if __name__ == "__main__":
    main()
