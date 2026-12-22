// What weapons do to a body: the dummies, torn off parts, the dead (Shady, Dec 22: "add a katana a sword and guns and
// moltovs to the playground and arena").
//   blades: a hard swing takes off what it hits at the nearest joint (hand, forearm, arm, head), a hard one straight
//     down the middle cuts the body in two; a softer one, or one across the chest, opens a gash. Point first, the
//     blade goes in and stays in: it drags the body, comes out of its back, and kills in the heart, throat or head
//   guns: a hole where the bullet goes in, a bigger one with a spray of blood where it comes out; a shotgun from
//     close by takes a limb or the head off
//   fire: the fur chars, a dummy on its spot flails and dies (fire.js says what burns)
// gore/wounds.js counts the damage and the deaths, index.html ripApe takes the parts off (cut: a clean cut).
//
// All wounds on one part are one mesh with one material, so a body full of holes costs a draw or two per part.
// Online, whoever did it sends the wounds ('h', through NET.onStab) and the cuts (NET.onRip); the others draw the
// same ones.
import * as THREE from 'three';

export const CUT = {
  half: 1.3,                                     // x a weapon's sever speed: through the middle of a body
  neck: 0.085, chin: 0.05,                       // m from the neck's cut that still takes the head off, above and below
  shoulder: 0.1,                                 // m from the shoulder's cut, hitting the chest
  again: 0.3,                                    // s out of a part before the same swing cuts it again
  thrust: 1.3, cone: 0.8,                        // m/s point first, and how straight
  pull: 160, stick: 0.02, tear: 0.09,            // N a stuck blade drags a body with, m it lags, m sideways before it tears out
};
const GUN = { pistol: { hole: 0.0095, exit: 0.019, push: 1.1, hurt: 0.75 }, shotgun: { hole: 0.0075, exit: 0.012, push: 0.55, hurt: 0.25, off: 5 } };   // off: pellets in one part that take it off
const ROUND = { torso: 0.13, head: 0.11, upperarm: 0.042, forearm: 0.036, hand: 0.036 };   // m, how the skin curves
const MAX_WOUNDS = 26;                           // drawn on one part; more replace the oldest
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep, rnd = (a, b) => a + Math.random() * (b - a);
const UP = new THREE.Vector3(0, 1, 0);

export function createFlesh(D) {
  const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3(), _n = new THREE.Vector3(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _m = new THREE.Matrix4(), _c = new THREE.Color();
  const now = () => performance.now() / 1000;
  let burning = 0;   // bodies set alight without a fire near them (ignite)

  function* bodies() { for (const b of D.bodies.slice()) if (b.pieces && b.ape && b.obj.position.y > -20) yield b; }
  const joined = (b, p) => b.ape.joints.filter((j) => j.intact && (j.a === p || j.b === p)).map((j) => (j.a === p ? j.b : j.a)).filter((q) => b.pieces.includes(q));

  // ---------- where a line meets a part's skin ----------
  // the part's triangles as they were modelled (a joint bends the skin round it a little: close enough)
  const TRI = new Map();
  function tris(kit) {
    let t = TRI.get(kit);
    if (t) return t;
    const out = [];
    for (const { geo } of kit.meshes) {
      const p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count;
      for (let i = 0; i < n; i++) { const k = ix ? ix.getX(i) : i; out.push(p.getX(k) - kit.center.x, p.getY(k) - kit.center.y, p.getZ(k) - kit.center.z); }
    }
    TRI.set(kit, (t = new Float32Array(out)));
    return t;
  }
  // o, d (unit): in the part's frame. in: the first skin it goes in through; out: the last it comes out of (t, and
  // the skin's normal), or null when it misses
  const H1 = { in: Infinity, out: -Infinity, n: new THREE.Vector3(), nOut: new THREE.Vector3() };
  function through(kit, o, d, max) {
    H1.in = Infinity; H1.out = -Infinity;
    let t0 = 0, t1 = max;
    for (const a of ['x', 'y', 'z']) {
      const mn = kit.box.min[a] - 0.01, mx = kit.box.max[a] + 0.01;
      if (Math.abs(d[a]) < 1e-9) { if (o[a] < mn || o[a] > mx) return null; continue; }
      let u0 = (mn - o[a]) / d[a], u1 = (mx - o[a]) / d[a];
      if (u0 > u1) [u0, u1] = [u1, u0];
      t0 = Math.max(t0, u0); t1 = Math.min(t1, u1);
      if (t0 > t1) return null;
    }
    const T = tris(kit), dx = d.x, dy = d.y, dz = d.z, ox = o.x, oy = o.y, oz = o.z;
    let kIn = -1, kOut = -1;
    for (let i = 0; i < T.length; i += 9) {
      const ax = T[i], ay = T[i + 1], az = T[i + 2], e1x = T[i + 3] - ax, e1y = T[i + 4] - ay, e1z = T[i + 5] - az, e2x = T[i + 6] - ax, e2y = T[i + 7] - ay, e2z = T[i + 8] - az;
      const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
      if (det > -1e-12 && det < 1e-12) continue;
      const inv = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az, u = (sx * px + sy * py + sz * pz) * inv;
      if (u < 0 || u > 1) continue;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) * inv;
      if (v < 0 || u + v > 1) continue;
      const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (t < 0 || t > max) continue;
      if (det > 0) { if (t < H1.in) { H1.in = t; kIn = i; } } else if (t > H1.out) { H1.out = t; kOut = i; }   // (det > 0: the front of the triangle)
    }
    if (kIn < 0 && kOut < 0) return null;
    const normal = (i, out) => out.set((T[i + 4] - T[i + 1]) * (T[i + 8] - T[i + 2]) - (T[i + 5] - T[i + 2]) * (T[i + 7] - T[i + 1]), (T[i + 5] - T[i + 2]) * (T[i + 6] - T[i]) - (T[i + 3] - T[i]) * (T[i + 8] - T[i + 2]), (T[i + 3] - T[i]) * (T[i + 7] - T[i + 1]) - (T[i + 4] - T[i + 1]) * (T[i + 6] - T[i])).normalize();
    if (kIn >= 0) normal(kIn, H1.n);
    if (kOut >= 0) normal(kOut, H1.nOut);
    return H1;
  }
  const toLocal = (tp, o, d) => { _m.copy(tp.node.matrixWorld).invert(); _o.copy(o).applyMatrix4(_m); _d.copy(d).transformDirection(_m); };
  // the first body along a line (world): { T, tp, t, hole, n (in the part's frame) } or null
  const BACK = 0.12;   // (a gun poked into the fur still hits it: the line starts a little behind the muzzle)
  function ray(o, d, max, back = BACK) {
    let best = null;
    _p.copy(o).addScaledVector(d, -back);
    const start = _p.clone(), far = max + back;
    for (const T of bodies()) {
      _v.subVectors(T.obj.position, start);
      const along = clamp(_v.dot(d), 0, far);
      if (_v.addScaledVector(d, -along).lengthSq() > 0.7) continue;
      for (const tp of T.pieces) {
        toLocal(tp, start, d);
        const h = through(tp.kit, _o, _d, best ? Math.min(far, best.t + back) : far);
        if (!h || h.in === Infinity) continue;
        best = { T, tp, t: Math.max(0, h.in - back), hole: _o.clone().addScaledVector(_d, h.in), n: h.n.clone() };
      }
    }
    return best;
  }
  // where a line that went in at `from` comes out of that body for good: { tp, t, hole, n } or null
  function exitOf(T, from, d, max) {
    let best = null;
    for (const tp of T.pieces) {
      toLocal(tp, from, d);
      const h = through(tp.kit, _o, _d, max);
      if (h && h.out > (best?.t ?? 0.01)) best = { tp, t: h.out, hole: _o.clone().addScaledVector(_d, h.out), n: h.nOut.clone() };
    }
    return best;
  }
  // (a bottle in the air: is it in a body?)
  function near(p, r) {
    for (const T of bodies()) {
      if (T.obj.position.distanceToSquared(p) > 0.8) continue;
      for (const tp of T.pieces) {
        _v.copy(p).applyMatrix4(_m.copy(tp.node.matrixWorld).invert());
        const b = tp.kit.box, k = 0.86;
        if (Math.abs(_v.x - (b.min.x + b.max.x) / 2) < (b.max.x - b.min.x) / 2 * k + r && Math.abs(_v.y - (b.min.y + b.max.y) / 2) < (b.max.y - b.min.y) / 2 * k + r && Math.abs(_v.z - (b.min.z + b.max.z) / 2) < (b.max.z - b.min.z) / 2 * k + r) return true;
      }
    }
    return false;
  }

  // ---------- the wounds you see ----------
  const _t = new THREE.Vector3(), _b = new THREE.Vector3(), _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3();
  function addShape(tp, pos, uv, col, idx) {   // one more wound in the part's wound mesh
    const list = (tp.shapes ??= []);
    const nor = new Float32Array(pos.length);
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
      _e1.set(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]); _e2.set(pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]);
      _e1.cross(_e2);
      for (const k of [a, b, c]) { nor[k] += _e1.x; nor[k + 1] += _e1.y; nor[k + 2] += _e1.z; }
    }
    for (let i = 0; i < nor.length; i += 3) { _e1.set(nor[i], nor[i + 1], nor[i + 2]).normalize(); nor[i] = _e1.x; nor[i + 1] = _e1.y; nor[i + 2] = _e1.z; }
    list.push({ pos, uv, col, idx, nor });
    if (list.length > MAX_WOUNDS) list.shift();
    tp.redraw = true;
  }
  function drawWounds(tp) {   // (once a frame at most: a shotgun makes many at once)
    tp.redraw = false;
    let nv = 0, ni = 0;
    for (const s of tp.shapes) { nv += s.pos.length / 3; ni += s.idx.length; }
    const g = new THREE.BufferGeometry(), pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint16Array(ni);
    let v = 0, k = 0;
    for (const s of tp.shapes) {
      pos.set(s.pos, v * 3); nor.set(s.nor, v * 3); col.set(s.col, v * 3); uv.set(s.uv, v * 2);
      for (let i = 0; i < s.idx.length; i++) idx[k++] = s.idx[i] + v;
      v += s.pos.length / 3;
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    if (tp.woundMesh) { tp.woundMesh.geometry.dispose(); tp.woundMesh.geometry = g; return; }
    tp.woundMesh = new THREE.Mesh(g, D.woundMat);
    tp.woundMesh.userData.noStab = true;
    tp.node.add(tp.woundMesh);
  }
  const RED = [1, 0.86, 0.84];
  // a round ragged hole, its lip pushed out of the skin (a bullet; out: where one came out)
  const RINGS = [[1.75, 0.0001, 0.34], [1.2, 0.0034, 1.1], [0.82, 0.0026, 0.62], [0.48, 0.0013, 0.2]], SEG = 11;
  function addHole(tp, hole, n, r, seed) {
    const R = ROUND[tp.kind] ?? 0.05, q = new THREE.Quaternion().setFromUnitVectors(_v.set(0, 0, 1), n), pos = [], uv = [], col = [], idx = [];
    const jag = Array.from({ length: SEG }, (_, i) => 0.8 + 0.4 * Math.abs(Math.sin(i * 2.4 + seed * 7.7)));
    const put = (x, y, h, c) => { _p.set(x, y, h * Math.min(1.3, r / 0.01) + 0.0007 - (x * x + y * y) / (2 * R)).applyQuaternion(q).add(hole); pos.push(_p.x, _p.y, _p.z); uv.push(x * 2 + seed, y * 2); col.push(c * RED[0], c * RED[1], c * RED[2]); };
    RINGS.forEach(([k, h, c], j) => { for (let i = 0; i < SEG; i++) { const a = i / SEG * 6.2832, w = r * k * (j < 3 ? jag[i] : 1); put(Math.cos(a) * w, Math.sin(a) * w, h, c); } });
    put(0, 0, 0.0009, 0.05);
    for (let j = 0; j < RINGS.length - 1; j++) for (let i = 0; i < SEG; i++) { const a = j * SEG + i, b = j * SEG + (i + 1) % SEG; idx.push(a, b, a + SEG, b, b + SEG, a + SEG); }
    const last = (RINGS.length - 1) * SEG, mid = RINGS.length * SEG;
    for (let i = 0; i < SEG; i++) idx.push(last + i, last + (i + 1) % SEG, mid);
    addShape(tp, pos, uv, col, idx);
    stain(tp, [hole], r * 2.6 + 0.012);
  }
  // a cut along the skin: from the middle, u: which way it runs, len, wide (m). It goes on over the middle of a body
  const ACROSS = [[-1.5, 0.0001, 0.36], [-1, 0.0042, 1.15], [-0.5, 0.0021, 0.55], [0, 0.0011, 0.16], [0.5, 0.0021, 0.55], [1, 0.0042, 1.15], [1.5, 0.0001, 0.36]];
  function addGash(T, tp, hole, n, u, len, wide, seed) {
    const twin = (tp.kind === 'torso' || tp.kind === 'head') && T?.ape.joints.some((j) => j.kind === 'mid' && j.intact && (j.a === tp || j.b === tp)) ? T.pieces.find((q) => q.kind === tp.kind && q !== tp) : null;
    const steps = Math.max(4, Math.round(len / 0.014)), pts = [];
    for (const q of [tp, twin]) {
      if (!q) continue;
      const shift = _v2.subVectors(tp.kit.center, q.kit.center), line = [], R = ROUND[q.kind] ?? 0.05, c0 = hole.clone().add(shift);
      const dir = n.clone().negate();
      for (let i = 0; i <= steps; i++) {
        const s = (i / steps - 0.5) * len;
        _o.copy(c0).addScaledVector(u, s).addScaledVector(n, 0.09);
        const h = through(q.kit, _o, dir, 0.2);
        if (!h || h.in === Infinity) continue;
        line.push({ s, p: _o.clone().addScaledVector(dir, h.in), n: h.n.clone() });
      }
      if (line.length < 2) continue;
      // over the middle of the body: up to the very seam, where the other half's piece begins
      const sm = Math.abs(u.x) > 0.2 ? -(c0.x + q.kit.center.x) / u.x : NaN, end = Math.abs(line[0].s - sm) < Math.abs(line.at(-1).s - sm) ? line[0] : line.at(-1);
      if (twin && Math.abs(end.s - sm) < 0.03) { const e = { s: sm, p: end.p.clone().addScaledVector(u, sm - end.s), n: end.n.clone() }; if (end === line[0]) line.unshift(e); else line.push(e); }
      const pos = [], uv = [], col = [], idx = [];
      line.forEach((L, i) => {
        const A = line[Math.max(0, i - 1)], B = line[Math.min(line.length - 1, i + 1)], N = _n.copy(A.n).add(L.n).add(B.n).normalize();
        _t.subVectors(B.p, A.p).normalize(); _b.crossVectors(N, _t).normalize();
        const w = wide * Math.max(0.05, Math.max(0, Math.sin(Math.PI * (L.s / len + 0.5))) ** 0.7) * (0.8 + 0.4 * Math.abs(Math.sin(L.s * 120 + seed * 9)));
        for (const [x, h, c] of ACROSS) { const y = x * w; _p.copy(L.p).addScaledVector(_b, y).addScaledVector(N, h * Math.min(1.4, w / 0.007) + 0.0008 - y * y / (2 * R)); pos.push(_p.x, _p.y, _p.z); uv.push(L.s * 2 + seed, y * 2); col.push(c * RED[0], c * RED[1], c * RED[2]); }
        if (i) for (let j = 0; j < 6; j++) { const a = (i - 1) * 7 + j, b = i * 7 + j; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      });
      addShape(q, pos, uv, col, idx);
      stain(q, line.map((L) => L.p), wide + 0.02);
      if (q === tp) for (const L of line) pts.push(L.p);
    }
    return pts.length ? pts : [hole.clone()];
  }
  // blood soaked into the fur round some points (in the part's frame)
  function stain(tp, pts, r) {
    const c = tp.kit.center;
    for (const mesh of tp.node.children) {
      const g = mesh.geometry;
      if (!mesh.isMesh || mesh === tp.woundMesh || !g.attributes.color || !mesh.material.vertexColors || !mesh.material.userData.skin && !mesh.isSkinnedMesh) continue;
      own(mesh);
      const pos = mesh.geometry.attributes.position, col = mesh.geometry.attributes.color, base = mesh.material.color, tint = [D.BLOOD_STAIN.r / base.r, D.BLOOD_STAIN.g / base.g, D.BLOOD_STAIN.b / base.b].map((x) => Math.min(1, x));
      let any = false;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) - c.x, y = pos.getY(i) - c.y, z = pos.getZ(i) - c.z;
        let d = 1;
        for (const p of pts) { const q = Math.hypot(x - p.x, y - p.y, z - p.z); if (q < d) d = q; }
        if (d > r * 1.35) continue;
        const k = (1 - smooth(d, r * 0.35, r * (0.95 + 0.4 * Math.abs(Math.sin(i * 12.9))))) * 0.94;
        if (k <= 0) continue;
        for (let a = 0; a < 3; a++) col.array[i * 3 + a] = Math.min(col.array[i * 3 + a], 1 + (tint[a] - 1) * k);
        any = true;
      }
      if (any) col.needsUpdate = true;
    }
  }
  function own(mesh) {   // its own copy of the shape, to colour (the parts of all dummies share theirs)
    if (mesh.geometry.userData.shared) { mesh.geometry = mesh.geometry.clone(); mesh.geometry.userData = { ...mesh.geometry.userData, shared: false }; }
  }
  function bleeds(T, tp, pts, n, spurt, time) {
    if (tp.wounds.length > 9) { const i = tp.wounds.findIndex((w) => w.shot); if (i >= 0) tp.wounds.splice(i, 1); }
    tp.wounds.push({ piece: tp, pts, artery: pts[pts.length >> 1].clone(), n: n.clone(), spurt, shot: true });
    T.wounds = T.pieces.flatMap((q) => q.wounds);
    T.bleed = Math.max(T.bleed, D.BLEED_TIME * time);
    T.phase ??= Math.random() * 6;
  }

  // ---------- wounds, here and on every other screen ----------
  // one wound: [what, part, hole (mm), skin normal, which way it runs, length, half width (mm)]; what: 0 a bullet
  // going in, 1 one coming out, 2 a cut, 3 a blade pushed in, 4 a blade coming out of the back
  const mm = (v) => [Math.round(v.x * 1000), Math.round(v.y * 1000), Math.round(v.z * 1000)];
  const V = (a, i) => new THREE.Vector3(a[i] / 1000, a[i + 1] / 1000, a[i + 2] / 1000);
  const ZERO = new THREE.Vector3();
  const note = (what, tp, hole, n, u = ZERO, len = 0, wide = 0) => [what, tp.name, ...mm(hole), ...mm(n), ...mm(u), Math.round(len * 1000), Math.round(wide * 1e4)];
  function draw(T, e, axis, k) {   // the wound, its blood and its sound. axis: which way the weapon went; k: how hard (0..1)
    const [what, name] = e, tp = T.pieces.find((q) => q.name === name);
    if (!tp) return;
    const hole = V(e, 2), n = V(e, 5).normalize(), u = V(e, 8), len = e[11] / 1000, wide = e[12] / 1e4, seed = Math.abs((e[2] * 7 + e[3] * 13 + e[4] * 3) % 97) / 97;
    tp.node.updateWorldMatrix(true, false);
    const at = tp.node.localToWorld(_q.copy(hole)).clone(), out = n.clone().transformDirection(tp.node.matrixWorld);
    if (what <= 1) {
      addHole(tp, hole, n, wide, seed);
      bleeds(T, tp, [hole], n, what ? 0.45 : 0.25, 0.7);
      if (what) { D.emitBlood(at, _v.copy(axis).lerp(out, 0.3).normalize(), 20 + 26 * k, 3.4 + 1.5 * k, 0.55); if (k > 0.5) D.spawnGib(at, _v.copy(axis).multiplyScalar(rnd(1.5, 3)).add(_v2.set(rnd(-0.5, 0.5), rnd(0, 0.8), rnd(-0.5, 0.5)))); }
      else { D.emitBlood(at, out, 9 + 12 * k, 1.5, 0.8); D.playSound('stab', at, 0.6 + 0.5 * k, 1.25 + Math.random() * 0.2); }
      return;
    }
    const pts = addGash(T, tp, hole, n, u, len, wide, seed), drops = what === 2 ? 26 + 40 * k : 26;
    bleeds(T, tp, pts, n, what === 2 ? 0.35 + 0.45 * k : 0.4, 1);
    for (let i = 0; i < 4; i++) {   // a sheet of drops off the whole length of the cut, thrown the way the blade went
      const p = tp.node.localToWorld(_q.copy(pts[Math.min(pts.length - 1, Math.floor((i + 0.5) / 4 * pts.length))]));
      D.emitBlood(p, _v.copy(what === 4 ? axis : out).addScaledVector(axis, what === 2 ? 0.8 : 0).setY(out.y + 0.25).normalize(), drops / 4, 1.4 + 2.2 * k, 0.6);
    }
    D.playSound('stab', at, 0.8 + 0.5 * k, what === 2 ? 0.8 : 0.95);
    if (what === 2 && k > 0.5) D.playSound('crunch', at, 0.3 + 0.4 * k, 1.2);
  }
  function wound(T, list, axis, k) {   // you did it: here, and for the others
    for (const e of list) draw(T, e, axis, k);
    D.tell({ k: 'h', d: T.ape.id, l: list, a: mm(axis), v: Math.round(k * 100) });
  }
  function fromNet(d) {
    const axis = V(d.a, 0);
    for (const e of d.l ?? []) { const tp = D.findPiece(d.d, e[1]), T = tp && D.bodyOfPiece(tp); if (T) draw(T, e, axis, (d.v ?? 50) / 100); }
  }

  // ---------- cutting parts off ----------
  // take a part off at a joint; dir: the way the blade goes. The rest stays on its feet if it is still alive
  function sever(T, j, dir, speed, h = null) {
    const at = j.b.node.getWorldPosition(new THREE.Vector3()), v = dir.clone().multiplyScalar(Math.min(2.4, 0.32 * speed)).add(_v.set(0, j.kind === 'neck' ? 1.6 : 0.5, 0));
    D.ripApe(T, null, null, j.b, j.a, { cut: true, push: v });
    if (h) D.pulse(h, 1, 170);
    return at;
  }
  const jointsOf = (T, tp) => T.ape.joints.filter((j) => j.intact && (j.a === tp || j.b === tp) && T.pieces.includes(j.a) && T.pieces.includes(j.b));
  const capOf = (tp, kind) => tp.kit.caps.find((c) => c.joint === kind);
  // the joint a blade through `at` (in the model's frame) on part tp cuts, or null: only a wound. N: across the cut's plane
  function whereCut(T, tp, at, N, force) {
    if (force < 1) return null;
    const js = jointsOf(T, tp), find = (kind) => js.find((j) => j.kind === kind);
    if (tp.kind === 'torso' || tp.kind === 'head') {
      if (Math.abs(N.x) > 0.72 && Math.abs(at.x) < 0.075 && force >= CUT.half) { const m = T.ape.joints.find((j) => j.name === 'mid_torso' && j.intact && T.pieces.includes(j.a)) ?? find('mid'); if (m) return m; }
      const neck = find('neck'), ny = capOf(tp, 'neck')?.origin.y;
      if (neck && Math.abs(N.y) > 0.42 && at.y > ny - (tp.kind === 'head' ? 1 : CUT.chin) && at.y < ny + CUT.neck) return neck;
      const sh = find('shoulder'), so = capOf(tp, 'shoulder')?.origin;
      return sh && at.distanceTo(so) < CUT.shoulder && Math.abs(at.x) > Math.abs(so.x) - 0.05 ? sh : null;
    }
    let best = null, bestD = Infinity;
    for (const j of js) { const c = capOf(tp, j.kind), d = c ? c.origin.distanceTo(at) : Infinity; if (d < bestD) { bestD = d; best = j; } }
    return best;
  }

  // ---------- a blade in your hand, this frame ----------
  const _A = new THREE.Vector3(), _B = new THREE.Vector3(), _ax = new THREE.Vector3(), _dir = new THREE.Vector3(), _N = new THREE.Vector3(), _at = new THREE.Vector3();
  function blade(H, sp, pa, pb, a, b, vel, speed, dt) {
    const F = (H.flesh ??= { cut: new Map(), in: null }), t = now();
    if (F.in) return stuck(H, F, a, b, dt);
    if (![...bodies()].some((T) => T.obj.position.distanceToSquared(_v.lerpVectors(a, b, 0.5)) < 1.2)) return;
    _ax.subVectors(b, a).normalize();
    // point first
    const go = _dir.subVectors(b, pb), dist = go.length();
    if (!sp.blunt && dt > 0 && dist / dt > CUT.thrust && dist / dt < 25 && go.dot(_ax) > CUT.cone * dist) {
      const h = ray(_v2.copy(pb).addScaledVector(_ax, -0.02).clone(), _ax.clone(), dist + 0.022, 0);
      if (h) { thrust(H, F, h, _ax.clone(), dist / dt); return; }
    }
    if (speed < sp.speed[0] * 0.85) return;
    _dir.copy(vel).normalize();
    const n = clamp(Math.ceil(Math.max(b.distanceTo(pb), a.distanceTo(pa)) / 0.025), 1, 9);
    for (let i = 1; i <= n; i++) {
      _A.lerpVectors(pa, a, i / n); _B.lerpVectors(pb, b, i / n);
      const len = _B.distanceTo(_A);
      _ax.subVectors(_B, _A).divideScalar(len);
      for (const T of bodies()) {
        if (T.obj.position.distanceToSquared(_v.lerpVectors(_A, _B, 0.5)) > 1) continue;
        for (const tp of T.pieces.slice()) {
          toLocal(tp, _A, _ax);
          const h = through(tp.kit, _o, _d, len);
          if (!h) continue;
          const cooling = t - (F.cut.get(tp) ?? -9) < CUT.again;
          F.cut.set(tp, t);
          if (cooling) continue;
          const t0 = h.in === Infinity ? 0 : h.in, t1 = h.out > t0 ? h.out : len;
          const hole = _o.clone().addScaledVector(_d, h.in === Infinity ? h.out : h.in), skin = (h.in === Infinity ? h.nOut : h.n).clone();
          _at.copy(_o).addScaledVector(_d, (t0 + t1) / 2).add(tp.kit.center);
          const ld = _p.copy(_dir).transformDirection(_m).clone();   // (toLocal left the part's inverse in _m)
          _N.crossVectors(_d, ld).normalize();
          if (hits(H, sp, T, tp, hole, skin, _at.clone(), _N.clone(), ld, speed, F, t)) break;   // (that body came apart: its parts are other bodies now)
        }
      }
    }
  }
  function hits(H, sp, T, tp, hole, skin, at, N, ld, speed, F, t) {
    const k = clamp((speed - sp.speed[0]) / (sp.speed[1] - sp.speed[0]), 0, 1), j = whereCut(T, tp, at, N, speed / sp.sever), dir = _dir.clone();
    if (j) {
      for (const q of [j.a, j.b]) F.cut.set(q, t);
      if (j.kind === 'mid' || j.kind === 'neck') for (const q of T.pieces) if (q.kind === 'torso' || q.kind === 'head') F.cut.set(q, t);
      sever(T, j, dir, speed, H.h);
      return true;
    }
    // a gash where the blade's path crosses the skin
    const u = N.clone().cross(skin).normalize();
    if (u.lengthSq() < 0.5) return false;
    const small = tp.kind !== 'torso' && tp.kind !== 'head', len = (small ? 0.05 : 0.1 + 0.15 * k) * (sp.blunt ? 0.75 : 1), wide = (0.007 + 0.008 * k) * (small ? 0.7 : 1) * (sp.blunt ? 1.4 : 1);
    // it starts where the edge first touches and runs on the way the blade goes
    const mid = hole.clone().addScaledVector(u, (u.dot(ld) > 0 ? 1 : -1) * len * 0.32), back = through(tp.kit, _o.copy(mid).addScaledVector(skin, 0.09), _d.copy(skin).negate(), 0.2);
    if (back && back.in !== Infinity) mid.copy(_o).addScaledVector(_d, back.in); else mid.copy(hole);
    wound(T, [note(2, tp, mid, skin, u, len, wide)], dir, k);
    D.pulse(H.h, 0.5 + 0.5 * k, 60 + 70 * k);
    if (!T.pinned) { const L = T.rag?.linkByPiece.get(tp); if (L) { T.sleeping = false; L.v.addScaledVector(dir, Math.min(2, 0.35 * speed)); D.NET.ownBody?.(T); } }
    const deep = wide * 2.2 + 0.02;
    D.wounds.stabbed(T, tp, mid, skin, 0.35 + 0.65 * k, dir);
    if (k > 0.55 && !T.ape.gutsOut) D.wounds.stabbed(T, tp, mid, skin, 1, null);   // (a full swing goes a hand deep)
    if (!T.ape.dead) { const spot = D.wounds.reached(tp, mid, _p.copy(mid).addScaledVector(skin, -deep)); if (spot === 'throat' || (spot === 'brain' && k > 0.7)) kill(T, tp, mid, skin, spot, H.h); }
    return false;
  }
  function kill(T, tp, hole, n, spot, h) {
    if (T.ape.dead) return;
    D.wounds.lethal(T, tp, hole, n, spot);
    D.send({ k: 'k', d: T.ape.id, p: tp.name, h: mm(hole), n: mm(n), s: spot });
    if (h) D.pulse(h, 1, 240);
    D.NET.ownBody?.(T);   // it falls the way it falls here, for everyone
  }
  // the point goes in: it stays in until you pull it out
  function thrust(H, F, { T, tp, hole, n }, axis, speed) {
    const k = clamp((speed - CUT.thrust) / 3.5, 0, 1), edge = new THREE.Vector3(1, 0, 0).transformDirection(H.mesh.matrixWorld).applyQuaternion(tp.node.getWorldQuaternion(new THREE.Quaternion()).invert());
    const u = edge.addScaledVector(n, -edge.dot(n));
    if (u.lengthSq() < 0.05) u.set(0, 1, 0).addScaledVector(n, -n.y);
    wound(T, [note(3, tp, hole, n, u.normalize(), 0.052, 0.006)], axis, k);
    D.wounds.stabbed(T, tp, hole, n, 0.5 + 0.5 * k, axis);
    D.pulse(H.h, 0.8 + 0.2 * k, 90 + 60 * k);
    const L = T.pinned ? null : T.rag?.linkByPiece.get(tp);
    if (L) { T.sleeping = false; L.v.addScaledVector(axis, Math.min(2, 0.4 * speed)); }
    F.in = { tp, hole, n, s: 0, out: false, last: null, pin: { L: null, r: new THREE.Vector3(), at: new THREE.Vector3(), vel: new THREE.Vector3(), fmax: CUT.pull } };
  }
  function stuck(H, F, a, b, dt) {
    const S = F.in, T = D.bodyOfPiece(S.tp), len = a.distanceTo(b) + 0.03;
    if (!T) { F.in = null; return; }
    _ax.subVectors(b, a).normalize();
    const hole = S.tp.node.localToWorld(_at.copy(S.hole)), depth = _v.subVectors(b, hole).dot(_ax), side = _v.addScaledVector(_ax, -depth).length();
    if (depth < -0.004 || side > CUT.tear) { pullOut(H, F, T, depth < -0.004 ? 0 : 1); return; }
    if (!T.ape.dead) { const spot = D.wounds.reached(S.tp, S.hole, S.tp.node.worldToLocal(_p.copy(b))); if (spot) kill(T, S.tp, S.hole, S.n, spot, H.h); }
    if (!S.out && depth > 0.07) {   // has the point come out of the other side?
      const e = exitOf(T, _q.copy(hole).addScaledVector(_ax, 0.015).clone(), _ax.clone(), len);
      if (e && depth > e.t + 0.03) { S.out = true; _v.set(0, 1, 0).addScaledVector(e.n, -e.n.y); if (_v.lengthSq() < 0.05) _v.set(1, 0, 0); wound(T, [note(4, e.tp, e.hole, e.n, _v.normalize().clone(), 0.045, 0.006)], _ax.clone(), 0.6); D.pulse(H.h, 0.6, 50); }
    }
    const was = S.s;
    S.s = Math.min(len, Math.max(0, depth, Math.min(S.s, depth + CUT.stick)));
    if (Math.abs(S.s - was) > 0.005 && Math.random() < 0.5) D.pulse(H.h, 0.2, 15);
    if (Math.random() < dt * 5) D.emitBlood(hole, _v.set(0, -1, 0), 1, 0.15, 0.1);
    _p.copy(b).addScaledVector(_ax, -S.s);
    if (S.last) S.pin.vel.subVectors(_p, S.last).divideScalar(Math.max(dt, 1e-3)); else S.pin.vel.set(0, 0, 0);
    S.last = (S.last ?? new THREE.Vector3()).copy(_p);
    if (T.pinned || T.netHeld) return;
    const L = T.rag?.linkByPiece.get(S.tp), pc = L?.parts.find((q) => q.piece === S.tp);
    if (!pc) { F.in = null; return; }
    S.pin.L = L; S.pin.r.copy(S.hole).add(pc.off); S.pin.at.copy(_p);
    (T.stabPins ??= []).push(S.pin);
    T.sleeping = false;
    D.NET.ownBody?.(T);
  }
  function pullOut(H, F, T, torn) {
    const S = F.in;
    F.in = null;
    F.cut.set(S.tp, now());
    const at = S.tp.node.localToWorld(_q.copy(S.hole)).clone(), out = S.n.clone().transformDirection(S.tp.node.matrixWorld);
    D.emitBlood(at, out, torn ? 60 : 38, torn ? 3 : 2.4, torn ? 0.8 : 0.45);
    D.playSound('squish', at, 0.9, torn ? 0.7 : 0.9);
    D.pulse(H.h, 0.6, 50);
    if (torn) D.wounds.stabbed(T, S.tp, S.hole, S.n, 1, null);
  }
  function letGo(H) { const F = H.flesh; if (F?.in) { const T = D.bodyOfPiece(F.in.tp); if (T) pullOut(H, F, T, 0); F.in = null; } }

  // ---------- one shot of a gun into bodies ----------
  // hits: from ray(), each with d (the pellet's way) and k (its strength at that range); true: that one killed
  function shot(kind, hits, d) {
    const g = GUN[kind], byBody = new Map();
    let killed = false;
    for (const h of hits) { const m = byBody.get(h.T) ?? byBody.set(h.T, []).get(h.T); m.push(h); }
    for (const [T, hs] of byBody) {
      const list = [], parts = new Map();
      let spot = null, lethal = null;
      for (const h of hs) {
        const { tp, hole, n } = h, at = tp.node.localToWorld(hole.clone()), e = exitOf(T, at.clone().addScaledVector(h.d, 0.004), h.d, 0.7);
        list.push(note(0, tp, hole, n, ZERO, 0, g.hole));
        if (e && (kind === 'pistol' || h.k > 0.75)) list.push(note(1, e.tp, e.hole, e.n, ZERO, 0, g.exit));
        const p = parts.get(tp) ?? parts.set(tp, { tp, n: 0, k: 0, at: new THREE.Vector3(), h }).get(tp);
        p.n++; p.k += h.k; p.at.add(hole);
        if (!spot) { const s = D.wounds.reached(tp, hole, tp.node.worldToLocal(at.clone().addScaledVector(h.d, e ? e.t : 0.2))); if (s && (kind === 'pistol' || h.k > 0.5)) { spot = s; lethal = h; } }
      }
      wound(T, list, d, kind === 'shotgun' ? 0.7 : 0.8);
      const alive = !T.ape.dead;
      for (const p of parts.values()) {   // what it did, and the shove
        for (let i = 0; i < p.n; i++) D.wounds.stabbed(T, p.tp, p.h.hole, p.h.n, g.hurt, i ? null : d);
        if (!T.pinned) { const L = T.rag?.linkByPiece.get(p.tp); if (L) { T.sleeping = false; L.v.addScaledVector(d, Math.min(4.5, g.push * p.k * Math.min(2.5, 3 / Math.max(0.6, L.mass)))); D.NET.ownBody?.(T); } }
      }
      // most of a shotgun's load in one part: that part is gone
      const off = g.off && [...parts.values()].find((p) => p.k >= g.off * 0.8 && p.n >= g.off);
      if (off && off.tp.kind !== 'torso') blowOff(T, off.tp, off.at.divideScalar(off.n), d);
      else if (off && !T.ape.gutsOut) D.wounds.stabbed(T, off.tp, off.h.hole, off.h.n, 1, null);
      if (spot && alive && !T.ape.dead) kill(T, lethal.tp, lethal.hole, lethal.n, spot);
      if (alive && T.ape.dead) killed = true;
    }
    return killed;
  }
  function blowOff(T, tp, at, d) {
    const j = tp.kind === 'head' ? jointsOf(T, tp).find((x) => x.kind === 'neck') : whereCut(T, tp, at.clone().add(tp.kit.center), UP, 1), p = tp.node.getWorldPosition(new THREE.Vector3());
    if (j) sever(T, j, d, 6);
    if (tp.kind === 'head') {   // it bursts
      const B = D.bodyOfPiece(tp), mid = B && jointsOf(B, tp).find((x) => x.kind === 'mid');
      if (mid) sever(B, mid, d, 4);
    }
    D.emitBlood(p, d, 90, 4, 0.9);
    for (let i = 0; i < 5; i++) D.spawnGib(p, _v.copy(d).multiplyScalar(rnd(1.5, 4)).add(_v2.set(rnd(-1.4, 1.4), rnd(0.3, 2), rnd(-1.4, 1.4))));
    D.playSound('crunch', p, 1.3, 0.8);
  }

  // ---------- a player killed by a weapon: what it does to the body they leave (the same on every screen) ----------
  // kind: the weapon; part: 'head', 'body', 'L' or 'R'; at, dir: where and which way (world)
  function finish(b, kind, part, at, dir) {
    const j = (name) => b.ape.joints.find((x) => x.name === name && x.intact), push = dir.clone().multiplyScalar(1.6).setY(1.5);
    const near = (list) => list.map((q) => [q, q.node.getWorldPosition(_v).distanceTo(at)]).sort((x, y) => x[1] - y[1])[0]?.[0];
    if (kind === 'molotov') { D.wounds.kill(b); ignite(b); return; }
    const gun = kind === 'pistol' || kind === 'shotgun', side = part === 'L' || part === 'R' ? part : null;
    if (!gun || (kind === 'shotgun' && part !== 'body')) {
      const c = side ? j(`${gun ? 'elbow' : 'shoulder'}_${side}`) : part === 'head' ? j('neck_L') ?? j('neck_R') : j('mid_torso');
      if (c) D.ripApe(b, null, null, c.b, c.a, { cut: true, remote: true, push });
      const rest = D.bodies.filter((x) => x.ape === b.ape).find((x) => x.pieces.some((p) => p.kind === 'torso'));
      if (rest && !b.ape.dead) D.wounds.kill(rest, push);
      return;
    }
    const tp = near(b.pieces.filter((p) => (part === 'head' ? p.kind === 'head' : part === 'body' ? p.kind === 'torso' : p.kind === 'forearm' && p.side === part))) ?? b.pieces[0];
    const list = [], from = tp.node.getWorldPosition(new THREE.Vector3()).addScaledVector(dir, -0.4);
    for (let i = 0; i < (kind === 'shotgun' ? 6 : 1); i++) {
      const o = from.clone().add(_v2.set(((i * 37) % 11 - 5) * 0.011, ((i * 53) % 13 - 5) * 0.012, ((i * 29) % 7 - 3) * 0.01).multiplyScalar(i ? 1 : 0));
      for (const q of b.pieces.filter((x) => x.kind === tp.kind)) {
        toLocal(q, o, dir);
        const h = through(q.kit, _o, _d, 1.2);
        if (h && h.in !== Infinity) { list.push(note(0, q, _o.clone().addScaledVector(_d, h.in), h.n, ZERO, 0, GUN[kind].hole)); if (h.out > h.in) list.push(note(1, q, _o.clone().addScaledVector(_d, h.out), h.nOut, ZERO, 0, GUN[kind].exit)); break; }
      }
    }
    for (const e of list) draw(b, e, dir, 0.7);
    D.wounds.kill(b, push);
  }

  // ---------- burning ----------
  // p.fire: { t: s it has burnt, left, by: who threw it, spread }, stepped by fire.js; k: how far charred (0..1)
  function char(tp, k) {
    tp.charred = k;
    for (const mesh of tp.node.children) {
      if (!mesh.isMesh || mesh === tp.woundMesh || !mesh.geometry.attributes.color || !mesh.isSkinnedMesh) continue;
      own(mesh);
      const col = mesh.geometry.attributes.color, pos = mesh.geometry.attributes.position, was = (mesh.userData.unburnt ??= col.array.slice());
      for (let i = 0; i < pos.count; i++) {
        const spot = 0.5 + 0.5 * Math.sin(pos.getX(i) * 61 + 3 * Math.sin(pos.getY(i) * 47)) * Math.sin(pos.getZ(i) * 53 + pos.getY(i) * 31), c = 1 - 0.985 * smooth(k * 1.5 - 0.5 * spot, 0, 1);
        for (let a = 0; a < 3; a++) col.array[i * 3 + a] = was[i * 3 + a] * c;
      }
      col.needsUpdate = true;
    }
  }
  function ignite(b) {   // burnt to death: all of it is on fire
    for (const p of b.pieces) { p.fire = { t: rnd(0.4, 1), left: rnd(5, 8), by: -1, spread: true }; char(p, 0.45); }
    burning = 10;
  }
  // a body that has burnt for `t` seconds, dt more: it flails; whoever threw the bottle says when it is dead
  const mine = (by) => by === (D.NET.roster?.()?.me ?? 0);
  function suffer(b, t, by, dt, dead) {
    if (b.ape.dead) return;
    if (b.pinned && Math.random() < dt * 3.5) { _v.set(rnd(-1, 1), 0, rnd(-1, 1)).normalize(); D.wounds.startRock(b, _v, rnd(0, 0.5)); }
    b.spasm = Math.max(b.spasm ?? 0, 0.5);
    if (t < dead || (!mine(by) && t < dead + 1.5)) return;
    D.wounds.kill(b);
    if (mine(by)) { D.send({ k: 'k', d: b.ape.id, p: b.pieces.find((p) => p.kind === 'torso')?.name ?? b.pieces[0].name, s: 'burnt' }); D.NET.ownBody?.(b); }
  }

  function step(dt) {
    burning = Math.max(0, burning - dt);
    for (const T of D.bodies) if (T.pieces) for (const p of T.pieces) if (p.redraw) drawWounds(p);
  }
  return { bodies, joined, ray, exitOf, through, near, shot, blade, letGo, sever, whereCut, finish, ignite, char, suffer, fromNet, step, get lit() { return burning > 0; }, CUT, GUN };
}
