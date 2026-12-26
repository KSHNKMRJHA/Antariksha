// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — the voice of the mission guide
//
// Tells a mission aloud, step by step, slowly and with pauses. The words are in
// packs/missions/<lang>.json, made from tools/mission_script by tools/mission_voice.py.
// A part with "audio" plays that recording; otherwise the computer's own voice reads it,
// the one chosen in Settings. Without any voice the sentences light up one after the
// other in reading time, so that the story still runs.
//
// The voice leads and the picture follows: where() says how far the picture of the step
// should be. "{1990-02-14}" in the words ties the word after it to that day.
// ═══════════════════════════════════════════════════════════════════════════
const KEY = "antariksha.missionVoice";
const LANGS = { hi: "हिन्दी", en: "English" };
const BREATH = 380, PARAGRAPH = 950;        // pauses in milliseconds
const FIRST = 0.05, LAST = 0.95;            // how far the picture is when the words before a mission end, and when those after it begin
const synth = window.speechSynthesis || null;
const cards = () => window.__antarikshaVoice;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const packs = new Map();
const pack = (lang) => {
  if (!packs.has(lang)) packs.set(lang, fetch(`/packs/missions/${lang}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((p) => { if (!p) packs.delete(lang); return p; }));
  return packs.get(lang);
};

let kept = {};
try { kept = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* starts afresh */ }
/** The language of the story, or "off". At first it follows the voice of the cards, then the browser. */
function choice() {
  if (kept.choice) return kept.choice;
  const l = cards()?.lang;
  return l && l !== "en" && LANGS[l] ? l : navigator.language?.startsWith("hi") ? "hi" : "en";
}

/** The sentences of one part, each with its weight in time and the days that its words are tied to. */
function sentences(part, role, base) {
  const out = [];
  let from = 0;                              // characters so far: how a recording is divided
  part.text.split("\n").forEach((line, k) => {
    for (const raw of line.split(/(?<=[.!?।])\s+/u)) {
      const days = [];
      const text = raw.split(/\{([\d-]+)\}\s*/).reduce((said, bit, n) => { if (n % 2) { days.push([said.length, bit]); return said; } return said + bit; }, "").trim();
      if (!text) continue;
      out.push({ text, role, days, line: k, first: !out.length || out[out.length - 1].line !== k, audio: part.audio && base + part.audio, share: [from, from + text.length], weight: text.length + 6 });
      from += text.length + 1;
    }
  });
  const t = part.times?.length === out.length + 1 ? part.times : null, all = t ? t[out.length] : from - 1;   // measured, or guessed from the letters
  out.forEach((x, n) => { x.share = t ? [t[n] / all, t[n + 1] / all] : x.share.map((v) => v / all); });
  return out;
}

/**
 * onChange(): the sentence, or what can be heard, has changed.
 * onStop(): something else has silenced the voice; the picture should wait too.
 */
export function createTeller({ onChange, onStop }) {
  let told = null, now = null, i = 0, on = false, token = 0, timer = 0, sound = null, said = null;
  let mark = { at: 0, when: 0, limit: 0 }, speed = 14, trouble = "";   // speed: characters in a second, learned while speaking

  /** The story of one mission, matched to the steps that the guide has. */
  async function load(id, steps) {
    const want = choice(), p = want === "off" ? null : await pack(want), story = p?.missions[id];
    if (want === "off") return null;
    const lang = story ? want : "en";       // a mission without a story yet: the short English text, in an English voice
    return {
      id, lang, ui: story ? p.ui : null, tts: story ? p.tts : (await pack("en"))?.tts,
      steps: steps.map((s, n) => {
        const step = story?.steps[s.index];
        const list = step ? [...(n === 0 ? sentences(story.intro, "intro", p.audioBase) : []), ...sentences(step, "step", p.audioBase), ...(n === steps.length - 1 ? sentences(story.end, "end", p.audioBase) : [])] : sentences({ text: s.text }, "step", "");
        return { title: step?.title || s.title, list, ...plan(list, s) };
      }),
    };
  }
  /** Which moment of the step belongs to which sentence. */
  function plan(list, s) {
    let sum = 0;
    for (const x of list) { x.start = sum; sum += x.weight; }
    const pins = [[0, 0]], add = (x, y) => { const last = pins[pins.length - 1]; if (x > last[0]) pins.push([x, clamp(y, last[1], 1)]); };
    for (const [k, x] of list.entries()) {
      if (x.role === "step" && list[k - 1]?.role === "intro") add(x.start / sum, FIRST);
      if (x.role === "end" && list[k - 1]?.role === "step") add(x.start / sum, LAST);
      for (const [letter, day] of x.days) add((x.start + letter) / sum, (Date.parse(`${day}T00:00Z`) - Date.parse(s.from)) / (Date.parse(s.until) - Date.parse(s.from)));
    }
    pins.push([1, 1]);
    return { sum, pins };
  }
  const bend = (pins, v, a, b) => { let k = 1; while (k < pins.length - 1 && v > pins[k][a]) k++; const [p, q] = [pins[k - 1], pins[k]]; return q[a] === p[a] ? q[b] : p[b] + (q[b] - p[b]) * clamp((v - p[a]) / (q[a] - p[a]), 0, 1); };

  const note = (at, limit) => { mark = { at, when: performance.now(), limit }; };
  /** Characters told so far; between two signs of life from the voice it is worked out from its speed. */
  const reached = () => (on ? Math.min(mark.limit, mark.at + speed * (performance.now() - mark.when) / 1000) : mark.at);

  function speak(pause = 0) {
    const my = ++token;
    clearTimeout(timer);
    hush();
    if (!now || i >= now.list.length) { on = false; note(now?.sum || 0, now?.sum || 0); onChange(); return; }
    const x = now.list[i];
    note(x.start, x.start);                 // the picture waits while the voice takes a breath
    onChange();
    timer = setTimeout(() => { if (my === token) (x.audio ? record : say)(x, my); }, pause);
  }
  const next = (my) => { if (my !== token || !on) return; i++; const x = now.list[i]; speak(x?.first ? PARAGRAPH : BREATH); };

  function say(x, my) {
    const u = synth && cards()?.utterance(x.text, told.lang, told.tts);
    if (!u) return read(x, my, "none");
    const began = performance.now();
    trouble = "";
    u.volume = volume();
    const slowest = 9000 + 2500 * x.text.length / (u.rate * 14);
    note(x.start, x.start + x.weight);
    u.onstart = () => { if (my === token) note(x.start, x.start + x.weight); };
    u.onboundary = (e) => { if (my === token) note(x.start + Math.min(x.weight, e.charIndex), x.start + x.weight); };
    u.onend = () => { const took = (performance.now() - began) / 1000; if (my === token && took > 1.5) speed = clamp(speed * 0.7 + 0.3 * x.weight / took, 5, 30); next(my); };
    u.onerror = (e) => {
      if (my !== token) return;
      if (e.error === "interrupted" || e.error === "canceled") { pause(); onStop(); }
      else read(x, my, "failed");
    };
    said = u;                               // some browsers forget a voice that nobody holds, and it never ends
    if (synth.speaking || synth.pending) synth.cancel();
    synth.speak(u);
    timer = setTimeout(() => { if (my === token) { hush(); next(my); } }, slowest);   // a voice that hangs
  }
  /** No voice: the sentence stays lit as long as one needs to read it. */
  function read(x, my, why) {
    if (trouble !== why) { trouble = why; onChange(); }
    speed = 13;
    note(x.start, x.start + x.weight);
    clearTimeout(timer);
    timer = setTimeout(() => next(my), 1000 * x.weight / speed);
  }
  /** A recording holds all sentences of its part. */
  function record(x, my) {
    const same = now.list.filter((y) => y.role === x.role), a = new Audio(x.audio);
    trouble = "";
    sound = a;
    a.playbackRate = cards()?.rate || 1; a.volume = volume();
    a.addEventListener("loadedmetadata", () => { if (x.share[0] > 0) a.currentTime = x.share[0] * a.duration; }, { once: true });
    a.addEventListener("timeupdate", () => {
      if (my !== token || !a.duration) return;
      const p = a.currentTime / a.duration, y = same.find((v) => p < v.share[1]) || same[same.length - 1];
      speed = clamp(same.reduce((n, v) => n + v.weight, 0) / a.duration * a.playbackRate, 5, 30);
      note(y.start + y.weight * clamp((p - y.share[0]) / (y.share[1] - y.share[0] || 1), 0, 1), y.start + y.weight);
      const k = now.list.indexOf(y);
      if (k !== i) { i = k; onChange(); }
    });
    a.addEventListener("ended", () => { if (my === token) { i = now.list.indexOf(same[same.length - 1]); next(my); } });
    const missing = () => { if (my !== token) return; for (const y of same) y.audio = null; say(x, my); };
    a.addEventListener("error", missing, { once: true });
    a.play().catch((e) => { if (e.name === "NotAllowedError") missing(); });
  }
  const volume = () => { const p = window.__antarikshaStudio?.prefs || {}; return clamp((p.mediaVolume ?? 0.9) * (p.voiceVolume ?? 1), 0, 1); };
  function hush() {
    if (sound) { sound.pause(); sound = null; }
    if (said) { said = null; synth.cancel(); }
  }

  window.addEventListener("pagehide", hush);
  function pause() { const at = now?.list[i]?.start; on = false; token++; clearTimeout(timer); hush(); if (at !== undefined) note(at, at); }
  return {
    choices: [...Object.entries(LANGS), ["off", "No voice"]],
    get choice() { return choice(); },
    choose(v) { kept = { choice: v, last: v === "off" ? choice() : v }; try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* private window */ } },
    /** Off, or on again in the language it had. */
    get other() { return choice() === "off" ? (kept.last === "off" ? "en" : kept.last) : "off"; },
    /** What the guide shows on its button. */
    get label() { return LANGS[choice()] || "Off"; },
    load,
    use(story) { pause(); told = story; now = null; i = 0; trouble = ""; },
    get story() { return told; },
    get sentence() { return i; },
    get on() { return on; },
    /** "none": no voice for this language, "failed": the voice did not start. The words light up instead. */
    get trouble() { return trouble; },
    /** To the sentence that belongs to this place of the step. */
    seek(step, part = 0) {
      pause();
      now = told?.steps[step] || null;
      if (!now) return;
      const at = part > 0 ? bend(now.pins, part, 1, 0) * now.sum : 0;
      i = part >= 1 ? now.list.length : Math.max(0, now.list.findLastIndex((x) => x.start <= at + 0.5));
      note(now.list[i]?.start ?? now.sum, now.list[i]?.start ?? now.sum);
    },
    jump(k) { pause(); i = k; note(now.list[k].start, now.list[k].start); },
    play(wait = 0) { if (!now || on) return; on = true; speak(wait); },
    pause,
    get done() { return !now || i >= now.list.length; },
    /** How far the picture of this step should be, from 0 to 1. */
    where: () => (now ? bend(now.pins, reached() / now.sum, 0, 1) : 0),
  };
}
