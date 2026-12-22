// The Lucio run (Shady, Dec 22: "make the model be able to lucio run"): running along a wall on your hands.
//
// Jump at a wall while moving along it and slap it, left, right, left. Before this a hand that touched a wall
// stopped you dead and gravity had you between two slaps, so nobody could keep a run going. Now:
//  - a hand that meets a wall while you fly along it slides with you for a moment instead of sticking: you
//    keep the speed you had, and the swing of your arm comes on top of it
//  - every slap gives a little lift, and while you run you fall slowly
//  - you stay by the wall instead of being pushed off it, and an inside corner takes you round it
//  - hold the wall longer than a slap and you hang on it as always; push off it hard and you jump away
// A hand on a wall while you stand, climb or go straight at it works exactly as before.
import * as THREE from 'three';

export const WALLRUN = {
  STEEP: 0.35,      // |normal.y| under this is a wall
  MIN: 2.0,         // m/s along the wall to start a run
  KEEP: 1.4,        // m/s along the wall to keep one going
  MAX: 8.5,         // m/s the run itself builds up to (a hard arm swing may still beat it)
  SLIDE: [0.13, 0.3],   // s of a touch: the wall slips by until the first, holds you after the second
  SWING: 0.3,       // how much of the arm's own push is added to the speed you had
  PUSH: 0.7,        // m/s the arm must swing back by for a slap to count: hands just held out at the wall only drag
  LIFT: 0.6,        // m/s up at the end of a slap
  FLOAT: 0.33,      // of gravity between two slaps
  COAST: 0.6,       // s between two slaps before the run is over
  NEAR: 0.5, REACH: 1.15,   // m from the wall: pulled in beyond the first, over beyond the second
  CORNER: 0.88,     // of the speed kept round an inside corner
};

const _t = new THREE.Vector3(), _q = new THREE.Vector3(), _c = new THREE.Vector3();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createWallRun({ colliders, onSlap }) {
  const W = WALLRUN;
  const run = {
    left: 0,                       // s until the run is over unless you slap again (0: not running)
    n: new THREE.Vector3(),        // out of the wall
    dir: new THREE.Vector3(),      // along it, the way you go
    speed: 0,                      // m/s along it
    up: 0,                         // m/s of the jump you came with, while a hand is on the wall
    pushed: false,                 // did the last slap have a swing in it?
    id: 0, slaps: 0, last: null,          // how many in this run; which hand was last
  };

  let now = 0;   // s of running, all told (only to see how long a hand was off the wall)

  // how far from the wall you run on (its plane, beside you); Infinity when there's none any more
  function gap(p) {
    let best = Infinity;
    for (const b of colliders()) {
      _q.copy(p).clamp(b.min, b.max);
      _c.subVectors(p, _q);
      const d = _c.length();
      if (d < best && d > 1e-4 && _c.dot(run.n) > 0.9 * d) best = d;
    }
    return best;
  }

  // a hand has just met something: v is how you were moving. Is it a slap of a wall run?
  function touch(h, normal, v) {
    // (a hand that only bounced for a moment goes on with the slap it was in, so its time still runs out)
    if (run.left > 0 && h.runId === run.id && now - h.runOff < 0.1 && Math.abs(normal.y) <= W.STEEP) { h.run = h.runAt; return h.run < W.SLIDE[1]; }
    h.run = undefined;
    if (Math.abs(normal.y) > W.STEEP) { run.left = 0; return false; }
    const nx = normal.x, nz = normal.z, l = Math.hypot(nx, nz);
    _t.set(v.x, 0, v.z);
    const into = -(_t.x * nx + _t.z * nz) / l;
    _t.x += into * nx / l; _t.z += into * nz / l;
    let speed = _t.length();
    if (run.left > 0) {
      const same = run.n.x * nx / l + run.n.z * nz / l;
      if (same > 0.6) {            // the same wall (or one much like it): never slower than the last slap left you
        if (_t.dot(run.dir) > -0.5) { speed = Math.max(speed, run.speed * 0.92); if (_t.lengthSq() < 0.25) _t.copy(run.dir); }
      } else if (same > -0.5) {    // round an inside corner: the way the old wall faces is the way on along the new one
        _t.copy(run.n).addScaledVector(normal, -run.n.dot(normal)).setY(0);
        speed = Math.max(speed, run.speed * W.CORNER);
      }
    }
    if (speed < (run.left > 0 ? W.KEEP : W.MIN) || (run.left <= 0 && speed < into * 0.8) || _t.lengthSq() < 1e-6) { run.left = 0; return false; }
    if (run.left <= 0) { run.slaps = 0; run.id++; }
    run.dir.copy(_t).normalize();
    run.n.set(nx / l, 0, nz / l);
    run.speed = Math.min(Math.max(W.MAX, 0), speed);
    run.up = Math.max(0, Math.min(v.y, 5)) * 0.8;
    run.left = W.COAST;
    run.slaps++;
    run.last = h;
    h.run = 0; h.push = 0;
    onSlap?.(h, run);
    return true;
  }

  // the hand is on the wall: move is what holding on would do to you this frame. Adds the run to it and
  // returns true while the wall slips by (the caller moves the anchor along with you)
  function hold(h, move, dt, gravity) {
    if (h.run === undefined) return false;
    const own = move.dot(run.dir) / dt;   // m/s along the wall from the arm itself
    h.run += own > W.PUSH ? dt * 0.35 : dt;   // (an arm still swinging isn't holding on)
    now += dt;
    const slip = 1 - smooth(W.SLIDE[0], W.SLIDE[1], h.run);
    if (slip <= 0 || (h.run > 0.07 && own < -1.6)) { h.run = undefined; run.left = 0; return false; }   // held on, or braked
    h.push = Math.max(h.push, own);
    const had = run.speed * slip;
    const want = Math.max(had, own) + W.SWING * Math.max(0, Math.min(had, own));
    move.addScaledVector(run.dir, (Math.min(want, Math.max(W.MAX, own)) - own) * dt);
    if (run.up > 0) { move.y = Math.max(move.y, run.up * dt); run.up -= gravity * dt; }
    run.left = W.COAST;
    return true;
  }

  // the hand that isn't doing the running: true while it may just slide along
  function follow(h, dt) {
    if (run.last === h) return false;
    h.run += dt;
    if (h.run < W.SLIDE[1] && run.left > 0) return true;
    h.run = undefined;
    return false;
  }
  // a hand came off the wall (the other one, if it's still on it, does the running from here)
  function off(h, hands) {
    if (h.run === undefined) return;
    h.runId = run.id; h.runOff = now; h.runAt = h.run; h.run = undefined;
    run.pushed = h.push > W.PUSH;
    if (run.last === h) run.last = hands.find((o) => o !== h && o.anchor && o.run !== undefined) ?? h;
  }

  // let go: v is the launch. Kept along the wall, with a little lift, unless you pushed off hard
  function release(v) {
    if (run.left <= 0) return;
    const out = v.dot(run.n), along = v.dot(run.dir);
    if (along < W.KEEP) { run.left = 0; return; }
    if (out > 2.4 && out > along * 0.6) { run.left = 0; return; }
    v.addScaledVector(run.n, -out - (out > 0 ? 0.15 : 0));
    if (!run.pushed) {   // no swing in it: it drags, and you sink
      run.speed *= 0.8;
      if (along > run.speed) v.addScaledVector(run.dir, run.speed - along);
      run.left = Math.min(run.left, 0.25);
      return;
    }
    if (along > W.MAX) v.addScaledVector(run.dir, W.MAX - along);
    if (v.y > -0.9) v.y = Math.max(v.y, W.LIFT);
    run.speed = Math.min(along, W.MAX);
  }

  // between two slaps: returns how much of gravity you feel
  function air(p, v, dt, size) {
    if (run.left <= 0) return 1;
    now += dt;
    run.left -= dt;
    const along = v.dot(run.dir), d = gap(p);
    if (run.left <= 0 || d > W.REACH * size) { run.left = 0; return 1; }
    if (along < W.KEEP) return 1;    // (ran into something: a corner's next slap can still pick it up)
    if (d > W.NEAR * size) { const out = v.dot(run.n), want = -Math.min(1.5, (d - W.NEAR * size) * 5); if (out > want) v.addScaledVector(run.n, (want - out) * Math.min(1, dt * 12)); }
    if (!run.pushed && run.slaps) return 1;
    return v.y > 0.2 ? 0.6 : W.FLOAT;   // (rising: a bit more of it, so slaps don't add up to flying)
  }

  return { run, touch, hold, follow, off, release, air, stop() { run.left = 0; }, get on() { return run.left > 0; }, get last() { return run.last; } };
}
