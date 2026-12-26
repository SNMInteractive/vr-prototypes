// The loading screen (Shady, Dec 26: "while its loading your headset renders everything so once loading is finished map
// appears, make it say beta version loading and add a warning for any copyright"). On the page it is #loading in
// index.html, there from the first moment. In the headset it is two signs in a dark room, drawn over everything, with
// a scene and a camera of their own, so it works before the game is there and whatever happens to the map behind it.
import * as THREE from 'three';
import { makeSign, TYPED } from './handmade.js';

const FAR = 1.7;            // m, how far away the signs hang
const FADE = 0.35;          // s, the map showing through at the end
const FIRST = 3.5, NEXT = 0.8;   // s, how long you see it at least in the headset: the first time (there is a warning to read), and when you change maps

export const WARNING = [
  { text: '© 2026 SNM INTERACTIVE', size: 48, color: '#8e1b12' },
  { text: 'ALL RIGHTS RESERVED', size: 34 },
  { text: 'Do not copy, rip, re-upload or sell this game', size: 31, font: TYPED },
  { text: 'or anything in it: code, models, art, sounds, maps.', size: 31, font: TYPED },
  { text: "Other people's work in it stays theirs, see Credits.", size: 25, font: TYPED },
];

export function createLoading(renderer, { off = false } = {}) {
  const page = document.getElementById('loading'), bar = page?.querySelector('i');
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(75, 1, 0.03, 60), room = new THREE.Group(), mats = [];
  let jobs = off ? 0 : 1, goal = 0.3, shown = 0.1, fade = 0, seen = 0, least = FIRST, greeted = false, placed = false, wasXR = false, waiting = [];
  // (depthTest off: what is behind it was drawn just before, much of it nearer than the signs)
  const over = (mesh, order) => { mesh.renderOrder = order; mesh.frustumCulled = false; const m = mesh.material; m.depthTest = m.depthWrite = false; m.transparent = true; m.fog = false; mats.push(m); return mesh; };
  const dark = over(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 8), new THREE.MeshBasicMaterial({ color: 0x07080a, side: THREE.BackSide })), 0);
  scene.add(dark, room);
  let strip = null;
  function build() {   // (made the first time a headset needs it)
    const top = over(makeSign([{ text: 'BETA VERSION', size: 92 }, { text: 'LOADING', size: 58, color: '#d99a2b' }], 1.5, 0.56, { px: 340 }), 1);
    const warning = over(makeSign(WARNING, 1.7, 0.62, { style: 'card', px: 340, tilt: 0.4 }), 1);
    const groove = over(new THREE.Mesh(new THREE.PlaneGeometry(1.44, 0.07), new THREE.MeshBasicMaterial({ color: 0x2a2018 })), 1);
    strip = over(new THREE.Mesh(new THREE.PlaneGeometry(1.41, 0.045).translate(0.705, 0, 0), new THREE.MeshBasicMaterial({ color: 0xb3261c })), 2);
    top.position.y = 0.36; groove.position.y = 0; strip.position.set(-0.705, 0, 0.002); warning.position.y = -0.4;
    room.add(top, groove, strip, warning);
  }
  const dir = new THREE.Vector3();
  function follow(dt) {   // in front of you; it only comes along when you really turn away or move, so it stands still in the room
    cam.getWorldDirection(dir);
    const yaw = Math.atan2(-dir.x, -dir.z), turn = Math.atan2(Math.sin(yaw - room.rotation.y), Math.cos(yaw - room.rotation.y)), at = cam.position;
    const away = Math.hypot(room.userData.x - at.x, room.userData.y - at.y, room.userData.z - at.z);
    if (!placed || away > 0.6) { room.rotation.y = placed ? room.rotation.y : yaw; room.userData = { x: at.x, y: at.y, z: at.z }; placed = true; } else if (Math.abs(turn) > 0.6) room.userData.turning = true;
    if (Math.abs(turn) < 0.05) room.userData.turning = false;
    if (room.userData.turning) room.rotation.y += turn * Math.min(1, dt * 3);
    const u = room.userData, a = room.rotation.y;
    room.position.set(u.x - Math.sin(a) * FAR, u.y - 0.05, u.z - Math.cos(a) * FAR);
  }
  const L = {
    get on() { return jobs > 0; },
    get busy() { return jobs > 0 || fade > 0; },
    get shown() { return shown; },
    // it is this far (0..1); the bar creeps there. Gives the headset a moment to draw: what comes next may take a second
    at(to) { goal = Math.max(goal, to); return off ? undefined : new Promise((go) => setTimeout(go, 25)); },
    // work() done behind it: it is there before the work starts, and goes when all the work is done
    async behind(work, how = NEXT) {
      if (off) return work();
      if (!jobs++) { goal = 0.35; shown = 0; seen = 0; least = how; placed = false; fade = 0; page?.classList.remove('gone'); if (renderer.xr.isPresenting) await L.frames(2); else await L.at(0); }
      try { return await work(); } finally { await L.done(); }
    },
    // the first job is the game itself: done when index.html says so
    async done() {
      if (off) return;
      if (jobs === 1) {
        goal = 1;
        await L.enough();
        if (jobs === 1) { fade = FADE; page?.classList.add('gone'); document.getElementById('stuck')?.remove(); }   // (or somebody has started something in the meantime)
      }
      jobs--;
    },
    async enough(but = 0) { while (renderer.xr.isPresenting && seen < least - but) await L.frames(1); },   // you have seen it long enough (but s before that)
    frames(n) { return new Promise((go) => waiting.push({ n, go })); },
    greet() { if (off || greeted || jobs) { greeted = true; return null; } greeted = true; return FIRST; },   // the first time you come in: s to show it for
    // draws it over the picture there is (over), or alone
    draw(dt, overPicture = false) {
      const xr = renderer.xr.isPresenting;
      if (xr !== wasXR) { wasXR = xr; placed = false; if (xr) { seen = 0; greeted = true; } }
      shown += (goal - shown) * Math.min(1, dt * (goal >= 1 ? 6 : 1.2));
      if (bar) bar.style.transform = `scaleX(${shown.toFixed(3)})`;
      if (jobs === 0) fade = Math.max(0, fade - dt);
      if (xr) {
        if (!strip) build();
        if (jobs) seen += dt;
        strip.scale.x = Math.max(0.01, shown);
        const see = jobs ? 1 : fade / FADE;
        for (const m of mats) m.opacity = see;
        follow(dt);
        const auto = renderer.autoClear;
        renderer.autoClear = !overPicture;
        try { renderer.render(scene, cam); } finally { renderer.autoClear = auto; }
      }
      const now = waiting; waiting = [];
      for (const w of now) if (--w.n > 0) waiting.push(w); else w.go();
    },
  };
  if (off) page?.remove();
  return L;
}

// Everything you could see on this map drawn once, wherever you look: some of it with every picture, so the headset's
// view keeps up with your head. After that all shapes and pictures are on the graphics chip and nothing is new to it.
const drawn = new WeakSet();
export function pieces(scene, hidden, at = 90000) {   // hidden: groups that aren't shown now but will be (a mode's other maps)
  const out = [];
  let n = 0;
  const take = (root, group) => root.traverseVisible((o) => {
    if (!(o.isMesh || o.isPoints || o.isLine) || !o.frustumCulled || o.material?.name === 'Mirror' || drawn.has(o)) return;
    drawn.add(o);
    const size = (o.geometry.index ?? o.geometry.attributes.position)?.count ?? 0;
    if (!out.length || n > at || out[out.length - 1].list.length >= 40 || out[out.length - 1].group !== group) { out.push({ group, list: [] }); n = 0; }
    out[out.length - 1].list.push(o); n += size;
  });
  take(scene, null);
  for (const g of hidden) if (!g.visible) { g.visible = true; try { take(g, g); } finally { g.visible = false; } }
  return out;
}
export function drawPiece({ group, list }, draw) {
  if (group) group.visible = true;
  for (const o of list) o.frustumCulled = false;
  try { draw(); } finally { for (const o of list) o.frustumCulled = true; if (group) group.visible = false; }
}
