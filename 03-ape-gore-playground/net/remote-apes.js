// Other players' apes: the same rigged ape as yours (assets/ape-player.glb), one clone each in its own
// coat colour, posed from their network updates the way your own ape is posed in index.html (head on
// the headset, chest under it by yaw, two-bone IK arms, hand bones on the controller grips, finger
// curls, jaw from their voice level, belly fit to their HEIGHT setting). Updates are played back
// ~120 ms late and interpolated, so the apes move smoothly between packets.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const DELAY = 0.12;   // s, playback delay behind the newest packet
const COATS = [0xd8643a, 0x48a858, 0xc8a832, 0x9a5ad0, 0x3aa8c8, 0xd05088, 0x8a6a4a, 0xe0e0e8];
const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);

export function createRemoteApes(G) {
  const players = new Map();   // actorNr -> player
  let kit = null;
  const kitReady = Promise.all([
    new GLTFLoader().loadAsync('assets/ape-player.glb'),
    fetch('assets/ape-player.json').then((r) => r.json()),
  ]).then(([gltf, info]) => {
    // the vertex colours become (AO grey, tone) once, on the shared geometry every clone uses
    gltf.scene.traverse((o) => { if (o.isMesh && o.geometry.attributes.color && !o.name.startsWith('SM_ApeEye') && !o.parent?.name?.startsWith('SM_ApeEye') && o.material.name !== 'MAT_Ape_Mouth') G.splitTone(o.geometry); });
    kit = { scene: gltf.scene, info, mouthMat: G.furLambert(G.APE_MOUTH, G.SKIN_TEX, 9) };
    for (const p of players.values()) if (!p.ape) p.ape = buildApe(p);
  }).catch((e) => console.warn('remote apes: player model did not load', e));

  function label(nr, color) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const x = c.getContext('2d');
    x.fillStyle = 'rgba(10,12,16,0.7)'; x.beginPath(); x.roundRect(4, 8, 248, 48, 24); x.fill();
    x.fillStyle = '#' + new THREE.Color(color).getHexString(); x.beginPath(); x.arc(36, 32, 12, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#fff'; x.font = 'bold 30px monospace'; x.textAlign = 'center'; x.fillText(`APE ${nr}`, 140, 43);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
    s.scale.set(0.32, 0.08, 1);
    return s;
  }

  function add(nr) {
    if (players.has(nr)) return players.get(nr);
    const color = COATS[(nr - 1) % COATS.length];
    const group = new THREE.Group();
    group.visible = false;
    G.scene.add(group);
    const head = new THREE.Group();   // follows their head; the voice audio hangs on it
    group.add(head);
    const tag = label(nr, color);
    group.add(tag);
    const p = { nr, color, group, head, tag, snaps: [], ape: null, lastT: -1, seen: 0 };
    players.set(nr, p);
    if (kit) p.ape = buildApe(p);
    return p;
  }

  function remove(nr) {
    const p = players.get(nr);
    if (!p) return;
    p.group.removeFromParent();
    p.group.traverse((o) => { if (o.material?.map) o.material.map.dispose(); });
    players.delete(nr);
  }

  // ---------- one rigged ape (mirrors buildPlayerApe in index.html) ----------
  const _tm = new THREE.Matrix4(), _bm = new THREE.Matrix4(), _bs = new THREE.Vector3(), _bsc = new THREE.Vector3();
  function setBoneWorld(bone, pos, quat, scale = 1) {
    bone.parent.updateWorldMatrix(true, false);
    _bm.compose(pos, quat, _bsc.setScalar(scale)).premultiply(_tm.copy(bone.parent.matrixWorld).invert());
    _bm.decompose(bone.position, bone.quaternion, _bs);
    bone.updateMatrixWorld(true);
  }
  function buildApe(p) {
    const info = kit.info;
    const root = SkeletonUtils.clone(kit.scene);
    root.updateMatrixWorld(true);
    const V = (a) => new THREE.Vector3(...a);
    const eyes = V(info.eyes), hinge = V(info.jaw_hinge);
    const eyesB = eyes.clone().add(new THREE.Vector3(0, 0, 0.04));
    const body = G.toneMat(p.color);
    const bones = {};
    root.traverse((o) => {
      if (o.isBone) bones[o.name] = o;
      if (!o.isMesh || o.name.startsWith('SM_ApeEye') || o.parent?.name?.startsWith('SM_ApeEye')) return;
      if (o.material.name === 'MAT_Ape_Mouth') { o.material = kit.mouthMat; return; }
      o.material = body;
      if (o.isSkinnedMesh) o.frustumCulled = false;
    });
    const headG = p.head, jawG = new THREE.Group();
    const head = root.getObjectByName('SM_ApePlayer_head'), jaw = root.getObjectByName('SM_ApePlayer_jaw'), mouth = root.getObjectByName('SM_ApePlayer_mouth');
    headG.add(head, mouth);
    head.position.sub(eyes);
    mouth.position.sub(eyes);
    jawG.position.copy(hinge).sub(eyes);
    headG.add(jawG);
    jawG.add(jaw);
    jaw.position.sub(hinge);
    const rig = root.getObjectByName('RIG_ApePlayer');
    p.group.add(rig);
    p.group.updateMatrixWorld(true);
    const bind = (name) => ({ pos: bones[name].getWorldPosition(new THREE.Vector3()), quat: bones[name].getWorldQuaternion(new THREE.Quaternion()) });
    const sides = {};
    for (const S of ['L', 'R']) {
      const s = S === 'L' ? -1 : 1, g = info.grips[S];
      const grip = new THREE.Matrix4().makeBasis(V(g.x), V(g.y), V(g.z)).setPosition(V(g.origin));
      const gripQ = new THREE.Quaternion().setFromRotationMatrix(grip);
      const handB = bones[`hand_${S}`];
      const up = bind(`upperarm_${S}`), fo = bind(`forearm_${S}`);
      const tdir = new THREE.Vector3(-s * 0.25, -0.4, -0.88).normalize().negate();
      const thumbAxis = new THREE.Vector3(0, s, 0).addScaledVector(tdir, -s * tdir.y).normalize();
      const fingers = {};
      for (const f of ['index', 'big', 'thumb']) {
        const axisW = (f === 'thumb' ? thumbAxis.clone() : new THREE.Vector3(0, 0, -s)).applyQuaternion(gripQ);
        fingers[f] = [0, 1, 2].map((k) => {
          const b = bones[`${f}${k}_${S}`];
          return { bone: b, rest: b.quaternion.clone(), axis: axisW.clone().applyQuaternion(bind(b.name).quat.invert()) };
        });
      }
      sides[S] = {
        s, hand: handB,
        handInGrip: new THREE.Matrix4().copy(grip).invert().multiply(handB.matrixWorld),
        restGrip: new THREE.Matrix4().makeTranslation(-eyesB.x, -eyesB.y, -eyesB.z).multiply(grip),
        shoulder: V(info.shoulders[S]).sub(eyesB),
        upper: { bone: bones[`upperarm_${S}`], quat: up.quat, dir: fo.pos.clone().sub(up.pos).normalize() },
        fore: { bone: bones[`forearm_${S}`], quat: fo.quat, dir: new THREE.Vector3(s * 0.028, 0.1, 0).applyMatrix4(grip).sub(fo.pos).normalize() },
        fingers,
      };
    }
    const chest = bind('chest');
    return {
      sides, jaw: jawG, upper: info.arm_upper, lower: info.arm_lower, eyeHeight: eyes.y,
      chest: bones.chest, belly: bones.belly, bellyLen: 0.33,
      chestRel: new THREE.Matrix4().compose(chest.pos.clone().sub(eyesB), chest.quat, ONE),
    };
  }

  // ---------- posing ----------
  const _yawQ = new THREE.Quaternion(), _fwd = new THREE.Vector3(), _torsoM = new THREE.Matrix4(), _tm2 = new THREE.Matrix4();
  const _sh = new THREE.Vector3(), _wr = new THREE.Vector3(), _el = new THREE.Vector3(), _dir = new THREE.Vector3(), _pole = new THREE.Vector3();
  const _bd = new THREE.Vector3(), _bd2 = new THREE.Vector3(), _bq = new THREE.Quaternion(), _bq2 = new THREE.Quaternion();
  const _gm = new THREE.Matrix4(), _gp = new THREE.Vector3(), _gq = new THREE.Quaternion();
  function poseApe(A, st) {
    _fwd.set(0, 0, -1).applyQuaternion(st.hq);
    _yawQ.setFromAxisAngle(UP, Math.atan2(-_fwd.x, -_fwd.z));
    _torsoM.compose(st.hp, _yawQ, ONE);
    _tm2.multiplyMatrices(_torsoM, A.chestRel).decompose(_bd, _bq, _bs);
    setBoneWorld(A.chest, _bd, _bq);
    A.belly.scale.y = THREE.MathUtils.clamp(1 + (st.ht - A.eyeHeight) / A.bellyLen, 0.45, 1.6);
    A.jaw.rotation.x = -0.5 * st.j;
    for (const S of ['L', 'R']) {
      const side = A.sides[S];
      const g = S === 'L' ? st.l : st.r;
      if (g) _gm.compose(g.p, g.q, ONE);
      else _gm.multiplyMatrices(_torsoM, side.restGrip);
      _sh.copy(side.shoulder).applyMatrix4(_torsoM);
      _wr.set(side.s * 0.028, 0.1, 0).applyMatrix4(_gm);
      _dir.subVectors(_wr, _sh);
      let reach = _dir.length(), stretch = 1;
      const UA = A.upper, LA = A.lower;
      if (reach > UA + LA - 0.001) {
        const slide = Math.min(0.07, reach - (UA + LA - 0.001));
        _sh.addScaledVector(_dir, slide / reach);
        reach -= slide;
        stretch = Math.min(1.5, reach / (UA + LA - 0.001));
        _dir.subVectors(_wr, _sh);
      }
      const ua = UA * stretch, la = LA * stretch;
      const d = Math.min(Math.max(reach, 0.05), ua + la - 0.001);
      _dir.normalize();
      const cosA = (ua * ua + d * d - la * la) / (2 * ua * d);
      const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
      _pole.set(side.s * 0.6, -1, 0.4).applyQuaternion(_yawQ);
      _pole.addScaledVector(_dir, -_pole.dot(_dir)).normalize();
      _el.copy(_sh).addScaledVector(_dir, ua * cosA).addScaledVector(_pole, ua * sinA);
      for (const [seg, a, b] of [[side.upper, _sh, _el], [side.fore, _el, _wr]]) {
        _bd.copy(seg.dir).applyQuaternion(_yawQ);
        _bd2.subVectors(b, a).normalize();
        _bq.setFromUnitVectors(_bd, _bd2).multiply(_bq2.copy(_yawQ).multiply(seg.quat));
        setBoneWorld(seg.bone, a, _bq, stretch);
      }
      _tm2.multiplyMatrices(_gm, side.handInGrip).decompose(_gp, _gq, _bs);
      setBoneWorld(side.hand, _gp, _gq);
      const o = S === 'L' ? 0 : 3;
      ['index', 'big', 'thumb'].forEach((f, n) => {
        const curl = st.c[o + n] ?? 0;
        side.fingers[f].forEach((j, k) => { j.bone.quaternion.copy(j.rest).multiply(_bq2.setFromAxisAngle(j.axis, G.CURL_ANGLES[f][k] * curl)); });
      });
      side.hand.updateMatrixWorld(true);
    }
  }

  // ---------- network snapshots -> interpolated state ----------
  let clockT = 0;
  const toPose = (a) => (a ? { p: new THREE.Vector3(a[0], a[1], a[2]), q: new THREE.Quaternion(a[3], a[4], a[5], a[6]).normalize() } : null);
  function push(nr, d) {
    if (!d.h) return;   // a body-only update (desktop player)
    const p = players.get(nr) ?? add(nr);
    p.snaps.push({ t: clockT, h: toPose(d.h), l: toPose(d.l), r: toPose(d.r), c: d.c || [], j: d.j || 0, ht: d.ht || 0.68 });
    if (p.snaps.length > 30) p.snaps.shift();
    p.seen = clockT;
  }
  const lerpPose = (a, b, k) => (a && b ? { p: a.p.clone().lerp(b.p, k), q: a.q.clone().slerp(b.q, k) } : (k < 0.5 ? a : b));
  function sample(p) {
    const t = clockT - DELAY, s = p.snaps;
    while (s.length > 2 && s[1].t <= t) s.shift();
    const a = s[0], b = s[1];
    if (!b || t <= a.t) return a;
    const k = Math.min(1, (t - a.t) / Math.max(1e-3, b.t - a.t));
    return { hp: null, h: lerpPose(a.h, b.h, k), l: lerpPose(a.l, b.l, k), r: lerpPose(a.r, b.r, k),
             c: a.c.map((v, i) => v + ((b.c[i] ?? v) - v) * k), j: a.j + (b.j - a.j) * k, ht: a.ht + (b.ht - a.ht) * k };
  }

  function step(dt) {
    clockT += dt;
    for (const p of players.values()) {
      const st = p.snaps.length ? sample(p) : null;
      const live = st && clockT - p.seen < 3;   // no updates for 3 s (headset off, desktop): hide the ape
      p.group.visible = !!live;
      if (!live) continue;
      p.head.position.copy(st.h.p);
      p.head.quaternion.copy(st.h.q);
      p.tag.position.copy(st.h.p).y += 0.3;
      if (p.ape) poseApe(p.ape, { hp: st.h.p, hq: st.h.q, l: st.l, r: st.r, c: st.c, j: st.j, ht: st.ht });
    }
  }

  function clear() { for (const nr of [...players.keys()]) remove(nr); }

  return { add, remove, push, step, clear, players, kitReady, headOf: (nr) => (players.get(nr) ?? add(nr)).head };
}
