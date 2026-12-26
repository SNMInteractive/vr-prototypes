// What flies, bursts and burns out of the weapons in arms.js (Shady, Dec 23: "add moreeeee weapons"):
//   spear, crossbow bolt: fly point first, go into what they hit and stay there (a body, a wall, a post)
//   saw disc: spins flat, goes through bodies and out the other side, sticks in walls
//   missile, grenade: blow up (boom): the nearest parts of a body are blown off, the rest is thrown, players in
//     sight of it are hurt by how close they are (you too)
//   flamethrower: a jet of fire (jet) that sets bodies and players alight
// Numbers: SPEC in models.js (flies, boom, fuse, jet).
//
// Online: things in the air are items like any dropped weapon ('dw' with f: 1), and fly the same on every screen. Only
// the game of whoever sent them off looks for what they hit; it says where they ended ('dw' again, in the body: b) or
// blew up ('bo'), and what the jet lit ('fl').
import * as THREE from 'three';
import { KINDS, SPEC } from './models.js';

const STEP = 1 / 90, UP = new THREE.Vector3(0, 1, 0), HEADSHOT = 1.6;
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;

// A: what arms.js lends: items, removeItem, rayWorld, wallSide (the side of the wall rayWorld met), rayApes, segSeg,
// shapesOf, clear, bleed, scar, mark, arr
export function createFlight(G, W, X, sound, A) {
  const { items, removeItem, rayWorld, rayApes, segSeg, shapesOf, clear, arr } = A;
  const _d = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3(), _e = new THREE.Vector3(), _v = new THREE.Vector3(), _rq = new THREE.Quaternion();
  const mine = (it) => it.live;
  // it lies, sticks or falls from here on, on every screen
  const tell = (it, b) => X.send({ k: 'dw', i: it.id, w: KINDS.indexOf(it.kind), n: it.ammo, p: arr(it.p), v: arr(it.v), y: 0, b, o: it.nth || undefined });

  // sent off: how it is turned, what it sounds like
  function start(it, live) {
    Object.assign(it, { fly: true, live, rest: false, hit: new Set(), turn: 0 });
    const d = _d.copy(it.v).normalize();
    aim(it, d);
    if (it.kind === 'bolt') sound('twang', it.p, 0.9, 1, 3);
    else if (it.kind === 'missile') { sound('launch', it.p, 1.6, 1, 6); W.flash(it.p, d.clone(), 0.55); }
    else if (it.kind === 'disc') sound('whirr', it.p, 0.7, 1, 2.5);
  }
  function aim(it, d) {
    if (it.kind === 'disc') it.mesh.quaternion.setFromAxisAngle(_v.set(1, 0, 0), Math.PI / 2 - 0.12).multiply(_rq.setFromAxisAngle(_v.set(0, 0, 1), it.turn));
    else it.mesh.quaternion.setFromUnitVectors(UP, d);
  }
  // one frame of something in the air
  function step(it, dt) {
    const f = SPEC[it.kind].flies;
    it.acc = Math.min(0.5, it.acc + dt);
    while (it.acc >= STEP && it.fly) {
      it.acc -= STEP;
      it.v.y -= f.grav * STEP;
      const speed = it.v.length(), len = speed * STEP + f.tip;
      if (speed < 0.5) { it.fly = false; break; }
      const d = _d.copy(it.v).divideScalar(speed).clone(), t0 = rayWorld(it.p, d, len), side = A.wallSide.clone(), thing = G.phys?.cast(it.p, d, t0), on = thing?.T, t = thing ? thing.t : t0, wall = t < len;
      if (thing) side.copy(thing.n);
      const ape = mine(it) ? rayApes(it.p, d, t) : null;
      if (ape && strikes(it, ape, d, speed)) break;
      if (wall) { meets(it, d, t, side, on); break; }
      it.p.addScaledVector(it.v, STEP);
      if (it.p.y < -3) { it.fly = false; it.rest = true; it.gone = true; }
    }
    it.turn += dt * 22;
    it.mesh.position.copy(it.p);
    if (!it.fly) return;
    aim(it, _d.copy(it.v).normalize());
    if (it.kind === 'missile') {   // fire and sparks behind it
      const back = _p.copy(it.p).addScaledVector(_d, -0.3);
      X.fire.flame(back, 0.16 + 0.04 * Math.sin(it.turn * 3), it.id);
      if (Math.random() < dt * 60) W.spray(back, _v.copy(_d).negate(), 0xffa040, 1, 2);
    }
  }
  // it came to a wall t along d
  function meets(it, d, t, side, on = null) {
    const f = SPEC[it.kind].flies;
    it.fly = false;
    if (SPEC[it.kind].boom) { it.p.addScaledVector(d, Math.max(0, t - 0.08)); it.rest = true; if (mine(it)) boom(it); else it.gone = true; return; }
    // what it leaves there, seen once it is pulled out (look/marks.js); this runs on every screen
    const met = _p.copy(it.p).addScaledVector(d, t);
    if (on) { if (mine(it)) G.phys.shot(on, met, d, 7); }
    else if (it.kind === 'disc') { _v.crossVectors(d, UP).normalize().multiplyScalar(0.08); G.marks.slash(_q.copy(met).add(_v), _e.copy(met).sub(_v), side); }
    else G.marks.bullet(met, d, it.kind === 'bolt' ? 0.007 : 0.012);
    it.p.addScaledVector(d, t + f.wall - f.tip);
    it.rest = true; it.live = false; it.t = 0;
    const at = _p.copy(it.p).addScaledVector(d, f.tip - f.wall);
    if (it.kind === 'disc') { it.mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(_v.crossVectors(d, UP).normalize().clone(), d, _q.crossVectors(_v, d).clone())); it.p.addScaledVector(d, -0.08); }
    if (on) it.on = { T: on, rel: new THREE.Matrix4().compose(it.p, it.mesh.quaternion, _v.set(1, 1, 1)).premultiply(new THREE.Matrix4().copy(on.mesh.matrixWorld).invert()) };   // (it goes along with the crate it is in)
    sound(it.kind === 'disc' ? 'clang' : 'thunk', at, 0.9, 1, 3);
    W.spray(at, side.lengthSq() ? side : _v.copy(d).negate(), it.kind === 'disc' ? 0xffd890 : 0xb89a70, 7);
  }
  // it (mine) ran into someone; true: it stops here
  function strikes(it, ape, d, speed) {
    const sp = SPEC[it.kind], f = sp.flies, at = it.p.clone().addScaledVector(d, ape.t);
    if (sp.boom) { it.p.copy(at).addScaledVector(d, -0.05); boom(it); return true; }
    const key = ape.flesh ? ape.flesh.T.ape : ape.dummy ?? ape.nr;
    if (it.hit.has(key)) return false;
    it.hit.add(key);
    if (ape.flesh) {
      if (f.cuts) {
        X.flesh.slice(ape.flesh, d.clone(), speed);
        W.maskOf(it.mesh)?.hit(_v.set(0, f.tip, 0), 0.7);
        it.v.multiplyScalar(0.8);
        return false;
      }
      it.p.copy(at).addScaledVector(d, f.sink - f.tip);
      it.mesh.position.copy(it.p); aim(it, d);
      const b = X.flesh.impale(ape.flesh, it.mesh, d.clone(), f.sink, clamp(speed / 22, 0.4, 1));
      const g = W.maskOf(it.mesh);
      if (g) { g.stab(f.sink, 0.7); g.hit(_v.set(0, f.tip, 0), 0.4); }
      Object.assign(it, { fly: false, live: false, rest: false, in: b, late: 0, wait: 0, t: 0 });
      it.v.set(0, 0, 0);
      tell(it, b);
      return true;
    }
    const dmg = Math.round(f.hit * (ape.part === 'head' ? HEADSHOT : ape.part === 'body' ? 1 : 0.7));
    if (ape.dummy) { ape.dummy.hit(dmg); W.spray(at, _v.copy(d).negate(), 0xc8a452, 10); }
    else { A.bleed(at, d, dmg, A.scar(ape.nr, it.kind, at, d, null, true)); X.send({ k: 'hit', v: ape.nr, n: dmg, p: ape.part, w: KINDS.indexOf(it.kind), d: arr(d), a: arr(at) }); }
    sound('mark', G.camera.getWorldPosition(_v), 0.7, ape.part === 'head' ? 1.45 : 1, 2);
    if (f.cuts) return false;
    it.fly = it.live = false; it.t = 0;
    it.p.copy(at).addScaledVector(d, -0.12); it.v.copy(d).multiplyScalar(-0.6);
    lay(it);
    tell(it);
    return true;
  }
  const lay = (it) => it.mesh.rotation.set(Math.PI / 2 - 0.02, Math.atan2(it.v.x, it.v.z), 0, 'YXZ');

  // ---------- blowing up ----------
  const blasts = [];           // { p, t, r, seed }: the fire you see
  // mine: what it does to everyone and everything near; then the same to look at on every screen
  function boom(it) {
    const sp = SPEC[it.kind], R = sp.boom.r, p = new THREE.Vector3().fromArray(arr(it.p)), from = p.clone(), w = KINDS.indexOf(it.kind), h = [];
    removeItem(it.id);
    if (rayWorld(from, UP, 0.25) >= 0.25) from.y += 0.2;                // (off the floor, or the floor hides everyone)
    const near = (shapes) => {
      let best = null;
      for (const s of shapes) {
        _v.subVectors(s.b, s.a); const L = _v.lengthSq(), k = L > 1e-9 ? clamp(_q.subVectors(from, s.a).dot(_v) / L, 0, 1) : 0, d = Math.max(0, _q.copy(s.a).addScaledVector(_v, k).distanceTo(from) - s.r);
        if (d < R && (!best || d < best.d) && clear(from, _q)) best = { d, part: s.part, at: _q.clone() };
      }
      return best && Object.assign(best, { n: Math.round(sp.boom.dmg * Math.min(1, 1.25 * (1 - best.d / R))) });
    };
    for (const y of X.dummies()) { const b = near(y.shapes); if (b) y.hit(b.n); }
    for (const nr of X.foes()) { const b = near(shapesOf(nr)); if (b && b.n > 0) { h.push([nr, b.n, b.d < 0.7 ? 'body' : b.part, arr(b.at)]); A.bleed(b.at, _v.subVectors(b.at, from).normalize(), b.n); } }
    X.send({ k: 'bo', i: it.id, w, p: arr(p), h });
    const me = G.camera.getWorldPosition(_e), d = Math.max(0, me.distanceTo(from) - 0.25);
    if (d < R && clear(from, me)) { const dir = _v.subVectors(me, from).normalize().clone(), n = Math.round(sp.boom.dmg * Math.min(1, 1.25 * (1 - d / R))); if (n > 0) X.takeHit(X.myNr(), X.myNr(), n, 'body', it.kind, dir, { a: arr(me), d: arr(dir) }); }
    show(p, R, true);
    X.flesh?.explode(from, R, clear);
    for (const o of items.values()) {                                  // what else goes up with it
      if (o.p.distanceTo(p) > R * 0.6 || o.broke || o.id === it.id) continue;
      if (o.kind === 'molotov') { o.broke = new THREE.Vector3(0, 1, 0); o.live = o.rest = true; }
      else if (SPEC[o.kind].fuse && !(o.fuse != null && !o.live)) { o.live = true; o.fuse = Math.min(o.fuse ?? 9, 0.12 + Math.random() * 0.15); }
    }
  }
  function show(p, R, mine = false) {
    G.phys?.blast(p, R, mine);
    blasts.push({ p: p.clone(), t: 0, r: R, seed: Math.abs(Math.sin(p.x * 12.9 + p.z * 78.2)) });
    if (blasts.length > 4) blasts.shift();
    W.flash(_p.copy(p).setY(p.y + 0.2), UP, R * 0.8);
    W.spray(p, UP, 0xffd070, 16, 7); W.spray(p, UP, 0x4a4038, 14, 5);
    sound('boom', p, 3, 0.95 + 0.1 * blasts.at(-1).seed, 10);
    X.fire.scorch(p, 1.1);
    const far = G.camera.getWorldPosition(_e).distanceTo(p);
    if (far < R * 3) for (const h of G.hands) G.pulse(h, 1 - 0.7 * far / (R * 3), 260);
  }
  function onBoom(d, from) {
    const p = new THREE.Vector3().fromArray(d.p), kind = KINDS[d.w], sp = SPEC[kind];
    removeItem(d.i);
    if (!sp?.boom) return;
    show(p, sp.boom.r);
    for (const [nr, n, part, a] of d.h ?? []) {
      const at = _p.fromArray(a).clone(), dir = at.clone().sub(p).normalize();
      A.bleed(at, dir, n);
      X.takeHit(nr, from, n, part, kind, dir, { a, d: arr(dir) });
    }
  }
  // the ball of fire: big at once, then rising and going out
  function stepBlasts(dt) {
    for (let i = blasts.length - 1; i >= 0; i--) {
      const b = blasts[i], T = 0.75;
      b.t += dt;
      if (b.t > T) { blasts.splice(i, 1); continue; }
      const k = b.t / T, grow = Math.sqrt(Math.min(1, b.t / 0.16)), out = 1 - smooth(k, 0.35, 1);
      for (let j = 0; j < 11; j++) {   // balls of fire that roll outward and up, the outer ones out first
        const a = j * 2.4 + b.seed * 6, ring = j ? 0.24 + 0.13 * (j % 3) : 0, r = ring * b.r * (grow * 0.75 + 0.35 * k), s = b.r * (0.5 - 0.35 * ring) * (0.35 + 0.65 * grow) * (1 + 0.35 * k);
        X.fire.put(5, b.p.x + Math.cos(a) * r, b.p.y + 0.12 * b.r + (j * 7 % 4) * 0.075 * b.r * grow + 0.8 * k * (1 - ring), b.p.z + Math.sin(a) * r, s, (j * 0.37 + b.seed) % 1, clamp(k * (0.9 + ring * 0.8), 0, 1), (j * 0.19 + k * (j % 2 ? 0.2 : -0.2)) % 1);
      }
      X.fire.put(6, b.p.x, b.p.y + 0.5, b.p.z, b.r * 1.7 * grow * out, b.seed, 0.4);
      X.fire.put(4, b.p.x, b.p.y + 0.02, b.p.z, b.r * 2.4 * grow * out, b.seed, 0.2);
      for (let j = 0; j < 5; j++) X.fire.put(2, b.p.x, b.p.y + 0.15, b.p.z, b.r * 0.6, (j * 0.29 + b.seed) % 1, (j * 0.61) % 1, (j * 0.83) % 1);
    }
  }
  // a grenade that has been thrown: it ticks faster and faster
  function fuse(it, dt) {
    const was = it.fuse;
    it.fuse -= dt;
    const every = it.fuse > 1 ? 0.3 : 0.12;
    if (Math.floor(was / every) !== Math.floor(it.fuse / every)) { sound('tick', it.p, 0.8, it.fuse > 1 ? 1 : 1.3, 2.5); W.spray(it.p, UP, 0xff5020, 2, 1); }
    if (it.fuse > 0) return;
    if (mine(it)) boom(it); else { it.rest = true; it.gone = true; }    // (theirs: their game says where)
  }

  // ---------- the flamethrower ----------
  let clock = 0;
  const _o = new THREE.Vector3(), _w = new THREE.Vector3();
  // the jet out of this gun, as it is held now. o, d: its mouth and its way, len: how far it gets
  function jet(mesh, seed) {
    const sp = SPEC.flamer;
    mesh.updateWorldMatrix(true, false);
    const o = _o.set(0, 0.068, -sp.muzzle).applyMatrix4(mesh.matrixWorld), d = _w.set(0, 0, -1).transformDirection(mesh.matrixWorld), len = rayWorld(o, d, sp.reach);
    const N = 22;
    for (let i = 0; i < N; i++) {   // balls of fire down the jet, small and hot at the mouth, wide and ragged at the end
      const s = (clock * 1.7 + i / N + seed * 0.13) % 1, far = Math.pow(s, 1.5) * sp.reach;
      if (far > len) continue;
      _p.copy(o).addScaledVector(d, far); _p.x += Math.sin(clock * 21 + i * 4) * 0.07 * s; _p.y += 0.24 * s * s - 0.08 * s; _p.z += Math.cos(clock * 19 + i * 5) * 0.07 * s;
      X.fire.put(5, _p.x, _p.y, _p.z, 0.13 + 0.95 * Math.pow(s, 1.3), (i * 0.37) % 1, clamp(0.12 + s * s * 0.8, 0, 1), (i * 0.23 + clock * 0.4) % 1);
    }
    X.fire.put(0, o.x, o.y - 0.03, o.z, 0.07, 0.3, 0.6, 0.2);
    _p.copy(o).addScaledVector(d, Math.min(len, sp.reach * 0.45));
    X.fire.put(6, _p.x, _p.y, _p.z, 1.5, seed % 1, 0.4);
    if (len < sp.reach) { _p.copy(o).addScaledVector(d, len - 0.04); X.fire.put(5, _p.x, _p.y, _p.z, 0.7, 0.3, 0.35, (clock * 0.3) % 1); }
    return { o, d, len };
  }
  // yours, every frame the trigger is held
  function pour(H, dt) {
    const sp = SPEC.flamer, { o, d, len } = jet(H.mesh, H.S === 'L' ? 1 : 2);
    H.fuel = (H.fuel ?? 0) + dt;
    while (H.fuel > sp.burn && H.ammo > 0) { H.fuel -= sp.burn; H.ammo--; H.plate.userData.draw(H.ammo); }
    H.noise = (H.noise ?? 0) - dt;
    if (H.noise <= 0) { H.noise = 0.27; sound('jet', o, 0.9, 1, 3); G.pulse(H.h, 0.35, 60); }
    H.tick = (H.tick ?? 0) - dt;
    if (H.tick > 0) return;
    H.tick = sp.tick;
    const end = _e.copy(o).addScaledVector(d, len).clone(), at = o.clone(), dir = d.clone(), wide = (p) => 0.1 + 0.075 * p.distanceTo(at);
    const inJet = (shapes) => { let b = null; for (const s of shapes) if (segSeg(at, end, s.a, s.b) < s.r + wide(s.a) && (!b || s.part === 'body')) b = s; return b; };
    for (const y of X.dummies()) if (inJet(y.shapes)) y.hit(sp.dmg);
    if (!X.live()) return;
    for (const nr of X.foes()) {
      const s = inJet(shapesOf(nr));
      if (!s || !clear(at, _q.lerpVectors(s.a, s.b, 0.5))) continue;
      A.mark(H.h, false);
      X.send({ k: 'hit', v: nr, n: sp.dmg, p: s.part, w: KINDS.indexOf('flamer'), d: arr(dir), a: arr(s.a) });
    }
    if (!X.flesh) return;
    for (const b of X.flesh.bodies()) for (const p of b.pieces) {
      p.node.getWorldPosition(_p);
      const along = _v.subVectors(_p, at).dot(dir);
      if (along < 0 || along > len + 0.15 || _q.copy(at).addScaledVector(dir, along).distanceTo(_p) > wide(_p) + 0.07) continue;
      const fresh = !p.fire;
      if (fresh && !clear(at, _p.clone())) continue;
      X.fire.light(p, X.myNr());
      if (fresh) X.send({ k: 'fl', d: b.ape.id, p: p.name });
    }
  }

  // a message; true: it was one of these
  function onMessage(d, from) {
    if (d.k === 'bo') onBoom(d, from);
    else if (d.k === 'fl') { const p = X.flesh?.part(d.d, d.p); if (p) X.fire.light(p, from); }
    else return false;
    return true;
  }
  function begin(dt) { clock += dt; stepBlasts(dt); }
  function clearAll() { blasts.length = 0; }
  return { start, step, fuse, boom, jet, pour, onMessage, begin, clear: clearAll, blasts };
}
