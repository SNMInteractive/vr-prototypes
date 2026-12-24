// Russian roulette (Shady, Dec 23; Dec 24: "make it more fun add more features"): up to six apes round a table, one revolver.
//
// When it is your turn the gun slides over to you: point it at any other ape at the table and pull (Shady's pick; not at your own
// head: Meta's store bans what "promotes suicide, self harm"). A click: that ape gets the gun, and the drum is not spun again,
// so whoever you hand it to has better odds than you had. A boom: the first takes its left arm off, the second its head, and
// then it is out. Who is hit and still sits gets the gun next. After a boom the drum is loaded and spun again, with more
// bullets as the game goes on. The last ape sitting wins and wears the crown. Not pulling in time costs a life too.
// Before you pull you can use what lies in front of you (items.js ITEMS): look into the drum, grow your arm back, double the
// next hit, or load and spin again. The frying pan is for when it is not your turn: held before your face it sends the
// bullet back to whoever fired it, but it gets too hot to hold. Every new drum deals everyone one more.
// Anybody can throw tomatoes at any time, also whoever is out (tomatoes.js). Computer apes (bots.js) fill the table up to
// four, so it can be played alone; whoever is out, or comes in during a game, walks round the den and watches.
//
// Who decides what, online: the room's master client keeps the state and sends it at every change ('rr'), and it alone knows
// which chamber is loaded. Your own game says when you pull ('pull'), who you point at ('aim') and whether you're in your headset ('in'), what you use ('use'), whether your
// pan covers you ('cov'), what of the table's things is in your hands ('hold') and what you throw ('tom'). The gun in
// another player's hand comes with their pose (net.js 'aw'). Computer apes are moved by every game itself, from the state.
import * as THREE from 'three';
import { createSounds, sharedSounds } from '../baboon/sounds.js';
import { createHud } from '../baboon/hud.js';
import { COATS } from '../net/remote-apes.js';
import { KINDS, createWeapons, weaponSounds } from '../weapons/models.js';
import { AW } from '../weapons/arms.js';
import { buildDen, BUCKETS, ROOM, SEATS, TABLE } from './den.js';
import { ITEMS, LENS, BANANA, POWDER, KEY, PAN, PAN_MID, createItems } from './items.js';
import { createTomatoes } from './tomatoes.js';
import { createRevolver, MUZZLE } from './revolver.js';
import { createBots } from './bots.js';

// s. start: before a game; spin: the drum; pass: the gun slides over; use: a computer ape uses something; turn: to pull in; cock: from
// the pull to the bang or the click (and up to `wait` more, you never know); safe, boom, bounce, chicken: how long each is looked
// at; end: who won; out: you lie there before you're back on your feet; pan: how long it can be held
const T = { start: 8, spin: 1.7, pass: 0.7, use: 1.5, turn: 20, cock: 0.45, wait: 0.7, safe: 1.35, boom: 3.4, bounce: 3.6, chicken: 2.8, end: 8, out: 3.2, pan: 4 };
const TABLE_FOR = 4, CHAMBERS = 6, REACH = 0.3, AIM = 0.3;
const LAYOUT = [[], [0], [0, 3], [0, 2, 4], [0, 1, 3, 4], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4, 5]];   // which stools, for so many apes
const BOTS = [['KNUCKLES', COATS[2]], ['MOLAR', COATS[3]], ['GRUMPS', COATS[4]]], BOT0 = 1001;   // (their numbers: past any player's)
const LIVES = 2, SLOTS = 3, DEAL = [LENS, LENS, LENS, BANANA, BANANA, POWDER, POWDER, KEY, KEY, PAN, PAN, PAN], BULLETS = [1, 1, 2, 2, 3];   // (how many are loaded, drum after drum)
const TOMATO = 9;   // (in a hand, where a slot's number would be)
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
  SND.clang = buf(1.2, (t) => ring(t, 612, 5) + 0.8 * ring(t, 1130, 7) + 0.5 * ring(t, 1874, 9) + 0.3 * ring(t, 2690, 14), 0.95);
  SND.munch = buf(0.7, (t) => { let v = 0; for (const a of [0, 0.2, 0.41]) { const u = t - a; if (u > 0) v += Math.sin(TAU * (190 * u - 260 * u * u)) * Math.exp(-u * 26) + 0.4 * ring(u + 0.0001, 640, 60); } return v; }, 0.8);
  SND.spot = buf(0.6, (t) => ring(t, 880, 9) + 0.8 * ring(t - 0.09, 1318, 8), 0.5);
  SND.splat = buf(0.4, (t) => Math.sin(TAU * (240 * t - 380 * t * t)) * Math.exp(-t * 20) * Math.min(1, t * 400) + 0.5 * Math.sin(TAU * (520 * t - 900 * t * t)) * Math.exp(-t * 38) + (t > 0.09 ? 0.35 * Math.sin(TAU * (330 + 900 * (t - 0.09)) * (t - 0.09)) * Math.exp(-(t - 0.09) * 30) : 0), 0.9);
  SND.hot = buf(0.12, (t) => ring(t, 1480, 45), 0.35);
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
  const things = createItems(root);
  things.show();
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
  // w: who won (-1: nobody); wi: nr -> games won; cr: who wears the crown; lv: nr -> lives; it: nr -> what lies in its slots;
  // rd: how many drums; nb: bullets in this one; x2: the next boom hits twice; vi: who the bullet hit; u: the slot a computer ape
  // is using; bp: the computer ape behind its pan; ev: [count, who, what] the last thing used
  const none = () => ({ ph: 'gather', el: 0, g: 0, o: [], al: [], i: 0, st: '', n: 0, c: 0, tg: -1, r: '', from: -1, w: -1, wi: {}, cr: -1, lv: {}, it: {}, rd: 0, nb: 1, x2: 0, vi: -1, u: -1, bp: -1, ev: [0, -1, 0] });
  const game = none();
  let mag = null;   // which chambers are loaded (the master's secret; a new master, who doesn't know, loads some of those that are left)
  const me = { seat: -1, out: 0, gone: false, hold: null, armed: false, pulled: -1, aimed: false, items: { L: null, R: null }, cover: false };   // items: what your hands hold from the table: { h, slot, kind, t }
  let flashT = 0, lampK = 1;
  let active = false, roomKey = null, lastWall = 0, syncT = 0, inT = 0, wasIn = null, uiT = 0, key = '', done = -1, beatT = 0, warned = -1, corpses = [];
  const pointed = { n: -1, v: -1 };   // which ape the player whose turn it is points at, as their own game sees it (their controller may sit differently in the hand)
  const turnOf = () => (game.ph === 'play' ? game.o[game.i] : -1);
  const target = () => (game.tg >= 0 ? game.tg : turnOf());   // who the barrel was pointed at
  const victim = () => (game.vi >= 0 ? game.vi : target());   // who the click, the bang or the clucking is about
  const cock = () => T.cock + T.wait * chance(game.n * 3 + 2) ** 2;   // (mostly short, now and then a long one)
  const hits = () => game.r === 'boom' || game.r === 'bounce' || game.r === 'chicken';
  // a life less: the left arm is gone (from the moment the bang is heard)
  const oneArm = (nr) => game.ph === 'play' && game.al.includes(nr) && game.lv[nr] === 1 && !(game.st === 'res' && hits() && game.vi === nr && !showing());
  const seatOf = (nr) => { const k = game.o.indexOf(nr); return k < 0 ? null : SEATS[LAYOUT[game.o.length][k]]; };
  const seated = () => me.seat >= 0 && !me.gone;
  const showing = () => game.st === 'res' && game.el >= cock();   // (the click or the bang has come)

  // ---------- the rules, on the master ----------
  const stateMsg = () => ({ k: 'rr', ...game, el: Math.round(game.el * 100) / 100 });
  function broadcast(to) { if (isMaster()) { syncT = 0; send(stateMsg(), to); } }
  function go(change) { Object.assign(game, { el: 0 }, change); applied(); broadcast(); }
  const fill = (k, from) => { const at = Array.from({ length: CHAMBERS - from }, (_, i) => i + from); mag = Array(CHAMBERS).fill(false); while (k-- > 0 && at.length) mag[at.splice((Math.random() * at.length) | 0, 1)[0]] = true; };
  const load = (k) => fill(k, 0);
  // everyone at the table gets one more thing, as long as there is room for it
  function deal(it, al, k = 1) {
    const out = {};
    for (const nr of al) { const l = (it[nr] ?? Array(SLOTS).fill(0)).slice(); for (let j = 0; j < k; j++) { const at = l.indexOf(0); if (at >= 0) l[at] = DEAL[(Math.random() * DEAL.length) | 0]; } out[nr] = l; }
    return out;
  }
  function begin() {
    const humans = players().filter((nr) => here.get(nr)).slice(0, SEATS.length), o = humans.slice();
    for (let k = 0; o.length < TABLE_FOR && k < BOTS.length; k++) o.push(BOT0 + k);
    for (let k = o.length - 1; k > 0; k--) { const j = (Math.random() * (k + 1)) | 0; [o[k], o[j]] = [o[j], o[k]]; }
    load(BULLETS[0]);
    go({ ph: 'play', g: game.g + 1, lv: Object.fromEntries(o.map((nr) => [nr, LIVES])), it: deal({}, o, 2), rd: 0, nb: BULLETS[0], x2: 0, vi: -1, u: -1, bp: -1, o, al: o.slice(), i: (Math.random() * o.length) | 0, st: 'spin', n: game.n + 1, c: 0, tg: -1, r: '', from: -1, w: -1 });
  }
  function after(i) { for (let k = 1; k <= game.o.length; k++) { const j = (i + k) % game.o.length; if (game.al.includes(game.o[j])) return j; } return i; }
  function next(respin) {   // the next ape's turn, or the end
    if (game.al.length < 2 || !game.al.some((nr) => !isBot(nr))) {
      const w = game.al.length === 1 ? game.al[0] : -1;
      go({ ph: 'end', st: '', w, vi: -1, bp: -1, cr: w, wi: w >= 0 ? { ...game.wi, [w]: (game.wi[w] ?? 0) + 1 } : game.wi });
      return;
    }
    const from = game.i, who = game.o.indexOf(respin ? game.vi : game.tg), i = who < 0 ? after(game.i) : game.al.includes(game.o[who]) ? who : after(who), clean = { n: game.n + 1, tg: -1, vi: -1, r: '', bp: -1, u: -1 };
    if (respin) { const rd = game.rd + 1, nb = BULLETS[Math.min(rd, BULLETS.length - 1)]; load(nb); go({ ...clean, st: 'spin', i, c: 0, rd, nb, x2: 0, it: deal(game.it, game.al), from: -1 }); } else go({ ...clean, st: 'pass', i, from });
  }
  const covers = new Map();   // nr -> a player's pan is between the gun and its face
  const spend = (nr, slot) => ({ ...game.it, [nr]: game.it[nr].map((k, j) => (j === slot ? 0 : k)) });
  function pulled(nr, n, tg) {
    if (game.ph !== 'play' || game.st !== 'turn' || nr !== turnOf() || n !== game.n) return;
    if (tg === nr || !game.al.includes(tg)) return;
    if (!mag || !mag.some((v, k) => v && k >= game.c)) fill(game.nb, game.c);
    if (!mag[game.c]) { go({ st: 'res', r: 'safe', c: game.c + 1, tg }); return; }
    const pan = (game.it[tg] ?? []).indexOf(PAN), back = pan >= 0 && (isBot(tg) ? game.bp === tg : !!covers.get(tg));
    hurt(back ? nr : tg, game.x2 ? 2 : 1, { r: back ? 'bounce' : 'boom', c: game.c + 1, tg, it: back ? spend(tg, pan) : game.it });
  }
  function hurt(vi, k, change) {
    const left = Math.max(0, (game.lv[vi] ?? LIVES) - k);
    go({ st: 'res', vi, lv: { ...game.lv, [vi]: left }, al: left ? game.al : game.al.filter((x) => x !== vi), ...change });
  }
  // something from the table is used up (its rules are checked on the master, and before that by whoever holds it)
  const canUse = (nr, kind) => kind === PAN || (turnOf() === nr && !(kind === BANANA && game.lv[nr] >= LIVES) && !(kind === POWDER && game.x2));
  let knows = null;   // (what a computer ape saw through its lens: { n, c, live })
  function use(nr, slot, n) {
    const kind = game.it[nr]?.[slot];
    if (game.ph !== 'play' || !kind || !canUse(nr, kind) || (kind !== PAN && (n !== game.n || (game.st !== 'turn' && game.st !== 'use')))) return;
    const change = { it: spend(nr, slot), ev: [game.ev[0] + 1, nr, kind] };
    if (kind === LENS) {
      if (!mag || !mag.some((v, k) => v && k >= game.c)) fill(game.nb, game.c);
      const live = mag[game.c];
      if (isBot(nr)) knows = { g: game.g, rd: game.rd, c: game.c, live }; else if (nr === myNr()) peeked(live); else send({ k: 'peek', v: live ? 1 : 0 }, [nr]);
    }
    if (kind === BANANA) change.lv = { ...game.lv, [nr]: LIVES };
    if (kind === POWDER) change.x2 = 1;
    if (kind === KEY) { load(game.nb); knows = null; go({ ...change, st: 'spin', c: 0, n: game.n + 1, tg: -1, from: -1, u: -1, bp: -1 }); return; }
    Object.assign(game, change, { el: game.st === 'turn' && kind !== PAN ? Math.max(0, game.el - 4) : game.el });
    applied(); broadcast();
  }
  // what a computer ape would use now (a slot, or -1)
  function botWants(nr) {
    const l = game.it[nr] ?? [], at = (k) => l.indexOf(k), sure = knows && knows.g === game.g && knows.rd === game.rd && knows.c === game.c ? knows.live : null, odds = game.nb / (CHAMBERS - game.c);
    if (at(BANANA) >= 0 && game.lv[nr] < LIVES) return at(BANANA);
    if (sure === null && at(LENS) >= 0 && odds < 1 && odds > 0.17) return at(LENS);
    if (!game.x2 && at(POWDER) >= 0 && (sure || odds >= 0.5)) return at(POWDER);
    if (sure === false && at(KEY) >= 0) return at(KEY);
    return -1;
  }
  const myMove = () => { const nr = turnOf(), u = isBot(nr) ? botWants(nr) : -1; if (u >= 0) go({ st: 'use', u }); else go({ st: 'turn', u: -1 }); };
  // a computer ape that is being aimed at may lift its pan: it has a moment to think, and so has whoever aims
  let eyeT = 0, eyed = -1, panT = 0, tomT = 6;
  function stepBotPans(dt) {
    if (game.bp >= 0) {
      if ((panT += dt) > T.pan && game.st === 'turn') { const nr = game.bp; game.bp = -1; use(nr, game.it[nr].indexOf(PAN), game.n); }
      return;
    }
    if (game.st !== 'turn') { eyed = -1; return; }
    const nr = isBot(turnOf()) ? (game.el > 1.4 ? botAim() : -1) : pointed.n === game.n ? pointed.v : -1;
    if (nr !== eyed) { eyed = nr; eyeT = 0; }
    if (!isBot(nr) || (eyeT += dt) < 0.55 || !(game.it[nr] ?? []).includes(PAN) || chance(game.n * 11 + nr) > 0.6) return;
    game.bp = nr; panT = 0;
    broadcast();
  }
  // and now and then one throws a tomato, mostly at whoever keeps the table waiting
  function stepBotTomatoes(dt) {
    if ((tomT -= dt) > 0) return;
    tomT = 5 + Math.random() * 6;
    const from = game.al.filter((nr) => isBot(nr) && nr !== turnOf() && nr !== game.bp), by = from[(Math.random() * from.length) | 0], to = game.al.filter((nr) => nr !== by), at = Math.random() < 0.6 && turnOf() !== by ? turnOf() : to[(Math.random() * to.length) | 0];
    if (by === undefined || !game.al.includes(at)) return;
    const a = headAt(by, new THREE.Vector3()), b = headAt(at, new THREE.Vector3()), s = seatOf(by);
    a.x += Math.cos(s.a) * 0.24 - Math.sin(s.a) * 0.12; a.z += -Math.sin(s.a) * 0.24 - Math.cos(s.a) * 0.12; a.y += 0.1;
    b.x += (Math.random() - 0.5) * 0.3; b.y += (Math.random() - 0.6) * 0.3; b.z += (Math.random() - 0.5) * 0.3;
    throwIt(a, tomatoes.lob(a, b, 0.42 + a.distanceTo(b) * 0.09), by);
  }
  const botPull = () => 2.9 + chance(game.n) * 1.7 + game.c * 0.12;   // s into its turn: the later in the drum, the longer it thinks
  const botAim = () => { const l = game.al.filter((x) => x !== turnOf() && x !== game.bp); return !l.length ? turnOf() : l[(chance(game.n * 7 + 1) * l.length) | 0]; };   // (every game picks the same)
  function stepRules(dt) {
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
    else if (game.st === 'pass' && game.el > T.pass) myMove();
    else if (game.st === 'use' && game.el > T.use) { const n = game.n, u = game.u; use(turnOf(), u, n); if (game.st === 'use') myMove(); }
    else if (game.st === 'turn') {
      if (isBot(turnOf())) { if (game.el > botPull()) pulled(turnOf(), game.n, botAim()); }
      else if (game.el > T.turn) hurt(turnOf(), 1, { r: 'chicken' });
    } else if (game.st === 'res' && game.el > cock() + T[game.r]) { next(game.r === 'boom' || game.r === 'bounce'); return; }
    stepBotPans(dt);
    stepBotTomatoes(dt);
  }

  // ---------- what a change of the state does here ----------
  let seen = -1;
  function applied() {
    if (game.ev[0] !== seen) { const old = seen; seen = game.ev[0]; if (old >= 0 && game.ph === 'play' && game.ev[0]) used(game.ev[1], game.ev[2]); }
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
        if (seated()) { sit(); say('RUSSIAN ROULETTE', 'TWO LIVES EACH. THE LAST APE SITTING WINS', 4, '#ffd070'); } else say('A GAME IS ON', 'YOU PLAY IN THE NEXT ONE', 4, '#ffd070');
      }
      if (game.st === 'spin') { gun.mesh.visible = true; sound('drum', _v.set(0, TABLE.h, 0), 1.1, 1, 3); }
      if (game.st === 'pass') sound('pick', _v.set(0, TABLE.h, 0), 0.5, 0.7, 2);
      if (game.st === 'turn') {
        beatT = 0;
        if (mine) { say('YOUR TURN', `GRAB THE GUN, AIM, PULL. ${oddsText()}`, 4); for (const h of G.hands) G.pulse(h, 0.6, 120); }
      }
      if (game.st === 'use') sound('pick', headAt(turnOf(), _v), 0.6, 1.2, 2);
      if (game.st === 'res' && !mine && game.r !== 'chicken') sound('cock', gun.mesh.position, 1, 1, 3);
    } else if (game.ph === 'end') {
      letGo();
      standUp();
      const w = game.w, won = w >= 0 && w === myNr();
      say(w < 0 ? 'THE HOUSE WINS' : won ? 'YOU WIN' : `${label(w)} WINS`, w < 0 ? 'NO PLAYER IS LEFT AT THE TABLE' : won ? 'THE CROWN IS YOURS' : 'THE NEXT GAME STARTS SOON', 5, won ? '#80ff90' : '#ffd070');
      if (won) for (const c of [0xffd040, 0xff5030, 0x50c0ff, 0x70e060]) W.spray(G.camera.getWorldPosition(_v).setY(_v.y + 0.5), UP, c, 9, 2.4);
      if (w >= 0) sound('win', _v.set(0, 1.2, 0), won ? 1.1 : 0.7, 1, 5);
    } else {
      letGo();
      standUp();
      clearTable();
      if (game.ph === 'start') say('NEXT GAME SOON', 'STAY IN THE DEN TO PLAY', 3, '#ffd070');
    }
  }
  function clearTable() { G.clearBodies(); corpses = []; bots.clear(); looks.clear(); tomatoes.clear(); holds.clear(); botHands.clear(); dropItems(); gun.mesh.visible = game.ph === 'play'; }
  function sit() { const s = seatOf(myNr()); backAlive(); G.HOOKS.carried = true; G.teleport(_v.copy(s.pos), s.yaw); }
  function standUp() {   // your hands push again
    if (me.seat < 0) return;
    dropItems();
    me.seat = -1;
    G.HOOKS.carried = false;
    if (me.gone) { me.gone = false; backAlive(); toFloor(); }
  }
  const oddsText = () => { const n = CHAMBERS - game.c; return game.nb >= n ? 'IT IS LOADED!' : `${game.nb} IN ${n}${game.x2 ? ', HITS TWICE' : ''}`; };
  function used(nr, kind) {   // everyone sees and hears it
    const mine = nr === myNr(), at = headAt(nr, new THREE.Vector3());
    if (kind === LENS) sound('spot', at, 0.7, 1, 2);
    if (kind === BANANA) { sound('munch', at, 1.2, 1, 3); W.spray(at, UP, 0xf2cf2e, 10, 1.6); if (mine) say('MMM', 'YOUR ARM IS BACK', 2, '#80ff90'); }
    if (kind === POWDER) { sound('pick', gun.mesh.position, 1, 0.6, 3); W.spray(gun.mesh.position, UP, 0xff5030, 12, 1.4); say('GUNPOWDER', 'THE NEXT BOOM HITS TWICE', 2.2, '#ff7040'); }
    if (kind === KEY) { sound('cock', gun.mesh.position, 1, 1.3, 3); if (mine) say('NEW DRUM', 'LOADED AND SPUN AGAIN', 1.8, '#ffd070'); }
    if (kind === PAN) sound('clang', at, 0.35, 1.5, 2);
  }
  function peeked(live) { say(live ? 'LOADED' : 'EMPTY', live ? 'THIS ONE GOES BOOM' : 'THIS ONE ONLY CLICKS', 3.5, live ? '#ff4a30' : '#80ff90'); }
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
      if (mine) say('CLICK', 'THE GUN IS YOURS NOW', 2, '#80ff90');
      else if (turnOf() === myNr()) say('CLICK', `${label(nr)} GETS THE GUN`, 2, '#ffd070');
      if (mine || turnOf() === myNr()) { for (const h of G.hands) G.pulse(h, 0.5, 60); }
      return;
    }
    const out = !game.al.includes(nr);
    if (game.r === 'chicken') {
      sound('cluck', at, 1.4, 1, 5);
      for (let k = 0; k < 3; k++) W.spray(at, UP, [0xffffff, 0xf0e8d0, 0xffd070][k], 8, 2);
      if (!out) popArm(nr);
      if (mine) { letGo(); say('CHICKEN', out ? 'TOO SLOW. YOU ARE OUT' : 'TOO SLOW. THAT COSTS AN ARM', 3, '#ffd070'); if (out) { me.gone = true; standUp(); } } else if (out) looks.set(nr, Infinity);
      return;
    }
    gun.mesh.updateWorldMatrix(true, false);
    const o = MUZZLE.clone().applyMatrix4(gun.mesh.matrixWorld), d = new THREE.Vector3(0, 0, -1).transformDirection(gun.mesh.matrixWorld);
    W.flash(o, d, 0.42);
    sound('pistol', o, 1.5, 0.8, 5);
    sound('pop', at, 1.6, 1, 4);
    for (const c of [0xffd040, 0xff5030, 0x50c0ff, 0x70e060]) W.spray(at, UP, c, 7, 3.2);   // (a party popper of a gun)
    if (game.r === 'bounce') {   // off the pan and back
      const pan = headAt(game.tg, new THREE.Vector3());
      sound('clang', pan, 1.6, 1, 5);
      W.spray(pan.addScaledVector(d, -0.25), d.negate(), 0xffe080, 16, 4);
      if (game.tg === myNr()) { say('CLANG', `${label(nr)} GOT IT BACK`, 2.6, '#80ff90'); for (const h of G.hands) G.pulse(h, 1, 200); }
    }
    flashT = 1;
    if (!out) {
      popArm(nr);
      if (mine) { redOut.visible = true; redOut.material.opacity = 0.6; for (const h of G.hands) G.pulse(h, 1, 300); say(game.r === 'bounce' ? 'IT BOUNCED BACK' : 'OUCH', 'ONE ARM LEFT. THE NEXT ONE IS YOUR HEAD', 3, '#ff4a30'); }
      else if (turnOf() === myNr() && game.r === 'boom') say('BOOM', `${label(nr)} LOSES AN ARM`, 2.2, '#ffd070');
      return;
    }
    popHead(nr, at, d);
    looks.set(nr, isBot(nr) ? Infinity : T.out + 0.5);
    if (isBot(nr)) { bots.remove(nr); botHands.delete(nr); }   // (the body on the floor is what's left of it)
    if (mine) {
      letGo();
      me.gone = true; me.out = T.out;
      G.setPlayerLook({ visible: false });
      redOut.visible = true; redOut.material.opacity = 0.85;
      for (const h of G.hands) G.pulse(h, 1, 350);
      say('BOOM', game.r === 'bounce' ? 'YOUR OWN BULLET GOT YOU' : `${label(turnOf())} GOT YOU`, T.out, '#ff4a30');
    } else if (turnOf() === myNr()) say('BOOM', `${label(nr)} IS OUT`, 2.5, '#ffd070');
  }
  // the left arm comes off at the shoulder and lands somewhere on the floor
  function popArm(nr) {
    const s = seatOf(nr), at = headAt(nr, new THREE.Vector3()), id = 600000 + (game.n % 90000), b = G.spawnApe(at.x, s?.pos.y ?? 0, at.z, id, { yaw: (s?.a ?? 0) + Math.PI, color: coatOf(nr) }), piece = (n) => b.pieces.find((p) => p.name === n);
    const hand = piece('hand_L'), chest = piece('torso_L'), up = at.y - piece('head_L').node.getWorldPosition(_v).y;
    b.obj.position.y += up; b.obj.updateMatrixWorld(true);
    G.ragFromNodes(b);
    b.pinned = false; b.sleeping = false;
    G.ripApe(b, null, null, hand, chest, { remote: true });
    for (const x of G.bodies.slice()) if (x.ape?.id === id && !x.pieces?.includes(hand)) { G.disposeApe(x); G.removeBody(x); }
    const arm = G.bodies.find((x) => x.pieces?.includes(hand)), a = s?.a ?? 0, kick = _v.set(-Math.cos(a) * 1.5 + Math.sin(a) * 0.8, 2.6, Math.sin(a) * 1.5 + Math.cos(a) * 0.8);
    if (arm) { for (const L of arm.rag?.links ?? []) L.v?.add(kick); arm.vel?.add(kick); arm.bleed = 6; }
    G.emitBlood(_v2.set(at.x - Math.cos(a) * 0.16, at.y - 0.2, at.z + Math.sin(a) * 0.16), UP, 24, 2.4, 1);
    corpses.push(id);
    tidy();
  }
  const tidy = () => { while (corpses.length > 4) { const old = corpses.shift(); for (const x of G.bodies.slice()) if (x.ape?.id === old && !x.primary && !x.netHeld) { G.disposeApe(x); G.removeBody(x); } } };
  // a raw stump where it was, bleeding for a while
  const STUMP = new THREE.SphereGeometry(0.045, 12, 8).scale(1, 0.8, 1), stumps = new Map();
  function stepStumps(dt) {
    for (const nr of game.o) {
      let st = stumps.get(nr);
      if (oneArm(nr) && !st) {
        const A = nr === myNr() ? G.playerApe && { chest: G.playerApe.chest, upper: G.playerApe.sides.L.upper.bone } : (() => { const a = (isBot(nr) ? bots.apes.players.get(nr) : G.NET.remote?.(nr))?.ape; return a && { chest: a.bones.chest, upper: a.bones.upperarm_L }; })();
        if (!A?.chest || !A.upper) continue;
        A.chest.updateWorldMatrix(true, false); A.upper.updateWorldMatrix(true, false);
        st = { mesh: new THREE.Mesh(STUMP, G.fleshMat), upper: A.upper, t: 0, next: 0 };
        st.mesh.position.copy(A.chest.worldToLocal(A.upper.getWorldPosition(_v)));
        st.mesh.scale.setScalar(1 / Math.max(1e-3, A.chest.getWorldScale(_v2).x));
        A.chest.add(st.mesh);
        stumps.set(nr, st);
      }
      if (st && (st.t += dt) < 12 && (st.next -= dt) < 0) { st.next = st.t < 4 ? 0.15 : 0.9; G.emitBlood(st.upper.getWorldPosition(_v), _v2.set(0, 0.8, 0), st.t < 4 ? 3 : 2, st.t < 4 ? 1.3 : 0.6, 0.5); }
    }
    for (const [nr, st] of stumps) if (!oneArm(nr)) { st.mesh.removeFromParent(); stumps.delete(nr); }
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
    tidy();
  }

  // ---------- the gun: on the table, or in somebody's hand ----------
  const lie = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  function spot(k, outP, outQ, r = 0.52) {   // lying in front of the k-th ape, its grip to them (-1: in the middle)
    const s = k >= 0 && game.o.length ? SEATS[LAYOUT[game.o.length][k]] : null, a = s?.a ?? 0;
    outP.set(s ? Math.sin(a) * r : 0, TABLE.h + 0.045, s ? Math.cos(a) * r : 0);
    outQ.setFromAxisAngle(UP, a).multiply(lie);
  }
  const hold0 = new THREE.Vector3(), holdQ = new THREE.Quaternion();
  function fistFrame(gripP, gripQ, tilt, side, P, Q) {   // a thing held like the gun, from where a hand's grip is
    W.gripQuat('pistol', holdQ, tilt, side); W.gripPos('pistol', hold0);
    P.copy(hold0).applyQuaternion(gripQ).add(gripP);
    Q.copy(gripQ).multiply(holdQ);
  }
  const inFist = (gripP, gripQ, tilt, side) => fistFrame(gripP, gripQ, tilt, side, gun.mesh.position, gun.mesh.quaternion);
  const handSide = (h) => (h.handedness === 'left' ? 'L' : 'R');
  const myTurn = () => game.st === 'turn' && turnOf() === myNr() && seated() && me.pulled !== game.n;
  const handOf = (h) => h.grip.getWorldPosition(new THREE.Vector3());
  // where a slot is on the table, and how what is in it lies there: its top to the middle, its handle to whose it is
  function slotAt(nr, slot, P, Q = _q2) {
    const s = seatOf(nr), d = ITEMS[game.it[nr]?.[slot]] ?? ITEMS[1], a = s.a + [0.4, -0.4, 0.75][slot], rr = [0.5, 0.5, 0.34][slot];
    P.set(Math.sin(a) * rr, TABLE.h + 0.004 + d.lift, Math.cos(a) * rr);
    Q.setFromAxisAngle(UP, s.a).multiply(FLAT);
    return P;
  }
  const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  function onGrab(h) {
    if (!active) return false;
    const S = handSide(h), at = h.pos;
    if (me.items[S] || me.hold?.h === h) return true;
    if (game.ph === 'play' && seated()) {   // the nearest: the gun, or what is yours on the table
      let slot = -1, best = 0.17;
      (game.it[myNr()] ?? []).forEach((k, j) => { if (!k || Object.values(me.items).some((x) => x?.slot === j)) return; const d = slotAt(myNr(), j, _v).distanceTo(at); if (d < best) { best = d; slot = j; } });
      const gunD = me.hold ? 9 : at.distanceTo(gun.mesh.position);
      if (gunD < REACH && gunD < best + 0.02) {
        if (!myTurn()) { if (game.st !== 'res') say('NOT YOUR TURN', `${label(turnOf())} HAS THE GUN`, 1.5, '#ffb040'); return true; }
        me.hold = { h, S, ...W.rayTilt(h) };
        me.armed = false;
        G.pulse(h, 0.6, 60);
        sound('pick', at, 0.8, 1, 1.5);
        return true;
      }
      if (slot >= 0) {
        const kind = game.it[myNr()][slot], d = ITEMS[kind];
        me.items[S] = { h, slot, kind, t: 0, ...W.rayTilt(h) };
        tellHold(S, slot);
        G.pulse(h, 0.5, 40);
        sound('pick', at, 0.6, 1.3, 1.5);
        if (kind !== PAN && !myTurn()) say(d.name, `${d.does}. ON YOUR TURN`, 2.4, '#ffd070'); else say(d.name, d.how, 2.4, '#ffd070');
        return true;
      }
    }
    if (BUCKETS.some((b) => b.distanceTo(at) < 0.24)) {
      me.items[S] = { h, slot: TOMATO, kind: 0, t: 0, trail: [] };
      tellHold(S, TOMATO);
      G.pulse(h, 0.4, 40);
      sound('munch', at, 0.3, 1.6, 1);
      return true;
    }
    return false;
  }
  function tellHold(S, v) { send({ k: 'hold', s: S, v }); }
  function dropItem(S) { if (!me.items[S]) return; me.items[S] = null; tellHold(S, -1); }
  function dropItems() { dropItem('L'); dropItem('R'); }
  function letGo() { me.hold = null; me.aimed = false; }
  function onRelease(h) {
    const S = handSide(h), I = me.items[S];
    if (I?.h === h) {
      if (I.slot === TOMATO) {
        const p = handOf(h), a = I.trail[0], b = I.trail[I.trail.length - 1], v = a && b && b.t - a.t > 0.01 ? b.p.clone().sub(a.p).divideScalar(b.t - a.t).multiplyScalar(1.35).clampLength(0, 13) : new THREE.Vector3();
        throwIt(p, v, myNr());
      } else if (I.kind === PAN) useMine(S);   // (once it was up it is spent)
      dropItem(S);
      return true;
    }
    if (me.hold?.h !== h) return false;
    if (!(game.st === 'res' && !showing()) && !(me.pulled === game.n && game.st === 'turn')) letGo(); else me.hold.drop = true;
    return true;
  }
  function useMine(S) {
    const I = me.items[S];
    if (!I || I.kind === undefined || game.it[myNr()]?.[I.slot] !== I.kind) return;
    away.set(`${myNr()}:${I.slot}`, 1.2);
    if (isMaster()) use(myNr(), I.slot, game.n); else send({ k: 'use', i: I.slot, n: game.n });
  }
  const away = new Map();   // (used here, and the master hasn't said so yet: not drawn on the table for a moment)
  const itemP = new THREE.Vector3(), itemQ = new THREE.Quaternion();
  function stepMyItems(dt) {
    for (const [k, t] of away) if (t > dt) away.set(k, t - dt); else away.delete(k);
    let cover = false;
    for (const S of ['L', 'R']) {
      const I = me.items[S];
      if (!I) continue;
      I.t += dt;
      if (!I.h.source || (S === 'L' && G.LOST_ARMS.L)) { dropItem(S); continue; }
      const p = handOf(I.h);
      if (I.slot === TOMATO) { I.trail.push({ p, t: performance.now() / 1000 }); while (I.trail.length > 2 && I.trail[I.trail.length - 1].t - I.trail[0].t > 0.09) I.trail.shift(); continue; }
      if (!seated() || game.ph !== 'play' || game.it[myNr()]?.[I.slot] !== I.kind) { dropItem(S); continue; }
      I.h.grip.updateWorldMatrix(true, false); I.h.grip.matrixWorld.decompose(_v, _q, _s); fistFrame(_v, _q, I.tilt, I.side, itemP, itemQ);
      const eye = G.camera.getWorldPosition(new THREE.Vector3()), d = ITEMS[I.kind];
      if (I.kind === PAN) {
        const left = T.pan - I.t;
        if ((I.beep = (I.beep ?? 0) - dt) < 0) { I.beep = 0.12 + left * 0.14; G.pulse(I.h, 0.3 + 0.6 * (1 - left / T.pan), 30); sound('hot', p, 0.4, 1 + 0.5 * (1 - left / T.pan), 1); }
        // between the muzzle and your face? (or right in front of it, if the gun isn't up yet)
        const plate = _v.set(0, PAN_MID, 0).applyQuaternion(itemQ).add(itemP), o = _v2.copy(gun.mesh.position), way = _d.copy(eye).sub(o), k = clamp(plate.clone().sub(o).dot(way) / way.lengthSq(), 0, 1);
        cover = k > 0.3 && o.addScaledVector(way, k).distanceTo(plate) < 0.22;
        if (left <= 0) { useMine(S); dropItem(S); say('TOO HOT', 'YOU DROP THE PAN', 1.6, '#ffb040'); }
        continue;
      }
      if (I.t < 0.3) continue;
      const mid = _v.set(0, d.mid, 0).applyQuaternion(itemQ).add(itemP), near = d.to === 'face' ? mid.distanceTo(_v2.copy(eye).setY(eye.y - 0.05)) < 0.24 : mid.distanceTo(gun.mesh.position) < 0.15;
      if (!near) { I.told = false; continue; }
      if (I.told) continue;
      I.told = true;
      if (!myTurn()) { say('NOT YET', 'ON YOUR TURN', 1.4, '#ffb040'); continue; }
      if (!canUse(myNr(), I.kind)) { say(I.kind === BANANA ? 'NOT HUNGRY' : 'ENOUGH POWDER', I.kind === BANANA ? 'YOU STILL HAVE BOTH ARMS' : 'IT HITS TWICE ALREADY', 1.6, '#ffb040'); continue; }
      G.pulse(I.h, 0.8, 80);
      useMine(S); dropItem(S);
    }
    if (cover !== me.cover) { me.cover = cover; if (isMaster()) covers.set(myNr(), cover); else send({ k: 'cov', v: cover ? 1 : 0 }); }
  }

  // ---------- tomatoes ----------
  let splats = 0;   // (that hit you: for the net test)
  const tomatoes = createTomatoes({
    items: things, room: ROOM, table: TABLE,
    heads: () => [...new Set([...game.al, ...players()])].filter((nr) => !looks.has(nr) && (nr !== myNr() || (!me.out && G.renderer.xr.isPresenting)) && (isBot(nr) ? bots.apes.players.get(nr) : nr === myNr() || G.NET.remote?.(nr)?.group.visible)).map((nr) => [nr, headAt(nr, new THREE.Vector3())]),
    splat: (at, n) => { sound('splat', at, 0.9, 0.9 + Math.random() * 0.25, 3); W.spray(at, n, 0xe03020, 9, 1.8); W.spray(at, n, 0xf0c060, 3, 1.5); },
    hit: (nr, at, by, face) => {
      const B = botHands.get(nr);
      if (B) B.hit = 1;
      if (nr !== myNr()) { if (by === myNr()) for (const h of G.hands) G.pulse(h, 0.3, 40); return; }
      splats++;
      for (const h of G.hands) G.pulse(h, 0.6, 90);
      if (face) { redOut.visible = true; redOut.material.opacity = Math.max(redOut.material.opacity, 0.5); }
    },
  });
  function throwIt(p, v, by) { const n3 = (q) => [q.x, q.y, q.z].map((x) => Math.round(x * 1000)); flung(p, v, by); send({ k: 'tom', p: n3(p), v: n3(v), b: by }); }
  function flung(p, v, by) { tomatoes.toss(p, v, by); const B = botHands.get(by); if (B) B.fling = 0.45; sound('swing', p, 0.5, 1.4, 1); }

  // ---------- everything but the gun, drawn where it is ----------
  const holds = new Map();   // nr -> { L, R }: what another player has in its hands (a slot, TOMATO, or -1)
  function drawThings(dt) {
    things.begin();
    const taken = new Set(away.keys());
    const inHand = (nr, S, v, gp, gq, tilt, side) => {
      if (v === TOMATO) { things.put('tomato', _v.set(0, 0, -0.03).applyQuaternion(gq).add(gp), gq); return; }
      const kind = game.it[nr]?.[v];
      if (!kind || taken.has(`${nr}:${v}`)) return;
      taken.add(`${nr}:${v}`);
      fistFrame(gp, gq, tilt, side, itemP, itemQ);
      things.put(kind, itemP, itemQ);
    };
    for (const S of ['L', 'R']) { const I = me.items[S]; if (!I) continue; I.h.grip.updateWorldMatrix(true, false); I.h.grip.matrixWorld.decompose(_p0, _q0, _s); inHand(myNr(), S, I.slot, _p0, _q0, I.tilt, I.side); }
    for (const [nr, H] of holds) { const p = G.NET.remote?.(nr); if (p?.group.visible && p.hands && p.handQ) for (const S of ['L', 'R']) if (H[S] >= 0) inHand(nr, S, H[S], p.hands[S], p.handQ[S]); }
    for (const [nr, B] of botHands) if (B.item >= 0) inHand(nr, 'R', B.item, B.R.p, B.R.q);
    if (game.ph === 'play') for (const nr of game.al) (game.it[nr] ?? []).forEach((kind, j) => {
      if (!kind || taken.has(`${nr}:${j}`)) return;
      slotAt(nr, j, itemP, itemQ);
      itemP.addScaledVector(_v.set(0, 1, 0).applyQuaternion(itemQ), -ITEMS[kind].mid);   // (its middle on the slot)
      things.put(kind, itemP, itemQ);
    });
    const c = game.cr, who = c >= 0 && c !== myNr() && !looks.has(c) ? (isBot(c) ? bots.apes.players.get(c) : G.NET.remote?.(c)) : null;   // (your own would only be in your way)
    if (who?.group.visible) things.put('crown', _v.set(0, 0.125, 0.065).applyQuaternion(who.head.quaternion).add(who.head.position), who.head.quaternion);
    tomatoes.step(dt);
    things.end();
  }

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
    if (!H.h.source || turnOf() !== myNr() || (game.st !== 'turn' && game.st !== 'res') || (H.S === 'L' && G.LOST_ARMS.L) || (showing() && (H.drop || game.el > cock() + 0.9))) { letGo(); return; }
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
      else if (nr !== myNr()) { const p = G.NET.remote?.(nr), a = awOf(nr), S = (a & 63) === GUN ? 'L' : ((a >> 6) & 63) === GUN ? 'R' : null; if (S && p?.hands && p.handQ) { inFist(p.hands[S], p.handQ[S]); held = true; } }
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
    const cocked = (game.st === 'res' && el < cock() && game.r !== 'chicken') || (me.pulled === game.n && game.st === 'turn');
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
      const s = seatOf(nr), ck = cock(), one = oneArm(nr), ph = (nr - BOT0) * 2.1, mine = turnOf() === nr, el = game.el, won = game.ph === 'end' && game.w === nr;
      out.set(Math.sin(s.a), 0, Math.cos(s.a)); side.set(Math.cos(s.a), 0, -Math.sin(s.a));   // away from the table; to its right
      let B = botHands.get(nr);
      if (!B) botHands.set(nr, B = { L: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, R: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, look: new THREE.Quaternion().setFromAxisAngle(UP, s.yaw), curl: [0.15, 0.2, 0.1, 0.15, 0.2, 0.1], has: false, item: -1, hit: 0, fling: 0, pan: 0 });
      B.hit = Math.max(0, B.hit - dt * 1.6); B.fling = Math.max(0, B.fling - dt); B.pan += ((game.bp === nr ? 1 : 0) - B.pan) * Math.min(1, dt * 12);
      const fear = mine && game.st === 'turn' ? clamp((el - 1.6) / 2, 0, 1) * (0.4 + game.c * 0.14) : 0;
      const head = new THREE.Vector3().copy(s.pos); head.y += 0.8 + Math.sin(clock * 1.3 + ph) * 0.006; head.addScaledVector(out, -0.02 + Math.sin(clock * 0.7 + ph) * 0.012);
      head.x += Math.sin(clock * 47) * 0.0025 * fear; head.y += Math.sin(clock * 53 + 1) * 0.0025 * fear;
      const flinch = game.st === 'res' && (game.r === 'boom' || game.r === 'bounce') && showing() ? Math.exp(-(el - ck) * 2.2) : 0;
      const shot = game.st === 'res' && target() === nr;   // (it had the barrel at it)
      if (flinch && !shot) head.addScaledVector(out, 0.08 * flinch);
      if (B.hit) { head.addScaledVector(out, 0.07 * B.hit); head.addScaledVector(side, Math.sin(clock * 34) * 0.02 * B.hit); }   // (a tomato)
      if (won) head.y += Math.abs(Math.sin(clock * 7)) * 0.05;
      // where it looks: at whoever has the gun; with the gun itself, across the table
      if (mine && (game.st === 'turn' || game.st === 'res') && el > 1.2) headAt(game.tg >= 0 ? game.tg : botAim(), _v); else if (mine || game.ph !== 'play') _v.set(0, head.y - 0.12, 0).addScaledVector(side, Math.sin(clock * 0.6 + ph) * 0.3); else if (game.st === 'spin' || game.st === 'pass') _v.copy(gun.mesh.position); else headAt(turnOf(), _v);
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
      B.has = false; B.item = -1;
      if (B.fling && !(mine && game.st !== 'spin')) {   // its arm goes over with the tomato
        const k = 1 - B.fling / 0.45;
        _p0.copy(head).addScaledVector(side, 0.24).addScaledVector(out, 0.1 - 0.45 * k); _p0.y += 0.16 - 0.3 * k * k;
        B.R.p.lerp(_p0, Math.sin(Math.PI * Math.min(1, k * 0.9 + 0.1)));
      }
      const toFist = (P0, Q0, P, Q) => { W.gripQuat('pistol', holdQ); W.gripPos('pistol', hold0); Q.copy(Q0).multiply(_q2.copy(holdQ).invert()); P.copy(P0).sub(_v2.copy(hold0).applyQuaternion(Q)); };
      if (B.pan > 0.02 && (game.it[nr] ?? []).includes(PAN)) {   // the pan before its face, turned to the gun
        B.item = game.it[nr].indexOf(PAN);
        bz.copy(head).sub(gun.mesh.position).setY(0).normalize(); bx.crossVectors(UP, bz); basis(_q1, bx, UP, bz);
        _p1.copy(head).addScaledVector(bz, -0.24); _p1.y -= PAN_MID + 0.01;
        toFist(_p1, _q1, _p0, _q0);
        B.R.p.lerp(_p0, B.pan); B.R.q.slerp(_q0, B.pan);
      }
      if (mine && game.st === 'use') {   // takes a thing, brings it to its face or to the gun, and puts its hand down again
        const d = ITEMS[game.it[nr]?.[game.u]] ?? ITEMS[1], a = smoothstep(el, 0, 0.35), b = smoothstep(el, 0.45, 0.85);
        slotAt(nr, game.u, _p1, _q1); _p1.addScaledVector(_v.set(0, 1, 0).applyQuaternion(_q1), -d.mid);
        toFist(_p1, _q1, _p0, _q0); B.R.p.lerp(_p0, a); B.R.q.slerp(_q0, a);
        basis(_q1, side, UP, out);
        if (d.to === 'face') { _p1.copy(head).addScaledVector(out, -0.17); _p1.y -= d === ITEMS[LENS] ? 0.12 : 0.1; } else { spot(game.i, _p1, _q2); _p1.y += 0.1; _p1.addScaledVector(out, 0.03); }
        toFist(_p1, _q1, _p0, _q0); B.R.p.lerp(_p0, b); B.R.q.slerp(_q0, b);
        if (el > 0.32) B.item = game.u;
      }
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
          const b = game.r === 'safe' ? 1 - smoothstep(el, ck + 0.45, ck + 1.15) : 1;
          _p0.copy(B.R.p); _q0.copy(B.R.q);
          B.R.p.copy(_p1).lerp(upP, b); B.R.q.copy(_q1).slerp(upQ, b);
          const c2 = smoothstep(el, ck + 1.2, ck + 1.6); B.R.p.lerp(_p0, c2); B.R.q.slerp(_q0, c2);
          B.has = el < ck + 1.18;
        }
      }
      const fist = [0.38, 0.9, 0.85], open = [0.12, 0.18, 0.1], want = B.has || B.item >= 0 || won ? fist : open;
      for (let k = 0; k < 6; k++) B.curl[k] += ((k < 3 && !won ? open[k] : want[k % 3]) - B.curl[k]) * Math.min(1, dt * 14);
      if (B.has && game.st === 'res') B.curl[3] = 0.7;
      const relief = shot && game.r === 'safe' && showing() ? Math.sin(Math.PI * clamp((el - ck) / 1, 0, 1)) : 0;
      poses.set(nr, { hp: head, hq: B.look, yaw: s.yaw, grip: B, curl: B.curl, lost: one, jaw: Math.max(B.hit * 0.8, mine && game.st === 'use' && game.it[nr]?.[game.u] === BANANA && el > 0.8 ? 0.4 + 0.4 * Math.sin(el * 24) : 0, flinch * (mine ? 0 : 0.9), relief * 0.6, won ? 0.7 : 0, fear > 0.5 ? 0.15 : 0, shot && !showing() ? 0.5 : 0) });
    }
    bots.step(dt, poses);
  }

  // ---------- the board, the plate on the table ----------
  function drawBoards() {
    const s = Math.max(0, Math.ceil((game.ph === 'start' ? T.start : T.turn) - game.el)), ps = players(), nr = turnOf();
    const list = game.o.length ? game.o : ps.filter((x) => here.get(x)), row = (x) => ({ name: label(x), color: coatOf(x), me: x === myNr(), out: game.o.length > 0 && !game.al.includes(x) && !(x === victim() && game.st === 'res' && !showing()), turn: x === nr, wins: game.wi[x] ?? 0, lives: game.ph === 'play' ? (game.lv[x] ?? 0) + (x === game.vi && game.st === 'res' && !showing() ? (game.x2 && game.r !== 'chicken' ? 2 : 1) : 0) : 0 });
    const name = nr === myNr() ? 'YOUR TURN' : `${label(nr)}'S TURN`;
    den.drawBoard({ list: list.map(row), ...(game.ph === 'gather' ? { title: 'RUSSIAN ROULETTE', sub: 'PUT YOUR HEADSET ON TO PLAY' }
      : game.ph === 'start' ? { title: `NEXT GAME IN ${s}`, sub: `${list.length} OF 6 STOOLS TAKEN. COMPUTER APES FILL UP` }
        : game.ph === 'end' ? { title: game.w < 0 ? 'THE HOUSE WINS' : game.w === myNr() ? 'YOU WIN' : `${label(game.w)} WINS`, sub: game.w < 0 ? 'NO PLAYER IS LEFT' : 'AND WEARS THE CROWN', color: '#80ff90' }
          : game.st === 'spin' ? { title: 'SPINNING THE DRUM', sub: `SIX CHAMBERS, ${['', 'ONE', 'TWO', 'THREE'][game.nb]} LOADED` }
            : showing() ? { title: { boom: 'BOOM', safe: 'CLICK', bounce: 'CLANG', chicken: 'CHICKEN' }[game.r], color: game.r === 'safe' ? '#80ff90' : '#ff5030',
              sub: game.r === 'safe' ? `${label(target())}: SAFE` : `${label(victim())}: ${game.al.includes(victim()) ? 'AN ARM LESS' : 'OUT'}${game.r === 'bounce' ? ', OFF THE PAN' : ''}` }
              : game.st === 'use' ? { title: name, sub: `${label(nr)} USES THE ${ITEMS[game.it[nr]?.[game.u]]?.name ?? '...'}`, color: '#ff8a50' }
                : { title: name, sub: `${oddsText()}${game.st === 'turn' && !isBot(nr) ? `   ${s} S LEFT` : ''}`, color: '#ff8a50' }) });
    den.drawRules();
    den.drawDial(game.st === 'res' && !showing() ? game.c - 1 : game.c, game.ph === 'play', game.nb, !!game.x2);
  }

  // ---------- messages ----------
  function onMessage(d, from) {
    if (!active || !d) return;
    const r = roster();
    if (d.k === 'rr') {
      if (!r || from !== r.master || isMaster() || !Array.isArray(d.o) || d.o.length > SEATS.length) return;
      for (const f in game) if (d[f] !== undefined) game[f] = d[f];
      mag = null;
      applied();
    } else if (d.k === 'in') here.set(from, !!d.v);
    else if (d.k === 'aim') { if (from === turnOf() && game.al.includes(d.v)) Object.assign(pointed, { n: d.n, v: d.v }); else pointed.v = -1; }
    else if (d.k === 'hold') { if (d.s === 'L' || d.s === 'R') { const H = holds.get(from) ?? { L: -1, R: -1 }; H[d.s] = d.v | 0; holds.set(from, H); } }
    else if (d.k === 'tom') { if ([d.p, d.v].every((a) => Array.isArray(a) && a.length === 3 && a.every((x) => Math.abs(x) < 3e4)) && (d.b === from || (from === r?.master && isBot(d.b)))) flung(new THREE.Vector3(...d.p).divideScalar(1000), new THREE.Vector3(...d.v).divideScalar(1000), d.b); }
    else if (d.k === 'peek') { if (from === r?.master) peeked(!!d.v); }
    else if (d.k === 'cov') { if (isMaster()) covers.set(from, !!d.v); }
    else if (d.k === 'use') { if (isMaster()) use(from, d.i, d.n); }
    else if (d.k === 'pull') { if (isMaster()) pulled(from, d.n, d.v); }
    else if (d.k === 'hi') { sayIn(from); broadcast([from]); }
  }
  const sayIn = (to) => send({ k: 'in', v: G.renderer.xr.isPresenting ? 1 : 0 }, to ? [to] : undefined);

  // ---------- enter, leave, every frame ----------
  function fresh() {
    letGo();
    Object.assign(game, none());
    Object.assign(me, { seat: -1, out: 0, gone: false, pulled: -1, g: 0 });
    mag = null; knows = null; seen = -1; covers.clear(); key = ''; done = -1; warned = -1; uiT = 0;
    here.clear();
    G.HOOKS.carried = false;
    G.LOST_ARMS.L = false;
    backAlive();
    clearTable();
    stepStumps(0);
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
    stepRules(dt);
    if (game.st === 'res' && showing() && done !== game.n) { done = game.n; uiT = 0; outcome(); }
    for (const [nr, t] of looks) if (t - dt > 0) looks.set(nr, t - dt); else looks.delete(nr);
    if (redOut.visible && (redOut.material.opacity -= dt * 0.3) <= 0) redOut.visible = false;
    if (me.gone && me.out > 0 && (me.out -= dt) <= 0) { me.gone = true; standUp(); }   // back on your feet, to watch the rest
    G.HOOKS.carried = seated() || me.out > 0;   // (sitting: your hands don't push you off the stool, and it holds you)
    if (game.st === 'turn' && game.ph === 'play') {   // a heart, faster with every chamber: loud in your own ears
      beatT -= dt;
      if (beatT <= 0) { beatT = 1.05 - game.c * 0.11; const mine = turnOf() === myNr(); sound('heart', mine ? G.camera.getWorldPosition(_v) : headAt(turnOf(), _v), mine ? 0.9 : 0.5, 1, 2); if (me.hold) G.pulse(me.hold.h, 0.15 + game.c * 0.08, 40); }
      if (turnOf() === myNr() && warned !== game.n && T.turn - game.el < 8) { warned = game.n; say('8 SECONDS', 'PULL IT OR IT COSTS YOU AN ARM', 3, '#ffb040'); }
    }
    G.LOST_ARMS.L = seated() && oneArm(myNr());
    stepMyItems(dt);
    stepMyGun(dt);
    // the lamp goes down while somebody has a barrel at them, and flares with the bang
    flashT = Math.max(0, flashT - dt * 3);
    lampK += ((game.ph === 'play' && (game.st === 'turn' || game.st === 'res') && !showing() ? 0.5 : 1) - lampK) * Math.min(1, dt * 2.5);
    G.lamp.intensity = den.lights[0][4] * G.settings.brightness * (lampK + flashT * 1.2);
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
    stepStumps(dt);
    drawThings(dt);
    for (const nr of [...holds.keys()]) if (!players().includes(nr)) holds.delete(nr);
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
    handGrip: (h) => (me.hold?.h === h || me.items[handSide(h)]?.h === h ? { index: 0.38, big: 0.9, thumb: 0.85 } : null),
    torchHand: () => (me.hold?.S === 'R' ? G.hands.find((h) => h.handedness === 'left') ?? null : null),
    pose: () => (active ? (me.hold ? (me.hold.S === 'L' ? GUN : GUN * 64) : 0) + (me.out > 0 ? AW.dead : 0) : 0),
    debug: { game, me, here, T, den, gun, bots, begin, pulled, turnOf, botAim, arrow, pointed, aimedAcross, seatOf, sound, use, slotAt, holds, covers, tomatoes, things, throwIt, buckets: BUCKETS, get splats() { return splats; }, panAt: () => new THREE.Vector3(0, PAN_MID, 0).applyQuaternion(itemQ).add(itemP), get mag() { return mag; }, set loaded(v) { mag = Array.from({ length: CHAMBERS }, (_, k) => k === v); }, get loaded() { return mag?.indexOf(true) ?? -1; } },
  };
}
