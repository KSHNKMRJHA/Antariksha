"""Automated verification tests for Antariksha server, math, and API routes."""

from __future__ import annotations

import json
import math
import threading
import unittest
from datetime import datetime, timezone
from http.server import ThreadingHTTPServer
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener

import server


class CoreAstronomyTests(unittest.TestCase):
    def test_galactic_to_equatorial_sirius(self) -> None:
        # Sirius Galactic coordinates in parsecs (l=227.23 deg, b=-8.89 deg)
        ra, dec = server.galactic_to_equatorial(-1.769, -1.913, -0.407)
        self.assertAlmostEqual(ra, 101.29, delta=0.1)
        self.assertAlmostEqual(dec, -16.71, delta=0.1)

    def test_supergalactic_to_galactic_andromeda(self) -> None:
        gx, gy, gz = server.supergalactic_to_galactic(0.718, -0.324, 0.183)
        self.assertAlmostEqual(gx, -0.381, delta=0.02)
        self.assertAlmostEqual(gy, 0.646, delta=0.03)
        self.assertAlmostEqual(gz, -0.302, delta=0.02)

    def test_constellation_lookup_covers_mixed_case_and_serpens(self) -> None:
        for abbr in ("UMA", "UMI", "CMA", "CMI", "CVN", "CRB", "SER1", "SER2", "TRA"):
            self.assertIn(abbr, server.CONSTELLATION_LOOKUP)
            self.assertNotEqual(server.CONSTELLATION_LOOKUP[abbr], abbr)

    def test_speck_record_handles_inline_labels_and_pipe_fallbacks(self) -> None:
        h2_line = "7799.49 88.35 -10.89 11.71 25440.19 G000.649-00.080; Sgr B2"
        rec_h2 = server.speck_record(h2_line, "speck:h2.speck")
        self.assertIsNotNone(rec_h2)
        self.assertEqual(rec_h2[3], "G000.649-00.080; Sgr B2")

        pn_line = "4261.37 0.42 -138.69 13906.09 # -- | PHRJ1752-2953"
        rec_pn = server.speck_record(pn_line, "nebulae")
        self.assertIsNotNone(rec_pn)
        self.assertEqual(rec_pn[3], "PHRJ1752-2953")

    def test_kepler_positions_and_trajectory_clamping(self) -> None:
        pos = server.positions_for("2026-12-13T10:00")
        self.assertGreaterEqual(len(pos["positions"]), 21)
        by_id = {item["id"]: item for item in pos["positions"]}
        for dwarf in ("vesta", "haumea", "makemake", "eris", "orcus", "quaoar", "gonggong", "sedna"):
            self.assertIn(dwarf, by_id)
        server.attach_observing(pos, -6.2088, 106.8456)
        sun = next(item for item in pos["positions"] if item["id"] == "sun")
        self.assertNotIn("tonight", sun["observing"]["status"].lower())

        # Near lower Kepler bound (1800) with 365-day window should clamp instead of failing
        traj = server.trajectory_for("1800-06-01T00:00", "earth", "kepler", days=365, samples=60)
        self.assertGreaterEqual(len(traj["points"]), 2)

    def test_static_path_allowlist(self) -> None:
        allowed = [
            "/",
            "/index.html",
            "/app.js",
            "/scene.js",
            "/styles.css",
            "/favicon.svg",
            "/brand-icon.png",
            "/brand-icon-192.png",
            "/site.webmanifest",
            "/vendor/three/build/three.module.js",
            "/data/openspace-0.22.1/sync/http/earth_textures/",
            "/data/v2_cards/cards.json",
            "/data/v2_cards/sky_catalog.json",
            "/data/v2_cards/media/constellations/orion.svg",
        ]
        blocked = [
            "/.git/HEAD",
            "/.env",
            "/server.py",
            "/tools/import_openspace.ps1",
            "/vendor/three/../../server.py",
            "/%2eenv",
            "/sample/Google Earth.html",
        ]
        for path in allowed:
            self.assertTrue(server.AtlasHandler._is_allowed_static_path(path), path)
        for path in blocked:
            self.assertFalse(server.AtlasHandler._is_allowed_static_path(path), path)


class OpenSpaceBundleTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        if not server.OPENSPACE_ROOT.is_dir():
            raise unittest.SkipTest("Local OpenSpace bundle is not present.")

    def test_spice_vs_kepler_agreement_and_clamping(self) -> None:
        if server.spice is None:
            self.skipTest("SPICE runtime unavailable.")
        sp = {p["id"]: p for p in server.spice_positions_for("2026-12-13 10:00")["positions"]}
        kp = {p["id"]: p for p in server.positions_for("2026-12-13 10:00")["positions"]}
        for body_id in ("mercury", "venus", "earth", "mars", "jupiter", "saturn"):
            delta = math.dist(
                (sp[body_id]["x"], sp[body_id]["y"], sp[body_id]["z"]),
                (kp[body_id]["x"], kp[body_id]["y"], kp[body_id]["z"]),
            )
            self.assertLess(delta, 0.05, f"{body_id} SPICE/Kepler delta={delta}")
        traj = server.trajectory_for("1850-06-01T00:00", "mars", "spice", days=365, samples=60)
        self.assertGreaterEqual(len(traj["points"]), 2)

    def test_constellations_all_mapped(self) -> None:
        data = server.openspace_constellations()
        labels = [item for item in data["lines"] if item.get("label")]
        self.assertEqual(len(labels), 89)
        unmapped = [item["id"] for item in labels if item["id"] == item["name"]]
        self.assertEqual(unmapped, [])
        self.assertGreaterEqual(len(data.get("figures", [])), 88)
        self.assertGreaterEqual(len(data.get("boundaries", [])), 80)
        self.assertGreaterEqual(len(data.get("artwork", [])), 50)

    def test_universe_units_and_galactic_ra_dec(self) -> None:
        stars = server.universe_points("stars", 0, 20, "Sirius")
        sirius = next(p for p in stars["points"] if p.get("properName") == "Sirius")
        self.assertEqual(sirius["unit"], "pc")
        self.assertAlmostEqual(sirius["ra"], 101.29, delta=0.2)
        self.assertAlmostEqual(sirius["dec"], -16.71, delta=0.2)

        galaxies = server.universe_points("galaxies", 0, 5, "")
        self.assertEqual(galaxies["units"], "megaparsecs")
        self.assertGreater(galaxies["points"][0]["distancePc"], 1000.0)
        self.assertIn("distanceMpc", galaxies["points"][0])
        self.assertTrue(any(p.get("textureFile") and len(p.get("orientation", [])) == 6 for p in galaxies["points"]))

    def test_satellite_3d_telemetry_and_orbits(self) -> None:
        sats = server.satellite_positions("2026-12-13T10:00", "iss")
        self.assertGreaterEqual(sats["count"], 1)
        first = sats["satellites"][0]
        for field in ("latitude", "longitude", "altitudeKm", "vx", "vy", "vz", "inclinationDeg", "speedKmS", "periodMinutes", "apogeeKm", "perigeeKm"):
            self.assertIn(field, first)
        orbits = server.satellite_orbit_tracks("2026-12-13T10:00", "iss", "", first["id"], 10, 64)
        self.assertGreaterEqual(orbits["count"], 1)
        self.assertEqual(len(orbits["orbits"][0]["points"]), 65)


class _QuietAtlasHandler(server.AtlasHandler):
    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        return


class HttpServerIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), _QuietAtlasHandler)
        cls.port = cls.httpd.server_address[1]
        cls.opener = build_opener(ProxyHandler({}))
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def get_json(self, path: str) -> dict:
        with self.opener.open(f"http://127.0.0.1:{self.port}{path}", timeout=5) as resp:
            self.assertEqual(resp.status, 200)
            return json.loads(resp.read().decode("utf-8"))

    def test_core_endpoints(self) -> None:
        health = self.get_json("/health")
        self.assertEqual(health["status"], "ok")
        self.assertEqual(health.get("version"), "1.2.0")
        self.assertTrue(health.get("v2Cards"))
        self.assertTrue(health.get("v2SkyCatalog"))

        v2_cards = self.get_json("/api/v2/cards")
        self.assertEqual(v2_cards["totalCards"], 354)
        self.assertEqual(len(v2_cards["cards"]), 354)
        self.assertEqual(v2_cards.get("language"), "en")
        sample_nasa = next(c for c in v2_cards["cards"] if c.get("imageUrl", "").endswith(".jpg"))
        sample_svg = next(c for c in v2_cards["cards"] if c.get("imageUrl", "").endswith(".svg"))
        for asset_url in (sample_nasa["imageUrl"], sample_svg["imageUrl"]):
            with self.opener.open(f"http://127.0.0.1:{self.port}{asset_url}", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertGreater(len(resp.read()), 100)

        sky_stars = self.get_json("/api/v2/sky-stars")
        self.assertGreaterEqual(sky_stars["starCount"], 3000)
        self.assertGreaterEqual(sky_stars["namedStarCount"], 300)
        self.assertEqual(len(sky_stars["constellationStars"]), 89)
        sirius = next(s for s in sky_stars["stars"] if s.get("name") == "Sirius")
        self.assertAlmostEqual(sirius["ra"], 101.29, delta=0.2)
        self.assertAlmostEqual(sirius["dec"], -16.71, delta=0.2)
        betelgeuse = next(s for s in sky_stars["stars"] if s.get("name") == "Betelgeuse")
        self.assertEqual(betelgeuse["constAbbr"], "ORI")

        catalog = self.get_json("/api/catalog")
        self.assertGreaterEqual(len(catalog["objects"]), 21)

        positions = self.get_json("/api/positions?epoch=2026-12-13T10:00&model=kepler")
        self.assertGreaterEqual(len(positions["positions"]), 21)

        orbits = self.get_json("/api/orbits?epoch=2026-12-13T10:00&samples=72")
        self.assertGreaterEqual(len(orbits["paths"]), 20)

        traj = self.get_json("/api/trajectory?epoch=2026-12-13T10:00&id=mars&model=kepler&days=90&samples=30")
        self.assertGreaterEqual(len(traj["points"]), 2)

        with patch.object(server, "_spice_ready", return_value=False):
            fallback_pos = self.get_json("/api/positions?epoch=2026-12-13T10:00&model=spice")
            self.assertEqual(fallback_pos.get("fallbackFrom"), "spice")
            self.assertEqual(fallback_pos.get("model"), "Keplerian approximation")
            fallback_traj = self.get_json("/api/trajectory?epoch=2026-12-13T10:00&id=mars&model=spice&days=90&samples=30")
            self.assertGreaterEqual(len(fallback_traj["points"]), 2)

        riseset = self.get_json("/api/riseset?ra=101.29&dec=-16.71&epoch=2026-12-13T10:00&lat=-90&lon=400")
        self.assertIn("transit", riseset)

        if server.OPENSPACE_ROOT.is_dir():
            stars = self.get_json("/api/openspace/universe?catalog=stars&limit=10&offset=0&q=Sirius")
            self.assertGreaterEqual(stars["total"], 1)
            sats = self.get_json("/api/openspace/satellites?epoch=2026-12-13T10:00&feed=iss")
            self.assertGreaterEqual(sats["count"], 1)
            orbits = self.get_json("/api/openspace/satellite-orbits?epoch=2026-12-13T10:00&feed=iss&limit=5&samples=48")
            self.assertGreaterEqual(orbits["count"], 1)
            self.assertGreaterEqual(len(orbits["orbits"][0]["points"]), 24)
            for cat in ("exoplanet-candidates", "white-dwarfs", "abell-clusters", "superclusters", "cosmic-voids", "galaxy-groups", "galaxy-clusters", "named-stars", "star-orbits"):
                cat_payload = self.get_json(f"/api/openspace/universe?catalog={cat}&limit=5&offset=0")
                self.assertGreater(cat_payload["total"], 10)
            names_payload = self.get_json("/api/openspace/universe-names?catalog=exoplanets&limit=25")
            self.assertGreater(names_payload["totalNamed"], 25)
            self.assertTrue(all("displayName" in item for item in names_payload["items"]))

    def test_blocked_paths_return_404(self) -> None:
        self.assertTrue(
            server.AtlasHandler.extensions_map.get(".js", "").startswith("text/javascript")
        )
        head_ok = Request(f"http://127.0.0.1:{self.port}/health", method="HEAD")
        with self.opener.open(head_ok, timeout=5) as resp:
            self.assertEqual(resp.status, 200)
        head_blocked = Request(f"http://127.0.0.1:{self.port}/server.py", method="HEAD")
        with self.assertRaises(HTTPError) as head_ctx:
            self.opener.open(head_blocked, timeout=5)
        head_ctx.exception.close()
        self.assertEqual(head_ctx.exception.code, 404)

        for path in ("/server.py", "/.git/HEAD"):
            with self.assertRaises(HTTPError) as ctx:
                self.opener.open(f"http://127.0.0.1:{self.port}{path}", timeout=5)
            ctx.exception.close()
            self.assertEqual(ctx.exception.code, 404)


if __name__ == "__main__":
    unittest.main()
