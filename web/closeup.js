// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — A spacecraft at its asteroids, at true scale
// Hera flies some 30 km from Didymos: nothing that the Solar System view, drawn in
// AU, could show. This small view has its own scale in kilometres. Positions are the
// 10-minute rows of JPL Horizons, seen from the point that both asteroids turn around.
// ═══════════════════════════════════════════════════════════════════════════
const DAY = 86400;

/** at(rows, et): the position between two rows of [et, x, y, z], or null outside them. */
function at(rows, et) {
  if (!rows?.length || et < rows[0][0] || et > rows[rows.length - 1][0]) return null;
  let lo = 0, hi = rows.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; rows[m][0] <= et ? (lo = m) : (hi = m); }
  const a = rows[lo], b = rows[hi], f = (et - a[0]) / (b[0] - a[0] || 1);
  return [1, 2, 3].map((i) => a[i] + (b[i] - a[i]) * f);
}

export function createCloseup({ id, name, color, getEt, goTo }) {
  const root = document.createElement("div");
  root.className = "studio-closeup";
  root.innerHTML = `<canvas tabindex="0" role="img" aria-label="${name} at its asteroids, at true scale. Drag to turn, scroll to zoom."></canvas>
    <p class="studio-note" data-text role="status">Reading the close path…</p>
    <div class="studio-mission-dates"><button type="button" class="studio-chip" data-near>Both asteroids</button><button type="button" class="studio-chip" data-far>${name}'s path</button><button type="button" class="studio-chip" data-date hidden></button></div>`;
  const canvas = root.querySelector("canvas"), text = root.querySelector("[data-text]"), dateButton = root.querySelector("[data-date]"), g = canvas.getContext("2d");
  let data = null, turn = 0.7, lift = 0.5, reach = 45, last = "";
  fetch(`/api/missions/closeup?id=${id}`).then(async (r) => {
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    data = d;
    dateButton.textContent = `Go to ${d.arrival}`;
    last = "";
  }).catch(() => { text.textContent = "The close path could not be read."; });

  function draw(et) {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
    if (!w || !data) return;
    const key = [et, w, h, turn, lift, reach].join();
    if (key === last) return;
    last = key;
    canvas.width = w * dpr; canvas.height = h * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const k = Math.min(w, h) / 2 / reach, ct = Math.cos(turn), st = Math.sin(turn), cl = Math.cos(lift), sl = Math.sin(lift);
    // ecliptic plane seen from above by "lift"; the third value grows towards the viewer
    const eye = ([x, y, z]) => { const a = x * ct - y * st, b = x * st + y * ct; return [w / 2 + a * k, h / 2 - (b * sl + z * cl) * k, z * sl - b * cl]; };
    const craft = at(data.craft, et);
    const line = (from, to, alpha, width) => {
      g.beginPath(); g.globalAlpha = alpha; g.lineWidth = width; g.strokeStyle = color;
      let pen = false;
      for (const p of data.craft) {
        if (p[0] < from) continue;
        if (p[0] > to) break;
        const [x, y] = eye(p.slice(1));
        pen ? g.lineTo(x, y) : g.moveTo(x, y);
        pen = true;
      }
      if (pen && craft && to === et) { const [x, y] = eye(craft); g.lineTo(x, y); }
      g.stroke(); g.globalAlpha = 1;
    };
    line(-Infinity, Infinity, 0.22, 1);
    if (craft) line(et - 4 * DAY, et, 0.95, 1.8);
    const things = data.bodies.map((b) => ({ ...b, p: at(b.rows, et) || b.rows[0].slice(1) }));
    // the moon's way round, one turn of it
    const moon = things[1], from = Math.max(moon.rows[0][0], et - moon.turnDays * DAY);
    g.beginPath(); g.strokeStyle = "rgb(190 200 220 / 0.5)"; g.lineWidth = 1;
    for (let i = 0; i <= 72; i++) { const p = at(moon.rows, from + moon.turnDays * DAY * i / 72); if (p) g[i ? "lineTo" : "moveTo"](...eye(p)); }
    g.stroke();
    g.font = '500 11px "Segoe UI", sans-serif'; g.textBaseline = "middle";
    const boxes = [];
    for (const b of things.map((b) => ({ ...b, s: eye(b.p) })).sort((a, b) => a.s[2] - b.s[2])) {
      const r = b.km / 2 * k;
      g.beginPath(); g.fillStyle = b.color; g.arc(b.s[0], b.s[1], Math.max(1.4, r), 0, 7); g.fill();
      boxes.push([b.name, b.s, r]);
    }
    if (craft) {
      const s = eye(craft);
      g.beginPath(); g.fillStyle = color; g.arc(s[0], s[1], 4, 0, 7); g.fill();
      boxes.unshift([name, s, 4]);
    }
    boxes.sort((a, b) => (b[0] === name) - (a[0] === name) || b[2] - a[2]);   // where names collide, the larger one stays
    const taken = [];
    for (const [label, [x, y], r] of boxes) {
      const tx = x + Math.max(3, r * 0.75) + 5, ty = y - Math.max(3, r * 0.75) - 4;
      if (taken.some(([a, b]) => Math.abs(a - tx) < 58 && Math.abs(b - ty) < 13)) continue;
      taken.push([tx, ty]);
      g.fillStyle = "#e8eefc"; g.fillText(label, tx, ty);
    }
    const raw = 70 / k, unit = 10 ** Math.floor(Math.log10(raw)), nice = [5, 2, 1].find((n) => n * unit <= raw) * unit;
    g.strokeStyle = g.fillStyle = "#c9d3ea"; g.beginPath(); g.moveTo(10, h - 16); g.lineTo(10, h - 11); g.lineTo(10 + nice * k, h - 11); g.lineTo(10 + nice * k, h - 16); g.stroke();
    g.fillText(nice >= 1 ? `${nice} km` : `${Math.round(nice * 1000)} m`, 10, h - 25);
    dateButton.hidden = Boolean(craft);
    text.textContent = craft
      ? `${name} is ${Math.hypot(...craft.map((v, i) => v - things[0].p[i])).toFixed(1)} km from ${data.bodies[0].name}. Sizes and distances are true; the asteroids are drawn as balls.${et > data.predictedFrom ? " This part of the path is JPL's prediction." : ""}`
      : `At the atlas date ${name} is not here yet, or JPL's table has ended. It covers ${data.arrival} to ${data.end}.`;
  }

  const zoom = (f) => { reach = Math.max(0.6, Math.min(210, reach * f)); };
  let held = null;
  canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture(e.pointerId); held = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointermove", (e) => {
    if (!held) return;
    turn += (e.clientX - held[0]) * 0.01; lift = Math.max(0, Math.min(Math.PI / 2, lift + (e.clientY - held[1]) * 0.01));
    held = [e.clientX, e.clientY];
  });
  for (const t of ["pointerup", "pointercancel"]) canvas.addEventListener(t, () => { held = null; });
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoom(Math.exp(Math.sign(e.deltaY) * 0.18)); }, { passive: false });
  canvas.addEventListener("keydown", (e) => {
    const act = { ArrowLeft: () => { turn -= 0.1; }, ArrowRight: () => { turn += 0.1; }, "+": () => zoom(0.8), "=": () => zoom(0.8), "-": () => zoom(1.25) }[e.key];
    if (act) { e.preventDefault(); act(); }
  });
  root.querySelector("[data-near]").addEventListener("click", () => { reach = 1.7; });
  root.querySelector("[data-far]").addEventListener("click", () => { reach = 45; });
  dateButton.addEventListener("click", () => goTo(data.arrivalTime));
  (function frame() {
    requestAnimationFrame(frame);
    if (root.isConnected && root.offsetParent) draw(getEt());
  })();
  return root;
}
