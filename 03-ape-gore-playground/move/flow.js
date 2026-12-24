// What keeps moving on your hands smooth (Shady, Dec 23: "make our game be as smooth as" Gilla VR).
//  - History: how fast something moved over the last bit of TIME, not the last few frames, so a push or a throw
//    is as strong at 60 frames a second as at 90, and one late frame doesn't fling you
//  - pairPush: two hands on something share the work. One hand used to overrule the other: its push did nothing,
//    and the body jumped the whole way in one frame when the other hand let go
//  - glide: between two strokes along the ground you keep rolling for a moment instead of braking hard
import * as THREE from 'three';

export const FLOW = {
  LAUNCH: 0.075,          // s of your movement that a push-off is made of
  THROW: 0.06,            // s of the hand's movement that a throw is made of
  GLIDE: [0.11, 0.2],    // s after a hand leaves the ground: free until the first, full braking from the second on
  ROLL: 1.2,              // 1/s, how fast you slow down while it is free
  NEAR: 0.008,            // m, a second hand this close to a surface counts as on it (the first one just lifted you off it)
  TAP: [0.6, 4],          // m/s of a hand meeting a surface: silent under the first, loudest at the second
};

export class History {
  constructor(span) { this.span = span; this.list = []; this.pool = []; }
  clear() { while (this.list.length) this.pool.push(this.list.pop()); }
  add(v, dt) {
    const e = this.pool.pop() ?? { v: new THREE.Vector3(), dt: 0 };
    e.v.copy(v); e.dt = dt;
    this.list.push(e);
    let t = 0;
    for (const x of this.list) t += x.dt;
    while (this.list.length > 1 && t - this.list[0].dt >= this.span) { t -= this.list[0].dt; this.pool.push(this.list.shift()); }
  }
  mean(out) {   // over the last `span` seconds; the oldest frame counts for the part of it that is inside
    out.set(0, 0, 0);
    let left = this.span, sum = 0;
    for (let i = this.list.length - 1; i >= 0 && left > 1e-6; i--) {
      const e = this.list[i], w = Math.min(left, e.dt);
      out.addScaledVector(e.v, w); sum += w; left -= w;
    }
    return sum > 0 ? out.divideScalar(sum) : out;
  }
  turn(q) { for (const e of this.list) e.v.applyQuaternion(q); }
  get last() { return this.list.at(-1)?.v ?? null; }
}

// how hard the ground brakes you, s after your hand left it (full: the usual braking)
export function groundDrag(since, full) {
  const [a, b] = FLOW.GLIDE, t = Math.min(1, Math.max(0, (since - a) / (b - a)));
  return FLOW.ROLL + (full - FLOW.ROLL) * t * t * (3 - 2 * t);
}

// Two hands that hold on to something, each now `off` (world) from where it took hold, on a surface facing `n`.
// Along the surfaces the body goes the average of what the two ask for; out of them, as far as the deeper one needs.
const _t = new THREE.Vector3();
export function pairPush(offA, nA, offB, nB, out) {
  out.copy(offA).addScaledVector(nA, -offA.dot(nA));
  _t.copy(offB).addScaledVector(nB, -offB.dot(nB));
  out.add(_t).multiplyScalar(-0.5);
  for (const [off, n] of [[offA, nA], [offB, nB]]) {
    const s = off.dot(n) + out.dot(n);
    if (s < 0) out.addScaledVector(n, -s);
  }
  return out;
}
