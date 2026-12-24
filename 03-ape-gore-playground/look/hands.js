// Smaller hands for the ape (Shady, Dec 22: "make the model hand smaller"). The models' hands are 30 cm from the
// wrist to the fingertips on an ape whose eyes were 80 cm off the floor (49 cm since Dec 24). Here they are made smaller as the models
// load, yours, the other players' and the dummies' alike, so a torn-off hand is the size of the hand it was.
//
// Everything is drawn in towards the middle of the palm, the point the controller holds: weapons, the watch and
// whatever you grab stay in your hand. The arm grows to meet it and thins towards the new wrist over 19 cm, both
// skins (the hand's and the arm's end inside it) by the same rule, so the wrist stays closed.
// The models' files are not touched: Shady's own smoothed ape can go straight in.
import * as THREE from 'three';

export const HAND = { size: 0.72, wrist: 0.84, joint: 0.1, from: 0.17, to: 0.36 };   // of the model's: the hand, how thick the wrist is; m up the arm from the palm: the wrist joint, how far the hand's skin goes up the arm, and where the arm is as it was

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// t: m from the palm towards the elbow. How far along it ends up, and how much thinner it is there
const along = (t) => t * (1 - (1 - HAND.size) * (1 - smooth(HAND.from, HAND.to, t)));
const across = (t) => (t < HAND.from ? HAND.size + (HAND.wrist - HAND.size) * smooth(0, HAND.joint, t) : 1 - (1 - HAND.wrist) * (1 - smooth(HAND.from, HAND.to, t)));

// moves a point (in place) as the hand shrinks: o the middle of the palm, up the unit way to the elbow
const _r = new THREE.Vector3();
function shrink(p, o, up) {
  _r.subVectors(p, o);
  const t = _r.dot(up);
  if (t >= HAND.to) return p;
  _r.addScaledVector(up, -t).multiplyScalar(across(t));
  return p.copy(o).addScaledVector(up, along(t)).add(_r);
}
function shrinkGeometry(geo, o, up, side) {
  const a = geo.attributes.position, p = new THREE.Vector3();
  for (let i = 0; i < a.count; i++) {
    p.fromBufferAttribute(a, i);
    if (p.x * side < 0.3 || p.distanceTo(o) > 0.5) continue;   // (only that arm: the body and the other one are far off)
    shrink(p, o, up);
    a.setXYZ(i, p.x, p.y, p.z);
  }
  a.needsUpdate = true;
  geo.computeBoundingSphere(); geo.computeBoundingBox();
}
// the round end of the hand's skin, past the joint and inside the arm: drawn in, so it stays in there when the
// wrist bends (it came out behind it as a heel). j: m from the palm to the joint
function tuck(geo, o, up, side, j) {
  const a = geo.attributes.position, p = new THREE.Vector3();
  for (let i = 0; i < a.count; i++) {
    p.fromBufferAttribute(a, i);
    const t = _r.subVectors(p, o).dot(up), d = t - j + 0.008;
    if (p.x * side < 0.3 || d <= 0 || d > 0.08) continue;
    const k = smooth(0, 0.02, d);
    _r.addScaledVector(up, -t).multiplyScalar(1 - 0.12 * k);
    p.copy(o).addScaledVector(up, t - 0.45 * d * k).add(_r);
    a.setXYZ(i, p.x, p.y, p.z);
  }
}
const V = (a) => new THREE.Vector3(...a);

// the player ape (assets/ape-player.glb + .json): its skins, its bones and the places on its wrists
export function shrinkPlayerHands(scene, info) {
  scene.updateMatrixWorld(true);
  const bones = {}, skins = [], done = new Set();
  scene.traverse((m) => { if (m.isBone) bones[m.name] = m; if (m.isSkinnedMesh) skins.push(m); });
  for (const S of ['L', 'R']) {
    const s = S === 'L' ? -1 : 1, o = V(info.grips[S].origin), up = V(info.grips[S].y);
    for (const m of skins) shrinkGeometry(m.geometry, o, up, s);
    const at = new Map();
    bones[`hand_${S}`].traverse((b) => { if (b.isBone) at.set(b, shrink(b.getWorldPosition(new THREE.Vector3()), o, up)); });
    for (const [b, p] of at) { b.position.copy(b.parent.worldToLocal(p)); b.updateMatrixWorld(true); }   // (a parent comes before its children)
  }
  for (const m of skins) if (!done.has(m.skeleton)) { done.add(m.skeleton); m.skeleton.calculateInverses(); }
  // the wrist joint on the grip (x to the hand's side, y up the arm): right at the hand's bone, where the arm's skin ends
  const w = bones.hand_L.getWorldPosition(new THREE.Vector3()).sub(V(info.grips.L.origin));
  info.wristAt = [-w.dot(V(info.grips.L.x)), w.dot(V(info.grips.L.y))];
  // (a welded wrist is one skin with the arm: there is no end to tuck away, and moving it would open the join)
  if (info.wrist !== 'welded') for (const S of ['L', 'R']) for (const m of skins) if (m.name.endsWith(`hand_${S}`)) tuck(m.geometry, V(info.grips[S].origin), V(info.grips[S].y), S === 'L' ? -1 : 1, info.wristAt[1]);
  info.arm_lower = bones.forearm_L.getWorldPosition(new THREE.Vector3()).distanceTo(bones.hand_L.getWorldPosition(new THREE.Vector3()));
  for (const w of [info.watch, info.hud]) if (w) {   // (as far above the joint as they were: a bent wrist doesn't push the arm over the watch's face)
    const k = across(w.y);
    w.y += along(HAND.joint) - HAND.joint;
    for (const x of ['surface_x', 'axis_x']) if (w[x] !== undefined) w[x] = w[x] * k + Math.sign(w[x]) * (x === 'axis_x' ? 0.006 : 0.012);   // (and a little higher: the arm had covered its lowest button)
  }
}

// the dummies (assets/ape-dummy.glb + .json): the hand, the end of the forearm, and the cut between them
export function shrinkDummyHands(scene, info) {
  scene.updateMatrixWorld(true);
  for (const S of ['L', 'R']) {
    const s = S === 'L' ? -1 : 1, wrist = V(info.arms[S].wrist), up = V(info.arms[S].elbow).sub(wrist).normalize();
    const o = wrist.clone().addScaledVector(up, -HAND.joint), move = (a) => shrink(V(a), o, up).toArray();
    for (const part of ['hand', 'forearm']) {
      scene.traverse((m) => { if (m.isMesh && m.name === `SM_ApeDummy_${part}_${S}`) shrinkGeometry(m.geometry, o, up, s); });
      const p = info.pieces[`${part}_${S}`];
      p.center = move(p.center);
      for (const c of p.caps) if (c.joint === 'wrist') {
        const k = across(V(c.origin).sub(o).dot(up));
        c.origin = move(c.origin);
        if (c.pivot) c.pivot = move(c.pivot);
        c.outline = c.outline.map(([x, y]) => [x * k, y * k]);
        c.holes = c.holes.map((h) => h.map(([x, y]) => [x * k, y * k]));
        c.bones = c.bones.map((b) => b.map((v) => v * k));
      }
    }
    info.joints[`wrist_${S}`].p = move(info.joints[`wrist_${S}`].p);
    info.arms[S].wrist = move(info.arms[S].wrist);
  }
}
