// Your own shelf in the lobby: a skull for every monster you have beaten (../trophies.js), and a card that says how many.
// A place you haven't filled yet has only a card with what to do for it.
import * as THREE from 'three';
import { MONSTERS } from '../baboon/monsters.js';
import { skullGeometry } from '../look/skulls.js';
import { MARKER } from '../look/handmade.js';

// x, y, z: the middle of the shelf board's back edge, on a wall that faces +x
export function buildTrophies(G, { surface, sign, place, MAT, x, y, z, yaw }) {
  const T = G.trophies, bone = surface.mat(0xffffff, null, { shine: 0.35, hard: 26, bump: 0.35, grain: 2.6, grainAmt: 0.35, stain: 0.25, foot: 0 }, { vertexColors: true });
  const stands = MONSTERS.map((m, i) => {
    const dz = (i - (MONSTERS.length - 1) / 2) * 0.54;
    const block = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.035, 0.27).translate(0, 0.0175, 0), MAT.dark ?? MAT.wood);
    place(block, x + 0.135, y + 0.001, z - dz, 0);
    const skull = new THREE.Mesh(skullGeometry(m.nr), bone);
    skull.scale.setScalar(1.5);
    place(skull, x + 0.115, y + 0.036, z - dz, yaw + (i ? -0.55 : 0.5));
    const card = sign([{ text: ' ', size: 40 }], 0.42, 0.2, { style: 'card', px: 512, tilt: 2, seed: 60 + i });
    place(card, x + 0.02, y - 0.37, z - dz, yaw);
    return { m, skull, card };
  });
  function draw() {
    for (const { m, skull, card } of stands) {
      const n = T.counts[m.nr];
      skull.visible = n > 0;
      card.redraw(n ? [{ text: m.name, size: 36, font: MARKER, color: '#5a1812' }, { text: `x ${n}`, size: 40, font: MARKER, color: '#2a1c12' }] : [{ text: `${m.name}: none yet`, size: 30, font: MARKER, color: '#5a1812' }, { text: 'outlive it, or kill it', size: 25, font: MARKER, color: '#2a1c12' }]);
    }
  }
  draw();
  T.onChange(draw);
  return { stands, draw };
}
