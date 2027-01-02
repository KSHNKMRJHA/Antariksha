import subprocess
import sys
import json
import os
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


if __name__ == "__main__":
    unittest.main()