"""Tara, the smart engine of the Studio. One entry for the server; the parts do the work and need each other little:

  tara_memory   what the person looked at and set, setups, suggestions, what to look at next, topics and quiz
  tara_find     search by meaning, with a small model (98 MB, fetched on request)
  tara_ask      requests and questions in words, with a language model (2.7 GB, fetched on request)
  tara_chats    the chats, kept in one file on this PC until the person deletes them
  tara_plan     flights between the planets, worked out without the model
  tara_sats     one satellite by its name, or any one of a country
  tara_voice    hears speech, with a speech model (1 GB, fetched on request)
  tara_run      runs the language model and the speech model as programs of their own
  tara_files    the downloads of the models, checked against known sums
  tara_facts    card values against JPL's tables, new satellites, missing files

Everything runs on this PC. ``get`` and ``post`` are called by studio_server.py, which has already made sure
that the request comes from this PC and from the Studio's own page.
"""
from __future__ import annotations

from pathlib import Path

import tara_ask
import tara_chats
import tara_facts
import tara_files
import tara_find
import tara_hands
import tara_memory
import tara_mind
import tara_plan
import tara_sats
import tara_voice


def configure(root: Path, data_root: Path, user_root: Path) -> None:
    home = Path(user_root) / "tara"
    tara_files.configure(home)
    tara_memory.configure(home, data_root)
    tara_plan.configure(data_root)
    tara_sats.configure(data_root)
    tara_chats.configure(home)
    tara_find.configure(home, root)
    tara_facts.configure(root, data_root, home)
    tara_ask.configure(home, data_root)


def get(part: str, query: dict) -> dict | None:
    one = lambda key: query.get(key, [""])[0]
    if part == "":
        return {"memory": tara_memory.state(), "files": tara_files.status(), "find": tara_find.status(), "ask": tara_ask.status()}
    if part == "next":
        return tara_memory.advice(one("key"), one("mode"))
    if part == "learn":
        return tara_memory.topics()
    if part == "quiz":
        return tara_memory.quiz(one("topic"))
    if part == "facts":
        return tara_facts.check()
    if part == "new":
        return tara_facts.new_satellites()
    if part == "health":
        return tara_facts.health()
    return None


def post(part: str, body: dict) -> dict | None:
    if part == "memory":
        return tara_memory.act(body)
    if part == "files":
        return tara_files.act(body, stop=_stop)
    if part == "corpus":
        tara_hands.learn(body.get("controls"))
        tara_mind.learn(body.get("sheets"))
        return tara_find.corpus(body.get("items"))
    if part == "find":
        return tara_find.find(body.get("q"), body.get("limit"))
    if part == "ask":
        return tara_ask.ask(body)
    if part == "chats":
        return tara_chats.act(body)
    if part == "route":
        return tara_plan.route(body)
    if part == "warm":
        return tara_voice.warm() if body.get("what") == "hear" else tara_ask.warm()
    if part == "hear":
        return tara_voice.hear(body)
    if part == "stop":
        _stop()
        return {"ok": True}
    return None


def _stop() -> None:
    tara_ask.stop()
    tara_voice.stop()


def close() -> None:
    _stop()
