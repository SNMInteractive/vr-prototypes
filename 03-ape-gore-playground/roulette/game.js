// Russian roulette (Shady, Dec 23): up to six apes round a table, one revolver, six chambers, one of them loaded.
//
// When it is your turn the gun slides over to you: point it at any other ape at the table and pull (Shady's pick; not at your own
// head: Meta's store bans what "promotes suicide, self harm"). A click: that ape gets the gun, and the drum is not spun again,
// so whoever you hand it to has better odds than you had. A boom: its head pops off and it is out.
// After a boom the gun is loaded and spun again. The last ape sitting wins. Not pulling in time is chickening out. The gun
// fires nowhere else. Computer apes (bots.js) fill the table up to four, so it can be played alone; whoever is out, or
// comes in during a game, walks round the den and watches.
//
// Who decides what, online: the room's master client keeps the state and sends it at every change ('rr'), and it alone knows
// which chamber is loaded. Your own game says when you pull ('pull'), who you point at ('aim') and whether you're in your headset ('in'). The gun in
// another player's hand comes with their pose (net.js 'aw'). Computer apes are moved by every game itself, from the state.
import * as THREE from 'three';
import { createSounds, sharedSounds } from '../baboon/sounds.js';
import { createHud } from '../baboon/hud.js';
import { COATS } from '../net/remote-apes.js';
import { KINDS, createWeapons, weaponSounds } from '../weapons/models.js';
import { AW } from '../weapons/arms.js';
import { buildDen, SEATS, STOOL, TABLE } from './den.js';
import { createRevolver, MUZZLE } from './revolver.js';
import { createBots } from './bots.js';

// s. start: before a game; spin: the drum; pass: the gun slides over; turn: to pull in; cock: from the pull to the bang or the
// click; safe, boom, chicken: how long each is looked at; end: who won; out: you lie there before you're back on your feet
const T = { start: 10, spin: 2, pass: 0.9, turn: 25, cock: 0.45, safe: 1.7, boom: 4, chicken: 2.6, end: 9, out: 3.2 };
const TABLE_FOR = 4, CHAMBERS = 6, REACH = 0.3, AIM = 0.3;
const LAYOUT = [[], [0], [0, 3], [0, 2, 4], [0, 1, 3, 4], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4, 5]];   // which stools, for so many apes
const BOTS = [['KNUCKLES', COATS[2]], ['MOLAR', COATS[3]], ['GRUMPS', COATS[4]]], BOT0 = 1001;   // (their numbers: past any player's)
const GUN = KINDS.indexOf('pistol');   // (how your pose says that you hold it)
const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();
const { clamp, smoothstep } = THREE.MathUtils;
const isBot = (nr) => nr >= BOT0;
const chance = (n) => { const x = Math.sin(n * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };   // the same for everyone

function rouletteSounds(buf, SND) {   // (tones only: Shady doesn't want anything that hisses)
  const TAU = Math.PI * 2, ring = (t, f, d) => (t > 0 ? Math.sin(TAU * f * t) * Math.exp(-t * d) : 0);
  const at = []; for (let u = 0, i = 0; u < 1.7; i++) { at.push(u); u += 0.03 + 0.0011 * i * i * 0.35; }   // the drum: quick ticks, slower and slower
  SND.drum = buf(1.9, (t) => { let v = 0; for (const a of at) { const u = t - a; if (u > 0 && u < 0.05) v += ring(u, 2100, 170) + 0.7 * ring(u, 940, 120); } return v * 0.5; }, 0.6);
  SND.cock = buf(0.3, (t) => ring(t, 1250, 95) + ring(t - 0.09, 1700, 110) + 0.8 * ring(t - 0.092, 520, 70), 0.7);
  SND.click = buf(0.35, (t) => ring(t, 1900, 70) + 0.8 * ring(t, 700, 45) + 0.4 * ring(t, 2900, 40), 0.9);
  SND.pop = buf(0.3, (t) => Math.sin(TAU * (260 * t + 900 * t * t)) * Math.exp(-t * 16) * Math.min(1, t * 500), 0.9);
  SND.heart = buf(0.5, (t) => Math.sin(TAU * (58 * t - 26 * t * t)) * Math.exp(-t * 17) + (t > 0.17 ? 0.7 * Math.sin(TAU * (50 * (t - 0.17) - 22 * (t - 0.17) ** 2)) * Math.exp(-(t - 0.17) * 18) : 0), 0.9);
  SND.cluck = buf(1.1, (t) => { let v = 0; for (const [a, f, l] of [[0, 520, 0.09], [0.16, 540, 0.09], [0.32, 560, 0.09], [0.5, 620, 0.42]]) { const u = (t - a) / l; if (u > 0 && u < 1) { const ph = TAU * f * (t - a) * (1 + 0.35 * u - 0.2 * u * u); v += Math.sin(Math.PI * u) ** 0.7 * (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.3 * Math.sin(3 * ph)); } } return v; }, 0.6);
  SND.win = buf(1.4, (t) => { let v = 0; for (const [a, f] of [[0, 392], [0.14, 494], [0.28, 587], [0.42, 784]]) v += ring(t - a, f, 4) + 0.4 * ring(t - a, f * 2, 6); return v; }, 0.6);
}

export async function createRouletteGame(G) {
  const root = new THREE.Group();
  root.name = 'Roulette';
  root.visible = false;
  G.scene.add(root);
  G.doze(root);
  const den = buildDen(root);
  G.makeMapButton(den.group, den.button.pos, den.button.yaw, 'LOBBY', 'LEAVE THE DEN', 0xd8a040, () => G.setMap('lobby'), den.colliders);
  const term = { parent: den.group, colliders: den.colliders, pos: den.terminal.pos, yaw: den.terminal.yaw };
  if (G.NET.addTerminal) G.NET.addTerminal(term); else (G.NET.terminalQueue ??= []).push(term);   // (net.js may still be loading)
  const { SND, buf, sound } = createSounds(G, { monster: false });
  rouletteSounds(buf, SND);
  sharedSounds('weapons', SND, (S) => weaponSounds(buf, S));
  const W = createWeapons(G);   // (for how a gun sits in a fist, its flash, and what flies about)
  root.add(W.root);
  const gun = createRevolver(W.mats[0], W.mats[1]);
  root.add(gun.mesh);
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.1, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xff4020, toneMapped: false }));
  arrow.visible = false;
  root.add(arrow);
  const bots = createBots(G);
  const hud = createHud(G), { say, redOut } = hud;

  // ---------- who is here ----------
  const roster = () => G.NET.roster?.() ?? null;
  const myNr = () => roster()?.me ?? 0;            // (0: offline)
  const players = () => roster()?.players ?? [0];
  const isMaster = () => { const r = roster(); return !r || r.master === r.me; };
  const send = (d, to) => G.NET.sendGame?.(d, to);
  const coatOf = (nr) => (isBot(nr) ? BOTS[nr - BOT0][1] : nr === myNr() ? G.myColor : G.NET.remote?.(nr)?.color ?? COATS[(nr - 1) % COATS.length]);
  const label = (nr) => (isBot(nr) ? BOTS[nr - BOT0][0] : nr === myNr() ? 'YOU' : `APE ${nr}`);
  const awOf = (nr) => G.NET.remote?.(nr)?.aw ?? 0;
  const here = new Map();   // nr -> in their headset (only they get a stool)

  // ---------- the game, as the master has it ----------
  // ph: gather (nobody here), start, play, end; el: s since the phase, or the step of play, began; g: counts the games; o: who sits, in
  // turn; al: who is still in; i: whose turn (in o); st: spin, pass, turn, res; n: counts the turns; c: chambers clicked
  // since the last spin; tg: who was shot at (-1: nobody yet); r: how the turn went (safe, boom, chicken); from: the stool the gun comes from (-1: the middle);
  // w: who won (-1: nobody); wi: nr -> games won
  const game = { ph: 'gather', el: 0, g: 0, o: [], al: [], i: 0, st: '', n: 0, c: 0, tg: -1, r: '', from: -1, w: -1, wi: {} };
  let loaded = -1;   // which chamber (the master's secret; a new master, who doesn't know, loads one of those that are left)
  const me = { seat: -1, out: 0, gone: false, hold: null, armed: false, pulled: -1, aimed: false };
  let active = false, roomKey = null, lastWall = 0, syncT = 0, inT = 0, wasIn = null, uiT = 0, key = '', done = -1, beatT = 0, warned = -1, corpses = [];
  const pointed = { n: -1, v: -1 };   // which ape the player whose turn it is points at, as their own game sees it (their controller may sit differently in the hand)
  const turnOf = () => (game.ph === 'play' ? game.o[game.i] : -1);
  const victim = () => (game.tg >= 0 ? game.tg : turnOf());   // who the click, the bang or the clucking is about
  const seatOf = (nr) => { const k = game.o.indexOf(nr); return k < 0 ? null : SEATS[LAYOUT[game.o.length][k]]; };
  const seated = () => me.seat >= 0 && !me.gone;
  const showing = () => game.st === 'res' && game.el >= T.cock;   // (the click or the bang has come)

  // ---------- the rules, on the master ----------
  const stateMsg = () => ({ k: 'rr', ...game, el: Math.round(game.el * 100) / 100 });
  function broadcast(to) { if (isMaster()) { syncT = 0; send(stateMsg(), to); } }
  function go(change) { Object.assign(game, { el: 0 }, change); applied(); broadcast(); }
  const load = () => { loaded = (Math.random() * CHAMBERS) | 0; };
  function begin() {
    const humans = players().filter((nr) => here.get(nr)).slice(0, SEATS.length), o = humans.slice();
    for (let k = 0; o.length < TABLE_FOR && k < BOTS.length; k++) o.push(BOT0 + k);
    for (let k = o.length - 1; k > 0; k--) { const j = (Math.random() * (k + 1)) | 0; [o[k], o[j]] = [o[j], o[k]]; }
    load();
    go({ ph: 'play', g: game.g + 1, o, al: o.slice(), i: (Math.random() * o.length) | 0, st: 'spin', n: game.n + 1, c: 0, tg: -1, r: '', from: -1, w: -1 });
  }
  function after(i) { for (let k = 1; k <= game.o.length; k++) { const j = (i + k) % game.o.length; if (game.al.includes(game.o[j])) return j; } return i; }
  function next(respin) {   // the next ape's turn, or the end
    if (game.al.length < 2 || !game.al.some((nr) => !isBot(nr))) {
      const w = game.al.length === 1 ? game.al[0] : -1;
      go({ ph: 'end', st: '', w, wi: w >= 0 ? { ...game.wi, [w]: (game.wi[w] ?? 0) + 1 } : game.wi });
      return;
    }
    const from = game.i, at = game.o.indexOf(game.tg), i = !respin && at >= 0 ? (game.al.includes(game.tg) ? at : after(at)) : after(respin && at >= 0 ? at : game.i);
    if (respin) { load(); go({ st: 'spin', i, n: game.n + 1, c: 0, tg: -1, r: '', from: -1 }); } else go({ st: 'pass', i, n: game.n + 1, tg: -1, r: '', from });
  }
  function pulled(nr, n, tg) {
    if (game.ph !== 'play' || game.st !== 'turn' || nr !== turnOf() || n !== game.n) return;
    if (tg === nr || !game.al.includes(tg)) return;
    if (loaded < game.c || loaded >= CHAMBERS) loaded = game.c + ((Math.random() * (CHAMBERS - game.c)) | 0);
    const boom = loaded === game.c;
    go({ st: 'res', r: boom ? 'boom' : 'safe', c: game.c + 1, tg, al: boom ? game.al.filter((x) => x !== tg) : game.al });
  }
  const botPull = () => 3 + chance(game.n) * 2.6 + game.c * 0.25;   // s into its turn: the later in the drum, the longer it thinks
  const botAim = () => { const l = game.al.filter((x) => x !== turnOf()); return !l.length ? turnOf() : l[(chance(game.n * 7 + 1) * l.length) | 0]; };   // (every game picks the same)
  function stepRules() {
    if (!isMaster()) return;
    const ps = players(), nIn = ps.filter((nr) => here.get(nr)).length;
    if (syncT > 3) broadcast();
    if (game.ph === 'gather') { if (nIn) go({ ph: 'start' }); return; }
    if (game.ph === 'start') { if (!nIn) go({ ph: 'gather' }); else if (game.el > T.start) begin(); return; }
    if (game.ph === 'end') { if (game.el > T.end) go({ ph: nIn ? 'start' : 'gather', o: [], al: [] }); return; }
    const left = game.al.filter((nr) => !isBot(nr) && !ps.includes(nr));   // (they left the room)
    if (left.length) {
      const theirs = left.includes(turnOf()) && game.st !== 'res';
      game.al = game.al.filter((nr) => !left.includes(nr));
      if (theirs || game.al.length < 2) { next(false); return; }
      broadcast();
    }
    if (game.st === 'spin' && game.el > T.spin) go({ st: 'pass' });
    else if (game.st === 'pass' && game.el > T.pass) go({ st: 'turn' });
    else if (game.st === 'turn') {
      if (isBot(turnOf())) { if (game.el > botPull()) pulled(turnOf(), game.n, botAim()); }
      else if (game.el > T.turn) go({ st: 'res', r: 'chicken', al: game.al.filter((x) => x !== turnOf()) });
    } else if (game.st === 'res' && game.el > T.cock + T[game.r]) next(game.r === 'boom');
  }

  // ---------- what a change of the state does here ----------
  function applied() {
    const k = `${game.ph}|${game.g}|${game.n}|${game.st}`;
    if (k === key) return;
    key = k;
    uiT = 0;
    const mine = turnOf() === myNr();
    if (game.ph === 'play') {
      if (me.g !== game.g) {   // a new game: everyone to their stools
        me.g = game.g;
        clearTable();
        for (const nr of game.o) if (isBot(nr)) bots.add(nr, coatOf(nr));
        me.seat = game.al.includes(myNr()) ? game.o.indexOf(myNr()) : -1;
        me.gone = false; me.out = 0;
        if (seated()) { sit(); say('RUSSIAN ROULETTE', 'SIX CHAMBERS, ONE LOADED. LAST APE SITTING WINS', 4, '#ffd070'); } else say('A GAME IS ON', 'YOU PLAY IN THE NEXT ONE', 4, '#ffd070');
      }
      if (game.st === 'spin') { gun.mesh.visible = true; sound('drum', _v.set(0, TABLE.h, 0), 1.1, 1, 3); }
      if (game.st === 'pass') sound('pick', _v.set(0, TABLE.h, 0), 0.5, 0.7, 2);
      if (game.st === 'turn') {
        beatT = 0;
        if (mine) { const n = CHAMBERS - game.c; say('YOUR TURN', `TAKE THE GUN AND POINT IT AT AN APE. ${n === 1 ? 'LAST CHAMBER!' : `1 IN ${n}`}`, 5); for (const h of G.hands) G.pulse(h, 0.6, 120); }
      }
      if (game.st === 'res' && !mine && game.r !== 'chicken') sound('cock', gun.mesh.position, 1, 1, 3);
    } else if (game.ph === 'end') {
      letGo();
      standUp();
      const w = game.w, won = w >= 0 && w === myNr();
      say(w < 0 ? 'THE HOUSE WINS' : won ? 'YOU WIN' : `${label(w)} WINS`, w < 0 ? 'NO PLAYER IS LEFT AT THE TABLE' : won ? 'THE LAST APE SITTING' : 'THE NEXT GAME STARTS SOON', 5, won ? '#80ff90' : '#ffd070');
      if (w >= 0) sound('win', _v.set(0, 1.2, 0), won ? 1.1 : 0.7, 1, 5);
    } else {
      letGo();
      standUp();
      clearTable();
      if (game.ph === 'start') say('NEXT GAME SOON', 'STAY IN THE DEN TO PLAY', 3, '#ffd070');
    }
  }
  function clearTable() { G.clearBodies(); corpses = []; bots.clear(); looks.clear(); gun.mesh.visible = game.ph === 'play'; }
  function sit() { const s = seatOf(myNr()); backAlive(); G.HOOKS.carried = true; G.teleport(_v.copy(s.pos), s.yaw); }
  function standUp() {   // your hands push again
    if (me.seat < 0) return;
    me.seat = -1;
    G.HOOKS.carried = false;
    if (me.gone) { me.gone = false; backAlive(); toFloor(); }
  }
  function toFloor() { G.teleport(den.spawns[Math.max(0, players().indexOf(myNr())) % den.spawns.length], den.spawnYaw); }
  function backAlive() { me.out = 0; redOut.visible = false; G.setPlayerLook({ visible: true }); }

  // the click or the bang
  const headAt = (nr, out) => {
    if (nr === myNr()) return G.camera.getWorldPosition(out);
    const p = isBot(nr) ? bots.apes.players.get(nr) : G.NET.remote?.(nr), s = seatOf(nr);
    return p?.group.visible ? out.copy(p.head.position) : s ? out.copy(s.pos).setY(s.pos.y + 0.8) : out.set(0, 1, 0);
  };
  function outcome() {
    const nr = victim(), mine = nr === myNr(), at = headAt(nr, new THREE.Vector3());
    if (game.r === 'safe') {
      sound('click', gun.mesh.position, 1.3, 1, 4);
      if (mine) say('CLICK', 'SAFE. THE GUN IS YOURS NOW', 2, '#80ff90');
      else if (turnOf() === myNr()) say('CLICK', `${label(nr)} GETS THE GUN`, 2, '#ffd070');
      if (mine || turnOf() === myNr()) { for (const h of G.hands) G.pulse(h, 0.5, 60); }
      return;
    }
    if (game.r === 'chicken') {
      sound('cluck', at, 1.4, 1, 5);
      for (let k = 0; k < 3; k++) W.spray(at, UP, [0xffffff, 0xf0e8d0, 0xffd070][k], 8, 2);
      if (mine) { letGo(); say('CHICKEN', 'TOO SLOW. YOU ARE OUT', 3, '#ffd070'); me.gone = true; standUp(); } else looks.set(nr, Infinity);
      return;
    }
    gun.mesh.updateWorldMatrix(true, false);
    const o = MUZZLE.clone().applyMatrix4(gun.mesh.matrixWorld), d = new THREE.Vector3(0, 0, -1).transformDirection(gun.mesh.matrixWorld);
    W.flash(o, d, 0.42);
    sound('pistol', o, 1.5, 0.8, 5);
    sound('pop', at, 1.6, 1, 4);
    for (const c of [0xffd040, 0xff5030, 0x50c0ff, 0x70e060]) W.spray(at, UP, c, 7, 3.2);   // (a party popper of a gun)
    popHead(nr, at, d);
    looks.set(nr, isBot(nr) ? Infinity : T.out + 0.5);
    if (isBot(nr)) bots.remove(nr);   // (the body on the floor is what's left of it)
    if (mine) {
      letGo();
      me.gone = true; me.out = T.out;
      G.setPlayerLook({ visible: false });
      redOut.visible = true; redOut.material.opacity = 0.85;
      for (const h of G.hands) G.pulse(h, 1, 350);
      say('BOOM', `${label(turnOf())} GOT YOU`, T.out, '#ff4a30');
    } else if (turnOf() === myNr()) say('BOOM', `${label(nr)} IS OUT`, 2.5, '#ffd070');
  }
  // the body slumps off the stool, the head pops off like a cork
  function popHead(nr, at, d) {
    const s = seatOf(nr), id = 600000 + (game.n % 90000), b = G.spawnApe(at.x, s?.pos.y ?? 0, at.z, id, { yaw: (s?.a ?? 0) + Math.PI, color: coatOf(nr) }), piece = (n) => b.pieces.find((p) => p.name === n);
    const pA = piece('head_L'), pB = piece('torso_L'), up = at.y - pA.node.getWorldPosition(_v).y;
    if (up > 0.03) { b.obj.position.y += up; b.obj.updateMatrixWorld(true); }
    G.ragFromNodes(b);
    b.pinned = false; b.sleeping = false;
    G.ripApe(b, null, null, pA, pB, { remote: true });
    const head = G.bodies.find((x) => x.pieces?.includes(pA)), kick = _v.copy(d).multiplyScalar(0.8).setY(3.4);
    if (head) for (const L of head.rag?.links ?? []) L.v?.add(kick);
    head?.vel?.add(kick);
    G.emitBlood(at.clone().setY(at.y - 0.12), UP, 26, 2.6, 1.1);
    corpses.push(id);
    while (corpses.length > 3) { const old = corpses.shift(); for (const x of G.bodies.slice()) if (x.ape?.id === old && !x.primary && !x.netHeld) { G.disposeApe(x); G.removeBody(x); } }
  }

  // ---------- the gun: on the table, or in somebody's hand ----------
  const lie = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  function spot(k, outP, outQ, r = 0.52) {   // lying in front of the k-th ape, its grip to them (-1: in the middle)
    const s = k >= 0 && game.o.length ? SEATS[LAYOUT[game.o.length][k]] : null, a = s?.a ?? 0;
    outP.set(s ? Math.sin(a) * r : 0, TABLE.h + 0.045, s ? Math.cos(a) * r : 0);
    outQ.setFromAxisAngle(UP, a).multiply(lie);
  }
  const hold0 = new THREE.Vector3(), holdQ = new THREE.Quaternion();
  function inFist(gripP, gripQ, tilt, side) {   // the gun, from where a hand's grip is
    W.gripQuat('pistol', holdQ, tilt, side); W.gripPos('pistol', hold0);
    gun.mesh.position.copy(hold0).applyQuaternion(gripQ).add(gripP);
    gun.mesh.quaternion.copy(gripQ).multiply(holdQ);
  }
  const handSide = (h) => (h.handedness === 'left' ? 'L' : 'R');
  const myTurn = () => game.st === 'turn' && turnOf() === myNr() && seated() && me.pulled !== game.n;
  function onGrab(h) {
    if (!active || game.ph !== 'play' || h.pos.distanceTo(gun.mesh.position) > REACH) return false;
    if (me.hold || !seated()) return false;
    if (!myTurn()) { if (game.st !== 'res') say('NOT YOUR TURN', `${label(turnOf())} HAS THE GUN`, 1.5, '#ffb040'); return true; }
    me.hold = { h, S: handSide(h), ...W.rayTilt(h) };
    me.armed = false;
    G.pulse(h, 0.6, 60);
    sound('pick', h.pos, 0.8, 1, 1.5);
    return true;
  }
  function letGo() { me.hold = null; me.aimed = false; }
  function onRelease(h) { if (me.hold?.h !== h) return false; if (!(game.st === 'res' && !showing()) && !(me.pulled === game.n && game.st === 'turn')) letGo(); else me.hold.drop = true; return true; }
  // which ape the barrel points at, across the table (-1: none): the one nearest its line, the head or the chest
  function aimedAcross() {
    gun.mesh.updateWorldMatrix(true, false);
    const o = _v.copy(MUZZLE).applyMatrix4(gun.mesh.matrixWorld), d = _d.set(0, 0, -1).transformDirection(gun.mesh.matrixWorld);
    let best = -1, bestR = AIM;
    for (const nr of game.al) {
      if (nr === turnOf()) continue;
      headAt(nr, _s);
      for (const down of [0, 0.3]) { const c = _v2.copy(_s).sub(o); c.y -= down; const along = c.dot(d); if (along < 0.1) continue; const off = c.addScaledVector(d, -along).length(); if (off < bestR) { bestR = off; best = nr; } }
    }
    return best;
  }
  function stepMyGun(dt) {
    const H = me.hold;
    if (!H) return;
    if (!H.h.source || turnOf() !== myNr() || (game.st !== 'turn' && game.st !== 'res') || (showing() && (H.drop || game.el > T.cock + 0.9))) { letGo(); return; }
    const v = H.h.source.gamepad?.buttons?.[0]?.value ?? 0;
    if (v < 0.3) me.armed = true;
    const tg = aimedAcross(), on = tg >= 0;
    if (on && !me.aimed) G.pulse(H.h, 0.35, 30);
    if (myTurn() && (pointed.n !== game.n || pointed.v !== tg)) { Object.assign(pointed, { n: game.n, v: tg }); send({ k: 'aim', ...pointed }); }
    me.aimed = on;
    if (!(v > 0.55 && me.armed && myTurn())) return;
    me.armed = false;
    if (!on) { G.pulse(H.h, 0.2, 40); say('NOT LIKE THAT', 'POINT IT AT AN APE AT THE TABLE', 1.6, '#ffb040'); return; }
    me.pulled = game.n;
    sound('cock', H.h.pos, 1, 1, 2);
    G.pulse(H.h, 0.9, 70);
    if (isMaster()) pulled(myNr(), game.n, tg); else send({ k: 'pull', n: game.n, v: tg });
  }
  const _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3(), _q0 = new THREE.Quaternion(), _q1 = new THREE.Quaternion();
  let drumA = 0;
  function placeGun(dt) {
    if (!gun.mesh.visible) { arrow.visible = false; return; }
    const nr = turnOf(), el = game.el;
    let held = false;
    if (game.st === 'turn' || game.st === 'res') {
      if (me.hold) { const g = me.hold.h.grip; g.updateWorldMatrix(true, false); g.matrixWorld.decompose(_p0, _q0, _s); inFist(_p0, _q0, me.hold.tilt, me.hold.side); held = true; }
      else if (isBot(nr)) { const b = botHands.get(nr); if (b?.has) { inFist(b.R.p, b.R.q); held = true; } }
      else if (nr !== myNr()) { const p = G.NET.remote?.(nr), a = awOf(nr), S = (a & 15) === GUN ? 'L' : ((a >> 4) & 15) === GUN ? 'R' : null; if (S && p?.hands && p.handQ) { inFist(p.hands[S], p.handQ[S]); held = true; } }
    }
    if (!held) {
      if (game.st === 'spin') { spot(-1, _p0, _q0); _p0.y += 0.16 * Math.sin(Math.PI * clamp(el / T.spin, 0, 1)); _q0.setFromAxisAngle(UP, el * 2).multiply(lie); }
      else {
        spot(game.i, _p0, _q0);
        if (game.st === 'pass') { const k = smoothstep(el, 0, T.pass); spot(game.from, _p1, _q1); _p0.lerpVectors(_p1, _p0, k); _q0.slerpQuaternions(_q1, _q0, k).premultiply(_q2.setFromAxisAngle(UP, k * Math.PI * 2)); }
      }
      const k = game.st === 'pass' ? 1 - Math.exp(-dt * 30) : 1 - Math.exp(-dt * 11);
      gun.mesh.position.lerp(_p0, k);
      gun.mesh.quaternion.slerp(_q0, k);
    }
    // an arrow over the ape it points at, for everyone
    const at = held && !showing() ? (game.st === 'res' ? game.tg : isBot(nr) ? aimedAcross() : pointed.n === game.n ? pointed.v : -1) : -1;
    arrow.visible = at >= 0 && at !== myNr();
    if (arrow.visible) { headAt(at, arrow.position); arrow.position.y += 0.36 + Math.sin(performance.now() / 160) * 0.02; arrow.rotation.y += dt * 3; }
    const spun = game.st === 'spin' ? (1 - clamp(el / (T.spin * 0.9), 0, 1)) ** 2 * 40 : 0;
    drumA += (game.c * Math.PI / 3 - drumA) * Math.min(1, dt * 14);
    gun.drum.rotation.z = drumA + spun;
    const cocked = (game.st === 'res' && el < T.cock && game.r !== 'chicken') || (me.pulled === game.n && game.st === 'turn');
    gun.hammer.rotation.x += ((cocked ? 0.75 : 0) - gun.hammer.rotation.x) * Math.min(1, dt * (cocked ? 14 : 60));
    gun.ring.material.color.setHex(me.hold && me.aimed ? 0x50ff60 : me.hold ? 0xff3820 : 0xc8922a);
  }

  // ---------- the computer apes ----------
  const botHands = new Map(), poses = new Map(), looks = new Map();   // looks: who isn't drawn as an ape now, for how many s more
  const basis = (out, x, y, z) => out.setFromRotationMatrix(_m.makeBasis(x, y, z));
  const bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3(), side = new THREE.Vector3(), out = new THREE.Vector3();
  let clock = 0;
  function stepBots(dt) {
    clock += dt;
    poses.clear();
    for (const nr of game.o) {
      if (!isBot(nr) || looks.has(nr) || !bots.apes.players.has(nr)) continue;
      const s = seatOf(nr), ph = (nr - BOT0) * 2.1, mine = turnOf() === nr, el = game.el, won = game.ph === 'end' && game.w === nr;
      out.set(Math.sin(s.a), 0, Math.cos(s.a)); side.set(Math.cos(s.a), 0, -Math.sin(s.a));   // away from the table; to its right
      let B = botHands.get(nr);
      if (!B) botHands.set(nr, B = { L: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, R: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, look: new THREE.Quaternion().setFromAxisAngle(UP, s.yaw), curl: [0.15, 0.2, 0.1, 0.15, 0.2, 0.1], has: false });
      const fear = mine && game.st === 'turn' ? clamp((el - 1.6) / 2, 0, 1) * (0.4 + game.c * 0.14) : 0;
      const head = new THREE.Vector3().copy(s.pos); head.y += 0.8 + Math.sin(clock * 1.3 + ph) * 0.006; head.addScaledVector(out, -0.02 + Math.sin(clock * 0.7 + ph) * 0.012);
      head.x += Math.sin(clock * 47) * 0.0025 * fear; head.y += Math.sin(clock * 53 + 1) * 0.0025 * fear;
      const flinch = game.st === 'res' && game.r === 'boom' && showing() ? Math.exp(-(el - T.cock) * 2.2) : 0;
      const shot = game.st === 'res' && victim() === nr;   // (it had the barrel at it)
      if (flinch && !shot) head.addScaledVector(out, 0.08 * flinch);
      if (won) head.y += Math.abs(Math.sin(clock * 7)) * 0.05;
      // where it looks: at whoever has the gun; with the gun itself, across the table
      if (mine && game.st !== 'pass' && el > 1.2) headAt(game.tg >= 0 ? game.tg : botAim(), _v); else if (mine || game.ph !== 'play') _v.set(0, head.y - 0.12, 0).addScaledVector(side, Math.sin(clock * 0.6 + ph) * 0.3); else if (game.st === 'spin' || game.st === 'pass') _v.copy(gun.mesh.position); else headAt(turnOf(), _v);
      if (Math.abs(_v.x) + Math.abs(_v.z) < 0.02) _v.addScaledVector(out, -0.1);
      _q.setFromRotationMatrix(_m.lookAt(head, _v, UP));
      _q2.setFromAxisAngle(UP, s.yaw);
      const off = _q2.angleTo(_q); if (off > 0.95) _q.slerp(_q2, 1 - 0.95 / off);   // (no further round than a neck goes)
      B.look.slerp(_q, 1 - Math.exp(-dt * 4));
      // hands: flat on the edge of the table, or up in the air if it won
      const rest = (S, P, Q) => {
        const k = S === 'L' ? -1 : 1;
        P.copy(out).multiplyScalar(0.64).addScaledVector(side, k * 0.2).setY(TABLE.h + 0.045);
        basis(Q, bx.copy(UP).multiplyScalar(k), by.copy(out), bz.crossVectors(bx, by));
        if (won) { P.copy(head).addScaledVector(side, k * 0.34).addScaledVector(out, -0.12); P.y += 0.22 + Math.sin(clock * 14 + k) * 0.06; basis(Q, bx.copy(out).multiplyScalar(k), by.copy(UP).negate(), bz.crossVectors(bx, by)); }
      };
      rest('L', B.L.p, B.L.q); rest('R', B.R.p, B.R.q);
      B.has = false;
      if (mine && (game.st === 'turn' || game.st === 'res')) {
        W.gripQuat('pistol', holdQ); W.gripPos('pistol', hold0);
        const toGrip = (gp, gq, P, Q) => { Q.copy(gq).multiply(_q2.copy(holdQ).invert()); P.copy(gp).sub(_v2.copy(hold0).applyQuaternion(Q)); };
        spot(game.i, _p0, _q0); toGrip(_p0, _q0, _p1, _q1);   // its fist round the gun on the table
        // and held out over the table, at the ape it has picked
        const gq = new THREE.Quaternion(), gp = new THREE.Vector3().copy(head).addScaledVector(out, -0.4).addScaledVector(side, 0.17); gp.y -= 0.2;
        bz.copy(gp).sub(headAt(game.tg >= 0 ? game.tg : botAim(), _v)); bz.y += 0.06 + 0.075; bz.normalize(); bx.crossVectors(UP, bz).normalize(); by.crossVectors(bz, bx);
        basis(gq, bx, by, bz);
        const upP = new THREE.Vector3(), upQ = new THREE.Quaternion();
        toGrip(gp, gq, upP, upQ);
        upP.y += Math.sin(clock * 41) * 0.003 * fear;
        if (game.st === 'turn') {
          const a = smoothstep(el, 0.4, 1.1), b = smoothstep(el, 1.25, 2.3);
          B.R.p.lerp(_p1, a).lerp(upP, b); B.R.q.slerp(_q1, a).slerp(upQ, b);
          B.has = el > 1.15;
        } else {
          const b = game.r === 'safe' ? 1 - smoothstep(el, T.cock + 0.45, T.cock + 1.15) : 1;
          _p0.copy(B.R.p); _q0.copy(B.R.q);
          B.R.p.copy(_p1).lerp(upP, b); B.R.q.copy(_q1).slerp(upQ, b);
          const c2 = smoothstep(el, T.cock + 1.2, T.cock + 1.6); B.R.p.lerp(_p0, c2); B.R.q.slerp(_q0, c2);
          B.has = el < T.cock + 1.18;
        }
      }
      const fist = [0.38, 0.9, 0.85], open = [0.12, 0.18, 0.1], want = B.has || won ? fist : open;
      for (let k = 0; k < 6; k++) B.curl[k] += ((k < 3 && !won ? open[k] : want[k % 3]) - B.curl[k]) * Math.min(1, dt * 14);
      if (B.has && game.st === 'res') B.curl[3] = 0.7;
      const relief = shot && game.r === 'safe' && showing() ? Math.sin(Math.PI * clamp((el - T.cock) / 1, 0, 1)) : 0;
      poses.set(nr, { hp: head, hq: B.look, yaw: s.yaw, grip: B, curl: B.curl, jaw: Math.max(flinch * (mine ? 0 : 0.9), relief * 0.6, won ? 0.7 : 0, fear > 0.5 ? 0.15 : 0, shot && !showing() ? 0.5 : 0) });
    }
    bots.step(dt, poses);
  }

  // ---------- the board, the plate on the table ----------
  function drawBoards() {
    const s = Math.max(0, Math.ceil((game.ph === 'start' ? T.start : T.turn) - game.el)), ps = players(), nr = turnOf(), n = CHAMBERS - game.c;
    const list = game.o.length ? game.o : ps.filter((x) => here.get(x)), row = (x) => ({ name: label(x), color: coatOf(x), me: x === myNr(), out: game.o.length > 0 && !game.al.includes(x) && !(x === victim() && game.st === 'res' && !showing()), turn: x === nr, wins: game.wi[x] ?? 0 });
    const name = nr === myNr() ? 'YOUR TURN' : `${label(nr)}'S TURN`;
    den.drawBoard({ list: list.map(row), ...(game.ph === 'gather' ? { title: 'RUSSIAN ROULETTE', sub: 'PUT YOUR HEADSET ON TO PLAY' }
      : game.ph === 'start' ? { title: `NEXT GAME IN ${s}`, sub: `${list.length} OF 6 STOOLS TAKEN. COMPUTER APES FILL UP` }
        : game.ph === 'end' ? { title: game.w < 0 ? 'THE HOUSE WINS' : game.w === myNr() ? 'YOU WIN' : `${label(game.w)} WINS`, sub: 'LAST APE SITTING', color: '#80ff90' }
          : game.st === 'spin' ? { title: 'SPINNING THE DRUM', sub: 'SIX CHAMBERS, ONE LOADED' }
            : showing() ? { title: game.r === 'boom' ? 'BOOM' : game.r === 'safe' ? 'CLICK' : 'CHICKEN', sub: game.r === 'boom' ? `${label(victim())}: OUT` : game.r === 'safe' ? `${label(victim())}: SAFE` : `${label(nr)}: TOO SLOW, OUT`, color: game.r === 'safe' ? '#80ff90' : '#ff5030' }
              : { title: name, sub: `${n === 1 ? 'THE LAST CHAMBER' : `1 IN ${n}`}${game.st === 'turn' && !isBot(nr) ? `   ${s} S LEFT` : ''}`, color: '#ff8a50' }) });
    den.drawRules();
    den.drawDial(game.st === 'res' && !showing() ? game.c - 1 : game.c, game.ph === 'play');
  }

  // ---------- messages ----------
  function onMessage(d, from) {
    if (!active || !d) return;
    const r = roster();
    if (d.k === 'rr') {
      if (!r || from !== r.master || isMaster() || !Array.isArray(d.o) || d.o.length > SEATS.length) return;
      for (const f in game) if (d[f] !== undefined) game[f] = d[f];
      loaded = -1;
      applied();
    } else if (d.k === 'in') here.set(from, !!d.v);
    else if (d.k === 'aim') { if (from === turnOf() && game.al.includes(d.v)) Object.assign(pointed, { n: d.n, v: d.v }); else pointed.v = -1; }
    else if (d.k === 'pull') { if (isMaster()) pulled(from, d.n, d.v); }
    else if (d.k === 'hi') { sayIn(from); broadcast([from]); }
  }
  const sayIn = (to) => send({ k: 'in', v: G.renderer.xr.isPresenting ? 1 : 0 }, to ? [to] : undefined);

  // ---------- enter, leave, every frame ----------
  function fresh() {
    letGo();
    Object.assign(game, { ph: 'gather', el: 0, g: 0, o: [], al: [], i: 0, st: '', n: 0, c: 0, tg: -1, r: '', from: -1, w: -1, wi: {} });
    Object.assign(me, { seat: -1, out: 0, gone: false, pulled: -1, g: 0 });
    loaded = -1; key = ''; done = -1; warned = -1; uiT = 0;
    here.clear();
    G.HOOKS.carried = false;
    backAlive();
    clearTable();
  }
  function enter() {
    active = true;
    root.visible = true;
    lastWall = 0; roomKey = null; wasIn = null;
    G.setArea({ colliders: den.colliders, spawn: den.spawns[0], spawnYaw: den.spawnYaw, env: den.env, lights: den.lights });
    fresh();
    say('THE DEN', 'RUSSIAN ROULETTE', 4, '#ffd070');
  }
  function leave() {
    fresh();
    active = false;
    root.visible = false;
    for (const nr of hidden) G.NET.setRemoteLook?.(nr, {});
    hidden.clear();
    hud.hide();
  }
  // The clocks run on wall time (as in the Arena), so a slow client stays in step with the master.
  function step(frameDt) {
    if (!active) return;
    const wall = performance.now() / 1000, dt = lastWall ? Math.min(1, wall - lastWall) : frameDt;
    lastWall = wall;
    const r = roster(), k = r ? `${G.NET.state?.room}:${r.me}` : '';
    if (k !== roomKey) { if (roomKey !== null) fresh(); roomKey = k; wasIn = null; if (r && !isMaster()) send({ k: 'hi' }); }
    const on = G.renderer.xr.isPresenting;
    inT += dt;
    here.set(myNr(), on);
    if (on !== wasIn || inT > 5) { wasIn = on; inT = 0; if (r) sayIn(); }
    for (const nr of [...here.keys()]) if (!players().includes(nr)) here.delete(nr);
    game.el += dt; syncT += dt;
    stepRules();
    if (game.st === 'res' && showing() && done !== game.n) { done = game.n; uiT = 0; outcome(); }
    for (const [nr, t] of looks) if (t - dt > 0) looks.set(nr, t - dt); else looks.delete(nr);
    if (redOut.visible && (redOut.material.opacity -= dt * 0.3) <= 0) redOut.visible = false;
    if (me.gone && me.out > 0 && (me.out -= dt) <= 0) { me.gone = true; standUp(); }   // back on your feet, to watch the rest
    G.HOOKS.carried = seated() || me.out > 0;   // (sitting: your hands don't push you off the stool, and it holds you)
    if (game.st === 'turn' && game.ph === 'play') {   // a heart, faster with every chamber: loud in your own ears
      beatT -= dt;
      if (beatT <= 0) { beatT = 1.05 - game.c * 0.11; const mine = turnOf() === myNr(); sound('heart', mine ? G.camera.getWorldPosition(_v) : headAt(turnOf(), _v), mine ? 0.9 : 0.5, 1, 2); if (me.hold) G.pulse(me.hold.h, 0.15 + game.c * 0.08, 40); }
      if (turnOf() === myNr() && warned !== game.n && T.turn - game.el < 8) { warned = game.n; say('8 SECONDS', 'PULL IT OR YOU ARE A CHICKEN', 3, '#ffb040'); }
    }
    stepMyGun(dt);
    W.step(frameDt);
    hud.step(dt);
    den.step(frameDt, G.camera.getWorldPosition(_v));
    if ((uiT -= dt) <= 0) { uiT = 0.25; drawBoards(); }
  }
  const hidden = new Set();
  function afterNet(dt) {   // the other apes have their poses for this frame
    if (!active) return;
    stepBots(dt);
    placeGun(dt);
    for (const nr of players()) {
      if (nr === myNr()) continue;
      const gone = (awOf(nr) & AW.dead) !== 0 || (looks.has(nr) && looks.get(nr) !== Infinity);
      if (gone) hidden.add(nr);
      if (hidden.has(nr)) { G.NET.setRemoteLook?.(nr, gone ? { hidden: true } : {}); if (!gone) hidden.delete(nr); }
    }
  }
  return {
    root, enter, leave, step, afterNet, onMessage, onGrab, onRelease,
    canRip: () => !active,
    noRespawn: () => active && (seated() || me.out > 0),
    handGrip: (h) => (me.hold?.h === h ? { index: 0.38, big: 0.9, thumb: 0.85 } : null),
    torchHand: () => (me.hold?.S === 'R' ? G.hands.find((h) => h.handedness === 'left') ?? null : null),
    pose: () => (active ? (me.hold ? (me.hold.S === 'L' ? GUN : GUN * 16) : 0) + (me.out > 0 ? AW.dead : 0) : 0),
    debug: { game, me, here, T, den, gun, bots, begin, pulled, turnOf, botAim, arrow, pointed, aimedAcross, seatOf, sound, set loaded(v) { loaded = v; }, get loaded() { return loaded; } },
  };
}
