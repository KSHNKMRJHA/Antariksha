// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — APOD gallery (claude edition, 2026-12-20)
//
// 30 years of NASA's Astronomy Picture of the Day, from the local archive.
//   Data     media/apod/index.json (tools/apod_pack.py): days, files, object links,
//            byObject; explanations in media/apod/text/YYYY.json, loaded on demand.
//   Images   media/apod/images/<name>  originals, full resolution, never re-encoded
//            media/apod/thumbs/<name>.jpg  ~480 px, only for the grid
//   UI       "Gallery" top pill (key G), a plane-2 .studio-surface with a year rail and a
//            virtualised grid (only the visible rows exist in the DOM), search, filters,
//            On this day, Shuffle; a detail view with zoom/pan, versions, object chips,
//            Read aloud and a slideshow.
//   Links    window "antariksha:gallery" {cardId | date | today} opens it; on
//            "antariksha:select" the inspector gets an "APOD photos (n)" button;
//            voiceover.js and mediahub.js ask window.__antarikshaGallery.
//   Overlay  opened with the studio's openOverlay (backdrop, Esc, shortcuts pause);
//            Esc steps back from the detail to the grid first (panel.__dismiss).
//   Conventions: docs/DESIGN-SYSTEM.md (Spatial Glass), docs/GALLERY.md.
// ═══════════════════════════════════════════════════════════════════════════
import { icon, swapHtml, swap, pulse, reduced } from "/ui/ux.js";

const INDEX_URL = "/media/apod/index.json";
const LS_KEY = "antariksha.gallery";
const INTERVALS = [5, 8, 12, 20];
const GAP = 8;
const IMG_EXT = /\.(jpe?g|png|gif|webp)$/i;
const VIDEO_EXT = /\.(mp4|webm|mov|m4v)$/i;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const enc = (n) => encodeURIComponent(n);
const fmtMB = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`);
const fmtDate = (d) => { if (!d) return ""; const t = new Date(`${d}T12:00:00Z`); return t.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }); };
const announce = (m) => window.__antariksha?.announce?.(m);
const isTyping = () => /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || "") || document.activeElement?.isContentEditable;

let prefs = { interval: 8, linked: false, images: false };
try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem(LS_KEY) || "{}") }; } catch { /* defaults */ }
const savePrefs = () => { try { localStorage.setItem(LS_KEY, JSON.stringify(prefs)); } catch { /* private mode */ } };

// ── data ───────────────────────────────────────────────────────────────────
let idx = null, loading = null;
const texts = new Map();          // year -> Promise<{date: text}>
let allTextLoaded = false;

function loadIndex() {
  if (!loading) {
    loading = fetch(INDEX_URL).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => {
      if (!d) return null;
      d.days.sort((a, b) => (a.date < b.date ? 1 : -1));            // newest first
      for (const day of d.days) {
        day._t = `${day.date} ${day.title} ${day.credit}`.toLowerCase();
        day._thumb = day.files.find((f) => f.thumb !== false && /\.(jpe?g|png|gif|tiff?|webp|bmp)$/i.test(f.name)) || null;
      }
      d.byDate = new Map(d.days.map((x) => [x.date, x]));
      idx = d;
      return d;
    });
  }
  return loading;
}
const thumbUrl = (f) => (f ? `${idx.thumbBase}${enc(f.name)}.jpg` : "");
const imageUrl = (f) => `${idx.imageBase}${enc(f.name)}`;

function textFor(date) {
  if (!idx?.textBase || !date) return Promise.resolve(idx?.byDate.get(date)?.explanation || "");
  const y = date.slice(0, 4);
  if (!texts.has(y)) texts.set(y, fetch(`${idx.textBase}${y}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
  return texts.get(y).then((t) => t[date] || "");
}
async function loadAllText() {
  if (allTextLoaded || !idx) return;
  const years = idx.textYears || [];
  await Promise.all(years.map((y) => textFor(`${y}-01-01`)));
  for (const y of years) {
    const t = await texts.get(y);
    for (const [d, e] of Object.entries(t)) { const day = idx.byDate.get(d); if (day) day._e = e.toLowerCase(); }
  }
  allTextLoaded = true;
}

// ── state ──────────────────────────────────────────────────────────────────
const f = { q: "", obj: null, md: null, linked: prefs.linked, images: prefs.images };
let view = [];                    // filtered days (newest first)
let panel = null, pill = null, scroller = null, spacer = null, yearsEl = null;
let cols = 4, tileW = 160, rowH = 168;
const live = new Map();           // view index -> tile element
const pool = [];
let io = null, raf = 0;
const det = { open: false, i: -1, file: 0, s: 1, fit: 1, tx: 0, ty: 0, w: 0, h: 0, timer: 0, playing: false };

function filtered() {
  if (!idx) return [];
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = idx.days.filter((d) => {
    if (f.obj && !(d.objects || []).includes(f.obj)) return false;
    if (f.md && d.date.slice(5) !== f.md) return false;
    if (f.linked && !d.objects?.length) return false;
    if (f.images && d.media_type !== "image") return false;
    for (const w of words) if (!d._t.includes(w) && !(d._e && d._e.includes(w))) return false;
    return true;
  });
  if (!f.obj && !f.md && !f.linked && !f.images && !words.length) {
    for (const u of idx.unsorted) list.push({ date: "", title: u.name, credit: "", media_type: "image", files: [u], _thumb: u.thumb === false ? null : u, unsorted: true, _t: u.name.toLowerCase() });
  }
  return list;
}

// ── panel ──────────────────────────────────────────────────────────────────
const GALLERY_ICON = `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2.6"/><path d="m4.5 17 4.6-4.6 3.4 3.4 2.4-2.4 4.6 4.6" stroke-linejoin="round"/><circle cx="15.6" cy="9.4" r="1.6"/></svg>`;

function buildPill() {
  const host = document.querySelector(".hud-top .top-right");
  if (!host || document.getElementById("galleryToggle")) return;
  pill = document.createElement("button");
  pill.type = "button";
  pill.className = "top-pill gal-pill";
  pill.id = "galleryToggle";
  pill.title = "APOD gallery: 30 years of Astronomy Pictures of the Day (G)";
  pill.setAttribute("aria-label", "APOD gallery");
  pill.innerHTML = `${GALLERY_ICON}<span>Gallery</span>`;
  pill.addEventListener("click", () => toggle());
  host.insertBefore(pill, document.getElementById("hudCollapseAll") || host.firstChild);
}

function buildPanel() {
  panel = document.createElement("section");
  panel.className = "gal studio-surface";
  Object.entries({ role: "dialog", "aria-modal": "true", "aria-labelledby": "galTitle", tabindex: "-1", inert: "" }).forEach(([k, v]) => panel.setAttribute(k, v));
  panel.innerHTML = `
    <header class="gal-head">
      <span class="gal-grab" aria-hidden="true"></span>
      <div class="gal-titles"><span class="studio-kicker">Studio · NASA APOD</span><h2 id="galTitle">Gallery</h2></div>
      <label class="gal-search">${icon("search")}<input type="search" data-q placeholder="Search titles, explanations, credits" aria-label="Search the gallery" autocomplete="off" spellcheck="false"></label>
      <div class="gal-tools" role="group" aria-label="Filters">
        <button type="button" class="gal-chip" data-f="linked" aria-pressed="${f.linked}" title="Only days linked to an object in the atlas">${icon("tag")}<span>Objects</span></button>
        <button type="button" class="gal-chip" data-f="images" aria-pressed="${f.images}" title="Hide video days">${icon("camera")}<span>Images</span></button>
        <button type="button" class="gal-chip" data-f="today" aria-pressed="false" title="Pictures from this date in every year">${icon("clock")}<span>On this day</span></button>
        <button type="button" class="gal-chip" data-shuffle title="Open a random picture">${icon("burst")}<span>Shuffle</span></button>
      </div>
      <button type="button" class="studio-close" data-close aria-label="Close gallery">${icon("close")}</button>
    </header>
    <div class="gal-status" data-status role="status"></div>
    <div class="gal-main">
      <nav class="gal-years" data-years aria-label="Years"></nav>
      <div class="gal-scroll" data-scroll tabindex="0" aria-label="Pictures"><div class="gal-spacer" data-spacer></div></div>
    </div>
    <section class="gal-detail" data-detail hidden aria-label="Picture">
      <div class="gal-stage" data-stage>
        <img data-img alt="" draggable="false" decoding="async">
        <video data-video controls playsinline hidden></video>
        <p class="gal-noimg" data-noimg hidden></p>
        <span class="gal-spin" data-spin aria-hidden="true"></span>
        <span class="gal-zoom" data-zoomhud aria-live="off"></span>
        <button type="button" class="gal-nav is-prev" data-prev aria-label="Previous picture"><svg class="ux-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5"/></svg></button>
        <button type="button" class="gal-nav is-next" data-next aria-label="Next picture"><svg class="ux-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 5.5 16 12l-6.5 6.5"/></svg></button>
        <div class="gal-stagebar">
          <button type="button" data-zoom="-1" aria-label="Zoom out">−</button>
          <button type="button" data-zoom="0" aria-label="Fit to the window">Fit</button>
          <button type="button" data-zoom="1" aria-label="Actual pixels">1:1</button>
          <button type="button" data-zoom="+1" aria-label="Zoom in">+</button>
        </div>
      </div>
      <aside class="gal-info">
        <header class="gal-info-head">
          <button type="button" class="studio-btn is-mini" data-back aria-label="Back to the grid">${icon("grid")}Grid</button>
          <span class="gal-date" data-date></span>
          <button type="button" class="studio-close" data-close aria-label="Close gallery">${icon("close")}</button>
        </header>
        <h3 class="gal-title" data-title></h3>
        <p class="gal-credit" data-credit></p>
        <div class="gal-versions" data-versions role="group" aria-label="Versions"></div>
        <p class="gal-meta" data-meta></p>
        <div class="gal-objs" data-objs></div>
        <div class="gal-exp" data-exp></div>
        <footer class="gal-actions">
          <button type="button" class="studio-btn" data-read>${icon("voice")}Read aloud</button>
          <button type="button" class="studio-btn" data-screen title="Show this picture in the floating media screen">${icon("media")}On screen</button>
          <a class="studio-btn" data-page target="_blank" rel="noopener noreferrer">${icon("external")}APOD page</a>
          <span class="gal-show">
            <button type="button" class="studio-btn is-primary" data-play aria-label="Start slideshow">${swapHtml(["play", "pause"])}<span>Slideshow</span></button>
            <select class="gal-interval" data-interval aria-label="Seconds per picture">${INTERVALS.map((s) => `<option value="${s}"${s === prefs.interval ? " selected" : ""}>${s} s</option>`).join("")}</select>
          </span>
        </footer>
      </aside>
    </section>`;
  document.body.append(panel);
  const q = (s) => panel.querySelector(s);
  scroller = q("[data-scroll]"); spacer = q("[data-spacer]"); yearsEl = q("[data-years]");

  // studio overlay hooks: Esc steps back one level; closing from outside stops the show
  panel.__dismiss = () => { if (det.open) { closeDetail(); return true; } return false; };
  new MutationObserver(() => { if (!panel.classList.contains("is-open")) { stopShow(); window.speechSynthesis?.cancel?.(); } })
    .observe(panel, { attributes: true, attributeFilter: ["class"] });

  let qTimer = 0;
  q("[data-q]").addEventListener("input", (e) => {
    clearTimeout(qTimer);
    qTimer = setTimeout(async () => {
      f.q = e.target.value.trim();
      if (f.q && !allTextLoaded) { setStatus("Searching titles… (loading explanations)"); refresh(); await loadAllText(); }
      refresh();
    }, 160);
  });
  panel.addEventListener("click", onClick);
  scroller.addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; renderGrid(); syncYear(); }); }, { passive: true });
  scroller.addEventListener("click", (e) => { const t = e.target.closest(".gal-tile"); if (t) openDetail(Number(t.dataset.i)); });
  scroller.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { const t = e.target.closest(".gal-tile"); if (t) { e.preventDefault(); openDetail(Number(t.dataset.i)); } }
  });
  new ResizeObserver(() => { if (panel.classList.contains("is-open")) layout(); if (det.open) fitZoom(); }).observe(scroller);
  io = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) loadThumb(en.target);
  }, { root: scroller, rootMargin: "240px 0px" });
  q("[data-interval]").addEventListener("change", (e) => { prefs.interval = Number(e.target.value); savePrefs(); if (det.playing) { stopShow(); startShow(); } });
  bindStage();
  panel.addEventListener("keydown", onKey);
}

function onClick(e) {
  const b = e.target.closest("button, a");
  if (!b) return;
  if (b.hasAttribute("data-close")) return close();
  if (b.dataset.f) {
    const k = b.dataset.f;
    if (k === "today") { const t = new Date(); f.md = f.md ? null : `${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; }
    else { f[k] = !f[k]; prefs[k] = f[k]; savePrefs(); }
    syncChips(); refresh(); pulse(b);
    return;
  }
  if (b.hasAttribute("data-shuffle")) { if (view.length) openDetail(Math.floor(Math.random() * view.length)); return; }
  if (b.hasAttribute("data-clear-obj")) { f.obj = null; refresh(); return; }
  if (b.dataset.year) { jumpYear(b.dataset.year); return; }
  if (b.hasAttribute("data-back")) return closeDetail();
  if (b.hasAttribute("data-prev")) return step(-1);
  if (b.hasAttribute("data-next")) return step(1);
  if (b.dataset.ver !== undefined) { showFile(Number(b.dataset.ver)); return; }
  if (b.dataset.zoom) { const z = b.dataset.zoom; if (z === "0") fitZoom(); else if (z === "1") zoomTo(1); else zoomBy(z === "+1" ? 1.5 : 1 / 1.5); return; }
  if (b.hasAttribute("data-read")) return readAloud(b);
  if (b.hasAttribute("data-screen")) return toScreen();
  if (b.hasAttribute("data-play")) return det.playing ? stopShow() : startShow();
  if (b.dataset.fly) return flyTo(b.dataset.fly);
  if (b.dataset.objf) { f.obj = b.dataset.objf; closeDetail(); refresh(); return; }
}

function syncChips() {
  panel.querySelector('[data-f="linked"]').setAttribute("aria-pressed", String(f.linked));
  panel.querySelector('[data-f="images"]').setAttribute("aria-pressed", String(f.images));
  panel.querySelector('[data-f="today"]').setAttribute("aria-pressed", String(Boolean(f.md)));
}
function setStatus(html) { panel.querySelector("[data-status]").innerHTML = html; }

function refresh(keepScroll = false) {
  view = filtered();
  const parts = [`<b>${view.length.toLocaleString()}</b> ${view.length === 1 ? "picture" : "pictures"}`];
  if (f.obj) parts.push(`<span class="gal-objfilter">${icon("tag")}${esc(idx.objectNames?.[f.obj] || f.obj)}<button type="button" data-clear-obj aria-label="Show all objects">${icon("close")}</button></span>`);
  if (f.md) parts.push(`on ${esc(fmtDate(`2000-${f.md}`).replace(/,?\s*2000/, ""))} in every year`);
  if (f.q && !allTextLoaded) parts.push("searching titles; explanations loading…");
  setStatus(parts.join(" · "));
  renderYears();
  if (!keepScroll) scroller.scrollTop = 0;
  layout();
}

// ── year rail ──────────────────────────────────────────────────────────────
let yearFirst = new Map();
function renderYears() {
  yearFirst = new Map();
  const counts = new Map();
  view.forEach((d, i) => { const y = d.unsorted ? "Unsorted" : d.date.slice(0, 4); if (!yearFirst.has(y)) yearFirst.set(y, i); counts.set(y, (counts.get(y) || 0) + 1); });
  yearsEl.innerHTML = [...yearFirst.keys()].map((y) => `<button type="button" data-year="${y}" title="${counts.get(y)} pictures">${y === "Unsorted" ? "Other" : y}<small>${counts.get(y)}</small></button>`).join("");
}
function jumpYear(y) {
  const i = yearFirst.get(y);
  if (i === undefined) return;
  const top = Math.floor(i / cols) * rowH;
  const far = Math.abs(top - scroller.scrollTop) > scroller.clientHeight * 3;   // long jumps are instant
  scroller.scrollTo({ top, behavior: reduced() || far ? "auto" : "smooth" });
}
let curYear = null;
function syncYear() {
  const i = Math.min(view.length - 1, Math.floor((scroller.scrollTop + 4) / rowH) * cols);
  const d = view[i];
  const y = d ? (d.unsorted ? "Unsorted" : d.date.slice(0, 4)) : null;
  if (y === curYear) return;
  curYear = y;
  yearsEl.querySelectorAll("[data-year]").forEach((b) => b.classList.toggle("is-current", b.dataset.year === y));
  const cur = yearsEl.querySelector(".is-current");
  if (cur) { const r = cur.offsetTop - yearsEl.clientHeight / 2; if (Math.abs(yearsEl.scrollTop - r) > yearsEl.clientHeight / 3) yearsEl.scrollTo({ top: r }); }
}

// ── virtualised grid ───────────────────────────────────────────────────────
function layout() {
  const w = scroller.clientWidth - 2 * GAP;
  if (w <= 0) return;
  const min = innerWidth <= 640 ? 104 : 156;
  cols = Math.max(2, Math.floor((w + GAP) / (min + GAP)));
  tileW = (w - GAP * (cols - 1)) / cols;
  rowH = Math.round(tileW + GAP);
  spacer.style.height = `${Math.ceil(view.length / cols) * rowH + GAP}px`;
  for (const [, el] of live) recycle(el);
  live.clear();
  renderGrid();
  curYear = null; syncYear();
}
function recycle(el) { io.unobserve(el); thumbDone(el); el._retried = false; el.remove(); el._i = -1; pool.push(el); }
function makeTile() {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "gal-tile";
  el.innerHTML = `<img alt="" decoding="async" draggable="false"><span class="gal-cap"><b></b><small></small></span><i class="gal-badge" title="Video day">${icon("play")}</i>`;
  const img = el.querySelector("img");
  img.addEventListener("load", () => { img.classList.add("is-in"); thumbDone(el); });
  img.addEventListener("error", () => {
    thumbDone(el);
    if (el._retried || el._i < 0 || !img.dataset.src) return;
    el._retried = true;                                   // the local server can refuse a burst: try once more
    setTimeout(() => { if (el._i >= 0 && img.dataset.src) { img.removeAttribute("src"); loadThumb(el); } }, 500);
  });
  return el;
}
function renderGrid() {
  if (!view.length) { for (const [, el] of live) recycle(el); live.clear(); return; }
  const top = scroller.scrollTop, h = scroller.clientHeight;
  const r0 = Math.max(0, Math.floor(top / rowH) - 2), r1 = Math.ceil((top + h) / rowH) + 2;
  const i0 = r0 * cols, i1 = Math.min(view.length, r1 * cols);
  for (const [i, el] of live) if (i < i0 || i >= i1) { recycle(el); live.delete(i); }
  const vis0 = Math.floor(top / rowH) * cols, vis1 = Math.ceil((top + h) / rowH) * cols;
  for (let i = i0; i < i1; i++) {
    if (live.has(i)) continue;
    const el = pool.pop() || makeTile();
    const d = view[i];
    el._i = i;
    el.dataset.i = String(i);
    el.style.cssText = `width:${tileW}px;height:${tileW}px;transform:translate(${GAP + (i % cols) * (tileW + GAP)}px,${GAP + Math.floor(i / cols) * rowH}px)`;
    const img = el.querySelector("img");
    img.classList.remove("is-in");
    thumbDone(el);
    img.removeAttribute("src");
    img.dataset.src = d._thumb ? thumbUrl(d._thumb) : "";
    el.querySelector("b").textContent = d.title;
    el.querySelector("small").textContent = d.unsorted ? "unsorted file" : d.date;
    el.setAttribute("aria-label", `${d.title}${d.date ? `, ${fmtDate(d.date)}` : ""}`);
    const badge = el.querySelector(".gal-badge");
    badge.hidden = d.media_type !== "video";
    el.classList.toggle("is-noimg", !d._thumb);
    spacer.append(el);
    live.set(i, el);
    if (i >= vis0 && i < vis1) loadThumb(el); else io.observe(el);
  }
}
// Thumbnails load at most 6 at a time: the studio server (Python, HTTP/1.0) refuses
// connections past a short accept backlog, and a grid asks for ~50 at once.
const thumbQueue = [];
let thumbsInFlight = 0;
function loadThumb(el) {
  io.unobserve(el);
  const img = el.querySelector("img");
  if (!img.dataset.src || img.getAttribute("src") === img.dataset.src || el._queued) return;
  el._queued = true;
  thumbQueue.push(el);
  pumpThumbs();
}
function pumpThumbs() {
  while (thumbsInFlight < 6 && thumbQueue.length) {
    const el = thumbQueue.shift();
    el._queued = false;
    const img = el.querySelector("img");
    if (el._i < 0 || !img.dataset.src || img.getAttribute("src") === img.dataset.src) continue;
    thumbsInFlight++;
    el._busy = true;
    img.src = img.dataset.src;
  }
}
function thumbDone(el) {
  if (!el._busy) return;
  el._busy = false;
  thumbsInFlight--;
  pumpThumbs();
}

// ── detail ─────────────────────────────────────────────────────────────────
function openDetail(i) {
  if (!view[i]) return;
  det.i = i;
  const d = view[i];
  const detail = panel.querySelector("[data-detail]");
  if (!det.open) {
    det.open = true;
    detail.hidden = false;
    requestAnimationFrame(() => detail.classList.add("is-open"));
  }
  const q = (s) => panel.querySelector(s);
  q("[data-date]").textContent = d.unsorted ? "Unsorted file" : fmtDate(d.date);
  q("[data-title]").textContent = d.title;
  q("[data-credit]").textContent = d.credit ? `Credit: ${d.credit}` : d.unsorted ? "" : "Credit: NASA / public domain unless noted on the APOD page";
  const page = q("[data-page]");
  page.hidden = !d.page;
  if (d.page) page.href = d.page;
  q("[data-versions]").innerHTML = d.files.length > 1 ? d.files.map((fl, k) => `<button type="button" data-ver="${k}" aria-pressed="${k === 0}">${esc(fl.role === "hd" ? "HD" : fl.role === "small" ? "Small" : "Variant")}<small>${fl.w && fl.h ? `${fl.w}×${fl.h}` : fmtMB(fl.bytes)}</small></button>`).join("") : "";
  q("[data-objs]").innerHTML = (d.objects || []).map((cid) => {
    const n = idx.byObject?.[cid]?.length || 0;
    return `<span class="gal-obj"><button type="button" data-fly="${esc(cid)}" title="Show ${esc(idx.objectNames?.[cid] || cid)} in the 3D view">${icon("planet")}${esc(idx.objectNames?.[cid] || cid)}</button>${n > 1 ? `<button type="button" data-objf="${esc(cid)}" title="All ${n} APOD pictures of it" aria-label="All ${n} pictures">${n}</button>` : ""}</span>`;
  }).join("");
  const exp = q("[data-exp]");
  exp.textContent = "";
  exp.classList.add("is-loading");
  textFor(d.date).then((t) => { if (det.i !== i) return; exp.classList.remove("is-loading"); exp.textContent = t || (d.unsorted ? "This file could not be matched to an APOD day." : "No explanation in the archive for this day."); });
  q("[data-prev]").disabled = i <= 0;
  q("[data-next]").disabled = i >= view.length - 1;
  showFile(0);
  // keep the grid under it on the same picture
  const row = Math.floor(i / cols) * rowH;
  if (row < scroller.scrollTop || row > scroller.scrollTop + scroller.clientHeight - rowH) scroller.scrollTop = row;
}

function showFile(k) {
  const d = view[det.i];
  const fl = d?.files[k];
  if (!fl) return;
  det.file = k;
  panel.querySelectorAll("[data-ver]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.ver) === k)));
  const img = panel.querySelector("[data-img]"), vid = panel.querySelector("[data-video]"), no = panel.querySelector("[data-noimg]"), spin = panel.querySelector("[data-spin]");
  const url = imageUrl(fl);
  vid.pause(); vid.removeAttribute("src"); vid.hidden = true; no.hidden = true; img.hidden = true;
  panel.querySelector("[data-meta]").textContent = `${fl.w && fl.h ? `${fl.w.toLocaleString()} × ${fl.h.toLocaleString()} px · ` : ""}${fmtMB(fl.bytes)} · ${fl.name}`;
  if (IMG_EXT.test(fl.name)) {
    spin.hidden = false;
    det.w = fl.w || 0; det.h = fl.h || 0;
    img.onload = () => {
      if (img.dataset.url !== url) return;
      spin.hidden = true; img.hidden = false;
      det.w = img.naturalWidth; det.h = img.naturalHeight;
      fitZoom();
      if (det.playing) preloadNext();
    };
    img.onerror = () => { spin.hidden = true; no.hidden = false; no.textContent = "This file could not be shown."; };
    img.dataset.url = url;
    img.src = url;
  } else if (VIDEO_EXT.test(fl.name)) {
    spin.hidden = true; vid.hidden = false; vid.src = url;
  } else {
    spin.hidden = true; no.hidden = false;
    no.innerHTML = `This archive file (${esc(fl.name.split(".").pop().toUpperCase())}) does not play in the app. It is in <code>media/apod/images/</code>.`;
  }
}

function closeDetail() {
  stopShow();
  window.speechSynthesis?.cancel?.();
  const detail = panel.querySelector("[data-detail]");
  det.open = false;
  detail.classList.remove("is-open");
  const img = panel.querySelector("[data-img]");
  setTimeout(() => { if (!det.open) { detail.hidden = true; img.removeAttribute("src"); img.dataset.url = ""; panel.querySelector("[data-video]").pause(); } }, 220);
  live.get(det.i)?.focus({ preventScroll: true });
}
function step(dir) {
  const n = det.i + dir;
  if (n < 0 || n >= view.length) { if (det.playing && dir > 0) openDetail(0); return; }
  openDetail(n);
}

// zoom & pan: transform only, the original's pixels are never resampled
function applyZoom() {
  const img = panel.querySelector("[data-img]");
  img.style.width = `${det.w}px`;
  img.style.height = `${det.h}px`;
  img.style.transform = `translate(${det.tx}px, ${det.ty}px) scale(${det.s})`;
  panel.querySelector("[data-zoomhud]").textContent = `${Math.round(det.s * 100)}%`;
}
function fitZoom() {
  const st = panel.querySelector("[data-stage]").getBoundingClientRect();
  if (!det.w || !st.width) return;
  det.fit = Math.min(1, (st.width - 24) / det.w, (st.height - 24) / det.h);
  det.s = det.fit;
  det.tx = (st.width - det.w * det.s) / 2;
  det.ty = (st.height - det.h * det.s) / 2;
  applyZoom();
}
function zoomAt(s, cx, cy) {
  const max = Math.max(4, det.fit * 8);
  s = Math.min(max, Math.max(det.fit * 0.5, s));
  det.tx = cx - ((cx - det.tx) * s) / det.s;
  det.ty = cy - ((cy - det.ty) * s) / det.s;
  det.s = s;
  applyZoom();
}
function center() { const r = panel.querySelector("[data-stage]").getBoundingClientRect(); return [r.width / 2, r.height / 2]; }
const zoomBy = (k) => zoomAt(det.s * k, ...center());
const zoomTo = (s) => zoomAt(s, ...center());

function bindStage() {
  const stage = panel.querySelector("[data-stage]");
  const pts = new Map();
  let last = null, pinch = null;
  stage.addEventListener("wheel", (e) => {
    if (panel.querySelector("[data-img]").hidden) return;
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    zoomAt(det.s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  stage.addEventListener("dblclick", (e) => {
    if (e.target.closest("button")) return;
    const r = stage.getBoundingClientRect();
    det.s > det.fit * 1.05 ? fitZoom() : zoomAt(1 > det.fit * 1.5 ? 1 : det.fit * 2.5, e.clientX - r.left, e.clientY - r.top);
  });
  stage.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button, video") || panel.querySelector("[data-img]").hidden) return;
    stage.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    last = [e.clientX, e.clientY];
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: det.s }; }
    stage.classList.add("is-grabbing");
  });
  stage.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    const r = stage.getBoundingClientRect();
    if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()];
      zoomAt(pinch.s * (Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d), (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top);
    } else if (pts.size === 1 && last) {
      det.tx += e.clientX - last[0]; det.ty += e.clientY - last[1];
      last = [e.clientX, e.clientY];
      applyZoom();
    }
  });
  const up = (e) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (pts.size === 1) last = [...pts.values()][0];
    if (!pts.size) { last = null; stage.classList.remove("is-grabbing"); }
  };
  stage.addEventListener("pointerup", up);
  stage.addEventListener("pointercancel", up);
}

// slideshow
function startShow() {
  if (!det.open) openDetail(Math.max(0, det.i));
  det.playing = true;
  const b = panel.querySelector("[data-play]");
  swap(b, "pause"); b.setAttribute("aria-label", "Pause slideshow"); b.classList.add("is-on");
  clearInterval(det.timer);
  det.timer = setInterval(() => step(1), prefs.interval * 1000);
  preloadNext();
  announce?.(`Slideshow: ${prefs.interval} seconds per picture`);
}
function stopShow() {
  if (!det.playing) return;
  det.playing = false;
  clearInterval(det.timer);
  const b = panel?.querySelector("[data-play]");
  if (b) { swap(b, "play"); b.setAttribute("aria-label", "Start slideshow"); b.classList.remove("is-on"); }
}
function preloadNext() {
  const n = view[det.i + 1];
  const fl = n?.files[0];
  if (fl && IMG_EXT.test(fl.name)) { const im = new Image(); im.decoding = "async"; im.src = imageUrl(fl); }
}

async function readAloud(btn) {
  const d = view[det.i];
  if (!d) return;
  const text = await textFor(d.date);
  const voice = window.__antarikshaVoice;
  if (voice?.speak) { voice.speak({ title: d.title, text: `${d.title}. ${text}`, category: `APOD · ${d.date}` }); pulse(btn); return; }
  const s = window.speechSynthesis;
  if (!s) return announce?.("This browser has no speech voice.");
  s.cancel();
  const u = new SpeechSynthesisUtterance(`${d.title}. ${text}`);
  u.lang = "en";
  s.speak(u);
  pulse(btn);
}
function toScreen() {
  const d = view[det.i], fl = d?.files[det.file];
  const hub = window.__antarikshaStudio?.mediahub;
  if (!fl || !hub?.play || !IMG_EXT.test(fl.name)) return announce?.("The media screen is not available.");
  hub.play({ kind: "image", name: `${d.date ? d.date + " · " : ""}${d.title}`, url: imageUrl(fl), local: true }, "screen");
  close();
}

// object chips: the same path search uses (app.js selectCardById through the bridge)
function flyTo(cid) {
  const app = window.__antariksha;
  if (!app?.selectCard) return announce?.("The atlas is still loading.");
  close();
  const solar = /^(solar|moon)\//.test(cid);
  if (solar && app.getMode?.() !== "solar") { app.setAtlasMode?.("solar"); setTimeout(() => app.selectCard(cid), 900); }
  else app.selectCard(cid);
}

function onKey(e) {
  if (!det.open || isTyping()) return;
  if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
  else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
  else if (e.key === "+" || e.key === "=") zoomBy(1.4);
  else if (e.key === "-") zoomBy(1 / 1.4);
  else if (e.key === "0") fitZoom();
  else if (e.key === " " && !e.target.closest("button, select, a")) { e.preventDefault(); det.playing ? stopShow() : startShow(); }
}

// ── open / close ───────────────────────────────────────────────────────────
const studio = () => window.__antarikshaStudio;
const isOpen = () => panel?.classList.contains("is-open");

async function open(opts = {}) {
  if (!panel) buildPanel();
  const S = studio();
  if (S?.openOverlay) S.openOverlay(panel, panel.querySelector("[data-q]"));
  else { panel.classList.add("is-open"); panel.removeAttribute("inert"); }
  pill?.setAttribute("aria-pressed", "true");
  if (!idx) {
    setStatus("Loading the APOD archive…");
    if (!(await loadIndex())) { setStatus("No APOD archive found. Run <code>tools/apod_link.py</code>, <code>apod_thumbs.py</code> and <code>apod_pack.py</code> (see docs/GALLERY.md)."); return; }
  }
  if (opts.cardId !== undefined) { f.obj = opts.cardId || null; f.md = null; f.q = ""; panel.querySelector("[data-q]").value = ""; }
  if (opts.today) { const t = new Date(); f.md = `${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; f.obj = null; }
  syncChips();
  refresh();
  if (opts.date) {
    let i = view.findIndex((d) => d.date === opts.date);
    if (i < 0) { f.obj = null; f.md = null; f.q = ""; f.linked = false; f.images = false; syncChips(); refresh(); i = view.findIndex((d) => d.date === opts.date); }
    if (i >= 0) openDetail(i);
  } else if (opts.shuffle && view.length) openDetail(Math.floor(Math.random() * view.length));
  else if (det.open) closeDetail();
}
function close() {
  if (!panel) return;
  stopShow();
  const S = studio();
  if (S?.closeOverlay) S.closeOverlay(panel);
  else { panel.classList.remove("is-open"); panel.setAttribute("inert", ""); }
  pill?.setAttribute("aria-pressed", "false");
}
const toggle = () => (isOpen() ? close() : open());

// ── links from elsewhere ───────────────────────────────────────────────────
const countFor = (cid) => (cid && idx?.byObject?.[cid]?.length) || 0;

function decorateInspector(sel) {
  const n = countFor(sel?.cardId);
  const host = document.getElementById("detailContent");
  if (!host) return;
  host.querySelector(".gal-apod-btn")?.remove();
  if (!n) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "studio-btn gal-apod-btn";
  b.innerHTML = `${GALLERY_ICON}APOD photos (${n})`;
  b.title = `NASA Astronomy Pictures of the Day of ${sel.name || "this object"}`;
  b.addEventListener("click", () => window.dispatchEvent(new CustomEvent("antariksha:gallery", { detail: { cardId: sel.cardId } })));
  host.append(b);
}

function onThisDay(n = 8, date = new Date()) {
  if (!idx) return [];
  const md = `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return idx.days.filter((d) => d.date.slice(5) === md && d._thumb).slice(0, n)
    .map((d) => ({ date: d.date, title: d.title, thumb: thumbUrl(d._thumb), image: imageUrl(d.files[0]) }));
}

// ── boot ───────────────────────────────────────────────────────────────────
export function initGallery() {
  if (window.__antarikshaGallery) return window.__antarikshaGallery;
  buildPill();
  const ready = new Promise((res) => (window.requestIdleCallback || setTimeout)(() => loadIndex().then(res), { timeout: 2500 }));
  window.addEventListener("antariksha:gallery", (e) => open(e.detail || {}));
  window.addEventListener("antariksha:select", (e) => {
    const sel = e.detail;
    if (!sel?.cardId) return;
    ready.then(() => setTimeout(() => decorateInspector(sel), 0));
  });
  window.addEventListener("keydown", (e) => {
    if (e.key.toLowerCase() !== "g" || e.ctrlKey || e.metaKey || e.altKey || e.repeat || isTyping()) return;
    if (document.body.classList.contains("studio-overlay-open") && !isOpen()) return;
    if (det.open && isOpen()) return;
    e.preventDefault();
    toggle();
  });
  (window.__antarikshaPaletteExtras ||= []).push(() => [
    { group: "Media", ic: "camera", title: "APOD gallery: 30 years of Astronomy Pictures of the Day", hint: "G", run: () => open() },
    { group: "Media", ic: "clock", title: "APOD gallery: on this day in every year", run: () => open({ today: true }) },
    { group: "Media", ic: "burst", title: "APOD gallery: shuffle", run: () => open({ shuffle: true }) },
  ]);
  const api = { open, close, toggle, ready, countFor, onThisDay, get isOpen() { return isOpen(); }, get index() { return idx; } };
  window.__antarikshaGallery = api;
  return api;
}
