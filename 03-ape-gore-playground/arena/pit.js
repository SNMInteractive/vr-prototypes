// Arena map 1, THE BONE PIT: a fighting pit of old sandstone under a low red sun. A sand floor with a skull
// altar in the middle, two stone bridges to fight on and under, broken pillars and walls for cover, a ruined
// tower in each corner, a dead giant's ribs in front of the north and south gates and a row of prison cells in
// front of the east and west ones, and two steps of stands all round, with a dark gate in the middle of each side.
// The map is the same from opposite sides (most of it repeats every quarter turn), so no start is better than another.
// (Shady, Dec 23: "make the map bigger": the sand went from 40 to 60 m across.)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createBuilder, seeded, scatterBones, splat, clothGeo } from './build.js';
import { createSurface } from '../look/surface.js';
import { dressPit } from './decor.js';
import { TEX } from '../look/textures.js';
import { createAir, createSky } from '../look/fx.js';

const HALF = 30;                      // m, the sand is 60 x 60
const LOW = { d: 3, h: 1.5 }, HIGH = { d: 2.4, h: 3 };   // the stands: depth and height of each step
const GATE = 2;                       // m, half a gate's width
const WALL_H = 7.5;
const TOWER = 22, TOP = 3.2;           // the corner towers: their middle (both ways) and the height of their deck
const CELL = { z0: -23.4, z1: -20.6, top: 2.6 };   // the prison cells: back, front and roof, as seen from the north side
const SUN = [33.6, 36.4, -47.6];   // where the low sun stands (a far light with no falloff)

export function buildPit(parent) {
  const surface = createSurface({ box: [-36, -0.8, -36, 36, 8.4, 36], cell: 0.5, sun: 0, foot: { color: 0x9c6c3c, height: 0.42, amount: 0.9 } });
  const B = createBuilder(parent, 'BonePit', surface);
  const { group, put, round, shade } = B;
  const rnd = seeded(777), mat = surface.mat;
  const both = { side: THREE.DoubleSide };
  const M = {
    sand: mat(0xffffff, TEX.sand(), { shine: 0.1, hard: 10, stain: 0.3, grain: 0.8, grainAmt: 0.14, foot: 0, late: 2 }),
    wall: mat(0xd0a074, TEX.stone(), { top: 0.8, late: 1 }), step: mat(0xe6bd8c, TEX.stone(), { top: 0.75, late: 1 }), dark: mat(0x966c52, TEX.stone(), { top: 0.6 }), drum: mat(0xd0a074, TEX.rock(), { top: 0.5 }),
    wood: mat(0xa87c58, TEX.planks(), { foot: 0.6 }), iron: mat(0x4a4648, null, { shine: 1.1, hard: 26, bump: 0.7, grain: 1.6, stain: 0.7, foot: 0.4 }),
    bone: mat(0xe6dcc2, null, { shine: 0.3, hard: 24, bump: 0.3, grain: 2.2, grainAmt: 0.55, foot: 0.35 }),
    cloth: mat(0xb82a22, TEX.cloth(), { foot: 0 }, both), clothB: mat(0xd89a34, TEX.cloth(), { foot: 0 }, both),
    black: new THREE.MeshBasicMaterial({ color: 0x140806 }), ember: new THREE.MeshBasicMaterial({ color: 0xff8a2c, toneMapped: false }),
  };

  // everything below is laid out once and turned to the four sides (quarter turns keep boxes axis-aligned)
  const turn = (q, x, z) => (q === 0 ? [x, z] : q === 1 ? [-z, x] : q === 2 ? [-x, -z] : [z, -x]);
  const tbox = (q, x0, y0, z0, x1, y1, z1, mat, solid = true, tile = 2) => {
    const [a, b] = turn(q, x0, z0), [c, d] = turn(q, x1, z1);
    B.box2(Math.min(a, c), y0, Math.min(b, d), Math.max(a, c), y1, Math.max(b, d), mat, solid, tile);
  };
  const tcollide = (q, x0, y0, z0, x1, y1, z1) => { const [a, b] = turn(q, x0, z0), [c, d] = turn(q, x1, z1); return B.collide(Math.min(a, c), y0, Math.min(b, d), Math.max(a, c), y1, Math.max(b, d)); };
  const four = (fn) => { for (let q = 0; q < 4; q++) fn(q, -q * Math.PI / 2); };   // (ry that turns a thing with its side)

  const OUT = HALF + LOW.d + HIGH.d;
  B.box2(-OUT, -1, -OUT, OUT, 0, OUT, M.sand, true, 5);
  // the stands: two steps along each side, open at the gate; the corners are filled by the side that ends there
  four((q, ry) => {
    const z = -HALF;
    for (const s of [-1, 1]) {
      const a = s < 0 ? -HALF : GATE, b = s < 0 ? -GATE : HALF;
      tbox(q, a, 0, z - LOW.d, b, LOW.h, z, M.step);
      tbox(q, a, 0, z - LOW.d - HIGH.d, b, HIGH.h, z - LOW.d, M.step);
      tbox(q, a, LOW.h - 0.16, z, b, LOW.h, z + 0.08, M.dark, false);                       // a lip along each step
      tbox(q, a, HIGH.h - 0.16, z - LOW.d, b, HIGH.h, z - LOW.d + 0.08, M.dark, false);
      // steps up to the first stand beside each gate, and from there to the second
      const g0 = s * (GATE + 1.6);
      for (let i = 0; i < 3; i++) tbox(q, Math.min(g0, g0 + s * 1.8), 0, z, Math.max(g0, g0 + s * 1.8), LOW.h * (3 - i) / 4, z + 0.5 * (i + 1) + 0.08 * (i === 0 ? 0 : 0), M.dark);
      for (const g1 of [s * 11.5, s * 22]) for (let i = 0; i < 3; i++) tbox(q, Math.min(g1, g1 + s * 1.8), LOW.h, z - LOW.d, Math.max(g1, g1 + s * 1.8), LOW.h + (HIGH.h - LOW.h) * (3 - i) / 4, z - LOW.d + 0.45 * (i + 1), M.dark);
    }
    // the corner block (this side's right end): as high as the second step, with a brazier tower on it
    tbox(q, HALF, 0, z - LOW.d - HIGH.d, HALF + LOW.d + HIGH.d, HIGH.h, z, M.step);
    tbox(q, HALF + 2.6, HIGH.h, z - 5.0, HALF + 5.0, HIGH.h + 1.3, z - 2.6, M.dark);
    // the outer wall, with battlements
    tbox(q, -OUT, 0, -OUT - 1, OUT + 1, WALL_H, -OUT, M.wall);
    for (let x = -OUT + 0.6; x < OUT; x += 2.6) tbox(q, x, WALL_H, -OUT - 1, x + 1.3, WALL_H + 0.7, -OUT, M.wall, false);
    // the gate: a stone room into the stands with a portcullis at the back; you can stand on its roof
    tbox(q, -GATE - 0.5, 0, z, -GATE, 2.9, z + 0.6, M.wall); tbox(q, GATE, 0, z, GATE + 0.5, 2.9, z + 0.6, M.wall);   // the door posts
    tbox(q, -GATE - 0.5, 2.4, z - 0.02, GATE + 0.5, 3.15, z + 0.62, M.dark);                                          // the lintel
    tbox(q, -GATE, 2.6, z - LOW.d - HIGH.d, GATE, 3, z - 0.02, M.step);                                               // the roof
    tbox(q, -GATE, 0, z - LOW.d - HIGH.d, GATE, 2.6, z - LOW.d - 1.4, M.black);
    for (let i = 0; i < 9; i++) { const [x, zz] = turn(q, -GATE + 0.25 + i * 0.44, z - LOW.d - 1.34); put(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6), M.iron, x, 1.3, zz); }
    for (const y of [0.6, 1.4, 2.2]) tbox(q, -GATE, y, z - LOW.d - 1.39, GATE, y + 0.07, z - LOW.d - 1.29, M.iron, false);
    { const [x, zz] = turn(q, 0, z + 0.64); put(new THREE.SphereGeometry(0.34, 10, 8), M.bone, x, 2.85, zz, ry, 0, 0, 1, 1.05, 0.6);   // a horned skull over the gate
      for (const s of [-1, 1]) {
        const [ex, ez] = turn(q, s * 0.13, z + 0.83); put(new THREE.SphereGeometry(0.09, 7, 6), M.black, ex, 2.88, ez);
        const [hx, hz] = turn(q, s * 0.52, z + 0.62); put(new THREE.ConeGeometry(0.1, 0.62, 6), M.bone, hx, 3.08, hz, ry, 0, -s * 1.0);
      }
      const [jx, jz] = turn(q, 0, z + 0.74); put(new THREE.BoxGeometry(0.34, 0.2, 0.22), M.bone, jx, 2.52, jz, ry); }
    // cloths down the outer wall
    for (const x of [-26, -20.5, -15, -8.5, 8.5, 15, 20.5, 26]) { const [cx, cz] = turn(q, x, -OUT + 0.09); put(clothGeo(1.7, 3.2, 20 + q * 7 + x), Math.abs(x) < 10 || Math.abs(x) === 20.5 ? M.cloth : M.clothB, cx, 5.35, cz, ry); const [rx, rz] = turn(q, x, -OUT + 0.08); put(new THREE.CylinderGeometry(0.05, 0.05, 2.1, 6), M.wood, rx, 6.98, rz, ry, 0, Math.PI / 2); }
    // spikes leaning out from the foot of the stands, in the corners
    for (let i = 0; i < 5; i++) { const [sx, sz] = turn(q, HALF - 0.5 - i * 0.55, z + 0.25); put(new THREE.ConeGeometry(0.07, 1.1, 6), M.wood, sx, 0.45, sz, ry, 0.55, 0); }
  });

  // ---- the middle: the altar, a wide low step, four short pillars with fire bowls ----
  B.box(0, 0.2, 0, 8.4, 0.4, 8.4, M.step); B.box(0, 0.6, 0, 5.6, 0.4, 5.6, M.dark);
  shade(0, 0, 8.4, 8.4);
  const fires = [];
  const bowl = (x, z, y) => {
    put(new THREE.CylinderGeometry(0.42, 0.26, 0.26, 10, 1), M.iron, x, y + 0.13, z);
    for (let i = 0; i < 8; i++) put(new THREE.DodecahedronGeometry(0.09, 0), i % 3 ? M.ember : M.black, x + (rnd() - 0.5) * 0.5, y + 0.26, z + (rnd() - 0.5) * 0.5, rnd() * 6);
    fires.push({ x, y: y + 0.24, z, s: 0.8 });
  };
  for (const [x, z] of [[3.5, 3.5], [-3.5, 3.5], [3.5, -3.5], [-3.5, -3.5]]) { B.box(x, 0.95, z, 0.7, 1.1, 0.7, M.wall); bowl(x, z, 1.5); }
  four((q) => { const [x, z] = turn(q, HALF + 3.8, -HALF - 3.8); bowl(x, z, HIGH.h + 1.3); });
  const pile = { x: 0, z: 0, y: 0.8, s: 3.1 };   // Shady's skull pile, big, on the altar (model loads below)
  B.collide(-1.0, 0.8, -0.8, 1.0, 1.6, 0.8); B.collide(-0.55, 1.6, -0.45, 0.55, 1.95, 0.45);

  // ---- a pillar of drums; h: how much of it still stands; the rest lies beside it ----
  const drum = (r, h = 1) => {   // (its stone runs on in metres, each drum from another part of the picture)
    const c = new THREE.CylinderGeometry(r, r, h, 18), uv = c.attributes.uv, o = rnd();
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 + o, uv.getY(i) * 0.45 + o * 3);
    return c;
  };
  function pillar(x, z, h, whole) {
    B.box(x, 0.18, z, 1.5, 0.36, 1.5, M.dark);
    const r = 0.52;
    for (let y = 0.36; y < h - 0.01; y += 0.9) { const hh = Math.min(0.9, h - y); put(drum(r - (y > 0.4 ? 0.02 : 0)), M.drum, x, y + hh / 2, z, rnd() * 6, 0, 0, 1, hh - 0.03, 1); put(drum(r - 0.05), M.drum, x, y + hh - 0.02, z, 0, 0, 0, 1, 0.05, 1); }
    round(x, z, r, 0.36, h);
    if (whole) B.box(x, h + 0.2, z, 1.4, 0.4, 1.4, M.dark);
    shade(x, z, 1.5, 1.5);
  }
  // ---- each quarter: a bridge end, pillars, walls, a crate stack ----
  four((q, ry) => {
    const at = (x, z) => turn(q, x, z);
    let p = at(9.2, -9.2); pillar(p[0], p[1], 4.4, true);
    p = at(13.4, -5.4); pillar(p[0], p[1], 2.3 + 0.35 * q, false);
    // the drums that fell off it, lying on the sand
    const [fx, fz] = at(15.4, -6.6);
    put(drum(0.5, 1.7), M.drum, fx, 0.48, fz, ry, 0, Math.PI / 2);
    { const [a, b] = at(14.55, -7.05), [c, d] = at(16.25, -6.15); B.collide(Math.min(a, c), 0, Math.min(b, d), Math.max(a, c), 0.93, Math.max(b, d)); }
    shade(fx, fz, q % 2 ? 1 : 1.8, q % 2 ? 1.8 : 1);
    // low broken walls: an L you can crouch behind
    tbox(q, 5.4, 0, -14.6, 8.6, 1.15, -14.05, M.wall); tbox(q, 5.4, 0, -14.05, 5.95, 0.75, -12.6, M.wall);
    tbox(q, 8.6, 0, -14.6, 9.3, 0.6, -14.05, M.wall);
    { const [a, b] = at(7.1, -14.3); shade(a, b, q % 2 ? 0.6 : 3.8, q % 2 ? 3.8 : 0.6); }
    // skulls on stakes by the wall
    for (const [sx, sh] of [[5.7, 0.62], [8.3, 0.5]]) { const [a, b] = at(sx, -14.3); put(new THREE.CylinderGeometry(0.02, 0.03, sh, 5), M.wood, a, 1.15 + sh / 2, b); put(new THREE.SphereGeometry(0.11, 8, 6), M.bone, a, 1.15 + sh, b, ry, 0, 0, 0.95, 0.95, 1.1); }
  });
  // two bridges, across the west and the east side: decks on stone piers, stairs at both ends
  for (const s of [-1, 1]) {
    const x = s * 11.2;
    B.box2(x - 1.1, 2.2, -4.2, x + 1.1, 2.6, 4.2, M.step);
    for (const z of [-3.6, 0, 3.6]) { B.box2(x - 1.0, 0, z - 0.45, x + 1.0, 2.2, z + 0.45, M.wall); shade(x, z, 2, 0.9); }
    for (const sx of [-1, 1]) for (const [a, b] of [[-4.2, -1.5], [1.5, 4.2]]) B.box2(x + sx * 1.1 - 0.12, 2.6, a, x + sx * 1.1 + 0.12, 3.0, b, M.dark);   // parapets, open in the middle
    B.stairs(x, 4.2 + 2.4, 'z-', 5, 0.48, 1.8, 2.12, M.dark); B.stairs(x, -4.2 - 2.4, 'z+', 5, 0.48, 1.8, 2.12, M.dark);
  }
  // ---- the outer ring (called below, once the rest stands) ----
  function outerRing() {
    four((q, ry) => {
      const at = (x, z) => turn(q, x, z);
      // a ruined tower: a room with two doorways toward the middle, a deck on top with a broken parapet, steps up its back
      const a = TOWER - 3, b = TOWER + 3, w = 0.5, door = 0.95, H = TOP - 0.3;
      tbox(q, a, 0, -b, b, H, -b + w, M.wall); tbox(q, b - w, 0, -b + w, b, H, -a, M.wall);                                      // the two closed sides
      for (const [l, r] of [[a, TOWER - door], [TOWER + door, b - w]]) tbox(q, l, 0, -a - w, r, H, -a, M.wall);                   // the side toward the middle
      for (const [l, r] of [[-b + w, -TOWER - door], [-TOWER + door, -a - w]]) tbox(q, a, 0, l, a + w, H, r, M.wall);
      tbox(q, TOWER - door, 2.2, -a - w + 0.02, TOWER + door, H, -a - 0.02, M.dark); tbox(q, a + 0.02, 2.2, -TOWER - door, a + w - 0.02, H, -TOWER + door, M.dark);   // lintels
      tbox(q, a - 0.12, H, -b - 0.12, b + 0.12, TOP, -a + 0.12, M.step);                                                          // the deck
      for (const [x0, z0, x1, z1, h] of [[a, -a - 0.4, a + 1.7, -a, 0.9], [a + 3.4, -a - 0.4, b, -a, 0.55], [a, -b, a + 0.4, -a - 3.6, 0.7], [b - 0.4, -b + 2.2, b, -a - 0.4, 1.1]]) tbox(q, x0, TOP, z0, x1, TOP + h, z1, M.wall);
      for (let i = 0; i < 7; i++) tbox(q, a + i * 0.72, 0, -b - 1.35, a + (i + 1) * 0.72, TOP * (i + 1) / 8, -b - 0.12, M.dark);   // (its last step ends at the deck's far corner)
      tbox(q, a + 5.04, 0, -b - 1.35, b, TOP - 0.02, -b - 0.12, M.dark);
      { const [x, z] = at(TOWER, -TOWER - 0.6); shade(x, z, 6, 7); }
      { const [x, z] = at(b - 0.4, -b + 1.85); tbox(q, b - 0.75, TOP, -b + 1.5, b - 0.05, TOP + 1.25, -b + 2.2, M.wall); bowl(x, z, TOP + 1.25); }
      for (const [x, z] of [[a - 0.9, -TOWER - 1.9], [TOWER + 1.7, -a + 0.8]]) { const [px, pz] = at(x, z); put(new THREE.DodecahedronGeometry(0.42, 0), M.drum, px, 0.2, pz, rnd() * 6); put(new THREE.DodecahedronGeometry(0.24, 0), M.drum, px + 0.5, 0.12, pz + 0.35, rnd() * 6); }   // fallen stones
      // pillars on the open sand, and a long broken wall to hide behind
      let p = at(13.4, -20.6); pillar(p[0], p[1], 5.2, true);
      p = at(-17.6, -13.6); pillar(p[0], p[1], 1.9 + 0.4 * q, false);
      tbox(q, -16.2, 0, -23.6, -12.6, 1.25, -23.05, M.wall); tbox(q, -12.6, 0, -23.6, -10.9, 0.7, -23.05, M.wall); tbox(q, -16.2, 0, -25.2, -15.65, 0.95, -23.6, M.wall);
      { const [x, z] = at(-13.5, -23.3); shade(x, z, q % 2 ? 0.6 : 5.2, q % 2 ? 5.2 : 0.6); }
      for (const [sx, sh, y] of [[-15.6, 0.6, 1.25], [-13.1, 0.45, 1.25]]) { const [x, z] = at(sx, -23.3); put(new THREE.CylinderGeometry(0.02, 0.03, sh, 5), M.wood, x, y + sh / 2, z); put(new THREE.SphereGeometry(0.11, 8, 6), M.bone, x, y + sh, z, ry, 0, 0, 0.95, 0.95, 1.1); }
      if (q % 2) cells(q); else giant(q, ry);
    });
  }
  // the bones of a giant, half sunk in the sand: you walk in under its ribs and can run along its spine
  function giant(q, ry) {
    const at = (x, z) => turn(q, x, z), R = 2.5, TALL = 3.3, tube = 0.15;
    for (let i = 0; i < 7; i++) {
      const z = -25.6 + i * 1.4, k = 1 - 0.035 * (i - 3) ** 2, rx = R * k, short = (i * 5 + q) % 7;   // (short: a rib that broke off)
      for (const s of [-1, 1]) {
        const arc = short === (s > 0 ? 2 : 5) ? 0.75 : Math.PI / 2 + 0.02, up = arc < 1 ? Math.PI / 2 - arc : 0;   // from the spine down; a broken one hangs short of the sand
        const g = new THREE.TorusGeometry(1, tube / R, 6, 9, arc).rotateZ(up), [x, zz] = at(0, z);
        put(g, M.bone, x, 0, zz, ry + (s < 0 ? Math.PI : 0), 0, 0, rx, TALL, R);
        for (let j = 0; j < 4; j++) {   // boxes along the curve, inside the bone's own width
          const a0 = up + (Math.PI / 2 - up) * j / 4, a1 = up + (Math.PI / 2 - up) * (j + 1) / 4, xa = Math.cos(a1) * rx, xb = Math.cos(a0) * rx;
          tcollide(q, s < 0 ? -xb - 0.05 : xa - 0.05, Math.sin(a0) * TALL, z - 0.13, s < 0 ? -xa + 0.05 : xb + 0.05, Math.sin(a1) * TALL, z + 0.13);
        }
      }
    }
    for (let i = 0; i < 18; i++) {   // the spine
      const z = -26.4 + i * 0.6, [x, zz] = at(0, z);
      put(new THREE.CylinderGeometry(0.27, 0.27, 0.46, 9), M.bone, x, TALL + 0.05, zz, ry, Math.PI / 2, 0); put(new THREE.BoxGeometry(0.1, 0.3, 0.26), M.bone, x, TALL + 0.36, zz, ry, -0.3, 0);
    }
    tcollide(q, -0.24, TALL - 0.2, -26.6, 0.24, TALL + 0.32, -15.95);
    // the neck comes down to the skull, which lies on its jaw, looking at the altar
    for (const [y, z] of [[3.0, -15.6], [2.6, -15.1]]) { const [x, zz] = at(0, z); put(new THREE.CylinderGeometry(0.25, 0.27, 0.46, 9), M.bone, x, y, zz, ry, Math.PI / 2 + 0.7, 0); tcollide(q, -0.2, y - 0.25, z - 0.22, 0.2, y + 0.25, z + 0.22); }
    const skull = (geo, m, lx, y, lz, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) => { const [x, z] = at(lx, lz); put(geo, m, x, y, z, ry, rx, rz, sx, sy, sz); };
    const ball = new THREE.SphereGeometry(1, 14, 10);
    skull(ball, M.bone, 0, 1.45, -14.3, 0, 0, 1.0, 0.95, 1.05);
    for (const s of [-1, 1]) skull(ball, M.bone, s * 0.36, 1.68, -13.45, 0, -s * 0.15, 0.44, 0.14, 0.25);   // the brow
    skull(ball, M.bone, 0, 0.85, -13.45, 0, 0, 0.62, 0.6, 0.6);                                           // the muzzle
    for (const s of [-1, 1]) {
      skull(ball, M.black, s * 0.4, 1.4, -13.42, 0, 0, 0.25, 0.23, 0.16); skull(ball, M.black, s * 0.12, 1.02, -12.92, 0, 0, 0.07, 0.12, 0.1);
      skull(new THREE.ConeGeometry(0.1, 0.55, 7), M.bone, s * 0.36, 0.42, -12.98, Math.PI);                // fangs
      skull(new THREE.CylinderGeometry(0.1, 0.12, 1.5, 7), M.bone, s * 0.62, 0.3, -13.7, Math.PI / 2 - 0.1);   // the jaw
    }
    for (let i = 0; i < 6; i++) skull(new THREE.BoxGeometry(0.1, 0.2, 0.09), M.bone, -0.25 + i * 0.1, 0.42, -12.92);
    tcollide(q, -0.85, 0, -14.95, 0.85, 1.9, -13.6); tcollide(q, -0.6, 1.9, -14.75, 0.6, 2.25, -13.85); tcollide(q, -0.5, 0.2, -13.6, 0.5, 1.25, -13.0);
    { const [x, z] = at(0, -14); shade(x, z, 2.2, 2.6); }
  }
  // a row of four cells: open to the middle through a gap in the bars, a flat roof with steps up at one end
  function cells(q) {
    const at = (x, z) => turn(q, x, z), { z0, z1, top } = CELL, W = 3;
    tbox(q, -6.25, 0, z0, 6.25, top - 0.3, z0 + 0.5, M.wall);                                              // the back
    for (let i = 0; i <= 4; i++) { const x = (i - 2) * W; tbox(q, x - 0.25, 0, z0 + 0.5, x + 0.25, top - 0.3, z1, M.wall); }
    tbox(q, -6.4, top - 0.3, z0 - 0.15, 6.4, top, z1 + 0.15, M.step);
    for (let i = 0; i < 4; i++) {
      const x0 = (i - 2) * W + 0.25, left = i % 2;   // the gap: at one side of each cell
      for (let k = 0; k < 4; k++) { const x = left ? x0 + 1.35 + k * 0.33 : x0 + 0.17 + k * 0.33, [bx, bz] = at(x, z1 - 0.2); put(new THREE.CylinderGeometry(0.035, 0.035, top - 0.3, 6), M.iron, bx, (top - 0.3) / 2, bz); tcollide(q, x - 0.03, 0, z1 - 0.23, x + 0.03, top - 0.3, z1 - 0.17); }
      const r0 = left ? x0 + 1.25 : x0, r1 = left ? x0 + 2.5 : x0 + 1.25;
      for (const y of [0.45, 1.75]) tbox(q, r0, y, z1 - 0.24, r1, y + 0.07, z1 - 0.16, M.iron, false);
      const [cx, cz] = at(x0 + 1.25, z0 + 0.56);                                                           // chains on the back wall
      for (const s of [-1, 1]) for (let k = 0; k < 6; k++) { const [lx, lz] = at(x0 + 1.25 + s * 0.4, z0 + 0.54); put(new THREE.TorusGeometry(0.045, 0.012, 4, 8), M.iron, lx, 1.62 - k * 0.075, lz, k * 1.57); }
      splat(B, cx, cz, 1.1, i * 2);
    }
    for (let i = 0; i < 6; i++) tbox(q, 6.4 + (5 - i) * 0.5, 0, z0 + 0.5, 6.4 + (6 - i) * 0.5, top * (i + 1) / 7, z1 - 0.4, M.dark);
    { const [x, z] = at(0, (z0 + z1) / 2); shade(x, z, q % 2 ? 3 : 12.6, q % 2 ? 12.6 : 3); }
  }
  // north and south: a wrecked cart each, on its side
  for (const s of [-1, 1]) {
    const x = -s * 1.8, z = s * 11;
    B.box2(x - 1.3, 0, z - 0.12, x + 1.3, 1.25, z + 0.06, M.wood); B.box2(x - 1.3, 0.1, z + 0.06, x - 1.18, 1.15, z + 0.7, M.wood); B.box2(x + 1.18, 0.1, z + 0.06, x + 1.3, 1.15, z + 0.7, M.wood);
    for (let i = 0; i < 4; i++) B.box2(x - 1.32, 0.16 + i * 0.3, z - 0.15, x + 1.32, 0.2 + i * 0.3, z - 0.12, M.iron, false);
    for (const wx of [-0.85, 0.85]) { put(new THREE.TorusGeometry(0.42, 0.06, 6, 16), M.wood, x + wx, 0.62, z - 0.24); for (let k = 0; k < 4; k++) put(new THREE.BoxGeometry(0.8, 0.05, 0.05), M.wood, x + wx, 0.62, z - 0.24, 0, 0, k * Math.PI / 4); }
    shade(x, z + 0.2, 2.6, 0.9);
  }
  outerRing();
  // old blood, bones
  for (let i = 0; i < 30; i++) { const a = rnd() * 6.283, d = 5.4 + rnd() * 23; splat(B, Math.cos(a) * d, Math.sin(a) * d, 1 + rnd() * 1.6, rnd() * 6); }
  for (const [x, z, n] of [[-27.5, -27.5, 12], [27.8, 27.2, 12], [4.8, 15.8, 8], [-16.5, 9.5, 8], [16, -12, 8], [-6.6, -6.2, 6], [1.2, -8, 5], [-22, 1.8, 10], [22, -4.6, 10], [21, 22.6, 7], [-22.6, -21, 7], [2.4, -24, 6], [-2, 22, 6]]) scatterBones(B, M.bone, x, z, n, 1.7, 100 + x);
  dressPit(B, surface, M, { turn, OUT, HALF, GATE, TOWER, CELL });
  B.finish();

  const stepSky = createSky(group, SUN);

  // Shady's skull pile and his statues (two by the altar steps' ends, guarding north and south gates)
  const loadModels = Promise.all([
    new GLTFLoader().loadAsync('assets/skull-pile.glb').then((g) => {
      const near = g.scene.getObjectByName('SkullPile'), mat = surface.dress(new THREE.MeshLambertMaterial({ map: near.material.map, normalMap: near.material.normalMap }), { foot: 0, shine: 0.2 });
      const m = new THREE.Mesh(near.geometry, mat); m.position.set(pile.x, pile.y, pile.z); m.scale.setScalar(pile.s); group.add(m);
    }),
    new GLTFLoader().loadAsync('assets/statue.glb').then((g) => {
      const near = g.scene.getObjectByName('Statue'), far = g.scene.getObjectByName('Statue_far'), mat = surface.dress(new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xffd8b0 }), { bump: 0.4, grain: 1.3, top: 0.3 });
      for (const [x, z, yaw] of STATUES) {
        const l = new THREE.LOD(); l.addLevel(new THREE.Mesh(near.geometry, mat), 0); l.addLevel(new THREE.Mesh(far.geometry, mat), 12);
        l.position.set(x, 0, z); l.rotation.y = yaw; l.scale.setScalar(2.5); group.add(l);
      }
    }),
  ]).catch((e) => console.warn('arena: pit models failed to load', e));
  const ST = HALF - 2.4, STATUES = [[-4.2, -ST, 0], [4.2, ST, Math.PI], [ST, -4.2, -Math.PI / 2], [-ST, 4.2, Math.PI / 2]];
  for (const [x, z, yaw] of STATUES) {   // (quarter turns: the boxes fit the model, 0.58 x 0.64 at the foot, 0.42 x 0.62 above)
    const s = 2.5, side = Math.abs(Math.sin(yaw)) > 0.5, ext = (w, d) => (side ? [d * s / 2, w * s / 2] : [w * s / 2, d * s / 2]);
    const [a, b] = ext(0.56, 0.62), [c, d] = ext(0.4, 0.5);
    B.collide(x - a, 0, z - b, x + a, 0.4 * s, z + b); B.collide(x - c, 0.4 * s, z - d, x + c, 0.92 * s, z + d);
  }

  const stepAir = createAir(group, fires, { n: 90, color: 0x6a4424, box: [9, 5, 9] });
  // the sky and the dust stay round your eyes, inside what the camera sees
  function step(dt, eye) { stepSky(dt, eye); stepAir(dt, eye); }
  const lights = [[...SUN, 0xffb878, 2.7, 0, 0], [0, 3.6, 0, 0xff8a40, 12, 14, 1.6], [-28, 20, 36, 0x8a6ac8, 0.6, 0, 0]];   // the sun, fire light at the altar, the sky's cool side
  surface.bakeVolume(B.colliders, lights);

  // where weapons lie, where you start, where the fruit can grow: each once per side
  const pads = [], spawns = [], fruit = [];
  const P = (kind, x, y, z) => pads.push({ kind, pos: new THREE.Vector3(x, y, z) });
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  four((q) => {
    let p = turn(q, 0, -18.2); P(q % 2 ? 'katana' : 'sword', p[0], 0, p[1]);
    p = turn(q, 11.6, -12.2); P(q % 2 ? 'axe' : 'pistol', p[0], 0, p[1]);
    p = turn(q, HALF - 3, 3 - HALF); P(q % 2 ? 'pistol' : 'axe', p[0], 0, p[1]);
    p = turn(q, -15, -HALF - 1.5); P('pistol', p[0], LOW.h, p[1]);
    p = turn(q, 5.2, -9.4); P('molotov', p[0], 0, p[1]);
    p = turn(q, 9.2, -17.2); P('dagger', p[0], 0, p[1]);
    p = turn(q, 16, -1.6); spawns.push(V(p[0], 0, p[1]));
    p = turn(q, -13, 2.4 - HALF); spawns.push(V(p[0], 0, p[1]));
    p = turn(q, 0, -HALF - 1.6); spawns.push(V(p[0], 0, p[1]));
    p = turn(q, 14.6, -HALF - 1.5); spawns.push(V(p[0], LOW.h, p[1]));
    p = turn(q, 7, -17.2); spawns.push(V(p[0], 0, p[1]));
    p = turn(q, 7, -13.55); fruit.push(V(p[0], 0, p[1]));              // behind a broken wall
    p = turn(q, HALF - 1.1, 1.1 - HALF); fruit.push(V(p[0], 0, p[1]));            // deep in a corner
    p = turn(q, 1.4, -HALF - 3.8); fruit.push(V(p[0], 0, p[1]));             // at the back of a gate
    p = turn(q, HALF + 1.2, -HALF - 4.6); fruit.push(V(p[0], HIGH.h, p[1]));   // up behind a corner tower
    // the outer ring: the towers (in them and on top), the open sand between
    p = turn(q, TOWER, -TOWER); P(q % 2 ? 'shotgun' : 'katana', p[0], 0, p[1]); P('pistol', p[0], TOP, p[1]);
    p = turn(q, 16.6, -26); P('molotov', p[0], 0, p[1]);
    p = turn(q, -9.4, -26.4); P(q % 2 ? 'dagger' : 'sword', p[0], 0, p[1]);
    p = turn(q, -16.6, -17.4); P(q % 2 ? 'sword' : 'axe', p[0], 0, p[1]);
    p = turn(q, 9.6, -23.2); spawns.push(V(p[0], 0, p[1]));            // (6 a side: 24; a count that 7 divides would put two apes on one spot at the start)
    p = turn(q, TOWER + 2, -TOWER - 2); fruit.push(V(p[0], 0, p[1]));  // in a tower's dark corner
    p = turn(q, -13.4, -24.3); fruit.push(V(p[0], 0, p[1]));           // behind a long broken wall
  });
  for (const s of [-1, 1]) { P('molotov', s * 21.8, 0, s * 4.6); P('axe', s * 22, CELL.top, 0); fruit.push(V(s * 22.6, 0, -s * 4.6)); }   // the cells, and their roof
  P('shotgun', 11.2, 2.6, 0); P('shotgun', -11.2, 2.6, 0);             // on the bridges
  P('shotgun', 0, 0.8, 2.2); pads.push({ kind: 'jawsaw', pos: new THREE.Vector3(0, 0.8, -2.2), wait: 30 });                   // at the altar
  P('bloodglass', 2.3, 0.8, 0); P('bloodglass', -2.3, 0.8, 0);         // the best sword where everyone can see you take it
  fruit.push(V(11.2, 0, 1.9), V(-11.2, 0, -1.9));                      // under the bridges
  // the later weapons (Shady, Dec 23: "add moreeeee weapons"): where, and what lies there on each of the four sides
  for (const [x, z, ...kinds] of [[7.1, -2.5, 'smg', 'crossbow', 'smg', 'rifle'], [13.9, -6.9, 'spear', 'bat', 'spear', 'bat'], [9.1, -6.9, 'cleaver', 'grenade', 'cleaver', 'grenade'],
    [3.1, -5.3, 'hammer', 'scythe', 'disc', 'crossbow'], [4.3, -13.7, 'grenade', 'disc', 'grenade', 'flamer'], [11.5, -2.5, 'rocket', 'scythe', 'flamer', 'hammer'],
    // the outer ring: by the giant's ribs and the cells, the open sand, and the towers' decks (the rifle sees the whole pit from there)
    [2.5, -25, 'flamer', 'hammer', 'scythe', 'spear'], [-20.5, -28.5, 'grenade', 'cleaver', 'grenade', 'smg'], [-6.5, -20.5, 'disc', 'crossbow', 'bat', 'grenade'], [-12.5, -21.5, 'smg', 'spear', 'crossbow', 'disc'], [7.5, -28.5, 'cleaver', 'rocket', 'hammer', 'bat']]) kinds.forEach((kind, q) => { const p = turn(q, x, z); P(kind, p[0], 0, p[1]); });
  four((q) => { const p = turn(q, TOWER - 1.8, 1.8 - TOWER); P('rifle', p[0], TOP, p[1]); });
  return {
    ...B, name: 'THE BONE PIT', step, pads, spawns, fruit, loadModels,
    fires,
    env: { background: 0xb45a34, fog: [24, 96], far: 112, hemi: 1.25, hemiColors: [0xe4bcc4, 0x7a4a34] },
    lights,
    bakeSun: (renderer) => surface.bakeSun(renderer, group, SUN),
  };
}
