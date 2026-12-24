// A blade (or a shotgun) through a body, wherever it goes: half a hand, a finger, an ear, the top of the head, a body
// at the waist or from the shoulder to the hip (Shady, Dec 22: "make it so the swords can cut every single body part if
// something is part of the player model it can be cut"). gore/slice.js cuts the shapes; here the body part becomes two
// (or more) parts of the same ape: skin, organs, eyes, wounds, joints and bones go to the side they are on, both get a
// face of flesh with what was inside there, and the body falls into the pieces that no longer hang together.
//
// The first part keeps its name and place in the body; what came off gets a new one ("torso_L~a1"). Everyone online cuts
// the same plane through the same part (op below, sent as EV.RIP), so everyone has the same pieces.
import * as THREE from 'three';
import { cutSkin, cutSolid, cutShape, sectionOf, frameOf, flat, solid, areaOf, inside, thin, clipPoly, hollowOf } from './slice.js';
import { HIDDEN } from './batch.js';
import { insideOf } from './meat.js';

const KIND = { torso: 'belly', head: 'skull' };      // what a piece cut off one of these is (it isn't the chest or the head any more)
const HOLLOW = { torso: true, belly: true, head: true, skull: true };
const MAX_PIECES = 26;       // parts one ape can be in
const rnd = (a, b) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp;

// D: scene, batches, tearing, organs, wounds, guts, NET, apeCap, stainNear, trimPastCut, splitApe, afterCut, rebuildRag, spreadPoints, addStrand, emitBlood,
// gush(wound, how much, blade's speed), spawnGib, playSound, cutSeam, bodyOfPiece, findPiece, nearestPiece, flesh (the meat material), EYE_MAT, BLEED_TIME, crater(p, cap, group)
// an eye cut open: the white wall, the dark red lining, clear jelly with a little blood in it
const EYE_IN = [[0, 0.78, 0.72, 0.66], [0.7, 0.7, 0.6, 0.54], [1.0, 0.2, 0.03, 0.03], [1.7, 0.16, 0.05, 0.05], [3.5, 0.3, 0.2, 0.18], [9, 0.38, 0.29, 0.26]];
function eyeInside(mm) {
  let i = 0; while (i < EYE_IN.length - 2 && mm > EYE_IN[i + 1][0]) i++;
  const a = EYE_IN[i], b = EYE_IN[i + 1], t = Math.min(1, Math.max(0, (mm - a[0]) / (b[0] - a[0])));
  return { color: [1, 2, 3].map((k) => a[k] + (b[k] - a[k]) * t) };
}
export function createCutting(D) {
  const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion();
  let tags = 0, rough = false;   // rough: the cut being made is a shotgun's, not a blade's

  // ---------- what a cut face shows ----------
  // F: its frame; outline, holes: points in it. The caps of index.html apeCap
  function faceOf(kit, F, outline, holes, organs) {
    const area = Math.abs(areaOf(outline)), big = area > 0.004, bones = [];
    let ring = false, open = [], seam = null;
    if (HOLLOW[kit.kind]) {
      // up to the middle, where the other half goes on, there is no wall and no fat
      seam = outline.map((p) => Math.abs(solid(F, p).x) < 0.003);
      const open_ = seam.map((s, i) => s && seam[(i + 1) % outline.length]);
      const brain = organs.filter((o) => o.organ === 'brain' && o.loops?.length).flatMap((o) => o.loops);
      if (kit.kind === 'head' || kit.kind === 'skull') {   // the skull round the brain
        const core = brain.map((L) => L.map((p) => flat(F, p))).sort((a, b) => Math.abs(areaOf(b)) - Math.abs(areaOf(a)))[0];
        const h = core && hollowOf(outline, open_, 0.006, 0.0085, thin(core, 0.006), 0.005);
        if (h && Math.abs(areaOf(h)) > 0.0006) { open = [h]; ring = true; }
      } else if (big) {   // the hollow of the body
        const h = hollowOf(outline, open_, 0.017, 0.011);
        if (h && Math.abs(areaOf(h)) > 0.0012) open = [h];
      }
    } else if (kit.kind === 'hand') {
      const c = outline.reduce((a, p) => a.add(p), new THREE.Vector2()).divideScalar(outline.length);
      if (area > 0.0016) {   // across the palm: a bone for every finger, along the wide way
        let xx = 0, xy = 0, yy = 0;
        for (const p of outline) { const x = p.x - c.x, y = p.y - c.y; xx += x * x; xy += x * y; yy += y * y; }
        const a = 0.5 * Math.atan2(2 * xy, xx - yy), dir = new THREE.Vector2(Math.cos(a), Math.sin(a)), w = Math.max(...outline.map((p) => Math.abs((p.x - c.x) * dir.x + (p.y - c.y) * dir.y)));
        for (const k of [-0.55, 0, 0.55]) { const q = c.clone().addScaledVector(dir, k * w); if (inside(outline, q)) bones.push([q.x, q.y, 0.0062, 0.0055]); }
      } else if (area > 0.00012) { const r = 0.4 * Math.sqrt(area / Math.PI); bones.push([c.x, c.y, r, r * 0.9]); }
    } else {   // an arm: its bone, where it runs through the cut
      const A = kit.axis;
      if (A) {
        const d = _v.subVectors(A[1], A[0]), dn = d.dot(F.n);
        if (Math.abs(dn) > 1e-4) {
          const t = clamp(_v2.subVectors(F.origin, A[0]).dot(F.n) / dn, 0, 1), q = flat(F, A[0].clone().addScaledVector(d, t)), r = A[2] + (A[3] - A[2]) * t, slant = clamp(d.length() / Math.abs(dn), 1, 2.2);
          if (!inside(outline, q)) q.lerp(outline.reduce((a, p) => a.add(p), new THREE.Vector2()).divideScalar(outline.length), 0.7);
          if (area > r * r * 5) bones.push([q.x, q.y, r * Math.sqrt(slant), r * 0.92 * Math.sqrt(slant)]);
        }
      }
    }
    return { joint: 'cut', origin: F.origin.clone(), pivot: null, u: F.u.clone(), v: F.v.clone(), n: F.n.clone(), outline, holes: [...open, ...holes], bones, ring, big, plain: holes.length, seam: seam?.some(Boolean) ? seam : null, mid: seam ? (p) => Math.abs(solid(F, p).x) < 0.0035 : null };
  }
  // ---------- one part, cut by a plane (model frame) ----------
  // points round the end of a part that stays the part: where it hangs on to the rest of the body
  const rim = (c) => [0, 1, 2, 3, 4, 5].map((i) => solid(c, c.outline[Math.floor(i / 6 * c.outline.length)]));
  function refOf(kit) {
    if (kit.ref) return kit.ref;
    const c = kit.caps.find((e) => e.joint === { torso: 'neck', head: 'neck', upperarm: 'shoulder', forearm: 'elbow', hand: 'wrist' }[kit.kind]);
    return (kit.ref = c ? rim(c) : [kit.center]);
  }
  // the arm's bone from joint to joint: [from, to, radius there, and there]
  function axisOf(kit) {
    if (kit.axis !== undefined) return kit.axis;
    const [a, b] = { upperarm: ['shoulder', 'elbow'], forearm: ['elbow', 'wrist'] }[kit.kind] ?? [], A = kit.caps.find((c) => c.joint === a), B = kit.caps.find((c) => c.joint === b);
    if (!A || !B) return null;
    const at = (c) => solid(c, new THREE.Vector2(c.bones[0]?.[0] ?? 0, c.bones[0]?.[1] ?? 0)), r = (c) => c.bones[0]?.[2] ?? 0.018;
    return [at(A), at(B), r(A), r(B)];
  }
  const marksOf = (kit) => kit.marks ?? Object.fromEntries(kit.caps.map((c) => [c.joint, (c.pivot ?? c.origin).clone()]));
  function kitFrom(kit, name, kind, geo, center, caps, organs, eyeGeo) {
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    const box = geo.boundingBox.clone(), com = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()), long = Math.max(size.x, size.y, size.z), c = center ?? com.clone();
    return { name, kind, side: kit.side, base: kit.base ?? kit.name, center: c, com, meshes: [{ geo, key: kit.meshes[0].key }], eyeGeo, organs, caps, slots: kit.slots, marks: marksOf(kit), axis: axisOf(kit), ref: refOf(kit),
      samples: D.spreadPoints(geo.attributes.position, long < 0.06 ? 4 : long < 0.14 ? 5 : long < 0.3 ? 7 : 10).map((s) => s.sub(c)), box: box.translate(_v.copy(c).negate()), tris: geo.attributes.position.count, minY: com.y - size.y / 2 };
  }
  const nearestTo = (geo, p) => { const a = geo.attributes.position.array; let b = Infinity; for (let i = 0; i < a.length; i += 3) { const d = (a[i] - p.x) ** 2 + (a[i + 1] - p.y) ** 2 + (a[i + 2] - p.z) ** 2; if (d < b) b = d; } return b; };
  const sideOf = (geo, n, d) => {   // of the plane: 1, -1, or 0 across it
    geo.boundingBox ?? geo.computeBoundingBox();
    const b = geo.boundingBox; let up = false, dn = false;
    for (let i = 0; i < 8; i++) { const s = (i & 1 ? b.max.x : b.min.x) * n.x + (i & 2 ? b.max.y : b.min.y) * n.y + (i & 4 ? b.max.z : b.min.z) * n.z - d; if (s > 0) up = true; else dn = true; }
    if (up !== dn) return up ? 1 : -1;
    const a = geo.attributes.position.array; up = dn = false;
    for (let i = 0; i < a.length && !(up && dn); i += 3) if (a[i] * n.x + a[i + 1] * n.y + a[i + 2] * n.z > d) up = true; else dn = true;
    return up && dn ? 0 : up ? 1 : -1;
  };

  // The open edges of a shape that start and end on the cut (n.p = d) but don't run along it: [points]. halved: not the middle
  // of the body (x = 0), which has a face of its own
  function gaps(geo, n, d, halved) {
    const a = geo.attributes.position.array, ix = geo.index.array, at = new Map(), ids = new Int32Array(a.length / 3), P = [];
    for (let i = 0; i < ids.length; i++) {
      const k = Math.round((a[i * 3] + 1) * 30000) * 4294967296 + Math.round((a[i * 3 + 1] + 1) * 30000) * 65536 + Math.round((a[i * 3 + 2] + 1) * 30000);
      let id = at.get(k);
      if (id === undefined) { at.set(k, (id = P.length)); P.push(new THREE.Vector3(a[i * 3], a[i * 3 + 1], a[i * 3 + 2])); }
      ids[i] = id;
    }
    const E = new Set(), key = (p, q) => p * 1048576 + q;
    for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) { const p = ids[ix[t + e]], q = ids[ix[t + (e + 1) % 3]]; if (p !== q) E.add(key(p, q)); }
    const on = P.map((p) => Math.abs(p.dot(n) - d) < 1.5e-4), mid = (p) => halved && Math.abs(P[p].x) < 0.003, next = new Map(), out = [];
    for (const k of E) { const p = Math.floor(k / 1048576), q = k % 1048576; if (!E.has(key(q, p)) && !(on[p] && on[q]) && !(mid(p) && mid(q))) next.set(p, q); }
    const into = new Set(next.values());
    for (const p0 of [...next.keys()]) {
      if (into.has(p0) && !on[p0]) continue;
      const l = [P[p0]];
      let cut = on[p0];
      for (let p = p0; next.has(p);) { const q = next.get(p); next.delete(p); l.push(P[q]); p = q; if (on[q]) { cut = true; break; } }
      if (cut && l.length > 2) out.push(thin(l, 0.0015));
    }
    return out.filter((l) => l.length > 2);
  }

  // broken: its bone snaps there, but the skin stays whole (gore/breaks.js): no faces, no blood, and the two ends know each other as 'break'
  function slicePart(b, p, n, d, pick, tag, like = null, broken = false) {
    D.tearing.straight(p);
    const kit = p.kit, skin = p.skins[0], c0 = kit.center, R = cutSkin(skin.geometry, n, d, kit.caps, pick, refOf(kit), like?.root);
    if (!R) return null;
    // slivers fly off as lumps of meat
    const parts = R.parts.filter((x) => { x.geo.computeBoundingBox(); const s = x.geo.boundingBox.getSize(_v); x.size = Math.max(s.x, s.y, s.z); x.vol = s.x * s.y * s.z; return x.root || x.size > 0.022; }).slice(0, 5);
    if (!parts.length || (broken && parts.length !== 2)) return null;
    for (const x of parts) { x.caps = []; x.organs = []; x.eye = null; x.scraps = []; }
    const root = parts[0], chunks = parts.slice(1);
    // organs and eyes: which side, or through the middle of them. (An ear or a finger cut off leaves them alone.)
    const deep = R.loops.reduce((a, L) => { const F = frameOf(n, L.pts[0]); return a + Math.abs(areaOf(L.pts.map((q) => flat(F, q)))); }, 0) > 0.0025;
    const on = (s) => parts.filter((x) => x.side === s || x.side === 0).sort((x, y) => y.vol - x.vol)[0] ?? root;
    const shown = p.organsShown ? new Set((p.midFace?.organs ?? []).filter((m) => m.parent).map((m) => m.geometry)) : null, H = p.ape.heart?.piece === p && !p.ape.heart.b ? p.ape.heart : null;
    for (const o of kit.organs) {
      const heart = o.organ === 'heart';
      if (shown && !shown.has(o.geo) && !(heart && H)) continue;   // (somebody took it out)
      if (!shown && o.organ === 'small_intestine' && p.ape.gutsOut) continue;
      const s = deep ? sideOf(o.geo, n, d) : root.side || 1;
      if (s) { on(s).organs.push({ ...o, loops: null }); continue; }
      const C = cutSolid(o.geo, n, d, { tile: insideOf(o.tissue ?? o.organ) });
      if (heart) p.ape.heartCut = true;
      for (const [q, up] of [[C.up, 1], [C.down, -1]]) {
        if (!q) continue;
        const to = on(up), name = heart ? 'heartbit' : o.organ;
        to.organs.push({ geo: q.geo, mat: o.mat, organ: name, tissue: o.tissue, loops: C.loops });
        if (q.face) to.organs.push({ geo: q.face, mat: D.flesh, organ: name, tissue: (o.tissue ?? o.organ) + '_Cut' });
      }
    }
    if (kit.eyeGeo && p.eye?.parent) {
      const s = deep ? sideOf(kit.eyeGeo, n, d) : root.side || 1;
      if (s) on(s).eye = kit.eyeGeo;
      else { const C = cutSolid(kit.eyeGeo, n, d, { extra: eyeInside, lift: 0 }); if (C.up) on(1).eye = C.up.geo; if (C.down) on(-1).eye = C.down.geo; }
    }
    // the faces: outlines inside another are holes in it (the mouth, say)
    for (const x of parts) {
      const kd = x.root ? kit.kind : KIND[kit.kind] ?? kit.kind, look = { ...kit, kind: kd, axis: axisOf(kit) }, rings = [];
      for (const [L, up] of x.loops) {
        const N = n.clone().multiplyScalar(-up), pts = thin(L.pts, 0.0025);
        if (pts.length < 3) continue;
        const F = frameOf(N, pts.reduce((a, q) => a.add(q), new THREE.Vector3()).divideScalar(pts.length)), q = pts.map((e) => flat(F, e));
        if (Math.abs(areaOf(q)) < 2e-5) continue;
        if (areaOf(q) < 0) q.reverse();
        rings.push({ F, q, up, pts });
      }
      rings.sort((a, e) => Math.abs(areaOf(e.q)) - Math.abs(areaOf(a.q)));
      const outer = [];
      for (const r of rings) {
        const o = outer.find((e) => e.up === r.up && inside(e.q, flat(e.F, r.pts[0])) && inside(e.q, flat(e.F, r.pts[r.pts.length >> 1])));
        if (o) o.holes.push(r.pts.map((e) => flat(o.F, e))); else outer.push(Object.assign(r, { holes: [] }));
      }
      for (const r of outer) x.caps.push(faceOf(look, r.F, r.q, r.holes, x.organs));
    }
    if (broken) for (const x of parts) for (const c of x.caps) c.joint = 'break';
    // the openings at the joints: on one side, or shared between the two
    const owner = new Map(), through = new Set();   // through: the joints the blade went through
    for (const c of kit.caps) {
      const hit = R.loops.filter((L) => L.caps.has(c)), ax = new THREE.Vector2(n.dot(c.u), n.dot(c.v)), cc = d - n.dot(c.origin);
      if (!hit.length || ax.length() < 0.12) {
        const at = solid(c, c.outline[0]), at2 = solid(c, c.outline[c.outline.length >> 1]);
        const x = parts.map((e) => [e, nearestTo(e.geo, at) + nearestTo(e.geo, at2)]).sort((e, f) => e[1] - f[1])[0][0];
        x.caps.push(c); owner.set(c, x);
        continue;
      }
      through.add(c.joint);
      const whole = Math.abs(areaOf(c.outline)), got = [];
      for (const up of [1, -1]) {
        const o = clipPoly(c.outline, ax.clone().multiplyScalar(up), cc * up);
        if (o.length < 3 || Math.abs(areaOf(o)) < 0.02 * whole) continue;
        const x = parts.find((e) => e.loops.some(([L, u]) => hit.includes(L) && u === up));
        if (!x) continue;
        const l = ax.length(), holes = c.holes.map((h) => clipPoly(h, ax.clone().multiplyScalar(up), cc * up + 0.004 * l)).filter((h) => h.length > 2 && Math.abs(areaOf(h)) > 2e-4);
        got.push({ x, area: Math.abs(areaOf(o)), cap: { ...c, outline: o, holes, shapes: null, done: false, old: !!c.done, from: c, big: c.outline.length > 30 || c.big, bones: c.bones.filter(([bx, by]) => (ax.x * bx + ax.y * by - cc) * up > 0) } });
      }
      const want = like?.on.get(c.joint);   // (the neck stays on the same side of the cut on both halves)
      got.sort((e, f) => (want ? (f.x.side === want) - (e.x.side === want) : 0) || f.area - e.area);
      got.forEach((g, i) => {
        if (c.joint === 'mid') { g.x.caps.push(g.cap); if (!i) owner.set(c, g.x); } else if (!i) { g.x.caps.push(g.cap); owner.set(c, g.x); } else g.x.scraps.push({ ...g.cap, joint: 'cut' });   // (each only what is left of it on its side: whole, it stood out of the cut)
      });
      if (!got.length) { root.caps.push(c); owner.set(c, root); }
    }

    // What came off may have a bit of a joint's opening along its edge that no face covers (a joint's own face lies a
    // little inside the skin round it): close it from one end of the cut to the other
    if (!broken) for (const x of parts) for (const pts of gaps(x.geo, n, d, x.caps.some((e) => e.joint === 'mid'))) {
      const mid = pts.reduce((a, q) => a.add(q), new THREE.Vector3()).divideScalar(pts.length);
      let c = null, bd = 0.02;
      for (const e of kit.caps) { const h = Math.abs(_v.subVectors(mid, e.origin).dot(e.n)); if (h < bd && _v.length() < Math.max(...e.outline.map((q) => q.length())) + 0.04) { bd = h; c = e; } }
      if (c && x.caps.some((e) => e === c || e.from === c)) continue;   // (closed by its own face, or the part that hangs there)
      if (c && HOLLOW[kit.kind] && x.scraps.some((e) => e.from === c)) continue;
      const N = new THREE.Vector3();
      pts.forEach((a, i) => N.add(_v.copy(a).sub(mid).cross(_v2.copy(pts[(i + 1) % pts.length]).sub(mid))));
      if (N.length() < 4e-5) continue;
      N.normalize();
      if (N.dot(_v.subVectors(mid, x.geo.boundingBox.getCenter(_v2))) < 0) N.negate();
      const F = frameOf(N, mid), q = pts.map((e) => flat(F, e));
      if (areaOf(q) < 0) q.reverse();
      if (c) x.scraps = x.scraps.filter((e) => e.from !== c);
      x.scraps.push({ joint: 'cut', origin: F.origin, pivot: null, u: F.u, v: F.v, n: F.n, outline: q, holes: [], bones: [], ring: false, big: false, plain: 0, seam: null, mid: null });
    }

    // ---------- the pieces ----------
    const oldCaps = kit.caps, openMid = !!p.faces?.mid, body = b.obj;
    for (const m of p.midFace?.organs ?? []) if (m !== H?.mesh) m.removeFromParent();   // (shown again below, on the side they are on)
    const heartSide = H ? on(Math.sign(H.mesh.geometry.boundingSphere ? _v.copy(H.mesh.geometry.boundingSphere.center).dot(n) - d : 1) || 1) : null;
    if (H && p.ape.heartCut) { D.organs.lose(H); }
    const made = chunks.map((x, i) => {
      const k2 = kitFrom(kit, `${kit.base ?? kit.name}~${tag}${i ? 'bcdef'[i - 1] : ''}`, KIND[kit.kind] ?? kit.kind, x.geo, null, [...x.caps, ...x.scraps], x.organs, x.eye);
      const cut = x.caps.find((c) => c.joint === 'cut' || c.joint === 'break');
      if (cut) k2.ref = rim(cut);
      const node = new THREE.Group(), shift = k2.center.clone().sub(c0);
      node.position.copy(shift).applyQuaternion(p.node.quaternion).add(p.node.position);
      node.quaternion.copy(p.node.quaternion);
      p.node.parent.add(node);
      const mesh = new THREE.SkinnedMesh(x.geo, skin.material);
      mesh.position.copy(k2.center).negate();
      mesh.layers.set(HIDDEN);
      node.add(mesh);
      const old = skin.skeleton, back = _m.makeTranslation(-shift.x, -shift.y, -shift.z).clone();
      mesh.bind(new THREE.Skeleton([node, ...old.bones.slice(1).map((g) => (g === p.node ? node : g))], old.boneInverses.map((q, k) => (!k || old.bones[k] === p.node ? back.clone().multiply(old.boneInverses[0]) : q.clone()))), skin.bindMatrix.clone());
      const q = { name: k2.name, kind: k2.kind, side: p.side, kit: k2, node, look: p.look, wounds: [], skins: [mesh], ape: p.ape, shift, part: x, charred: p.charred, tunnels: p.tunnels };
      if (p.fire) q.fire = { ...p.fire };
      node.userData.piece = q;
      return q;
    });
    // what is left of the old one
    p.kit = kitFrom(kit, kit.name, kit.kind, root.geo, c0.clone(), [...root.caps, ...root.scraps], root.organs, root.eye);
    p.kit.ref = refOf(kit);
    skin.geometry = root.geo; skin.userData.unburnt = null;
    p.part = root; p.shift = new THREE.Vector3();
    const all = [p, ...made], pieceOf = (x) => all.find((q) => q.part === x);
    // eyes
    if (p.eye) { p.eye.removeFromParent(); p.eye = null; }
    for (const q of all) if (q.kit.eyeGeo) {
      q.eye = new THREE.Mesh(q.kit.eyeGeo, D.EYE_MAT);
      q.eye.position.copy(q.kit.center).negate(); q.eye.userData.organ = 'eye';
      q.node.add(D.batches.add(q.eye));
    }
    // joints, and the skin across them
    for (const j of p.ape.joints) {
      if (j.a !== p && j.b !== p) continue;
      const c = oldCaps.find((e) => e.joint === j.kind), q = c && pieceOf(owner.get(c)), o = j.a === p ? j.b : j.a;
      if (!q || q === p) continue;
      if (j.a === p) j.a = q; else j.b = q;
      if (j.poke && j.a === q) { j.poke.mesh.position.sub(q.shift); q.node.add(j.poke.mesh); }   // (a broken bone sticking out)
      const k = o.kit.slots.indexOf(j.kind) + 1;
      if (k && j.intact) for (const m of o.skins) if (m.skeleton.bones[k] === p.node) { m.skeleton.bones[k] = q.node; m.skeleton.boneInverses[k].premultiply(_m.makeTranslation(-q.shift.x, -q.shift.y, -q.shift.z)); }
    }
    for (const q of all) for (const kind of kit.slots) if (!p.ape.joints.some((j) => j.intact && j.kind === kind && (j.a === q || j.b === q))) D.cutSeam(q, kind);
    // The blade went through the opening of a joint that still holds: the part beyond it was closed by this one, and is
    // open now where the cut took that away (Shady, Dec 23: "you can see the inside and its air"). It gets its face there.
    for (const j of p.ape.joints) {
      if (broken || !j.intact || j.kind === 'mid' || !through.has(j.kind) || !(all.includes(j.a) || all.includes(j.b))) continue;
      const o = all.includes(j.a) ? j.b : j.a, f = !o.faces?.[j.kind] && o.kit.caps.find((c) => c.joint === j.kind);
      if (!f) continue;
      const g = face(o, f, j.kind, false, true);
      g.userData.plug = true;
      g.scale.setScalar(0.9);   // (a little smaller and further in: the skin over the joint bends, this doesn't)
      g.position.addScaledVector(f.n, -0.008);
    }
    // faces that were open already go along, or are made again where the cut went through them
    const faces = p.faces ?? {};
    p.faces = {};
    for (const [kind, g] of Object.entries(faces)) {
      const c = g.userData.cap, x = c && owner.get(c);
      if (c?.joint === 'cut' && x && !x.caps.includes(c)) {   // an older cut, cut again: made anew below, on both sides
        g.removeFromParent();
        for (const m of g.userData.flat ?? []) m.removeFromParent();
        continue;
      }
      const touched = c && (c.joint === 'mid' ? parts.filter((e) => e.caps.some((f) => f.joint === 'mid')).length > 1 || !x?.caps.includes(c) : false);
      if (touched) {
        g.removeFromParent();
        for (const m of g.userData.flat ?? []) m.removeFromParent();
        for (const q of all) for (const f of q.kit.caps) if (f.joint === c.joint && !q.faces?.[kind]) face(q, f, kind, false, g.userData.clean);
        continue;
      }
      const q = (x && pieceOf(x)) ?? p;
      if (q !== p) for (const o of g.userData.flat ?? [g]) { o.position.sub(q.shift); q.node.add(o); }
      (q.faces ??= {})[kind] = g;
    }
    // bones to stab with, blood, holes
    const bl = p.blades ?? [], ws = p.wounds, sh = p.shapes ?? [];
    p.blades = null; p.wounds.length = 0; p.shapes = [];
    const nearest = (pt) => { const s = pt.dot(n) + c0.dot(n) - d > 0 ? 1 : -1; let best = p, bd = Infinity; for (const q of all) { const e = nearestTo(q.kit.meshes[0].geo, _v.copy(pt).add(c0)) + (q.part.side * s < 0 ? 0.0004 : 0); if (e < bd) { bd = e; best = q; } } return best; };
    for (const e of bl) { const q = nearest(e.base); e.base.sub(q.shift); e.tip.sub(q.shift); (q.blades ??= []).push(e); if (q !== p && e.stub.parent?.parent !== q.node) { /* (it went with its face) */ } }
    for (const w of ws.splice(0)) { const q = nearest(w.artery ?? w.pts[0]); for (const pt of w.pts) pt.sub(q.shift); w.artery?.sub(q.shift); w.piece = q; q.wounds.push(w); }
    for (const s of sh) {
      const q0 = nearest(_v2.set(s.pos[0], s.pos[1], s.pos[2]).clone()), two = cutShape(s, n, d, c0);
      const put = (e, q) => { if (!e) return; const pos = Float32Array.from(e.pos); for (let i = 0; i < pos.length; i += 3) { pos[i] -= q.shift.x; pos[i + 1] -= q.shift.y; pos[i + 2] -= q.shift.z; } (q.shapes ??= []).push({ pos, nor: e.nor, col: e.col, uv: e.uv, idx: e.idx, hole: e.hole }); q.redraw = true; };
      if (!two.up || !two.down || !deep) put(s, q0);
      else { put(two.up, all.find((q) => q.part.side > 0) ?? q0); put(two.down, all.find((q) => q.part.side < 0) ?? q0); }
    }
    p.redraw = true;
    // heart, organs, the new faces
    if (H && !p.ape.heartCut) { const q = pieceOf(heartSide); if (q !== p) { H.piece = q; H.mesh.position.sub(q.shift); q.node.add(H.mesh); } }
    const was = p.organsShown, cutNo = (p.ape.cutNo = (p.ape.cutNo ?? 0) + 1);
    p.organsShown = false; p.midFace = null; p.openCaps = null;
    for (const q of all) {
      let hollow = false, k = 0;
      for (const f of q.kit.caps) if (f.joint === 'cut' && !f.done) {
        f.done = true; f.clean ??= !rough;
        face(q, f, `cut${cutNo}_${k++}`, !f.old);
        if (f.big || f.ring) hollow = true;
      }
      if (was || (hollow && HOLLOW[q.kind])) show(q);
      if (H && !p.ape.heartCut && H.piece === q) q.midFace?.organs.push(H.mesh);
      // at the wrist the hand's cuff and the end of the forearm lie over each other: neither may stick out of the cut
      for (const j of p.ape.joints) if (j.intact && j.kind === 'wrist' && (j.a === q || j.b === q)) for (const f of q.kit.caps) if (f.done && q.kit.marks.wrist && f.origin.distanceTo(q.kit.marks.wrist) < 0.075) D.trimPastCut(j.a === q ? j.b : j.a, f);
      if (openMid || q.faces?.mid) { const f = q.kit.caps.find((e) => e.joint === 'mid'); if (f) (q.openCaps ??= []).push(f); if (q.midFace) q.midFace.group = q.faces?.mid ?? null; }
      q.node.updateMatrixWorld(true);
      if (q.tunnels) for (const g of new Set(Object.values(q.faces ?? {}))) if (g.userData.cap && !g.children.some((m) => m.userData.shot) && !g.userData.flat) D.crater(q, g.userData.cap, g);
      q.up = q.part.side;
      delete q.part;
    }
    for (const L of R.loops) L.done = true;
    b.pieces.push(...made);
    const link = b.rag?.linkByPiece.get(p);
    if (link) for (const q of made) b.rag.linkByPiece.set(q, link);
    return { p, made, deep, root: root.side, on: new Map([...owner].map(([c, x]) => [c.joint, x.side])) };
  }

  // a face of flesh over a cut. fresh: it was just made (blood in the fur round it, and it bleeds)
  function face(q, cap, kind, fresh, clean = cap.clean) {
    const g = D.apeCap(cap, !!clean);
    g.position.sub(q.kit.center);
    g.userData.cap = cap;
    q.node.add(g);
    g.children.forEach(D.batches.add);
    (q.faces ??= {})[kind] = g;
    if (cap.holes.length > (cap.plain ?? 0)) (q.openCaps ??= []).push(cap);
    if (!fresh) return g;
    D.stainNear(q, cap);
    const c2 = cap.outline.reduce((a, e) => a.add(e), new THREE.Vector2()).divideScalar(cap.outline.length), pts = [];
    for (let i = 0; i < 10; i++) pts.push(solid(cap, cap.outline[(Math.random() * cap.outline.length) | 0].clone().lerp(c2, rnd(0.1, 0.9))).sub(q.kit.center));
    q.wounds.push({ piece: q, pts, artery: pts[0].clone(), n: cap.n.clone(), big: cap.big, fresh: true, spurt: cap.big ? 1 : 0.5, area: Math.abs(areaOf(cap.outline)) });
    return g;
  }
  // what is inside, where the cut let you look in
  function show(q) {
    q.organsShown = true;
    const cap = (q.openCaps ?? [])[0], list = [];
    for (const o of q.kit.organs) {
      const m = new THREE.Mesh(o.geo, o.mat);
      m.position.copy(q.kit.center).negate();
      if (cap) m.position.addScaledVector(cap.n, 0.0008);
      m.userData.organ = o.organ; m.userData.tissue = o.tissue;
      if (o.organ === 'heart' && q.ape.heart) continue;
      q.node.add(D.batches.add(m));
      list.push(m);
    }
    q.midFace = { group: q.faces?.mid ?? null, organs: list };
    const heart = list.filter((m) => m.userData.organ === 'heart');
    if (heart.length) { heart.forEach(D.batches.remove); D.organs.makeHeart(q, heart); }
  }

  // ---------- a cut through a body ----------
  const reach = (op) => (L) => {   // did the blade get through this outline?
    let lo = Infinity, hi = -Infinity;
    for (const p of L.pts) { const t = _v.subVectors(p, op.q).dot(op.a); lo = Math.min(lo, t); hi = Math.max(hi, t); }
    return Math.min(hi, op.hi) - Math.max(lo, op.lo) > 0.5 * (hi - lo);
  };
  const isMid = (L) => [...L.caps].some((c) => c.joint === 'mid');
  // what a cut would go through: { area (m2), mid: does it go on into the other half } or null
  function section(p, op) {
    const S = sectionOf(p.skins[0].geometry, op.n, op.n.dot(op.q), p.kit.caps, reach(op));
    return S.length ? { area: S.reduce((a, L) => a + L.area, 0), mid: S.some(isMid) } : null;
  }
  // op: { d: the ape, t: tag, p: part names, n, q: the plane (model frame of those parts), a, lo, hi: the blade's line in
  // it, v: the way things fly (world), k: 0 a blade, 1 a shotgun, 2 and 3 a broken bone (gore/breaks.js) }
  const R3 = (v, k) => [Math.round(v.x * k), Math.round(v.y * k), Math.round(v.z * k)];
  const pack = (o) => [o.d, o.t, o.p.join(','), 3, ...R3(o.n, 1e4), ...R3(o.q, 1e4), ...R3(o.a, 1e4), Math.round(o.lo * 1e3), Math.round(o.hi * 1e3), ...R3(o.v, 100), o.k];
  const unpack = (r) => ({ d: r[0], t: r[1], p: String(r[2]).split(','), n: new THREE.Vector3(r[4], r[5], r[6]).normalize(), q: new THREE.Vector3(r[7], r[8], r[9]).multiplyScalar(1e-4), a: new THREE.Vector3(r[10], r[11], r[12]).normalize(), lo: r[13] / 1e3, hi: r[14] / 1e3, v: new THREE.Vector3(r[15], r[16], r[17]).multiplyScalar(0.01), k: r[18] });
  function run(op, { remote = false, quiet = false } = {}) {
    if (op.k >= 2) return D.breaks().run(op, { quiet });   // a bone that breaks, the skin stays whole
    const parts = op.p.map((name) => D.findPiece(op.d, name)).filter(Boolean), b = parts[0] && D.bodyOfPiece(parts[0]);
    if (!b || b.ape.joints.length > 60 || b.ape.total > MAX_PIECES) return null;
    const body = b, d = op.n.dot(op.q), hit = reach(op);
    body.obj.updateMatrixWorld(true);
    D.unstretch(body);
    const held = [body.primary, body.secondary].filter((h) => h?.piece).map((h) => [h, h.piece]), done = [];
    let i = 0;
    rough = op.k === 1;
    for (const p of parts) { if (D.bodyOfPiece(p) !== body) continue; const r = slicePart(body, p, op.n, d, i ? isMid : hit, op.t + (i ? 'x' : ''), done[0]); i++; if (r) done.push(r); }
    if (!done.length) return null;
    const ape = body.ape;
    ape.open = true;
    ape.total = (ape.total ?? 10) + done.reduce((a, r) => a + r.made.length, 0);
    // left and right still hang together down the middle, on both sides of the cut
    if (done.length > 1) {
      const all = done.map((r) => [r.p, ...r.made]), was = ape.joints.find((j) => j.kind === 'mid' && j.intact && all.flat().includes(j.a) && all.flat().includes(j.b));
      if (was) {
        const has = (q) => q.kit.caps.some((c) => c.joint === 'mid'), pairs = all[0].flatMap((x) => all[1].filter((y) => x.up === y.up && has(x) && has(y)).map((y) => (x.side === 'L' ? [x, y] : [y, x])));
        pairs.forEach(([a, e], i) => { if (i) ape.joints.push({ name: `mid~${op.t}${i}`, kind: 'mid', a, b: e, intact: true }); else { was.a = a; was.b = e; } });
        if (!pairs.length) was.intact = false;
      }
    }
    for (const h of held) { let bd = Infinity; const o = h[1]; for (const r of done) if (r.p === o || r.made.includes(o)) for (const q of [r.p, ...r.made]) { const e = q.kit.box.distanceToPoint(q.node.worldToLocal(_v.copy(h[0].pos))); if (e < bd) { bd = e; h[1] = q; } } }
    // what it does to the ape
    const big = done.some((r) => r.deep && (r.p.kind === 'torso' || r.p.kind === 'belly') && r.made.some((q) => q.kit.box.getSize(_v).length() > 0.16)), skull = done.some((r) => r.deep && r.p.kind === 'head' && r.made.some((q) => q.kit.box.getSize(_v).length() > 0.13));
    const push = op.v.clone();
    if ((big || skull) && !ape.dead) D.wounds.kill(body);
    else if (!ape.dead && !quiet) ape.hurt = (ape.hurt ?? 0) + 0.5;
    const list = D.splitApe(body);
    if (list.length === 1 && list[0] === body) { for (const [h, p] of held) h.piece = p; D.rebuildRag(body); }   // (only a sliver came off)
    for (const nb of list) { nb.wounds = nb.pieces.flatMap((q) => q.wounds); if (nb.wounds.length && !quiet) nb.bleed = D.BLEED_TIME; }
    if (!quiet) fx(done, list, op, big);
    if (big && !ape.gutsOut) spill(done, quiet);
    if (list.length > 1) D.afterCut(body, list, held, { push, remote, quiet, slice: true });
    if (!remote && !ape.dead) for (const r of done) for (const q of [r.p, ...r.made]) { const B = D.bodyOfPiece(q), w = B?.pieces.some((x) => x.kind === 'torso') && q.wounds.at(-1); if (w) D.react.hit(B, q, w.pts[0], w.n, { pain: 0.5 + 1.9 * clamp(w.area / 0.0035, 0, 1), k: 0.4 + 1.6 * clamp(w.area / 0.003, 0, 1) }); }
    ape.lastCut = done;
    return { list, done, big };
  }
  function fx(done, list, op, big) {
    const at = done[0].p.node.getWorldPosition(new THREE.Vector3());
    let bone = false;
    for (const r of done) for (const q of [r.p, ...r.made]) for (const w of q.wounds) {
      if (!w.fresh) continue;
      w.fresh = false;
      const n = w.n.clone().applyQuaternion(q.node.getWorldQuaternion(_q)), k = clamp(w.area / 0.012, 0.15, 1.6);
      D.gush(w, 0.75 * k, op.v);
      for (let i = 0; i < Math.round(0.4 + 2.2 * k); i++) D.spawnGib(q.node.localToWorld(_v.copy(w.pts[i])), n.clone().multiplyScalar(rnd(0.6, 2)).addScaledVector(op.v, 0.3).add(_v2.set(rnd(-0.5, 0.5), rnd(0, 0.9), rnd(-0.5, 0.5))));
      at.copy(q.node.localToWorld(_v.copy(w.pts[0])));
      if (w.area > 0.0012) bone = true;
    }
    // a few threads still hold the two sides for a moment
    for (const r of done) for (const q of r.made) {
      const w = q.wounds.at(-1), A = D.bodyOfPiece(r.p), B = D.bodyOfPiece(q);
      if (!w || !A || !B || A === B) continue;
      for (const kind of w.area > 0.004 ? ['vessel', 'vessel', 'flesh', 'tendon'] : ['flesh', 'vessel']) { const pb = w.pts[(Math.random() * w.pts.length) | 0]; D.addStrand(A, pb.clone().add(q.kit.center).sub(r.p.kit.center), B, pb.clone(), { na: r.p.node, nb: q.node, kind }); }
    }
    if (bone || op.k) D.playSound('chopped', at, big ? 1.2 : 0.85, big ? 0.8 : 1.1); else D.playSound('slice', at, 0.9);
  }
  // a body cut through the belly: the intestines slide out of both faces
  function spill(done, quiet) {
    const g = D.wounds.findSpots().guts, r = done.find((e) => e.deep && e.p.organsShown);
    if (!r) return;
    const low = [r.p, ...r.made].map((q) => [q, (q.openCaps ?? []).find((c) => c.joint === 'cut' && c.big)]).filter((e) => e[1]);
    if (!low.length || !low.some(([, c]) => c.origin.y > g.min.y - 0.05 && c.origin.y < g.max.y + 0.1)) return;
    const ape = r.p.ape;
    ape.gutsOut = true;
    for (const e of done) for (const q of [e.p, ...e.made]) if (q.midFace) { for (const m of q.midFace.organs) if (m.userData.organ === 'small_intestine') m.removeFromParent(); q.midFace.organs = q.midFace.organs.filter((m) => m.userData.organ !== 'small_intestine'); }
    for (const [q, c] of low) { q.node.updateWorldMatrix(true, false); D.guts.pour(q.node, c.origin.clone().sub(q.kit.center).addScaledVector(c.n, -0.01), c.n, q.kit.box, { count: 2, len: 1.2, wide: 0.034, secs: 6, push: 0.5, quiet }); }
  }

  // you cut: here, and for the others
  function cut(op) {
    op.t ??= `${(D.NET.roster?.()?.me ?? 0).toString(36)}${(++tags).toString(36)}`;
    const first = D.findPiece(op.d, op.p[0]), b = first && D.bodyOfPiece(first);
    if (b && op.k < 2 && D.tearing.tearOf(b)) D.tearing.finish(b);   // (half torn already: that gives first)
    const o = unpack(pack(op)), r = run(o);
    if (r) { D.NET.onCut?.(pack(op)); for (const nb of r.list) if (!nb.pinned) D.NET.ownBody?.(nb); }
    return r;
  }
  return { cut, run, pack, unpack, section, slicePart, axisOf, KIND };
}
