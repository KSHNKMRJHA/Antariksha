/**
 * Pure-JS Ephemeris, Topocentric Rise/Set & Sky Coordinate Math for Antariksha Android.
 * Matches server.py formulas (`positions_for`, `spice_positions_for`, `orbit_paths_for`,
 * `trajectory_for`, `rise_set_for`, `galactic_to_equatorial`).
 */

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const OBLIQUITY = 23.439291111 * DEG2RAD;
const AU_KM = 149597870.7;

const GALACTIC_TO_J2000 = [
  [-0.05487553939, 0.494109453633, -0.867666135681],
  [-0.873437104725, -0.444829594298, -0.198076389622],
  [-0.483834991775, 0.746982248696, 0.455983794523],
];

const SUPERGALACTIC_TO_GALACTIC = [
  [-0.7357425748, -0.074553778365, 0.67314530211],
  [0.67726129641, -0.080991471307, 0.73127116582],
  [0.0, 0.9939225904, 0.11008126223],
];

export function julianDateFromMs(utcMs) {
  return utcMs / 86400000 + 2440587.5;
}

export function parseIsoUtcMs(raw) {
  if (!raw) return Date.now();
  let norm = String(raw).trim().replace(" ", "T");
  if (!/(Z|[+-]\d{2}:\d{2})$/i.test(norm)) {
    norm += "Z";
  }
  const ms = Date.parse(norm);
  if (!Number.isFinite(ms)) {
    throw new Error("Use an ISO 8601 date and time.");
  }
  return ms;
}

export function formatUtcDateTime(utcMs) {
  const d = new Date(utcMs);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

export function supergalacticToGalactic(x, y, z) {
  const m = SUPERGALACTIC_TO_GALACTIC;
  return [
    m[0][0] * x + m[0][1] * y + m[0][2] * z,
    m[1][0] * x + m[1][1] * y + m[1][2] * z,
    m[2][0] * x + m[2][1] * y + m[2][2] * z,
  ];
}

export function galacticToEquatorial(x, y, z) {
  const m = GALACTIC_TO_J2000;
  const ex = m[0][0] * x + m[0][1] * y + m[0][2] * z;
  const ey = m[1][0] * x + m[1][1] * y + m[1][2] * z;
  const ez = m[2][0] * x + m[2][1] * y + m[2][2] * z;
  const r = Math.hypot(ex, ey, ez) || 1;
  const ra = ((Math.atan2(ey, ex) * RAD2DEG) % 360 + 360) % 360;
  const dec = Math.asin(Math.max(-1, Math.min(1, ez / r))) * RAD2DEG;
  return [ra, dec];
}

export function equatorialAngles(x, y, z) {
  const yEq = Math.cos(OBLIQUITY) * y - Math.sin(OBLIQUITY) * z;
  const zEq = Math.sin(OBLIQUITY) * y + Math.cos(OBLIQUITY) * z;
  const r = Math.hypot(x, yEq, zEq) || 1;
  const ra = ((Math.atan2(yEq, x) * RAD2DEG) % 360 + 360) % 360;
  const dec = Math.asin(Math.max(-1, Math.min(1, zEq / r))) * RAD2DEG;
  return [ra, dec];
}

export function gmstDegrees(jd) {
  const centuries = (jd - 2451545.0) / 36525.0;
  const theta =
    280.46061837 +
    360.98564736629 * (jd - 2451545.0) +
    0.000387933 * centuries * centuries -
    (centuries ** 3) / 38710000.0;
  return ((theta % 360) + 360) % 360;
}

export function horizontalAngles(raDeg, decDeg, jd, latDeg, lonDeg) {
  const lst = gmstDegrees(jd) + lonDeg;
  const ha = ((((lst - raDeg) % 360) + 360) % 360) * DEG2RAD;
  const dec = decDeg * DEG2RAD;
  const lat = latDeg * DEG2RAD;
  const altitude = Math.asin(
    Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha)
  );
  const azimuth = Math.atan2(
    -Math.sin(ha) * Math.cos(dec),
    Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(ha)
  );
  return [altitude * RAD2DEG, (((azimuth * RAD2DEG) % 360) + 360) % 360];
}

export function clockLabel(hours) {
  const wrapped = ((hours % 24) + 24) % 24;
  const totalMin = Math.round(wrapped * 60) % (24 * 60);
  const h = String(Math.floor(totalMin / 60)).padStart(2, "0");
  const m = String(totalMin % 60).padStart(2, "0");
  return `${h}:${m} UTC`;
}

export function riseSetFor(raDeg, decDeg, midnightUtcMs, latDeg, lonDeg, isSun = false) {
  const jd0 = julianDateFromMs(midnightUtcMs);
  const horizon = -0.833;
  let rise = null;
  let setTime = null;
  let transitHour = 0;
  let transitAlt = -90;
  let prev = null;

  for (let step = 0; step <= 24 * 60; step += 5) {
    const hour = step / 60;
    const [altitude, azimuth] = horizontalAngles(raDeg, decDeg, jd0 + hour / 24, latDeg, lonDeg);
    if (altitude > transitAlt) {
      transitAlt = altitude;
      transitHour = hour;
    }
    if (prev && prev[1] < horizon && altitude >= horizon) {
      const frac = (horizon - prev[1]) / Math.max(1e-9, altitude - prev[1]);
      rise = prev[0] + (hour - prev[0]) * frac;
    }
    if (prev && prev[1] >= horizon && altitude < horizon) {
      const frac = (prev[1] - horizon) / Math.max(1e-9, prev[1] - altitude);
      setTime = prev[0] + (hour - prev[0]) * frac;
    }
    prev = [hour, altitude, azimuth];
  }

  let status;
  let riseLabel;
  let setLabel;
  if (rise === null && setTime === null) {
    if (transitAlt >= horizon) {
      status = isSun ? "Midnight sun · above horizon 24h" : "Circumpolar · above the horizon all day";
      riseLabel = setLabel = "Circumpolar";
    } else {
      status = isSun ? "Polar night · below horizon" : "Below the horizon all day";
      riseLabel = setLabel = "Not visible";
    }
  } else {
    riseLabel = rise !== null ? clockLabel(rise) : "Already risen";
    setLabel = setTime !== null ? clockLabel(setTime) : "Stays up";
    if (isSun) {
      status = transitAlt > horizon ? "Above horizon today" : "Briefly above horizon";
    } else {
      status = transitAlt > horizon ? "Visible tonight" : "Briefly visible";
    }
  }

  return {
    rise: riseLabel,
    set: setLabel,
    transit: clockLabel(transitHour),
    transitAltitude: Number(transitAlt.toFixed(1)),
    status,
  };
}

export function attachObserving(payload, lat, lon) {
  const positions = payload.positions || [];
  const earth = positions.find((p) => p.id === "earth");
  if (!earth) return;
  const epochMs = parseIsoUtcMs(payload.epoch);
  const d = new Date(epochMs);
  const midnightMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0);
  const jdNow = julianDateFromMs(epochMs);

  for (const record of positions) {
    if (record.id === "earth") continue;
    const gx = record.id === "sun" ? -earth.x : record.x - earth.x;
    const gy = record.id === "sun" ? -earth.y : record.y - earth.y;
    const gz = record.id === "sun" ? -earth.z : record.z - earth.z;
    const [ra, dec] = equatorialAngles(gx, gy, gz);
    const [altitude, azimuth] = horizontalAngles(ra, dec, jdNow, lat, lon);
    record.observing = {
      ra: Number(ra.toFixed(4)),
      dec: Number(dec.toFixed(4)),
      altitude: Number(altitude.toFixed(2)),
      azimuth: Number(azimuth.toFixed(2)),
      ...riseSetFor(ra, dec, midnightMs, lat, lon, record.id === "sun"),
    };
  }
  payload.observer = {
    latitude: Number(lat.toFixed(4)),
    longitude: Number(lon.toFixed(4)),
    timezone: "UTC",
  };
}

export function solveKepler(meanAnomaly, e) {
  const twoPi = 2 * Math.PI;
  const m = (((meanAnomaly + Math.PI) % twoPi) + twoPi) % twoPi - Math.PI;
  let E = e < 0.8 ? m : Math.sign(m || 1) * Math.PI;
  for (let i = 0; i < 20; i++) {
    const delta = (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
    E -= delta;
    if (Math.abs(delta) < 1e-13) break;
  }
  return E;
}

export function orbitalPlaneXyz(a, e, incDeg, nodeDeg, argDeg, E) {
  const inc = incDeg * DEG2RAD;
  const node = nodeDeg * DEG2RAD;
  const arg = argDeg * DEG2RAD;
  const xOrb = a * (Math.cos(E) - e);
  const yOrb = a * Math.sqrt(Math.max(0, 1 - e * e)) * Math.sin(E);
  const cw = Math.cos(arg);
  const sw = Math.sin(arg);
  const ci = Math.cos(inc);
  const si = Math.sin(inc);
  const cn = Math.cos(node);
  const sn = Math.sin(node);
  return [
    (cw * cn - sw * sn * ci) * xOrb + (-sw * cn - cw * sn * ci) * yOrb,
    (cw * sn + sw * cn * ci) * xOrb + (-sw * sn + cw * cn * ci) * yOrb,
    sw * si * xOrb + cw * si * yOrb,
  ];
}

export function rotateOrbitalPlane(a, e, incDeg, nodeDeg, argDeg, meanAnomalyDeg) {
  const E = solveKepler(meanAnomalyDeg * DEG2RAD, e);
  return orbitalPlaneXyz(a, e, incDeg, nodeDeg, argDeg, E);
}

export function planetPosition(key, jd, orbitData) {
  const base = orbitData.planets[key];
  const rates = base.rates;
  const c = (jd - 2451545.0) / 36525.0;
  const a = base.a + rates.a * c;
  const e = base.e + rates.e * c;
  const i = base.i + rates.i * c;
  const L = base.L + rates.L * c;
  const peri = base.peri + rates.peri * c;
  const node = base.node + rates.node * c;
  return rotateOrbitalPlane(a, e, i, node, peri - node, L - peri);
}

export function moonRelativePosition(jd, orbitData) {
  const m = orbitData.moon;
  const days = jd - 2451545.0;
  const lon = m.mean_longitude_deg + m.mean_longitude_rate_deg_day * days;
  const peri = m.longitude_perihelion_deg + m.longitude_perihelion_rate_deg_day * days;
  const node = m.ascending_node_deg + m.ascending_node_rate_deg_day * days;
  return rotateOrbitalPlane(m.a_au, m.e, m.i_deg, node, peri - node, lon - peri);
}

export function smallBodyPosition(elements, jd) {
  const days = jd - elements.epoch_jd_tdb;
  const meanMotion = (0.01720209895 / (elements.a_au ** 1.5)) * RAD2DEG;
  const meanAnomaly = elements.mean_anomaly_deg + meanMotion * days;
  return rotateOrbitalPlane(
    elements.a_au,
    elements.e,
    elements.i_deg,
    elements.node_deg,
    elements.argument_perihelion_deg,
    meanAnomaly
  );
}

function vectorRecord(id, xyz, method) {
  const [x, y, z] = xyz;
  return {
    id,
    x,
    y,
    z,
    distanceAu: Math.hypot(x, y, z),
    method,
    status: "modelled",
  };
}

export function positionsFor(epochIso, metadata) {
  const utcMs = parseIsoUtcMs(epochIso);
  const year = new Date(utcMs).getUTCFullYear();
  if (year < 1800 || year > 2050) {
    throw new Error("The local planet model is fitted for dates from 1800 through 2050. Choose a date in that range.");
  }
  const jd = julianDateFromMs(utcMs);
  const orbitData = metadata.orbitalElements;
  const emb = planetPosition("earth_moon_barycenter", jd, orbitData);
  const moonRel = moonRelativePosition(jd, orbitData);
  const frac = 0.0121505856;
  const earth = [
    emb[0] - frac * moonRel[0],
    emb[1] - frac * moonRel[1],
    emb[2] - frac * moonRel[2],
  ];
  const moon = [
    emb[0] + (1 - frac) * moonRel[0],
    emb[1] + (1 - frac) * moonRel[1],
    emb[2] + (1 - frac) * moonRel[2],
  ];
  const positions = [vectorRecord("sun", [0, 0, 0], "heliocentric origin")];
  for (const body of metadata.bodies) {
    const id = body.id;
    if (id === "sun" || id === "moon") continue;
    if (id === "earth") {
      positions.push(vectorRecord("earth", earth, "JPL Earth-Moon barycenter elements with local lunar correction"));
    } else if (orbitData.planets[id]) {
      positions.push(vectorRecord(id, planetPosition(id, jd, orbitData), "JPL approximate planetary elements; Keplerian model"));
    } else if (orbitData.small_bodies[id]) {
      positions.push(vectorRecord(id, smallBodyPosition(orbitData.small_bodies[id], jd), "JPL SBDB osculating elements; two-body propagation"));
    }
  }
  positions.push(vectorRecord("moon", moon, "simplified local lunar mean orbit"));
  return {
    epoch: formatUtcDateTime(utcMs),
    source: "Local parameter files",
    model: "Keplerian approximation",
    validRange: "1800-2050",
    parameterSnapshot: orbitData.position_model.planet_source,
    parameterSnapshotDate: orbitData.snapshot_date,
    calculatedAt: new Date().toISOString(),
    positions,
    errors: [],
  };
}

export async function spicePositionsFor(epochIso, metadata, spkReader) {
  const utcMs = parseIsoUtcMs(epochIso);
  const year = new Date(utcMs).getUTCFullYear();
  if (year < 1850 || year > 2150) {
    throw new Error("The local DE430 kernel covers dates from 1850 through 2150.");
  }
  const positions = [vectorRecord("sun", [0, 0, 0], "DE430 heliocentric origin")];
  const entries = Object.entries(metadata.spiceTargets);
  const vecs = await Promise.all(
    entries.map(([, target]) => spkReader.bodyEclipticAuFromSun(target, utcMs))
  );
  entries.forEach(([id], idx) => {
    positions.push(vectorRecord(id, vecs[idx], "JPL DE430 SPICE kernel; geometric J2000 vector from Sun"));
  });
  const jd = julianDateFromMs(utcMs);
  for (const [id, elements] of Object.entries(metadata.orbitalElements.small_bodies)) {
    if (metadata.spiceTargets[id]) continue;
    positions.push(
      vectorRecord(id, smallBodyPosition(elements, jd), "OpenSpace & JPL SBDB osculating elements; local two-body fallback")
    );
  }
  return {
    epoch: formatUtcDateTime(utcMs),
    source: "Bundled OpenSpace DE430 SPK binary kernel",
    model: "JPL DE430 SPICE ephemeris with two-body small-body fallback",
    validRange: "1850-2150",
    parameterSnapshot: "DE430 planetary ephemeris kernel",
    parameterSnapshotDate: "DE430",
    calculatedAt: new Date().toISOString(),
    positions,
    errors: [],
  };
}

export function orbitPathsFor(epochIso, samples = 180, metadata) {
  const utcMs = parseIsoUtcMs(epochIso);
  const jd = julianDateFromMs(utcMs);
  const c = (jd - 2451545.0) / 36525.0;
  const orbitData = metadata.orbitalElements;
  const paths = [];

  for (const [id, base] of Object.entries(orbitData.planets)) {
    if (id === "earth_moon_barycenter") continue;
    const r = base.rates;
    const a = base.a + r.a * c;
    const e = base.e + r.e * c;
    const i = base.i + r.i * c;
    const L = base.L + r.L * c;
    const peri = base.peri + r.peri * c;
    const node = base.node + r.node * c;
    const curAnom = L - peri;
    const pts = [];
    for (let k = 0; k <= samples; k++) {
      pts.push(rotateOrbitalPlane(a, e, i, node, peri - node, curAnom + (360 * k) / samples));
    }
    paths.push({ id, points: pts, source: "JPL approximate osculating elements" });
  }

  const eb = orbitData.planets.earth_moon_barycenter;
  const er = eb.rates;
  const ea = eb.a + er.a * c;
  const ee = eb.e + er.e * c;
  const ei = eb.i + er.i * c;
  const eL = eb.L + er.L * c;
  const ePeri = eb.peri + er.peri * c;
  const eNode = eb.node + er.node * c;
  const eAnom = eL - ePeri;
  const earthPts = [];
  for (let k = 0; k <= samples; k++) {
    earthPts.push(rotateOrbitalPlane(ea, ee, ei, eNode, ePeri - eNode, eAnom + (360 * k) / samples));
  }
  paths.push({ id: "earth", points: earthPts, source: "JPL approximate Earth-Moon barycenter elements" });

  for (const [id, el] of Object.entries(orbitData.small_bodies)) {
    const startE = solveKepler(el.mean_anomaly_deg * DEG2RAD, el.e);
    const pts = [];
    for (let k = 0; k <= samples; k++) {
      pts.push(orbitalPlaneXyz(el.a_au, el.e, el.i_deg, el.node_deg, el.argument_perihelion_deg, startE + (2 * Math.PI * k) / samples));
    }
    paths.push({ id, points: pts, source: "JPL SBDB osculating elements" });
  }

  const moon = orbitData.moon;
  const days = jd - 2451545.0;
  const mLon = moon.mean_longitude_deg + moon.mean_longitude_rate_deg_day * days;
  const mPeri = moon.longitude_perihelion_deg + moon.longitude_perihelion_rate_deg_day * days;
  const mNode = moon.ascending_node_deg + moon.ascending_node_rate_deg_day * days;
  const mAnom = mLon - mPeri;
  const earthNow = planetPosition("earth_moon_barycenter", jd, orbitData);
  const moonPts = [];
  for (let k = 0; k <= samples; k++) {
    const rel = rotateOrbitalPlane(moon.a_au, moon.e, moon.i_deg, mNode, mPeri - mNode, mAnom + (360 * k) / samples);
    moonPts.push([earthNow[0] + rel[0], earthNow[1] + rel[1], earthNow[2] + rel[2]]);
  }
  paths.push({ id: "moon", points: moonPts, source: "Simplified local lunar mean orbit" });

  return {
    epoch: new Date(utcMs).toISOString(),
    units: "AU",
    model: "Keplerian osculating orbit paths",
    samples,
    paths,
  };
}

function singleKeplerPosition(id, jd, orbitData) {
  if (id === "sun") return [[0, 0, 0], "heliocentric origin"];
  if (id === "earth" || id === "moon") {
    const emb = planetPosition("earth_moon_barycenter", jd, orbitData);
    const rel = moonRelativePosition(jd, orbitData);
    const frac = 0.0121505856;
    if (id === "earth") {
      return [
        [emb[0] - frac * rel[0], emb[1] - frac * rel[1], emb[2] - frac * rel[2]],
        "JPL Earth-Moon barycenter elements with local lunar correction",
      ];
    }
    return [
      [emb[0] + (1 - frac) * rel[0], emb[1] + (1 - frac) * rel[1], emb[2] + (1 - frac) * rel[2]],
      "simplified local lunar mean orbit",
    ];
  }
  if (orbitData.planets[id]) return [planetPosition(id, jd, orbitData), "JPL approximate planetary elements; Keplerian model"];
  if (orbitData.small_bodies[id]) return [smallBodyPosition(orbitData.small_bodies[id], jd), "JPL SBDB osculating elements; two-body propagation"];
  return null;
}

export async function trajectoryFor(epochIso, objectId, model, days = 365, samples = 120, metadata, spkReader = null) {
  if (!metadata.bodies.some((b) => b.id === objectId)) {
    throw new Error("Unknown Solar System object.");
  }
  const endMs = parseIsoUtcMs(epochIso);
  const clampedDays = Math.min(3650, Math.max(1, Math.trunc(days)));
  const cap = (objectId === "moon" || objectId === "mercury") && clampedDays >= 90 ? 480 : 240;
  const count = Math.min(cap, Math.max(24, Math.trunc(samples)));
  const useSpice = model === "spice" && Boolean(spkReader);
  const minYear = useSpice ? 1850 : 1800;
  const maxYear = useSpice ? 2150 : 2050;
  const minMs = Date.UTC(minYear, 0, 1, 0, 0, 0);
  const maxMs = Date.UTC(maxYear, 11, 31, 23, 59, 0);
  if (endMs < minMs || endMs > maxMs) {
    throw new Error(`The selected model covers dates from ${minYear} through ${maxYear}.`);
  }
  const startMs = Math.max(minMs, endMs - clampedDays * 86400000);
  const spanMs = endMs - startMs;
  if (spanMs <= 0) {
    throw new Error("Not enough date range inside the active model span.");
  }

  let track = [];
  let source = "";
  if (useSpice && metadata.spiceTargets[objectId]) {
    const target = metadata.spiceTargets[objectId];
    const times = Array.from({ length: count + 1 }, (_, i) => startMs + spanMs * (i / count));
    track = await Promise.all(times.map((t) => spkReader.bodyEclipticAuFromSun(target, t)));
    source = "JPL DE430 SPICE kernel; geometric J2000 vector from Sun";
  } else if (useSpice && objectId === "sun") {
    track = [[0, 0, 0], [0, 0, 0]];
    source = "DE430 heliocentric origin";
  } else {
    for (let i = 0; i <= count; i++) {
      const tMs = startMs + spanMs * (i / count);
      const res = singleKeplerPosition(objectId, julianDateFromMs(tMs), metadata.orbitalElements);
      if (res) {
        track.push(res[0]);
        source = res[1];
      }
    }
  }
  return {
    id: objectId,
    epoch: new Date(endMs).toISOString(),
    days: clampedDays,
    units: "AU",
    model: useSpice ? "spice" : "kepler",
    source,
    points: track,
  };
}
