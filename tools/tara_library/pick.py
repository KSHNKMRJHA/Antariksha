#!/usr/bin/env python3
"""Step 1 of Tara's library: the articles about space from one file of Wikipedia.

    python pick.py <file.parquet> <out.jsonl> [titles.json [often.json]]

The files are enwiki/data/*.parquet of huggingface.co/datasets/wikimedia/structured-wikipedia (CC BY-SA 4.0). Needs
pyarrow. titles.json: a list of titles that are wanted in any case. Every other article is taken when its first part is
full of words about space. One line for each article: [title, address, day of the last change, text with one piece in
each line, a piece beginning with "## " being a heading].
"""
import json
import re
import sys

import pyarrow.parquet as pq

WORDS = re.compile(r"\b(?:spacecraft|satellites?|orbit(?:s|al|ed|ing)?|astronom\w+|astrophysic\w+|galax\w+|telescopes?|launch vehicles?|launch (?:pad|site|complex)s?|rockets?|asteroids?|comets?|nebula\w*|supernova\w*|NASA|ISRO|ESA|JAXA|CNSA|CNES|Roscosmos|cosmonauts?|taikonauts?|astronauts?|"
                   r"spaceflight|space stations?|space agency|space program(?:me)?|lunar|Mars|Jupiter|Saturn|Venus|Uranus|Neptune|Pluto|Kepler|Hubble|Soyuz|Apollo|constellation|light-years?|parsecs?|magnitude|redshift|cosmolog\w*|exoplanets?|pulsars?|quasars?|"
                   r"black holes?|solar system|Solar System|planetary|observatory|meteorites?|meteoroids?|sounding rocket|aphelion|perihelion|stellar|star)\b")
LEFT_OUT = re.compile(r"^(?:References?|External links|See also|Further reading|Notes?|Bibliography|Citations|Sources|Footnotes|Gallery|Explanatory notes|Works cited|Literature)$", re.I)
LISTS = re.compile(r"^(?:List of|Timeline of|Comparison of|\d{4} in (?:spaceflight|space)|.* (?:launch(?:es)? (?:history|manifest)|program(?:me)?)$)|satellites|spaceflight", re.I)
NO_FIELD = re.compile(r"image|logo|insignia|website|caption|map|coordinates of", re.I)


def plain(text) -> str:
    return " ".join(re.sub(r"\[\d+\]|\[citation needed\]", "", str(text or "")).split())


def walk(parts, out: list[str]) -> None:
    for p in parts or []:
        kind, name = p.get("type"), plain(p.get("name"))
        if kind == "section":
            if LEFT_OUT.match(name):
                continue
            if name and name != "Abstract":
                out.append(f"## {name}")
        elif kind in ("paragraph", "list_item") and (value := plain(p.get("value"))):
            out.append(value)
        elif kind == "field" and name and (value := plain(p.get("value"))) and not NO_FIELD.search(name):
            out.append(f"{name}: {value}")
        walk(p.get("has_parts"), out)


def box(raw: str, title: str) -> str:
    """The table of facts beside an article, as one line."""
    out: list[str] = []
    try:
        walk(json.loads(raw), out)
    except (ValueError, AttributeError, TypeError):
        return ""
    facts = [o for o in out if not o.startswith("## ") and len(o) < 260]
    return f"Facts about {title}. " + "; ".join(facts) if facts else ""


def tables(raw: str) -> list[str]:
    """Each row of a table as "column: value"."""
    out = []
    try:
        for t in json.loads(raw):
            heads = [plain(c.get("value")) for row in (t.get("headers") or [])[-1:] for c in row]
            for row in t.get("rows") or []:
                cells = [plain(c.get("value")) for c in row]
                line = "; ".join(f"{h}: {c}" if h else c for h, c in zip(heads + [""] * len(cells), cells) if c)
                if len(line) > 12:
                    out.append(line[:700])
    except (ValueError, AttributeError, TypeError):
        pass
    return out[:1500]


def main() -> None:
    source, target = sys.argv[1:3]
    wanted = set(json.load(open(sys.argv[3], encoding="utf-8"))) if len(sys.argv) > 3 else set()
    often = set(json.load(open(sys.argv[4], encoding="utf-8"))) if len(sys.argv) > 4 else set()
    taken = 0
    with open(target, "w", encoding="utf-8") as out:
        for b in pq.ParquetFile(source).iter_batches(1000, columns=["name", "url", "date_modified", "sections", "infoboxes", "tables"]):
            rows = b.to_pydict()
            for name, url, day, sections, facts, rows_of in zip(*(rows[k] for k in ("name", "url", "date_modified", "sections", "infoboxes", "tables"))):
                sure = name in wanted
                if not name or not sections or not sure and len(WORDS.findall(sections[:30000])) < 5:
                    continue
                text: list[str] = []
                try:
                    walk(json.loads(sections), text)
                except ValueError:
                    continue
                first = "\n".join(text)[:6000]
                found = WORDS.findall(first)
                if not sure and not (len(found) >= 4 and len(set(found)) >= 3 and len(found) / max(first.count(" "), 30) > 0.011):
                    if name not in often:
                        continue
                    whole = "\n".join(text)
                    found = WORDS.findall(whole)
                    if not (len(found) >= 12 and len(set(found)) >= 4 and len(found) / max(whole.count(" "), 1) > 0.004):
                        continue
                if first.count(" ") < 12 and not facts:
                    continue
                if rows_of and LISTS.search(name) and (lines := tables(rows_of)):
                    text += ["## In tables", *lines]
                if facts and (line := box(facts, name)):
                    text.insert(0, line)
                out.write(json.dumps([name, url, str(day)[:10], "\n".join(text)], ensure_ascii=False) + "\n")
                taken += 1
    print(source.rsplit("/", 1)[-1], taken, flush=True)


if __name__ == "__main__":
    main()
