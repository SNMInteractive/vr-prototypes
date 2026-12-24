// Bloody hand prints (Shady, Dec 23: "leaves footprints when stepped in"). Apes walk on their hands: one that was set down
// in a pool, or that holds something bleeding, leaves its print wherever it is put next, on floors and walls, fainter
// each time until there is nothing left on it. Every client makes them itself, for all players it sees.
import * as THREE from 'three';

const PRINT = { size: 0.098, step: 0.74, dry: 0.02, min: 0.12, still: 0.45, reach: 0.19, near: 0.155 };   // half its length (m); what stays on the hand after each one; how fast it dries (1/s); too little to see; m/s, slower is a hand that stands; m from the middle of the hand to the surface when it holds on; when nobody says so
const UP = new THREE.Vector3(0, 1, 0), SIDES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)];

// D: blood, hit(p, normal) -> how deep, me() -> { L: { side, h }, R }: your hands that are there, others() -> players with
// ape.sides, soaked(h) -> 0..1: is that hand holding something that bleeds
export function createPrints(D) {
  const c = new THREE.Vector3(), w = new THREE.Vector3(), v = new THREE.Vector3(), at = new THREE.Vector3(), n = new THREE.Vector3(), ahead = new THREE.Vector3();
  const all = new WeakMap();           // a hand's bone -> { wet, down, was }
  // the hand's middle -> c, where it points -> ahead
  function pose(side) {
    side.hand.getWorldPosition(w); c.copy(w); ahead.set(0, 0, 0);
    let k = 1;
    for (const f of ['index', 'big', 'thumb']) { const b = side.fingers[f]?.[1]?.bone; if (!b) continue; b.getWorldPosition(v); c.add(v); k++; if (f !== 'thumb') ahead.add(v).sub(w); }
    c.multiplyScalar(1 / k);
  }
  // the surface under the palm, `to` away from it -> at, n
  function under(to, far) {
    for (let s = 0; s <= far; s += 0.02) {
      const d = D.hit(at.copy(c).addScaledVector(to, -s), n);
      if (d > 0 && d < 0.12 && n.dot(to) > 0.6) { at.addScaledVector(n, d); return true; }
    }
    return false;
  }
  function pool() {
    const { decalP, decalR, MAXD } = D.blood;
    for (let i = 0; i < MAXD; i++) { const r = decalR[i]; if (r && Math.abs(at.y - decalP[i * 3 + 1]) < 0.05 && (at.x - decalP[i * 3]) ** 2 + (at.z - decalP[i * 3 + 2]) ** 2 < r * r) return true; }
    return false;
  }
  // anchor: the normal of what it holds on to, null: it is in the air, undefined: nobody knows, look
  function hand(side, right, dt, anchor, soak) {
    let o = all.get(side.hand);
    if (!o) all.set(side.hand, (o = { wet: 0, down: false, was: new THREE.Vector3() }));
    o.wet = Math.max(0, o.wet - PRINT.dry * dt);
    if (soak > 0) o.wet = Math.min(0.85, o.wet + soak * dt * 0.8);
    side.hand.getWorldPosition(w);
    const fast = w.distanceTo(o.was) / Math.max(dt, 1e-3);
    o.was.copy(w);
    let down = !!anchor;
    if (anchor === undefined) down = fast < (o.down ? 1.2 : PRINT.still);   // (it slides a little while the picture catches up)
    if (!down) { o.down = false; return; }
    if (o.down) return;
    pose(side);
    if (anchor ? !under(anchor, PRINT.reach) : !under(UP, PRINT.near) && (o.wet < PRINT.min || !SIDES.some((d) => under(d, PRINT.near)))) return;
    o.down = true;
    if (n.y > 0.5 && pool()) { o.wet = 1; return; }
    if (o.wet < PRINT.min) return;
    D.blood.print(at, n, ahead, right, PRINT.size, o.wet);
    o.wet *= PRINT.step;
  }
  function step(dt) {
    if (dt <= 0) return;
    const m = D.me();
    for (const S of ['L', 'R']) if (m?.[S]) hand(m[S].side, S === 'R', dt, m[S].h.anchor ? m[S].h.normal ?? UP : null, D.soaked(m[S].h));
    for (const p of D.others()) for (const S of ['L', 'R']) if (p.ape?.sides?.[S]?.hand) hand(p.ape.sides[S], S === 'R', dt, undefined, 0);
  }
  return { step, hand, PRINT, wetOf: (side) => all.get(side.hand)?.wet ?? 0 };
}
