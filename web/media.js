// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — Media engine (claude edition)
//
// * Sources: files under /media (served with HTTP Range), local files picked in
//   the browser (object URLs), direct links to video/audio, YouTube and Vimeo
//   embeds (floating screen only, per their embedding rules).
// * Director: plays a content pack (packs/<id>.json) against a timeline clock:
//   per-chapter video underlay with crossfades, narration per language (recorded
//   file, or an optional synthetic preview voice), captions, music by act with
//   ducking, and one-shot sound effects. Narration is the master: if it lags
//   (buffering), the director asks the timeline to hold instead of skipping words.
// Media files are optional: anything missing is skipped and reported by status().
// ═══════════════════════════════════════════════════════════════════════════

export const VIDEO_EXT = ["webm", "mp4", "m4v", "mov", "mkv", "ogv"];
export const AUDIO_EXT = ["m4a", "mp3", "ogg", "opus", "oga", "wav", "flac", "aac", "weba"];

export function kindOfPath(path) {
  const ext = String(path).split(/[?#]/)[0].split(".").pop().toLowerCase();
  if (VIDEO_EXT.includes(ext)) return "video";
  if (AUDIO_EXT.includes(ext)) return "audio";
  if (["jpg", "jpeg", "png", "webp"].includes(ext)) return "image";
  if (["vtt", "srt"].includes(ext)) return "caption";
  return null;
}

/** URL of a file under the server's media folder (path relative to it). */
export const mediaUrl = (rel) => "/media/" + String(rel).split("/").map(encodeURIComponent).join("/");

/** Files under media/<dir> ({ root, dir, exists, files: [{ path, bytes }] }); empty when offline. */
export async function listMedia(dir = "") {
  try {
    const r = await fetch(`/api/studio/media?dir=${encodeURIComponent(dir)}`);
    if (!r.ok) throw new Error(String(r.status));
    const d = await r.json();
    return { root: d.root || null, dir: d.dir || dir, exists: !!d.exists, files: Array.isArray(d.files) ? d.files : [] };
  } catch {
    return { root: null, dir, exists: false, files: [] };
  }
}

/** Load a content pack: media/<id>/pack.json (user override, if the folder has one) or the built-in packs/<id>.json. */
export async function loadPack(id) {
  const local = await listMedia(id);
  const override = local.files.some((f) => f.path.toLowerCase() === "pack.json");
  for (const url of override ? [`/media/${id}/pack.json`, `/packs/${id}.json`] : [`/packs/${id}.json`]) {
    try {
      const r = await fetch(url, { cache: "no-cache" });
      if (r.ok) return await r.json();
    } catch { /* try the next */ }
  }
  return null;
}

// ── Sources: file, link, YouTube, Vimeo ────────────────────────────────────
function parseStart(v) {
  if (!v) return 0;
  if (/^\d+$/.test(v)) return Number(v);
  const m = String(v).match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/);
  return m ? (Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)) : 0;
}

/**
 * What a pasted link or path is: { kind: video|audio|youtube|vimeo|page, url, id?, start?, name }.
 * Paths without a scheme are treated as files under the media folder.
 */
export function parseSource(input) {
  const raw = String(input || "").trim();
  if (!raw) return null;
  let url;
  try { url = new URL(raw, location.origin); } catch { return null; }
  const host = url.hostname.replace(/^www\.|^m\./, "");
  const name = decodeURIComponent(url.pathname.split("/").pop() || host || raw);
  if (/(^|\.)youtube(-nocookie)?\.com$|^youtu\.be$/.test(host)) {
    const id = host === "youtu.be" ? url.pathname.slice(1, 12)
      : url.searchParams.get("v") || (url.pathname.match(/\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})/) || [])[1];
    if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) return { kind: "youtube", id, url: raw, start: parseStart(url.searchParams.get("t") || url.searchParams.get("start")), name: `YouTube · ${id}` };
  }
  if (/(^|\.)vimeo\.com$/.test(host)) {
    const id = (url.pathname.match(/\/(?:video\/)?(\d{5,})/) || [])[1];
    if (id) return { kind: "vimeo", id, url: raw, name: `Vimeo · ${id}` };
  }
  const kind = kindOfPath(url.pathname);
  if (kind === "video" || kind === "audio") {
    const local = url.origin === location.origin && !/^\/media\//.test(url.pathname) && !/^[a-z]+:/i.test(raw);
    return { kind, url: local ? mediaUrl(raw.replace(/^\/+/, "")) : url.href, name };
  }
  return { kind: "page", url: url.href, name };
}

/** Source for a file chosen in the browser (kept for this session only). */
export function fileSource(file) {
  const kind = file.type.startsWith("audio") ? "audio" : file.type.startsWith("video") ? "video" : kindOfPath(file.name);
  return kind === "video" || kind === "audio" ? { kind, url: URL.createObjectURL(file), name: file.name, local: true } : null;
}

export function embedUrl(src) {
  if (src.kind === "youtube") {
    const q = new URLSearchParams({ enablejsapi: "1", autoplay: "1", rel: "0", playsinline: "1", origin: location.origin });
    if (src.start) q.set("start", String(src.start));
    return `https://www.youtube-nocookie.com/embed/${src.id}?${q}`;
  }
  if (src.kind === "vimeo") return `https://player.vimeo.com/video/${src.id}?autoplay=1&title=0&byline=0&portrait=0`;
  return null;
}

/** Play/pause an embedded player through its postMessage API. */
export function embedCommand(iframe, src, action) {
  const w = iframe?.contentWindow;
  if (!w) return;
  if (src.kind === "youtube") w.postMessage(JSON.stringify({ event: "command", func: action === "play" ? "playVideo" : "pauseVideo", args: [] }), "https://www.youtube-nocookie.com");
  if (src.kind === "vimeo") w.postMessage(JSON.stringify({ method: action === "play" ? "play" : "pause" }), "https://player.vimeo.com");
}

// ── Voices and text ────────────────────────────────────────────────────────
const synth = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
if (synth) synth.getVoices();  // voices load asynchronously; this starts it

// Regional voice preferred for each narration language (the audience is India-first).
const VOICE_REGION = { en: ["en-IN", "en-GB"], hi: ["hi-IN"], bn: ["bn-IN"], ta: ["ta-IN"], te: ["te-IN"], mr: ["mr-IN"], ur: ["ur-IN", "ur-PK"], pt: ["pt-BR"], es: ["es-419", "es-MX", "es-ES"], zh: ["zh-CN"] };

/**
 * Best installed or online voice for a language code ("en", "hi", "ja", …): Edge's "Natural"
 * voices first, then online ones, then the regional variant. Any BCP-47 tag with the same
 * primary subtag counts ("en" matches en-IN, en-GB, en-US).
 */
export function pickVoice(lang) {
  const list = synth?.getVoices?.() || [];
  const code = String(lang || "en").toLowerCase().split("-")[0];
  const regions = (VOICE_REGION[code] || []).map((r) => r.toLowerCase());
  const score = (v) => (/natural|neural/i.test(v.name) ? 4 : 0) + (/online/i.test(v.name) ? 1 : 0)
    + (regions.includes(String(v.lang).toLowerCase()) ? 1 : 0) + (v.default ? 0.5 : 0);
  return list.filter((v) => String(v.lang).toLowerCase().split(/[-_]/)[0] === code).sort((a, b) => score(b) - score(a))[0] || null;
}

export const speechAvailable = () => !!synth;

/** Caption-sized sentences (Devanagari danda, Arabic and Urdu stops, CJK full stops too); long ones split at a comma or dash. */
export function sentences(text) {
  const out = [];
  const split = (s) => {
    if (s.length <= 120) return out.push(s);
    const cut = Math.max(s.lastIndexOf(", ", 110), s.lastIndexOf("; ", 110), s.lastIndexOf(" — ", 110), s.lastIndexOf("，", 110), s.lastIndexOf("、", 110));
    if (cut < 30) return out.push(s);
    split(s.slice(0, cut + 1).trim());
    split(s.slice(cut + 1).replace(/^—\s*/, "").trim());
  };
  String(text || "").split(/(?<=[.!?।؟۔])\s+|(?<=[。！？])/).map((s) => s.trim()).filter(Boolean).forEach(split);
  return out;
}

/** Rough narration length in seconds (calm documentary pace); scripts without spaces count characters. */
export function estimateSpeech(text, lang) {
  const s = String(text || "").trim();
  const code = String(lang || "en").split("-")[0];
  if (code === "zh" || code === "ja") return s.replace(/\s/g, "").length / 6.5 + sentences(s).length * 0.25;
  const words = s.split(/\s+/).filter(Boolean).length;
  return words / (code === "hi" ? 2.5 : code === "en" ? 2.35 : 2.4) + sentences(s).length * 0.2;
}

// ── Director ───────────────────────────────────────────────────────────────
// ── caption files (WebVTT or SubRip) ─────────────────────────────────────────
const CAPTION_EXT = ["vtt", "srt"];
const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&nbsp;": " ", "&quot;": '"', "&#39;": "'" };
const cueTime = (s) => {
  const m = String(s).trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/);
  return m ? Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, "0")) / 1000 : NaN;
};
/** WebVTT or SubRip text → cues [{ a, b, text }] in seconds, sorted; tags and styling are dropped. */
export function parseCaptions(text) {
  const cues = [];
  for (const block of String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split(/\n{2,}/)) {
    const lines = block.split("\n");
    const k = lines.findIndex((l) => l.includes("-->"));
    if (k < 0) continue;
    const [from, to] = lines[k].split("-->");
    const a = cueTime(from), b = cueTime(to);
    const body = lines.slice(k + 1).join("\n").replace(/<[^>]*>/g, "").replace(/&(amp|lt|gt|nbsp|quot|#39);/g, (e) => ENTITIES[e]).trim();
    if (body && Number.isFinite(a) && Number.isFinite(b) && b > a) cues.push({ a, b, text: body });
  }
  return cues.sort((x, y) => x.a - y.a);
}
const cueAt = (cues, t) => {
  let lo = 0, hi = cues.length - 1, hit = "";
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].a <= t) { if (t < cues[mid].b) hit = cues[mid].text; lo = mid + 1; } else hi = mid - 1;
  }
  return hit;
};

/**
 * @param {{ host: Element, captionsEl: Element, pack: object, getPrefs: () => object }} opts
 *   host        element that receives the video layer (as its first child, i.e. at the bottom)
 *   captionsEl  element that shows the current caption line
 *   getPrefs    returns { docLang, docVoice, docTts, docCaptions, docMusic, docVideoOpacity,
 *               docStarOpacity, mediaVolume, voiceVolume, musicVolume, sfxVolume, duckMusic }
 */
export function createDirector({ host, captionsEl, pack, getPrefs }) {
  const M = pack.media || {};
  const root = M.root || pack.id;
  const chapters = pack.chapters || [];
  const acts = pack.acts || [];
  const LEAD = M.voice?.lead ?? 0.6;
  const TAIL = M.voice?.tail ?? 1.4;
  const CROSS = M.video?.crossfade ?? 0.8;
  const chapterIndex = (id) => chapters.findIndex((c) => c.id === id);
  const vol = (p, bus) => Math.max(0, Math.min(1, (p.mediaVolume ?? 0.9) * (p[`${bus}Volume`] ?? 1)));
  // Narration languages: every language a chapter has narration text for, English first. The screen
  // language is a separate choice (docUiLang); narration follows docLang, captions follow docCapLang
  // ("audio" = the narration language, or one of these codes).
  const narrationLangs = [...new Set(chapters.flatMap((c) => Object.keys(c.narration || {})))].sort((a, b) => (a === "en" ? -1 : b === "en" ? 1 : 0));
  const narLang = (p) => (narrationLangs.includes(p.docLang) ? p.docLang : narrationLangs[0] || "en");
  // Caption files: captions/<lang>/<NN-id>.vtt (or .srt), one per chapter, times counted from the start
  // of that chapter's narration (the voice file's own clock). Any language works, narrated or not.
  const capDir = M.captions?.dir || "captions";
  let fileCapLangs = [];
  const captionLangs = () => [...narrationLangs, ...fileCapLangs.filter((l) => !narrationLangs.includes(l))];
  const capLang = (p, lang) => (p.docCapLang && p.docCapLang !== "audio" && captionLangs().includes(p.docCapLang) ? p.docCapLang : lang);

  // ── file index ──
  let index = new Map();
  let scanned = false, mediaRoot = null;
  const voiceMeta = new Map();
  const stems = (i) => { const nn = String(i).padStart(2, "0"); return [`${nn}-${chapters[i].id}`, nn, chapters[i].id]; };
  function find(folder, names, formats) {
    for (const s of names) for (const f of formats) {
      const hit = index.get(`${folder}/${s}.${f}`.toLowerCase());
      if (hit) return `${root}/${hit}`;
    }
    return null;
  }
  // Chapter clips: the playback copies in video/ (1440p, light to decode); the 4K masters in video/4k/
  // only on a screen that can show them (4K decoding on an integrated GPU stutters).
  const bigScreen = () => Math.max(screen.width, screen.height) * (window.devicePixelRatio || 1) >= 3000;
  const videoOf = (i) => {
    if (!chapters[i]) return null;
    const dir = M.video?.dir || "video", ext = M.video?.formats || VIDEO_EXT;
    return (bigScreen() && find(`${dir}/4k`, stems(i), ext)) || find(dir, stems(i), ext);
  };
  const voiceOf = (lang, i) => (chapters[i] ? find(`${M.voice?.dir || "voice"}/${lang}`, stems(i), M.voice?.formats || AUDIO_EXT) : null);
  const musicOf = (act) => (act?.music ? find(M.music?.dir || "music", [act.music, act.id], M.music?.formats || AUDIO_EXT) : null);
  const sfxOf = (cue) => find(M.sfx?.dir || "sfx", [cue.file || cue.id], M.sfx?.formats || AUDIO_EXT);
  const captionOf = (lang, i) => (chapters[i] ? find(`${capDir}/${lang}`, stems(i), M.captions?.formats || CAPTION_EXT) : null);
  const capFiles = new Map();                     // url → cues, or null while loading
  function cuesFor(lang, i) {
    const url = captionOf(lang, i);
    if (!url) return null;
    if (!capFiles.has(url)) {
      capFiles.set(url, null);
      fetch(mediaUrl(url)).then((r) => (r.ok ? r.text() : "")).then((t) => capFiles.set(url, parseCaptions(t)), () => capFiles.set(url, []));
    }
    return capFiles.get(url);
  }

  async function scan() {
    const res = await listMedia(root);
    index = new Map(res.files.map((f) => [f.path.toLowerCase(), f.path]));
    mediaRoot = res.root;
    scanned = true;
    voiceMeta.clear();
    capFiles.clear();
    const pre = `${capDir}/`.toLowerCase(), langs = new Set();
    for (const key of index.keys()) {
      const m = key.startsWith(pre) && key.slice(pre.length).match(/^([a-z]{2,3}(?:-[a-z0-9]{2,8})?)\/[^/]+\.(?:vtt|srt)$/);
      if (m) langs.add(m[1]);
    }
    fileCapLangs = [...langs].sort();
    return status();
  }

  function probeDuration(url) {
    return new Promise((resolve) => {
      const a = new Audio();
      a.preload = "metadata";
      const done = (v) => { clearTimeout(timer); a.removeAttribute("src"); a.load(); resolve(v); };
      const timer = setTimeout(() => done(null), 6000);
      a.onloadedmetadata = () => done(Number.isFinite(a.duration) ? a.duration : null);
      a.onerror = () => done(null);
      a.src = mediaUrl(url);
    });
  }

  /** Planned chapter lengths: the pack's, stretched to fit recorded (or estimated synthetic) narration. */
  async function plannedDurations(lang, p) {
    return Promise.all(chapters.map(async (c, i) => {
      const base = Number(c.duration) || 20;
      if (!p.docVoice) return base;
      const url = voiceOf(lang, i);
      if (url) {
        const key = `${lang}:${i}`;
        if (!voiceMeta.has(key)) voiceMeta.set(key, await probeDuration(url));
        const d = voiceMeta.get(key);
        return d ? Math.max(base, LEAD + d + TAIL) : base;
      }
      return p.docTts && synth ? Math.max(base, LEAD + estimateSpeech(c.narration?.[lang], lang) + TAIL) : base;
    }));
  }

  // ── look ──
  function lookOf(i) {
    const d = pack.defaults || {}, l = chapters[i]?.look || {};
    return { videoOpacity: l.videoOpacity ?? d.videoOpacity ?? 0.8, starOpacity: l.starOpacity ?? d.starOpacity ?? 1, plasma: l.plasma ?? d.plasma ?? 1 };
  }

  // ── video layer (two elements, crossfaded) ──
  const layer = document.createElement("div");
  layer.className = "studio-media-layer";
  layer.setAttribute("aria-hidden", "true");
  const vids = [0, 1].map(() => {
    const v = document.createElement("video");
    v.muted = true; v.playsInline = true; v.preload = "auto"; v.disablePictureInPicture = true;
    layer.append(v);
    return v;
  });
  host.prepend(layer);
  let front = 0, shown = null, vgen = 0, override = null, lastSeek = 0;

  function showClip(clip, playing) {
    const g = ++vgen;
    const next = vids[1 - front];
    shown = clip;
    next.loop = clip.loop;
    next.dataset.key = clip.key;
    let revealed = false;
    const reveal = () => {
      if (g !== vgen || revealed) return;
      revealed = true;
      next.classList.add("is-on");
      const old = vids[front];
      old.classList.remove("is-on");
      front = 1 - front;
      setTimeout(() => { if (g === vgen) { old.pause(); old.removeAttribute("src"); old.load(); } }, CROSS * 1000 + 120);
    };
    next.onloadeddata = () => {
      next.onloadeddata = null;
      if (g !== vgen) return;
      const d = next.duration, t = clip.t0 ?? 0;
      if (playing) next.play().catch(() => {});
      if (Number.isFinite(d) && d > 0 && t > 0.05) {
        next.currentTime = clip.loop ? t % d : Math.min(t * clipRate(d, clip.dur), d - 0.05);
        next.addEventListener("seeked", reveal, { once: true });
        setTimeout(reveal, 700);   // never leave the previous chapter's clip up for long
      } else reveal();
    };
    next.onerror = () => { if (g === vgen) shown = { ...clip, broken: true }; };
    next.src = clip.src;
  }

  // A clip rendered to the pack's length is slowed (never below half speed) to span a chapter that the
  // narration has stretched, so its picture ends with the chapter instead of looping back to its start.
  function clipRate(d, dur) { return Number.isFinite(dur) && dur > d ? Math.max(0.5, d / dur) : 1; }

  function hideVideo() {
    vgen++;
    shown = null;
    vids.forEach((v) => v.classList.remove("is-on"));
    const g = vgen;
    setTimeout(() => { if (g === vgen) vids.forEach((v) => { v.pause(); v.removeAttribute("src"); v.load(); }); }, CROSS * 1000 + 120);
  }

  function syncVideo(f, p) {
    const chapterStart = f.tau - f.local;
    let want = null;
    if ((p.docVideoOpacity ?? 1) > 0.001) {
      if (override) want = { key: `override:${override.url}`, src: override.url, loop: true, base: 0 };
      else {
        const u = videoOf(f.i);
        if (u) want = { key: u, src: mediaUrl(u), loop: M.video?.loop !== false, base: chapterStart };
      }
    }
    if ((want?.key || null) !== (shown?.key || null)) {
      if (!want) hideVideo();
      // In Quick pace some chapters last a fraction of a second: keep the current clip rather than flicker.
      else if (f.dur >= 1.5 || !shown || f.seek) showClip({ ...want, dur: f.dur, t0: f.tau - want.base }, f.playing);
    }
    if (shown && !shown.loop) shown.dur = f.dur;
    const v = vids[front];
    // Only steer the element that holds the wanted clip: while the next chapter's clip loads, the previous
    // one keeps its own time (seeking it to the new chapter's time showed the wrong picture).
    if (shown && !shown.broken && v.readyState >= 1 && v.src && v.dataset.key === shown.key) {
      const d = v.duration, t = f.tau - shown.base;
      if (Number.isFinite(d) && d > 0 && !v.seeking) {
        const r = shown.loop ? 1 : clipRate(d, shown.dur);
        const exp = shown.loop ? ((t % d) + d) % d : Math.min(Math.max(0, t * r), d - 0.05);
        let ahead = v.currentTime - exp;
        if (shown.loop && Math.abs(ahead) > d / 2) ahead -= Math.sign(ahead) * d;
        const diff = Math.abs(ahead), now = performance.now();
        // While playing, small drift is absorbed by speeding up or slowing down a little: every seek
        // makes the decoder start again from a keyframe, and on a busy GPU those seeks were the freezes.
        // Seek only on a jump, when paused, or when far off (and not again within 2 s).
        let rate = r;
        if (f.seek || (!f.playing && diff > 0.08)) { v.currentTime = exp; lastSeek = now; }
        else if (f.playing && diff > 2 && v.readyState >= 3 && now - lastSeek > 2000) { v.currentTime = exp; lastSeek = now; }
        else if (f.playing && diff > 0.12) rate = r * Math.min(1.1, Math.max(0.9, 1 - ahead * 0.25));
        if (Math.abs(v.playbackRate - rate) > 0.005) v.playbackRate = rate;
        const ended = !shown.loop && t * r >= d - 0.06;
        if (f.playing && v.paused && !ended) v.play().catch(() => {});
      }
      if (!f.playing && !v.paused) v.pause();
    }
    const on = !!shown && !shown.broken;
    layer.style.opacity = on ? String(Math.min(1, lookOf(f.i).videoOpacity * (p.docVideoOpacity ?? 1))) : "0";
    return on;
  }

  // ── narration (recorded) ──
  const voice = new Audio();
  voice.preload = "auto";
  let voiceKey = null;
  // Narration is the master clock. It is seeked only when the timeline jumps, never pulled back to
  // match slow frames: while it plays, the timeline follows it (masterTau); if it lags (buffering),
  // the timeline holds. A finished narration is not restarted (play() on an ended element would).
  function syncVoice(f, p, lang) {
    const url = p.docVoice ? voiceOf(lang, f.i) : null;
    if (!url) { if (!voice.paused) voice.pause(); return { has: false, narrating: false, lag: false, master: null }; }
    if (voiceKey !== url) { voiceKey = url; voice.src = mediaUrl(url); }
    voice.volume = vol(p, "voice");
    const want = f.local - LEAD, d = voice.duration;
    const finished = voice.ended && !f.seek;
    const inside = want >= 0 && (!Number.isFinite(d) || want < d - 0.02) && !finished;
    let lag = false, master = null;
    if (f.playing && inside) {
      const cur = voice.currentTime;
      if (f.seek || Math.abs(cur - want) > 1.5 || (voice.paused && Math.abs(cur - want) > 0.3)) { try { voice.currentTime = Math.max(0, want); } catch { /* not ready */ } }
      else if (cur < want - 0.35) lag = true;                                      // buffering: hold, don't skip words
      else if (!voice.paused && !voice.seeking) master = f.tau - f.local + LEAD + cur;  // the timeline follows the voice
      if (voice.paused) voice.play().catch(() => {});
    } else {
      if (!voice.paused) voice.pause();
      if (!f.playing && inside && Math.abs(voice.currentTime - want) > 0.1) { try { voice.currentTime = want; } catch { /* not ready */ } }
    }
    return { has: true, narrating: f.playing && inside, lag, master, dur: Number.isFinite(d) ? d : null };
  }

  // ── narration (synthetic preview voice) ──
  const tts = { chapter: -1, lang: null, gen: 0, speaking: false, text: "", timer: 0 };
  function stopTts() {
    clearTimeout(tts.timer);
    tts.timer = 0;
    tts.gen++;
    if (tts.speaking || synth?.speaking || synth?.pending) synth?.cancel();
    tts.speaking = false; tts.chapter = -1; tts.text = "";
  }
  function speak(list, k, g, lang, p) {
    if (g !== tts.gen) return;
    if (k >= list.length) { tts.speaking = false; tts.text = ""; return; }
    const u = new SpeechSynthesisUtterance(list[k]);
    const v = pickVoice(lang);
    if (v) u.voice = v;
    u.lang = v?.lang || VOICE_REGION[lang]?.[0] || lang;
    u.rate = 0.96;
    u.volume = vol(p, "voice");
    u.onstart = () => { if (g === tts.gen) tts.text = list[k]; };
    u.onend = u.onerror = () => { if (g === tts.gen) speak(list, k + 1, g, lang, p); };
    tts.speaking = true;
    synth.speak(u);
  }
  function syncTts(f, p, lang) {
    if (!synth || !p.docVoice || !p.docTts) { if (tts.chapter !== -1 || tts.speaking) stopTts(); return false; }
    if (!f.playing) { if (tts.chapter !== -1 || tts.speaking) stopTts(); return true; }
    if (tts.chapter !== f.i || tts.lang !== lang || f.seek) {
      stopTts();
      const text = chapters[f.i]?.narration?.[lang] || "";
      const list = sentences(text);
      tts.chapter = f.i; tts.lang = lang;
      const t = f.local - LEAD, est = estimateSpeech(text, lang);
      if (!list.length || t > est) return true;  // already past the narration of this chapter
      const g = tts.gen;
      const k = Math.max(0, sentenceAt(list, t, est));
      tts.timer = setTimeout(() => speak(list, k, g, lang, p), Math.max(0, -t) * 1000);
    }
    return true;
  }

  // ── captions ──
  const sentCache = new Map();
  const sentencesOf = (i, lang) => {
    const key = `${lang}:${i}`;
    if (!sentCache.has(key)) sentCache.set(key, sentences(chapters[i]?.narration?.[lang]));
    return sentCache.get(key);
  };
  function sentenceAt(list, t, span) {
    const total = list.reduce((a, s) => a + s.length + 12, 0);
    let acc = 0;
    for (let k = 0; k < list.length; k++) { acc += ((list[k].length + 12) / total) * span; if (t <= acc) return k; }
    return list.length - 1;
  }
  let lastCaption = null;
  function showCaption(text, lang) {
    const key = `${lang}|${text}`;
    if (key === lastCaption) return;
    lastCaption = key;
    captionsEl.textContent = text;
    captionsEl.lang = lang;
    captionsEl.dir = "auto";                       // right-to-left caption files read correctly
    captionsEl.classList.toggle("is-on", !!text);
  }

  // ── music by act (two elements, crossfaded, ducked under narration) ──
  const music = [new Audio(), new Audio()];
  music.forEach((a) => { a.loop = true; a.preload = "auto"; a.volume = 0; });
  const mLevel = [0, 0];
  let mFront = 0, mKey = null;
  const actOf = (i) => acts.find((a) => chapterIndex(a.from) <= i && i <= chapterIndex(a.to)) || null;
  function syncMusic(f, p, narrating, starts) {
    const act = actOf(f.i);
    const url = p.docMusic ? musicOf(act) : null;
    const actStart = act ? starts[chapterIndex(act.from)] ?? 0 : 0;
    const placeAt = (a) => { const d = a.duration; if (Number.isFinite(d) && d > 0) a.currentTime = Math.max(0, f.tau - actStart) % d; };
    if (url !== mKey) {
      mKey = url;
      mFront = 1 - mFront;
      const a = music[mFront];
      if (url) { a.src = mediaUrl(url); a.addEventListener("loadedmetadata", () => placeAt(a), { once: true }); }
    } else if (f.seek && url) placeAt(music[mFront]);
    const duck = narrating && p.duckMusic !== false ? (M.music?.duck ?? 0.35) : 1;
    music.forEach((a, k) => {
      const target = k === mFront && mKey && f.playing ? vol(p, "music") * duck : 0;
      mLevel[k] += (target - mLevel[k]) * (1 - Math.exp(-f.dt / (k === mFront ? 0.45 : (M.music?.crossfade ?? 3) / 3)));
      a.volume = Math.max(0, Math.min(1, mLevel[k]));
      if (target > 0 && a.paused && a.src) a.play().catch(() => {});
      if (target === 0 && mLevel[k] < 0.01 && !a.paused) a.pause();
    });
    return !!url;
  }

  // ── sound effects ──
  let lastTau = null;
  function syncSfx(f, p, starts) {
    if (f.playing && !f.seek && lastTau != null && f.tau > lastTau && f.tau - lastTau < 1) {
      for (const cue of pack.sfx || []) {
        const ci = chapterIndex(cue.chapter);
        if (ci < 0 || starts[ci] == null) continue;
        // a negative time counts back from the chapter's end (starts has one entry per chapter plus the total)
        const at = (cue.at || 0) < 0 ? Math.max(starts[ci], (starts[ci + 1] ?? starts[ci]) + cue.at) : starts[ci] + (cue.at || 0);
        if (lastTau < at && at <= f.tau) {
          const url = sfxOf(cue);
          if (url) { const a = new Audio(mediaUrl(url)); a.volume = Math.min(1, vol(p, "sfx") * (cue.gain ?? 1)); a.play().catch(() => {}); }
        }
      }
    }
    lastTau = f.tau;
  }

  // ── status ──
  function status() {
    const count = (fn) => chapters.reduce((a, _, i) => a + (fn(i) ? 1 : 0), 0);
    return {
      scanned, root: mediaRoot, folder: root, chapters: chapters.length,
      video: count(videoOf), voice: Object.fromEntries(narrationLangs.map((l) => [l, count((i) => voiceOf(l, i))])),
      music: acts.filter((a) => musicOf(a)).length, acts: acts.length,
      sfx: (pack.sfx || []).filter((c) => sfxOf(c)).length, sfxTotal: (pack.sfx || []).length,
      captions: Object.fromEntries(fileCapLangs.map((l) => [l, count((i) => captionOf(l, i))])),
      override: override?.name || null,
    };
  }

  let hold = false, videoOn = false, master = null;
  return {
    scan, status, plannedDurations, lookOf,
    /** Languages with narration text in this pack (English first). */
    narrationLangs,
    /** The narration language these prefs resolve to (docLang if the pack has it). */
    narrationLanguage: (p) => narLang(p || getPrefs()),
    /** Caption languages: the narrated ones, then any with caption files (known after scan()). */
    get captionLangs() { return captionLangs(); },
    title: (i, lang) => chapters[i]?.title?.[lang] || null,
    summary: (i, lang) => chapters[i]?.summary?.[lang] || null,
    /** Per frame. f = { i, local, dur, tau, dt, playing, seek, starts } — starts: chapter start times plus the total (length n + 1). */
    sync(f) {
      const p = getPrefs();
      const lang = narLang(p);
      const cap = capLang(p, lang);
      videoOn = syncVideo(f, p);
      const rec = syncVoice(f, p, lang);
      const synthetic = !rec.has && syncTts(f, p, lang);
      if (rec.has && tts.speaking) stopTts();
      const narrating = rec.narrating || (synthetic && tts.speaking);
      syncMusic(f, p, narrating, f.starts);
      syncSfx(f, p, f.starts);
      // captions: the synthetic voice reports its sentence; a caption file gives exact times; otherwise
      // the pack's text is spread across the narration (another language over the same span, in step)
      let line = "";
      const file = p.docCaptions ? cuesFor(cap, f.i) : null;
      if (p.docCaptions) {
        if (synthetic && f.playing && cap === lang) line = tts.text;
        else if (file?.length) line = cueAt(file, f.local - LEAD);
        else {
          const list = sentencesOf(f.i, cap);
          const spoken = chapters[f.i]?.narration?.[lang] || chapters[f.i]?.narration?.[cap];
          const span = rec.dur || Math.min(estimateSpeech(spoken, lang), Math.max(1, f.dur - LEAD - 0.5));
          const t = f.local - LEAD;
          if (list.length && t >= 0 && t <= span + 0.6) line = list[sentenceAt(list, t, span)];
        }
      }
      showCaption(line, cap);
      const atEnd = f.local >= f.dur - 0.05;
      hold = rec.lag || (atEnd && (rec.narrating || (synthetic && tts.speaking && tts.chapter === f.i)));
      master = f.playing ? rec.master : null;
    },
    /** True while the timeline should not advance (narration lagging or still speaking). */
    get wantsHold() { return hold; },
    /** Timeline position implied by the playing narration (null when none plays). */
    get masterTau() { return master; },
    /** Opacity of the star field / plasma for chapter i, given whether a video shows. */
    sceneLook(i) {
      const p = getPrefs(), l = lookOf(i);
      return { stars: Math.min(1, (videoOn ? l.starOpacity : 1) * (p.docStarOpacity ?? 1)), plasma: videoOn ? l.plasma : 1, videoOn };
    },
    setOverride(src) { override = src && (src.kind === "video") ? { url: src.url, name: src.name } : null; },
    get override() { return override; },
    pause() {
      vids.forEach((v) => v.pause());
      voice.pause();
      stopTts();
      music.forEach((a, k) => { a.pause(); mLevel[k] = 0; a.volume = 0; });
    },
    stop() {
      this.pause();
      showCaption("", "en");
      lastTau = null;
      hold = false;
      master = null;
    },
  };
}
