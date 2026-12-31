// The lobby's set dressing (Shady, Dec 25): a fireplace with stockings, lights along the beams, a tyre swing, a card table,
// trophies, paintings and carpets down the halls, banners, shields and an old cage in the mode room, candles in the foyer.
// The props come from look/decor.js and are merged with the room's own pieces.
import * as THREE from 'three';
import { createDecor } from '../look/decor.js';
import { uvWorld } from './lobby.js';

// gives back the lamps for the baked glow
export function dressLobby({ surface, put, collide, MAT, FACE, flames, LOBBY, HALL, SIDE, MODE, FOYER }) {
  const D = createDecor({ surface, put, collide, M: { wood: MAT.wood, dark: MAT.woodDark, metal: MAT.iron, bone: MAT.bone }, seed: 9 }), glows = [];
  const { south, north, east, west } = FACE, S = LOBBY.z1;

  // ---- the fireplace, by the boombox ----
  {
    const T = D.at(3.4, 0, S, north), b = (x0, y0, z0, x1, y1, z1, m = MAT.stone) => T.g(uvWorld(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), 1), m);
    for (const s of [-1, 1]) { b(s < 0 ? -0.85 : 0.5, 0, 0, s < 0 ? -0.5 : 0.85, 1.1, 0.5); T.solid(s < 0 ? -0.85 : 0.5, 0, 0, s < 0 ? -0.5 : 0.85, 1.1, 0.5); }
    b(-0.5, 0.78, 0, 0.5, 1.1, 0.5); T.solid(-0.5, 0.78, 0, 0.5, 1.1, 0.5);
    b(-0.95, 1.1, 0, 0.95, 1.2, 0.6, MAT.wood); T.solid(-0.95, 1.1, 0, 0.95, 1.2, 0.6);
    b(-0.95, 0, 0.5, 0.95, 0.06, 0.95); T.solid(-0.95, 0, 0.5, 0.95, 0.06, 0.95);
    T.cb('black', -0.5, 0, 0.0, 0.5, 0.78, 0.03).solid(-0.32, 0, 0.1, 0.32, 0.2, 0.42);
    for (const [x, y, z, a] of [[-0.02, 0.09, 0.2, 0.1], [0.03, 0.09, 0.34, -0.12], [0, 0.2, 0.27, 0.4]]) T.g(new THREE.CylinderGeometry(0.06, 0.07, 0.62, 8), MAT.bark, x, y, z, a, 0, Math.PI / 2);
    for (let i = 0; i < 9; i++) T.l(new THREE.DodecahedronGeometry(0.03 + (i % 3) * 0.01, 0), i % 2 ? 'lampRed' : 'orange', -0.3 + i * 0.075, 0.03, 0.42 + (i % 2) * 0.03, i);
    for (const [x, s] of [[-0.2, 0.26], [0.02, 0.36], [0.22, 0.24]]) flames.push({ x: 3.4 - x, y: 0.24, z: S - 0.27, s });
    glows.push([3.4, 0.6, S - 0.85, 0xff8434, 9, 8, 1.5]);
    ['red', 'green', 'red', 'cream'].forEach((c, i) => { const x = -0.63 + i * 0.42; T.cb(c, x - 0.05, 0.86, 0.505, x + 0.05, 1.06, 0.55).cb(c, x - 0.05, 0.78, 0.505, x + 0.12, 0.87, 0.56).cb(c === 'cream' ? 'red' : 'white', x - 0.06, 1.05, 0.503, x + 0.06, 1.1, 0.562); });
    D.things(T, -0.86, -0.1, 1.2, 0.3, 'trophies'); D.skull(T, 0.2, 1.275, 0.3, 0.2); D.things(T, 0.36, 0.86, 1.2, 0.3, 'bottles');
  }
  // ---- the lobby ----
  for (const [z, sag] of [[-3.4, 0.3], [2.8, 0.3], [5.6, 0.26]]) D.lights([-7.9, -6, -2, 2, 6, 7.9].map((x) => [x, 4.62, z]), { sag });
  D.table(4.0, -3.7); for (const [x, z] of [[4.0, -2.8], [3.2, -4.15], [4.8, -4.2]]) D.stool(x, z);
  D.tyre(-4.5, -3.7, 0, LOBBY.h);
  D.shelf(LOBBY.x0, 1.12, 1.45, east, 1.2, 'nothing'); D.shelf(LOBBY.x0, 1.66, 1.45, east, 1.1, 'books');   // (the lower one is for your skulls: lobby/trophies.js)
  D.picture('portraitCrown', -1.3, 1.5, S, north, 0.8, 0.8, 0.02); D.picture('portraitHat', -3.5, 1.5, S, north, 0.8, 0.8, -0.03);
  D.picture('jungle', 6.7, 2.0, LOBBY.z0, south, 1.1, 1.1, 0.02);
  D.bucket(5.4, -6.6, 'brown'); D.sack(-4.4, -6.55, 0, 0.9); D.rug(-6.1, 5.9, east, 1.3, 2.4, 'teal', 'cream', 2.412);
  // ---- the halls: a runner, paintings, shields ----
  D.rug(0, -14.05, 0, 1.2, 12.9); D.rug(-6.3, -14, east, 1.2, 9.6, 'navy', 'gold');
  D.picture('bonegrin', HALL.x1, 1.6, -16.5, west, 0.85, 0.85, 0.03); D.picture('portraitHat', HALL.x1, 1.6, -18.6, west, 0.85, 0.85, -0.02);
  D.picture('jungle', HALL.x0, 1.6, -11.6, east, 0.8, 0.8, 0.02); D.shield(HALL.x0, 1.7, -19.3, east, 'teal'); D.shield(HALL.x1, 1.7, -7.9, west, 'red', 0.3);
  D.picture('anatomy', -5.4, 1.6, SIDE.z0, south, 0.85, 0.85, -0.02); D.shield(-10.6, 1.7, SIDE.z0, south, 'gold');
  D.picture('missing', -3.4, 1.5, SIDE.z1, north, 0.62, 0.62, 0.05); D.shield(-6.2, 1.7, SIDE.z1, north, 'red'); D.picture('portraitCrown', -9.2, 1.6, SIDE.z1, north, 0.85, 0.85, 0.02);
  // ---- the mode room ----
  for (const z of [-15.6, -12.4]) D.bunting([MODE.x0 + 0.1, 4.5, z], [-18, 4.5, z]), D.bunting([-18, 4.5, z], [MODE.x1 - 0.1, 4.5, z]);
  for (const z of [-18.6, -9.4]) D.lights([MODE.x0 + 0.1, -21, -18, -15, MODE.x1 - 0.1].map((x) => [x, 4.7, z]), { sag: 0.35 });
  D.shield(-13.4, 2.0, MODE.z0, south, 'purple'); D.shield(-23.0, 2.3, MODE.z0, south, 'gold'); D.shield(-19.6, 1.9, MODE.z1, north, 'red'); D.shield(-16.4, 1.9, MODE.z1, north, 'teal');
  D.picture('portraitCrown', -18, 2.0, MODE.z1, north, 1.0, 1.0, 0.01); D.bench(-18, MODE.z1 - 0.45, north, 2.2);
  D.hooks(MODE.x0, 1.8, -11.0, east, ['rope', 'lantern', 'rope']); D.hooks(MODE.x0, 1.8, -17.0, east, ['lantern', 'saw', 'cleaver']);
  D.cage(-23.3, -8.75, north); D.sack(-21.9, -8.45); D.sack(-21.4, -8.6, 0, 0.85, 'cream');
  D.table(-14.3, -10.6, 0.55); D.stool(-14.3, -9.8); D.stool(-15.1, -11.0); D.picture('caution', MODE.x1, 1.7, -9.4, west, 0.7, 0.7, 0.04);
  for (const z of [-12.0, -16.0]) { D.candelabra(-22.9, z, flames); glows.push([-22.9, 1.5, z, 0xffa550, 3, 5, 1.5]); }
  // ---- the foyer ----
  for (const x of [-4.5, 4.5]) { D.candelabra(x, FOYER.z1 - 0.5, flames, 1.2); glows.push([x, 1.6, FOYER.z1 - 0.6, 0xffa550, 3, 5, 1.5]); }
  D.rug(0, -24, 0, 2.2, 4.2, 'wine', 'gold'); D.bunting([FOYER.x0, 3.9, -22.4], [FOYER.x1, 3.9, -22.4]);
  D.picture('portraitHat', FOYER.x1, 1.9, -23.2, west, 1.0, 1.0, 0.02); D.picture('jungle', FOYER.x1, 1.9, -24.7, west, 1.0, 1.0, -0.02); D.bench(FOYER.x1 - 0.35, -23.9, west, 1.8);
  return glows;
}
