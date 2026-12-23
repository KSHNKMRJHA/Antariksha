"""NASA's full-size maps of the Moon (CGI Moon Kit) as whole files, so the sharp Moon also works offline.

check() asks nobody: the files never change, so a file is there with the right size or it is not.
"""
from __future__ import annotations


def check(src, ctx):
    items = []
    for f in src["files"]:
        path = f"{src['root']}/{f['name']}"
        live = ctx.studio / path
        if not live.is_file() or live.stat().st_size != f["bytes"]:
            items.append({"action": "replace" if live.is_file() else "add", "path": path,
                          "url": src["url"] + f["name"], "bytes": f["bytes"], "sha256": f["sha256"]})
    if items:
        return {"status": "update", "items": items,
                "summary": "optional: the sharp Moon also works without them, but then needs the internet"}
    return {"status": "current", "items": [], "summary": "the full-size maps are on this computer"}
