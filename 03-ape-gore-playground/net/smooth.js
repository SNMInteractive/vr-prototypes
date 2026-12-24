// Smooth playback of other players' updates over a bumpy connection.
//
// Photon runs over a WebSocket (TCP): packets never get lost or reordered, but they arrive late and in
// bunches whenever the Wi-Fi hiccups or a packet is resent. Timing each update by when it arrives (as
// the first online version did) turns every bunch into a jump. Instead each update carries the sender's
// own clock (t, ms), and a Timeline per player:
//  - maps the sender's clock to ours (the fastest packet seen sets the offset: it had the least delay),
//  - measures how late packets come compared with that (the jitter) and how far apart they are sent,
//  - plays the player back just far enough behind (one send interval + the recent jitter) that there is
//    nearly always a newer update to blend towards. A calm connection plays back ~60-80 ms behind; a
//    bumpy one waits longer instead of stuttering. The delay grows fast and shrinks slowly.
// When updates still run out (a long stall), the last movement carries on for up to EXTRAP s (0.12), then holds.

export const EXTRAP = 0.12;          // s: how long a player keeps moving the way they were going with no news
const MIN_DELAY = 0.035, MAX_DELAY = 0.45;
const STALE = 0.5, STALE_FOR = 1.5;  // s late, for this long: the sender's clock stood still (their headset slept), start over
const CREEP = 0.004;                 // s per s: the clock offset may rise this fast (route got slower, clock drift)

export class Timeline {
  constructor() {
    this.off = null;     // local time - sender time of the fastest recent packet (s)
    this.jit = 0.03;     // recent worst lateness (s), decays slowly
    this.gap = 1 / 15;   // average time between the sender's updates (s)
    this.delay = 0.12;   // current playback delay behind the fastest-packet timeline (s)
    this.lastSender = null;
    this.lastLocal = 0;
    this.behind = null;  // while every packet is more than STALE late: { since, off: the least late of them }
  }
  // a packet sent at sender time ts (s) arrived at local time now (s)
  observe(ts, now) {
    const o = now - ts;
    if (this.off === null) this.off = o;
    else {
      this.off = Math.min(o, this.off + CREEP * Math.max(0, now - this.lastLocal));
      const late = o - this.off;
      this.jit = Math.max(late, this.jit - 0.03 * (now - this.lastLocal));   // forgets an old spike in a few seconds
      // A sender whose clock stopped for a while (performance.now() stands still while a headset sleeps) is late by
      // that much from then on, not for a moment: at CREEP it would take minutes to catch up, jittering all the way
      if (late < STALE) this.behind = null;
      else {
        this.behind ??= { since: now, off: o };
        this.behind.off = Math.min(this.behind.off, o);
        if (now - this.behind.since > STALE_FOR) { this.off = this.behind.off; this.jit = o - this.off; this.behind = null; }
      }
    }
    if (this.lastSender !== null) {
      const g = ts - this.lastSender;
      if (g > 0 && g < 1) this.gap += (g - this.gap) * 0.1;
    }
    this.lastSender = ts;
    this.lastLocal = now;
  }
  // the sender time to show now; call once per frame (dt: frame time, s)
  renderTime(now, dt) {
    if (this.off === null) return -Infinity;
    const want = Math.min(MAX_DELAY, Math.max(MIN_DELAY, this.gap + this.jit * 1.1 + 0.01));
    // longer: catch up within ~1/3 s (a short slow-motion), shorter: drift down gently (a short fast-forward)
    const d = want - this.delay;
    this.delay += d > 0 ? Math.min(d, dt * 0.4) : Math.max(d, -dt * 0.05);
    return now - this.off - this.delay;
  }
}

// Find the two snapshots (sorted by .t) around time t and how far between them: { a, b, k }. k > 1 means
// t is past the newest one (extrapolating, at most EXTRAP s), k = 0 with b = a before the oldest.
// Snapshots older than the pair are dropped (all but one before t).
export function bracket(snaps, t) {
  while (snaps.length > 2 && snaps[1].t <= t) snaps.shift();
  const a = snaps[0], b = snaps[1];
  if (!b || t <= a.t) return { a, b: a, k: 0 };
  return { a, b, k: (Math.min(t, b.t + EXTRAP) - a.t) / Math.max(1e-3, b.t - a.t) };
}

// blend helpers (k may go a little past 1 when extrapolating)
export const lerpN = (a, b, k) => a + (b - a) * k;
// quaternions stored flat at offset o in arrays a and b: blend the short way round, normalise
export function nlerpQ(out, oo, a, b, o, k) {
  const s = a[o] * b[o] + a[o + 1] * b[o + 1] + a[o + 2] * b[o + 2] + a[o + 3] * b[o + 3] < 0 ? -1 : 1;
  let n = 0;
  for (let i = 0; i < 4; i++) { const v = a[o + i] + (s * b[o + i] - a[o + i]) * k; out[oo + i] = v; n += v * v; }
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < 4; i++) out[oo + i] /= n;
  return out;
}
