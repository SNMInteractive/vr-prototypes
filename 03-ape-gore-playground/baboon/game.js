// The baboon game: two maps (lair.js, Bonegrin's woods; crypt.js, the Sunken Crypt), two monsters (monsters.js).
//
// A wheel at the spawn picks the map first (Shady: "make it spin a wheel to pick the map"), then everybody is on it.
// The wheel, the board, the scanner's table and the way back stand on both maps in the same places (`stage`).
//
// Alone in the map (offline, or the only ape in your room): the map's own monster is the computer. It breathes in
// the dark and wanders. It has to see you (in front of it, nothing in the way) or hear you (close by, or
// running near it): then it comes to look, rears up with a hoot, and gallops at you on its knuckles, leaving
// bloody hand prints, and rips you apart. You come back at the spawn a few seconds later.
//
// Two to twenty apes in the room: a game runs by itself. After the map the wheel spins again and picks one ape to
// be the baboon. That ape becomes the monster they have equipped (wallet.js, the store in the lobby) (bigger, longer arms, a giant's eyes) in its den at the far
// end, and everyone else runs. Only the baboon can rip anything apart: grab an ape and it is torn apart
// there (grab the head: off it comes; a hand: the arm; the body: in half). Torn apes come back as
// see-through ghosts until the next round. The baboon wins when every ape is torn apart; the apes win
// if anyone is still whole after three minutes. Then the wheel spins again.
//
// The room's master client keeps the clock and the rules and sends the state to everyone; the baboon's
// own game decides when its grab catches someone and tells everyone (net/net.js carries the messages).
import * as THREE from 'three';
import { seeded } from '../look/textures.js';
import { letters, handLine, handBox, daub, MARKER } from '../look/handmade.js';
import { loadMonsterKit, HAND_LEN, TAIL_STRIKE } from './monster.js';
import { MONSTERS, monsterOf } from './monsters.js';
import { createHunt } from './hunt.js';
import { createSounds } from './sounds.js';
import { build, oneByOne } from '../look/pieces.js';
import { TEX } from '../look/textures.js';
import { createHud, createRing } from './hud.js';
import { createWhip, whipMiss, whipFrom, WHIP } from './whip.js';
import { buildLair } from './lair.js';
import { buildCrypt } from './crypt.js';
import { createNav } from './nav.js';
import { createScanner } from './scanner.js';
import { createFallen } from './fallen.js';
import { createPlayDead } from './playdead.js';
import { createPower } from './power.js';
import { COATS } from '../net/remote-apes.js';

const ROUND_TIME = 180, SPIN_TIME = 7, MAP_TIME = 6, WAIT_TIME = 5, END_TIME = 7;   // s
// coins (wallet.js): what a round pays you. Alone you earn by staying out there while it hunts you, paid when you make
// it back to the safe zone or die
const SKULL_TIME = 90;   // s alone out there with it, in one life, for its skull (trophies.js)
const PAY = { power: 10, survived: 40, played: 10, kill: 15, monsterWon: 30, every: 4, alone: 60 };   // every: s to a coin, alone: at most this many a life
// speeds in m/s: a little slower since Shady's playtest (were chase 4.6, walk 1.5, search 2.4)
const AI0 = { chaseSpeed: 4.0, walkSpeed: 1.35, searchSpeed: 2.15, reach: 1.5, hitReach: 2.0, attackTime: 0.65, radius: 0.5, roarTime: 0.9 };
// The computer Bonegrin's detect zone (Shady: "make him have a detect zone cuz instantly after you go out of
// the safe zone the monster starts chasing you"). It used to see you anywhere within 18 m, all round and
// through walls. Now it has to see you (in front of it, within 12 m, nothing in the way) or hear you (3.5 m
// all round, 7 m when you move fast), and right next to it (2 m) it always knows. Seeing or hearing you
// fills its alert, faster the closer you are, and the alert drains when it can't. Part full: it stops,
// turns, growls and comes to look. Full: it rears up, roars, and charges. Charging, it keeps you while it
// can see you (any way round, 22 m) or hear you; 3 s without either and it goes to where it last saw you
// and searches there. Step into the safe zone and it gives up and goes off somewhere far from it.
const SENSE0 = { see: 12, seeCos: Math.cos(1.13), hear: 3.5, hearFast: 7, fastSpeed: 2.2, touch: 2, chaseSee: 22, lose: 3, drain: 0.3, look: 0.4 };
const AI = { ...AI0 }, SENSE = { ...SENSE0 };   // ...as the monster that hunts you now has them (monsters.js ai)

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const ease = (k) => 1 - (1 - k) ** 3;

export async function createBaboonGame(G) {
  const kits = await Promise.all(MONSTERS.map((m) => loadMonsterKit(m, G.envMap)));   // by nr
  await oneByOne([TEX.bark, TEX.cliff, TEX.cloth, TEX.mud, TEX.planks, TEX.stone, TEX.flags]);   // (in pieces, look/pieces.js: you are still playing somewhere else)
  const maps = [await build(() => buildLair(G.scene)), await build(() => buildCrypt(G.scene))];
  let map = maps[0];   // the one you're on
  for (const m of maps) {
    await build(() => m.bakeSun(G.renderer));   // the moon's shadows; again when the models below are in
    // skull piles and stone statues show up when their models are in; colliders are there from the start
    m.nav = createNav(m, AI0.radius);
    Promise.all([m.loadPiles(), m.loadStatues()]).then(() => { m.bakeSun(G.renderer); m.nav.build(); });
  }
  // what stands on both maps: the wheel, the board, the scanner's table, the way back, and everything that moves
  const stage = new THREE.Group();
  stage.name = 'BaboonStage';
  stage.visible = false;
  G.scene.add(stage);
  for (const m of maps) G.doze(m.group);
  G.doze(stage);
  const here = {   // the map you're on, for the parts that don't care which (hunt.js, scanner.js)
    group: stage, get MAT() { return map.MAT; }, get colliders() { return map.colliders; }, get safe() { return map.safe; },
    groundAt: (...a) => map.groundAt(...a), inSafe: (...a) => map.inSafe(...a),
  };
  const mapWanted = maps.findIndex((m) => m.id === new URLSearchParams(location.search).get('monstermap'));   // ?monstermap=crypt: always that one
  const monsterNow = () => monsterOf(game.ph === 'solo' ? map.monster : monsterNrOf(game.pick));   // the one in play
  const monsterNrOf = (nr) => (nr === myNr() ? G.wallet?.equipped.nr : G.NET.remote?.(nr)?.mon) ?? 0;
  const coatOf = (nr) => G.NET.remote?.(nr)?.color ?? COATS[(nr - 1) % COATS.length];   // their own coat (the lobby's dye station)
  const myNr = () => G.NET.roster?.()?.me ?? 0;

  const { SND, buf, sound } = createSounds(G);

  const _eyeAt = new THREE.Vector3();

  // ---------- the wheel ----------
  const wheel = new THREE.Group();
  wheel.position.copy(map.wheel);
  stage.add(wheel);
  const wm = map.MAT;
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.3, 0.18), wm.metal);
  post.position.set(0, 1.15, -0.1);
  wheel.add(post);
  const wheelCanvas = document.createElement('canvas');
  wheelCanvas.width = wheelCanvas.height = 512;
  const wheelTex = new THREE.CanvasTexture(wheelCanvas);
  wheelTex.colorSpace = THREE.SRGBColorSpace;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.25, 48), new THREE.MeshBasicMaterial({ map: wheelTex }));
  disc.position.set(0, 2.4, 0);
  wheel.add(disc);
  const pointer = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 3), new THREE.MeshBasicMaterial({ color: 0xffe0a0 }));
  pointer.position.set(0, 3.75, 0.02);
  pointer.rotation.z = Math.PI;
  wheel.add(pointer);
  const wheelLabel = (nr) => (nr === myNr() ? 'YOU' : `APE ${nr}`);
  const apes = (order) => order.map((nr) => ({ label: wheelLabel(nr), color: coatOf(nr) }));
  // the map wheel: every map three times round
  const mapSlots = Array.from({ length: maps.length * 3 }, (_, i) => ({ label: maps[i % maps.length].name, color: maps[i % maps.length].color }));
  function drawWheel(slots) {
    const c = wheelCanvas.getContext('2d'), n = Math.max(1, slots.length);
    c.clearRect(0, 0, 512, 512);
    c.fillStyle = '#111'; c.beginPath(); c.arc(256, 256, 255, 0, Math.PI * 2); c.fill();
    if (!slots.length) {
      letters(c, 'BONEGRIN', 256, 170, 78, { color: '#c8b090' }); letters(c, 'WHEEL', 256, 350, 78, { color: '#c8b090' });
    }
    slots.forEach(({ label, color }, i) => {
      // segment i is centred at (i + 0.5) / n of a turn clockwise from the top
      const a0 = -Math.PI / 2 + (i / n) * Math.PI * 2, a1 = a0 + Math.PI * 2 / n, am = (a0 + a1) / 2;
      c.fillStyle = '#' + new THREE.Color(color).multiplyScalar(i % 2 ? 0.75 : 1).getHexString();
      c.beginPath(); c.moveTo(256, 256); c.arc(256, 256, 250, a0, a1); c.closePath(); c.fill();
      c.save(); c.translate(256, 256); c.rotate(am);
      letters(c, label, 234, 0, n > 10 ? 27 : 42, { color: '#f3ead2', align: 'right', maxW: 190 });   // (a map's name is long)
      c.restore();
    });
    // planks painted over: the grain shows, the lines between the colours were drawn by hand, the paint is chipped
    const r = seeded(31), wood = Math.max(1, slots.length);
    c.save(); c.beginPath(); c.arc(256, 256, 250, 0, 7); c.clip();
    for (let y = 0; y < 512; y += 4) { c.fillStyle = `rgba(${r() < 0.6 ? '0,0,0' : '255,235,200'},${r() * 0.13})`; c.fillRect(0, y, 512, 1 + r() * 2); }
    for (let y = 78; y < 512; y += 84) { c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(0, y + r() * 10, 512, 4); }
    if (slots.length) for (let i = 0; i < wood; i++) { const a = -Math.PI / 2 + i / wood * Math.PI * 2; handLine(c, 256, 256, 256 + Math.cos(a) * 250, 256 + Math.sin(a) * 250, 5, '#1a100a', i); }
    for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(66,42,24,${0.3 + r() * 0.6})`; c.beginPath(); c.ellipse(r() * 512, r() * 512, 1 + r() * r() * 9, 1 + r() * 2.5, 0, 0, 7); c.fill(); }
    c.restore();
    daub(c, 256, 256, 30, '#2a1a10', 3); daub(c, 252, 251, 9, '#8a7a66', 4);
    wheelTex.needsUpdate = true;
  }
  drawWheel([]);
  let wheelTicks = -1;
  const spinWheel = (order, pick, t) => turnWheel(order.length, order.indexOf(pick), t, SPIN_TIME);
  const spinMaps = (pick, t) => turnWheel(mapSlots.length, pick + maps.length, t, MAP_TIME);
  function turnWheel(slots, at, t, time) {   // to slot `at`; t: seconds since the spin started
    const n = Math.max(1, slots), i = Math.max(0, at);
    const final = ((i + 0.5) / n) * Math.PI * 2 + Math.PI * 2 * 6;
    const k = Math.min(1, t / (time - 1.5));
    disc.rotation.z = final * ease(k);
    const ticks = Math.floor((disc.rotation.z / (Math.PI * 2)) * n);
    if (ticks !== wheelTicks && k < 1) { wheelTicks = ticks; sound('tick', disc.getWorldPosition(_v), 1.2); }
  }

  // ---------- the score board ----------
  const boardCanvas = document.createElement('canvas');
  boardCanvas.width = 512; boardCanvas.height = 320;
  const boardTex = new THREE.CanvasTexture(boardCanvas);
  boardTex.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0), new THREE.MeshBasicMaterial({ map: boardTex }));
  board.position.copy(map.board).add(_v.set(0, 1.6, 0));
  board.rotation.y = -0.5;
  stage.add(board);
  // its post stands behind it, up to the top (it used to stand in front of the bottom line: Shady couldn't
  // read the little words)
  const boardPost = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.0, 0.12), wm.metal);
  boardPost.position.copy(map.board).add(_v.set(-Math.sin(board.rotation.y) * 0.09, 1.0, -Math.cos(board.rotation.y) * 0.09));
  stage.add(boardPost);
  let slate = null;
  function drawSlate(c) {   // an old slate, wiped with a sleeve (drawn once)
    if (!slate) {
      slate = document.createElement('canvas'); slate.width = 512; slate.height = 320;
      const x = slate.getContext('2d'), r = seeded(8);
      x.fillStyle = '#181616'; x.fillRect(0, 0, 512, 320);
      for (let i = 0; i < 20; i++) { x.save(); x.translate(r() * 512, r() * 320); x.rotate(r() - 0.6); x.scale(1, 0.3); const R = 40 + r() * 110, g = x.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, `rgba(220,200,180,${0.03 + r() * 0.05})`); g.addColorStop(1, 'rgba(220,200,180,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, R, 0, 7); x.fill(); x.restore(); }
      handBox(x, 7, 7, 505, 313, 13, '#4a321e', 6);
    }
    c.drawImage(slate, 0, 0);
  }
  function drawBoard() {
    const c = boardCanvas.getContext('2d');
    drawSlate(c);
    letters(c, 'BONEGRIN', 256, 46, 72, { color: '#e2553a' });
    const r = roster(), n = r ? r.players.length : 1;
    const lines = [];
    if (game.ph === 'solo') lines.push(...(soloSpin > 0 ? ['SPINNING FOR THE MAP...'] : [map.name, `${monsterNow().name} IS HUNTING YOU`]), 'NEED 2-20 APES FOR A GAME');
    else if (game.ph === 'wait') lines.push(`${n} APES HERE`, `WHEEL SPINS IN ${Math.ceil(game.tLeft)}`);
    else if (game.ph === 'map') lines.push('SPINNING FOR THE MAP...');
    else if (game.ph === 'spin') lines.push(map.name, 'WHO WILL BE THE MONSTER?');
    else if (game.ph === 'round') {
      const alive = game.order.filter((nr) => nr !== game.pick && !game.dead.has(nr) && r?.players.includes(nr)).length;
      lines.push(`${monsterNow().name}: ${wheelLabel(game.pick)}`, `${alive} APES STILL WHOLE`, `TIME ${Math.floor(game.tLeft / 60)}:${String(Math.floor(game.tLeft % 60)).padStart(2, '0')}`);
    } else if (game.ph === 'end') lines.push(game.win === 'baboon' ? `${monsterNow().name} WINS` : 'THE APES SURVIVED', `NEXT SPIN IN ${Math.ceil(game.tLeft)}`);
    lines.forEach((l, i) => letters(c, l.toLowerCase(), 256, 112 + i * 42, 33, { font: MARKER, color: '#eadfcb', maxW: 460 }));
    if (G.wallet) letters(c, `your coins: ${G.wallet.coins}`, 256, 246, 27, { font: MARKER, color: '#ecc95c', maxW: 460 });
    // the little words at the bottom: big and bright enough to read from the spawn
    handLine(c, 24, 268, 490, 266, 4, 'rgba(226,85,58,0.8)', 2);
    letters(c, 'A is your light. only the monster can rip', 256, 294, 24, { font: MARKER, color: '#f0d6ae', maxW: 474 });
    boardTex.needsUpdate = true;
  }

  const { say, step: stepBanner, hide: hideHud, redOut } = createHud(G);

  // ---------- game state ----------
  const game = { ph: 'solo', tLeft: 0, map: 0, next: 0, order: [], pick: 0, dead: new Set(), win: null, seq: 0, spinT: 0 };
  let soloSpin = 0;   // alone: s left of the wheel that picks your map
  let deaths = 0;   // times you got torn apart (tests: the ghost flag clears again 3 s after the round ends)
  let active = false, myDead = false, deadT = 0, aiKillN = 0, boardT = 0, syncT = 0;
  const roster = () => G.NET.roster?.() ?? null;
  // being Bonegrin, grabbing, tearing, biting, the bodies left behind (hunt.js; the Arena uses it too)
  const hunt = createHunt(G, kits[0], {
    map: here, kitOf: (nr) => kits[monsterNrOf(nr)] ?? kits[0], roster, myNr, coatOf, label: (nr) => wheelLabel(nr), say, sound,
    monsterNr: () => (game.ph === 'round' ? game.pick : 0),
    hunting: () => active && game.ph === 'round',
    isDead: (nr) => game.dead.has(nr),
    iAmDead: () => myDead,
    hurt: () => { redOut.visible = true; redOut.material.opacity = Math.max(redOut.material.opacity, 0.5); deadT = 1.2; },
    die: (by, how) => die(by, how),
    onKilled: (nr) => { if (hunt.on && !game.dead.has(nr)) kills++; game.dead.add(nr); if (isMaster()) broadcast(); },
    onBecome: (on) => { if (on) scanner.reset(false); },
  });
  const { handSide, remoteMonsters } = hunt, r2 = (v) => Math.round(v * 100) / 100;
  const _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
  // the scanner on the table at the spawn (scanner.js): it finds the computer Bonegrin alone, the player Bonegrin in a round
  G.scannerPose = () => (active ? scanner.poseCode() : 0);   // net.js sends it with your pose: the others see it in your hand
  const lairOnly = map.colliders.length;
  const scanner = createScanner({
    G, map: here, sound, say: (...a) => say(...a),
    canUse: () => active && !hunt.on && !myDead,
    target: () => (game.ph === 'solo' ? (ai.m?.root.visible ? ai.m : null) : game.ph === 'round' ? remoteMonsters.get(game.pick) ?? null : null),
  });
  for (const m of maps) if (m !== map) m.colliders.push(...map.colliders.slice(lairOnly));   // (its table stands on every map)
  const fallen = createFallen(G);   // the dead apes that lie about
  const playdead = createPlayDead(G, {
    say: (...a) => say(...a), map: () => map, fallen,
    ready: () => active && !myDead && !hunt.on && (game.ph === 'round' || (game.ph === 'solo' && soloSpin <= 0)) && !map.inSafe(_eyeAt.x, _eyeAt.z),
    saw: () => game.ph === 'solo' && CHASING.has(ai.state) && (ai.sees || ai.lostT < 2.5),
  });
  // the generator and the lights that go out (power.js)
  const mineToSay = () => game.ph === 'solo' || isMaster();
  const power = createPower(G, {
    say: (...a) => say(...a), SND, buf, sound, map: () => map, mine: mineToSay, send: (d) => G.NET.sendGame?.(d), myNr, label: (nr) => wheelLabel(nr),
    canPull: () => active && !myDead && !hunt.on, loud: (at) => aiHeard(at), hunter: () => hunt.on,
    paid: () => { const n = G.wallet?.earn(PAY.power) ?? 0; return n ? `YOU DID IT  +${n} COINS` : 'YOU DID IT'; },
  });
  power.again = () => power.plan(90 + Math.random() * 60);
  for (const m of maps) power.build(m);
  // the stage's wood and metal take the light of the map they stand on
  const props = [];
  stage.traverse((o) => { for (const k of ['wood', 'metal']) if (o.isMesh && o.material === map.MAT[k]) props.push([o, k]); });
  function switchMap(i) {
    const to = maps[i] ?? maps[0];
    game.map = maps.indexOf(to);
    if (map === to) return false;
    power.reset();
    G.clearBodies();
    map.group.visible = false;
    map = to;
    map.group.visible = active;
    for (const [o, k] of props) o.material = map.MAT[k];
    G.useMonsterMap?.(map);
    return true;
  }
  const toSpawn = () => { const me = myNr(); G.teleport(_v.copy(map.spawn).add(_v2.set(((me * 7) % 9 - 4) * 0.5, 0, ((me * 3) % 5 - 2) * 0.5)), map.spawnYaw); };
  const pickMap = () => (mapWanted >= 0 ? mapWanted : (Math.random() * maps.length) | 0);
  const online = () => { const r = roster(); return !!r && r.players.length >= 2; };
  const isMaster = () => { const r = roster(); return !!r && r.master === r.me; };

  function stateMsg() { return { k: 'st', ph: game.ph, m: game.map, q: game.next, t: Math.round(game.tLeft * 10) / 10, o: game.order, p: game.pick, d: [...game.dead], w: game.win, s: game.seq, l: power.on ? 1 : 0 }; }
  function broadcast() { G.NET.sendGame?.(stateMsg()); }
  function setPhase(ph, t, extra = {}) {
    const was = game.ph;
    Object.assign(game, { ph, tLeft: t, seq: game.seq + 1 }, extra);
    onPhase(was);
    if (isMaster()) broadcast();
  }
  // what changes for you when the phase changes
  function onPhase(was) {
    boardT = 0;
    const me = myNr();
    if (was === 'solo') payAlone();
    if (game.ph !== 'round') power.reset();
    if (game.ph !== 'solo') { soloSpin = 0; if (switchMap(game.map)) { aiHide(); toSpawn(); if (game.ph !== 'spin') say(map.name, '', 3, '#ffd080'); } }
    if (game.ph === 'map') { game.spinT = MAP_TIME - game.tLeft; wheelTicks = -1; drawWheel(mapSlots); if (was !== 'map') say('SPINNING THE WHEEL', 'WHICH MAP WILL IT BE?', 3, '#ffd080'); }
    if (game.ph === 'spin') { game.spinT = SPIN_TIME - game.tLeft; wheelTicks = -1; drawWheel(apes(game.order)); if (was !== 'spin') say(map.name, 'WHO WILL BE THE MONSTER?', 3, '#ffd080'); }
    if (game.ph !== 'round') { hunt.dropAll(); hunt.clearLost(); clearBalls(); }
    if (game.ph === 'round' && was !== 'round') {
      hunt.dropAll();
      hunt.clearLost();
      whip.reset();
      G.clearBodies();
      fallen.lay(map, game.map);
      playdead.reset();
      power.reset();
      if (mineToSay()) power.plan(40 + Math.random() * 30);
      myDead = false;
      setGhost(false);
      scanner.reset(true);   // a new match: the scanner back on the table with three scans
      kills = 0;
      played = true;
      if (game.pick === me) {
        hunt.become(true);
        G.teleport(map.den, map.denYaw);
        say(`YOU ARE ${monsterNow().name}`, hunt.monster.tail ? 'HOLD A TRIGGER TO AIM YOUR TAIL, LET GO TO WHIP' : 'GRAB THE APES AND RIP THEM APART', 5);
      } else {
        hunt.become(false);
        toSpawn();
        say(`${wheelLabel(game.pick)} IS ${monsterNow().name}`, 'RUN. HIDE. DON\'T GET GRABBED', 5);
      }
      sound('sting', G.camera.getWorldPosition(_v), 1.5);
    }
    if (game.ph === 'end' && was === 'round') {
      const won = (game.win === 'baboon') === hunt.on;
      const paid = !played ? 0 : G.wallet?.earn(hunt.on ? PAY.played + kills * PAY.kill + (won ? PAY.monsterWon : 0) : won && !game.dead.has(me) ? PAY.survived : PAY.played) ?? 0;
      if (played && !hunt.on && won && !game.dead.has(me)) setTimeout(() => G.trophies?.earn(monsterNow().nr, say), 5000);   // (after the score)
      played = false;
      say(game.win === 'baboon' ? `${monsterNow().name} WINS` : 'THE APES SURVIVED', (won ? 'YOU WIN' : 'YOU LOSE') + (paid ? `  +${paid} COINS` : ''), 5, won ? '#80ff90' : '#ff4a30');
      hunt.become(false);
      if (!myDead || deadT > 3) { myDead = false; setGhost(false); }   // just killed: the death plays out first (stepDeath)
    }
    if ((game.ph === 'wait' || game.ph === 'solo') && hunt.on) hunt.become(false);
    if (game.ph === 'solo' && was !== 'solo') { myDead = false; setGhost(false); played = false; startSolo(); }
    if (game.ph !== 'round') for (const nr of lookedAt) G.NET.setRemoteLook?.(nr, {});
  }
  function onMessage(d, from) {
    if (!active) return;
    if (d.k === 'st') {
      const r = roster();
      if (r && from !== r.master && from !== undefined) return;   // only the master's word counts
      const was = game.ph;
      const changed = was !== d.ph || game.pick !== d.p || game.map !== (d.m | 0);
      Object.assign(game, { ph: d.ph, map: d.m | 0, next: d.q | 0, tLeft: d.t, order: d.o || [], pick: d.p, dead: new Set(d.d || []), win: d.w, seq: d.s });
      if (changed) onPhase(changed && was === d.ph ? 'x' : was);
      if (d.l !== undefined && game.ph === 'round') power.set(!!d.l);
      if (game.dead.has(myNr()) && !myDead && game.ph === 'round') die(null);
      boardT = 0;
    } else if (d.k === 'scd' || d.k === 'scg' || d.k === 'scs') {
      scanner.onMessage(d, from);   // other apes' scanners: dropped, picked up, scanning
    } else if (d.k === 'fist') {
      punched(d);
    } else if (d.k === 'whip') {
      if (game.ph === 'round' && from === game.pick) whip.onMessage(d, from);
    } else if (d.k === 'bonk') {
      applyBonk(d);
    } else if (d.k === 'ball') {
      if (from !== undefined && game.pick && from !== game.pick) return;
      applyBall({ ...d, from });
    } else if (d.k === 'crank') {
      if (game.ph === 'round') power.crank(from);
    } else if (d.k === 'pw') {
      const r = roster();
      if (game.ph === 'round' && (!r || from === undefined || from === r.master)) power.set(!!d.on, d.by);
    } else if (d.k === 'graft') {
      if (d.v === from) hunt.onMessage(d, from);
    } else if (d.k === 'kill' || d.k === 'hold' || d.k === 'drop' || d.k === 'limb') {
      if (from !== undefined && game.pick && from !== game.pick && d.k !== 'kill') return;   // only the baboon picks apes up
      hunt.onMessage(d, from);
    }
  }

  // ---------- the rules, on the master ----------
  let lastKillT = 0;
  function stepRules(dt) {
    const r = roster();
    if (!r || r.players.length < 2) {
      if (game.ph !== 'solo') setPhase('solo', 0, { order: [], pick: 0, dead: new Set(), win: null });
      return;
    }
    if (game.ph === 'solo') { setPhase('wait', WAIT_TIME, { order: [], pick: 0, dead: new Set(), win: null }); return; }
    if (!isMaster()) return;
    game.tLeft -= dt;
    syncT += dt;
    if (syncT > 3) { syncT = 0; broadcast(); }
    if (game.ph === 'wait' && game.tLeft <= 0) setPhase('map', MAP_TIME, { next: pickMap(), order: [], pick: 0, dead: new Set(), win: null });
    else if (game.ph === 'map' && game.tLeft <= 0) {
      const order = r.players.slice(0, 20).sort((a, b) => a - b);
      setPhase('spin', SPIN_TIME, { map: game.next, order, pick: order[(Math.random() * order.length) | 0], dead: new Set(), win: null });
    } else if (game.ph === 'spin' && game.tLeft <= 0) {
      setPhase('round', map.roundTime ?? ROUND_TIME, { dead: new Set(), win: null });
    } else if (game.ph === 'round') {
      const runners = r.players.filter((nr) => nr !== game.pick && game.order.includes(nr));
      const lateJoiners = r.players.filter((nr) => !game.order.includes(nr));
      if (lateJoiners.length) { game.order.push(...lateJoiners); broadcast(); }
      const alive = r.players.filter((nr) => nr !== game.pick && !game.dead.has(nr));
      if (alive.length) lastKillT = 0;
      if (!r.players.includes(game.pick)) setPhase('end', END_TIME, { win: 'apes' });            // the baboon left
      else if (!alive.length && runners.length + lateJoiners.length) {   // a moment to see the last kill first
        lastKillT += dt;
        if (lastKillT > 2.5) setPhase('end', END_TIME, { win: 'baboon' });
      }
      else if (game.tLeft <= 0) setPhase('end', END_TIME, { win: 'apes' });
    } else if (game.ph === 'end' && game.tLeft <= 0) {
      setPhase('wait', 2, { order: [], pick: 0, dead: new Set(), win: null });
    }
  }

  // your hands: the scanner, the baseball on your wrist, or an ape (hunt.js)
  function onGrab(h) {
    if (!active) return false;
    return scanner.grab(h) || power.grab(h) || (hunt.on && game.ph === 'round' && takeBall(h)) || hunt.onGrab(h);
  }
  function onRelease(h, teleporting = false) {
    if (scanner.held === h) return teleporting || scanner.release(h);   // a teleport doesn't make you drop it
    return power.release(h) || throwBall(h) || hunt.onRelease(h);
  }
  // how the others look this round: Bonegrin's ape hidden (the monster stands there), the dead see-through
  const lookedAt = new Set();
  function stepLooks() {
    const r = roster(), me = myNr();
    const pick = game.ph === 'round' && r?.players.includes(game.pick) ? game.pick : 0;
    for (const nr of r?.players ?? []) {
      if (nr === me) continue;
      G.NET.setRemoteLook?.(nr, nr === pick ? { hidden: true } : game.ph === 'round' && game.dead.has(nr) ? { ghost: true } : {});
      lookedAt.add(nr);
    }
  }

  // ---------- death ----------
  function setGhost(on) { G.setPlayerLook({ visible: !hunt.on, ghost: on }); }
  function die(by, how) {
    deaths++;
    const paid = payAlone();
    hunt.dropMe(null);
    scanner.reset(game.ph !== 'round');   // alone, each life is a match of its own
    hunt.clearLost(myNr());
    playdead.reset();
    myDead = true;
    deadT = 0;
    G.setPlayerLook({ visible: false });
    redOut.visible = true;
    redOut.material.opacity = 0.85;
    for (const h of G.hands) G.pulse(h, 1, 400);
    say(how === 'tail' ? `${monsterNow().name}'S TAIL GOT YOU` : 'YOU GOT RIPPED APART', game.ph === 'round' ? 'YOU ARE A GHOST TILL THE NEXT ROUND' : paid ? `YOU LASTED LONG ENOUGH FOR ${paid} COINS` : 'IT WILL COME BACK FOR YOU', 4);
  }
  function stepDeath(dt) {
    if (!myDead && !redOut.visible) return;
    deadT += dt;
    redOut.material.opacity = Math.max(0, 0.85 - deadT * 0.3);
    if (redOut.material.opacity <= 0) redOut.visible = false;
    if (myDead && deadT > 3 && deadT - dt <= 3) {
      if (game.ph === 'round') { G.teleport(map.spawn, map.spawnYaw); setGhost(true); }
      else { myDead = false; setGhost(false); if (game.ph === 'solo') startSolo(); else G.teleport(map.spawn, map.spawnYaw); }
    }
  }

  // ---------- alone: the wheel picks your map, on the way in and after every death ----------
  let kills = 0, played = false, soloT = 0, outside = false;   // yours this round; were you in it; s out there with it
  function startSolo() {
    aiHide();
    power.reset(); playdead.reset();
    soloT = 0; outside = false;
    game.next = pickMap();
    soloSpin = MAP_TIME; wheelTicks = -1;
    drawWheel(mapSlots);
    G.teleport(map.spawn, map.spawnYaw);
    say('SPINNING THE WHEEL', 'WHICH MAP WILL IT BE?', 3, '#ffd080');
  }
  function stepSolo(dt) {   // true while the wheel turns (nothing hunts you yet)
    if (soloSpin <= 0) return false;
    soloSpin -= dt;
    spinMaps(game.next, MAP_TIME - soloSpin);
    if (soloSpin > 0) return true;
    boardT = 0;
    if (switchMap(game.next)) G.teleport(map.spawn, map.spawnYaw);
    scanner.reset(true);
    aiReset();
    fallen.lay(map, maps.indexOf(map));
    power.reset(); power.plan(50 + Math.random() * 30);
    say(map.name, `${monsterNow().name} HUNTS HERE. PRESS A FOR LIGHT`, 5);
    return false;
  }
  function payAlone() {
    const n = Math.min(PAY.alone, Math.floor(soloT / PAY.every));
    soloT = 0;
    return n ? G.wallet?.earn(n) ?? 0 : 0;
  }
  function stepPay(dt) {   // out there with it: the coins add up; back in the safe zone: they are yours
    if (myDead) return;
    G.camera.getWorldPosition(_eyeAt);
    if (!map.inSafe(_eyeAt.x, _eyeAt.z)) { outside = true; soloT += dt; return; }
    if (!outside) return;
    outside = false;
    if (soloT >= SKULL_TIME) G.trophies?.earn(ai.m.monster.nr, say);   // out there with it that long, and back in one piece
    const n = payAlone();
    if (n) { say(`+${n} COINS`, `YOU HAVE ${G.wallet.coins}. THE STORE IS IN THE LOBBY`, 3, '#ffc940'); boardT = 0; }
  }

  // ---------- the baboon on its own: hunts you when you are alone ----------
  const ai = { m: null, pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, state: 'idle', t: 0, attack: null, to: new THREE.Vector3(), stuck: 0, side: 1, roarT: 0, breathT: 0, ballT: 8, whipT: 6, whipAt: new THREE.Vector3(), whipFrom: new THREE.Vector3(), jump: null, last: new THREE.Vector3(),
    hurtT: 0, alert: 0, sees: false, hears: false, losT: 0, los: false, lostT: 0, seen: new THREE.Vector3(), heard: new THREE.Vector3(), arrived: false, lookAt: new THREE.Vector3() };
  const aiMade = kits.map((k) => { const m = hunt.makeMonster(k); m.root.visible = false; return m; });   // (waiting hidden, so their shaders are built with the map's)
  function aiReset() {
    const M = monsterOf(map.monster);
    ai.sniffT = 0;
    if (ai.m?.monster !== M) {   // this map's own monster: how it sees, hears and runs
      aiHide();
      ai.m = aiMade[M.nr];
      for (const [t, d] of [[AI, AI0], [SENSE, SENSE0]]) for (const k in d) t[k] = M.ai[k] ?? d[k];
    }
    ai.m.root.visible = true;
    ai.pos.copy(map.den);
    map.nav.reset();
    ai.vel.set(0, 0, 0);
    ai.yaw = map.denYaw;
    ai.state = 'idle';
    ai.t = 0;
    ai.alert = 0;
    ai.backT = 0; ai.wallT = 0;
    ai.whipT = 6;
    ai.m.teleport();
  }
  function aiHide() { if (ai.m) ai.m.root.visible = false; }
  // somewhere to wander to: open ground, not hanging round the safe zone (far: well away from it, after you
  // got away into it)
  function aiPick(far = false) {
    const keep = map.safe.r + (far ? 18 : 9);
    // the woods are wide: about every other time it wanders off in your direction (not right to you), so it finds you
    const roam = !far && !myDead && Math.random() < 0.55 && !map.inSafe(_me.x, _me.z);
    map.nav.reset();
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * 6.283, d = 7 + Math.random() * 11;
      if (roam && i < 20) ai.to.set(_me.x + Math.sin(a) * d, 0, _me.z + Math.cos(a) * d);
      else ai.to.set((Math.random() - 0.5) * map.half * 1.8, 0, (Math.random() - 0.5) * map.half * 1.8);
      if (map.nav.reaches(ai.to.x, ai.to.z) && Math.hypot(ai.to.x - map.safe.x, ai.to.z - map.safe.z) > keep) return;
    }
  }
  // turn on the spot toward a point, at most maxW rad/s so its hands can step round with it
  function aiTurn(x, z, dt, rate = 6, maxW = 3) { aiTurnTo(Math.atan2(x - ai.pos.x, z - ai.pos.z), dt, rate, maxW); }
  function aiTurnTo(yaw, dt, rate, maxW) {
    const d = Math.atan2(Math.sin(yaw - ai.yaw), Math.cos(yaw - ai.yaw));
    ai.yaw += THREE.MathUtils.clamp(d * Math.min(1, dt * rate), -maxW * dt, maxW * dt);
  }
  // nothing solid (the map's boxes) on the line from a to b
  const _dir = new THREE.Vector3();
  const clearLine = (a, b) => castLine(a, b, true) === Infinity;
  function castLine(a, b, any = false) {   // m from a to the first box on the way to b (any: to one of them), Infinity: none
    _dir.subVectors(b, a);
    const len = _dir.length();
    let first = Infinity;
    if (len < 1e-3) return first;
    _dir.divideScalar(len);
    for (const c of map.colliders) {
      let t0 = 0.05, t1 = len - 0.15, hit = true;
      for (let k = 0; k < 3 && hit; k++) {
        const ax = k === 0 ? 'x' : k === 1 ? 'y' : 'z', d = _dir[ax], o = a[ax], mn = c.min[ax] + 0.02, mx = c.max[ax] - 0.02;
        if (Math.abs(d) < 1e-8) { if (o < mn || o > mx) hit = false; continue; }
        let u0 = (mn - o) / d, u1 = (mx - o) / d;
        if (u0 > u1) { const w = u0; u0 = u1; u1 = w; }
        if (u0 > t0) t0 = u0;
        if (u1 < t1) t1 = u1;
        if (t0 > t1) hit = false;
      }
      if (hit && t0 < first) { first = t0; if (any) return first; }
    }
    return first;
  }
  // what it can tell of you this frame (sets ai.sees, ai.hears) and its alert
  const _mePrev = new THREE.Vector3(), _eyeA = new THREE.Vector3();
  let meSpeed = 0, hasMePrev = false;
  const CHASING = new Set(['run', 'attack', 'throw', 'whip', 'notice', 'hurt']);
  function sense(dt, dx, dz, dist, dy) {
    // how fast you move, from the headset (pushing along and walking round your room both count)
    if (hasMePrev && dt > 0) meSpeed += (Math.min(12, Math.hypot(_me.x - _mePrev.x, _me.z - _mePrev.z) / dt) - meSpeed) * Math.min(1, dt * 4);
    _mePrev.copy(_me);
    hasMePrev = true;
    ai.sees = ai.hears = false;
    let fill = 0;
    if (playdead.on && !playdead.fooled && !CHASING.has(ai.state)) playdead.fooled = true;   // (it lost you: from now on you are one more body)
    const see = power.dark ? (G.flashlight?.on ? 1.1 : 0.6) : 1, hear = power.dark ? 1.25 : 1;   // in the dark it goes by its ears, and a light gives you away
    if (!myDead && !playdead.fooled && !map.inSafe(_me.x, _me.z)) {
      const d3 = Math.hypot(dist, dy), chasing = CHASING.has(ai.state), range = (chasing ? SENSE.chaseSee : SENSE.see) * see;
      if (d3 < SENSE.touch) { ai.sees = true; fill = 5; }
      else {
        const inFront = (dx * Math.sin(ai.yaw) + dz * Math.cos(ai.yaw)) / Math.max(dist, 1e-3) > SENSE.seeCos;
        if (d3 < range && (chasing || inFront)) {
          ai.losT -= dt;
          if (ai.losT <= 0) { ai.losT = 0.1; ai.m.eyeWorld(_eyeA); _eyeA.y = Math.max(_eyeA.y, ai.pos.y + 0.9); ai.los = clearLine(_eyeA, _me); }
          ai.sees = ai.los;
        }
        if (ai.sees) fill = (0.6 + 2.4 * (1 - d3 / range)) * (meSpeed > SENSE.fastSpeed ? 1.3 : 1);
        if (d3 < SENSE.hear * hear || (meSpeed > SENSE.fastSpeed && d3 < SENSE.hearFast * hear)) { ai.hears = true; fill = Math.max(fill, meSpeed > SENSE.fastSpeed ? 1.1 : 0.5); }
      }
    }
    if (ai.sees) ai.seen.copy(_me);
    if (ai.hears && !ai.sees) ai.heard.set(_me.x + (Math.random() - 0.5) * 0.6, _me.y, _me.z + (Math.random() - 0.5) * 0.6);   // roughly where the sound came from
    // (coming to look, it stays curious longer; searching for you, it's quicker to spot you)
    ai.alert = fill > 0 ? Math.min(1, ai.alert + fill * dt * (ai.state === 'search' ? 2 : 1)) : Math.max(0, ai.alert - SENSE.drain * dt * (ai.state === 'look' ? 0.35 : 1));
  }
  // a noise out there (somebody at the generator): it comes to look
  function aiHeard(at) {
    if (game.ph !== 'solo' || soloSpin > 0 || !ai.m?.root.visible || !['idle', 'walk', 'look', 'search'].includes(ai.state)) return;
    ai.state = 'look'; ai.t = 0; ai.arrived = false; ai.alert = Math.max(ai.alert, 0.95);
    ai.heard.copy(at);
    aiVoice('roar', 1.1, 0.6, 3);
  }
  // you got away into the safe zone: it loses interest and goes off somewhere far from it
  function aiGiveUp() {
    ai.alert = 0;
    ai.state = 'walk'; ai.t = 0;
    aiPick(true);
    aiVoice('breath', 1.6, 0.6);
  }
  // Its voice (breath, growls, hoots, roars) gets louder and carries further the more it hears and sees you
  // (Shady, Dec 13: "make bonegrin's voices louder the more he hears and sees you"): quiet and close while it
  // knows nothing, up to ~1.8x and twice the reach once it's fully on you and can see you. Capped so the
  // loudest roar doesn't clip.
  function aiVoice(name, vol, rate = 1, ref = 5) {
    const k = 0.6 + 0.8 * ai.alert + (ai.sees ? 0.3 : ai.hears ? 0.15 : 0);
    sound(name, ai.m.eyeWorld(_v), Math.min(2.8, vol * k), rate * ai.m.monster.voice, ref * (0.75 + 1.0 * ai.alert + (ai.sees ? 0.25 : 0)));
  }
  function aiNotice() {   // full alert: it rears up and hoots, then charges
    ai.state = 'notice'; ai.t = 0;
    aiVoice('spot', 1.3, 1, 4);
  }
  // Walls (Shady, Dec 13: "when he runs into a wall he gets stuck, make it so he goes away from it"). Each
  // frame the wall pushes it out, it remembers which way (ai.wallN). Heading into that wall it no longer
  // grinds against it: the into-the-wall part of its way is swapped for a step away plus a slide along the
  // wall toward where it was going. Not getting anywhere for a second anyway (a corner, a box head-on): it
  // backs off from the wall for a moment and comes at it from the side; wandering, it also picks somewhere else.
  const _wn = new THREE.Vector3(), _st = new THREE.Vector3();
  ai.wallN = new THREE.Vector3(); ai.wallT = 0; ai.backT = 0; ai.progT = 0; ai.progAt = new THREE.Vector3();
  function steerOffWalls(v, dt) {
    ai.wallT -= dt;
    if (ai.backT > 0) {   // backing off: away from the wall and round it
      ai.backT -= dt;
      _st.set(-ai.wallN.z * ai.side, 0, ai.wallN.x * ai.side);
      v.copy(ai.wallN).multiplyScalar(0.8).add(_st).setY(0);
      return true;
    }
    if (ai.wallT > 0 && v.lengthSq() > 1e-6) {
      const into = v.dot(ai.wallN);
      if (into < 0) {
        const len = v.length();
        v.addScaledVector(ai.wallN, -into);   // slide: drop the part into the wall
        if (v.lengthSq() < 0.09 * len * len) v.set(-ai.wallN.z * ai.side, 0, ai.wallN.x * ai.side);   // head-on: pick a side
        v.setLength(len).addScaledVector(ai.wallN, 0.35 * len);   // and lean off it
      }
    }
    return false;
  }
  // no headway for a while toward a goal: back off the wall (and wander elsewhere)
  function checkProgress(dt, wanting) {
    if (!wanting || ai.backT > 0) { ai.progT = 0; ai.progAt.copy(ai.pos); return; }
    ai.progT += dt;
    if (ai.progT < 1.0) return;
    const moved = Math.hypot(ai.pos.x - ai.progAt.x, ai.pos.z - ai.progAt.z);
    ai.progT = 0; ai.progAt.copy(ai.pos);
    if (moved < 0.45 && ai.wallT > -0.5) {
      ai.backT = 0.7; ai.side = Math.random() < 0.5 ? 1 : -1;
      if (ai.state === 'walk') aiPick();
    }
  }
  const WANDERS = new Set(['walk', 'look', 'search', 'run']);
  function aiMove(dir, speed, dt) {
    _v.copy(dir).setY(0);
    const backing = steerOffWalls(_v, dt);
    if (backing) speed = Math.max(speed, AI.walkSpeed);
    checkProgress(dt, speed > 0.6 && dir.lengthSq() > 1 && WANDERS.has(ai.state));
    // walking off somewhere behind it: it turns round on the spot first, stepping its hands round, instead
    // of setting off while it swings round (that left a hand planted behind it)
    let turning = false;
    if (!backing && speed > 0 && speed < 3 && _v.lengthSq() > 1e-6) {
      const want = Math.atan2(_v.x, _v.z);
      if (Math.abs(Math.atan2(Math.sin(want - ai.yaw), Math.cos(want - ai.yaw))) > 1.0) { turning = true; speed = 0; aiTurnTo(want, dt, 6, 2); }
    }
    if (_v.lengthSq() > 1e-6) _v.normalize().multiplyScalar(speed);
    ai.vel.x += (_v.x - ai.vel.x) * Math.min(1, dt * 5);
    ai.vel.z += (_v.z - ai.vel.z) * Math.min(1, dt * 5);
    // it lurches along (limp.js): hauled forward, then stalling, around the same average speed
    const lurch = ai.state === 'hurt' ? 1 : ai.m.surge;
    ai.pos.x += ai.vel.x * lurch * dt;
    ai.pos.z += ai.vel.z * lurch * dt;
    // walls: anything taller than a step pushes it out, round its body (the push is remembered for steering)
    _wn.set(0, 0, 0);
    for (const c of map.colliders) {
      if (c.max.y <= ai.pos.y + 0.7 || c.min.y > ai.pos.y + 1.5) continue;
      const nx = Math.max(c.min.x, Math.min(ai.pos.x, c.max.x)), nz = Math.max(c.min.z, Math.min(ai.pos.z, c.max.z));
      const dx = ai.pos.x - nx, dz = ai.pos.z - nz, d = Math.hypot(dx, dz);
      if (d >= AI.radius + 0.08) continue;   // (a few cm out still counts as touching it)
      if (d < 1e-4) {   // inside it: out the nearest side
        const cx = (c.min.x + c.max.x) / 2, cz = (c.min.z + c.max.z) / 2;
        const ox = (c.max.x - c.min.x) / 2 - Math.abs(ai.pos.x - cx), oz = (c.max.z - c.min.z) / 2 - Math.abs(ai.pos.z - cz);
        if (ox < oz) { const sx = Math.sign(ai.pos.x - cx) || 1; ai.pos.x += sx * (ox + AI.radius); _wn.x += sx; }
        else { const sz = Math.sign(ai.pos.z - cz) || 1; ai.pos.z += sz * (oz + AI.radius); _wn.z += sz; }
        continue;
      }
      _wn.x += dx / d; _wn.z += dz / d;
      if (d >= AI.radius) continue;
      ai.pos.x += (dx / d) * (AI.radius - d);
      ai.pos.z += (dz / d) * (AI.radius - d);
    }
    if (_wn.lengthSq() > 1e-6) {
      _wn.normalize();
      ai.wallN.copy(_wn); ai.wallT = 0.4;
      // its speed into the wall goes (it used to keep pushing into it)
      const vin = ai.vel.x * _wn.x + ai.vel.z * _wn.z;
      if (vin < 0) { ai.vel.x -= vin * _wn.x; ai.vel.z -= vin * _wn.z; }
    }
    // the safe zone: pushed back out of it
    { const S = map.safe, ex = ai.pos.x - S.x, ez = ai.pos.z - S.z, d = Math.hypot(ex, ez), R = S.r + AI.radius;
      if (d < R) { const k = d > 1e-3 ? R / d : 0; ai.pos.x = S.x + (k ? ex * k : R); ai.pos.z = S.z + (k ? ez * k : 0); } }
    const g = map.groundAt(ai.pos.x, ai.pos.z, ai.pos.y + 0.7);
    if (g > ai.pos.y) ai.pos.y = Math.min(g, ai.pos.y + dt * 4);
    else { ai.vel.y -= 14 * dt; ai.pos.y = Math.max(g, ai.pos.y + ai.vel.y * dt); if (ai.pos.y === g) ai.vel.y = 0; }
    const sp = Math.hypot(ai.vel.x, ai.vel.z);
    if (sp > 0.3 && !turning) {   // turns quickly charging, more slowly walking (its hands keep up with the turn)
      const yaw = Math.atan2(ai.vel.x, ai.vel.z), d = Math.atan2(Math.sin(yaw - ai.yaw), Math.cos(yaw - ai.yaw));
      ai.yaw += d * Math.min(1, dt * (sp > 2.5 ? 7 : 3.5));
    }
  }
  const _me = new THREE.Vector3();
  // the computer one's whip: from this far, tail up for windUp s (you hear it rattle), and it no longer follows you
  // for the last bit of it: step aside, or get behind something
  const AI_WHIP = { near: 2, far: 4.6, windUp: 0.95, lock: 0.7, hitR: 0.36 };
  function stepAI(dt) {
    if (!ai.m || !ai.m.root.visible) aiReset();
    ai.t += dt;
    G.camera.getWorldPosition(_me);
    const dx = _me.x - ai.pos.x, dz = _me.z - ai.pos.z, dist = Math.hypot(dx, dz), dy = _me.y - ai.pos.y;
    const inSafe = map.inSafe(_me.x, _me.z);
    ai.ballT -= dt;
    ai.whipT -= dt;
    if (ai.state !== 'whip') ai.m.tail?.raise(false);
    ai.hurtT -= dt;
    if (ai.state === 'jump') { stepJump(dt); return; }
    sense(dt, dx, dz, dist, dy);
    const sensed = ai.sees || ai.hears;
    ai.roarT -= dt;
    ai.sniffT -= dt;
    // you lie there playing dead: sooner or later it comes to have a sniff at you
    if (playdead.fooled && ai.sniffT <= 0 && dist < 18 && (ai.state === 'idle' || ai.state === 'walk' || (ai.state === 'search' && ai.arrived)) && Math.random() < dt * 0.3) { ai.state = 'sniff'; ai.t = 0; ai.arrived = false; ai.sniffT = 30; ai.breathT = 0; }
    if (ai.state === 'sniff') stepSniff(dt, dist, inSafe);
    else if (ai.state === 'idle' || ai.state === 'walk') {
      if (ai.state === 'idle') {
        aiMove(_v2.set(0, 0, 0), 0, dt);
        ai.breathT -= dt;
        if (ai.breathT <= 0) { ai.breathT = 3; aiVoice('breath', 1.6, 0.8); }
        if (ai.t > 3 + Math.random()) { ai.state = 'walk'; ai.t = 0; aiPick(); }
      } else {
        // (a long way from you it doesn't dawdle)
        aiMove(map.nav.toward(ai.pos, ai.to.x, ai.to.z, dt, _v2), dist > 32 ? AI.searchSpeed : AI.walkSpeed, dt);
        if (ai.pos.distanceTo(_v2.copy(ai.to).setY(ai.pos.y)) < 1 || ai.t > 45) { ai.state = 'idle'; ai.t = 0; }
      }
      if (ai.alert >= 1) aiNotice();
      else if (sensed && ai.alert >= SENSE.look) {   // something there: it stops, turns and growls, then comes to look
        ai.state = 'look'; ai.t = 0; ai.arrived = false;
        ai.heard.copy(ai.sees ? ai.seen : ai.heard);
        aiVoice('roar', 1.1, 0.6, 3);
      }
    } else if (ai.state === 'look') {
      if (ai.sees) ai.heard.copy(ai.seen);
      ai.breathT -= dt;
      if (ai.breathT <= 0) { ai.breathT = 2.6 - 1.2 * ai.alert; aiVoice('breath', 1.4, 0.75); }
      if (ai.t < 0.7) { aiMove(_v2.set(0, 0, 0), 0, dt); aiTurn(ai.heard.x, ai.heard.z, dt); }
      else if (!ai.arrived) {
        aiMove(map.nav.toward(ai.pos, ai.heard.x, ai.heard.z, dt, _v2), AI.walkSpeed * 1.15, dt);
        if (Math.hypot(ai.heard.x - ai.pos.x, ai.heard.z - ai.pos.z) < 1.2) { ai.arrived = true; ai.t = 0.7; }
      } else aiMove(_v2.set(0, 0, 0), 0, dt);
      if (ai.alert >= 1) aiNotice();
      else if (inSafe || ai.alert <= 0 || (ai.arrived && ai.t > 3.5 && !sensed)) { ai.state = 'walk'; ai.t = 0; aiPick(inSafe); }
    } else if (ai.state === 'notice') {
      aiMove(_v2.set(0, 0, 0), 0, dt);
      aiTurn(_me.x, _me.z, dt, 9, 4.5);
      if (inSafe || myDead) aiGiveUp();
      else if (ai.t >= AI.roarTime) { ai.state = 'run'; ai.t = 0; ai.lostT = 0; ai.roarT = 6; ai.seen.copy(_me); }
    } else if (ai.state === 'search') {   // lost you: to where it last saw you, then a look round
      ai.breathT -= dt;
      if (ai.breathT <= 0) { ai.breathT = 2.2; aiVoice('breath', 1.5, 0.7); }
      if (!ai.arrived) {
        aiMove(map.nav.toward(ai.pos, ai.seen.x, ai.seen.z, dt, _v2), AI.searchSpeed, dt);
        if (Math.hypot(ai.seen.x - ai.pos.x, ai.seen.z - ai.pos.z) < 1.2 || ai.t > 18) { ai.arrived = true; ai.t = 0; }
      } else aiMove(_v2.set(0, 0, 0), 0, dt);
      if (inSafe) aiGiveUp();
      else if (ai.alert >= 1 && sensed) { ai.state = 'run'; ai.t = 0; ai.lostT = 0; aiVoice('spot', 1.3, 1, 4); ai.roarT = 7; }
      else if (ai.arrived && ai.t > 3) { ai.state = 'walk'; ai.t = 0; ai.alert = Math.min(ai.alert, 0.3); aiPick(); }
    } else if (ai.state === 'run') {
      if (ai.roarT <= 0) { ai.roarT = 7; aiVoice('roar', 1.5, 1, 4); }
      if (sensed) { ai.lostT = 0; ai.seen.copy(_me); } else ai.lostT += dt;
      // where it's going: at you while it can tell where you are, else where it last saw you
      const tx = ai.lostT < 0.4 ? _me.x : ai.seen.x, tz = ai.lostT < 0.4 ? _me.z : ai.seen.z;
      const gx = tx - ai.pos.x, gz = tz - ai.pos.z, gd = Math.hypot(gx, gz);
      // stuck behind something: go round it for a moment
      if (ai.t > 1) { if (ai.last.distanceTo(ai.pos) < 0.8) { ai.stuck = 1; ai.side = -ai.side; } ai.last.copy(ai.pos); ai.t = 0; }
      map.nav.toward(ai.pos, tx, tz, dt, _v2);
      if (ai.stuck > 0) { ai.stuck -= dt; _v2.set(-gz * ai.side, 0, gx * ai.side); }
      aiMove(_v2, gd < 3 ? AI.chaseSpeed * 0.7 : AI.chaseSpeed, dt);
      // you're up on something it can't walk onto: it jumps up there (or onto what blocks its way)
      const gMe = map.groundAt(_me.x, _me.z, _me.y - 0.3);
      if (!myDead && sensed && gMe > ai.pos.y + 0.6 && gMe < ai.pos.y + 4.6 && dist < 7) {
        _v2.set(-dx, 0, -dz).setLength(Math.min(0.6, dist * 0.5)).add(_me);
        if (Math.abs(map.groundAt(_v2.x, _v2.z, gMe + 0.1) - gMe) > 0.05) _v2.copy(_me);
        if (startJump(_v2.setY(gMe))) return;
      } else if (ai.stuck > 0.8 && !map.nav.reaches(tx, tz, 1.5)) {   // (where it can walk to you it goes round, through the door)
        _v2.set(gx, 0, gz).setLength(1.3).add(ai.pos);
        const g = map.groundAt(_v2.x, _v2.z, ai.pos.y + 4.6);
        if (g > ai.pos.y + 0.6 && startJump(_v2.setY(g))) return;
      }
      // you're out of reach (far, or up high): a baseball at you, every 20 s
      if (ai.sees && ai.ballT <= 0 && (dist > 9 || (dy > 1.6 && dist > 3)) && dist < 17) { ai.state = 'throw'; ai.attack = { side: 'R', t: 0 }; ai.thrown = false; }
      // a tail to whip with: it stops, and the tail rises
      if (ai.m.tail && ai.sees && ai.whipT <= 0 && dist > AI_WHIP.near && dist < AI_WHIP.far && Math.abs(dy) < 2.6) { ai.state = 'whip'; ai.t = 0; ai.whipped = 0; ai.m.tail.raise(true); aiVoice('rattle', 1, 1, 4); return; }
      if (myDead) { ai.state = 'walk'; ai.t = 0; aiPick(); }
      else if (inSafe) aiGiveUp();
      else if (ai.lostT > SENSE.lose) { ai.state = 'search'; ai.t = 0; ai.arrived = false; }
      else if (!playdead.fooled && dist < AI.reach && dy > -0.8 && dy < 1.9) { ai.state = 'attack'; ai.attack = { side: Math.random() < 0.5 ? 'L' : 'R', t: 0 }; aiVoice('roar', 1.8, 1.2, 4); }
    } else if (ai.state === 'attack') {
      aiMove(_v2.set(dx, 0, dz), 1.2, dt);
      const k0 = ai.attack.t;
      ai.attack.t = Math.min(1, ai.attack.t + dt / AI.attackTime);
      if (k0 < 0.6 && ai.attack.t >= 0.6 && !myDead && dist < AI.hitReach && dy > -0.8 && dy < 2.1) aiStrike();
      if (ai.attack.t >= 1) { ai.state = myDead ? 'feast' : 'run'; ai.t = 0; }
    } else if (ai.state === 'throw') {   // a wind-up and a throw with its right arm
      aiMove(_v2.set(dx, 0, dz), 0.5, dt);
      ai.attack.t = Math.min(1, ai.attack.t + dt / 0.7);
      if (!ai.thrown && ai.attack.t >= 0.6) { ai.thrown = true; aiThrow(); }
      if (ai.attack.t >= 1) { ai.state = 'run'; ai.t = 0; }
    } else if (ai.state === 'whip') {
      aiMove(_v2.set(0, 0, 0), 0, dt);
      if (ai.t < AI_WHIP.lock) { aiTurn(_me.x, _me.z, dt, 9, 4.5); ai.whipAt.copy(_me).setY(_me.y - WHIP.body); }
      if (!ai.whipped && ai.t >= AI_WHIP.windUp) {
        ai.whipped = 1; ai.whipT = WHIP.cooldown;
        whipFrom(ai.m, ai.whipFrom);
        ai.m.tail.strike(ai.whipAt);
        sound('whip', ai.whipAt, 1.1, 1, 4);
      } else if (ai.whipped === 1 && ai.t >= AI_WHIP.windUp + TAIL_STRIKE) {
        ai.whipped = 2;
        const miss = whipMiss(ai.whipFrom, ai.whipAt, _me);
        if (!myDead && miss.d < AI_WHIP.hitR && clearLine(ai.whipFrom, _me)) aiKill(miss.tear, 'tail');
      }
      if (ai.t >= AI_WHIP.windUp + 0.6) { if (myDead) ai.state = 'feast'; else if (inSafe) aiGiveUp(); else { ai.state = 'run'; ai.lostT = 0; } ai.t = 0; }
    } else if (ai.state === 'hurt') {   // punched: knocked back a step, rearing up, still facing you; then at you again
      const yaw = ai.yaw;
      aiMove(_v2.set(0, 0, 0), 0, dt);
      ai.yaw = yaw;
      aiTurn(_me.x, _me.z, dt, 6, 3);
      if (myDead || inSafe) aiGiveUp();
      else if (ai.t >= FIST.stagger) { ai.state = 'run'; ai.t = 0; ai.lostT = 0; ai.stuck = 0; ai.seen.copy(_me); }
    } else if (ai.state === 'feast') {
      aiMove(_v2.set(0, 0, 0), 0, dt);
      ai.breathT -= dt;
      if (ai.breathT <= 0) { ai.breathT = 2; aiVoice('breath', 2, 0.7); }
      if (ai.t > 5) { ai.state = 'walk'; ai.t = 0; ai.alert = 0; aiPick(); }
    }
    poseAI(dt);
  }
  // over you, breathing you in: keep still
  function stepSniff(dt, dist, inSafe) {
    if (!playdead.fooled) {   // you moved
      if (inSafe || myDead) { aiGiveUp(); return; }
      ai.alert = 1; ai.seen.copy(_me);
      say('IT NOTICED YOU', 'RUN', 2, '#ff4a30');
      aiNotice();
      return;
    }
    if (!ai.arrived) {
      aiMove(map.nav.toward(ai.pos, _me.x, _me.z, dt, _v2), AI.walkSpeed, dt);
      if (dist < 1.25) { ai.arrived = true; ai.t = 0; ai.breathT = 0; } else if (ai.t > 20) { ai.state = 'walk'; ai.t = 0; aiPick(); }
      return;
    }
    aiMove(_v2.set(0, 0, 0), 0, dt);
    aiTurn(_me.x, _me.z, dt, 5, 2);
    if ((ai.breathT -= dt) <= 0) { ai.breathT = 0.95; aiVoice('breath', 1.7, 1.25, 1.6); for (const h of G.hands) G.pulse(h, 0.25, 90); }
    if (ai.t > 3.6) { ai.alert = 0; ai.state = 'walk'; ai.t = 0; aiVoice('grunt', 0.9, 0.8, 2); aiPick(true); }
  }
  function poseAI(dt) {
    ai.m.root.position.copy(ai.pos);
    ai.m.root.rotation.set(0, ai.yaw, 0);
    // looking: at you, at where the noise was, or round about (searching); wandering: straight ahead
    let st = ai.state, look = _me;
    if (st === 'throw') st = 'attack';
    else if (st === 'whip') st = 'idle';
    else if (st === 'notice' || st === 'hurt') st = 'roar';
    else if (st === 'look' || st === 'search' || st === 'sniff') {
      const still = ai.arrived || (st === 'look' && ai.t < 0.7);
      st = still ? 'idle' : 'walk';
      if (ai.state === 'search' && ai.arrived) {
        const a = ai.yaw + Math.sin(ai.t * 1.6) * 1.0;
        look = ai.lookAt.set(ai.pos.x + Math.sin(a) * 5, ai.pos.y + 1, ai.pos.z + Math.cos(a) * 5);
      } else look = ai.sees || ai.state === 'sniff' ? _me : ai.state === 'look' ? ai.heard : ai.seen;
    } else if (st === 'idle' || st === 'walk') look = null;
    else if (st === 'run' && ai.lostT > 0.4) look = ai.seen;
    const J = ai.state === 'jump' ? ai.jump : null;
    const jump = J && { phase: J.phase, k: J.phase === 'air' ? J.t : J.phase === 'pre' ? Math.min(1, J.pt / JUMP_PRE) : J.first ? 0 : Math.min(1, J.pt / JUMP_LAND), first: J.first };
    ai.m.pose({ mode: 'ai', state: st, look, attack: ai.attack, roar: ai.state === 'notice' ? Math.min(1, ai.t / AI.roarTime) : ai.state === 'hurt' ? Math.min(1, ai.t / FIST.stagger) : 0, jump }, dt);
    if (ai.state !== 'idle') hunt.drip(ai.m, dt);
  }
  // a leap onto higher ground: a high arc to the spot, no walls on the way. It crouches first (JUMP_PRE s),
  // flies, and lands on its knuckles, sinking into it (JUMP_LAND s) before it runs on (monster.js JUMP)
  const JUMP_PRE = 0.26, JUMP_LAND = 0.3;
  function startJump(to) {
    if (map.inSafe(to.x, to.z, 0.8)) return false;
    const h = Math.max(0, to.y - ai.pos.y);
    ai.jump = { from: ai.pos.clone(), to: to.clone(), phase: 'pre', pt: 0, t: 0, dur: 0.5 + 0.07 * h, top: Math.max(ai.pos.y, to.y) + 1.1, first: false };
    ai.state = 'jump';
    ai.yaw = Math.atan2(to.x - ai.pos.x, to.z - ai.pos.z);
    ai.vel.set(0, 0, 0);
    aiVoice('roar', 1.6, 1.15, 4);
    return true;
  }
  function stepJump(dt) {
    const J = ai.jump;
    J.first = false;
    if (J.phase === 'pre') {   // crouching, gathering itself
      J.pt += dt;
      if (J.pt >= JUMP_PRE) { J.phase = 'air'; J.pt = 0; aiVoice('grunt', 1, 0.8, 3); }
    } else if (J.phase === 'air') {
      J.t = Math.min(1, J.t + dt / J.dur);
      const k = J.t, c = 2 * J.top - (J.from.y + J.to.y) / 2;   // a parabola through the top
      const prev = ai.pos.clone();
      ai.pos.set(J.from.x + (J.to.x - J.from.x) * k, (1 - k) * (1 - k) * J.from.y + 2 * (1 - k) * k * c + k * k * J.to.y, J.from.z + (J.to.z - J.from.z) * k);
      ai.vel.subVectors(ai.pos, prev).divideScalar(Math.max(dt, 1e-3));
      if (k >= 1) {
        ai.pos.copy(J.to);
        ai.vel.set(0, 0, 0);
        J.phase = 'land'; J.pt = 0; J.first = true;
        sound('stomp', ai.pos, 0.9, 0.8, 2.5);
        G.addDecal(ai.pos.x, ai.pos.y, ai.pos.z, 0.4, { grow: 0.6 });
      }
    } else {   // landed: sinks into it, then runs on
      J.pt += dt;
      if (J.pt >= JUMP_LAND) { ai.state = 'run'; ai.t = 0; ai.stuck = 0; ai.jump = null; }
    }
    poseAI(dt);
  }
  // its swipe hit you: now and then it only gets an arm. It stops to eat that, so you can get away and find another
  // one (gore/graft.js); the next time it has you
  function aiStrike() {
    const gone = G.LOST_ARMS, tear = ['head', 'L', 'R', 'body'].filter((k) => !gone[k])[(Math.random() * (gone.L || gone.R ? 3 : 4)) | 0];
    if ((tear !== 'L' && tear !== 'R') || gone.L || gone.R) { aiKill(tear); return; }
    aiTakeArm(tear);
  }
  function aiTakeArm(S) {
    G.camera.getWorldPosition(_me);
    if (map.inSafe(_me.x, _me.z)) return;
    ai.m.clawWorld(ai.attack?.side ?? 'R', _v3);
    hunt.applyLimb({ k: 'limb', v: myNr(), side: S, hs: '', id: 200000 + (aiKillN++ % 1000), x: _me.x, y: _me.y, z: _me.z, yaw: Math.atan2(_me.x - ai.pos.x, _me.z - ai.pos.z), at: _v3.toArray() });
    aiVoice('chomp', 1.6, 1, 3);
    _v.set(_me.x - ai.pos.x, 0, _me.z - ai.pos.z).setLength(4.2);
    G.velocity.set(_v.x, 2.2, _v.z);
    for (const h of G.hands) h.anchor = null;
    ai.state = 'feast'; ai.t = 1.2; ai.alert = 0;
  }
  function aiKill(tear = ['head', 'L', 'R', 'body'][(Math.random() * 4) | 0], how = null) {
    G.camera.getWorldPosition(_me);
    if (map.inSafe(_me.x, _me.z)) return;
    const toMe = Math.atan2(_me.x - ai.pos.x, _me.z - ai.pos.z);
    hunt.makeCorpse(200000 + (aiKillN++ % 1000), _me, toMe, G.myColor, tear);
    die(null, how);
  }

  // ---------- fists (gore/punch.js) ----------
  // Nobody dies of a punch here (only Bonegrin kills on this map). A hard one makes him stagger: the computer one
  // is knocked back and loses the swipe he was making, a player can't push off for a moment. Then he shakes them
  // off for a few seconds, so he can't be held there for good. Apes only shove each other, and not out of the safe
  // zone. Message: fist { v: who, a: where, d: which way, s: how hard (0..100), p: part }.
  const FIST = { hard: 0.35, stagger: 0.7, again: 3.5, back: 3.2, shove: 1.6, stun: 0.35 };
  const shapes = ['head', 'body'].map((part) => ({ part, a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0 }));
  let stunnedAt = -99;
  function punchShapes(who) {
    const [hd, bd] = shapes, big = who === 'ai' || (game.ph === 'round' && who === game.pick);
    if (who === 'ai') {
      ai.m.eyeWorld(hd.a);
      _v3.set(Math.sin(ai.yaw), 0, Math.cos(ai.yaw));
      hd.a.addScaledVector(_v3, -0.12);
      bd.a.copy(hd.a).addScaledVector(_v3, -0.2).setY(hd.a.y - 0.25);
      bd.b.copy(ai.pos).addScaledVector(_v3, -0.1).setY(ai.pos.y + 0.45);
    } else {
      const p = G.NET.remote?.(who);
      if (!p?.group.visible) return [];
      hd.a.copy(p.head.position).add(p.group.position);
      bd.a.copy(hd.a).setY(hd.a.y - (big ? 0.35 : 0.19));
      bd.b.copy(hd.a).setY(hd.a.y - (big ? 0.9 : 0.56));
    }
    hd.b.copy(hd.a).setY(hd.a.y - 0.01);
    hd.r = big ? 0.24 : 0.125; bd.r = big ? 0.36 : 0.15;
    return shapes;
  }
  function punchHit(who, m, at, dir) {
    if (who !== 'ai') { G.NET.sendGame?.({ k: 'fist', v: who, a: [r2(at.x), r2(at.y), r2(at.z)], d: [r2(dir.x), r2(dir.y), r2(dir.z)], s: Math.round(m.k * 100), p: m.p }); return; }
    ai.alert = 1;                                             // he knows where you are now
    ai.seen.copy(G.camera.getWorldPosition(_me));
    if (m.k < FIST.hard || ai.hurtT > 0 || ai.state === 'jump') return;
    ai.hurtT = FIST.again;
    ai.state = 'hurt'; ai.t = 0; ai.attack = null;
    ai.vel.set(dir.x, 0, dir.z);
    if (ai.vel.lengthSq() > 1e-6) ai.vel.setLength(FIST.back * (0.5 + 0.5 * m.k));
    aiVoice('grunt', 1.6, 0.8, 4);
  }
  function punched(d) {   // somebody's fist: everyone sees and hears it, the one it hit is shoved
    const k = THREE.MathUtils.clamp(d.s / 100, 0, 1), dir = new THREE.Vector3().fromArray(d.d);
    G.punchFx(_v3.fromArray(d.a), dir, k, d.p === 'head');
    if (d.v !== myNr() || myDead || G.HOOKS.carried) return;
    G.camera.getWorldPosition(_me);
    for (const h of G.hands) G.pulse(h, 0.4 + 0.6 * k, 100);
    if (!hunt.on && map.inSafe(_me.x, _me.z)) return;
    G.velocity.addScaledVector(dir, FIST.shove * (0.4 + 0.6 * k) * (hunt.on ? 0.6 : 1));
    const now = performance.now() / 1000;
    if (hunt.on && k >= FIST.hard && now - stunnedAt > FIST.again) { stunnedAt = now; G.HOOKS.stun = FIST.stun; redOut.visible = true; redOut.material.opacity = 0.3; deadT = 1.7; }
  }
  const punch = {
    on: () => active && !hunt.on && !myDead,
    foes: () => (game.ph === 'solo' ? (ai.m?.root.visible ? ['ai'] : []) : (roster()?.players ?? []).filter((nr) => nr !== myNr() && !(game.ph === 'round' && game.dead.has(nr)))),
    shapes: punchShapes, clear: clearLine, hit: punchHit,
  };

  // ---------- the tail whip (whip.js), for the monsters that have a tail ----------
  const whip = createWhip(G, {
    map: here, sound, say: (...a) => say(...a), cast: castLine, monster: () => hunt.monster,
    on: () => hunt.on && game.ph === 'round' && !!hunt.monster?.tail,
    apes: () => (roster()?.players ?? []).filter((nr) => nr !== myNr() && !game.dead.has(nr)),
    headOf: (nr, out) => { const p = G.NET.remote?.(nr); return p?.group.visible ? p.head.getWorldPosition(out) : null; },
    slay: (nr, tear) => hunt.slay(nr, tear, 'tail'),
    tailOf: (nr) => remoteMonsters.get(nr)?.tail,
  });

  // ---------- the baseball ----------
  // Shady: the baboon can throw a ball at a player; it knocks them down (they drop and can't move for half a
  // second); 20 s between throws; a button that doesn't block the view; thrown with your arm. The ball sits
  // on the back of your left wrist when it's ready (a ring round it fills up again after a throw): grab it
  // with your right hand, swing, let go. A light toss puts it back. Throws near someone bend a little
  // toward them. The computer baboon throws one at you too when you're out of its reach.
  // Messages: ball {id, p, v} from the baboon, bonk {v, id} from whoever it hit (their client decides).
  const BALL = { r: 0.06, cooldown: 20, stun: 0.5, throwMult: 1.35, maxSpeed: 26, life: 6, g: 9.8, hitR: 0.2, assist: 0.26 };
  const ballTex = (() => {   // white leather, two red seams that wind round it, stitches across them
    const c = document.createElement('canvas'); c.width = 512; c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = '#f2ede2'; x.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 1400; i++) { x.fillStyle = `rgba(150,135,110,${Math.random() * 0.06})`; x.fillRect(Math.random() * 512, Math.random() * 256, 2 + Math.random() * 5, 2 + Math.random() * 5); }
    const seam = (u, k) => 128 + k * 70 * Math.cos(u * 4 * Math.PI) - k * 0;   // two waves round the ball
    for (const k of [1, -1]) {
      const off = k > 0 ? 0 : 0.25;
      x.strokeStyle = 'rgba(200,190,170,0.9)'; x.lineWidth = 3; x.beginPath();
      for (let i = 0; i <= 256; i++) { const u = i / 256, X = u * 512, Y = 128 + 70 * Math.cos((u + off) * 4 * Math.PI) * 0.62 * k + (k > 0 ? -18 : 18); i ? x.lineTo(X, Y) : x.moveTo(X, Y); }
      x.stroke();
      x.strokeStyle = '#c8202a'; x.lineWidth = 2.2;
      for (let i = 0; i < 64; i++) {   // little V stitches along the seam
        const u = (i + 0.5) / 64, X = u * 512, Y = 128 + 70 * Math.cos((u + off) * 4 * Math.PI) * 0.62 * k + (k > 0 ? -18 : 18);
        const d = -70 * 0.62 * k * 4 * Math.PI * Math.sin((u + off) * 4 * Math.PI) / 512, nx = -d, ny = 1, L = Math.hypot(nx, ny);
        x.beginPath(); x.moveTo(X - 4 + nx / L * 6, Y + ny / L * 6); x.lineTo(X, Y); x.lineTo(X - 4 - nx / L * 6, Y - ny / L * 6); x.stroke();
      }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  })();
  const ballGeo = new THREE.SphereGeometry(BALL.r, 24, 16), ballMat = new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.6 });
  const balls = [];   // flying: { mesh, pos, vel, t, by, id, hit }
  let ballN = 0;
  const myBall = { state: 'ready', t: 0, hand: null, mesh: new THREE.Mesh(ballGeo, ballMat) };
  // the button: on the back of your left wrist (grip space: +y back along the forearm, -x the back of a left hand)
  const holder = new THREE.Group();
  holder.position.set(-0.055, 0.12 * HAND_LEN, 0.005);   // (the wrist: half a palm back from the grip)
  const ring = createRing(BALL.cooldown), drawRing = ring.draw;
  ring.mesh.rotation.y = -Math.PI / 2;   // faces -x, out of the back of the wrist
  holder.add(ring.mesh);
  const restBall = myBall.mesh;
  restBall.position.set(-0.045, 0, 0);
  holder.add(restBall);
  drawRing(1);
  let ringT = 0;
  function stepHolder(dt) {
    const left = G.hands.find((h) => h.source && h.handedness === 'left');
    if (!hunt.on || !left) { if (holder.parent) holder.removeFromParent(); return; }
    if (holder.parent !== left.grip) left.grip.add(holder);
    if (myBall.state === 'cooldown') {
      myBall.t -= dt;
      ringT -= dt;
      if (ringT <= 0) { ringT = 0.25; drawRing(1 - Math.max(0, myBall.t) / BALL.cooldown); }
      if (myBall.t <= 0) { myBall.state = 'ready'; drawRing(1); restBall.visible = true; G.pulse(left, 0.4, 60); }
    }
  }
  // grabbing near the wrist button with your right hand takes the ball
  function takeBall(h) {
    if (!hunt.on || myBall.state !== 'ready' || handSide(h) !== 'R' || !holder.parent) return false;
    if (restBall.getWorldPosition(_v).distanceTo(h.pos) > 0.13 * (G.playerForm?.scale ?? 1)) return false;
    myBall.state = 'held';
    myBall.hand = h;
    h.grip.add(restBall);
    restBall.position.set(0, -0.005, -0.045);
    G.pulse(h, 0.5, 50);
    return true;
  }
  function stowBall() {
    holder.add(restBall);
    restBall.position.set(-0.045, 0, 0);
    myBall.hand = null;
  }
  // let go of the ball: a throw (or a light toss: back on the wrist)
  function throwBall(h) {
    if (myBall.hand !== h) return false;
    _v2.copy(h.vel).multiplyScalar(BALL.throwMult);
    stowBall();
    if (_v2.length() < 1.6) { myBall.state = 'ready'; return true; }
    if (_v2.length() > BALL.maxSpeed) _v2.setLength(BALL.maxSpeed);
    aimAssist(h.pos, _v2);
    myBall.state = 'cooldown'; myBall.t = BALL.cooldown; restBall.visible = false; drawRing(0);
    const id = myNr() * 1000 + (ballN++ % 1000);
    launchBall(h.pos, _v2, myNr(), id);
    G.NET.sendGame?.({ k: 'ball', id, p: [r2(h.pos.x), r2(h.pos.y), r2(h.pos.z)], v: [r2(_v2.x), r2(_v2.y), r2(_v2.z)] });
    return true;
  }
  // the launch velocity of the given speed that hits target from p on the low arc (null if out of range)
  function lob(p, target, speed, out) {
    const dx = target.x - p.x, dz = target.z - p.z, x = Math.hypot(dx, dz), y = target.y - p.y, g = BALL.g, s2 = speed * speed;
    const disc = s2 * s2 - g * (g * x * x + 2 * y * s2);
    if (disc < 0 || x < 1e-3) return null;
    const th = Math.atan((s2 - Math.sqrt(disc)) / (g * x));
    return out.set((dx / x) * Math.cos(th) * speed, Math.sin(th) * speed, (dz / x) * Math.cos(th) * speed);
  }
  const _aim = new THREE.Vector3(), _tgt = new THREE.Vector3(), _best = new THREE.Vector3();
  function aimAssist(p, vel) {
    const r = roster(), speed = vel.length();
    let bestA = BALL.assist, found = false;
    for (const nr of r?.players ?? []) {
      if (nr === myNr() || game.dead.has(nr)) continue;
      const q = G.NET.remote?.(nr);
      if (!q || !q.group.visible) continue;
      q.head.getWorldPosition(_tgt).y -= 0.3;
      if (map.inSafe(_tgt.x, _tgt.z) || !lob(p, _tgt, speed, _aim)) continue;
      const a = _aim.angleTo(vel);
      if (a < bestA) { bestA = a; _best.copy(_aim); found = true; }
    }
    if (found) vel.lerp(_best, 0.75).setLength(speed);
  }
  function aiThrow() {
    G.camera.getWorldPosition(_tgt).y -= 0.3;
    const p = ai.m.clawWorld('R', _v3);
    if (!lob(p, _tgt, 15, _aim)) return;
    _aim.applyAxisAngle(_v4.set(0, 1, 0), (Math.random() - 0.5) * 0.03);   // a good arm, not a perfect one
    _aim.y += (Math.random() - 0.5) * 0.25;
    ai.ballT = BALL.cooldown;
    launchBall(p, _aim, 'ai', -1 - (ballN++ % 1000));
  }
  function launchBall(p, v, by, id) {
    const mesh = new THREE.Mesh(ballGeo, ballMat);
    mesh.position.copy(p);
    stage.add(mesh);
    balls.push({ mesh, pos: mesh.position, vel: new THREE.Vector3().copy(v), t: 0, by, id, hit: false });
    if (by === 'ai') aiVoice('grunt', 1, 0.9 + Math.random() * 0.2, 3);   // (a player Bonegrin's throw is silent: they are throwing it)
  }
  const _bq = new THREE.Vector3(), _bn = new THREE.Vector3(), _ba = new THREE.Vector3();
  function stepBalls(dt) {
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i];
      b.t += dt;
      if (b.t > BALL.life) { b.mesh.removeFromParent(); balls.splice(i, 1); continue; }
      for (let k = 0; k < 3; k++) {   // small steps: a fast ball can't skip through a wall
        const h = dt / 3;
        b.vel.y -= BALL.g * h;
        b.pos.addScaledVector(b.vel, h);
        for (const c of map.colliders) {
          _bq.copy(b.pos).clamp(c.min, c.max);
          const d = _bq.distanceTo(b.pos);
          if (d >= BALL.r) continue;
          if (d > 1e-5) _bn.subVectors(b.pos, _bq).divideScalar(d); else _bn.set(0, 1, 0);
          b.pos.copy(_bq).addScaledVector(_bn, BALL.r);
          const vn = b.vel.dot(_bn);
          if (vn < 0) {
            b.vel.addScaledVector(_bn, -1.45 * vn).multiplyScalar(0.85);
            if (-vn > 2.5) sound('bonk', b.pos, Math.min(1, -vn / 12), 0.7, 2);
          }
        }
      }
      const sp = b.vel.length();   // it spins as it flies or rolls
      if (sp > 0.05) b.mesh.rotateOnWorldAxis(_ba.set(b.vel.z, 0, -b.vel.x).normalize(), (sp * dt) / BALL.r);
      hitMe(b);
    }
  }
  // a ball that reaches you knocks you down (your client decides, and tells everyone)
  function hitMe(b) {
    if (b.hit || b.by === myNr() || hunt.on || myDead || !active || G.HOOKS.carried) return;
    G.camera.getWorldPosition(_me);
    if (map.inSafe(_me.x, _me.z)) return;
    const R = BALL.r + BALL.hitR;
    let hit = b.pos.distanceTo(_me) < R || b.pos.distanceTo(_v4.copy(_me).setY(_me.y - 0.35)) < R + 0.05;
    for (const h of G.hands) if (h.source && b.pos.distanceTo(h.pos) < BALL.r + 0.08) hit = true;
    if (!hit) return;
    b.hit = true;
    _bn.subVectors(b.pos, _me).setY(0.3).normalize();
    b.vel.reflect(_bn).multiplyScalar(0.35);
    knockDown(b);
    if (b.id >= 0) G.NET.sendGame?.({ k: 'bonk', v: myNr(), id: b.id });
  }
  function knockDown(b) {
    G.HOOKS.stun = BALL.stun;
    _v.copy(b.vel).setY(0);
    if (_v.lengthSq() > 1e-4) _v.setLength(-1.2);   // a little shove the way it came from... and down you go
    G.velocity.set(_v.x, Math.min(G.velocity.y, -1), _v.z);
    for (const h of G.hands) { h.anchor = null; G.pulse(h, 1, 300); }
    redOut.visible = true; redOut.material.opacity = 0.4; deadT = 1.5;
    sound('bonk', G.camera.getWorldPosition(_v), 1.6, 1);
    say('BONK!', 'YOU GOT KNOCKED DOWN', 1.2, '#ffd080');
  }
  function applyBall(d) { launchBall(_v.fromArray(d.p), _v2.fromArray(d.v), d.from, d.id); }
  function applyBonk(d) {
    const b = balls.find((x) => x.id === d.id);
    if (!b || b.hit) return;
    b.hit = true;
    b.vel.multiplyScalar(-0.3);
    sound('bonk', b.pos, 1.4, 1);
    if (d.v !== myNr()) say(`${wheelLabel(d.v)} GOT KNOCKED DOWN`, '', 1.5, '#ffd080');
  }
  function clearBalls() {
    for (const b of balls) b.mesh.removeFromParent();
    balls.length = 0;
    if (myBall.hand) stowBall();
    myBall.state = 'ready'; myBall.t = 0; restBall.visible = true; drawRing(1);
  }

  // the baboon can't come into the safe zone: you're pushed back out at its edge
  let safeSayT = 0;
  function keepOutOfSafe(dt) {
    safeSayT -= dt;
    G.camera.getWorldPosition(_v);
    const S = map.safe, ex = _v.x - S.x, ez = _v.z - S.z, d = Math.hypot(ex, ez), R = S.r + 0.35;
    if (d >= R) return;
    const nx = d > 1e-3 ? ex / d : 1, nz = d > 1e-3 ? ez / d : 0;
    G.rig.position.x += nx * (R - d);
    G.rig.position.z += nz * (R - d);
    const vin = G.velocity.x * nx + G.velocity.z * nz;
    if (vin < 0) { G.velocity.x -= vin * nx; G.velocity.z -= vin * nz; }
    if (safeSayT <= 0) { safeSayT = 6; say('SAFE ZONE', 'THE MONSTER CAN\'T GO IN THERE', 2, '#5cff9a'); }
  }

  // ---------- enter, leave, every frame ----------
  function enter() {
    active = true;
    lastWall = 0;
    map.group.visible = stage.visible = true;
    game.ph = 'solo'; game.seq = 0; game.dead.clear(); game.order = []; game.pick = 0;
    myDead = false;
    hunt.become(false);
    hunt.clearLost();
    scanner.reset(true);
    played = false;
    entering = true;   // (index.html puts you at the spawn after this; the wheel starts on the first frame)
    drawBoard();
  }
  function leave() {
    payAlone();
    soloSpin = 0;
    hunt.become(false);
    scanner.reset(true);
    hunt.dropAll();
    hunt.clearLost();
    clearBalls();
    stepHolder(0); whip.step(0);   // (off your wrists)
    active = false;
    setGhost(false);
    map.group.visible = stage.visible = false;
    aiHide();
    hunt.hideRemotes();
    for (const nr of lookedAt) G.NET.setRemoteLook?.(nr, {});
    lookedAt.clear();
    fallen.clear(); playdead.reset(); power.hide();
    hideHud();
  }
  // The game's clocks (wait, wheel, round, death) run on wall time, so a client whose frame rate drops
  // (the frame dt is capped at 0.05 s) stays in step with the master; movement and poses use the frame dt.
  let lastWall = 0, entering = false;
  function step(frameDt) {
    if (!active) return;
    const wall = performance.now() / 1000;
    const dt = lastWall ? Math.min(1, wall - lastWall) : frameDt;
    lastWall = wall;
    if (map.step(frameDt, G.camera.getWorldPosition(_eyeAt))) G.applyMapLights();   // (the lamp nearest you changed)
    stepRules(dt);
    if (!isMaster() && game.ph !== 'solo') game.tLeft = Math.max(0, game.tLeft - dt);
    if (entering) { entering = false; if (game.ph === 'solo') startSolo(); }
    if (game.ph !== 'solo') aiHide();
    else if (!stepSolo(dt)) { stepAI(frameDt); stepPay(dt); }
    if (game.ph === 'map') { game.spinT += dt; spinMaps(game.next, game.spinT); }
    if (game.ph === 'spin') { game.spinT += dt; spinWheel(game.order, game.pick, game.spinT); }
    if (hunt.on) keepOutOfSafe(frameDt);
    hunt.stepMine(frameDt);
    stepHolder(dt);
    whip.step(dt);
    stepBalls(frameDt);
    stepLooks();
    hunt.stepRemotes(frameDt);
    hunt.stepStumps(frameDt);
    fallen.step(frameDt);
    playdead.step(frameDt);
    power.step(dt, game.ph === 'round' || (game.ph === 'solo' && soloSpin <= 0));
    stepDeath(dt);
    scanner.step(frameDt);
    stepBanner(dt);
    boardT -= dt;
    if (boardT <= 0) { boardT = 0.5; drawBoard(); }
  }
  // after the other apes got their poses this frame: held apes into the baboon's hand, you too if it's you
  function afterNet(dt) {
    if (!active) return;
    hunt.carryMe(dt);
    hunt.placeHeld(dt);
    scanner.afterNet(dt);   // other apes' scanners in their hands as they are this frame
  }
  return {
    get map() { return map; }, maps, stage, switchMap, enter, leave, step, afterNet, onMessage, onGrab, onRelease, punch, scanner, handGrip: (h) => scanner.handGrip(h) ?? power.grip(h), torchHand: scanner.torchHand,
    canRip: () => !active || (hunt.on && game.ph === 'round'),
    get game() { return game; }, get iAmBaboon() { return hunt.on; }, get ai() { return ai; }, get dead() { return myDead; }, get deaths() { return deaths; },
    debug: {
      fallen, playdead, power, aiTakeArm, aiStrike, sense, SND, becomeBaboon: hunt.become, setPhase, stepAI, aiKill, aiReset, skipWheel: (i) => { if (i >= 0) game.next = i; soloSpin = Math.min(soloSpin, 1e-3); }, get soloSpin() { return soloSpin; }, makeCorpse: hunt.makeCorpse, onGrab, pickPart: hunt.pickPart, GRAB: hunt.GRAB, onRelease, stepPull: hunt.stepPull, stepBite: hunt.stepBite, mouthOf: hunt.mouthOf,
      get mouthHead() { return hunt.mouthHead; }, holds: hunt.holds, lost: hunt.lost, stumps: hunt.stumps, balls, myBall, launchBall, whip, holder, startJump, aiThrow, wheel: disc, spinWheel, get monster() { return hunt.monster; }, remoteMonsters,
    },
  };
}
