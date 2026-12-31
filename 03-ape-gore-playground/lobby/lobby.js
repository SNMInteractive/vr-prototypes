// The lobby: where everyone starts (Shady's blueprint, Dec 12). Rooms are purple on his plan, halls grey:
//   - the main lobby (south): the room-code computer, the dye station where you dip a hand in a paint
//     bucket to change your coat, a mirror to see it, and a board that lists every ape in this lobby;
//   - a hall north from the lobby, with a side hall west (sign: MODE ROOM) to the mode room, where the
//     big buttons take you to the playground or Bonegrin's map;
//   - at the end of the north hall, past the foyer, the cosmetics store (lobby/store.js): a big hall with
//     sections for the head, the face and the back, a mirror on a stage, a balcony (bigger since Dec 24);
//   - west of the foyer the monster store (lobby/monsters.js): buy a monster with coins, equip it.
// Shady's boombox by the south wall plays his music (lobby/boombox.js).
// Decoration: torches, vines, crates, barrels, skull piles (Shady's model), wanted posters, log stairs
// to a ledge, jungle plants, a rug, and a placeholder Christmas tree where Shady's tree model will go.
// The look is the game's own: chunky low-poly shapes, flat Lambert colours, canvas textures, no assets
// but the skull pile. Every collider is an axis-aligned box like the other maps'. Static pieces are
// merged into one mesh per material, so the whole lobby is a few dozen draw calls.
// +z is south, -z north; spawn faces north (yaw 0), toward the hall.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createSurface } from '../look/surface.js';
import { TEX, seeded } from '../look/textures.js';
import { createAir } from '../look/fx.js';
import { buildBoombox } from './boombox.js';
import { buildStore } from './store.js';
import { dressLobby } from './decor.js';
import { buildMonsterStore } from './monsters.js';
import { buildTrophies } from './trophies.js';
import { makeSign, letters, handLine, daub, hewn, weave, wobble, createScribbles, leafShape, PAINT, THIN, MARKER, TYPED } from '../look/handmade.js';

// ---- layout (m) ----
const LOBBY = { x0: -8, x1: 8, z0: -7, z1: 7, h: 5 };
const HALL = { x0: -1.4, x1: 1.4, z0: -21, z1: -7, h: 3.5 };          // lobby -> store
const SIDE = { x0: -12, x1: -1.4, z0: -15.4, z1: -12.6, h: 3.5 };     // hall -> mode room
const MODE = { x0: -24, x1: -12, z0: -20, z1: -8, h: 5 };
const FOYER = { x0: -5, x1: 5, z0: -27, z1: -21, h: 4.5 };            // in front of the store
const ENTRY = { x0: -5, x1: 5, z0: -29.2, z1: -27, h: 4.5 };          // the store's front room (its floor runs under the foyer's wall)
const STORE = { x0: -11, x1: 11, z0: -47, z1: -29.4, h: 6.2 };        // the cosmetics store (Shady, Dec 23: "bigger and better")
const STORE_ARCH = { x0: -2.2, x1: 2.2, h: 2.7 };                     // front room -> store
const BEASTS = { x0: -15, x1: -5, z0: -28.4, z1: -21.2, h: 4.5 };     // the monster store (its floor runs under the foyer's wall)
const BEAST_DOOR = { z0: -25.4, z1: -22.8, h: 2.9 };
const STORE_DOOR = { x0: -1.2, x1: 1.2, h: 2.9 };
const T = 0.4;                                                         // wall thickness
export const LOBBY_SPAWN = new THREE.Vector3(0, 0, 3.5);
// the dye station's paint (your coat): the first is the game's own blue
export const DYES = [0x4f5f73, 0x5a7ec0, 0xc8423a, 0xd8843a, 0xd8c040, 0x7ac048, 0x3a9a58, 0x2fa0a0, 0x8a5ad0, 0xd86aa8, 0x8a5a3a, 0x8a8e96, 0x34343a, 0xe8e4dc];
export const DYE_NAMES = ['SLATE', 'BLUE', 'RED', 'ORANGE', 'YELLOW', 'LIME', 'GREEN', 'TEAL', 'PURPLE', 'PINK', 'BROWN', 'GREY', 'BLACK', 'WHITE'];

export { seeded };
export function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const R = seeded(1212);
const PIC = {
  // woven by hand: the rings wander, the dye is uneven, a fringe all round it
  rug: canvas(1024, 1024, (x, n) => {
    const c = n / 2, r = seeded(61), ring = (k, col) => { x.fillStyle = col; x.beginPath(); for (let i = 0; i <= 60; i++) { const a = i / 60 * 6.2832, q = n * k * (1 + Math.sin(a * 3 + k * 40) * 0.008); x.lineTo(c + Math.cos(a) * q, c + Math.sin(a) * q); } x.fill(); };
    for (let i = 0; i < 230; i++) { const a = (i + r() * 0.6) / 230 * 6.2832, l = 0.478 + r() * 0.018; handLine(x, c + Math.cos(a) * n * 0.45, c + Math.sin(a) * n * 0.45, c + Math.cos(a + (r() - 0.5) * 0.03) * n * l, c + Math.sin(a) * n * l, 5, i % 7 ? '#d8c69a' : '#a88a58', i); }
    for (const [k, col] of [[0.46, '#6c241c'], [0.436, '#c08a34'], [0.405, '#6c241c'], [0.32, '#24574a'], [0.27, '#c08a34'], [0.232, '#6c241c']]) ring(k, col);
    for (let i = 0; i < 31; i++) { const a = i / 31 * 6.2832; x.save(); x.translate(c + Math.cos(a) * n * 0.363, c + Math.sin(a) * n * 0.363); x.rotate(a + (r() - 0.5) * 0.2); x.fillStyle = i % 3 ? '#c08a34' : '#dccba0'; x.beginPath(); x.moveTo(-24, 0); x.lineTo(0, -15 - r() * 4); x.lineTo(24, 0); x.lineTo(0, 15 + r() * 4); x.fill(); x.restore(); }
    for (let i = 0; i < 44; i++) { const a = i / 44 * 6.2832; daub(x, c + Math.cos(a) * n * 0.295, c + Math.sin(a) * n * 0.295, 8 + r() * 3, '#dccba0', i); }
    daub(x, c, c + 46, 84, '#dccba0', 5);   // a paw print in the middle
    for (const [dx, dy, q] of [[-104, -62, 34], [-38, -122, 38], [42, -118, 36], [108, -56, 33]]) daub(x, c + dx, c + dy, q, '#dccba0', q);
    x.globalCompositeOperation = 'source-atop'; weave(x, n, n, 8, 1.5); x.globalCompositeOperation = 'source-over';
    wobble(x.canvas, 7, 1, 2);
  }),
};

// a box with UVs from world position (texture tiles every `tile` metres on every face)
export function uvWorld(geo, tile = 1) {
  const p = geo.attributes.position, nrm = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(nrm.getX(i)), ay = Math.abs(nrm.getY(i));
    let u, v;
    if (ay > 0.5) { u = p.getX(i); v = p.getZ(i); } else if (ax > 0.5) { u = p.getZ(i); v = p.getY(i); } else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, u / tile, v / tile);
  }
  return geo;
}

export function buildLobby(G) {
  const group = new THREE.Group();
  group.name = 'Lobby';
  G.scene.add(group); G.doze(group);
  const colliders = [];
  const surface = createSurface({ box: [MODE.x0 - 0.6, -0.4, STORE.z0 - 0.6, STORE.x1 + 0.6, STORE.h + 0.5, LOBBY.z1 + 0.6], cell: 0.3, glow: true, foot: { color: 0x33261a, height: 0.4, amount: 0.7 } });
  const mat = surface.mat, two = { side: THREE.DoubleSide };
  const lam = (color, extra = {}) => surface.dress(new THREE.MeshLambertMaterial({ color, ...extra }), { foot: 0 });
  const LEAF = { shine: 0.35, hard: 20, bump: 0.5, grain: 2.4, grainAmt: 0.8, foot: 0 };
  const MAT = {
    floor: mat(0xffe2c8, TEX.boards(), { shine: 0.3, hard: 26, stain: 0.45, foot: 0, late: 2 }), stone: mat(0xccbca6, TEX.stone(), { late: 1 }), beam: mat(0xa08a78, TEX.planks(), { foot: 0, late: 1 }),
    hallFloor: mat(0xd8ccc0, TEX.flags(), { shine: 0.35, hard: 26, foot: 0, late: 2 }), wood: mat(0xe0b890, TEX.planks(), { shine: 0.2, foot: 0.5 }), woodDark: mat(0x947a68, TEX.planks(), { foot: 0.5 }), bark: mat(0xc89a70, TEX.bark(), { foot: 0.3 }),
    crate: mat(0xffffff, TEX.box(), { stain: 0.45 }), metal: mat(0x44464a, null, { shine: 0.9, hard: 26, bump: 0.5, grain: 1.5, foot: 0.3 }), iron: mat(0x33353a, null, { shine: 0.9, hard: 26, bump: 0.6, grain: 1.6, foot: 0.3 }),
    leaf: mat(0x3f8a3a, null, LEAF, two), leafDark: mat(0x2a6430, null, LEAF, two), vine: mat(0x35602a, null, LEAF),
    brick: mat(0xf2b496, TEX.brick(), { shine: 0.2, late: 1 }), cave: mat(0x8c7a78, TEX.cliff(), { shine: 0.3, late: 1 }), panel: mat(0x6f9a8c, TEX.planks(), { shine: 0.25, late: 1 }),   // (the mode room, the monsters' store, the cosmetics store)
    pot: mat(0xa85a38, null, { bump: 0.5, grain: 1.5, grainAmt: 0.6, stain: 0.6, foot: 0.7 }), bone: mat(0xe0d6bc, null, { shine: 0.3, hard: 24, bump: 0.3, grain: 2.2, foot: 0.35 }), rock: mat(0xb0aaa0, TEX.cliff()), white: mat(0xe8e4dc, null, { foot: 0 }),
    needles: mat(0x2a6a3a, null, { ...LEAF, bump: 1.2, grain: 3, grainAmt: 1.2 }), gold: mat(0xe8b830, null, { shine: 1.6, hard: 34, bump: 0.3, grain: 1.8, foot: 0 }, { emissive: 0x3a2400 }), red: mat(0xb82a26, null, { shine: 0.4, foot: 0 }), paper: mat(0xf0e6c8, null, { foot: 0 }),
  };
  for (const m of [MAT.stone, MAT.hallFloor, MAT.brick, MAT.cave]) m.userData.tile = 2;
  MAT.floor.userData.tile = 2.5;   // (metres to a repeat; the rest: 1)

  // ---- static geometry, merged per material at the end ----
  const lobbyBins = new Map(), storeBins = new Map();   // material -> [geometry]; the cosmetics store's apart, so each is only drawn when it is in view
  let bins = lobbyBins;
  const _m = new THREE.Matrix4(), _e = new THREE.Euler(), _qq = new THREE.Quaternion(), _s = new THREE.Vector3();
  function put(geo, mat, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) {
    _m.compose(_s.set(x, y, z), _qq.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s));
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(_m);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!bins.has(mat)) bins.set(mat, []);
    bins.get(mat).push(g);
  }
  const collide = (x0, y0, z0, x1, y1, z1) => colliders.push({ min: new THREE.Vector3(x0, y0, z0), max: new THREE.Vector3(x1, y1, z1) });
  // a solid box (centre, size), world-tiled texture, a collider unless solid=false
  function box(cx, cy, cz, sx, sy, sz, mat, solid = true, tile = mat.userData.tile ?? 1) {
    const g = uvWorld(new THREE.BoxGeometry(sx, sy, sz).translate(cx, cy, cz), tile);
    put(g, mat);
    if (solid) collide(cx - sx / 2, cy - sy / 2, cz - sz / 2, cx + sx / 2, cy + sy / 2, cz + sz / 2);
  }
  const box2 = (x0, y0, z0, x1, y1, z1, mat, solid = true) => box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, mat, solid);

  // ---- rooms: floor, ceiling, walls with openings ----
  // gaps: { n|s|e|w: [[from, to, height], ...] } along the wall (x for n/s, z for e/w); skip: sides with no wall
  function room(r, floorMat, gaps = {}, skip = [], wallMat = MAT.stone) {
    box2(r.x0, -1, r.z0, r.x1, 0, r.z1, floorMat);
    // (a side with no wall: the ceiling and the other walls stop at the room's edge there, so nothing pokes
    // into the next room or hall: those stubs z-fought with the door frames, Shady's playtest, Dec 12)
    const ext = (side) => (skip.includes(side) ? 0 : T);
    box2(r.x0 - ext('w'), r.h, r.z0 - ext('n'), r.x1 + ext('e'), r.h + T, r.z1 + ext('s'), MAT.beam);
    const wall = (side) => {
      if (skip.includes(side)) return;
      const alongX = side === 'n' || side === 's';
      const a0 = alongX ? r.x0 - ext('w') : r.z0 - ext('n'), a1 = alongX ? r.x1 + ext('e') : r.z1 + ext('s');
      const fixed = { n: [r.z0 - T, r.z0], s: [r.z1, r.z1 + T], w: [r.x0 - T, r.x0], e: [r.x1, r.x1 + T] }[side];
      const seg = (b0, b1, y0, y1) => {
        if (b1 - b0 < 1e-3 || y1 - y0 < 1e-3) return;
        if (alongX) box2(b0, y0, fixed[0], b1, y1, fixed[1], wallMat); else box2(fixed[0], y0, b0, fixed[1], y1, b1, wallMat);
      };
      let at = a0;
      for (const [g0, g1, gh] of (gaps[side] || []).slice().sort((p, q) => p[0] - q[0])) {
        seg(at, g0, -0.5, r.h);
        seg(g0, g1, gh, r.h);   // lintel
        at = g1;
      }
      seg(at, a1, -0.5, r.h);
    };
    for (const s of ['n', 's', 'e', 'w']) wall(s);
    // dark wood skirting and ceiling beams so the rooms don't read as plain boxes
    if (!skip.includes('n')) box2(r.x0, 0, r.z0, r.x1, 0.18, r.z0 + 0.04, MAT.woodDark, false);
    if (!skip.includes('s')) box2(r.x0, 0, r.z1 - 0.04, r.x1, 0.18, r.z1, MAT.woodDark, false);
    if (!skip.includes('w')) box2(r.x0, 0, r.z0, r.x0 + 0.04, 0.18, r.z1, MAT.woodDark, false);
    if (!skip.includes('e')) box2(r.x1 - 0.04, 0, r.z0, r.x1, 0.18, r.z1, MAT.woodDark, false);
  }
  const H = HALL.h;
  room(LOBBY, MAT.floor, { n: [[HALL.x0, HALL.x1, H]] });
  room(HALL, MAT.hallFloor, { w: [[SIDE.z0, SIDE.z1, H]] }, ['n', 's']);
  room(SIDE, MAT.hallFloor, {}, ['e', 'w']);
  room(MODE, MAT.floor, { e: [[SIDE.z0, SIDE.z1, H]] }, [], MAT.brick);
  room(FOYER, MAT.hallFloor, { s: [[HALL.x0, HALL.x1, H]], n: [[STORE_DOOR.x0, STORE_DOOR.x1, STORE_DOOR.h]], w: [[BEAST_DOOR.z0, BEAST_DOOR.z1, BEAST_DOOR.h]] });
  room(BEASTS, MAT.hallFloor, {}, ['e'], MAT.cave);
  room(ENTRY, MAT.floor, {}, ['n', 's'], MAT.panel);
  room(STORE, MAT.floor, { s: [[STORE_ARCH.x0, STORE_ARCH.x1, STORE_ARCH.h]] }, [], MAT.panel);
  box2(STORE_ARCH.x0, -1, STORE.z1 - 0.03, STORE_ARCH.x1, 0.012, ENTRY.z0 + 0.03, MAT.woodDark);   // the sill between their floors
  // beams across the big rooms' ceilings, cut by hand (their ends and tops go on into the walls)
  const beam = (x0, y0, z0, x1, y1, z1, m = MAT.woodDark) => put(hewn(x0, y0, z0, x1, y1, z1, 1, 0.035), m);
  for (let x = LOBBY.x0 + 2; x < LOBBY.x1; x += 4) beam(x - 0.15, LOBBY.h - 0.35, LOBBY.z0 - 0.05, x + 0.15, LOBBY.h + 0.05, LOBBY.z1 + 0.05);
  for (let z = MODE.z0 + 3; z < MODE.z1; z += 3) beam(MODE.x0 - 0.05, MODE.h - 0.35, z - 0.15, MODE.x1 + 0.05, MODE.h + 0.05, z + 0.15);
  for (let z = HALL.z0 + 1; z < HALL.z1; z += 2.5) beam(HALL.x0 - 0.05, H - 0.25, z - 0.12, HALL.x1 + 0.05, H + 0.05, z + 0.12);
  for (let x = SIDE.x0 + 1; x < SIDE.x1; x += 2.5) beam(x - 0.12, H - 0.25, SIDE.z0 - 0.05, x + 0.12, H + 0.05, SIDE.z1 + 0.05);
  // wooden door frames where the halls meet the rooms
  // (posts and lintel sit inside the opening and stand 3 cm proud of both wall faces: no face shares a plane with the stone)
  const FW = 0.14, FD = T / 2 + 0.03;
  // (what you see is cut by hand, 4 cm on into the wall behind it; what you hit is the straight box it was)
  const post = (x0, y0, z0, x1, y1, z1, [a, b, c, d]) => { put(hewn(x0 - a, y0 - 0.03, z0 - c, x1 + b, y1 + 0.03, z1 + d, 1, 0.022), MAT.wood); collide(x0, y0, z0, x1, y1, z1); };
  const frameZ = (z, x0, x1, h) => { post(x0, 0, z - FD, x0 + FW, h, z + FD, [0.04, 0, 0, 0]); post(x1 - FW, 0, z - FD, x1, h, z + FD, [0, 0.04, 0, 0]); post(x0 - 0.12, h - 0.18, z - FD - 0.012, x1 + 0.12, h, z + FD + 0.012, [0, 0, 0, 0]); };
  const frameX = (x, z0, z1, h) => { post(x - FD, 0, z0, x + FD, h, z0 + FW, [0, 0, 0.04, 0]); post(x - FD, 0, z1 - FW, x + FD, h, z1, [0, 0, 0, 0.04]); post(x - FD - 0.012, h - 0.18, z0 - 0.12, x + FD + 0.012, h, z1 + 0.12, [0, 0, 0, 0]); };
  frameZ(LOBBY.z0 - T / 2, HALL.x0, HALL.x1, H);
  frameZ(FOYER.z1 + T / 2, HALL.x0, HALL.x1, H);
  frameZ(FOYER.z0 - T / 2, STORE_DOOR.x0, STORE_DOOR.x1, STORE_DOOR.h);
  frameZ(STORE.z1 + T / 2, STORE_ARCH.x0, STORE_ARCH.x1, STORE_ARCH.h);
  frameX(FOYER.x0 - T / 2, BEAST_DOOR.z0, BEAST_DOOR.z1, BEAST_DOOR.h);
  frameX(MODE.x1 + T / 2, SIDE.z0, SIDE.z1, H);
  frameX(HALL.x0 - T / 2, SIDE.z0, SIDE.z1, H);

  // ---- signs: painted by hand on planks, tin or cardboard (look/handmade.js) ----
  const dynamic = [];   // meshes that aren't merged (signs, boards, buckets, flames)
  const sign = (lines, w, h, opts = {}) => makeSign(lines, w, h, { surface, ...opts });
  const YELLOW = '#e9b53c', CREAM = '#eadfbe', RED = '#c2402a';
  function place(obj, x, y, z, ry = 0) { obj.position.set(x, y, z); obj.rotation.y = ry; group.add(obj); dynamic.push(obj); return obj; }
  // the way a sign (a plane faces +z) or a torch looks: ry = 0 faces south, PI north, PI/2 east, -PI/2 west
  const FACE = { south: 0, north: Math.PI, east: Math.PI / 2, west: -Math.PI / 2 };

  // the big welcome board on the lobby's north wall, over the hall
  place(sign([{ text: 'APE LOBBY', size: 235, color: YELLOW }], 4.0, 1.12), 0, H + 0.72, LOBBY.z0 + 0.02, FACE.south);
  // the hall: arrows to the mode room and the store
  place(sign([{ text: '← MODE ROOM', size: 86, color: CREAM }], 1.9, 0.5, { bg: '#7c2d20', tilt: 2 }), HALL.x1 - 0.02, 2.2, (SIDE.z0 + SIDE.z1) / 2, FACE.west);
  place(sign([{ text: 'MODE ROOM', size: 88, color: CREAM }], 1.9, 0.42, { bg: '#7c2d20' }), HALL.x0 - T - 0.03, H - 0.45, (SIDE.z0 + SIDE.z1) / 2, FACE.east);
  place(sign([{ text: 'shops ↑', size: 84, font: MARKER }], 1.3, 0.42, { style: 'card', tilt: 3 }), HALL.x0 + 0.02, 1.95, -9.5, FACE.east);
  place(sign([{ text: 'MODES ↑', size: 92, color: YELLOW }, { text: 'SHOPS ↑', size: 72, color: CREAM }], 1.4, 0.7, { tilt: 2 }), HALL.x1 - 0.02, 2.0, -9.5, FACE.west);
  // inside the mode room
  place(sign([{ text: 'WHERE TO?', size: 200, color: YELLOW }], 3.4, 1.0, { bg: '#274a44' }), (MODE.x0 + MODE.x1) / 2, 3.6, MODE.z0 + 0.02, FACE.south);

  // ---- torches: an iron bracket, a stick, a flame that flickers ----
  const flames = [];
  function torch(x, y, z, ry) {   // on a wall; ry: the way it sticks out (FACE.*)
    const o = new THREE.Object3D(); o.position.set(x, y, z); o.rotation.y = ry; o.updateMatrix();
    const at = (lx, ly, lz) => new THREE.Vector3(lx, ly, lz).applyMatrix4(o.matrix);
    let p = at(0, 0, 0.06); box(p.x, p.y, p.z, 0.08, 0.16, 0.12, MAT.iron, false);
    p = at(0, 0.12, 0.16); put(new THREE.CylinderGeometry(0.035, 0.025, 0.42, 6), MAT.woodDark, p.x, p.y, p.z, ry, 0.35);
    p = at(0, 0.33, 0.24); put(new THREE.CylinderGeometry(0.06, 0.045, 0.08, 6), MAT.iron, p.x, p.y, p.z);
    p = at(0, 0.36, 0.24); flames.push({ x: p.x, y: p.y, z: p.z, s: 0.2 });
  }
  for (const z of [-4, 2.5]) torch(LOBBY.x0 + 0.02, 2.3, z, FACE.east);
  for (const z of [-6, 4]) torch(LOBBY.x1 - 0.02, 2.3, z, FACE.west);
  for (const x of [-2.5, 3.5]) torch(x, 2.3, LOBBY.z1 - 0.02, FACE.north);
  for (const x of [-5, 5]) torch(x, 2.6, LOBBY.z0 + 0.02, FACE.south);
  torch(HALL.x0 + 0.02, 2.2, -17.5, FACE.east); torch(HALL.x1 - 0.02, 2.2, -12, FACE.west);
  torch(SIDE.x0 + 4, 2.2, SIDE.z0 + 0.02, FACE.south);
  for (const z of [-19, -9.2]) torch(MODE.x0 + 0.02, 2.4, z, FACE.east);
  for (const x of [-21, -15]) { torch(x, 2.4, MODE.z0 + 0.02, FACE.south); torch(x, 2.4, MODE.z1 - 0.02, FACE.north); }
  for (const x of [-3.5, 3.5]) torch(x, 2.4, FOYER.z1 - 0.02, FACE.north);

  // ---- vines hanging from the ceiling edges: a wobbly tube with leaves ----
  function vine(x, top, z, len, seed) {
    for (const o of dynamic) {   // it ends above a sign it would hang in front of
      const g = o.geometry?.parameters;
      if (!g?.width || g.height === undefined) continue;
      const side = Math.abs(Math.cos(o.rotation.y)) > 0.7 ? [x - o.position.x, z - o.position.z] : [z - o.position.z, x - o.position.x];
      if (Math.abs(side[0]) < g.width / 2 + 0.15 && Math.abs(side[1]) < 0.4) len = Math.min(len, top - o.position.y - g.height / 2 - 0.12);
    }
    if (len < 0.15) return;
    const r = seeded(seed), pts = [];
    for (let i = 0; i <= 5; i++) pts.push(new THREE.Vector3(x + (r() - 0.5) * 0.18, top - (i / 5) * len, z + (r() - 0.5) * 0.18));
    const curve = new THREE.CatmullRomCurve3(pts);
    put(new THREE.TubeGeometry(curve, 10, 0.012 + r() * 0.008, 4), MAT.vine);
    const n = Math.round(len * (10 + r() * 5));   // leaves in ones and twos, bigger up where the vine is old
    for (let i = 0; i < n; i++) {
      const u = Math.min(1, (i + r()) / n), p = curve.getPointAt(u);
      put(leafShape, r() < 0.45 ? MAT.leaf : MAT.leafDark, p.x, p.y, p.z, r() * 6.3, -0.25 - r() * 0.75, (r() - 0.5) * 1.1, (1.35 - u * 0.6) * (0.7 + r() * 0.6));
    }
  }
  let vs = 1;
  for (let x = LOBBY.x0 + 0.7; x < LOBBY.x1; x += 1.1 + R() * 1.4) { vine(x, LOBBY.h, LOBBY.z1 - 0.2, 0.8 + R() * 1.4, vs++); const vl = 0.6 + R() * 1.2; if (Math.abs(x + 0.4) > 3.2) vine(x + 0.4, LOBBY.h, LOBBY.z0 + 0.2, vl, vs++); }   // (none over the big sign)
  for (let z = LOBBY.z0 + 0.8; z < LOBBY.z1; z += 1.3 + R() * 1.6) { vine(LOBBY.x0 + 0.2, LOBBY.h, z, 0.7 + R() * 1.3, vs++); vine(LOBBY.x1 - 0.2, LOBBY.h, z + 0.5, 0.7 + R() * 1.3, vs++); }
  for (let z = HALL.z0 + 0.5; z < HALL.z1; z += 1.6 + R()) vine(R() < 0.5 ? HALL.x0 + 0.15 : HALL.x1 - 0.15, H, z, 0.4 + R() * 0.8, vs++);
  for (let x = SIDE.x0 + 0.5; x < SIDE.x1; x += 1.6 + R()) vine(x, H, R() < 0.5 ? SIDE.z0 + 0.15 : SIDE.z1 - 0.15, 0.4 + R() * 0.8, vs++);
  for (let x = MODE.x0 + 0.8; x < MODE.x1; x += 1.4 + R() * 1.4) { vine(x, MODE.h, MODE.z0 + 0.2, 0.8 + R() * 1.5, vs++); vine(x + 0.5, MODE.h, MODE.z1 - 0.2, 0.8 + R() * 1.5, vs++); }

  // ---- props ----
  // Colliders follow each prop's shape (Shady, Dec 12: they were too big): crates stand square to the walls
  // (a turned crate's box was bigger than the crate), round things get a cross of two boxes inside the circle.
  function crate(x, z, s = 0.7, y = 0) {
    put(uvWorld(new THREE.BoxGeometry(s, s, s), s), MAT.crate, x, y + s / 2, z, Math.sin(x * 7 + z * 13 + y * 5) * 0.055);   // (set down by hand: not square to the wall)
    collide(x - s / 2, y, z - s / 2, x + s / 2, y + s, z + s / 2);
  }
  function round(x, z, r, y0, y1) {   // a cylinder as two crossed boxes (their corners stay inside it)
    const a = r * 0.92, b = r * 0.4;
    collide(x - a, y0, z - b, x + a, y1, z + b);
    collide(x - b, y0, z - a, x + b, y1, z + a);
    collide(x - r * 0.7, y0, z - r * 0.7, x + r * 0.7, y1, z + r * 0.7);
  }
  const staves = (g) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 0.85, uv.getX(i) * 2); return g; };   // planks standing up
  function barrel(x, z, y = 0) {
    put(staves(new THREE.CylinderGeometry(0.3, 0.3, 0.85, 14)), MAT.wood, x, y + 0.425, z);
    for (const hy of [0.15, 0.7]) put(new THREE.CylinderGeometry(0.31, 0.31, 0.05, 14), MAT.iron, x, y + hy, z);
    round(x, z, 0.3, y, y + 0.85);
  }
  function plant(x, z, s = 1, seed = 1) {   // a jungle plant in a clay pot
    const r = seeded(seed);
    put(new THREE.CylinderGeometry(0.28 * s, 0.2 * s, 0.45 * s, 8), MAT.pot, x, 0.225 * s, z);
    put(new THREE.CylinderGeometry(0.3 * s, 0.3 * s, 0.07 * s, 8), MAT.pot, x, 0.45 * s, z);
    const blade = new THREE.ConeGeometry(0.12, 1, 4).scale(1, 1, 0.25).translate(0, 0.5, 0);
    for (let i = 0; i < 9; i++) put(blade, i % 2 ? MAT.leaf : MAT.leafDark, x, 0.42 * s, z, (i / 9) * Math.PI * 2 + r(), 0.35 + r() * 0.5, 0, s * (0.8 + r() * 0.6));
    round(x, z, 0.26 * s, 0, 0.48 * s);   // the pot (the leaves are soft)
  }
  const boneGeo = new THREE.CapsuleGeometry(0.025, 0.28, 2, 6), skullGeo = new THREE.SphereGeometry(0.09, 7, 5);
  function bones(x, z, n, seed) {
    const r = seeded(seed);
    for (let i = 0; i < n; i++) put(i % 4 === 0 ? skullGeo : boneGeo, MAT.bone, x + (r() - 0.5) * 1.1, 0.04, z + (r() - 0.5) * 1.1, r() * 6.3, Math.PI / 2, 0);
  }
  function poster(x, y, z, ry, title, sub, seed) {   // a wanted poster, a bit crooked
    const r = seeded(seed), ink = '#2c1710';
    const m = sign([], 0.62, 0.85, { style: 'card', bg: ['#d9c79a', '#cdb98a', '#dccfae'][seed % 3], seed, tilt: 4, draw: (c, w, h) => {
      letters(c, 'WANTED', w / 2, 42, 40, { font: TYPED, color: ink, maxW: w - 24 });
      handLine(c, 16, 66, w - 16, 65, 2.5, ink, seed);
      c.save(); c.translate(w / 2, 119); c.rotate((r() - 0.5) * 0.12);   // somebody drew him from memory
      daub(c, 0, 0, 44, ink, seed); for (const e of [-1, 1]) daub(c, e * 40, -6, 11, ink, seed + e);
      for (const e of [-1, 1]) daub(c, e * 15 + r() * 3, -10 + r() * 4, 7 + r() * 2, '#c2331c', seed + 2 + e);
      for (let i = 0; i < 7; i++) { const a = -25 + i * 8; c.fillStyle = '#e6d9b4'; c.beginPath(); c.moveTo(a, 8 + r() * 3); c.lineTo(a + 3 + r() * 2, 20 + r() * 7); c.lineTo(a + 7, 9); c.fill(); }
      for (let i = 0; i < 16; i++) { const a = r() * 6.28; handLine(c, Math.cos(a) * 40, Math.sin(a) * 40, Math.cos(a) * (47 + r() * 6), Math.sin(a) * (47 + r() * 6), 1.6, ink, i); }
      c.restore();
      letters(c, title, w / 2, 182, 27, { font: TYPED, color: ink, maxW: w - 20 });
      letters(c, sub, w / 2, 204, 15, { font: TYPED, color: ink, maxW: w - 20 });
    } });
    place(m, x, y, z, ry);
  }

  // north wall of the lobby, either side of the hall: posters, plants, crates and a barrel
  poster(-3.3, 1.8, LOBBY.z0 + 0.02, FACE.south, 'BONEGRIN', 'Dead or dead', 7);
  poster(3.3, 1.8, LOBBY.z0 + 0.02, FACE.south, 'BONEGRIN', 'do not feed', 19);
  plant(-2.2, LOBBY.z0 + 0.55, 1.1, 3); plant(2.2, LOBBY.z0 + 0.55, 1.1, 5);
  crate(-6.9, -6.2, 0.75); crate(-6.1, -6.25, 0.6); crate(-6.85, -6.15, 0.55, 0.75); barrel(-5.2, -6.35);
  // skull piles: north-east corner of the lobby and in a corner of the mode room
  // (turned in quarter turns so a box can follow them; the box takes the model's own size once it loads)
  const piles = [{ x: 6.6, z: -5.7, s: 1.5, ry: Math.PI / 2 }, { x: -22.8, z: -18.9, s: 1.4, ry: Math.PI }];
  for (const p of piles) { p.col = { min: new THREE.Vector3(p.x - 0.3 * p.s, 0, p.z - 0.3 * p.s), max: new THREE.Vector3(p.x + 0.3 * p.s, 0.3 * p.s, p.z + 0.3 * p.s) }; colliders.push(p.col); }
  bones(5.6, -6.1, 8, 31); bones(7.2, -4.6, 6, 37);
  // the round rug in the middle
  const rug = new THREE.Mesh(new THREE.CircleGeometry(2.4, 40), mat(0xffffff, null, { shine: 0, bump: 0.7, grain: 5, grainAmt: 0.6, foot: 0 }, { map: PIC.rug, transparent: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  rug.rotation.set(-Math.PI / 2, 0, 0.21); rug.position.set(0.12, 0.006, 0.3); group.add(rug);

  // south-west corner: log stairs up to a plank ledge. The ledge is 40 cm thick, so a jump from under it
  // can't pop you through to the top (Shady: "the ceiling of the plank platform has no collision")
  const LEDGE = { x0: LOBBY.x0, x1: LOBBY.x0 + 3.6, z0: LOBBY.z1 - 2.2, z1: LOBBY.z1, y: 2.4 };
  box2(LEDGE.x0, LEDGE.y - 0.4, LEDGE.z0, LEDGE.x1, LEDGE.y, LEDGE.z1, MAT.wood);
  box2(LEDGE.x0, LEDGE.y - 0.4, LEDGE.z0 - 0.02, LEDGE.x1, LEDGE.y - 0.3, LEDGE.z0, MAT.woodDark, false);   // a dark beam along its edge
  for (let x = LEDGE.x0 + 0.1; x < LEDGE.x1; x += 0.24) box2(x, LEDGE.y, LEDGE.z0, x + 0.03, LEDGE.y + 0.012, LEDGE.z1, MAT.woodDark, false);
  box(LEDGE.x1 - 0.12, (LEDGE.y - 0.4) / 2, LEDGE.z0 + 0.12, 0.18, LEDGE.y - 0.4, 0.18, MAT.woodDark);   // its corner post
  // the stairs: six steps, each a block of planks with a log half sunk into its front edge. Each block
  // stands against the next and the top one against the ledge, so they climb all the way up as one staircase
  const STAIR = { x0: LEDGE.x1 - 2.1, x1: LEDGE.x1 - 0.25, n: 6, run: 0.42 };
  const rise = LEDGE.y / STAIR.n, logR = 0.13, len = STAIR.x1 - STAIR.x0;
  for (let i = 0; i < STAIR.n; i++) {
    const top = (i + 1) * rise, zf = LEDGE.z0 - (STAIR.n - i) * STAIR.run;   // the log's front at zf
    const z0 = zf + logR, z1 = i === STAIR.n - 1 ? LEDGE.z0 : z0 + STAIR.run;   // the block: from the log's middle back to the next block
    box2(STAIR.x0, 0, z0, STAIR.x1, top, z1, MAT.wood);
    box2(STAIR.x0 - 0.05, 0, z0, STAIR.x0, top - 0.04, z1, MAT.woodDark, false);   // dark side boards
    box2(STAIR.x1, 0, z0, STAIR.x1 + 0.05, top - 0.04, z1, MAT.woodDark, false);
    put(new THREE.CylinderGeometry(logR, logR, len + 0.06, 9), MAT.bark, (STAIR.x0 + STAIR.x1) / 2, top - logR, z0, 0, 0, Math.PI / 2);
    for (const [x, ry] of [[STAIR.x0 - 0.036, -Math.PI / 2], [STAIR.x1 + 0.036, Math.PI / 2]]) put(new THREE.CircleGeometry(logR * 0.85, 9), MAT.wood, x, top - logR, z0, ry);   // end grain
    collide(STAIR.x0, top - 2 * logR, zf, STAIR.x1, top, z0);   // the log's front half
  }
  box2(LEDGE.x0, LEDGE.y, LEDGE.z0 - 0.04, STAIR.x0, LEDGE.y + 0.5, LEDGE.z0, MAT.wood);   // a low rail on the ledge edge, beside the stairs
  barrel(LEDGE.x0 + 0.5, LEDGE.z1 - 0.5, LEDGE.y); crate(LEDGE.x0 + 1.3, LEDGE.z1 - 0.45, 0.55, LEDGE.y);

  // south-east corner: the Christmas tree (a placeholder until Shady's model) with presents
  const TREE = new THREE.Vector3(LOBBY.x1 - 1.6, 0, LOBBY.z1 - 1.6);
  const tree = new THREE.Group(); tree.position.copy(TREE); group.add(tree);
  const treeParts = new THREE.Group(); tree.add(treeParts);
  {
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); treeParts.add(m); return m; };
    add(new THREE.CylinderGeometry(0.42, 0.34, 0.4, 8), MAT.red, 0, 0.2, 0);
    add(new THREE.CylinderGeometry(0.1, 0.12, 0.6, 6), MAT.woodDark, 0, 0.6, 0);
    for (const [r, y, h] of [[1.0, 1.1, 1.1], [0.8, 1.75, 0.95], [0.58, 2.35, 0.8], [0.36, 2.85, 0.6]]) add(new THREE.ConeGeometry(r, h, 8), MAT.needles, 0, y, 0);
    const star = add(new THREE.OctahedronGeometry(0.16, 0), MAT.gold, 0, 3.25, 0); star.scale.set(1, 1.2, 0.5);
    const r = seeded(77), cols = [0xd83a2a, 0xe8b830, 0x3a7ad8, 0xe8e4dc, 0xd86aa8];
    for (let i = 0; i < 22; i++) {
      const y = 0.85 + r() * 2.1, rad = (1.0 - (y - 0.7) / 2.6 * 0.9) * 0.9, a = r() * Math.PI * 2;
      add(new THREE.SphereGeometry(0.055, 6, 4), new THREE.MeshLambertMaterial({ color: cols[i % cols.length], emissive: cols[i % cols.length], emissiveIntensity: 0.35 }), Math.cos(a) * rad, y, Math.sin(a) * rad);
    }
    for (const [x, z, s, c] of [[-0.9, 0.5, 0.36, 0xd83a2a], [0.75, 0.8, 0.3, 0x3a7ad8], [0.2, 1.05, 0.26, 0x3aa858], [-0.4, 1.0, 0.22, 0xe8b830]]) {
      add(new THREE.BoxGeometry(s, s * 0.8, s), lam(c), x, s * 0.4, z);
      add(new THREE.BoxGeometry(s * 1.02, s * 0.82, s * 0.18), MAT.gold, x, s * 0.4, z);
    }
  }
  G.mergeStill?.(treeParts);   // (44 meshes, one draw for each colour)
  // the tree's collider: the pot, then a box inside each layer of branches, narrower as it goes up
  round(TREE.x, TREE.z, 0.4, 0, 0.55);
  for (const [r, y0, y1] of [[0.72, 0.55, 1.15], [0.55, 1.15, 1.75], [0.4, 1.75, 2.35], [0.24, 2.35, 2.9]]) round(TREE.x, TREE.z, r, y0, y1);
  // swap in Shady's tree model when he has it: G.lobby.setTree(gltfScene) (scaled to about 3.3 m tall)
  function setTree(obj) {
    treeParts.visible = false;
    const b = new THREE.Box3().setFromObject(obj), sz = b.getSize(new THREE.Vector3());
    obj.scale.multiplyScalar(3.3 / Math.max(0.01, sz.y));
    obj.position.y -= b.min.y * obj.scale.y;
    tree.add(obj);
  }

  // ---- the dye station (east wall): a shelf of paint buckets. Dip a hand in one: your coat takes that colour ----
  const SHELF = { x: LOBBY.x1 - 0.42, z0: -5.0, z1: -1.0, y: 0.42 };   // (low enough to look into the buckets: your eyes are 0.49 m up)
  box2(SHELF.x - 0.35, SHELF.y - 0.08, SHELF.z0, SHELF.x + 0.35, SHELF.y, SHELF.z1, MAT.wood);
  for (const z of [SHELF.z0 + 0.06, SHELF.z1 - 0.06]) for (const dx of [-0.29, 0.29]) box(SHELF.x + dx, (SHELF.y - 0.08) / 2, z, 0.08, SHELF.y - 0.08, 0.08, MAT.woodDark, false);
  box2(SHELF.x - 0.3, 0.12, SHELF.z0, SHELF.x + 0.3, 0.16, SHELF.z1, MAT.woodDark, false);
  collide(SHELF.x - 0.35, 0, SHELF.z0, SHELF.x + 0.35, SHELF.y - 0.08, SHELF.z1);
  // paint splats on the wall behind, in every colour
  const splatTex = canvas(1024, 256, (x, w, h) => {
    const r = seeded(404);
    for (let i = 0; i < 60; i++) { x.fillStyle = '#' + new THREE.Color(DYES[i % DYES.length]).getHexString(); x.globalAlpha = 0.5 + r() * 0.4; const px = r() * w, py = r() * h * 0.8 + h * 0.2; const R = 6 + r() * 26; daub(x, px, py, R, x.fillStyle, i); for (let k = 0; k < 4; k++) daub(x, px + (r() - 0.5) * R * 4, py + (r() - 0.5) * R * 3, 1 + r() * 4, x.fillStyle, k); x.fillRect(px - 2, py, 2 + r() * 4, r() * 60); }
  });
  const splats = new THREE.Mesh(new THREE.PlaneGeometry(4, 1), mat(0xffffff, null, { shine: 0.8, hard: 40, foot: 0 }, { map: splatTex, transparent: true }));
  place(splats, LOBBY.x1 - 0.015, SHELF.y + 0.5, (SHELF.z0 + SHELF.z1) / 2, FACE.west);
  place(sign([{ text: 'DYE STATION', size: 138, color: CREAM }, { text: 'stick your hand in one', size: 50, color: YELLOW, font: MARKER }], 2.6, 0.86, { bg: '#33506e' }), LOBBY.x1 - 0.02, 2.55, (SHELF.z0 + SHELF.z1) / 2, FACE.west);
  const buckets = [];
  const bucketGeo = new THREE.CylinderGeometry(0.115, 0.095, 0.2, 12, 1, true), bucketBottom = new THREE.CircleGeometry(0.095, 12);
  const bandGeo = new THREE.CylinderGeometry(0.108, 0.104, 0.07, 12, 1, true), paintGeo = new THREE.CircleGeometry(0.108, 16), handleGeo = new THREE.TorusGeometry(0.115, 0.006, 4, 12, Math.PI);
  const bucketMat = mat(0x9aa0a8, null, { shine: 1, hard: 30, bump: 0.4, grain: 2, foot: 0 }, two);
  const bucketGap = (SHELF.z1 - SHELF.z0 - 0.3) / (DYES.length - 1);
  DYES.forEach((color, i) => {
    const g = new THREE.Group();
    g.position.set(SHELF.x - 0.05 + (i % 2) * 0.1, SHELF.y, SHELF.z0 + 0.15 + i * bucketGap);
    // the tin itself is static (merged with the rest); the paint, its label and drip ripple when you dip in
    const gp = g.position, hy = Math.PI / 2 + (i % 3) * 0.4;
    put(bucketGeo, bucketMat, gp.x, gp.y + 0.1, gp.z);
    put(bucketBottom, bucketMat, gp.x, gp.y + 0.005, gp.z, 0, -Math.PI / 2);
    put(handleGeo, bucketMat, gp.x, gp.y + 0.2, gp.z, hy);
    const paint = new THREE.Mesh(paintGeo, new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.25 }));
    paint.rotation.x = -Math.PI / 2; paint.position.y = 0.185;
    const drip = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.08, 0.012), paint.material); drip.position.set(0, 0.16, 0.113);
    const band = new THREE.Mesh(bandGeo, paint.material); band.position.y = 0.1;   // a label in its colour, so you can tell them apart from across the room
    g.add(paint, drip, band);
    group.add(g);
    buckets.push({ g, paint, color, ripple: 0, cool: 0 });
  });
  // the mirror next to it (a Reflector, from index.html, with your head shown in it)
  G.makeMirror?.(group, new THREE.Vector3(LOBBY.x1 - 0.1, 1.3, 1.4), FACE.west, 1.6, 2.3);   // 2 cm in front of its frame (it z-fought with it)
  box2(LOBBY.x1 - 0.08, 0.1, 0.5, LOBBY.x1, 2.55, 2.3, MAT.woodDark, false);
  place(sign([{ text: 'looking good!', size: 50 }], 1.1, 0.26, { style: 'card' }), LOBBY.x1 - 0.07, 2.66, 1.4, FACE.west);
  const dyeLabel = sign([], 1.8, 0.3, { style: 'chalk' });
  place(dyeLabel, LOBBY.x1 - 0.02, 1.62, (SHELF.z0 + SHELF.z1) / 2, FACE.west);
  function drawDyeLabel(color) {
    const i = DYES.indexOf(color), name = i >= 0 ? DYE_NAMES[i] : 'CUSTOM';
    const x = dyeLabel.clear(), c = x.canvas;
    daub(x, 40, c.height / 2, 25, color, 4);
    letters(x, `your coat: ${name.toLowerCase()}`, c.width / 2 + 30, c.height / 2, 46, { font: MARKER, color: '#e9e6d8', maxW: c.width - 100 });
    dyeLabel.done();
  }
  drawDyeLabel(G.myColor);

  // ---- Shady's boombox (south wall, behind you at spawn): his music, PAUSE / PLAY / NEXT buttons on its top ----
  const radioSign = place(sign([], 1.8, 0.55, { style: 'chalk', tilt: 0 }), 0.5, 1.25, LOBBY.z1 - 0.02, FACE.north);
  box2(0.5 - 0.96, 1.25 - 0.33, LOBBY.z1 - 0.018, 0.5 + 0.96, 1.25 + 0.33, LOBBY.z1, MAT.woodDark, false);   // its frame
  const radio = buildBoombox(G, { parent: group, colliders, pos: new THREE.Vector3(0.5, 0, LOBBY.z1 - 0.25), yaw: FACE.north, sign: radioSign });

  // ---- the leaderboard (west wall, over the computer): every ape in this lobby ----
  const BOARD_W = 3.2, BOARD_H = 1.75;   // 819 x 448 px: two columns of six apes
  const board = sign([], BOARD_W, BOARD_H, { style: 'chalk', tilt: 0 });
  place(board, LOBBY.x0 + 0.03, 2.75, -1.0, FACE.east);
  box2(LOBBY.x0, 2.75 - BOARD_H / 2 - 0.08, -1 - BOARD_W / 2 - 0.08, LOBBY.x0 + 0.025, 2.75 + BOARD_H / 2 + 0.08, -1 + BOARD_W / 2 + 0.08, MAT.woodDark, false);
  let boardKey = '';
  function drawBoard() {
    const NET = G.NET, st = NET.state, ro = NET.roster?.();
    const list = [];
    if (ro) for (const nr of ro.players.slice().sort((a, b) => a - b)) list.push({ nr, me: nr === ro.me, host: nr === ro.master, color: nr === ro.me ? G.myColor : (NET.remote?.(nr)?.color ?? 0x888888) });
    else list.push({ nr: 0, me: true, color: G.myColor });
    const head = st ? (st.joined ? `ROOM ${st.room}` : st.status) : 'OFFLINE';
    const key = head + '|' + list.map((p) => `${p.nr}${p.me ? 'm' : ''}${p.host ? 'h' : ''}${p.color}`).join(',');
    if (key === boardKey) return;
    boardKey = key;
    const x = board.clear(), w = x.canvas.width, h = x.canvas.height, CHALK = '#e9e6d8';
    letters(x, "WHO'S HERE", w / 2, 56, 66, { font: MARKER, color: '#ecc95c' });
    letters(x, `${head.toLowerCase()}   ${list.length} of ${st?.max ?? '-'}`, w / 2, 106, 30, { font: MARKER, color: '#b9b8aa', maxW: w - 120 });
    handLine(x, 44, 130, w - 40, 127, 4, 'rgba(233,230,216,0.7)', 3);
    const cols = 2, rows = 6, cw = (w - 80) / cols, rh = (h - 150) / rows;
    list.slice(0, cols * rows).forEach((p, i) => {
      const cx = 40 + Math.floor(i / rows) * cw, cy = 140 + (i % rows) * rh + rh / 2;
      daub(x, cx + 30, cy, 19, p.color, i + 2);
      const lw = letters(x, p.nr ? `ape ${p.nr}` : 'you', cx + 66, cy, 40, { font: MARKER, color: CHALK, align: 'left' });
      const note = [p.me && p.nr ? 'you' : '', p.host ? 'host' : ''].filter(Boolean).join(', ');
      if (note) letters(x, `(${note})`, cx + 82 + lw, cy + 3, 24, { font: MARKER, color: '#b9b8aa', align: 'left' });
      if (p.me) handLine(x, cx + 64, cy + 21, cx + 68 + lw, cy + 19, 4, '#ecc95c', 9);   // (underlined: you)
    });
    if (list.length > cols * rows) letters(x, `+${list.length - cols * rows} more`, w - 40, h - 30, 28, { font: MARKER, color: '#b9b8aa', align: 'right' });
    board.done();
  }
  drawBoard();

  // ---- the mode room: one low console facing the door (Shady, Dec 13: a better, lower mode picker instead of
  // the tall push buttons): poke a mode's tile on its sloped top, then GO ----
  const MODES = [
    { label: 'PLAYGROUND', sub: 'rip dummies apart', color: 0x30c060, map: 'playground' },
    { label: 'BONEGRIN', sub: 'he hunts you. 2 to 20 apes', color: 0xd02020, map: 'baboon' },
    { label: 'ARENA', sub: 'everybody fights. 2 to 20 apes', color: 0xe08a20, map: 'arena' },
    ...(G.rouletteOn ? [{ label: 'ROULETTE', sub: 'ONE GUN, ONE TABLE. 1-6 APES', color: 0x9a5ad0, map: 'roulette' }] : []),   // (taken out: index.html ROULETTE_ON)
  ];
  const pickX = MODE.x0 + 3.6, pickZ = -14;
  const picker = G.makeModePicker?.(group, new THREE.Vector3(pickX, 0, pickZ), FACE.east, MODES, (map) => G.setMap(map), colliders);
  if (!picker) {   // (an older game page: the push buttons)
    MODES.filter((m) => !m.soon).forEach((b, i) => G.makeMapButton?.(group, new THREE.Vector3(pickX, 0, pickZ + 1.4 - i * 2.8), FACE.east, b.label, b.sub, b.color, () => G.setMap(b.map), colliders));
  }
  place(sign([{ text: 'hit one, then GO', size: 96, color: '#1b1512' }], 2.3, 0.55, { style: 'card', tilt: 2 }), MODE.x0 + 0.03, 2.55, pickZ, FACE.east);
  bones(-22.6, -17.2, 10, 41); bones(-20.5, -19.2, 6, 43);
  crate(-13, -19.3, 0.7); crate(-13.8, -19.35, 0.55); barrel(-13.1, -8.7);
  plant(-12.7, -10.8, 1.0, 9); plant(-12.7, -17.2, 1.0, 13);
  poster(-17, 1.9, MODE.z0 + 0.02, FACE.south, 'BONEGRIN', 'last seen: the woods', 23);
  const rug2 = new THREE.Mesh(new THREE.CircleGeometry(2.0, 40), rug.material);
  rug2.rotation.set(-Math.PI / 2, 0, 1.4); rug2.position.set(-17.5, 0.006, -14); group.add(rug2);

  // ---- the store (north end): open since Dec 13 (Shady). The foyer keeps a few crates and planks ----
  place(sign([{ text: 'COSMETICS', size: 138, color: '#f0c9c0' }], 3.2, 0.7, { bg: '#5a2748' }), 0, STORE_DOOR.h + 0.55, FOYER.z0 + 0.02, FACE.south);
  place(sign([{ text: 'OPEN', size: 74, color: '#f3efe0', font: PAINT }], 0.8, 0.32, { style: 'enamel', bg: '#2f6d45' }), STORE_DOOR.x1 + 0.7, 1.9, FOYER.z0 + 0.02, FACE.south).rotation.z = -0.06;
  crate(3.6, FOYER.z0 + 0.6, 0.7); crate(3.9, FOYER.z0 + 1.45, 0.5); crate(3.6, FOYER.z0 + 0.6, 0.5, 0.7);
  for (let i = 0; i < 4; i++) put(new THREE.BoxGeometry(2.2, 0.04, 0.22), MAT.wood, 2.7, 0.02 + i * 0.045, FOYER.z1 - 0.8 - i * 0.03, 0.2 + i * 0.05);
  plant(-4.4, FOYER.z0 + 0.6, 1.0, 17); plant(-2.4, FOYER.z0 + 0.55, 0.8, 19);
  place(sign([{ text: 'MONSTERS', size: 138, color: RED, font: MARKER }], 2.6, 0.66, { bg: '#17120f' }), FOYER.x0 + 0.02, BEAST_DOOR.h + 0.5, (BEAST_DOOR.z0 + BEAST_DOOR.z1) / 2, FACE.east);
  place(sign([{ text: '← monsters', size: 66, color: '#a3261a' }], 1.4, 0.36, { style: 'card', tilt: 3 }), -2.6, 2.1, FOYER.z0 + 0.02, FACE.south);
  // ---- what the apes who live here left on the walls ----
  {
    const on = createScribbles(surface, put), { south, north, east, west } = FACE, W0 = LOBBY.x0, W1 = LOBBY.x1, N0 = LOBBY.z0, S1 = LOBBY.z1;
    on('heights', W0, 0.72, 3.0, east, 0.9, 1.3); on('paintHands', W1, 1.1, -5.7, west, 1.0); on('paintHands', W1, 1.0, -0.2, west, 0.8, 0.8, 1.2); on('tally', W1, 0.9, 4.0, west, 0.9);
    on('me', -4.3, 1.0, N0, south, 0.6); on('banana', 5.0, 0.95, N0, south, 0.75); on('game', -5.0, 0.8, S1, north, 0.7); on('him', W0, 1.2, -4.9, east, 1.0, 1.0, 0.06);
    on('arrow', HALL.x0, 0.95, -12.0, east, 0.9, 0.6, Math.PI); on('hears', HALL.x1, 0.9, -18.0, west, 1.1); on('dontrun', HALL.x1, 1.0, -8.9, west, 0.9); on('hands', HALL.x0, 0.9, -20.1, east, 0.9);
    on('tally', -4.6, 0.9, SIDE.z1, north, 0.8); on('paintHands', -8.0, 0.95, SIDE.z0, south, 0.9); on('hands', -7.6, 1.1, SIDE.z1, north, 0.8, 0.8, 0.5);
    on('him', MODE.x0, 1.1, -9.9, east, 1.1); on('game', -14.6, 1.0, MODE.z0, south, 0.8); on('dontrun', -21.2, 1.1, MODE.z1, north, 1.0); on('tally', MODE.x1, 1.0, -18.4, west, 0.9);
    on('hands', BEASTS.x0 + 7.5, 1.0, BEASTS.z0, south, 1.0); on('hears', BEASTS.x0 + 2.9, 1.3, BEASTS.z1, north, 1.1); on('me', FOYER.x1, 0.9, -21.8, west, 0.6);
    // the wall over a torch is black, and damp comes up and down where the stone lets it
    for (const f of flames) if (!f.candle) for (const [ax, r0, r1, ry] of [['x', W0, 1, east], ['x', W1, -1, west], ['z', N0, 1, south], ['z', S1, -1, north], ['x', HALL.x0, 1, east], ['x', HALL.x1, -1, west], ['x', MODE.x0, 1, east], ['z', MODE.z0, 1, south], ['z', MODE.z1, -1, north], ['z', SIDE.z0, 1, south], ['z', FOYER.z1, -1, north]])
      if (Math.abs(f[ax] - r0) < 0.4 && Math.sign(f[ax] - r0) === r1) { on('soot', ax === 'x' ? r0 : f.x, f.y + 0.5, ax === 'x' ? f.z : r0, ry, 1.0, 1.7); break; }
    const r = seeded(4100), low = ['moss', 'damp', 'moss', 'drips', 'damp', 'plaster'];
    for (const [Q, sides] of [[LOBBY, ['w', 'e', 'n', 's']], [HALL, ['w', 'e']], [SIDE, ['n', 's']], [MODE, ['w', 'n', 's']], [FOYER, ['e', 'n']], [BEASTS, ['n', 's']]]) for (const s of sides) {
      const alongX = s === 'n' || s === 's', a0 = alongX ? Q.x0 : Q.z0, a1 = alongX ? Q.x1 : Q.z1, ry = { n: south, s: north, w: east, e: west }[s], at = { n: Q.z0, s: Q.z1, w: Q.x0, e: Q.x1 }[s];
      for (let a = a0 + 0.8 + r() * 2; a < a1 - 0.8; a += 1.8 + r() * 2.6) {
        const what = low[r() * 6 | 0], w = what === 'plaster' ? 0.7 + r() * 0.9 : 1.0 + r() * 1.3, high = what !== 'moss', y = high ? 1.4 + r() * (Q.h - 2.4) : 0.18 + w * 0.36;
        if ((s === 'n' && Q === LOBBY && Math.abs(a) < 2.6) || (Q === HALL && s === 'w' && a > SIDE.z0 - 1.2 && a < SIDE.z1 + 1.2) || (Q === FOYER && s === 'n' && Math.abs(a) < 2.4)) continue;   // (the doors)
        on(what, alongX ? a : at, y, alongX ? at : a, ry, w, w * (high ? 1 : 0.72), what === 'plaster' ? r() * 6 : 0);
      }
    }
  }
  const decorGlows = dressLobby({ surface, put, collide, MAT, FACE, flames, LOBBY, HALL, SIDE, MODE, FOYER });
  const beasts = buildMonsterStore(G, { group, MAT, FACE, box2, put, collide, sign, place, torch, plant, ROOM: BEASTS });
  const trophies = buildTrophies(G, { surface, sign, place, MAT, x: LOBBY.x0, y: 1.12, z: 1.45, yaw: FACE.east });
  bins = storeBins;
  const store = buildStore(G, { group, surface, MAT, FACE, box, box2, put, collide, sign, place, torch, plant, crate, barrel, round, vine, flames, ROOM: STORE, ENTRY, ARCH: STORE_ARCH });
  bins = lobbyBins;

  // ---- lights: point lights for the mode room, the store foyer and the store (the lobby uses the game's lamp).
  // They stay in the scene on every map (off there), so the light count, and so the shaders, never change.
  // The mode room, the monster store and the cosmetics store's stage share one, for the apes and models in them: it
  // goes where you are (step moves it). What it does to the walls there is in the glow, with the stores' other lamps
  // (look/surface.js: worked out once, so they cost a frame nothing).
  const modeLight = new THREE.Vector3((MODE.x0 + MODE.x1) / 2, MODE.h - 0.6, (MODE.z0 + MODE.z1) / 2);
  const extraLights = [new THREE.Vector3(0, FOYER.h - 0.5, (FOYER.z0 + FOYER.z1) / 2), store.lightPos, modeLight].map((p) => {
    const l = new THREE.PointLight(0xffc890, 0, 13, 2); l.position.copy(p); G.scene.add(l); return l;
  });
  // a hanging lamp under each light (and under the lobby's)
  const LAMPS = [[0, LOBBY.h, 0], [(MODE.x0 + MODE.x1) / 2, MODE.h, (MODE.z0 + MODE.z1) / 2], [0, FOYER.h, (FOYER.z0 + FOYER.z1) / 2], [beasts.light.x, BEASTS.h, beasts.light.z]];
  for (const [x, y, z] of LAMPS) {
    put(new THREE.CylinderGeometry(0.015, 0.015, 0.7, 4), MAT.iron, x, y - 0.35, z);
    put(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 10), MAT.woodDark, x, y - 0.72, z);   // a wheel of wood with candles on it
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; put(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 5), MAT.white, x + Math.cos(a) * 0.36, y - 0.63, z + Math.sin(a) * 0.36); }
  }
  // the torches, the candles and the dust in the air: one mesh, moved by its shader (look/fx.js)
  for (const [x, y, z] of LAMPS) for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; flames.push({ x: x + Math.cos(a) * 0.36, y: y - 0.57, z: z + Math.sin(a) * 0.36, s: 0.07, candle: true }); }
  const stepAir = createAir(group, flames, { n: 60, color: 0x4a3a24, box: [7, 4, 7] });

  // ---- merge the static pieces ----
  // (the small props of lobby/decor.js: a mesh for the lobby, the halls and the mode room each, so what is behind you isn't drawn)
  const roomOf = (g) => { g.computeBoundingBox(); const { min: a, max: b } = g.boundingBox; return (a.z + b.z) / 2 > LOBBY.z0 ? 0 : (a.x + b.x) / 2 > MODE.x1 ? 1 : 2; };
  const parts = [...lobbyBins, ...storeBins].flatMap(([mat, geos]) => (mat.userData.whole ? [0, 1, 2].map((k) => [mat, geos.filter((g) => roomOf(g) === k)]).filter(([, l]) => l.length) : [[mat, geos]]));
  for (const [mat, geos] of parts) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.matrixAutoUpdate = false;
    m.renderOrder = mat.userData.late ?? 0;   // (walls and floors after what stands in front of them)
    group.add(m);
  }
  lobbyBins.clear(); storeBins.clear();
  surface.bakeVolume(colliders, [[0, LOBBY.h - 0.9, 0], ...extraLights.slice(0, 2).map((l) => l.position.toArray())],
    [[...modeLight.toArray(), 0xffc890, 17, 13, 2], [...beasts.light.toArray(), 0xffc890, 17, 13, 2], ...store.glows, ...decorGlows]);

  // ---- Shady's skull pile model (loads after the lobby is up) ----
  new GLTFLoader().loadAsync('assets/skull-pile.glb').then((gltf) => {
    const near = gltf.scene.getObjectByName('SkullPile');
    if (!near) return;
    const mat = surface.dress(new THREE.MeshLambertMaterial({ map: near.material.map, normalMap: near.material.normalMap }), { foot: 0, shine: 0.25 });
    for (const p of piles) {
      const m = new THREE.Mesh(near.geometry, mat); m.position.set(p.x, 0, p.z); m.rotation.y = p.ry; m.scale.setScalar(p.s); group.add(m);
      m.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(m), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
      // a mound: the box covers its middle 80% and two thirds of its height (the top is loose skulls)
      p.col.min.set(c.x - sz.x * 0.4, 0, c.z - sz.z * 0.4); p.col.max.set(c.x + sz.x * 0.4, b.max.y * 0.66, c.z + sz.z * 0.4);
    }
  }).catch((e) => console.warn('lobby skull piles failed to load', e));

  // ---- what you can't see from where you are is not drawn (frame rate) ----
  // The lobby and the store only see each other down the hall: its walls hide everything more than FAR_X from the
  // middle. So deep in the store the dye station, the board, the mode room and the monsters are put away, and out
  // in the lobby or the mode room the store's side walls are.
  const FAR_X = 4.4, away = { lobby: null, store: null };
  function putAway(side, on) {
    if (on === !!away[side]) return;
    if (!on) { for (const o of away[side]) o.visible = true; away[side] = null; return; }
    away[side] = group.children.filter((o) => o.visible && (o.userData.side ? o.userData.side === side : Math.abs(o.position.x) > FAR_X && (o.position.z < STORE.z1 ? 'store' : 'lobby') === side));
    for (const o of away[side]) o.visible = false;
  }

  // ---- each frame: flames, the dye buckets, the board ----
  const _tipAt = new THREE.Vector3(), _h = new THREE.Vector3(), _b = new THREE.Vector3();
  let t = 0, boardT = 0, lampBase = 0;
  function dip(bk, hand) {
    if (bk.cool > 0) return;
    bk.cool = 0.6;
    bk.ripple = 1;
    const same = bk.color === G.myColor;
    G.setMyColor(bk.color);
    drawDyeLabel(bk.color);
    boardKey = '';
    G.playSound('click', bk.g.getWorldPosition(_b), 0.9, same ? 0.5 : 0.35);
    if (hand) G.pulse(hand, 0.5, 40);
  }
  function step(dt) {
    t += dt;
    stepAir(dt, G.camera.getWorldPosition(_h));
    if (G.lamp) {   // the lobby lamp flickers a touch with its candles
      lampBase = lampBase || G.lamp.intensity;
      G.lamp.intensity = lampBase * (0.96 + Math.sin(t * 11) * 0.02 + Math.sin(t * 23.7) * 0.02);
    }
    for (const bk of buckets) {
      bk.cool -= dt;
      if (bk.ripple > 0) { bk.ripple = Math.max(0, bk.ripple - dt * 2.5); const s = 1 + Math.sin(bk.ripple * 12) * 0.08 * bk.ripple; bk.paint.scale.set(s, s, 1); bk.paint.position.y = 0.185 + bk.ripple * 0.01; }
      if (!G.renderer.xr.isPresenting) continue;
      bk.g.getWorldPosition(_b);
      for (const h of G.hands) {
        if (!h.source) continue;
        for (const p of [_h.copy(h.pos), G.indexTip(h, _tipAt)]) {   // the palm, or the tip of the finger you see
          if (p && Math.hypot(p.x - _b.x, p.z - _b.z) < 0.13 && p.y < _b.y + (p === _h ? 0.24 : 0.2) && p.y > _b.y + 0.02) { dip(bk, h); break; }
        }
      }
    }
    boardT += dt;
    if (boardT > 0.5) { boardT = 0; drawBoard(); }
    radio.step(dt);
    store.step(dt);
    beasts.step(dt);
    const z = G.camera.getWorldPosition(_h).z;
    putAway('lobby', z < STORE.z1 - 6.6);
    putAway('store', z > -11 || (z > HALL.z0 && _h.x < HALL.x0 - T));
    extraLights[2].position.copy(z < ENTRY.z1 ? store.stageLight : z < HALL.z0 + 0.4 ? beasts.light : modeLight);
  }
  // desktop page: click a bucket
  const ray = new THREE.Raycaster();
  G.renderer.domElement.addEventListener('click', (e) => {
    if (G.renderer.xr.isPresenting || !group.visible) return;
    ray.setFromCamera(new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1), G.camera);
    if (store.click(ray) || beasts.click(ray)) return;
    const hit = ray.intersectObjects(buckets.map((b) => b.g), true)[0];
    if (!hit) return;
    const bk = buckets.find((b) => { let o = hit.object; while (o) { if (o === b.g) return true; o = o.parent; } return false; });
    if (bk) dip(bk, null);
  });
  function setActive(on, brightness = 1) {
    group.visible = on;
    for (const l of extraLights) l.intensity = on ? 22 * brightness : 0;
    lampBase = 0;
    radio.setActive(on);
  }

  return {
    group, surface, colliders, spawn: LOBBY_SPAWN, spawnYaw: 0, step, setActive, lights: extraLights, setTree, buckets, dip, drawBoard, radio, store, beasts, trophies,
    terminal: { pos: new THREE.Vector3(LOBBY.x0 + 0.75, 0, -1.0), yaw: Math.PI / 2 },   // its front faces east, into the room
    env: { background: 0x0c0a08, fog: [10, 48], hemi: 1.4, hemiColors: [0xd8c8b0, 0x3a2a1c], lamp: 30, lampPos: new THREE.Vector3(0, LOBBY.h - 0.9, 0) },
    rooms: { LOBBY, HALL, SIDE, MODE, FOYER, ENTRY, STORE, BEASTS },
  };
}
