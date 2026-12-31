// Stabbing other players with a broken bone (Shady, Dec 22: "stab people with leftover bones", "when stabbed in
// specific places you die immediately"). The bone sticking out of a torn-off part goes into another player's ape
// like it goes into a dummy. In the heart, throat or head: dead at once. Anywhere else it hurts: three or so body
// stabs kill. Dead, your body drops where you were with the wound in it, and a few seconds later you are back.
// Weapons (weapons/playground.js: katana, sword, axe, guns, fire) hit the same way: takeHit with w, the weapon.
//
// Your own game decides what you hit (message 'p'), the ape that is hit keeps its own health and says when it died
// ('d'). This is for the playground; in an Arena match the hit goes through the Arena's own health and points
// (HOOKS.stabbing). On Bonegrin's map apes don't kill each other: only Bonegrin does.
import * as THREE from 'three';
import { createHud } from '../baboon/hud.js';
import { SPEC, withA } from '../weapons/models.js';

export const HIT = { hp: 100, body: 38, head: 48, hand: 16, dead: 4, safe: 2, regenWait: 7, regen: 8, cool: 0.45 };
// an ape's shape round its eyes (as in baboon/hunt.js GRAB, m), and the spots that kill: from the eyes, turned with
// where the body faces (x right, y up, z back)
const SHAPE = { head: { at: [0, 0.01, 0.05], r: 0.135 }, body: { top: 0.19, bottom: 0.4, r: 0.145 }, hand: 0.07 };   // (0.49 m from the eyes to the floor)
const BIG = { head: { at: [0, 0, 0], r: 0.24 }, body: { top: 0.35, bottom: 1.2, r: 0.36 }, hand: 0.11 };   // Bonegrin (no spot of his kills at once)
const SPOTS = { brain: { at: [0, 0.045, 0.085], r: 0.075 }, throat: { at: [0, -0.165, 0.05], r: 0.06 }, heart: { at: [-0.02, -0.33, 0.035], r: 0.07 } };
const MAX_CORPSES = 4, ID = 700000;
const clamp = THREE.MathUtils.clamp;

export function createDuel(G, D) {
  const { say, step: stepHud, hide, redOut } = createHud(G);
  const me = { hp: HIT.hp, max: HIT.hp, dead: false, t: 0, safe: 0, hurt: 99, n: 0 };
  const gone = new Map();      // nr -> s until they are back (their body lies there meanwhile)
  const cool = new Map();      // `${part}` -> time it may stab again
  const _t = new THREE.Vector3(), _a = new THREE.Vector3(), _h = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3(), _v = new THREE.Vector3(), _o = new THREE.Vector3(), _e = new THREE.Vector3(), _hq = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  const seg = new THREE.Line3();
  let now = 0, map = '';
  const myNr = () => G.NET.roster?.()?.me ?? 0;
  const arr = (v) => [v.x, v.y, v.z].map((c) => Math.round(c * 1000) / 1000), V = (a) => new THREE.Vector3().fromArray(a);
  const place = ([x, y, z], yaw, eye, out) => out.set(x, y, z).applyAxisAngle(UP, yaw).add(eye);
  const yawOf = (q) => { _v.set(0, 0, -1).applyQuaternion(q); return Math.atan2(-_v.x, -_v.z); };   // (0: facing -z)
  // the Arena's match: { hit(msg, at, dir), on(), safe(nr), big(nr) } (HOOKS.stabbing); the playground: here
  const canHit = () => (G.currentMap === 'playground' ? !me.dead : !!G.HOOKS.stabbing?.on());

  // the first ape the point goes into on its way from a to b: { nr, part, spot, at }
  function find(a, b, axis, len) {
    const r = G.NET.roster?.();
    if (!r) return null;
    for (const nr of r.players) {
      if (nr === r.me || gone.has(nr) || G.HOOKS.stabbing?.safe(nr)) continue;
      const p = G.NET.remote?.(nr);
      if (!p?.group.visible) continue;
      const eye = _e.copy(p.head.position).add(p.group.position);
      if (eye.distanceToSquared(b) > 3) continue;
      const yaw = yawOf(p.head.quaternion), big = (G.HOOKS.stabbing ?? api).big(nr), SH = big ? BIG : SHAPE;
      seg.set(a, b);
      let part = null, at = null;
      const hit = (name, c, rad) => { if (part) return; seg.closestPointToPoint(c, true, _q); if (_q.distanceTo(c) < rad && a.distanceTo(c) > rad * 0.8) { part = name; at = _q.clone(); } };
      hit('head', place(SH.head.at, yaw, eye, _o).clone(), SH.head.r);
      if (!part) { const y = clamp((a.y + b.y) / 2, eye.y - SH.body.bottom, eye.y - SH.body.top); hit('body', place([0, 0, 0.05], yaw, eye, _o).setY(y).clone(), SH.body.r); }
      for (const S of ['L', 'R']) if (!part && p.hands?.[S]) hit(S, _o.copy(p.hands[S]).add(p.group.position), SH.hand);
      if (!part) continue;
      // how far the bone goes in from there, and does that reach a spot that kills?
      let spot = null;
      if (!big && part.length > 1) {
        seg.set(at, _h.copy(at).addScaledVector(axis, len + 0.035));
        for (const k in SPOTS) { const c = place(SPOTS[k].at, yaw, eye, _o); if (seg.closestPointToPoint(c, true, _q).distanceTo(c) < SPOTS[k].r) { spot = k; break; } }
      }
      return { nr, part, spot, at };
    }
    return null;
  }
  // the bones in your hands: point first and fast enough into someone?
  function stepMine(dt) {
    for (const h of G.hands) {
      const W = h.held;
      if (!W?.pieces || W.primary !== h) continue;
      for (const p of W.pieces) for (const bl of p.blades ?? []) {
        D.bladeWorld(p, bl, _t, _a);
        const was = bl.duel ??= { p: _t.clone(), t: 0 };
        _p.subVectors(_t, was.p);
        const sp = _p.length() / dt;
        if (now - was.t < 0.2 && sp > D.STAB.speed && sp < 25 && _p.dot(_a) > D.STAB.cone * _p.length() && !((cool.get(bl) ?? 0) > now)) {
          const o = find(was.p, _t, _a, bl.len);
          if (o) {
            cool.set(bl, now + HIT.cool);
            const k = clamp((sp - D.STAB.speed) / 3, 0, 1), n = o.spot ? 250 : Math.round((o.part === 'head' ? HIT.head : o.part === 'body' ? HIT.body : HIT.hand) * (0.75 + 0.45 * k));
            fx(o.nr, o.at, _a, k, o.spot);
            D.bloody(bl);
            G.feel.play(h, o.spot ? 'kill' : 'stabbone', k);
            const msg = { v: o.nr, n, p: o.part, s: o.spot ?? 0 };
            if (G.HOOKS.stabbing) G.HOOKS.stabbing.hit(msg, o.at, _a, h); else D.send({ k: 'p', ...msg, a: arr(o.at), d: arr(_a) });
          }
        }
        was.p.copy(_t); was.t = now;
      }
    }
  }
  function fx(nr, at, axis, k, spot) {
    G.emitBlood(at, _v.copy(axis).negate().setY(0.35 - axis.y).normalize(), (spot ? 85 : 24) + 26 * k, spot ? 3 : 1.7, spot ? 1.1 : 0.7);
    if (!(G.HOOKS.stabbing ?? api).big(nr)) G.holes.shot(nr === myNr() ? 'me' : nr, _v.copy(at).addScaledVector(axis, -0.3), axis, 0.015, 0, true);
    G.spatter.hit(at, axis, 0.026, spot ? 1 : 0.5 + 0.3 * k);
    G.playSound('bonestab', at, 1 + 0.3 * k, spot ? 0.85 : 1);
    if (spot) G.playSound('suck', at, 0.8, 0.75, 0.08);
  }

  // your fist landed on them (gore/punch.js)
  const punch = (nr, m, at, dir) => D.send({ k: 'p', v: nr, n: m.n, p: m.p, s: 0, w: 'fist', a: arr(at), d: arr(dir) });

  // ---------- you are the one stabbed (playground) ----------
  function flash(a) { redOut.visible = true; redOut.material.opacity = Math.max(redOut.material.opacity, a); }
  function takeHit(d, from) {
    if (G.currentMap !== 'playground' || me.dead || me.safe > 0) return;
    me.hp -= d.n; me.hurt = 0;
    const burn = !!SPEC[d.w]?.burns;
    flash(d.s ? 0.85 : burn ? 0.28 : d.w ? Math.min(0.6, 0.2 + d.n / 150) : 0.5);
    if (!burn) for (const h of G.hands) G.pulse(h, 1, d.s ? 350 : 130);
    G.velocity.addScaledVector(_v.fromArray(d.d), (d.w ? SPEC[d.w].push : 1.3) * (me.max > HIT.hp ? 0.4 : 1));
    if (me.hp <= 0) die(d, from);
    else if (!d.w) say('YOU WERE STABBED', d.p === 'head' ? 'THAT WAS CLOSE' : '', 1.6, '#ff6a4a');
  }
  const WHERE = { heart: 'IN THE HEART', throat: 'IN THE THROAT', brain: 'IN THE HEAD' };
  function die(d, from) {
    const eye = G.camera.getWorldPosition(new THREE.Vector3()), yaw = yawOf(G.camera.getWorldQuaternion(_hq)), id = ID + (myNr() % 1000) * 100 + (me.n++ % 100);
    const msg = { k: 'd', w: d.w, id, a: arr(eye), y: Math.round(yaw * 100), at: d.a, d: d.d, s: d.s, p: d.p, c: G.myColor, by: from };
    for (const h of G.hands) G.release(h);
    corpse(msg, 'me');
    G.NET.ownApe?.(id);
    D.send(msg);
    fall(from, how(d));
  }
  // the part of dying that is the same however it came (torn apart by Bonegrin: weapons/playground.js)
  function fall(from, sub) {
    me.dead = true; me.t = 0; me.hp = 0;
    api.onFall?.();
    G.setPlayerLook({ visible: false });
    G.HOOKS.stun = HIT.dead;
    flash(0.85);
    say(from === myNr() || from < 0 ? 'YOU DIED' : `APE ${from} KILLED YOU`, sub, HIT.dead, '#ff4a30');
  }
  function vanish(nr) { gone.set(nr, HIT.dead); G.NET.setRemoteLook?.(nr, { hidden: true }); }   // (their body lies there meanwhile)
  function how(d) {
    if (!d.w) return d.s ? `STABBED ${WHERE[d.s]}` : 'STABBED TO DEATH';
    if (SPEC[d.w].burns) return 'BURNED TO DEATH';
    if (SPEC[d.w].how) return SPEC[d.w].how;
    if (d.w === 'fist') return 'PUNCHED TO DEATH';
    if (!SPEC[d.w].melee) return d.p === 'head' ? 'SHOT IN THE HEAD' : `SHOT WITH ${withA(d.w)}`;
    return d.p === 'head' ? 'LOST THE HEAD' : d.p === 'body' ? 'CUT IN HALF' : 'LOST AN ARM AND ALL THE BLOOD';
  }
  function comeBack() {
    Object.assign(me, { dead: false, hp: HIT.hp, max: HIT.hp, safe: HIT.safe, hurt: 99 });
    G.HOOKS.stun = 0;
    redOut.visible = false;
    G.setPlayerLook({ visible: true });
    G.respawn();
  }
  // the body of a player who died: a dummy in their coat where they were, limp, with the wound in it
  function corpse(d, who) {   // who: whose it is ('me' or their number)
    if (who != null) prune();
    const eye = V(d.a), b = G.spawnApe(eye.x, eye.y - 0.7, eye.z, d.id, { yaw: d.y / 100 + Math.PI, color: d.c });
    b.obj.updateMatrixWorld(true);
    const hp = b.pieces.find((p) => p.name === 'head_L'), y = hp.node.getWorldPosition(_v).y;
    // (its head where theirs was, but never in the ground: a dummy sits 20 cm taller than a player)
    let g = 0;
    for (const c of G.colliders) if (c.max.y > g && c.max.y <= eye.y && eye.x > c.min.x && eye.x < c.max.x && eye.z > c.min.z && eye.z < c.max.z) g = c.max.y;
    b.obj.position.y += Math.max(eye.y - 0.02 - y, g + 0.01 - (eye.y - 0.7));
    b.ape.again = () => corpse(d, null);
    if (who != null) G.holes.onto(b, who, d.w || (d.s != null ? 'bone' : null));
    if (d.w) G.flesh.finish(b, d.w, d.p, V(d.at), V(d.d).lengthSq() > 0.01 ? V(d.d).normalize() : new THREE.Vector3(0, 0, 1));
    else woundIt(b, { a: d.at, d: d.d, p: d.p, s: d.s });
  }
  // the newest few players' bodies stay (their ids start at 100000: baboon/hunt.js), one more is about to lie there
  function prune(max = MAX_CORPSES - 1) {
    const ids = [...new Set(G.bodies.filter((b) => b.ape?.id >= 100000).map((b) => b.ape.id))];
    while (ids.length > max) { const id = ids.shift(); for (const b of G.bodies.slice()) if (b.ape?.id === id && !b.primary && !b.netHeld) { G.disposeApe(b); G.removeBody(b); } }
  }
  // the wound that killed them, in the nearest skin of the part they were stabbed in; it bleeds, and the body goes limp
  function woundIt(b, { a, d, p, s }) {
    const at = V(a), axis = V(d).normalize(), kind = p === 'head' ? 'head' : p === 'body' ? 'torso' : 'forearm';
    b.obj.updateMatrixWorld(true);
    const near = (q) => q.node.getWorldPosition(_v).distanceTo(at);
    const list = b.pieces.filter((q) => q.kind === kind && (kind !== 'forearm' || q.side === p)), tp = list.sort((q, r) => near(q) - near(r))[0] ?? b.pieces.find((q) => q.kind === 'torso');
    const hit = D.skinAt(tp, at.clone().addScaledVector(axis, -0.25), axis, 0.6);
    const hole = hit?.hole ?? tp.node.worldToLocal(at.clone()), n = hit?.n ?? axis.clone().negate().applyQuaternion(tp.node.getWorldQuaternion(_hq).invert());
    D.stabWound(b, tp, hole, n, 0.02, 0.8);
    D.wounds.lethal(b, tp, hole, n, s || 'heart');
  }

  function fromNet(d, from) {
    if (d.k === 'p') {
      if (d.w === 'fist') G.punchFx(V(d.a), V(d.d).normalize(), Math.min(1, d.n / 24), d.p === 'head'); else fx(d.v, V(d.a), V(d.d).normalize(), 0.7, d.s);
      if (d.v === myNr()) takeHit(d, from);
    } else if (d.k === 'd') {
      if (G.currentMap !== 'playground') return;
      if (d.by === myNr() && api.big(from)) setTimeout(() => G.trophies?.earn(0, say), 2400);   // (its skull, trophies.js)
      vanish(from);
      corpse(d, from);
      if (d.by === myNr()) say(`YOU KILLED APE ${from}`, d.w || d.s ? how(d) : '', 2.2, '#ffd070');
    }
  }
  function step(dt) {
    now += dt;
    if (map !== G.currentMap) { map = G.currentMap; reset(); }
    if (dt > 0 && canHit()) stepMine(dt);
    for (const [nr, t] of gone) { if (t - dt > 0) gone.set(nr, t - dt); else { gone.delete(nr); G.NET.setRemoteLook?.(nr, {}); } }
    if (map !== 'playground') return;
    stepHud(dt);
    me.safe = Math.max(0, me.safe - dt);
    if (redOut.visible) { redOut.material.opacity -= dt * (me.dead ? 0.2 : 0.9); if (redOut.material.opacity <= 0) { redOut.material.opacity = 0; redOut.visible = false; } }
    if (me.dead) { me.t += dt; if (me.t > HIT.dead) comeBack(); return; }
    me.hurt += dt;
    if (me.hurt > HIT.regenWait) me.hp = Math.min(me.max, me.hp + HIT.regen * dt);
  }
  function reset() {   // another map: alive and well
    if (me.dead) { G.HOOKS.stun = 0; G.setPlayerLook({ visible: true }); }
    Object.assign(me, { hp: HIT.hp, max: HIT.hp, dead: false, t: 0, safe: 0, hurt: 99 });
    for (const nr of gone.keys()) G.NET.setRemoteLook?.(nr, {});
    gone.clear();
    hide();
  }
  // (big: who is Bonegrin; onFall: you died. weapons/playground.js fills them in)
  const api = { me, gone, say, step, fromNet, find, takeHit, punch, corpse, woundIt, fall, vanish, prune, flash, WHERE, HIT, big: () => false, onFall: null };
  return api;
}
