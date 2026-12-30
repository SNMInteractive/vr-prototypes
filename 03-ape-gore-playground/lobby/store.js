// The cosmetics store (north of the lobby's foyer; made much bigger on Dec 24, Shady: "bigger and better").
// Through a low front room you come in under a balcony, into a tall hall with tree trunks:
//   - west wall: things for the head; east wall: for the face; back wall, left: for the back;
//   - in the middle of the back wall a stage with curtains, light bulbs and a big mirror;
//   - back wall, right: outfits, a button for a mix of one head, one face and one back piece (the wooden head beside
//     it shows the next one) and one that takes everything off;
//   - log stairs at both ends of the balcony, and planks round the two front trunks that you can jump to.
// What is sold comes from cosmetics.js (COSMETICS, `shop`): each piece takes the next free stand of its section and
// turns slowly over it; the stands left over say "coming soon". The DEV badge is not sold here: it is for devs only
// (once player IDs exist). Poke the big button in front of a stand (or click it on the desktop page) to put that
// piece on, poke it again to take it off. Everything in here is free for now (coins buy monsters: lobby/monsters.js).
// Your choice is kept and the other players see it (the pose message's `cos`).
// The hall is built with the lobby's helpers (ctx), so it merges into the lobby's meshes. Its lamps are in the
// lobby's glow (look/surface.js), not real lights; the mirror is the only one here, as each draws the hall again.
import * as THREE from 'three';
import { letters, MARKER, hewn, runnerPicture, runnerShape } from '../look/handmade.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COSMETICS, loadCosmetics, swap } from '../cosmetics.js';
import { makeCoin, drawCoinIcon } from '../coin.js';
import { seeded } from '../look/textures.js';
import { makeDeck, createPokes } from './poke.js';

const PED_H = 0.26, SHOW_Y = 0.58;            // your ape's eyes are ~0.5 m up: the pieces float just above eye level
const HEAD = 1.2;                             // the wooden heads: a bit bigger than yours
const STAND_OUT = 1.0;                        // the stands, from the wall (m)
const BALCONY = { y: 3.2, depth: 2.8 };       // its floor, and how far it reaches into the hall
const STAIR = { w: 1.8, n: 8, run: 0.42 };

export function buildStore(G, ctx) {
  const { group, surface, MAT, FACE, box, box2, put, collide, sign, place, torch, plant, crate, barrel, round, vine, flames, ROOM, ENTRY, ARCH } = ctx;
  const cx = (ROOM.x0 + ROOM.x1) / 2;
  const cloth = (c) => surface.mat(c, null, { shine: 0, bump: 0.7, grain: 5, grainAmt: 0.7, foot: 0 });
  const velvet = cloth(0x7a1c2a), brass = cloth(0xc89a3a);
  const glowing = new THREE.MeshBasicMaterial({ color: 0xffe2a8, toneMapped: false });
  const glows = [];                           // the hall's lamps, for the lobby's glow: [x, y, z, colour, intensity, reach, decay]
  const _p = new THREE.Vector3();

  // ---- the sections: a wall, the way it faces, where its stands are along it ----
  const SOLD = COSMETICS.filter((c) => c.shop);
  const WALL_Z = [-40.4, -37.6, -43.2];       // (the middle stand is taken first)
  const SECTIONS = [
    { id: 'head', title: 'HEAD', sub: 'HATS AND CROWNS', color: 0xd8a040, back: 0x5a3a18, ry: FACE.east, spots: WALL_Z.map((z) => [ROOM.x0, z]) },
    { id: 'face', title: 'FACE', sub: 'GLASSES AND MASKS', color: 0x3a8ae0, back: 0x1c3a5a, ry: FACE.west, spots: WALL_Z.map((z) => [ROOM.x1, z]) },
    { id: 'back', title: 'BACK', sub: 'PACKS AND CAPES', color: 0x4ab060, back: 0x1e4a2c, ry: FACE.south, spots: [[cx - 6.3, ROOM.z0], [cx - 9.3, ROOM.z0]] },
    { id: 'outfit', title: 'OUTFITS', sub: 'A FULL SET, OR NOTHING', color: 0xb060d0, back: 0x43204e, ry: FACE.south, spots: [[cx + 6.3, ROOM.z0], [cx + 9.3, ROOM.z0]] },
  ];
  const stands = [], sets = [];               // sets: the outfit buttons
  const heads = [], soonCards = [];           // where the wooden heads and the "coming soon" cards go (one mesh each)

  // a stand against a wall. Its own frame: x along the wall, z out of it
  function spot(sec, [wx, wz], item) {
    const s = Math.round(Math.sin(sec.ry)), c = Math.round(Math.cos(sec.ry));
    const at = (x, z) => [wx + x * c + z * s, wz - x * s + z * c];
    const slab = (x0, y0, z0, x1, y1, z1, mat, solid = false) => { const [a, b] = at(x0, z0), [d, e] = at(x1, z1); box2(Math.min(a, d), y0, Math.min(b, e), Math.max(a, d), y1, Math.max(b, e), mat, solid); };
    // the niche: a cloth panel between two posts, under a little beam
    slab(-1.05, 0.2, 0.0, 1.05, 2.3, 0.05, sec.cloth);
    for (const x of [-1.15, 1.15]) { slab(x - 0.1, 0, 0, x + 0.1, 2.42, 0.2, MAT.wood); slab(x - 0.13, 0, 0, x + 0.13, 0.22, 0.23, MAT.woodDark); }
    slab(-1.32, 2.3, 0, 1.32, 2.46, 0.26, MAT.woodDark);
    // a round wooden pedestal with an iron band and a red cushion on top
    const [x, z] = at(0, STAND_OUT);
    put(new THREE.CylinderGeometry(0.3, 0.34, PED_H, 12), MAT.wood, x, PED_H / 2, z);
    put(new THREE.CylinderGeometry(0.31, 0.31, 0.05, 12), MAT.iron, x, PED_H - 0.08, z);
    put(new THREE.CylinderGeometry(0.36, 0.38, 0.06, 12), MAT.woodDark, x, 0.03, z);
    put(new THREE.CylinderGeometry(0.2, 0.22, 0.06, 16), velvet, x, PED_H + 0.03, z);
    round(x, z, 0.32, 0, PED_H);
    const [gx, gz] = at(0, 1.3);
    glows.push([gx, 2.0, gz, sec.lamp, item ? 9 : 6, 5, 1.6]);
    const st = { x, z, ry: sec.ry, out: [s, c], card: null };
    if (!item) {
      soonCards.push([...at(0, 0.07), sec.ry]);
      if (sec.id === 'back') rack(x, z, sec.ry); else heads.push({ x, z, ry: sec.ry });
      return st;
    }
    // the low console in front, a sloped top with a big round button; the card on the panel behind the piece
    const LH = 0.4, [lx, lz] = at(0, STAND_OUT + 0.62);
    slab(-0.22, 0, STAND_OUT + 0.46, 0.22, LH, STAND_OUT + 0.78, MAT.woodDark, true);
    Object.assign(st, item, makeDeck(group, MAT, lx, LH, lz, sec.ry), { show: null });
    const [px, pz] = at(0, 0.07);
    st.card = place(sign([], 1.3, 0.61, { px: 394, layout: [{ size: 86 }, { size: 43 }, { size: 43 }], seed: Math.round(x * 31 + z * 17) }), px, 1.72, pz, sec.ry);
    return st;
  }
  // a stand for something worn on the back: a wooden pair of shoulders on a post, with two pegs
  function rack(x, z, ry) {
    const y = PED_H + 0.06;
    put(new THREE.CylinderGeometry(0.035, 0.045, 0.34, 8), MAT.woodDark, x, y + 0.17, z);
    put(new THREE.SphereGeometry(0.17, 14, 8).scale(1, 1.15, 0.6), MAT.wood, x, y + 0.42, z, ry);
    put(new THREE.CapsuleGeometry(0.065, 0.34, 4, 10).rotateZ(Math.PI / 2), MAT.wood, x, y + 0.54, z, ry);
    put(new THREE.CylinderGeometry(0.045, 0.055, 0.1, 8), MAT.woodDark, x, y + 0.65, z);
    put(new THREE.SphereGeometry(0.06, 10, 6), MAT.gold, x, y + 0.73, z);
  }
  for (const sec of SECTIONS) {
    sec.cloth = cloth(sec.back);
    sec.lamp = new THREE.Color(0xffc890).lerp(new THREE.Color(sec.color), 0.3).getHex();
    const items = sec.id === 'outfit'
      ? [{ id: 'all', label: 'SURPRISE ME', set: true, color: sec.color }, { id: 'none', label: 'TAKE IT ALL OFF', set: false, color: sec.color }]
      : SOLD.filter((c) => c.shop.section === sec.id).map((c) => ({ id: c.id, label: c.name.toUpperCase(), color: c.shop.color, bit: c.bit, line: c.shop.line, bust: c.shop.bust }));
    sec.spots.forEach((w, i) => {
      const st = spot(sec, w, items[i]);
      if (sec.id === 'outfit') { heads.push({ x: st.x, z: st.z, ry: st.ry, dressed: st.set }); sets.push(st); } else if (items[i]) { stands.push(st); if (st.bust) heads.push({ x: st.x, z: st.z, ry: st.ry, wears: st }); }
    });
    // the section's name over the middle of its stands
    const mid = [0, 1].map((k) => (Math.min(...sec.spots.map((w) => w[k])) + Math.max(...sec.spots.map((w) => w[k]))) / 2);
    const off = [Math.sin(sec.ry), Math.cos(sec.ry)];
    place(sign([{ text: sec.title, size: 160, color: '#efe4c6' }, { text: sec.sub.toLowerCase(), size: 48, color: '#e9b53c', font: MARKER }], 2.6, 0.95, { bg: '#' + new THREE.Color(sec.color).multiplyScalar(0.45).getHexString() }), mid[0] + off[0] * 0.05, 3.1, mid[1] + off[1] * 0.05, sec.ry);
  }
  const ALL = stands.reduce((m, s) => m | s.bit, 0);   // (the DEV badge stays as it is)
  const live = [...stands, ...sets];
  // the next surprise: one piece for each place, never twice the same
  let mix = 0;
  const onHead = {};                          // piece -> the copy of it on the wooden head by that button
  function roll() {
    const was = mix;
    mix = 0;
    for (const sec of SECTIONS) {
      const l = SOLD.filter((c) => c.shop.section === sec.id), fresh = l.filter((c) => !(was & c.bit)), from = fresh.length ? fresh : l;
      if (from.length) mix |= from[Math.floor(Math.random() * from.length)].bit;
    }
    for (const c of SOLD) if (onHead[c.id]) onHead[c.id].visible = !!(mix & c.bit);
  }
  roll();

  // the "coming soon" cards: one picture, one mesh
  if (soonCards.length) {
    const board = sign([{ text: 'nothing here yet', size: 50 }], 1.1, 0.4, { style: 'card' });
    const m = new THREE.Mesh(mergeGeometries(soonCards.map(([x, z, ry]) => board.geometry.clone().rotateZ(Math.sin(x * 5 + z) * 0.05).rotateY(ry).translate(x, 1.72, z))), board.material);
    m.userData.side = 'store';
    group.add(m);
  }

  // ---- the pieces (Shady's models), centred over their cushions and a bit bigger than on your head ----
  const kit = loadCosmetics();
  // (the hall's lamps are painted on the walls, not real lights, so what is on show glows a little by itself)
  const lit = new Map();
  const onShow = (o) => {
    o.traverse((m) => {
      if (!m.isMesh) return;
      if (!lit.has(m.material)) { const c = m.material.clone(); c.emissive.set(0xffdcb4); c.emissiveMap = c.map; c.emissiveIntensity = 0.75; lit.set(m.material, c); }
      m.material = lit.get(m.material); m.frustumCulled = true;
    });
    return o;
  };
  kit.then((nodes) => {
    if (!nodes) return;
    for (const c of SOLD) if (nodes[c.id]) G.prewarm?.(nodes[c.id]);   // (as you wear them, without the glow: no hitch when you put one on)
    for (const st of stands) {
      const src = nodes[st.id];
      if (!src || st.bust) continue;
      const o = onShow(src.clone());
      o.matrixAutoUpdate = true; o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1);
      // (the hat and glasses are stored in the head frame: drop that offset, centre the piece on its own box)
      const piece = new THREE.Group(); piece.add(o);
      const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
      o.position.sub(c);
      const k = 0.4 / Math.max(sz.x, sz.y, sz.z, 1e-3);   // ~40 cm across
      piece.scale.setScalar(Math.max(1, k));
      const spin = new THREE.Group(); spin.position.set(st.x, SHOW_Y, st.z); spin.add(piece);
      spin.rotation.y = 0.6;
      group.add(spin);
      G.prewarm?.(spin);
      st.show = spin;
    }
  });
  // wooden heads on the empty stands and the outfit ones: your ape's own head as it is (assets/ape-player.glb), in
  // wood, so what is made for you fits them. One wears what the surprise button gives you next.
  Promise.all([new GLTFLoader().loadAsync('assets/ape-player.glb'), fetch('assets/ape-player.json').then((r) => r.json())]).then(async ([gltf, info]) => {
    const parts = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => {
      if (!o.isMesh || !/^SM_Ape(Player_head|Eye_[LR])/.test(o.name) && !/^SM_ApeEye_[LR]$/.test(o.parent?.name)) return;
      const g = new THREE.BufferGeometry(), src = o.geometry;
      for (const k of ['position', 'normal']) g.setAttribute(k, src.attributes[k].clone());
      g.setIndex(src.index.clone());
      parts.push(g.applyMatrix4(o.matrixWorld).translate(-info.eyes[0], -info.eyes[1], -info.eyes[2]));
    });
    if (!parts.length) return;
    const geo = mergeGeometries(parts); geo.computeBoundingBox();
    const at = heads.map((h) => new THREE.Matrix4().makeRotationY(h.ry + Math.PI).scale(new THREE.Vector3(HEAD, HEAD, HEAD)).setPosition(h.x, PED_H + 0.05 - geo.boundingBox.min.y * HEAD, h.z));   // (its face looks down -z)
    const m = new THREE.InstancedMesh(geo, surface.mat(0xe0955a, null, { shine: 0.35, hard: 22, bump: 0.35, grain: 3.5, grainAmt: 0.7, foot: 0 }), heads.length);
    at.forEach((M, i) => m.setMatrixAt(i, M));
    m.computeBoundingSphere();
    m.userData.side = 'store';   // (lobby.js hides what you can't see from where you are)
    group.add(m);
    G.prewarm?.(m);
    const nodes = await kit;
    if (nodes) for (const [i, h] of heads.entries()) for (const c of SOLD) {
      if (c.mount !== 'head' || !nodes[c.id] || !(h.dressed || h.wears?.id === c.id)) continue;
      const o = onShow(nodes[c.id].clone()), g = new THREE.Group();
      g.matrixAutoUpdate = false; g.matrix.copy(at[i]); g.add(o); g.userData.side = 'store'; group.add(g);
      G.prewarm?.(g);
      if (h.wears) h.wears.show = g; else { onHead[c.id] = o; o.visible = !!(mix & c.bit); }
    }
  }).catch((e) => console.warn('the store\'s wooden heads', e));

  function drawCard(st) {
    const x = st.card.clear(), w = x.canvas.width, h = x.canvas.height;
    const mine = G.myCosmetics, on = st.set === undefined ? !!(mine & st.bit) : !st.set && !(mine & ALL);
    letters(x, st.label, w / 2, h * 0.27, h * 0.36, { color: '#e9b53c', maxW: w - 50 });
    if (st.set === undefined) {
      const tw = letters(x, `${st.line}     free`, w / 2, h * 0.55, h * 0.18, { font: MARKER, color: '#dcd2bc', maxW: w - 60 });
      drawCoinIcon(x, w / 2 + tw * (0.5 - 6.3 / (st.line.length + 9)), h * 0.55, h * 0.08);   // the price: a coin, and free
    } else letters(x, st.set ? 'head, face and back, no peeking' : 'back to just fur', w / 2, h * 0.55, h * 0.18, { font: MARKER, color: '#dcd2bc', maxW: w - 60 });
    letters(x, st.set !== undefined ? (on ? 'done' : 'hit the button') : on ? "you're wearing it" : 'hit the button', w / 2, h * 0.8, h * 0.18, { font: MARKER, color: on ? '#8fcf7c' : '#f2e2b0', maxW: w - 60 });
    st.card.done();
    st.btnMat.color.setHex(st.set === undefined ? (on ? 0xc8423a : 0x4ac050) : on ? 0x4a4a4a : st.set ? 0x4ac050 : 0xc8423a);   // green: put on, red: take off, grey: nothing to do
  }
  for (const st of live) drawCard(st);
  function press(st, hand) {
    if (st.cool > 0) return;
    st.cool = 0.5; st.down = 0.25;
    st.btn.getWorldPosition(_p);
    if (!G.setMyCosmetics) { G.playSound?.('click', _p, 0.8, 0.5); return; }
    const was = G.myCosmetics, mask = st.set === undefined ? swap(was, st.bit) : st.set ? (was & ~ALL) | mix : was & ~ALL;
    if (st.set) roll();
    if (mask !== was) G.setMyCosmetics(mask);
    G.playSound?.('click', _p, 1, mask & ~was ? 1.2 : 0.7);
    if (hand) G.pulse?.(hand, 0.6, 50);
    for (const s of live) drawCard(s);
  }

  // ---- the stage: two steps up to a big mirror between curtains, light bulbs all round it ----
  const STAGE = { x: 3.3, z: ROOM.z0 + 2.9, y: 0.32 };
  box2(cx - STAGE.x - 0.4, 0, ROOM.z0, cx + STAGE.x + 0.4, 0.16, STAGE.z + 0.4, MAT.woodDark);
  box2(cx - STAGE.x, 0.16, ROOM.z0, cx + STAGE.x, STAGE.y, STAGE.z, MAT.wood);
  box2(cx - STAGE.x, STAGE.y - 0.05, STAGE.z, cx + STAGE.x, STAGE.y - 0.01, STAGE.z + 0.02, MAT.gold, false);   // a gold line along its edge
  const MW = 3.6, MH = 2.4, my = STAGE.y + 0.12 + MH / 2;
  box2(cx - MW / 2 - 0.2, STAGE.y, ROOM.z0, cx + MW / 2 + 0.2, my + MH / 2 + 0.2, ROOM.z0 + 0.04, MAT.woodDark, false);   // its frame (on the wall)
  for (const s of [-1, 1]) box2(cx + s * (MW / 2 + 0.03) - 0.03, STAGE.y, ROOM.z0, cx + s * (MW / 2 + 0.03) + 0.03, my + MH / 2 + 0.06, ROOM.z0 + 0.07, MAT.gold, false);
  box2(cx - MW / 2, my + MH / 2, ROOM.z0, cx + MW / 2, my + MH / 2 + 0.06, ROOM.z0 + 0.07, MAT.gold, false);
  G.makeMirror?.(group, new THREE.Vector3(cx, my, ROOM.z0 + 0.06), FACE.south, MW, MH, 896);   // 2 cm in front of its frame
  const bulb = new THREE.SphereGeometry(0.045, 8, 6);
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) put(bulb, glowing, cx + s * (MW / 2 + 0.13), STAGE.y + 0.25 + i * 0.38, ROOM.z0 + 0.07);
  for (let i = 0; i < 9; i++) put(bulb, glowing, cx - MW / 2 + 0.2 + i * (MW - 0.4) / 8, my + MH / 2 + 0.13, ROOM.z0 + 0.07);
  // the curtains: folds of cloth hanging from a rail, drawn in at the waist by a gold cord
  const TOP = 3.55, fold = (h, r0, r1) => new THREE.CylinderGeometry(r0, r1, h, 8);
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
    const x = cx + s * (MW / 2 + 0.35 + i * 0.17), pull = cx + s * (MW / 2 + 0.62 + i * 0.07), y1 = STAGE.y + 1.05, z = ROOM.z0 + 0.14 + (i % 2) * 0.05;
    const slant = (xa, ya, xb, yb, r0, r1) => put(fold(Math.hypot(xa - xb, ya - yb), r0, r1), velvet, (xa + xb) / 2, (ya + yb) / 2, z, 0, 0, Math.atan2(xb - xa, ya - yb));
    slant(x, TOP, pull, y1, 0.11, 0.06);
    slant(pull, y1, x, STAGE.y, 0.06, 0.12);
  }
  for (const s of [-1, 1]) box(cx + s * (MW / 2 + 0.8), STAGE.y + 1.05, ROOM.z0 + 0.17, 0.62, 0.07, 0.26, MAT.gold, false);
  put(new THREE.CylinderGeometry(0.035, 0.035, MW + 2.9, 8), MAT.gold, cx, TOP + 0.02, ROOM.z0 + 0.17, 0, 0, Math.PI / 2);
  for (let i = 0; i < 9; i++) put(new THREE.SphereGeometry(0.34, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.95, 0.42), velvet, cx + (i - 4) * 0.68, TOP + 0.02, ROOM.z0 + 0.17);   // (swags along the rail)
  place(sign([{ text: 'COSMETICS', size: 230, color: '#f0c9c0' }], 4.6, 1.1, { bg: '#5a2748' }), cx, 4.55, ROOM.z0 + 0.03, FACE.south);
  glows.push([cx - 1.5, 2.5, ROOM.z0 + 1.2, 0xffe0b0, 9, 6, 1.6], [cx + 1.5, 2.5, ROOM.z0 + 1.2, 0xffe0b0, 9, 6, 1.6]);
  for (const x of [-4.9, 4.9]) glows.push([cx + x, 4.4, -38.9, 0xffc080, 9, 9, 1.6]);   // (two more over the floor)
  const stageLight = new THREE.Vector3(cx, 3.6, STAGE.z + 1.2);

  // ---- the balcony over the way in, a flight of log stairs at each end ----
  const B = { z0: ROOM.z1 - BALCONY.depth, z1: ROOM.z1, y: BALCONY.y };
  box2(ROOM.x0, B.y - 0.4, B.z0, ROOM.x1, B.y, B.z1, MAT.wood);   // (40 cm thick: you can't jump up through it)
  box2(ROOM.x0, B.y - 0.42, B.z0 - 0.04, ROOM.x1, B.y - 0.28, B.z0, MAT.woodDark, false);
  const rise = B.y / STAIR.n, logR = 0.13;
  for (const s of [-1, 1]) {
    const wall = s < 0 ? ROOM.x0 : ROOM.x1, x0 = Math.min(wall, wall - s * STAIR.w), x1 = Math.max(wall, wall - s * STAIR.w), side = s < 0 ? x1 : x0;
    for (let i = 0; i < STAIR.n; i++) {
      const top = (i + 1) * rise, zf = B.z0 - (STAIR.n - i) * STAIR.run, z0 = zf + logR, z1 = i === STAIR.n - 1 ? B.z0 : z0 + STAIR.run;
      const last = i === STAIR.n - 1;   // (level with the balcony: a hair lower, so their tops never share a plane)
      box2(x0, 0, z0, x1, last ? top - 0.004 : top, z1, MAT.wood);
      box2(Math.min(side, side - s * 0.05), 0, z0, Math.max(side, side - s * 0.05), top - 0.05, z1, MAT.woodDark, false);
      put(new THREE.CylinderGeometry(logR, logR, STAIR.w + 0.04, 9), MAT.bark, (x0 + x1) / 2 - s * 0.02, top - logR, z0, 0, 0, Math.PI / 2);
      put(new THREE.CircleGeometry(logR * 0.85, 9), MAT.wood, side - s * 0.045, top - logR, z0, -s * Math.PI / 2);
      collide(x0, top - 2 * logR, zf, x1, top, z0);
    }
  }
  const RX = ROOM.x1 - STAIR.w;   // the rail runs between the stairs
  box2(cx - RX, B.y + 0.44, B.z0 + 0.02, cx + RX, B.y + 0.52, B.z0 + 0.14, MAT.woodDark, false);
  for (let x = cx - RX; x <= cx + RX + 0.01; x += RX / 14) box(x, B.y + 0.22, B.z0 + 0.08, 0.06, 0.44, 0.06, MAT.wood, false);
  collide(cx - RX, B.y, B.z0 + 0.02, cx + RX, B.y + 0.52, B.z0 + 0.14);
  for (const x of [-8.2, -3.2, 3.2, 8.2]) {   // what it stands on
    box(cx + x, (B.y - 0.4) / 2, B.z0 + 0.2, 0.26, B.y - 0.4, 0.26, MAT.woodDark);
    for (const s of [-1, 1]) put(new THREE.BoxGeometry(0.1, 0.8, 0.1), MAT.wood, cx + x + s * 0.3, B.y - 0.68, B.z0 + 0.2, 0, 0, -s * Math.PI / 4);
  }
  // up there: log benches to look out from, plants, a few stored things
  const bench = (x, y, z, len = 1.6) => {   // half a log on two blocks, along x
    put(new THREE.CylinderGeometry(0.2, 0.2, len, 10, 1, false, 0, Math.PI).rotateZ(-Math.PI / 2), MAT.bark, x, y + 0.36, z);
    box2(x - len / 2, y + 0.355, z - 0.2, x + len / 2, y + 0.375, z + 0.2, MAT.wood, false);
    for (const s of [-1, 1]) box(x + s * len * 0.32, y + 0.1, z, 0.16, 0.2, 0.3, MAT.woodDark, false);
    collide(x - len / 2, y, z - 0.2, x + len / 2, y + 0.375, z + 0.2);
  };
  for (const x of [-4.5, 0, 4.5]) bench(cx + x, B.y, B.z0 + 1.2);
  place(sign([{ text: 'LOOKOUT', size: 124, color: '#e9b53c' }, { text: 'bet you can reach the trees', size: 42, font: MARKER }], 2.4, 0.75), cx, B.y + 1.7, ROOM.z1 - 0.02, FACE.north);
  crate(ROOM.x0 + 2.5, ROOM.z1 - 0.5, 0.7, B.y); crate(ROOM.x0 + 3.2, ROOM.z1 - 0.45, 0.5, B.y); crate(ROOM.x0 + 2.5, ROOM.z1 - 0.5, 0.5, B.y + 0.7);
  barrel(ROOM.x1 - 2.4, ROOM.z1 - 0.5, B.y); barrel(ROOM.x1 - 3.1, ROOM.z1 - 0.45, B.y);
  for (const x of [-6, 6]) { torch(cx + x, B.y + 1.4, ROOM.z1 - 0.02, FACE.north); glows.push([cx + x, B.y + 1.7, ROOM.z1 - 0.6, 0xffb060, 5, 6, 1.6]); }

  // ---- four tree trunks that hold up the roof; planks round the front two, a jump away from the balcony ----
  const TREES = [[-4.9, -36.2], [4.9, -36.2], [-4.9, -41.6], [4.9, -41.6]];
  const leaf = new THREE.ConeGeometry(0.2, 1.1, 4).scale(1, 1, 0.2).translate(0, 0.5, 0);
  TREES.forEach(([tx, z], i) => {
    const x = cx + tx, r = seeded(900 + i);
    const uv = (g, n) => { const a = g.attributes.uv; for (let k = 0; k < a.count; k++) a.setXY(k, a.getX(k) * 2, a.getY(k) * n); return g; };
    put(uv(new THREE.CylinderGeometry(0.34, 0.42, ROOM.h, 11, 1, true), 6), MAT.bark, x, ROOM.h / 2, z, r() * 6);
    round(x, z, 0.4, 0, ROOM.h);
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + r() * 0.5; put(new THREE.ConeGeometry(0.17, 0.95, 6), MAT.bark, x + Math.sin(a) * 0.38, 0.3, z + Math.cos(a) * 0.38, a, -0.5); }   // roots
    for (let k = 0; k < 14; k++) put(leaf, k % 3 ? MAT.leaf : MAT.leafDark, x + Math.sin(k * 2.4) * 0.3, ROOM.h - 0.5 - r() * 0.5, z + Math.cos(k * 2.4) * 0.3, k * 2.4, 1.1 + r() * 0.7, 0, 0.9 + r() * 0.7);
    if (i < 2) {
      const y = 2.9, w = 0.95;
      box2(x - w, y - 0.4, z - w, x + w, y, z + w, MAT.wood);
      box2(x - w - 0.03, y - 0.3, z - w - 0.03, x + w + 0.03, y - 0.12, z + w + 0.03, MAT.woodDark, false);
      for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(new THREE.BoxGeometry(0.1, 0.9, 0.1), MAT.woodDark, x + sx * 0.6, y - 0.72, z + sz * 0.6, Math.atan2(sx, sz), 0.75);
    }
    for (const s of [-1, 1]) vine(x + s * 0.62, ROOM.h, z + (r() - 0.5) * 0.8, 1.0 + r() * 1.3, 700 + i * 2 + s);
  });
  for (const x of [-2.9, 2.9]) { bench(cx + x, 0, -38.9, 1.5); plant(cx + x * 1.75, -38.9, 1.0, 71 + x); }

  // ---- a chandelier of bones over the middle ----
  const CH = { z: -38.9, y: 4.7, r: 1.35 };
  put(new THREE.TorusGeometry(CH.r, 0.06, 6, 28).rotateX(Math.PI / 2), MAT.woodDark, cx, CH.y, CH.z);
  put(new THREE.TorusGeometry(CH.r * 0.5, 0.045, 6, 20).rotateX(Math.PI / 2), MAT.iron, cx, CH.y + 0.45, CH.z);
  put(new THREE.CylinderGeometry(0.03, 0.03, ROOM.h - CH.y - 0.4, 6), MAT.iron, cx, (ROOM.h + CH.y + 0.4) / 2, CH.z);
  const boneG = mergeGeometries([new THREE.CylinderGeometry(0.028, 0.028, 0.66, 6), ...[-1, 1].flatMap((e) => [-1, 1].map((s) => new THREE.SphereGeometry(0.045, 7, 5).translate(s * 0.032, e * 0.34, 0)))].map((g) => g.toNonIndexed()));
  const skull = mergeGeometries([new THREE.SphereGeometry(0.12, 10, 8), new THREE.BoxGeometry(0.13, 0.1, 0.12).translate(0, -0.11, 0.05)].map((g) => g.toNonIndexed()));
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, sx = Math.sin(a), sz = Math.cos(a);
    put(boneG, MAT.bone, cx + sx * CH.r * 0.75, CH.y + 0.23, CH.z + sz * CH.r * 0.75, a, 0.98);    // spokes from ring to ring
    if (i % 3 === 0) put(skull, MAT.bone, cx + sx * (CH.r + 0.02), CH.y - 0.16, CH.z + sz * (CH.r + 0.02), a);
    else put(boneG, MAT.bone, cx + sx * CH.r, CH.y - 0.36, CH.z + sz * CH.r, a);
    put(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 6), MAT.white, cx + sx * CH.r, CH.y + 0.12, CH.z + sz * CH.r);
    flames.push({ x: cx + sx * CH.r, y: CH.y + 0.21, z: CH.z + sz * CH.r, s: 0.08, candle: true });
  }

  // ---- under the balcony: the counter with the till (west), shelves of hat boxes (east) ----
  const CW = { x0: cx - 7.4, x1: cx - 4.4, z0: ROOM.z1 - 1.5, z1: ROOM.z1 - 0.85 };
  box2(CW.x0, 0, CW.z0, CW.x1, 0.62, CW.z1, MAT.wood);
  box2(CW.x0 - 0.05, 0.62, CW.z0 - 0.05, CW.x1 + 0.05, 0.67, CW.z1 + 0.04, MAT.woodDark);
  // the till: a box with a sloped key panel and a little gold bell beside it
  const tx = (CW.x0 + CW.x1) / 2, tz = (CW.z0 + CW.z1) / 2;
  box(tx, 0.79, tz + 0.06, 0.4, 0.24, 0.34, MAT.iron, false);
  put(new THREE.BoxGeometry(0.34, 0.03, 0.2), MAT.gold, tx, 0.86, tz - 0.16, 0, -0.5);
  put(new THREE.SphereGeometry(0.06, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), MAT.gold, tx + 0.5, 0.67, tz);
  const SH = { x0: cx + 4.3, x1: cx + 7.6, z0: ROOM.z1 - 0.62 }, LEVELS = [0.55, 1.15, 1.75];
  for (const y of LEVELS) box2(SH.x0, y - 0.04, SH.z0, SH.x1, y, ROOM.z1, MAT.woodDark, false);
  for (const x of [SH.x0, SH.x1 - 0.04]) box2(x - 0.02, 0, SH.z0 - 0.02, x + 0.06, 1.8, ROOM.z1, MAT.woodDark, false);
  collide(SH.x0, 0, SH.z0, SH.x1, 1.8, ROOM.z1);
  const boxMats = [MAT.red, MAT.paper, MAT.iron, MAT.white];
  let bi = 0;
  for (const y of LEVELS) for (let x = SH.x0 + 0.35; x < SH.x1 - 0.2; x += 0.52) {
    const r = 0.13 + ((bi * 37) % 5) * 0.01, hh = 0.14 + ((bi * 13) % 3) * 0.03;
    put(new THREE.CylinderGeometry(r, r, hh, 12), boxMats[bi % boxMats.length], x, y + hh / 2, SH.z0 + 0.26);
    put(new THREE.CylinderGeometry(r + 0.005, r + 0.005, 0.03, 12), MAT.woodDark, x, y + hh - 0.01, SH.z0 + 0.26);   // the lid
    bi++;
  }
  place(sign([{ text: 'hats, glasses, no refunds', size: 54 }], 1.9, 0.32, { style: 'card' }), (SH.x0 + SH.x1) / 2, 2.2, ROOM.z1 - 0.02, FACE.north);
  const tillSign = () => sign([{ text: 'TILL', size: 72 }, { text: `you have ${G.wallet.coins}`, size: 36, color: '#e9b53c', font: MARKER }], 1.6, 0.5, { seed: 77, draw: (x, w, h) => { drawCoinIcon(x, 80, h / 2 - 18, 34); drawCoinIcon(x, w - 80, h / 2 - 18, 34); } });
  const till = place(tillSign(), tx, 1.75, ROOM.z1 - 0.02, FACE.north);
  G.wallet.onChange(() => { till.material.map.dispose(); till.material.map = tillSign().material.map; });
  glows.push([tx, 2.2, ROOM.z1 - 1.9, 0xffc080, 5, 5, 1.6], [(SH.x0 + SH.x1) / 2, 2.2, ROOM.z1 - 1.9, 0xffc080, 5, 5, 1.6]);
  // the coin (Shady's design): a big one turning on a little iron stand by the till, and stacks of small ones
  const coinStand = { x: tx - 0.85, z: tz };
  put(new THREE.CylinderGeometry(0.07, 0.09, 0.03, 10), MAT.iron, coinStand.x, 0.685, coinStand.z);
  put(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), MAT.iron, coinStand.x, 0.78, coinStand.z);
  const coinSpots = [[0, 0, 9], [0.07, 0.11, 6], [0.13, -0.05, 4], [-0.1, 0.1, 1]];
  let bigCoin = null;
  makeCoin(0.14).then((c) => {
    if (!c) return;
    c.position.set(coinStand.x, 1.01, coinStand.z); group.add(c); bigCoin = c;
    // stacks on the counter, a bit untidy. Frame rate (Shady, Dec 14): 20 coins of 3 meshes each were 60
    // draw calls per eye; now each of the coin's meshes is one instanced mesh for all of them (3 calls).
    const stack = new THREE.Object3D(), mats = [];
    for (const [dx, dz, n] of coinSpots) for (let k = 0; k < n; k++) {
      stack.scale.setScalar(0.045); stack.rotation.set(-Math.PI / 2, 0, k * 1.3);
      stack.position.set(tx + 0.95 + dx + Math.sin(k * 2.1) * 0.003, 0.67 + 0.0045 + k * 0.0088, tz + dz + Math.cos(k * 1.7) * 0.003);
      stack.updateMatrix(); mats.push(stack.matrix.clone());
    }
    c.updateMatrixWorld(true);
    const toCoin = c.matrixWorld.clone().invert();
    c.traverse((m) => {
      if (!m.isMesh) return;
      const rel = toCoin.clone().multiply(m.matrixWorld), inst = new THREE.InstancedMesh(m.geometry, m.material.clone(), mats.length);   // (own material: one shared with the big coin, a plain mesh, would switch shaders on every draw)
      mats.forEach((M, i) => inst.setMatrixAt(i, M.clone().multiply(rel)));
      inst.computeBoundingSphere();
      group.add(inst);
      G.fewer?.(m.geometry, 0.12, 0.012, false).then((ix) => { if (!ix) return; inst.geometry = m.geometry.clone(); inst.geometry.setIndex([...ix]); });   // (9 cm across: nobody counts the ridges on their edges)
      G.prewarm?.(inst);   // (its instanced shader built now, not when you first look at it)
    });
  });

  // ---- torches, plants, the rug from the way in to the stage ----
  for (const z of [-39, -41.8]) { torch(ROOM.x0 + 0.02, 1.9, z, FACE.east); torch(ROOM.x1 - 0.02, 1.9, z, FACE.west); }
  for (const s of [-1, 1]) { torch(cx + s * 7.8, 1.9, ROOM.z0 + 0.02, FACE.south); plant(cx + s * 4.4, ROOM.z0 + 0.6, 1.2, 31 + s); plant(cx + s * (ROOM.x1 - 0.55), ROOM.z0 + 0.55, 1.1, 37 + s); }
  for (let x = ROOM.x0 + 1; x < ROOM.x1; x += 2.3) if (Math.abs(x - cx) > 3.2) vine(x, ROOM.h, ROOM.z0 + 0.2, 1.0 + (x * 7.3 % 1 + 1) % 1, 800 + Math.round(x));
  for (let z = ROOM.z0 + 1.2; z < B.z0; z += 2.1) { vine(ROOM.x0 + 0.2, ROOM.h, z, 0.9 + (-z * 3.7) % 1, 830 - Math.round(z)); vine(ROOM.x1 - 0.2, ROOM.h, z + 0.7, 0.9 + (-z * 5.3) % 1, 890 - Math.round(z)); }
  for (let z = ROOM.z0 + 3; z < ROOM.z1; z += 3) put(hewn(ROOM.x0 - 0.05, ROOM.h - 0.35, z - 0.15, ROOM.x1 + 0.05, ROOM.h + 0.05, z + 0.15, 1, 0.035), MAT.woodDark);
  for (const [z0, z1] of [[STAGE.z + 0.5, ROOM.z1 - 0.3]]) {   // the long carpet to the stage, woven
    const m = surface.mat(0xffffff, null, { shine: 0, bump: 0.6, grain: 5, grainAmt: 0.5, foot: 0 }, { map: runnerPicture('#6c1a2a', '#b5852c'), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    put(runnerShape(1.9, z1 - z0, 5), m, cx + 0.03, 0, (z0 + z1) / 2);
  }
  // the front room: which way to what
  place(sign([{ text: '← HEAD    MIRROR ↑    FACE →', size: 96, color: '#efe4c6' }, { text: 'backs and outfits: all the way down', size: 48, color: '#e9b53c', font: MARKER }], 4.0, 0.8, { bg: '#5a2748' }), cx, 3.45, ENTRY.z0 + 0.22, FACE.south);
  for (const s of [-1, 1]) { plant(cx + s * 3.0, ENTRY.z0 + 0.8, 1.1, 61 + s); torch(cx + s * 3.6, 2.2, ENTRY.z0 + 0.22, FACE.south); }
  glows.push([cx, 3.4, (ENTRY.z0 + ENTRY.z1) / 2, 0xffc080, 6, 6, 1.6]);

  // ---- each frame you are near: the pieces turn, the buttons press when a hand comes onto them ----
  const pokes = createPokes(G, live, press);
  let t = 0, worn = -1;
  function step(dt) {
    if (G.camera.getWorldPosition(_p).z > ENTRY.z1 + 8) return;   // (you can't see in from the hall's far end)
    t += dt;
    if (bigCoin) { bigCoin.rotation.y += dt * 1.2; bigCoin.position.y = 1.01 + Math.sin(t * 2) * 0.01; }
    if (worn !== G.myCosmetics) { worn = G.myCosmetics; for (const s of live) drawCard(s); }   // (changed elsewhere: ?wear=)
    for (const st of stands) {
      if (st.show && !st.bust) { st.show.rotation.y += dt * 0.6; st.show.position.y = SHOW_Y + Math.sin(t * 1.6 + st.x) * 0.02; }
    }
    pokes.step(dt);
  }
  return { stands, sets, step, click: pokes.click, press, glows, stageLight, lightPos: new THREE.Vector3(cx, 4.2, -37.4) };
}
