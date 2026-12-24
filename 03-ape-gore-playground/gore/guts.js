// Intestines pouring out of a body (Shady, Dec 22: "when the part with intestines is damaged enough the intestines
// pour out"): soft ropes with both ends in the wound, pushed out loop after loop over a couple of seconds. They
// fall, pile up on each other, lie over the body and the floor and swing when the body is carried. When nothing
// moves they are left alone (no work per frame).
import * as THREE from 'three';
import { meat, MEAT } from './meat.js';
import { round } from './face.js';

const N = 40, SUB = 3, SIDES = 12, RINGS = (N - 1) * SUB + 1, R = 0.015;
const CURL = 7;            // a gut is gathered along its own skin: points this far apart come no further from each other than 60% of the way
const MAX_ROPES = 10;
const rnd = (a, b) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp;

// D: scene, emitBlood, playSound, pointInCollider(p, out), gravity(), inPlay(node), goreDetail(mesh), forget(mesh)
export function createGuts(D) {
  const spills = [];     // one per wound: { ropes, node, at, n, box, mesh ... }
  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _d = new THREE.Vector3(), _n = new THREE.Vector3(), _bn = new THREE.Vector3(), _t = new THREE.Vector3(), _c = new THREE.Vector3(), _inv = new THREE.Matrix4(), _p = new THREE.Vector3();
  const mat = meat({ vertexColors: true, emissive: 0x100304 });   // (colours over the drawing of a gut with its vessels)
  const PINK = new THREE.Color(1.1, 0.92, 0.88), RED = new THREE.Color(0.85, 0.34, 0.32), DARK = new THREE.Color(0.4, 0.12, 0.14), PALE = new THREE.Color(1.35, 1.2, 1.05);

  function makeMesh(count) {
    const nv = count * RINGS * SIDES, geo = new THREE.BufferGeometry(), col = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), gk = new Float32Array(nv * 4), idx = [], c = new THREE.Color();
    for (let r = 0; r < count; r++) {
      const s0 = Math.random() * 50, base = r * RINGS * SIDES;
      for (let i = 0; i < RINGS; i++) for (let k = 0; k < SIDES; k++) {
        const a = k / SIDES * 6.283, m = 0.5 + 0.5 * Math.sin(s0 + i * 0.31 + Math.sin(a + i * 0.12)), v = Math.max(0, Math.sin(s0 * 3 + i * 0.9 + 2.2 * Math.sin(a * 2)) - 0.78) * 4;
        c.copy(PINK).lerp(RED, m * 0.45).lerp(PALE, Math.max(0, Math.cos(a)) * 0.25).lerp(DARK, Math.min(0.8, v));
        c.toArray(col, (base + i * SIDES + k) * 3);
        uv.set([s0 + i * 0.0095, round(k / SIDES) * 0.085], (base + i * SIDES + k) * 2); gk.set([MEAT.gut, 0, 0, 1 - 0.5 * m * m], (base + i * SIDES + k) * 4);
        if (i < RINGS - 1) { const p = base + i * SIDES + k, q = base + i * SIDES + (k + 1) % SIDES; idx.push(p, q, p + SIDES, q, q + SIDES, p + SIDES); }
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('gk', new THREE.BufferAttribute(gk, 4));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    D.scene.add(mesh);
    D.goreDetail(mesh);   // (not with reduced gore)
    return mesh;
  }

  // node: what the wound is on; at, n: the wound and the way out of it, in node's frame; box: node's own shape (the
  // ropes lie on it, not in it); opts: count (ropes), len (m each), secs (how long it takes)
  function pour(node, at, n, box, opts = {}) {
    const count = opts.count ?? 2;
    while (spills.length && spills.reduce((a, s) => a + s.ropes.length, count) > MAX_ROPES) drop(0);
    node.updateWorldMatrix(true, false);
    const A = _v.copy(at).applyMatrix4(node.matrixWorld).clone(), out = _v2.copy(n).transformDirection(node.matrixWorld).clone();
    const side = new THREE.Vector3().crossVectors(n, Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize(), up = new THREE.Vector3().crossVectors(side, n);
    const wide = opts.wide ?? 0.02, ropes = [];
    for (let r = 0; r < count; r++) {
      const off = () => at.clone().addScaledVector(side, rnd(-wide, wide)).addScaledVector(up, rnd(-wide, wide) * 0.7).addScaledVector(n, -0.012), p = [], q = [], tw = rnd(0, 6.28);
      for (let i = 0; i < N; i++) {
        const a = tw + i * 1.2, x = A.clone().addScaledVector(out, 0.004 + 0.004 * Math.random());
        x.x += Math.cos(a) * 0.006; x.y += Math.sin(a) * 0.006;
        p.push(x);
        // shoved out: the middle of the rope the fastest
        const k = Math.sin(i / (N - 1) * Math.PI), sp = (0.35 + 0.75 * k) * (opts.push ?? 1) / 90;
        q.push(x.clone().addScaledVector(out, -sp).add(_t.set(rnd(-1, 1), rnd(-0.6, 0.6), rnd(-1, 1)).multiplyScalar(0.0022)));
      }
      ropes.push({ p, q, a: off(), b: off(), len: (opts.len ?? 1.15) * rnd(0.85, 1.15), r: R * rnd(0.88, 1.12), seed: Math.random() * 50, side: new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize() });
    }
    const S = { node, at: at.clone(), n: n.clone(), box: box.clone(), ropes, mesh: makeMesh(count), t: 0, secs: opts.secs ?? 2.2, still: 0, asleep: false, last: node.matrixWorld.clone(), drip: 0, slop: 0, acc: 0 };
    spills.push(S);
    if (opts.quiet) S.secs = 0.3;   // (it happened before you came)
    else {
      D.playSound('guts', A, 1, 0.95 + Math.random() * 0.1);
      D.emitBlood(A, out, 30, 1.1, 0.8);
    }
    return S;
  }
  function drop(i) { const S = spills[i]; D.forget(S.mesh); S.mesh.removeFromParent(); S.mesh.geometry.dispose(); spills.splice(i, 1); }

  const STEP = 1 / 80;
  function simulate(S) {
    const g = D.gravity() * STEP * STEP, inv = _inv.copy(S.node.matrixWorld).invert(), W = S.node.matrixWorld;
    const c = S.box.getCenter(_c), rx = (S.box.max.x - S.box.min.x) * 0.44, ry = (S.box.max.y - S.box.min.y) * 0.46, rz = (S.box.max.z - S.box.min.z) * 0.44;
    let most = 0;
    // it comes out bit by bit: the length outside grows, a little in pushes
    const u0 = Math.min(1, S.t / S.secs), u = 1 - (1 - u0) ** 1.45, out = clamp(u + 0.045 * Math.sin(u0 * 23) * (1 - u0), 0.04, 1);   // (the first loops come quicker than the last)
    for (const r of S.ropes) {
      const { p, q } = r, seg = r.len * out / (N - 1), far = seg * CURL * 0.6;
      for (let i = 0; i < N; i++) {
        _v.subVectors(p[i], q[i]).multiplyScalar(0.985).clampLength(0, 0.05);
        q[i].copy(p[i]);
        p[i].add(_v);
        p[i].y -= g;
      }
      r.A = (r.A ?? new THREE.Vector3()).copy(r.a).applyMatrix4(W); r.B = (r.B ?? new THREE.Vector3()).copy(r.b).applyMatrix4(W);
      for (let it = 0; it < 5; it++) {
        p[0].copy(r.A); p[N - 1].copy(r.B);
        for (let i = 0; i < N - 1; i++) {
          _d.subVectors(p[i + 1], p[i]);
          const d = _d.length() || 1e-6, k = (d - seg) / d * 0.5;
          p[i].addScaledVector(_d, k); p[i + 1].addScaledVector(_d, -k);
        }
        // it doesn't fold flat: points two apart keep some distance
        for (let i = 0; i < N - 2; i++) {
          _d.subVectors(p[i + 2], p[i]);
          const d = _d.length() || 1e-6, want = Math.min(seg * 1.78, r.r * 3.3);
          if (d < want) { const k = (d - want) / d * 0.3; p[i].addScaledVector(_d, k); p[i + 2].addScaledVector(_d, -k); }
        }
        if (it & 1) for (let i = 0; i < N - CURL; i++) {
          _d.subVectors(p[i + CURL], p[i]);
          const d = _d.length();
          if (d > far) { const k = (d - far) / d * 0.22; p[i].addScaledVector(_d, k); p[i + CURL].addScaledVector(_d, -k); }
        }
      }
      p[0].copy(r.A); p[N - 1].copy(r.B);
    }
    // they lie on each other
    for (let a = 0; a < S.ropes.length; a++) for (let b = a; b < S.ropes.length; b++) {
      const A = S.ropes[a], B = S.ropes[b], dd = (A.r + B.r) * 0.94, far = B.len * out / (N - 1) * 1.6 + 0.004;   // far: more than two points next to each other are apart
      for (let i = 1; i < N - 1; i++) for (let j = a === b ? i + 4 : 1; j < N - 1; j++) {
        const x = A.p[i], y = B.p[j], dx = y.x - x.x, dy = y.y - x.y, dz = y.z - x.z, l2 = dx * dx + dy * dy + dz * dz;
        if (l2 >= dd * dd) { const skip = (Math.sqrt(l2) - dd) / far; if (skip > 1) j += Math.min(8, skip | 0); continue; }   // (the next points of that rope can't be near either)
        if (l2 < 1e-10) continue;
        const l = Math.sqrt(l2), k = (dd - l) / l * 0.35;
        x.x -= dx * k; x.y -= dy * k; x.z -= dz * k; y.x += dx * k; y.y += dy * k; y.z += dz * k;
      }
    }
    for (const r of S.ropes) for (let i = 1; i < N - 1; i++) {
      const x = r.p[i], pr = r.q[i];
      if (i > 3 && i < N - 4) {   // off the body they came out of
        _v.copy(x).applyMatrix4(inv).sub(c);
        const e = Math.hypot(_v.x / rx, _v.y / ry, _v.z / rz);
        if (e < 1 && e > 0.05) { _v.multiplyScalar(1 / e).add(c).applyMatrix4(W); x.lerp(_v, 0.35); pr.lerp(x, 0.4); }
      }
      _p.set(x.x, x.y - r.r, x.z);   // the floor, boxes and walls
      const deep = D.pointInCollider(_p, _n);
      if (deep) { x.addScaledVector(_n, deep); pr.x += (x.x - pr.x) * 0.75; pr.z += (x.z - pr.z) * 0.75; pr.y += (x.y - pr.y) * 0.9; }
      most = Math.max(most, x.distanceToSquared(pr));
    }
    return most;
  }

  // the tubes: a smooth curve through the points, lumpy and pinched like a gut
  function draw(S) {
    const P = S.mesh.geometry.attributes.position.array, Q = S.mesh.geometry.attributes.normal.array;
    S.ropes.forEach((r, ri) => {
      const p = r.p;
      let o = ri * RINGS * SIDES * 3;
      _n.copy(r.side);
      for (let i = 0; i < RINGS; i++) {
        const s = i / SUB, k = Math.min(N - 2, s | 0), t = s - k, p0 = p[Math.max(0, k - 1)], p1 = p[k], p2 = p[k + 1], p3 = p[Math.min(N - 1, k + 2)];
        const t2 = t * t, t3 = t2 * t, a0 = -0.5 * t3 + t2 - 0.5 * t, a1 = 1.5 * t3 - 2.5 * t2 + 1, a2 = -1.5 * t3 + 2 * t2 + 0.5 * t, a3 = 0.5 * t3 - 0.5 * t2;
        const b0 = -1.5 * t2 + 2 * t - 0.5, b1 = 4.5 * t2 - 5 * t, b2 = -4.5 * t2 + 4 * t + 0.5, b3 = 1.5 * t2 - t;
        const x = a0 * p0.x + a1 * p1.x + a2 * p2.x + a3 * p3.x, y = a0 * p0.y + a1 * p1.y + a2 * p2.y + a3 * p3.y, z = a0 * p0.z + a1 * p1.z + a2 * p2.z + a3 * p3.z;
        _t.set(b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x, b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y, b0 * p0.z + b1 * p1.z + b2 * p2.z + b3 * p3.z);
        if (_t.lengthSq() < 1e-12) _t.set(0, 1, 0); _t.normalize();
        _n.addScaledVector(_t, -_n.dot(_t));
        if (_n.lengthSq() < 1e-6) _n.set(_t.y, -_t.x, 0.3).addScaledVector(_t, -0.3 * _t.z);
        _n.normalize();
        _bn.crossVectors(_t, _n);
        const e = i * 0.62 + r.seed, end = Math.min(1, 0.55 + Math.min(i, RINGS - 1 - i) * 0.12);
        const w = r.r * end * (1 + 0.17 * Math.sin(e) + 0.08 * Math.sin(e * 2.7) - 0.16 * Math.max(0, Math.sin(e * 0.5 + 1)) ** 12);
        for (let j = 0; j < SIDES; j++, o += 3) {
          const a = j / SIDES * 6.2832, c = Math.cos(a), si = Math.sin(a), nx = _n.x * c + _bn.x * si, ny = _n.y * c + _bn.y * si, nz = _n.z * c + _bn.z * si;
          P[o] = x + nx * w; P[o + 1] = y + ny * w; P[o + 2] = z + nz * w; Q[o] = nx; Q[o + 1] = ny; Q[o + 2] = nz;
        }
      }
    });
    S.mesh.geometry.attributes.position.needsUpdate = S.mesh.geometry.attributes.normal.needsUpdate = true;
  }

  function step(dt) {
    for (let i = spills.length - 1; i >= 0; i--) {
      const S = spills[i];
      if (!D.inPlay(S.node)) { drop(i); continue; }
      const e = S.node.matrixWorld.elements, l = S.last.elements;
      let moved = 0;
      for (let k = 0; k < 16; k++) moved = Math.max(moved, Math.abs(e[k] - l[k]));
      if (moved > 0.002) { S.asleep = false; S.still = 0; S.last.copy(S.node.matrixWorld); }
      if (S.asleep) continue;
      // it slides out by itself, slowly: faster where the wound looks down, and when the body is thrown about
      const down = -_d.copy(S.n).transformDirection(S.node.matrixWorld).y;
      S.t += dt * (S.t < S.secs ? clamp(0.85 + 0.75 * down + Math.min(1.5, moved * 25), 0.45, 3) : 1);
      S.acc = Math.min(S.acc + dt, STEP * 3);
      let most = 0;
      while (S.acc >= STEP) { S.acc -= STEP; most = Math.max(most, simulate(S)); }
      S.still = S.t > S.secs + 0.5 && most < 4e-7 ? S.still + dt : 0;
      if (S.still > 0.5 || (S.t > S.secs + 14 && moved < 0.002)) S.asleep = true;
      draw(S);
      // wet: blood runs along with it, a slap now and then while it comes
      S.drip += dt * (S.t < S.secs ? 26 : S.t < 12 ? 5 : 0);
      while (S.drip >= 1) {
        S.drip -= 1;
        const r = S.ropes[(Math.random() * S.ropes.length) | 0];
        D.emitBlood(r.p[S.t < S.secs && Math.random() < 0.6 ? (Math.random() < 0.5 ? 1 : N - 2) : (Math.random() * N) | 0], _v.set(0, -1, 0), 1, 0.25, 0.35);
      }
      S.slop -= dt;
      if (S.slop <= 0 && S.t < S.secs) { S.slop = rnd(0.3, 0.75); D.playSound(Math.random() < 0.35 ? 'plop' : 'squish', S.ropes[0].p[N >> 1], 0.4, rnd(0.55, 0.8)); }
    }
  }
  const has = (node) => spills.some((S) => S.node === node);
  function clear() { while (spills.length) drop(0); }
  return { spills, pour, step, has, clear, mats: [mat] };
}
