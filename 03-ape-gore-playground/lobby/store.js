// The cosmetics store (the room north of the lobby's foyer; it was "coming soon" until Dec 13).
// Shady's cosmetics stand on low pedestals, slowly turning: the top hat and the blue glasses. The DEV badge
// is not sold here: it is for devs only (once player IDs exist). Poke the big button in front of a stand
// (or click it on the desktop page) to put that piece on, poke it again to take it off. Everything is free
// for now (no coins yet). A mirror on the back wall shows you wearing it; your choice is kept and the
// other players see it (cosmetics.js, the pose message's `cos`).
// The room itself is built with the lobby's helpers (ctx), so it merges into the lobby's meshes.
import * as THREE from 'three';
import { loadCosmetics } from '../cosmetics.js';
import { makeCoin, drawCoinIcon } from '../coin.js';

// what the store sells (ids from cosmetics.js COSMETICS), either side of the mirror; dx: metres from the middle
const STANDS = [
  { id: 'hat', label: 'TOP HAT', color: 0xd8a040, dx: -2.9 },
  { id: 'glasses', label: 'BLUE GLASSES', color: 0x3a8ae0, dx: 2.9 },
];

export function buildStore(G, ctx) {
  const { group, surface, MAT, FACE, box, box2, put, collide, sign, place, torch, plant, crate, round, ROOM } = ctx;
  const cx = (ROOM.x0 + ROOM.x1) / 2;
  const standZ = ROOM.z0 + 2.6;              // the stands, 2.6 m from the back wall, either side of the mirror
  const PED_H = 0.5, SHOW_Y = 0.86;          // your ape's eyes are ~0.8 m up: the pieces float at eye level
  const stands = [];
  const _p = new THREE.Vector3();

  // ---- the back wall: a big mirror under the store's sign, between the stands (step in front of it to see) ----
  const MW = 2.6, MH = 1.9, mz = ROOM.z0 + 0.06;
  box2(cx - MW / 2 - 0.12, 0.08, ROOM.z0, cx + MW / 2 + 0.12, 0.2 + MH + 0.12, ROOM.z0 + 0.04, MAT.woodDark, false);   // frame (on the wall)
  G.makeMirror?.(group, new THREE.Vector3(cx, 0.2 + MH / 2, mz), FACE.south, MW, MH);   // 2 cm in front of its frame
  place(sign([{ text: 'COSMETICS STORE', size: 96, color: '#ffd77a' }, { text: 'POKE A BUTTON TO WEAR IT  ·  FREE FOR NOW', size: 34 }], 4.2, 1.0), cx, 3.05, ROOM.z0 + 0.02, FACE.south);

  // ---- the stands ----
  const btnGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.05, 24), rimGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.03, 24);
  const cushionGeo = new THREE.CylinderGeometry(0.2, 0.22, 0.06, 16);
  const cloth = (c) => surface.mat(c, null, { shine: 0, bump: 0.7, grain: 5, grainAmt: 0.7, foot: 0 });
  const velvet = cloth(0x7a1c2a);
  STANDS.forEach((s, i) => {
    const x = cx + s.dx, z = standZ;
    // a round wooden pedestal with an iron band and a red cushion on top
    put(new THREE.CylinderGeometry(0.3, 0.34, PED_H, 12), MAT.wood, x, PED_H / 2, z);
    put(new THREE.CylinderGeometry(0.31, 0.31, 0.05, 12), MAT.iron, x, PED_H - 0.08, z);
    put(new THREE.CylinderGeometry(0.36, 0.38, 0.06, 12), MAT.woodDark, x, 0.03, z);
    round(x, z, 0.32, 0, PED_H);
    const cushion = new THREE.Mesh(cushionGeo, velvet); cushion.position.set(x, PED_H + 0.03, z); group.add(cushion);
    // the low console in front: a box with a sloped top and a big round button
    const lz = z + 0.62, LH = 0.4;
    box2(x - 0.22, 0, lz - 0.16, x + 0.22, LH, lz + 0.16, MAT.woodDark);
    const deck = new THREE.Group(); deck.position.set(x, LH + 0.02, lz); deck.rotation.x = 0.3; group.add(deck);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.36), MAT.iron); top.position.y = -0.02; deck.add(top);
    const rim = new THREE.Mesh(rimGeo, MAT.iron); rim.position.y = 0.015; deck.add(rim);
    const btnMat = new THREE.MeshBasicMaterial({ color: 0x555555 });
    const btn = new THREE.Mesh(btnGeo, btnMat); btn.position.y = 0.035; deck.add(btn);
    // the price card behind the piece, on a post: name, price, and whether you have it on
    const cc = document.createElement('canvas'); cc.width = 512; cc.height = 240;
    const ctex = new THREE.CanvasTexture(cc); ctex.colorSpace = THREE.SRGBColorSpace; ctex.anisotropy = 4;
    const card = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.42), new THREE.MeshBasicMaterial({ map: ctex, toneMapped: false }));
    place(card, x, 1.36, z - 0.32, FACE.south);
    box2(x - 0.03, PED_H, z - 0.37, x + 0.03, 1.15, z - 0.33, MAT.woodDark, false);
    const st = { ...s, x, z, card, btn, btnMat, deck, show: null, down: 0, cool: 0, bit: G.COSMETICS?.find((c) => c.id === s.id)?.bit ?? 0 };
    stands.push(st);
    drawCard(st);
  });

  // the pieces themselves (Shady's models), centred over their cushions and a bit bigger than on your head
  loadCosmetics().then((nodes) => {
    if (!nodes) return;
    for (const st of stands) {
      const src = st.id && nodes[st.id];
      if (!src) continue;
      const o = src.clone();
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
      st.show = spin;
    }
  });

  function drawCard(st) {
    const c = st.card.material.map.image, x = c.getContext('2d'), w = c.width, h = c.height;
    const on = !!(st.bit && (G.myCosmetics & st.bit));
    x.fillStyle = '#2a1a0e'; x.fillRect(0, 0, w, h);
    x.strokeStyle = st.soon ? '#6a6a6a' : '#' + new THREE.Color(st.color).getHexString(); x.lineWidth = 12; x.strokeRect(6, 6, w - 12, h - 12);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    const fit = (text, size, maxW) => { let f = size; x.font = `bold ${f}px monospace`; while (x.measureText(text).width > maxW && f > 14) { f -= 2; x.font = `bold ${f}px monospace`; } };
    fit(st.label, 64, w - 50); x.fillStyle = st.soon ? '#a8a8a8' : '#ffd77a'; x.fillText(st.label, w / 2, 58);
    if (st.soon) { fit('NEW PIECES ON THE WAY', 34, w - 50); x.fillStyle = '#e8b81c'; x.fillText('NEW PIECES ON THE WAY', w / 2, 140); }
    else {
      fit('BY SHADY  ·    FREE', 34, w - 50); x.fillStyle = '#bbb'; x.fillText('BY SHADY  ·    FREE', w / 2, 118);
      const fw = x.measureText('BY SHADY  ·    FREE').width, ix = w / 2 + fw / 2 - x.measureText('FREE').width - 22;
      drawCoinIcon(x, ix, 116, 17);   // the price: a coin, and FREE (no coins to spend yet)
      const msg = on ? 'WEARING · POKE TO TAKE OFF' : 'POKE THE BUTTON TO WEAR';
      fit(msg, 36, w - 50); x.fillStyle = on ? '#7ae07a' : '#f2e2b0'; x.fillText(msg, w / 2, 180);
    }
    st.card.material.map.needsUpdate = true;
    st.btnMat.color.setHex(st.soon ? 0x555555 : on ? 0xc8423a : 0x4ac050);   // green: put on, red: take off
  }
  function press(st, hand) {
    if (st.cool > 0) return;
    st.cool = 0.5; st.down = 0.25;
    st.btn.getWorldPosition(_p);
    if (st.soon || !st.bit || !G.setMyCosmetics) { G.playSound?.('click', _p, 0.8, 0.5); return; }
    const on = !(G.myCosmetics & st.bit);
    G.setMyCosmetics(G.myCosmetics ^ st.bit);
    G.playSound?.('click', _p, 1, on ? 1.2 : 0.7);
    if (hand) G.pulse?.(hand, 0.6, 50);
    for (const s of stands) drawCard(s);
  }

  // ---- the rest of the room: a counter with a till, shelves of hat boxes, torches, plants ----
  const CW = { x0: ROOM.x0 + 0.05, x1: ROOM.x0 + 0.75, z0: ROOM.z1 - 4.2, z1: ROOM.z1 - 1.6 };   // the counter, west wall
  box2(CW.x0, 0, CW.z0, CW.x1, 0.62, CW.z1, MAT.wood);
  box2(CW.x0 - 0.0, 0.62, CW.z0 - 0.04, CW.x1 + 0.05, 0.67, CW.z1 + 0.04, MAT.woodDark, false);
  collide(CW.x0, 0.62, CW.z0 - 0.04, CW.x1 + 0.05, 0.67, CW.z1 + 0.04);
  // the till: a box with a sloped key panel and a little gold bell beside it
  const tz = (CW.z0 + CW.z1) / 2;
  box(ROOM.x0 + 0.38, 0.79, tz, 0.34, 0.24, 0.4, MAT.iron, false);
  put(new THREE.BoxGeometry(0.2, 0.03, 0.34), MAT.gold, ROOM.x0 + 0.6, 0.86, tz, 0, 0, -0.5);
  put(new THREE.SphereGeometry(0.06, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), MAT.gold, ROOM.x0 + 0.42, 0.67, tz + 0.55);
  // shelves on the east wall with stacked hat boxes
  const SX = ROOM.x1 - 0.35;
  for (const y of [0.55, 1.15, 1.75]) box2(SX - 0.3, y - 0.04, ROOM.z1 - 4.4, ROOM.x1, y, ROOM.z1 - 1.4, MAT.woodDark, false);
  for (const zz of [ROOM.z1 - 4.4, ROOM.z1 - 1.44]) box2(SX - 0.3, 0, zz, ROOM.x1, 1.8, zz + 0.04, MAT.woodDark, false);
  collide(SX - 0.3, 0, ROOM.z1 - 4.4, ROOM.x1, 1.8, ROOM.z1 - 1.4);
  const boxMats = [MAT.red, MAT.paper, MAT.iron, MAT.white];
  let bi = 0;
  for (const y of [0.55, 1.15, 1.75]) for (let zz = ROOM.z1 - 4.1; zz < ROOM.z1 - 1.7; zz += 0.55) {
    const r = 0.13 + ((bi * 37) % 5) * 0.01, hh = 0.14 + ((bi * 13) % 3) * 0.03;
    put(new THREE.CylinderGeometry(r, r, hh, 12), boxMats[bi % boxMats.length], SX - 0.02, y + hh / 2, zz);
    put(new THREE.CylinderGeometry(r + 0.005, r + 0.005, 0.03, 12), MAT.woodDark, SX - 0.02, y + hh - 0.01, zz);   // the lid
    bi++;
  }
  place(sign([{ text: 'HATS · GLASSES · MORE SOON', size: 40 }], 2.4, 0.3), ROOM.x1 - 0.02, 2.25, ROOM.z1 - 2.9, FACE.west);
  place(sign([{ text: 'TILL', size: 60 }, { text: 'COINS COMING SOON', size: 30, color: '#c8b890' }], 1.6, 0.5, { draw: (x, w, h) => { drawCoinIcon(x, 80, h / 2 - 18, 34); drawCoinIcon(x, w - 80, h / 2 - 18, 34); } }), ROOM.x0 + 0.02, 1.55, tz, FACE.east);
  // the coin (Shady's design): a big one turning on a little iron stand by the till, and stacks of small ones
  const coinStand = { x: ROOM.x0 + 0.4, z: tz - 0.75 };
  put(new THREE.CylinderGeometry(0.07, 0.09, 0.03, 10), MAT.iron, coinStand.x, 0.685, coinStand.z);
  put(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), MAT.iron, coinStand.x, 0.78, coinStand.z);
  const coinSpots = [[0, 0, 9], [0.11, 0.07, 6], [-0.05, 0.13, 4], [0.1, -0.1, 1]];
  let bigCoin = null;
  makeCoin(0.14).then((c) => {
    if (!c) return;
    c.position.set(coinStand.x, 1.01, coinStand.z); group.add(c); bigCoin = c;
    // stacks on the counter, a bit untidy. Frame rate (Shady, Dec 14): 20 coins of 3 meshes each were 60
    // draw calls per eye; now each of the coin's meshes is one instanced mesh for all of them (3 calls).
    const stack = new THREE.Object3D(), mats = [];
    for (const [dx, dz, n] of coinSpots) for (let k = 0; k < n; k++) {
      stack.scale.setScalar(0.045); stack.rotation.set(-Math.PI / 2, 0, k * 1.3);
      stack.position.set(ROOM.x0 + 0.42 + dx + Math.sin(k * 2.1) * 0.003, 0.67 + 0.0045 + k * 0.0088, tz + 0.95 + dz + Math.cos(k * 1.7) * 0.003);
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
      G.prewarm?.(inst);   // (its instanced shader built now, not when you first look at it)
    });
  });
  for (const zz of [ROOM.z0 + 1.6, ROOM.z1 - 0.9]) { torch(ROOM.x0 + 0.02, 2.4, zz, FACE.east); torch(ROOM.x1 - 0.02, 2.4, zz, FACE.west); }
  plant(ROOM.x0 + 0.55, ROOM.z0 + 0.55, 1.1, 31); plant(ROOM.x1 - 0.55, ROOM.z0 + 0.55, 1.1, 37);
  crate(ROOM.x1 - 0.5, ROOM.z1 - 0.65, 0.6);
  // a long red rug from the door to the stands
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(1.6, ROOM.z1 - standZ - 0.9), cloth(0x8a2230));
  rug.rotation.x = -Math.PI / 2; rug.position.set(cx, 0.006, (ROOM.z1 + standZ + 0.9) / 2); group.add(rug);
  const rugEdge = new THREE.Mesh(new THREE.PlaneGeometry(1.75, ROOM.z1 - standZ - 0.8), cloth(0xc89a3a));
  rugEdge.rotation.x = -Math.PI / 2; rugEdge.position.set(cx, 0.004, rug.position.z); group.add(rugEdge);

  // ---- each frame: the pieces turn, the buttons press when a hand comes onto them ----
  const inside = new Map(), _l = new THREE.Vector3();
  let t = 0, worn = -1;
  function step(dt) {
    t += dt;
    if (bigCoin) { bigCoin.rotation.y += dt * 1.2; bigCoin.position.y = 1.01 + Math.sin(t * 2) * 0.01; }
    if (worn !== G.myCosmetics) { worn = G.myCosmetics; for (const s of stands) drawCard(s); }   // (changed elsewhere: ?wear=)
    for (const st of stands) {
      st.cool -= dt; st.down = Math.max(0, st.down - dt);
      st.btn.position.y = 0.035 - (st.down > 0 ? 0.022 : 0);
      if (st.show) { st.show.rotation.y += dt * 0.6; st.show.position.y = SHOW_Y + Math.sin(t * 1.6 + st.x) * 0.02; }
    }
    if (!G.renderer.xr.isPresenting) return;
    for (const h of G.hands) {
      if (!h.source) continue;
      let hit = null;
      for (const st of stands) {   // the palm, or the tip of the finger you see
        st.deck.worldToLocal(_l.copy(h.pos));
        if (_l.y > -0.03 && _l.y < 0.1 && Math.hypot(_l.x, _l.z) < 0.15) hit = st;
        else if (G.indexTip(h, _l) && st.deck.worldToLocal(_l) && _l.y > -0.03 && _l.y < 0.055 && Math.hypot(_l.x, _l.z) < 0.12) hit = st;
      }
      const was = inside.get(h);
      inside.set(h, hit);
      if (hit && hit !== was) press(hit, h);   // a poke counts when the hand comes onto it
    }
  }
  // desktop page: click a button (or the piece)
  function click(ray) {
    const targets = stands.flatMap((s) => [s.btn, ...(s.show ? [s.show] : [])]);
    const hit = ray.intersectObjects(targets, true)[0];
    if (!hit) return false;
    const st = stands.find((s) => { let o = hit.object; while (o) { if (o === s.btn || o === s.show) return true; o = o.parent; } return false; });
    if (st) { st.cool = 0; press(st, null); }
    return !!st;
  }
  return { stands, step, click, press, lightPos: new THREE.Vector3(cx, ROOM.h - 0.6, (ROOM.z0 + ROOM.z1) / 2) };
}
