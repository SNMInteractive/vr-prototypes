// The playground's loose things: what they look like, weigh and where they stand when the room is fresh (phys/world.js moves
// them). All of it is one material with one picture, so however many lie about, they are one draw (gore/batch.js).
// Sizes go by your height: your eyes are 49 cm up, so a big crate comes to your chin and you can climb a stack of three.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { relief, seeded } from '../look/textures.js';
import { STENCIL } from '../look/handmade.js';

const N = 1024, C = 256;                                  // the picture: 4 x 4 fields
const FIELD = { slats: [0, 0], stencil: [1, 0], board: [2, 0], end: [3, 0], drum: [0, 1, 2], lid: [2, 1], steel: [3, 1], block: [0, 2], tread: [1, 2], wall: [2, 2], hide: [3, 2], stripes: [0, 3], marble: [1, 3], rope: [2, 3], tape: [3, 3] };
const grey = (v) => `rgb(${v | 0},${v | 0},${v | 0})`;
function paint(c, h) {
  const r = seeded(4711);
  const field = (name, draw) => { const [i, j, w = 1] = FIELD[name]; for (const x of [c, h]) { x.save(); x.translate(i * C, j * C); x.beginPath(); x.rect(0, 0, C * w, C); x.clip(); } draw(C * w); c.restore(); h.restore(); };
  const fill = (col, high) => { c.fillStyle = col; c.fillRect(0, 0, C * 2, C); h.fillStyle = grey(high); h.fillRect(0, 0, C * 2, C); };
  const both = (cs, hs, f) => { c.fillStyle = c.strokeStyle = cs; f(c); h.fillStyle = h.strokeStyle = grey(hs); f(h); };
  // brushed, not printed: every board its own colour, its lines a little off
  const boards = (n, base, gap = 4) => {
    const hh = C / n;
    for (let i = 0; i < n; i++) {
      const v = (r() - 0.5) * 44, warm = (r() - 0.5) * 14;
      c.fillStyle = `rgb(${base[0] + v + warm | 0},${base[1] + v | 0},${base[2] + v - warm | 0})`; c.fillRect(0, i * hh, C, hh);
      h.fillStyle = grey(140 + r() * 40); h.fillRect(0, i * hh, C, hh);
      for (let k = 0; k < 22; k++) {
        const y = i * hh + 3 + r() * (hh - 6), a = 0.05 + r() * 0.17, dark = r() < 0.65, bend = (r() - 0.5) * 9;
        for (const [x, s] of [[c, dark ? `rgba(52,30,14,${a})` : `rgba(240,206,156,${a})`], [h, `rgba(0,0,0,${a})`]]) { x.strokeStyle = s; x.lineWidth = 0.6 + r() * 1.8; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(80, y + bend, 170, y - bend, C, y + bend * 0.4); x.stroke(); }
      }
      if (r() < 0.7) { const kx = 25 + r() * 200, ky = (i + 0.5) * hh; both('rgba(58,32,14,0.75)', 80, (x) => { x.beginPath(); x.ellipse(kx, ky, 7, 4, 0.2, 0, 7); x.fill(); }); }
      if (i) both('#1c1008', 0, (x) => x.fillRect(0, i * hh - gap / 2, C, gap));
      for (const nx of [13, C - 13]) both('#3b3733', 105, (x) => { x.beginPath(); x.arc(nx + r() * 4 - 2, (i + 0.5) * hh + r() * 6 - 3, 3.4, 0, 7); x.fill(); });
    }
  };
  const chips = (n, col, deep, s = 9) => { for (let i = 0; i < n; i++) { const x0 = r() * C * 2, y0 = r() * C, a = r() * 7, l = 2 + r() * s; both(col, deep, (x) => { x.beginPath(); x.moveTo(x0, y0); for (let k = 1; k < 6; k++) x.lineTo(x0 + Math.cos(a + k) * l * (0.4 + ((k * 37 + i * 13) % 10) / 12), y0 + Math.sin(a + k) * l * 0.7); x.fill(); }); } };
  field('slats', () => boards(4, [170, 128, 80]));
  field('stencil', () => {
    boards(4, [164, 122, 76]);
    c.save(); c.translate(C / 2 + 5, C / 2); c.rotate(-0.05); c.fillStyle = 'rgba(38,26,22,0.72)'; c.textAlign = 'center'; c.font = `44px ${STENCIL}`; c.fillText('BANANAS', 0, -6);
    c.font = `21px ${STENCIL}`; c.fillText('KEEP DRY  No 14', 2, 28); c.fillRect(-84, 40, 170, 4);
    c.globalCompositeOperation = 'source-over'; for (let i = 0; i < 46; i++) { c.fillStyle = `rgba(164,122,76,${0.3 + r() * 0.5})`; c.fillRect(-100 + r() * 200, -46 + r() * 96, 2 + r() * 13, 1 + r() * 2); }   // (worn stencil)
    c.restore();
  });
  field('board', () => boards(1, [150, 112, 72], 0));
  field('end', () => { fill('#7a5632', 120); for (let i = 1; i < 11; i++) both(i % 2 ? 'rgba(52,30,14,0.45)' : 'rgba(210,166,110,0.3)', 96 + i * 5, (x) => { x.lineWidth = 3; x.beginPath(); x.ellipse(C * 0.4, C * 0.7, i * 23, i * 20, 0.2, 0, 7); x.stroke(); }); });
  field('drum', (w) => {
    fill('#e4e2da', 150);
    for (let i = 0; i < 70; i++) { c.fillStyle = `rgba(40,30,20,${0.02 + r() * 0.06})`; const x = r() * w; c.fillRect(x, r() * 60, 1 + r() * 5, 40 + r() * 190); }   // (what ran down it)
    for (const y of [0, 82, 168, 244]) both('rgba(30,24,20,0.22)', 235, (x) => x.fillRect(0, y, w, 12));
    c.fillStyle = 'rgba(28,26,24,0.8)'; c.save(); c.translate(118, 138); c.rotate(0.03); c.font = `44px ${STENCIL}`; c.fillText('PULP', 0, 0); c.restore();
    chips(60, '#5b3a26', 90, 12); chips(26, '#8a4c26', 80, 7);
  });
  field('lid', () => { fill('#c9c6bd', 120); for (const [R, w, s] of [[119, 14, 220], [92, 5, 160]]) both('rgba(35,28,22,0.35)', s, (x) => { x.lineWidth = w; x.beginPath(); x.arc(C / 2, C / 2, R, 0, 7); x.stroke(); }); both('#35302c', 210, (x) => { x.beginPath(); x.arc(C / 2 + 58, C / 2 - 28, 15, 0, 7); x.fill(); }); chips(34, '#5b3a26', 80); });
  field('steel', () => { fill('#6d6c6a', 130); chips(40, '#54402f', 100); });
  field('block', () => { fill('#9a978f', 150); for (let i = 0; i < 1500; i++) { const x0 = r() * C, y0 = r() * C, s = 1 + r() * 3.4; both(r() < 0.55 ? `rgba(58,55,50,${0.1 + r() * 0.22})` : `rgba(208,203,190,${0.1 + r() * 0.2})`, 128 + r() * 40, (x) => { x.beginPath(); x.arc(x0, y0, s, 0, 7); x.fill(); }); } });
  field('tread', () => { fill('#262524', 190); for (let i = 0; i < 8; i++) for (const s of [0, 1]) both('#100f0f', 20, (x) => { x.lineWidth = 9; x.beginPath(); x.moveTo(s ? C : 0, i * 32 + 2); x.lineTo(s ? 146 : 110, i * 32 + 20); x.stroke(); }); both('#121111', 25, (x) => x.fillRect(122, 0, 12, C)); });
  field('wall', () => { fill('#2b2a29', 130); for (const y of [40, 210]) both('#1a1918', 200, (x) => x.fillRect(0, y, C, 7)); c.fillStyle = 'rgba(214,208,192,0.5)'; c.font = `34px ${STENCIL}`; c.fillText('KNUCKLE', 20, 140); chips(20, '#5a5148', 110, 6); });
  field('hide', () => { fill('#8f8a84', 150); for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(30,16,10,${0.03 + r() * 0.08})`; c.beginPath(); c.ellipse(r() * C, r() * C, 6 + r() * 34, 4 + r() * 20, r() * 3, 0, 7); c.fill(); } for (let i = 0; i < 16; i++) both('#d9cdb4', 230, (x) => { x.lineWidth = 3; x.beginPath(); x.moveTo(122, i * 16 + 3); x.lineTo(134, i * 16 + 9); x.stroke(); }); both('#3a2a22', 40, (x) => x.fillRect(127, 0, 2, C)); });
  field('stripes', () => { fill('#e9e1cc', 140); both('#b8392c', 140, (x) => x.fillRect(0, 84, C, 88)); both('rgba(40,30,24,0.6)', 60, (x) => { x.fillRect(0, 82, C, 3); x.fillRect(0, 171, C, 3); }); chips(40, 'rgba(70,58,46,0.35)', 130, 14); });
  field('marble', () => { fill('#1f2b3c', 150); for (let i = 0; i < 34; i++) { const y = r() * C; both(`rgba(${120 + r() * 80 | 0},150,190,${0.06 + r() * 0.16})`, 150, (x) => { x.lineWidth = 2 + r() * 9; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(90, y + 60 - r() * 120, 170, y + 40 - r() * 80, C, y); x.stroke(); }); } });
  field('rope', () => { fill('#a58a5c', 110); for (let i = -4; i < 20; i++) both('#5d4a2c', 30, (x) => { x.lineWidth = 6; x.beginPath(); x.moveTo(0, i * 20); x.lineTo(C, i * 20 + 80); x.stroke(); }); });
  field('tape', () => { fill('#a7a59c', 160); for (let i = 0; i < 9; i++) both('rgba(40,38,34,0.35)', 110, (x) => x.fillRect(0, i * 29, C, 3)); });
}
// a geometry's uvs (0..1) into a field of the picture, and its colour
const WHITE = new THREE.Color(1, 1, 1);
function part(geo, name, color = WHITE, { turn = false, rep = 1 } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo, [i, j, w = 1] = FIELD[name], uv = g.attributes.uv, n = uv.count, col = new Float32Array(n * 3), e = 4 / C;
  for (let k = 0; k < n; k++) {
    let u = uv.getX(k), v = uv.getY(k); if (turn) [u, v] = [v, u]; u /= rep;
    uv.setXY(k, (i + w * (e + u * (1 - 2 * e))) / 4, 1 - (j + e + (1 - v) * (1 - 2 * e)) / 4);
    color.toArray(col, k * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const box = (x, y, z, w, h, d) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const tint = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);

// ---------- the things, each round its own middle ----------
function crateGeo(s, stencil, shade) {
  const t = s * 0.055, w = s * 0.15, a = s / 2 - t, c = tint(0xffffff, shade), dark = tint(0xd8c4ae, shade * 0.92), out = [];
  const core = new THREE.BoxGeometry(2 * a, 2 * a, 2 * a).toNonIndexed(), uv = core.attributes.uv;
  if (!stencil) out.push(part(core, 'slats', c));
  else for (const [from, name] of [[0, 'slats'], [24, 'stencil']]) {   // (the picture is on its front and back)
    const g = new THREE.BufferGeometry(), m = name === 'stencil' ? 12 : 24;
    for (const k of ['position', 'normal', 'uv']) { const A = core.attributes[k]; g.setAttribute(k, new THREE.BufferAttribute(A.array.slice(from * A.itemSize, (from + m) * A.itemSize), A.itemSize)); }
    out.push(part(g, name, c));
  }
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) out.push(part(box(x * (s - w) / 2, 0, z * (s - w) / 2, w, s, w), 'board', dark, { turn: true }));   // the posts
  for (const y of [-1, 1]) for (const k of [-1, 1]) {
    out.push(part(box(0, y * (s - w * 0.8) / 2, k * (s / 2 - t / 2 - 0.0012), s - 2 * w, w * 0.8, t), 'board', dark), part(box(k * (s / 2 - t / 2 - 0.0012), y * (s - w * 0.8) / 2, 0, t, w * 0.8, s - 2 * w), 'board', dark));
  }
  return mergeGeometries(out);
}
function drumGeo(R, H, color) {
  const pts = [], c = tint(color);
  for (const [y, r] of [[-1, 0.985], [-0.955, 1], [-0.93, 0.965], [-0.36, 0.965], [-0.325, 1], [-0.29, 0.965], [0.29, 0.965], [0.325, 1], [0.36, 0.965], [0.93, 0.965], [0.955, 1], [1, 0.985]]) pts.push(new THREE.Vector2(r * R, y * H));
  const lid = (s) => part(new THREE.CircleGeometry(R * 0.985, 20).rotateX(-s * Math.PI / 2).translate(0, s * (H - 0.012), 0), 'lid', c), rim = (s) => part(new THREE.CylinderGeometry(R * 0.95, R * 0.95, 0.012, 20, 1, true).scale(-1, 1, 1).translate(0, s * (H - 0.006), 0), 'steel', c);
  return mergeGeometries([part(new THREE.LatheGeometry(pts, 20), 'drum', c), lid(1), lid(-1), rim(1), rim(-1)]);
}
function blockGeo(shade) {
  const w = 0.18, h = 0.085, s = new THREE.Shape().moveTo(-w, -h).lineTo(w, -h).lineTo(w, h).lineTo(-w, h).lineTo(-w, -h);
  for (const x of [-0.085, 0.085]) { const q = new THREE.Path().moveTo(x - 0.055, -0.052).lineTo(x - 0.055, 0.052).lineTo(x + 0.055, 0.052).lineTo(x + 0.055, -0.052).lineTo(x - 0.055, -0.052); s.holes.push(q); }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.156, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.007, bevelSegments: 1, bevelOffset: -0.004 }).translate(0, 0, -0.078), uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) { const nx = Math.abs(g.attributes.normal.getX(i)), ny = Math.abs(g.attributes.normal.getY(i)); uv.setXY(i, 0.5 + (nx > 0.6 ? p.getZ(i) : p.getX(i)) * 2.4, 0.5 + (ny > 0.6 ? p.getZ(i) : p.getY(i)) * 2.4); }
  return part(g, 'block', tint(0xffffff, shade));
}
function tyreGeo() {
  const R = 0.215, t = 0.078, g = new THREE.TorusGeometry(R, t, 9, 22).rotateX(Math.PI / 2).toNonIndexed(), p = g.attributes.position, uv = g.attributes.uv, tread = [], wall = [];
  for (let i = 0; i < p.count; i++) p.setY(i, THREE.MathUtils.clamp(p.getY(i) * 1.12, -0.07, 0.07));
  g.computeVertexNormals();
  for (let i = 0; i < p.count; i += 3) { let r = 0; for (let k = 0; k < 3; k++) r += Math.hypot(p.getX(i + k), p.getZ(i + k)) / 3; (r > R + t * 0.62 ? tread : wall).push(i); }
  const pick = (list, name) => {
    const o = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv']) { const A = g.attributes[k], a = new Float32Array(list.length * 3 * A.itemSize); list.forEach((i, n) => a.set(A.array.subarray(i * A.itemSize, (i + 3) * A.itemSize), n * 3 * A.itemSize)); o.setAttribute(k, new THREE.BufferAttribute(a, A.itemSize)); }
    const U = o.attributes.uv; for (let i = 0; i < U.count; i += 3) { const base = Math.floor(Math.min(U.getX(i), U.getX(i + 1), U.getX(i + 2)) * 22 + 0.01); for (let k = 0; k < 3; k++) { const u = U.getX(i + k) * 22 - base; if (name === 'tread') U.setXY(i + k, o.attributes.position.getY(i + k) / 0.15 + 0.5, u); else U.setXY(i + k, (base % 11 + u) / 11, U.getY(i + k)); } }
    return part(o, name);
  };
  return mergeGeometries([pick(tread, 'tread'), pick(wall, 'wall')]);
}
function bagGeo(R, H, up) {
  const pts = [[0, -H], [R * 0.72, -H], [R * 0.95, -H + 0.03], [R, -H * 0.5], [R * 1.02, 0], [R * 0.98, H * 0.6], [R * 0.93, H - 0.03], [R * 0.7, H], [0, H]].map(([x, y]) => new THREE.Vector2(x, y)), c = tint(0x9a4a34);
  const out = [part(new THREE.LatheGeometry(pts, 18), 'hide', c)];
  for (const y of [-0.55, 0.5]) out.push(part(new THREE.CylinderGeometry(R * 1.035, R * 1.035, 0.07, 18, 1, true).translate(0, y * H, 0), 'tape'));
  for (let i = 0; i < 3; i++) { const a = i * 2.094, x = Math.cos(a) * R * 0.8, z = Math.sin(a) * R * 0.8, b = new THREE.Vector3(x, H - 0.02, z), e = new THREE.Vector3(0, H + 0.24, 0), d = e.clone().sub(b); out.push(part(new THREE.CylinderGeometry(0.011, 0.011, d.length(), 6, 1, true).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())).translate(...b.lerp(e, 0.5).toArray()), 'rope')); }
  const l = up - H - 0.22; out.push(part(new THREE.CylinderGeometry(0.016, 0.016, l, 7, 4, true).translate(0, H + 0.22 + l / 2, 0), 'rope'));
  out.push(part(new THREE.TorusGeometry(0.03, 0.009, 5, 12).translate(0, H + 0.25, 0), 'steel'));
  return mergeGeometries(out);
}
const boardGeo = (w, h, d, shade) => mergeGeometries([part(box(0, 0, 0, w - 0.004, h, d), 'board', tint(0xffffff, shade)), ...[-1, 1].map((s) => part(box(s * (w / 2 - 0.001), 0, 0, 0.002, h - 0.001, d - 0.001), 'end', tint(0xffffff, shade)))]);
const ballGeo = (R, name, c) => part(new THREE.SphereGeometry(R, 20, 14), name, c ? tint(c) : WHITE);

// ---------- what they fall into when they break: { geo, p, q, shape, mass } round the whole thing's middle ----------
// a piece of board, w x h x t (its grain along x), torn at the ends `torn` names (-1 left, 1 right)
function shard(w, h, t, seed, torn, name, color, rows = [0, 1]) {
  const r = seeded(seed), x = w / 2, y = h / 2, edge = (s) => {   // from bottom to top along one end
    if (!torn.includes(s)) return [[s * x, -y], [s * x, y]];
    const n = Math.max(3, Math.round(h / 0.022)), out = [];
    for (let i = 0; i <= n; i++) out.push([s * (x - (i % 2 ? r() * 0.018 : 0.018 + r() * 0.05) * Math.min(1, w / 0.2)), -y + h * i / n + (i && i < n ? (r() - 0.5) * h / n * 0.7 : 0)]);
    return out;
  };
  const s = new THREE.Shape([...edge(1), ...edge(-1).reverse()].map(([a, b]) => new THREE.Vector2(a, b)));
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }).translate(0, 0, -t / 2), uv = g.attributes.uv, p = g.attributes.position, N3 = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) { const v = THREE.MathUtils.clamp(p.getY(i) / h + 0.5, 0.02, 0.98); uv.setXY(i, THREE.MathUtils.clamp(p.getX(i) / w + 0.5 + (Math.abs(N3.getZ(i)) < 0.5 ? p.getZ(i) * 2 : 0), 0, 1), rows[0] + v * (rows[1] - rows[0])); }
  return part(g, name, color);
}
const TURN = { z: new THREE.Quaternion(), x: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2), y: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2) };
const board = (geo, w, h, t, at, face, mass) => ({ geo, p: new THREE.Vector3(...at), q: TURN[face], mass, shape: [{ t: 'box', h: [w * 0.46, h * 0.47, t / 2] }] });
function crateBits(s, kg, shade) {
  const t = Math.max(0.018, s * 0.065), e = s / 2 - t / 2 - 0.002, c = tint(0xffffff, shade * 0.97), rows = s > 0.25 ? 2 : 1, h = (s - 0.006) / rows, out = [], w = s - 2 * t - 0.008, made = [];
  const make = (len, i) => (made[i % 4 + (len === s ? 0 : 4)] ??= shard(len, h - 0.006, t, 90 + i % 4 + s * 1000, [[1], [-1], [1, -1], []][i % 4], 'slats', c, rows === 2 ? [i % 2 / 2, i % 2 / 2 + 0.5] : [0, 1]));
  let n = 0;
  for (const k of [-1, 1]) for (let i = 0; i < rows; i++) {
    const y = rows === 1 ? 0 : (i - 0.5) * h;
    out.push(['z', s, [0, y, k * e]], ['x', w, [k * e, y, 0]]);
    if (s > 0.4 || !i) out.push(['y', w, [0, k * e, s > 0.4 && rows === 2 ? y * 0.86 : 0]]);
  }
  return out.map(([face, len, at]) => board(make(len, n++), len, h - 0.006, t, at, face, kg / out.length));
}
function plankBits(w, t, d, kg, shade) {
  const c = tint(0xffffff, shade), a = w * 0.46, b = w - a;
  return [board(shard(a, d, t, 31, [1], 'board', c), a, d, t, [-w / 2 + a / 2, 0, 0], 'y', kg * a / w), board(shard(b, d, t, 32, [-1], 'board', c), b, d, t, [w / 2 - b / 2, 0, 0], 'y', kg * b / w)];
}
// a lump of a concrete block, rough where it broke (s: which of its ends)
function lump(w, h, d, seed, ends, shade) {
  const g = new THREE.BoxGeometry(w, h, d, 2, 2, 2).toNonIndexed(), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), key = Math.round(x * 997) * 31 + Math.round(y * 997) * 17 + Math.round(z * 997) * 7, j = (n) => { const q = Math.sin((key + seed) * (12.9 + n)) * 43758.5; return q - Math.floor(q); };
    const e = Math.sign(x), rough = Math.abs(x) > w * 0.4 && ends.includes(e) ? 1 : 0.12;
    p.setXYZ(i, x - e * rough * j(1) * w * 0.34, y * (1 - rough * 0.35 * j(2)), z * (1 - rough * 0.35 * j(3)));
    uv.setXY(i, 0.5 + (x + z * 0.4) * 2.2, 0.5 + (y + z * 0.5) * 2.2);
  }
  g.computeVertexNormals();
  return part(g, 'block', tint(0xffffff, shade));
}
function blockBits(kg, shade) {
  const q = TURN.z, one = (w, h, d, at, seed, ends, k) => ({ geo: lump(w, h, d, seed, ends, shade), p: new THREE.Vector3(...at), q, mass: kg * k, shape: [{ t: 'box', h: [w * 0.43, h * 0.45, d * 0.45] }] });
  return [one(0.16, 0.168, 0.168, [-0.1, 0, 0], 5, [1], 0.42), one(0.13, 0.168, 0.168, [0.114, 0, 0], 9, [-1], 0.34), one(0.066, 0.08, 0.15, [0.014, 0.043, 0], 14, [1, -1], 0.13), one(0.06, 0.075, 0.14, [0.012, -0.044, 0], 23, [1, -1], 0.11)];
}

let TEXTURE = null;                                       // (one picture for every map)
// The things a map can have. surface: its light (look/surface.js), world: its group. tough: kg m/s of a knock that breaks it at once
export function looseThings({ surface, world, batches, seed = 77 }) {
  TEXTURE ??= relief(N, paint, { depth: 1.5, cavity: 0.7, shine: (v, l) => 0.2 + 0.35 * l });
  const mat = surface.mat(0xffffff, TEXTURE, { shine: 0.3, hard: 22, stain: 0, grainAmt: 0, foot: 0, top: 0 }, { vertexColors: true });
  const list = [], r = seeded(seed), geos = new Map(), geo = (name, make) => { if (!geos.has(name)) geos.set(name, make()); return geos.get(name); };
  // kept hidden, so the pieces' shapes are with the graphics card before the first one breaks
  const bitsOf = (name, make) => geo(`bits ${name}`, () => { const all = make(); for (const g of new Set(all.map((b) => b.geo))) { const m = new THREE.Mesh(g, mat); m.visible = false; m.userData.noShadow = true; world.add(m); batches.add(m); } return all; });
  const show = (mesh) => batches.add(mesh);
  // kind: its sound (index.html KNOCK); turned a little by hand, nothing stands dead straight
  const add = (g, x, y, z, ry, o) => {
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(x, y, z); mesh.rotation.set(o.rx ?? 0, ry, o.rz ?? 0, 'YXZ'); mesh.quaternion.setFromEuler(mesh.rotation);
    mesh.userData.noShadow = true;                          // (it won't stay there: its shadow is not painted on the floor)
    world.add(mesh); mesh.updateMatrixWorld(true); batches.add(mesh);
    const p = { mesh, show, ...o }; list.push(p); return p;
  };
  const wob = (k = 0.12) => (r() - 0.5) * k;
  const crate = (s, kg, tough, x, y, z, ry = wob()) => { const v = list.length % 3, shade = 0.86 + v * 0.09; return add(geo(`c${s}${v}`, () => crateGeo(s, v === 1 && s > 0.25, shade)), x, y + s / 2, z, ry, { kind: 'wood', mass: kg, tough, bits: bitsOf(`c${s}${v}`, () => crateBits(s, kg, shade)), friction: 0.72, shape: [{ t: 'box', h: [s / 2, s / 2, s / 2] }] }); };
  const big = (...a) => crate(0.42, 26, 125, ...a), mid = (...a) => crate(0.31, 11, 58, ...a), small = (...a) => crate(0.21, 3.8, 23, ...a);
  const drum = (color, x, y, z) => add(geo(`d${color}`, () => drumGeo(0.185, 0.28, color)), x, y + 0.28, z, r() * 6, { kind: 'drum', mass: 24, friction: 0.6, bounce: 0.12, shape: [{ t: 'cyl', r: 0.185, h: 0.28 }] });
  const block = (x, y, z, ry = wob(0.08)) => { const v = list.length % 2, shade = 0.9 + v * 0.12; return add(geo(`b${v}`, () => blockGeo(shade)), x, y + 0.085, z, ry, { kind: 'stone', mass: 8.5, tough: 48, bits: bitsOf(`b${v}`, () => blockBits(8.5, shade)), friction: 0.85, bounce: 0.05, shape: [{ t: 'box', h: [0.18, 0.085, 0.085] }] }); };
  const plank = (x, y, z, ry = wob()) => add(geo('p', () => boardGeo(1.15, 0.036, 0.15, 0.95)), x, y + 0.018, z, ry, { kind: 'wood', mass: 4.2, tough: 25, bits: bitsOf('p', () => plankBits(1.15, 0.036, 0.15, 4.2, 0.95)), friction: 0.7, shape: [{ t: 'box', h: [0.575, 0.018, 0.075] }] });
  const tyre = (x, y, z) => add(geo('t', tyreGeo), x, y + 0.07, z, r() * 6, { kind: 'rubber', mass: 7, friction: 0.95, bounce: 0.45, shape: [{ t: 'cyl', r: 0.29, h: 0.07 }] });
  const ball = (x, y, z) => add(geo('ball', () => ballGeo(0.13, 'stripes')), x, y + 0.13, z, r() * 6, { kind: 'rubber', mass: 0.9, friction: 0.8, bounce: 0.78, spinDamp: 0.5, shape: [{ t: 'ball', r: 0.13 }] });
  const bowl = (x, y, z) => add(geo('bowl', () => ballGeo(0.108, 'marble')), x, y + 0.108, z, 1, { kind: 'stone', mass: 6.5, friction: 0.35, bounce: 0.1, spinDamp: 0.35, shape: [{ t: 'ball', r: 0.108 }] });
  return { list, mat, geo, add, big, mid, small, drum, block, plank, tyre, ball, bowl };
}
// The same things in the other maps, where nothing else stands (x, z: the middle of each group, all on the floor)
const GROUPS = {
  stack: (t, x, z) => { t.mid(x - 0.17, 0, z); t.mid(x + 0.17, 0, z); t.small(x + 0.02, 0.31, z); },
  crates: (t, x, z) => { t.big(x, 0, z); t.mid(x + 0.02, 0.42, z, 0.35); t.small(x + 0.38, 0, z + 0.16, 0.5); },
  drums: (t, x, z) => { t.drum(0x5f8f7c, x - 0.4, 0, z); t.drum(0xa8432f, x + 0.4, 0, z); t.plank(x, 0.56, z, 0.03); t.block(x + 0.05, 0.596, z, 0.2); },
  wall: (t, x, z) => { t.block(x - 0.19, 0, z); t.block(x + 0.19, 0, z); t.block(x, 0.17, z); t.ball(x + 0.1, 0, z + 0.36); },
  tyres: (t, x, z) => { for (let i = 0; i < 3; i++) t.tyre(x + i * 0.01, i * 0.14, z - i * 0.01); },
};
const SPOTS = {
  'THE BONE PIT': [['stack', -5.21, 11.8], ['drums', 13.49, -0.7], ['wall', -9.42, 0.84], ['crates', 10.75, -9.87], ['stack', -8.23, -15.55], ['wall', 8.25, 7.35], ['drums', -13.93, 16.04], ['crates', 17.89, 15.59], ['stack', -21.5, -18.15]],
  'THE MEATWORKS': [['drums', -9.02, -3.99], ['stack', 1.54, -2.11], ['tyres', 12.55, 3.19], ['wall', -4.63, 10.98], ['crates', 3.69, 20.42], ['stack', -14.87, -18.09], ['drums', 13.15, -20.6], ['crates', 6.1, -25.67], ['tyres', 14.65, 23.05]],
};
export function arenaProps(name, { surface, group, batches }) {
  const t = looseThings({ surface, world: group, batches, seed: name.length });
  for (const [kind, x, z] of SPOTS[name] ?? []) GROUPS[kind](t, x, z);
  return t.list;
}
export function lobbyProps({ surface, group, batches }) {
  const t = looseThings({ surface, world: group, batches, seed: 12 });
  t.mid(-7.1, 0, -0.3, 1.6); t.mid(-7.12, 0, 0.05, 1.5); t.small(-7.1, 0.31, -0.12, 0.3);
  t.drum(0x5f8f7c, -3.3, 0, 6.35); t.drum(0xc98b3a, -2.5, 0, 6.35); t.plank(-2.9, 0.56, 6.35, 0.03); t.small(-2.85, 0.596, 6.35, 0.4);
  t.tyre(-6.8, 0, 1.35); t.tyre(-6.79, 0.14, 1.36);
  t.ball(-1.5, 0, 6.2); t.ball(-6.2, 0, 1.0); t.bowl(-2.0, 0, 6.0);
  return t.list;
}
// Everything loose in the playground. solid(x0, y0, z0, x1, y1, z1): a box of the map.
export function playgroundProps({ surface, world, batches, solid }) {
  const { list, mat, geo, add, big, mid, small, drum, block, plank, tyre, ball, bowl } = looseThings({ surface, world, batches });

  // behind you as you come in: a stack to run into, and a low wall with a board across
  for (const x of [3.66, 3.99, 4.32]) mid(x, 0, 4.7);
  for (const x of [3.82, 4.16]) mid(x, 0.31, 4.7);
  small(3.98, 0.62, 4.7);
  block(3.7, 0, 7.2, Math.PI / 2); block(4.6, 0, 7.2, Math.PI / 2); block(3.7, 0.17, 7.2, Math.PI / 2); block(4.6, 0.17, 7.2, Math.PI / 2);
  plank(4.15, 0.34, 7.2, 0.02); small(4.0, 0.376, 7.2);
  // before the ledge: drums with boards over them, something on top
  drum(0x5f8f7c, -3.0, 0, -3.8); drum(0xc98b3a, -2.2, 0, -3.8); plank(-2.6, 0.56, -3.74, 0.03); plank(-2.6, 0.56, -3.89, -0.02);
  block(-2.85, 0.596, -3.8, 0.1); block(-2.4, 0.596, -3.8, -0.15); small(-2.62, 0.766, -3.8, 0.3);
  drum(0xa8432f, 2.9, 0, -3.6); drum(0x5f8f7c, 3.3, 0, -3.5);
  // east: a seesaw, two big crates, old tyres
  big(5.2, 0, -1.6, 0.1); big(5.65, 0, -1.62, -0.05); mid(5.4, 0.42, -1.6, 0.4);
  tyre(8.6, 0, -1.6); tyre(8.62, 0.14, -1.58); tyre(8.59, 0.28, -1.61);
  ball(4.9, 0, 5.9); ball(1.6, 0, -2.9); bowl(3.35, 0, 6.1);
  {   // the seesaw: a long board on a bolt between two blocks
    const at = [6.9, 0.25, -4.4];
    add(geo('see', () => boardGeo(2.1, 0.05, 0.3, 1.02)), ...at, 0, { kind: 'wood', mass: 15, friction: 0.8, spinDamp: 0.9, shape: [{ t: 'box', h: [1.05, 0.025, 0.15] }], hinge: { at, arm: [0, 0, 0], axis: [0, 0, 1] } });
    const stand = new THREE.Mesh(mergeGeometries([part(box(at[0], 0.095, at[2], 0.16, 0.19, 0.34), 'board', tint(0x9a8470)), part(new THREE.CylinderGeometry(0.022, 0.022, 0.42, 8).rotateX(Math.PI / 2).translate(at[0], 0.205, at[2]), 'steel')]), mat);
    world.add(stand); batches.add(stand); solid(at[0] - 0.08, 0, at[2] - 0.17, at[0] + 0.08, 0.19, at[2] + 0.17);
  }
  {   // a punch bag, on its rope under the ledge
    const up = 1.24, at = [2.7, 2.0, -8.2];
    add(geo('bag', () => bagGeo(0.145, 0.33, up)), at[0], at[1] - up, at[2], 0.4, { kind: 'bag', mass: 22, friction: 0.7, damp: 0.25, spinDamp: 0.8, shape: [{ t: 'cyl', r: 0.145, h: 0.33 }], hinge: { at, arm: [0, up, 0] } });
  }
  return { list, mat };
}
