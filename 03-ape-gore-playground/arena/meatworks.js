// Arena map 2, THE MEATWORKS: a dead meat factory at night. A long hall with a grinder in the middle, two
// conveyor lines, a steel walkway round three sides with a bridge over the grinder, and a cold room full of
// hanging meat at the east end. Tight, lots of corners, up and down: swords and shotguns.
// Shady, Dec 23: "make the map bigger": three more rooms. Through the north wall the smokehouse (ovens with fire in
// them) and the packing room (rows of shelves), through the south wall the loading dock (trucks, a container). Each has
// doors under the hall's walkway, and the smokehouse and the dock a door up on it.
import * as THREE from 'three';
import { PAINT, MARKER } from '../look/handmade.js';
import { createBuilder, seeded, canvas, scatterBones, splat, FACE } from './build.js';
import { createSurface } from '../look/surface.js';
import { dressMeatworks } from './decor.js';
import { TEX } from '../look/textures.js';
import { createAir, createBeams } from '../look/fx.js';

const X0 = -21, X1 = 21, Z0 = -14, Z1 = 14, H = 7, T = 0.5;
const N0 = -31, S1 = 31, HA = 5.6;  // the rooms behind the north and south walls: how far they go, and their height
const COLD = 11.5;          // x where the cold room's wall stands
const WALK = { y: 2.7, w: 2.2 };   // the walkway's top and width

const LAMPS = [[-14, 0], [-7, 0], [6.5, 0], [-14, -6], [-14, 6], [6.5, -7], [6.5, 7]], COLD_LAMPS = [-7, 0, 7], LAMP_Y = 4.95;
// the lamps of the new rooms: x, z, colour, the room
const WARM = 0xffc890, PALE = 0xe6f4e0, SODIUM = 0xffb468;
const SMOKE_LAMPS = [[-15.5, -18.6, WARM], [-5, -20.6, WARM], [-14, -28.6, WARM]], PACK_LAMPS = [[5.3, -18.4, PALE], [15.6, -18.4, PALE], [5.3, -26, PALE], [13.7, -26, PALE]],
  DOCK_LAMPS = [[-11.4, 18.8, SODIUM], [6.7, 18.8, SODIUM], [16.4, 18.8, SODIUM], [-9.4, 27.4, SODIUM], [4.6, 27.4, SODIUM], [16.4, 27.4, SODIUM]];
const NEW_LAMPS = [...SMOKE_LAMPS, ...PACK_LAMPS, ...DOCK_LAMPS];
const OVENS = [-17, -11.2, -5.4], OVEN_Z = -23.2;   // the smoke ovens: x, and where their mouths are

// what a wet floor mirrors: the lamps from below, among the trusses and the dark underside of the walkways
function lampPicture() {
  const w = X1 - X0, d = S1 - N0, S = 24;
  const texture = canvas(w * S, d * S, (x, cw, ch) => {
    x.fillStyle = '#0c1210'; x.fillRect(0, 0, cw, ch);
    x.setTransform(S, 0, 0, S, -X0 * S, -N0 * S);
    const glow = (cx, cz, c) => { const g = x.createRadialGradient(cx, cz, 0.1, cx, cz, 3.2); g.addColorStop(0, `rgba(${c},0.55)`); g.addColorStop(0.3, `rgba(${c},0.16)`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(cx - 4, cz - 4, 8, 8); };
    for (const [cx, cz] of LAMPS) glow(cx, cz, '200,255,225');
    for (const cz of COLD_LAMPS) glow(16.3, cz, '130,200,255');
    for (const [cx, cz, c] of NEW_LAMPS) glow(cx, cz, [c >> 16, (c >> 8) & 255, c & 255].join());
    x.fillStyle = '#050606'; for (let i = X0 + 3; i < X1; i += 6) x.fillRect(i - 0.16, N0, 0.32, d);
    x.fillRect(X0, Z0, COLD - X0, WALK.w); x.fillRect(X0, Z1 - WALK.w, COLD - X0, WALK.w); x.fillRect(X0, Z0, WALK.w, Z1 - Z0); x.fillRect(-1, Z0, 2, Z1 - Z0);
    x.fillStyle = '#f4fff8'; for (const [cx, cz] of LAMPS) x.fillRect(cx - 0.68, cz - 0.11, 1.36, 0.22);
    x.fillStyle = '#d0ecff'; for (const cz of COLD_LAMPS) x.fillRect(16.19, cz - 0.68, 0.22, 1.36);
    x.fillStyle = '#ffe8cc'; for (const [cx, cz] of NEW_LAMPS) x.fillRect(cx - 0.68, cz - 0.11, 1.36, 0.22);
  });
  texture.flipY = false;   // (v runs with z)
  return { texture, x0: X0, z0: N0, w, d, y: LAMP_Y };
}

export function buildMeatworks(parent) {
  const surface = createSurface({ box: [X0 - 0.6, -0.6, N0 - 0.6, X1 + 0.6, 7.2, S1 + 0.6], cell: 0.35, glow: true, foot: { color: 0x241a12, height: 0.5, amount: 0.75 }, lamps: lampPicture() });
  const B = createBuilder(parent, 'Meatworks', surface);
  const { put, box, box2, collide, round, shade, sign, place } = B;
  const rnd = seeded(909), mat = surface.mat;
  const flat = (c, o) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false, ...o });
  const paint = { shine: 0.45, hard: 30, bump: 0.35, grain: 0.8, grainAmt: 0.6, stain: 0.5 }, flesh = { shine: 1.2, hard: 34, bump: 0.8, grain: 1.9, grainAmt: 1.5, stain: 0.4, foot: 0 };
  const M = {
    floor: mat(0xffffff, TEX.concrete(), { shine: 0.6, hard: 40, stain: 0.55, grain: 0.7, grainAmt: 0.2, foot: 0, wet: 1, late: 2 }),
    tile: mat(0xffffff, TEX.tile(), { shine: 0.55, hard: 70, stain: 0.45, foot: 1, late: 1 }), brick: mat(0xffffff, TEX.brick(), { shine: 0.1, foot: 0, stain: 0.6, late: 1 }),
    steel: mat(0xe8eef0, TEX.steel(), { shine: 0.9, hard: 40, stain: 0.35 }), grate: mat(0xffffff, TEX.tread(), { shine: 0.8, hard: 34, stain: 0.5 }),
    belt: mat(0xffffff, TEX.belt(), { shine: 0.5, hard: 22 }), crate: mat(0xffffff, TEX.crate(), { shine: 0.12, stain: 0.45 }), stripe: mat(0xffffff, TEX.stripe(), { shine: 0.45, hard: 30, stain: 0.4 }),
    green: mat(0x3e6a58, null, paint), yellow: mat(0xd0a020, null, paint), red: mat(0xa82a20, null, paint), pipe: mat(0x5c6a64, null, paint),
    roof: mat(0x343a3c, TEX.steel(), { shine: 0, late: 1, stain: 0.7, foot: 0 }), iron: mat(0x3a3f42, null, { shine: 0.9, hard: 26, bump: 0.6, grain: 1.3, stain: 0.6 }), rust: mat(0x7a4424, null, { shine: 0.15, bump: 0.9, grain: 1.1, grainAmt: 0.9, stain: 0.7 }),
    bone: mat(0xe4d8c0, null, { shine: 0.4, hard: 24, grain: 2.2, foot: 0.3 }), meat: mat(0x9a2c2a, null, flesh), meatD: mat(0x701c1e, null, flesh), fat: mat(0xe0bfa4, null, { ...flesh, shine: 0.7, grainAmt: 0.45, bump: 0.6 }),
    dark: new THREE.MeshBasicMaterial({ color: 0x050607 }), lampOn: flat(0xe4fff0), lampRed: flat(0xff3a20), lampWarm: flat(0xffe2b8), ember: flat(0xff7a24), lampCold: flat(0xa8dcff),
    night: flat(0xffffff, { map: canvas(256, 128, (x, w, h) => {   // dirty panes with the moon somewhere behind
      const g = x.createRadialGradient(w * 0.62, h * 0.3, 4, w * 0.62, h * 0.3, 170); g.addColorStop(0, '#b4d4e8'); g.addColorStop(0.18, '#6c94b2'); g.addColorStop(1, '#182838');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(10,16,20,${0.06 + rnd() * 0.16})`; x.beginPath(); x.ellipse(rnd() * w, rnd() * h, 3 + rnd() * 26, 2 + rnd() * 12, rnd() * 3, 0, 7); x.fill(); }
      for (let i = 0; i < 22; i++) { x.fillStyle = `rgba(8,12,14,${0.1 + rnd() * 0.2})`; x.fillRect(rnd() * w, 0, 1 + rnd() * 3, 20 + rnd() * h); }
      x.fillStyle = '#060a0c'; for (const [a, b] of [[30, 20], [196, 74]]) { x.beginPath(); for (let i = 0; i < 9; i++) x.lineTo(a + Math.cos(i * 0.7) * (8 + rnd() * 16), b + Math.sin(i * 0.7) * (6 + rnd() * 12)); x.fill(); }   // broken panes
    }) }),
  };

  // ---- the shell ----
  box2(X0 - T, -1, N0 - T, X1 + T, 0, S1 + T, M.floor, true, 4);
  box2(X0 - T, H, Z0 - T, X1 + T, H + 0.4, Z1 + T, M.roof);
  // tiled up to 2.2 m, a green band, brick above. low, up: doorways [from, to] along it, on the floor and up on the walkway
  const wall = (x0, z0, x1, z1, h = H, low = [], up = []) => {
    const lx = x1 - x0 > z1 - z0, part = (a, b, ya, yb, m) => (lx ? box2(a, ya, z0, b, yb, z1, m) : box2(x0, ya, a, x1, yb, b, m));
    const [s, e] = lx ? [x0, x1] : [z0, z1];
    const row = (doors, ya, yb, m) => { let a = s; for (const [p, q] of [...doors, [e, e]]) { if (p > a) part(a, p, ya, yb, m); a = q; } };
    row(low, 0, 2.2, M.tile); part(s, e, 2.2, 2.42, M.green);
    if (up.length) { part(s, e, 2.42, WALK.y, M.brick); row(up, WALK.y, 4.3, M.brick); part(s, e, 4.3, h, M.brick); } else part(s, e, 2.42, h, M.brick);
    // hazard stripes round each doorway, standing out of the wall on both sides
    const c0 = (lx ? z0 : x0) - 0.07, c1 = (lx ? z1 : x1) + 0.07, trim = (a, b, ya, yb) => (lx ? box2(a, ya, c0, b, yb, c1, M.stripe, false, 1) : box2(c0, ya, a, c1, yb, b, M.stripe, false, 1));
    for (const [ds, ya, yb] of [[low, 0, 2.2], [up, WALK.y + 0.005, 4.3]]) for (const [a, b] of ds) { trim(a - 0.12, a + 0.03, ya, yb - 0.05); trim(b - 0.03, b + 0.12, ya, yb - 0.05); trim(a - 0.12, b + 0.12, yb - 0.05, yb + 0.07); }
  };
  const DOORS = [[-12.5, -9.9], [5.5, 8.1], [14.2, 16.4]], UP = [[-4.2, -1.8]];
  wall(X0 - T, Z0 - T, X1 + T, Z0, H, DOORS, UP); wall(X0 - T, Z1, X1 + T, Z1 + T, H, DOORS, UP); wall(X0 - T, Z0, X0, Z1); wall(X1, Z0, X1 + T, Z1);
  for (const [a, b, out] of [[N0 - T, Z0 - T, N0], [Z1 + T, S1 + T, S1]]) {   // the new rooms' shells
    box2(X0 - T, HA, a, X1 + T, HA + 0.4, b, M.roof);
    wall(X0 - T, a, X0, b, HA); wall(X1, a, X1 + T, b, HA); wall(X0, Math.min(out, out + Math.sign(out) * T), X1, Math.max(out, out + Math.sign(out) * T), HA);
    for (let x = X0 + 3; x < X1; x += 6) box2(x - 0.16, HA - 0.45, Math.max(a, N0), x + 0.16, HA, Math.min(b, S1), M.rust, false);
  }
  wall(-0.25, N0, 0.25, Z0 - T, HA, [[-29.4, -27], [-20.2, -17.8]]);   // between the smokehouse and the packing room
  for (let x = X0 + 3; x < X1; x += 6) { box2(x - 0.16, H - 0.55, Z0, x + 0.16, H, Z1, M.rust, false); for (const z of [Z0, Z1 - 0.3]) box2(x - 0.2, 2.42, z, x + 0.2, H - 0.55, z + 0.3, M.rust, false); }   // roof trusses on wall posts
  // high windows with a cold night behind them
  for (let x = X0 + 6; x < X1 - 2; x += 6) for (const [z, ry] of [[Z0 + 0.02, 0], [Z1 - 0.02, Math.PI]]) {
    put(new THREE.PlaneGeometry(2.6, 1.3), M.night, x, 5.4, z, ry);
    for (const o of [-1.3, -0.43, 0.43, 1.3]) box(x + o, 5.4, z, 0.07, 1.4, 0.08, M.iron, false); for (const y of [4.75, 5.4, 6.05]) box(x, y, z, 2.7, 0.07, 0.07, M.iron, false);
  }

  // ---- the walkway: along the north, west and south walls, and a bridge over the middle ----
  const y1 = WALK.y, y0 = y1 - 0.4;
  const walk = (x0, z0, x1, z1) => { box2(x0, y0, z0, x1, y1, z1, M.grate, true, 1); };
  walk(X0, Z0, COLD - 0.3, Z0 + WALK.w); walk(X0, Z1 - WALK.w, COLD - 0.3, Z1); walk(X0, Z0 + WALK.w, X0 + WALK.w, Z1 - WALK.w);
  walk(-1.0, Z0 + WALK.w, 1.0, Z1 - WALK.w);
  const edge = (x0, z0, x1, z1) => box2(x0, y0 - 0.03, z0, x1, y1 + 0.03, z1, M.stripe, false, 1);   // hazard stripes on its edge
  for (const s of [-1, 1]) { const zi = s < 0 ? Z0 + WALK.w : Z1 - WALK.w; edge(X0 + WALK.w, zi - 0.02, -1.0, zi + 0.02); edge(1.0, zi - 0.02, COLD - 0.3, zi + 0.02); }
  // rails with gaps to drop through; legs
  const rail = (x0, z0, x1, z1) => {
    const lx = x1 - x0 > z1 - z0, L = lx ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(L / 1.4));
    for (let i = 0; i <= n; i++) { const k = i / n; box(lx ? x0 + k * L : (x0 + x1) / 2, y1 + 0.26, lx ? (z0 + z1) / 2 : z0 + k * L, 0.05, 0.52, 0.05, M.yellow, false); }
    box((x0 + x1) / 2, y1 + 0.5, (z0 + z1) / 2, lx ? L : 0.05, 0.05, lx ? 0.05 : L, M.yellow, false); box((x0 + x1) / 2, y1 + 0.27, (z0 + z1) / 2, lx ? L : 0.035, 0.035, lx ? 0.035 : L, M.yellow, false);
    collide(lx ? x0 : x0 - 0.03, y1, lx ? z0 - 0.03 : z0, lx ? x1 : x1 + 0.03, y1 + 0.52, lx ? z1 + 0.03 : z1);
  };
  for (const s of [-1, 1]) {
    const z = s < 0 ? Z0 + WALK.w - 0.08 : Z1 - WALK.w + 0.08;
    rail(-17.6, z, -11.6, z); rail(-8.2, z, -1.3, z); rail(3.6, z, 9.2, z);
    for (const x of [-15, -8, 4, 9.4]) { box2(x - 0.1, 0, z - 0.1, x + 0.1, y0, z + 0.1, M.iron); shade(x, z, 0.3, 0.3); }
  }
  for (const x of [-0.92, 0.92]) for (const [a, b] of [[-10.6, -3.2], [3.2, 10.6]]) rail(x, a, x, b);
  rail(X0 + WALK.w - 0.08, -9.5, X0 + WALK.w - 0.08, -2.2); rail(X0 + WALK.w - 0.08, 2.2, X0 + WALK.w - 0.08, 9.5);
  // ways up: crates like steps at two corners, a steel stair at the other two
  B.stairs(-16.0, Z0 + WALK.w + 2.9, 'z-', 6, 0.48, 1.5, y1 * 6 / 7, M.steel); B.stairs(6.5 - 4.6, Z1 - WALK.w - 2.9, 'z+', 6, 0.48, 1.5, y1 * 6 / 7, M.steel);

  // ---- the grinder in the middle, under the bridge: a drum with teeth, a hopper, a tray of mince ----
  for (const s of [-1, 1]) {   // two of them, one each side of the bridge's shadow, mouths up
    const z = s * 4.3;
    box2(-1.9, 0, z - 1.3, 1.9, 0.85, z + 1.3, M.steel); shade(0, z, 3.8, 2.6);
    box2(-1.95, 0.85, z - 1.35, 1.95, 0.98, z + 1.35, M.stripe, true, 1);
    for (const sx of [-1, 1]) { put(new THREE.CylinderGeometry(0.5, 0.5, 0.3, 14), M.iron, sx * 2.05, 0.6, z, 0, 0, Math.PI / 2); for (let k = 0; k < 8; k++) put(new THREE.BoxGeometry(0.22, 0.16, 0.16), M.rust, sx * 2.06, 0.6 + Math.cos(k * 0.785) * 0.54, z + Math.sin(k * 0.785) * 0.54, 0, k * 0.785, 0); }   // cog wheels
    for (let r = 0; r < 2; r++) { const zz = z - 0.42 + r * 0.84; put(new THREE.CylinderGeometry(0.24, 0.24, 3.4, 10), M.iron, 0, 1.0, zz, 0, 0, Math.PI / 2); for (let k = 0; k < 26; k++) put(new THREE.ConeGeometry(0.07, 0.2, 4), M.bone, -1.6 + k * 0.128, 1.0 + Math.sin(k * 1.9) * 0.26, zz + Math.cos(k * 1.9) * 0.26, 0, Math.PI / 2 - k * 1.9); }
    collide(-1.7, 0.98, z - 0.68, 1.7, 1.22, z + 0.68);
    for (let k = 0; k < 16; k++) put(new THREE.DodecahedronGeometry(0.1 + rnd() * 0.09, 0), k % 4 ? M.meat : M.fat, -1.5 + rnd() * 3, 1.2, z + (rnd() - 0.5) * 1.1, rnd() * 6);
  }

  // ---- two conveyor lines (west half): belts on legs you can run along or crawl under ----
  for (const z of [-6.0, 6.0]) {
    box2(-15.5, 0.72, z - 0.6, -4.2, 0.96, z + 0.6, M.belt, true, 1.2);
    for (const s of [-1, 1]) box2(-15.55, 0.68, z + s * 0.66 - 0.06, -4.15, 1.04, z + s * 0.66 + 0.06, M.steel);
    for (let x = -15; x < -4; x += 2.1) for (const s of [-1, 1]) box2(x - 0.06, 0, z + s * 0.6 - 0.06, x + 0.06, 0.68, z + s * 0.6 + 0.06, M.iron);
    for (const x of [-15.5, -4.2]) put(new THREE.CylinderGeometry(0.17, 0.17, 1.2, 10), M.iron, x, 0.84, z, 0, Math.PI / 2);
    shade(-9.8, z, 9, 0.9);
    for (let i = 0; i < 5; i++) ham(-14.4 + i * 2.2 + rnd() * 0.6, 1.08, z + (rnd() - 0.5) * 0.3, rnd() * 6);
  }
  function ham(x, y, z, a) {   // a leg of meat with the bone sticking out
    put(new THREE.SphereGeometry(0.17, 9, 7), M.meat, x, y, z, a, 0, 0, 1.45, 0.75, 1); put(new THREE.SphereGeometry(0.15, 8, 6), M.fat, x - Math.cos(a) * 0.05, y + 0.035, z + Math.sin(a) * 0.05, a, 0, 0, 1.35, 0.72, 0.95);
    put(new THREE.CylinderGeometry(0.028, 0.028, 0.3, 6), M.bone, x + Math.cos(a) * 0.32, y, z - Math.sin(a) * 0.32, a, 0, Math.PI / 2); put(new THREE.SphereGeometry(0.045, 6, 5), M.bone, x + Math.cos(a) * 0.46, y, z - Math.sin(a) * 0.46);
  }

  // ---- a side of meat on a hook: half an animal, split down the middle. Its back is fat and skin, its front the
  // open cavity with the ribs showing; a thick leg above (it hangs by the hock), the neck and a short leg below ----
  const loft = (rings, n = 12) => {   // rings: [y, x offset, half width, half depth in front, half depth behind]
    const pos = [], idx = [];
    for (const [y, ox, w, f, bk] of rings) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, s = Math.sin(a); pos.push(ox + Math.cos(a) * w, y, s * (s > 0 ? f : bk)); }
    for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < n; i++) { const a = r * n + i, b = r * n + (i + 1) % n; idx.push(a, a + n, b, b, a + n, b + n); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  // (going up: neck, chest, belly, the round of the leg, the hock)
  const SHAPE = [[0.5, 0.07, 0.02, 0.02, 0.02], [0.53, 0.06, 0.1, 0.05, 0.08], [0.72, 0.03, 0.13, 0.06, 0.1], [0.88, 0, 0.22, 0.07, 0.15], [1.08, 0, 0.25, 0.07, 0.17], [1.3, 0.01, 0.23, 0.065, 0.15], [1.46, 0.02, 0.19, 0.07, 0.13], [1.62, 0.03, 0.2, 0.12, 0.15], [1.8, 0.03, 0.175, 0.12, 0.13], [1.98, 0.02, 0.1, 0.075, 0.08], [2.12, 0.01, 0.05, 0.04, 0.04], [2.3, 0, 0.035, 0.03, 0.03]];
  const backG = loft(SHAPE.map(([y, o, w, f, b]) => [y, o, w, f * 0.5, b])), frontG = loft(SHAPE.map(([y, o, w, f]) => [y, o - 0.012, w * 0.9, f, 0.01]));
  const hollowG = loft([[0.84, 0.03, 0.02, 0.01, 0.01], [0.9, 0.03, 0.12, 0.012, 0.01], [1.08, 0.03, 0.165, 0.016, 0.01], [1.3, 0.04, 0.15, 0.016, 0.01], [1.44, 0.05, 0.09, 0.012, 0.01], [1.5, 0.05, 0.02, 0.01, 0.01]]);
  const shankG = loft([[0.62, -0.12, 0.05, 0.05, 0.05], [0.7, -0.15, 0.065, 0.06, 0.06], [0.86, -0.17, 0.08, 0.06, 0.07], [0.96, -0.15, 0.05, 0.03, 0.03]], 8);
  function carcass(x, z, a, top, solid = true) {
    const at = (lx, ly, lz) => [x + Math.cos(a) * lx + Math.sin(a) * lz, ly, z - Math.sin(a) * lx + Math.cos(a) * lz];
    put(backG, M.fat, x, 0, z, a); put(frontG, M.meat, x, 0, z, a); put(shankG, M.meatD, x, 0, z, a);
    { const [px, , pz] = at(0, 0, 0.062); put(hollowG, M.meatD, px, 0, pz, a); }
    for (let i = 0; i < 6; i++) {   // ribs: from the spine (one edge) curving across the cavity
      const yy = 0.93 + i * 0.09, w = 0.13 + 0.035 * Math.sin((i + 0.6) * 0.55), [px, , pz] = at(0.03, 0, 0.066);
      put(new THREE.TorusGeometry(w, 0.013, 4, 7, 2.5).rotateX(Math.PI / 2 * 0.86), M.bone, px, yy, pz, a, 0, 0.12, 1, 1, 0.24);
    }
    for (let i = 0; i < 8; i++) { const [px, , pz] = at(0.205 - 0.012 * Math.abs(i - 2), 0, 0.05); put(new THREE.BoxGeometry(0.035, 0.05, 0.035), M.bone, px, 0.86 + i * 0.078, pz, a); }   // the split spine
    { const [px, , pz] = at(-0.14, 0, 0); put(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 6), M.bone, px, 0.59, pz); }
    put(new THREE.TorusGeometry(0.075, 0.016, 5, 10, 4.4), M.iron, x, 2.36, z, a); put(new THREE.CylinderGeometry(0.012, 0.012, top - 2.43, 4), M.iron, x, (top + 2.43) / 2, z);
    if (solid) collide(x - 0.16, 0.55, z - 0.16, x + 0.16, 1.95, z + 0.16);
    shade(x, z, 0.4, 0.4);
    splat(B, x, z, 0.9, a * 2);
  }
  // ---- the cold room (east): its wall with two doorways of plastic strips, meat in rows, ice-blue light ----
  const D = [[-9.4, -6.8], [6.8, 9.4]], dh = 2.5;
  const cw = (z0, z1, ya, yb) => box2(COLD - 0.3, ya, z0, COLD, yb, z1, M.steel);
  cw(Z0, D[0][0], 0, H); cw(D[0][1], D[1][0], 0, H); cw(D[1][1], Z1, 0, H); for (const [a, b] of D) cw(a, b, dh, H);
  const stripMat = new THREE.MeshBasicMaterial({ color: 0xbfe4ea, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  for (const [a, b] of D) {
    for (const z of [a, b]) box2(COLD - 0.38, 0, z - 0.08, COLD + 0.08, dh, z + 0.08, M.stripe, false, 1); box2(COLD - 0.38, dh, a - 0.08, COLD + 0.08, dh + 0.16, b + 0.08, M.stripe, false, 1);
    for (let z = a + 0.2; z < b - 0.1; z += 0.31) if (rnd() < 0.8) put(new THREE.PlaneGeometry(0.27, dh - 0.5), stripMat, COLD - 0.15 + (rnd() - 0.5) * 0.06, dh / 2 + 0.25, z, Math.PI / 2 + (rnd() - 0.5) * 0.3);
  }
  for (const x of [14, 16.3, 18.6]) {
    box2(x - 0.05, 3.3, Z0, x + 0.05, 3.42, Z1, M.iron, false);
    for (let z = -11.4; z < 12; z += 1.9) { if (rnd() < 0.24 || (Math.abs(z) < 1.4 && x < 17)) continue; carcass(x + (rnd() - 0.5) * 0.12, z + (rnd() - 0.5) * 0.5, rnd() * 6.283, 3.3); }
  }
  // meat hanging in the hall too, on a rail along the lines
  for (const z of [-2.0, 2.0]) { box2(-17.6, 3.5, z - 0.05, -3.4, 3.62, z + 0.05, M.iron, false); for (let x = -16.4; x < -4; x += 2.5) if (rnd() < 0.72) carcass(x + rnd() * 0.5, z, rnd() * 6.283, 3.5); }

  // ---- crates, barrels, pallets, a truck bed's worth of cover on the east side of the hall ----
  const crate = (x, z, s, y = 0) => { box(x, y + s / 2, z, s, s, s, M.crate, true, s); if (!y) shade(x, z, s, s); };
  for (const [x, z, s, y] of [[6.6, -5.2, 1.1], [7.75, -5.2, 1.1], [6.7, -5.15, 0.9, 1.1], [5.0, 0.0, 1.1], [5.0, 1.15, 1.1], [5.05, 0.55, 0.85, 1.1], [9.4, 3.4, 1.1], [9.4, 4.55, 0.9], [-18.0, 0, 1.0], [-18.0, 1.05, 0.8], [-6.2, 9.4, 0.9], [-12.2, -9.6, 1.0], [-11.1, -9.6, 0.8], [13, -0.2, 1.0], [13.05, -0.2, 0.7, 1.0]]) crate(x, z, s, y ?? 0);
  // crates like steps up onto the walkway, one at each end
  crate(-18.0, 10.2, 1.0); box2(-18.6, 0, 10.75, -17.4, 1.75, 11.7, M.crate, true, 1.2);
  crate(10.4, -9.9, 1.0); box2(9.8, 0, -11.7, 11.0, 1.75, -10.45, M.crate, true, 1.2);
  const barrel = (x, z, m) => { put(new THREE.CylinderGeometry(0.32, 0.32, 0.95, 12), m, x, 0.475, z); for (const y of [0.04, 0.33, 0.62, 0.93]) put(new THREE.TorusGeometry(0.32, 0.022, 5, 14), M.iron, x, y, z, 0, Math.PI / 2); round(x, z, 0.33, 0, 0.95); shade(x, z, 0.65, 0.65); };
  for (const [x, z, c] of [[3.4, -10.2, 0], [4.15, -10.5, 1], [3.7, -9.5, 1], [-3.2, 10.6, 0], [-2.5, 10.2, 1], [8.4, 10.0, 1], [-19.6, -5, 0], [20.2, 12.6, 0], [20.3, -12.8, 1]]) barrel(x, z, c ? M.red : M.pipe);
  // chopping blocks with cleavers
  for (const [x, z] of [[-7.4, 0], [8.0, 0.3]]) { put(new THREE.CylinderGeometry(0.52, 0.56, 0.72, 12), M.crate, x, 0.36, z); round(x, z, 0.53, 0, 0.72); shade(x, z, 1, 1); splat(B, x, z, 0.8, 1, 0.72); splat(B, x + 0.5, z + 0.5, 1.8, 2); box(x + 0.1, 0.86, z, 0.02, 0.2, 0.36, M.steel, false); put(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 6), M.iron, x + 0.1, 0.92, z + 0.28, 0, Math.PI / 2); }

  // ---- the rooms Shady asked for: the smokehouse, the packing room and the loading dock (called before the merge) ----
  const fires = [], FLOOR = 0.9;   // (FLOOR: how high a truck's bed is)
  // a platform behind an upper door, with a rail and a stair down
  function landing(x0, x1, s, stairX) {   // s: -1 the north side, 1 the south side
    const a = s * (Z1 + T), b = s * (Z1 + T + 2.2), z0 = Math.min(a, b), z1 = Math.max(a, b);
    walk(x0, z0, x1, z1); edge(x0, b - 0.02, x1, b + 0.02);
    for (const x of [x0 + 0.15, x1 - 0.15]) { box2(x - 0.1, 0, b - s * 0.3 - 0.1, x + 0.1, y0, b - s * 0.3 + 0.1, M.iron); shade(x, b - s * 0.3, 0.3, 0.3); }
    B.stairs(stairX, b + s * 2.88, s > 0 ? 'z-' : 'z+', 6, 0.48, 1.5, y1 * 6 / 7, M.steel);
    return b - s * 0.08;
  }
  const lampRow = (lamps) => { for (const [x, z] of lamps) { box(x, 5.02, z, 1.5, 0.1, 0.3, M.iron, false); box(x, 4.95, z, 1.36, 0.05, 0.17, M.lampWarm, false); for (const o of [-0.6, 0.6]) box(x + o, (5.07 + HA) / 2, z, 0.02, HA - 5.07, 0.02, M.iron, false); } };
  const railX = (z, y, xa, xb, step, chance) => { box2(xa, y, z - 0.05, xb, y + 0.12, z + 0.05, M.iron, false); for (const x of [xa + 0.4, xb - 0.4]) put(new THREE.CylinderGeometry(0.02, 0.02, HA - y - 0.12, 5), M.iron, x, (HA + y + 0.12) / 2, z); for (let x = xa + 0.8; x < xb - 0.5; x += step) if (rnd() < chance) carcass(x + rnd() * 0.4, z, rnd() * 6.283, y); };
  function newRooms() {
    lampRow(NEW_LAMPS);
    // -- the smokehouse (north-west): three brick ovens in a row, a fire in each; you can go all the way round them --
    { const z = landing(-8.2, -0.25, -1, -7.2); rail(-6.3, z, -0.5, z); rail(-8.12, Z0 - T - 2.0, -8.12, Z0 - T - 0.2); }
    for (const x of OVENS) {
      const z1 = OVEN_Z, z0 = z1 - 2.8, w = 1.7;
      box2(x - w, 0, z0, x - 0.75, 2.5, z1, M.brick, true, 1.6); box2(x + 0.75, 0, z0, x + w, 2.5, z1, M.brick, true, 1.6);   // the cheeks, the back, the arch over the fire
      box2(x - 0.75, 0, z0, x + 0.75, 2.5, z1 - 1.5, M.brick, true, 1.6); box2(x - 0.75, 1.45, z1 - 1.5, x + 0.75, 2.5, z1, M.brick, true, 1.6);
      box2(x - 0.75, 0, z1 - 1.5, x + 0.75, 0.42, z1 - 0.02, M.iron);                                                          // the grate
      box2(x - w - 0.1, 2.5, z0 - 0.1, x + w + 0.1, 2.68, z1 + 0.1, M.iron);                                                   // a plate on top: you can stand on it
      box2(x - 0.87, 1.45, z1 - 0.01, x + 0.87, 1.6, z1 + 0.06, M.iron, false); for (const s of [-1, 1]) { box2(x + s * 0.81 - 0.06, 0, z1 - 0.01, x + s * 0.81 + 0.06, 1.45, z1 + 0.06, M.iron, false); put(new THREE.BoxGeometry(0.05, 0.95, 0.72), M.rust, x + s * 1.14, 0.95, z1 + 0.27, s * 1.05); }   // its frame and two open doors
      put(new THREE.CylinderGeometry(0.36, 0.42, HA - 2.68, 12), M.pipe, x, (HA + 2.68) / 2, z0 + 0.9); round(x, z0 + 0.9, 0.38, 2.68, HA); for (const y of [3.4, 4.6]) put(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 12), M.rust, x, y, z0 + 0.9);   // the flue
      for (let i = 0; i < 12; i++) put(new THREE.DodecahedronGeometry(0.12, 0), i % 3 ? M.ember : M.dark, x + (rnd() - 0.5) * 1.1, 0.46, z1 - 0.75 + (rnd() - 0.5) * 0.9, rnd() * 6);
      fires.push({ x, y: 0.5, z: z1 - 0.75, s: 0.62 });
      shade(x, (z0 + z1) / 2, 3.4, 2.8);
      splat(B, x + 0.3, z1 + 1.0, 1.3, k0());
    }
    railX(-20.4, 3.4, -19.4, -9.4, 1.9, 0.75); railX(-28.4, 3.4, -18.6, -2.4, 2.3, 0.7);
    for (const [x, z, n] of [[-20.3, -21.6, 3], [-14.1, -30.4, 4], [-1.1, -24.4, 3]]) {   // firewood, stacked like a pyramid
      const lx = z < -30, L = 1.9;
      for (let r = 0; r < n; r++) for (let i = 0; i < n - r; i++) { const o = (i - (n - r - 1) / 2) * 0.36, y = 0.18 + r * 0.31; put(new THREE.CylinderGeometry(0.175, 0.175, L, 8), M.crate, lx ? x : x + o, y, lx ? z + o : z, lx ? Math.PI / 2 : 0, Math.PI / 2, 0); }
      for (let r = 0; r < n; r++) { const h = (n - r) * 0.18 - 0.03, y = r * 0.31; if (lx) collide(x - L / 2, y, z - h, x + L / 2, y + 0.34, z + h); else collide(x - h, y, z - L / 2, x + h, y + 0.34, z + L / 2); }
      shade(x, z, lx ? L : n * 0.36, lx ? n * 0.36 : L);
    }
    { const x = -19.4, z = -17.9;   // a boiler lying on two feet
      put(new THREE.CylinderGeometry(0.85, 0.85, 2.6, 16), M.pipe, x + 0.2, 1.15, z, 0, 0, Math.PI / 2); for (const o of [-1.1, 0, 1.1]) put(new THREE.CylinderGeometry(0.89, 0.89, 0.1, 16), M.rust, x + 0.2 + o, 1.15, z, 0, 0, Math.PI / 2);
      for (const o of [-0.8, 0.8]) box2(x + 0.2 + o - 0.12, 0, z - 0.6, x + 0.2 + o + 0.12, 0.5, z + 0.6, M.iron);
      collide(x - 1.1, 0.55, z - 0.78, x + 1.5, 1.75, z + 0.78); collide(x - 1.1, 0.35, z - 0.35, x + 1.5, 1.98, z + 0.35); shade(x + 0.2, z, 2.6, 1.6); }
    box2(-13.6, 0.8, -18.6, -10.6, 0.9, -17.5, M.steel); for (const [x, z] of [[-13.5, -18.5], [-10.7, -18.5], [-13.5, -17.6], [-10.7, -17.6]]) box2(x - 0.05, 0, z - 0.05, x + 0.05, 0.8, z + 0.05, M.iron); shade(-12.1, -18.05, 3, 1.1);   // the carving table
    ham(-13.0, 1.02, -18.0, 0.6); ham(-11.4, 1.02, -18.1, 2.4); splat(B, -12.2, -18.05, 0.9, 1, 0.9);
    // -- the packing room (north-east): four rows of shelves, meat boxes on them, gaps to see and shoot through --
    for (const x of [3.2, 7.4, 11.6, 15.8]) {
      const z0 = -29, z1 = -20.6, hw = 0.5;
      for (const z of [z0, (z0 + z1) / 2, z1]) for (const s of [-1, 1]) box2(x + s * hw - 0.04, 0, z - 0.04, x + s * hw + 0.04, 2.9, z + 0.04, M.yellow);
      for (const y of [0.3, 1.25, 2.2]) box2(x - hw + 0.02, y, z0 - 0.06, x + hw - 0.02, y + 0.07, z1 + 0.06, M.steel);
      for (const y of [0.37, 1.32, 2.27]) for (let z = z0 + 0.6; z < z1 - 0.4; z += 1.0) { if (rnd() < 0.42) continue; const s = 0.5 + rnd() * 0.22; box(x + (rnd() - 0.5) * 0.12, y + s / 2, z + (rnd() - 0.5) * 0.2, s, s, s, M.crate, true, s); }
      shade(x, (z0 + z1) / 2, 1, 8.4);
    }
    box2(9.6, 0.8, -17.6, 13.4, 0.9, -16.5, M.steel); for (const x of [9.75, 13.25]) for (const z of [-17.45, -16.65]) box2(x - 0.05, 0, z - 0.05, x + 0.05, 0.8, z + 0.05, M.iron); shade(11.5, -17.05, 3.8, 1.1);   // the packing table
    box(10.3, 1.1, -17.05, 0.4, 0.4, 0.4, M.crate, true, 0.4); box(12.5, 1.15, -17.1, 0.5, 0.5, 0.5, M.crate, true, 0.5); ham(11.4, 1.02, -17.0, 1);
    for (const [x, z, s, y] of [[19.8, -20.4, 1.1], [19.8, -21.55, 1.1], [19.85, -20.95, 0.9, 1.1], [18.3, -16.0, 1.0], [1.1, -25.2, 1.0], [1.05, -24.1, 0.8], [19.0, -26.0, 1.1], [3.2, -16.2, 0.9]]) crate(x, z, s, y ?? 0);
    for (const [x, z, c] of [[20.3, -15.4, 0], [19.6, -15.3, 1], [9.5, -30.4, 0]]) barrel(x, z, c ? M.red : M.pipe);
    // -- the loading dock (south): two trucks backed in, a container under the gantry, crates --
    { const z = landing(-8.2, 1.2, 1, 0.2); rail(-8.0, z, -4.35, z); rail(-1.65, z, -0.75, z); rail(-8.12, Z1 + T + 0.2, -8.12, Z1 + T + 2.0); }
    walk(-4.2, Z1 + T + 2.2, -1.8, 24.9); for (const x of [-4.12, -1.88]) { rail(x, 17.2, x, 20.4); rail(x, 22.0, x, 24.6); }
    for (const x of [-4.05, -1.95]) { box2(x - 0.1, 0, 21.1, x + 0.1, y0, 21.3, M.iron); shade(x, 21.2, 0.3, 0.3); }
    { const x0 = -4.6, x1 = -1.4, z0 = 24.9, z1 = 30.4, t = 0.1;   // the container: open at both ends, the gantry ends on its roof
      box2(x0, 0, z0, x1, 0.12, z1, M.iron); box2(x0, 0.12, z0, x0 + t, 2.58, z1, M.green); box2(x1 - t, 0.12, z0, x1, 2.58, z1, M.green); box2(x0 - 0.04, 2.58, z0, x1 + 0.04, y1, z1 + 0.04, M.green);
      for (let z = z0 + 0.35; z < z1; z += 0.55) for (const x of [x0 - 0.03, x1 + 0.03]) box2(x - 0.035, 0.12, z, x + 0.035, 2.58, z + 0.24, M.green, false);
      shade((x0 + x1) / 2, (z0 + z1) / 2, 3.2, 5.5); splat(B, -3.0, 28.6, 1.6, 2, 0.12); }
    for (const [x, m, plate] of [[-15.6, M.red, 'BAY 1'], [12.4, M.yellow, 'BAY 2']]) {   // a truck each: its box open to the hall, the cab toward the door
      const w = 1.35, z0 = 20.6, z1 = 28.6, top = 3.3;
      box2(x - w, FLOOR - 0.2, z0, x + w, FLOOR, z1, M.grate, true, 1);
      box2(x - w, FLOOR, z0, x - w + 0.08, top, z1, M.steel); box2(x + w - 0.08, FLOOR, z0, x + w, top, z1, M.steel); box2(x - w + 0.08, FLOOR, z1 - 0.08, x + w - 0.08, top, z1, M.steel); box2(x - w - 0.03, top, z0 - 0.03, x + w + 0.03, top + 0.1, z1 + 0.03, M.steel);
      box2(x - 0.5, 0.45, z0 + 0.3, x + 0.5, FLOOR - 0.2, 30.4, M.iron);
      box2(x - 1.2, 0.45, 28.9, x + 1.2, 1.35, 30.5, m); box2(x - 1.12, 1.35, 28.95, x + 1.12, 2.45, 30.1, m);                 // the cab
      box2(x - 0.95, 1.5, 30.09, x + 0.95, 2.25, 30.13, M.dark, false); for (const s of [-1, 1]) { box2(x + s * 1.125 - 0.02, 1.5, 29.15, x + s * 1.125 + 0.02, 2.2, 29.9, M.dark, false); box2(x + s * 0.85 - 0.16, 0.8, 30.49, x + s * 0.85 + 0.16, 1.02, 30.54, M.lampWarm, false); }
      box2(x - 1.25, 0.4, 30.5, x + 1.25, 0.62, 30.62, M.iron);
      for (const z of [22.3, 23.4, 29.7]) for (const s of [-1, 1]) { put(new THREE.CylinderGeometry(0.45, 0.45, 0.3, 14), M.dark, x + s * 1.02, 0.45, z, 0, 0, Math.PI / 2); put(new THREE.CylinderGeometry(0.2, 0.2, 0.32, 8), M.iron, x + s * 1.02, 0.45, z, 0, 0, Math.PI / 2); collide(x + s * 1.02 - 0.15, 0, z - 0.38, x + s * 1.02 + 0.15, 0.7, z + 0.38); }
      box2(x - 0.8, 0, z0 - 0.62, x + 0.8, 0.45, z0 - 0.05, M.crate, true, 0.8);                                                // a step up into it
      for (const [hx, hz, a] of [[-0.8, 27.6, 1], [-0.75, 27.0, 2.5], [0.85, 25.2, 0.4], [-0.85, 22.6, 4]]) ham(x + hx, FLOOR + 0.13, hz, a);
      box(x + 0.85, FLOOR + 0.35, 27.95, 0.7, 0.7, 0.7, M.crate, true, 0.7); box(x + 0.9, FLOOR + 0.3, 23.4, 0.6, 0.6, 0.6, M.crate, true, 0.6); splat(B, x, 24.5, 1.8, x, FLOOR);
      shade(x, 25.6, 2.7, 9.8);
      box2(x - 2.0, 0, S1 - 0.1, x + 2.0, 3.7, S1 - 0.02, M.steel, false); for (let y = 0.3; y < 3.7; y += 0.37) box2(x - 2.0, y, S1 - 0.14, x + 2.0, y + 0.05, S1 - 0.1, M.iron, false);   // the roller door
      for (const s of [-1, 1]) box2(x + s * 2.1 - 0.12, 0, S1 - 0.2, x + s * 2.1 + 0.12, 3.8, S1, M.stripe, false, 1); box2(x - 2.22, 3.8, S1 - 0.2, x + 2.22, 4.05, S1, M.stripe, false, 1);
      place(sign([{ text: plate, size: 104 }], 1.5, 0.5, { style: 'enamel', bg: '#c9b98a' }), x, 4.4, S1 - 0.02, FACE.north);
    }
    { const x = 5.2, z = 22.4;   // a fork lift, left where it stood
      box2(x - 0.55, 0.25, z - 0.9, x + 0.55, 0.95, z + 0.8, M.yellow); box2(x - 0.5, 0.95, z + 0.35, x + 0.5, 1.25, z + 0.78, M.iron); box2(x - 0.3, 0.95, z - 0.15, x + 0.3, 1.1, z + 0.35, M.dark);
      for (const s of [-1, 1]) { box2(x + s * 0.5 - 0.04, 0.95, z - 0.85, x + s * 0.5 + 0.04, 2.1, z - 0.77, M.iron); box2(x + s * 0.5 - 0.04, 1.25, z + 0.68, x + s * 0.5 + 0.04, 2.1, z + 0.76, M.iron); box2(x + s * 0.3 - 0.07, 0, z - 1.06, x + s * 0.3 + 0.07, 2.3, z - 0.92, M.iron); box2(x + s * 0.3 - 0.06, 0.08, z - 2.1, x + s * 0.3 + 0.06, 0.15, z - 1.06, M.steel); for (const o of [-0.55, 0.5]) put(new THREE.CylinderGeometry(0.28, 0.28, 0.2, 12), M.dark, x + s * 0.56, 0.28, z + o, 0, 0, Math.PI / 2); }
      box2(x - 0.56, 2.1, z - 0.87, x + 0.56, 2.17, z + 0.78, M.iron); shade(x, z, 1.2, 1.8);
      box(x, 0.65, z - 1.65, 1.0, 1.0, 0.95, M.crate, true, 1); }
    for (const [x, z, s, y] of [[-11.9, 23.4, 1.1], [-11.9, 24.55, 1.1], [-11.85, 24.0, 0.9, 1.1], [-10.7, 24.0, 0.9], [1.9, 26.6, 1.1], [3.0, 26.7, 1.0], [2.4, 26.6, 0.8, 1.1], [8.6, 20.6, 1.1], [17.6, 22.6, 1.1], [17.6, 23.75, 1.1], [18.75, 23.1, 1.0], [17.7, 23.2, 0.9, 1.1], [-19.9, 19.0, 1.0], [18.9, 16.0, 0.9], [6.4, 30.2, 1.0], [-7.6, 30.3, 1.0]]) crate(x, z, s, y ?? 0);
    for (const [x, z, c] of [[-20.3, 27.6, 1], [-20.2, 26.8, 0], [20.4, 18.6, 1], [20.3, 27.4, 0], [1.2, 30.4, 1], [1.95, 30.4, 0]]) barrel(x, z, c ? M.red : M.pipe);
    // drains, blood, bones, signs
    for (const [x, z] of [[-14.1, -19.6], [5.3, -19.2], [-6.8, 21.6], [8.4, 26.6]]) { box(x, 0.012, z, 0.9, 0.024, 0.9, M.iron, false); for (let k = 0; k < 5; k++) box(x - 0.32 + k * 0.16, 0.028, z, 0.07, 0.02, 0.76, M.dark, false); splat(B, x + 0.2, z + 0.4, 2.0, k0()); }
    for (let i = 0; i < 18; i++) splat(B, X0 + 2 + rnd() * 38, (i % 2 ? 1 : -1) * (Z1 + 2 + rnd() * 13), 0.9 + rnd() * 1.6, k0());
    scatterBones(B, M.bone, -20.0, -30.2, 9, 1.3, 11); scatterBones(B, M.bone, 18.6, -29.9, 8, 1.3, 12); scatterBones(B, M.bone, 9.6, 23.6, 8, 1.3, 13); scatterBones(B, M.bone, -18.6, 30.2, 7, 1.0, 14);
    const over = (text, x, z, face) => place(sign([{ text, size: 78, color: '#f0e6cc' }], 2.3, 0.42, { style: 'enamel', bg: '#7a2018' }), x, 1.75, z, face);   // beside a doorway, under the walkway
    over('SMOKEHOUSE', -14.1, Z0 + 0.02, FACE.south); over('PACKING', 9.7, Z0 + 0.02, FACE.south); over('LOADING DOCK', -14.1, Z1 - 0.02, FACE.north); over('LOADING DOCK', 9.7, Z1 - 0.02, FACE.north);
    for (const x of [-14.1, 9.7]) { over('MAIN HALL', x, Z0 - T - 0.02, FACE.north); over('MAIN HALL', x, Z1 + T + 0.02, FACE.south); }
    place(sign([{ text: 'NO NAKED FLAMES', size: 80 }], 2.6, 0.5, { style: 'enamel', bg: '#cf9f22' }), -11.2, 3.2, N0 + 0.02, FACE.south);
    place(sign([{ text: 'WE DELIVER', size: 130, font: PAINT, color: '#f0e6cc' }, { text: 'every last piece', size: 56, font: PAINT, color: '#e9b53c' }], 3.4, 0.9, { style: 'enamel', bg: '#7a2018' }), 4.4, 3.4, S1 - 0.02, FACE.north);
  }

  // ---- pipes, lamps, drains, signs ----
  for (const [z, y, r] of [[Z0 + 0.35, 6.2, 0.16], [Z0 + 0.8, 6.35, 0.1], [Z1 - 0.35, 6.2, 0.16], [Z1 - 0.75, 6.4, 0.09]]) { put(new THREE.CylinderGeometry(r, r, X1 - X0, 10), M.pipe, 0, y, z, 0, 0, Math.PI / 2); for (let x = X0 + 2; x < X1; x += 4) put(new THREE.CylinderGeometry(r + 0.035, r + 0.035, 0.12, 10), M.rust, x, y, z, 0, 0, Math.PI / 2); }
  for (const [x, z] of LAMPS) { box(x, 5.02, z, 1.5, 0.1, 0.3, M.iron, false); box(x, 4.95, z, 1.36, 0.05, 0.17, M.lampOn, false); for (const o of [-0.6, 0.6]) box(x + o, (5.07 + H) / 2, z, 0.02, H - 5.07, 0.02, M.iron, false); }
  for (const z of COLD_LAMPS) { box(16.3, 5.02, z, 0.3, 0.1, 1.5, M.iron, false); box(16.3, 4.95, z, 0.17, 0.05, 1.36, M.lampCold, false); for (const o of [-0.6, 0.6]) box(16.3, (5.07 + H) / 2, z + o, 0.02, H - 5.07, 0.02, M.iron, false); }
  for (const [x, z] of [[-10, -9], [-10, 9], [4, -2.2], [3.2, 7.6], [17.4, 0]]) { box(x, 0.012, z, 0.9, 0.024, 0.9, M.iron, false); for (let k = 0; k < 5; k++) box(x - 0.32 + k * 0.16, 0.028, z, 0.07, 0.02, 0.76, M.dark, false); splat(B, x + 0.2, z + 0.4, 2.2, k0()); }
  function k0() { return rnd() * 6; }
  for (let i = 0; i < 16; i++) splat(B, X0 + 2 + rnd() * 38, Z0 + 3 + rnd() * 22, 0.9 + rnd() * 1.7, rnd() * 6);
  scatterBones(B, M.bone, -19.4, -11.5, 9, 1.4, 5); scatterBones(B, M.bone, 19.6, 0.4, 9, 1.3, 6); scatterBones(B, M.bone, 3.0, 11.2, 7, 1.2, 9);
  place(sign([{ text: 'KEEP YOUR HANDS OUT', size: 80 }, { text: 'OF THE GRINDER', size: 80 }], 2.9, 0.85, { style: 'enamel', bg: '#cf9f22' }), X0 + 0.02, 4.0, 0, FACE.east);
  place(sign([{ text: 'COLD ROOM', size: 92, color: '#e8f0f0' }], 2.2, 0.5, { style: 'enamel', bg: '#2a5a74' }), COLD - 0.32, 3.25, 0, FACE.west);
  place(sign([{ text: '0 DAYS', size: 118, color: '#b3261a', font: MARKER }, { text: 'SINCE THE LAST ACCIDENT', size: 44 }], 2.3, 0.85, { style: 'enamel', bg: '#dcd6c2' }), -5, 1.5, Z0 + 0.02, FACE.south);
  place(sign([{ text: 'THE MEATWORKS', size: 132, font: PAINT, color: '#f0e6cc' }, { text: 'fresh every day', size: 56, font: PAINT, color: '#e9b53c' }], 3.6, 0.9, { style: 'enamel', bg: '#7a2018' }), -12, 4.1, Z1 - 0.02, FACE.north);
  newRooms();
  dressMeatworks(B, surface, M, { X0, X1, Z0, Z1, N0, S1, T, COLD });
  B.finish();

  const lights = [[-10, 4.7, 0, 0xdcffec, 34, 20, 1.4], [6, 4.7, 0, 0xdcffec, 26, 16, 1.5], [16.3, 4.6, 0, 0x8accff, 30, 17, 1.4], [0, 1.9, 0, 0xff3a20, 8, 9, 1.6]];
  // the light pool is full: the new rooms' lamps, and the red one in the grinder, are baked into the map's glow. The
  // fourth light goes with you, so the apes are lit too: the grinder's in the hall, in the new rooms the nearest lamp
  const RED = lights[3].slice(), ROOM = NEW_LAMPS.map(([x, z, c]) => [x, 4.7, z, c, 24, 15, 1.4]);
  surface.bakeVolume(B.colliders, lights, [RED, ...ROOM, ...OVENS.map((x) => [x, 1.0, OVEN_Z + 0.9, 0xff6a20, 11, 9, 1.5])]);
  const c0 = new THREE.Color(), c1 = new THREE.Color();
  let going = null;
  function follow(dt, eye) {   // returns true when the light has changed
    let best = RED, bd = Infinity;
    if (eye.z < Z0 - 0.25 || eye.z > Z1 + 0.25) for (const l of ROOM) {
      if ((l[2] > 0) !== (eye.z > 0) || (eye.z < 0 && (l[0] > 0) !== (eye.x > 0))) continue;   // (another room's)
      const d = Math.hypot(l[0] - eye.x, l[2] - eye.z) - (l === going ? 1 : 0);
      if (d < bd) { bd = d; best = l; }
    }
    going = best;
    const L = lights[3], far = Math.hypot(best[0] - L[0], best[1] - L[1], best[2] - L[2]);
    if (far < 0.01 && L[3] === best[3]) return false;
    const k = far > 20 || far < 0.02 ? 1 : 1 - Math.exp(-5 * dt);   // (glides from lamp to lamp; put somewhere else at once, it jumps)
    for (const i of [0, 1, 2, 4, 5, 6]) L[i] += (best[i] - L[i]) * k;
    L[3] = k === 1 ? best[3] : c0.setHex(L[3]).lerp(c1.setHex(best[3]), k).getHex();
    return true;
  }
  const beams = createBeams(B.group, [...LAMPS.map(([x, z]) => ({ x, y: LAMP_Y - 0.03, z, w: 1.36, d: 0.17, h: 4.6, color: 0xc8ffe4 })), ...COLD_LAMPS.map((z) => ({ x: 16.3, y: LAMP_Y - 0.03, z, w: 0.17, d: 1.36, h: 4.6, color: 0x90ccff })), ...NEW_LAMPS.map(([x, z, c]) => ({ x, y: LAMP_Y - 0.03, z, w: 1.36, d: 0.17, h: 4.6, color: c }))]);
  const stepAir = createAir(B.group, fires, { n: 80, color: 0x34403c, box: [8, 5, 8] });
  // a buzzing lamp: the hall's tubes flicker now and then
  let t = 0, dip = 0;
  function step(dt, eye) {
    t += dt;
    beams.step(dt); stepAir(dt, eye);
    if (dip > 0) dip -= dt; else if (Math.random() < dt * 0.12) dip = 0.25 + Math.random() * 0.3;
    const off = dip > 0 && Math.sin(t * 70) > 0;
    M.lampOn.color.setHex(off ? 0x5a6a60 : 0xe4fff0);
    beams.on = off ? 0.35 : 1;
    return follow(dt, eye);
  }

  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const P = (kind, x, y, z) => ({ kind, pos: V(x, y, z) });
  const pads = [
    P('sword', -16.2, 0, 3.4), P('sword', 3.2, 0, -7.4), P('katana', 9.9, 0, 0.6), P('sword', 12.6, 0, 11.6), P('bloodglass', -9.6, 0, -11.2),
    { ...P('jawsaw', -3.0, 0, 0), wait: 30 }, P('axe', 19.8, 0, -8.4), P('axe', -19.8, 0, -10.0), P('axe', 8.6, 0, 12.4),
    P('pistol', -12.8, y1, -12.9), P('pistol', -12.8, y1, 12.9), P('pistol', 7.2, y1, -12.9), P('pistol', 7.2, y1, 12.9), P('pistol', -9.8, 0.96, -6), P('pistol', -9.8, 0.96, 6), P('pistol', 12.7, 0, -4.4),
    P('shotgun', 0, y1, 0), P('shotgun', 19.9, 0, 4.6), P('shotgun', -20, y1, 0),
    P('molotov', -13.4, 0, -9.2), P('molotov', 5.6, 0, 7.6), P('molotov', 17.0, 0, -1.6), P('molotov', -6.2, 0, 0.2),
    P('dagger', -12.2, 0, 1.8), P('dagger', 6.4, 0, 10.4), P('dagger', 0.8, 0, -12.8), P('dagger', 14.8, 0, -8.4), P('dagger', -6.6, 0, 8.2),
    // the smokehouse
    P('axe', -8.1, 0, -24.6), P('shotgun', -19.6, 0, -29.6), P('katana', -3.0, 0, -29.8), P('molotov', -14.1, 0, -21.2), P('pistol', -6.4, y1, -15.6), P('dagger', -19.4, 0, -16.2),
    // the packing room
    P('sword', 5.3, 0, -23.0), P('pistol', 9.5, 0, -28.6), P('shotgun', 13.7, 0, -23.4), P('axe', 19.4, 0, -29.6), P('dagger', 2.0, 0, -29.8), P('molotov', 19.6, 0, -18.0),
    // the loading dock
    P('shotgun', -15.6, FLOOR, 26.6), P('katana', 12.4, FLOOR, 26.6), P('pistol', -3.2, 2.7, 28.4), P('sword', -8.6, 0, 22.6), P('axe', 7.4, 0, 24.4), P('molotov', 3.4, 0, 17.6), P('dagger', -19.6, 0, 16.4), P('pistol', 19.6, 0, 29.6), P('molotov', -10.4, 0, 29.8),
  ];
  pads.push(   // the later ones (Shady, Dec 23: "add moreeeee weapons")
    P('rifle', -1, y1, 13.2), P('rifle', -3.4, y1, -13.2), P('crossbow', 0.2, y1, 6.4), P('smg', 0.2, y1, -6.4), P('crossbow', -20.2, y1, 6), P('smg', -20.2, y1, -6), P('rocket', -7, y1, 13.2),
    P('cleaver', 3, 0, -1.2), P('cleaver', -14.2, 0, 8.4), P('cleaver', -14.2, 0, -4.4), P('scythe', -18.6, 0, -2), P('spear', -2.6, 0, 13.2), P('spear', 15.8, 0, 8.4), P('bat', 8.6, 0, -7.2), P('bat', -6.2, 0, -4.4), P('hammer', -16.2, 0, 13.2),
    P('disc', 2.6, 0, 4), P('disc', -16.2, 0, -13.2), P('flamer', 17.8, 0, -13.2), P('grenade', 0.6, 0, 10.4), P('grenade', -20.2, 0, 2), P('grenade', -8.2, y1, -13.2),
    // and in the three new rooms
    P('flamer', -4.5, 0, -19), P('scythe', -14, 0, -28), P('grenade', -2.5, 0, -24), P('hammer', -9.5, 0, -19.5), P('spear', 1.5, 0, -17.5), P('cleaver', 14.5, 0, -17.5),
    P('rocket', -2, 2.7, 21), P('smg', 13, 0.96, 21), P('bat', -14, 0, 19.5), P('disc', -2.5, 0, 24), P('crossbow', 1.5, 0, 28.5), P('grenade', 17, 0, 25), P('spear', -20.5, 0, 30.5), P('cleaver', -5.5, 0, 30.5),
  );
  const spawns = [V(-19.6, 0, -8), V(-19.6, 0, 7.6), V(-13, 0, 0.2), V(-5.4, 0, -10.4), V(-8.6, 0, 11.2), V(5.4, 0, -11.2), V(5.2, 0, 11.4), V(9.8, 0, -2.4), V(7.2, 0, 3.4), V(12.7, 0, -12.6),
    V(12.7, 0, 5), V(20, 0, -4.4), V(20, 0, 9.4), V(17.4, 0, 12.8), V(-2.9, 0, 7.6), V(-2.9, 0, -7.4), V(-19.9, y1, -11.6), V(-19.9, y1, 11.6), V(9.6, y1, 12.9), V(3, y1, -12.9),
    // (33 with these: a count that 7 divides would put two apes on one spot at the start)
    V(-17.4, 0, -21.6), V(-8.2, 0, -27.2), V(-13.2, 0, -16.2), V(2.0, 0, -16.6), V(9.4, 0, -19.4), V(19.4, 0, -22.6), V(11.4, 0, -30.0),
    V(-19.4, 0, 22.6), V(-8.0, 0, 26.4), V(-6.8, 0, 17.8), V(8.6, 0, 29.6), V(10.6, 0, 16.6), V(19.4, 0, 20.6)];
  const fruit = [V(-10.8, 0, -6), V(-6.8, 0, 6), V(20.2, 0, 13.3), V(20.4, 0, -13.4), V(12.1, 0, 0.9), V(8.35, 0, -6.4), V(4.1, 0, 2.2), V(-19.9, 0, 11.4), V(-20.3, 0, 0.4), V(3.0, 0, -12.8), V(-1.6, 0, 11.4), V(17.4, 0, -12.9), V(10.6, 0, -12.6), V(-17.9, 0, 12.6),
    V(-14.1, 0, -25.2), V(-20.2, 0, -26.6), V(1.0, 0, -22.6), V(20.2, 0, -30.2), V(-15.6, FLOOR, 28.2), V(-3.2, 0.12, 27.6), V(20.2, 0, 24.4), V(-20.2, 0, 30.2)];
  return {
    ...B, name: 'THE MEATWORKS', step, pads, spawns, fruit, loadModels: Promise.resolve(),
    env: { background: 0x0a0e10, fog: [12, 46], hemi: 1.35, hemiColors: [0xc4d8cc, 0x38302a] },
    lights, fires,
  };
}
