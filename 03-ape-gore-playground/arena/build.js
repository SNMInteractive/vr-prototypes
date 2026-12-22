// Building blocks for the Arena's places (its lobby and the two maps). The same way the lobby and Bonegrin's map
// are made: axis-aligned boxes you can stand on and push off, chunky low-poly shapes, flat Lambert colours,
// textures drawn on canvases, and every static piece merged into one mesh per material (frame rate on the
// Quest). Rules from Shady's playtests: no two faces share a plane, colliders never bigger than what you see.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded, canvas, tiled, uvWorld } from '../lobby/lobby.js';

export { seeded, canvas, tiled };
export const lam = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
export const FACE = { south: 0, north: Math.PI, east: Math.PI / 2, west: -Math.PI / 2 };   // the way a sign (a plane facing +z) looks

// speckles for a texture: [colour, count, smallest radius, biggest, alpha]; each dot wraps round the edges
export function speckle(x, n, r, spots) {
  for (const [color, count, r0, r1, alpha] of spots) {
    x.fillStyle = color;
    for (let i = 0; i < count; i++) {
      x.globalAlpha = alpha * (0.4 + 0.6 * r());
      const px = r() * n, py = r() * n, rr = r0 + r() * (r1 - r0);
      for (const [dx, dy] of [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]]) { x.beginPath(); x.arc(px + dx, py + dy, rr, 0, 7); x.fill(); }
    }
  }
  x.globalAlpha = 1;
}

// a soft dark patch where something stands on the floor (one texture, nine-patch by geometry: soft edge, dark middle)
let shadeMat = null;
function shadeMaterial() {
  return shadeMat ??= new THREE.MeshBasicMaterial({
    color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    alphaMap: canvas(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, '#8a8a8a'); g.addColorStop(0.45, '#5a5a5a'); g.addColorStop(1, '#000'); x.fillStyle = '#000'; x.fillRect(0, 0, 64, 64); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }),
  });
}

export function createBuilder(parent, name) {
  const group = new THREE.Group();
  group.name = name;
  group.visible = false;
  parent.add(group);
  const colliders = [], bins = new Map();
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

  // a piece of static geometry (merged at the end)
  function put(geo, mat, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(_m);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!bins.has(mat)) bins.set(mat, []);
    bins.get(mat).push(g);
    return g;
  }
  const collide = (x0, y0, z0, x1, y1, z1) => { const c = { min: new THREE.Vector3(x0, y0, z0), max: new THREE.Vector3(x1, y1, z1) }; colliders.push(c); return c; };
  // a box from corner to corner; its texture runs on in world space (tile: metres per repeat)
  function box2(x0, y0, z0, x1, y1, z1, mat, solid = true, tile = 2) {
    put(uvWorld(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), tile), mat);
    if (solid) collide(x0, y0, z0, x1, y1, z1);
  }
  const box = (cx, cy, cz, sx, sy, sz, mat, solid = true, tile = 2) => box2(cx - sx / 2, cy - sy / 2, cz - sz / 2, cx + sx / 2, cy + sy / 2, cz + sz / 2, mat, solid, tile);
  // a round thing: crossed boxes whose corners stay inside the circle
  function round(x, z, r, y0, y1) {
    collide(x - r * 0.92, y0, z - r * 0.4, x + r * 0.92, y1, z + r * 0.4);
    collide(x - r * 0.4, y0, z - r * 0.92, x + r * 0.4, y1, z + r * 0.92);
    collide(x - r * 0.7, y0, z - r * 0.7, x + r * 0.7, y1, z + r * 0.7);
  }
  const shadeGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  // the dark patch under something sx by sz (y: the top it stands on)
  function shade(x, z, sx, sz, y = 0) { put(shadeGeo, shadeMaterial(), x, y + 0.008, z, 0, 0, 0, sx * 1.5 + 0.3, 1, sz * 1.5 + 0.3); }
  // blocks going up like stairs from (x, z): n steps of `run` along dir ('x+', 'x-', 'z+', 'z-'), `wide` across, up to height h
  function stairs(x, z, dir, n, run, wide, h, mat) {
    const s = dir[1] === '+' ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const top = h * (i + 1) / n, a0 = s * i * run, a1 = s * (i + 1) * run, lo = Math.min(a0, a1), hi = Math.max(a0, a1);
      if (dir[0] === 'x') box2(x + lo, 0, z - wide / 2, x + hi, top, z + wide / 2, mat);
      else box2(x - wide / 2, 0, z + lo, x + wide / 2, top, z + hi, mat);
    }
  }

  // a painted board: lines of text on a canvas ({ text, size, color }), redrawn with .redraw(lines)
  function sign(lines, w, h, { bg = '#2a1a10', border = '#d8a040', px = 256, draw = null } = {}) {
    const tex = canvas(Math.round(w * px), Math.round(h * px), () => {});
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    m.redraw = (ls) => {
      const c = tex.image, x = c.getContext('2d'), cw = c.width, ch = c.height;
      x.fillStyle = bg; x.fillRect(0, 0, cw, ch);
      if (border) { x.strokeStyle = border; x.lineWidth = Math.max(4, ch * 0.035); const o = x.lineWidth / 2 + 3; x.strokeRect(o, o, cw - 2 * o, ch - 2 * o); }
      x.textAlign = 'center'; x.textBaseline = 'middle';
      let y = ch / 2 - ls.reduce((s, l) => s + l.size * 1.2, 0) / 2;
      for (const l of ls) {
        y += l.size * 0.6;
        x.font = `bold ${l.size}px monospace`;
        const fit = (cw * 0.9) / Math.max(1, x.measureText(l.text).width);
        if (fit < 1) x.font = `bold ${Math.floor(l.size * fit)}px monospace`;
        x.fillStyle = l.color ?? '#f2e2b0'; x.fillText(l.text, cw / 2, y);
        y += l.size * 0.6;
      }
      draw?.(x, cw, ch);
      tex.needsUpdate = true;
    };
    m.redraw(lines);
    return m;
  }
  function place(obj, x, y, z, ry = 0) { obj.position.set(x, y, z); obj.rotation.y = ry; group.add(obj); return obj; }

  // the floor (and tops of things) under a point
  function groundAt(x, z, yTop = 100) {
    let best = -5;
    for (const c of colliders) {
      if (x < c.min.x || x > c.max.x || z < c.min.z || z > c.max.z) continue;
      if (c.max.y <= yTop + 0.01 && c.max.y > best) best = c.max.y;
    }
    return best;
  }
  // every static piece into one mesh per material
  function finish() {
    for (const [mat, geos] of bins) {
      const m = new THREE.Mesh(mergeGeometries(geos), mat);
      m.matrixAutoUpdate = false;
      if (mat === shadeMat) m.renderOrder = 1;
      group.add(m);
      for (const g of geos) g.dispose();
    }
    bins.clear();
  }
  return { group, colliders, put, collide, box, box2, round, shade, stairs, sign, place, groundAt, finish };
}

// ---------- shared pieces ----------
export const boneGeo = new THREE.CapsuleGeometry(0.025, 0.28, 2, 6), skullGeo = new THREE.SphereGeometry(0.09, 8, 6).scale(1, 0.92, 1.15);
export function scatterBones(B, mat, x, z, n, spread, seed, y = 0) {
  const r = seeded(seed);
  for (let i = 0; i < n; i++) B.put(i % 4 === 0 ? skullGeo : boneGeo, mat, x + (r() - 0.5) * spread, y + (i % 4 === 0 ? 0.07 : 0.025), z + (r() - 0.5) * spread, r() * 6.3, i % 4 === 0 ? 0 : Math.PI / 2, 0);
}
// dried blood: a splat with drops round it (one texture for the whole Arena)
let splatMat = null;
export function splatMaterial() {
  return splatMat ??= new THREE.MeshLambertMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    map: canvas(256, 256, (x) => {
      const r = seeded(66);
      x.fillStyle = '#4a0a08';
      x.globalAlpha = 0.85;
      for (let i = 0; i < 26; i++) { const a = r() * 7, d = r() ** 1.6 * 62; x.beginPath(); x.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 14 + r() * 22, 0, 7); x.fill(); }
      for (let i = 0; i < 46; i++) { const a = r() * 7, d = 60 + r() * 58; x.beginPath(); x.ellipse(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 2 + r() * 9, 1.5 + r() * 4, a, 0, 7); x.fill(); }
      x.fillStyle = '#2a0404'; x.globalAlpha = 0.35;
      for (let i = 0; i < 10; i++) { const a = r() * 7, d = r() * 40; x.beginPath(); x.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 8 + r() * 18, 0, 7); x.fill(); }
    }),
  });
}
const splatGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
export function splat(B, x, z, s, a = 0, y = 0) { B.put(splatGeo, splatMaterial(), x, y + 0.012, z, a, 0, 0, s, 1, s * 0.8); }
// a hanging cloth: heavier folds toward the bottom, a torn hem
export function clothGeo(w, h, seed, tears = 7) {
  const r = seeded(seed), nx = tears * 2, ny = 6, g = new THREE.PlaneGeometry(w, h, nx, ny), p = g.attributes.position;
  const hem = Array.from({ length: nx + 1 }, (_, i) => (i % 2 ? 0.02 : 0.1 + r() * 0.14) * h);
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const k = j * (nx + 1) + i, v = j / ny;
    p.setZ(k, Math.sin(i * 1.4 + seed) * 0.035 * (0.3 + v));
    if (j === ny) p.setY(k, p.getY(k) + hem[i]);
  }
  g.computeVertexNormals();
  return g;
}
