// What your hands feel (Shady, Dec 23: "focus on physical reactions, tactile feedback, and realistic layering").
// A controller can only buzz, harder or softer, and every new buzz cuts off the last: a weak tick used to swallow the
// kick of a rip. So everything a hand feels goes in here, and each frame the strongest of it is sent.
//   pulse(hand, strength, ms)        a plain buzz, as before
//   play(hand, name, k)              something that happens: FEEL below; k: how hard, 0..1
//   rub(hand, what, level, speed)    something that goes on, every frame while it does: what moves through your hand
//                                    (GRAIN), how hard you pull (0..1), how fast it slides (m/s; 0: it only strains)
const lerp = (a, b, k) => a + (b - a) * k;

// [starts (ms), lasts (ms), strength at its start, at its end]
export const FEEL = {
  grab: (k) => [[0, 22, 0.45 + 0.3 * k, 0.3], [30, 40, 0.18, 0.05]],                                        // fur, then the weight
  thread: (k) => [[0, 16, 0.35 + 0.4 * k, 0.2]],                                                            // one thread gives
  stitch: (k) => [[0, 18, 0.65 + 0.35 * k, 0.5], [22, 45, 0.35 + 0.2 * k, 0.05]],                           // a seam of skin gives
  // it comes off in your hand: the skin, a short nothing, then its whole weight
  limboff: (k) => [[0, 45, 1, 0.9], [62, 22, 1, 0.8], [96, 150, 0.6 * lerp(0.7, 1, k), 0]],
  halved: () => [[0, 90, 1, 0.8], [108, 40, 1, 0.9], [164, 300, 0.7, 0]],
  // bone: a hard short crack, nothing, a second one, then it hangs
  snap: (k) => [[0, 24, lerp(0.7, 1, k), 1], [44, 16, lerp(0.5, 0.95, k), 0.7], [78, 90, 0.4 * lerp(0.5, 1, k), 0]],
  // in: the skin holds and gives, the meat closes round it; stabbone: and it stops on bone
  stab: (k) => [[0, 20, 1, 0.9], [30, 70 + 60 * k, 0.45 + 0.25 * k, 0.12]],
  stabbone: (k) => [[0, 20, 1, 0.9], [30, 24, 0.45, 0.4], [60, 26, 1, 1], [98, 80, 0.35 + 0.2 * k, 0]],
  slice: (k) => [[0, 16, 0.6 + 0.4 * k, 0.5], [18, 60 + 50 * k, 0.35 + 0.3 * k, 0.05]],
  chop: (k) => [[0, 28, 1, 1], [40, 26, 1, 0.85], [78, 110, 0.5 + 0.2 * k, 0]],
  // out: it holds on harder and harder, then lets go
  suck: (k) => [[0, 75, 0.2, 0.55 + 0.3 * k], [84, 18, 0.85, 0.7]],
  kill: () => [[0, 60, 1, 1], [90, 60, 0.85, 0.6], [180, 260, 0.55, 0]],
  pluck: (k) => [[0, 90, 0.25, 0.7 + 0.2 * k], [96, 26, 1, 0.9], [130, 90, 0.4, 0]],
  eyeout: () => [[0, 16, 1, 1], [24, 40, 0.3, 0]],
  wring: (k) => [[0, 30, 0.6, 0.5], [36, 26, 0.35, 0.3], [70, 60, 0.45 * lerp(0.6, 1, k), 0]],
  bump: (k) => [[0, 18 + 16 * k, 0.25 + 0.7 * k, 0.2 * k]],                                                 // what you hold runs into something
  // lub-dub: the two beats where the sound has them
  beat: (k) => [[0, 45, 0.25 + 0.7 * k, 0.1], [200, 38, 0.15 + 0.5 * k, 0.05]],
  flutter: () => [[0, 60, 0.35, 0.1], [90, 50, 0.25, 0.05], [190, 40, 0.15, 0], [330, 200, 0.12, 0]],       // it stops
};

// ticks a metre, how strong a tick is, what is between them, and its tremble when nothing moves (Hz)
const GRAIN = {
  skin: [150, 1, 0.25, 21],
  flesh: [45, 0.6, 0.42, 9],
  bone: [90, 1, 0.08, 34],
};
const MOST_TICKS = 40;   // a second: more than that a hand feels as one buzz

export function createFeel(now = () => performance.now()) {
  const on = new Map();   // hand -> { layers: [from, till, a, b][], rub, ph }
  let last = now();
  const of = (h) => { let F = on.get(h); if (!F) on.set(h, F = { layers: [], rub: 0, ph: {} }); return F; };
  const actuator = (h) => h?.source?.gamepad?.hapticActuators?.[0];
  function add(h, t, ms, a, b) {
    if (!(ms > 0) || !(a + b > 0)) return;
    const L = of(h).layers;
    if (L.length > 24) L.shift();
    L.push([t, t + ms, a, b]);
  }
  function pulse(h, strength, ms) { if (h) add(h, now(), ms, strength, strength); }
  function play(h, name, k = 1) {
    if (!h) return;
    const t = now(), c = Math.min(1, Math.max(0, k));
    for (const [at, ms, a, b] of FEEL[name](c)) add(h, t + at, ms, a, b);
  }
  function rub(h, what, level, speed = 0) {
    if (!h || !(level > 0)) return;
    const F = of(h), [per, tick, base, hum] = GRAIN[what], t = now();
    const hz = Math.min(MOST_TICKS, Math.abs(speed) * per), slides = Math.min(1, hz / 6);
    const was = F.ph[what] ?? { t, x: 0 }, x = was.x + hz * Math.min(0.05, (t - was.t) / 1000);
    F.ph[what] = { t, x };
    const jump = Math.floor(x) !== Math.floor(was.x) ? tick : base;
    const still = 0.45 + 0.2 * Math.sin(t / 1000 * Math.PI * 2 * hum);   // (held taut, it trembles)
    F.rub = Math.max(F.rub, Math.min(1, level) * lerp(still, jump, slides));
  }
  // once a frame, after everything that could be felt
  function step() {
    const t = now(), dt = Math.min(50, Math.max(4, t - last));
    last = t;
    for (const [h, F] of on) {
      let v = F.rub;
      F.rub = 0;
      for (let i = F.layers.length - 1; i >= 0; i--) {
        const [from, till, a, b] = F.layers[i];
        if (from >= t + dt) continue;                             // (not yet)
        if (till <= t && F.layers[i].felt) { F.layers.splice(i, 1); continue; }
        v = Math.max(v, lerp(a, b, Math.min(1, Math.max(0, (t - from) / (till - from)))));   // (a short one is felt for a frame at least)
        F.layers[i].felt = true;
      }
      v = Math.min(1, v);
      if (v > 0.03) actuator(h)?.pulse?.(v, dt + 4)?.catch?.(() => {});
    }
  }
  const clear = () => on.clear();
  return { pulse, play, rub, step, clear };
}
