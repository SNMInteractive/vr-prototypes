// The Arena (Shady, Dec 21): a free for all for 2 to 20 apes.
//
// You arrive in the Arena's own lobby (lobby.js). With two apes there the vote opens: put a hand on one of the
// two pictures on the board. The map with the most votes is played (a tie or no votes: a coin toss). Five
// minutes, everyone against everyone, with the swords, axes, pistols and shotguns lying about the map
// (weapons.js); killed, you are back a few seconds later somewhere else. One minute in, a bone fruit grows at a
// random hidden spot: whoever holds it to their mouth becomes Bonegrin (baboon/hunt.js: grabbing, tearing,
// biting) for 45 seconds or until killed. Most points when the time is up wins, and it's back to the vote.
//
// Who decides what, online: the room's master client keeps the phase, the clock, the votes, the points and the
// fruit (message 'st'). Your own game decides what you hit, tells the ape you hit, and that ape's game takes
// the damage and says when it died. Joining late drops you into the running match (message 'full').
import * as THREE from 'three';
import { loadBaboonKit, BABOON_EYE_HEIGHT } from '../baboon/monster.js';
import { createHunt } from '../baboon/hunt.js';
import { createSounds } from '../baboon/sounds.js';
import { createHud } from '../baboon/hud.js';
import { COATS } from '../net/remote-apes.js';
import { buildArenaLobby } from './lobby.js';
import { buildPit } from './pit.js';
import { buildMeatworks } from './meatworks.js';
import { KINDS, SPEC, createWeapons, weaponSounds } from './weapons.js';

const URLQ = new URLSearchParams(location.search);
const NEED = URLQ.get('solo') === '1' ? 1 : 2;   // ?solo=1: a match starts with one ape, to look round and test
// s; fruit: into the match when the first one grows, and after each Bonegrin; bone: how long you are Bonegrin
const T = { vote: 20, voteDone: 5, match: 300, end: 10, fruit: 60, bone: 45, dead: 4, safe: 2, pad: 15, lie: 20, fruitLie: 45 };
const HP = { ape: 100, bone: 400, regenWait: 6, regen: 10, arm: 30, bleed: 14 };
const POINTS = { ape: 1, bone: 3 };
const HEADSHOT = 2, REACH = 0.32, MOUTH_R = 0.17, MAX_CORPSES = 5;
const FRUIT_ID = 9e6;   // the fruits' item ids start here (a dropped weapon: actor number * 1000 + a count)

const r2 = (v) => Math.round(v * 100) / 100;
const arr = (v) => [r2(v.x), r2(v.y), r2(v.z)];
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion();

export async function createArenaGame(G) {
  const kit = await loadBaboonKit('assets/baboon.glb', G.envMap);
  const root = new THREE.Group();
  root.name = 'Arena';
  root.visible = false;
  G.scene.add(root);
  const lobby = buildArenaLobby(root, [{ name: 'THE BONE PIT', picture: 'assets/arena/pit.jpg' }, { name: 'THE MEATWORKS', picture: 'assets/arena/meatworks.jpg' }]);
  const maps = [buildPit(root), buildMeatworks(root)];
  for (const m of maps) if (m.bakeSun) { m.bakeSun(G.renderer); m.loadModels.then(() => m.bakeSun(G.renderer)); }   // its shadows; again when the statues are in
  const areas = [lobby, ...maps];
  let area = lobby;
  G.makeMapButton(lobby.group, lobby.button.pos, lobby.button.yaw, 'LOBBY', 'LEAVE THE ARENA', 0xd8a040, () => G.setMap('lobby'), lobby.colliders);
  const term = { parent: lobby.group, colliders: lobby.colliders, pos: lobby.terminal.pos, yaw: lobby.terminal.yaw };
  if (G.NET.addTerminal) G.NET.addTerminal(term); else (G.NET.terminalQueue ??= []).push(term);   // (net.js may still be loading)

  const { SND, buf, sound } = createSounds(G);
  weaponSounds(buf, SND);
  const W = createWeapons(G);
  root.add(W.root);
  const { say, step: stepBanner, hide: hideHud, redOut } = createHud(G);

  // ---------- who is here ----------
  const roster = () => G.NET.roster?.() ?? null;
  const myNr = () => roster()?.me ?? 0;            // (0: offline)
  const players = () => roster()?.players ?? [0];
  const isMaster = () => { const r = roster(); return !r || r.master === r.me; };
  const send = (d, to) => G.NET.sendGame?.(d, to);
  const coatOf = (nr) => (nr === myNr() ? G.myColor : G.NET.remote?.(nr)?.color ?? COATS[(nr - 1) % COATS.length]);
  const label = (nr) => (nr === myNr() ? 'YOU' : `APE ${nr}`);
  const awOf = (nr) => G.NET.remote?.(nr)?.aw ?? 0;   // their hands and state, sent with their pose (poseCode)
  const untouchable = (nr) => (awOf(nr) & 192) !== 0;  // dead, or just back

  // ---------- the match, as the master has it ----------
  // votes: nr -> map; sc: nr -> [points, deaths]; bg: who is Bonegrin (-1: nobody), bgN counts them; fr: the
  // fruit out there { n, s: its spot }, frT: s until the next one; last: the last match's list
  const game = { ph: 'gather', t: 0, m: 0, votes: {}, sc: {}, bg: -1, bgN: 0, bgT: 0, fr: null, frN: 0, frT: T.fruit, last: null };
  // you
  const me = { hp: HP.ape, dead: false, deadT: 0, safeT: 0, hurtT: 99, by: -1, bgDone: 0, kills: 0 };
  let active = false, roomKey = null, syncT = 0, uid = 0, corpseN = 0, seenFruit = 0, lonelyFruitT = 0, lastWall = 0, uiT = 0;
  const fighting = () => active && game.ph === 'match' && area !== lobby;

  const hunt = createHunt(G, kit, {
    map: { groundAt: (x, z, y) => area.groundAt(x, z, y), inSafe: () => false, group: root },
    roster, myNr, coatOf, label, say, sound,
    monsterNr: () => (game.ph === 'match' && game.bg > 0 ? game.bg : 0),
    hunting: () => fighting() && game.bg === myNr() && !me.dead,
    isDead: untouchable,
    iAmDead: () => me.dead,
    hurt: () => { me.hp = Math.max(1, me.hp - HP.arm); me.hurtT = 0; me.by = game.bg; flashRed(0.5); },
    die: (by) => { if (!me.dead) fall(by, 'RIPPED YOU APART'); },
    onKilled: (nr, by) => { pruneCorpses(); if (isMaster()) score(by, nr); },
    onBecome: () => {},
  });
  hunt.prepare();   // (your monster waits hidden, its shaders built with the rest: turning into it doesn't freeze a frame)
  const { handSide } = hunt;

  // ---------- weapons lying about: on their pads, or dropped ----------
  const hands = { L: null, R: null };   // what you hold: { kind, ammo, mesh, plate, src, at, id, wait, ... }
  const items = new Map();              // dropped: id -> { id, kind, ammo, mesh, p, v, acc, t, rest }
  for (const A of areas) for (const p of A.pads) {
    p.mesh = W.make(p.kind);
    p.t = 0;                            // s until it is back (0: it's there)
    p.ph = (p.pos.x * 7 + p.pos.z * 3) % 6;
    p.mesh.position.copy(p.pos);
    if (p.still) p.mesh.rotation.set(0, SPEC[p.kind].melee ? Math.PI : 0, 0);
    A.group.add(p.mesh);
  }
  const HOVER = 0.42;
  const padAt = (p, out) => out.copy(p.pos).setY(p.pos.y + (p.still ? (SPEC[p.kind].melee ? 0.1 : 0.04) : HOVER));
  let clockT = 0;
  function stepPads(dt) {
    clockT += dt;
    for (const p of area.pads) {
      if (p.t > 0 && (p.t -= dt) <= 0) { p.t = 0; W.spray(padAt(p, _v), _v2.set(0, 1, 0), 0xffd070, 6, 1.4); }
      p.mesh.visible = p.t <= 0;
      if (!p.mesh.visible) continue;
      padAt(p, p.mesh.position);
      if (p.still) continue;
      p.mesh.position.y += Math.sin(clockT * 2 + p.ph) * 0.03;
      p.mesh.rotation.y = clockT * 0.9 + p.ph;
      p.mesh.rotation.z = SPEC[p.kind].melee ? 0.5 : 0;
    }
  }
  const resetPads = () => { for (const A of areas) for (const p of A.pads) p.t = 0; };
  function addItem(id, kind, ammo, p, v, yaw = 0) {
    removeItem(id);
    const it = { id, kind, ammo, mesh: W.make(kind), p: new THREE.Vector3().fromArray(p), v: new THREE.Vector3().fromArray(v), acc: 0, t: 0, rest: false };
    it.mesh.position.copy(it.p);
    it.mesh.rotation.set(kind === 'fruit' ? 0 : SPEC[kind].melee ? Math.PI / 2 - 0.02 : 0, yaw, kind === 'fruit' || SPEC[kind].melee ? 0 : Math.PI / 2, 'YXZ');   // lies flat
    root.add(it.mesh);
    items.set(id, it);
    return it;
  }
  function removeItem(id) { const it = items.get(id); if (it) { it.mesh.removeFromParent(); items.delete(id); } }
  const clearItems = () => { for (const id of [...items.keys()]) removeItem(id); };
  // Falls in fixed steps against the map's boxes, so it lands in the same place for everyone.
  const STEP = 1 / 90, LIE_R = 0.05;
  function stepItem(it, dt) {
    it.t += dt;
    if (it.rest) return;
    it.acc = Math.min(0.5, it.acc + dt);
    while (it.acc >= STEP && !it.rest) {
      it.acc -= STEP;
      it.v.y -= 9 * STEP;
      it.p.addScaledVector(it.v, STEP);
      for (const c of area.colliders) {
        const { min: a, max: b } = c, p = it.p, r = LIE_R;
        if (p.x < a.x - r || p.x > b.x + r || p.y < a.y - r || p.y > b.y + r || p.z < a.z - r || p.z > b.z + r) continue;
        const d = [p.x - a.x + r, b.x + r - p.x, p.y - a.y + r, b.y + r - p.y, p.z - a.z + r, b.z + r - p.z];   // out the nearest side
        let k = 0;
        for (let i = 1; i < 6; i++) if (d[i] < d[k]) k = i;
        const ax = 'xyz'[k >> 1], s = k & 1 ? 1 : -1;
        p[ax] += s * d[k];
        if (it.v[ax] * s < 0) it.v[ax] *= -0.25;
        if (k === 3) { it.v.x *= 0.9; it.v.z *= 0.9; if (it.v.lengthSq() < 0.05) it.rest = true; }
      }
      if (it.p.y < -3) { it.p.y = 0.1; it.rest = true; }
    }
    it.mesh.position.copy(it.p);
  }
  function stepItems(dt) {
    for (const it of [...items.values()]) {
      stepItem(it, dt);
      if (it.kind === 'fruit') { it.mesh.rotation.y += dt * 0.8; it.mesh.position.y = it.p.y + 0.06 + Math.sin(clockT * 2.4) * 0.015; } else if (it.t > (it.ammo === 0 ? 3 : T.lie)) removeItem(it.id);
    }
  }

  // ---------- in your hands ----------
  const _gq = new THREE.Quaternion();
  function hold(h, kind, ammo, src, id) {
    const S = handSide(h), mesh = W.make(kind), H = { kind, ammo, mesh, src, id, S, h, at: performance.now(), wait: 0, fired: true, tilt: 0.55, side: 0, kick: 0, swung: 0, clangT: 0, hits: new Map(), prev: null };
    if (!SPEC[kind].melee && kind !== 'fruit') {
      Object.assign(H, W.rayTilt(h));
      H.plate = W.makePlate();
      H.plate.position.set(0, 0.137, kind === 'pistol' ? 0.03 : 0.0);   // standing on the back of the gun, clear of your hand
      H.plate.rotation.x = -0.25;
      H.plate.userData.draw(ammo);
      mesh.add(H.plate);
    }
    h.grip.add(mesh);
    hands[S] = H;
    placeInHand(H);
    G.pulse(h, 0.6, 60);
    sound('pick', h.pos, 0.8, 1, 1.5);
    if (kind === 'fruit') say('THE BONE FRUIT', 'HOLD IT TO YOUR MOUTH TO EAT IT', 4, '#ff8a70');
    return H;
  }
  function placeInHand(H) {
    W.gripPos(H.kind, H.mesh.position);
    W.gripQuat(H.kind, H.mesh.quaternion, H.tilt + H.kick, H.side);
  }
  function takeAway(S) {   // out of your hand and gone
    const H = hands[S];
    if (!H) return null;
    H.mesh.removeFromParent();
    if (H.plate) { H.plate.material.map.dispose(); H.plate.material.dispose(); H.plate.geometry.dispose(); }
    hands[S] = null;
    return H;
  }
  function drop(S, vel) {
    const H = hands[S];
    if (!H) return;
    H.mesh.getWorldPosition(_v);
    _v2.copy(vel ?? _v2.set(0, 0, 0)).clampLength(0, 9);
    if (!clear(G.camera.getWorldPosition(_eye), _v)) _v.copy(_eye).setY(_eye.y - 0.2);   // never through a wall
    H.mesh.getWorldQuaternion(_q);
    const yaw = r2(new THREE.Euler().setFromQuaternion(_q, 'YXZ').y), id = H.id ?? myNr() * 1000 + (uid++ % 1000), p = arr(_v), v = arr(_v2);
    takeAway(S);
    addItem(id, H.kind, H.ammo, p, v, yaw);
    send({ k: 'dw', i: id, w: KINDS.indexOf(H.kind), n: H.ammo, p, v, y: yaw });
  }
  const dropBoth = () => { drop('L'); drop('R'); };
  const emptyHands = () => { takeAway('L'); takeAway('R'); };

  function onGrab(h) {
    if (!active) return false;
    if (me.dead) return true;
    if (hunt.on) return hunt.onGrab(h);
    if (hands[handSide(h)]) return true;
    let best = null, bestD = REACH;
    if (game.ph !== 'end') {
      area.pads.forEach((p, i) => { if (p.t <= 0) { const d = padAt(p, _v).distanceTo(h.pos); if (d < bestD) { bestD = d; best = { pad: p, i }; } } });
      for (const it of items.values()) { const d = it.p.distanceTo(h.pos); if (d < bestD) { bestD = d; best = { it }; } }
    }
    if (!best) return false;
    if (best.pad) {
      best.pad.t = best.pad.wait ?? T.pad;
      hold(h, best.pad.kind, SPEC[best.pad.kind].ammo ?? 0, `p${best.i}`);
      send({ k: 'take', a: areas.indexOf(area), p: best.i });
    } else {
      const { id, kind, ammo } = best.it;
      removeItem(id);
      hold(h, kind, ammo, `i${id}`, id);
      send({ k: 'take', i: id });
    }
    return true;
  }
  function onRelease(h, teleporting = false) {
    const S = handSide(h);
    if (hands[S]?.h === h) { if (!teleporting) drop(S, h.vel); return true; }
    return hunt.onRelease(h);
  }
  // somebody took something; two hands on it in the same moment: the lower number has it
  function onTake(d, from) {
    const src = d.i != null ? `i${d.i}` : `p${d.p}`;
    if (d.i == null && areas[d.a] !== area) return;
    for (const S of ['L', 'R']) if (hands[S]?.src === src && performance.now() - hands[S].at < 1200 && from < myNr()) { takeAway(S); say('TOO SLOW', `${label(from)} HAD IT FIRST`, 1.5); }
    if (d.i != null) removeItem(d.i);
    else if (area.pads[d.p]) area.pads[d.p].t = area.pads[d.p].wait ?? T.pad;
  }

  // ---------- rays and shapes ----------
  const _eye = new THREE.Vector3(), _dir = new THREE.Vector3(), _hitN = new THREE.Vector3();
  // the first wall along a ray: its distance (or max), the wall's side in _hitN
  function rayWorld(o, d, max) {
    let best = max;
    _hitN.set(0, 0, 0);
    for (const c of area.colliders) {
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
  const GR = hunt.GRAB, UP = new THREE.Vector3(0, 1, 0);
  const pool = Array.from({ length: 4 }, () => ({ part: '', a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0 })), shapeList = [];
  const _hd = new THREE.Vector3();
  function shapesOf(nr) {
    shapeList.length = 0;
    const p = G.NET.remote?.(nr);
    if (!p || !p.group.visible || untouchable(nr)) return shapeList;
    const big = nr === game.bg, gone = hunt.lost.get(nr) ?? {};
    _hd.copy(p.head.position).add(p.group.position);
    const put = (i, part, r) => { const s = pool[i]; s.part = part; s.r = r; shapeList.push(s); return s; };
    let s = put(0, 'head', big ? 0.24 : GR.head + 0.015); s.a.copy(_hd); s.b.copy(_hd); s.b.y -= 0.01;
    s = put(1, 'body', big ? 0.36 : GR.body.r + 0.01);
    s.a.copy(_hd).setY(_hd.y - (big ? 0.35 : GR.body.top)); s.b.copy(_hd).setY(_hd.y - (big ? BABOON_EYE_HEIGHT * 0.75 : GR.body.bottom - 0.08));
    const yaw = hunt.headYaw(p.head.quaternion) + Math.PI;
    for (const [i, S] of [[2, 'L'], [3, 'R']]) {
      if (gone[S] || !p.hands?.[S]) continue;
      s = put(i, S, big ? 0.11 : GR.hand);
      s.a.copy(p.hands[S]).add(p.group.position);
      s.b.set(GR.shoulder[0] * (S === 'L' ? -1 : 1), GR.shoulder[1], GR.shoulder[2]).applyAxisAngle(UP, yaw).multiplyScalar(big ? 2 : 1).add(_hd);
      s.b.sub(s.a); s.b.setLength(Math.min(s.b.length(), big ? 0.6 : GR.foreLen)).add(s.a);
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
  // the apes along a ray, up to `max` m: { nr, part, t } of the nearest, or null (dummies in the lobby: { dummy })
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
    if (area === lobby) for (const y of lobby.dummies) test(y.shapes, { dummy: y });
    else if (game.ph === 'match') for (const nr of players()) if (nr !== myNr()) test(shapesOf(nr), { nr });
    return best;
  }

  // ---------- shooting ----------
  const rng = (seed) => { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const _o = new THREE.Vector3(), _pd = new THREE.Vector3(), _rt = new THREE.Vector3(), _up = new THREE.Vector3(), _end = new THREE.Vector3();
  // the pellets of one shot fly the same on every screen (the seed); mine: they also hit
  function pellets(kind, o, d, seed, mine) {
    const sp = SPEC[kind], rnd = rng(seed), hits = new Map();
    _rt.crossVectors(d, UP); if (_rt.lengthSq() < 1e-4) _rt.set(1, 0, 0); _rt.normalize(); _up.crossVectors(_rt, d);
    for (let i = 0; i < sp.pellets; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * sp.spread;
      _pd.copy(d).addScaledVector(_rt, Math.cos(a) * r).addScaledVector(_up, Math.sin(a) * r).normalize();
      let t = rayWorld(o, _pd, sp.reach);
      const wall = t < sp.reach;
      const ape = mine ? rayApes(o, _pd, t) : null;
      if (ape) {
        t = ape.t;
        const far = THREE.MathUtils.clamp((t - sp.near) / Math.max(1, sp.reach - sp.near), 0, 1), dmg = sp.dmg * (1 - 0.8 * far) * (ape.part === 'head' ? HEADSHOT : ape.part === 'body' ? 1 : 0.7);
        const key = ape.dummy ?? ape.nr, was = hits.get(key) ?? { dmg: 0, part: ape.part, top: 0, at: new THREE.Vector3() };
        was.dmg += dmg;
        if (dmg >= was.top) { was.top = dmg; was.part = ape.part; was.at.copy(o).addScaledVector(_pd, t); }
        hits.set(key, was);
      }
      _end.copy(o).addScaledVector(_pd, t);
      if (i < 5) W.tracer(o, _end);
      if (wall && !ape && i % 2 === 0) W.spray(_end, _hitN, 0xffc070, 4);
    }
    return hits;
  }
  function fire(H) {
    const sp = SPEC[H.kind], h = H.h;
    H.wait = sp.wait;
    if (H.ammo <= 0) { sound('dry', h.pos, 0.7, 1, 1.5); G.pulse(h, 0.3, 30); H.wait = 0.2; if (!H.told) { H.told = true; say('EMPTY', 'DROP IT AND FIND ANOTHER ONE', 2, '#ffb040'); } return; }
    H.ammo--;
    H.plate.userData.draw(H.ammo);
    H.mesh.updateWorldMatrix(true, false);
    const d = new THREE.Vector3(0, 0, -1).transformDirection(H.mesh.matrixWorld), o = _o.set(0, 0.068, -sp.muzzle).applyMatrix4(H.mesh.matrixWorld);
    if (!clear(h.pos, o)) o.copy(h.pos);   // the barrel is poked into a wall: the shot stays on your side
    const seed = (Math.random() * 1e6) | 0, start = o.clone();
    const hits = pellets(H.kind, start, d, seed, true);
    shotFx(H.kind, start, d);
    H.kick = Math.min(0.9, H.kick + sp.kick);
    G.pulse(h, 1, H.kind === 'shotgun' ? 130 : 70);
    if (H.kind === 'shotgun') G.velocity.addScaledVector(d, -1.1);   // it shoves you back a little
    const out = [];
    for (const [key, x] of hits) {
      if (typeof key === 'object') { key.hit(x.dmg); W.spray(x.at, _v.copy(d).negate(), 0xc8a452, 8); mark(h, false); continue; }
      out.push([key, Math.round(x.dmg), x.part]);
      bleed(x.at, d, x.dmg);
      mark(h, x.part === 'head');
    }
    send({ k: 'sh', w: KINDS.indexOf(H.kind), a: arr(start), d: [d.x, d.y, d.z].map((v) => Math.round(v * 1e4) / 1e4), s: seed, ...(out.length ? { h: out } : {}) });
  }
  function shotFx(kind, o, d) {
    W.flash(o, d, kind === 'shotgun' ? 0.5 : 0.3);
    if (kind === 'pistol') W.shell(_v.copy(o).addScaledVector(d, -0.22), _v2.crossVectors(d, UP).normalize());
    sound(kind, o, kind === 'shotgun' ? 1.8 : 1.3, 1, kind === 'shotgun' ? 6 : 4.5);
  }
  function bleed(at, d, dmg) { G.emitBlood(at, _v2.copy(d).setY(d.y + 0.3).normalize(), Math.min(26, 5 + dmg * 0.25), 2.2, 1.1); }
  function mark(h, head) { sound('mark', h.pos, 0.7, head ? 1.45 : 1, 2); G.pulse(h, 0.6, 40); }   // you hit someone
  function onShot(d, from) {
    const kind = KINDS[d.w];
    if (!SPEC[kind]?.pellets) return;
    const o = new THREE.Vector3().fromArray(d.a), dir = new THREE.Vector3().fromArray(d.d).normalize();
    pellets(kind, o, dir, d.s, false);
    shotFx(kind, o, dir);
    for (const [v, dmg, part] of d.h ?? []) takeHit(v, from, dmg, part, kind, dir);
  }

  // ---------- swinging ----------
  const _ba = new THREE.Vector3(), _bb = new THREE.Vector3(), _ca = new THREE.Vector3(), _cb = new THREE.Vector3(), _rel = new THREE.Vector3(), _sw = new THREE.Vector3();
  function stepBlade(H, dt) {
    const sp = SPEC[H.kind], now = performance.now() / 1000;
    H.mesh.updateWorldMatrix(true, false);
    const x = H.kind === 'axe' ? 0.12 : 0.01;
    _ba.set(x, sp.blade[0], 0).applyMatrix4(H.mesh.matrixWorld);
    _bb.set(x, sp.blade[1], 0).applyMatrix4(H.mesh.matrixWorld);
    // how fast the outer blade moves against your own body: running into someone doesn't cut, swinging does
    _rel.lerpVectors(_ba, _bb, 0.7).sub(G.camera.getWorldPosition(_eye));
    if (!H.prev) { H.prev = { a: _ba.clone(), b: _bb.clone(), rel: _rel.clone(), sp: 0 }; return; }
    _sw.subVectors(_rel, H.prev.rel).divideScalar(Math.max(dt, 1e-3));
    const v = Math.min(12, _sw.length());
    H.prev.sp += (v - H.prev.sp) * Math.min(1, dt * 40);
    const speed = H.prev.sp;
    if (speed > sp.speed[0] * 1.6 && now - H.swung > 0.45) { H.swung = now; sound('swing', _bb, 0.5, H.kind === 'axe' ? 0.8 : 1.05, 1.5); }
    if (speed > sp.speed[0]) {
      const k = THREE.MathUtils.clamp((speed - sp.speed[0]) / (sp.speed[1] - sp.speed[0]), 0, 1), base = sp.dmg[0] + (sp.dmg[1] - sp.dmg[0]) * k;
      const strike = (shapes, key) => {   // the blade's path this frame against one ape
        let best = null;
        for (let i = 1; i <= 4; i++) {
          _ca.lerpVectors(H.prev.a, _ba, i / 4); _cb.lerpVectors(H.prev.b, _bb, i / 4);
          for (const s of shapes) { const d = segSeg(_ca, _cb, s.a, s.b) - s.r; if (d < 0.02 && (!best || (s.part === 'head' && best.part !== 'head'))) best = { part: s.part, at: _c1.clone() }; }
          if (best) break;
        }
        const cooling = best && now - (H.hits.get(key) ?? -9) < sp.cool;
        if (best) H.hits.set(key, now);      // (one swing, one cut: it has to come out of them before it cuts again)
        if (cooling) return null;
        if (best) { G.pulse(H.h, 0.9, 80); sound('cut', best.at, 1.1, 1, 2.5); }
        return best;
      };
      if (area === lobby) for (const y of lobby.dummies) { const b = strike(y.shapes, y); if (b) { y.hit(base * (b.part === 'head' ? 1.4 : 1)); W.spray(b.at, _v.copy(_sw).normalize(), 0xc8a452, 10); } }
      else if (game.ph === 'match') for (const nr of players()) {
        if (nr === myNr()) continue;
        const b = strike(shapesOf(nr), nr);
        if (!b || !clear(_eye, b.at)) continue;
        const dmg = Math.round(base * (b.part === 'head' ? 1.4 : b.part === 'body' ? 1 : 0.75)), dir = _sw.clone().normalize();
        bleed(b.at, dir, dmg);
        mark(H.h, b.part === 'head');
        send({ k: 'hit', v: nr, n: dmg, p: b.part, w: KINDS.indexOf(H.kind), d: arr(dir), a: arr(b.at) });
      }
      if (now - H.clangT > 0.35 && !clear(H.prev.b, _bb)) {   // the tip ran into a wall
        H.clangT = now;
        W.spray(H.prev.b, _hitN, 0xffe0a0, 7); sound('clang', _bb, 0.55, 1, 2); G.pulse(H.h, 0.7, 40);
      }
    }
    H.prev.a.copy(_ba); H.prev.b.copy(_bb); H.prev.rel.copy(_rel);
  }
  function onMelee(d, from) {
    const dir = new THREE.Vector3().fromArray(d.d), at = new THREE.Vector3().fromArray(d.a);
    bleed(at, dir, d.n);
    sound('cut', at, 1.1, 1, 2.5);
    if (KINDS[d.w] === 'bone') { G.playSound('crunch', at, d.s ? 1.3 : 0.6, d.s ? 0.85 : 1.1); me.stab = d; }
    takeHit(d.v, from, d.n, d.p, KINDS[d.w], dir);
  }

  // a broken bone in your hand went into an ape (gore/duel.js worked out where): it counts like any weapon's hit
  function stabPlayer(m, at, dir, h) {
    if (!clear(G.camera.getWorldPosition(_eye), at)) return;
    mark(h, !!m.s || m.p === 'head');
    send({ k: 'hit', v: m.v, n: m.v === game.bg ? Math.min(m.n, 70) : m.n, p: m.p, w: KINDS.indexOf('bone'), s: m.s, d: arr(dir), a: arr(at) });
  }

  function stepHands(dt) {
    for (const S of ['L', 'R']) {
      const H = hands[S];
      if (!H) continue;
      if (!H.h.source) { drop(S); continue; }
      H.wait -= dt;
      if (H.kick > 0) H.kick = Math.max(0, H.kick - dt * (0.4 + H.kick * 7));
      placeInHand(H);
      if (H.kind === 'fruit') { stepFruitInHand(H); continue; }
      if (SPEC[H.kind].melee) { stepBlade(H, dt); continue; }
      const v = H.h.source.gamepad?.buttons?.[0]?.value ?? 0;
      if (v < 0.35) H.fired = false;                       // (a pull a shot: no automatic fire)
      if (v > 0.55 && !H.fired && H.wait <= 0 && game.ph !== 'end') { H.fired = true; fire(H); }
    }
  }

  // ---------- being hit, dying, coming back ----------
  function flashRed(a) { redOut.visible = true; redOut.material.opacity = Math.max(redOut.material.opacity, a); }
  function takeHit(v, from, dmg, part, kind, dir) {
    if (v !== myNr() || !fighting() || me.dead || me.safeT > 0 || !(dmg > 0)) return;
    me.hp -= Math.min(dmg, 250);
    me.hurtT = 0;
    me.by = from;
    flashRed(Math.min(0.6, 0.2 + dmg / 150));
    for (const h of G.hands) G.pulse(h, Math.min(1, 0.4 + dmg / 80), 90);
    if (!G.HOOKS.carried) G.velocity.addScaledVector(dir, SPEC[kind].push * (hunt.on ? 0.4 : 1));
    if (me.hp <= 0) die(from, kind, part);
  }
  // you were killed by a weapon (or bled out): your body falls apart where it was hit, everyone hears of it
  function die(by, kind, part) {
    if (me.dead) return;
    const head = G.camera.getWorldPosition(new THREE.Vector3()), yaw = r2(hunt.headYaw(G.camera.getWorldQuaternion(_q)));
    const st = kind === 'bone' ? me.stab : null;   // stabbed: the body stays whole, with the wound in it
    const tear = st ? 'stab' : part === 'head' || part === 'L' || part === 'R' ? part : 'body', id = 500000 + myNr() * 1000 + (corpseN++ % 1000), p = arr(head);
    const lostArm = hunt.lost.get(myNr())?.[tear];
    hunt.makeCorpse(id, head, yaw, G.myColor, lostArm ? 'body' : tear, myNr(), st);
    pruneCorpses();
    send({ k: 'died', by, w: KINDS.indexOf(kind ?? ''), p: lostArm ? 'body' : tear, id, a: p, y: yaw, ...(st ? { st: { a: st.a, d: st.d, p: st.p, s: st.s } } : {}) });
    if (isMaster()) score(by, myNr());
    fall(by, st?.s ? `STABBED YOU ${G.duel.WHERE[st.s]}` : kind ? `KILLED YOU WITH ${kind === 'axe' ? 'AN' : 'A'} ${SPEC[kind].name}` : 'LEFT YOU TO BLEED OUT');
  }
  // the part of dying that is the same however it came
  function fall(by, how) {
    me.dead = true;
    me.deadT = 0;
    me.hp = 0;
    if (hunt.on) { me.bgDone = game.bgN; shapeShift(false); }
    hunt.dropMe(null);
    hunt.clearLost(myNr());
    dropBoth();
    G.setPlayerLook({ visible: false });
    G.HOOKS.stun = T.dead;                                  // you lie there: your hands don't push
    flashRed(0.85);
    for (const h of G.hands) G.pulse(h, 1, 350);
    say(by === myNr() || by < 0 ? 'YOU DIED' : label(by), by === myNr() || by < 0 ? '' : how, T.dead, '#ff4a30');
  }
  function onDied(d, from) {
    hunt.makeCorpse(d.id, _v.fromArray(d.a).clone(), d.y, coatOf(from), d.p, from, d.st);
    hunt.holds.delete(from);
    hunt.clearLost(from);
    pruneCorpses();
    if (isMaster()) score(d.by, from);
    if (d.by === myNr()) {
      me.kills++;
      say(`YOU KILLED ${label(from)}`, `+${from === game.bg ? POINTS.bone : POINTS.ape}`, 2, '#ffd070');
      sound('killmark', G.camera.getWorldPosition(_v), 0.9, 1, 3);
    }
  }
  function comeBack() {
    me.dead = false;
    me.hp = HP.ape;
    me.safeT = T.safe;
    me.hurtT = 99;
    G.HOOKS.stun = 0;
    redOut.visible = false;
    G.setPlayerLook({ visible: true });
    goSpawn();
  }
  function stepMe(dt) {
    me.safeT = Math.max(0, me.safeT - dt);
    if (redOut.visible) { redOut.material.opacity -= dt * (me.dead ? 0.3 : 0.9); if (redOut.material.opacity <= 0) { redOut.material.opacity = 0; redOut.visible = false; } }
    if (me.dead) { me.deadT += dt; if (me.deadT > T.dead) comeBack(); return; }
    me.hurtT += dt;
    if (fighting() && !hunt.on && G.LOST_ARMS.L && G.LOST_ARMS.R && !G.HOOKS.carried) {   // no arms left: you can't move, so you bleed out
      me.hp -= HP.bleed * dt;
      if (me.hp <= 0) { die(me.by, null, 'body'); return; }
    } else if (me.hurtT > HP.regenWait) me.hp = Math.min(hunt.on ? HP.bone : HP.ape, Math.max(me.hp, 0) + HP.regen * dt);
    if (G.renderer.xr.isPresenting && G.camera.getWorldPosition(_v).y < -4) goSpawn();   // fell out of the world
  }
  // the newest few bodies stay (each is a dozen skinned parts), the older ones go
  function pruneCorpses() {
    const ids = [];
    for (const b of G.bodies) if (b.ape && !ids.includes(b.ape.id)) ids.push(b.ape.id);
    while (ids.length > MAX_CORPSES) {
      const id = ids.shift();
      for (const b of G.bodies.slice()) if (b.ape?.id === id && !b.primary && !b.netHeld && b !== hunt.mouthHead?.b) { G.disposeApe(b); G.removeBody(b); }
    }
  }

  // ---------- places ----------
  const yawTo = (p) => Math.atan2(p.x, p.z);   // facing the middle of the map
  function goSpawn(first = false) {
    if (area === lobby) {
      const n = myNr();
      G.teleport(_v.copy(lobby.spawns[0]).add(_v2.set(((n * 7) % 9 - 4) * 0.42, 0, ((n * 4) % 5 - 2) * 0.42)), lobby.spawnYaw);
      return;
    }
    let p = area.spawns[0];
    if (first) p = area.spawns[(Math.max(0, players().slice().sort((a, b) => a - b).indexOf(myNr())) * 7 + game.m * 3) % area.spawns.length];   // everyone their own
    else {   // far from everyone, with a little luck in it
      let bestD = -1;
      for (const s of area.spawns) {
        let d = 30;
        for (const nr of players()) { const o = nr !== myNr() && G.NET.remote?.(nr); if (o && o.group.visible) d = Math.min(d, Math.hypot(o.head.position.x - s.x, o.head.position.z - s.z)); }
        d *= 0.75 + Math.random() * 0.25;
        if (d > bestD) { bestD = d; p = s; }
      }
    }
    G.teleport(p, yawTo(p));
  }
  function goTo(a) {
    emptyHands();
    clearItems();
    resetPads();
    hunt.dropAll();
    hunt.clearLost();
    G.clearBodies();
    if (hunt.on) shapeShift(false);
    area = a;
    for (const x of areas) x.group.visible = x === a;
    G.setArea({ colliders: a.colliders, spawn: a.spawns[0], spawnYaw: a.spawnYaw ?? 0, env: a.env, lights: a.lights });
    Object.assign(me, { hp: HP.ape, dead: false, safeT: T.safe + 1, hurtT: 99, by: -1 });
    G.HOOKS.stun = 0;
    redOut.visible = false;
    G.setPlayerLook({ visible: true });
    goSpawn(true);
  }

  // ---------- Bonegrin and the fruit ----------
  function shapeShift(on) {   // your eyes stay where they are when your size changes
    G.camera.getWorldPosition(_eye);
    if (on) emptyHands();
    hunt.become(on);
    G.rig.updateMatrixWorld(true);
    G.camera.getWorldPosition(_v);
    G.rig.position.x += _eye.x - _v.x; G.rig.position.z += _eye.z - _v.z;
    G.rig.updateMatrixWorld(true);
    for (const h of G.hands) { h.anchor = null; h.lastW = null; }
  }
  const _mth = new THREE.Vector3();
  function stepFruitInHand(H) {
    G.camera.getWorldQuaternion(_q);
    _mth.set(0, -0.1, -0.08).applyQuaternion(_q).add(G.camera.getWorldPosition(_eye));
    if (H.mesh.getWorldPosition(_v).distanceTo(_mth) > MOUTH_R || !fighting() || me.dead) return;
    takeAway(H.S);
    sound('eat', _mth, 1.4, 1, 3);
    G.emitBlood(_mth, _v2.set(0, 0.4, 0), 14, 1.4, 1);
    G.pulse(H.h, 1, 200);
    send({ k: 'eat', n: game.frN, a: arr(_mth) });
    if (isMaster()) eaten(myNr());
  }
  function eaten(nr) {   // (master)
    if (game.ph !== 'match' || game.bg >= 0 || !game.fr) return;
    Object.assign(game, { bg: nr, bgN: game.bgN + 1, bgT: T.bone, fr: null });
    applyBone(-1);
    broadcast();
  }
  function endBone() { const was = game.bg; Object.assign(game, { bg: -1, frT: T.fruit }); applyBone(was); broadcast(); }
  // what changes when someone turns into Bonegrin, or back
  function applyBone(was) {
    const mine = game.bg === myNr() && !me.dead && me.bgDone !== game.bgN;
    if (mine && !hunt.on) {
      shapeShift(true);
      me.hp = HP.bone;
      hunt.clearLost(myNr());
      say('YOU ARE BONEGRIN', 'GRAB THE APES AND RIP THEM APART', 4);
      sound('roar', G.camera.getWorldPosition(_v), 2.2, 1);
    } else if (!mine && hunt.on) {
      shapeShift(false);
      Object.assign(me, { hp: HP.ape, safeT: T.safe });
      say('THE FRUIT WORE OFF', 'YOU ARE AN APE AGAIN. FIND A WEAPON', 3, '#ffd070');
    }
    if (was === game.bg) return;
    if (game.bg < 0) hunt.dropAll();
    if (game.bg >= 0 && game.bg !== myNr() && game.ph === 'match') {
      say(`${label(game.bg)} IS BONEGRIN`, `RUN, OR KILL IT FOR ${POINTS.bone} POINTS`, 4);
      const p = G.NET.remote?.(game.bg);
      sound('roar', p ? _v.copy(p.head.position) : G.camera.getWorldPosition(_v), 2.4, 1, 8);
    }
  }
  function applyFruit() {   // a new fruit has grown (the message names its spot)
    if (!game.fr || game.fr.n === seenFruit) { if (!game.fr) for (const it of [...items.values()]) if (it.kind === 'fruit') removeItem(it.id); return; }
    seenFruit = game.fr.n;
    for (const it of [...items.values()]) if (it.kind === 'fruit') removeItem(it.id);
    const s = area.fruit[game.fr.s % Math.max(1, area.fruit.length)];
    if (!s) return;
    addItem(FRUIT_ID + game.fr.n, 'fruit', 0, [s.x, s.y + 0.1, s.z], [0, 0, 0]);
    say('A BONE FRUIT HAS GROWN', 'FIND IT AND EAT IT TO BECOME BONEGRIN', 5, '#ff8a70');
    sound('ripe', s, 2.2, 1, 14);   // (it rings from where it grew: listen)
  }
  const someoneHasFruit = () => hands.L?.kind === 'fruit' || hands.R?.kind === 'fruit' || players().some((nr) => { const a = awOf(nr); return nr !== myNr() && ((a & 7) === 5 || ((a >> 3) & 7) === 5); });

  // ---------- the rules, on the master ----------
  const stateMsg = () => ({ k: 'st', ph: game.ph, t: r2(game.t), m: game.m, vo: game.votes, sc: game.sc, b: game.bg, bn: game.bgN, bt: r2(game.bgT), fr: game.fr, l: game.last });
  function broadcast(to) { if (isMaster()) { syncT = 0; send(stateMsg(), to); } }
  function setPhase(ph, t, extra = {}) {
    const was = game.ph;
    Object.assign(game, { ph, t }, extra);
    onPhase(was);
    broadcast();
  }
  function score(by, victim) {
    if (game.ph !== 'match') return;
    const row = (nr) => (game.sc[nr] ??= [0, 0]);
    row(victim)[1]++;
    if (by !== victim && by >= 0 && players().includes(by)) row(by)[0] += victim === game.bg ? POINTS.bone : POINTS.ape;
    if (victim === game.bg) endBone(); else broadcast();
  }
  const ranking = () => players().map((nr) => ({ nr, pts: game.sc[nr]?.[0] ?? 0, deaths: game.sc[nr]?.[1] ?? 0 })).sort((a, b) => b.pts - a.pts || a.deaths - b.deaths || a.nr - b.nr);
  function stepRules(dt) {
    game.t = Math.max(0, game.t - dt);
    if (game.bg >= 0) game.bgT = Math.max(0, game.bgT - dt);
    if (!isMaster()) return;
    const ps = players(), n = ps.length;
    syncT += dt;
    if (syncT > 3) broadcast();
    if (n < NEED) { if (game.ph !== 'gather') setPhase('gather', 0, { votes: {}, bg: -1, fr: null }); return; }
    if (game.ph === 'gather') setPhase('vote', T.vote, { votes: {} });
    else if (game.ph === 'vote') {
      if (game.t > T.voteDone && ps.every((nr) => game.votes[nr] != null)) { game.t = T.voteDone; broadcast(); }
      if (game.t <= 0) {
        const c = [0, 0];
        for (const nr of ps) if (game.votes[nr] != null) c[game.votes[nr]]++;
        setPhase('match', T.match, { m: c[0] === c[1] ? (Math.random() * 2) | 0 : c[0] > c[1] ? 0 : 1, votes: {}, sc: Object.fromEntries(ps.map((nr) => [nr, [0, 0]])), bg: -1, fr: null, frT: T.fruit });
      }
    } else if (game.ph === 'match') {
      if (game.bg >= 0) { if (game.bgT <= 0 || !ps.includes(game.bg)) endBone(); }
      else if (!game.fr) {
        game.frT -= dt;
        if (game.frT <= 0 && area.fruit.length) { lonelyFruitT = 0; game.frN++; game.fr = { n: game.frN, s: (Math.random() * area.fruit.length) | 0 }; applyFruit(); broadcast(); }
      } else {   // lost (its holder left), or dropped somewhere and forgotten: a new one grows
        const it = items.get(FRUIT_ID + game.fr.n), stale = it ? it.t > T.fruitLie && it.moved : !someoneHasFruit();
        lonelyFruitT = stale ? lonelyFruitT + dt : 0;
        if (lonelyFruitT > 4) { lonelyFruitT = 0; game.fr = null; game.frT = 3; applyFruit(); broadcast(); }
      }
      if (game.t <= 0) setPhase('end', T.end, { last: ranking().map((p) => [p.nr, p.pts, p.deaths, coatOf(p.nr)]), bg: -1, fr: null });
    } else if (game.ph === 'end' && game.t <= 0) setPhase('vote', T.vote, { votes: {} });
  }
  // what changes for you with the phase
  let warned = 0;
  function onPhase(was) {
    uiT = 0;
    if (game.ph === 'match') {
      if (was === 'match' && area === maps[game.m]) return;
      warned = 0;
      me.kills = 0; me.bgDone = 0; seenFruit = 0;
      goTo(maps[game.m]);
      say(maps[game.m].name, 'GRAB A WEAPON. EVERY APE FOR ITSELF', 4, '#ffd070');
      sound('horn', G.camera.getWorldPosition(_v), 1.2, 1, 6);
    } else if (game.ph === 'end') {
      if (area === lobby) return;
      if (hunt.on) shapeShift(false);
      if (me.dead) comeBack();
      emptyHands();
      clearItems();
      hunt.dropAll();
      const top = game.last?.[0], tie = game.last?.[1]?.[1] === top?.[1] && game.last?.[1]?.[2] === top?.[2], mine = (game.last ?? []).findIndex((x) => x[0] === myNr());
      say(!top || !top[1] || tie ? 'NOBODY WINS' : top[0] === myNr() ? 'YOU WIN' : `${label(top[0])} WINS`, mine >= 0 ? `YOU: ${game.last[mine][1]} POINTS, PLACE ${mine + 1} OF ${game.last.length}` : '', 7, top?.[0] === myNr() ? '#80ff90' : '#ffd070');
      sound('horn', G.camera.getWorldPosition(_v), 1.2, 0.8, 6);
    } else {
      if (area !== lobby) goTo(lobby);
      if (game.ph === 'vote' && was !== 'vote') { say('VOTE FOR A MAP', 'PUT A HAND ON ONE OF THE TWO PICTURES', 4, '#ffd070'); sound('blip', G.camera.getWorldPosition(_v), 1); }
    }
  }

  // ---------- the vote ----------
  function vote(m) {
    if (game.ph !== 'vote' || area !== lobby || game.votes[myNr()] === m) return;
    game.votes[myNr()] = m;
    uiT = 0;
    sound('blip', lobby.panels[m].pic.getWorldPosition(_v), 1.2, m ? 1.15 : 1);
    if (isMaster()) broadcast(); else send({ k: 'vote', m });
  }
  const _tip = new THREE.Vector3();
  function stepVote() {
    if (area !== lobby || !G.renderer.xr.isPresenting) return;
    for (const h of G.hands) {
      if (!h.source) continue;
      const m = lobby.touched(h, G.indexTip(h, _tip) ?? null);
      if (m >= 0) { G.pulse(h, 0.6, 50); vote(m); }
    }
  }
  const caster = new THREE.Raycaster();
  G.renderer.domElement.addEventListener('click', (e) => {   // on the desktop page: click a picture
    if (!active || area !== lobby || G.renderer.xr.isPresenting) return;
    caster.setFromCamera(new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1), G.camera);
    const hit = caster.intersectObjects(lobby.panels.map((p) => p.pic))[0];
    if (hit) vote(lobby.panels.findIndex((p) => p.pic === hit.object));
  });
  function drawBoards() {
    const ps = players(), votes = [[], []], s = Math.ceil(game.t);
    for (const nr of ps) if (votes[game.votes[nr]]) votes[game.votes[nr]].push(coatOf(nr));
    const more = NEED - ps.length;
    lobby.drawVote(game.ph === 'vote' ? { title: 'VOTE FOR A MAP', sub: `THE MATCH STARTS IN ${s}`, votes, mine: game.votes[myNr()] ?? -1 }
      : game.ph === 'gather' ? { title: 'WAITING FOR APES', sub: more === 1 ? 'ONE MORE APE AND THE VOTE STARTS' : 'THE VOTE STARTS SOON', votes, mine: -1 }
        : { title: 'A MATCH IS ENDING', sub: `THE NEXT VOTE IS IN ${s}`, votes, mine: -1 });
    if (game.last) lobby.drawScores('LAST MATCH', game.last.map(([nr, pts, deaths, color]) => ({ name: label(nr), color, me: nr === myNr(), pts, deaths })));
    else lobby.drawScores(`${ps.length} OF 20 APES HERE`, ps.map((nr) => ({ name: label(nr), color: coatOf(nr), me: nr === myNr() })));
  }

  // ---------- health, points and time on your left wrist ----------
  const pc = document.createElement('canvas');
  pc.width = 256; pc.height = 128;
  const ptex = new THREE.CanvasTexture(pc);
  ptex.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.085), new THREE.MeshBasicMaterial({ map: ptex, toneMapped: false }));
  const onWrist = G.playerApe?.hud;   // on the fur of the back of the wrist (grip space: face out along -x, read along the forearm)
  panel.position.set(onWrist ? onWrist.surface_x - 0.012 : -0.075, onWrist?.y ?? 0.16, 0);
  panel.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0)));
  panel.visible = false;
  const panelX = panel.position.x;
  let panelKey = '';
  function stepPanel() {
    const h = G.hands.find((x) => x.source && x.handedness === 'left');
    panel.visible = !!h && area !== lobby && !me.dead && !G.LOST_ARMS.L;
    if (!panel.visible) return;
    if (panel.parent !== h.grip) h.grip.add(panel);
    panel.position.x = hunt.on ? -0.14 : panelX;   // (Bonegrin's arm is thicker)
    const list = ranking(), at = list.findIndex((p) => p.nr === myNr()), max = hunt.on ? HP.bone : HP.ape, hp = Math.max(0, Math.ceil(me.hp)), s = Math.ceil(game.t);
    const key = `${hp}|${max}|${list[at]?.pts}|${at}|${list.length}|${s}|${hunt.on ? Math.ceil(game.bgT) : ''}`;
    if (key === panelKey) return;
    panelKey = key;
    const x = pc.getContext('2d'), k = hp / max;
    x.fillStyle = '#140a08'; x.fillRect(0, 0, 256, 128);
    x.strokeStyle = '#c8922a'; x.lineWidth = 6; x.strokeRect(3, 3, 250, 122);
    x.fillStyle = '#3a1410'; x.fillRect(16, 16, 224, 34);
    x.fillStyle = k > 0.5 ? '#58c850' : k > 0.25 ? '#e8a030' : '#e83020'; x.fillRect(16, 16, 224 * k, 34);
    x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillStyle = '#fff'; x.font = 'bold 28px monospace'; x.fillText(String(hp), 128, 34);
    x.font = 'bold 30px monospace'; x.textAlign = 'left'; x.fillStyle = '#ffd77a'; x.fillText(`${list[at]?.pts ?? 0} PTS`, 16, 76);
    x.textAlign = 'right'; x.fillStyle = s <= 30 ? '#ff6a4a' : '#f2e2b0'; x.fillText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, 240, 76);
    x.textAlign = 'left'; x.fillStyle = '#c8a878'; x.font = 'bold 22px monospace'; x.fillText(hunt.on ? `BONEGRIN FOR ${Math.ceil(game.bgT)} S` : `PLACE ${at + 1} OF ${list.length}`, 16, 107);
    ptex.needsUpdate = true;
  }

  // ---------- the others' weapons, in their hands as they are this frame ----------
  const theirs = new Map();   // nr -> { L, R }: { kind, mesh }
  const looked = new Set();
  const _gp = new THREE.Vector3();
  function stepOthers() {
    const ps = players();
    for (const [nr, t] of theirs) if (!ps.includes(nr)) { t.L?.mesh.removeFromParent(); t.R?.mesh.removeFromParent(); theirs.delete(nr); }
    for (const nr of ps) {
      if (nr === myNr()) continue;
      const p = G.NET.remote?.(nr);
      if (!p) continue;
      const aw = p.aw | 0, dead = !!(aw & 64), bone = game.bg === nr && game.ph === 'match';
      G.NET.setRemoteLook?.(nr, dead || bone ? { hidden: true } : {});
      looked.add(nr);
      const t = theirs.get(nr) ?? {};
      theirs.set(nr, t);
      for (const S of ['L', 'R']) {
        const kind = p.hands && p.handQ && p.group.visible && !dead && !bone ? KINDS[S === 'L' ? aw & 7 : (aw >> 3) & 7] : '';
        if ((t[S]?.kind ?? '') !== (kind || '')) { t[S]?.mesh.removeFromParent(); t[S] = null; if (kind) { t[S] = { kind, mesh: W.make(kind) }; root.add(t[S].mesh); } }
        if (!t[S]) continue;
        const m = t[S].mesh;
        m.position.copy(W.gripPos(kind, _gp)).applyQuaternion(p.handQ[S]).add(p.hands[S]).add(p.group.position);
        m.quaternion.copy(p.handQ[S]).multiply(W.gripQuat(kind, _gq));
      }
    }
  }
  // sent with your pose (net.js): left hand + 8 * right hand + 64 dead + 128 can't be hit yet
  G.arenaPose = () => (active ? KINDS.indexOf(hands.L?.kind ?? '') + 8 * KINDS.indexOf(hands.R?.kind ?? '') + (me.dead ? 64 : 0) + (me.safeT > 0 && area !== lobby ? 128 : 0) : 0);

  // ---------- messages ----------
  function onMessage(d, from) {
    if (!active || !d) return;
    const r = roster(), fromMaster = !r || from === r.master;
    if (d.k === 'st' || d.k === 'full') {
      if (!fromMaster || isMaster()) return;
      const was = game.ph, wasBg = game.bg;
      Object.assign(game, { ph: d.ph, t: d.t, m: d.m ? 1 : 0, votes: d.vo ?? {}, sc: d.sc ?? {}, bg: d.b, bgN: d.bn, bgT: d.bt, fr: d.fr, last: d.l });
      if (d.fr) game.frN = d.fr.n;
      if (was !== d.ph || (d.ph === 'match' && area !== maps[game.m])) onPhase(was);
      if (d.k === 'full' && area !== lobby) {   // you came in during a match: what lies where
        seenFruit = game.fr?.n ?? 0;
        (d.pads ?? []).forEach(([i, t]) => { if (area.pads[i]) area.pads[i].t = t; });
        for (const [id, w, n, p] of d.items ?? []) if (SPEC[KINDS[w]]) addItem(id, KINDS[w], n, p, [0, 0, 0]);
      } else applyFruit();
      applyBone(wasBg);
    } else if (d.k === 'hi') {
      if (!isMaster()) return;
      const m = stateMsg();
      if (area !== lobby) Object.assign(m, { k: 'full', pads: area.pads.map((p, i) => [i, r2(p.t)]).filter((x) => x[1] > 0), items: [...items.values()].map((it) => [it.id, KINDS.indexOf(it.kind), it.ammo, arr(it.p)]) });
      send(m, [from]);
    } else if (d.k === 'vote') {
      if (isMaster() && game.ph === 'vote' && (d.m === 0 || d.m === 1)) { game.votes[from] = d.m; uiT = 0; broadcast(); }
    } else if (d.k === 'take') onTake(d, from);
    else if (d.k === 'dw') { if (SPEC[KINDS[d.w]] && (area !== lobby || KINDS[d.w] !== 'fruit')) { addItem(d.i, KINDS[d.w], d.n, d.p, d.v, d.y).moved = true; } }
    else if (d.k === 'sh') onShot(d, from);
    else if (d.k === 'hit') onMelee(d, from);
    else if (d.k === 'died') { if (area !== lobby) onDied(d, from); }
    else if (d.k === 'eat') { sound('eat', _v.fromArray(d.a), 1.4, 1, 3); if (isMaster() && game.fr?.n === d.n) eaten(from); }
    else if (area !== lobby && from === game.bg) hunt.onMessage(d, from);   // only Bonegrin picks apes up and tears them
  }

  // ---------- enter, leave, every frame ----------
  function fresh() {   // a new room (or none): from the beginning, in the Arena's lobby
    Object.assign(game, { ph: 'gather', t: 0, votes: {}, sc: {}, bg: -1, bgN: 0, bgT: 0, fr: null, frN: 0, frT: T.fruit, last: null });
    me.bgDone = 0; seenFruit = 0; uiT = 0;
    goTo(lobby);
  }
  function enter() {
    active = true;
    root.visible = true;
    lastWall = 0;
    roomKey = null;
    fresh();
    say('THE ARENA', 'EVERY APE FOR ITSELF', 4, '#ffd070');
  }
  function leave() {
    if (hunt.on) shapeShift(false);
    emptyHands();
    clearItems();
    hunt.dropAll();
    hunt.clearLost();
    hunt.hideRemotes();
    active = false;
    root.visible = false;
    panel.visible = false;
    me.dead = false;
    G.HOOKS.stun = 0;
    G.setPlayerLook({ visible: true });
    for (const nr of looked) G.NET.setRemoteLook?.(nr, {});
    looked.clear();
    for (const t of theirs.values()) { t.L?.mesh.removeFromParent(); t.R?.mesh.removeFromParent(); }
    theirs.clear();
    hideHud();
  }
  // The clocks run on wall time (as in baboon/game.js), so a slow client stays in step with the master.
  function step(frameDt) {
    if (!active) return;
    const wall = performance.now() / 1000, dt = lastWall ? Math.min(1, wall - lastWall) : frameDt;
    lastWall = wall;
    const r = roster(), key = r ? `${G.NET.state?.room}:${r.me}` : '';
    if (key !== roomKey) {
      if (roomKey !== null) fresh();
      roomKey = key;
      if (r && !isMaster()) send({ k: 'hi' }, [r.master]);
    }
    stepRules(dt);
    if (game.ph === 'match' && game.t < 30 && warned < 1) { warned = 1; say('30 SECONDS LEFT', '', 2, '#ffd070'); }
    stepVote();
    stepPads(dt);
    stepItems(dt);
    stepHands(frameDt);
    stepMe(dt);
    hunt.stepMine(frameDt);
    hunt.stepRemotes(frameDt);
    hunt.stepStumps(frameDt);
    stepPanel();
    W.step(frameDt);
    stepBanner(dt);
    area.step(frameDt, G.camera.getWorldPosition(_eye));
    uiT -= dt;
    if (uiT <= 0 && area === lobby) { uiT = 0.25; drawBoards(); }
  }
  function afterNet(dt) {   // the other apes have their poses for this frame
    if (!active) return;
    hunt.carryMe(dt);
    hunt.placeHeld(dt);
    stepOthers();
  }

  const GRIPS = { fruit: { index: 0.45, big: 0.5, thumb: 0.4 }, melee: { index: 0.9, big: 0.95, thumb: 0.9 }, gun: { index: 0.38, big: 0.9, thumb: 0.85 } };
  return {
    root, areas, enter, leave, step, afterNet, onMessage, onGrab, onRelease,
    canRip: () => !active || hunt.on,
    // stabbing with a bone (gore/duel.js): only in a match, not as Bonegrin, and he is bigger to hit
    stabbing: { hit: stabPlayer, on: () => fighting() && !me.dead && !hunt.on, safe: untouchable, big: (nr) => nr === game.bg },
    noRespawn: () => active && area !== lobby,   // (the left stick would be a way out of every fight)
    handGrip: (h) => { const H = hands[h.source ? handSide(h) : 'L']; return H?.h === h ? (H.kind === 'fruit' ? GRIPS.fruit : SPEC[H.kind].melee ? GRIPS.melee : GRIPS.gun) : null; },
    torchHand: () => (hands.R && !hands.L ? G.hands.find((h) => h.handedness === 'left') ?? null : null),
    mats: W.mats,
    get iAmBaboon() { return hunt.on; },
    debug: { game, me, hands, items, hunt, T, HP, SND, W, theirs, lobby, maps, vote, setPhase, takeHit, fire, drop, hold, shapesOf, rayWorld, rayApes, goTo, eaten, get area() { return area; } },
  };
}
