// What stabs do to a body (Shady, Dec 22: "make it so the ability to stab people with leftover bones more impactful",
// "when stabbed in specific places you die immediately", "when the part with intestines is damaged enough the
// intestines pour out"). index.html finds where a bone goes in (stepStabs); here is what follows:
//   heart, throat, brain: the point reaching one of them kills at once: a gush, the body drops and shudders
//   belly: every stab adds up; past BELLY it opens and the guts pour out (guts.js), and it dies moments later
//   anywhere: a standing dummy rocks back on its spot, and enough wounds bleed it out
import * as THREE from 'three';

export const HURT = {
  bleedOut: 4.6,               // wounds that kill by themselves: a stab counts 0.7 to 1.4, times where it is:
  part: { torso: 1, belly: 1, head: 1.2, skull: 1, upperarm: 0.6, forearm: 0.4, hand: 0.3 },
  belly: 2.1,                  // belly wounds (0.8 to 1.5 a stab) before it opens
};
// the spots that kill, in the model's frame (x across, y up, z forward); the heart and brain from the organs' own
// places. r: how near the point has to come (m)
const THROAT = { y: [0.475, 0.545], r: 0.062 }, HEART_R = 0.05, HEART_Z = [0, 0.03, 0.058, -0.028], BRAIN_K = 0.92;
const rnd = (a, b) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp;

export function createWounds(D) {
  const _t = new THREE.Vector3(), _a = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _m = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1);
  const seg = new THREE.Line3();
  let spots = null;
  function findSpots() {
    const kit = D.kit(), box = (piece, organ) => { const b = new THREE.Box3(); for (const o of kit.pieces.find((p) => p.name === piece)?.organs ?? []) if (o.organ === organ) { o.geo.computeBoundingBox(); b.union(o.geo.boundingBox); } return b; };
    const h = box('torso_L', 'heart'), br = box('head_L', 'brain').union(box('head_R', 'brain')), g = box('torso_L', 'small_intestine').union(box('torso_R', 'small_intestine'));
    const neck = kit.pieces.find((p) => p.name === 'torso_L').caps.find((c) => c.joint === 'neck');
    spots = { heart: h.getCenter(new THREE.Vector3()), brain: { c: br.getCenter(new THREE.Vector3()), r: br.getSize(new THREE.Vector3()).multiplyScalar(0.5 * BRAIN_K) }, guts: g, neckZ: neck?.origin.z ?? 0 };
    return spots;
  }
  // which spot a bone from the hole to its point (both in the part's frame) has reached
  function reached(tp, hole, tip) {
    const S = spots ?? findSpots(), c = tp.kit.center;
    seg.start.copy(hole).add(c); seg.end.copy(tip).add(c);
    if (tp.kind === 'torso' || tp.kind === 'head') {
      seg.closestPointToPoint(_p.set(0, clamp((seg.start.y + seg.end.y) / 2, ...THROAT.y), S.neckZ), true, _v);
      if (_v.distanceTo(_p) < THROAT.r) return 'throat';
    }
    // (the heart and what is right in front of and behind it: a bone all the way into the middle of the chest counts)
    if (tp.kind === 'torso') for (const z of HEART_Z) if (seg.closestPointToPoint(_p.copy(S.heart).setZ(S.heart.z + z), true, _v).distanceTo(_p) < HEART_R) return 'heart';
    if (tp.kind === 'head') for (let i = 0; i <= 6; i++) {
      _v.lerpVectors(seg.start, seg.end, i / 6).sub(S.brain.c).divide(S.brain.r);
      if (_v.lengthSq() < 1) return 'brain';
    }
    return null;
  }

  // ---------- a stab has gone in ----------
  function stabbed(T, tp, hole, n, strength, axis) {
    const ape = T.ape, k = 0.7 + 0.7 * strength;
    ape.hurt = (ape.hurt ?? 0) + k * (HURT.part[tp.kind] ?? 0.5);
    if (axis && (T.pinned || T.drive) && !ape.dead) startRock(T, axis, strength);
    D.react.hit(T, tp, hole, n, { pain: k * (HURT.part[tp.kind] ?? 0.5), k, axis });
    const S = spots ?? findSpots(), y = hole.y + tp.kit.center.y, z = hole.z + tp.kit.center.z;
    if (tp.kind === 'torso' && !ape.gutsOut && y > S.guts.min.y - 0.02 && y < S.guts.max.y + 0.035 && z > S.guts.min.z - 0.02) {
      ape.belly = (ape.belly ?? 0) + 0.8 + 0.7 * strength;
      if (ape.belly >= HURT.belly) { openBelly(T, tp, hole, n); D.send({ k: 'g', d: ape.id, p: tp.name, h: D.mm(hole), n: D.mm(n) }); }
    }
    if (!ape.dead && ape.hurt >= HURT.bleedOut && ape.fade == null) ape.fade = 1.2;
    if (ape.fade != null) ape.fadeMine = true;
  }
  // while the bone is in (or thrown in): has its point reached something that kills?
  function deep(S) {
    if (!S.T?.ape || S.T.ape.dead) return;
    D.bladeWorld(S.p, S.bl, _t, _a);
    S.tp.node.updateWorldMatrix(true, false);
    const spot = reached(S.tp, S.hole, S.tp.node.worldToLocal(_t));
    if (!spot) return;
    lethal(S.T, S.tp, S.hole, S.n, spot);
    D.send({ k: 'k', d: S.T.ape.id, p: S.tp.name, h: D.mm(S.hole), n: D.mm(S.n), s: spot });
    if (S.W?.primary) { D.feel.play(S.W.primary, 'kill'); }
    D.NET.ownBody?.(S.T);   // it falls the way it falls here, for everyone
  }
  const GUSH = { heart: [95, 3.4, 0.7], throat: [80, 2.7, 1.3], brain: [55, 2.3, 1.2] };
  function lethal(T, tp, hole, n, spot) {
    const [count, speed, spread] = GUSH[spot] ?? GUSH.heart, w = tp.wounds.at(-1);
    if (w) w.spurt = spot === 'brain' ? 0.7 : 1.5;
    T.bleed = D.BLEED_TIME * 1.35;
    tp.node.localToWorld(_t.copy(hole));
    _a.copy(n).transformDirection(tp.node.matrixWorld);
    D.emitBlood(_t, _a, count, speed, spread);
    D.emitBlood(_t, _v.copy(_a).setY(_a.y + 0.6).normalize(), count * 0.5, speed * 0.7, 0.5);
    for (let i = 0; i < (spot === 'brain' ? 3 : 2); i++) D.spawnGib(_t, _v.copy(_a).multiplyScalar(rnd(1, 2)).add(_v2.set(rnd(-0.5, 0.5), rnd(0.3, 1), rnd(-0.5, 0.5))));
    D.playSound('crunch', _t, 1.3, spot === 'throat' ? 1.15 : 0.85);
    D.playSound('suck', _t, 0.9, 0.7, 0.06);
    D.playSound('drip', _t, 0.6, 0.9, 0.5);
    if (spot === 'heart') D.playSound('heart', _t, 1.2, 0.8);
    kill(T, _v.copy(_a).multiplyScalar(-0.9));
  }

  // ---------- dying ----------
  function kill(T, push = null) {
    const ape = T.ape;
    if (ape.dead) return;
    ape.dead = true; ape.deadAt = D.now(); ape.fade = null;
    T.stand = null; T.drive = null;
    if (T.pinned) { D.ragFromNodes(T); T.pinned = false; }
    T.sleeping = false;
    T.spasm = 1.7;
    if (push && T.rag && !T.primary) for (const L of T.rag.links) L.v.addScaledVector(push, L.kind === 'torso' ? 1 : 0.5);
  }
  // it shudders as it goes: jerks in the arms and head, weaker and further apart
  function shudder(T, dt) {
    T.spasm -= dt;
    if (Math.random() > dt * 13) return;
    for (const L of T.rag.links) if (!L.kin && L.kind !== 'torso' && Math.random() < 0.6) L.w.add(_v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(6.5 * Math.min(1, T.spasm)));
  }

  // ---------- a dummy on its spot rocks back from a stab ----------
  // Its chest leans away about the ground under it and swings back; the arms and head follow as a ragdoll.
  function startRock(T, axis, strength) {
    if (T.drive) { D.react.flinch(T, axis, strength); return; }
    const L = T.rag.linkByPiece.get(T.pieces.find((p) => p.kind === 'torso'));
    if (!L) return;
    if (!T.stand) { D.ragFromNodes(T); T.stand = { L, x: L.x.clone(), q: L.q.clone(), ax: new THREE.Vector3(1, 0, 0), a: 0, v: 0, t: 0 }; }
    T.stand.ax.set(axis.z, 0, -axis.x);
    if (T.stand.ax.lengthSq() < 0.01) T.stand.ax.set(1, 0, 0);
    T.stand.ax.normalize();
    T.stand.v = 0.7 + 1.1 * strength;
    T.stand.t = 0;
    T.sleeping = false;
  }
  function rock(T, dt) {
    const S = T.stand, w = 9;
    S.t += dt;
    S.v += (-w * w * S.a - 2 * 0.2 * w * S.v) * dt;
    S.a += S.v * dt;
    const done = S.t > 1.8 && Math.abs(S.a) < 0.002 && Math.abs(S.v) < 0.02;
    _q.setFromAxisAngle(S.ax, done ? 0 : S.a);
    _v.copy(S.x).setY(S.x.y - 0.33);   // turning about the ground under it
    _p.subVectors(S.x, _v).applyQuaternion(_q).add(_v);
    if (done) T.stand = null;
    return _m.compose(_p, _q2.copy(S.q).premultiply(_q), ONE);
  }

  // ---------- the belly opens ----------
  function openBelly(T, tp, hole, n, theirs = false, quiet = false) {
    const ape = T.ape;
    if (ape.gutsOut) return;
    ape.gutsOut = true;
    const w = D.stabWound(T, tp, hole, n, 0.044, 0.6);
    w.spurt = 0.6;
    const box = new THREE.Box3();
    for (const p of T.pieces) if (p.kind === 'torso') box.union(p.kit.box.clone().translate(_v.subVectors(p.kit.center, tp.kit.center)));
    D.guts.pour(tp.node, hole, n, box, { count: 3, len: 1.15, wide: 0.022, secs: 7, push: 0.6, quiet });
    tp.node.localToWorld(_t.copy(hole));
    if (!quiet) D.playSound('rip', _t, 0.8, 0.8);
    if (!ape.dead && ape.fade == null) ape.fade = theirs ? 6 : 2.8;   // (the player who did it says when it dies)
    T.sleeping = false;
  }
  // torn apart (ripApe): the ape is dead, and if it was torn in half its guts slide out of both halves
  function ripped(ape, torn, quiet = false) {
    if (torn.some((j) => (j.kind === 'mid' && j.a.kind === 'torso') || j.kind === 'neck')) { ape.dead = true; ape.deadAt ??= D.now(); ape.fade = null; if (ape.heart && ape.heart.piece.peel == null) ape.heart.life = 1; }
    const j = torn.find((x) => x.kind === 'mid' && x.a.kind === 'torso');
    if (!j || ape.gutsOut) return;
    ape.gutsOut = true;
    const g = (spots ?? findSpots()).guts, mid = g.getCenter(new THREE.Vector3());
    for (const p of [j.a, j.b]) {
      const cap = p.kit.caps.find((c) => c.joint === 'mid'), inside = p.midFace?.organs.filter((m) => m.userData.organ === 'small_intestine') ?? [];
      for (const m of inside) m.removeFromParent();
      if (p.midFace) p.midFace.organs = p.midFace.organs.filter((m) => !inside.includes(m));
      p.node.updateWorldMatrix(true, false);
      D.guts.pour(p.node, _v.set(0, mid.y, mid.z).sub(p.kit.center).clone(), cap.n, p.kit.box, { count: 2, len: 1.35, wide: 0.034, secs: 6, push: 0.5, quiet });
    }
  }

  // blood on the bone that did it
  function bloody(bl) {
    if (!bl.stub || bl.bloody > 2) return;
    bl.stub.geometry = bl.stub.geometry.clone();   // (a new shape, so the batch it is drawn in takes it over)
    const gk = bl.stub.geometry.attributes.gk;   // (its last number: how clean, gore/meat.js)
    bl.bloody = (bl.bloody ?? 0) + 1;
    for (let i = 0; i < gk.count; i++) gk.setW(i, gk.getW(i) * (0.35 + 0.35 * Math.sin(i * 2.3) ** 2));
    gk.needsUpdate = true;
  }

  function step(dt) {
    for (const b of D.bodies) {
      if (!b.ape || b.ape.fade == null || !b.pieces.some((p) => p.kind === 'torso')) continue;
      b.ape.fade -= dt;
      if (b.ape.fade > 0) continue;
      b.ape.fade = null;
      kill(b);
      if (b.ape.fadeMine) { const p = b.pieces.find((q) => q.kind === 'torso'); D.send({ k: 'k', d: b.ape.id, p: p.name, s: 'bled' }); D.NET.ownBody?.(b); }
    }
  }
  // another player's kill ('k') or opened belly ('g')
  // quiet: it happened before you joined
  function fromNet(d, quiet = false) {
    const tp = D.findPiece(d.d, d.p), T = tp && D.bodyOfPiece(tp);
    if (!T) {   // (the part it hit isn't called that here, two cuts crossed on the way: dead is dead)
      const B = d.k === 'k' && (D.bodies.find((b) => b.ape?.id === d.d && b.pieces.some((p) => p.kind === 'torso')) ?? D.bodies.find((b) => b.ape?.id === d.d));
      if (B) { kill(B); if (quiet) B.spasm = 0; }
      return;
    }
    if (d.k === 'k' && (quiet || !d.h)) { kill(T); if (quiet) T.spasm = 0; return; }
    const V = (a) => new THREE.Vector3(a[0] / 1000, a[1] / 1000, a[2] / 1000), hole = V(d.h), n = V(d.n).normalize();
    if (d.k === 'k') { if (!T.ape.dead) lethal(T, tp, hole, n, d.s); } else openBelly(T, tp, hole, n, true, quiet);
  }
  function clear() { /* the wounds go with their bodies */ }
  return { stabbed, deep, lethal, kill, shudder, rock, startRock, ripped, bloody, step, fromNet, clear, reached, findSpots, HURT };
}
