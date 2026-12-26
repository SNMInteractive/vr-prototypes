// Decorations for the maps (Shady, Dec 25: "add more decorations"): a box of props every map can take from.
// The frame-rate rules hold (look/speed.js): a prop only adds triangles to meshes the map has already (it is merged into
// them), all the small coloured things share one material with a strip of colours, all the pictures share one sheet, no
// lamp here is a real light. What you can walk into has boxes no bigger than it is; what is out of reach, flat on a wall
// or smaller than a hand has none.
import * as THREE from 'three';
import { uvWorld } from '../lobby/lobby.js';
import { seeded } from './textures.js';
import { runnerPicture, runnerShape, wobble, letters, TYPED, STENCIL, PAINT } from './handmade.js';

// ---------- colours: one small texture, a shape's corners all point at one square of it ----------
const COLORS = {
  red: '#a82a22', green: '#2f7a48', blue: '#2f5e9a', yellow: '#d8a820', orange: '#d0692a', purple: '#6a4a9a', teal: '#2a8a88', pink: '#c86a90',
  white: '#e4dfd0', black: '#1c1b1c', grey: '#7c8084', brown: '#6a4426', tan: '#c09a68', cream: '#ead9ae', gold: '#d8a030', leaf: '#5a8a34',
  skin: '#c49a7c', flesh: '#8e2c2c', slime: '#7ab43a', amber: '#c87a1c', steel: '#a4acb0', navy: '#26324a', wine: '#5a1420', moss: '#4c5a34',
  hot: '#ffdca0', lampRed: '#ff4a30', lampGreen: '#6aff8a', lampBlue: '#6ac0ff', lampPink: '#ff7ac8', lampYellow: '#ffd84a', shroom: '#58e0c0', pale: '#dff2ff',
};
const NAMES = Object.keys(COLORS), N = 8;   // 8 x 4 squares
let strip = null;
function colorStrip() {
  if (strip) return strip;
  const c = document.createElement('canvas'); c.width = N * 8; c.height = 4 * 8;
  const x = c.getContext('2d');
  NAMES.forEach((n, i) => { x.fillStyle = COLORS[n]; x.fillRect((i % N) * 8, (i / N | 0) * 8, 8, 8); });
  strip = new THREE.CanvasTexture(c); strip.colorSpace = THREE.SRGBColorSpace; strip.generateMipmaps = false; strip.minFilter = strip.magFilter = THREE.NearestFilter;
  return strip;
}
function tint(geo, name) {
  const i = NAMES.indexOf(name), g = geo.index ? geo.toNonIndexed() : geo.clone(), n = g.attributes.position.count, u = ((i % N) + 0.5) / N, v = 1 - ((i / N | 0) + 0.5) / 4;
  g.setAttribute('uv', new THREE.Float32BufferAttribute(Float32Array.from({ length: n * 2 }, (_, k) => (k % 2 ? v : u)), 2));
  return g;
}

// ---------- pictures: one sheet, 4 x 3, drawn once ----------
const PICS = ['xrayHand', 'xrayHead', 'anatomy', 'washHands', 'caution', 'clock', 'portraitHat', 'portraitCrown', 'jungle', 'bonegrin', 'missing', 'cheese'];
let sheet = null;
function pictureSheet() {
  if (sheet) return sheet;
  const S = 256, c = document.createElement('canvas'); c.width = 4 * S; c.height = 3 * S;
  const x = c.getContext('2d'), r = seeded(1225);
  const head = (cx, cy, s, fur, face) => {   // our own ape: cup ears, a heart-shaped face, heavy lids, a tuft
    x.fillStyle = fur; for (const e of [-1, 1]) { x.beginPath(); x.arc(cx + e * 50 * s, cy - 2 * s, 17 * s, 0, 7); x.fill(); }
    x.beginPath(); x.ellipse(cx, cy, 48 * s, 54 * s, 0, 0, 7); x.fill();
    x.beginPath(); x.moveTo(cx - 10 * s, cy - 48 * s); x.lineTo(cx + 3 * s, cy - 74 * s); x.lineTo(cx + 12 * s, cy - 48 * s); x.fill();
    x.fillStyle = face; for (const e of [-1, 1]) { x.beginPath(); x.ellipse(cx + e * 17 * s, cy - 8 * s, 21 * s, 25 * s, 0, 0, 7); x.fill(); x.beginPath(); x.arc(cx + e * 50 * s, cy - 2 * s, 9 * s, 0, 7); x.fill(); }
    x.beginPath(); x.ellipse(cx, cy + 24 * s, 32 * s, 24 * s, 0, 0, 7); x.fill();
    x.fillStyle = '#f4eedc'; for (const e of [-1, 1]) { x.beginPath(); x.arc(cx + e * 17 * s, cy - 6 * s, 9 * s, 0, 7); x.fill(); }
    x.fillStyle = '#1a1210'; for (const e of [-1, 1]) { x.beginPath(); x.arc(cx + e * 17 * s, cy - 4 * s, 4.5 * s, 0, 7); x.fill(); x.beginPath(); x.arc(cx + e * 5 * s, cy + 13 * s, 2.6 * s, 0, 7); x.fill(); }
    x.fillStyle = fur; for (const e of [-1, 1]) x.fillRect(cx + e * 17 * s - 11 * s, cy - 17 * s, 22 * s, 9 * s);   // the lids
    x.strokeStyle = '#1a1210'; x.lineWidth = 3 * s; x.beginPath(); x.arc(cx, cy + 20 * s, 17 * s, 0.35, 2.8); x.stroke();
  };
  const text = (t, y, size, color, font = PAINT) => letters(x, t, S / 2, y, size, { font: font === 'serif' ? TYPED : font, color, maxW: 216, shaky: 0.7 });
  const film = () => { const g = x.createRadialGradient(128, 128, 10, 128, 128, 180); g.addColorStop(0, '#2c5872'); g.addColorStop(1, '#0c2230'); x.fillStyle = g; x.fillRect(0, 0, S, S); x.fillStyle = '#d8f2ff'; x.strokeStyle = '#d8f2ff'; x.lineCap = 'round'; };
  const bone = (x0, y0, x1, y1, w) => { x.lineWidth = w; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); for (const [a, b] of [[x0, y0], [x1, y1]]) { x.beginPath(); x.arc(a, b, w * 0.72, 0, 7); x.fill(); } };
  const paper = (a) => { x.fillStyle = a; x.fillRect(0, 0, S, S); for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(90,60,20,${0.03 + r() * 0.07})`; x.beginPath(); x.arc(r() * S, r() * S, 6 + r() * 34, 0, 7); x.fill(); } };
  const frame = () => { x.strokeStyle = '#3a2210'; x.lineWidth = 26; x.strokeRect(10, 10, S - 20, S - 20); x.strokeStyle = '#c8962e'; x.lineWidth = 7; x.strokeRect(24, 24, S - 48, S - 48); };
  const draw = {
    xrayHand() { film(); x.globalAlpha = 0.85; bone(112, 250, 116, 176, 15); bone(146, 250, 142, 176, 13); for (let i = 0; i < 6; i++) { x.beginPath(); x.arc(104 + (i % 3) * 24, 158 - (i / 3 | 0) * 16, 10, 0, 7); x.fill(); } bone(108, 128, 96, 90, 11); bone(94, 76, 88, 40, 9); bone(144, 128, 154, 92, 13); bone(158, 76, 166, 38, 11); bone(82, 156, 56, 134, 10); bone(46, 124, 34, 104, 8); x.globalAlpha = 1; x.strokeStyle = '#ff5a40'; x.lineWidth = 4; x.beginPath(); x.arc(150, 112, 27, 0, 7); x.stroke(); },
    xrayHead() { film(); x.globalAlpha = 0.82; x.beginPath(); x.ellipse(132, 104, 74, 66, 0, 0, 7); x.fill(); x.beginPath(); x.roundRect(74, 134, 92, 62, 20); x.fill(); x.globalAlpha = 1; x.fillStyle = '#143040'; x.beginPath(); x.ellipse(98, 108, 20, 22, 0, 0, 7); x.fill(); x.beginPath(); x.ellipse(70, 140, 9, 12, 0.4, 0, 7); x.fill(); for (let i = 0; i < 9; i++) x.fillRect(80 + i * 9, 164, 3, 24); x.fillStyle = '#2f5a70'; x.beginPath(); x.ellipse(150, 88, 42, 34, 0, 0, 7); x.fill(); x.strokeStyle = '#d8f2ff'; for (let i = 0; i < 5; i++) bone(146 + i * 3, 194 + i * 13, 162 + i * 3, 194 + i * 13, 8); x.strokeStyle = '#ffd24a'; x.lineWidth = 8; x.beginPath(); x.moveTo(178, 52); x.lineTo(148, 92); x.stroke(); },   // (something is stuck in it)
    anatomy() { paper('#e2d2a4'); text('THE APE', 26, 26, '#3a1a0c', 'serif'); head(128, 82, 0.62, '#4f5f73', '#c9a27a'); x.fillStyle = '#4f5f73'; x.beginPath(); x.ellipse(128, 166, 40, 50, 0, 0, 7); x.fill(); x.strokeStyle = '#4f5f73'; x.lineWidth = 18; x.lineCap = 'round'; for (const e of [-1, 1]) { x.beginPath(); x.moveTo(128 + e * 34, 138); x.lineTo(128 + e * 78, 170); x.lineTo(128 + e * 70, 222); x.stroke(); } x.fillStyle = '#a83a34'; x.beginPath(); x.ellipse(128, 164, 25, 36, 0, 0, 7); x.fill(); x.strokeStyle = '#f0e2c8'; x.lineWidth = 4; for (let i = 0; i < 5; i++) { x.beginPath(); x.arc(128, 128 + i * 11, 21, 0.3, 2.84); x.stroke(); } x.fillStyle = '#e88a7a'; x.beginPath(); x.ellipse(128, 184, 14, 12, 0, 0, 7); x.fill(); x.strokeStyle = '#3a1a0c'; x.lineWidth = 1.5; for (const [a, b, d, e, t] of [[128, 150, 216, 112, 'HEART'], [124, 186, 34, 206, 'GUTS'], [138, 62, 214, 52, 'BRAIN']]) { x.beginPath(); x.moveTo(a, b); x.lineTo(d, e); x.stroke(); x.fillStyle = '#3a1a0c'; x.font = 'bold 15px serif'; x.textAlign = 'center'; x.fillText(t, d, e - 9); } },
    washHands() { paper('#e8ecec'); x.fillStyle = '#1f5f86'; x.fillRect(0, 0, S, 56); text('WASH YOUR HANDS', 30, 28, '#ffffff'); x.fillStyle = '#4f5f73'; x.beginPath(); x.roundRect(86, 120, 84, 74, 26); x.fill(); for (const [a, w] of [[90, 26], [120, 30]]) { x.beginPath(); x.roundRect(a, 82, w, 70, 13); x.fill(); } x.beginPath(); x.ellipse(74, 146, 13, 26, -0.6, 0, 7); x.fill(); x.fillStyle = '#a01c14'; for (const [a, b, s] of [[100, 170, 1], [140, 188, 1.4], [120, 206, 0.8]]) { x.beginPath(); x.arc(a, b, 8 * s, 0, 7); x.fill(); x.fillRect(a - 3, b, 6, 24 * s); } text('OF THE EVIDENCE', 236, 20, '#1f5f86'); },
    caution() { x.fillStyle = '#d8a81c'; x.fillRect(0, 0, S, S); x.strokeStyle = '#1a1a1a'; x.lineWidth = 12; x.strokeRect(12, 12, S - 24, S - 24); text('CAUTION', 50, 44, '#1a1a1a'); x.fillStyle = '#1a1a1a'; x.beginPath(); x.moveTo(128, 82); x.lineTo(186, 180); x.lineTo(70, 180); x.fill(); x.fillStyle = '#d8a81c'; x.fillRect(122, 112, 12, 36); x.beginPath(); x.arc(128, 163, 7, 0, 7); x.fill(); text('PARTS COME OFF', 212, 24, '#1a1a1a'); },
    clock() { x.fillStyle = '#e8e4d4'; x.fillRect(0, 0, S, S); x.fillStyle = '#1a1a1a'; for (let i = 0; i < 12; i++) { const a = i / 6 * Math.PI, l = i % 3 ? 14 : 26; x.save(); x.translate(128, 128); x.rotate(a); x.fillRect(-4, -114, 8, l); x.restore(); } for (const [a, l, w] of [[3.9, 60, 11], [0.35, 90, 7]]) { x.save(); x.translate(128, 128); x.rotate(a); x.fillRect(-w / 2, -l, w, l + 12); x.restore(); } x.fillStyle = '#a81c14'; x.beginPath(); x.arc(128, 128, 9, 0, 7); x.fill(); for (let i = 0; i < 20; i++) { x.globalAlpha = 0.55; x.beginPath(); x.arc(170 + r() * 60, 150 + r() * 70, 2 + r() * 8, 0, 7); x.fill(); } x.globalAlpha = 1; },
    portraitHat() { x.fillStyle = '#2c4a3a'; x.fillRect(0, 0, S, S); x.fillStyle = '#1c1a22'; x.beginPath(); x.ellipse(128, 254, 86, 60, 0, 0, 7); x.fill(); head(128, 140, 1.0, '#6a4a34', '#d0a67c'); x.fillStyle = '#17151b'; x.fillRect(92, 34, 72, 56); x.beginPath(); x.ellipse(128, 92, 62, 10, 0, 0, 7); x.fill(); x.fillStyle = '#a82a22'; x.fillRect(92, 74, 72, 11); frame(); },
    portraitCrown() { x.fillStyle = '#5a1c24'; x.fillRect(0, 0, S, S); x.fillStyle = '#8a2430'; x.beginPath(); x.ellipse(128, 258, 92, 62, 0, 0, 7); x.fill(); x.fillStyle = '#ece6da'; x.beginPath(); x.ellipse(128, 206, 58, 15, 0, 0, 7); x.fill(); head(128, 140, 1.0, '#4f5f73', '#d8b088'); x.fillStyle = '#d8a030'; x.beginPath(); x.moveTo(88, 92); for (const [a, b] of [[82, 46], [106, 70], [128, 36], [150, 70], [174, 46], [168, 92]]) x.lineTo(a, b); x.fill(); frame(); },
    jungle() { const g = x.createLinearGradient(0, 0, 0, S); g.addColorStop(0, '#e89a4a'); g.addColorStop(0.55, '#e8c878'); g.addColorStop(0.56, '#4a7a4a'); g.addColorStop(1, '#1e4030'); x.fillStyle = g; x.fillRect(0, 0, S, S); x.fillStyle = '#fbeec0'; x.beginPath(); x.arc(150, 104, 26, 0, 7); x.fill(); x.fillStyle = '#6a7a6a'; x.beginPath(); x.moveTo(20, 146); x.lineTo(80, 78); x.lineTo(126, 146); x.fill(); x.strokeStyle = '#3a2a1a'; x.lineWidth = 12; x.beginPath(); x.moveTo(196, 236); x.quadraticCurveTo(180, 150, 200, 84); x.stroke(); x.strokeStyle = '#25502e'; x.lineWidth = 9; for (let i = 0; i < 7; i++) { const a = -2.9 + i * 0.46; x.beginPath(); x.moveTo(200, 84); x.quadraticCurveTo(200 + Math.cos(a) * 34, 70 + Math.sin(a) * 28, 200 + Math.cos(a) * 58, 98 + Math.sin(a) * 26); x.stroke(); } frame(); },
    bonegrin() { x.fillStyle = '#0d1016'; x.fillRect(0, 0, S, S); x.strokeStyle = '#242a34'; x.lineWidth = 10; for (let i = 0; i < 7; i++) { x.beginPath(); x.moveTo(20 + i * 38, S); x.lineTo(28 + i * 37 + r() * 10, 30); x.stroke(); } x.fillStyle = '#040406'; x.beginPath(); x.ellipse(128, 214, 80, 74, 0, 0, 7); x.fill(); x.beginPath(); x.ellipse(128, 124, 42, 48, 0, 0, 7); x.fill(); x.fillStyle = '#ff3a1c'; for (const e of [-1, 1]) { x.beginPath(); x.arc(128 + e * 16, 112, 5, 0, 7); x.fill(); } x.fillStyle = '#dcd2ba'; for (let i = 0; i < 9; i++) { x.beginPath(); x.moveTo(100 + i * 6.4, 138 + Math.abs(i - 4) * -1.4); x.lineTo(103 + i * 6.4, 156 - Math.abs(i - 4) * 1.8); x.lineTo(106 + i * 6.4, 138 + Math.abs(i - 4) * -1.4); x.fill(); } frame(); },
    missing() { paper('#e8dcb4'); text('MISSING', 34, 44, '#8a1a12', 'serif'); x.fillStyle = '#b8c0b8'; x.fillRect(58, 62, 140, 122); x.save(); x.beginPath(); x.rect(58, 62, 140, 122); x.clip(); head(128, 128, 0.72, '#7a5a3a', '#d8b08a'); x.restore(); text('LEFT ARM', 206, 26, '#2a1a10', 'serif'); text('REWARD: 3 BANANAS', 234, 18, '#2a1a10', 'serif'); },
    cheese() { paper('#c8dcd8'); text('APE OF THE MONTH', 30, 24, '#24403c'); x.fillStyle = '#f4f0e0'; x.fillRect(48, 52, 160, 150); x.fillStyle = '#7a9a8a'; x.fillRect(58, 62, 140, 130); x.save(); x.beginPath(); x.rect(58, 62, 140, 130); x.clip(); head(128, 142, 0.86, '#2a2a30', '#b88a68'); x.restore(); text('NOBODY LEFT', 228, 22, '#8a1a12'); },
  };
  PICS.forEach((name, i) => { x.save(); x.translate((i % 4) * S, (i / 4 | 0) * S); x.beginPath(); x.rect(0, 0, S, S); x.clip(); draw[name](); x.restore(); });
  wobble(c, 5, 3, 1);   // (drawn by hand: no straight line, no round circle)
  sheet = new THREE.CanvasTexture(c); sheet.colorSpace = THREE.SRGBColorSpace; sheet.anisotropy = 4;
  return sheet;
}
function pictureGeo(name, w, h, round = false) {
  const i = PICS.indexOf(name), g = round ? new THREE.CircleGeometry(w / 2, 24) : new THREE.PlaneGeometry(w, h), uv = g.attributes.uv, e = 0.004;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % 4) + e + uv.getX(k) * (1 - 2 * e)) / 4, 1 - ((i / 4 | 0) + 1 - e - uv.getY(k) * (1 - 2 * e)) / 3);
  return g;
}

// ---------- shapes used more than once ----------
const memo = new Map(), once = (k, make) => { if (!memo.has(k)) memo.set(k, make()); return memo.get(k); };
const cyl = (r0, r1, h, n = 10, open = false) => once(`c${r0},${r1},${h},${n},${open}`, () => new THREE.CylinderGeometry(r0, r1, h, n, 1, open));
const ball = (r, a = 8, b = 6) => once(`s${r},${a},${b}`, () => new THREE.SphereGeometry(r, a, b));
const ring = (r, t, a = 5, b = 14, arc = Math.PI * 2) => once(`t${r},${t},${a},${b},${arc}`, () => new THREE.TorusGeometry(r, t, a, b, arc));

// put(geometry, material, x, y, z, ry, rx, rz) and collide(x0, y0, z0, x1, y1, z1): the map's own.
// M: what the props are made of: { wood, dark, metal, bone, cloth } from the map (dark, bone, cloth: wood's or metal's if it has none)
// colliders: what stands on the map already, for fits and fitsWall
export function createDecor({ surface, put, collide, M, colliders = [], seed = 1 }) {
  const r = seeded(seed * 7919 + 3), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _1 = new THREE.Vector3(1, 1, 1);
  let paintMat = null, glowMat = null, picMat = null, picGlow = null;
  const mats = {
    get paint() { return paintMat ??= whole(surface.mat(0xffffff, null, { shine: 0.35, hard: 26, bump: 0.35, grain: 1.7, grainAmt: 0.45, stain: 0.45, foot: 0.3 }, { map: colorStrip(), side: THREE.DoubleSide })); },
    get glow() { return glowMat ??= whole(new THREE.MeshBasicMaterial({ map: colorStrip(), toneMapped: false })); },
    get pic() { return picMat ??= whole(surface.mat(0xffffff, null, { shine: 0.2, bump: 0.15, grain: 1.4, grainAmt: 0.25, stain: 0.35, foot: 0 }, { map: pictureSheet() })); },
    get picLit() { return picGlow ??= new THREE.MeshBasicMaterial({ map: pictureSheet(), toneMapped: false, color: 0xc8c8c8 }); },
  };
  // (on a map built in squares, B.finish(size), these three stay one mesh each: a few thousand triangles, a draw for every square they'd lie in)
  const whole = (m) => { m.userData.whole = true; return m; };
  const wood = M.wood, dark = M.dark ?? M.wood, metal = M.metal, bone = M.bone ?? M.metal;

  // a place to build at: its own x to the right, z toward you, turned by ry (quarter turns where it has boxes)
  function at(x, y, z, ry = 0) {
    const c = Math.cos(ry), s = Math.sin(ry);
    const T = {
      x, y, z, ry,
      g(geo, mat, lx = 0, ly = 0, lz = 0, ay = 0, ax = 0, az = 0) { const g = geo.clone(); g.applyMatrix4(_m.compose(_p.set(lx, ly, lz), _q.setFromEuler(_e.set(ax, ay, az, 'YXZ')), _1)); put(g, mat, x, y, z, ry); return T; },
      c(geo, color, ...a) { return T.g(tint(geo, color), mats.paint, ...a); },                       // coloured
      l(geo, color, ...a) { return T.g(tint(geo, color), mats.glow, ...a); },                        // shining
      b(mat, x0, y0, z0, x1, y1, z1, tile = 1) { return T.g(uvWorld(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), tile), mat); },
      cb(color, x0, y0, z0, x1, y1, z1) { return T.c(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), color, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); },
      solid(x0, y0, z0, x1, y1, z1) { const a = x + x0 * c + z0 * s, b = x + x1 * c + z1 * s, d = z - x0 * s + z0 * c, e = z - x1 * s + z1 * c; collide(Math.min(a, b), y + y0, Math.min(d, e), Math.max(a, b), y + y1, Math.max(d, e)); return T; },
      round(lx, lz, R, y0, y1) { for (const [a, b] of [[0.92, 0.4], [0.4, 0.92], [0.7, 0.7]]) T.solid(lx - R * a, y0, lz - R * b, lx + R * a, y1, lz + R * b); return T; },
    };
    return T;
  }
  const pick = (a) => a[(r() * a.length) | 0];
  const rugMats = {};
  const D = { at, mats, tint };
  const empty = (x0, y0, z0, x1, y1, z1) => !colliders.some(({ min: a, max: b }) => a.x < x1 && b.x > x0 && a.y < y1 && b.y > y0 && a.z < z1 && b.z > z0);
  // is there room on the floor (at height y) for something r wide each way and h high; is a piece of wall w x h free
  D.fits = (x, z, r, y = 0, h = 1) => empty(x - r, y + 0.03, z - r, x + r, y + h, z + r);
  D.fitsWall = (x, y, z, ry, w, h) => { const n = [Math.sin(ry), Math.cos(ry)], hx = Math.abs(n[1]) * w / 2 + 0.17 * Math.abs(n[0]), hz = Math.abs(n[0]) * w / 2 + 0.17 * Math.abs(n[1]); return empty(x + n[0] * 0.2 - hx, y - h / 2, z + n[1] * 0.2 - hz, x + n[0] * 0.2 + hx, y + h / 2, z + n[1] * 0.2 + hz); };

  // ---------- on walls (at the wall's face, looking away from it) ----------
  D.picture = (name, x, y, z, ry, w = 0.8, h = w, tilt = 0, lit = false) => {
    const T = at(x, y, z, ry); T.g(uvWorld(new THREE.BoxGeometry(w + 0.05, h + 0.05, 0.03), 1), lit ? metal : dark, 0, 0, 0.012, 0, 0, tilt); T.g(pictureGeo(name, w, h), lit ? mats.picLit : mats.pic, 0, 0, 0.032, 0, 0, tilt);
  };
  D.clock = (x, y, z, ry, s = 0.5) => at(x, y, z, ry).g(cyl(s / 2 + 0.03, s / 2 + 0.03, 0.05, 24), metal, 0, 0, 0.025, 0, Math.PI / 2).g(pictureGeo('clock', s, s, true), mats.pic, 0, 0, 0.055);
  // a pipe through corners [[x, y, z], ...], a collar every couple of metres; no boxes: keep it over 2.3 m or against a wall
  D.pipe = (pts, R, mat = metal, collar = dark) => {
    const T = at(0, 0, 0);
    for (let i = 1; i < pts.length; i++) {
      const a = new THREE.Vector3(...pts[i - 1]), b = new THREE.Vector3(...pts[i]), d = b.clone().sub(a), L = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
      T.g(new THREE.CylinderGeometry(R, R, L, 9, 1, true).applyQuaternion(q), mat, ...a.clone().lerp(b, 0.5).toArray());
      const n = Math.max(1, Math.round(L / 2.4)); for (let k = 0; k < n; k++) T.g(new THREE.CylinderGeometry(R * 1.28, R * 1.28, 0.07, 9).applyQuaternion(q), collar, ...a.clone().lerp(b, (k + 0.5) / n).toArray());
      if (i < pts.length - 1) T.g(ball(R * 1.12, 9, 7), mat, ...pts[i]);
    }
  };
  D.valve = (x, y, z, ry, s = 0.17) => { const T = at(x, y, z, ry).g(cyl(0.018, 0.018, 0.14, 6), metal, 0, 0, 0.07, 0, Math.PI / 2).c(ring(s, 0.02), 'red', 0, 0, 0.14); for (const a of [0, 1.05, 2.1]) T.c(cyl(0.011, 0.011, s * 2, 5), 'red', 0, 0, 0.14, 0, 0, a); };
  // a lamp behind bars; gives back where its light is, for the map's baked glow
  D.wallLamp = (x, y, z, ry, color = 'hot') => {
    const T = at(x, y, z, ry).g(cyl(0.13, 0.15, 0.06, 12), metal, 0, 0, 0.03, 0, Math.PI / 2).l(ball(0.095, 10, 7), color, 0, 0, 0.09); for (const a of [0, Math.PI / 2]) T.g(ring(0.125, 0.011, 4, 8, Math.PI), metal, 0, 0, 0.055, 0, Math.PI / 2, a);
    T.g(ring(0.118, 0.011, 4, 14), metal, 0, 0, 0.1);
    return [x + Math.sin(ry) * 0.95, y - 0.05, z + Math.cos(ry) * 0.95];
  };
  D.shield = (x, y, z, ry, color = 'red', s = 0.34) => { const T = at(x, y, z, ry); for (const k of [-1, 1]) T.g(new THREE.BoxGeometry(0.05, s * 3.2, 0.014), metal, 0, 0.02, 0.03, 0, 0, k * 0.8).g(cyl(0.02, 0.02, 0.2, 6), dark, k * s * 1.1, -s * 1.08, 0.03, 0, 0, k * 0.8).g(new THREE.BoxGeometry(0.17, 0.03, 0.03), metal, k * s * 0.98, -s * 0.94, 0.03, 0, 0, k * 0.8); T.c(cyl(s, s, 0.04, 20), color, 0, 0, 0.07, 0, Math.PI / 2).g(ring(s, 0.028, 5, 20), metal, 0, 0, 0.09).g(ball(s * 0.26, 10, 6), metal, 0, 0, 0.09); for (let i = 0; i < 8; i++) T.g(once('bolt', () => new THREE.OctahedronGeometry(0.018)), metal, Math.cos(i * 0.785) * s * 0.8, Math.sin(i * 0.785) * s * 0.8, 0.094); };
  D.hooks = (x, y, z, ry, things = ['apron', 'saw', 'apron']) => {   // a board with hooks and what hangs there
    const w = things.length * 0.42, T = at(x, y, z, ry).b(wood, -w / 2, -0.05, 0, w / 2, 0.05, 0.03);
    things.forEach((t, i) => {
      const o = (i + 0.5) * 0.42 - w / 2; T.g(ring(0.03, 0.007, 4, 8, 4.4), metal, o, -0.03, 0.06, Math.PI / 2, 0, 2.6);
      if (t === 'apron') { const g = new THREE.PlaneGeometry(0.34, 0.72, 6, 4), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const v = 0.5 - p.getY(k) / 0.72; p.setX(k, p.getX(k) * (0.45 + 0.6 * Math.min(1, v * 2.2))); p.setZ(k, Math.sin(p.getX(k) * 26 + i) * 0.018 * (0.3 + v)); } g.computeVertexNormals(); T.c(g, pick(['cream', 'white', 'tan']), o, -0.42, 0.07); for (let k = 0; k < 5; k++) T.c(new THREE.CircleGeometry(0.02 + r() * 0.045, 8), 'wine', o + (r() - 0.5) * 0.2, -0.3 - r() * 0.36, 0.093); }
      if (t === 'saw') { const s = new THREE.Shape(); s.moveTo(-0.05, 0); s.lineTo(0.05, 0); s.lineTo(0.022, -0.42); for (let k = 11; k > 0; k--) { s.lineTo(-0.035 - 0.014 * (k % 2), -k * 0.038); } T.g(new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false }), metal, o, -0.16, 0.05).g(ring(0.05, 0.018, 5, 10), dark, o, -0.1, 0.053); }
      if (t === 'cleaver') T.g(new THREE.BoxGeometry(0.15, 0.24, 0.008), metal, o + 0.02, -0.32, 0.05).g(cyl(0.018, 0.018, 0.17, 6), dark, o - 0.03, -0.12, 0.05).c(new THREE.CircleGeometry(0.04, 7), 'wine', o + 0.05, -0.38, 0.056);
      if (t === 'rope') for (let k = 0; k < 4; k++) T.c(ring(0.13 + k * 0.007, 0.012, 4, 16), 'tan', o, -0.19 - k * 0.006, 0.045 + k * 0.012);
      if (t === 'lantern') T.g(cyl(0.05, 0.06, 0.03, 8), metal, o, -0.3, 0.07).l(cyl(0.035, 0.035, 0.1, 8), 'hot', o, -0.235, 0.07).g(cyl(0.02, 0.055, 0.05, 8), metal, o, -0.16, 0.07).g(ring(0.05, 0.005, 4, 10), metal, o, -0.1, 0.07);
    });
  };
  // a shelf board on brackets, its things standing on it: 'jars', 'books', 'trophies', 'bottles', 'skulls', 'mix'
  D.shelf = (x, y, z, ry, w = 1.4, what = 'mix', solid = true) => {
    const T = at(x, y, z, ry).b(wood, -w / 2, -0.04, 0, w / 2, 0, 0.26); for (const s of [-1, 1]) T.g(new THREE.BoxGeometry(0.03, 0.03, 0.29), metal, s * (w / 2 - 0.16), -0.13, 0.12, 0, 0.75).b(metal, s * (w / 2 - 0.16) - 0.015, -0.26, 0, s * (w / 2 - 0.16) + 0.015, -0.04, 0.025);
    if (solid) T.solid(-w / 2, -0.04, 0, w / 2, 0, 0.26);
    D.things(T, -w / 2 + 0.06, w / 2 - 0.06, 0, 0.13, what);
  };
  // a row of small things from x0 to x1 on something at height y
  D.things = (T, x0, x1, y, z, what) => {
    for (let o = x0; o < x1 - 0.04;) {
      const k = what === 'mix' ? pick(['jars', 'books', 'bottles', 'skulls']) : what;
      if (k === 'jars') {   // something kept in a glass
        const R = 0.05 + r() * 0.022, h = 0.15 + r() * 0.08, c = pick(['slime', 'amber', 'slime', 'teal']); o += R;
        T.c(cyl(R, R, h, 10), c, o, y + h / 2, z).g(cyl(R * 0.9, R * 0.9, 0.025, 10), metal, o, y + h + 0.012, z).c(ball(R * 0.55, 7, 5), pick(['flesh', 'skin', 'cream']), o, y + h * 0.42, z + R * 0.62).cb('cream', o - R * 0.5, y + h * 0.7, z + R * 0.8, o + R * 0.5, y + h * 0.86, z + R + 0.002); o += R + 0.035;
      } else if (k === 'books') { const n = 3 + (r() * 4 | 0); for (let i = 0; i < n && o < x1 - 0.03; i++) { const w = 0.026 + r() * 0.03, h = 0.15 + r() * 0.08; T.cb(pick(['red', 'green', 'navy', 'brown', 'wine', 'teal', 'purple', 'tan']), o, y, z - 0.08, o + w - 0.003, y + h, z + 0.06); o += w; } o += 0.04; }
      else if (k === 'bottles') { const R = 0.03 + r() * 0.012, h = 0.12 + r() * 0.06, c = pick(['green', 'brown', 'amber', 'teal', 'wine']); o += R; T.c(cyl(R, R, h, 8), c, o, y + h / 2, z).c(cyl(R * 0.38, R * 0.95, 0.05, 8), c, o, y + h + 0.024, z).c(cyl(R * 0.4, R * 0.4, 0.05, 6), c, o, y + h + 0.07, z).c(cyl(R * 0.5, R * 0.5, 0.018, 6), 'tan', o, y + h + 0.1, z); o += R + 0.03; }
      else if (k === 'skulls') { o += 0.08; D.skull(T, o, y + 0.075, z, (r() - 0.5) * 0.9, 0.85); o += 0.1; }
      else if (k === 'trophies') { o += 0.09; T.b(dark, o - 0.06, y, z - 0.06, o + 0.06, y + 0.06, z + 0.06).c(cyl(0.012, 0.03, 0.07, 7), 'gold', o, y + 0.095, z); if (r() < 0.5) T.c(cyl(0.065, 0.03, 0.1, 10), 'gold', o, y + 0.18, z).c(ring(0.035, 0.008, 4, 10), 'gold', o - 0.07, y + 0.19, z).c(ring(0.035, 0.008, 4, 10), 'gold', o + 0.07, y + 0.19, z); else T.c(ring(0.09, 0.022, 6, 10, 2.1), 'gold', o - 0.02, y + 0.13, z, 0, 0, -0.2); o += 0.13; }
      else break;
    }
  };
  D.skull = (T, x, y, z, a = 0, s = 1) => {
    const c = Math.cos(a), n = Math.sin(a), p = (lx, ly, lz) => [x + (lx * c + lz * n) * s, y + ly * s, z + (-lx * n + lz * c) * s, a];
    T.g(once(`sk${s}`, () => new THREE.SphereGeometry(0.09 * s, 9, 7).scale(1, 0.92, 1.12)), bone, x, y, z, a).g(once(`jw${s}`, () => new THREE.BoxGeometry(0.076 * s, 0.045 * s, 0.05 * s)), bone, ...p(0, -0.065, 0.06));
    for (const e of [-0.034, 0.034]) T.c(once(`so${s}`, () => new THREE.OctahedronGeometry(0.025 * s)), 'black', ...p(e, 0.004, 0.088)); T.c(once(`sn${s}`, () => new THREE.OctahedronGeometry(0.012 * s)), 'black', ...p(0, -0.032, 0.1));
  };
  // small lights on a wire that sags between hooks [x, y, z]; no real light, they only shine
  D.lights = (hooks, { sag = 0.3, step = 0.34, colors = ['lampRed', 'lampYellow', 'lampGreen', 'lampBlue', 'lampPink'] } = {}) => {
    const T = at(0, 0, 0); let n = 0;
    for (let i = 1; i < hooks.length; i++) {
      const a = new THREE.Vector3(...hooks[i - 1]), b = new THREE.Vector3(...hooks[i]), L = a.distanceTo(b), P = (t) => a.clone().lerp(b, t).setY(a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t));
      T.c(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, k) => P(k / 8))), 12, 0.007, 3), 'black');
      for (let k = 1; k * step < L; k++) { const p = P(k * step / L); T.c(cyl(0.013, 0.013, 0.03, 4, true), 'black', p.x, p.y - 0.015, p.z).l(once('bulb', () => new THREE.OctahedronGeometry(0.03)), colors[n++ % colors.length], p.x, p.y - 0.048, p.z); }
    }
  };
  D.bunting = (a, b, { sag = 0.35, colors = ['red', 'gold', 'teal', 'cream'], size = 0.2 } = {}) => {   // little flags on a string
    const A = new THREE.Vector3(...a), E = new THREE.Vector3(...b), L = A.distanceTo(E), n = Math.round(L / (size * 1.35)), T = at(0, 0, 0), dir = Math.atan2(-(E.z - A.z), E.x - A.x), P = (t) => A.clone().lerp(E, t).setY(A.y + (E.y - A.y) * t - sag * 4 * t * (1 - t));
    T.c(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, k) => P(k / 8))), 14, 0.006, 3), 'tan');
    const flag = once(`fl${size}`, () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-size / 2, 0, 0, 0, -size * 1.25, 0.02, size / 2, 0, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); return g; });
    for (let k = 0; k < n; k++) { const p = P((k + 0.5) / n); T.c(flag, colors[k % colors.length], p.x, p.y, p.z, dir, (r() - 0.5) * 0.3); }
  };
  D.chain = (x, y1, z, y0, hook = false) => { const T = at(0, 0, 0), l = once('link', () => ring(0.042, 0.011, 4, 8).clone().scale(0.8, 1.3, 1)); let i = 0; for (let y = y1; y > y0; y -= 0.088) T.g(l, metal, x, y, z, i++ % 2 ? Math.PI / 2 : 0); if (hook) T.g(ring(0.09, 0.019, 5, 12, 4.3), metal, x, y0 - 0.1, z, r() * 6, 0, 2.4); };

  // ---------- on the floor (at its middle; backs to -z) ----------
  D.barrel = (x, z, y = 0, color = null, label = null) => {
    const T = at(x, y, z, r() * 6); if (color) T.c(cyl(0.3, 0.3, 0.88, 14), color, 0, 0.44, 0); else T.g(cyl(0.3, 0.27, 0.88, 14), wood, 0, 0.44, 0);
    for (const h of color ? [0.02, 0.3, 0.58, 0.87] : [0.14, 0.72]) T.g(ring(0.3, 0.017, 4, 16), metal, 0, h, 0, 0, Math.PI / 2);
    if (label) T.cb(label, -0.11, 0.36, 0.285, 0.11, 0.54, 0.302); at(x, y, z).round(0, 0, 0.3, 0, 0.88);
  };
  D.bucket = (x, z, color = 'steel', full = null, mop = false) => {
    const T = at(x, 0, z, r() * 6).c(cyl(0.15, 0.11, 0.26, 12, true), color, 0, 0.13, 0).c(cyl(0.11, 0.11, 0.01, 12), color, 0, 0.008, 0).g(ring(0.15, 0.008, 4, 12, Math.PI), metal, 0, 0.26, 0, 0, 0.9); if (full) T.c(cyl(0.142, 0.142, 0.012, 12), full, 0, 0.21, 0);
    if (mop) T.g(cyl(0.013, 0.013, 1.25, 6), wood, 0.1, 0.72, -0.02, 0, 0, -0.2).c(cyl(0.03, 0.085, 0.14, 7), 'cream', -0.02, 0.17, -0.02, 0, 0, -0.2); at(x, 0, z).solid(-0.1, 0, -0.1, 0.1, 0.25, 0.1);
  };
  D.sack = (x, z, y = 0, s = 1, color = 'tan') => { const a = r() * 6; at(x, y, z, a).c(once(`sa${s}`, () => new THREE.SphereGeometry(0.26 * s, 10, 8).scale(1, 0.85, 0.8)), color, 0, 0.2 * s, 0).c(cyl(0.09 * s, 0.03 * s, 0.13 * s, 8), color, 0, 0.45 * s, 0).c(ring(0.045 * s, 0.014 * s, 4, 8), 'brown', 0, 0.4 * s, 0, 0, Math.PI / 2); at(x, y, z).solid(-0.17 * s, 0, -0.17 * s, 0.17 * s, 0.36 * s, 0.17 * s); };
  D.locker = (x, z, ry, n = 3, y = 0) => {
    const w = 0.42, T = at(x, y, z, ry), W = n * w;
    for (let i = 0; i < n; i++) { const a = -W / 2 + i * w, open = i === 1, c = pick(['teal', 'teal', 'moss']); T.cb(open ? 'black' : c, a + 0.01, 0.08, 0.02, a + w - 0.01, 1.72, open ? 0.05 : 0.4); if (open) { T.cb(c, a + 0.005, 0.08, 0.02, a + 0.03, 1.72, 0.4).cb(c, a + w - 0.03, 0.08, 0.02, a + w - 0.005, 1.72, 0.4).cb('grey', a + 0.03, 1.3, 0.04, a + w - 0.03, 1.32, 0.38).cb('grey', a + 0.03, 0.08, 0.04, a + w - 0.03, 0.1, 0.38); D.things(T, a + 0.06, a + w - 0.05, 0.1, 0.2, 'bottles'); D.skull(T, a + w / 2, 1.4, 0.24, 0.2, 0.9); T.c(new THREE.BoxGeometry(0.4, 1.62, 0.02).translate(0.2, 0, 0), c, a + 0.02, 0.9, 0.41, -1.9); } else { for (let k = 0; k < 4; k++) T.cb('black', a + 0.1, 1.46 + k * 0.045, 0.398, a + w - 0.1, 1.475 + k * 0.045, 0.403); T.g(new THREE.BoxGeometry(0.02, 0.1, 0.03), metal, a + w - 0.07, 0.95, 0.41); } }
    T.b(metal, -W / 2, 0, 0.02, W / 2, 0.08, 0.38).b(metal, -W / 2 - 0.01, 1.72, 0.01, W / 2 + 0.01, 1.76, 0.41).solid(-W / 2, 0, 0, W / 2, 1.76, 0.4);
  };
  D.drawers = (x, z, ry, cols = 3, rows = 3) => {   // where the dead are kept: a wall of steel doors, one pulled out
    const w = 0.78, h = 0.64, T = at(x, 0, z, ry), W = cols * w, H = rows * h + 0.12, deep = 0.55;
    T.b(metal, -W / 2 - 0.06, 0, 0, W / 2 + 0.06, H + 0.06, deep, 2).solid(-W / 2 - 0.06, 0, 0, W / 2 + 0.06, H + 0.06, deep);
    for (let i = 0; i < cols; i++) for (let k = 0; k < rows; k++) {
      const a = -W / 2 + i * w + w / 2, b = 0.1 + k * h + h / 2, out = i === cols - 1 && k === 0;
      if (out) { T.cb('black', a - w / 2 + 0.05, b - h / 2 + 0.04, deep, a + w / 2 - 0.05, b + h / 2 - 0.04, deep + 0.004).cb('steel', a - 0.31, b - 0.16, deep, a + 0.31, b - 0.12, deep + 1.25).solid(a - 0.31, b - 0.16, deep, a + 0.31, b - 0.12, deep + 1.25); for (const s of [-1, 1]) T.cb('steel', a + s * 0.31 - 0.012, b - 0.12, deep, a + s * 0.31 + 0.012, b - 0.07, deep + 1.25); D.covered(T, a, b - 0.12, deep + 0.66); T.g(new THREE.BoxGeometry(0.68, 0.54, 0.03), metal, a - 0.36, b, deep + 0.34, Math.PI / 2 + 0.25); continue; }
      T.cb('steel', a - w / 2 + 0.03, b - h / 2 + 0.03, deep, a + w / 2 - 0.03, b + h / 2 - 0.03, deep + 0.035).g(new THREE.BoxGeometry(0.2, 0.035, 0.03), metal, a, b - 0.08, deep + 0.065).cb('cream', a - 0.09, b + 0.06, deep + 0.035, a + 0.09, b + 0.15, deep + 0.039); for (const s of [-1, 1]) T.g(cyl(0.018, 0.018, 0.12, 6), metal, a - w / 2 + 0.06, b + s * 0.18, deep + 0.04);
      if (r() < 0.4) for (let q = 0; q < 3; q++) { const px = a + (r() - 0.5) * 0.4, l = 0.06 + r() * 0.2; T.cb('wine', px, b - h / 2 + 0.03, deep + 0.0355, px + 0.012 + r() * 0.02, b - h / 2 + 0.03 + l, deep + 0.0375); }
    }
  };
  D.covered = (T, x, y, z) => {   // somebody under a sheet, along z; one arm out
    const g = new THREE.PlaneGeometry(0.6, 1.15, 14, 22).rotateX(-Math.PI / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getZ(i), hd = Math.max(0, 1 - Math.hypot(a / 0.15, (b + 0.36) / 0.17) ** 2) * 0.2, bd = Math.max(0, 1 - Math.hypot(a / 0.27, (b - 0.1) / 0.34) ** 2) * 0.21; p.setY(i, Math.max(0.018, Math.sqrt(hd * 0.2), Math.sqrt(bd * 0.21)) + 0.008 * Math.sin(a * 40 + b * 23)); }
    g.computeVertexNormals(); T.c(g, 'white', x, y, z); for (let i = 0; i < 4; i++) T.c(new THREE.SphereGeometry(0.03 + r() * 0.035, 7, 4).scale(1, 0.25, 1), 'wine', x + (r() - 0.5) * 0.2, y + 0.205, z + 0.02 + r() * 0.16);
    T.c(cyl(0.028, 0.036, 0.34, 7), 'navy', x + 0.29, y + 0.03, z + 0.1, 0, Math.PI / 2).c(ball(0.045, 7, 5), 'skin', x + 0.29, y + 0.03, z + 0.29);
  };
  D.gurney = (x, z, ry, body = true) => {
    const T = at(x, 0, z, ry); T.b(metal, -0.33, 0.44, -0.75, 0.33, 0.48, 0.75).cb('teal', -0.31, 0.48, -0.73, 0.31, 0.54, 0.73).b(metal, -0.28, 0.2, -0.6, 0.28, 0.22, 0.6).solid(-0.33, 0.44, -0.75, 0.33, 0.54, 0.75);
    for (const a of [-1, 1]) for (const b of [-1, 1]) T.g(cyl(0.016, 0.016, 0.38, 6), metal, a * 0.29, 0.27, b * 0.62).c(cyl(0.055, 0.055, 0.03, 10), 'black', a * 0.29, 0.056, b * 0.62, 0, 0, Math.PI / 2).solid(a * 0.29 - 0.03, 0, b * 0.62 - 0.03, a * 0.29 + 0.03, 0.44, b * 0.62 + 0.03);
    if (body) D.covered(T, 0, 0.54, 0); else { for (const o of [-0.4, 0, 0.42]) T.cb('brown', -0.32, 0.54, o - 0.03, 0.32, 0.548, o + 0.03).g(new THREE.BoxGeometry(0.06, 0.014, 0.08), metal, 0.1, 0.55, o); for (let i = 0; i < 6; i++) T.c(new THREE.CircleGeometry(0.05 + r() * 0.12, 10).rotateX(-Math.PI / 2), 'wine', (r() - 0.5) * 0.4, 0.5425 + i * 0.0006, (r() - 0.5) * 0.9); }
  };
  D.trolley = (x, z, ry) => {   // instruments on a tray
    const T = at(x, 0, z, ry); for (const y of [0.2, 0.5]) T.cb('steel', -0.3, y, -0.19, 0.3, y + 0.02, 0.19); for (const [a, b, c, d] of [[-0.3, -0.19, 0.3, -0.18], [-0.3, 0.18, 0.3, 0.19], [-0.3, -0.18, -0.29, 0.18], [0.29, -0.18, 0.3, 0.18]]) T.cb('steel', a, 0.52, b, c, 0.545, d);
    for (const a of [-1, 1]) for (const b of [-1, 1]) T.g(cyl(0.012, 0.012, 0.46, 6), metal, a * 0.28, 0.27, b * 0.17).c(cyl(0.035, 0.035, 0.02, 8), 'black', a * 0.28, 0.035, b * 0.17, 0, 0, Math.PI / 2);
    for (let i = 0; i < 6; i++) T.g(new THREE.BoxGeometry(0.012, 0.006, 0.17), metal, -0.23 + i * 0.055, 0.525, 0.02 + (r() - 0.5) * 0.03, (r() - 0.5) * 0.4).c(new THREE.BoxGeometry(0.014, 0.01, 0.07), i % 2 ? 'black' : 'steel', -0.23 + i * 0.055, 0.527, 0.08);
    T.c(cyl(0.075, 0.05, 0.05, 10), 'steel', 0.19, 0.545, 0).c(ball(0.045, 7, 5), 'flesh', 0.19, 0.58, 0).solid(-0.3, 0.2, -0.19, 0.3, 0.545, 0.19); D.things(T, -0.26, 0.24, 0.22, 0, 'bottles');
  };
  D.cage = (x, z, ry, y = 0, tenant = true) => {   // for one ape; its door stands open
    const w = 0.5, h = 0.92, T = at(x, y, z, ry); T.b(metal, -w, 0, -w, w, 0.05, w).b(metal, -w, h, -w, w, h + 0.04, w).solid(-w, 0, -w, w, 0.05, w).solid(-w, h, -w, w, h + 0.04, w);
    const bar = cyl(0.012, 0.012, h - 0.05, 5), bars = (a, b) => T.g(bar, metal, a, (h + 0.05) / 2, b);
    for (let i = 0; i <= 8; i++) { const o = -w + 0.02 + i * (2 * w - 0.04) / 8; bars(o, -w + 0.02); bars(-w + 0.02, o); bars(w - 0.02, o); if (i < 3) bars(o, w - 0.02); }
    for (const s of [-1, 1]) T.solid(s < 0 ? -w : w - 0.04, 0.05, -w, s < 0 ? -w + 0.04 : w, h, w); T.solid(-w, 0.05, -w, w, h, -w + 0.04).solid(-w, 0.05, w - 0.04, -w + 0.28, h, w);
    const open = at(x + Math.sin(ry) * w + Math.cos(ry) * (w - 0.02), y, z + Math.cos(ry) * w - Math.sin(ry) * (w - 0.02), ry - 1.2 - Math.PI / 2 + 0.9);
    for (let i = 0; i < 6; i++) open.g(bar, metal, 0.02 + i * 0.13, (h + 0.05) / 2, 0); for (const q of [0.09, h / 2, h - 0.05]) open.g(new THREE.BoxGeometry(0.7, 0.025, 0.02), metal, 0.34, q, 0);
    for (let i = 0; i < 14; i++) T.c(new THREE.BoxGeometry(0.2, 0.006, 0.012), 'tan', (r() - 0.5) * 0.8, 0.058 + i * 0.0008, (r() - 0.5) * 0.8, r() * 3); T.c(cyl(0.08, 0.06, 0.05, 10), 'steel', 0.28, 0.075, 0.25);
    if (tenant) { D.skull(T, -0.2, 0.13, -0.18, 0.5); for (let i = 0; i < 6; i++) T.g(once('bo', () => new THREE.CapsuleGeometry(0.018, 0.2, 2, 5)), bone, (r() - 0.6) * 0.5, 0.075, (r() - 0.6) * 0.5, r() * 6, Math.PI / 2); }
  };
  D.gas = (x, z, ry, colors = ['green', 'red', 'steel']) => { const T = at(x, 0, z, ry); colors.forEach((c, i) => { const o = (i - (colors.length - 1) / 2) * 0.27; T.c(cyl(0.11, 0.11, 1.0, 12), c, o, 0.5, 0.14).c(ball(0.11, 12, 6), c, o, 1.0, 0.14).g(cyl(0.03, 0.03, 0.12, 6), metal, o, 1.15, 0.14).g(ring(0.04, 0.01, 4, 8), metal, o, 1.2, 0.14, 0, Math.PI / 2).round(o, 0.14, 0.11, 0, 1.1); }); const w = colors.length * 0.135 + 0.02; T.b(metal, -w, 0.68, 0.24, w, 0.72, 0.262).b(metal, -w, 0.68, 0, -w + 0.02, 0.72, 0.26).b(metal, w - 0.02, 0.68, 0, w, 0.72, 0.26); };
  D.pallet = (x, z, ry, load = 0) => { const T = at(x, 0, z, ry); for (const o of [-0.42, 0, 0.42]) T.b(wood, -0.5, 0, o - 0.05, 0.5, 0.08, o + 0.05); for (let i = 0; i < 6; i++) T.b(wood, -0.5 + i * 0.175, 0.08, -0.5, -0.5 + i * 0.175 + 0.125, 0.105, 0.5); T.solid(-0.5, 0, -0.5, 0.5, 0.105, 0.5); if (load) for (let i = 0; i < load; i++) D.sack(x + ((i % 2) - 0.5) * 0.5, z + ((i / 2 | 0) % 2 - 0.5) * 0.5, 0.105 + (i > 3 ? 0.3 : 0), 0.95, i % 3 ? 'tan' : 'cream'); };
  D.bench = (x, z, ry, w = 1.6) => { const T = at(x, 0, z, ry).b(wood, -w / 2, 0.24, -0.2, w / 2, 0.3, 0.2).solid(-w / 2, 0.24, -0.2, w / 2, 0.3, 0.2); for (const s of [-1, 1]) T.b(dark, s * (w / 2 - 0.2) - 0.05, 0, -0.17, s * (w / 2 - 0.2) + 0.05, 0.24, 0.17).solid(s * (w / 2 - 0.2) - 0.05, 0, -0.17, s * (w / 2 - 0.2) + 0.05, 0.24, 0.17); };
  D.stool = (x, z) => { at(x, 0, z, r() * 6).g(cyl(0.19, 0.2, 0.26, 11), dark, 0, 0.13, 0).g(cyl(0.18, 0.18, 0.02, 11), wood, 0, 0.27, 0); at(x, 0, z).round(0, 0, 0.19, 0, 0.28); };
  D.table = (x, z, R = 0.6, on = 'cards') => {   // a slice of a tree on its stump
    const T = at(x, 0, z).g(cyl(R, R * 0.96, 0.08, 20), wood, 0, 0.4, 0).g(cyl(R * 0.34, R * 0.46, 0.36, 11), dark, 0, 0.18, 0).round(0, 0, R, 0.36, 0.44).round(0, 0, R * 0.36, 0, 0.36);
    if (on === 'cards') { for (let i = 0; i < 12; i++) { const a = r() * 6.3, d = 0.12 + r() * (R - 0.24); T.c(new THREE.BoxGeometry(0.06, 0.003, 0.09), i % 3 ? 'cream' : 'red', Math.cos(a) * d, 0.443 + i * 0.0015, Math.sin(a) * d, r() * 6); } for (const [a, c] of [[0.6, 'amber'], [2.9, 'brown'], [4.7, 'amber']]) T.c(cyl(0.04, 0.035, 0.09, 9), 'brown', Math.cos(a) * R * 0.72, 0.485, Math.sin(a) * R * 0.72).c(cyl(0.034, 0.034, 0.006, 9), c, Math.cos(a) * R * 0.72, 0.53, Math.sin(a) * R * 0.72).c(ring(0.022, 0.006, 4, 8), 'brown', Math.cos(a) * R * 0.72 + 0.05, 0.485, Math.sin(a) * R * 0.72); }
    D.fruit(T, 0, 0.44, 0);
    return T;
  };
  D.fruit = (T, x, y, z) => { T.c(cyl(0.15, 0.08, 0.07, 12, true), 'brown', x, y + 0.035, z).c(cyl(0.085, 0.085, 0.008, 10), 'brown', x, y + 0.006, z); for (let i = 0; i < 4; i++) T.c(ring(0.1, 0.02, 6, 9, 1.9), 'yellow', x - 0.03 + i * 0.022, y + 0.02 + i * 0.006, z - 0.035 + i * 0.025, 0.25 * i, -0.3, 0.6); for (const [a, b, c] of [[-0.07, 0.04, 'red'], [0.06, -0.06, 'orange'], [0.075, 0.05, 'red']]) T.c(ball(0.038, 8, 6), c, x + a, y + 0.075, z + b); };
  const RUG = { wine: '#5e1a22', gold: '#b5852c', navy: '#26324a', teal: '#23675f', cream: '#cdbb8c', red: '#7a2a22' };
  D.rug = (x, z, ry, w, d, a = 'wine', b = 'gold', y = 0) => {   // woven (look/handmade.js), its fringe at both ends
    const T = at(x, y, z, ry), m = rugMats[a + b] ??= whole(surface.mat(0xffffff, null, { shine: 0, bump: 0.6, grain: 5, grainAmt: 0.5, foot: 0 }, { map: runnerPicture(RUG[a], RUG[b]), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    T.g(runnerShape(w, d, w * 31 + d * 7), m);
    for (let o = -w / 2 + 0.02; o < w / 2; o += 0.045) for (const s of [-1, 1]) T.c(new THREE.BoxGeometry(0.014, 0.004, 0.06 + r() * 0.05), 'cream', o + (r() - 0.5) * 0.02, 0.006, s * (d / 2 + 0.03), (r() - 0.5) * 0.7);
  };
  D.candelabra = (x, z, flames, h = 1.1) => {
    const T = at(x, 0, z).g(cyl(0.05, 0.17, 0.06, 10), metal, 0, 0.03, 0).g(cyl(0.018, 0.024, h, 7), metal, 0, h / 2, 0).solid(-0.05, 0, -0.05, 0.05, h, 0.05); for (const o of [-0.2, 0, 0.2]) { const y = h + (o ? 0 : 0.08); if (o) T.g(ring(0.1, 0.012, 4, 8, Math.PI), metal, o / 2, h - 0.0, 0, 0, 0, Math.PI); T.g(cyl(0.045, 0.02, 0.03, 8), metal, o, y + 0.01, 0).c(cyl(0.021, 0.023, 0.13, 7), 'cream', o, y + 0.09, 0); flames?.push({ x: x + o, y: y + 0.2, z, s: 0.085, candle: true }); }
  };
  D.tyre = (x, z, ry, top, y = 0.75) => {   // a swing on a rope: you can climb through it
    const T = at(x, y, z, ry), R = 0.36, t = 0.13; T.c(once('ty', () => new THREE.TorusGeometry(R, t, 9, 22)), 'black'); for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2; T.c(new THREE.BoxGeometry(0.035, 0.045, 0.15), 'black', Math.cos(a) * (R + t), Math.sin(a) * (R + t), 0, 0, 0, a); }
    T.c(cyl(0.02, 0.02, top - y - R - t + 0.24, 6), 'tan', 0, (top - y + R + t - 0.24) / 2, 0).c(ring(t + 0.02, 0.02, 5, 12), 'tan', 0, R, 0, Math.PI / 2);
    for (const s of [-1, 1]) T.solid(-0.3, s > 0 ? R - 0.08 : -R - 0.1, -0.11, 0.3, s > 0 ? R + 0.1 : -R + 0.08, 0.11).solid(s > 0 ? R - 0.08 : -R - 0.1, -0.26, -0.11, s > 0 ? R + 0.1 : -R + 0.08, 0.26, 0.11);
    T.solid(-0.02, R + t, -0.02, 0.02, top - y, 0.02);
  };
  D.urn = (x, z, y = 0, s = 1, color = null, broken = false) => {
    const g = once(`ur${s}${broken}`, () => { const pts = [[0.1, 0], [0.12, 0.03], [0.2, 0.18], [0.23, 0.32], [0.18, 0.46], [0.1, 0.54], [0.1, 0.6], [0.14, 0.64]].slice(0, broken ? 5 : 8).map(([a, b]) => new THREE.Vector2(a * s, b * s)), q = new THREE.LatheGeometry(pts, 10); if (broken) { const p = q.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.45 * s) p.setY(i, p.getY(i) - s * 0.09 * (0.5 + 0.5 * Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 5))); q.computeVertexNormals(); } return q; });
    const T = at(x, y, z, r() * 6); T.c(g, color ?? pick(['orange', 'tan', 'brown'])); if (!broken) T.c(ring(0.215 * s, 0.008 * s, 3, 10), 'black', 0, 0.38 * s, 0, 0, Math.PI / 2).c(ring(0.21 * s, 0.008 * s, 3, 10), 'cream', 0, 0.24 * s, 0, 0, Math.PI / 2); at(x, y, z).solid(-0.15 * s, 0, -0.15 * s, 0.15 * s, (broken ? 0.4 : 0.6) * s, 0.15 * s);
  };
  D.mushrooms = (x, z, n = 6, y = 0, glow = true, spread = 0.5) => { const T = at(x, y, z); for (let i = 0; i < n; i++) { const a = r() * 6.3, d = r() ** 0.7 * spread, s = 0.5 + r(), px = Math.cos(a) * d, pz = Math.sin(a) * d, h = 0.09 * s; T.c(cyl(0.012, 0.019, 0.1, 5, true), 'cream', px, h - 0.05 + 0.012, pz, 0, (r() - 0.5) * 0.3); (glow ? T.l : T.c)(once(`mu${s > 1}`, () => new THREE.SphereGeometry(s > 1 ? 0.062 : 0.042, 7, 3, 0, 7, 0, 1.6)), glow ? 'shroom' : 'flesh', px, h, pz, 0, (r() - 0.5) * 0.4); } };
  D.crow = (x, y, z, ry) => { const T = at(x, y, z, ry); T.c(once('cb', () => new THREE.SphereGeometry(0.08, 8, 6).scale(0.8, 0.85, 1.4)), 'black', 0, 0.1, 0, 0, -0.35).c(ball(0.048, 8, 6), 'black', 0, 0.185, 0.085).c(once('ck', () => new THREE.ConeGeometry(0.016, 0.07, 5)), 'grey', 0, 0.18, 0.15, 0, Math.PI / 2).c(new THREE.BoxGeometry(0.07, 0.012, 0.16), 'black', 0, 0.06, -0.16, 0, -0.2); for (const s of [-1, 1]) T.l(ball(0.008, 5, 4), 'lampRed', s * 0.035, 0.195, 0.115).c(cyl(0.005, 0.005, 0.06, 4), 'grey', s * 0.025, 0.025, 0); };
  D.coffin = (x, z, ry, open = false, y = 0) => {
    const s = new THREE.Shape(); [[-0.22, -0.8], [0.22, -0.8], [0.34, 0.35], [0.2, 0.8], [-0.2, 0.8], [-0.34, 0.35]].forEach(([a, b], i) => (i ? s.lineTo(a, b) : s.moveTo(a, b)));
    const g = (d) => uvWorld(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).rotateX(-Math.PI / 2), 1), T = at(x, y, z, ry).g(g(0.34), dark); if (open) T.c(new THREE.ShapeGeometry(s).scale(0.88, 0.94, 1).rotateX(-Math.PI / 2), 'black', 0, 0.342, 0).g(g(0.05), wood, 0.44, 0.02, 0.06, 0.1, 0, 0.0); else T.g(g(0.05), wood, 0, 0.342, 0).g(new THREE.BoxGeometry(0.05, 0.012, 0.6), metal, 0, 0.398, 0).g(new THREE.BoxGeometry(0.26, 0.012, 0.05), metal, 0, 0.398, -0.12); T.solid(-0.22, 0, -0.78, 0.22, open ? 0.34 : 0.39, 0.78);
    if (open) D.skull(T, 0, 0.4, -0.45, 0.2);
  };
  D.scarecrow = (x, z, ry) => { const T = at(x, 0, z, ry).g(cyl(0.035, 0.045, 1.9, 6), dark, 0, 0.95, 0).g(cyl(0.028, 0.03, 1.4, 6), dark, 0, 1.35, 0, 0, 0, Math.PI / 2 + 0.06).c(cyl(0.17, 0.27, 0.66, 9), 'moss', 0, 1.1, 0).c(cyl(0.07, 0.09, 0.5, 7), 'moss', -0.38, 1.36, 0, 0, 0, Math.PI / 2).c(cyl(0.09, 0.07, 0.5, 7), 'moss', 0.38, 1.32, 0, 0, 0, Math.PI / 2 + 0.1).c(ball(0.16, 10, 8), 'tan', 0, 1.64, 0.02).c(cyl(0.3, 0.3, 0.02, 12), 'brown', 0, 1.74, 0, 0, 0, 0.1).c(cyl(0.1, 0.17, 0.2, 10), 'brown', 0.01, 1.84, 0, 0, 0, 0.1).solid(-0.05, 0, -0.05, 0.05, 1.9, 0.05); for (const s of [-1, 1]) T.l(ball(0.02, 6, 5), 'lampRed', s * 0.055, 1.67, 0.165); for (let i = -3; i <= 3; i++) T.cb('black', i * 0.024 - 0.004, 1.55 - Math.abs(i) * -0.005, 0.16 - i * i * 0.004, i * 0.024 + 0.004, 1.59 + Math.abs(i) * 0.005, 0.168 - i * i * 0.004); for (let i = 0; i < 16; i++) { const s = i % 2 ? 1 : -1; T.c(cyl(0.004, 0.006, 0.2, 3), 'tan', s * 0.68, 1.34 - s * 0.04 + (r() - 0.5) * 0.08, (r() - 0.5) * 0.08, 0, (r() - 0.5) * 0.8, s * (1.57 + (r() - 0.5) * 0.7)); } };
  return D;
}
