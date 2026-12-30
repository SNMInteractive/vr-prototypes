// ---------- Cosmetics: things your ape wears (assets/cosmetics.glb) ----------
// Shady's own models, made with Tripo: a black top hat, round blue glasses and the DEV badge. Fitted to the
// player ape by tools/blender/build_cosmetics.py: every piece is stored in the ape's head frame (origin
// between the eyes, the face looks down -z), so the hat and glasses go straight into the head group and the
// badge rides on the chest bone. The lobby's cosmetics store (lobby/store.js) sells the hat and glasses (free
// for now); the DEV badge is not in the store (devs only, once player IDs exist). The URL still works as a
// shortcut: ?wear=hat,glasses,badge (or all / none); the choice is kept.
// Other players see it: the pose message carries it as a bit mask (cos).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// shop: where the store shows it ('head', 'face' or 'back') and its colour there (none: not in the store).
// A new piece = an entry here and its node in cosmetics.glb: it takes the next free stand of its section.
export const COSMETICS = [
  { id: 'hat', bit: 1, node: 'COS_TopHat', mount: 'head', name: 'Top hat', shop: { section: 'head', color: 0xd8a040 } },
  { id: 'glasses', bit: 2, node: 'COS_Glasses', mount: 'head', name: 'Blue glasses', shop: { section: 'face', color: 0x3a8ae0 } },
  { id: 'badge', bit: 4, node: 'COS_DevBadge', mount: 'chest', name: 'DEV badge', dev: true },   // devs only, once player IDs exist
];
export const ALL_COSMETICS = COSMETICS.reduce((m, c) => m | c.bit, 0);

// 'hat,glasses' / 'all' / 'none' -> bit mask (null: nothing understood)
export function parseWear(text) {
  if (text == null) return null;
  const words = String(text).toLowerCase().split(/[\s,+]+/).filter(Boolean);
  if (words.includes('all')) return ALL_COSMETICS;
  let mask = 0;
  for (const w of words) {
    const c = COSMETICS.find((c) => c.id === w || c.id === w.replace(/s$/, '') || c.node.toLowerCase() === w);
    if (c) mask |= c.bit;
  }
  return mask || (words.includes('none') ? 0 : null);
}

// The pieces were made to fit the ape before this one (Dec 30: assets/LICENSE-player.md). Here they are fitted to the
// new one: s its size, about the point between the eyes, and p how far it moves (head frame, m).
const FIT = { hat: { s: 0.95, p: [0, -0.045, 0] }, glasses: { s: 0.86, p: [0, 0, 0.004] }, badge: { s: 0.8, p: [0.005, -0.04, -0.047] } };

let kit = null;
export function loadCosmetics() {
  kit ??= new GLTFLoader().loadAsync(new URL('assets/cosmetics.glb', import.meta.url).href).then((gltf) => {
    const nodes = {};
    for (const c of COSMETICS) {
      const o = gltf.scene.getObjectByName(c.node);
      if (!o) continue;
      const F = FIT[c.id];
      if (F) { o.position.multiplyScalar(F.s).add(new THREE.Vector3(...F.p)); o.scale.multiplyScalar(F.s); }
      o.updateMatrix();
      o.traverse((m) => { if (m.isMesh) { m.castShadow = false; m.frustumCulled = false; } });
      nodes[c.id] = o;
    }
    return nodes;
  }).catch((e) => { console.warn('cosmetics did not load', e); kit = null; return null; });
  return kit;
}

// Dress one ape. headG: its head group (head frame); chestBone + chestRel: the chest bone and its rest pose
// in the head frame (as buildPlayerApe / remote-apes build them); headLayer: a layer for the head pieces
// (your own head is drawn only in the mirror). Returns { set(mask), mask }.
export function dressApe({ headG, chestBone, chestRel, headLayer = null }) {
  const worn = {};
  const inChest = new THREE.Matrix4().copy(chestRel).invert();
  const api = {
    mask: 0,
    async set(mask) {
      api.mask = mask;
      const nodes = await loadCosmetics();
      if (!nodes || api.mask !== mask) return;   // (another set came in while it loaded)
      for (const c of COSMETICS) {
        const on = !!(mask & c.bit);
        if (on && !worn[c.id] && nodes[c.id]) {
          const o = nodes[c.id].clone();
          o.matrixAutoUpdate = false;
          if (c.mount === 'chest') { o.matrix.multiplyMatrices(inChest, nodes[c.id].matrix); chestBone.add(o); }
          else { o.matrix.copy(nodes[c.id].matrix); headG.add(o); if (headLayer != null) o.traverse((m) => m.layers.set(headLayer)); }
          worn[c.id] = o;
        }
        if (!on && worn[c.id]) { worn[c.id].removeFromParent(); delete worn[c.id]; }   // (taken off, not hidden: the head's
        // children are shown and hidden as a whole elsewhere)
      }
    },
  };
  return api;
}
