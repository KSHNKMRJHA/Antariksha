import subprocess
import sys
import unittest
from datetime import datetime, timezone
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


if __name__ == "__main__":
    unittest.main()
