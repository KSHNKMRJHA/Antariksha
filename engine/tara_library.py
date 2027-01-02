"""Tara's library: thousands of articles about space, and the record of every launch, spacecraft and landing, in one file
on this PC (tara-library.db, made by tools/tara_library). Nothing here needs the web.

  look      finds the pieces of text that answer a question: first by words, then the best of them by meaning
  records   counts and lists launches, spacecraft and landings by country, year, rocket or result; exact, without the model
"""
from __future__ import annotations

import re
import sqlite3
import threading
import zlib
from datetime import date

import numpy as np

import tara_files
import tara_find

NAME = "tara-library.db"
HITS, TELL, EACH = 30, 5, 2                     # pieces found by words, pieces shown to the model, pieces of one article
ROWS = 8
WIKI = "https://en.wikipedia.org/wiki/"
GCAT = {"name": "GCAT, J. McDowell", "url": "https://planet4589.org/space/gcat"}
SMALL = set("""a an and are as at be been but by can could did do does for from had has have how i if in into is it its many me much my of on or our she should so tell than that the their them then there these they this to was we were what when where which who
    whom whose why will with would you your about please show give kya kab kaun kaunsa kaise kyon kyun hai hain tha thi the ka ki ke ko se mein me par aur ne kitne kitna kitni batao bataiye mujhe first last""".split()) - {"first", "last"}

_local = threading.local()


def ready() -> bool:
    return tara_files.path(NAME).is_file()


def _db() -> sqlite3.Connection | None:
    """One connection for each thread, for reading only."""
    path = tara_files.path(NAME)
    try:
        mark = (str(path), path.stat().st_mtime_ns)
        if getattr(_local, "mark", None) != mark:
            db = sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)
            if db.execute("select value from about where what='form'").fetchone() != ("1",):
                return None
            _local.db, _local.mark = db, mark
        return _local.db
    except (OSError, sqlite3.Error):
        return None


def about() -> dict:
    db = _db()
    return dict(db.execute("select what, value from about")) if db else {}


# ── articles ──────────────────────────────────────────────────────────────
def _find(db: sqlite3.Connection, words: list[str]) -> list[int]:
    words = list(dict.fromkeys(w for w in words if len(w) > 1))[:14]
    if not words:
        return []
    ask = " OR ".join('"' + w.replace('"', "") + '"' for w in words)
    return [r[0] for r in db.execute("select rowid from words where words match ? order by bm25(words, 4.0, 1.0) limit ?", (ask, HITS))]


def _words(text: str) -> list[str]:
    return [w for w in re.findall(r"[^\W_]+(?:-\d+)?", text.lower()) if w not in SMALL]


def _named(db: sqlite3.Connection, text: str) -> list[int]:
    """The first piece of the article whose name the text says: of the longest such name."""
    said = re.findall(r"[^\s,;:?!\"()।]+", re.sub(r"['’]s\b", "", text))[:24]
    for size in range(min(6, len(said)), 0, -1):
        names = [" ".join(said[i:i + size]).rstrip(".") for i in range(len(said) - size + 1)]
        names = [n for n in names if size > 1 or len(n) > 3 and n.lower() not in SMALL and not n.islower()]
        found = names and db.execute(f"select min(piece.id) from page join piece on piece.page = page.id where page.title collate nocase in ({','.join('?' * len(names))}) group by page.id limit 3", names).fetchall()
        if found:
            return [r[0] for r in found]
    return []


def look(question: str, words: str = "") -> list[dict]:
    """The best pieces: [{"name", "url", "text"}]. ``words`` are search words in English; the question itself may be in any language."""
    db = _db()
    if not db:
        return []
    try:
        score: dict[int, float] = {}
        for found in (_find(db, _words(question)), _find(db, _words(words))):
            for place, n in enumerate(found):
                score[n] = score.get(n, 0) + 1 / (place + 8)
        for n in _named(db, words) or _named(db, question):
            score[n] = score.get(n, 0) + 0.25
            score[n + 1] = score.get(n + 1, 0) + 0.1        # the first is often the table of facts, the next the first sentences
        if not score:
            return []
        rows = {}
        for n, title, url, text in db.execute(f"select piece.id, title, url, text from piece join page on page.id = piece.page where piece.id in ({','.join('?' * len(score))})", list(score)):
            rows[n] = (title, url, zlib.decompress(text).decode())
    except (sqlite3.Error, zlib.error):
        return []
    near = sorted(rows, key=lambda n: -score[n])[:HITS]
    try:
        if tara_files.ready("find"):
            at = tara_find.vectors([words or question, *(f"{rows[n][0]}. {rows[n][2]}" for n in near)])
            for place, i in enumerate(np.argsort(-(at[1:] @ at[0]))):
                score[near[i]] += 2 / (place + 8)
    except Exception:                           # the words alone still find a good deal
        pass
    out, used = [], {}                          # the article that was named may give one piece more
    for n in sorted(near, key=lambda n: -score[n]):
        title, url, text = rows[n]
        if used.get(title, 0) < EACH + (score[n] > 0.5 or title == (out[0]["name"] if out else "")):
            used[title] = used.get(title, 0) + 1
            out.append({"name": title, "url": WIKI + url, "text": text})
        if len(out) == TELL:
            break
    return out


# ── records ───────────────────────────────────────────────────────────────
LANDS = {"usa": "United States", "us": "United States", "america": "United States", "nasa": "United States", "india": "India", "bharat": "India", "isro": "India", "ussr": "Soviet Union", "soviet": "Soviet Union", "uk": "United Kingdom", "britain": "United Kingdom",
         "england": "United Kingdom", "uae": "United Arab Emirates", "emirates": "United Arab Emirates", "esa": "Europe", "jaxa": "Japan", "korea": "South Korea"}


def _land(name: str) -> tuple[str, list]:
    """The condition for a country; Russia is told apart from the Soviet Union."""
    name = LANDS.get(name.strip().lower(), name.strip())
    if name.lower() == "europe":                # Ariane and Vega fly for all of Europe
        return "(country like 'Europe%' or country in ('France', 'Italy', 'Germany', 'United Kingdom', 'Spain'))", []
    return "country like ?", [f"%{name}%"]


def _day(text: str) -> str:
    try:
        d = date.fromisoformat(text)
        return f"{d.day} {d:%B %Y}"
    except ValueError:
        return text


def _launch_line(r) -> str:
    day, rocket, mission, country, agency, site, kind, result = r
    return f"{_day(day)}: {rocket}{f' with {mission}' if mission else ''}, {country}, from {site}, {'to ' + kind if kind != 'suborbital' else 'suborbital'}, {result}"


def _craft_line(r) -> str:
    name, also, day, country, owner, kg, use, goal, ended, fate, orbit, note, rocket, site = r
    parts = [f"{name}{f' ({also})' if also else ''}", country, owner, f"launched {_day(day)}" + (f" on {rocket} from {site}" if rocket else ""), f"{kg:,} kg" if kg else "", f"for {use}" if use else "", f"to the {goal}" if goal == "Moon" else f"to {goal}" if goal else "",
             f"{fate}{f' on {_day(ended)}' if ended else ''}" if fate else "", f"orbit {orbit}" if orbit and not goal else "", note]
    return "; ".join(p for p in parts if p)


def _landing_line(r) -> str:
    day, world, craft, country, how, result, place, note = r
    return "; ".join(p for p in (f"{_day(day)}: {craft}", country, f"{how} on {'the ' if world == 'Moon' else ''}{world}", result, f"at {place}" if place else "", note) if p)


TABLES = {"launches": ("launch", "day, rocket, mission, country, agency, site, kind, result", _launch_line, ("rocket", "mission", "site", "agency")),
          "spacecraft": ("craft left join (select tag as t, min(rocket) rocket, min(site) site from launch group by tag) on t = craft.tag", "name, also, day, country, owner, kg, use, goal, ended, fate, orbit, note, rocket, site", _craft_line, ("name", "also", "program", "use", "goal", "owner")),
          "landings": ("landing", "day, world, craft, country, how, result, place, note", _landing_line, ("craft", "world", "place"))}


def records(a: dict) -> str:
    """``a``: {what, country, name, year_from, year_to, result, order}. Gives the count and some lines, for the model to read."""
    db = _db()
    what = a.get("what") if a.get("what") in TABLES else "launches"
    if not db:
        return "The records are not on this PC."
    table, fields, line, names = TABLES[what]
    where, given = [], []
    if country := str(a.get("country") or "").strip()[:40]:
        cond, more = _land(country)
        where.append(cond)
        given += more
    if name := " ".join(str(a.get("name") or "").split())[:60]:
        where.append("(" + " or ".join(f"{n} like ?" for n in names) + ")")
        given += [f"%{name}%"] * len(names)
    for key, sign in (("year_from", ">="), ("year_to", "<=")):
        if (year := str(a.get(key) or "")).isdigit() and 1900 < int(year) < 2200:
            where.append(f"year {sign} ?")
            given.append(int(year))
    if what == "launches" and not (name and re.search(r"sounding|suborbital", name, re.I)):
        where.append("kind != 'suborbital'")    # "how many launches" means those into space for good
    plain = list(where), list(given)
    if (result := a.get("result")) in ("success", "failure"):
        good = {"launches": "result in ('success')", "spacecraft": "fate != 'did not reach orbit'", "landings": "result = 'landed'"}[what]
        where.append(good if result == "success" else f"not ({good})")
    cond = " where " + " and ".join(where) if where else ""
    order = {"last": "day desc", "heaviest": "kg desc" if what == "spacecraft" else "day desc"}.get(a.get("order"), "day")
    if name:                                    # exactly this name first
        order = f"({names[0]} = ?) desc, {order}"
    try:
        count, first, last = db.execute(f"select count(*), min(day), max(day) from {table}{cond}", given).fetchone()
        if not count and any(k.startswith("year") for k in where):       # the model may add the year of today by itself
            return f"None in {a.get('year_from') or ''} to {a.get('year_to') or ''}. Over all years: " + records(a | {"year_from": 0, "year_to": 0})
        if not count:
            return f"No {what} like this are in the records, which reach to {_day(about().get('records', ''))}. Try a shorter name or leave the country out."
        rows = db.execute(f"select {fields} from {table}{cond} order by {order} limit {ROWS}", [*given, *([name] if name else [])]).fetchall()
        says = f"{count:,} {what}" + (f" of {country}" if country else "") + (f" with \"{name}\"" if name else "") + f", from {_day(first)} to {_day(last)}."
        if what == "launches" and result not in ("success", "failure"):
            before = " where " + " and ".join(plain[0]) if plain[0] else ""
            says += " Results: " + ", ".join(f"{n:,} {r}" for r, n in db.execute(f"select result, count(*) from {table}{before} group by 1 order by 2 desc", plain[1])) + "."
        if not country and count > ROWS:
            says += " By country: " + ", ".join(f"{c} {n:,}" for c, n in db.execute(f"select country, count(*) n from {table}{cond} group by 1 order by n desc limit 8", given)) + "."
        if what == "landings":
            safe = f"{' and ' if cond else ' where '}how = 'lander' and result = 'landed'"
            good = db.execute(f"select craft, day, country from {table}{cond}{safe} group by craft, world order by day", given).fetchall()
            says += f" SAFE LANDINGS of landers: {len(good)}" + (": " + ", ".join(f"{i}. {c} ({_day(d)}{'' if country else ', ' + w})" for i, (c, d, w) in enumerate(good[:10], 1)) if good else "") + ". The other entries are rovers, or hit the ground."
    except sqlite3.Error:
        return "The records could not be read."
    head = {"last": "The latest", "heaviest": "The heaviest"}.get(a.get("order"), "The first")
    return f"{says} The records reach to {_day(about().get('records', ''))}.\n{head if count > len(rows) else 'They are'}:\n" + "\n".join(line(r) for r in rows)
