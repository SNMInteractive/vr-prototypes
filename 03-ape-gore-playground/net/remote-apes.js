// Other players' apes: the same rigged ape as yours (assets/ape-player.glb), one clone each in its own
// coat colour. Each player's game solves its own arms (index.html updateApe / posePlayerArm) and sends
// the result: the head pose, the local matrices of the body and arm bones (chest, belly, upper arms,
// forearms, hands) and the finger curls, so a remote ape always matches what that player sees in the
// mirror, whatever the arm solver does. The jaw and the tongue follow their voice level; the neck bends
// and the mouth has a roof, a floor and a tongue as yours does (index.html). Updates play back ~120 ms
// late and are interpolated, so the apes move smoothly between packets.
// They also send where their hands are (the baboon game needs them, and poses a remote baboon from them)
// and their flashlight: a faint beam for everyone, and real light from the two nearest.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const DELAY = 0.12;   // s, playback delay behind the newest packet
export const COATS = [0xd8643a, 0x48a858, 0xc8a832, 0x9a5ad0, 0x3aa8c8, 0xd05088, 0x8a6a4a, 0xe0e0e8];
const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
// the bones each player sends (local matrices, 12 numbers each), in this order (net.js sends the same list)
// The forearm twist bones (ftwist_*) come last: an older client sends 8 and the twist bones stay at rest.
export const BONES = ['chest', 'belly', 'upperarm_L', 'forearm_L', 'hand_L', 'upperarm_R', 'forearm_R', 'hand_R', 'ftwist_L', 'ftwist_R'];

// a flashlight beam: a long faint cone from the hand (the light itself comes from a small pool of spot lights)
const BEAM_GEO = new THREE.ConeGeometry(0.9, 7, 18, 1, true).translate(0, -3.5, 0).rotateX(Math.PI / 2);   // apex at 0, opening along -z (the way the light points)
const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
const FLASH_LIGHTS = 2;

export function createRemoteApes(G) {
  const players = new Map();   // actorNr -> player
  // spot lights for the nearest remote flashlights; always in the scene (off = 0), so the light count never changes
  const spots = [];
  for (let i = 0; i < FLASH_LIGHTS; i++) {
    const l = new THREE.SpotLight(0xfff0d8, 0, 24, 0.42, 0.55, 1.2);
    G.scene.add(l, l.target);
    spots.push(l);
  }
  let kit = null;
  const kitReady = Promise.all([
    new GLTFLoader().loadAsync('assets/ape-player.glb'),
    fetch('assets/ape-player.json').then((r) => r.json()),
  ]).then(([gltf, info]) => {
    // the vertex colours become (AO grey, tone) once, on the shared geometry every clone uses
    gltf.scene.traverse((o) => { if (o.isMesh && o.geometry.attributes.color && !o.name.startsWith('SM_ApeEye') && !o.parent?.name?.startsWith('SM_ApeEye') && o.material.name !== 'MAT_Ape_Mouth') G.splitTone(o.geometry); });
    G.setApeHead?.(info);   // the head's mouth and neck sizes (the same model as yours)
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
    const beam = new THREE.Mesh(BEAM_GEO, beamMat);
    beam.visible = false;
    G.scene.add(beam);
    const p = { nr, color, group, head, tag, beam, snaps: [], ape: null, lastT: -1, seen: 0, hands: null, flash: false, fdir: new THREE.Vector3(0, 0, -1), look: {} };
    players.set(nr, p);
    if (kit) p.ape = buildApe(p);
    return p;
  }

  function remove(nr) {
    const p = players.get(nr);
    if (!p) return;
    p.group.removeFromParent();
    p.beam.removeFromParent();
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
    const eyesB = eyes.clone().add(new THREE.Vector3(0, 0, info.body_fwd ?? 0.04));
    const body = G.toneMat(p.color);
    const bones = {};
    root.traverse((o) => {
      if (o.isBone) bones[o.name] = o;
      if (!o.isMesh || o.name.startsWith('SM_ApeEye') || o.parent?.name?.startsWith('SM_ApeEye')) return;
      if (o.material.name === 'MAT_Ape_Mouth') { o.material = kit.mouthMat; return; }
      if (o.material.name === 'MAT_Ape_Teeth') { o.material = G.TEETH_MAT; return; }
      if (o.name === 'SM_ApePlayer_body') G.flattenBodyNeck(o.geometry);   // keeps the body's neck out of the mouth
      o.material = body;
      if (o.isSkinnedMesh) o.frustumCulled = false;
    });
    const headG = p.head;
    const head = root.getObjectByName('SM_ApePlayer_head'), jaw = root.getObjectByName('SM_ApePlayer_jaw'), mouth = root.getObjectByName('SM_ApePlayer_mouth');
    headG.add(head, mouth);
    head.position.sub(eyes);
    mouth.position.sub(eyes);
    mouth.visible = false;   // roof, floor, throat and tongue instead (buildApeMouth in index.html)
    let jawG = null, mouthParts;
    if (jaw) {   // a separate jaw (the SDF ape)
      jawG = new THREE.Group();
      jawG.position.copy(hinge).sub(eyes);
      headG.add(jawG);
      jawG.add(jaw);
      jaw.position.sub(hinge);
      mouthParts = G.buildApeMouth(headG, jawG, jawG.position, jaw);
    } else mouthParts = G.buildApeTongue(headG, info.head.tongue);   // the jaw is in the head's skin (index.html)
    const rig = root.getObjectByName('RIG_ApePlayer');
    p.group.add(rig);
    p.group.updateMatrixWorld(true);
    const bind = (name) => ({ pos: bones[name].getWorldPosition(new THREE.Vector3()), quat: bones[name].getWorldQuaternion(new THREE.Quaternion()) });
    const sides = {};
    for (const S of ['L', 'R']) {   // finger joints curl like the local ape's (buildPlayerApe in index.html)
      const s = S === 'L' ? -1 : 1, g = info.grips[S];
      const gripQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(g.x), V(g.y), V(g.z)));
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
      sides[S] = { fingers };
    }
    const chest = bind('chest');
    const chestRel = new THREE.Matrix4().compose(chest.pos.clone().sub(eyesB), chest.quat, ONE);
    const headSk = G.skinApeNeck(head, bones.chest, chestRel, jaw);   // the neck bends between the head and the body
    const talk = G.makeTalk ? G.makeTalk(headG, jawG, mouthParts, headSk) : null;   // the mouth stretches open as they talk
    return { sides, jaw: jawG, headSk, mouth: mouthParts, talk, bones, rig, chestRel, bodyMat: body };
  }

  // ---------- posing: copy the sender's bone matrices, curl the fingers ----------
  const _yawQ = new THREE.Quaternion(), _fwd = new THREE.Vector3(), _torsoM = new THREE.Matrix4(), _tm2 = new THREE.Matrix4();
  const _bd = new THREE.Vector3(), _bq = new THREE.Quaternion(), _bq2 = new THREE.Quaternion();
  function poseApe(A, st) {
    if (A.talk) A.talk(st.j);   // the mouth stretches open, the tongue comes out, the eyes grow
    else { A.jaw.rotation.x = -0.5 * st.j; A.mouth.set(st.j); }
    if (st.k) {
      BONES.forEach((name, i) => {
        const b = A.bones[name], m = st.k[i];
        if (!b || !m) return;
        b.matrixAutoUpdate = false;
        const e = b.matrix.elements;
        e[0] = m[0]; e[1] = m[1]; e[2] = m[2]; e[4] = m[3]; e[5] = m[4]; e[6] = m[5];
        e[8] = m[6]; e[9] = m[7]; e[10] = m[8]; e[12] = m[9]; e[13] = m[10]; e[14] = m[11];
      });
    } else {   // no bones from them (their ape model did not load): body hanging from the head's neck, arms at rest
      _yawQ.setFromAxisAngle(UP, G.bodyYawFromHead(st.hq));
      _bd.copy(G.NECK_PIVOT).applyQuaternion(st.hq).add(st.hp).sub(_fwd.copy(G.NECK_PIVOT).applyQuaternion(_yawQ));
      _torsoM.compose(_bd, _yawQ, ONE);
      _tm2.multiplyMatrices(_torsoM, A.chestRel).decompose(_bd, _bq, _bs);
      setBoneWorld(A.bones.chest, _bd, _bq);
    }
    for (const S of ['L', 'R']) {
      const o = S === 'L' ? 0 : 3;
      ['index', 'big', 'thumb'].forEach((f, n) => {
        const curl = st.c[o + n] ?? 0;
        A.sides[S].fingers[f].forEach((j, k) => { j.bone.quaternion.copy(j.rest).multiply(_bq2.setFromAxisAngle(j.axis, G.CURL_ANGLES[f][k] * curl)); });
      });
    }
    A.rig.updateMatrixWorld(true);
  }

  // ---------- network snapshots -> interpolated state ----------
  let clockT = 0;
  const toPose = (a) => (a ? { p: new THREE.Vector3(a[0], a[1], a[2]), q: new THREE.Quaternion(a[3], a[4], a[5], a[6]).normalize() } : null);
  function push(nr, d) {
    if (!d.h) return;   // a body-only update (desktop player)
    const p = players.get(nr) ?? add(nr);
    p.snaps.push({ t: clockT, h: toPose(d.h), k: d.k || null, c: d.c || [], j: d.j || 0, w: d.w || null, wq: d.wq || null, f: d.f || 0, fd: d.fd || null });
    if (p.snaps.length > 30) p.snaps.shift();
    p.seen = clockT;
  }
  const lerpPose = (a, b, k) => ({ p: a.p.clone().lerp(b.p, k), q: a.q.clone().slerp(b.q, k) });
  // bone matrices blend element by element: fine for the small steps between two packets
  const lerpBones = (a, b, k) => (a && b ? a.map((m, i) => (m && b[i] ? m.map((v, n) => v + (b[i][n] - v) * k) : m)) : a || b);
  function sample(p) {
    const t = clockT - DELAY, s = p.snaps;
    while (s.length > 2 && s[1].t <= t) s.shift();
    const a = s[0], b = s[1];
    if (!b || t <= a.t) return a;
    const k = Math.min(1, (t - a.t) / Math.max(1e-3, b.t - a.t));
    const w = a.w && b.w ? a.w.map((v, i) => v + (b.w[i] - v) * k) : a.w || b.w;
    let wq = a.wq && b.wq ? a.wq.slice() : a.wq || b.wq;
    if (a.wq && b.wq) for (let o = 0; o < 8; o += 4) {   // nlerp each hand's rotation the short way round
      const sg = a.wq[o] * b.wq[o] + a.wq[o + 1] * b.wq[o + 1] + a.wq[o + 2] * b.wq[o + 2] + a.wq[o + 3] * b.wq[o + 3] < 0 ? -1 : 1;
      let n = 0;
      for (let i = 0; i < 4; i++) { wq[o + i] = a.wq[o + i] + (sg * b.wq[o + i] - a.wq[o + i]) * k; n += wq[o + i] * wq[o + i]; }
      n = Math.sqrt(n) || 1;
      for (let i = 0; i < 4; i++) wq[o + i] /= n;
    }
    return { h: lerpPose(a.h, b.h, k), k: lerpBones(a.k, b.k, k), c: a.c.map((v, i) => v + ((b.c[i] ?? v) - v) * k), j: a.j + (b.j - a.j) * k, w, wq, f: b.f, fd: b.fd };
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
      if (p.ape) poseApe(p.ape, { hp: st.h.p, hq: st.h.q, k: st.k, c: st.c, j: st.j });
      if (st.w) {
        p.hands = p.hands ?? { L: new THREE.Vector3(), R: new THREE.Vector3() };
        p.hands.L.fromArray(st.w, 0);
        p.hands.R.fromArray(st.w, 3);
        p.handQ = p.handQ ?? { L: new THREE.Quaternion(), R: new THREE.Quaternion() };
        if (st.wq) { p.handQ.L.fromArray(st.wq, 0); p.handQ.R.fromArray(st.wq, 4); }
        p.curls = p.curls ?? { L: {}, R: {} };
        ['L', 'R'].forEach((S, n) => { const c = p.curls[S]; c.index = st.c[n * 3] ?? 0; c.big = st.c[n * 3 + 1] ?? 0; c.thumb = st.c[n * 3 + 2] ?? 0; });
      } else p.hands = null;
      p.flash = !!st.f && !!p.hands;
      if (st.fd) p.fdir.fromArray(st.fd).normalize();
    }
    stepFlashlights();
  }
  // beams for every lit flashlight, real light for the nearest few
  const _cam = new THREE.Vector3(), _fq = new THREE.Quaternion(), _z = new THREE.Vector3(0, 0, -1);
  function stepFlashlights() {
    G.camera.getWorldPosition(_cam);
    const lit = [];
    for (const p of players.values()) {
      const on = p.group.visible && p.flash && !p.look.hidden;
      p.beam.visible = on;
      if (!on) continue;
      p.beam.position.copy(p.hands.R);
      p.beam.quaternion.copy(_fq.setFromUnitVectors(_z, p.fdir));
      lit.push(p);
    }
    lit.sort((a, b) => a.hands.R.distanceToSquared(_cam) - b.hands.R.distanceToSquared(_cam));
    spots.forEach((l, i) => {
      const p = lit[i];
      l.intensity = p ? 40 : 0;
      if (!p) return;
      l.position.copy(p.hands.R);
      l.target.position.copy(p.hands.R).add(p.fdir);
      l.target.updateMatrixWorld();
    });
  }
  // the baboon game: hide an ape (it is the baboon: a monster stands there instead) or make it a ghost
  function setLook(nr, look = {}) {
    const p = players.get(nr);
    if (!p || (!!p.look.hidden === !!look.hidden && !!p.look.ghost === !!look.ghost)) return;
    p.look = { hidden: !!look.hidden, ghost: !!look.ghost };
    const apply = () => {
      if (!p.ape) return;
      p.ape.rig.visible = !p.look.hidden;
      for (const c of p.head.children) c.visible = !p.look.hidden;   // (the voice hangs here too: hiding it doesn't mute it)
      const m = p.ape.bodyMat;   // this ape's own coat: see-through for a ghost
      m.transparent = p.look.ghost; m.opacity = p.look.ghost ? 0.28 : 1; m.depthWrite = !p.look.ghost; m.needsUpdate = true;
      p.tag.visible = !p.look.hidden;
    };
    apply();
    if (!p.ape) kitReady.then(apply);
  }

  function clear() { for (const nr of [...players.keys()]) remove(nr); }

  return { add, remove, push, step, clear, players, kitReady, setLook, headOf: (nr) => (players.get(nr) ?? add(nr)).head };
}
