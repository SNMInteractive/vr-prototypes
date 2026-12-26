// The playground's set dressing (Shady, Dec 25): the tiled room is what is left of a lab that took apes apart. In the
// north-west corner the drawers the dead are kept in, in the north-east the operating corner with its cages, lockers and
// shelves of jars down the west wall, stores in the south-west. Free on purpose: the middle, the wall with the hand
// prints and the long east wall (you run along them), the way round the racks.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createDecor } from './decor.js';
import { TEX } from './textures.js';
import { createScribbles } from './handmade.js';

const W = 11.7;   // the walls' faces
// adds the props to the room; gives back the lamps for the baked glow
export function dressPlayground(world, colliders, surface) {
  const bins = new Map(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _1 = new THREE.Vector3(1, 1, 1);
  const put = (geo, mat, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) => {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(_m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _1));
    if (!bins.has(mat)) bins.set(mat, []);
    bins.get(mat).push(g);
  };
  const collide = (x0, y0, z0, x1, y1, z1) => colliders.push({ min: new THREE.Vector3(x0, y0, z0), max: new THREE.Vector3(x1, y1, z1) });
  {   // what was done to these walls: prints, tallies, a warning, rust and damp down the tiles
    const on = createScribbles(surface, put), S = 0, N = Math.PI, E = Math.PI / 2, O = -Math.PI / 2;
    on('hands', -W, 0.9, 7.4, E, 1.1); on('tally', -W, 1.0, -8.4, E, 0.9); on('him', -6.2, 1.3, -W, S, 1.1); on('hears', 4.6, 1.2, -W, S, 1.2); on('hands', W, 1.1, -8.6, O, 1.0, 1.0, 0.6);
    on('dontrun', 6.2, 1.2, 3.6, E, 0.9); on('tally', 7.8, 1.0, 4.8, O, 0.8);   // (the narrow passage)
    for (const [x, y, z, r, w] of [[-W, 3.4, 3.2, E, 2.4], [-W, 3.6, -4.6, E, 2], [-3.4, 3.6, -W, S, 2.6], [7.6, 3.3, -W, S, 2], [W, 3.6, 3.0, O, 2.6], [W, 3.4, -4.4, O, 2.2], [3.0, 3.8, W, N, 2.4], [-6.4, 3.8, W, N, 2]]) { on('drips', x, y, z, r, w, 2.4); on('damp', x, y - 0.8, z, r, w * 1.2, 2.6); }
    for (const [x, z, r] of [[-W, 9.8, E], [-W, -10.4, E], [W, 9.4, O], [10.2, -W, S], [-9.6, W, N]]) on('moss', x, 0.62, z, r, 1.9, 1.25);
  }
  const wood = surface.mat(0xc09a74, TEX.planks(), { shine: 0.25, stain: 0.5 }), metal = surface.mat(0x7c8288, null, { shine: 1, hard: 30, bump: 0.5, grain: 1.5, stain: 0.6 }), bone = surface.mat(0xe0d6bc, null, { shine: 0.3, hard: 24, bump: 0.3, grain: 2.2 });
  const D = createDecor({ surface, put, collide, M: { wood, metal, bone }, seed: 5 }), glows = [];
  const EAST = Math.PI / 2, WEST = -Math.PI / 2, SOUTH = 0;   // the way a thing on the wall looks
  const light = (at, color, k = 6, far = 9.5) => glows.push([...at, color, k * 0.85, far, 1.35]);

  // ---- north-west: the drawers ----
  D.drawers(-8.4, -W, SOUTH, 4, 3);
  light(D.wallLamp(-8.4, 2.75, -W, SOUTH, 'pale'), 0xcfe8ff, 7);
  D.clock(-6.0, 2.6, -W, SOUTH, 0.55);
  D.picture('washHands', -5.6, 1.5, -W, SOUTH, 0.7, 0.7, 0.05);
  D.gurney(-9.9, -7.6, 0, true);
  D.gurney(-6.3, -8.3, 0, false);
  D.trolley(-5.4, -11.2, 0);
  D.shelf(-W, 1.1, -8.6, EAST, 1.5, 'jars'); D.shelf(-W, 1.62, -8.6, EAST, 1.5, 'mix');
  D.shelf(-W, 1.1, -6.7, EAST, 1.3, 'skulls'); D.picture('anatomy', -W, 1.95, -6.7, EAST, 0.9, 0.9, -0.03);
  D.locker(-W, -3.6, EAST, 4);
  light(D.wallLamp(-W, 2.6, -3.6, EAST), 0xffc080, 6);
  D.bench(-10.3, -3.6, EAST, 1.7);
  D.hooks(-W, 1.75, -1.2, EAST, ['apron', 'saw', 'apron', 'cleaver']);
  D.bucket(-11.3, -1.9, 'steel', 'wine', true);
  D.picture('cheese', -W, 1.6, 0.9, EAST, 0.7, 0.7, 0.03);

  // ---- south-west: stores ----
  D.pallet(-11.0, 6.6, EAST, 6);
  D.barrel(-11.3, 8.0, 0, 'yellow', 'black'); D.barrel(-11.2, 8.75, 0, 'yellow', 'black'); D.barrel(-10.6, 8.3, 0, 'teal');
  D.barrel(-11.3, 5.4, 0, 'red');
  D.picture('caution', -W, 1.75, 8.2, EAST, 0.75, 0.75, -0.02);
  light(D.wallLamp(-W, 2.6, 6.6, EAST), 0xff9a50, 7);

  // ---- north-east: the operating corner ----
  D.gurney(8.0, -9.0, 0, false); D.trolley(9.0, -9.0, EAST);
  {   // its lamp: a dish on an arm from the roof beams
    const L = D.at(8.0, 0, -9.0), dish = new THREE.CylinderGeometry(0.14, 0.44, 0.15, 20, 1, true);
    L.g(new THREE.CylinderGeometry(0.025, 0.025, 3.4, 7), metal, 0, 4.1, 0).g(new THREE.SphereGeometry(0.07, 9, 7), metal, 0, 2.42, 0).c(dish, 'teal', 0, 2.3, 0).l(new THREE.CircleGeometry(0.13, 16).rotateX(Math.PI / 2), 'pale', 0, 2.29, 0);
    for (let i = 0; i < 6; i++) L.l(new THREE.CircleGeometry(0.075, 10).rotateX(Math.PI / 2), 'pale', Math.cos(i * 1.047) * 0.25, 2.265, Math.sin(i * 1.047) * 0.25);
    light([8.0, 2.05, -9.0], 0xe4f2ff, 9, 8);
  }
  D.picture('xrayHand', 6.0, 1.5, -W, SOUTH, 0.62, 0.62, 0, true); D.picture('xrayHead', 6.8, 1.5, -W, SOUTH, 0.62, 0.62, 0, true); light([6.4, 1.5, -W + 0.6], 0x80c8ff, 2.2, 4);
  D.hooks(8.2, 1.7, -W, SOUTH, ['cleaver', 'saw', 'apron']);
  D.gas(10.1, -W, SOUTH, ['green', 'steel', 'red']);
  D.cage(11.15, -8.2, WEST); D.cage(11.15, -8.2, WEST, 0.96, false); D.cage(11.15, -7.0, WEST, 0, false);
  D.picture('missing', W, 1.5, -5.6, WEST, 0.6, 0.6, 0.06);
  D.bucket(5.2, -11.2, 'steel', 'wine');

  // ---- the east wall, the corridor and the ledge: only what lies flat ----
  light(D.wallLamp(W, 3.0, 0.5, WEST, 'lampRed'), 0xff5038, 5); light(D.wallLamp(W, 3.0, 8.5, WEST), 0xffb870, 5);
  light(D.wallLamp(-2.5, 3.4, W, Math.PI), 0xffc080, 5);
  D.picture('caution', 5.8, 1.5, 4.6, WEST, 0.7, 0.7, 0.04); D.picture('missing', 8.2, 1.5, 3.0, EAST, 0.6, 0.6, -0.05); D.picture('bonegrin', 8.2, 1.5, 5.0, EAST, 0.7, 0.7, 0.03);
  {
    const L = D.at(0, 0, -7.5); for (let i = 0; i < 32; i++) L.cb(i % 2 ? 'black' : 'yellow', -4 + i * 0.25, 2.26, 0, -3.75 + i * 0.25, 2.4, 0.008);   // the edge you can fall off
    L.l(new THREE.SphereGeometry(0.07, 9, 6), 'lampRed', 0, 1.94, -1.6).g(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 10), metal, 0, 1.98, -1.6); light([0, 1.6, -9.1], 0xff4028, 3.4, 6);
  }

  // ---- pipes along the walls, over your head ----
  D.pipe([[-W + 0.16, 0, 3.1], [-W + 0.16, 4.1, 3.1], [-W + 0.16, 4.1, -W + 0.16], [-4.6, 4.1, -W + 0.16], [-4.6, 5.6, -W + 0.16]], 0.085, metal);
  D.pipe([[-W + 0.14, 4.4, 10.6], [-W + 0.14, 4.4, -W + 0.14], [W - 0.14, 4.4, -W + 0.14], [W - 0.14, 4.4, 3]], 0.06, metal);
  D.pipe([[4.7, 0, -W + 0.12], [4.7, 3.6, -W + 0.12], [W - 0.14, 3.6, -W + 0.14], [W - 0.14, 3.6, -4]], 0.07, metal);
  D.valve(-W + 0.24, 1.3, 3.1, EAST); D.valve(4.7, 1.25, -W + 0.18, SOUTH, 0.14);

  // ---- roof beams (out of reach) with chains and meat hooks ----
  const B = D.at(0, 0, 0);
  for (const z of [-9.0, -3, 3, 9.0]) { for (const y of [5.75, 6.05]) B.b(metal, -12.2, y, z - 0.13, 12.2, y + 0.04, z + 0.13, 2); B.b(metal, -12.2, 5.79, z - 0.02, 12.2, 6.05, z + 0.02, 2); for (const x of [-12, 12]) B.b(metal, x - 0.1, 5.0, z - 0.1, x + 0.1, 5.75, z + 0.1, 2); }
  for (const x of [-6.4, 6.4]) { for (const y of [5.6]) B.b(metal, x - 0.1, y, -12.2, x + 0.1, y + 0.15, 12.2, 2); }
  for (const [x, z, y] of [[-7.6, -9.0, 3.1], [-9.6, -3, 3.4], [6.9, -3, 3.3], [-6.4, 5.5, 3.6], [9.9, 3, 3.9], [3.2, 9.0, 4.0], [-3.4, 9.0, 3.8], [10.2, -9.0, 2.9]]) D.chain(x, 5.7, z, y, true);
  B.c(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-6.4, 5.6, -5], [-3.4, 4.9, -2.5], [0, 5.6, 0]].map((p) => new THREE.Vector3(...p))), 14, 0.02, 5), 'black');   // the lamp's cable
  B.c(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[6.4, 5.6, 6], [3.6, 4.8, 3.4], [0, 5.6, 0]].map((p) => new THREE.Vector3(...p))), 14, 0.02, 5), 'black');

  // ---- the floor: drains, and what didn't go down them ----
  for (const [x, z] of [[8.0, -7.6], [-8.0, -9.2], [-8.3, 2.0]]) { B.c(new THREE.CircleGeometry(0.24, 18).rotateX(-Math.PI / 2), 'black', x, 0.004, z).g(new THREE.TorusGeometry(0.24, 0.016, 4, 20), metal, x, 0.004, z, 0, Math.PI / 2); for (let i = -2; i <= 2; i++) { const l = Math.sqrt(0.055 - (i * 0.085) ** 2); B.b(metal, x + i * 0.085 - 0.012, 0.0, z - l, x + i * 0.085 + 0.012, 0.012, z + l); } }

  for (const [mat, geos] of bins) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat); m.name = 'Decor'; m.matrixAutoUpdate = false; m.renderOrder = mat.userData.late ?? 0;
    world.add(m);
  }
  return glows;
}
