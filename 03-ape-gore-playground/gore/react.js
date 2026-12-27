// Living dummies react to what is done to them (Shady, Dec 23: "focus on physical reactions"). These apes have no legs:
// they stand on their hands, so an arm is their leg.
//   any hit: it flinches, and a hand goes to the wound and stays on it (a punch: just for a moment)
//   hurt: it limps away from you on the arm that still carries it, the bad one held against the wound
//   badly hurt, or an arm gone: it goes down on its belly and drags itself away in bursts, slower and slower, leaving a
//     trail, until it lies still or bleeds out
// How it moves: the chest goes along a path worked out here (body.drive: index.html stepRagdoll moves the chest link to
// drive.x, drive.q), the arms and the head stay a ragdoll, and `drive.pins` pull its hands and its face where it wants them.
// Take hold of it, put a blade through it or kill it and it is a plain ragdoll again; let go and it starts from there.
//
// Online: whoever hurt or dropped it last moves it (ape.re.mine) and sends its pose like that of a body they carry
// (net/net.js); the hit itself goes to everyone as message 'r', so whoever moves it reacts to everybody's hits.
import * as THREE from 'three';

export const REACT = {
  limp: 0.6, crawl: 2.0,       // pain at which it leaves, and at which it goes down (a stab in the body: 0.7 to 1.4)
  lame: 0.6,                   // hurt an arm takes before it carries nothing
  handOff: 1.4, armOff: 2.4,   // pain of a lost hand, and of an arm (that alone brings it down)
  flee: 2.4, drag: 4.5,        // m it gets away: limping, crawling
  step: 0.3, pull: 0.25,       // m a hop, a pull along the floor
  beat: 0.92, heave: 1.25,     // s each of those takes
  stagger: 0.42,               // m it stumbles from a shove
  soft: 2.2,                   // s it holds where it was punched
  bleed: 34,                   // s on the floor with open wounds before it is dead
  near: 9,                     // m from you: further away it holds still once it has got where it was going
};
const PITCH = 1.12, HIPS = new THREE.Vector3(0, -0.02, -0.04);         // how far over it lies crawling; the bottom of the body (the model's frame)
const PALM = 0.045, REACH = { limp: [0.24, 0.42], crawl: [0.23, 0.78] };   // where a hand goes down: m to the side and ahead of the hips
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep, rnd = (a, b) => a + Math.random() * (b - a);
const UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), SIDES = ['L', 'R'], signOf = { L: 1, R: -1 };   // (its left is +x)

// D: bodies, colliders(), camera, blood, NET, tearing, wounds, playSound, ragFromNodes, findPiece, bodyOfPiece, send, on()
export function createReact(D) {
  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _w = new THREE.Vector3(), _n = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _m = new THREE.Matrix4(), _eye = new THREE.Vector3();
  let clock = 0;
  const queue = new Map();     // ape -> this frame's hits, as one

  const state = (ape) => (ape.re ??= { pain: 0, lame: { L: 0, R: 0 }, spots: [], mine: false, open: false, away: null, left: 0, down: false, calm: 0, bled: 0, panic: 0 });
  const chest = (b) => b.pieces.find((p) => p.kind === 'torso' && b.rag?.linkByPiece.get(p));
  // can it move by itself: a whole chest with a head on it
  const alive = (b) => !!b.ape?.lives && !b.ape.dead && !!b.rag && b.pieces.some((p) => p.kind === 'head') && b.pieces.some((p) => p.kind === 'torso' && p.side === 'L') && b.pieces.some((p) => p.kind === 'torso' && p.side === 'R') && !D.tearing.tearOf(b);
  const free = (b) => !b.primary && !b.secondary && !b.netHeld && !b.spit && !b.lodge;
  const bladed = (b) => clock - (b.bladeAt ?? -9) < 0.12;       // a blade or a bone someone holds is in it (it can't go anywhere)

  // ---------- a hit ----------
  // hole, n: in the part's frame; pain: how much it hurts all of it, k: that spot; soft: a punch, nothing open
  function hit(T, tp, hole, n, { pain, k = pain, soft = false, axis = null }) {
    const ape = T?.ape;
    if (!ape?.lives || ape.dead || !(pain > 0)) return;
    const h = queue.get(ape);
    if (h) { h.pain += pain; h.arms[tp.name] = (h.arms[tp.name] ?? 0) + k; h.soft &&= soft; if (k > h.k) { h.k = k; h.tp = tp; h.hole = hole.clone(); h.n = n.clone(); } return; }
    queue.set(ape, { tp, hole: hole.clone(), n: n.clone(), pain, k, soft, axis: axis?.clone(), arms: { [tp.name]: k } });
  }
  // a hand or an arm was torn off: hole: in the stump
  function lost(T, tp, hole, n) { hit(T, tp, hole, n, { pain: tp.kind === 'forearm' ? REACT.handOff : REACT.armOff, k: 2 }); }
  function flush() {
    if (!queue.size) return;
    D.camera.getWorldPosition(_eye);
    for (const [ape, h] of queue) {
      const T = D.bodyOfPiece(h.tp);
      if (!T || ape.dead) continue;
      take(T, h, _eye.x, _eye.z, true);
      D.send({ k: 'r', d: ape.id, p: h.tp.name, h: mm(h.hole), n: mm(h.n), s: Math.round(h.pain * 100), a: Object.entries(h.arms).map(([p, v]) => [p, Math.round(v * 100)]), q: h.soft ? 1 : 0, f: [Math.round(_eye.x * 100), Math.round(_eye.z * 100)] });
    }
    queue.clear();
  }
  const mm = (v) => [v.x, v.y, v.z].map((c) => Math.round(c * 1000));
  function fromNet(d) {
    const tp = D.findPiece(d.d, d.p), T = tp && D.bodyOfPiece(tp);
    if (!T?.ape.lives || T.ape.dead) return;
    const v3 = (a) => new THREE.Vector3(a[0] / 1000, a[1] / 1000, a[2] / 1000);
    take(T, { tp, hole: v3(d.h), n: v3(d.n).normalize(), pain: d.s / 100, k: d.s / 100, soft: !!d.q, arms: Object.fromEntries((d.a ?? []).map(([p, v]) => [p, v / 100])) }, d.f[0] / 100, d.f[1] / 100, false);
  }
  function take(T, h, fx, fz, mine) {
    const R = state(T.ape);
    R.pain += h.pain;
    for (const [name, k] of Object.entries(h.arms)) { const p = T.pieces.find((q) => q.name === name); if (p && /arm|hand/.test(p.kind) && !h.soft) R.lame[p.side] += k; }
    R.spots = R.spots.filter((s) => s.until > clock || !s.soft).slice(-5);
    R.spots.push({ tp: h.tp, hole: h.hole, n: h.n, k: h.k, soft: h.soft, until: clock + REACT.soft });
    if (!h.soft) R.open = true;
    R.from = { x: fx, z: fz };
    R.away = null; R.calm = 0; R.still = 0;
    R.down ||= R.pain >= REACT.crawl;
    if (R.pain >= REACT.limp) R.left = R.down ? REACT.drag : REACT.flee;
    if (T.drive) T.drive.awake = true;
    if (mine) { if (!T.netHeld) R.mine = true; }
    else if (R.mine && !(T.drive && D.NET.moving?.(T)) && !T.primary) { R.mine = false; T.drive = null; }   // (it lay still here: whoever hit it takes over)
  }

  // ---------- what is round it ----------
  function ground(x, z, y) {   // the top of what is under (x, z), not more than a step above y; or -Infinity
    let best = -Infinity;
    for (const c of D.colliders()) if (x > c.min.x && x < c.max.x && z > c.min.z && z < c.max.z && c.max.y <= y + 0.15 && c.max.y > best) best = c.max.y;
    return best;
  }
  function open(b, x, z, y) {  // room for it there: floor under it, no wall, no one else
    if (Math.abs(ground(x, z, y) - y) > 0.12) return false;
    for (const c of D.colliders()) if (x > c.min.x - 0.32 && x < c.max.x + 0.32 && z > c.min.z - 0.32 && z < c.max.z + 0.32 && c.max.y > y + 0.12 && c.min.y < y + 0.6) return false;
    for (const o of D.bodies) if (o !== b && o.ape?.lives && !o.ape.dead && o.pieces.length > 4 && Math.abs(o.obj.position.y - y) < 1 && Math.hypot(o.obj.position.x - x, o.obj.position.z - z) < 0.6 && Math.hypot(o.obj.position.x - b.obj.position.x, o.obj.position.z - b.obj.position.z) > Math.hypot(o.obj.position.x - x, o.obj.position.z - z)) return false;
    return true;
  }
  const TRY = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2, -2, 2.7, -2.7];
  function way(b, S, R, len) { // the clear way that leads furthest from whoever did it, or null
    const from = R.from ?? { x: S.g.x, z: S.g.z - 1 }, a0 = R.panic > 0 ? S.yaw + rnd(-1.2, 1.2) : Math.atan2(S.g.x - from.x, S.g.z - from.z);
    for (const t of TRY) {
      const a = a0 + t, s = Math.sin(a), c = Math.cos(a);
      if ([0.3, 0.6, 0.95].every((k) => open(b, S.g.x + s * (k + len), S.g.z + c * (k + len), S.g.y))) return a;
    }
    return null;
  }

  // ---------- its arms ----------
  const handOf = (b, side) => { const p = b.pieces.find((q) => q.kind === 'hand' && q.side === side); return p && b.pieces.some((q) => q.kind === 'forearm' && q.side === side) && b.rag.linkByPiece.get(p); };
  const endOf = (b, side) => { for (const k of ['hand', 'forearm', 'upperarm']) { const p = b.pieces.find((q) => q.kind === k && q.side === side), L = p && b.rag.linkByPiece.get(p); if (L) return L; } return null; };
  const good = (b, R, side) => R.lame[side] < REACT.lame && !b.ape.broken?.[side] && !!handOf(b, side);
  const turnTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

  // ---------- starting to move by itself ----------
  function start(b) {
    if (b.pinned) D.ragFromNodes(b);
    const L = b.rag.linkByPiece.get(chest(b));
    if (!L) return null;
    const S = { L, x: L.x.clone(), q: L.q.clone(), g: new THREE.Vector3(), yaw: 0, t: 0, u: 1, n: 0, arm: null, a: 0, v: 0, ax: new THREE.Vector3(1, 0, 0), pitch: 0, roll: 0, hop: 0, laid: 0, awake: true, hands: { L: null, R: null }, pins: [], rest: 0, burst: 0, smear: null };
    S.g.copy(HIPS).sub(L.cm).applyQuaternion(L.q).add(L.x);
    // which way it goes on: the way it faces, or, lying down, the way its head points
    _v.set(0, 0, 1).applyQuaternion(L.q); _w.set(0, 1, 0).applyQuaternion(L.q);
    const lies = _w.y < 0.7;
    S.yaw = lies ? Math.atan2(_w.x, _w.z) : Math.atan2(_v.x, _v.z);
    S.pitch = S.pitch0 = lies ? PITCH : 0;
    const y = ground(S.g.x, S.g.z, Math.max(S.g.y, L.x.y - 0.1));
    if (y === -Infinity || S.g.y - y > 0.5) return null;
    S.g.y = y;
    if (lies && state(b.ape).pain >= REACT.limp) state(b.ape).down = true;   // (it doesn't get up again; one that was only knocked over does)
    S.rise = lies && !state(b.ape).down;
    if (b.stand) { S.ax.copy(b.stand.ax); S.a = b.stand.a; S.v = b.stand.v; }   // (still rocking from the hit)
    b.pinned = false; b.stand = null; b.sleeping = false;
    for (const K of b.rag.links) { K.v.multiplyScalar(0.3); K.w.multiplyScalar(0.3); }
    return (b.drive = S);
  }
  // rocks from a hit (wounds.js startRock: strength 0..1, axis: the way it was pushed)
  function flinch(b, axis, strength) {
    const S = b.drive;
    S.ax.set(axis.z, 0, -axis.x);
    if (S.ax.lengthSq() < 0.01) S.ax.set(1, 0, 0);
    S.ax.normalize();
    S.v = (0.7 + 1.1 * strength) * (state(b.ape).down ? 0.5 : 1);
    S.awake = true;
  }
  function stop(b) { b.drive = null; }
  // pushed along dir (k 0..1): it sways, and from 0.4 on it has to take a step to stay up (phys/world.js)
  function shove(b, dir, k) {
    if (!D.on() || !alive(b) || !free(b)) return false;
    const R = state(b.ape);
    R.mine = true; R.pain = Math.max(R.pain, 0.02); R.still = 0;
    if (!b.drive && !(b.pinned && start(b))) return false;
    if (k >= 0.4 && !R.down && !b.drive.rise) { R.from = { x: b.drive.g.x - dir.x, z: b.drive.g.z - dir.z }; R.left = Math.max(R.left, REACT.stagger * k * 1.4); b.drive.trips = 2; if (b.drive.u >= 1) b.drive.rest = 0; }
    flinch(b, dir, k * 1.1);
    if (b.ape.face) b.ape.face.fear = Math.max(b.ape.face.fear, 0.25 + 0.5 * k);
    return true;
  }

  // ---------- every frame, before the ragdolls ----------
  function step(dt) {
    if (dt <= 0) return;
    clock += dt;
    if (!D.on()) { queue.clear(); return; }
    flush();
    for (const b of D.bodies) {
      const ape = b.ape;
      if (!ape?.lives || !b.pieces || !ape.re) { if (b.drive) stop(b); continue; }
      if (!chest(b)) continue;                                          // (an arm that came off it)
      const R = ape.re;
      if (b.primary && !ape.dead) R.mine = true;           // (you hold it: it is yours to move when you let go)
      if (b.netHeld) R.mine = false;
      if (!R.mine || !alive(b) || !free(b)) { if (b.drive) stop(b); R.calm = 0; continue; }
      if (!b.drive) {
        if (!b.pinned) {                                                // dropped or knocked over: once it has come down
          const L = b.rag.linkByPiece.get(chest(b));
          R.calm = b.rag.air < 0.12 && L.v.lengthSq() < 0.5 && L.w.lengthSq() < 6 ? R.calm + dt : 0;
          if (R.calm < (R.pain < REACT.limp ? 1.1 : 0.4) || !(R.pain > 0)) continue;
        }
        if (!start(b)) { R.calm = 0; continue; }
        if (R.down || R.pain >= REACT.limp) R.left = Math.max(R.left, (R.down ? REACT.drag : REACT.flee) * 0.6);
      }
      drive(b, b.drive, R, dt);
    }
  }

  // S: b.drive, R: ape.re
  function drive(b, S, R, dt) {
    const ape = b.ape, hurt = clamp(R.pain / 4, 0, 1), was = S.g.clone();
    S.t += dt;
    R.panic = b.pieces.some((p) => p.fire) ? 1 : Math.max(0, R.panic - dt);
    if (R.panic) { R.left = Math.max(R.left, 1); S.awake = true; }
    const L = good(b, R, 'L'), G = { L, R: good(b, R, 'R') }, any = G.L || G.R;
    R.down ||= !any && R.pain >= REACT.limp;
    const crawl = R.down, held = bladed(b), beat = (S.trips > 0 ? 0.5 : 1) * (crawl ? REACT.heave * (1 + 0.7 * hurt * smooth(R.bled, 5, 30)) : REACT.beat) / (1 + 0.6 * (R.panic > 0));
    // (far from you, and where it wanted to be: it lies as it lies)
    if (!S.awake) { S.still = true; return; }
    S.still = false;

    // ---------- a hop or a pull ----------
    if (S.u >= 1) {
      S.rest -= dt;
      if (S.rest <= 0 && R.left > 0 && !held && S.t > (S.rise ? 2.4 : crawl ? 0.9 : S.trips > 0 ? 0.04 : 0.35)) {
        const a = way(b, S, R, crawl ? 0.35 : 0);
        if (a == null) R.left = 0;
        else {
          S.to = a; S.u = 0; S.n++;
          S.back = S.trips > 0; S.arm = G.L && G.R ? (crawl ? (S.arm === 'L' ? 'R' : 'L') : (clutcher(b, R, G, S) === 'L' ? 'R' : 'L')) : G.L ? 'L' : G.R ? 'R' : null;
          S.len = (crawl ? REACT.pull * (S.arm ? 1 : 0.3) : REACT.step) * rnd(0.8, 1.15) * (1 - 0.45 * smooth(R.bled, 4, 28));
          if (S.trips > 0) S.trips--;                                  // (pushed: it goes that way whichever way it faces)
          else if (Math.abs(turnTo(S.yaw, a)) > 1) S.len *= 0.35;      // (turns round first)
          S.plant = null;
          if (crawl && ++S.burst >= 3 + (S.n % 2)) { S.burst = 0; S.rest = rnd(0.8, 1.7) * (1 + hurt * 0.5); }
        }
      }
    }
    let bump = 0, reach = 0;
    if (S.u < 1) {
      const u0 = S.u, u1 = (S.u = Math.min(1, u0 + dt / beat)), go = (u) => smooth(u, 0.36, crawl ? 0.92 : 0.8), d = S.len * (go(u1) - go(u0));
      if (!S.back) S.yaw += turnTo(S.yaw, S.to) * Math.min(1, dt * (crawl ? 1.3 : 3.2));
      const to = S.back ? S.to : S.yaw, x = S.g.x + Math.sin(to) * d, z = S.g.z + Math.cos(to) * d, f = crawl ? 0.55 : 0.05;
      if (!held && (d <= 0 || open(b, x + Math.sin(to) * f, z + Math.cos(to) * f, S.g.y))) { S.g.x = x; S.g.z = z; R.left -= d; }
      bump = Math.sin(Math.PI * smooth(u1, 0.36, 0.86)); reach = u1 < 0.36 ? smooth(u1, 0, 0.3) : 1 - go(u1);
      if (u0 < 0.8 && u1 >= 0.8) D.playSound('pat', S.g, crawl ? 0.18 : 0.4, crawl ? 0.6 : 0.75);     // it comes down on it
    }

    // ---------- how the chest leans ----------
    const lean = S.arm && S.u < 1 ? signOf[S.arm] : 0, breath = Math.sin(clock * (3 + 3 * hurt) + (b.phase ?? 0)), shake = Math.sin(clock * 31 + (b.phase ?? 0)) * 0.006 * (0.4 + hurt);
    if (S.rise && S.t > 2.6) S.rise = false;
    const k = 1 - Math.exp(-dt * (S.rise ? 6 * smooth(S.t, 0.4, 2) : crawl ? 5 : 11));   // (it pushes itself up slowly)
    const pitch = crawl ? PITCH - 0.1 * bump + 0.05 * reach + 0.018 * breath : 0.1 + 0.3 * hurt + 0.2 * reach - 0.06 * bump + 0.02 * breath;
    const guard = !crawl && S.u >= 1 ? spotSide(b, R) * 0.1 : 0;       // (it curls over the side that hurts)
    S.pitch += (pitch - S.pitch) * k;
    S.roll += (((crawl ? 0.13 : 0.24) * lean * (0.4 * reach + bump) + guard) - S.roll) * k;
    S.hop = crawl ? 0 : 0.05 * bump;
    S.v += (-81 * S.a - 3.6 * S.v) * dt; S.a += S.v * dt;
    const y = ground(S.g.x, S.g.z, S.g.y + 0.05);
    if (y === -Infinity || y < S.g.y - 0.3) { stop(b); return; }       // (what it stood on is gone: it falls)
    S.g.y += (y - S.g.y) * Math.min(1, dt * 12);
    _q.setFromEuler(_e.set(S.pitch + shake, S.yaw + (crawl ? 0.16 * lean * (reach - bump) : 0), -S.roll)).premultiply(_q2.setFromAxisAngle(S.ax, S.a));
    _v.copy(S.L.cm).sub(HIPS).applyQuaternion(_q).add(S.g);
    _v.y += S.hop + 0.15 * smooth(S.pitch, 0.35, 1);                    // (lying, its belly is on the floor, not its hips)
    // it gets there from wherever it was, gently at first
    const f = 1 - Math.exp(-dt * (S.rise ? 1.6 + 6 * smooth(S.t, 0.3, 2.4) : 2.5 + 20 * smooth(S.t, 0.1, 1.3)));
    S.x.lerp(_v, f); S.q.slerp(_q, f);
    if (S.t < 0.05) { S.x.copy(S.L.x); S.q.copy(S.L.q); }

    // ---------- where its hands and its face go ----------
    S.pins.length = 0;
    const hold = (S.hugs = clutcher(b, R, G, S));
    for (const side of SIDES) {
      const H = handOf(b, side) || null, s = signOf[side];
      if (!H) { if (endOf(b, side)) flail(b, S, side, dt, hurt); continue; }
      let W = null, clutch = false;
      const moves = S.arm === side && S.u < 1, [out, ahead] = REACH[crawl ? 'crawl' : 'limp'];
      if (moves) {                                                      // reaches out, plants itself, and the body comes after
        if (!S.plant) S.plant = put(S, out * s, ahead + S.len * 0.5, S.to).clone();
        W = _w.copy(S.plant);
        if (S.u < 0.36) W.y += 0.13 * Math.sin(Math.PI * S.u / 0.36);
      } else if (hold === side) clutch = true;
      else if (G[side]) W = _w.copy(put(S, out * s, crawl ? 0.6 : 0.4, S.yaw));                           // it leans on it
      else if (!crawl && !ape.broken?.[side]) W = _w.set(0.13 * s, 0.24, 0.26).applyQuaternion(S.q).add(S.g);                     // hugged to the chest
      if (clutch) grip(b, S, R, H, side, dt);
      else if (W) {
        const at = (S.hands[side] ??= H.x.clone());
        follow(at, W, (moves ? 3.2 : 1.7) * dt);
        S.pins.push(pin(S, side, H, _v.set(0, -0.02, 0), at, dt, G[side] ? 110 : 40));
      } else S.hands[side] = null;
    }
    const head = b.rag.linkByPiece.get(b.pieces.find((p) => p.kind === 'head'));
    if (head) {                                                         // crawling it keeps its face off the floor; upright it hangs its head
      _v.set(0, 0.13, 0.12);
      _w.set(0, crawl ? 0.76 : 0.72 - 0.05 * hurt, crawl ? -0.02 : 0.1 + 0.07 * hurt).sub(HIPS).applyQuaternion(S.q).add(_v2.copy(HIPS).sub(S.L.cm).applyQuaternion(S.q).add(S.x));
      if (crawl) _w.y += 0.09 + 0.04 * bump - 0.1 * smooth(R.bled, 12, 32);
      S.pins.push(pin(S, 'head', head, _v, _w, dt, crawl ? 150 : 90));
    }

    // ---------- blood on the way, and the end of it ----------
    if (ape.face) ape.face.fear = Math.max(ape.face.fear, 0.4);
    if (crawl && R.open && b.wounds?.length) {
      R.bled += dt;
      b.bleed = Math.max(b.bleed, D.BLEED_TIME * 0.35 * (1 - 0.6 * smooth(R.bled, 10, REACT.bleed)));
      _v.set(0, 0, 0.2).applyAxisAngle(UP, S.yaw).add(S.g); _v.y = S.g.y;
      const l = (S.smear ??= _v.clone()), dx = _v.x - l.x, dz = _v.z - l.z;
      if (dx * dx + dz * dz > 0.012) { D.blood.smear((_v.x + l.x) / 2, _v.y, (_v.z + l.z) / 2, dx, dz, 0.12 + 0.05 * Math.random()); l.copy(_v); }
      if (R.bled > REACT.bleed && ape.fade == null) { ape.fade = 0.4; ape.fadeMine = true; }
    }
    R.still = S.u >= 1 && R.left <= 0 && Math.abs(S.a) + Math.abs(S.v) < 0.02 && was.distanceToSquared(S.g) < 1e-8 ? (R.still ?? 0) + dt : 0;
    if (R.still < 3) D.NET.ownBody?.(b);                                // the others see it where it is here
    else if (S.g.distanceTo(D.camera.getWorldPosition(_eye)) > REACT.near && !(crawl && R.open)) S.awake = false;
    b.sleeping = false;
  }

  // the wound it holds on to: the worst it can reach
  function worst(b, R) {
    let best = null;
    for (const s of R.spots) if ((!s.soft || s.until > clock) && b.pieces.includes(s.tp) && (!best || s.k >= best.k)) best = s;
    return best;
  }
  function spotSide(b, R) { const s = worst(b, R); return s ? clamp((s.hole.x + s.tp.kit.center.x) * 6, -1, 1) : 0; }
  // which hand holds it: never the arm the wound is in; for one in the belly the other hand (its own doesn't fold that far), else the hand on that side. When there is only
  // one good arm it lets go to walk on it
  function clutcher(b, R, G, S) {
    const w = worst(b, R);
    if (!w) return null;
    const arm = /arm|hand/.test(w.tp.kind) ? w.tp.side : null, x = w.hole.x + w.tp.kit.center.x;
    if (arm) { const o = arm === 'L' ? 'R' : 'L'; return G[o] && !(S.u < 1) ? o : null; }
    if (G.L && G.R) { if (S.u < 1 && R.down) return null; return w.tp.kind === 'torso' && w.n.z > 0.1 ? (x >= 0 ? 'R' : 'L') : x >= 0 ? 'L' : 'R'; }
    const bad = SIDES.find((s) => !G[s] && handOf(b, s) && R.lame[s] < REACT.lame * 2.2 && !b.ape.broken?.[s]);
    if (bad && !R.down) return bad;                                     // (the bad arm still reaches the belly)
    return S.u < 1 ? null : G.L ? 'L' : G.R ? 'R' : null;
  }
  // a hand pressed flat on the wound: the palm on it, the back of the hand straight out from it
  function grip(b, S, R, H, side, dt) {
    const w = worst(b, R), s = signOf[side], node = w.tp.node;
    _v.copy(w.hole); _n.copy(w.n);
    if (w.tp.kind === 'torso' && _n.z < 0.1) {                          // in the back: as far round as it gets
      const y = _v.y;
      _v.set(s * 0.21 - w.tp.kit.center.x, y, 0.03 - w.tp.kit.center.z); _n.set(s, 0, 0.35).normalize();
    }
    node.updateWorldMatrix(true, false);
    _v.applyMatrix4(node.matrixWorld); _n.transformDirection(node.matrixWorld);
    const at = (S.hands[side] ??= H.x.clone());
    follow(at, _v2.copy(_v).addScaledVector(_n, 0.028 + 0.004 * Math.sin(clock * 9)), 2.6 * dt);
    S.pins.push(pin(S, side, H, _w.set(-s * PALM, 0, 0.01), at, dt, 95));
    S.pins.push(pin(S, side + 'b', H, _w.set(s * PALM, 0, 0.01), _v2.copy(at).addScaledVector(_n, PALM * 2), dt, 40));
  }
  // a stump: it jerks about
  function flail(b, S, side, dt, hurt) {
    const L = endOf(b, side);
    if (Math.random() < dt * (1.5 + 4 * hurt) * (S.u < 1 ? 1.4 : 0.6)) L.w.add(_v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(5));
  }
  const _put = new THREE.Vector3();
  function put(S, x, z, yaw) { const s = Math.sin(yaw), c = Math.cos(yaw), X = S.g.x + c * x + s * z, Z = S.g.z - s * x + c * z, y = ground(X, Z, S.g.y); return _put.set(X, (Math.abs(y - S.g.y) < 0.4 ? y : S.g.y) + 0.07, Z); }
  function follow(at, to, most) { const d = at.distanceTo(to); if (d > most) at.lerp(to, most / d); else at.copy(to); }
  // a pull on a link: its point r (in the link's frame) toward `at`, with at most fmax newtons (like a bone stuck in it)
  function pin(S, key, L, r, at, dt, fmax) {
    const P = ((S.pinned ??= {})[key] ??= { L, r: new THREE.Vector3(), at: null, vel: new THREE.Vector3(), fmax });
    P.L = L; P.r.copy(r); P.fmax = fmax * smooth(S.t, -0.1, 0.8);
    if (P.at) P.vel.subVectors(at, P.at).divideScalar(dt).clampLength(0, 4); else P.at = new THREE.Vector3();
    P.at.copy(at);
    return P;
  }
  // where the chest is this frame (stepRagdoll)
  const matrix = (S) => _m.compose(S.x, S.q, ONE);
  // whoever moved it has left the room: it is yours now
  function adopt(b) { if (b.ape?.re && !b.ape.dead) { b.ape.re.mine = true; b.ape.re.calm = 0; } }
  const clear = () => queue.clear();
  return { hit, lost, fromNet, step, flinch, stop, shove, matrix, adopt, clear, alive, REACT, get now() { return clock; } };
}
