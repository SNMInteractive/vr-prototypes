// The Jawsaw (Shady made the model in Tripo, Dec 23): a chainsaw built from a beast's jaw, its teeth the chain.
//   start it: pull the cord on its left side with your other hand, or hold the trigger for a moment
//   trigger: the chain runs. Push it into something and it grinds its way through (flesh.js, saw)
//   the other hand on the bone handle in front holds it steadier, and it cuts faster
// tools/jawsaw/build_jawsaw.py took the model apart: body, cord and the chain laid out straight. The chain is one mesh:
// the vertex shader bends it round the bar and moves it along (jPhase), so a running saw is three draws like a still one.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { shapeOf } from './solid.js';
import { NOISE } from '../look/textures.js';
import { STAIN } from './stain.js';

export const SAW = {
  a: [0, 0.013, -0.33], b: [0, 0.021, -0.75], high: 0.085,         // the bar's middle line from the engine to the nose (m), and how far its teeth reach from it
  handle: [0, 0.167, -0.298], cord: [-0.065, -0.03, -0.165],       // where the other hand takes the front handle, and the cord
  near: 0.15, far: 0.3,                                            // m to take hold of them, and to lose the handle again
  warm: 0.7, pull: 0.2, reach: 0.5,                                // s on the trigger that start it, m of cord that do, m of cord there is
  spin: 5, slow: 3.2, chain: 1.05,                                 // how fast the chain comes up to speed and runs out (1/s), m/s it seems to run
  tick: 0.16,                                                      // s between two bites out of a player
};

// ---------- the model ----------
const CHAIN = /* glsl */`
uniform vec3 jNose, jBack;   // y, z, radius
uniform vec4 jWay;           // the angle of the top and of the bottom straight, a straight's length, the whole chain's
uniform float jPhase;
vec3 jBend( float s, float n, out vec2 o, out vec2 t ) {   // (y, z) pairs; o: out from the bar, t: along it
	s = mod( s + jPhase, jWay.w );
	float back = jBack.z * ( jWay.x - jWay.y ), a; vec2 c; float r, go = 0.0;
	if ( s < jWay.z ) { a = jWay.x; c = jNose.xy; r = jNose.z; go = s; }
	else if ( s < jWay.z + back ) { a = jWay.x - ( s - jWay.z ) / jBack.z; c = jBack.xy; r = jBack.z; }
	else if ( s < 2.0 * jWay.z + back ) { a = jWay.y; c = jBack.xy; r = jBack.z; go = s - jWay.z - back; }
	else { a = jWay.y - ( s - 2.0 * jWay.z - back ) / jNose.z; c = jNose.xy; r = jNose.z; }
	o = vec2( sin( a ), cos( a ) ); t = vec2( - cos( a ), sin( a ) );
	c += o * r + t * go;
	if ( n > 0.0 ) n *= 1.0 - 0.85 * smoothstep( -0.315, -0.285, c.y );   // (the teeth lie down where the engine swallows them)
	return vec3( 0.0, c + o * n );
}`;

// the blood on one (like stain.js, but one amount: v.x how much, v.y how dry). It builds up as long as it grinds
export function sawMask(v) {
  let clock = 0, last = -9, age = 0;
  const add = (k) => { v.x += (1 - v.x) * clamp(k, 0, 1); age *= 1 - Math.min(1, k * 8); };
  const hit = (p, deep) => { if (clock - last < 0.25) return; last = clock; add(0.02 + 0.07 * deep); };
  function step(dt) {
    clock += dt;
    if (!v.x) return;
    if ((age += dt) > STAIN.stays) v.x *= Math.exp(-dt / STAIN.fade);
    if (v.x < 0.02 && age > STAIN.stays) v.x = 0;
    v.y = THREE.MathUtils.smoothstep(age, ...STAIN.dry);
  }
  return { v, get age() { return age; }, hit, stab: (len, k) => hit(null, k), splash: (p, k) => add(0.04 * k), all: add, copy: (o) => { v.copy(o.v); age = o.age; }, step, mean: () => v.x };
}
const clamp = THREE.MathUtils.clamp;

let kit = null;
const loading = new Map();
function dress(src, U, chain) {   // the model's paint, blood over it (U.jGore.x: how much, y: how dry, 0..1), and the chain's way
  const m = src.clone();
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { jNoise: { value: NOISE.texture } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vJ;${chain ? CHAIN : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${chain ? 'vec2 jo, jt; transformed = jBend( position.z, position.y, jo, jt ); transformed.x = position.x;' : ''}\nvJ = position;`);
    if (chain) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n{ vec2 no, nt; jBend( position.z, 0.0, no, nt ); objectNormal = vec3( normal.x, no * normal.y + nt * normal.z ); }');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vJ;\nuniform sampler2D jNoise;\nuniform vec3 jGore;')
      .replace('#include <color_fragment>', `#include <color_fragment>
	float jOn = 0.0;
	if ( jGore.x > 0.0 ) {
		vec2 jP = abs( vJ.x ) > 0.02 ? vJ.zy : vJ.zx + vJ.y;
		float jN = texture2D( jNoise, jP * vec2( 4.0, 7.0 ) ).r * 0.6 + texture2D( jNoise, jP * 13.0 + 0.3 ).g * 0.4;
		float jK = jGore.x * ${chain ? '0.95' : 'mix( 0.95, 0.0, smoothstep( -0.55, -0.2, vJ.z ) )'}, jT = jK - clamp( ( jN - 0.5 ) * 3.0 + 0.5, 0.02, 1.0 );
		jOn = smoothstep( -0.03, 0.06, jT );
		diffuseColor.rgb = mix( diffuseColor.rgb, mix( mix( vec3( 0.27, 0.005, 0.01 ), vec3( 0.085, 0.001, 0.004 ), smoothstep( 0.0, 0.45, jT ) ), mix( vec3( 0.085, 0.011, 0.007 ), vec3( 0.028, 0.003, 0.003 ), smoothstep( 0.0, 0.45, jT ) ), jGore.y ), jOn * 0.95 );
	}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = mix( roughnessFactor, mix( 0.16, 0.78, jGore.y ), jOn );')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tmetalnessFactor *= 1.0 - jOn;');
  };
  m.customProgramCacheKey = () => (chain ? 'jawsaw-chain' : 'jawsaw');
  return m;
}
function load(G) {
  const gltf = loading.get('kit') ?? new GLTFLoader().loadAsync('assets/jawsaw.glb');
  loading.set('kit', gltf);
  return gltf.then(({ scene }) => {
    if (kit) return kit;
    const of = (n) => scene.getObjectByName(n), chain = of('chain'), { nose, back, length } = chain.userData, mat = of('body').material;
    Object.assign(mat, { side: THREE.DoubleSide, envMap: G.envMap ?? null, envMapIntensity: 1.5 });
    const d = Math.hypot(back[0] - nose[0], back[1] - nose[1]), ax = Math.atan2(back[0] - nose[0], back[1] - nose[1]), t = Math.asin((nose[2] - back[2]) / d);
    chain.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.015, -0.48), 0.4);
    kit = { body: of('body').geometry, cord: of('cord').geometry, chain: chain.geometry, hang: of('cord').position.clone(), mat, length,
      way: { jNose: { value: new THREE.Vector3(...nose) }, jBack: { value: new THREE.Vector3(...back) }, jWay: { value: new THREE.Vector4(ax + Math.PI / 2 - t, ax - Math.PI / 2 + t, Math.sqrt(d * d - (nose[2] - back[2]) ** 2), length) } } };
    return kit;
  });
}
const ROPE = new THREE.CylinderGeometry(0.0026, 0.0026, 1, 5).translate(0, 0.5, 0).rotateX(Math.PI / 2);

export function createJawsaws(G) {
  const waiting = new Set(), ropeMat = new THREE.MeshLambertMaterial({ color: 0x2a201a });
  let keep = null;
  const ready = load(G).then(() => {
    keep = make();   // (one that stays, so the shaders stay built when the others go)
    for (const g of waiting) fill(g);
    waiting.clear();
    return G.prewarm?.(keep);
  }).catch((e) => console.warn('no Jawsaw', e));
  function fill(g) {
    const U = { ...kit.way, jPhase: { value: 0 }, jGore: g.userData.jGore }, own = [dress(kit.mat, U, false), dress(kit.mat, U, true)];
    const body = new THREE.Mesh(kit.body, own[0]), chain = new THREE.Mesh(kit.chain, own[1]), cord = new THREE.Mesh(kit.cord, own[0]), rope = new THREE.Mesh(ROPE, ropeMat);
    cord.position.copy(kit.hang); rope.position.copy(kit.hang); rope.visible = false;
    g.add(body, chain, cord, rope);
    g.userData.saw = { U, cord, rope };
    g.addEventListener('removed', () => own.forEach((m) => m.dispose()));
  }
  function make() {
    const g = new THREE.Group();
    g.name = 'Arena_jawsaw';
    g.userData.kind = 'jawsaw';
    g.userData.jGore = { value: new THREE.Vector3() };
    if (kit) fill(g); else waiting.add(g);
    return g;
  }
  // its shape, for what it runs into (solid.js): the body, and the bar with its teeth
  const bar = new THREE.BoxGeometry(0.02, SAW.high * 1.8, SAW.a[2] - SAW.b[2] + SAW.high).translate(0, (SAW.a[1] + SAW.b[1]) / 2, (SAW.a[2] + SAW.b[2] - SAW.high) / 2);
  let full = null, part = null;
  const shape = () => (kit ? full ??= shapeOf([kit.body, bar]) : part ??= shapeOf([bar]));
  return { make, ready, shape };
}

// ---------- its sounds: a rough two-stroke out of tones (Shady: no windy, hissing sounds) ----------
export function jawsawSounds(buf, SND) {
  const TAU = Math.PI * 2, S = (f, t) => Math.sin(TAU * f * t);
  // one second that loops (whole numbers of waves), played slower idling and faster at full speed: the engine's
  // beat with every second one stronger, and the teeth clacking over the bar
  SND.saw = buf(1, (t) => {
    const u = (t * 46) % 1, weak = Math.floor(t * 46) % 2 ? 0.72 : 1, beat = Math.exp(-u * 3.2) * weak;
    const v = beat * (S(92, t) + 0.7 * S(138, t) + 0.55 * S(230, t + 0.0007 * S(23, t)) + 0.3 * S(414, t)) + 0.35 * S(46, t) + 0.12 * S(690, t) * (0.5 + 0.5 * S(92, t)) * (0.6 + 0.4 * S(7, t));
    return Math.tanh(v * 1.7) * 0.7;
  });
  SND.sawstart = buf(0.62, (t) => {   // the cord runs out: a quick ratchet, and the engine coughs three times
    let v = t < 0.2 ? S(900 + 900 * t, t) * Math.exp(-((t * 62) % 1) * 9) * 0.3 : 0;
    for (const t0 of [0.1, 0.27, 0.41]) { const u = t - t0; if (u > 0) v += (S(74 - 60 * u, u) + 0.6 * S(148, u) + 0.35 * S(222, u)) * Math.exp(-u * 17) * Math.min(1, u * 500); }
    return Math.tanh(v * 1.5) * 0.8;
  });
  SND.grind = buf(0.16, (t) => (S(310 + 60 * S(41, t), t) * 0.6 + S(1240, t) * 0.25 + S(77, t) * 0.6) * Math.sin(Math.PI * t / 0.16) * (0.6 + 0.4 * S(58, t)), 0.8);
}

// ---------- in your hands, and in the others' ----------
// A: what arms.js lends it: { hands, X, W, sound, shapesOf, segSeg, rayWorld, clear, bleed, scar, headOf, mark, handSide, code(kind) }
export function createSaws(G, A) {
  const { X, W, sound } = A, V = () => new THREE.Vector3();
  const _a = V(), _b = V(), _u = V(), _n = V(), _w = V(), _v = V(), _v2 = V(), _eye = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), HANDLE = new THREE.Vector3().fromArray(SAW.handle), CORD = new THREE.Vector3().fromArray(SAW.cord), clamp = THREE.MathUtils.clamp;
  const LEN = HANDLE.length();

  // ---------- the engines you hear: one looping voice each ----------
  const voices = Array.from({ length: 4 }, () => { const a = new THREE.PositionalAudio(G.listener); a.setLoop(true); a.setRefDistance(3.2); a.setMaxDistance(60); G.scene.add(a); return { a, key: null, used: false }; });
  function hum(key, pos, rev, load) {
    if (G.listener.context.state !== 'running' || !A.SND.saw) return;
    let v = voices.find((x) => x.key === key) ?? voices.find((x) => !x.key);
    if (!v) return;
    v.used = true; v.key = key;
    v.a.position.copy(pos); v.a.updateMatrixWorld();
    if (!v.a.isPlaying) { v.a.setBuffer(A.SND.saw); v.a.play(); }
    v.a.setPlaybackRate(0.55 + 1.25 * rev - 0.42 * load * rev + 0.02 * Math.sin(performance.now() / 90));
    v.a.setVolume(0.28 + 0.5 * rev + 0.2 * load);
  }
  function hush() { for (const v of voices) { if (!v.used && v.key) { if (v.a.isPlaying) v.a.stop(); v.key = null; } v.used = false; } }

  // the chain, the shaking, the cord: how it looks this frame
  function look(mesh, rev, dt, started) {
    const S = mesh.userData.saw;
    if (!S) return;
    S.U.jPhase.value = (S.U.jPhase.value + dt * SAW.chain * rev) % kit.length;
    if (!started) return;
    const k = 0.0007 + 0.0011 * rev;
    mesh.position.x += (Math.random() - 0.5) * k; mesh.position.y += (Math.random() - 0.5) * k; mesh.position.z += (Math.random() - 0.5) * k;
  }
  // both hands on it: turned so that the front handle lies where the other hand is. q: its turn from the one hand
  // alone; at: its place, other: the other hand (both in the same space as q)
  const steer = (q, at, other) => { _v.copy(HANDLE).normalize().applyQuaternion(q); _v2.subVectors(other, at).normalize(); return q.premultiply(_q.setFromUnitVectors(_v, _v2)); };
  const within = (at, other) => { const d = at.distanceTo(other); return d > LEN - SAW.far * 0.6 && d < LEN + SAW.far * 0.6; };

  // ---------- the other hand: on the handle, or on the cord ----------
  function onGrab(h) {
    const H = A.hands[A.handSide(h) === 'L' ? 'R' : 'L'];
    if (H?.kind !== 'jawsaw' || H.h === h || H.other) return false;
    H.mesh.updateWorldMatrix(true, false);
    const dc = _a.copy(CORD).applyMatrix4(H.mesh.matrixWorld).distanceTo(h.pos), dh = _b.copy(HANDLE).applyMatrix4(H.mesh.matrixWorld).distanceTo(h.pos);
    if (dc < SAW.near && !H.running && (dc < dh || dh > SAW.near)) H.other = { h, on: 'cord' };
    else if (dh < SAW.near * 1.2) H.other = { h, on: 'handle' };
    else return false;
    G.pulse(h, 0.6, 50);
    return true;
  }
  function onRelease(h) { for (const S of ['L', 'R']) { const H = A.hands[S]; if (H?.other?.h === h) { H.other = null; return true; } } return false; }
  const helps = (h) => A.hands.L?.other?.h === h || A.hands.R?.other?.h === h;
  // after arms.js laid it in your fist: the other hand turns it
  function place(H) {
    const O = H.other;
    if (!O) return;
    if (!O.h.source) { H.other = null; return; }
    if (O.on !== 'handle') return;
    H.h.grip.updateWorldMatrix(true, false);
    _w.copy(O.h.pos);
    H.h.grip.worldToLocal(_w);
    if (!within(H.mesh.position, _w)) { H.other = null; return; }
    steer(H.mesh.quaternion, H.mesh.position, _w);
  }
  function start(H) {
    H.running = true; H.rev = 0.7;
    H.mesh.updateWorldMatrix(true, false);
    _a.set(0, 0.17, -0.14).applyMatrix4(H.mesh.matrixWorld);
    W.flash(_a, _v.set(0, 1, 0.3).transformDirection(H.mesh.matrixWorld), 0.16);
    W.spray(_a, _v, 0x2c2826, 6, 1.1);
    sound('sawstart', H.h.pos, 1.1, 1, 3);
    G.pulse(H.h, 1, 200);
  }
  function cord(H, dt) {
    const S = H.mesh.userData.saw, O = H.other;
    if (!S) return;
    const rest = kit.hang;
    if (O?.on === 'cord') {
      _w.copy(O.h.pos).applyMatrix4(_m.copy(H.mesh.matrixWorld).invert()).sub(CORD).clampLength(0, SAW.reach);
      S.cord.position.copy(rest).add(_w);
      const out = _w.length();
      if (Math.floor(out / 0.035) !== Math.floor((H.out ?? 0) / 0.035)) G.pulse(O.h, 0.35, 15);
      H.out = out;
      if (out > SAW.pull && !H.running) { start(H); G.pulse(O.h, 1, 120); }
    } else if (H.out) { S.cord.position.lerp(rest, Math.min(1, dt * 14)); if ((H.out = S.cord.position.distanceTo(rest)) < 0.004) { H.out = 0; S.cord.position.copy(rest); } }
    S.rope.visible = H.out > 0.01;
    if (S.rope.visible) { _v.subVectors(S.cord.position, rest); S.rope.scale.z = _v.length(); S.rope.quaternion.setFromUnitVectors(_v2.set(0, 0, 1), _v.normalize()); }
  }

  // ---------- this frame, in your hand ----------
  function step(H, dt) {
    const h = H.h, sp = A.SPEC, v = h.source.gamepad?.buttons?.[0]?.value ?? 0, live = X.live();
    H.rev ??= 0; H.load ??= 0;
    H.mesh.updateWorldMatrix(true, false);
    cord(H, dt);
    if (!H.running) {   // held on the trigger it coughs, then catches
      if (v > 0.5) { if (!H.warm) { sound('sawstart', h.pos, 0.7, 1.15, 2.5); H.warm = 0; } H.warm += dt; G.pulse(h, 0.4, 20); if (H.warm > SAW.warm) start(H); } else H.warm = 0;
      if (!H.told) { H.told = true; X.say('THE JAWSAW', 'PULL ITS CORD, OR HOLD THE TRIGGER', 3, '#ffd070'); }
      H.on = false;
      return;
    }
    const go = v > 0.3 && live ? 1 : 0;
    H.rev = go > H.rev ? Math.min(go, H.rev + dt * SAW.spin) : Math.max(go, H.rev - dt * SAW.slow);
    H.on = H.rev > 0.5;
    let load = 0;
    if (H.on) load = bite(H, sp, dt);
    H.load += (load - H.load) * Math.min(1, dt * 12);
    _a.set(0, 0.05, -0.2).applyMatrix4(H.mesh.matrixWorld);
    hum(H.S, _a, H.rev, H.load);
    look(H.mesh, Math.max(0.1, H.rev * (1 - 0.35 * H.load)), dt, true);
    if ((H.buzz = (H.buzz ?? 0) - dt) <= 0) { H.buzz = 0.05; for (const g of [h, H.other?.h]) if (g) G.pulse(g, 0.07 + 0.2 * H.rev + 0.6 * H.load, 45); }
  }
  // what the teeth are in: bodies, apes, straw, walls. Returns how hard it has to work (0..1)
  function bite(H, sp, dt) {
    const M = H.mesh.matrixWorld, now = performance.now() / 1000, fast = H.other?.on === 'handle' ? 1.35 : 1;
    _a.fromArray(SAW.a).applyMatrix4(M); _b.fromArray(SAW.b).applyMatrix4(M);
    _u.set(0, 1, 0).transformDirection(M); _n.set(1, 0, 0).transformDirection(M);
    const push = (H.push ??= V()), was = (H.was ??= V().copy(_b));
    if (H.jumps !== G.HOOKS.jumps) { H.jumps = G.HOOKS.jumps; was.copy(_b); }   // (you turned with the stick: that is no push)
    push.lerp(_v.subVectors(_b, was).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 4), Math.min(1, dt * 20)); was.copy(_b);
    let load = 0;
    if (X.live()) load = X.flesh?.saw(H, SAW, _a, _b, _u, _n, push, dt * fast) ?? 0;
    H.ticks ??= new Map();
    const touch = (shapes) => { let best = null; for (const s of shapes) if (A.segSeg(_a, _b, s.a, s.b) - s.r < SAW.high * 0.8 && (!best || s.part === 'head')) best = s; return best; };
    const each = (key, shapes, hit) => {
      const s = touch(shapes);
      if (!s) return;
      load = 1;
      if (now - (H.ticks.get(key) ?? -9) < SAW.tick / fast) return;
      H.ticks.set(key, now);
      const at = new THREE.Line3(_a, _b).closestPointToPoint(_v2.addVectors(s.a, s.b).multiplyScalar(0.5), true, V());
      hit(s, at, sp.dmg * (s.part === 'head' ? 1.4 : s.part === 'body' ? 1 : 0.75), V().copy(_u).multiplyScalar(-1).addScaledVector(push, 0.3).normalize());
    };
    for (const y of X.dummies()) each(y, y.shapes, (s, at, n, dir) => { y.hit(n); W.spray(at, _v.copy(dir).negate(), 0xc8a452, 8); });
    if (X.live()) for (const nr of X.foes()) each(nr, A.shapesOf(nr), (s, at, n, dir) => {
      if (!A.clear(G.camera.getWorldPosition(_eye), at)) return;
      const fine = (v) => [v.x, v.y, v.z].map((c) => Math.round(c * 100) / 100), into = V().subVectors(s.a, s.b).multiplyScalar(-0.5).add(s.a).sub(at).setY(0).normalize();
      // every third bite leaves a gash: where from their head, how the bar lay, which way in, how hard (arms.js, scar)
      const c = (H.bites = (H.bites ?? 0) + 1) % 3 === 1 ? [V().subVectors(at, A.headOf(nr)).toArray().map((x) => Math.round(x * 1000) / 1000), fine(_w.subVectors(_b, _a).normalize()), fine(into), 90] : undefined;
      A.bleed(at, dir, n * 2, c ? A.scar(nr, 'jawsaw', at, dir, c, true) : false); G.emitBlood(at, _v.copy(_u).addScaledVector(_w.subVectors(_a, _b).normalize(), 0.7).normalize(), 16, 3, 0.7);
      sound('grind', at, 0.8, 0.8, 3); G.playSound('slice', at, 0.5); A.mark(H.h, s.part === 'head');
      X.send({ k: 'hit', v: nr, n: Math.round(n), p: s.part, w: A.code('jawsaw'), d: fine(dir), a: fine(at), c });
    });
    // the nose or the teeth on a wall: sparks
    _w.subVectors(_b, _a); const len = _w.length(); _w.divideScalar(len);
    const t = A.rayWorld(_a, _w, len + SAW.high + 0.04), nose = t < len + SAW.high + 0.04;   // (it stops with its teeth on the wall: arms.js keepOut)
    const flat = !nose && H.met && _v2.subVectors(H.metAt, _a).dot(_w) > 0.05;                 // (or lies along it)
    if (nose || flat) {
      load = Math.max(load, 0.5);
      if (now - (H.sparkT ?? 0) > 0.07) { H.sparkT = now; if (nose) _v.copy(_a).addScaledVector(_w, t); else _v.copy(H.metAt); W.spray(_v, _v2.copy(nose ? A.hitN : H.metN).addScaledVector(_u, 0.8).normalize(), 0xffc060, 4, 3.6); if (Math.random() < 0.5) sound('grind', _v, 0.35, 1.7, 2); }
    }
    return load;
  }

  // ---------- one in another ape's hand, laid there by arms.js. t: { mesh, ... } of that hand, other: their free hand or null ----------
  function theirs(t, key, other, on, dt) {
    if (other) { const near = t.two ? within(t.mesh.position, other) : _v.copy(HANDLE).applyQuaternion(t.mesh.quaternion).add(t.mesh.position).distanceTo(other) < SAW.near * 0.8; if ((t.two = near)) steer(t.mesh.quaternion, t.mesh.position, other); } else t.two = false;
    t.rev = on ? Math.min(1, (t.rev ?? 0) + dt * SAW.spin) : Math.max(0, (t.rev ?? 0) - dt * SAW.slow);
    if (on) t.ran = true;
    if (!t.ran) return;
    hum(key, _a.set(0, 0.05, -0.2).applyQuaternion(t.mesh.quaternion).add(t.mesh.position), t.rev, 0);
    look(t.mesh, Math.max(0.1, t.rev), dt, true);
  }
  return { onGrab, onRelease, helps, place, step, theirs, hush, voices };
}
