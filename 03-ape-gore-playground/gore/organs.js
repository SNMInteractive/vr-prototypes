// Organs you can take out of a body torn in half, and the heart (Shady, Dec 22: "when a body is split in half you
// can grab organs like the heart and lungs", "when holding the heart if you press trigger with a rythem to the
// heart beat you can keep the heart living and make it pump more blood").
//
// The organs a split body shows (index.html openFace) can be grabbed one by one: vessels hold them for a
// moment, then snap (gore/hold.js), and the organ is a thing of its own in your hand: wet, soft (the trigger squeezes blood out
// of it), it can be thrown and it slaps on the floor. The heart stays whole, in the left half, and goes on
// beating for a while. In your hand you feel each beat: squeeze with it and it stays alive, beats harder and pumps
// more blood with every beat you hit in a row; miss, or stop, and it slows down and dies. Four even squeezes
// bring a stopped heart back.
//
// The eyes come out too (Dec 22: "make it so you can grab the eyes and pull them out"), of anybody, no cut needed: take
// hold of one and pull. It gives a little, slides out of its socket, and pops out with the nerve behind it.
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
export const EYE = { reach: 0.062, give: 0.085, out: 0.55, nerve: 0.045 };   // m from your palm or finger to it, m of pull until it pops, how much of the pull it follows, m of nerve on it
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
  // ---------- eyes ----------
  const pulls = [];      // eyes a hand is pulling at: { p, h, mesh, home, from, c, n, way, snd }
  const mids = new WeakMap();
  function eyeAt(p) {    // the middle of a part's eye and the way it looks out, in the model's frame; r: its size
    const g = p.eye.geometry;
    let m = mids.get(g);
    if (!m) { g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()), s = g.boundingBox.getSize(new THREE.Vector3()); mids.set(g, (m = { c, r: Math.min(s.x, s.y) / 2, n: new THREE.Vector3(Math.sign(c.x) * 0.3, 0.04, 1).normalize() })); }
    return m;
  }
  function pickEye(h) {
    let best = null, bd = EYE.reach;
    D.indexTip(h, _v2);
    for (const b of D.bodies) {
      if (!b.pieces || b.netHeld || b.obj.position.distanceToSquared(h.pos) > 1.4) continue;
      for (const p of b.pieces) {
        if (!p.eye?.parent || pulls.some((e) => e.p === p)) continue;
        p.eye.updateWorldMatrix(true, false);
        _v.copy(eyeAt(p).c).applyMatrix4(p.eye.matrixWorld);
        const d = Math.min(_v.distanceTo(h.pos), _v.distanceTo(_v2) + 0.012);
        if (d < bd) { bd = d; best = p; }
      }
    }
    return best;
  }
  function grabEye(h) {
    const p = h && D.canRip() ? pickEye(h) : null;
    if (!p) return false;
    const m = p.eye, e = eyeAt(p);
    p.eyeHeld = true;
    pulls.push((h.eye = { p, h, mesh: m, home: m.position.clone(), from: m.parent.worldToLocal(h.pos.clone()), c: e.c, n: e.n, way: 0, snd: 0 }));
    D.feel.play(h, 'grab', 0.5);
    D.playSound('squish', h.pos, 0.6, 1.35);
    return true;
  }
  function dropEye(h) {   // let go before it was out: back it slides
    const E = h.eye;
    h.eye = null;
    if (!E) return false;
    if (E.organ) { D.hold.drop(E.p, E.organ); tugs.splice(tugs.indexOf(E), 1); return true; }
    E.h = null;
    return true;
  }
  function stepEyes(dt) {
    for (let i = pulls.length - 1; i >= 0; i--) {
      const E = pulls[i], { p, h, mesh: m } = E, T = D.bodyOfPiece(p);
      if (!T || p.eye !== m || !m.parent) { if (h?.eye === E) h.eye = null; p.eyeHeld = false; pulls.splice(i, 1); continue; }
      if (!h) {
        m.position.lerp(E.home, 1 - Math.exp(-dt * 22));
        if (m.position.distanceTo(E.home) < 0.0008) { m.position.copy(E.home); p.eyeHeld = false; pulls.splice(i, 1); }
        continue;
      }
      // how far the hand has gone from where it took hold, out of the head
      m.parent.worldToLocal(_v.copy(h.pos)).sub(E.from);
      const len = _v.length(), out = _v.dot(E.n), way = Math.max(out, len * 0.6);
      m.position.copy(E.home).addScaledVector(E.n, Math.max(0, out) * EYE.out).addScaledVector(_v2.copy(_v).addScaledVector(E.n, -out).clampLength(0, 0.03), 0.4);
      if (way > E.snd + 0.02) { E.snd = way; D.playSound('stretch', h.pos, 0.3 + way * 4, 1.5); D.feel.play(h, 'thread', way * 6); m.parent.localToWorld(_v2.copy(E.c).sub(p.kit.center)); D.emitBlood(_v2, h.vel, 4, 0.6, 0.9); }
      D.feel.rub(h, 'flesh', Math.min(1, 0.15 + way * 7));
      if (way < EYE.give) continue;
      m.position.copy(E.home).addScaledVector(E.n, EYE.give * EYE.out);
      h.eye = null; pulls.splice(i, 1);
      pluck(p, 'eye', h);
    }
  }
  // the bit of nerve that stays on it
  let nerve = null;
  function nerveGeo() {
    if (nerve) return nerve;
    const g = new THREE.CylinderGeometry(0.0062, 0.0026, EYE.nerve, 8, 6, false).translate(0, -EYE.nerve / 2, 0), P = g.attributes.position, col = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) { const y = P.getY(i) / EYE.nerve; P.setX(i, P.getX(i) + 0.007 * Math.sin(y * 7)); P.setZ(i, P.getZ(i) + 0.005 * Math.sin(y * 5 + 1) * -y); const k = 0.5 + 0.5 * Math.sin(i * 2.7 + y * 20); col.set([0.62 - 0.25 * k, 0.12 + 0.12 * k, 0.12 + 0.08 * k], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    g.rotateX(Math.PI / 2);   // (behind it: the eye looks along +z)
    return (nerve = g);
  }
  // the socket it leaves
  function socket(p, T, quiet) {
    const F = D.flesh(), e = eyeAt({ eye: { geometry: p.kit.eyeGeo } }), skin = p.skins[0], kitGeo = p.kit.meshes[0].geo;
    const same = skin.geometry === kitGeo, geo = hollowOut(kitGeo, e);
    p.kit = { ...p.kit, meshes: [{ ...p.kit.meshes[0], geo }], eyeGeo: null };
    skin.geometry = same ? geo : hollowOut(skin.geometry, e);
    lining(p, geo, e);
    const at = e.c.clone().sub(p.kit.center).addScaledVector(e.n, -0.012);
    F.bleeds(T, p, [at], e.n, quiet ? 0.15 : 0.5, 1);
    return at;
  }
  // the skin behind the ball sinks in
  const SOCKET = 0.024;   // m deep, from the middle of the ball
  const beside = (e, v) => { const d = v.sub(e.c).dot(e.n); return { d, t: v.addScaledVector(e.n, -d).length() / e.r }; };
  function hollowOut(from, e) {
    const g = from.clone(), P = from.attributes.position.clone(), N = from.attributes.normal.clone(), moved = new Set();
    g.userData = { ...from.userData, shared: false };
    for (let i = 0; i < P.count; i++) {
      const { d, t } = beside(e, _v.fromBufferAttribute(P, i));
      if (t >= 1 || d < -0.03) continue;
      const k = THREE.MathUtils.smoothstep(1 - t, 0, 0.26), to = -SOCKET * Math.sqrt(Math.max(0, 1 - t * t));
      _v2.fromBufferAttribute(P, i).addScaledVector(e.n, (to - d) * k);
      P.setXYZ(i, _v2.x, _v2.y, _v2.z); moved.add(i);
    }
    // (their normals again)
    const I = from.index?.array, n = I ? I.length : P.count, sum = new Map(), at = (i) => `${Math.round(P.getX(i) * 2e4)},${Math.round(P.getY(i) * 2e4)},${Math.round(P.getZ(i) * 2e4)}`, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < n; i += 3) {
      const q = [0, 1, 2].map((k) => (I ? I[i + k] : i + k));
      if (!q.some((k) => moved.has(k))) continue;
      a.fromBufferAttribute(P, q[0]); b.fromBufferAttribute(P, q[1]).sub(a); c.fromBufferAttribute(P, q[2]).sub(a); b.cross(c);
      for (const k of q) if (moved.has(k)) { const s = at(k); if (!sum.has(s)) sum.set(s, new THREE.Vector3()); sum.get(s).add(b); }
    }
    for (const i of moved) { const v = sum.get(at(i)); if (v?.lengthSq()) { a.copy(v).normalize(); N.setXYZ(i, a.x, a.y, a.z); } }
    g.setAttribute('position', P); g.setAttribute('normal', N);
    return g;
  }
  // raw flesh over it: wet and torn round the edge, dark at the bottom
  function lining(p, geo, e) {
    const P = geo.attributes.position, N = geo.attributes.normal, I = geo.index?.array, n = I ? I.length : P.count, c = p.kit.center, ids = new Map(), pos = [], uv = [], col = [], idx = [];
    const ax = new THREE.Vector3(0, 1, 0).cross(e.n).normalize(), ay = e.n.clone().cross(ax), q = new THREE.Vector3();
    const put = (i) => {
      q.fromBufferAttribute(P, i);
      const s = `${Math.round(q.x * 2e4)},${Math.round(q.y * 2e4)},${Math.round(q.z * 2e4)}`;
      if (ids.has(s)) return ids.get(s);
      const x = _v.copy(q).sub(e.c).dot(ax), y = _v.dot(ay), { d, t } = beside(e, _v.copy(q)), a = Math.atan2(y, x);
      _v2.fromBufferAttribute(N, i);
      const lip = 0.0006 + 0.0032 * Math.exp(-(((t - 0.98) / 0.12) ** 2)) * (0.6 + 0.4 * Math.sin(a * 7 + 1) * Math.sin(a * 3));
      q.addScaledVector(_v2, lip).sub(c);
      pos.push(q.x, q.y, q.z);
      uv.push((x * 1.6 + d) * 2 + 0.3, (y * 1.6 + d) * 2);
      const k = t > 0.9 ? 1.05 - 0.6 * Math.min(1, (t - 0.9) / 0.25) : 0.06 + 0.99 * THREE.MathUtils.smoothstep(t, 0.3, 0.92), streak = 0.82 + 0.18 * Math.sin(a * 9 + t * 5);
      col.push(k * streak, 0.86 * k * streak, 0.84 * k * streak);
      ids.set(s, ids.size);
      return ids.size - 1;
    };
    for (let i = 0; i < n; i += 3) {
      const tri = [0, 1, 2].map((k) => (I ? I[i + k] : i + k));
      const near = tri.map((k) => beside(e, _v.fromBufferAttribute(P, k)));
      if (!near.some((m) => m.t < 0.97 && m.d > -0.04) || near.some((m) => m.t > 1.45)) continue;
      const [a, b, d] = tri.map(put);
      if (a !== b && b !== d && a !== d) idx.push(a, b, d);
    }
    if (idx.length) D.flesh().addShape(p, pos, uv, col, idx);
  }

  // the organ a hand at `at` would take: { p, name, meshes, d } or null. Only from the open side of the cut.
  function pick(at) {
    let best = null;
    for (const b of D.bodies) {
      if (!b.pieces || b.obj.position.distanceToSquared(at) > 1) continue;
      for (const p of b.pieces) {
        if (!p.midFace || !p.organsShown || D.closed(p)) continue;
        for (const cap of p.openCaps ?? []) for (const [name, meshes] of exposed(p)) for (const m of meshes) {
          m.updateWorldMatrix(true, false);
          m.worldToLocal(_v.copy(at));   // (model frame)
          if (_v2.subVectors(_v, cap.origin).dot(cap.n) < -0.05) continue;
          const pos = m.geometry.attributes.position;
          for (let i = 0; i < pos.count; i += 2) {
            if ((pos.getX(i) - cap.origin.x) * cap.n.x < -0.06) continue;   // too deep in the meat
            const d = Math.hypot(pos.getX(i) - _v.x, pos.getY(i) - _v.y, pos.getZ(i) - _v.z);
            if (d < REACH && (!best || d < best.d)) best = { p, name, d, cap };
          }
        }
      }
    }
    return best;
  }
  const keyOf = (p, name) => `${name}@${p.name}`;
  // out it comes; h: the hand that took it (null: another player's)
  function pluck(p, name, h, quiet = false, by = null) {
    const T = D.bodyOfPiece(p), isEye = name === 'eye', meshes = isEye ? (p.eye?.parent ? [p.eye] : null) : exposed(p).get(name);
    if (!meshes?.length || !T) return null;
    const box = new THREE.Box3(), at = meshes[0], nest = at.parent;
    for (const m of meshes) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); }
    const mid = box.getCenter(new THREE.Vector3());
    if (!isEye) D.hold.free(p, name);
    at.updateWorldMatrix(true, false);
    const root = new THREE.Group(), soft = new THREE.Group();
    at.matrixWorld.decompose(root.position, root.quaternion, _v2);
    root.position.copy(mid).applyMatrix4(at.matrixWorld);
    root.add(soft);
    for (const m of meshes) { m.position.copy(mid).negate(); soft.add(m); }
    if (isEye) {
      const e = eyeAt(p), tail = new THREE.Mesh(nerveGeo(), p.eye.material);
      tail.quaternion.setFromUnitVectors(_v.set(0, 0, 1), e.n); tail.position.copy(e.n).multiplyScalar(-e.r * 0.86);
      soft.add(D.batches.add(tail));
      p.eye = null;
      if (quiet) for (const q of T.pieces) if (q !== p && q.eye && q.side === p.side) { q.eye.removeFromParent(); q.eye = null; q.kit.eyeGeo = null; }   // (late: the other half of one that is cut by now)
      socket(p, T, quiet);
      T.ape.hurt = (T.ape.hurt ?? 0) + 1.2;
      if (!T.ape.dead && !quiet) { if (T.pinned || T.drive) D.startRock(T, _v.copy(e.n).negate().transformDirection(p.node.matrixWorld), 0.7); T.spasm = Math.max(T.spasm ?? 0, 1.1); }
    } else {
      p.midFace.organs = p.midFace.organs.filter((m) => !meshes.includes(m));
      if (!p.peel) D.tunnels.redo(p);
    }
    const samples = D.spreadPoints(meshes[0].geometry.attributes.position, 8).map((s) => s.sub(mid));
    const b = D.makeBody(root, samples, 'organ', { box: box.clone().translate(mid.clone().negate()), angK: 3, bleed: 7, soft, squash: 0, squashV: 0, organ: { id: p.ape.id, name: keyOf(p, name), kind: name } });
    b.vel.copy(T.vel ?? _v.set(0, 0, 0));
    loose.push(b);
    while (loose.length > MAX_LOOSE) { const i = loose.findIndex((o) => !o.primary && !o.netHeld); if (i < 0) break; const o = loose.splice(i, 1)[0]; forget(o); D.removeBody(o); }
    // vessels and shreds hold it for a moment
    const cap = isEye ? { n: eyeAt({ eye: meshes[0] }).n } : by ?? p.openCaps?.[0] ?? p.kit.caps[0], back = _v.copy(mid).addScaledVector(cap.n, -0.02);
    if (T.obj && !quiet) for (const [kind, n] of isEye ? [['nerve', 1], ['vessel', 2], ['flesh', 1]] : [['vessel', name === 'heart' ? 4 : 2], ['flesh', 2], ['tendon', 1]]) for (let i = 0; i < n; i++) {
      const s = _v2.set(rnd(-0.02, 0.02), rnd(-0.03, 0.03), rnd(-0.02, 0.02));
      D.addStrand(T, back.clone().add(s).sub(p.kit.center), b, s.clone().multiplyScalar(0.6), { na: nest, nb: root, kind, ...(name === 'heart' && kind === 'vessel' ? { r: rnd(0.0045, 0.0065) } : {}) });
    }
    const H = name === 'heart' ? p.ape.heart : null;
    if (H) { H.b = b; b.heart = H; }
    root.updateMatrixWorld(true);
    _v2.copy(cap.n).applyQuaternion(p.node.getWorldQuaternion(_q));
    if (!quiet) {
      D.emitBlood(root.position, _v2, 34, 1.5, 0.9);
      D.playSound(isEye ? 'eyeout' : 'pluck', root.position, 1, isEye ? 1 : 0.9);
    }
    if (h) {
      D.attachHand(b, h);
      b.settle = 1;
      D.feel.play(h, isEye ? 'eyeout' : 'pluck');
      D.send({ k: 'o', d: p.ape.id, p: p.name, o: name });
    }
    return b;
  }
  // ---------- pulling one out (gore/hold.js: what holds it) ----------
  // It comes along a little, the skins round it stretch and snap one by one, and then you have it.
  const tugs = [];       // { p, organ, h, from: where the hand took hold (the part's frame), cap, snd }
  function tugAt(o, h) {
    o.p.node.updateWorldMatrix(true, false);
    tugs.push((h.eye = { p: o.p, organ: o.name, h, cap: o.cap, from: o.p.node.worldToLocal(h.pos.clone()), snd: 0 }));
    D.hold.tug(o.p, o.name, _v.set(0, 0, 0));
    D.pulse(h, 0.4, 40);
    D.playSound('squish', h.pos, 0.6, 0.9);
    return true;
  }
  function stepTugs() {
    for (let i = tugs.length - 1; i >= 0; i--) {
      const E = tugs[i], { p, h, organ } = E;
      if (!D.bodyOfPiece(p) || !exposed(p).has(organ)) { if (h.eye === E) h.eye = null; D.hold.drop(p, organ); tugs.splice(i, 1); continue; }
      _v.subVectors(h.pos, p.node.localToWorld(_v2.copy(E.from)));
      const len = _v.length(), give = D.hold.giveOf(organ), k = len / give;
      if (k < 1) {
        const f = D.hold.HOLD.follow, snaps = D.hold.tug(p, organ, _v.multiplyScalar(f + (0.9 - f) * k * k));
        if (snaps) D.pulse(h, 0.7, 35); else D.pulse(h, Math.min(1, 0.08 + k * 0.4), 16);
        if (len > E.snd + 0.022) { E.snd = len; D.playSound('squish', h.pos, 0.25 + k * 0.4, 0.75 + 0.3 * k); if (k > 0.4) D.emitBlood(h.pos, _v2.set(0, -1, 0), 3, 0.3, 0.5); }
        continue;
      }
      h.eye = null; tugs.splice(i, 1);
      pluck(p, organ, h, false, E.cap);
    }
  }
  function grab(h) {
    const o = pick(h.pos);
    if (!o && grabEye(h)) return true;
    return o ? tugAt(o, h) : null;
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
    if (h) D.feel.play(h, 'beat', power * (good ? 0.6 : 0.45));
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
    if (was > 0 && H.life === 0) { H.streak = 0; H.cpr = 0; if (h) D.feel.play(h, 'flutter'); }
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
      D.playSound('wring', h.pos, 0.8, b.organ?.kind === 'eye' ? 1.6 : 1);
      D.feel.play(h, 'wring', 1);
      D.emitBlood(b.obj.position, _v.set(rnd(-0.3, 0.3), -0.4, rnd(-0.3, 0.3)), 14, 0.8, 0.9);
      b.bleed = Math.max(b.bleed, 2);
    } else if (sq < 0.35) { if (b.pressed) D.playSound('squish', b.obj.position, 0.35, 0.8); b.pressed = false; }   // it fills out again
    if (h && dt > 0) { D.feel.rub(h, 'flesh', Math.abs(sq - (b.sqWas ?? sq)) > 0.004 ? 0.15 + 0.45 * sq : 0, Math.abs(sq - (b.sqWas ?? sq)) * 0.06 / dt); b.sqWas = sq; }   // it gives between your fingers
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
    stepEyes(dt); stepTugs();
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
      // (joining late: it may have been cut since, and the organ be in another piece of the same side)
      const p = D.findPiece(d.d, d.p), has = (q) => (d.o === 'eye' ? q.eye?.parent : exposed(q).has(d.o)), at = p && !has(p) ? D.bodies.filter((b) => b.ape?.id === d.d).flatMap((b) => b.pieces ?? []).find((q) => q.side === p.side && has(q)) : p;
      if (at) return pluck(at, d.o, null, quiet);
    } else if (d.k === 'b') {
      const b = loose.find((o) => o.organ.id === d.d && o.organ.name === d.o), H = b?.heart;
      if (H) { H.life = d.l / 100; H.ph = 0; H.lastPress = now(); beat(H, d.v / 100, !!d.g, null); }
    }
    return null;
  }
  // cut through (gore/cut.js): it is just meat now
  function lose(H) { const i = hearts.indexOf(H); if (i >= 0) hearts.splice(i, 1); H.mesh.removeFromParent(); H.mat.dispose(); if (H.piece.ape) H.piece.ape.heart = null; }
  // the organs that came out of ape id, gone (it is put together anew: index.html rebuildApe)
  function removeOf(id) { for (const b of loose.filter((o) => o.organ.id === id)) { loose.splice(loose.indexOf(b), 1); forget(b); D.removeBody(b); } }
  function clear() { hearts.length = 0; loose.length = 0; for (const e of [...pulls, ...tugs]) if (e.h) e.h.eye = null; pulls.length = tugs.length = 0; }
  const probe = heartMaterial(D.organWet);   // (its shader is built with the others at load)
  // how your fingers close round what you hold
  const grip = (h) => { if (h.eye) return { index: 0.55, big: 0.5, thumb: 0.6 }; const b = h.held; if (b?.kind !== 'organ') return null; const s = triggerOf(h) * 0.3; return { index: 0.32 + s, big: 0.4 + s, thumb: 0.35 }; };
  return { hearts, loose, prepare, makeHeart, lose, dropEye, eyeAt, pulls, pick, pluck, grab, step, fromNet, clear, removeOf, grip, pressed, mats: [probe], HEART, names: NAMES };
}
