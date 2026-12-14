/**
 * Pure-JS NAIF DAF / SPK Type-2 Binary Reader for JPL DE430 (`de430.bsp`).
 * Uses byte-range reads (~2 KB header + ~350 B per record) so 114 MB never loads into RAM.
 */

const J2000_UNIX_MS = Date.UTC(2000, 0, 1, 12, 0, 0);
const OBLIQUITY = (23.439291111 * Math.PI) / 180;
const AU_KM = 149597870.7;

const DELTA_T_A = 32.184;
const K_EB = 1.657e-3;
const EB = 1.671e-2;
const M0 = 6.239996;
const M1 = 1.99096871e-7;

// From NAIF naif0012.tls (TAI - UTC leap seconds)
const LEAP_SECONDS = [
  [Date.UTC(1972, 0, 1), 10],
  [Date.UTC(1972, 6, 1), 11],
  [Date.UTC(1973, 0, 1), 12],
  [Date.UTC(1974, 0, 1), 13],
  [Date.UTC(1975, 0, 1), 14],
  [Date.UTC(1976, 0, 1), 15],
  [Date.UTC(1977, 0, 1), 16],
  [Date.UTC(1978, 0, 1), 17],
  [Date.UTC(1979, 0, 1), 18],
  [Date.UTC(1980, 0, 1), 19],
  [Date.UTC(1981, 6, 1), 20],
  [Date.UTC(1982, 6, 1), 21],
  [Date.UTC(1983, 6, 1), 22],
  [Date.UTC(1985, 6, 1), 23],
  [Date.UTC(1988, 0, 1), 24],
  [Date.UTC(1990, 0, 1), 25],
  [Date.UTC(1991, 0, 1), 26],
  [Date.UTC(1992, 6, 1), 27],
  [Date.UTC(1993, 6, 1), 28],
  [Date.UTC(1994, 6, 1), 29],
  [Date.UTC(1996, 0, 1), 30],
  [Date.UTC(1997, 6, 1), 31],
  [Date.UTC(1999, 0, 1), 32],
  [Date.UTC(2006, 0, 1), 33],
  [Date.UTC(2009, 0, 1), 34],
  [Date.UTC(2012, 6, 1), 35],
  [Date.UTC(2015, 6, 1), 36],
  [Date.UTC(2017, 0, 1), 37],
];

export const NAIF_BODY_NAME_TO_ID = {
  "SOLAR SYSTEM BARYCENTER": 0,
  "MERCURY BARYCENTER": 1,
  "VENUS BARYCENTER": 2,
  "EARTH BARYCENTER": 3,
  "EARTH-MOON BARYCENTER": 3,
  "MARS BARYCENTER": 4,
  "JUPITER BARYCENTER": 5,
  "SATURN BARYCENTER": 6,
  "URANUS BARYCENTER": 7,
  "NEPTUNE BARYCENTER": 8,
  "PLUTO BARYCENTER": 9,
  SUN: 10,
  MERCURY: 199,
  VENUS: 299,
  MOON: 301,
  EARTH: 399,
};

export function utcMsToEt(utcMs) {
  let deltaAt = 10;
  for (let i = LEAP_SECONDS.length - 1; i >= 0; i--) {
    if (utcMs >= LEAP_SECONDS[i][0]) {
      deltaAt = LEAP_SECONDS[i][1];
      break;
    }
  }
  const taiSecSinceJ2000 = (utcMs - J2000_UNIX_MS) / 1000 + deltaAt;
  const approxT = taiSecSinceJ2000 + DELTA_T_A;
  const M = M0 + M1 * approxT;
  const E = M + EB * Math.sin(M);
  return taiSecSinceJ2000 + DELTA_T_A + K_EB * Math.sin(E);
}

function chebPos(coeffs, offset, count, tNorm) {
  let tPrev = 1;
  let tCur = tNorm;
  let sum = coeffs[offset] + (count > 1 ? coeffs[offset + 1] * tCur : 0);
  for (let m = 2; m < count; m++) {
    const tNext = 2 * tNorm * tCur - tPrev;
    sum += coeffs[offset + m] * tNext;
    tPrev = tCur;
    tCur = tNext;
  }
  return sum;
}

export class SpkDe430Reader {
  constructor(readRange) {
    this.readRange = readRange;
    this.segmentsByTarget = new Map();
    this.recordCache = new Map();
    this.readyPromise = null;
  }

  async init() {
    if (!this.readyPromise) {
      this.readyPromise = this._loadDirectory().catch((err) => {
        this.readyPromise = null;
        throw err;
      });
    }
    return this.readyPromise;
  }

  async _loadDirectory() {
    const fileRec = await this.readRange(0, 1024);
    if (!fileRec || fileRec.byteLength < 1024) {
      throw new Error("DE430 kernel unavailable.");
    }
    const view = new DataView(fileRec);
    const idw = String.fromCharCode(...new Uint8Array(fileRec, 0, 8));
    if (!idw.startsWith("DAF/SPK")) {
      throw new Error(`Invalid SPK signature: ${idw}`);
    }
    const nd = view.getUint32(8, true);
    const ni = view.getUint32(12, true);
    const fward = view.getUint32(76, true);
    const summaryStride = (nd + Math.ceil(ni / 2)) * 8;

    let recNum = fward;
    const rawSegments = [];
    while (recNum > 0) {
      const recBuf = await this.readRange((recNum - 1) * 1024, 1024);
      const dv = new DataView(recBuf);
      const nx = Math.round(dv.getFloat64(0, true));
      const ns = Math.round(dv.getFloat64(16, true));
      for (let i = 0; i < ns; i++) {
        const base = 24 + i * summaryStride;
        const startEt = dv.getFloat64(base, true);
        const endEt = dv.getFloat64(base + 8, true);
        const intBase = base + nd * 8;
        const target = dv.getInt32(intBase, true);
        const center = dv.getInt32(intBase + 4, true);
        const frame = dv.getInt32(intBase + 8, true);
        const spkType = dv.getInt32(intBase + 12, true);
        const startWord = dv.getInt32(intBase + 16, true);
        const endWord = dv.getInt32(intBase + 20, true);
        if (spkType === 2 && frame === 1) {
          rawSegments.push({ target, center, frame, spkType, startEt, endEt, startWord, endWord });
        }
      }
      recNum = nx;
    }

    // Fetch 4-double Type-2 metadata trailer for each segment
    await Promise.all(
      rawSegments.map(async (seg) => {
        const trailerByteOffset = (seg.endWord - 4) * 8;
        const buf = await this.readRange(trailerByteOffset, 32);
        const dv = new DataView(buf);
        seg.init = dv.getFloat64(0, true);
        seg.intlen = dv.getFloat64(8, true);
        seg.rsize = Math.round(dv.getFloat64(16, true));
        seg.n = Math.round(dv.getFloat64(24, true));
        seg.ncoeff = (seg.rsize - 2) / 3;
        if (!this.segmentsByTarget.has(seg.target)) {
          this.segmentsByTarget.set(seg.target, []);
        }
        this.segmentsByTarget.get(seg.target).push(seg);
      })
    );
  }

  async _evalSegment(seg, et) {
    let idx = Math.floor((et - seg.init) / seg.intlen);
    if (idx < 0) idx = 0;
    if (idx >= seg.n) idx = seg.n - 1;
    const cacheKey = `${seg.startWord}:${idx}`;
    let rec = this.recordCache.get(cacheKey);
    if (!rec) {
      const byteOffset = (seg.startWord - 1 + idx * seg.rsize) * 8;
      const buf = await this.readRange(byteOffset, seg.rsize * 8);
      const dv = new DataView(buf);
      rec = new Float64Array(seg.rsize);
      for (let i = 0; i < seg.rsize; i++) {
        rec[i] = dv.getFloat64(i * 8, true);
      }
      if (this.recordCache.size > 512) {
        const firstKey = this.recordCache.keys().next().value;
        this.recordCache.delete(firstKey);
      }
      this.recordCache.set(cacheKey, rec);
    }
    const mid = rec[0];
    const radius = rec[1] || 1;
    const tNorm = Math.max(-1, Math.min(1, (et - mid) / radius));
    const nc = seg.ncoeff;
    return [
      chebPos(rec, 2, nc, tNorm),
      chebPos(rec, 2 + nc, nc, tNorm),
      chebPos(rec, 2 + 2 * nc, nc, tNorm),
    ];
  }

  async _ssbPositionJ2000Km(targetId, et) {
    if (targetId === 0) return [0, 0, 0];
    const list = this.segmentsByTarget.get(targetId);
    if (!list || !list.length) {
      throw new Error(`Missing DE430 segment for NAIF ID ${targetId}`);
    }
    const seg = list.find((s) => et >= s.startEt && et <= s.endEt) || list[0];
    const local = await this._evalSegment(seg, et);
    if (seg.center === 0) return local;
    const parent = await this._ssbPositionJ2000Km(seg.center, et);
    return [parent[0] + local[0], parent[1] + local[1], parent[2] + local[2]];
  }

  async bodyEclipticAuFromSun(targetName, utcMs) {
    await this.init();
    const key = String(targetName || "").toUpperCase();
    const targetId = NAIF_BODY_NAME_TO_ID[key];
    if (targetId === undefined) {
      throw new Error(`Unknown SPICE target ${targetName}`);
    }
    const et = utcMsToEt(utcMs);
    const [bodyKm, sunKm] = await Promise.all([
      this._ssbPositionJ2000Km(targetId, et),
      this._ssbPositionJ2000Km(10, et),
    ]);
    const x = (bodyKm[0] - sunKm[0]) / AU_KM;
    const y = (bodyKm[1] - sunKm[1]) / AU_KM;
    const z = (bodyKm[2] - sunKm[2]) / AU_KM;
    return [
      x,
      Math.cos(OBLIQUITY) * y + Math.sin(OBLIQUITY) * z,
      -Math.sin(OBLIQUITY) * y + Math.cos(OBLIQUITY) * z,
    ];
  }
}

export function createHttpRangeReader(url) {
  let cachedFileBuffer = null;
  let totalSize = -1;
  return async function readHttpRange(offset, length) {
    if (cachedFileBuffer) {
      return cachedFileBuffer.slice(offset, offset + length);
    }
    if (totalSize >= 0 && offset + length > totalSize) {
      length = Math.max(0, totalSize - offset);
    }
    const res = await fetch(url, {
      headers: { Range: `bytes=${offset}-${offset + length - 1}` },
    });
    if (res.status === 206) {
      const cr = res.headers.get("Content-Range");
      if (cr) {
        const m = cr.match(/\/(\d+)$/);
        if (m) totalSize = Number(m[1]);
      }
      return res.arrayBuffer();
    }
    if (res.status === 200) {
      // Fallback only if server didn't honor byte ranges
      cachedFileBuffer = await res.arrayBuffer();
      return cachedFileBuffer.slice(offset, offset + length);
    }
    throw new Error(`DE430 range fetch failed (${res.status})`);
  };
}
