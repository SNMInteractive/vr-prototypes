// Tearing a body in half like a piece of cloth (Shady, Dec 22: "make it so when you go to rip someone in half
// the body slowely tears like a piece of cloth"). It used to split in one go once your hands were far enough
// apart. Now a rip starts between your hands and runs up and down the middle, a few stitches at a time, only
// while you keep pulling: the harder you pull, the faster it runs (T_ below). The two sides bow out where you
// hold them, threads of flesh stretch across the gap and pop, and you see what is inside before the last bit
// gives and the halves come apart. Let go half way and the body stays torn that far; take hold again to go on.
// How far it is torn follows how far your hands have pulled outward, and how fast it gets there follows how fast
// they move (Shady, Dec 22: "it tears depending on the speed and tears more as your hand pulls outward"): pull
// slowly and it goes stitch by stitch, hold still and it stops, yank and it rips open at once.
//
// How: each side of the body has a row of points up its middle (Y0, one every H m) that say how far the cut
// edge has moved out there. The skin follows them as bones (its shader already bends skin), the cut faces, ribs
// and spine are bent here on the processor, and the soft organs ride on the nearest bone. Everything is in the
// model's frame: x across (the cut is x = 0), y up.
import * as THREE from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { MEAT } from './meat.js';
import { round } from './face.js';

const Y0 = -0.04, N = 16, H = 0.062;       // the row of points: from under the seat to over the head
export const T_ = {
  start: 0.09,          // m your hands move apart before the first stitch goes
  reach: 0.44,          // m more by the time all of it is torn
  slow: 0.05, fast: 9,  // m/s each end of the rip runs: hands that barely move / at the very most
  speed: 2.7,           // m/s more per m/s your hands move apart
  give: 0.9,            // m/s more per m of pull past what it needs
  yank: 0.11,           // m of pull a hand speed of 1 m/s counts as on top (a jerk tears further than a slow pull)
  stitch: [0.018, 0.042], hold: [0.05, 0.16],   // it runs this far (m), then a stitch holds it this long (s; a fast pull rips straight through)
};
const SLOPE = 0.95;     // the edges lean out this much at most near an end of the rip
const STIFF = { swing: 0.05, twist: 0.05 };
const THREADS = 130, RINGS = 5, SIDES = 5;
const smooth = THREE.MathUtils.smoothstep, clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const rnd = (a, b) => a + Math.random() * (b - a);
const yOf = (k) => Y0 + k * H;

// D: what it needs of the game (index.html): scene, M, spatter (blood on skin), emitBlood, playSound, pulse, spawnGib, bodyOfPiece,
// openFace(joint), ripApe, BLOOD_STAIN, gravity(), send(msg)
export function createTearing(D) {
  const { scene } = D;
  const tears = [];    // { pieces, sides: { L, R }, lo, hi: what tears, yt, yb: the ends of the rip, gy: where it began, pull, ... }
  const loose = [];    // sides of bodies torn apart, still wobbling back into shape
  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);

  // ---------- the row of points ----------
  const newSide = (S, s) => ({ S, s, x: new Float32Array(N), v: new Float32Array(N), dy: new Float32Array(N), cos: new Float32Array(N).fill(1), sin: new Float32Array(N), pieces: [], calm: 0 });
  // turn of the points (from their neighbours), then where model point (x, y, z) goes on this side
  function turnSide(side) {
    for (let k = 0; k < N; k++) {
      const a = Math.max(0, k - 1), b = Math.min(N - 1, k + 1), t = clamp((side.x[b] - side.x[a]) / ((b - a) * H), -1.2, 1.2), l = Math.hypot(1, t);
      side.cos[k] = 1 / l; side.sin[k] = -side.s * t / l;
    }
  }
  function bend(side, x, y, z, out) {
    const u = clamp((y - Y0) / H, 0, N - 1.001), k = u | 0, f = u - k;
    let ox = 0, oy = 0;
    for (let i = 0; i < 2; i++) {
      const j = k + i, w = i ? f : 1 - f, dy = y - yOf(j), c = side.cos[j], s = side.sin[j];
      ox += w * (side.s * side.x[j] + c * x - s * dy);
      oy += w * (yOf(j) + side.dy[j] + s * x + c * dy);
    }
    return out.set(ox, oy, z);
  }
  const boneAt = (p, y) => p.peel.bones[clamp(Math.round((y - Y0) / H) - p.peel.k0, 0, p.peel.bones.length - 1)];

  // ---------- getting a body part ready ----------
  // the skin follows two of the points (or the part across a joint, as before)
  function skinAttrs(kit, i, k0, k1, slots) {
    kit.peelSkin ??= [];
    if (kit.peelSkin[i]) return kit.peelSkin[i];
    const g = kit.meshes[i].geo, pos = g.attributes.position, si0 = g.attributes.skinIndex, sw0 = g.attributes.skinWeight, n = pos.count;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    // the arm hangs on one point (joinSeams): the skin that runs into it turns to that one too, or it would come open there
    const arm = kit.slots.indexOf('shoulder') + 1, cap = arm && kit.caps.find((q) => q.joint === 'shoulder'), kA = arm ? clamp(Math.round((cap.origin.y - Y0) / H) - k0, 0, k1 - k0) : 0;
    for (let v = 0; v < n; v++) {
      const u = clamp((pos.getY(v) - Y0) / H, 0, N - 1.001), k = u | 0, f = u - k, own = sw0.getX(v);
      si[v * 4] = 1 + slots + k - k0; si[v * 4 + 1] = si0.getY(v); si[v * 4 + 2] = 2 + slots + k - k0;
      const to = arm && si0.getY(v) === arm ? smooth(sw0.getY(v), 0, 0.42) : 0;
      si[v * 4 + 3] = 1 + slots + kA;
      sw[v * 4] = own * (1 - f) * (1 - to); sw[v * 4 + 1] = sw0.getY(v); sw[v * 4 + 2] = own * f * (1 - to); sw[v * 4 + 3] = own * to;
    }
    return (kit.peelSkin[i] = { si: new THREE.Uint16BufferAttribute(si, 4), sw: new THREE.BufferAttribute(sw, 4) });
  }
  function readyPart(p, side) {
    const c = p.kit.center, lo = p.kit.box.min.y + c.y, hi = p.kit.box.max.y + c.y;
    const k0 = clamp(Math.floor((lo - Y0) / H), 0, N - 2), k1 = clamp(Math.floor((hi - Y0) / H) + 1, k0 + 1, N - 1);
    const kids = [...p.node.children], bones = [];
    for (let k = k0; k <= k1; k++) { const g = new THREE.Group(); g.userData.k = k; p.node.add(g); bones.push(g); }
    p.peel = { side, k0, bones, cpu: [], stain: [], bent: new Map() };
    side.pieces.push(p);
    p.node.updateMatrixWorld(true);
    let i = 0;
    for (const m of kids) {
      if (m.isSkinnedMesh) {
        const at = skinAttrs(p.kit, i++, k0, k1, p.kit.slots.length), geo = m.geometry.clone();
        geo.setAttribute('skinIndex', at.si); geo.setAttribute('skinWeight', at.sw);
        geo.userData = { ...geo.userData, shared: false };   // (a clone shares its userData with what it was made from)
        if (!m.geometry.userData.shared) m.geometry.dispose();
        m.geometry = geo;
        const old = m.skeleton;
        m.skeleton = new THREE.Skeleton([...old.bones, ...bones], [...old.boneInverses, ...bones.map(() => old.boneInverses[0].clone())]);
        old.dispose();
        stainList(p, m);
      } else {   // eyes, wounds, the stump of a missing arm: they ride on the nearest point
        const y = new THREE.Box3().setFromObject(m).getCenter(_v).applyMatrix4(_m.copy(p.node.matrixWorld).invert()).y + c.y;
        boneAt(p, y).add(m);
      }
    }
  }
  // it has stopped moving: an ordinary part again, drawn with all the others (gore/batch.js), nothing left to bend
  function straight(p) {
    const P = p.peel;
    if (!P) return;
    p.peel = null;
    P.side.pieces = P.side.pieces.filter((q) => q !== p);
    for (const g of P.bones) { for (const m of [...g.children]) p.node.add(m); g.removeFromParent(); }
    p.skins.forEach((m, i) => {
      const from = p.kit.meshes[i].geo.attributes, old = m.skeleton, n = 1 + p.kit.slots.length;
      m.geometry.setAttribute('skinIndex', from.skinIndex); m.geometry.setAttribute('skinWeight', from.skinWeight);
      m.skeleton = new THREE.Skeleton(old.bones.slice(0, n), old.boneInverses.slice(0, n));
      old.dispose();
    });
    for (const j of p.ape.joints) for (const o of [j.a, j.b]) if (o !== p) for (const m of o.skins) m.skeleton.bones.forEach((g, k) => { if (P.bones.includes(g)) m.skeleton.bones[k] = p.node; });
    for (const [m, geo] of P.bent) if (m.parent) { m.geometry = geo; D.batches.add(m); }
    p.node.updateMatrixWorld(true);
  }
  // skin blended across a joint follows the point it is next to on the other part
  function joinSeams(b, pieces) {
    for (const j of b.ape.joints) {
      if (!j.intact || j.kind === 'mid') continue;
      for (const [p, o] of [[j.a, j.b], [j.b, j.a]]) {
        if (!o.peel || !b.pieces.includes(p) || !pieces.includes(o)) continue;
        const slot = p.kit.slots.indexOf(j.kind) + 1, cap = o.kit.caps.find((q) => q.joint === j.kind);
        if (!slot || !cap) continue;
        for (const m of p.node.children) if (m.isSkinnedMesh) m.skeleton.bones[slot] = boneAt(o, cap.origin.y);
      }
    }
  }
  // blood soaks the fur along the rip as it runs: which corners, and what colour they go
  function stainList(p, mesh) {
    const pos = mesh.geometry.attributes.position, col = mesh.geometry.attributes.color, base = mesh.material.color;
    if (!col) return;
    const tint = [D.BLOOD_STAIN.r / base.r, D.BLOOD_STAIN.g / base.g, D.BLOOD_STAIN.b / base.b].map((x) => Math.min(1, x)), list = [];
    const fade = rnd(0.04, 0.065);
    for (let i = 0; i < pos.count; i++) {
      const d = Math.abs(pos.getX(i));
      if (d < fade + 0.02) { const k = (1 - smooth(d, 0.006, fade + Math.random() * 0.02)) * 0.95; if (k > 0.02) list.push({ i, y: pos.getY(i), k }); }
    }
    p.peel.stain.push({ col, tint, list });
  }
  function stainTo(T) {
    for (const p of T.pieces) for (const s of p.peel.stain) {
      let any = false;
      for (let n = s.list.length - 1; n >= 0; n--) {
        const e = s.list[n];
        if (e.y < T.yb - 0.012 || e.y > T.yt + 0.012) continue;
        for (let c = 0; c < 3; c++) s.col.array[e.i * 3 + c] = Math.min(s.col.array[e.i * 3 + c], 1 + (s.tint[c] - 1) * e.k);
        s.list[n] = s.list[s.list.length - 1]; s.list.pop();
        any = true;
      }
      if (any) s.col.needsUpdate = true;
    }
  }
  // the cut face and the organs behind it (index.html openFace made them, straight): the face in small pieces so
  // it can bend, and only as much of it as is torn open
  const cutter = new TessellateModifier(0.045, 5);
  function readyFace(p) {
    const { group, organs } = p.midFace, c = p.kit.center, meshes = [];
    group.updateMatrix();
    group.traverse((o) => { if (o.isMesh) meshes.push(o); });
    const made = (p.kit.peelFace ??= []);   // (cut up once per part: every ape's is the same)
    meshes.forEach((m, i) => {
      const own = m.userData.shot;   // (a bullet's way through: only this ape has it)
      if (own || !made[i]) {
        m.updateMatrix();
        let geo = m.geometry.clone().applyMatrix4(_m.multiplyMatrices(group.matrix, m.matrix)).translate(c.x, c.y, c.z);
        geo.computeBoundingBox();
        if (!geo.userData.fine && geo.boundingBox.max.y - geo.boundingBox.min.y >= 0.05) geo = cutter.modify(geo);
        geo.userData.shared = true;
        made[i] = geo;
      }
      const at = made[i];
      if (own) delete made[i];
      D.batches.remove(m);   // (it bends every frame now: it draws itself)
      p.peel.bent.set(m, at);
      m.geometry = at.clone();
      m.geometry.userData = { ...m.geometry.userData, shared: false };
      m.position.copy(c).negate(); m.quaternion.identity(); m.scale.set(1, 1, 1);
      m.frustumCulled = false;
      p.node.add(m);
      cpuMesh(p, m, at, true);
    });
    group.removeFromParent();
    group.userData.flat = meshes;   // (they lie in the part itself now)
    for (const m of organs) {
      const own = m.geometry;
      if (/bone|cartilage/i.test(m.userData.tissue ?? '')) { D.batches.remove(m); p.peel.bent.set(m, own); m.geometry = own.clone(); m.geometry.userData = { ...m.geometry.userData, shared: false }; m.frustumCulled = false; cpuMesh(p, m, own, false); }
      else { own.computeBoundingBox(); boneAt(p, own.boundingBox.getCenter(_v).y).add(m); }
    }
  }
  // from: the geometry this one is a copy of; it keeps where every corner starts
  const starts = new WeakMap();
  function cpuMesh(p, mesh, from, clip) {
    const pos = mesh.geometry.attributes.position, nor = mesh.geometry.attributes.normal;
    pos.setUsage(THREE.DynamicDrawUsage); nor.setUsage(THREE.DynamicDrawUsage);
    let o = starts.get(from);
    if (!o) {
      const n = pos.count, at = new Uint8Array(n), f = new Float32Array(n);   // between which two points each corner is
      for (let i = 0; i < n; i++) { const u = clamp((pos.getY(i) - Y0) / H, 0, N - 1.001); at[i] = u; f[i] = u - at[i]; }
      starts.set(from, (o = { p0: Float32Array.from(pos.array), n0: Float32Array.from(nor.array), at, f }));
    }
    p.peel.cpu.push({ pos, nor, ...o, clip });
  }
  // (the same as bend(), for 20,000 corners a frame: per point of the row a turn C, S and a shift A, B)
  const bA = new Float32Array(N), bB = new Float32Array(N);
  function bendMeshes(p, lo, hi) {
    const side = p.peel.side, C = side.cos, S = side.sin;
    for (let k = 0; k < N; k++) { const y = yOf(k); bA[k] = side.s * side.x[k] + S[k] * y; bB[k] = y + side.dy[k] - C[k] * y; }
    for (const m of p.peel.cpu) {
      const P = m.pos.array, Q = m.nor.array, a = m.p0, b = m.n0, at = m.at, F = m.f, clip = m.clip;
      for (let v = 0, i = 0, n = at.length; v < n; v++, i += 3) {
        let x = a[i];
        let y = a[i + 1], k = at[v], f = F[v];
        if (clip && (y < lo || y > hi)) { y = y < lo ? lo : hi; let u = (y - Y0) / H; u = u < 0 ? 0 : u > N - 1.001 ? N - 1.001 : u; k = u | 0; f = u - k; x = 0; }   // (what is still closed: folded into a line)
        const j = k + 1, c = C[k] + f * (C[j] - C[k]), s = S[k] + f * (S[j] - S[k]), nx = b[i], ny = b[i + 1];
        P[i] = bA[k] + f * (bA[j] - bA[k]) + c * x - s * y;
        P[i + 1] = bB[k] + f * (bB[j] - bB[k]) + s * x + c * y;
        Q[i] = c * nx - s * ny; Q[i + 1] = s * nx + c * ny;
      }
      m.pos.needsUpdate = m.nor.needsUpdate = true;
    }
  }
  // bones, bent meshes and the shoulders (the arms hang from where the body has moved to)
  function applySide(side, lo, hi) {
    turnSide(side);
    for (const p of side.pieces) {
      const c = p.kit.center;
      for (const g of p.peel.bones) {
        const k = g.userData.k, C = side.cos[k], S = side.sin[k], dx = c.x, dy = c.y - yOf(k);
        g.position.set(side.s * side.x[k] + C * dx - S * dy - c.x, yOf(k) + side.dy[k] + S * dx + C * dy - c.y, 0);
        g.quaternion.setFromAxisAngle(Z, Math.atan2(S, C));
      }
      p.node.updateMatrixWorld(true);
      bendMeshes(p, lo, hi);
      if (p.kind !== 'torso') continue;
      const b = D.bodyOfPiece(p), L = b?.rag?.linkByPiece.get(p);
      if (L) for (const J of b.rag.joints) if (J.kind === 'shoulder' && J.A === L && J.B.parts[0].piece.side === p.side) bend(side, J.anchor.x, J.anchor.y, J.anchor.z, J.rA).sub(L.cm);
    }
  }

  // a dummy still on its spot (it tears by itself: a click on the page) has no ragdoll that keeps its arms on: they bend at
  // the elbow here as the shoulder moves, the hand stays where it is, or comes along when it can't reach any more
  const _s0 = new THREE.Vector3(), _s1 = new THREE.Vector3(), _e0 = new THREE.Vector3(), _e1 = new THREE.Vector3(), _w0 = new THREE.Vector3(), _w1 = new THREE.Vector3(), _pq = new THREE.Quaternion(), _rot = new THREE.Quaternion();
  function bendArms(T, b) {
    for (const t of T.pieces) {
      if (t.kind !== 'torso') continue;
      const J = (kind) => b.rag.joints.find((j) => j.kind === kind && j.B.parts[0].piece.side === t.side), sh = J('shoulder'), el = J('elbow'), wr = J('wrist');
      if (!sh || !el) continue;
      const parts = [el.A, el.B, wr?.B].filter(Boolean).map((L) => L.parts[0].piece);
      const at = (p, v, out) => p.node.localToWorld(out.copy(v).sub(p.kit.center));
      const A = (T.arms ??= {})[t.side] ??= { rest: parts.map((p) => ({ p, x: p.node.getWorldPosition(new THREE.Vector3()), q: p.node.getWorldQuaternion(new THREE.Quaternion()) })),
        s: at(parts[0], sh.anchor, new THREE.Vector3()), e: at(parts[0], el.anchor, new THREE.Vector3()), w: at(parts[1], (wr ?? el).anchor, new THREE.Vector3()) };
      if (!wr) A.w.copy(A.rest[1].x);
      t.node.localToWorld(bend(t.peel.side, sh.anchor.x, sh.anchor.y, sh.anchor.z, _s1).sub(t.kit.center));
      const up = A.s.distanceTo(A.e), fo = A.e.distanceTo(A.w), d = _s1.distanceTo(A.w), reach = Math.min(d, (up + fo) * 0.998);
      _w1.copy(_s1).lerp(A.w, reach / d);
      _w0.subVectors(_w1, _s1).divideScalar(reach);          // from the shoulder to the hand
      const along = clamp((up * up - fo * fo + reach * reach) / (2 * reach), -up, up);
      _e0.subVectors(A.e, _s1).addScaledVector(_w0, -_e0.dot(_w0)).normalize();     // the way the elbow points
      _e1.copy(_s1).addScaledVector(_w0, along).addScaledVector(_e0, Math.sqrt(Math.max(0, up * up - along * along)));
      A.rest.forEach(({ p, x, q }, i) => {
        if (i < 2) _rot.setFromUnitVectors(_s0.subVectors(i ? A.w : A.e, i ? A.e : A.s).normalize(), _w0.subVectors(i ? _w1 : _e1, i ? _e1 : _s1).normalize()); else _rot.identity();
        p.node.position.copy(_v.subVectors(x, i > 1 ? A.w : A.e).applyQuaternion(_rot).add(i > 1 ? _w1 : _e1));
        p.node.parent.worldToLocal(p.node.position);
        p.node.quaternion.copy(p.node.parent.getWorldQuaternion(_pq).invert()).multiply(_rot).multiply(q);
      });
    }
    D.ragFromNodes(b);
  }

  // ---------- threads across the rip ----------
  const threadMat = D.M.strand;
  const THREAD_KIND = [MEAT.fat, MEAT.fat, MEAT.along, MEAT.along, MEAT.gut, MEAT.along];
  const threadIndex = (() => {
    const idx = [];
    for (let i = 0; i < RINGS - 1; i++) for (let k = 0; k < SIDES; k++) { const a = i * SIDES + k, b = i * SIDES + (k + 1) % SIDES; idx.push(a, b, a + SIDES, b, b + SIDES, a + SIDES); }
    return idx;
  })();
  function makeThreads(T) {
    const list = [];
    for (const p of T.pieces) {
      if (p.side !== 'L') continue;   // (the same places on both sides)
      const cap = p.kit.caps.find((c) => c.joint === 'mid'), at = (q, r) => list.push({ y: cap.origin.y + cap.u.y * q.x + cap.v.y * q.y, z: cap.origin.z + cap.u.z * q.x + cap.v.z * q.y, r, brk: 0.02 + 0.15 * Math.random() ** 2, t: -1, k: THREAD_KIND[(Math.random() * THREAD_KIND.length) | 0], sag: rnd(-0.4, 1) });
      const n = Math.round(THREADS * (p.kind === 'torso' ? 0.6 : 0.4)), O = cap.outline, mid = O.reduce((a, q) => a.add(q), new THREE.Vector2()).divideScalar(O.length);
      for (let i = 0; i < n; i++) {
        const q = O[((i / n) * O.length + Math.random() * 2) % O.length | 0].clone();
        at(q.lerp(mid, i % 3 ? rnd(0.01, 0.06) : rnd(0.15, 0.6)), rnd(0.0007, 0.0026));
      }
    }
    const geo = new THREE.BufferGeometry(), nv = list.length * RINGS * SIDES, col = new Float32Array(nv * 3), idx = [];
    const uv = new Float32Array(nv * 2), gk = new Float32Array(nv * 4);
    list.forEach((f, i) => {
      const shade = 0.75 + 0.5 * Math.random();
      for (let v = 0; v < RINGS * SIDES; v++) {
        const o = i * RINGS * SIDES + v, r = (v / SIDES) | 0;
        col.set([shade, shade * 0.95, shade * 0.92], o * 3); uv.set([i * 0.37 + r * 0.014, i * 0.21 + round(v / SIDES) * 6.28 * f.r], o * 2); gk.set([f.k, 0, 0, r === 2 ? 0.7 : 0.35], o * 4);
      }
      for (const e of threadIndex) idx.push(e + i * RINGS * SIDES);
    });
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('gk', new THREE.BufferAttribute(gk, 4));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, threadMat);
    mesh.frustumCulled = false;
    scene.add(mesh);
    D.goreDetail(mesh);
    return { list, mesh };
  }
  const _pts = Array.from({ length: RINGS }, () => new THREE.Vector3()), _t = new THREE.Vector3(), _n = new THREE.Vector3(), _bn = new THREE.Vector3();
  function drawThreads(T, dt) {
    const { list, mesh } = T.threads, P = mesh.geometry.attributes.position.array, Q = mesh.geometry.attributes.normal.array;
    const pc = T.pieces.find((p) => p.side === 'L'), frames = {};
    for (const p of T.pieces) if (p.side === 'L') frames[p.kind] = _m2.copy(p.node.matrixWorld).multiply(_m.makeTranslation(-p.kit.center.x, -p.kit.center.y, -p.kit.center.z)).clone();
    let live = 0;
    list.forEach((f, i) => {
      const o0 = i * RINGS * SIDES * 3, W = (f.y > 0.535 ? frames.head : frames.torso) ?? frames[pc.kind];
      let gap = 0;
      const open = f.y > T.yb && f.y < T.yt && f.t < 0.6;
      if (open) { bend(T.sides.L, 0, f.y, f.z, _a); bend(T.sides.R, 0, f.y, f.z, _b); gap = _a.distanceTo(_b); }
      if (!open || gap < 0.003) { P.fill(0, o0, o0 + RINGS * SIDES * 3); return; }
      live++;
      if (f.t < 0 && gap > f.brk) { f.t = 0; T.popped++; }
      _a.applyMatrix4(W); _b.applyMatrix4(W);
      const cut = f.t >= 0, keep = cut ? 0.38 * f.brk * (1 - f.t / 0.6) : 0;
      if (cut) f.t += dt;
      _t.subVectors(_b, _a); const len = _t.length(); _t.divideScalar(len || 1);
      for (let r = 0; r < RINGS; r++) {
        const u = r / (RINGS - 1), q = _pts[r];
        if (!cut) { q.lerpVectors(_a, _b, u); q.y -= Math.sin(Math.PI * u) * Math.max(0, f.brk - gap) * 0.35 * (0.6 + f.sag); }
        else { q.copy(r < 2 ? _a : r > 2 ? _b : _a).addScaledVector(_t, (r < 2 ? r : r > 2 ? r - 4 : 1) * keep * 0.7); if (r === 1 || r === 2 || r === 3) q.y -= keep * 0.7; }
      }
      _n.set(_t.y, -_t.x, 0.3).addScaledVector(_t, -(0.3 * _t.z)); if (_n.lengthSq() < 1e-6) _n.set(0, 0, 1); _n.normalize();
      _bn.crossVectors(_t, _n);
      const thin = cut ? 1 : lerp(1, 0.4, gap / f.brk);
      for (let r = 0; r < RINGS; r++) {
        const w = cut ? (r === 0 || r === 4 ? f.r : 0) : f.r * (r === 0 || r === 4 ? 1.7 : thin);
        for (let k = 0; k < SIDES; k++) {
          const a = k / SIDES * 6.2832, c = Math.cos(a), s = Math.sin(a), o = o0 + (r * SIDES + k) * 3, q = _pts[r];
          const nx = _n.x * c + _bn.x * s, ny = _n.y * c + _bn.y * s, nz = _n.z * c + _bn.z * s;
          P[o] = q.x + nx * w; P[o + 1] = q.y + ny * w; P[o + 2] = q.z + nz * w; Q[o] = nx; Q[o + 1] = ny; Q[o + 2] = nz;
        }
      }
    });
    mesh.geometry.attributes.position.needsUpdate = mesh.geometry.attributes.normal.needsUpdate = true;
    mesh.geometry.setDrawRange(0, live ? Infinity : 0);
  }
  function dropThreads(T) { if (!T.threads) return; T.threads.mesh.removeFromParent(); T.threads.mesh.geometry.dispose(); D.forget(T.threads.mesh); T.threads = null; }

  // ---------- starting ----------
  const tearOf = (b) => (b?.pieces ? tears.find((T) => T.pieces.some((p) => b.pieces.includes(p))) : null);
  // which middle joints of body b give together: the torso's, the head's, or both when they hang together
  function midsOf(b) { return b.ape.joints.filter((j) => j.kind === 'mid' && j.intact && b.pieces.includes(j.a) && b.pieces.includes(j.b)); }
  function begin(b, gy) {
    const old = tearOf(b);
    if (old) return old;
    const mids = midsOf(b);
    if (!mids.length) return null;
    const pieces = mids.flatMap((j) => [j.a, j.b]), sides = {};
    for (const S of ['L', 'R']) sides[S] = newSide(S, Math.sign(pieces.find((p) => p.side === S).kit.center.x) || 1);
    for (const p of pieces) readyPart(p, sides[p.side]);
    joinSeams(b, pieces);
    for (const j of mids) { D.openFace(j, true); readyFace(j.a); readyFace(j.b); }
    const T = { pieces, mids, sides, lo: Infinity, hi: -Infinity, gy, yt: gy, yb: gy, pull: 0, force: 0, far: 0, was: null, v: 0, gape: 0, next: 0, autoT: 0, sent: '', hold: 0, run: 0, popped: 0, drip: 0, base: 0, sendT: 0, snd: 0, auto: 0, net: null, hands: null, age: 0, threads: null };
    rangeOf(T, b);
    T.gy = T.yt = T.yb = clamp(gy, T.lo + 0.08, T.hi - 0.08);
    T.threads = makeThreads(T);
    tears.push(T);
    for (const S of ['L', 'R']) applySide(sides[S], T.yb, T.yt);
    return T;
  }
  function rangeOf(T, b) {   // what of it is still in body b (the head may have come off meanwhile)
    T.lo = Infinity; T.hi = -Infinity;
    for (const p of T.pieces) if (b.pieces.includes(p)) { const c = p.kit.center.y; T.lo = Math.min(T.lo, p.kit.box.min.y + c); T.hi = Math.max(T.hi, p.kit.box.max.y + c); }
  }

  // the head came off a body that is half torn: from then on its tear is one of its own
  function part(T) {
    const own = D.bodyOfPiece(T.pieces[0]), rest = T.pieces.filter((p) => D.bodyOfPiece(p) !== own), b = D.bodyOfPiece(rest[0]);
    T.pieces = T.pieces.filter((p) => !rest.includes(p));
    const sides = {};
    for (const S of ['L', 'R']) {
      const o = T.sides[S], n = (sides[S] = newSide(S, o.s));
      n.x.set(o.x); n.v.set(o.v); n.dy.set(o.dy);
      n.pieces = o.pieces.filter((p) => rest.includes(p)); o.pieces = o.pieces.filter((p) => !rest.includes(p));
      for (const p of n.pieces) p.peel.side = n;
    }
    const U = { ...T, pieces: rest, sides, hands: null, pull: 0, force: 0, auto: 0, net: null, neck: { none: true }, neckLim: null, threads: null, sent: '' };
    dropThreads(T);
    for (const t of b ? [T, U] : [T]) {
      const body = t === T ? own : b;
      if (!body) continue;
      rangeOf(t, body);
      t.gy = clamp(t.gy, t.lo + 0.05, t.hi - 0.05); t.yt = clamp(t.yt, t.gy, t.hi); t.yb = clamp(t.yb, t.lo, t.gy);
      t.threads = makeThreads(t);
    }
    if (b) tears.push(U);
  }

  // two hands are pulling the two sides of b apart: pull m further than when they took hold. True while it tears.
  function pull(b, m, hA, hB) {
    let T = tearOf(b);
    if (!T) {
      if (m < T_.start) return false;
      const y = (h) => (h.ragPt && h.ragLink ? h.ragPt.y + h.ragLink.cm.y : h.piece.kit.center.y);
      T = begin(b, (y(hA) + y(hB)) / 2);
      if (!T) return false;
      T.v = b.pullV ?? 0;
    }
    if (!T.hands) {   // (taking hold again of a half torn body: part of the way is already done)
      T.base = need(T) * 0.6;
      const k = clamp(Math.round((T.gy - Y0) / H), 0, N - 1);
      T.gape = T.sides.L.x[k] + T.sides.R.x[k];
    }
    T.pull = m + T.gape;
    T.far = m + T.base;
    T.hands = [hA, hB];
    T.net = null;
    return true;
  }
  const need = (T) => (T.yt - T.yb < 1e-3 ? 0 : T_.start + T_.reach * (T.yt - T.yb) / (T.hi - T.lo));
  // without hands (the desktop page's click): it tears by itself, as if someone pulled for `secs`
  function auto(b, gy, secs = 2.2) { const T = begin(b, gy); if (T) { T.auto = secs; T.autoT = 0; } return T; }

  // ---------- every frame ----------
  function step(dt) {
    if (dt <= 0) return;
    for (const T of tears.slice()) stepTear(T, dt);
    for (let i = loose.length - 1; i >= 0; i--) {
      const side = loose[i];
      if (!side.pieces.some((p) => D.bodyOfPiece(p))) { loose.splice(i, 1); continue; }
      let most = 0;
      for (let k = 0; k < N; k++) { spring(side, k, 0, 21, 0.22, dt); side.dy[k] *= Math.exp(-dt * 9); most = Math.max(most, Math.abs(side.x[k]), Math.abs(side.v[k]) * 0.05); }
      side.calm = most < 0.0012 ? side.calm + dt : 0;
      const done = side.calm > 0.2;
      if (done) { side.x.fill(0); side.v.fill(0); side.dy.fill(0); loose.splice(i, 1); }
      applySide(side, -9, 9);
      if (done) for (const p of side.pieces) straight(p);
    }
  }
  function spring(side, k, to, w, z, dt) {
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let i = 0; i < n; i++) { side.v[k] += (w * w * (to - side.x[k]) - 2 * z * w * side.v[k]) * h; side.x[k] += side.v[k] * h; }
  }
  function stepTear(T, dt) {
    if (T.pieces.length > 2 && D.bodyOfPiece(T.pieces[0]) !== D.bodyOfPiece(T.pieces.at(-1))) part(T);
    const b = D.bodyOfPiece(T.pieces[0]);
    if (!b) { dropThreads(T); tears.splice(tears.indexOf(T), 1); return; }
    T.age += dt;
    if (!T.neck) {   // the head stays in line with the body while they tear together, or their cuts would not meet
      T.neck = b.rag?.joints.find((J) => J.kind === 'neck') ?? { none: true };
      if (!T.neck.none) { T.neckLim = T.neck.lim; T.neck.lim = STIFF; }
    }
    const held = T.hands && T.hands.every((h) => h.held === b);
    if (T.hands && !held) { T.hands = null; T.pull = T.force = T.v = 0; T.was = null; }   // let go: it stays torn this far
    if (T.hands) {   // how fast the hands move apart
      const v = T.was == null ? 0 : clamp((T.far - T.was) / dt, 0, 5);
      T.v += (v - T.v) * (1 - Math.exp(-dt * (v > T.v ? 26 : 9)));
      T.was = T.far;
      T.force = T.far + T_.yank * T.v;
    }
    if (T.auto) { T.autoT += dt; T.pull = T.force = (T_.start + T_.reach + 0.12) * smooth(T.autoT, 0, T.auto); T.v = 0.3; }
    let moved = false;
    if (T.net) {   // another player is tearing it
      T.net.age += dt;
      const k = 1 - Math.exp(-dt * 14), y1 = lerp(T.yt, T.net.yt, k), y0 = lerp(T.yb, T.net.yb, k);
      moved = y1 - T.yt + T.yb - y0 > 1e-4;
      T.run += y1 - T.yt; T.yt = y1; T.yb = y0;
      T.pull += ((T.net.age > 0.8 ? 0 : T.net.pull) - T.pull) * k;
      if (T.run > 0.03) { T.run = 0; stitch(T, 0.6); }
    } else if (T.hands || T.auto) {
      rangeOf(T, b);
      const last = T.hi - T.yt + T.yb - T.lo < 0.08;   // the last few stitches can't hold it by themselves
      const over = Math.max(T.force - need(T), last ? 0.04 : -9);
      if (T.hold > 0) T.hold -= dt * (1 + Math.max(0, over) * 8 + T.v * 16);
      else if (over > 0) {
        const d = Math.min(T_.fast, T_.slow + T_.speed * T.v + T_.give * over) * dt;
        T.yt = Math.min(T.hi, T.yt + d); T.yb = Math.max(T.lo, T.yb - d * 0.8); T.run += d; moved = true;
        if (T.run > T.next) { T.run = 0; T.next = rnd(...T_.stitch); T.hold = rnd(...T_.hold); stitch(T, clamp(0.3 + over * 1.5 + T.v * 0.4, 0, 1)); }
      }
      if (T.hands) for (const h of T.hands) D.feel.rub(h, 'skin', clamp(0.35 + Math.max(0, over) * 1.2 + T.v * 0.35, 0, 1), T.hold > 0 ? 0 : 0.05 + T.v * 0.4);   // held by a stitch it trembles; giving, thread after thread runs by
    }
    shape(T, held || !!T.auto || (T.net && T.net.age < 0.8), b, dt);
    if (moved) stainTo(T);
    for (const S of ['L', 'R']) applySide(T.sides[S], T.yb, T.yt);
    if (b.pinned && !b.stand && b.rag) bendArms(T, b);
    drawThreads(T, dt);
    bleed(T, dt, moved);
    if (!T.net) { T.sendT -= dt; const msg = pack(T, b); if (T.sendT <= 0 && msg !== T.sent) { T.sendT = 0.1; T.sent = msg; D.send({ k: 't', d: b.ape.id, p: T.pieces[0].name, y: JSON.parse(msg) }); } }
    if (!T.net && T.yt >= T.hi - 1e-4 && T.yb <= T.lo + 1e-4) {   // the last stitch
      const [hA, hB] = T.hands ?? [null, null], L = T.pieces.find((p) => b.pieces.includes(p) && p.side === 'L'), R = T.pieces.find((p) => p.kind === L.kind && p.side === 'R');
      if (hA) D.ripApe(b, hA, hB, hA.piece, hB.piece); else D.ripApe(b, null, null, L, R);
    }
  }
  const pack = (T) => JSON.stringify([T.yt, T.yb, T.gy, T.pull].map((v) => Math.round(v * 1000)));
  function stitch(T, k) {   // a few threads give
    const y = Math.random() < 0.55 ? T.yt : T.yb, p = T.pieces.find((q) => q.side === 'L' && (y > 0.535) === (q.kind === 'head')) ?? T.pieces[0];
    p.node.localToWorld(bend(p.peel.side, 0, y, rnd(-0.08, 0.1), _v).sub(p.kit.center));   // (at the end of the rip, on the flesh)
    D.playSound('tearstep', _v, 0.45 + 0.5 * k, 0.85 + 0.25 * Math.random() + 0.15 * k);
    if (p.kind === 'torso' && Math.random() < 0.15 + 0.2 * k) { D.playSound('crunch', _v, 0.35 + 0.3 * k, 1.35, 0.03); if (T.hands) for (const h of T.hands) D.feel.play(h, 'snap', 0.5 * k); }   // a rib lets go
    if (T.hands) for (const h of T.hands) D.feel.play(h, 'stitch', k);
    D.emitBlood(_v, _v2.set(rnd(-0.5, 0.5), 0.3, 1).applyQuaternion(p.node.getWorldQuaternion(_q)).normalize(), 12 + 16 * k, 1.4 + 0.7 * k, 0.9);
    // it wells out over the skin on both sides of the rip and runs down
    for (const q of T.pieces) {
      const cap = q.kit.caps.find((c) => c.joint === 'mid');
      if ((q.kind === 'head') !== (p.kind === 'head') || !cap || !q.skins) continue;
      let best = null, bd = 0.03;
      for (const o of cap.outline) { const oy = cap.origin.y + cap.u.y * o.x + cap.v.y * o.y, z = cap.origin.z + cap.u.z * o.x + cap.v.z * o.y, d = Math.abs(oy - y) - z * 0.5; if (d < bd) { bd = d; best = o; } }
      if (!best) continue;
      const a = cap.origin.clone().addScaledVector(cap.u, best.x).addScaledVector(cap.v, best.y);
      D.spatter.mark(q, a, rnd(0.02, 0.036), 3, 0.95); D.spatter.mark(q, a, rnd(0.012, 0.022), 0, 0.95);
      if (Math.random() < 0.7) D.spatter.run(q, a, rnd(0.08, 0.3), rnd(0.003, 0.0055));
    }
    if (Math.random() < 0.16) D.spawnGib(_v, _v2.multiplyScalar(1.2).setY(1));
  }
  // where the points want to be: bowed out to the hands, down to nothing at the ends of the rip; once an end is
  // free it swings out. Let go, it gapes a little.
  function shape(T, pulled, b, dt) {
    const topFree = smooth(T.yt, T.hi - 0.05, T.hi), botFree = 1 - smooth(T.yb, T.lo, T.lo + 0.05), ell = Math.max(1e-3, T.yt - T.yb);
    const A = pulled ? T.pull * 0.5 : Math.min(0.1, ell * (b.primary ? 0.1 : 0.05)) * (1 + topFree + botFree);
    const up = Math.max(1e-3, T.yt - T.gy), dn = Math.max(1e-3, T.gy - T.yb);
    for (const S of ['L', 'R']) {
      const side = T.sides[S];
      for (let k = 0; k < N; k++) {
        const yk = yOf(k), above = yk >= T.gy, u = above ? (yk - T.gy) / up : (T.gy - yk) / dn, free = above ? topFree : botFree, other = above ? botFree : topFree;
        let to = u >= 1 && !free ? 0 : A * lerp(Math.cos(Math.min(u, 1) * Math.PI / 2), 1 + (1 - other) * 0.45 * Math.min(u, 1.4) - other * 0.12 * u, free);
        // (a free end on the other side makes this side a straight lean up from the end that still holds)
        if (!free && other) to = lerp(to, A * Math.max(0, 1 - u), other * 0.6);
        const lim = SLOPE * Math.min(topFree > 0.5 ? 9 : Math.max(0, T.yt - yk), botFree > 0.5 ? 9 : Math.max(0, yk - T.yb));
        to = Math.min(to, lim);
        spring(side, k, to, 34, 0.62, dt);
        if (lim === 0) { side.x[k] *= Math.exp(-dt * 40); side.v[k] *= Math.exp(-dt * 40); }
        side.x[k] = Math.max(0, side.x[k]);
      }
      // a leaning free end keeps its length instead of growing
      turnSide(side);
      side.dy.fill(0);
      const k0 = clamp(Math.round((T.gy - Y0) / H), 1, N - 2);
      for (let k = k0 + 1, d = 0; k < N; k++) side.dy[k] = d -= H * (1 - side.cos[k]) * topFree;
      for (let k = k0 - 1, d = 0; k >= 0; k--) side.dy[k] = d += H * (1 - side.cos[k]) * botFree;
    }
  }
  function bleed(T, dt, moved) {
    if (T.age > 14 && !moved) return;
    T.drip += dt * (moved ? 130 : 26 * Math.max(0.1, 1 - T.age / 14));
    while (T.drip >= 1) {
      T.drip -= 1;
      const p = T.pieces[(Math.random() * T.pieces.length) | 0], cap = p.kit.caps.find((c) => c.joint === 'mid'), q = cap.outline[(Math.random() * cap.outline.length) | 0], f = Math.random();
      const y = cap.origin.y + cap.u.y * q.x + cap.v.y * q.y, z = (cap.origin.z + cap.u.z * q.x + cap.v.z * q.y) * (1 - 0.4 * f);
      if (y < T.yb || y > T.yt) continue;
      p.node.localToWorld(bend(p.peel.side, 0, y, z, _v).sub(p.kit.center));
      D.emitBlood(_v, _v2.set(-p.peel.side.s * 0.4, 0.1, 0.5).applyQuaternion(p.node.getWorldQuaternion(_q)), 1, moved ? 0.8 : 0.25, 0.3);
    }
  }

  // ---------- the halves come apart ----------
  // Called by ripApe before it splits the body: each half takes the place it has been pulled to (moved and turned
  // as a whole), and what is left of its bend wobbles out over the next second.
  function release(b) {
    const T = tearOf(b);
    if (!T) return;
    dropThreads(T);
    if (T.neckLim) T.neck.lim = T.neckLim;
    tears.splice(tears.indexOf(T), 1);
    T.yb = T.lo; T.yt = T.hi;
    stainTo(T);
    for (const S of ['L', 'R']) {
      const side = T.sides[S], yc = 0.36;
      let n = 0, sy = 0, sx = 0, syy = 0, sxy = 0;
      for (let k = 0; k < N; k++) { const y = yOf(k) - yc; if (yOf(k) < T.lo - H || yOf(k) > T.hi + H) continue; n++; sy += y; sx += side.x[k]; syy += y * y; sxy += y * side.x[k]; }
      const m = clamp((n * sxy - sx * sy) / Math.max(1e-6, n * syy - sy * sy), -0.7, 0.7), a = (sx - m * sy) / n, turn = -side.s * Math.atan(m);
      _m2.compose(_v.set(side.s * a, yc, 0), _q.setFromAxisAngle(Z, turn), _s.set(1, 1, 1)).multiply(_m.makeTranslation(0, -yc, 0));
      for (const p of side.pieces) {
        if (!b.pieces.includes(p)) continue;
        const c = p.kit.center, M = p.node.matrixWorld.clone().multiply(_m.makeTranslation(-c.x, -c.y, -c.z)).multiply(_m2).multiply(_m.makeTranslation(c.x, c.y, c.z));
        M.premultiply(_m.copy(p.node.parent.matrixWorld).invert()).decompose(p.node.position, p.node.quaternion, _s);
      }
      for (let k = 0; k < N; k++) side.x[k] -= a + m * (yOf(k) - yc);
      side.calm = 0;
      loose.push(side);
      applySide(side, -9, 9);
    }
    b.obj.updateMatrixWorld(true);
  }
  // it has to give now (a blade goes through a body that is half torn)
  function finish(b) {
    const T = tearOf(b), L = T?.pieces.find((p) => b.pieces.includes(p) && p.side === 'L'), R = L && T.pieces.find((p) => p.kind === L.kind && p.side === 'R');
    if (R) D.ripApe(b, null, null, L, R, { cut: true });
  }
  // another player's tear, as they send it (100 ms apart)
  function fromNet(b, y) {
    const T = begin(b, y[2] / 1000);
    if (T) { T.net = { yt: y[0] / 1000, yb: y[1] / 1000, pull: y[3] / 1000, age: 0 }; T.hands = null; T.auto = 0; }
  }
  function clear() { for (const T of tears) dropThreads(T); tears.length = 0; loose.length = 0; }
  return { tears, loose, tearOf, begin, pull, auto, step, release, finish, straight, fromNet, clear, mats: [threadMat], T_ };
}
