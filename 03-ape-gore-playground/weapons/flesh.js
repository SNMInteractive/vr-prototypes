// What weapons do to a body: the dummies, torn off parts, the dead (Shady, Dec 22: "add a katana a sword and guns and
// moltovs to the playground and arena").
//   blades: a hard swing goes through whatever is in its way, right where it hits (gore/cut.js): a finger, half a
//     hand, an arm, an ear, the top of the head, a body at the waist; a softer one opens a gash. Point first, the
//     blade goes in and stays in: it drags the body, comes out of its back, and kills in the heart, throat or head
//   guns: a hole where the bullet goes in, a bigger one with a spray of blood where it comes out (gore/holes.js), and the way through
//     inside (gore/tunnels.js); a shotgun from close by blows off what it hits, in pieces that fly (blast)
//   fire: the fur chars, a dummy on its spot flails and dies (fire.js says what burns)
// gore/wounds.js counts the damage and the deaths, index.html ripApe takes the parts off (cut: a clean cut).
//
// All wounds of one ape are one mesh that bends with its skin (gore/skins.js), so a body full of holes costs one draw.
// Online, whoever did it sends the wounds ('h', through NET.onStab) and the cuts (NET.onRip); the others draw the
// same ones.
import * as THREE from 'three';
import { inside } from '../gore/slice.js';
import { SPEC } from './models.js';
import { patch, slash, GASH, MOUTH } from '../gore/holes.js';

export const CUT = {
  // x a weapon's sever speed it takes, by how much meat is in the way (m2 of cut): a finger, a hand, an arm, a body
  need: [[0.0007, 0.5], [0.002, 0.7], [0.012, 0.95], [Infinity, 1.15]],
  half: 1.3,                                     // ... down the middle of a body
  joint: 0.016, cuff: 0.055,                     // m from a joint's cut that still goes through the joint (the back of the hand lies over the wrist)
  neck: 0.03,
  again: 0.3,                                    // s out of a part before the same swing cuts it again
  thrust: 1.1, cone: 0.8,                        // m/s point first, and how straight
  pull: 160, stick: 0.02, tear: 0.12,            // N a stuck blade drags a body with that something else holds, m it lags, m sideways before it tears out
  // a body on a blade: m the blade has to be in to carry it, m sideways that lifts one off its feet
  carry: 0.06, lift: 0.045, entry: 0.16,         // s a thrust keeps going in
  // it slides down a blade that points up when that is steeper than `hold` (sine), off one that points down steeper than
  // `off`, at up to `slide` m/s; pulled or pushed along the blade faster than `yank` m/s it slips too
  hold: 0.42, off: 0.74, slide: 0.42, yank: 1.0,
};
const GUN = { pistol: { hole: 0.0095, exit: 0.019, push: 1.1, hurt: 0.75 }, shotgun: { hole: 0.0075, exit: 0.012, push: 0.55, hurt: 0.25, off: 2.4, whole: 5.2 },
  smg: { hole: 0.0065, exit: 0.012, push: 0.7, hurt: 0.4 }, rifle: { hole: 0.012, exit: 0.032, push: 3, hurt: 1.6, head: true }, spear: { hole: 0.018, exit: 0.014 }, bolt: { hole: 0.01, exit: 0.01 } };   // off: pellets (of 8, less from far away) in one part that blow it off; whole: a body in two
const ROUND = { torso: 0.13, belly: 0.13, head: 0.11, skull: 0.11, upperarm: 0.042, forearm: 0.036, hand: 0.036 };   // m, how the skin curves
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
  const TRI = new WeakMap();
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
  const open2 = new THREE.Vector2();
  function openAt(tp, max) {   // where the line _o, _d (part's frame) goes in through an open face, before t = max
    let best = null;
    for (const g of Object.values(tp.faces ?? {})) {
      const c = g.userData.cap, dn = c ? _d.dot(c.n) : 0;
      if (dn > -0.05) continue;
      _v2.copy(_o).add(tp.kit.center).sub(c.origin);
      const t = -_v2.dot(c.n) / dn;
      if (t < 0 || t > max || (best && t > best.t)) continue;
      _v2.addScaledVector(_d, t);
      if (inside(c.outline, open2.set(_v2.dot(c.u), _v2.dot(c.v)))) best = { t, n: c.n.clone() };
    }
    return best;
  }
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
        if (!h) continue;
        if (h.in === Infinity || h.out < h.in) {   // (it only comes out of the skin: it went in through an open cut)
          const f = openAt(tp, Math.min(h.out, h.in));
          if (f && f.t < (best ? best.t + back : far)) best = { T, tp, t: Math.max(0, f.t - back), hole: _o.clone().addScaledVector(_d, f.t), n: f.n, open: true };
          if (h.in === Infinity || f) continue;
        }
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
  const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3();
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
  // a bullet's hole (gore/holes.js). way: how it flew, in the part's frame; out: where one came out
  function addHole(T, tp, hole, n, way, wide, out, seed) {
    const c = tp.kit.center, geos = [tp, ...joined(T, tp)].flatMap((q) => (q.skins ?? []).map((m) => m.geometry));
    const list = (tp.shapes ??= []);
    list.push(patch(geos, _p.copy(hole).add(c).clone(), n, way, wide * (out ? MOUTH.out : MOUTH.in), out, seed, c));
    if (list.length > MAX_WOUNDS) list.shift();
    tp.redraw = true;
    D.spatter.hurt(tp, [hole], out ? 0.019 : 0.0115, out ? 0.7 : 0.45);
  }
  // A cut along the skin (gore/holes.js slash): from the middle, u: which way it runs, len, wide (m), deep 0..1: how much
  // of what lies under the skin it lays open. It goes on over the middle of a body
  function under(q, hole) {   // what is there under the skin
    if (q.kind === 'head' || q.kind === 'skull') return GASH.head;
    if (q.kind !== 'torso' && q.kind !== 'belly') return GASH.limb;
    return hole.y + q.kit.center.y > 0.24 ? GASH.chest : GASH.belly;
  }
  function addGash(T, tp, hole, n, u, len, wide, deep, seed) {
    const twin = (tp.kind === 'torso' || tp.kind === 'head') && T?.ape.joints.some((j) => j.kind === 'mid' && j.intact && (j.a === tp || j.b === tp)) ? T.pieces.find((q) => q.kind === tp.kind && q !== tp) : null;
    const steps = Math.max(4, Math.round(len / 0.014)), pts = [];
    for (const q of [tp, twin]) {
      if (!q) continue;
      const shift = _v2.subVectors(tp.kit.center, q.kit.center), line = [], c0 = hole.clone().add(shift);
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
      const list = (q.shapes ??= []), near_ = [q, ...joined(T, q)].flatMap((x) => (x.skins ?? []).map((m) => m.geometry));
      list.push(slash(near_, line, len, wide, deep, under(q, c0), seed, q.kit.center));
      if (list.length > MAX_WOUNDS) list.shift();
      q.redraw = true;
      D.spatter.hurt(q, line.map((L) => L.p), wide * 0.6 + 0.012, Math.min(1, 0.3 + line.length * 0.05));
      if (q === tp) for (const L of line) pts.push(L.p);
    }
    return pts.length ? pts : [hole.clone()];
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
  const ZERO = new THREE.Vector3(), _rq = new THREE.Quaternion();
  const note = (what, tp, hole, n, u = ZERO, len = 0, wide = 0) => [what, tp.name, ...mm(hole), ...mm(n), ...mm(u), Math.round(len * 1000), Math.round(wide * 1e4)];
  function draw(T, e, axis, k) {   // the wound, its blood and its sound. axis: which way the weapon went; k: how hard (0..1)
    const [what, name] = e, tp = T.pieces.find((q) => q.name === name);
    if (!tp) return;
    const hole = V(e, 2), n = V(e, 5).normalize(), u = V(e, 8), len = e[11] / 1000, wide = e[12] / 1e4, seed = Math.abs((e[2] * 7 + e[3] * 13 + e[4] * 3) % 97) / 97;
    tp.node.updateWorldMatrix(true, false);
    const at = tp.node.localToWorld(_q.copy(hole)).clone(), out = n.clone().transformDirection(tp.node.matrixWorld);
    if (what <= 1) fresh.push({ at, k: 0.3, air: true }); else wet(at, what === 2 ? 0.1 + 0.6 * k : 0.25 + 0.3 * k);
    if (what <= 1) {
      const way = u.lengthSq() > 0.5 ? u.clone().transformDirection(tp.node.matrixWorld) : axis;   // (this pellet's own way)
      if (what || !e[11]) addHole(T, tp, hole, n, way.clone().transformDirection(_m.copy(tp.node.matrixWorld).invert()), wide, !!what, seed);   // (len 1: straight into an open cut, no skin there)
      if (what === 0) { const x = exitOf(T, at.clone().addScaledVector(way, 0.004), way, 0.7), deep = x ? x.t : 0.22; D.tunnels.add(T, at, at.clone().addScaledVector(way, deep), wide); }
      bleeds(T, tp, [hole], n, what ? 0.45 : 0.25, 0.7);
      if (what) { D.emitBlood(at, _v.copy(axis).lerp(out, 0.3).normalize(), 20 + 26 * k, 3.4 + 1.5 * k, 0.55); if (k > 0.5) D.spawnGib(at, _v.copy(axis).multiplyScalar(rnd(1.5, 3)).add(_v2.set(rnd(-0.5, 0.5), rnd(0, 0.8), rnd(-0.5, 0.5)))); }
      else { D.emitBlood(at, out, 9 + 12 * k, 1.5, 0.8); D.playSound('stab', at, 0.6 + 0.5 * k, 1.35); }
      return;
    }
    const pts = addGash(T, tp, hole, n, u, len, wide, what === 2 ? k : 0.9, seed), drops = what === 2 ? 26 + 40 * k : 26;
    bleeds(T, tp, pts, n, what === 2 ? 0.35 + 0.45 * k : 0.4, 1);
    for (let i = 0; i < 4; i++) {   // a sheet of drops off the whole length of the cut, thrown the way the blade went
      const p = tp.node.localToWorld(_q.copy(pts[Math.min(pts.length - 1, Math.floor((i + 0.5) / 4 * pts.length))]));
      D.emitBlood(p, _v.copy(what === 4 ? axis : out).addScaledVector(axis, what === 2 ? 0.8 : 0).setY(out.y + 0.25).normalize(), drops / 4, 1.4 + 2.2 * k, 0.6);
    }
    D.playSound(what === 2 ? 'slice' : 'stab', at, 0.8 + 0.5 * k, 1);
    if (what === 2 && k > 0.5) D.playSound('crunch', at, 0.3 + 0.4 * k, 1.2, 0.02);
  }
  // a hole a player had when they died, on their body (gore/holes.js); way: in the resting shape
  function hole(T, tp, at, n, way, wide, out) {
    draw(T, note(out ? 1 : 0, tp, at, n, way, 0, wide), _v2.copy(way).transformDirection(tp.node.matrixWorld).clone(), 0.15);
  }
  // ... and a gash they had; u: which way it runs, in the part's frame
  function gash(T, tp, at, n, u, len, wide, k) {
    bleeds(T, tp, addGash(T, tp, at, n, u, len, wide, k, Math.abs(Math.sin(at.x * 971 + at.y * 613))), n, 0.25, 0.6);
  }
  // does finish() cut the body there anew, or the last stab go in again (gore/duel.js woundIt)?
  const remakes = (kind) => kind === 'bone' || (!GUN[kind] && !!((SPEC[kind]?.melee && !SPEC[kind].club) || SPEC[kind]?.flies?.cuts));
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
  function sever(T, j, dir, speed, h = null, remote = false) {
    const at = j.b.node.getWorldPosition(new THREE.Vector3()), v = dir.clone().multiplyScalar(Math.min(2.4, 0.32 * speed)).add(_v.set(0, j.kind === 'neck' ? 1.6 : 0.5, 0));
    D.ripApe(T, null, null, j.b, j.a, { cut: true, push: v, remote });
    if (h) D.feel.play(h, 'chop', 0.6);
    return at;
  }
  const jointsOf = (T, tp) => T.ape.joints.filter((j) => j.intact && (j.a === tp || j.b === tp) && T.pieces.includes(j.a) && T.pieces.includes(j.b));
  const capOf = (tp, kind) => tp.kit.caps.find((c) => c.joint === kind);
  const nearestJoint = (T, tp, at) => { let best = null, bd = Infinity; for (const j of jointsOf(T, tp)) { const c = capOf(tp, j.kind), d = c ? c.origin.distanceTo(at) : Infinity; if (d < bd) { bd = d; best = j; } } return best; };
  // the joint a blade through `at` (in the model's frame) on part tp goes through, or null. N: across the cut's plane
  function whereCut(T, tp, at, N, force) {
    for (const j of jointsOf(T, tp)) {
      const c = capOf(tp, j.kind);
      if (!c) continue;
      if (j.kind === 'mid') { if (force >= CUT.half && Math.abs(N.x) > 0.93 && Math.abs(at.x) < 0.03) return j; continue; }
      if (force < 1 || Math.abs(N.dot(c.n)) < (j.kind === 'neck' ? 0.86 : 0.78)) continue;
      const s = _v.subVectors(at, c.origin).dot(c.n), r = Math.max(...c.outline.map((q) => q.length()));
      if (_v.addScaledVector(c.n, -s).length() > r + 0.03) continue;
      const out = j.kind === 'wrist' && tp.kind === 'hand' ? CUT.cuff : j.kind === 'neck' ? CUT.neck : CUT.joint;
      if (s < out && s > -(j.kind === 'neck' ? CUT.neck : CUT.joint)) return j;
    }
    return null;
  }
  // through the flesh, right here. a: along the blade's edge line, lo, hi: how far it reaches from `at` (m)
  const lineOp = (T, tp, at, N, a, lo, hi, v, k) => ({ d: T.ape.id, p: [tp.name], n: N, q: at, a, lo, hi, v, k });
  function through2(T, tp, at, N, a, lo, hi, force, v, k = 0, big = 1) {   // big: x what it takes through a body
    const op = lineOp(T, tp, at, N, a, lo, hi, v, k), S = D.cutting.section(tp, op);
    if (!S || force < CUT.need.find(([m]) => S.area < m)[1] * (S.area > 0.012 ? big : 1)) return null;
    const mid = S.mid && jointsOf(T, tp).find((j) => j.kind === 'mid');
    if (mid) op.p.push((mid.a === tp ? mid.b : mid.a).name);
    return D.cutting.cut(op);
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
          const cooling = t - (F.cut.get(tp) ?? -9) < (sp.again ?? CUT.again);
          F.cut.set(tp, t);
          if (cooling) continue;
          const t0 = h.in === Infinity ? 0 : h.in, t1 = h.out > t0 ? h.out : len;
          const hole = _o.clone().addScaledVector(_d, h.in === Infinity ? h.out : h.in), skin = (h.in === Infinity ? h.nOut : h.n).clone();
          _at.copy(_o).addScaledVector(_d, (t0 + t1) / 2).add(tp.kit.center);
          const ld = _p.copy(_dir).transformDirection(_m).clone();   // (toLocal left the part's inverse in _m)
          _N.crossVectors(_d, ld).normalize();
          if (hits(H, sp, T, tp, hole, skin, _at.clone(), _N.clone(), ld, speed, F, t, _d.clone(), [-(t0 + t1) / 2 - 0.01, len - (t0 + t1) / 2 + 0.01])) break;   // (that body came apart: its parts are other bodies now)
        }
      }
    }
  }
  function hits(H, sp, T, tp, hole, skin, at, N, ld, speed, F, t, a, reach) {
    const k = clamp((speed - sp.speed[0]) / (sp.speed[1] - sp.speed[0]), 0, 1), force = speed / sp.sever, dir = _dir.clone();
    let j = whereCut(T, tp, at, N, force);
    if (j?.kind === 'mid' && force < CUT.half * (sp.big ?? 1)) j = null;
    if (j) {
      for (const q of [j.a, j.b]) F.cut.set(q, t);
      if (j.kind === 'mid' || j.kind === 'neck') for (const q of T.pieces) if (q.kind === 'torso' || q.kind === 'head') F.cut.set(q, t);
      sever(T, j, dir, speed, H.h);
      return true;
    }
    const R = through2(T, tp, at, N, a, reach[0], reach[1], force, dir.clone().multiplyScalar(Math.min(2.4, 0.32 * speed)).add(_v.set(0, 0.5, 0)), 0, sp.big);
    if (R) {
      for (const r of R.done) for (const q of [r.p, ...r.made]) F.cut.set(q, t);
      D.feel.play(H.h, 'chop', R.big ? 1 : 0.4);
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
    D.feel.play(H.h, 'slice', k);
    if (!T.pinned) { const L = T.rag?.linkByPiece.get(tp); if (L) { T.sleeping = false; L.v.addScaledVector(dir, Math.min(2, 0.35 * speed)); D.NET.ownBody?.(T); } }
    const deep = wide * 2.2 + 0.02;
    D.wounds.stabbed(T, tp, mid, skin, 0.35 + 0.65 * k, dir);
    if (sp.blunt) D.breaks?.().hit(tp, mid, dir, k, D.breaks().BREAK.axe);   // (an axe that doesn't go through an arm breaks it)
    if (k > 0.55 && !T.ape.gutsOut) D.wounds.stabbed(T, tp, mid, skin, 1, null);   // (a full swing goes a hand deep)
    if (!T.ape.dead) { const spot = D.wounds.reached(tp, mid, _p.copy(mid).addScaledVector(skin, -deep)); if (spot === 'throat' || (spot === 'brain' && k > 0.7)) kill(T, tp, mid, skin, spot, H.h); }
    return false;
  }
  // ---------- the Jawsaw's chain, running (jawsaw.js) ----------
  // It doesn't need a swing: held in a part it grinds on until it is through, the thicker the longer, in the plane of
  // its bar. a, b: the bar's middle line, up: toward its teeth, N: across the bar, push: how your hand moves it (all
  // world). dt: s of cutting done this frame. Returns how hard it works (0..1)
  const GRIND = { base: 0.08, area: 30, most: 1.15, rest: 0.24, spray: 0.07, gash: 0.3 };   // s to get through anything, more s for each m2 of cut, at most, s until it bites into what it just cut, s between sprays and between gashes
  function saw(H, sp, a, b, up, across, push, dt) {
    const S = (H.sawing ??= new Map()), t = now(), len = a.distanceTo(b), ax = b.clone().sub(a).divideScalar(len);
    let load = 0;
    for (const [tp, s] of S) if (t - s.last > 0.35 && !(s.rest > t)) S.delete(tp);
    for (const T of bodies()) {
      if (T.obj.position.distanceToSquared(_v.lerpVectors(a, b, 0.5)) > 1.3) continue;
      for (const tp of T.pieces.slice()) {
        let h = null;
        for (const e of [0, 0.8, -0.8]) { toLocal(tp, _A.copy(a).addScaledVector(up, e * sp.high), ax); if ((h = through(tp.kit, _o, _d, len))) break; }
        if (!h) continue;
        const s = S.get(tp) ?? { t: 0, need: 0, last: t, rest: 0, fx: 0, gash: 0, look: 0 };
        S.set(tp, s);
        s.last = t;
        if (T.drive) T.bladeAt = D.react.now;   // (it can't walk off with that in it)
        if (s.rest > t) continue;
        load = 1;
        s.t += dt;
        const t0 = h.in === Infinity ? 0 : h.in, t1 = h.out > t0 ? h.out : len, skin = (h.in === Infinity ? h.nOut : h.n).clone(), hole = _o.clone().addScaledVector(_d, h.in === Infinity ? h.out : h.in);
        const at = _o.clone().addScaledVector(_d, (t0 + t1) / 2).add(tp.kit.center), N = across.clone().transformDirection(_m), a1 = _d.clone(), go = push.clone().addScaledVector(up, -0.4).normalize(), world = tp.node.localToWorld(hole.clone());
        if (t > s.look) { s.look = t + 0.2; const c = D.cutting.section(tp, lineOp(T, tp, at, N, a1, -1, 1, go, 0)); s.need = c ? Math.min(GRIND.most, GRIND.base + GRIND.area * c.area) : 0.4; }
        if (t > s.fx) {   // meat thrown back off the teeth, up and toward you
          s.fx = t + GRIND.spray;
          D.emitBlood(world, _v.copy(ax).multiplyScalar(-0.7).addScaledVector(up, 0.8).add(_v2.set(rnd(-0.3, 0.3), rnd(0, 0.4), rnd(-0.3, 0.3))).normalize(), 13, 3.1, 0.55);
          if (Math.random() < 0.22) D.spawnGib(world, _v.copy(ax).multiplyScalar(rnd(-2.4, -0.6)).addScaledVector(up, rnd(0.8, 2.4)));
          if (Math.random() < 0.55) D.playSound(Math.random() < 0.3 ? 'crunch' : 'squish', world, 0.5, 0.7 + Math.random() * 0.5);
          fresh.push({ at: world.clone(), k: 0.35 });
        }
        if (t > s.gash) {
          s.gash = t + GRIND.gash;
          const u = N.clone().cross(skin).normalize(), small = ROUND[tp.kind] < 0.1;
          if (u.lengthSq() > 0.5) wound(T, [note(2, tp, hole, skin, u, small ? 0.05 : 0.13, small ? 0.008 : 0.013)], go, 0.6);
          D.wounds.stabbed(T, tp, hole, skin, 0.7, go);
          if ((T.pinned || T.drive) && !T.ape.dead) T.spasm = Math.max(T.spasm ?? 0, 0.5);
        }
        const L = T.pinned ? null : T.rag?.linkByPiece.get(tp);
        if (L) { T.sleeping = false; L.v.multiplyScalar(Math.exp(-dt * 7)).add(_v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(9 * dt)); D.NET.ownBody?.(T); }
        if (s.t < s.need) continue;
        // through
        const j = whereCut(T, tp, at, N, 9), v = go.clone().multiplyScalar(0.9).add(_v.set(0, 0.5, 0));
        if (j) sever(T, j, go, 2.6, H.h);
        const R = j ? null : through2(T, tp, at, N, a1, -1, 1, 9, v);
        if (!j && !R) { s.t = s.need * 0.6; continue; }
        const rest = (q) => S.set(q, { ...s, t: 0, last: t, rest: t + GRIND.rest, look: 0, gash: 0 });
        for (const q of j ? [j.a, j.b] : R.done.flatMap((r) => [r.p, ...r.made])) rest(q);
        D.pulse(H.h, 1, 200);
        D.playSound('crunch', world, 1, 0.8);
        break;   // (that body came apart: its parts are other bodies now)
      }
    }
    return load;
  }
  function kill(T, tp, hole, n, spot, h) {
    if (T.ape.dead) return;
    D.wounds.lethal(T, tp, hole, n, spot);
    D.send({ k: 'k', d: T.ape.id, p: tp.name, h: mm(hole), n: mm(n), s: spot });
    if (h) D.feel.play(h, 'kill');
    D.NET.ownBody?.(T);   // it falls the way it falls here, for everyone
  }
  // the point goes in: it stays in until you pull it out
  function thrust(H, F, { T, tp, hole, n }, axis, speed) {
    const k = clamp((speed - CUT.thrust) / 3.5, 0, 1), edge = new THREE.Vector3(1, 0, 0).transformDirection(H.mesh.matrixWorld).applyQuaternion(tp.node.getWorldQuaternion(new THREE.Quaternion()).invert());
    const u = edge.addScaledVector(n, -edge.dot(n));
    if (u.lengthSq() < 0.05) u.set(0, 1, 0).addScaledVector(n, -n.y);
    wound(T, [note(3, tp, hole, n, u.normalize(), 0.052, 0.006)], axis, k);
    D.wounds.stabbed(T, tp, hole, n, 0.5 + 0.5 * k, axis);
    D.feel.play(H.h, k > 0.5 ? 'stabbone' : 'stab', k);
    const L = T.pinned || T.drive ? null : T.rag?.linkByPiece.get(tp);
    if (L) { T.sleeping = false; L.v.addScaledVector(axis, Math.min(2, 0.4 * speed)); }
    F.in = { tp, hole, n, s: 0, out: false, last: null, pin: { L: null, r: new THREE.Vector3(), at: new THREE.Vector3(), vel: new THREE.Vector3(), fmax: CUT.pull } };
  }
  // Shady, Dec 22: "if you keep a sword in the body you can hold entire body and if you point the sword up with a body
  // attached it moves down". The part the blade is in follows the blade as if it were one piece with it (index.html
  // stepRagdoll, b.spit), the rest hangs off it. It can still slide along the blade and swing round it.
  const _bq = new THREE.Quaternion(), _ti = new THREE.Quaternion(), _la = new THREE.Vector3(), _h = new THREE.Vector3(), _cm = new THREE.Vector3(), _up = new THREE.Vector3();
  function carry(H, F, S, T, b, len, dt) {
    const L = T.rag?.linkByPiece.get(S.tp), pc = L?.parts.find((q) => q.piece === S.tp);
    if (!pc) { F.in = null; return; }
    H.mesh.getWorldQuaternion(_bq); _ti.copy(_bq).invert();
    _la.copy(_ax).applyQuaternion(_ti);                 // the blade's line in its own frame
    const r = _v2.copy(S.hole).add(pc.off);
    let C = S.carry;
    if (!C || C.L !== L) {   // it is taken along from where it is now
      C = S.carry = { L, x: L.x.clone().sub(b).applyQuaternion(_ti), q: _ti.clone().multiply(L.q), roll: 0, slid: 0, was: null, spit: { L, x: new THREE.Vector3(), q: new THREE.Quaternion() } };
    }
    // how fast the blade moves along itself
    const va = C.was ? _v.subVectors(b, C.was).dot(_ax) / Math.max(dt, 1e-3) : 0;
    C.was = (C.was ?? new THREE.Vector3()).copy(b);
    // (hole: from the point of the blade back to where it goes in)
    _h.copy(r).applyQuaternion(C.q).add(C.x);
    const s = -_h.dot(_la), steep = Math.abs(_ax.y), least = _ax.y > 0 ? CUT.hold : CUT.off, was = S.s;
    let slip = 0;                                        // + deeper onto the blade
    if (steep > least) slip += Math.sign(_ax.y) * CUT.slide * (0.25 + 0.75 * (steep - least) / (1 - least)) * (0.55 + 0.45 * Math.sin(S.t * 9) ** 2);
    if (Math.abs(va) > CUT.yank) slip += Math.sign(va) * (Math.abs(va) - CUT.yank);
    S.t += dt;
    let to = s + slip * dt + (C.push ?? 0);
    C.push = 0;
    to = Math.min(to, len);
    S.s = to; S.len = len;
    C.x.addScaledVector(_la, s - to);
    // onto the blade's line, if it was taken a little beside it
    _h.copy(r).applyQuaternion(C.q).add(C.x);
    _h.addScaledVector(_la, -_h.dot(_la));
    C.x.addScaledVector(_h, -Math.min(1, dt * 10));
    // it hangs with its weight below the blade: swings round it
    let M = 0; _cm.set(0, 0, 0);
    for (const K of T.rag.links) { M += K.mass; _cm.addScaledVector(K.x, K.mass); }
    _cm.divideScalar(M).sub(b); _cm.addScaledVector(_ax, -_cm.dot(_ax));
    _up.set(0, -9.8, 0).addScaledVector(_ax, 9.8 * _ax.y);
    const I = _cm.lengthSq() + 0.05;
    C.roll += (_v.crossVectors(_cm, _up).dot(_ax) / I) * dt;
    C.roll *= Math.exp(-dt * 3.2);
    _rq.setFromAxisAngle(_la, C.roll * dt);
    C.x.applyQuaternion(_rq); C.q.premultiply(_rq).normalize();
    // where that puts it
    C.spit.x.copy(C.x).applyQuaternion(_bq).add(b); C.spit.q.copy(_bq).multiply(C.q);
    C.spit.pushed = (v) => { C.push = clamp(v.dot(_h.subVectors(b, H.fleshA)) / Math.max(1e-3, b.distanceTo(H.fleshA)), -0.2, 0.2) * -1; };
    T.spit = C.spit; C.T = T;
    T.sleeping = false;
    D.NET.ownBody?.(T);
    // wet noises and blood on the way
    C.slid += Math.abs(S.s - was);
    if (Math.abs(S.s - was) > 1e-4) D.feel.rub(H.h, 'flesh', 0.6, (S.s - was) / Math.max(dt, 1e-3));
    if (C.slid > 0.055) {
      C.slid = 0;
      const hole = S.tp.node.localToWorld(_q.copy(S.hole));
      D.playSound('squish', hole, 0.35 + 0.3 * Math.min(1, Math.abs(slip)), 0.75 + Math.random() * 0.3);
      D.emitBlood(hole, _v.set(0, -1, 0).addScaledVector(_ax, -0.5), 7, 0.5, 0.35);
    }
    if (S.s < 0.004) { T.spit = null; pullOut(H, F, T, 0); }
  }
  function stuck(H, F, a, b, dt) {
    const S = F.in, T = D.bodyOfPiece(S.tp), len = a.distanceTo(b) + 0.03;
    if (!T) { F.in = null; return; }
    _ax.subVectors(b, a).normalize();
    H.fleshA = (H.fleshA ?? new THREE.Vector3()).copy(a);
    S.t ??= 0;
    const hole = S.tp.node.localToWorld(_at.copy(S.hole)), depth = _v.subVectors(b, hole).dot(_ax), side = _v.addScaledVector(_ax, -depth).length();
    // off its feet: the blade is through it and moves away sideways. Anything lying about comes along at once
    if (T.drive) T.bladeAt = D.react.now;   // (it can't walk off with that in it)
    if ((T.pinned || T.drive) && depth > CUT.carry && side > CUT.lift && T.rag) { D.ragFromNodes(T); T.pinned = false; T.stand = null; T.drive = null; T.sleeping = false; }
    const mine = T.rag && !T.pinned && !T.drive && !T.netHeld && !(T.primary && T.primary.ragLink === T.rag.linkByPiece.get(S.tp)) && (!T.spit || T.spit === S.carry?.spit);
    const going = S.t < CUT.entry && !S.carry;   // (the push that brought it in goes on: the body's own weight holds it against the point)
    S.t += S.carry ? 0 : dt;
    if (going && T.rag && !T.pinned) for (const K of T.rag.links) { const w = K.v.dot(_ax); if (w > 0) K.v.addScaledVector(_ax, -w * (1 - Math.exp(-dt * 90))); }
    if (!S.carry && !going && (depth < -0.004 || side > CUT.tear)) { pullOut(H, F, T, depth < -0.004 ? 0 : 1); return; }
    if (!T.ape.dead) { const spot = D.wounds.reached(S.tp, S.hole, S.tp.node.worldToLocal(_p.copy(b))); if (spot) kill(T, S.tp, S.hole, S.n, spot, H.h); }
    if (depth > (S.deep ?? 0) + 0.04) { S.deep = Math.min(len, depth); wet(hole, 0.35, { run: S.deep }); }   // (the deeper it goes the more of it is bloody)
    if (!S.out && depth > 0.07) {   // has the point come out of the other side?
      const e = exitOf(T, _q.copy(hole).addScaledVector(_ax, 0.015).clone(), _ax.clone(), len);
      if (e && depth > e.t + 0.03) { S.out = true; _v.set(0, 1, 0).addScaledVector(e.n, -e.n.y); if (_v.lengthSq() < 0.05) _v.set(1, 0, 0); wound(T, [note(4, e.tp, e.hole, e.n, _v.normalize().clone(), 0.045, 0.006)], _ax.clone(), 0.6); D.feel.play(H.h, 'thread', 1); }
    }
    if (Math.random() < dt * 5) D.emitBlood(hole, _v.set(0, -1, 0), 1, 0.15, 0.1);
    if (mine && (S.carry || depth > CUT.carry)) { carry(H, F, S, T, b, len, dt); return; }
    S.carry = null;
    const was = S.s;
    S.s = Math.min(len, Math.max(0, depth, Math.min(S.s, depth + CUT.stick)));
    if (Math.abs(S.s - was) > 1e-4) D.feel.rub(H.h, 'flesh', 0.5, (S.s - was) / Math.max(dt, 1e-3));
    _p.copy(b).addScaledVector(_ax, -S.s);
    if (S.last) S.pin.vel.subVectors(_p, S.last).divideScalar(Math.max(dt, 1e-3)); else S.pin.vel.set(0, 0, 0);
    S.last = (S.last ?? new THREE.Vector3()).copy(_p);
    if (T.pinned || T.drive || T.netHeld) return;
    const L = T.rag?.linkByPiece.get(S.tp), pc = L?.parts.find((q) => q.piece === S.tp);
    if (!pc) { F.in = null; return; }
    S.pin.L = L; S.pin.r.copy(S.hole).add(pc.off); S.pin.at.copy(_p);
    (T.stabPins ??= []).push(S.pin);
    T.sleeping = false;
    D.NET.ownBody?.(T);
  }
  // the part of a body that sits on this blade as far as it goes, as points in the weapon's own frame (arms.js keepOut):
  // it can't go deeper on, so it stops the blade where it lands. Not that far on yet, the blade goes through it instead
  // how far the body on it has to be held up to stay out of the ground (index.html stepRagdoll)
  const liftOf = (H) => H.flesh?.in?.carry?.T?.lift ?? null;
  const onIt = [];
  function onBlade(H) {
    const S = H.flesh?.in, C = S?.carry;
    if (!C || S.s < (S.len ?? Infinity) - 0.02) return null;
    onIt.length = 0;
    const sp = SPEC[H.kind], k = H.mesh.getWorldScale(_q).x || 1, tip = sp.line ? [...sp.line[1]] : [sp.tip ?? sp.edge ?? 0.01, sp.blade[1]];
    for (const s of C.L.samples) { _p.copy(s).applyQuaternion(C.q).add(C.x).divideScalar(k); onIt.push(_p.x + tip[0], _p.y + tip[1], _p.z); }
    return onIt;
  }
  function pullOut(H, F, T, torn) {
    const S = F.in;
    F.in = null;
    if (T.spit === S.carry?.spit) T.spit = null;
    F.cut.set(S.tp, now());
    const at = S.tp.node.localToWorld(_q.copy(S.hole)).clone(), out = S.n.clone().transformDirection(S.tp.node.matrixWorld);
    D.emitBlood(at, out, torn ? 60 : 38, torn ? 3 : 2.4, torn ? 0.8 : 0.45);
    D.playSound('suck', at, 0.95, torn ? 0.8 : 1);
    wet(at, 0.8, { run: S.deep ?? 0.1 });
    D.feel.play(H.h, 'suck', torn ? 1 : 0.5);
    if (torn) D.wounds.stabbed(T, S.tp, S.hole, S.n, 1, null);
  }
  // you let go of it in there: it stays in. For the item (arms.js): where in which part it sits
  function leave(H) {
    const S = H.flesh?.in, T = S && D.bodyOfPiece(S.tp);
    if (!T || S.s < CUT.carry) return null;
    if (T.spit === S.carry?.spit) T.spit = null;
    H.flesh.in = null;
    H.mesh.updateWorldMatrix(true, false);
    _m.copy(S.tp.node.matrixWorld).invert().multiply(H.mesh.matrixWorld).decompose(_p, _rq, _q);
    D.playSound('squish', S.tp.node.localToWorld(_q.copy(S.hole)), 0.4, 0.8);
    return { d: T.ape.id, p: S.tp.name, m: mm(_p), q: _rq.toArray().map((v) => Math.round(v * 1e4) / 1e4), h: mm(S.hole), n: mm(S.n), s: Math.round(S.s * 1000) };
  }
  const partOf = (I) => { const tp = D.findPiece(I.d, I.p); return tp?.node.parent ? tp : null; };
  // moves the thing left in a body along with it; false: that part is gone
  function lodged(I, mesh) {
    const tp = partOf(I);
    if (!tp) return false;
    tp.node.updateWorldMatrix(true, false);
    tp.node.getWorldQuaternion(_rq);
    mesh.position.copy(V(I.m, 0)).applyMatrix4(tp.node.matrixWorld);
    mesh.quaternion.fromArray(I.q).normalize().premultiply(_rq);
    return true;
  }
  // you took hold of it again
  function retake(H, I) {
    const tp = partOf(I);
    if (!tp) return;
    H.flesh ??= { cut: new Map(), in: null };
    H.flesh.in = { tp, hole: V(I.h, 0), n: V(I.n, 0), s: I.s / 1000, out: true, last: null, pin: { L: null, r: new THREE.Vector3(), at: new THREE.Vector3(), vel: new THREE.Vector3(), fmax: CUT.pull } };
    D.playSound('squish', H.h.pos, 0.5, 0.9);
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
        list.push(note(0, tp, hole, n, _v.copy(h.d).applyQuaternion(_rq.copy(tp.node.getWorldQuaternion(_rq)).invert()), h.open ? 0.001 : 0, g.hole));
        if (e && (!g.off || h.k > 0.75)) list.push(note(1, e.tp, e.hole, e.n, ZERO, 0, g.exit));
        const p = parts.get(tp) ?? parts.set(tp, { tp, n: 0, k: 0, at: new THREE.Vector3(), h }).get(tp);
        p.n++; p.k += h.k; p.at.add(hole);
        if (!spot) { const s = D.wounds.reached(tp, hole, tp.node.worldToLocal(at.clone().addScaledVector(h.d, e ? e.t : 0.2))); if (s && (!g.off || h.k > 0.5)) { spot = s; lethal = h; } }
        if (!spot && g.head && (tp.kind === 'head' || tp.kind === 'skull')) { spot = 'brain'; lethal = h; }   // (a rifle: any hit in the head)
      }
      wound(T, list, d, kind === 'shotgun' ? 0.7 : 0.8);
      const alive = !T.ape.dead;
      for (const p of parts.values()) {   // what it did, and the shove
        for (let i = 0; i < p.n; i++) D.wounds.stabbed(T, p.tp, p.h.hole, p.h.n, g.hurt, i ? null : d);
        if (!T.pinned) { const L = T.rag?.linkByPiece.get(p.tp); if (L) { T.sleeping = false; L.v.addScaledVector(d, Math.min(4.5, g.push * p.k * Math.min(2.5, 3 / Math.max(0.6, L.mass)))); D.NET.ownBody?.(T); } }
      }
      if (!g.off) for (const h of hs) { const w = h.tp.node.localToWorld(h.hole.clone()); if (D.bodyOfPiece(h.tp)) D.breaks?.().shot(h.tp, w, w.clone().addScaledVector(h.d, 0.2), h.d); }
      const at = lethal?.tp;
      if (g.off) blast(T, [...parts.values()], d, g);
      if (spot && alive && !T.ape.dead) { const B = D.bodyOfPiece(at); if (B) kill(B, at, lethal.hole, lethal.n, spot); }
      if (alive && T.ape.dead) killed = true;
    }
    return killed;
  }
  // Most of a shotgun's load in one place (Shady, Dec 22: "make it so part affected by a shotgun go flying"): what it hit
  // is blown off right there and flies, in pieces. A left and a right half are one place while they hang together.
  function blast(T, parts, d, g) {
    const places = new Map();
    for (const p of parts) {
      const key = ROUND[p.tp.kind] > 0.1 ? p.tp.kind : p.tp.name, q = places.get(key) ?? places.set(key, { tp: p.tp, most: 0, n: 0, k: 0, at: new THREE.Vector3() }).get(key);
      q.at.add(p.at).addScaledVector(p.tp.kit.center, p.n); q.n += p.n; q.k += p.k;
      if (p.n > q.most) { q.most = p.n; q.tp = p.tp; }
    }
    for (const q of [...places.values()].sort((a, b) => b.k - a.k)) {
      const B = D.bodyOfPiece(q.tp);
      if (B && q.k >= g.off) blowOff(B, q.tp, q.at.divideScalar(q.n), d, q.k >= g.whole);
    }
  }
  const END = { hand: ['wrist', null], forearm: ['elbow', 'wrist'], upperarm: ['shoulder', 'elbow'] };
  // at: where, in the model's frame; whole: all of the load; tag: another player's body, cut the same on every screen
  function blowOff(T, tp, at, d, whole, tag = null) {
    let n = 0;
    const p = tp.node.localToWorld(at.clone().sub(tp.kit.center)), ape = T.ape, fly = (k, up) => d.clone().multiplyScalar(k).add(_v.set(rnd(-0.6, 0.6), up, rnd(-0.6, 0.6)));
    const go = (q, N, o, v) => {   // a cut across piece q at o
      const B = D.bodyOfPiece(q), a = _v2.set(Math.abs(N.x) < 0.7 ? 1 : 0, Math.abs(N.x) < 0.7 ? 0 : 1, 0).cross(N).normalize().clone(), op = { d: ape.id, p: [q.name], n: N.clone(), q: o.clone(), a, lo: -1, hi: 1, v, k: 1 };
      const S = B && D.cutting.section(q, op), mid = S?.mid && jointsOf(B, q).find((j) => j.kind === 'mid');
      if (!S) return null;
      if (mid) op.p.push((mid.a === q ? mid.b : mid.a).name);
      return tag ? D.cutting.run({ ...op, t: tag + n++ }, { remote: true }) : D.cutting.cut(op);
    };
    const ends = END[tp.kind];
    if (ends) {
      const m = tp.kit.marks ?? Object.fromEntries(tp.kit.caps.map((c) => [c.joint, c.pivot ?? c.origin])), A = m[ends[0]] ?? tp.kit.center, B = (ends[1] && m[ends[1]]) ?? tp.kit.com ?? tp.kit.center, N = B.clone().sub(A).normalize();
      const r = go(tp, N, at.clone().addScaledVector(N, -0.025), fly(5.5, 1.6));
      if (r) { const q = r.done[0].made.find((x) => x.up > 0) ?? r.done[0].made[0]; if (q) go(q, N, at.clone().addScaledVector(N, 0.035), fly(7, 2.4)); }   // (and what was right in the way is a lump of its own)
      else { const j = nearestJoint(T, tp, at); if (j) sever(T, j, d, 9, null, !!tag); }
    } else if (tp.kind === 'head' || tp.kind === 'skull') {   // the top of it is gone, in two halves
      const neck = capOf(tp, 'neck')?.origin.y ?? -9, low = at.y < neck + 0.085, side = _p.copy(d).applyQuaternion(tp.node.getWorldQuaternion(_rq).invert());
      const r = low ? null : go(tp, _v.set(-side.x * 0.35, 1, -side.z * 0.35).normalize().clone(), at.clone().setY(at.y - 0.025), fly(5, 2.6));
      const j = !r && jointsOf(T, tp).find((x) => x.kind === 'neck');
      if (j) sever(T, j, d, 9, null, !!tag);
      const top = r?.done.flatMap((x) => x.made)[0] ?? tp, B = D.bodyOfPiece(top), mid = B && jointsOf(B, top).find((x) => x.kind === 'mid');
      if (mid && (r || j)) sever(B, mid, d, 7, null, !!tag);
    } else {
      if (whole) go(tp, _v.set(0.12, 1, 0.1).normalize().clone(), at, fly(4.2, 1.2));
      const B = D.bodyOfPiece(tp);
      if (B && !ape.dead) { if (tag) D.wounds.kill(B, d); else kill(B, tp, at.clone().sub(tp.kit.center), d.clone().negate().applyQuaternion(tp.node.getWorldQuaternion(_rq).invert()), 'chest'); }
      if (!ape.gutsOut && !tag && D.bodyOfPiece(tp)) D.wounds.stabbed(D.bodyOfPiece(tp), tp, at.clone().sub(tp.kit.center), d.clone().negate(), 1, null);
    }
    // all of it is thrown, the lighter the further
    for (const b of D.bodies) if (b.ape === ape && b.rag && !b.pinned && !b.primary && ape.dead) { b.sleeping = false; for (const L of b.rag.links) if (L.x.distanceToSquared(p) < 0.5) L.v.addScaledVector(d, ends ? 1.2 : 2.6).add(_v.set(rnd(-0.5, 0.5), rnd(0.2, 0.8), rnd(-0.5, 0.5))); }
    D.emitBlood(p, d, 90, 4.4, 0.9);
    D.emitBlood(p, _v.copy(d).negate().setY(0.6).normalize(), 30, 2, 1.2);
    for (let i = 0; i < 8; i++) D.spawnGib(p, _v.copy(d).multiplyScalar(rnd(1.5, 5.5)).add(_v2.set(rnd(-1.6, 1.6), rnd(0.3, 2.4), rnd(-1.6, 1.6))));
    D.playSound('snap', p, 1.2, 0.75);
    D.playSound('rip', p, 0.9, 1.1);
    D.playSound('drip', p, 0.8, 0.9, 0.5);
    D.playSound('splat', p, 1.1, 0.8);
  }

  // ---------- clubs, what flies, explosions (Shady, Dec 23: "add moreeeee weapons") ----------
  // a club in your hand, this frame: it breaks what it runs into (gore/punch.js does the knock), nails leave holes, a
  // hard swing of the hammer bursts it. pa..a, pb..b: how its head moved
  function club(H, sp, pa, pb, a, b, speed) {
    const F = (H.flesh ??= { cut: new Map(), in: null }), t = now(), C = sp.club;
    if (speed < sp.speed[0] * 0.85) return;
    let best = null;
    for (let i = 0; i <= 3; i++) {
      _A.lerpVectors(pa, pb, i / 3); _dir.lerpVectors(a, b, i / 3).sub(_A);
      const len = _dir.length();
      if (len < 1e-4) continue;
      const d = _dir.divideScalar(len).clone(), h = ray(_A.clone(), d, len + C.r, 0.04);
      if (h && (!best || h.t < best.h.t)) best = { h, d };
    }
    if (!best) return;
    const { h, d } = best, { T, tp, hole, n } = h, ape = T.ape, was = F.cut.get(ape) ?? -9;
    F.cut.set(ape, t);
    if (t - was < CUT.again) return;
    const k = clamp((speed - sp.speed[0]) / (sp.speed[1] - sp.speed[0]), 0, 1), at = tp.node.localToWorld(hole.clone());
    D.blow({ T, tp, hole, n }, H.h, d, k, C.power);
    wet(at, 0.15 + (C.smash && k > C.smash ? 0.85 : 0.55) * k);
    if (C.nails) {
      const list = [], way = d.clone().applyQuaternion(tp.node.getWorldQuaternion(_rq).invert());
      for (let i = 0; i < C.nails; i++) {
        _q.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).addScaledVector(n, -_q.dot(n)).normalize().multiplyScalar(0.02 * i + 0.004);
        const p = through(tp.kit, _o.copy(hole).add(_q).addScaledVector(n, 0.06), _d.copy(n).negate(), 0.12);
        if (p && p.in !== Infinity) list.push(note(0, tp, _o.clone().addScaledVector(_d, p.in), p.n.clone(), way, 0, 0.0045));
      }
      if (list.length) wound(T, list, d, 0.3 * k);
      D.wounds.stabbed(T, tp, hole, n, 0.3 * k, null);
    }
    if (C.smash && k > C.smash) {
      const B = D.bodyOfPiece(tp), big = tp.kind === 'torso' || tp.kind === 'belly';
      if (!big && B) blowOff(B, tp, hole.clone().add(tp.kit.center), d, false);
      else D.emitBlood(at, d, 70, 3.4, 1);
      if (big || tp.kind === 'head' || tp.kind === 'skull') dies(ape, d.clone().multiplyScalar(2.2).setY(1), 'fist');
    }
    shove(ape, at, 0.9, (L) => _v.copy(d).multiplyScalar(C.power * 0.8 * (0.4 + 0.6 * k)));
  }
  // dead, here and for the others; whatever is left of it with a chest falls
  function dies(ape, push, how) {
    if (ape.dead) return;
    const B = D.bodies.find((x) => x.ape === ape && x.pieces.some((p) => p.kind === 'torso')) ?? D.bodies.find((x) => x.ape === ape);
    if (!B) return;
    D.wounds.kill(B, push);
    D.send({ k: 'k', d: ape.id, p: B.pieces[0].name, s: how });
    D.NET.ownBody?.(B);
  }
  // everything loose of that ape within r of p is thrown: v(link) m/s
  function shove(ape, p, r, v) {
    for (const b of D.bodies) {
      if (b.ape !== ape || !b.rag || b.pinned || b.netHeld) continue;
      let any = false;
      if (b.drive) { const L = b.drive.L; if (L.x.distanceTo(p) < r && v(L).length() > 2.2) { D.react.stop(b); L.kin = false; } }   // (off its hands: it gets going again where it lands)
      for (const L of b.rag.links) if (!L.kin && L.x.distanceTo(p) < r) { L.v.add(v(L)).clampLength(0, 11); any = true; }
      if (any) { b.sleeping = false; if (!b.primary) D.NET.ownBody?.(b); }
    }
  }
  // a point went in while it flew (spear, bolt): the wound, what it reaches, and where the thing sits now (as leave()).
  // mesh: placed where it stops; deep: m it is in
  function impale({ T, tp, hole, n }, mesh, axis, deep, k) {
    tp.node.updateWorldMatrix(true, false); mesh.updateWorldMatrix(true, false);
    const at = tp.node.localToWorld(hole.clone()), u = new THREE.Vector3(0, 1, 0).addScaledVector(n, -n.y);
    if (u.lengthSq() < 0.05) u.set(1, 0, 0).addScaledVector(n, -n.x);
    const list = [note(3, tp, hole, n, u.normalize(), 0.04, 0.006)], e = exitOf(T, at.clone().addScaledVector(axis, 0.015), axis, 0.7);
    _m.copy(tp.node.matrixWorld).invert().multiply(mesh.matrixWorld).decompose(_p, _rq, _q);
    const sits = { d: T.ape.id, p: tp.name, m: mm(_p), q: _rq.toArray().map((v) => Math.round(v * 1e4) / 1e4), h: mm(hole), n: mm(n), s: Math.round(deep * 1000) };
    if (e && deep > e.t + 0.03) { _v.set(0, 1, 0).addScaledVector(e.n, -e.n.y); if (_v.lengthSq() < 0.05) _v.set(1, 0, 0); list.push(note(4, e.tp, e.hole, e.n, _v.normalize().clone(), 0.035, 0.005)); }
    wound(T, list, axis, k);
    D.wounds.stabbed(T, tp, hole, n, 0.6 + 0.4 * k, axis);
    const spot = T.ape.dead ? null : D.wounds.reached(tp, hole, tp.node.worldToLocal(at.clone().addScaledVector(axis, deep)));
    if (spot) kill(T, tp, hole, n, spot);
    shove(T.ape, at, 0.5, () => _v.copy(axis).multiplyScalar(2.6 * k));
    return sits;
  }
  // a saw disc goes through, flat along d, right where it hits
  function slice({ T, tp, hole }, d, speed) {
    const at = hole.clone().add(tp.kit.center), inv = tp.node.getWorldQuaternion(new THREE.Quaternion()).invert(), ld = d.clone().applyQuaternion(inv), N = new THREE.Vector3(0, 1, 0).applyQuaternion(inv);
    N.addScaledVector(ld, -N.dot(ld)).normalize();
    const a = N.clone().cross(ld).normalize(), v = d.clone().multiplyScalar(Math.min(2.6, speed * 0.2)).setY(1), j = whereCut(T, tp, at, N, 1.2);
    if (j && j.kind !== 'mid') { sever(T, j, d, 7); return; }
    if (through2(T, tp, at, N, a, -0.4, 0.4, 9, v)) return;
    wound(T, [note(2, tp, hole, N.clone(), a, 0.12, 0.01)], d, 0.8);
  }
  // an explosion at p, r m wide: the parts closest to it are blown off (one a frame), what is alive that close dies,
  // everything loose is thrown. clear(a, b): no wall between
  const jobs = [];
  function explode(p, r, clear) {
    const near = new Map(), at = p.clone();
    for (const T of bodies()) for (const tp of T.pieces) {
      const c = tp.node.getWorldPosition(new THREE.Vector3()), d = c.distanceTo(at);
      if (d > r || !clear(at, c)) continue;
      const e = near.get(T.ape) ?? near.set(T.ape, { list: [], d: Infinity }).get(T.ape);
      e.list.push({ tp, d, c }); e.d = Math.min(e.d, d);
    }
    const parts = [];
    for (const [ape, e] of near) {
      const away = (c, k) => c.clone().sub(at).normalize().multiplyScalar(k), seen = new Set();
      for (const q of e.list.sort((x, y) => x.d - y.d)) {
        const key = /torso|belly|head|skull/.test(q.tp.kind) ? q.tp.kind : q.tp.name;
        if (q.d > r * 0.34 || seen.size > 2 || seen.has(key)) continue;
        seen.add(key); parts.push(q);
      }
      const c = e.list[0].c;
      if (e.d < r * 0.5) jobs.push(() => dies(ape, away(c, 3).setY(2.2), 'blast'));
      else if (!ape.dead) { const T = D.bodyOfPiece(e.list[0].tp); if (T) D.wounds.stabbed(T, e.list[0].tp, new THREE.Vector3(), away(c, 1), 0.6, away(c, 1)); }
    }
    for (const q of parts.sort((x, y) => x.d - y.d).slice(0, 5)) jobs.unshift(() => { const B = D.bodyOfPiece(q.tp); if (B) blowOff(B, q.tp, q.tp.kit.center.clone(), q.c.clone().sub(at).normalize(), q.d < r * 0.2); });
    jobs.push(() => { for (const ape of near.keys()) shove(ape, at, r, (L) => { const d = L.x.distanceTo(at); return _v.subVectors(L.x, at).normalize().multiplyScalar(8.5 * (1 - d / r)).add(_v2.set(0, 3.2 * (1 - d / r), 0)); }); });
  }

  // ---------- a player killed by a weapon: what it does to the body they leave (the same on every screen) ----------
  // kind: the weapon; part: 'head', 'body', 'L' or 'R'; at, dir: where and which way (world)
  function finish(b, kind, part, at, dir) {
    const j = (name) => b.ape.joints.find((x) => x.name === name && x.intact), push = dir.clone().multiplyScalar(1.6).setY(1.5);
    const near = (list) => list.map((q) => [q, q.node.getWorldPosition(_v).distanceTo(at)]).sort((x, y) => x[1] - y[1])[0]?.[0];
    if (SPEC[kind]?.burns) { D.wounds.kill(b); ignite(b); return; }
    const blown = !!SPEC[kind]?.boom || (kind === 'hammer' && part !== 'body');
    if (kind === 'fist' || (SPEC[kind]?.club && !blown)) { D.wounds.kill(b, push); return; }   // (dying.js bleeds the mouth)
    const holes = !!GUN[kind] && !GUN[kind].off, gun = holes || kind === 'shotgun' || blown, side = part === 'L' || part === 'R' ? part : null;
    const rest = () => { const r = D.bodies.filter((x) => x.ape === b.ape).find((x) => x.pieces.some((p) => p.kind === 'torso')); if (r && !b.ape.dead) D.wounds.kill(r, push); };
    if (!holes) {   // cut, or blown apart, where the last hit was
      const tp = near(b.pieces.filter((p) => (side ? p.side === side && /arm|hand/.test(p.kind) : p.kind === (part === 'head' ? 'head' : 'torso')))) ?? b.pieces[0], bx = tp.kit.box;
      b.obj.updateMatrixWorld(true);
      const o = tp.node.worldToLocal(at.clone()).clamp(_v.copy(bx.min).multiplyScalar(0.7), _v2.copy(bx.max).multiplyScalar(0.7)).add(tp.kit.center);
      if (gun) { blowOff(b, tp, o, dir, part === 'body', 'w'); rest(); return; }
      // the plane the blade went through: along the way it flew, level for a swing from the side, upright for one from above
      const ld = dir.clone().applyQuaternion(tp.node.getWorldQuaternion(_rq).invert()), tilt = ((o.x * 7919 + o.y * 5417) % 1) * 0.5, N = new THREE.Vector3(tilt, 1, 0);
      N.addScaledVector(ld, -N.dot(ld));
      const chop = N.length() < 0.45, c = side ? null : chop ? j('mid_torso') : part === 'head' && o.y < (capOf(tp, 'neck')?.origin.y ?? 0) + 0.09 ? j('neck_L') ?? j('neck_R') : null;
      if (side) { const [a, e] = END[tp.kind], m = Object.fromEntries(tp.kit.caps.map((q) => [q.joint, q.pivot ?? q.origin])); N.subVectors(m[e] ?? tp.kit.center, m[a] ?? tp.kit.center); }
      N.normalize();
      const op = { d: b.ape.id, t: 'w', p: tp.kind === 'torso' || tp.kind === 'head' ? [tp.name, tp.name.slice(0, -1) + (tp.side === 'L' ? 'R' : 'L')] : [tp.name], n: N, q: o, a: new THREE.Vector3(Math.abs(N.x) < 0.7 ? 1 : 0, Math.abs(N.x) < 0.7 ? 0 : 1, 0).cross(N).normalize(), lo: -1, hi: 1, v: push, k: 0 };
      if (c) D.ripApe(b, null, null, c.b, c.a, { cut: true, remote: true, push }); else if (!D.cutting.run(op, { remote: true })) { const s = side && j(`shoulder_${side}`); if (s) D.ripApe(b, null, null, s.b, s.a, { cut: true, remote: true, push }); }
      rest();
      return;
    }
    if (b.ape.holed) { D.wounds.kill(b, push); return; }   // (it has the very holes they were shot)
    const tp = near(b.pieces.filter((p) => (part === 'head' ? p.kind === 'head' : part === 'body' ? p.kind === 'torso' : p.kind === 'forearm' && p.side === part))) ?? b.pieces[0];
    const list = [], from = tp.node.getWorldPosition(new THREE.Vector3()).addScaledVector(dir, -0.4);
    {
      const o = from.clone();
      for (const q of b.pieces.filter((x) => x.kind === tp.kind)) {
        toLocal(q, o, dir);
        const h = through(q.kit, _o, _d, 1.2);
        if (h && h.in !== Infinity) { list.push(note(0, q, _o.clone().addScaledVector(_d, h.in), h.n, _d, 0, GUN[kind].hole)); if (h.out > h.in) list.push(note(1, q, _o.clone().addScaledVector(_d, h.out), h.nOut, ZERO, 0, GUN[kind].exit)); break; }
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
      if (!mesh.isSkinnedMesh || !mesh.geometry.attributes.color) continue;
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
    if ((b.pinned || b.drive) && Math.random() < dt * 3.5) { _v.set(rnd(-1, 1), 0, rnd(-1, 1)).normalize(); D.wounds.startRock(b, _v, rnd(0, 0.5)); }
    b.spasm = Math.max(b.spasm ?? 0, 0.5);
    if (t < dead || (!mine(by) && t < dead + 1.5)) return;
    D.wounds.kill(b);
    D.send({ k: 'k', d: b.ape.id, p: b.pieces.find((p) => p.kind === 'torso')?.name ?? b.pieces[0].name, s: 'burnt' });   // (whoever finds it dead first says so: on another screen it may have burnt less long)
    if (mine(by)) D.NET.ownBody?.(b);
  }

  // this frame's wounds { at, k: how deep, 0..1, by: whose weapon did it (what hands.L / .R hold in arms.js), run: m of the
  // blade that were in there, air: only drops fly from it }: what is close to them gets bloody (arms.js)
  const fresh = [];
  let by = null;
  const wet = (at, k, more = null) => fresh.push({ at: at.clone(), k, by, ...more });
  function step(dt) {
    fresh.length = 0;
    if (jobs.length) jobs.shift()();                       // (an explosion's work, spread over a few frames)
    burning = Math.max(0, burning - dt);
  }
  return { bodies, joined, ray, club, impale, slice, explode, part: (d, p) => D.findPiece(d, p), exitOf, through, addShape, addHole, hole, gash, remakes, bleeds, near, shot, blade, saw, onBlade, liftOf, letGo, leave, lodged, retake, sever, whereCut, finish, ignite, char, suffer, fromNet, step, fresh, wet, set by(H) { by = H; }, get lit() { return burning > 0; }, CUT, GUN };
}
