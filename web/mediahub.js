// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — Media panel (claude edition)
//
// Real video and audio inside the app: files in the media folder
// (media/library/…), files picked on this computer, direct links, YouTube and
// Vimeo. Where they play:
//   Screen   floating, draggable, resizable player. The only place for YouTube and
//            Vimeo: their players must stay visible and unobscured, so they are
//            never blended under the scene.
//   Sky      a video blended over the 3D atlas (screen blend, adjustable opacity)
//   History  the background video under Cosmic History's star animation
//   Music    a looping music bed under everything; it pauses while the Cosmic
//            History documentary plays its own music.
// ═══════════════════════════════════════════════════════════════════════════
import { parseSource, fileSource, embedUrl, embedCommand, listMedia, mediaUrl, kindOfPath } from "./media.js";
import { icon, swapHtml, swap, skeleton, handoff, velocityTilt, rubberBand, createTabbar } from "./ui/ux.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmtBytes = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} kB`);
const YT_ORIGIN = "https://www.youtube-nocookie.com", VIMEO_ORIGIN = "https://player.vimeo.com";
const POS_KEY = "antariksha.studio.screen";
const TARGETS = [["screen", "Screen"], ["sky", "Sky"], ["history", "History"], ["bed", "Music bed"]];
const HELP = "Screen: floating player. Sky: video blended over the 3D view. History: background under Cosmic History. Music bed: loops under everything.";

/**
 * @param {{ openOverlay, closeOverlay, announce, getPrefs: () => object, setPref: (k, v) => void,
 *           cosmos: { setBackgroundOverride, mediaStatusAsync, rescanMedia, open } }} opts
 */
export function createMediaHub({ openOverlay, closeOverlay, announce, getPrefs, setPref, cosmos }) {
  const P = () => getPrefs() || {};
  const vol = (bus) => Math.max(0, Math.min(1, (P().mediaVolume ?? 0.9) * (bus ? P()[`${bus}Volume`] ?? 1 : 1)));

  // ── panel ──
  const panel = document.createElement("section");
  panel.className = "studio-media studio-surface";
  Object.entries({ role: "dialog", "aria-modal": "true", "aria-labelledby": "studioMediaTitle", tabindex: "-1", inert: "" }).forEach(([k, v]) => panel.setAttribute(k, v));
  const range = (key, label, id) => `<div class="studio-row studio-row-stack"><div class="studio-row-line"><label for="${id}">${label}</label><output data-out="${key}"></output></div><input id="${id}" class="studio-range" type="range" min="0" max="1" step="0.05" data-level="${key}"></div>`;
  panel.innerHTML = `
    <header class="studio-media-head">
      <div><span class="studio-kicker">Studio · media</span><h2 id="studioMediaTitle">Video &amp; audio</h2></div>
      <button type="button" class="studio-close" data-close aria-label="Close media panel">${icon("close")}</button>
    </header>
    <div class="studio-media-body">
      <section class="studio-section" data-hub-sec="play">
        <span class="studio-kicker">Play</span>
        <form class="studio-media-open" data-form>
          <input type="text" class="studio-input" data-src placeholder="YouTube, Vimeo, .mp4 or .mp3 link, or library/clip.mp4" aria-label="Link or media path" spellcheck="false" autocomplete="off">
          <button type="submit" class="studio-btn is-primary" data-ux="magnetic">${icon("play")}Play</button>
        </form>
        <div class="studio-row"><span>Play on</span>
          <div class="studio-seg" role="group" aria-label="Where to play">${TARGETS.map(([v, n]) => `<button type="button" data-target="${v}" aria-pressed="${v === "screen"}">${n}</button>`).join("")}</div>
        </div>
        <div class="studio-actions"><button type="button" class="studio-btn" data-pick>${icon("folder")}Choose a file on this computer…</button></div>
        <input type="file" accept="video/*,audio/*,.mkv,.mov,.m4v,.m4a,.flac,.opus" data-file hidden>
        <p class="studio-footnote" data-msg role="status">${HELP}</p>
      </section>
      <section class="studio-section" data-hub-sec="now"><span class="studio-kicker">Now playing</span><div data-now></div></section>
      <section class="studio-section" data-hub-sec="library">
        <div class="studio-row-line studio-media-libhead"><span class="studio-kicker">Library</span>
          <label class="ux-search" data-lib-search style="--ux-search-w: 220px" hidden>${icon("search")}<input type="search" data-lib-q placeholder="Filter the library…" aria-label="Filter the library" autocomplete="off" spellcheck="false"></label>
          <button type="button" class="studio-btn is-mini" data-lib-refresh aria-label="Look for new files" title="Look for new files">${icon("refresh")}</button></div>
        <div class="studio-media-lib" data-lib></div>
        <p class="studio-footnote" data-lib-note></p>
      </section>
      <section class="studio-section" data-hub-sec="recent"><div class="studio-row-line"><span class="studio-kicker">Recent links</span><button type="button" class="studio-btn is-mini" data-recent-clear data-ux-hold="800" data-ux-hold-hint="Hold to clear" title="Press and hold to clear the list" hidden>${icon("trash")}Clear</button></div><div data-recent></div></section>
      <section class="studio-section" data-hub-sec="gallery">
        <div class="studio-row-line"><span class="studio-kicker">APOD · on this day</span><button type="button" class="studio-btn is-mini" data-open-gallery>${icon("grid")}Open gallery</button></div>
        <div class="studio-media-apod" data-apod></div>
        <p class="studio-footnote" data-apod-note>NASA Astronomy Picture of the Day, from this date in earlier years. The gallery (G) has the whole archive.</p>
      </section>
      <section class="studio-section" data-hub-sec="levels">
        <span class="studio-kicker">Levels</span>
        ${range("mediaVolume", "Master volume", "studioMVol")}${range("voiceVolume", "Narration", "studioVVol")}${range("musicVolume", "Music", "studioMuVol")}${range("sfxVolume", "Sound effects", "studioSVol")}${range("skyOpacity", "Sky video opacity", "studioSkyOp")}
        <div class="studio-row"><span>Lower music under narration</span><button type="button" class="studio-switch" role="switch" data-switch="duckMusic" aria-label="Lower music under narration"></button></div>
      </section>
      <section class="studio-section" data-hub-sec="history">
        <span class="studio-kicker">Cosmic History documentary</span>
        <p class="studio-footnote" data-doc>…</p>
        <div class="studio-actions"><button type="button" class="studio-btn" data-open-cosmos>${icon("burst")}Open Cosmic History</button><button type="button" class="studio-btn" data-doc-rescan>${icon("refresh")}Rescan</button></div>
      </section>
    </div>`;
  document.body.append(panel);
  const $ = (s) => panel.querySelector(s);
  createTabbar({
    scroller: $(".studio-media-body"),
    items: [["play", "Play", "play", "Links, files, where to play"], ["now", "Now", "media", "What is playing"], ["library", "Library", "folder", "Files in the media folder"],
      ["recent", "Recent", "link", "Links played before"], ["gallery", "Gallery", "camera", "APOD pictures from this date"], ["levels", "Levels", "sliders", "Volumes and sky opacity"], ["history", "History", "burst", "Documentary media"]]
      .map(([id, label, ic, desc]) => ({ id, label, icon: ic, desc, el: panel.querySelector(`[data-hub-sec="${id}"]`) })),
    moreLabel: "All sections",
  });
  let target = "screen";
  const msg = (text) => { $("[data-msg]").textContent = text; };

  // ── floating screen ──
  const box = document.createElement("div");
  box.className = "studio-screen studio-surface";
  box.setAttribute("role", "region");
  box.setAttribute("aria-label", "Media screen");
  box.hidden = true;
  box.innerHTML = `<header class="studio-screen-head" data-drag><span data-title></span>
      <span class="studio-screen-btns"><button type="button" data-s-play aria-label="Play or pause" title="Play / pause (Space)">${swapHtml(["pause", "play"], "pause")}</button><button type="button" data-s-full aria-label="Full screen" title="Full screen">${icon("expand")}</button><button type="button" data-s-close aria-label="Close screen" title="Close">${icon("close")}</button></span></header>
    <div class="studio-screen-body" data-body></div>`;
  document.body.append(box);
  const scr = { src: null, media: null, iframe: null, embedPlaying: false };
  try { const s = JSON.parse(localStorage.getItem(POS_KEY) || "null"); if (s) Object.assign(box.style, { left: `${s.x}px`, top: `${s.y}px`, width: `${s.w}px`, height: `${s.h}px`, right: "auto", bottom: "auto" }); } catch { /* default place */ }

  function screenShow(src) {
    screenStop(true);
    scr.src = src;
    const body = box.querySelector("[data-body]");
    box.querySelector("[data-title]").textContent = src.name;
    if (src.kind === "image") {               // a still (APOD gallery): shown whole, original pixels
      const im = document.createElement("img");
      im.className = "studio-screen-img";
      im.alt = src.name;
      im.src = src.url;
      body.append(im);
    } else if (src.kind === "youtube" || src.kind === "vimeo") {
      const f = document.createElement("iframe");
      f.src = embedUrl(src);
      f.title = src.name;
      f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      f.allowFullscreen = true;
      f.referrerPolicy = "strict-origin-when-cross-origin";
      f.addEventListener("load", () => {
        // ask the player for state events (YouTube: "listening"; Vimeo: addEventListener)
        if (src.kind === "youtube") f.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), YT_ORIGIN);
        else for (const ev of ["play", "pause", "ended"]) f.contentWindow?.postMessage(JSON.stringify({ method: "addEventListener", value: ev }), VIMEO_ORIGIN);
      });
      scr.iframe = f;
      scr.embedPlaying = true;
      body.append(f);
    } else {
      const m = document.createElement(src.kind === "audio" ? "audio" : "video");
      m.controls = true; m.autoplay = true; m.playsInline = true; m.preload = "auto";
      m.volume = vol();
      m.src = src.url;
      m.addEventListener("error", () => msg(`Could not play “${src.name}”: the link is unavailable or the format is not supported. This app plays MP4 (H.264/AAC), WebM (VP9/AV1), MP3, M4A, OGG, OPUS, WAV and FLAC.`));
      ["play", "pause", "ended"].forEach((ev) => m.addEventListener(ev, renderNow));
      scr.media = m;
      if (src.kind === "audio") body.insertAdjacentHTML("beforeend", `<div class="studio-screen-audio" aria-hidden="true">${icon("music")}</div>`);
      body.append(m);
    }
    box.classList.toggle("is-audio", src.kind === "audio");
    box.hidden = false;
    clampBox();
    renderNow();
  }
  function screenStop(keepOpen = false) {
    if (scr.media) { scr.media.pause(); scr.media.removeAttribute("src"); scr.media.load(); }
    box.querySelector("[data-body]").innerHTML = "";
    scr.media = scr.iframe = null;
    if (!keepOpen) { scr.src = null; box.hidden = true; if (document.fullscreenElement && box.contains(document.fullscreenElement)) document.exitFullscreen().catch(() => {}); }
    renderNow();
  }
  const screenPlaying = () => (scr.iframe ? scr.embedPlaying : !!scr.media && !scr.media.paused && !scr.media.ended);
  function screenToggle() {
    if (scr.iframe) { const play = !scr.embedPlaying; embedCommand(scr.iframe, scr.src, play ? "play" : "pause"); scr.embedPlaying = play; }
    else if (scr.media) scr.media.paused || scr.media.ended ? scr.media.play().catch(() => {}) : scr.media.pause();
    renderNow();
  }
  window.addEventListener("message", (e) => {
    if (!scr.iframe || e.source !== scr.iframe.contentWindow) return;
    let d;
    try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch { return; }
    if (e.origin === YT_ORIGIN) {
      const st = d?.event === "onStateChange" ? d.info : d?.event === "infoDelivery" ? d.info?.playerState : undefined;
      if (typeof st === "number" && st !== -1) { scr.embedPlaying = st === 1 || st === 3; renderNow(); }
    } else if (e.origin === VIMEO_ORIGIN && d?.event) {
      if (d.event === "play") scr.embedPlaying = true;
      if (d.event === "pause" || d.event === "ended") scr.embedPlaying = false;
      renderNow();
    }
  });
  function clampBox() {
    const r = box.getBoundingClientRect();
    if (!box.style.left) return;
    box.style.left = `${Math.min(Math.max(4, r.left), Math.max(4, innerWidth - r.width - 4))}px`;
    box.style.top = `${Math.min(Math.max(4, r.top), Math.max(4, innerHeight - 44))}px`;
  }
  let saveTimer = 0;
  const savePos = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { const r = box.getBoundingClientRect(); if (r.width) localStorage.setItem(POS_KEY, JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) })); }, 300); };
  const head = box.querySelector("[data-drag]");
  // Dragging: the screen leans into the motion (velocity tilt), resists past the window edges
  // (rubber band) and springs back inside when let go.
  const lean = velocityTilt(box, { max: 7 });
  const band = (v, lo, hi, dim) => (v < lo ? lo - rubberBand(lo - v, dim) : v > hi ? hi + rubberBand(v - hi, dim) : v);
  head.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest("button")) return;
    const r = box.getBoundingClientRect();
    const ox = e.clientX - r.left, oy = e.clientY - r.top;
    head.setPointerCapture(e.pointerId);
    box.classList.remove("is-settling");
    box.classList.add("is-dragging");
    const move = (ev) => {
      const x = band(ev.clientX - ox, 4, Math.max(4, innerWidth - r.width - 4), r.width * 0.6);
      const y = band(ev.clientY - oy, 4, Math.max(4, innerHeight - 44), r.height * 0.6);
      Object.assign(box.style, { left: `${x}px`, top: `${y}px`, right: "auto", bottom: "auto" });
      lean.move(ev.clientX, ev.clientY);
    };
    const up = () => {
      head.removeEventListener("pointermove", move); head.removeEventListener("pointerup", up); head.removeEventListener("pointercancel", up);
      box.classList.remove("is-dragging");
      box.classList.add("is-settling");
      lean.end();
      clampBox();
      savePos();
      setTimeout(() => box.classList.remove("is-settling"), 560);
    };
    head.addEventListener("pointermove", move);
    head.addEventListener("pointerup", up);
    head.addEventListener("pointercancel", up);
  });
  new ResizeObserver(() => { if (!box.hidden) savePos(); }).observe(box);
  window.addEventListener("resize", () => { if (!box.hidden) clampBox(); });
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-s-close")) return screenStop();
    if (b.hasAttribute("data-s-play")) return screenToggle();
    if (b.hasAttribute("data-s-full")) {
      const t = scr.iframe || scr.media || box;
      if (document.fullscreenElement === t) document.exitFullscreen().catch(() => {});
      else t.requestFullscreen?.().catch(() => box.requestFullscreen?.().catch(() => {}));
    }
  });

  // ── sky overlay (inside the 3D view, under labels and vignette) ──
  const sky = { video: null, src: null, sound: false };
  function skyShow(src) {
    const wrap = document.getElementById("sceneWrap");
    if (!wrap) { msg("The 3D view is not ready yet."); return false; }
    if (!sky.video) {
      const v = document.createElement("video");
      v.className = "studio-sky-video";
      v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = true;
      v.setAttribute("aria-hidden", "true");
      v.addEventListener("error", () => { if (sky.src) msg(`Could not play “${sky.src.name}” on the sky.`); });
      ["play", "pause"].forEach((ev) => v.addEventListener(ev, renderNow));
      wrap.insertBefore(v, wrap.querySelector(".scene-vignette"));
      sky.video = v;
    }
    sky.src = src;
    sky.video.src = src.url;
    sky.video.muted = !sky.sound;
    sky.video.volume = vol();
    sky.video.hidden = false;
    sky.video.play().catch(() => {});
    applySky();
    return true;
  }
  function skyStop() {
    if (!sky.video) return;
    sky.video.pause(); sky.video.removeAttribute("src"); sky.video.load(); sky.video.hidden = true;
    sky.src = null;
    renderNow();
  }
  const applySky = () => { if (sky.video) { sky.video.style.opacity = String(P().skyOpacity ?? 0.65); sky.video.volume = vol(); } };

  // ── music bed ──
  const bed = { audio: new Audio(), src: null, wanted: false, suspended: false };
  bed.audio.loop = true;
  ["play", "pause"].forEach((ev) => bed.audio.addEventListener(ev, renderNow));
  bed.audio.addEventListener("error", () => { if (bed.src) msg(`Could not play “${bed.src.name}” as music.`); });
  function bedApply() {
    bed.audio.volume = vol("music");
    if (bed.src && bed.wanted && !bed.suspended) bed.audio.play().catch(() => {});
    else if (!bed.audio.paused) bed.audio.pause();
  }
  function bedPlay(src) { bed.src = src; bed.audio.src = src.url; bed.wanted = true; bedApply(); }
  function bedStop() { bed.wanted = false; bed.audio.pause(); bed.audio.removeAttribute("src"); bed.audio.load(); bed.src = null; renderNow(); }
  window.addEventListener("antariksha:documentary", (e) => {
    const s = !!(e.detail?.playing && e.detail?.music);
    if (s !== bed.suspended) { bed.suspended = s; bedApply(); renderNow(); }
  });

  // ── history background ──
  let historySrc = null;

  // ── play anything ──
  async function play(src, where = target) {
    if (!src) return msg("Paste a link or choose a file first.");
    if (src.kind === "page") return msg(`“${src.name}” is a web page, not a video or audio file. YouTube and Vimeo links work, and so do links that end in .mp4, .webm, .mp3, .m4a, .ogg…`);
    let note = "";
    if ((src.kind === "youtube" || src.kind === "vimeo") && where !== "screen") {
      note = "YouTube and Vimeo play in the floating screen only: their players must stay visible and unobscured. ";
      where = "screen";
    }
    if (src.kind === "audio" && (where === "sky" || where === "history")) { where = "bed"; note = "Audio plays as the music bed. "; }
    if (src.kind === "image" && where !== "screen") { where = "screen"; note = "Pictures show in the floating screen. "; }
    if (where === "screen") screenShow(src);
    else if (where === "sky") { if (!skyShow(src)) return; }
    else if (where === "history") {
      const ok = await cosmos?.setBackgroundOverride?.(src);
      if (!ok) return;
      historySrc = src;
    } else bedPlay(src);
    remember(src);
    msg(`${note}Playing “${src.name}” on ${TARGETS.find(([v]) => v === where)[1].toLowerCase()}.${where === "history" ? " Open Cosmic History (B) to see it." : ""}`);
    renderNow();
  }
  function remember(src) {
    if (src.local) return;   // picked files are only valid in this session
    const list = (P().mediaRecent || []).filter((r) => r.url !== src.url);
    list.unshift({ url: src.url, name: src.name, kind: src.kind });
    setPref("mediaRecent", list.slice(0, 8));
  }

  // ── rendering ──
  function nowRow(label, name, extra) {
    return `<div class="studio-media-now"><span><small>${label}</small><b>${esc(name)}</b></span><span class="studio-media-btns">${extra}</span></div>`;
  }
  function renderNow() {
    const sp = box.querySelector("[data-s-play]"), on = screenPlaying();
    swap(sp, on ? "pause" : "play");
    sp.setAttribute("aria-label", on ? "Pause" : "Play");
    if (!panel.classList.contains("is-open")) return;
    const rows = [];
    const pp = (on) => icon(on ? "pause" : "play");
    if (scr.src) rows.push(nowRow("Screen", scr.src.name, `<button type="button" class="studio-btn is-mini" data-now="screen-toggle" aria-label="Play or pause the screen">${pp(screenPlaying())}</button><button type="button" class="studio-btn is-mini" data-now="screen-stop" aria-label="Close the screen">${icon("stop")}</button>`));
    if (sky.src) rows.push(nowRow("Sky", sky.src.name, `<button type="button" class="studio-btn is-mini" data-now="sky-toggle" aria-label="Play or pause the sky video">${pp(sky.video && !sky.video.paused)}</button><button type="button" class="studio-btn is-mini" data-now="sky-sound" aria-pressed="${sky.sound}" aria-label="Sky video sound">${icon(sky.sound ? "voice" : "mute")}</button><button type="button" class="studio-btn is-mini" data-now="sky-stop" aria-label="Remove the sky video">${icon("stop")}</button>`));
    if (historySrc) rows.push(nowRow("History background", historySrc.name, `<button type="button" class="studio-btn is-mini" data-now="history-stop" aria-label="Use chapter videos again">${icon("stop")}</button>`));
    if (bed.src) rows.push(nowRow(`Music bed${bed.suspended ? ", paused for the documentary's music" : ""}`, bed.src.name, `<button type="button" class="studio-btn is-mini" data-now="bed-toggle" aria-label="Play or pause the music bed">${pp(bed.wanted)}</button><button type="button" class="studio-btn is-mini" data-now="bed-stop" aria-label="Stop the music bed">${icon("stop")}</button>`));
    $("[data-now]").innerHTML = rows.join("") || `<p class="studio-footnote">Nothing is playing.</p>`;
  }
  const targetsFor = (kind) => (kind === "youtube" || kind === "vimeo" ? [["screen", "Screen"]] : kind === "audio" ? [["screen", "Screen"], ["bed", "Music"]] : TARGETS);
  const playButtons = (url, kind) => targetsFor(kind)
    .map(([v, n]) => `<button type="button" class="studio-btn is-mini" data-play-url="${esc(url)}" data-play-on="${v}">${n}</button>`).join("");
  let lib = [], libFresh = false;
  async function loadLibrary() {
    $("[data-lib-note]").textContent = "Looking for files…";
    if (!lib.length) $("[data-lib]").innerHTML = skeleton(3);    // placeholder rows while the folder is read
    const res = await listMedia("library");
    libFresh = true;
    lib = res.files.filter((f) => ["video", "audio"].includes(kindOfPath(f.path)));
    const sep = res.root?.includes("\\") ? "\\" : "/";
    $("[data-lib-note]").textContent = res.root == null
      ? "The media folder needs the desktop server."
      : `${lib.length ? `${lib.length} file${lib.length === 1 ? "" : "s"} in` : "Put videos and music in"} ${res.root}${sep}library`;
    $("[data-lib-search]").hidden = !lib.length;
    renderLibrary();
  }
  function renderLibrary() {
    const q = $("[data-lib-q]").value.trim().toLowerCase();
    $("[data-lib-search]").classList.toggle("is-filled", !!q);
    const shown = lib.filter((f) => !q || f.path.toLowerCase().includes(q)).slice(0, 200);
    const html = shown.map((f) => {
      const kind = kindOfPath(f.path);
      return `<div class="studio-media-item"><span><b>${icon(kind === "audio" ? "music" : "media")} ${esc(f.path.split("/").pop())}</b><small>${esc(f.path)}, ${fmtBytes(f.bytes)}</small></span><span class="studio-media-btns">${playButtons(mediaUrl(`library/${f.path}`), kind)}</span></div>`;
    }).join("") || (q ? `<p class="studio-footnote">No file matches “${esc(q)}”.</p>` : "");
    // right after a scan the rows hand off from the skeleton with a short stagger; filtering just swaps them
    if (libFresh) { libFresh = false; handoff($("[data-lib]"), html); } else $("[data-lib]").innerHTML = html;
  }
  function renderRecent() {
    const list = P().mediaRecent || [];
    $("[data-recent-clear]").hidden = !list.length;
    $("[data-recent]").innerHTML = list.length
      ? list.map((r) => `<div class="studio-media-item"><span><b>${icon(r.kind === "audio" ? "music" : "media")} ${esc(r.name)}</b><small>${esc(r.url)}</small></span><span class="studio-media-btns">${playButtons(r.url, r.kind)}</span></div>`).join("")
      : `<p class="studio-footnote">Links you play appear here.</p>`;
  }
  async function renderDoc() {
    const s = await cosmos?.mediaStatusAsync?.();
    const n = s?.chapters || 24;
    $("[data-doc]").textContent = !s
      ? "The documentary pack could not be loaded."
      : s.root == null ? "Narration text and captions only (no media folder on this server)."
        : `Chapter videos ${s.video}/${n}; narration ${Object.entries(s.voice || {}).map(([l, c]) => `${l.toUpperCase()} ${c}/${n}`).join(", ") || "none"}; music ${s.music}/${s.acts}; effects ${s.sfx}/${s.sfxTotal}. Files go in media/cosmos/, and SCRIPT.md there lists the names, prompts and the bilingual script.`;
  }
  function syncLevels() {
    const p = P();
    panel.querySelectorAll("[data-level]").forEach((r) => { const v = String(p[r.dataset.level] ?? 1); if (r.value !== v) r.value = v; });
    panel.querySelectorAll("[data-out]").forEach((o) => { o.textContent = `${Math.round((p[o.dataset.out] ?? 1) * 100)}%`; });
    panel.querySelectorAll("[data-switch]").forEach((b) => b.setAttribute("aria-checked", String(p[b.dataset.switch] !== false)));
    panel.querySelectorAll("[data-target]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.target === target)));
  }

  // ── events ──
  $("[data-form]").addEventListener("submit", (e) => {
    e.preventDefault();
    const v = $("[data-src]").value.trim();
    if (!v) return msg("Paste a link or a path inside the media folder first.");
    play(parseSource(v));
  });
  $("[data-file]").addEventListener("change", (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const src = fileSource(f);
    if (!src) return msg(`“${f.name}” is not a video or audio file this app can play.`);
    play(src);
  });
  $("[data-lib-q]").addEventListener("input", renderLibrary);
  panel.addEventListener("input", (e) => {
    const key = e.target.dataset?.level;
    if (key) setPref(key, Number(e.target.value));
  });
  panel.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-close")) return closeOverlay(panel);
    if (b.dataset.target) { target = b.dataset.target; syncLevels(); return msg(HELP); }
    if (b.hasAttribute("data-pick")) return $("[data-file]").click();
    if (b.dataset.playUrl) return play(parseSource(b.dataset.playUrl), b.dataset.playOn);
    if (b.hasAttribute("data-lib-refresh")) return loadLibrary();
    if (b.hasAttribute("data-recent-clear")) { setPref("mediaRecent", []); renderRecent(); return msg("Recent links cleared."); }   // after the hold completes
    if (b.dataset.switch) return setPref(b.dataset.switch, P()[b.dataset.switch] === false);
    if (b.hasAttribute("data-open-cosmos")) { closeOverlay(panel); return cosmos?.open?.(); }
    if (b.hasAttribute("data-open-gallery") || b.dataset.apodDate) { closeOverlay(panel); return window.dispatchEvent(new CustomEvent("antariksha:gallery", { detail: b.dataset.apodDate ? { date: b.dataset.apodDate } : {} })); }
    if (b.hasAttribute("data-doc-rescan")) { $("[data-doc]").textContent = "Scanning…"; return cosmos?.rescanMedia?.().then(renderDoc); }
    const a = b.dataset.now;
    if (a === "screen-toggle") return screenToggle();
    if (a === "screen-stop") return screenStop();
    if (a === "sky-toggle" && sky.video) { sky.video.paused ? sky.video.play().catch(() => {}) : sky.video.pause(); return; }
    if (a === "sky-sound" && sky.video) { sky.sound = !sky.sound; sky.video.muted = !sky.sound; return renderNow(); }
    if (a === "sky-stop") return skyStop();
    if (a === "history-stop") { historySrc = null; cosmos?.setBackgroundOverride?.(null); return renderNow(); }
    if (a === "bed-toggle") { bed.wanted = !bed.wanted; bedApply(); return renderNow(); }
    if (a === "bed-stop") return bedStop();
  });
  // keep the "now playing" buttons honest while the panel is open
  setInterval(() => { if (panel.classList.contains("is-open") && (scr.src || sky.src || bed.src)) renderNow(); }, 1500);

  // APOD gallery (web/ui/gallery.js): this date in earlier years
  function renderApod() {
    const g = window.__antarikshaGallery;
    const sec = $('[data-hub-sec="gallery"]');
    if (!g) { sec.hidden = true; return; }
    g.ready.then(() => {
      const list = g.onThisDay(8);
      $("[data-apod]").innerHTML = list.map((d) => `<button type="button" data-apod-date="${esc(d.date)}" title="${esc(d.title)}"><img src="${esc(d.thumb)}" alt="" loading="lazy" decoding="async"><small>${esc(d.date.slice(0, 4))}</small></button>`).join("");
      if (!g.index) $("[data-apod-note]").textContent = "No APOD archive found: see docs/GALLERY.md.";
    });
  }

  const anyPlaying = () => screenPlaying() || (!!sky.src && !!sky.video && !sky.video.paused) || (!!bed.src && bed.wanted && !bed.suspended);
  return {
    element: panel,
    open() {
      openOverlay(panel, $("[data-src]"));
      syncLevels(); renderNow(); renderRecent(); loadLibrary(); renderDoc(); renderApod();
    },
    /** Studio preferences changed (volumes, sky opacity, recent list). */
    refreshPrefs() { applySky(); bedApply(); if (panel.classList.contains("is-open")) { syncLevels(); renderRecent(); } },
    play: (input, where) => play(typeof input === "string" ? parseSource(input) : input, where),
    // transports (Space): the screen when it is open; inside the panel, whatever plays
    get screenOpen() { return !!scr.src; },
    get screenPlaying() { return screenPlaying(); },
    screenToggle,
    get playing() { return anyPlaying(); },
    togglePlay() {
      if (scr.src) return screenToggle();
      if (bed.src) { bed.wanted = !bed.wanted; bedApply(); return renderNow(); }
      if (sky.src && sky.video) { sky.video.paused ? sky.video.play().catch(() => {}) : sky.video.pause(); }
    },
    stopAll() { screenStop(); skyStop(); bedStop(); if (historySrc) { historySrc = null; cosmos?.setBackgroundOverride?.(null); } renderNow(); },
  };
}
