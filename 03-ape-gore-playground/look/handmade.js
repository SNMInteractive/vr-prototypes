// What people in this place made with their own hands (Shady, Dec 26: "make the game look way more human made"):
// lettering brushed on by somebody, boards nailed together from planks of different lengths, beams cut with an axe,
// woven rugs, scribbles on the walls. Nothing here is quite straight, and no two are the same.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE, seeded } from './textures.js';

// ---------- letters (assets/fonts: open fonts, their licences beside them) ----------
export const PAINT = '"Ape Paint", sans-serif', THIN = '"Ape Thin", sans-serif', MARKER = '"Ape Marker", cursive', TYPED = '"Ape Typed", serif', SCREEN = '"Ape Screen", monospace', STENCIL = '"Ape Stencil", sans-serif';
await Promise.race([
  Promise.allSettled([['Ape Paint', 'londrina-solid-900'], ['Ape Thin', 'londrina-solid-400'], ['Ape Marker', 'permanent-marker'], ['Ape Typed', 'special-elite'], ['Ape Screen', 'vt323'], ['Ape Stencil', 'saira-stencil-one']]
    .map(([name, file]) => new FontFace(name, `url(${new URL(`../assets/fonts/${file}.woff2`, import.meta.url)})`).load().then((f) => document.fonts.add(f)))),
  new Promise((r) => setTimeout(r, 6000)),   // (a font that doesn't come: the next best one the browser has)
]);

const hash = (s) => { let h = 7; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };
const newCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const css = (c) => (typeof c === 'number' ? '#' + new THREE.Color(c).getHexString() : c);

// signs the fonts don't have, as strokes in a box one letter high: x to the right, y down from the middle
const STROKES = {
  '←': [[[0.8, 0], [0.12, 0.02]], [[0.36, -0.25], [0.1, 0.02], [0.38, 0.26]]],
  '→': [[[0.08, 0.02], [0.76, 0]], [[0.5, -0.26], [0.78, 0], [0.52, 0.25]]],
  '↑': [[[0.42, 0.36], [0.44, -0.3]], [[0.18, -0.06], [0.44, -0.34], [0.7, -0.04]]],
};
export function textWidth(x, text, size, font = PAINT, space = 0) {
  x.font = `${size}px ${font}`;
  let w = 0;
  for (const c of text) w += (STROKES[c] ? size * 0.88 : x.measureText(c).width) + space * size;
  return w - space * size;
}
// text by hand: every letter a bit higher or lower, bigger or smaller, and leaning its own way. cy: the middle of the
// capitals. maxW: the room there is (the letters get smaller). Gives back how wide it came out.
export function letters(x, text, cx, cy, size, { font = PAINT, color = '#f2e2b0', align = 'center', maxW = Infinity, shaky = 1, space = 0.015 } = {}) {
  text = String(text);
  const fit = maxW / Math.max(1, textWidth(x, text, size, font, space));
  if (fit < 1) size *= fit;
  const w = textWidth(x, text, size, font, space), r = seeded(hash(text));
  let at = align === 'center' ? cx - w / 2 : align === 'right' ? cx - w : cx;
  x.save();
  x.fillStyle = x.strokeStyle = color; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.lineCap = x.lineJoin = 'round';
  x.font = `${size}px ${font}`;
  const drift = (r() - 0.5) * 0.02 * shaky;   // the whole line climbs or sinks a little
  for (const c of text) {
    const cw = STROKES[c] ? size * 0.88 : x.measureText(c).width, k = 1 + (r() - 0.5) * 0.07 * shaky;
    x.save();
    x.translate(at + cw / 2, cy + (at - cx) * drift + (r() - 0.5) * size * 0.05 * shaky); x.rotate((r() - 0.5) * 0.075 * shaky); x.scale(k, k * (1 + (r() - 0.5) * 0.05 * shaky));
    if (STROKES[c]) { x.lineWidth = size * 0.15; for (const l of STROKES[c]) { x.beginPath(); l.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo']((a - 0.44) * size, b * size)); x.stroke(); } }
    else x.fillText(c, 0, size * 0.35);
    x.restore();
    at += cw + space * size;
  }
  x.restore();
  return w;
}
// a line drawn by hand from a to b
export function handLine(x, x0, y0, x1, y1, width, color, seed = 1) {
  const r = seeded(seed), n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 45));
  x.save(); x.strokeStyle = color; x.lineCap = x.lineJoin = 'round';
  let px = x0, py = y0;
  for (let i = 1; i <= n; i++) { const qx = x0 + (x1 - x0) * i / n + (r() - 0.5) * width * 0.7, qy = y0 + (y1 - y0) * i / n + (r() - 0.5) * width * 0.7; x.lineWidth = width * (0.75 + r() * 0.5); x.beginPath(); x.moveTo(px, py); x.lineTo(qx, qy); x.stroke(); px = qx; py = qy; }
  x.restore();
}
export function handBox(x, a, b, c, d, width, color, seed = 1) {
  const o = width * 0.8;
  handLine(x, a - o, b, c + o * 0.4, b, width, color, seed); handLine(x, c, b - o * 0.5, c, d + o, width, color, seed + 1);
  handLine(x, c + o, d, a - o * 0.3, d, width, color, seed + 2); handLine(x, a, d + o * 0.6, a, b - o, width, color, seed + 3);
}
// a blob of paint: not round
export function daub(x, cx, cy, R, color, seed = 1) {
  const r = seeded(seed), n = 9, p = Array.from({ length: n }, (_, i) => { const a = i / n * 6.283, k = R * (0.84 + r() * 0.3); return [cx + Math.cos(a) * k, cy + Math.sin(a) * k]; });
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  x.fillStyle = css(color); x.beginPath(); x.moveTo(...mid(p[n - 1], p[0]));
  for (let i = 0; i < n; i++) x.quadraticCurveTo(...p[i], ...mid(p[i], p[(i + 1) % n]));
  x.fill();
}
// bends a picture so no line in it is straight and no circle round. It still repeats if it did before
export function wobble(c, amp = 3, waves = 1, seed = 0) {
  const x = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height, from = x.getImageData(0, 0, W, H), to = x.createImageData(W, H);
  const a = new Uint32Array(from.data.buffer), b = new Uint32Array(to.data.buffer), L = NOISE.low, S = NOISE.S, sh = seed * 71;
  const kx = S * waves / W, ky = S * waves / H, d = amp * 3;
  for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) {
    const u = (i * kx + sh) & 255, v = (y * ky + sh) & 255;
    const sx = (Math.round(i + (L[v * S + u] - 0.5) * d) % W + W) % W, sy = (Math.round(y + (L[((v + 97) & 255) * S + ((u + 41) & 255)] - 0.5) * d) % H + H) % H;
    b[y * W + i] = a[sy * W + sx];
  }
  x.putImageData(to, 0, 0);
  return c;
}

// ---------- boards ----------
// How a board of w x h m is cut: planks one above the other, none as long as the next
// lines, px: what will be written on it: whoever painted it kept small letters off the gaps
function cuts(w, h, seed, lines, px) {
  const r = seeded(seed), total = lines.reduce((s, l) => s + l.size * 1.12, 0) / px, edge = [0];
  if (lines.length > 1 && total <= h * 1.1) {
    let y = (h + total) / 2;   // (from the top line down; a plank is 11 cm at least)
    const gaps = lines.slice(0, -1).map((l) => (y -= l.size * 1.12 / px)).reverse();
    for (const g of gaps) if (g - edge[edge.length - 1] * h > 0.11 && h - g > 0.11) edge.push(g / h);
  } else { const n = Math.max(1, Math.round(h / 0.27)); for (let i = 1; i < n; i++) edge.push((i + (r() - 0.5) * 0.3) / n); }
  edge.push(1);
  return edge.slice(1).map((b, i) => ({ y0: edge[i], y1: b, l: r() * 0.022, r: 1 - r() * 0.022, a: (r() - 0.5) * 0.012, b: (r() - 0.5) * 0.012, z: (r() - 0.5) * 0.008, tone: r(), sun: r() }));
}
const GRAIN = new Map();
function grainPicture() {   // the grain and the knots of old wood, dark on clear: laid over every plank
  if (GRAIN.has(0)) return GRAIN.get(0);
  const c = newCanvas(1024, 256), x = c.getContext('2d'), r = seeded(52);
  const knots = Array.from({ length: 5 }, () => [r() * 1024, r() * 256, 7 + r() * 9]);
  for (let i = 0; i < 74; i++) {
    let y = i * 3.5 + r() * 3; const f = r() * 6;
    x.strokeStyle = `rgba(22,10,3,${0.12 + r() * 0.26})`; x.lineWidth = 0.7 + r() * 1.7; x.beginPath();
    for (let i2 = 0; i2 <= 1024; i2 += 16) { let q = y + Math.sin(i2 * 0.006 + f) * 4; for (const [a, b, R] of knots) { const g = Math.exp(-(((i2 - a) / (R * 3.2)) ** 2)); q += (q < b ? -1 : 1) * g * Math.max(0, R * 1.3 - Math.abs(q - b) * 0.35); } x[i2 ? 'lineTo' : 'moveTo'](i2, q); }
    x.stroke();
  }
  for (const [a, b, R] of knots) for (let k = 3; k > 0; k--) { x.fillStyle = `rgba(20,8,2,${0.22 + (3 - k) * 0.14})`; x.beginPath(); x.ellipse(a, b, R * k / 3 * 1.3, R * k / 3 * 0.8, 0.2, 0, 7); x.fill(); }
  GRAIN.set(0, c);
  return c;
}
// worn: paint that came off, as holes in what is drawn on x (its own layer)
function wear(x, w, h, seed, amount = 1) {
  const r = seeded(seed + 5);
  x.save(); x.globalCompositeOperation = 'destination-out';
  for (let i = 0, n = w * h / 1500 * amount; i < n; i++) { x.globalAlpha = 0.25 + r() * 0.75; const big = r() ** 6; x.beginPath(); x.ellipse(r() * w, r() * h, 0.8 + big * 11 + r() * 2, 0.5 + big * 4 + r(), (r() - 0.5) * 0.7, 0, 7); x.fill(); }
  for (let i = 0, n = h / 7 * amount; i < n; i++) { x.globalAlpha = 0.1 + r() * 0.3; x.fillRect(r() * w, r() * h, 30 + r() * w * 0.3, 0.7 + r() * 1.3); }
  x.restore();
}
// what is under the letters. style: 'wood' (painted planks), 'enamel' (a tin plate, chipped), 'chalk' (a slate), 'card' (cardboard)
function backing(w, h, style, bg, planks, seed) {
  const c = newCanvas(w, h), x = c.getContext('2d'), r = seeded(seed), P = (n) => n * h;
  if (style === 'wood') {
    for (const p of planks) {   // (y0 is the bottom one, as in the shape)
      const y = P(1 - p.y1), hh = P(p.y1 - p.y0);
      x.fillStyle = `hsl(${24 + p.tone * 8},${26 + p.sun * 14}%,${23 + p.tone * 9}%)`; x.fillRect(0, y, w, hh + 1);
    }
    if (bg) {   // the paint: rubbed off at the ends and along the edges
      const l = newCanvas(w, h), q = l.getContext('2d');
      q.fillStyle = bg; q.fillRect(0, 0, w, h);
      for (let i = 0; i < h / 5; i++) { q.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,240,210'},${0.03 + r() * 0.06})`; q.fillRect(-20, r() * h, w + 40, 2 + r() * 9); }   // brush marks
      wear(q, w, h, seed, 1.5);
      q.globalCompositeOperation = 'destination-out';
      for (const p of planks) for (let i = 0; i < w / 26; i++) { q.globalAlpha = 0.4 + r() * 0.6; const top = r() < 0.5; q.beginPath(); q.ellipse(r() * w, P(1 - (top ? p.y1 : p.y0)), 4 + r() * 22, 1 + r() * 5, 0, 0, 7); q.fill(); }
      for (let i = 0; i < h / 9; i++) for (const e of [0, w]) { q.globalAlpha = 0.5 + r() * 0.5; q.beginPath(); q.ellipse(e, r() * h, 3 + r() * r() * 30, 2 + r() * 7, 0, 0, 7); q.fill(); }
      x.drawImage(l, 0, 0);
    }
    for (const p of planks) {
      const y = P(1 - p.y1), hh = P(p.y1 - p.y0);
      x.save(); x.beginPath(); x.rect(0, y, w, hh); x.clip(); x.globalAlpha = bg ? 0.55 : 0.95;
      x.drawImage(grainPicture(), p.tone * 300, p.sun * 90, Math.min(724, w), 150, 0, y, w, hh); x.restore();
      x.fillStyle = 'rgba(0,0,0,0.4)'; x.fillRect(0, y + hh - 3, w, 3); x.fillStyle = 'rgba(255,230,190,0.13)'; x.fillRect(0, y, w, 2);
      for (const e of [0.035, 0.965]) {   // nails, and the rust that ran from them
        const nx = w * e + (r() - 0.5) * 8, ny = y + hh * (0.35 + r() * 0.3), run = 6 + r() * 20;
        const g = x.createLinearGradient(0, ny, 0, ny + run); g.addColorStop(0, 'rgba(70,26,8,0.6)'); g.addColorStop(1, 'rgba(70,26,8,0)'); x.fillStyle = g; x.fillRect(nx - 2, ny, 4, run);
        x.fillStyle = '#15110f'; x.beginPath(); x.arc(nx, ny, 5, 0, 7); x.fill(); x.fillStyle = '#6d655c'; x.beginPath(); x.arc(nx - 1.2, ny - 1.4, 2.4, 0, 7); x.fill();
      }
    }
  } else if (style === 'enamel') {
    x.fillStyle = '#4a2412'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < w * h / 700; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '20,8,3' : '150,70,25'},${0.1 + r() * 0.3})`; x.beginPath(); x.arc(r() * w, r() * h, 1 + r() * 5, 0, 7); x.fill(); }
    const l = newCanvas(w, h), q = l.getContext('2d');
    q.fillStyle = bg ?? '#e4dfd0'; q.fillRect(0, 0, w, h);
    q.globalCompositeOperation = 'destination-out';
    const chip = (px, py, R) => daub(q, px, py, R, '#000', (r() * 1e6) | 0);
    for (let i = 0; i < (w + h) / 26; i++) { const side = r() * 4 | 0, a = r(); chip(side < 2 ? a * w : side === 2 ? 0 : w, side > 1 ? a * h : side ? h : 0, 2 + r() ** 3 * 22); }
    for (let i = 0; i < 4; i++) chip(r() * w, r() * h, 2 + r() * 9);
    const spots = [[0.03, 0.09], [0.97, 0.09], [0.03, 0.91], [0.97, 0.91]].map(([a, b]) => [Math.max(16, a * w) - (a > 0.5 ? Math.max(0, 16 - (1 - a) * w) : 0), b * h]);
    for (const [a, b] of spots) chip(a, b, 9 + r() * 7);
    x.drawImage(l, 0, 0);
    for (const [a, b] of spots) {
      const run = 20 + r() * h * 0.35, g = x.createLinearGradient(0, b, 0, b + run); g.addColorStop(0, 'rgba(90,40,14,0.55)'); g.addColorStop(1, 'rgba(90,40,14,0)'); x.fillStyle = g; x.fillRect(a - 3, b, 5 + r() * 4, run);
      x.fillStyle = '#26201c'; x.beginPath(); x.arc(a, b, 6, 0, 7); x.fill(); x.strokeStyle = '#8a8078'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(a - 4, b - 2); x.lineTo(a + 4, b + 2); x.stroke();
    }
    const g = x.createLinearGradient(0, 0, w * 0.3, h); g.addColorStop(0, 'rgba(60,40,20,0)'); g.addColorStop(1, 'rgba(60,40,20,0.22)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  } else if (style === 'chalk') {
    x.fillStyle = bg ?? '#23292a'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { x.save(); x.translate(r() * w, r() * h); x.rotate(-0.5 + r() * 0.8); const R = 40 + r() * w * 0.25, g = x.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, `rgba(226,226,214,${0.03 + r() * 0.045})`); g.addColorStop(1, 'rgba(226,226,214,0)'); x.fillStyle = g; x.scale(1, 0.3); x.beginPath(); x.arc(0, 0, R, 0, 7); x.fill(); x.restore(); }   // wiped with a sleeve
    for (let i = 0; i < 40; i++) handLine(x, r() * w, r() * h, r() * w, r() * h, 0.5, 'rgba(0,0,0,0.14)', i);
  } else {
    x.fillStyle = bg ?? '#b08a58'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 7) { x.fillStyle = `rgba(60,34,10,${0.03 + r() * 0.05})`; x.fillRect(i, 0, 3, h); }
    for (let i = 0; i < 12; i++) { const px = r() * w, py = r() * h, R = 12 + r() * 60, g = x.createRadialGradient(px, py, 0, px, py, R); g.addColorStop(0, `rgba(66,36,12,${0.05 + r() * 0.13})`); g.addColorStop(1, 'rgba(66,36,12,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); }
    handLine(x, w * (0.3 + r() * 0.4), 0, w * (0.3 + r() * 0.4), h, 2, 'rgba(50,26,8,0.25)', seed);
    x.fillStyle = 'rgba(214,204,170,0.75)'; for (const e of [0.06, 0.94]) { x.save(); x.translate(w * e, h * 0.09); x.rotate(e < 0.5 ? -0.7 : 0.6); x.fillRect(-w * 0.09, -h * 0.05, w * 0.18, h * 0.1); x.restore(); }   // tape
  }
  return c;
}
// its shape: real planks with gaps between them, or a plate with cut corners, front near z = 0.012, back in the wall
function boardShape(w, h, style, planks, seed) {
  const r = seeded(seed + 3), geos = [], back = -0.018;
  const slab = (pts, z) => {   // pts: the outline, anticlockwise; it is as thick as the wall is far
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a * w - w / 2, b * h - h / 2))), { depth: z - back, bevelEnabled: false }).translate(0, 0, back);
    const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, Math.min(0.995, Math.max(0.005, p.getX(i) / w + 0.5)), Math.min(0.995, Math.max(0.005, p.getY(i) / h + 0.5)));
    geos.push(g);
  };
  if (style === 'wood') for (const p of planks) { const gap = 0.0035 / h, e = 0.004, m = (p.y0 + p.y1) / 2, y0 = p.y0 + gap, y1 = p.y1 - gap; slab([[p.l, y0 + p.a], [p.r, y0 + p.b], [p.r + (r() - 0.5) * e, m], [p.r - r() * e, y1 + p.b], [p.l + r() * e, y1 + p.a], [p.l + (r() - 0.5) * e, m]].map(([a, b]) => [a, Math.min(1.01, Math.max(-0.01, b))]), 0.013 + p.z); }
  else if (style === 'enamel') { const a = 0.03 / w, b = 0.03 / h; slab([[a, 0], [1 - a, 0], [1, b], [1, 1 - b], [1 - a, 1], [a, 1], [0, 1 - b], [0, b]], 0.008); }
  else { const j = () => (r() - 0.5) * (style === 'card' ? 0.022 : 0.004); slab([[j(), j()], [0.5, j()], [1 + j(), j()], [1 + j(), 0.55], [1 + j(), 1 + j()], [0.45, 1 + j()], [j(), 1 + j()], [j(), 0.4]], 0.01); }
  const g = mergeGeometries(geos);
  g.parameters = { width: w, height: h };
  return g;
}
// A sign, looking down +z, its back at the wall. lines: [{ text, size (px, 256 to a metre), color, font }].
// surface: the map's (look/surface.js), so it lies in the room's light; without one it is lit by itself.
// layout: lines like those it will get later, when it starts empty. redraw(lines) paints it again; clear() gives the empty board to draw on (then .done()).
const INK = { wood: '#f2e2b0', enamel: '#1d1a18', chalk: '#e9e6d8', card: '#1b1512' }, FACE_OF = { wood: PAINT, enamel: STENCIL, chalk: MARKER, card: MARKER };
export function makeSign(lines, w, h, { style = 'wood', bg = null, px = 256, surface = null, draw = null, font = null, tilt = 1, bright = 1.5, seed = null, layout = lines } = {}) {
  seed ??= hash(lines.map((l) => l.text).join('') + w + style + (bg ?? ''));
  const c = newCanvas(w * px, h * px), W = c.width, H = c.height, x = c.getContext('2d'), planks = cuts(w, h, seed, layout, px), back = backing(W, H, style, bg, planks, seed);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const color = new THREE.Color(0xffffff).multiplyScalar(bright), geo = boardShape(w, h, style, planks, seed);
  const m = new THREE.Mesh(geo, surface ? surface.mat(0xffffff, null, { shine: style === 'enamel' ? 0.5 : 0, bump: 0.2, grain: 1.6, grainAmt: 0.2, stain: 0.25, foot: 0 }, { map: tex }) : new THREE.MeshBasicMaterial({ map: tex }));
  if (surface) m.material.color.copy(color); else m.material.color.setScalar(0.82);
  m.rotation.z = (seeded(seed + 9)() - 0.5) * 0.045 * tilt;   // (nobody hangs a sign dead straight)
  m.clear = () => { x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.drawImage(back, 0, 0); return x; };
  m.done = () => { tex.needsUpdate = true; };
  m.write = (ls, amount = 0.6) => {   // the letters on a layer of their own, worn, then onto the board
    const l = newCanvas(W, H), q = l.getContext('2d');
    let y = H / 2 - ls.reduce((s, k) => s + k.size * 1.12, 0) / 2;
    for (const k of ls) { y += k.size * 0.56; letters(q, k.text, W / 2, y, k.size, { font: k.font ?? font ?? FACE_OF[style], color: k.color ?? INK[style], maxW: W * 0.88 }); y += k.size * 0.56; }
    if (style !== 'card') wear(q, W, H, seed, amount * (style === 'chalk' ? 1.4 : 1));
    if (style === 'wood') { x.globalAlpha = 0.45; x.filter = 'brightness(0)'; x.drawImage(l, 1.5, 2.5); x.filter = 'none'; x.globalAlpha = 1; }   // (thick paint)
    x.drawImage(l, 0, 0);
  };
  m.redraw = (ls) => { m.clear(); m.write(ls); draw?.(x, W, H); m.done(); };
  m.redraw(lines);
  return m;
}

// ---------- wood cut with an axe ----------
// a beam or a post from corner to corner: its corners cut off, a hand's width thicker here, thinner there. sunk: how far
// it goes on past its ends and into what it stands against ({ x0, x1, y0 ... } as in the box), so nothing gapes
export function hewn(x0, y0, z0, x1, y1, z1, tile = 1, rough = 0.012) {
  const d = [x1 - x0, y1 - y0, z1 - z0], a = d.indexOf(Math.max(...d)), b = (a + 1) % 3, c = (a + 2) % 3, o = [x0, y0, z0];
  const r = seeded(hash([x0, y0, z0, x1, y1, z1].map((v) => v.toFixed(2)).join())), n = Math.max(2, Math.min(12, Math.round(d[a] / 0.55))), cut = Math.min(d[b], d[c]) * 0.13;
  const ring = [[0, 1], [1, 2], [2, 3], [3, 0]], P = [];
  for (let i = 0; i <= n; i++) {
    const row = [], sb = (r() - 0.5) * rough, sc = (r() - 0.5) * rough, at = i === 0 ? 0 : i === n ? 1 : (i + (r() - 0.5) * 0.5) / n;
    for (const [k] of ring) {   // four corners, two points each
      const cb = k === 1 || k === 2 ? 1 : 0, cc = k >= 2 ? 1 : 0, j = () => (r() - 0.5) * rough, q = cut * (0.6 + r() * 0.9);
      const B = cb * d[b] + sb, C = cc * d[c] + sc, ib = cb ? -q : q, ic = cc ? -q : q;
      const one = [B + ib + j(), C + j() * 0.4], two = [B + j() * 0.4, C + ic + j()];
      row.push(...(k % 2 ? [one, two] : [two, one]));
    }
    P.push(row.map(([p, q]) => { const v = [0, 0, 0]; v[a] = o[a] + at * d[a]; v[b] = o[b] + p; v[c] = o[c] + q; return v; }));
  }
  const pos = [], uv = [], tri = (A, ua, B, ub, C, uc) => { pos.push(...A, ...B, ...C); uv.push(...ua, ...ub, ...uc); };
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = 0; k < 8; k++) {
      const A = P[i][k], B = P[i][(k + 1) % 8], C = P[i + 1][(k + 1) % 8], D = P[i + 1][k], w = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]), u0 = A[a] / tile, u1 = D[a] / tile, v0 = s / tile, v1 = (s + w) / tile;
      tri(A, [u0, v0], B, [u0, v1], C, [u1, v1]); tri(A, [u0, v0], C, [u1, v1], D, [u1, v0]);
      s += w;
    }
  }
  for (const [row, flip] of [[P[0], true], [P[n], false]]) for (let k = 1; k < 7; k++) { const A = row[0], B = row[flip ? k + 1 : k], C = row[flip ? k : k + 1], t = (v) => [v[b] / tile, v[c] / tile]; tri(A, t(A), B, t(B), C, t(C)); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

// ---------- cloth ----------
// weave: threads across and along, worn thin where people walk. x: a drawn rug
export function weave(x, w, h, seed = 1, worn = 1) {
  const r = seeded(seed);
  for (let i = 0; i < h; i += 3) { x.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,235,200'},${0.03 + r() * 0.09})`; x.fillRect(0, i, w, 2); }
  for (let i = 0; i < w; i += 4) { x.fillStyle = `rgba(0,0,0,${r() * 0.08})`; x.fillRect(i, 0, 1.5, h); }
  for (let i = 0; i < 16 * worn; i++) { const px = r() * w, py = r() * h, R = w * (0.05 + r() * 0.16), g = x.createRadialGradient(px, py, 0, px, py, R), dark = r() < 0.45; g.addColorStop(0, dark ? `rgba(24,12,6,${0.1 + r() * 0.2})` : `rgba(206,184,150,${0.06 + r() * 0.12})`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.globalCompositeOperation = 'source-atop'; x.fillStyle = g; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'source-over'; }
}
const runners = new Map();
// a carpet for a hall, 1.5 m of it, over and over
export function runnerPicture(a, b, c = '#e6d6ac') {
  const key = a + b + c;
  if (runners.has(key)) return runners.get(key);
  const W = 256, H = 512, k = newCanvas(W, H), x = k.getContext('2d'), r = seeded(hash(key));
  x.fillStyle = a; x.fillRect(0, 0, W, H);
  for (const s of [0, 1]) { const at = (v, w) => (s ? W - v - w : v); x.fillStyle = b; x.fillRect(at(0, 15), 0, 15, H); x.fillRect(at(26, 5), 0, 5, H); for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? c : b; x.beginPath(); const y = i * 32 + 16; x.moveTo(at(15, 0) , y - 9); x.lineTo(at(24, 0), y + (r() - 0.5) * 4); x.lineTo(at(15, 0), y + 9); x.fill(); } }
  for (let i = 0; i < 2; i++) {
    const y = H * (i + 0.5) / 2, d = (q, col, sq = 1) => { x.fillStyle = col; x.beginPath(); x.moveTo(W / 2, y - q * 1.25 * sq); x.lineTo(W / 2 + q, y); x.lineTo(W / 2, y + q * 1.25 * sq); x.lineTo(W / 2 - q, y); x.fill(); };
    d(66, b); d(54, a); d(38, i ? c : b); d(22, a);
    x.fillStyle = c; for (const s of [-1, 1]) { x.fillRect(W / 2 - 5, y + s * 100 - 5, 11, 11); for (const e of [-1, 1]) x.fillRect(W / 2 + e * 34 - 4, y + s * 116 - 4, 8, 8); }
  }
  weave(x, W, H, hash(key), 0.7);
  wobble(k, 4, 1, 3);
  const t = new THREE.CanvasTexture(k); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  runners.set(key, t);
  return t;
}
// w across, d along z, at y; its edges wander and it lies in small waves
export function runnerShape(w, d, seed = 1) {
  const n = Math.max(4, Math.round(d / 0.3)), g = new THREE.PlaneGeometry(w, d, 4, n).rotateX(-Math.PI / 2), p = g.attributes.position, uv = g.attributes.uv, r = seeded(seed), f = r() * 6;
  for (let j = 0; j <= n; j++) for (let i = 0; i < 5; i++) {
    const k = j * 5 + i, z = p.getZ(k), side = Math.sin(z * 1.7 + f) * 0.016 + Math.sin(z * 4.3 + f * 2) * 0.007;
    p.setX(k, p.getX(k) + side + (i === 0 || i === 4 ? (r() - 0.5) * 0.014 : 0)); p.setY(k, 0.009 + (i === 0 || i === 4 ? 0 : 0.004 + Math.max(0, Math.sin(z * 2.1 + i + f)) * 0.006)); uv.setXY(k, i / 4, z / 1.5);
  }
  g.computeVertexNormals();
  return g;
}

// ---------- on the walls: scribbles, prints, soot, damp ----------
const MARKS = ['hands', 'paintHands', 'tally', 'me', 'him', 'hears', 'soot', 'damp', 'moss', 'game', 'heights', 'banana', 'dontrun', 'arrow', 'drips', 'plaster'];
let markSheet = null;
export function apeHand(x, px, py, s, a, color) {   // an ape's hand: two fingers and a thumb
  x.save(); x.translate(px, py); x.rotate(a); x.scale(s, Math.abs(s)); x.strokeStyle = x.fillStyle = color; x.lineCap = 'round';
  x.beginPath(); x.ellipse(0, 8, 20, 24, 0, 0, 7); x.fill();
  for (const [a0, b0, a1, b1, w] of [[-9, -14, -14, -54, 18], [11, -14, 15, -52, 19], [-17, 6, -42, -14, 16]]) { x.lineWidth = w; x.beginPath(); x.moveTo(a0, b0); x.lineTo(a1, b1); x.stroke(); }
  x.restore();
}
function marksPicture() {
  if (markSheet) return markSheet;
  const S = 256, c = newCanvas(4 * S, 4 * S), x = c.getContext('2d'), r = seeded(1987), chalk = 'rgba(236,232,216,0.86)';
  const line = (pts, w = 5, color = chalk) => { x.strokeStyle = color; x.lineWidth = w; x.lineCap = x.lineJoin = 'round'; x.beginPath(); pts.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](...p)); x.stroke(); };
  const loop = (a, b, ra, rb, w = 5, color = chalk) => { const o = r() * 6; line(Array.from({ length: 21 }, (_, i) => { const t = o + i / 19 * 6.283; return [a + Math.cos(t) * (ra + r() * 3 - i * 0.12), b + Math.sin(t) * (rb + r() * 3)]; }), w, color); };
  const cloud = (color, n, rmin, rmax, al) => { for (let i = 0; i < n; i++) { const a = r() * 6.283, q = r() ** 0.7 * 88, px = 128 + Math.cos(a) * q, py = 128 + Math.sin(a) * q, R = rmin + r() * (rmax - rmin) * (1 - q / 130), g = x.createRadialGradient(px, py, 0, px, py, R); g.addColorStop(0, `rgba(${color},${al * (0.4 + r() * 0.6)})`); g.addColorStop(1, `rgba(${color},0)`); x.fillStyle = g; x.fillRect(0, 0, S, S); } };
  const draw = {
    hands() { for (const [a, b, s, t] of [[70, 150, 0.95, -0.3], [170, 110, -1, 0.35], [196, 210, 0.6, 0.1]]) apeHand(x, a, b, s, t, 'rgba(92,22,14,0.72)'); line([[176, 130], [184, 190]], 7, 'rgba(92,22,14,0.4)'); },
    paintHands() { [['#3f78b0', 62, 80, 0.8, -0.4], ['#d2a22c', 160, 66, -0.85, 0.2], ['#b8402c', 96, 180, 0.9, 0.5], ['#4a8c4c', 200, 176, -0.75, -0.2]].forEach(([k, a, b, s, t]) => { x.globalAlpha = 0.8; apeHand(x, a, b, s, t, k); x.globalAlpha = 1; }); },
    tally() { let n = 0; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { if (n++ > 7) break; const a = 26 + i * 76 + r() * 8, b = 44 + j * 74 + r() * 8; for (let k = 0; k < (n === 8 ? 2 : 4); k++) line([[a + k * 13, b + r() * 6], [a + k * 13 + r() * 5, b + 44 + r() * 6]], 4.5); if (n !== 8) line([[a - 8, b + 34], [a + 52, b + 8]], 4.5); } },
    me() { loop(128, 92, 34, 38); loop(90, 90, 10, 13, 4); loop(166, 92, 10, 13, 4); loop(116, 84, 5, 6, 4); loop(140, 84, 5, 6, 4); line([[112, 108], [126, 116], [146, 106]], 4); loop(128, 168, 32, 38); line([[100, 150], [60, 182], [44, 226]], 6); line([[156, 150], [198, 178], [214, 224]], 6); letters(x, 'me', 204, 60, 44, { font: MARKER, color: chalk }); },
    him() { loop(128, 120, 62, 58, 6); for (const e of [-1, 1]) { loop(128 + e * 24, 104, 12, 14, 5); daub(x, 128 + e * 24, 106, 5, chalk, 3); } line([[82, 138], [92, 160], [102, 138], [112, 164], [124, 140], [136, 166], [148, 140], [160, 162], [172, 136]], 5); line([[80, 82], [58, 38], [96, 66]], 5); line([[176, 82], [200, 36], [160, 66]], 5); letters(x, 'HIM', 128, 218, 52, { font: MARKER, color: chalk }); },
    hears() { letters(x, 'he can', 120, 84, 62, { font: MARKER, color: 'rgba(110,20,12,0.85)' }); letters(x, 'hear you', 132, 160, 60, { font: MARKER, color: 'rgba(110,20,12,0.85)', maxW: 236 }); for (const [a, l] of [[66, 40], [150, 60], [206, 34]]) line([[a, 176], [a + 2, 176 + l]], 4, 'rgba(110,20,12,0.6)'); },
    soot() { cloud('8,5,3', 46, 20, 74, 0.13); },
    damp() { cloud('26,30,20', 34, 16, 60, 0.12); for (let i = 0; i < 9; i++) { const a = 40 + r() * 176, g = x.createLinearGradient(0, 90, 0, 250); g.addColorStop(0, 'rgba(24,26,16,0.26)'); g.addColorStop(1, 'rgba(24,26,16,0)'); x.fillStyle = g; x.fillRect(a, 90, 3 + r() * 12, 160); } },
    moss() { for (let i = 0; i < 900; i++) { const a = r() * S, q = r() ** 2.2, R = 2 + r() * 7 * (1 - q); x.fillStyle = `rgba(${50 + r() * 50 | 0},${76 + r() * 50 | 0},${26 + r() * 20 | 0},${0.25 + r() * 0.5})`; x.beginPath(); x.ellipse(a, S - 6 - q * (120 + 90 * Math.sin(a * 0.03 + 1) ** 2), R, R * 0.7, r() * 3, 0, 7); x.fill(); } },
    game() { for (const o of [96, 160]) { line([[o, 40], [o + 5, 218]]); line([[36, o], [218, o - 4]]); } const X = (a, b) => { line([[a - 18, b - 18], [a + 18, b + 18]]); line([[a + 18, b - 16], [a - 17, b + 17]]); }; X(66, 66); X(128, 128); X(194, 192); loop(130, 66, 18, 19); loop(66, 192, 18, 18); line([[40, 40], [222, 224]], 6, 'rgba(210,80,60,0.8)'); },
    heights() { [[218, 'dot'], [176, 'momo'], [132, 'gus'], [70, 'BIG TOM']].forEach(([y, n]) => { line([[24, y], [104, y + (r() - 0.5) * 6]], 4.5); letters(x, n, 116, y, 31, { font: MARKER, color: chalk, align: 'left', maxW: 128 }); }); line([[24, 24], [28, 244]], 4); },
    banana() { line([[52, 92], [70, 148], [118, 186], [178, 182], [212, 150], [172, 156], [122, 144], [88, 112], [74, 78], [52, 92]], 6, 'rgba(222,184,60,0.85)'); line([[62, 86], [56, 62]], 9, 'rgba(222,184,60,0.85)'); letters(x, 'MINE', 164, 84, 46, { font: MARKER, color: 'rgba(222,184,60,0.85)' }); },
    dontrun() { letters(x, "DON'T", 128, 82, 78, { font: MARKER, color: chalk, maxW: 226 }); letters(x, 'RUN', 122, 170, 92, { font: MARKER, color: chalk }); line([[52, 220], [198, 214]], 6); line([[70, 232], [176, 228]], 5); },
    arrow() { line([[34, 142], [90, 126], [150, 130], [214, 122]], 13); line([[172, 82], [218, 122], [178, 168]], 13); },
    drips() { for (let i = 0; i < 12; i++) { const a = 20 + r() * 216, l = 60 + r() * 150, g = x.createLinearGradient(0, 8, 0, 8 + l); g.addColorStop(0, 'rgba(86,42,16,0.5)'); g.addColorStop(1, 'rgba(86,42,16,0)'); x.fillStyle = g; x.fillRect(a, 8, 2 + r() * 7, l); } },
    plaster() { x.fillStyle = 'rgba(146,130,104,0.9)'; const p = Array.from({ length: 34 }, (_, i) => { const a = i / 34 * 6.283, q = 74 + Math.sin(a * 2 + 1) * 22 + r() * 22; return [128 + Math.cos(a) * q * 1.15, 128 + Math.sin(a) * q * 0.72]; }); x.beginPath(); p.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](...q)); x.fill(); line([...p, p[0]], 3, 'rgba(90,78,60,0.7)'); line([[92, 70], [118, 112], [108, 142], [140, 186]], 2, 'rgba(70,58,44,0.8)'); line([[118, 112], [166, 118]], 1.6, 'rgba(70,58,44,0.7)'); x.globalCompositeOperation = 'source-atop'; cloud('50,38,24', 30, 14, 50, 0.16); x.globalCompositeOperation = 'source-over'; },
  };
  MARKS.forEach((n, i) => { x.save(); x.translate((i % 4) * S, (i / 4 | 0) * S); x.beginPath(); x.rect(2, 2, S - 4, S - 4); x.clip(); draw[n](); x.restore(); });
  // chalk and paint skip over a rough wall
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 15000; i++) { x.globalAlpha = 0.2 + r() * 0.5; x.fillRect(r() * 1024, r() * 1024, 1 + r() * 2.4, 1 + r() * 1.6); }
  markSheet = new THREE.CanvasTexture(c); markSheet.colorSpace = THREE.SRGBColorSpace; markSheet.anisotropy = 4;
  return markSheet;
}
const scribbleMats = new Map();
// put: the map's (geometry, material, x, y, z, ry). Gives back on(name, x, y, z, ry, w, h, turn): flat on a wall that looks along ry
export function createScribbles(surface, put) {
  if (!scribbleMats.has(surface)) {
    const m = surface.mat(0xffffff, null, { shine: 0, bump: 0.2, grain: 2, grainAmt: 0.3, stain: 0.3, foot: 0 }, { map: marksPicture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    m.userData.whole = true; scribbleMats.set(surface, m);
  }
  const mat = scribbleMats.get(surface);
  return (name, x, y, z, ry, w = 0.8, h = w, turn = 0) => {
    const i = MARKS.indexOf(name), g = new THREE.PlaneGeometry(w, h).rotateZ(turn), uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % 4) + 0.01 + uv.getX(k) * 0.98) / 4, 1 - ((i / 4 | 0) + 0.99 - uv.getY(k) * 0.98) / 4);
    put(g, mat, x + Math.sin(ry) * 0.006, y, z + Math.cos(ry) * 0.006, ry);
  };
}
// a leaf, folded along its middle and hanging from its stem
export const leafShape = (() => {
  const p = [[0, 0, 0], [0.036, -0.035, 0.014], [0.042, -0.075, 0.016], [0, -0.155, 0.03], [-0.042, -0.075, 0.016], [-0.036, -0.035, 0.014], [0, -0.07, -0.002]], t = [[0, 6, 1], [1, 6, 2], [2, 6, 3], [3, 6, 4], [4, 6, 5], [5, 6, 0]];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(t.flat().flatMap((i) => p[i]), 3)); g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(36), 2));
  return g;
})();
