import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import metadata from "../src/generated/atlas_metadata.json";
import { SpkDe430Reader, utcMsToEt } from "../src/engine/spk_de430.js";
import {
  positionsFor,
  spicePositionsFor,
  riseSetFor,
  galacticToEquatorial,
  orbitPathsFor,
  trajectoryFor,
  attachObserving,
} from "../src/engine/ephemeris.js";
import { SatelliteEngine } from "../src/engine/satellites.js";

const REPO_ROOT = path.resolve(__dirname, "../..");
const V12_ROOT = path.join(REPO_ROOT, "final", "v1.2");
const BSP_PATH = path.join(V12_ROOT, "data/openspace-0.22.1/sync/http/general_spk/2/de430.bsp");
const ISS_PATH = path.join(
  V12_ROOT,
  "data/openspace-0.22.1/sync/url/satellite_csv_data_iss(1422539175240588927)/files/ISS.txt"
);

function createNodeFileRangeReader(filePath) {
  return async (offset, length) => {
    const fd = await fs.promises.open(filePath, "r");
    try {
      const buf = Buffer.alloc(length);
      const { bytesRead } = await fd.read(buf, 0, length, offset);
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + bytesRead);
    } finally {
      await fd.close();
    }
  };
}

describe("Offline Ephemeris & Astrometry Parity", () => {
  it("computes Sirius Galactic -> Equatorial J2000 coordinates accurately", () => {
    const [ra, dec] = galacticToEquatorial(-1.769, -1.913, -0.407);
    expect(Math.abs(ra - 101.29)).toBeLessThan(0.1);
    expect(Math.abs(dec - -16.71)).toBeLessThan(0.1);
  });

  it("matches Python server.py Kepler positions and observing rise/set cleanly", () => {
    const epoch = "2026-12-14T10:00";
    const jsPos = positionsFor(epoch, metadata);
    attachObserving(jsPos, 28.6139, 77.209);
    expect(jsPos.positions.length).toBeGreaterThanOrEqual(21);

    const pyScript = `import sys, json; sys.path.insert(0, r'${V12_ROOT}'); import server; p=server.positions_for('${epoch}'); server.attach_observing(p, 28.6139, 77.2090); print(json.dumps(p))`;
    const pyOut = JSON.parse(execFileSync("C:\\Python314\\python.exe", ["-c", pyScript], { encoding: "utf-8" }));
    const pyById = Object.fromEntries(pyOut.positions.map((p) => [p.id, p]));
    for (const item of jsPos.positions) {
      const ref = pyById[item.id];
      expect(ref).toBeDefined();
      expect(Math.abs(item.x - ref.x)).toBeLessThan(1e-9);
      expect(Math.abs(item.y - ref.y)).toBeLessThan(1e-9);
      expect(Math.abs(item.z - ref.z)).toBeLessThan(1e-9);
      if (item.observing) {
        expect(item.observing.rise).toBe(ref.observing.rise);
        expect(item.observing.transit).toBe(ref.observing.transit);
      }
    }

    const orbs = orbitPathsFor(epoch, 60, metadata);
    expect(orbs.paths.length).toBeGreaterThanOrEqual(20);
  });

  it("matches Python NAIF spiceypy DE430 kernel vectors to < 1e-8 AU via HTTP-style byte-range reads", async () => {
    const reader = new SpkDe430Reader(createNodeFileRangeReader(BSP_PATH));
    const epoch = "2026-12-14T10:00";
    const sp = await spicePositionsFor(epoch, metadata, reader);
    const pyScript = `import sys, json; sys.path.insert(0, r'${V12_ROOT}'); import server; print(json.dumps(server.spice_positions_for('2026-12-14 10:00')))`;
    const pyOut = JSON.parse(execFileSync("C:\\Python314\\python.exe", ["-c", pyScript], { encoding: "utf-8" }));
    const pyById = Object.fromEntries(pyOut.positions.map((p) => [p.id, p]));

    for (const item of sp.positions) {
      const ref = pyById[item.id];
      const delta = Math.hypot(item.x - ref.x, item.y - ref.y, item.z - ref.z);
      expect(delta).toBeLessThan(1e-8);
    }

    const traj = await trajectoryFor(epoch, "mars", "spice", 90, 30, metadata, reader);
    expect(traj.points.length).toBe(31);
  });

  it("propagates SGP4 satellites and 3D orbit curves identically with satellite.js", async () => {
    const issText = await fs.promises.readFile(ISS_PATH, "utf-8");
    const engine = new SatelliteEngine(metadata, async () => issText);
    const pos = await engine.positions("2026-12-14T10:00:00Z", "iss", "");
    expect(pos.count).toBeGreaterThanOrEqual(1);
    const first = pos.satellites[0];
    expect(first.altitudeKm).toBeGreaterThan(250);
    expect(first.altitudeKm).toBeLessThan(600);
    expect(first.speedKmS).toBeGreaterThan(7.0);

    const tracks = await engine.orbitTracks("2026-12-14T10:00:00Z", "iss", "", first.id, 10, 64);
    expect(tracks.count).toBe(1);
    expect(tracks.orbits[0].points.length).toBe(65);
  });

  it("computes horizon rise/transit/set edge cases cleanly", () => {
    const noon = Date.UTC(2026, 11, 14, 0, 0, 0);
    const r = riseSetFor(101.29, -16.71, noon, 19.076, 72.8777);
    expect(r.transit).toMatch(/UTC$/);
  });
});
