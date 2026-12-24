// The monster store (the room west of the foyer; Shady, Dec 23: "add a store where players can buy monsters and equip
// them if you get picked for monster you get to play as the monster you have equipped").
// Each monster (baboon/monsters.js) sits alive in a cage and watches you. The button in front of it buys it with the
// coins you earned on Bonegrin's maps (wallet.js; coins can't be bought), and once it's yours, equips it: the one that
// is equipped is what you turn into when the wheel picks you. Built with the lobby's helpers (ctx), like store.js.
import * as THREE from 'three';
import { MONSTERS } from '../baboon/monsters.js';
import { loadMonsterKit, createBaboon } from '../baboon/monster.js';
import { createSounds } from '../baboon/sounds.js';
import { drawCoinIcon } from '../coin.js';
import { makeDeck, createPokes } from './poke.js';

const CAGE = { w: 2.9, d: 2.6, floor: 0.3, h: 2.9 };   // along the wall, out from it; its floor, its top
const NEAR = 13;                                       // m: closer than this they are drawn and move

export function buildMonsterStore(G, ctx) {
  const { group, MAT, FACE, box2, put, collide, sign, place, torch, plant, ROOM } = ctx, W = G.wallet;
  const cz = (ROOM.z0 + ROOM.z1) / 2, backX = ROOM.x0 + 0.25;
  const stands = [], _p = new THREE.Vector3(), _eye = new THREE.Vector3();
  const bar = new THREE.CylinderGeometry(0.022, 0.022, 1, 6);

  MONSTERS.forEach((m, i) => {
    const z = cz + (i - (MONSTERS.length - 1) / 2) * 3.45, x0 = backX, x1 = backX + CAGE.d, z0 = z - CAGE.w / 2, z1 = z + CAGE.w / 2;
    // the cage: a stone floor, bars all round, iron along the top
    box2(x0, 0, z0, x1, CAGE.floor, z1, MAT.stone, false);
    box2(x0 - 0.04, CAGE.h, z0 - 0.04, x1 + 0.04, CAGE.h + 0.12, z1 + 0.04, MAT.iron, false);
    box2(x1 - 0.07, CAGE.floor, z0, x1 - 0.01, CAGE.floor + 0.06, z1, MAT.iron, false);
    collide(x0, 0, z0, x1, CAGE.h + 0.12, z1);
    const L = CAGE.h - CAGE.floor, rod = (x, zz, k = 1) => put(new THREE.CylinderGeometry(0.022 * k, 0.022 * k, L, 6), MAT.iron, x, CAGE.floor + L / 2, zz);
    for (let k = 0; k <= 10; k++) rod(x1 - 0.04, z0 + 0.04 + (CAGE.w - 0.08) * k / 10, k % 10 ? 1 : 2.2);
    for (const s of [z0 + 0.04, z1 - 0.04]) for (let k = 0; k < 8; k++) rod(x0 + 0.04 + (CAGE.d - 0.08) * k / 8, s);
    put(bar, MAT.bone, x0 + 0.5, CAGE.floor + 0.03, z1 - 0.5, 0.4, Math.PI / 2); put(bar, MAT.bone, x1 - 0.5, CAGE.floor + 0.03, z0 + 0.5, 1.9, Math.PI / 2);
    // the console, and the card over the cage's door
    const kx = x1 + 0.75, LH = 0.4;
    box2(kx - 0.16, 0, z - 0.22, kx + 0.16, LH, z + 0.22, MAT.woodDark);
    const deck = makeDeck(group, MAT, kx, LH, z, FACE.east);
    const cc = document.createElement('canvas'); cc.width = 640; cc.height = 300;
    const tex = new THREE.CanvasTexture(cc); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const card = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.703), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    place(card, x1 + 0.09, 2.62, z, FACE.east);
    box2(x1 + 0.02, 2.62 - 0.4, z - 0.8, x1 + 0.07, 2.62 + 0.4, z + 0.8, MAT.woodDark, false);
    const st = { ...deck, m, x: x0 + CAGE.d * 0.4, z, card, live: null, show: null, loading: false, rearT: 9 };
    stands.push(st);
    drawCard(st);
  });

  function drawCard(st) {
    const { m } = st, c = st.card.material.map.image, x = c.getContext('2d'), w = c.width, h = c.height;
    const has = W.owns(m), on = W.equipped === m, short = m.price - W.coins;
    x.fillStyle = '#160e0a'; x.fillRect(0, 0, w, h);
    x.strokeStyle = on ? '#7ae07a' : '#' + new THREE.Color(m.color).getHexString(); x.lineWidth = 12; x.strokeRect(6, 6, w - 12, h - 12);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    const line = (text, size, y, color) => { x.font = `bold ${size}px monospace`; const f = (w - 50) / x.measureText(text).width; if (f < 1) x.font = `bold ${Math.floor(size * f)}px monospace`; x.fillStyle = color; x.fillText(text, w / 2, y); return x.measureText(text).width; };
    line(m.name, 76, 62, '#ffd77a');
    line(m.line, 40, 124, '#d8c8b8');
    if (has) line(on ? 'EQUIPPED' : W.allFree ? 'FREE' : 'YOURS', 50, 184, on ? '#7ae07a' : '#f2e2b0');
    else { const tw = line(`  ${m.price}`, 54, 184, '#ffd77a'); drawCoinIcon(x, w / 2 - tw / 2 + 14, 182, 26); }
    line(on ? 'YOU TURN INTO THIS ONE' : has ? 'POKE THE BUTTON TO EQUIP' : short > 0 ? `YOU NEED ${short} MORE COINS` : 'POKE THE BUTTON TO BUY', 40, 250, on ? '#a8c8a0' : !has && short > 0 ? '#ff8a60' : '#f2e2b0');
    st.card.material.map.needsUpdate = true;
    st.btnMat.color.setHex(on ? 0x2a5a30 : has ? 0xe8b830 : short > 0 ? 0x5a3030 : 0x4ac050);   // green: buy, gold: equip
  }
  let snd = null;
  function press(st, hand) {
    if (st.cool > 0) return;
    st.cool = 0.5; st.down = 0.25;
    st.btn.getWorldPosition(_p);
    const { m } = st, bought = !W.owns(m) && W.buy(m), had = W.equipped === m;
    if (!W.owns(m) || had) { G.playSound?.('click', _p, 0.8, had ? 0.9 : 0.5); if (hand) G.pulse?.(hand, 0.25, 40); return; }
    W.equip(m);   // (a new one is put on right away)
    G.playSound?.('click', _p, 1, 1.2);
    if (hand) G.pulse?.(hand, bought ? 1 : 0.6, bought ? 200 : 50);
    st.rearT = 0;   // it rears up at you
    snd?.sound('spot', _p.set(st.x, 1.4, st.z), bought ? 0.9 : 0.5, m.voice, 3);
  }

  // ---- signs: your coins, how you earn them; the rest of the room ----
  const purse = place(sign([], 3.0, 0.62, { flat: true }), backX + CAGE.d + 0.12, 3.52, cz, FACE.east);
  box2(backX + CAGE.d + 0.06, 3.52 - 0.35, cz - 1.54, backX + CAGE.d + 0.1, 3.52 + 0.35, cz + 1.54, MAT.woodDark, false);
  for (const s of [-1.3, 1.3]) box2(backX + CAGE.d + 0.07, 3.87, cz + s - 0.02, backX + CAGE.d + 0.09, ROOM.h, cz + s + 0.02, MAT.iron, false);
  const drawPurse = () => {
    const c = purse.material.map.image, x = c.getContext('2d'), w = c.width, h = c.height;
    x.fillStyle = '#160e0a'; x.fillRect(0, 0, w, h); x.strokeStyle = '#d8a040'; x.lineWidth = 10; x.strokeRect(5, 5, w - 10, h - 10);
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 76px monospace'; x.fillStyle = '#ffd77a';
    const t = W.allFree ? 'ALL FREE FOR NOW' : `YOUR COINS: ${W.coins}`; x.fillText(t, w / 2 + (W.allFree ? 0 : 44), h / 2 + 4); if (!W.allFree) drawCoinIcon(x, w / 2 - x.measureText(t).width / 2 - 14, h / 2, 40);
    purse.material.map.needsUpdate = true;
  };
  drawPurse();
  place(sign(W.allFree ? [{ text: 'PICK YOUR MONSTER', size: 80, color: '#ffd77a' }, { text: 'EVERY ONE IS FREE FOR NOW', size: 48 }, { text: 'POKE THE BUTTON BY ITS CAGE', size: 44 }, { text: 'TO EQUIP IT', size: 44 }]
    : [{ text: 'EARN COINS', size: 80, color: '#ffd77a' }, { text: "BY PLAYING BONEGRIN'S MAPS", size: 40 }, { text: 'SURVIVE A ROUND        40', size: 40 }, { text: 'WIN AS THE MONSTER     30', size: 40 }, { text: 'EACH APE YOU RIP       15', size: 40 }, { text: 'ALONE: 1 EVERY 4 S OUT THERE', size: 40 }], 2.8, 1.5), ROOM.x0 + 7.0, 1.95, ROOM.z0 + 0.02, FACE.south);
  place(sign([{ text: 'IF THE WHEEL PICKS YOU', size: 56 }, { text: 'YOU PLAY AS THE ONE YOU EQUIPPED', size: 44, color: '#ffd77a' }], 3.4, 0.7), ROOM.x0 + 6.6, 2.0, ROOM.z1 - 0.02, FACE.north);
  for (const [x, z, f] of [[ROOM.x0 + 4.2, ROOM.z0 + 0.02, FACE.south], [ROOM.x0 + 4.2, ROOM.z1 - 0.02, FACE.north]]) torch(x, 2.4, z, f);
  plant(ROOM.x1 - 0.95, ROOM.z0 + 0.6, 1.0, 51); plant(ROOM.x1 - 0.95, ROOM.z1 - 0.6, 1.0, 53);
  W.onChange(() => { for (const s of stands) drawCard(s); drawPurse(); });

  // ---- each frame: near the room they load, breathe and follow you with their eyes ----
  const pokes = createPokes(G, stands, press);
  function bring(st) {
    st.loading = true;
    loadMonsterKit(st.m, G.envMap).then((kit) => {
      const live = createBaboon(kit, { groundAt: () => CAGE.floor });
      live.root.position.set(st.x, CAGE.floor, st.z);
      live.root.rotation.y = FACE.east;
      live.root.visible = false;
      group.add(live.root);
      live.teleport?.();
      snd ??= createSounds(G);
      G.prewarm(live.root).then(() => { st.live = live; st.show = live.root; });
    }).catch((e) => console.warn('monster store', e));
  }
  function step(dt) {
    G.camera.getWorldPosition(_eye);
    const near = _eye.z < ROOM.z1 + 0.6 && _eye.z > ROOM.z0 - 7.6 && Math.hypot(_eye.x - ROOM.x0, _eye.z - cz) < NEAR + 6;   // (from the end of the hall on)
    for (const st of stands) {
      if (near && !st.loading) bring(st);
      if (!st.live) continue;
      st.live.root.visible = near;
      if (!near) continue;
      st.rearT += dt;
      const rears = st.rearT < 1.1;
      st.live.pose({ mode: 'ai', state: rears ? 'roar' : 'idle', look: _eye, roar: rears ? Math.min(1, st.rearT / 1.1) : 0 }, dt);
    }
    if (near) pokes.step(dt);
  }
  return { stands, step, click: pokes.click, press, light: new THREE.Vector3(ROOM.x0 + 5.2, ROOM.h - 0.7, cz) };
}
