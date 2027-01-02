// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — the photo shelves
//
// Photos from ISRO, as they are on ISRO's website, and large pictures of
// Roman, Webb and Hubble. Webb's and Hubble's open at once in a good size, Roman's as a
// preview with the good size to fetch. The original file can be fetched for each one (engine/pictures.py); pictures-worker.js then reads
// it piece by piece, so that every pixel can be looked at.
// ═══════════════════════════════════════════════════════════════════════════
const TILE = 512, KEEP = 160;
// For the search, before the shelf is read (data/pictures/index.json).
export const DEEP_PICTURES = [["roman-carina", "Carina Nebula and Gum 31"], ["roman-milkyway", "Heart of the Milky Way"], ["roman-lmc", "Core of the Large Magellanic Cloud"], ["roman-orion", "Orion Nebula, the wide view"], ["roman-fornaxa", "Fornax A"], ["roman-abell3128", "Abell 3128"], ["roman-betacarinae", "Beta Carinae, its light blocked"],
  ["weic2205a", "Cosmic Cliffs, Carina Nebula"], ["weic2216b", "Pillars of Creation"], ["weic2316a", "Rho Ophiuchi"], ["weic2208a", "Stephan's Quintet"], ["weic2305a", "Pandora's Cluster"], ["heic2501a", "Andromeda Galaxy"], ["heic1901a", "Triangulum Galaxy"], ["heic0506a", "Whirlpool Galaxy"], ["heic0710a", "Bode's Galaxy, M81"], ["heic0601a", "Orion Nebula"], ["heic1206a", "Tarantula Nebula"], ["heic0611b", "Hubble Ultra Deep Field"]];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const mb = (b) => b >= 995e6 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`;
const count = (n) => n >= 1e9 ? `${(n / 1e9).toFixed(1)} billion` : n >= 1e6 ? `${Math.round(n / 1e6)} million` : Math.round(n).toLocaleString("en");
const rad = Math.PI / 180;

/** Where a point of a picture is in the sky, in degrees. x and y run from 0 to 1, from the top left.
 *  wcs: a wide picture is flat against the sky at a point of its own, which needn't be its middle. */
export function skyAt(p, x, y) {
  const c0 = p.wcs || { ra: p.ra, dec: p.dec, north: p.north, x: 0.5, y: 0.5 };
  const right = (x - c0.x) * p.arcmin[0] / 60 * rad, up = (c0.y - y) * p.arcmin[1] / 60 * rad, t = c0.north * rad, d0 = c0.dec * rad;
  const n = right * Math.sin(t) + up * Math.cos(t), e = -right * Math.cos(t) + up * Math.sin(t), r = Math.hypot(n, e);
  if (!r) return { ra: c0.ra, dec: c0.dec };
  const c = Math.atan(r), dec = Math.asin(Math.cos(c) * Math.sin(d0) + n * Math.sin(c) * Math.cos(d0) / r);
  const ra = c0.ra + Math.atan2(e * Math.sin(c), r * Math.cos(d0) * Math.cos(c) - n * Math.sin(d0) * Math.sin(c)) / rad;
  return { ra: (ra + 360) % 360, dec: dec / rad };
}
function skyText({ ra, dec }) {
  const two = (v) => String(v).padStart(2, "0"), s = Math.round(ra / 15 * 3600), a = Math.round(Math.abs(dec) * 3600);
  return `${two(Math.floor(s / 3600) % 24)}h ${two(Math.floor(s / 60) % 60)}m ${two(s % 60)}s, ${dec < 0 ? "−" : "+"}${two(Math.floor(a / 3600))}° ${two(Math.floor(a / 60) % 60)}′ ${two(a % 60)}″`;
}
const anglText = (deg) => deg >= 1 ? `${+deg.toFixed(2)}°` : deg * 60 >= 1 ? `${+(deg * 60).toFixed(1)}′` : `${+(deg * 3600).toPrecision(2)}″`;

export function createPictures({ openOverlay, closeOverlay, announce }) {
  const panel = document.createElement("section");
  panel.className = "pics gal studio-surface";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Pictures");
  panel.setAttribute("inert", "");
  panel.tabIndex = -1;
  panel.innerHTML = `
    <header class="gal-head">
      <div class="gal-titles"><h2>Pictures</h2></div>
      <div class="gal-tools" role="tablist"><button type="button" class="gal-chip" role="tab" data-shelf="isro">Photos from ISRO</button><button type="button" class="gal-chip" role="tab" data-shelf="deep">Space telescopes, up close</button></div>
      <button type="button" class="studio-close" data-close aria-label="Close">×</button>
    </header>
    <div class="pics-shelf" data-list tabindex="0"></div>
    <div class="gal-detail" data-detail hidden>
      <div class="gal-stage" data-stage tabindex="0" role="application" aria-label="Picture. Drag to move, wheel or plus and minus to zoom, arrows to move.">
        <canvas></canvas>
        <video data-clip controls controlslist="nofullscreen nodownload noremoteplayback" disablepictureinpicture loop muted playsinline hidden></video>
        <div class="gal-spin" data-spin hidden></div>
        <span class="gal-zoom" data-zoom></span>
        <div class="pics-north" data-north hidden aria-label="North"><i></i><b>N</b></div>
        <div class="pics-scale" data-scale hidden><i></i><span></span></div>
        <button type="button" class="gal-nav is-prev" data-step="-1" aria-label="Previous picture"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5"/></svg></button>
        <button type="button" class="gal-nav is-next" data-step="1" aria-label="Next picture"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 5.5 16 12l-6.5 6.5"/></svg></button>
        <div class="gal-stagebar"><button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" data-z="fit">Whole picture</button><button type="button" data-z="one">Every pixel</button><button type="button" data-z="in" aria-label="Zoom in">+</button></div>
      </div>
      <aside class="gal-info" data-info aria-live="polite"></aside>
    </div>`;
  document.body.append(panel);
  const $ = (s) => panel.querySelector(s), stage = $("[data-stage]"), canvas = $("canvas"), ctx = canvas.getContext("2d");
  const state = { shelves: null, shelf: "deep", item: null, at: 0, view: null, base: null, levels: null, note: "" };
  let worker = null, timer = 0, drawing = false;
  const tiles = new Map(), asked = new Set();

  // ── the shelves ─────────────────────────────────────────────────────────
  async function load() {
    try { const r = await fetch("/api/pictures"); if (r.ok) state.shelves = await r.json(); } catch { state.shelves ||= null; }
    return state.shelves;
  }
  const items = () => state.shelf === "deep" ? state.shelves.deep : state.shelves.isro.albums.flatMap((a) => a.pictures.map((p) => ({ ...p, album: a })));
  const small = (p) => p.album ? `/data/isro/${p.album.id}/small/${encodeURIComponent(p.file)}.jpg` : `/data/pictures/small/${p.id}.jpg`;
  const full = (p) => p.album ? `/data/isro/${p.album.id}/${encodeURIComponent(p.file)}` : `/data/pictures/${p.good && p.good.state !== "here" ? "preview/" : ""}${p.id}.jpg`;
  const maker = (p) => p.from || "ESA";                  // whose file the original is
  const tile = (p, i, sub) => `<button type="button" class="pics-tile" data-open="${i}"><img src="${small(p)}" alt="" loading="lazy" decoding="async"><span><b>${esc(p.title)}</b><small>${sub}</small></span></button>`;

  function shelf(name, album) {
    state.shelf = name;
    panel.querySelectorAll("[data-shelf]").forEach((b) => ["aria-selected", "aria-pressed"].forEach((a) => b.setAttribute(a, b.dataset.shelf === name)));
    const list = $("[data-list]");
    if (!state.shelves) { list.innerHTML = `<p class="studio-note">The pictures could not be read. Close this window and open it again.</p>`; return; }
    if (!items().length) { list.innerHTML = `<p class="studio-note">These pictures are not installed. Open Antariksha Helper and switch them on.</p>`; return; }
    let i = 0;
    list.innerHTML = name === "deep"
      ? `<p class="pics-intro">Pictures you can go into, down to single stars and far galaxies. Each one opens at once. Roman's come as a preview, and you choose between a good size and the original. With the original file from NASA or ESA you see every pixel.</p>`
        + [["Roman's first pictures, December 2026", items().filter((p) => p.telescope === "Roman")], ["Webb and Hubble", items().filter((p) => p.telescope !== "Roman")]].filter(([, l]) => l.length).map(([title, l]) => `<section><h3>${title}</h3><div class="pics-grid is-big">${l.map((p) => tile(p, items().indexOf(p), p.clip ? `${esc(p.telescope)}, a short clip` : `${esc(p.telescope)}, ${count(p.w * p.h)} pixels${p.state === "here" ? ". Full picture is here" : p.good?.state === "here" ? ". Good size is here" : ""}`)).join("")}</div></section>`).join("")
      : state.shelves.isro.albums.map((a) => `<section data-album="${a.id}"><h3>${esc(a.title)}</h3><p class="pics-intro">${esc(a.about)}</p><button type="button" class="gal-chip" data-read="photos/${a.id}">Read aloud</button><div class="pics-grid">${a.pictures.map((p) => tile({ ...p, album: a }, i++, `${p.w} × ${p.h}`)).join("")}</div></section>`).join("")
        + `<p class="studio-note">Photos: ISRO, shown as they are on <a href="https://www.isro.gov.in" target="_blank" rel="noopener">isro.gov.in</a>.</p>`;
    list.scrollTop = 0;
    if (album) list.querySelector(`[data-album="${album}"]`)?.scrollIntoView({ block: "start" });
  }

  // ── one picture ─────────────────────────────────────────────────────────
  async function show(index) {
    const all = items();
    state.at = (index + all.length) % all.length;
    const p = state.item = all[state.at];
    clear();
    $("[data-detail]").hidden = false;
    $("[data-list]").classList.add("is-under");
    requestAnimationFrame(() => $("[data-detail]").classList.add("is-open"));
    info();
    $("[data-spin]").hidden = false;
    state.view = null;
    if (p.clip) return clip(p);
    fit();
    // The little one stands in until the real one is there.
    for (const src of [small(p), full(p)]) {
      const img = new Image();
      img.src = src;
      try { await img.decode(); } catch { if (src === full(p) && state.item === p) { state.note = "This picture could not be opened."; info(); } continue; }
      if (state.item !== p) return;
      state.base = img;
      draw();
    }
    $("[data-spin]").hidden = true;
    if (!p.album) { await follow(); if (state.item?.id === p.id && state.item.state === "here") prepare(state.item); }
    stage.focus({ preventScroll: true });
  }
  /** A film instead of a picture: nothing to zoom, it just plays. */
  function clip(p) {
    const film = $("[data-clip]");
    stage.classList.add("is-clip");
    film.poster = full(p); film.src = `/data/pictures/${p.clip}`; film.hidden = false;
    film.setAttribute("aria-label", p.title);
    film.play().catch(() => {});
    $("[data-spin]").hidden = true;
    stage.focus({ preventScroll: true });
  }
  function clear() {
    const film = $("[data-clip]");
    if (!film.hidden) { film.pause(); film.removeAttribute("src"); film.load(); film.hidden = true; stage.classList.remove("is-clip"); }
    tiles.forEach((t) => t.close());
    tiles.clear(); asked.clear();
    state.levels = state.base = null; state.note = "";
    worker?.postMessage({ op: "close" });
  }
  const hide = () => { $("[data-detail]").hidden = true; $("[data-list]").classList.remove("is-under"); clear(); state.item = null; };
  function shut() {
    hide();
    $("[data-detail]").classList.remove("is-open");
    const i = state.at;
    if (state.shelf === "deep") { const top = $("[data-list]").scrollTop; shelf("deep"); $("[data-list]").scrollTop = top; }
    $(`[data-open="${i}"]`)?.focus();
  }

  function info() {
    const p = state.item, box = $("[data-info]");
    if (!p) return;
    const head = (over) => `<div class="gal-info-head"><button type="button" class="studio-btn" data-back>All pictures</button></div><span class="gal-date">${esc(over)}</span><h3 class="gal-title">${esc(p.title)}</h3>`;
    if (p.album) {
      box.innerHTML = `${head(p.album.title)}<p class="gal-credit">Photo: ${esc(p.album.credit || "ISRO")}</p>${state.note ? `<p class="sn-warn">${esc(state.note)}</p>` : ""}
        <p class="gal-exp">${esc(p.album.about)}</p><p class="gal-meta">${p.w} × ${p.h} pixels, ${mb(p.bytes)}. The file is shown just as ISRO published it.${p.ours ? " The title is ours; ISRO's page has none for this photo." : ""}</p>
        <div class="gal-actions"><button type="button" class="studio-btn" data-read="photos/${p.album.id}">Read aloud</button><a class="studio-btn" href="${full(p)}" download="${esc(p.file)}">Save a copy</a><a class="studio-btn" href="${esc(p.album.page)}" target="_blank" rel="noopener">ISRO's page</a></div>`;
      return;
    }
    box.innerHTML = `${head(p.telescope)}<p class="gal-credit">Picture: ${esc(p.credit)}</p><p class="gal-exp">${esc(p.text)}</p>
      <p class="gal-meta" data-where>${p.clip ? "Place in the sky" : "Centre"}: ${skyText(p)}</p>
      ${p.clip ? "" : `<div class="pics-full" data-full></div>`}
      <div class="gal-actions"><button type="button" class="studio-btn is-primary" data-sky>Show it in the sky</button><button type="button" class="studio-btn" data-read="picture/${p.id}">Read aloud</button>${p.good ? "" : `<a class="studio-btn" href="${p.clip ? `/data/pictures/${p.clip}` : full(p)}" download="${p.clip || `${p.id}.jpg`}">Save a copy</a>`}<a class="studio-btn" href="${esc(p.page)}" target="_blank" rel="noopener">${maker(p)}'s page</a></div>
      <p class="gal-meta">${esc(p.official)}. ${esc(p.licence || "CC BY 4.0")}. ${p.clip ? "" : `North and place in the sky come from ${maker(p)}'s own data for this picture.`}</p>`;
    fullBox();
  }
  /** What can be fetched, size by size. Roman's pictures come as a preview with two sizes to choose from, the others with the original only. */
  function fullBox() {
    const p = state.item, box = $("[data-full]");
    if (!box) return;
    if (!p.good) return part(box, originalHtml(p));
    if (!box.querySelector("[data-size]")) box.innerHTML = `<p data-seen></p><div class="pics-size" data-size="good"></div><div class="pics-size" data-size="original"></div>`;
    const seen = p.state === "here" && state.levels ? `You see the original, all ${count(p.w * p.h)} pixels.` : p.good.state === "here" ? "You see the good size." : "You see a small preview. Choose how much of the picture you want on this computer.";
    if (box.firstElementChild.textContent !== seen) box.firstElementChild.textContent = seen;
    const size = (name, f, about) => `<h4>${name}</h4><small>${f.w.toLocaleString("en")} × ${f.h.toLocaleString("en")} pixels, ${mb(f.bytes)}</small><p>${about}</p>`;
    part(box.querySelector('[data-size="good"]'), size("Good size", p.good, "A JPG that fills the whole screen sharply, with room to zoom in a little.") + (
      p.good.state === "coming" ? coming(p.good)
        : p.good.state === "here" ? `<div class="pics-do"><a class="studio-btn" href="${full(p)}" download="${p.id}.jpg">Save a copy</a>${button("remove", "Remove")}</div>`
          : `${warn(p.good.error)}${button("get", `${p.good.done ? "Go on with the download" : "Download"} (${mb(p.good.bytes - p.good.done)})`, true)}`));
    part(box.querySelector('[data-size="original"]'), size("Original", p, `The raw file from ${maker(p)} with nothing taken away, for going in to every pixel.`) + (p.state === "here" && state.levels && !state.note ? button("remove", "Remove") : originalHtml(p, true)));
  }
  const bar = (share, text) => `<div class="pics-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(share * 100)}"><i style="inline-size:${(share * 100).toFixed(1)}%"></i></div><small data-left>${text}</small>`;
  const button = (what, text, main) => `<button type="button" class="studio-btn${main ? " is-primary" : ""}" data-do="${what}">${text}</button>`;
  const warn = (text) => text ? `<p class="sn-warn">${esc(text)}</p>` : "";
  const coming = (f) => bar(f.done / f.bytes, `${mb(f.done)} of ${mb(f.bytes)}`) + button("stop", "Stop");
  /** chosen: it stands under its own heading, which has said already what it is. */
  function originalHtml(p, chosen) {
    if (state.note) return `${warn(state.note)}${p.state === "here" ? "" : button("get", "Try again")}`;
    if (p.state === "coming") return coming(p);
    if (p.state === "here") return state.levels ? `<p>You see the original, all ${count(p.w * p.h)} pixels.</p>${button("remove", `Remove it from this computer (${mb(p.bytes)})`)}` : bar(state.ready || 0, "Getting it ready. This happens only once.");
    const room = p.bytes > 1e9 ? `With the smaller sizes that the zoom needs it takes ${mb(p.bytes + p.w * p.h)} on this computer.` : "";
    return (p.error ? warn(p.error) : chosen ? `<p>${room}</p>` : `<p>This is the smaller copy. The original has ${count(p.w * p.h)} pixels, straight from ${maker(p)} with nothing taken away. ${room}</p>`)
      + button("get", `${p.done ? "Go on with the download" : chosen ? "Download" : "Get the original"} (${mb(p.bytes - (p.done || 0))})`, !chosen);
  }
  /** Fills a box anew, but the button under the pointer must not be made anew twice a second. */
  function part(box, html) {
    const old = box.querySelector(".pics-bar"), next = document.createElement("div");
    next.innerHTML = html;
    if (old && next.querySelector(".pics-bar") && box.children.length === next.children.length) { old.replaceWith(next.querySelector(".pics-bar")); box.querySelector("[data-left]").replaceWith(next.querySelector("[data-left]")); }
    else if (box.dataset.was !== html || old) box.replaceChildren(...next.childNodes);
    box.dataset.was = html;
  }
  /** Puts the best copy that is here behind the squares of the original. */
  async function back(p) {
    const img = new Image();
    img.src = full(p);
    try { await img.decode(); } catch { return; }
    if (state.item?.id === p.id) { state.base = img; draw(); }
  }
  async function act(what, size = "original") {
    const p = state.item;
    if (size === "original") state.note = "";
    if (what === "remove" && size === "original") { clear(); worker?.postMessage({ op: "forget", id: p.id }); back(p); }
    try {
      const r = await fetch("/api/pictures", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: p.id, do: what, size }) });
      Object.assign(p, { error: "" }, await r.json());
    } catch { (size === "good" ? p.good : p).error = "The Studio's own server does not answer."; }
    if (what === "remove" && size === "good") back(p);
    if (state.item === p) fullBox();
    follow();
  }
  /** Looks how the downloads stand, as long as one runs. */
  async function follow() {
    clearTimeout(timer);
    const got = await load();
    if (!got) return;
    const p = state.item && !state.item.album ? got.deep.find((x) => x.id === state.item.id) : null;
    if (p) {
      const came = state.item.state === "coming" && p.state === "here", good = state.item.good?.state === "coming" && p.good?.state === "here";
      state.item = p;
      fullBox();
      if (good) { announce?.(`${p.title}: the good size is here`); back(p); }
      if (came) { announce?.(`${p.title}: the original is here`); prepare(p); }
    }
    if (got.deep.some((x) => x.state === "coming" || x.good?.state === "coming") && panel.classList.contains("is-open")) timer = setTimeout(follow, 600);
  }

  // ── the original, piece by piece ────────────────────────────────────────
  function prepare(p) {
    if (!worker) {
      worker = new Worker("/pictures-worker.js", { type: "module" });
      worker.onmessage = ({ data }) => {
        if (data.id !== state.item?.id) return data.image?.close();
        if (data.op === "preparing") { state.ready = data.part; fullBox(); }
        if (data.op === "ready") { state.levels = data.levels; fullBox(); draw(); }
        if (data.op === "tile") {
          const key = `${data.level}/${data.x}/${data.y}`;
          asked.delete(key);
          tiles.get(key)?.close();
          tiles.set(key, data.image);
          draw();
        }
        if (data.op === "failed") { if (data.what === "tile") return void setTimeout(() => asked.delete(`${data.level}/${data.x}/${data.y}`), 3000); state.note = data.error; fullBox(); }
      };
    }
    state.ready = 0;
    fullBox();
    worker.postMessage({ op: "open", id: p.id });
  }

  // view: x, y = the point of the picture (in its own pixels) at the middle of the stage; k = screen pixels per picture pixel
  const box = () => stage.getBoundingClientRect();
  const fitScale = () => { const b = box(); return Math.min(b.width / state.item.w, b.height / state.item.h); };
  const most = () => Math.max(8, fitScale() * 4);
  function fit() { if (state.item && !state.item.clip) { state.view = { x: state.item.w / 2, y: state.item.h / 2, k: fitScale(), whole: true }; draw(); } }
  function move(view) {
    const p = state.item, b = box(), k = Math.min(most(), Math.max(fitScale(), view.k)), halfW = b.width / 2 / k, halfH = b.height / 2 / k;
    const hold = (v, size, half) => half * 2 >= size ? size / 2 : Math.min(size - half, Math.max(half, v));
    state.view = { k, x: hold(view.x, p.w, halfW), y: hold(view.y, p.h, halfH), whole: k <= fitScale() * 1.0001 };
    draw();
  }
  function zoomAt(factor, cx, cy) {
    const v = state.view, b = box(), dx = (cx ?? b.left + b.width / 2) - b.left - b.width / 2, dy = (cy ?? b.top + b.height / 2) - b.top - b.height / 2;
    const k = Math.min(most(), Math.max(fitScale(), v.k * factor));
    move({ k, x: v.x + dx / v.k - dx / k, y: v.y + dy / v.k - dy / k });
  }
  function draw() { if (!drawing) { drawing = true; requestAnimationFrame(() => { drawing = false; paint(); }); } }

  function paint() {
    const p = state.item, v = state.view, b = box(), dpr = devicePixelRatio || 1;
    if (!p || !v || !b.width) return;
    const W = Math.round(b.width * dpr), H = Math.round(b.height * dpr), k = v.k * dpr;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const X = (x) => (x - v.x) * k + W / 2, Y = (y) => (y - v.y) * k + H / 2;
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingQuality = "high";
    if (state.base) { ctx.imageSmoothingEnabled = state.levels || k * p.w / state.base.naturalWidth < 2.5; ctx.drawImage(state.base, X(0), Y(0), p.w * k, p.h * k); }
    if (state.levels) {
      const want = Math.min(state.levels.length - 1, Math.max(0, Math.floor(Math.log2(1 / k) + 0.01))), need = [];
      ctx.imageSmoothingEnabled = k < 2;
      for (let level = Math.min(state.levels.length - 1, want + 2); level >= want; level--) {
        const size = TILE * 2 ** level, l = state.levels[level];
        const x0 = Math.max(0, Math.floor((v.x - W / 2 / k) / size)), x1 = Math.min(Math.ceil(l.w / TILE) - 1, Math.floor((v.x + W / 2 / k) / size));
        const y0 = Math.max(0, Math.floor((v.y - H / 2 / k) / size)), y1 = Math.min(Math.ceil(l.h / TILE) - 1, Math.floor((v.y + H / 2 / k) / size));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const key = `${level}/${x}/${y}`, t = tiles.get(key);
          if (t) {
            tiles.delete(key); tiles.set(key, t);
            const a = Math.round(X(x * size)), c = Math.round(Y(y * size));
            ctx.drawImage(t, a, c, Math.round(X(x * size + t.width * 2 ** level)) - a, Math.round(Y(y * size + t.height * 2 ** level)) - c);
          } else if (level === want && !asked.has(key)) need.push({ level, x, y, far: Math.hypot((x + 0.5) * size - v.x, (y + 0.5) * size - v.y) });
        }
      }
      if (need.length) {
        // what was asked before and is no longer in sight is dropped by the worker
        asked.clear();
        need.sort((a, c) => a.far - c.far);
        need.forEach((t) => asked.add(`${t.level}/${t.x}/${t.y}`));
        worker.postMessage({ op: "want", id: p.id, tiles: need.map(({ level, x, y }) => ({ level, x, y })) });
      }
      while (tiles.size > KEEP) { const [key, t] = tiles.entries().next().value; t.close(); tiles.delete(key); }
    }
    hud(p, v, b);
  }
  function hud(p, v, b) {
    $("[data-zoom]").textContent = Math.abs(v.k * (devicePixelRatio || 1) - 1) < 0.01 ? "Every pixel" : v.k >= 1 ? `${+v.k.toFixed(1)} times` : `${(v.k * 100).toPrecision(2)} %`;
    const sky = Boolean(p.arcmin), scale = $("[data-scale]"), north = $("[data-north]");
    scale.hidden = north.hidden = !sky;
    if (!sky) return;
    const perPx = p.arcmin[0] / 60 / p.w / v.k, room = perPx * Math.min(150, b.width / 4) * 3600;       // arcseconds
    const step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300, 600, 1200, 1800, 3600].filter((s) => s <= room).pop() || 0.1;
    scale.firstElementChild.style.width = `${step / 3600 / perPx / (b.width / stage.offsetWidth)}px`;
    scale.lastElementChild.textContent = anglText(step / 3600);
    north.style.transform = `rotate(${p.north}deg)`;
    north.lastElementChild.style.transform = `rotate(${-p.north}deg)`;
  }

  // ── hands ───────────────────────────────────────────────────────────────
  const fingers = new Map();
  let pinch = 0;
  stage.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    stage.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pinch = 0;
    stage.classList.add("is-grabbing");
  });
  stage.addEventListener("pointermove", (e) => {
    const f = fingers.get(e.pointerId), v = state.view;
    if (!v) return;
    if (!f) {
      const p = state.item, where = $("[data-where]");
      if (!where || e.pointerType === "touch") return;
      const b = box(), x = (v.x + (e.clientX - b.left - b.width / 2) / v.k) / p.w, y = (v.y + (e.clientY - b.top - b.height / 2) / v.k) / p.h;
      const inside = x >= 0 && x <= 1 && y >= 0 && y <= 1;
      where.textContent = inside ? `Under the pointer: ${skyText(skyAt(p, x, y))}` : `Centre: ${skyText(p)}`;
      return;
    }
    const mid = (l) => [l.reduce((s, q) => s + q.x, 0) / l.length, l.reduce((s, q) => s + q.y, 0) / l.length], [ax, ay] = mid([...fingers.values()]);
    f.x = e.clientX; f.y = e.clientY;
    const list = [...fingers.values()], [bx, by] = mid(list);
    move({ ...v, x: v.x - (bx - ax) / v.k, y: v.y - (by - ay) / v.k });
    if (list.length === 2) { const far = Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y); if (pinch) zoomAt(far / pinch, bx, by); pinch = far; }
  });
  for (const k of ["pointerup", "pointercancel"]) stage.addEventListener(k, (e) => { fingers.delete(e.pointerId); pinch = 0; if (!fingers.size) stage.classList.remove("is-grabbing"); });
  stage.addEventListener("wheel", (e) => { e.preventDefault(); if (state.view) zoomAt(Math.exp(-Math.max(-240, Math.min(240, e.deltaY * (e.deltaMode ? 33 : 1))) * 0.0018), e.clientX, e.clientY); }, { passive: false });
  stage.addEventListener("dblclick", (e) => { if (state.view && !e.target.closest("button")) zoomAt(3, e.clientX, e.clientY); });
  panel.addEventListener("keydown", (e) => {
    if ($("[data-detail]").hidden || e.target.matches("a,input") || e.ctrlKey || e.metaKey || e.altKey) return;
    const v = state.view, b = box(), go = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (e.key === "Escape") shut();
    else if (state.item.clip) { const by = { ArrowLeft: -1, PageUp: -1, ArrowRight: 1, PageDown: 1 }[e.key]; if (!by || e.target.matches("video")) return; show(state.at + by); }
    else if (e.key === "+" || e.key === "=") zoomAt(1.5);
    else if (e.key === "-") zoomAt(1 / 1.5);
    else if (e.key === "0") fit();
    else if (e.key === "PageDown") show(state.at + 1);
    else if (e.key === "PageUp") show(state.at - 1);
    else if (go && v.whole && go[0]) show(state.at + go[0]);
    else if (go) move({ ...v, x: v.x + go[0] * b.width * 0.2 / v.k, y: v.y + go[1] * b.height * 0.2 / v.k });
    else return;
    e.preventDefault(); e.stopPropagation();
  });
  new ResizeObserver(() => { if (state.item && state.view) state.view.whole ? fit() : move(state.view); }).observe(stage);

  function showInSky(p) {
    const app = window.__antariksha, was = app.getMode?.();
    closeOverlay(panel);
    if (was !== "solar") app.setAtlasMode("solar", true);
    setTimeout(() => app.scene.focusSkyDirection(app.scene.skyDirectionForRaDec(p.ra, p.dec), p.title), was === "solar" ? 0 : 900);
    announce?.(`${p.title}: here it is among the stars`);
  }
  panel.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-close")) return closeOverlay(panel);
    if (b.dataset.shelf) { if (state.item) hide(); return shelf(b.dataset.shelf); }
    if (b.dataset.read) return window.__antarikshaVoice?.speakCard(b.dataset.read);
    if (b.dataset.open) return show(Number(b.dataset.open));
    if (b.dataset.step) return show(state.at + Number(b.dataset.step));
    if (b.hasAttribute("data-back")) return shut();
    if (b.hasAttribute("data-sky")) return showInSky(state.item);
    if (b.dataset.do) return act(b.dataset.do, b.closest("[data-size]")?.dataset.size);
    if (b.dataset.z === "fit") return fit();
    if (b.dataset.z === "one") return move({ ...state.view, k: 1 / (devicePixelRatio || 1) });
    if (b.dataset.z) zoomAt(b.dataset.z === "in" ? 1.6 : 1 / 1.6);
  });

  return {
    element: panel,
    /** Opens a shelf. which: an album of ISRO, or the id of a picture of Roman, Webb or Hubble. */
    async open(name = state.shelf, which) {
      openOverlay(panel);
      if (state.item) hide();
      if (!state.shelves) $("[data-list]").innerHTML = `<p class="studio-note">Loading</p>`;
      await load();
      shelf(name, which);
      const i = name === "deep" && state.shelves ? state.shelves.deep.findIndex((p) => p.id === which) : -1;
      if (i >= 0) return show(i);
      follow();
    },
  };
}
