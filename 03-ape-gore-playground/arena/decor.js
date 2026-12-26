// The Arena's set dressing (Shady, Dec 25): shields, flags, urns and crows in its lobby and the Bone Pit; aprons, posters,
// lockers and stores in the Meatworks. Props from look/decor.js, put where nothing stands yet and away from the pads.
import { createDecor } from '../look/decor.js';
import { FACE } from './build.js';
import { createScribbles } from '../look/handmade.js';

const kit = (B, surface, M, seed) => createDecor({ surface, put: B.put, collide: B.collide, colliders: B.colliders, M: { wood: M.wood ?? M.crate, dark: M.wood ? M.dark : M.iron, metal: M.iron, bone: M.bone }, seed });

export function dressArenaLobby(B, surface, M, R) {
  const D = kit(B, surface, M, 21), { south, north, east, west } = FACE;
  for (const s of [-1, 1]) { D.shield(s * 5.7, 2.5, R.z0, south, s < 0 ? 'red' : 'gold', 0.4); D.shield(s * 7.6, 2.2, R.z0, south, s < 0 ? 'teal' : 'red', 0.34); }
  D.shield(-8.0, 2.3, R.z1, north, 'gold', 0.38); D.shield(-4.1, 2.3, R.z1, north, 'red', 0.38); D.shield(2.0, 2.5, R.z1, north, 'teal', 0.36); D.shield(4.3, 2.3, R.z1, north, 'gold', 0.4);
  D.shield(R.x1, 2.4, -6.0, west, 'teal', 0.36); D.shield(R.x1, 2.4, -2.4, west, 'red', 0.36);
  D.shelf(R.x1, 1.5, -1.0, west, 1.2, 'trophies');
  // flags from pillar to pillar round the hall
  const P = 5.4, Q = 4.6, y = 4.05;
  D.bunting([-P, y, -Q], [P, y, -Q], { sag: 0.4, size: 0.24 }); D.bunting([-P, y, Q], [P, y, Q], { sag: 0.4, size: 0.24 }); D.bunting([-P, y, -Q], [-P, y, Q], { sag: 0.4, size: 0.24 }); D.bunting([P, y, -Q], [P, y, Q], { sag: 0.4, size: 0.24 });
  // the north corners: barrels, sacks, a cage; a table where you wait
  D.barrel(8.5, -6.5); if (D.fits(-6.6, -6.45, 0.32)) D.barrel(-6.6, -6.45); D.barrel(7.8, -6.55, 0, 'red');
  D.sack(-8.55, -6.5); D.sack(-5.8, -6.6, 0, 0.9, 'cream');
  D.table(-3.4, 4.6, 0.5); D.bucket(-0.4, 6.6, 'brown', 'wine');
  D.candelabra(1.3, 6.55, null);
  const on = createScribbles(surface, B.put);
  on('tally', R.x0, 1.0, 5.3, east, 1.0); on('hands', R.x1, 1.0, -4.0, west, 1.0); on('him', 3.6, 1.0, R.z1, north, 0.9); on('paintHands', -7.6, 1.2, R.z1, north, 1.0);
  for (const [x, y, z, ry, w] of [[R.x0, 3.0, -1.6, east, 2], [R.x1, 3.2, 1.6, west, 1.8], [-6.8, 3.1, R.z1, north, 2]]) on('damp', x, y, z, ry, w, 2.2);
  for (const x of [-3.95, 3.95]) on('soot', x, 2.6, R.z0, south, 1.6, 2.6);
}

export function dressPit(B, surface, M, { turn, OUT, HALF, GATE, TOWER, CELL }) {
  const D = kit(B, surface, M, 22);
  for (let q = 0; q < 4; q++) {
    const ry = -q * Math.PI / 2, at = (x, z) => turn(q, x, z);
    [-23.2, -11.7, 11.7, 23.2].forEach((x, i) => { const [a, b] = at(x, -OUT); D.shield(a, 5.4, b, ry, ['red', 'teal', 'gold', 'navy'][(i + q) % 4], 0.62); });
    { const [a, b] = at(9.2, -9.2), [c, d] = at(-9.2, -9.2); D.bunting([a, 4.6, b], [c, 4.6, d], { sag: 0.7, size: 0.34, colors: ['red', 'gold', 'cream'] }); }   // flags between the four tall pillars
    // urns: in the towers, behind the broken walls, by the gates
    for (const [x, z, s, c, broken] of [[TOWER - 2.1, -TOWER - 2.1, 1.2], [TOWER - 1.5, -TOWER - 2.2, 0.8, 'tan'], [TOWER - 2.2, -TOWER - 1.45, 0.9, 'orange', true], [-11.2, -22.6, 1, 'orange'], [-11.7, -22.4, 0.7, 'brown'], [6.4, -13.2, 0.9, 'tan'],
      [GATE + 0.95, -HALF + 0.35, 1.1], [-GATE - 0.95, -HALF + 0.35, 1.1, 'orange', true], [27.4, -9.5, 1.1, 'tan'], [27.9, -9.0, 0.8, 'brown', true]]) { const [a, b] = at(x, z); if (D.fits(a, b, 0.2 * s)) D.urn(a, b, 0, s, c, broken); }
    for (const [x, z, s, c] of [[-27.6, -16.2, 1, 'tan'], [-28.0, -15.5, 0.85, 'cream'], [10.4, -28.8, 1, 'tan'], [10.9, -28.5, 0.8, 'tan']]) { const [a, b] = at(x, z); if (D.fits(a, b, 0.25)) D.sack(a, b, 0, s, c); }
    for (const [x, z] of [[-28.6, -17.0], [9.6, -29.1]]) { const [a, b] = at(x, z); if (D.fits(a, b, 0.34)) D.barrel(a, b); }
    if (q % 2) for (const [x, z] of [[-4.0, CELL.z0 + 0.9], [4.6, CELL.z0 + 0.9]]) { const [a, b] = at(x, z); if (D.fits(a, b, 0.17)) D.bucket(a, b, 'brown', 'wine'); }
    // crows wait on the pillars and over the gate
    for (const [x, y, z, a] of [[13.2, 5.6, -20.4, 0.5], [13.7, 5.6, -20.9, 2.4], [9.4, 4.8, -9.0, 1.2], [1.2, 3.15, -HALF + 0.3, 0.3]]) { const [c, d] = at(x, z); D.crow(c, y, d, ry + a); }
  }
}

export function dressMeatworks(B, surface, M, { X0, X1, Z0, Z1, N0, S1, T, COLD }) {
  const D = kit(B, surface, { ...M, wood: M.crate, dark: M.iron }, 23), { south, north, east, west } = FACE;
  const on = (x, y, z, ry, w, h, fn) => { if (D.fitsWall(x, y, z, ry, w, h)) fn(x, y, z, ry); };
  const pic = (name, x, y, z, ry, s = 0.8, t = 0.03) => on(x, y, z, ry, s, s, () => D.picture(name, x, y, z, ry, s, s, t));
  const hooks = (x, z, ry, things, y = 1.7) => on(x, y - 0.3, z, ry, things.length * 0.42, 0.9, () => D.hooks(x, y, z, ry, things));
  const mark = createScribbles(surface, B.put);
  mark('hands', -11.6, 1.1, Z0, south, 1.0); mark('tally', X0, 1.0, 1.6, east, 0.9); mark('dontrun', 8.4, 1.2, Z1, north, 1.0); mark('hears', X1, 1.2, 0.4, west, 1.1);
  for (const [x, z, ry] of [[-14.6, Z0, south], [6.2, Z0, south], [X0, -4.2, east], [X1, 7.0, west], [-10.8, Z1, north], [X0, 22.6, east], [X1, -22.4, west], [3.4, N0, south]]) mark('drips', x, 3.0, z, ry, 2.2, 2.6);
  // the main hall, under the walkways
  pic('washHands', -7.4, 1.5, Z0, south, 0.8, -0.03); pic('clock', 3.0, 1.6, Z0, south, 0.6, 0); hooks(0.4, Z0, south, ['apron', 'cleaver', 'apron', 'saw']); hooks(-17.8, Z0, south, ['apron', 'apron', 'cleaver']);
  pic('caution', -6.6, 1.5, Z1, north); pic('cheese', 2.8, 1.5, Z1, north, 0.8, -0.04); hooks(-3.6, Z1, north, ['cleaver', 'apron', 'saw']);
  pic('anatomy', X0, 1.5, -7.0, east, 0.95); hooks(X0, 5.6, east, ['saw', 'apron', 'rope', 'apron']); pic('caution', X0, 1.5, 9.0, east, 0.8, -0.03);
  pic('caution', X1, 1.7, -4.6, west); hooks(X1, 4.8, west, ['apron', 'cleaver', 'cleaver']); pic('washHands', X1, 1.6, 8.6, west);
  // the smokehouse and the packing room
  pic('caution', X0, 1.6, -18.0, east); hooks(X0, -27.4, east, ['lantern', 'saw', 'rope']); pic('missing', -9.0, 1.5, N0, south, 0.62, -0.05); hooks(-4.0, N0, south, ['apron', 'cleaver', 'apron']);
  pic('clock', 13.7, 1.7, N0, south, 0.6, 0); pic('washHands', 6.0, 1.6, N0, south); pic('cheese', X1, 1.6, -18.0, west); hooks(X1, -28.6, west, ['apron', 'rope', 'apron']);
  // the loading dock
  pic('caution', X0, 1.7, 20.0, east, 0.9); pic('missing', X1, 1.5, 24.4, west, 0.65, 0.05); pic('clock', 0.3, 2.1, S1, north, 0.6, 0); hooks(X0, 24.6, east, ['rope', 'lantern', 'rope']);
  if (D.fitsWall(X1, 0.9, 21.4, west, 1.7, 1.7)) D.locker(X1, 21.4, west, 4);
  if (D.fitsWall(X0, 0.9, -15.9, east, 1.3, 1.7)) D.locker(X0, -15.9, east, 3);
  if (D.fitsWall(18.6, 0.6, S1, north, 0.9, 1.1)) D.gas(18.6, S1, north, ['green', 'steel', 'red']);
  if (D.fitsWall(18.2, 0.6, N0, south, 0.9, 1.1)) D.gas(18.2, N0, south, ['red', 'steel']);
  for (const [x, z, load] of [[-20.2, 17.6, 5], [8.8, 24.6, 0], [18.9, -23.6, 6], [-19.8, -25.0, 4]]) if (D.fits(x, z, 0.55)) D.pallet(x, z, 0, load);
  for (const [x, z, c, full, mop] of [[-8.4, -13.5, 'steel', 'wine', true], [6.2, 13.5, 'yellow', null, true], [-20.5, 3.6, 'steel', 'wine', false], [20.4, -10.6, 'steel', 'wine', false], [2.0, -30.4, 'steel', null, true], [-1.0, -30.5, 'steel', 'wine', false], [11.2, 14.9, 'yellow', null, true]]) if (D.fits(x, z, 0.2)) D.bucket(x, z, c, full, mop);
  for (const [x, z, c] of [[-20.5, 12.9, 'yellow'], [20.45, 11.6, 'yellow'], [-20.5, -30.0, 'teal']]) if (D.fits(x, z, 0.33)) D.barrel(x, z, 0, c, c === 'yellow' ? 'black' : null);
}
