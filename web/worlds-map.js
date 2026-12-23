// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — reads NASA's Moon maps in pieces (Web Worker of worlds.js)
//
// The files are the TIFFs exactly as NASA publishes them. A piece is one strip:
// 64 rows of the colour map, and the rows of the height map under it. Nothing is
// decoded that is not on screen, and nothing is scaled down below what the screen
// can show.
// ═══════════════════════════════════════════════════════════════════════════
const MOON_KM = 1737.4;
const COLS = 8;                 // a strip is cut into 8 cells of 45° each
const STEP = 8;                 // one mesh node every 8 height samples
const cache = new Map();        // the last strips, decoded

async function bytes(name, from, length) {
  const r = await fetch(`/api/worlds/moon?name=${encodeURIComponent(name)}&from=${from}&length=${length}`);
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || `Error ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

const directories = new Map();
/** Size and strips of a TIFF (little-endian, one image, 8 or 16 bits, uncompressed or LZW). */
function directory(name, fileBytes) {
  if (!directories.has(name)) {
    const p = (async () => {
      const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
      const at = view(await bytes(name, 0, 8)).getUint32(4, true);
      const block = view(await bytes(name, at, Math.min(4096, fileBytes - at)));
      const tags = {};
      for (let i = 0, n = block.getUint16(0, true); i < n; i++) {
        const o = 2 + 12 * i, type = block.getUint16(o + 2, true), count = block.getUint32(o + 4, true);
        const read = (v, k) => (type === 3 ? v.getUint16(k * 2, true) : v.getUint32(k * 4, true));
        const size = count * (type === 3 ? 2 : 4);
        if (type !== 3 && type !== 4) continue;
        const v = size <= 4 ? new DataView(block.buffer, block.byteOffset + o + 8, 4) : view(await bytes(name, block.getUint32(o + 8, true), size));
        tags[block.getUint16(o, true)] = Array.from({ length: count }, (_, k) => read(v, k));
      }
      return { width: tags[256][0], height: tags[257][0], samples: tags[277][0], lzw: tags[259][0] === 5, predictor: tags[317]?.[0] === 2,
        rows: tags[278][0], offsets: tags[273], lengths: tags[279] };
    })();
    p.catch(() => directories.delete(name));
    directories.set(name, p);
  }
  return directories.get(name);
}

/** TIFF's LZW. Every code is a stretch of the output written so far, so the output doubles as the dictionary. */
function lzw(src, out) {
  const from = new Int32Array(4097), size = new Int32Array(4097);
  let o = 0, bits = 9, next = 258, held = 0, have = 0, p = 0, lastFrom = -1, lastSize = 0;
  while (o < out.length) {
    while (have < bits) { held = (held << 8) | src[p++]; have += 8; }
    const code = (held >>> (have - bits)) & ((1 << bits) - 1);
    have -= bits; held &= (1 << have) - 1;
    if (code === 257 || p > src.length + 4) break;
    if (code === 256) { bits = 9; next = 258; lastFrom = -1; continue; }
    if (lastFrom >= 0) { from[next] = lastFrom; size[next] = lastSize + 1; next++; }
    const start = o;
    if (code < 256) out[o++] = code;
    else { const f = from[code], n = size[code]; for (let k = 0; k < n; k++) out[o + k] = out[f + k]; o += n; }
    lastFrom = start; lastSize = o - start;
    if (next >= 511) bits = next >= 2047 ? 12 : next >= 1023 ? 11 : 10;
  }
  if (o !== out.length) throw new Error("A piece of the map is damaged.");
}

async function colourStrip(name, fileBytes, i) {
  const d = await directory(name, fileBytes);
  const rows = Math.min(d.rows, d.height - i * d.rows), n = d.samples, w = d.width;
  const out = new Uint8Array(w * rows * n);
  lzw(await bytes(name, d.offsets[i], d.lengths[i]), out);
  if (d.predictor) for (let y = 0; y < rows; y++) for (let x = y * w * n + n, end = (y + 1) * w * n; x < end; x++) out[x] += out[x - n];
  return { px: out, rows, width: w, samples: n };
}

// 16-bit floats for the slopes: -4 to 4 in steps of 1/8192
const HALF = new Uint16Array(65536);
{
  const f = new Float32Array(1), u = new Uint32Array(f.buffer);
  for (let i = 0; i < 65536; i++) {
    f[0] = (i - 32768) / 8192;
    const e = ((u[0] >>> 23) & 255) - 112;
    HALF[i] = ((u[0] >>> 16) & 0x8000) | (e <= 0 ? 0 : (e << 10) | ((u[0] >>> 13) & 1023));
  }
}
const half = (v) => HALF[Math.max(0, Math.min(65535, Math.round(v * 8192) + 32768))];

/** East and north slopes of rows a..b of a height map, averaged over reduce × reduce samples. */
function slopes(h, width, firstRow, a, b, x0, cols, perDeg, reduce = 1) {
  const w = Math.floor(cols / reduce), rows = Math.max(1, Math.floor((b - a) / reduce)), sums = new Float32Array(w * rows * 2), counts = new Uint32Array(rows), cell = MOON_KM * Math.PI / 180 / perDeg * 1000;
  const row = (y) => (Math.max(0, Math.min(h.length / width - 1, y - firstRow)) | 0) * width;
  for (let y = a; y < b; y++) {
    const line = Math.min(rows - 1, Math.floor((y - a) / reduce));
    counts[line]++;
    const up = row(y - 1), mid = row(y), down = row(y + 1);
    // The samples of a row crowd together towards the poles: look as far east and west as north and south, or their half-metre steps show as rays.
    const cos = Math.cos((90 - (y + 0.5) / perDeg) * Math.PI / 180), reach = Math.min(width >> 3, Math.max(1, Math.round(1 / cos)));
    const east = 0.25 / (cell * cos * reach), north = 0.25 / cell;   // half-metres, from one side to the other
    for (let c = 0; c < cols; c++) {
      const x = x0 + c, l = (x - reach + width) % width, r = (x + reach) % width;
      const k = (line * w + Math.min(w - 1, Math.floor(c / reduce))) * 2;
      sums[k] += (h[mid + r] - h[mid + l]) * east;
      sums[k + 1] += (h[up + x] - h[down + x]) * north;
    }
  }
  const px = new Uint16Array(sums.length);
  for (let k = 0; k < px.length; k++) px[k] = half(sums[k] / (counts[Math.floor(k / 2 / w)] * reduce));
  return { px, w, rows };
}

/** The whole Moon for the view from far away: NASA's 4096-pixel map and its 16 per degree heights. */
async function whole(files) {
  const name = "lroc_color_poles_4k.tif", d = await directory(name, files[name]);
  const px = new Uint8Array(d.width * d.height * 4).fill(255);
  for (let i = 0; i < d.offsets.length; i++) {
    const s = await colourStrip(name, files[name], i);
    for (let k = 0, o = i * d.rows * d.width * 4; k < s.px.length; k += s.samples, o += 4) { px[o] = s.px[k]; px[o + 1] = s.px[k + 1]; px[o + 2] = s.px[k + 2]; }
  }
  postMessage({ op: "whole-colour", width: d.width, height: d.height, px }, [px.buffer]);
  const hName = "ldem_16_uint.tif", hd = await directory(hName, files[hName]);
  const raw = await bytes(hName, hd.offsets[0], hd.width * hd.height * 2);
  const h = new Uint16Array(raw.buffer, raw.byteOffset, hd.width * hd.height);
  const slope = slopes(h, hd.width, 0, 0, hd.height, 0, hd.width, 16);
  // nodes of the ball, every half degree
  const nx = 720, ny = 360, nodes = new Float32Array((nx + 1) * (ny + 1));
  for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) nodes[y * (nx + 1) + x] = sample(h, hd.width, hd.height, 0, x * 8, y * 8);
  postMessage({ op: "whole-height", slope, nodes, nx, ny }, [slope.px.buffer, nodes.buffer]);
}

/** Height above the mean radius, in radii, between the samples (x to the right of 180° W, y down from the north pole, in samples). */
function sample(h, width, height, firstRow, x, y) {
  const last = h.length / width - 1;
  const fx = x - 0.5, fy = Math.max(0, Math.min(height - 1, y - 0.5)) - firstRow, x0 = Math.floor(fx), y0 = Math.max(0, Math.min(last, Math.floor(fy)));
  const y1 = Math.min(last, y0 + 1), u = fx - x0, v = Math.max(0, Math.min(1, fy - y0)), a = (x0 + width) % width, b = (x0 + 1) % width;
  const top = h[y0 * width + a] * (1 - u) + h[y0 * width + b] * u, low = h[y1 * width + a] * (1 - u) + h[y1 * width + b] * u;
  return ((top * (1 - v) + low * v) / 2 - 10000) / (MOON_KM * 1000);
}

async function strip(files, i) {
  if (cache.has(i)) { const hit = cache.get(i); cache.delete(i); cache.set(i, hit); return hit; }
  const cName = "lroc_color_poles.tif", hName = "ldem_64_uint.tif";
  const job = (async () => {
    const cd = await directory(cName, files[cName]), hd = await directory(hName, files[hName]);
    const perDeg = hd.width / 360, scale = hd.height / cd.height;
    const top = i * cd.rows * scale, bottom = Math.min(cd.height, (i + 1) * cd.rows) * scale;
    const a = Math.floor(top), b = Math.min(hd.height, Math.ceil(bottom));
    const from = Math.max(0, a - 1), to = Math.min(hd.height, b + 1);
    const [colour, raw] = await Promise.all([colourStrip(cName, files[cName], i), bytes(hName, hd.offsets[from], (to - from) * hd.width * 2)]);
    return { colour, h: new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2), from, a, b, top, bottom, perDeg, hw: hd.width, hh: hd.height, cd };
  })();
  cache.set(i, job);
  job.catch(() => cache.delete(i));
  while (cache.size > 6) cache.delete(cache.keys().next().value);
  return job;
}

async function cells(files, i, cols, reduce) {
  const s = await strip(files, i), { colour } = s;
  const cw = colour.width / COLS, hw = s.hw / COLS;
  for (const c of cols) {
    // colour, averaged over reduce × reduce samples when the screen has fewer pixels than that
    const w = Math.floor(cw / reduce), rows = Math.max(1, Math.floor(colour.rows / reduce)), px = new Uint8Array(w * rows * 4).fill(255), n = colour.samples, area = reduce * reduce;
    for (let y = 0, o = 0; y < rows; y++) for (let x = 0; x < w; x++, o += 4) {
      let r = 0, g = 0, b = 0;
      for (let v = 0; v < reduce; v++) for (let u = 0, k = (((y * reduce + v) * colour.width) + c * cw + x * reduce) * n; u < reduce; u++, k += n) { r += colour.px[k]; g += colour.px[k + 1]; b += colour.px[k + 2]; }
      px[o] = (r + area / 2) / area; px[o + 1] = (g + area / 2) / area; px[o + 2] = (b + area / 2) / area;
    }
    const slope = slopes(s.h, s.hw, s.from, s.a, s.b, c * hw, hw, s.perDeg, reduce);
    const nx = hw / STEP, ny = 7, nodes = new Float32Array((nx + 1) * (ny + 1));
    for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) nodes[y * (nx + 1) + x] = sample(s.h, s.hw, s.hh, s.from, c * hw + x * STEP, s.top + (s.bottom - s.top) * y / ny);
    postMessage({ op: "cell", i, c, reduce, px, w, rows, slope, v0: (s.top - s.a) / (s.b - s.a), v1: (s.bottom - s.a) / (s.b - s.a),
      nodes, nx, ny, top: 90 - s.top / s.perDeg, bottom: 90 - s.bottom / s.perDeg }, [px.buffer, slope.px.buffer, nodes.buffer]);
  }
}

onmessage = async ({ data }) => {
  try {
    if (data.op === "whole") await whole(data.files);
    else await cells(data.files, data.i, data.cols, data.reduce);
    postMessage({ op: "done", id: data.id });
  } catch (err) {
    postMessage({ op: "failed", id: data.id, i: data.i, error: err.message });
  }
};
