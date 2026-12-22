// Fewer draws (Shady, Dec 22: "optimise the game to prevent lag"). Every organ, cut face, bone end and lump of meat used
// to be a draw of its own, twice (two eyes): a few torn bodies took the playground from about 110 draws to 500. Now
// everything made of the same material goes to the graphics chip in one draw (THREE.BatchedMesh), however many bodies
// lie about.
//
// The meshes stay where they are in the scene, and all the game code goes on moving, hiding and removing them; they
// just aren't drawn themselves (they sit on layer HIDDEN, which no camera looks at). Once a frame sync() copies where
// they are into the batches. A mesh whose shape changes every frame (a face that bends as the body tears) draws itself:
// remove(mesh) until it holds still again.
//
// What lies further off gets a simpler shape (gore/far.js), made when it is first needed, one a frame.
import * as THREE from 'three';
import { far, FAR, NEAR } from './far.js';

export const HIDDEN = 30;     // the layer of meshes something else draws (rays that should hit them turn it on)

export function createBatches(scene) {
  const sets = new Map();     // material -> { bm, geos, items }
  const items = new Map();    // mesh -> item
  const root = new THREE.Group();
  root.name = 'batches';
  scene.add(root);

  // the same material again for the batch: one used both ways has its shader looked up again on every draw
  function twin(mat) {
    const m = mat.clone();
    m.onBeforeCompile = mat.onBeforeCompile;
    m.customProgramCacheKey = mat.customProgramCacheKey;
    return m;
  }
  function setOf(mat, verts = 4000, indices = 12000, count = 64) {
    let S = sets.get(mat);
    if (S) return S;
    const bm = new THREE.BatchedMesh(count, verts, indices, twin(mat));
    bm.perObjectFrustumCulled = false; bm.sortObjects = false; bm.frustumCulled = false;
    bm.matrixAutoUpdate = false;
    bm.colorTexture = null;   // (three 0.170 looks for this name; without it every draw looked its shader up again)
    root.add(bm);
    S = { mat, bm, geos: new Map(), used: 0, maxV: verts, maxI: indices, count, live: 0, version: mat.version };
    sets.set(mat, S);
    return S;
  }
  // a geometry with just what its material reads (every geometry of a batch must have the same), always indexed
  const plain = new WeakMap();
  function plainOf(geo, mat) {
    const meat = mat.userData.meat, want = (mat.map || mat.normalMap || meat ? 1 : 0) + (mat.vertexColors ? 2 : 0) + (meat ? 4 : 0);
    let g = plain.get(geo)?.[want];
    if (g) return g;
    const n = geo.attributes.position.count;
    g = new THREE.BufferGeometry();
    g.setAttribute('position', geo.attributes.position);
    g.setAttribute('normal', geo.attributes.normal);
    if (want & 1) g.setAttribute('uv', geo.attributes.uv ?? new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    if (want & 2) g.setAttribute('color', geo.attributes.color ?? new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    if (want & 4) g.setAttribute('gk', geo.attributes.gk ?? new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 === 3 ? 1 : 0)), 4));   // (gore/meat.js)
    if (geo.index) g.setIndex(geo.index); else g.setIndex([...Array(n).keys()]);
    if (!plain.has(geo)) plain.set(geo, {});
    plain.get(geo)[want] = g;
    return g;
  }
  function geoId(S, geo, keep) {
    let e = S.geos.get(geo);
    if (e) { e.refs++; e.keep ||= keep; return e; }
    const g = plainOf(geo, S.mat), nv = g.attributes.position.count, ni = g.index.count, bm = S.bm;
    if (bm._nextVertexStart + nv > S.maxV || bm._nextIndexStart + ni > S.maxI) {
      if (S.waste) { bm.optimize(); S.waste = 0; }
      const V = bm._nextVertexStart + nv, I = bm._nextIndexStart + ni;
      if (V > S.maxV || I > S.maxI) {
        while (S.maxV < V) S.maxV = Math.ceil(S.maxV * 1.6);
        while (S.maxI < I) S.maxI = Math.ceil(S.maxI * 1.6);
        if (bm._geometryInitialized) bm.setGeometrySize(S.maxV, S.maxI);
        else { bm._maxVertexCount = S.maxV; bm._maxIndexCount = S.maxI; }
      }
    }
    e = { id: bm.addGeometry(g), refs: 1, keep, nv };
    S.geos.set(geo, e);
    return e;
  }
  function dropGeo(S, geo) {
    const e = S.geos.get(geo);
    if (!e || --e.refs > 0 || e.keep) return;
    S.bm.deleteGeometry(e.id);
    S.waste = (S.waste ?? 0) + e.nv;
    S.geos.delete(geo);
  }
  // put a shape there before it is needed, so nothing has to be sent when a body opens
  function preload(geo, mat) {
    const S = setOf(mat), low = far(plainOf(geo, mat));
    geoId(S, geo, true);
    if (low) geoId(S, low, true);
  }
  // and room for the shapes to come (making a batch bigger sends all of it again)
  function room(mat, verts) {
    const S = setOf(mat), V = S.bm._nextVertexStart + verts, I = S.bm._nextIndexStart + verts * 2;
    if (V <= S.maxV && I <= S.maxI) return;
    S.maxV = Math.max(S.maxV, V); S.maxI = Math.max(S.maxI, I);
    if (S.bm._geometryInitialized) S.bm.setGeometrySize(S.maxV, S.maxI);
    else { S.bm._maxVertexCount = S.maxV; S.bm._maxIndexCount = S.maxI; }
  }

  function add(mesh) {
    if (items.has(mesh)) return mesh;
    const S = setOf(mesh.material), e = geoId(S, mesh.geometry, false);
    if (S.live >= S.count) S.bm.setInstanceCount(S.count = Math.ceil(S.count * 1.6));
    const it = { mesh, S, geo: mesh.geometry, id: S.bm.addInstance(e.id), near: e.id, low: null, off: false, shown: true };
    S.live++;
    items.set(mesh, it);
    mesh.layers.set(HIDDEN);
    mesh.updateWorldMatrix(true, false);
    return mesh;
  }
  function out(it) {
    it.S.bm.deleteInstance(it.id);
    it.S.live--;
    dropGeo(it.S, it.geo);
    if (it.low) dropGeo(it.S, it.low);
    items.delete(it.mesh);
  }
  function remove(mesh) {   // from now on it draws itself
    const it = items.get(mesh);
    if (it) out(it);
    mesh.layers.set(0);
  }

  // full or simple, by how far it is from the eyes
  let made = false;
  function shape(it, eye) {
    const e = it.mesh.matrixWorld.elements, d = Math.hypot(e[12] - eye.x, e[13] - eye.y, e[14] - eye.z);
    if (it.off ? d > NEAR : d < FAR) return;
    if (!it.off && it.low === null) {   // the first time: is there a simple one, or can it be made now?
      const g = plainOf(it.geo, it.S.mat);
      if (!far.known(g)) { if (made) return; made = true; }
      it.low = far(g) ?? false;
      if (it.low) it.lowId = geoId(it.S, it.low, false).id;
    }
    it.off = !it.off;
    if (!it.low) return;
    it.S.bm.setGeometryIdAt(it.id, it.off ? it.lowId : it.near);
    it.S.bm._visibilityChanged = true;   // (three only looks at which shape again after a change of what is shown)
  }

  // where they all are now (once a frame, after everything has moved). eye: where it is seen from
  function sync(eye) {
    made = false;
    for (const S of sets.values()) if (S.version !== S.mat.version) {   // (reduced gore swaps the flesh's texture)
      const m = S.bm.material;
      S.version = S.mat.version;
      m.map = S.mat.map; m.normalMap = S.mat.normalMap; m.color.copy(S.mat.color); m.needsUpdate = true;
    }
    for (const it of items.values()) {
      const m = it.mesh;
      let o = m, seen = m.visible;
      while (o.parent) { o = o.parent; seen &&= o.visible; }
      if (o !== scene) { out(it); continue; }
      if (m.geometry !== it.geo || m.material !== it.S.mat) { out(it); add(m); continue; }
      const bm = it.S.bm;
      if (seen !== it.shown) { bm.setVisibleAt(it.id, seen); it.shown = seen; }
      if (!seen) continue;
      if (eye) shape(it, eye);
      const tex = bm._matricesTexture, to = tex.image.data, e = m.matrixWorld.elements, k = it.id * 16;
      let moved = false;
      for (let i = 0; i < 16; i++) { const v = Math.fround(e[i]); if (to[k + i] !== v) { to[k + i] = v; moved = true; } }
      if (moved) tex.needsUpdate = true;
    }
    for (const S of sets.values()) S.bm.visible = S.live > 0;
  }
  return { add, remove, preload, room, ready: (mat) => { setOf(mat); }, sync, has: (m) => items.has(m), sets, items, root };
}
