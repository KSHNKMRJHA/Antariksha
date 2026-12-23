// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — Universe Spotlight (claude edition)
//
// A card in the Universe workspace with a featured object: hand-picked
// highlights from the real catalogues (Tully galaxies, Abell clusters,
// pulsars, exoplanets, voids, ...) mixed with random named discoveries.
// "Show me" loads the catalogue and flies to the object. A row of catalogue
// chips with icons makes every dataset one click away.
// Every name below was checked against the bundled catalogue index.
// ═══════════════════════════════════════════════════════════════════════════
const app = () => window.__antariksha;

export const CATALOG_ICONS = {
  "galaxies": ["", "Tully galaxies"], "nearby-galaxies": ["", "Local Group"], "galaxy-groups": ["", "Galaxy groups"],
  "galaxy-clusters": ["", "Galaxy clusters"], "abell-clusters": ["", "Abell clusters"], "superclusters": ["", "Superclusters"],
  "cosmic-voids": ["", "Cosmic voids"], "quasars": ["", "Quasars"], "sloan-dss": ["", "Cosmic web · SDSS"],
  "2mass": ["", "2MASS galaxies"], "6df": ["", "6dF survey"], "2df": ["", "2dF survey"],
  "pulsars": ["", "Pulsars"], "exoplanets": ["", "Exoplanet systems"], "globular-clusters": ["", "Globular clusters"],
  "open-clusters": ["", "Open clusters"], "nebulae": ["", "Nebulae"], "supernova-remnants": ["", "Supernova remnants"],
  "h2-regions": ["", "Star-forming regions"], "ob-associations": ["", "OB associations"], "milky-way": ["", "Milky Way 3D"],
  "named-stars": ["", "Named stars"], "white-dwarfs": ["", "White dwarfs"], "brown-dwarfs": ["", "Brown dwarfs"],
  "stars": ["", "Star catalogue"], "sun-neighborhood": ["", "Solar neighbourhood"],
};

const FEATURED = [
  ["galaxies", "M31-Andromeda", "Our giant neighbour", "2.5 million light-years away and heading our way at 110 km/s; about a trillion stars."],
  ["galaxies", "M87", "Home of the first black-hole photo", "The Event Horizon Telescope imaged its 6.5-billion-solar-mass black hole in 2019."],
  ["galaxies", "M51-Whirlpool", "The Whirlpool", "A textbook spiral being tugged by a smaller companion, NGC 5195."],
  ["galaxies", "NGC 4594-Sombrero", "The Sombrero", "A bright bulge cut by a dark dust lane, 31 million light-years away."],
  ["galaxies", "NGC 5128-Centaurus A", "Centaurus A", "A galaxy merger with radio jets a million light-years long."],
  ["galaxies", "M33-Triangulum", "Triangulum", "The farthest object most people can see with the naked eye (2.7 million ly)."],
  ["galaxies", "M101-Pinwheel", "The Pinwheel", "Face-on spiral nearly twice the width of the Milky Way."],
  ["nearby-galaxies", "LMC", "Large Magellanic Cloud", "A satellite galaxy 160,000 ly away; host of supernova 1987A."],
  ["nearby-galaxies", "SMC", "Small Magellanic Cloud", "A dwarf galaxy being slowly shredded by the Milky Way and the LMC."],
  ["galaxy-groups", "Local Group", "Our Local Group", "More than 80 galaxies held together by gravity, dominated by Andromeda and the Milky Way."],
  ["galaxy-clusters", "Virgo Cluster", "The Virgo Cluster", "About 1,500 galaxies, 54 million ly away; it pulls on the Local Group."],
  ["galaxy-clusters", "Coma Cluster", "The Coma Cluster", "Where Fritz Zwicky first inferred dark matter, in 1933."],
  ["galaxy-clusters", "Perseus Cluster", "The Perseus Cluster", "Its central black hole 'sings' a B-flat 57 octaves below middle C."],
  ["abell-clusters", "ACO 1656", "Abell 1656 = Coma", "One of 4,000+ rich clusters George Abell catalogued by eye on photographic plates."],
  ["abell-clusters", "ACO 2199", "Abell 2199", "A cluster with a giant elliptical, NGC 6166, at its heart."],
  ["superclusters", "Shapley", "Shapley Supercluster", "The most massive concentration of galaxies within a billion light-years."],
  ["superclusters", "Hercules", "Hercules Supercluster", "A chain of rich clusters 500 million ly away."],
  ["cosmic-voids", "Corona Borealis Void", "A cosmic void", "A vast region with very few galaxies: the empty 'bubbles' of the cosmic web."],
  ["pulsars", "J0534+2200", "The Crab Pulsar", "A neutron star spinning 30 times a second, left by the supernova seen in 1054."],
  ["pulsars", "J0835-4510", "The Vela Pulsar", "11 spins a second; it occasionally 'glitches', suddenly spinning faster."],
  ["globular-clusters", "omega Cen", "Omega Centauri", "About 10 million stars; possibly the core of a galaxy the Milky Way swallowed."],
  ["globular-clusters", "47 Tuc", "47 Tucanae", "A dense ball of 13-billion-year-old stars, visible to the naked eye from the south."],
  ["open-clusters", "M45 Pleiades", "The Pleiades", "The Seven Sisters: young blue stars 444 ly away, known in every culture (Krittika in India)."],
  ["nebulae", "M57 - Ring", "The Ring Nebula", "The glowing shell of a dying Sun-like star."],
  ["nebulae", "NGC 7293 - Helix", "The Helix — 'Eye of God'", "One of the closest planetary nebulae, 650 ly away."],
  ["nebulae", "M27 - Dumbbell", "The Dumbbell Nebula", "The first planetary nebula ever discovered (Messier, 1764)."],
  ["supernova-remnants", "Cassiopeia A", "Cassiopeia A", "Debris of a star that exploded about 350 years ago — the youngest known remnant in our galaxy."],
  ["supernova-remnants", "SN 1572 - Tycho", "Tycho's Supernova", "Seen by Tycho Brahe in 1572; it proved the heavens can change."],
  ["exoplanets", "TRAPPIST-1 (7)", "TRAPPIST-1", "Seven Earth-sized planets, three in the habitable zone, 40 ly away."],
  ["exoplanets", "Proxima Cen (2)", "Proxima Centauri", "The nearest star to the Sun has a planet in its habitable zone."],
  ["exoplanets", "51 Peg", "51 Pegasi", "The first planet found around a Sun-like star (1995, Nobel Prize 2019)."],
  ["exoplanets", "Kepler-452", "Kepler-452", "Host of 'Earth's cousin', a planet in a one-year orbit around a Sun-like star."],
  ["brown-dwarfs", "Luhman 16", "Luhman 16", "The closest brown dwarfs to the Sun: 6.5 ly away, with weather maps from VLT."],
];

const DISCOVER_FROM = ["galaxies", "abell-clusters", "pulsars", "exoplanets", "globular-clusters", "nebulae", "superclusters", "open-clusters"];

export function createSpotlight({ announce }) {
  const card = document.createElement("aside");
  card.className = "studio-spotlight studio-surface";
  card.setAttribute("aria-label", "Universe spotlight");
  card.hidden = true;
  card.innerHTML = `
    <div class="studio-spotlight-head"><span class="studio-kicker">Worth a look</span>
      <button type="button" class="studio-icon-btn" data-shuffle title="Another highlight" aria-label="Another highlight"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h3c5 0 5 10 10 10h3M4 17h3c5 0 5-10 10-10h3M17 4l3 3-3 3M17 14l3 3-3 3"/></svg></button>
      <button type="button" class="studio-icon-btn" data-min title="Minimise" aria-label="Minimise spotlight">–</button></div>
    <div class="studio-spotlight-body" data-body></div>
    <div class="studio-spotlight-chips" data-chips role="toolbar" aria-label="Catalogues">${Object.entries(CATALOG_ICONS).map(([id, [icon, name]]) => `<button type="button" data-cat="${id}" title="${name}" aria-label="${name}">${icon}</button>`).join("")}</div>`;
  document.body.append(card);
  const $ = (s) => card.querySelector(s);
  let current = null;
  const seen = [];

  async function pick() {
    const discover = Math.random() < 0.35;
    if (discover) {
      const cat = DISCOVER_FROM[(Math.random() * DISCOVER_FROM.length) | 0];
      try {
        const r = await fetch(`/api/openspace/universe-names?catalog=${cat}&limit=2500`);
        const items = (await r.json()).items || [];
        const named = items.filter((i) => i.properName || /[A-Za-z]{3}/.test(i.displayName || ""));
        const rec = named[(Math.random() * named.length) | 0];
        if (rec) {
          const name = rec.properName || rec.displayName || rec.name;
          return { cat, query: name, title: name, text: describe(rec, cat), record: rec, discovery: true };
        }
      } catch { /* fall through to a featured pick */ }
    }
    let i;
    do { i = (Math.random() * FEATURED.length) | 0; } while (seen.includes(i) && seen.length < FEATURED.length - 1);
    seen.push(i);
    if (seen.length > 8) seen.shift();
    const [cat, query, title, text] = FEATURED[i];
    return { cat, query, title, text };
  }
  function describe(rec, cat) {
    const ly = rec.distanceLy;
    const dist = !ly ? "" : ly > 1e6 ? `${(ly / 1e6).toFixed(ly > 1e8 ? 0 : 1)} million light-years away` : `${Math.round(ly).toLocaleString()} light-years away`;
    return `A random find from the ${CATALOG_ICONS[cat]?.[1] || cat} catalogue${dist ? ` · ${dist}` : ""}.`;
  }

  async function shuffle() {
    current = await pick();
    const [icon, catName] = CATALOG_ICONS[current.cat] || ["", current.cat];
    $("[data-body]").innerHTML = `
      <div class="studio-spotlight-icon" aria-hidden="true">${icon}</div>
      <div><b>${current.title}</b><p>${current.text}</p>
        <small>${current.discovery ? "A random pick" : "Picked for you"} · ${catName}</small>
        <button type="button" class="studio-btn is-primary" data-show>Show me</button></div>`;
  }

  async function showCurrent() {
    const a = app();
    if (!current || !a) return;
    if (a.getMode?.() !== "universe") {
      const sel = document.getElementById("universeDataset");
      if (sel) sel.value = current.cat;
      a.setAtlasMode("universe", false);
    } else if (a.getUniverseCatalog?.() !== current.cat) {
      await a.loadUniverse(current.cat);
    }
    let rec = current.record;
    if (!rec) {
      try {
        const r = await fetch(`/api/openspace/universe-names?catalog=${current.cat}&limit=5&q=${encodeURIComponent(current.query)}`);
        const items = (await r.json()).items || [];
        rec = items.find((x) => (x.displayName || x.name) === current.query) || items[0];
      } catch { rec = null; }
    }
    // wait for the catalogue to be drawn (setUniverse resets the camera), then fly
    const t0 = performance.now();
    const wait = () => new Promise((res) => {
      const tick = () => {
        const st = document.getElementById("dataStatus");
        if ((a.getUniverseCatalog?.() === current.cat && st && !st.classList.contains("loading")) || performance.now() - t0 > 15000) return res();
        setTimeout(tick, 120);
      };
      tick();
    });
    await wait();
    if (rec) { a.focusUniverse?.(rec); announce?.(`Spotlight: ${current.title}`); }
    // step out of the way once the object is on screen
    card.classList.add("is-min");
    const min = card.querySelector("[data-min]");
    if (min) min.textContent = "+";
  }

  async function chip(cat) {
    const a = app();
    if (a.getMode?.() !== "universe") {
      const sel = document.getElementById("universeDataset");
      if (sel) sel.value = cat;
      a.setAtlasMode("universe", false);
    } else await a.loadUniverse(cat);
    announce?.(CATALOG_ICONS[cat]?.[1] || cat);
    sync();
  }
  function sync() {
    const cat = app()?.getUniverseCatalog?.();
    card.querySelectorAll("[data-cat]").forEach((b) => b.classList.toggle("is-on", b.dataset.cat === cat));
  }

  card.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-shuffle")) return shuffle();
    if (b.hasAttribute("data-show")) return showCurrent();
    if (b.hasAttribute("data-min")) { card.classList.toggle("is-min"); b.textContent = card.classList.contains("is-min") ? "+" : "–"; return; }
    if (b.dataset.cat) return chip(b.dataset.cat);
  });

  // show only in the Universe workspace; refresh the pick on each visit
  let lastMode = null;
  setInterval(() => {
    const mode = app()?.getMode?.();
    const want = mode === "universe" && !document.body.classList.contains("studio-cinematic") && localStorage.getItem("antariksha.studio.spotlight") !== "off";
    if (want !== !card.hidden) card.hidden = !want;
    if (mode === "universe" && lastMode !== "universe") shuffle();
    if (mode === "universe") sync();
    lastMode = mode;
  }, 500);

  return {
    element: card,
    shuffle,
    toggle(on) { localStorage.setItem("antariksha.studio.spotlight", on ? "on" : "off"); },
    get enabled() { return localStorage.getItem("antariksha.studio.spotlight") !== "off"; },
  };
}
