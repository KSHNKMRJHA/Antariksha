/* The stars as whole columns (engine/atlas_core.py, universe_columns) turned back into the same records, field for
   field and bit for bit, as the JSON answer gives. Used by app.js. */
const TYPES = { f8: Float64Array, f4: Float32Array, i8: BigInt64Array, i4: Int32Array, u2: Uint16Array, u1: Uint8Array };
const LY = 3.26156;      // the number of engine/atlas_core.py

export function readStars(buffer) {
  const size = new DataView(buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  const { columns, count, kinds, named, same, ...payload } = head, c = {};
  for (const [name, type, place] of columns) c[name] = new TYPES[type](buffer, 4 + size + place, count);
  const points = new Array(count);
  for (let i = 0; i < count; i++) {
    const ids = [];
    if (c.hip[i]) ids.push(`HIP ${c.hip[i]}`);
    if (c.hd[i]) ids.push(`HD ${c.hd[i]}`);
    if (c.source_id[i]) ids.push(`Gaia DR4 ${c.source_id[i]}`);
    const p = {
      x: c.x[i], y: c.y[i], z: c.z[i], name: ids[0], identifiers: ids.join(" · "), colorIndex: c.colorIndex[i],
      luminosity: c.luminosity[i], absoluteMagnitude: c.absoluteMagnitude[i], apparentMagnitude: c.apparentMagnitude[i],
      distanceLy: c.distancePc[i] * LY, parallax: c.parallax[i], parallaxError: c.parallaxError[i],
      distanceFrom: c.from_gaia[i] ? "Gaia DR4" : "Hipparcos",
    };
    if (c.temperature[i] === c.temperature[i]) p.temperature = c.temperature[i];      // not a number: not measured
    if (c.radialVelocity[i] === c.radialVelocity[i]) p.radialVelocity = c.radialVelocity[i];
    if (c.kind[i]) p.spectralType = kinds[c.kind[i] - 1];
    if (named[i] !== undefined) p.properName = named[i];
    p.catalogLabel = same.catalogLabel; p.catalogId = same.catalogId; p.unit = same.unit; p.frame = same.frame;
    p.distancePc = c.distancePc[i]; p.ra = c.ra[i]; p.dec = c.dec[i];
    points[i] = p;
  }
  return { ...payload, points };
}
