"""Build media/apod/index.json for the Studio's APOD gallery.

Re-run after apod_sync.py -> apod_link.py -> apod_thumbs.py. Reads:
  tools/_apod/apod.parquet       APOD metadata 1995-06-16 .. 2026-04-26 (HF mirror, CC-BY-4.0)
  tools/_apod/new_days.json      metadata for later days (and the 2011+ gap), from apod_sync.py
  tools/_apod/download_log.csv   which file apod_sync.py saved for which day
  tools/_apod/files.csv          pixel sizes (apod_inventory.py); Pillow fills any gaps
  data/v2_cards/cards.json + web/packs/voiceover/en.json   object names for the links
Writes:
  media/apod/index.json          { days: [...], unsorted: [...], byObject: {cardId: [dates]} }
  media/apod/text/YYYY.json      { date: explanation } when index.json would pass ~6 MB
"""
import csv, json, os, re, sys, time
from collections import defaultdict

import pyarrow.parquet as pq

STUDIO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.path.join(STUDIO, "tools", "_apod")
OUT = os.path.join(STUDIO, "media", "apod")
IMAGES = os.path.join(OUT, "images")
THUMBS = os.path.join(OUT, "thumbs")
SPLIT_AT = 6 * 1024 * 1024


def bn(u):
    return u.split("?")[0].rstrip("/").split("/")[-1] if u else None


def stem(n):
    return os.path.splitext(n)[0].lower()


def clean(n):
    return re.sub(r"\s*\(\d\)(\.[A-Za-z0-9]+)$", r"\1", n)


# ── metadata ───────────────────────────────────────────────────────────────
def load_meta():
    meta = {}
    for r in pq.read_table(os.path.join(WORK, "apod.parquet")).to_pylist():
        d = str(r["date"])[:10]
        meta[d] = {k: r.get(k) for k in ("title", "explanation", "copyright", "url", "hdurl", "media_type")}
    nd = os.path.join(WORK, "new_days.json")
    if os.path.exists(nd):
        for r in json.load(open(nd, encoding="utf-8")):
            m = meta.setdefault(r["date"], {})
            for k in ("title", "explanation", "copyright", "url", "hdurl", "media_type"):
                if r.get(k) or k not in m:
                    m[k] = r.get(k) or m.get(k)
    return meta


def load_sizes():
    sizes = {}
    p = os.path.join(WORK, "files.csv")
    if os.path.exists(p):
        for r in csv.DictReader(open(p, encoding="utf-8")):
            try:
                sizes[r["name"]] = (int(r["width"]), int(r["height"]))
            except (ValueError, TypeError):
                pass
    return sizes


# ── object names ───────────────────────────────────────────────────────────
WEAK = {"sun", "moon", "earth", "css", "hdf"}          # title matches only
EXTRA = {
    "dso/sgr_a_star": ["Sagittarius A*", "Sgr A*"], "dso/v838_mon": ["V838 Monocerotis"],
    "dso/lmc": ["LMC"], "dso/smc": ["SMC"], "dso/t_crb": ["T CrB"], "dso/hdf": ["HDF"],
    "solar/halley": ["Halley", "Comet Halley", "Halley's Comet", "Comet Halley's"],
    "satellite/25544": ["ISS", "International Space Station"], "satellite/48274": ["Tiangong"],
    "dso/omega_centauri": ["Omega Centauri", "NGC 5139"], "dso/n47_tucanae": ["47 Tuc", "NGC 104"],
}


def aliases_for(card, vo_title):
    cid, name = card["id"], card["name"]
    out = {name, vo_title} - {None, ""}
    for n in list(out):
        m = re.match(r"^(.*?)\s*\(([^)]+)\)$", n)            # "International Space Station (ISS)"
        if m:
            out |= {m.group(1), m.group(2)}
        m = re.match(r"^\d+\s+([A-Z].+)$", n)                  # "4 Vesta" -> "Vesta"
        if m:
            out.add(m.group(1))
        if n.endswith(" Globular Cluster"):
            out.add(n[: -len(" Globular Cluster")])
    m = re.match(r"^dso/m(\d+)$", cid)
    if m:
        out |= {f"M{m.group(1)}", f"M {m.group(1)}", f"Messier {m.group(1)}"}
    m = re.match(r"^dso/(ngc|ic)_?(\d+)$", cid)
    if m:
        out.add(f"{m.group(1).upper()} {m.group(2)}")
    for src in (card.get("nasaImageQuery") or "", card.get("subtitle") or ""):
        for cat, num in re.findall(r"\b(NGC|IC)\s?(\d{1,4})\b", src):
            out.add(f"{cat} {num}")
    if card.get("category") == "Meteor shower":                # "Geminids" -> "Geminid"
        out |= {n[:-1] for n in out if n.endswith("ids")}
    out |= set(EXTRA.get(cid, []))
    final = set()
    for a in out:
        a = a.strip()
        if len(a) < 2:
            continue
        final.add(a)
        m = re.match(r"^(NGC|IC|M)\s(\d+)$", a)                # catalogue numbers with or without the space
        if m:
            final.add(m.group(1) + m.group(2))
    return final


def build_matchers():
    cards = json.load(open(os.path.join(STUDIO, "data", "v2_cards", "cards.json"), encoding="utf-8"))["cards"]
    vo = {}
    p = os.path.join(STUDIO, "web", "packs", "voiceover", "en.json")
    if os.path.exists(p):
        vo = {k: v.get("title") for k, v in json.load(open(p, encoding="utf-8")).get("entries", {}).items()}
    rules = []   # (alias, cardId, kind) kind: strong | weak | constellation
    for c in cards:
        kind = "constellation" if c["category"] == "Constellation" else "strong"
        for a in aliases_for(c, vo.get(c["id"])):
            k = "weak" if a.lower() in WEAK else kind
            rules.append((a, c["id"], k))
    # One alternation, longest alias first: at each position the regex takes the longest name,
    # so "Orion Nebula" wins over "Orion" and "Andromeda Galaxy" over "Andromeda".
    by_key = defaultdict(list)
    for a, cid, k in rules:
        key = re.sub(r"\s+", " ", a.lower())
        if (cid, k) not in by_key[key]:
            by_key[key].append((cid, k))
    keys = sorted(by_key, key=len, reverse=True)
    big = re.compile(r"(?<![\w*])(?:" + "|".join(re.escape(k).replace(r"\ ", r"\s+") for k in keys) + r")(?![\w*])", re.I)
    return (big, by_key), {c["id"]: c["name"] for c in cards}


def find_objects(title, text, compiled):
    """Card ids for a day: title matches first, then strong explanation matches."""
    big, by_key = compiled
    found = []
    def scan(s, in_title):
        out = []
        for m in big.finditer(s or ""):
            key = re.sub(r"\s+", " ", m.group(0).lower())
            for cid, kind in by_key.get(key, ()):
                if not in_title:
                    if kind == "weak":
                        continue
                    if kind == "constellation":   # only "constellation X", "constellation of X", "X constellation"
                        before, after = s[max(0, m.start() - 30):m.start()].lower(), s[m.end():m.end() + 16].lower()
                        if not (re.search(r"constellations?\s+(?:of\s+)?(?:the\s+)?$", before) or re.match(r"\s+constellation", after)):
                            continue
                out.append(cid)
        return out
    in_text = scan(text, False)
    # Planets and moons come up in passing in many explanations: from the text alone they need
    # two mentions. Everything else (Messier, NGC, named nebulae, comets...) needs one.
    counts = defaultdict(int)
    for cid in in_text:
        counts[cid] += 1
    for cid in scan(title, True) + [c for c in in_text if counts[c] >= 2 or not c.startswith(("solar/", "moon/"))]:
        if cid not in found:
            found.append(cid)
    return found


# ── build ──────────────────────────────────────────────────────────────────
def main():
    t0 = time.time()
    meta = load_meta()
    sizes = load_sizes()
    files = {e.name: e.stat().st_size for e in os.scandir(IMAGES) if e.is_file()}
    thumbs = {n[:-4] for n in os.listdir(THUMBS)} if os.path.isdir(THUMBS) else set()

    by_base = defaultdict(set)              # lower basename -> dates
    for d, m in meta.items():
        for k in ("url", "hdurl"):
            b = bn(m.get(k))
            if b:
                by_base[b.lower()].add(d)
    logged = defaultdict(set)               # lower file -> dates (apod_sync fallbacks)
    lp = os.path.join(WORK, "download_log.csv")
    if os.path.exists(lp):
        for r in csv.DictReader(open(lp, encoding="utf-8")):
            if r["bytes"] not in ("", "0") and r["file"]:
                logged[r["file"].lower()].add(r["date"])

    day_files = defaultdict(dict)           # date -> {name: role}
    leftover = []
    for name in files:
        key = clean(name).lower()
        dates = by_base.get(key) or logged.get(name.lower())
        if not dates:
            leftover.append(name); continue
        for d in dates:
            m = meta[d]
            hd, sm = (bn(m.get("hdurl")) or "").lower(), (bn(m.get("url")) or "").lower()
            if key == hd or (key == sm and not hd):
                role = "hd"
            elif key == sm:
                role = "small"
            elif name.lower() in logged:
                role = "hd"                 # the largest copy NASA still has
            else:
                role = "variant"
            if key != name.lower():
                role = "variant"            # "(1)" copies
            day_files[d][name] = role

    # attach labels / annotated copies to the day whose file stem they extend
    stems = sorted(((stem(n), d) for d, fs in day_files.items() for n in fs), key=lambda x: -len(x[0]))
    unsorted = []
    for name in leftover:
        s = stem(clean(name))
        hit = next((d for st, d in stems if len(st) >= 5 and s != st and s.startswith(st)), None)
        if hit:
            day_files[hit][name] = "variant"
        else:
            unsorted.append(name)

    compiled, names = build_matchers()
    rank = {"hd": 0, "small": 1, "variant": 2}
    days, text_by_year, by_object = [], defaultdict(dict), defaultdict(list)

    def file_entry(n, role):
        w, h = sizes.get(n, (0, 0))
        e = {"name": n, "w": w, "h": h, "bytes": files[n], "role": role}
        if n not in thumbs:
            e["thumb"] = False
        return e

    for d in sorted(day_files):
        m = meta[d]
        fl = sorted((file_entry(n, r) for n, r in day_files[d].items()),
                    key=lambda e: (rank[e["role"]], -(e["w"] * e["h"]), -e["bytes"]))
        objs = find_objects(re.split(r"[\r\n]", m.get("title") or "")[0], re.split(r"Tomorrow.s picture:", m.get("explanation") or "")[0], compiled)
        ymd = d[2:4] + d[5:7] + d[8:10]
        title = re.split(r"[\r\n]|\s+(?:Image\s+)?Credit\b", (m.get("title") or "").strip())[0].strip()
        entry = {"date": d, "title": re.sub(r"\s+", " ", title), "credit": re.sub(r"\s+", " ", (m.get("copyright") or "")).strip(),
                 "media_type": m.get("media_type") or "image", "page": f"https://apod.nasa.gov/apod/ap{ymd}.html", "files": fl}
        if objs:
            entry["objects"] = objs
            for o in objs:
                by_object[o].append(d)
        exp = re.split(r"\s*Tomorrow.s picture:", (m.get("explanation") or "").strip())[0].strip()
        entry["explanation"] = exp
        text_by_year[d[:4]][d] = exp
        days.append(entry)

    index = {"schema": 1, "generated": time.strftime("%Y-%m-%d"), "source": "NASA APOD (apod.nasa.gov); metadata via HF juliensimon/nasa-apod (CC-BY-4.0) and science.nasa.gov",
             "imageBase": "/media/apod/images/", "thumbBase": "/media/apod/thumbs/", "textBase": None,
             "days": days, "unsorted": [file_entry(n, "variant") for n in sorted(unsorted, key=str.lower)],
             "byObject": dict(sorted(by_object.items())),
             "objectNames": {cid: names.get(cid, cid) for cid in sorted(by_object)}}
    dump = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":"))
    blob = dump(index)
    if len(blob.encode("utf-8")) > SPLIT_AT:
        os.makedirs(os.path.join(OUT, "text"), exist_ok=True)
        for y, t in text_by_year.items():
            with open(os.path.join(OUT, "text", f"{y}.json"), "w", encoding="utf-8") as fh:
                fh.write(dump(t))
        for e in days:
            e.pop("explanation", None)
        index["textBase"] = "/media/apod/text/"
        index["textYears"] = sorted(text_by_year)
        blob = dump(index)
    tmp = os.path.join(OUT, "index.json.tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(blob)
    os.replace(tmp, os.path.join(OUT, "index.json"))

    nfiles = sum(len(e["files"]) for e in days)
    print(f"days {len(days)} · files on days {nfiles} · unsorted {len(unsorted)} · object-linked days "
          f"{sum(1 for e in days if e.get('objects'))} · objects {len(by_object)} · index {len(blob)/1e6:.2f} MB "
          f"({'text split' if index['textBase'] else 'text inline'}) · {time.time()-t0:.1f}s")
    top = sorted(by_object.items(), key=lambda kv: -len(kv[1]))[:20]
    print("top objects:", ", ".join(f"{k} {len(v)}" for k, v in top))
    if "--sample" in sys.argv:
        for e in days[:: max(1, len(days) // 15)]:
            print(e["date"], e["title"][:50], "->", e.get("objects"))


if __name__ == "__main__":
    main()
