// The watch's strap, made to the measure of the arm it is on (Shady, Dec 23, sent a picture of a strap hanging loose
// round the wrist: it was still the ring of the thicker wrist the ape had before its hands were made smaller).
// The arm's skins are cut where the strap goes and the band follows what is there, so it fits any arm that is
// loaded, and the case lies flat on it.
//
// skins: the arm's skinned meshes, as modelled; grip: the controller's place on the model's hand (x out of the back
// of the hand, y up the arm); y: m up the arm to the middle of the watch; reach: half the case's length along the arm.
// Returns { at: the watch's place on the grip (its +Z is the face's way out, its +X up the arm), strap: geometry }
import * as THREE from 'three';

const BAND = { wide: 0.017, thick: 0.0028, gap: 0.0006, case: 0.0125 };   // m; case: from the skin to the face
const TURN = 48;

export function fitWatch(skins, grip, y, reach) {
  const tris = [], inv = grip.clone().invert(), p = [0, 1, 2].map(() => new THREE.Vector3());
  for (const m of skins) {
    const a = m.geometry.attributes.position, ix = m.geometry.index;
    for (let i = 0, n = ix ? ix.count : a.count; i < n; i += 3) {
      for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(a, ix ? ix.getX(i + k) : i + k).applyMatrix4(inv);
      if (p.every((v) => Math.abs(v.y - y) < 0.08 && Math.hypot(v.x, v.z) < 0.15)) tris.push(p.map((v) => v.clone()));
    }
  }
  if (!tris.length) return null;
  // how high the arm's back is, just under the case: the case lies on its two highest places, one at each end
  const top = (at) => { let x = -Infinity; for (const t of tris) for (const v of t) if (Math.abs(v.y - at) < 0.006 && Math.abs(v.z) < 0.012) x = Math.max(x, v.x); return x; };
  const a = top(y - reach * 0.75), b = top(y + reach * 0.75), mid = top(y);
  if (![a, b, mid].every(Number.isFinite)) return null;
  const tilt = Math.atan2(b - a, reach * 1.5), X = new THREE.Vector3(Math.sin(tilt), Math.cos(tilt), 0), Y = new THREE.Vector3(0, 0, 1);
  const Z = new THREE.Vector3().crossVectors(X, Y);
  const at = new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(Math.max(mid, (a + b) / 2) + BAND.case, y, 0);
  // the arm in the watch's own space, cut across at the band's two edges and its middle
  inv.copy(at).invert();
  for (const t of tris) for (const v of t) v.applyMatrix4(inv);
  const cut = (x) => {
    const pts = [];
    for (const t of tris) for (let k = 0; k < 3; k++) {
      const u = t[k], v = t[(k + 1) % 3];
      if ((u.x - x) * (v.x - x) < 0) { const f = (x - u.x) / (v.x - u.x); pts.push([u.y + (v.y - u.y) * f, u.z + (v.z - u.z) * f]); }
    }
    return pts;
  };
  const rows = [-0.5, 0, 0.5].map((k) => ({ x: k * BAND.wide, pts: cut(k * BAND.wide) }));
  if (rows.some((r) => r.pts.length < 12)) return null;
  const lo = Math.min(...rows[1].pts.map((q) => q[1])), hi = Math.max(...rows[1].pts.map((q) => q[1])), cz = (lo + hi) / 2;
  const ys = rows[1].pts.map((q) => q[0]), cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  for (const r of rows) {   // the arm's outline from its middle, a radius for each way round, the dents bridged
    r.R = new Array(TURN).fill(0);
    for (const [u, v] of r.pts) { const i = Math.round((Math.atan2(v - cz, u - cy) / (2 * Math.PI) + 1) * TURN) % TURN; r.R[i] = Math.max(r.R[i], Math.hypot(u - cy, v - cz)); }
    const was = r.R.slice(), wide = r.R.map((_, i) => Math.max(...[-2, -1, 0, 1, 2].map((d) => was[(i + d + TURN) % TURN] * Math.cos((Math.max(0, Math.abs(d) - 1) * 2 * Math.PI) / TURN))));
    r.R = wide.map((_, i) => Math.max(was[i], (wide[(i + TURN - 1) % TURN] + 2 * wide[i] + wide[(i + 1) % TURN]) / 4));
  }
  // the band: flat inside, its outer edges rounded off
  const E = [[0, 0], [0, 0.6], [0.12, 1], [0.5, 1.08], [0.88, 1], [1, 0.6], [1, 0]], pos = [], idx = [], n = E.length;
  for (let i = 0; i < TURN; i++) {
    const w = (i / TURN) * 2 * Math.PI;
    for (const [s, h] of E) {
      const R = s < 0.5 ? rows[0].R[i] + (rows[1].R[i] - rows[0].R[i]) * s * 2 : rows[1].R[i] + (rows[2].R[i] - rows[1].R[i]) * (s * 2 - 1), r = R + BAND.gap + h * BAND.thick;
      pos.push((s - 0.5) * BAND.wide, cy + Math.cos(w) * r, cz + Math.sin(w) * r);
    }
  }
  for (let i = 0; i < TURN; i++) for (let k = 0; k < n; k++) {
    const A = i * n + k, B = i * n + (k + 1) % n, C = ((i + 1) % TURN) * n + k, D = ((i + 1) % TURN) * n + (k + 1) % n;
    idx.push(A, C, B, B, C, D);
  }
  const strap = new THREE.BufferGeometry();
  strap.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  strap.setIndex(idx);
  strap.computeVertexNormals();
  return { at, strap };
}
