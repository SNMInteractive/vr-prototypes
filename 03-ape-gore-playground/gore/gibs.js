// Bits of meat (Shady, Dec 22: "keep going better and better"). What flies off a wound is torn, not cut out with a
// spoon: strips of muscle that come apart into fibres at the ends, ragged lumps with threads hanging off them, now and
// then a splinter of bone or a scrap with its fat still on. They are heavy, they slap down flat instead of bouncing, and
// one that hits a wall sticks for a moment and slides down it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MEAT, EDGE } from './meat.js';
import { LIMITS } from './limits.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const MAX = LIMITS.gibs, UV = 0.022;                 // (UV: about how big one is, in metres: the shapes are 1 across)

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _n = new THREE.Vector3(), _q = new THREE.Quaternion();
let seed = 5;
const R = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };   // (the same shapes for everybody)

function shape(pos, uv, gk, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('gk', new THREE.Float32BufferAttribute(gk, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// one fibre: a flat tube along a bent line, from thick to a wisp. a, b: ends; w, h: how wide and thick; bow: how it bends
function fibre(a, b, w, h, bow, tile = MEAT.along, clean = 0.3, sides = 6, rows = 7) {
  const pos = [], uv = [], gk = [], idx = [], X = b.clone().sub(a), Z = new THREE.Vector3(0, 1, 0).cross(X).normalize(), Y = X.clone().normalize().cross(Z).negate(), twist = R(-0.5, 0.5), u0 = R(0, 3);
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, thin = Math.min(1, 1.15 - t * t * 0.95) * (0.75 + 0.35 * Math.sin(t * 9 + u0)) * Math.min(1, 0.45 + t * 3);
    for (let k = 0; k <= sides; k++) {
      const c = (k / sides) * Math.PI * 2 + twist * t, y = Math.sin(c) * h * thin, z = Math.cos(c) * w * thin;
      _v.copy(a).addScaledVector(X, t).addScaledVector(bow, 4 * t * (1 - t) * 0.5 + t * t * 0.5).addScaledVector(Y, y).addScaledVector(Z, z);
      pos.push(_v.x, _v.y, _v.z); uv.push(u0 + t * X.length() * UV, (z + y * 0.5) * UV + u0);
      gk.push(tile, 0, Math.max(0, 0.25 - Math.sin(c) * 0.2) * (1 - t * 0.6), clean + R(-0.1, 0.1));
      if (i && k) { const q = i * (sides + 1) + k; idx.push(q - 1, q - sides - 2, q, q, q - sides - 2, q - sides - 1); }
    }
  }
  return shape(pos, uv, gk, idx);
}
// a strip of muscle: fibres side by side, of different lengths
function strip() {
  const n = 6, bow = new THREE.Vector3(0, R(0.1, 0.45), R(-0.35, 0.35)), out = [];
  for (let i = 0; i < n; i++) {
    const z = (i - (n - 1) / 2) * 0.125, s = R() < 0.5 ? 1 : -1, l = R(0.7, 1.15);
    out.push(fibre(new THREE.Vector3(-l * s * R(0.5, 0.8), R(-0.05, 0.05), z), new THREE.Vector3(l * s, R(-0.12, 0.12), z * R(0.7, 2.1) + R(-0.09, 0.09)), R(0.13, 0.19), R(0.09, 0.14), bow.clone().multiplyScalar(R(0.7, 1.4)), i === 2 && R() < 0.4 ? MEAT.fat : MEAT.along, R(0.15, 0.45)));
  }
  return mergeGeometries(out);
}
// a ragged lump: grooved along the grain, torn off at the two ends, a rind of fat on one side of some
function lump(fat, flat) {
  const base = new THREE.IcosahedronGeometry(1, 3).attributes.position, n = base.count, at = new Map(), pos = [], uv = [], gk = [], idx = [], s = R(0, 20), rind = new THREE.Vector3(R(-0.3, 0.3), 1, R(-0.6, 0.6)).normalize();
  const wob = (x, y, z, f, p) => Math.sin(x * f + p) * Math.sin(y * f * 1.17 + p * 2.3) * Math.sin(z * f * 0.93 + p * 0.7);
  for (let i = 0; i < n; i++) {
    _v.fromBufferAttribute(base, i);
    const key = _v.toArray().map((x) => x.toFixed(4)).join();
    if (!at.has(key)) {
      at.set(key, pos.length / 3);
      const { x, y, z } = _v, end = THREE.MathUtils.smoothstep(Math.abs(x), 0.55, 0.9), a = Math.atan2(z, y);
      let r = 1 + 0.34 * wob(x, y, z, 2.1, s) + 0.16 * wob(x, y, z, 4.7, s + 3);
      r -= (1 - end) * 0.09 * Math.abs(Math.sin(a * 5 + x * 1.7 + s));                              // the grain
      const tuft = Math.max(0, Math.sin(y * 9 + s) * Math.sin(z * 8 + s * 1.7));
      pos.push(x * (r * 1.05 + end * (0.75 * tuft - 0.2)), y * r * flat, z * r * 0.8);
      const f = fat && _v.dot(rind) > 0.72 + 0.1 * Math.sin(x * 6 + s);
      uv.push((x * 1.3) * UV + s, (a * 0.8 + x * 0.2) * UV + s);
      gk.push(f ? MEAT.fat : end > 0.5 ? MEAT.across : MEAT.along, 0, Math.min(0.55, Math.max(0, (1.02 - r) * 1.5) + end * 0.12 * (1 - tuft)), f ? 0.5 : 0.22 + R(-0.1, 0.12));
    }
    idx.push(at.get(key));
  }
  const g = shape(pos, uv, gk, idx), out = [g];
  for (let i = 0; i < 3; i++) {                              // threads hanging off it
    const S = R() < 0.5 ? 1 : -1, y = R(-0.3, 0.3) * flat, z = R(-0.45, 0.45);
    out.push(fibre(new THREE.Vector3(S * 0.55, y, z), new THREE.Vector3(S * R(1.2, 1.9), y + R(-0.4, 0.3), z + R(-0.4, 0.4)), R(0.05, 0.1), R(0.04, 0.07), new THREE.Vector3(0, R(-0.3, 0.3), R(-0.3, 0.3)), MEAT.along, 0.3, 5, 5));
  }
  return mergeGeometries(out);
}
// a splinter of bone with a rag of meat on it
function shard() {
  const pos = [], uv = [], gk = [], idx = [], rows = 6, sides = 6, u0 = R(0, 3);
  for (let i = 0; i <= rows; i++) for (let k = 0; k <= sides; k++) {
    const t = i / rows, c = (k / sides) * Math.PI * 2, w = (0.26 * (1 - t) ** 0.7 + 0.015) * (1 + 0.22 * Math.sin(k * 2.4 + i * 1.3)), inner = k > 0 && k < 3;
    pos.push(-0.75 + t * 1.95, Math.sin(c) * w * (inner ? 0.25 : 0.8), Math.cos(c) * w + 0.1 * t * t);
    uv.push(u0 + t * 1.9 * UV, (c * 0.25) * UV + u0); gk.push(inner ? MEAT.marrow : MEAT.bone, 0, inner ? 0.35 : 0, 0.35 + 0.45 * t);
    if (i && k) { const q = i * (sides + 1) + k; idx.push(q - 1, q - sides - 2, q, q, q - sides - 2, q - sides - 1); }
  }
  const out = [shape(pos, uv, gk, idx)];
  for (let i = 0; i < 4; i++) out.push(fibre(new THREE.Vector3(-0.15, R(-0.1, 0.1), R(-0.15, 0.15)), new THREE.Vector3(R(-1.35, -0.9), R(-0.3, 0.3), R(-0.35, 0.35)), R(0.1, 0.18), R(0.07, 0.12), new THREE.Vector3(0, R(-0.2, 0.2), R(-0.2, 0.2)), MEAT.along, 0.25, 6, 5));
  return mergeGeometries(out);
}

// D: material, batches, makeBody, removeBody, blood, playSound
export function createGibs(D) {
  const shapes = [strip(), strip(), strip(), lump(false, 0.6), lump(true, 0.5), lump(false, 0.75), lump(false, 0.45), shard()];
  const often = [0, 1, 2, 0, 1, 2, 3, 3, 4, 5, 6, 6, 7];
  for (const g of shapes) { g.userData.shared = true; g.computeBoundingBox(); g.computeBoundingSphere(); }
  const ends = [new THREE.Vector3(0, -0.6, 0), new THREE.Vector3(0, 0.6, 0)];
  const list = [], box = new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));
  const pool = [];         // MAX of them, made the first time they are needed and used again after that, the oldest first
  let next = 0;
  function spawn(pos, vel) {
    for (let k = 0; k < MAX && pool[next]?.primary; k++) next = (next + 1) % MAX;   // (not out of somebody's hand)
    let b = pool[next];
    if (b) { D.removeBody(b); const i = list.indexOf(b); if (i >= 0) list.splice(i, 1); }
    const r = Math.random() < 0.72 ? rnd(0.012, 0.024) : rnd(0.024, 0.038);
    const mesh = b?.obj ?? new THREE.Mesh(shapes[0], D.material);
    mesh.geometry = shapes[often[(Math.random() * often.length) | 0]];
    mesh.quaternion.identity();
    mesh.scale.set(r * rnd(0.85, 1.35), r * rnd(0.7, 1.1), r * rnd(0.8, 1.2));
    mesh.position.copy(pos);
    D.batches.add(mesh);
    b = pool[next] = D.makeBody(mesh, ends, 'gib', { angK: 0, box, heavy: 1.45, r });   // (a new body each time: nothing of the last one's flight is left on it)
    next = (next + 1) % MAX;
    b.vel.copy(vel).multiplyScalar(rnd(0.75, 1.15));
    b.ang.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(11);
    b.bleed = 1.2;
    list.push(b);
    return b;
  }
  // it hit something at p, n points out of that, this fast: flat on the floor with a splat under it; a wall holds it
  function hit(b, p, n, speed) {
    b.ang.multiplyScalar(0.25);
    if (!b.flat && speed > 0.7) {
      b.flat = true;
      const s = b.obj.scale;                                 // it lies down on its broad side, and squashes
      _n.set(0, 1, 0).applyQuaternion(b.obj.quaternion); if (_n.dot(n) < 0) _n.negate();
      b.obj.quaternion.premultiply(_q.setFromUnitVectors(_n, n).slerp(_q.clone().identity(), 0.12)); b.ang.set(0, 0, 0);
      s.set(s.x * 1.12, s.y * 0.72, s.z * 1.12);
      D.blood.emit(_v.copy(p).addScaledVector(n, 0.01), n, 3 + 2 * Math.min(4, speed), 0.7, 0.9);
      if (n.y > 0.6) D.blood.addDecal(p.x, p.y, p.z, b.r * rnd(1.3, 2.3), { grow: 0.12 });
    }
    if (Math.abs(n.y) < 0.4 && speed > 1.2 && !b.stuck) { b.stuck = { n: n.clone(), t: rnd(0.8, 3.5), v: 0, y: b.obj.position.y }; b.vel.set(0, 0, 0); D.blood.wall(p, n, rnd(0.05, 0.09), false, _w.set(rnd(-1, 1), -1, rnd(-1, 1))); }
  }
  // sliding down the wall it stuck to. true: that is all it does this frame
  function slide(b, dt) {
    const S = b.stuck;
    if (!S || b.primary) return false;
    S.t -= dt; S.v = Math.min(0.13, S.v + dt * 0.05);
    b.obj.position.y -= S.v * dt; b.obj.updateMatrixWorld();
    if (S.y - b.obj.position.y > 0.03) { S.y = b.obj.position.y; D.blood.wall(_v.copy(b.obj.position).addScaledVector(S.n, -b.r * 0.5), S.n, rnd(0.02, 0.035), false, _w.set(0, -1, 0)); }
    if (S.t < 0) { b.stuck = null; b.vel.copy(S.n).multiplyScalar(0.25); }
    return true;
  }
  return { list, spawn, hit, slide, shapes };
}
