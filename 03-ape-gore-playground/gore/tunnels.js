// What a bullet leaves inside a body (Shady, Dec 22: "make it so the hole from a gun would is still visible when a body
// is split in half make the gun would visible from the inside"). Every shot is remembered as a line through the parts
// it went through. Wherever a part is open (torn in half, a limb off, cut through) and such a line comes out, there is
// a torn hole in the flesh, or in the organ it hit, which keeps it when you take it out. A shot that ran along the cut
// is a trench across the face, from the hole in the skin at the front to the one in the back.
//
// The holes in the skin (weapons/flesh.js) stay too: one on the line where a body splits is shared out to both halves.
import * as THREE from 'three';
import { flat, solid, inside, cutShape } from './slice.js';
import { HIDDEN } from './batch.js';
import { heightAt } from './face.js';

const MAX = 14;              // kept in one part
const WIDE = 1.35;           // the way through is wider than the hole in the skin
const NEAR = 0.05;           // m beside the cut that a shot along it still shows
const RIM = (b) => (b > 0.9 ? [1.75 * b, 0.62 * b, 0.5 * b] : [b, b * 0.62, b * 0.6]);   // torn edges are bright and wet, the way through is black with blood
const clamp = THREE.MathUtils.clamp;

// D: batches, woundMat, bodyOfPiece
export function createTunnels(D) {
  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _d = new THREE.Vector3(), ray = new THREE.Raycaster();
  ray.layers.enable(HIDDEN);

  // a shot went through body T from world point a to b; r: the hole's radius
  function add(T, a, b, r) {
    for (const p of T.pieces) {
      const c = p.kit.center, A = p.node.worldToLocal(_v.copy(a)).add(c).clone(), B = p.node.worldToLocal(_v.copy(b)).add(c).clone();
      // does it come through this part?
      const box = p.kit.box, len = A.distanceTo(B);
      let hit = false;
      for (let i = 0, n = Math.ceil(len / 0.02); i <= n && !hit; i++) hit = box.distanceToPoint(_v.lerpVectors(A, B, i / Math.max(1, n)).sub(c)) < 0.004;
      if (!hit) continue;
      const t = { a: A, b: B, r, seed: Math.abs(Math.sin(A.x * 971 + A.y * 613 + A.z * 377)) };
      p.tunnels = [...(p.tunnels ?? []).slice(-MAX + 1), t];   // (a new list: pieces cut off a part share its old one)
      if (!p.peel) for (const g of Object.values(p.faces ?? {})) if (g.userData.cap && g.parent) crater(p, g.userData.cap, g, [t]);
    }
  }

  // how high the open surface is at (x, y) in the face's frame, and what is there: flesh, an organ or the bed under them
  function surface(p, cap, clean, x, y) {
    const q = _q.set(x, y), hole = cap.holes.find((h) => inside(h, q));
    if (!hole) return { z: heightAt(cap, clean, x, y), on: null };
    const m = p.node.matrixWorld;
    _v.copy(solid(cap, q, 0.05)).sub(p.kit.center).applyMatrix4(m);
    ray.set(_v, _d.copy(cap.n).negate().transformDirection(m));
    ray.near = 0; ray.far = 0.05 + (cap.ring ? 0.02 : 0.03);
    const h = ray.intersectObjects((p.midFace?.organs ?? []).filter((o) => o.parent), false)[0];
    return h ? { z: 0.05 - h.distance, on: h.object } : { z: cap.ring ? -0.02 : -0.03, on: null };
  }
  const _q = new THREE.Vector2();
  function mesh(p, g, on, pos, col, idx) {   // pos: in the face's frame
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: pos.length / 3 }, (_, i) => [pos[i * 3] * 2, pos[i * 3 + 1] * 2]).flat(), 2));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, D.woundMat);
    m.userData.noStab = true; m.userData.shot = true;
    if (on) {   // on an organ: it goes along with it
      g.updateMatrix();
      geo.applyMatrix4(g.matrix);                       // to the part's frame ...
      on.updateMatrix();
      geo.applyMatrix4(_m.copy(on.matrix).invert());    // ... to the organ's own
      geo.computeVertexNormals();
      on.add(m);
    } else { geo.computeVertexNormals(); g.add(m); }
    m.updateWorldMatrix(true, false);
    D.batches.add(m);
    return m;
  }
  const _m = new THREE.Matrix4();
  const soft = (o) => o && !/bone|cartilage/i.test(o.userData.tissue ?? '');

  // [how far out (x the radius), how high (m), how bright]
  const RINGS = [[2.1, 0.0004, 0.4], [1.5, 0.0046, 1.1], [1.1, 0.0034, 0.95], [0.75, 0.0018, 0.12], [0.3, 0.001, 0.015]], SEG = 13;
  // the shots in part p that come out at the open face `cap` (its group g): only: just these
  function crater(p, cap, g, only = p.tunnels) {
    if (!only?.length) return;
    p.node.updateWorldMatrix(true, true);
    for (const t of only) {
      _d.subVectors(t.b, t.a);
      const len = _d.length(), dir = _d.divideScalar(len).clone(), dn = dir.dot(cap.n), h0 = _v.subVectors(t.a, cap.origin).dot(cap.n), r = t.r * WIDE;
      if (Math.abs(dn) > 0.3) {
        const s = -h0 / dn;
        if (s < -0.012 || s > len + 0.012) continue;
        const c = flat(cap, _v2.copy(t.a).addScaledVector(dir, s));
        if (!inside(cap.outline, c)) continue;
        // longer the more slanted it comes through
        const ax = new THREE.Vector2(dir.dot(cap.u), dir.dot(cap.v)), slant = Math.min(2, 1 / Math.abs(dn));
        if (ax.lengthSq() > 1e-6) ax.normalize(); else ax.set(1, 0);
        const S = surface(p, cap, g.userData.clean, c.x, c.y), pos = [], col = [], idx = [], jag = Array.from({ length: SEG }, (_, i) => 0.76 + 0.5 * Math.abs(Math.sin(i * 2.4 + t.seed * 77)));
        RINGS.forEach(([k, h, b], j) => {
          for (let i = 0; i < SEG; i++) {
            const a = i / SEG * 6.2832, w = r * k * (j < 4 ? jag[i] : 1), x = Math.cos(a) * w * slant, y = Math.sin(a) * w;
            pos.push(c.x + ax.x * x - ax.y * y, c.y + ax.y * x + ax.x * y, S.z + 0.0022 + h * (0.7 + 0.5 * jag[i]));
            col.push(...RIM(b));
            if (j) { const o = (j - 1) * SEG, e = (i + 1) % SEG; idx.push(o + i, o + e, o + SEG + i, o + e, o + SEG + e, o + SEG + i); }
          }
        });
        const o = (RINGS.length - 1) * SEG;
        for (let i = 1; i < SEG - 1; i++) idx.push(o, o + i, o + i + 1);
        mesh(p, g, soft(S.on) ? S.on : null, pos, col, idx);
        continue;
      }
      // along the face: a trench
      const n = Math.max(3, Math.round(len / 0.014)), line = [];
      for (let i = 0; i <= n; i++) {
        _v2.copy(t.a).addScaledVector(dir, len * i / n);
        const h = _v.subVectors(_v2, cap.origin).dot(cap.n);
        if (h > r || h < -NEAR) { if (line.length > 2) break; line.length = 0; continue; }
        const c = flat(cap, _v2);
        if (!inside(cap.outline, c)) { if (line.length > 2) break; line.length = 0; continue; }
        line.push({ c, z: surface(p, cap, g.userData.clean, c.x, c.y).z, k: clamp(1.15 + h / NEAR * 0.5, 0.55, 1.15) });
      }
      if (line.length < 3) continue;
      const ax = line.at(-1).c.clone().sub(line[0].c).normalize(), pos = [], col = [], idx = [], A = [[-1.65, 0.0004, 0.35], [-1.15, 0.0048, 1.1], [-0.75, 0.0024, 0.16], [0, 0.001, 0.02], [0.75, 0.0024, 0.16], [1.15, 0.0048, 1.1], [1.65, 0.0004, 0.35]];
      line.forEach((L, i) => {
        const a = line[Math.max(0, i - 1)].z, b = line[Math.min(line.length - 1, i + 1)].z, z = Math.max(L.z, (a + L.z + b) / 3), w = r * L.k * (0.75 + 0.5 * Math.abs(Math.sin(i * 1.9 + t.seed * 60)));
        for (const [x, h, k] of A) { pos.push(L.c.x - ax.y * x * w, L.c.y + ax.x * x * w, z + 0.0022 + h * (Math.abs(x) > 1.5 ? 0 : 0.7 + 0.5 * Math.abs(Math.sin(i * 2.3 + x * 5)))); col.push(...RIM(k)); }
        if (i) for (let j = 0; j < 6; j++) { const o = (i - 1) * 7 + j; idx.push(o, o + 7, o + 1, o + 1, o + 7, o + 8); }
      });
      mesh(p, g, null, pos, col, idx);
    }
  }
  // an organ was taken out: the holes behind it show
  function redo(p) {
    for (const g of Object.values(p.faces ?? {})) {
      if (!g.userData.cap || !g.parent) continue;
      for (const m of g.children.filter((o) => o.userData.shot)) { m.removeFromParent(); m.geometry.dispose(); }
      crater(p, g.userData.cap, g);
    }
  }
  // the middle joint of a body opens: a hole in the skin right there is half on one side, half on the other
  function share(a, b) {
    const X = new THREE.Vector3(1, 0, 0), out = new Map([[a, []], [b, []]]);
    for (const [p, o] of [[a, b], [b, a]]) for (const s of p.shapes ?? []) {
      const two = cutShape(s, X, 0, p.kit.center), mine = p.kit.center.x > 0 ? two.up : two.down, other = p.kit.center.x > 0 ? two.down : two.up;
      if (mine) out.get(p).push(mine);
      if (!other) continue;
      const pos = Float32Array.from(other.pos), d = _v.subVectors(p.kit.center, o.kit.center);
      for (let i = 0; i < pos.length; i += 3) { pos[i] += d.x; pos[i + 1] += d.y; pos[i + 2] += d.z; }
      out.get(o).push({ pos, nor: other.nor, col: other.col, uv: other.uv, idx: other.idx, hole: other.hole });
    }
    for (const [p, list] of out) if (p.shapes?.length || list.length) { p.shapes = list; p.redraw = true; }
  }
  return { add, crater, redo, share };
}
