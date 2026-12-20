"""Bring media/apod/images up to date with NASA APOD (hi-res only).

Adds files only: never deletes, renames or overwrites anything in the folder.
Resume-safe: re-running skips files that already exist.

  python apod_sync.py            # plan + metadata + downloads
  python apod_sync.py --plan     # match + metadata only, no image downloads
  python apod_sync.py --new      # daily mode: fetch only days after new_days.json, no hi-res upgrades
                                 # (what tools/update.py runs for the "apod" source)
"""
import calendar, csv, html, json, os, re, shutil, sys, time
from datetime import date, datetime, timedelta

import pyarrow.parquet as pq
import requests

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.join(HERE, "_apod")
# Archive: the Studio's own media/apod/images (everything lives inside the Studio folder).
# APOD_ARCHIVE overrides it, e.g. to fill an outside wallpaper folder instead.
_STUDIO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEST = os.environ.get("APOD_ARCHIVE") or os.path.join(_STUDIO, "media", "apod", "images")
TODAY = date.today()
FLOOR = 15 * 1024**3
PAUSE = 0.4
ASSET = "https://assets.science.nasa.gov/content/dam/science/cds/apod/apod/"
UA = {"User-Agent": "apod-archive-sync/1.0 (personal wallpaper archive)"}
S = requests.Session(); S.headers.update(UA)
LOG = os.path.join(WORK, "download_log.csv")
DONE = set()   # files this tool already logged as downloaded (quiet on resume)
if os.path.exists(LOG):
    DONE = {r["file"].lower() for r in csv.DictReader(open(LOG, encoding="utf-8")) if r["bytes"] not in ("", "0")}


def bn(u):
    return u.split("?")[0].rstrip("/").split("/")[-1] if u else None


def norm(name):
    return re.sub(r"\s*\(1\)(\.[A-Za-z]+)$", r"\1", name).lower()


def free():
    return shutil.disk_usage(DEST).free


def log(d, f, b, st):
    if st == "exists" and (f or "").lower() in DONE:
        return
    new = not os.path.exists(LOG)
    with open(LOG, "a", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        if new:
            w.writerow(["date", "file", "bytes", "status"])
        w.writerow([d, f, b, st])


def get(url, **kw):
    for i in range(4):
        try:
            r = S.get(url, timeout=60, **kw)
            if r.status_code in (429, 500, 502, 503, 504):
                raise requests.RequestException(f"HTTP {r.status_code}")
            return r
        except requests.RequestException:
            if i == 3:
                raise
            time.sleep(5 * (i + 1))


def asset_url(d, hd):
    """science.nasa.gov copy of an apod.nasa.gov/apod/image/YYMM/name URL."""
    m = re.search(r"/image/(\d\d)(\d\d)/", hd or "")
    if m:
        y = int(m.group(1)); y += 1900 if y > 90 else 2000
        mo = int(m.group(2))
    else:
        y, mo = int(d[:4]), int(d[5:7])
    return f"{ASSET}{y}/{calendar.month_name[mo].lower()}/{bn(hd)}"


def strip(h):
    h = re.sub(r"<br\s*/?>", "\n", h or "")
    h = re.sub(r"<[^>]+>", "", h)
    h = html.unescape(h)
    return re.sub(r"[ \t\r\f\v]+", " ", re.sub(r"\n\s*\n+", "\n\n", h)).strip()


def parse_page(text):
    """Works on a full day page or on the REST API's content.rendered."""
    out = {}
    m = re.search(r"Explanation:\s*(?:</strong>|</b>)?(.*?)</p>", text, re.S)
    exp = strip(m.group(1)) if m else None
    if exp:
        exp = re.split(r"\n*\s*Tomorrow.s picture:", exp)[0].strip()
    out["explanation"] = exp
    m = re.search(r">\s*Credit\s*</th>\s*<td[^>]*>(.*?)</td>", text, re.S) or \
        re.search(r"((?:Image|Video|Illustration)[^<]{0,40}Credit.*?)</(?:p|td|div)>", text, re.S)
    out["copyright"] = strip(m.group(1)) if m else None
    m = re.search(r'<a href="(https://assets\.science\.nasa\.gov/content/dam/science/cds/apod/[^"]+)"[^>]*>\s*<img', text)
    hd = html.unescape(m.group(1)).split("/jcr:content")[0] if m else None
    paths = [p.split("/jcr:content")[0] for p in re.findall(
        r"assets\.science\.nasa\.gov/(?:dynamicimage/assets|content/dam)/science/cds/apod/apod/([^\"?' )<]+)", text)]
    imgs = [p for p in paths if re.search(r"\.(jpe?g|png|gif|tiff?|webp)$", p, re.I)]
    out["url"] = ASSET + imgs[0] if imgs else (hd or None)   # first image = "Original" tab
    out["hdurl"] = hd if hd and re.search(r"\.(jpe?g|png|gif|tiff?|webp)$", hd, re.I) else None
    m = re.search(r'<iframe[^>]+src="([^"]*(?:youtube|vimeo)[^"]*)"', text)
    vids = [p for p in paths if re.search(r"\.(mp4|mov|webm)$", p, re.I)]
    out["video"] = html.unescape(m.group(1)) if m else (ASSET + vids[0] if vids else None)
    return out


def head_len(u):
    try:
        r = S.head(u, timeout=30, allow_redirects=True)
        if r.status_code == 200 and "text/html" not in r.headers.get("content-type", ""):
            return int(r.headers.get("content-length") or 0) or -1
    except requests.RequestException:
        pass
    return None


def download(d, url, name, have, status_ok="ok"):
    """Fetch url into DEST/name unless that name exists. Returns bytes added."""
    if not name or norm(name) in have:
        log(d, name, 0, "exists"); return 0
    if free() < FLOOR + 200 * 1024**2:
        raise SystemExit(f"STOP: D: free space under floor ({free()/1024**3:.2f} GB)")
    tmp = os.path.join(WORK, "_partial.tmp")
    try:
        r = get(url, stream=True)
    except requests.RequestException as e:
        print(f"{d} {name} network error: {type(e).__name__}", flush=True)
        return None
    if r.status_code != 200 or "text/html" in r.headers.get("content-type", ""):
        r.close(); return None
    size = int(r.headers.get("content-length") or 0)
    if size and free() - size < FLOOR:
        r.close(); raise SystemExit(f"STOP: {name} ({size} B) would drop D: under 15 GB")
    n = 0
    try:
        with open(tmp, "wb") as fh:
            for chunk in r.iter_content(1 << 20):
                fh.write(chunk); n += len(chunk)
    except requests.RequestException as e:
        print(f"{d} {name} transfer error: {type(e).__name__}", flush=True)
        os.remove(tmp); return None
    final = os.path.join(DEST, name)
    if os.path.exists(final):        # never overwrite
        os.remove(tmp); log(d, name, 0, "exists"); return 0
    os.rename(tmp, final)
    have.add(norm(name))
    log(d, name, n, status_ok)
    print(f"{d} {name} {n/1e6:.1f} MB [{status_ok}]  free {free()/1024**3:.1f} GB", flush=True)
    return n


def fetch_hd(d, hd, small, have):
    """Try the migrated hi-res copy; fall back to the largest image on the day page."""
    name = bn(hd)
    if norm(name) in have:
        log(d, name, 0, "exists"); return 0
    got = download(d, asset_url(d, hd), name, have)
    time.sleep(PAUSE)
    if got is not None:
        return got
    # fallback: day page
    yymmdd = d[2:4] + d[5:7] + d[8:10]
    try:
        r = get(f"https://apod.nasa.gov/apod/ap{yymmdd}.html")
    except requests.RequestException:
        log(d, name, 0, "failed:page_error"); return 0
    time.sleep(PAUSE)
    if r.status_code != 200 or "image-article" not in r.url:
        log(d, name, 0, "failed:no_page"); return 0
    p = parse_page(r.text)
    cand = p["hdurl"] or p["url"]
    if not cand:
        log(d, name, 0, "failed:no_image"); return 0
    cname = bn(cand)
    st = "ok" if cname.lower() == name.lower() else "fallback_largest_available"
    if small and cname.lower() == bn(small).lower() and norm(cname) in have:
        log(d, name, 0, "hires_not_on_server"); return 0
    got = download(d, cand, cname, have, st)
    time.sleep(PAUSE)
    if got is None:
        log(d, cname, 0, "failed:http"); return 0
    return got


def fetch_posts(after):
    """APOD day metadata from science.nasa.gov for days after `after` (YYYY-MM-DD) up to TODAY."""
    page, posts = 1, []
    while True:
        r = get("https://science.nasa.gov/wp-json/wp/v2/image-article",
                params={"after": f"{after}T23:59:59", "before": f"{TODAY}T23:59:59", "per_page": 100,
                        "page": page, "search": "APOD", "_fields": "date,slug,link,title,content"})
        time.sleep(PAUSE)
        if r.status_code != 200:
            break
        js = r.json()
        posts += [p for p in js if re.match(r"apod-\d{4}-", p["slug"])]
        if len(js) < 100:
            break
        page += 1
    posts.sort(key=lambda p: p["date"])
    out = []
    for p in posts:
        x = parse_page(p["content"]["rendered"])
        title = html.unescape(p["title"]["rendered"])
        title = re.sub(r"^APOD:\s*\d{4} \w+ \d+\s*[:–-]\s*", "", title)
        mt = "video" if x.get("video") and not x.get("hdurl") else ("image" if x.get("url") else "other")
        out.append({"date": p["date"][:10], "title": title, "explanation": x.get("explanation"),
                    "copyright": x.get("copyright"), "url": x.get("video") or x.get("url"),
                    "hdurl": x.get("hdurl"), "media_type": mt, "source": p["link"]})
        print("meta", p["date"][:10], mt, title, flush=True)
    return out


def main_new():
    """Daily mode: append days newer than new_days.json and download just those (never upgrades)."""
    nd_path = os.path.join(WORK, "new_days.json")
    new_days = json.load(open(nd_path, encoding="utf-8")) if os.path.exists(nd_path) else []
    last = max(d["date"] for d in new_days) if new_days else "2026-04-26"
    have_dates = {d["date"] for d in new_days}
    fresh = [d for d in fetch_posts(last) if d["date"] not in have_dates]
    print(f"new APOD days after {last}: {len(fresh)}", flush=True)
    if not fresh:
        return
    new_days += fresh
    tmp = nd_path + ".tmp"
    json.dump(new_days, open(tmp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    os.replace(tmp, nd_path)
    have = {norm(f) for f in os.listdir(DEST)}
    nfiles = 0
    for d in fresh:
        if d["media_type"] != "image":
            continue
        hd = d.get("hdurl") or d.get("url")
        if not hd:
            log(d["date"], "", 0, "failed:no_url"); continue
        if "apod.nasa.gov/apod/image/" in hd:
            got = fetch_hd(d["date"], hd, d.get("url"), have)
        else:
            got = download(d["date"], hd, bn(hd), have, "ok" if d.get("hdurl") else "largest_available")
            time.sleep(PAUSE)
            if got is None:
                log(d["date"], bn(hd), 0, "failed:http"); got = 0
        nfiles += bool(got)
    print(f"NEW done: {nfiles} files", flush=True)


def main(plan_only):
    t = pq.read_table(os.path.join(WORK, "apod.parquet")).to_pylist()
    for r in t:
        r["date"] = str(r["date"])[:10]
    idx = {}
    for r in t:
        for k in ("url", "hdurl"):
            b = bn(r.get(k))
            if b:
                idx.setdefault(b.lower(), set()).add(r["date"])
    have = {norm(f) for f in os.listdir(DEST)}
    rows = list(csv.DictReader(open(os.path.join(WORK, "files.csv"), encoding="utf-8")))
    matched = {}
    unmatched = []
    for row in rows:
        k = norm(row["name"])
        if k in idx:
            for d in idx[k]:
                matched.setdefault(d, []).append(row["name"])
        else:
            unmatched.append(row["name"])
    dates = sorted(matched)
    raw_newest = dates[-1]
    # where the folder actually stops: newest matched day with >=50% of the prior 30 days matched
    ds = set(dates)
    stop = max(d for d in dates if sum(
        (datetime.fromisoformat(d) - timedelta(days=i)).date().isoformat() in ds for i in range(30)) >= 15)
    print(f"files {len(rows)}  matched {len(rows)-len(unmatched)}  unmatched {len(unmatched)}")
    print(f"newest matched date (raw) {raw_newest}; folder's continuous run ends {stop}")

    # ---- new days metadata
    nd_path = os.path.join(WORK, "new_days.json")
    if os.path.exists(nd_path):
        new_days = json.load(open(nd_path, encoding="utf-8"))
    else:
        new_days = []
        for r in t:
            if r["date"] > stop:
                new_days.append({k: r.get(k) for k in ("date", "title", "explanation", "copyright", "url", "hdurl", "media_type")}
                                | {"source": "hf-parquet"})
        last = max(r["date"] for r in t)
        new_days += fetch_posts(last)
        json.dump(new_days, open(nd_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"new days {len(new_days)}: {new_days[0]['date']} .. {new_days[-1]['date']}  "
          f"(image {sum(d['media_type']=='image' for d in new_days)})")

    # ---- upgrade candidates (older matched days with only the small file)
    ups = []
    for r in t:
        if r["date"] in matched and r["date"] <= stop and r.get("hdurl") and r.get("url") and r["media_type"] == "image":
            u, h = bn(r["url"]), bn(r["hdurl"])
            if u.lower() != h.lower() and norm(u) in have and norm(h) not in have:
                ups.append(r)
    print(f"hi-res upgrade candidates: {len(ups)}")
    if plan_only:
        return

    added = 0; nfiles = 0
    try:
        for d in new_days:
            if d["media_type"] != "image":
                continue
            hd = d.get("hdurl") or d.get("url")
            if not hd:
                log(d["date"], "", 0, "failed:no_url"); continue
            if "apod.nasa.gov/apod/image/" in hd:
                got = fetch_hd(d["date"], hd, d.get("url"), have)
            else:
                got = download(d["date"], hd, bn(hd), have,
                               "ok" if d.get("hdurl") else "largest_available"); time.sleep(PAUSE)
                if got is None:
                    log(d["date"], bn(hd), 0, "failed:http"); got = 0
            if got:
                added += got; nfiles += 1
        print(f"PHASE new-days done: {nfiles} files, {added/1024**3:.2f} GB", flush=True)
        up_n = 0
        for r in ups:
            got = fetch_hd(r["date"], r["hdurl"], r["url"], have)
            if got:
                added += got; up_n += 1
        print(f"PHASE upgrades done: {up_n} files", flush=True)
    finally:
        print(f"TOTAL added {added/1024**3:.2f} GB; free {free()/1024**3:.2f} GB", flush=True)


if __name__ == "__main__":
    if "--new" in sys.argv:
        main_new()
    else:
        main("--plan" in sys.argv)
