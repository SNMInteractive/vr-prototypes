// The playground's weapons (Shady, Dec 22: "add a katana a sword and guns and moltovs to the playground and arena"): a
// rack beside where you start (racks.js), and since Dec 23 ("add moreeeee weapons") a second one next to it. Take one with the grip,
// swing it, shoot it (trigger), throw it, let go to drop it. They work on the dummies and on each other: the dummies
// through flesh.js, the players through gore/duel.js (100 health, back after a few seconds). What you take from the
// rack is back there a few seconds later. Resetting the dummies (Y) clears the floor of weapons and puts out the fires.
//
// And Bonegrin's fruit (Shady, Dec 22: "add a bonegrin fruit to playground"), on its stand to the right of where you
// start. Hold it to your mouth and you are Bonegrin for a minute (BONE.t): big, 400 health, you tear dummies and
// players apart with your hands and bite their heads off (baboon/hunt.js, as in the Arena). Here nobody rules over it:
// each game knows if its own player is Bonegrin and says so with its pose (AW.bone), so there can be more than one.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createSounds, sharedSounds } from '../baboon/sounds.js';
import { loadBaboonKit } from '../baboon/monster.js';
import { createHunt } from '../baboon/hunt.js';
import { uvWorld } from '../lobby/lobby.js';
import { createWeapons, weaponSounds, SPEC } from './models.js';
import { createArms, AW, arr } from './arms.js';
import { createFire } from './fire.js';
import { RACKS, rackPads } from './racks.js';

const PAD = 5, LIE = 45;                          // s until the rack has it again, and a dropped weapon lies there
const BONE = { t: 60, hp: 400, warn: 10, grow: 25, arm: 30, bleed: 14, regrow: 20, mouth: 0.17 };   // s as Bonegrin, its health, s before the end it warns you, s until the next fruit; an arm torn off you: health, health a second with both gone, s until it grows back; m from the mouth to eat
const STAND = { x: 2.45, z: 0.22, top: 0.74 };      // the fruit's stand

// The fruit's stand: an old stone with ribs growing out of its top, closing round the fruit like a claw
export function buildFruitStand(world, colliders, look, TEX) {
  const stone = look.mat(0x9a938c, TEX.concrete(), { shine: 0.35, hard: 22, stain: 0.8 }), bone = look.mat(0xfff0d0, null, { shine: 0.5, hard: 30, grain: 2.2, stain: 0.35, foot: 0 });
  const { x: X, z: Z, top } = STAND, st = [], bo = [];
  const put = (list, g, x = 0, y = 0, z = 0) => { g.translate(X + x, y, Z + z); g = uvWorld(g.index ? g.toNonIndexed() : g, 1); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); list.push(g); };
  const chip = (g, k, seed) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), n = Math.sin(a * 41 + seed) * Math.cos(c * 37 - seed) + Math.sin(b * 29 + seed * 2); p.setXYZ(i, a * (1 + n * k), b, c * (1 + n * k)); } g.computeVertexNormals(); return g; };
  put(st, chip(new THREE.CylinderGeometry(0.27, 0.3, 0.1, 9, 1), 0.02, 1), 0, 0.05);
  put(st, chip(new THREE.CylinderGeometry(0.15, 0.225, top - 0.2, 9, 5), 0.035, 2), 0, 0.1 + (top - 0.2) / 2);
  put(st, chip(new THREE.CylinderGeometry(0.235, 0.19, 0.1, 9, 1), 0.02, 3), 0, top - 0.05);
  // ribs: thick at the root, bowed out and in again to a point; the front one is broken off so a hand gets in
  const rib = (a, len, out) => {
    const c = Math.cos(a), s = Math.sin(a), pts = [[0.165, -0.03], [0.225 + out, 0.1], [0.235 + out, 0.25], [0.17 + out * 0.5, 0.38], [0.07, 0.455]].map(([r, y]) => new THREE.Vector3(c * r, y, s * r));
    const path = new THREE.CatmullRomCurve3(pts), n = 14, R = 7, g = new THREE.TubeGeometry(path, n, 1, R, false), p = g.attributes.position, m = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i <= n; i++) {
      const u = i / n * len, r = 0.0165 * (1 - 0.8 * (i / n) ** 1.6) * (1 + 0.45 * Math.exp(-(i * i) / 4));
      path.getPointAt(i / n, m); const at = path.getPointAt(u);
      for (let j = 0; j <= R; j++) { const k = i * (R + 1) + j; v.fromBufferAttribute(p, k).sub(m).multiplyScalar(r).add(at); p.setXYZ(k, v.x, v.y, v.z); }
    }
    g.computeVertexNormals();
    put(bo, g, 0, top);
    put(bo, new THREE.IcosahedronGeometry(0.034, 1).scale(1, 0.7, 1), c * 0.168, top + 0.002, s * 0.168);
    if (len < 1) put(bo, new THREE.IcosahedronGeometry(0.014, 0), path.getPointAt(len).x, top + path.getPointAt(len).y, path.getPointAt(len).z);
  };
  const face = Math.atan2(2 - Z, 0 - X);   // toward where you start
  for (let i = 1; i < 8; i++) rib(face + i / 8 * Math.PI * 2, 1, 0.012 * Math.sin(i * 2.4));
  rib(face, 0.34, 0);
  const group = new THREE.Group();
  group.name = 'FruitStand';
  for (const [mat, geos] of [[stone, st], [bone, bo]]) { const m = new THREE.Mesh(mergeGeometries(geos), mat); m.renderOrder = mat.userData.late ?? 0; group.add(m); }
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#1c1512'; x.fillRect(0, 0, 512, 256); x.strokeStyle = '#d8a040'; x.lineWidth = 8; x.strokeRect(8, 8, 496, 240);
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ff8a70'; x.font = 'bold 74px monospace'; x.fillText('BONEGRIN', 256, 70); x.fillText('FRUIT', 256, 138);
  x.fillStyle = '#f2e2b0'; x.font = 'bold 34px monospace'; x.fillText('HOLD TO YOUR MOUTH', 256, 206);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  plate.position.set(X + Math.cos(face) * 0.222, 0.47, Z + Math.sin(face) * 0.222); plate.rotation.set(-0.12, Math.PI / 2 - face, 0, 'YXZ');
  group.add(plate);
  world.add(group);
  colliders.push({ min: new THREE.Vector3(X - 0.26, 0, Z - 0.26), max: new THREE.Vector3(X + 0.26, 0.1, Z + 0.26) }, { min: new THREE.Vector3(X - 0.17, 0.1, Z - 0.17), max: new THREE.Vector3(X + 0.17, top, Z + 0.17) });
  return { group };
}

export function createArmory(G) {
  const root = new THREE.Group();
  root.name = 'PlaygroundWeapons';
  G.world.add(root);
  const { SND, buf, sound } = createSounds(G);
  sharedSounds('weapons', SND, (S) => weaponSounds(buf, S));
  const W = createWeapons(G), duel = G.duel, me = duel.me;
  root.add(W.root);
  const roster = () => G.NET.roster?.() ?? null, myNr = () => roster()?.me ?? 0, players = () => roster()?.players ?? [0];
  const active = () => G.currentMap === 'playground';
  const send = (d, to) => G.NET.sendGame?.(d, to), label = (nr) => (nr === myNr() ? 'YOU' : `APE ${nr}`);
  const awOf = (nr) => G.NET.remote?.(nr)?.aw ?? 0;
  const untouchable = (nr) => duel.gone.has(nr) || (awOf(nr) & (AW.dead | AW.safe)) !== 0;
  const pads = RACKS.flatMap((R) => rackPads(R));
  const fruitPad = { kind: 'fruit', pos: new THREE.Vector3(STAND.x, STAND.top - 0.2, STAND.z), wait: BONE.grow };   // (hovers 42 cm above that: arms.js)
  pads.push(fruitPad);
  const _v = new THREE.Vector3();
  let roomKey = null, wasDead = false;

  const fire = createFire(G, { root, W, SND, sound, colliders: () => G.colliders, players, flesh: G.flesh, dummies: () => [], untouchable,
    canBurn: () => active() && !me.dead && !(me.safe > 0), hurt: (n, by) => duel.takeHit({ n, p: 'body', s: 0, w: 'molotov', a: arr(G.camera.getWorldPosition(_v)), d: [0, 0, 0] }, by) });
  const arms = createArms(G, W, sound, {
    root, SND, colliders: () => G.colliders, pads: () => pads, place: () => 0, padWait: PAD, lie: LIE, open: () => !me.dead, live: () => !me.dead,
    myNr, players, foes: () => players().filter((nr) => nr !== myNr()), label, big: (nr) => isBone(nr), lost: (nr, S) => !!hunt?.lost.get(nr)?.[S], safe: untouchable, dummies: () => [],
    flesh: G.flesh, fire, say: duel.say, send, use: (H) => { if (H.kind !== 'fruit') return false; stepFruit(H); return true; },
    loseArm: (S) => { if (!me.dead && !(me.safe > 0)) hunt?.loseArm(S); },
    takeHit: (v, from, n, part, kind, dir, d) => { if (v === myNr()) duel.takeHit({ n, p: part, s: 0, w: kind, a: d.a, d: arr(dir) }, from); },
  });
  arms.setUpPads(pads, root);

  // ---------- Bonegrin ----------
  let hunt = null, boneT = 0, armT = 0;   // hunt: once his model is here (the fruit grows then); s left as Bonegrin; s since an arm came off
  const was = new Map();                  // nr -> s ago they were last Bonegrin (their last messages may come after their pose)
  const isBone = (nr) => (nr === myNr() ? !!hunt?.on : (awOf(nr) & AW.bone) !== 0);
  const _eye = new THREE.Vector3(), _mth = new THREE.Vector3(), _up = new THREE.Vector3(), _q = new THREE.Quaternion();
  duel.big = isBone;
  fruitPad.t = Infinity;
  loadBaboonKit('assets/baboon.glb', G.envMap).then((kit) => {
    const h = createHunt(G, kit, {
      map: { groundAt, inSafe: () => false, group: root }, roster, myNr, label, say: duel.say, sound,
      coatOf: (nr) => (nr === myNr() ? G.myColor : G.NET.remote?.(nr)?.color ?? 0x4f5f73),
      monsterNr: () => 0, monsters: () => players().filter((nr) => nr !== myNr() && isBone(nr)), dummies: () => G.bodies,
      hunting: () => active() && !me.dead, isDead: (nr) => untouchable(nr) || isBone(nr), iAmDead: () => me.dead,
      hurt: (cut) => { armT = 0; if (cut) return; me.hp = Math.max(1, me.hp - BONE.arm); me.hurt = 0; duel.flash(0.5); },
      die: (by) => { if (!me.dead) duel.fall(by, 'RIPPED YOU APART'); },
      onKilled: (nr) => { duel.prune(4); if (nr !== myNr()) duel.vanish(nr); },
    });
    const m = h.prepare();   // (hidden until you eat: its shaders are built now, so turning into it doesn't freeze)
    return Promise.resolve(G.prewarm(m.root)).then(() => { hunt = h; fruitPad.t = 0; });
  }).catch((e) => console.warn('no Bonegrin', e));
  // what a foot stands on: the highest top under y
  function groundAt(x, z, y = 1) {
    let g = 0;
    for (const c of G.colliders) if (c.max.y > g && c.max.y <= y + 0.05 && x > c.min.x && x < c.max.x && z > c.min.z && z < c.max.z) g = c.max.y;
    return g;
  }
  function shapeShift(on) {   // your eyes stay where they are when your size changes
    G.camera.getWorldPosition(_eye);
    if (on) arms.emptyHands(); else for (const h of G.hands) G.release(h);
    hunt.become(on);
    G.rig.updateMatrixWorld(true);
    G.camera.getWorldPosition(_v);
    G.rig.position.x += _eye.x - _v.x; G.rig.position.z += _eye.z - _v.z;
    G.rig.updateMatrixWorld(true);
    for (const h of G.hands) { h.anchor = null; h.lastW = null; }
  }
  function become() {
    shapeShift(true);
    hunt.clearLost(myNr());
    boneT = BONE.t;
    Object.assign(me, { hp: BONE.hp, max: BONE.hp, hurt: 99 });
    duel.say('YOU ARE BONEGRIN', 'RIP THEM APART, BITE THEIR HEADS OFF', 4);
    sound('roar', G.camera.getWorldPosition(_v), 2.2, 1);
  }
  function backToApe() {   // the fruit wore off, or you died, or left
    boneT = 0;
    shapeShift(false);
    hunt.dropAll();
    me.max = duel.HIT.hp;
    if (!me.dead) Object.assign(me, { hp: me.max, safe: duel.HIT.safe });
  }
  duel.onFall = () => { hunt?.clearLost(myNr()); if (hunt?.on) backToApe(); hunt?.dropMe(null); };
  function stepFruit(H) {   // the fruit in your hand: to the mouth
    G.camera.getWorldQuaternion(_q);
    _mth.set(0, -0.1, -0.08).applyQuaternion(_q).add(G.camera.getWorldPosition(_eye));
    if (!hunt || hunt.on || me.dead || H.mesh.getWorldPosition(_v).distanceTo(_mth) > BONE.mouth) return;
    arms.takeAway(H.S);
    bite(_mth);
    G.pulse(H.h, 1, 200);
    send({ k: 'eat', a: arr(_mth) });
    become();
  }
  function bite(at) { sound('eat', at, 1.4, 1, 3); G.emitBlood(at, _up.set(0, 0.4, 0), 14, 1.4, 1); }
  function stepBone(dt) {
    if (!hunt) return;
    if (hunt.on && !me.dead) {
      const t = boneT;
      boneT -= dt;
      if (t > BONE.warn && boneT <= BONE.warn) duel.say(`${BONE.warn} SECONDS LEFT`, 'THE FRUIT IS WEARING OFF', 2, '#ffd070');
      if (boneT <= 0) { backToApe(); duel.say('THE FRUIT WORE OFF', 'ANOTHER ONE GROWS ON THE STAND', 3, '#ffd070'); }
    } else if (!me.dead && (G.LOST_ARMS.L || G.LOST_ARMS.R)) {   // an arm short: it grows back, unless both are gone, then you bleed out
      armT += dt;
      if (G.LOST_ARMS.L && G.LOST_ARMS.R && !G.HOOKS.carried) { me.hurt = 0; if ((me.hp -= BONE.bleed * dt) <= 0) duel.takeHit({ n: 1, p: 'body', s: 0, w: 0, a: arr(G.camera.getWorldPosition(_v)), d: [0, -1, 0] }, -1); }
      else if (armT > BONE.regrow) { hunt.clearLost(myNr()); send({ k: 'grown' }); duel.say('YOUR ARM GREW BACK', '', 2, '#80ff90'); }
    }
    for (const nr of players()) {
      if (nr === myNr()) continue;
      if (isBone(nr)) {
        if (!was.has(nr)) { const p = G.NET.remote?.(nr); if (p) sound('roar', _v.copy(p.head.position), 2.4, 1, 8); duel.say(`${label(nr)} IS BONEGRIN`, 'RUN, OR FIGHT BACK', 3); }
        was.set(nr, 0);
      } else if (was.has(nr)) { was.set(nr, was.get(nr) + dt); if (was.get(nr) > 1.5) { was.delete(nr); hunt.noLonger(nr); } }
    }
    for (const nr of was.keys()) if (!players().includes(nr)) { was.delete(nr); hunt.noLonger(nr); }
    hunt.stepMine(dt);
    hunt.stepRemotes(dt);
    hunt.stepStumps(dt);
  }

  function onGrab(h) {
    if (me.dead) return true;   // (the dead pick nothing up)
    if (hunt?.on) return hunt.onGrab(h);   // (his hands are too big for a sword: a player, else a body, as always)
    if (arms.hands[arms.handSide(h)]) return true;
    // a part of a body right in your hand goes before a weapon a hand's breadth away
    return arms.onGrab(h);
  }
  const onRelease = (h, teleporting = false) => arms.onRelease(h, teleporting) || (hunt?.onRelease(h) ?? false);
  function step(dt) {
    const r = roster(), key = r ? `${G.NET.state?.room}:${r.me}` : '';
    if (key !== roomKey) {   // into a room: what lies where there
      if (roomKey !== null) reset();
      roomKey = key;
      if (r && r.master !== r.me) send({ k: 'hi' }, [r.master]);
    }
    if (me.dead && !wasDead) arms.dropBoth();
    wasDead = me.dead;
    fire.begin();
    arms.stepPads(dt);
    arms.stepItems(dt);
    arms.stepHands(dt);
    stepBone(dt);
    W.step(dt);
  }
  function afterNet(dt) {   // the other apes have their poses for this frame
    hunt?.carryMe(dt);
    hunt?.placeHeld(dt);
    for (const nr of players()) {   // Bonegrin's ape is hidden: his model stands there
      if (nr === myNr() || !G.NET.remote?.(nr) || duel.gone.has(nr)) continue;
      const bone = isBone(nr) && !!hunt;
      if (bone || hid.has(nr)) G.NET.setRemoteLook?.(nr, bone ? { hidden: true } : {});
      if (bone) hid.add(nr); else hid.delete(nr);
    }
    arms.stepTheirs(untouchableHands, dt);
    fire.step(dt);
  }
  const hid = new Set();
  const untouchableHands = (nr) => duel.gone.has(nr) || isBone(nr);
  function onMessage(d, from) {
    if (!d || !active()) return;
    if (d.k === 'hi') { const r = roster(); if (r && r.master === r.me) send({ k: 'full', ...arms.list() }, [from]); } else if (d.k === 'full') arms.setList(d);
    else if (arms.onMessage(d, from)) return;
    else if (d.k === 'eat') bite(_mth.fromArray(d.a));
    else if (d.k === 'grown') hunt?.clearLost(from);
    else if (d.k === 'limb' && d.cut) { if (d.v === from) hunt?.onMessage(d, from); }
    else if (isBone(from) || was.has(from)) hunt?.onMessage(d, from);   // only Bonegrin picks apes up and tears them
  }
  function reset() { arms.clearItems(); fire.clear(); for (const p of pads) p.t = p === fruitPad && !hunt ? Infinity : 0; if (!hunt?.on) hunt?.clearLost(myNr()); }   // (what you hold stays in your hand)
  function leave() {
    if (hunt?.on) backToApe();
    hunt?.dropAll(); hunt?.clearLost(); hunt?.hideRemotes();
    for (const nr of hid) G.NET.setRemoteLook?.(nr, {});
    hid.clear(); was.clear();
    reset(); arms.clearAll(); roomKey = null;
  }
  return {
    root, pads, step, afterNet, onMessage, onGrab, reset, leave, onRelease, handGrip: arms.handGrip, torchHand: arms.torchHand, keepOut: arms.keepOut,
    punch: {   // your fists (gore/punch.js): the others here, through gore/duel.js
      on: () => active() && !me.dead && !hunt?.on, foes: () => players().filter((nr) => nr !== myNr()), shapes: arms.shapesOf, clear: arms.clear, hit: duel.punch,
    },
    pose: () => arms.code() + (me.dead ? AW.dead : 0) + (me.safe > 0 ? AW.safe : 0) + (fire.me.on ? AW.burn : 0) + (hunt?.on ? AW.bone : 0),
    debug: { ...arms, fires: fire, W, SND, SPEC, pads, BONE, STAND, become, get hunt() { return hunt; }, get boneT() { return boneT; }, set boneT(t) { boneT = t; } },
  };
}
