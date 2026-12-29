// Springs. Each one keeps its speed when it gets a new target, so nothing jumps when it is interrupted.
const all = new Set();
export const calm = matchMedia('(prefers-reduced-motion:reduce)');
export function spring(x, k = 260, damp = 1, on) {
  const s = {x, v: 0, to: x, k, damp, on, go(to, v) { s.to = to; if (v !== undefined) s.v = v; if (calm.matches) { s.x = to; s.v = 0; } all.add(s); }, set(n) { s.x = s.to = n; s.v = 0; all.delete(s); s.on?.(n); }};
  return s;
}
export function step(dt) {
  for (const s of all) {
    for (let n = Math.ceil(dt / .004), h = dt / n; n--;) { s.v += (-s.k * (s.x - s.to) - 2 * s.damp * Math.sqrt(s.k) * s.v) * h; s.x += s.v * h; }
    if (Math.abs(s.x - s.to) < 1e-4 * (1 + Math.abs(s.to)) && Math.abs(s.v) < 1e-3 * (1 + Math.abs(s.to))) { s.x = s.to; s.v = 0; all.delete(s); }
    s.on?.(s.x);
  }
}
export const rubber = (d, room) => d < 0 ? -room * (1 - 1 / (1 - d * .55 / room)) : d;
// Numbers roll digit by digit; digits that did not change stay still.
export function roll(el, text) {
  if (el._t === text) return; const D = /[\d\u2007]/, at = c => c === '\u2007' ? 10 : c, same = el._t?.length === text.length && [...text].every((c, i) => D.test(c) === D.test(el._t[i])); el._t = text; el.classList.add('roll'); el.setAttribute('role', 'img'); el.setAttribute('aria-label', text.trim());
  if (!same) { el.innerHTML = [...text].map(c => D.test(c) ? `<b class="${at(c) === 10 ? 'e' : ''}" style="--d:${at(c)}">${'0123456789'.replace(/./g, '<i>$&</i>')}<i>&nbsp;</i></b>` : `<span>${c === ' ' ? '&nbsp;' : c}</span>`).join(''); return; }
  [...text].forEach((c, i) => { if (D.test(c)) { el.children[i].style.setProperty('--d', at(c)); el.children[i].className = at(c) === 10 ? 'e' : ''; } else el.children[i].textContent = c === ' ' ? '\u00a0' : c; });
}
