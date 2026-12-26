// The room terminal next to spawn: a chunky teal computer on a wooden crate, with an amber screen and a
// big tilted keypad. Poke the keys with a straight index finger (trigger released), either hand:
// digits type a room code (up to 6), JOIN goes to that room, PUB back to the public room, DEL / CLR
// edit the code, MIC mutes or unmutes your voice. On the desktop page you can click the keys.
import * as THREE from 'three';
import { PAINT, SCREEN } from '../look/handmade.js';
import { TEX } from '../look/textures.js';
import { mergeStill } from '../look/speed.js';

const POS = new THREE.Vector3(-1.75, 0, 2.15);   // the playground's: on the floor, left of spawn (the mirror is on the right)
const MAX_CODE = 6;
const KEYS = [
  ['1', 0, 0], ['2', 1, 0], ['3', 2, 0], ['DEL', 3, 0],
  ['4', 0, 1], ['5', 1, 1], ['6', 2, 1], ['CLR', 3, 1],
  ['7', 0, 2], ['8', 1, 2], ['9', 2, 2], ['MIC', 3, 2],
  ['PUB', 0, 3], ['0', 1, 3], ['JOIN', 2, 3, 2],
].map(([label, c, r, w = 1]) => ({ label, c, r, w, down: false, flash: 0 }));
const PAD_W = 0.34, PAD_H = 0.28;                 // m, keypad face
const COLS = 4, ROWS = 4, MARGIN = 0.018, GAP = 0.01;
const KEY_W = (PAD_W - 2 * MARGIN - (COLS - 1) * GAP) / COLS, KEY_H = (PAD_H - 2 * MARGIN - (ROWS - 1) * GAP) / ROWS;
const keyRect = (k) => {   // pad-local, centre origin, +y up (row 0 at the top)
  const x0 = -PAD_W / 2 + MARGIN + k.c * (KEY_W + GAP), y1 = PAD_H / 2 - MARGIN - k.r * (KEY_H + GAP);
  return { x0, x1: x0 + k.w * KEY_W + (k.w - 1) * GAP, y0: y1 - KEY_H, y1 };
};
const PRESS_Z = 0.018, RELEASE_Z = 0.035;         // m, fingertip point (~1.2 cm inside the skin) above the keys that presses / lets go

function canvasTex(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { c, ctx: c.getContext('2d'), tex };
}

// at: where it stands on which map ({ parent, colliders, pos, yaw }); by default the playground's, left of spawn.
// The lobby has one too (net.js makes both).
export function createTerminal(G, net, actions, at = {}) {
  const root = new THREE.Group();
  root.position.copy(at.pos ?? POS);
  root.rotation.y = at.yaw ?? Math.PI / 2;   // its front (+z) faces +x, toward spawn
  (at.parent ?? G.world ?? G.scene).add(root);   // part of its map (hidden with it)
  const colliderList = at.colliders ?? G.colliders;
  const lam = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
  const box = (sx, sy, sz, mat, x, y, z, parent = root) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  // crate desk: planks with dark gaps, corner posts
  const wood = lam(0xb08a68, TEX.planks()), woodDark = lam(0x5e4a3c, TEX.planks());
  box(0.9, 0.42, 0.56, woodDark, 0, 0.21, 0);
  for (let i = 0; i < 4; i++) box(0.88, 0.085, 0.565, wood, 0, 0.055 + i * 0.1, 0);
  for (const x of [-0.43, 0.43]) for (const z of [-0.27, 0.27]) box(0.05, 0.43, 0.05, woodDark, x, 0.215, z);
  box(0.94, 0.03, 0.6, wood, 0, 0.435, 0);   // top

  // computer: teal shell with rounded-ish chunky bezel, amber screen, a little antenna with a status light
  const shell = lam(0x2f8f82), shellDark = lam(0x1f5f58);
  const monY = 0.45 + 0.1 + 0.2, monZ = -0.14;
  box(0.52, 0.4, 0.36, shell, 0, monY, monZ);
  box(0.4, 0.3, 0.12, shellDark, 0, monY, monZ - 0.22);   // tube back
  box(0.3, 0.1, 0.26, shellDark, 0, 0.5, monZ);           // riser
  const screen = canvasTex(512, 384);
  const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.315), new THREE.MeshBasicMaterial({ map: screen.tex }));
  screenMesh.position.set(0, monY + 0.01, monZ + 0.181);
  root.add(screenMesh);
  for (const [sx, sy, x, y] of [[0.5, 0.035, 0, 0.185], [0.5, 0.05, 0, -0.18], [0.035, 0.4, -0.245, 0], [0.035, 0.4, 0.245, 0]]) {
    box(sx, sy, 0.02, shell, x, monY + y, monZ + 0.185);   // bezel lip
  }
  const lightMat = new THREE.MeshBasicMaterial({ color: 0x552200 });
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 6), shellDark);
  antenna.position.set(0.17, monY + 0.27, monZ - 0.05);
  antenna.rotation.z = -0.35;
  root.add(antenna);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 8), lightMat);
  bulb.position.set(0.197, monY + 0.345, monZ - 0.05);
  root.add(bulb);

  // keypad: a tilted slab on the front of the desk
  const pad = new THREE.Group();
  pad.position.set(0, 0.56, 0.23);
  pad.rotation.x = -1.1;   // lies back about 27 degrees from flat, facing you
  root.add(pad);
  box(PAD_W + 0.03, PAD_H + 0.03, 0.05, shellDark, 0, 0, -0.026, pad);
  const keys = canvasTex(512, Math.round(512 * PAD_H / PAD_W));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(PAD_W, PAD_H), new THREE.MeshBasicMaterial({ map: keys.tex }));
  pad.add(face);
  box(PAD_W, 0.06, 0.2, shellDark, 0, 0.475, 0.2);   // support under the pad

  // you can push off and climb on it like everything else
  root.updateMatrixWorld(true);
  const addCollider = (obj) => {
    const b = new THREE.Box3().setFromObject(obj);
    colliderList.push({ min: b.min.clone(), max: b.max.clone() });
  };
  addCollider(root.children[0]);
  const monitorBox = root.children.find((o) => o.isMesh && o.geometry.parameters?.width === 0.52);
  if (monitorBox) addCollider(monitorBox);
  const still = new THREE.Group();   // the desk and the shell: one mesh for each colour
  still.add(...root.children.filter((o) => o.isMesh && o.material.isMeshLambertMaterial));
  root.add(still); mergeStill(still);

  // ---------- drawing ----------
  let code = '', dirty = true, blink = 0, notice = '', noticeT = 0;
  function drawKeys() {
    const { ctx: c, c: cv } = keys, sx = cv.width / PAD_W, sy = cv.height / PAD_H;
    c.fillStyle = '#16302d'; c.fillRect(0, 0, cv.width, cv.height);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const k of KEYS) {
      const r = keyRect(k);
      const x = (r.x0 + PAD_W / 2) * sx, y = (PAD_H / 2 - r.y1) * sy, w = (r.x1 - r.x0) * sx, h = (r.y1 - r.y0) * sy;
      const lit = k.down || k.flash > 0;
      const special = isNaN(Number(k.label));
      c.fillStyle = lit ? '#ffa531' : k.label === 'JOIN' ? '#3f8f4a' : k.label === 'MIC' && net.voice?.muted ? '#8a2a2a' : special ? '#2c5a55' : '#e8e0c8';
      c.beginPath(); c.roundRect(x, y, w, h, 14); c.fill();
      c.fillStyle = lit ? 'rgba(0,0,0,0.25)' : 'rgba(0,0,0,0.18)';
      c.beginPath(); c.roundRect(x, y + h - 10, w, 10, [0, 0, 14, 14]); c.fill();
      c.fillStyle = lit ? '#000' : special ? '#fff' : '#1c1c1c';
      c.font = `${special ? 32 : 54}px ${PAINT}`;
      c.fillText(k.label === 'MIC' && net.voice?.muted ? 'MUTED' : k.label, x + w / 2, y + h / 2 - 2);
    }
    keys.tex.needsUpdate = true;
  }
  function drawScreen() {
    const { ctx: c } = screen;
    c.fillStyle = '#140c02'; c.fillRect(0, 0, 512, 384);
    for (let y = 0; y < 384; y += 4) { c.fillStyle = 'rgba(255,160,40,0.035)'; c.fillRect(0, y, 512, 2); }   // scanlines
    const amber = '#ffb340', dim = '#a8701e';
    c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.fillStyle = amber; c.font = `54px ${SCREEN}`;
    c.fillText('APE NET', 24, 52);
    c.font = `30px ${SCREEN}`; c.fillStyle = dim;
    c.fillText(`REGION ${net.region.toUpperCase()}`, 330, 50);
    c.fillStyle = amber; c.font = `35px ${SCREEN}`;
    const status = net.joined ? 'ONLINE' : net.status;
    c.fillText(`STATUS  ${status}`, 24, 100);
    c.fillText(`ROOM    ${net.joined ? net.room : '-'}`, 24, 136);
    c.fillText(`APES    ${net.joined ? `${net.players} / ${net.max}` : '-'}`, 24, 172);
    const v = net.voice;
    c.fillText(`VOICE   ${!v?.supported ? 'NOT SUPPORTED' : v.muted ? 'MIC MUTED' : G.voice.stream ? 'MIC ON' : 'MIC OFF (ENTER VR)'}`, 24, 208);
    c.fillStyle = '#ffd890'; c.font = `54px ${SCREEN}`;
    const cursor = blink % 1 < 0.5 ? '_' : ' ';
    c.fillText(`CODE> ${code}${code.length < MAX_CODE ? cursor : ''}`, 24, 268);
    c.font = `24px ${SCREEN}`; c.fillStyle = notice ? '#ff7a4a' : dim;
    const msg = notice || net.error || 'TYPE A CODE, THEN JOIN';
    c.fillText(msg.slice(0, 36), 24, 316);
    c.fillStyle = dim;
    c.fillText('PUB = PUBLIC ROOM. SAME CODE, SAME ROOM', 24, 350);
    screen.tex.needsUpdate = true;
    lightMat.color.setHex(net.joined ? (blink % 1 < 0.5 ? 0x40ff60 : 0x20a030) : net.status === 'OFFLINE' ? 0xff3020 : 0xffa020);
  }
  function say(text) { notice = text; noticeT = 2.5; dirty = true; }

  function press(k) {
    k.flash = 0.15;
    dirty = true;
    const d = k.label;
    if (/^\d$/.test(d)) { if (code.length < MAX_CODE) code += d; }
    else if (d === 'DEL') code = code.slice(0, -1);
    else if (d === 'CLR') code = '';
    else if (d === 'MIC') actions.toggleMic();
    else if (d === 'PUB') { actions.joinPublic(); say('GOING TO THE PUBLIC ROOM'); }
    else if (d === 'JOIN') {
      if (!code) say('TYPE A CODE FIRST');
      else if (net.joined && net.code === code) say(`ALREADY IN ROOM ${code}`);
      else { actions.join(code); say(`JOINING ROOM ${code}...`); }
    }
    G.playSound('click', pad.getWorldPosition(_tip), 0.8, 0.8);
  }

  // ---------- fingertips ----------
  const _tip = new THREE.Vector3(), _loc = new THREE.Vector3();
  const touching = new Map();   // hand -> key it is pressing
  function stepFingers() {
    face.updateMatrixWorld();
    for (const h of G.hands) {
      let hit = null;
      // the tip of the finger you see (G.indexTip; Shady, Dec 14: "you have to put your finger deep in for it
      // to click, make it click at the touch of the tip"): a key goes down as the finger's skin reaches it
      const got = h.source && h.pointing && (G.indexTip ? G.indexTip(h, _tip) : h.apeHand?.index?.tip?.getWorldPosition(_tip));
      if (got) {
        face.worldToLocal(_loc.copy(_tip));
        const prev = touching.get(h);
        const limit = prev ? RELEASE_Z : PRESS_Z;
        if (_loc.z < limit && _loc.z > -0.08) {
          for (const k of KEYS) {
            const r = keyRect(k);
            if (_loc.x >= r.x0 && _loc.x <= r.x1 && _loc.y >= r.y0 && _loc.y <= r.y1) { hit = k; break; }
          }
        }
      }
      const prev = touching.get(h);
      if (hit !== prev) {
        if (prev) { prev.down = false; dirty = true; }
        if (hit) { hit.down = true; press(hit); G.pulse(h, 0.35, 25); touching.set(h, hit); }
        else touching.delete(h);
      }
    }
  }

  // desktop: click a key
  const ray = new THREE.Raycaster();
  const shown = () => { for (let o = root; o; o = o.parent) if (!o.visible) return false; return true; };
  G.renderer.domElement.addEventListener('click', (e) => {
    if (G.renderer.xr.isPresenting || !shown()) return;
    const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, G.camera);
    const hit = ray.intersectObject(face)[0];
    if (!hit) return;
    const p = face.worldToLocal(hit.point.clone());
    const k = KEYS.find((q) => { const r = keyRect(q); return p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1; });
    if (k) press(k);
  });

  let timer = 0;
  function step(dt) {
    if (!shown()) return;   // its map is hidden
    blink += dt;
    timer += dt;
    if (noticeT > 0) { noticeT -= dt; if (noticeT <= 0) { notice = ''; dirty = true; } }
    for (const k of KEYS) if (k.flash > 0) { k.flash -= dt; if (k.flash <= 0) dirty = true; }
    if (G.renderer.xr.isPresenting) stepFingers();
    if (dirty || timer > 0.5) {
      timer = 0;
      drawScreen();
      if (dirty) drawKeys();
      dirty = false;
    }
  }
  drawKeys();
  drawScreen();
  return {
    step, dirty: () => { dirty = true; }, root, face, keys: KEYS,
    press: (label) => { const k = KEYS.find((q) => q.label === label); if (k) press(k); },
    get code() { return code; },
  };
}
