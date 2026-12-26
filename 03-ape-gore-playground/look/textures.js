// The maps' textures, painted when a map loads (each on first use). Each is painted twice at the same time, once in colour and
// once as heights (light = high); from the heights come the bumps (a normal map), darker hollows and brighter
// edges in the colour, and where it shines (the normal map's alpha). All of them repeat without a seam.
import * as THREE from 'three';

// the same numbers every time from the same seed
export function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------- noise: cloudy, repeating ----------
export const NOISE = (() => {
  const S = 256, r = seeded(31337), T = Float32Array.from({ length: 4096 }, r);
  const at = (x, y, p, s) => T[(((y % p + p) % p) * 71 + ((x % p + p) % p) * 13 + s * 577) & 4095];
  const layer = (p0, oct, s) => {
    const a = new Float32Array(S * S);
    let amp = 0.5, sum = 0;
    for (let o = 0, p = p0; o < oct; o++, p *= 2, amp *= 0.55) {
      sum += amp;
      for (let y = 0; y < S; y++) {
        const fy = y * p / S, iy = Math.floor(fy), v = fy - iy, wv = v * v * (3 - 2 * v);
        for (let x = 0; x < S; x++) {
          const fx = x * p / S, ix = Math.floor(fx), u = fx - ix, wu = u * u * (3 - 2 * u);
          const p0_ = at(ix, iy, p, s + o), p1 = at(ix + 1, iy, p, s + o), p2 = at(ix, iy + 1, p, s + o), p3 = at(ix + 1, iy + 1, p, s + o);
          a[y * S + x] += amp * (p0_ + (p1 - p0_) * wu + (p2 - p0_) * wv + (p0_ - p1 - p2 + p3) * wu * wv);
        }
      }
    }
    for (let i = 0; i < a.length; i++) a[i] = Math.min(1, Math.max(0, (a[i] / sum - 0.5) * 1.5 + 0.5));
    return a;
  };
  const low = layer(4, 5, 0), high = layer(16, 4, 9), d = new Uint8Array(S * S * 4);   // r: clouds, g: grain, b a: the grain's slopes
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, gx = high[y * S + (x + 1) % S] - high[y * S + (x + S - 1) % S], gy = high[((y + 1) % S) * S + x] - high[((y + S - 1) % S) * S + x];
    d[i * 4] = low[i] * 255; d[i * 4 + 1] = high[i] * 255; d[i * 4 + 2] = 127.5 + Math.max(-1, Math.min(1, gx * 3)) * 127; d[i * 4 + 3] = 127.5 + Math.max(-1, Math.min(1, gy * 3)) * 127;
  }
  const texture = new THREE.DataTexture(d, S, S);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return { texture, S, low, high };
})();

// ---------- colour + heights -> colour map and normal map ----------
// depth: how strong the bumps are; cavity: how much hollows darken; grain: fine noise in both; shine(h 0..1, noise 0..1): 0..1
export function relief(n, paint, { depth = 2, cavity = 0.8, grain = 0.12, rough = 0.06, shine = () => 0.5 } = {}) {
  const make = () => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
  const cc = make(), hc = make(), c = cc.getContext('2d', { willReadFrequently: true }), h = hc.getContext('2d', { willReadFrequently: true });
  paint(c, h, n);
  const col = c.getImageData(0, 0, n, n), hp = h.getImageData(0, 0, n, n).data, H = new Float32Array(n * n), B = new Float32Array(n * n), t = new Float32Array(n * n);
  const k = NOISE.S / n, m = n - 1;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const q = ((y * k * 2) & 255) * NOISE.S + ((x * k * 2) & 255); H[y * n + x] = hp[(y * n + x) * 4] / 255 + (NOISE.high[q] - 0.5) * rough * 2; }
  const R = Math.max(3, n >> 6), W = 2 * R + 1;   // the heights blurred: what a hollow is measured against
  for (let y = 0; y < n; y++) { let s = 0; for (let i = -R; i <= R; i++) s += H[y * n + (i & m)]; for (let x = 0; x < n; x++) { t[y * n + x] = s / W; s += H[y * n + ((x + R + 1) & m)] - H[y * n + ((x - R) & m)]; } }
  for (let x = 0; x < n; x++) { let s = 0; for (let i = -R; i <= R; i++) s += t[(i & m) * n + x]; for (let y = 0; y < n; y++) { B[y * n + x] = s / W; s += t[((y + R + 1) & m) * n + x] - t[((y - R) & m) * n + x]; } }
  const nd = new Uint8Array(n * n * 4), P = col.data, dk = depth * n / 256;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, q = ((y * k) & 255) * NOISE.S + ((x * k) & 255), f = 1 + cavity * (H[i] - B[i]) + grain * (NOISE.high[q] - 0.5) * 2;
    P[i * 4] *= f; P[i * 4 + 1] *= f; P[i * 4 + 2] *= f;
    const gx = (H[y * n + ((x + 1) & m)] - H[y * n + ((x - 1) & m)]) * dk, gy = (H[((y + 1) & m) * n + x] - H[((y - 1) & m) * n + x]) * dk, l = 127 / Math.hypot(gx, gy, 1);
    const o = ((n - 1 - y) * n + x) * 4;   // (canvas rows run down, texture rows up)
    nd[o] = 127.5 - gx * l; nd[o + 1] = 127.5 + gy * l; nd[o + 2] = 127.5 + l; nd[o + 3] = 255 * Math.min(1, Math.max(0, shine(H[i], NOISE.low[q])));
  }
  c.putImageData(col, 0, 0);
  const map = new THREE.CanvasTexture(cc), normalMap = new THREE.DataTexture(nd, n, n);
  map.colorSpace = THREE.SRGBColorSpace;
  normalMap.magFilter = THREE.LinearFilter; normalMap.minFilter = THREE.LinearMipmapLinearFilter; normalMap.generateMipmaps = true;
  for (const x of [map, normalMap]) { x.wrapS = x.wrapT = THREE.RepeatWrapping; x.needsUpdate = true; }
  map.anisotropy = 4; normalMap.anisotropy = 2;
  hc.width = 0;
  return { map, normalMap };
}
const g = (v, a = 1) => `rgba(${v},${v},${v},${a})`;
// dots in both pictures: [colour, count, smallest radius, biggest, alpha, height grey, height alpha]; they wrap round the edges
function dots(c, h, n, r, list) {
  for (const [color, count, r0, r1, alpha, hv, ha] of list) for (let i = 0; i < count; i++) {
    const k = 0.4 + 0.6 * r(), px = r() * n, py = r() * n, rr = r0 + r() * (r1 - r0), a = r() * 3, sq = 0.55 + r() * 0.45;
    for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) {
      if (px + dx < -rr || px + dx > n + rr || py + dy < -rr || py + dy > n + rr) continue;
      for (const [x, s, al] of [[c, color, alpha * k], [h, g(hv ?? 0), hv == null ? 0 : (ha ?? 1) * k]]) if (al) { x.globalAlpha = al; x.fillStyle = s; x.beginPath(); x.ellipse(px + dx, py + dy, rr, rr * sq, a, 0, 7); x.fill(); }
    }
  }
  c.globalAlpha = h.globalAlpha = 1;
}
// a crack: a jagged line, dark and deep, with a lit lip
function crack(c, h, r, x, y, a, len, w, step = 9) {
  const p = [[x, y]];
  for (let i = 0; i < len; i++) { a += (r() - 0.5) * 1.3; x += Math.cos(a) * step * (0.6 + r()); y += Math.sin(a) * step * (0.6 + r()); p.push([x, y]); }
  const line = (q, s, lw, o = 0) => { q.strokeStyle = s; q.lineWidth = lw; q.lineJoin = 'round'; q.beginPath(); p.forEach(([u, v], i) => (i ? q.lineTo(u + o, v + o) : q.moveTo(u + o, v + o))); q.stroke(); };
  line(c, 'rgba(255,235,205,0.14)', w, w); line(c, 'rgba(22,12,8,0.7)', w); line(h, g(10, 0.8), w * 1.5);
}
// a block with uneven, chipped edges
function block(x, r, bx, by, w, hh, rough) {
  x.beginPath();
  const side = (x0, y0, x1, y1) => { const k = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 22)); for (let i = 0; i < k; i++) x.lineTo(x0 + (x1 - x0) * i / k + (r() - 0.5) * rough, y0 + (y1 - y0) * i / k + (r() - 0.5) * rough); };
  side(bx + 5, by, bx + w - 5, by); side(bx + w, by + 5, bx + w, by + hh - 5); side(bx + w - 5, by + hh, bx + 5, by + hh); side(bx, by + hh - 5, bx, by + 5);
  x.closePath(); x.fill();
}
const rgb = (b, v) => `rgb(${b[0] + v | 0},${b[1] + v | 0},${b[2] + v * 0.85 | 0})`;
const grainLines = (c, h, n, r, y0, y1, dark, light, count) => { for (let i = 0; i < count; i++) { const y = y0 + r() * (y1 - y0), up = r() < 0.5, a = 0.06 + r() * 0.16, t = 1 + r() * 2.4, w = r() * 5; for (const [x, s] of [[c, up ? light : dark], [h, up ? '255,255,255' : '0,0,0']]) { x.strokeStyle = `rgba(${s},${a})`; x.lineWidth = t; x.beginPath(); for (let k = 0; k <= 16; k++) { const px = k / 16 * n, py = Math.min(y1 - 1, Math.max(y0 + 1, y + Math.sin(k / 16 * 6.2832) * w)); k ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke(); } } };

// ---------- the pictures (made on first use, then shared by the maps) ----------
const made = new Map();
const once = (name, f) => () => { if (!made.has(name)) { const t = f(); made.set(name, t); if (t.map) t.map.name = name; } return made.get(name); };   // (the name: marks.js knows wood from steel by it)
const crateTex = (label) => once(`crate${label}`, () => relief(512, (c, h, n) => {
    const hh = n / 5;
    for (let i = 0; i < 5; i++) {
      const r = seeded(800 + i), v = r() * 36 - 18;
      c.fillStyle = rgb([172, 132, 84], v); c.fillRect(0, i * hh, n, hh); h.fillStyle = g(100 + r() * 30 | 0); h.fillRect(0, i * hh, n, hh);
      grainLines(c, h, n, r, i * hh + 3, (i + 1) * hh - 3, '58,34,14', '226,190,140', 30);
      for (const [x, s] of [[c, '#20120a'], [h, g(0)]]) { x.fillStyle = s; x.fillRect(0, i * hh - 3, n, 7); }
    }
    c.fillStyle = 'rgba(112,24,18,0.82)'; c.font = '118px "Ape Stencil", sans-serif'; c.textAlign = 'center'; if (label) c.fillText(label, n / 2, n / 2 + 36);
    const r = seeded(806);
    for (const x0 of [0, n - 58]) {
      for (const [x, s] of [[c, 'rgba(20,10,4,0.5)'], [h, g(60)]]) { x.fillStyle = s; x.fillRect(x0 ? x0 - 5 : 0, 0, 63, n); }
      c.fillStyle = '#8c683c'; c.fillRect(x0, 0, 58, n); h.fillStyle = g(215); h.fillRect(x0, 0, 58, n);
      for (let i = 0; i < 26; i++) { const px = x0 + 3 + r() * 52, a = 0.08 + r() * 0.16; c.fillStyle = `rgba(48,28,12,${a})`; c.fillRect(px, 0, 1.5 + r() * 2, n); h.fillStyle = `rgba(0,0,0,${a})`; h.fillRect(px, 0, 2, n); }
      for (let i = 0; i < 5; i++) for (const dx of [17, 41]) { c.fillStyle = '#3a3634'; c.beginPath(); c.arc(x0 + dx, (i + 0.5) * hh, 5, 0, 7); c.fill(); h.fillStyle = g(120); h.beginPath(); h.arc(x0 + dx, (i + 0.5) * hh, 5, 0, 7); h.fill(); }
    }
    dots(c, h, n, r, [['#2a160a', 60, 2, 9, 0.25, 60, 0.3]]);
  }, { depth: 1.8, cavity: 0.8, shine: (v, l) => 0.15 + 0.3 * l }));
export const TEX = {
  // sand (5 m): long wind ripples bent by the clouds, scuffs, pebbles
  sand: once('sand', () => relief(1024, (c, h, n) => {
    const r = seeded(41), a = c.createImageData(n, n), b = h.createImageData(n, n), S = NOISE.S;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4, q = (y >> 2) * S + (x >> 2), l = NOISE.low[q], hi = NOISE.high[((y >> 1) & 255) * S + ((x >> 1) & 255)];
      const ph = (y / n * 34 + l * 5) % 1, rip = ph < 0.72 ? ph / 0.72 : (1 - ph) / 0.28;   // a slow rise and a steep lee side
      const calm = THREE.MathUtils.smoothstep(NOISE.low[((y >> 2) + 90 & 255) * S + ((x >> 2) + 40 & 255)], 0.4, 0.62), k = rip * calm, v = 0.9 + 0.16 * k + 0.1 * (hi - 0.5) + 0.16 * (l - 0.5);
      a.data[i] = 199 * v; a.data[i + 1] = 151 * v; a.data[i + 2] = 96 * v; a.data[i + 3] = 255;
      b.data[i] = b.data[i + 1] = b.data[i + 2] = 80 + 60 * k + 60 * l; b.data[i + 3] = 255;
    }
    c.putImageData(a, 0, 0); h.putImageData(b, 0, 0);
    dots(c, h, n, r, [['#8a5c34', 34, 14, 34, 0.2, 20, 0.22], ['#7a4c2a', 420, 1, 3.4, 0.5, 190, 0.7], ['#eed3a0', 240, 1, 2.6, 0.45, 210, 0.6], ['#6a4a34', 26, 3, 8, 0.75, 235, 0.85]]);
  }, { depth: 1.5, cavity: 0.5, grain: 0.13, rough: 0.07, shine: (v, l) => 0.2 + 0.3 * l })),
  // ashlar (2 m): four courses of chipped, cracked, pitted blocks (pale: the maps tint it)
  stone: once('stone', () => relief(512, (c, h, n) => {
    c.fillStyle = '#5c4a3a'; c.fillRect(0, 0, n, n); h.fillStyle = g(30); h.fillRect(0, 0, n, n);
    const w = n / 2, hh = n / 4;
    for (let k = 0; k < 4; k++) for (let i = 0; i < 3; i++) {
      const seed = 100 + k * 7 + (i % 2), bx = i * w - (k % 2) * w / 2, by = k * hh, v = seeded(seed)() * 34 - 20;
      c.fillStyle = rgb([206, 188, 164], v); h.fillStyle = g(150 + (seeded(seed + 50)() * 50 | 0));
      for (const x of [c, h]) block(x, seeded(seed), bx + 4, by + 4, w - 8, hh - 8, 5);
      const r = seeded(seed + 9);
      for (let j = 0; j < 3; j++) { const cx = bx + (r() < 0.5 ? 8 : w - 8), cy = by + (r() < 0.5 ? 8 : hh - 8), rr = 5 + r() * 11; c.fillStyle = '#7a6450'; h.fillStyle = g(70); for (const x of [c, h]) { x.beginPath(); x.ellipse(cx, cy, rr, rr * 0.7, r() * 3, 0, 7); x.fill(); } }
      for (let j = 0; j < 9; j++) { const y = by + 10 + r() * (hh - 24), x0 = bx + 12 + r() * (w * 0.7), L = 14 + r() * 40; h.strokeStyle = g(90, 0.5); h.lineWidth = 2.4; h.beginPath(); h.moveTo(x0, y); h.lineTo(x0 + L, y + (r() - 0.5) * 12); h.stroke(); }   // chisel marks
      if (r() < 0.45) crack(c, h, r, bx + w * (0.25 + r() * 0.5), by + 6, 1.4, 8, 1.8, 11);
    }
    dots(c, h, n, seeded(5), [['#4c3828', 170, 1, 4.5, 0.4, 60, 0.6], ['#fff2dc', 120, 1, 4, 0.25, 220, 0.3], ['#8a6a4a', 24, 12, 44, 0.16]]);
  }, { depth: 2.2, cavity: 1.0, grain: 0.14, rough: 0.08, shine: (v, l) => 0.15 + 0.5 * v * l })),
  // the same stone with no joints (2 m), for drums and round things: tool marks, chips, veins, a crack or two
  rock: once('rock', () => relief(512, (c, h, n) => {
    const r = seeded(21);
    c.fillStyle = rgb([206, 188, 164], -8); c.fillRect(0, 0, n, n); h.fillStyle = g(165); h.fillRect(0, 0, n, n);
    dots(c, h, n, r, [['#a88a68', 40, 16, 60, 0.16, 130, 0.12], ['#f4e4c8', 34, 12, 50, 0.13, 200, 0.12]]);
    for (let i = 0; i < 230; i++) { const x0 = r() * n, y = 12 + r() * (n - 24), a = 1.2 + r() * 0.5, L = 14 + r() * 30; for (const [x, s] of [[c, 'rgba(70,48,32,0.22)'], [h, g(80, 0.4)]]) { x.strokeStyle = s; x.lineWidth = 2.6; for (const dx of [0, -n]) { x.beginPath(); x.moveTo(x0 + dx, y); x.lineTo(x0 + dx + Math.cos(a) * L, y + Math.sin(a) * L); x.stroke(); } } }
    for (let i = 0; i < 5; i++) crack(c, h, r, 80 + r() * 350, 60 + r() * 300, 1.4, 9, 1.7, 10);
    dots(c, h, n, r, [['#4c3828', 190, 1, 5, 0.42, 60, 0.6], ['#7a6450', 26, 5, 13, 0.6, 90, 0.7], ['#fff2dc', 90, 1, 4, 0.25, 220, 0.3]]);
  }, { depth: 2.2, cavity: 1.0, grain: 0.14, rough: 0.09, shine: (v, l) => 0.15 + 0.5 * v * l })),
  // worn flagstones under trodden sand (2 m)
  flags: once('flags', () => relief(512, (c, h, n) => {
    c.fillStyle = '#54402c'; c.fillRect(0, 0, n, n); h.fillStyle = g(40); h.fillRect(0, 0, n, n);
    [[0, 0, 256, 192], [256, 0, 256, 128], [0, 192, 160, 192], [160, 192, 200, 192], [256, 128, 256, 64], [360, 192, 152, 320], [0, 384, 360, 128]].forEach(([x0, y0, w, hh], i) => {
      const r = seeded(300 + i), v = r() * 34 - 10;
      c.fillStyle = rgb([124, 100, 74], v); h.fillStyle = g(140 + r() * 60 | 0);
      for (const x of [c, h]) block(x, seeded(340 + i), x0 + 4, y0 + 4, w - 8, hh - 8, 6);
      if (i % 2) crack(c, h, r, x0 + w * 0.4, y0 + 8, 1.3, 9, 1.8, 10);
    });
    dots(c, h, n, seeded(8), [['#caa06a', 130, 4, 26, 0.15, 110, 0.16], ['#2a1a10', 130, 1, 4, 0.35, 40, 0.5], ['#e8c890', 120, 1, 2.5, 0.35, 200, 0.4]]);
  }, { depth: 1.8, cavity: 0.9, shine: (v, l) => 0.2 + 0.8 * v * v })),
  // planks (1 m wide board of four), nailed
  planks: once('planks', () => relief(512, (c, h, n) => {
    const hh = n / 4;
    for (let i = 0; i < 4; i++) {
      const r = seeded(500 + i), v = r() * 30 - 16;
      c.fillStyle = rgb([134, 96, 64], v); c.fillRect(0, i * hh, n, hh); h.fillStyle = g(150 + r() * 50 | 0); h.fillRect(0, i * hh, n, hh);
      grainLines(c, h, n, r, i * hh + 4, (i + 1) * hh - 4, '34,18,8', '190,146,100', 46);
      if (i !== 1) { const kx = 60 + r() * 380, ky = (i + 0.5) * hh; for (let k = 4; k > 0; k--) for (const [x, s] of [[c, k % 2 ? '#3c2414' : '#70492c'], [h, g(k % 2 ? 90 : 170)]]) { x.fillStyle = s; x.beginPath(); x.ellipse(kx, ky, k * 5.5, k * 3.2, 0, 0, 7); x.fill(); } }
      const j = (i * 197 + 60) % n;
      for (const [x, s] of [[c, '#160c06'], [h, g(0)]]) { x.fillStyle = s; x.fillRect(0, i * hh, n, 5); x.fillRect(j, i * hh, 5, hh); }
      for (const nx of [j - 14, j + 18]) for (const y of [0.28, 0.72]) for (const [x, s] of [[c, '#4a4440'], [h, g(255)]]) { x.fillStyle = s; x.beginPath(); x.arc((nx + n) % n, (i + y) * hh, 4.5, 0, 7); x.fill(); }
    }
    dots(c, h, n, seeded(12), [['#1a0e06', 60, 1, 5, 0.3, 60, 0.4]]);
  }, { depth: 1.9, cavity: 0.9, shine: (v, l) => 0.25 + 0.5 * l })),
  // a floor of old boards (2.5 m): no two as wide, the joints anywhere, some darker, trodden pale down the middle
  boards: once('boards', () => relief(1024, (c, h, n) => {
    const rr = seeded(640), w = []; let sum = 0;
    while (w.length < 13) { const k = 0.7 + rr() * 0.8; w.push(k); sum += k; }
    let y = 0;
    w.forEach((k, i) => {
      const r = seeded(660 + i), hh = k / sum * n, joints = [r() * n, 0]; joints[1] = (joints[0] + n * (0.35 + r() * 0.3)) % n;
      const [a, b] = joints.sort((p, q) => p - q);
      for (const [x0, x1, s] of [[a, b, 1], [b, a + n, 2]]) {   // two boards end to end
        const v = r() * 44 - 26, up = 140 + r() * 60 | 0;
        for (const o of [0, -n]) { c.fillStyle = rgb([132 + r() * 0, 97, 66], v); c.fillRect(x0 + o, y, x1 - x0, hh); h.fillStyle = g(up); h.fillRect(x0 + o, y, x1 - x0, hh); }
        if (r() < 0.4) { const kx = x0 + (x1 - x0) * (0.15 + r() * 0.7), ky = y + hh * (0.25 + r() * 0.5), q = 0.6 + r() * 0.9; for (const o of [0, -n]) for (let m = 4; m > 0; m--) for (const [x, st] of [[c, m % 2 ? '#3a2314' : '#6b4629'], [h, g(m % 2 ? 90 : 170)]]) { x.fillStyle = st; x.beginPath(); x.ellipse(kx + o, ky, m * 5 * q, m * 2.7 * q, r() * 0.3, 0, 7); x.fill(); } }
        for (const o of [0, -n]) { for (const [x, st] of [[c, '#150c06'], [h, g(0)]]) { x.fillStyle = st; x.fillRect(x0 + o, y, 4, hh); } for (const nx of [x0 + 14 + r() * 5, x1 - 14 - r() * 5]) for (const f of hh > 70 ? [0.25, 0.75] : [0.5]) for (const [x, st] of [[c, '#3c3632'], [h, g(20)]]) { x.fillStyle = st; x.beginPath(); x.arc(nx + o, y + hh * (f + (r() - 0.5) * 0.1), 4, 0, 7); x.fill(); } }
      }
      grainLines(c, h, n, r, y + 4, y + hh - 3, '34,18,8', '190,146,100', hh * 0.5 | 0);
      const gap = 3 + r() * 4; for (const [x, st] of [[c, '#150c06'], [h, g(0)]]) { x.fillStyle = st; x.fillRect(0, y, n, gap); }
      y += hh;
    });
    dots(c, h, n, seeded(13), [['#1a0e06', 90, 1, 5, 0.3, 60, 0.4], ['#0e0805', 7, 20, 90, 0.12], ['#d8b080', 6, 30, 110, 0.07]]);
  }, { depth: 1.7, cavity: 0.8, shine: (v, l) => 0.2 + 0.55 * l })),
  // poured concrete (4 m): seams, cracks, patches worn smooth, old spills
  concrete: once('concrete', () => relief(1024, (c, h, n) => {
    const r = seeded(61);
    c.fillStyle = '#767872'; c.fillRect(0, 0, n, n); h.fillStyle = g(150); h.fillRect(0, 0, n, n);
    dots(c, h, n, r, [['#565852', 240, 10, 70, 0.14, 120, 0.12], ['#989a92', 220, 6, 50, 0.13, 190, 0.12], ['#3a241e', 30, 14, 80, 0.16], ['#2e302c', 420, 1, 4, 0.5, 30, 0.75], ['#b2b4aa', 260, 1, 3, 0.4, 210, 0.5]]);
    for (let i = 0; i < 9; i++) crack(c, h, r, 90 + r() * 840, 90 + r() * 840, r() * 7, 10, 1.6, 9);
    for (const [x, s] of [[c, '#2c2e2c'], [h, g(20)]]) { x.fillStyle = s; for (const k of [0, n / 2]) { x.fillRect(0, k, n, 7); x.fillRect(k, 0, 7, n); } }
  }, { depth: 1.8, cavity: 0.8, grain: 0.12, rough: 0.07, shine: (v, l) => 0.1 + 0.7 * THREE.MathUtils.smoothstep(l, 0.4, 0.7) })),
  // glazed tiles (2 m, 8 x 8): cracked, chipped, some gone, brown in the joints
  tile: once('tile', () => relief(512, (c, h, n) => {
    const r = seeded(71), s = n / 8;
    c.fillStyle = '#5a5a4e'; c.fillRect(0, 0, n, n); h.fillStyle = g(50); h.fillRect(0, 0, n, n);
    dots(c, h, n, r, [['#3a2a1a', 60, 6, 30, 0.3, 30, 0.4]]);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      const v = r() * 24, gone = r() < 0.045, x0 = i * s + 3, y0 = j * s + 3, w = s - 6;
      if (gone) continue;
      const gr = c.createLinearGradient(x0, y0, x0 + w, y0 + w); gr.addColorStop(0, rgb([204, 212, 194], v)); gr.addColorStop(1, rgb([184, 192, 172], v));
      c.fillStyle = gr; h.fillStyle = g(205 + r() * 30 | 0);
      for (const x of [c, h]) { x.beginPath(); x.roundRect(x0, y0, w, w, 5); x.fill(); }
      if (r() < 0.12) crack(c, h, r, x0 + 6, y0 + r() * w, 0, 5, 1.4, 8);
      if (r() < 0.14) { c.fillStyle = '#8a7a64'; h.fillStyle = g(90); const cx = x0 + (r() < 0.5 ? 0 : w), cy = y0 + (r() < 0.5 ? 0 : w); for (const x of [c, h]) { x.beginPath(); x.arc(cx, cy, 5 + r() * 9, 0, 7); x.fill(); } }
    }
    for (let i = 0; i < 16; i++) { const px = r() * n, L = 60 + r() * 240, y0 = r() * n, gr = c.createLinearGradient(0, y0, 0, y0 + L); gr.addColorStop(0, 'rgba(74,48,22,0.34)'); gr.addColorStop(1, 'rgba(74,48,22,0)'); c.fillStyle = gr; c.fillRect(px, y0, 3 + r() * 9, L); }   // runs of rust
    dots(c, h, n, r, [['#2a1c10', 120, 1, 6, 0.2]]);
  }, { depth: 1.5, cavity: 0.5, grain: 0.05, rough: 0.012, shine: (v) => (v > 0.6 ? 1 : 0.08) })),
  // bricks (2 m)
  brick: once('brick', () => relief(512, (c, h, n) => {
    c.fillStyle = '#4c423a'; c.fillRect(0, 0, n, n); h.fillStyle = g(60); h.fillRect(0, 0, n, n);
    const w = n / 8, hh = n / 16;
    for (let k = 0; k < 16; k++) for (let i = 0; i < 9; i++) {
      const id = 700 + k * 16 + (i % 8), r = seeded(id), v = r() * 44 - 14, bx = i * w - (k % 2) * w / 2;
      if (r() < 0.02) continue;
      c.fillStyle = `rgb(${112 + v | 0},${64 + v * 0.7 | 0},${50 + v * 0.55 | 0})`; h.fillStyle = g(150 + r() * 80 | 0);
      for (const x of [c, h]) block(x, seeded(id + 1), bx + 2.5, k * hh + 2.5, w - 5, hh - 5, 3);
    }
    dots(c, h, n, seeded(7), [['#1c1410', 200, 1, 5, 0.35, 50, 0.5], ['#1c1410', 26, 12, 50, 0.14], ['#c8b8a0', 22, 5, 26, 0.12]]);
  }, { depth: 2, cavity: 1, shine: (v, l) => 0.1 + 0.2 * l })),
  // steel plate (2 m): brushed, dented, riveted, rust creeping in from the seams
  steel: once('steel', () => relief(512, (c, h, n) => {
    const r = seeded(81);
    c.fillStyle = '#87919a'; c.fillRect(0, 0, n, n); h.fillStyle = g(150); h.fillRect(0, 0, n, n);
    for (let i = 0; i < 420; i++) { const y = r() * n, a = 0.03 + r() * 0.08, t = 1 + r() * 2.4, w = r() < 0.5 ? '255,255,255' : '16,24,30'; c.fillStyle = `rgba(${w},${a})`; c.fillRect(0, y, n, t); h.fillStyle = `rgba(${w},${a * 0.6})`; h.fillRect(0, y, n, t); }
    dots(c, h, n, r, [['#5c666c', 14, 20, 60, 0.12, 110, 0.22], ['#2e3438', 90, 1, 4, 0.3, 90, 0.4]]);
    for (let i = 0; i < 26; i++) { const x0 = r() * n, y0 = r() * n, a = r() * 7, L = 14 + r() * 60; for (const [x, s] of [[c, 'rgba(230,238,244,0.35)'], [h, g(70, 0.5)]]) { x.strokeStyle = s; x.lineWidth = 1.2; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x0 + Math.cos(a) * L, y0 + Math.sin(a) * L); x.stroke(); } }
    for (const k of [0, n / 2]) { for (const [x, s] of [[c, '#22282c'], [h, g(20)]]) { x.fillStyle = s; x.fillRect(0, k, n, 4); x.fillRect(k, 0, 4, n); } }
    for (const kx of [0, n / 2]) for (const ky of [0, n / 2]) for (let i = 0; i < 5; i++) for (const [px, py] of [[kx + 14, ky + 26 + i * 51], [kx + n / 2 - 10, ky + 26 + i * 51]]) { c.fillStyle = '#454d52'; c.beginPath(); c.arc(px, py + 1.5, 6, 0, 7); c.fill(); c.fillStyle = '#9aa6ae'; c.beginPath(); c.arc(px, py, 4.6, 0, 7); c.fill(); h.fillStyle = g(245); h.beginPath(); h.arc(px, py, 5.4, 0, 7); h.fill(); }
    for (let i = 0; i < 60; i++) { const on = r() < 0.5, k = r() < 0.5 ? 2 : n / 2 + 2, l = r() * n; dots1(c, h, n, on ? l : k + (r() - 0.5) * 12, on ? k + (r() - 0.5) * 12 : l, 3 + r() * 13, r() < 0.5 ? '#6a3216' : '#8a4a20', 0.34, 120, 0.2); }
  }, { depth: 1.5, cavity: 0.7, grain: 0.05, rough: 0.012, shine: (v, l) => 0.35 + 0.65 * THREE.MathUtils.smoothstep(l, 0.25, 0.6) })),
  // tread plate (1 m): raised bars crossing, worn bright, dirt between
  tread: once('tread', () => relief(256, (c, h, n) => {
    const r = seeded(91), s = n / 8;
    c.fillStyle = '#4e4a44'; c.fillRect(0, 0, n, n); h.fillStyle = g(60); h.fillRect(0, 0, n, n);
    dots(c, h, n, r, [['#6a3c1c', 40, 4, 20, 0.3], ['#1c1a18', 40, 4, 16, 0.3]]);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) for (const [x, st, w] of [[c, '#2a2826', 9], [c, '#918c82', 6], [h, g(240), 7]]) { x.save(); x.translate((i + 0.5) * s, (j + 0.5) * s); x.rotate((i + j) % 2 ? 0.785 : -0.785); x.strokeStyle = st; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); x.moveTo(-10, 0); x.lineTo(10, 0); x.stroke(); x.restore(); }
  }, { depth: 2, cavity: 0.6, shine: (v) => (v > 0.6 ? 1 : 0.25) })),
  // rubber belt (1.2 m)
  belt: once('belt', () => relief(256, (c, h, n) => {
    const r = seeded(95);
    c.fillStyle = '#2c2e30'; c.fillRect(0, 0, n, n); h.fillStyle = g(90); h.fillRect(0, 0, n, n);
    for (let i = 0; i < 8; i++) { c.fillStyle = '#3e4144'; c.fillRect(0, i * 32, n, 11); h.fillStyle = g(200); h.fillRect(0, i * 32, n, 11); }
    dots(c, h, n, r, [['#5a1210', 26, 5, 26, 0.5], ['#141414', 60, 2, 9, 0.3, 60, 0.3]]);
  }, { depth: 1.6, cavity: 0.8, shine: (v, l) => 0.3 + 0.7 * l })),
  // a slatted crate, one face to a repeat; stamped MEAT in the Meatworks
  crate: crateTex('MEAT'), box: crateTex(''),
  // the forest floor (5 m): trodden mud, dead leaves, roots, pebbles
  mud: once('mud', () => relief(1024, (c, h, n) => {
    const r = seeded(141);
    c.fillStyle = '#5c4d3c'; c.fillRect(0, 0, n, n); h.fillStyle = g(130); h.fillRect(0, 0, n, n);
    dots(c, h, n, r, [['#3a2e24', 150, 14, 80, 0.2, 80, 0.2], ['#7a6a50', 130, 12, 60, 0.16, 180, 0.18], ['#241c16', 60, 8, 26, 0.35, 40, 0.5], ['#3c4a2a', 34, 14, 60, 0.2, 170, 0.12]]);
    for (let i = 0; i < 15; i++) { let x = r() * n, y = r() * n, a = r() * 7; for (let k = 0; k < 26; k++) { a += (r() - 0.5) * 0.7; x += Math.cos(a) * 11; y += Math.sin(a) * 11; dots1(c, h, n, (x + n) % n, (y + n) % n, 6.5 - k * 0.2, '#43321f', 0.9, 215, 0.9); } }   // roots
    dots(c, h, n, r, [['#8c8474', 150, 2, 8, 0.8, 235, 0.9], ['#2a2119', 900, 1, 3, 0.5, 60, 0.5]]);
    for (let i = 0; i < 520; i++) {   // leaves
      const px = r() * n, py = r() * n, a = r() * 7, L = 6 + r() * 9, col = ['#7a5a30', '#5e4426', '#8a6a3a', '#4c3c26', '#6e3f22'][i % 5];
      for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) { if (px + dx < -20 || px + dx > n + 20 || py + dy < -20 || py + dy > n + 20) continue; for (const [x, s] of [[c, col], [h, g(185 + (i % 4) * 14)]]) { x.fillStyle = s; x.beginPath(); x.ellipse(px + dx, py + dy, L, L * 0.42, a, 0, 7); x.fill(); } }
    }
  }, { depth: 1.7, cavity: 0.9, grain: 0.18, rough: 0.12, shine: (v, l) => 0.25 + 0.75 * l * (1 - v) })),
  // cliff rock (4 m): layers, slabs, cracks, lichen
  cliff: once('cliff', () => relief(512, (c, h, n) => {
    const r = seeded(151);
    c.fillStyle = '#8c8c90'; c.fillRect(0, 0, n, n); h.fillStyle = g(130); h.fillRect(0, 0, n, n);
    for (let i = 0; i < 26; i++) {   // slabs, each at its own depth
      const w = 60 + r() * 190, hh = 26 + r() * 70, bx = r() * n, by = r() * n, v = r() * 40 - 24, d = 90 + r() * 130 | 0, sd = i + 160;
      for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) { c.fillStyle = rgb([140, 140, 144], v); h.fillStyle = g(d); for (const x of [c, h]) block(x, seeded(sd), bx + dx, by + dy, w, hh, 13); }
    }
    grainLines(c, h, n, r, 2, n - 2, '30,30,34', '200,200,206', 60);
    for (let i = 0; i < 9; i++) crack(c, h, r, 60 + r() * 390, 50 + r() * 300, 1 + r(), 9, 2, 10);
    dots(c, h, n, r, [['#3c3c40', 260, 1, 5, 0.4, 60, 0.6], ['#c8c8c4', 90, 1, 4, 0.25, 210, 0.3], ['#5c6a48', 26, 8, 30, 0.28], ['#26262a', 20, 16, 50, 0.16]]);
  }, { depth: 2.6, cavity: 1.1, grain: 0.18, rough: 0.12, shine: (v, l) => 0.15 + 0.6 * l * v })),
  // bark (its streaks run up): deep furrows and plates
  bark: once('bark', () => relief(256, (c, h, n) => {
    const r = seeded(171);
    c.fillStyle = '#6e5840'; c.fillRect(0, 0, n, n); h.fillStyle = g(170); h.fillRect(0, 0, n, n);
    for (let i = 0; i < 64; i++) {
      const px = r() * n, w = 1.5 + r() * 6, a = 5 + r() * 9, ph = r() * 7, dark = i % 4;
      for (const dx of [-n, 0, n]) for (const [x, s] of [[c, dark ? `rgba(34,22,14,${0.3 + r() * 0.4})` : 'rgba(150,124,94,0.4)'], [h, dark ? g(30, 0.6) : g(235, 0.5)]]) { x.strokeStyle = s; x.lineWidth = w; x.beginPath(); for (let k = 0; k <= 24; k++) { const y = k / 24 * n, q = px + dx + Math.sin(k / 24 * 12.566 + ph) * a; k ? x.lineTo(q, y) : x.moveTo(q, y); } x.stroke(); }
    }
    for (let i = 0; i < 40; i++) { const x0 = r() * n, y = r() * n, L = 8 + r() * 22; for (const [x, s] of [[c, 'rgba(28,18,12,0.5)'], [h, g(40, 0.6)]]) { x.fillStyle = s; x.fillRect(x0, y, L, 2.5); } }
    dots(c, h, n, r, [['#56663a', 12, 6, 22, 0.25], ['#241810', 30, 2, 7, 0.4, 60, 0.5]]);
  }, { depth: 2.6, cavity: 1.1, grain: 0.14, rough: 0.08, shine: () => 0.15 })),
  // hazard paint on steel, chipped (1 m)
  stripe: once('stripe', () => relief(256, (c, h, n) => {
    c.fillStyle = '#d2a01c'; c.fillRect(0, 0, n, n); h.fillStyle = g(190); h.fillRect(0, 0, n, n);
    c.fillStyle = '#1c1b1a'; for (let i = -2; i < 3; i++) { c.beginPath(); c.moveTo(i * 128, n); c.lineTo(i * 128 + 64, n); c.lineTo(i * 128 + 64 + n, 0); c.lineTo(i * 128 + n, 0); c.fill(); }
    dots(c, h, n, seeded(97), [['#6e6a62', 70, 1, 6, 1, 110, 1], ['#6a3a1c', 34, 1, 4, 0.9, 100, 1], ['#1a1410', 30, 5, 22, 0.16]]);
  }, { depth: 1.5, cavity: 0.5, shine: (v) => (v > 0.6 ? 0.8 : 0.4) })),
  // coarse cloth (its own length to a repeat)
  cloth: once('cloth', () => relief(256, (c, h, n) => {
    c.fillStyle = '#e8e0d8'; c.fillRect(0, 0, n, n); h.fillStyle = g(120); h.fillRect(0, 0, n, n);
    for (let i = 0; i < n; i += 4) { h.fillStyle = g(255, 0.3); h.fillRect(i, 0, 2, n); h.fillStyle = g(0, 0.3); h.fillRect(0, i, n, 2); }
    dots(c, h, n, seeded(99), [['#5a4030', 30, 6, 34, 0.18], ['#2a1a12', 50, 1, 5, 0.3]]);
    c.fillStyle = '#c8a24a'; for (const x of [14, n - 22]) c.fillRect(x, 0, 8, n);
  }, { depth: 1, cavity: 0.8, grain: 0.16, shine: () => 0.1 })),
};
function dots1(c, h, n, px, py, r, color, a, hv, ha) {
  for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) for (const [x, s, al] of [[c, color, a], [h, g(hv), ha]]) { x.globalAlpha = al; x.fillStyle = s; x.beginPath(); x.ellipse(px + dx, py + dy, r, r * 0.7, px, 0, 7); x.fill(); }
  c.globalAlpha = h.globalAlpha = 1;
}
// dried blood: a splat with drops round it (see-through round them)
let blood = null;
export function bloodPicture() {
  if (blood) return blood;
  const cv = document.createElement('canvas'), x = cv.getContext('2d');
  cv.width = cv.height = 256;
  const r = seeded(66);
  x.fillStyle = '#4a0a08';
  x.globalAlpha = 0.85;
  for (let i = 0; i < 26; i++) { const a = r() * 7, d = r() ** 1.6 * 62; x.beginPath(); x.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 14 + r() * 22, 0, 7); x.fill(); }
  for (let i = 0; i < 46; i++) { const a = r() * 7, d = 60 + r() * 58; x.beginPath(); x.ellipse(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 2 + r() * 9, 1.5 + r() * 4, a, 0, 7); x.fill(); }
  x.fillStyle = '#2a0404'; x.globalAlpha = 0.35;
  for (let i = 0; i < 10; i++) { const a = r() * 7, d = r() * 40; x.beginPath(); x.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 8 + r() * 18, 0, 7); x.fill(); }
  blood = new THREE.CanvasTexture(cv);
  blood.colorSpace = THREE.SRGBColorSpace; blood.anisotropy = 4;
  return blood;
}
