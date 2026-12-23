// How the computer Bonegrin moves (Shady, Dec 23: "make bonegrin animation muuuch better limping and shit not
// robotic"). It is a broken thing that hauls itself along: the left arm is the good one, reaches far out and
// drags the rest after it; the right arm folds when the weight comes onto it, so that shoulder drops and it
// catches itself; the right leg is dead and scrapes along the ground. No two strides are alike: each has its own
// length and depth, now and then the bad arm gives way altogether, and wandering it sometimes stops dead half way
// through a step. The head doesn't belong to the body: it hangs crooked, stays fixed on what it looks at while
// the body heaves under it, and moves in snaps.
//
// monster.js asks for a stride (step), adds the posture to its spine (dip, roll, yaw, pitch) and turns the head
// as `head` says; game.js moves it by `surge`, so it lurches forward and stalls instead of gliding.

// One stride, as shares of it (0..1). For each limb: land: when it touches down; air: how long it is off the
// ground; lift (m); fwd, side: where it lands from its rest spot (m; side + is its left). The curves are
// (phase, value): surge: its speed, 1 = the average; dip: body height (m); roll (rad, + the right shoulder
// drops); yaw (rad, + it turns to its left); pitch (rad, + nose down).
export const WALK = {
  stride: 1.2, fMin: 0.7, fMax: 1.5,
  L: { land: 0.0, air: 0.3, lift: 0.36, fwd: 0.16, side: 0.0, reach: true },
  R: { land: 0.5, air: 0.24, lift: 0.1, fwd: -0.08, side: 0.08 },
  l: { land: 0.72, air: 0.24, lift: 0.13, fwd: 0.04, side: 0 },
  r: { land: 0.42, air: 0.36, lift: 0.0, fwd: -0.1, side: -0.1, drag: true },
  surge: [[0, 0.75], [0.16, 1.7], [0.36, 1.35], [0.56, 0.45], [0.8, 0.6]],
  dip: [[0, -0.02], [0.2, 0.05], [0.42, 0.02], [0.6, -0.17], [0.8, -0.06]],
  roll: [[0, -0.02], [0.22, -0.16], [0.45, 0.06], [0.6, 0.42], [0.8, 0.2]],
  yaw: [[0, -0.28], [0.25, 0.02], [0.5, 0.24], [0.75, 0.02]],
  pitch: [[0, 0.08], [0.22, -0.08], [0.6, 0.16], [0.82, 0.05]],
};
// the chase: the same broken body flung along at a gallop. The left hand slams down, the right is late and
// folds, the good leg kicks, the dead one is swung round behind it
export const RUN = {
  stride: 1.9, fMin: 1.4, fMax: 2.5,
  L: { land: 0.0, air: 0.62, lift: 0.36, fwd: 0.3, side: 0.02, reach: true },
  R: { land: 0.24, air: 0.56, lift: 0.2, fwd: 0.12, side: 0.1, reach: true },
  l: { land: 0.56, air: 0.74, lift: 0.16, fwd: 0, side: 0 },
  r: { land: 0.72, air: 0.6, lift: 0.03, fwd: -0.08, side: -0.14, drag: true },
  surge: [[0, 0.85], [0.18, 1.25], [0.36, 0.8], [0.6, 1.1], [0.85, 1.05]],
  dip: [[0, -0.02], [0.14, 0.07], [0.36, -0.15], [0.56, 0.0], [0.8, 0.08]],
  roll: [[0, -0.12], [0.14, -0.16], [0.36, 0.4], [0.58, 0.16], [0.82, -0.04]],
  yaw: [[0, -0.2], [0.24, 0.2], [0.5, 0.26], [0.8, -0.06]],
  pitch: [[0, 0.08], [0.16, -0.08], [0.36, 0.16], [0.55, -0.12], [0.8, 0.0]],
};
const STUMBLE = { walk: 0.2, run: 0.16, time: 0.5, dip: 0.16, roll: 0.24, pitch: 0.2 };   // chance per stride that the bad arm gives way
const HITCH = { chance: 0.2, min: 0.25, max: 0.5 };                                      // chance per walking stride that it stops dead, s
const HEAD_TILT = 0.32;                                                                  // rad: how crooked its head hangs

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// a smooth closed curve through (phase, value) keys over a stride (Hermite with Catmull-Rom slopes)
export function loopCurve(keys, p) {
  const n = keys.length;
  let i = n - 1;
  for (let k = 0; k < n; k++) if (keys[k][0] <= p) i = k;
  const at = (j) => { const w = Math.floor(j / n), k = keys[((j % n) + n) % n]; return [k[0] + w, k[1]]; };
  if (p < keys[0][0]) p += 1;
  const [t0, v0] = at(i - 1), [t1, v1] = at(i), [t2, v2] = at(i + 1), [t3, v3] = at(i + 2);
  const h = t2 - t1, u = (p - t1) / h;
  const m1 = ((v2 - v0) / (t2 - t0)) * h, m2 = ((v3 - v1) / (t3 - t1)) * h;
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * v1 + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * v2 + (u3 - u2) * m2;
}

// a weight on a spring: w how fast it follows (rad/s), z how much it swings past (1 = not at all)
class Spring {
  constructor(w, z) { this.w = w; this.z = z; this.x = 0; this.v = 0; }
  to(target, dt) {
    const n = Math.ceil(dt * 120), h = dt / Math.max(1, n);
    for (let i = 0; i < n; i++) { this.v += (this.w * this.w * (target - this.x) - 2 * this.z * this.w * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
}

export function createLimp() {
  const dip = new Spring(19, 0.5), roll = new Spring(15, 0.42), yaw = new Spring(13, 0.5), pitch = new Spring(16, 0.5);
  const hx = new Spring(26, 0.5), hy = new Spring(26, 0.5), hz = new Spring(20, 0.38);   // the head
  const shrug = { L: new Spring(20, 0.3), R: new Spring(20, 0.3) }, grip = { L: new Spring(16, 0.6), R: new Spring(16, 0.45) };
  let phase = 0, pace = 1, depth = 1, gait = null, on = 0;   // on: how much of the stride's posture shows (0 standing still)
  let fall = 0, hitchAt = -1, hitch = 0, surge = 1, mean = 1;
  let twitchT = 1, shiver = 0, tilt = HEAD_TILT, lookT = 0, lookYaw = 0, lookPitch = 0, t = Math.random() * 100;

  function newStride() {
    pace = rand(0.82, 1.2); depth = rand(0.7, 1.25);
    if (gait === WALK && Math.random() < HITCH.chance) hitchAt = rand(0.08, 0.7);
  }
  // one frame of a stride at `speed` (m/s, smoothed): turns the clock on and says which limbs lift off now.
  // Returns { dt: how much time passes for the limbs (none while it is stopped dead), T: s per stride, up(limb) }
  function step(dt, speed, table) {
    gait = table;
    if (hitch > 0) { hitch -= dt; return { dt: dt * 0.04, T: 1, up: () => false }; }
    const f = clamp(speed / table.stride, table.fMin, table.fMax) * pace, p0 = phase;
    phase += dt * f;
    const wrapped = phase >= 1;
    if (wrapped) phase -= 1;
    const passed = (p) => (wrapped ? p >= p0 || p < phase : p >= p0 && p < phase);
    if (hitchAt >= 0 && passed(hitchAt)) { hitchAt = -1; hitch = rand(HITCH.min, HITCH.max); shiver = hitch; tilt = rand(0.5, 0.85); }
    if (wrapped) newStride();
    return { dt, T: 1 / f, up: (k) => passed((table[k].land - table[k].air + 1) % 1) };
  }
  // a limb came down: the weight jolts through the body; the bad arm may give way under it
  function landed(k) {
    if (!gait || on < 0.3) return;
    const hard = gait === RUN ? 1 : 0.7;
    if (k === 'L') { dip.v -= 0.5 * hard; roll.v -= 0.8 * hard; shrug.L.v += 2.5 * hard; }
    if (k === 'l') dip.v -= 0.25 * hard;
    if (k === 'R') {
      dip.v -= 0.7 * hard; roll.v += 1.6 * hard; shrug.R.v += 4 * hard;
      if (fall <= 0 && Math.random() < (gait === RUN ? STUMBLE.run : STUMBLE.walk)) fall = 1;
    }
  }

  // the posture this frame. state as in monster.js pose; walking: its limbs are on a stride; look: { x, y } the
  // turn of the head toward what it looks at (rad, pitch and yaw), null when there is nothing; swing {L, R}: that
  // hand is in the air
  const head = { x: 0, y: 0, z: 0 };
  function update(dt, { state, walking, look, swing }) {
    t += dt;
    const still = !walking;
    on += ((still ? 0 : 1) - on) * Math.min(1, dt * 6);
    if (still) { hitch = 0; hitchAt = -1; }
    fall = Math.max(0, fall - dt / STUMBLE.time);
    const G = gait ?? WALK, down = Math.sin(Math.PI * fall), k = on * depth;
    // standing: its weight sinks onto the good arm and shifts uneasily, never quite the same way twice
    const sway = (1 - on) * (state === 'jump' ? 0 : 1);
    dip.to(k * loopCurve(G.dip, phase) - STUMBLE.dip * down + sway * (-0.03 + 0.015 * Math.sin(t * 0.9)), dt);
    roll.to(k * loopCurve(G.roll, phase) + STUMBLE.roll * down + sway * (0.13 + 0.05 * Math.sin(t * 0.63) + 0.03 * Math.sin(t * 1.71)), dt);
    yaw.to(k * loopCurve(G.yaw, phase) + sway * 0.07 * Math.sin(t * 0.47 + 1), dt);
    pitch.to(k * loopCurve(G.pitch, phase) + STUMBLE.pitch * down + sway * 0.03 * Math.sin(t * 0.8), dt);

    // its speed through the stride, kept to 1 on average (so a chase is as fast as game.js says)
    const s = hitch > 0 ? 0.03 : (still ? 1 : loopCurve(G.surge, phase)) * (1 - 0.5 * down);
    surge += (s - surge) * Math.min(1, dt * (hitch > 0 ? 25 : 14));
    mean = still ? 1 : mean + (surge - mean) * Math.min(1, dt * 0.6);

    // twitches: a shoulder jumps, the spine jerks, the head snaps to another tilt or shivers
    twitchT -= dt;
    if (twitchT <= 0 && state !== 'jump') {
      twitchT = state === 'run' ? rand(0.7, 2) : rand(0.6, 3);
      const side = Math.random() < 0.65 ? 'R' : 'L', x = Math.random();
      if (x < 0.4) { shrug[side].v += rand(5, 9); grip[side].v += rand(8, 14); }
      else if (x < 0.6) yaw.v += rand(1.5, 3) * (Math.random() < 0.5 ? -1 : 1);
      else shiver = rand(0.15, 0.4);
      tilt = Math.random() < 0.3 ? rand(-0.4, -0.1) : rand(0.25, state === 'run' ? 0.5 : 0.8);
    }
    shiver = Math.max(0, shiver - dt);
    const shake = shiver > 0 || state === 'roar' ? Math.min(1, shiver * 8 + (state === 'roar' ? 1 : 0)) : 0;
    // the head holds its aim and snaps to the next: running it stays on you, else only when it is well off
    lookT -= dt;
    if (look) {
      const off = Math.hypot(look.x - lookPitch, look.y - lookYaw);
      if (state === 'run' || state === 'attack' || state === 'roar' || off > 0.22 || lookT <= 0) { lookPitch = look.x; lookYaw = look.y; lookT = rand(0.3, 0.9); }
    } else if (lookT <= 0) {   // nothing to look at: here, there, over its shoulder
      lookT = rand(0.5, 2.2);
      const far = Math.random() < 0.3;
      lookYaw = rand(-1, 1) * (far ? 1.05 : 0.45); lookPitch = rand(-0.1, 0.35);
    }
    head.x = hx.to(lookPitch, dt) + 0.05 * shake * Math.sin(t * 71);
    head.y = hy.to(lookYaw, dt) + 0.07 * shake * Math.sin(t * 83 + 1);
    head.z = hz.to(tilt, dt) + 0.09 * shake * Math.sin(t * 77 + 2);
    // claws: spread as a hand reaches, digging in when it is down; the bad hand is half a fist
    for (const h of ['L', 'R']) {
      shrug[h].to(0, dt);
      grip[h].to((swing[h] ? -0.2 : 0.1) + (h === 'R' ? 0.25 : 0), dt);
    }
  }

  return {
    step, landed, update, head,
    get surge() { return clamp(surge / clamp(mean, 0.7, 1.2), 0, 1.9); },
    get dip() { return dip.x; }, get roll() { return roll.x; }, get yaw() { return yaw.x; }, get pitch() { return pitch.x; },
    shrug: (h) => clamp(shrug[h].x, -0.35, 0.35), grip: (h) => clamp(grip[h].x, -0.3, 1),
    reset() { phase = 0; hitch = fall = on = 0; hitchAt = -1; surge = mean = 1; gait = null; for (const s of [dip, roll, yaw, pitch]) s.x = s.v = 0; },
  };
}
