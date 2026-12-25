// Cutting a shape in two anywhere (Shady, Dec 22: "make it so the swords can cut every single body part if something is
// part of the player model it can be cut"). Bodies could only come apart at their joints. Here a plane goes through a
// part's skin, its organs and its eyes: the corners are shared out to the two sides, new ones are put in along the cut,
// and what the cut line went round is given back as outlines, so a face of flesh can be made there
// (index.html slicePiece).
//
// Only where the blade really went: a plane through a hand meets the palm and each finger as separate outlines, and only
// the ones that were hit are cut, so a finger or an ear can come off by itself.
import * as THREE from 'three';
import { cutFace, ontoHalf } from './face.js';
import { EDGE, MEAT, slices } from './meat.js';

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
  const side = new Float32Array(weldOf(geo).count);   // (never 0, see above)
  for (let i = 0; i < nv; i++) { const k = side[ids[i]]; if (!k) side[ids[i]] = s[i]; else s[i] = k; }
  const from = new Map(), to = new Map(), segs = [];
  const key = (a, b) => { const p = ids[a], q = ids[b]; return p < q ? p * 1048576 + q : q * 1048576 + p; };
  const point = (a, b) => { const t = s[a] / (s[a] - s[b]); return new THREE.Vector3(pos[a * 3] + (pos[b * 3] - pos[a * 3]) * t, pos[a * 3 + 1] + (pos[b * 3 + 1] - pos[a * 3 + 1]) * t, pos[a * 3 + 2] + (pos[b * 3 + 2] - pos[a * 3 + 2]) * t); };
  for (let t = 0; t < ix.length; t += 3) {
    const u0 = s[ix[t]] > 0, u1 = s[ix[t + 1]] > 0, u2 = s[ix[t + 2]] > 0;
    if (u0 === u1 && u1 === u2) continue;
    const v = [ix[t], ix[t + 1], ix[t + 2]], up = [u0, u1, u2];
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
    const a = ix[t], b = ix[t + 1], c = ix[t + 2];
    if (!cut.has(t)) { join(ids[a], ids[b]); join(ids[b], ids[c]); continue; }
    const x = s[a] > 0, y = s[b] > 0, z = s[c] > 0;
    if (x === y) join(ids[a], ids[b]);
    if (y === z) join(ids[b], ids[c]);
    if (z === x) join(ids[c], ids[a]);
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
    if (!cut.has(t)) { outs.get(owner.get(find(par, ids[ix[t]]))).tri(ix[t], ix[t + 1], ix[t + 2]); continue; }
    const v = [ix[t], ix[t + 1], ix[t + 2]];
    for (const up of [1, -1]) outs.get(owner.get(find(par, ids[v.find((i) => s[i] > 0 === up > 0)]))).piece(v, s, up);
  }
  return { loops, parts: main.map((C) => ({ geo: outs.get(C).done(), side: Math.sign(C.loops.reduce((a, l) => a + l[1], 0)), loops: C.loops, root: C === root })) };
}
// builds one side's shape out of corners of the old one and new ones between two of them
function maker(geo) {
  const names = Object.keys(geo.attributes).filter((k) => k !== 'uv' || !geo.attributes.toneUv), A = names.map((k) => { const a = geo.attributes[k]; return { k, n: a.itemSize, from: a.array, made: [], T: a.array.constructor }; });
  const map = new Int32Array(geo.attributes.position.count).fill(-1), mids = new Map(), idx = [], bones = A.find((a) => a.k === 'skinIndex'), weights = A.find((a) => a.k === 'skinWeight');
  const src = [];   // of every corner: the old one it is, or -1: a new one, the next in `made`
  const old = (i) => {
    let j = map[i];
    if (j < 0) { map[i] = j = src.length; src.push(i); }
    return j;
  };
  const mid = (i, k, t) => {
    const key = i * 1048576 + k;
    let j = mids.get(key);
    if (j !== undefined) return j;
    mids.set(key, (j = src.length));
    src.push(-1);
    for (const a of A) {
      if (a === bones || a === weights) continue;
      const o = a.made.length;
      for (let c = 0; c < a.n; c++) a.made.push(a.from[i * a.n + c] * (1 - t) + a.from[k * a.n + c] * t);
      if (a.k === 'normal') { const l = Math.hypot(a.made[o], a.made[o + 1], a.made[o + 2]) || 1; for (let c = 0; c < 3; c++) a.made[o + c] /= l; }
    }
    if (bones) {   // it follows the bones of both, the four that count most
      const w = new Map();
      for (const [v, f] of [[i, 1 - t], [k, t]]) for (let c = 0; c < 4; c++) { const x = weights.from[v * 4 + c] * f; if (x > 0) w.set(bones.from[v * 4 + c], (w.get(bones.from[v * 4 + c]) ?? 0) + x); }
      const top = [...w].sort((p, q) => q[1] - p[1]).slice(0, 4), all = top.reduce((p, q) => p + q[1], 0) || 1;
      for (let c = 0; c < 4; c++) { bones.made.push(top[c]?.[0] ?? 0); weights.made.push(top[c] ? top[c][1] / all : 0); }
    }
    return j;
  };
  const raw = (a, b, c) => { if (a !== b && b !== c && a !== c) idx.push(a, b, c); };
  // the part of a triangle (corners v; s: how far each corner of the shape is from the plane) on the side `up`
  const piece = (v, s, up) => {
    const x = s[v[0]] > 0 === up > 0, y = s[v[1]] > 0 === up > 0, z = s[v[2]] > 0 === up > 0;
    if (x && y && z) return raw(old(v[0]), old(v[1]), old(v[2]));
    if (!x && !y && !z) return;
    const q = [];
    for (let e = 0; e < 3; e++) {
      const a = v[e], b = v[(e + 1) % 3];
      if (s[a] > 0 === up > 0) q.push(old(a));
      if (s[a] > 0 !== s[b] > 0) q.push(a < b ? mid(a, b, s[a] / (s[a] - s[b])) : mid(b, a, s[b] / (s[b] - s[a])));
    }
    raw(q[0], q[1], q[2]);
    if (q.length === 4) raw(q[0], q[2], q[3]);
  };
  return { piece, raw, tri: (a, b, c) => raw(old(a), old(b), old(c)),
    add(pts, nor, extra) { const o = src.length; for (const p of pts) { src.push(-1); for (const a of A) { if (a.k === 'position') a.made.push(p.x, p.y, p.z); else if (a.k === 'normal') a.made.push(nor.x, nor.y, nor.z); else for (let c = 0; c < a.n; c++) a.made.push(extra?.[a.k]?.[c] ?? 0); } } return o; },
    done() {
      const g = new THREE.BufferGeometry(), n = src.length;
      for (const { k, n: w, from, made, T } of A) {
        const to = new T(n * w);
        for (let v = 0, m = 0, o = 0; v < n; v++) { const i = src[v] * w; if (i < 0) for (let c = 0; c < w; c++) to[o++] = made[m++]; else for (let c = 0; c < w; c++) to[o++] = from[i + c]; }
        g.setAttribute(k, new THREE.BufferAttribute(to, w));
      }
      g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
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
export function cutSolid(geo, n, d, { extra = null, lift = 0.0018, tile = null } = {}) {
  const O = outlines(geo, n, d), { s, ix } = O;
  const M = { 1: maker(geo), [-1]: maker(geo) };
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t], b = ix[t + 1], c = ix[t + 2], up = s[a] > 0;
    if (s[b] > 0 === up && s[c] > 0 === up) { (up ? M[1] : M[-1]).tri(a, b, c); continue; }   // (nearly all of them: whole, on one side)
    const v = [a, b, c];
    M[1].piece(v, s, 1); M[-1].piece(v, s, -1);
  }
  const loops = joinOpen(O.loops, [], n, d).map((L) => thin(L.pts, 0.0006)).filter((p) => p.length > 2), out = {}, twins = [];
  for (const up of [1, -1]) {
    if (M[up].empty) { out[up] = null; continue; }
    const N = n.clone().multiplyScalar(-up), face = { pos: [], idx: [], uv: [], gk: [] };
    const lift0 = lift;
    for (const [li, pts] of loops.entries()) {
      const lift = lift0 + (li % 4) * 0.00025;   // (where two of them overlap, one lies in front)
      let ring = pts;
      const F = frameOf(N, pts[0]); let q = pts.map((p) => flat(F, p));
      const area = areaOf(q);
      if (Math.abs(area) < 1e-6) continue;
      if (area < 0) { q.reverse(); ring = [...pts].reverse(); }
      if (tile !== null) {   // an organ's own inside (gore/meat.js CUT)
        // (the other half has the same face, seen from behind: worked out once)
        const o = face.pos.length / 3, pic = slices[tile], was = twins[li];
        let c = was?.c, on = was?.on;
        if (was) c = { P: c.P.map((e) => new THREE.Vector2(e.x, -e.y)), T: c.T.map(([a, b, e]) => [a, e, b]), in: c.in, skip: c.skip };
        else c = cutFace(q, tile, (i, j) => Math.abs(ring[i].x) < 2e-4 && Math.abs(ring[j].x) < 2e-4);
        if (pic) on = !was ? ontoHalf(c) : c.skip.includes(true) ? on.map(([a, b]) => [a, -b]) : on;   // (a brain's is painted)
        twins[li] ??= { c, on };
        c.P.forEach((e, i) => {
          const p = solid(F, e, lift); face.pos.push(p.x, p.y, p.z);
          if (pic) { face.uv.push(...pic(...on[i])); face.gk.push(MEAT.organ, 0, 0, 1); } else { face.uv.push(e.x, e.y); face.gk.push(tile, EDGE - Math.min(EDGE, c.in[i]), 0, 1); }
        });
        for (const [a, b, e] of c.T) face.idx.push(o + a, o + b, o + e);
        continue;
      }
      const P = q.map((e) => solid(F, e, lift)), tri = triangulateShape(q, []);
      if (typeof extra === 'function') { const c = cutFace(q, 0, () => false); for (const [a, b, e] of c.T) { const t = [a, b, e].map((i) => M[up].add([solid(F, c.P[i], lift)], N, extra(c.in[i], c.P[i]))); M[up].raw(...t); } continue; }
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
      if (tile !== null) { fg.setAttribute('uv', new THREE.Float32BufferAttribute(face.uv, 2)); fg.setAttribute('gk', new THREE.Float32BufferAttribute(face.gk, 4)); }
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
    for (let t = 0; t < ix.length; t += 3) M.piece([ix[t], ix[t + 1], ix[t + 2]], s, up);
    const G = M.empty ? null : M.done(), h = G?.attributes, i2 = G?.index.array;
    out[up] = G && { pos: h.position.array, nor: h.normal.array, col: h.color.array, uv: h.uv.array, idx: i2, hole: sh.hole };
  }
  return { up: out[1], down: out[-1] };
}
