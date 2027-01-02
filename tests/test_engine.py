import hashlib
import io
import json
import os
import re
import sqlite3
import subprocess
import sys
import tempfile
import unittest
import urllib.error
from datetime import date, datetime, timezone
from pathlib import Path
from unittest import mock

from tests.support import ROOT, USER

import atlas_core as core
import events
import live
import satcat
import store
import tara_chats
import tara_memory
import tara_sums
import track

SPICE = core._spice_ready()
need_spice = unittest.skipUnless(SPICE, "needs DE430 (data/openspace-0.22.1)")


def when(text):
    return datetime.fromisoformat(text).replace(tzinfo=timezone.utc)


class Positions(unittest.TestCase):
    def earth(self, answer):
        p = next(p for p in answer["positions"] if p["id"] == "earth")
        return (p["x"] ** 2 + p["y"] ** 2 + p["z"] ** 2) ** 0.5

    def test_earth_distance_through_the_year(self):
        """Nearest to the Sun in early January (0.9833 AU), farthest in early July (1.0167 AU)."""
        self.assertAlmostEqual(self.earth(core.positions_for("2026-01-03 17:00")), 0.9833, 3)
        self.assertAlmostEqual(self.earth(core.positions_for("2026-07-06 17:00")), 1.0166, 3)

    def test_dates_outside_the_formula_are_refused(self):
        for day in ("1799-12-31 00:00", "2051-01-01 00:00"):
            with self.assertRaises(ValueError):
                core.positions_for(day)

    @need_spice
    def test_formula_and_jpl_agree(self):
        a, b = (({p["id"]: p for p in f("2026-05-01 00:00")["positions"]}) for f in (core.positions_for, core.spice_positions_for))
        for world in ("mercury", "venus", "earth", "mars"):
            off = max(abs(a[world][k] - b[world][k]) for k in "xyz")
            self.assertLess(off, 0.002, f"{world} is {off} AU apart")

    def test_track_starts_where_it_was_asked(self):
        start = when("2026-05-01").timestamp() * 1000
        t = track.track(start, 3600, 5, "kepler")
        self.assertEqual(t["times"], [start + i * 3_600_000 for i in range(5)])
        self.assertEqual({len(s) for s in t["samples"]}, {3 * len(t["ids"])})

    def test_track_is_never_endless(self):
        self.assertEqual(len(track.track(0, 60, 10 ** 9, "kepler")["samples"]), track.MAX_SAMPLES)
        for bad in (float("nan"), float("inf")):
            with self.assertRaises(ValueError):
                track.track(bad, 60, 2, "kepler")

    def test_track_does_not_answer_with_another_date(self):
        """Quick formula, year 2100: it answers with the planets of 31 December 2050 and no word about it."""
        start = when("2100-07-01").timestamp() * 1000
        try:
            t = track.track(start, 3600, 2, "kepler")
        except ValueError:
            return
        self.assertEqual(t["times"][0], start)


@need_spice
class Eclipses(unittest.TestCase):
    """Greatest eclipse against NASA's canon (Espenak), in UT."""

    def find(self, year, kind, body, at):
        found = [e for e in events.eclipses(when(f"{year}-01-01"), 1.0)["events"] if e["type"] == body and e["kind"] == kind]
        near = [e for e in found if abs((when(e["maximum"].rstrip("Z")) - when(at)).total_seconds()) < 180]
        self.assertTrue(near, f"no {kind} {body} eclipse near {at}: {[(e['kind'], e['maximum']) for e in found]}")

    def test_solar(self):
        self.find(2024, "total", "solar", "2024-04-08T18:17:20")
        self.find(2026, "total", "solar", "2026-08-12T17:45:50")

    def test_lunar(self):
        self.find(2025, "total", "lunar", "2025-03-14T06:58:45")

    def test_not_visible_from_the_other_side(self):
        """12 August 2026: high in the sky of Reykjavik, night in New Delhi."""
        for lat, lon, seen in ((64.1, -21.9, True), (28.6, 77.2, False)):
            e = next(e for e in events.eclipses(when("2026-08-01"), 0.1, {"lat": lat, "lon": lon, "altKm": 0.0})["events"] if e["type"] == "solar")
            self.assertEqual(bool((e.get("local") or {}).get("visible")), seen, e.get("local"))


class FarDates(unittest.TestCase):
    def test_satellites_only_at_dates_they_are_known_for(self):
        from datetime import datetime, timezone
        day = lambda *a: datetime(*a, tzinfo=timezone.utc)
        row = lambda launched, hours: {"launched": launched, "ageHours": hours}
        sky = [row("1998-11-20", 10), row("2026-12-30", 5), row("", 24 * 90)]
        now = day(2027, 1, 2)
        kept, hidden = core._known_then(sky, day(2027, 1, 2), now)
        self.assertEqual((len(kept), hidden), (3, None))                                    # today nothing is left out, however old the data
        kept, hidden = core._known_then(sky, day(2026, 12, 20), now)
        self.assertEqual((len(kept), hidden), (2, {"old": 0, "future": 1}))
        ages = [row(s["launched"], -24 * 365 * 127) for s in sky]
        kept, hidden = core._known_then(ages, day(1900, 1, 1), now)
        self.assertEqual((kept, hidden), ([], {"old": 1, "future": 2}))

    def test_real_faint_stars_and_measured_orbits(self):
        faint = core.gaia.faint()
        self.assertEqual(len(faint) % 4, 0)
        self.assertGreater(len(faint) // 4, 10_000)
        self.assertTrue(all(5.59 < v <= 7 for v in faint[2::4]))
        system = core.exoplanets.system("TRAPPIST 1")
        self.assertEqual([p["name"][-1] for p in system["planets"]], list("bcdefgh"))
        self.assertAlmostEqual(system["planets"][3]["au"], 0.029, places=3)
        self.assertEqual(core.exoplanets.system("no such star")["planets"], [])

    def test_satellites_of_the_year_9999_are_refused(self):
        """SGP4 walks there in small steps: with the real 17,000 satellites one such request keeps a core busy for minutes and holds the lock."""
        if core.Satrec is None:
            self.skipTest("needs sgp4")
        with mock.patch.object(core, "_select_satellites", return_value=({}, [], {})):
            with self.assertRaises(ValueError):
                core.satellite_positions("9999-12-31T23:59:59+00:00")


class ClearingDownloads(unittest.TestCase):
    """store.due decides what is deleted, so it is worth more tests than most."""
    DAY = 86400

    def files(self, *rows):
        return [{"file": n, "saved": 1000 * self.DAY - age * self.DAY, "bytes": mb * 1_000_000, "keep": keep} for n, age, mb, keep in rows]

    def due(self, files, **rules):
        return {f["file"] for f in store.due(files, {**store.RULES, **rules}, now=1000 * self.DAY)}

    def test_old_ones_go_kept_ones_stay(self):
        f = self.files(("new", 1, 1, False), ("old", 40, 1, False), ("old and kept", 40, 1, True))
        self.assertEqual(self.due(f, days=30, maxMB=0), {"old"})

    def test_oldest_go_until_the_rest_fits(self):
        f = self.files(("a", 3, 600, False), ("b", 2, 600, False), ("c", 1, 600, False))
        self.assertEqual(self.due(f, days=0, maxMB=1300), {"a"})
        self.assertEqual(self.due(f, days=0, maxMB=100), {"a", "b", "c"})

    def test_zero_means_no_rule(self):
        self.assertEqual(self.due(self.files(("a", 900, 9000, False)), days=0, maxMB=0), set())

    def test_only_own_files_are_deleted(self):
        store.configure(USER / "store")
        (store.folder() / "holiday.jpg").write_bytes(b"mine")
        (store.folder() / "a.csv").write_bytes(b"1")
        store._write({"rules": dict(store.RULES), "files": [{"file": "a.csv", "saved": 1, "bytes": 1}]})
        self.assertEqual(store.act({"do": "delete", "files": ["holiday.jpg", "a.csv", "../prefs.json"]})["deleted"], 1)
        self.assertTrue((store.folder() / "holiday.jpg").is_file())

    def test_names_that_are_paths(self):
        store.configure(USER / "store")
        store.folder()
        for name in ("../prefs.json", "a/b.csv", "..", "", ".hidden", "index.json", "C:\\x"):
            self.assertIsNone(store._path(name), name)

    def test_rules_from_the_page_are_limited(self):
        r = store._clean_rules({"days": -5, "maxMB": 1e12, "every": "second", "auto": "yes"}, store.RULES)
        self.assertEqual((r["days"], r["maxMB"], r["every"], r["auto"]), (0, 2_000_000, "day", False))


class Tara(unittest.TestCase):
    def setUp(self):
        self.home = USER / f"tara-{self.id().rsplit('.', 1)[1]}"
        tara_chats.configure(self.home)
        tara_memory.configure(self.home, ROOT / "data")

    def test_a_broken_chat_file_is_put_aside(self):
        self.home.mkdir()
        (self.home / "chats.json").write_text("{broken", "utf-8")
        self.assertEqual(tara_chats.act({"do": "list"})["all"], 0)
        self.assertEqual([p.read_text("utf-8") for p in self.home.glob("chats-unreadable-*.json")], ["{broken"])

    def test_chat_is_saved_opened_removed(self):
        self.assertEqual(tara_chats.act({"do": "save", "id": "abcdef1", "lines": [{"me": True, "text": "How far is Mars?"}, {"text": "Far."}, 5, {"text": " "}]}), {"ok": True})
        self.assertEqual(len(tara_chats.act({"do": "open", "id": "abcdef1"})["lines"]), 2)
        self.assertEqual(tara_chats.act({"do": "list", "q": "mars"})["chats"][0]["title"], "How far is Mars?")
        tara_chats.act({"do": "remove", "id": "abcdef1"})
        self.assertIn("error", tara_chats.act({"do": "open", "id": "abcdef1"}))

    def test_nothing_is_remembered_without_a_yes(self):
        self.assertEqual(tara_memory.act({"do": "seen", "key": "card:mars", "name": "Mars"}), {"ok": False})
        self.assertEqual(tara_memory.state()["seen"], 0)
        tara_memory.act({"do": "allow", "learn": True})
        tara_memory.act({"do": "seen", "key": "card:mars", "name": "Mars"})
        self.assertEqual(tara_memory.state()["seen"], 1)

    def test_forget_removes_what_was_learned(self):
        tara_memory.act({"do": "allow", "learn": True})
        tara_memory.act({"do": "seen", "key": "card:mars", "name": "Mars"})
        tara_memory.act({"do": "forget"})
        self.assertEqual(tara_memory.state()["seen"], 0)

    def test_sums_are_worked_out_and_code_is_not(self):
        self.assertAlmostEqual(tara_sums.calculate("2 * (3 + 4)", "none", None), 14)
        for text in ("__import__('os')", "a.b", "", "1 / 0", "(" * 5000):
            self.assertIsNone(tara_sums.calculate(text, "none", None), text[:20])

    def test_a_number_that_is_no_fact_is_refused(self):
        self.assertIsNotNone(tara_sums.calculate("384400 / 100", "none", {384400.0, 100.0}))
        self.assertIsNone(tara_sums.calculate("384400 / 777", "none", {384400.0, 100.0}))


class TaraHands(unittest.TestCase):
    """What she understands before or after the model: names of satellites, closing the program, noise, room talk."""

    @classmethod
    def setUpClass(cls):
        import tara_ask
        import tara_files
        import tara_find
        import tara_sats
        tara_files.configure(USER / "tara-hands")
        cls.ask, cls.sats = tara_ask, tara_sats
        tara_memory.configure(USER / "tara-hands", ROOT / "data")
        tara_ask.configure(USER / "tara-hands", ROOT / "data")
        tara_sats.configure(ROOT / "data")
        tara_find.configure(USER / "tara-hands", ROOT)

    def test_one_satellite_by_its_name(self):
        for said in ("GSAT-8", "gsat 8", "g sat eight"):
            self.assertEqual(self.sats.named(said)["key"], "sat:37605", said)
        self.assertEqual(self.sats.spoken_of("please take me to the satellite Cartosat-3")["name"], "CARTOSAT-3")
        for said in ("go to Mars", "show me a poem", "the landing site of Apollo 11", "run time at 60x", "the moons of Saturn"):
            self.assertIsNone(self.sats.spoken_of(said), said)
        self.assertRegex(self.sats.orbit("how high is INSAT-3DS"), "35,[78].*geostationary")

    def test_any_one_of_a_country(self):
        self.assertIn("India", self.sats.any_of("India")["about"])
        self.assertIn("navigation", self.sats.any_of("India", "nav")["about"])
        self.assertIsNone(self.sats.any_of("Atlantis"))
        self.assertTrue(self.sats.wants_one("any one Indian satellite"))
        self.assertFalse(self.sats.wants_one("show Indian satellites"))
        step = lambda text: self.ask._step({"action": "satellites", "target": "Japan", "value": "any"}, text, {}, None)
        self.assertEqual(step("take me to any one satellite of Japan")["do"], "go")
        self.assertEqual(step("all satellites of Japan")["do"], "satellites")

    def test_closing_the_program_is_asked_first(self):
        for said in ("Quit the software", "exit Antariksha", "please shut down the whole app", "software band kar do", "ऐप बंद करो"):
            self.assertEqual({k: v for k, v in self.ask.ask({"q": said}).items() if k in ("key", "ask")}, {"key": "btn:exit", "ask": True}, said)
        for said in ("close the window", "how can I quit the software", "stop the music", "close the list of apps"):
            self.assertIsNone(self.ask.CLOSE_ALL.fullmatch(said), said)

    def test_noise_is_no_question(self):
        import tara_voice
        for heard in ("The.", "Hmm", "You", "a", "And."):
            self.assertTrue(tara_voice.NOISE.match(heard.strip(".")), heard)
        for heard in ("yes", "no", "stop", "Mars", "the Moon", "haan"):
            self.assertFalse(tara_voice.NOISE.match(re.sub(r"\W", "", heard)), heard)

    def test_talk_in_the_room_is_left_alone(self):
        said = []
        def model(system, user, schema, tokens, slot=0):
            said.append(slot)
            return {"meant_for_tara": "no"}
        with mock.patch.object(self.ask, "_say", model), mock.patch.object(self.ask, "_choose", side_effect=AssertionError("it must not act")):
            self.assertEqual(self.ask._mind("bring me some water", date(2027, 1, 2), {"call": True}), {"do": "quiet"})
            self.assertTrue(self.ask._for_her("Tara, how far is Mars?", {}))
        self.assertEqual(said, [2])

    def test_all_moons_in_the_table(self):
        import moons
        sky = {"systems": {"jupiter": {"moons": [{"name": n, "radiusKm": r, "distanceKm": d} for n, r, d in (("Carpo", None, 17e6), ("Io", 1821.6, 421800), ("Ganymede", 2631.2, 1070400))]}}}
        with mock.patch.object(moons, "available_systems", lambda: ["jupiter"]), mock.patch.object(moons, "moon_states", lambda *a, **k: sky):
            rows = self.ask.table("moons", "Jupiter")["rows"]
        self.assertEqual([r["name"] for r in rows], ["Ganymede", "Io", "Carpo"])
        self.assertEqual(rows[2]["key"], "moon:jupiter/Carpo")
        self.assertEqual(self.ask._step({"action": "moon_notes", "value": "off"}, "show all moons of Saturn", {}, None)["do"], "table")

    def test_danger_is_asked_about_on_a_call_and_answered_at_once_in_writing(self):
        import tara_mind
        call = lambda body: {"tool_calls": [{"id": "1", "function": {"name": "help_now", "arguments": json.dumps({"trouble": "does not want to live", "language": "english"})}}]}
        think = lambda before, heard: tara_mind.think(call, "words", "English", before, "Saturday", [], lambda k: ("", ""), lambda s: None, heard=heard)["answer"]
        self.assertEqual(think([], False), tara_mind.KIND_WORDS["english"])
        asked = think([], True)
        self.assertEqual(asked, tara_mind.SURE_WORDS["english"])
        self.assertIn("14416", asked)
        self.assertEqual(think([{"me": False, "text": asked}], True), tara_mind.KIND_WORDS["english"])


class Library(unittest.TestCase):
    """The file with the articles and records, made small here by the same program that makes the real one."""

    @classmethod
    def setUpClass(cls):
        import tara_files
        import tara_library
        sys.path.insert(0, str(ROOT / "tools" / "tara_library"))
        import build
        cls.lib, home = tara_library, USER / "tara-lib"
        tara_files.configure(home)
        tara_files.folder().mkdir(parents=True)
        db = sqlite3.connect(tara_files.path(tara_library.NAME))
        texts = home / "texts"
        texts.mkdir()
        page = lambda title, text: json.dumps([title, "https://en.wikipedia.org/wiki/" + title.replace(" ", "_"), "2026-01-02", text]) + "\n"
        (texts / "0.jsonl").write_text(page("Ofeq-1", "Ofeq-1 was the first satellite of Israel.\n## Launch\nIt was launched by a Shavit rocket in 1988.") + page("Bread", "Bread is baked from flour and water in an oven."), "utf-8")
        db.executescript("""create table launch(tag, day, year int, rocket, mission, country, agency, site, kind, result, km int); create table landing(day, year, world, craft, country, owner, how, result, place, lat, lon, note);
            create table craft(name, also, day, year int, country, owner, maker, kg int, use, program, tag, goal, ended, fate, orbit, note); create table about(what, value);
            insert into about values('form', '1'), ('records', '2026-12-28');
            insert into launch values('1988-087', '1988-09-19', 1988, 'Shavit', 'Ofeq-1', 'Israel', 'IAI', 'Palmachim', 'orbit', 'success', null), ('1994-F', '1994-09-15', 1994, 'Shavit', 'Ofeq', 'Israel', 'IAI', 'Palmachim', 'orbit', 'failure', null), ('x', '1990-01-01', 1990, 'Nike', '', 'Israel', '', '', 'suborbital', 'success', 90);
            insert into landing values('2019-04-11', 2019, 'Moon', 'Test lander', 'Israel', 'IAI', 'lander', 'landed', '', null, null, ''), ('2019-04-12', 2019, 'Moon', 'Other', 'Israel', 'IAI', 'rover', 'landed', '', null, null, '');""")
        build.articles(db, texts)
        db.commit()
        db.close()
        cls.build = build

    def test_finds_the_page_and_names_it(self):
        found = self.lib.look("which was the first Israeli satellite", "Ofeq first satellite Israel")
        self.assertEqual((found[0]["name"], found[0]["url"]), ("Ofeq-1", "https://en.wikipedia.org/wiki/Ofeq-1"))
        self.assertIn("Shavit", found[0]["text"])
        self.assertEqual(self.lib.look("tell me of Bread and the rocket of the satellite Ofeq")[0]["name"], "Bread", "a title that is said comes first")
        self.assertEqual(self.lib.look('"; drop table page; --', "* NEAR( ^"), [])

    def test_counts_are_exact(self):
        told = self.lib.records({"what": "launches", "country": "Israel"})
        self.assertIn("2 launches of Israel", told)
        self.assertIn("1 success", told)
        self.assertIn("1 launches", self.lib.records({"what": "launches", "country": "israel", "result": "failure", "year_from": 1994}))
        self.assertIn("Over all years: 2 launches", self.lib.records({"what": "launches", "country": "Israel", "year_from": 2027, "year_to": 2027}))
        self.assertIn("SAFE LANDINGS of landers: 1: 1. Test lander", self.lib.records({"what": "landings", "name": "Moon"}))
        self.assertIn("No launches", self.lib.records({"what": "launches", "country": "' or 1=1 --"}))

    def test_dates_and_results_of_the_catalogue(self):
        self.assertEqual([self.build.day(x) for x in ("1957 Oct  4 1928:34", "1975 Apr", "2010?", "-")], ["1957-10-04", "1975-04", "2010", ""])
        self.assertEqual([self.build.result(x) for x in ("OS", "OF", "OF40", "OS75", "SU")], ["success", "failure", "partly", "partly", "unknown"])


class Pictures(unittest.TestCase):
    """The big pictures of Roman, Webb and Hubble: the list, and how an original comes."""

    def setUp(self):
        import pictures
        self.m = pictures
        self.list = json.loads((ROOT / "data/pictures/index.json").read_text("utf-8"))["pictures"]

    def test_the_list_is_whole(self):
        names = re.findall(r'\["([a-z0-9-]+)", "([^"]+)"\]', (ROOT / "web/pictures.js").read_text("utf-8").split("DEEP_PICTURES =")[1].split(";\n")[0])
        self.assertEqual(names, [(p["id"], p["title"]) for p in self.list])
        for lang in ("en", "hi"):
            said = (ROOT / f"web/packs/voiceover/{lang}.json").read_text("utf-8")
            self.assertEqual([p["id"] for p in self.list if f'"picture/{p["id"]}"' not in said], [])
        for p in self.list:
            shipped = f"preview/{p['id']}.jpg" if "good" in p else f"{p['id']}.jpg"
            for file in (shipped, f"small/{p['id']}.jpg", p.get("clip") or shipped):
                self.assertTrue((ROOT / "data/pictures" / file).is_file(), file)
            if "copies" in p:
                self.assertEqual(sum(n for _, n in p["copies"]), p["bytes"])

    def fetch(self, answers, have=b""):
        """One picture of 250 bytes. answers: address -> bytes, or an error."""
        whole = bytes(range(250))
        facts = {"id": "x", "from": "NASA", "original": "http://nasa/x", "bytes": 250, "w": 1, "h": 1, "sha256": hashlib.sha256(whole).hexdigest(),
                 "copies": [["http://own/1", 100], ["http://own/2", 100], ["http://own/3", 50]]}
        asked = []

        class Reply(io.BytesIO):
            status = 200

        def urlopen(ask, timeout):
            asked.append((ask.full_url, ask.get_header("Range")))
            got = answers[ask.full_url]
            if isinstance(got, Exception):
                raise got
            r = Reply(got[int((ask.get_header("Range") or "=0-").split("=")[1][:-1]):])
            r.status = 206 if ask.get_header("Range") else 200
            return r
        with tempfile.TemporaryDirectory() as d, mock.patch.object(self.m, "_index", lambda: {"x": facts}), mock.patch.object(self.m, "_data", Path(d)), \
                mock.patch.object(self.m.urllib.request, "urlopen", urlopen), mock.patch.object(self.m, "SPARE", 0):
            file = self.m._file("x")
            file.parent.mkdir(parents=True)
            if have:
                file.with_suffix(".part").write_bytes(have)
            job = {"state": "coming", "done": 0, "stop": False, "error": ""}
            self.m._fetch("x", job)
            return job, file.read_bytes() == whole if file.is_file() else None, asked

    def test_from_the_owner_and_going_on(self):
        whole = bytes(range(250))
        self.assertEqual(self.fetch({"http://nasa/x": whole})[:2][1], True)
        job, right, asked = self.fetch({"http://nasa/x": whole}, whole[:120])
        self.assertEqual((job["state"], right, asked), ("done", True, [("http://nasa/x", "bytes=120-")]))

    def test_from_our_copy_when_the_owner_is_silent(self):
        whole, gone = bytes(range(250)), urllib.error.URLError("gone")
        own = {"http://nasa/x": gone, "http://own/1": whole[:100], "http://own/2": whole[100:200], "http://own/3": whole[200:]}
        job, right, asked = self.fetch(own, whole[:120])
        self.assertEqual((job["state"], right, asked[1:]), ("done", True, [("http://own/2", "bytes=20-"), ("http://own/3", None)]))
        job, right, _ = self.fetch({**own, "http://own/3": gone})
        self.assertEqual((job["state"], right), ("failed", None))

    def test_the_good_size_is_fetched_apart_from_the_original(self):
        data, gone = b"good" * 50, urllib.error.URLError("gone")
        facts = {"id": "x", "from": "NASA", "original": "http://nasa/x.tif", "bytes": 999, "w": 9, "h": 9, "sha256": "",
                 "good": {"url": "http://own/x.jpg", "original": "http://nasa/x.jpg", "bytes": 200, "w": 3, "h": 3, "sha256": hashlib.sha256(data).hexdigest()}}
        for answers in ({"http://own/x.jpg": data}, {"http://own/x.jpg": gone, "http://nasa/x.jpg": data}):
            asked = []

            class Reply(io.BytesIO):
                status = 200

            def urlopen(ask, timeout):
                asked.append(ask.full_url)
                if isinstance(answers[ask.full_url], Exception):
                    raise answers[ask.full_url]
                return Reply(answers[ask.full_url])
            with tempfile.TemporaryDirectory() as d, mock.patch.object(self.m, "_index", lambda: {"x": facts}), mock.patch.object(self.m, "_data", Path(d)), \
                    mock.patch.object(self.m.urllib.request, "urlopen", urlopen), mock.patch.object(self.m, "SPARE", 0), mock.patch.object(self.m, "_jobs", {}):
                self.assertEqual((self.m.state("x")["state"], self.m.state("x")["good"]["state"]), ("away", "away"))
                self.m._fetch("x", {"state": "coming", "done": 0, "stop": False, "error": ""}, "good")
                self.assertEqual(asked, list(answers))
                self.assertEqual((Path(d) / "pictures/x.jpg").read_bytes(), data)
                self.assertEqual((self.m.state("x")["state"], self.m.state("x")["good"]["state"]), ("away", "here"))
                self.assertEqual(self.m.act("x", "remove", "good")["good"]["state"], "away")
                self.assertIsNone(self.m.act("x", "get", "other"))

    def test_a_clip_has_no_original(self):
        with mock.patch.object(self.m, "_index", lambda: {"c": {"id": "c", "clip": "c.mp4"}}):
            self.assertEqual(self.m.act("c", "get"), {"state": "none", "done": 0})


class SmallThings(unittest.TestCase):
    def test_html_is_not_taken_for_a_picture(self):
        self.assertFalse(live._looks_right("x.jpg", b"<html>login"))
        self.assertTrue(live._looks_right("x.jpg", b"\xff\xd8\xff\xe0" + b"0" * 2000))

    def test_parse_start(self):
        self.assertEqual(events.parse_start("2026-01-01").year, 2026)
        with self.assertRaises(ValueError):
            events.parse_start("garbage")

    def test_unknown_satellite_has_a_purpose_line(self):
        self.assertEqual(len(satcat.purpose_of({}, "0", "NOTHING KNOWN")), 2)

    def test_translations(self):
        p = subprocess.run([sys.executable, "-B", str(ROOT / "tools" / "i18n_check.py")], capture_output=True, text=True, encoding="utf-8")
        self.assertEqual(p.returncode, 0, p.stdout[-800:])


class EventList(unittest.TestCase):
    """The list that comes with the Studio (tools/event_list.py) belongs to this version of engine/events.py."""

    def test_ready_made_list(self):
        import events
        kept = json.loads((ROOT / "data/events/1850-2150.json").read_text("utf-8"))
        self.assertEqual(kept["version"], events.CATALOG_VERSION, "run: python tools/event_list.py")
        self.assertEqual(kept["count"], len(kept["events"]))
        self.assertTrue(any(e["maximum"].startswith("2027-08-02") and e["type"] == "solar" for e in kept["events"]))


class SatellitesTogether(unittest.TestCase):
    """All satellites are computed in one go; one alone, in plain Python, must give the same place."""

    def test_same_as_one_by_one(self):
        import math
        from datetime import datetime, timezone
        from sgp4 import omm
        from sgp4.api import Satrec
        import atlas_core as core
        orbit = {"OBJECT_NAME": "T", "OBJECT_ID": "1998-067A", "EPOCH": "2026-12-28T00:00:00.000000", "MEAN_MOTION": "15.5", "ECCENTRICITY": ".0005",
                 "INCLINATION": "51.64", "RA_OF_ASC_NODE": "120", "ARG_OF_PERICENTER": "30", "MEAN_ANOMALY": "10", "EPHEMERIS_TYPE": "0",
                 "CLASSIFICATION_TYPE": "U", "NORAD_CAT_ID": "25544", "ELEMENT_SET_NO": "999", "REV_AT_EPOCH": "1", "BSTAR": ".0001",
                 "MEAN_MOTION_DOT": "0", "MEAN_MOTION_DDOT": "0"}
        good, lost = Satrec(), Satrec()
        omm.initialize(good, orbit)
        omm.initialize(lost, orbit | {"ECCENTRICITY": ".99"})        # inside the Earth: SGP4 refuses it
        when = datetime(2026, 12, 29, 6, tzinfo=timezone.utc)
        rest = dict.fromkeys(("inclinationDeg", "eccentricity", "periodMinutes", "perigeeKm", "apogeeKm", "raanDeg", "argPerigeeDeg"), 1.0)
        rows = [{"id": n, "objectId": "x", "name": n, "feed": "f", "epoch": when, "satrec": s} | rest for n, s in (("lost", lost), ("good", good))]
        jd, fr = core.jday(2026, 12, 29, 6, 0, 0)
        out = core._satellites_at(rows, ("test", "", ""), when, jd, fr)
        self.assertEqual([s["id"] for s in out], ["good"])
        _, (x, y, z), _ = good.sgp4(jd, fr)
        self.assertAlmostEqual(out[0]["altitudeKm"], math.hypot(x, y, z) - 6371, delta=25)
        turned = math.degrees(math.atan2(y, x) - core.greenwich_sidereal(jd + fr))
        self.assertAlmostEqual((out[0]["longitude"] - turned + 180) % 360 - 180, 0, places=6)


class TwoStudios(unittest.TestCase):
    """After an update the old Studio may still be open on the same folder: no change of either may be lost."""

    def test_both_write(self):
        import tempfile
        code = ("import sys; sys.path.insert(0, sys.argv[1]); import time, ownfiles as o; o.configure(sys.argv[2])\n"
                "for i in range(40):\n with o.views.change() as v: v.append({'id': f'{sys.argv[3]}{i:04}', 'name': 'x'})\n time.sleep(.002)")
        with tempfile.TemporaryDirectory() as home:
            both = [subprocess.Popen([sys.executable, "-c", code, str(ROOT / "engine"), home, n]) for n in ("aa", "bb")]
            self.assertEqual([p.wait(60) for p in both], [0, 0])
            with open(os.path.join(home, "bookmarks.json"), encoding="utf-8") as kept:
                self.assertEqual(len(json.load(kept)), 80)


class Packages(unittest.TestCase):
    """Tara's search takes only versions that were tried, and pip is asked for one exact version."""

    def test_versions(self):
        from unittest import mock
        import tara_files as files
        self.assertTrue(all("==" in p for p in files._pins()))
        tokenizers = next(p for p in files.PACKAGES if p["name"] == "tokenizers")
        for version, fits in (("0.19.1", False), ("0.20.0", True), ("0.23.3", True), ("1.0.0", False), ("1.0.1rc1", False)):
            with mock.patch.object(files.metadata, "version", return_value=version):
                self.assertEqual(files._fits(tokenizers), fits, version)
        for p in files.PACKAGES:                # what is fetched must also be accepted
            for version in (p["get"], p.get("old_python", p)["get"]):
                with mock.patch.object(files.metadata, "version", return_value=version):
                    self.assertTrue(files._fits(p), version)


class Signatures(unittest.TestCase):
    """Updates signed by the maker (tools/sign.py). The helper in Go has the same test with the same key."""

    def setUp(self):
        sys.path.insert(0, str(ROOT / "tools"))
        self.addCleanup(sys.path.remove, str(ROOT / "tools"))
        import sign
        self.sign = sign

    def test_known_answers(self):
        """RFC 8032, 7.1: tests 1 to 3."""
        for secret, public, message, signature in (
            ("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60", "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a", "",
             "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b"),
            ("4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb", "3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c", "72",
             "92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00"),
            ("c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7", "fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025", "af82",
             "6291d657deec24024827e69c3abe01a30ce548a284743a445e3680d7db5ac3ac18ff9b538d16f290ae67f760984dc6594a7c15e9716ed28dc027beceea1ec40a"),
        ):
            k, p, m, s = map(bytes.fromhex, (secret, public, message, signature))
            self.assertEqual((self.sign.public_of(k), self.sign.sign(k, m)), (p, s))
            self.assertTrue(self.sign.verify(p, m, s))
            self.assertFalse(self.sign.verify(p, m + b"x", s))
            self.assertFalse(self.sign.verify(p, m, s[:32] + (int.from_bytes(s[32:], "little") + self.sign.L).to_bytes(32, "little")))

    def test_both_programs_know_the_same_keys(self):
        here, helper = self.sign.LISTS
        self.sign.keys()
        if helper.is_file():
            self.assertEqual(here.read_text("utf-8"), helper.read_text("utf-8"))

    def test_an_unsigned_helper_is_not_used(self):
        import base64
        import hashlib
        import tempfile
        from pathlib import Path
        from types import SimpleNamespace
        from updaters import studio_release as r
        secret, program = bytes(range(32)), b"MZ the helper"
        own = base64.b64encode(self.sign.sign(secret, self.sign._message(program)))
        for given, fine in ((own, True), (None, False), (base64.b64encode(bytes(64)), False)):
            with tempfile.TemporaryDirectory() as home:
                assets = [{"name": r.EXE, "digest": "sha256:" + hashlib.sha256(program).hexdigest(), "browser_download_url": "exe"}]
                assets += [{"name": r.EXE + ".sig", "browser_download_url": "sig"}] if given else []

                def download(url, to, *_):
                    to.parent.mkdir(parents=True, exist_ok=True)
                    to.write_bytes(program)
                ctx = SimpleNamespace(studio=Path(home), download=download, sha256=lambda p: hashlib.sha256(p.read_bytes()).hexdigest(),
                                      http_get=lambda url: given if url == "sig" else json.dumps([{"assets": assets}]).encode())
                with mock.patch.object(r.sign, "keys", return_value=[self.sign.public_of(secret)]), \
                        mock.patch.object(r, "os", SimpleNamespace(name="nt", environ={}, replace=os.replace)):
                    if fine:
                        exe = r._exe({"repo": "x/y"}, ctx)
                        self.assertEqual(exe.read_bytes(), program)
                        exe.write_bytes(b"MZ something else")       # changed on the PC afterwards: fetched again
                        self.assertEqual(r._exe({"repo": "x/y"}, ctx).read_bytes(), program)
                    else:
                        with self.assertRaisesRegex(OSError, "signature"):
                            r._exe({"repo": "x/y"}, ctx)
                        self.assertFalse((Path(home) / r.WORK / r.EXE).exists())


if __name__ == "__main__":
    unittest.main()
