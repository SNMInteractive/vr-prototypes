// How an ape sounds when it dies in the Arena (Shady, Dec 23: "make the dying sound better in arena it sounds weird").
// Every death used to play Bonegrin's roar, a low buzz, and a stabbed or burnt ape made no sound at all. These are ape
// voices, made the way a throat makes one: a pulse train (the vocal cords), a little uneven and rougher the harder it
// shouts, through three ringing hollows (the mouth, wide open and then falling shut). Like the other sounds they have
// no noise in them: Shady doesn't want anything that hisses like wind.
//   cry: a shocked shout that breaks and sinks into a groan (shot, cut, punched, torn)
//   choke: a yelp cut short, then blood bubbling in the throat (stabbed, head gone, bled out)
//   burn: a long, wavering scream
const TAU = Math.PI * 2, RATE = 24000;   // (samples a second: a throat has nothing above 12 kHz worth twice the work)

// a curve through [t, value] points, eased
function curve(pts) {
  let i = 0;
  return (t) => {
    if (t < pts[i][0]) i = 0;
    while (i < pts.length - 2 && t > pts[i + 1][0]) i++;
    const [t0, a] = pts[i], [t1, b] = pts[i + 1], u = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
    return a + (b - a) * u * u * (3 - 2 * u);
  };
}

// o: len (s); f: pitch (Hz), a: loudness, open: the mouth (0 shut "uh" .. 1 wide "aah"), rough: 0..1, wet: blood in the
// throat 0..1 (all curves as [t, value] points); shake: [Hz, share of the pitch]; size: of the throat (1: an ape)
function voice(seed, o) {
  let r = seed * 7919 + 17;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  rnd(); rnd();
  const f = curve(o.f), a = curve(o.a), open = curve(o.open), rough = curve(o.rough), wet = curve(o.wet), size = o.size ?? 1;
  const bubbles = [];   // each a small round blip, its pitch rising as it bursts
  for (let t = 0.02; t < o.len; t += 0.035 + 0.05 * rnd()) bubbles.push([t, 150 + 210 * rnd(), 0.5 + 0.5 * rnd()]);
  const F = [0, 1, 2].map(() => ({ y1: 0, y2: 0, b: 0, c: 0, g: 0 })), GAIN = [1, 0.66, 0.48], WIDE = [110, 150, 240];
  let ph = 1, odd = 0, jit = 1, amp = 1, last = 0, n = 0, bub = 0, flap = 1, flapNow = 1, dc = 0, R = 0, W = 0, hz = 0;
  return (t) => {
    // 1500 times a second: the pitch, and the mouth, three hollows that ring
    if (n++ % 16 === 0) {
      R = rough(t); W = wet(t); hz = f(t) * (1 + o.shake[1] * Math.sin(TAU * o.shake[0] * t + seed));
      const m = open(t), at = [430 + 470 * m, 980 + 520 * m, 2450 + 350 * m];
      for (let k = 0; k < 3; k++) {
        const q = F[k], d = Math.exp(-Math.PI * WIDE[k] * (1 + 0.6 * W) / RATE), w = TAU * at[k] / size / RATE;
        q.b = 2 * d * Math.cos(w); q.c = -d * d; q.g = (1 - d) * Math.sqrt(1 - 2 * d * Math.cos(2 * w) + d * d) * GAIN[k];
      }
    }
    // the vocal cords: they open slowly and snap shut, once a cycle; no two cycles quite alike
    ph += hz * jit / RATE;
    if (ph >= 1) {
      ph -= 1; odd ^= 1;
      jit = 1 + (rnd() - 0.5) * (0.02 + 0.09 * R);
      amp = (1 - 0.45 * R * odd) * (1 - 0.35 * R * rnd());   // (every second one weaker: a torn, hoarse shout)
      flap = 1 - W * (0.25 + 0.7 * (Math.sin(TAU * 17 * t + 2 * Math.sin(TAU * 5.3 * t)) > 0 ? rnd() * 0.6 : 1));
    }
    const p = ph < 0.6 ? 0.5 - 0.5 * Math.cos(Math.PI * ph / 0.6) : ph < 0.8 ? Math.cos(Math.PI * (ph - 0.6) / 0.4) : 0;
    const flow = p * amp, src = (flow - last) * RATE / 4000;
    last = flow;
    let v = 0;
    for (const q of F) { const y = q.g * src + q.b * q.y1 + q.c * q.y2; q.y2 = q.y1; q.y1 = y; v += q === F[1] ? -y : y; }
    flapNow += (flap - flapNow) * 0.008;
    v *= flapNow;
    if (W > 0.01) {
      while (bub < bubbles.length - 1 && t > bubbles[bub + 1][0]) bub++;
      const [t0, f0, g] = bubbles[bub], u = t - t0;
      if (u > 0) v += W * g * 0.1 * Math.sin(TAU * (f0 * u + f0 * 3.5 * u * u)) * Math.min(1, u * 400) * Math.exp(-u * 48);
    }
    v = Math.tanh(v * 2.6) * a(t) * Math.min(1, (o.len - t) * 25);
    dc += (v - dc) * 0.008;
    return v - dc;
  };
}

// Fills SND.cry, SND.choke and SND.burn with a few takes of each. The function it gives, called every frame, makes them for
// that many ms at a time (all at once would stop the headset's picture); a take joins its list when it is finished.
export function createCries(ctx, SND) {
  const jobs = [];
  const take = (list, order, seed, o) => {
    const b = ctx.createBuffer(1, Math.floor(RATE * o.len), RATE), d = b.getChannelData(0), at = voice(seed, o);
    let i = 0, top = 0;
    jobs.push([order, (until) => {   // (true when it is done)
      while (i < d.length) {
        d[i] = at(i / RATE); top = Math.max(top, Math.abs(d[i]));
        if ((++i & 127) === 0 && performance.now() > until) return false;
      }
      for (let k = 0; k < d.length; k++) d[k] *= 0.85 / top;
      list.push(b);
      return true;
    }]);
  };
  const none = [[0, 0], [9, 0]];
  SND.cry = [];   // [length, first pitch, top, where it breaks (s), last pitch, throat]
  [[1.25, 300, 560, 0.42, 120, 1], [1.05, 380, 640, 0.3, 150, 0.95], [1.5, 260, 500, 0.55, 105, 1.06], [1.15, 420, 530, 0.36, 130, 1]].forEach(([len, f0, top, brk, f1, size], i) => take(SND.cry, i, i + 1, {
    len, size, shake: [7 + i * 0.6, 0.018],
    f: [[0, f0], [0.09, top], [brk, top * 0.86], [brk + 0.16, top * 0.5], [len, f1]],
    a: [[0, 0], [0.025, 1], [brk, 0.9], [brk + 0.14, 0.5], [len * 0.8, 0.28], [len, 0]],
    open: [[0, 0.5], [0.08, 1], [brk, 0.85], [len, 0.05]],
    rough: [[0, 0.3], [0.12, 0.65], [brk, 0.8], [brk + 0.2, 0.35], [len, 0.7]],
    wet: [[0, 0], [brk, 0], [brk + 0.3, 0.35], [len, 0.6]],
  }));
  SND.choke = [];   // [length, top, where it is cut short (s)]
  [[1.3, 440, 0.15], [1.55, 360, 0.19], [1.15, 500, 0.12]].forEach(([len, top, cut], i) => take(SND.choke, i, i + 11, {
    len, shake: [5, 0.03],
    f: [[0, top * 0.8], [cut * 0.5, top], [cut, top * 0.7], [cut + 0.1, 150], [len * 0.6, 118], [len, 82]],
    a: [[0, 0], [0.02, 1], [cut * 0.8, 0.9], [cut + 0.03, 0.12], [cut + 0.16, 0.6], [len * 0.5, 0.34], [len * 0.62, 0.5], [len, 0]],
    open: [[0, 0.7], [cut, 0.8], [cut + 0.1, 0.25], [len, 0]],
    rough: [[0, 0.4], [cut, 0.5], [cut + 0.15, 0.7], [len, 0.9]],
    wet: [[0, 0], [cut, 0], [cut + 0.1, 0.9], [len, 1]],
  }));
  SND.burn = [];   // [length, top]
  [[2.3, 560], [2.0, 640]].forEach(([len, top], i) => take(SND.burn, i, i + 21, {
    len, shake: [6.2 + i, 0.05],
    f: [[0, top * 0.6], [0.14, top], [0.6, top * 0.85], [0.78, top * 1.12], [1.3, top * 0.8], [len * 0.75, top * 0.5], [len, 130]],
    a: [[0, 0], [0.04, 1], [0.6, 0.85], [0.68, 0.45], [0.78, 1], [1.3, 0.75], [len * 0.75, 0.4], [len, 0]],
    open: [[0, 0.6], [0.1, 1], [1.3, 0.9], [len, 0.1]],
    rough: [[0, 0.5], [0.8, 0.85], [len, 0.6]],
    wet: none,
  }));
  jobs.sort((a, b) => a[0] - b[0]);   // (one of each kind first)
  return (ms) => { if (!jobs.length) return; const until = performance.now() + ms; while (jobs.length && jobs[0][1](until)) jobs.shift(); };
}
