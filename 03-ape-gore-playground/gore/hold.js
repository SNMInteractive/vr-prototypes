// What holds the organs in an open body (Shady, Dec 23: "how do we add realistic insides": "thin skin and vessels hold
// them, so they stretch and snap when you pull one out", "everything sags").
//
// Every organ that can be seen hangs on a spring: it sinks a little the way down is, lags behind when the body is moved,
// and trembles. Between it, its neighbours and the walls of the hollow there are webs of thin wet skin. They stretch
// with it, get thinner, tear open and snap one by one, and their rags stay hanging. A hand that takes hold of an organ
// pulls it out against them (gore/organs.js grab, pluck): it follows only part of the way until the last one gives.
//
// All webs of all bodies are one shape and one draw, written new only while something moves.
import * as THREE from 'three';
import { LIMITS } from './limits.js';

const MAX_WEBS = LIMITS.webs, PER_PART = 16, PER_ORGAN = 4;
const ROWS = 8, COLS = 4, NV = ROWS * COLS;
export const HOLD = {
  give: { heart: 0.12, brain: 0.085, liver: 0.13, any: 0.11 },   // m your hand goes before it comes out
  follow: 0.32,            // how much of that the organ comes along at first (all of it at the end)
  sag: { heart: 0.006, lung: 0.011, liver: 0.012, stomach: 0.016, spleen: 0.01, kidney: 0.005, brain: 0.004, intestine: 0.018, colon: 0.012, any: 0.008 },   // m it sinks
  most: 0.026,             // m it can swing at the most
};
const MOVES = /^(heart|lung_[lr]|liver|stomach|spleen|kidney_[lr]|brain|pancreas|bladder|gallbladder|small_intestine|duodenum|colon)$/;
const rnd = (a, b) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp;
const of = (table, name) => { for (const k in table) if (name.startsWith(k) || name.endsWith(k)) return table[k]; return table.any; };

// D: scene, bodies, emitBlood, playSound, goreDetail(mesh), closed(p), tearing(p): is it still being torn
export function createHold(D) {
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _t = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4(), DOWN = new THREE.Vector3(0, -1, 0);
  const parts = new Map();             // part -> { mid (its midFace), n, organs: Map(name -> O), webs, t }

  // ---------- the webs' shape ----------
  const geo = new THREE.BufferGeometry(), attr = (n) => new THREE.BufferAttribute(new Float32Array(MAX_WEBS * NV * n), n).setUsage(THREE.DynamicDrawUsage);
  const P = attr(3), N = attr(3), W = attr(4);     // W: across, along, how tight (2: torn in two), which one
  geo.setAttribute('position', P); geo.setAttribute('normal', N); geo.setAttribute('web', W);
  {
    const idx = [];
    for (let i = 0; i < MAX_WEBS; i++) for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < COLS - 1; c++) { const o = i * NV + r * COLS + c; idx.push(o, o + 1, o + COLS, o + 1, o + COLS + 1, o + COLS); }
    geo.setIndex(idx);
  }
  geo.setDrawRange(0, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, metalness: 0, envMapIntensity: 0.35, emissive: 0x140203, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 web; varying vec4 vWeb;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vWeb = web;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vWeb;
float wH( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1030 ) ); p += dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y ) * p.x ); }
float wN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( wH( i ), wH( i + vec2( 1, 0 ) ), f.x ), mix( wH( i + vec2( 0, 1 ) ), wH( i + vec2( 1, 1 ) ), f.x ), f.y ); }`)
      .replace('#include <map_fragment>', `
  float wTorn = step( 1.5, vWeb.z ), wT = min( vWeb.z, 1.0 ), wO = vWeb.w * 37.0;
  float wEnd = abs( vWeb.y - 0.5 ) * 2.0;                                       // 0 in the middle, 1 where it holds on
  if ( wTorn > 0.5 && wEnd < 0.16 + 0.3 * wN( vec2( vWeb.x * 7.0 + wO, 3.0 ) ) ) discard;
  float wF = wN( vec2( vWeb.x * 13.0 + wO, vWeb.y * 2.2 ) ), wG = wN( vec2( vWeb.x * 4.0 + wO, vWeb.y * 5.0 + wO ) );
  // it tears open in slits along the pull
  float wHole = wF * 0.55 + wG * 0.45, wOpen = mix( 0.2, 0.52, wT ) * ( 1.0 - 0.75 * smoothstep( 0.5, 1.0, wEnd ) );
  float wSide = abs( vWeb.x - 0.5 ) * 2.0 + 0.35 * ( wN( vec2( vWeb.y * 9.0, wO ) ) - 0.5 );
  float wA = smoothstep( wOpen, wOpen + 0.05, wHole ) * ( 1.0 - smoothstep( 0.86, 0.96, wSide ) );
  if ( wA < 0.02 ) discard;
  float wRim = 1.0 - smoothstep( 0.0, 0.1, wHole - wOpen );                      // (rolled up and thicker round a hole)
  float wVein = 1.0 - smoothstep( 0.0, 0.05, abs( wN( vec2( vWeb.x * 5.0 + 2.0 * wG + wO, vWeb.y * 3.0 ) ) - 0.5 ) );
  float wThick = clamp( 0.32 + 0.4 * wRim + 0.35 * wEnd * wEnd + 0.4 * wVein - 0.18 * wT, 0.0, 1.0 );
  diffuseColor.rgb = mix( vec3( 0.7, 0.36, 0.3 ), vec3( 0.27, 0.012, 0.018 ), clamp( wVein * 0.75 + 0.45 * wEnd * wEnd + 0.5 * wF - 0.25, 0.0, 1.0 ) );
  diffuseColor.a = wA * mix( 0.4, 0.97, wThick );`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize( normal + 0.5 * vec3( dFdx( wHole ), dFdy( wHole ), 0.0 ) / max( 0.02, fwidth( vWeb.x ) + fwidth( vWeb.y ) ) * 0.12 );');
  };
  mat.customProgramCacheKey = () => 'web';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'webs'; mesh.frustumCulled = false; mesh.renderOrder = 2;
  D.scene.add(mesh);
  D.goreDetail(mesh);

  // ---------- which webs a part gets ----------
  const homeOf = (p, n, out) => out.copy(p.kit.center).negate().addScaledVector(n, 0.0015);
  function make(p) {
    const cap = p.openCaps?.[0];
    if (!cap) return null;
    const S = { mid: p.midFace, list: null, p, cap, n: cap.n.clone(), organs: new Map(), webs: [], t: 0, last: new THREE.Matrix4(), still: 0, tearing: D.tearing(p) };
    list(S);
    grow(S);
    return S;
  }
  function grow(S) {
    const { cap } = S;
    // what of each organ lies near the opening
    const near = new Map();
    for (const O of S.organs.values()) {
      const l = [];
      for (const m of O.meshes) {
        const G = m.geometry.attributes.position, step = Math.max(1, Math.floor(G.count / 500));
        for (let i = (Math.random() * step) | 0; i < G.count; i += step) { _v.fromBufferAttribute(G, i); const d = _w.subVectors(_v, cap.origin).dot(cap.n); if (d > -0.018 && d < 0.012) l.push(_v.clone()); }
      }
      if (l.length > 6) near.set(O.name, l);
    }
    const wall = [];
    for (const h of cap.holes ?? []) for (let i = 0; i < h.length; i += Math.max(1, Math.floor(h.length / 40))) for (const deep of [0.001, 0.007]) wall.push(cap.origin.clone().addScaledVector(cap.u, h[i].x).addScaledVector(cap.v, h[i].y).addScaledVector(cap.n, -deep));
    for (const [name, l] of near) webs(S, name, l, near, wall);
    // the nearest to the opening first
    S.webs.sort((a, b) => !!a.torn - !!b.torn || Math.random() - 0.5).splice(PER_PART);
    // too many in all: the bodies opened first lose theirs
    let n = S.webs.length;
    for (const o of parts.values()) if (o !== S) n += o.webs.length;
    for (const o of parts.values()) { if (n <= MAX_WEBS) break; if (o !== S) { n -= o.webs.length; o.webs.length = 0; } }
  }
  function webs(S, name, l, near, wall) {
    let made = 0;
    for (let tries = 0; tries < 22 && made < PER_ORGAN; tries++) {
      const a0 = l[(Math.random() * l.length) | 0];
      let to = null, from = null, bd = 0.085;
      const look = (pts, o) => { for (const q of pts) { const d = q.distanceTo(a0); if (d > 0.02 && d < bd) { bd = d; to = q; from = { pts, o }; } } };
      if (tries % 3) for (const [o, pts] of near) { if (o !== name) look(pts, o); }
      if (!to) look(wall, null);
      if (!to) continue;
      const beside = (pts, q, want) => { let b = null, e = 0.018; for (const x of pts) { const d = Math.abs(x.distanceTo(q) - want); if (d < e) { e = d; b = x; } } return b; };
      const wide = rnd(0.018, 0.05), a1 = beside(l, a0, wide), b1 = a1 && beside(from.pts, to, wide * rnd(0.8, 1.3));
      if (!b1) continue;
      const flip = a0.distanceToSquared(to) + a1.distanceToSquared(b1) > a0.distanceToSquared(b1) + a1.distanceToSquared(to);
      S.webs.push({ a: name, b: from.o, p: [a0, a1, flip ? b1 : to, flip ? to : b1].map((x) => x.clone()), rest: Math.max(0.012, bd), at: rnd(1.8, 3.6), seed: Math.random(), torn: 0, tight: 0, loose: rnd(0.1, 0.45) });
      made++;
    }
  }
  // the organs it has now (one may have been taken, or put in: the whole heart)
  function list(S) {
    const { p } = S, seen = new Set();
    S.list = p.midFace.organs;
    for (const m of S.list) {
      const name = m.userData.organ;
      if (!m.parent || !MOVES.test(name) || /bone|cartilage/i.test(m.userData.tissue ?? '')) continue;
      let O = S.organs.get(name);
      if (!O) {
        m.geometry.boundingBox ?? m.geometry.computeBoundingBox();
        S.organs.set(name, (O = { name, meshes: [], off: new THREE.Vector3(), vel: new THREE.Vector3(), was: null, go: new THREE.Vector3(), mid: m.geometry.boundingBox.getCenter(new THREE.Vector3()), sag: of(HOLD.sag, name), tug: null }));
      }
      if (!seen.has(name)) { O.meshes = []; seen.add(name); }
      O.meshes.push(m);
      homeOf(p, S.n, m.position).add(_v.copy(O.local ?? _v.set(0, 0, 0)));
    }
    for (const name of [...S.organs.keys()]) if (!seen.has(name)) S.organs.delete(name);
    S.webs = S.webs.filter((w) => S.organs.has(w.a));
    for (const w of S.webs) if (w.b && !S.organs.has(w.b)) { w.b = null; if (!w.torn) { w.torn = 0.01; } }
  }

  // ---------- a hand pulls at one ----------
  // off (world): how far it is out of its place. -> how many webs snapped just now
  function tug(p, name, off) {
    const S = parts.get(p) ?? add(p), O = S?.organs.get(name);
    if (!O) return 0;
    O.tug = (O.tug ?? new THREE.Vector3()).copy(off);
    S.still = 0;
    const n = S.snapped ?? 0; S.snapped = 0;
    return n;
  }
  function drop(p, name) { const O = parts.get(p)?.organs.get(name); if (O) O.tug = null; }
  function free(p, name) {   // it is out: what still held it goes
    const S = parts.get(p);
    if (!S) return;
    for (const w of S.webs) if ((w.a === name || w.b === name) && !w.torn) w.torn = 0.01;
    S.still = 0;
  }
  const giveOf = (name) => of(HOLD.give, name);
  function add(p) { const S = make(p); if (S) parts.set(p, S); return S; }
  const count = () => { let n = 0; for (const S of parts.values()) n += S.webs.length; return n; };

  // ---------- every frame ----------
  function swing(S, O, dt) {
    const m = O.meshes[0];
    if (!m?.parent) return 0;
    // where it belongs, in the world, and how that place moves
    const M = m.parent.matrixWorld;
    _a.copy(O.mid).add(homeOf(S.p, S.n, _v)).applyMatrix4(M);
    if (!O.was) { O.was = _a.clone(); O.go.set(0, 0, 0); }
    _w.subVectors(_a, O.was).divideScalar(dt); O.was.copy(_a);
    if (_w.lengthSq() > 400) _w.copy(O.go);                          // (put somewhere else)
    O.vel.addScaledVector(_t.subVectors(_w, O.go).clampLength(0, 1.6), -0.55);
    O.go.copy(_w);
    // sinks the way down is, but not into the meat behind it
    _n.copy(S.n).transformDirection(M);
    _s.copy(DOWN);
    const into = _s.dot(_n);
    if (into < 0) _s.addScaledVector(_n, -into); else _s.multiplyScalar(1 + into);
    _s.multiplyScalar(O.sag * Math.min(1, S.t / 2.5));
    if (O.tug) {
      _s.copy(O.tug);
      O.off.lerp(_s, 1 - Math.exp(-dt * 30)); O.vel.multiplyScalar(0.8);
    } else {
      // its neighbours come along a little
      for (const w of S.webs) if (!w.torn && (w.a === O.name || w.b === O.name)) { const T = S.organs.get(w.a === O.name ? w.b : w.a)?.tug; if (T) { _s.addScaledVector(T, 0.14); break; } }
      O.vel.addScaledVector(_t.subVectors(_s, O.off), 130 * dt).multiplyScalar(Math.max(0, 1 - 6.5 * dt));
      O.off.addScaledVector(O.vel, dt);
      const back = O.off.dot(_n);
      if (back < -0.002) { O.off.addScaledVector(_n, -0.002 - back); const v = O.vel.dot(_n); if (v < 0) O.vel.addScaledVector(_n, -v); }
      if (O.off.lengthSq() > HOLD.most ** 2) { if (O.off.length() > 0.05) O.off.multiplyScalar(Math.max(0.5, 1 - 9 * dt)); else O.off.setLength(HOLD.most); }
    }
    // (into the frame it hangs in: a bone of the bent side, or the part)
    (O.local ??= new THREE.Vector3()).copy(O.off).applyMatrix3(_q3.setFromMatrix4(M).invert());
    for (const x of O.meshes) homeOf(S.p, S.n, x.position).add(O.local);
    return O.vel.lengthSq() + O.off.distanceToSquared(_s) * 40;
  }
  const _q3 = new THREE.Matrix3(), C = [0, 1, 2, 3].map(() => new THREE.Vector3());
  function place(S, w) {     // its four corners now -> C
    const A = S.organs.get(w.a), m = A.meshes[0];
    homeOf(S.p, S.n, _v);
    for (let i = 0; i < 4; i++) {
      const O = i < 2 ? A : w.b ? S.organs.get(w.b) : null, M = (O?.meshes[0] ?? m).parent.matrixWorld;
      C[i].copy(w.p[i]).add(_v); if (O?.local) C[i].add(O.local); C[i].applyMatrix4(M);
    }
  }
  function draw(S, w, o, dt) {
    place(S, w);
    const len = (C[0].distanceTo(C[2]) + C[1].distanceTo(C[3])) / 2, k = len / w.rest;
    w.tight = clamp((k - 1) / (w.at - 1), 0, 1);
    if (!w.torn && k > w.at) {
      w.torn = 0.01; S.snapped = (S.snapped ?? 0) + 1;
      _v.copy(C[0]).lerp(C[3], 0.5);
      D.playSound('tearstep', _v, 0.3 + 6 * w.rest, rnd(1.3, 1.7));
      D.emitBlood(_v, DOWN, 3, 0.3, 0.6);
    }
    if (w.torn && w.torn < 1) w.torn = Math.min(1, w.torn + dt * 5);
    const slack = Math.max(0, 1 - w.tight * 1.6) * w.loose * w.rest, neck = 0.18 + 0.5 * w.tight, rag = Math.min(len, w.rest * 1.3) * 0.5;
    _s.copy(S.n).transformDirection((S.organs.get(w.a).meshes[0]).parent.matrixWorld);   // (it lies over what is between, not in it)
    const over = (0.004 + 0.14 * w.rest) * (1 - w.tight) * (1 - w.torn);
    for (let r = 0; r < ROWS; r++) {
      const t = r / (ROWS - 1), top = t < 0.5, mid = Math.sin(Math.PI * t), hang = w.torn * (top ? t : 1 - t) * 2;
      for (let c = 0; c < COLS; c++) {
        const u = 0.5 + (c / (COLS - 1) - 0.5) * (1 - neck * mid), i = o + r * COLS + c;
        _a.lerpVectors(C[0], C[1], u); _b.lerpVectors(C[2], C[3], u);
        _v.lerpVectors(_a, _b, t).addScaledVector(DOWN, slack * mid * 0.6).addScaledVector(_s, over * mid + 0.0015);
        if (w.torn) {        // two rags: each falls down from where it holds on
          _w.copy(top ? _a : _b).addScaledVector(_t.subVectors(_b, _a).normalize(), (top ? 1 : -1) * rag * hang * 0.35).addScaledVector(DOWN, rag * hang * 0.8);
          _v.lerp(_w, w.torn);
        }
        P.array[i * 3] = _v.x; P.array[i * 3 + 1] = _v.y; P.array[i * 3 + 2] = _v.z;
        W.array[i * 4] = c / (COLS - 1); W.array[i * 4 + 1] = t; W.array[i * 4 + 2] = w.torn ? 2 : w.tight; W.array[i * 4 + 3] = w.seed;
      }
    }
    // which way it faces, from its own corners
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const at = (y, x, v) => v.fromArray(P.array, (o + clamp(y, 0, ROWS - 1) * COLS + clamp(x, 0, COLS - 1)) * 3), i = (o + r * COLS + c) * 3;
      at(r + 1, c, _a).sub(at(r - 1, c, _b)); at(r, c + 1, _v).sub(at(r, c - 1, _b)); _a.crossVectors(_v, _t.copy(_a)).normalize();
      N.array[i] = _a.x; N.array[i + 1] = _a.y; N.array[i + 2] = _a.z;
    }
  }
  let drawn = 0;
  const here = new Set();
  function step(dt) {
    if (dt <= 0) return;
    here.clear();
    for (const b of D.bodies) if (b.pieces && b.obj.position.y > -20) for (const p of b.pieces) if (p.organsShown && p.midFace?.organs?.length && p.openCaps?.length && !D.closed(p)) here.add(p);
    let moved = false;
    for (const p of [...parts.keys()]) if (!here.has(p) || parts.get(p).mid !== p.midFace) { parts.delete(p); moved = true; }
    for (const p of here) {
      let S = parts.get(p);
      if (!S) { S = add(p); moved = true; if (!S) continue; } else if (S.list !== p.midFace.organs || S.list.length !== S.n0) { list(S); S.still = 0; }
      S.n0 = S.list.length;
      S.t += dt;
      if (S.tearing && !D.tearing(p)) { S.tearing = false; S.still = 0; grow(S); }   // (torn all the way: what still hangs together now)
      // lying still: nothing to do
      const e = p.node.matrixWorld.elements, l = S.last.elements;
      let d = 0; for (let i = 0; i < 16; i++) d = Math.max(d, Math.abs(e[i] - l[i]));
      if (d > 0.0004 || p.peel) S.still = p.peel && d <= 0.0004 ? S.still : 0;
      S.last.copy(p.node.matrixWorld);
      if (S.still > 0.6 && S.t > 3) continue;
      let live = 0;
      for (const O of S.organs.values()) { live = Math.max(live, swing(S, O, dt)); if (O.tug) live = 1; }
      S.still = live < 2e-5 ? S.still + dt : 0;
      moved = true;
    }
    if (!moved) return;
    let n = 0;
    for (const S of parts.values()) for (const w of S.webs) if (n < MAX_WEBS) draw(S, w, n++ * NV, dt);
    if (n || drawn) {
      geo.setDrawRange(0, n * (ROWS - 1) * (COLS - 1) * 6);
      for (const a of [P, N, W]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * NV * a.itemSize); a.needsUpdate = true; }
    }
    drawn = n; mesh.userData.any = n > 0;
  }
  function clear() { parts.clear(); geo.setDrawRange(0, 0); drawn = 0; }
  return { step, tug, drop, free, clear, parts, giveOf, HOLD, mesh, mats: [mat], get webs() { return count(); } };
}
