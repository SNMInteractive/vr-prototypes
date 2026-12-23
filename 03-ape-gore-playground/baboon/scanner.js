// The Bonegrin scanner (Shady's own model, assets/scanner.glb, made in Blender): it lies on a table at the
// spawn on Bonegrin's map. Squeeze grip near it to pick it up (either hand); it sits in your fist like a
// pistol, the index finger on the trigger. Pull the trigger to scan: a faint scanning sound, a pulse runs out
// over the ground, and then Bonegrin shows through the walls as a red glow with a beam of light over it for
// a few seconds, while the scanner's screen points at it and says how far it is.
// Three scans a match (a round with players; alone: each life). With none left, the trigger only gets a
// quiet "wrong" buzz. Let go of grip and it drops (you can pick it up again; left lying 20 s it's gone).
// The table always has one for anybody (Shady, Dec 14: "so many players could pick it up, it respawns"): take
// it and another appears in the dock; you can only have one, though. Other players see the scanner in your
// hand (net.js sends sc with your pose: which hand, and its tilt), where you drop it and when you scan
// (game messages scd / scg / scs). Bonegrin has none.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const SCANS = 3;               // per match
const SCAN_TIME = 1.25;        // s of scanning before Bonegrin shows
const REVEAL_TIME = 6;         // s it shows for (fades out over the last 1.5 s)
const S = 0.066;               // model units -> m: about 22 cm long, a 12 cm handle (Shady: "fittable in the player's hand")
const REACH = 0.16;            // m from your hand to the scanner to pick it up
// model frame (Shady's file): barrel along +z (orange lens at +z), handle hanging down (-y) at the back
// (z -1.25..-0.59, x centre 0.8), screen standing up on top, facing back (-z) at the holder.
const GRIP_AT = new THREE.Vector3(0.8, -1.06, -0.92);   // the middle of the fist on the handle, just under the body
const CENTER = new THREE.Vector3(0.8, 0, 0.12);         // the body's middle (for reaching and resting)
const SIDE = 0.875;                                     // half its width: lying on its side, its middle is this high
const SCREEN = { x: 0.805, y: 0.78, w: 1.37, h: 0.94, z: -0.478 };   // the screen's lit panel

export function createScanner({ G, map, sound, canUse, target, say }) {
  const group = map.group;
  const _r = new THREE.Vector3(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();

  // ---------- the table, right of the spawn ----------
  const TABLE = { x: 1.55, z: 20.1, w: 0.95, d: 0.55, top: 0.46 };
  {
    const wood = map.MAT.wood, legGeo = new THREE.BoxGeometry(0.06, TABLE.top - 0.05, 0.06);
    const top = new THREE.Mesh(new THREE.BoxGeometry(TABLE.w, 0.05, TABLE.d), wood);
    top.position.set(TABLE.x, TABLE.top - 0.025, TABLE.z);
    group.add(top);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, wood);
      leg.position.set(TABLE.x + sx * (TABLE.w / 2 - 0.06), (TABLE.top - 0.05) / 2, TABLE.z + sz * (TABLE.d / 2 - 0.06));
      group.add(leg);
    }
    map.colliders.push({ min: new THREE.Vector3(TABLE.x - TABLE.w / 2, 0, TABLE.z - TABLE.d / 2), max: new THREE.Vector3(TABLE.x + TABLE.w / 2, TABLE.top, TABLE.z + TABLE.d / 2) });
    // a little sign on the table's front edge, facing the spawn
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const x = c.getContext('2d');
    x.fillStyle = '#16120e'; x.fillRect(0, 0, 512, 96);
    x.strokeStyle = '#5a4630'; x.lineWidth = 6; x.strokeRect(3, 3, 506, 90);
    x.textAlign = 'center'; x.fillStyle = '#7cf0ff'; x.font = 'bold 40px monospace'; x.fillText('BONEGRIN SCANNER', 256, 44);
    x.fillStyle = '#d8c8b0'; x.font = 'bold 20px monospace'; x.fillText('GRIP: TAKE · TRIGGER: SCAN · 3 PER MATCH', 256, 78);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(TABLE.w * 0.92, TABLE.w * 0.92 * 96 / 512), new THREE.MeshBasicMaterial({ map: tex }));
    sign.position.set(TABLE.x, TABLE.top - 0.09, TABLE.z + TABLE.d / 2 + 0.004);
    group.add(sign);
  }
  // On the table it stands in a dock, upright with its handle in the slot, the screen turned to the spawn
  // and the lens away from it. Three lights on the dock show the scans left.
  const DOCK = { x: TABLE.x - 0.08, z: TABLE.z, h: 0.065 };
  const DOCK_YAW = Math.atan2(DOCK.x - 0, DOCK.z - 22);   // (the spawn is at x 0, z 22)
  const dockLeds = [];
  {
    const dock = new THREE.Group();
    dock.position.set(DOCK.x, TABLE.top, DOCK.z);
    dock.rotation.y = DOCK_YAW;
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.09, DOCK.h, 0.085), new THREE.MeshLambertMaterial({ color: 0x1c1c22 }));
    base.position.y = DOCK.h / 2;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.012, 0.12), new THREE.MeshLambertMaterial({ color: 0x2a1060 }));
    foot.position.y = 0.006;
    dock.add(base, foot);
    for (let i = 0; i < SCANS; i++) {   // on the side facing the spawn (the dock's -z, like the screen)
      const led = new THREE.Mesh(new THREE.CircleGeometry(0.007, 10), new THREE.MeshBasicMaterial({ color: 0x5cff9a, toneMapped: false }));
      led.position.set((i - 1) * 0.022, DOCK.h * 0.55, -0.0426);
      led.rotation.y = Math.PI;
      dock.add(led);
      dockLeds.push(led);
    }
    group.add(dock);
  }

  // ---------- the props: origin = the middle of the fist ----------
  // yours (with the live screen), the one in the table's dock, other players' (a plain lit screen)
  const loaded = new GLTFLoader().loadAsync('assets/scanner.glb').then((gltf) => {
    const m = gltf.scene;
    m.traverse((o) => { if (o.isMesh) { o.material.side = THREE.FrontSide; if (G.envMap && o.material.isMeshStandardMaterial) { o.material.envMap = G.envMap; o.material.envMapIntensity = 0.6; } } });
    return m;
  }).catch((e) => { console.warn('scanner model not loaded, the simple one stays', e); return null; });
  const plainScr = document.createElement('canvas'); plainScr.width = 256; plainScr.height = 176;
  const plainTex = new THREE.CanvasTexture(plainScr); plainTex.colorSpace = THREE.SRGBColorSpace;
  {
    const x = plainScr.getContext('2d');
    x.fillStyle = '#04151a'; x.fillRect(0, 0, 256, 176);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#7cf0ff'; x.font = 'bold 30px monospace'; x.fillText('SCANNER', 128, 66);
    x.fillStyle = '#d8c8b0'; x.font = 'bold 15px monospace'; x.fillText('BONEGRIN TRACKER', 128, 104);
  }
  const lensMat = () => new THREE.MeshBasicMaterial({ color: 0x7cf0ff, transparent: true, opacity: 0, toneMapped: false, fog: false, depthWrite: false });
  const standMats = [new THREE.MeshLambertMaterial({ color: 0x4a1aa0 }), new THREE.MeshLambertMaterial({ color: 0x2a2a2a })];
  function makeProp(tex, name) {
    const prop = new THREE.Group();
    prop.name = name;
    const holder = new THREE.Group();    // the model, scaled, with GRIP_AT at the prop's origin
    holder.scale.setScalar(S);
    holder.position.copy(GRIP_AT).multiplyScalar(-S);
    prop.add(holder);
    // the screen: a canvas laid over the model's panel (its own picture said "Scan 98%")
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false }));
    screen.position.set(SCREEN.x, SCREEN.y, SCREEN.z);
    screen.rotation.y = Math.PI;   // faces -z, at the holder
    holder.add(screen);
    // the lens lights up while it scans
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20), lensMat());
    lens.position.set(0.805, -0.03, 1.81);
    holder.add(lens);
    // until the model is in: a simple box and grip (so it works even if the file fails)
    const stand = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.8, 3.1), standMats[0]); body.position.set(0.8, 0, 0);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.7, 0.65), standMats[1]); handle.position.set(0.8, -0.95, -0.92);
    stand.add(body, handle);
    holder.add(stand);
    loaded.then((m) => { if (!m) return; stand.removeFromParent(); holder.add(m.clone()); });
    prop.userData = { holder, lens };
    return prop;
  }
  const scr = document.createElement('canvas'); scr.width = 256; scr.height = 176;
  const scrTex = new THREE.CanvasTexture(scr); scrTex.colorSpace = THREE.SRGBColorSpace;
  const prop = makeProp(scrTex, 'BonegrinScanner');   // yours
  const { holder, lens: lensGlow } = prop.userData;
  const dockProp = makeProp(plainTex, 'DockScanner');   // the table's: always one for whoever comes
  group.add(dockProp);
  dockProp.quaternion.setFromAxisAngle(_v.set(0, 1, 0), DOCK_YAW);
  dockProp.position.set(DOCK.x, TABLE.top + 0.006 + (1.81 + GRIP_AT.y) * S, DOCK.z);   // the handle's foot on the slot's floor

  // ---------- state ----------
  // owned: you have a scanner (in your hand or lying where you dropped it); lyingT: how long it's lain there
  const st = { charges: SCANS, hand: null, owned: false, lyingT: 0, phase: 'idle', t: 0, falling: false, vel: new THREE.Vector3(), trig: new Map(), msg: null, msgT: 0, drawT: 0, target: null, respawnT: 0, refuseT: 0 };
  const LIE_TIME = 20, RESPAWN_TIME = 1.5;

  // yours is gone (back to nobody): a new match, you died, it lay too long, it fell off the map
  function putOnTable() {
    if (st.hand) letGo(st.hand, true);
    if (st.owned && !st.hand) G.NET?.sendGame?.({ k: 'scg' });
    prop.removeFromParent();
    st.owned = false;
    st.falling = false;
  }
  // lying on its side at p (its middle), the barrel pointing along yaw
  function restPose(p, yaw, obj = prop) {
    obj.quaternion.setFromAxisAngle(_r.set(0, 1, 0), yaw).multiply(_q.setFromAxisAngle(_r.set(0, 0, 1), Math.PI / 2));
    const off = _r.copy(CENTER).sub(GRIP_AT).multiplyScalar(S).applyQuaternion(obj.quaternion);
    obj.position.copy(p).sub(off);
    obj.updateMatrixWorld(true);
  }
  const centerWorld = (out, obj = prop) => out.copy(CENTER).sub(GRIP_AT).multiplyScalar(S).applyQuaternion(obj.getWorldQuaternion(_q2)).add(obj.getWorldPosition(_v2));

  // the model's axes in the fist (WebXR grip space: -Z up the handle past the thumb, +Y back along the
  // forearm, fingers forward -Y): handle (model -y) down the fist (+Z), barrel (model +z) forward (-Y),
  // screen at you (+Y)
  const BASE = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0)));
  const DEFAULT_TILT = 0.5;   // rad the barrel leans up from the fingers' line (a pistol's grip angle)
  function holdPose(h) {
    // point the barrel along the controller's pointing ray when we can see it, so it aims where you point
    let tilt = DEFAULT_TILT;
    if (h.ctrl && h.source) {
      h.grip.updateMatrixWorld(); h.ctrl.updateMatrixWorld();
      _m.copy(h.grip.matrixWorld).invert().multiply(h.ctrl.matrixWorld);
      _v.set(0, 0, -1).transformDirection(_m);   // the ray in grip space
      const a = Math.atan2(-_v.z, -_v.y);          // from -Y toward -Z
      if (Number.isFinite(a) && Math.hypot(_v.y, _v.z) > 0.5) tilt = THREE.MathUtils.clamp(a, 0.15, 0.75);
    }
    st.tilt = tilt;
    prop.quaternion.setFromAxisAngle(_v.set(1, 0, 0), tilt).multiply(BASE);
    prop.position.set(0, 0, 0);
  }

  function grab(h) {
    if (st.hand === h || !canUse()) return false;
    const reach = REACH * (G.playerForm?.scale ?? 1);
    if (st.owned) {   // yours, lying where you dropped it: pick it up again
      if (!st.hand && prop.parent === group && centerWorld(_v).distanceTo(h.pos) < reach) { G.NET?.sendGame?.({ k: 'scg' }); return take(h); }
      if (dockProp.visible && centerWorld(_v, dockProp).distanceTo(h.pos) < reach) {   // one each
        if (st.refuseT <= 0) { st.refuseT = 1.2; sound('nope', h.pos, 0.22, 1, 0.8); G.pulse(h, 0.2, 50); say?.('YOU HAVE A SCANNER', 'ONE EACH', 1.6, '#ffb040'); }
        return true;   // (handled: the hand doesn't grab anything else there)
      }
      return false;
    }
    if (!dockProp.visible || centerWorld(_v, dockProp).distanceTo(h.pos) > reach) return false;
    dockProp.visible = false;   // a new one comes up in the dock in a moment
    st.respawnT = RESPAWN_TIME;
    st.owned = true;
    return take(h);
  }
  function take(h) {
    st.lyingT = 0;
    st.hand = h;
    st.falling = false;
    h.grip.add(prop);
    holdPose(h);
    st.trig.set(h, true);   // a trigger already down doesn't scan
    G.pulse(h, 0.35, 40);
    sound('blip', h.pos, 0.25, 0.8, 0.6);
    // the torch is in this hand: it moves to the other one
    if (G.flashlight.on && G.flashlight.hand === h) G.setFlashlight(true, true);
    draw();
    return true;
  }
  function letGo(h, quiet) {
    if (st.hand !== h) return false;
    prop.getWorldPosition(_v);
    prop.getWorldQuaternion(_q);
    group.add(prop);
    prop.position.copy(_v);
    prop.quaternion.copy(_q);
    st.vel.copy(h.vel ?? _v2.set(0, 0, 0)).multiplyScalar(0.9);
    if (st.vel.length() > 8) st.vel.setLength(8);
    st.falling = true;
    st.lyingT = 0;
    st.hand = null;
    if (!quiet && G.flashlight.on && G.flashlight.hand !== (G.hands.find((x) => x.handedness === 'right') ?? G.hands[1])) G.setFlashlight(true, true);   // the torch back in your right hand
    return true;
  }
  const release = (h) => letGo(h, false);
  // falling after you let go: onto the ground or whatever is under it, then it lies on its side
  function stepFall(dt) {
    st.vel.y -= 9.8 * dt;
    prop.position.addScaledVector(st.vel, dt);
    centerWorld(_v);
    const g = map.groundAt(_v.x, _v.z, _v.y + 0.25);
    if (_v.y - SIDE * S <= g && st.vel.y <= 0) {
      if (g < -1) { putOnTable(); return; }   // off the map: gone (the table has one)
      _v2.set(0, 0, 1).applyQuaternion(prop.quaternion);
      restPose(_v.set(_v.x, g + SIDE * S + 0.002, _v.z), Math.atan2(_v2.x, _v2.z));
      st.falling = false;
      sound('thunk', _v, 0.35, 1, 1.2);
      prop.getWorldPosition(_v2);
      G.NET?.sendGame?.({ k: 'scd', p: [_v2.x, _v2.y, _v2.z].map(r3), q: [prop.quaternion.x, prop.quaternion.y, prop.quaternion.z, prop.quaternion.w].map(r3) });
    }
    if (prop.position.y < -5) putOnTable();
  }

  // ---------- scanning ----------
  function pull(h) {
    if (st.phase === 'scan') return;
    if (st.charges <= 0) { sound('nope', h.pos, 0.3, 1, 0.8); G.pulse(h, 0.25, 60); flash('NO SCANS', 'LEFT THIS MATCH', '#ff5040'); return; }
    if (!target()) { sound('nope', h.pos, 0.25, 1.1, 0.8); flash('NO SIGNAL', 'NOTHING TO FIND', '#ffb040'); return; }
    st.charges--;
    st.phase = 'scan';
    st.t = 0;
    hideReveal();
    sound('scan', h.pos, 0.3, 1, 0.7);
    G.NET?.sendGame?.({ k: 'scs' });   // the others see your lens light up and hear it, faintly
    G.pulse(h, 0.2, 80);
    startPulse(h.pos);
  }
  function flash(a, b, color) { st.msg = [a, b, color]; st.msgT = 1.6; draw(); }

  // the pulse: a ring running out over the ground from you
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 64), new THREE.MeshBasicMaterial({ color: 0x7cf0ff, transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  group.add(ring);
  function startPulse(p) {
    ring.position.set(p.x, map.groundAt(p.x, p.z, p.y) + 0.05, p.z);
    ring.visible = true;
  }
  // Bonegrin through the walls: a red glow over its skin, and a beam of light standing on it
  const XRAY = new THREE.MeshBasicMaterial({ color: 0xff2414, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
  const beamTex = (() => {
    const c = document.createElement('canvas'); c.width = 4; c.height = 64;
    const x = c.getContext('2d'), gr = x.createLinearGradient(0, 64, 0, 0);
    gr.addColorStop(0, 'rgba(255,70,50,1)'); gr.addColorStop(0.35, 'rgba(255,40,30,0.5)'); gr.addColorStop(1, 'rgba(255,40,30,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 4, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.7, 24, 14, 1, true), new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false }));
  beam.geometry.translate(0, 12, 0);
  beam.visible = false;
  group.add(beam);
  function xrayOf(m) {
    if (m.xray) return m.xray;
    m.xray = [];
    const skinned = [];
    m.model.traverse((o) => { if (o.isSkinnedMesh) skinned.push(o); });
    for (const o of skinned) {
      const g = new THREE.SkinnedMesh(o.geometry, XRAY);
      g.bind(o.skeleton, o.bindMatrix);
      g.position.copy(o.position); g.quaternion.copy(o.quaternion); g.scale.copy(o.scale);
      g.frustumCulled = false;
      g.renderOrder = 990;
      g.visible = false;
      o.parent.add(g);
      m.xray.push(g);
    }
    return m.xray;
  }
  function showReveal(m, on) { for (const g of xrayOf(m)) g.visible = on; }
  function hideReveal() {
    if (st.target) showReveal(st.target, false);
    st.target = null;
    beam.visible = false;
  }
  function stepScan(dt, h) {
    st.t += dt;
    if (ring.visible) {
      const k = Math.min(1, st.t / SCAN_TIME), r = 0.4 + 34 * k * k;
      ring.scale.setScalar(r);
      ring.material.opacity = 0.55 * (1 - k);
      if (k >= 1 && st.phase !== 'scan') ring.visible = false;
    }
    lensGlow.material.opacity = st.phase === 'scan' ? 0.55 + 0.4 * Math.sin(st.t * 22) : Math.max(0, lensGlow.material.opacity - dt * 3);
    if (st.phase === 'scan' && st.t >= SCAN_TIME) {
      ring.visible = false;
      const m = target();
      if (!m) { st.phase = 'idle'; flash('SIGNAL LOST', '', '#ffb040'); return; }
      st.phase = 'reveal'; st.t = 0; st.target = m;
      showReveal(m, true);
      beam.visible = true;
      sound('ping', h ? h.pos : m.root.position, 0.3, 1, 0.7);
      if (h) G.pulse(h, 0.5, 60);
    }
    if (st.phase === 'reveal') {
      const m = st.target;
      if (!m || !m.root.parent || m !== target()) { hideReveal(); st.phase = 'idle'; draw(); return; }
      const fade = Math.min(1, (REVEAL_TIME - st.t) / 1.5), throb = 0.8 + 0.2 * Math.sin(st.t * 9);
      XRAY.opacity = 0.42 * fade * throb;
      beam.material.opacity = fade;
      beam.position.copy(m.root.position);
      if (st.t >= REVEAL_TIME) { hideReveal(); st.phase = 'idle'; draw(); }
    }
  }

  // ---------- the screen ----------
  const _f = new THREE.Vector3();
  function draw() {
    const x = scr.getContext('2d'), W = 256, H = 176;
    x.fillStyle = '#04151a'; x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(124,240,255,0.08)'; x.lineWidth = 1;
    for (let y = 2; y < H; y += 4) { x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke(); }   // scan lines
    x.textAlign = 'center'; x.textBaseline = 'middle';
    // charges: three cells along the top
    for (let i = 0; i < SCANS; i++) {
      x.fillStyle = i < st.charges ? '#5cff9a' : 'rgba(255,255,255,0.12)';
      x.fillRect(16 + i * 34, 12, 28, 14);
    }
    x.fillStyle = '#7cf0ff'; x.font = 'bold 16px monospace'; x.textAlign = 'right'; x.fillText(`${st.charges}/${SCANS}`, W - 14, 20);
    x.textAlign = 'center';
    if (st.msg && st.msgT > 0) {
      x.fillStyle = st.msg[2]; x.font = 'bold 34px monospace'; x.fillText(st.msg[0], W / 2, 70);
      if (st.msg[1]) { x.fillStyle = '#e8d8c8'; x.font = 'bold 16px monospace'; x.fillText(st.msg[1], W / 2, 106); }
    } else if (st.phase === 'scan') {
      const k = st.t / SCAN_TIME;
      x.strokeStyle = 'rgba(124,240,255,0.35)'; x.lineWidth = 2;
      for (const r of [16, 32, 48]) { x.beginPath(); x.arc(W / 2, 78, r, 0, Math.PI * 2); x.stroke(); }
      const a = k * Math.PI * 4;
      x.strokeStyle = '#7cf0ff'; x.lineWidth = 3; x.beginPath(); x.moveTo(W / 2, 78); x.lineTo(W / 2 + Math.cos(a) * 48, 78 + Math.sin(a) * 48); x.stroke();
      x.fillStyle = '#7cf0ff'; x.font = 'bold 18px monospace'; x.fillText('SCANNING' + '.'.repeat(1 + ((st.t * 4) | 0) % 3), W / 2, 140);
    } else if (st.phase === 'reveal' && st.target) {
      // an arrow toward Bonegrin (up = where the scanner points) and how far
      const p = st.target.root.position;
      prop.getWorldPosition(_v);
      _f.set(0, 0, 1).applyQuaternion(holder.getWorldQuaternion(_q));   // the barrel
      const tx = p.x - _v.x, tz = p.z - _v.z, fl = Math.hypot(_f.x, _f.z) || 1, fx = _f.x / fl, fz = _f.z / fl;
      const ang = Math.atan2(tx * -fz + tz * fx, tx * fx + tz * fz), dist = Math.hypot(tx, tz);
      x.save(); x.translate(W / 2, 66); x.rotate(ang); x.scale(0.8, 0.8);
      x.fillStyle = '#ff3a24'; x.beginPath(); x.moveTo(0, -46); x.lineTo(30, 6); x.lineTo(10, 0); x.lineTo(10, 40); x.lineTo(-10, 40); x.lineTo(-10, 0); x.lineTo(-30, 6); x.closePath(); x.fill();
      x.restore();
      x.fillStyle = '#ff6a50'; x.font = 'bold 22px monospace'; x.fillText(`${st.target.monster?.name ?? 'BONEGRIN'} ${Math.round(dist)} M`, W / 2, 122);
    } else {
      x.fillStyle = '#7cf0ff'; x.font = 'bold 30px monospace'; x.fillText(st.charges ? 'READY' : 'EMPTY', W / 2, 66);
      x.fillStyle = st.charges ? '#d8c8b0' : '#ff5040'; x.font = 'bold 15px monospace';
      x.fillText(st.charges ? 'PULL TRIGGER TO SCAN' : 'NO SCANS LEFT', W / 2, 104);
    }
    scrTex.needsUpdate = true;
    dockLeds.forEach((l, i) => l.material.color.setHex(i < st.charges ? 0x5cff9a : 0x3a1010));
  }

  // ---------- every frame ----------
  function step(dt) {
    const h = st.hand;
    if (h) {
      if (!canUse() || !h.source || G.LOST_ARMS[h.handedness === 'left' ? 'L' : 'R']) letGo(h, false);
      else {
        const down = (h.source.gamepad?.buttons?.[0]?.value ?? 0) > 0.6, was = st.trig.get(h) ?? false;
        if (down && !was) pull(h);
        st.trig.set(h, down);
      }
    }
    if (st.falling) stepFall(dt);
    else if (st.owned && !st.hand && (st.lyingT += dt) > LIE_TIME) putOnTable();   // left lying: gone
    if (st.refuseT > 0) st.refuseT -= dt;
    if (st.respawnT > 0) {   // the dock's new scanner rises into the slot
      st.respawnT -= dt;
      if (st.respawnT <= 0) { dockProp.visible = true; dockPop = 0; sound('blip', dockProp.position, 0.2, 1.3, 0.8); }
    }
    if (dockPop < 1) { dockPop = Math.min(1, dockPop + dt * 4); dockProp.scale.setScalar(0.3 + 0.7 * (1 - (1 - dockPop) ** 3)); }
    if (st.phase !== 'idle' || ring.visible || lensGlow.material.opacity > 0) stepScan(dt, st.hand);
    if (st.msgT > 0) { st.msgT -= dt; if (st.msgT <= 0) { st.msg = null; draw(); } }
    st.drawT -= dt;
    if ((st.phase === 'scan' || st.phase === 'reveal') && st.drawT <= 0) { st.drawT = 0.08; draw(); }
  }
  // a new match (or a new life alone): back on the table, all three scans (refill false: keeps the count)
  // ---------- other players' scanners ----------
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const remote = new Map();   // nr -> { held, lying, lyingT, glow }
  const _rx = new THREE.Quaternion();
  const remoteOf = (nr) => { let r = remote.get(nr); if (!r) remote.set(nr, (r = { held: null, lying: null, lyingT: 0, glow: 0 })); return r; };
  function dropRemote(r, which) { if (r[which]) { r[which].removeFromParent(); r[which] = null; } }
  function stepRemotes(dt) {
    const roster = G.NET?.roster?.();
    const here = new Set(roster?.players ?? []);
    for (const [nr, r] of remote) if (!here.has(nr)) { dropRemote(r, 'held'); dropRemote(r, 'lying'); remote.delete(nr); }
    if (!roster) return;
    for (const nr of roster.players) {
      if (nr === roster.me) continue;
      const p = G.NET.remote?.(nr);
      const sc = p && p.group.visible && p.hands && p.handQ ? (p.sc | 0) : 0;
      if (!sc && !remote.has(nr)) continue;
      const r = remoteOf(nr);
      if (sc) {   // in their fist, as they hold it: their grip pose, then the same tilt and turn as yours
        const S = sc >= 2000 ? 'R' : 'L', tilt = (sc % 1000) / 100;
        if (!r.held) { r.held = makeProp(plainTex, 'RemoteScanner'); group.add(r.held); }
        r.held.visible = true;
        r.held.position.copy(p.hands[S]).add(p.group.position);
        r.held.quaternion.copy(p.handQ[S]).multiply(_rx.setFromAxisAngle(_r.set(1, 0, 0), tilt)).multiply(BASE);
        dropRemote(r, 'lying');   // (picked up again)
      } else if (r.held) r.held.visible = false;
      if (r.lying && (r.lyingT += dt) > LIE_TIME + 3) dropRemote(r, 'lying');
      if (r.glow > 0) {
        r.glow -= dt;
        const l = r.held?.userData.lens;
        if (l) l.material.opacity = r.glow > 0 ? 0.55 + 0.4 * Math.sin(r.glow * 22) : 0;
      }
    }
  }
  function onMessage(d, from) {
    if (from === undefined) return;
    const r = remoteOf(from);
    if (d.k === 'scd' && Array.isArray(d.p) && Array.isArray(d.q)) {   // they dropped theirs: it lies there
      if (!r.lying) { r.lying = makeProp(plainTex, 'DroppedScanner'); group.add(r.lying); }
      r.lying.position.fromArray(d.p);
      r.lying.quaternion.fromArray(d.q).normalize();
      r.lyingT = 0;
    } else if (d.k === 'scg') dropRemote(r, 'lying');
    else if (d.k === 'scs') {   // they scan: their lens lights up, and you hear it faintly if you're close
      r.glow = SCAN_TIME;
      if (r.held?.visible) sound('scan', r.held.position, 0.15, 1, 0.5);
    }
  }
  // what net.js sends with your pose: 0, or 1000 (left) / 2000 (right) + the tilt in hundredths
  const poseCode = () => (st.hand ? (st.hand.handedness === 'left' ? 1000 : 2000) + Math.round((st.tilt ?? DEFAULT_TILT) * 100) : 0);

  let dockPop = 1;
  function reset(refill = true) {
    hideReveal();
    st.phase = 'idle';
    ring.visible = false;
    lensGlow.material.opacity = 0;
    if (refill) st.charges = SCANS;
    st.msg = null; st.msgT = 0;
    putOnTable();
    dockProp.visible = true; st.respawnT = 0;
    for (const r of remote.values()) dropRemote(r, 'lying');   // everyone's go back at a new match
    draw();
  }
  // fingers round the handle, the index finger resting on the trigger (the trigger pulls it in more)
  const GRIP = { index: 0.38, big: 0.9, thumb: 0.85 };
  const handGrip = (h) => (st.hand === h ? GRIP : null);
  const otherHandForTorch = () => {
    const right = G.hands.find((x) => x.handedness === 'right') ?? G.hands[1];
    return st.hand === right ? G.hands.find((x) => x !== right) : null;
  };
  draw();
  return { target, grab, release, step, afterNet: stepRemotes, reset, onMessage, poseCode, dockProp, get remote() { return remote; }, handGrip, torchHand: otherHandForTorch, prop, table: TABLE, get state() { return st; }, pull, get held() { return st.hand; } };
}
