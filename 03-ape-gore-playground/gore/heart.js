// The heart you can take out (organs.js). The body model's heart is cut in two with the rest of the body and hollow
// in the middle; one you hold in your hand has to be whole. So it is built here, once, at load: chambers and vessels
// as smooth shapes melted together (a distance field), then covered with a skin of triangles (surface nets). The
// coronary arteries lie on it as curves: how far each corner is from the nearest one goes along to the shader, which
// draws them thin and sharp, with fat round them.
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z).multiplyScalar(0.001);   // (written in mm)
// x: to the body's left, y: up, z: to the chest
const CHAMBERS = [   // from, to, radius at each, how softly it melts in (mm)
  [V(2, 12, -3), V(22, -30, 13), 29, 11, 0],       // left ventricle, down to the apex
  [V(-13, 9, 8), V(11, -21, 17), 22, 10, 7],       // right ventricle, in front
  [V(-27, 15, -5), V(-25, 5, -7), 16, 15, 6],      // right atrium
  [V(10, 19, -20), V(-6, 20, -19), 17, 15, 6],     // left atrium, behind
  [V(-19, 25, 9), V(-13, 27, 14), 8, 6, 4],        // their ears
  [V(21, 23, 2), V(24, 18, 8), 8, 5, 4],
];
// vessels: a path, radius, colour; cut off at the end, and hollow there
const TUBES = [
  { path: [V(-2, 16, 0), V(-6, 38, 1), V(-1, 51, -5), V(9, 51, -15), V(14, 40, -23)], r: 9, col: 0xd79a86 },   // aorta
  { path: [V(2, 46, -9), V(-1, 73, -8)], r: 4, col: 0xd79a86 }, { path: [V(7, 47, -14), V(11, 70, -15)], r: 3.8, col: 0xd79a86 },   // to the head and arms
  { path: [V(-3, 14, 15), V(5, 33, 13), V(17, 41, 3), V(30, 43, -6)], r: 8, col: 0xa8707c },                   // to the lungs
  { path: [V(-27, 18, -5), V(-26, 38, -6), V(-24, 56, -7)], r: 6.6, col: 0x6e4458 },                             // vein from above
  { path: [V(-24, 4, -10), V(-23, -20, -15)], r: 6.6, col: 0x6e4458 },                                           // and from below
  { path: [V(14, 20, -26), V(29, 23, -35)], r: 4.4, col: 0xb06a6e }, { path: [V(-6, 20, -26), V(-19, 24, -36)], r: 4.4, col: 0xb06a6e },   // from the lungs
];
const ARTERIES = [   // pulled onto the surface below; the first point of a branch lies on another one
  [V(1, 16, 26), V(6, 4, 28), V(12, -9, 27), V(18, -22, 25), V(24, -34, 20)],      // down the front
  [V(6, 4, 28), V(17, 2, 24), V(28, -7, 15)], [V(12, -9, 27), V(22, -13, 22), V(30, -20, 12)], [V(8, 0, 28), V(0, -8, 28), V(-3, -16, 24)],
  [V(1, 16, 26), V(18, 17, 16), V(31, 10, 0), V(24, 4, -20), V(12, -8, -24)],      // round the left
  [V(-6, 20, 24), V(-22, 12, 18), V(-34, 2, 5), V(-28, -4, -12), V(-10, -4, -24)],   // round the right
  [V(-30, 0, 12), V(-16, -14, 20), V(0, -24, 20)], [V(-10, -4, -24), V(4, -18, -16), V(17, -32, 0)],
];
const smooth = THREE.MathUtils.smoothstep;
const smin = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };

const _pa = new THREE.Vector3(), _ba = new THREE.Vector3();
function cone(p, a, b, ra, rb) {   // a capsule with another radius at each end
  _pa.subVectors(p, a); _ba.subVectors(b, a);
  const h = Math.min(1, Math.max(0, _pa.dot(_ba) / _ba.lengthSq()));
  return _pa.addScaledVector(_ba, -h).length() - (ra + (rb - ra) * h);
}
const tubes = TUBES.map((t) => {
  const pts = new THREE.CatmullRomCurve3(t.path).getPoints(t.path.length > 2 ? 9 : 1), end = pts.at(-1), dir = end.clone().sub(pts.at(-2)).normalize();
  return { pts, r: t.r * 0.001, col: new THREE.Color(t.col), end, dir, deep: end.clone().addScaledVector(dir, -0.014), out: end.clone().addScaledVector(dir, 0.012) };
});
// distance to the surface; which: filled with the tube it is on and how deep in a hole it is
function field(p, which) {
  let d = Infinity, hole = Infinity, tube = null, td = Infinity;
  for (const [a, b, ra, rb, k] of CHAMBERS) { const c = cone(p, a, b, ra * 0.001, rb * 0.001); d = k ? smin(d, c, k * 0.001) : c; }
  d += 0.0009 * Math.sin(p.x * 210 + 2 * Math.sin(p.y * 130)) * Math.sin(p.y * 190 + p.z * 120);   // not quite even
  const body = d;
  for (const t of tubes) {
    let c = Infinity;
    for (let i = 0; i < t.pts.length - 1; i++) c = Math.min(c, cone(p, t.pts[i], t.pts[i + 1], t.r, t.r));
    if (c > 0.03) { d = Math.min(d, c); continue; }
    // torn off, not sawn off
    const a = Math.atan2(p.y - t.end.y + (p.x - t.end.x) * 0.7, p.z - t.end.z), past = _pa.subVectors(p, t.end).dot(t.dir) + 0.0016 * Math.sin(a * 3 + t.r * 900) + 0.0011 * Math.sin(a * 7);
    c = Math.max(c, past);
    if (c < td) { td = c; tube = t; }
    d = smin(d, c, 0.005);
    hole = Math.min(hole, cone(p, t.deep, t.out, t.r * 0.45, t.r * 0.72));
  }
  if (which) { which.tube = td < body - 0.001 ? tube : null; which.near = td - body; which.hole = hole; }
  return Math.max(d, -hole);
}

const CELL = 0.0029;
let made = null;
// Built round its own middle, then put at `spot` in the body model's frame (as all the organs are), `size` as big.
// aCor: m to the nearest artery; colours in the corners.
export function heartGeometry(spot, size) {
  if (made) return made;
  const min = V(-48, -48, -46), nx = 32, ny = 45, nz = 30, at = (x, y, z) => x + nx * (y + ny * z), p = new THREE.Vector3(), F = new Float32Array(nx * ny * nz);
  // a block of cells at a time: far from the surface one value will do
  const B = 5, far = CELL * B * 0.87 + 0.004;
  for (let z0 = 0; z0 < nz; z0 += B) for (let y0 = 0; y0 < ny; y0 += B) for (let x0 = 0; x0 < nx; x0 += B) {
    const mid = field(p.set(x0 + B / 2 - 0.5, y0 + B / 2 - 0.5, z0 + B / 2 - 0.5).multiplyScalar(CELL).add(min)), skip = Math.abs(mid) > far;
    for (let z = z0; z < Math.min(nz, z0 + B); z++) for (let y = y0; y < Math.min(ny, y0 + B); y++) for (let x = x0; x < Math.min(nx, x0 + B); x++) F[at(x, y, z)] = skip ? mid : field(p.set(x, y, z).multiplyScalar(CELL).add(min));
  }
  // surface nets: one corner in every cell the surface goes through, one square across every edge it crosses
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
    pos.push((x + sx / n) * CELL + min.x, (y + sy / n) * CELL + min.y, (z + sz / n) * CELL + min.z);
  }
  const quad = (a, b, d, e, flip) => { if (a < 0 || b < 0 || d < 0 || e < 0) return; if (flip) idx.push(a, d, b, a, e, d); else idx.push(a, b, d, a, d, e); };
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const o = F[at(x, y, z)] < 0;
    if (o !== F[at(x + 1, y, z)] < 0) quad(id[at(x, y - 1, z - 1)], id[at(x, y, z - 1)], id[at(x, y, z)], id[at(x, y - 1, z)], !o);
    if (o !== F[at(x, y + 1, z)] < 0) quad(id[at(x - 1, y, z - 1)], id[at(x - 1, y, z)], id[at(x, y, z)], id[at(x, y, z - 1)], !o);
    if (o !== F[at(x, y, z + 1)] < 0) quad(id[at(x - 1, y - 1, z)], id[at(x, y - 1, z)], id[at(x, y, z)], id[at(x - 1, y, z)], !o);
  }
  // the arteries, pulled onto the surface
  const grad = (q, out) => { const e = 0.0006, f = field(q); const gx = field(_g.copy(q).setX(q.x + e)) - f, gy = field(_g.copy(q).setY(q.y + e)) - f, gz = field(_g.copy(q).setZ(q.z + e)) - f; return out.set(gx, gy, gz).normalize(); }, _g = new THREE.Vector3(), g = new THREE.Vector3();
  const lines = ARTERIES.map((a, li) => new THREE.CatmullRomCurve3(a).getPoints(16).map((q, i, all) => {
    q.x += 0.0012 * Math.sin(i * 1.7 + li * 2); q.y += 0.0012 * Math.cos(i * 1.3 + li);
    for (let k = 0; k < 5; k++) q.addScaledVector(grad(q, g), -field(q));
    return { q, w: 1 - 0.55 * (i / (all.length - 1)) };
  }));
  const n = pos.length / 3, nor = new Float32Array(n * 3), col = new Float32Array(n * 3), cor = new Float32Array(n), which = {};
  const MUSCLE = new THREE.Color(0x8c1a1e), DEEP = new THREE.Color(0x5c0d16), ATRIUM = new THREE.Color(0x9c3a3c), FAT = new THREE.Color(0xdba863), HOLE = new THREE.Color(0x2c0308), RIM = new THREE.Color(0xe6c4b0), k0 = new THREE.Color();
  const seg = new THREE.Line3(), near = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    p.fromArray(pos, i * 3);
    field(p, which);
    grad(p, g).toArray(nor, i * 3);
    let best = 1;
    for (const L of lines) for (let k = 0; k < L.length - 1; k++) {
      const a = L[k], b = L[k + 1];
      if (a.q.distanceToSquared(p) > 0.0004) continue;
      seg.start = a.q; seg.end = b.q;
      best = Math.min(best, seg.closestPointToPoint(p, true, near).distanceTo(p) / a.w);
    }
    cor[i] = best;
    const lump = 0.5 + 0.5 * Math.sin(p.x * 260 + 3 * Math.sin(p.y * 170)) * Math.sin(p.z * 230 + p.y * 90);
    if (which.tube) k0.copy(which.tube.col).lerp(FAT, 0.55 * smooth(which.near, -0.006, 0) * lump);
    else {
      k0.copy(MUSCLE).lerp(DEEP, 0.5 * lump * smooth(-p.y, -0.01, 0.03)).lerp(ATRIUM, smooth(p.y, 0.006, 0.02));
      // fat in the groove between the upper and lower chambers and along the arteries
      const groove = 1 - smooth(Math.abs(p.y - 0.009 - 0.15 * p.x), 0.003, 0.009);
      k0.lerp(FAT, Math.min(0.85, Math.max(groove * (0.35 + 0.6 * lump), (1 - smooth(best, 0.002, 0.0055)) * (0.35 + 0.5 * lump))));
    }
    if (which.hole < 0.0009) k0.copy(which.hole < 0.0002 ? HOLE : RIM);
    k0.toArray(col, i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aCor', new THREE.BufferAttribute(cor, 1));
  geo.setIndex(idx);
  geo.userData.shared = true;   // (every heart uses it: never disposed)
  geo.scale(size, size, size); geo.translate(spot.x, spot.y, spot.z);
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  // spouts: where the blood comes out, the aorta's branches and the vessel to the lungs
  const spouts = [1, 2, 3].map((i) => ({ at: tubes[i].end.clone().multiplyScalar(size).add(spot), dir: tubes[i].dir }));
  return (made = { geo, spot: spot.clone(), size, spouts });
}

// Its look: it contracts in its own shader. uBeat.x: the lower chambers squeezing (0..1), uBeat.y: the upper ones, a
// moment before; uLife: 1 alive, 0 dead (grey and dull)
export function heartMaterial(organWet) {
  const mat = organWet(0xffffff, 0.24), u = { uBeat: { value: new THREE.Vector2() }, uLife: { value: 1 }, uSpot: { value: new THREE.Vector4(0, 0, 0, 1) } };
  if (made) u.uSpot.value.set(made.spot.x, made.spot.y, made.spot.z, made.size);
  mat.vertexColors = true;
  mat.emissive.setHex(0x120203);
  const gore = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    gore(sh, r);
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uBeat; uniform vec4 uSpot; attribute float aCor; varying float vCor; varying vec3 vHeart;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 c = (position - uSpot.xyz) / uSpot.w;
        vHeart = c; vCor = aCor;
        {
          float up = smoothstep(0.006, 0.022, c.y), sq = mix(uBeat.x, uBeat.y, up) * (1.0 - smoothstep(0.03, 0.045, c.y));
          float a = -0.34 * uBeat.x * smoothstep(0.02, -0.04, c.y);   // it wrings itself out
          c.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * c.xz;
          c *= vec3(1.0 - 0.17 * sq, 1.0 - 0.1 * sq, 1.0 - 0.17 * sq);
          transformed = uSpot.xyz + uSpot.w * (c + objectNormal * (0.0012 - 0.003 * sq));
        }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLife; varying float vCor; varying vec3 vHeart; float heartH;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 q = vHeart * 1000.0;
          float w = 1.0 + 0.25 * sin(q.x * 0.31 + q.y * 0.4), art = 1.0 - smoothstep(0.0007, 0.0014, vCor * w);
          float beside = 1.0 - smoothstep(0.0004, 0.0009, abs(vCor * w - 0.0021));   // a vein along each artery
          // muscle fibres winding down to the tip, and hair-thin vessels
          float ang = atan(q.x, q.z), fib = sin(ang * 34.0 + q.y * 0.9 + 1.6 * sin(q.y * 0.35 + ang * 3.0));
          float hair = 1.0 - smoothstep(0.03, 0.16, abs(sin(q.x * 0.42 + 2.2 * sin(q.y * 0.21 + q.z * 0.13)) * sin(q.z * 0.37 + 1.9 * sin(q.x * 0.19 - q.y * 0.17))));
          float low = 1.0 - smoothstep(6.0, 16.0, q.y);
          diffuseColor.rgb *= 1.0 + 0.1 * fib * low;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.006, 0.02), hair * 0.4 * (1.0 - smoothstep(22.0, 34.0, q.y)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.012, 0.05), beside * 0.45);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.018, 0.02), art * 0.92);
          float g = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
          diffuseColor.rgb = mix(vec3(g) * vec3(0.95, 0.72, 0.78), diffuseColor.rgb, 0.25 + 0.75 * uLife);
          heartH = art * 0.0011 + 0.0001 * fib * low + 0.0004 * sin(q.x * 0.23 + 2.0 * sin(q.y * 0.17)) * sin(q.z * 0.26 + 1.7 * sin(q.x * 0.13));
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {   // the arteries and fibres stand out
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px);
          float det = dot(px, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dFdx(heartH) * r1 + dFdy(heartH) * r2));
        }`);
  };
  mat.customProgramCacheKey = () => 'gore-heart';
  mat.userData.u = u;
  return mat;
}
