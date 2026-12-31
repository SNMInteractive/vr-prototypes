// Being Bonegrin and what it does to apes, for every mode that has it (baboon/game.js, arena/game.js): becoming the
// monster, the other players' monster, picking apes up, tearing and biting them apart, the bodies they leave.
// The mode (X) keeps the rules: { map (its groundAt, inSafe, group), roster(), myNr(), coatOf(nr), label(nr),
// monsterNr() (who is Bonegrin now, 0: nobody), hunting() (it may grab and bite now), isDead(nr), iAmDead(),
// say, sound, hurt() (an arm came off you), die(by) (you were torn apart), onKilled(nr, by), onBecome(on) }.
// kitOf(nr) (optional): the kit of the monster that player has equipped, without it everyone's is `kit`.
// The playground has more than one at a time, and dummies to bite: monsters() (their numbers), dummies() (bodies).
import * as THREE from 'three';
import { createBaboon } from './monster.js';
import { bloodPlan } from './skin.js';

const BABOON_SCALE_PLAYER = 1.6;   // the baboon player's hands and eyes are this much bigger (long arms, a giant)
// What Bonegrin's hand takes hold of: the part of an ape whose surface is nearest its palm, within GRAB.reach.
// Each part is a ball or a capsule round where its client says it is (m, about the ape's size). Arms win a
// near tie (GRAB.armWin), so a hand against the belly is still a hand. Shady (Dec 14): "you can easily grab a
// player hands and cut it cuz big hands cause you to rip the whole body killing the player instanly": the
// body used to win from 48 cm away (30 cm reach + an 18 cm head start), over a hand 10 cm from the palm.
export const GRAB = {
  reach: 0.13, armWin: 0.05,
  head: 0.11,                                   // ball round the head
  body: { top: 0.17, bottom: 0.4, r: 0.14 },    // capsule below the head (you are 0.49 m tall: it ends at the floor)
  hand: 0.07, fore: 0.05, foreLen: 0.24,        // ball round the hand, then the forearm toward the shoulder
  shoulder: [0.14, -0.22, 0.08],                // a shoulder in the head's frame, turned with its yaw (out to the side, down, back)
};

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

export function createHunt(G, kit, X) {
  const { roster, myNr, coatOf, label, say, sound } = X;
  let iAmBaboon = false, killN = 0;

  // ---------- the monster: footsteps, hand prints, a trail of blood ----------
  // The computer baboon's steps make sound; a player baboon's feet only follow its body (they are not its
  // hands), so they are silent: its hands make the sound when they land (handLanded).
  // Shady: "make it much quieter": about a quarter as loud up close and fading out over a few metres
  // (it was 2.4 / 1.8, full volume out to 4 m); two limbs landing together make one sound.
  const STEP_VOL = { foot: 0.55, hand: 0.45 }, STEP_REF = 1.8;
  function onPlant(kind, pos, speed, limb, m, mode) {
    if (mode === 'player') return;
    if (kind === 'hand') handPrint(pos, speed, m);
    const now = performance.now();
    if (now - (m.stepAt ?? 0) < 70) return;
    m.stepAt = now;
    if (kind === 'foot') sound('stomp', pos, STEP_VOL.foot, 0.9, STEP_REF);
    else sound('thud', pos, STEP_VOL.hand, 0.95, STEP_REF);
  }
  function handPrint(pos, speed, m) {
    if (speed > 0.6 || m?.bloody) {
      G.addDecal(pos.x, pos.y, pos.z, 0.13 + Math.random() * 0.06, { angle: Math.random() * 6 });   // a bloody hand print
      if (speed > 2.5) G.addDecal(pos.x - Math.random() * 0.3, pos.y, pos.z - Math.random() * 0.3, 0.2, { stretch: 2.2, angle: Math.atan2(m?.vel?.x ?? 0, m?.vel?.z ?? 1), grow: 0.4 });
      G.emitBlood(_v.copy(pos).setY(pos.y + 0.15), _v2.set(0, 1, 0), 3, 0.8, 0.6);
    }
  }
  const kitOf = (nr) => X.kitOf?.(nr) ?? kit;
  // the computer Bonegrin's dead foot scrapes along: a smear of blood where it was dragged
  function smear(from, to, speed) {
    if (speed < 0.6 || Math.random() < 0.4) return;
    G.addDecal((from.x + to.x) / 2, from.y, (from.z + to.z) / 2, 0.1 + Math.random() * 0.05, { stretch: 2.6, angle: Math.atan2(to.x - from.x, to.z - from.z) });
  }
  function makeMonster(of = kit) {
    const m = createBaboon(of, { groundAt: X.map.groundAt, onPlant: (k, p, s, l, mode) => onPlant(k, p, s, l, m, mode), onDrag: smear });
    m.bloody = true;
    m.kit = of;
    m.dripT = 0;
    X.map.group.add(m.root);
    if (G.spatter) {   // what lands on it stays on it, and it has blood on it from the start (skin.js)
      const skins = m.bloodSkins(), plan = bloodPlan(skins[0]);
      G.spatter.addHost(m, skins, m.skins.map((o) => o.material), () => m.root.visible && X.map.group.visible, { size: 2048, middle: 'Spine02', round: 1.9, near: 2.1, dress: plan });
      const gone = m.dispose;
      m.dispose = () => { G.spatter.removeHost(m); gone(); };
    }
    return m;
  }
  // blood drips off its claws and mouth while it moves
  function drip(m, dt) {
    const sp = Math.hypot(m.vel.x, m.vel.z);
    m.dripT -= dt * (0.6 + sp);
    if (m.dripT > 0) return;
    m.dripT = 0.35 + Math.random() * 0.4;
    m.clawWorld(Math.random() < 0.5 ? 'L' : 'R', _v);
    G.emitBlood(_v, _v2.set(0, -1, 0), 2, 0.3, 0.3);
    if (Math.random() < 0.5) { const g = X.map.groundAt(_v.x, _v.z, _v.y); G.addDecal(_v.x, g, _v.z, 0.05 + Math.random() * 0.05); }
  }

  // ---------- becoming the baboon ----------
  let myMonster = null, myYaw = 0;
  const mine = new Map();   // kit -> your monster of it, built once
  function myMonsterNow() {
    const k = kitOf(myNr());
    if (!mine.has(k)) mine.set(k, makeMonster(k));
    return mine.get(k);
  }
  function becomeBaboon(on) {
    if (on === iAmBaboon) return;
    iAmBaboon = on;
    X.onBecome?.(on);
    if (on) {
      myMonster = myMonsterNow();
      myMonster.root.visible = true;
      myMonster.setFirstPerson(true);
      myMonster.teleport();
      G.setPlayerForm({ scale: BABOON_SCALE_PLAYER, height: myMonster.eyeHeight });
      G.setPlayerLook({ visible: false });
    } else {
      for (const h of G.hands) if (h.holdingApe) onRelease(h);
      const bit = myBite();
      if (bit) releaseBite(bit);
      spitHead();
      if (myMonster) myMonster.root.visible = false;
      G.setPlayerForm(null);
      G.setPlayerLook({ visible: true });
    }
  }
  // builds your monster ahead of time, hidden, so turning into it doesn't freeze a frame
  function prepare() { if (!iAmBaboon) { myMonster = myMonsterNow(); myMonster.root.visible = false; } return myMonster; }
  const _eye = new THREE.Vector3(), _hq = new THREE.Quaternion(), _fw = new THREE.Vector3();
  const handPos = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  const handRot = { L: new THREE.Quaternion(), R: new THREE.Quaternion() };
  function poseMyMonster(dt) {
    G.camera.getWorldPosition(_eye);
    G.camera.getWorldQuaternion(_hq);
    _fw.set(0, 0, -1).applyQuaternion(_hq);
    const yaw = Math.atan2(_fw.x, _fw.z);
    const d = Math.atan2(Math.sin(yaw - myYaw), Math.cos(yaw - myYaw));
    myYaw += Math.abs(d) > 0.7 ? d - Math.sign(d) * 0.7 : d * Math.min(1, dt * 6);
    const hands = {}, handQ = {}, curls = {};
    for (const h of G.hands) {
      if (!h.source) continue;
      const s = h.handedness === 'left' ? 'L' : 'R';
      hands[s] = handPos[s].copy(h.pos);
      handQ[s] = h.grip.getWorldQuaternion(handRot[s]);   // the wrist turns with the controller
      curls[s] = h.apeHand?.curl;                          // and the fingers close like the ape's
    }
    myMonster.pose({ mode: 'player', eye: _eye, headQ: _hq, yaw: myYaw, hands, handQ, curls, jaw: G.voice?.level }, dt);
    drip(myMonster, dt);
  }
  // your hands leave bloody prints where they push off, while you are the baboon
  const anchored = new WeakMap();
  function stepPrints() {
    for (const h of G.hands) {
      const was = anchored.get(h);
      if (h.anchor && !was && h.normal?.y > 0.7) {
        G.addDecal(h.anchor.x, h.anchor.y - 0.07, h.anchor.z, 0.16, { angle: Math.random() * 6 });
        sound('thud', h.anchor, 0.4, 1, 1.5);
      }
      anchored.set(h, !!h.anchor);
    }
  }

  // ---------- other players: the baboon among them, ghosts ----------
  const remoteMonsters = new Map();   // nr -> monster
  const _rh = new THREE.Vector3(), _rq = new THREE.Quaternion();
  function stepRemotes(dt) {
    const r = roster();
    const here = (X.monsters?.() ?? [X.monsterNr()]).filter((nr) => nr && nr !== myNr() && r?.players.includes(nr));
    for (const [nr, m] of remoteMonsters) if (!here.includes(nr)) { m.dispose(); remoteMonsters.delete(nr); }
    for (const nr of here) stepRemote(nr, dt);
  }
  function stepRemote(want, dt) {
    const p = G.NET.remote?.(want);
    if (!p || !p.group.visible) return;
    let m = remoteMonsters.get(want);
    if (m && m.kit !== kitOf(want)) { m.dispose(); m = null; }   // (we didn't know yet which one is theirs)
    if (!m) { m = makeMonster(kitOf(want)); remoteMonsters.set(want, m); m.yaw = 0; }
    p.head.getWorldPosition(_rh);
    p.head.getWorldQuaternion(_rq);
    _fw.set(0, 0, -1).applyQuaternion(_rq);
    const yaw = Math.atan2(_fw.x, _fw.z), d = Math.atan2(Math.sin(yaw - m.yaw), Math.cos(yaw - m.yaw));
    m.yaw += Math.abs(d) > 0.7 ? d - Math.sign(d) * 0.7 : d * Math.min(1, dt * 6);
    m.pose({ mode: 'player', eye: _rh, headQ: _rq, yaw: m.yaw, hands: p.hands || {}, handQ: p.handQ, curls: p.curls, jaw: p.st?.j }, dt);
    drip(m, dt);
    handLanded(m, p);
  }
  // another player's baboon: a thud and a bloody print when its hand comes down on the ground
  // (down within 16 cm of the ground, up again past 26 cm, so a hand resting there sounds once)
  function handLanded(m, p) {
    m.handDown = m.handDown ?? {};
    for (const s of ['L', 'R']) {
      const h = p.hands?.[s];
      if (!h) continue;
      const above = h.y - X.map.groundAt(h.x, h.z, h.y + 0.1);
      if (!m.handDown[s] && above < 0.16) {
        m.handDown[s] = true;
        _v.set(h.x, h.y - above, h.z);
        G.addDecal(_v.x, _v.y, _v.z, 0.16, { angle: Math.random() * 6 });
        sound('thud', _v, 0.4, 1, 1.5);
      } else if (m.handDown[s] && above > 0.26) m.handDown[s] = false;
    }
  }

  // ---------- picking apes up and tearing them apart ----------
  // One hand on an ape picks it up: it hangs from your hand, wherever you carry it (its own client moves it,
  // and every screen draws it in your hand meanwhile). Two hands on it and pull them apart, like the
  // dummies: the part nearest the end of a limb comes off. Head or body: dead. An arm: it comes off and the
  // ape lives on without it (no hand to push or grab with; no arms at all, it can't move).
  // Messages (the baboon's client decides): hold {v, part, hs, by}, drop {v, hs, vel}, limb {v, side, hs, id, x, y, z, yaw}, kill.
  // The bite (Shady, Dec 14: "the monster can bite a head off by putting his mouth near the head holding grip
  // and pulling outward", with a clip from another VR game for how it plays, not how it looks): put your
  // face on an ape's head while you hold a grip and your jaws close on it (hs 'M', the mouth, holds the
  // head like a third hand: no hand on them, they hang from your mouth). Hold their body (or an arm) with
  // a hand as well and pull your head back from that hand: the head comes off in your mouth and they are
  // dead. Let go of every grip and you spit it out (or let go of them).
  const TEAR_PULL = 0.25;   // m further apart than when the second hand (or the mouth) took hold
  const MOUTH = new THREE.Vector3(0, -0.18, -0.08);   // the baboon's mouth from its eyes (the headset's frame; measured on the model)
  const BROW = new THREE.Vector3(0, -0.05, -0.1);     // ...and its face above it: a head anywhere between the two gets bitten
  const BITE_R = 0.22;      // m from that line to the middle of an ape's head
  const MOUTH_HOLD = 4;     // s at most a bitten-off head stays in your mouth (while you hold a grip)
  const TEARS = { head: ['head_L', 'torso_L'], L: ['upperarm_L', 'torso_L'], R: ['upperarm_R', 'torso_R'], body: ['torso_L', 'torso_R'] };
  const holds = new Map();   // victim nr -> { by, parts: { L, R } }: what the baboon's left / right hand holds of them
  const lost = new Map();    // nr -> { L, R }: arms torn off (yours are G.LOST_ARMS)
  const stumps = [];         // { nr, S, mesh, t }
  const handSide = (h) => (h.handedness === 'left' ? 'L' : 'R');
  const myHand = (S) => G.hands.find((h) => h.source && handSide(h) === S);
  const holdSide = (H) => (H.parts.L ? 'L' : H.parts.R ? 'R' : H.parts.M ? 'M' : null);   // (a hand carries them before the mouth does)
  const nextId = () => 100000 + myNr() * 1000 + (killN++ % 1000);
  const r2 = (v) => Math.round(v * 100) / 100;
  // where a part of another ape is, as their client last sent it (before we move their ape into a hand)
  function partAt(p, part, out) {
    if (part === 'L' || part === 'R') return p.hands?.[part] ? out.copy(p.hands[part]) : null;
    out.copy(p.head.position);
    if (part === 'body') out.y -= 0.35;
    return out;
  }
  function myPartAt(part, out) {
    if (part === 'L' || part === 'R') { const h = myHand(part); return h ? out.copy(h.pos) : null; }
    G.apeHead.getWorldPosition(out);
    if (part === 'body') out.y -= 0.35;
    return out;
  }
  // the baboon's mouth: from your headset, or from the head its player sends (hq: its turn, if wanted)
  function mouthOf(by, out, off = MOUTH, hq = _mq2) {
    if (by === myNr()) { G.camera.getWorldPosition(out); G.camera.getWorldQuaternion(hq); }
    else {
      const p = G.NET.remote?.(by);
      if (!p?.head) return null;
      p.head.getWorldPosition(out); p.head.getWorldQuaternion(hq);
    }
    return out.add(_mo.copy(off).applyQuaternion(hq));
  }
  const _mo = new THREE.Vector3(), _mq2 = new THREE.Quaternion();
  // the baboon's hand (hs 'M': its mouth): yours, or the one its player sends
  function baboonHand(by, hs, out) {
    if (hs === 'M') return mouthOf(by, out);
    if (by === myNr()) { const h = myHand(hs); return h ? out.copy(h.pos) : null; }
    const p = G.NET.remote?.(by);
    return p?.hands?.[hs] ? out.copy(p.hands[hs]) : null;
  }
  function headYaw(q) { _fw.set(0, 0, -1).applyQuaternion(q); return Math.atan2(_fw.x, _fw.z); }   // the dummy ape faces +z

  // a dummy ape in their coat, torn the way they were, where they were (lifted off the ground if they
  // were up in the air in the baboon's hand), with the arms they had already lost taken off first
  const piece = (b, name) => b.pieces.find((p) => p.name === name);
  const bodyOf = (pc) => G.bodies.find((x) => x.pieces?.includes(pc));
  function spawnDummyAt(id, head, yaw, color) {
    const g = X.map.groundAt(head.x, head.z, head.y);
    const b = G.spawnApe(head.x, g, head.z, id, { yaw, color });
    const hy = piece(b, 'head_L').node.getWorldPosition(_v2).y;
    if (head.y - hy > 0.15) { b.obj.position.y += head.y - hy; b.obj.updateMatrixWorld(true); G.ragFromNodes(b); }
    b.pinned = false;
    b.sleeping = false;
    return b;
  }
  function tearArmOff(b, S, quiet) {   // returns the arm's body; the rest stays a body of its own
    const pA = piece(b, `upperarm_${S}`), pB = piece(b, `torso_${S}`);
    G.ripApe(bodyOf(pA), null, null, pA, pB, { remote: true, quiet });
    return { arm: bodyOf(pA), rest: bodyOf(pB) };
  }
  // tear: what comes off; 'cloth': nothing yet, whoever holds it is about to tear it slowly (gore/tear.js); 'stab':
  // nothing, a bone did it (stab: where, gore/duel.js)
  // how: the weapon it was, for the Arena's X.deathCry (nothing: a monster tore it apart)
  function makeCorpse(id, head, yaw, color, tear, nr, stab = null, how = null) {
    const cry = (at) => { if (X.deathCry) X.deathCry(at, tear, nr, how); else if (tear !== 'stab' && tear !== 'burnt') sound('roar', at, 2.4, 1.1); };
    const b = spawnDummyAt(id, head, yaw, color);
    G.holes?.onto(b, nr === myNr() ? 'me' : nr, stab ? how : null);
    const gone = nr === myNr() ? G.LOST_ARMS : lost.get(nr);
    for (const S of ['L', 'R']) if (gone?.[S]) { const { arm } = tearArmOff(b, S, true); if (arm) { G.disposeApe(arm); G.removeBody(arm); } }
    if (stab?.w) {   // killed by a weapon: what it did to the body (weapons/flesh.js)
      const pA = piece(b, 'torso_L'), pB = piece(b, 'torso_R'), at = new THREE.Vector3().fromArray(stab.a);
      G.flesh.finish(b, stab.w, tear, at, new THREE.Vector3().fromArray(stab.d).normalize());
      G.emitBlood(at, _v2.set(0, 1, 0), 40, 3.2, 1.2);
      G.addDecal(head.x, X.map.groundAt(head.x, head.z, head.y), head.z, 0.5, { grow: 1.5 });
      cry(at);
      return { part: bodyOf(pA), pA, partB: bodyOf(pB), pB };
    }
    if (tear === 'cloth' || tear === 'stab' || tear === 'burnt') {   // (it stays whole)
      const pA = piece(b, 'torso_L'), pB = piece(b, 'torso_R');
      if (stab) G.duel.woundIt(b, stab); else G.wounds.kill(b);
      if (tear === 'burnt') G.flesh.ignite(b);
      cry(pA.node.getWorldPosition(_v));
      return { part: b, pA, partB: b, pB };
    }
    const [a, c] = TEARS[tear] || TEARS.body;
    const pA = piece(b, a), pB = piece(b, c);
    G.ripApe(bodyOf(pA), null, null, pA, pB, { remote: true });
    // a big spray: it was alive a moment ago
    pA.node.getWorldPosition(_v);
    G.emitBlood(_v, _v2.set(0, 1, 0), 40, 3.2, 1.2);
    const g = X.map.groundAt(head.x, head.z, head.y);
    G.addDecal(head.x, g, head.z, 0.6, { grow: 1.5 });
    cry(_v);
    return { part: bodyOf(pA), pA, partB: bodyOf(pB), pB };
  }
  // an arm torn off an ape, hanging by its hand from the baboon's hand (at), held there if it is yours (h)
  function spawnArm(id, color, S, head, yaw, at, h) {
    const b = spawnDummyAt(id, head, yaw, color);
    const { arm, rest } = tearArmOff(b, S, true);
    if (rest && rest !== arm) { G.disposeApe(rest); G.removeBody(rest); }
    if (!arm) return null;
    const hp = piece(arm, `hand_${S}`) ?? arm.pieces[0];
    hp.node.getWorldPosition(_v2);
    arm.obj.position.add(_v.copy(at).sub(_v2));
    arm.obj.updateMatrixWorld(true);
    G.ragFromNodes(arm);
    arm.bleed = 9;
    piece(arm, `upperarm_${S}`).node.getWorldPosition(_v);
    G.emitBlood(_v, _v2.set(0, 1, 0), 30, 2.6, 1);
    G.playSound('limboff', _v, 1, 1);
    if (h) { h.piece = hp; G.attachHand(arm, h); }
    return arm;
  }
  // a raw stump on the shoulder, and blood pumping out of it for a while
  function addStump(nr, S) {
    const A = nr === myNr() ? G.playerApe && { chest: G.playerApe.chest, upper: G.playerApe.sides[S].upper.bone } : (() => { const a = G.NET.remote?.(nr)?.ape; return a && { chest: a.bones.chest, upper: a.bones[`upperarm_${S}`] }; })();
    if (!A?.chest || !A.upper) return;
    A.upper.getWorldPosition(_v);
    A.chest.updateWorldMatrix(true, false);
    const mesh = new THREE.Mesh(STUMP_GEO, G.fleshMat);
    mesh.position.copy(A.chest.worldToLocal(_v));
    mesh.scale.setScalar(1 / Math.max(1e-3, A.chest.getWorldScale(_v2).x));
    A.chest.add(mesh);
    stumps.push({ nr, S, mesh, upper: A.upper, t: 0, next: 0 });
  }
  // an arm's fur: their coat, or the ape's they stole it from
  function armCoat(nr, S) {
    const g = nr === myNr() ? G.graft?.mine[S] : G.NET.remote?.(nr)?.ga?.[S === 'L' ? 0 : 1];
    return g != null && g >= 0 ? g : nr === myNr() ? G.myColor : coatOf(nr);
  }
  const STUMP_GEO = new THREE.SphereGeometry(0.045, 12, 8).scale(1, 0.8, 1);
  // you find another arm and stick it on (gore/graft.js); the ape whose arm came back: nr's side S
  const grafting = { regrow, say, myNr };
  function regrow(nr, S) {
    for (let i = stumps.length - 1; i >= 0; i--) if (stumps[i].nr === nr && stumps[i].S === S) { stumps[i].mesh.removeFromParent(); stumps.splice(i, 1); }
    const L = lost.get(nr);
    if (L) { L[S] = false; if (!L.L && !L.R) lost.delete(nr); }
    if (nr === myNr()) G.LOST_ARMS[S] = false;
  }
  function growBack(nr) { for (const S of ['L', 'R']) if (lost.get(nr)?.[S]) regrow(nr, S); }   // (arms it stole stay)
  function stepStumps(dt) {
    G.graft?.step(dt, grafting);
    for (const st of stumps) {
      st.t += dt;
      st.next -= dt;
      if (st.next > 0 || st.t > 25) continue;
      st.next = st.t < 6 ? 0.12 : 0.9;
      st.upper.getWorldPosition(_v);
      G.emitBlood(_v, _v2.set(st.S === 'L' ? -0.6 : 0.6, 0.6, 0), st.t < 6 ? 4 : 2, st.t < 6 ? 1.4 : 0.6, 0.5);
    }
  }
  function markLost(nr, S) {
    const L = lost.get(nr) ?? { L: false, R: false };
    L[S] = true;
    if (nr === myNr()) G.graft?.set(S, null);
    lost.set(nr, L);
    if (nr === myNr()) G.LOST_ARMS[S] = true;
    addStump(nr, S);
  }
  function clearLost(nr) {   // nr: one ape's arms grow back (it died), or everyone's (no nr)
    for (let i = stumps.length - 1; i >= 0; i--) if (nr == null || stumps[i].nr === nr) { stumps[i].mesh.removeFromParent(); stumps.splice(i, 1); }
    if (nr == null) lost.clear(); else lost.delete(nr);
    if (nr == null || nr === myNr()) { G.LOST_ARMS.L = G.LOST_ARMS.R = false; G.graft?.clear(); }
  }

  // you are the baboon and you grabbed: is there an ape in your hand? Then you hold it.
  function onGrab(h) {
    if (!iAmBaboon || !X.hunting()) return false;
    const best = pickPart(h.pos);
    if (!best) return false;
    const hs = handSide(h);
    h.holdingApe = best;
    const H = holds.get(best.nr) ?? { by: myNr(), parts: {} };
    H.by = myNr();
    H.parts[hs] = best.part;
    H.pull0 = H.mrel0 = null;   // (pulls count from now: both hands, or this hand and the mouth)
    holds.set(best.nr, H);
    G.NET.sendGame?.({ k: 'hold', v: best.nr, part: best.part, hs, by: myNr() });
    G.pulse(h, 0.7, 70);
    G.playSound('squish', h.pos, 0.6);
    const what = `YOU GRABBED ${label(best.nr)}'S ${best.part === 'head' ? 'HEAD' : best.part === 'body' ? 'BODY' : 'ARM'}`;
    if (H.parts.M && best.part !== 'head') say(what, 'PULL YOUR HEAD BACK', 2.5, '#ff8060');
    else if (!H.parts[hs === 'L' ? 'R' : 'L']) say(what, best.part === 'L' || best.part === 'R' ? 'HOLD ITS BODY WITH YOUR OTHER HAND AND PULL' : 'GRAB WITH YOUR OTHER HAND AND PULL', 2.5, '#ff8060');
    return true;
  }
  // which ape and which part a hand at `at` takes hold of (see GRAB), or null
  const _gp = new THREE.Vector3(), _ga = new THREE.Vector3(), _gb = new THREE.Vector3(), _gs = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function segDist(at, a, b) {   // from a point to the segment a-b
    _gs.subVectors(b, a);
    const t = THREE.MathUtils.clamp(_gp.subVectors(at, a).dot(_gs) / Math.max(1e-9, _gs.lengthSq()), 0, 1);
    return _gp.copy(a).addScaledVector(_gs, t).distanceTo(at);
  }
  function pickPart(at) {
    const r = roster();
    if (!r) return null;
    let best = null, bestD = GRAB.reach;
    for (const nr of r.players) {
      if (nr === myNr() || X.isDead(nr)) continue;
      const p = G.NET.remote?.(nr);
      if (!p || !p.group.visible) continue;
      if (X.map.inSafe(p.head.getWorldPosition(_v).x, _v.z)) continue;   // safe in the safe zone
      const gone = lost.get(nr) || {}, head = _v.copy(p.head.position).add(p.group.position);
      const yaw = headYaw(p.head.quaternion) + Math.PI;   // (headYaw is for dummies, which face +z)
      const tryPart = (part, d) => { if (d < bestD) { bestD = d; best = { nr, part }; } };
      if (!gone.head) tryPart('head', head.distanceTo(at) - GRAB.head);
      if (!gone.body) tryPart('body', segDist(at, _ga.copy(head).setY(head.y - GRAB.body.top), _gb.copy(head).setY(head.y - GRAB.body.bottom)) - GRAB.body.r);
      for (const S of ['L', 'R']) {
        if (gone[S] || !p.hands?.[S]) continue;
        const hand = _v2.copy(p.hands[S]).add(p.group.position);
        const sh = _ga.set(GRAB.shoulder[0] * (S === 'L' ? -1 : 1), GRAB.shoulder[1], GRAB.shoulder[2]).applyAxisAngle(UP, yaw).add(head);
        sh.sub(hand);
        const fore = _gb.copy(hand).addScaledVector(sh, Math.min(1, GRAB.foreLen / Math.max(1e-6, sh.length())));
        tryPart(S, Math.min(hand.distanceTo(at) - GRAB.hand, segDist(at, hand, fore) - GRAB.fore) - GRAB.armWin);
      }
    }
    return best;
  }
  // you let go of an ape: it flies off with your hand's swing
  function onRelease(h) {
    const a = h.holdingApe;
    if (!a) return false;
    h.holdingApe = null;
    const hs = handSide(h), H = holds.get(a.nr);
    if (H) { delete H.parts[hs]; H.pull0 = H.mrel0 = null; if (!holdSide(H)) holds.delete(a.nr); }
    _v.copy(h.vel ?? _v.set(0, 0, 0)).multiplyScalar(1.1);
    if (_v.length() > 14) _v.setLength(14);
    G.NET.sendGame?.({ k: 'drop', v: a.nr, hs, vel: [r2(_v.x), r2(_v.y), r2(_v.z)] });
    return true;
  }
  // both your hands on one ape: pull them apart and it tears
  function stepPull() {
    for (const [nr, H] of holds) {
      if (H.by !== myNr() || !H.parts.L || !H.parts.R) continue;
      const hL = myHand('L'), hR = myHand('R');
      if (!hL || !hR) continue;
      const d = hL.pos.distanceTo(hR.pos);
      if (H.pull0 == null) H.pull0 = d;
      const pull = d - H.pull0;
      if (pull > 0.04) { const k = Math.min(1, pull / TEAR_PULL); G.feel.rub(hL, 'skin', 0.2 + 0.7 * k); G.feel.rub(hR, 'skin', 0.2 + 0.7 * k); }
      if (pull > TEAR_PULL) tear(nr, H, hL, hR);
    }
  }
  function tear(nr, H, hL, hR) {
    const a = H.parts.L, b = H.parts.R;
    const arm = (x) => x === 'L' || x === 'R';
    const p = G.NET.remote?.(nr);
    if (!p) return;
    p.head.getWorldPosition(_rh);
    p.head.getWorldQuaternion(_rq);
    const yaw = headYaw(_rq), id = nextId();
    if (arm(a) || arm(b)) {
      if (a === b) { H.pull0 = null; return; }   // both hands on the same arm: nothing to pull apart
      // the arm comes off (with both arms held: the one in the hand that pulled further from the head)
      const hs = arm(a) && arm(b) ? (hL.pos.distanceTo(_rh) > hR.pos.distanceTo(_rh) ? 'L' : 'R') : arm(a) ? 'L' : 'R';
      const S = H.parts[hs], h = hs === 'L' ? hL : hR;
      h.holdingApe = null;
      delete H.parts[hs];
      H.pull0 = null;
      const coat = armCoat(nr, S);
      markLost(nr, S);
      spawnArm(id, coat, S, _rh, yaw, h.pos, h);
      G.NET.sendGame?.({ k: 'limb', v: nr, side: S, hs, id, x: r2(_rh.x), y: r2(_rh.y), z: r2(_rh.z), yaw: r2(yaw), at: [r2(h.pos.x), r2(h.pos.y), r2(h.pos.z)] });
      G.feel.play(h, 'limboff');
      say(`YOU TORE ${label(nr)}'S ARM OFF`, '', 2.5, '#ff8060');
      return;
    }
    // head or body: they are dead
    const kind = a === 'head' || b === 'head' ? 'head' : 'body';
    holds.delete(nr);
    hL.holdingApe = hR.holdingApe = null;
    const { part, pA, partB, pB } = makeCorpse(id, _rh, yaw, coatOf(nr), kind === 'body' ? 'cloth' : kind, nr);
    G.NET.ownApe?.(id);
    // each hand keeps the half nearest it
    if (part && partB && part !== partB) {
      const swap = hL.pos.distanceTo(pA.node.getWorldPosition(_v)) + hR.pos.distanceTo(pB.node.getWorldPosition(_v2)) > hL.pos.distanceTo(pB.node.getWorldPosition(_v)) + hR.pos.distanceTo(pA.node.getWorldPosition(_v2));
      const [bl, pl, br, pr] = swap ? [partB, pB, part, pA] : [part, pA, partB, pB];
      hL.piece = pl; G.attachHand(bl, hL);
      hR.piece = pr; G.attachHand(br, hR);
    } else if (part && kind === 'body') G.holdHalves(part, hL, hR);   // still whole: go on pulling and it tears down the middle
    G.feel.play(hL, 'halved'); G.feel.play(hR, 'halved');
    clearLost(nr);
    G.NET.sendGame?.({ k: 'kill', v: nr, id, tear: kind === 'body' ? 'cloth' : kind, x: r2(_rh.x), y: r2(_rh.y), z: r2(_rh.z), yaw: r2(yaw) });
    X.onKilled(nr, myNr());
    say(kind === 'head' ? `YOU TORE ${label(nr)}'S HEAD OFF` : `YOU TORE ${label(nr)} OPEN`, 'KEEP PULLING', 2.5, '#ff8060');
  }

  // ---------- the bite ----------
  const gripHeld = () => G.hands.some((h) => h.source && h.squeeze && !G.LOST_ARMS[handSide(h)]);
  const _mA = new THREE.Vector3(), _mB = new THREE.Vector3(), _mH = new THREE.Vector3(), _mPrev = new THREE.Vector3(), _mVel = new THREE.Vector3();
  const _seg = new THREE.Line3();
  let mouthHead = null, mouthPrevOk = false, mouthJumps = 0;   // a head you bit off: { b, t }
  function myBite() { for (const [nr, H] of holds) if (H.by === myNr() && H.parts.M) return nr; return 0; }
  function stepBite(dt) {
    mouthOf(myNr(), _mB);
    if (mouthJumps !== G.HOOKS.jumps) { mouthJumps = G.HOOKS.jumps; mouthPrevOk = false; }   // (a snap turn or a new spot: your head didn't swing)
    if (mouthPrevOk && dt > 0) _mVel.subVectors(_mB, _mPrev).divideScalar(dt); else _mVel.set(0, 0, 0);
    _mPrev.copy(_mB); mouthPrevOk = true;
    const grip = gripHeld();
    stepMouthHead(dt, grip);
    let nr = myBite();
    if (nr && (!grip || X.isDead(nr) || !G.NET.remote?.(nr))) { releaseBite(nr); nr = 0; }
    if (!nr && grip && !mouthHead && !chew && X.hunting()) nr = startBite();
    if (!nr) { stepChew(grip); return; }
    // the mouth on the head and a hand on them: pull your head away from that hand and the head comes off.
    // How far: the mouth's move from the hand since both had them, along their neck (from the hand to the
    // mouth) plus any sideways (twisting it off); pushing it back into the body doesn't count.
    const H = holds.get(nr), hs = H.parts.L && H.parts.L !== 'head' ? 'L' : H.parts.R && H.parts.R !== 'head' ? 'R' : null, h = hs && myHand(hs);
    if (!h) { H.mrel0 = null; return; }
    _mA.subVectors(_mB, h.pos);
    if (!H.mrel0) H.mrel0 = _mA.clone();
    _mA.sub(H.mrel0);
    _mH.copy(H.mrel0).normalize();
    const along = _mA.dot(_mH), pull = Math.max(0, along) + _mA.addScaledVector(_mH, -along).length();
    if (pull > 0.04) { const k = Math.min(1, pull / TEAR_PULL); for (const o of G.hands) G.feel.rub(o, 'skin', 0.2 + 0.7 * k); }
    if (pull > TEAR_PULL) biteOff(nr, H, h);
  }
  // a dummy's head the same way: hold its body, put your face on its head, pull your head back
  let chew = null;   // { b, h: the hand that has its body, rel: from that hand to the mouth when it began }
  function stepChew(grip) {
    if (!X.dummies || !X.hunting()) { chew = null; return; }
    if (!chew) {
      if (!grip || mouthHead) return;
      _seg.set(mouthOf(myNr(), _mA, BROW), mouthOf(myNr(), _mH));
      for (const h of G.hands) {
        const b = h.held, hd = b?.pieces?.length > 1 && h.piece && h.piece.kind !== 'head' && piece(b, 'head_L');
        if (!hd || !X.dummies().includes(b)) continue;
        if (_seg.closestPointToPoint(hd.node.getWorldPosition(_v), true, _v2).distanceTo(_v) > BITE_R) continue;
        chew = { b, h, rel: _mB.clone().sub(h.pos) };
        sound('chomp', _mB, 1.2, 0.95 + Math.random() * 0.1, 3);
        G.emitBlood(_mB, _v2.set(0, 0.3, 0), 10, 1.2, 0.6);
        for (const o of G.hands) G.pulse(o, 0.8, 90);
        say('YOU BIT ITS HEAD', 'PULL YOUR HEAD BACK', 2, '#ff8060');
        break;
      }
      return;
    }
    const { b, h, rel } = chew;
    if (!grip || h.held !== b || !G.bodies.includes(b)) { chew = null; return; }
    _mA.subVectors(_mB, h.pos).sub(rel);
    _mH.copy(rel).normalize();
    const along = _mA.dot(_mH), pull = Math.max(0, along) + _mA.addScaledVector(_mH, -along).length();
    if (pull > 0.04) { const k = Math.min(1, pull / TEAR_PULL); for (const o of G.hands) G.feel.rub(o, 'skin', 0.2 + 0.7 * k); }
    if (pull < TEAR_PULL) return;
    chew = null;
    const pA = piece(b, 'head_L'), pB = b.pieces.find((q) => q.kind === 'torso'), on = G.hands.filter((o) => o.held === b).map((o) => [o, o.piece]);
    if (!pA || !pB || !G.ripApe(b, null, null, pA, pB)) return;
    const head = bodyOf(pA);
    for (const [o, was] of on) {   // the hands keep the body
      const rest = was && bodyOf(was);
      o.held = null;
      if (rest && rest !== head) { o.piece = was; if (rest.primary) { rest.secondary = o; o.held = rest; } else G.attachHand(rest, o); }
    }
    mouthHead = { b: head, piece: pA, t: 0 };
    head.pinned = true;
    for (const o of G.hands) G.pulse(o, 1, 200);
    sound('chomp', _mB, 1.6, 0.8, 3);
  }
  // your face on a head (not one held in a hand, not in the safe zone): the jaws close on it
  function startBite() {
    const r = roster();
    if (!r) return 0;
    mouthOf(myNr(), _mA, BROW);
    mouthOf(myNr(), _mB);
    _seg.set(_mA, _mB);
    let best = 0, bestD = BITE_R;
    for (const nr of r.players) {
      if (nr === myNr() || X.isDead(nr)) continue;
      const p = G.NET.remote?.(nr);
      if (!p || !p.group.visible || !partAt(p, 'head', _mH)) continue;
      _mH.add(p.group.position);
      if (X.map.inSafe(_mH.x, _mH.z)) continue;
      const H = holds.get(nr);
      if (H && (H.parts.L === 'head' || H.parts.R === 'head')) continue;   // a hand has the head already
      const d = _seg.closestPointToPoint(_mH, true, _v).distanceTo(_mH);
      if (d < bestD) { bestD = d; best = nr; }
    }
    if (!best) return 0;
    const H = holds.get(best) ?? { by: myNr(), parts: {} };
    H.by = myNr();
    H.parts.M = 'head';
    H.mrel0 = null;
    holds.set(best, H);
    G.NET.sendGame?.({ k: 'hold', v: best, part: 'head', hs: 'M', by: myNr() });
    for (const h of G.hands) G.pulse(h, 0.8, 90);
    sound('chomp', _mB, 1.2, 0.95 + Math.random() * 0.1, 3);
    const inHand = (H.parts.L && H.parts.L !== 'head') || (H.parts.R && H.parts.R !== 'head');
    say(`YOU BIT ${label(best)}'S HEAD`, inHand ? 'PULL YOUR HEAD BACK' : 'GRAB THEM WITH A HAND AND PULL YOUR HEAD BACK', 2.5, '#ff8060');
    return best;
  }
  // every grip let go: the jaws open (they drop with your head's swing, unless a hand still has them)
  function releaseBite(nr) {
    const H = holds.get(nr);
    if (!H?.parts.M) return;
    delete H.parts.M;
    H.mrel0 = null;
    if (!holdSide(H)) holds.delete(nr);
    _v.copy(_mVel).multiplyScalar(1.1);
    if (_v.length() > 14) _v.setLength(14);
    G.NET.sendGame?.({ k: 'drop', v: nr, hs: 'M', vel: [r2(_v.x), r2(_v.y), r2(_v.z)] });
  }
  // pulled off: the head is in your mouth, the body stays in the hand that held it, and they are dead
  function biteOff(nr, H, h) {
    const p = G.NET.remote?.(nr);
    if (!p) return;
    p.head.getWorldPosition(_rh);
    p.head.getWorldQuaternion(_rq);
    const yaw = headYaw(_rq), id = nextId();
    holds.delete(nr);
    for (const o of G.hands) if (o.holdingApe?.nr === nr) o.holdingApe = null;
    const { part, pA, partB, pB } = makeCorpse(id, _rh, yaw, coatOf(nr), 'head', nr);
    G.NET.ownApe?.(id);
    if (partB && partB !== part) {   // the hand keeps the body: the part of it nearest the hand
      const near = partB.pieces.reduce((a, q) => (q.node.getWorldPosition(_v).distanceToSquared(h.pos) < a[1] ? [q, _v.distanceToSquared(h.pos)] : a), [pB, Infinity])[0];
      h.piece = near; G.attachHand(partB, h);
    }
    if (part) { mouthHead = { b: part, piece: pA, t: 0 }; part.pinned = true; }
    for (const o of G.hands) G.pulse(o, 1, 200);
    sound('chomp', _mB, 1.6, 0.8, 3);
    clearLost(nr);
    G.NET.sendGame?.({ k: 'kill', v: nr, id, tear: 'head', x: r2(_rh.x), y: r2(_rh.y), z: r2(_rh.z), yaw: r2(yaw) });
    X.onKilled(nr, myNr());
    say(`YOU BIT ${label(nr)}'S HEAD OFF`, '', 2.5, '#ff8060');
  }
  // you killed them without holding on to them (how: 'tail', whip.js): they come apart where they are
  function slay(nr, tear, how) {
    const p = G.NET.remote?.(nr);
    if (!p) return;
    p.head.getWorldPosition(_rh);
    p.head.getWorldQuaternion(_rq);
    const yaw = headYaw(_rq), id = nextId();
    holds.delete(nr);
    for (const o of G.hands) if (o.holdingApe?.nr === nr) o.holdingApe = null;
    makeCorpse(id, _rh, yaw, coatOf(nr), tear, nr);
    G.NET.ownApe?.(id);
    clearLost(nr);
    G.NET.sendGame?.({ k: 'kill', v: nr, id, tear, how, x: r2(_rh.x), y: r2(_rh.y), z: r2(_rh.z), yaw: r2(yaw) });
    X.onKilled(nr, myNr());
    say(`YOU WHIPPED ${label(nr)}${tear === 'head' ? '\'S HEAD OFF' : ' APART'}`, '', 2.5, '#ff8060');
  }
  // the head you bit off sits in your mouth (sent to everyone like a part in your hand) until you let go of
  // every grip, then drops with your head's swing
  function stepMouthHead(dt, grip) {
    const M = mouthHead;
    if (!M) return;
    const b = M.b;
    if (!G.bodies.includes(b)) { mouthHead = null; return; }
    M.t += dt;
    if (!grip || M.t > MOUTH_HOLD || !iAmBaboon) { spitHead(); return; }
    // its middle eases into the mouth (it was where their neck was), turned the way it was
    M.piece.node.getWorldPosition(_v);
    _v2.subVectors(_mB, _v).multiplyScalar(Math.min(1, dt * 25));
    b.obj.position.add(_v2);
    b.obj.updateMatrixWorld(true);
    G.ragFromNodes(b);
    G.NET.ownBody?.(b);
  }
  function spitHead() {
    const M = mouthHead;
    mouthHead = null;
    if (!M || !G.bodies.includes(M.b)) return;
    const b = M.b;
    G.ragFromNodes(b);
    for (const L of b.rag.links) { L.v.copy(_mVel).clampLength(0, 8); L.w.set(0, 0, 0); }
    b.pinned = false;
    b.sleeping = false;
    G.NET.ownBody?.(b);   // (everyone sees it fall where it falls here)
  }

  // messages from the baboon's client
  function applyHold(d) {
    const H = holds.get(d.v) ?? { by: d.by, parts: {} };
    H.by = d.by;
    H.parts[d.hs] = d.part;
    holds.set(d.v, H);
    if (d.v === myNr()) {
      for (const h of G.hands) G.pulse(h, 0.8, 120);
      if (d.hs === 'M') say(`${kitOf(X.monsterNr()).monster.name} BIT YOUR HEAD`, 'DON\'T LET IT PULL IT OFF', 2.5);
      else say(`${kitOf(X.monsterNr()).monster.name} HAS YOU`, 'DON\'T LET IT PULL YOU APART', 2.5);
    }
  }
  function applyDrop(d) {
    const H = holds.get(d.v);
    if (H) { delete H.parts[d.hs]; if (!holdSide(H)) holds.delete(d.v); }
    if (d.v === myNr() && !holds.has(d.v)) dropMe(d.vel);
  }
  function noLonger(nr) {   // that Bonegrin is an ape again, or gone: it holds nobody
    for (const [v, H] of holds) if (H.by === nr) { holds.delete(v); if (v === myNr()) dropMe(null); }
  }
  function applyLimb(d) {
    const H = holds.get(d.v);
    if (H) { delete H.parts[d.hs]; if (!holdSide(H)) holds.delete(d.v); }
    const coat = armCoat(d.v, d.side);
    markLost(d.v, d.side);
    const head = _v3.set(d.x, d.y, d.z), at = d.at ? _v4.fromArray(d.at) : head;
    spawnArm(d.id, coat, d.side, head, d.yaw, at, null);
    if (d.v === myNr()) {
      const h = myHand(d.side);
      if (h) { G.release(h); h.anchor = null; }
      for (const o of G.hands) G.pulse(o, 1, 250);
      X.hurt(d.cut);
      if (!holds.has(d.v)) dropMe(null);
      const both = G.LOST_ARMS.L && G.LOST_ARMS.R;
      say(both ? 'BOTH YOUR ARMS ARE GONE' : d.cut ? 'YOUR ARM GOT CUT OFF' : 'YOUR ARM GOT TORN OFF', both ? 'YOU CAN\'T MOVE' : 'FIND ANOTHER ONE AND STICK IT ON', 3.5);
    } else say(`${label(d.v)} LOST AN ARM`, '', 2, '#ff8060');
  }
  // a blade took your arm off (weapons/arms.js: the bloodglass sword): yours to say, everyone sees it fall
  function loseArm(S) {
    const nr = myNr(), h = myHand(S);
    if (iAmBaboon || !h || lost.get(nr)?.[S]) return;
    G.camera.getWorldPosition(_rh);
    const d = { k: 'limb', cut: 1, v: nr, side: S, hs: '', id: nextId(), x: r2(_rh.x), y: r2(_rh.y), z: r2(_rh.z), yaw: r2(headYaw(G.camera.getWorldQuaternion(_rq))), at: [r2(h.pos.x), r2(h.pos.y), r2(h.pos.z)] };
    G.NET.sendGame?.(d);
    applyLimb(d);
  }
  function applyKill(d, from) {
    holds.delete(d.v);
    if (d.v === myNr()) {
      dropMe(null);
      makeCorpse(d.id, _v.set(d.x, d.y, d.z), d.yaw, G.myColor, d.tear, d.v);
      clearLost(d.v);
      X.die(from, d.how);
    } else {
      makeCorpse(d.id, _v.set(d.x, d.y, d.z), d.yaw, coatOf(d.v), d.tear, d.v);
      clearLost(d.v);
      say(`${label(d.v)} GOT ${d.how === 'tail' ? 'WHIPPED' : 'RIPPED'} APART`, '', 2.5, '#ff8060');
    }
    X.onKilled(d.v, from);
  }

  // you, in the baboon's hand: your part sits in its hand (your hands can't push meanwhile)
  const _ct = new THREE.Vector3(), _cp = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
  let missingT = 0;
  function carryMe(dt) {
    const H = holds.get(myNr()), hs = H && holdSide(H);
    if (!hs || X.iAmDead()) { if (G.HOOKS.carried) dropMe(null); return; }
    if (!baboonHand(H.by, hs, _ct)) { missingT += dt; if (missingT > 1) { holds.delete(myNr()); dropMe(null); } return; }
    missingT = 0;
    if (!myPartAt(H.parts[hs], _cp)) return;
    G.HOOKS.carried = true;
    G.rig.position.add(_ct.sub(_cp));
    G.rig.updateMatrixWorld(true);
  }
  function dropMe(vel) {
    if (!G.HOOKS.carried) return;
    G.HOOKS.carried = false;
    if (vel) { G.velocity.fromArray(vel); if (G.velocity.length() > 14) G.velocity.setLength(14); }
    else G.velocity.set(0, 0, 0);
  }
  // other apes in the baboon's hand: drawn where its hand is (their own updates catch up a moment later),
  // and eased back once it lets go
  const shifted = new Set();
  function placeHeld(dt) {
    for (const [nr, H] of holds) {
      if (nr === myNr()) continue;
      const p = G.NET.remote?.(nr), hs = holdSide(H);
      if (!p || !hs || !baboonHand(H.by, hs, _ct) || !partAt(p, H.parts[hs], _cp)) continue;
      p.group.position.copy(_ct).sub(_cp);
      shifted.add(p);
    }
    for (const p of shifted) {
      if (holds.has(p.nr) && holdSide(holds.get(p.nr))) continue;
      p.group.position.multiplyScalar(Math.max(0, 1 - dt * 5));
      if (p.group.position.lengthSq() < 1e-5) { p.group.position.set(0, 0, 0); shifted.delete(p); }
    }
  }
  function dropAll() {   // round over, map left: nobody holds anybody
    holds.clear();
    spitHead();
    for (const h of G.hands) h.holdingApe = null;
    dropMe(null);
    for (const p of shifted) p.group.position.set(0, 0, 0);
    shifted.clear();
  }

  // a monster message from another client; true if it was one
  function onMessage(d, from) {
    if (d.k === 'kill') applyKill(d, from);
    else if (d.k === 'hold') applyHold(d);
    else if (d.k === 'drop') applyDrop(d);
    else if (d.k === 'limb') applyLimb(d);
    else if (d.k === 'graft') G.graft?.onMessage(d, from, grafting);
    else return false;
    return true;
  }
  // while you are Bonegrin, every frame
  function stepMine(dt) {
    if (!iAmBaboon || !myMonster) { mouthPrevOk = false; return; }
    poseMyMonster(dt); stepPrints(); stepPull(); stepBite(dt);
  }
  function hideRemotes() { for (const m of remoteMonsters.values()) m.dispose(); remoteMonsters.clear(); }
  return {
    makeMonster, prepare, drip, become: becomeBaboon, stepMine, stepRemotes, hideRemotes, stepStumps, onGrab, onRelease, onMessage, carryMe, placeHeld, dropAll, dropMe, noLonger,
    clearLost, growBack, applyLimb, loseArm, makeCorpse, slay, pickPart, stepPull, stepBite, mouthOf, holds, lost, stumps, remoteMonsters, handSide, segDist, headYaw, GRAB,
    get on() { return iAmBaboon; }, get monster() { return myMonster; }, get mouthHead() { return mouthHead; },
  };
}
