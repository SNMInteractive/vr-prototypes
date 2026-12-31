// Other players' apes: the same rigged ape as yours (assets/ape-player.glb), one clone each in its own
// coat colour. Each player's game solves its own arms (index.html updateApe / posePlayerArm) and sends
// the result: the head pose, the local matrices of the body and arm bones (chest, belly, upper arms,
// forearms, hands) and the finger curls, so a remote ape always matches what that player sees in the
// mirror, whatever the arm solver does. The jaw and the tongue follow their voice level; the neck bends
// and the mouth has a roof, a floor and a tongue as yours does (index.html). Updates are timed by the
// sender's clock and played back a little late (smooth.js picks how late from the connection), blended
// between packets, so the apes move smoothly even when packets come in bunches.
// Numbers come as integers to keep messages short (net.js myPose): positions in mm, rotations x 10000,
// curls and the jaw x 100.
// They also send where their hands are (the baboon game needs them, and poses a remote baboon from them)
// and their flashlight: the torch in their hand with its lit glass and glare (look/torch.js) and a faint beam for
// everyone, and real light from the two nearest.
import * as THREE from 'three';
import { letters, handLine, daub, MARKER } from '../look/handmade.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { shrinkPlayerHands } from '../look/hands.js';
import { loadTorch, TORCH_IN_FIST } from '../look/torch.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { graftUniforms, setGraft } from '../gore/graft.js';
import { Timeline, bracket, lerpN, nlerpQ } from './smooth.js';
export const COATS = [0xd8643a, 0x48a858, 0xc8a832, 0x9a5ad0, 0x3aa8c8, 0xd05088, 0x8a6a4a, 0xe0e0e8];
const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
// the bones each player sends (local matrices, 12 numbers each), in this order (net.js sends the same list)
// The forearm twist bones (ftwist_*) come last: an older client sends 8 and the twist bones stay at rest.
export const BONES = ['chest', 'belly', 'upperarm_L', 'forearm_L', 'hand_L', 'upperarm_R', 'forearm_R', 'hand_R', 'ftwist_L', 'ftwist_R'];

// a flashlight beam: a long faint cone from the hand (the light itself comes from a small pool of spot lights)
const BEAM_GEO = new THREE.ConeGeometry(0.9, 7, 18, 1, true).translate(0, -3.5, 0).rotateX(Math.PI / 2);   // apex at 0, opening along -z (the way the light points)
const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true });   // (see-through and two-sided: one pass, see map.js)
const _q4 = new Float32Array(4);
const newState = () => ({ hp: new THREE.Vector3(), hq: new THREE.Quaternion(), k: null, km: 0, c: null, j: 0, w: null, wq: null, f: 0, fd: null });

export function createRemoteApes(G) {
  const players = new Map();   // actorNr -> player
  const spots = G.friendLights;   // spot lights for the nearest remote flashlights: always in the scene (off = 0), so the light count never changes
  let kit = null;
  const kitReady = Promise.all([
    new GLTFLoader().loadAsync('assets/ape-player.glb'),
    fetch('assets/ape-player.json').then((r) => r.json()),
  ]).then(([gltf, info]) => {
    shrinkPlayerHands(gltf.scene, info);   // (the same smaller hands as yours)
    // the vertex colours become (AO grey, tone) once, on the shared geometry every clone uses
    gltf.scene.traverse((o) => { if (o.isSkinnedMesh && /^SM_ApePlayer_hand_[LR]$/.test(o.name) && !info.wrist) G.taperWristCuff?.(o); });   // (no fur ball at the wrist)
    gltf.scene.traverse((o) => { if (o.isMesh && o.geometry.attributes.color && !o.name.startsWith('SM_ApeEye') && !o.parent?.name?.startsWith('SM_ApeEye') && o.material.name !== 'MAT_Ape_Mouth') G.splitTone(o.geometry); });
    G.setApeHead?.(info);   // the head's mouth and neck sizes (the same model as yours)
    kit = { scene: gltf.scene, info, mouthMat: G.furLambert(G.APE_MOUTH, G.SKIN_TEX, 9) };
    for (const p of players.values()) if (!p.ape) { p.ape = buildApe(p); showApe(p); }
  }).catch((e) => console.warn('remote apes: player model did not load', e));

  function label(nr, color) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const x = c.getContext('2d');
    handLine(x, 30, 33, 226, 31, 40, 'rgba(12,10,9,0.72)', nr);   // a swipe of paint, the coat's colour, the name
    daub(x, 46, 32, 13, color, nr);
    letters(x, `ape ${nr}`, 142, 32, 36, { font: MARKER, color: '#f3ead2', maxW: 150 });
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
    const p = { nr, color, group, head, tag, beam, snaps: [], tl: new Timeline(), st: newState(), ape: null, seen: 0, hands: null, flash: 0, fdir: new THREE.Vector3(0, 0, -1), look: {} };
    players.set(nr, p);
    if (kit) p.ape = buildApe(p);
    return p;
  }

  function remove(nr) {
    const p = players.get(nr);
    if (!p) return;
    G.spatter?.removeHost(nr);
    p.group.removeFromParent();
    p.beam.removeFromParent();
    if (p.ape) for (const m of p.ape.meshes) G.lods?.drop(m);
    p.torch?.removeFromParent();
    p.tag.material.map.dispose();
    // (only what this ape has for itself: its fur's picture is every ape's, and yours, and had to be sent again)
    p.group.traverse((o) => { if (o.isSkinnedMesh) o.skeleton.dispose(); });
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
    const graft = graftUniforms();   // the arms they stole (gore/graft.js)
    const body = G.toneMat(p.color, undefined, undefined, false, false, G.CLEAN, G.PLAYER_TONE_TEX), bodyIn = G.toneMat(p.color, undefined, undefined, true, false, G.CLEAN, G.PLAYER_TONE_TEX, graft);
    const handMat = G.toneMat(p.color, undefined, undefined, false, true, null, undefined, graft);   // the hands carry blood stains (index.html HAND BLOOD)
    const bones = {}, handMeshes = {};
    root.traverse((o) => {
      if (o.isBone) bones[o.name] = o;
      if (!o.isMesh || o.name.startsWith('SM_ApeEye') || o.parent?.name?.startsWith('SM_ApeEye')) return;
      if (o.material.name === 'MAT_Ape_Mouth') { o.material = kit.mouthMat; return; }
      if (o.material.name === 'MAT_Ape_Teeth') { o.material = G.TEETH_MAT; return; }
      if (o.name === 'SM_ApePlayer_body') G.flattenBodyNeck(o.geometry);   // keeps the body's neck out of the mouth
      let hp = o; while (hp && !/^SM_ApePlayer_hand_[LR]$/.test(hp.name)) hp = hp.parent;
      if (hp) { o.material = handMat; handMeshes[hp.name.slice(-1)] = o; }
      else o.material = o.name === 'SM_ApePlayer_body' ? bodyIn : body;   // (dark fur inside the open wrist ends)
      if (hp || o.material === bodyIn) G.graftWeights(o);
    });
    const headG = p.head;
    headG.scale.setScalar(G.APE_SCALE ?? 1);   // drawn smaller, like ours (index.html APE_SCALE); their chest bone carries the body's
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
    } else mouthParts = info.head.flat ? G.FLAT_MOUTH : G.buildApeTongue(headG, info.head.tongue);   // the jaw is in the head's skin (index.html)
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
      sides[S] = { fingers, hand: bones[`hand_${S}`] };
    }
    const chest = bind('chest');
    const chestRel = new THREE.Matrix4().compose(chest.pos.clone().sub(eyesB), chest.quat, ONE);
    const headSk = G.skinApeNeck(head, bones.chest, chestRel, jaw);   // the neck bends between the head and the body
    const talk = G.makeTalk ? G.makeTalk(headG, jawG, mouthParts, headSk) : null;   // the mouth stretches open as they talk
    const cos = G.dressApe ? G.dressApe({ headG, chestBone: bones.chest, chestRel }) : null;   // hat, glasses, badge (cosmetics.js)
    const skins = [headSk];
    rig.traverse((o) => { if (o.isSkinnedMesh && (o.material === body || o.material === bodyIn)) skins.unshift(o); });
    G.spatter?.addHost(p.nr, skins, [body, bodyIn], () => p.group.visible && !p.look.hidden && !p.look.ghost);   // blood lands on them (gore/spatter.js)
    // not drawn when they are out of the picture: a ball round the head and hands (three would measure the T-pose)
    const meshes = [headSk];
    rig.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
    for (const m of meshes) { m.boundingSphere = new THREE.Sphere(); m.frustumCulled = true; }
    // simpler from a few metres off; the head keeps its face
    rig.traverse((o) => { if (o.isSkinnedMesh && o.material === bodyIn) G.lods?.add(o, { where: (v) => headG.getWorldPosition(v) }); });
    return { meshes, sides, jaw: jawG, headSk, mouth: mouthParts, talk, bones, rig, chestRel, bodyMat: body, bodyIn, handMat, handMeshes, cos, graft };
  }

  // ---------- posing: copy the sender's bone matrices, curl the fingers ----------
  const _yawQ = new THREE.Quaternion(), _fwd = new THREE.Vector3(), _torsoM = new THREE.Matrix4(), _tm2 = new THREE.Matrix4();
  const _bd = new THREE.Vector3(), _bq = new THREE.Quaternion(), _bq2 = new THREE.Quaternion();
  function poseApe(A, st) {
    if (A.talk) A.talk(st.j);   // the mouth stretches open, the tongue comes out, the eyes grow
    else { A.jaw.rotation.x = -0.5 * st.j; A.mouth.set(st.j); }
    if (st.k) {
      BONES.forEach((name, i) => {
        const b = A.bones[name], m = st.k, o = i * 12;
        if (!b || !(st.km & (1 << i))) return;
        b.matrixAutoUpdate = false;
        const e = b.matrix.elements;
        e[0] = m[o]; e[1] = m[o + 1]; e[2] = m[o + 2]; e[4] = m[o + 3]; e[5] = m[o + 4]; e[6] = m[o + 5];
        e[8] = m[o + 6]; e[9] = m[o + 7]; e[10] = m[o + 8]; e[12] = m[o + 9]; e[13] = m[o + 10]; e[14] = m[o + 11];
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
  const _ball = new THREE.Vector3(), _far = new THREE.Vector3(), _toMesh = new THREE.Matrix4();
  function ballRound(p) {   // (after the head has been put in its place)
    const A = p.ape;
    p.head.updateWorldMatrix(true, false);
    _ball.setFromMatrixPosition(p.head.matrixWorld);
    let r = 1.1;
    for (const S of ['L', 'R']) r = Math.max(r, _far.setFromMatrixPosition(A.sides[S].hand.matrixWorld).distanceTo(_ball) + 0.35);
    for (const m of A.meshes) {
      m.updateWorldMatrix(true, false);
      m.boundingSphere.center.copy(_ball).applyMatrix4(_toMesh.copy(m.matrixWorld).invert());
      m.boundingSphere.radius = r / Math.max(1e-3, Math.cbrt(Math.abs(m.matrixWorld.determinant())));
    }
  }

  // ---------- network snapshots -> interpolated state ----------
  const now = () => performance.now() / 1000;
  const scaled = (a, f) => (a ? Float32Array.from(a, (v) => v / f) : null);
  // every message from a player (bodies-only ones too) sets their clock; poses go in their buffer
  function push(nr, d) {
    const p = players.get(nr) ?? add(nr);
    const t = (d.t ?? 0) / 1000, n = now();
    p.tl.observe(t, n);
    p.seen = n;
    if (d.col != null && d.col !== p.color) setColor(p, d.col);   // their coat (the lobby's dye station)
    if (!d.h) return;   // a body-only update (desktop player)
    const last = p.snaps[p.snaps.length - 1];
    if (last && t <= last.t) return;   // (a repeat: the clock must only move on)
    const h = scaled(d.h, 1e4);
    h[0] *= 10; h[1] *= 10; h[2] *= 10;   // positions came in mm
    p.cos = d.cos | 0;   // what their ape wears (cosmetics.js bits)
    p.aw = d.aw | 0;     // what they hold in the Arena, and whether they can be hit (arena/game.js)
    p.mon = d.mon | 0;   // the monster they have equipped (baboon/monsters.js nr)
    p.pd = d.pd | 0;     // playing dead (baboon/playdead.js): no name over it
    p.ga = d.ga ?? null;   // the arms they stole: the fur of the left and the right one (gore/graft.js)
    p.sc = d.sc | 0;     // the Bonegrin scanner in their hand (baboon/scanner.js)
    p.snaps.push({ t, h, k: scaled(d.k, 1e4), km: d.km ?? 0, c: scaled(d.c || [], 100), j: (d.j || 0) / 100, w: scaled(d.w, 1000), wq: scaled(d.wq, 1e4), f: d.f || 0, fd: d.fd ? scaled(d.fd, 100) : null });
    if (p.snaps.length > 40) p.snaps.shift();
  }
  // the sender time to show this player at (also for the dummies they carry: net.js)
  function renderTime(nr) { return players.get(nr)?.renderT ?? -Infinity; }
  function blend(out, a, b, k) {
    if (!a || !b) return a || b ? Float32Array.from(a || b) : null;
    if (!out || out.length !== a.length) out = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) out[i] = a[i] + ((b[i] ?? a[i]) - a[i]) * k;
    return out;
  }
  function sample(p) {
    const { a, b, k } = bracket(p.snaps, p.renderT), st = p.st;
    const kb = Math.min(k, 1.5);   // bones and fingers: only a little past the last packet
    st.hp.set(lerpN(a.h[0], b.h[0], k), lerpN(a.h[1], b.h[1], k), lerpN(a.h[2], b.h[2], k));
    nlerpQ(_q4, 0, a.h, b.h, 3, k);
    st.hq.set(_q4[0], _q4[1], _q4[2], _q4[3]);
    st.km = a.km & b.km;
    st.k = a.k && b.k ? (st._k = blend(st._k, a.k, b.k, kb)) : null;
    st.c = st._c = blend(st._c, a.c, b.c, Math.min(k, 1));
    st.j = lerpN(a.j, b.j, Math.min(k, 1));
    st.w = a.w && b.w ? (st._w = blend(st._w, a.w, b.w, k)) : null;
    if (a.wq && b.wq) {
      st.wq = st._wq ?? (st._wq = new Float32Array(8));
      nlerpQ(st.wq, 0, a.wq, b.wq, 0, k);
      nlerpQ(st.wq, 4, a.wq, b.wq, 4, k);
    } else st.wq = null;
    st.f = b.f;
    st.fd = b.fd;
    return st;
  }

  // your eyes inside their ape (you both stand on the spawn point, or walk through them): it is hidden till
  // you step out, so you never look at the inside of their head or body
  const _eye = new THREE.Vector3();
  function eyesInside(hp) {
    const dy = THREE.MathUtils.clamp(hp.y - _eye.y, 0, 0.75);   // their head down to their hips
    return _eye.distanceToSquared(_fwd.set(hp.x, hp.y - dy, hp.z)) < 0.3 * 0.3;
  }
  function step(dt) {
    const n = now();
    G.camera.getWorldPosition(_eye);
    for (const p of players.values()) {
      p.renderT = p.tl.renderTime(n, dt);
      const st = p.snaps.length ? sample(p) : null;
      const live = st && n - p.seen < 3;   // no updates for 3 s (headset off, desktop): hide the ape
      p.group.visible = !!live;
      if (!live) continue;
      p.head.position.copy(st.hp);
      p.head.quaternion.copy(st.hq);
      const inside = eyesInside(st.hp);
      if (inside !== !!p.inside) { p.inside = inside; showApe(p); }
      p.tag.position.copy(st.hp).y += 0.3;
      p.tag.visible = !p.look.hidden && !p.pd;
      if (p.ape?.cos && p.worn !== (p.cos | 0)) p.ape.cos.set(p.worn = p.cos | 0).then(() => showApe(p));   // (asked once: a mask with two things in one place is not worn as it came; and a new hat on a hidden ape is hidden too)
      if (p.ape && p.ape.gaWas !== String(p.ga)) { p.ape.gaWas = String(p.ga); ['L', 'R'].forEach((S, i) => setGraft(p.ape.graft, S, p.ga?.[i] >= 0 ? p.ga[i] : null)); }
      if (p.ape) { poseApe(p.ape, st); ballRound(p); }
      if (p.ape && G.dryHand) for (const S of ['L', 'R']) G.dryHand(p.ape.handMeshes[S]?.userData.stain, dt);
      if (st.w) {
        p.hands = p.hands ?? { L: new THREE.Vector3(), R: new THREE.Vector3() };
        p.hands.L.fromArray(st.w, 0);
        p.hands.R.fromArray(st.w, 3);
        p.handQ = p.handQ ?? { L: new THREE.Quaternion(), R: new THREE.Quaternion() };
        if (st.wq) { p.handQ.L.fromArray(st.wq, 0); p.handQ.R.fromArray(st.wq, 4); }
        p.curls = p.curls ?? { L: {}, R: {} };
        ['L', 'R'].forEach((S, n) => { const c = p.curls[S]; c.index = st.c[n * 3] ?? 0; c.big = st.c[n * 3 + 1] ?? 0; c.thumb = st.c[n * 3 + 2] ?? 0; });
      } else p.hands = null;
      p.flash = p.hands ? st.f : 0;   // 1: in the right hand, 2: in the left
      if (st.fd) p.fdir.set(st.fd[0], st.fd[1], st.fd[2]).normalize();
    }
    stepFlashlights();
  }
  // The torch and its beam for every lit flashlight, real light for the nearest few. The torch sits in their fist as
  // yours does in yours; light and beam start at its glass (at the hand until the model has loaded).
  let torchModel = null;
  loadTorch().then((m) => { torchModel = m; }).catch(() => {});   // (index.html says so)
  const _cam = new THREE.Vector3(), _fq = new THREE.Quaternion(), _z = new THREE.Vector3(0, 0, -1);
  function stepFlashlights() {
    G.camera.getWorldPosition(_cam);
    const lit = [];
    for (const p of players.values()) {
      const on = p.group.visible && !!p.flash && !p.look.hidden;   // (true or false: three.js draws a thing whose visible is 0)
      p.beam.visible = on;
      if (p.torch) p.torch.visible = on && !p.inside;
      if (!on) continue;
      const S = p.flash === 2 ? 'L' : 'R', at = (p.lens ??= new THREE.Vector3()).copy(p.hands[S]);
      if (torchModel) {
        if (!p.torch) G.scene.add(p.torch = torchModel.make());
        p.torch.visible = !p.inside;
        p.torch.quaternion.copy(p.handQ[S]);
        p.torch.position.copy(TORCH_IN_FIST).applyQuaternion(p.handQ[S]).add(at);
        at.copy(torchModel.light).applyQuaternion(p.handQ[S]).add(p.torch.position);
      }
      p.beam.position.copy(at);
      p.beam.quaternion.copy(_fq.setFromUnitVectors(_z, p.fdir));
      lit.push(p);
    }
    lit.sort((a, b) => a.lens.distanceToSquared(_cam) - b.lens.distanceToSquared(_cam));
    spots.forEach((l, i) => {
      const p = lit[i];
      l.intensity = p ? 40 : 0;
      if (!p) return;
      l.position.copy(p.lens);
      l.target.position.copy(p.lens).add(p.fdir);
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
      showApe(p);
      for (const m of [p.ape.bodyMat, p.ape.bodyIn, p.ape.handMat]) {   // this ape's own coat: see-through for a ghost
        m.transparent = p.look.ghost; m.opacity = p.look.ghost ? 0.28 : 1; m.depthWrite = !p.look.ghost; m.forceSinglePass = true; m.needsUpdate = true;
      }
      p.tag.visible = !p.look.hidden;
    };
    apply();
    if (!p.ape) kitReady.then(apply);
  }

  function showApe(p) {   // hidden: it is the baboon (a monster stands there instead), or your eyes are inside it
    if (!p.ape) return;
    const show = !p.look.hidden && !p.inside;
    p.ape.rig.visible = show;
    for (const c of p.head.children) c.visible = show;   // (the voice hangs here too: hiding it doesn't mute it)
  }

  // a new coat colour: the body material and the name tag
  function setColor(p, color) {
    p.color = color;
    if (p.ape) { p.ape.bodyMat.color.setHex(color); p.ape.bodyIn.color.setHex(color); p.ape.handMat.color.setHex(color); }
    const tag = label(p.nr, color);
    tag.position.copy(p.tag.position);
    tag.visible = p.tag.visible;
    p.tag.material.map.dispose();
    p.group.remove(p.tag);
    p.group.add(tag);
    p.tag = tag;
  }

  function clear() { for (const nr of [...players.keys()]) remove(nr); }

  // blood on another player's hand: splats in their hand bone's frame (mm, amount x100), see NET.onHandBlood
  const _hb = new THREE.Vector3();
  function handBlood(nr, data) {
    const p = players.get(nr);
    if (!p?.ape || !Array.isArray(data)) return;
    for (let i = 0; i + 5 < data.length; i += 6) {
      const S = data[i] ? 'R' : 'L', mesh = p.ape.handMeshes[S], bone = p.ape.bones[`hand_${S}`];
      if (!mesh || !bone || !G.stainHand) continue;
      bone.updateWorldMatrix(true, false);
      _hb.set(data[i + 1] / 1000, data[i + 2] / 1000, data[i + 3] / 1000).applyMatrix4(bone.matrixWorld);
      G.stainHand(G.handStain(mesh), _hb, data[i + 4] / 1000, data[i + 5] / 100);
    }
  }
  return { add, remove, push, step, clear, players, kitReady, get info() { return kit?.info ?? null; }, setLook, renderTime, handBlood, headOf: (nr) => (players.get(nr) ?? add(nr)).head };
}
