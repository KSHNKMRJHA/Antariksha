"""The real page in Chromium. One browser for all tests; where there is no graphics chip it draws in software, slowly."""
import glob
import json
import os
import unittest

from tests.support import USER, Server

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

READY = "() => window.__antariksha?.scene && window.__antarikshaShell && window.__antarikshaStudio && document.querySelector('#sceneLoad.loaded')"
# not mistakes of the page: missing optional media, chatter of the graphics driver, requests cut off by a reload
QUIET = ("GL Driver Message", "Texture has been resized", "Failed to load resource", "ERR_ABORTED")
STUDIO, SHELL = "window.__antarikshaStudio", "window.__antarikshaShell"
DELHI = {"lat": 28.6139, "lon": 77.209, "name": "New Delhi"}


@unittest.skipUnless(sync_playwright, "needs playwright")
class Page(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s = Server()
        cls.addClassCleanup(cls.s.close)
        cls.play = sync_playwright().start()
        cls.addClassCleanup(cls.play.stop)
        exe = os.getenv("CHROMIUM") or next(iter(sorted(glob.glob("/opt/pw-browsers/chromium-*/chrome-linux*/chrome"), reverse=True)), None)
        try:
            cls.browser = cls.play.chromium.launch(executable_path=exe, args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        except Exception as exc:
            raise unittest.SkipTest(f"no Chromium: {exc}")
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        for f in (*USER.glob("prefs*"), *USER.glob("bookmarks*")):      # the place is kept there too, not only in the browser
            f.unlink()
        self.s.json("POST", "/api/studio/prefs", {"_v": 4, "quality": "battery"})
        for v in self.s.json("GET", "/api/studio/state")[1]["views"]:
            self.s.json("POST", "/api/studio/state", {"views": [{"remove": v["id"]}]})
        import tara_memory
        tara_memory.act({"do": "setup", "values": {}})
        self.context = self.browser.new_context(viewport={"width": 760, "height": 480}, service_workers="block")
        self.addCleanup(self.context.close)
        self.context.route("**/*", lambda r: r.continue_() if r.request.url.startswith((f"http://127.0.0.1:{self.s.port}", "data:", "blob:")) else r.abort())
        self.context.add_init_script(f"""if (!localStorage.getItem('antariksha.place.v1')) {{ localStorage.setItem('antariksha.studio.tourSeen', '1');
            localStorage.setItem('antariksha.place.v1', '{json.dumps(DELHI)}'); }}""")
        self.errors = []

    def open(self):
        p = self.context.new_page()
        p.on("pageerror", lambda e: self.errors.append(str(e)))
        p.on("console", lambda m: self.errors.append(m.text) if m.type == "error" and not any(q in m.text for q in QUIET) else None)
        p.goto(f"http://127.0.0.1:{self.s.port}/", wait_until="commit")
        return self.ready(p)

    def ready(self, p):
        p.wait_for_function(READY, timeout=60_000)
        p.wait_for_timeout(1500)
        return p

    def place(self, p):
        o = p.evaluate("() => window.__antariksha.getObserver()")
        return round(o["lat"], 2), round(o["lon"], 2)

    def views(self):
        return [b["name"] for b in self.s.json("GET", "/api/studio/bookmarks")[1]["bookmarks"]]

    def save_view(self, p, name):
        p.bring_to_front()
        p.evaluate(f"() => {{ {STUDIO}.saveBookmark(); }}")
        p.fill(".win form input", name)
        p.keyboard.press("Enter")
        p.wait_for_timeout(700)

    def test_end_screen(self):
        """Save and close: the day fades into the night, the Moon of tonight is named, and the window closes itself."""
        p = self.open()
        self.context.route("**/api/studio/shutdown", lambda r: r.fulfill(json={"ok": True}))       # the other tests need the server
        p.evaluate("() => { window.close = () => { window.closedItself = true; }; document.querySelector('#leave').click(); }")
        p.wait_for_selector(".studio-exit-pop:not([hidden])")
        p.evaluate("() => document.querySelector('[data-exit-go]').click()")
        p.wait_for_selector(".studio-end", timeout=20_000)
        self.assertEqual(p.evaluate("() => [...document.querySelectorAll('.studio-end img')].map((i) => i.naturalWidth > 0)"), [True] * 3)
        self.assertRegex(p.inner_text(".studio-end-moon"), r"Moon")
        box = p.evaluate("() => { const r = document.querySelector('.studio-end-card').getBoundingClientRect(); return [r.top >= 0, r.bottom <= innerHeight]; }")
        self.assertEqual(box, [True, True])
        p.wait_for_function("() => window.closedItself", timeout=15_000)
        self.assertEqual(self.errors, [])

    def test_card_and_window_say_the_same_rising_times(self):
        p = self.open()
        p.evaluate(f"{SHELL}.win('rise')")
        row = p.locator('[data-w=moon] td')
        row.first.wait_for()
        window = [row.nth(i).inner_text() for i in range(3)]
        day = p.evaluate("() => window.__antarikshaDayOf('moon', Date.now())")
        self.assertEqual([t if t != "none" else "not this day" for t in window], [day["rise"], day["top"], day["set"]])
        p.evaluate("() => window.__antariksha.selectObject('moon')")
        card = p.locator('.detail-riseset b')
        card.first.wait_for(state="attached", timeout=15_000)
        self.assertEqual([card.nth(i).text_content() for i in range(3)], [day["rise"], day["top"], day["set"]])

    def test_starts_opens_windows_and_ignores_keys_while_typing(self):
        p = self.open()
        state = f"() => JSON.stringify([window.__antariksha.getMode(), window.__antariksha.getLayer('labels'), {STUDIO}.prefs.theme, {STUDIO}.prefs.zen, {STUDIO}.overlays.size, window.__antarikshaClock.playing])"
        before = p.evaluate(state)
        p.keyboard.press("Control+k")
        p.keyboard.type("qhlcmvtz 123[]", delay=10)
        self.assertEqual(p.input_value("#q"), "qhlcmvtz 123[]")
        self.assertEqual(p.evaluate(state), before)
        p.keyboard.press("Escape")
        for name in ("keys", "about", "date", "saved", "rise", "constellations"):
            p.evaluate(f"n => {{ {SHELL}.win(n); }}", name)
        p.evaluate(f"() => {{ {SHELL}.settings(); }}")
        p.wait_for_timeout(1000)
        self.assertEqual(p.locator("#wins .win:not(.out)").count(), 7)
        for tab in p.locator(".win[aria-label=Settings] .side button").all():
            tab.evaluate("b => b.click()")
            self.assertGreater(p.locator(".win[aria-label=Settings] .rows > *").count(), 0, tab.inner_text())
        for _ in range(8):
            p.keyboard.press("Escape")
        p.wait_for_timeout(500)
        self.assertEqual(p.locator("#wins .win:not(.out)").count(), 0)
        self.assertNotRegex(p.evaluate("() => document.body.innerText"), r"\b(undefined|NaN|\[object Object\])\b")
        self.assertEqual(self.errors, [])

    def test_settings_and_place_survive_a_reload(self):
        p = self.open()
        p.evaluate(f"() => {{ {STUDIO}.setPref('theme', 'aurora'); }}")
        for _ in range(300):                                 # until the server has it; closing earlier is A6-4
            if self.s.json("GET", "/api/studio/prefs")[1]["prefs"].get("theme") == "aurora":
                break
            p.wait_for_timeout(100)
        p.reload(wait_until="commit")
        self.ready(p)
        self.assertEqual(p.evaluate(f"() => {STUDIO}.prefs.theme"), "aurora")
        self.assertEqual(self.errors, [])

    def test_a_place_chosen_while_an_answer_is_on_its_way(self):
        """/api/positions repeats the place it was asked for, and the page takes that as the place of the person although another was chosen meanwhile."""
        p = self.open()
        p.wait_for_timeout(1500)
        p.evaluate("""async () => {
            const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), f = window.fetch, { usePlace } = await import('/ui/glass/place.js');
            window.fetch = async (u, o) => { const a = await f(u, o); if (String(u).includes('/api/positions')) await wait(800); return a; };
            window.__antariksha.syncEpoch(new Date()); await wait(100);
            usePlace({ lat: 51.5074, lon: -0.1278, name: 'London' }); }""")
        p.wait_for_timeout(4000)
        self.assertEqual(self.place(p), (51.51, -0.13))

    def test_putting_settings_back_leaves_the_place(self):
        """The first value of the place is that of the empty form, Jakarta."""
        p = self.open()
        p.wait_for_timeout(1500)
        self.assertEqual(self.place(p), (28.61, 77.21), "the start itself")
        p.evaluate(f"() => {{ {SHELL}.run('act:reset'); }}")
        p.wait_for_timeout(1000)
        self.assertEqual(self.place(p), (28.61, 77.21), "asking alone changes nothing")
        p.locator("[data-yes]").click()
        p.wait_for_timeout(2500)
        self.assertEqual(self.place(p), (28.61, 77.21))

    def test_two_windows_keep_each_others_saved_views(self):
        """Every window sends its own whole list; the last one wins."""
        a, b = self.open(), self.open()
        self.save_view(a, "first window")
        self.save_view(b, "second window")
        self.assertEqual(sorted(self.views()), ["first window", "second window"])

    def test_a_change_just_before_closing_is_kept(self):
        """The server gets it 0.4 s later, and at the next start the server's older copy wins over the newer one in the window."""
        p = self.open()
        p.evaluate(f"() => {{ {STUDIO}.setPref('theme', 'saffron'); }}")
        p.wait_for_timeout(100)
        p.reload(wait_until="commit")
        self.ready(p)
        self.assertEqual(p.evaluate(f"() => {STUDIO}.prefs.theme"), "saffron")

    def test_a_saved_view_opens_the_same_catalogue(self):
        """Only the mode is kept, not which of the 34 catalogues."""
        p = self.open()
        p.evaluate(f"() => {{ {SHELL}.run('uni:exoplanets'); }}")
        p.wait_for_function("() => window.__antariksha.getUniverseCatalog() === 'exoplanets'", timeout=20_000)
        self.save_view(p, "Exoplanets")
        p.evaluate(f"() => {{ {SHELL}.run('uni:stars'); }}")
        p.wait_for_function("() => window.__antariksha.getUniverseCatalog() === 'stars'", timeout=20_000)
        p.evaluate(f"() => {{ {STUDIO}.applyBookmark({STUDIO}.bookmarks[0].id); }}")
        p.wait_for_timeout(2500)
        self.assertEqual(p.evaluate("() => window.__antariksha.getUniverseCatalog()"), "exoplanets")

    def test_a_view_that_could_not_be_saved_is_not_called_saved(self):
        p = self.open()
        p.route("**/api/studio/state", lambda r: r.fulfill(status=500, json={"error": "disk full"}) if r.request.method == "POST" else r.continue_())
        self.save_view(p, "lost")
        self.assertNotIn("Saved view", p.inner_text("#note"))

    def test_a_drag_goes_on_at_the_edge_of_the_screen(self):
        """In full screen the pointer stops at the edge; the view must not stop with it. (Here the screen is as big as the page.)"""
        p = self.open()
        p.evaluate("""() => { window.__x = []; document.querySelector('.three-canvas').addEventListener('pointermove', (e) => e.buttons && __x.push(e.clientX)) }""")
        free = p.evaluate("""() => { for (let y = innerHeight - 150; y > 60; y -= 15) for (let x = 340; x > 120; x -= 20) if ([0, 1, 2, 3].every((k) => document.elementFromPoint(x - k * 8, y)?.matches('.three-canvas'))) return [x, y] }""")
        for edge, goes_on in ((0, True), (40, False)):
            p.evaluate("() => { __x.length = 0 }")
            p.mouse.move(*free); p.mouse.down(); p.mouse.move(edge, free[1], steps=5); p.wait_for_timeout(1200)
            held = p.evaluate("() => Math.min(...__x)")
            p.mouse.move(edge + 30, free[1]); step = p.evaluate("() => __x.at(-1) - __x.at(-2)")
            p.mouse.up(); n = p.evaluate("() => __x.length"); p.wait_for_timeout(300)
            self.assertEqual(held < -20, goes_on, held)
            self.assertAlmostEqual(step, 30, delta=1, msg="it jumped on the way back")
            self.assertEqual(n, p.evaluate("() => __x.length"), "it goes on after the button was let go")

    def test_taras_button_offers_chat_call_and_more(self):
        """Bottom left, an icon alone. What it opens stays on the screen, also with larger text; her small chat goes back into it."""
        p = self.open()
        p.set_viewport_size({"width": 1366, "height": 768})
        words = lambda: [t.split("\n")[0] for t in p.locator(".menu:not(.out) button").all_inner_texts()]
        p.locator("#tara").click()
        self.assertEqual(words(), ["Chat", "Call", "More"])
        p.locator("#tara").click()
        self.assertEqual(words(), [], "the second press closes it")
        p.locator("#tara").click()
        p.locator(".menu:not(.out) button", has_text="More").click()
        self.assertEqual(words(), ["New chat", "Chat history", "My plans", "Tara's settings"])
        p.locator(".menu:not(.out) button", has_text="Chat history").click()
        p.locator(".taracard").wait_for()
        p.wait_for_timeout(600)
        chat, card = p.locator(".chatwin").bounding_box(), p.locator(".taracard").bounding_box()
        self.assertGreaterEqual(card["x"], chat["x"] + chat["width"])
        p.locator(".chatwin [aria-label='Make small']").click()
        p.locator(".chatwin.gs-min").wait_for(state="attached")
        self.assertEqual(p.locator("#chips > :visible").count(), 0)
        p.evaluate("() => document.documentElement.style.setProperty('--ui', '1.3')")
        p.locator("#tara").click()
        p.wait_for_timeout(500)
        box = p.locator(".menu:not(.out)").bounding_box()
        self.assertLessEqual(box["y"] + box["height"], 768)
        p.locator(".menu:not(.out) button", has_text="Chat").click()
        p.wait_for_timeout(500)
        self.assertLess(p.locator(".chatwin:not(.gs-min)").bounding_box()["x"], 200, "it comes back where it was")
        self.assertEqual(self.errors, [])

    def test_the_map_of_the_sky_is_only_there_near_the_sun(self):
        # the lines come from the big data, so the page gets one constellation here
        line = {"id": "ORI", "abbr": "ORI", "name": "Orion", "label": True, "centroid": [90, 0, 0], "points": [[90, 0, 0], [88, 9, 9]]}
        art = {"id": "ORI", "name": "Orion", "position": [90, 0, 0], "axisU": [0, 1, 0], "axisV": [0, 0, 1], "imageUrl": "/brand-icon-192.png"}
        self.context.route("**/api/openspace/constellations", lambda r: r.fulfill(json={"lines": [line], "boundaries": [], "figures": [line], "artwork": [art]}))
        p = self.open()
        state = """() => { const s = window.__antariksha.scene, sky = s.studio().skyAnchor.children, of = (n) => sky.find((c) => c.userData.layer === n);
            const c = of('constellations'), z = of('eclipticBand'), line = c.children.filter((x) => x.isLine).at(-1), art = c.children.find((x) => x.isGroup);
            return { on: window.__antariksha.getLayer('constellations'), map: c.visible, band: z.visible, line: +line.material.opacity.toFixed(2), art: +art.children[0].material.opacity.toFixed(2), hidden: s.skyMapHidden,
                name: Boolean(document.querySelector('.extra-label.constellation:not(.is-hidden)')) }; }"""
        def at(parsecs):
            p.evaluate("""(d) => { const s = window.__antariksha.scene, S = s.studio(); S.camera.position.setLength(d); S.controls.target.set(0, 0, 0); S.controls.update();
                S.controls.target.copy(S.camera.position).add(new S.THREE.Vector3(1, 0, 0).applyQuaternion(S.skyAnchor.quaternion).multiplyScalar(d)); }""", parsecs)
            p.wait_for_timeout(2500)
            p.evaluate("() => document.querySelector('.win [data-yes], .win [aria-label=Close]')?.click()")      # Tara's hello lies over the middle
            p.wait_for_timeout(700)
            return p.evaluate(state)
        p.evaluate("() => { window.__antariksha.setLayer('eclipticBand', true); window.__antariksha.scene.setConstellationOptions({ artwork: true, artOpacity: .5 }); }")
        p.wait_for_timeout(2500)
        home = p.evaluate(state)
        self.assertEqual((home["map"], home["band"], home["line"], home["art"], home["hidden"]), (True, True, 0.52, 0.5, False))
        p.evaluate("() => window.__antariksha.setAtlasMode('universe', true)")
        # the camera is put in its place again when the catalogue has come, and flies for a moment
        p.wait_for_function("() => window.__antariksha.getRecords().length > 1000 && document.querySelector('#dataStatus.ready')", timeout=60_000)
        p.wait_for_timeout(3000)
        near = at(1)
        self.assertEqual((near["map"], near["band"], near["line"], near["art"], near["hidden"], near["name"]), (True, True, 0.52, 0.5, False, True))
        far = at(300)
        self.assertEqual((far["on"], far["map"], far["band"], far["art"], far["hidden"], far["name"]), (True, False, False, 0, True, False))
        p.evaluate(f"() => {SHELL}.viewCard('figures')")
        p.wait_for_timeout(1200)
        self.assertIn("near the Sun", p.inner_text("[data-live=figures]"))
        self.assertTrue(0 < at(5)["line"] < 0.52)
        at(1)
        self.assertEqual(p.inner_text("[data-live=figures]"), "")
        # one unit is a megaparsec in the map of galaxies: one unit away the map is gone
        p.evaluate("() => window.__antariksha.scene.setUniverse([{ x: 3, y: 0, z: 0, name: 'A galaxy' }], false, 'galaxies', 3, true, 'megaparsecs')")
        self.assertFalse(at(1)["map"])
        # a constellation from the search is shown where it is true
        p.evaluate(f"() => {SHELL}.search(true)")
        p.fill("#q", "Orion")
        p.wait_for_timeout(500)
        p.keyboard.press("Enter")
        p.wait_for_timeout(3500)
        self.assertEqual(p.evaluate("() => window.__antariksha.getMode()"), "solar")
        self.assertTrue(p.evaluate(state)["map"])
        self.assertEqual(self.errors, [])

    def test_windows_stay_on_the_screen_when_it_gets_smaller(self):
        p = self.open()
        p.set_viewport_size({"width": 1500, "height": 900})
        p.evaluate(f"() => {{ {SHELL}.settings(); }}")
        p.wait_for_timeout(500)
        p.set_viewport_size({"width": 1000, "height": 650})
        p.wait_for_timeout(500)
        box = p.locator(".win[aria-label=Settings] .bar [data-close]").bounding_box()
        self.assertLessEqual(box["x"] + box["width"], 1000)


if __name__ == "__main__":
    unittest.main()
