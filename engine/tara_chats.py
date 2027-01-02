"""The chats with Tara, kept in one readable file on this PC (user/tara/chats.json) until the person deletes them."""
from __future__ import annotations

import re
import threading
import time
from pathlib import Path

import ownfiles

MOST_CHATS, MOST_LINES = 200, 200
ID = re.compile(r"^[a-z0-9]{6,24}$")
_lock = threading.Lock()
_file: Path | None = None
_book: ownfiles.Book | None = None


def configure(home: Path) -> None:
    global _file, _book
    _file = Path(home) / "chats.json"
    _book = ownfiles.Book(_file, "chats with Tara", _clean)


def _clean(raw) -> tuple[dict, int]:
    raw = {"chats": []} if raw is None else raw
    chats = [c for c in raw["chats"] if isinstance(c, dict) and isinstance(c.get("id"), str) and isinstance(c.get("lines"), list)
             and all(isinstance(m, dict) for m in c["lines"]) and isinstance(c.get("last"), (int, float))]
    return {"keep": raw.get("keep") is not False, "chats": chats}, len(raw["chats"]) - len(chats)


def _line(m) -> dict | None:
    if not isinstance(m, dict) or not isinstance(m.get("text"), str) or not m["text"].strip():
        return None
    out = {"me": bool(m.get("me")), "text": m["text"][:1500]}
    if isinstance(m.get("sum"), str) and m["sum"]:
        out["sum"] = m["sum"][:400]
    if m.get("own"):
        out["own"] = True
    if isinstance(m.get("from"), list):
        out["from"] = [{"key": str(s.get("key") or "")[:160], "name": str(s.get("name") or "")[:120]} for s in m["from"][:4] if isinstance(s, dict)]
    for kind in ("pages", "books"):
        if isinstance(m.get(kind), list):
            out[kind] = [{"name": str(p.get("name") or "")[:160], "url": str(p["url"])[:500]} for p in m[kind][:3] if isinstance(p, dict) and str(p.get("url")).startswith("https://")]
    return out


def act(body: dict) -> dict | None:
    do = body.get("do")
    with _lock:
        book = _book.read()
        if do == "list":
            words = str(body.get("q") or "").lower().split()[:8]
            hits = [c for c in book["chats"] if all(any(w in str(m.get("text", "")).lower() for m in c["lines"]) for w in words)]
            return {"keep": book["keep"], "file": str(_file), "all": len(book["chats"]),
                    "chats": [{"id": c["id"], "title": str(c.get("title") or "Chat"), "last": c["last"], "lines": len(c["lines"])} for c in sorted(hits, key=lambda c: -c["last"])]}
        if do == "open":
            return next(({"id": c["id"], "lines": c["lines"]} for c in book["chats"] if c["id"] == body.get("id")), {"error": "This chat is no longer there."})
        if do == "save":
            if not book["keep"]:
                return {"ok": False}
            lines = [x for m in (body.get("lines") if isinstance(body.get("lines"), list) else [])[-MOST_LINES:] if (x := _line(m))]
            if not (isinstance(body.get("id"), str) and ID.match(body["id"])) or not any(m["me"] for m in lines):
                return None
            title = " ".join(next(m["text"] for m in lines if m["me"]).split())[:80]
            title = next((c["title"] for c in book["chats"] if c["id"] == body["id"]), title)
            book["chats"] = [c for c in book["chats"] if c["id"] != body["id"]] + [{"id": body["id"], "title": title, "last": int(time.time()), "lines": lines}]
            book["chats"] = sorted(book["chats"], key=lambda c: c["last"])[-MOST_CHATS:]
        elif do == "remove":
            book["chats"] = [c for c in book["chats"] if c["id"] != body.get("id")]
        elif do == "clear":
            book["chats"] = []
        elif do == "keep" and isinstance(body.get("on"), bool):
            book["keep"] = body["on"]
        else:
            return None
        _book.write(book)
        return {"ok": True}
