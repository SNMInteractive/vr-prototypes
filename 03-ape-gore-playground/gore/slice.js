// Cutting a shape in two anywhere (Shady, Dec 22: "make it so the swords can cut every single body part if something is
// part of the player model it can be cut"). Bodies could only come apart at their joints. Here a plane goes through a
// part's skin, its organs and its eyes: the corners are shared out to the two sides, new ones are put in along the cut,
// and what the cut line went round is given back as outlines, so a face of flesh can be made there
// (index.html slicePiece).
//
// Only where the blade really went: a plane through a hand meets the palm and each finger as separate outlines, and only
// the ones that were hit are cut, so a finger or an ear can come off by itself.
import * as THREE from 'three';

const { triangulateShape } = THREE.ShapeUtils;
const _v = new THREE.Vector3();

// corners at the same place are one point (a mesh has several there where its colour or shading changes)
const welds = new WeakMap();
function weldOf(geo) {
  const pos = geo.attributes.position, was = welds.get(pos);
  if (was && was.version === pos.version) return was;
  const n = pos.count, a = pos.array, ids = new Int32Array(n), at = new Map();
  for (let i = 0; i < n; i++) {
    const k = Math.round((a[i * 3] + 1) * 30000) * 4294967296 + Math.round((a[i * 3 + 1] + 1) * 30000) * 65536 + Math.round((a[i * 3 + 2] + 1) * 30000);
    let id = at.get(k);
    if (id === undefined) at.set(k, (id = at.size));
    ids[i] = id;
  }
  const w = { version: pos.version, ids, count: at.size };
  welds.set(pos, w);
  return w;
}
const cornersOf = (geo) => (geo.index ? geo.index.array : Uint32Array.from({ length: geo.attributes.position.count }, (_, i) => i));

// The outlines where the plane n.p = d (model frame) goes through a shape: [{ pts, tris, open, ends }], in one turning
// direction. Open ones (the shape has a hole there: at a joint) are joined up across the hole by joinOpen.
function outlines(geo, n, d) {
  const pos = geo.attributes.position.array, ix = cornersOf(geo), { ids } = weldOf(geo), nv = geo.attributes.position.count, s = new Float32Array(nv);
  for (let i = 0; i < nv; i++) { const v = pos[i * 3] * n.x + pos[i * 3 + 1] * n.y + pos[i * 3 + 2] * n.z - d; s[i] = Math.abs(v) < 2e-5 ? 2e-5 : v; }
  // a corner shared by several copies must be on one side for all of them
  const side = new Map();
  for (let i = 0; i < nv; i++) { const k = side.get(ids[i]); if (k === undefined) side.set(ids[i], s[i]); else s[i] = k; }
  const from = new Map(), to = new Map(), segs = [];
  const key = (a, b) => { const p = ids[a], q = ids[b]; return p < q ? p * 1048576 + q : q * 1048576 + p; };
  const point = (a, b) => { const t = s[a] / (s[a] - s[b]); return new THREE.Vector3(pos[a * 3] + (pos[b * 3] - pos[a * 3]) * t, pos[a * 3 + 1] + (pos[b * 3 + 1] - pos[a * 3 + 1]) * t, pos[a * 3 + 2] + (pos[b * 3 + 2] - pos[a * 3 + 2]) * t); };
  for (let t = 0; t < ix.length; t += 3) {
    const v = [ix[t], ix[t + 1], ix[t + 2]], up = v.map((i) => s[i] > 0);
    if (up[0] === up[1] && up[1] === up[2]) continue;
    let A = null, B = null;
    for (let e = 0; e < 3; e++) { const a = v[e], b = v[(e + 1) % 3]; if (up[e] === up[(e + 1) % 3]) continue; if (up[e]) A = [a, b]; else B = [a, b]; }
    const g = { t, a: key(...A), b: key(...B), A, B, used: false };
    if (g.a === g.b) continue;
    segs.push(g);
    if (!from.has(g.a)) from.set(g.a, []); from.get(g.a).push(g);
    to.set(g.b, (to.get(g.b) ?? 0) + 1);
  }
  const loops = [];
  const walk = (g) => {
    const L = { pts: [point(...g.A)], tris: [], open: true };
    const first = g.a;
    while (g) {
      g.used = true;
      L.tris.push(g.t);
      if (g.b === first) { L.open = false; break; }
      L.pts.push(point(...g.B));
      g = from.get(g.b)?.find((x) => !x.used);
    }
    loops.push(L);
  };
  for (const g of segs) if (!g.used && !to.has(g.a)) walk(g);   // the open ones from their start
  for (const g of segs) if (!g.used) walk(g);
  return { loops: loops.filter((L) => L.pts.length > 2 || L.tris.length > 2), s, ids, ix };
}

// which joint's opening a point on the edge of the shape belongs to
function capAt(caps, p) {
  let best = null, bd = 0.03;
  for (const c of caps) {
    _v.subVectors(p, c.origin);
    const h = Math.abs(_v.dot(c.n)), r = Math.max(...c.outline.map((q) => q.length()));
    if (_v.length() > r * 1.25 + 0.02) continue;
    if (h < bd) { bd = h; best = c; }
  }
  return best;
}
// open outlines end at a joint's opening: go straight across it, to where the next one (or the same one) starts. Where
// two openings meet (the middle of the body and the neck, or an older cut) the way goes round their common corner.
const meet = (a, b) => a === b || a?.joint === 'cut' || b?.joint === 'cut' || (a?.joint === 'mid' && b?.joint === 'neck') || (a?.joint === 'neck' && b?.joint === 'mid');
const _m3 = new THREE.Matrix3();
function corner(a, b, n, d) {   // where both openings and the cut meet
  _m3.set(a.n.x, a.n.y, a.n.z, b.n.x, b.n.y, b.n.z, n.x, n.y, n.z);
  if (Math.abs(_m3.determinant()) < 0.05) return null;
  const p = new THREE.Vector3(a.n.dot(a.origin), b.n.dot(b.origin), d).applyMatrix3(_m3.invert());
  return [a, b].every((c) => p.distanceTo(c.origin) < Math.max(...c.outline.map((q) => q.length())) * 1.3 + 0.02) ? p : null;
}
function joinOpen(loops, caps, n, d) {
  const open = loops.filter((L) => L.open), done = loops.filter((L) => !L.open);
  for (const L of open) { L.c0 = capAt(caps, L.pts[0]); L.c1 = capAt(caps, L.pts.at(-1)); }
  for (const L of done) L.caps = new Set();
  const cost = (L, o) => L.pts.at(-1).distanceTo(o.pts[0]) + (L.c1 === o.c0 ? 0 : meet(L.c1, o.c0) ? 0.1 : 5);
  const turn = (L, c) => { const p = L.c1 && c && L.c1 !== c && meet(L.c1, c) ? corner(L.c1, c, n, d) : null; if (p) L.pts.push(p); };
  while (open.length) {
    const L = open.shift();
    L.caps = new Set([L.c0, L.c1].filter(Boolean));
    for (let k = 0; k < 8; k++) {
      let best = null, bd = cost(L, L);
      for (const o of open) { const q = cost(L, o); if (q < bd) { bd = q; best = o; } }
      if (!best) break;
      open.splice(open.indexOf(best), 1);
      turn(L, best.c0);
      L.pts.push(...best.pts); L.tris.push(...best.tris); L.c1 = best.c1;
      for (const c of [best.c0, best.c1]) if (c) L.caps.add(c);
    }
    turn(L, L.c0);
    L.open = false;
    done.push(L);
  }
  return done;
}

// what a plane would go through, without cutting: [{ area (m2), caps, pts }]
export function sectionOf(geo, n, d, caps, pick) {
  return joinOpen(outlines(geo, n, d).loops, caps, n, d).filter(pick).map((L) => { const F = frameOf(n, L.pts[0]); return { area: Math.abs(areaOf(L.pts.map((p) => flat(F, p)))), caps: L.caps, pts: L.pts }; });
}

const find = (p, a) => { while (p[a] !== a) a = p[a] = p[p[a]]; return a; };
// Cut a skin (a part's mesh). pick(L): was this outline hit? Returns null if nothing comes apart, or
// { loops (the ones cut), parts: [{ geo, side: 1/-1/0, loops: [[loop, side]], root }] }, the part nearest the points `ref` first
// (side: of the ones on that side).
export function cutSkin(geo, n, d, caps, pick, ref, side = 0) {
  const O = outlines(geo, n, d), loops = joinOpen(O.loops, caps, n, d).filter(pick);
  if (!loops.length) return null;
  const { s, ids, ix } = O, cut = new Map();
  for (const L of loops) for (const t of L.tris) cut.set(t, L);
  // which corners still hang together
  const par = Int32Array.from({ length: weldOf(geo).count }, (_, i) => i), join = (a, b) => { a = find(par, a); b = find(par, b); if (a !== b) par[a] = b; };
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t], b = ix[t + 1], c = ix[t + 2], k = cut.has(t);
    for (const [p, q] of [[a, b], [b, c], [c, a]]) if (!k || s[p] > 0 === s[q] > 0) join(ids[p], ids[q]);
  }
  const comps = new Map(), pos = geo.attributes.position.array;
  for (let i = 0; i < s.length; i++) {
    const r = find(par, ids[i]);
    let C = comps.get(r);
    if (!C) comps.set(r, (C = { r, n: 0, c: new THREE.Vector3(), to: ref.map(() => Infinity), loops: [], up: 0 }));
    C.n++; C.c.x += pos[i * 3]; C.c.y += pos[i * 3 + 1]; C.c.z += pos[i * 3 + 2]; C.up += s[i] > 0 ? 1 : -1;
    ref.forEach((p, k) => { const q = (pos[i * 3] - p.x) ** 2 + (pos[i * 3 + 1] - p.y) ** 2 + (pos[i * 3 + 2] - p.z) ** 2; if (q < C.to[k]) C.to[k] = q; });
  }
  for (const C of comps.values()) { C.c.divideScalar(C.n); C.near = C.to.reduce((a, q) => a + Math.sqrt(q), 0); }
  for (const L of loops) for (const up of [1, -1]) {
    const t = L.tris[0], v = [ix[t], ix[t + 1], ix[t + 2]].find((i) => s[i] > 0 === up > 0);
    comps.get(find(par, ids[v])).loops.push([L, up]);
  }
  const main = [...comps.values()].filter((C) => C.loops.length).sort((a, b) => a.near - b.near), first = main.findIndex((C) => side && Math.sign(C.up) === side);
  if (first > 0) main.unshift(...main.splice(first, 1));
  const root = main[0];
  if (main.length < 2) return null;
  // bits that don't hang on to anything (a second shell in the same mesh) go with what is nearest on their side
  const owner = new Map(main.map((C) => [C.r, C]));
  for (const C of comps.values()) {
    if (C.loops.length) continue;
    let best = root, bd = Infinity;
    for (const M of main) { const e = M.c.distanceTo(C.c) + (C.up * M.up < 0 ? 1 : 0); if (e < bd) { bd = e; best = M; } }
    owner.set(C.r, best);
  }
  const outs = new Map(main.map((C) => [C, maker(geo)]));
  for (let t = 0; t < ix.length; t += 3) {
    const v = [ix[t], ix[t + 1], ix[t + 2]];
    if (!cut.has(t)) { outs.get(owner.get(find(par, ids[v[0]]))).tri(...v); continue; }
    for (const up of [true, false]) {
      const poly = [];
      let at = -1;
      for (let e = 0; e < 3; e++) {
        const a = v[e], b = v[(e + 1) % 3];
        if (s[a] > 0 === up) { poly.push([a]); at = a; }
        if (s[a] > 0 !== s[b] > 0) poly.push(a < b ? [a, b, s[a] / (s[a] - s[b])] : [b, a, s[b] / (s[b] - s[a])]);
      }
      const M = outs.get(owner.get(find(par, ids[at]))), q = poly.map((e) => (e.length === 1 ? M.old(e[0]) : M.mid(...e)));
      M.raw(q[0], q[1], q[2]);
      if (q.length === 4) M.raw(q[0], q[2], q[3]);
    }
  }
  return { loops, parts: main.map((C) => ({ geo: outs.get(C).done(), side: Math.sign(C.loops.reduce((a, l) => a + l[1], 0)), loops: C.loops, root: C === root })) };
}
// builds one side's shape out of corners of the old one and new ones between two of them
function maker(geo) {
  const names = Object.keys(geo.attributes).filter((k) => k !== 'uv' || !geo.attributes.toneUv), A = names.map((k) => { const a = geo.attributes[k]; return { k, n: a.itemSize, from: a.array, out: [], T: a.array.constructor }; });
  const map = new Map(), mids = new Map(), idx = [], bones = A.find((a) => a.k === 'skinIndex'), weights = A.find((a) => a.k === 'skinWeight');
  let count = 0;
  const old = (i) => {
    let j = map.get(i);
    if (j === undefined) { map.set(i, (j = count++)); for (const a of A) for (let c = 0; c < a.n; c++) a.out.push(a.from[i * a.n + c]); }
    return j;
  };
  const mid = (i, k, t) => {
    const key = i * 1048576 + k;
    let j = mids.get(key);
    if (j !== undefined) return j;
    mids.set(key, (j = count++));
    for (const a of A) {
      if (a === bones || a === weights) continue;
      const o = a.out.length;
      for (let c = 0; c < a.n; c++) a.out.push(a.from[i * a.n + c] * (1 - t) + a.from[k * a.n + c] * t);
      if (a.k === 'normal') { const l = Math.hypot(a.out[o], a.out[o + 1], a.out[o + 2]) || 1; for (let c = 0; c < 3; c++) a.out[o + c] /= l; }
    }
    if (bones) {   // it follows the bones of both, the four that count most
      const w = new Map();
      for (const [v, f] of [[i, 1 - t], [k, t]]) for (let c = 0; c < 4; c++) { const x = weights.from[v * 4 + c] * f; if (x > 0) w.set(bones.from[v * 4 + c], (w.get(bones.from[v * 4 + c]) ?? 0) + x); }
      const top = [...w].sort((p, q) => q[1] - p[1]).slice(0, 4), all = top.reduce((p, q) => p + q[1], 0) || 1;
      for (let c = 0; c < 4; c++) { bones.out.push(top[c]?.[0] ?? 0); weights.out.push(top[c] ? top[c][1] / all : 0); }
    }
    return j;
  };
  const raw = (a, b, c) => { if (a !== b && b !== c && a !== c) idx.push(a, b, c); };
  return { old, mid, raw, tri: (a, b, c) => raw(old(a), old(b), old(c)),
    add(pts, nor, extra) { const o = count; for (const p of pts) { for (const a of A) { if (a.k === 'position') a.out.push(p.x, p.y, p.z); else if (a.k === 'normal') a.out.push(nor.x, nor.y, nor.z); else for (let c = 0; c < a.n; c++) a.out.push(extra?.[a.k]?.[c] ?? 0); } count++; } return o; },
    done() {
      const g = new THREE.BufferGeometry();
      for (const a of A) g.setAttribute(a.k, new THREE.BufferAttribute(new a.T(a.out), a.n));
      g.setIndex(count > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
      return g;
    },
    get empty() { return !idx.length; } };
}

// a frame in the plane, for outlines in two dimensions: n = u x v
export function frameOf(n, origin) {
  const u = new THREE.Vector3(Math.abs(n.y) < 0.8 ? 0 : 1, Math.abs(n.y) < 0.8 ? 1 : 0, 0);
  u.addScaledVector(n, -u.dot(n)).normalize();
  return { origin: origin.clone(), u, v: new THREE.Vector3().crossVectors(n, u), n: n.clone() };
}
export const flat = (F, p) => { _v.subVectors(p, F.origin); return new THREE.Vector2(_v.dot(F.u), _v.dot(F.v)); };
export const solid = (F, q, h = 0) => F.origin.clone().addScaledVector(F.u, q.x).addScaledVector(F.v, q.y).addScaledVector(F.n, h);
export const areaOf = (pts) => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p.x * q.y - q.x * p.y; } return a / 2; };
export function inside(pts, q) {
  let on = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if (a.y > q.y !== b.y > q.y && q.x < (b.x - a.x) * (q.y - a.y) / (b.y - a.y) + a.x) on = !on; }
  return on;
}
// fewer points: ones closer together than `min` go
export function thin(pts, min) {
  const out = [];
  for (const p of pts) if (!out.length || p.distanceTo(out.at(-1)) > min) out.push(p);
  while (out.length > 3 && out[0].distanceTo(out.at(-1)) <= min) out.pop();
  return out;
}
// an outline cut off by a line: what is on the side where a.x * x + a.y * y > c
export function clipPoly(pts, a, c) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length], s = a.x * p.x + a.y * p.y - c, t = a.x * q.x + a.y * q.y - c;
    if (s > 0) out.push(p.clone());
    if (s > 0 !== t > 0) out.push(p.clone().lerp(q, s / (s - t)));
  }
  return out;
}

// The hollow inside an outline: everything more than `wall` away from its edge (its seam edges, open[i]: where the other
// half of the body goes on, don't count), and with `core` no further than `grow` from that other outline. Read off a
// grid, so a wall that folds over itself in a corner does no harm.
const flatEdges = (pts, use) => { const e = []; pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length], dx = b.x - a.x, dy = b.y - a.y; if (use(i)) e.push(a.x, a.y, dx, dy, 1 / (dx * dx + dy * dy || 1)); }); return new Float64Array(e); };
function nearest(E, x, y) {   // distance to the nearest of those edges
  let m = Infinity;
  for (let k = 0; k < E.length; k += 5) {
    const ax = x - E[k], ay = y - E[k + 1], dx = E[k + 2], dy = E[k + 3];
    let t = (ax * dx + ay * dy) * E[k + 4];
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const u = ax - dx * t, v = ay - dy * t, q = u * u + v * v;
    if (q < m) m = q;
  }
  return Math.sqrt(m);
}
function within(E, x, y) { let on = false; for (let k = 0; k < E.length; k += 5) { const ay = E[k + 1], by = ay + E[k + 3]; if (ay > y !== by > y && x < E[k] + E[k + 2] * (y - ay) / E[k + 3]) on = !on; } return on; }
export function hollowOf(outline, open, wall, step, core = null, grow = 0) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of core ?? outline) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  x0 -= step + grow; y0 -= step + grow; x1 += step + grow; y1 += step + grow;
  const W = Math.ceil((x1 - x0) / step) + 1, H = Math.ceil((y1 - y0) / step) + 1, f = new Float32Array(W * H);
  const all = flatEdges(outline, () => true), skin = flatEdges(outline, (i) => !open[i]), seam = flatEdges(outline, (i) => open[i]), C = core && flatEdges(core, () => true);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = x0 + i * step, y = y0 + j * step, s = within(all, x, y) ? 1 : -1;
    let v = s < 0 ? -Math.min(nearest(skin, x, y) + wall, nearest(seam, x, y) + 0.0006) : Math.min(nearest(skin, x, y) - wall, nearest(seam, x, y) - 0.0006);
    if (C && v > 0) v = Math.min(v, grow + nearest(C, x, y) * (within(C, x, y) ? 1 : -1));
    f[j * W + i] = v || -1e-6;
  }
  const next = new Map(), at = (a, b) => { const t = f[a] / (f[a] - f[b]), ax = a % W, ay = (a / W) | 0, bx = b % W, by = (b / W) | 0; return new THREE.Vector2(x0 + (ax + (bx - ax) * t) * step, y0 + (ay + (by - ay) * t) * step); };
  const key = (a, b) => (a < b ? a * 2097152 + b : b * 2097152 + a), pts = new Map();
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const c = [j * W + i, j * W + i + 1, (j + 1) * W + i + 1, (j + 1) * W + i], ins = [], outs = [];
    for (let e = 0; e < 4; e++) { const a = c[e], b = c[(e + 1) % 4]; if (f[a] > 0 === f[b] > 0) continue; const k = key(a, b); if (!pts.has(k)) pts.set(k, at(a, b)); (f[a] > 0 ? outs : ins).push(k); }
    // (walking round the cell: from where the inside ends to where it starts again)
    outs.forEach((o, e) => next.set(o, ins[(e + (outs.length > 1 ? 1 : 0)) % ins.length]));
  }
  let best = [], big = 0;
  while (next.size) {
    const [k0] = next.keys(), loop = [];
    for (let k = k0; k !== undefined && next.has(k);) { loop.push(pts.get(k)); const m = next.get(k); next.delete(k); k = m; }
    const a = loop.length > 2 ? Math.abs(areaOf(loop)) : 0;
    if (a > big) { big = a; best = loop; }
  }
  return big ? thin(best, step * 0.6) : null;
}

// Cut something solid (an organ, an eye): { up, down }, each { geo, face } or null; face: the cut's own shape (or, with
// extra, part of geo: extra = its corners' colours). lift: how far the faces stand out of the cut.
export function cutSolid(geo, n, d, { extra = null, lift = 0.0018 } = {}) {
  const O = outlines(geo, n, d), { s, ix } = O;
  const M = { 1: maker(geo), [-1]: maker(geo) };
  for (let t = 0; t < ix.length; t += 3) {
    const v = [ix[t], ix[t + 1], ix[t + 2]];
    for (const up of [1, -1]) {
      const poly = [];
      for (let e = 0; e < 3; e++) {
        const a = v[e], b = v[(e + 1) % 3];
        if (s[a] > 0 === up > 0) poly.push([a]);
        if (s[a] > 0 !== s[b] > 0) poly.push(a < b ? [a, b, s[a] / (s[a] - s[b])] : [b, a, s[b] / (s[b] - s[a])]);
      }
      if (poly.length < 3) continue;
      const q = poly.map((e) => (e.length === 1 ? M[up].old(e[0]) : M[up].mid(...e)));
      M[up].raw(q[0], q[1], q[2]);
      if (q.length === 4) M[up].raw(q[0], q[2], q[3]);
    }
  }
  const loops = joinOpen(O.loops, [], n, d).map((L) => thin(L.pts, 0.0006)).filter((p) => p.length > 2), out = {};
  for (const up of [1, -1]) {
    if (M[up].empty) { out[up] = null; continue; }
    const N = n.clone().multiplyScalar(-up), face = { pos: [], idx: [] };
    for (const pts of loops) {
      const F = frameOf(N, pts[0]), q = pts.map((p) => flat(F, p)), area = areaOf(q);
      if (Math.abs(area) < 1e-6) continue;
      if (area < 0) { q.reverse(); }
      const P = q.map((e) => solid(F, e, lift)), tri = triangulateShape(q, []);
      if (extra) { const o = M[up].add(P, N, extra); for (const [a, b, c] of tri) M[up].raw(o + a, o + b, o + c); continue; }
      const o = face.pos.length / 3;
      for (const p of P) face.pos.push(p.x, p.y, p.z);
      for (const [a, b, c] of tri) face.idx.push(o + a, o + b, o + c);
    }
    let fg = null;
    if (face.idx.length) {
      fg = new THREE.BufferGeometry();
      fg.setAttribute('position', new THREE.Float32BufferAttribute(face.pos, 3));
      const nor = new Float32Array(face.pos.length);
      for (let i = 0; i < nor.length; i += 3) N.toArray(nor, i);
      fg.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      fg.setIndex(face.idx);
    }
    out[up] = { geo: M[up].done(), face: fg };
  }
  return { up: out[1], down: out[-1], loops };
}
// a flat wound shape (weapons/flesh.js: { pos, uv, col, nor, idx }) cut by the plane; c: its part's middle
export function cutShape(sh, n, d, c) {
  const nv = sh.pos.length / 3, s = new Float32Array(nv);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < nv; i++) { s[i] = (sh.pos[i * 3] + c.x) * n.x + (sh.pos[i * 3 + 1] + c.y) * n.y + (sh.pos[i * 3 + 2] + c.z) * n.z - d; lo = Math.min(lo, s[i]); hi = Math.max(hi, s[i]); }
  if (lo > -1e-4) return { up: sh, down: null };
  if (hi < 1e-4) return { up: null, down: sh };
  const g = new THREE.BufferGeometry();
  for (const [k, a, m] of [['position', sh.pos, 3], ['normal', sh.nor, 3], ['color', sh.col, 3], ['uv', sh.uv, 2]]) g.setAttribute(k, new THREE.BufferAttribute(Float32Array.from(a), m));
  g.setIndex(Array.from(sh.idx));
  const out = {};
  for (const up of [1, -1]) {
    const M = maker(g), ix = sh.idx;
    for (let t = 0; t < ix.length; t += 3) {
      const v = [ix[t], ix[t + 1], ix[t + 2]], poly = [];
      for (let e = 0; e < 3; e++) { const a = v[e], b = v[(e + 1) % 3]; if (s[a] > 0 === up > 0) poly.push([a]); if (s[a] > 0 !== s[b] > 0) poly.push(a < b ? [a, b, s[a] / (s[a] - s[b])] : [b, a, s[b] / (s[b] - s[a])]); }
      if (poly.length < 3) continue;
      const q = poly.map((e) => (e.length === 1 ? M.old(e[0]) : M.mid(...e)));
      M.raw(q[0], q[1], q[2]); if (q.length === 4) M.raw(q[0], q[2], q[3]);
    }
    const h = M.empty ? null : M.done().attributes, i2 = M.empty ? null : M.done().index.array;
    out[up] = h && { pos: h.position.array, nor: h.normal.array, col: h.color.array, uv: h.uv.array, idx: i2 };
  }
  return { up: out[1], down: out[-1] };
}
