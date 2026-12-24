// One draw for a whole ape (Shady, Dec 22: "optimise the game to prevent lag"). A dummy is ten parts, each with a skin
// of its own bent by the bones round it, and each was a draw of its own, times two eyes: sixty skins stood in the
// playground before anyone had touched them. The parts stay as they are for the game (they get torn, cut, stained,
// charred one by one), but what is drawn is one skin per ape, put together from the parts' skins, wherever its parts
// lie. Its wounds from weapons are a second one that follows the same bones, so a bullet hole stays on the skin it is
// in while that bends and tears.
//
// All untouched apes share one shape on the graphics chip. The first drop of blood on one gives it a copy of its own,
// and after that only the part that changed is sent again.
import * as THREE from 'three';
import { HIDDEN } from './batch.js';
import { fewer } from '../look/speed.js';

const FAR = 4, KEEP = 0.3, OFF = 0.012;   // m from the eyes: beyond it an ape is drawn with KEEP of its triangles (each part's edges stay, so the seams do)

const ATTRS = { position: 3, normal: 3, color: 3, tone: 3, toneUv: 2, skinIndex: 4, skinWeight: 4 };
const _m = new THREE.Matrix4(), _c = new THREE.Vector3(), _p = new THREE.Vector3();

// D: scene, bodies, woundMat, holeMat (bullet holes, gore/holes.js), spatter() (the blood on them, gore/spatter.js)
export function createSkins(D) {
  const apes = new Map();      // ape -> { parts, bones, mesh, own, wounds }
  const root = new THREE.Group();
  root.name = 'skins';
  D.scene.add(root);
  const stub = new THREE.Bone();
  let whole = null;            // the shape all untouched apes share: { key, geo }

  // part skins are marked by index.html buildApePiece (p.skins); each mesh's bones are its own skeleton's
  // a part's skin with fewer triangles: worked out once for each of the ten, as the game loads. A stained copy keeps it
  function thin(geo) {
    const u = geo.userData;
    if (!u.shared || u.thin !== undefined || !geo.index) return;
    u.thin = null;
    fewer(geo, KEEP, OFF).then((ix) => { if (ix) u.thin = { ix, was: geo.index.array }; }).catch(() => {});
  }
  const same8 = (a, b) => { if (a.length !== b.length) return false; for (let i = 0, d = Math.max(1, a.length >> 4); i < a.length; i += d) if (a[i] !== b[i]) return false; return true; };
  // the whole ape with those, sharing all its points
  function low(parts, geo) {
    let n = 0, some = false;
    const of = parts.map((s) => { const t = s.geo.userData.thin, ok = t && s.geo.index && same8(t.was, s.geo.index.array); some ||= ok; const ix = ok ? t.ix : null; n += ix ? ix.length : s.ni; return ix; });
    if (!some) return null;
    const idx = new geo.index.array.constructor(n);
    let k = 0;
    parts.forEach((s, j) => { const ix = of[j]; if (ix) for (let i = 0; i < ix.length; i++) idx[k++] = s.v0 + ix[i]; else { const f = geo.index.array; for (let i = 0; i < s.ni; i++) idx[k++] = f[s.i0 + i]; } });
    const g = new THREE.BufferGeometry();
    for (const a in ATTRS) g.setAttribute(a, geo.attributes[a]);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return g;
  }
  const forget = (S) => { if (S.own) S.geo.dispose(); if (S.own && S.low) S.low.dispose(); S.low = undefined; };
  function shape(S, eye) {     // near or far?
    const d = S.mesh.boundingSphere.center.distanceTo(eye);
    S.off = S.off ? d > FAR * 0.88 : d > FAR;
    if (S.off && S.low === undefined && S.parts.every((s) => s.geo.userData.thin !== null)) S.low = S.own ? low(S.parts, S.geo) : (whole.low ??= low(S.parts, S.geo));
    S.mesh.geometry = (S.off && S.low) || S.geo;
  }
  const keyOf = (parts) => parts.map((s) => s.geo.id + ':' + s.nb).join();
  function build(parts) {      // one shape out of all the parts'
    let nv = 0, ni = 0, base = 0;
    for (const s of parts) { s.v0 = nv; s.i0 = ni; s.base = base; nv += s.nv; ni += s.ni; base += s.nb; }
    const g = new THREE.BufferGeometry();
    for (const k in ATTRS) g.setAttribute(k, new THREE.BufferAttribute(new (k === 'skinIndex' ? Uint16Array : Float32Array)(nv * ATTRS[k]), ATTRS[k]));
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    for (const s of parts) {
      for (const k in ATTRS) fill(g, s, k);
      const ix = s.geo.index;
      for (let i = 0; i < s.ni; i++) idx[s.i0 + i] = s.v0 + (ix ? ix.getX(i) : i);
    }
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return g;
  }
  function fill(g, s, k) {
    const from = s.geo.attributes[k], to = g.attributes[k], n = ATTRS[k], o = s.v0 * n;
    if (k === 'skinIndex') for (let i = 0; i < s.nv * 4; i++) to.array[o + i] = from.array[i] + s.base;
    else to.array.set(from.array.length === s.nv * n ? from.array : from.array.subarray(0, s.nv * n), o);
    s.seen[k] = from; s.vers[k] = from.version;
  }
  const partOf = (p, m) => ({ p, m, geo: m.geometry, nv: m.geometry.attributes.position.count, ni: m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count, nb: m.skeleton.bones.length, seen: {}, vers: {} });

  function make(ape, pieces, S = null) {
    const parts = [];
    for (const p of pieces) for (const m of p.skins) { parts.push(partOf(p, m)); thin(m.geometry); }
    const nb = parts.reduce((a, s) => a + s.nb, 0), key = keyOf(parts), fresh = parts.every((s) => s.geo.userData.shared);
    let geo, own = !fresh;
    if (fresh && whole?.key === key) { geo = whole.geo; let v = 0, i = 0, b = 0; for (const s of parts) { s.v0 = v; s.i0 = i; s.base = b; v += s.nv; i += s.ni; b += s.nb; for (const k in ATTRS) { s.seen[k] = s.geo.attributes[k]; s.vers[k] = s.geo.attributes[k].version; } } }
    else { geo = build(parts); if (fresh && !whole) whole = { key, geo }; else own = true; }
    if (!S) { S = { ape, mesh: null, wounds: null, holes: null }; apes.set(ape, S); }
    else forget(S);
    if (S.skel) S.skel.dispose();
    const skel = new THREE.Skeleton(Array(nb).fill(stub), Array(nb).fill(stub.matrixWorld));
    skel.update = () => {};    // (pose() does it, once a frame)
    if (!S.mesh) {
      S.mesh = new THREE.SkinnedMesh(geo, D.spatter()?.matOf(ape) ?? pieces[0].skins[0].material);
      S.mesh.matrixAutoUpdate = false;
      S.mesh.boundingSphere = new THREE.Sphere();
      root.add(S.mesh);
    }
    S.mesh.geometry = S.geo = geo; S.low = undefined;
    S.mesh.bindMode = 'detached';
    S.mesh.bind(skel, _m.identity());
    Object.assign(S, { parts, own, skel, count: pieces.length, byPiece: new Map(parts.map((s) => [s.p, s])), woundsOld: true });
    return S;
  }
  // has anything about this ape's parts changed since last frame?
  function check(S, pieces) {
    if (pieces.length !== S.count) return make(S.ape, pieces, S);
    for (const s of S.parts) {
      if (s.m.skeleton.bones.length !== s.nb || !s.p.skins.includes(s.m)) return make(S.ape, pieces, S);
      const g = s.m.geometry;
      if (g !== s.geo) {
        if (g.attributes.position.count !== s.nv || (g.index?.count ?? s.nv) !== s.ni) return make(S.ape, pieces, S);
        s.geo = g;
      }
      for (const k in ATTRS) {
        const a = g.attributes[k];
        if (a === s.seen[k] && a.version === s.vers[k]) continue;
        if (a !== s.seen[k] && a.version === 0 && same(a.array, s.seen[k].array)) { s.seen[k] = a; s.vers[k] = 0; continue; }   // (a copy, not changed yet)
        if (!S.own) { S.geo = S.geo.clone(); S.own = true; S.low = undefined; }
        fill(S.geo, s, k);
        const to = S.geo.attributes[k];
        to.addUpdateRange(s.v0 * ATTRS[k], s.nv * ATTRS[k]);
        to.needsUpdate = true;
      }
    }
    for (const p of pieces) if (!S.byPiece.has(p)) return make(S.ape, pieces, S);
    return S;
  }
  function same(a, b) { if (a === b) return true; if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }

  function pose(S) {
    const out = S.skel.boneMatrices;
    let moved = false, n = 0;
    _c.set(0, 0, 0);
    for (const s of S.parts) {
      const { bones, boneInverses } = s.m.skeleton, bind = s.m.bindMatrix, seen = s.p.node.visible && s.shown;
      for (let j = 0; j < s.nb; j++) {
        _m.multiplyMatrices(bones[j].matrixWorld, boneInverses[j]).multiply(bind);
        const e = _m.elements, o = (s.base + j) * 16;
        for (let k = 0; k < 16; k++) { const v = seen ? Math.fround(e[k]) : 0; if (out[o + k] !== v) { out[o + k] = v; moved = true; } }
      }
      _c.add(_p.setFromMatrixPosition(s.p.node.matrixWorld)); n++;
    }
    if (!moved) return;
    if (S.skel.boneTexture) S.skel.boneTexture.needsUpdate = true;
    _c.divideScalar(n);
    let r = 0;
    for (const s of S.parts) r = Math.max(r, _p.setFromMatrixPosition(s.p.node.matrixWorld).distanceToSquared(_c));
    S.mesh.boundingSphere.center.copy(_c);
    S.mesh.boundingSphere.radius = Math.sqrt(r) + 0.4;
  }

  // ---------- wounds (weapons/flesh.js makes the shapes: p.shapes, in the part's frame) ----------
  // each corner of a wound follows the bones of the skin round it
  const near = [];
  function weigh(sh, p, m) {
    const g = m.geometry, pos = g.attributes.position.array, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, c = p.kit.center, n = sh.pos.length / 3;
    let x = 0, y = 0, z = 0, r = 0;
    for (let i = 0; i < n; i++) { x += sh.pos[i * 3] / n; y += sh.pos[i * 3 + 1] / n; z += sh.pos[i * 3 + 2] / n; }
    for (let i = 0; i < n; i++) r = Math.max(r, Math.hypot(sh.pos[i * 3] - x, sh.pos[i * 3 + 1] - y, sh.pos[i * 3 + 2] - z));
    x += c.x; y += c.y; z += c.z;
    let R = (r + 0.04) ** 2;
    for (let tries = 0; tries < 4; tries++, R *= 4) {
      near.length = 0;
      for (let i = 0; i < pos.length; i += 3) { const a = pos[i] - x, b = pos[i + 1] - y, d = pos[i + 2] - z; if (a * a + b * b + d * d < R) near.push(i / 3); }
      if (near.length >= 3) break;
    }
    const I = new Uint16Array(n * 4), W = new Float32Array(n * 4), best = [0, 0, 0], bd = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      bd.fill(Infinity);
      const a = sh.pos[i * 3] + c.x, b = sh.pos[i * 3 + 1] + c.y, d = sh.pos[i * 3 + 2] + c.z;
      for (const v of near) {
        const q = (pos[v * 3] - a) ** 2 + (pos[v * 3 + 1] - b) ** 2 + (pos[v * 3 + 2] - d) ** 2;
        if (q < bd[0]) { bd[2] = bd[1]; best[2] = best[1]; bd[1] = bd[0]; best[1] = best[0]; bd[0] = q; best[0] = v; } else if (q < bd[1]) { bd[2] = bd[1]; best[2] = best[1]; bd[1] = q; best[1] = v; } else if (q < bd[2]) { bd[2] = q; best[2] = v; }
      }
      const sum = new Map();
      for (let k = 0; k < 3; k++) {
        if (bd[k] === Infinity) continue;
        const w = 1 / (bd[k] + 1e-6);
        for (let j = 0; j < 4; j++) { const u = sw[best[k] * 4 + j]; if (u > 0) sum.set(si[best[k] * 4 + j], (sum.get(si[best[k] * 4 + j]) ?? 0) + u * w); }
      }
      const top = [...sum].sort((p_, q_) => q_[1] - p_[1]).slice(0, 4), all = top.reduce((t, e) => t + e[1], 0) || 1;
      top.forEach(([bone, w], j) => { I[i * 4 + j] = bone; W[i * 4 + j] = w / all; });
      if (!top.length) W[i * 4] = 1;
    }
    sh.skin = g.attributes.skinIndex; sh.si = I; sh.sw = W;
  }
  function drawWounds(S) { S.woundsOld = false; S.woundSkel = S.skel; drawSome(S, 'wounds', D.woundMat, false); drawSome(S, 'holes', D.holeMat, true); }
  function drawSome(S, kind, mat, hole) {   // (bullet holes have a material of their own: two draws at most)
    let nv = 0, ni = 0;
    for (const s of S.parts) for (const sh of s.p.shapes ?? []) if (!sh.hole === !hole) { nv += sh.pos.length / 3; ni += sh.idx.length; }
    if (S[kind]) S[kind].geometry.dispose();
    if (!nv) { if (S[kind]) S[kind].visible = false; return; }
    const g = new THREE.BufferGeometry(), at = (n, T = Float32Array) => new THREE.BufferAttribute(new T(nv * n), n);
    const pos = at(3), nor = at(3), col = at(3), uv = at(2), si = at(4, Uint16Array), sw = at(4), idx = new (nv > 65535 ? Uint32Array : Uint16Array)(ni);
    let v = 0, k = 0;
    const done = new Set();
    for (const s of S.parts) {
      if (done.has(s.p)) continue;
      done.add(s.p);
      const c = s.p.kit.center;
      for (const sh of s.p.shapes ?? []) {
        if (!sh.hole !== !hole) continue;
        if (sh.skin !== s.m.geometry.attributes.skinIndex) weigh(sh, s.p, s.m);
        const n = sh.pos.length / 3;
        for (let i = 0; i < n; i++) { pos.array[(v + i) * 3] = sh.pos[i * 3] + c.x; pos.array[(v + i) * 3 + 1] = sh.pos[i * 3 + 1] + c.y; pos.array[(v + i) * 3 + 2] = sh.pos[i * 3 + 2] + c.z; }
        nor.array.set(sh.nor, v * 3); col.array.set(sh.col, v * 3); uv.array.set(sh.uv, v * 2); sw.array.set(sh.sw, v * 4);
        for (let i = 0; i < n * 4; i++) si.array[v * 4 + i] = sh.si[i] + s.base;
        for (let i = 0; i < sh.idx.length; i++) idx[k++] = sh.idx[i] + v;
        v += n;
      }
    }
    g.setAttribute('position', pos); g.setAttribute('normal', nor); g.setAttribute('color', col); g.setAttribute('uv', uv); g.setAttribute('skinIndex', si); g.setAttribute('skinWeight', sw);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    let W = S[kind];
    if (!W) {
      W = S[kind] = new THREE.SkinnedMesh(g, mat);
      W.matrixAutoUpdate = false;
      W.boundingSphere = S.mesh.boundingSphere;
      root.add(W);
    }
    W.geometry = g;
    W.visible = true;
    W.bindMode = 'detached';
    W.bind(S.skel, _m.identity());
  }

  function drop(S) {
    forget(S);
    S.mesh.removeFromParent();
    for (const W of [S.wounds, S.holes]) if (W) { W.geometry.dispose(); W.removeFromParent(); }
    S.skel.dispose();
    apes.delete(S.ape);
    D.spatter()?.drop(S.ape);
  }
  // once a frame, after everything has moved
  const now = new Map();
  function sync(eye) {
    now.clear();
    for (const b of D.bodies) if (b.pieces?.[0]?.skins) { const l = now.get(b.ape); if (l) l.push(...b.pieces); else now.set(b.ape, b.pieces.slice()); }
    for (const S of [...apes.values()]) if (!now.has(S.ape)) drop(S);
    for (const [ape, pieces] of now) {
      const S = apes.has(ape) ? check(apes.get(ape), pieces) : make(ape, pieces);
      for (const s of S.parts) s.shown = true;
      if (ape.open && S.mesh.material.userData.open) S.mesh.material.userData.open.value = 1;
      for (const p of pieces) if (p.redraw) { p.redraw = false; S.woundsOld = true; }
      if (S.woundsOld || ((S.wounds || S.holes) && S.woundSkel !== S.skel)) drawWounds(S);
    }
    for (const b of D.bodies) if (b.pieces && !b.obj.visible) for (const p of b.pieces) { const s = apes.get(b.ape)?.byPiece.get(p); if (s) s.shown = false; }
    for (const S of apes.values()) { pose(S); if (eye) shape(S, eye); }
  }
  return { apes, sync, root, weigh, HIDDEN };
}
