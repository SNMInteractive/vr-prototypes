// How the computer monster finds its way (game.js stepAI). It used to walk straight at where it wanted to be and feel
// its way along whatever it ran into; on the bigger Lair (houses, a mine, a fenced graveyard) that isn't enough.
// The ground is a grid of half-metre squares, each with the height its feet would be at, filled outward from its den:
// a square counts when it can walk there (steps of up to 0.7 m, room for its body), so what it can't reach isn't in it.
// A way over the grid (A*) is only looked for when something stands in between, and at most twice a second.
const CELL = 0.5, STEP = 0.7, TALL = 1.5;   // m: a square, the highest step it takes, how high it stands (as in game.js aiMove)

export function createNav(map, radius = 0.5) {
  const R = radius - 0.03, W = Math.ceil((map.half * 2 + 8) / CELL), X0 = -W * CELL / 2, N = W * W;
  const H = new Float32Array(N), cost = new Float32Array(N), from = new Int32Array(N), seen = new Int32Array(N), shut = new Int32Array(N);
  let run = 0, built = false;
  const cellOf = (x, z) => { const i = Math.floor((x - X0) / CELL), k = Math.floor((z - X0) / CELL); return i < 0 || k < 0 || i >= W || k >= W ? -1 : k * W + i; };
  const cx = (c) => X0 + (c % W + 0.5) * CELL, cz = (c) => X0 + (((c / W) | 0) + 0.5) * CELL;

  function build() {
    built = true;
    H.fill(NaN);
    // the boxes near each square
    const near = new Map();
    for (const c of map.colliders) {
      const i0 = Math.max(0, Math.floor((c.min.x - R - X0) / CELL)), i1 = Math.min(W - 1, Math.floor((c.max.x + R - X0) / CELL)), k0 = Math.max(0, Math.floor((c.min.z - R - X0) / CELL)), k1 = Math.min(W - 1, Math.floor((c.max.z + R - X0) / CELL));
      for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) { const q = k * W + i; if (near.has(q)) near.get(q).push(c); else near.set(q, [c]); }
    }
    // the height it would stand at on square c coming from height y, or NaN
    const stand = (c, y) => {
      const x = cx(c), z = cz(c), list = near.get(c);
      if (!list || Math.hypot(x - map.safe.x, z - map.safe.z) < map.safe.r + radius) return NaN;
      let g = -5;
      for (const { min: a, max: b } of list) if (x >= a.x && x <= b.x && z >= a.z && z <= b.z && b.y <= y + STEP + 0.01 && b.y > g) g = b.y;
      if (g < -2) return NaN;
      for (const { min: a, max: b } of list) {
        if (b.y <= g + STEP || a.y > g + TALL) continue;
        if (Math.hypot(x - Math.max(a.x, Math.min(x, b.x)), z - Math.max(a.z, Math.min(z, b.z))) < R) return NaN;
      }
      return g;
    };
    const first = nearest(map.den.x, map.den.z, 3, (c) => { const h = stand(c, 0); if (!Number.isNaN(h)) H[c] = h; return !Number.isNaN(h); });
    if (first < 0) return;
    const queue = [first];
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q], i = c % W;
      for (const n of [i > 0 ? c - 1 : -1, i < W - 1 ? c + 1 : -1, c - W, c + W]) {
        if (n < 0 || n >= N || !Number.isNaN(H[n])) continue;
        const h = stand(n, H[c]);
        if (Number.isNaN(h) || H[c] - h > STEP) continue;
        H[n] = h; queue.push(n);
      }
    }
  }
  // the nearest square within r m that is good (it can walk there, unless told otherwise), or -1
  function nearest(x, z, r = 3, good = (c) => !Number.isNaN(H[c])) {
    const c0 = cellOf(x, z);
    if (c0 < 0) return -1;
    if (good(c0)) return c0;
    const n = Math.ceil(r / CELL), i0 = c0 % W, k0 = (c0 / W) | 0;
    let best = -1, bd = r * r;
    for (let k = Math.max(0, k0 - n); k <= Math.min(W - 1, k0 + n); k++) for (let i = Math.max(0, i0 - n); i <= Math.min(W - 1, i0 + n); i++) {
      const c = k * W + i, d = (cx(c) - x) ** 2 + (cz(c) - z) ** 2;
      if (d < bd && good(c)) { bd = d; best = c; }
    }
    return best;
  }
  const step = (a, b) => !Number.isNaN(H[b]) && Math.abs(H[a] - H[b]) <= STEP;
  // can it walk straight there?
  function straight(ax, az, bx, bz) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / (CELL * 0.4));
    let c = cellOf(ax, az);
    if (c < 0 || Number.isNaN(H[c])) return false;
    for (let i = 1; i <= n; i++) {
      const d = cellOf(ax + (bx - ax) * i / n, az + (bz - az) * i / n);
      if (d < 0) return false;
      if (d !== c) { if (!step(c, d)) return false; c = d; }
    }
    return true;
  }

  // A* from square a to square b: the squares on the way, or null
  const heap = [], F = new Float32Array(N);
  const push = (c) => { let i = heap.push(c) - 1; while (i) { const p = (i - 1) >> 1; if (F[heap[p]] <= F[c]) break; heap[i] = heap[p]; i = p; } heap[i] = c; };
  const pop = () => { const t = heap[0], c = heap.pop(); if (heap.length) { let i = 0; for (;;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && F[heap[k + 1]] < F[heap[k]]) k++; if (F[heap[k]] >= F[c]) break; heap[i] = heap[k]; i = k; } heap[i] = c; } return t; };
  function search(a, b) {
    run++;
    heap.length = 0;
    const bi = b % W, bk = (b / W) | 0, guess = (c) => { const x = Math.abs(c % W - bi), z = Math.abs(((c / W) | 0) - bk); return Math.max(x, z) + 0.414 * Math.min(x, z); };
    cost[a] = 0; from[a] = -1; seen[a] = run; F[a] = guess(a); push(a);
    while (heap.length) {
      const c = pop();
      if (c === b) { const out = []; for (let q = b; q >= 0; q = from[q]) out.push(q); return out.reverse(); }
      if (shut[c] === run) continue;
      shut[c] = run;
      for (let k = -1; k <= 1; k++) for (let i = -1; i <= 1; i++) {
        if (!i && !k) continue;
        const x = c % W + i, z = ((c / W) | 0) + k, n = z * W + x;
        if (x < 0 || z < 0 || x >= W || z >= W || shut[n] === run || !step(c, n)) continue;
        if (i && k && !(step(c, c + i) && step(c, c + k * W))) continue;   // (not through the corner of something)
        const g = cost[c] + (i && k ? 1.414 : 1);
        if (seen[n] === run && g >= cost[n]) continue;
        cost[n] = g; seen[n] = run; from[n] = c; F[n] = g + guess(n) * 1.001; push(n);
      }
    }
    return null;
  }

  // Which way to walk from `pos` to reach (x, z): fills out with a direction (its length: how far to where it is headed
  // now). Falls back to straight at it.
  let way = null, goal = -1, at = 0, t = 0, direct = false;
  function toward(pos, x, z, dt, out) {
    if (!built) build();
    out.set(x - pos.x, 0, z - pos.z);
    t -= dt;
    const b = nearest(x, z, 4);
    if (b < 0) { way = null; return out; }
    if (t <= 0 || (goal !== b && !way && !direct)) {
      t = 0.5; goal = b; at = 0; way = null;
      direct = straight(pos.x, pos.z, x, z);
      if (!direct) { const a = nearest(pos.x, pos.z, 1.5); way = a < 0 ? null : search(a, b); }
    }
    if (direct || !way) return out;
    // the furthest square on the way it can walk straight to
    while (at < way.length - 1 && Math.hypot(cx(way[at]) - pos.x, cz(way[at]) - pos.z) < 0.35) at++;
    let k = at;
    for (let i = Math.min(way.length - 1, at + 14); i > at; i--) if (straight(pos.x, pos.z, cx(way[i]), cz(way[i]))) { k = i; break; }
    at = Math.max(at, k > at + 1 ? k - 1 : at);
    out.set(cx(way[k]) - pos.x, 0, cz(way[k]) - pos.z);
    if (k === way.length - 1 && out.lengthSq() < 0.3) out.set(x - pos.x, 0, z - pos.z);
    return out;
  }
  return {
    build, toward, nearest, straight, search, reset() { way = null; t = 0; direct = false; goal = -1; },
    // can it walk to a spot (within r m of it)?
    reaches: (x, z, r = 0.01) => { if (!built) build(); return nearest(x, z, r) >= 0; },
    heightAt: (x, z) => { const c = cellOf(x, z); return c < 0 ? NaN : H[c]; },
    get size() { return { W, CELL, X0 }; }, heights: H,
  };
}
