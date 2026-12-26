// Punching (Shady, Dec 23: "add a punching feature"). Close your hand (hold the grip) with nothing in it and swing: the
// fist hits what it runs into, harder the faster it goes. An open hand never does, so moving about hits nobody.
//   dummies: rock back on their spot, the head snaps round, blood from the mouth and nose; enough punches and it drops
//     dead. A body or a part that lies there or hangs from a hand is knocked away
//   other players: a shove, and in the playground and an Arena match some health (100 is about 5 hard ones to the head)
//   Bonegrin: a player hurts like an ape but has 400 health; the computer one on his own map staggers (baboon/game.js)
//
// The map's game says who can be hit, and passes it on (its `punch`):
//   on() (you may punch now), foes() (keys), shapes(key) ([{ part, a, b, r }], capsules), clear(a, b) (no wall between),
//   hit(key, { n: damage, p: part, k: how hard 0..1 }, at, dir, hand)
// Online: whoever punches decides what it hit. Dummies go as message 'f' (here), players through each game's own hits.
import * as THREE from 'three';

export const PUNCH = {
  speed: [2.0, 6.0],           // m/s of the fist against your own body: the least that counts, and a full one
  lost: 28,                    // m/s no arm does: the headset lost your hand and found it again
  cool: 0.3,                   // s out of someone before the same fist hits them again
  r: 0.05,                     // m, the fist
  dmg: [7, 20], head: 1.5,     // health of a player, x in the head
  hurt: [0.25, 0.75],          // a dummy's (HURT.bleedOut in wounds.js kills), times the part
  bloody: [0.03, 0.3],         // how much blood a hit leaves on the knuckles: a light one, a hard one in the face
  shove: 4,                    // m/s, the most a loose body gets
};
const PART = { head: 1.2, skull: 1.2, torso: 1, belly: 1, upperarm: 0.4, forearm: 0.3, hand: 0.2 };
const FIST = new THREE.Vector3(0, -0.025, 0);              // the knuckles, in the grip's frame
const clamp = THREE.MathUtils.clamp;

// D: bodies, hands, camera, flesh, wounds, dying, spatter, NET, emitBlood, playSound, pulse, findPiece, bodyOfPiece,
// wetFist(hand, dir, k) (blood on its knuckles, k: 0..1), busy(hand) (it holds something), place() (the map's `punch`, or null), send(message)
export function createPunch(D) {
  const _f = new THREE.Vector3(), _eye = new THREE.Vector3(), _rel = new THREE.Vector3(), _d = new THREE.Vector3(), _o = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _v = new THREE.Vector3(), _x = new THREE.Vector3();
  const seg = new THREE.Line3(), core = new THREE.Line3();
  let jumps = 0;               // D.jumps() of the last step
  const fists = new Map();     // hand -> { p, rel, sp, hits: key -> s it was last in them }
  let now = 0;
  const r2 = (v) => [v.x, v.y, v.z].map((c) => Math.round(c * 1000) / 1000);

  // ---------- what the fist runs into on its way from p, along d, len m ----------
  function bodyHit(p, d, len) {
    _u.set(0, 1, 0).cross(d);
    if (_u.lengthSq() < 1e-4) _u.set(1, 0, 0);
    _u.normalize(); _w.crossVectors(d, _u);
    let best = null;
    for (let i = 0; i < 5; i++) {                          // the middle of the fist and four points round it
      _o.copy(p);
      if (i) _o.addScaledVector(i < 3 ? _u : _w, (i % 2 ? 1 : -1) * PUNCH.r * 0.7);
      const h = D.flesh.ray(_o, d, len + PUNCH.r, 0.03);
      if (h && (!best || h.t < best.t)) best = h;
    }
    return best;
  }
  // the first shape the fist comes into, moving toward it: { part, at }
  function shapeHit(shapes, p, d, len) {
    let best = null;
    for (const s of shapes) {
      core.set(s.a, s.b);
      const steps = Math.max(1, Math.ceil(len / 0.04));
      for (let i = 1; i <= steps; i++) {
        _x.copy(p).addScaledVector(d, len * i / steps);
        core.closestPointToPoint(_x, true, _v);
        if (_x.distanceTo(_v) > s.r + PUNCH.r) continue;
        const into = _v.sub(_x).dot(d) > 0;
        if (into && (!best || i / steps < best.t || (s.part === 'head' && best.part !== 'head' && i / steps <= best.t + 0.2))) best = { part: s.part, t: i / steps, at: _x.clone().addScaledVector(d, PUNCH.r * 0.6) };
        break;
      }
    }
    return best;
  }

  // ---------- what you see and hear, wherever it came from ----------
  function fx(at, dir, k, head) {
    D.playSound('punch', at, 0.7 + 0.8 * k, 1.12 - 0.22 * k);
    D.spatter.punched(at, dir, k);
    if (k > 0.75) D.playSound('crunch', at, 0.35 + 0.3 * (k - 0.75), 1.25);
    if (k > 0.3) D.playSound('squish', at, 0.2 + 0.3 * k, 0.9, 0.02);
    if (!head || k < 0.3) return;
    D.emitBlood(at, _v.copy(dir).setY(dir.y + 0.35).normalize(), Math.round(3 + 12 * k), 1.2 + 1.2 * k, 0.7);
    D.spatter.hit(at, dir, 0.006 + 0.008 * k, 0.25 + 0.35 * k);
  }
  function shove(T, tp, at, dir, k) {                      // a loose body: the part it hit goes, the rest comes along
    const L = T.rag?.linkByPiece.get(tp);
    if (!L || L.kin) return;
    const v = (0.35 + 0.65 * k) * PUNCH.shove;
    L.v.addScaledVector(dir, v).clampLength(0, 9);
    L.w.add(_v.subVectors(at, L.x).cross(dir).multiplyScalar(v * 5).clampLength(0, 9));
    T.sleeping = false;
  }
  // on every screen: the sound, the blood, a standing dummy rocks. The one who hit a loose body moves it for everyone
  function strike(T, tp, at, dir, k, mine) {
    const head = /head|skull/.test(tp.kind), ape = T.ape;
    fx(at, dir, k, head);
    if ((T.pinned || T.drive) && !ape.dead) {
      D.wounds.startRock(T, dir, 0.25 + 0.75 * k);
      if (T.stand || T.drive) shove(T, tp, at, dir, 0.4 * k);
    } else if (mine ? !T.netHeld : !!T.primary) shove(T, tp, at, dir, k);
    if (mine && !T.pinned && !T.netHeld && !T.lodge) D.NET.ownBody?.(T);
    if (head && k > 0.35) D.dying.bleedFace(T.pieces, 0.6 * k);
  }
  // the harder it lands and the worse they already bleed (0..1), the more of it stays on your knuckles
  function wetFist(h, d, k, head, hurt) {
    D.wetFist(h, d, (PUNCH.bloody[0] + (PUNCH.bloody[1] - PUNCH.bloody[0]) * k) * (head ? 1 : 0.35) * (0.4 + 0.6 * Math.min(1, hurt)));
  }
  // power: x a fist's harm (clubs: weapons/flesh.js)
  function hitBody(H, h, d, k, power = 1) {
    const { T, tp } = H, at = tp.node.localToWorld(H.hole.clone()), dir = d.clone(), ape = T.ape;
    strike(T, tp, at, dir, k, true);
    D.breaks?.hit(tp, H.hole, dir, Math.min(1, k * Math.sqrt(power)), D.breaks.BREAK.punch);   // an arm: does the bone break? (a bat or a hammer does it more easily)
    if (power === 1) wetFist(h, d, k, tp.kind === 'head' || tp.kind === 'skull', ape.dead ? 1 : ape.hurt ?? 0);
    D.send({ k: 'f', d: ape.id, p: tp.name, a: r2(at), v: r2(dir), s: Math.round(k * 100) });
    if (h) D.pulse(h, 0.6 + 0.4 * k, 60 + 60 * k);   // (h: none when a thrown crate did it)
    if (ape.dead) return;
    const n = (PUNCH.hurt[0] + (PUNCH.hurt[1] - PUNCH.hurt[0]) * k) * (PART[tp.kind] ?? 0.5) * power;
    ape.hurt = (ape.hurt ?? 0) + n;
    D.react.hit(T, tp, H.hole, H.n, { pain: n * 0.55, k: 0.3 + 0.4 * k, soft: power <= 1 });   // (a club leaves an arm lame, a fist does not)
    if (ape.hurt < D.wounds.HURT.bleedOut || !T.pieces.some((p) => p.kind === 'torso')) return;
    D.wounds.kill(T, _v.copy(dir).multiplyScalar(1 + 1.5 * k).setY(0.6).clone());
    D.send({ k: 'k', d: ape.id, p: tp.name, s: 'fist' });
    D.NET.ownBody?.(T);
  }

  // ---------- your fists ----------
  function step(dt) {
    if (dt <= 0) return;
    now += dt;
    const place = D.place();
    if (!place?.on()) { fists.clear(); return; }
    if (jumps !== D.jumps()) { jumps = D.jumps(); fists.clear(); }   // a snap turn, a new spot: your fists didn't swing
    D.camera.getWorldPosition(_eye);
    for (const h of D.hands) {
      if (!h.source || !h.squeeze || D.busy(h)) { fists.delete(h); continue; }
      h.grip.localToWorld(_f.copy(FIST));
      _rel.subVectors(_f, _eye);                           // against your own body: running into someone is no punch
      const F = fists.get(h);
      if (!F) { fists.set(h, { p: _f.clone(), rel: _rel.clone(), sp: 0, hits: new Map() }); continue; }
      const v = _rel.distanceTo(F.rel) / dt, len = _d.subVectors(_f, F.p).length();
      if (v > PUNCH.lost) F.sp = 0;
      else {
        F.sp += (v - F.sp) * Math.min(1, dt * 40);
        if (F.sp > PUNCH.speed[0] && len > 1e-4) swing(place, h, F, _d.divideScalar(len), len);
      }
      F.p.copy(_f); F.rel.copy(_rel);
    }
  }
  function swing(place, h, F, d, len) {
    const k = clamp((F.sp - PUNCH.speed[0]) / (PUNCH.speed[1] - PUNCH.speed[0]), 0, 1);
    const fresh = (key) => { const was = F.hits.get(key) ?? -9; F.hits.set(key, now); return now - was > PUNCH.cool; };   // (one swing, one punch)
    for (const key of place.foes()) {
      const s = shapeHit(place.shapes(key), F.p, d, len);
      if (!s || !fresh(key) || !place.clear(_eye, s.at)) continue;
      const head = s.part === 'head', n = Math.round((PUNCH.dmg[0] + (PUNCH.dmg[1] - PUNCH.dmg[0]) * k) * (head ? PUNCH.head : s.part === 'body' ? 1 : 0.5));
      fx(s.at, d, k, head);
      wetFist(h, d, k, head, 0.5);
      D.pulse(h, 0.6 + 0.4 * k, 60 + 60 * k);
      place.hit(key, { n, p: s.part, k }, s.at, d.clone(), h);
      return;
    }
    const b = bodyHit(F.p, d, len);
    if (b && fresh(b.T.ape) && place.clear(_eye, b.tp.node.localToWorld(_v.copy(b.hole)))) hitBody(b, h, d, k);
  }

  function fromNet(d) {                                    // another player punched a dummy
    const tp = D.findPiece(d.d, d.p), T = tp && D.bodyOfPiece(tp);
    if (T) strike(T, tp, new THREE.Vector3().fromArray(d.a), new THREE.Vector3().fromArray(d.v).normalize(), clamp((d.s ?? 50) / 100, 0, 1), false);
  }
  return { step, fromNet, fx, fists, PUNCH, blow: hitBody };
}
