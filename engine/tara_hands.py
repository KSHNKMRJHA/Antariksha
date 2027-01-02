"""What Tara can touch: every place, option and button of the Studio, without knowing any of them beforehand.

The page sends its own catalogue (web/ui/glass/catalog.js) and what the window in front shows. For each order the search
picks the few entries that fit, and the model chooses among these by a short mark such as c3 or b7. So whatever is added
to the catalogue or to a window later can be used at once, with no change here and no new training of the model.
"""
from __future__ import annotations

import re

import tara_find
from tara_find import fold

KINDS = ("opt:", "place:", "uni:", "btn:", "in:", "tab:")
NEAREST, BUTTONS = 14, 26
# asked for so often, and in so many ways, that they are always offered
ALWAYS = ("opt:names", "opt:orbits", "opt:figures", "opt:voice", "opt:exposure")
# only a person's own press does these
LEAVING = re.compile(r"\b(?:close|shut|exit|quit|leave|end|turn off|switch off|band|bandh)\b|बंद|बन्द", re.I)
CAREFUL = re.compile(r"\b(?:delete|remove|forget|clear|clean|erase|uninstall|reset|put (?:all |them )?back|roll back|save and close|close the program|exit|quit|sign out)\b", re.I)

EVERY = re.compile(r"\b(?:all|both|every(?:thing)?|two|three|sab|sabhi|saare|sare|dono|windows)\b|दोनों|सब|सभी|सारी|सारे", re.I)

_known: dict[str, dict] = {}


def learn(items) -> None:
    """``items``: {key: {n name, w where, h help, a and d Hindi names in both letters, t kind, o [[value, word], …], lo, hi, u percent}}, as the page has them now."""
    if isinstance(items, dict) and len(items) <= 1500:
        _known.clear()
        _known.update({str(k)[:160]: v for k, v in items.items() if isinstance(v, dict) and v.get("n")})


def _line(name: str, kind: str, words: list[str], now) -> str:
    can = {"sw": "on, off", "sl": "up, down or a percentage", "num": "a number", "text": "words to type"}.get(kind, ", ".join(words))
    return name + (f" [{can}]" if can else "") + (f", now {now}" if now not in (None, "") and can else "")


def _values(kind: str, words: list[str]) -> dict:
    """The grammar of the value that this entry takes: the model can't write anything else."""
    if kind == "sw":
        return {"enum": ["on", "off"]}
    if kind == "sl":
        return {"type": "string", "pattern": "^(up|down|[1-9]?[0-9]%|[1-4][0-9][0-9]%)$"}
    if kind == "num":
        return {"type": "string", "pattern": "^-?[0-9]{1,3}(\\.[0-9]{1,4})?$"}
    if kind == "text":
        return {"type": "string", "maxLength": 48}
    return {"enum": words} if words else {"const": ""}


class Reach:
    """The entries offered for one order, each with its mark."""

    def __init__(self, text: str, screen) -> None:
        screen = screen if isinstance(screen, dict) else {}
        self.hindi = bool(re.search("[\u0900-\u097f]", text))         # then the names in the same letters
        now = screen.get("now") if isinstance(screen.get("now"), dict) else {}
        found = [h["key"] for h in tara_find.find(text, 40, only=KINDS)["hits"] if h["key"] in _known]
        said = f" {fold(text)} "
        spoken = [k for k, e in _known.items() if len(n := fold(e["n"])) > 4 and f" {n} " in said][:6]       # called by its very name
        spoken += [k for k, e in _known.items() if e.get("t") in ("seg", "sel") and any(len(n := fold(str(w).split(",")[0])) > 4 and f" {n} " in said for _, w in e.get("o") or [])][:3]      # "geminids" is a value of the meteor showers
        keys = list(dict.fromkeys(spoken + found[:NEAREST] + [k for k in ("btn:exit",) if k in found or k in _known and LEAVING.search(text)] + [k for k in ALWAYS if k in _known]))
        self.catalogue = {f"c{n}": k for n, k in enumerate(keys, 1)}
        self.now = {k: now.get(k[4:]) for k in keys if k.startswith("opt:")}
        front = screen.get("front") if isinstance(screen.get("front"), dict) else {}
        self.title = str(front.get("title") or "")[:80]
        self.buttons = {f"b{b['r']}": b for b in _fitting(text, front.get("items"))}
        self.view = str(screen.get("view") or "")[:120]

    def named(self, name: str) -> dict | None:
        """The one button of the window in front with this name."""
        hit = [b for b in self.buttons.values() if not b["t"] and fold(b["n"]).startswith(fold(name))] if len(fold(name)) > 3 else []
        return {"do": "press", "ref": hit[0]["r"], "name": hit[0]["n"], "value": ""} if len(hit) == 1 and not CAREFUL.search(hit[0]["n"]) else None

    # ── what the model reads ──
    def told(self) -> str:
        rows = [f"{m} = {self._catalogue_line(k)}" for m, k in self.catalogue.items()]
        out = "\nIn the program:\n" + "\n".join(rows) if rows else ""
        if self.title:
            out += f'\nOpen in front: "{self.title}"' + (", with\n" + "\n".join(f"{m} = {_line(b['n'], b['t'], b['o'], b['now'])}" for m, b in self.buttons.items()) if self.buttons else "")
        return out + "\nShow, go, open, close, turn on, turn off and the like are wishes: do them. A message that only asks or tells something is question or unclear." + (" Does a b-button do what it wishes? Then press it. Otherwise look at the c-marks." if self.buttons else "")

    def _catalogue_line(self, key: str) -> str:
        e = _known[key]
        about = "; ".join(str(x) for x in (e.get("w"), e.get("h"), e.get("d" if self.hindi else "a")) if x)
        about = f"{e['n']} ({about})" if about else e["n"]
        if key.startswith("opt:") and e.get("t") != "btn":
            return "option " + _line(about, e.get("t", ""), [str(w) for _, w in e.get("o") or []], self._word(key))
        return f"window {about}"

    def _word(self, key: str):
        e, v = _known[key], self.now.get(key)
        if v is None:
            return None
        if e.get("t") == "sw":
            return "on" if v else "off"
        if e.get("t") == "sl":
            return f"{round(float(v) * 100)}%"
        return next((str(w) for x, w in e.get("o") or [] if str(x) == str(v)), str(v))

    # ── what the model may write ──
    def grammar(self, one, opposite=False) -> list[dict]:
        out, windows, switches = [], [], []
        for m, k in self.catalogue.items():
            e = _known[k]
            if k.startswith("opt:") and e.get("t") != "btn":
                out.append(one("set", {"const": m}, _values(e.get("t", ""), [str(w) for _, w in e.get("o") or []])))
                switches += [m] if e.get("t") == "sw" else []
            else:
                windows.append(m)
        if len(switches) > 1 and not opposite:
            out.append(one("set_many", {"type": "array", "items": {"enum": switches}, "minItems": 2, "maxItems": 8}, {"enum": ["on", "off"]}))
        if shut := [m for m in windows if fold(_known[self.catalogue[m]]["n"]) != fold(self.title)]:         # what is open already needs a button of it
            out.append(one("open", {"enum": shut}, {"const": ""}))
        out.append(one("close", {"enum": ["", *windows]}, {"const": ""}))
        out += [one("press", {"const": m}, _values(b["t"], b["o"])) for m, b in self.buttons.items()]
        return out

    # ── what the page has to do ──
    def do(self, action: str, target, value: str, text: str) -> dict | None:
        if action == "set_many" and isinstance(target, list):
            keys = [self.catalogue[m] for m in dict.fromkeys(target) if m in self.catalogue]
            return {"do": "set", "options": {k[4:]: value == "on" for k in keys}} if keys else None
        if action == "press" and target in self.buttons:
            b = self.buttons[target]
            return {"do": "press", "ref": b["r"], "name": b["n"], "value": value} | ({"ask": True} if CAREFUL.search(b["n"]) else {})
        if action == "close" and not target:
            return {"do": "close", "run": ""} | ({"many": True} if EVERY.search(text) else {})
        if (key := self.catalogue.get(target if isinstance(target, str) else "")) is None:
            return None
        e = _known[key]
        if action == "close" and CAREFUL.search(e["n"]):
            action = "open"                     # to leave the program is the button "Save and close"
        if action == "close":
            return {"do": "close", "run": key[6:] if key.startswith("place:") else "", "name": e["n"]}
        if action == "open":
            return {"do": "open", "key": key, "name": e["n"]} | ({"ask": True} if CAREFUL.search(e["n"]) else {})
        if action == "set":
            v = self._value(e, value)
            return None if v is None else {"do": "set", "options": {key[4:]: v}}
        return None

    @staticmethod
    def _value(e: dict, word: str):
        kind = e.get("t")
        if kind == "sw":
            return word == "on"
        if kind == "sl":
            lo, hi = float(e.get("lo", 0)), float(e.get("hi", 1))
            if word in ("up", "down"):
                return f"{'+' if word == 'up' else '-'}{(hi - lo) * 0.2:.2f}"
            return min(hi, max(lo, float(word.rstrip("%")) / 100))
        if kind == "num":
            return min(float(e.get("hi", 180)), max(float(e.get("lo", -180)), float(word)))
        return next((x for x, w in e.get("o") or [] if str(w) == word), None)


def named(name: str) -> dict | None:
    """The window or view with just this name."""
    want = re.sub(r"^the ", "", fold(name))
    key = next((k for k, e in _known.items() if want and fold(e["n"]) == want and (not k.startswith("opt:") or e.get("t") == "btn")), None)
    return {"do": "open", "key": key, "name": _known[key]["n"]} | ({"ask": True} if CAREFUL.search(_known[key]["n"]) else {}) if key else None


def near(text: str) -> str:
    """The windows whose subject is near these words, so that she knows what the program can show."""
    rows = [_known[h["key"]] for h in tara_find.find(text, 12, only=("place:", "uni:", "in:"))["hits"] if h["key"] in _known]
    return "; ".join(e["n"] + (f" ({e['h']})" if e.get("h") else "") for e in rows[:4])


def has(text: str) -> str:
    """For "how do I": the options and windows near these words, with the place where each stands."""
    rows = [_known[h["key"]] for h in tara_find.find(text, 24, only=KINDS)["hits"] if h["key"] in _known][:10]
    return ("If it is about how to use the program, this is all it has for that (name, where it stands). Name one of these and its place, or say that the program can't do it; never describe another button, menu, filter or key:\n"
            + "\n".join("- " + e["n"] + (f", in {e['w']}" if e.get("w") else ", in the search or by asking me") + (f": {e['h']}" if e.get("h") else "") for e in rows)) if rows else ""


def nearest(text: str) -> str:
    hits = tara_find.find(text, 3, only=("place:", "uni:", "in:"))["hits"]
    return hits[0]["key"] if hits else ""


def _fitting(text: str, items) -> list[dict]:
    """The buttons of the window in front: all of a small window, of a large one those whose words are in the order, and the first."""
    out = []
    for i in items if isinstance(items, list) else []:
        if isinstance(i, dict) and isinstance(i.get("r"), int) and str(i.get("n") or "").strip():
            out.append({"r": i["r"], "n": " ".join(str(i["n"]).split())[:70], "t": str(i.get("t") or ""), "o": [str(o)[:40] for o in (i.get("o") or [])][:40], "now": i.get("now")})
    if len(out) <= BUTTONS:
        return out
    want = {w for w in fold(text).split() if len(w) > 2}
    score = lambda b: sum(any(x.startswith(w) or w.startswith(x) for x in fold(b["n"]).split() if len(x) > 2) for w in want)
    best = sorted(range(len(out)), key=lambda n: (-score(out[n]), n))[:BUTTONS]
    return [out[n] for n in sorted(best)]


def reading(screen) -> str:
    """What the person sees at the moment, for questions about it."""
    if not isinstance(screen, dict):
        return ""
    front = screen.get("front") if isinstance(screen.get("front"), dict) else {}
    line = " ".join(str(screen.get("view") or "").split())[:200]
    if front.get("title"):
        line += f'\nThe window "{str(front["title"])[:80]}" is open. It says: {" ".join(str(front.get("text") or "").split())[:1500]}'
    return line
