// What Bonegrin mode's maps have in common (lair.js, Bonegrin's woods; crypt.js, the Sunken Crypt): boulders, Shady's
// skull piles and statues with colliders fitted to them, the ring round the safe zone.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// a boulder that fills a unit box: worn round at the corners, a little uneven, its faces still where the collider's are
export function boulder(seed) {
  const g = new THREE.BoxGeometry(1, 1, 1, 5, 5, 5), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 / Math.pow((2 * Math.abs(v.x)) ** 7 + (2 * Math.abs(v.y)) ** 7 + (2 * Math.abs(v.z)) ** 7, 1 / 7), n = Math.sin(v.x * 7 + seed) * Math.sin(v.y * 8 + seed * 2.3) * Math.sin(v.z * 7.5 + seed * 1.7);
    v.multiplyScalar(Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) * 2 * k * (0.985 + 0.05 * n));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.deleteAttribute('normal');
  const w = mergeVertices(g.deleteAttribute('uv'), 1e-4); w.computeVertexNormals();   // (smooth over the box's edges)
  w.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(w.attributes.position.count * 2), 2));
  return w;
}

const glbs = new Map();   // each model file is read once
const loadGlb = (url) => { if (!glbs.has(url)) glbs.set(url, new GLTFLoader().loadAsync(url)); return glbs.get(url); };
function twoLods(group, near, far, mat, dist, { x, y = 0, z, s, yaw }) {
  const lod = new THREE.LOD();
  lod.addLevel(new THREE.Mesh(near.geometry, mat), 0);
  lod.addLevel(new THREE.Mesh(far.geometry, mat), dist);
  lod.addLevel(new THREE.Object3D(), 36);   // (past the fog)
  lod.position.set(x, y, z);
  lod.rotation.y = yaw;
  lod.scale.setScalar(s);
  group.add(lod);
}
// skull piles: [{ x, y, z, s, yaw }] into the group, lit like the map; how many
export function placePiles(surface, group, piles, url = 'assets/skull-pile.glb') {
  return loadGlb(url).then((gltf) => {
    const near = gltf.scene.getObjectByName('SkullPile'), far = gltf.scene.getObjectByName('SkullPile_far'), src = near.material;
    const mat = surface.dress(new THREE.MeshLambertMaterial({ map: src.map, normalMap: src.normalMap }), { foot: 0, shine: 0.25 });
    for (const p of piles) twoLods(group, near, far, mat, 11, p);
    return piles.length;
  }).catch((e) => { console.warn('skull piles failed to load', e); return 0; });
}
// statues: [{ x, y, z, s, yaw, cols }], cols: their colliders until the model is in.
// Shady, Dec 13: "make the collision for the statues fit on them, not bigger than them". The two boxes were sized for
// the whole statue and, turned, their world-aligned bounds grew up to twice as big (you stopped half a metre off it).
// Now boxes are fitted to the model as it stands.
export function placeStatues(surface, group, colliders, statues, url = 'assets/statue.glb') {
  return loadGlb(url).then((gltf) => {
    const near = gltf.scene.getObjectByName('Statue'), far = gltf.scene.getObjectByName('Statue_far');
    const mat = surface.dress(new THREE.MeshLambertMaterial({ vertexColors: true }), { shine: 0.3, bump: 0.5, grain: 1.3, foot: 0.7 });
    for (const p of statues) {
      for (const c of p.cols) { const i = colliders.indexOf(c); if (i >= 0) colliders.splice(i, 1); }
      p.cols = fitStatueBoxes(near.geometry, p);
      colliders.push(...p.cols);
      twoLods(group, near, far, mat, 12, p);
    }
    return statues.length;
  }).catch((e) => { console.warn('statues failed to load', e); return 0; });
}
// the safe zone's glowing ring on the ground and the faint wall over it
export function safeRing(group, SAFE) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(SAFE.r - 0.08, SAFE.r, 64), new THREE.MeshBasicMaterial({ color: 0x5cff9a, transparent: true, opacity: 0.75, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(SAFE.x, 0.02, SAFE.z);
  group.add(ring);
  const wallTex = (() => {   // fades out upwards
    const c = document.createElement('canvas'); c.width = 4; c.height = 64;
    const g = c.getContext('2d'), gr = g.createLinearGradient(0, 64, 0, 0);
    gr.addColorStop(0, 'rgba(92,255,154,0.35)'); gr.addColorStop(1, 'rgba(92,255,154,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(SAFE.r, SAFE.r, 1.2, 64, 1, true), new THREE.MeshBasicMaterial({ map: wallTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));   // (single pass: three.js draws a see-through two-sided material twice and rebuilt its shader key both times, every frame)
  wall.position.set(SAFE.x, 0.6, SAFE.z);
  group.add(wall);
}
// Statue colliders fitted to the model: horizontal layers, each layer's footprint (filled in) covered by a few
// rectangles on a grid, rectangles that match the layer below merged up.
function fitStatueBoxes(geo, { x, z, s, yaw, y = 0 }, { cell = 0.15, layer = 0.4, fill = 0.8 } = {}) {
  const pos = geo.attributes.position.array, idx = geo.index ? geo.index.array : Array.from({ length: pos.length / 3 }, (_, i) => i);
  const c = Math.cos(yaw), sn = Math.sin(yaw);
  const P = [];
  const put = (px, py, pz) => P.push(x + (px * c + pz * sn) * s, py * s, z + (-px * sn + pz * c) * s);
  const W = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, d = idx[t + 2] * 3;
    for (const [u, v, w] of W) put(pos[a] * u + pos[b] * v + pos[d] * w, pos[a + 1] * u + pos[b + 1] * v + pos[d + 1] * w, pos[a + 2] * u + pos[b + 2] * v + pos[d + 2] * w);
  }
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, top = 0;
  for (let i = 0; i < P.length; i += 3) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); top = Math.max(top, P[i + 1]); }
  const ox = x0 - cell, oz = z0 - cell, NX = Math.ceil((x1 - ox) / cell) + 2, NZ = Math.ceil((z1 - oz) / cell) + 2;
  const NL = Math.max(1, Math.round(top / layer)), LH = top / NL;
  const out = [];
  let prev = [];
  for (let L = 0; L < NL; L++) {
    const yA = L * LH, yB = (L + 1) * LH;
    const g = new Uint8Array(NX * NZ);
    const lo = new Float32Array(NX * NZ * 2).fill(Infinity), hi = new Float32Array(NX * NZ * 2).fill(-Infinity);
    for (let i = 0; i < P.length; i += 3) {
      if (P[i + 1] < yA - 0.02 || P[i + 1] > yB + 0.02) continue;
      const a = Math.floor((P[i] - ox) / cell), b = Math.floor((P[i + 2] - oz) / cell), q = b * NX + a;
      g[q] = 1;
      lo[q * 2] = Math.min(lo[q * 2], P[i]); hi[q * 2] = Math.max(hi[q * 2], P[i]);
      lo[q * 2 + 1] = Math.min(lo[q * 2 + 1], P[i + 2]); hi[q * 2 + 1] = Math.max(hi[q * 2 + 1], P[i + 2]);
    }
    // inside the outline counts as solid: flood the outside
    const st = [0]; g[0] = 2;
    while (st.length) { const q = st.pop(), a = q % NX, b = (q / NX) | 0;
      for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = a + da, v = b + db; if (u < 0 || v < 0 || u >= NX || v >= NZ) continue; const r = v * NX + u; if (!g[r]) { g[r] = 2; st.push(r); } } }
    const solid = (a, b) => g[b * NX + a] !== 2;
    const used = new Uint8Array(NX * NZ), rects = [];
    const frac = (a0, b0, a1, b1) => { let n = 0, f = 0; for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) { n++; if (solid(a, b) && !used[b * NX + a]) f++; } return f / n; };
    for (let b = 0; b < NZ; b++) for (let a = 0; a < NX; a++) {
      if (!solid(a, b) || used[b * NX + a]) continue;
      let a1 = a, b1 = b, grew = true;
      while (grew) {
        grew = false;
        if (a1 + 1 < NX && frac(a, b, a1 + 1, b1) >= fill && frac(a1 + 1, b, a1 + 1, b1) >= 0.5) { a1++; grew = true; }
        if (b1 + 1 < NZ && frac(a, b, a1, b1 + 1) >= fill && frac(a, b1 + 1, a1, b1 + 1) >= 0.5) { b1++; grew = true; }
      }
      let ax0 = Infinity, ax1 = -Infinity, az0 = Infinity, az1 = -Infinity, inner = false;
      for (let v = b; v <= b1; v++) for (let u = a; u <= a1; u++) {
        const q = v * NX + u; if (!solid(u, v)) continue; used[q] = 1;
        if (g[q] === 1) { ax0 = Math.min(ax0, lo[q * 2]); ax1 = Math.max(ax1, hi[q * 2]); az0 = Math.min(az0, lo[q * 2 + 1]); az1 = Math.max(az1, hi[q * 2 + 1]); } else inner = true;
      }
      // tight to the surface points it holds (cells only inside the outline keep their own edges)
      const cx0 = ox + a * cell, cx1 = ox + (a1 + 1) * cell, cz0 = oz + b * cell, cz1 = oz + (b1 + 1) * cell;
      const r = inner || ax0 > ax1 ? [Math.min(cx0 + cell * 0.5, ax0 === Infinity ? cx0 : ax0), Math.max(cx1 - cell * 0.5, ax1 === -Infinity ? cx1 : ax1), Math.min(cz0 + cell * 0.5, az0 === Infinity ? cz0 : az0), Math.max(cz1 - cell * 0.5, az1 === -Infinity ? cz1 : az1)] : [ax0, ax1, az0, az1];
      if (r[1] - r[0] < 0.04 || r[3] - r[2] < 0.04) continue;   // a sliver: skip
      rects.push(r);
    }
    // a rectangle (nearly) the same as one in the layer below makes that box taller
    const now = [];
    for (const r of rects) {
      const m = prev.find((B) => !B.took && Math.abs(B.min[0] - r[0]) < cell * 0.7 && Math.abs(B.max[0] - r[1]) < cell * 0.7 && Math.abs(B.min[2] - r[2]) < cell * 0.7 && Math.abs(B.max[2] - r[3]) < cell * 0.7);
      if (m) { m.took = true; m.max[1] = yB; m.min[0] = Math.min(m.min[0], r[0]); m.max[0] = Math.max(m.max[0], r[1]); m.min[2] = Math.min(m.min[2], r[2]); m.max[2] = Math.max(m.max[2], r[3]); now.push(m); }
      else { const B = { min: [r[0], yA, r[2]], max: [r[1], yB, r[3]] }; out.push(B); now.push(B); }
    }
    for (const B of now) B.took = false;
    prev = now;
  }
  return out.map(({ min: a, max: b }) => ({ min: new THREE.Vector3(a[0], a[1] + y, a[2]), max: new THREE.Vector3(b[0], b[1] + y, b[2]) }));
}
