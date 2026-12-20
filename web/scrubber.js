// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — Time scrubber (claude edition)
//
// A slim timeline at the bottom of the Solar System / Earth Orbit views:
//  · drag anywhere on the track to scrub the atlas clock (throttled: the next
//    request goes out only when the previous positions have arrived);
//  · mouse wheel or −/+ zooms the window from 300 years (1850–2150, the whole
//    DE430 range) down to a single day, centred on the current date;
//  · event markers (eclipses, transits, great conjunctions) from the
//    1850–2150 catalogue; click one to jump there;
//  · step buttons: ±1 day, ±1 year, and Now.
// ═══════════════════════════════════════════════════════════════════════════
const app = () => window.__antariksha;
const MIN = Date.UTC(1850, 0, 1), MAX = Date.UTC(2150, 0, 1);
const DAY = 86400000, YEAR = 365.2425 * DAY;
const SPANS = [300 * YEAR, 100 * YEAR, 30 * YEAR, 10 * YEAR, 3 * YEAR, YEAR, 90 * DAY, 30 * DAY, 7 * DAY, DAY];
const SPAN_NAMES = ["300 years", "100 years", "30 years", "10 years", "3 years", "1 year", "3 months", "1 month", "1 week", "1 day"];
const MARK = { solar: ["☀", "Solar eclipse"], lunar: ["☾", "Lunar eclipse"], transit: ["●", "Transit"], conjunction: ["☌", "Conjunction"], opposition: ["☍", "Opposition"] };

export function createScrubber({ announce, onHide }) {
  const bar = document.createElement("section");
  bar.className = "studio-scrubber studio-surface";
  bar.setAttribute("aria-label", "Time scrubber");
  bar.hidden = true;
  bar.innerHTML = `
    <div class="studio-scrub-controls">
      <button type="button" data-step="-y" title="Back one year" aria-label="Back one year">«</button>
      <button type="button" data-step="-d" title="Back one day ([)" aria-label="Back one day">‹</button>
      <button type="button" class="studio-scrub-date" data-now title="Jump to now (N)"><b data-date>—</b><small data-time></small></button>
      <button type="button" data-step="+d" title="Forward one day (])" aria-label="Forward one day">›</button>
      <button type="button" data-step="+y" title="Forward one year" aria-label="Forward one year">»</button>
    </div>
    <div class="studio-scrub-track" data-track role="slider" tabindex="0" aria-label="Atlas date, 1850 to 2150" aria-valuemin="1850" aria-valuemax="2150">
      <div class="studio-scrub-ticks" data-ticks></div>
      <div class="studio-scrub-marks" data-marks></div>
      <i class="studio-scrub-thumb" data-thumb></i>
      <span class="studio-scrub-hover" data-hover hidden></span>
    </div>
    <div class="studio-scrub-zoom">
      <button type="button" data-zoom="-1" title="Zoom out (wider window)" aria-label="Zoom out">−</button>
      <span data-span>30 years</span>
      <button type="button" data-zoom="1" title="Zoom in" aria-label="Zoom in">+</button>
      <button type="button" data-hide title="Hide scrubber (Studio settings to show again)" aria-label="Hide time scrubber">×</button>
    </div>`;
  document.body.append(bar);
  const $ = (s) => bar.querySelector(s);
  // Publish the bar's height so the bottom orb and the Time & Ephemeris window sit above it.
  const syncHeight = () => { if (!bar.hidden && bar.offsetHeight) document.documentElement.style.setProperty("--studio-scrub-h", bar.offsetHeight + "px"); };
  if (typeof ResizeObserver === "function") new ResizeObserver(syncHeight).observe(bar);
  const track = $("[data-track]");
  const st = { level: 2, center: Date.now(), pending: null, inflight: false, dragging: false, events: [], eventsRange: null };

  const epoch = () => app()?.getEpoch?.()?.getTime?.() ?? Date.now();
  const clamp = (t) => Math.min(MAX - 1, Math.max(MIN, t));
  function windowRange() {
    const span = SPANS[st.level];
    let t0 = st.center - span / 2, t1 = st.center + span / 2;
    if (t0 < MIN) { t1 += MIN - t0; t0 = MIN; }
    if (t1 > MAX) { t0 -= t1 - MAX; t1 = MAX; }
    return [Math.max(MIN, t0), Math.min(MAX, t1)];
  }
  const xOf = (t, [t0, t1]) => ((t - t0) / (t1 - t0)) * 100;

  // ── request throttling: one positions request in flight at a time ──────
  function request(t) {
    st.pending = clamp(t);
    paintThumb(st.pending);
    if (!st.inflight) flush();
  }
  function flush() {
    if (st.pending == null) return;
    const t = st.pending;
    st.pending = null;
    st.inflight = true;
    app()?.setEpoch?.(new Date(t));
    clearTimeout(st.guard);
    st.guard = setTimeout(() => { st.inflight = false; flush(); }, 1500);   // safety if no event comes
  }
  window.addEventListener("antariksha:positions", () => { st.inflight = false; clearTimeout(st.guard); if (st.pending != null) flush(); else render(); });

  function ticksFor([t0, t1]) {
    const span = t1 - t0;
    const out = [];
    const d0 = new Date(t0);
    if (span > 60 * YEAR) {
      const step = span > 200 * YEAR ? 50 : 10;
      for (let y = Math.ceil(d0.getUTCFullYear() / step) * step; Date.UTC(y, 0, 1) <= t1; y += step) out.push([Date.UTC(y, 0, 1), String(y)]);
    } else if (span > 2 * YEAR) {
      const step = span > 20 * YEAR ? 5 : 1;
      for (let y = Math.ceil(d0.getUTCFullYear() / step) * step; Date.UTC(y, 0, 1) <= t1; y += step) out.push([Date.UTC(y, 0, 1), String(y)]);
    } else if (span > 20 * DAY) {
      const step = span > 200 * DAY ? 1 : 1;
      for (let m = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 1)); m.getTime() <= t1; m.setUTCMonth(m.getUTCMonth() + step)) {
        out.push([m.getTime(), m.toLocaleString(undefined, { month: "short", timeZone: "UTC" }) + (m.getUTCMonth() === 0 ? ` ${m.getUTCFullYear()}` : "")]);
      }
    } else if (span > 1.5 * DAY) {
      for (let d = Math.ceil(t0 / DAY) * DAY; d <= t1; d += DAY) out.push([d, new Date(d).toISOString().slice(5, 10)]);
    } else {
      for (let h = Math.ceil(t0 / (3 * 3600000)) * 3 * 3600000; h <= t1; h += 3 * 3600000) out.push([h, new Date(h).toISOString().slice(11, 16)]);
    }
    return out;
  }

  async function loadEvents([t0, t1]) {
    const y0 = new Date(t0).getUTCFullYear(), y1 = new Date(t1).getUTCFullYear();
    const key = `${y0}-${y1}`;
    if (st.eventsRange === key) return;
    st.eventsRange = key;
    try {
      const types = SPANS[st.level] > 30 * YEAR ? "solar,transit,conjunction" : "solar,lunar,transit,conjunction,opposition";
      const kinds = SPANS[st.level] > 30 * YEAR ? "total,annular,hybrid,mercury,venus,great" : "";
      const r = await fetch(`/api/events/catalog?fromYear=${y0}&toYear=${y1}&types=${types}${kinds ? `&kinds=${kinds}` : ""}&limit=1000`);
      const d = await r.json();
      if (d.building) { st.eventsRange = null; setTimeout(() => render(), 4000); return; }
      st.events = d.events || [];
      paintMarks(windowRange());
    } catch { st.events = []; }
  }

  function paintThumb(t) {
    const range = windowRange();
    $("[data-thumb]").style.left = `${Math.min(100, Math.max(0, xOf(t, range)))}%`;
    const d = new Date(t);
    $("[data-date]").textContent = d.toISOString().slice(0, 10);
    $("[data-time]").textContent = `${d.toISOString().slice(11, 16)} UTC`;
    track.setAttribute("aria-valuenow", String(d.getUTCFullYear()));
    track.setAttribute("aria-valuetext", d.toISOString().slice(0, 16).replace("T", " "));
  }
  function paintMarks(range) {
    $("[data-marks]").innerHTML = st.events.filter((e) => { const t = Date.parse(e.maximum); return t >= range[0] && t <= range[1]; }).map((e) => {
      const [g, label] = MARK[e.type] || ["•", e.type];
      const t = Date.parse(e.maximum);
      return `<button type="button" class="m-${e.type} k-${e.kind || ""}" style="left:${xOf(t, range)}%" data-jump="${t}" title="${e.title || label} · ${e.maximum.slice(0, 16).replace("T", " ")} UTC">${g}</button>`;
    }).join("");
  }
  function render() {
    if (!st.dragging && st.pending == null) st.center = epoch();
    const range = windowRange();
    $("[data-ticks]").innerHTML = ticksFor(range).map(([t, l]) => `<span style="left:${xOf(t, range)}%">${l}</span>`).join("");
    $("[data-span]").textContent = SPAN_NAMES[st.level];
    paintThumb(st.pending ?? epoch());
    paintMarks(range);
    loadEvents(range);
  }

  // ── interaction ─────────────────────────────────────────────────────────
  const timeAt = (clientX) => {
    const r = track.getBoundingClientRect();
    const [t0, t1] = windowRange();
    return t0 + Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * (t1 - t0);
  };
  track.addEventListener("pointerdown", (e) => {
    if (e.target.closest("[data-jump]")) return;
    st.dragging = true;
    track.setPointerCapture(e.pointerId);
    request(timeAt(e.clientX));
  });
  track.addEventListener("pointermove", (e) => {
    const hover = $("[data-hover]");
    const t = timeAt(e.clientX);
    hover.hidden = false;
    hover.style.left = `${xOf(t, windowRange())}%`;
    hover.textContent = new Date(t).toISOString().slice(0, SPANS[st.level] < 3 * DAY ? 16 : 10).replace("T", " ");
    if (st.dragging) request(t);
  });
  track.addEventListener("pointerleave", () => { $("[data-hover]").hidden = true; });
  const end = () => { if (st.dragging) { st.dragging = false; st.center = st.pending ?? epoch(); render(); } };
  track.addEventListener("pointerup", end);
  track.addEventListener("pointercancel", end);
  track.addEventListener("wheel", (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1 : -1); }, { passive: false });
  track.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10 }[e.key];
    if (step) { e.preventDefault(); request(epoch() + (step * SPANS[st.level]) / 100); }
    if (e.key === "+" || e.key === "=") zoom(1);
    if (e.key === "-") zoom(-1);
  });
  function zoom(dir) {
    st.level = Math.min(SPANS.length - 1, Math.max(0, st.level + dir));
    st.center = epoch();
    st.eventsRange = null;
    render();
  }
  bar.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.zoom) return zoom(Number(b.dataset.zoom));
    if (b.hasAttribute("data-now")) return request(Date.now());
    if (b.hasAttribute("data-hide")) { localStorage.setItem("antariksha.studio.scrubber", "off"); onHide?.(); bar.hidden = true; announce?.("Time scrubber hidden · turn it back on in Studio settings"); return; }
    if (b.dataset.jump) { const t = Number(b.dataset.jump); request(t); announce?.(b.title); return; }
    if (b.dataset.step) {
      const d = new Date(st.pending ?? epoch());
      const s = b.dataset.step;
      if (s.endsWith("y")) d.setUTCFullYear(d.getUTCFullYear() + (s[0] === "-" ? -1 : 1));
      else d.setTime(d.getTime() + (s[0] === "-" ? -DAY : DAY));
      request(d.getTime());
    }
  });

  // visible in Solar System / Earth Orbit, not in cinematic mode
  setInterval(() => {
    const mode = app()?.getMode?.();
    const want = (mode === "solar" || mode === "satellites") && !document.body.classList.contains("studio-cinematic") && localStorage.getItem("antariksha.studio.scrubber") !== "off";
    if (want === bar.hidden) { bar.hidden = !want; document.body.classList.toggle("studio-has-scrubber", want); if (want) { render(); syncHeight(); } }
  }, 400);

  return {
    element: bar,
    render,
    toggle(on) { localStorage.setItem("antariksha.studio.scrubber", on ? "on" : "off"); },
    get enabled() { return localStorage.getItem("antariksha.studio.scrubber") !== "off"; },
  };
}
