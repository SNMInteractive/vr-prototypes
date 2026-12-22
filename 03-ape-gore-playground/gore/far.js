// A simpler shape for gore that lies further away. Up close an open body shows every fold of the brain and every
// shred of meat (a torn torso is some 14 thousand triangles); from FAR metres off nobody can see that, but a headset
// still has to draw it all, twice.
//
// far(geo) puts all the points within one GRID cell that face more or less the same way onto one of them. Points that lie on top of
// each other (a seam of the picture, an edge between fat and muscle) always go to the same place, so nothing opens up,
// and an open edge keeps to its own points, so a cut face still meets the coat round it.
import * as THREE from 'three';

export const FAR = 2.1, NEAR = 1.85;   // metres from the eyes: beyond FAR the simple one, closer than NEAR the full one
const GRID = 0.008;                    // 8 mm: at 2 m about six of a Quest 3's pixels, and the pictures hide it
const WORTH = 400;                     // triangles: smaller shapes stay as they are

const whole = (v) => Math.round(v * 5000) + 65536;   // (0.2 mm, up to 13 m from the shape's own middle)

const done = new WeakMap();
// null: not worth it
export function far(geo) {
  if (done.has(geo)) return done.get(geo);
  const g = simpler(geo);
  done.set(geo, g);
  return g;
}
far.known = (geo) => done.has(geo);

function simpler(geo) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, gk = geo.attributes.gk, n = pos.count;
  const idx = geo.index?.array, corners = geo.index?.count ?? n;
  if (corners / 3 < WORTH || !nor) return null;
  const at = (c) => (idx ? idx[c] : c);

  // points in the same place are one spot
  const spot = new Uint32Array(n), first = [], names = new Map();
  for (let i = 0; i < n; i++) {
    const k = (whole(pos.getX(i)) * 131072 + whole(pos.getY(i))) * 131072 + whole(pos.getZ(i));
    let s = names.get(k);
    if (s === undefined) { names.set(k, s = first.length); first.push(i); }
    spot[i] = s;
  }
  const m = first.length, face = new Float32Array(m * 3);
  for (let i = 0; i < n; i++) { const s = spot[i] * 3; face[s] += nor.getX(i); face[s + 1] += nor.getY(i); face[s + 2] += nor.getZ(i); }

  // open edges: used by one triangle only
  const sides = new Map(), edge = new Uint8Array(m);
  for (let c = 0; c < corners; c += 3) for (let e = 0; e < 3; e++) {
    const a = spot[at(c + e)], b = spot[at(c + (e + 1) % 3)], k = a < b ? a * m + b : b * m + a;
    if (a !== b) sides.set(k, (sides.get(k) ?? 0) + 1);
  }
  for (const [k, uses] of sides) if (uses === 1) { edge[Math.floor(k / m)] = 1; edge[k % m] = 1; }

  // which part of the picture a corner belongs to: corners joined by triangles (or, with no shared corners, the kind of
  // meat and the way it faces)
  const isle = new Uint32Array(n);
  if (idx) {
    const up = Uint32Array.from({ length: n }, (_, i) => i);
    const root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let c = 0; c < corners; c += 3) { const r = root(idx[c]); up[root(idx[c + 1])] = r; up[root(idx[c + 2])] = r; }
    for (let i = 0; i < n; i++) isle[i] = root(i);
  } else for (let i = 0; i < n; i++) isle[i] = (gk ? gk.getX(i) * 8 : 0) + (nor.getX(i) > 0 ? 1 : 0) + (nor.getY(i) > 0 ? 2 : 0) + (nor.getZ(i) > 0 ? 4 : 0);

  // cells, and the spot nearest each cell's middle. (Both sides of something thin don't share one: it would fold flat)
  const cell = new Uint32Array(m), cells = new Map(), sum = [];
  for (let s = 0; s < m; s++) {
    const i = first[s], q = s * 3, l = Math.hypot(face[q], face[q + 1], face[q + 2]) || 1, nx = face[q] / l, ny = face[q + 1] / l, nz = face[q + 2] / l;
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = ((Math.floor(x / GRID) + 4096) * 8192 + Math.floor(y / GRID) + 4096) * 8192 + Math.floor(z / GRID) + 4096;
    let list = cells.get(k), c = -1;
    if (!list) cells.set(k, list = []);
    for (const o of list) if (sum[o][6] * nx + sum[o][7] * ny + sum[o][8] * nz > -0.3) { c = o; break; }
    if (c < 0) { list.push(c = sum.length); sum.push([0, 0, 0, 0, -1, Infinity, nx, ny, nz]); }
    cell[s] = c;
    const S = sum[c], w = edge[s] ? 1000 : 1;   // (an open edge pulls the middle onto itself)
    S[0] += x * w; S[1] += y * w; S[2] += z * w; S[3] += w;
  }
  for (let s = 0; s < m; s++) {
    const S = sum[cell[s]], i = first[s];
    const d = Math.hypot(pos.getX(i) - S[0] / S[3], pos.getY(i) - S[1] / S[3], pos.getZ(i) - S[2] / S[3]) + (edge[s] ? 0 : 1);
    if (d < S[5]) { S[5] = d; S[4] = i; }
  }

  // one corner per cell and part of the picture: the one closest to where the cell went
  const pick = new Map(), way = new Uint32Array(n), from = [], best = [], home = [];
  for (let i = 0; i < n; i++) {
    const c = cell[spot[i]], k = c * 4294967296 + isle[i], h = sum[c][4];
    let v = pick.get(k);
    if (v === undefined) { pick.set(k, v = from.length); from.push(i); best.push(Infinity); home.push(h); }
    const d = Math.hypot(pos.getX(i) - pos.getX(h), pos.getY(i) - pos.getY(h), pos.getZ(i) - pos.getZ(h));
    if (d < best[v]) { best[v] = d; from[v] = i; }
    way[i] = v;
  }
  const out = [];
  for (let c = 0; c < corners; c += 3) {
    const a = at(c), b = at(c + 1), d = at(c + 2), A = cell[spot[a]], B = cell[spot[b]], D = cell[spot[d]];
    if (A !== B && B !== D && D !== A) out.push(way[a], way[b], way[d]);
  }
  if (out.length > corners * 0.75) return null;   // (hardly simpler)
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes)) {
    const w = a.itemSize, to = new Float32Array(from.length * w), src = name === 'position' ? home : from;
    for (let v = 0; v < from.length; v++) for (let j = 0; j < w; j++) to[v * w + j] = a.getComponent(src[v], j);
    g.setAttribute(name, new THREE.BufferAttribute(to, w));
  }
  g.setIndex(out);
  return g;
}
