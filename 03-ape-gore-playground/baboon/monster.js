// The baboon: Shady's monster model (assets/baboon.glb, made with Tripo; textures shrunk for Quest) posed
// procedurally every frame. The model has a skeleton but no animations, and its legs are rigid (only the
// thighs carry weight), so everything here is code:
//   - the body stands on the ground under the head (a player) or where the AI walks, and leans at the waist
//   - the head turns to the player's headset or to what the AI looks at
//   - the arms reach their targets by two-bone IK: a player's controllers, or for the AI the hand plants of
//     its gait: it hauls itself along on its hands, limping (limp.js: strides, posture, head, twitches)
//   - the legs swing from the hips to their foot plants
//   - idle: it breathes, chest and shoulders heaving, hands on the ground
// The other monsters (monsters.js) are posed by the same code with a body of their own: other sizes and gaits,
// no legs, a tail that trails along the ground, a jaw.
// Every hand plant and footstep calls onPlant, which the game turns into blood prints and (quiet) steps.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { MONSTERS } from './monsters.js';
import { createLimp, loopCurve, WALK, RUN } from './limp.js';
import { smoother, farOf, skinShader, bloodSkin, bloodPlan, CLEAN, CLOSE } from './skin.js';

export const BABOON_SCALE = 4;                    // model units -> metres: about 1.6 m tall, 2.3x an ape
export const BABOON_EYE_HEIGHT = 0.273 * BABOON_SCALE;        // m, eyes above the feet when it stands in its rest crouch
const BABOON_EYES = new THREE.Vector3(0.002, 0.273, 0.15);   // model units (between L_Eye and R_Eye, a little in front)
const BABOON_WAIST = new THREE.Vector3(0.002, 0.12, -0.075);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
// where hands and feet rest on the ground (model units, the body faces +z)
const BABOON_HOME = { L: V(0.19, 0, 0.2), R: V(-0.19, 0, 0.2), l: V(0.09, 0, -0.05), r: V(-0.09, 0, -0.05) };
// the legs are rigid from the hip: this is the point of each that stands on the ground
const FOOT = { l: V(0.09, 0.0, -0.03), r: V(-0.09, 0.0, -0.03) };
// Bonegrin's hands are smaller and thinner than the model's (Shady, Dec 14: "make bonegrins hands a bit smaller
// and thinner so when the player is bone grin you can easily grab a player hands and cut it cuz big hands
// cause you to rip the whole body"): palm and fingers HAND_LEN as long, HAND_W as wide and thick. The model's
// hand reached 75 cm from wrist to claw tip, as big as an ape's whole body.
export const HAND_LEN = 0.6, HAND_W = 0.5;
// The wrists (Shady, Dec 16: "why are bonegrins wrists like very thin like he is suffering from starvation"):
// the hand shrink above also halved the wrist, whose skin moves with the hand bone, and the model's own arm
// already pinched in just before the wrist. Now the arm tapers smoothly from WRIST.from (m along the forearm
// from the wrist joint, game size) to WRIST.to (m into the palm), from the forearm's thickness there to the
// shrunk palm's: the narrowest it gets on the way is the palm.
export const WRIST = { from: -0.36, to: 0.3 };
const HEAD_MIN = 0.52;   // m: the head joint's lowest height (its open jaw hangs about 0.45 m below it)
// The leap onto high ground (Shady: "add a jumping animation to bonegrin"), in three parts (in.jump
// {phase, k 0..1}): 'pre' it crouches low over its planted hands, head down, gathering itself; 'air' it
// springs nose up with its arms swinging forward and up and its legs kicked back, then tucks its legs
// under it and reaches down with its claws for the landing, nose down; 'land' it lands on its knuckles,
// the body sinks into the landing and comes back up. Heights in m, angles in rad (+ nose down, + lean).
const JUMP = {
  crouch: 0.16, crouchLean: 0.3,
  pitch: [[0, -0.45], [0.35, -0.2], [0.75, 0.15], [1, 0.3]],   // over the flight
  lean: [[0, 0.05], [0.5, 0.3], [1, 0.55]],
  squash: 0.18, landLean: 0.2,
};
// Your own arms as Bonegrin (Shady, Dec 23: "fix bonegrin hands when you eat the fruit too short"). His shoulders sit
// 0.9 m behind his eyes, so an outstretched controller was half a metre further than his hands could get: they stopped
// short and folded back on the wrist. A player's arm now grows as long as it must be to reach (up to ARM.most times;
// thinner as it does), its elbow lies where your own forearm comes from, and the turn of the wrist is shared out
// along the forearm (ARM.twist: elbow, middle, wrist end) instead of wringing the skin at the wrist.
// Through his own eyes (own) the arms are thinner still and come from lower and further forward (m), as yours do:
// else the forearms hide the hands.
const ARM = { bend: 0.965, most: 1.75, thin: 0.5, follow: 0.9, twist: [0.25, 0.33, 0.27], own: { thin: 0.62, down: 0.34, fwd: 0.3 } };
const ramp = (keys, k) => {   // piecewise smooth through (k, value) keys, k 0..1
  if (k <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (k <= keys[i][0]) { const [a, va] = keys[i - 1], [b, vb] = keys[i], u = (k - a) / (b - a); return va + (vb - va) * u * u * (3 - 2 * u); }
  return keys[keys.length - 1][1];
};
// ...and one with sound limbs: up over the first 30 %, held, back down over the last 25 %
const rise = (k) => THREE.MathUtils.smoothstep(k, 0, 0.3) * (1 - THREE.MathUtils.smoothstep(k, 0.75, 1));
// the roar on spotting you: wrenched up in three jerks over the first 36 %, held, back down on its hands over the last 25 %
const wrench = (k) => { const j = Math.min(3, k / 0.12), a = (Math.floor(j) + THREE.MathUtils.smoothstep(j % 1, 0, 0.6)) / 3, b = THREE.MathUtils.smoothstep(k, 0.75, 1); return a * (1 - b); };
// envMap: reflections (index.html's night room) for a glossier, wet-looking skin (Shady: "make the monster
// look a bit more glossy")
const kits = new Map();   // (each loaded once: the Bonegrin maps, the store, the Arena and the playground share them)
export function loadMonsterKit(monster, envMap = null) {
  if (!kits.has(monster.id)) kits.set(monster.id, loadKit(monster, envMap).catch((e) => { kits.delete(monster.id); throw e; }));
  return kits.get(monster.id);
}
export const loadBaboonKit = (url, envMap = null) => loadMonsterKit(MONSTERS[0], envMap);
async function loadKit(monster, envMap) {
  const { url } = monster, look = { rough: 0.36, metal: 0.05, normal: 1.25, env: 0.75, ...monster.body.look };
  const gltf = await new GLTFLoader().loadAsync(url);
  const skins = [];
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;   // skinned: its bounds don't follow the bones
    o.material.side = THREE.FrontSide;
    o.material.roughness = look.rough;
    o.material.metalness = look.metal;
    if (envMap) { o.material.envMap = envMap; o.material.envMapIntensity = look.env; }
    if (o.material.normalMap) o.material.normalScale.setScalar(look.normal);
    if (o.isSkinnedMesh) { if (!monster.nr) thickenWrists(o); markHead(o, monster); skins.push(o); }
  });
  for (const o of skins) {
    if (monster.body.smooth) o.geometry = await smoother(o.geometry);
    bloodPlan(bloodSkin(o, monster.body.scale ?? BABOON_SCALE));   // (kept for when he is first seen)
  }
  return { scene: gltf.scene, monster };
}

// You are Bonegrin: his head must not hang in front of your eyes, but the mirror still shows it. aHead: how much
// each point belongs to the head; seen from inside it (closer than HEAD_NEAR to the neck joint), those points fold
// up into the neck. Only on your own (uOwn): an ape he bites keeps seeing the teeth.
const HEAD_NEAR = 0.95;
function markHead(mesh, monster) {
  const bones = mesh.skeleton.bones, g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const head = bones.findIndex((b) => b.name === 'Head'), mine = new Set();
  bones.forEach((b, i) => { for (let o = b; o; o = o.parent) if (o === bones[head]) { mine.add(i); break; } });
  const w = new Float32Array(si.count);
  for (let i = 0; i < w.length; i++) for (let k = 0; k < 4; k++) if (mine.has(si.getComponent(i, k))) w[i] += sw.getComponent(i, k);
  g.setAttribute('aHead', new THREE.BufferAttribute(w, 1));
  const at = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().copy(mesh.skeleton.boneInverses[head]).invert());
  mesh.material.userData.head = { bone: head, at, near: monster.body.head ?? HEAD_NEAR, id: monster.id, fine: monster.body.fine ?? null };
}
function ownHead(mat, own) {
  const { bone, at, near, id, fine } = mat.userData.head;
  mat.onBeforeCompile = (s) => {
    s.uniforms.uOwn = own;
    skinShader(s, mat.userData.bloodMap, fine);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aHead;\nuniform float uOwn;')
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
	if ( uOwn > 0.5 && aHead > 0.0 ) {
		vec3 neck = ( bindMatrixInverse * ( getBoneMatrix( ${bone}.0 ) * vec4( ${at.x.toFixed(5)}, ${at.y.toFixed(5)}, ${at.z.toFixed(5)}, 1.0 ) ) ).xyz;
		if ( distance( ( modelMatrix * vec4( neck, 1.0 ) ).xyz, cameraPosition ) < ${near.toFixed(3)} ) transformed = mix( transformed, neck, min( 1.0, aHead ) * 0.98 );
	}`);
  };
  mat.customProgramCacheKey = () => id;   // (the bone and the neck are written into the shader: one for each monster)
}

// Moves the arm skin between WRIST.from and WRIST.to (in the model, once: every Bonegrin shares the geometry)
// out from the arm's middle line or in toward it. The middle line runs forearm joint -> wrist joint -> middle
// knuckle. How thick the arm ends up at each point along it is measured first (the hand shrink narrows a point
// by its weight on the hand and finger bones), then each point is scaled so that thickness follows the taper.
function thickenWrists(mesh) {
  const bones = mesh.skeleton.bones, inv = mesh.skeleton.boneInverses;
  const pos = mesh.geometry.attributes.position, si = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight;
  const at = (i) => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().copy(inv[i]).invert());   // a bone's bind position
  const idx = (n) => bones.findIndex((b) => b.name === n);
  const ss = (x) => x * x * (3 - 2 * x);
  const BIN = 0.02;   // m
  const p = new THREE.Vector3(), d = new THREE.Vector3(), c1 = new THREE.Vector3(), c2 = new THREE.Vector3();
  const S = BABOON_SCALE, back = mesh.bindMatrix.clone().invert();   // (not bindMatrixInverse: three keeps that one at the mesh's world)
  for (const s of ['L', 'R']) {
    const fo = at(idx(`${s}_Forearm`)), ha = at(idx(`${s}_Hand`)), mid = at(idx(`${s}_Mid1`));
    const hand = new Set(), arm = new Set();
    bones.forEach((b, i) => {
      if (!b.name.startsWith(`${s}_`)) return;
      const n = b.name.slice(2);
      if (n === 'Hand' || /^(Thumb|Index|Mid|Ring|Pinky)\d$/.test(n)) hand.add(i), arm.add(i);
      if (/^(Forearm|ForearmTwist0\d|ElbowShareBone)$/.test(n)) arm.add(i);
    });
    const a1 = new THREE.Vector3().subVectors(ha, fo), l1 = a1.length(); a1.divideScalar(l1);
    const a2 = new THREE.Vector3().subVectors(mid, ha), l2 = a2.length(); a2.divideScalar(l2);
    // each point of the forearm and hand: where along the arm (t, m), its middle-line point, its thickness after the shrink
    const pts = [];
    for (let i = 0; i < pos.count; i++) {
      let w = 0, wa = 0;
      for (let k = 0; k < 4; k++) { const j = si.getComponent(i, k), x = sw.getComponent(i, k); if (hand.has(j)) w += x; if (arm.has(j)) wa += x; }
      if (wa < 0.5) continue;
      p.fromBufferAttribute(pos, i).applyMatrix4(mesh.bindMatrix);
      const u1 = THREE.MathUtils.clamp(d.subVectors(p, fo).dot(a1), 0, l1), u2 = THREE.MathUtils.clamp(d.subVectors(p, ha).dot(a2), 0, l2);
      c1.copy(fo).addScaledVector(a1, u1); c2.copy(ha).addScaledVector(a2, u2);
      const on1 = p.distanceToSquared(c1) < p.distanceToSquared(c2), c = (on1 ? c1 : c2).clone();
      const t = (on1 ? u1 - l1 : u2) * S;
      if (t < WRIST.from - 2 * BIN || t > WRIST.to + 2 * BIN) continue;
      pts.push({ i, t, c, r: p.distanceTo(c) * (1 - w * (1 - HAND_W)) });
    }
    // the arm's thickness along it (80th percentile of each bin, then smoothed over 3 bins)
    const nb = Math.ceil((WRIST.to - WRIST.from) / BIN) + 5, b0 = WRIST.from - 2 * BIN;
    const bins = Array.from({ length: nb }, () => []);
    for (const q of pts) bins[THREE.MathUtils.clamp(Math.floor((q.t - b0) / BIN), 0, nb - 1)].push(q.r);
    const raw = bins.map((r) => (r.length ? r.sort((a, b) => a - b)[Math.floor(r.length * 0.8)] : null));
    const prof = raw.map((_, k) => { const v = [raw[k - 1], raw[k], raw[k + 1]].filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b) / v.length : null; });
    const thick = (t) => {   // between bin middles
      const x = (t - b0) / BIN - 0.5, k = THREE.MathUtils.clamp(Math.floor(x), 0, nb - 2), u = THREE.MathUtils.clamp(x - k, 0, 1);
      const A = prof[k] ?? prof[k + 1], B = prof[k + 1] ?? prof[k];
      return A == null ? null : A + (B - A) * u;
    };
    const r0 = thick(WRIST.from), r1 = thick(WRIST.to);
    for (const q of pts) {
      if (q.t <= WRIST.from || q.t >= WRIST.to) continue;
      const now = thick(q.t);
      if (!now || r0 == null || r1 == null) continue;
      const want = r0 + (r1 - r0) * ss((q.t - WRIST.from) / (WRIST.to - WRIST.from));
      const f = THREE.MathUtils.clamp(want / now, 0.7, 2.5);
      p.fromBufferAttribute(pos, q.i).applyMatrix4(mesh.bindMatrix).sub(q.c).multiplyScalar(f).add(q.c).applyMatrix4(back);
      pos.setXYZ(q.i, p.x, p.y, p.z);
    }
  }
  pos.needsUpdate = true;
}

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _qi = new THREE.Quaternion(), _e = new THREE.Euler();

export const TAIL_STRIKE = 0.16;   // s from the raised tail to its tip hitting (whip.js)
export function createBaboon(kit, opts = {}) {
  const K = kit.monster.body;   // (what a monster doesn't say is Bonegrin's)
  const S = K.scale ?? BABOON_SCALE, EYES = K.eyes ?? BABOON_EYES, WAIST = K.waist ?? BABOON_WAIST, HOME = K.home ?? BABOON_HOME, GALLOP = K.gallop ?? null;   // (GALLOP: its own way of running, on sound limbs; without one it limps like Bonegrin, limp.js)
  const HL = K.hand?.len ?? HAND_LEN, HW = K.hand?.wide ?? HAND_W, WRIST_UP = K.hand?.up ?? 0.085 * HAND_LEN;   // model units: wrist height above a planted hand (the claws reach down to the ground)
  const LEGS = K.legs !== false, ALL = LEGS ? ['L', 'R', 'l', 'r'] : ['L', 'R'], PAIRS = LEGS ? [['L', 'r'], ['R', 'l']] : [['L'], ['R']];
  const REACH = BABOON_SCALE;   // arm gestures are in Bonegrin's model units: the same metres for every monster
  const rearOf = GALLOP ? rise : wrench;
  const model = SkeletonUtils.clone(kit.scene);
  const root = new THREE.Group();          // on the ground under the body; turns about y only
  const body = new THREE.Group();          // the model frame: scale only
  body.scale.setScalar(S);
  root.add(body);
  body.add(model);
  root.updateMatrixWorld(true);
  const nodes = {}, own = { value: 0 }, skins = [], picks = [];
  model.traverse((o) => {
    if (o.name) nodes[o.name] = o;
    if (o.isSkinnedMesh && o.material.userData.head) { const h = o.material.userData.head; o.material = o.material.clone(); o.material.userData = { head: h, bloodMap: { value: CLEAN } }; ownHead(o.material, own); skins.push(o); }
  });
  // from close up the smooth one is drawn, from further off the one with a quarter of the triangles (skin.js)
  const _cam = new THREE.Vector3(), _mid = new THREE.Vector3();
  for (const o of skins) {
    const near = o.geometry, far = farOf(near);
    if (!far) continue;
    let from = Infinity, close = true;   // (from: the nearest eye or mirror that drew it since last time)
    o.onBeforeRender = (r, sc, cam) => { from = Math.min(from, _cam.setFromMatrixPosition(cam.matrixWorld).distanceTo(_mid.setFromMatrixPosition(o.skeleton.bones[0].matrixWorld))); };
    picks.push(() => {
      if (from < Infinity) close = from < (close ? CLOSE + 0.8 : CLOSE);
      from = Infinity;
      o.geometry = close ? near : far;
    });
  }
  const B = (n) => nodes[n];
  // rest pose, in the model frame (body local)
  const rest = new Map();
  const bodyQi = new THREE.Quaternion();
  for (const o of Object.values(nodes)) {
    const p = body.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
    const q = bodyQi.clone().multiply(o.getWorldQuaternion(new THREE.Quaternion()));
    rest.set(o, { p, q, l: o.quaternion.clone(), lp: o.position.clone() });
  }
  const R = (o) => rest.get(o);

  // ---------- helpers: orientation in the model frame (each keeps its own scratch objects) ----------
  const _bq = new THREE.Quaternion(), _wq = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _dq = new THREE.Quaternion();
  const _aq = new THREE.Quaternion(), _aq2 = new THREE.Quaternion(), _av = new THREE.Vector3(), _av2 = new THREE.Vector3();
  function modelQ(o, out) {
    o.updateWorldMatrix(true, false);
    body.getWorldQuaternion(_bq).invert();
    return out.copy(_bq).multiply(o.getWorldQuaternion(_wq));
  }
  function modelP(o, out) {
    o.updateWorldMatrix(true, false);
    return body.worldToLocal(o.getWorldPosition(out));
  }
  // set a bone's orientation in the model frame
  function setModelQ(o, qm) {
    modelQ(o.parent, _pq).invert();
    o.quaternion.copy(_pq).multiply(qm);
    o.updateWorldMatrix(false, true);
  }
  // turn a bone by dq (model axes) from its rest pose, relative to its parent (forward kinematics)
  function setDelta(o, dq) {
    const r = R(o);
    o.quaternion.copy(r.l).multiply(_dq.copy(r.q).invert().multiply(dq).multiply(r.q));
  }
  // swing bone o so that its rest direction toward point `toward` (model rest positions) points along dir
  function aim(o, towardRest, dir) {
    const r = R(o);
    modelQ(o.parent, _aq).multiply(r.l);   // how it sits now with its rest local rotation
    _av.copy(towardRest).sub(r.p).applyQuaternion(_aq2.copy(r.q).invert()).applyQuaternion(_aq).normalize();
    _aq2.setFromUnitVectors(_av, _av2.copy(dir).normalize());
    setModelQ(o, _aq2.multiply(_aq));
  }

  // ---------- the arms: two-bone IK ----------
  const arms = {};
  for (const s of ['L', 'R']) {
    const up = B(`${s}_Upperarm`), fo = B(`${s}_Forearm`), ha = B(`${s}_Hand`), mid = B(`${s}_Mid1`), cl = B(`${s}_Clavicle`);
    arms[s] = { s, sign: s === 'L' ? 1 : -1, up, fo, ha, mid, cl, a: R(fo).p.distanceTo(R(up).p), b: R(ha).p.distanceTo(R(fo).p),
      doing: '', off: new THREE.Vector3(), last: new THREE.Vector3() };   // what the AI's hand is at, and the way it still has to go to it
  }
  // A player's baboon hand follows the controller like the ape's: the wrist turns with it and the fingers
  // curl with its buttons. Each hand's rest frame in WebXR grip-space terms (+Y back along the forearm,
  // -Z toward the thumb, X = Y x Z), from where its middle finger and thumb point in the rest pose.
  const _long = new THREE.Vector3();
  function setLength(A, k, wide = 1) {   // k times as long, wide: as thick (on top of thinning as it stretches)
    if (k === A.k && wide === A.wide) return;
    A.k = k; A.wide = wide;
    const w = wide * k ** -ARM.thin;
    for (const { ax: d, on, off } of [A.su, A.sf]) for (const [m, l, c] of [[on, k, w], [off, 1 / k, 1 / w]]) { const e = l - c; m.set(c + e * d.x * d.x, e * d.x * d.y, e * d.x * d.z, 0, e * d.y * d.x, c + e * d.y * d.y, e * d.y * d.z, 0, e * d.z * d.x, e * d.z * d.y, c + e * d.z * d.z, 0, 0, 0, 0, 1); }
    A.up.updateWorldMatrix(false, true);
  }
  const FINGERS = { Thumb: ['thumb', [0.5, 0.6, 0.5]], Index: ['index', [1.1, 1.3, 0.9]], Mid: ['big', [1.1, 1.3, 0.9]], Ring: ['big', [1.1, 1.3, 0.9]], Pinky: ['big', [1.1, 1.3, 0.9]] };
  for (const s of ['L', 'R']) {
    const A = arms[s], hp = R(A.ha).p;
    const f = R(A.mid).p.clone().sub(hp).normalize();
    const th = R(B(`${s}_Thumb3`)).p.clone().sub(hp);
    th.addScaledVector(f, -th.dot(f)).normalize();
    const Y = f.clone().negate(), Z = th.clone().negate(), X = new THREE.Vector3().crossVectors(Y, Z);
    A.restFrameQi = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)).invert();
    A.palmLen = R(A.mid).p.distanceTo(hp) * HL;
    A.along = R(A.ha).p.clone().sub(R(A.fo).p).normalize();
    A.twists = [B(`${s}_ForearmTwist01`), B(`${s}_ForearmTwist02`)].filter(Boolean);
    A.tw = 0; A.k = 1; A.wide = 1;
    // longer arms (ARM): each of the two bones is stretched along itself and thinned across; its child takes that
    // stretch off again, so only its place moves
    const stretch = (o, next) => { const ax = R(next).p.clone().sub(R(o).p).normalize().applyQuaternion(R(o).q.clone().invert()); return { ax, on: new THREE.Matrix4(), off: new THREE.Matrix4() }; };
    A.su = stretch(A.up, A.fo); A.sf = stretch(A.fo, A.ha);
    const longer = (o, mine, from) => {
      o.updateMatrix = function () {
        this.matrix.compose(this.position, this.quaternion, this.scale);
        if (A.k !== 1 || A.wide !== 1) {
          if (from) { _long.copy(this.position).applyMatrix4(from.on); this.matrix.setPosition(_long).premultiply(from.off); }
          if (mine) this.matrix.multiply(mine.on);
        }
        this.matrixWorldNeedsUpdate = true;
      };
    };
    longer(A.up, A.su, null); longer(A.fo, A.sf, A.su); longer(A.ha, null, A.sf);
    // smaller and thinner (HAND_LEN, HAND_W): a stretch along the hand's length and across it, in the hand
    // bone's own frame (its axes don't line up with the hand), applied after its position and turn every time
    // three.js rebuilds its matrix. The fingers are its children, so they shrink with it.
    const d = f.clone().applyQuaternion(R(A.ha).q.clone().invert()).normalize();
    const k = HL - HW, shape = new THREE.Matrix4().set(
      HW + k * d.x * d.x, k * d.x * d.y, k * d.x * d.z, 0,
      k * d.y * d.x, HW + k * d.y * d.y, k * d.y * d.z, 0,
      k * d.z * d.x, k * d.z * d.y, HW + k * d.z * d.z, 0,
      0, 0, 0, 1);
    const place = A.ha.updateMatrix;
    A.ha.updateMatrix = function () { place.call(this); this.matrix.multiply(shape); };
    A.ha.updateMatrix();
    const palmN = s === 'R' ? X.clone().negate() : X.clone();   // the back of a right hand is +X in grip space
    A.fingers = [];
    for (const [fn, [key, angs]] of Object.entries(FINGERS)) for (let i = 1; i <= 3; i++) {
      const o = B(`${s}_${fn}${i}`);
      if (!o) continue;
      const nx = B(`${s}_${fn}${i + 1}`), pv = B(`${s}_${fn}${i - 1}`) ?? A.ha;
      const dir = nx ? R(nx).p.clone().sub(R(o).p) : R(o).p.clone().sub(R(pv).p);
      const ax = new THREE.Vector3().crossVectors(dir.normalize(), palmN).normalize();   // turning +angle about it curls toward the palm
      A.fingers.push({ o, ax: ax.applyQuaternion(R(o).q.clone().invert()), ang: angs[i - 1], key });
    }
  }
  const _fq = new THREE.Quaternion(), _wr = new THREE.Quaternion(), _hm = new THREE.Quaternion(), _gy = new THREE.Vector3();
  function poseFingers(A, curl) {
    for (const F of A.fingers) {
      F.o.quaternion.copy(R(F.o).l);
      const c = curl?.[F.key] ?? 0;
      if (c) F.o.quaternion.multiply(_fq.setFromAxisAngle(F.ax, F.ang * c));
    }
  }
  const _sh = new THREE.Vector3(), _el = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3(), _pole = new THREE.Vector3();
  // target and handDir in the model frame; pole: which way the elbow points; handQm: the controller's
  // rotation in the model frame (the hand then turns with it instead of pointing along handDir)
  function poseArm(A, target, handDir, pole, handQm) {
    setLength(A, 1);   // (solved with the arm as it is: a stretched bone has no clean turn to read)
    for (const o of A.twists) o.quaternion.copy(R(o).l);
    A.up.position.copy(R(A.up).lp);
    if (handQm && firstPerson) {
      A.up.position.add(_gy.set(0, -ARM.own.down / S, ARM.own.fwd / S).applyQuaternion(modelQ(A.cl, _fq).invert()));
      A.up.updateWorldMatrix(false, true);
    }
    modelP(A.up, _sh);
    _d.subVectors(target, _sh);
    let dist = _d.length();
    const k = handQm ? THREE.MathUtils.clamp(dist / ((A.a + A.b) * ARM.bend), 1, ARM.most) : 1, a = A.a * k, b = A.b * k;
    const max = (a + b) * 0.999, min = Math.abs(a - b) + 1e-3;
    _d.divideScalar(Math.max(1e-6, dist));
    dist = Math.min(max, Math.max(min, dist));
    _t.copy(_sh).addScaledVector(_d, dist);
    const along = (a * a - b * b + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, a * a - along * along));
    _pole.copy(pole);
    if (handQm) _pole.normalize().addScaledVector(_gy.set(0, 1, 0).applyQuaternion(handQm), ARM.follow);
    _pole.addScaledVector(_d, -_pole.dot(_d)).normalize();
    _el.copy(_sh).addScaledVector(_d, along).addScaledVector(_pole, h);
    aim(A.up, R(A.fo).p, _v3.subVectors(_el, _sh));
    aim(A.fo, R(A.ha).p, _v3.subVectors(_t, _el));
    if (handQm) {
      _hm.copy(handQm).multiply(A.restFrameQi);   // how far the hand has turned from its rest (model frame)
      // of that, the roll about the forearm that the forearm hasn't made
      modelQ(A.fo, _fq).multiply(_wr.copy(R(A.fo).q).invert());
      _wr.copy(_fq).invert().multiply(_hm);
      let w = 2 * Math.atan2(_wr.x * A.along.x + _wr.y * A.along.y + _wr.z * A.along.z, _wr.w);
      w -= Math.PI * 2 * Math.round((w - A.tw) / (Math.PI * 2));   // (the nearest to where it was: no flip half way round)
      if (Math.abs(w) > 3.8) w -= Math.PI * 2 * Math.sign(w);
      A.tw = w;
      setModelQ(A.fo, _fq.multiply(_wr.setFromAxisAngle(A.along, w * ARM.twist[0])).multiply(R(A.fo).q));
      A.twists.forEach((o, i) => { setDelta(o, _wr.setFromAxisAngle(A.along, w * ARM.twist[i + 1])); });
      setModelQ(A.ha, _hm.multiply(R(A.ha).q));
    }
    else if (handDir) aim(A.ha, R(A.mid).p, handDir);
    setLength(A, k, handQm && firstPerson ? ARM.own.thin : 1);
  }

  // ---------- the legs: rigid, swung from the hip ----------
  const legs = LEGS ? { l: { th: B('L_Thigh'), foot: FOOT.l }, r: { th: B('R_Thigh'), foot: FOOT.r } } : null;
  function poseLeg(L, target, twist = 0) {   // twist: rad, the foot turned about the leg
    modelP(L.th, _sh);
    aim(L.th, L.foot, _v3.subVectors(target, _sh));
    if (twist) setModelQ(L.th, _rq.setFromAxisAngle(_v3.normalize(), twist).multiply(modelQ(L.th, _q)));
  }

  // ---------- gait: where hands and feet stand, and when they step ----------
  // world positions; a limb steps when its plant falls too far from home; groups step together
  const limbs = ALL.map((k) => ({ k, hand: k === 'L' || k === 'R', plant: null, cur: new THREE.Vector3(), sw: null }));
  const byK = Object.fromEntries(limbs.map((l) => [l.k, l]));
  const groundAt = opts.groundAt || ((x, z, y) => 0);
  const _home = new THREE.Vector3();
  function homeOf(l, vel, lead, fwd = 0, side = 0) {
    _home.copy(HOME[l.k]).multiplyScalar(S);
    _home.z += fwd;
    _home.x += side;
    _home.applyQuaternion(root.quaternion).add(root.position).addScaledVector(vel, lead);
    _home.y = groundAt(_home.x, _home.z, root.position.y + 0.8);
    return _home;
  }
  let gaitT = 0, curMode = 'ai';
  // a limb in the air moves along its arc; on landing it plants and calls onPlant
  function swingLimb(l, dt, speed, vel) {
    if (!l.sw) { l.cur.copy(l.plant); return; }
    l.sw.t = Math.min(1, l.sw.t + dt / l.sw.dur);
    // where it lands follows the body as it turns (a spot fixed at lift-off ends up behind it after a sharp
    // turn); going straight this is the same spot
    l.sw.to.copy(homeOf(l, vel, Math.max(0, l.sw.lead - l.sw.t * l.sw.dur), l.sw.fwd, l.sw.side));
    const k = l.sw.t, e = k * k * (3 - 2 * k);
    l.cur.lerpVectors(l.sw.from, l.sw.to, l.sw.reach ? 1 - (1 - e) ** 1.6 : e);   // a reaching claw gets out in front early
    l.cur.y += Math.sin(Math.PI * (l.sw.reach ? k ** 1.3 : k)) * l.sw.lift;   // and is highest late, coming down on its knuckles
    if (k >= 1) { l.plant.copy(l.sw.to); l.cur.copy(l.plant); l.sw = null; if (curMode === 'ai') limp?.landed(l.k); opts.onPlant?.(l.hand ? 'hand' : 'foot', l.plant, speed, l.k, curMode); }
  }
  function stepGait(dt, vel, gait) {
    gaitT += dt;
    const speed = Math.hypot(vel.x, vel.z);
    const dur = gait.dur, lead = gait.lead ?? dur * 1.5;
    for (const l of limbs) {
      if (!gait.use.includes(l.k)) { l.plant = null; l.sw = null; continue; }
      if (!l.plant) { l.plant = homeOf(l, vel, 0).clone(); l.cur.copy(l.plant); }
      swingLimb(l, dt, speed, vel);
    }
    // one group in the air at a time; the next to step is the one left furthest behind its spot. (It used to
    // be the first group that needed a step: the group that had just landed always needed one again at a
    // walk, so it stepped over and over and the other group's hand dragged behind the body, Shady's
    // "one of his hands glitch and go backward".)
    if (gait.groups.some((g) => g.some((k) => byK[k].sw))) return;
    let best = null, bestNeed = 0;
    for (const g of gait.groups) {
      let need = 0;
      for (const k of g) { const l = byK[k]; homeOf(l, vel, lead); need = Math.max(need, Math.hypot(l.plant.x - _home.x, l.plant.z - _home.z)); }
      if (need > bestNeed) { best = g; bestNeed = need; }
    }
    const trigger = Math.max(gait.min ?? 0.12, 0.45 * speed * dur);
    if (best && (bestNeed > trigger || (speed < 0.2 && bestNeed > 0.08 && (gaitT % 0.5) < dt))) {
      for (const k of best) {
        const l = byK[k];
        const ld = speed < 0.2 ? 0 : lead;
        l.sw = { from: l.plant.clone(), to: homeOf(l, vel, ld).clone(), lead: ld, fwd: 0, side: 0, t: 0, dur, lift: k === 'r' ? 0.02 : (l.hand ? gait.handLift : gait.footLift) ?? 0.15 };   // (its right leg is dead: it scrapes)
      }
    }
  }
  // a limping stride (WALK or RUN in limp.js): every limb lifts off when the stride clock passes its time, and
  // lands where its rest spot will be half way through its time on the ground, so the body passes over it
  function stepStride(dt, vel, table) {
    gaitT += dt;
    const speed = Math.hypot(vel.x, vel.z), st = limp.step(dt, speed, table);
    for (const l of limbs) {
      const g = table[l.k];
      if (!l.plant) { l.plant = homeOf(l, vel, 0).clone(); l.cur.copy(l.plant); }
      swingLimb(l, st.dt, speed, vel);
      if (l.sw || !st.up(l.k)) continue;
      const air = g.air * st.T, ld = air + (1 - g.air) * st.T * 0.5;
      l.sw = { from: l.plant.clone(), to: homeOf(l, vel, ld, g.fwd, g.side).clone(), lead: ld, fwd: g.fwd, side: g.side, t: 0, dur: air, lift: g.lift, reach: g.reach };
      if (g.drag) opts.onDrag?.(l.sw.from, l.sw.to, speed);
    }
  }
  // the gallop (GALLOP): every limb lifts off when the stride clock passes its time, and lands where its
  // rest spot will be half way through its time on the ground, so the body passes over it
  let stride = 0;
  function stepGallop(dt, vel) {
    gaitT += dt;
    const speed = Math.hypot(vel.x, vel.z);
    const f = THREE.MathUtils.clamp(speed / GALLOP.stride, GALLOP.fMin, GALLOP.fMax), T = 1 / f;
    const p0 = stride;
    stride += dt * f;
    const wrapped = stride >= 1;
    if (wrapped) stride -= 1;
    for (const l of limbs) {
      const g = GALLOP[l.k];
      if (!l.plant) { l.plant = homeOf(l, vel, 0).clone(); l.cur.copy(l.plant); }
      swingLimb(l, dt, speed, vel);
      if (l.sw) continue;
      const up = (g.land - g.air + 1) % 1;
      if (!(wrapped ? up >= p0 || up < stride : up >= p0 && up < stride)) continue;
      const air = g.air * T, ld = air + (1 - g.air) * T * 0.5, fwd = l.hand ? GALLOP.reach : 0;
      l.sw = { from: l.plant.clone(), to: homeOf(l, vel, ld, fwd).clone(), lead: ld, fwd, t: 0, dur: air, lift: g.lift, reach: l.hand };
    }
  }
  // hand and foot positions for a body that floats (a jumping player): under the hips
  function hangLimbs(vel) {
    for (const l of limbs) {
      l.sw = null;
      _home.copy(HOME[l.k]).multiplyScalar(S).applyQuaternion(root.quaternion).add(root.position).addScaledVector(vel, 0.05);
      _home.y = root.position.y - 0.05;
      l.cur.copy(_home);
      l.plant = null;
    }
  }

  // ---------- posing ----------
  let firstPerson = false, breathT = Math.random() * 10, lean = 0.2, gait = null, jumpTuck = 0;
  const limp = GALLOP ? null : createLimp(), pace = new THREE.Vector3();   // pace: its velocity without the lurches
  const _aim = { x: 0, y: 0 }, _swing = {}, _curl = {};
  let galOn = false, galK = 0, bob = 0;   // a sound one's gallop (GALLOP)
  const headNode = B('Head'), jawNode = K.jaw ? B('Jaw') : null, tail = K.tail ? createTail() : null;
  let sink = 0, jaw = 0;   // m its body drops toward the ground; how far its jaw hangs open
  function setFirstPerson(on) { firstPerson = on; own.value = on ? 1 : 0; }
  const RY_PI = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI);
  const _hq = new THREE.Quaternion(), _rq = new THREE.Quaternion(), _look = new THREE.Vector3(), _tm = new THREE.Vector3();
  const _poleL = V(1, -0.5, -0.9), _poleR = V(-1, -0.5, -0.9), _poleBad = V(-1, 0.25, -0.9), _handDown = V(0, -0.55, 0.8), _handBad = V(0.55, -0.65, 0.5), _handFwd = V(0, -0.35, 1);
  const _hd = new THREE.Vector3();
  const vel = new THREE.Vector3(), prevPos = new THREE.Vector3(), own_ = new THREE.Vector3();   // own_: a player's, smoothed
  const OWN_FAST = 14, OWN_STEP = 3;   // m/s: a player's jump to another place; the most its feet reach ahead for
  let hasPrev = false;

  // in.mode 'player': in.eye (world), in.headQ (world), in.hands {L, R} (world or null), in.yaw (radians),
  //                   in.handQ {L, R} (controller grip rotations, world), in.curls {L, R} ({index, big, thumb} 0..1)
  // in.mode 'ai':     root already placed (root.position, root.rotation.y); in.state: idle|walk|run|attack|feast|roar,
  //                   in.look (world point or null), in.attack {side, t 0..1, at (world)}; state jump: in the air;
  //                   roar: it has spotted you: rears up, claws up and out, in.roar 0..1;
  //                   jump: in.jump {phase 'pre'|'air'|'land', k 0..1} (see JUMP)
  function pose(inp, dt) {
    for (const pick of picks) pick();
    breathT += dt;
    curMode = inp.mode;
    if (hasPrev && dt > 0) vel.subVectors(root.position, prevPos).divideScalar(dt);
    // rest local rotations everywhere we pose, so nothing accumulates
    for (const n of ['BoneRoot', 'Waist', 'Spine01', 'Spine02', 'L_Clavicle', 'R_Clavicle', 'Head']) { const o = B(n); o.quaternion.copy(R(o).l); }
    B('BoneRoot').position.copy(R(B('BoneRoot')).lp);
    const breathe = Math.sin(breathT * 2.2);   // about one heavy breath every 3 s
    let state = inp.state || 'idle', speed = Math.hypot(vel.x, vel.z);

    if (inp.mode === 'player') {
      // stand on the ground under the headset, lean at the waist so the eyes reach the headset
      root.rotation.set(0, inp.yaw, 0);
      const g = groundAt(inp.eye.x, inp.eye.z, inp.eye.y);
      const vy = EYES.y - WAIST.y, vz = EYES.z - WAIST.z, Rr = Math.hypot(vy, vz), phi = Math.atan2(vz, vy);
      const eyeH = (inp.eye.y - g) / S;
      sink = K.sinkMax ? THREE.MathUtils.clamp((EYES.y - eyeH) * 0.6 * S, 0, K.sinkMax) : 0;   // you crouch: its body goes down with you
      const ht = eyeH - WAIST.y + sink / S;
      let th = Math.acos(THREE.MathUtils.clamp(ht / Rr, -1, 1)) - phi;
      th = THREE.MathUtils.clamp(th, -0.55, 1.05);
      const ey = Rr * Math.cos(th + phi), ez = Rr * Math.sin(th + phi);
      const lift = Math.max(0, ht - ey) * S;   // head higher than the body reaches: it's off the ground
      lean = th;
      _v.set(0, 0, WAIST.z + ez).multiplyScalar(S).applyQuaternion(root.quaternion);
      root.position.set(inp.eye.x - _v.x, g + lift, inp.eye.z - _v.z);
      // how fast you go (it is put there only now; the AI's was before): its legs step ahead, its tail trails. Faster
      // than you can run is a new spot, not a stride
      _look.set(0, 0, 0);
      if (hasPrev && dt > 0) _look.subVectors(root.position, prevPos).divideScalar(dt);
      if (_look.length() > OWN_FAST) _look.set(0, 0, 0);
      vel.copy(own_.lerp(_look, Math.min(1, dt * 12)));
      speed = Math.hypot(vel.x, vel.z);
      state = lift > 0.25 ? 'air' : speed > 0.4 ? 'walk' : 'idle';
    } else {
      const roarUp = state === 'roar' ? rearOf(inp.roar ?? 0) : 0;
      let target = state === 'run' ? 0.62 : state === 'walk' ? 0.32 : state === 'attack' ? 0.45 : state === 'feast' ? 0.8 : state === 'roar' ? 0.3 - 0.5 * roarUp : 0.22;
      if (K.lean) target = state === 'roar' ? K.lean.roar - 0.35 * roarUp : K.lean[state] ?? target;
      if (K.sink) sink += ((K.sink[state] ?? 0) - sink) * Math.min(1, dt * (state === 'roar' ? 9 : 5));
      if (state === 'jump') {
        const j = inp.jump ?? { phase: 'air', k: 0.5 }, c = j.k * j.k * (3 - 2 * j.k);
        target = j.phase === 'pre' ? 0.62 + JUMP.crouchLean * c : j.phase === 'air' ? ramp(JUMP.lean, j.k) : 0.62 + JUMP.landLean * Math.sin(Math.PI * j.k);
      }
      lean += (target - lean) * Math.min(1, dt * (state === 'roar' || state === 'jump' ? 14 : 6));
    }
    root.updateMatrixWorld(true);
    // on a stride while it gets anywhere (turning on the spot or standing, it steps when it has to); the charge
    // takes over from the walk once it is going fast, and lets go a little slower: no flicker
    const ai = inp.mode === 'ai', limps = ai && !!limp;
    pace.lerp(vel, Math.min(1, dt * 5));
    const going = Math.hypot(pace.x, pace.z);
    gait = !limps || (state !== 'walk' && state !== 'run' && state !== 'attack') || going < (gait ? 0.35 : 0.5) ? null
      : state === 'run' && going > (gait === RUN ? 1.9 : 2.4) ? RUN : WALK;
    // the leap: down into the crouch, nose up then down over the flight, sinking into the landing
    let jumpY = 0, jumpPitch = 0;
    if (ai && state === 'jump') {
      const j = inp.jump ?? { phase: 'air', k: 0.5 }, c = j.k * j.k * (3 - 2 * j.k);
      if (j.phase === 'pre') { jumpY = -JUMP.crouch * c; jumpPitch = 0.12 * c; }
      else if (j.phase === 'air') { jumpY = -JUMP.crouch * Math.max(0, 1 - j.k * 6) ** 2; jumpPitch = ramp(JUMP.pitch, j.k); }
      else { const d = Math.sin(Math.PI * Math.min(1, j.k * 1.4)) * (1 - 0.3 * j.k); jumpY = -JUMP.squash * d; jumpPitch = 0.3 * (1 - j.k) + 0.1 * d; }
    }
    // the gallop: bounds up over its arms, nose up, then long and low (the way it rolls and turns into the pull)
    galOn = !!GALLOP && ai && state === 'run' && (speed > 2.4 || (galOn && speed > 1.8));
    galK = GALLOP ? galK + ((galOn ? 1 : 0) - galK) * Math.min(1, dt * 6) : 0;
    const gallops = galK > 0.01, along = (keys) => (gallops && keys ? galK * loopCurve(keys, stride) : 0);
    bob += (along(GALLOP?.bob) - bob) * Math.min(1, dt * 30);
    // the head's aim, then the limp: how the body sinks, rolls and twists over its limbs
    if (limps) {
      if (inp.look) {
        _look.copy(inp.look); root.worldToLocal(_look);
        _look.sub(_tm.copy(EYES).multiplyScalar(S)).normalize();
        _aim.x = THREE.MathUtils.clamp(-Math.asin(_look.y), -0.7, 0.6);
        _aim.y = THREE.MathUtils.clamp(Math.atan2(_look.x, _look.z), -1.1, 1.1);
      }
      for (const s of ['L', 'R']) _swing[s] = !!byK[s].sw;
      limp.update(dt, { state, walking: !!gait, look: inp.look ? _aim : null, swing: _swing });
    }
    let dip = bob, roll = 0, twist = 0, pitch = jumpPitch;
    if (limps) {
      dip = limp.dip; roll = limp.roll; twist = limp.yaw; pitch += limp.pitch * 0.5;
      if (state === 'attack' && inp.attack) {   // it winds up and throws its whole back into the swipe
        const k = inp.attack.t, side = inp.attack.side === 'L' ? 1 : -1;
        twist += side * ramp([[0, 0], [0.4, 0.5], [0.65, -0.5], [1, 0]], k);
        roll -= side * ramp([[0, 0], [0.4, 0.25], [0.65, -0.2], [1, 0]], k);
      } else if (state === 'roar') {   // shaking all over at the top
        const up = rearOf(inp.roar ?? 0);
        roll += 0.12 * up + 0.03 * up * Math.sin(breathT * 67); twist += 0.04 * up * Math.sin(breathT * 59);
      } else if (state === 'feast') {   // head down in it, wrenching bits off
        const p = (breathT * 0.9) % 1, tug = ramp([[0, 0], [0.45, 0], [0.55, 1], [0.7, 0.75], [1, 0]], p);
        lean -= 0.3 * tug * Math.min(1, dt * 14); twist += 0.35 * tug * Math.sin(Math.floor(breathT * 0.9) * 2.4);
      }
    }
    const rootOff = _v.set(0, (dip + jumpY - sink - (LEGS && state === 'feast' ? 0.12 : 0)) / S, 0);
    if (!inp.skip?.includes('root')) {
      B('BoneRoot').position.copy(R(B('BoneRoot')).lp).add(rootOff.applyQuaternion(modelQ(B('BoneRoot').parent, _q).invert()));
      if (limps) setDelta(B('BoneRoot'), _q.setFromEuler(_e.set(pitch, twist * 0.5, roll * 0.4)));
      else if (gallops || jumpPitch) setDelta(B('BoneRoot'), _q.setFromEuler(_e.set(along(GALLOP?.pitch) + pitch, along(GALLOP?.yaw), along(GALLOP?.roll))));
    }
    const idleK = state === 'idle' || state === 'feast' ? 1 : 0.35;
    if (!inp.skip?.includes('spine')) {
      setDelta(B('Waist'), _q.setFromEuler(_e.set(lean + 0.04 * breathe * idleK + (limps ? limp.pitch * 0.5 : along(GALLOP?.arch)), twist * 0.25, roll * 0.4)));
      setDelta(B('Spine02'), _q.setFromEuler(_e.set(-0.05 * breathe * idleK, twist * 0.25, roll * 0.2)));
      for (const s of ['L', 'R']) {
        // a reaching arm brings its shoulder forward with it
        const sw = byK[s].sw, sign = s === 'L' ? 1 : -1, reach = (GALLOP ? galK : 1) * (sw?.reach ? Math.sin(Math.PI * sw.t) : 0) * 0.28;
        setDelta(B(`${s}_Clavicle`), _q.setFromEuler(_e.set(0, -sign * reach, sign * (0.06 * breathe * idleK + (limps ? limp.shrug(s) : 0)))));
      }
    }
    model.updateMatrixWorld(true);
    if (limps && !inp.skip?.includes('root')) {   // however low it sinks, its chin stays off the ground
      const low = HEAD_MIN - modelP(headNode, _v).y * S;
      if (low > 0) { B('BoneRoot').position.add(_v.set(0, low / S, 0).applyQuaternion(modelQ(B('BoneRoot').parent, _q).invert())); model.updateMatrixWorld(true); }
    }

    // head: to the headset, or where the limp says (on what the AI looks at, crooked, in snaps)
    if (inp.mode === 'player') _hq.copy(root.quaternion).invert().multiply(inp.headQ).multiply(RY_PI);
    else if (!limps) {   // toward what it looks at, with a breathing nod
      if (inp.look) { _look.copy(inp.look); root.worldToLocal(_look); } else _look.set(0, EYES.y * S - 0.2, 3);
      _look.sub(_tm.copy(EYES).multiplyScalar(S)).normalize();
      _hq.setFromUnitVectors(_v.set(0, 0, 1), _look);
      _e.setFromQuaternion(_hq, 'YXZ');
      _hq.setFromEuler(_e.set(THREE.MathUtils.clamp(_e.x, -0.7, 0.6) + 0.05 * breathe * idleK, THREE.MathUtils.clamp(_e.y, -1.1, 1.1), 0, 'YXZ'));
    } else _hq.setFromEuler(_e.set(limp.head.x + 0.05 * breathe * idleK, limp.head.y, limp.head.z, 'YXZ'));
    if (!inp.skip?.includes('head')) setModelQ(headNode, _rq.copy(_hq).multiply(R(headNode).q));

    // hands and feet
    if (inp.mode === 'player') {
      if (state === 'air') hangLimbs(vel);
      else if (LEGS) stepGait(dt, _look.copy(vel).setY(0).clampLength(0, OWN_STEP), { use: ['l', 'r'], groups: [['l'], ['r']], dur: 0.28, footLift: 0.12, min: 0.18 });
    } else if (state === 'jump' && inp.jump?.phase !== 'air') {
      // crouching to spring, or just landed: on its hands and feet (planted where it landed)
      if (inp.jump?.phase === 'land' && inp.jump.first) for (const l of limbs) { l.sw = null; l.plant = homeOf(l, _v.set(0, 0, 0), 0, l.hand ? (GALLOP?.reach ?? RUN.L.fwd) : 0).clone(); l.cur.copy(l.plant); opts.onPlant?.(l.hand ? 'hand' : 'foot', l.plant, 3, l.k, curMode); }
      stepGait(dt, _v.set(0, 0, 0), { use: ALL, groups: PAIRS, dur: 0.32, handLift: 0.18, footLift: 0.1, min: 0.4 });
    } else if (K.rears && (state === 'idle' || state === 'attack')) {
      hangLimbs(vel);   // up on its tail: its hands are off the ground
    } else if (state === 'jump') {
      hangLimbs(vel);   // mid-leap: no plants (the arms and legs are posed below)
    } else if (galOn) {
      stepGallop(dt, vel);
    } else if (gait) {
      stepStride(dt, pace, gait);
    } else {
      stepGait(dt, vel, { use: ALL, groups: PAIRS, dur: 0.32, handLift: 0.18, footLift: 0.1, min: 0.16 });
    }
    for (const s of ['L', 'R']) {
      const A = arms[s], pole = s === 'L' ? _poleL : limps ? _poleBad : _poleR;
      let world = null, dir = _handDown, hq = null, doing = 'step';
      if (inp.mode === 'player') {
        dir = _handFwd;
        if (inp.hands?.[s]) {
          world = _v3.copy(inp.hands[s]);
          const gq = inp.handQ?.[s];
          if (gq) {   // the palm closes round the controller: the wrist sits half a palm back along the forearm
            world.addScaledVector(_gy.set(0, 1, 0).applyQuaternion(gq), A.palmLen * S * 0.5);
            hq = body.getWorldQuaternion(_rq).invert().multiply(gq);
          }
        }
      }
      else if (state === 'roar' && (byK[s].plant || K.rears)) {
        // up on its legs, claws up and out, then down again onto its knuckles
        doing = 'roar';
        const up = rearOf(inp.roar ?? 0) * (limps && s === 'R' ? 0.6 : 1);   // (the bad arm doesn't get as far)
        _v.set(A.sign * 0.24, 0.34, 0.12).multiplyScalar(REACH);
        root.localToWorld(_v);
        world = _v3.copy(byK[s].cur);
        world.y += WRIST_UP * S;
        world.lerp(_v, up);
        dir = _hd.set(A.sign * 0.5 * up, -0.55 + 0.9 * up, 0.8);
      }
      else if (state === 'jump' && inp.jump?.phase === 'air') {
        // swings forward and up off the ground, then reaches out and down for where it lands
        doing = 'leap';
        const k = inp.jump.k, up = Math.sin(Math.PI * Math.min(1, k / 0.7)), down = THREE.MathUtils.smoothstep(k, 0.45, 1);
        _v.set(A.sign * (0.2 + 0.04 * up), 0.1 + 0.2 * up - 0.12 * down, 0.22 + 0.2 * up + 0.12 * down).multiplyScalar(REACH);
        world = root.localToWorld(_v3.copy(_v));
        dir = _hd.set(0, 0.3 * up - 0.9 * down, 1);
      }
      else if (state === 'attack' && inp.attack?.side === s) {
        // swipe: claws up and back, then down across what it hits
        doing = 'swipe';
        const k = inp.attack.t, up = Math.sin(Math.min(1, k / 0.45) * Math.PI / 2), down = Math.max(0, (k - 0.45) / 0.55);
        _v.set(A.sign * 0.24, 0.42 - 0.38 * down, 0.05 + 0.4 * down).multiplyScalar(REACH);
        _v.y += -0.1 * REACH * (1 - up);
        world = root.localToWorld(_v.clone());
        dir = _hd.set(0, -0.2 - 0.8 * down, 1);
      } else if (K.rears && state === 'idle') {
        // up on its tail, watching: the arms hang a little out in front, the claws half open, swaying
        _v.set(A.sign * (0.155 + 0.008 * breathe), 0.135 + 0.012 * Math.sin(breathT * 1.3 + A.sign), 0.1 + 0.014 * Math.sin(breathT * 0.9 + A.sign * 1.4)).multiplyScalar(REACH);
        world = root.localToWorld(_v3.copy(_v));
        dir = _hd.set(-A.sign * 0.12, -1, 0.35);
      } else if (byK[s].plant || byK[s].sw) {
        world = _v3.copy(byK[s].cur);
        world.y += WRIST_UP * S;
        dir = byK[s].sw ? _handFwd : limps && s === 'R' ? _handBad : _handDown;
      }
      if (K.rears && inp.mode === 'ai') world = easeHand(A, world, galOn ? 'run' : state, dt);
      if (!world) { world = _v3.copy(HOME[s]).multiplyScalar(S); world.y = 0.15 * S; root.localToWorld(world); }
      if (limps) {   // from one thing to the next (a step, a swipe, the roar) the hand swings over from where it was
        if (doing !== A.doing && A.doing) A.off.subVectors(A.last, world);
        A.doing = doing;
        world.add(A.off.multiplyScalar(Math.exp(-dt * 16)));
        A.last.copy(world);
      }
      if (!inp.skip?.includes('arms')) poseArm(A, body.worldToLocal(_v2.copy(world)), dir, pole, hq);
      if (limps) _curl.index = _curl.big = _curl.thumb = limp.grip(s);
      poseFingers(A, limps ? _curl : inp.mode === 'player' ? inp.curls?.[s] : K.rears && state === 'idle' ? HANGING : null);
    }
    const airborne = (ai && state === 'jump' && inp.jump?.phase === 'air') || (inp.mode === 'player' && state === 'air');
    jumpTuck += ((airborne ? 1 : 0) - jumpTuck) * Math.min(1, dt * 10);
    for (const k of LEGS ? ['l', 'r'] : []) {
      const l = byK[k];
      if (jumpTuck > 0.01 && !l.plant && !l.sw) {
        const jk = ai ? inp.jump?.k ?? 0.5 : 0.5, kick = Math.max(0, 1 - jk / 0.25), land = THREE.MathUtils.smoothstep(jk, 0.7, 1);
        _v.copy(HOME[k]).add(V(0, 0.07 * (1 - land) - 0.03 * kick, -0.12 * kick + 0.1 * (1 - kick) * (1 - land) + 0.02 * land));
        _v.lerp(_v2.copy(HOME[k]).add(V(0, -0.05, 0)), 1 - jumpTuck).multiplyScalar(S).applyQuaternion(root.quaternion).add(root.position);
        if (!inp.skip?.includes('legs')) poseLeg(legs[k], body.worldToLocal(_v2.copy(_v)));
        continue;
      }
      _v2.copy(l.plant || l.sw ? l.cur : _v.copy(HOME[k]).multiplyScalar(S).add(V(0, -0.05, 0)).applyQuaternion(root.quaternion).add(root.position));
      if (!inp.skip?.includes('legs')) poseLeg(legs[k], body.worldToLocal(_v2), k === 'r' ? 0.55 : 0);   // (the dead foot lies turned out)
    }
    if (jawNode) {   // it breathes through its open mouth, screams when it rears up; a player's opens with their voice
      const open = inp.mode === 'player' ? 0.08 + 0.9 * (inp.jaw ?? 0) : state === 'roar' ? 0.1 + 0.9 * rearOf(inp.roar ?? 0) : state === 'attack' ? 0.8 : state === 'run' ? 0.35 : state === 'feast' ? 0.4 + 0.35 * Math.sin(breathT * 9) : 0.14 + 0.08 * breathe;
      jaw += (open - jaw) * Math.min(1, dt * 14);
      setDelta(jawNode, _q.setFromEuler(_e.set(K.jaw * jaw, 0, 0)));
    }
    model.updateMatrixWorld(true);
    tail?.step(dt, inp.mode === 'player' ? state === 'air' : state === 'jump' && inp.jump?.phase === 'air', speed);
    prevPos.copy(root.position);
    hasPrev = true;
  }
  // the hands glide from one way of moving to the next instead of jumping there (the arms of a legless one do it all)
  const HANGING = { index: 0.35, big: 0.45, thumb: 0.2 };
  function easeHand(A, world, kind, dt) {
    if (!world) return world;
    A.glide ??= new THREE.Vector3(); A.was ??= world.clone();
    if (A.kind !== kind) { if (A.kind && A.was.distanceTo(world) < 3) A.glide.subVectors(A.was, world); A.kind = kind; }
    A.glide.multiplyScalar(Math.exp(-dt * 9));
    world.add(A.glide);
    A.was.copy(world);
    return world;
  }

  // ---------- the tail ----------
  // A chain of points in the world, one per joint. Each frame they are pulled toward where the tail wants to be (down
  // from the hips to the ground, then snaking out behind as it moves, or lying in a curl while it stands on it), the
  // tip slower than the root, so it swings and drags after the body; then put back at their distances and onto the ground.
  // Raised to strike (raise) it arches up over the back like a scorpion's; strike(at) throws the tip there in TAIL_STRIKE
  // s, stretching as far as it has to, and it falls back to the ground. That is laid over the swinging tail underneath.
  function createTail() {
    const n = K.tail.bones, bones = Array.from({ length: n }, (_, i) => B(`Tail${i + 1}`));
    const at = bones.map((b) => R(b).p.clone());
    at.push(at[n - 1].clone().multiplyScalar(1.9).addScaledVector(at[n - 2], -0.9));
    const len = bones.map((_, i) => at[i].distanceTo(at[i + 1]) * S), pts = at.map(() => new THREE.Vector3());
    const want = new THREE.Vector3(), d = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    let ready = false, t = Math.random() * 9, wave = 0, move = 0;
    const out = at.map(() => new THREE.Vector3()), hitAt = new THREE.Vector3(), curve = new THREE.CubicBezierCurve3(), arch = new THREE.CubicBezierCurve3();
    let raised = false, up = 0, hitT = -1;
    function raise(on) { raised = on; }
    function strike(p) { hitAt.copy(p); hitT = 0; raised = false; up = Math.max(up, 0.6); }
    // the raised and the striking tail, blended over the points where it hangs (pts -> out)
    function lash(dt) {
      up += ((raised || (hitT >= 0 && hitT < TAIL_STRIKE + 0.05) ? 1 : 0) - up) * (1 - Math.exp(-dt * (raised ? 9 : 5)));
      if (hitT >= 0 && (hitT += dt) > TAIL_STRIKE + 0.5) hitT = -1;
      if (up < 0.003) { up = 0; return false; }
      const s = Math.sin(root.rotation.y), c = Math.cos(root.rotation.y), h = pts[0], side = 0.42 + 0.05 * Math.sin(t * 5);
      const put = (o, fwd, high, off) => o.set(h.x + s * fwd + c * off, h.y + high, h.z + c * fwd - s * off);
      put(arch.v0, 0, 0, 0); put(arch.v1, -0.95, 0.1, 0.1); put(arch.v2, -0.75, 1.55, side); put(arch.v3, 0.3, 1.3 + 0.04 * Math.sin(t * 9), side);
      let k = 0;
      if (hitT >= 0) {   // out, faster and faster, and back a little slower
        k = hitT < TAIL_STRIKE ? (hitT / TAIL_STRIKE) ** 2 : Math.max(0, 1 - (hitT - TAIL_STRIKE - 0.05) / 0.3);
        k = Math.min(1, k);
        curve.v0.copy(h);
        curve.v3.lerpVectors(arch.v3, hitAt, k);
        put(a, -0.45, 1.3, 0.95); curve.v1.lerpVectors(arch.v1, a, k);   // (over its shoulder, not through its head)
        a.lerpVectors(h, hitAt, 0.6); a.x += c * 0.35; a.z -= s * 0.35; a.y = Math.max(a.y, h.y) + 0.6; curve.v2.lerpVectors(arch.v2, a, k);
      }
      const now = hitT >= 0 ? curve : arch;
      for (let i = 0; i <= n; i++) { now.getPoint(i / n, a); out[i].lerpVectors(pts[i], a, i ? up : 0); }
      return true;
    }
    const thick = (i) => K.tail.thick[0] + (K.tail.thick[1] - K.tail.thick[0]) * (i / n);
    function step(dt, air, speed) {
      t += dt;
      move += (Math.min(1, speed / 1.2) - move) * Math.min(1, dt * 4);
      wave += dt * (0.8 + speed * 2.6);
      bones[0].getWorldPosition(pts[0]);
      const yaw = root.rotation.y + Math.PI;   // behind it
      want.copy(pts[0]);
      let along = 0;
      for (let i = 1; i <= n; i++) {
        const L = len[i - 1], ground = groundAt(want.x, want.z, root.position.y + 0.5) + thick(i);
        along += L;
        const curl = (1 - move) * (along * 3.4 + 0.25 * Math.sin(t * 0.7) * along) - (1 - move) * 0.5, snake = move * 0.75 * Math.sin(along * 5.2 - wave) * Math.min(1, along * 2.5);
        const head = yaw + curl + snake, drop = air ? 0.7 : THREE.MathUtils.clamp((want.y - ground) / (L * (2.6 - 0.8 * move)), -0.6, 0.9), flat = Math.sqrt(1 - drop * drop);
        want.x += Math.sin(head) * flat * L; want.z += Math.cos(head) * flat * L; want.y -= drop * L;
        if (!ready) pts[i].copy(want); else pts[i].lerp(want, 1 - Math.exp(-dt * (15 - 10.5 * (i / n))));
      }
      ready = true;
      for (let k = 0; k < 2; k++) for (let i = 1; i <= n; i++) {   // lengths, from the hips out; and never under the ground
        d.subVectors(pts[i], pts[i - 1]);
        const l = d.length();
        if (l < 1e-5) d.set(0, -1, 0); else d.divideScalar(l);
        pts[i].copy(pts[i - 1]).addScaledVector(d, len[i - 1]);
        const g = groundAt(pts[i].x, pts[i].z, Math.max(root.position.y, pts[i].y) + 0.4) + thick(i);
        if (g > -4 && pts[i].y < g) pts[i].y = g;
      }
      const lashing = lash(dt), P = lashing ? out : pts;
      for (let i = 0; i < n; i++) {
        a.copy(P[i]); b.copy(P[i + 1]);
        if (i && (lashing || long)) bones[i].position.copy(R(bones[i]).lp).multiplyScalar(lashing ? P[i].distanceTo(P[i - 1]) / len[i - 1] : 1);
        body.worldToLocal(a); body.worldToLocal(b);
        aim(bones[i], at[i + 1], b.sub(a));
      }
      long = lashing;
    }
    let long = false;   // stretched last frame: its bones go back to their own lengths
    return { step, pts, raise, strike, tip: out[n], get up() { return up; }, reset: () => { ready = false; raised = false; up = 0; hitT = -1; } };
  }

  // its eyes, wherever its head is (a fist hits it there, it sees from there)
  const eyesInHead = EYES.clone().sub(R(headNode).p).applyQuaternion(R(headNode).q.clone().invert());
  function eyeWorld(out) { return out.copy(eyesInHead).applyQuaternion(modelQ(headNode, _q)).add(modelP(headNode, _v2)).applyMatrix4(body.matrixWorld); }
  function clawWorld(s, out) { return modelP(arms[s].mid, out).applyMatrix4(body.matrixWorld); }
  function teleport() {
    for (const l of limbs) { l.plant = null; l.sw = null; }
    for (const A of Object.values(arms)) { A.doing = ''; A.off.set(0, 0, 0); A.kind = null; A.glide?.set(0, 0, 0); }
    hasPrev = false; pace.set(0, 0, 0); own_.set(0, 0, 0); limp?.reset(); tail?.reset();
  }
  function dispose() { root.removeFromParent(); model.traverse((o) => { if (o.isSkinnedMesh) o.skeleton.dispose(); }); }
  return { root, model, skins, bloodSkins: () => skins.map((o) => bloodSkin(o, S)), monster: kit.monster, eyeHeight: K.eyeHeight ?? BABOON_EYE_HEIGHT, tail, pose, setFirstPerson, eyeWorld, clawWorld, teleport, dispose, vel, limbs, get surge() { return limp?.surge ?? 1; }, get firstPerson() { return firstPerson; } };
}
