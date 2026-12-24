// The weapons (the Arena and the playground) and the Arena's bone fruit: what they look like, how they sit in your
// fist, what they do.
//   sword, katana, axe, dagger: swing them; the faster the edge moves, the deeper it cuts. All but the axe go in point first
//   pistol, shotgun: trigger to fire; the plate on the back shows the shots left; empty, it only clicks
//   molotov: throw it; the bottle breaks on what it hits and burns there (fire.js)
//   and since Dec 23 (Shady: "add moreeeee weapons"; their shapes are in models-more.js, what flies and blows up in flight.js):
//   cleaver, scythe: blades; bat, hammer: they break what they hit; spear, saw disc: swing or throw them
//   machine gun (hold the trigger), rifle, crossbow, flamethrower, rocket launcher, grenades (thrown: a short fuse)
// Models are made here from simple shapes in the game's chunky style (no files). In a model's own frame the
// guns point down -z with their top up +y, the blades stand up +y with the cutting edge toward +x, and the
// origin is the middle of the fist.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE } from '../look/textures.js';
import { shapeOf } from './solid.js';
import { moreModels } from './models-more.js';
import { createJawsaws, jawsawSounds } from './jawsaw.js';

export const KINDS = ['', 'sword', 'axe', 'pistol', 'shotgun', 'fruit', 'bone', 'katana', 'molotov', 'dagger', 'fist',
  'cleaver', 'scythe', 'spear', 'bat', 'hammer', 'disc', 'smg', 'rifle', 'crossbow', 'flamer', 'rocket', 'grenade', 'bolt', 'missile', 'jawsaw', 'bloodglass'];   // (their numbers go over the net)
const upright = { molotov: true, grenade: true, fruit: true };   // (these stand; guns and blades lie down)
export const stands = (kind) => !!upright[kind];
// "a pistol", "an axe": how a kill is told
export const withA = (kind) => `${/^[AEIOU]/.test(SPEC[kind].name) ? 'AN' : 'A'} ${SPEC[kind].name}`;
export const SPEC = {
  // melee: dmg [slow, fast] at speeds [slow, fast] (m/s of the blade), cool: s before the same ape can be hit again,
  // blade: from, to (m up the weapon), edge, tip: how far forward the edge and the point are, sever: m/s that takes a limb
  // off a body (flesh.js), pitch: of its swing
  sword: { name: 'SWORD', melee: true, dmg: [30, 58], speed: [1.9, 5.5], cool: 0.4, blade: [0.1, 0.68], push: 1.2, sever: 3.6 },
  axe: { name: 'AXE', melee: true, dmg: [44, 85], speed: [2.4, 6.0], cool: 0.6, blade: [0.36, 0.58], edge: 0.12, push: 2.2, sever: 3.4, pitch: 0.8, blunt: true },
  // the katana: longer and quicker than the sword, takes less of a swing, cuts cleaner
  katana: { name: 'KATANA', melee: true, dmg: [32, 64], speed: [1.7, 5.0], cool: 0.32, blade: [0.1, 0.84], tip: -0.036, push: 0.9, sever: 2.7, pitch: 1.35 },
  // the dagger (Shady, Dec 22): short and quick, for stabbing; big: x more force it takes to get through a body with it
  dagger: { name: 'DAGGER', melee: true, dmg: [24, 46], speed: [1.4, 4.2], cool: 0.24, blade: [0.08, 0.318], edge: 0.004, tip: 0.004, push: 0.7, sever: 2.9, pitch: 1.75, big: 2.4 },
  // the bloodglass sword (Shady, Dec 23: "a new sword that instantly cuts the part you swing it to"): next to no speed takes it
  // through anything. limb: damage of a hit on a player's arm, which comes off (the rest of them lives on); big: damage to Bonegrin
  bloodglass: { name: 'BLOODGLASS SWORD', melee: true, dmg: [150, 150], limb: 35, boss: 60, speed: [0.9, 2.6], cool: 0.35, blade: [0.1, 0.87], edge: 0.03, tip: 0.012, push: 0.6, sever: 0.28, again: 0.55, pitch: 1.6 },
  // guns: dmg per pellet, spread (rad), wait between shots (s), shots, reach (m), near: full damage up to here (m)
  cleaver: { name: 'CLEAVER', melee: true, dmg: [36, 70], speed: [1.8, 5.2], cool: 0.36, blade: [0.1, 0.345], edge: 0.09, push: 1.4, sever: 2.9, pitch: 0.95, blunt: true },
  // line: its edge runs from here to there (x, y) instead of straight up; lean: how far forward it leans out of the fist (rad)
  scythe: { name: 'SCYTHE', melee: true, dmg: [46, 92], speed: [2.4, 6.4], cool: 0.6, blade: [0.6, 0.86], line: [[0.03, 0.765], [0.49, 0.61]], float: 0.2, push: 1.6, sever: 3.0, pitch: 0.72, blunt: true },
  // throw: x your hand's speed; flies: thrown fast it flies point first and sticks in what it hits (flight.js), tip: m up to the
  // point, hit: damage then, sink: m it goes in, grav: how it drops; float: m higher over its pad
  spear: { name: 'SPEAR', melee: true, dmg: [30, 62], speed: [1.6, 4.8], cool: 0.4, blade: [0.72, 1.22], push: 1.3, sever: 4.6, pitch: 0.9, big: 2, lean: 0.6, float: 0.3, throw: 2.0, flies: { tip: 1.22, hit: 78, sink: 0.36, grav: 6, wall: 0.1 } },
  // club: it doesn't cut: it breaks (flesh.club). r: how thick, power: x a fist's harm, smash: how hard a swing (0..1) bursts what it hits
  bat: { name: 'SPIKED BAT', melee: true, dmg: [28, 60], speed: [2.0, 5.6], cool: 0.4, blade: [0.36, 0.66], push: 2.6, pitch: 0.9, blunt: true, club: { r: 0.045, power: 2.2, nails: 3 }, how: 'BEATEN TO DEATH' },
  hammer: { name: 'WAR HAMMER', melee: true, dmg: [55, 110], speed: [2.4, 6.0], cool: 0.7, blade: [0.58, 0.7], push: 4.5, pitch: 0.6, blunt: true, club: { r: 0.09, power: 4, smash: 0.45 }, how: 'SMASHED TO PIECES' },
  disc: { name: 'SAW DISC', throw: 2.2, flies: { tip: 0.13, hit: 62, sink: 0.05, grav: 2.2, wall: 0.05, cuts: true }, push: 1 },
  pistol: { gun: true, plate: [0.137, 0.03], name: 'PISTOL', dmg: 27, pellets: 1, spread: 0.008, wait: 0.26, ammo: 6, reach: 60, near: 60, push: 0.8, muzzle: 0.27, kick: 0.2 },
  shotgun: { gun: true, name: 'SHOTGUN', dmg: 13, pellets: 8, spread: 0.075, wait: 0.8, ammo: 4, reach: 30, near: 5, push: 3.2, muzzle: 0.42, kick: 0.42 },
  // auto: it goes on shooting while you hold the trigger
  smg: { gun: true, auto: true, name: 'MACHINE GUN', dmg: 11, pellets: 1, spread: 0.028, wait: 0.09, ammo: 32, reach: 45, near: 14, push: 0.3, muzzle: 0.35, kick: 0.07 },
  rifle: { gun: true, plate: [0.175, 0.03], name: 'RIFLE', dmg: 72, pellets: 1, spread: 0.0008, wait: 1.1, ammo: 5, reach: 120, near: 120, push: 2, muzzle: 0.73, kick: 0.34 },
  // shoots: a thing that flies (flight.js) at v m/s
  crossbow: { gun: true, name: 'CROSSBOW', shoots: 'bolt', v: 34, wait: 0.9, ammo: 6, push: 1, muzzle: 0.36, kick: 0.12 },
  bolt: { name: 'CROSSBOW', flies: { tip: 0, hit: 58, sink: 0.15, grav: 2.5, wall: 0.05 }, push: 1.4, loose: true },
  // burn: s of fire for each unit of fuel, dmg a tick (s) at up to `reach`
  flamer: { gun: true, auto: true, jet: true, name: 'FLAMETHROWER', dmg: 7, tick: 0.2, ammo: 60, burn: 0.14, reach: 4.6, wait: 0, push: 0, muzzle: 0.45, kick: 0, burns: true, plate: [0.172, 0.0] },
  rocket: { gun: true, plate: [0.185, 0.02], name: 'ROCKET LAUNCHER', shoots: 'missile', v: 17, wait: 1.2, ammo: 3, push: 1, muzzle: 0.5, kick: 0.5, high: 0.1 },
  // boom: m it reaches, damage in the middle, m/s it throws you
  missile: { name: 'ROCKET LAUNCHER', flies: { tip: 0, grav: 0 }, boom: { r: 3.4, dmg: 150 }, push: 5, loose: true, how: 'BLOWN TO PIECES' },
  grenade: { name: 'GRENADE', throw: 1.5, fuse: 2.2, boom: { r: 3.2, dmg: 140 }, push: 5, how: 'BLOWN TO PIECES' },
  // breaks: m/s into something that breaks it, throw: x your hand's speed, rag: m up to the burning end
  molotov: { name: 'MOLOTOV', breaks: 2.2, throw: 1.4, rag: 0.175, push: 0, burns: true },
  // the Jawsaw (jawsaw.js): held like a gun, but its chain cuts what it is held into; dmg: a bite (SAW.tick s apart) out of a player
  jawsaw: { gun: true, saw: true, blunt: true, name: 'JAWSAW', how: 'SAWN APART', dmg: 12, ammo: 1, push: 0.25 },
  fruit: { name: 'BONE FRUIT' },
  bone: { name: 'BROKEN BONE', push: 1.1 },   // sticking out of a torn-off part (gore/duel.js): not a thing you pick up by itself
  fist: { name: 'FIST', push: 1.7 },          // your own (gore/punch.js)
};

// ---------- models ----------
function part(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return toCreasedNormals(g, 1);   // round things smooth, corners sharp
}
// a blade: cross-sections going up, each [y, x of the back, x of the edge, half thickness, where its ridge is (0.62
// of the way to the edge)]; sharp along the edge
function blade(rows, color, edgeColor) {
  const pos = [], col = [], c = new THREE.Color(color), e = new THREE.Color(edgeColor);
  const ring = ([y, b, f, t, w = 0.62]) => { const m = b + (f - b) * w; return [[b, y, t * 0.7], [m, y, t], [f, y, 0], [m, y, -t], [b, y, -t * 0.7]]; };
  const tri = (p, q, r, k) => { for (const v of [p, q, r]) { pos.push(...v); col.push(...(k ? e : c).toArray()); } };
  for (let i = 0; i < rows.length - 1; i++) {
    const A = ring(rows[i]), Z = ring(rows[i + 1]);
    for (let j = 0; j < 5; j++) { const k = (j + 1) % 5, edge = j === 1 || j === 2; tri(A[j], A[k], Z[j], edge); tri(A[k], Z[k], Z[j], edge); }
  }
  for (const [r, s] of [[ring(rows[0]), 1], [ring(rows[rows.length - 1]), -1]]) for (let j = 1; j < 4; j++) s > 0 ? tri(r[0], r[j + 1], r[j], false) : tri(r[0], r[j], r[j + 1], false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
const cyl = (r0, r1, h, n = 10) => new THREE.CylinderGeometry(r0, r1, h, n);
const bx = (x, y, z) => new THREE.BoxGeometry(x, y, z);
function extruded(points, depth, bevel = 0.004) {   // an outline (x, y) given a thickness along z, middle at 0
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 4 }).translate(0, 0, -depth / 2);
}
const STEEL = 0xb8bcc0, EDGE = 0xeef2f4, DARK = 0x3a3c42, BRASS = 0xc8923a, BONE = 0xe6dabc, WOOD = 0x7a4a28, WOOD2 = 0x4e2c18, LEATHER = 0x5a2a1c;

const BUILD = {   // kind -> { metal: [parts], matte: [parts] }
  sword() {   // a broad cleaving blade with a clipped point and a notch, a bone guard, a leather grip
    const metal = [blade([[0.085, -0.028, 0.03, 0.009], [0.2, -0.03, 0.036, 0.009], [0.36, -0.033, 0.045, 0.008], [0.5, -0.036, 0.055, 0.007], [0.6, -0.03, 0.052, 0.006], [0.68, 0.008, 0.026, 0.003]], STEEL, EDGE),
      part(bx(0.012, 0.36, 0.0215), DARK, -0.004, 0.28, 0), part(new THREE.TorusGeometry(0.02, 0.006, 5, 10), BRASS, 0, 0.066, 0, Math.PI / 2), part(new THREE.SphereGeometry(0.024, 8, 6), BRASS, 0, -0.088, 0)];
    const matte = [part(cyl(0.0165, 0.018, 0.14, 8), LEATHER, 0, -0.005, 0)];
    for (let i = 0; i < 6; i++) matte.push(part(new THREE.TorusGeometry(0.0178, 0.0035, 4, 9), WOOD2, 0, -0.06 + i * 0.022, 0, Math.PI / 2 + 0.25));
    for (const s of [-1, 1]) matte.push(part(cyl(0.012, 0.017, 0.085, 7), BONE, s * 0.045, 0.077, 0, 0, 0, s * 1.35), part(new THREE.SphereGeometry(0.0175, 7, 6), BONE, s * 0.088, 0.097, 0.007), part(new THREE.SphereGeometry(0.0175, 7, 6), BONE, s * 0.09, 0.083, -0.007));
    return { metal, matte };
  },
  katana() {   // a long bow of a blade with a wavy temper line, an iron guard with teeth in it, a bone grip bound in black
    const rows = [], N = 22, bow = (y) => -0.078 * (y - 0.1) ** 2;
    for (let i = 0; i <= N; i++) { const u = i / N, y = 0.1 + 0.69 * u, w = 0.0355 - 0.007 * u; rows.push([y, bow(y) - w * 0.5, bow(y) + w * 0.5, 0.0052 - 0.0016 * u, 0.56 + 0.1 * Math.sin(i * 1.9) * (i % 3 ? 1 : 0.4)]); }
    rows.push([0.82, bow(0.82) - 0.0135, bow(0.82) + 0.006, 0.003, 0.5], [0.846, bow(0.846) - 0.012, bow(0.846) - 0.0085, 0.001, 0.5]);
    const metal = [blade(rows, 0x9aa0a8, 0xf4f8fa), part(bx(0.0395, 0.03, 0.0135), BRASS, 0.0005, 0.098, 0), part(cyl(0.044, 0.044, 0.0075, 8).scale(1, 1, 0.86), 0x23252a, 0, 0.0785, 0), part(cyl(0.0475, 0.0475, 0.004, 8).scale(1, 1, 0.86), DARK, 0, 0.0785, 0),
      part(cyl(0.0185, 0.0175, 0.018, 10).scale(1.12, 1, 0.86), BRASS, 0, 0.066, 0), part(cyl(0.0185, 0.0165, 0.022, 10).scale(1.12, 1, 0.86), 0x23252a, 0, -0.142, 0)];
    const matte = [part(cyl(0.0168, 0.0162, 0.2, 10).scale(1.12, 1, 0.86), BONE, 0, -0.037, 0)];
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) matte.push(part(new THREE.TorusGeometry(0.0172, 0.0034, 4, 10).scale(1.12, 0.86, 1.5), 0x1c1a1e, 0, 0.049 - i * 0.0215, 0, Math.PI / 2 + s * 0.42));   // the binding, crossing over itself
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + 0.52; matte.push(part(new THREE.ConeGeometry(0.0072, 0.02, 5), BONE, Math.cos(a) * 0.0535, 0.0785, Math.sin(a) * 0.046, 0, -a, -Math.PI / 2)); }
    matte.push(part(cyl(0.0028, 0.0028, 0.05, 5), 0x9c1c20, 0.013, -0.172, 0.006, 0, 0, 0.35), part(cyl(0.0028, 0.0028, 0.045, 5), 0x9c1c20, 0.011, -0.17, -0.007, 0.3, 0, 0.2), part(cyl(0.0035, 0.009, 0.03, 6), 0x7c1418, 0.0225, -0.206, 0.006, 0, 0, 0.25), part(cyl(0.0035, 0.008, 0.026, 6), 0x7c1418, 0.0165, -0.202, -0.014, 0.25, 0, 0.15));
    return { metal, matte };
  },
  dagger() {   // a broad fang of a blade, sharp on both sides, two claws for a guard, a cord grip, a little ape skull on the end
    const rows = [], N = 9;
    for (let i = 0; i <= N; i++) { const u = i / N, y = 0.078 + 0.21 * u, w = 0.021 * (1 - 0.72 * u ** 2.1) + 0.0035 * Math.sin(u * 3.14 * 2.2), m = 0.004 * Math.sin(u * 2.4); rows.push([y, m - w, m + w, 0.0062 - 0.0026 * u, 0.5]); }
    rows.push([0.306, 0.0005, 0.0065, 0.0022, 0.5], [0.32, 0.003, 0.0045, 0.0006, 0.5]);
    const metal = [blade(rows, STEEL, EDGE), part(bx(0.009, 0.15, 0.0142), DARK, 0.0022, 0.162, 0), part(cyl(0.0215, 0.0235, 0.018, 8).scale(1.5, 1, 0.8), BRASS, 0, 0.069, 0), part(cyl(0.0175, 0.0155, 0.012, 8), BRASS, 0, -0.058, 0)];
    const matte = [part(cyl(0.0155, 0.0148, 0.12, 8), 0x2c2026, 0, 0.002, 0)];
    for (let i = 0; i < 8; i++) matte.push(part(new THREE.TorusGeometry(0.0158, 0.0036, 4, 9), i % 2 ? 0x8c2a22 : 0x6e1e1a, 0, -0.045 + i * 0.0138, 0, Math.PI / 2 + 0.2));
    for (const s of [-1, 1]) matte.push(part(cyl(0.0075, 0.0125, 0.034, 6), BONE, s * 0.041, 0.0745, 0, 0, 0, s * -1.25), part(new THREE.ConeGeometry(0.0078, 0.036, 6), BONE, s * 0.0615, 0.0925, 0, 0, 0, s * -0.35));
    // the skull: its face forward, the way the edge goes
    matte.push(part(new THREE.SphereGeometry(0.0225, 9, 7).scale(1, 0.95, 0.9), BONE, 0, -0.083, 0), part(bx(0.017, 0.016, 0.024), BONE, 0.0115, -0.097, 0));
    for (const s of [-1, 1]) matte.push(part(new THREE.SphereGeometry(0.0063, 6, 5), 0x1a0c0c, 0.0185, -0.081, s * 0.0085), part(bx(0.0022, 0.0075, 0.002), 0x1a0c0c, 0.0198, -0.1, s * 0.004));
    matte.push(part(bx(0.0022, 0.0075, 0.002), 0x1a0c0c, 0.0198, -0.1, 0));
    return { metal, matte };
  },
  molotov() {   // a squat bottle with fuel in it, a skull scrawled on its torn label, a rag stuffed in the neck
    const prof = [[0, -0.078], [0.03, -0.078], [0.0365, -0.071], [0.0375, -0.06], [0.0375, 0.022], [0.034, 0.042], [0.0225, 0.062], [0.0148, 0.076], [0.0138, 0.1], [0.0176, 0.103], [0.0176, 0.112], [0.0135, 0.114]];
    const g = part(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 16), 0x3f6a34), p = g.attributes.position, c = g.attributes.color, a = new THREE.Color(0x8a4a12), b = new THREE.Color(0x3f6a34), k = new THREE.Color();
    for (let i = 0; i < p.count; i++) { k.copy(a).lerp(b, THREE.MathUtils.smoothstep(p.getY(i), 0.0, 0.03)); c.setXYZ(i, k.r, k.g, k.b); }   // the fuel shows amber through the green glass
    const label = part(new THREE.CylinderGeometry(0.0382, 0.0382, 0.05, 12, 1, true, -1.15, 2.3), 0xd8c8a0, 0, -0.026, 0);
    const lp = label.attributes.position;
    for (let i = 0; i < lp.count; i++) if (lp.getY(i) < -0.04) lp.setY(i, lp.getY(i) + 0.007 * Math.sin(lp.getX(i) * 260));   // (torn along the bottom)
    const on = (geo, color, u, y) => part(geo, color, Math.sin(u) * 0.0388, y, Math.cos(u) * 0.0388, 0, u, 0), ink = 0x2a1410;
    const matte = [label, on(new THREE.CircleGeometry(0.0145, 10), ink, 0, -0.02), on(bx(0.015, 0.012, 0.0006), ink, 0, -0.036)];
    for (const s of [-1, 1]) matte.push(on(new THREE.CircleGeometry(0.0042, 7), 0xd8c8a0, s * 0.15, -0.021).translate(0, 0, 0.0009), on(bx(0.0016, 0.008, 0.0006), 0xd8c8a0, s * 0.09, -0.038).translate(0, 0, 0.0009));
    const RAG = 0xc4b494, SOOT = 0x2c2420;
    matte.push(part(cyl(0.0125, 0.0115, 0.03, 7), RAG, 0, 0.121, 0), part(cyl(0.007, 0.0135, 0.03, 6), RAG, 0.002, 0.148, 0.001, 0.12, 0, -0.18), part(cyl(0.0035, 0.0072, 0.024, 5), SOOT, 0.0065, 0.17, -0.001, -0.1, 0, -0.3),
      part(bx(0.014, 0.05, 0.003), RAG, 0.018, 0.108, 0.004, 0, 0.3, 0.3), part(bx(0.012, 0.036, 0.003), RAG, -0.015, 0.112, -0.006, 0.1, -0.4, -0.42));
    return { metal: [], matte, glass: [g] };
  },
  axe() {   // a bearded axe on a crooked haft, a bone spike at its back
    const metal = [];
    const outline = [[0.02, 0.41], [0.055, 0.405], [0.12, 0.35], [0.165, 0.335], [0.185, 0.41], [0.19, 0.47], [0.178, 0.55], [0.15, 0.61], [0.1, 0.545], [0.05, 0.515], [0.02, 0.515]];
    const g = extruded(outline, 0.03, 0), p = g.attributes.position;   // thins to nothing at the cutting edge
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * THREE.MathUtils.clamp(1.08 - p.getX(i) / 0.18, 0.03, 1));
    const h = part(g, STEEL), q = h.attributes.position, c = h.attributes.color;
    for (let i = 0; i < q.count; i++) if (q.getX(i) > 0.145) c.setXYZ(i, 0.85, 0.88, 0.9);
    metal.push(h, part(bx(0.052, 0.125, 0.05), DARK, 0, 0.462, 0), part(cyl(0.022, 0.024, 0.03, 8), DARK, 0, -0.105, 0));
    const matte = [part(cyl(0.0165, 0.018, 0.34, 8), WOOD, 0, 0.07, 0), part(cyl(0.017, 0.0165, 0.32, 8), WOOD, 0, 0.39, 0), part(cyl(0.004, 0.02, 0.12, 6), BONE, -0.075, 0.47, 0, 0, 0, Math.PI / 2 + 0.15)];
    for (let i = 0; i < 5; i++) matte.push(part(new THREE.TorusGeometry(0.019, 0.005, 4, 9), LEATHER, 0, -0.05 + i * 0.024, 0, Math.PI / 2 + 0.2));
    for (let i = 0; i < 3; i++) matte.push(part(new THREE.TorusGeometry(0.021, 0.005, 4, 9), BONE, 0, 0.36 + i * 0.012, 0, Math.PI / 2 - 0.3 + i * 0.3));
    return { metal, matte };
  },
  pistol() {   // a fat six-shot revolver: octagon barrel, fluted drum, bone grip
    const metal = [part(cyl(0.017, 0.019, 0.19, 8), DARK, 0, 0.068, -0.165, Math.PI / 2, Math.PI / 8, 0), part(bx(0.012, 0.018, 0.17), STEEL, 0, 0.088, -0.165), part(bx(0.02, 0.022, 0.16), STEEL, 0, 0.04, -0.15), part(cyl(0.0105, 0.0105, 0.002, 10), 0x08080a, 0, 0.068, -0.2612, Math.PI / 2),
      part(cyl(0.033, 0.033, 0.068, 12), STEEL, 0, 0.056, -0.028, Math.PI / 2), part(cyl(0.02, 0.029, 0.012, 12), DARK, 0, 0.056, -0.068, -Math.PI / 2), part(bx(0.024, 0.014, 0.13), DARK, 0, 0.0955, -0.03), part(bx(0.026, 0.07, 0.036), DARK, 0, 0.06, 0.03), part(bx(0.024, 0.02, 0.1), DARK, 0, 0.016, -0.025),
      part(bx(0.012, 0.035, 0.014), STEEL, 0, 0.11, 0.045, -0.5), part(new THREE.TorusGeometry(0.02, 0.004, 5, 10, Math.PI), BRASS, 0, 0.006, -0.036, 0, Math.PI / 2, Math.PI), part(bx(0.006, 0.02, 0.006), BRASS, 0, 0.0, -0.03, 0.3), part(bx(0.006, 0.016, 0.014), BRASS, 0, 0.103, -0.245)];
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + 0.52; metal.push(part(cyl(0.0085, 0.0085, 0.05, 6), DARK, Math.cos(a) * 0.0335, 0.056 + Math.sin(a) * 0.0335, -0.036, Math.PI / 2)); }
    const matte = [part(extruded([[-0.008, 0.03], [0.028, 0.03], [0.034, 0.0], [0.046, -0.06], [0.058, -0.082], [0.05, -0.094], [0.014, -0.094], [0.004, -0.06], [-0.006, -0.01]], 0.026, 0.006), BONE, 0, 0, 0, 0, -Math.PI / 2, 0)];
    return { metal, matte };
  },
  shotgun() {   // a sawn-off double barrel: iron tubes strapped to a dark wood stock
    const metal = [];
    for (const s of [-1, 1]) metal.push(part(cyl(0.0205, 0.022, 0.36, 10), DARK, s * 0.0205, 0.07, -0.23, Math.PI / 2), part(cyl(0.015, 0.015, 0.002, 10), 0x08080a, s * 0.0205, 0.07, -0.4112, Math.PI / 2), part(cyl(0.024, 0.024, 0.02, 10), STEEL, s * 0.0205, 0.07, -0.395, Math.PI / 2), part(bx(0.01, 0.034, 0.014), STEEL, s * 0.016, 0.106, 0.03, -0.6));
    metal.push(part(bx(0.07, 0.064, 0.1), STEEL, 0, 0.056, 0), part(bx(0.012, 0.008, 0.36), STEEL, 0, 0.094, -0.23), part(new THREE.SphereGeometry(0.007, 6, 5), BRASS, 0, 0.102, -0.395), part(new THREE.TorusGeometry(0.024, 0.0045, 5, 10, Math.PI), BRASS, 0, 0.026, -0.03, 0, Math.PI / 2, Math.PI), part(bx(0.006, 0.022, 0.006), BRASS, 0, 0.016, -0.026, 0.3));
    for (const z of [-0.2, -0.32]) metal.push(part(bx(0.092, 0.05, 0.016), BRASS, 0, 0.066, z));
    const matte = [part(bx(0.074, 0.034, 0.17), WOOD, 0, 0.036, -0.19), part(bx(0.06, 0.018, 0.15), WOOD2, 0, 0.014, -0.19),
      part(extruded([[-0.03, 0.05], [0.05, 0.05], [0.052, 0.02], [0.062, -0.05], [0.088, -0.092], [0.07, -0.11], [0.03, -0.1], [0.014, -0.05], [-0.004, 0.0], [-0.03, 0.014]], 0.03, 0.006), WOOD, 0, 0, 0, 0, -Math.PI / 2, 0)];
    for (let i = 0; i < 4; i++) matte.push(part(new THREE.TorusGeometry(0.031, 0.005, 4, 9).scale(0.78, 1, 1), LEATHER, 0, -0.03 - i * 0.013, 0.028 + i * 0.006, Math.PI / 2 + 0.3));
    return { metal, matte };
  },
  fruit() {   // a pale fruit with a skull's face, split and raw inside, on a thorny stem with two leaves
    const body = new THREE.SphereGeometry(0.075, 16, 12), p = body.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 0.075, k = y < -0.1 ? 0.72 + 0.1 * Math.cos(y * 3) : 1; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k * 0.95); p.setY(i, p.getY(i) * 1.12); }
    const matte = [part(body, 0xf0dcc0), part(new THREE.SphereGeometry(0.022, 10, 8).scale(1, 1, 0.75), 0x5a060a, 0.027, 0.012, 0.053), part(new THREE.SphereGeometry(0.022, 10, 8).scale(1, 1, 0.75), 0x5a060a, -0.027, 0.012, 0.053), part(new THREE.ConeGeometry(0.01, 0.022, 3), 0x8a0c10, 0, -0.018, 0.063)];
    for (let i = -2; i <= 2; i++) matte.push(part(bx(0.0045, 0.022, 0.008), 0x8a0c10, i * 0.0115, -0.05, 0.05 - Math.abs(i) * 0.003, -0.35));
    matte.push(part(cyl(0.006, 0.011, 0.055, 6), 0x4a2a18, 0.004, 0.105, 0, 0, 0, -0.2));
    for (const s of [-1, 1]) matte.push(part(extruded([[0, 0], [0.03, 0.018], [0.07, 0.012], [0.095, -0.012], [0.055, -0.016], [0.02, -0.012]], 0.003, 0), 0x9a1c20, 0.004, 0.105, 0, 0.35, s > 0 ? 0.5 : 2.7, 0.15));
    return { metal: [], matte };
  },
};

Object.assign(BUILD, moreModels({ part, blade, cyl, bx, extruded, C: { STEEL, EDGE, DARK, BRASS, BONE, WOOD, WOOD2, LEATHER } }));

// grain for things that have no uv: noise laid on in the model's own metres. metal: scratches along the blade,
// smudges that dull the shine, dark old stains; else: long grain, pores, worn places
// gore: blood on it (x: how much, 0..1; it thickens from y to z, m up the weapon)
const CLEAN = { value: new THREE.Vector3() };
function weather(mat, metal, gore = CLEAN) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.aNoise = { value: NOISE.texture };
    s.uniforms.aGore = gore;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOb, vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOb = position; vOn = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOb, vOn;\nuniform sampler2D aNoise;\nuniform vec3 aGore;')
      .replace('#include <color_fragment>', `#include <color_fragment>
	vec2 oP = abs( vOn.x ) > 0.6 ? vOb.zy : vec2( vOb.x + vOb.z * 0.37, vOb.y );
	vec4 oA = texture2D( aNoise, oP * 2.3 ), oB = texture2D( aNoise, oP * vec2( ${metal ? '26.0, 1.6' : '15.0, 2.4'} ) ), oC = texture2D( aNoise, oP * 7.0 + 0.4 );
	${metal ? `float worn = smoothstep( 0.52, 0.72, oC.r * 0.7 + oA.g * 0.3 );
	diffuseColor.rgb *= 0.86 + 0.3 * oB.g;
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.2, 0.13, 0.095 ), worn * 0.32 );` : 'diffuseColor.rgb *= ( 0.68 + 0.62 * oB.g ) * ( 0.8 + 0.4 * oC.r );'}
	float gOn = 0.0;
	if ( aGore.x > 0.0 ) {   // smeared along the blade, thin and red at the edges, thick and dark where it gathers
		vec4 gA = texture2D( aNoise, oP * vec2( 11.0, 2.1 ) + 0.21 ), gB = texture2D( aNoise, oP * 9.0 + 0.7 );
		float gK = aGore.x * mix( 0.34, 0.74, smoothstep( aGore.y, aGore.z, vOb.y ) ), gT = gK - clamp( ( gA.r * 0.55 + gB.r * 0.3 + gB.g * 0.15 - 0.5 ) * 3.2 + 0.5, 0.02, 1.0 );
		gOn = smoothstep( -0.03, 0.05, gT );
		diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.36, 0.008, 0.012 ), vec3( 0.11, 0.0015, 0.005 ), smoothstep( 0.0, 0.4, gT ) ), gOn * 0.97 );
	}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	normal = normalize( normal + ( 1.0 - 0.7 * gOn ) * vec3( oB.b - 0.5, oB.a - 0.5, 0.0 ) * ${metal ? '0.16' : '0.4'} + vec3( oC.b - 0.5, oC.a - 0.5, 0.0 ) * 0.14 );`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = clamp( roughnessFactor * ( 0.55 + 0.9 * oA.r ) + worn * 0.4, 0.12, 1.0 );\n\troughnessFactor = mix( roughnessFactor, 0.16, gOn );')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tmetalnessFactor *= 1.0 - gOn;');
  };
  mat.customProgramCacheKey = () => (metal ? 'arena-steel' : 'arena-grip');
  return mat;
}

export function createWeapons(G) {
  // two materials for all of them: worn metal that catches the light, and wood / bone / leather
  const metalMat = weather(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.7, roughness: 0.36, envMap: G.envMap ?? null, envMapIntensity: 1.9 }), true);
  const matteMat = weather(new THREE.MeshLambertMaterial({ vertexColors: true }), false);
  const fruitMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x7a1408 });
  const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.1, roughness: 0.08, envMap: G.envMap ?? null, envMapIntensity: 2.4, emissive: 0x140a02 });
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const geo = {};
  for (const k of KINDS) if (BUILD[k]) { const b = BUILD[k](); geo[k] = { metal: b.metal.length ? mergeGeometries(b.metal) : null, matte: mergeGeometries(b.matte), glass: b.glass ? mergeGeometries(b.glass) : null, glow: b.glow ? mergeGeometries(b.glow) : null }; }
  const saws = createJawsaws(G);
  function make(kind) {
    if (kind === 'jawsaw') return saws.make();
    const g = new THREE.Group();
    g.name = `Arena_${kind}`;
    if (geo[kind].metal) g.add(new THREE.Mesh(geo[kind].metal, metalMat));
    g.add(new THREE.Mesh(geo[kind].matte, kind === 'fruit' ? fruitMat : matteMat));
    if (geo[kind].glass) g.add(new THREE.Mesh(geo[kind].glass, glassMat));
    if (geo[kind].glow) g.add(new THREE.Mesh(geo[kind].glow, glowMat));
    g.userData.kind = kind;
    return g;
  }

  // its shape, for what it runs into (solid.js)
  const shapes = {};
  const shape = (kind) => (kind === 'jawsaw' ? saws.shape() : shapes[kind] ??= shapeOf(Object.values(geo[kind]).filter(Boolean)));

  // blood on a weapon, k more of it (0..1 is all it takes). It gets materials of its own then: the same shaders, its own amount
  function stain(mesh, k) {
    const kind = mesh.userData.kind, len = SPEC[kind]?.blade;
    if (kind === 'fruit') return;
    if (kind === 'jawsaw') { const v = mesh.userData.gore.value; v.x = THREE.MathUtils.clamp(v.x + k, 0, 1); return; }
    let g = mesh.userData.gore;
    if (!g) {
      g = mesh.userData.gore = { value: len ? new THREE.Vector3(0, len[0] - 0.04, len[0] + (len[1] - len[0]) * 0.4) : new THREE.Vector3(0, -0.1, 0.12) };
      const own = [];
      for (const m of mesh.children) if (m.material === metalMat || m.material === matteMat) own.push(m.material = weather(m.material.clone(), m.material === metalMat, g));
      mesh.addEventListener('removed', () => own.forEach((m) => m.dispose()));
    }
    g.value.x = THREE.MathUtils.clamp(g.value.x + k, 0, 1);
  }
  const same = (mesh, old) => { if (old.userData.gore) stain(mesh, old.userData.gore.value.x); };   // (another copy of the same weapon)

  // ---------- in the fist (WebXR grip space: -Z up out of the fist past the thumb, +Y back along the forearm, fingers forward -Y) ----------
  const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
  const BLADE_TILT = 0.3, FRUIT_Q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0)));
  const GUN_TILT = 0.55;   // rad the barrel rises from straight ahead of the knuckles, when the pointing ray isn't known
  // how a weapon is turned in the grip's frame; guns: the barrel's rise and its turn to the side (rad)
  function gripQuat(kind, out, tilt = GUN_TILT, side = 0) {
    if (kind === 'fruit') return out.copy(FRUIT_Q);
    if (!SPEC[kind].gun) {   // blade (or bottle) up out of the fist leaning forward, its edge forward
      const lean = SPEC[kind].lean ?? (SPEC[kind].melee ? BLADE_TILT : 0.08), s = Math.sin(lean), c = Math.cos(lean);
      _m.makeBasis(_x.set(0, -c, s), _y.set(0, -s, -c), _z.set(1, 0, 0));
    } else {
      const s = Math.sin(tilt), c = Math.cos(tilt), a = Math.sin(side), b = Math.cos(side);
      _z.set(-a, b * c, b * s);                    // away from where the barrel points
      _x.crossVectors(_y.set(0, s, -c), _z);
      _m.makeBasis(_x, _y, _z);
    }
    return out.setFromRotationMatrix(_m);
  }
  // (the bottle by its neck: a hand this size doesn't go round its belly)
  const gripPos = (kind, out) => (kind === 'fruit' ? out.set(0, -0.04, -0.03) : kind === 'molotov' ? out.set(0, 0.006, 0.082) : kind === 'grenade' ? out.set(0, -0.018, 0.0) : out.set(0, 0, 0.005));
  // the rise and turn that lay a gun along this controller's ray, so it shoots where you point
  function rayTilt(h) {
    const plain = { tilt: GUN_TILT, side: 0 };
    if (!h.ctrl || !h.source) return plain;
    h.grip.updateMatrixWorld(); h.ctrl.updateMatrixWorld();
    _m.copy(h.grip.matrixWorld).invert().multiply(h.ctrl.matrixWorld);
    _v.set(0, 0, -1).transformDirection(_m);
    const a = Math.atan2(-_v.z, -_v.y), cl = THREE.MathUtils.clamp;
    return Number.isFinite(a) && Math.hypot(_v.y, _v.z) > 0.5 ? { tilt: cl(a, 0.1, 1.2), side: cl(Math.asin(cl(_v.x, -1, 1)), -0.35, 0.35) } : plain;
  }

  // ---------- the shots left, on a small plate at the back of your gun ----------
  function makePlate() {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.036, 0.036), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    m.userData.draw = (n) => {
      const x = c.getContext('2d');
      x.fillStyle = '#120a08'; x.fillRect(0, 0, 64, 64); x.strokeStyle = n ? '#ffb040' : '#ff3a20'; x.lineWidth = 6; x.strokeRect(3, 3, 58, 58);
      x.fillStyle = n ? '#ffe0a0' : '#ff3a20'; x.font = 'bold 46px monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), 32, 35);
      tex.needsUpdate = true;
    };
    return m;
  }

  // ---------- what flies about: tracers, sparks, shells and muzzle flashes, two draw calls in all ----------
  const root = new THREE.Group();
  root.name = 'ArenaFx';
  const N = 96, bits = [];
  const bitsI = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), N);
  bitsI.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3).fill(1), 3);
  const flashTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.translate(64, 64);
    const g = x.createRadialGradient(0, 0, 2, 0, 0, 62); g.addColorStop(0, '#fffbe0'); g.addColorStop(0.3, '#ffc24a'); g.addColorStop(1, 'rgba(255,90,10,0)'); x.fillStyle = g;
    for (let i = 0; i < 7; i++) { x.rotate(6.283 / 7); x.beginPath(); x.moveTo(-9, 0); x.lineTo(0, -62 + (i % 2) * 20); x.lineTo(9, 0); x.fill(); } x.beginPath(); x.arc(0, 0, 24, 0, 7); x.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const NF = 8, flashes = [];
  const flashI = new THREE.InstancedMesh(mergeGeometries([new THREE.PlaneGeometry(1, 1), new THREE.PlaneGeometry(1.5, 0.8).rotateX(Math.PI / 2).translate(0, 0, -0.45).rotateZ(0.4), new THREE.PlaneGeometry(1.5, 0.8).rotateX(Math.PI / 2).translate(0, 0, -0.45).rotateZ(1.97)].map((g) => g)), new THREE.MeshBasicMaterial({ map: flashTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false }), NF);
  for (const m of [bitsI, flashI]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; root.add(m); }
  const _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color(), _d = new THREE.Vector3(), FWD = new THREE.Vector3(0, 0, -1);
  const add = (b) => { if (bits.length >= N) bits.shift(); bits.push(b); };
  function tracer(a, b) {
    const len = a.distanceTo(b);
    if (len < 0.05) return;
    add({ kind: 't', a: a.clone(), dir: b.clone().sub(a).divideScalar(len), len, t: 0, life: Math.min(0.16, 0.04 + len / 160) });
  }
  function spray(p, n, color, k, speed = 2.6) {   // k: along this normal
    for (let i = 0; i < k; i++) add({ kind: 'p', p: p.clone(), v: new THREE.Vector3().randomDirection().multiplyScalar(0.7).add(n).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8)), s: 0.008 + Math.random() * 0.012, color, t: 0, life: 0.25 + Math.random() * 0.35 });
  }
  function shell(p, dir) { add({ kind: 'p', p: p.clone(), v: dir.clone().multiplyScalar(1.4).setY(1.7 + Math.random() * 0.5), s: 0.017, color: 0xc88a30, t: 0, life: 0.8 }); }
  function flash(p, dir, size) { if (flashes.length >= NF) flashes.shift(); flashes.push({ p: p.clone(), q: new THREE.Quaternion().setFromUnitVectors(FWD, dir), s: size, t: 0 }); }
  function step(dt) {
    let n = 0;
    for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (b.t > b.life) bits.splice(i, 1); }
    for (const b of bits) {
      const k = b.t / b.life;
      if (b.kind === 't') {   // a streak that runs down the line
        const L = Math.min(b.len, 5), at = Math.max(L / 2, Math.min(b.len - L / 2, k * b.len));
        _m.compose(_v.copy(b.a).addScaledVector(b.dir, at), _q.setFromUnitVectors(FWD, b.dir), _s.set(0.011 * (1 - k * 0.7), 0.011 * (1 - k * 0.7), L));
        bitsI.setColorAt(n, _c.setHex(0xffd890));
      } else {
        b.v.y -= 9.8 * dt; b.p.addScaledVector(b.v, dt);
        _m.compose(b.p, _q.setFromAxisAngle(_d.set(0.6, 0.64, 0.48), b.t * 18), _s.setScalar(b.s * (1 - k * 0.6)));
        bitsI.setColorAt(n, _c.setHex(b.color));
      }
      bitsI.setMatrixAt(n++, _m);
    }
    bitsI.count = n; bitsI.instanceMatrix.needsUpdate = true; bitsI.instanceColor.needsUpdate = true;
    n = 0;
    for (let i = flashes.length - 1; i >= 0; i--) { flashes[i].t += dt; if (flashes[i].t > 0.07) flashes.splice(i, 1); }
    for (const f of flashes) flashI.setMatrixAt(n++, _m.compose(f.p, f.q, _s.setScalar(f.s * (1 - f.t / 0.07 * 0.6))));
    flashI.count = n; flashI.instanceMatrix.needsUpdate = true;
  }
  return { make, stain, same, has: (kind) => !!geo[kind] || kind === 'jawsaw', gripQuat, gripPos, rayTilt, makePlate, root, tracer, spray, shell, flash, step, metalMat, matteMat, mats: [metalMat, matteMat, fruitMat, glassMat, glowMat], shape };
}

// ---------- sounds: tones and thumps (Shady: no windy, hissing sounds) ----------
export function weaponSounds(buf, SND) {
  jawsawSounds(buf, SND);
  const TAU = Math.PI * 2;
  const bang = (len, f, crack, body, tail) => buf(len, (t, n, lp, lp2) => (n * Math.exp(-t * 190) * crack + lp2 * 2.2 * Math.exp(-t * 48) * crack + Math.sin(TAU * (f * t - f * 1.1 * t * t)) * Math.exp(-t * body) * 1.1 + Math.sin(TAU * f * 2.7 * t) * Math.exp(-t * body * 2.4) * 0.5 + lp * 3 * Math.exp(-t * tail) * 0.5) * Math.min(1, t * 3000), 0.95);
  SND.pistol = [bang(0.4, 120, 0.9, 17, 14), bang(0.4, 128, 0.85, 18, 15)];
  SND.shotgun = [bang(0.7, 74, 1, 9, 8), bang(0.7, 70, 1, 8.5, 8)];
  SND.smg = [bang(0.2, 150, 0.75, 30, 26), bang(0.2, 162, 0.7, 32, 26), bang(0.2, 143, 0.75, 30, 26)];
  SND.rifle = [bang(0.9, 92, 1.1, 9, 6)];
  SND.twang = buf(0.35, (t) => (Math.sin(TAU * (190 * t - 60 * t * t)) * Math.exp(-t * 16) + Math.sin(TAU * 410 * t) * Math.exp(-t * 28) * 0.5 + Math.sin(TAU * 95 * t) * Math.exp(-t * 40)) * Math.min(1, t * 2500), 0.8);
  SND.thunk = buf(0.3, (t) => (Math.sin(TAU * (170 * t - 200 * t * t)) * Math.exp(-t * 34) + Math.sin(TAU * 520 * t) * Math.exp(-t * 60) * 0.5 + Math.sin(TAU * 34 * t) * Math.sin(TAU * 260 * t) * Math.exp(-t * 12) * 0.35) * Math.min(1, t * 3000), 0.85);
  SND.launch = buf(0.8, (t) => { const e = Math.min(1, t * 60) * Math.exp(-t * 5); return e * (Math.sin(TAU * (70 * t + 90 * t * t)) + 0.5 * Math.sin(TAU * (141 * t + 170 * t * t)) + 0.3 * Math.sin(TAU * 47 * t)); }, 0.9);
  SND.boom = [0, 1].map((k) => buf(1.9, (t, n, lp, lp2) => (n * Math.exp(-t * 120) * 0.8 + lp2 * 3 * Math.exp(-t * 26) + lp * 9 * Math.exp(-t * 4.2) * (0.7 + 0.3 * Math.sin(TAU * 9 * t)) + Math.sin(TAU * ((62 - 6 * k) * t - 15 * t * t)) * Math.exp(-t * 3.4) * 1.6) * Math.min(1, t * 1500), 1));
  SND.tick = buf(0.06, (t) => Math.sin(TAU * 1250 * t) * Math.exp(-t * 75) * 0.7);   // a grenade's fuse
  SND.jet = [0, 1].map((k) => buf(0.5, (t) => Math.sin(Math.PI * t / 0.5) ** 0.7 * (Math.sin(TAU * (52 + k * 5) * t) + 0.55 * Math.sin(TAU * (83 - k * 4) * t + 2 * Math.sin(TAU * 11 * t)) + 0.3 * Math.sin(TAU * 127 * t + 3 * Math.sin(TAU * 17 * t))) * (0.7 + 0.3 * Math.sin(TAU * 23 * t)), 0.7));   // fire pouring out: low and fluttering, no hiss
  SND.whirr = buf(0.5, (t) => Math.sin(Math.PI * t / 0.5) * Math.sin(TAU * (330 * t + 60 * t * t)) * (0.5 + 0.5 * Math.sin(TAU * 26 * t)) * 0.5);
  SND.dry = buf(0.07, (t) => (Math.sin(TAU * 1900 * t) * Math.exp(-t * 160) + Math.sin(TAU * 720 * t) * Math.exp(-t * 90) * 0.6) * 0.5);
  SND.pick = buf(0.2, (t) => { const u = t - 0.07; return (Math.sin(TAU * 620 * t) * Math.exp(-t * 60) + (u > 0 ? Math.sin(TAU * 1150 * u) * Math.exp(-u * 55) : 0)) * 0.45; });
  SND.swing = buf(0.2, (t) => { const u = t / 0.2; return Math.sin(Math.PI * u) ** 2 * Math.sin(TAU * (150 * t + 420 * t * t)) * 0.5; });   // a low tone rising: the blade's weight, not air
  SND.clang = buf(0.6, (t) => (Math.sin(TAU * 1270 * t) * 0.5 + Math.sin(TAU * 1913 * t) * 0.35 + Math.sin(TAU * 2740 * t) * 0.25) * Math.exp(-t * 11) * Math.min(1, t * 2000), 0.6);
  SND.slice = buf(0.34, (t) => (Math.sin(TAU * (900 * t - 1100 * t * t)) * Math.exp(-t * 34) * 0.55 + Math.sin(TAU * (210 * t - 190 * t * t)) * Math.exp(-t * 20)) * Math.min(1, t * 1500), 0.85);   // clean through: a bright glide over a wet drop
  SND.shing = buf(0.9, (t) => { const e = Math.min(1, t * 40) * Math.exp(-t * 5.5); return e * (Math.sin(TAU * (1850 * t + 260 * t * t)) * 0.4 + Math.sin(TAU * (2790 * t + 300 * t * t)) * 0.28 + Math.sin(TAU * 4130 * t) * 0.12 * Math.exp(-t * 6)); }, 0.5);
  // the molotov: its rag catching, the bottle breaking (a handful of glassy pings), the fire taking hold, burning
  const pings = (n, spread, lo, hi, dec, seed) => { const g = []; let q = seed; const rn = () => ((q = (q * 9301 + 49297) % 233280) / 233280); for (let i = 0; i < n; i++) g.push([rn() ** 1.7 * spread, lo + rn() * (hi - lo), dec * (0.7 + rn() * 0.8), 0.4 + rn() * 0.6]); return g; };
  const ring = (g, t) => { let v = 0; for (let i = 0; i < g.length; i++) { const p = g[i], u = t - p[0], f = p[1], d = p[2], a = p[3]; if (u > 0 && u * d < 9) v += Math.sin(TAU * f * u) * Math.exp(-u * d) * a * Math.min(1, u * 4000); } return v; };
  const gl = pings(26, 0.32, 1900, 5600, 34, 7), po = pings(9, 0.3, 180, 620, 70, 3);
  SND.light = buf(0.45, (t) => ring(po, t) * 0.6 + Math.sin(TAU * (90 * t + 160 * t * t)) * Math.sin(Math.PI * Math.min(1, t / 0.4)) ** 2 * 0.5, 0.6);
  SND.glass = buf(0.75, (t) => ring(gl, t) * 0.4 + Math.sin(TAU * (260 * t - 300 * t * t)) * Math.exp(-t * 38) * 0.8, 0.9);
  SND.whoomp = buf(1.1, (t) => { const e = Math.min(1, t * 22) * Math.exp(-t * 3.6); return e * (Math.sin(TAU * (58 * t - 12 * t * t)) + 0.6 * Math.sin(TAU * (87 * t - 20 * t * t)) + 0.35 * Math.sin(TAU * 131 * t) * (0.6 + 0.4 * Math.sin(TAU * 13 * t))); }, 0.95);
  const cr = pings(46, 1, 240, 1300, 120, 11).map((g, i) => [(i + 0.5) / 46 * 2.7 + g[0] * 0.05, g[1], g[2], g[3]]);
  SND.burning = buf(2.8, (t) => ring(cr, t) * 0.7 + (Math.sin(TAU * 50 * t) * 0.16 + Math.sin(TAU * 75 * t) * 0.1) * (0.7 + 0.3 * Math.sin(TAU * t / 1.4)), 0.7);   // (loops: crackles over a low rumble)
  SND.mark = buf(0.09, (t) => Math.sin(TAU * 1500 * t) * Math.exp(-t * 55) * 0.6);                 // you hit someone
  SND.killmark = buf(0.4, (t) => (Math.sin(TAU * 740 * t) * Math.exp(-t * 14) + (t > 0.09 ? Math.sin(TAU * 1110 * (t - 0.09)) * Math.exp(-(t - 0.09) * 11) : 0)) * 0.5);
  SND.horn = buf(1.6, (t) => { const e = Math.min(1, t * 9) * Math.min(1, (1.6 - t) * 2.4), v = 1 + 0.004 * Math.sin(t * 34); return e * (Math.sin(TAU * 147 * v * t) + 0.6 * Math.sin(TAU * 220.5 * v * t) + 0.42 * Math.sin(TAU * 294 * v * t) + 0.2 * Math.sin(TAU * 441 * v * t)) * 0.34; });
  SND.ripe = buf(2.2, (t) => { let v = 0; for (const [t0, f] of [[0, 196], [0.45, 185], [0.9, 131]]) { const u = t - t0; if (u > 0) v += (Math.sin(TAU * f * u) + 0.5 * Math.sin(TAU * f * 2.76 * u) * Math.exp(-u * 3) + 0.25 * Math.sin(TAU * f * 5.4 * u) * Math.exp(-u * 6)) * Math.exp(-u * 2.4) * Math.min(1, u * 300); } return v * 0.4; });   // three low bells
  SND.eat = buf(0.55, (t) => { let v = 0; for (const [t0, f] of [[0, 260], [0.07, 330], [0.17, 230], [0.25, 300], [0.36, 200]]) { const u = t - t0; if (u > 0) v += Math.sin(TAU * (f - 700 * u) * u) * Math.exp(-u * 42) + 0.5 * Math.sin(TAU * f * 4.1 * u) * Math.exp(-u * 130); } return v * 0.6; });
}
