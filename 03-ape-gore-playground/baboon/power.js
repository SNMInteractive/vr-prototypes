// Lights out: once a round the power dies. The lamps go, the monster hardly sees but hears better, and somebody has to
// find the generator (it beeps, and its red light blinks) and pull its cord three times, hard. Every pull is loud: the
// monster hears where you are. Alone it happens again and again.
// Each map says where its generator stands (`generator`) and what goes dark (`dim`); index.html applyMapLights turns the
// lights themselves down (G.setMapPower). The room's master says when and counts the pulls (game.js), everyone hears them.
// Messages: crank {} (somebody pulled the cord), pw { on, by } (the master: it went out, or who brought it back).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PULLS = 3, CORD = { from: 0.4, back: 0.14, speed: 0.9, max: 0.95, grab: 0.16 };   // m out, m back in before the next one, m/s, m at most, m from the handle
const FORGET = 7;    // s without a pull and it starts over
const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function generator(map) {   // its front (the cord) toward local +z
  const S = map.surface, red = S.mat(0x8a2c1c, null, { shine: 0.45, hard: 26, bump: 0.35, grain: 1.6, grainAmt: 0.5, stain: 0.7, foot: 0.4 });
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed(), pipe = (r0, r1, l, n, x, y, z, rx = 0, rz = 0) => new THREE.CylinderGeometry(r0, r1, l, n).rotateX(rx).rotateZ(rz).translate(x, y, z).toNonIndexed();
  const metal = [], paint = [];
  for (const x of [-0.6, 0.6]) for (const z of [-0.3, 0.3]) metal.push(pipe(0.022, 0.022, 0.86, 8, x, 0.43, z));          // the frame
  for (const z of [-0.3, 0.3]) for (const y of [0.08, 0.86]) metal.push(pipe(0.022, 0.022, 1.24, 8, 0, y, z, 0, Math.PI / 2));
  for (const x of [-0.6, 0.6]) metal.push(pipe(0.022, 0.022, 0.62, 8, x, 0.86, 0, Math.PI / 2), pipe(0.022, 0.022, 0.62, 8, x, 0.08, 0, Math.PI / 2));
  metal.push(box(0.5, 0.42, 0.4, 0.28, 0.33, 0));                                                                          // the engine, its fins
  for (let i = 0; i < 6; i++) metal.push(box(0.54, 0.014, 0.44, 0.28, 0.2 + i * 0.05, 0));
  metal.push(pipe(0.2, 0.2, 0.42, 18, -0.28, 0.33, 0, 0, Math.PI / 2), pipe(0.16, 0.19, 0.07, 18, 0.24, 0.36, 0.235, Math.PI / 2));   // the dynamo; the drum the cord winds on
  metal.push(pipe(0.03, 0.03, 0.34, 8, 0.5, 0.66, -0.16), pipe(0.045, 0.045, 0.16, 10, 0.5, 0.86, -0.16), pipe(0.025, 0.025, 2.2, 8, -0.5, 1.9, -0.22));   // the exhaust; the pole with the light
  metal.push(box(0.2, 0.05, 0.2, -0.5, 2.96, -0.22));
  paint.push(pipe(0.17, 0.17, 0.72, 16, 0.06, 0.74, 0, 0, Math.PI / 2), pipe(0.05, 0.06, 0.05, 10, 0.2, 0.925, 0), box(0.3, 0.24, 0.05, -0.3, 0.4, 0.23));   // the tank, its cap, the switch box
  const root = new THREE.Group(), [x, z, yaw] = map.generator;
  for (const [list, m] of [[metal, map.MAT.metal], [paint, red]]) { const o = new THREE.Mesh(mergeGeometries(list), m); root.add(o); }
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8).translate(-0.5, 2.88, -0.22), new THREE.MeshBasicMaterial({ color: 0x1c0605, fog: false }));
  root.add(beacon);
  const sign = map.sign([{ text: 'PULL', size: 92, color: '#f0e2b8' }], 0.34, 0.16, { style: 'tin', bg: '#5a1c14', tilt: 2 });
  sign.position.set(-0.3, 0.62, 0.335); root.add(sign);
  root.position.set(x, map.groundAt(x, z, 1), z); root.rotation.y = yaw;
  map.group.add(root);
  root.updateMatrixWorld(true);
  const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)), hw = 0.63 * c + 0.33 * s, hd = 0.63 * s + 0.33 * c, y = root.position.y;
  map.collide(x - hw, y, z - hd, x + hw, y + 0.92, z + hd);
  return { root, beacon, home: root.localToWorld(V(0.24, 0.36, 0.34)), drum: root.localToWorld(V(0.24, 0.36, 0.25)), out: V(0, 0, 1).applyQuaternion(root.quaternion), lamp: root.localToWorld(V(-0.5, 2.88, -0.22)), mouth: root.localToWorld(V(0, 0.4, 0)) };
}

// D: say, SND, buf, sound, map(), mine() (the clock and the pulls are yours: master, or alone), send(message), myNr(), label(nr),
// canPull(), loud(at) (the monster hears it), hunter() (you are the monster), paid(): yours, coins for bringing it back
export function createPower(G, D) {
  const gens = new Map(), st = { on: true, k: 1, t: Infinity, pulls: 0, pullT: 0, flick: 0, beepT: 0, hand: null, armed: true, peak: 0, last: 0, puttT: 0 };
  const cordMat = new THREE.MeshBasicMaterial({ color: 0x6a5636 }), cord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 5).rotateX(Math.PI / 2).translate(0, 0, 0.5), cordMat), grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.09, 4, 10).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xb03020 }));
  const pull = new THREE.Group(); pull.add(cord, grip); pull.visible = false; G.scene.add(pull);
  const at = V(0, 0, 0), _a = V(0, 0, 0), RED = new THREE.Color(0xff2a18), GREEN = new THREE.Color(0x2ea84a), OFF = new THREE.Color(0x1c0605);
  Object.assign(D.SND, {
    powerDown: D.buf(1.9, (t) => { const f = 118 * Math.exp(-t * 1.25), p = 118 * (1 - Math.exp(-t * 1.25)) / 1.25; return (Math.sin(TAU * p) + 0.5 * Math.sin(TAU * 2 * p) + 0.3 * Math.sin(TAU * 3.01 * p)) * Math.min(1, t * 60) * Math.exp(-t * 1.1) * (0.6 + 0.4 * Math.sin(TAU * f * 0.12 * t)); }, 0.8),
    powerUp: D.buf(1.6, (t) => { const p = 40 * t + 48 * t * t; return (Math.sin(TAU * p) + 0.45 * Math.sin(TAU * 2 * p)) * Math.min(1, t * 6) * Math.min(1, (1.6 - t) * 4) * (0.7 + 0.3 * Math.sin(TAU * 13 * t)); }, 0.7),
    crank: D.buf(0.75, (t) => { let v = 0; for (let i = 0; i < 6; i++) { const u = t - i * 0.075 - i * i * 0.004; if (u > 0) v += Math.sin(TAU * (74 - i * 4) * u) * Math.exp(-u * 26) * (1 - i * 0.11); } return v + 0.35 * Math.sin(TAU * (210 + 160 * t) * t) * Math.exp(-t * 9) * Math.min(1, t * 80); }, 0.85),
    putt: D.buf(0.16, (t) => (Math.sin(TAU * (62 - 60 * t) * t) + 0.3 * Math.sin(TAU * 124 * t)) * Math.exp(-t * 26) * Math.min(1, t * 200), 0.6),
    genBeep: D.buf(0.16, (t) => (Math.sin(TAU * 880 * t) + 0.3 * Math.sin(TAU * 1760 * t)) * Math.min(1, t * 200) * Math.min(1, (0.16 - t) * 60), 0.35),
  });
  const gen = () => gens.get(D.map());
  function build(map) { gens.set(map, generator(map)); }

  // when it dies next, s from now (Infinity: never). Only its keeper looks at the clock
  function plan(t) { st.t = t; }
  // on or off, here (quiet: no show, just how it is)
  function set(on, by = 0, quiet = false) {
    if (on === st.on) return;
    st.on = on; st.pulls = 0; st.flick = quiet ? 0 : on ? 1.1 : 0.9;
    if (quiet) { apply(on ? 1 : 0); return; }
    D.sound(on ? 'powerUp' : 'powerDown', on ? gen().mouth : G.camera.getWorldPosition(_a), on ? 1.4 : 1.1, 1, on ? 7 : 3);
    if (!on) D.say('THE POWER IS OUT', D.hunter() ? 'YOU SEE IN THE DARK. THEY DON\'T' : 'FIND THE GENERATOR. LISTEN FOR THE BEEP', 5, '#ff6a40');
    else D.say('THE LIGHTS ARE BACK', by === D.myNr() ? D.paid() : by ? `${D.label(by)} DID IT` : '', 3.5, '#80ff90');
  }
  // the keeper's word, to everyone
  function decide(on, by = 0) { set(on, by); D.send({ k: 'pw', on: on ? 1 : 0, by }); }
  function crank(by) {   // somebody pulled the cord
    const g = gen(), old = performance.now() / 1000 - st.pullT > FORGET;
    st.pullT = performance.now() / 1000;
    if (st.on) { D.sound('crank', g.mouth, 0.8, 1.15, 4); return; }
    st.pulls = old ? 1 : st.pulls + 1;
    D.sound('crank', g.mouth, 1.3, 0.9 + 0.1 * Math.min(3, st.pulls), 6);
    D.loud(g.mouth);
    if (D.mine() && st.pulls >= PULLS) { decide(true, by); st.again?.(); }
  }
  function apply(k) {
    if (Math.abs(k - st.k) < 0.004) return;
    st.k = k;
    D.map().dim(k);
    G.setMapPower(D.hunter() ? Math.max(0.45, k) : k);
  }
  function step(dt, playing) {
    const g = gen(), now = performance.now() / 1000;
    if (!g) return;
    if (playing && st.on && D.mine() && (st.t -= dt) <= 0) { st.t = Infinity; decide(false); }
    // the lamps: they stutter before they go, and before they stay
    const to = st.on ? 1 : 0;
    if (st.flick > 0) { st.flick -= dt; const f = Math.sin(now * 47) + Math.sin(now * 31 + 2); apply(st.flick <= 0 ? to : f > (st.on ? 0.3 : -0.2) ? 1 : 0.12); } else apply(to);
    // the generator: it putters while it runs; when it's dead, it blinks and beeps
    G.camera.getWorldPosition(_a);
    const d = _a.distanceTo(g.mouth);
    if (st.on) { g.beacon.material.color.copy(GREEN).multiplyScalar(0.5); if (d < 14 && (st.puttT -= dt) <= 0) { st.puttT = 0.17 + Math.random() * 0.02; D.sound('putt', g.mouth, 0.28, 0.95 + Math.random() * 0.1, 1.5); } }
    else {
      st.beepT -= dt;
      if (st.beepT <= 0) { st.beepT = 1.6; D.sound('genBeep', g.lamp, 1.1, 1, 9); }
      g.beacon.material.color.copy(st.beepT > 1.0 ? RED : OFF);
    }
    stepCord(dt, g, now);
  }
  function stepCord(dt, g, now) {
    pull.visible = true;
    const h = st.hand;
    if (h && (!h.source || !h.squeeze || !D.canPull())) { st.hand = null; }
    if (st.hand) {
      _a.subVectors(h.pos, g.home);
      const l = _a.length();
      if (l > CORD.max + 0.5) st.hand = null;   // (you walked off with it)
      if (l > CORD.max) _a.setLength(CORD.max);
      at.copy(g.home).add(_a);
      const v = (l - st.last) / Math.max(dt, 1e-3);
      st.last = l; st.peak = Math.max(st.peak, v);
      if (l < CORD.back) { st.armed = true; st.peak = 0; }
      if (v > 0.2 && st.armed) G.feel.rub(h, 'bone', Math.min(1, 0.25 + l));
      if (st.armed && l > CORD.from) {
        st.armed = false;
        if (st.peak > CORD.speed) { G.pulse(h, 1, 160); crank(D.myNr()); D.send({ k: 'crank' }); if (!st.on) D.say(`${Math.max(1, PULLS - st.pulls)} MORE`, 'LET IT BACK IN AND PULL HARD', 1.4, '#ffd080'); }
        else { G.pulse(h, 0.3, 60); D.sound('putt', g.mouth, 0.7, 0.8, 3); if (!st.on) D.say('TOO SLOW', 'PULL IT HARD', 1.4, '#ffd080'); }
      }
    } else { at.lerp(g.home, Math.min(1, dt * 14)); st.armed = true; st.peak = 0; st.last = 0; }
    grip.position.copy(at); grip.quaternion.setFromUnitVectors(_a.set(0, 0, 1), g.out);
    cord.position.copy(g.drum); cord.lookAt(at); cord.scale.set(1, 1, Math.max(0.02, at.distanceTo(g.drum)));
  }
  function grab(h) {
    const g = gen();
    if (!g || st.hand || !D.canPull() || h.pos.distanceTo(at) > CORD.grab) return false;
    st.hand = h; st.last = h.pos.distanceTo(g.home); st.peak = 0; st.armed = true;
    G.pulse(h, 0.4, 40); D.sound('tick', at, 0.6, 0.6, 1.5);
    return true;
  }
  function release(h) { if (st.hand !== h) return false; st.hand = null; return true; }
  // a new round, another map, or you leave: on, and nothing planned
  function reset() { st.t = Infinity; st.hand = null; st.pulls = 0; st.flick = 0; st.on = true; apply(1); const g = gen(); if (g) at.copy(g.home); }
  function hide() { reset(); pull.visible = false; }
  const GRIP = { index: 0.95, big: 0.95, thumb: 0.8 };
  return {
    build, plan, set, decide, crank, step, grab, release, reset, hide, st, gens, handle: at, PULLS,
    grip: (h) => (st.hand === h ? GRIP : null), get on() { return st.on; }, get dark() { return !st.on; },
    set again(f) { st.again = f; },
  };
}
