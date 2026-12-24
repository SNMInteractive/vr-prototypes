// The lobby's boombox: Shady's model (made with Tripo, tools/boombox/shrink_boombox.py) and Shady's music.
// LoFi Hippo is the main track and plays first; the boombox goes round its tracks on its own.
//   - Three buttons on its top, pressed with a finger (or slapped with a hand), or clicked on the desktop page:
//     PAUSE, PLAY (go on from where it stopped) and NEXT (the next track, from its start).
//   - The music comes out of the boombox and gets quieter the further you are from it (a positional sound).
//   - Its collider is a few boxes that follow its shape: the body, the handle on top.
//   - Online, the buttons are shared: a press reaches everyone in the lobby room, and someone who joins
//     takes the track and where it is from the room's master (net.js sends it with the room state).
// The music runs on the audio clock while you are elsewhere, so it has moved on when you come back.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const RADIO_TRACKS = [
  { name: 'LOFI HIPPO', url: 'assets/radio/lofi-hippo.mp3' },   // Shady: "the lofi hippo one is the main one"
  { name: 'TRACK 2', url: 'assets/radio/track-2.mp3' },
];
const SCALE = 1.1;                 // the model is 1 m wide: 1.1 m on the floor, its top (0.59 m) at the ape's chest
const TOP = 0.535;                 // model units: the top of its case
const CAP = { w: 0.085, d: 0.09, h: 0.03, z: 0.1, pitch: 0.105 };   // the three buttons (model units)
const PRESS_TIP = 0.012, PRESS_PALM = 0.085, RELEASE = 0.035;      // m above a cap's top: a finger / a palm presses

function iconTexture(kind) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#e8dcc0'; x.fillRect(0, 0, 128, 128);
  x.strokeStyle = '#8a7a5a'; x.lineWidth = 8; x.strokeRect(4, 4, 120, 120);
  x.fillStyle = '#2a1c12';
  if (kind === 'pause') { x.fillRect(34, 30, 22, 68); x.fillRect(72, 30, 22, 68); }
  else if (kind === 'play') { x.beginPath(); x.moveTo(38, 28); x.lineTo(98, 64); x.lineTo(38, 100); x.fill(); }
  else { x.beginPath(); x.moveTo(20, 32); x.lineTo(60, 64); x.lineTo(20, 96); x.fill(); x.beginPath(); x.moveTo(58, 32); x.lineTo(98, 64); x.lineTo(58, 96); x.fill(); x.fillRect(98, 32, 12, 64); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// opts: { parent, colliders, pos (on the floor), yaw (its front faces this way: 0 = +z), sign (a canvas sign mesh to write on, optional) }
export function buildBoombox(G, opts) {
  const group = new THREE.Group();
  group.position.copy(opts.pos);
  group.rotation.y = opts.yaw ?? 0;
  group.scale.setScalar(SCALE);
  opts.parent.add(group);
  const body = new THREE.Group();   // what bounces to the music (the model and its buttons)
  group.add(body);

  // ---- colliders: boxes round the case and the handle (model units, turned and scaled into the world) ----
  group.updateMatrixWorld(true);
  const toWorld = (x0, y0, z0, x1, y1, z1) => {
    const b = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)).applyMatrix4(group.matrixWorld);
    opts.colliders.push({ min: b.min, max: b.max });
  };
  toWorld(-0.49, 0, -0.15, 0.49, TOP, 0.19);            // the case (its little feet included)
  toWorld(-0.39, TOP, -0.035, 0.37, 0.7, 0.035);         // the carry handle
  for (const kx of [-0.25, 0.22]) toWorld(kx - 0.05, TOP, 0.03, kx + 0.05, 0.6, 0.15);   // the two knobs

  // ---- the model (loads after the lobby is up) ----
  new GLTFLoader().loadAsync('assets/boombox.glb').then((gltf) => {
    const src = gltf.scene.getObjectByName('Boombox') || gltf.scene.children[0];
    const m = src.material;
    // flat Lambert shading like the rest of the lobby, with Shady's colour map and its normal map
    const mesh = new THREE.Mesh(src.geometry, new THREE.MeshLambertMaterial({ map: m.map, normalMap: m.normalMap }));
    body.add(mesh);
  }).catch((e) => console.warn('boombox model failed to load', e));

  // ---- the buttons: chunky caps over the model's own little ones, an icon on each ----
  const capGeo = new THREE.BoxGeometry(CAP.w, CAP.h, CAP.d);
  const side = new THREE.MeshLambertMaterial({ color: 0xb8aa88 });
  const buttons = ['pause', 'play', 'next'].map((kind, i) => {
    const top = new THREE.MeshLambertMaterial({ map: iconTexture(kind) });
    const cap = new THREE.Mesh(capGeo, [side, side, top, side, side, side]);
    const x = (i - 1) * CAP.pitch;
    cap.position.set(x, TOP + CAP.h / 2 - 0.004, CAP.z);
    body.add(cap);
    return { kind, cap, x, down: 0, cool: 0 };
  });

  // ---- sound ----
  const listener = G.listener, ctx = listener.context;
  const audio = new THREE.PositionalAudio(listener);
  audio.setRefDistance(1.6);
  audio.setDistanceModel('exponential');
  audio.setRolloffFactor(1.35);   // full next to it, about a third across the lobby, faint down the hall
  audio.setVolume(0.75);
  audio.position.set(0, 0.3, 0.2);   // its front, between the speakers
  body.add(audio);
  // a tap before the distance fade (the panner) for the level: the boombox bounces the same wherever you are
  const tap = ctx.createGain(), analyser = ctx.createAnalyser();
  analyser.fftSize = 64;
  tap.connect(analyser);
  audio.setFilter(tap);
  const levels = new Uint8Array(analyser.frequencyBinCount);

  const buffers = [], loading = [];
  function load(i) {
    loading[i] ??= new THREE.AudioLoader().loadAsync(RADIO_TRACKS[i].url).then((b) => { buffers[i] = b; return b; })
      .catch((e) => { console.warn('radio track failed to load', RADIO_TRACKS[i].url, e); setTimeout(() => { loading[i] = null; if (active && state.track === i) load(i)?.then((b) => b && sync()); }, 8000); });   // (again in a while, not at once: that would never stop)
    return loading[i];
  }

  // where the music is: track, playing or not, and its place in the track (pos seconds at audio time `at`)
  const state = { track: 0, playing: true, pos: 0, at: 0 };
  let active = false, startedAt = -1;
  const now = () => ctx.currentTime;
  const position = () => state.pos + (state.playing ? Math.max(0, now() - state.at) : 0);
  function set(track, playing, pos) {
    state.track = ((track % RADIO_TRACKS.length) + RADIO_TRACKS.length) % RADIO_TRACKS.length;
    state.playing = playing;
    state.pos = Math.max(0, pos);
    state.at = now();
    drawSign();
    sync();
  }
  // makes the speaker match the state (starts, moves or stops the sound)
  function sync() {
    if (audio.isPlaying) audio.stop();
    startedAt = -1;
    if (!active || !state.playing || ctx.state !== 'running') return;
    const buf = buffers[state.track];
    if (!buf) { load(state.track)?.then((b) => b && sync()); return; }
    // past the end (it ran on while nobody listened): on to the next tracks
    let guard = 0;
    while (position() >= buffers[state.track]?.duration - 0.05 && guard++ < 16) {
      const left = position() - buffers[state.track].duration;
      state.track = (state.track + 1) % RADIO_TRACKS.length; state.pos = Math.max(0, left); state.at = now();
      if (!buffers[state.track]) { drawSign(); load(state.track)?.then((b) => b && sync()); return; }
    }
    drawSign();
    audio.setBuffer(buffers[state.track]);
    audio.offset = position();
    audio.play();
    startedAt = now();
    load((state.track + 1) % RADIO_TRACKS.length);   // have the next one ready
  }
  audio.onEnded = function () {   // the track ran out: the next one, from its start (every player does this on their own)
    this.isPlaying = false;
    this._progress = 0;
    if (state.playing) set(state.track + 1, true, 0);
  };

  // ---- the sign on the wall: what is playing ----
  function drawSign() {
    if (!opts.sign) return;
    const c = opts.sign.material.map.image, x = c.getContext('2d'), w = c.width, h = c.height;
    x.fillStyle = '#1a120c'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#d8843a'; x.lineWidth = 8; x.strokeRect(6, 6, w - 12, h - 12);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    const line = (text, size, y, color) => {
      x.font = `bold ${size}px monospace`;
      const fit = (w * 0.9) / Math.max(1, x.measureText(text).width);
      if (fit < 1) x.font = `bold ${Math.floor(size * fit)}px monospace`;
      x.fillStyle = color; x.fillText(text, w / 2, y);
    };
    line(state.playing ? 'NOW PLAYING' : 'PAUSED', Math.round(h * 0.25), h * 0.3, '#d8843a');
    line(`${state.playing ? '▶' : 'II'} ${RADIO_TRACKS[state.track].name}`, Math.round(h * 0.36), h * 0.66, '#f2e2b0');
    opts.sign.material.map.needsUpdate = true;
  }
  drawSign();

  // ---- the buttons do ----
  const _p = new THREE.Vector3();
  function press(b, hand, fromNet = false) {
    if (b.cool > 0) return;
    b.cool = 0.35;
    b.down = 0.2;
    G.playSound('click', b.cap.getWorldPosition(_p), 0.9, 0.7);
    if (hand) G.pulse(hand, 0.5, 40);
    if (fromNet) return;
    if (b.kind === 'pause') { if (state.playing) set(state.track, false, position()); }
    else if (b.kind === 'play') { if (!state.playing) set(state.track, true, state.pos); }
    else set(state.track + 1, true, 0);
    G.NET?.sendGame?.({ radio: netState() });
  }
  // [track, playing (0/1), place in the track (ms)]
  function netState() { return [state.track, state.playing ? 1 : 0, Math.round(position() * 1000)]; }
  function onNet(r) {
    if (!Array.isArray(r)) return;
    set(r[0] | 0, !!r[1], (r[2] || 0) / 1000);
  }

  // fingers and hands on the caps (VR)
  const touching = new Map();   // hand -> button it is pressing
  const _l = new THREE.Vector3(), _c = new THREE.Vector3();
  function stepHands() {
    for (const h of G.hands) {
      let hit = null;
      if (h.source) {
        const tip = h.pointing && G.indexTip(h, _l);   // (the tip of the finger you see)
        if (!tip) _l.copy(h.pos);
        const prev = touching.get(h);
        let best = Infinity;
        for (const b of buttons) {
          b.cap.getWorldPosition(_c);
          const capTop = _c.y + (CAP.h / 2) * SCALE;
          const over = (tip ? PRESS_TIP : PRESS_PALM) + (prev === b ? RELEASE : 0);
          const loc = b.cap.worldToLocal(_p.copy(_l));
          const m = tip ? 0.01 : 0.025;   // a palm is wide: a little more room round the cap
          // (a palm over the gap between two caps takes the nearer one)
          if (Math.abs(loc.x) < CAP.w / 2 + m / SCALE && Math.abs(loc.z) < CAP.d / 2 + m / SCALE && _l.y < capTop + over && _l.y > capTop - 0.08 && Math.abs(loc.x) < best) { hit = b; best = Math.abs(loc.x); }
        }
      }
      const prev = touching.get(h);
      if (hit !== prev) {
        if (hit) { press(hit, h); touching.set(h, hit); } else touching.delete(h);
      }
    }
  }
  // desktop page: click a cap
  const ray = new THREE.Raycaster();
  const shown = () => { for (let o = group; o; o = o.parent) if (!o.visible) return false; return true; };
  G.renderer.domElement.addEventListener('click', (e) => {
    if (G.renderer.xr.isPresenting || !shown()) return;
    ray.setFromCamera(new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1), G.camera);
    const hit = ray.intersectObjects(buttons.map((b) => b.cap))[0];
    const b = hit && buttons.find((q) => q.cap === hit.object);
    if (b) press(b, null);
  });

  let bounce = 0, avg = 0;
  function step(dt) {
    // the sound can only start once the page may play audio (in VR, or after a click on the desktop page)
    if (active && state.playing && !audio.isPlaying && ctx.state === 'running' && buffers[state.track] && startedAt < 0) sync();
    for (const b of buttons) {
      b.cool -= dt;
      b.down = Math.max(0, b.down - dt);
      b.cap.position.y = TOP + CAP.h / 2 - 0.004 - (b.down > 0 ? 0.018 : 0);
    }
    if (G.renderer.xr.isPresenting) stepHands();
    // a little bounce to the beat
    let lvl = 0;
    if (audio.isPlaying) { analyser.getByteFrequencyData(levels); lvl = (levels[1] + levels[2] + levels[3]) / (3 * 255); }
    avg += (lvl - avg) * Math.min(1, dt * 1.5);   // the song's usual level: the bounce is the beat above it
    const kick = Math.min(1, Math.max(0, (lvl - avg * 0.92) * 5));
    bounce += (kick - bounce) * Math.min(1, dt * (kick > bounce ? 30 : 10));
    body.scale.set(1 + bounce * 0.01, 1 + bounce * 0.035, 1 + bounce * 0.01);
  }
  function setActive(on) {
    if (on === active) return;
    active = on;
    if (on) { load(state.track); sync(); }
    else { if (audio.isPlaying) audio.stop(); startedAt = -1; }
  }

  return { group, step, setActive, press: (i) => press(buttons[i], null), stepHands, buttons, netState, onNet, state, get playing() { return audio.isPlaying; }, position, audio };
}
