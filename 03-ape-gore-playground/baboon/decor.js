// Set dressing for the monsters' maps (Shady, Dec 25). The Lair: mushrooms that glow, scarecrows in the fields, crows, what
// was left behind in the village; the Sunken Crypt: urns, coffins, candle wheels, mushrooms where it is wet. Props from
// look/decor.js. What has boxes is small and by a wall, so the monster's way round (nav.js) stays as it was.
import * as THREE from 'three';
import { createDecor } from '../look/decor.js';
import { seeded } from '../look/textures.js';

const EAST = Math.PI / 2, WEST = -Math.PI / 2, SOUTH = 0, NORTH = Math.PI;
const kit = (B, surface, M, seed) => createDecor({ surface, put: B.put, collide: B.collide, colliders: B.colliders, M: { wood: M.wood, dark: M.dark?.isMeshLambertMaterial ? M.dark : M.wood, metal: M.metal, bone: M.bone }, seed });

// free(x, z, r, trail): the Lair's own test for open ground off the trails; taken: where it writes down what stands there
export function dressLair(B, surface, M, { free, taken }) {
  const D = kit(B, surface, M, 31), r = seeded(20261225);
  // mushrooms: at the foot of things all over the wood, and inside the hollow logs
  for (let n = 0, t = 0; n < 26 && t < 2000; t++) { const x = (r() - 0.5) * 94, z = (r() - 0.5) * 94; if (!free(x, z, 0.7, 0.6) || !D.fits(x, z, 0.5)) continue; D.mushrooms(x, z, 5 + (r() * 4 | 0), 0, n % 5 !== 4, 0.55); taken.push([x, z, 0.6]); n++; }
  for (const [x, z, n] of [[-11.2, 43.6, 7], [6.4, 45.6, 6], [-15.6, 38.6, 7], [0.6, 46.4, 6], [40.6, -36.0, 6], [37.0, -41.4, 5]]) D.mushrooms(x, z, n, 0, true, 0.5);
  // scarecrows, a crow on an arm
  let k = 0;
  for (const [x, z, a] of [[15.4, 17.5, EAST], [15.2, 38.0, EAST], [32.0, 8.6, NORTH], [-20.5, -6.5, SOUTH], [20.0, -16.0, SOUTH], [48.0, 10.0, WEST], [-12.0, 20.0, EAST], [12.0, -14.0, WEST]]) {
    if (k >= 5 || !free(x, z, 0.6, 0.4) || !D.fits(x, z, 0.5, 0, 2)) continue;
    D.scarecrow(x, z, a); taken.push([x, z, 0.8]); D.crow(x + Math.cos(a) * 0.5, 1.37, z - Math.sin(a) * 0.5, a + 0.6); k++;
  }
  // crows on the giant's spine, on the camp's beam, on the well's roof
  for (const [x, y, z, a] of [[0.1, 5.3, -28.6, 0.4], [-0.1, 5.3, -31.6, 2.2], [39.0, 4.13, 1.2, 0.2], [40.4, 4.13, 1.2, -0.5], [33.6, 3.25, 27.2, 1.0]]) D.crow(x, y, z, a);
  // the village: what they left in their houses
  const on = (x, y, z, ry, w, h, fn) => { if (D.fitsWall(x, y, z, ry, w, h)) fn(); };
  on(21.6, 1.5, 15.18, SOUTH, 0.7, 0.7, () => D.picture('portraitHat', 21.6, 1.5, 15.18, SOUTH, 0.65, 0.65, 0.09));
  on(26.0, 1.5, 15.18, SOUTH, 1.1, 0.6, () => D.shelf(26.0, 1.4, 15.18, SOUTH, 1.1, 'mix'));
  on(20.18, 1.4, 36.6, EAST, 0.7, 0.7, () => D.picture('missing', 20.18, 1.4, 36.6, EAST, 0.6, 0.6, -0.08));
  on(40.0, 1.3, 34.68, SOUTH, 1.7, 0.9, () => D.hooks(40.0, 1.6, 34.68, SOUTH, ['rope', 'saw', 'lantern', 'rope']));
  for (const [x, z, s, c] of [[43.3, 36.3, 1, 'tan'], [42.8, 35.8, 0.85, 'cream'], [43.35, 35.6, 0.9, 'tan'], [26.4, 20.4, 0.9, 'cream'], [31.0, 21.7, 0.9, 'tan']]) if (D.fits(x, z, 0.24, 0, 0.5)) D.sack(x, z, 0, s, c);
  for (const [x, z, full] of [[33.9, 28.4, null], [35.6, -13.9, 'wine'], [20.7, 20.4, null], [37.0, 42.8, null]]) if (D.fits(x, z, 0.2)) D.bucket(x, z, 'brown', full);
  // the dead: a coffin that was dug up, urns by the altar and the tombs
  for (const [x, z, a, open] of [[-26.4, -24.6, 0, true], [-20.6, -27.0, 0, false]]) if (D.fits(x, z, 0.45, 0, 0.6) && D.fits(x, z + 0.5, 0.35, 0, 0.6) && D.fits(x, z - 0.5, 0.35, 0, 0.6)) D.coffin(x, z, a, open);
  for (const [x, z, s, b] of [[-36.9, -45.0, 1, false], [-37.2, -44.2, 0.8, true], [-29.0, -45.1, 1, false], [-28.8, -44.3, 0.8, false], [-25.6, -28.2, 0.9, false]]) if (D.fits(x, z, 0.22)) D.urn(x, z, 0, s, null, b);
}

export function dressCrypt(B, surface, M, { X, Z0, Z1, H, GAL, flames }) {
  const D = kit(B, surface, M, 32);
  // candle wheels on chains down the nave
  for (const [x, z] of [[0, 14.6], [0, 7.3], [0, -14.3], [-11.8, 20.4], [11.8, 20.4]]) {
    const y = 4.3, T = D.at(x, 0, z); D.chain(x, H - 0.05, z, y + 0.35);
    T.g(new THREE.TorusGeometry(0.62, 0.035, 6, 22), M.metal, 0, y, 0, 0, Math.PI / 2).g(new THREE.TorusGeometry(0.2, 0.025, 5, 12), M.metal, 0, y, 0, 0, Math.PI / 2);
    for (let i = 0; i < 4; i++) T.g(new THREE.CylinderGeometry(0.014, 0.014, 1.2, 5), M.metal, 0, y, 0, i * Math.PI / 4, 0, Math.PI / 2);
    for (let i = 0; i < 3; i++) { const a = i * 2.094; T.g(new THREE.CylinderGeometry(0.008, 0.008, 0.66, 4), M.metal, Math.cos(a) * 0.29, y + 0.18, -Math.sin(a) * 0.29, a, 0, 1.05); }
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, px = Math.cos(a) * 0.62, pz = Math.sin(a) * 0.62; T.g(new THREE.CylinderGeometry(0.05, 0.03, 0.03, 7), M.metal, px, y + 0.045, pz).g(new THREE.CylinderGeometry(0.024, 0.026, 0.13, 6), M.wax, px, y + 0.12, pz); if (i % 2) flames.push({ x: x + px, y: y + 0.22, z: z + pz, s: 0.1, candle: true }); }
  }
  // urns along the walls and by the tombs, some of them broken
  for (const [x, z, s, c, broken] of [[-19.4, 26.3, 1.3], [-18.7, 26.5, 0.9, 'tan'], [-9.4, 26.4, 1.1], [9.5, 26.4, 1.1, 'brown'], [10.1, 26.5, 0.8, 'tan', true], [-9.4, 15.6, 1], [9.4, 15.6, 1, 'orange', true], [19.4, 15.6, 1.2], [18.8, 15.5, 0.8, 'brown'],
    [-7.4, -19.2, 1, 'tan'], [7.4, -19.2, 1, 'brown', true], [-7.2, -27.4, 1.1], [7.2, -27.4, 1.1, 'orange'], [14.9, 11.6, 1, 'tan'], [15.4, 11.1, 0.75], [-14.9, 11.0, 1.1, 'brown'], [-19.5, 9.9, 1.0, 'tan', true]]) if (D.fits(x, z, 0.24 * s)) D.urn(x, z, 0, s, c, broken);
  // the chapels: coffins waiting, paintings gone dark, books
  for (const [x, z, a, open] of [[-17.2, 23.0, 0, false], [-16.0, 23.0, 0, true], [16.9, 18.2, EAST, false], [11.0, 24.4, 0, true]]) { const w = Math.abs(Math.sin(a)); if (D.fits(x - 0.45 * w, z - 0.45 * (1 - w), 0.4, 0, 0.6) && D.fits(x + 0.45 * w, z + 0.45 * (1 - w), 0.4, 0, 0.6)) D.coffin(x, z, a, open); }
  const on = (x, y, z, ry, w, h, fn) => { if (D.fitsWall(x, y, z, ry, w, h)) fn(); };
  for (const [n, x, y, z, a, s, t] of [['portraitCrown', -X, 2.0, 20.0, EAST, 1.2, 0.08], ['bonegrin', X, 2.0, 20.0, WEST, 1.2, -0.05], ['portraitHat', -14.5, 2.2, Z1, NORTH, 1.1, -0.1], ['jungle', 13.4, 2.2, Z1, NORTH, 1.1, 0.06]]) on(x, y, z, a, s, s, () => D.picture(n, x, y, z, a, s, s, t));
  on(-X, 1.3, 18.4, EAST, 1.3, 0.6, () => D.shelf(-X, 1.2, 18.4, EAST, 1.3, 'books')); on(X, 1.3, 17.2, WEST, 1.3, 0.6, () => D.shelf(X, 1.2, 17.2, WEST, 1.3, 'mix'));
  for (const s of [-1, 1]) if (D.fits(s * 4.9, 23.6, 0.1)) D.candelabra(s * 4.9, 23.6, flames, 1.15);
  // mushrooms where the roof came down and by the water
  for (const [x, z, n, y] of [[-17.0, 15.7, 7], [16.0, 24.6, 7], [-18.9, 13.2, 6], [18.9, 12.4, 6], [-5.8, 8.4, 5], [5.9, -6.8, 6], [-13.0, -18.6, 6], [12.4, -18.9, 6], [-19.2, -12.0, 5, GAL.y], [19.2, 2.0, 5, GAL.y]]) D.mushrooms(x, z, n, y ?? 0, true, 0.45);
}
