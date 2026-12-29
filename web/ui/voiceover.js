// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — object voiceover (claude edition, round 2: 2026-12-20)
//
// Speaks about whatever is selected: planets, moons, the Sun, stars, deep-sky
// objects, constellations, showers, satellites and catalogue points.
//
//   Script      packs/voiceover/<lang>.json, listed in packs/voiceover/index.json.
//               Entries are keyed by v2 card id; templates cover catalogue points,
//               satellites and SPICE moons; "ui" holds this module's screen text.
//               An entry a language doesn't have yet is read from English, in an
//               English voice (never English words in a Tamil voice).
//   Audio       an entry with "audio" plays that recorded file (ElevenLabs later,
//               media/voiceover/<lang>/); otherwise the browser's speech voice
//               reads "text". tools/voiceover_pack.py exports and links.
//   Selection   app.js and explorer.js send "antariksha:select" / "antariksha:deselect".
//   UI          "Voice" top pill (key A); a plane-3 glass card that can be dragged
//               anywhere (default bottom-left, position remembered; double-click
//               the header to reset); voice, language, tone and speed live in
//               Settings → Voiceover (placeholder section in studio.js, filled here).
//               Conventions: docs/DESIGN-SYSTEM.md (Spatial Glass).
// ═══════════════════════════════════════════════════════════════════════════
import { icon, swapHtml, swap, pulse, velocityTilt } from "/ui/ux.js";
import { LANGUAGES, langInfo } from "/ui/i18n.js";

const LS_KEY = "antariksha.voiceover";
const RATES = [0.85, 1, 1.15, 1.3];
const TONES = { deep: 0.82, natural: 1, bright: 1.18 };
const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
const packs = new Map();
let index = null;     // packs/voiceover/index.json: which languages exist and how complete
let meta = null;      // the active language pack
let enPack = null;
let uiText = {};      // screen strings: active language over English
let prefs = { on: false, lang: "en", rate: 1, tone: "natural", autoplay: true, voices: {}, pos: null };
try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem(LS_KEY) || "{}") }; } catch { /* keep defaults */ }
if (prefs.voiceURI) { prefs.voices = { en: prefs.voiceURI, ...prefs.voices }; delete prefs.voiceURI; } // round-1 prefs
const savePrefs = () => { try { localStorage.setItem(LS_KEY, JSON.stringify(prefs)); } catch { /* private mode */ } };

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const announce = (msg) => window.__antariksha?.announce?.(msg);
const ui = (key) => uiText[key] || enPack?.ui?.[key] || key;

// ── Script packs ───────────────────────────────────────────────────────────
async function loadIndex() {
  if (!index) index = await fetch("/packs/voiceover/index.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return index;
}
async function loadPack(lang) {
  if (!packs.has(lang)) packs.set(lang, fetch(`/packs/voiceover/${lang}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  return packs.get(lang);
}

/** Numbers read naturally in the pack's language (Intl, Latin digits). */
function fmt(lang, v, digits = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  return (Object.is(n, -0) ? 0 : n).toLocaleString(`${lang}-u-nu-latn`, { maximumFractionDigits: n < 10 ? Math.max(digits, 1) : digits });
}

function fillTemplate(segments, fields, lang) {
  if (!Array.isArray(segments)) return "";
  const val = (k) => fields[k];
  const missing = (k) => val(k) === undefined || val(k) === null || val(k) === "" || val(k) === false || (typeof val(k) === "number" && !Number.isFinite(val(k)));
  return segments
    .filter((s) => !(s.needs || []).some(missing))
    .map((s) => s.text.replace(/\{(\w+)\}/g, (_, k) => (typeof val(k) === "number" ? fmt(lang, val(k)) : String(val(k) ?? ""))))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

/** Builds { title, category, text, lang, audio?, audioBase? } for a selection. */
async function scriptFor(sel) {
  const [pack, en] = await Promise.all([loadPack(prefs.lang), loadPack("en")]);
  const main = pack || en;
  if (!main) return null;
  const pick = (key) => {
    if (!key) return null;
    const e = pack?.entries?.[key];
    if (e?.text) return { ...e, audioBase: pack.audioBase, lang: pack.lang };
    const f = en?.entries?.[key];
    return f ? { ...f, audioBase: en.audioBase, lang: "en" } : null;
  };
  const tplOf = (name) => (pack?.templates?.[name] ? [pack.templates[name], main.lang] : [en?.templates?.[name], "en"]);
  const cat = (s, tl) => (tl === main.lang && main.categories?.[s]) || s;

  if (sel.cardId) { const e = pick(sel.cardId); if (e) return e; }
  if (sel.kind === "moon") {
    const e = pick(`moon/${String(sel.name || "").toLowerCase()}`) || (String(sel.name).toLowerCase() === "moon" ? pick("solar/moon") : null);
    if (e) return e;
    const [t, tl] = tplOf("moon");
    const planet = (tl === main.lang && main.planets?.[sel.planet]) || sel.planet;
    return { title: sel.name, category: cat("Moon", tl), text: fillTemplate(t, { ...sel, planet, diameterKm: sel.radiusKm ? Math.round(sel.radiusKm * 2) : null }, tl), lang: tl };
  }
  if (sel.kind === "body") {
    const e = pick(`solar/${sel.id}`);
    if (e) return e;
    return { title: sel.name, category: sel.category || "", text: [sel.name, sel.about].filter(Boolean).join(". "), lang: "en" };
  }
  if (sel.kind === "point" || sel.kind === "star") {
    const p = sel.point || {};
    const label = String(sel.typeLabel || "").toLowerCase();
    const r1 = (v) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v));
    const f = {
      name: sel.name, typeLabel: sel.typeLabel || "",
      distanceLy: Number.isFinite(p.distanceLy) ? r1(p.distanceLy) : null,
      distanceMly: Number.isFinite(p.distanceLy) && p.distanceLy > 1e6 ? Math.round(p.distanceLy / 1e6) : Number.isFinite(p.distanceMpc) ? Math.round(p.distanceMpc * 3.2616) : null,
      diamKly: Number.isFinite(p.diamKpc) ? Math.round(p.diamKpc * 3.2616) : null,
      luminosity: Number.isFinite(p.luminosity) && p.luminosity > 0 ? r1(p.luminosity) : null,
      apparentMagnitude: Number.isFinite(p.apparentMagnitude) ? Math.round(p.apparentMagnitude * 10) / 10 : Number.isFinite(p.mag) ? Math.round(p.mag * 10) / 10 : null,
      planetCount: p.planetCount > 0 ? p.planetCount : null,
      group: p.group || null, altitudeKm: Number.isFinite(p.altitudeKm) ? Math.round(p.altitudeKm) : null,
      speedKmS: Number.isFinite(p.speedKmS) ? Math.round(p.speedKmS * 100) / 100 : null,
      periodMinutes: Number.isFinite(p.periodMinutes) ? Math.round(p.periodMinutes) : null,
    };
    const kind = sel.satellite ? "satellite" : /galax/.test(label) || Number.isFinite(p.distanceMpc) ? "galaxy" : sel.kind === "star" || /star|exoplanet/.test(label) || f.planetCount ? "star" : "catalog";
    const [t, tl] = tplOf(kind);
    return { title: sel.name, category: sel.typeLabel ? cat(sel.typeLabel, tl) : "", text: fillTemplate(t, f, tl), lang: tl };
  }
  return null;
}

// ── Voices ─────────────────────────────────────────────────────────────────
let voices = [];
const listVoices = () => (voices = synth?.getVoices?.() || []);
const voicesFor = (lang) => {
  const base = lang.slice(0, 2).toLowerCase();
  return (voices.length ? voices : listVoices()).filter((v) => v.lang?.toLowerCase().replace("_", "-").startsWith(base));
};
async function packFor(lang) { return (await loadPack(lang)) || enPack; }
function chooseVoice(lang, pack) {
  const list = voicesFor(lang);
  const saved = list.find((v) => v.voiceURI === prefs.voices[lang.slice(0, 2)]);
  if (saved) return saved;
  for (const name of pack?.tts?.prefer || []) { const v = list.find((x) => x.name.includes(name)); if (v) return v; }
  const want = (pack?.tts?.lang || lang).toLowerCase();
  return list.find((v) => v.lang?.toLowerCase().replace("_", "-") === want) || list.find((v) => v.localService) || list[0] || null;
}

// ── Speech engine: sentence queue (pause = stop, resume at the sentence) ─────
// split after . ! ? that end a sentence (not inside 4.37 or B0.5), and after । 。 ！ ？
const splitSentences = (t) => String(t).split(/(?<=[.!?…])\s+|(?<=[।。！？])\s*/u).map((s) => s.trim()).filter(Boolean);

const player = {
  script: null, sentences: [], index: 0, playing: false, audio: null, token: 0, pack: null,
  async load(script) {
    this.stop();
    this.script = script;
    this.sentences = splitSentences(script.text);
    this.index = 0;
    this.pack = await packFor(script.lang || "en");
  },
  play() {
    if (!this.script) return;
    this.playing = true;
    document.querySelectorAll("audio").forEach((a) => a.pause());      // one sound at a time
    if (this.script.audio) return this.playAudio();
    if (!synth) { this.playing = false; return render(); }
    this.speakFrom(this.index);
    render();
  },
  speakFrom(i) {
    const token = ++this.token;
    synth.cancel();
    if (i >= this.sentences.length) { this.finish(); return; }
    this.index = i;
    const lang = this.script.lang || "en";
    const u = new SpeechSynthesisUtterance(this.sentences[i]);
    const pk = this.script.adhoc && !this.script.card ? null : this.pack;   // ad-hoc text (APOD "Read aloud") keeps its own language
    u.lang = pk?.tts?.lang || lang;
    const v = chooseVoice(lang, pk);
    if (v) { u.voice = v; u.lang = v.lang; }
    u.rate = prefs.rate * (this.pack?.tts?.rate || 1);
    u.pitch = (TONES[prefs.tone] || 1) * (this.pack?.tts?.pitch || 1);
    u.onboundary = (e) => { if (token === this.token) setProgress((i + Math.min(1, e.charIndex / this.sentences[i].length)) / this.sentences.length); };
    u.onend = () => { if (token === this.token && this.playing) this.speakFrom(i + 1); };
    u.onerror = (e) => { if (token === this.token && e.error !== "interrupted" && e.error !== "canceled") { this.playing = false; render(); } };
    highlight(i);
    setProgress(i / this.sentences.length);
    synth.speak(u);
  },
  playAudio() {
    if (!this.audio) {
      const a = new Audio(`${this.script.audioBase || ""}${this.script.audio}`);
      a.playbackRate = prefs.rate;
      a.addEventListener("timeupdate", () => { const p = a.duration ? a.currentTime / a.duration : 0; setProgress(p); highlight(sentenceAt(p)); });
      a.addEventListener("ended", () => { if (this.audio === a) this.finish(); });
      a.addEventListener("error", () => { if (this.audio !== a) return; this.audio = null; this.script = { ...this.script, audio: null }; this.play(); }, { once: true }); // missing file: browser voice
      this.audio = a;
    }
    const mine = this.audio;
    mine.play().catch(() => { if (this.audio === mine) { this.playing = false; render(); } });
    render();
  },
  pause() { this.playing = false; this.token++; if (this.audio) this.audio.pause(); else synth?.cancel(); render(); },
  toggle() { this.playing ? this.pause() : this.play(); },
  replay() { if (!this.script) return; if (this.audio) { this.audio.currentTime = 0; this.play(); return; } this.index = 0; this.play(); },
  finish() { this.playing = false; this.index = 0; setProgress(1); highlight(-1); render(); },
  stop() { this.token++; if (this.playing) synth?.cancel(); this.playing = false; if (this.audio) { this.audio.pause(); this.audio = null; } },
  restartSentence() { if (this.audio) this.audio.playbackRate = prefs.rate; else if (this.playing) this.speakFrom(this.index); },
};
function sentenceAt(p) {
  const lens = player.sentences.map((s) => s.length);
  const total = lens.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  for (let i = 0; i < lens.length; i++) { acc += lens[i]; if (p * total <= acc) return i; }
  return lens.length - 1;
}

// ── Top pill ───────────────────────────────────────────────────────────────
let card = null, pill = null, lastSel = null, selToken = 0;

function buildPill() {
  const host = document.querySelector(".hud-top .top-right");
  if (!host || document.getElementById("voiceToggle")) return;
  pill = document.createElement("button");
  pill.type = "button";
  pill.className = "top-pill vo-pill";
  pill.id = "voiceToggle";
  pill.innerHTML = `<i class="vo-pill-ic">${swapHtml(["mute", "voice"], prefs.on ? "voice" : "mute")}</i><span data-vo-label>Voice</span>`;
  pill.addEventListener("click", () => setOn(!prefs.on, true));
  host.insertBefore(pill, document.getElementById("hudCollapseAll") || host.firstChild);
  syncPill();
}
function syncPill() {
  if (!pill) return;
  pill.setAttribute("aria-pressed", String(prefs.on));
  pill.setAttribute("aria-label", prefs.on ? ui("on") : ui("off"));
  pill.title = `${ui("pillTitle")} (A)`;
  pill.querySelector("[data-vo-label]").textContent = ui("voice");
  swap(pill, prefs.on ? "voice" : "mute");
}

// ── Card: draggable, default bottom-left ─────────────────────────────────
function buildCard() {
  card = document.createElement("section");
  card.className = "vo-card";
  card.hidden = true;
  card.setAttribute("role", "region");
  card.innerHTML = `
    <header class="vo-head" data-drag>
      <span class="vo-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
      <div class="vo-titles"><small class="vo-eyebrow" data-eyebrow></small><h3 class="vo-title" data-title></h3></div>
      <span class="vo-grip" aria-hidden="true"></span>
      <button type="button" class="vo-icon-btn vo-close" data-close>${icon("close")}</button>
    </header>
    <p class="vo-text" data-text></p>
    <div class="vo-bar" aria-hidden="true"><i data-bar></i></div>
    <footer class="vo-controls">
      <button type="button" class="vo-play" data-play>${swapHtml(["play", "pause"])}</button>
      <button type="button" class="vo-icon-btn" data-replay>${icon("replay")}</button>
      <span class="vo-src" data-src></span>
      <button type="button" class="vo-chip vo-apod" data-apod hidden title="NASA Astronomy Pictures of the Day of this object"></button>
      <button type="button" class="vo-icon-btn" data-settings>${icon("gear")}</button>
    </footer>`;
  document.body.appendChild(card);
  const q = (s) => card.querySelector(s);
  q("[data-close]").addEventListener("click", () => hideCard());
  q("[data-play]").addEventListener("click", () => player.toggle());
  q("[data-replay]").addEventListener("click", (e) => { player.replay(); pulse(e.currentTarget); });
  q("[data-settings]").addEventListener("click", () => openSettings());
  q("[data-apod]").addEventListener("click", () => {        // APOD gallery (web/ui/gallery.js), filtered to this object
    if (lastSel?.cardId) window.dispatchEvent(new CustomEvent("antariksha:gallery", { detail: { cardId: lastSel.cardId } }));
  });
  q("[data-text]").addEventListener("click", (e) => {      // tap a sentence to jump there
    const s = e.target.closest("[data-i]");
    if (s && !player.audio && synth) { player.playing = true; player.speakFrom(Number(s.dataset.i)); render(); }
  });
  card.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.stopPropagation(); hideCard(); return; }
    if (e.altKey && /^Arrow/.test(e.key)) {          // keyboard move: Alt + arrows (Shift = bigger steps)
      e.preventDefault();
      const r = card.getBoundingClientRect(), d = e.shiftKey ? 48 : 16;
      placeCard(r.left + (e.key === "ArrowLeft" ? -d : e.key === "ArrowRight" ? d : 0), r.top + (e.key === "ArrowUp" ? -d : e.key === "ArrowDown" ? d : 0), true);
    }
  });
  enableDrag(q("[data-drag]"));
  window.addEventListener("resize", () => { if (!card.hidden) placeCard(...currentXY(), false); });
  localizeCard();
}

function localizeCard() {
  if (!card) return;
  const q = (s) => card.querySelector(s);
  card.setAttribute("aria-label", ui("voiceover"));
  q("[data-close]").setAttribute("aria-label", ui("close"));
  q("[data-replay]").setAttribute("aria-label", ui("replay")); q("[data-replay]").title = ui("replay");
  q("[data-settings]").setAttribute("aria-label", ui("settings")); q("[data-settings]").title = ui("settings");
  q("[data-drag]").title = ui("dragHint");
  card.dir = langInfo(prefs.lang).dir || "ltr";
}

const isPhone = () => matchMedia("(max-width: 640px)").matches;
/** Default spot: bottom-left on desktop (the selected object stays in view), under the top bar on phones. */
function defaultXY() {
  const r = card.getBoundingClientRect();
  if (isPhone()) return [8, (document.querySelector(".hud-top")?.getBoundingClientRect().bottom ?? 56) + 6];
  return [16, innerHeight - r.height - Math.min(104, innerHeight * 0.14)];
}
function currentXY() {
  const p = prefs[isPhone() ? "posPhone" : "pos"];
  return p ? [p.x * innerWidth, p.y * innerHeight] : defaultXY();
}
function placeCard(x, y, remember) {
  const r = card.getBoundingClientRect(), m = 8;
  const top = document.querySelector(".hud-top")?.getBoundingClientRect().bottom ?? 0;
  const cx = Math.min(Math.max(m, x), innerWidth - r.width - m);
  const cy = Math.min(Math.max(top + 4, y), innerHeight - r.height - m);
  card.style.left = `${Math.round(cx)}px`;
  card.style.top = `${Math.round(cy)}px`;
  if (remember) { prefs[isPhone() ? "posPhone" : "pos"] = { x: cx / innerWidth, y: cy / innerHeight }; savePrefs(); }
}
function enableDrag(handle) {
  let start = null, tiltFx = null;
  handle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest("button")) return;
    const r = card.getBoundingClientRect();
    start = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false };
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener("pointermove", (e) => {
    if (!start || e.pointerId !== start.id) return;
    if (!start.moved) {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 4) return;
      start.moved = true;
      card.classList.add("is-dragging");
      tiltFx = velocityTilt(card, { max: 6 });   // DESIGN-SYSTEM §6: velocity tilt on what is dragged
    }
    placeCard(e.clientX - start.dx, e.clientY - start.dy, false);
    tiltFx?.move(e.clientX, e.clientY);
  });
  const end = (e) => {
    if (!start || e.pointerId !== start.id) return;
    if (start.moved) { const r = card.getBoundingClientRect(); placeCard(r.left, r.top, true); }
    card.classList.remove("is-dragging");
    tiltFx?.end(); tiltFx = null;
    start = null;
  };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
  handle.addEventListener("dblclick", (e) => { if (!e.target.closest("button")) resetPosition(); });
}
function resetPosition() {
  delete prefs[isPhone() ? "posPhone" : "pos"];
  savePrefs();
  if (card && !card.hidden) placeCard(...defaultXY(), false);
}

function highlight(i) {
  card?.querySelectorAll("[data-i]").forEach((s) => s.classList.toggle("is-now", Number(s.dataset.i) === i));
  const now = card?.querySelector(".is-now");
  const box = card?.querySelector("[data-text]");
  if (now && box) {
    const top = now.offsetTop - box.offsetTop - 8;
    if (top < box.scrollTop || top + now.offsetHeight > box.scrollTop + box.clientHeight - 8) box.scrollTo({ top, behavior: "smooth" });
  }
}
function setProgress(p) { card?.querySelector("[data-bar]")?.style.setProperty("--p", String(Math.max(0, Math.min(1, p)))); }

function render() {
  if (!card) return;
  const s = player.script;
  card.classList.toggle("is-playing", player.playing);
  const play = card.querySelector("[data-play]");
  swap(play, player.playing ? "pause" : "play");
  play.setAttribute("aria-label", player.playing ? ui("pause") : ui("play"));
  const src = card.querySelector("[data-src]");
  const v = s && !s.audio && synth ? chooseVoice(s.lang || "en", player.pack) : null;
  src.textContent = !s ? "" : s.audio ? ui("recorded") : !v ? ui("noVoice") : `${(s.lang || "en").toUpperCase()} · ${v.name.replace(/^(Microsoft|Google)\s+/, "").replace(/\s+[-–(].*$/, "")}`;
  src.title = s && s.lang !== prefs.lang ? ui("fallback") : "";
}

async function showScript(script) {
  if (!card) buildCard();
  card.classList.toggle("is-reading", Boolean(script.adhoc));     // asked for in a window: stands in front of it
  card.querySelector("[data-title]").textContent = script.title || "";
  card.querySelector("[data-eyebrow]").textContent = [ui("voiceover"), script.category].filter(Boolean).join(" · ");
  const text = card.querySelector("[data-text]");
  text.lang = script.lang || "en";
  text.dir = langInfo(script.lang || "en").dir || "ltr";
  text.innerHTML = splitSentences(script.text).map((t, i) => `<span data-i="${i}">${esc(t)}</span>`).join(" ");
  text.scrollTop = 0;
  setProgress(0);
  if (card.hidden) {
    card.hidden = false;
    placeCard(...currentXY(), false);
    requestAnimationFrame(() => card.classList.add("is-open"));
  }
  syncApod(script);
  await player.load(script);
  if (prefs.autoplay || script.adhoc) player.play();
  render();
}

/** "APOD photos (n)" when the gallery has pictures of the selected object. */
function syncApod(script) {
  const b = card?.querySelector("[data-apod]");
  if (!b) return;
  const n = (!script?.adhoc && window.__antarikshaGallery?.countFor?.(lastSel?.cardId)) || 0;
  b.hidden = !n;
  if (n) b.textContent = `APOD photos (${n})`;
}

let cardWatch = 0;
function hideCard() {
  player.stop();
  if (!card || card.hidden) return;
  card.classList.remove("is-open");
  const done = () => { if (!card.classList.contains("is-open")) card.hidden = true; };
  card.addEventListener("transitionend", done, { once: true });
  setTimeout(done, 260);
}

async function speakSelection(sel) {
  const token = ++selToken;
  const script = await scriptFor(sel);
  if (token !== selToken || !prefs.on || !script?.text) return;
  showScript(script);
}

async function setOn(on, fromUser = false) {
  prefs.on = on; savePrefs(); syncPill(); syncSettings();
  if (!on) { selToken++; hideCard(); if (fromUser) announce?.(ui("off")); return; }
  await useLang(prefs.lang);
  if (lastSel) speakSelection(lastSel);
  else if (fromUser) announce?.(`${ui("on")}. ${ui("hint")}`);
}

async function useLang(lang) {
  enPack = enPack || (await loadPack("en"));
  const pack = (await loadPack(lang)) || enPack;
  if (!pack) return;
  prefs.lang = pack.lang;
  meta = pack;
  uiText = { ...(enPack?.ui || {}), ...(pack.ui || {}) };
  savePrefs();
  syncPill(); localizeCard(); buildSettings();
}

// ── Settings → Voiceover (placeholder section from studio.js) ───────────────
let settingsSec = null;
function openSettings() {
  document.getElementById("studioSettingsButton")?.click();
  setTimeout(() => document.querySelector('[data-sheet-sec="voice"]')?.scrollIntoView({ block: "start", behavior: "smooth" }), 120);
}
async function buildSettings() {
  settingsSec = document.querySelector('[data-sheet-sec="voice"]');
  if (!settingsSec) return;
  await loadIndex();
  const avail = new Map((index?.languages || [{ code: "en", entries: 1, total: 1 }]).map((l) => [l.code, l]));
  const lang = prefs.lang;
  const list = voicesFor(lang);
  const current = chooseVoice(lang, meta);
  const pct = (code) => { const l = avail.get(code); return l ? Math.round((100 * l.entries) / Math.max(1, l.total)) : 0; };
  settingsSec.innerHTML = `
    <span class="studio-kicker">${esc(ui("voiceover"))}</span>
    <div class="studio-row"><span>${esc(ui("setOn"))} <small class="studio-muted">${esc(ui("setOnHint"))}</small></span><button type="button" class="studio-switch" role="switch" data-vo-on aria-checked="${prefs.on}" aria-label="${esc(ui("setOn"))}"></button></div>
    <div class="studio-row"><span>${esc(ui("autoplay"))}</span><button type="button" class="studio-switch" role="switch" data-vo-autoplay aria-checked="${prefs.autoplay}" aria-label="${esc(ui("autoplay"))}"></button></div>
    <div class="studio-row"><label for="voLang">${esc(ui("language"))} <small class="studio-muted">${esc(ui("languageHint"))}</small></label>
      <select id="voLang" class="studio-input" data-vo-lang>${LANGUAGES.filter((l) => avail.has(l.code)).map((l) => `<option value="${l.code}" lang="${l.code}"${l.code === lang ? " selected" : ""}>${esc(l.code === "en" ? l.name : `${l.name} (${l.english})`)}${pct(l.code) < 100 ? ` · ${pct(l.code)}%` : ""}</option>`).join("")}</select></div>
    <div class="studio-row"><label for="voVoice">${esc(ui("defaultVoice"))} <small class="studio-muted">${esc(list.length ? ui("voiceHint") : ui("noVoiceLang"))}</small></label>
      <select id="voVoice" class="studio-input" data-vo-voice${list.length ? "" : " disabled"}>${list.map((v) => `<option value="${esc(v.voiceURI)}"${v === current ? " selected" : ""}>${esc(v.name.replace(/^(Microsoft|Google)\s+/, ""))} · ${esc(v.lang)}${v.localService ? "" : " (online)"}</option>`).join("")}</select></div>
    <div class="studio-row"><span>${esc(ui("tone"))}</span>
      <div class="studio-seg" role="group" aria-label="${esc(ui("tone"))}">${Object.keys(TONES).map((t) => `<button type="button" data-vo-tone="${t}" aria-pressed="${prefs.tone === t}">${esc(ui(`tone_${t}`))}</button>`).join("")}</div></div>
    <div class="studio-row"><span>${esc(ui("speed"))}</span>
      <div class="studio-seg" role="group" aria-label="${esc(ui("speed"))}">${RATES.map((r) => `<button type="button" data-vo-rate="${r}" aria-pressed="${prefs.rate === r}">${r}×</button>`).join("")}</div></div>
    <div class="studio-actions">
      <button type="button" class="studio-btn is-primary" data-vo-preview>${icon("voice")}${esc(ui("preview"))}</button>
      <button type="button" class="studio-btn" data-vo-resetpos>${icon("refresh")}${esc(ui("resetPos"))}</button>
    </div>
    <p class="studio-footnote">${esc(ui("footnote"))}</p>`;
}
function syncSettings() {
  if (!settingsSec) return;
  settingsSec.querySelector("[data-vo-on]")?.setAttribute("aria-checked", String(prefs.on));
  settingsSec.querySelector("[data-vo-autoplay]")?.setAttribute("aria-checked", String(prefs.autoplay));
  settingsSec.querySelectorAll("[data-vo-tone]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.voTone === prefs.tone)));
  settingsSec.querySelectorAll("[data-vo-rate]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.voRate) === prefs.rate)));
}
function previewVoice() {
  if (!synth) return announce?.(ui("noVoice"));
  synth.cancel();
  const u = new SpeechSynthesisUtterance(ui("sample"));
  const v = chooseVoice(prefs.lang, meta);
  u.lang = meta?.tts?.lang || prefs.lang;
  if (v) { u.voice = v; u.lang = v.lang; }
  u.rate = prefs.rate * (meta?.tts?.rate || 1);
  u.pitch = (TONES[prefs.tone] || 1) * (meta?.tts?.pitch || 1);
  synth.speak(u);
}
function wireSettings(sec) {
  if (!sec || sec.__vo) return;
  sec.__vo = true;
  sec.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.hasAttribute("data-vo-on")) return setOn(!prefs.on, true);
    if (t.hasAttribute("data-vo-autoplay")) { prefs.autoplay = !prefs.autoplay; savePrefs(); return syncSettings(); }
    if (t.dataset.voTone) { prefs.tone = t.dataset.voTone; savePrefs(); syncSettings(); player.restartSentence(); return previewVoice(); }
    if (t.dataset.voRate) { prefs.rate = Number(t.dataset.voRate); savePrefs(); syncSettings(); return player.restartSentence(); }
    if (t.hasAttribute("data-vo-preview")) { pulse(t); return previewVoice(); }
    if (t.hasAttribute("data-vo-resetpos")) { pulse(t); return resetPosition(); }
  });
  sec.addEventListener("change", async (e) => {
    if (e.target.matches("[data-vo-voice]")) {
      prefs.voices[prefs.lang.slice(0, 2)] = e.target.value; savePrefs();
      previewVoice(); player.restartSentence(); render();
    }
    if (e.target.matches("[data-vo-lang]")) {
      await useLang(e.target.value);
      if (prefs.on && lastSel) speakSelection(lastSel); else previewVoice();
    }
  });
}
function attachSettings() {
  const sec = document.querySelector('[data-sheet-sec="voice"]');
  if (!sec) return false;
  wireSettings(sec);
  buildSettings();
  return true;
}

// ── Boot ───────────────────────────────────────────────────────────────────
export function initVoiceover() {
  if (window.__antarikshaVoice) return window.__antarikshaVoice;
  buildPill();
  useLang(prefs.lang);
  listVoices();
  synth?.addEventListener?.("voiceschanged", () => { listVoices(); buildSettings(); render(); });
  if (!attachSettings()) window.addEventListener("antariksha:sheet-ready", attachSettings, { once: true });
  window.addEventListener("antariksha:select", (e) => {
    lastSel = e.detail || null;
    if (prefs.on && lastSel) speakSelection(lastSel);
  });
  window.addEventListener("antariksha:deselect", () => { lastSel = null; selToken++; hideCard(); });
  window.addEventListener("keydown", (e) => {
    if (e.key.toLowerCase() !== "a" || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || "") || document.activeElement?.isContentEditable) return;
    if (document.body.classList.contains("studio-overlay-open")) return;
    setOn(!prefs.on, true);
  });
  window.addEventListener("pagehide", () => player.stop());
  // a recording that starts in a window (sounds of space, radio of satellites) silences the voice
  document.addEventListener("play", (e) => { if (e.target.tagName === "AUDIO" && player.playing) player.pause(); }, true);
  const api = {
    get on() { return prefs.on; },
    /** Can the voice be heard now? A voice that failed to start does not count. */
    get speaking() { return player.playing && Boolean(player.audio ? !player.audio.paused : synth?.speaking || synth?.pending); },
    /** The rows of Settings. */
    options: {
      languages: () => LANGUAGES.filter((l) => !index?.languages || index.languages.some((x) => x.code === l.code)).map((l) => [l.code, l.code === "en" ? l.name : `${l.name} (${l.english})`]),
      voices: () => voicesFor(prefs.lang).map((v) => [v.voiceURI, `${v.name.replace(/^(Microsoft|Google)\s+/, "")}${v.localService ? "" : " (online)"}`]),
      get: (k) => (k === "who" ? chooseVoice(prefs.lang, meta)?.voiceURI || "" : prefs[k]),
      set: async (k, v) => {
        if (k === "on") return setOn(v, true);
        if (k === "lang") { await useLang(v); if (prefs.on && lastSel) speakSelection(lastSel); return; }
        if (k === "who") prefs.voices[prefs.lang.slice(0, 2)] = v; else prefs[k] = v;
        savePrefs(); syncSettings();
        if (k !== "autoplay") player.restartSentence();
        if (k === "who" || k === "tone") previewVoice();
      },
      preview: () => previewVoice(),
      /** All of it at once, without speaking: as it came, or as given (undo). Gives what it was. */
      async putAll(to = { on: false, lang: "en", rate: 1, tone: "natural", autoplay: true, voices: {} }) {
        const { on, lang, rate, tone, autoplay, voices } = prefs, was = { on, lang, rate, tone, autoplay, voices: { ...voices } };
        const { lang: tongue, on: loud, ...rest } = to; Object.assign(prefs, rest, { voices: { ...to.voices } });
        if (loud !== prefs.on) setOn(loud, false);
        if (tongue !== prefs.lang) await useLang(tongue);
        savePrefs(); syncSettings(); return was;
      },
    },
    setOn, speakSelection, stop: () => player.stop(), resetPosition,
    pack: (lang = "en") => loadPack(lang),
    /** For another speaker (mission-voice.js): silence this card, and a sentence in the voice, tone and speed of Settings. Null without a voice for the language. */
    hush: () => { selToken++; hideCard(); },
    get lang() { return prefs.lang; },
    get rate() { return prefs.rate; },
    utterance(text, lang, tts) {
      const v = synth && chooseVoice(lang, { tts });
      if (!v) return null;
      const u = new SpeechSynthesisUtterance(text);
      u.voice = v; u.lang = v.lang; u.rate = prefs.rate * (tts?.rate || 1); u.pitch = TONES[prefs.tone] || 1;
      return u;
    },
    /** Read the entry of a card that is no object in space: a picture, a photo album, a place on the ground. */
    speakCard: async (key) => {
      const s = await scriptFor({ cardId: key });
      if (!s?.text) return false;
      showScript({ ...s, adhoc: true, card: true });
      // the reading ends when its card leaves the screen
      clearInterval(cardWatch);
      cardWatch = setInterval(() => {
        if (!card.classList.contains("is-reading") || card.hidden) return clearInterval(cardWatch);
        if ([...document.querySelectorAll(`[data-read="${CSS.escape(key)}"]`)].some((b) => b.getClientRects().length)) return;
        clearInterval(cardWatch); hideCard();
      }, 600);
      return true;
    },
    /** Read any text in the voiceover card (APOD gallery "Read aloud"): speak({ title, text, category, lang }). */
    speak: ({ title = "", text = "", category = "", lang = "en" } = {}) => { if (text) showScript({ title, text, category, lang, adhoc: true }); },
    setLang: async (lang) => { await useLang(lang); if (prefs.on && lastSel) speakSelection(lastSel); },
  };
  window.__antarikshaVoice = api;
  return api;
}
