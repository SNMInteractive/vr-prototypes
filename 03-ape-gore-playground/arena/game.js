// The Arena (Shady, Dec 21): a free for all for 2 to 20 apes.
//
// You arrive in the Arena's own lobby (lobby.js). With two apes there the vote opens: put a hand on one of the
// two pictures on the board. The map with the most votes is played (a tie or no votes: a coin toss). Five
// minutes, everyone against everyone, with the swords, katanas, axes, daggers, pistols, shotguns and molotovs lying about the
// map (weapons/); killed, you are back a few seconds later somewhere else. One minute in, a bone fruit grows at a
// random hidden spot: whoever holds it to their mouth becomes Bonegrin (baboon/hunt.js: grabbing, tearing,
// biting) for 45 seconds or until killed. Most points when the time is up wins, and it's back to the vote.
//
// Who decides what, online: the room's master client keeps the phase, the clock, the votes, the points and the
// fruit (message 'st'). Your own game decides what you hit, tells the ape you hit, and that ape's game takes
// the damage and says when it died. Joining late drops you into the running match (message 'full').
import * as THREE from 'three';
import { PAINT, handBox } from '../look/handmade.js';
import { loadBaboonKit } from '../baboon/monster.js';
import { createHunt } from '../baboon/hunt.js';
import { createSounds, sharedSounds } from '../baboon/sounds.js';
import { build, oneByOne } from '../look/pieces.js';
import { TEX } from '../look/textures.js';
import { createCries } from './cries.js';
import { createHud } from '../baboon/hud.js';
import { COATS } from '../net/remote-apes.js';
import { buildArenaLobby } from './lobby.js';
import { buildPit } from './pit.js';
import { buildMeatworks } from './meatworks.js';
import { KINDS, SPEC, withA, createWeapons, weaponSounds } from '../weapons/models.js';
import { createArms, AW, arr, heldKind } from '../weapons/arms.js';
import { createFire } from '../weapons/fire.js';

const URLQ = new URLSearchParams(location.search);
const NEED = URLQ.get('solo') === '1' ? 1 : 2;   // ?solo=1: a match starts with one ape, to look round and test
// s; fruit: into the match when the first one grows, and after each Bonegrin; bone: how long you are Bonegrin
const T = { vote: 20, voteDone: 5, match: 300, end: 10, fruit: 60, bone: 45, dead: 4, safe: 2, pad: 15, lie: 20, fruitLie: 45 };
const HP = { ape: 100, bone: 400, regenWait: 6, regen: 10, arm: 30, bleed: 14 };
const POINTS = { ape: 1, bone: 3 };
const MOUTH_R = 0.17, MAX_CORPSES = 5;
const NO_FIRES = [];
const FRUIT_ID = 9e6;   // the fruits' item ids start here (a dropped weapon: actor number * 1000 + a count)

const r2 = (v) => Math.round(v * 100) / 100;
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion();

export async function createArenaGame(G) {
  const kit = await loadBaboonKit('assets/baboon.glb', G.envMap);
  const root = new THREE.Group();
  root.name = 'Arena';
  root.visible = false;
  G.scene.add(root);
  await oneByOne([TEX.cloth, TEX.flags, TEX.planks, TEX.stone, TEX.rock, TEX.sand, TEX.belt, TEX.brick, TEX.concrete, TEX.crate, TEX.steel, TEX.stripe, TEX.tile, TEX.tread]);   // (in pieces, look/pieces.js: you are still playing somewhere else)
  const lobby = await build(() => buildArenaLobby(root, [{ name: 'THE BONE PIT', picture: 'assets/arena/pit.jpg' }, { name: 'THE MEATWORKS', picture: 'assets/arena/meatworks.jpg' }]));
  const maps = [await build(() => buildPit(root)), await build(() => buildMeatworks(root))];
  for (const m of [lobby, ...maps]) G.doze(m.group);
  G.doze(root);
  for (const m of maps) if (m.bakeSun) { await build(() => m.bakeSun(G.renderer)); m.loadModels.then(() => m.bakeSun(G.renderer)); }   // its shadows; again when the statues are in
  for (const m of maps) G.phys.addProps(m.name, G.arenaProps(m.name, { surface: m.surface, group: m.group, batches: G.batches }));   // crates, drums, bricks to throw (phys/)
  const areas = [lobby, ...maps];
  let area = lobby;
  G.makeMapButton(lobby.group, lobby.button.pos, lobby.button.yaw, 'LOBBY', 'LEAVE THE ARENA', 0xd8a040, () => G.setMap('lobby'), lobby.colliders);
  const term = { parent: lobby.group, colliders: lobby.colliders, pos: lobby.terminal.pos, yaw: lobby.terminal.yaw };
  if (G.NET.addTerminal) G.NET.addTerminal(term); else (G.NET.terminalQueue ??= []).push(term);   // (net.js may still be loading)

  const { SND, buf, sound } = createSounds(G);
  sharedSounds('weapons', SND, (S) => weaponSounds(buf, S));
  const makeCries = createCries(G.listener.context, SND);
  const W = await build(() => createWeapons(G));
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
  const untouchable = (nr) => (awOf(nr) & (AW.dead | AW.safe)) !== 0;  // dead, or just back

  // ---------- the match, as the master has it ----------
  // votes: nr -> map; sc: nr -> [points, deaths]; bg: who is Bonegrin (-1: nobody), bgN counts them; fr: the
  // fruit out there { n, s: its spot }, frT: s until the next one; last: the last match's list
  const game = { ph: 'gather', t: 0, m: 0, votes: {}, sc: {}, bg: -1, bgN: 0, bgT: 0, fr: null, frN: 0, frT: T.fruit, last: null };
  // you
  const me = { hp: HP.ape, dead: false, deadT: 0, safeT: 0, hurtT: 99, by: -1, bgDone: 0, kills: 0 };
  let active = false, roomKey = null, syncT = 0, corpseN = 0, seenFruit = 0, lonelyFruitT = 0, lastWall = 0, uiT = 0, stepDt = 0;
  const fighting = () => active && game.ph === 'match' && area !== lobby;

  const hunt = createHunt(G, kit, {
    map: { groundAt: (x, z, y) => area.groundAt(x, z, y), inSafe: () => false, group: root },
    roster, myNr, coatOf, label, say, sound,
    monsterNr: () => (game.ph === 'match' && game.bg > 0 ? game.bg : 0),
    hunting: () => fighting() && game.bg === myNr() && !me.dead,
    isDead: untouchable,
    iAmDead: () => me.dead,
    hurt: (cut) => { if (cut) return; me.hp = Math.max(1, me.hp - HP.arm); me.hurtT = 0; me.by = game.bg; flashRed(0.5); },
    die: (by) => { if (!me.dead) fall(by, 'RIPPED YOU APART'); },
    onKilled: (nr, by) => { pruneCorpses(); if (isMaster()) score(by, nr); },
    onBecome: () => {},
    deathCry,
  });
  hunt.prepare();   // (your monster waits hidden, its shaders built with the rest: turning into it doesn't freeze a frame)

  // ---------- the weapons (weapons/arms.js) and the molotovs' fires (weapons/fire.js) ----------
  const foes = () => (game.ph === 'match' && area !== lobby ? players().filter((nr) => nr !== myNr()) : []);
  const fire = createFire(G, { mapFires: () => (area === lobby ? NO_FIRES : area.fires ?? NO_FIRES), root, W, SND, sound, colliders: () => area.colliders, players, flesh: G.flesh, dummies: () => (area === lobby ? lobby.dummies : []),
    untouchable, canBurn: () => fighting() && !me.dead && !(me.safeT > 0), hurt: (dmg, by) => burn(dmg, by) });
  const arms = createArms(G, W, sound, {
    root, SND, colliders: () => area.colliders, pads: () => area.pads, place: () => areas.indexOf(area), padWait: T.pad, lie: T.lie,
    open: () => game.ph !== 'end', live: () => game.ph !== 'end', myNr, players, foes, label, say, send,
    big: (nr) => nr === game.bg, lost: (nr, S) => !!hunt.lost.get(nr)?.[S], safe: untouchable, dummies: () => (area === lobby ? lobby.dummies : []),
    flesh: G.flesh, fire, takeHit: weaponHit, loseArm: (S) => { if (fighting() && !me.dead && !(me.safeT > 0)) hunt.loseArm(S); }, use: (H) => { if (H.kind !== 'fruit') return false; stepFruitInHand(H); return true; },
  });
  const { hands, items, addItem, removeItem, clearItems, takeAway, dropBoth, emptyHands, clear, mark } = arms;
  for (const A of areas) arms.setUpPads(A.pads, A.group);
  const resetPads = () => { for (const A of areas) for (const p of A.pads) p.t = 0; };

  function onGrab(h) {
    if (!active) return false;
    if (me.dead) return true;
    if (hunt.on) return hunt.onGrab(h);
    return arms.onGrab(h);
  }
  const onRelease = (h, teleporting = false) => arms.onRelease(h, teleporting) || hunt.onRelease(h);
  const _eye = new THREE.Vector3();

  // a broken bone in your hand went into an ape (gore/duel.js worked out where): it counts like any weapon's hit
  function stabPlayer(m, at, dir, h, kind = 'bone') {
    if (!clear(G.camera.getWorldPosition(_eye), at)) return;
    mark(h, !!m.s || m.p === 'head');
    send({ k: 'hit', v: m.v, n: m.v === game.bg ? Math.min(m.n, 70) : m.n, p: m.p, w: KINDS.indexOf(kind), s: m.s, d: arr(dir), a: arr(at) });
  }

  // ---------- being hit, dying, coming back ----------
  // The last sound of a dying ape (cries.js), each ape in its own voice. how: the weapon ('bled': no arms left; nothing:
  // Bonegrin tore it apart, and roars over it). Bonegrin himself dies with his own roar, sinking.
  function deathCry(at, tear, nr, how) {
    if (how && nr === game.bg) { sound('roar', at, 2.4, 0.75); return; }
    if (!how) sound('roar', at, 1.6, 1.1);
    const own = nr === myNr(), name = how === 'molotov' ? 'burn' : tear === 'head' || tear === 'stab' || how === 'bled' ? 'choke' : 'cry';
    if (SND[name].length) sound(name, at, (own ? 0.6 : 1.5) * (how === 'bled' ? 0.6 : 1), 0.92 + 0.04 * ((nr * 3) % 5), 4);   // (your own is in your ears)
  }
  function weaponHit(v, from, dmg, part, kind, dir, d) {
    me.last = { a: d.a, d: arr(dir), w: kind };
    if (kind === 'bone') { G.playSound('bonestab', _v.fromArray(d.a), d.s ? 1.2 : 0.9, d.s ? 0.85 : 1); me.stab = { a: d.a, d: d.d, p: d.p, s: d.s }; }
    takeHit(v, from, dmg, part, kind, dir);
  }
  // you stand in a fire, or are still burning from one
  function burn(dmg, by) {
    me.hp -= dmg * (hunt.on ? 2 : 1);
    me.hurtT = 0;
    me.by = by;
    flashRed(0.28);
    if (me.hp <= 0) die(by, 'molotov', 'body');
  }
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
    const st = kind === 'bone' ? me.stab : SPEC[kind] && !SPEC[kind].burns && me.last?.w === kind ? me.last : null;   // what it did to your body: a stab wound, a cut, holes
    const tear = kind === 'bone' ? 'stab' : SPEC[kind]?.burns ? 'burnt' : part === 'head' || part === 'L' || part === 'R' ? part : 'body', id = 500000 + myNr() * 1000 + (corpseN++ % 1000), p = arr(head);
    const lostArm = hunt.lost.get(myNr())?.[tear];
    hunt.makeCorpse(id, head, yaw, G.myColor, lostArm ? 'body' : tear, myNr(), st, kind ?? 'bled');
    G.NET.ownApe?.(id);
    pruneCorpses();
    send({ k: 'died', by, w: KINDS.indexOf(kind ?? ''), p: lostArm ? 'body' : tear, id, a: p, y: yaw, ...(st ? { st: { a: st.a, d: st.d, p: st.p, s: st.s, w: st.w } } : {}) });
    if (isMaster()) score(by, myNr());
    fall(by, st?.s ? `STABBED YOU ${G.duel.WHERE[st.s]}` : SPEC[kind]?.burns ? 'BURNED YOU TO DEATH' : kind === 'fist' ? 'PUNCHED YOU TO DEATH' : kind ? `KILLED YOU WITH ${withA(kind)}` : 'LEFT YOU TO BLEED OUT');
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
    say(by === myNr() || by < 0 ? 'YOU DIED' : label(by), by === myNr() || by < 0 ? (how === 'BURNED YOU TO DEATH' ? 'YOU BURNED' : '') : how, T.dead, '#ff4a30');
  }
  function onDied(d, from) {
    hunt.makeCorpse(d.id, _v.fromArray(d.a).clone(), d.y, coatOf(from), d.p, from, d.st, KINDS[d.w] || 'bled');
    hunt.holds.delete(from);
    hunt.clearLost(from);
    pruneCorpses();
    if (isMaster()) score(d.by, from);
    if (d.by === myNr()) {
      me.kills++;
      say(`YOU KILLED ${label(from)}`, `+${from === game.bg ? POINTS.bone : POINTS.ape}`, 2, '#ffd070');
      sound('killmark', G.camera.getWorldPosition(_v), 0.9, 1, 3);
      if (from === game.bg) setTimeout(() => G.trophies?.earn(G.NET.remote?.(from)?.mon ?? 0, say), 2200);   // you killed the monster: its skull is yours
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
    fire.clear();
    resetPads();
    hunt.dropAll();
    hunt.clearLost();
    G.clearBodies();
    if (hunt.on) shapeShift(false);
    area = a;
    for (const x of areas) x.group.visible = x === a;
    G.setArea({ name: a.name, colliders: a.colliders, spawn: a.spawns[0], spawnYaw: a.spawnYaw ?? 0, env: a.env, lights: a.lights });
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
  const someoneHasFruit = () => hands.L?.kind === 'fruit' || hands.R?.kind === 'fruit' || players().some((nr) => { const a = awOf(nr); return nr !== myNr() && (heldKind(a, 'L') === 'fruit' || heldKind(a, 'R') === 'fruit'); });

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
      fire.clear();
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
    handBox(x, 5, 5, 251, 123, 4, '#6a4a2a', 3);
    x.fillStyle = '#3a1410'; x.fillRect(16, 16, 224, 34);
    x.fillStyle = k > 0.5 ? '#58c850' : k > 0.25 ? '#e8a030' : '#e83020'; x.fillRect(16, 16, 224 * k, 34);
    x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillStyle = '#fff'; x.font = `32px ${PAINT}`; x.fillText(String(hp), 128, 34);
    x.font = `34px ${PAINT}`; x.textAlign = 'left'; x.fillStyle = '#ffd77a'; x.fillText(`${list[at]?.pts ?? 0} pts`, 16, 76);
    x.textAlign = 'right'; x.fillStyle = s <= 30 ? '#ff6a4a' : '#f2e2b0'; x.fillText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, 240, 76);
    x.textAlign = 'left'; x.fillStyle = '#c8a878'; x.font = `25px ${PAINT}`; x.fillText(hunt.on ? `Bonegrin for ${Math.ceil(game.bgT)} s` : `place ${at + 1} of ${list.length}`, 16, 107);
    ptex.needsUpdate = true;
  }

  // ---------- the other apes: their weapons (arms.stepTheirs), hidden while dead ----------
  const looked = new Set();
  function stepOthers() {
    const bone = (nr) => game.bg === nr && game.ph === 'match', gone = (nr) => !!(awOf(nr) & AW.dead) || bone(nr);
    for (const nr of players()) {
      if (nr === myNr() || !G.NET.remote?.(nr)) continue;
      G.NET.setRemoteLook?.(nr, gone(nr) ? { hidden: true } : {});
      looked.add(nr);
    }
    arms.stepTheirs(gone, stepDt);
  }
  // sent with your pose (net.js 'aw'): what your hands hold, and how you are
  const pose = () => (active ? arms.code() + (me.dead ? AW.dead : 0) + (me.safeT > 0 && area !== lobby ? AW.safe : 0) + (fire.me.on ? AW.burn : 0) : 0);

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
        arms.setList(d);
      } else applyFruit();
      applyBone(wasBg);
    } else if (d.k === 'hi') {
      if (!isMaster()) return;
      const m = stateMsg();
      if (area !== lobby) Object.assign(m, { k: 'full', ...arms.list() });
      send(m, [from]);
    } else if (d.k === 'vote') {
      if (isMaster() && game.ph === 'vote' && (d.m === 0 || d.m === 1)) { game.votes[from] = d.m; uiT = 0; broadcast(); }
    } else if (d.k === 'dw' && area === lobby && KINDS[d.w] === 'fruit') return;
    else if (arms.onMessage(d, from)) return;
    else if (d.k === 'died') { if (area !== lobby) onDied(d, from); }
    else if (d.k === 'eat') { sound('eat', _v.fromArray(d.a), 1.4, 1, 3); if (isMaster() && game.fr?.n === d.n) eaten(from); }
    else if (d.k === 'graft') { if (d.v === from) hunt.onMessage(d, from); }
    else if (d.k === 'limb' && d.cut) { if (area !== lobby && d.v === from) hunt.onMessage(d, from); }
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
    arms.clearAll();
    fire.clear();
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
    hideHud();
  }
  // The clocks run on wall time (as in baboon/game.js), so a slow client stays in step with the master.
  function step(frameDt) {
    if (!active) return;
    makeCries(1);
    const wall = performance.now() / 1000, dt = lastWall ? Math.min(1, wall - lastWall) : frameDt;
    lastWall = wall;
    stepDt = dt;
    const r = roster(), key = r ? `${G.NET.state?.room}:${r.me}` : '';
    if (key !== roomKey) {
      if (roomKey !== null) fresh();
      roomKey = key;
      if (r && !isMaster()) send({ k: 'hi' }, [r.master]);
    }
    stepRules(dt);
    if (game.ph === 'match' && game.t < 30 && warned < 1) { warned = 1; say('30 SECONDS LEFT', '', 2, '#ffd070'); }
    stepVote();
    fire.begin();
    arms.stepPads(dt);
    arms.stepItems(dt);
    arms.stepHands(frameDt);
    stepMe(dt);
    hunt.stepMine(frameDt);
    hunt.stepRemotes(frameDt);
    hunt.stepStumps(frameDt);
    stepPanel();
    W.step(frameDt);
    stepBanner(dt);
    if (area.step(frameDt, G.camera.getWorldPosition(_eye))) G.applyMapLights();   // (true: it moved a light)
    uiT -= dt;
    if (uiT <= 0 && area === lobby) { uiT = 0.25; drawBoards(); }
  }
  function afterNet(dt) {   // the other apes have their poses for this frame
    if (!active) return;
    hunt.carryMe(dt);
    hunt.placeHeld(dt);
    stepOthers();
    fire.step(stepDt);   // (after everything that burns has its place for this frame)
  }

  return {
    root, areas, enter, leave, step, afterNet, onMessage, onGrab, onRelease,
    canRip: () => !active || hunt.on,
    // stabbing with a bone (gore/duel.js): only in a match, not as Bonegrin, and he is bigger to hit
    stabbing: { hit: stabPlayer, on: () => fighting() && !me.dead && !hunt.on, safe: untouchable, big: (nr) => nr === game.bg },
    punch: {   // your fists (gore/punch.js): the others in a match, the straw dummies in the lobby
      on: () => active && game.ph !== 'end' && !me.dead && !hunt.on,
      foes: () => (area === lobby ? lobby.dummies : foes()), shapes: (who) => who.shapes ?? arms.shapesOf(who), clear,
      hit: (who, m, at, dir, h) => { if (who.hit) { who.hit(m.n); W.spray(at, dir, 0xc8a452, 8); } else stabPlayer({ v: who, n: m.n, p: m.p, s: 0 }, at, dir, h, 'fist'); },
    },
    noRespawn: () => active && area !== lobby,   // (the left stick would be a way out of every fight)
    handGrip: arms.handGrip, torchHand: arms.torchHand, keepOut: arms.keepOut, pose,
    mats: W.mats,
    get iAmBaboon() { return hunt.on; },
    debug: { ...arms, game, me, hunt, T, HP, SND, W, lobby, maps, vote, setPhase, takeHit, goTo, eaten, fires: fire, get area() { return area; } },
  };
}
