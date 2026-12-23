// What gore sounds like (Shady, Dec 23: "do wetter sounds"). Skin, meat, bone, organs and blood each have a sound of
// their own, with a few takes each, so nothing you do twice sounds the same twice. Before this one rip sound and one
// squish did for nearly everything.
// Shady's older rule still holds (Dec 12: "remove the windy sounds"): there is no noise in here, only things that ring:
//   bubble   a bubble of air in something wet: a ring that dies away and rises as it closes. Wet is mostly these
//   suck     flesh letting go of flesh: small sticky pulses through a mouth that opens or shuts
//   fibres   skin and sinew giving thread by thread: short plucks
//   crack    bone: a hard knock and a few short, high rings that don't belong together
//   thump    the weight behind it
const TAU = Math.PI * 2, RATE = 24000, SIDE = [1, -1.25, 0.8];

// Each sound is a list of small jobs, each writing one thing into the samples d, so it can be made a bit every frame
function kit(seed, jobs) {
  let s = seed * 7919 + 17;
  const rnd = (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (b - a) * s / 2147483647; };
  rnd(); rnd();
  // a ring from t0: pitch f0, going to f0 * (1 + rise) as it dies; dec: how fast (1/s)
  const ring = (d, t0, f0, rise, dec, amp, atk = 0.0006) => {
    const from = Math.max(0, Math.round(t0 * RATE)), n = Math.min(d.length - from, Math.ceil(6.5 / dec * RATE)), up = Math.max(1, atk * RATE);
    const fade = Math.exp(-dec / RATE);
    let ph = 0, e = amp;
    for (let i = 0; i < n; i++) {
      ph += TAU * f0 * (1 + rise * (1 - e / amp)) / RATE;
      d[from + i] += e * Math.sin(ph) * (i < up ? i / up : 1);
      e *= fade;
    }
  };
  const K = {
    rnd,
    // n bubbles between t0 and t1, from big (lo Hz) to small (hi Hz); early > 1 bunches them at the start.
    // How long one rings follows its size, like real ones; thick (blood, not water) deadens it
    bubbles(n, t0, t1, lo, hi, amp, { early = 1.4, thick = 1.7, rise = 0.5 } = {}) {
      for (let i = 0; i < n; i++) {
        const u = rnd() ** early, f = lo * (hi / lo) ** (rnd() ** 1.3), dec = (0.043 * f + 0.0014 * f ** 1.5) * thick + 8;
        const a = amp * rnd(0.35, 1) * (lo / f) ** 0.35 * (1 - 0.55 * u), at = t0 + (t1 - t0) * u, up = rise * rnd(0.4, 1.3);
        jobs.push((d) => ring(d, at, f, up, dec, a, 0.0012));
      }
      return K;
    },
    // a mouth of flesh: pulses at `rate` a second ([from, to]) ring three hollows that move from open[0] to open[1] (0 shut .. 1 wide)
    suck(t0, len, rate, open, amp, { rough = 0.35, swell = 0.35 } = {}) {
      const r = [rnd(), rnd(), rnd()].map((x) => x * TAU);
      jobs.push((d) => {
        const from = Math.round(t0 * RATE), n = Math.min(d.length - from, Math.round(len * RATE)), F = [[0, 0], [0, 0], [0, 0]];
        const out = new Float32Array(Math.max(0, n));
        let ph = 1, kick = 0, hz = rate[0], c = F, top = 1e-6;
        for (let i = 0; i < n; i++) {
          const u = i / n;
          if (i % 24 === 0) {
            const m = open[0] + (open[1] - open[0]) * u * u * (3 - 2 * u), w = Math.sin(TAU * 7 * u * len + r[0]) * 0.06;
            c = [[260 + 620 * m + 300 * w, 70], [820 + 1250 * m - 500 * w, 110], [2250 + 700 * m + 400 * w, 190]].map(([f, bw]) => { const q = Math.exp(-Math.PI * bw / RATE); return [2 * q * Math.cos(TAU * f / RATE), -q * q, 1 - q]; });
            hz = rate[0] + (rate[1] - rate[0]) * u;
            hz *= 1 + rough * Math.sin(TAU * 11 * u * len + r[1]) * Math.sin(TAU * 4.7 * u * len + r[2]);
          }
          ph += hz / RATE;
          if (ph >= 1) { ph -= 1 + rnd(-0.22, 0.22); kick = rnd(0.35, 1); }   // (no two pulses alike: even ones buzz like a voice)
          kick *= 0.86;
          let v = 0;
          for (let k = 0; k < 3; k++) { const y = c[k][2] * kick + c[k][0] * F[k][0] + c[k][1] * F[k][1]; F[k][1] = F[k][0]; F[k][0] = y; v += y * SIDE[k]; }
          const env = u < swell ? Math.sin(u / swell * Math.PI / 2) : Math.cos((u - swell) / (1 - swell) * Math.PI / 2) ** 1.3;
          out[i] = v * env; top = Math.max(top, Math.abs(out[i]));
        }
        for (let i = 0; i < n; i++) d[from + i] += 0.8 * amp * out[i] / top;
      });
      return K;
    },
    // threads giving, `rate` a second ([from, to]) between t0 and t1; every so often a thicker one
    fibres(t0, t1, rate, lo, hi, amp) {
      const list = [];
      for (let t = t0; t < t1 && list.length < 160; t += rnd(0.35, 1.65) / (rate[0] + (rate[1] - rate[0]) * (t - t0) / (t1 - t0))) list.push([t, rnd() < 0.14 ? 0.6 : 1, rnd(), rnd(0.35, 1)]);
      for (let i = 0; i < list.length; i += 12) {
        const some = list.slice(i, i + 12);
        jobs.push((d) => { for (const [t, thick, u, a] of some) { const f = lo * (hi / lo) ** u * thick; ring(d, t, f, -0.3, 260 + f * 0.16, amp * a / thick ** 0.9, 0.0004); ring(d, t, f * 2.31, -0.2, 620 + f * 0.2, amp * a * 0.35, 0.0003); } });
      }
      return K;
    },
    // bone: a knock and the short rings of something hard and hollow; big 0.6 (a finger) .. 1.5 (a thigh)
    crack(t0, amp, big = 1) {
      const f = [720, 1180, 1870, 2790, 3900].map((x) => x / big * rnd(0.88, 1.13));
      jobs.push((d) => {
        ring(d, t0, 210 / big, -0.45, 55, amp * 0.6, 0.0008);
        f.forEach((x, i) => ring(d, t0 + i * 0.0002, x, -0.06, 120 + i * 70, amp * [0.7, 0.85, 0.8, 0.65, 0.4][i], 0.0002));
      });
      return K;
    },
    // splinters after a crack: little ones, thinning out
    splinters(n, t0, t1, amp, big = 1) {
      for (let i = 0; i < n; i++) { const u = rnd() ** 1.8, f = rnd(1100, 3300) / big, a = amp * rnd(0.25, 1) * (1 - 0.7 * u); jobs.push((d) => { ring(d, t0 + (t1 - t0) * u, f, -0.1, 420, a, 0.0002); ring(d, t0 + (t1 - t0) * u, f * 0.41, -0.2, 260, a * 0.7, 0.0003); }); }
      return K;
    },
    thump(t0, f, amp, dec = 18) { jobs.push((d) => { ring(d, t0, f, -0.5, dec, amp, 0.004); ring(d, t0, f * 1.9, -0.45, dec * 1.7, amp * 0.35, 0.002); }); return K; },
    slap(t0, amp, f = 420) { jobs.push((d) => { ring(d, t0, f, -0.55, 75, amp, 0.0006); ring(d, t0 + 0.004, f * 1.7, -0.5, 130, amp * 0.6, 0.0005); ring(d, t0 + 0.009, f * 2.7, -0.4, 210, amp * 0.3, 0.0005); }); return K; },
  };
  return K;
}

// name: [length (s), takes, loudest sample, what is in it]. K: the kit; i: which take
const SOUNDS = {
  // ---- skin and meat
  // the end of a tear: threads racing, the meat under them sucking apart, then it drips
  rip: [1.05, 3, 0.95, (K) => K.thump(0, 88, 0.6, 11).fibres(0, 0.36, [70, 190], 650, 2300, 0.55).suck(0.03, 0.42, [85, 48], [0.95, 0.15], 0.9).suck(0.3, 0.26, [38, 70], [0.1, 0.7], 0.45).bubbles(26, 0.08, 0.6, 320, 2000, 0.5).bubbles(7, 0.55, 0.98, 420, 1300, 0.22, { early: 1, thick: 1 })],
  // one stitch of it giving
  tearstep: [0.3, 5, 0.85, (K, i) => K.thump(0, 100, 0.3, 26).fibres(0, 0.1 + 0.02 * i, [150, 90], 750, 2400, 0.6).suck(0.015, 0.17, [75, 50], [0.75, 0.2], 0.6).bubbles(6, 0.03, 0.2, 380, 1500, 0.3)],
  // skin pulled tight: it creaks, faster the tighter
  stretch: [0.5, 3, 0.6, (K, i) => K.fibres(0, 0.42, [26 + 6 * i, 88], 300, 760, 0.3).suck(0, 0.48, [30, 62], [0.12, 0.34], 0.5, { swell: 0.6 })],
  // a thread, a vein or a nerve snapping back
  strand: [0.16, 4, 0.75, (K) => K.fibres(0, 0.012, [160, 160], 620, 1300, 0.6).bubbles(3, 0.006, 0.06, 500, 1500, 0.5, { thick: 1.2 }).thump(0, 150, 0.25, 50)],
  // a hand closing on a body: soft, only a little wet
  grab: [0.2, 3, 0.6, (K) => K.thump(0, 125, 0.5, 34).slap(0.002, 0.35, 340).bubbles(3, 0.02, 0.11, 280, 700, 0.18)],
  // something small and wet pressed or moved
  squish: [0.27, 5, 0.75, (K, i) => K.suck(0, 0.19, [62 + 7 * i, 44], [0.15 + 0.1 * (i % 3), 0.65], 0.85).bubbles(8, 0.01, 0.19, 380, 1600, 0.4).thump(0, 105, 0.25, 34)],
  // a hand going into an open body and coming out full
  pluck: [0.55, 3, 0.9, (K) => K.suck(0, 0.3, [40, 82], [0.05, 0.9], 1).fibres(0.16, 0.27, [60, 130], 500, 1300, 0.25).slap(0.29, 0.45, 300).bubbles(18, 0.05, 0.48, 230, 1300, 0.42, { early: 0.8 }).thump(0.28, 92, 0.6, 22)],
  // an organ wrung out in a fist
  wring: [0.5, 3, 0.85, (K) => K.suck(0, 0.42, [92, 40], [0.7, 0.08], 0.95, { rough: 0.6, swell: 0.2 }).bubbles(24, 0.03, 0.44, 320, 1900, 0.36, { early: 0.9 })],
  // an eye coming out of its socket
  pop: [0.24, 3, 0.85, (K) => K.suck(0, 0.07, [60, 120], [0, 0.6], 0.6).bubbles(1, 0.062, 0.064, 520, 640, 1, { thick: 0.8, rise: 1.3 }).bubbles(6, 0.07, 0.2, 700, 1900, 0.3)],
  // a blade or a bone going into meat: the skin gives, then the meat takes it
  stab: [0.36, 4, 0.95, (K) => K.slap(0, 0.55, 520).thump(0.002, 128, 0.6, 28).fibres(0.002, 0.03, [240, 160], 900, 2300, 0.45).suck(0.018, 0.24, [95, 55], [0.65, 0.1], 0.75).bubbles(10, 0.04, 0.28, 300, 1400, 0.34)],
  // and coming out again: it holds on, then lets go
  suck: [0.46, 4, 0.9, (K) => K.suck(0, 0.3, [36, 96], [0.04, 0.85], 1, { swell: 0.8 }).bubbles(1, 0.292, 0.296, 380, 480, 0.75, { thick: 0.9, rise: 1.1 }).bubbles(12, 0.27, 0.43, 450, 1700, 0.34)],
  // an edge drawn through skin
  slice: [0.34, 4, 0.9, (K) => K.fibres(0, 0.09, [330, 210], 800, 1900, 0.32).slap(0.01, 0.3, 480).suck(0.03, 0.22, [110, 60], [0.9, 0.25], 0.65).bubbles(9, 0.06, 0.3, 400, 1600, 0.3).thump(0, 120, 0.45, 30)],
  // ---- bone
  // it breaks: strain, the crack, what is left giving a moment later, and the meat round it
  snap: [0.55, 4, 1, (K, i) => K.splinters(3, 0, 0.03, 0.28).crack(0.034, 1.15, 1 + 0.12 * (i % 3)).crack(0.046 + 0.012 * i, 0.6, 0.85).splinters(12, 0.05, 0.24, 0.42).thump(0.034, 115, 0.5, 26).suck(0.07, 0.24, [70, 45], [0.5, 0.1], 0.4).bubbles(6, 0.1, 0.36, 350, 1100, 0.2)],
  // hacked or stabbed into: harder, shorter, no break
  crunch: [0.42, 4, 0.95, (K, i) => K.crack(0, 0.9, 1.15).crack(0.03 + 0.01 * i, 0.5, 0.95).splinters(16, 0.01, 0.2, 0.42, 1.1).thump(0, 120, 0.5, 26).suck(0.03, 0.2, [85, 50], [0.5, 0.15], 0.35)],
  // broken ends rubbing on each other
  grind: [0.36, 4, 0.7, (K) => { let t = 0; while (t < 0.28) { K.crack(t, K.rnd(0.2, 0.55), 1.3); t += K.rnd(0.02, 0.055); } K.splinters(10, 0, 0.3, 0.22, 1.3).suck(0, 0.32, [40, 55], [0.1, 0.25], 0.3); }],
  // ---- dropped
  // an organ landing: heavy, slack, and it settles
  plop: [0.5, 4, 0.9, (K) => { const b = K.rnd(0.065, 0.1); K.slap(0, 0.65, 290).thump(0, 112, 0.6, 22).bubbles(14, 0.004, 0.18, 300, 1500, 0.6).suck(0.02, 0.16, [80, 40], [0.7, 0.1], 0.5).slap(b, 0.24, 250).bubbles(7, b, b + 0.28, 320, 1200, 0.24); }],
  // a whole body, or half of one
  splat: [0.5, 4, 0.95, (K) => K.thump(0, 82, 0.8, 15).slap(0, 0.6, 260).slap(K.rnd(0.03, 0.05), 0.22, 300).bubbles(14, 0.01, 0.3, 260, 1300, 0.5).suck(0.03, 0.2, [60, 38], [0.5, 0.05], 0.5)],
  // a bit of meat
  bit: [0.17, 5, 0.7, (K) => K.slap(0, 0.6, 430).bubbles(5, 0.003, 0.09, 420, 1500, 0.45).thump(0, 170, 0.3, 45)],
  // guts pouring out: loops sliding over each other
  guts: [1.5, 2, 0.9, (K) => { for (let t = 0; t < 1.1; t += K.rnd(0.12, 0.22)) { const o = K.rnd(0.1, 0.8); K.suck(t, K.rnd(0.16, 0.32), [K.rnd(45, 85), K.rnd(38, 70)], [o, K.rnd(0.05, 0.9)], 0.75 * (1 - 0.4 * t)); if (K.rnd() < 0.6) K.slap(t, 0.25, K.rnd(220, 340)); } K.bubbles(52, 0, 1.4, 220, 1500, 0.4, { early: 1.1 }).thump(0, 80, 0.5, 16); }],
  // blood running out onto the floor after the worst of it
  drip: [0.8, 3, 0.55, (K) => K.bubbles(11, 0, 0.72, 480, 1700, 0.5, { early: 1, thick: 0.9, rise: 0.9 })],
};

// What happens at once, in layers: [sound, volume, rate, seconds later]. Played by its name like any sound
export const LAYERS = {
  limboff: [['rip', 0.85, 1.12, 0], ['snap', 0.8, 1.05, 0.02], ['drip', 0.6, 1, 0.55]],        // an arm: the joint goes, then the rest
  headoff: [['rip', 0.9, 1, 0], ['snap', 1, 0.8, 0.03], ['suck', 0.7, 0.8, 0.12], ['drip', 0.7, 0.9, 0.6]],
  halved: [['rip', 1, 0.82, 0], ['crunch', 0.75, 0.75, 0.04], ['pluck', 0.8, 0.7, 0.16], ['drip', 0.8, 0.85, 0.7]],
  chopped: [['slice', 1, 0.85, 0], ['crunch', 1, 0.95, 0.012], ['drip', 0.6, 1, 0.4]],          // a blade right through
  bonestab: [['stab', 1, 0.9, 0], ['crunch', 0.6, 1.1, 0.02]],
  eyeout: [['pop', 1, 1, 0], ['strand', 0.6, 1.2, 0.05]],
};

// Fills SND[name] with lists of takes. work(ms), every frame, makes them for that long at a time; need(name) finishes
// the first take of a sound that is wanted before its turn
export function createGoreSounds(ctx, SND) {
  const todo = [];
  let seed = 3;
  for (const [name, [len, takes, peak, recipe]] of Object.entries(SOUNDS)) {
    SND[name] = [];
    for (let i = 0; i < takes; i++) todo.push({ name, i, len, peak, recipe, seed: seed++, jobs: null, d: null });
  }
  todo.sort((a, b) => a.i - b.i);   // (one of each first)
  function make(T, until) {
    if (!T.jobs) { T.buf = ctx.createBuffer(1, Math.floor(RATE * T.len), RATE); T.d = T.buf.getChannelData(0); T.jobs = []; T.recipe(kit(T.seed, T.jobs), T.i); }
    while (T.jobs.length) { T.jobs.pop()(T.d); if (performance.now() > until) return false; }
    const d = T.d;
    let top = 1e-6, sum = 0;
    for (let i = 0; i < d.length; i++) { top = Math.max(top, Math.abs(d[i])); sum += d[i] * d[i]; }
    // pressed together, the spikier the more: a crack is as loud as a squelch without its peaks being louder
    const push = Math.min(4, Math.max(1.4, 0.3 * top / Math.sqrt(sum / d.length + 1e-12))), k = T.peak / Math.tanh(push);
    for (let i = 0; i < d.length; i++) d[i] = k * Math.tanh(push * d[i] / top) * Math.min(1, (d.length - i) / 360);
    SND[T.name].push(T.buf);
    return true;
  }
  return {
    work(ms) { if (!todo.length) return; const until = performance.now() + ms; while (todo.length && make(todo[0], until)) todo.shift(); },
    need(name) { if (SND[name]?.length === 0) { const i = todo.findIndex((T) => T.name === name); if (i >= 0) make(todo.splice(i, 1)[0], Infinity); } },
    get left() { return todo.length; },
  };
}
