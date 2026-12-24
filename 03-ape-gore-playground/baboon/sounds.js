// The monster modes' sounds, all made from tones (no files), and a small pool of positional voices to play them:
// createSounds(G, { monster: false } without the monster's own) gives { SND, buf, sound(name, pos, volume, rate, refDistance) }. Used by the Bonegrin game
// (baboon/game.js), the Arena (arena/) and the playground's weapons; weapons/models.js adds the weapons' sounds to SND.
import * as THREE from 'three';

// The sounds are made a little every frame instead of all at once (silent until then), so nothing stops: makeSounds(ms) in
// the frame loop. The newest mode's come first, and one that is played before its turn is next.
const jobs = [];   // { b: the buffer, make(until): some of it, true when it is done }
const ready = new Map();   // the sets that every mode shares, made once
export function makeSounds(ms) {
  if (!jobs.length) return;
  const until = performance.now() + ms;
  while (jobs.length && jobs[0].make(until)) jobs.shift();
}
// SND gets the set called `name`; fill(SND) makes it the first time
export function sharedSounds(name, SND, fill) {
  if (!ready.has(name)) { const set = {}; fill(set); ready.set(name, set); }
  return Object.assign(SND, ready.get(name));
}

export function createSounds(G, { monster = true } = {}) {
  // ---------- sound: made from tones (no files) ----------
  // Shady (Dec 12): "remove the windy sounds ... when going into the Bonegrin mode". The roar, breath, sting
  // and whoosh had filtered noise in them (a hiss, like wind); they are tones now. Only the steps and the
  // bonk keep a few ms of noise for their attack (a knock, not a hiss).
  const ctx = G.listener.context;
  let mine = 0;
  const buf = (sec, fn, peak = 0) => {   // peak: scaled to this loudest sample (0: as made)
    const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * sec), ctx.sampleRate), d = b.getChannelData(0);
    let lp = 0, lp2 = 0, m = 0, i = 0;
    const make = (until) => {   // (some of it; true when it is done)
      while (i < d.length) {
        const t = i / ctx.sampleRate, n = Math.random() * 2 - 1;
        lp += (n - lp) * 0.05; lp2 += (n - lp2) * 0.3;
        d[i] = fn(t, n, lp, lp2); m = Math.max(m, Math.abs(d[i]));
        if ((++i & 255) === 0 && performance.now() > until) return false;
      }
      if (peak && m > 0) for (let k = 0; k < d.length; k++) d[k] *= peak / m;
      return true;
    };
    jobs.splice(mine++, 0, { b, make });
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
      for (let i = 0; i < grains.length; i++) { const p = grains[i], u = t - p[0], a = p[1], f = p[2]; if (u > 0 && u < 0.012) v += o.grit * 0.09 * a * Math.sin(TAU * f * u) * Math.exp(-u * 500); }
      // a scuff on some takes: the foot sliding a little as the weight comes on
      if (scuff > 0.3) { const u = t - 0.03; if (u > 0 && u < 0.08) v += slapLp * 0.6 * Math.sin(Math.PI * u / 0.08) * (scuff - 0.3); }
      // the wet squelch of the mud: a quick falling "plop"
      const w = t - wetAt;
      if (w > 0) v += o.wet * 0.3 * Math.sin(TAU * (190 * w - 600 * w * w)) * Math.min(1, w * 300) * Math.exp(-w * 38);
      return v;
    }, 0.8);
  }
  const SND = !monster ? {} : sharedSounds('monster', {}, (S) => Object.assign(S, {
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
    // the tail (whip.js): its bones clicking as it rises, slow then faster; and the crack of the strike (a falling
    // chirp and a snap, no swish of air)
    rattle: buf(0.8, (t) => { let v = 0, t0 = 0, gap = 0.12;
      for (let i = 0; i < 12; i++) { const u = t - t0; if (u > 0 && u < 0.05) v += (0.5 + 0.04 * i) * Math.sin(TAU * (520 + 60 * (i % 3)) * u) * Math.exp(-u * 130) * Math.min(1, u * 2500); t0 += gap; gap *= 0.86; }
      return v * 0.7; }),
    whip: buf(0.45, (t) => { const u = t - 0.13;
      let v = t < 0.15 ? 0.22 * Math.sin(TAU * (170 * t + 1500 * t * t)) * Math.sin(Math.PI * t / 0.15) ** 2 : 0;
      if (u > 0) v += Math.exp(-u * 60) * (0.8 * Math.sin(TAU * (1500 - 6000 * Math.min(u, 0.1)) * u) + 0.4 * Math.sin(TAU * 2310 * u)) * Math.min(1, u * 4000) + 0.55 * Math.sin(TAU * (120 - 90 * u) * u) * Math.exp(-u * 16);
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
  }));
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
    const b = SND[name], take = Array.isArray(b) ? b[(Math.random() * b.length) | 0] : b;   // (steps come in several takes)
    const at = jobs.findIndex((j) => j.b === take);
    if (at >= 0) { jobs.unshift(...jobs.splice(at, 1)); return; }   // (not made yet: it is next)
    for (let i = 0; i < pool.length && pool[poolNext].isPlaying; i++) poolNext = (poolNext + 1) % pool.length;   // (a silent one if there is one: steps and shots don't cut a cry short)
    const a = pool[poolNext];
    poolNext = (poolNext + 1) % pool.length;
    if (a.isPlaying) a.stop();
    a.setRefDistance(ref);
    a.position.copy(pos);
    a.updateMatrixWorld();
    a.setBuffer(take);
    a.setPlaybackRate(rate * (0.9 + Math.random() * 0.2));
    a.setVolume(vol);
    a.play();
  }
  return { SND, buf, sound };
}
