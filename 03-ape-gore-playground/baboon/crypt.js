// Bonegrin mode's second map, THE SUNKEN CRYPT: Gravetail's home. A burial church under the ground that the water got
// into: a nave with a black pool in the middle and a statue standing in it, two rows of columns with arches, galleries
// along the walls over shelves of the dead, a bridge across, two ossuaries and the altar in a red light at the far
// end. No sky: candles, and the moon through a grate over the pool.
// It is the same kind of thing as map.js (Bonegrin's forest) and gives back the same, with the spawn, the wheel, the
// board, the scanner's table and the den in the same places, so game.js can swap one for the other.
import * as THREE from 'three';
import { createBuilder, seeded, canvas, scatterBones, splat, clothGeo, skullGeo, boneGeo } from '../arena/build.js';
import { createSurface } from '../look/surface.js';
import { dressCrypt } from './decor.js';
import { TEX } from '../look/textures.js';
import { createAir, createBeams } from '../look/fx.js';
import { uvWorld } from '../lobby/lobby.js';
import { boulder, safeRing, placePiles, placeStatues } from './map.js';

const X = 20, Z0 = -28, Z1 = 27, H = 7;                  // the inside: x -X..X, z Z0..Z1, H high
const POOL = { x: 4.6, z0: -7.5, z1: 7.5, bed: -0.55, water: -0.13 };
const COL = { x: 7.2, zs: [-17, -11.6, -6.2, -0.8, 4.6, 10], r: 0.46 };
const GAL = { x: 15.6, z0: -19.7, z1: 9, y: 2.9, t: 0.4 };   // the galleries: from x to the wall, their top, how thick
const DEN_Z = -20;                                        // the wall between the nave and the altar
const SKY = [[0, 0, 1.5], [14, 21.5, 0.9]];               // grates in the roof: x, z, radius

// what the wet floor mirrors: the grates and the candlelight, from below, between dark ribs
function roofPicture(candles) {
  const S = 20, w = X * 2, d = Z1 - Z0;
  const texture = canvas(w * S, d * S, (x, cw, ch) => {
    x.fillStyle = '#0a0d0e'; x.fillRect(0, 0, cw, ch);
    x.setTransform(S, 0, 0, S, X * S, -Z0 * S);
    const glow = (cx, cz, r, c, a) => { const g = x.createRadialGradient(cx, cz, 0.05, cx, cz, r); g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(0.35, `rgba(${c},${a * 0.3})`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(cx - r, cz - r, 2 * r, 2 * r); };
    for (const [cx, , cz] of candles) glow(cx, cz, 1.3, '255,170,80', 0.3);
    glow(0, -25, 5, '255,50,20', 0.5);
    for (const [cx, cz, r] of SKY) { glow(cx, cz, r * 2.6, '150,190,230', 0.6); x.fillStyle = '#cfe4f4'; x.beginPath(); x.arc(cx, cz, r, 0, 7); x.fill(); }
    x.fillStyle = '#040505'; for (const z of COL.zs) x.fillRect(-X, z - 0.25, w, 0.5);
  });
  texture.flipY = false;   // (v runs with z)
  return { texture, x0: -X, z0: Z0, w, d, y: H };
}

export function buildCrypt(scene) {
  const rnd = seeded(20261223), V = (x, y, z) => new THREE.Vector3(x, y, z);
  // clusters of candles: [x, y (what they stand on), z, how many, spread]
  const CANDLES = [
    [-6.0, 0, 25.4, 4, 0.5], [6.0, 0, 25.4, 4, 0.5], [-8.1, 0, 13.4, 3, 0.35], [8.1, 0, 13.4, 3, 0.35],
    [-5.9, 0, 3.0, 3, 0.4], [5.9, 0, -3.4, 3, 0.4], [-14.9, 0, -9.0, 4, 0.5], [14.9, 0, 2.2, 4, 0.5], [-18.4, GAL.y, -3.0, 3, 0.4], [18.4, GAL.y, -13.0, 3, 0.4],
    [-2.5, 0.3, -26.1, 6, 0.5], [2.5, 0.3, -26.1, 6, 0.5], [-12, 0, -26.9, 4, 0.5], [12, 0, -26.9, 4, 0.5], [-14.2, 0, 24.8, 4, 0.5],
  ];
  const surface = createSurface({ box: [-X - 0.8, -0.8, Z0 - 0.8, X + 0.8, H + 0.4, Z1 + 0.8], cell: 0.4, foot: { color: 0x161c16, height: 0.8, amount: 0.8 }, lamps: roofPicture(CANDLES) });
  const B = createBuilder(scene, 'CryptMap', surface);
  const { put, box, box2, collide, round, shade, place } = B, mat = surface.mat;
  const flat = (c, o) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false, ...o });
  const M = {
    floor: mat(0x8d9490, TEX.flags(), { shine: 0.55, hard: 40, stain: 0.6, grain: 0.7, grainAmt: 0.25, foot: 0, wet: 1, late: 2 }),
    wall: mat(0x848880, TEX.stone(), { shine: 0.22, hard: 22, stain: 0.75, late: 1 }),
    stone: mat(0x9a9a90, TEX.stone(), { shine: 0.25, hard: 22, stain: 0.6, top: 0.25 }),
    pale: mat(0xaaa798, null, { shine: 0.3, hard: 24, bump: 0.55, grain: 1.2, grainAmt: 0.6, stain: 0.7, top: 0.35 }),
    roof: mat(0x565a58, TEX.stone(), { shine: 0, stain: 0.7, foot: 0, late: 1 }),
    rock: mat(0x767872, TEX.cliff(), { shine: 0.3, hard: 16, stain: 0.6 }),
    wood: mat(0x7c6650, TEX.planks(), { stain: 0.6, top: 0.3 }),
    metal: mat(0x3a3a3e, null, { shine: 0.7, hard: 24, bump: 0.4, grain: 2.2, stain: 0.6 }),
    bone: mat(0xcfc6b0, null, { shine: 0.25, bump: 0.3, grain: 2.2, foot: 0.4 }),
    shroud: mat(0xa09880, null, { bump: 0.9, grain: 2.6, grainAmt: 0.7, stain: 0.8, foot: 0.4 }),
    cloth: mat(0x6e1614, null, { bump: 0.6, grain: 1.8, grainAmt: 0.7, stain: 0.7, foot: 0 }, { side: THREE.DoubleSide }),
    wax: mat(0xd8c89c, null, { shine: 0.5, hard: 30, bump: 0.2, foot: 0 }),
    dark: flat(0x040505), sky: flat(0xbcd6ec),
    water: mat(0x0d1b19, null, { shine: 1.7, hard: 90, bump: 0.1, grain: 0.3, grainAmt: 0.1, stain: 0.1, foot: 0, wet: 1 }, { transparent: true, opacity: 0.86 }),
    web: new THREE.MeshBasicMaterial({ color: 0x8a9290, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, map: webPicture() }),
  };

  // a skull that looks along +z turned by ry: sockets, a nose hole, teeth
  const socket = new THREE.OctahedronGeometry(0.026, 0), teeth = new THREE.BoxGeometry(0.075, 0.045, 0.05);
  function skull(x, y, z, ry = 0, s = 1) {
    const c = Math.cos(ry), n = Math.sin(ry), at = (lx, ly, lz) => [x + (lx * c + lz * n) * s, y + ly * s, z + (-lx * n + lz * c) * s];
    put(skullGeo, M.bone, x, y, z, ry, 0, 0, s); put(teeth, M.bone, ...at(0, -0.07, 0.062), ry, 0, 0, s);
    for (const e of [-0.034, 0.034]) put(socket, M.dark, ...at(e, 0.004, 0.088), ry, 0, 0, s);
    put(socket, M.dark, ...at(0, -0.034, 0.098), ry, 0, 0, s * 0.45);
  }

  // ---- the shell ----
  const T = 0.6, P = POOL;
  box2(-X - T, -1, Z0 - T, -P.x, 0, Z1 + T, M.floor, true, 4); box2(P.x, -1, Z0 - T, X + T, 0, Z1 + T, M.floor, true, 4);
  box2(-P.x, -1, Z0 - T, P.x, 0, P.z0, M.floor, true, 4); box2(-P.x, -1, P.z1, P.x, 0, Z1 + T, M.floor, true, 4);
  box2(-P.x - 0.02, -1.3, P.z0 - 0.02, P.x + 0.02, P.bed, P.z1 + 0.02, M.floor, true, 4);
  put(new THREE.PlaneGeometry(P.x * 2, P.z1 - P.z0).rotateX(-Math.PI / 2), M.water, 0, P.water, (P.z0 + P.z1) / 2);
  box2(-X - T, H, Z0 - T, X + T, H + 0.4, Z1 + T, M.roof, true, 3);
  const wall = (x0, z0, x1, z1, y0 = 0, y1 = H) => box2(x0, y0, z0, x1, y1, z1, M.wall, true, 2.4);
  wall(-X - T, Z0 - T, X + T, Z0); wall(-X - T, Z1, X + T, Z1 + T); wall(-X - T, Z0, -X, Z1); wall(X, Z0, X + T, Z1);
  for (const [x, z, r] of SKY) {   // a round grate, the moon behind it
    put(new THREE.CircleGeometry(r, 20).rotateX(Math.PI / 2), M.sky, x, H - 0.03, z);
    put(new THREE.TorusGeometry(r + 0.08, 0.13, 6, 20).rotateX(Math.PI / 2), M.pale, x, H - 0.06, z);
    for (let i = -2; i <= 2; i++) { const o = i * r * 0.36, l = 2 * Math.sqrt(r * r - o * o); box(x + o, H - 0.09, z, 0.07, 0.07, l, M.metal, false); box(x, H - 0.1, z + o, l, 0.05, 0.05, M.metal, false); }
  }

  // ---- columns and arches ----
  // a flat piece of wall with a round-topped opening: `span` wide between its feet, from y0 (where the arch starts) up to y1
  function archGeo(span, y0, rise, y1, thick) {
    const s = new THREE.Shape(), h = span / 2;
    s.moveTo(-h, y1); s.lineTo(-h, y0);
    for (let i = 1; i < 14; i++) { const a = Math.PI * (1 - i / 14); s.lineTo(Math.cos(a) * h, y0 + Math.sin(a) * rise); }
    s.lineTo(h, y0); s.lineTo(h, y1);
    return uvWorld(new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }).translate(0, 0, -thick / 2), 2.4);
  }
  // along: the opening's width runs along x (or z). Its boxes stay inside the stone
  function arch(cx, cz, span, y0, rise, y1, thick, along = 'x', m = M.stone) {
    put(archGeo(span, y0, rise, y1, thick), m, cx, 0, cz, along === 'x' ? 0 : Math.PI / 2);
    const h = span / 2, c = (a, b, ya) => (along === 'x' ? collide(cx + a, ya, cz - thick / 2, cx + b, y1, cz + thick / 2) : collide(cx - thick / 2, ya, cz + a, cx + thick / 2, y1, cz + b));
    const steps = [0, 0.15, 0.5];
    for (let i = 0; i < 2; i++) for (const s of [-1, 1]) { const a = s * h * (1 - steps[i]), b = s * h * (1 - steps[i + 1]); c(Math.min(a, b), Math.max(a, b), y0 + rise * Math.sqrt(1 - (1 - steps[i + 1]) ** 2)); }
    c(-h * 0.5, h * 0.5, y0 + rise);
  }
  const shaft = new THREE.CylinderGeometry(COL.r * 0.94, COL.r, 3.3, 12), ringG = new THREE.TorusGeometry(COL.r, 0.07, 6, 16).rotateX(Math.PI / 2);
  for (const sx of [-1, 1]) {
    const x = sx * COL.x;
    COL.zs.forEach((z, i) => {
      box(x, 0.2, z, 1.24, 0.4, 1.24, M.stone); shade(x, z, 1.3, 1.3);
      put(shaft, M.pale, x, 2.05, z); put(ringG, M.pale, x, 0.44, z); put(ringG, M.pale, x, 3.62, z);
      round(x, z, COL.r, 0.4, 3.7);
      box(x, 3.95, z, 1.1, 0.5, 1.1, M.stone);                              // the capital
      box2(x - 0.35, 4.2, z - 0.45, x + 0.35, H, z + 0.45, M.stone);        // and what it carries
      const next = COL.zs[i + 1];
      if (next !== undefined) arch(x, (z + next) / 2, next - z - 0.9, 4.2, 2.1, H, 0.62, 'z');
    });
    box2(x - 0.31, 4.2, DEN_Z + 0.3, x + 0.31, H, COL.zs[0] - 0.45, M.stone); // into the altar's wall
  }
  for (const z of COL.zs) arch(0, z, COL.x * 2 - 0.7, 4.7, 1.75, H, 0.44);       // ribs over the nave
  for (const sx of [-1, 1]) for (const z of COL.zs) arch(sx * (COL.x + 0.35 + (X - COL.x - 0.35) / 2), z, X - COL.x - 0.35, 4.9, 1.6, H, 0.4);

  // ---- the galleries, the shelves of the dead under them ----
  const g0 = GAL.y - GAL.t, bays = [[-19.5, -16.0], [-15.0, -8.2], [-7.2, -0.4], [0.6, 7.4]];
  for (const sx of [-1, 1]) {
    const at = (a, b) => (sx > 0 ? [a, b] : [-b, -a]);
    const slab = (a, y0, z0, b, y1, z1, m, solid = true, tile) => { const [l, r] = at(a, b); box2(l, y0, z0, r, y1, z1, m, solid, tile); };
    slab(GAL.x, g0, GAL.z0, X, GAL.y, GAL.z1, M.floor, true, 4);
    slab(GAL.x - 0.12, g0 - 0.05, GAL.z0, GAL.x + 0.16, GAL.y + 0.09, GAL.z1 + 0.04, M.pale, true);   // its lip
    for (const z of [-15.5, -7.7, 0.1, 8.5]) { slab(GAL.x + 0.02, 0, z - 0.35, GAL.x + 0.72, g0 - 0.05, z + 0.35, M.stone); shade(sx * (GAL.x + 0.37), z, 0.7, 0.7); }
    // a low wall along the edge, broken where you can drop off or climb up
    for (const [a, b] of [[-19.6, -13.2], [-6.4, -2.6], [2.4, 8.2]]) { slab(GAL.x - 0.02, GAL.y + 0.09, a, GAL.x + 0.12 + 0.12, GAL.y + 0.55, b, M.stone); slab(GAL.x - 0.08, GAL.y + 0.55, a - 0.06, GAL.x + 0.3, GAL.y + 0.66, b + 0.06, M.pale); }
    B.stairs(sx * 17.9, GAL.z1 + 4.2, 'z-', 7, 0.6, 2.6, GAL.y * 7 / 8, M.stone);
    // blocks up onto it from the nave side
    box(sx * 14.7, 0.5, -11.7, 1.3, 1.0, 1.4, M.stone); box(sx * 14.72, 1.45, -12.6, 1.2, 0.9 + 1.0, 1.0, M.stone); shade(sx * 14.7, -12, 1.3, 2.2);
    // the shelves: three high, a stone every couple of metres, wrapped bodies on some and room to hide in the others
    const deep = X - 1.05;
    for (const [z0, z1] of bays) {
      const n = z1 - z0 > 4 ? 3 : 2;
      for (const y of [0.0, 0.78, 1.56, 2.3]) slab(deep, y, z0, X, y + 0.16, z1, M.stone);
      for (let i = 0; i < n; i++) { const z = z0 + (z1 - z0 - 0.3) * i / (n - 1); slab(deep - 0.05, 0, z, X, 2.44, z + 0.3, M.pale); }
      for (let i = 0; i < n - 1; i++) for (let k = 0; k < 3; k++) {
        const w = (z1 - z0 - 0.3) / (n - 1), z = z0 + 0.3 + w * i + (w - 0.3) / 2, y = 0.16 + k * 0.78, r = rnd();
        if (r < 0.5) wrapped(sx * (X - 0.48), y, z, Math.min(2.0, w - 0.7));
        else if (r < 0.75) for (let q = 0; q < 6; q++) skull(sx * (X - 0.72 + rnd() * 0.2), y + 0.09, z + (q - 2.5) * 0.27 + rnd() * 0.08, -sx * Math.PI / 2 + (rnd() - 0.5) * 0.9);
      }
    }
    // up on the gallery: arched niches with a skull and a candle's soot
    for (let i = 0; i < 6; i++) {
      const z = -17.4 + i * 4.8;
      put(archGeo(1.1, 0.9, 0.5, 1.7, 0.16), M.pale, sx * (X - 0.08), GAL.y + 0.35, z, Math.PI / 2);
      for (const s of [-1, 1]) box(sx * (X - 0.08), GAL.y + 0.8, z + s * 0.62, 0.18, 1.0, 0.16, M.pale, false);
      put(new THREE.PlaneGeometry(1.1, 1.4), M.dark, sx * (X - 0.01), GAL.y + 0.98, z, -sx * Math.PI / 2);
      box(sx * (X - 0.12), GAL.y + 0.28, z, 0.26, 0.1, 1.5, M.pale, false);
      skull(sx * (X - 0.15), GAL.y + 0.45, z, -sx * Math.PI / 2, 1.25);
    }
  }
  // a body wound in cloth, lying along z
  function wrapped(x, y, z, len) {
    put(new THREE.CapsuleGeometry(0.19, len - 0.75, 3, 8), M.shroud, x, y + 0.17, z - 0.1, 0, Math.PI / 2, 0, 1.15, 1, 0.85);
    put(new THREE.SphereGeometry(0.15, 9, 7), M.shroud, x, y + 0.16, z + len / 2 - 0.2, 0, 0, 0, 0.9, 0.9, 1.15);
    for (let i = 0; i < 4; i++) put(new THREE.TorusGeometry(0.2, 0.014, 4, 9), M.cloth, x, y + 0.17, z - len / 2 + 0.35 + i * (len - 0.95) / 3, 0, 0, 0, 1.13, 0.86, 1);
    collide(x - 0.2, y, z - len / 2 + 0.05, x + 0.2, y + 0.3, z + len / 2 - 0.05);
  }
  // the bridge between the galleries
  box2(-GAL.x + 0.12, g0, -9.65, GAL.x - 0.12, GAL.y - 0.02, -8.15, M.stone); shade(0, -8.9, 30, 1.5);
  for (const x of [-10.6, -3.6, 3.6, 10.6]) { box2(x - 0.35, 0, -9.35, x + 0.35, g0, -8.45, M.stone); shade(x, -8.9, 0.8, 1); }
  for (const x of [-7.1, 0, 7.1]) for (const z of [-9.58, -8.22]) { box(x, GAL.y + 0.2, z, 3.2, 0.44, 0.13, M.stone); box(x, GAL.y + 0.46, z, 3.3, 0.09, 0.2, M.pale, false); }

  // ---- the pool: a statue on its island, stepping stones to it ----
  box2(-1.7, P.bed, -1.7, 1.7, 0.02, 1.7, M.stone); box2(-1.4, 0.02, -1.4, 1.4, 0.34, 1.4, M.pale);
  for (const [x, z, s] of [[-2.6, 0.5, 0.75], [-3.7, 1.3, 0.8], [2.7, -0.6, 0.8], [3.8, 0.3, 0.7], [0.4, 3.1, 0.85], [-0.3, 4.7, 0.75], [0.3, 6.3, 0.8], [-0.5, -3.2, 0.8], [0.4, -4.9, 0.75], [-0.1, -6.5, 0.8]]) box2(x - s / 2, P.bed, z - s / 2, x + s / 2, 0.03, z + s / 2, M.stone);
  for (const [x0, z0, x1, z1] of [[-P.x - 0.3, P.z0 - 0.3, P.x + 0.3, P.z0], [-P.x - 0.3, P.z1, P.x + 0.3, P.z1 + 0.3], [-P.x - 0.3, P.z0, -P.x, P.z1], [P.x, P.z0, P.x + 0.3, P.z1]]) box2(x0, -0.4, z0, x1, 0.09, z1, M.pale);   // its rim

  // ---- the altar's wall: a great arch in the middle, a doorway to the ossuary each side ----
  const w0 = DEN_Z - 0.3, w1 = DEN_Z + 0.3;
  arch(0, DEN_Z, 9, 2.6, 3.2, H, 0.6, 'x');
  for (const s of [-1, 1]) {
    const f = (a, b, y0, y1, m = M.wall) => { const [l, r] = s > 0 ? [a, b] : [-b, -a]; box2(l, y0, w0, r, y1, w1, m, true, 2.4); };
    f(4.5, 10.6, 0, H); f(13.2, X, 0, H); f(10.6, 13.2, 3.7, H); arch(s * 11.9, DEN_Z, 2.6, 2.0, 1.2, 3.7, 0.6, 'x', M.pale);
    for (const x of [10.45, 13.35]) box(s * x, 1.0, DEN_Z, 0.36, 2.0, 0.74, M.pale);
    box(s * 4.62, 1.3, DEN_Z, 0.5, 2.6, 0.8, M.pale);
    // between the altar and the ossuary
    const v = (z0, z1, y0) => box2(s * 6.6 - 0.3, y0, z0, s * 6.6 + 0.3, H, z1, M.wall, true, 2.4);
    v(-28, -25.2, 0); v(-22.6, w0, 0); v(-25.2, -22.6, 2.5);
    // the ossuary: shelves of skulls on its back wall
    for (let k = 0; k < 3; k++) {
      const y = 0.55 + k * 0.75;
      box2(s * 13.4 - 5.6, y, Z0, s * 13.4 + 5.6, y + 0.12, Z0 + 0.5, M.wood);
      for (let i = 0; i < 26; i++) if (rnd() < 0.8) skull(s * 13.4 - 5.3 + i * 0.42, y + 0.22, Z0 + 0.24 + rnd() * 0.06, (rnd() - 0.5) * 0.9, 1.15);
      for (let i = 0; i < 9; i++) put(boneGeo, M.bone, s * 13.4 - 5 + rnd() * 10, y + 0.15, Z0 + 0.42, 0.2 + rnd() * 2.6, Math.PI / 2);
    }
    for (const x of [-5.62, 0, 5.62]) box(s * 13.4 + x, 1.05, Z0 + 0.25, 0.14, 2.1, 0.54, M.wood);
  }
  // ---- the altar ----
  box2(-3.4, 0, Z0, 3.4, 0.15, -25.2, M.pale); box2(-3.0, 0.15, Z0, 3.0, 0.3, -25.6, M.pale);
  box2(-1.4, 0.3, -27.4, 1.4, 1.25, -26.5, M.stone); box2(-1.6, 1.25, -27.55, 1.6, 1.42, -26.35, M.pale);
  splat(B, 0.2, -26.9, 1.9, 0.4, 1.42); splat(B, 0, -25.2, 2.4, 1.1, 0.0); splat(B, -0.8, -26.0, 1.2, 2, 0.3); splat(B, 0, -23.4, 3, 0.2);
  skull(0, 1.58, -27.0, 0, 1.7); for (const s of [-1, 1]) { skull(s * 0.75, 1.54, -26.95, s * -0.3, 1.2); put(boneGeo, M.bone, s * 0.4, 1.45, -26.7, s * 0.6 + 1.5, Math.PI / 2); }
  { // a ribcage as big as the room, standing out of the floor round the altar
    const rib = new THREE.TorusGeometry(2.5, 0.12, 7, 16, 1.9);
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
      const z = -21.6 - i * 1.35;
      put(rib, M.bone, s * 2.0, 1.3, z, s > 0 ? 0 : Math.PI, 0, -0.62, 1, 1.15, 1.3);
      box(s * 4.26, 0.4, z, 0.24, 0.8, 0.24, M.bone);   // (its foot: the part you can touch)
    }
  }
  put(clothGeo(1.7, 3.6, 5), M.cloth, -4.6, 4.6, Z0 + 0.12); put(clothGeo(1.7, 3.6, 8), M.cloth, 4.6, 4.6, Z0 + 0.12);
  put(new THREE.TorusGeometry(1.0, 0.09, 6, 24), M.metal, 0, 4.4, Z0 + 0.12);
  for (let i = 0; i < 8; i++) put(new THREE.ConeGeometry(0.1, 0.5, 5), M.metal, Math.sin(i * Math.PI / 4) * 1.3, 4.4 + Math.cos(i * Math.PI / 4) * 1.3, Z0 + 0.12, 0, 0, -i * Math.PI / 4);

  // ---- sarcophagi: shut, or open with room to lie in ----
  function tomb(x, z, open, across = false) {
    const L = 1.25, W = 0.62, h = 0.85, b = (x0, y0, z0, x1, y1, z1, m, solid) => (across ? box2(x + z0, y0, z + x0, x + z1, y1, z + x1, m, solid) : box2(x + x0, y0, z + z0, x + x1, y1, z + z1, m, solid));
    shade(x, z, across ? 2.6 : 1.4, across ? 1.4 : 2.6);
    b(-W - 0.12, 0, -L - 0.12, W + 0.12, 0.14, L + 0.12, M.pale);
    if (!open) {
      b(-W, 0.14, -L, W, h, L, M.stone); b(-W - 0.07, h, -L - 0.07, W + 0.07, h + 0.16, L + 0.07, M.pale);
      put(new THREE.CapsuleGeometry(0.24, 1.2, 3, 8), M.pale, x, h + 0.18, z, across ? Math.PI / 2 : 0, Math.PI / 2, 0, 1.2, 1, 0.6);   // somebody carved on the lid
      put(new THREE.SphereGeometry(0.17, 9, 7), M.pale, across ? x + 0.92 : x, h + 0.24, across ? z : z + 0.92);
    } else {
      b(-W, 0.14, -L, -W + 0.13, h, L, M.stone); b(W - 0.13, 0.14, -L, W, h, L, M.stone); b(-W + 0.13, 0.14, -L, W - 0.13, h, -L + 0.13, M.stone); b(-W + 0.13, 0.14, L - 0.13, W - 0.13, h, L, M.stone);
      scatterBones(B, M.bone, x, z, 7, 0.7, Math.round(x * 31 + z * 7) + 900, 0.14);
      if (!across) { put(uvWorld(new THREE.BoxGeometry(0.16, 1.38, 2.64), 2), M.pale, x + W + 0.42, 0.63, z + 0.2, 0, 0, 0.42); collide(x + W + 0.18, 0, z - 1.1, x + W + 0.62, 0.95, z + 1.5); }   // its lid against its side
    }
  }
  tomb(-11.3, -14.2, false); tomb(-11.4, -3.4, true); tomb(-11.2, 2.4, false); tomb(11.3, -14.4, true); tomb(11.2, -3.2, false); tomb(11.4, 7.2, true); tomb(-11.4, 7.6, true);
  tomb(-13.4, 21.4, false, true); tomb(14.0, 21.5, true); tomb(-13.6, 24.6, true, true); tomb(-13.2, -23.6, false, true); tomb(13.6, -23.6, true);

  // ---- the way in, at your back: stairs up to a door that came down ----
  for (let i = 0; i < 3; i++) box2(-2.6, 0, 25.5 + i * 0.5, 2.6, 0.25 * (i + 1), i < 2 ? 26 + i * 0.5 : Z1, M.pale);
  for (const s of [-1, 1]) box2(s * 2.2 - 0.35, 0.75, 26.4, s * 2.2 + 0.35, 3.4, Z1, M.pale);
  arch(0, 26.7, 3.7, 3.0, 1.0, 4.5, 0.62, 'x', M.pale);
  put(new THREE.PlaneGeometry(4, 4), M.dark, 0, 2.4, Z1 - 0.02, Math.PI);
  let rk = 0;
  const rockAt = (x, y, z, sx, sy = sx, sz = sx) => { put(uvWorld(boulder(rk++ + 3).scale(sx, sy, sz).translate(x, y, z), 3), M.rock); collide(x - sx * 0.47, y - sy * 0.47, z - sz * 0.47, x + sx * 0.47, y + sy * 0.47, z + sz * 0.47); };
  for (const [x, y, z, s] of [[-1.0, 1.35, 26.75, 1.2], [0.3, 1.45, 26.8, 1.35], [1.3, 1.2, 26.75, 0.95], [-0.5, 2.45, 26.85, 1.1], [0.7, 2.5, 26.85, 1.0], [0.05, 3.3, 26.85, 0.9]]) rockAt(x, y, z, s, s, 0.9);
  // two chapels, one each side, open toward the nave; a doorway from the clearing into each
  for (const s of [-1, 1]) {
    const v = (z0, z1, y0 = 0) => box2(s * 8.7 - 0.3, y0, z0, s * 8.7 + 0.3, H, z1, M.wall, true, 2.4);
    v(15, 18.6); v(20.9, Z1); v(18.6, 20.9, 2.5);
    for (const z of [18.5, 21.0]) box(s * 8.7, 1.25, z, 0.76, 2.5, 0.3, M.pale);
    box(s * 8.7, 2.56, 19.75, 0.8, 0.3, 2.9, M.pale);
  }
  // where the roof came down: rubble to climb
  for (const [x, y, z, s] of [[17.8, 0.7, 25.0, 1.8], [18.7, 0.5, 23.2, 1.3], [16.4, 0.45, 25.8, 1.2], [18.5, 1.9, 25.9, 1.3], [-18.6, 0.6, 16.6, 1.5], [-17.6, 0.35, 17.6, 0.9], [9.6, 0.4, -22, 0.95], [-18.8, 0.6, -21.4, 1.4], [11.0, 0.35, 11.6, 0.9], [-10.6, 0.42, 12.6, 1.05], [4.2, 0.4, -12.6, 1.0], [-3.8, 0.5, -15.4, 1.2], [3.6, 0.35, 10.6, 0.9]]) { rockAt(x, y, z, s * 1.15, s, s); if (y < 1) shade(x, z, s, s); }
  // pews, thrown about
  for (const [x, z, a] of [[-3.4, -12.6, 0], [2.4, -15.2, 0], [-4.4, 11.4, 0], [4.6, 12.7, 0], [-13.4, 16.4, 0]]) {
    box(x, 0.36, z, 2.1, 0.09, 0.42, M.wood); box(x, 0.62, z + 0.22, 2.1, 0.6, 0.08, M.wood); for (const s of [-0.95, 0.95]) box(x + s, 0.16, z, 0.1, 0.32, 0.42, M.wood);
    shade(x, z, 2.1, 0.5);
  }

  // ---- small things: candles, chains, banners, webs, bones, blood ----
  // (the warm light each cluster throws round itself is painted: the maps share four real lamps)
  const glow = new THREE.MeshBasicMaterial({ color: 0xff9a40, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    map: canvas(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 1, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(0.4, '#5c5c5c'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }) });
  glow.userData.late = 3;
  const glowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  for (const [x, y, z, n] of CANDLES) put(glowGeo, glow, x, y + 0.016, z, 0, 0, 0, y ? 1.5 : 2.6 + n * 0.3, 1, y ? 1.3 : 2.4 + n * 0.3);
  put(glowGeo, new THREE.MeshBasicMaterial({ color: 0x8fb8e0, map: glow.map, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 14, 0.018, 21.5, 0, 0, 0, 4.6, 1, 4.6);   // the moon on the chapel's floor
  const flames = [], stick = new THREE.CylinderGeometry(0.032, 0.038, 1, 7), puddle = new THREE.SphereGeometry(0.09, 8, 4);
  for (const [x, y, z, n, sp] of CANDLES) for (let i = 0; i < n; i++) {
    const cx = x + (rnd() - 0.5) * 2 * sp, cz = z + (rnd() - 0.5) * 2 * sp * 0.6, h = 0.12 + rnd() * 0.3;
    put(stick, M.wax, cx, y + h / 2, cz, 0, 0, 0, 1, h, 1); put(puddle, M.wax, cx, y + 0.005, cz, rnd() * 6, 0, 0, 1, 0.3, 0.9);
    flames.push({ x: cx, y: y + h + 0.05, z: cz, s: 0.11, candle: true });
  }
  const link = new THREE.TorusGeometry(0.05, 0.014, 4, 8);
  function chain(x, z, y0, hook = true) { for (let y = H - 0.05, i = 0; y > y0; y -= 0.105, i++) put(link, M.metal, x, y, z, i % 2 ? Math.PI / 2 : 0, 0, 0, 0.8, 1.25, 1); if (hook) put(new THREE.TorusGeometry(0.09, 0.02, 5, 10, 4.3), M.metal, x, y0 - 0.08, z, 0.7, 0, 2.4); }
  chain(-2.4, -22.6, 3.4); chain(2.6, -24.0, 3.0); chain(0.6, -21.6, 3.9); chain(-3.4, -12.8, 4.3); chain(11.2, -8.0, 4.4); chain(-11.6, 1.2, 4.2); chain(4.0, 11.6, 4.6);
  for (const [x, z, s] of [[-COL.x, 1.9, 3], [COL.x, 1.9, 7], [-COL.x, -14.3, 11], [COL.x, -14.3, 13]]) put(clothGeo(1.4, 2.3, s), M.cloth, x, 5.0, z, Math.PI / 2);
  for (const [x, y, z, a, s] of [[-X + 0.6, H - 0.6, Z1 - 0.6, 0.785, 1.9], [X - 0.6, H - 0.6, Z0 + 0.6, 0.785, 1.9], [-X + 0.6, H - 0.6, Z0 + 0.6, -0.785, 1.7], [-8.2, 4.4, 14.6, 0.4, 1.4], [6.2, 4.6, -19.4, 2.4, 1.6], [X - 0.6, H - 0.6, Z1 - 0.6, -0.785, 1.9]]) put(new THREE.PlaneGeometry(s, s), M.web, x, y, z, a);
  for (let i = 0; i < 18; i++) { const x = (rnd() - 0.5) * 30, z = -18 + rnd() * 30; if (Math.abs(x) > 5.6 && Math.abs(x) < 15) splat(B, x, z, 0.8 + rnd() * 1.4, rnd() * 6); }
  for (const [x, z, n, s] of [[-9.4, -17.6, 9, 1], [9.6, -9.4, 9, 2], [-9.6, 5.4, 7, 3], [13.4, 10.8, 9, 4], [-16.6, 22.6, 9, 5], [16.4, -25.6, 11, 6], [-9.4, -25.8, 11, 7], [2.8, -19.2, 7, 8], [11.8, 17.2, 7, 9]]) scatterBones(B, M.bone, x, z, n, 1.7, s);

  // ---- Shady's skull piles and statues (the models come in later; their colliders are here from the start) ----
  const piles = [], statues = [];
  const pile = (x, z, s, yaw = rnd() * 6) => { const w = 0.72 * s; piles.push({ x, z, s, yaw }); collide(x - w / 2, 0, z - w / 2, x + w / 2, Math.min(0.36 * s, 0.66), z + w / 2); splat(B, x, z, 1.5 * s, yaw); };
  pile(-3.6, -24.2, 1.6); pile(3.7, -24.4, 1.7); pile(-16.8, -26.4, 1.9); pile(-9.2, -22.4, 1.4); pile(17.2, -26.2, 1.9); pile(9.4, -26.2, 1.5); pile(-10.2, -8.0, 1.4); pile(13.2, -18.2, 1.5); pile(-17.4, 25.2, 1.7); pile(12.6, 5.0, 1.3);
  function statue(x, z, s, yaw, y = 0) {
    const c = Math.abs(Math.cos(yaw)), n = Math.abs(Math.sin(yaw)), e = (w, d, h) => collide(x - (w * c + d * n) / 2 * s, y, z - (w * n + d * c) / 2 * s, x + (w * c + d * n) / 2 * s, y + h * s, z + (w * n + d * c) / 2 * s);
    statues.push({ x, y, z, s, yaw, cols: [e(0.58, 0.64, 0.4), e(0.42, 0.62, 0.96)] });
  }
  statue(0, 0, 3.0, 0, 0.34); statue(-5.5, -18.3, 2.3, 0.2); statue(5.5, -18.3, 2.3, -0.2); statue(-18.2, 20.2, 2.4, 1.4);
  dressCrypt(B, surface, M, { X, Z0, Z1, H, GAL, flames });
  B.finish();

  const SPAWN = V(0, 0, 22), DEN = V(0, 0, -23.8), SAFE = { x: 0, z: 21, r: 5 };
  safeRing(B.group, SAFE);
  // lights: specs for the pool of four (see map.js)
  const light = (color, i, dist, decay, x, y, z) => { const l = new THREE.PointLight(color, i, dist, decay); l.position.set(x, y, z); return l; };
  const lights = [
    light(0xffa860, 20, 22, 1.4, 0, 3.4, 18.0), light(0xff3214, 20, 19, 1.4, 0, 3.2, -24.4), light(0x9cc4ea, 46, 30, 1.35, 0, 6.2, 0), light(0xffa050, 13, 17, 1.5, -13.2, 1.7, -8.8),
  ];
  surface.bakeVolume(B.colliders, lights.map((l) => l.position.toArray()));
  const beams = createBeams(B.group, SKY.map(([x, z, r]) => ({ x, y: H - 0.1, z, w: r * 1.7, d: r * 1.7, h: 6.6, color: 0x9cc8ee })));
  const stepAir = createAir(B.group, flames, { n: 80, color: 0x2c3634, box: [9, 5, 9] });
  const shine = glow.opacity;
  // the candles go out with the bulbs (power.js), 0..1: what they light and the floor mirrors too
  function dim(k) { surface.power.value = k; stepAir.lit.value = k; glow.opacity = shine * k; }
  let piling = null, standing = null;
  return {
    dim, generator: [-8.6, -14, Math.PI / 2], fallen: [[-1.2, 8.5, 0.5], [5.5, 2, 2.4], [-6, -9, 4.2], [0.6, -11, 1.4], [1.5, -20, 3.3]],   // (x, z, turn: power.js, fallen.js)
    ...B, MAT: M, lights, safe: SAFE, inSafe: (x, z, pad = 0) => Math.hypot(x - SAFE.x, z - SAFE.z) < SAFE.r + pad,
    piles, statues, loadPiles: () => (piling ??= placePiles(surface, B.group, piles)), loadStatues: () => (standing ??= placeStatues(surface, B.group, B.colliders, statues)),
    spawn: SPAWN, spawnYaw: 0, den: DEN, denYaw: Math.PI,
    wheel: V(0, 0, 15.2), board: V(3.2, 0, 18.6), button: V(-2.6, 0, 20.2),
    env: { background: 0x070a0b, fog: 0.032, hemi: [0x74868a, 0x363026, 2.3] },
    step: (dt, eye) => { beams.step(dt); stepAir(dt, eye); }, bakeSun() {},
    half: 25, id: 'crypt', name: 'THE SUNKEN CRYPT', color: 0x2f7a6c, monster: 1,
  };
}

function webPicture() {   // an old web across a corner
  return canvas(256, 256, (x) => {
    const r = seeded(77);
    x.clearRect(0, 0, 256, 256); x.strokeStyle = '#fff'; x.lineWidth = 1.6; x.globalAlpha = 0.85;
    const N = 13, at = (i, d) => { const a = i / N * Math.PI * 2; return [128 + Math.cos(a) * d, 120 + Math.sin(a) * d]; };
    const len = Array.from({ length: N }, () => 95 + r() * 30);
    for (let i = 0; i < N; i++) { x.beginPath(); x.moveTo(128, 120); x.lineTo(...at(i, len[i])); x.stroke(); }
    for (let k = 1; k < 9; k++) for (let i = 0; i < N; i++) { if (r() < 0.14) continue; const d = k * 12, [ax, ay] = at(i, Math.min(d, len[i])), [bx, by] = at(i + 1, Math.min(d, len[(i + 1) % N])); x.beginPath(); x.moveTo(ax, ay); x.quadraticCurveTo((ax + bx) / 2 * 0.94 + 128 * 0.06, (ay + by) / 2 * 0.94 + 120 * 0.06, bx, by); x.stroke(); }
  });
}
