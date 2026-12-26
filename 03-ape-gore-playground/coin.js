// ---------- The game's coin (assets/coin.glb) ----------
// Shady's coin design (Dec 13: a gold coin with a green $), detailed by tools/coin/build.html in the game's
// style: a raised rim with a bevel and a ring of beads, a recessed deeper-gold field with a thin groove,
// a milled edge (110 ridges), his $ raised on both faces and four little stars. Radius 1, faces +z / -z.
// You earn coins on Bonegrin's maps and spend them on monsters (wallet.js); cosmetics are still free.
import * as THREE from 'three';
import { PAINT } from './look/handmade.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

let kit = null;
// the coin as a Group (radius 1): clone it per use
export function loadCoin() {
  kit ??= new GLTFLoader().loadAsync(new URL('assets/coin.glb', import.meta.url).href).then((gltf) => {
    const coin = gltf.scene.getObjectByName('Coin') ?? gltf.scene;
    coin.traverse((m) => { if (m.isMesh) m.castShadow = false; });
    return coin;
  }).catch((e) => { console.warn('coin did not load', e); kit = null; return null; });
  return kit;
}
// a coin a given radius (m), facing +z
export async function makeCoin(radius) {
  const c = await loadCoin();
  if (!c) return null;
  const o = c.clone();
  o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.setScalar(radius);
  return o;
}
// the coin drawn flat on a canvas (signs, price cards): centre x, y, radius r
export function drawCoinIcon(x, cx, cy, r) {
  x.save();
  const g = x.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r);
  g.addColorStop(0, '#ffe58a'); g.addColorStop(0.6, '#e8b23a'); g.addColorStop(1, '#a8741c');
  x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
  x.strokeStyle = '#7a5210'; x.lineWidth = Math.max(1, r * 0.08); x.stroke();
  x.fillStyle = '#c8901e'; x.beginPath(); x.arc(cx, cy, r * 0.74, 0, Math.PI * 2); x.fill();   // the field
  x.fillStyle = '#ffe08a';   // beads on the rim
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; x.beginPath(); x.arc(cx + Math.cos(a) * r * 0.87, cy + Math.sin(a) * r * 0.87, Math.max(0.8, r * 0.05), 0, Math.PI * 2); x.fill(); }
  x.fillStyle = '#2fd14a'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `${Math.round(r * 1.35)}px ${PAINT}`; x.fillText('$', cx, cy + r * 0.06);
  x.restore();
}
