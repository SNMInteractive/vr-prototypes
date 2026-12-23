// The baboon game, on the baboon map (map.js) with the baboon monster (monster.js).
//
// Alone in the map (offline, or the only ape in your room): the baboon is the computer. It breathes in
// the dark and wanders. It has to see you (in front of it, nothing in the way) or hear you (close by, or
// running near it): then it comes to look, rears up with a hoot, and gallops at you on its knuckles, leaving
// bloody hand prints, and rips you apart. You come back at the spawn a few seconds later.
//
// Two to twenty apes in the room: a game runs by itself. A wheel at the spawn spins and picks one ape to
// be the baboon. That ape becomes the monster (bigger, longer arms, a giant's eyes) in its den at the far
// end, and everyone else runs. Only the baboon can rip anything apart: grab an ape and it is torn apart
// there (grab the head: off it comes; a hand: the arm; the body: in half). Torn apes come back as
// see-through ghosts until the next round. The baboon wins when every ape is torn apart; the apes win
// if anyone is still whole after three minutes. Then the wheel spins again.
//
// The room's master client keeps the clock and the rules and sends the state to everyone; the baboon's
// own game decides when its grab catches someone and tells everyone (net/net.js carries the messages).
import * as THREE from 'three';
import { loadBaboonKit, HAND_LEN } from './monster.js';
import { createHunt } from './hunt.js';
import { createSounds } from './sounds.js';
import { createHud } from './hud.js';
import { buildBaboonMap } from './map.js';
import { createScanner } from './scanner.js';
import { COATS } from '../net/remote-apes.js';

const ROUND_TIME = 180, SPIN_TIME = 7, WAIT_TIME = 5, END_TIME = 7;   // s
// speeds in m/s: a little slower since Shady's playtest (were chase 4.6, walk 1.5, search 2.4)
const AI = { chaseSpeed: 4.0, walkSpeed: 1.35, searchSpeed: 2.15, reach: 1.5, hitReach: 2.0, attackTime: 0.65, radius: 0.5, roarTime: 0.9 };
// The computer Bonegrin's detect zone (Shady: "make him have a detect zone cuz instantly after you go out of
// the safe zone the monster starts chasing you"). It used to see you anywhere within 18 m, all round and
// through walls. Now it has to see you (in front of it, within 12 m, nothing in the way) or hear you (3.5 m
// all round, 7 m when you move fast), and right next to it (2 m) it always knows. Seeing or hearing you
// fills its alert, faster the closer you are, and the alert drains when it can't. Part full: it stops,
// turns, growls and comes to look. Full: it rears up, roars, and charges. Charging, it keeps you while it
// can see you (any way round, 22 m) or hear you; 3 s without either and it goes to where it last saw you
// and searches there. Step into the safe zone and it gives up and goes off somewhere far from it.
const SENSE = { see: 12, seeCos: Math.cos(1.13), hear: 3.5, hearFast: 7, fastSpeed: 2.2, touch: 2, chaseSee: 22, lose: 3, drain: 0.3, look: 0.4 };

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const ease = (k) => 1 - (1 - k) ** 3;

export async function createBaboonGame(G) {
  const kit = await loadBaboonKit('assets/baboon.glb', G.envMap);
  const map = buildBaboonMap(G.scene);
  map.bakeSun(G.renderer);   // the moon's shadows; again when the models below are in
  // skull piles and stone statues show up when their models are in; colliders are there from the start
  Promise.all([map.loadPiles(), map.loadStatues()]).then(() => map.bakeSun(G.renderer));
  const coatOf = (nr) => G.NET.remote?.(nr)?.color ?? COATS[(nr - 1) % COATS.length];   // their own coat (the lobby's dye station)
  const myNr = () => G.NET.roster?.()?.me ?? 0;

  const { SND, sound } = createSounds(G);

  const _eyeAt = new THREE.Vector3();

  // ---------- the wheel ----------
  const wheel = new THREE.Group();
  wheel.position.copy(map.wheel);
  map.group.add(wheel);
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
  function drawWheel(order) {
    const c = wheelCanvas.getContext('2d'), n = Math.max(1, order.length);
    c.clearRect(0, 0, 512, 512);
    c.fillStyle = '#111'; c.beginPath(); c.arc(256, 256, 255, 0, Math.PI * 2); c.fill();
    if (!order.length) {
      c.fillStyle = '#c8b090'; c.font = 'bold 44px monospace'; c.textAlign = 'center';
      c.fillText('BONEGRIN', 256, 240); c.fillText('WHEEL', 256, 300);
    }
    order.forEach((nr, i) => {
      // segment i is centred at (i + 0.5) / n of a turn clockwise from the top
      const a0 = -Math.PI / 2 + (i / n) * Math.PI * 2, a1 = a0 + Math.PI * 2 / n, am = (a0 + a1) / 2;
      c.fillStyle = '#' + new THREE.Color(coatOf(nr)).multiplyScalar(i % 2 ? 0.75 : 1).getHexString();
      c.beginPath(); c.moveTo(256, 256); c.arc(256, 256, 250, a0, a1); c.closePath(); c.fill();
      c.save(); c.translate(256, 256); c.rotate(am);
      c.fillStyle = '#fff'; c.font = `bold ${n > 10 ? 22 : 30}px monospace`; c.textAlign = 'right';
      c.fillText(wheelLabel(nr), 236, 10);
      c.restore();
    });
    c.fillStyle = '#2a1a10'; c.beginPath(); c.arc(256, 256, 28, 0, Math.PI * 2); c.fill();
    wheelTex.needsUpdate = true;
  }
  drawWheel([]);
  let wheelTicks = -1;
  function spinWheel(order, pick, t) {   // t: seconds since the spin started
    const n = Math.max(1, order.length), i = Math.max(0, order.indexOf(pick));
    const final = ((i + 0.5) / n) * Math.PI * 2 + Math.PI * 2 * 6;
    const k = Math.min(1, t / (SPIN_TIME - 1.5));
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
  map.group.add(board);
  // its post stands behind it, up to the top (it used to stand in front of the bottom line: Shady couldn't
  // read the little words)
  const boardPost = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.0, 0.12), wm.metal);
  boardPost.position.copy(map.board).add(_v.set(-Math.sin(board.rotation.y) * 0.09, 1.0, -Math.cos(board.rotation.y) * 0.09));
  map.group.add(boardPost);
  function drawBoard() {
    const c = boardCanvas.getContext('2d');
    c.fillStyle = '#0b0606'; c.fillRect(0, 0, 512, 320);
    c.strokeStyle = '#5a1010'; c.lineWidth = 8; c.strokeRect(4, 4, 504, 312);
    c.fillStyle = '#ff5030'; c.font = 'bold 44px monospace'; c.textAlign = 'center';
    c.fillText('BONEGRIN', 256, 58);
    c.font = 'bold 28px monospace'; c.fillStyle = '#e8d0b0';
    const r = roster(), n = r ? r.players.length : 1;
    const lines = [];
    if (game.ph === 'solo') lines.push('ALONE. IT IS HUNTING YOU', `NEED 2-20 APES FOR A GAME`);
    else if (game.ph === 'wait') lines.push(`${n} APES HERE`, `WHEEL SPINS IN ${Math.ceil(game.tLeft)}`);
    else if (game.ph === 'spin') lines.push('SPINNING THE WHEEL...');
    else if (game.ph === 'round') {
      const alive = game.order.filter((nr) => nr !== game.pick && !game.dead.has(nr) && r?.players.includes(nr)).length;
      lines.push(`BONEGRIN: ${wheelLabel(game.pick)}`, `${alive} APES STILL WHOLE`, `TIME ${Math.floor(game.tLeft / 60)}:${String(Math.floor(game.tLeft % 60)).padStart(2, '0')}`);
    } else if (game.ph === 'end') lines.push(game.win === 'baboon' ? 'BONEGRIN WINS' : 'THE APES SURVIVED', `NEXT SPIN IN ${Math.ceil(game.tLeft)}`);
    lines.forEach((l, i) => c.fillText(l, 256, 130 + i * 52));
    // the little words at the bottom: big and bright enough to read from the spawn
    c.fillStyle = '#5a1010'; c.fillRect(8, 262, 496, 4);
    c.font = 'bold 24px monospace'; c.fillStyle = '#ffd9a8';
    const tip = 'A: FLASHLIGHT  ONLY BONEGRIN CAN RIP';
    const w = c.measureText(tip).width;
    if (w > 480) c.font = `bold ${Math.floor(24 * 480 / w)}px monospace`;
    c.fillText(tip, 256, 298);
    boardTex.needsUpdate = true;
  }

  const { say, step: stepBanner, hide: hideHud, redOut } = createHud(G);

  // ---------- game state ----------
  const game = { ph: 'solo', tLeft: 0, order: [], pick: 0, dead: new Set(), win: null, seq: 0, spinT: 0 };
  let deaths = 0;   // times you got torn apart (tests: the ghost flag clears again 3 s after the round ends)
  let active = false, myDead = false, deadT = 0, aiKillN = 0, boardT = 0, syncT = 0;
  const roster = () => G.NET.roster?.() ?? null;
  // being Bonegrin, grabbing, tearing, biting, the bodies left behind (hunt.js; the Arena uses it too)
  const hunt = createHunt(G, kit, {
    map, roster, myNr, coatOf, label: (nr) => wheelLabel(nr), say, sound,
    monsterNr: () => (game.ph === 'round' ? game.pick : 0),
    hunting: () => active && game.ph === 'round',
    isDead: (nr) => game.dead.has(nr),
    iAmDead: () => myDead,
    hurt: () => { redOut.visible = true; redOut.material.opacity = Math.max(redOut.material.opacity, 0.5); deadT = 1.2; },
    die: (by) => die(by),
    onKilled: (nr) => { game.dead.add(nr); if (isMaster()) broadcast(); },
    onBecome: (on) => { if (on) scanner.reset(false); },
  });
  const { handSide, remoteMonsters } = hunt, r2 = (v) => Math.round(v * 100) / 100;
  const _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
  // the scanner on the table at the spawn (scanner.js): it finds the computer Bonegrin alone, the player Bonegrin in a round
  G.scannerPose = () => (active ? scanner.poseCode() : 0);   // net.js sends it with your pose: the others see it in your hand
  const scanner = createScanner({
    G, map, sound, say: (...a) => say(...a),
    canUse: () => active && !hunt.on && !myDead,
    target: () => (game.ph === 'solo' ? (ai.m?.root.visible ? ai.m : null) : game.ph === 'round' ? remoteMonsters.get(game.pick) ?? null : null),
  });
  const online = () => { const r = roster(); return !!r && r.players.length >= 2; };
  const isMaster = () => { const r = roster(); return !!r && r.master === r.me; };

  function stateMsg() { return { k: 'st', ph: game.ph, t: Math.round(game.tLeft * 10) / 10, o: game.order, p: game.pick, d: [...game.dead], w: game.win, s: game.seq }; }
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
    if (game.ph === 'spin') { game.spinT = SPIN_TIME - game.tLeft; wheelTicks = -1; drawWheel(game.order); if (was !== 'spin') say('SPINNING THE WHEEL', 'WHO WILL BE BONEGRIN?', 3, '#ffd080'); }
    if (game.ph !== 'round') { hunt.dropAll(); hunt.clearLost(); clearBalls(); }
    if (game.ph === 'round' && was !== 'round') {
      hunt.dropAll();
      hunt.clearLost();
      G.clearBodies();
      myDead = false;
      setGhost(false);
      scanner.reset(true);   // a new match: the scanner back on the table with three scans
      if (game.pick === me) {
        hunt.become(true);
        G.teleport(map.den, map.denYaw);
        say('YOU ARE BONEGRIN', 'GRAB THE APES AND RIP THEM APART', 5);
      } else {
        hunt.become(false);
        G.teleport(_v.copy(map.spawn).add(_v2.set(((me * 7) % 9 - 4) * 0.5, 0, ((me * 3) % 5 - 2) * 0.5)), map.spawnYaw);
        say(`${wheelLabel(game.pick)} IS BONEGRIN`, 'RUN. HIDE. DON\'T GET GRABBED', 5);
      }
      sound('sting', G.camera.getWorldPosition(_v), 1.5);
    }
    if (game.ph === 'end' && was === 'round') {
      const won = (game.win === 'baboon') === hunt.on;
      say(game.win === 'baboon' ? 'BONEGRIN WINS' : 'THE APES SURVIVED', won ? 'YOU WIN' : 'YOU LOSE', 5, won ? '#80ff90' : '#ff4a30');
      hunt.become(false);
      if (!myDead || deadT > 3) { myDead = false; setGhost(false); }   // just killed: the death plays out first (stepDeath)
    }
    if ((game.ph === 'wait' || game.ph === 'solo') && hunt.on) hunt.become(false);
    if (game.ph === 'solo' && was !== 'solo') { myDead = false; setGhost(false); say('YOU ARE ALONE', 'IT IS HUNTING YOU. PRESS A FOR LIGHT', 5); }
    if (game.ph !== 'round') for (const nr of lookedAt) G.NET.setRemoteLook?.(nr, {});
  }
  function onMessage(d, from) {
    if (!active) return;
    if (d.k === 'st') {
      const r = roster();
      if (r && from !== r.master && from !== undefined) return;   // only the master's word counts
      const was = game.ph;
      const changed = was !== d.ph || game.pick !== d.p;
      Object.assign(game, { ph: d.ph, tLeft: d.t, order: d.o || [], pick: d.p, dead: new Set(d.d || []), win: d.w, seq: d.s });
      if (changed) onPhase(changed && was === d.ph ? 'x' : was);
      if (game.dead.has(myNr()) && !myDead && game.ph === 'round') die(null);
      boardT = 0;
    } else if (d.k === 'scd' || d.k === 'scg' || d.k === 'scs') {
      scanner.onMessage(d, from);   // other apes' scanners: dropped, picked up, scanning
    } else if (d.k === 'fist') {
      punched(d);
    } else if (d.k === 'bonk') {
      applyBonk(d);
    } else if (d.k === 'ball') {
      if (from !== undefined && game.pick && from !== game.pick) return;
      applyBall({ ...d, from });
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
    if (game.ph === 'wait' && game.tLeft <= 0) {
      const order = r.players.slice(0, 20).sort((a, b) => a - b);
      setPhase('spin', SPIN_TIME, { order, pick: order[(Math.random() * order.length) | 0], dead: new Set(), win: null });
    } else if (game.ph === 'spin' && game.tLeft <= 0) {
      setPhase('round', ROUND_TIME, { dead: new Set(), win: null });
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
    return scanner.grab(h) || (hunt.on && game.ph === 'round' && takeBall(h)) || hunt.onGrab(h);
  }
  function onRelease(h, teleporting = false) {
    if (scanner.held === h) return teleporting || scanner.release(h);   // a teleport doesn't make you drop it
    return throwBall(h) || hunt.onRelease(h);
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
  function die(by) {
    deaths++;
    hunt.dropMe(null);
    scanner.reset(game.ph !== 'round');   // alone, each life is a match of its own
    hunt.clearLost(myNr());
    myDead = true;
    deadT = 0;
    G.setPlayerLook({ visible: false });
    redOut.visible = true;
    redOut.material.opacity = 0.85;
    for (const h of G.hands) G.pulse(h, 1, 400);
    say('YOU GOT RIPPED APART', game.ph === 'round' ? 'YOU ARE A GHOST TILL THE NEXT ROUND' : 'IT WILL COME BACK FOR YOU', 4);
  }
  function stepDeath(dt) {
    if (!myDead && !redOut.visible) return;
    deadT += dt;
    redOut.material.opacity = Math.max(0, 0.85 - deadT * 0.3);
    if (redOut.material.opacity <= 0) redOut.visible = false;
    if (myDead && deadT > 3 && deadT - dt <= 3) {
      G.teleport(map.spawn, map.spawnYaw);
      if (game.ph === 'round') setGhost(true);
      else { myDead = false; setGhost(false); }
    }
  }

  // ---------- the baboon on its own: hunts you when you are alone ----------
  const ai = { m: null, pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, state: 'idle', t: 0, attack: null, to: new THREE.Vector3(), stuck: 0, side: 1, roarT: 0, breathT: 0, ballT: 8, jump: null, last: new THREE.Vector3(),
    hurtT: 0, alert: 0, sees: false, hears: false, losT: 0, los: false, lostT: 0, seen: new THREE.Vector3(), heard: new THREE.Vector3(), arrived: false, lookAt: new THREE.Vector3() };
  function aiReset() {
    ai.m = ai.m ?? hunt.makeMonster();
    ai.m.root.visible = true;
    ai.pos.copy(map.den);
    ai.vel.set(0, 0, 0);
    ai.yaw = map.denYaw;
    ai.state = 'idle';
    ai.t = 0;
    ai.alert = 0;
    ai.backT = 0; ai.wallT = 0;
    ai.m.teleport();
  }
  function aiHide() { if (ai.m) ai.m.root.visible = false; }
  // somewhere to wander to: open ground, not hanging round the safe zone (far: well away from it, after you
  // got away into it)
  function aiPick(far = false) {
    const keep = map.safe.r + (far ? 18 : 9);
    for (let i = 0; i < 40; i++) {
      ai.to.set((Math.random() - 0.5) * map.half * 1.6, 0, (Math.random() - 0.5) * map.half * 1.6);
      if (map.groundAt(ai.to.x, ai.to.z, 0.7) <= 0.05 && Math.hypot(ai.to.x - map.safe.x, ai.to.z - map.safe.z) > keep) return;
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
  function clearLine(a, b) {
    _dir.subVectors(b, a);
    const len = _dir.length();
    if (len < 1e-3) return true;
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
      if (hit) return false;
    }
    return true;
  }
  // what it can tell of you this frame (sets ai.sees, ai.hears) and its alert
  const _mePrev = new THREE.Vector3(), _eyeA = new THREE.Vector3();
  let meSpeed = 0, hasMePrev = false;
  const CHASING = new Set(['run', 'attack', 'throw', 'notice', 'hurt']);
  function sense(dt, dx, dz, dist, dy) {
    // how fast you move, from the headset (pushing along and walking round your room both count)
    if (hasMePrev && dt > 0) meSpeed += (Math.min(12, Math.hypot(_me.x - _mePrev.x, _me.z - _mePrev.z) / dt) - meSpeed) * Math.min(1, dt * 4);
    _mePrev.copy(_me);
    hasMePrev = true;
    ai.sees = ai.hears = false;
    let fill = 0;
    if (!myDead && !map.inSafe(_me.x, _me.z)) {
      const d3 = Math.hypot(dist, dy), chasing = CHASING.has(ai.state), range = chasing ? SENSE.chaseSee : SENSE.see;
      if (d3 < SENSE.touch) { ai.sees = true; fill = 5; }
      else {
        const inFront = (dx * Math.sin(ai.yaw) + dz * Math.cos(ai.yaw)) / Math.max(dist, 1e-3) > SENSE.seeCos;
        if (d3 < range && (chasing || inFront)) {
          ai.losT -= dt;
          if (ai.losT <= 0) { ai.losT = 0.1; ai.los = clearLine(ai.m.eyeWorld(_eyeA), _me); }
          ai.sees = ai.los;
        }
        if (ai.sees) fill = (0.6 + 2.4 * (1 - d3 / range)) * (meSpeed > SENSE.fastSpeed ? 1.3 : 1);
        if (d3 < SENSE.hear || (meSpeed > SENSE.fastSpeed && d3 < SENSE.hearFast)) { ai.hears = true; fill = Math.max(fill, meSpeed > SENSE.fastSpeed ? 1.1 : 0.5); }
      }
    }
    if (ai.sees) ai.seen.copy(_me);
    if (ai.hears && !ai.sees) ai.heard.set(_me.x + (Math.random() - 0.5) * 0.6, _me.y, _me.z + (Math.random() - 0.5) * 0.6);   // roughly where the sound came from
    // (coming to look, it stays curious longer; searching for you, it's quicker to spot you)
    ai.alert = fill > 0 ? Math.min(1, ai.alert + fill * dt * (ai.state === 'search' ? 2 : 1)) : Math.max(0, ai.alert - SENSE.drain * dt * (ai.state === 'look' ? 0.35 : 1));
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
    sound(name, ai.m.eyeWorld(_v), Math.min(2.8, vol * k), rate, ref * (0.75 + 1.0 * ai.alert + (ai.sees ? 0.25 : 0)));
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
  function stepAI(dt) {
    if (!ai.m || !ai.m.root.visible) aiReset();
    ai.t += dt;
    G.camera.getWorldPosition(_me);
    const dx = _me.x - ai.pos.x, dz = _me.z - ai.pos.z, dist = Math.hypot(dx, dz), dy = _me.y - ai.pos.y;
    const inSafe = map.inSafe(_me.x, _me.z);
    ai.ballT -= dt;
    ai.hurtT -= dt;
    if (ai.state === 'jump') { stepJump(dt); return; }
    sense(dt, dx, dz, dist, dy);
    const sensed = ai.sees || ai.hears;
    ai.roarT -= dt;
    if (ai.state === 'idle' || ai.state === 'walk') {
      if (ai.state === 'idle') {
        aiMove(_v2.set(0, 0, 0), 0, dt);
        ai.breathT -= dt;
        if (ai.breathT <= 0) { ai.breathT = 3; aiVoice('breath', 1.6, 0.8); }
        if (ai.t > 3 + Math.random()) { ai.state = 'walk'; ai.t = 0; aiPick(); }
      } else {
        aiMove(_v2.subVectors(ai.to, ai.pos), AI.walkSpeed, dt);
        if (ai.pos.distanceTo(_v2.copy(ai.to).setY(ai.pos.y)) < 1 || ai.t > 15) { ai.state = 'idle'; ai.t = 0; }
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
        aiMove(_v2.subVectors(ai.heard, ai.pos), AI.walkSpeed * 1.15, dt);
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
        aiMove(_v2.subVectors(ai.seen, ai.pos), AI.searchSpeed, dt);
        if (Math.hypot(ai.seen.x - ai.pos.x, ai.seen.z - ai.pos.z) < 1.2 || ai.t > 8) { ai.arrived = true; ai.t = 0; }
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
      _v2.set(gx, 0, gz);
      if (ai.stuck > 0) { ai.stuck -= dt; _v2.set(-gz * ai.side, 0, gx * ai.side); }
      aiMove(_v2, gd < 3 ? AI.chaseSpeed * 0.7 : AI.chaseSpeed, dt);
      // you're up on something it can't walk onto: it jumps up there (or onto what blocks its way)
      const gMe = map.groundAt(_me.x, _me.z, _me.y - 0.3);
      if (!myDead && sensed && gMe > ai.pos.y + 0.6 && gMe < ai.pos.y + 4.6 && dist < 7) {
        _v2.set(-dx, 0, -dz).setLength(Math.min(0.6, dist * 0.5)).add(_me);
        if (Math.abs(map.groundAt(_v2.x, _v2.z, gMe + 0.1) - gMe) > 0.05) _v2.copy(_me);
        if (startJump(_v2.setY(gMe))) return;
      } else if (ai.stuck > 0.8) {
        _v2.set(gx, 0, gz).setLength(1.3).add(ai.pos);
        const g = map.groundAt(_v2.x, _v2.z, ai.pos.y + 4.6);
        if (g > ai.pos.y + 0.6 && startJump(_v2.setY(g))) return;
      }
      // you're out of reach (far, or up high): a baseball at you, every 20 s
      if (ai.sees && ai.ballT <= 0 && (dist > 9 || (dy > 1.6 && dist > 3)) && dist < 17) { ai.state = 'throw'; ai.attack = { side: 'R', t: 0 }; ai.thrown = false; }
      if (myDead) { ai.state = 'walk'; ai.t = 0; aiPick(); }
      else if (inSafe) aiGiveUp();
      else if (ai.lostT > SENSE.lose) { ai.state = 'search'; ai.t = 0; ai.arrived = false; }
      else if (dist < AI.reach && dy > -0.8 && dy < 1.9) { ai.state = 'attack'; ai.attack = { side: Math.random() < 0.5 ? 'L' : 'R', t: 0 }; aiVoice('roar', 1.8, 1.2, 4); }
    } else if (ai.state === 'attack') {
      aiMove(_v2.set(dx, 0, dz), 1.2, dt);
      const k0 = ai.attack.t;
      ai.attack.t = Math.min(1, ai.attack.t + dt / AI.attackTime);
      if (k0 < 0.6 && ai.attack.t >= 0.6 && !myDead && dist < AI.hitReach && dy > -0.8 && dy < 2.1) aiKill();
      if (ai.attack.t >= 1) { ai.state = myDead ? 'feast' : 'run'; ai.t = 0; }
    } else if (ai.state === 'throw') {   // a wind-up and a throw with its right arm
      aiMove(_v2.set(dx, 0, dz), 0.5, dt);
      ai.attack.t = Math.min(1, ai.attack.t + dt / 0.7);
      if (!ai.thrown && ai.attack.t >= 0.6) { ai.thrown = true; aiThrow(); }
      if (ai.attack.t >= 1) { ai.state = 'run'; ai.t = 0; }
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
  function poseAI(dt) {
    ai.m.root.position.copy(ai.pos);
    ai.m.root.rotation.set(0, ai.yaw, 0);
    // looking: at you, at where the noise was, or round about (searching); wandering: straight ahead
    let st = ai.state, look = _me;
    if (st === 'throw') st = 'attack';
    else if (st === 'notice' || st === 'hurt') st = 'roar';
    else if (st === 'look' || st === 'search') {
      const still = ai.arrived || (st === 'look' && ai.t < 0.7);
      st = still ? 'idle' : 'walk';
      if (ai.state === 'search' && ai.arrived) {
        const a = ai.yaw + Math.sin(ai.t * 1.6) * 1.0;
        look = ai.lookAt.set(ai.pos.x + Math.sin(a) * 5, ai.pos.y + 1, ai.pos.z + Math.cos(a) * 5);
      } else look = ai.sees ? _me : ai.state === 'look' ? ai.heard : ai.seen;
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
  function aiKill() {
    G.camera.getWorldPosition(_me);
    if (map.inSafe(_me.x, _me.z)) return;
    const toMe = Math.atan2(_me.x - ai.pos.x, _me.z - ai.pos.z);
    const tear = ['head', 'L', 'R', 'body'][(Math.random() * 4) | 0];
    hunt.makeCorpse(200000 + (aiKillN++ % 1000), _me, toMe, G.myColor, tear);
    die(null);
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
  const ringCanvas = document.createElement('canvas'); ringCanvas.width = ringCanvas.height = 128;
  const ringTex = new THREE.CanvasTexture(ringCanvas); ringTex.colorSpace = THREE.SRGBColorSpace;
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.14), new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, depthWrite: false }));
  ring.rotation.y = -Math.PI / 2;   // faces -x, out of the back of the wrist
  holder.add(ring);
  const restBall = myBall.mesh;
  restBall.position.set(-0.045, 0, 0);
  holder.add(restBall);
  function drawRing(k) {   // k: 0..1 ready
    const x = ringCanvas.getContext('2d');
    x.clearRect(0, 0, 128, 128);
    x.fillStyle = 'rgba(10,14,12,0.55)'; x.beginPath(); x.arc(64, 64, 60, 0, Math.PI * 2); x.fill();
    x.lineWidth = 9; x.strokeStyle = 'rgba(255,255,255,0.15)'; x.beginPath(); x.arc(64, 64, 52, 0, Math.PI * 2); x.stroke();
    x.strokeStyle = k >= 1 ? '#5cff9a' : '#ffb040'; x.beginPath(); x.arc(64, 64, 52, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); x.stroke();
    if (k < 1) { x.fillStyle = '#ffd9a0'; x.font = 'bold 34px monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(Math.ceil(BALL.cooldown * (1 - k))), 64, 66); }
    ringTex.needsUpdate = true;
  }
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
    map.group.add(mesh);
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
    if (safeSayT <= 0) { safeSayT = 6; say('SAFE ZONE', 'BONEGRIN CAN\'T GO IN THERE', 2, '#5cff9a'); }
  }

  // ---------- enter, leave, every frame ----------
  function enter() {
    active = true;
    lastWall = 0;
    map.group.visible = true;
    game.ph = 'solo'; game.seq = 0; game.dead.clear(); game.order = []; game.pick = 0;
    myDead = false;
    hunt.become(false);
    hunt.clearLost();
    aiReset();
    scanner.reset(true);
    say('BONEGRIN\'S LAIR', 'IT HUNTS IN THE DARK. PRESS A FOR LIGHT', 5);
    drawBoard();
  }
  function leave() {
    hunt.become(false);
    scanner.reset(true);
    hunt.dropAll();
    hunt.clearLost();
    clearBalls();
    active = false;
    setGhost(false);
    map.group.visible = false;
    aiHide();
    hunt.hideRemotes();
    for (const nr of lookedAt) G.NET.setRemoteLook?.(nr, {});
    lookedAt.clear();
    hideHud();
  }
  // The game's clocks (wait, wheel, round, death) run on wall time, so a client whose frame rate drops
  // (the frame dt is capped at 0.05 s) stays in step with the master; movement and poses use the frame dt.
  let lastWall = 0;
  function step(frameDt) {
    if (!active) return;
    const wall = performance.now() / 1000;
    const dt = lastWall ? Math.min(1, wall - lastWall) : frameDt;
    lastWall = wall;
    map.step(frameDt, G.camera.getWorldPosition(_eyeAt));
    stepRules(dt);
    if (!isMaster() && game.ph !== 'solo') game.tLeft = Math.max(0, game.tLeft - dt);
    if (game.ph === 'solo') stepAI(frameDt);
    else aiHide();
    if (game.ph === 'spin') { game.spinT += dt; spinWheel(game.order, game.pick, game.spinT); }
    if (hunt.on) keepOutOfSafe(frameDt);
    hunt.stepMine(frameDt);
    stepHolder(dt);
    stepBalls(frameDt);
    stepLooks();
    hunt.stepRemotes(frameDt);
    hunt.stepStumps(frameDt);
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
    map, enter, leave, step, afterNet, onMessage, onGrab, onRelease, punch, scanner, handGrip: scanner.handGrip, torchHand: scanner.torchHand,
    canRip: () => !active || (hunt.on && game.ph === 'round'),
    get game() { return game; }, get iAmBaboon() { return hunt.on; }, get ai() { return ai; }, get dead() { return myDead; }, get deaths() { return deaths; },
    debug: {
      SND, becomeBaboon: hunt.become, setPhase, stepAI, aiKill, makeCorpse: hunt.makeCorpse, onGrab, pickPart: hunt.pickPart, GRAB: hunt.GRAB, onRelease, stepPull: hunt.stepPull, stepBite: hunt.stepBite, mouthOf: hunt.mouthOf,
      get mouthHead() { return hunt.mouthHead; }, holds: hunt.holds, lost: hunt.lost, stumps: hunt.stumps, balls, myBall, launchBall, holder, startJump, aiThrow, wheel: disc, spinWheel, get monster() { return hunt.monster; }, remoteMonsters,
    },
  };
}
