// Stealing arms: you lost one, so you take somebody else's. Hold an arm (a loose one, or one that is still on a dead
// ape) in the hand you have left, press it against your stump for a moment, and it grows on: your hand works again,
// in the other ape's fur, with a raw seam round the shoulder. It isn't quite yours: now and then its fingers twitch.
// Which arms are lost and the stumps are hunt.js's (every mode that can take an arm off has one): it calls step().
// The look: the player ape's fur has the arms' new colours as uniforms (index.html toneMat, `graft`), and the corners
// of its mesh know how much of an arm they are (graftWeights). Everyone's colours travel with their pose (net.js 'ga').
// Message: graft { v: whose, S: which side, c: the fur, id, n: the ape and the part that was held }.
import * as THREE from 'three';

const NEAR = 0.17, HOLD = 0.6;   // m from the stump, s pressed against it
const ARM = /^(hand|forearm|upperarm)_([LR])/;
const TWITCH = { every: [7, 22], time: 0.45, first: 1.2 };

export const graftUniforms = () => ({ L: { value: new THREE.Vector4(0, 0, 0, 0) }, R: { value: new THREE.Vector4(0, 0, 0, 0) } });
const _c = new THREE.Color();
export function setGraft(u, S, color) {   // color: null: its own arm
  if (color == null) u[S].value.w = 0;
  else { _c.setHex(color); u[S].value.set(_c.r, _c.g, _c.b, 1); }
}
// which arm each corner is on: + the left, - the right, 0 neither; 1 at the shoulder's joint and one more for every
// metre along the arm, so the shader can draw the seam (a hand: past all of it). For the hands' and the body's meshes
export function graftWeights(mesh) {
  const g = mesh.geometry;
  if (g.attributes.graft) return;
  const n = g.attributes.position.count, out = new Float32Array(n), si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const hand = /hand_([LR])$/.exec(mesh.name) ?? /hand_([LR])$/.exec(mesh.parent?.name ?? '');
  if (hand || !si) out.fill(hand ? (hand[1] === 'L' ? 3 : -3) : 0);
  else {
    const side = mesh.skeleton.bones.map((b) => { const m = /^(?:upperarm|forearm|ftwist|hand|index\d|big\d|thumb\d)_([LR])$/.exec(b.name); return m ? (m[1] === 'L' ? 1 : -1) : 0; });
    const at = (name) => { const i = mesh.skeleton.bones.findIndex((b) => b.name === name); return new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[i].clone().invert()); };
    const arm = { 1: 'L', '-1': 'R' }, from = {}, dir = {}, p = new THREE.Vector3();
    for (const s of [1, -1]) { from[s] = at(`upperarm_${arm[s]}`); dir[s] = at(`forearm_${arm[s]}`).sub(from[s]).normalize(); }
    for (let i = 0; i < n; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) w += side[si.getComponent(i, k)] * sw.getComponent(i, k);
      const s = Math.sign(w);
      if (Math.abs(w) > 0.5) out[i] = s * (1 + Math.max(0, p.fromBufferAttribute(g.attributes.position, i).applyMatrix4(mesh.bindMatrix).sub(from[s]).dot(dir[s])));
    }
  }
  g.setAttribute('graft', new THREE.BufferAttribute(out, 1));
}

export function createGraft(G) {
  const mine = { L: null, R: null }, twitch = { L: { t: 0, next: 0 }, R: { t: 0, next: 0 } }, _s = new THREE.Vector3(), _p = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  const u = G.myGraft;   // (the uniforms of your own ape's fur)
  let pressT = 0, hintT = 0;
  const handOf = (S) => G.hands.find((h) => h.source && (h.handedness === 'left' ? 'L' : 'R') === S);

  function set(S, color) { mine[S] = color; setGraft(u, S, color); twitch[S].t = 0; twitch[S].next = TWITCH.first; }
  function clear() { for (const S of ['L', 'R']) if (mine[S] != null) set(S, null); }
  // the arm you hold in h, if it is one: { b, S, parts }
  function armIn(h) {
    const b = h?.held;
    if (!b?.pieces || b.primary !== h) return null;
    const m = ARM.exec(h.piece?.name ?? '');
    if (!m) return null;
    const parts = b.pieces.filter((p) => ARM.exec(p.name)?.[2] === m[2]);
    return parts.some((p) => !p.name.startsWith('hand')) ? { b, S: m[2], parts } : null;   // (a hand by itself won't do)
  }
  // is there still an ape on it? Then the arm comes off that ape first. The arm's body, or null
  function takeOff(A) {
    const whole = (b) => b.pieces.some((p) => /^(torso|head)/.test(p.name));
    if (!whole(A.b)) return A.b;
    const up = A.b.pieces.find((p) => p.name.startsWith(`upperarm_${A.S}`)), body = A.b.pieces.find((p) => p.name.startsWith(`torso_${A.S}`));
    if (!up || !body) return null;
    const part = A.parts[0];
    G.ripApe(A.b, null, null, up, body, {});
    const b = G.bodies.find((x) => x.pieces?.includes(part));
    return b && !whole(b) ? b : null;
  }
  function gone(b) {
    for (const h of G.hands) if (h.held === b) G.release(h);
    G.disposeApe(b); G.removeBody(b);
  }

  // every frame while one of your arms is off: hunt { regrow(nr, S), say, myNr }
  function step(dt, hunt) {
    stepTwitch(dt);
    const S = G.LOST_ARMS.L ? 'L' : G.LOST_ARMS.R ? 'R' : null;
    if (!S || G.playerForm || (G.LOST_ARMS.L && G.LOST_ARMS.R)) { pressT = 0; return; }
    const h = handOf(S === 'L' ? 'R' : 'L'), A = armIn(h), stump = G.playerApe?.sides[S].upper.bone;
    if (!A || !stump) { pressT = 0; return; }
    if ((hintT -= dt) <= 0) { hintT = 25; hunt.say('AN ARM', 'PRESS IT AGAINST YOUR STUMP', 3, '#ffd080'); }
    stump.getWorldPosition(_s);
    let d = h.pos.distanceTo(_s);
    for (const p of A.parts) d = Math.min(d, p.node.getWorldPosition(_p).distanceTo(_s));
    if (d > NEAR) { pressT = Math.max(0, pressT - dt * 2); return; }
    if (!pressT) G.playSound('squish', _s, 0.7, 0.9);
    pressT += dt;
    G.feel.rub(h, 'skin', 0.3 + 0.6 * Math.min(1, pressT / HOLD));
    if (Math.random() < dt * 14) G.emitBlood(_s, _up, 2, 0.7, 0.5);
    if (pressT < HOLD) return;
    pressT = 0;
    const id = A.b.ape.id, color = A.b.ape.look?.body.color.getHex() ?? G.myColor, n = h.piece.name, b = takeOff(A);
    if (!b) return;
    gone(b);
    put(hunt.myNr(), S, color, hunt);
    G.NET.sendGame?.({ k: 'graft', v: hunt.myNr(), S, c: color, id, n });
    G.feel.play(h, 'limboff');
    const other = handOf(S);
    if (other) G.pulse(other, 1, 300);
    hunt.say('IT GREW ON', 'THE ARM IS YOURS NOW. MOSTLY', 3, '#80ff90');
  }
  // the arm is on: nr's, here and on everyone else's screen
  function put(nr, S, color, hunt) {
    hunt.regrow(nr, S);
    const me = nr === hunt.myNr(), A = me ? G.playerApe?.sides[S].upper.bone : G.NET.remote?.(nr)?.ape?.bones[`upperarm_${S}`];
    if (me) set(S, color);
    if (!A) return;
    A.getWorldPosition(_s);
    G.playSound('snap', _s, 0.8, 0.8); G.playSound('squish', _s, 1, 0.8);
    G.emitBlood(_s, _up, 14, 1.6, 0.8);
  }
  function onMessage(d, from, hunt) {
    const b = G.bodies.find((x) => x.ape?.id === d.id && x.pieces?.some((p) => p.name === d.n));
    if (b && !b.pieces.some((p) => /^(torso|head)/.test(p.name))) gone(b);
    put(d.v, d.S === 'L' ? 'L' : 'R', d.c | 0, hunt);
  }

  // it has a will of its own: the fingers clench by themselves, and you feel it
  function stepTwitch(dt) {
    for (const S of ['L', 'R']) {
      if (mine[S] == null) continue;
      const T = twitch[S];
      if (T.t > 0) { T.t -= dt; continue; }
      if ((T.next -= dt) > 0) continue;
      T.t = TWITCH.time; T.next = TWITCH.every[0] + Math.random() * (TWITCH.every[1] - TWITCH.every[0]);
      const h = handOf(S);
      if (h) G.pulse(h, 0.35, 160);
    }
  }
  const GRIP = { index: 0, big: 0, thumb: 0 };
  function grip(h) {   // the finger curls of a hand in a spasm, or null
    const S = h.source && (h.handedness === 'left' ? 'L' : 'R'), T = twitch[S];
    if (!T || mine[S] == null || T.t <= 0 || h.held || h.anchor) return null;
    const k = T.t * 34;
    GRIP.index = 0.5 + 0.5 * Math.sin(k); GRIP.big = 0.5 + 0.5 * Math.sin(k + 1.4); GRIP.thumb = 0.5 + 0.4 * Math.sin(k * 0.8 + 3);
    return GRIP;
  }
  return { step, onMessage, set, clear, grip, mine, armIn, get code() { return mine.L == null && mine.R == null ? null : [mine.L ?? -1, mine.R ?? -1]; } };
}
