// The monsters' skulls, for the trophies in the lobby (lobby/trophies.js): smooth shapes melted together (a distance
// field) and covered with a skin of triangles (surface nets, as gore/heart.js), teeth set in afterwards. One for every
// monster, by its number (baboon/monsters.js); +z is where it looks, it stands on y = 0, written in millimetres.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const both = (list) => list.flatMap((s) => [s, { ...s, a: [-s.a[0], s.a[1], s.a[2]], b: [-s.b[0], s.b[1], s.b[2]] }]);
const rod = (a, b, ra, rb, k = 8) => ({ a, b, ra, rb, k });
const ball = (a, r, k) => rod(a, a, r, r, k);
// solid: melted together in order (k: how softly, mm); hole: cut out; teeth: [x, z, length, thickness, lean] (upper: down from y)
const SKULLS = [
  {   // Bonegrin: a heavy brow, a long muzzle, big fangs
    solid: [ball([0, 92, -34], 50, 1), ball([0, 100, -58], 42, 20), ...both([rod([8, 104, 14], [38, 98, 4], 13, 11, 10)]), rod([0, 80, 8], [0, 62, 88], 33, 21, 16), ...both([rod([18, 66, 40], [15, 55, 88], 14, 12, 10), rod([44, 92, 2], [50, 66, 0], 9, 9, 8), rod([50, 66, 0], [33, 58, 36], 9, 10, 9), rod([50, 66, 0], [47, 72, -40], 8, 9, 10)]), rod([0, 128, -8], [0, 130, -66], 7, 9, 12),
      ...both([rod([46, 58, -28], [44, 24, -14], 11, 11, 6), rod([44, 24, -14], [15, 13, 72], 12, 12, 10)]), rod([-14, 13, 74], [14, 13, 74], 12, 12, 8)],
    hole: [...both([ball([24, 86, 25], 15.5), rod([24, 86, 25], [15, 82, 4], 14, 7), rod([40, 78, -18], [42, 86, -6], 8, 7)]), rod([-4, 72, 104], [-6, 70, 78], 8, 5), rod([4, 72, 104], [6, 70, 78], 8, 5)],
    up: { y: 48, list: [[5, 101, 13, 5.5], [15, 97, 15, 5.5], [22, 84, 40, 8], [26, 68, 13, 6.5], [28, 55, 12, 7], [30, 41, 11, 7.5]] }, down: { y: 21, list: [[5, 83, 12, 5], [13, 80, 27, 6.5], [21, 62, 11, 6], [26, 47, 10, 6.5], [32, 32, 10, 7]] },
  },
  {   // Gravetail: long and low, a snout full of needles, horns swept back
    solid: [ball([0, 74, -44], 37, 1), rod([0, 78, -20], [0, 52, 124], 27, 11, 14), ...both([rod([14, 86, -2], [30, 80, -24], 10, 11, 9), rod([15, 54, 10], [8, 45, 122], 13, 8, 9), rod([38, 74, -26], [30, 50, 14], 7, 8, 8), rod([22, 100, -44], [40, 132, -84], 11, 7, 12), rod([40, 132, -84], [46, 142, -120], 7, 2.5, 5)]), rod([0, 104, -30], [0, 122, -62], 7, 3, 9), rod([0, 98, -8], [0, 111, -30], 6, 3, 8), rod([0, 98, -62], [0, 116, -92], 7, 3, 9),
      ...both([rod([33, 52, -44], [30, 20, -26], 10, 9, 6), rod([30, 20, -26], [8, 12, 108], 10, 8, 10)]), rod([-6, 12, 110], [6, 12, 110], 8, 8, 6)],
    hole: [...both([rod([26, 70, 4], [18, 72, 12], 11, 10), rod([18, 72, 12], [12, 70, -8], 10, 6), rod([31, 62, -30], [32, 70, -14], 7, 6)]), rod([-5, 58, 128], [-4, 60, 106], 4.5, 3), rod([5, 58, 128], [4, 60, 106], 4.5, 3)],
    up: { y: 38, list: [[4, 130, 17, 4], [9, 122, 24, 4.6], [11, 110, 13, 4], [13, 97, 20, 4.4], [15, 84, 12, 4.2], [17, 71, 18, 4.6], [20, 57, 11, 4.4], [22, 43, 14, 4.8], [24, 29, 9, 4.8]] }, down: { y: 18, list: [[4, 116, 17, 4], [9, 104, 11, 4], [11, 91, 17, 4.2], [14, 78, 11, 4], [17, 64, 14, 4.4], [20, 50, 10, 4.4], [23, 36, 11, 4.6]] },
  },
];
const smin = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };
function dist(s, x, y, z) {
  const px = x - s.a[0], py = y - s.a[1], pz = z - s.a[2], bx = s.b[0] - s.a[0], by = s.b[1] - s.a[1], bz = s.b[2] - s.a[2], l = bx * bx + by * by + bz * bz;
  const h = l ? Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / l)) : 0;
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (s.ra + (s.rb - s.ra) * h);
}
const made = new Map();
// corners carry a colour: bone, browner in its hollows and at its foot
export function skullGeometry(nr) {
  if (made.has(nr)) return made.get(nr);
  const S = SKULLS[nr] ?? SKULLS[0], cell = 7, all = S.solid;
  const lo = [0, 1, 2].map((k) => Math.min(...all.map((s) => Math.min(s.a[k] - s.ra, s.b[k] - s.rb))) - 9), hi = [0, 1, 2].map((k) => Math.max(...all.map((s) => Math.max(s.a[k] + s.ra, s.b[k] + s.rb))) + 9);
  const [nx, ny, nz] = lo.map((v, k) => Math.ceil((hi[k] - v) / cell) + 1), at = (x, y, z) => x + nx * (y + ny * z), F = new Float32Array(nx * ny * nz);
  const hole = (x, y, z) => S.hole.reduce((d, s) => Math.min(d, dist(s, x, y, z)), 1e9);
  const field = (x, y, z) => {
    let d = 1e9;
    for (const s of all) d = d > 1e8 ? dist(s, x, y, z) : smin(d, dist(s, x, y, z), s.k);
    return -smin(-d + 0.8 * Math.sin(x * 0.21 + 2 * Math.sin(y * 0.13)) * Math.sin(y * 0.19 + z * 0.12), hole(x, y, z), 5);
  };
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) F[at(x, y, z)] = field(lo[0] + x * cell, lo[1] + y * cell, lo[2] + z * cell);
  const id = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [], c = new Float32Array(8);
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    let inside = 0;
    for (let i = 0; i < 8; i++) { c[i] = F[at(x + (i & 1), y + ((i >> 1) & 1), z + (i >> 2))]; if (c[i] < 0) inside++; }
    if (!inside || inside === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let i = 0; i < 8; i++) for (const b of [1, 2, 4]) {
      if (i & b || (c[i] < 0) === (c[i | b] < 0)) continue;
      const t = c[i] / (c[i] - c[i | b]);
      sx += (i & 1) + (b === 1 ? t : 0); sy += ((i >> 1) & 1) + (b === 2 ? t : 0); sz += (i >> 2) + (b === 4 ? t : 0); n++;
    }
    id[at(x, y, z)] = pos.length / 3;
    pos.push(lo[0] + (x + sx / n) * cell, lo[1] + (y + sy / n) * cell, lo[2] + (z + sz / n) * cell);
  }
  const quad = (a, b, d, e, flip) => { if (a < 0 || b < 0 || d < 0 || e < 0) return; if (flip) idx.push(a, d, b, a, e, d); else idx.push(a, b, d, a, d, e); };
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const o = F[at(x, y, z)] < 0;
    if (o !== F[at(x + 1, y, z)] < 0) quad(id[at(x, y - 1, z - 1)], id[at(x, y, z - 1)], id[at(x, y, z)], id[at(x, y - 1, z)], !o);
    if (o !== F[at(x, y + 1, z)] < 0) quad(id[at(x - 1, y, z - 1)], id[at(x - 1, y, z)], id[at(x, y, z)], id[at(x, y, z - 1)], !o);
    if (o !== F[at(x, y, z + 1)] < 0) quad(id[at(x - 1, y - 1, z)], id[at(x, y - 1, z)], id[at(x, y, z)], id[at(x - 1, y, z)], !o);
  }
  const n = pos.length / 3, nor = new Float32Array(n * 3), col = new Float32Array(n * 3), k = new THREE.Color(), g = new THREE.Vector3();
  const BONE = new THREE.Color(0xe2d3ae), OLD = new THREE.Color(0x9a7a4c), DEEP = new THREE.Color(0x140c08), smooth = THREE.MathUtils.smoothstep;
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], e = 1.5, f = field(x, y, z);
    g.set(field(x + e, y, z) - f, field(x, y + e, z) - f, field(x, y, z + e) - f).normalize().toArray(nor, i * 3);
    const out = field(x + g.x * 9, y + g.y * 9, z + g.z * 9) / 9;   // (little room in front of it: a hollow)
    const lump = 0.5 + 0.5 * Math.sin(x * 0.17 + 2 * Math.sin(y * 0.11)) * Math.sin(z * 0.14 + y * 0.07);
    k.copy(BONE).lerp(OLD, 0.45 * lump + 0.4 * (1 - smooth(y, 0, 50))).lerp(OLD, 0.7 * (1 - smooth(out, 0.35, 0.95)));
    k.lerp(DEEP, 0.93 * (1 - smooth(hole(x, y, z), -4, 4.5)) * (1 - 0.35 * smooth(out, 0.6, 1)));
    k.toArray(col, i * 3);
  }
  const G0 = new THREE.BufferGeometry();
  G0.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pos), 3)); G0.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); G0.setAttribute('color', new THREE.BufferAttribute(col, 3)); G0.setIndex(idx);
  const parts = [G0.toNonIndexed()], ROOT = new THREE.Color(0xa8854c), TIP = new THREE.Color(0xf2e8c8);
  for (const [row, s] of [[S.up, -1], [S.down, 1]]) for (const [x, z, len, r] of row.list) for (const m of [-1, 1]) {
    const t = new THREE.ConeGeometry(r, len + 9, 9, 5).translate(0, (len + 9) / 2 - 9, 0), p = t.attributes.position, q = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const h = Math.max(0, p.getY(i) / len); p.setZ(i, p.getZ(i) - 0.16 * len * h * h); k.copy(ROOT).lerp(TIP, smooth(h, 0, 0.55)).toArray(q, i * 3); }
    t.setAttribute('color', new THREE.BufferAttribute(q, 3)); t.deleteAttribute('uv');
    if (s < 0) t.rotateZ(Math.PI);
    t.translate(m * x, row.y, z); t.computeVertexNormals();
    parts.push(t.toNonIndexed());
  }
  const geo = mergeGeometries(parts);
  geo.computeBoundingBox();
  geo.translate(0, -geo.boundingBox.min.y, 0).scale(0.001, 0.001, 0.001);
  made.set(nr, geo);
  return geo;
}
