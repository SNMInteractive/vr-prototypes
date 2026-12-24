// Tomatoes: a bucket stands between every two stools. Anybody can take one and throw it at anybody, on their turn or not,
// sitting or already out. A throw goes over the net once ('tom') and every game flies it itself; it hurts nobody.
import * as THREE from 'three';

const G0 = 6.5, R = 0.036, LIFE = 9, MAX_FLY = 20, MAX_SPLAT = 26;
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);

// X: { items, room: { x, z, h }, table, heads(): [[nr, position]], hit(nr, at, by), splat(at, normal) }
export function createTomatoes(X) {
  const fly = [], stuck = [];
  function toss(p, v, by) {
    if (fly.length >= MAX_FLY) fly.shift();
    fly.push({ p: p.clone(), v: v.clone(), by, t: 0 });
  }
  function stick(at, n) {
    if (stuck.length >= MAX_SPLAT) stuck.shift();
    // (each a hair higher than the last: two on one spot must not flicker)
    stuck.push({ p: at.clone().addScaledVector(n, 0.002 + (stuck.length % 9) * 0.0006), q: new THREE.Quaternion().setFromUnitVectors(UP, n).multiply(_q.setFromAxisAngle(UP, Math.random() * 6)), t: 0, s: 0.8 + Math.random() * 0.5 });
  }
  function land(f, n) { stick(f.p, n); X.splat(f.p, n); }
  function wall(f, old) {   // what of the room it met, as the way it faces, or null
    const { x, z, h } = X.room, T = X.table;
    if (old.y >= T.h && f.p.y < T.h + 0.01 && Math.hypot(f.p.x, f.p.z) < T.r) { f.p.y = T.h + 0.004; return _v.set(0, 1, 0); }
    if (f.p.y < 0) { f.p.y = 0; return _v.set(0, 1, 0); }
    if (f.p.y > h) { f.p.y = h; return _v.set(0, -1, 0); }
    if (Math.abs(f.p.x) > x - 0.032) { f.p.x = Math.sign(f.p.x) * (x - (f.p.x > 0 && f.p.z > 0.3 && f.p.z < 2.7 ? 0.032 : 0)); return _v.set(-Math.sign(f.p.x), 0, 0); }
    const board = Math.abs(f.p.x) < 1.74 && Math.abs(f.p.y - 1.98) < 0.84 ? 0.064 : 0;   // (den.js: the boards hang before both end walls)
    if (Math.abs(f.p.z) > z - board) { f.p.z = Math.sign(f.p.z) * (z - board); return _v.set(0, 0, -Math.sign(f.p.z)); }
    return null;
  }
  const old = new THREE.Vector3(), mid = new THREE.Vector3();
  function step(dt) {
    const heads = fly.length ? X.heads() : [];
    for (let i = fly.length - 1; i >= 0; i--) {
      const f = fly[i], n = Math.max(1, Math.ceil(dt * f.v.length() / 0.08));
      let gone = false;
      for (let k = 0; k < n && !gone; k++) {
        const h = dt / n;
        old.copy(f.p);
        f.v.y -= G0 * h; f.p.addScaledVector(f.v, h); f.t += h;
        for (const [nr, at] of heads) {
          if (nr === f.by && f.t < 0.4) continue;
          const head = at.distanceTo(f.p) < 0.15 + R, body = !head && mid.copy(at).setY(at.y - 0.34).distanceTo(f.p) < 0.17 + R;
          if (head || body) { X.splat(f.p, mid.copy(f.v).normalize().negate()); X.hit(nr, f.p, f.by, head); gone = true; break; }
        }
        if (!gone) { const w = wall(f, old); if (w) { land(f, w.clone()); gone = true; } }
      }
      if (gone || f.t > 6) fly.splice(i, 1);
      else X.items.put('tomato', f.p, _q.setFromAxisAngle(_v.set(1, 0.3, 0).normalize(), f.t * 9));
    }
    for (let i = stuck.length - 1; i >= 0; i--) { const s = stuck[i]; if ((s.t += dt) > LIFE) stuck.splice(i, 1); else X.items.put('splat', s.p, s.q, s.s * Math.min(1, s.t * 14) * Math.min(1, (LIFE - s.t) * 1.5)); }
  }
  // how to throw from a to b in t seconds
  const lob = (a, b, t) => b.clone().sub(a).divideScalar(t).setY((b.y - a.y) / t + G0 * t / 2);
  return { toss, step, lob, clear() { fly.length = stuck.length = 0; }, fly, stuck };
}
