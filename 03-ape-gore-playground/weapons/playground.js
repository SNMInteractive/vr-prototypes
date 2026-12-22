// The playground's weapons (Shady, Dec 22: "add a katana a sword and guns and moltovs to the playground and arena"): a
// rack beside where you start with a katana, a sword, an axe, a dagger, a pistol, a shotgun and molotovs. Take one with the grip,
// swing it, shoot it (trigger), throw it, let go to drop it. They work on the dummies and on each other: the dummies
// through flesh.js, the players through gore/duel.js (100 health, back after a few seconds). What you take from the
// rack is back there a few seconds later. Resetting the dummies (Y) clears the floor of weapons and puts out the fires.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createSounds } from '../baboon/sounds.js';
import { uvWorld } from '../lobby/lobby.js';
import { createWeapons, weaponSounds, SPEC } from './models.js';
import { createArms, AW, arr } from './arms.js';
import { createFire } from './fire.js';

const PAD = 5, LIE = 45;                          // s until the rack has it again, and a dropped weapon lies there
const R = { x: -4.7, z0: -0.72, z1: 2.32, top: 0.4, deep: 0.46, high: 1.46 };   // the rack: its back, its ends, bench height, depth, board height
const LAY = Math.PI / 2;
// where each hangs or stands: the middle of its grip, and how it is turned (x, y, z; its flat side to you)
const SPOTS = [
  ['katana', [0.1, 0.62, 2.02], [0, LAY, 0]], ['sword', [0.1, 0.62, 1.6], [0, LAY, 0]], ['axe', [0.1, 0.56, 1.16], [0, LAY, 0]], ['dagger', [0.1, 0.6, 0.86], [0, LAY, 0]],
  ['pistol', [0.1, 1.08, 0.52], [0, 0, 0]], ['shotgun', [0.1, 0.72, 0.58], [0, 0, 0]],
  ['molotov', [0.25, 0.48, 0.06], [0, 1.2, 0]], ['molotov', [0.25, 0.48, -0.2], [0, 1.9, 0]], ['molotov', [0.25, 0.48, -0.46], [0, 1.5, 0]],
];

// The rack itself: part of the room (index.html builds it with the other boxes, before the light is baked)
export function buildRack(world, colliders, look, TEX) {
  const wood = look.mat(0xd0a070, TEX.planks(), { shine: 0.35, hard: 24, stain: 0.45 }), iron = look.mat(0x8a837a, TEX.steel(), { shine: 0.9, hard: 36, stain: 0.35 });
  const bins = new Map([[wood, []], [iron, []]]);
  const box = (x0, y0, z0, x1, y1, z1, mat, solid = false) => {
    const g = uvWorld(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2 + R.x, (y0 + y1) / 2, (z0 + z1) / 2), 1);
    bins.get(mat).push(g.index ? g.toNonIndexed() : g);
    if (solid) colliders.push({ min: new THREE.Vector3(x0 + R.x, y0, z0), max: new THREE.Vector3(x1 + R.x, y1, z1) });
  };
  const { z0, z1, top, deep, high } = R, zm = (z0 + z1) / 2;
  box(0, top - 0.09, z0, deep, top, z1, wood, true);                                       // the bench
  for (const z of [z0 + 0.1, zm, z1 - 0.1]) box(0.03, 0, z - 0.06, deep - 0.04, top - 0.09, z + 0.06, wood, true);
  box(-0.06, 0, z0, 0, high, z1, wood, true);                                              // the board behind it
  for (const z of [z0 - 0.05, z1]) box(-0.09, 0, z, 0.04, high + 0.08, z + 0.05, iron, true);
  box(-0.075, high, z0, 0.02, high + 0.05, z1, iron, true);
  const hook = (y, z, out = 0.1, w = 0.03) => { box(0, y - 0.014, z - w / 2, out + 0.03, y + 0.014, z + w / 2, iron); box(out + 0.012, y + 0.014, z - w / 2, out + 0.03, y + 0.04, z + w / 2, iron); };
  // blades: a rest under the guard on both sides, a keeper round the blade; guns: two hooks under the barrel and grip
  for (const [z, y, gap] of [[2.02, 0.68, 0.06], [1.6, 0.665, 0.075], [1.16, 0.97, 0.05], [0.86, 0.655, 0.036]]) for (const s of [-1, 1]) hook(y - 0.03, z + s * gap, 0.1, 0.024);
  for (const [z, y] of [[2.02, 1.25], [1.6, 1.12]]) box(0, y - 0.012, z - 0.06, 0.06, y + 0.012, z + 0.06, iron);
  hook(1.113, 0.36, 0.09); hook(0.755, 0.28, 0.09); hook(0.735, 0.68, 0.09);
  box(0.12, top, -0.64, 0.38, top + 0.035, -0.6, iron); box(0.12, top, 0.2, 0.38, top + 0.035, 0.24, iron); box(0.38, top, -0.64, 0.405, top + 0.06, 0.24, iron);   // a lip round the bottles
  const group = new THREE.Group();
  group.name = 'WeaponRack';
  for (const [mat, geos] of bins) { const m = new THREE.Mesh(mergeGeometries(geos), mat); m.renderOrder = mat.userData.late ?? 0; group.add(m); }
  const c = document.createElement('canvas'); c.width = 1024; c.height = 176;
  const x = c.getContext('2d');
  x.fillStyle = '#1c1512'; x.fillRect(0, 0, 1024, 176); x.strokeStyle = '#d8a040'; x.lineWidth = 8; x.strokeRect(10, 10, 1004, 156);
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffd77a'; x.font = 'bold 74px monospace'; x.fillText('WEAPONS', 512, 62);
  x.fillStyle = '#f2e2b0'; x.font = 'bold 34px monospace'; x.fillText('GRIP: HOLD    TRIGGER: SHOOT    LET GO: THROW', 512, 126);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.361), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  sign.position.set(R.x + 0.012, high + 0.33, zm); sign.rotation.y = Math.PI / 2;
  const plate = new THREE.Mesh(uvWorld(new THREE.BoxGeometry(0.05, 0.43, 2.18).translate(R.x - 0.02, high + 0.33, zm), 1), iron);
  for (const z of [zm - 0.8, zm + 0.8]) group.add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.05).translate(R.x - 0.025, high + 0.1, z), iron));
  group.add(plate, sign);
  world.add(group);
  return { group };
}

export function createArmory(G) {
  const root = new THREE.Group();
  root.name = 'PlaygroundWeapons';
  G.world.add(root);
  const { SND, buf, sound, work } = createSounds(G, { monster: false, later: true });
  weaponSounds(buf, SND);
  const W = createWeapons(G), duel = G.duel, me = duel.me;
  root.add(W.root);
  const roster = () => G.NET.roster?.() ?? null, myNr = () => roster()?.me ?? 0, players = () => roster()?.players ?? [0];
  const active = () => G.currentMap === 'playground';
  const send = (d, to) => G.NET.sendGame?.(d, to), label = (nr) => (nr === myNr() ? 'YOU' : `APE ${nr}`);
  const awOf = (nr) => G.NET.remote?.(nr)?.aw ?? 0;
  const untouchable = (nr) => duel.gone.has(nr) || (awOf(nr) & (AW.dead | AW.safe)) !== 0;
  const pads = SPOTS.map(([kind, [x, y, z], rot]) => ({ kind, pos: new THREE.Vector3(R.x + x, y, z), rot }));
  const _v = new THREE.Vector3();
  let roomKey = null, wasDead = false;

  const fire = createFire(G, { root, W, SND, sound, colliders: () => G.colliders, players, flesh: G.flesh, dummies: () => [], untouchable,
    canBurn: () => active() && !me.dead && !(me.safe > 0), hurt: (n, by) => duel.takeHit({ n, p: 'body', s: 0, w: 'molotov', a: arr(G.camera.getWorldPosition(_v)), d: [0, 0, 0] }, by) });
  const arms = createArms(G, W, sound, {
    root, colliders: () => G.colliders, pads: () => pads, place: () => 0, padWait: PAD, lie: LIE, open: () => !me.dead, live: () => !me.dead,
    myNr, players, foes: () => players().filter((nr) => nr !== myNr()), label, big: () => false, lost: () => false, safe: untouchable, dummies: () => [],
    flesh: G.flesh, fire, say: duel.say, send,
    takeHit: (v, from, n, part, kind, dir, d) => { if (v === myNr()) duel.takeHit({ n, p: part, s: 0, w: kind, a: d.a, d: arr(dir) }, from); },
  });
  arms.setUpPads(pads, root);

  function onGrab(h) {
    if (me.dead) return true;   // (the dead pick nothing up)
    if (arms.hands[arms.handSide(h)]) return true;
    // a part of a body right in your hand goes before a weapon a hand's breadth away
    return arms.onGrab(h);
  }
  function step(dt) {
    work();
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
    W.step(dt);
  }
  function afterNet(dt) {   // the other apes have their poses for this frame
    arms.stepTheirs(untouchableHands);
    fire.step(dt);
  }
  const untouchableHands = (nr) => duel.gone.has(nr);
  function onMessage(d, from) {
    if (!d || !active()) return;
    if (d.k === 'hi') { const r = roster(); if (r && r.master === r.me) send({ k: 'full', ...arms.list() }, [from]); } else if (d.k === 'full') arms.setList(d);
    else arms.onMessage(d, from);
  }
  function reset() { arms.clearItems(); fire.clear(); for (const p of pads) p.t = 0; }   // (what you hold stays in your hand)
  function leave() { reset(); arms.clearAll(); roomKey = null; }
  return {
    root, pads, step, afterNet, onMessage, onGrab, reset, leave, onRelease: arms.onRelease, handGrip: arms.handGrip, torchHand: arms.torchHand,
    pose: () => arms.code() + (me.dead ? AW.dead : 0) + (me.safe > 0 ? AW.safe : 0) + (fire.me.on ? AW.burn : 0),
    debug: { ...arms, fires: fire, W, SND, SPEC, pads },
  };
}
