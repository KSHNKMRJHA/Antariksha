"""Search by meaning. The lines are the cards, the missions and data/tara/plain.json, and what the page adds (windows,
options, moons). Two ways of looking are added up:

  words     rare words that a question and a line share count more than common ones. Needs no model.
  meaning   the small model of tara_files turns each line into a direction in a space of meanings, kept on disk, and
            the question is compared with all of them. "Moon with methane lakes" then points to Titan.

Without the model only the words count.
"""
from __future__ import annotations

import hashlib
import json
import math
import re
import threading
import unicodedata
from collections import Counter
from pathlib import Path

import numpy as np

import tara_files
import tara_memory

LONGEST = 500                                   # letters of one line that are read
MOST = 6000                                     # lines
KEYS = 160
FAR, FAR_WORDS = 4.6, 2.5                       # below this a hit is chance: "pizza" reaches 3.9
WORDS = 0.3                                     # weight of the words beside the meaning, measured with tools/tara_train

_home: Path | None = None
_root: Path | None = None
_lock = threading.Lock()                        # one user of the model at a time
_model = None
_index: dict = {"mark": "", "keys": [], "rows": None, "words": {}, "busy": False, "error": ""}


def configure(home: Path, root: Path) -> None:
    global _home, _root
    _home, _root = Path(home), Path(root)


def fold(text: str) -> str:
    """One spelling for many: Shanee, shani and SHANI are the same, and so are é and e."""
    text = unicodedata.normalize("NFKD", unicodedata.normalize("NFC", text.lower().replace("’", "'")))
    text = "".join(c for c in text if not unicodedata.combining(c) or "\u0900" <= c <= "\u097f")
    text = text.replace("\u0901", "\u0902").replace("\u093c", "")
    text = re.sub(r"aa+", "a", text)
    text = re.sub(r"ee+", "i", text)
    text = re.sub(r"oo+", "u", text)
    return re.sub(r"[^\w\u0900-\u097f+]+", " ", text).strip()


def _words(text: str) -> list[str]:
    return [w[:-1] if len(w) > 3 and w.endswith("s") else w for w in fold(text).split()]


def _count_words(texts: list[str]) -> dict:
    """For every word the lines that hold it, and how much it says there (BM25)."""
    lines = [Counter(_words(t)) for t in texts]
    sizes = np.array([sum(c.values()) for c in lines], np.float32)
    sizes = 0.25 + 0.75 * sizes / max(sizes.mean(), 1)
    where: dict = {}
    for i, counts in enumerate(lines):
        for word, n in counts.items():
            where.setdefault(word, []).append((i, n))
    out = {}
    for word, hits in where.items():
        at, n = np.array([h[0] for h in hits]), np.array([h[1] for h in hits], np.float32)
        rare = math.log(1 + (len(texts) - len(hits) + 0.5) / (len(hits) + 0.5))
        out[word] = (at, rare * n * 2.2 / (n + 1.2 * sizes[at]))
    return out


def _objects() -> list[tuple[str, str]]:
    """The lines of the cards and missions: one with all names, and one for each thing the card tells."""
    import missions
    try:
        more = json.loads((_root / "web" / "packs" / "names.json").read_text("utf-8"))["names"]
    except (OSError, ValueError, KeyError):
        more = {}
    try:
        plain = json.loads((tara_memory.data() / "tara" / "plain.json").read_text("utf-8"))["lines"]
    except (OSError, ValueError, KeyError):
        plain = {}
    out = [(key, line) for key, lines in plain.items() for line in lines]
    for cid, c in tara_memory.cards().items():
        key = f"card:{cid}"
        out.append((key, f"{c['name']}, {c['category']}. {', '.join(more.get(key, []))}"))
        out.append((key, f"{c['name']}: {c['subtitle']}"))
        if c["category"] != "Constellation":
            out += [(key, f"{c['name']}: {fact}") for fact in c.get("keyFacts", [])]
    out += [(f"fact:{t['id']}", f"{t['name']}. {t['words']}") for t in tara_memory.basics()["topics"]]
    out += [(f"fact:{t['id']}", t["text"]) for t in tara_memory.basics()["topics"]]
    return out + [(f"mission:{mid}", f"{m['name']}, spacecraft. {m['blurb']}") for mid, m in missions.MISSIONS.items()]


def status() -> dict:
    return {"lines": len(_index["keys"]), "meaning": _index["rows"] is not None, "busy": _index["busy"], "error": _index["error"]}


def _load():
    global _model
    if _model is None:
        if not tara_files.packages():
            raise OSError("The packages for search are missing, or not in a version that works.")
        try:
            import onnxruntime as ort
            from tokenizers import Tokenizer
        except (ImportError, OSError) as exc:   # OSError: a part of Windows that it needs is missing
            tara_files.broken = str(exc)
            raise
        tokens = Tokenizer.from_file(str(tara_files.path("granite-97m-tokens.json")))
        tokens.enable_truncation(160)
        if not tokens.padding:
            tokens.enable_padding()
        how = ort.SessionOptions()
        how.intra_op_num_threads = 2            # the 3D view needs the rest
        session = ort.InferenceSession(str(tara_files.path("granite-97m.onnx")), how, providers=["CPUExecutionProvider"])
        _model = (tokens, session, {i.name for i in session.get_inputs()})
    return _model


def vectors(texts: list[str]) -> np.ndarray:
    tokens, session, wants = _load()
    out = []
    for i in range(0, len(texts), 32):
        with _lock:
            batch = tokens.encode_batch(texts[i:i + 32])
            ids, mask = np.array([b.ids for b in batch]), np.array([b.attention_mask for b in batch])
            feed = {"input_ids": ids, "attention_mask": mask, "token_type_ids": np.zeros_like(ids)}
            rows = session.run(None, {k: v for k, v in feed.items() if k in wants})[0]
        rows = rows[:, 0] if rows.ndim == 3 else rows
        out.append((rows / np.linalg.norm(rows, axis=1, keepdims=True)).astype(np.float32))
    return np.vstack(out) if out else np.zeros((0, 1), np.float32)


def _build(keys: list[str], texts: list[str], mark: str) -> None:
    """Lines that were read before come from the disk, so a new release reads only what is new."""
    store = _home / "lines.npz"
    sums = [hashlib.sha1(t.encode()).hexdigest() for t in texts]
    try:
        try:
            with np.load(store, allow_pickle=False) as kept:
                known = dict(zip(kept["sums"].tolist(), kept["rows"]))
        except (OSError, ValueError, KeyError):
            known = {}
        new = {s: t for s, t in zip(sums, texts) if s not in known}
        if new:
            known |= dict(zip(new, vectors(list(new.values()))))
        rows = np.stack([known[s] for s in sums])
        if new:
            part = store.with_name("lines.part.npz")
            part.parent.mkdir(parents=True, exist_ok=True)
            np.savez(part, sums=np.array(sums), rows=rows)
            part.replace(store)
        if _index["mark"] == mark:              # the lines may have changed meanwhile
            _index.update(rows=rows, error="")
    except Exception as exc:                    # a broken model must not stop the Studio
        _index["error"] = f"{type(exc).__name__}: {exc}"[:200]
    _index["busy"] = False


def corpus(items) -> dict:
    """``items`` are the lines that only the page knows: windows, options, moons. The objects are added here."""
    if not isinstance(items, list) or len(items) > MOST:
        return {"error": "Send a list of lines."}
    keys, texts = (list(x) for x in zip(*_objects()))
    for item in items:
        if isinstance(item, list) and len(item) == 2 and all(isinstance(x, str) and x for x in item):
            keys.append(item[0][:KEYS])
            texts.append(item[1][:LONGEST])
    texts = [t[:LONGEST] for t in texts]
    mark = hashlib.sha1(json.dumps([keys, texts], ensure_ascii=False).encode()).hexdigest()
    if mark != _index["mark"]:
        _index.update(mark=mark, keys=keys, rows=None, words=_count_words(texts))
    if _index["rows"] is None and not _index["busy"] and not _index["error"] and tara_files.ready("find"):
        _index["busy"] = True
        threading.Thread(target=_build, args=(keys, texts, mark), name="tara-lines", daemon=True).start()
    return {"ready": True, "meaning": _index["rows"] is not None, "busy": _index["busy"]}


def find(question, limit=None, facts: bool = False, only: str = "") -> dict:
    """Objects, windows and options; with ``facts`` the short explanations of basics.json instead. ``only`` names one kind
    of key and brings the nearest of it, however far they are."""
    question = str(question or "").strip()[:300]
    if not _index["keys"]:
        corpus([])
    keys, rows = _index["keys"], _index["rows"]
    score = np.zeros(len(keys), np.float32)
    for word in set(_words(question)):
        if word in _index["words"]:
            at, weight = _index["words"][word]
            score[at] += weight
    score *= WORDS
    if question and rows is not None:
        try:
            near = rows @ vectors([question])[0]
            score += (near - near.mean()) / max(float(near.std()), 1e-6)
        except Exception as exc:                # the words still answer
            _index["error"] = f"{type(exc).__name__}: {exc}"[:200]
    hits, seen = [], set()
    for i in np.argsort(-score):
        if (not only and score[i] < (FAR if rows is not None else FAR_WORDS)) or len(hits) >= min(max(int(limit or 12), 1), 40):
            break
        if keys[i] not in seen and keys[i].startswith("fact:") == facts and keys[i].startswith(only):                 # a thing can have several lines; its best one counts
            seen.add(keys[i])
            hits.append({"key": keys[i], "score": round(float(score[i]), 2)})
    return {"hits": hits, "meaning": rows is not None}
