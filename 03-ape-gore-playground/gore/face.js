// The open flesh where a body was torn or cut: built corner by corner so it has real shape. Torn: lumps of muscle, a
// ragged edge of skin that stands out past the fur, strands of meat sticking up, a broken bone with marrow in it and
// the ends of the vessels that ran beside it. Cut by a blade: nearly flat, everything sliced level. All of it is one
// shape in the one meat material (gore/meat.js), which draws the skin, the fat and the muscle at the edge by how far in
// each point is. Made once for every place an ape can tear and kept; a blade's cut is made when it happens.
import * as THREE from 'three';
import { MEAT, EDGE } from './meat.js';

const MM = 0.001;
const CAVITY = 0.03, SKULL = 0.045;   // m down to the bed under the opening of the body, of the skull
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp;

// ---------- noise, the same for everyone ----------
function dice(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const hash = (x, y) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
// round lumps pressed together, one to a square: 1 on top of one, 0 in the furrows between
function lumps(x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  let a = 9, b = 9;
  for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) { const d = Math.hypot(i + u + 0.15 + 0.7 * hash(i + u, j + v) - x, j + v + 0.15 + 0.7 * hash(j + v + 31, i + u + 7) - y); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
  return Math.sqrt(clamp((b - a) * 1.5, 0, 1));
}
function noise(x, y) {   // -1 .. 1
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v)) * 2 - 1;
}

// ---------- a flat area cut into small, even triangles ----------
// The outline and the holes keep every edge they have; points strewn inside are put in one at a time, turning the edges
// round them until no triangle is a sliver (constrained Delaunay).
// Side e of triangle t: 3t + 0..2. V[e]: the point it starts from; twin[e]: the same side in the next triangle, -1 at the
// outline (so those are never turned).
function triangles(outer, holes, inner) {
  const P = [outer, ...holes].flat(), most = (P.length + holes.length * 2 + inner.length * 2 + 8) * 3;
  const X = new Float64Array(P.length + inner.length), Y = new Float64Array(X.length), V = new Int32Array(most), twin = new Int32Array(most).fill(-1);
  P.forEach((p, i) => { X[i] = p.x; Y[i] = p.y; });
  const side = (a, b, c) => (X[b] - X[a]) * (Y[c] - Y[a]) - (Y[b] - Y[a]) * (X[c] - X[a]);
  const next = (e) => (e % 3 === 2 ? e - 2 : e + 1), prev = (e) => (e % 3 === 0 ? e + 2 : e - 1);
  const link = (e, f) => { twin[e] = f; if (f >= 0) twin[f] = e; };
  let n3 = 0;
  const seen = new Map();
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(outer, holes)) {
    const s = side(a, b, c);
    if (!s) continue;
    V[n3] = a; V[n3 + 1] = s > 0 ? b : c; V[n3 + 2] = s > 0 ? c : b;
    for (let e = n3; e < n3 + 3; e++) {
      const x = V[e], y = V[next(e)], f = seen.get(y * 65536 + x);
      if (f !== undefined) link(e, f); else seen.set(x * 65536 + y, e);
    }
    n3 += 3;
  }
  function bad(a, b, c, d) {   // is d inside the circle through a, b, c?
    const ax = X[a] - X[d], ay = Y[a] - Y[d], bx = X[b] - X[d], by = Y[b] - Y[d], cx = X[c] - X[d], cy = Y[c] - Y[d];
    return (ax * ax + ay * ay) * (bx * cy - cx * by) - (bx * bx + by * by) * (ax * cy - cx * ay) + (cx * cx + cy * cy) * (ax * by - bx * ay) > 1e-16;
  }
  const todo = [];
  function settle() {
    for (let n = 0; todo.length && n < 20000; n++) {
      const e = todo.pop(), f = twin[e];
      if (f < 0) continue;
      const e1 = next(e), e2 = prev(e), f1 = next(f), f2 = prev(f), a = V[e], b = V[f], p = V[e2], q = V[f2];
      if (!bad(a, b, p, q) || side(p, a, q) <= 0 || side(q, b, p) <= 0) continue;
      const te = twin[e1], tf = twin[f1];   // the side they share goes from p to q now
      V[e1] = q; V[f1] = p;
      link(e, tf); link(f, te); link(e1, f1);
      todo.push(e, e2, f, f2);
    }
    todo.length = 0;
  }
  for (let e = 0; e < n3; e++) todo.push(e);
  settle();
  let last = 0;
  for (const p of inner) {
    const i = P.length;
    X[i] = p.x; Y[i] = p.y;
    let t = last, n = 0;
    walk: for (; n < 60; n++) {   // toward it, from the last one
      for (let e = t; e < t + 3; e++) if (side(V[e], V[next(e)], i) < 0) { if (twin[e] < 0) { n = 60; break walk; } t = twin[e] - twin[e] % 3; continue walk; }
      break;
    }
    if (n >= 60) for (t = 0; t < n3; t += 3) if (side(V[t], V[t + 1], i) >= 0 && side(V[t + 1], V[t + 2], i) >= 0 && side(V[t + 2], V[t], i) >= 0) break;
    if (t >= n3) continue;
    const a = V[t], b = V[t + 1], c = V[t + 2];
    if (side(a, b, i) < 1e-10 || side(b, c, i) < 1e-10 || side(c, a, i) < 1e-10) continue;
    P.push(p);
    const u = n3, w = n3 + 3, t1 = twin[t + 1], t2 = twin[t + 2];
    n3 += 6;
    V[t + 2] = i; V[u] = b; V[u + 1] = c; V[u + 2] = i; V[w] = c; V[w + 1] = a; V[w + 2] = i;
    link(u, t1); link(w, t2); link(t + 1, u + 2); link(u + 1, w + 2); link(w + 1, t + 2);
    last = t;
    todo.push(t, u, w);
    settle();
  }
  const T = [];
  for (let t = 0; t < n3; t += 3) T.push([V[t], V[t + 1], V[t + 2]]);
  return { P, T };
}
const areaOf = (l) => { let a = 0; for (let i = 0; i < l.length; i++) { const p = l[i], q = l[(i + 1) % l.length]; a += p.x * q.y - q.x * p.y; } return a / 2; };
function within(l, x, y) {
  let c = false;
  for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const a = l[i], b = l[j]; if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c; }
  return c;
}
function away(l, x, y, skip) {   // m from the nearest edge of l (skip[i]: the edge from i on doesn't count)
  let m = Infinity;
  for (let i = 0; i < l.length; i++) {
    if (skip?.[i]) continue;
    const a = l[i], b = l[(i + 1) % l.length], dx = b.x - a.x, dy = b.y - a.y, u = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    const d = (a.x + u * dx - x) ** 2 + (a.y + u * dy - y) ** 2;
    if (d < m) m = d;
  }
  return Math.sqrt(m);
}
// The same two, asked of one outline thousands of times: only the edges nearby are looked at. Further than REACH from
// all of them counts as REACH.
const REACH = 16 * MM;
function fence(l, skip) {
  const n = l.length, E = new Float64Array(n * 5), cell = new Map(), band = new Map(), put = (m, k, i) => { const a = m.get(k); if (a) a.push(i); else m.set(k, [i]); };
  const at = (v) => Math.floor(v / REACH);
  for (let i = 0; i < n; i++) {
    const a = l[i], b = l[(i + 1) % n], dx = b.x - a.x, dy = b.y - a.y;
    E.set([a.x, a.y, dx, dy, 1 / (dx * dx + dy * dy || 1)], i * 5);
    for (let y = at(Math.min(a.y, b.y)); y <= at(Math.max(a.y, b.y)); y++) put(band, y, i);
    for (let y = at(Math.min(a.y, b.y)) - 1; y <= at(Math.max(a.y, b.y)) + 1; y++) for (let x = at(Math.min(a.x, b.x)) - 1; x <= at(Math.max(a.x, b.x)) + 1; x++) put(cell, x * 4096 + y, i);
  }
  return {
    within(x, y) {
      let c = false;
      for (const i of band.get(at(y)) ?? []) { const o = i * 5, ay = E[o + 1], by = ay + E[o + 3]; if ((ay > y) !== (by > y) && x < E[o + 2] * (y - ay) / E[o + 3] + E[o]) c = !c; }
      return c;
    },
    away(x, y, skipping) {   // skipping: without the edges in skip
      let m = REACH * REACH;
      for (const i of cell.get(at(x) * 4096 + at(y)) ?? []) {
        if (skipping && skip[i]) continue;
        const o = i * 5, px = x - E[o], py = y - E[o + 1], u = Math.min(1, Math.max(0, (px * E[o + 2] + py * E[o + 3]) * E[o + 4])), qx = u * E[o + 2] - px, qy = u * E[o + 3] - py, d = qx * qx + qy * qy;
        if (d < m) m = d;
      }
      return Math.sqrt(m);
    },
  };
}
// long edges in shorter pieces, points on top of each other gone; turning the way `ccw` says. flags go along
function even(l, step, ccw, flag) {
  const out = [], f = [];
  const pts = l.filter((p, i) => p.distanceToSquared(l[(i + 1) % l.length]) > 1e-8), src = l.map((p, i) => i).filter((i) => l[i].distanceToSquared(l[(i + 1) % l.length]) > 1e-8);
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length], n = Math.max(1, Math.round(p.distanceTo(q) / step)), s = !!flag?.(src[i], (src[i] + 1) % l.length);
    for (let k = 0; k < n; k++) { out.push(new THREE.Vector2().lerpVectors(p, q, k / n)); f.push(s); }
  });
  if ((areaOf(out) > 0) !== ccw) { out.reverse(); f.reverse(); f.push(f.shift()); }
  return { pts: out, skip: f };
}
const outward = (l, i) => {   // to the right of the way round
  const a = l[(i + l.length - 1) % l.length], b = l[(i + 1) % l.length], x = b.y - a.y, y = a.x - b.x, k = Math.hypot(x, y) || 1;
  return [x / k, y / k];
};

// What shows where a blade goes through an organ: its outline filled, every point knowing how near the edge it is.
// q: the outline, counterclockwise; open(i): the organ goes on beyond the edge from i on (the other half of it)
export function cutFace(q, tile, open) {
  const area = Math.abs(areaOf(q)), step = clamp(Math.sqrt(area) / 8, 1.4 * MM, 8 * MM), { pts, skip } = even(q, step * 1.3, true, open), inner = [], edge = fence(pts, skip);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  for (let y = y0 + step / 2, r = 0; y < y1; y += step * 0.87, r++) for (let x = x0 + (r % 2 ? step / 2 : step); x < x1; x += step) if (edge.within(x, y) && edge.away(x, y) > step * 0.45) inner.push(new THREE.Vector2(x, y));
  const { P, T } = triangles(pts, [], inner);
  return { P, T, in: P.map((p) => edge.away(p.x, p.y, true) / MM), pts, skip };
}

// Where on half a round slice (its flat side along v, its round one toward +u: one unit each way) the points of an outline
// fall: by the angle and how far out, seen from the middle of the side that is open.
export function ontoHalf({ P, pts, skip }) {
  let ax = 0, ay = 0, bx = 0, by = 0, n = 0;
  pts.forEach((p, i) => { if (!skip[i]) return; const q = pts[(i + 1) % pts.length]; if (!n++) { ax = p.x; ay = p.y; } bx = q.x; by = q.y; });
  let cx = (ax + bx) / 2, cy = (ay + by) / 2;
  if (!n) { for (const p of pts) { cx += p.x / pts.length; cy += p.y / pts.length; } }
  const along = Math.atan2(by - ay, bx - ax);
  const m = pts.length, X = Float64Array.from({ length: m + 1 }, (_, i) => pts[i % m].x - cx), Y = Float64Array.from({ length: m + 1 }, (_, i) => pts[i % m].y - cy);
  return P.map((p) => {
    const dx = p.x - cx, dy = p.y - cy, d = Math.hypot(dx, dy);
    if (d < 1e-5) return [0, 0];
    let far = 0;   // how far the outline is this way
    for (let i = 0; i < m; i++) {
      const ex = X[i + 1] - X[i], ey = Y[i + 1] - Y[i], k = dx * ey - dy * ex;
      if (Math.abs(k) < 1e-12) continue;
      const u = (X[i] * dy - Y[i] * dx) / k;
      if (u >= -1e-3 && u <= 1.001) far = Math.max(far, (X[i] * ey - Y[i] * ex) / k * d);
    }
    const r = Math.min(1, d / Math.max(far, d)), g = ((Math.atan2(dy, dx) - along) % 6.28319 + 6.28319) % 6.28319;   // (the outline runs counterclockwise: the inside is 0..180 degrees off its open side)
    const h = n ? Math.min(g, Math.PI) : Math.abs(g - Math.PI);
    return [r * Math.sin(h), r * Math.cos(h)];
  });
}

// how far round something closed (0..1) as a texture's coordinate: there and back, so it meets itself
export const round = (t) => Math.abs(((t % 1) + 1) % 1 - 0.5);

// A hole stabbed into the skin, a unit across: the torn skin curls out round it, inside it goes dark. Three kinds
const HOLES = [];
export function stabHole(kind, size) {
  const key = `${kind % 3}/${Math.round(size * 1000)}`, have = HOLES.find((h) => h.key === key);
  if (have) return have.geo;
  const B = builder(), R = dice(kind % 3 + 11), n = 34, jag = [...Array(n)].map((_, i) => 1 + 0.1 * Math.sin(i / n * 31.416 + kind) + 0.05 * Math.sin(i / n * 81.68 + kind * 2) + (R() - 0.5) * 0.08), flap = [...Array(n)].map(() => R());
  //          how far out, how high (mm), mm in from the skin's edge, dark, blood
  const rows = [[1.26, 0.1, 0, 0, 0.95], [1.12, 1.5, 0.3, 0, 0.7], [1.0, 2.3, 1.2, 0, 0.35], [0.84, 1.5, 3.2, 0.1, 0.45], [0.66, 0.5, 6.5, 0.5, 0.7], [0.42, 0.15, 12, 0.85, 0.9]].map(([k, z, skin, dark, blood], r) => jag.map((j, i) => {
    const a = i / n * 6.28319, q = size * k * (r > 4 ? 1 : r ? j : 0.5 + 0.5 * j) * (r === 2 ? 0.92 + 0.16 * flap[i] : 1), x = Math.cos(a) * q, y = Math.sin(a) * q * 0.82;
    return B.v(x, y, (z * (0.55 + 0.9 * flap[(i + (r > 1 ? 1 : 0)) % n])) * MM, x + kind, y, MEAT.across, EDGE - skin, dark, blood);
  }));
  B.strip(rows, true, false);
  const c = B.v(0, 0, 0.1 * MM, kind, 0, MEAT.across, 0, 1, 0.95), last = rows.at(-1);
  for (let i = 0; i < n; i++) B.idx.push(last[i], last[(i + 1) % n], c);
  const geo = B.done(); geo.userData.shared = true;
  HOLES.push({ key, geo });
  return geo;
}

// ---------- one shape, put together ----------
function builder() {
  const pos = [], uv = [], gk = [], idx = [];
  return {
    pos, uv, gk, idx,
    v(x, y, z, u, w, tile, skin = 0, dark = 0, blood = 0) { pos.push(x, y, z); uv.push(u, w); gk.push(tile, skin, dark, 1 - blood); return pos.length / 3 - 1; },
    // rows of n corners each, joined up; closed: the last to the first. skip(i): not that piece
    strip(rows, closed, flip, skip) {
      for (let r = 0; r + 1 < rows.length; r++) {
        const A = rows[r], B = rows[r + 1], n = A.length;
        for (let i = 0; i < (closed ? n : n - 1); i++) {
          if (skip?.(i)) continue;
          const j = (i + 1) % n;
          if (flip) idx.push(A[i], B[i], A[j], A[j], B[i], B[j]); else idx.push(A[i], A[j], B[i], A[j], B[j], B[i]);
        }
      }
    },
    done() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('gk', new THREE.Float32BufferAttribute(gk, 4));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    },
  };
}

// A bone in the cut: a thick pale wall round soft marrow. at: middle; torn: snapped off uneven, standing out of the meat
export function boneEnd(B, x, y, rx, ry, torn, R, up = 1) {
  const n = 18, ring = (f) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return f(Math.cos(a), Math.sin(a), i); });
  const jag = Array.from({ length: n }, () => R()), top = jag.map((j, i) => (torn ? 2.2 + 5.5 * (0.5 * j + 0.3 * jag[(i + 1) % n] + 0.2 * jag[(i + 5) % n]) ** 1.4 : 0.9) * MM * up);
  const per = Math.PI * (rx + ry), wall = clamp(2.6 * MM / Math.min(rx, ry), 0.24, 0.42), s = R();
  const row = (k, z, tile, dark, blood, v) => ring((c, d, i) => B.v(x + c * rx * k, y + d * ry * k, z(i), s + v, round(i / n) * per, tile, 0, dark, blood));
  const lo = row(1.04, () => -5 * MM, MEAT.bone, 0.75, 0.9, 0), hi = row(1, (i) => top[i] - 0.5 * MM, MEAT.bone, 0.1, torn ? 0.3 : 0.12, 0.008);
  B.strip([lo, hi], true);
  const flat = (k, z, tile, dark, blood) => ring((c, d, i) => B.v(x + c * rx * k, y + d * ry * k, z(i), s + c * rx * k * 1.6, d * ry * k * 1.6, tile, 0, dark, blood));
  B.strip([flat(1, (i) => top[i] - 0.5 * MM, MEAT.bone, 0.06, 0.14), flat(0.96, (i) => top[i], MEAT.bone, 0, 0.06), flat(1 - wall, (i) => top[i] - 0.3 * MM, MEAT.bone, 0, 0.1), flat(0.97 - wall, (i) => top[i] - (torn ? 2.6 : 0.8) * MM, MEAT.bone, 0.45, 0.4)], true);
  const m0 = flat(0.98 - wall, (i) => top[i] * (torn ? 0.25 : 1) - (torn ? 0.8 : 0.6) * MM, MEAT.marrow, 0.4, 0.45), m1 = flat((1 - wall) * 0.6, (i) => top[i] * (torn ? 0.35 : 1) - (0.1 + jag[(i * 7) % n]) * MM, MEAT.marrow, 0.05, 0.2);
  const mid = B.v(x, y, (torn ? 1 : 0.2) * MM, s, 0, MEAT.marrow, 0, 0, 0.3);
  B.strip([m0, m1], true);
  for (let i = 0; i < n; i++) B.idx.push(m1[i], m1[(i + 1) % n], mid);
}
// the open end of a vessel: a rim standing up round a dark hole (or, solid, a nerve)
function vessel(B, x, y, z, r, high, lean, hole, R) {
  const n = 8, s = R(), row = (k, h, dark, tile = MEAT.gut) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return B.v(x + Math.cos(a) * r * k + lean[0] * h, y + Math.sin(a) * r * k + lean[1] * h, z + h * (1 + (h > 0 ? 0.25 * Math.sin(a * 2 + s * 9) : 0)), s + round(i / n) * 6.28 * r, h, tile, 0, dark, hole ? 0.2 : 0); });
  const tile = hole ? MEAT.gut : MEAT.bone;
  B.strip([row(1.15, -2 * MM, 0.6, tile), row(1, high * 0.7, 0.05, tile), row(0.92, high, 0, tile), row(hole ? 0.6 : 0.4, high * (hole ? 0.96 : 1.1), 0, tile), row(hole ? 0.52 : 0.04, hole ? -1 * MM : high * 1.15, hole ? 1 : 0, tile)], true);
  if (!hole) return;
  const o = B.v(x, y, z - 1 * MM, s, 0, MEAT.gut, 0, 1, 1), l = B.pos.length / 3 - 1 - n;
  for (let i = 0; i < n; i++) B.idx.push(l + i, l + (i + 1) % n, o);
}
// a shred of torn meat (or a pale tendon) standing up out of the face, bent over and running to a point
function shred(B, x, y, z, long, wide, a, bend, tile, R) {
  const rows = [], n = 4, m = 4, s = R(), cx = Math.cos(a), sy = Math.sin(a);
  for (let r = 0; r < m; r++) {
    const u = r / (m - 1), w = wide * (1 - u * u) + 0.12 * MM, out = long * bend * u * u, h = long * (u - bend * 0.45 * u * u);
    rows.push(Array.from({ length: n }, (_, i) => { const q = i / n * Math.PI * 2, e = Math.cos(q) * w, f = Math.sin(q) * w * 0.45; return B.v(x + cx * (out + f) - sy * e, y + sy * (out + f) + cx * e, z + h, s + long * u, s + round(i / n) * wide * 3, tile, 0, 0.4 * (1 - u), 0.35); }));
  }
  B.strip(rows, true);
}

const seedOf = (cap) => { let s = 7; for (const p of cap.outline) s = (s * 31 + Math.round(p.x * 1e4) * 17 + Math.round(p.y * 1e4)) | 0; return Math.abs(s) + 1; };
const isBig = (cap) => cap.outline.length > 30 || cap.big;

// how the face lies at (x, y): m over the plane of the cut
function lie(F, x, y, dOut, dHole) {
  if (F.clean) return noise(x * 90 + F.k, y * 90) * 0.35 * MM * smooth(dOut, 0, 5 * MM);
  let z = (noise(x * 42 + F.k, y * 42 - F.k) * 1.0 + noise(x * 105 - F.k, y * 105) * 0.55) * F.amp - F.amp * 0.35;
  z *= smooth(Math.min(dOut, dHole), 0, 9 * MM);
  for (const b of F.bones) { const d = Math.hypot((x - b[0]) / b[2], (y - b[1]) / b[3]); z = lerp(-1.2 * MM, z, smooth(d, 0.9, 1.9)); }
  return z;
}
// [{ geo, part: 'meat' }]
export function faceShapes(cap, clean) {
  const R = dice(seedOf(cap)), big = isBig(cap), B = builder(), list = [];
  const step = (clean ? (big ? 9 : 5.4) : big ? 7 : 4.6) * MM;   // (a blade's cut is nearly flat, and made while you play)
  // no skin where the other half of the body goes on: a cut knows (seam); at the neck it is the line down the middle
  const mid = Math.abs(cap.n.x) < 0.9 && !cap.seam ? cap.outline.map((p) => Math.abs(cap.origin.x + cap.u.x * p.x + cap.v.x * p.y) < 0.003) : cap.seam;
  const O = even(cap.outline, step, true, mid && ((i, j) => mid[i] && mid[j]));
  const H = cap.holes.map((h) => even(h, step, false, cap.mid && ((i, j) => cap.mid(h[i]) && cap.mid(h[j]))));
  const holes = H.map((h) => h.pts), anySkin = O.skip.some((s) => !s);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of O.pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const small = Math.min(x1 - x0, y1 - y0), F = { clean, bones: cap.ring ? [] : cap.bones, k: (seedOf(cap) % 97) * 0.37, amp: Math.min(3.4 * MM, small * 0.05) };
  const rim = fence(O.pts, O.skip), gaps = holes.map((h) => fence(h));
  const toHole = (x, y) => { let m = REACH; for (const h of gaps) m = Math.min(m, h.away(x, y)); return m; };
  // points inside, in a loose honeycomb (there and back, so each lies near the one before)
  const inner = [];
  for (let y = y0 + step / 2, r = 0; y < y1; y += step * 0.87, r++) {
    const row = [];
    for (let x = x0 + (r % 2) * step / 2; x < x1; x += step) {
      const p = new THREE.Vector2(x + (R() - 0.5) * step * 0.45, y + (R() - 0.5) * step * 0.45);
      if (rim.within(p.x, p.y) && rim.away(p.x, p.y) >= step * 0.55 && !gaps.some((h) => h.within(p.x, p.y)) && toHole(p.x, p.y) >= step * 0.55) row.push(p);
    }
    inner.push(...(r % 2 ? row.reverse() : row));
  }
  const { P, T } = triangles(O.pts, holes, inner), nO = O.pts.length, nH = holes.reduce((a, h) => a + h.length, 0);
  // (the two halves of a neck share the grain across the line between them)
  const turn = mid ? 0 : R() * 6.28, tc = Math.cos(turn), ts = Math.sin(turn), ou = mid ? cap.origin.dot(cap.u) : R(), ov = mid ? cap.origin.dot(cap.v) : R(), U = (x, y) => [x * tc - y * ts + ou, x * ts + y * tc + ov];
  const lip = Array.from({ length: nO }, () => R());
  P.forEach((p, i) => {
    const edge = i < nO, dOut = edge ? 0 : rim.away(p.x, p.y), dHole = i >= nO && i < nO + nH ? 0 : holes.length ? toHole(p.x, p.y) : 1;
    const skin = anySkin ? Math.max(0, EDGE - rim.away(p.x, p.y, true) / MM) : 0;
    let x = p.x, y = p.y, z = lie(F, x, y, dOut, dHole);
    if (edge && !O.skip[i] && !O.skip[(i + nO - 1) % nO]) {   // the skin's torn edge stands out past the fur
      const [nx, ny] = outward(O.pts, i), k = lip[i] * 0.7 + lip[(i + 1) % nO] * 0.3;
      const out = clean ? 0.5 + 0.7 * k : 0.7 + 5 * k ** 2.2;
      x += nx * out * MM; y += ny * out * MM; z += (clean ? 0.35 : 0.5 + 2.6 * k * lip[(i + 3) % nO]) * MM;
    }
    let dark = clean ? 0 : clamp(-z / (7 * MM), 0, 0.45);
    for (const b of F.bones) dark = Math.max(dark, 0.5 * (1 - smooth(Math.hypot((x - b[0]) / b[2], (y - b[1]) / b[3]), 1, 1.7)));
    B.v(x, y, z, ...U(p.x, p.y), MEAT.across, skin, dark, clamp((clean ? 0.12 : 0.3) + noise(x * 30, y * 30 + F.k) * 0.3, 0, 1));
  });
  for (const [a, b, c] of T) B.idx.push(a, b, c);

  H.forEach((h) => {
    const n = h.pts.length, l = h.pts, skip = (i) => h.skip[i], depth = CAVITY;
    let run = 0; const at = l.map((p, i) => (run += i ? p.distanceTo(l[i - 1]) : 0));
    if (cap.ring) {   // the skull sawn through: two hard walls with spongy bone between them
      const up = (clean ? 0.7 : 2.1) * MM, jag = l.map(() => (clean ? 0 : R() * 2.2 * MM));
      const row = (o, z, tile, dark, blood) => l.map((p, i) => { const [nx, ny] = outward(l, i); return B.v(p.x - nx * o * MM, p.y - ny * o * MM, z + (z > 0 ? jag[i] : 0), at[i] * 1.4, o * MM * 1.4, tile, 0, dark, blood); });
      B.strip([row(8.2, -2 * MM, MEAT.bone, 0.6, 0.8), row(7.6, up * 0.8, MEAT.bone, 0.1, 0.25), row(7.1, up, MEAT.bone, 0, 0.1), row(5.5, up, MEAT.bone, 0, 0.05)], true, true, skip);
      B.strip([row(5.5, up, MEAT.marrow, 0, 0.1), row(4.9, up * 0.55, MEAT.marrow, 0.15, 0.3), row(2.4, up * 0.55, MEAT.marrow, 0.15, 0.3), row(1.9, up, MEAT.marrow, 0, 0.1)], true, true, skip);
      B.strip([row(1.9, up, MEAT.bone, 0, 0.05), row(0.4, up, MEAT.bone, 0, 0.1), row(-0.2, up * 0.5, MEAT.gut, 0.25, 0.4), row(-0.3, -1.5 * MM, MEAT.gut, 0.4, 0.5)], true, true, skip);
      // the lining of the skull: a bowl (the head is round, so it gets shallower toward the edge)
      const lw = even(l, 9 * MM, true).pts, grid = [], gs = 11 * MM;
      let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
      for (const p of lw) { a0 = Math.min(a0, p.x); a1 = Math.max(a1, p.x); b0 = Math.min(b0, p.y); b1 = Math.max(b1, p.y); }
      for (let y = b0; y < b1; y += gs) for (let x = a0; x < a1; x += gs) { const p = new THREE.Vector2(x + R() * gs * 0.4, y + R() * gs * 0.4); if (within(lw, p.x, p.y) && away(lw, p.x, p.y) > gs * 0.4) grid.push(p); }
      const M = triangles(lw, [], grid), base = B.pos.length / 3, far = Math.min(a1 - a0, b1 - b0) / 2;
      for (const p of M.P) { const k = 1 - Math.min(1, away(lw, p.x, p.y) / far), z = Math.sqrt(1 - k * k); B.v(p.x, p.y, -1.2 * MM - SKULL * z, p.x * 1.2, p.y * 1.2, MEAT.gut, 0, 0.15 + 0.35 * z, 0.5 + 0.3 * z); }
      for (const [a, b, c] of M.T) B.idx.push(base + a, base + b, base + c);
      return;
    }
    // the hollow of the body: a wet lining going down, meat at the bottom that the organs lie packed in
    const D = [0, 0.12, 0.35, 0.68, 1], rows = D.map((k, r) => l.map((p, i) => {
      const [nx, ny] = outward(l, i), w = r && r < 4 ? noise(at[i] * 60 + F.k, k * 3) * 2.2 * MM - 1.2 * MM : r ? 1.5 * MM : 0;   // (the bottom row tucks in behind the bed)
      return B.v(p.x + nx * w, p.y + ny * w, -k * depth, at[i], k * depth, MEAT.gut, 0, 0.12 + 0.6 * k, 0.25 + 0.4 * k);
    }));
    B.strip(rows, true, true, skip);
    const bed = [], bs = 8.5 * MM, lw = even(l, 9 * MM, true).pts, wall = fence(lw);
    let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
    for (const p of lw) { a0 = Math.min(a0, p.x); a1 = Math.max(a1, p.x); b0 = Math.min(b0, p.y); b1 = Math.max(b1, p.y); }
    for (let y = b0; y < b1; y += bs) for (let x = a0; x < a1; x += bs) { const p = new THREE.Vector2(x + R() * bs * 0.6, y + R() * bs * 0.6); if (wall.within(p.x, p.y) && wall.away(p.x, p.y) > bs * 0.5) bed.push(p); }
    const M = triangles(lw, [], bed), base = B.pos.length / 3;
    // (what fills it between the organs: lumps of yellow fat in their skins, blood in the furrows; no empty floor)
    M.P.forEach((p) => {
      const d = wall.away(p.x, p.y), L = lumps(p.x / (23 * MM) + F.k, p.y / (23 * MM)), S = lumps(p.x / (11 * MM), p.y / (11 * MM) + F.k), big = 0.5 + 0.5 * noise(p.x * 21 + F.k, p.y * 21);
      const z = -depth + (L * (9 + 10 * big) + S * 3 + noise(p.x * 45 + F.k, p.y * 45) * 1.5) * MM * smooth(d, 0, 9 * MM), up = clamp((z + depth) / (17 * MM), 0, 1);
      B.v(p.x, p.y, z, ...U(p.x * 1.2, p.y * 1.2), up > 0.3 ? MEAT.fat : MEAT.gut, 0, 0.5 - 0.42 * up, 0.62 - 0.42 * up);
    });
    for (const [a, b, c] of M.T) B.idx.push(base + a, base + b, base + c);
  });

  if (!cap.ring) for (const [x, y, rx, ry] of cap.bones) boneEnd(B, x, y, rx, ry, !clean, R);
  // beside the bone of a limb: an artery, a vein, a nerve
  if (!cap.holes.length && cap.bones.length) {
    const [bx, by, rx, ry] = cap.bones[0], a0 = R() * 6.28;
    [[0, 2.3, true], [0.75, 2.7, true], [1.5, 1.5, false]].forEach(([da, r, hole], i) => {
      for (let t = 0; t < 8; t++) {
        const a = a0 + da + t * 0.8, k = 1.75 + 0.35 * i, x = bx + Math.cos(a) * rx * k, y = by + Math.sin(a) * ry * k;
        if (!rim.within(x, y) || rim.away(x, y) < 7 * MM || cap.bones.some((b) => Math.hypot((x - b[0]) / b[2], (y - b[1]) / b[3]) < 1.35)) continue;
        vessel(B, x, y, lie(F, x, y, 1, 1), r * MM * clamp(small / 0.08, 0.6, 1.15), (clean ? 1 : 3 + 3 * R()) * MM, [R() - 0.5, R() - 0.5], hole, R);
        break;
      }
    });
  }
  if (!clean) {
    const n = big ? 46 : 18;
    for (let i = 0, tries = 0; i < n && tries < n * 6; tries++) {
      const x = lerp(x0, x1, R()), y = lerp(y0, y1, R());
      if (!rim.within(x, y) || gaps.some((h) => h.within(x, y)) || F.bones.some((b) => Math.hypot((x - b[0]) / b[2], (y - b[1]) / b[3]) < 1.3)) continue;
      const d = rim.away(x, y), hd = holes.length ? toHole(x, y) : 1;
      if (d < 3 * MM || hd < (cap.ring ? 10 : 2) * MM) continue;
      const pale = R() < 0.16;
      shred(B, x, y, lie(F, x, y, d, hd) - 1.2 * MM, (pale ? 9 : 7) * MM * (0.7 + 1.7 * R() ** 2), (pale ? 1.1 : 2.4) * MM * (0.6 + 0.9 * R()), R() * 6.28, 0.35 + 0.75 * R(), pale ? MEAT.fat : MEAT.along, R);
      i++;
    }
  }
  list.unshift({ geo: B.done(), part: 'meat' });
  for (const s of list) s.geo.userData.shared = s.geo.userData.fine = true;
  return list;
}
// how high the open flesh stands at (x, y) (gore/tunnels.js: the holes of bullets lie on it)
export function heightAt(cap, clean, x, y) {
  const b = new THREE.Box2().setFromPoints(cap.outline).getSize(new THREE.Vector2()), small = Math.min(b.x, b.y);
  return lie({ clean, bones: cap.ring ? [] : cap.bones, k: (seedOf(cap) % 97) * 0.37, amp: Math.min(3.4 * MM, small * 0.05) }, x, y, away(cap.outline, x, y), cap.holes.length ? Math.min(...cap.holes.map((h) => away(h, x, y))) : 1);
}
