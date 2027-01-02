import base64
import json
import sys
import time
import unittest

from tests.support import USER, Server

PNG = "data:image/png;base64," + base64.b64encode(b"\x89PNG\r\n\x1a\n0000").decode()
AWAY = {"Origin": "http://example.com"}


class Api(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s = Server()
        cls.addClassCleanup(cls.s.close)

    def setUp(self):
        for f in (*USER.glob("prefs*"), *USER.glob("bookmarks*")):      # nothing left over from another test
            f.unlink()

    # ── settings and saved views ──
    def test_settings_come_back(self):
        self.assertEqual(self.s.json("POST", "/api/studio/prefs", {"theme": "aurora", "x": "हिन्दी"})[0], 200)
        self.assertEqual(self.s.json("GET", "/api/studio/prefs")[1]["prefs"], {"theme": "aurora", "x": "हिन्दी"})
        self.s.json("POST", "/api/studio/state", {"reset": int(time.time() * 1000)})

    def test_the_window_opens_in_full_screen_unless_switched_off(self):
        import studio_server
        from unittest.mock import patch
        for prefs, full in (({"_v": 4}, True), ({"_v": 4, "startFull": False}, False)):
            (USER / "prefs.json").write_text(json.dumps(prefs), "utf-8")
            with patch.object(studio_server, "_find_app_browser", lambda: "edge"), patch.object(studio_server.subprocess, "Popen") as start:
                studio_server._open_window("http://127.0.0.1/", True)
            self.assertEqual("--start-fullscreen" in start.call_args.args[0], full and sys.platform != "win32")     # Windows: engine/taskbar.py
        (USER / "prefs.json").unlink()
        self.assertEqual(self.s.json("POST", "/api/studio/full", {"on": "yes"})[0], 400)
        self.assertFalse(self.s.json("POST", "/api/studio/full", {"on": True})[1]["ok"])      # no window: said, not pretended

    def test_tap_and_drag_is_off_only_while_the_studio_is_in_front(self):
        import tempfile
        from pathlib import Path
        from touchpad import GET, SET, TAP_AND_DRAG, Touchpad
        pc = [1, 5, 0, 0b11001, 0b110111101, 2, 10, 50, 50, 0, 0]
        def ask(action, numbers):
            if action == GET:
                numbers[:] = pc
            elif action == SET:
                pc[:] = numbers
            return True
        note, before = Path(tempfile.mkdtemp()) / "user" / "note.txt", list(pc)
        pad = Touchpad(note, ask)
        pad.quiet(); pad.quiet()
        self.assertEqual([a ^ b for a, b in zip(pc, before)], [0, 0, 0, 0, TAP_AND_DRAG, 0, 0, 0, 0, 0, 0])
        self.assertTrue(note.is_file())
        Touchpad(note, ask).back()                                   # the Studio was ended hard: the next start puts it back
        self.assertEqual((pc, note.exists()), (before, False))
        pad.off = False; pc[4] &= ~TAP_AND_DRAG; own = list(pc)       # switched off by the person: it stays off
        pad.quiet(); pad.back()
        self.assertEqual((pc, note.exists()), (own, False))
        no = Touchpad(note, lambda *_: False); no.quiet(); no.back()   # an older Windows
        self.assertFalse(note.exists())

    def test_edges_bar_over_text_is_off_and_the_rest_of_its_settings_stay(self):
        import tempfile
        from pathlib import Path
        import taskbar
        with tempfile.TemporaryDirectory() as d:
            file = Path(d) / "Default" / "Preferences"
            taskbar.quiet(Path(d))
            self.assertEqual(json.loads(file.read_text("utf-8")), {"edge_quick_search": {"show_mini_menu": False}})
            file.write_text('{"a": {"b": "हि"}, "edge_quick_search": {"c": 1}}', "utf-8")
            taskbar.quiet(Path(d))
            self.assertEqual(json.loads(file.read_text("utf-8")), {"a": {"b": "हि"}, "edge_quick_search": {"c": 1, "show_mini_menu": False}})
            mics = lambda: json.loads(file.read_text("utf-8"))["profile"]["content_settings"]["exceptions"]["media_stream_mic"]
            taskbar.quiet(Path(d), "http://127.0.0.1:8020/", True)
            self.assertEqual([(k, v["setting"]) for k, v in mics().items()], [("http://127.0.0.1:8020,*", 1)])
            taskbar.quiet(Path(d), "http://127.0.0.1:8020/", False)
            self.assertEqual(mics(), {})
            file.write_text("broken", "utf-8")
            taskbar.quiet(Path(d))
            self.assertEqual(file.read_text("utf-8"), "broken")

    def test_only_web_addresses_are_opened(self):
        for url in ("file:///C:/Windows/win.ini", "calc.exe", "https://a.b/\"&calc", "javascript:alert(1)", "https://a b", None, 5):
            self.assertEqual(self.s.json("POST", "/api/studio/open-link", {"url": url})[0], 400, url)

    def test_wrong_kinds_are_refused_and_change_nothing(self):
        self.s.json("POST", "/api/studio/prefs", {"theme": "deep"})
        for body in ([], 5, None, "x"):
            self.assertEqual(self.s.json("POST", "/api/studio/prefs", body)[0], 400)
        self.assertEqual(self.s.ask("POST", "/api/studio/prefs", b"{broken")[0], 400)
        self.assertEqual(self.s.json("POST", "/api/studio/prefs", {"x": "y" * 300_000})[0], 400)
        self.assertEqual(self.s.json("GET", "/api/studio/prefs")[1]["prefs"], {"theme": "deep"})
        for body in ({}, 5, [{}] * 201):
            self.assertEqual(self.s.json("POST", "/api/studio/bookmarks", body)[0], 400)

    def test_unreadable_saved_views_are_put_aside(self):
        """Tara's chats do this already. Saved views are written over: one unreadable file and the next save deletes them all."""
        f = USER / "bookmarks.json"
        f.write_text('[{"name": "My eclipse"}, {"na', "utf-8")
        self.s.json("GET", "/api/studio/bookmarks")
        self.s.json("POST", "/api/studio/bookmarks", [{"name": "new"}])
        self.assertTrue(any("My eclipse" in p.read_text("utf-8") for p in USER.glob("*bookmarks*")))

    # ── who may ask ──
    def test_another_website_cannot_change_settings(self):
        """A page on the internet may send a plain text POST to 127.0.0.1 without asking. Films, Tara and shutdown refuse it, these do not."""
        self.s.json("POST", "/api/studio/prefs", {"theme": "deep"})
        for path, body in (("/api/studio/prefs", {"theme": "evil"}), ("/api/studio/bookmarks", []), ("/api/studio/updates", {"action": "nothing"})):
            status = self.s.ask("POST", path, json.dumps(body).encode(), {**AWAY, "Content-Type": "text/plain"})[0]
            with self.subTest(path):
                self.assertEqual(status, 403)

    def test_another_website_cannot_stop_the_studio(self):
        self.assertEqual(self.s.json("POST", "/api/studio/shutdown", {"confirm": True}, AWAY)[0], 403)
        self.assertEqual(self.s.ask("POST", "/api/studio/shutdown", b'{"confirm": true}', {"Content-Type": "text/plain"})[0], 403)
        self.assertEqual(self.s.json("POST", "/api/studio/shutdown", {})[0], 400)

    def test_tara_answers_this_pc_only(self):
        self.assertEqual(self.s.json("GET", "/api/tara")[0], 200)
        self.assertEqual(self.s.json("GET", "/api/tara", headers=AWAY)[0], 403)
        self.assertEqual(self.s.json("GET", "/api/tara", headers={"Host": "evil.example"})[0], 403)

    def test_unknown_update_actions_start_nothing(self):
        for body in ({"action": "format"}, {"action": "rollback", "run": "../../x"}, {}):
            self.assertIn("error", self.s.json("POST", "/api/studio/updates", body)[1])
        self.assertEqual(self.s.module.UPDATES["state"], "idle")

    # ── files ──
    def test_nothing_outside_the_page_is_served(self):
        for path in ("/studio_server.py", "/engine/tara.py", "/data/../studio_server.py", "/%2e%2e/%2e%2e/etc/passwd", "/user/prefs.json",
                     "/media/..%2f..%2fetc/passwd", "/media/%2e%2e%5c%2e%2e%5cstudio_server.py", "/ui/../../studio_server.py", "/.git/config"):
            with self.subTest(path):
                self.assertEqual(self.s.ask("GET", path)[0], 404)

    def test_page_is_never_kept_by_the_window(self):
        for path in ("/", "/app.js", "/ui/glass/shell.js"):
            status, h, _ = self.s.ask("GET", path, headers={"If-Modified-Since": "Fri, 01 Jan 2100 00:00:00 GMT"})
            self.assertEqual((status, h.get("Cache-Control")), (200, "no-cache"), path)

    def test_ranges(self):
        r = self.s.module._parse_range
        self.assertEqual([r(h, 100) for h in ("bytes=0-9", "bytes=90-", "bytes=-10", "bytes=50-999")], [(0, 9), (90, 99), (90, 99), (50, 99)])
        for h in ("bytes=100-", "bytes=9-3", "bytes=-0", "bytes=-", "bytes=a-b", "bytes=0-1,5-6", ""):
            self.assertIsNone(r(h, 100), h)

    def test_a_zero_byte_in_the_address(self):
        """Refused where the address isn't on the list."""
        self.assertEqual(self.s.ask("GET", "/%00")[0], 404)

    def test_a_zero_byte_under_an_open_folder(self):
        """open() raises ValueError, nobody catches it, the connection is dropped."""
        self.assertIn(self.s.ask("GET", "/ui/%00.js")[0], (400, 404))

    # ── pictures and films ──
    def test_a_picture_is_saved_once_for_each_press(self):
        a, b = (self.s.json("POST", "/api/studio/capture", {"image": PNG, "label": "../../Mars & Moon"})[1] for _ in range(2))
        self.assertNotEqual(a["file"], b["file"])
        self.assertRegex(a["file"], r"^antariksha-Mars-Moon-\d{8}-\d{6}\.png$")
        self.assertEqual(len(list((USER / "captures").glob("antariksha-Mars-Moon*"))), 2)

    def test_what_is_no_picture_is_refused(self):
        for body in ({}, [], {"image": "x"}, {"image": "data:image/png;base64,@@@"}, {"image": "data:text/html;base64,AAAA"}):
            self.assertEqual(self.s.json("POST", "/api/studio/capture", body)[0], 400, body)

    def test_a_picture_that_is_a_number(self):
        """re.match on a number raises TypeError, which is not in the list of errors that are answered."""
        self.assertEqual(self.s.ask("POST", "/api/studio/capture", {"image": 5})[0], 400)

    def test_pieces_of_a_film_follow_each_other(self):
        film = "/api/studio/film?name=antariksha-film-2026-01-02-030405.webm&from="
        self.assertEqual(self.s.json("POST", film + "0", b"abc")[1]["bytes"], 3)
        self.assertEqual(self.s.ask("POST", film + "0", b"abc")[0], 409)          # the same piece twice
        self.assertEqual(self.s.ask("POST", film + "9", b"abc")[0], 409)          # a gap
        self.assertEqual(self.s.json("POST", film + "3", b"def")[1]["bytes"], 6)
        self.assertEqual((USER / "captures" / "antariksha-film-2026-01-02-030405.webm").read_bytes(), b"abcdef")
        self.assertEqual(self.s.ask("POST", "/api/studio/film?name=../x.webm&from=0", b"abc")[0], 400)

    # ── numbers ──
    def test_wrong_numbers_and_dates_get_an_answer(self):
        for path in ("/api/positions?epoch=garbage", "/api/orbits?epoch=x", "/api/trajectory?epoch=2026-01-01&id=nosuch", "/api/trajectory?epoch=2026-01-01",
                     "/api/track?start=x", "/api/track?start=nan", "/api/track?start=1e18", "/api/moons?epoch=garbage", "/api/riseset?ra=x",
                     "/api/milkyway/volume?level=zzz", "/api/positions?epoch=1500-01-01&model=kepler"):
            with self.subTest(path):
                status, answer = self.s.json("GET", path)
                self.assertEqual((status, bool(answer["error"])), (400, True))

    def test_dates_that_a_time_zone_pushes_over_the_edge(self):
        """astimezone raises OverflowError; four other routes catch it, /api/positions and /api/riseset do not."""
        for path in ("/api/positions?epoch=0001-01-01T00:00:00%2B14:00", "/api/riseset?epoch=0001-01-01T00:00:00%2B14:00"):
            with self.subTest(path):
                self.assertEqual(self.s.ask("GET", path)[0], 400)

    def test_a_place_that_is_no_number(self):
        """Python's float() takes "nan"; the answer then holds NaN and no browser can read it."""
        for path in ("/api/positions?epoch=2026-01-01&model=kepler&lat=nan&lon=nan", "/api/riseset?ra=nan&dec=0"):
            with self.subTest(path):
                self.s.json("GET", path)


if __name__ == "__main__":
    unittest.main()
