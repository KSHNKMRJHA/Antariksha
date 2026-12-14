import metadata from "../generated/atlas_metadata.json";
import { SpkDe430Reader, createHttpRangeReader } from "../engine/spk_de430.js";
import {
  attachObserving,
  formatUtcDateTime,
  horizontalAngles,
  julianDateFromMs,
  orbitPathsFor,
  parseIsoUtcMs,
  positionsFor,
  riseSetFor,
  spicePositionsFor,
  trajectoryFor,
} from "../engine/ephemeris.js";
import { SatelliteEngine } from "../engine/satellites.js";
import { createV2CardsStore } from "../engine/v2_cards.js";

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function normalizeEpochForPositions(rawEpoch) {
  const ms = parseIsoUtcMs(rawEpoch);
  return formatUtcDateTime(ms);
}

export function installOfflineAtlasApi() {
  if (window.__antarikshaApiInstalled) return;
  window.__antarikshaApiInstalled = true;

  const origFetch = window.fetch.bind(window);

  const spkPath = "/data/openspace-0.22.1/sync/http/general_spk/2/de430.bsp";
  const httpRangeFallback = createHttpRangeReader(spkPath);
  let assetRangeSupported = true;
  const spkReader = new SpkDe430Reader(async (offset, length) => {
    if (assetRangeSupported) {
      const rangeUrl = `/api/openspace/asset-range?path=${encodeURIComponent(spkPath)}&offset=${offset}&length=${length}`;
      const res = await origFetch(rangeUrl);
      if (res.ok) {
        return res.arrayBuffer();
      }
      if (res.status === 404 || res.status === 405 || res.status === 501) {
        assetRangeSupported = false;
      } else {
        throw new Error(`DE430 asset-range failed (${res.status})`);
      }
    }
    return httpRangeFallback(offset, length);
  });
  let spiceCheckState = "unknown"; // unknown | ready | unavailable

  async function ensureSpkReady() {
    if (spiceCheckState === "unavailable") return false;
    if (spiceCheckState === "ready") return true;
    try {
      await spkReader.init();
      spiceCheckState = "ready";
      return true;
    } catch (err) {
      console.warn("DE430 SPK init failed:", err);
      spiceCheckState = "unavailable";
      return false;
    }
  }

  const v2Store = createV2CardsStore(async (url) => {
    const res = await origFetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  });

  const satEngine = new SatelliteEngine(metadata, async (url) => {
    const res = await origFetch(url);
    if (!res.ok) throw new Error(`Feed HTTP ${res.status}`);
    return res.text();
  });

  window.fetch = async (input, init) => {
    const rawUrl = typeof input === "string" ? input : input?.url || "";
    let url;
    try {
      url = new URL(rawUrl, window.location.origin);
    } catch {
      return origFetch(input, init);
    }
    const p = url.pathname;
    const params = url.searchParams;

    if (p === "/health") {
      return jsonResponse({
        status: "ok",
        version: "1.2.0",
        service: "antariksha-android-offline",
        openSpaceData: true,
        v2Cards: true,
        v2SkyCatalog: true,
        spice: spiceCheckState !== "unavailable",
        sgp4: true,
      });
    }

    if (p === "/api/catalog") {
      return jsonResponse({
        objects: metadata.bodies,
        source: "NASA and JPL object reference pages (offline bundle)",
        scope: "Selected Solar System objects",
      });
    }

    if (p === "/api/v2/cards") {
      const res = await v2Store.queryCards(params);
      return jsonResponse(res.body, res.status);
    }

    if (p === "/api/v2/sky-stars") {
      return jsonResponse(await v2Store.loadSkyCatalog());
    }

    if (p === "/api/positions") {
      let epoch;
      try {
        epoch = normalizeEpochForPositions(params.get("epoch") || "");
      } catch (err) {
        return jsonResponse({ error: err.message || "Use an ISO 8601 date and time." }, 400);
      }
      const model = params.get("model") || "kepler";
      let lat = Number(params.get("lat") ?? "-6.2088");
      let lon = Number(params.get("lon") ?? "106.8456");
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        lat = -6.2088;
        lon = 106.8456;
      }
      lat = Math.max(-89.5, Math.min(89.5, lat));
      lon = (((lon + 180) % 360) + 360) % 360 - 180;
      try {
        const useSpice = model === "spice" && (await ensureSpkReady());
        let payload = useSpice
          ? await spicePositionsFor(epoch, metadata, spkReader)
          : positionsFor(epoch, metadata);
        if (model === "spice" && !useSpice) {
          payload.fallbackFrom = "spice";
        }
        attachObserving(payload, lat, lon);
        return jsonResponse(payload);
      } catch (err) {
        return jsonResponse({ error: err.message || "Could not compute ephemeris." }, 400);
      }
    }

    if (p === "/api/riseset") {
      try {
        const raRaw = Number(params.get("ra") ?? "0");
        const decRaw = Number(params.get("dec") ?? "0");
        let lat = Number(params.get("lat") ?? "-6.2088");
        let lon = Number(params.get("lon") ?? "106.8456");
        if (![raRaw, decRaw, lat, lon].every(Number.isFinite)) {
          throw new Error("Provide numeric RA/Dec and observer coordinates.");
        }
        const ra = ((raRaw % 360) + 360) % 360;
        const dec = Math.max(-89.9, Math.min(89.9, decRaw));
        const epochMs = parseIsoUtcMs(params.get("epoch") || "");
        const latClamped = Math.max(-89.5, Math.min(89.5, lat));
        const lonWrapped = (((lon + 180) % 360) + 360) % 360 - 180;
        const d = new Date(epochMs);
        const midnightMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0);
        const win = riseSetFor(ra, dec, midnightMs, latClamped, lonWrapped, false);
        const [alt, az] = horizontalAngles(ra, dec, julianDateFromMs(epochMs), latClamped, lonWrapped);
        return jsonResponse({
          ra: Number(ra.toFixed(4)),
          dec: Number(dec.toFixed(4)),
          altitude: Number(alt.toFixed(2)),
          azimuth: Number(az.toFixed(2)),
          epoch: formatUtcDateTime(epochMs),
          ...win,
        });
      } catch (err) {
        return jsonResponse({ error: err.message || "Rise/set unavailable." }, 400);
      }
    }

    if (p === "/api/orbits") {
      try {
        const epochMs = parseIsoUtcMs(params.get("epoch") || "");
        const samples = Math.min(360, Math.max(48, Number(params.get("samples") ?? "180") || 180));
        return jsonResponse(orbitPathsFor(new Date(epochMs).toISOString(), samples, metadata));
      } catch (err) {
        return jsonResponse({ error: err.message || "Orbit curves unavailable." }, 400);
      }
    }

    if (p === "/api/trajectory") {
      try {
        const epochMs = parseIsoUtcMs(params.get("epoch") || "");
        const objectId = params.get("id") || "";
        if (!objectId) throw new Error("Select an object to draw its trajectory.");
        const days = Number(params.get("days") ?? "365") || 365;
        const samples = Number(params.get("samples") ?? "120") || 120;
        const reqModel = params.get("model") || "spice";
        const useSpice = reqModel === "spice" && (await ensureSpkReady());
        const res = await trajectoryFor(
          new Date(epochMs).toISOString(),
          objectId,
          useSpice ? "spice" : "kepler",
          days,
          samples,
          metadata,
          useSpice ? spkReader : null
        );
        return jsonResponse(res);
      } catch (err) {
        return jsonResponse({ error: err.message || "Trajectory unavailable." }, 400);
      }
    }

    if (p === "/api/openspace/satellites") {
      try {
        const epoch = params.get("epoch") || new Date().toISOString();
        const feed = params.get("feed") || "all";
        const q = params.get("q") || "";
        return jsonResponse(await satEngine.positions(epoch, feed, q));
      } catch (err) {
        return jsonResponse({ error: err.message || "Satellite propagation failed." }, 400);
      }
    }

    if (p === "/api/openspace/satellite-orbits") {
      try {
        const epoch = params.get("epoch") || new Date().toISOString();
        const feed = params.get("feed") || "all";
        const targetId = params.get("id") || "";
        const q = params.get("q") || "";
        const limit = Math.max(1, Math.min(120, Number(params.get("limit") ?? "72") || 72));
        const samples = Math.max(24, Math.min(180, Number(params.get("samples") ?? "64") || 64));
        return jsonResponse(await satEngine.orbitTracks(epoch, feed, q, targetId, limit, samples));
      } catch (err) {
        return jsonResponse({ error: err.message || "Satellite orbits failed." }, 400);
      }
    }

    if (p === "/api/openspace/models") {
      return jsonResponse(metadata.modelsInventory);
    }

    if (p === "/api/openspace/catalog") {
      const inv = metadata.catalogInventory;
      return jsonResponse({
        ...inv,
        ephemeris: {
          ...(inv.ephemeris || {}),
          spiceAvailable: spiceCheckState !== "unavailable",
        },
      });
    }

    // Everything else (/data/*, /api/openspace/universe*, /api/openspace/constellations)
    // goes cleanly through Capacitor Android WebViewClient.shouldInterceptRequest or Vite dev proxy
    return origFetch(input, init);
  };
}
