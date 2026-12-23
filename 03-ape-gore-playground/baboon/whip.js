// Gravetail's tail whip (Shady, Dec 23: "give this monster a ability to aim and whip his tail causing the affected
// player to die with a 20 sec cooldown"). As the monster: hold a trigger (grip open) and the tail rises over your back,
// a line from that hand shows where it will strike and turns red on an ape; let go and it lashes out. One ape at most,
// not through walls, not into the safe zone. The ring on your right wrist fills up again after it.
// Your client decides who it hit. The mode (X) gives { map, on() (you have a tail and may use it), monster() (yours),
// apes() (numbers it can hit), headOf(nr, out), cast(a, b) (m to the first wall between, Infinity: none), slay(nr, tear),
// tailOf(nr) (another player's), sound, say }. Message: whip { s: 0 lowered | 1 raised | 2 strikes, p: where }.
import * as THREE from 'three';
import { TAIL_STRIKE, HAND_LEN } from './monster.js';
import { createRing } from './hud.js';

export const WHIP = {
  cooldown: 20,
  reach: 5,           // m from its hips; the tail stretches that far for the blink of the strike
  hold: 0.2,          // s a trigger has to be held before it counts as aiming (a finger curling by itself doesn't)
  cone: 0.16,         // rad off the line an ape may be to be aimed at
  hitR: 0.42,         // m from the tail to the middle of an ape
  lockR: 0.8,         // ...the one you were aiming at: it can't slip away in the time a message takes, a leap still can
  body: 0.3,          // m from an ape's eyes down to its chest
};

const _a = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3(), _c = new THREE.Vector3();

// how far the line a-b passes from an ape whose eyes are at `head`, and which part that is
export function whipMiss(a, b, head) {
  const at = (y) => { _d.subVectors(b, a); _p.copy(head).setY(head.y - y); const t = THREE.MathUtils.clamp(_q.subVectors(_p, a).dot(_d) / Math.max(1e-6, _d.lengthSq()), 0, 1); return _q.copy(a).addScaledVector(_d, t).distanceTo(_p); };
  const h = at(0), c = at(WHIP.body), l = at(WHIP.body * 1.7);
  return { d: Math.min(h, c, l), tear: h < c ? 'head' : 'body' };
}
// where the tail starts from: up over its back
export const whipFrom = (m, out) => out.copy(m.root.position).setY(m.root.position.y + 1);

export function createWhip(G, X) {
  let aim = null, hit = null, cd = 0, ringT = 0;   // aim: { h, t, up, nr }; hit: { t, nr, a, b } on its way
  const at = new THREE.Vector3();

  // ---------- the line and the mark where it will strike ----------
  const paint = () => new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.75, depthWrite: false, depthTest: false, fog: false });
  const line = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.012, 1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.5), paint());
  const mark = new THREE.Mesh(new THREE.RingGeometry(0.11, 0.15, 28), line.material);
  for (const o of [line, mark]) { o.visible = false; o.renderOrder = 8; o.frustumCulled = false; X.map.group.add(o); }

  // ---------- the ring on the back of your right wrist ----------
  const ring = createRing(WHIP.cooldown, (x) => {   // ready: a curling tail
    x.lineCap = 'round'; x.strokeStyle = '#ffe2c0';
    let px = 34, py = 88;
    for (let i = 1; i <= 22; i++) { const k = i / 22, a = 0.4 + k * 5.2, r = 34 - k * 22, qx = 66 - Math.cos(a) * r, qy = 60 + Math.sin(a) * r; x.lineWidth = 13 - 10 * k; x.beginPath(); x.moveTo(px, py); x.lineTo(qx, qy); x.stroke(); px = qx; py = qy; }
  });
  ring.mesh.position.set(0.055, 0.12 * HAND_LEN, 0.005);
  ring.mesh.rotation.y = Math.PI / 2;

  // ---------- aiming ----------
  // the ape nearest the line from your hand, or else the spot the line reaches
  function pick(h) {
    const m = X.monster(), from = whipFrom(m, _a);
    h.ctrl.getWorldPosition(_c);
    const dir = new THREE.Vector3(0, 0, -1).transformDirection(h.ctrl.matrixWorld);
    let best = 0, bestA = WHIP.cone;
    for (const nr of X.apes()) {
      if (!X.headOf(nr, _p)) continue;
      _p.y -= WHIP.body;
      if (_p.distanceTo(from) > WHIP.reach || X.map.inSafe(_p.x, _p.z) || X.cast(from, _p) < Infinity) continue;
      const a = _q.subVectors(_p, _c).angleTo(dir);
      if (a < bestA) { bestA = a; best = nr; at.copy(_p); }
    }
    if (best) return best;
    let len = WHIP.reach;
    len = Math.min(len, X.cast(_c, _p.copy(_c).addScaledVector(dir, len + 0.15)));
    for (let k = 0.25; k < len; k += 0.25) { _p.copy(_c).addScaledVector(dir, k); if (X.map.groundAt(_p.x, _p.z, _p.y + 0.4) > _p.y) { len = k; break; } }
    at.copy(_c).addScaledVector(dir, len);
    return 0;
  }
  function lower(tell = true) {
    if (aim?.up) { X.monster()?.tail?.raise(false); if (tell) G.NET.sendGame?.({ k: 'whip', s: 0 }); }
    aim = null;
    line.visible = mark.visible = false;
  }
  function stepAim(dt) {
    const pull = (h) => h.source?.gamepad?.buttons?.[0]?.value ?? 0;
    if (!aim) {
      const h = G.hands.find((o) => o.source && !o.squeeze && pull(o) > 0.6);
      if (h && !hit) aim = { h, t: 0, up: false, nr: 0 };
      return;
    }
    const h = aim.h;
    if (!h.source || h.squeeze) { lower(); return; }                // closing the grip calls it off
    if (pull(h) < 0.35) { if (aim.up) strike(h); else aim = null; return; }
    aim.t += dt;
    if (aim.t < WHIP.hold) return;
    if (cd > 0) { if (!aim.told) { aim.told = true; X.say('YOUR TAIL IS TIRED', `READY IN ${Math.ceil(cd)}`, 1.2, '#ffd080'); } return; }
    if (!aim.up) {
      aim.up = true;
      X.monster().tail.raise(true);
      X.sound('rattle', X.monster().root.position, 0.7, 1, 3);
      G.NET.sendGame?.({ k: 'whip', s: 1 });
    }
    const was = aim.nr;
    aim.nr = pick(h);
    if (aim.nr && aim.nr !== was) G.pulse(h, 0.6, 40);
    line.material.color.setHex(aim.nr ? 0xff3020 : 0xffd9a0);
    line.visible = mark.visible = true;
    line.position.copy(h.ctrl.getWorldPosition(_c));
    line.lookAt(at);
    line.scale.set(1, 1, Math.max(0.01, line.position.distanceTo(at)));
    mark.position.copy(at);
    mark.lookAt(G.camera.getWorldPosition(_c));
    mark.scale.setScalar(aim.nr ? 1.5 : 1);
  }
  function strike(h) {
    aim.nr = pick(h);
    const m = X.monster();
    hit = { t: 0, nr: aim.nr, a: whipFrom(m, new THREE.Vector3()), b: at.clone() };
    aim = null;
    line.visible = mark.visible = false;
    cd = WHIP.cooldown; ringT = 0;
    m.tail.strike(at);
    G.pulse(h, 1, 120);
    X.sound('whip', at, 1.1, 1, 4);
    G.NET.sendGame?.({ k: 'whip', s: 2, p: at.toArray().map((v) => Math.round(v * 100) / 100) });
  }
  function land() {   // the tip is there: who is in its way?
    let best = 0, bestD = Infinity, tear = 'body';
    for (const nr of X.apes()) {
      if (!X.headOf(nr, _c) || X.map.inSafe(_c.x, _c.z)) continue;
      const m = whipMiss(hit.a, hit.b, _c), d = m.d / (nr === hit.nr ? WHIP.lockR : WHIP.hitR);
      if (d > 1 || d >= bestD || X.cast(hit.a, _p.copy(_c).setY(_c.y - WHIP.body)) < Infinity) continue;
      best = nr; bestD = d; tear = m.tear;
    }
    hit = null;
    if (best) X.slay(best, tear);
  }

  function reset() { if (aim) lower(false); hit = null; cd = 0; ring.mesh.removeFromParent(); }
  function step(dt) {
    const right = G.hands.find((h) => h.source && h.handedness === 'right');
    if (!X.on()) { reset(); return; }
    if (right && ring.mesh.parent !== right.grip) { right.grip.add(ring.mesh); ring.draw(1); }
    if (cd > 0) {
      cd = Math.max(0, cd - dt);
      ringT -= dt;
      if (ringT <= 0 || !cd) { ringT = 0.25; ring.draw(1 - cd / WHIP.cooldown); }
      if (!cd && right) G.pulse(right, 0.4, 60);
    }
    if (hit && (hit.t += dt) >= TAIL_STRIKE) land();
    stepAim(dt);
  }
  // another player's tail
  function onMessage(d, from) {
    const tail = X.tailOf(from);
    if (!tail) return;
    if (d.s === 2) { at.fromArray(d.p); tail.strike(at); X.sound('whip', at, 1.1, 1, 4); }
    else { tail.raise(d.s === 1); if (d.s === 1) X.sound('rattle', tail.pts[0], 0.8, 1, 3.5); }
  }
  return { step, reset, onMessage, ring: ring.mesh, line, mark, get aim() { return aim; }, get cooldown() { return cd; } };
}
