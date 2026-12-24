// What lies on the roulette table beside the gun: the five items, the tomatoes everyone can throw, their splats, and the
// winner's crown. Each sort is one InstancedMesh, so a full table is a handful of draws. Drawn big and simple, like the gun.
// An item's frame is the gun's (revolver.js): the origin is the middle of the fist, +y its top, -z away from who holds it.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

export const LENS = 1, BANANA = 2, POWDER = 3, KEY = 4, PAN = 5;
// mid: how far its middle is over the fist; lift: half its thickness, lying down; to: where it is used (the face or the gun)
export const ITEMS = [null,
  { name: 'LENS', does: 'IS THE NEXT CHAMBER LOADED?', how: 'HOLD IT TO YOUR EYE', to: 'face', mid: 0.1, lift: 0.014 },
  { name: 'BANANA', does: 'YOUR ARM GROWS BACK', how: 'EAT IT', to: 'face', mid: 0.03, lift: 0.022 },
  { name: 'GUNPOWDER', does: 'THE NEXT BOOM HITS TWICE', how: 'TOUCH THE GUN WITH IT', to: 'gun', mid: 0.035, lift: 0.042 },
  { name: 'KEY', does: 'LOADS AND SPINS THE DRUM AGAIN', how: 'TOUCH THE GUN WITH IT', to: 'gun', mid: 0.05, lift: 0.012 },
  { name: 'FRYING PAN', does: 'BOUNCES THE BULLET BACK', how: 'HOLD IT BEFORE YOUR FACE. IT GETS HOT', to: '', mid: 0.14, lift: 0.02 },
];
export const PAN_MID = 0.21;   // the middle of the pan's plate, over the fist

const BRASS = 0xe0a838, WOOD = 0x8a5530, STEEL = 0xb8c4cc, GLASS = 0x8fdcf0, IRON = 0x2c2e36, RED = 0xd0281c, GREEN = 0x3f9a3a;
function part(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return toCreasedNormals(g, 1);
}
const cyl = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n), ball = (r, a = 10, b = 8) => new THREE.SphereGeometry(r, a, b), torus = (r, t, n = 18, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 6, n, arc), H = Math.PI / 2;

const SHAPES = {
  [LENS]: () => [part(cyl(0.014, 0.017, 0.1, 10), WOOD), part(cyl(0.018, 0.018, 0.014, 10), BRASS, 0, 0.052), part(torus(0.058, 0.01), BRASS, 0, 0.118), part(cyl(0.054, 0.054, 0.005, 20), GLASS, 0, 0.118, 0, H)],
  [BANANA]: () => {
    const l = [];
    for (let i = 0; i < 7; i++) { const a = -0.85 + i * 0.28, r = 0.021 * (1 - 0.055 * (i - 3) ** 2); l.push(part(new THREE.CapsuleGeometry(r, 0.03, 3, 8), 0xf2cf2e, 0, 0.03 + Math.sin(a) * 0.1, 0.075 - Math.cos(a) * 0.1, -a)); }
    return [...l, part(cyl(0.006, 0.009, 0.03, 6), 0x6a4a1c, 0, 0.12, 0.022, -0.9), part(ball(0.009, 6, 5), 0x4a3414, 0, -0.057, 0.012)];
  },
  [POWDER]: () => [part(cyl(0.036, 0.036, 0.09, 14), RED, 0, 0.035), part(cyl(0.041, 0.041, 0.03, 14), RED, 0, 0.035), part(torus(0.0385, 0.005), BRASS, 0, 0.062, 0, H), part(torus(0.0385, 0.005), BRASS, 0, 0.008, 0, H), part(cyl(0.004, 0.004, 0.035, 5), 0xe8dcc0, 0.004, 0.095, 0, 0, 0, -0.3), part(ball(0.009, 7, 5), 0xffb030, 0.01, 0.114), part(new THREE.BoxGeometry(0.03, 0.008, 0.004), 0xfff0c8, 0, 0.036, 0.041), part(new THREE.BoxGeometry(0.008, 0.03, 0.004), 0xfff0c8, 0, 0.036, 0.0415)],
  [KEY]: () => [part(cyl(0.01, 0.01, 0.12, 8), STEEL, 0, 0.055), part(new THREE.BoxGeometry(0.034, 0.024, 0.01), STEEL, 0.017, 0.1), part(torus(0.026, 0.009, 14), BRASS, -0.026, -0.02), part(torus(0.026, 0.009, 14), BRASS, 0.026, -0.02), part(ball(0.014, 8, 6), BRASS, 0, 0.002)],
  [PAN]: () => [part(cyl(0.012, 0.015, 0.15, 8), WOOD, 0, 0.005), part(cyl(0.016, 0.012, 0.03, 8), IRON, 0, 0.09), part(cyl(0.105, 0.09, 0.012, 24), IRON, 0, PAN_MID, 0, -H), part(torus(0.105, 0.0085, 24), STEEL, 0, PAN_MID, -0.007)],
};
const TOMATO = () => [part(ball(0.036, 12, 9).scale(1, 0.86, 1), 0xe03020), ...[0, 1, 2, 3, 4].map((i) => part(new THREE.ConeGeometry(0.007, 0.028, 4), GREEN, Math.cos(i * 1.257) * 0.012, 0.031, Math.sin(i * 1.257) * 0.012, Math.sin(i * 1.257) * 1.25, 0, -Math.cos(i * 1.257) * 1.25))];
export const tomatoShape = (x, y, z, ry) => TOMATO()[0].rotateY(ry).translate(x, y, z);
const SPLAT = () => {   // lies on +y
  const l = [part(ball(0.055, 12, 6).scale(1, 0.13, 1), 0xc42418)];
  for (let i = 0; i < 9; i++) { const a = i * 0.7 + (i % 3) * 0.12, r = 0.055 + (i * 37 % 10) * 0.004; l.push(part(ball(0.013 + (i * 53 % 7) * 0.0014, 7, 4).scale(1.4, 0.24, 1), i % 4 ? 0xd43020 : 0xf0c060, Math.cos(a) * r, 0, Math.sin(a) * r, 0, -a)); }
  return l;
};
function CROWN() {
  const l = [part(new THREE.CylinderGeometry(0.075, 0.07, 0.035, 20, 1, true), BRASS), part(new THREE.CylinderGeometry(0.066, 0.061, 0.035, 20, 1, true).scale(-1, 1, 1), 0xb07c20), part(torus(0.0705, 0.005, 20), 0xffd060, 0, 0.0175, 0, H), part(torus(0.066, 0.005, 20), 0xffd060, 0, -0.0175, 0, H)];
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; l.push(part(new THREE.ConeGeometry(0.02, 0.05, 4), BRASS, Math.cos(a) * 0.071, 0.04, Math.sin(a) * 0.071, 0, -a), part(ball(0.009, 7, 5), i % 2 ? 0x40b0f0 : RED, Math.cos(a) * 0.072, 0.068, Math.sin(a) * 0.072)); }
  return l;
}

export function createItems(root) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const pool = (shape, max) => {
    const m = new THREE.InstancedMesh(mergeGeometries(shape), mat, max);
    m.frustumCulled = false; m.count = 0;
    root.add(m);
    return { m, max };
  };
  const pools = {}, _m = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1);
  for (const k in SHAPES) pools[k] = pool(SHAPES[k](), 20);
  pools.tomato = pool(TOMATO(), 32);
  pools.splat = pool(SPLAT(), 28);
  pools.crown = pool(CROWN(), 1);
  return {
    begin() { for (const k in pools) pools[k].m.count = 0; },
    put(k, p, q, s = 1) { const { m, max } = pools[k]; if (m.count < max) m.setMatrixAt(m.count++, _m.compose(p, q, s === 1 ? ONE : _S.setScalar(s))); },
    end() { for (const k in pools) { const m = pools[k].m; m.visible = m.count > 0; if (m.count) m.instanceMatrix.needsUpdate = true; } },
    show() { for (const k in pools) { pools[k].m.visible = true; pools[k].m.count = Math.max(1, pools[k].m.count); } },   // (for the shaders, before the first game)
    pools,
  };
}
const _S = new THREE.Vector3();
