// Bonegrin mode's first map, THE LAIR: Bonegrin's woods at night, walled in by cliffs, 100 m across.
// Shady, Dec 23: "make the bonegrin map bigger and better tooo". The spawn is in the middle now and each way out of it
// leads somewhere you can tell in the dark: north through a giant's ribs to the den, north-west the graveyard and its
// ruined chapel, north-east the old mine, east the hunters' camp, south-east a dead village, south the hollow trees,
// west the swamp. Trails lead there, signposts name them, and a light burns in every one of them.
// Every collider is an axis-aligned box like the playground's, and the layout comes from fixed seeds, so every player
// gets the same map. No place is out of Bonegrin's reach: doors and tunnels are wide and high enough for him to follow,
// and what you can climb is low enough for his leap (nav.js finds his way round, tools/net-test LAIR_ONLY=1 checks it).
import * as THREE from 'three';
import { letters } from '../look/handmade.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createBuilder, seeded, canvas, scatterBones, splat, clothGeo } from '../arena/build.js';
import { createSurface } from '../look/surface.js';
import { dressLair } from './decor.js';
import { TEX } from '../look/textures.js';
import { createAir, createNight } from '../look/fx.js';
import { uvWorld } from '../lobby/lobby.js';
import { boulder, safeRing, placePiles, placeStatues } from './map.js';

const HALF = 50;                                          // m from the middle to the cliffs
const MOON = [-60, 90, 30];                               // where the moonlight comes from (far off, so its shadows all fall one way)
const SWAMP = { x0: -46, x1: -21, z0: 2, z1: 28, bed: -0.4, water: -0.13 };
const TRAILS = [
  [[0, 17], [0.6, 6], [-0.8, -6], [0, -16], [0, -37]],                          // the den
  [[-0.6, -9], [-9, -11.5], [-18, -11], [-31, -13.5], [-33, -29]],              // the graveyard
  [[0.3, -14], [9, -19], [16, -27], [18, -38], [25, -38]],                      // the mine
  [[3, 9], [12, 3], [22, -3], [30, -5]],                                        // the camp
  [[5, 21], [14, 26], [24, 29.5], [38, 29]],                                    // the village
  [[1, 27], [0, 34], [-6, 38]],                                                 // the hollow trees
  [[-5, 19], [-13, 15], [-20.5, 15]],                                           // the swamp
];

// rock that fills a box, its faces rough: they give way inward by up to `deep` m, so what you see is never behind what
// you touch by more. keep: the sides ('w', 'e', 'n', 's') that stay flat, where another rock goes on
function cragGeo(x0, y0, z0, x1, y1, z1, { cell = 1.5, deep = 0.28, top = 0, keep = '' } = {}) {
  const n = (a, b) => Math.max(1, Math.round((b - a) / cell));
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0, n(x0, x1), n(y0, y1), n(z0, z1)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const p = g.attributes.position;
  const w = (a, b, c) => 0.5 + 0.5 * Math.sin(a * 0.9 + Math.sin(b * 0.7 + c * 0.4) * 1.7) * Math.sin(b * 1.1 + Math.sin(c * 0.8 - a * 0.3) * 1.5) * Math.sin(c * 0.85 + a * 0.5 + 1);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = w(x, y, z);
    const at = (v, a, b) => (Math.abs(v - a) < 1e-3 ? 1 : Math.abs(v - b) < 1e-3 ? -1 : 0);
    // (every face a corner belongs to pushes it, so the seams stay shut)
    const ny = y - (Math.abs(y - y1) < 1e-3 ? (top ? top * w(x * 0.55, 3, z * 0.55) : deep * 0.35 * k) : 0);
    p.setXYZ(i, x + (keep.includes(x < (x0 + x1) / 2 ? 'w' : 'e') ? 0 : at(x, x0, x1)) * deep * k, ny, z + (keep.includes(z < (z0 + z1) / 2 ? 'n' : 's') ? 0 : at(z, z0, z1)) * deep * k);
  }
  const uv = uvWorld(g, 4);
  const flat = uv.toNonIndexed(); flat.computeVertexNormals();
  return flat;
}

// a boulder in a unit box, rounder than map.js's: lumps, a flattened side or two
function rockGeo(seed) {
  const g = new THREE.IcosahedronGeometry(0.5, 3), p = g.attributes.position, r = seeded(seed + 31), v = new THREE.Vector3();
  const cuts = Array.from({ length: 5 }, () => [new THREE.Vector3(r() - 0.5, r() * 0.8 - 0.2, r() - 0.5).normalize(), 0.36 + r() * 0.1]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = Math.pow((2 * Math.abs(v.x)) ** 3.4 + (2 * Math.abs(v.y)) ** 3.4 + (2 * Math.abs(v.z)) ** 3.4, -1 / 3.4);   // toward a box
    v.multiplyScalar(k * (0.97 + 0.045 * Math.sin(v.x * 13 + seed) * Math.sin(v.y * 11 + seed * 2) + 0.03 * Math.sin(v.z * 19 + v.x * 9 + seed)));
    for (const [n, d] of cuts) { const o = v.dot(n) - d; if (o > 0) v.addScaledVector(n, -o * 0.85); }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  const w = mergeVertices(g, 1e-4); w.computeVertexNormals();
  w.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(w.attributes.position.count * 2), 2));
  return w;
}

function signAtlas(words) {   // a row of pixels each: burnt into the plank
  return canvas(512, words.length * 96, (x, w) => {
    words.forEach((t, i) => {
      const r = seeded(i + 5);
      x.fillStyle = '#5e452e'; x.fillRect(0, i * 96, w, 96);
      for (let k = 0; k < 22; k++) { x.fillStyle = `rgba(20,10,4,${0.1 + r() * 0.2})`; x.fillRect(0, i * 96 + r() * 96, w, 1 + r() * 3); }
      letters(x, t, w / 2 + 2, i * 96 + 51, 74, { color: '#140a04', maxW: 440 }); letters(x, t, w / 2, i * 96 + 48, 74, { color: i === words.length - 1 ? '#a8301e' : '#dcc896', maxW: 440 });
      for (let k = 0; k < 90; k++) { x.fillStyle = 'rgba(74,54,36,0.8)'; x.fillRect(r() * w, i * 96 + r() * 96, 2 + r() * 12, 1 + r() * 1.6); }
    });
  });
}

export function buildLair(scene) {
  const rnd = seeded(20261224), V = (x, y, z) => new THREE.Vector3(x, y, z);
  const surface = createSurface({ box: [-HALF - 2.5, -0.9, -HALF - 2.5, HALF + 2.5, 10.5, HALF + 2.5], cell: 0.6, sun: 2, wide: true, glow: true, foot: { color: 0x1c1712, height: 0.7, amount: 0.85 } });
  const B = createBuilder(scene, 'LairMap', surface);
  const { group, colliders, put, box, box2, collide, round, shade } = B, mat = surface.mat;
  const both = { side: THREE.DoubleSide };
  const M = {
    mud: mat(0x9c8e82, TEX.mud(), { shine: 0.5, hard: 30, stain: 0.6, grain: 0.6, grainAmt: 0.3, foot: 0, wet: 1, late: 2 }),
    trail: mat(0xb8a48c, null, { shine: 0.12, bump: 0.7, grain: 0.9, grainAmt: 0.8, stain: 0.6, foot: 0 }, { map: trailPicture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    rock: mat(0x74747a, TEX.cliff(), { shine: 0.35, hard: 16, stain: 0.6, top: 0.35, late: 1 }),
    boulder: mat(0x585a62, null, { shine: 0.3, hard: 18, bump: 0.9, grain: 0.75, grainAmt: 0.8, stain: 0.9, top: 0.45 }),
    bark: mat(0x7a6858, TEX.bark(), { stain: 0.3 }), wood: mat(0x84786a, TEX.planks(), { stain: 0.6, top: 0.3 }), dark: mat(0x564e46, TEX.planks(), { stain: 0.7, top: 0.35 }),
    stone: mat(0x7c7870, TEX.stone(), { shine: 0.25, stain: 0.7, top: 0.4 }), slab: mat(0x8c8a84, null, { shine: 0.22, hard: 20, bump: 0.6, grain: 1.1, grainAmt: 0.7, stain: 0.8, top: 0.3 }),
    metal: mat(0x3a3a3e, null, { shine: 0.7, hard: 24, bump: 0.25, grain: 2.2, stain: 0.6 }), rust: mat(0x6a3a22, null, { shine: 0.3, bump: 0.7, grain: 1.8, grainAmt: 0.8, stain: 0.8 }),
    bone: mat(0xcfc6b0, null, { bump: 0.3, grain: 2.2, foot: 0.4 }), oldBone: mat(0xa89c84, null, { shine: 0.25, bump: 0.7, grain: 0.8, grainAmt: 0.8, stain: 0.7, foot: 0.8 }),
    cloth: mat(0x74684e, TEX.cloth(), { stain: 0.8, foot: 0.7 }, both), red: mat(0x6e1c18, TEX.cloth(), { stain: 0.8, foot: 0.4 }, both),
    grass: mat(0x4c4630, null, { shine: 0, bump: 0, grain: 0.5, grainAmt: 0.7, stain: 0.8, foot: 0.5 }, both), reed: mat(0x474a30, null, { shine: 0, bump: 0, grain: 0.5, grainAmt: 0.6, stain: 0.6, foot: 0 }, both),
    wax: mat(0xd8c89c, null, { shine: 0.5, hard: 30, bump: 0.2, foot: 0 }),
    water: mat(0x1c2e24, null, { shine: 1.7, hard: 90, bump: 0.1, grain: 0.3, grainAmt: 0.1, stain: 0.1, foot: 0, wet: 1 }, { transparent: true, opacity: 0.84 }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xffc070 }), redLamp: new THREE.MeshBasicMaterial({ color: 0xff2a10 }), black: new THREE.MeshBasicMaterial({ color: 0x050506 }), ember: new THREE.MeshBasicMaterial({ color: 0xff6a1c }),
  };
  const SPAWN = V(0, 0, 22), DEN = V(0, 0, -42), SAFE = { x: 0, z: 21, r: 5 };
  const glows = [], fires = [];

  // ---------- where things are, so nothing is put on top of something else ----------
  const taken = [[SPAWN.x, SPAWN.z - 1, 7], [0, 14.6, 2.5]], blocks = [];
  const keepOff = (x0, z0, x1, z1) => blocks.push([x0, z0, x1, z1]);
  const segs = TRAILS.flatMap((t) => t.slice(1).map((b, i) => [t[i], b]));
  const offTrail = (x, z) => Math.min(...segs.map(([[ax, az], [bx, bz]]) => { const dx = bx - ax, dz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - dx * k, z - az - dz * k); }));
  const free = (x, z, r, trail = 1.3) => Math.max(Math.abs(x), Math.abs(z)) + r < HALF - 1 && taken.every(([a, b, c]) => Math.hypot(x - a, z - b) > r + c)
    && blocks.every(([x0, z0, x1, z1]) => x + r < x0 || x - r > x1 || z + r < z0 || z - r > z1) && offTrail(x, z) > r + trail;
  const spots = (n, r, fn, { trail, near = null } = {}) => { for (let i = 0, t = 0; i < n && t < n * 60; t++) { const x = (rnd() - 0.5) * 2 * HALF, z = (rnd() - 0.5) * 2 * HALF, R = typeof r === 'function' ? r(rnd()) : r; if ((near && !near(x, z)) || !free(x, z, R, trail)) continue; taken.push([x, z, R]); fn(x, z, R); i++; } };

  // ---------- the ground, the swamp's hollow, the cliffs ----------
  const S = SWAMP;
  for (const [x0, z0, x1, z1] of [[-HALF - 2, -HALF - 2, HALF + 2, S.z0], [-HALF - 2, S.z1, HALF + 2, HALF + 2], [-HALF - 2, S.z0, S.x0, S.z1], [S.x1, S.z0, HALF + 2, S.z1]]) {
    collide(x0, -1, z0, x1, 0, z1);
    for (let x = x0; x < x1 - 0.01; x += 13) for (let z = z0; z < z1 - 0.01; z += 13) { const a = Math.min(x1, x + 13), b = Math.min(z1, z + 13); put(uvWorld(new THREE.PlaneGeometry(a - x, b - z).rotateX(-Math.PI / 2).translate((x + a) / 2, 0, (z + b) / 2), 5), M.mud); }
  }
  box2(S.x0 - 0.1, -1.2, S.z0 - 0.1, S.x1 + 0.1, S.bed, S.z1 + 0.1, M.mud, true, 5);
  put(new THREE.PlaneGeometry(S.x1 - S.x0, S.z1 - S.z0).rotateX(-Math.PI / 2), M.water, (S.x0 + S.x1) / 2, S.water, (S.z0 + S.z1) / 2);
  const crag = (x0, y0, z0, x1, y1, z1, o) => { put(cragGeo(x0, y0, z0, x1, y1, z1, o), M.rock); collide(x0, y0, z0, x1, y1, z1); };
  let rk = 0;
  const rockAt = (x, y, z, sx, sy = sx, sz = sx, solid = true, m = M.boulder) => { put(uvWorld(rockGeo(rk++).scale(sx, sy, sz).translate(x, y, z), 2), m); if (!solid) return; collide(x - sx * 0.46, y - sy * 0.46, z - sz * 0.33, x + sx * 0.46, y + sy * 0.4, z + sz * 0.33); collide(x - sx * 0.33, y - sy * 0.46, z - sz * 0.46, x + sx * 0.33, y + sy * 0.4, z + sz * 0.46); collide(x - sx * 0.3, y, z - sz * 0.3, x + sx * 0.3, y + sy * 0.46, z + sz * 0.3); };
  for (let i = 0; i < 4; i++) {   // the cliffs: their tops go up and down, boulders and slabs that came off them at the foot
    const long = [[-HALF - 2, -HALF - 2, HALF + 2, -HALF], [-HALF - 2, HALF, HALF + 2, HALF + 2], [-HALF - 2, -HALF, -HALF, HALF], [HALF, -HALF, HALF + 2, HALF]][i], ax = i < 2;
    collide(long[0], 0, long[1], long[2], 10, long[3]);
    for (let k = 0; k < 8; k++) { const f = (n) => (ax ? long[0] + (long[2] - long[0]) * n / 8 : long[1] + (long[3] - long[1]) * n / 8), a = f(k), b = f(k + 1); put(ax ? cragGeo(a, -0.2, long[1], b, 10.4, long[3], { cell: 1.9, deep: 0.3, top: 3.6, keep: 'we' }) : cragGeo(long[0], -0.2, a, long[2], 10.4, b, { cell: 1.9, deep: 0.3, top: 3.6, keep: 'ns' }), M.rock); }
  }

  // ---------- building walls ----------
  // a straight wall from a to b (along x or z), `h` high, with openings [from, to, sill, head] measured along it. ragged:
  // its top is broken: how much of it may be missing
  function wall(ax, az, bx, bz, h, m, { t = 0.4, holes = [], ragged = 0, tile = 2, y = 0 } = {}) {
    const alongX = Math.abs(bx - ax) > Math.abs(bz - az), a0 = alongX ? Math.min(ax, bx) : Math.min(az, bz), a1 = alongX ? Math.max(ax, bx) : Math.max(az, bz), c = alongX ? az : ax;
    const piece = (p, q, y0, y1) => { if (q - p > 0.02 && y1 - y0 > 0.02) (alongX ? box2(p, y + y0, c - t / 2, q, y + y1, c + t / 2, m, true, tile) : box2(c - t / 2, y + y0, p, c + t / 2, y + y1, q, m, true, tile)); };
    const solid = (p, q) => {
      if (!ragged) return piece(p, q, 0, h);
      const n = Math.max(1, Math.round((q - p) / 1.3));
      for (let i = 0; i < n; i++) piece(p + (q - p) * i / n, p + (q - p) * (i + 1) / n, 0, Math.round((h * (1 - ragged * rnd() ** 1.5)) / 0.25) * 0.25);
    };
    let at = a0;
    for (const [p, q, y0, y1] of holes) { solid(at, a0 + p); if (y0 > 0) piece(a0 + p, a0 + q, 0, y0); if (y1 < h) piece(a0 + p, a0 + q, y1, h); at = a0 + q; }
    solid(at, a1);
  }
  // a gabled roof over w (x) by d (z), its ridge along `along`; you can walk up it (steps of colliders under the slope)
  function gable(cx, cz, w, d, y, h, along = 'x', m = M.dark, gone = 0) {
    const [L, W] = along === 'x' ? [w, d] : [d, w], run = W / 2, len = Math.hypot(run, h), tilt = Math.atan2(h, run), n = Math.round(L / 0.55);
    for (const s of [-1, 1]) {
      for (let i = 0; i < n; i++) {   // boards, some of them gone
        if (rnd() < gone) continue;
        const o = -L / 2 + (i + 0.5) * L / n, g = uvWorld(new THREE.BoxGeometry(L / n - 0.02, 0.07, len + 0.25), 1.2).translate(0, 0, 0.1).rotateX(tilt).translate(o, h / 2 + 0.04, run / 2);
        if (s < 0) g.rotateY(Math.PI);
        put(g, m, cx, y, cz, along === 'x' ? 0 : Math.PI / 2, (rnd() - 0.5) * 0.02);
      }
      for (let k = 0; k < 4; k++) { const a = run * (1 - k / 4), b = run * (1 - (k + 1) / 4), t = y + h * (k + 0.55) / 4, lo = Math.min(s * a, s * b), hi = Math.max(s * a, s * b); if (along === 'x') collide(cx - L / 2, y - 0.05, cz + lo, cx + L / 2, t, cz + hi); else collide(cx + lo, y - 0.05, cz - L / 2, cx + hi, t, cz + L / 2); }
    }
  }
  // a lantern on a hook or a post: what lights the places (baked into the map: the four real lamps are taken)
  function lantern(x, y, z, k = 1, color = 0xffa550) {
    box(x, y, z, 0.13, 0.2, 0.13, color === 0xffa550 ? M.lamp : M.redLamp, false); box(x, y + 0.13, z, 0.2, 0.05, 0.2, M.metal, false); box(x, y - 0.12, z, 0.18, 0.04, 0.18, M.metal, false);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(x + a * 0.075, y, z + b * 0.075, 0.018, 0.22, 0.018, M.metal, false);
    glows.push([x, y - 0.1, z, color, 9 * k, 11, 1.4]);
  }
  function lampPost(x, z, dx = 1, dz = 0, k = 1) { box(x, 1.25, z, 0.14, 2.5, 0.14, M.wood); box(x + dx * 0.25, 2.42, z + dz * 0.25, 0.1 + Math.abs(dx) * 0.6, 0.08, 0.1 + Math.abs(dz) * 0.6, M.wood, false); box(x + dx * 0.48, 2.3, z + dz * 0.48, 0.02, 0.2, 0.02, M.metal, false); lantern(x + dx * 0.48, 2.08, z + dz * 0.48, k); shade(x, z, 0.4, 0.4); taken.push([x, z, 0.7]); }
  const barrel = (x, z, y = 0) => { put(new THREE.CylinderGeometry(0.3, 0.27, 0.85, 12), M.wood, x, y + 0.425, z, rnd() * 6); for (const h of [0.14, 0.7]) put(new THREE.CylinderGeometry(0.3 + (h > 0.5 ? 0.005 : -0.012), 0.3 + (h > 0.5 ? 0 : -0.02), 0.06, 12, 1, true), M.metal, x, y + h, z); collide(x - 0.26, y, z - 0.26, x + 0.26, y + 0.85, z + 0.26); if (!y) shade(x, z, 0.6, 0.6); };
  const crate = (x, z, s = 0.9, y = 0) => { box(x, y + s / 2, z, s, s, s, M.wood, true, 1.2); for (const e of [-1, 1]) for (const f of [-1, 1]) box(x + e * (s / 2 - 0.05), y + s / 2, z + f * (s / 2 - 0.05), 0.12, s + 0.02, 0.12, M.dark, false); if (!y) shade(x, z, s, s); };
  const candles = (x, y, z, n, sp) => { for (let i = 0; i < n; i++) { const a = x + (rnd() - 0.5) * 2 * sp, b = z + (rnd() - 0.5) * sp, h = 0.1 + rnd() * 0.24; put(new THREE.CylinderGeometry(0.03, 0.038, h, 7), M.wax, a, y + h / 2, b); fires.push({ x: a, y: y + h + 0.05, z: b, s: 0.11, candle: true }); } };
  const wheelGeo = new THREE.TorusGeometry(0.5, 0.05, 6, 18), spoke = new THREE.BoxGeometry(0.05, 0.98, 0.05);
  const wheelAt = (x, y, z, ry, rz = 0) => { put(wheelGeo, M.dark, x, y, z, ry, 0, rz); for (let i = 0; i < 4; i++) put(spoke, M.dark, x, y, z, ry, 0, rz + i * Math.PI / 4); };
  function cart(x, z, along = 'x') {   // a hay cart: a bed on two wheels, tipped onto its shafts
    const ry = along === 'x' ? 0 : Math.PI / 2, at = (a, b) => (along === 'x' ? [x + a, z + b] : [x + b, z - a]);
    const b = (a, y, c, sx, sy, sz, solid = true) => { const [px, pz] = at(a, c); box(px, y, pz, along === 'x' ? sx : sz, sy, along === 'x' ? sz : sx, M.wood, solid, 1.2); };
    b(0, 0.62, 0, 2.2, 0.1, 1.2); b(0, 0.86, 0.57, 2.2, 0.38, 0.06); b(0, 0.86, -0.57, 2.2, 0.38, 0.06); b(-1.07, 0.86, 0, 0.06, 0.38, 1.08); b(1.7, 0.6, 0.4, 1.3, 0.07, 0.07, false); b(1.7, 0.6, -0.4, 1.3, 0.07, 0.07, false); b(0.9, 0.28, 0, 0.12, 0.56, 0.12, false);
    for (const s of [-1, 1]) { const [px, pz] = at(-0.3, s * 0.7); wheelAt(px, 0.55, pz, ry); }
    shade(x, z, along === 'x' ? 2.2 : 1.2, along === 'x' ? 1.2 : 2.2); taken.push([x, z, 1.8]);
  }
  // logs stacked like a pyramid
  const logPile = (x, z, n, L, along = 'x') => { const lx = along === 'x', r = 0.24; for (let k = 0; k < n; k++) { for (let i = 0; i < n - k; i++) { const o = (i - (n - k - 1) / 2) * r * 2.04; put(new THREE.CylinderGeometry(r, r * 0.95, L, 9), M.bark, lx ? x : x + o, r + k * r * 1.75, lx ? z + o : z, lx ? Math.PI / 2 : 0, Math.PI / 2, 0); } const h = (n - k) * r - 0.04, y = k * r * 1.75; collide(lx ? x - L / 2 : x - h, y, lx ? z - h : z - L / 2, lx ? x + L / 2 : x + h, y + r * 1.9, lx ? z + h : z + L / 2); } shade(x, z, lx ? L : n * r * 2, lx ? n * r * 2 : L); taken.push([x, z, L / 2 + 0.4]); };

  // ---------- north: the giant's ribs and the den ----------
  keepOff(-9.5, -HALF, 9.5, -22);
  {
    const R = 3.7, arc = Math.PI / 2 + 0.34, geo = new THREE.TorusGeometry(R, 0.17, 7, 14, arc), stump = new THREE.TorusGeometry(R, 0.17, 7, 8, 0.75);
    const p = geo.attributes.position, c = V(0, 0, 0);   // thinner toward the ground
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getY(i), p.getX(i)), k = 0.55 + 0.5 * a / arc; c.set(Math.cos(a) * R, Math.sin(a) * R, 0); p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, c.y + (p.getY(i) - c.y) * k, p.getZ(i) * k); }
    geo.computeVertexNormals();
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
      const z = -24 - i * 2, broken = (i === 1 && s > 0) || (i === 4 && s < 0), y = 1.2;
      put(broken ? stump : geo, M.oldBone, 0, y, z, s > 0 ? 0 : Math.PI, 0, -0.34);
      const c3 = (a, b, y0, y1) => collide(Math.min(s * a, s * b), y0, z - 0.13, Math.max(s * a, s * b), y1, z + 0.13);
      c3(3.44, 3.72, 0, 1.9); if (!broken) { c3(3.1, 3.55, 1.9, 3.2); c3(1.9, 2.95, 3.4, 4.45); c3(0.3, 1.9, 4.3, 4.95); }
      shade(s * 3.5, z, 0.5, 0.5);
    }
    for (let i = 0; i < 12; i++) {   // the spine along the top: you can walk on it
      const z = -23.4 - i * 1.02, dy = Math.sin(i * 0.5) * 0.06;
      put(boulder(60 + i), M.oldBone, 0, 5.0 + dy, z, 0, 0, 0, 0.72, 0.5, 0.86); put(new THREE.ConeGeometry(0.13, 0.7, 6), M.oldBone, 0, 5.5 + dy, z - 0.1, 0, -0.5);
      for (const s of [-1, 1]) put(new THREE.ConeGeometry(0.11, 0.5, 6), M.oldBone, s * 0.5, 5.05 + dy, z, 0, 0, -s * 1.4);
    }
    collide(-0.34, 4.78, -35.1, 0.34, 5.24, -22.9);
    rockAt(2.7, 1.1, -21.7, 1.9, 2.4, 1.7); rockAt(4.2, 0.55, -20.9, 1.6, 1.2, 1.4); rockAt(-6.2, 0.7, -27, 1.6, 1.4, 1.9);   // a way up onto it
  }
  for (let i = 0; i < 14; i++) { const a = Math.PI * 0.15 + (i / 13) * Math.PI * 1.7; box(DEN.x + Math.sin(a) * 3.2, 1.7, DEN.z - Math.cos(a) * 3.2, 0.12, 3.4, 0.12, M.metal, false); }
  box(DEN.x, 3.47, DEN.z, 6.6, 0.15, 6.6, M.metal); box(DEN.x, 3.36, DEN.z, 6.8, 0.1, 0.16, M.rust, false); box(DEN.x, 3.36, DEN.z, 0.16, 0.1, 6.8, M.rust, false);
  put(new THREE.SphereGeometry(0.1, 10, 8), M.redLamp, DEN.x, 3.2, DEN.z);
  for (const [dx, dz, n] of [[-1.6, -1.2, 10], [1.4, 1.0, 9], [0.4, -2.2, 8]]) scatterBones(B, M.bone, DEN.x + dx, DEN.z + dz, n, 1.6, 40 + n);
  splat(B, 0.4, -41.4, 3.2, 0.4); splat(B, -1.2, -43, 2.2, 2); splat(B, 0.6, -37.6, 2.4, 1); splat(B, -0.3, -33, 1.7, 3);
  for (const s of [-1, 1]) {   // the rock closes in on both sides of it
    crag(s > 0 ? 7.4 : -9.4, -0.1, -HALF, s > 0 ? 9.4 : -7.4, 6.5, -43.5, { top: 1.6 }); rockAt(s * 8.3, 1.3, -42.6, 2.4, 2.8, 2.2); rockAt(s * 8.8, 0.7, -40.8, 1.6, 1.6, 1.5);
    for (let i = 0; i < 3; i++) { const x = s * (5.0 + i * 0.7), z = -36.6 - i * 0.5; put(new THREE.CylinderGeometry(0.05, 0.08, 2.5 + i * 0.3, 7), M.wood, x, 1.25, z, 0, 0.06 * s, 0.08 * (i - 1)); put(boulder(80 + i), M.bone, x, 2.55 + i * 0.12, z, s * 0.3, 0, 0, 0.24, 0.28, 0.3); collide(x - 0.05, 0, z - 0.05, x + 0.05, 2.3, z + 0.05); }   // stakes with skulls on them
  }

  // ---------- north-west: the graveyard and the chapel ----------
  const G = { x0: -46, z0: -29, x1: -19, z1: -14 };
  keepOff(-48.5, -HALF, G.x1 + 0.8, G.z1 + 0.8);
  {   // the chapel: walls standing to different heights, a door, tall windows, a tower with a bell
    const x0 = -38, x1 = -28, z0 = -46, z1 = -31;
    const win = (L, n) => Array.from({ length: n }, (_, i) => { const c = L * (i + 0.5) / n; return [c - 0.45, c + 0.45, 1.3, 3.1]; });
    wall(x0, z1, x1, z1, 4.25, M.stone, { t: 0.6, holes: [[3.8, 6.2, 0, 2.9]] });
    wall(x0, z0, x0, z1 - 0.3, 4.25, M.stone, { t: 0.6, holes: win(14.7, 4), ragged: 0.25 });
    wall(x1, z0, x1, -39.4, 4.0, M.stone, { t: 0.6, holes: win(6.6, 2), ragged: 0.3 }); wall(x1, -37.2, x1, z1 - 0.3, 3.0, M.stone, { t: 0.6, ragged: 0.8 });   // (its east wall came down in the middle: a second way in)
    wall(x0 + 0.3, z0, x1 - 0.3, z0, 4.4, M.stone, { t: 0.6, holes: [[3.6, 5.8, 1.7, 3.6]] });
    for (const [x, z, s] of [[-27.0, -38.4, 1.0], [-26.2, -37.2, 0.7], [-28.9, -36.6, 0.9], [-26.8, -40.2, 1.2], [-29.4, -39.4, 0.6]]) rockAt(x, s * 0.4, z, s * 1.3, s * 0.8, s, true, M.stone);
    for (let i = 0; i < 4; i++) { const z = -44 + i * 3.6; if (i === 2) { put(new THREE.BoxGeometry(6.4, 0.24, 0.24), M.dark, -31.4, 1.5, z, 0.2, 0, 0.42); continue; } box(-33, 4.35, z, 10.4, 0.24, 0.24, M.dark, true, 1.2); put(new THREE.BoxGeometry(5.2, 0.18, 0.18), M.dark, -35.4, 5.3, z, 0, 0, 0.38); if (i !== 1) put(new THREE.BoxGeometry(5.2, 0.18, 0.18), M.dark, -30.6, 5.3, z, 0, 0, -0.38); }
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {   // pews, some of them thrown over
      const x = -33 + s * 2.4, z = -41 + i * 1.75; if ((i * 3 + s) % 5 === 1) continue;
      box(x, 0.4, z, 2.4, 0.08, 0.4, M.dark, true, 1.2); box(x, 0.66, z + 0.2, 2.4, 0.56, 0.07, M.dark, true, 1.2); for (const e of [-1.1, 1.1]) box(x + e, 0.18, z, 0.08, 0.36, 0.4, M.dark, false); shade(x, z, 2.4, 0.5);
    }
    box2(-35.4, 0, z0 + 0.3, -30.6, 0.2, -43.6, M.slab); box2(-34.3, 0.2, -45.4, -31.7, 1.15, -44.5, M.slab); box2(-34.5, 1.15, -45.5, -31.5, 1.28, -44.4, M.slab);
    candles(-33, 1.28, -44.95, 7, 1.1); candles(-35, 0.2, -44.1, 4, 0.3); candles(-31, 0.2, -44.1, 4, 0.3); glows.push([-33, 1.9, -43.8, 0xffa550, 20, 15, 1.4]);
    splat(B, -33, -44.95, 1.3, 1, 1.28); splat(B, -33, -42.2, 2.6, 2); splat(B, -32.4, -33.6, 1.8, 0.4);
    put(clothGeo(1.3, 2.6, 4), M.red, -36.4, 3.0, z0 + 0.36); put(clothGeo(1.3, 2.6, 9), M.red, -29.6, 3.0, z0 + 0.36);
    // the tower on its corner: open below, a deck to climb onto, the bell over it
    const tx = -40.4, tz = -32.6;
    for (const a of [-1, 1]) for (const b of [-1, 1]) { box(tx + a * 1.4, 3.2, tz + b * 1.4, 0.7, 6.4, 0.7, M.stone); shade(tx + a * 1.4, tz + b * 1.4, 0.7, 0.7); }
    box(tx, 3.95, tz, 2.1, 0.3, 2.1, M.dark); for (const s of [-1, 1]) { box(tx + s * 1.4, 3.95, tz, 0.6, 0.5, 2.1, M.stone); box(tx, 3.95, tz + s * 1.4, 2.1, 0.5, 0.6, M.stone); box(tx, 6.15, tz + s * 1.4, 2.1, 0.5, 0.6, M.stone); box(tx + s * 1.4, 6.15, tz, 0.6, 0.5, 2.1, M.stone); }
    put(new THREE.ConeGeometry(2.7, 2.6, 4, 1), M.dark, tx, 7.65, tz, Math.PI / 4); collide(tx - 1.5, 6.4, tz - 1.5, tx + 1.5, 7.2, tz + 1.5);
    put(new THREE.CylinderGeometry(0.22, 0.5, 0.75, 14, 1, true), M.metal, tx, 5.4, tz); put(new THREE.SphereGeometry(0.22, 12, 6, 0, 7, 0, 1.6), M.metal, tx, 5.75, tz); put(new THREE.TorusGeometry(0.5, 0.045, 6, 16).rotateX(Math.PI / 2), M.metal, tx, 5.04, tz); box(tx, 6.05, tz, 2.3, 0.14, 0.14, M.dark, false); collide(tx - 0.3, 5.05, tz - 0.3, tx + 0.3, 5.9, tz + 0.3);
    box(tx - 0.1, 0.6, tz + 2.6, 1.3, 1.2, 1.3, M.stone); box(tx - 1.6, 1.15, tz + 2.6, 1.3, 2.3, 1.2, M.stone); box(tx - 2.6, 1.6, tz + 1.4, 1.2, 3.2, 1.2, M.stone); shade(tx - 1, tz + 2.6, 2.8, 1.3); shade(tx - 2.6, tz + 1.4, 1.2, 1.2);
  }
  {   // the graves in crooked rows, the iron fence round them, two tombs
    const slabs = [0, 1, 2].map((k) => { const s = new THREE.Shape(), w = 0.36, h = [0.95, 0.8, 1.1][k]; s.moveTo(-w, 0); s.lineTo(-w, h - (k === 1 ? 0 : 0.3)); if (k === 0) s.absarc(0, h - 0.36, 0.36, Math.PI, 0, true); else if (k === 1) { s.lineTo(-0.1, h - 0.14); s.lineTo(0.06, h - 0.3); s.lineTo(w, h - 0.42); } else { s.lineTo(-0.2, h - 0.3); s.lineTo(0, h); s.lineTo(0.2, h - 0.3); s.lineTo(w, h - 0.3); } s.lineTo(w, 0); return uvWorld(new THREE.ExtrudeGeometry(s, { depth: 0.15, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1, curveSegments: 7 }).translate(0, 0, -0.075), 2); });
    const mound = new THREE.SphereGeometry(1, 10, 5, 0, 7, 0, 1.57);
    for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) {
      const x = -43.6 + i * 2.55 + (rnd() - 0.5) * 0.3, z = -26.4 + r * 3.1 + (rnd() - 0.5) * 0.4;
      if (Math.abs(x + 32.2) < 1.6 || (i > 6 && r < 2) || rnd() < 0.1) continue;   // (the way to the chapel; the tombs)
      const k = (rnd() * 3) | 0; put(slabs[k], M.slab, x, -0.03, z, (rnd() - 0.5) * 0.24, (rnd() - 0.5) * 0.16, (rnd() - 0.5) * 0.14);
      collide(x - 0.33, 0, z - 0.1, x + 0.33, [0.86, 0.56, 0.86][k], z + 0.1); shade(x, z, 0.8, 0.3);
      if (rnd() < 0.8) put(uvWorld(mound.clone().scale(0.42, 0.16, 0.9), 5), M.mud, x, 0, z + 1.05); else { scatterBones(B, M.bone, x, z + 1, 6, 0.9, 200 + r * 9 + i); put(uvWorld(new THREE.BoxGeometry(0.7, 0.06, 1.7), 1.2), M.dark, x + 0.4, 0.13, z + 1.05, 0.5, 0, 0.1); }
      if (rnd() < 0.13) candles(x, 0, z + 0.3, 2, 0.2);
    }
    const bar = new THREE.BoxGeometry(0.03, 1.5, 0.03), tip = new THREE.ConeGeometry(0.035, 0.14, 4);
    const fence = (ax, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az), n = Math.round(L / 0.3), X = Math.abs(bx - ax) > 0.1; for (let i = 0; i <= n; i++) { if (rnd() < 0.08) continue; const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n; put(bar, M.metal, x, 0.75, z); put(tip, M.metal, x, 1.56, z); } for (const y of [0.25, 1.3]) box((ax + bx) / 2, y, (az + bz) / 2, X ? L : 0.05, 0.05, X ? 0.05 : L, M.metal, false); collide(Math.min(ax, bx) - (X ? 0 : 0.04), 0, Math.min(az, bz) - (X ? 0.04 : 0), Math.max(ax, bx) + (X ? 0 : 0.04), 1.5, Math.max(az, bz) + (X ? 0.04 : 0)); for (const [x, z] of [[ax, az], [bx, bz]]) { box(x, 0.95, z, 0.42, 1.9, 0.42, M.stone); box(x, 1.95, z, 0.54, 0.12, 0.54, M.slab); } };
    fence(G.x0, G.z1, -34, G.z1); fence(-30, G.z1, -24.2, G.z1); fence(-21.6, G.z1, G.x1, G.z1); fence(G.x1, G.z1, G.x1, -19.4); fence(G.x1, -22.4, G.x1, G.z0); fence(G.x0, G.z1, G.x0, G.z0);
    lantern(-34, 2.13, G.z1, 0.9); lantern(-30, 2.13, G.z1, 0.9);
    const tomb = (x, z) => {   // a small house for the dead, its door open
      wall(x - 1.6, z + 1.9, x + 1.6, z + 1.9, 2.5, M.stone, { holes: [[0.85, 2.35, 0, 2.05]] }); wall(x - 1.6, z - 1.9, x + 1.6, z - 1.9, 2.5, M.stone); for (const s of [-1, 1]) wall(x + s * 1.6, z - 1.7, x + s * 1.6, z + 1.7, 2.5, M.stone);
      box(x, 2.6, z, 3.9, 0.2, 4.5, M.slab); gable(x, z, 3.6, 4.2, 2.7, 0.8, 'z', M.slab); shade(x, z, 3.8, 4.4);
      box(x - 1.1, 0.35, z - 0.6, 0.6, 0.7, 1.9, M.slab); scatterBones(B, M.bone, x + 0.4, z - 0.8, 8, 1.2, 300 + z); candles(x - 1.1, 0.7, z - 1.2, 3, 0.15); glows.push([x, 1.2, z - 0.6, 0xffa550, 5, 7, 1.4]);
    };
    tomb(-23.3, -26.0);
  }

  // ---------- north-east: the old mine, a hill you can go through or climb over ----------
  keepOff(21.5, -HALF, HALF, -27);
  {
    const T0 = 4.2, R0 = 2.6;   // the hill's top, the tunnel's roof
    crag(24, -0.1, -HALF, HALF, T0, -43, { keep: 'nse' }); crag(24, -0.1, -43, 34.7, T0, -39.4, { keep: 'n' }); crag(41, -0.1, -43, HALF, T0, -36.6, { keep: 'nse' }); crag(24, -0.1, -36.6, 34.7, T0, -29.5); crag(37.4, -0.1, -36.6, HALF, T0, -29.5, { keep: 'ne' });
    for (const [x0, z0, x1, z1, w, e, n, s] of [[24, -39.4, 34.7, -36.6, 0, 1, 1, 1], [34.7, -43, 41, -36.6, 1, 1, 1, 1], [34.7, -36.6, 37.4, -29.5, 1, 1, 1, 0]]) {   // the tunnel's roof, let into the rock round it
      const o = 0.35; put(cragGeo(x0 - w * o, R0, z0 - n * o, x1 + e * o, T0 - 0.04, z1 + s * o, { deep: 0.15, keep: (w ? 'w' : '') + (e ? 'e' : '') + (n ? 'n' : '') + (s ? 's' : '') }), M.rock); collide(x0, R0, z0, x1, T0, z1);
    }
    crag(32, T0, -HALF, HALF, 6.6, -45.5, { top: 1.2 }); crag(44, T0 - 0.1, -45.5, HALF, 6.2, -38, { top: 1 });   // higher at the back
    const frame = (x, z, along) => { for (const s of [-1, 1]) { const px = along === 'x' ? x : x + s * 1.18, pz = along === 'x' ? z + s * 1.22 : z; box(px, 1.18, pz, 0.24, 2.36, 0.24, M.wood); } box(x, 2.42, z, along === 'x' ? 0.26 : 2.62, 0.26, along === 'x' ? 2.7 : 0.26, M.wood); };
    for (const x of [24.2, 27.4, 30.8, 34.2]) frame(x, -38, 'x'); for (const z of [-36, -32.8, -29.7]) frame(36.05, z, 'z');
    for (let x = 22.4; x < 36; x += 0.75) box(x, 0.03, -38, 0.2, 0.06, 1.3, M.dark, false); for (let z = -37; z < -27.6; z += 0.75) box(36.05, 0.03, z, 1.3, 0.06, 0.2, M.dark, false);
    for (const s of [-0.4, 0.4]) { box2(22, 0.06, -38 + s - 0.03, 36.05 + s, 0.12, -38 + s + 0.03, M.rust, false); box2(36.05 + s - 0.03, 0.06, -38 + s, 36.05 + s + 0.03, 0.12, -27.6, M.rust, false); }
    const tub = (x, z, a) => { const X = a === 'x', w = X ? 1.4 : 0.95, d = X ? 0.95 : 1.4; box(x, 0.68, z, w, 0.7, d, M.rust); box(x, 1.05, z, w + 0.1, 0.07, d + 0.1, M.metal, false); for (const p of [-0.4, 0.4]) for (const q of [-0.42, 0.42]) put(new THREE.CylinderGeometry(0.17, 0.17, 0.07, 12), M.metal, x + (X ? p : q), 0.26, z + (X ? q : p), X ? 0 : Math.PI / 2, Math.PI / 2); for (let i = 0; i < 7; i++) put(boulder(90 + i), M.boulder, x + (rnd() - 0.5) * w * 0.7, 1.08, z + (rnd() - 0.5) * d * 0.6, rnd() * 6, 0, 0, 0.36, 0.28, 0.32); };
    tub(21.4, -38, 'x'); tub(39.2, -42.2, 'x');
    lantern(24.0, 2.15, -36.95, 0.8); lantern(31.0, 2.15, -39.05, 0.8); lantern(38.6, 2.3, -40.4, 1.1); lantern(37.0, 2.15, -29.6, 0.8);
    scatterBones(B, M.bone, 39.4, -38.4, 12, 1.8, 71); splat(B, 38.4, -39.2, 2.6, 1); crate(36.0, -42.2, 0.9); crate(36.95, -42.25, 0.75); barrel(40.4, -37.4); put(new THREE.BoxGeometry(0.05, 0.05, 1.0), M.wood, 36.2, 0.98, -42.2, 0.7);
    rockAt(27.5, 0.6, -28.5, 2.0, 1.2, 1.9); rockAt(29.3, 1.2, -28.6, 1.9, 2.4, 1.8); rockAt(31.0, 1.75, -28.7, 1.8, 3.5, 1.7);   // the way up over it
    rockAt(23.2, 0.8, -34.6, 1.8, 1.6, 2.2); rockAt(23.4, 0.7, -41.6, 1.6, 1.4, 2.0); rockAt(41, 0.8, -28.7, 2.4, 1.6, 1.8); rockAt(45.5, 1.1, -28.4, 2.6, 2.2, 2.0);
    rockAt(28, T0 + 0.35, -33, 1.4, 1.0, 1.6); rockAt(40.2, T0 + 0.3, -33, 1.6, 0.9, 1.3); crate(33.2, -31.4, 0.8, T0 - 0.05);
    // the frame over its mouth, a sheave wheel on top
    for (const s of [-1, 1]) put(new THREE.BoxGeometry(0.22, 4.6, 0.22), M.wood, 25.4, T0 + 1.9, -38 + s * 1.2, 0, -s * 0.2); box(25.4, T0 + 4.0, -38, 0.24, 0.24, 1.6, M.wood); wheelAt(25.4, T0 + 3.4, -38, Math.PI / 2);
  }

  // ---------- east: the hunters' camp ----------
  keepOff(24.5, -17, 44, 5.5);
  {
    const cx = 33.5, cz = -6;
    fires.push({ x: cx, y: 0.16, z: cz, s: 0.8 }); glows.push([cx, 1.0, cz, 0xff7a28, 26, 17, 1.35]);
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; rockAt(cx + Math.cos(a) * 0.85, 0.1, cz + Math.sin(a) * 0.85, 0.4, 0.34, 0.36, false); }
    for (let i = 0; i < 5; i++) put(new THREE.CylinderGeometry(0.07, 0.09, 1.0, 7), M.bark, cx, 0.2, cz, i * 1.26, 1.15); for (let i = 0; i < 12; i++) put(new THREE.DodecahedronGeometry(0.09, 0), i % 3 ? M.ember : M.black, cx + (rnd() - 0.5) * 0.9, 0.08, cz + (rnd() - 0.5) * 0.9, rnd() * 6);
    collide(cx - 0.5, 0, cz - 0.5, cx + 0.5, 0.25, cz + 0.5); shade(cx, cz, 2, 2);
    for (const [x, z, a] of [[cx - 2.3, cz, 'z'], [cx, cz + 2.4, 'x'], [cx + 2.4, cz - 0.4, 'z']]) { put(new THREE.CylinderGeometry(0.26, 0.28, 2.0, 10), M.bark, x, 0.25, z, a === 'x' ? Math.PI / 2 : 0, Math.PI / 2, 0); collide(x - (a === 'x' ? 1 : 0.22), 0, z - (a === 'x' ? 0.22 : 1), x + (a === 'x' ? 1 : 0.22), 0.5, z + (a === 'x' ? 0.22 : 1)); shade(x, z, a === 'x' ? 2 : 0.5, a === 'x' ? 0.5 : 2); }
    // canvas shelters: a ridge pole on two forks, open at both ends. Its cloth holds you
    const tent = (x, z, along, m) => {
      const W = 1.75, H = 2.3, L = 3.4, X = along === 'x', s0 = Math.hypot(W, H);
      for (const s of [-1, 1]) { const g = new THREE.PlaneGeometry(L, s0, 10, 6), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -0.13 * Math.sin((p.getY(i) / s0 + 0.5) * Math.PI) + 0.03 * Math.sin(p.getX(i) * 5 + s)); g.computeVertexNormals(); g.translate(0, s0 / 2, 0).rotateX(-Math.atan2(W, H)).translate(0, 0, W); if (s < 0) g.rotateY(Math.PI); put(g, m, x, 0, z, X ? 0 : Math.PI / 2); }
      for (const e of [-1, 1]) { const px = X ? x + e * (L / 2 - 0.1) : x, pz = X ? z : z + e * (L / 2 - 0.1); box(px, H / 2 + 0.05, pz, 0.09, H + 0.2, 0.09, M.wood, false); }
      box(x, H + 0.02, z, X ? L + 0.4 : 0.09, 0.09, X ? 0.09 : L + 0.4, M.wood, false);
      for (const s of [-1, 1]) for (const [a, b, y0, y1] of [[1.42, 1.72, 0, 0.35], [0.95, 1.42, 0.38, 0.95], [0.5, 0.95, 1.52, 1.62], [0, 0.5, 1.68, 2.25]]) { const lo = Math.min(s * a, s * b), hi = Math.max(s * a, s * b); if (X) collide(x - L / 2, y0, z + lo, x + L / 2, y1, z + hi); else collide(x + lo, y0, z - L / 2, x + hi, y1, z + L / 2); }
      put(new THREE.BoxGeometry(0.7, 0.1, 1.8), M.red, x + (X ? 0.4 : 0.55), 0.06, z + (X ? 0.5 : 0.4), X ? Math.PI / 2 : 0); shade(x, z, X ? L : W * 2, X ? W * 2 : L);
    };
    tent(27.6, -10.2, 'x', M.cloth); tent(29.0, 0.6, 'z', M.cloth); tent(39.6, -11.8, 'z', M.cloth);
    // cages hung from a beam
    const cage = (x, y, z) => { for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; put(new THREE.CylinderGeometry(0.016, 0.016, 1.5, 5), M.metal, x + Math.cos(a) * 0.46, y + 0.8, z + Math.sin(a) * 0.46); } for (const h of [0.06, 0.8, 1.54]) put(new THREE.TorusGeometry(0.46, 0.03, 5, 16).rotateX(Math.PI / 2), M.metal, x, y + h, z); put(new THREE.CylinderGeometry(0.46, 0.46, 0.05, 14), M.rust, x, y + 0.04, z); put(new THREE.ConeGeometry(0.48, 0.4, 12, 1, true), M.metal, x, y + 1.74, z); box(x, y + 2.3, z, 0.03, 0.9, 0.03, M.metal, false); collide(x - 0.36, y, z - 0.36, x + 0.36, y + 1.7, z + 0.36); };
    for (const x of [37.2, 42.6]) { box(x, 2.0, 1.2, 0.26, 4.0, 0.26, M.wood); shade(x, 1.2, 0.5, 0.5); } box(39.9, 4.0, 1.2, 6.2, 0.26, 0.26, M.wood); cage(38.7, 1.15, 1.2); cage(41.1, 0.75, 1.2); scatterBones(B, M.bone, 38.7, 1.2, 5, 0.5, 9, 1.22); scatterBones(B, M.bone, 41.1, 1.2, 6, 0.5, 10, 0.82); splat(B, 41.1, 1.4, 1.8, 2); splat(B, 38.6, 1.1, 1.2, 1);
    // a rack hung with what they caught, a chopping block, the cart
    for (const x of [30.6, 33.4]) for (const s of [-1, 1]) put(new THREE.BoxGeometry(0.09, 2.3, 0.09), M.wood, x, 1.05, -13.4 + s * 0.45, 0, -s * 0.4); box(32, 2.05, -13.4, 3.2, 0.1, 0.1, M.wood); for (let i = 0; i < 6; i++) { put(clothGeo(0.34, 0.9 + rnd() * 0.4, i + 3, 4), i % 2 ? M.red : M.cloth, 30.9 + i * 0.44, 1.5, -13.38, (rnd() - 0.5) * 0.6); } splat(B, 32, -13.2, 2.4, 1.2);
    put(new THREE.CylinderGeometry(0.4, 0.46, 0.6, 12), M.bark, 36.4, 0.3, -13, 0); round(36.4, -13, 0.4, 0, 0.6); shade(36.4, -13, 0.8, 0.8); splat(B, 36.4, -13, 0.6, 1, 0.6); put(new THREE.BoxGeometry(0.04, 0.7, 0.05), M.wood, 36.3, 0.95, -13, 0.6, 0, 0.5); put(new THREE.BoxGeometry(0.03, 0.16, 0.24), M.metal, 36.46, 0.67, -13, 0.6, 0, 0.5);
    cart(36.6, -16.0, 'x'); logPile(42.2, -5.2, 4, 3.4, 'z'); crate(30.8, -9.6, 0.8); crate(30.9, -9.6, 0.6, 0.8); barrel(26.6, -7.0); barrel(27.2, -6.5); crate(26.9, -1.4, 0.9);
  }

  // ---------- south-east: the dead village ----------
  keepOff(17.5, 11.5, 47.5, 46);
  {
    const house = (x0, z0, x1, z1, h, o) => { const t = 0.35; wall(x0, z0, x1, z0, h, o.m, { t, holes: o.n ?? [], ragged: o.r, tile: o.tile }); wall(x0, z1, x1, z1, h, o.m, { t, holes: o.s ?? [], ragged: o.r, tile: o.tile }); wall(x0, z0 + t / 2, x0, z1 - t / 2, h, o.m, { t, holes: o.w ?? [], ragged: o.r, tile: o.tile }); wall(x1, z0 + t / 2, x1, z1 - t / 2, h, o.m, { t, holes: o.e ?? [], ragged: o.r, tile: o.tile }); shade((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0); };
    const D = (c, w = 1.5) => [c - w / 2, c + w / 2, 0, 2.1], Wn = (c, w = 1.0) => [c - w / 2, c + w / 2, 0.95, 1.9];
    // the one with a whole roof: a table, a bed, a lantern on the beam
    house(20, 15, 27, 21, 2.6, { m: M.stone, s: [D(4.6)], n: [Wn(3.5)], w: [Wn(3)], e: [Wn(3)] }); gable(23.5, 18, 7.7, 6.8, 2.6, 1.9, 'x'); box(23.5, 2.5, 18, 6.6, 0.16, 0.16, M.dark); for (const s of [-1, 1]) wallEnd(23.5 + s * 3.5, 18, 6, 2.6, 1.7);
    box(21.6, 0.72, 17.0, 1.5, 0.08, 0.9, M.wood); for (const a of [-0.65, 0.65]) for (const b of [-0.35, 0.35]) box(21.6 + a, 0.34, 17 + b, 0.08, 0.68, 0.08, M.wood, false); candles(21.6, 0.76, 17, 3, 0.3); box(25.9, 0.3, 16.3, 1.0, 0.4, 2.0, M.wood); box(25.9, 0.55, 16.3, 0.9, 0.12, 1.9, M.red, false); lantern(23.5, 2.2, 18, 1.0); splat(B, 24.4, 19, 2.6, 2);
    // one burnt down to its walls
    house(36.5, 14, 43.5, 20.5, 3.0, { m: M.stone, r: 0.7, s: [D(2.2, 1.7)], w: [Wn(3)], n: [Wn(2), Wn(5)], e: [D(4.4)] }); for (const [x, z, a, b] of [[40, 16.8, 0.5, 0.35], [38.6, 18, 2.1, 0.3], [41.6, 18.6, 1.2, 0.5]]) put(new THREE.BoxGeometry(4.2, 0.2, 0.2), M.dark, x, 0.75, z, a, 0, b);
    box(42.8, 1.5, 15, 1.0, 3.0, 1.3, M.stone); box(42.8, 3.8, 15, 0.8, 1.6, 0.9, M.stone); scatterBones(B, M.bone, 39.4, 16, 9, 2.4, 55);
    // the one with an upper floor, open to the square: stairs, half its floor left
    house(20, 35.5, 28, 41.5, 5.0, { m: M.stone, r: 0.32, e: [D(3, 1.7)], n: [D(5.8), Wn(2.2)], w: [Wn(3)], s: [Wn(2), Wn(6)] }); box2(20.2, 2.55, 35.7, 24.6, 2.75, 41.3, M.wood, true, 1.2); for (const z of [36.6, 38.5, 40.4]) box(22.4, 2.45, z, 4.5, 0.2, 0.2, M.dark, false); B.stairs(27.3, 40.6, 'x-', 6, 0.46, 1.1, 2.4, M.wood);
    lantern(23, 2.2, 38.5, 0.9); crate(20.9, 40.6, 0.8, 2.75); barrel(21, 36.4, 2.75); barrel(26.8, 36.3); splat(B, 25.8, 38, 2, 3);
    // a barn: big doors both ends, a loft
    house(36, 34.5, 44, 43.5, 3.2, { m: M.wood, tile: 1.2, w: [D(4.5, 2.6)], e: [Wn(2.2), Wn(6.8)], n: [], s: [D(5.4, 1.7)] }); gable(40, 39, 8.8, 9.9, 3.2, 2.3, 'z', M.dark, 0.1); for (const s of [-1, 1]) wallEnd(40, 39 + s * 4.5, 8, 3.2, 2.1, true);
    box2(36.2, 2.0, 34.7, 43.8, 2.18, 37.6, M.wood, true, 1.2); for (const x of [38, 42]) box(x, 1.0, 37.4, 0.2, 2.0, 0.2, M.wood); crate(43.2, 38.4, 1.0); crate(43.3, 38.3, 0.8, 1.0); lantern(39.8, 2.7, 41, 1.1); for (const [x, z] of [[37, 35.5], [37.1, 36.6], [38.2, 35.4]]) { put(new THREE.CylinderGeometry(0.5, 0.5, 0.9, 12), M.grass, x, 0.5, z, rnd() * 3, Math.PI / 2); collide(x - 0.42, 0, z - 0.42, x + 0.42, 0.95, z + 0.42); }
    // the square: a well under a little roof, lamps, a cart, fences
    const wx = 32, wz = 27.2; put(new THREE.CylinderGeometry(1.05, 1.12, 0.85, 16, 1, true), M.stone, wx, 0.425, wz); put(new THREE.CylinderGeometry(0.8, 0.8, 0.85, 16, 1, true).scale(-1, 1, 1), M.stone, wx, 0.425, wz); put(new THREE.RingGeometry(0.8, 1.07, 16).rotateX(-Math.PI / 2), M.slab, wx, 0.86, wz); put(new THREE.CircleGeometry(0.8, 16).rotateX(-Math.PI / 2), M.black, wx, 0.3, wz); round(wx, wz, 1.05, 0, 0.86); shade(wx, wz, 2.2, 2.2);
    for (const s of [-1, 1]) box(wx + s * 1.0, 1.35, wz, 0.13, 2.7, 0.13, M.wood); box(wx, 1.9, wz, 2.0, 0.1, 0.1, M.wood, false); gable(wx, wz, 2.7, 2.0, 2.55, 0.7, 'x'); box(wx, 1.45, wz, 0.02, 0.85, 0.02, M.cloth, false); put(new THREE.CylinderGeometry(0.16, 0.13, 0.26, 10, 1, true), M.wood, wx, 1.0, wz);
    lampPost(29.4, 23.8, 1, 0, 1.1); lampPost(34.6, 32.4, -1, 0, 1.1); cart(37.6, 25.2, 'z'); barrel(28.2, 21.9); barrel(28.7, 22.4); crate(33.4, 21.4, 0.9); logPile(31.5, 42.6, 3, 2.6, 'x');
    const rail = (ax, az, bx, bz) => { const X = Math.abs(bx - ax) > 0.1, L = Math.hypot(bx - ax, bz - az), n = Math.round(L / 1.6); for (let i = 0; i <= n; i++) put(new THREE.BoxGeometry(0.1, 1.05, 0.1), M.wood, ax + (bx - ax) * i / n, 0.5, az + (bz - az) * i / n, 0, (rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.2); for (const y of [0.42, 0.8]) box((ax + bx) / 2, y, (az + bz) / 2, X ? L : 0.05, 0.11, X ? 0.05 : L, M.wood, false); collide(Math.min(ax, bx) - (X ? 0 : 0.05), 0, Math.min(az, bz) - (X ? 0.05 : 0), Math.max(ax, bx) + (X ? 0 : 0.05), 0.9, Math.max(az, bz) + (X ? 0.05 : 0)); };
    rail(18, 13, 18, 21); rail(18, 34, 18, 44); rail(30.5, 45, 36, 45); rail(46.4, 14, 46.4, 24); rail(46.4, 30, 46.4, 40); splat(B, 31, 30.4, 2.8, 1); splat(B, 34.4, 24.6, 1.8, 3); splat(B, 30.2, 33.4, 2, 5);
  }
  // the triangle of planks under a gable's end (alongX: the wall runs along x)
  function wallEnd(x, z, w, y, h, alongX = false) { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath(); put(uvWorld(new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false }).translate(0, 0, -0.06), 1.2), M.dark, x, y, z, alongX ? 0 : Math.PI / 2); }

  // ---------- south: the hollow trees ----------
  keepOff(-17, 34.5, 9, 48.5);
  {
    const log = (x, z, L, along) => {   // a fallen giant, hollow all through: room for an ape, and for what follows it
      const X = along === 'x', ry = X ? Math.PI / 2 : 0, o = new THREE.CylinderGeometry(1.4, 1.5, L, 18, 6, true), p = o.attributes.position;
      for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.035 * Math.sin(a * 7 + p.getY(i)) + 0.03 * Math.sin(a * 3 + p.getY(i) * 2); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
      o.computeVertexNormals();
      put(o, M.bark, x, 0.85, z, ry, Math.PI / 2, 0); put(new THREE.CylinderGeometry(1.16, 1.16, L, 24, 1, true).scale(-1, 1, 1), M.bark, x, 0.85, z, ry, Math.PI / 2, 0);
      for (const s of [-1, 1]) put(new THREE.RingGeometry(1.08, 1.47, 24), M.wood, X ? x + s * L / 2 : x, 0.85, X ? z : z + s * L / 2, X ? s * Math.PI / 2 : s > 0 ? 0 : Math.PI);
      const c = (a, b, y0, y1) => (X ? collide(x - L / 2, y0, z + a, x + L / 2, y1, z + b) : collide(x + a, y0, z - L / 2, x + b, y1, z + L / 2));
      for (const s of [-1, 1]) { c(Math.min(s * 1.12, s * 1.4), Math.max(s * 1.12, s * 1.4), 0, 1.5); c(Math.min(s * 0.75, s * 1.15), Math.max(s * 0.75, s * 1.15), 1.72, 2.02); } c(-0.75, 0.75, 1.95, 2.25);
      shade(x, z, X ? L : 2.8, X ? 2.8 : L);
    };
    log(-6.5, 41.5, 7.5, 'x'); log(3.8, 43.2, 5, 'z');
    // the stump it broke off: a ring of torn wood round a flat top, roots like steps
    const sx = -13.4, sz = 41.5; const st = new THREE.CylinderGeometry(1.75, 2.15, 1.7, 20, 3), p = st.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), r = Math.hypot(p.getX(i), p.getZ(i)); if (r > 1) { const k = 1 + 0.06 * Math.sin(a * 6) + 0.03 * Math.sin(a * 11); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } } st.computeVertexNormals();
    put(st, M.bark, sx, 0.85, sz); round(sx, sz, 1.85, 0, 1.7); shade(sx, sz, 4.2, 4.2); for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, h = 0.3 + rnd() * 0.8; put(new THREE.ConeGeometry(0.24, h, 5), M.bark, sx + Math.cos(a) * 1.62, 1.68 + h / 2, sz + Math.sin(a) * 1.62, a); }
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + 0.3; put(new THREE.ConeGeometry(0.34, 2.6, 7), M.bark, sx + Math.cos(a) * 2.7, 0.18, sz + Math.sin(a) * 2.7, -a - Math.PI / 2, Math.PI / 2 + 0.12, 0); }
    box(sx + 2.5, 0.4, sz - 1.4, 1.0, 0.8, 1.0, M.wood); candles(sx, 1.7, sz, 6, 0.7); glows.push([sx, 2.3, sz, 0xffa550, 10, 11, 1.4]); splat(B, sx, sz, 1.9, 1, 1.7); scatterBones(B, M.bone, sx, sz, 9, 1.6, 31, 1.7);
    lampPost(-1.6, 39.3, -1, 0, 0.8);
  }

  // ---------- west: the swamp ----------
  keepOff(S.x0 - 1.5, S.z0 - 1, S.x1 + 1, S.z1 + 1);
  {
    const inWater = (x, z, m = 0) => x > S.x0 + m && x < S.x1 - m && z > S.z0 + m && z < S.z1 - m;
    for (let i = 0; i < 64; i++) {   // the shore isn't a straight line: banks of mud reach into the water
      const t = i / 64 * 4, k = t | 0, f = t - k, x = k === 0 ? S.x0 + (S.x1 - S.x0) * f : k === 1 ? S.x1 : k === 2 ? S.x1 - (S.x1 - S.x0) * f : S.x0, z = k === 0 ? S.z0 : k === 1 ? S.z0 + (S.z1 - S.z0) * f : k === 2 ? S.z1 : S.z1 - (S.z1 - S.z0) * f;
      const s = 2.2 + rnd() * 2.6; put(uvWorld(new THREE.SphereGeometry(1, 12, 5, 0, 7, 0, 1.57).scale(s, 0.5, s * (0.6 + rnd() * 0.5)).rotateY(rnd() * 6).translate(x, S.bed - 0.06, z), 5), M.mud);
    }
    // islands, dead trees standing in the water, a sunken boat
    for (const [x, z, r] of [[-40.6, 7.4, 2.4], [-28.4, 22.6, 2.2], [-41.5, 23.4, 2.0], [-27.4, 6.4, 1.7]]) { put(uvWorld(new THREE.SphereGeometry(1, 14, 6, 0, 7, 0, 1.57).scale(r * 1.35, 0.62, r * 1.35).translate(x, S.bed - 0.05, z), 5), M.mud); collide(x - r * 0.72, S.bed - 0.1, z - r * 0.72, x + r * 0.72, 0.06, z + r * 0.72); collide(x - r * 0.98, S.bed - 0.1, z - r * 0.6, x + r * 0.98, -0.06, z + r * 0.6); collide(x - r * 0.6, S.bed - 0.1, z - r * 0.98, x + r * 0.6, -0.06, z + r * 0.98); taken.push([x, z, r]); }
    crate(-40.2, 7.0, 0.8, 0.02); scatterBones(B, M.bone, -28.4, 22.4, 10, 1.8, 61, 0.07); splat(B, -28.4, 22.6, 1.8, 2, 0.06);
    { const x = -33.6, z = 24.2; for (const s of [-1, 1]) { put(new THREE.BoxGeometry(3.4, 0.6, 0.07), M.wood, x, 0.0, z + s * 0.55, 0, s * 0.35, 0.1); } put(new THREE.BoxGeometry(3.2, 0.07, 0.9), M.dark, x, -0.24, z, 0, 0, 0.1); put(new THREE.BoxGeometry(0.07, 0.6, 1.1), M.wood, x + 1.65, 0.2, z, 0, 0, -0.2); box(x - 0.2, 0.13, z, 0.3, 0.06, 1.1, M.wood, false); collide(x - 1.6, -0.4, z - 0.6, x + 1.7, 0.12, z + 0.6); }
    // the boardwalk to the hut on stilts
    const walk = (x0, z0, x1, z1) => { const X = Math.abs(x1 - x0) > Math.abs(z1 - z0), L = X ? x1 - x0 : z1 - z0, n = Math.round(Math.abs(L) / 0.34), w = 1.7; for (let i = 0; i < n; i++) { if (rnd() < 0.05) continue; const a = (i + 0.5) / n * L; put(uvWorld(new THREE.BoxGeometry(X ? 0.29 : w, 0.07, X ? w : 0.29), 1.2), M.wood, X ? x0 + a : x0, 0.165 + rnd() * 0.012, X ? z0 : z0 + a, (rnd() - 0.5) * 0.08, 0, (rnd() - 0.5) * 0.02); } collide(Math.min(x0, x1) - (X ? 0 : w / 2), 0.05, Math.min(z0, z1) - (X ? w / 2 : 0), Math.max(x0, x1) + (X ? 0 : w / 2), 0.2, Math.max(z0, z1) + (X ? w / 2 : 0)); for (let i = 0; i <= Math.abs(L) / 2.4; i++) for (const s of [-1, 1]) { const a = Math.sign(L) * i * 2.4; put(new THREE.CylinderGeometry(0.08, 0.09, 1.15, 7), M.bark, (X ? x0 + a : x0 + s * w / 2), 0.02, X ? z0 + s * w / 2 : z0 + a); } };
    walk(-20.4, 15, -30.4, 15); walk(-29.55, 14.1, -29.55, 8.2);
    const hx = -34, hz = 15;
    for (const a of [-2.3, 2.3]) for (const b of [-2.2, 2.2]) { box(hx + a, 1.3, hz + b, 0.24, 3.4, 0.24, M.wood); } box2(hx - 2.7, 1.05, hz - 2.6, hx + 2.7, 1.25, hz + 2.6, M.wood, true, 1.2); box2(hx + 2.7, 0.2, hz - 0.8, hx + 3.5, 0.72, hz + 0.8, M.wood, true, 1.2); for (const s of [-0.7, 0.7]) box(hx + 3.1, -0.1, hz + s, 0.12, 0.6, 0.12, M.dark, false);
    wall(hx - 2.3, hz - 2.2, hx + 2.3, hz - 2.2, 2.1, M.dark, { t: 0.14, y: 1.25, holes: [[1.7, 2.9, 0.8, 1.6]] }); wall(hx - 2.3, hz + 2.2, hx + 2.3, hz + 2.2, 2.1, M.dark, { t: 0.14, y: 1.25 }); wall(hx - 2.3, hz - 2.1, hx - 2.3, hz + 2.1, 2.1, M.dark, { t: 0.14, y: 1.25, holes: [[1.35, 2.85, 0, 1.9]] }); wall(hx + 2.3, hz - 2.1, hx + 2.3, hz + 2.1, 2.1, M.dark, { t: 0.14, y: 1.25, holes: [[1.35, 2.85, 0, 1.9]] });
    gable(hx, hz, 5.6, 5.4, 3.35, 1.3, 'x', M.dark, 0.08); for (const s of [-1, 1]) wallEnd(hx + s * 2.3, hz, 4.4, 3.3, 1.1); lantern(hx, 2.9, hz, 1.2); lantern(hx + 2.55, 2.9, hz + 1.1, 0.8); box(hx - 1.6, 1.6, hz - 1.6, 1.1, 0.7, 0.8, M.wood); barrel(hx + 1.7, hz + 1.7, 1.25); scatterBones(B, M.bone, hx - 0.6, hz + 1.2, 8, 1.4, 63, 1.25); splat(B, hx + 0.4, hz + 0.4, 1.9, 2, 1.25);
    const reed = blades(8, 0.7, 1.35, 0.016, 5);
    for (let i = 0; i < 230; i++) { const t = rnd() * 4, k = t | 0, f = t - k, o = (rnd() - 0.65) * 3.4, x = k === 0 ? S.x0 + (S.x1 - S.x0) * f : k === 1 ? S.x1 + o : k === 2 ? S.x1 - (S.x1 - S.x0) * f : S.x0 - o, z = k === 0 ? S.z0 - o : k === 1 ? S.z0 + (S.z1 - S.z0) * f : k === 2 ? S.z1 + o : S.z1 - (S.z1 - S.z0) * f; if (Math.abs(z - 15) < 1.6 && x > -31) continue; put(reed, M.reed, x, inWater(x, z) ? -0.3 : -0.02, z, rnd() * 6, 0, 0, 0.7 + rnd() * 0.6); }
    for (const [x, z] of [[-24.6, 4.6], [-37, 4.6], [-43.6, 12.4], [-24.2, 11], [-38.8, 20.2], [-24.4, 19.6], [-44.2, 18.6], [-31.8, 19.6]]) tree(x, z, 4.5 + rnd() * 3, S.bed);
  }
  // blades of dead grass: single triangles that lean out of one spot, lit like the ground they stand on
  function blades(n, h0, h1, w, seed) {
    const r = seeded(seed), pos = [], nrm = [];
    for (let i = 0; i < n; i++) { const a = r() * 6.283, d = r() * 0.12, x = Math.cos(a) * d, z = Math.sin(a) * d, h = h0 + (h1 - h0) * r(), l = h * (0.15 + r() * 0.35), b = r() * 6.283; pos.push(x - Math.sin(b) * w, 0, z + Math.cos(b) * w, x + Math.sin(b) * w, 0, z - Math.cos(b) * w, x + Math.cos(a) * l, h, z + Math.sin(a) * l); for (let k = 0; k < 3; k++) nrm.push(Math.cos(a) * 0.3, 0.95, Math.sin(a) * 0.3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 6), 2)); return g;
  }

  // ---------- the woods between ----------
  // a dead tree: a crooked trunk on its roots, branches you can stand on, bare twigs on top
  function tree(x, z, h, y = 0) {
    const sd = rnd() * 9, trunk = new THREE.CylinderGeometry(0.17, 0.33, h, 9, 7), p = trunk.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = p.getY(i) / h + 0.5, a = Math.atan2(p.getZ(i), p.getX(i)), flare = 1 + 0.55 * Math.max(0, 1 - t * h / 0.55) ** 2 + 0.07 * Math.sin(a * 4 + t * 9 + sd), b = 0.11 * Math.sin(t * 5 + sd) * t; p.setX(i, p.getX(i) * flare + b); p.setZ(i, p.getZ(i) * flare + 0.09 * Math.sin(t * 4 + sd * 2) * t); }
    trunk.computeVertexNormals(); const uv = trunk.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * h / 0.8);
    put(trunk, M.bark, x, y + h / 2, z); collide(x - 0.23, y, z - 0.23, x + 0.23, y + h, z + 0.23); if (!y) shade(x, z, 0.9, 0.9);
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + rnd(); put(new THREE.ConeGeometry(0.11, 0.85, 5), M.bark, x + Math.cos(a) * 0.55, y + 0.05, z + Math.sin(a) * 0.55, -a - Math.PI / 2, Math.PI / 2 + 0.2, 0); }
    const twig = (px, py, pz, a, tilt, l, w = 0.05) => { const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt))); put(new THREE.CylinderGeometry(w * 0.35, w, l, 4).translate(0, l / 2, 0).applyQuaternion(q), M.bark, px, py, pz); };
    const nb = 2 + ((rnd() * 2) | 0);
    for (let k = 0; k < nb; k++) {   // (the box is what you stand on; you see a round branch, thinner at its end)
      const by = y + 1.4 + k * 1.3 + rnd() * 0.6, X = rnd() < 0.5, s = rnd() < 0.5 ? -1 : 1, len = 1.2 + rnd() * 0.8;
      if (by > y + h - 1) break;
      const g = new THREE.CylinderGeometry(0.07, 0.15, len + 0.16, 7), bx = x + (X ? s * (len / 2 + 0.08) : 0), bz = z + (X ? 0 : s * (len / 2 + 0.08));
      put(g, M.bark, bx, by, bz, 0, X ? 0 : s * Math.PI / 2, X ? -s * Math.PI / 2 : 0); collide(bx - (X ? len / 2 : 0.12), by - 0.11, bz - (X ? 0.12 : len / 2), bx + (X ? len / 2 : 0.12), by + 0.11, bz + (X ? 0.12 : len / 2));
      const ex = x + (X ? s * (len + 0.1) : 0), ez = z + (X ? 0 : s * (len + 0.1)), a0 = X ? (s > 0 ? 0 : Math.PI) : s * Math.PI / 2;
      for (let q = 0; q < 3; q++) twig(ex, by, ez, a0 + (q - 1) * 0.7, 0.8 + rnd() * 0.6, 0.6 + rnd() * 0.6, 0.045);
    }
    const tx = x + 0.11 * Math.sin(5 + sd), tz = z + 0.09 * Math.sin(4 + sd * 2);
    for (let k = 0; k < 6; k++) twig(tx, y + h - 0.1 - (k > 2 ? rnd() * 1.4 : 0), tz, k * 1.05 + rnd(), 0.35 + rnd() * 0.8, 1 + rnd() * 1.7, 0.08);
  }
  // the old shack, the watch tower and the walls near the spawn
  {
    const cx = 11, cz = -5, w = 6, d = 5, h = 2.6;
    wall(cx - w / 2, cz - d / 2, cx + w / 2, cz - d / 2, h, M.wood, { t: 0.3, tile: 1.2, holes: [[2.4, 3.6, 1.0, 1.8]] }); wall(cx - w / 2, cz + d / 2, cx + w / 2, cz + d / 2, h, M.wood, { t: 0.3, tile: 1.2, holes: [[2.2, 3.8, 0, 2.0]] }); for (const s of [-1, 1]) wall(cx + s * w / 2, cz - d / 2 + 0.15, cx + s * w / 2, cz + d / 2 - 0.15, h, M.wood, { t: 0.3, tile: 1.2 });
    box(cx, h + 0.12, cz, w + 0.6, 0.24, d + 0.6, M.dark, true, 1.2); crate(cx + w / 2 + 0.7, cz + 1, 0.95); crate(cx + w / 2 + 0.7, cz - 0.2, 1.5); shade(cx, cz, w, d); lantern(cx, 2.35, cz, 0.8); splat(B, cx - 1, cz, 2.2, 1); scatterBones(B, M.bone, cx + 1.6, cz - 1.2, 8, 1.4, 21); barrel(cx - 2.4, cz - 1.9); keepOff(cx - 4, cz - 3.5, cx + 5.4, cz + 4);
  }
  {
    const cx = -13, cz = 3; for (const a of [-1.4, 1.4]) for (const b of [-1.4, 1.4]) { box(cx + a, 2.1, cz + b, 0.26, 4.2, 0.26, M.wood); shade(cx + a, cz + b, 0.4, 0.4); }
    box(cx, 3.3, cz, 3.4, 0.25, 3.4, M.wood, true, 1.2); for (const s of [-1, 1]) { put(new THREE.BoxGeometry(0.1, 3.9, 0.1), M.wood, cx + s * 1.42, 1.65, cz, 0, 0.78); put(new THREE.BoxGeometry(0.1, 3.9, 0.1), M.wood, cx, 1.65, cz + s * 1.42, 0, 0, 0.78); } box(cx - 1.45, 3.9, cz, 0.08, 0.1, 2.8, M.wood, false); box(cx, 3.9, cz + 1.45, 2.8, 0.1, 0.08, M.wood, false);
    gable(cx, cz, 3.6, 3.6, 4.2, 1.1, 'x', M.dark, 0.12); box(cx + 2.6, 0.5, cz, 1, 1, 1.2, M.stone); box(cx + 2.6, 0.8, cz - 1.3, 1, 1.6, 1.2, M.stone); box(cx + 2.6, 1.2, cz - 2.6, 1, 2.4, 1.2, M.stone); shade(cx + 2.6, cz - 1.3, 1, 3.8); keepOff(cx - 2.4, cz - 4, cx + 4, cz + 2.4);
  }
  for (const [cx, cz, len, alongX, h] of [[-5.5, -3, 6, true, 2.4], [-9.5, -17, 5, false, 2.2], [7.5, 5.5, 5, true, 2.6], [16, 9, 6, false, 2.2], [8, -13, 5, false, 2.8], [20, -20, 6, true, 2.2], [-12, 27.5, 6, true, 2.4], [12.5, 35, 6, false, 2.6], [21, -10, 5, false, 2.2]]) {   // broken walls, a gap in the middle of each
    const a = cx - (alongX ? len / 2 : 0), b = cz - (alongX ? 0 : len / 2); wall(a, b, a + (alongX ? len : 0), b + (alongX ? 0 : len), h, M.stone, { t: 0.45, holes: [[len / 2 - 0.85, len / 2 + 0.85, 0, h]], ragged: 0.55 }); shade(cx, cz, alongX ? len : 0.5, alongX ? 0.5 : len); keepOff(a - 0.8, b - 0.8, a + (alongX ? len : 0) + 0.8, b + (alongX ? 0 : len) + 0.8);
  }
  // ---- signposts: which way is what ----
  {
    const words = ['GRAVEYARD', 'MINE', 'CAMP', 'VILLAGE', 'HOLLOW TREES', 'SWAMP', 'DO NOT GO NORTH'], sm = mat(0xffffff, null, { shine: 0, bump: 0.3, grain: 1.5, stain: 0.3, foot: 0 }, { map: signAtlas(words) });
    const post = (x, z, list) => {   // list: [word, the way it points in x, z]
      box(x, 1.05, z, 0.12, 2.1, 0.12, M.wood); shade(x, z, 0.4, 0.4); taken.push([x, z, 0.9]);
      list.forEach(([k, dx, dz], i) => {
        const y = 1.92 - i * 0.31, a = Math.atan2(-dz, dx), w = 1.15, h = 0.26, s = new THREE.Shape(); s.moveTo(-0.16, -h / 2); s.lineTo(w - 0.16, -h / 2); s.lineTo(w, 0); s.lineTo(w - 0.16, h / 2); s.lineTo(-0.16, h / 2); s.closePath();
        put(uvWorld(new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: false }).translate(0, 0, 0.075), 1.2), M.dark, x, y, z, a);
        for (const f of [0, 1]) { const g = new THREE.PlaneGeometry(1.06, 0.205), uv = g.attributes.uv; for (let q = 0; q < 4; q++) uv.setY(q, 1 - (k + 1 - uv.getY(q)) / words.length); put(f ? g.rotateY(Math.PI).translate(0.44, 0, 0.073) : g.translate(0.44, 0, 0.112), sm, x, y, z, a); }
      });
    };
    // (turned a little toward you as you come, or you would only see their edge)
    post(3.4, 14.2, [[1, 0.8, -0.6], [2, 0.95, -0.3], [3, 0.9, 0.45]]); post(-3.4, 14.2, [[0, -0.8, -0.6], [5, -1, 0.05], [4, -0.8, 0.6]]); post(1.7, -17.6, [[6, 0.8, -0.6], [1, 0.95, -0.3], [0, -0.95, 0.3]]);
    post(16.6, 28.6, [[3, 0.6, 0.8]]); post(-17.4, -9.2, [[0, -0.6, 0.8]]); post(-16.4, 13.4, [[5, -0.6, 0.8]]); post(20.4, 0.2, [[2, 0.6, 0.8]]); post(14.6, -28.4, [[1, 0.8, -0.6]]);
  }
  // ---- trails: trodden earth, soft at its edges ----
  for (const t of TRAILS) {
    const c = new THREE.CatmullRomCurve3(t.map(([x, z]) => V(x, 0, z))), L = c.getLength(), n = Math.ceil(L / 0.9), P = c.getSpacedPoints(n);
    for (let from = 0; from < n; from += 8) {   // (in pieces: the map is merged by squares)
      const to = Math.min(n, from + 8), pos = [], uv = [], nrm = [], idx = [];
      for (let i = from; i <= to; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(n, i + 1)], d = V(b.x - a.x, 0, b.z - a.z).normalize(), w = 1.25 + 0.2 * Math.sin(i * 0.9); for (const s of [-1, 1]) { pos.push(P[i].x - d.z * s * w, 0.006, P[i].z + d.x * s * w); uv.push(s * 0.5 + 0.5, i * L / n / 5); nrm.push(0, 1, 0); } if (i < to) { const k = (i - from) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); put(g, M.trail);
    }
  }
  // ---- Shady's skull piles and statues (the models come in later; their colliders are here from the start) ----
  const piles = [], statues = [];
  function pile(x, z, s) {
    const yaw = rnd() * 6; piles.push({ x, z, s, yaw }); taken.push([x, z, 0.5 * s]);
    if (s < 3) { const w = 0.72 * s; collide(x - w / 2, 0, z - w / 2, x + w / 2, Math.min(0.36 * s, 0.66), z + w / 2); }   // (under 0.7 m Bonegrin climbs over)
    else for (const [w, h] of [[0.7, 0.2], [0.46, 0.34]]) collide(x - w * s / 2, 0, z - w * s / 2, x + w * s / 2, h * s, z + w * s / 2);
    splat(B, x, z, 1.5 * s, yaw);
  }
  function statue(x, z, s, yaw, y = 0) {
    const c = Math.abs(Math.cos(yaw)), n = Math.abs(Math.sin(yaw)), e = (w, d, h) => collide(x - (w * c + d * n) / 2 * s, y, z - (w * n + d * c) / 2 * s, x + (w * c + d * n) / 2 * s, y + h * s, z + (w * n + d * c) / 2 * s);
    statues.push({ x, y, z, s, yaw, cols: [e(0.58, 0.64, 0.4), e(0.42, 0.62, 0.96)] }); taken.push([x, z, 0.6 * s]);
    if (!y) splat(B, x + Math.sin(yaw) * 0.4 * s, z + Math.cos(yaw) * 0.4 * s, 0.7 * s, yaw);
  }
  for (const s of [-1, 1]) { pile(s * 6.6, -33.4, 4.2); pile(s * 4.6, -45.6, 1.7); pile(s * 4.4, -40.0, 1.5); statue(s * 5.0, -38.4, 2.7, -s * 0.35); }
  statue(-7.5, 10, 2.6, Math.atan2(7.5, 12)); statue(-31, -13, 2.4, 0.2); statue(-36.4, -16.6, 2.2, 0.9); statue(19.9, -34.8, 2.5, -0.9); statue(46, -20, 2.6, -1.2); statue(32, 34.6, 2.5, -1.9); statue(-20, 32.4, 2.6, 2.4); statue(12, 44, 2.6, -2.6); statue(-46.6, -5, 2.6, 1.4); statue(14.5, 18, 2.4, -1.2);
  pile(-26.6, -33.4, 1.7); pile(-44.4, -44.6, 1.9); pile(39.9, -40.2, 1.4); pile(43.4, -14.4, 1.8); pile(45, 27, 1.7); pile(-9, 45, 1.6); pile(-47.8, 31, 1.8);
  spots(9, (r) => 0.7 + r * 0.3, (x, z, r) => pile(x, z, r * 1.7));
  // ---- trees, rocks, crates, grass, bones ----
  spots(74, 1.7, (x, z) => tree(x, z, 5 + rnd() * 4));
  spots(24, (r) => 0.9 + r * 0.9, (x, z, r) => { const s = r * 1.25; rockAt(x, s * 0.42, z, s * 1.25, s, s); shade(x, z, s * 1.2, s); if (rnd() < 0.5) rockAt(x + s * 0.8, 0.2, z + s * 0.4, 0.55, 0.45, 0.5, false); });
  spots(10, 1.0, (x, z) => { const s = 0.8 + rnd() * 0.4; crate(x, z, s); if (rnd() < 0.5) crate(x + 0.08, z - 0.05, s * 0.75, s); });
  for (let i = 0; i < 44; i++) {   // boulders along the foot of the cliffs
    const k = i % 4, t = ((i >> 2) + rnd()) / 11 * 2 * HALF - HALF, s = 1.3 + rnd() * 2.2, o = HALF - s * 0.35, x = k < 2 ? t : k === 2 ? -o : o, z = k < 2 ? (k ? o : -o) : t;
    if (blocks.some(([x0, z0, x1, z1]) => x + s > x0 && x - s < x1 && z + s > z0 && z - s < z1) || taken.some(([a, b, c]) => Math.hypot(x - a, z - b) < c + s)) continue;
    rockAt(x, s * 0.38, z, s * 1.2, s, s);
  }
  const tufts = [0, 1, 2].map((k) => blades(11, 0.1, 0.3, 0.0075, 11 + k));
  for (let i = 0; i < 900; i++) {
    const x = (rnd() - 0.5) * 2 * (HALF - 1), z = (rnd() - 0.5) * 2 * (HALF - 1);
    if ((x > S.x0 - 1 && x < S.x1 + 1 && z > S.z0 - 1 && z < S.z1 + 1) || offTrail(x, z) < 1.1 || Math.hypot(x, z - 21) < 4 || colliders.some(({ min: a, max: b }) => b.y > 0.02 && a.y < 0.4 && x > a.x - 0.1 && x < b.x + 0.1 && z > a.z - 0.1 && z < b.z + 0.1)) continue;
    for (let q = 0; q < 3; q++) put(tufts[q], M.grass, x + (rnd() - 0.5) * 0.9, -0.01, z + (rnd() - 0.5) * 0.9, rnd() * 6, 0, 0, 0.8 + rnd() * 0.7);
  }
  for (let i = 0; i < 46; i++) { const x = (rnd() - 0.5) * 2 * (HALF - 4), z = (rnd() - 0.5) * 2 * (HALF - 4); if (!free(x, z, 0.6, -5)) continue; splat(B, x, z, 0.9 + rnd() * 1.4, rnd() * 6); if (rnd() < 0.6) scatterBones(B, M.bone, x, z, 4, 1.0, 400 + i); }

  // ---------- the spawn clearing ----------
  box(0, 1.6, 18.6, 0.14, 3.2, 0.14, M.metal, false); box(0, 3.2, 18.9, 0.12, 0.12, 0.7, M.metal, false); put(new THREE.SphereGeometry(0.1, 10, 8), M.lamp, 0, 3.1, 19.2);
  dressLair(B, surface, M, { free, taken });
  safeRing(group, SAFE);
  B.finish(25);
  for (const m of group.children) if (m.isMesh && (m.material === M.water || m.material === M.trail)) m.renderOrder = m.material === M.water ? 2.5 : 0.5;

  // lights: specs for the pool of four (index.html applyMapLights); the fourth goes with you, to the nearest lantern or
  // fire, so apes and monsters are lit by it too (on the map itself their light is baked: surface.js glow)
  const light = (color, i, dist, decay, x, y, z) => { const l = new THREE.PointLight(color, i, dist, decay); l.position.set(x, y, z); return l; };
  const lights = [light(0xffa860, 16, 20, 1.4, 0, 3.0, 19.2), light(0xff2a10, 12, 17, 1.4, DEN.x, 3.0, DEN.z), light(0x8a9acc, 2.6, 0, 0, ...MOON), light(0xffa550, 0, 11, 1.4, 0, 2, 0)];
  surface.bakeVolume(colliders, lights.map((l) => l.position.toArray()), glows);
  const near4 = lights[3]; let going = null;
  function follow(dt, eye) {   // true when it changed: it fades out, goes to the next lamp, fades in there
    let best = null, bd = 13;
    for (const g of glows) { const d = Math.hypot(g[0] - eye.x, (g[1] - eye.y) * 0.5, g[2] - eye.z) - (g === going ? 1.5 : 0); if (d < bd) { bd = d; best = g; } }
    if (best !== going && near4.intensity > 0.05) { near4.intensity *= Math.exp(-7 * dt); return true; }
    if (best !== going) { going = best; near4.intensity = 0; if (best) { near4.position.set(best[0], best[1], best[2]); near4.color.setHex(best[3]); near4.distance = best[5]; near4.decay = best[6]; } return true; }
    const want = going ? going[4] : 0; if (Math.abs(near4.intensity - want) < 0.02) return false;
    near4.intensity += (want - near4.intensity) * (1 - Math.exp(-5 * dt)); return true;
  }
  const ENV = { background: 0x0a0d14, fog: 0.0333, hemi: [0x4a5a80, 0x1c1812, 1.75], far: 52 };
  const stepSky = createNight(group, MOON, ENV.background), stepAir = createAir(group, fires, { n: 80, color: 0x1c222c, box: [9, 5, 9] });
  const lamps = [M.lamp, M.redLamp].map((m) => [m, m.color.clone()]);
  // how far the lamps are on, 0..1 (power.js): the lanterns, what they light, and the fires burn low
  function dim(k) { surface.power.value = 0.06 + 0.94 * k; for (const [m, c] of lamps) m.color.copy(c).multiplyScalar(0.07 + 0.93 * k); stepAir.lit.value = 0.3 + 0.7 * k; }
  let piling = null, standing = null;
  return {
    dim, generator: [12.6, -17.6, 0.6], fallen: [[-3, 8, 0.4], [6, 2, 2.2], [-11, -6, 4.4], [26, -5, 1.1], [1, -20, 3.2], [-28, -25, 5.3], [31, 24, 2.7]],   // (x, z, turn: power.js, fallen.js)
    ...B, MAT: M, lights, safe: SAFE, inSafe: (x, z, pad = 0) => Math.hypot(x - SAFE.x, z - SAFE.z) < SAFE.r + pad,
    piles, statues, loadPiles: () => (piling ??= placePiles(surface, group, piles)), loadStatues: () => (standing ??= placeStatues(surface, group, colliders, statues)),
    spawn: SPAWN, spawnYaw: 0, den: DEN, denYaw: Math.PI,
    wheel: V(0, 0, 15.2), board: V(3.2, 0, 18.6), button: V(-2.6, 0, 20.2),
    env: ENV, step: (dt, eye) => { stepSky(dt, eye); stepAir(dt, eye); return eye ? follow(dt, eye) : false; }, bakeSun: (renderer) => surface.bakeSun(renderer, group, MOON),
    half: HALF, roundTime: 240, id: 'lair', name: 'THE LAIR', color: 0x4a5e86, monster: 0,   // (monster: who hunts here when you are alone, monsters.js)
  };
}

function trailPicture() {   // trodden earth across u, five metres along v
  return canvas(128, 512, (x, w, h) => {
    const r = seeded(91), dot = (px, py, s, c) => { for (const dy of [-h, 0, h]) { const g = x.createRadialGradient(px, py + dy, 0, px, py + dy, s); g.addColorStop(0, `rgba(${c})`); g.addColorStop(1, `rgba(${c.split(',').slice(0, 3)},0)`); x.fillStyle = g; x.fillRect(px - s, py + dy - s, 2 * s, 2 * s); } };
    x.clearRect(0, 0, w, h);
    for (let i = 0; i < 130; i++) dot(w / 2 + (r() - 0.5) * w * 0.46, r() * h, 16 + r() * 16, '92,74,54,0.35');
    for (let i = 0; i < 90; i++) dot(w / 2 + (r() - 0.5) * w * 0.5, r() * h, 3 + r() * 9, r() < 0.5 ? '58,44,32,0.5' : '128,106,80,0.35');
    x.globalCompositeOperation = 'source-atop'; for (let i = 0; i < 260; i++) { x.fillStyle = r() < 0.5 ? 'rgba(40,30,22,0.6)' : 'rgba(150,130,104,0.5)'; x.beginPath(); x.ellipse(r() * w, r() * h, 0.8 + r() * 2.2, 0.6 + r() * 1.6, r() * 3, 0, 7); x.fill(); }
  });
}
