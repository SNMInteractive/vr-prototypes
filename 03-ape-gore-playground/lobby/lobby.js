// The lobby: where everyone starts (Shady's blueprint, Dec 12). Rooms are purple on his plan, halls grey:
//   - the main lobby (south): the room-code computer, the dye station where you dip a hand in a paint
//     bucket to change your coat, a mirror to see it, and a board that lists every ape in this lobby;
//   - a hall north from the lobby, with a side hall west (sign: MODE ROOM) to the mode room, where the
//     big buttons take you to the playground or Bonegrin's map;
//   - at the end of the north hall, the cosmetics store: closed for now, a sticky note on its door says
//     COMING SOON, with barriers and scaffolding in front.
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
import { buildBoombox } from './boombox.js';

// ---- layout (m) ----
const LOBBY = { x0: -8, x1: 8, z0: -7, z1: 7, h: 5 };
const HALL = { x0: -1.4, x1: 1.4, z0: -21, z1: -7, h: 3.5 };          // lobby -> store
const SIDE = { x0: -12, x1: -1.4, z0: -15.4, z1: -12.6, h: 3.5 };     // hall -> mode room
const MODE = { x0: -24, x1: -12, z0: -20, z1: -8, h: 5 };
const FOYER = { x0: -5, x1: 5, z0: -27, z1: -21, h: 4.5 };            // in front of the closed store
const T = 0.4;                                                         // wall thickness
export const LOBBY_SPAWN = new THREE.Vector3(0, 0, 3.5);
// the dye station's paint (your coat): the first is the game's own blue
export const DYES = [0x4f5f73, 0x5a7ec0, 0xc8423a, 0xd8843a, 0xd8c040, 0x7ac048, 0x3a9a58, 0x2fa0a0, 0x8a5ad0, 0xd86aa8, 0x8a5a3a, 0x8a8e96, 0x34343a, 0xe8e4dc];
export const DYE_NAMES = ['SLATE', 'BLUE', 'RED', 'ORANGE', 'YELLOW', 'LIME', 'GREEN', 'TEAL', 'PURPLE', 'PINK', 'BROWN', 'GREY', 'BLACK', 'WHITE'];

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function tiled(size, draw) { const t = canvas(size, size, draw); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }

// ---- textures (tile once per metre: world-space UVs, see uvWorld) ----
const R = seeded(1212);
const TEX = {
  planks: tiled(256, (x, n) => {   // floor boards: 4 boards a metre, staggered joints
    for (let i = 0; i < 4; i++) {
      x.fillStyle = ['#8a5c36', '#7e5330', '#93633b', '#83582f'][i];
      x.fillRect(0, i * 64, n, 64);
      for (let k = 0; k < 40; k++) { x.fillStyle = `rgba(60,35,15,${0.08 + R() * 0.12})`; x.fillRect(R() * n, i * 64 + R() * 64, 20 + R() * 60, 1 + R() * 2); }
      x.fillStyle = '#4a2e18'; x.fillRect(0, i * 64, n, 3);
      const j = (i * 97) % n; x.fillRect(j, i * 64, 3, 64);
    }
  }),
  stone: tiled(256, (x, n) => {    // big stone blocks with mortar, a bit of moss low down
    x.fillStyle = '#5a5248'; x.fillRect(0, 0, n, n);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
      const w = n / 2.5, off = (r % 2) * w / 2, bx = c * w - off, by = r * 64;
      const v = 128 + Math.floor(R() * 30);
      x.fillStyle = `rgb(${v + 14},${v + 4},${v - 12})`;
      for (const dx of [0, n]) { x.beginPath(); x.roundRect(bx + dx + 3, by + 3, w - 6, 58, 6); x.fill(); }
      for (let k = 0; k < 12; k++) { x.fillStyle = `rgba(40,30,20,${0.06 + R() * 0.1})`; x.beginPath(); x.arc(R() * n, by + R() * 64, 2 + R() * 6, 0, 7); x.fill(); }
    }
  }),
  beams: tiled(128, (x, n) => {
    x.fillStyle = '#4a3020'; x.fillRect(0, 0, n, n);
    for (let i = 0; i < 30; i++) { x.fillStyle = `rgba(20,10,5,${0.1 + R() * 0.2})`; x.fillRect(0, R() * n, n, 1 + R() * 2); }
    x.fillStyle = '#2a1a10'; x.fillRect(0, 0, n, 6);
  }),
  bark: tiled(128, (x, n) => {
    x.fillStyle = '#6a4628'; x.fillRect(0, 0, n, n);
    for (let i = 0; i < 40; i++) { x.strokeStyle = `rgba(30,18,8,${0.2 + R() * 0.4})`; x.lineWidth = 1 + R() * 3; const p = R() * n; x.beginPath(); x.moveTo(0, p); x.bezierCurveTo(n / 3, p + (R() - 0.5) * 12, 2 * n / 3, p + (R() - 0.5) * 12, n, p); x.stroke(); }
  }),
  crate: tiled(128, (x, n) => {
    x.fillStyle = '#a8763e'; x.fillRect(0, 0, n, n);
    for (let i = 0; i < 4; i++) { x.fillStyle = '#5a3a1c'; x.fillRect(0, i * 32, n, 2); }
    x.fillStyle = '#7a5028'; x.fillRect(0, 0, 10, n); x.fillRect(n - 10, 0, 10, n); x.fillRect(0, 0, n, 10); x.fillRect(0, n - 10, n, 10);
  }),
  stripes: tiled(128, (x, n) => {  // hazard stripes for the barriers
    x.fillStyle = '#e8b81c'; x.fillRect(0, 0, n, n);
    x.fillStyle = '#1c1c1c';
    for (let i = -2; i < 4; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64 + 32, 0); x.lineTo(i * 64 + 32 + n, n); x.lineTo(i * 64 + n, n); x.fill(); }
  }),
  rug: canvas(512, 512, (x, n) => {
    x.fillStyle = '#7a2a22'; x.beginPath(); x.ellipse(n / 2, n / 2, n / 2 - 2, n / 2 - 2, 0, 0, 7); x.fill();
    for (const [r, c] of [[0.44, '#d8a040'], [0.4, '#7a2a22'], [0.3, '#2f6a5a'], [0.26, '#d8a040'], [0.22, '#7a2a22']]) { x.fillStyle = c; x.beginPath(); x.ellipse(n / 2, n / 2, n * r, n * r, 0, 0, 7); x.fill(); }
    x.fillStyle = '#e8d8b0';   // a paw print in the middle
    x.beginPath(); x.ellipse(n / 2, n / 2 + 20, 46, 38, 0, 0, 7); x.fill();
    for (const [dx, dy] of [[-52, -36], [-18, -62], [18, -62], [52, -36]]) { x.beginPath(); x.ellipse(n / 2 + dx, n / 2 + dy, 16, 20, 0, 0, 7); x.fill(); }
    for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2; x.fillStyle = '#d8a040'; x.beginPath(); x.arc(n / 2 + Math.cos(a) * n * 0.35, n / 2 + Math.sin(a) * n * 0.35, 5, 0, 7); x.fill(); }
  }),
};

// a box with UVs from world position (texture tiles every `tile` metres on every face)
function uvWorld(geo, tile = 1) {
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
  G.scene.add(group);
  const colliders = [];
  const lam = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
  const MAT = {
    floor: lam(0xffffff, { map: TEX.planks }), stone: lam(0xffffff, { map: TEX.stone }), beam: lam(0xffffff, { map: TEX.beams }),
    hallFloor: lam(0xb8b0a8, { map: TEX.stone }), wood: lam(0x7a4e2a), woodDark: lam(0x4a2e18), bark: lam(0xffffff, { map: TEX.bark }),
    crate: lam(0xffffff, { map: TEX.crate }), metal: lam(0x3a3c40), iron: lam(0x24262a), stripes: lam(0xffffff, { map: TEX.stripes }),
    leaf: lam(0x3f8a3a, { side: THREE.DoubleSide }), leafDark: lam(0x2a6430, { side: THREE.DoubleSide }), vine: lam(0x35602a),
    pot: lam(0xa85a38), bone: lam(0xe0d6bc), rock: lam(0x6a6660), scaffold: lam(0x8a8e94), cone: lam(0xe86a1c), white: lam(0xe8e4dc),
    needles: lam(0x2a6a3a), gold: lam(0xe8b830, { emissive: 0x3a2400 }), red: lam(0xb82a26), paper: lam(0xf0e6c8),
  };

  // ---- static geometry, merged per material at the end ----
  const bins = new Map();   // material -> [geometry]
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
  function box(cx, cy, cz, sx, sy, sz, mat, solid = true, tile = 1) {
    const g = uvWorld(new THREE.BoxGeometry(sx, sy, sz).translate(cx, cy, cz), tile);
    put(g, mat);
    if (solid) collide(cx - sx / 2, cy - sy / 2, cz - sz / 2, cx + sx / 2, cy + sy / 2, cz + sz / 2);
  }
  const box2 = (x0, y0, z0, x1, y1, z1, mat, solid = true) => box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, mat, solid);

  // ---- rooms: floor, ceiling, walls with openings ----
  // gaps: { n|s|e|w: [[from, to, height], ...] } along the wall (x for n/s, z for e/w); skip: sides with no wall
  function room(r, floorMat, gaps = {}, skip = []) {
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
        if (alongX) box2(b0, y0, fixed[0], b1, y1, fixed[1], MAT.stone); else box2(fixed[0], y0, b0, fixed[1], y1, b1, MAT.stone);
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
  room(MODE, MAT.floor, { e: [[SIDE.z0, SIDE.z1, H]] });
  room(FOYER, MAT.hallFloor, { s: [[HALL.x0, HALL.x1, H]] });
  // beams across the big rooms' ceilings
  for (let x = LOBBY.x0 + 2; x < LOBBY.x1; x += 4) box2(x - 0.15, LOBBY.h - 0.35, LOBBY.z0, x + 0.15, LOBBY.h, LOBBY.z1, MAT.woodDark, false);
  for (let z = MODE.z0 + 3; z < MODE.z1; z += 3) box2(MODE.x0, MODE.h - 0.35, z - 0.15, MODE.x1, MODE.h, z + 0.15, MAT.woodDark, false);
  for (let z = HALL.z0 + 1; z < HALL.z1; z += 2.5) box2(HALL.x0, H - 0.25, z - 0.12, HALL.x1, H, z + 0.12, MAT.woodDark, false);
  for (let x = SIDE.x0 + 1; x < SIDE.x1; x += 2.5) box2(x - 0.12, H - 0.25, SIDE.z0, x + 0.12, H, SIDE.z1, MAT.woodDark, false);
  // wooden door frames where the halls meet the rooms
  // (posts and lintel sit inside the opening and stand 3 cm proud of both wall faces: no face shares a plane with the stone)
  const FW = 0.14, FD = T / 2 + 0.03;
  const frameZ = (z, x0, x1, h) => { box2(x0, 0, z - FD, x0 + FW, h, z + FD, MAT.wood); box2(x1 - FW, 0, z - FD, x1, h, z + FD, MAT.wood); box2(x0, h - 0.18, z - FD, x1, h, z + FD, MAT.wood); };
  const frameX = (x, z0, z1, h) => { box2(x - FD, 0, z0, x + FD, h, z0 + FW, MAT.wood); box2(x - FD, 0, z1 - FW, x + FD, h, z1, MAT.wood); box2(x - FD, h - 0.18, z0, x + FD, h, z1, MAT.wood); };
  frameZ(LOBBY.z0 - T / 2, HALL.x0, HALL.x1, H);
  frameZ(FOYER.z1 + T / 2, HALL.x0, HALL.x1, H);
  frameX(MODE.x1 + T / 2, SIDE.z0, SIDE.z1, H);
  frameX(HALL.x0 - T / 2, SIDE.z0, SIDE.z1, H);

  // ---- signs (canvas on a wooden board) ----
  const dynamic = [];   // meshes that aren't merged (signs, boards, buckets, flames)
  function sign(lines, w, h, opts = {}) {
    const px = 256;
    const tex = canvas(Math.round(w * px), Math.round(h * px), (x, cw, ch) => {
      x.fillStyle = opts.bg ?? '#5a3a1e'; x.fillRect(0, 0, cw, ch);
      if (!opts.flat) { for (let i = 0; i < ch; i += 40) { x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(0, i, cw, 3); } x.strokeStyle = '#2a1a0c'; x.lineWidth = 14; x.strokeRect(7, 7, cw - 14, ch - 14); }
      x.textAlign = 'center'; x.textBaseline = 'middle';
      const total = lines.reduce((s, l) => s + l.size * 1.2, 0);
      let y = ch / 2 - total / 2;
      for (const l of lines) {
        y += l.size * 0.6;
        x.font = `bold ${l.size}px ${l.font ?? 'monospace'}`;
        const fit = (cw * 0.88) / Math.max(1, x.measureText(l.text).width);   // too wide: shrink to fit
        if (fit < 1) x.font = `bold ${Math.floor(l.size * fit)}px ${l.font ?? 'monospace'}`;
        x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillText(l.text, cw / 2 + 4, y + 4);
        x.fillStyle = l.color ?? '#f2e2b0'; x.fillText(l.text, cw / 2, y);
        y += l.size * 0.6;
      }
      opts.draw?.(x, cw, ch);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    return m;
  }
  function place(obj, x, y, z, ry = 0) { obj.position.set(x, y, z); obj.rotation.y = ry; group.add(obj); dynamic.push(obj); return obj; }
  // the way a sign (a plane faces +z) or a torch looks: ry = 0 faces south, PI north, PI/2 east, -PI/2 west
  const FACE = { south: 0, north: Math.PI, east: Math.PI / 2, west: -Math.PI / 2 };

  // the big welcome board on the lobby's north wall, over the hall
  place(sign([{ text: 'APE LOBBY', size: 120, color: '#ffd77a' }, { text: 'GORE PLAYGROUND', size: 44 }], 4.4, 1.3), 0, H + 0.75, LOBBY.z0 + 0.02, FACE.south);
  // the hall: arrows to the mode room and the store
  place(sign([{ text: '← MODE ROOM', size: 70 }], 1.9, 0.5), HALL.x1 - 0.02, 2.2, (SIDE.z0 + SIDE.z1) / 2, FACE.west);
  place(sign([{ text: 'MODE ROOM', size: 64 }], 1.9, 0.42), HALL.x0 - T - 0.03, H - 0.45, (SIDE.z0 + SIDE.z1) / 2, FACE.east);
  place(sign([{ text: 'STORE ↑', size: 64 }], 1.4, 0.42), HALL.x0 + 0.02, 2.2, -9.5, FACE.east);
  place(sign([{ text: 'MODES ↑', size: 64 }, { text: 'STORE ↑', size: 44, color: '#c8b890' }], 1.4, 0.7), HALL.x1 - 0.02, 2.0, -9.5, FACE.west);
  // inside the mode room
  place(sign([{ text: 'MODE ROOM', size: 110, color: '#ffd77a' }, { text: 'PUSH A BUTTON TO GO', size: 40 }], 4.2, 1.2), (MODE.x0 + MODE.x1) / 2, 3.6, MODE.z0 + 0.02, FACE.south);

  // ---- torches: an iron bracket, a stick, a flame that flickers ----
  const flames = [];
  const flameGeo = new THREE.ConeGeometry(0.07, 0.24, 6).translate(0, 0.12, 0), innerGeo = new THREE.ConeGeometry(0.04, 0.15, 6).translate(0, 0.075, 0);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xff7a1c, toneMapped: false }), innerMat = new THREE.MeshBasicMaterial({ color: 0xffe080, toneMapped: false });
  const glowTex = canvas(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,170,70,0.9)'); g.addColorStop(1, 'rgba(255,120,30,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
  const glowMat = new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  function torch(x, y, z, ry) {   // on a wall; ry: the way it sticks out (FACE.*)
    const o = new THREE.Object3D(); o.position.set(x, y, z); o.rotation.y = ry; o.updateMatrix();
    const at = (lx, ly, lz) => new THREE.Vector3(lx, ly, lz).applyMatrix4(o.matrix);
    let p = at(0, 0, 0.06); box(p.x, p.y, p.z, 0.08, 0.16, 0.12, MAT.iron, false);
    p = at(0, 0.12, 0.16); put(new THREE.CylinderGeometry(0.035, 0.025, 0.42, 6), MAT.woodDark, p.x, p.y, p.z, ry, 0.35);
    p = at(0, 0.33, 0.24); put(new THREE.CylinderGeometry(0.06, 0.045, 0.08, 6), MAT.iron, p.x, p.y, p.z);
    const f = new THREE.Group(); f.position.copy(at(0, 0.36, 0.24));
    f.add(new THREE.Mesh(flameGeo, flameMat), new THREE.Mesh(innerGeo, innerMat));
    const glow = new THREE.Sprite(glowMat); glow.scale.setScalar(0.7); glow.position.y = 0.12; f.add(glow);
    group.add(f);
    flames.push({ f, glow, ph: R() * 10 });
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
  const leafGeo = new THREE.PlaneGeometry(0.16, 0.09).translate(0.08, 0, 0);
  function vine(x, top, z, len, seed) {
    const r = seeded(seed), pts = [];
    for (let i = 0; i <= 5; i++) pts.push(new THREE.Vector3(x + (r() - 0.5) * 0.18, top - (i / 5) * len, z + (r() - 0.5) * 0.18));
    const curve = new THREE.CatmullRomCurve3(pts);
    put(new THREE.TubeGeometry(curve, 10, 0.022, 4), MAT.vine);
    for (let i = 0; i < len * 6; i++) {
      const p = curve.getPointAt(Math.min(1, (i + 0.5) / (len * 6)));
      put(leafGeo, r() < 0.5 ? MAT.leaf : MAT.leafDark, p.x, p.y, p.z, r() * 6.3, -0.4 + r() * 0.3, 0.3 * (r() - 0.5));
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
    put(uvWorld(new THREE.BoxGeometry(s, s, s), s), MAT.crate, x, y + s / 2, z);
    collide(x - s / 2, y, z - s / 2, x + s / 2, y + s, z + s / 2);
  }
  function round(x, z, r, y0, y1) {   // a cylinder as two crossed boxes (their corners stay inside it)
    const a = r * 0.92, b = r * 0.4;
    collide(x - a, y0, z - b, x + a, y1, z + b);
    collide(x - b, y0, z - a, x + b, y1, z + a);
    collide(x - r * 0.7, y0, z - r * 0.7, x + r * 0.7, y1, z + r * 0.7);
  }
  function barrel(x, z, y = 0) {
    put(new THREE.CylinderGeometry(0.3, 0.3, 0.85, 10), MAT.wood, x, y + 0.425, z);
    for (const hy of [0.15, 0.7]) put(new THREE.CylinderGeometry(0.31, 0.31, 0.05, 10), MAT.iron, x, y + hy, z);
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
    const m = sign([], 0.62, 0.85, { flat: true, bg: '#e8d8a8', draw: (c, w, h) => {
      c.fillStyle = 'rgba(120,80,30,0.25)'; for (let i = 0; i < 40; i++) { const r = seeded(seed + i); c.beginPath(); c.arc(r() * w, r() * h, 4 + r() * 18, 0, 7); c.fill(); }
      c.fillStyle = '#3a1a0c'; c.textAlign = 'center'; c.font = 'bold 34px serif'; c.fillText('WANTED', w / 2, 44);
      c.fillStyle = '#c8b888'; c.fillRect(20, 66, w - 40, 104);
      c.fillStyle = '#2a1a10';   // a toothy grin with glowing eyes: the poster's idea of its face
      c.beginPath(); c.ellipse(w / 2, 120, 48, 40, 0, 0, 7); c.fill();
      c.fillStyle = '#e83a1c'; c.beginPath(); c.arc(w / 2 - 18, 108, 7, 0, 7); c.arc(w / 2 + 18, 108, 7, 0, 7); c.fill();
      c.fillStyle = '#f0e8d0'; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(w / 2 - 27 + i * 9, 128); c.lineTo(w / 2 - 22 + i * 9, 142); c.lineTo(w / 2 - 18 + i * 9, 128); c.fill(); }
      c.fillStyle = '#3a1a0c'; c.font = 'bold 26px serif'; c.fillText(title, w / 2, 196);
      c.font = '16px serif'; c.fillText(sub, w / 2, 214);
    } });
    m.rotation.z = (seeded(seed)() - 0.5) * 0.12;
    place(m, x, y, z, ry);
  }

  // north wall of the lobby, either side of the hall: posters, plants, crates and a barrel
  poster(-3.3, 1.8, LOBBY.z0 + 0.02, FACE.south, 'BONEGRIN', 'DEAD OR DEAD', 7);
  poster(3.3, 1.8, LOBBY.z0 + 0.02, FACE.south, 'BONEGRIN', 'DO NOT FEED', 19);
  plant(-2.2, LOBBY.z0 + 0.55, 1.1, 3); plant(2.2, LOBBY.z0 + 0.55, 1.1, 5);
  crate(-6.9, -6.2, 0.75); crate(-6.1, -6.25, 0.6); crate(-6.85, -6.15, 0.55, 0.75); barrel(-5.2, -6.35);
  // skull piles: north-east corner of the lobby and in the mode room next to Bonegrin's button
  // (turned in quarter turns so a box can follow them; the box takes the model's own size once it loads)
  const piles = [{ x: 6.6, z: -5.7, s: 1.5, ry: Math.PI / 2 }, { x: -22.8, z: -18.9, s: 1.4, ry: Math.PI }];
  for (const p of piles) { p.col = { min: new THREE.Vector3(p.x - 0.3 * p.s, 0, p.z - 0.3 * p.s), max: new THREE.Vector3(p.x + 0.3 * p.s, 0.3 * p.s, p.z + 0.3 * p.s) }; colliders.push(p.col); }
  bones(5.6, -6.1, 8, 31); bones(7.2, -4.6, 6, 37);
  // the round rug in the middle
  const rug = new THREE.Mesh(new THREE.CircleGeometry(2.4, 40), new THREE.MeshLambertMaterial({ map: TEX.rug, transparent: true }));
  rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.006, 0.3); group.add(rug);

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
  const SHELF = { x: LOBBY.x1 - 0.42, z0: -5.0, z1: -1.0, y: 0.78 };
  box2(SHELF.x - 0.35, SHELF.y - 0.08, SHELF.z0, SHELF.x + 0.35, SHELF.y, SHELF.z1, MAT.wood);
  for (const z of [SHELF.z0 + 0.06, SHELF.z1 - 0.06]) for (const dx of [-0.29, 0.29]) box(SHELF.x + dx, (SHELF.y - 0.08) / 2, z, 0.08, SHELF.y - 0.08, 0.08, MAT.woodDark, false);
  box2(SHELF.x - 0.3, 0.12, SHELF.z0, SHELF.x + 0.3, 0.16, SHELF.z1, MAT.woodDark, false);
  collide(SHELF.x - 0.35, 0, SHELF.z0, SHELF.x + 0.35, SHELF.y - 0.08, SHELF.z1);
  // paint splats on the wall behind, in every colour
  const splatTex = canvas(1024, 256, (x, w, h) => {
    const r = seeded(404);
    for (let i = 0; i < 60; i++) { x.fillStyle = '#' + new THREE.Color(DYES[i % DYES.length]).getHexString(); x.globalAlpha = 0.5 + r() * 0.4; const px = r() * w, py = r() * h * 0.8 + h * 0.2; x.beginPath(); x.arc(px, py, 6 + r() * 26, 0, 7); x.fill(); x.fillRect(px - 2, py, 4, r() * 50); }
  });
  const splats = new THREE.Mesh(new THREE.PlaneGeometry(4, 1), new THREE.MeshLambertMaterial({ map: splatTex, transparent: true }));
  place(splats, LOBBY.x1 - 0.015, SHELF.y + 0.5, (SHELF.z0 + SHELF.z1) / 2, FACE.west);
  place(sign([{ text: 'DYE STATION', size: 90, color: '#ffd77a' }, { text: 'DIP A HAND IN A BUCKET', size: 40 }], 2.6, 0.8), LOBBY.x1 - 0.02, 2.55, (SHELF.z0 + SHELF.z1) / 2, FACE.west);
  const buckets = [];
  const bucketGeo = new THREE.CylinderGeometry(0.115, 0.095, 0.2, 12, 1, true), bucketBottom = new THREE.CircleGeometry(0.095, 12);
  const bandGeo = new THREE.CylinderGeometry(0.108, 0.104, 0.07, 12, 1, true), paintGeo = new THREE.CircleGeometry(0.108, 16), handleGeo = new THREE.TorusGeometry(0.115, 0.006, 4, 12, Math.PI);
  const bucketMat = new THREE.MeshLambertMaterial({ color: 0x9aa0a8, side: THREE.DoubleSide });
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
  place(sign([{ text: 'LOOKING GOOD', size: 46 }], 1.2, 0.24), LOBBY.x1 - 0.07, 2.66, 1.4, FACE.west);
  const dyeLabel = sign([{ text: 'YOUR COAT: BLUE', size: 52 }], 1.8, 0.3, { bg: '#2a1a0e' });
  place(dyeLabel, LOBBY.x1 - 0.02, 1.62, (SHELF.z0 + SHELF.z1) / 2, FACE.west);
  function drawDyeLabel(color) {
    const i = DYES.indexOf(color), name = i >= 0 ? DYE_NAMES[i] : 'CUSTOM';
    const c = dyeLabel.material.map.image, x = c.getContext('2d');
    x.fillStyle = '#2a1a0e'; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#' + new THREE.Color(color).getHexString(); x.beginPath(); x.arc(46, c.height / 2, 24, 0, 7); x.fill();
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 46px monospace'; x.fillStyle = '#f2e2b0';
    x.fillText(`YOUR COAT: ${name}`, c.width / 2 + 24, c.height / 2);
    dyeLabel.material.map.needsUpdate = true;
  }
  drawDyeLabel(G.myColor);

  // ---- Shady's boombox (south wall, behind you at spawn): his music, PAUSE / PLAY / NEXT buttons on its top ----
  const radioSign = place(sign([], 1.8, 0.55, { flat: true, bg: '#1a120c' }), 0.5, 1.25, LOBBY.z1 - 0.02, FACE.north);
  box2(0.5 - 0.96, 1.25 - 0.33, LOBBY.z1 - 0.018, 0.5 + 0.96, 1.25 + 0.33, LOBBY.z1, MAT.woodDark, false);   // its frame
  const radio = buildBoombox(G, { parent: group, colliders, pos: new THREE.Vector3(0.5, 0, LOBBY.z1 - 0.25), yaw: FACE.north, sign: radioSign });

  // ---- the leaderboard (west wall, over the computer): every ape in this lobby ----
  const BOARD_W = 3.2, BOARD_H = 1.75;   // 819 x 448 px: two columns of six apes
  const board = sign([], BOARD_W, BOARD_H, { flat: true, bg: '#14100c' });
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
    const c = board.material.map.image, x = c.getContext('2d'), w = c.width, h = c.height;
    x.fillStyle = '#14100c'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#d8a040'; x.lineWidth = 12; x.strokeRect(6, 6, w - 12, h - 12);
    x.textAlign = 'left'; x.textBaseline = 'middle';
    x.textAlign = 'center';
    x.fillStyle = '#ffd77a'; x.font = 'bold 56px monospace'; x.fillText('APES IN THE LOBBY', w / 2, 58);
    x.fillStyle = '#c8a870'; x.font = 'bold 28px monospace'; x.fillText(`${head} · ${list.length} / ${st?.max ?? '-'} APES`, w / 2, 104);
    x.fillStyle = '#d8a040'; x.fillRect(36, 126, w - 72, 4);
    const cols = 2, rows = 6, cw = (w - 80) / cols, rh = (h - 150) / rows;
    list.slice(0, cols * rows).forEach((p, i) => {
      const cx = 40 + Math.floor(i / rows) * cw, cy = 140 + (i % rows) * rh + rh / 2;
      if (p.me) { x.fillStyle = 'rgba(216,160,64,0.18)'; x.beginPath(); x.roundRect(cx - 6, cy - rh / 2 + 4, cw - 20, rh - 8, 12); x.fill(); }
      x.fillStyle = '#' + new THREE.Color(p.color).getHexString(); x.beginPath(); x.arc(cx + 30, cy, 22, 0, 7); x.fill();
      x.strokeStyle = '#000'; x.lineWidth = 3; x.stroke();
      x.textAlign = 'left'; x.fillStyle = '#f2e2b0'; x.font = 'bold 40px monospace';
      x.fillText(p.nr ? `APE ${p.nr}` : 'YOU', cx + 66, cy);
      x.font = 'bold 22px monospace'; x.fillStyle = '#c8a870';
      x.fillText([p.me && p.nr ? 'YOU' : '', p.host ? 'HOST' : ''].filter(Boolean).join(' · '), cx + 210, cy + 2);
    });
    if (list.length > cols * rows) { x.fillStyle = '#c8a870'; x.font = 'bold 28px monospace'; x.textAlign = 'right'; x.fillText(`+${list.length - cols * rows} MORE`, w - 40, h - 30); }
    board.material.map.needsUpdate = true;
  }
  drawBoard();

  // ---- the mode room: buttons to the other maps on stone daises, facing the door ----
  const MODE_BUTTONS = [
    { z: -11.2, label: 'PLAYGROUND', sub: 'RIP DUMMIES APART', color: 0x30c060, map: 'playground' },
    { z: -14, label: 'BONEGRIN', sub: 'THE DARK MAP. 2-20 APES', color: 0xd02020, map: 'baboon' },
  ];
  const daisX = MODE.x0 + 3.2;
  for (const b of MODE_BUTTONS) {
    box2(daisX - 0.8, 0, b.z - 0.8, daisX + 0.8, 0.2, b.z + 0.8, MAT.stone);
    G.makeMapButton?.(group, new THREE.Vector3(daisX, 0.2, b.z), FACE.east, b.label, b.sub, b.color, () => G.setMap(b.map), colliders);
  }
  // a third dais waits for the next mode
  box2(daisX - 0.8, 0, -16.8 - 0.8, daisX + 0.8, 0.2, -16.8 + 0.8, MAT.stone);
  box(daisX, 0.63, -16.8, 0.36, 0.86, 0.36, MAT.iron);
  place(sign([{ text: 'SOON', size: 70, color: '#e8b81c' }], 0.5, 0.25), daisX + 0.19, 0.78, -16.8, FACE.east);
  // a board over each button with the mode's name
  for (const b of MODE_BUTTONS) {
    const col = '#' + new THREE.Color(b.color).getHexString();
    place(sign([{ text: b.label, size: 84, color: col }, { text: b.sub, size: 36 }], 2.3, 0.75), MODE.x0 + 0.03, 2.75, b.z, FACE.east);
  }
  place(sign([{ text: 'NEW MODE', size: 84, color: '#a8a8a8' }, { text: 'COMING SOON', size: 36, color: '#e8b81c' }], 2.3, 0.75), MODE.x0 + 0.03, 2.75, -16.8, FACE.east);
  bones(-22.6, -17.2, 10, 41); bones(-20.5, -19.2, 6, 43);
  crate(-13, -19.3, 0.7); crate(-13.8, -19.35, 0.55); barrel(-13.1, -8.7);
  plant(-12.7, -10.8, 1.0, 9); plant(-12.7, -17.2, 1.0, 13);
  poster(-17, 1.9, MODE.z0 + 0.02, FACE.south, 'BONEGRIN', 'SEEN IN THE WOODS', 23);
  const rug2 = new THREE.Mesh(new THREE.CircleGeometry(2.0, 40), rug.material);
  rug2.rotation.x = -Math.PI / 2; rug2.position.set(-17.5, 0.006, -14); group.add(rug2);

  // ---- the store (north end): closed. Its door has a sticky note; barriers and scaffolding in front ----
  const DOOR = { x: 0, z: FOYER.z0, w: 1.8, h: 2.7 };
  box2(DOOR.x - DOOR.w / 2 - 0.2, 0, DOOR.z, DOOR.x + DOOR.w / 2 + 0.2, DOOR.h + 0.2, DOOR.z + 0.12, MAT.woodDark, false);   // frame
  box2(DOOR.x - DOOR.w / 2, 0, DOOR.z + 0.1, DOOR.x, DOOR.h, DOOR.z + 0.18, MAT.wood, false);   // two closed door leaves
  box2(DOOR.x + 0.01, 0, DOOR.z + 0.1, DOOR.x + DOOR.w / 2, DOOR.h, DOOR.z + 0.18, MAT.wood, false);
  for (const [x0, x1] of [[DOOR.x - DOOR.w / 2, DOOR.x], [DOOR.x + 0.01, DOOR.x + DOOR.w / 2]]) for (const y of [0.6, 1.7]) box2(x0 + 0.1, y, DOOR.z + 0.18, x1 - 0.1, y + 0.7, DOOR.z + 0.2, MAT.woodDark, false);
  for (const x of [-0.12, 0.13]) box(x, 1.3, DOOR.z + 0.22, 0.04, 0.24, 0.04, MAT.gold, false);   // handles
  box2(DOOR.x - 0.7, 1.15, DOOR.z + 0.21, DOOR.x + 0.7, 1.25, DOOR.z + 0.24, MAT.iron, false);    // a chain bar across
  collide(DOOR.x - DOOR.w / 2 - 0.2, 0, DOOR.z, DOOR.x + DOOR.w / 2 + 0.2, DOOR.h + 0.2, DOOR.z + 0.25);
  const note = sign([], 0.42, 0.42, { flat: true, bg: '#f8e870', draw: (x, w, h) => {
    x.fillStyle = 'rgba(0,0,0,0.08)'; x.fillRect(0, 0, w, 22);
    x.fillStyle = '#2a2a6a'; x.textAlign = 'center'; x.font = 'bold 22px cursive, sans-serif';
    x.fillText('Cosmetics', w / 2, 36); x.font = 'bold 30px cursive, sans-serif'; x.fillText('COMING', w / 2, 66); x.fillText('SOON!', w / 2, 92);
    x.font = '16px cursive, sans-serif'; x.fillText('- the apes', w / 2 + 14, 116);
  } });
  note.rotation.z = 0.08;
  place(note, DOOR.x + 0.45, 1.55, DOOR.z + 0.205, FACE.south);
  place(sign([{ text: 'COSMETICS STORE', size: 78, color: '#ffd77a' }], 3.4, 0.6), 0, DOOR.h + 0.75, FOYER.z0 + 0.02, FACE.south);
  place(sign([{ text: 'CLOSED', size: 70, color: '#ffffff' }], 0.9, 0.3, { bg: '#b82a26' }), DOOR.x - 0.45, 1.95, DOOR.z + 0.205, FACE.south).rotation.z = -0.1;
  // striped barriers (sawhorses) and cones
  function barrier(x, z, ry) {
    const o = new THREE.Object3D(); o.position.set(x, 0, z); o.rotation.y = ry; o.updateMatrix();
    const at = (lx, ly, lz) => new THREE.Vector3(lx, ly, lz).applyMatrix4(o.matrix);
    for (const y of [0.55, 0.9]) { const p = at(0, y, 0); put(uvWorld(new THREE.BoxGeometry(1.5, 0.14, 0.04), 0.5), MAT.stripes, p.x, p.y, p.z, ry); }
    for (const lx of [-0.65, 0.65]) for (const s of [-1, 1]) { const p = at(lx, 0.47, s * 0.12); put(new THREE.BoxGeometry(0.05, 0.98, 0.05), MAT.white, p.x, p.y, p.z, ry, s * 0.25); }
    collide(x - 0.75, 0.48, z - 0.04, x + 0.75, 0.97, z + 0.04);   // the two rails
    for (const lx of [-0.65, 0.65]) collide(x + lx - 0.04, 0, z - 0.2, x + lx + 0.04, 0.5, z + 0.2);   // the splayed legs
  }
  barrier(-1.1, FOYER.z0 + 1.6, 0); barrier(1.15, FOYER.z0 + 1.7, 0);
  for (const [x, z] of [[-2.4, -24.0], [2.5, -24.2], [0.05, -23.2], [-3.6, -22.0]]) {
    put(new THREE.ConeGeometry(0.15, 0.5, 8), MAT.cone, x, 0.29, z);
    put(new THREE.CylinderGeometry(0.11, 0.12, 0.06, 8), MAT.white, x, 0.3, z);
    put(new THREE.BoxGeometry(0.34, 0.04, 0.34), MAT.cone, x, 0.02, z);
  }
  // scaffolding against the store wall: pipes, two plank decks, a ladder
  const scaf = { x0: -4.6, x1: -1.6, z0: FOYER.z0 + 0.05, z1: FOYER.z0 + 1.15 };
  for (const x of [scaf.x0, (scaf.x0 + scaf.x1) / 2, scaf.x1]) for (const z of [scaf.z0 + 0.05, scaf.z1]) box(x, 1.9, z, 0.06, 3.8, 0.06, MAT.scaffold, false);
  for (const y of [1.3, 2.6]) {
    box2(scaf.x0, y - 0.1, scaf.z0, scaf.x1, y, scaf.z1, MAT.wood, false);   // decks you can stand on
    collide(scaf.x0, y - 0.3, scaf.z0, scaf.x1, y, scaf.z1);   // (thicker than they look, so you can't jump up through one)
    box2(scaf.x0, y + 0.95, scaf.z1 - 0.03, scaf.x1, y + 1.0, scaf.z1 + 0.03, MAT.scaffold, false);   // guard rail
  }
  for (const y of [0.3, 0.75]) box2(scaf.x0, y, scaf.z1 - 0.03, scaf.x1, y + 0.05, scaf.z1 + 0.03, MAT.scaffold, false);
  for (const s of [0, 1]) put(new THREE.CylinderGeometry(0.025, 0.025, 3.6, 5), MAT.scaffold, (scaf.x0 + scaf.x1) / 2, 1.9, scaf.z1 + 0.01, 0, 0, s ? 0.75 : -0.75);   // cross braces
  for (let y = 0.3; y < 2.6; y += 0.32) box2(scaf.x1 + 0.1, y, scaf.z1 + 0.05, scaf.x1 + 0.6, y + 0.04, scaf.z1 + 0.1, MAT.wood, false);   // ladder rungs
  for (const x of [scaf.x1 + 0.1, scaf.x1 + 0.6]) box2(x - 0.03, 0, scaf.z1 + 0.04, x + 0.03, 2.7, scaf.z1 + 0.11, MAT.wood, false);
  collide(scaf.x1 + 0.07, 0, scaf.z1 + 0.04, scaf.x1 + 0.63, 2.7, scaf.z1 + 0.12);   // the ladder: climb it like a wall
  // a paint tin and planks on the scaffold, a tarp-covered pile on the other side
  crate(3.6, FOYER.z0 + 0.6, 0.7); crate(3.9, FOYER.z0 + 1.45, 0.5); crate(3.6, FOYER.z0 + 0.6, 0.5, 0.7);
  for (let i = 0; i < 4; i++) put(new THREE.BoxGeometry(2.2, 0.04, 0.22), MAT.wood, 2.7, 0.02 + i * 0.045, FOYER.z1 - 0.8 - i * 0.03, 0.2 + i * 0.05);
  place(sign([{ text: 'UNDER', size: 60, color: '#1c1c1c' }, { text: 'CONSTRUCTION', size: 46, color: '#1c1c1c' }], 1.5, 0.5, { bg: '#e8b81c' }), 0, 0.74, FOYER.z0 + 1.68, FACE.south).rotation.z = 0.04;

  // ---- lights: two point lights for the mode room and the store foyer (the lobby uses the game's lamp).
  // They stay in the scene on every map (off there), so the light count, and so the shaders, never change.
  const extraLights = [new THREE.Vector3((MODE.x0 + MODE.x1) / 2, MODE.h - 0.6, (MODE.z0 + MODE.z1) / 2), new THREE.Vector3(0, FOYER.h - 0.5, (FOYER.z0 + FOYER.z1) / 2)].map((p) => {
    const l = new THREE.PointLight(0xffc890, 0, 13, 2); l.position.copy(p); G.scene.add(l); return l;
  });
  // a hanging lamp under each light (and under the lobby's)
  for (const [x, y, z] of [[0, LOBBY.h, 0], [(MODE.x0 + MODE.x1) / 2, MODE.h, (MODE.z0 + MODE.z1) / 2], [0, FOYER.h, (FOYER.z0 + FOYER.z1) / 2]]) {
    put(new THREE.CylinderGeometry(0.015, 0.015, 0.7, 4), MAT.iron, x, y - 0.35, z);
    put(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 10), MAT.woodDark, x, y - 0.72, z);   // a wheel of wood with candles on it
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; put(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 5), MAT.white, x + Math.cos(a) * 0.36, y - 0.63, z + Math.sin(a) * 0.36); }
  }
  const candleFlames = [];
  for (const [x, y, z] of [[0, LOBBY.h, 0], [(MODE.x0 + MODE.x1) / 2, MODE.h, (MODE.z0 + MODE.z1) / 2], [0, FOYER.h, (FOYER.z0 + FOYER.z1) / 2]]) {
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2, f = new THREE.Mesh(innerGeo, innerMat);
      f.position.set(x + Math.cos(a) * 0.36, y - 0.57, z + Math.sin(a) * 0.36);
      group.add(f); candleFlames.push(f);
    }
  }

  // ---- merge the static pieces ----
  for (const [mat, geos] of bins) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.matrixAutoUpdate = false;
    group.add(m);
  }
  bins.clear();

  // ---- Shady's skull pile model (loads after the lobby is up) ----
  new GLTFLoader().loadAsync('assets/skull-pile.glb').then((gltf) => {
    const near = gltf.scene.getObjectByName('SkullPile');
    if (!near) return;
    const mat = new THREE.MeshLambertMaterial({ map: near.material.map, normalMap: near.material.normalMap });
    for (const p of piles) {
      const m = new THREE.Mesh(near.geometry, mat); m.position.set(p.x, 0, p.z); m.rotation.y = p.ry; m.scale.setScalar(p.s); group.add(m);
      m.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(m), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
      // a mound: the box covers its middle 80% and two thirds of its height (the top is loose skulls)
      p.col.min.set(c.x - sz.x * 0.4, 0, c.z - sz.z * 0.4); p.col.max.set(c.x + sz.x * 0.4, b.max.y * 0.66, c.z + sz.z * 0.4);
    }
  }).catch((e) => console.warn('lobby skull piles failed to load', e));

  // ---- each frame: flames, the dye buckets, the board ----
  const _h = new THREE.Vector3(), _b = new THREE.Vector3();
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
    for (const fl of flames) {
      const k = 0.85 + Math.sin(t * 13 + fl.ph) * 0.08 + Math.sin(t * 29 + fl.ph * 3) * 0.06;
      fl.f.scale.set(1, k * 1.1, 1);
      fl.glow.material.opacity = 1;
      fl.glow.scale.setScalar(0.6 + k * 0.15);
    }
    for (const f of candleFlames) f.scale.y = 0.9 + Math.sin(t * 17 + f.position.x * 5 + f.position.z * 3) * 0.12;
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
        _h.copy(h.pos);
        if (Math.hypot(_h.x - _b.x, _h.z - _b.z) < 0.13 && _h.y < _b.y + 0.24 && _h.y > _b.y + 0.02) dip(bk, h);
      }
    }
    boardT += dt;
    if (boardT > 0.5) { boardT = 0; drawBoard(); }
    radio.step(dt);
  }
  // desktop page: click a bucket
  const ray = new THREE.Raycaster();
  G.renderer.domElement.addEventListener('click', (e) => {
    if (G.renderer.xr.isPresenting || !group.visible) return;
    ray.setFromCamera(new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1), G.camera);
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
    group, colliders, spawn: LOBBY_SPAWN, spawnYaw: 0, step, setActive, setTree, buckets, dip, drawBoard, radio,
    terminal: { pos: new THREE.Vector3(LOBBY.x0 + 0.75, 0, -1.0), yaw: Math.PI / 2 },   // its front faces east, into the room
    env: { background: 0x0c0a08, fog: [10, 48], hemi: 1.15, hemiColors: [0xd8c8b0, 0x3a2a1c], lamp: 30, lampPos: new THREE.Vector3(0, LOBBY.h - 0.9, 0) },
    rooms: { LOBBY, HALL, SIDE, MODE, FOYER },
  };
}
