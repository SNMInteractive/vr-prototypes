// What makes every map cheaper to draw without a difference you can see (Shady, Dec 23: "try and optimize the game as
// much as possible to ensure good fps and smooth play").
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from './meshopt_simplifier.js';   // (meshoptimizer 1.3, MIT: github.com/zeux/meshoptimizer)

// ---------- What didn't move isn't worked out again ----------
// three.js works out where every object is on every frame, moved or not: a thousand of them, most of them on maps you
// are not even on. Now an object that stands where it stood (and whose parents do) keeps its place from last frame.
export function quickMatrices() {
  const P = THREE.Object3D.prototype, add = P.add;
  P.updateMatrix = function () {
    const p = this.position, q = this.quaternion, s = this.scale, e = this.matrix.elements;
    let w = this._was;
    if (w && w[0] === p.x && w[1] === p.y && w[2] === p.z && w[3] === q.x && w[4] === q.y && w[5] === q.z && w[6] === q.w && w[7] === s.x && w[8] === s.y && w[9] === s.z
      // (and nobody wrote into its matrix by hand since: gore's stretched limbs do)
      && w[10] === e[0] && w[11] === e[1] && w[12] === e[2] && w[13] === e[4] && w[14] === e[5] && w[15] === e[6] && w[16] === e[8] && w[17] === e[9] && w[18] === e[10] && w[19] === e[12] && w[20] === e[13] && w[21] === e[14]) return;
    this.matrix.compose(p, q, s);
    w ??= this._was = new Float64Array(22);
    w[0] = p.x; w[1] = p.y; w[2] = p.z; w[3] = q.x; w[4] = q.y; w[5] = q.z; w[6] = q.w; w[7] = s.x; w[8] = s.y; w[9] = s.z;
    w[10] = e[0]; w[11] = e[1]; w[12] = e[2]; w[13] = e[4]; w[14] = e[5]; w[15] = e[6]; w[16] = e[8]; w[17] = e[9]; w[18] = e[10]; w[19] = e[12]; w[20] = e[13]; w[21] = e[14];
    this.matrixWorldNeedsUpdate = true;
  };
  P.add = function (...list) {   // a new parent: a new place in the world, though its own numbers are the same
    for (const o of list) if (o?.isObject3D) o.matrixWorldNeedsUpdate = true;
    return add.apply(this, list);
  };
}

// Which way a surface faces, at every point: the same sums as three.js, which makes three to six new numbers in memory
// for every corner it reads. A tongue that moves with your voice and a cut's fresh faces do this while you play.
export function quickNormals() {
  const P = THREE.BufferGeometry.prototype, slow = P.computeVertexNormals;
  P.computeVertexNormals = function () {
    const at = this.attributes.position, ix = this.index;
    if (!at || at.isInterleavedBufferAttribute || !(at.array instanceof Float32Array) || at.itemSize !== 3) return slow.call(this);
    let nor = this.attributes.normal;
    if (nor && (nor.isInterleavedBufferAttribute || !(nor.array instanceof Float32Array) || nor.itemSize !== 3)) return slow.call(this);
    if (nor) nor.array.fill(0); else this.setAttribute('normal', (nor = new THREE.BufferAttribute(new Float32Array(at.count * 3), 3)));
    const p = at.array, n = nor.array, I = ix?.array, count = ix ? ix.count : at.count;
    for (let i = 0; i + 2 < count; i += 3) {
      const a = (I ? I[i] : i) * 3, b = (I ? I[i + 1] : i + 1) * 3, c = (I ? I[i + 2] : i + 2) * 3;
      const bx = p[b], by = p[b + 1], bz = p[b + 2], ux = p[c] - bx, uy = p[c + 1] - by, uz = p[c + 2] - bz, vx = p[a] - bx, vy = p[a + 1] - by, vz = p[a + 2] - bz;
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      n[a] += x; n[a + 1] += y; n[a + 2] += z; n[b] += x; n[b + 1] += y; n[b + 2] += z; n[c] += x; n[c + 1] += y; n[c + 2] += z;
    }
    for (let i = 0; i < n.length; i += 3) { const l = Math.sqrt(n[i] * n[i] + n[i + 1] * n[i + 1] + n[i + 2] * n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
    nor.needsUpdate = true;
  };
}

// The maps you are not on (hidden): where their things are is only worked out now and then, not on every frame
let dozing = false, tick = 0;
export function doze(group) {
  const whole = group.updateMatrixWorld;
  group.updateMatrixWorld = function (force) { if (this.visible || force || !dozing || (tick + this.id) % 30 === 0) whole.call(this, force); };
}
export function placeAll(scene) { tick++; dozing = true; try { scene.updateMatrixWorld(); } finally { dozing = false; } }

// ---------- Fewer triangles far away ----------
// The same points with fewer triangles between them: a list of corners for the same shape, so skins, stains and tears go
// on working. keep: how much of it is left (0..1); off: how far the surface may move, as a part of the shape's size.
const ready = MeshoptSimplifier.supported ? MeshoptSimplifier.ready.then(() => true, () => false) : Promise.resolve(false);
export async function fewer(geo, keep, off, locked = true) {
  if (!(await ready) || !geo.index) return null;
  const P = geo.attributes.position, N = geo.attributes.normal, pos = new Float32Array(P.count * 3), nor = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) for (let k = 0; k < 3; k++) { pos[i * 3 + k] = P.getComponent(i, k); nor[i * 3 + k] = N.getComponent(i, k); }
  const from = new Uint32Array(geo.index.array);
  const [to] = MeshoptSimplifier.simplifyWithAttributes(from, pos, 3, nor, 3, [0.4, 0.4, 0.4], null, Math.floor(from.length * keep / 3) * 3, off, locked ? ['LockBorder'] : []);
  return to.length < from.length * 0.8 ? to : null;
}
// Things that are drawn with fewer triangles from `far` metres off. Only while the picture is drawn: before and after that
// a mesh has the shape it always had, so the game code never meets the simple one.
export function createLods() {
  const items = [], lows = new WeakMap(), eye = new THREE.Vector3(), at = new THREE.Vector3();
  let drawn = [];
  // the simple shape for what this mesh is now. (A stained or tinted copy of a shape has its triangles too)
  function lowOf(it) {
    const g = it.mesh.geometry;
    if (!it.index || g.attributes.position.count !== it.points || g.index?.count !== it.corners) return null;   // (cut, or something else by now)
    let l = lows.get(g);
    if (!l) {
      l = new THREE.BufferGeometry();
      l.setIndex(it.index); l.userData = g.userData;
      lows.set(g, l);
    }
    if (l.attributes.position !== g.attributes.position || Object.keys(g.attributes).some((k) => l.attributes[k] !== g.attributes[k])) l.attributes = { ...g.attributes };
    l.boundingSphere = g.boundingSphere; l.boundingBox = g.boundingBox;
    return l;
  }
  const known = new WeakMap();   // shape -> its simple triangles (for all that share it)
  // where(v): sets v to where it is (the mesh's own place by default)
  function add(mesh, { far = 4.5, keep = 0.3, off = 0.012, where = null } = {}) {
    const g = mesh.geometry, it = { mesh, far, where, index: null, points: g.attributes.position.count, corners: g.index?.count, off: false };
    if (!known.has(g)) known.set(g, fewer(g, keep, off).then((ix) => ix && new THREE.BufferAttribute(it.points > 65535 ? new Uint32Array(ix) : new Uint16Array(ix), 1)).catch(() => null));
    known.get(g).then((ix) => { it.index = ix; });
    items.push(it);
    return it;
  }
  function drop(mesh) { const i = items.findIndex((x) => x.mesh === mesh); if (i >= 0) items.splice(i, 1); }
  function begin(camera) {
    camera.getWorldPosition(eye);
    for (const it of items) {
      if (!it.index) continue;
      if (it.where) it.where(at); else at.setFromMatrixPosition(it.mesh.matrixWorld);
      const d = at.distanceTo(eye);
      it.off = it.off ? d > it.far * 0.88 : d > it.far;
      const low = it.off && lowOf(it);
      if (low) { drawn.push(it.mesh, it.mesh.geometry); it.mesh.geometry = low; }
    }
  }
  function end() { for (let i = 0; i < drawn.length; i += 2) drawn[i].geometry = drawn[i + 1]; drawn.length = 0; }
  return { add, drop, begin, end, items };
}

// ---------- One draw for a thing that stands still ----------
// everything under group that has the same look becomes one mesh
export function mergeStill(group) {
  const looks = new Map(), inv = new THREE.Matrix4(), gone = [];
  group.updateWorldMatrix(true, true);
  inv.copy(group.matrixWorld).invert();
  group.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material)) return;
    const m = o.material, k = m.type === 'MeshLambertMaterial' && !m.map && !m.userData.look && m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile ? `${m.color.getHex()} ${m.emissive.getHex()} ${m.emissiveIntensity} ${m.side} ${m.transparent}` : m.uuid;
    let L = looks.get(k);
    if (!L) looks.set(k, L = { m, geos: [] });
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(inv.clone().multiply(o.matrixWorld));
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
    L.geos.push(g); gone.push(o);
  });
  for (const o of gone) o.removeFromParent();
  for (const { m, geos } of looks.values()) group.add(new THREE.Mesh(mergeGeometries(geos), m));
}

// ---------- A steady picture ----------
// A headset asked for 90 pictures a second that gets 80 shows some of them twice, and that is what stutters. When it
// can't keep up it is asked for 72, which it can then show every one of; if that is too much too, look/surface.js
// leaves out the finest effects.
export function createPace(renderer) {
  let session = null, t = 0, n = 0, slow = 0, asked = 0;
  function step(dt) {
    const s = renderer.xr.getSession?.();
    if (s !== session) { session = s; t = n = slow = 0; asked = 0; }
    if (!s?.updateTargetFrameRate || asked || !(s.frameRate > 73)) return;
    t += dt; n++;
    if (t < 2) return;
    slow = n / t < s.frameRate * 0.93 ? slow + 1 : 0;
    t = n = 0;
    if (slow < 3) return;                                     // (6 s of it, not one hitch)
    asked = [...(s.supportedFrameRates ?? [])].filter((r) => r < s.frameRate && r >= 72).sort((a, b) => a - b)[0] ?? 0;
    if (asked) s.updateTargetFrameRate(asked).catch(() => {}); else asked = -1;
  }
  return { step, get asked() { return asked; } };
}
