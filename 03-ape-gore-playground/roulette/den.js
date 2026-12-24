// The den: a cellar bar where the apes play Russian roulette (roulette/game.js). A round table under a hanging lamp, six
// stools, the board over the bar that says whose turn it is, barrels and bottles along the walls. Built like the Arena's
// places (arena/build.js): boxes you can stand on, one mesh per material, no two faces in one plane.
// +z is south, -z north; you come in at the south end, facing the table and the board behind it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createBuilder, seeded, canvas, FACE, scatterBones, clothGeo } from '../arena/build.js';
import { createSurface } from '../look/surface.js';
import { TEX } from '../look/textures.js';
import { createAir } from '../look/fx.js';
import { ITEMS, tomatoShape } from './items.js';

export const TABLE = { r: 0.74, h: 0.66 };              // m
export const STOOL = { r: 1.08, h: 0.34, sit: 0.22 };   // r: from the middle of the table; sit: where your floor is while you sit (an ape's body ends above its floor)
export const SEATS = Array.from({ length: 6 }, (_, i) => {   // the way each looks: at the middle of the table
  const a = i / 6 * Math.PI * 2;
  return { a, pos: new THREE.Vector3(Math.sin(a) * STOOL.r, STOOL.sit, Math.cos(a) * STOOL.r), yaw: a };
});
export const BUCKETS = SEATS.map(({ a }) => new THREE.Vector3(Math.sin(a + Math.PI / 6) * 1.12, 0.5, Math.cos(a + Math.PI / 6) * 1.12));   // the tomatoes: one between every two stools
export const ROOM = { x: 4.6, z: 4.6, h: 3.4 };
const R = { x0: -ROOM.x, x1: ROOM.x, z0: -ROOM.z, z1: ROOM.z, h: ROOM.h }, T = 0.4;

export function buildDen(parent) {
  const surface = createSurface({ box: [R.x0 - 0.5, -0.5, R.z0 - 0.5, R.x1 + 0.5, R.h + 0.4, R.z1 + 0.5], cell: 0.18, foot: { color: 0x2a1c12, height: 0.3, amount: 0.7 } });
  const B = createBuilder(parent, 'RouletteDen', surface), { group, put, box, box2, round, shade, sign, place, collide } = B;
  const mat = surface.mat, rnd = seeded(66);
  const M = {
    wall: mat(0x7a6656, TEX.brick(), { top: 0.4, late: 1 }), floor: mat(0x8a6c50, TEX.planks(), { shine: 0.2, stain: 0.5, late: 2 }), wood: mat(0x7c5638, TEX.planks(), { shine: 0.25 }),
    dark: mat(0x3a2416, null, { bump: 0.6, grain: 1.2, shine: 0.3 }), iron: mat(0x3e3c40, null, { shine: 1, hard: 26, bump: 0.6, grain: 1.6 }), brass: mat(0xc8922a, null, { shine: 1.8, hard: 30, bump: 0.4, grain: 1.8 }, { emissive: 0x2a1800 }),
    felt: mat(0x7c1a1c, TEX.cloth(), { foot: 0 }), seat: mat(0x8c2622, null, { bump: 0.5, grain: 2, shine: 0.5, foot: 0 }), cloth: mat(0x7c1a1c, TEX.cloth(), { foot: 0 }, { side: THREE.DoubleSide }),
    bone: mat(0xe0d6bc, null, { shine: 0.3, hard: 24, bump: 0.3, grain: 2.2 }), green: mat(0x2f6a3a, null, { shine: 2, hard: 50 }), amber: mat(0xa8601c, null, { shine: 2, hard: 50 }), glow: new THREE.MeshBasicMaterial({ color: 0xffdf9a, toneMapped: false }),
  };
  group.visible = true;   // (the game shows and hides what it is in)
  // ---- the room ----
  box2(R.x0 - T, -0.6, R.z0 - T, R.x1 + T, 0, R.z1 + T, M.floor);
  box2(R.x0 - T, R.h, R.z0 - T, R.x1 + T, R.h + 0.3, R.z1 + T, M.wood);
  box2(R.x0 - T, 0, R.z0 - T, R.x1 + T, R.h, R.z0, M.wall);
  box2(R.x0 - T, 0, R.z1, R.x1 + T, R.h, R.z1 + T, M.wall);
  box2(R.x0 - T, 0, R.z0, R.x0, R.h, R.z1, M.wall);
  box2(R.x1, 0, R.z0, R.x1 + T, R.h, R.z1, M.wall);
  for (const z of [-3, 0, 3]) box(0, R.h - 0.14, z, R.x1 * 2, 0.28, 0.26, M.dark, false);
  for (const x of [R.x0 + 0.13, R.x1 - 0.13]) for (const z of [-3, 0, 3]) box(x, (R.h - 0.3) / 2, z, 0.24, R.h - 0.3, 0.24, M.dark);
  // ---- the table: a barrel for a leg, a brass rim, red felt ----
  put(new THREE.CylinderGeometry(0.3, 0.36, TABLE.h - 0.07, 14), M.wood, 0, (TABLE.h - 0.07) / 2, 0);
  for (const y of [0.12, 0.44]) put(new THREE.TorusGeometry(0.345 - y * 0.06, 0.018, 6, 20), M.iron, 0, y, 0, 0, Math.PI / 2);
  put(new THREE.CylinderGeometry(TABLE.r, TABLE.r - 0.03, 0.07, 36), M.dark, 0, TABLE.h - 0.036, 0);
  put(new THREE.TorusGeometry(TABLE.r, 0.022, 8, 44), M.brass, 0, TABLE.h - 0.024, 0, 0, Math.PI / 2);
  put(new THREE.CylinderGeometry(TABLE.r - 0.05, TABLE.r - 0.05, 0.006, 36), M.felt, 0, TABLE.h + 0.001, 0);
  round(0, 0, TABLE.r, TABLE.h - 0.08, TABLE.h); round(0, 0, 0.34, 0, TABLE.h - 0.08);
  shade(0, 0, 1.1, 1.1);
  // ---- the stools ----
  for (const s of SEATS) {
    const { x, z } = s.pos;
    put(new THREE.CylinderGeometry(0.21, 0.25, STOOL.h - 0.05, 10), M.wood, x, (STOOL.h - 0.05) / 2, z, s.a);
    put(new THREE.CylinderGeometry(0.235, 0.235, 0.05, 16), M.seat, x, STOOL.h - 0.026, z);
    put(new THREE.TorusGeometry(0.236, 0.012, 5, 18), M.brass, x, STOOL.h - 0.04, z, 0, Math.PI / 2);
    collide(x - 0.17, 0, z - 0.17, x + 0.17, STOOL.h, z + 0.17);
    shade(x, z, 0.4, 0.4);
  }
  // ---- the buckets of tomatoes between them ----
  const tomato = mat(0xd83020, null, { shine: 1.4, hard: 40, bump: 0, foot: 0 });
  for (const { x, y, z } of BUCKETS) {
    put(new THREE.CylinderGeometry(0.125, 0.1, y - 0.03, 12), M.wood, x, (y - 0.03) / 2, z);
    for (const [h, rr] of [[y - 0.05, 0.127], [0.09, 0.107]]) put(new THREE.TorusGeometry(rr, 0.008, 5, 16), M.iron, x, h, z, 0, Math.PI / 2);
    put(mergeGeometries([[0, 0.012, 0], [0.062, 0, 0.02], [-0.05, 0, 0.045], [-0.035, -0.002, -0.058], [0.04, 0.001, -0.055], [0.01, 0, 0.078]].map(([a, b, c], i) => tomatoShape(a, b, c, i))), tomato, x, y, z);
    collide(x - 0.09, 0, z - 0.09, x + 0.09, y - 0.03, z + 0.09);
    shade(x, z, 0.24, 0.24);
  }
  // ---- the lamp over the table ----
  put(new THREE.CylinderGeometry(0.012, 0.012, 0.75, 5), M.iron, 0, R.h - 0.65, 0);
  put(new THREE.CylinderGeometry(0.07, 0.42, 0.22, 18, 1, true), mat(0x2c4a3a, null, { shine: 1.2, hard: 30, foot: 0 }, { side: THREE.DoubleSide }), 0, 2.28, 0);
  put(new THREE.SphereGeometry(0.075, 12, 8), M.glow, 0, 2.2, 0);
  // ---- the bar along the north wall, bottles on the shelf over it ----
  box2(-2.6, 0, R.z0 + 0.5, 2.6, 0.78, R.z0 + 0.95, M.wood); box2(-2.7, 0.78, R.z0 + 0.42, 2.7, 0.85, R.z0 + 1.03, M.dark);
  shade(0, R.z0 + 0.72, 5.2, 0.5);
  for (const s of [-1, 1]) {
    box2(s < 0 ? -4.1 : 2.95, 1.5, R.z0, s < 0 ? -2.95 : 4.1, 1.56, R.z0 + 0.26, M.dark, false);
    for (let i = 0; i < 6; i++) {
      const x = s * (3.05 + i * 0.19), h = 0.2 + rnd() * 0.1, m = [M.green, M.amber, M.bone][(rnd() * 3) | 0];
      put(new THREE.CylinderGeometry(0.045, 0.05, h, 8), m, x, 1.56 + h / 2, R.z0 + 0.13); put(new THREE.CylinderGeometry(0.014, 0.02, 0.1, 6), m, x, 1.6 + h + 0.008, R.z0 + 0.13);
    }
  }
  for (const [x, m] of [[-2.2, M.amber], [-1.95, M.green], [2.1, M.green]]) { put(new THREE.CylinderGeometry(0.045, 0.05, 0.24, 8), m, x, 0.97, R.z0 + 0.7); put(new THREE.CylinderGeometry(0.014, 0.02, 0.1, 6), m, x, 1.14, R.z0 + 0.7); }
  // ---- barrels, crates, a curtain, bones ----
  const barrel = (x, z, y = 0) => { put(new THREE.CylinderGeometry(0.29, 0.29, 0.72, 12), M.wood, x, y + 0.36, z, rnd() * 3); for (const h of [0.14, 0.58]) put(new THREE.TorusGeometry(0.292, 0.016, 5, 18), M.iron, x, y + h, z, 0, Math.PI / 2); round(x, z, 0.29, y, y + 0.72); if (!y) shade(x, z, 0.6, 0.6); };
  barrel(-4.0, -2.0); barrel(-4.0, -1.35); barrel(4.0, 1.7); barrel(4.05, 2.35); barrel(-3.9, 3.95);
  box(3.95, 0.3, -2.1, 0.6, 0.6, 0.6, M.wood, true, 0.6); box(3.9, 0.8, -2.1, 0.4, 0.4, 0.4, M.wood, true, 0.4); shade(3.95, -2.1, 0.6, 0.6);
  for (const [x, z, ry, s] of [[R.x0 + 0.1, 1.5, FACE.east, 3], [R.x1 - 0.1, -0.9, FACE.west, 5]]) { put(clothGeo(1.1, 2.0, s), M.cloth, x, 1.95, z, ry); put(new THREE.CylinderGeometry(0.025, 0.025, 1.3, 6), M.brass, x, 2.96, z, ry, 0, Math.PI / 2); }
  scatterBones(B, M.bone, 3.6, 3.9, 7, 0.8, 5); scatterBones(B, M.bone, -3.4, -3.6, 6, 0.6, 9);
  // candles on the bar and the barrels
  const fires = [];
  for (const [x, y, z] of [[-1.2, 0.85, R.z0 + 0.7], [1.2, 0.85, R.z0 + 0.7], [-4.0, 0.72, -1.35], [4.05, 0.72, 2.35], [-3.9, 0.72, 3.95]]) { put(new THREE.CylinderGeometry(0.028, 0.034, 0.12, 7), M.bone, x, y + 0.06, z); fires.push({ x, y: y + 0.15, z, s: 0.09, candle: true }); }

  // ---- the board over the bar, and the same picture on the south wall for who sits with their back to it ----
  const board = place(sign([], 3.3, 1.5, { bg: '#140c08' }), 0, 1.98, R.z0 + 0.06);
  const twin = place(new THREE.Mesh(board.geometry, board.material), 0, 1.98, R.z1 - 0.06, Math.PI);
  for (const [z0, z1] of [[R.z0, R.z0 + 0.045], [R.z1 - 0.045, R.z1]]) box2(-1.74, 1.98 - 0.84, z0, 1.74, 1.98 + 0.84, z1, M.dark, false);
  let boardKey = '';
  // d: { title, sub, color, list: [{ name, color, out, turn, me, wins, lives }] }
  function drawBoard(d) {
    const key = JSON.stringify(d);
    if (key === boardKey) return;
    boardKey = key;
    board.redraw([]);
    const tex = board.material.map, c = tex.image, x = c.getContext('2d'), w = c.width, fit = (s, px, max) => { x.font = `bold ${px}px monospace`; const k = max / Math.max(1, x.measureText(s).width); if (k < 1) x.font = `bold ${Math.floor(px * k)}px monospace`; };
    x.textAlign = 'center'; x.fillStyle = d.color ?? '#ffd77a'; fit(d.title, 68, w - 80); x.fillText(d.title, w / 2, 62);
    x.fillStyle = '#f2e2b0'; fit(d.sub, 34, w - 80); x.fillText(d.sub, w / 2, 118);
    x.fillStyle = '#c8922a'; x.fillRect(36, 146, w - 72, 4);
    d.list.slice(0, 6).forEach((p, i) => {
      const cw = (w - 72) / 2, cx = 36 + (i % 2) * cw, cy = 186 + ((i / 2) | 0) * 66;
      if (p.turn) { x.fillStyle = 'rgba(255,90,48,0.35)'; x.fillRect(cx, cy - 29, cw - 10, 58); }
      x.globalAlpha = p.out ? 0.4 : 1;
      x.fillStyle = '#' + new THREE.Color(p.color).getHexString(); x.beginPath(); x.arc(cx + 30, cy, 17, 0, 7); x.fill();
      x.textAlign = 'left'; x.fillStyle = p.me ? '#ffffff' : '#f2e2b0'; x.font = 'bold 32px monospace'; x.fillText(p.name, cx + 60, cy + 2);
      if (!p.out && p.lives) for (let k = 0; k < 2; k++) {   // two hearts: an arm and the head
        const hx = cx + cw - 78 + k * 40, hy = cy - 2;
        x.fillStyle = k < p.lives ? '#ff4038' : '#4a3630';
        x.beginPath(); x.arc(hx - 7, hy - 5, 8.5, 0, 7); x.arc(hx + 7, hy - 5, 8.5, 0, 7); x.fill();
        x.beginPath(); x.moveTo(hx - 15, hy - 1); x.lineTo(hx + 15, hy - 1); x.lineTo(hx, hy + 17); x.fill();
      }
      if (p.out) { x.fillStyle = '#ff5030'; x.fillRect(cx + 56, cy - 1, x.measureText(p.name).width + 8, 5); }
      x.globalAlpha = 1;
      if (p.wins) { x.textAlign = 'right'; x.fillStyle = '#ffd77a'; x.font = 'bold 22px monospace'; x.fillText(`${p.wins} WON`, cx + cw - (p.lives && !p.out ? 104 : 22), cy + 2); }
    });
    tex.needsUpdate = true;
  }

  // ---- the plate in the middle of the table: the six chambers, dark once they have clicked ----
  const dialTex = canvas(256, 256, () => {});
  const dial = place(new THREE.Mesh(new THREE.CircleGeometry(0.2, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: dialTex, toneMapped: false, transparent: true })), 0, TABLE.h + 0.008, 0);
  let dialKey = '';
  function drawDial(clicked, on = true, bullets = 1, twice = false) {
    const key = `${clicked}|${on}|${bullets}|${twice}`;
    if (key === dialKey) return;
    dialKey = key;
    const x = dialTex.image.getContext('2d');
    x.clearRect(0, 0, 256, 256);
    x.fillStyle = '#1c1210'; x.beginPath(); x.arc(128, 128, 126, 0, 7); x.fill(); x.strokeStyle = '#c8922a'; x.lineWidth = 8; x.beginPath(); x.arc(128, 128, 121, 0, 7); x.stroke();
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * 6.283 - Math.PI / 2, used = i < clicked;
      x.fillStyle = !on ? '#4a3a2c' : used ? '#0a0605' : '#e8b040'; x.beginPath(); x.arc(128 + Math.cos(a) * 78, 128 + Math.sin(a) * 78, 27, 0, 7); x.fill();
      x.strokeStyle = used ? '#5a4632' : '#fff0b0'; x.lineWidth = 4; x.stroke();
    }
    x.fillStyle = twice ? '#ff5030' : '#f2e2b0'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 34px monospace';
    x.fillText(on ? `${bullets}:${6 - clicked}` : '-', 128, 130);
    dialTex.needsUpdate = true;
  }
  drawDial(0, false);
  const how = place(sign([], 2.3, 1.75, { px: 384 }), R.x1 - 0.03, 1.95, 1.5, FACE.west);
  let howKey = null;
  function drawRules() {   // the rules, by the door
    if (howKey) return;
    howKey = true;
    how.redraw([{ text: 'HOW TO PLAY', size: 54, color: '#ffd77a' }, ...['YOUR TURN: GRAB THE GUN, POINT, TRIGGER', 'CLICK: THAT APE GETS THE GUN', 'BOOM: FIRST AN ARM, THEN THE HEAD'].map((text) => ({ text, size: 31 })),
      { text: 'ON THE TABLE', size: 44, color: '#ffd77a' }, ...ITEMS.slice(1).map((d) => ({ text: `${d.name}: ${d.does}`, size: 30 })), { text: 'TOMATOES: THROW THEM AT ANYBODY', size: 30, color: '#ff7050' }, { text: 'THE LAST APE SITTING WINS', size: 38, color: '#ff8a50' }]);
  }

  B.finish();
  const lights = [[0, 2.1, 0, 0xffd29a, 13, 9, 1.6], [0, 1.6, R.z0 + 1.3, 0xff9a50, 5, 6, 1.8], [-3.4, 1.7, 2.6, 0xff8a40, 4, 6, 1.8], [3.4, 1.7, 2.2, 0xff8a40, 4, 6, 1.8]];
  surface.bakeVolume(B.colliders, lights);
  const stepAir = createAir(group, fires, { n: 50, color: 0x5a4028, box: [4, 3, 4] });
  return {
    ...B, drawBoard, drawDial, drawRules, dial, twin, lights, step: stepAir,
    spawns: [[0, 3.1], [-1.1, 3.2], [1.1, 3.2], [-2.3, 2.7], [2.3, 2.7], [0, 3.9]].map(([x, z]) => new THREE.Vector3(x, 0, z)), spawnYaw: 0,
    terminal: { pos: new THREE.Vector3(R.x0 + 0.75, 0, 0.1), yaw: Math.PI / 2 }, button: { pos: new THREE.Vector3(2.7, 0, 4.0), yaw: Math.PI },
    env: { background: 0x080504, fog: [8, 22], hemi: 0.75, hemiColors: [0xd8b898, 0x301c10] },
  };
}
