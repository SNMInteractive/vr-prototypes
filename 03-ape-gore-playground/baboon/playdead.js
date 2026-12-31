// Playing dead: get your head down by a dead ape, light off, and keep still and quiet for a moment. While you do, the
// monster takes you for one more body (game.js sense()), unless it saw you lie down. It may come and sniff at you:
// move or talk then and it has you. The others see your ape lie flat, without the name over it (net.js 'pd').
import * as THREE from 'three';

const PD = {
  low: 0.33, up: 0.42,           // m from the ground to your eyes: lying down, got up again (you stand at 0.49)
  still: 0.22, move: 0.5,        // m/s your head may go: to begin, once you lie there; your hands may do twice that
  quiet: 0.25, talk: 0.4,        // your voice, 0..1 (as it opens your ape's mouth)
  word: 0.15,                    // s of voice that count as talking
  hold: 0.8, near: 2.2,          // s until it counts; m to a body
};

// D: say, sound, map() , fallen, ready() (you may: an ape, alive, out of the safe zone), saw() (it just saw you: it won't fall for it)
export function createPlayDead(G, D) {
  const _e = new THREE.Vector3(), _was = new THREE.Vector3(), hands = [new THREE.Vector3(), new THREE.Vector3()];
  const st = { on: false, t: 0, fooled: false, lying: 0, body: null, jumps: -1, speed: 0, fast: 0, hintT: 0, talkT: 0, loud: false };
  function step(dt) {
    G.camera.getWorldPosition(_e);
    // how fast your head and hands go, against your own space (a map that moves you isn't you moving)
    if (st.jumps !== G.HOOKS.jumps) { st.jumps = G.HOOKS.jumps; _was.copy(_e); G.hands.forEach((h, i) => hands[i].copy(h.pos)); }
    let v = _e.distanceTo(_was) / Math.max(dt, 1e-3), w = 0;
    _was.copy(_e);
    G.hands.forEach((h, i) => { if (h.source) w = Math.max(w, h.pos.distanceTo(hands[i]) / Math.max(dt, 1e-3)); hands[i].copy(h.pos); });
    const k = Math.min(1, dt * 8);
    st.speed += (Math.min(6, v) - st.speed) * k; st.fast += (Math.min(6, w) - st.fast) * k;
    const high = _e.y - D.map().groundAt(_e.x, _e.z, _e.y), voice = G.NET.state?.voice?.muted ? 0 : G.voice.level ?? 0;
    const lim = st.on ? PD.move : PD.still;
    st.talkT = voice > (st.on ? PD.talk : PD.quiet) ? st.talkT + dt : 0;   // (a cough's worth of it doesn't count)
    st.loud = st.talkT > PD.word;
    const ok = D.ready() && !G.flashlight?.on && high < (st.on ? PD.up : PD.low) && st.speed < lim && st.fast < lim * 2 && !st.loud;
    st.body = ok || st.on ? D.fallen.near(_e, st.on ? PD.near + 0.5 : PD.near) : null;
    if (st.on) {
      if (!ok || !st.body) stop();
    } else if (ok && st.body) {
      if ((st.t += dt) > PD.hold) {
        st.on = true; st.fooled = !D.saw();
        D.say(st.fooled ? 'PLAYING DEAD' : 'IT SAW YOU LIE DOWN', st.fooled ? 'DON\'T MOVE. DON\'T TALK' : 'RUN', 3, st.fooled ? '#a8d0ff' : '#ff4a30');
      }
    } else {
      st.t = Math.max(0, st.t - dt);
      // a hint, now and then: you are down there next to one and nearly there
      if ((st.hintT -= dt) <= 0 && D.ready() && high < PD.low && D.fallen.near(_e, PD.near)) { st.hintT = 40; D.say('PLAY DEAD', G.flashlight?.on ? 'LIGHT OFF, KEEP STILL, KEEP QUIET' : 'KEEP STILL AND KEEP QUIET', 3, '#a8d0ff'); }
    }
    const lie = st.on ? 1 : 0;
    st.lying += (lie - st.lying) * Math.min(1, dt * 5);
    G.HOOKS.lying = st.lying < 0.01 ? 0 : st.lying;
  }
  function stop() { st.on = false; st.fooled = false; st.t = 0; }
  function reset() { stop(); st.lying = 0; G.HOOKS.lying = 0; }
  return { step, reset, st, get on() { return st.on; }, get fooled() { return st.on && st.fooled; }, set fooled(v) { st.fooled = v; } };
}
