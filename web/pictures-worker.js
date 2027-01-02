// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — reads the original pictures of Roman, Webb and Hubble (Web Worker of pictures.js)
//
// The files are the TIFFs of NASA and ESA exactly as they are published, up to 3.2 billion pixels.
// Full size comes straight from the file, only the rows that are on screen. The smaller
// sizes (a half, a quarter, …) are worked out once, on the first opening, and kept in
// the browser's own storage. Nothing is compressed on the way.
// ═══════════════════════════════════════════════════════════════════════════
const TILE = 512, SMALLEST = 1024, READ = 24 << 20;
let pic = null;      // {id, d, levels, store, bands}
let latest = "";     // the picture that is wanted now

async function bytes(id, from, length) {
  const r = await fetch(`/api/pictures/bytes?id=${id}&from=${from}&length=${length}`);
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || `Error ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

/** Size, strips and colours of a TIFF: 8 bits, red green blue together, uncompressed, LZW
 *  or Deflate, either byte order; also BigTIFF, which files over 4 GB need. */
async function directory(id) {
  const head = await bytes(id, 0, 16), little = head[0] === 0x49;
  const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
  const big = view(head).getUint16(2, little) === 43, far = (w, o) => big ? Number(w.getBigUint64(o, little)) : w.getUint32(o, little);
  const at = far(view(head), big ? 8 : 4), first = big ? 8 : 2, one = big ? 20 : 12, room = big ? 8 : 4;
  const number = view(await bytes(id, at, first)), count = big ? far(number, 0) : number.getUint16(0, little);
  const block = await bytes(id, at + first, count * one), v = view(block), tags = {};
  for (let i = 0; i < count; i++) {
    const o = one * i, tag = v.getUint16(o, little), type = v.getUint16(o + 2, little), n = far(v, o + 4), value = o + one - room;
    if (![256, 257, 258, 259, 262, 273, 277, 278, 279, 284, 317, 34675].includes(tag)) continue;
    const size = n * ({ 3: 2, 4: 4, 16: 8 }[type] || 1), b = size <= room ? block.subarray(value, value + room) : await bytes(id, far(v, value), size), w = view(b);
    tags[tag] = type === 3 ? Array.from({ length: n }, (_, k) => w.getUint16(k * 2, little)) : type === 4 ? Array.from({ length: n }, (_, k) => w.getUint32(k * 4, little)) : type === 16 ? Array.from({ length: n }, (_, k) => Number(w.getBigUint64(k * 8, little))) : b;
  }
  const d = { width: tags[256][0], height: tags[257][0], lzw: tags[259][0] === 5, deflate: tags[259][0] === 8, predictor: tags[317]?.[0] === 2, offsets: tags[273], lengths: tags[279], colours: colours(tags[34675]) };
  if ((tags[259][0] !== 1 && !d.lzw && !d.deflate) || tags[277][0] !== 3 || tags[258].some((b) => b !== 8) || (tags[284]?.[0] || 1) !== 1) throw new Error("This kind of picture file can't be read yet.");
  d.rows = Math.min(tags[278]?.[0] || d.height, d.height);
  // one long strip without compression is the same as many short ones
  if (!d.lzw && !d.deflate && d.rows > 64) {
    const line = d.width * 3, first = d.offsets, long = d.rows;
    d.rows = 16; d.offsets = []; d.lengths = [];
    for (let y = 0; y < d.height; y += 16) { d.offsets.push(first[Math.floor(y / long)] + (y % long) * line); d.lengths.push(Math.min(16, d.height - y) * line); }
  }
  return d;
}

/** The picture's own colours to those of the screen (sRGB). Null when they are the same. */
function colours(icc) {
  if (!icc) return null;
  const v = new DataView(icc.buffer, icc.byteOffset, icc.byteLength), s = (o, n) => String.fromCharCode(...icc.subarray(o, o + n)), at = {};
  for (let i = 0, n = v.getUint32(128); i < n; i++) at[s(132 + 12 * i, 4)] = v.getUint32(136 + 12 * i);
  if (!at.rXYZ || !at.rTRC) return null;
  const xyz = (t) => [8, 12, 16].map((k) => v.getInt32(at[t] + k) / 65536), n = v.getUint32(at.rTRC + 8);
  if (n !== 1) return null;                              // a table: the sRGB profile itself
  const gamma = v.getUint16(at.rTRC + 12) / 256, [r, g, b] = ["rXYZ", "gXYZ", "bXYZ"].map(xyz);
  const M = [[3.1338561, -1.6168667, -0.4906146], [-0.9787684, 1.9161415, 0.033454], [0.0719453, -0.2289914, 1.4052427]];   // XYZ (D50) to linear sRGB
  const m = M.flatMap((row) => [r, g, b].map((c) => row[0] * c[0] + row[1] * c[1] + row[2] * c[2]));
  const line = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** gamma);
  const back = Uint8ClampedArray.from({ length: 8193 }, (_, i) => { const x = i / 8192; return 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055); });
  return { m, line, back };
}

/** TIFF's LZW. Every code is a stretch of the output written so far, so the output doubles as the dictionary. */
const from = new Int32Array(4097), size = new Int32Array(4097);
function lzw(src, out, o, end) {
  let bits = 9, next = 258, held = 0, have = 0, p = 0, lastFrom = -1, lastSize = 0;
  while (o < end) {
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
  if (o < end) throw new Error("A piece of the picture is damaged.");
}

async function inflate(src, out, o, end) {
  const from = new Blob([src]).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
  for (let r; !(r = await from.read()).done;) { out.set(o + r.value.length > end ? r.value.subarray(0, end - o) : r.value, o); o = Math.min(end, o + r.value.length); }
  if (o < end) throw new Error("A piece of the picture is damaged.");
}

/** Strips a..b (not b) as plain red green blue rows. */
async function strips(id, d, a, b) {
  const line = d.width * 3, rows = Math.min(d.height, b * d.rows) - a * d.rows, first = d.offsets[a], last = d.offsets[b - 1] + d.lengths[b - 1];
  let raw;
  const together = last - first < 1.2 * d.lengths.slice(a, b).reduce((s, x) => s + x, 0) + 65536 && last > first;
  if (together) raw = await bytes(id, first, last - first);
  if (!d.lzw && !d.deflate && together && last - first === rows * line) return raw;
  const out = new Uint8Array(rows * line + 4096);        // LZW may end a little late
  for (let i = a; i < b; i++) {
    const src = raw ? raw.subarray(d.offsets[i] - first, d.offsets[i] - first + d.lengths[i]) : await bytes(id, d.offsets[i], d.lengths[i]);
    const o = (i - a) * d.rows * line, end = o + Math.min(d.rows, d.height - i * d.rows) * line;
    if (d.lzw) lzw(src, out, o, end); else if (d.deflate) await inflate(src, out, o, end); else out.set(src.subarray(0, end - o), o);
    if (d.predictor) for (let y = o; y < end; y += line) for (let x = y + 3; x < y + line; x++) out[x] += out[x - 3];
  }
  return out.subarray(0, rows * line);
}

// ── the smaller sizes, one raster after the other in one file ─────────────
function sizes(d) {
  const levels = [{ w: d.width, h: d.height }];
  let at = 16;
  while (Math.max(levels.at(-1).w, levels.at(-1).h) > SMALLEST) {
    const { w, h } = levels.at(-1), l = { w: Math.ceil(w / 2), h: Math.ceil(h / 2), at };
    levels.push(l); at += l.w * l.h * 3;
  }
  levels.bytes = at;
  return levels;
}

async function storeFor(id, length) {
  try {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle("pictures", { create: true });
    const file = await (await folder.getFileHandle(`${id}.levels`, { create: true })).createSyncAccessHandle();
    return { read: (b, at) => file.read(b, { at }), write: (b, at) => { if (file.write(b, { at }) !== b.length) throw new Error("There is not enough room for the smaller sizes."); }, size: () => file.getSize(), clear: () => file.truncate(0), done: () => file.flush(), close: () => file.close() };
  } catch {                                              // no such storage here: keep them in memory
    let all = null;
    return { read: (b, at) => b.set(all.subarray(at, at + b.length)), write: (b, at) => { all ||= new Uint8Array(length); all.set(b, at); }, size: () => all?.length || 0, clear() { all = null; }, done() {}, close() {} };
  }
}

const MARK = [0x41, 0x4e, 0x54, 0x31];
async function build(id, d, levels, store) {
  store.clear();
  // each level halves the rows of the one before it as they come in
  const work = levels.slice(1).map((l, i) => ({ ...l, from: levels[i].w, rows: 0, held: null, out: new Uint8Array(l.w * 3 * Math.min(l.h, 64)), filled: 0, written: 0 }));
  const flush = (k) => { if (k.filled) store.write(k.out.subarray(0, k.filled * k.w * 3), k.at + k.written * k.w * 3); k.written += k.filled; k.filled = 0; };
  const push = (n, row) => {
    const k = work[n];
    if (!k) return;
    if (!k.held && k.rows * 2 + 1 < (n ? work[n - 1].h : d.height)) { k.held = Uint8Array.from(row); return; }
    const a = k.held || row, o = k.filled * k.w * 3, out = k.out, last = (k.from - 1) * 3;
    for (let x = 0, i = o; x < k.w; x++) {
      const p = x * 6, q = Math.min(last, p + 3);
      out[i++] = (a[p] + a[q] + row[p] + row[q] + 2) >> 2; out[i++] = (a[p + 1] + a[q + 1] + row[p + 1] + row[q + 1] + 2) >> 2; out[i++] = (a[p + 2] + a[q + 2] + row[p + 2] + row[q + 2] + 2) >> 2;
    }
    k.held = null; k.rows++; k.filled++;
    push(n + 1, out.subarray(o, o + k.w * 3));
    if (k.filled * k.w * 3 === out.length) flush(k);
  };
  const line = d.width * 3, step = Math.max(1, Math.floor(READ / (line * d.rows)));
  for (let s = 0; s < d.offsets.length; s += step) {
    if (latest !== id) return false;
    const px = await strips(id, d, s, Math.min(d.offsets.length, s + step));
    for (let y = 0; y < px.length; y += line) push(0, px.subarray(y, y + line));
    postMessage({ op: "preparing", id, part: Math.min(1, (s + step) / d.offsets.length) });
  }
  work.forEach(flush);
  store.write(Uint8Array.from([...MARK, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 0);
  store.done();
  return true;
}

async function open(id) {
  pic?.store.close(); pic = null;
  const d = await directory(id), levels = sizes(d), store = await storeFor(id, levels.bytes), mark = new Uint8Array(4);
  try {
    if (store.size() === levels.bytes) store.read(mark, 0);
    if (MARK.some((m, i) => mark[i] !== m) && !await build(id, d, levels, store)) return store.close();
  } catch (e) { store.close(); throw e; }
  pic = { id, d, levels, store, bands: new Map() };
  postMessage({ op: "ready", id, levels: levels.map(({ w, h }) => ({ w, h })) });
}

/** 512 rows of the original, decoded; the last three stay. */
async function band(p, y) {
  if (p.bands.has(y)) { const b = p.bands.get(y); p.bands.delete(y); p.bands.set(y, b); return b; }
  const a = Math.floor(y * TILE / p.d.rows), b = Math.min(p.d.offsets.length, Math.ceil((y + 1) * TILE / p.d.rows));
  const px = await strips(p.id, p.d, a, b), line = p.d.width * 3, skip = (y * TILE - a * p.d.rows) * line, all = px.subarray(skip, skip + TILE * line);
  p.bands.set(y, all);
  while (p.bands.size > 3) p.bands.delete(p.bands.keys().next().value);
  return all;
}

async function tile({ id, level, x, y }) {
  const p = pic;
  if (p?.id !== id) return;
  const l = p.levels[level], w = Math.min(TILE, l.w - x * TILE), h = Math.min(TILE, l.h - y * TILE), out = new Uint8ClampedArray(w * h * 4), row = new Uint8Array(w * 3), c = p.d.colours;
  const big = level ? null : await band(p, y);
  for (let r = 0, o = 0; r < h; r++) {
    let line = row;
    if (big) { const at = (r * l.w + x * TILE) * 3; line = big.subarray(at, at + w * 3); }
    else p.store.read(row, l.at + ((y * TILE + r) * l.w + x * TILE) * 3);
    if (!c) for (let i = 0; i < w * 3; i += 3, o += 4) { out[o] = line[i]; out[o + 1] = line[i + 1]; out[o + 2] = line[i + 2]; out[o + 3] = 255; }
    else {
      const { m, line: lin, back } = c, to = (v) => back[v <= 0 ? 0 : v >= 1 ? 8192 : (v * 8192 + 0.5) | 0];
      for (let i = 0; i < w * 3; i += 3, o += 4) {
        const R = lin[line[i]], G = lin[line[i + 1]], B = lin[line[i + 2]];
        out[o] = to(m[0] * R + m[1] * G + m[2] * B); out[o + 1] = to(m[3] * R + m[4] * G + m[5] * B); out[o + 2] = to(m[6] * R + m[7] * G + m[8] * B); out[o + 3] = 255;
      }
    }
  }
  const image = await createImageBitmap(new ImageData(out, w, h));
  postMessage({ op: "tile", id, level, x, y, image }, [image]);
}

// one thing after the other; of the tiles only the newest wish counts
let queue = [], busy = false;
async function next() {
  if (busy) return;
  busy = true;
  for (let job; (job = queue.shift());) {
    try { job.op === "open" ? await open(job.id) : job.op === "forget" ? await forget(job.id) : await tile(job); } catch (e) { postMessage({ op: "failed", id: job.id, what: job.op, level: job.level, x: job.x, y: job.y, error: e.message }); }
  }
  busy = false;
}
async function forget(id) {
  if (pic?.id === id) { pic.store.close(); pic = null; }
  try { await (await (await navigator.storage.getDirectory()).getDirectoryHandle("pictures")).removeEntry(`${id}.levels`); } catch { /* there was none */ }
}
onmessage = ({ data }) => {
  if (data.op === "open") { latest = data.id; queue = [...queue.filter((j) => j.op === "forget"), data]; }
  else if (data.op === "close") { latest = ""; queue = queue.filter((j) => j.op === "forget"); }
  else if (data.op === "want") queue = [...queue.filter((j) => j.op !== "tile"), ...data.tiles.map((t) => ({ op: "tile", id: data.id, ...t }))];
  else queue.push(data);
  next();
};
