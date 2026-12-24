// Fire from molotovs, and what burns in it. createFire(G, X) is made once for each place that has weapons (the Arena,
// the playground). A bottle that breaks leaves a pool of flames on whatever is under it (burst): it spreads a metre
// round, over steps and crates but not through walls, and burns out after a few seconds, leaving soot.
//   you: standing in it costs health, and you go on burning for a moment after you get out
//   bodies (gore, dummies): it catches the parts it touches and climbs from part to part; they flail, char, and die
//   the map's own fires (bowls, furnaces: mapFires) burn you and the bodies the same way, and never go out
//   the other apes: their own games say when they burn (their pose has AW.burn); flames on them here
// Everything that burns is drawn in one go (look/fx.js flameMaterial), the soot in another; one lamp of the fixed
// light pool that this map doesn't use goes to the nearest fire (never a new light: Quest frame rate rules).
//
// X: { mapFires(): [{ x, y, z, s }] (y: the foot of the flame, s: its width in m), root, W, SND, sound, colliders(), players(), flesh, dummies(), untouchable(nr), canBurn(), hurt(damage, by) }
import * as THREE from 'three';
import { flameMaterial } from '../look/fx.js';
import { FX } from '../look/surface.js';
import { AW } from './arms.js';

export const FIRE = {
  life: 7.5, fade: 1.8, spread: 1.0, patches: 13, max: 3,   // s, s, m, flames in a pool, pools at once
  standing: 24, after: 9, afterFor: 2.4,                    // health a second in it, and burning on for so many s
  part: 6.5, climb: 0.7, char: 4.5, dead: 2.8,              // s a body part burns, to the next part, till it is black, till it dies
};
const MAXQ = 340, MAXS = FIRE.patches * 6;
const DOWN = new THREE.Vector3(0, -1, 0), UP = new THREE.Vector3(0, 1, 0);
const smooth = THREE.MathUtils.smoothstep, clamp = THREE.MathUtils.clamp;
const rng = (seed) => { let q = (seed * 48271 + 11) % 2147483647 || 1; return () => (q = (q * 16807) % 2147483647) / 2147483647; };

export function createFire(G, X) {
  const at = new Float32Array(MAXQ * 4), kind = new Float32Array(MAXQ * 4);
  let n = 0;
  const geo = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
  geo.index = quad.index; geo.attributes.position = quad.attributes.position; geo.attributes.uv = quad.attributes.uv;
  geo.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aKind', new THREE.InstancedBufferAttribute(kind, 4).setUsage(THREE.DynamicDrawUsage));
  const mat = flameMaterial(), flames = new THREE.Mesh(geo, mat);
  flames.name = 'Fire'; flames.frustumCulled = false; flames.renderOrder = 5; flames.visible = false;
  // soot on the floor under it
  const sootTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 4, 64, 64, 62), r = rng(5);
    g.addColorStop(0, 'rgba(6,4,3,0.85)'); g.addColorStop(0.45, 'rgba(10,7,5,0.6)'); g.addColorStop(1, 'rgba(14,10,8,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    x.strokeStyle = 'rgba(5,3,2,0.35)';
    for (let i = 0; i < 40; i++) { const a = r() * 6.283, r0 = 14 + r() * 18, r1 = r0 + 8 + r() * 18; x.lineWidth = 1 + r() * 3; x.beginPath(); x.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0); x.lineTo(64 + Math.cos(a + 0.1) * r1, 64 + Math.sin(a + 0.1) * r1); x.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const soot = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: sootTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), MAXS);
  soot.frustumCulled = false; soot.renderOrder = 1; soot.count = 0;
  let sootN = 0;
  X.root.add(flames, soot);
  const crackle = Array.from({ length: FIRE.max }, () => { const a = new THREE.PositionalAudio(G.listener); a.setRefDistance(2); a.setRolloffFactor(1.2); a.setLoop(true); X.root.add(a); return a; });

  const pools = [];                                   // { by, t, p, patches: [{ x, y, z, s, d, k: [3] }], voice }
  const me = { on: false, left: 0, by: -1, acc: 0 };
  let strawT = 0, clock = 0, lamp = null;
  const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _o = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();

  function put(what, x, y, z, w, a = 0.5, b = 0.5, c = 0.5) {
    if (n >= MAXQ || w < 0.004) return;
    at[n * 4] = x; at[n * 4 + 1] = y; at[n * 4 + 2] = z; at[n * 4 + 3] = w;
    kind[n * 4] = what; kind[n * 4 + 1] = a; kind[n * 4 + 2] = b; kind[n * 4 + 3] = c;
    n++;
  }
  // a flame for this frame only (a burning rag, a burning arm): p: its foot, size: its width (m), seed: whose it is
  const frac = (v) => v - Math.floor(v);
  function flame(p, size, seed = 0) { put(0, p.x, p.y - size * 0.08, p.z, size, frac(seed * 0.377 + 0.1), frac(seed * 0.713 + 0.3), frac(seed * 0.191 + 0.7)); put(1, p.x, p.y + size * 0.7, p.z, size * 3.2, frac(seed * 0.5), 0.3); }

  // how far a line runs before the map is in the way
  function ray(o, d, max) {
    let best = max;
    for (const c of X.colliders()) {
      let t0 = 0, t1 = best, ok = true;
      for (const a of ['x', 'y', 'z']) {
        const dv = d[a];
        if (Math.abs(dv) < 1e-9) { if (o[a] < c.min[a] || o[a] > c.max[a]) { ok = false; break; } continue; }
        let u0 = (c.min[a] - o[a]) / dv, u1 = (c.max[a] - o[a]) / dv;
        if (u0 > u1) [u0, u1] = [u1, u0];
        t0 = Math.max(t0, u0); t1 = Math.min(t1, u1);
        if (t0 > t1) { ok = false; break; }
      }
      if (ok && t0 < best) best = t0;
    }
    return best;
  }
  // a bottle broke at p on a surface facing nrm: the same flames for everyone (the seed)
  function burst(p, nrm, seed, by) {
    const r = rng(seed), from = p.clone().addScaledVector(nrm, 0.08);
    if (nrm.y < 0.5) from.y -= Math.max(0, ray(from, DOWN, 6) - 0.15);   // on a wall or an ape: it runs down to what is below
    from.y += 0.18;
    const patches = [];
    for (let i = 0; i < FIRE.patches; i++) {
      const a = i * 2.4 + r() * 0.8, far = i ? FIRE.spread * Math.sqrt((i + 0.3) / FIRE.patches) * (0.85 + r() * 0.3) : 0, s = (i ? 0.2 : 0.36) + r() ** 2 * 0.24, k = [r(), r(), r()];
      _d.set(Math.cos(a), 0, Math.sin(a));
      if (far && ray(from, _d, far + 0.05) < far + 0.05) continue;   // a wall is in the way
      _o.copy(from).addScaledVector(_d, far);
      const drop = ray(_o, DOWN, 1.4);
      if (drop >= 1.4) continue;                                      // nothing under it
      patches.push({ x: _o.x, y: _o.y - drop, z: _o.z, s, d: far * 0.28, k });
    }
    if (!patches.length) return null;
    const c = patches[0], P = { by, t: 0, p: new THREE.Vector3(c.x, c.y, c.z), patches, voice: null };
    if (pools.length >= FIRE.max) put_out(pools.shift());
    pools.push(P);
    for (const q of patches) {
      soot.setMatrixAt(sootN % MAXS, _m.compose(_p.set(q.x, q.y + 0.003 + (sootN % 40) * 0.00003, q.z), _q.setFromAxisAngle(UP, q.k[0] * 6.283), _s.set(q.s * 2.5, 1, q.s * 2.5)));
      sootN++;
    }
    soot.count = Math.min(sootN, MAXS); soot.instanceMatrix.needsUpdate = true;
    X.W.spray(p, nrm, 0x7fae5a, 12, 3.4); X.W.spray(p, nrm, 0xffa040, 8, 2.2);   // glass and burning drops
    X.sound('glass', p, 1.3, 1, 4); X.sound('whoomp', P.p, 1.7, 1, 5);
    const v = crackle.find((x) => !x.isPlaying);
    if (v && G.listener.context.state === 'running') { P.voice = v; v.setBuffer(X.SND.burning); v.position.copy(P.p); v.updateMatrixWorld(); v.setVolume(0); v.play(); }
    return P;
  }
  function put_out(P) { if (P?.voice?.isPlaying) P.voice.stop(); }
  const big = (P, q) => smooth(P.t - q.d, 0, 0.32) * (1 - smooth(P.t + q.k[1] * 0.8, FIRE.life - FIRE.fade, FIRE.life));
  // the fire that reaches a spot (its foot between y0 and y1), or null
  function burningAt(x, y0, y1, z, r) {
    for (const P of pools) for (const q of P.patches) {
      const w = q.s * 0.5 * big(P, q);
      if (w > 0.05 && y0 < q.y + q.s && y1 > q.y - 0.05 && (q.x - x) ** 2 + (q.z - z) ** 2 < (w + r) ** 2) return P;
    }
    return null;
  }

  // the map's own fires: nobody lit them (by: -1). A flame is about half as wide again as high as its fire is wide
  const MAP_FIRE = { by: -1 };
  function mapFireAt(x, y0, y1, z, r) {
    for (const f of X.mapFires?.() ?? []) if (y0 < f.y + f.s * 1.3 && y1 > f.y - 0.06 && (f.x - x) ** 2 + (f.z - z) ** 2 < (f.s * 0.42 + r) ** 2) return MAP_FIRE;
    return null;
  }
  // a black mark on the floor under p, and out of the way of an explosion's fire (flight.js)
  function scorch(p, size) {
    const drop = ray(_o.copy(p).setY(p.y + 0.1), DOWN, 1.5);
    if (drop >= 1.5) return;
    soot.setMatrixAt(sootN % MAXS, _m.compose(_p.set(p.x, p.y + 0.1 - drop + 0.003 + (sootN % 40) * 0.00003, p.z), _q.setFromAxisAngle(UP, sootN * 2.4), _s.set(size * 2.5, 1, size * 2.5)));
    sootN++;
    soot.count = Math.min(sootN, MAXS); soot.instanceMatrix.needsUpdate = true;
  }
  // a flamethrower caught you: you go on burning for a moment
  function catchMe(by) { if (!X.canBurn()) return; if (!me.on) X.sound('light', G.camera.getWorldPosition(_p), 0.9, 0.8, 2); me.on = true; me.left = FIRE.afterFor; me.by = by; }

  function stepMe(dt) {
    if (!X.canBurn()) { me.on = false; me.left = 0; me.acc = 0; return; }
    G.camera.getWorldPosition(_p);
    const tall = G.playerForm?.height ?? G.settings.height, P = (pools.length ? burningAt(_p.x, _p.y - tall, _p.y, _p.z, 0.15) : null) ?? mapFireAt(_p.x, _p.y - tall, _p.y + 0.1, _p.z, 0.12)
      ?? G.hands.reduce((a, h) => a ?? (h.source && !G.LOST_ARMS[h.source.handedness === 'left' ? 'L' : 'R'] ? mapFireAt(h.pos.x, h.pos.y - 0.05, h.pos.y + 0.05, h.pos.z, 0.05) : null), null);   // (a hand in a fire bowl burns too)
    if (P) { if (!me.on) X.sound('light', _p, 0.9, 0.8, 2); me.on = true; me.left = FIRE.afterFor; me.by = P.by; me.acc += FIRE.standing * dt; }
    else if (me.on) { me.left -= dt; me.acc += FIRE.after * dt; if (me.left <= 0) { me.on = false; me.acc = 0; } }
    if (me.acc >= 4) { const k = Math.floor(me.acc); me.acc -= k; for (const h of G.hands) G.pulse(h, 0.5, 60); X.hurt(k, me.by); }
    if (!me.on) return;
    for (const h of G.hands) if (h.source) flame(_o.copy(h.pos).setY(h.pos.y + 0.03), 0.1, h.source.handedness === 'left' ? 3 : 4);
    G.camera.getWorldDirection(_d).setY(0).normalize();
    flame(_o.copy(_p).addScaledVector(_d, 0.24).setY(_p.y - 0.4), 0.2, 5);
  }
  const SIZE = { torso: 0.3, head: 0.26, upperarm: 0.19, forearm: 0.17, hand: 0.14 };
  let burning = false;
  function stepBodies(dt) {
    if (!X.flesh || (!pools.length && !burning && !X.flesh.lit && !X.mapFires?.().length)) return;
    burning = false;
    for (const b of X.flesh.bodies()) {
      let worst = 0, by = null;
      for (const p of b.pieces) {
        const e = p.node.matrixWorld.elements, x = e[12], y = e[13], z = e[14], P = (pools.length ? burningAt(x, y - 0.3, y + 0.05, z, 0.08) : null) ?? mapFireAt(x, y - 0.1, y + 0.05, z, 0.05);
        if (P) light(p, P.by);
        const f = p.fire;
        if (!f || f.left <= 0) continue;
        burning = true;
        f.t += dt; f.left -= dt;
        if (f.t > FIRE.climb && !f.spread) { f.spread = true; for (const o of X.flesh.joined(b, p)) if (!o.fire) light(o, f.by); }
        const k = Math.min(1, f.t / FIRE.char);
        if (k - (p.charred ?? 0) > 0.19 || (k === 1 && p.charred < 1)) X.flesh.char(p, k);
        const w = SIZE[p.kind] * smooth(f.t, 0, 0.5) * smooth(f.left, 0, 1.6);
        flame(_o.set(x, y - w * 0.25, z), w, b.ape.id * 7 + p.name.length * 3 + (p.side === 'L' ? 1 : 0));
        if (p.kind === 'torso' || p.kind === 'head') { worst = Math.max(worst, f.t); by = f.by; }
      }
      if (worst) X.flesh.suffer(b, worst, by, dt, FIRE.dead);
    }
  }
  function light(p, by) { if (!p.fire) p.fire = { t: 0, left: FIRE.part, by, spread: false }; else if ((p.charred ?? 0) < 1) { p.fire.left = Math.max(p.fire.left, FIRE.part * 0.6); p.fire.by = by; } }

  // the start of a frame; then everything that burns puts its flames in; then step() draws them up
  function begin() { n = 0; }
  function step(dt) {
    clock += dt;
    mat.uniforms.t.value = clock;
    for (let i = pools.length - 1; i >= 0; i--) {
      const P = pools[i];
      P.t += dt;
      if (P.t >= FIRE.life) { put_out(P); pools.splice(i, 1); continue; }
      const all = smooth(P.t, 0, 0.3) * (1 - smooth(P.t, FIRE.life - FIRE.fade, FIRE.life)), pop = 1 + 1.3 * Math.max(0, 1 - P.t * 3.5);
      P.patches.forEach((q, j) => {
        const w = q.s * big(P, q) * (P.t < 0.6 ? 1 + 0.5 * Math.sin(Math.PI * P.t / 0.6) : 1);
        put(0, q.x, q.y - 0.02, q.z, w, ...q.k);
        if (FX.value > 0) for (let i = 0; i < 3; i++) {   // little ones round it, so the floor burns from edge to edge
          const a = q.k[i] * 6.283 + i * 2.1, far = (0.1 + 0.09 * q.k[(i + 1) % 3]);
          put(0, q.x + Math.cos(a) * far, q.y - 0.015, q.z + Math.sin(a) * far, w * (0.34 + 0.3 * q.k[(i + 2) % 3]), frac(q.k[i] * 7.3), frac(q.k[i] * 3.7 + 0.3 * i), frac(q.k[i] * 5.1));
        }
        if (j < 7) put(2, q.x, q.y + 0.1, q.z, 0.4 * all, ...q.k);
      });
      put(4, P.p.x, P.p.y + 0.012, P.p.z, 4.4 * all * pop, P.patches[0].k[0], 0.2); put(1, P.p.x, P.p.y + 0.6, P.p.z, 1.9 * all * pop, P.patches[0].k[1], 0.6);
      if (P.voice) P.voice.setVolume(all);
    }
    stepMe(dt);
    stepBodies(dt);
    for (const nr of X.players()) {
      const p = G.NET.remote?.(nr);
      if (!p?.group.visible || !(p.aw & AW.burn) || X.untouchable(nr)) continue;
      const g = p.group.position, h = p.head.position;
      flame(_o.set(h.x + g.x, h.y + g.y - 0.02, h.z + g.z), 0.24, nr); flame(_o.set(h.x + g.x, h.y + g.y - 0.38, h.z + g.z), 0.32, nr + 40);
      for (const S of ['L', 'R']) if (p.hands?.[S]) flame(_o.copy(p.hands[S]).add(g), 0.14, nr + (S === 'L' ? 80 : 120));
    }
    strawT += dt;
    if (pools.length && strawT > 0.5) { strawT = 0; for (const y of X.dummies()) if (burningAt(y.x, 0, 0.9, y.z, 0.15)) y.hit(8); }
    flames.visible = n > 0;
    geo.instanceCount = n;
    if (n) for (const a of [geo.attributes.aAt, geo.attributes.aKind]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
    stepLamp();
  }
  // the nearest fire lights the place round it, if this map leaves a lamp unused
  function stepLamp() {
    let P = null, bestD = 14;
    G.camera.getWorldPosition(_p);
    for (const q of pools) { const d = q.p.distanceTo(_p); if (d < bestD) { bestD = d; P = q; } }
    if (!P) { if (lamp) { lamp.intensity = 0; lamp = null; } return; }
    lamp = G.spareLight?.() ?? null;
    if (!lamp) return;
    const all = smooth(P.t, 0, 0.25) * (1 - smooth(P.t, FIRE.life - FIRE.fade, FIRE.life));
    lamp.position.set(P.p.x + 0.05 * Math.sin(clock * 9), P.p.y + 0.55 + 0.05 * Math.sin(clock * 13), P.p.z + 0.05 * Math.cos(clock * 11));
    lamp.color.setHex(0xff7a2c); lamp.distance = 7; lamp.decay = 1.5;
    lamp.intensity = 7 * all * (0.86 + 0.09 * Math.sin(clock * 17) + 0.05 * Math.sin(clock * 31 + 1)) * (1 + 1.5 * Math.max(0, 1 - P.t * 4));
  }
  function clear() {
    for (const P of pools) put_out(P);
    pools.length = 0;
    Object.assign(me, { on: false, left: 0, acc: 0 });
    sootN = 0; soot.count = 0; n = 0; flames.visible = false; burning = false;
    if (lamp) { lamp.intensity = 0; lamp = null; }
  }
  return { pools, me, begin, put, flame, scorch, catchMe, burst, step, clear, light: (p, by) => { light(p, by); burning = true; }, burningAt, FIRE, mats: [mat, soot.material] };
}
