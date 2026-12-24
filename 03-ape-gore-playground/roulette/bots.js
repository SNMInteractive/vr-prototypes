// The computer apes at the roulette table. Each is the same rigged ape as an online player (net/remote-apes.js, a set of
// its own); every player's game moves them itself from the state of the match, so nothing about them goes over the net.
// pose(nr, ...) gives where the head is and where each hand's grip is; the arms reach there with a two-bone solve.
import * as THREE from 'three';
import { createRemoteApes } from '../net/remote-apes.js';

const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0), INV = new THREE.Matrix4();

export function createBots(G) {
  const apes = createRemoteApes(Object.create(G, { friendLights: { value: [] } }));   // (the torch lights belong to the real players)
  const rigs = new Map();   // nr -> the arms as they are at rest
  function add(nr, color) {
    const p = apes.add(nr);
    p.tag.scale.setScalar(0);   // (the board has their names)
    if (p.color !== color) apes.push(nr, { t: performance.now() - 1, col: color });
    p.tag.scale.setScalar(0);
    return p;
  }
  function remove(nr) { apes.remove(nr); rigs.delete(nr); }
  const clear = () => { for (const nr of [...apes.players.keys()]) remove(nr); };

  function rigOf(p) {
    if (rigs.has(p.nr)) return rigs.get(p.nr);
    const A = p.ape, info = apes.info;
    if (!A || !info) return null;
    const out = { sides: {} }, V = (a) => new THREE.Vector3(...a);
    INV.copy(A.rig.parent.matrixWorld).invert();
    for (const S of ['L', 'R']) {   // (the hands hang on the rig, not on the arms, and nothing has moved them yet)
      const bones = ['upperarm', 'forearm', 'hand', 'ftwist'].map((n) => A.bones[`${n}_${S}`]), g = info.grips[S];
      A.rig.updateMatrixWorld(true);
      // the hand bone in the grip's frame, both as the model was made
      const inGrip = new THREE.Matrix4().makeBasis(V(g.x), V(g.y), V(g.z)).setPosition(V(g.origin)).invert().multiply(_m.multiplyMatrices(INV, bones[2].matrixWorld)), pos = new THREE.Vector3(), quat = new THREE.Quaternion();
      inGrip.decompose(pos, quat, _s);
      out.sides[S] = { bones, rest: bones.map((b) => ({ p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone() })), pos, quat, up: info.arm_upper, low: info.arm_lower };
    }
    rigs.set(p.nr, out);
    return out;
  }
  function turnTo(bone, to) {   // turn an arm bone about its joint until it points at `to` (it runs along its +y)
    bone.getWorldPosition(_a); bone.getWorldQuaternion(_q2);
    _q.setFromUnitVectors(_b.set(0, 1, 0).applyQuaternion(_q2), _c.copy(to).sub(_a).normalize());
    setWorldQuat(bone, _q.multiply(_q2));
  }
  function setWorldQuat(bone, q) { bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q)); bone.updateMatrixWorld(true); }

  // this frame's poses: nr -> { hp, hq, yaw, grip: { L: { p, q }, R: { p, q } }, curl: [6], jaw, lost: its left arm is gone }
  function step(dt, poses) {
    const ints = (p, q) => [p.x * 1000, p.y * 1000, p.z * 1000, q.x * 1e4, q.y * 1e4, q.z * 1e4, q.w * 1e4].map(Math.round), t = performance.now();
    for (const [nr, o] of poses) apes.push(nr, { t, h: ints(o.hp, o.hq), c: o.curl.map((v) => v * 100), j: (o.jaw ?? 0) * 100 });
    apes.step(dt);
    for (const [nr, o] of poses) {
      const p = apes.players.get(nr), rig = p && rigOf(p);
      if (!rig || !p.group.visible) continue;
      const A = p.ape, k = G.APE_SCALE ?? 1;
      // the body hangs from the neck, facing the table (drawn smaller, like everyone's: index.html APE_SCALE)
      _q.setFromAxisAngle(UP, o.yaw);
      _d.copy(G.NECK_PIVOT).applyQuaternion(p.head.quaternion).add(p.head.position).sub(_v.copy(G.NECK_PIVOT).applyQuaternion(_q));
      _m.compose(_d, _q, _s.setScalar(k)).multiply(A.chestRel).decompose(_d, _q2, _s);
      const chest = A.bones.chest;
      chest.parent.updateWorldMatrix(true, false);
      chest.position.copy(chest.parent.worldToLocal(_d));
      chest.scale.setScalar(k);
      setWorldQuat(chest, _q2.clone());
      for (const S of ['L', 'R']) {
        const r = rig.sides[S], [U, F, H, W] = r.bones, g = o.grip[S], s = S === 'L' ? -1 : 1;
        r.bones.forEach((b, i) => { b.position.copy(r.rest[i].p); b.quaternion.copy(r.rest[i].q); b.scale.copy(r.rest[i].s); });
        U.scale.multiplyScalar(1 / k);   // (the arms keep their size)
        if (o.lost && S === 'L') { U.scale.setScalar(0.001); U.updateMatrixWorld(true); H.scale.setScalar(0.001); H.position.copy(H.parent.worldToLocal(U.getWorldPosition(_a))); H.updateMatrixWorld(true); continue; }
        U.updateMatrixWorld(true);
        const sh = U.getWorldPosition(new THREE.Vector3()), wr = r.pos.clone().applyQuaternion(g.q).add(g.p), dir = wr.clone().sub(sh), len = Math.min(dir.length(), (r.up + r.low) * 0.995);
        dir.normalize();
        const along = (r.up ** 2 + len ** 2 - r.low ** 2) / (2 * len), out = Math.sqrt(Math.max(0, r.up ** 2 - along ** 2));
        const pole = new THREE.Vector3(s * 0.7, -1, 0.35).applyQuaternion(_q.setFromAxisAngle(UP, o.yaw)); pole.addScaledVector(dir, -pole.dot(dir)).normalize();
        turnTo(U, sh.clone().addScaledVector(dir, along).addScaledVector(pole, out));
        const end = sh.clone().addScaledVector(dir, len);
        turnTo(F, end);
        H.position.copy(H.parent.worldToLocal(end));
        setWorldQuat(H, g.q.clone().multiply(r.quat));
        // the hand's roll about the forearm, shared between the elbow and the wrist
        const rel = F.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(H.getWorldQuaternion(_q2)), tau = 2 * Math.atan2(rel.y, rel.w), roll = Math.atan2(Math.sin(tau), Math.cos(tau));
        if (W) { W.quaternion.copy(F.quaternion).multiply(_q2.setFromAxisAngle(UP, roll)); W.updateMatrixWorld(true); }
        F.quaternion.multiply(_q2.setFromAxisAngle(UP, roll / 2)); F.updateMatrixWorld(true);
      }
    }
  }
  return { add, remove, clear, step, apes, headOf: (nr) => apes.players.get(nr)?.head ?? null, setLook: apes.setLook };
}
