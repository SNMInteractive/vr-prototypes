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
import { loadBaboonKit, createBaboon, BABOON_EYE_HEIGHT, HAND_LEN } from './monster.js';
import { buildBaboonMap } from './map.js';
import { createScanner } from './scanner.js';
import { COATS } from '../net/remote-apes.js';

const ROUND_TIME = 180, SPIN_TIME = 7, WAIT_TIME = 5, END_TIME = 7;   // s
const BABOON_SCALE_PLAYER = 1.6;   // the baboon player's hands and eyes are this much bigger (long arms, a giant)
// What Bonegrin's hand takes hold of: the part of an ape whose surface is nearest its palm, within GRAB.reach.
// Each part is a ball or a capsule round where its client says it is (m, about the ape's size). Arms win a
// near tie (GRAB.armWin), so a hand against the belly is still a hand. Shady (Dec 14): "you can easily grab a
// player hands and cut it cuz big hands cause you to rip the whole body killing the player instanly": the
// body used to win from 48 cm away (30 cm reach + an 18 cm head start), over a hand 10 cm from the palm.
const GRAB = {
  reach: 0.13, armWin: 0.05,
  head: 0.11,                                   // ball round the head
  body: { top: 0.17, bottom: 0.64, r: 0.14 },   // capsule below the head
  hand: 0.07, fore: 0.05, foreLen: 0.24,        // ball round the hand, then the forearm toward the shoulder
  shoulder: [0.14, -0.22, 0.08],                // a shoulder in the head's frame, turned with its yaw (out to the side, down, back)
};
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
const PLAYER_COLOR_FALLBACK = 0x4f5f73;

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const ease = (k) => 1 - (1 - k) ** 3;

export async function createBaboonGame(G) {
  const kit = await loadBaboonKit('assets/baboon.glb', G.envMap);
  const map = buildBaboonMap(G.scene);
  map.loadPiles();   // skull piles show up when their model is in; colliders are there from the start
  map.loadStatues();   // the same for the stone statues
  const coatOf = (nr) => G.NET.remote?.(nr)?.color ?? COATS[(nr - 1) % COATS.length];   // their own coat (the lobby's dye station)
  const myNr = () => G.NET.roster?.()?.me ?? 0;

  // ---------- sound: made from tones (no files) ----------
  // Shady (Dec 12): "remove the windy sounds ... when going into the Bonegrin mode". The roar, breath, sting
  // and whoosh had filtered noise in them (a hiss, like wind); they are tones now. Only the steps and the
  // bonk keep a few ms of noise for their attack (a knock, not a hiss).
  const ctx = G.listener.context;
  const buf = (sec, fn, peak = 0) => {   // peak: scaled to this loudest sample (0: as made)
    const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * sec), ctx.sampleRate), d = b.getChannelData(0);
    let lp = 0, lp2 = 0, m = 0;
    for (let i = 0; i < d.length; i++) { const t = i / ctx.sampleRate, n = Math.random() * 2 - 1; lp += (n - lp) * 0.05; lp2 += (n - lp2) * 0.3; d[i] = fn(t, n, lp, lp2); m = Math.max(m, Math.abs(d[i])); }
    if (peak && m > 0) for (let i = 0; i < d.length; i++) d[i] *= peak / m;
    return b;
  };
  const TAU = 2 * Math.PI;
  function footfall(seed, o) {
    let r = seed * 9301 + 49297;
    const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
    const pitch = 0.93 + rnd() * 0.14, wetAt = 0.05 + rnd() * 0.04, scuff = rnd() * 0.5;
    const grains = [];   // the grit: tiny ticks in the first ~0.12 s, thinning out
    for (let i = 0; i < 26; i++) { const g = rnd() ** 1.8 * 0.12; grains.push([g, (0.3 + rnd() * 0.7) * Math.exp(-g * 18), 700 + rnd() * 1600]); }
    let slapLp = 0, slapLp2 = 0;
    return buf(o.len, (t, n) => {
      const atk = Math.min(1, t * 400);
      // the body of the step: a low thump dropping in pitch, with a little of its octave for weight
      const fb = o.body * pitch, ph = TAU * (fb * t - fb * 0.35 * t * t);
      let v = atk * Math.exp(-t * (o.light ? 22 : 13)) * (Math.sin(ph) + 0.28 * Math.sin(2 * ph)) * 0.85;
      // the slap of the sole: low-passed noise, 2 filters deep (a dull "pat", not a hiss), gone in ~60 ms
      slapLp += (n - slapLp) * 0.09; slapLp2 += (slapLp - slapLp2) * 0.09;
      v += slapLp2 * 5.5 * o.slap * atk * Math.exp(-t * (o.light ? 55 : 42));
      // dirt and grit: short ringing ticks
      for (const [g0, a, f] of grains) { const u = t - g0; if (u > 0 && u < 0.012) v += o.grit * 0.09 * a * Math.sin(TAU * f * u) * Math.exp(-u * 500); }
      // a scuff on some takes: the foot sliding a little as the weight comes on
      if (scuff > 0.3) { const u = t - 0.03; if (u > 0 && u < 0.08) v += slapLp * 0.6 * Math.sin(Math.PI * u / 0.08) * (scuff - 0.3); }
      // the wet squelch of the mud: a quick falling "plop"
      const w = t - wetAt;
      if (w > 0) v += o.wet * 0.3 * Math.sin(TAU * (190 * w - 600 * w * w)) * Math.min(1, w * 300) * Math.exp(-w * 38);
      return v;
    }, 0.8);
  }
  const SND = {
    // A heavy foot coming down on mud (Shady, Dec 14: "make a better sound for the footstep"; before that the
    // old boom was "metallic and loud"): a weighty body thump, the soft slap of the sole, a little crunch of
    // dirt and grit under it and a short wet squelch as it settles. Four takes, picked at random, so a walk
    // doesn't repeat one sample. No hiss: the noise is low-passed and gone within a fifth of a second.
    stomp: [1, 2, 3, 4].map((k) => footfall(k, { body: 46 + k * 3, len: 0.55, slap: 1, grit: 0.9, wet: 0.5 })),
    // a hand (knuckles) landing: lighter and shorter, more slap than body
    thud: [1, 2, 3].map((k) => footfall(10 + k, { body: 70 + k * 4, len: 0.32, slap: 1.1, grit: 0.5, wet: 0.3, light: true })),
    // a growl you hear in its throat (Shady: the roar was a loud, windy sound that scared him; it was mostly
    // noise): tones only, roughened by a fast flutter instead of breath
    roar: buf(2.2, (t) => { const env = Math.min(1, t * 4) * Math.exp(-Math.max(0, t - 0.6) * 2.2);
      const ph = TAU * (85 * t - 10 * t * t) - TAU * 25 / 7 * Math.cos(t * 7);   // its pitch: 85 + 25 sin(7t) - 20t Hz
      const grit = 0.6 + 0.4 * Math.sin(TAU * 31 * t) * Math.sin(TAU * 4.3 * t);
      return env * grit * (0.24 * Math.sign(Math.sin(ph)) + 0.55 * Math.sin(2.01 * ph) + 0.3 * Math.sin(ph) + 0.18 * Math.sin(0.5 * ph) + 0.12 * Math.sin(3.02 * ph)); }),
    // it has spotted you: two short ape hoots, rising ("hoo-HOO"), instead of a roar
    spot: buf(0.75, (t) => { let v = 0;
      for (const [t0, f0, a] of [[0, 150, 0.8], [0.3, 175, 1]]) {
        const u = (t - t0) / 0.28; if (u < 0 || u > 1) continue;
        const env = Math.sin(Math.PI * u) ** 1.5 * a, f = f0 + 80 * u, ph = TAU * f * (t - t0);   // (as before, without the breath)
        v += env * (Math.sin(ph) + 0.3 * Math.sin(2 * ph) + 0.1 * Math.sin(3 * ph));
      }
      return v * 0.6; }),
    // a low huff in its chest (it was breath noise): two short voiced grunts
    breath: buf(1.2, (t) => { let v = 0;
      for (const [t0, f0, a] of [[0.05, 72, 1], [0.6, 66, 0.8]]) {
        const u = (t - t0) / 0.42; if (u < 0 || u > 1) continue;
        const env = Math.sin(Math.PI * u) ** 2 * a, ph = TAU * (f0 * (t - t0) - 14 * (t - t0) ** 2);
        v += env * (Math.sin(ph) + 0.45 * Math.sin(2 * ph) + 0.2 * Math.sin(3 * ph)) * (0.75 + 0.25 * Math.sin(TAU * 19 * t));
      }
      return v * 0.5; }),
    // its jaws snap shut on a head: two hard knocks of teeth and a low wet thump (tones only)
    chomp: buf(0.4, (t) => { let v = 0.7 * Math.sin(TAU * (95 - 60 * t) * t) * Math.exp(-t * 14) * Math.min(1, t * 300);
      for (const [t0, f, a] of [[0, 420, 0.8], [0.075, 360, 0.6]]) { const u = t - t0; if (u > 0) v += a * Math.sin(TAU * (f - 900 * u) * u) * Math.exp(-u * 55) * Math.min(1, u * 2000); }
      const u = t - 0.11; if (u > 0) v += 0.35 * Math.sin(TAU * (210 - 260 * u) * u) * Math.sin(TAU * 31 * u) * Math.exp(-u * 18);
      return v * 0.8; }),
    tick: buf(0.05, (t) => Math.sin(2 * Math.PI * 1600 * t) * Math.exp(-t * 90) * 0.6),
    bonk: buf(0.25, (t, n, lp, lp2) => Math.sin(2 * Math.PI * 610 * t) * Math.exp(-t * 28) * 0.8 + Math.sin(2 * Math.PI * 1240 * t) * Math.exp(-t * 45) * 0.3 + lp2 * Math.exp(-t * 60)),
    // an effort grunt as it leaps or throws (instead of a whoosh of air)
    grunt: buf(0.35, (t) => { const u = t / 0.3; if (u > 1) return 0;
      const env = Math.sin(Math.PI * u) ** 1.5, ph = TAU * (110 * t + 60 * t * t - 150 * t * t * t);
      return env * (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.25 * Math.sin(3 * ph)) * (0.8 + 0.2 * Math.sin(TAU * 27 * t)) * 0.6; }),
    // the scanner (scanner.js), all soft: a faint scan (a quiet hum gliding up under three soft beeps), a
    // ping when Bonegrin shows, and "chn chn" (two short low buzzes) when the scans are used up
    scan: buf(1.3, (t) => { const env = Math.min(1, t * 8) * Math.min(1, (1.3 - t) * 5);
      let v = 0.35 * Math.sin(TAU * (330 * t + 160 * t * t)) * (0.6 + 0.4 * Math.sin(TAU * 9 * t));
      for (const t0 of [0.05, 0.45, 0.85]) { const u = t - t0; if (u > 0 && u < 0.12) v += 0.5 * Math.sin(TAU * (1250 + 300 * t0) * u) * Math.sin(Math.PI * u / 0.12); }
      return v * env * 0.6; }),
    ping: buf(0.6, (t) => (Math.sin(TAU * 1480 * t) * 0.5 + Math.sin(TAU * 740 * t) * 0.35) * Math.exp(-t * 7) * Math.min(1, t * 200) * 0.6),
    nope: buf(0.42, (t) => { let v = 0;
      for (const t0 of [0, 0.2]) { const u = t - t0; if (u < 0 || u > 0.13) continue;
        const ph = TAU * 150 * u, env = Math.min(1, u * 120) * Math.min(1, (0.13 - u) * 60);
        v += env * (0.55 * Math.sign(Math.sin(ph)) + 0.35 * Math.sin(2 * ph) + 0.2 * Math.sin(3.01 * ph)); }
      return v * 0.45; }),
    blip: buf(0.08, (t) => Math.sin(TAU * 980 * t) * Math.exp(-t * 60) * 0.5),
    thunk: buf(0.2, (t, n, lp) => Math.sin(TAU * (180 - 200 * t) * t) * Math.exp(-t * 30) * 0.7 + lp * 0.8 * Math.exp(-t * 50)),
    // a round starts: a low dissonant hit and a boom, no hiss
    sting: buf(1.6, (t) => 0.75 * ((Math.sin(TAU * 110 * t) + Math.sin(TAU * 116.5 * t) + 0.6 * Math.sin(TAU * 55 * t) + 0.25 * Math.sin(TAU * 233 * t) * Math.exp(-t * 2)) * Math.exp(-t * 1.6) * 0.35
      + Math.sin(TAU * (48 * t - 8 * t * t)) * Math.exp(-t * 6) * 0.6)),
  };
  const pool = [];
  for (let i = 0; i < 8; i++) {
    const a = new THREE.PositionalAudio(G.listener);
    a.setRolloffFactor(1);
    a.setMaxDistance(90);
    G.scene.add(a);
    pool.push(a);
  }
  let poolNext = 0;
  // ref: full volume within this many metres (roars carry, steps stay close)
  function sound(name, pos, vol = 1, rate = 1, ref = 5) {
    if (ctx.state !== 'running') return;
    const a = pool[poolNext];
    poolNext = (poolNext + 1) % pool.length;
    if (a.isPlaying) a.stop();
    a.setRefDistance(ref);
    a.position.copy(pos);
    a.updateMatrixWorld();
    const b = SND[name];
    a.setBuffer(Array.isArray(b) ? b[(Math.random() * b.length) | 0] : b);   // (steps come in several takes)
    a.setPlaybackRate(rate * (0.9 + Math.random() * 0.2));
    a.setVolume(vol);
    a.play();
  }

  // ---------- the monster: footsteps, hand prints, a trail of blood ----------
  // The computer baboon's steps make sound; a player baboon's feet only follow its body (they are not its
  // hands), so they are silent: its hands make the sound when they land (handLanded).
  // Shady: "make it much quieter": about a quarter as loud up close and fading out over a few metres
  // (it was 2.4 / 1.8, full volume out to 4 m); two limbs landing together make one sound.
  const STEP_VOL = { foot: 0.55, hand: 0.45 }, STEP_REF = 1.8;
  function onPlant(kind, pos, speed, limb, m, mode) {
    if (mode === 'player') return;
    if (kind === 'hand') handPrint(pos, speed, m);
    const now = performance.now();
    if (now - (m.stepAt ?? 0) < 70) return;
    m.stepAt = now;
    if (kind === 'foot') sound('stomp', pos, STEP_VOL.foot, 0.9, STEP_REF);
    else sound('thud', pos, STEP_VOL.hand, 0.95, STEP_REF);
  }
  function handPrint(pos, speed, m) {
    if (speed > 0.6 || m?.bloody) {
      G.addDecal(pos.x, pos.y, pos.z, 0.13 + Math.random() * 0.06, { angle: Math.random() * 6 });   // a bloody hand print
      if (speed > 2.5) G.addDecal(pos.x - Math.random() * 0.3, pos.y, pos.z - Math.random() * 0.3, 0.2, { stretch: 2.2, angle: Math.atan2(m?.vel?.x ?? 0, m?.vel?.z ?? 1), grow: 0.4 });
      G.emitBlood(_v.copy(pos).setY(pos.y + 0.15), _v2.set(0, 1, 0), 3, 0.8, 0.6);
    }
  }
  function makeMonster() {
    const m = createBaboon(kit, { groundAt: map.groundAt, onPlant: (k, p, s, l, mode) => onPlant(k, p, s, l, m, mode) });
    m.bloody = true;
    m.dripT = 0;
    map.group.add(m.root);
    return m;
  }
  // blood drips off its claws and mouth while it moves
  function drip(m, dt) {
    const sp = Math.hypot(m.vel.x, m.vel.z);
    m.dripT -= dt * (0.6 + sp);
    if (m.dripT > 0) return;
    m.dripT = 0.35 + Math.random() * 0.4;
    m.clawWorld(Math.random() < 0.5 ? 'L' : 'R', _v);
    G.emitBlood(_v, _v2.set(0, -1, 0), 2, 0.3, 0.3);
    if (Math.random() < 0.5) { const g = map.groundAt(_v.x, _v.z, _v.y); G.addDecal(_v.x, g, _v.z, 0.05 + Math.random() * 0.05); }
  }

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

  // ---------- a message in front of your eyes ----------
  const bannerCanvas = document.createElement('canvas');
  bannerCanvas.width = 1024; bannerCanvas.height = 192;
  const bannerTex = new THREE.CanvasTexture(bannerCanvas);
  bannerTex.colorSpace = THREE.SRGBColorSpace;
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.169), new THREE.MeshBasicMaterial({ map: bannerTex, transparent: true, depthTest: false, depthWrite: false }));
  banner.position.set(0, -0.08, -1.1);
  banner.renderOrder = 999;
  banner.visible = false;
  G.camera.add(banner);
  let bannerT = 0;
  function say(text, sub = '', secs = 3.5, color = '#ff4a30') {
    const c = bannerCanvas.getContext('2d');
    c.clearRect(0, 0, 1024, 192);
    c.fillStyle = 'rgba(8,4,4,0.72)'; c.beginPath(); c.roundRect(8, 8, 1008, 176, 40); c.fill();
    c.textAlign = 'center'; c.fillStyle = color; c.font = 'bold 64px monospace';
    c.fillText(text, 512, sub ? 92 : 118);
    if (sub) { c.fillStyle = '#e8d8c8'; c.font = 'bold 36px monospace'; c.fillText(sub, 512, 150); }
    bannerTex.needsUpdate = true;
    banner.visible = true;
    banner.material.opacity = 1;
    bannerT = secs;
  }
  // a red flash when you are torn apart
  const redOut = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 8), new THREE.MeshBasicMaterial({ color: 0x8a0000, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false }));
  redOut.renderOrder = 998;
  redOut.visible = false;
  G.camera.add(redOut);

  // ---------- game state ----------
  const game = { ph: 'solo', tLeft: 0, order: [], pick: 0, dead: new Set(), win: null, seq: 0, spinT: 0 };
  let deaths = 0;   // times you got torn apart (tests: the ghost flag clears again 3 s after the round ends)
  let active = false, iAmBaboon = false, myDead = false, deadT = 0, killN = 0, boardT = 0, syncT = 0;
  const roster = () => G.NET.roster?.() ?? null;
  // the scanner on the table at the spawn (scanner.js): it finds the computer Bonegrin alone, the player Bonegrin in a round
  G.scannerPose = () => (active ? scanner.poseCode() : 0);   // net.js sends it with your pose: the others see it in your hand
  const scanner = createScanner({
    G, map, sound, say: (...a) => say(...a),
    canUse: () => active && !iAmBaboon && !myDead,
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
    if (game.ph !== 'round') { dropAll(); clearLost(); clearBalls(); }
    if (game.ph === 'round' && was !== 'round') {
      dropAll();
      clearLost();
      G.clearBodies();
      myDead = false;
      setGhost(false);
      scanner.reset(true);   // a new match: the scanner back on the table with three scans
      if (game.pick === me) {
        becomeBaboon(true);
        G.teleport(map.den, map.denYaw);
        say('YOU ARE BONEGRIN', 'GRAB THE APES AND RIP THEM APART', 5);
      } else {
        becomeBaboon(false);
        G.teleport(_v.copy(map.spawn).add(_v2.set(((me * 7) % 9 - 4) * 0.5, 0, ((me * 3) % 5 - 2) * 0.5)), map.spawnYaw);
        say(`${wheelLabel(game.pick)} IS BONEGRIN`, 'RUN. HIDE. DON\'T GET GRABBED', 5);
      }
      sound('sting', G.camera.getWorldPosition(_v), 1.5);
    }
    if (game.ph === 'end' && was === 'round') {
      const won = (game.win === 'baboon') === iAmBaboon;
      say(game.win === 'baboon' ? 'BONEGRIN WINS' : 'THE APES SURVIVED', won ? 'YOU WIN' : 'YOU LOSE', 5, won ? '#80ff90' : '#ff4a30');
      becomeBaboon(false);
      if (!myDead || deadT > 3) { myDead = false; setGhost(false); }   // just killed: the death plays out first (stepDeath)
    }
    if ((game.ph === 'wait' || game.ph === 'solo') && iAmBaboon) becomeBaboon(false);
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
    } else if (d.k === 'bonk') {
      applyBonk(d);
    } else if (d.k === 'ball') {
      if (from !== undefined && game.pick && from !== game.pick) return;
      applyBall({ ...d, from });
    } else if (d.k === 'kill' || d.k === 'hold' || d.k === 'drop' || d.k === 'limb') {
      if (from !== undefined && game.pick && from !== game.pick && d.k !== 'kill') return;   // only the baboon picks apes up
      if (d.k === 'kill') applyKill(d, from);
      else if (d.k === 'hold') applyHold(d);
      else if (d.k === 'drop') applyDrop(d);
      else applyLimb(d);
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

  // ---------- becoming the baboon ----------
  let myMonster = null, myYaw = 0;
  function becomeBaboon(on) {
    if (on === iAmBaboon) return;
    iAmBaboon = on;
    if (on) {
      scanner.reset(false);
      myMonster = myMonster ?? makeMonster();
      myMonster.root.visible = true;
      myMonster.setFirstPerson(true);
      myMonster.teleport();
      G.setPlayerForm({ scale: BABOON_SCALE_PLAYER, height: BABOON_EYE_HEIGHT });
      G.setPlayerLook({ visible: false });
    } else {
      for (const h of G.hands) if (h.holdingApe) onRelease(h);
      const bit = myBite();
      if (bit) releaseBite(bit);
      spitHead();
      if (myMonster) myMonster.root.visible = false;
      G.setPlayerForm(null);
      G.setPlayerLook({ visible: true });
    }
  }
  const _eye = new THREE.Vector3(), _hq = new THREE.Quaternion(), _fw = new THREE.Vector3();
  const handPos = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  const handRot = { L: new THREE.Quaternion(), R: new THREE.Quaternion() };
  function poseMyMonster(dt) {
    G.camera.getWorldPosition(_eye);
    G.camera.getWorldQuaternion(_hq);
    _fw.set(0, 0, -1).applyQuaternion(_hq);
    const yaw = Math.atan2(_fw.x, _fw.z);
    const d = Math.atan2(Math.sin(yaw - myYaw), Math.cos(yaw - myYaw));
    myYaw += Math.abs(d) > 0.7 ? d - Math.sign(d) * 0.7 : d * Math.min(1, dt * 6);
    const hands = {}, handQ = {}, curls = {};
    for (const h of G.hands) {
      if (!h.source) continue;
      const s = h.handedness === 'left' ? 'L' : 'R';
      hands[s] = handPos[s].copy(h.pos);
      handQ[s] = h.grip.getWorldQuaternion(handRot[s]);   // the wrist turns with the controller
      curls[s] = h.apeHand?.curl;                          // and the fingers close like the ape's
    }
    myMonster.pose({ mode: 'player', eye: _eye, headQ: _hq, yaw: myYaw, hands, handQ, curls }, dt);
    drip(myMonster, dt);
  }
  // your hands leave bloody prints where they push off, while you are the baboon
  const anchored = new WeakMap();
  function stepPrints() {
    for (const h of G.hands) {
      const was = anchored.get(h);
      if (h.anchor && !was && h.normal?.y > 0.7) {
        G.addDecal(h.anchor.x, h.anchor.y - 0.07, h.anchor.z, 0.16, { angle: Math.random() * 6 });
        sound('thud', h.anchor, 0.4, 1, 1.5);
      }
      anchored.set(h, !!h.anchor);
    }
  }

  // ---------- other players: the baboon among them, ghosts ----------
  const remoteMonsters = new Map();   // nr -> monster
  const lookedAt = new Set();
  const _rh = new THREE.Vector3(), _rq = new THREE.Quaternion();
  function stepRemotes(dt) {
    const r = roster();
    const want = game.ph === 'round' && game.pick && game.pick !== myNr() && r?.players.includes(game.pick) ? game.pick : 0;
    for (const [nr, m] of remoteMonsters) if (nr !== want) { m.dispose(); remoteMonsters.delete(nr); }
    if (r) for (const nr of r.players) {
      if (nr === myNr()) continue;
      const look = nr === want ? { hidden: true } : game.ph === 'round' && game.dead.has(nr) ? { ghost: true } : {};
      G.NET.setRemoteLook?.(nr, look);
      lookedAt.add(nr);
    }
    if (!want) return;
    const p = G.NET.remote?.(want);
    if (!p || !p.group.visible) return;
    let m = remoteMonsters.get(want);
    if (!m) { m = makeMonster(); remoteMonsters.set(want, m); m.yaw = 0; }
    p.head.getWorldPosition(_rh);
    p.head.getWorldQuaternion(_rq);
    _fw.set(0, 0, -1).applyQuaternion(_rq);
    const yaw = Math.atan2(_fw.x, _fw.z), d = Math.atan2(Math.sin(yaw - m.yaw), Math.cos(yaw - m.yaw));
    m.yaw += Math.abs(d) > 0.7 ? d - Math.sign(d) * 0.7 : d * Math.min(1, dt * 6);
    m.pose({ mode: 'player', eye: _rh, headQ: _rq, yaw: m.yaw, hands: p.hands || {}, handQ: p.handQ, curls: p.curls }, dt);
    drip(m, dt);
    handLanded(m, p);
  }
  // another player's baboon: a thud and a bloody print when its hand comes down on the ground
  // (down within 16 cm of the ground, up again past 26 cm, so a hand resting there sounds once)
  function handLanded(m, p) {
    m.handDown = m.handDown ?? {};
    for (const s of ['L', 'R']) {
      const h = p.hands?.[s];
      if (!h) continue;
      const above = h.y - map.groundAt(h.x, h.z, h.y + 0.1);
      if (!m.handDown[s] && above < 0.16) {
        m.handDown[s] = true;
        _v.set(h.x, h.y - above, h.z);
        G.addDecal(_v.x, _v.y, _v.z, 0.16, { angle: Math.random() * 6 });
        sound('thud', _v, 0.4, 1, 1.5);
      } else if (m.handDown[s] && above > 0.26) m.handDown[s] = false;
    }
  }

  // ---------- picking apes up and tearing them apart ----------
  // One hand on an ape picks it up: it hangs from your hand, wherever you carry it (its own client moves it,
  // and every screen draws it in your hand meanwhile). Two hands on it and pull them apart, like the
  // dummies: the part nearest the end of a limb comes off. Head or body: dead. An arm: it comes off and the
  // ape lives on without it (no hand to push or grab with; no arms at all, it can't move).
  // Messages (the baboon's client decides): hold {v, part, hs, by}, drop {v, hs, vel}, limb {v, side, hs, id, x, y, z, yaw}, kill.
  // The bite (Shady, Dec 14: "the monster can bite a head off by putting his mouth near the head holding grip
  // and pulling outward", with a clip from another VR game for how it plays, not how it looks): put your
  // face on an ape's head while you hold a grip and your jaws close on it (hs 'M', the mouth, holds the
  // head like a third hand: no hand on them, they hang from your mouth). Hold their body (or an arm) with
  // a hand as well and pull your head back from that hand: the head comes off in your mouth and they are
  // dead. Let go of every grip and you spit it out (or let go of them).
  const TEAR_PULL = 0.25;   // m further apart than when the second hand (or the mouth) took hold
  const MOUTH = new THREE.Vector3(0, -0.18, -0.08);   // the baboon's mouth from its eyes (the headset's frame; measured on the model)
  const BROW = new THREE.Vector3(0, -0.05, -0.1);     // ...and its face above it: a head anywhere between the two gets bitten
  const BITE_R = 0.22;      // m from that line to the middle of an ape's head
  const MOUTH_HOLD = 4;     // s at most a bitten-off head stays in your mouth (while you hold a grip)
  const TEARS = { head: ['head_L', 'torso_L'], L: ['upperarm_L', 'torso_L'], R: ['upperarm_R', 'torso_R'], body: ['torso_L', 'torso_R'] };
  const holds = new Map();   // victim nr -> { by, parts: { L, R } }: what the baboon's left / right hand holds of them
  const lost = new Map();    // nr -> { L, R }: arms torn off (yours are G.LOST_ARMS)
  const stumps = [];         // { nr, S, mesh, t }
  const handSide = (h) => (h.handedness === 'left' ? 'L' : 'R');
  const myHand = (S) => G.hands.find((h) => h.source && handSide(h) === S);
  const holdSide = (H) => (H.parts.L ? 'L' : H.parts.R ? 'R' : H.parts.M ? 'M' : null);   // (a hand carries them before the mouth does)
  const nextId = () => 100000 + myNr() * 1000 + (killN++ % 1000);
  const r2 = (v) => Math.round(v * 100) / 100;
  // where a part of another ape is, as their client last sent it (before we move their ape into a hand)
  function partAt(p, part, out) {
    if (part === 'L' || part === 'R') return p.hands?.[part] ? out.copy(p.hands[part]) : null;
    out.copy(p.head.position);
    if (part === 'body') out.y -= 0.35;
    return out;
  }
  function myPartAt(part, out) {
    if (part === 'L' || part === 'R') { const h = myHand(part); return h ? out.copy(h.pos) : null; }
    G.apeHead.getWorldPosition(out);
    if (part === 'body') out.y -= 0.35;
    return out;
  }
  // the baboon's mouth: from your headset, or from the head its player sends (hq: its turn, if wanted)
  function mouthOf(by, out, off = MOUTH, hq = _mq2) {
    if (by === myNr()) { G.camera.getWorldPosition(out); G.camera.getWorldQuaternion(hq); }
    else {
      const p = G.NET.remote?.(by);
      if (!p?.head) return null;
      p.head.getWorldPosition(out); p.head.getWorldQuaternion(hq);
    }
    return out.add(_mo.copy(off).applyQuaternion(hq));
  }
  const _mo = new THREE.Vector3(), _mq2 = new THREE.Quaternion();
  // the baboon's hand (hs 'M': its mouth): yours, or the one its player sends
  function baboonHand(by, hs, out) {
    if (hs === 'M') return mouthOf(by, out);
    if (by === myNr()) { const h = myHand(hs); return h ? out.copy(h.pos) : null; }
    const p = G.NET.remote?.(by);
    return p?.hands?.[hs] ? out.copy(p.hands[hs]) : null;
  }
  function headYaw(q) { _fw.set(0, 0, -1).applyQuaternion(q); return Math.atan2(_fw.x, _fw.z); }   // the dummy ape faces +z

  // a dummy ape in their coat, torn the way they were, where they were (lifted off the ground if they
  // were up in the air in the baboon's hand), with the arms they had already lost taken off first
  const piece = (b, name) => b.pieces.find((p) => p.name === name);
  const bodyOf = (pc) => G.bodies.find((x) => x.pieces?.includes(pc));
  function spawnDummyAt(id, head, yaw, color) {
    const g = map.groundAt(head.x, head.z, head.y);
    const b = G.spawnApe(head.x, g, head.z, id, { yaw, color });
    const hy = piece(b, 'head_L').node.getWorldPosition(_v2).y;
    if (head.y - hy > 0.15) { b.obj.position.y += head.y - hy; b.obj.updateMatrixWorld(true); G.ragFromNodes(b); }
    b.pinned = false;
    b.sleeping = false;
    return b;
  }
  function tearArmOff(b, S, quiet) {   // returns the arm's body; the rest stays a body of its own
    const pA = piece(b, `upperarm_${S}`), pB = piece(b, `torso_${S}`);
    G.ripApe(bodyOf(pA), null, null, pA, pB, { remote: true, quiet });
    return { arm: bodyOf(pA), rest: bodyOf(pB) };
  }
  function makeCorpse(id, head, yaw, color, tear, nr) {
    const b = spawnDummyAt(id, head, yaw, color);
    const gone = nr === myNr() ? G.LOST_ARMS : lost.get(nr);
    for (const S of ['L', 'R']) if (gone?.[S]) { const { arm } = tearArmOff(b, S, true); if (arm) { G.disposeApe(arm); G.removeBody(arm); } }
    const [a, c] = TEARS[tear] || TEARS.body;
    const pA = piece(b, a), pB = piece(b, c);
    G.ripApe(bodyOf(pA), null, null, pA, pB, { remote: true });
    // a big spray: it was alive a moment ago
    pA.node.getWorldPosition(_v);
    G.emitBlood(_v, _v2.set(0, 1, 0), 40, 3.2, 1.2);
    const g = map.groundAt(head.x, head.z, head.y);
    G.addDecal(head.x, g, head.z, 0.6, { grow: 1.5 });
    sound('roar', _v, 2.4, 1.1);
    return { part: bodyOf(pA), pA, partB: bodyOf(pB), pB };
  }
  // an arm torn off an ape, hanging by its hand from the baboon's hand (at), held there if it is yours (h)
  function spawnArm(id, color, S, head, yaw, at, h) {
    const b = spawnDummyAt(id, head, yaw, color);
    const { arm, rest } = tearArmOff(b, S, true);
    if (rest && rest !== arm) { G.disposeApe(rest); G.removeBody(rest); }
    if (!arm) return null;
    const hp = piece(arm, `hand_${S}`) ?? arm.pieces[0];
    hp.node.getWorldPosition(_v2);
    arm.obj.position.add(_v.copy(at).sub(_v2));
    arm.obj.updateMatrixWorld(true);
    G.ragFromNodes(arm);
    arm.bleed = 9;
    piece(arm, `upperarm_${S}`).node.getWorldPosition(_v);
    G.emitBlood(_v, _v2.set(0, 1, 0), 30, 2.6, 1);
    G.playSound('rip', _v, 1, 1.1);
    if (h) { h.piece = hp; G.attachHand(arm, h); }
    return arm;
  }
  // a raw stump on the shoulder, and blood pumping out of it for a while
  function addStump(nr, S) {
    const A = nr === myNr() ? G.playerApe && { chest: G.playerApe.chest, upper: G.playerApe.sides[S].upper.bone } : (() => { const a = G.NET.remote?.(nr)?.ape; return a && { chest: a.bones.chest, upper: a.bones[`upperarm_${S}`] }; })();
    if (!A?.chest || !A.upper) return;
    A.upper.getWorldPosition(_v);
    A.chest.updateWorldMatrix(true, false);
    const mesh = new THREE.Mesh(STUMP_GEO, G.fleshMat);
    mesh.position.copy(A.chest.worldToLocal(_v));
    mesh.scale.setScalar(1 / Math.max(1e-3, A.chest.getWorldScale(_v2).x));
    A.chest.add(mesh);
    stumps.push({ nr, S, mesh, upper: A.upper, t: 0, next: 0 });
  }
  const STUMP_GEO = new THREE.SphereGeometry(0.045, 12, 8).scale(1, 0.8, 1);
  function stepStumps(dt) {
    for (const st of stumps) {
      st.t += dt;
      st.next -= dt;
      if (st.next > 0 || st.t > 25) continue;
      st.next = st.t < 6 ? 0.12 : 0.9;
      st.upper.getWorldPosition(_v);
      G.emitBlood(_v, _v2.set(st.S === 'L' ? -0.6 : 0.6, 0.6, 0), st.t < 6 ? 4 : 2, st.t < 6 ? 1.4 : 0.6, 0.5);
    }
  }
  function markLost(nr, S) {
    const L = lost.get(nr) ?? { L: false, R: false };
    L[S] = true;
    lost.set(nr, L);
    if (nr === myNr()) G.LOST_ARMS[S] = true;
    addStump(nr, S);
  }
  function clearLost(nr) {   // nr: one ape's arms grow back (it died), or everyone's (no nr)
    for (let i = stumps.length - 1; i >= 0; i--) if (nr == null || stumps[i].nr === nr) { stumps[i].mesh.removeFromParent(); stumps.splice(i, 1); }
    if (nr == null) lost.clear(); else lost.delete(nr);
    if (nr == null || nr === myNr()) G.LOST_ARMS.L = G.LOST_ARMS.R = false;
  }

  // you are the baboon and you grabbed: is there an ape in your hand? Then you hold it.
  function onGrab(h) {
    if (active && scanner.grab(h)) return true;
    if (!active || !iAmBaboon || game.ph !== 'round') return false;
    if (takeBall(h)) return true;
    const best = pickPart(h.pos);
    if (!best) return false;
    const hs = handSide(h);
    h.holdingApe = best;
    const H = holds.get(best.nr) ?? { by: myNr(), parts: {} };
    H.by = myNr();
    H.parts[hs] = best.part;
    H.pull0 = H.mrel0 = null;   // (pulls count from now: both hands, or this hand and the mouth)
    holds.set(best.nr, H);
    G.NET.sendGame?.({ k: 'hold', v: best.nr, part: best.part, hs, by: myNr() });
    G.pulse(h, 0.7, 70);
    G.playSound('squish', h.pos, 0.6);
    const what = `YOU GRABBED ${wheelLabel(best.nr)}'S ${best.part === 'head' ? 'HEAD' : best.part === 'body' ? 'BODY' : 'ARM'}`;
    if (H.parts.M && best.part !== 'head') say(what, 'PULL YOUR HEAD BACK', 2.5, '#ff8060');
    else if (!H.parts[hs === 'L' ? 'R' : 'L']) say(what, best.part === 'L' || best.part === 'R' ? 'HOLD ITS BODY WITH YOUR OTHER HAND AND PULL' : 'GRAB WITH YOUR OTHER HAND AND PULL', 2.5, '#ff8060');
    return true;
  }
  // which ape and which part a hand at `at` takes hold of (see GRAB), or null
  const _gp = new THREE.Vector3(), _ga = new THREE.Vector3(), _gb = new THREE.Vector3(), _gs = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function segDist(at, a, b) {   // from a point to the segment a-b
    _gs.subVectors(b, a);
    const t = THREE.MathUtils.clamp(_gp.subVectors(at, a).dot(_gs) / Math.max(1e-9, _gs.lengthSq()), 0, 1);
    return _gp.copy(a).addScaledVector(_gs, t).distanceTo(at);
  }
  function pickPart(at) {
    const r = roster();
    if (!r) return null;
    let best = null, bestD = GRAB.reach;
    for (const nr of r.players) {
      if (nr === myNr() || game.dead.has(nr)) continue;
      const p = G.NET.remote?.(nr);
      if (!p || !p.group.visible) continue;
      if (map.inSafe(p.head.getWorldPosition(_v).x, _v.z)) continue;   // safe in the safe zone
      const gone = lost.get(nr) || {}, head = _v.copy(p.head.position).add(p.group.position);
      const yaw = headYaw(p.head.quaternion) + Math.PI;   // (headYaw is for dummies, which face +z)
      const tryPart = (part, d) => { if (d < bestD) { bestD = d; best = { nr, part }; } };
      if (!gone.head) tryPart('head', head.distanceTo(at) - GRAB.head);
      if (!gone.body) tryPart('body', segDist(at, _ga.copy(head).setY(head.y - GRAB.body.top), _gb.copy(head).setY(head.y - GRAB.body.bottom)) - GRAB.body.r);
      for (const S of ['L', 'R']) {
        if (gone[S] || !p.hands?.[S]) continue;
        const hand = _v2.copy(p.hands[S]).add(p.group.position);
        const sh = _ga.set(GRAB.shoulder[0] * (S === 'L' ? -1 : 1), GRAB.shoulder[1], GRAB.shoulder[2]).applyAxisAngle(UP, yaw).add(head);
        sh.sub(hand);
        const fore = _gb.copy(hand).addScaledVector(sh, Math.min(1, GRAB.foreLen / Math.max(1e-6, sh.length())));
        tryPart(S, Math.min(hand.distanceTo(at) - GRAB.hand, segDist(at, hand, fore) - GRAB.fore) - GRAB.armWin);
      }
    }
    return best;
  }
  // you let go of an ape: it flies off with your hand's swing
  function onRelease(h, teleporting = false) {
    if (scanner.held === h) return teleporting || scanner.release(h);   // a teleport doesn't make you drop it
    if (throwBall(h)) return true;
    const a = h.holdingApe;
    if (!a) return false;
    h.holdingApe = null;
    const hs = handSide(h), H = holds.get(a.nr);
    if (H) { delete H.parts[hs]; H.pull0 = H.mrel0 = null; if (!holdSide(H)) holds.delete(a.nr); }
    _v.copy(h.vel ?? _v.set(0, 0, 0)).multiplyScalar(1.1);
    if (_v.length() > 14) _v.setLength(14);
    G.NET.sendGame?.({ k: 'drop', v: a.nr, hs, vel: [r2(_v.x), r2(_v.y), r2(_v.z)] });
    return true;
  }
  // both your hands on one ape: pull them apart and it tears
  function stepPull() {
    for (const [nr, H] of holds) {
      if (H.by !== myNr() || !H.parts.L || !H.parts.R) continue;
      const hL = myHand('L'), hR = myHand('R');
      if (!hL || !hR) continue;
      const d = hL.pos.distanceTo(hR.pos);
      if (H.pull0 == null) H.pull0 = d;
      const pull = d - H.pull0;
      if (pull > 0.04) { const k = Math.min(1, pull / TEAR_PULL); G.pulse(hL, 0.15 + 0.5 * k, 20); G.pulse(hR, 0.15 + 0.5 * k, 20); }
      if (pull > TEAR_PULL) tear(nr, H, hL, hR);
    }
  }
  function tear(nr, H, hL, hR) {
    const a = H.parts.L, b = H.parts.R;
    const arm = (x) => x === 'L' || x === 'R';
    const p = G.NET.remote?.(nr);
    if (!p) return;
    p.head.getWorldPosition(_rh);
    p.head.getWorldQuaternion(_rq);
    const yaw = headYaw(_rq), id = nextId();
    if (arm(a) || arm(b)) {
      if (a === b) { H.pull0 = null; return; }   // both hands on the same arm: nothing to pull apart
      // the arm comes off (with both arms held: the one in the hand that pulled further from the head)
      const hs = arm(a) && arm(b) ? (hL.pos.distanceTo(_rh) > hR.pos.distanceTo(_rh) ? 'L' : 'R') : arm(a) ? 'L' : 'R';
      const S = H.parts[hs], h = hs === 'L' ? hL : hR;
      h.holdingApe = null;
      delete H.parts[hs];
      H.pull0 = null;
      markLost(nr, S);
      spawnArm(id, coatOf(nr), S, _rh, yaw, h.pos, h);
      G.NET.sendGame?.({ k: 'limb', v: nr, side: S, hs, id, x: r2(_rh.x), y: r2(_rh.y), z: r2(_rh.z), yaw: r2(yaw), at: [r2(h.pos.x), r2(h.pos.y), r2(h.pos.z)] });
      G.pulse(h, 1, 150);
      say(`YOU TORE ${wheelLabel(nr)}'S ARM OFF`, '', 2.5, '#ff8060');
      return;
    }
    // head or body: they are dead
    const kind = a === 'head' || b === 'head' ? 'head' : 'body';
    holds.delete(nr);
    hL.holdingApe = hR.holdingApe = null;
    const { part, pA, partB, pB } = makeCorpse(id, _rh, yaw, coatOf(nr), kind, nr);
    // each hand keeps the half nearest it
    if (part && partB && part !== partB) {
      const swap = hL.pos.distanceTo(pA.node.getWorldPosition(_v)) + hR.pos.distanceTo(pB.node.getWorldPosition(_v2)) > hL.pos.distanceTo(pB.node.getWorldPosition(_v)) + hR.pos.distanceTo(pA.node.getWorldPosition(_v2));
      const [bl, pl, br, pr] = swap ? [partB, pB, part, pA] : [part, pA, partB, pB];
      hL.piece = pl; G.attachHand(bl, hL);
      hR.piece = pr; G.attachHand(br, hR);
    }
    G.pulse(hL, 1, 200); G.pulse(hR, 1, 200);
    game.dead.add(nr);
    clearLost(nr);
    G.NET.sendGame?.({ k: 'kill', v: nr, id, tear: kind, x: r2(_rh.x), y: r2(_rh.y), z: r2(_rh.z), yaw: r2(yaw) });
    if (isMaster()) broadcast();
    say(kind === 'head' ? `YOU TORE ${wheelLabel(nr)}'S HEAD OFF` : `YOU TORE ${wheelLabel(nr)} IN HALF`, '', 2.5, '#ff8060');
  }

  // ---------- the bite ----------
  const gripHeld = () => G.hands.some((h) => h.source && h.squeeze && !G.LOST_ARMS[handSide(h)]);
  const _mA = new THREE.Vector3(), _mB = new THREE.Vector3(), _mH = new THREE.Vector3(), _mPrev = new THREE.Vector3(), _mVel = new THREE.Vector3();
  const _seg = new THREE.Line3();
  let mouthHead = null, mouthPrevOk = false;   // a head you bit off: { b, t }
  function myBite() { for (const [nr, H] of holds) if (H.by === myNr() && H.parts.M) return nr; return 0; }
  function stepBite(dt) {
    mouthOf(myNr(), _mB);
    if (mouthPrevOk && dt > 0) _mVel.subVectors(_mB, _mPrev).divideScalar(dt); else _mVel.set(0, 0, 0);
    _mPrev.copy(_mB); mouthPrevOk = true;
    const grip = gripHeld();
    stepMouthHead(dt, grip);
    let nr = myBite();
    if (nr && (!grip || game.dead.has(nr) || !G.NET.remote?.(nr))) { releaseBite(nr); nr = 0; }
    if (!nr && grip && !mouthHead && game.ph === 'round') nr = startBite();
    if (!nr) return;
    // the mouth on the head and a hand on them: pull your head away from that hand and the head comes off.
    // How far: the mouth's move from the hand since both had them, along their neck (from the hand to the
    // mouth) plus any sideways (twisting it off); pushing it back into the body doesn't count.
    const H = holds.get(nr), hs = H.parts.L && H.parts.L !== 'head' ? 'L' : H.parts.R && H.parts.R !== 'head' ? 'R' : null, h = hs && myHand(hs);
    if (!h) { H.mrel0 = null; return; }
    _mA.subVectors(_mB, h.pos);
    if (!H.mrel0) H.mrel0 = _mA.clone();
    _mA.sub(H.mrel0);
    _mH.copy(H.mrel0).normalize();
    const along = _mA.dot(_mH), pull = Math.max(0, along) + _mA.addScaledVector(_mH, -along).length();
    if (pull > 0.04) { const k = Math.min(1, pull / TEAR_PULL); for (const o of G.hands) G.pulse(o, 0.15 + 0.5 * k, 20); }
    if (pull > TEAR_PULL) biteOff(nr, H, h);
  }
  // your face on a head (not one held in a hand, not in the safe zone): the jaws close on it
  function startBite() {
    const r = roster();
    if (!r) return 0;
    mouthOf(myNr(), _mA, BROW);
    mouthOf(myNr(), _mB);
    _seg.set(_mA, _mB);
    let best = 0, bestD = BITE_R;
    for (const nr of r.players) {
      if (nr === myNr() || game.dead.has(nr)) continue;
      const p = G.NET.remote?.(nr);
      if (!p || !p.group.visible || !partAt(p, 'head', _mH)) continue;
      _mH.add(p.group.position);
      if (map.inSafe(_mH.x, _mH.z)) continue;
      const H = holds.get(nr);
      if (H && (H.parts.L === 'head' || H.parts.R === 'head')) continue;   // a hand has the head already
      const d = _seg.closestPointToPoint(_mH, true, _v).distanceTo(_mH);
      if (d < bestD) { bestD = d; best = nr; }
    }
    if (!best) return 0;
    const H = holds.get(best) ?? { by: myNr(), parts: {} };
    H.by = myNr();
    H.parts.M = 'head';
    H.mrel0 = null;
    holds.set(best, H);
    G.NET.sendGame?.({ k: 'hold', v: best, part: 'head', hs: 'M', by: myNr() });
    for (const h of G.hands) G.pulse(h, 0.8, 90);
    sound('chomp', _mB, 1.2, 0.95 + Math.random() * 0.1, 3);
    const inHand = (H.parts.L && H.parts.L !== 'head') || (H.parts.R && H.parts.R !== 'head');
    say(`YOU BIT ${wheelLabel(best)}'S HEAD`, inHand ? 'PULL YOUR HEAD BACK' : 'GRAB THEM WITH A HAND AND PULL YOUR HEAD BACK', 2.5, '#ff8060');
    return best;
  }
  // every grip let go: the jaws open (they drop with your head's swing, unless a hand still has them)
  function releaseBite(nr) {
    const H = holds.get(nr);
    if (!H?.parts.M) return;
    delete H.parts.M;
    H.mrel0 = null;
    if (!holdSide(H)) holds.delete(nr);
    _v.copy(_mVel).multiplyScalar(1.1);
    if (_v.length() > 14) _v.setLength(14);
    G.NET.sendGame?.({ k: 'drop', v: nr, hs: 'M', vel: [r2(_v.x), r2(_v.y), r2(_v.z)] });
  }
  // pulled off: the head is in your mouth, the body stays in the hand that held it, and they are dead
  function biteOff(nr, H, h) {
    const p = G.NET.remote?.(nr);
    if (!p) return;
    p.head.getWorldPosition(_rh);
    p.head.getWorldQuaternion(_rq);
    const yaw = headYaw(_rq), id = nextId();
    holds.delete(nr);
    for (const o of G.hands) if (o.holdingApe?.nr === nr) o.holdingApe = null;
    const { part, pA, partB, pB } = makeCorpse(id, _rh, yaw, coatOf(nr), 'head', nr);
    if (partB && partB !== part) {   // the hand keeps the body: the part of it nearest the hand
      const near = partB.pieces.reduce((a, q) => (q.node.getWorldPosition(_v).distanceToSquared(h.pos) < a[1] ? [q, _v.distanceToSquared(h.pos)] : a), [pB, Infinity])[0];
      h.piece = near; G.attachHand(partB, h);
    }
    if (part) { mouthHead = { b: part, piece: pA, t: 0 }; part.pinned = true; }
    for (const o of G.hands) G.pulse(o, 1, 200);
    sound('chomp', _mB, 1.6, 0.8, 3);
    game.dead.add(nr);
    clearLost(nr);
    G.NET.sendGame?.({ k: 'kill', v: nr, id, tear: 'head', x: r2(_rh.x), y: r2(_rh.y), z: r2(_rh.z), yaw: r2(yaw) });
    if (isMaster()) broadcast();
    say(`YOU BIT ${wheelLabel(nr)}'S HEAD OFF`, '', 2.5, '#ff8060');
  }
  // the head you bit off sits in your mouth (sent to everyone like a part in your hand) until you let go of
  // every grip, then drops with your head's swing
  function stepMouthHead(dt, grip) {
    const M = mouthHead;
    if (!M) return;
    const b = M.b;
    if (!G.bodies.includes(b)) { mouthHead = null; return; }
    M.t += dt;
    if (!grip || M.t > MOUTH_HOLD || !iAmBaboon) { spitHead(); return; }
    // its middle eases into the mouth (it was where their neck was), turned the way it was
    M.piece.node.getWorldPosition(_v);
    _v2.subVectors(_mB, _v).multiplyScalar(Math.min(1, dt * 25));
    b.obj.position.add(_v2);
    b.obj.updateMatrixWorld(true);
    G.ragFromNodes(b);
    G.NET.ownBody?.(b);
  }
  function spitHead() {
    const M = mouthHead;
    mouthHead = null;
    if (!M || !G.bodies.includes(M.b)) return;
    const b = M.b;
    G.ragFromNodes(b);
    for (const L of b.rag.links) { L.v.copy(_mVel).clampLength(0, 8); L.w.set(0, 0, 0); }
    b.pinned = false;
    b.sleeping = false;
    G.NET.ownBody?.(b);   // (everyone sees it fall where it falls here)
  }

  // messages from the baboon's client
  function applyHold(d) {
    const H = holds.get(d.v) ?? { by: d.by, parts: {} };
    H.by = d.by;
    H.parts[d.hs] = d.part;
    holds.set(d.v, H);
    if (d.v === myNr()) {
      for (const h of G.hands) G.pulse(h, 0.8, 120);
      if (d.hs === 'M') say('BONEGRIN BIT YOUR HEAD', 'DON\'T LET IT PULL IT OFF', 2.5);
      else say('BONEGRIN HAS YOU', 'DON\'T LET IT PULL YOU APART', 2.5);
    }
  }
  function applyDrop(d) {
    const H = holds.get(d.v);
    if (H) { delete H.parts[d.hs]; if (!holdSide(H)) holds.delete(d.v); }
    if (d.v === myNr() && !holds.has(d.v)) dropMe(d.vel);
  }
  function applyLimb(d) {
    const H = holds.get(d.v);
    if (H) { delete H.parts[d.hs]; if (!holdSide(H)) holds.delete(d.v); }
    markLost(d.v, d.side);
    const head = _v3.set(d.x, d.y, d.z), at = d.at ? _v4.fromArray(d.at) : head;
    spawnArm(d.id, d.v === myNr() ? G.myColor : coatOf(d.v), d.side, head, d.yaw, at, null);
    if (d.v === myNr()) {
      const h = myHand(d.side);
      if (h) { G.release(h); h.anchor = null; }
      for (const o of G.hands) G.pulse(o, 1, 250);
      redOut.visible = true; redOut.material.opacity = Math.max(redOut.material.opacity, 0.5); deadT = 1.2;
      if (!holds.has(d.v)) dropMe(null);
      const both = G.LOST_ARMS.L && G.LOST_ARMS.R;
      say(both ? 'BOTH YOUR ARMS ARE GONE' : 'YOUR ARM GOT TORN OFF', both ? 'YOU CAN\'T MOVE' : 'YOU CAN STILL MOVE WITH ONE HAND', 3.5);
    } else say(`${wheelLabel(d.v)} LOST AN ARM`, '', 2, '#ff8060');
  }
  function applyKill(d, from) {
    holds.delete(d.v);
    if (d.v === myNr()) {
      dropMe(null);
      makeCorpse(d.id, _v.set(d.x, d.y, d.z), d.yaw, G.myColor, d.tear, d.v);
      game.dead.add(d.v);
      clearLost(d.v);
      die(from);
    } else {
      makeCorpse(d.id, _v.set(d.x, d.y, d.z), d.yaw, coatOf(d.v), d.tear, d.v);
      game.dead.add(d.v);
      clearLost(d.v);
      say(`${wheelLabel(d.v)} GOT RIPPED APART`, '', 2.5, '#ff8060');
    }
    if (isMaster()) broadcast();
  }

  // you, in the baboon's hand: your part sits in its hand (your hands can't push meanwhile)
  const _ct = new THREE.Vector3(), _cp = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
  let missingT = 0;
  function carryMe(dt) {
    const H = holds.get(myNr()), hs = H && holdSide(H);
    if (!hs || myDead) { if (G.HOOKS.carried) dropMe(null); return; }
    if (!baboonHand(H.by, hs, _ct)) { missingT += dt; if (missingT > 1) { holds.delete(myNr()); dropMe(null); } return; }
    missingT = 0;
    if (!myPartAt(H.parts[hs], _cp)) return;
    G.HOOKS.carried = true;
    G.rig.position.add(_ct.sub(_cp));
    G.rig.updateMatrixWorld(true);
  }
  function dropMe(vel) {
    if (!G.HOOKS.carried) return;
    G.HOOKS.carried = false;
    if (vel) { G.velocity.fromArray(vel); if (G.velocity.length() > 14) G.velocity.setLength(14); }
    else G.velocity.set(0, 0, 0);
  }
  // other apes in the baboon's hand: drawn where its hand is (their own updates catch up a moment later),
  // and eased back once it lets go
  const shifted = new Set();
  function placeHeld(dt) {
    for (const [nr, H] of holds) {
      if (nr === myNr()) continue;
      const p = G.NET.remote?.(nr), hs = holdSide(H);
      if (!p || !hs || !baboonHand(H.by, hs, _ct) || !partAt(p, H.parts[hs], _cp)) continue;
      p.group.position.copy(_ct).sub(_cp);
      shifted.add(p);
    }
    for (const p of shifted) {
      if (holds.has(p.nr) && holdSide(holds.get(p.nr))) continue;
      p.group.position.multiplyScalar(Math.max(0, 1 - dt * 5));
      if (p.group.position.lengthSq() < 1e-5) { p.group.position.set(0, 0, 0); shifted.delete(p); }
    }
  }
  function dropAll() {   // round over, map left: nobody holds anybody
    holds.clear();
    spitHead();
    for (const h of G.hands) h.holdingApe = null;
    dropMe(null);
    for (const p of shifted) p.group.position.set(0, 0, 0);
    shifted.clear();
  }
  function setGhost(on) { G.setPlayerLook({ visible: !iAmBaboon, ghost: on }); }
  function die(by) {
    deaths++;
    dropMe(null);
    scanner.reset(game.ph !== 'round');   // alone, each life is a match of its own
    clearLost(myNr());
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
    alert: 0, sees: false, hears: false, losT: 0, los: false, lostT: 0, seen: new THREE.Vector3(), heard: new THREE.Vector3(), arrived: false, lookAt: new THREE.Vector3() };
  function aiReset() {
    ai.m = ai.m ?? makeMonster();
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
  const CHASING = new Set(['run', 'attack', 'throw', 'notice']);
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
    ai.pos.x += ai.vel.x * dt;
    ai.pos.z += ai.vel.z * dt;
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
    else if (st === 'notice') st = 'roar';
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
    ai.m.pose({ mode: 'ai', state: st, look, attack: ai.attack, roar: ai.state === 'notice' ? Math.min(1, ai.t / AI.roarTime) : 0, jump }, dt);
    if (ai.state !== 'idle') drip(ai.m, dt);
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
    makeCorpse(200000 + (killN++ % 1000), _me, toMe, G.myColor, tear);
    die(null);
  }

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
    if (!iAmBaboon || !left) { if (holder.parent) holder.removeFromParent(); return; }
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
    if (!iAmBaboon || myBall.state !== 'ready' || handSide(h) !== 'R' || !holder.parent) return false;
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
    if (b.hit || b.by === myNr() || iAmBaboon || myDead || !active || G.HOOKS.carried) return;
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
    iAmBaboon = false;
    clearLost();
    aiReset();
    scanner.reset(true);
    say('BONEGRIN\'S LAIR', 'IT HUNTS IN THE DARK. PRESS A FOR LIGHT', 5);
    drawBoard();
  }
  function leave() {
    becomeBaboon(false);
    scanner.reset(true);
    dropAll();
    clearLost();
    clearBalls();
    active = false;
    setGhost(false);
    map.group.visible = false;
    aiHide();
    for (const m of remoteMonsters.values()) m.dispose();
    remoteMonsters.clear();
    for (const nr of lookedAt) G.NET.setRemoteLook?.(nr, {});
    lookedAt.clear();
    banner.visible = false;
    redOut.visible = false;
  }
  // The game's clocks (wait, wheel, round, death) run on wall time, so a client whose frame rate drops
  // (the frame dt is capped at 0.05 s) stays in step with the master; movement and poses use the frame dt.
  let lastWall = 0;
  function step(frameDt) {
    if (!active) return;
    const wall = performance.now() / 1000;
    const dt = lastWall ? Math.min(1, wall - lastWall) : frameDt;
    lastWall = wall;
    stepRules(dt);
    if (!isMaster() && game.ph !== 'solo') game.tLeft = Math.max(0, game.tLeft - dt);
    if (game.ph === 'solo') stepAI(frameDt);
    else aiHide();
    if (game.ph === 'spin') { game.spinT += dt; spinWheel(game.order, game.pick, game.spinT); }
    if (iAmBaboon && myMonster) { keepOutOfSafe(frameDt); poseMyMonster(frameDt); stepPrints(); stepPull(); stepBite(frameDt); }
    else mouthPrevOk = false;
    stepHolder(dt);
    stepBalls(frameDt);
    stepRemotes(frameDt);
    stepStumps(frameDt);
    stepDeath(dt);
    scanner.step(frameDt);
    if (bannerT > 0) { bannerT -= dt; if (bannerT < 1) banner.material.opacity = Math.max(0, bannerT); if (bannerT <= 0) banner.visible = false; }
    boardT -= dt;
    if (boardT <= 0) { boardT = 0.5; drawBoard(); }
  }
  // after the other apes got their poses this frame: held apes into the baboon's hand, you too if it's you
  function afterNet(dt) {
    if (!active) return;
    carryMe(dt);
    placeHeld(dt);
    scanner.afterNet(dt);   // other apes' scanners in their hands as they are this frame
  }
  return {
    map, enter, leave, step, afterNet, onMessage, onGrab, onRelease, scanner, handGrip: scanner.handGrip, torchHand: scanner.torchHand,
    canRip: () => !active || (iAmBaboon && game.ph === 'round'),
    get game() { return game; }, get iAmBaboon() { return iAmBaboon; }, get ai() { return ai; }, get dead() { return myDead; }, get deaths() { return deaths; },
    debug: { SND, becomeBaboon, setPhase, stepAI, aiKill, makeCorpse, onGrab, pickPart, GRAB, onRelease, stepPull, stepBite, mouthOf, get mouthHead() { return mouthHead; }, holds, lost, stumps, balls, myBall, launchBall, holder, startJump, aiThrow, wheel: disc, spinWheel, get monster() { return myMonster; }, remoteMonsters },
  };
}
