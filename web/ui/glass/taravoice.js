// Tara's ears and mouth: the microphone, the spectrum, and the spoken answer. The speech goes as plain sound to
// engine/tara_voice.py on this PC and is kept nowhere. Answers are read with the voice chosen in Settings, Voice.

const RATE = 16000, LONGEST = 30, SILENCE = 1300, CHUNK = `registerProcessor("tara-ear", class extends AudioWorkletProcessor { process(i) { if (i[0][0]) this.port.postMessage(i[0][0].slice()); return true; } });`;
const synth = window.speechSynthesis, calm = () => document.documentElement.dataset.reduceMotion === "on" || matchMedia("(prefers-reduced-motion: reduce)").matches;

// ── the spectrum ──────────────────────────────────────────
/** Bars around the middle. While she listens they show the real sound of the microphone. The browser does not hand out
    the sound of its own voices, so while she speaks they follow the words that are being said. */
export function spectrum(canvas) {
  const N = 48, bars = new Float32Array(N), c = canvas.getContext("2d"); let mode = "idle", ear = null, bins = null, push = 0, seed = 1, t0 = performance.now(), raf = 0;
  const aim = (i, t) => {
    const x = i / (N - 1);
    if (mode === "listen" && ear) return Math.max(0.03, bins[Math.floor(2 + (x ** 1.6) * 90)] / 255);
    if (mode === "speak") return 0.05 + push * (0.35 + 0.65 * Math.abs(Math.sin(seed * (i + 3) * 1.7 + t * 9))) * (1 - 0.65 * x);
    if (mode === "think") return 0.08 + 0.16 * (0.5 + 0.5 * Math.sin(t * 4 - i * 0.35));
    return 0.03;
  };
  const paint = (now) => {
    if (!canvas.isConnected) return; raf = requestAnimationFrame(paint);
    const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(devicePixelRatio || 1, 2); if (!w) return;
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
    if (ear) ear.getByteFrequencyData(bins); push *= 0.94;
    c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h); const step = w / (2 * N - 1), wide = Math.max(2, step * 0.55), t = calm() ? 0 : (now - t0) / 1000;
    c.fillStyle = mode === "listen" ? "#8fc2ff" : "#ffc457"; c.globalAlpha = mode === "idle" ? 0.35 : 0.95;
    for (let i = 0; i < N; i++) {
      const to = aim(i, t); bars[i] += (to - bars[i]) * (to > bars[i] ? 0.5 : 0.16); const high = Math.max(wide, Math.min(1, bars[i]) * h);
      for (const x of i ? [w / 2 + i * step, w / 2 - i * step] : [w / 2]) { c.beginPath(); c.roundRect(x - wide / 2, (h - high) / 2, wide, high, wide / 2); c.fill(); }
    }
  };
  raf = requestAnimationFrame(paint);
  return { set(m, analyser) { mode = m; ear = analyser || null; bins = ear && new Uint8Array(ear.frequencyBinCount); canvas.dataset.mode = m; }, word(long) { push = Math.min(1, 0.55 + long * 0.05); seed = 1 + Math.random(); }, stop() { cancelAnimationFrame(raf); } };
}

// ── listening ─────────────────────────────────────────────
function wav(parts) {
  const n = parts.reduce((a, p) => a + p.length, 0), b = new ArrayBuffer(44 + n * 2), v = new DataView(b), word = (at, s) => [...s].forEach((ch, i) => v.setUint8(at + i, ch.charCodeAt(0)));
  word(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); word(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); word(36, "data"); v.setUint32(40, n * 2, true);
  let at = 44; for (const p of parts) for (const x of p) { v.setInt16(at, Math.max(-1, Math.min(1, x)) * 32767, true); at += 2; }
  const u = new Uint8Array(b); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s);
}
let ear = null;
/** The microphone, piece by piece: hears(piece, loudness, milliseconds). */
async function open(hears, show) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("This window can't use a microphone.");
  let stream, ctx; const shut = () => { stream?.getTracks().forEach((t) => t.stop()); ctx?.close().catch(() => {}); };
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    ctx = new AudioContext({ sampleRate: RATE }); const url = URL.createObjectURL(new Blob([CHUNK], { type: "text/javascript" })); await ctx.audioWorklet.addModule(url); URL.revokeObjectURL(url); await ctx.resume();
    const from = ctx.createMediaStreamSource(stream), look = ctx.createAnalyser(), node = new AudioWorkletNode(ctx, "tara-ear"), mute = ctx.createGain(); look.fftSize = 512; look.smoothingTimeConstant = 0.6; mute.gain.value = 0;
    from.connect(look); from.connect(node); node.connect(mute).connect(ctx.destination);
    node.port.onmessage = ({ data }) => hears(data, Math.sqrt(data.reduce((a, x) => a + x * x, 0) / data.length), (1000 * data.length) / RATE);
    return { look, shut: () => { node.port.onmessage = null; shut(); } };
  } catch (e) {
    shut(); throw new Error(e.name === "NotAllowedError" ? "The microphone is blocked. Allow it for the Studio, also in Windows under Settings, Privacy, Microphone." : e.name === "NotFoundError" ? "No microphone was found." : e.message);
  }
}
/** Listens until the person stops speaking, presses again, or half a minute is over. Gives the sound, or "" when nothing was said. */
export async function listen(show) {
  if (ear) { ear(); return null; }
  let cancelled = false, end = () => { cancelled = true; }, m; ear = () => end(); const parts = []; let all = 0, spoken = 0, quiet = 0, floor = 0.004;
  try {
    m = await open((data, loud, ms) => {
      parts.push(data); all += data.length;
      if (loud > Math.max(0.012, floor * 3)) { spoken += ms; quiet = 0; } else { quiet += ms; floor += (loud - floor) * 0.02; }
      if ((spoken > 200 && quiet > SILENCE) || (spoken <= 200 && all > RATE * 8) || all > RATE * LONGEST) end();
    }); if (cancelled) return ""; show?.set("listen", m.look);
    await new Promise((ok) => { if (cancelled) ok(); end = ok; }); return spoken > 200 ? wav(parts) : "";
  } finally { ear = null; m?.shut(); show?.set("idle"); }
}
/** Speaks and listens at the same time. As soon as the person talks she is silent and hears them out.
    Gives { sound, at }: what was said, and the sentence where she stopped; sound is "" when nobody spoke.
    Her own voice comes back through the microphone, so the first moments of it tell how loud that is here. ``deaf`` makes it harder to stop her. */
export async function speakOpen(text, lang, show, at = 0, deaf = 1) {
  let m = null, hers = true, leak = 0.01, heard = 0, hot = 0, spoken = 0, quiet = 0, all = 0, done = () => {}, stopped = false; const parts = [], over = new Promise((ok) => { done = ok; }); ear = () => { stopped = true; hush(); done(); };
  try {
    m = await open((data, loud, ms) => {
      parts.push(data);
      if (hers) {
        if (parts.length > (RATE * 0.5) / data.length) parts.shift();                          // the beginning of the first word is kept
        if (!synth.speaking) return; heard += ms; const line = Math.max(0.02, leak * 1.9) * deaf;
        if (heard < 700 || loud < line) { leak = Math.max(leak * 0.9995, loud); hot = Math.max(0, hot - ms / 2); } else hot += ms;
        if (hot > 240) { hers = false; spoken = hot; all = 0; hush(); show?.set("listen", m.look); }
        return;
      }
      all += data.length; if (loud > 0.014) { spoken += ms; quiet = 0; } else quiet += ms;
      if (quiet > SILENCE || all > RATE * LONGEST) done();
    });
  } catch { /* without a microphone she just speaks */ }
  try {
    const said = await speak(text, lang, show, at); if (hers || stopped) return { sound: "", at: said.at, voice: said.did };
    await over; return { sound: stopped ? "" : wav(parts), at: said.at, voice: true };
  } finally { ear = null; m?.shut(); show?.set("idle"); }
}
export const listening = () => Boolean(ear);
export const stopListening = () => ear?.();

// ── speaking ──────────────────────────────────────────────
let turn = 0;
export function hush() { turn++; synth?.cancel(); }
/** Reads a text aloud, sentence by sentence, from sentence ``at`` on. did: false when this PC has no voice for the language; at: the sentence where it was stopped. */
export async function speak(text, lang, show, at = 0) {
  const mine = ++turn, V = window.__antarikshaVoice; synth?.cancel(); V?.stop?.();
  if (!synth || !V?.utterance) return { did: false, at };
  const pack = await V.pack(lang).catch(() => null); let did = false, n = 0;
  const all = text.replace(/×/g, lang === "hi" ? " गुणा " : " times ").match(/[^.!?।]+(?:[.!?।]+(?=\s|$)|[.!?।](?=\S)[^.!?।]*)*/g) || [text];
  for (n = at; n < all.length; n++) {
    const s = all[n]; if (mine !== turn) break; const u = s.trim() && V.utterance(s.trim(), lang, pack?.tts); if (!u) continue; did = true; show?.set("speak");
    await new Promise((ok) => { let on = 0; u.onstart = () => { on = setInterval(() => show?.word(3), 260); }; u.onboundary = (e) => { clearInterval(on); on = setInterval(() => show?.word(3), 420); show?.word(e.charLength || 4); }; u.onend = u.onerror = () => { clearInterval(on); ok(); }; synth.speak(u); }); if (mine !== turn) break;
  }
  for (let i = 0; i < 40 && mine === turn && synth.speaking; i++) await new Promise((ok) => setTimeout(ok, 100));      // some voices report the end too early
  if (mine === turn) show?.set("idle"); return { did, at: n };
}
