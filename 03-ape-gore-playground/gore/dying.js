// What a face does (Shady, Dec 22: "keep going better and better"): dummies used to smile at you with bright eyes while
// they came apart. Now the eyes dart about in fright while something is torn or cut off it; when it dies they roll away,
// each its own way, and cloud over with burst veins in the white; and blood comes out of the mouth and the nose and runs
// down the chin. The model is as it was: this only turns the balls and swaps their colours.
import * as THREE from 'three';

const rnd = (a, b) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp;
const ROLL = 1.7, CLOUD = [0.5, 1.6, 3.2];     // s after death: how long the eyes take to roll, when they cloud over a step more

// D: bodies, batches, spatter, emitBlood, playSound, eyeMat, kit()
export function createDying(D) {
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
  // ---------- eyes ----------
  const balls = new WeakMap(), looks = new WeakMap();
  // the middle of a ball (in the ape's resting shape): its white, not the pupil or the lights on it
  function ballOf(geo) {
    let c = balls.get(geo);
    if (c) return c;
    const P = geo.attributes.position, C = geo.attributes.color, box = new THREE.Box3();
    for (let i = 0; i < P.count; i++) if (C.getX(i) > 0.3 && C.getX(i) < 0.9) box.expandByPoint(_v.fromBufferAttribute(P, i));
    c = box.isEmpty() ? null : box.getCenter(new THREE.Vector3());
    if (c) c.r = box.getSize(_v).x / 2;
    balls.set(geo, c);
    return c;
  }
  // the same eye, further gone (1..3): the light goes out of it, a grey film, veins
  function dulled(geo, k) {
    let l = looks.get(geo);
    if (!l) looks.set(geo, (l = []));
    if (l[k]) return l[k];
    const g = new THREE.BufferGeometry(), P = geo.attributes.position, C = geo.attributes.color, c = ballOf(geo), col = new Float32Array(P.count * 3), f = k / 3;
    for (const a of ['position', 'normal']) g.setAttribute(a, geo.attributes[a]);
    for (let i = 0; i < P.count; i++) {
      const x = C.getX(i);
      _v.fromBufferAttribute(P, i).sub(c).normalize();
      if (x > 0.9 || x < 0.2) {                                // the pupil and its lights: a dead grey
        const haze = f * (0.1 + 0.05 * Math.sin(_v.x * 9 + 1) * Math.sin(_v.y * 7)), s = x > 0.9 ? (1 - f) ** 2 : 0.01;
        col.set([s + haze * 0.95, s + haze, s + haze * 1.05], i * 3);
      } else {                                                 // the white: yellowish, burst veins from the back forward
        const a = Math.atan2(_v.y, _v.x), out = Math.acos(clamp(_v.z, -1, 1)), vein = Math.max(0, Math.sin(a * 11 + 3 * Math.sin(out * 5) + 1.3 * Math.sin(a * 4))) ** 5 * clamp(out * 1.1 - 0.25, 0, 1), red = f * clamp(vein * 1.1 + 0.5 * clamp(out - 1.05, 0, 1), 0, 1);
        col.set([x * (1.02 - 0.3 * red), x * (0.98 - 0.86 * red) * (1 - 0.06 * f), x * (0.86 - 0.8 * red)], i * 3);
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    balls.set(g, c); looks.set(g, l); g.userData.shared = true;
    return (l[k] = g);
  }
  // turn an eye up (rad) and out, about its middle
  function turn(p, up, out) {
    const m = p.eye, c = ballOf(m.geometry);
    if (!c) return;
    m.quaternion.setFromEuler(_e.set(-up, out, 0));
    m.position.copy(c).applyQuaternion(m.quaternion).negate().add(c).sub(p.kit.center);
  }

  // ---------- the mouth and the nose ----------
  const LIP = 0.588, CORNER = 0.612, NOSE = 0.648;             // heights on the face (the model's frame), m
  // the skin in front at (x, y), of the part that has it
  function front(pieces, x, y) {
    let best = null;
    for (const p of pieces) {
      if (!/head|skull/.test(p.kind) || !p.node.visible) continue;
      _w.set(x, y, 0.2).sub(p.kit.center);
      if (_w.x < p.kit.box.min.x - 0.004 || _w.x > p.kit.box.max.x + 0.004 || _w.y < p.kit.box.min.y || _w.y > p.kit.box.max.y) continue;
      const at = D.spatter.skin(p, _v.set(x, y, 0.27), 0.12);
      if (at && (!best || at.z > best.at.z)) best = { p, at };
    }
    return best;
  }
  function bleedFace(pieces, k) {
    for (let i = 0, n = Math.round(1.6 + 2.6 * k); i < n; i++) {
      const s = Math.random() < 0.5 ? -1 : 1, edge = Math.random(), f = front(pieces, s * (0.008 + 0.046 * edge), LIP + (CORNER - LIP) * edge * edge - 0.003);
      if (!f) continue;
      D.spatter.mark(f.p, f.at, rnd(0.006, 0.012) * (0.8 + 0.4 * k), 0, 0.95);
      D.spatter.run(f.p, f.at, rnd(0.07, 0.22) * (0.6 + 0.6 * k), rnd(0.0034, 0.0058));
    }
    for (const s of [-1, 1]) if (Math.random() < 0.35 + 0.5 * k) {
      const f = front(pieces, s * rnd(0.022, 0.03), NOSE - 0.012);
      if (f) { D.spatter.mark(f.p, f.at, 0.006, 0, 0.9); D.spatter.run(f.p, f.at, rnd(0.03, 0.07), rnd(0.0028, 0.004)); }
    }
  }
  function cough(pieces, k) {
    const f = front(pieces, rnd(-0.02, 0.02), 0.6);
    if (!f) return;
    f.p.node.localToWorld(_v.copy(f.at).sub(f.p.kit.center));
    _w.set(rnd(-0.2, 0.2), -0.1, 1).transformDirection(f.p.node.matrixWorld);
    D.emitBlood(_v.addScaledVector(_w, 0.015), _w, 9 + 8 * k, 1.2 + 0.8 * k, 0.7);
    D.playSound('squish', _v, 0.35, 0.8 + 0.3 * Math.random());
  }

  // ---------- every body, once a frame ----------
  const apes = new Map();      // ape -> its parts, wherever they are (this frame)
  const pain = (ape) => (ape.hurt ?? 0) + (ape.joints ? ape.joints.reduce((n, j) => n + !j.intact, 0) : 0);
  function step(dt) {
    apes.clear();
    for (const b of D.bodies) if (b.ape && b.pieces) { const l = apes.get(b.ape); if (l) { l.push(...b.pieces); l.pull ||= !!(b.primary && b.secondary); } else { const n = b.pieces.slice(); n.pull = !!(b.primary && b.secondary); n.gone = b.obj.position.y < -20; apes.set(b.ape, n); } }
    for (const [ape, pieces] of apes) {
      if (pieces.gone) continue;
      const F = (ape.face ??= { t: 0, fear: 0, was: pain(ape), up: 0, out: 0, tu: 0, to: 0, next: 0, coughs: 0, ends: null, burst: 0 }), now = pain(ape);
      if (now > F.was + 0.01 || pieces.pull) {
        if (!ape.dead && now > F.was + 0.01 && now > 1.4) bleedFace(pieces, 0.1);
        F.fear = Math.max(F.fear, pieces.pull ? 0.6 : 2.6); F.was = now;
      }
      if (ape.dead) {
        if (!F.ends) {
          const way = Math.random();                           // rolled up, wandered apart, or sunk
          F.ends = way < 0.55 ? { L: [rnd(0.5, 0.75), rnd(-0.1, 0.25)], R: [rnd(0.45, 0.75), rnd(-0.25, 0.1)] } : way < 0.85 ? { L: [rnd(-0.1, 0.35), rnd(0.3, 0.5)], R: [rnd(0.1, 0.5), rnd(-0.5, -0.2)] } : { L: [rnd(-0.55, -0.35), rnd(0, 0.2)], R: [rnd(-0.55, -0.3), rnd(-0.2, 0)] };
          const whole = pieces.some((p) => p.kind === 'torso');
          F.coughs = whole ? 1 + (Math.random() * 2.4 | 0) : 1; F.cough = rnd(0.1, 0.35);
          if (ape.face.quiet) F.t = 9;
          bleedFace(pieces, 1);
        }
        F.t += dt;
        if (F.coughs && F.t > F.cough) { F.coughs--; F.cough = F.t + rnd(0.45, 0.95); cough(pieces, 1 - F.t * 0.3); if (Math.random() < 0.6) bleedFace(pieces, 0.3); }
      }
      if (!ape.dead && F.fear <= 0 && !F.moved) continue;
      let up, out, far = 0;
      if (ape.dead) {
        far = CLOUD.filter((s) => F.t > s).length;
      } else {                                                 // looking everywhere at once
        F.fear -= dt; F.next -= dt;
        if (F.next < 0) { F.next = rnd(0.07, 0.34); F.tu = F.fear > 0 ? rnd(-0.2, 0.26) : 0; F.to = F.fear > 0 ? rnd(-0.34, 0.34) : 0; }
        F.up += (F.tu - F.up) * Math.min(1, dt * 26); F.out += (F.to - F.out) * Math.min(1, dt * 26);
        F.moved = F.fear > 0 || Math.abs(F.up) + Math.abs(F.out) > 0.004;
      }
      const k = Math.min(1, F.t / ROLL), e = k * k * (3 - 2 * k);
      for (const p of pieces) {
        const m = p.eye;
        if (!m?.parent || !ballOf(m.geometry) || p.eyeHeld) continue;
        if (ape.dead) {
          const to = F.ends[p.side] ?? F.ends.L, wobble = (1 - e) * 0.12 * Math.sin(F.t * 31 + (p.side === 'L' ? 0 : 1));
          if (m.userData.gone === 3 && k >= 1) continue;       // (lies still from now on)
          up = F.up * (1 - e) + to[0] * e + wobble; out = F.out * (1 - e) + to[1] * e;
          m.userData.whole ??= m.geometry;
          if (far !== (m.userData.gone ?? 0)) { m.userData.gone = far; m.geometry = far ? dulled(m.userData.whole, far) : m.userData.whole; }
        } else { up = F.up; out = F.out; }
        turn(p, up, out);
      }
    }
  }
  // the shapes ready before anybody dies
  function warm() { for (const q of D.kit().pieces) if (q.eyeGeo && ballOf(q.eyeGeo)) for (const k of [1, 2, 3]) D.batches.preload(dulled(q.eyeGeo, k), D.eyeMat); }
  return { step, warm, bleedFace, cough };
}
