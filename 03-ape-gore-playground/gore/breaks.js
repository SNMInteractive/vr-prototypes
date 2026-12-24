// Bones that break (Shady, Dec 23: "do wetter sounds and bones that break", "focus on physical reactions, tactile
// feedback, and realistic layering"). An arm bone snaps in the middle and the arm hangs there, crooked and floppy; bent
// further, hit again or pulled, the upper end of the bone comes out through the skin; and the arm tears off there more
// easily than anywhere else.
//   in your hands: hold the arm with both and bend or twist it against the way it goes, like a stick
//   hits: a hard punch, an axe that doesn't go through, a bullet that meets the bone, the body thrown hard at something
//
// A broken arm is two parts of the same ape (gore/cut.js splits the skin, as for a blade: "forearm_L~k"), but the skin is
// still whole: it bends over the break the way it does over an elbow, and a joint of kind 'break' keeps the two together
// in the ragdoll. So everything that works on joints (stretching, tearing, blades, the net) works on a break.
// Online it goes as a cut (op.k 2: broken, 3: and through the skin at once), the bone coming out later as EV.GORE 'x'.
import * as THREE from 'three';

export const BREAK = {
  // your hands, one on each side: how far (m) the second one has gone sideways from where it holds the arm, and how far
  // it is turned against it (rad: from, more), added up: 1 breaks it when it lasts `hold` s. (apart: and the hands have
  // to have moved that much against each other: swinging a heavy body about by its arm breaks nothing)
  side: 0.075, apart: 0.1, turn: [0.7, 0.8], hold: 0.05,
  room: 0.05,                  // m of bone on both sides of the break
  punch: 0.6, again: 0.35,     // how hard a punch (0..1): breaks it; drives the broken bone out
  axe: 0.3,                    // ... and a swing of the axe
  bullet: 1.35,                // x the bone's own radius a bullet may pass from its middle
  fall: 5.5,                   // m/s an arm hits something with
  kink: 0.92, swing: 0.5, twist: 0.9,   // rad: how it hangs: always a bit crooked, floppy round that
  open: 1.3,                  // rad of bend that brings the bone out
  pull: 0.3,                   // ... or this share of the pull that tears it off
  easier: 0.62,                // x the pull that takes an arm off at a joint
  blend: 0.034, lump: 0.013,   // m: how sharp the skin folds, how high the bone stands under it
  out: 0.055,                  // m of bone you see
  hurt: 0.5, pain: [0.8, 1.1], // what it does to a living dummy (REACT in gore/react.js): under the skin, and through it
};
const ARM = { upperarm: true, forearm: true }, LIMB = { upperarm: true, forearm: true, hand: true };
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep, rnd = (a, b) => a + Math.random() * (b - a);

// D: bodies, cutting, flesh(), wounds, spatter, batches, NET, buildRag, unstretch, attachHand, ragHold, boneStub, goreDetail,
// react, apePath, emitBlood, spawnGib, playSound, feel, findPiece, bodyOfPiece, canRip(), tearOf(b), send(message), BLEED_TIME
export function createBreaks(D) {
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _e = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);

  const breakOf = (p) => p.ape.joints.find((j) => j.kind === 'break' && j.intact && (j.a === p || j.b === p)) ?? null;
  // the stretch of bone in an arm part: its line (model frame) and what of it can break, along it in m; null: it can't
  function boneOf(p) {
    if (!ARM[p.kind] || p.kit.caps.some((c) => c.joint === 'break')) return null;
    const A = D.cutting.axisOf(p.kit);
    if (!A) return null;
    const n = A[1].clone().sub(A[0]), len = n.length();
    n.divideScalar(len);
    let lo = Infinity, hi = -Infinity;                     // (a blade may have shortened it)
    const pos = p.kit.meshes[0].geo.attributes.position;
    for (let i = 0; i < pos.count; i += 2) { const s = _a.fromBufferAttribute(pos, i).sub(A[0]).dot(n); if (s < lo) lo = s; if (s > hi) hi = s; }
    lo = Math.max(lo, 0) + BREAK.room; hi = Math.min(hi, len) - BREAK.room;
    return hi > lo ? { from: A[0], n, lo, hi, len, r: (s) => A[2] + (A[3] - A[2]) * s / len } : null;
  }

  // ---------- it breaks ----------
  // at: about where, out: the side the bone will come out of (both in the model's frame); open: 1: through the skin at once
  // Here and for the others. The name of the new part is always the same, so two players breaking it at once still agree
  function snap(p, at, out, open = 0, v = 0.6) {
    const b = D.bodyOfPiece(p), B = b && boneOf(p);
    if (!B || !mine(b)) return false;
    const q = B.from.clone().addScaledVector(B.n, clamp(_a.subVectors(at, B.from).dot(B.n), B.lo, B.hi)), o = out.clone().addScaledVector(B.n, -out.dot(B.n));
    if (o.lengthSq() < 1e-6) o.set(0, 0, 1).addScaledVector(B.n, -B.n.z);
    if (o.lengthSq() < 1e-6) o.set(1, 0, 0);
    const own = p.name.split('~')[1] ?? '';
    if (!D.cutting.cut({ d: b.ape.id, t: 'k' + own, p: [p.name], n: B.n, q, a: o.normalize(), lo: -1, hi: 1, v: new THREE.Vector3(v, 0, 0), k: open ? 3 : 2 })) return false;
    ache(p, _a.copy(q).sub(p.kit.center).addScaledVector(o, 0.045), o, open);
    return true;
  }
  // a living dummy feels it (gore/react.js): it lets that arm hang and gets away from you; open: there is a wound to hold
  function ache(p, hole, n, open) {
    const b = D.bodyOfPiece(p);
    if (b?.pieces.some((x) => x.kind === 'torso')) D.react.hit(b, p, hole, n, { pain: open ? BREAK.pain[1] : BREAK.pain[0], soft: !open });
  }
  // (only whoever moves a loose body says what happens to it; a living dummy, and one that hangs from your hand, is anyone's)
  const mine = (b) => b.pinned || !!b.primary || !!b.drive || (b.ape.lives && !b.ape.dead) || (!b.netHeld && (D.NET.moves?.(b) ?? true));

  // the op of a break, from here or from another player (gore/cut.js run)
  function run(op, { quiet = false } = {}) {
    const p = D.findPiece(op.d, op.p[0]), b = p && D.bodyOfPiece(p);
    if (!b || !boneOf(p)) return null;
    b.obj.updateMatrixWorld(true);
    D.unstretch(b);
    const n = op.n, d = n.dot(op.q), r = D.cutting.slicePart(b, p, n, d, () => true, op.t, null, true), q = r?.made[0];
    if (!r) return null;
    const ape = b.ape, out = op.a.clone(), j = { name: `break_${q.name}`, kind: 'break', a: p, b: q, intact: true, at: op.q.clone(), axis: n.clone(), out, poke: null };
    ape.joints.push(j);
    (ape.broken ??= {})[p.side] = true;   // (an arm it can't use any more)
    ape.total = (ape.total ?? 10) + r.made.length;
    for (const x of [p, q]) for (const m of x.kit.meshes) lump(m.geo, op.q, out);
    seam(p, q, n, d); seam(q, p, n, d);
    // the ragdoll again, with one more link; hands go on holding what is in them
    const held = [b.primary, b.secondary].filter(Boolean), stand = b.stand;
    b.rag = D.buildRag(b, b.rag);
    if (stand) stand.L = b.rag.linkByPiece.get(b.pieces.find((x) => x.kind === 'torso'));
    for (const h of held) if (h.piece === p || h.piece === q) h.piece = q.kit.box.distanceToPoint(q.node.worldToLocal(_a.copy(h.pos))) < p.kit.box.distanceToPoint(p.node.worldToLocal(_b.copy(h.pos))) ? q : p;
    if (b.drive) { b.drive.L = b.rag.linkByPiece.get(b.pieces.find((x) => x.kind === 'torso' && b.rag.linkByPiece.get(x))); b.drive.pins = []; b.drive.pinned = null; b.drive.awake = true; }   // (it goes on moving by itself)
    if (b.primary) D.attachHand(b, b.primary);
    if (b.secondary) D.ragHold(b, b.secondary);
    b.wounds = b.pieces.flatMap((x) => x.wounds);
    const at = p.node.localToWorld(op.q.clone().sub(p.kit.center)), k = clamp(op.v.x, 0.3, 1);
    if (!quiet) {
      D.playSound('snap', at, 0.9 + 0.5 * k, 1.05 - 0.12 * k + rnd(-0.04, 0.04));
      for (const h of held) D.feel.play(h, 'snap', k);
      b.sleeping = false;
      // the loose end drops and whips round
      const L = b.rag.linkByPiece.get(q);
      if ((b.pinned || b.drive) && !ape.dead) D.wounds.startRock(b, _a.copy(out).transformDirection(p.node.matrixWorld), 0.15 + 0.35 * k);
      if (L && !L.kin) L.w.add(_b.crossVectors(out, n).transformDirection(p.node.matrixWorld).multiplyScalar(4 + 5 * k));
      if (!ape.dead) ape.hurt = (ape.hurt ?? 0) + BREAK.hurt;
    }
    if (op.k === 3) poke(j, quiet);
    return { list: [b], done: [r], joint: j };
  }

  // the skin over the break: both parts bend with each other there, half and half at the break itself
  function seam(p, o, n, d) {
    const slot = p.kit.slots.length + 1, geo = p.kit.meshes[0].geo, pos = geo.attributes.position, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
    p.kit.slots = [...p.kit.slots, 'break'];
    for (let i = 0; i < pos.count; i++) {
      const w = 0.5 * (1 - smooth(Math.abs(_a.fromBufferAttribute(pos, i).dot(n) - d), 0, BREAK.blend));
      if (w <= 0) continue;
      let least = 1;
      for (let c = 0; c < 4; c++) sw.array[i * 4 + c] *= 1 - 2 * w;   // (what else it follows, an elbow say, is the same on both sides of the break: nothing)
      for (let c = 1; c < 4; c++) if (sw.array[i * 4 + c] < sw.array[i * 4 + least]) least = c;
      si.array[i * 4 + least] = slot; sw.array[i * 4 + least] = w;
      let rest = 0;
      for (let c = 1; c < 4; c++) rest += sw.array[i * 4 + c];
      sw.array[i * 4] = 1 - rest;
    }
    const mesh = p.skins[0], S = mesh.skeleton, bones = S.bones.slice(0, slot), inv = S.boneInverses.slice(0, slot);
    while (bones.length < slot) { bones.push(p.node); inv.push(inv[0].clone()); }
    bones.push(o.node); inv.push(new THREE.Matrix4().makeTranslation(_a.subVectors(p.kit.center, o.kit.center)).multiply(inv[0]));
    S.dispose();
    mesh.skeleton = new THREE.Skeleton(bones, inv);
  }
  // the broken end stands up under the skin
  function lump(geo, at, out) {
    const pos = geo.attributes.position, nor = geo.attributes.normal, s2 = 2 * 0.021 ** 2;
    for (let i = 0; i < pos.count; i++) {
      const up = _a.fromBufferAttribute(pos, i).sub(at).dot(out);
      if (up <= 0) continue;
      _a.addScaledVector(out, -up);
      const g = BREAK.lump * Math.exp(-_a.lengthSq() / s2) * smooth(up, 0.005, 0.03);
      if (g < 1e-4) continue;
      pos.setXYZ(i, pos.getX(i) + out.x * g, pos.getY(i) + out.y * g, pos.getZ(i) + out.z * g);
      _b.fromBufferAttribute(nor, i).addScaledVector(_a, g * 2 / s2).normalize();   // (its slopes)
      nor.setXYZ(i, _b.x, _b.y, _b.z);
    }
  }

  // ---------- the bone comes out ----------
  // the end of the bone still on the body goes on straight where the arm bends away: out through the skin, on j.out's side
  function poke(j, quiet = false) {
    if (j.poke || !j.intact) return false;
    const p = j.a, A = D.cutting.axisOf(p.kit), cap = p.kit.caps.find((c) => c.joint === 'break'), r = clamp(cap?.bones[0]?.[2] ?? A?.[2] ?? 0.018, 0.011, 0.021);
    const dir = j.axis.clone().multiplyScalar(0.62).addScaledVector(j.out, 0.78).normalize(), from = j.at.clone().addScaledVector(j.axis, -0.066).sub(p.kit.center);
    const h = D.flesh().through(p.kit, from, dir, 0.2), h2 = h && h.out > 0 ? null : D.flesh().through(j.b.kit, from.clone().add(p.kit.center).sub(j.b.kit.center), dir, 0.2);
    const far = clamp(h && h.out > 0 ? h.out : h2 && h2.out > 0 ? h2.out : 0.06, 0.03, 0.09), n = (h && h.out > 0 ? h.nOut : j.out).clone(), hole = from.clone().addScaledVector(dir, far);
    const stub = D.boneStub([0, 0, r, r * 0.88], true);
    stub.scale.z = (BREAK.out + 0.022) / 1.35;
    stub.position.copy(from).addScaledVector(dir, far - 0.022);   // (it starts just under the skin: its whole thickness shows, not only the splinter)
    const z = stub.geometry.attributes.position, gk = stub.geometry.attributes.gk;
    for (let i = 0; i < gk.count; i++) gk.setW(i, Math.min(1, gk.getW(i) + 0.75 * smooth(z.getZ(i), 0.42, 0.8)));   // (pale where it is clear of the wound)
    stub.quaternion.setFromUnitVectors(Z, dir);
    p.node.add(D.goreDetail(stub));
    D.batches.add(stub);
    j.poke = { mesh: stub, dir, len: far + BREAK.out };
    const b = D.bodyOfPiece(p);
    if (!b) return true;
    D.flesh().addHole(b, p, hole, n, dir, r * 1.7, true, (Math.abs(hole.x * 91 + hole.z * 57)) % 1);   // (torn open from inside, like where a bullet comes out)
    D.flesh().bleeds(b, p, [hole.clone()], n, 0.45, 0.8);
    if (quiet) return true;
    p.node.updateWorldMatrix(true, false);
    const at = p.node.localToWorld(hole.clone()), away = n.clone().transformDirection(p.node.matrixWorld);
    D.emitBlood(at, away, 34, 2.1, 0.7);
    D.spatter.hurt(p, [hole], 0.03, 0.8);
    for (let i = 0; i < 2; i++) D.spawnGib(at, _a.copy(away).multiplyScalar(rnd(0.6, 1.5)).add(_b.set(rnd(-0.4, 0.4), rnd(0, 0.7), rnd(-0.4, 0.4))));
    D.playSound('stab', at, 1, 0.8);
    D.playSound('snap', at, 0.55, 1.2);
    for (const g of [b.primary, b.secondary]) if (g) D.feel.play(g, 'stabbone', 0.6);
    b.sleeping = false;
    return true;
  }
  function pokeOut(j) {        // you did it: here and for the others
    const b = D.bodyOfPiece(j.a);
    if (!b || j.poke || !mine(b) || !poke(j)) return;
    ache(j.a, j.poke.mesh.position.clone(), j.out, 1);
    D.send({ k: 'x', d: b.ape.id, p: j.b.name });
    if (!b.pinned) D.NET.ownBody?.(b);
  }
  function fromNet(d, quiet) {
    const p = D.findPiece(d.d, d.p), j = p && breakOf(p);
    if (j) poke(j, quiet);
  }
  // it tears off there (index.html openJoint): the bone ends of the open faces take over
  function torn(j) {
    if (!j.poke) return;
    j.poke.mesh.removeFromParent();
    j.poke = null;
  }

  // ---------- hits ----------
  // something hits an arm: hole in the part's frame, dir (world), k: how hard 0..1, need: how hard it has to be
  function hit(tp, hole, dir, k, need) {
    if (!ARM[tp.kind]) return;
    const j = breakOf(tp);
    if (j) { if (k > Math.min(need, BREAK.again)) pokeOut(j); return; }
    if (k < need) return;
    const out = dir.clone().applyQuaternion(tp.node.getWorldQuaternion(_q).invert());
    snap(tp, hole.clone().add(tp.kit.center), out, k > 0.85 ? 1 : 0, k);
  }
  // a bullet from a to b (world) through this part: does it meet the bone?
  function shot(tp, from, to, dir) {
    const B = boneOf(tp);
    if (!B) return;
    tp.node.updateWorldMatrix(true, false);
    const o = tp.node.worldToLocal(_c.copy(from)).add(tp.kit.center).clone(), d = tp.node.worldToLocal(_c.copy(to)).add(tp.kit.center).sub(o);
    const L = d.length();
    if (L < 1e-4) return;
    d.divideScalar(L);
    // where the two lines come nearest
    const w = _a.subVectors(o, B.from), e = d.dot(B.n), den = 1 - e * e;
    if (den < 0.05) return;
    const s = (w.dot(B.n) - e * w.dot(d)) / den, t = s * e - w.dot(d);
    if (s < B.lo - 0.02 || s > B.hi + 0.02 || t < -0.01 || t > L + 0.01) return;
    if (_b.copy(o).addScaledVector(d, t).distanceTo(_e.copy(B.from).addScaledVector(B.n, s)) > B.r(s) * BREAK.bullet) return;
    snap(tp, _b.clone(), d, 1, 0.8);
  }

  // ---------- every frame ----------
  const chain = (b) => {       // the arm between your two hands, from one to the other, or null: { parts, joints }
    const pA = b.primary?.piece, pB = b.secondary?.piece;
    if (!pA || !pB || pA === pB || pA.side !== pB.side || !LIMB[pA.kind] || !LIMB[pB.kind]) return null;
    const path = D.apePath(b, pA, pB);
    return path?.length && path.every((j) => LIMB[j.a.kind] && LIMB[j.b.kind]) ? path : null;
  };
  function bend(b, dt) {       // your hands on it
    const path = chain(b), A = b.primary, C = b.secondary, L = C?.ragLink, K = b.heldLink;
    if (!path || !L || !K || L === K) { b.strain = null; return; }
    // (as the arm was when the second hand took it; let go or take another part and it starts again)
    if (b.strain?.L !== L || b.strain.K !== K) {
      const grip = A.grip.getWorldQuaternion(new THREE.Quaternion()).invert(), hand = C.grip.getWorldQuaternion(new THREE.Quaternion());
      b.strain = { L, K, off: hand.clone().invert().multiply(L.q), rel: new THREE.Vector3().subVectors(C.pos, A.pos).applyQuaternion(grip), turn: grip.clone().multiply(hand), sag: new THREE.Vector3(), t: 0, k: 0 };
    }
    const S = b.strain;
    _u.subVectors(C.pos, A.pos);
    if (_u.lengthSq() < 1e-6) return;
    _u.normalize();
    _e.copy(C.ragPt).applyQuaternion(L.q).add(L.x).sub(C.pos).negate();          // from where it holds the arm to where it is
    // what your hands do against each other counts, not the body's weight hanging in them
    A.grip.getWorldQuaternion(_q).invert();
    _w.subVectors(C.pos, A.pos).applyQuaternion(_q).sub(S.rel);
    _b.copy(S.rel).normalize(); _w.addScaledVector(_b, -Math.max(0, _w.dot(_b)));
    const meant = _w.length() / BREAK.apart + clamp((_q.multiply(C.grip.getWorldQuaternion(_q2)).angleTo(S.turn) - BREAK.turn[0]) / BREAK.turn[1], 0, 1);
    if (meant < 0.6) S.sag.lerp(_e, 1 - Math.exp(-dt * 6));
    _e.sub(S.sag);
    _e.addScaledVector(_u, -Math.max(0, _e.dot(_u)));                           // (pulling it longer is tearing, not breaking)
    C.grip.getWorldQuaternion(_q).multiply(S.off);
    _q2.copy(L.q).invert().premultiply(_q);
    if (_q2.w < 0) _q2.set(-_q2.x, -_q2.y, -_q2.z, -_q2.w);
    const turn = 2 * Math.acos(Math.min(1, _q2.w)), was = S.k;
    S.k = Math.min(meant, _e.length() / BREAK.side + clamp((turn - BREAK.turn[0]) / BREAK.turn[1], 0, 1));
    if (S.k > 0.2) for (const h of [A, C]) D.feel.rub(h, 'bone', 0.2 + 0.75 * S.k, 0.12 * Math.abs(S.k - was) / dt);   // you feel it strain, and splinter as it gives
    if (S.k > 0.55 && was <= 0.55) D.playSound('grind', C.pos, 0.5, 1);
    S.t = S.k >= 1 ? S.t + dt : 0;
    if (S.t < BREAK.hold) return;
    S.t = 0;
    // broken already: the bone comes out
    const j = path.find((x) => x.kind === 'break');
    if (j) { pokeOut(j); return; }
    // the part nearest half way between the hands
    _w.addVectors(A.pos, C.pos).multiplyScalar(0.5);
    let best = null, bd = Infinity;
    for (const p of new Set(path.flatMap((x) => [x.a, x.b]))) {
      const B = boneOf(p);
      if (!B) continue;
      const at = p.node.worldToLocal(_c.copy(_w)).add(p.kit.center), s = clamp(_a.subVectors(at, B.from).dot(B.n), B.lo, B.hi), e = at.distanceTo(_b.copy(B.from).addScaledVector(B.n, s));
      if (e < bd) { bd = e; best = { p, B, at: at.clone() }; }
    }
    if (!best) return;
    // which way its far end goes: the bone comes out on the other side
    const far = { hand: 3, forearm: 2, upperarm: 1 }, sign = far[C.piece.kind] >= far[A.piece.kind] ? 1 : -1, go = _e.clone();
    if (go.length() < 0.012) { const s = Math.sqrt(Math.max(0, 1 - _q2.w * _q2.w)) || 1; go.set(_q2.x / s, _q2.y / s, _q2.z / s).cross(_b.copy(best.B.n).transformDirection(best.p.node.matrixWorld)); }
    go.multiplyScalar(-sign).applyQuaternion(best.p.node.getWorldQuaternion(_q).invert());
    if (snap(best.p, best.at, go, 0, clamp(0.5 + 0.2 * S.k, 0.5, 1))) b.strain = null;
  }
  function step(dt) {
    if (dt <= 0) return;
    for (const b of D.bodies.slice()) {
      if (!b.rag || !b.ape) continue;
      // an arm that came down hard on something (index.html stepRagdoll)
      for (const L of b.rag.links) {
        const v = L.knock;
        if (!v) continue;
        L.knock = 0;
        const p = L.parts[0].piece;
        if (v < BREAK.fall || !ARM[p.kind]) continue;
        const j = breakOf(p);
        if (j) pokeOut(j); else if (snap(p, L.knockAt.clone().sub(L.parts[0].off).add(p.kit.center), L.knockN.clone().applyQuaternion(_q.copy(L.q).conjugate()), v > BREAK.fall * 1.35 ? 1 : 0, 0.8)) break;
      }
      if (b.sleeping || b.netHeld) continue;
      if (b.primary && b.secondary && D.canRip() && !D.tearOf(b)) bend(b, dt); else b.strain = null;
      for (const J of b.rag.joints) {
        if (J.kind !== 'break') continue;
        const j = J.j, was = J.bent;
        J.bent = Math.acos(clamp(_a.copy(j.axis).applyQuaternion(J.A.q).dot(_b.copy(j.axis).applyQuaternion(J.B.q)), -1, 1));
        if (!j.intact || was === undefined) continue;
        // the ends grate on each other when it is waved about
        J.rub = (J.rub ?? 0) + Math.abs(J.bent - was);
        for (const h of [b.primary, b.secondary]) if (h && LIMB[h.piece?.kind]) D.feel.rub(h, 'bone', Math.min(0.55, Math.abs(J.bent - was) / dt * 0.12), 0.03 * Math.abs(J.bent - was) / dt);
        if (J.rub > 0.7 && (b.primary || b.secondary)) { J.rub = 0; D.playSound('grind', _c.copy(J.rA).applyQuaternion(J.A.q).add(J.A.x), 0.4, rnd(0.9, 1.15)); for (const h of [b.primary, b.secondary]) if (h && LIMB[h.piece?.kind]) D.feel.play(h, 'thread', 0.4); }
        if (!j.poke && (b.primary || b.secondary) && (J.bent > BREAK.open || (J.pull ?? 0) > BREAK.pull * 0.16)) pokeOut(j);
      }
    }
  }
  // desktop: the bone of the part you clicked, where you clicked it (world)
  function click(p, at) {
    const j = breakOf(p);
    if (j) { if (j.poke) return false; pokeOut(j); return true; }
    if (!boneOf(p)) return false;
    return snap(p, p.node.worldToLocal(at.clone()).add(p.kit.center), at.clone().sub(p.node.getWorldPosition(_a)).applyQuaternion(p.node.getWorldQuaternion(_q).invert()), 0, 0.7);
  }
  return { BREAK, snap, run, poke, pokeOut, hit, shot, torn, step, click, fromNet, breakOf, boneOf };
}
