/**
 * Offline SGP4 Satellite Propagator backed by satellite.js v7 & bundled OMM CSV feeds.
 */

import * as satellite from "satellite.js";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export function parseCsvRecords(text) {
  const rows = [];
  let i = 0;
  const n = text.length;
  if (text.charCodeAt(0) === 0xfeff) i = 1; // Strip UTF-8 BOM

  const readLine = () => {
    const out = [];
    let field = "";
    let inQuotes = false;
    while (i < n) {
      const ch = text[i++];
      if (inQuotes) {
        if (ch === '"') {
          if (i < n && text[i] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        out.push(field);
        field = "";
      } else if (ch === "\n") {
        out.push(field);
        return out;
      } else if (ch !== "\r") {
        field += ch;
      }
    }
    if (field.length || out.length) {
      out.push(field);
      return out;
    }
    return null;
  };

  const headers = readLine();
  if (!headers) return rows;
  let vals;
  while ((vals = readLine()) !== null) {
    if (!vals.length || (vals.length === 1 && !vals[0])) continue;
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = vals[c] ?? "";
    }
    rows.push(obj);
  }
  return rows;
}

export class SatelliteEngine {
  constructor(metadata, loadTextFn) {
    this.metadata = metadata;
    this.loadTextFn = loadTextFn;
    this.feedCache = new Map();
  }

  async loadFeed(feedId) {
    if (this.feedCache.has(feedId)) return this.feedCache.get(feedId);
    const meta = this.metadata.satelliteFeeds?.[feedId];
    if (!meta) return [];
    let raw = "";
    try {
      raw = await this.loadTextFn(meta.url);
    } catch {
      return [];
    }
    if (!raw) return [];
    const parsedRows = parseCsvRecords(raw);
    const records = [];
    for (const row of parsedRows) {
      try {
        const satrec = satellite.json2satrec(row);
        const epochStr = String(row.EPOCH || "").trim();
        const epochIso = /(Z|[+-]\d{2}:\d{2})$/i.test(epochStr) ? epochStr : `${epochStr}Z`;
        const epochMs = Date.parse(epochIso);
        if (!Number.isFinite(epochMs)) continue;
        const mm = Number(row.MEAN_MOTION) || 0;
        const ecc = Number(row.ECCENTRICITY) || 0;
        const inc = Number(row.INCLINATION) || 0;
        const raan = Number(row.RA_OF_ASC_NODE) || 0;
        const argp = Number(row.ARG_OF_PERICENTER) || 0;
        const periodMin = mm > 0 ? 1440 / mm : 95;
        let perigeeKm = 0;
        let apogeeKm = 0;
        if (mm > 0) {
          const nRad = (mm * 2 * Math.PI) / 86400;
          const sma = (398600.4418 / (nRad * nRad)) ** (1 / 3);
          perigeeKm = sma * (1 - ecc) - 6371;
          apogeeKm = sma * (1 + ecc) - 6371;
        }
        records.push({
          name: row.OBJECT_NAME || "Satellite",
          id: String(row.NORAD_CAT_ID || row.OBJECT_ID || row.OBJECT_NAME),
          objectId: row.OBJECT_ID || "",
          feed: meta.label,
          epochMs,
          epochIso: new Date(epochMs).toISOString(),
          satrec,
          inclinationDeg: inc,
          eccentricity: ecc,
          raanDeg: raan,
          argPerigeeDeg: argp,
          meanMotion: mm,
          periodMinutes: periodMin,
          perigeeKm,
          apogeeKm,
        });
      } catch {
        // Ignore malformed element row
      }
    }
    this.feedCache.set(feedId, records);
    return records;
  }

  async _latestRecords(selectedFeed = "all") {
    const feeds = this.metadata.satelliteFeeds || {};
    const ids = feeds[selectedFeed] ? [selectedFeed] : Object.keys(feeds);
    const lists = await Promise.all(ids.map((id) => this.loadFeed(id)));
    const byId = new Map();
    for (const list of lists) {
      for (const item of list) {
        const prev = byId.get(item.id);
        if (prev && prev.epochMs >= item.epochMs) continue;
        byId.set(item.id, item);
      }
    }
    return byId;
  }

  async positions(epochIso, selectedFeed = "all", query = "") {
    const when = new Date(/(Z|[+-]\d{2}:\d{2})$/i.test(epochIso) ? epochIso : `${epochIso}Z`);
    const whenMs = when.getTime();
    const byId = await this._latestRecords(selectedFeed);
    const gmst = satellite.gstime(when);
    const needle = String(query || "").trim().toLowerCase();
    const cosT = Math.cos(gmst);
    const sinT = Math.sin(gmst);

    const satellites = [];
    let errors = 0;
    for (const item of byId.values()) {
      if (
        needle &&
        !item.name.toLowerCase().includes(needle) &&
        !item.id.toLowerCase().includes(needle) &&
        !item.feed.toLowerCase().includes(needle)
      ) {
        continue;
      }
      const pv = satellite.propagate(item.satrec, when);
      if (!pv || !pv.position || !pv.velocity || item.satrec.error) {
        errors++;
        continue;
      }
      const { x: xt, y: yt, z: zt } = pv.position;
      const { x: vxt, y: vyt, z: vzt } = pv.velocity;
      const x = cosT * xt + sinT * yt;
      const y = -sinT * xt + cosT * yt;
      const z = zt;
      const vx = cosT * vxt + sinT * vyt;
      const vy = -sinT * vxt + cosT * vyt;
      const vz = vzt;
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        errors++;
        continue;
      }
      const speedKmS = Math.hypot(vx, vy, vz);
      const gd = satellite.eciToGeodetic(pv.position, gmst);
      const ageHours = (whenMs - item.epochMs) / 3600000;
      satellites.push({
        id: item.id,
        objectId: item.objectId,
        name: item.name,
        group: item.feed,
        latitude: gd.latitude * RAD2DEG,
        longitude: gd.longitude * RAD2DEG,
        altitudeKm: gd.height,
        epoch: item.epochIso,
        ageHours,
        speedKmS: Number(speedKmS.toFixed(2)),
        vx: Number(vx.toFixed(3)),
        vy: Number(vy.toFixed(3)),
        vz: Number(vz.toFixed(3)),
        inclinationDeg: Number(item.inclinationDeg.toFixed(2)),
        eccentricity: Number(item.eccentricity.toFixed(5)),
        periodMinutes: Number(item.periodMinutes.toFixed(1)),
        perigeeKm: Number(item.perigeeKm.toFixed(1)),
        apogeeKm: Number(item.apogeeKm.toFixed(1)),
        raanDeg: Number(item.raanDeg.toFixed(2)),
        argPerigeeDeg: Number(item.argPerigeeDeg.toFixed(2)),
      });
    }

    let latestMs = 0;
    for (const item of byId.values()) {
      if (item.epochMs > latestMs) latestMs = item.epochMs;
    }
    return {
      epoch: when.toISOString(),
      source: "OpenSpace TLE/OMM snapshot propagated with SGP4",
      tleSnapshotDate: latestMs ? new Date(latestMs).toISOString().slice(0, 10) : null,
      count: satellites.length,
      propagationErrors: errors,
      stale: satellites.some((s) => Math.abs(s.ageHours) > 72),
      satellites,
    };
  }

  async orbitTracks(epochIso, selectedFeed = "all", query = "", targetId = "", maxOrbits = 72, samples = 64) {
    const when = new Date(/(Z|[+-]\d{2}:\d{2})$/i.test(epochIso) ? epochIso : `${epochIso}Z`);
    const whenMs = when.getTime();
    const byId = await this._latestRecords(selectedFeed);
    const needle = String(query || "").trim().toLowerCase();

    const candidates = [];
    for (const item of byId.values()) {
      if (
        !needle ||
        item.name.toLowerCase().includes(needle) ||
        item.id.toLowerCase().includes(needle) ||
        item.feed.toLowerCase().includes(needle)
      ) {
        candidates.push(item);
      }
    }

    let chosen = [];
    if (targetId) {
      const m = byId.get(targetId);
      if (m) chosen = [m];
    } else {
      const featured = [];
      const rest = [];
      for (const item of candidates) {
        if (/(ISS|TIANGONG|CSS|HUBBLE)/i.test(item.name)) featured.push(item);
        else rest.push(item);
      }
      const slots = Math.max(0, maxOrbits - featured.length);
      let picked = [];
      if (slots && rest.length > slots) {
        const stride = rest.length / slots;
        for (let i = 0; i < slots; i++) picked.push(rest[Math.floor(i * stride)]);
      } else {
        picked = rest.slice(0, slots);
      }
      chosen = [...featured.slice(0, maxOrbits), ...picked];
    }

    const gmst = satellite.gstime(when);
    const cosT = Math.cos(gmst);
    const sinT = Math.sin(gmst);
    const orbits = [];
    for (const item of chosen) {
      const periodSec = Math.max(300, Math.min(item.periodMinutes * 60, 172800));
      const pts = [];
      for (let step = 0; step <= samples; step++) {
        const dt = new Date(whenMs - (periodSec * 1000 * step) / samples);
        const pv = satellite.propagate(item.satrec, dt);
        if (!pv || !pv.position) continue;
        const xr = cosT * pv.position.x + sinT * pv.position.y;
        const yr = -sinT * pv.position.x + cosT * pv.position.y;
        const zr = pv.position.z;
        const rKm = Math.hypot(xr, yr, zr) || 6371;
        const scale = (1 + Math.max(0, rKm - 6371) / 6371) / rKm;
        pts.push([
          Number((xr * scale).toFixed(5)),
          Number((zr * scale).toFixed(5)),
          Number((-yr * scale).toFixed(5)),
        ]);
      }
      if (pts.length < 4) continue;
      orbits.push({
        id: item.id,
        name: item.name,
        group: item.feed,
        inclinationDeg: Number(item.inclinationDeg.toFixed(2)),
        periodMinutes: Number(item.periodMinutes.toFixed(1)),
        perigeeKm: Number(item.perigeeKm.toFixed(1)),
        apogeeKm: Number(item.apogeeKm.toFixed(1)),
        points: pts,
      });
    }
    return {
      epoch: when.toISOString(),
      count: orbits.length,
      orbits,
      source: "OpenSpace TLE/OMM real-time SGP4 orbital curves",
    };
  }
}
