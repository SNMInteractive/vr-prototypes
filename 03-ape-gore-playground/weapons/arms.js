// Weapons in apes' hands, wherever they are allowed: the Arena (arena/game.js) and the playground
// (weapons/playground.js). What lies on the pads and what was dropped, picking up and letting go, shooting,
// swinging, throwing molotovs, and the weapons you see in the other apes' hands. Models and numbers: models.js.
//
// The place (X) keeps the rules and says who can be hit:
//   root, colliders(), pads(), place() (a number for the pads you're at), lie (s a dropped weapon stays)
//   open() (you may pick things up), live() (triggers and blades work)
//   myNr(), players(), foes() (players your weapons can hit), label(nr), big(nr) (Bonegrin's size), lost(nr, S)
//   (that arm is gone), safe(nr) (can't be hit), dummies() (straw dummies: { shapes, hit(dmg) })
//   flesh: the bodies on the map (flesh.js), or null; fire: the molotovs' fires (fire.js)
//   SND: the sounds by name, send(message), say(...), takeHit(victim, from, damage, part, kind, direction), use(H) (a thing with a use of its own)
//
// Online: your own game decides what your weapons hit and tells everyone (messages 'sh', 'hit', 'bm'); things
// lying about are 'take'n and dropped ('dw') the same for all.
import * as THREE from 'three';
import { KINDS, SPEC, stands } from './models.js';
import { createSolid } from './solid.js';
import { createFlight } from './flight.js';
import { createSaws, SAW } from './jawsaw.js';
import { GRAB } from '../baboon/hunt.js';
import { GASH } from '../gore/holes.js';
import { BABOON_EYE_HEIGHT } from '../baboon/monster.js';

const HEADSHOT = 2, REACH = 0.32;
// what a hand holds, with your pose (net.js 'aw'): the left hand's kind + 64 x the right's, then these
export const AW = { dead: 4096, safe: 8192, burn: 16384, bone: 32768, onL: 65536, onR: 131072 };   // bone: Bonegrin (the playground's fruit); on: the flamethrower in that hand is pouring, the Jawsaw's chain runs
export const heldKind = (aw, S) => KINDS[S === 'L' ? aw & 63 : (aw >> 6) & 63] ?? '';

const r2 = (v) => Math.round(v * 100) / 100;
export const arr = (v) => [r2(v.x), r2(v.y), r2(v.z)];
const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion();

export function createArms(G, W, sound, X) {
  const handSide = (h) => ((h.source ? h.handedness === 'left' : h.i === 0) ? 'L' : 'R');
  const { say, send, myNr, label } = X;
  const root = X.root;
  let uid = 0, clockT = 0;

  // ---------- weapons lying about: on their pads, or dropped ----------
  const hands = { L: null, R: null };   // what you hold: { kind, ammo, mesh, plate, src, at, id, wait, ... }
  const items = new Map();              // dropped: id -> { id, kind, ammo, mesh, p, v, acc, t, rest }
  const lies = (kind) => SPEC[kind].melee || kind === 'disc';
  function setUpPads(pads, group) {
    for (const p of pads) {
      p.mesh = W.make(p.kind);
      p.t = 0;                            // s until it is back (0: it's there)
      p.ph = (p.pos.x * 7 + p.pos.z * 3) % 6;
      p.mesh.position.copy(p.pos);
      if (p.rot) p.mesh.rotation.set(...p.rot, 'YXZ');
      else if (p.still) p.mesh.rotation.set(0, lies(p.kind) ? Math.PI : 0, 0);
      group.add(p.mesh);
      for (const m of p.mesh.children) if (m.material === W.metalMat || m.material === W.matteMat) G.batches?.add(m);   // (all the pads together: one draw for the metal, one for the rest)
    }
  }
  const HOVER = 0.42, PAD_SEEN = 34;   // m: past this a weapon is a dot, and not drawn
  const padAt = (p, out) => out.copy(p.pos).setY(p.pos.y + (p.rot ? 0 : p.still ? (lies(p.kind) ? 0.1 : 0.04) : HOVER + (SPEC[p.kind].float ?? 0)));
  function stepPads(dt) {
    clockT += dt;
    G.camera.getWorldPosition(_eye);
    for (const p of X.pads()) {
      if (p.t > 0 && (p.t -= dt) <= 0) { p.t = 0; W.spray(padAt(p, _v), _v2.set(0, 1, 0), 0xffd070, 6, 1.4); }
      p.mesh.visible = p.t <= 0 && p.pos.distanceToSquared(_eye) < PAD_SEEN * PAD_SEEN;
      if (!p.mesh.visible) continue;
      padAt(p, p.mesh.position);
      if (p.still || p.rot) continue;
      p.mesh.position.y += Math.sin(clockT * 2 + p.ph) * 0.03;
      p.mesh.rotation.y = clockT * 0.9 + p.ph;
      p.mesh.rotation.z = lies(p.kind) ? 0.5 : 0;
    }
  }
  function addItem(id, kind, ammo, p, v, yaw = 0) {
    removeItem(id);
    const it = { id, kind, ammo, mesh: W.make(kind), p: new THREE.Vector3().fromArray(p), v: new THREE.Vector3().fromArray(v), acc: 0, t: 0, rest: false };
    it.mesh.position.copy(it.p);
    it.mesh.rotation.set(stands(kind) ? 0 : lies(kind) ? Math.PI / 2 - 0.02 : 0, yaw, stands(kind) || lies(kind) ? 0 : Math.PI / 2, 'YXZ');   // lies flat
    root.add(it.mesh);
    items.set(id, it);
    return it;
  }
  function removeItem(id) { const it = items.get(id); if (it) { if (it.body) G.phys.dropItem(it); it.mesh.removeFromParent(); items.delete(id); } }
  const clearItems = () => { for (const id of [...items.keys()]) removeItem(id); claims.clear(); };
  // Two apes on the same thing within one network delay, and one of them has dropped it again before the other's grab
  // is heard: it must end up in the same place for everyone. A thing has a turn (0, then one more for every time it is put
  // down); who took it which turn is kept, the lower number has it, and what the other one did with it since is undone.
  const claims = new Map();   // id -> [who took it, by turn]
  function claim(id, turn, nr) {   // -> true: it is theirs
    const c = claims.get(id) ?? [];
    if (c[turn] != null && c[turn] < nr) return false;
    if (c[turn] !== nr) c.length = turn;
    c[turn] = nr;
    claims.set(id, c);
    if (claims.size > 200) claims.delete(claims.keys().next().value);
    return true;
  }
  // Falls in fixed steps against the map's boxes, so it lands in the same place for everyone. A molotov that
  // hits something hard enough breaks there (its thrower's game says so: burst).
  const STEP = 1 / 90, LIE_R = 0.05, _n = new THREE.Vector3();
  function stepItem(it, dt) {
    it.t += dt;
    if (it.gone) { it.mesh.visible = false; return; }
    if (it.fuse != null) { air.fuse(it, dt); if (!items.has(it.id)) return; }
    if (it.fly) { air.step(it, dt); return; }
    if (it.in) {   // left in a body
      if (X.flesh?.lodged(it.in, it.mesh)) { it.p.copy(it.mesh.position); if (!SPEC[it.kind].loose) it.t = 0; it.rest = false; it.late = 0; return; }
      if ((it.late = (it.late ?? 0) + dt) < (it.wait ?? 0)) return;
      it.in = null; it.v.set(0, 0, 0);
    }
    if (it.on) { it.p.setFromMatrixPosition(it.mesh.matrix.multiplyMatrices(it.on.T.mesh.matrixWorld, it.on.rel)); it.mesh.position.copy(it.p); it.mesh.quaternion.setFromRotationMatrix(it.mesh.matrix); return; }   // (stuck in a crate)
    if (tumbles(it, dt)) return;
    if (it.rest) return;
    it.acc = Math.min(0.5, it.acc + dt);
    while (it.acc >= STEP && !it.rest) {
      it.acc -= STEP;
      it.v.y -= 9 * STEP;
      it.p.addScaledVector(it.v, STEP);
      if (SPEC[it.kind].breaks && it.live && it.t > 0.06 && hitsFlesh(it)) { it.rest = true; it.broke = _n.copy(it.v).negate().normalize().clone(); break; }
      if (it.fuse != null && it.t > (it.live ? 0.06 : 0.25) && it.t > (it.bump ?? 0) && it.v.x ** 2 + it.v.z ** 2 > 0.6 && hitsFlesh(it)) { it.bump = it.t + 0.3; it.v.x *= -0.15; it.v.z *= -0.15; sound('thunk', it.p, 0.5, 1.3, 1.5); }   // (a grenade bounces off whoever it hits and falls at their feet)
      for (const c of X.colliders()) {
        const { min: a, max: b } = c, p = it.p, r = LIE_R;
        if (p.x < a.x - r || p.x > b.x + r || p.y < a.y - r || p.y > b.y + r || p.z < a.z - r || p.z > b.z + r) continue;
        const d = [p.x - a.x + r, b.x + r - p.x, p.y - a.y + r, b.y + r - p.y, p.z - a.z + r, b.z + r - p.z];   // out the nearest side
        let k = 0;
        for (let i = 1; i < 6; i++) if (d[i] < d[k]) k = i;
        const ax = 'xyz'[k >> 1], s = k & 1 ? 1 : -1;
        p[ax] += s * d[k];
        if (SPEC[it.kind].breaks && it.v[ax] * s < -SPEC[it.kind].breaks) { it.rest = true; it.broke = new THREE.Vector3().setComponent(k >> 1, s); break; }
        if (it.v[ax] * s < 0) it.v[ax] *= SPEC[it.kind].fuse ? -0.42 : -0.25;
        if (k === 3) { it.v.x *= 0.9; it.v.z *= 0.9; if (it.v.lengthSq() < 0.05) it.rest = true; }
      }
      if (it.p.y < -3) { it.p.y = 0.1; it.rest = true; }
    }
    it.mesh.position.copy(it.p);
    if (it.spin && !it.rest) { it.mesh.rotation.x -= it.spin * dt; if (it.t > 0.05) X.fire.flame(rag(it.mesh), 0.13, it.id); }
    else if (it.spin) { it.spin = 0; it.mesh.rotation.x = 0; }
  }
  // With the physics here (phys/world.js) it is a solid thing of its own shape that tumbles, slides, lies on crates and
  // bodies and is knocked about. -> true: that moves it, not stepItem
  const HEAVY = { dagger: 0.9, pistol: 1.2, molotov: 0.8, grenade: 0.6, disc: 0.9, cleaver: 1.2, katana: 1.6, hammer: 6, jawsaw: 7, rocket: 6, axe: 3.2, scythe: 3 };
  function tumbles(it, dt) {
    if (it.on?.T.broken) { it.on = null; it.rest = false; it.v.set(0, 0, 0); }   // (what it was stuck in is in pieces)
    const ph = G.phys, sp = SPEC[it.kind];
    if (!ph?.on || it.kind === 'fruit') return false;
    if (!it.body) {
      if (it.rest || !W.has(it.kind) || !(it.body = ph.addItem(it, W.shape(it.kind), { mass: HEAVY[it.kind] ?? 2.2, quat: it.mesh.quaternion, spin: it.turnV, mine: it.mine, from: it.from ?? null, bounce: sp.fuse ? 0.45 : 0.18, friction: sp.fuse ? 0.5 : 0.55 }))) return false;
      it.knock = 0;
    }
    const T = it.body;
    it.v.copy(T.v);
    it.rest = T.rb.isSleeping();
    if (sp.breaks && it.live && it.t > 0.06 && (it.knock > sp.breaks || hitsFlesh(it))) { it.rest = true; it.broke = (it.knockN ?? _n.copy(it.v).negate()).clone().normalize(); ph.dropItem(it); }
    it.knock = 0;
    if (it.spin && !it.rest) { if (it.t > 0.05) X.fire.flame(rag(it.mesh), 0.13, it.id); } else it.spin = 0;
    return true;
  }
  const _rag = new THREE.Vector3();
  const rag = (mesh) => { mesh.updateWorldMatrix(true, false); return _rag.set(0, SPEC.molotov.rag, 0).applyMatrix4(mesh.matrixWorld); };
  function hitsFlesh(it) {   // a bottle in the air against apes and bodies (only its thrower looks)
    for (const nr of X.foes()) for (const s of shapesOf(nr)) if (segSeg(it.p, _v.copy(it.p).addScaledVector(it.v, STEP), s.a, s.b) < s.r + 0.05) return true;
    for (const y of X.dummies()) for (const s of y.shapes) if (segSeg(it.p, _v.copy(it.p).addScaledVector(it.v, STEP), s.a, s.b) < s.r + 0.05) return true;
    return !!X.flesh?.near(it.p, 0.05);
  }
  function burst(it, n) {   // your molotov broke: fire there, for everyone
    const seed = (Math.random() * 1e6) | 0, p = arr(it.p);
    removeItem(it.id);
    X.fire.burst(new THREE.Vector3().fromArray(p), n, seed, myNr());
    send({ k: 'bm', i: it.id, p, n: arr(n), s: seed });
  }
  function stepItems(dt) {
    for (const it of [...items.values()]) {
      stepItem(it, dt);
      if (!items.has(it.id)) continue;               // (it blew up)
      if (it.gone) { if (it.t > 6) removeItem(it.id); continue; }
      if (it.broke) { if (it.live) burst(it, it.broke); else if (it.t > 6) removeItem(it.id); else it.mesh.visible = false; continue; }   // (theirs: their game says where)
      if (it.kind === 'fruit') { it.mesh.rotation.y += dt * 0.8; it.mesh.position.y = it.p.y + 0.06 + Math.sin(clockT * 2.4) * 0.015; } else if (it.t > (it.ammo === 0 && SPEC[it.kind].gun ? 3 : X.lie)) removeItem(it.id);
    }
  }

  // ---------- in your hands ----------
  const _gq = new THREE.Quaternion();
  const RINGS = { bloodglass: 1.6, katana: 1, dagger: 1.5, cleaver: 1.25, scythe: 0.8, spear: 1.1, disc: 1.35 };   // the ring of steel as you take it
  function hold(h, kind, ammo, src, id) {
    const S = handSide(h), mesh = W.make(kind), H = { kind, ammo, mesh, src, id, S, h, at: performance.now(), wait: 0, fired: true, tilt: 0.55, side: 0, kick: 0, swung: 0, clangT: 0, hits: new Map(), prev: null };
    if (SPEC[kind].gun) {
      Object.assign(H, W.rayTilt(h));
      if (!SPEC[kind].saw) {
        H.plate = W.makePlate();
        H.plate.position.set(0, ...(SPEC[kind].plate ?? [0.137, 0]));   // standing on the back of the gun, clear of your hand
        H.plate.rotation.x = -0.25;
        H.plate.userData.draw(ammo);
        mesh.add(H.plate);
      }
    }
    h.grip.add(mesh);
    hands[S] = H;
    placeInHand(H);
    G.pulse(h, 0.6, 60);
    sound('pick', h.pos, 0.8, 1, 1.5);
    if (RINGS[kind]) sound('shing', h.pos, 0.6, RINGS[kind], 1.5);
    if (kind === 'molotov') sound('light', h.pos, 0.8, 1, 1.5);   // the rag catches as you take it
    if (kind === 'fruit') say('THE BONE FRUIT', 'HOLD IT TO YOUR MOUTH TO EAT IT', 4, '#ff8a70');
    return H;
  }
  function placeInHand(H) {
    W.gripPos(H.kind, H.mesh.position);
    W.gripQuat(H.kind, H.mesh.quaternion, H.tilt + H.kick, H.side);
    if (H.ease) { const k = THREE.MathUtils.smoothstep(H.ease.t, 0, 0.4); H.mesh.position.lerp(H.ease.p, 1 - k); H.mesh.quaternion.slerp(H.ease.q, 1 - k); if (k >= 1) H.ease = null; }
    if (H.met && H.two) H.mesh.quaternion.copy(H.two); else if (H.other) saws.place(H);   // (against the floor both hands give way with it: keepOut)
  }
  // the weapon in this hand stops on what it runs into (solid.js): your hand, as you see it, gives way with it. Your own
  // hand and body are placed already, so nothing here pushes or pulls you (index.html stepYou)
  const solid = createSolid(), _pq = new THREE.Quaternion(), _pp = new THREE.Vector3();
  function keepOut(h, dt) {
    // (no news of where your real hand is, the headset lost sight of it: from where it was, not from where it gave way to)
    if (h.gaveWay?.on && h.grip.matrix.equals(h.gaveWay.to)) { h.grip.matrix.copy(h.gaveWay.from).decompose(h.grip.position, h.grip.quaternion, h.grip.scale); h.grip.matrixWorldNeedsUpdate = true; h.grip.updateMatrixWorld(true); }
    if (h.gaveWay) h.gaveWay.on = false;
    const H = hands[handSide(h)];
    if (H?.h !== h || !W.has(H.kind) || H.kind === 'fruit') return;
    H.two = null;
    if (H.other) { H.met = false; placeInHand(H); (H.two = new THREE.Quaternion()).copy(H.mesh.quaternion); }   // (as both hands really hold it this frame, before it gives way)
    H.mesh.updateMatrix();
    const on = X.flesh?.onBlade(H), slices = on ? [...W.shape(H.kind), on] : W.shape(H.kind);   // (and the body stuck on it, once it is all the way on)
    const lift = X.flesh?.liftOf(H), raised = !!lift && lift.lengthSq() > 1e-8;
    if (raised) { const m = h.grip.matrixWorld.elements; m[12] += lift.x; m[13] += lift.y; m[14] += lift.z; }
    const r = solid.clearOf(h.grip, slices, H.mesh.matrix, X.colliders());
    if (!r) { H.met = false; if (raised) put(h, _pp.setFromMatrixPosition(h.grip.matrixWorld), null); return; }
    const now = performance.now() / 1000;
    if (!H.met && now - (H.metT ?? 0) > 0.18) {   // how hard it came down: the hand's speed into it
      const v = Math.max(0, -h.vel.dot(r.n)) + 0.6 * (H.prev?.sp ?? 0), k = Math.min(1, v / 4);
      if (v > 0.35) {
        const steel = SPEC[H.kind].melee && !SPEC[H.kind].club;
        sound(steel ? 'clang' : 'thunk', r.at, 0.12 + 0.5 * k, 0.9 + 0.25 * Math.random(), 1.8); G.pulse(h, 0.25 + 0.6 * k, 30 + 40 * k);
        if (steel && v > 1.6) W.spray(r.at, r.n, 0xffe0a0, 6);
        H.clangT = now;
      }
    }
    H.met = true; H.metT = now; (H.metN ??= new THREE.Vector3()).copy(r.n); (H.metAt ??= new THREE.Vector3()).copy(r.at);
    put(h, r.p, r.q);
  }
  function put(h, p, q) {   // the hand you see goes here (world)
    const up = h.grip.parent;
    const gave = (h.gaveWay ??= { from: new THREE.Matrix4(), to: new THREE.Matrix4(), on: false });
    gave.from.copy(h.grip.matrix); gave.on = true;
    up.worldToLocal(h.grip.position.copy(p));
    if (q) h.grip.quaternion.copy(up.getWorldQuaternion(_pq).invert().multiply(q));
    h.grip.matrix.compose(h.grip.position, h.grip.quaternion, h.grip.scale);
    gave.to.copy(h.grip.matrix);
    h.grip.matrixWorldNeedsUpdate = true;
    h.grip.updateMatrixWorld(true);
  }
  function takeAway(S) {   // out of your hand and gone
    const H = hands[S];
    if (!H) return null;
    H.mesh.removeFromParent();
    if (H.plate) { H.plate.material.map.dispose(); H.plate.material.dispose(); H.plate.geometry.dispose(); }
    X.flesh?.letGo(H);
    hands[S] = null;
    return H;
  }
  function drop(S, vel, ang) {
    const H = hands[S];
    if (!H) return;
    H.mesh.getWorldPosition(_v);
    const th = SPEC[H.kind].throw ?? 1;
    _v2.copy(vel ?? _v2.set(0, 0, 0)).multiplyScalar(th).clampLength(0, 9 * th);
    if (!clear(G.camera.getWorldPosition(_eye), _v)) _v.copy(_eye).setY(_eye.y - 0.2);   // never through a wall
    H.mesh.getWorldQuaternion(_q);
    const yaw = r2(new THREE.Euler().setFromQuaternion(_q, 'YXZ').y), id = H.id ?? myNr() * 1000 + (uid++ % 1000), p = arr(_v), v = arr(_v2), b = X.flesh?.leave(H) ?? undefined;
    takeAway(S);
    const it = addItem(id, H.kind, H.ammo, p, v, yaw);
    it.mine = true;
    const turned = r4(_q), spin = ang ? arr(_v2.copy(ang).clampLength(0, 18)) : undefined;
    if (!b) { it.mesh.quaternion.fromArray(turned); if (spin) it.turnV = _v2.fromArray(spin).clone(); }   // (it leaves the hand as it was held, turning as the hand turned)
    W.same(it.mesh, H.mesh);
    if (b) { it.in = b; X.flesh.lodged(b, it.mesh); }
    if (H.kind === 'molotov') { it.live = true; thrown(it); }
    it.nth = H.id != null ? (H.nth ?? 0) + 1 : 0;
    if (!it.nth) claims.delete(id);
    const f = !b && it.v.length() > (SPEC[H.kind].flies ? 4 : 1.8) && (SPEC[H.kind].flies || SPEC[H.kind].fuse) ? 1 : undefined;   // (put down it just lies there; thrown it flies, or its fuse burns)
    if (f) sendOff(it, true);
    send({ k: 'dw', i: id, w: KINDS.indexOf(H.kind), n: H.ammo, p, v, y: yaw, b, f, o: it.nth || undefined, q: turned, s: spin });
  }
  const r4 = (q) => [q.x, q.y, q.z, q.w].map((x) => Math.round(x * 1e4) / 1e4);
  const sendOff = (it, mine) => { if (SPEC[it.kind].flies) air.start(it, mine); else { it.live = mine; it.fuse = SPEC[it.kind].fuse; } };
  const thrown = (it) => { if (it.v.length() > 2) it.spin = 9; };   // (a bottle turns over as it flies)
  const dropBoth = () => { drop('L'); drop('R'); };
  const emptyHands = () => { takeAway('L'); takeAway('R'); };

  // a grip closes: true if it took something (or already holds something)
  function onGrab(h) {
    if (hands[handSide(h)] || saws.onGrab(h)) return true;
    let best = null, bestD = REACH;
    if (X.open()) {
      X.pads().forEach((p, i) => { if (p.t <= 0) { const d = padAt(p, _v).distanceTo(h.pos); if (d < bestD) { bestD = d; best = { pad: p, i }; } } });
      for (const it of items.values()) { if (it.broke || it.gone || it.fly || it.fuse != null || SPEC[it.kind].loose || (it.live && !it.rest)) continue; const d = it.p.distanceTo(h.pos); if (d < bestD) { bestD = d; best = { it }; } }
    }
    if (!best) return false;
    if (best.pad) {
      best.pad.t = best.pad.wait ?? X.padWait;
      hold(h, best.pad.kind, SPEC[best.pad.kind].ammo ?? 0, `p${best.i}`);
      send({ k: 'take', a: X.place(), p: best.i });
    } else {
      const { id, kind, ammo, mesh, in: body, nth: turn = 0 } = best.it;
      const p = mesh.position.clone(), q = mesh.quaternion.clone();
      removeItem(id);
      const H = hold(h, kind, ammo, `i${id}`, id);
      H.nth = turn;
      claim(id, turn, myNr());
      W.same(H.mesh, mesh);
      if (body) {   // it comes along with what it is in, turning into your fist
        h.grip.updateWorldMatrix(true, false);
        H.ease = { t: 0, p: h.grip.worldToLocal(p), q: h.grip.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q) };
        placeInHand(H);
        X.flesh?.retake(H, body);
      }
      send({ k: 'take', i: id, o: turn || undefined });
    }
    return true;
  }
  function onRelease(h, teleporting = false) {
    const S = handSide(h);
    if (saws.onRelease(h)) return true;
    if (hands[S]?.h !== h) return false;
    if (!teleporting) drop(S, h.vel, h.ang);
    return true;
  }
  // somebody took something; two hands on it in the same moment: the lower number has it
  function onTake(d, from) {
    const src = d.i != null ? `i${d.i}` : `p${d.p}`, pads = X.pads();
    if (d.i == null && d.a !== X.place()) return;
    const turn = d.o ?? 0;
    if (d.i != null && !claim(d.i, turn, from)) return;   // (somebody had it first, and may have put it down since)
    for (const S of ['L', 'R']) if (hands[S]?.src === src && (d.i != null ? (hands[S].nth ?? 0) >= turn : performance.now() - hands[S].at < 1200 && from < myNr())) { takeAway(S); say('TOO SLOW', `${label(from)} HAD IT FIRST`, 1.5); }
    if (d.i != null) { const it = items.get(d.i); if (it) { const t = theirs.get(from) ?? {}; t.took = it.mesh; theirs.set(from, t); } removeItem(d.i); }
    else if (pads[d.p]) pads[d.p].t = pads[d.p].wait ?? X.padWait;
  }

  // ---------- rays and shapes ----------
  const _eye = new THREE.Vector3(), _dir = new THREE.Vector3(), _hitN = new THREE.Vector3();
  // the first wall along a ray: its distance (or max), the wall's side in _hitN
  function rayWorld(o, d, max) {
    let best = max;
    _hitN.set(0, 0, 0);
    for (const c of X.colliders()) {
      let t0 = 0, t1 = best, ax = -1, ok = true;
      for (let k = 0; k < 3; k++) {
        const a = 'xyz'[k], dv = d[a], ov = o[a], mn = c.min[a], mx = c.max[a];
        if (Math.abs(dv) < 1e-9) { if (ov < mn || ov > mx) { ok = false; break; } continue; }
        let u0 = (mn - ov) / dv, u1 = (mx - ov) / dv;
        if (u0 > u1) { const w = u0; u0 = u1; u1 = w; }
        if (u0 > t0) { t0 = u0; ax = k; }
        if (u1 < t1) t1 = u1;
        if (t0 > t1) { ok = false; break; }
      }
      if (ok && t0 < best) { best = t0; _hitN.set(0, 0, 0); if (ax >= 0) _hitN['xyz'[ax]] = -Math.sign(d['xyz'[ax]]); }
    }
    return best;
  }
  function clear(a, b) { _dir.subVectors(b, a); const len = _dir.length(); return len < 1e-3 || rayWorld(a, _dir.divideScalar(len), len) >= len; }
  // what of another ape can be hit: balls and capsules round where it is on your screen
  const pool = Array.from({ length: 4 }, () => ({ part: '', a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0 })), shapeList = [];
  const _hd = new THREE.Vector3(), _fw = new THREE.Vector3();
  function shapesOf(nr) {
    shapeList.length = 0;
    const p = G.NET.remote?.(nr);
    if (!p || !p.group.visible || X.safe(nr)) return shapeList;
    const big = X.big(nr);
    _hd.copy(p.head.position).add(p.group.position);
    const put = (i, part, r) => { const s = pool[i]; s.part = part; s.r = r; shapeList.push(s); return s; };
    let s = put(0, 'head', big ? 0.24 : GRAB.head + 0.015); s.a.copy(_hd); s.b.copy(_hd); s.b.y -= 0.01;
    s = put(1, 'body', big ? 0.36 : GRAB.body.r + 0.01);
    s.a.copy(_hd).setY(_hd.y - (big ? 0.35 : GRAB.body.top)); s.b.copy(_hd).setY(_hd.y - (big ? BABOON_EYE_HEIGHT * 0.75 : GRAB.body.bottom - 0.08));
    _fw.set(0, 0, -1).applyQuaternion(p.head.quaternion);
    const yaw = Math.atan2(-_fw.x, -_fw.z);
    for (const [i, S] of [[2, 'L'], [3, 'R']]) {
      if (X.lost(nr, S) || !p.hands?.[S]) continue;
      s = put(i, S, big ? 0.11 : GRAB.hand);
      s.a.copy(p.hands[S]).add(p.group.position);
      s.b.set(GRAB.shoulder[0] * (S === 'L' ? -1 : 1), GRAB.shoulder[1], GRAB.shoulder[2]).applyAxisAngle(UP, yaw).multiplyScalar(big ? 2 : 1).add(_hd);
      s.b.sub(s.a); s.b.setLength(Math.min(s.b.length(), big ? 0.6 : GRAB.foreLen)).add(s.a);
    }
    return shapeList;
  }
  // nearest points of two segments; returns their distance, leaves how far along the first in segS
  let segS = 0;
  const _s1 = new THREE.Vector3(), _s2 = new THREE.Vector3(), _s0 = new THREE.Vector3(), _c1 = new THREE.Vector3(), _c2 = new THREE.Vector3();
  function segSeg(p1, q1, p2, q2) {
    _s1.subVectors(q1, p1); _s2.subVectors(q2, p2); _s0.subVectors(p1, p2);
    const a = _s1.lengthSq(), e = _s2.lengthSq(), f = _s2.dot(_s0), c = _s1.dot(_s0), b = _s1.dot(_s2), den = a * e - b * b, cl = THREE.MathUtils.clamp;
    let s = den > 1e-9 ? cl((b * f - c * e) / den, 0, 1) : 0, t = e > 1e-9 ? (b * s + f) / e : 0;
    if (t < 0) { t = 0; s = a > 1e-9 ? cl(-c / a, 0, 1) : 0; } else if (t > 1) { t = 1; s = a > 1e-9 ? cl((b - c) / a, 0, 1) : 0; }
    segS = s;
    return _c1.copy(p1).addScaledVector(_s1, s).distanceTo(_c2.copy(p2).addScaledVector(_s2, t));
  }
  // the first ape along a ray, up to `max` m: { nr, part, t }, a straw dummy ({ dummy, part, t }), a body lying or
  // standing about ({ flesh, t }), or null
  const _re = new THREE.Vector3();
  function rayApes(o, d, max) {
    let best = null;
    _re.copy(o).addScaledVector(d, max);
    const test = (shapes, who) => {
      for (const s of shapes) {
        const dist = segSeg(o, _re, s.a, s.b);
        if (dist > s.r) continue;
        const t = Math.max(0, segS * max - Math.sqrt(s.r * s.r - dist * dist));
        // (a head a hair behind the edge of the body still counts as the head)
        if (!best || t < best.t - (s.part === 'head' && who.nr === best.nr ? -0.08 : 0)) best = { ...who, part: s.part, t };
      }
    };
    for (const y of X.dummies()) test(y.shapes, { dummy: y });
    for (const nr of X.foes()) test(shapesOf(nr), { nr });
    const b = X.flesh?.ray(o, d, best ? best.t : max);
    return b ? { flesh: b, t: b.t } : best;
  }

  // ---------- shooting ----------
  const rng = (seed) => { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const _o = new THREE.Vector3(), _pd = new THREE.Vector3(), _rt = new THREE.Vector3(), _up = new THREE.Vector3(), _end = new THREE.Vector3();
  // the pellets of one shot fly the same on every screen (the seed); mine: they also hit
  // struck: whom it hit, on another player's word (nr, damage, part)
  function pellets(kind, o, d, seed, mine, struck = []) {
    const sp = SPEC[kind], rnd = rng(seed), hits = new Map(), left = new Set(struck.map((x) => x[0]));
    hits.flesh = [];
    _rt.crossVectors(d, UP); if (_rt.lengthSq() < 1e-4) _rt.set(1, 0, 0); _rt.normalize(); _up.crossVectors(_rt, d);
    for (let i = 0; i < sp.pellets; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * sp.spread;
      _pd.copy(d).addScaledVector(_rt, Math.cos(a) * r).addScaledVector(_up, Math.sin(a) * r).normalize();
      let t = rayWorld(o, _pd, sp.reach);
      const thing = G.phys?.cast(o, _pd, t) ?? null, struckT = thing?.T;   // (a crate or a drum in the way stops it and is pushed)
      if (thing) t = thing.t;
      const wall = !thing && t < sp.reach && _hitN.lengthSq() > 0;
      const to = t;
      _end.copy(o).addScaledVector(_pd, t);
      if (mine) for (const it of items.values()) if (it.kind === 'molotov' && !it.broke && segSeg(o, _end, it.p, _v.copy(it.p).setY(it.p.y + 0.12)) < 0.07) { it.broke = new THREE.Vector3(0, 1, 0); it.live = it.rest = true; }   // (a bottle lying there: shot, it goes up)
      const ape = mine ? rayApes(o, _pd, t) : null, body = mine ? ape?.nr : hitOf(o, _pd, t, struck);   // (the same pellets, so the same holes on every screen)
      if (body != null) { left.delete(body); pierce(body, kind, o, _pd, mine); }
      if (ape) {
        t = ape.t;
        const far = THREE.MathUtils.clamp((t - sp.near) / Math.max(1, sp.reach - sp.near), 0, 1), k = 1 - 0.8 * far;
        if (ape.flesh) hits.flesh.push(Object.assign(ape.flesh, { d: _pd.clone(), k }));
        else {
          const dmg = sp.dmg * k * (ape.part === 'head' ? HEADSHOT : ape.part === 'body' ? 1 : 0.7);
          const key = ape.dummy ?? ape.nr, was = hits.get(key) ?? { dmg: 0, part: ape.part, top: 0, at: new THREE.Vector3() };
          was.dmg += dmg;
          if (dmg >= was.top) { was.top = dmg; was.part = ape.part; was.at.copy(o).addScaledVector(_pd, t); }
          hits.set(key, was);
        }
        _end.copy(o).addScaledVector(_pd, t);
      }
      if (struckT && !ape) { if (mine) G.phys.shot(struckT, _end, _pd, 8 + (sp.dmg ?? 10) * 0.25); if (i % 2 === 0) W.spray(_end, _v.copy(_pd).negate(), struckT.kind === 'wood' ? 0xc8a070 : struckT.kind === 'drum' ? 0xffc070 : 0xb0aca4, 5); }
      if (i < 5) W.tracer(o, _end);
      // its hole in the wall: a bullet goes on through an ape into it, shot stays in
      if (wall && (kind !== 'shotgun' || !(ape || body != null || (!mine && X.flesh?.ray(o, _pd, to))))) G.marks.bullet(_v.copy(o).addScaledVector(_pd, to), _pd, X.flesh?.GUN[kind]?.hole ?? 0.008);
      if (wall && !ape && i % 2 === 0) W.spray(_end, _hitN, 0xffc070, 4);
    }
    for (const nr of left) pierce(nr, kind, o, d, false);   // (they stood a little elsewhere on this screen)
    return hits;
  }
  // a crossbow or a rocket launcher: the thing it shoots flies off as an item of its own (flight.js)
  function launch(H) {
    const sp = SPEC[H.kind], h = H.h;
    H.mesh.updateWorldMatrix(true, false);
    const d = new THREE.Vector3(0, 0, -1).transformDirection(H.mesh.matrixWorld), o = _o.set(0, sp.high ?? 0.068, -sp.muzzle).applyMatrix4(H.mesh.matrixWorld);
    if (!clear(h.pos, o)) o.copy(h.pos);
    const id = myNr() * 1000 + (uid++ % 1000), p = arr(o), v = arr(_v2.copy(d).multiplyScalar(sp.v));
    sendOff(addItem(id, sp.shoots, 0, p, v), true);
    send({ k: 'dw', i: id, w: KINDS.indexOf(sp.shoots), n: 0, p, v, y: 0, f: 1 });
    H.kick = Math.min(0.9, H.kick + sp.kick);
    G.pulse(h, 1, 120);
    if (H.kind === 'rocket') G.velocity.addScaledVector(d, -1.3);
  }
  const myOwn = [{ a: new THREE.Vector3(), b: new THREE.Vector3(), r: GRAB.head + 0.015 }, { a: new THREE.Vector3(), b: new THREE.Vector3(), r: GRAB.body.r + 0.01 }];
  function myShapes() {   // your own head and body, as the others hit them (shapesOf)
    const [h, b] = myOwn;
    G.camera.getWorldPosition(h.a); h.b.copy(h.a).y -= 0.01;
    b.a.copy(h.a).y -= GRAB.body.top; b.b.copy(h.a).y -= GRAB.body.bottom - 0.08;
    return myOwn;
  }
  function hitOf(o, d, t, struck) {
    let best = null, bt = t;
    _re.copy(o).addScaledVector(d, t);
    for (const [nr] of struck) for (const s of nr === X.myNr() ? myShapes() : shapesOf(nr)) if (segSeg(o, _re, s.a, s.b) < s.r && segS * t < bt) { bt = segS * t; best = nr; }
    return best;
  }
  // a pellet's hole in a player (gore/holes.js)
  function pierce(nr, kind, o, d, mine) {
    const g = X.flesh?.GUN[kind];
    if (g && !X.big(nr) && !X.safe(nr)) G.holes.shot(nr === X.myNr() ? 'me' : nr, o, d, g.hole, kind !== 'shotgun' ? g.exit : 0, mine);
  }
  function fire(H) {
    const sp = SPEC[H.kind], h = H.h;
    H.wait = sp.wait;
    if (H.ammo <= 0) { sound('dry', h.pos, 0.7, 1, 1.5); G.pulse(h, 0.3, 30); H.wait = 0.2; if (!H.told) { H.told = true; say('EMPTY', 'DROP IT AND TAKE ANOTHER ONE', 2, '#ffb040'); } return; }
    H.ammo--;
    H.plate.userData.draw(H.ammo);
    if (sp.shoots) { launch(H); return; }
    H.mesh.updateWorldMatrix(true, false);
    const d = new THREE.Vector3(0, 0, -1).transformDirection(H.mesh.matrixWorld), o = _o.set(0, 0.068, -sp.muzzle).applyMatrix4(H.mesh.matrixWorld);
    if (!clear(h.pos, o)) o.copy(h.pos);   // the barrel is poked into a wall: the shot stays on your side
    const seed = (Math.random() * 1e6) | 0, start = o.clone();
    const hits = pellets(H.kind, start, d, seed, true);
    shotFx(H.kind, start, d);
    H.kick = Math.min(0.9, H.kick + sp.kick);
    G.pulse(h, sp.auto ? 0.6 : 1, H.kind === 'shotgun' || H.kind === 'rifle' ? 130 : sp.auto ? 40 : 70);
    if (H.kind === 'rifle') G.velocity.addScaledVector(d, -0.6);
    if (H.kind === 'shotgun') G.velocity.addScaledVector(d, -1.1);   // it shoves you back a little
    const out = [];
    for (const [key, x] of hits) {
      if (typeof key === 'object') { key.hit(x.dmg); W.spray(x.at, _v.copy(d).negate(), 0xc8a452, 8); mark(h, false); continue; }
      out.push([key, Math.round(x.dmg), x.part]);
      bleed(x.at, d, x.dmg, true);
      mark(h, x.part === 'head');
    }
    if (hits.flesh.length) mark(h, X.flesh.shot(H.kind, hits.flesh, d));
    send({ k: 'sh', w: KINDS.indexOf(H.kind), a: arr(start), d: [d.x, d.y, d.z].map((v) => Math.round(v * 1e4) / 1e4), s: seed, ...(out.length ? { h: out } : {}) });
  }
  function shotFx(kind, o, d) {
    W.flash(o, d, kind === 'shotgun' ? 0.5 : kind === 'rifle' ? 0.42 : kind === 'smg' ? 0.22 : 0.3);
    if (kind !== 'shotgun') W.shell(_v.copy(o).addScaledVector(d, kind === 'rifle' ? -0.62 : -0.22), _v2.crossVectors(d, UP).normalize());
    sound(kind, o, kind === 'shotgun' ? 1.8 : kind === 'rifle' ? 2 : kind === 'smg' ? 1 : 1.3, 1, kind === 'shotgun' || kind === 'rifle' ? 6 : 4.5);
  }
  // What a blade, a bolt or a broken bone leaves in the skin of a living player (gore/holes.js), for whoever sees it.
  // c: how a blade lay (stepBlade). -> true: it paints its own blood round it
  const fine = (v) => [v.x, v.y, v.z].map((x) => Math.round(x * 1000) / 1000), _hp = new THREE.Vector3(), LOW = -0.33;   // m below the eyes: the belly
  function headOf(nr) { const p = nr === myNr() ? null : G.NET.remote?.(nr); return p ? _hp.copy(p.head.position).add(p.group.position) : G.camera.getWorldPosition(_hp); }
  function scar(nr, kind, at, d, c, mine) {
    const sp = SPEC[kind], g = X.flesh?.GUN[kind], key = nr === myNr() ? 'me' : nr;
    if (X.big(nr) || X.safe(nr) || sp?.club) return false;
    if (c || sp?.flies?.cuts) {
      const head = headOf(nr), off = c ? new THREE.Vector3().fromArray(c[0]) : at.clone().sub(head), y = off.y, out = Math.hypot(off.x, off.z);
      const where = y > -GRAB.body.top + 0.03 && out < 0.2 ? GASH.head : out > GRAB.body.r + 0.05 ? GASH.limb : y > LOW ? GASH.chest : GASH.belly;
      return G.holes.cut(key, { at: off.add(head), way: d.clone(), edge: c ? new THREE.Vector3().fromArray(c[1]) : new THREE.Vector3().crossVectors(d, UP).normalize(), into: c ? new THREE.Vector3().fromArray(c[2]) : d.clone(), k: c ? c[3] / 100 : 0.8, where, blunt: !!sp.blunt, mine });
    }
    if (kind !== 'bone' && !(sp?.flies && g)) return false;
    G.holes.shot(key, _v.copy(at).addScaledVector(d, -0.3), d, g?.hole ?? 0.015, 0, mine);
    return true;
  }
  function bleed(at, d, dmg, shot = false) {
    G.emitBlood(at, _v2.copy(d).setY(d.y + 0.3).normalize(), Math.min(26, 5 + dmg * 0.25), 2.2, 1.1);
    if (!shot) G.spatter.hit(at, d, 0.013 + dmg / 4500, Math.min(1, dmg / 60));
    if (shot) X.flesh?.fresh.push({ at: at.clone(), k: 0.3, air: true }); else X.flesh?.wet(at, Math.min(1, 0.1 + dmg / 90));
  }
  function mark(h, head) { sound('mark', h.pos, 0.7, head ? 1.45 : 1, 2); G.pulse(h, 0.6, 40); }   // you hit someone
  function onShot(d, from) {
    const kind = KINDS[d.w];
    if (!SPEC[kind]?.pellets) return;
    const o = new THREE.Vector3().fromArray(d.a), dir = new THREE.Vector3().fromArray(d.d).normalize();
    pellets(kind, o, dir, d.s, false, d.h);
    shotFx(kind, o, dir);
    for (const [v, dmg, part] of d.h ?? []) X.takeHit(v, from, dmg, part, kind, dir, { a: arr(_v.copy(o).addScaledVector(dir, 0.4)), d: d.d });
  }

  // ---------- swinging ----------
  const _ba = new THREE.Vector3(), _bb = new THREE.Vector3(), _ca = new THREE.Vector3(), _cb = new THREE.Vector3(), _rel = new THREE.Vector3(), _sw = new THREE.Vector3();
  function stepBlade(H, dt) {
    const sp = SPEC[H.kind], now = performance.now() / 1000;
    H.mesh.updateWorldMatrix(true, false);
    const x = sp.edge ?? 0.01;
    if (sp.line) { _ba.set(...sp.line[0], 0); _bb.set(...sp.line[1], 0); } else { _ba.set(x, sp.blade[0], 0); _bb.set(sp.tip ?? x, sp.blade[1], 0); }
    _ba.applyMatrix4(H.mesh.matrixWorld); _bb.applyMatrix4(H.mesh.matrixWorld);
    // how fast the outer blade moves against your own body: running into someone doesn't cut, swinging does
    _rel.lerpVectors(_ba, _bb, 0.7).sub(G.camera.getWorldPosition(_eye));
    const jumped = H.jumps !== G.HOOKS.jumps;   // you turned with the stick, or were put somewhere else: no swing
    H.jumps = G.HOOKS.jumps;
    if (!H.prev) { H.prev = { a: _ba.clone(), b: _bb.clone(), rel: _rel.clone(), sp: 0 }; return; }
    if (jumped) { H.prev.a.copy(_ba); H.prev.b.copy(_bb); H.prev.rel.copy(_rel); }
    if ((jumped || _bb.distanceTo(H.prev.b) > 28 * Math.max(dt, 1e-3)) && !H.flesh?.in) { H.prev.a.copy(_ba); H.prev.b.copy(_bb); H.prev.rel.copy(_rel); H.prev.sp = 0; return; }   // no arm is that quick: the headset lost your hand and found it again
    _sw.subVectors(_rel, H.prev.rel).divideScalar(Math.max(dt, 1e-3));
    const v = Math.min(12, _sw.length());
    H.prev.sp += (v - H.prev.sp) * Math.min(1, dt * 40);
    const speed = H.prev.sp, live = X.live();
    if (speed > sp.speed[0] * 1.6 && now - H.swung > 0.45) { H.swung = now; sound('swing', _bb, 0.5, sp.pitch ?? 1.05, 1.5); }
    if (live && sp.club) X.flesh?.club(H, sp, H.prev.a, H.prev.b, _ba, _bb, speed);
    else if (live) X.flesh?.blade(H, sp, H.prev.a, H.prev.b, _ba, _bb, _sw, speed, dt);
    if (speed > sp.speed[0]) {
      H.steps = (H.steps ?? 0) + 1;
      const k = THREE.MathUtils.clamp((speed - sp.speed[0]) / (sp.speed[1] - sp.speed[0]), 0, 1), base = sp.dmg[0] + (sp.dmg[1] - sp.dmg[0]) * k;
      const strike = (shapes, key) => {   // the blade's path this frame against one ape
        let best = null;
        for (let i = 1; i <= 4; i++) {
          _ca.lerpVectors(H.prev.a, _ba, i / 4); _cb.lerpVectors(H.prev.b, _bb, i / 4);
          for (const s of shapes) { const d = segSeg(_ca, _cb, s.a, s.b) - s.r - (sp.club?.r ?? 0); if (d < 0.02 && (!best || (s.part === 'head' && best.part !== 'head'))) best = { part: s.part, at: _c1.clone(), into: _c2.clone().sub(_c1).normalize(), edge: _cb.clone().sub(_ca).normalize() }; }
          if (best) break;
        }
        const was = H.hits.get(key), cooling = best && was && (now - was.t < sp.cool || (was.n === H.steps - 1 && now - was.t < 1));   // (not out of them since: the same cut, also when a frame took long)
        if (best) H.hits.set(key, { t: now, n: H.steps });      // (one swing, one cut: it has to come out of them before it cuts again)
        if (cooling) return null;
        if (best) { G.feel.play(H.h, sp.club ? 'chop' : 'slice', 0.4 + 0.6 * k); if (sp.club) G.punchFx(best.at, _v.copy(_sw).normalize().clone(), 0.5 + 0.5 * k, best.part === 'head'); else { G.playSound('slice', best.at, 1); if (k > 0.6) G.playSound('crunch', best.at, 0.5, 1.1, 0.02); } }
        return best;
      };
      for (const y of X.dummies()) { const b = strike(y.shapes, y); if (b) { y.hit(base * (b.part === 'head' ? 1.4 : 1)); W.spray(b.at, _v.copy(_sw).normalize(), 0xc8a452, 10); } }
      if (live) for (const nr of X.foes()) {
        const b = strike(shapesOf(nr), nr);
        if (!b || !clear(_eye, b.at)) continue;
        const arm = b.part === 'L' || b.part === 'R', dir = _sw.clone().normalize();
        const dmg = Math.round(sp.boss && X.big(nr) ? sp.boss : sp.limb && arm ? sp.limb : base * (b.part === 'head' ? 1.4 : arm ? 0.75 : 1));
        const c = sp.club ? undefined : [arr(_v.copy(b.at).sub(headOf(nr))), fine(b.edge), fine(b.into), Math.round(k * 100)];   // (for the gash: where from their head, how the blade lay, which way in, how hard)
        bleed(b.at, dir, dmg, scar(nr, H.kind, b.at, dir, c, true));
        mark(H.h, b.part === 'head');
        send({ k: 'hit', v: nr, n: dmg, p: b.part, w: KINDS.indexOf(H.kind), d: arr(dir), a: arr(b.at), c });
      }
      if (now - H.clangT > 0.35 && !clear(H.prev.b, _bb)) {   // the tip ran into a wall
        H.clangT = now;
        W.spray(H.prev.b, _hitN, 0xffe0a0, 7); sound('clang', _bb, 0.55, 1, 2); G.pulse(H.h, 0.7, 40);
      }
    }
    if (!sp.club) score(H, speed > sp.speed[0] * 0.7 && !H.flesh?.in);
    H.prev.a.copy(_ba); H.prev.b.copy(_bb); H.prev.rel.copy(_rel);
  }
  // Where the blade runs into a wall, floor or prop it scores it, from where it went in to where it came out (look/marks.js)
  // (your own stops on it, keepOut: then where it lies against it, from the point back)
  const _sc = new THREE.Vector3(), _sf = new THREE.Vector3(), _sd = new THREE.Vector3();
  function score(H, fast) {
    const len = _sc.subVectors(_bb, _ba).length(), d = _sc.divideScalar(len), M = H.score;
    let t = fast ? rayWorld(_ba, d, len) : len, on = t < len && _hitN.lengthSq() > 0;
    _sf.copy(_ba).addScaledVector(d, t);
    if (!on && fast && H.met) for (let i = 0; i < 4 && !on; i++) {
      const from = _v.lerpVectors(_bb, _ba, i / 5), far = 0.035;
      t = rayWorld(from, _sd.copy(H.metN).negate(), far); on = t < far && _hitN.lengthSq() > 0;
      if (on) _sf.copy(from).addScaledVector(_sd, t);
    }
    if (on) {
      const at = _sf;
      if (M && M.n.equals(_hitN) && M.a.distanceTo(at) < 0.9) { M.b.copy(at); return; }
      if (M) scored(H, M);
      H.score = { a: at.clone(), b: at.clone(), n: _hitN.clone(), way: _sw.clone() };
    } else if (M) scored(H, M);
  }
  function scored(H, M) {
    H.score = null;
    if (M.a.distanceTo(M.b) < 0.04) M.b.copy(M.a).addScaledVector(M.way.addScaledVector(M.n, -M.way.dot(M.n)).normalize(), 0.04);   // (just a nick)
    G.marks.slash(M.a, M.b, M.n);
    send({ k: 'mk', a: arr(M.a), b: arr(M.b), n: arr(M.n) });
  }
  function onMelee(d, from) {   // (a hit from a blade, or a broken bone: gore/duel.js)
    const dir = new THREE.Vector3().fromArray(d.d), at = new THREE.Vector3().fromArray(d.a);
    const sp = SPEC[KINDS[d.w]];
    if (!sp) return;
    if (sp.jet) { if (d.v === myNr()) X.fire.catchMe(from); }
    else if (KINDS[d.w] === 'fist') G.punchFx(at, dir, Math.min(1, d.n / 24), d.p === 'head');
    else { bleed(at, dir, d.n, scar(d.v, KINDS[d.w], at, dir, d.c, false)); if (sp.club) G.punchFx(at, dir, Math.min(1, d.n / 80), d.p === 'head'); else { if (sp.saw) sound('grind', at, 1, 0.8, 3); G.playSound('slice', at, sp.saw ? 0.6 : 1); if (d.n > 40) G.playSound('crunch', at, 0.5, 1.1, 0.02); } }
    X.takeHit(d.v, from, d.n, d.p, KINDS[d.w], dir, d);
    if (sp.limb && d.v === myNr() && (d.p === 'L' || d.p === 'R')) X.loseArm?.(d.p);   // (still alive: the arm it hit comes off)
  }

  function stepHands(dt) {
    air.begin(dt);
    saws.hush();
    for (const S of ['L', 'R']) {
      const H = hands[S];
      if (!H) continue;
      if (!H.h.source) { drop(S); continue; }
      H.wait -= dt;
      if (H.kick > 0) H.kick = Math.max(0, H.kick - dt * (0.4 + H.kick * 7));
      placeInHand(H);
      if (X.use?.(H)) continue;
      if (H.ease) { H.ease.t += dt; placeInHand(H); }
      if (SPEC[H.kind].melee) { if (X.flesh) X.flesh.by = H; try { stepBlade(H, dt); } finally { if (X.flesh) X.flesh.by = null; } continue; }
      if (H.kind === 'molotov') { X.fire.flame(rag(H.mesh), 0.11, S === 'L' ? 1 : 2); continue; }
      if (SPEC[H.kind].saw) { saws.step(H, dt); continue; }
      if (!SPEC[H.kind].gun) continue;                     // (a grenade, a saw disc: only thrown)
      const v = H.h.source.gamepad?.buttons?.[0]?.value ?? 0;
      if (SPEC[H.kind].jet) { H.on = v > 0.5 && H.ammo > 0 && X.live(); if (H.on) air.pour(H, dt); else if (v > 0.55 && !H.fired && H.ammo <= 0) { H.fired = true; fire(H); } if (v < 0.35) H.fired = false; continue; }
      if (v < 0.35 || (SPEC[H.kind].auto && H.ammo > 0)) H.fired = false;   // (a pull a shot, but for the machine gun)
      if (v > 0.55 && !H.fired && H.wait <= 0 && X.live()) { H.fired = true; fire(H); }
    }
  }

  // ---------- the others' weapons, in their hands as they are this frame ----------
  const theirs = new Map();   // nr -> { L, R }: { kind, mesh }
  const _gp = new THREE.Vector3(), _go = new THREE.Vector3();
  function forget(nr) { const t = theirs.get(nr); t?.L?.mesh.removeFromParent(); t?.R?.mesh.removeFromParent(); theirs.delete(nr); }
  // Blood on what is held (stain.js), everyone's: on the blade that made a fresh wound where it hit, by how deep it went
  // (whoever holds it tells the others: 'ws'; a Jawsaw stays in what it cuts, so that can be seen),
  // drops on whatever else is close. One frame's wounds are one hit. Yours also wets the hand that holds it.
  const _wa = new THREE.Vector3(), _wb = new THREE.Vector3(), _wl = new THREE.Line3();
  function bloody(H, mine) {
    const fresh = X.flesh?.fresh;
    if (!H || !fresh?.length) return;
    H.mesh.updateWorldMatrix(true, false);
    const sp = SPEC[H.kind], L = sp.line;
    if (sp.saw) _wl.set(_wa.fromArray(SAW.a), _wb.fromArray(SAW.b));
    else if (L) _wl.set(_wa.set(...L[0], 0), _wb.set(...L[1], 0));
    else if (sp.gun) _wl.set(_wa.set(0, 0.05, 0), _wb.set(0, 0.068, -sp.muzzle));
    else _wl.set(_wa.set(0, sp.blade?.[0] ?? 0, 0), _wb.set(sp.edge ?? 0, sp.blade?.[1] ?? 0.15, 0));
    let hit = null, deep = 0, run = 0, drop = null, near = 0;
    for (const w of fresh) {
      H.mesh.worldToLocal(_v.copy(w.at));
      const d = _wl.closestPointToPoint(_v, true, _v2).distanceTo(_v);
      if ((sp.melee ? mine : sp.saw) && !w.air && (w.by ? w.by === H : d < (mine ? 0.14 : 0.25))) { if (w.run) run = Math.max(run, w.run); else if (w.k > deep) { deep = w.k; hit = (hit ?? _hw).copy(sp.club ? _v.sub(_v2).clampLength(0, 0.09).add(_v2) : _v2); } }
      else if (d < 0.4 && w.k * (1 - d / 0.4) > near) { near = w.k * (1 - d / 0.4); drop = (drop ?? _dw).copy(_v2); }
    }
    if (!hit && !run && !drop) return;
    const g = W.maskOf(H.mesh);
    if (!g) return;
    if (hit) g.hit(hit, deep);
    if (run) g.stab(run, 0.3);
    if ((hit || run) && mine && !sp.saw) send({ k: 'ws', s: H.S, ...(hit ? { h: mm([hit.x, hit.y, hit.z, deep]) } : {}), ...(run ? { r: mm([run])[0] } : {}) });
    if (drop && !hit) g.splash(drop, near);
    if (!mine) return;
    const len = sp.blade ? sp.blade[1] : 0;
    for (const w of fresh) G.handHit?.(H.h, w.at, w.run && w.by === H ? 0.5 * THREE.MathUtils.smoothstep(w.run, len * 0.55, len) : w.k * 0.22);   // (in up to the hilt: the fist is against the wound)
  }
  const _hw = new THREE.Vector3(), _dw = new THREE.Vector3(), mm = (a) => a.map((v) => Math.round(v * 1000));
  function onStain(d, from) {   // their blade hit something: they say where on it (their hand is seen a moment late, long past it)
    const H = theirs.get(from)?.[d.s === 'L' ? 'L' : 'R'], g = H && W.maskOf(H.mesh);
    if (!g) return;
    if (Array.isArray(d.h)) g.hit(_hw.fromArray(d.h).divideScalar(1000), d.h[3] / 1000);
    if (d.r > 0) g.stab(d.r / 1000, 0.3);
  }
  function stepTheirs(none = null, dt = 0) {   // none(nr): that ape shows no weapons now
    bloody(hands.L, true); bloody(hands.R, true);
    const ps = X.players();
    for (const nr of [...theirs.keys()]) if (!ps.includes(nr)) forget(nr);
    for (const nr of ps) {
      const p = nr === myNr() ? null : G.NET.remote?.(nr);
      if (!p) continue;
      const t = theirs.get(nr) ?? {};
      theirs.set(nr, t);
      for (const S of ['L', 'R']) {
        const kind = p.hands && p.handQ && p.group.visible && !none?.(nr) ? heldKind(p.aw | 0, S) : '';
        if ((t[S]?.kind ?? '') !== (kind || '')) { if (t[S]) t.put = t[S].mesh; t[S]?.mesh.removeFromParent(); t[S] = null; if (kind && W.has(kind)) { t[S] = { kind, mesh: W.make(kind) }; root.add(t[S].mesh); if (t.took?.userData.kind === kind) { W.same(t[S].mesh, t.took); t.took = null; } } }
        if (!t[S]) continue;
        const m = t[S].mesh;
        m.position.copy(W.gripPos(kind, _gp)).applyQuaternion(p.handQ[S]).add(p.hands[S]).add(p.group.position);
        m.quaternion.copy(p.handQ[S]).multiply(W.gripQuat(kind, _gq));
        bloody(t[S], false);
        if (SPEC[kind].saw) { const O = S === 'L' ? 'R' : 'L'; saws.theirs(t[S], `${nr}${S}`, heldKind(p.aw | 0, O) || !p.hands[O] ? null : _go.copy(p.hands[O]).add(p.group.position), !!(p.aw & (S === 'L' ? AW.onL : AW.onR)), dt); }
        if (SPEC[kind].jet && (p.aw & (S === 'L' ? AW.onL : AW.onR))) { air.jet(m, nr); t[S].noise = (t[S].noise ?? 0) - dt; if (t[S].noise <= 0) { t[S].noise = 0.27; sound('jet', m.position, 0.9, 1, 3); } }
        if (kind === 'molotov') X.fire.flame(rag(m), 0.11, nr * 2 + (S === 'L' ? 0 : 1));
      }
    }
  }
  const code = () => KINDS.indexOf(hands.L?.kind ?? '') + 64 * KINDS.indexOf(hands.R?.kind ?? '') + (hands.L?.on ? AW.onL : 0) + (hands.R?.on ? AW.onR : 0);

  // ---------- messages ----------
  const list = () => ({ pads: X.pads().map((p, i) => [i, r2(p.t)]).filter((x) => x[1] > 0 && x[1] < 1e6), items: [...items.values()].filter((it) => !it.broke && !it.gone && !it.fly && it.fuse == null).map((it) => [it.id, KINDS.indexOf(it.kind), it.ammo, arr(it.p), it.in ?? 0, it.nth ?? 0, r4(it.mesh.quaternion)]) });
  function setList(d) {   // you came in while they were at it: what lies where
    (d.pads ?? []).forEach(([i, t]) => { const p = X.pads()[i]; if (p) p.t = t; });
    for (const [id, w, n, p, b, turn, q] of d.items ?? []) if (W.has(KINDS[w])) { const it = addItem(id, KINDS[w], n, p, [0, 0, 0]); it.nth = turn ?? 0; if (q) it.mesh.quaternion.fromArray(q).normalize(); if (b) { it.in = b; it.wait = 6; } }   // (its body may still be on the way)
  }
  // the one they just let go of (their hand may be seen to open before or after): its blood stays on it
  function bloodied(nr, kind) { const t = theirs.get(nr); return [t?.R?.mesh, t?.L?.mesh, t?.put].find((m) => m?.userData.kind === kind) ?? null; }
  function onMessage(d, from) {   // true: it was one of these
    if (d.k === 'take') onTake(d, from);
    else if (d.k === 'dw') { if (W.has(KINDS[d.w]) && !(d.o && (claims.get(d.i)?.[d.o - 1] ?? from) !== from)) { const it = addItem(d.i, KINDS[d.w], d.n, d.p, d.v, d.y); it.moved = true; it.from = from; if (d.q) it.mesh.quaternion.fromArray(d.q).normalize(); if (d.s) it.turnV = new THREE.Vector3().fromArray(d.s); it.nth = d.o ?? 0; W.same(it.mesh, bloodied(from, it.kind)); if (d.b) { it.in = d.b; it.wait = 1.5; X.flesh?.lodged(d.b, it.mesh); } if (it.kind === 'molotov') thrown(it); if (d.f) sendOff(it, false); } }
    else if (d.k === 'sh') onShot(d, from);
    else if (d.k === 'hit') onMelee(d, from);
    else if (d.k === 'ws') onStain(d, from);
    else if (d.k === 'mk') G.marks.slash(new THREE.Vector3().fromArray(d.a), new THREE.Vector3().fromArray(d.b), new THREE.Vector3().fromArray(d.n));
    else if (d.k === 'bm') { removeItem(d.i); X.fire.burst(new THREE.Vector3().fromArray(d.p), new THREE.Vector3().fromArray(d.n), d.s, from); }
    else return air.onMessage(d, from);
    return true;
  }
  function clearAll() { emptyHands(); clearItems(); air.clear(); saws.hush(); for (const nr of [...theirs.keys()]) forget(nr); }

  const GRIPS = { fruit: { index: 0.45, big: 0.5, thumb: 0.4, wide: true }, melee: { index: 0.9, big: 0.95, thumb: 0.9 }, molotov: { index: 0.88, big: 0.92, thumb: 0.85 }, grenade: { index: 0.6, big: 0.68, thumb: 0.6 }, disc: { index: 0.9, big: 0.95, thumb: 0.9 }, gun: { index: 0.38, big: 0.9, thumb: 0.85 } };
  const saws = createSaws(G, { hands, X, W, sound, SPEC: SPEC.jawsaw, SND: X.SND, shapesOf, segSeg, rayWorld, hitN: _hitN, clear, bleed, scar, headOf, mark, handSide, code: (kind) => KINDS.indexOf(kind) });
  const air = createFlight(G, W, X, sound, { items, removeItem, rayWorld, wallSide: _hitN, rayApes, segSeg, shapesOf, clear, bleed, scar, mark, arr });
  return {
    air, saws, hands, items, theirs, setUpPads, stepPads, stepItems, stepHands, keepOut, stepTheirs, addItem, removeItem, clearItems, hold, takeAway, drop, dropBoth, emptyHands, onGrab, onRelease, onMessage,
    rayWorld, clear, shapesOf, segSeg, rayApes, fire, mark, bleed, code, list, setList, clearAll, handSide,
    handGrip: (h) => { if (saws.helps(h)) return GRIPS.melee; const H = hands[h.source ? handSide(h) : 'L']; return H?.h === h ? GRIPS[H.kind] ?? (SPEC[H.kind].melee ? GRIPS.melee : GRIPS.gun) : null; },
    torchHand: () => (hands.R && !hands.L ? G.hands.find((h) => h.handedness === 'left') ?? null : null),
  };
}
