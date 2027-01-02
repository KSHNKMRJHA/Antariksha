#!/usr/bin/env python3
"""Step 2 of Tara's library: one file with everything, data/tara's downloads.json names the finished one.

    python build.py <folder with the .jsonl of pick.py> <folder with GCAT's .tsv> <tara-library.db>

GCAT: launch, satcat, auxcat, deepcat, ftocat, psatcat, pftocat, pdeepcat, landercat, orgs and sites from
planet4589.org/space/gcat (J. McDowell, CC BY 4.0).

Tables of the file
    page     id, title, url, day          one line for each article
    piece    page, text                   its text in pieces of about 900 letters, packed with zlib
    words    the search over both         FTS5 without a copy of the text
    launch, craft, landing                the records, one line each
    about    what, value                  where everything comes from, and the day
"""
import json
import re
import sqlite3
import sys
import zlib
from datetime import date
from pathlib import Path

LONG = 900
MONTH = {m: n for n, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), 1)}
SHORT = {"US": "United States", "SU": "Soviet Union", "RU": "Russia", "CN": "China", "UK": "United Kingdom", "I-ESA": "Europe (ESA)", "I-ELDO": "Europe (ELDO)", "I-ESRO": "Europe (ESRO)", "I-EU": "European Union", "I-EUM": "Europe (EUMETSAT)", "I-EUT": "Eutelsat",
         "I-INT": "Intelsat", "I-INM": "Inmarsat", "I-ARAB": "Arabsat", "I-NATO": "NATO", "UAE": "United Arab Emirates", "PH": "Philippines", "HK": "Hong Kong", "HKUK": "Hong Kong", "CYM": "Cayman Islands (Sea Launch)"}
USE = {"COM": "communication", "NAV": "navigation", "IMG": "pictures of Earth", "IMG-R": "radar pictures of Earth", "MET": "weather", "MET-RO": "weather", "EOSCI": "Earth science", "SCI": "science", "AST": "astronomy", "GEOD": "measuring the Earth", "MGRAV": "research without weight",
       "BIO": "biology", "PLAN": "exploring the Moon, planets or Sun", "SIG": "listening to signals", "EW": "missile warning", "SS": "people in space or their supplies", "TECH": "testing technology", "CAL": "calibration", "TARG": "target for tests", "EDU": "education", "WEAPON": "weapon test"}
FATE = {"R": "burned up in the air", "L": "landed", "D": "taken out of orbit", "AR": "came down with another craft", "N": "no longer in orbit", "E": "exploded", "O": "", "OX": "", "DK": "", "F": "did not reach orbit"}
WORLD = {"Luna": "Moon", "67P/": "comet 67P/Churyumov-Gerasimenko"}


def craft(name: str) -> str:
    """ "SA Veneri-7" is Russian for the lander of Venera 7."""
    name = re.sub(r"^(?:SA|Spuskaemiy apparat|AZ) (?=Veneri|Marsa|Vega)", "", name)
    if luna := re.search(r"\bLuna-\d+", name):
        return luna[0]
    return re.sub(r"\bMarsa-", "Mars-", re.sub(r"\bVeneri-", "Venera-", name))


def rows(folder: Path, name: str) -> list[dict]:
    lines = (folder / f"{name}.tsv").read_text("utf-8").split("\n")
    heads = lines[0][1:].split("\t")
    return [dict(zip(heads, (c.strip() for c in line.split("\t")))) for line in lines[1:] if line and line[0] != "#"]


def day(text: str) -> str:
    """"1957 Oct  4 1928:34" -> "1957-10-04"; only the month or the year where no more is known."""
    parts = text.replace("?", "").split()
    if not parts or not parts[0].rstrip("s").isdigit():
        return ""
    out = parts[0].rstrip("s")
    if len(parts) > 1 and parts[1] in MONTH:
        out += f"-{MONTH[parts[1]]:02d}"
        if len(parts) > 2 and parts[2].isdigit() and len(parts[2]) < 3:
            out += f"-{int(parts[2]):02d}"
    return out


def no(text) -> str:
    return "" if text in ("-", "?", None, "") else str(text)


def places(folder: Path) -> tuple[dict, dict]:
    """Code -> country, and code -> full name of an organisation."""
    land, org = {}, {}
    for r in rows(folder, "orgs"):
        name = no(r["ShortEName"]) or no(r["EName"]) or r["Name"]
        if r["Type"].startswith(("CY", "IGO")) or r["Code"].startswith("I-"):
            land.setdefault(r["Code"], re.sub(r", (?:People's )?Republic of$", "", name))
        long = no(r["EName"]) or r["Name"]
        org[r["Code"]] = long if len(long) < 60 else no(r["ShortName"]) or r["Code"]
    return land | SHORT, org


def result(code: str) -> str:
    if code[1:2] == "S":
        return "success" if len(code) == 2 or int(re.sub(r"\D", "", code) or 100) >= 90 else "partly"
    if code[1:2] in ("F", "E", "A"):
        return "partly" if re.search(r"\d", code) else "failure"         # F40: something of use was reached
    return "unknown"


def records(db: sqlite3.Connection, folder: Path) -> str:
    land, org = places(folder)
    own = lambda code: " and ".join(dict.fromkeys(land.get(c, c) for c in code.split("/"))) if no(code) else ""
    who = lambda code: " and ".join(dict.fromkeys(org.get(c, c) for c in code.split("/")[:3])) if no(code) else ""
    site = {}
    for r in rows(folder, "sites"):
        short = no(r["ShortEName"]) or r["ShortName"]
        site[r["Site"]] = (short if len(short) > 4 else r["Name"].split(",")[0][:40], r["StateCode"])
    db.executescript("""create table launch(tag text, day text, year int, rocket text, mission text, country text, agency text, site text, kind text, result text, km int);
        create table craft(name text, also text, day text, year int, country text, owner text, maker text, kg int, use text, program text, tag text, goal text, ended text, fate text, orbit text, note text);
        create table landing(day text, year int, world text, craft text, country text, owner text, how text, result text, place text, lat real, lon real, note text);""")
    agency = {r["Code"]: r["StateCode"] for r in rows(folder, "orgs")}
    out, log = [], {}
    for r in rows(folder, "launch"):
        code, when = r["LaunchCode"], day(r["Launch_Date"])
        kind = {"O": "orbit", "D": "deep space", "S": "suborbital", "A": "suborbital", "R": "suborbital", "T": "suborbital", "Y": "suborbital", "H": "suborbital"}.get(code[:1])
        if not kind or not when:             # tests and use of missiles as weapons are left out
            continue
        names = list({re.sub(r"\W", "", n).lower(): n for n in (no(r["Mission"]), no(r["Flight"])) if n}.values())
        log[r["Launch_Tag"]] = (r["LV_Type"], site.get(r["Launch_Site"], (r["Launch_Site"],))[0])
        first = r["Agency"].split("/")[0]
        far = re.sub(r"\D", "", r["Apogee"])
        out.append((r["Launch_Tag"], when, int(when[:4]), r["LV_Type"], ", ".join(names)[:120], own(agency.get(first, "")) or own(site.get(r["Launch_Site"], ("", ""))[1]), who(r["Agency"]), log[r["Launch_Tag"]][1], kind, result(code), int(far) if far else None))
    db.executemany("insert into launch values(?,?,?,?,?,?,?,?,?,?,?)", out)
    more = {r["JCAT"]: r for n in ("psatcat", "pftocat", "pdeepcat") for r in rows(folder, n)}
    aims: dict[str, str] = {}
    for r in rows(folder, "deepcat"):
        if r["Type"].startswith("P") and no(r["Dest"]):
            aims[r["Piece"]] = WORLD.get(r["Dest"], r["Dest"])
    out, had = [], set()
    for n in ("satcat", "auxcat", "ftocat", "deepcat"):
        for r in rows(folder, n):
            if not r["Type"].startswith("P") or (r["Piece"], r["Name"]) in had or not (when := day(r["LDate"])):
                continue
            had.add((r["Piece"], r["Name"]))
            p = more.get(r["JCAT"], {})
            use = re.split(r"[/?*]", p.get("Category", ""))[0]
            orbit = f"{r['Perigee']} x {r['Apogee']} km, tilt {float(r['Inc']):.1f} degrees" if re.fullmatch(r"-?\d+", r["Perigee"]) and re.fullmatch(r"-?\d+", r["Apogee"]) and no(r["Inc"]) else ""
            fate = "did not reach orbit" if n == "ftocat" else FATE.get(r["Status"].rstrip("?"), "")
            kg = re.sub(r"\D.*", "", r["Mass"])
            out.append((r["Name"], ", ".join(x for x in dict.fromkeys((no(r["PLName"]), no(p.get("Name")), no(r["AltNames"]))) if x and x != r["Name"] and not x.startswith("NAIF"))[:120], when, int(when[:4]), own(r["State"]), who(r["Owner"]), who(r["Manufacturer"]),
                        int(kg) if kg and int(kg) else None, USE.get(use, ""), no(p.get("Program")), r["Launch_Tag"], aims.get(r["Piece"], ""), day(r["DDate"]) if r["Status"] not in ("O", "OX", "EO", "EN", "DSO", "DSA") else "", fate, orbit, no(p.get("Comment"))[:160]))
    db.executemany("insert into craft values(" + ",".join("?" * 16) + ")", out)
    out = []
    for r in rows(folder, "landercat"):
        when, what = day(r["LandDate"]), r["LType"]
        if not when or what in ("C", "R", "AV", "H"):       # heat shields, empty stages, space suits and the like
            continue
        num = lambda x: float(x) if re.fullmatch(r"-?\d+(?:\.\d+)?", x or "") else None
        out.append((when, int(when[:4]), WORLD.get(r["World"], r["World"]), craft(r["Name"]), own(r["State"]), who(r["Owner"]), {"L": "lander", "LP": "lander", "LA": "lander", "RO": "rover", "I": "impact probe", "LI": "lander" if r["Status"][:1] == "L" else "impact probe", "P": "entry probe", "AX": "balloon", "LR": "rover", "O": "orbiter at its end", "LO": "orbiter at its end"}.get(what, what), {"L": "landed", "I": "hit the ground", "R": "burned up"}.get(r["Status"][:1], "unknown"), no(r["LSite"]), num(r["Lat"]), num(r["Lon"]), no(r["Comment"])[:200]))
    db.executemany("insert into landing values(" + ",".join("?" * 12) + ")", out)
    db.executescript("create index launch_day on launch(day); create index craft_name on craft(name collate nocase); create index craft_day on craft(day); create index craft_tag on craft(tag);")
    return max(d for (d,) in db.execute("select day from launch"))


def pieces(text: str) -> list[str]:
    """Pieces of whole sentences. Each begins with the heading it stands under."""
    out, buf, head = [], "", ""
    for line in re.sub(r"^(Facts about .{1,160}?)\. (?=\S)", r"\1: ", text, count=1).split("\n"):
        if line.startswith("## "):
            if len(buf) > LONG * 0.6:
                out.append(buf)
                buf = ""
            head = line[3:]
            buf += ("\n" if buf else "") + f"[{head}]"
            continue
        for s in re.split(r"(?<=[.!?])\s+(?=[A-Z0-9\"'(])", line) if len(line) > 300 else [line]:
            while s:
                part, s = (s, "") if len(s) <= LONG else (s[:LONG].rsplit(" ", 1)[0], s[len(s[:LONG].rsplit(" ", 1)[0]):].strip())
                if len(buf) + len(part) > LONG and buf.strip("[]") != head:
                    out.append(buf)
                    buf = f"[{head}]" if head else ""
                buf += (" " if buf else "") + part
    if len(buf) > 30 and not re.fullmatch(r"(?:\[[^\]]*\]\s*)+", buf):
        out.append(buf)
    return out


def articles(db: sqlite3.Connection, folder: Path) -> str:
    db.executescript("""create table page(id integer primary key, title text, url text, day text);
        create table piece(id integer primary key, page int, text blob);
        create virtual table words using fts5(title, body, content='', tokenize='porter unicode61 remove_diacritics 2', detail=full, columnsize=1);""")
    page = piece = 0
    newest = ""
    had = set()
    for f in sorted(folder.glob("*.jsonl")):
        for line in f.read_bytes().splitlines():             # bytes: a text may hold other signs that count as line ends
            title, url, changed, text = json.loads(line)
            if title in had or title.endswith("(disambiguation)") or re.search(r"\b(?:may|can) (?:also )?refer to\b", text[:400]):
                continue
            had.add(title)
            newest, page = max(newest, changed), page + 1
            db.execute("insert into page values(?,?,?,?)", (page, title, url.replace("https://en.wikipedia.org/wiki/", ""), changed))
            for p in pieces(text):
                piece += 1
                db.execute("insert into piece values(?,?,?)", (piece, page, zlib.compress(p.encode(), 9)))
                db.execute("insert into words(rowid, title, body) values(?,?,?)", (piece, title, p))
    db.execute("create index page_title on page(title collate nocase)")
    db.execute("insert into words(words) values('optimize')")
    print(page, "articles,", piece, "pieces")
    return newest


def main() -> None:
    texts, gcat, target = map(Path, sys.argv[1:4])
    target.unlink(missing_ok=True)
    db = sqlite3.connect(target)
    db.executescript("pragma journal_mode=off; pragma synchronous=off; pragma page_size=8192;")
    last = records(db, gcat)
    newest = articles(db, texts) if list(texts.glob("*.jsonl")) else ""
    db.execute("create table about(what text primary key, value text)")
    db.executemany("insert into about values(?,?)", [("form", "1"), ("built", date.today().isoformat()), ("articles", newest), ("records", last),
        ("credit", "Articles: English Wikipedia, by its authors, CC BY-SA 4.0 (creativecommons.org/licenses/by-sa/4.0), shortened to plain text in pieces. Launches, spacecraft and landings: data from GCAT (J. McDowell, planet4589.org/space/gcat), CC BY 4.0, chosen and shortened.")])
    db.commit()
    db.execute("vacuum")
    for t in ("launch", "craft", "landing"):
        print(t, db.execute(f"select count(*) from {t}").fetchone()[0])
    print(round(target.stat().st_size / 1e6), "MB, records to", last, "articles to", newest)


if __name__ == "__main__":
    main()
