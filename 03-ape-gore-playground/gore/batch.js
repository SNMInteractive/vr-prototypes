// Fewer draws (Shady, Dec 22: "optimise the game to prevent lag"). Every organ, cut face, bone end and lump of meat used
// to be a draw of its own, twice (two eyes): a few torn bodies took the playground from about 110 draws to 500. Now
// everything made of the same material goes to the graphics chip in one draw (THREE.BatchedMesh), however many bodies
// lie about.
//
// The meshes stay where they are in the scene, and all the game code goes on moving, hiding and removing them; they
// just aren't drawn themselves (they sit on layer HIDDEN, which no camera looks at). Once a frame sync() copies where
// they are into the batches. A mesh whose shape changes every frame (a face that bends as the body tears) draws itself:
// remove(mesh) until it holds still again.
import * as THREE from 'three';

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
    const want = (mat.map || mat.normalMap ? 1 : 0) + (mat.vertexColors ? 2 : 0);
    let g = plain.get(geo)?.[want];
    if (g) return g;
    const n = geo.attributes.position.count;
    g = new THREE.BufferGeometry();
    g.setAttribute('position', geo.attributes.position);
    g.setAttribute('normal', geo.attributes.normal);
    if (want & 1) g.setAttribute('uv', geo.attributes.uv ?? new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    if (want & 2) g.setAttribute('color', geo.attributes.color ?? new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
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
  function preload(geo, mat) { geoId(setOf(mat), geo, true); }

  function add(mesh) {
    if (items.has(mesh)) return mesh;
    const S = setOf(mesh.material), e = geoId(S, mesh.geometry, false);
    if (S.live >= S.count) S.bm.setInstanceCount(S.count = Math.ceil(S.count * 1.6));
    const it = { mesh, S, geo: mesh.geometry, id: S.bm.addInstance(e.id), shown: true };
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
    items.delete(it.mesh);
  }
  function remove(mesh) {   // from now on it draws itself
    const it = items.get(mesh);
    if (it) out(it);
    mesh.layers.set(0);
  }

  // where they all are now (once a frame, after everything has moved)
  function sync() {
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
      const tex = bm._matricesTexture, to = tex.image.data, e = m.matrixWorld.elements, k = it.id * 16;
      let moved = false;
      for (let i = 0; i < 16; i++) { const v = Math.fround(e[i]); if (to[k + i] !== v) { to[k + i] = v; moved = true; } }
      if (moved) tex.needsUpdate = true;
    }
    for (const S of sets.values()) S.bm.visible = S.live > 0;
  }
  return { add, remove, preload, ready: (mat) => { setOf(mat); }, sync, has: (m) => items.has(m), sets, items, root };
}
