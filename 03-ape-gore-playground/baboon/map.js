// The baboon map: a dead forest at night, walled in by cliffs. Bare trees with branches to climb, broken
// walls, a shack with a flat roof, a watch tower, crates and rocks. It is dark on purpose: a dim lamp
// at the spawn clearing (with the wheel, the score board and the way back), a red lamp in the baboon's
// den at the far end, moonlight to see by, fog that hides what is far off. A flashlight (A) helps.
// Every collider is an axis-aligned box like the playground's, and the layout comes from a fixed seed,
// so every player gets the same map.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createSurface } from '../look/surface.js';
import { TEX, seeded, bloodPicture } from '../look/textures.js';
import { createAir, createNight } from '../look/fx.js';
import { uvWorld } from '../lobby/lobby.js';

export const MAP_SIZE = 60;   // m, inside the cliffs

const MOON = [-60, 90, 30];   // where the moonlight comes from (far off, so its shadows all fall one way)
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

// ---------- what this map and the crypt (crypt.js) both have ----------
const glbs = new Map();   // each model file is read once
const loadGlb = (url) => { if (!glbs.has(url)) glbs.set(url, new GLTFLoader().loadAsync(url)); return glbs.get(url); };
function twoLods(group, near, far, mat, dist, { x, y = 0, z, s, yaw }) {
  const lod = new THREE.LOD();
  lod.addLevel(new THREE.Mesh(near.geometry, mat), 0);
  lod.addLevel(new THREE.Mesh(far.geometry, mat), dist);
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

export function buildBaboonMap(scene) {
  const group = new THREE.Group();
  group.name = 'BaboonMap';
  group.visible = false;
  scene.add(group);
  const colliders = [];
  const rand = seeded(20261211);
  const half = MAP_SIZE / 2;
  const surface = createSurface({ box: [-half - 3, -0.8, -half - 3, half + 3, 10.4, half + 3], cell: 0.5, sun: 2, wide: true, foot: { color: 0x1c1712, height: 0.7, amount: 0.85 } });
  const mat = surface.mat;
  const MAT = {
    mud: mat(0x9c8e82, TEX.mud(), { shine: 0.5, hard: 30, stain: 0.6, grain: 0.6, grainAmt: 0.3, foot: 0, wet: 1, late: 2 }),
    rock: mat(0x74747a, TEX.cliff(), { shine: 0.35, hard: 16, stain: 0.6, late: 1 }),
    bark: mat(0x7a6858, TEX.bark(), { stain: 0.3 }), wood: mat(0x84705c, TEX.planks(), { stain: 0.6, top: 0.3 }), stone: mat(0x7c7870, TEX.stone(), { shine: 0.25, stain: 0.7, top: 0.4 }),
    metal: mat(0x3a3a3e, null, { shine: 0.7, hard: 24, bump: 0.25, grain: 2.2, stain: 0.6 }),
    bone: mat(0xcfc6b0, null, { bump: 0.3, grain: 2.2, foot: 0.4 }),
    blood: mat(0xb09090, null, { shine: 0.75, hard: 50, bump: 0.5, grain: 1.7, foot: 0 }, { map: bloodPicture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  };
  const TILE = new Map([[MAT.mud, 5], [MAT.rock, 4], [MAT.wood, 1.2], [MAT.stone, 2], [MAT.bark, 0.8]]);   // metres to a repeat
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  // a box that you can stand on and push off (collide), or just look at
  let rocks = 0;
  function box(cx, cy, cz, sx, sy, sz, mat, collide = true) {
    const m = new THREE.Mesh(mat === MAT.rock && sx < 5 && sz < 5 ? boulder(rocks++) : unitBox, mat);
    m.position.set(cx, cy, cz);
    m.scale.set(sx, sy, sz);
    group.add(m);
    if (collide) colliders.push({ min: new THREE.Vector3(cx - sx / 2, cy - sy / 2, cz - sz / 2), max: new THREE.Vector3(cx + sx / 2, cy + sy / 2, cz + sz / 2) });
    return m;
  }

  const SPAWN = new THREE.Vector3(0, 0, 22), DEN = new THREE.Vector3(0, 0, -24);
  // ground and cliffs
  box(0, -0.5, 0, MAP_SIZE + 10, 1, MAP_SIZE + 10, MAT.mud);
  for (const [x, z, sx, sz] of [[0, -half - 1, MAP_SIZE + 4, 2], [0, half + 1, MAP_SIZE + 4, 2], [-half - 1, 0, 2, MAP_SIZE + 4], [half + 1, 0, 2, MAP_SIZE + 4]]) {
    box(x, 5, z, sx, 10, sz, MAT.rock);
    for (let i = 0; i < 10; i++) {   // boulders along the foot of the cliffs
      const t = (i + rand()) / 10 - 0.5, along = sx > sz;
      const s = 1.2 + rand() * 1.8;
      box(along ? t * MAP_SIZE : x - Math.sign(x) * 1.2, s / 2 - 0.2, along ? z - Math.sign(z) * 1.2 : t * MAP_SIZE, s, s, s, MAT.rock);
    }
  }
  const clear = (x, z) => Math.hypot(x - SPAWN.x, z - SPAWN.z) > 7 && Math.hypot(x - DEN.x, z - DEN.z) > 6 && Math.abs(x) < half - 3 && Math.abs(z) < half - 3;
  const taken = [];
  const free = (x, z, r) => clear(x, z) && taken.every(([tx, tz, tr]) => Math.hypot(x - tx, z - tz) > r + tr);

  // buildings first, then trees and clutter around them
  // the shack: walls with a door on the +z side, a flat roof you can climb onto
  {
    const cx = 11, cz = -5, w = 6, d = 5, h = 2.6, t = 0.3;
    box(cx, h / 2, cz - d / 2, w, h, t, MAT.wood);
    box(cx - w / 2, h / 2, cz, t, h, d, MAT.wood);
    box(cx + w / 2, h / 2, cz, t, h, d, MAT.wood);
    box(cx - 1.9, h / 2, cz + d / 2, 2.2, h, t, MAT.wood);
    box(cx + 1.9, h / 2, cz + d / 2, 2.2, h, t, MAT.wood);
    box(cx, h - 0.35, cz + d / 2, 1.6, 0.7, t, MAT.wood);
    box(cx, h + 0.12, cz, w + 0.6, 0.24, d + 0.6, MAT.wood);
    box(cx + w / 2 + 0.6, 0.45, cz + 1, 1, 0.9, 1, MAT.wood);   // crates to climb up
    box(cx + w / 2 + 0.6, 1.25, cz - 0.2, 1, 0.7, 1, MAT.wood);
    taken.push([cx, cz, 5.5]);
  }
  // the watch tower: four posts, a deck at 3.2 m, blocks like steps up one side
  {
    const cx = -13, cz = 3;
    for (const [dx, dz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) box(cx + dx, 1.6, cz + dz, 0.3, 3.2, 0.3, MAT.wood);
    box(cx, 3.3, cz, 3.4, 0.25, 3.4, MAT.wood);
    for (let i = 0; i < 3; i++) box(cx + 1.4 - i * 1.1, 3.6, cz - 1.6, 0.9, 0.5, 0.15, MAT.wood, false);   // rail
    box(cx + 2.6, 0.5, cz, 1, 1, 1.2, MAT.stone);
    box(cx + 2.6, 1.3, cz - 1.3, 1, 0.6, 1.2, MAT.stone);
    box(cx + 2.6, 2.0, cz - 2.6, 1, 0.8, 1.2, MAT.stone);
    taken.push([cx, cz, 5]);
  }
  // broken walls of an old compound
  for (const [cx, cz, len, alongX, h] of [[-4, -8, 7, true, 2.4], [-8, -11, 5, false, 2.0], [4, 6, 6, true, 2.8], [17, 9, 8, false, 2.2],
    [-18, -14, 6, true, 2.6], [-20, 14, 7, false, 2.4], [6, -16, 5, false, 3.0], [21, -15, 6, true, 2.0]]) {
    // a gap in the middle so it's a ruin, not a wall
    const gap = 1.2 + rand() * 0.8, seg = (len - gap) / 2;
    for (const s of [-1, 1]) {
      const off = s * (gap / 2 + seg / 2), hh = h * (0.7 + rand() * 0.3);
      box(cx + (alongX ? off : 0), hh / 2, cz + (alongX ? 0 : off), alongX ? seg : 0.45, hh, alongX ? 0.45 : seg, MAT.stone);
    }
    taken.push([cx, cz, len / 2 + 1]);
  }
  // dead trees: a trunk, a few branches you can stand on, bare twigs on top
  const twigMat = MAT.bark, twigGeo = new THREE.CylinderGeometry(0.03, 0.07, 1, 5);
  const trunkGeo = new THREE.CylinderGeometry(0.2, 0.32, 1, 10), branchGeo = new THREE.CylinderGeometry(0.1, 0.145, 1, 8);
  for (let i = 0, tries = 0; i < 38 && tries < 2000; tries++) {
    const x = (rand() - 0.5) * (MAP_SIZE - 6), z = (rand() - 0.5) * (MAP_SIZE - 6);
    if (!free(x, z, 2.2)) continue;
    taken.push([x, z, 1.6]);
    i++;
    const h = 5 + rand() * 4;
    const trunk = new THREE.Mesh(trunkGeo, MAT.bark);
    trunk.position.set(x, h / 2, z);
    trunk.scale.set(1, h, 1);
    trunk.rotation.y = rand() * 6;
    group.add(trunk);
    colliders.push({ min: new THREE.Vector3(x - 0.24, 0, z - 0.24), max: new THREE.Vector3(x + 0.24, h, z + 0.24) });
    const nb = 2 + ((rand() * 2) | 0);
    for (let k = 0; k < nb; k++) {
      const y = 1.4 + k * 1.3 + rand() * 0.6, along = rand() < 0.5, s = rand() < 0.5 ? -1 : 1, len = 1.2 + rand() * 0.8;
      const bx = x + (along ? s * (len / 2 + 0.15) : 0), bz = z + (along ? 0 : s * (len / 2 + 0.15));
      const b = box(bx, y, bz, along ? len : 0.28, 0.22, along ? 0.28 : len, MAT.bark);   // (the box is what you stand on; you see a round branch, thinner at its end)
      b.geometry = branchGeo; b.scale.set(0.95, len + 0.16, 0.95);
      b.position[along ? 'x' : 'z'] -= s * 0.08; b.rotation.set(along ? 0 : s * Math.PI / 2, 0, along ? -s * Math.PI / 2 : 0);
    }
    for (let k = 0; k < 5; k++) {   // twigs: silhouette only
      const t = new THREE.Mesh(twigGeo, twigMat), l = 1 + rand() * 1.6;
      t.scale.set(1, l, 1);
      const a = rand() * Math.PI * 2, tilt = 0.5 + rand() * 0.6;
      t.position.set(x + Math.cos(a) * Math.sin(tilt) * l / 2, h - 0.3 - rand() * 1.2 + Math.cos(tilt) * l / 2, z + Math.sin(a) * Math.sin(tilt) * l / 2);
      t.rotation.set(0, 0, 0);
      t.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt)));
      group.add(t);
    }
  }
  // crates and rocks to hide behind and jump off
  for (let i = 0, tries = 0; i < 22 && tries < 2000; tries++) {
    const x = (rand() - 0.5) * (MAP_SIZE - 8), z = (rand() - 0.5) * (MAP_SIZE - 8);
    if (!free(x, z, 1.4)) continue;
    taken.push([x, z, 1]);
    i++;
    const rock = rand() < 0.5, s = rock ? 0.9 + rand() * 1.3 : 0.8 + rand() * 0.5;
    box(x, s / 2, z, s * (rock ? 1.3 : 1), s, s, rock ? MAT.rock : MAT.wood);
    if (!rock && rand() < 0.5) box(x + 0.1, s + s * 0.4, z - 0.05, s * 0.8, s * 0.8, s * 0.8, MAT.wood);
  }
  // old bones and dried blood
  const boneGeo = new THREE.CylinderGeometry(0.025, 0.03, 0.4, 5), skullGeo = new THREE.SphereGeometry(0.09, 8, 6);
  const stainGeo = new THREE.CircleGeometry(1, 14);
  for (let i = 0; i < 40; i++) {
    const x = (rand() - 0.5) * (MAP_SIZE - 6), z = (rand() - 0.5) * (MAP_SIZE - 6);
    if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 4) continue;
    const st = new THREE.Mesh(stainGeo, MAT.blood);
    st.rotation.x = -Math.PI / 2;
    st.position.set(x, 0.004 + i * 0.0001, z);
    st.scale.set(0.4 + rand() * 0.9, 0.3 + rand() * 0.7, 1);
    group.add(st);
    for (let k = 0; k < 3; k++) {
      const b = new THREE.Mesh(k === 0 && rand() < 0.4 ? skullGeo : boneGeo, MAT.bone);
      b.position.set(x + (rand() - 0.5) * 0.8, 0.04, z + (rand() - 0.5) * 0.8);
      b.rotation.set(Math.PI / 2, rand() * 6, 0, 'YXZ');
      group.add(b);
    }
  }
  // skull piles (Shady's model, made with Tripo: assets/skull-pile.glb, 6 k triangles near, 2.5 k far).
  // Spots, sizes and colliders are fixed here so every client and the computer Bonegrin agree; the model
  // itself loads later (loadPiles). Own seed, so the rest of the layout stays where it was.
  const pileRand = seeded(1301), piles = [];
  function addPile(x, z, s) {
    const yaw = pileRand() * Math.PI * 2, w = 0.72 * s, h = Math.min(0.36 * s, 0.66);   // model: 1 x 0.87 m, 0.45 m tall at s = 1; under 0.7 m Bonegrin climbs over
    piles.push({ x, z, s, yaw });
    taken.push([x, z, 0.5 * s]);
    colliders.push({ min: new THREE.Vector3(x - w / 2, 0, z - w / 2), max: new THREE.Vector3(x + w / 2, h, z + w / 2) });
    const st = new THREE.Mesh(stainGeo, MAT.blood);
    st.rotation.x = -Math.PI / 2;
    st.position.set(x, 0.006 + piles.length * 0.0001, z);
    st.scale.set(0.75 * s, 0.6 * s, 1);
    group.add(st);
  }
  for (const a of [0.4, 0.75, 1.25, 1.6]) addPile(DEN.x + Math.sin(a * Math.PI) * 4.8, DEN.z - Math.cos(a * Math.PI) * 4.8, 1.5 + pileRand() * 0.4);
  for (let i = 0, tries = 0; i < 8 && tries < 2000; tries++) {
    const x = (pileRand() - 0.5) * (MAP_SIZE - 8), z = (pileRand() - 0.5) * (MAP_SIZE - 8), s = 1.3 + pileRand() * 0.6;
    if (!free(x, z, 0.6 * s + 0.6)) continue;
    addPile(x, z, s);
    i++;
  }
  let pilesLoading = null;
  const loadPiles = () => (pilesLoading ??= placePiles(surface, group, piles));
  // stone statues of a hunched skull-faced ape on a pedestal (Shady's model, made with Tripo, restyled to
  // flat stone, moss, bone and old blood: assets/statue.glb from tools/statue/shrink_statue.py, 10 k
  // triangles near, 2.5 k far). Like the piles: spots and colliders here, the model loads later
  // (loadStatues). Two guard the den facing out, one watches the spawn from past the safe zone, the rest
  // stand about the map. A fixed spot that's taken moves to the nearest free one.
  const statueRand = seeded(1307), statues = [];
  function addStatue(x, z, s, yaw) {
    // model, 1 m tall at s = 1, faces +z: pedestal, knees and fists fill 0.58 x 0.64 m up to 0.4 m, the
    // shoulders and head above are 0.42 m wide. Two boxes (turned to the yaw's bounds): you can climb it
    // and the computer Bonegrin can't see through it.
    const c = Math.abs(Math.cos(yaw)), sn = Math.abs(Math.sin(yaw));
    const ext = (w, d) => [(w * c + d * sn) / 2 * s, (w * sn + d * c) / 2 * s];
    const [px, pz] = ext(0.58, 0.64), [bx, bz] = ext(0.42, 0.62);
    // (until the model is in: loadStatues swaps these two for boxes fitted to its shape)
    const cols = [{ min: new THREE.Vector3(x - px, 0, z - pz), max: new THREE.Vector3(x + px, 0.4 * s, z + pz) },
      { min: new THREE.Vector3(x - bx, 0, z - bz), max: new THREE.Vector3(x + bx, 0.96 * s, z + bz) }];
    statues.push({ x, z, s, yaw, cols });
    taken.push([x, z, 0.5 * s]);
    colliders.push(...cols);
    const st = new THREE.Mesh(stainGeo, MAT.blood);
    st.rotation.x = -Math.PI / 2;
    st.position.set(x + Math.sin(yaw) * 0.3 * s, 0.006 + statues.length * 0.0001, z + Math.cos(yaw) * 0.3 * s);   // dripped off its teeth
    st.rotation.z = yaw;
    st.scale.set(0.24 * s, 0.32 * s, 1);
    group.add(st);
  }
  const isFree = (x, z, r) => taken.every(([tx, tz, tr]) => Math.hypot(x - tx, z - tz) > r + tr);
  function freeNear(x, z, r, mirror = false) {   // the spot, or the nearest free one within 4 m (mirror: its x-mirror too)
    for (let d = 0; d <= 4; d += 0.5) {
      for (let k = 0, n = Math.max(1, Math.round(d * 4)); k < n; k++) {
        const a = (k / n) * Math.PI * 2, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d;
        if (isFree(px, pz, r) && (!mirror || isFree(-px, pz, r))) return [px, pz];
      }
    }
    return null;
  }
  {
    const s = 2.7, p = freeNear(DEN.x + 5.4, DEN.z + 1.4, 0.5 * s + 0.3, true);   // the den's guards, between its skull piles, looking out toward the spawn
    if (p) for (const sx of [1, -1]) addStatue(DEN.x + (p[0] - DEN.x) * sx, p[1], s, sx * 0.35);
    const q = freeNear(-5.5, 12, 0.5 * s + 0.3);   // watches the spawn from the dark past the safe zone
    if (q) addStatue(q[0], q[1], 2.6, Math.atan2(SPAWN.x - q[0], SPAWN.z - q[1]));
  }
  for (let i = 0, tries = 0; i < 4 && tries < 2000; tries++) {
    const x = (statueRand() - 0.5) * (MAP_SIZE - 10), z = (statueRand() - 0.5) * (MAP_SIZE - 10), s = 2.2 + statueRand() * 0.6;
    const yaw = statueRand() * Math.PI * 2;
    if (!free(x, z, 0.55 * s + 0.8) || Math.hypot(x - SPAWN.x, z - SPAWN.z + 1) < 9) continue;   // keep the safe zone (r 5 round z - 1) clear
    addStatue(x, z, s, yaw);
    i++;
  }
  let statuesLoading = null;
  const loadStatues = () => (statuesLoading ??= placeStatues(surface, group, colliders, statues));

  for (let i = 0; i < 14; i++) {
    const a = Math.PI * 0.15 + (i / 13) * Math.PI * 1.7, r = 3.2;
    box(DEN.x + Math.sin(a) * r, 1.7, DEN.z - Math.cos(a) * r, 0.12, 3.4, 0.12, MAT.metal, false);
  }
  box(DEN.x, 3.45, DEN.z, 6.6, 0.15, 6.6, MAT.metal);
  // the spawn clearing: a lamp post
  box(0, 1.6, 18.6, 0.14, 3.2, 0.14, MAT.metal, false);
  box(0, 3.2, 18.9, 0.12, 0.12, 0.7, MAT.metal, false);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffc070 }));
  bulb.position.set(0, 3.1, 19.2);
  group.add(bulb);
  const denBulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2a10 }));
  denBulb.position.set(DEN.x, 3.2, DEN.z);
  group.add(denBulb);

  // the safe zone round the spawn (Shady: "make the place you spawn ... a safe zone"): the baboon can't come
  // in, can't grab or hit anyone inside. A glowing ring on the ground and a faint wall show where it ends.
  const SAFE = { x: SPAWN.x, z: SPAWN.z - 1, r: 5 };
  safeRing(group, SAFE);
  const inSafe = (x, z, pad = 0) => Math.hypot(x - SAFE.x, z - SAFE.z) < SAFE.r + pad;

  // lights: not added to the scene. index.html lends this map the lights the other maps use (the lamp and
  // the lobby's room lights) and sets them like these while you're here, so the number of lights, and so
  // every shader, stays the same on every map (a new light count rebuilt every shader: a long freeze).
  const lights = [];
  const spawnLamp = new THREE.PointLight(0xffa860, 16, 20, 1.4);
  spawnLamp.position.set(0, 3.0, 19.2);
  const denLamp = new THREE.PointLight(0xff2a10, 11, 15, 1.4);
  denLamp.position.set(DEN.x, 3.0, DEN.z);
  // moonlight: a point light high up with no falloff lights like a directional one (and needs no light type of its own)
  const moon = new THREE.PointLight(0x8a9acc, 2.1, 0, 0);   // enough moonlight to see the shapes round you (Shady: add light so you can see)
  moon.position.set(...MOON);
  lights.push(spawnLamp, denLamp, moon);

  // Frame rate (Shady, Dec 13): the map was ~570 separate meshes (boxes, trunks, twigs, bones, stains), one
  // draw call each, per eye. The ones that never move are merged into one mesh per material here.
  {
    const mats = new Set(Object.values(MAT)), byMat = new Map();
    for (const o of group.children.slice()) {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !mats.has(o.material)) continue;
      o.updateMatrix();
      const g = o.geometry.clone();
      g.applyMatrix4(o.matrix);
      const tile = TILE.get(o.material), uv = g.attributes.uv;   // textures run on in metres whatever the size of the piece
      if (tile && (o.geometry === unitBox || o.material === MAT.rock)) uvWorld(g, tile);
      else if (o.material === MAT.bark) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * o.scale.y / tile);
      if (!byMat.has(o.material)) byMat.set(o.material, []);
      byMat.get(o.material).push(g);
      group.remove(o);
    }
    for (const [mat, geos] of byMat) {
      const merged = new THREE.Mesh(mergeGeometries(geos), mat);
      merged.name = 'BaboonMap_static';
      merged.renderOrder = mat === MAT.blood ? 1 : mat.userData.late ?? 0;
      group.add(merged);
      for (const g of geos) g.dispose();
    }
  }

  surface.bakeVolume(colliders, lights.map((l) => l.position.toArray()));
  const ENV = { background: 0x0a0d14, fog: 0.04, hemi: [0x4a5a80, 0x1c1812, 1.45] };
  // the night sky and drifting specks stay round your eyes
  const stepSky = createNight(group, MOON, ENV.background), stepAir = createAir(group, [], { n: 80, color: 0x1c222c, box: [9, 5, 9] });
  const step = (dt, eye) => { stepSky(dt, eye); stepAir(dt, eye); };

  // the floor (and tops of things) under a point
  function groundAt(x, z, yTop = 100) {
    let best = -5;
    for (const c of colliders) {
      if (x < c.min.x || x > c.max.x || z < c.min.z || z > c.max.z) continue;
      if (c.max.y <= yTop + 0.01 && c.max.y > best) best = c.max.y;
    }
    return best;
  }
  return {
    group, colliders, groundAt, lights, MAT, safe: SAFE, inSafe, piles, loadPiles, statues, loadStatues,
    spawn: SPAWN, spawnYaw: 0, den: DEN, denYaw: Math.PI,
    wheel: new THREE.Vector3(0, 0, 15.2), board: new THREE.Vector3(3.2, 0, 18.6), button: new THREE.Vector3(-2.6, 0, 20.2),
    env: ENV, step, bakeSun: (renderer) => surface.bakeSun(renderer, group, MOON),
    half, id: 'lair', name: 'THE LAIR', color: 0x4a5e86, monster: 0,   // (monster: who hunts here when you are alone, monsters.js)
  };
}
