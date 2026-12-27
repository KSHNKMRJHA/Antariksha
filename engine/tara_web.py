"""Looking things up on the web for Tara. No key and no account: Wikipedia for knowledge, Spaceflight News for what is
new. Only the search words leave this PC, and only while "Look things up on the web" is on in Settings.
"""
from __future__ import annotations

import html
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request

WIKI, NEWS = "https://en.wikipedia.org/w/api.php", "https://api.spaceflightnewsapi.net/v4/articles/"
HOSTS = ("https://en.wikipedia.org/", "https://api.spaceflightnewsapi.net/")
UA = {"User-Agent": "Antariksha-Studio"}
COMMON = re.compile(r"^(?:20\d\d|\d{1,2}|latest|newest|recent|new|news|today|update[sd]?|headlines?|about|the|of|in|from|on|january|february|march|april|may|june|july|august|september|october|november|december)$", re.I)
DATES = re.compile(r"^(?:202\d|latest|current|currently|now|today|january|february|march|april|may|june|july|august|september|october|november|december)$", re.I)
MOST = 2 * 1024 * 1024


class _Stay(urllib.request.HTTPRedirectHandler):
    """A moved address may only lead to one of the two hosts."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return super().redirect_request(req, fp, code, msg, headers, newurl) if newurl.startswith(HOSTS) else None


def _get(address: str, **query) -> dict:
    request = urllib.request.Request(f"{address}?{urllib.parse.urlencode(query)}", headers=UA)
    for again in (True, False):
        try:
            with urllib.request.build_opener(_Stay()).open(request, timeout=9) as r:
                return json.loads(r.read(MOST))
        except urllib.error.HTTPError as exc:       # "too many": waits as long as the site asks for, once
            wait = exc.headers.get("Retry-After", "")
            if not (again and exc.code == 429 and wait.isdigit() and int(wait) <= 8):
                raise
            time.sleep(int(wait) + 0.5)
    return {}


def _plain(text, most: int) -> str:
    text = " ".join(html.unescape(re.sub(r"<[^>]*>", "", str(text or ""))).split())
    return text if len(text) <= most else text[:most].rsplit(" ", 1)[0] + " …"


def _wiki(words: str) -> list[dict]:
    words = " ".join(w for w in words.split() if not DATES.match(w)) or words       # an article isn't found by today's date
    found = _get(WIKI, action="query", list="search", srsearch=words, srlimit=3, srprop="snippet", format="json", formatversion=2)["query"]["search"]
    if not found:
        return []
    pages = _get(WIKI, action="query", titles="|".join(f["title"] for f in found), prop="extracts|info", inprop="url", exintro=1, explaintext=1, exlimit="max",
                 redirects=1, format="json", formatversion=2)["query"]["pages"]
    by_title = {p["title"]: p for p in pages}
    out = []
    for f in found:
        p = by_title.get(f["title"]) or {}
        out.append({"name": f["title"], "url": p.get("fullurl") or f"https://en.wikipedia.org/wiki/{urllib.parse.quote(f['title'].replace(' ', '_'))}",
                    "text": f"{_plain(p.get('extract'), 700)} [matching line: {_plain(f.get('snippet'), 260)}]"})
    return out


def _news(words: str) -> list[dict]:
    words = " ".join(w for w in words.split() if not COMMON.match(w)) or "space"      # the newest come first anyway, and every word has to be in the text
    return [{"name": f"{_plain(a['title'], 110)} ({_plain(a.get('news_site'), 30)})", "url": a["url"], "text": f"{str(a.get('published_at'))[:10]}: {_plain(a.get('summary'), 320)}"}
            for a in _get(NEWS, search=words, limit=4, ordering="-published_at")["results"] if str(a.get("url", "")).startswith("https://")]


def search(words: str, news: bool = False) -> list[dict]:
    """Up to four pages: name, url, text. Empty when nothing was found; OSError when there is no way to the web."""
    words = " ".join(str(words).split())[:120]
    try:
        return (_news(words) or _wiki(words)) if news else _wiki(words)
    except (urllib.error.URLError, OSError, ValueError, KeyError, TypeError) as exc:
        raise OSError("The web could not be reached.") from exc
