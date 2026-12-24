// The weapon in your hand is solid (Shady, Dec 23: "add collision to the weapons, shape them on the weapons so when they
// touch the floor while you're holding them they collide"): it stops on the floor, on walls and on props.
//
// Its shape comes from its own model: the model is cut into slices along its length, and each slice is the hull of the
// outermost points in it, so a scythe's blade, a hammer's head and a rifle's stock each stop where they are.
// Nothing here moves you: after your body and hands are placed (index.html stepYou), the hand you see, with the weapon in
// it, gives way. It turns if it is the far end that touches and moves if it is close to the fist, starting each frame from where your
// real hand is, so it is back the moment there is room.
import * as THREE from 'three';

const SLICES = 7, SKIN = 0.003;            // m, kept between it and what it touches
const YIELD = 10;                          // how much rather it turns than moves (1/m2: at 32 cm from the fist as much of each)
const TURN = 1.65, MOVE = 1.1;             // rad, m: gives way at most this much (more: something is wrong, let it through)
const ROUNDS = 9;

// the outermost points of a model, slice by slice: [[x, y, z, x, y, z, ...], ...]
export function shapeOf(meshes) {
  const tris = [], box = new THREE.Box3(), v = new THREE.Vector3();
  for (const g of meshes) {
    const p = g.attributes.position, ix = g.index, n = ix ? ix.count : p.count;
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, ix ? ix.getX(i) : i); tris.push(v.x, v.y, v.z); box.expandByPoint(v); }
  }
  const size = box.getSize(new THREE.Vector3()), ax = size.x > size.y && size.x > size.z ? 0 : size.y > size.z ? 1 : 2;
  const lo = box.min.getComponent(ax), step = Math.max(1e-4, size.getComponent(ax) / SLICES), slices = Array.from({ length: SLICES }, () => []);
  const at = (x) => Math.min(SLICES - 1, Math.max(0, Math.floor((x - lo) / step)));
  for (let t = 0; t < tris.length; t += 9) for (let e = 0; e < 3; e++) {
    const a = t + e * 3, b = t + ((e + 1) % 3) * 3, xa = tris[a + ax], xb = tris[b + ax], sa = at(xa), sb = at(xb);
    slices[sa].push(tris[a], tris[a + 1], tris[a + 2]);
    for (let s = Math.min(sa, sb) + 1; s <= Math.max(sa, sb); s++) {   // where a side of it goes from one slice into the next
      const k = (lo + s * step - xa) / (xb - xa), q = [0, 1, 2].map((c) => tris[a + c] + (tris[b + c] - tris[a + c]) * k);
      slices[s - 1].push(...q); slices[s].push(...q);
    }
  }
  const dirs = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) dirs.push([x, y, z]);
  return slices.filter((s) => s.length).map((s) => {
    const keep = new Set();
    for (const [x, y, z] of dirs) {
      let best = -Infinity, at = 0;
      for (let i = 0; i < s.length; i += 3) { const d = s[i] * x + s[i + 1] * y + s[i + 2] * z; if (d > best + 1e-7) { best = d; at = i; } }
      keep.add(at);
    }
    return [...keep].flatMap((i) => [s[i], s[i + 1], s[i + 2]]);
  });
}

export function createSolid() {
  const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _dq = new THREE.Quaternion(), _n = new THREE.Vector3(), _r = new THREE.Vector3(), _rn = new THREE.Vector3(), _at = new THREE.Vector3(), _u = new THREE.Vector3(), _a = new THREE.Vector3(), _e = new THREE.Vector3();
  const lo = [0, 0, 0], hi = [0, 0, 0], one = new THREE.Vector3(1, 1, 1), was = new THREE.Quaternion(), from = new THREE.Vector3(), _m = new THREE.Matrix4();
  let W = new Float32Array(3 * 400);
  const hit = { d: 0, n: new THREE.Vector3(), at: new THREE.Vector3() }, best = { d: 0, n: new THREE.Vector3(), at: new THREE.Vector3() };
  // the most a slice's points (W, i0..i1) reach along -n
  const low = (i0, i1, n) => { let m = Infinity; for (let i = i0; i < i1; i += 3) m = Math.min(m, W[i] * n.x + W[i + 1] * n.y + W[i + 2] * n.z); return m; };
  const boxTop = (c, n) => (n.x > 0 ? c.max.x : c.min.x) * n.x + (n.y > 0 ? c.max.y : c.min.y) * n.y + (n.z > 0 ? c.max.z : c.min.z) * n.z;
  // where the points deepest along n are, on average (a blade lying flat rests on all of its length)
  function deepest(i0, i1, n, top, d, out) {
    let w = 0; out.set(0, 0, 0);
    for (let i = i0; i < i1; i += 3) { const k = top - (W[i] * n.x + W[i + 1] * n.y + W[i + 2] * n.z) - d + 0.012; if (k > 0) { w += k; out.x += W[i] * k; out.y += W[i + 1] * k; out.z += W[i + 2] * k; } }
    return out.divideScalar(w || 1);
  }
  // one slice in one box: how far and which way out, on the side of the box the fist (c) is on. False: it isn't in it
  function touch(i0, i1, box, boxes, c, along) {
    hit.d = Infinity;
    const tryAxis = (n, face) => {
      const top = boxTop(box, n) + SKIN, d = top - low(i0, i1, n);
      if (d <= 0) return false;
      if (d < hit.d && n.dot(c) > top - 0.03) {
        deepest(i0, i1, n, top, d, _at);
        if (face && n.y < 0.5) {   // the side of a box that has another one against it there (a floor's seam) is no side
          const k = (top - n.dot(c)) / Math.min(-1e-6, n.dot(_at) - n.dot(c));
          _e.copy(c).lerp(_at, k).addScaledVector(n, 0.012);
          for (const o of boxes) if (o !== box && _e.x > o.min.x && _e.x < o.max.x && _e.y > o.min.y && _e.y < o.max.y - 0.001 && _e.z > o.min.z && _e.z < o.max.z) return true;
        }
        hit.d = d; hit.n.copy(n); hit.at.copy(_at);
      }
      return true;
    };
    for (let k = 0; k < 3; k++) for (const s of [1, -1]) if (!tryAxis(_n.set(k === 0 ? s : 0, k === 1 ? s : 0, k === 2 ? s : 0), true)) return false;
    for (let k = 0; k < 3; k++) {   // past an edge
      _a.set(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0).cross(along);
      if (_a.lengthSq() < 0.01) continue;
      _a.normalize();
      for (const s of [1, -1]) if (!tryAxis(_n.copy(_a).multiplyScalar(s), false)) return false;
    }
    return hit.d < Infinity;
  }
  // grip: the hand (its matrixWorld is where your real hand is). slices: the weapon's shape. local: the weapon in the grip.
  // boxes: the map. Returns null (it touches nothing) or { p, q, n, at }: where the grip goes, which way it was pushed, where it met
  const out = { p: new THREE.Vector3(), q: new THREE.Quaternion(), n: new THREE.Vector3(), at: new THREE.Vector3() }, scale = new THREE.Vector3(), near = [];
  // Rather by turning; if that turns it too far, only by moving
  const clearOf = (grip, slices, local, boxes) => solve(grip, slices, local, boxes, YIELD) ?? (gaveUp ? solve(grip, slices, local, boxes, 0) : null);
  let gaveUp = false;
  function solve(grip, slices, local, boxes, give) {
    gaveUp = false;
    grip.matrixWorld.decompose(_p, _q, scale);
    from.copy(_p); was.copy(_q);
    let far = 0, total = 0;
    for (const s of slices) { total += s.length; for (let i = 0; i < s.length; i += 3) far = Math.max(far, Math.hypot(s[i], s[i + 1], s[i + 2])); }
    if (W.length < total) W = new Float32Array(total);
    far = far * scale.x + 0.1;
    near.length = 0;
    for (const c of boxes) if (c.min.x < _p.x + far && c.max.x > _p.x - far && c.min.y < _p.y + far && c.max.y > _p.y - far && c.min.z < _p.z + far && c.max.z > _p.z - far) near.push(c);
    if (!near.length) return null;
    let met = false;
    for (let round = 0; round < ROUNDS; round++) {
      const e = _m.compose(_p, _q, scale).multiply(local).elements;
      let w = 0; best.d = 0;
      _u.set(0, 0, 0);
      for (const s of slices) {
        const i0 = w;
        for (let k = 0; k < 3; k++) { lo[k] = Infinity; hi[k] = -Infinity; }
        for (let i = 0; i < s.length; i += 3, w += 3) for (let k = 0; k < 3; k++) { const x = W[w + k] = e[k] * s[i] + e[4 + k] * s[i + 1] + e[8 + k] * s[i + 2] + e[12 + k]; if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x; }
        _u.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2).sub(_p);
        if (_u.lengthSq() < 1e-6) _u.set(0, 1, 0); else _u.normalize();
        for (const c of near) {
          if (c.min.x > hi[0] + SKIN || c.max.x < lo[0] - SKIN || c.min.y > hi[1] + SKIN || c.max.y < lo[1] - SKIN || c.min.z > hi[2] + SKIN || c.max.z < lo[2] - SKIN) continue;
          if (touch(i0, w, c, near, _p, _u) && hit.d > best.d) { best.d = hit.d; best.n.copy(hit.n); best.at.copy(hit.at); }
        }
      }
      if (best.d < 1e-4) break;
      if (!met) { met = true; out.n.copy(best.n); out.at.copy(best.at); }
      _r.subVectors(best.at, _p); _rn.crossVectors(_r, best.n);
      const l = best.d / (1 + give * _rn.lengthSq()), turn = _rn.length() * give * l;
      _p.addScaledVector(best.n, l);
      if (turn > 1e-6) _q.premultiply(_dq.setFromAxisAngle(_rn.normalize(), Math.min(0.5, turn)));
    }
    if (!met) return null;
    if (_p.distanceTo(from) > MOVE || _q.angleTo(was) > TURN) { gaveUp = give > 0; return null; }
    out.p.copy(_p); out.q.copy(_q.normalize());
    return out;
  }
  return { clearOf };
}
