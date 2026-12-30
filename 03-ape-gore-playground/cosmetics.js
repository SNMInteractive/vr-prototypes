// ---------- Cosmetics: things your ape wears (assets/cosmetics.glb, assets/cosmetics-more.glb) ----------
// The top hat, the blue glasses and the DEV badge are Shady's own models, made with Tripo, fitted by
// tools/blender/build_cosmetics.py. The cleaver, bone crown, bone mask, eye patch, pack and cape are modelled from
// scratch by tools/blender/build_more_cosmetics.py, which measures the player ape: run it again if the ape changes.
// Every piece is stored in the ape's head frame (origin between the eyes, the face looks down -z): what goes on the
// head goes straight into the head group, the rest rides on the chest bone. The lobby's cosmetics store
// (lobby/store.js) has all of them, free for now, but the DEV badge (devs only, once player IDs exist).
// You wear one thing on the head, one on the face and one on the back (oneEach). The URL still works as a shortcut:
// ?wear=crown,mask,cape (or all / none); the choice is kept.
// Other players see it: the pose message carries it as a bit mask (cos).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// shop: where the store shows it ('head', 'face' or 'back') and its colour there (none: not in the store).
// A new piece = an entry here and its node in one of the FILES: it takes the next free stand of its section (the first
// one of a section gets the middle). line: what its card says; bust: it is
// shown on a wooden head, as it hangs on straps or needs a skull to be in.
export const COSMETICS = [
  { id: 'hat', bit: 1, node: 'COS_TopHat', mount: 'head', name: 'Top hat', shop: { section: 'head', color: 0xd8a040, line: 'by Shady' } },
  { id: 'glasses', bit: 2, node: 'COS_Glasses', mount: 'head', name: 'Blue glasses', shop: { section: 'face', color: 0x3a8ae0, line: 'by Shady' } },
  { id: 'badge', bit: 4, node: 'COS_DevBadge', mount: 'chest', name: 'DEV badge', dev: true },   // devs only, once player IDs exist
  { id: 'crown', bit: 8, node: 'COS_BoneCrown', mount: 'head', name: 'Bone crown', shop: { section: 'head', color: 0xe0cfa0, line: 'king of the pile', bust: true } },
  { id: 'cleaver', bit: 16, node: 'COS_Cleaver', mount: 'head', name: 'Bad haircut', shop: { section: 'head', color: 0xb02020, line: "don't pull it out", bust: true } },
  { id: 'mask', bit: 32, node: 'COS_BoneMask', mount: 'head', name: 'Bone mask', shop: { section: 'face', color: 0xe0cfa0, line: 'used to be a face', bust: true } },
  { id: 'patch', bit: 64, node: 'COS_EyePatch', mount: 'head', name: 'Eye patch', shop: { section: 'face', color: 0xb02020, line: 'lost a bet', bust: true } },
  { id: 'pack', bit: 128, node: 'COS_Pack', mount: 'chest', name: 'Old pack', shop: { section: 'back', color: 0x8a9a50, line: 'bone not included' } },
  { id: 'cape', bit: 256, node: 'COS_Cape', mount: 'chest', name: 'Torn cape', shop: { section: 'back', color: 0xa02028, line: 'swings when you do' } },
];
const FILES = ['assets/cosmetics.glb', 'assets/cosmetics-more.glb'];

// one thing per place (head, face, back): of two in the same place only the first one stays
export function oneEach(mask) {
  const taken = new Set();
  let m = 0;
  for (const c of COSMETICS) if (mask & c.bit) { const s = c.shop?.section ?? c.id; if (!taken.has(s)) { taken.add(s); m |= c.bit; } }
  return m;
}
// put a piece on, in place of what was there, or take it off if you wear it
export function swap(mask, bit) {
  if (mask & bit) return mask & ~bit;
  const place = COSMETICS.find((c) => c.bit === bit)?.shop?.section;
  for (const c of COSMETICS) if (place && c.shop?.section === place) mask &= ~c.bit;
  return mask | bit;
}
export const ALL_COSMETICS = oneEach(COSMETICS.reduce((m, c) => m | c.bit, 0));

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
  return oneEach(mask) || (words.includes('none') ? 0 : null);
}

// The pieces were made to fit the ape before this one (Dec 30: assets/LICENSE-player.md). Here they are fitted to the
// new one: s its size, about the point between the eyes, and p how far it moves (head frame, m).
const FIT = { hat: { s: 0.95, p: [0, -0.045, 0] }, glasses: { s: 0.86, p: [0, 0, 0.004] }, badge: { s: 0.8, p: [0.005, -0.04, -0.047] } };

let kit = null;
export function loadCosmetics() {
  kit ??= Promise.all(FILES.map((f) => new GLTFLoader().loadAsync(new URL(f, import.meta.url).href).catch((e) => { console.warn(f, 'did not load', e); return null; }))).then((files) => {
    if (!files.some(Boolean)) { kit = null; return null; }
    const nodes = {};
    for (const c of COSMETICS) {
      const o = files.map((g) => g?.scene.getObjectByName(c.node)).find(Boolean);
      if (!o) continue;
      const F = FIT[c.id];
      if (F) { o.position.multiplyScalar(F.s).add(new THREE.Vector3(...F.p)); o.scale.multiplyScalar(F.s); }
      o.updateMatrix();
      o.traverse((m) => { if (m.isMesh) { m.castShadow = false; m.frustumCulled = false; } });
      nodes[c.id] = o;
    }
    return nodes;
  });
  return kit;
}

// The cape's cloth hangs from its collar (its origin is the back of the neck) and swings like a flap: out behind you when
// you go forward or fall, to the side when you turn. Worked out when it is drawn, once a picture, so an ape nobody
// sees costs nothing and both eyes get the same.
const _at = new THREE.Vector3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _r = new THREE.Matrix4();
function swing(cloth) {
  const hang = cloth.position.clone(), was = new THREE.Vector3(), S = cloth.userData.swing = { back: 0, side: 0, vb: 0, vs: 0 };
  let last = 0, pic = -1;
  cloth.matrixAutoUpdate = false;
  cloth.onBeforeRender = (renderer) => {
    const now = performance.now(), f = renderer.info.render.frame, ms = now - last;
    if (f === pic || ms < 4) return;   // (the other eye, or a mirror just before)
    pic = f; last = now;
    const up = cloth.parent.matrixWorld;
    _at.copy(hang).applyMatrix4(up);
    const far = ms > 250 || _at.distanceToSquared(was) > 1;   // (first seen, or moved by the game: no wind)
    const dt = Math.min(ms, 50) / 1000;
    _v.subVectors(_at, was).divideScalar(Math.max(ms, 1) / 1000); was.copy(_at);
    if (far) _v.set(0, 0, 0);
    _v.applyQuaternion(_q.setFromRotationMatrix(_r.extractRotation(up)).invert());   // as the back feels it: -z is forward
    const breeze = 0.03 * Math.sin(now * 0.0017 + hang.x + _at.x) + 0.03;
    const back = Math.min(1.25, breeze + Math.max(0, -_v.z) * 0.2 + Math.max(0, -_v.y) * 0.22 + Math.abs(_v.x) * 0.06), side = THREE.MathUtils.clamp(-_v.x * 0.14, -0.4, 0.4);
    for (let left = dt; left > 1e-5; left -= 0.012) {   // a soft spring, in small steps
      const h = Math.min(left, 0.012);
      S.vb += ((back - S.back) * 70 - S.vb * 9) * h; S.back += S.vb * h;
      S.vs += ((side - S.side) * 70 - S.vs * 9) * h; S.side += S.vs * h;
      if (S.back < 0) { S.back = 0; S.vb = Math.abs(S.vb) * 0.2; }   // (your back is in the way)
    }
    cloth.matrix.compose(hang, _q.setFromEuler(_e.set(-S.back, 0, S.side)), cloth.scale);
    cloth.matrixWorld.multiplyMatrices(up, cloth.matrix);
  };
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
      api.mask = mask = oneEach(mask);   // (theirs comes over the net)
      const nodes = await loadCosmetics();
      if (!nodes || api.mask !== mask) return;   // (another set came in while it loaded)
      for (const c of COSMETICS) {
        const on = !!(mask & c.bit);
        if (on && !worn[c.id] && nodes[c.id]) {
          const o = nodes[c.id].clone();
          o.matrixAutoUpdate = false;
          if (c.mount === 'chest') { o.matrix.multiplyMatrices(inChest, nodes[c.id].matrix); chestBone.add(o); }
          else { o.matrix.copy(nodes[c.id].matrix); headG.add(o); if (headLayer != null) o.traverse((m) => m.layers.set(headLayer)); }
          const cloth = o.getObjectByName(`${c.node}_cloth`);
          if (cloth) swing(cloth);
          worn[c.id] = o;
        }
        if (!on && worn[c.id]) { worn[c.id].removeFromParent(); delete worn[c.id]; }   // (taken off, not hidden: the head's
        // children are shown and hidden as a whole elsewhere)
      }
    },
  };
  return api;
}
