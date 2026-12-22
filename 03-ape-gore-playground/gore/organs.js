// Organs you can take out of a body torn in half, and the heart (Shady, Dec 22: "when a body is split in half you
// can grab organs like the heart and lungs", "when holding the heart if you press trigger with a rythem to the
// heart beat you can keep the heart living and make it pump more blood").
//
// The organs a split body shows (index.html openFace) can be grabbed one by one: vessels hold them for a
// moment, then snap, and the organ is a thing of its own in your hand: wet, soft (the trigger squeezes blood out
// of it), it can be thrown and it slaps on the floor. The heart stays whole, in the left half, and goes on
// beating for a while. In your hand you feel each beat: squeeze with it and it stays alive, beats harder and pumps
// more blood with every beat you hit in a row; miss, or stop, and it slows down and dies. Four even squeezes
// bring a stopped heart back.
import * as THREE from 'three';
import { heartGeometry, heartMaterial } from './heart.js';

const NAMES = /^(heart|lung_[lr]|liver|stomach|spleen|kidney_[lr]|brain|pancreas|bladder|gallbladder)$/;
const REACH = 0.075;         // m from your hand to the organ
const SIZE = 0.95;           // the heart, of heart.js's size
const MAX_LOOSE = 14;        // organs lying about (the oldest goes)
export const HEART = {
  beat: 0.84,                // s from beat to beat while it lives (about 71 a minute), slower as it dies
  window: 0.2,               // s early or late a squeeze still counts as on the beat
  body: 55, hand: 22, floor: 16,   // s it lives by itself: in the body, in your hand, lying about
  gain: 0.2, miss: 0.05,     // life for a squeeze on the beat, off it
  revive: 4, even: [0.5, 1.2],   // squeezes to bring a stopped one back, s between them
};
const rnd = (a, b) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp;

// D: what it uses of index.html. closed(p): that part's cut isn't open yet; now(): s; send(msg): to the other players
export function createOrgans(D) {
  const hearts = [], loose = [];
  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion();

  // ---------- the heart: whole, in place of the two halves the body model has (heart.js) ----------
  let heart = null;
  // at load: halves = the body model's two half hearts (geometries), which say where it goes
  function prepare(halves) {
    const box = new THREE.Box3();
    for (const g of halves) { g.computeBoundingBox(); box.union(g.boundingBox); }
    if (halves.length) heart = heartGeometry(box.getCenter(new THREE.Vector3()).add(new THREE.Vector3(0.002, 0.001, 0.006)), SIZE);
  }
  function makeHeart(p, halves) {
    const mat = heartMaterial(D.organWet), mesh = new THREE.Mesh(heart.geo, mat);
    mesh.position.copy(halves[0].position);
    mesh.userData.organ = 'heart';
    p.node.add(mesh);
    for (const m of halves) m.removeFromParent();
    p.midFace.organs = p.midFace.organs.filter((m) => !halves.includes(m)).concat(mesh);
    const since = p.ape?.deadAt != null ? D.now() - p.ape.deadAt : 0;
    const H = { mat, mesh, piece: p, b: null, life: clamp(1 - since / HEART.body, 0, 1), ph: Math.random() * 0.5, t: 9, power: 0.5, streak: 0, cpr: 0, lastPress: -9, jet: 0, jetK: 0, spout: 0, down: false, hits: 0 };
    hearts.push(H);
    if (p.ape) p.ape.heart = H;
    return H;
  }

  // ---------- taking one out ----------
  // the organs of a part that are open to the air: [name, meshes]
  function exposed(p) {
    const out = new Map();
    for (const m of p.midFace?.organs ?? []) if (m.parent && NAMES.test(m.userData.organ)) { if (!out.has(m.userData.organ)) out.set(m.userData.organ, []); out.get(m.userData.organ).push(m); }
    return out;
  }
  // the organ a hand at `at` would take: { p, name, meshes, d } or null. Only from the open side of the cut.
  function pick(at) {
    let best = null;
    for (const b of D.bodies) {
      if (!b.pieces || b.obj.position.distanceToSquared(at) > 1) continue;
      for (const p of b.pieces) {
        if (!p.midFace || !p.organsShown || D.closed(p)) continue;
        const cap = p.kit.caps.find((c) => c.joint === 'mid');
        for (const [name, meshes] of exposed(p)) for (const m of meshes) {
          m.updateWorldMatrix(true, false);
          m.worldToLocal(_v.copy(at));   // (model frame)
          if (_v2.subVectors(_v, cap.origin).dot(cap.n) < -0.05) continue;
          const pos = m.geometry.attributes.position;
          for (let i = 0; i < pos.count; i += 2) {
            if ((pos.getX(i) - cap.origin.x) * cap.n.x < -0.06) continue;   // too deep in the meat
            const d = Math.hypot(pos.getX(i) - _v.x, pos.getY(i) - _v.y, pos.getZ(i) - _v.z);
            if (d < REACH && (!best || d < best.d)) best = { p, name, d };
          }
        }
      }
    }
    return best;
  }
  const keyOf = (p, name) => `${name}@${p.name}`;
  // out it comes; h: the hand that took it (null: another player's)
  function pluck(p, name, h, quiet = false) {
    const meshes = exposed(p).get(name), T = D.bodyOfPiece(p);
    if (!meshes?.length || !T) return null;
    const box = new THREE.Box3(), at = meshes[0], nest = at.parent;
    for (const m of meshes) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); }
    const mid = box.getCenter(new THREE.Vector3());
    at.updateWorldMatrix(true, false);
    const root = new THREE.Group(), soft = new THREE.Group();
    at.matrixWorld.decompose(root.position, root.quaternion, _v2);
    root.position.copy(mid).applyMatrix4(at.matrixWorld);
    root.add(soft);
    for (const m of meshes) { m.position.copy(mid).negate(); soft.add(m); }
    p.midFace.organs = p.midFace.organs.filter((m) => !meshes.includes(m));
    const samples = D.spreadPoints(meshes[0].geometry.attributes.position, 8).map((s) => s.sub(mid));
    const b = D.makeBody(root, samples, 'organ', { box: box.clone().translate(mid.clone().negate()), angK: 3, bleed: 7, soft, squash: 0, squashV: 0, organ: { id: p.ape.id, name: keyOf(p, name), kind: name } });
    b.vel.copy(T.vel ?? _v.set(0, 0, 0));
    loose.push(b);
    while (loose.length > MAX_LOOSE) { const i = loose.findIndex((o) => !o.primary && !o.netHeld); if (i < 0) break; const o = loose.splice(i, 1)[0]; forget(o); D.removeBody(o); }
    // vessels and shreds hold it for a moment
    const cap = p.kit.caps.find((c) => c.joint === 'mid'), back = _v.copy(mid).addScaledVector(cap.n, -0.02);
    if (T.obj && !quiet) for (const [kind, n] of [['vessel', name === 'heart' ? 4 : 2], ['flesh', 2], ['tendon', 1]]) for (let i = 0; i < n; i++) {
      const s = _v2.set(rnd(-0.02, 0.02), rnd(-0.03, 0.03), rnd(-0.02, 0.02));
      D.addStrand(T, back.clone().add(s).sub(p.kit.center), b, s.clone().multiplyScalar(0.6), { na: nest, nb: root, kind, ...(name === 'heart' && kind === 'vessel' ? { r: rnd(0.0045, 0.0065) } : {}) });
    }
    const H = name === 'heart' ? p.ape.heart : null;
    if (H) { H.b = b; b.heart = H; }
    root.updateMatrixWorld(true);
    _v2.copy(cap.n).applyQuaternion(p.node.getWorldQuaternion(_q));
    if (!quiet) {
      D.emitBlood(root.position, _v2, 34, 1.5, 0.9);
      D.playSound('squish', root.position, 1, 0.75);
      D.playSound('tearstep', root.position, 0.8, 0.8);
    }
    if (h) {
      D.attachHand(b, h);
      b.settle = 1;
      D.pulse(h, 0.9, 90);
      D.send({ k: 'o', d: p.ape.id, p: p.name, o: name });
    }
    return b;
  }
  function grab(h) {
    const o = pick(h.pos);
    return o ? pluck(o.p, o.name, h) : null;
  }
  function forget(b) { const i = b.heart ? hearts.indexOf(b.heart) : -1; if (i >= 0) hearts.splice(i, 1); }

  // ---------- the heart beating ----------
  const triggerOf = (h) => h?.source?.gamepad?.buttons?.[0]?.value ?? 0;
  function heartAt(H, out) { H.mesh.updateWorldMatrix(true, false); return out.copy(heart.spouts[H.spout].at).applyMatrix4(H.mesh.matrixWorld); }
  // one beat: power 0..2.2 (how hard), good: squeezed on the beat
  function beat(H, power, good, h) {
    H.t = 0;
    H.power = power;
    heartAt(H, _v);
    if (H.b || !D.closed(H.piece)) {
      if (power > 0.05) D.playSound('heart', _v, 0.3 + 0.55 * Math.min(1.4, power), good ? 1.04 : 0.8 + 0.15 * H.life);
      H.jet = 0.17; H.jetK = power * (H.b ? 1 : 0.35);
    }
    if (h) D.pulse(h, clamp(0.25 + 0.45 * power, 0.1, 1), good ? 85 : 55);
  }
  function pressed(H, h) {
    const now = D.now(), gap = now - H.lastPress, T = beatTime(H);
    H.lastPress = now;
    if (H.life <= 0) {   // stopped: even squeezes start it again
      H.cpr = gap > HEART.even[0] && gap < HEART.even[1] ? H.cpr + 1 : 1;
      if (H.cpr >= HEART.revive) { H.cpr = 0; H.life = 0.4; H.streak = 1; H.ph = 0; beat(H, 1, true, h); tell(H, 1, true); return; }
      beat(H, 0.12 + 0.1 * H.cpr, false, h);
      tell(H, 0.2, false);
      return;
    }
    const off = Math.min(H.ph, 1 - H.ph) * T;
    if (off < HEART.window) {
      H.streak++; H.hits++;
      H.life = Math.min(1, H.life + HEART.gain);
      H.ph = H.ph > 0.5 ? 0 : H.ph * 0.4;   // it follows your hand
      const power = 1 + 0.2 * Math.min(6, H.streak);
      beat(H, power, true, h);
      tell(H, power, true);
    } else {
      H.streak = 0;
      H.life = Math.max(0.02, H.life - HEART.miss);
      beat(H, 0.3, false, h);
      tell(H, 0.3, false);
    }
  }
  const beatTime = (H) => HEART.beat * (1 + 0.55 * (1 - Math.min(1, H.life * 2.2)));
  const tell = (H, power, good) => { if (H.b) D.send({ k: 'b', d: H.b.organ.id, o: H.b.organ.name, v: Math.round(power * 100), g: good ? 1 : 0, l: Math.round(H.life * 100) }); };
  function stepHeart(H, dt) {
    const b = H.b, h = b?.primary ?? null, theirs = !!b?.netHeld;
    const was = H.life;
    if (H.life > 0 && (b || !D.closed(H.piece))) H.life = Math.max(0, H.life - dt / (h || theirs ? HEART.hand : b ? HEART.floor : HEART.body));
    if (was > 0 && H.life === 0) { H.streak = 0; H.cpr = 0; if (h) D.pulse(h, 0.3, 400); }
    if (H.life > 0) {
      H.ph += dt / beatTime(H);
      if (H.ph >= 1) {
        H.ph -= 1;
        if (now() - H.lastPress > 0.3) {   // (a squeeze just before was this beat)
          if (h && now() - H.lastPress > beatTime(H) * 1.6) H.streak = 0;
          if (!theirs) beat(H, 0.25 + 0.45 * H.life, false, h);
        }
      }
    }
    if (h) {
      const v = triggerOf(h);
      if (v > 0.55 && !H.down) { H.down = true; pressed(H, h); } else if (v < 0.35) H.down = false;
    }
    // the squeeze: the upper chambers first, then the lower ones, then it fills again
    H.t += dt;
    const k = Math.min(1.15, 0.45 + 0.4 * H.power) * Math.min(1, H.power * 4), wave = (t, a, d) => (t < 0 ? 0 : t < a ? Math.sin(t / a * Math.PI / 2) : Math.max(0, 1 - (t - a) / d) ** 2);
    const u = H.mat.userData.u;
    u.uBeat.value.set(k * wave(H.t - 0.06, 0.09, 0.26), k * 0.8 * wave(H.t, 0.07, 0.16));
    u.uLife.value += (H.life > 0 ? Math.min(1, 0.45 + H.life) - u.uLife.value : -u.uLife.value) * Math.min(1, dt * 1.5);
    // blood out of the big vessels at the top, as long as the squeeze lasts
    if (H.jet > 0) {
      const n = H.jetK * dt * 330;
      H.spout = Math.random() < 0.6 ? 2 : (Math.random() * 2) | 0;   // most of it out of the big one
      heartAt(H, _v);
      _v2.copy(heart.spouts[H.spout].dir).transformDirection(H.mesh.matrixWorld);
      D.emitBlood(_v, _v2, n < 1 ? (Math.random() < n ? 1 : 0) : n, 0.7 + 1.35 * Math.min(2.2, H.jetK), 0.16 + 0.1 * H.jetK);
      H.jet -= dt;
    }
  }
  const now = () => D.now();

  // ---------- soft bodies: squeezed by the trigger, flattened by a landing ----------
  function stepLoose(b, dt) {
    const h = b.primary;
    if (h && b.settle > 0) {   // it slides into your palm
      b.settle = Math.max(0, b.settle - dt * 6);
      const e = Math.min(1, dt * 14);
      b.offPos ??= new THREE.Vector3();
      h.offset.decompose(b.offPos, _q, _v2);
      b.offPos.lerp(_v.set(0, 0.012, -0.02), e);
      h.offset.compose(b.offPos, _q, _v2);
    }
    const sq = h ? triggerOf(h) : 0;
    if (h && !b.heart && sq > 0.55 && !b.pressed) {   // wrung out
      b.pressed = true;
      D.playSound('squish', h.pos, 0.7, 0.8 + Math.random() * 0.2);
      D.pulse(h, 0.5, 40);
      D.emitBlood(b.obj.position, _v.set(rnd(-0.3, 0.3), -0.4, rnd(-0.3, 0.3)), 14, 0.8, 0.9);
      b.bleed = Math.max(b.bleed, 2);
    } else if (sq < 0.35) b.pressed = false;
    const want = b.heart ? 0 : sq * 0.26 + (h ? 0.05 : b.sleeping ? 0.12 : 0);
    b.squashV += ((want - b.squash) * 260 - b.squashV * 13) * dt;
    b.squash = clamp(b.squash + b.squashV * dt, -0.2, 0.4);
    if (!h && b.hit > 0) { b.squashV += Math.min(7, b.hit * 2.4); b.hit = 0; }
    const k = b.squash;
    // flat against the floor: the axis that points up; in a fist: along the grip
    b.obj.getWorldQuaternion(_q).invert();
    _v.set(0, 1, 0).applyQuaternion(_q);
    const ax = Math.abs(_v.x) > Math.abs(_v.y) && Math.abs(_v.x) > Math.abs(_v.z) ? 'x' : Math.abs(_v.y) > Math.abs(_v.z) ? 'y' : 'z';
    b.soft.scale.set(1 + k * 0.4, 1 + k * 0.4, 1 + k * 0.4);
    b.soft.scale[ax] = 1 - k * 0.75;
  }

  function step(dt) {
    if (dt <= 0) return;
    for (let i = loose.length - 1; i >= 0; i--) { const b = loose[i]; if (!D.bodies.includes(b)) { loose.splice(i, 1); forget(b); } else stepLoose(b, dt); }
    for (let i = hearts.length - 1; i >= 0; i--) {
      const H = hearts[i];
      if (H.b ? !D.bodies.includes(H.b) : !D.bodyOfPiece(H.piece)) { hearts.splice(i, 1); H.mat.dispose(); continue; }
      stepHeart(H, dt);
    }
  }
  // another player's: took an organ ('o'), squeezed the heart ('b')
  function fromNet(d, quiet = false) {
    if (d.k === 'o') {
      const p = D.findPiece(d.d, d.p);
      if (p) return pluck(p, d.o, null, quiet);
    } else if (d.k === 'b') {
      const b = loose.find((o) => o.organ.id === d.d && o.organ.name === d.o), H = b?.heart;
      if (H) { H.life = d.l / 100; H.ph = 0; H.lastPress = now(); beat(H, d.v / 100, !!d.g, null); }
    }
    return null;
  }
  function clear() { hearts.length = 0; loose.length = 0; }
  const probe = heartMaterial(D.organWet);   // (its shader is built with the others at load)
  // how your fingers close round what you hold
  const grip = (h) => { const b = h.held; if (b?.kind !== 'organ') return null; const s = triggerOf(h) * 0.3; return { index: 0.32 + s, big: 0.4 + s, thumb: 0.35 }; };
  return { hearts, loose, prepare, makeHeart, pick, pluck, grab, step, fromNet, clear, grip, pressed, mats: [probe], HEART, names: NAMES };
}
