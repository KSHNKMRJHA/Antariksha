// Antariksha Studio — tiny WebAudio voice for sonification (claude edition).
// A soft bell/pluck: two detuned sines with an exponential decay, a gentle
// stereo pan and a shared feedback delay for space. No samples, no network.
let ctx = null, out = null, delay = null;

export function audioReady() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    out = ctx.createGain();
    out.gain.value = 0.7;
    delay = ctx.createDelay(1.5);
    delay.delayTime.value = 0.32;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const wet = ctx.createGain();
    wet.gain.value = 0.28;
    delay.connect(fb).connect(delay);
    delay.connect(wet).connect(ctx.destination);
    out.connect(ctx.destination);
    out.connect(delay);
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

export function pluck(freq, gain = 0.25, pan = 0, decay = 1.6) {
  const c = audioReady();
  if (!c) return;
  const t = c.currentTime;
  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  const panner = c.createStereoPanner ? c.createStereoPanner() : null;
  if (panner) panner.pan.value = Math.max(-1, Math.min(1, pan));
  for (const [mult, level] of [[1, 1], [2.005, 0.18], [3.01, 0.06]]) {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = "sine";
    o.frequency.value = freq * mult;
    g.gain.value = level;
    o.connect(g).connect(env);
    o.start(t);
    o.stop(t + decay + 0.05);
  }
  if (panner) { env.connect(panner); panner.connect(out); } else env.connect(out);
}

// Pentatonic snap so many simultaneous notes stay consonant.
const PENTA = [0, 2, 4, 7, 9];
export function pentatonic(semitonesFromA3) {
  const oct = Math.floor(semitonesFromA3 / 12);
  const within = ((semitonesFromA3 % 12) + 12) % 12;
  const snap = PENTA.reduce((a, b) => (Math.abs(b - within) < Math.abs(a - within) ? b : a));
  return 220 * 2 ** ((oct * 12 + snap) / 12);
}
