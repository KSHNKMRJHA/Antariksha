"""What Tara remembers: one readable file, user/tara/memory.json, on this PC only.

  setup    every option as it was left, so that the Studio opens the same even when the window's own store is lost
  sets     setups with a name (Film, Study, Battery and the person's own)
  seen     what was looked at, and what was opened
  habits   options that are changed again and again in the same view: offered, never done unasked
  topics   how far each learning path is, and the results of the quiz

``seen`` and ``habits`` are written only after the person said yes to learning. Counting is enough for all of it,
no model takes part. Old visits fade: after a week one counts half.
"""
from __future__ import annotations

import json
import random
import re
import threading
import time
from pathlib import Path

import ownfiles

HALF = 7 * 86400
DAYS_FOR_HABIT = 3                              # the same change on this many different days
MOST_SEEN, MOST_HABITS, MOST_SETS, MOST_PLANS = 600, 200, 20, 30
KEY = re.compile(r"^(card|mission|moon|sat|place|opt|uni):[^\x00-\x1f<>]{1,140}$")
OPTION = re.compile(r"^[a-z][a-z0-9-]{0,24}$")
MODES = ("solar", "satellites", "universe", "models")
EMPTY = {"v": 1, "learn": None, "notes": None, "web": True, "setup": {}, "sets": [], "plans": [], "seen": {}, "habits": {}, "auto": [], "no": [], "quiz": {}, "tuned": None, "chip": "auto"}

_file: Path | None = None
_book: ownfiles.Book | None = None
_data: Path | None = None
_lock = threading.RLock()
_cache: dict | None = None
_cards: dict[str, dict] = {}
_topics: list[dict] = []
_basics: dict = {}


def configure(home: Path, data_root: Path) -> None:
    global _file, _book, _data, _cache
    _file, _data, _cache = Path(home) / "memory.json", Path(data_root), None
    _book = ownfiles.Book(_file, "what Tara remembers", _clean)


def data() -> Path:
    return _data


def cards() -> dict[str, dict]:
    if not _cards:
        try:
            _cards.update({c["id"]: c for c in json.loads((_data / "v2_cards" / "cards.json").read_text("utf-8"))["cards"]})
        except (OSError, ValueError, KeyError):
            pass
    return _cards


def basics() -> dict:
    """Units, a table of the worlds and short explanations, for questions that no card answers."""
    if not _basics:
        try:
            _basics.update(json.loads((_data / "tara" / "basics.json").read_text("utf-8")))
        except (OSError, ValueError):
            _basics.update(units=[], worlds=[], topics=[])
    return _basics


def _topic_list() -> list[dict]:
    if not _topics:
        try:
            _topics.extend(json.loads((_data / "tara" / "topics.json").read_text("utf-8"))["topics"])
        except (OSError, ValueError, KeyError):
            pass
    return _topics


# ── the file ──────────────────────────────────────────────────────────────
def _clean(raw) -> tuple[dict, int]:
    """What another version or a hand has put into the file: an entry that can't be used is left out, the rest stays."""
    if raw is None:
        raw = {}
    if not isinstance(raw, dict):
        raise ValueError
    number = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
    good = {
        "sets": lambda s: isinstance(s, dict) and isinstance(s.get("name"), str) and isinstance(s.get("values"), dict),
        "plans": lambda p: isinstance(p, dict) and isinstance(p.get("name"), str),
        "auto": lambda a: isinstance(a, dict) and {"mode", "option", "value"} <= a.keys(),
        "no": lambda n: isinstance(n, str),
        "seen": lambda e: isinstance(e, dict) and number(e.get("n")) and number(e.get("last")),
        "habits": lambda h: isinstance(h, dict) and "value" in h and number(h.get("last")) and isinstance(h.get("days"), list) and all(map(number, h["days"])),
        "quiz": lambda q: isinstance(q, dict) and number(q.get("best")),
    }
    book, lost = {}, 0
    for k, empty in EMPTY.items():
        v = raw.get(k, empty)
        if empty is not None and not isinstance(v, type(empty)):
            v, lost = empty, lost + 1
        if k in good:
            kept = [x for x in v if good[k](x)] if isinstance(v, list) else {n: x for n, x in v.items() if good[k](x) and (k != "habits" or "/" in n)}
            lost, v = lost + len(v) - len(kept), kept
        book[k] = json.loads(json.dumps(v))
    return book, lost


def _read() -> dict:
    global _cache
    if _cache is None:
        _cache = _book.read()
    return _cache


def _write(book: dict) -> None:
    global _cache
    try:
        _book.write(book)
    except BaseException:
        _cache = None                           # memory and file must not drift apart
        raise


def state() -> dict:
    with _lock:
        book = _read()
        return {**{k: book[k] for k in ("learn", "notes", "web", "setup", "sets", "plans", "auto", "tuned", "chip")}, "seen": len(book["seen"]), "habits": len(book["habits"]), "file": str(_file)}


def web() -> bool:
    """May Tara look things up on the web?"""
    with _lock:
        return _read()["web"]


def chip() -> str:
    """Where the language model runs: "auto" is the graphics chip when there is one, "cpu" the processor."""
    with _lock:
        return "cpu" if _read()["chip"] == "cpu" else "auto"


def _plain(values) -> dict:
    """Options by name with a simple value each; anything else is left out."""
    if not isinstance(values, dict):
        return {}
    ok = lambda v: isinstance(v, (bool, int, float)) or (isinstance(v, str) and len(v) <= 80)
    return {k: v for k, v in list(values.items())[:200] if isinstance(k, str) and OPTION.match(k) and ok(v)}


def _weight(entry: dict, now: float) -> float:
    return entry["n"] * 0.5 ** (max(0.0, now - entry["last"]) / HALF)


def _seen(book: dict, key: str, name: str, now: float) -> None:
    old = book["seen"].get(key)
    book["seen"][key] = {"name": name, "n": round((_weight(old, now) if old else 0) + 1, 3), "times": (old or {}).get("times", 0) + 1, "last": int(now)}
    if len(book["seen"]) > MOST_SEEN:
        for k in sorted(book["seen"], key=lambda k: _weight(book["seen"][k], now))[:len(book["seen"]) - MOST_SEEN]:
            del book["seen"][k]


def _habit(book: dict, mode: str, option: str, value, now: float) -> None:
    """Which day an option got this value in this view. Another value for the same option starts the count again."""
    spot = f"{mode}/{option}"
    day = int(now // 86400)
    old = book["habits"].get(spot)
    days = [d for d in old["days"] if day - d <= 30] if old and old["value"] == value else []
    book["habits"][spot] = {"value": value, "days": sorted({*days, day})[-10:], "last": int(now)}
    if len(book["habits"]) > MOST_HABITS:
        del book["habits"][min(book["habits"], key=lambda k: book["habits"][k]["last"])]


def act(body: dict) -> dict | None:
    do, now = body.get("do"), time.time()
    with _lock:
        book = _read()
        if do == "allow":                       # the answer to the question at the first start, or a switch in Settings
            for k in ("learn", "notes", "web"):
                if isinstance(body.get(k), bool):
                    book[k] = body[k]
        elif do == "setup":
            book["setup"] = _plain(body.get("values"))
        elif do == "tuned":
            book["tuned"] = str(body.get("quality") or "")[:20]
        elif do == "chip":
            if body.get("chip") not in ("auto", "cpu"):
                return None
            book["chip"] = body["chip"]
        elif do == "seen":
            key, name = body.get("key"), str(body.get("name") or "")[:120]
            if not (isinstance(key, str) and KEY.match(key)):
                return None
            if not book["learn"]:
                return {"ok": False}
            _seen(book, key, name, now)
        elif do == "changed":
            option, mode, value = body.get("option"), body.get("mode"), body.get("value")
            if mode not in MODES or not _plain({option: value} if isinstance(option, str) else {}):
                return None
            if not book["learn"]:
                return {"ok": False}
            _habit(book, mode, option, value, now)
            # the person set it differently from what was agreed: the agreement ends
            book["auto"] = [a for a in book["auto"] if not (a["mode"] == mode and a["option"] == option and a["value"] != value)]
        elif do in ("habit-yes", "habit-no", "habit-stop"):
            spot, mode, option = f"{body.get('mode')}/{body.get('option')}", body.get("mode"), body.get("option")
            if do == "habit-stop":
                book["auto"] = [a for a in book["auto"] if (a["mode"], a["option"]) != (mode, option)]
            elif spot not in book["habits"]:
                return None
            elif do == "habit-yes":
                book["auto"] = [a for a in book["auto"] if (a["mode"], a["option"]) != (mode, option)] + [{"mode": mode, "option": option, "value": book["habits"][spot]["value"]}]
            else:
                book["no"] = [*book["no"], spot][-100:]
        elif do == "set-save":
            name, values = str(body.get("name") or "").strip()[:40], _plain(body.get("values"))
            if not name or not values:
                return {"error": "A setup needs a name."}
            book["sets"] = [s for s in book["sets"] if s["name"].lower() != name.lower()]
            if len(book["sets"]) >= MOST_SETS:
                return {"error": f"There are already {MOST_SETS} setups. Remove one first."}
            book["sets"].append({"name": name, "values": values, "made": int(now)})
        elif do == "set-remove":
            book["sets"] = [s for s in book["sets"] if s["name"] != body.get("name")]
        elif do == "plan-save":
            plan = _plan(body.get("plan"))
            if not plan:
                return {"error": "This plan can't be saved."}
            book["plans"] = [p for p in book["plans"] if p["name"].lower() != plan["name"].lower()]
            if len(book["plans"]) >= MOST_PLANS:
                return {"error": f"There are already {MOST_PLANS} plans. Remove one first."}
            book["plans"].append(plan | {"made": int(now)})
        elif do == "plan-remove":
            book["plans"] = [p for p in book["plans"] if p["name"] != body.get("name")]
        elif do == "quiz":
            topic = next((t for t in _topic_list() if t["id"] == body.get("topic")), None)
            right, of = body.get("right"), body.get("of")
            if not topic or type(right) is not int or type(of) is not int or not 0 <= right <= of <= 20:
                return None
            old = book["quiz"].get(topic["id"], {"best": 0})
            book["quiz"][topic["id"]] = {"best": max(old["best"], round(right / max(1, of), 2)), "last": int(now)}
        elif do == "forget":                    # one thing, or everything that was learned; setups stay
            if key := body.get("key"):
                book["seen"].pop(key, None)
            else:
                book.update(seen={}, habits={}, auto=[], no=[], quiz={})
        elif do == "show":
            rows = sorted(book["seen"].items(), key=lambda kv: -kv[1]["last"])
            return {"seen": [{"key": k, **v} for k, v in rows[:200]], "auto": book["auto"], "quiz": book["quiz"], "file": str(_file)}
        else:
            return None
        _write(book)
        return {"ok": True}


def _plan(plan) -> dict | None:
    """A plan as it is kept: names and keys only. The texts and the flight itself are looked up again when it is opened."""
    name = " ".join(str(plan.get("name") or "").split())[:80] if isinstance(plan, dict) else ""
    if not name:
        return None
    if isinstance(stops := plan.get("stops"), list):
        keep = [{"key": s["key"], "text": str(s.get("text") or "")[:160]} for s in stops[:20] if isinstance(s, dict) and isinstance(s.get("key"), str) and KEY.match(s["key"])]
        return {"kind": "stops", "name": name, "stops": keep} if keep else None
    worlds, after = plan.get("worlds"), str(plan.get("after") or "")
    if isinstance(worlds, list) and 2 <= len(worlds) <= 5 and all(isinstance(w, str) and w.isalpha() and len(w) < 12 for w in worlds) and re.fullmatch(r"\d{4}-\d\d-\d\d", after):
        return {"kind": "route", "name": name, "worlds": worlds, "after": after, "quick": plan.get("quick") is True}
    return None


# ── what to look at next ──────────────────────────────────────────────────
def _name(key: str) -> str:
    kind, _, rest = key.partition(":")
    if kind == "card":
        return cards().get(rest, {}).get("name", "")
    if kind == "mission":
        import missions
        return missions.MISSIONS.get(rest, {}).get("name", "")
    return ""


def advice(key: str = "", mode: str = "") -> dict:
    """Up to six things worth a look, each with its reason, and one habit to offer."""
    with _lock:
        book, now = _read(), time.time()
        seen = book["seen"]
        points: dict[str, float] = {}
        why: dict[str, str] = {}

        def add(k: str, much: float, reason: str) -> None:
            if k == key or k in seen or not _name(k):
                return
            points[k] = points.get(k, 0) + much
            why.setdefault(k, reason)

        recent = sorted(seen, key=lambda k: -seen[k]["last"])[:12]
        for k in ([key] if key else []) + [r for r in recent if r != key]:
            much = 4.0 if k == key else min(3.0, _weight(seen[k], now))
            name = _name(k)
            for near in cards().get(k.partition(":")[2], {}).get("relatedIds", []) if k.startswith("card:") else []:
                add(f"card:{near}", much, f"Goes with {name}")
            for t in _topic_list():
                if k in t["keys"]:
                    for other in t["keys"]:
                        add(other, much * (1.2 if other.startswith("mission:") else 0.6), f"Goes with {name}")
        if not points:                          # a new person, or everything near is known
            for t in _topic_list():
                left = [k for k in t["keys"] if k not in seen]
                if left:
                    add(left[0], 1.0 / (1 + _topic_list().index(t)), t["name"])
        best = sorted(points, key=lambda k: (-points[k], k))[:6]
        habit = None
        for spot, h in book["habits"].items():
            m, option = spot.split("/", 1)
            agreed = any((a["mode"], a["option"]) == (m, option) for a in book["auto"])
            if book["learn"] and len(h["days"]) >= DAYS_FOR_HABIT and spot not in book["no"] and not agreed and (not mode or m == mode):
                habit = {"mode": m, "option": option, "value": h["value"], "days": len(h["days"])}
                break
        return {"next": [{"key": k, "name": _name(k), "why": why[k]} for k in best], "habit": habit}


# ── learning paths ────────────────────────────────────────────────────────
def topics() -> dict:
    with _lock:
        book = _read()
        rows = []
        for t in _topic_list():
            steps = [{"key": k, "name": _name(k), "seen": k in book["seen"]} for k in t["keys"] if _name(k)]
            rows.append({"id": t["id"], "name": t["name"], "hi": t["hi"], "steps": steps, "done": sum(s["seen"] for s in steps),
                         "best": book["quiz"].get(t["id"], {}).get("best"), "quiz": len(_quizzable(t)) >= 1})
        begun = [r for r in rows if 0 < r["done"] < len(r["steps"])]
        fresh = [r for r in rows if r["done"] == 0]
        return {"topics": rows, "now": (begun or fresh or rows or [{"id": None}])[0]["id"], "learn": book["learn"]}


def _quizzable(topic: dict) -> list[dict]:
    return [c for k in topic["keys"] if k.startswith("card:") and (c := cards().get(k[5:])) and c.get("subtitle")]


ASKED = {"size": "How large is {}?", "distance": "How far away is {}?", "mass": "How heavy is {}?"}


def quiz(topic_id: str, seed: int | None = None) -> dict | None:
    """Five questions made from the cards alone: the answers are the values that the cards show."""
    topic = next((t for t in _topic_list() if t["id"] == topic_id), None)
    if not topic or not (mine := _quizzable(topic)):
        return None
    dice = random.Random(seed)
    out = []
    for card in dice.sample(mine, len(mine)):
        same = [c for c in cards().values() if c["id"] != card["id"] and (c["category"] == card["category"] or c in mine)]
        makes = []
        for field, words in ASKED.items():
            right = card.get("metrics", {}).get(field)
            wrong = sorted({c["metrics"][field] for c in same if c.get("metrics", {}).get(field)} - {right})
            if right and len(wrong) >= 3:
                makes.append((words.format(card["name"]), right, wrong))
        # the line under the name, when it doesn't give the name away
        names = sorted({c["name"] for c in same})
        bare = re.sub(r"^\d+P?/?\s*", "", card["name"])
        if bare.lower() not in card["subtitle"].lower() and len(names) >= 3:
            makes.append((f"What is this? {card['subtitle']}", card["name"], names))
        if makes:
            text, right, wrong = dice.choice(makes)
            answers = [right, *dice.sample(wrong, 3)]
            dice.shuffle(answers)
            out.append({"q": text, "a": answers, "right": answers.index(right), "key": f"card:{card['id']}", "name": card["name"], "more": card.get("funFact", "")})
    return {"topic": topic["id"], "name": topic["name"], "questions": out[:5]}
