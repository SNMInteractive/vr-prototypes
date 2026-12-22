// The Arena's own lobby: the fighters' hall under the pit. You come in from the lobby's mode room; the big
// board on the north wall is where everyone votes for one of the two maps (put a hand on its picture), the
// rack and the straw dummies on the east side let you try the weapons, the board on the west wall lists who
// is here and how the last match went, and the computer under it joins a room by code.
// +z is south, -z north; you spawn facing north, looking at the vote board.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createBuilder, seeded, tiled, canvas, lam, FACE, speckle, scatterBones, splat, clothGeo } from './build.js';

const R = { x0: -9, x1: 9, z0: -7, z1: 7, h: 4.6 }, T = 0.5;
const PANEL = { w: 2.1, h: 1.18, y: 1.06, x: 1.3 };   // a map's picture on the vote board (its middle)

export function buildArenaLobby(parent, maps) {
  const B = createBuilder(parent, 'ArenaLobby');
  const { group, put, box, box2, collide, round, shade, sign, place } = B;
  const rnd = seeded(4021);
  const TEX = {
    wall: tiled(256, (x, n) => {   // rough sandstone blocks, three rows to a repeat
      x.fillStyle = '#3a2a1e'; x.fillRect(0, 0, n, n);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
        const w = n / 2, bx = c * w - (r % 2) * w / 2, v = rnd() * 22;
        x.fillStyle = `rgb(${118 + v},${88 + v},${62 + v * 0.7})`;
        x.beginPath(); x.roundRect(bx + 2, r * 64 + 2, w - 4, 60, 7); x.fill();
        x.fillStyle = 'rgba(255,220,170,0.10)'; x.fillRect(bx + 6, r * 64 + 4, w - 12, 4);
        x.fillStyle = 'rgba(30,15,5,0.22)'; x.fillRect(bx + 6, r * 64 + 54, w - 12, 5);
      }
      speckle(x, n, rnd, [['#2a1a10', 90, 1, 4, 0.25], ['#caa880', 60, 1, 3, 0.2]]);
    }),
    floor: tiled(256, (x, n) => {   // worn flagstones under trodden sand
      x.fillStyle = '#4a3826'; x.fillRect(0, 0, n, n);
      for (const [a, b, w, h] of [[0, 0, 128, 96], [128, 0, 128, 64], [0, 96, 80, 96], [80, 96, 100, 96], [128, 64, 128, 32], [180, 96, 76, 160], [0, 192, 180, 64]]) {
        const v = rnd() * 16; x.fillStyle = `rgb(${104 + v},${82 + v},${60 + v})`; x.beginPath(); x.roundRect(a + 2, b + 2, w - 4, h - 4, 5); x.fill();
      }
      speckle(x, n, rnd, [['#c09868', 170, 2, 12, 0.16], ['#2a1a10', 80, 1, 5, 0.25]]);
    }),
    wood: tiled(128, (x, n) => {
      x.fillStyle = '#5a3a22'; x.fillRect(0, 0, n, n);
      for (let i = 0; i < 46; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '28,14,6' : '140,96,58'},${0.08 + rnd() * 0.18})`; x.fillRect(0, rnd() * n, n, 1 + rnd() * 3); }
      x.fillStyle = '#25140a'; for (const y of [0, 42, 84]) x.fillRect(0, y, n, 3);
    }),
  };
  const M = {
    dummy: lam(0xffffff, { vertexColors: true }),
    wall: lam(0xffffff, { map: TEX.wall }), floor: lam(0xffffff, { map: TEX.floor }), wood: lam(0xffffff, { map: TEX.wood }),
    dark: lam(0x33200f), iron: lam(0x2c2b2e), rust: lam(0x6a3a22), cloth: lam(0x8a1c18, { side: THREE.DoubleSide }), gold: lam(0xc8922a, { emissive: 0x2a1800 }),
    bone: lam(0xe0d6bc), straw: lam(0xc8a452), burlap: lam(0xa8845a), ember: new THREE.MeshBasicMaterial({ color: 0xff8a2c, toneMapped: false }), flame: new THREE.MeshBasicMaterial({ color: 0xffd070, toneMapped: false }),
  };

  // ---- the hall ----
  box2(R.x0 - T, -1, R.z0 - T, R.x1 + T, 0, R.z1 + T, M.floor);
  box2(R.x0 - T, R.h, R.z0 - T, R.x1 + T, R.h + 0.4, R.z1 + T, M.wood);
  box2(R.x0 - T, 0, R.z0 - T, R.x1 + T, R.h, R.z0, M.wall);
  box2(R.x0 - T, 0, R.z1, R.x1 + T, R.h, R.z1 + T, M.wall);
  box2(R.x0 - T, 0, R.z0, R.x0, R.h, R.z1, M.wall);
  box2(R.x1, 0, R.z0, R.x1 + T, R.h, R.z1, M.wall);
  // a plinth course round the foot of the walls, broken where the boards and the computer stand
  for (const [x0, x1] of [[R.x0, -4.6], [4.6, R.x1]]) box2(x0, 0, R.z0, x1, 0.32, R.z0 + 0.12, M.dark, false);
  box2(R.x0, 0, R.z1 - 0.12, R.x1, 0.32, R.z1, M.dark, false);
  // pillars with a base and a capital, beams from pillar to pillar
  for (const x of [-5.4, 5.4]) for (const z of [-4.6, 4.6]) {
    box(x, 0.2, z, 0.95, 0.4, 0.95, M.wall); box(x, 1.95, z, 0.66, 3.1, 0.66, M.wall); box(x, R.h - 0.85, z, 1.0, 0.5, 1.0, M.wall, false);
    shade(x, z, 0.95, 0.95);
  }
  for (const z of [-4.6, 0, 4.6]) box(0, R.h - 0.3, z, R.x1 * 2, 0.6, 0.45, M.wood, false);
  for (const x of [-5.4, 5.4]) box(x, R.h - 0.72, 0, 0.4, 0.24, 8.6, M.wood, false);

  // ---- the vote board ----
  const z0 = R.z0, boardZ = z0 + 0.26;
  box2(-2.75, 0.24, z0, 2.75, 3.05, z0 + 0.2, M.wood);                      // its planks (the pictures stand 6 cm in front)
  for (const x of [-2.83, 2.83]) box(x, 1.65, z0 + 0.16, 0.2, 3.3, 0.32, M.dark);
  box(0, 3.12, z0 + 0.16, 5.9, 0.18, 0.34, M.dark, false);
  for (const x of [-2.83, 2.83]) put(new THREE.ConeGeometry(0.09, 0.42, 6), M.bone, x, 3.5, z0 + 0.16);
  const head = place(sign([], 3.6, 0.72, { bg: '#1c0f0a', border: '#c8922a' }), 0, 2.38, boardZ);
  const panels = maps.map((m, i) => {
    const x = (i ? 1 : -1) * PANEL.x;
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(PANEL.w, PANEL.h), new THREE.MeshBasicMaterial({ color: 0x777777, toneMapped: false }));
    new THREE.TextureLoader().load(m.picture, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; pic.material.map = t; pic.material.needsUpdate = true; });
    place(pic, x, PANEL.y, boardZ);
    const frameMat = new THREE.MeshBasicMaterial({ color: 0x6a4a1a, toneMapped: false });
    const frame = new THREE.Group();
    for (const [fx, fy, w, h] of [[0, PANEL.h / 2 + 0.03, PANEL.w + 0.12, 0.06], [0, -PANEL.h / 2 - 0.03, PANEL.w + 0.12, 0.06], [-PANEL.w / 2 - 0.03, 0, 0.06, PANEL.h], [PANEL.w / 2 + 0.03, 0, 0.06, PANEL.h]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), frameMat); b.position.set(fx, fy, 0); frame.add(b);
    }
    place(frame, x, PANEL.y, boardZ);
    const strip = place(sign([], PANEL.w, 0.34, { bg: '#120b08', border: null }), x, PANEL.y + PANEL.h / 2 + 0.26, boardZ);
    return { i, m, pic, frame, frameMat, strip, x, inside: new Map() };
  });
  // the state of the vote: d = { title, sub, votes: [[colours], [colours]], mine }
  let voteKey = '';
  function drawVote(d) {
    const key = JSON.stringify(d);
    if (key === voteKey) return;
    voteKey = key;
    head.redraw([{ text: d.title, size: 74, color: '#ffd77a' }, { text: d.sub, size: 40, color: '#f2e2b0' }]);
    for (const p of panels) {
      const cs = d.votes[p.i], tex = p.strip.material.map, c = tex.image, x = c.getContext('2d');
      p.strip.redraw([]);
      x.textAlign = 'left'; x.fillStyle = '#fff'; x.font = 'bold 46px monospace'; x.fillText(p.m.name, 18, c.height / 2);
      x.textAlign = 'right'; x.fillStyle = cs.length ? '#ffd77a' : '#8a7458'; x.font = 'bold 46px monospace'; x.fillText(String(cs.length), c.width - 18, c.height / 2);
      cs.slice(0, 6).forEach((col, k) => { x.fillStyle = '#' + new THREE.Color(col).getHexString(); x.beginPath(); x.arc(c.width - 74 - k * 26, c.height / 2, 11, 0, 7); x.fill(); });
      tex.needsUpdate = true;
      p.frameMat.color.setHex(d.mine === p.i ? 0xffc23a : 0x6a4a1a);
    }
  }
  // a hand (palm or fingertip) laid on a picture this frame; returns its map, or -1
  const _l = new THREE.Vector3();
  function touched(h, tip) {
    let hit = -1;
    for (const p of panels) {
      let on = false;
      for (const q of [h.pos, tip]) if (q) {
        _l.copy(q).sub(p.pic.position);
        if (Math.abs(_l.x) < PANEL.w / 2 + 0.04 && Math.abs(_l.y) < PANEL.h / 2 + 0.04 && _l.z > -0.1 && _l.z < 0.12) on = true;
      }
      if (on && !p.inside.get(h)) hit = p.i;
      p.inside.set(h, on);
    }
    return hit;
  }

  // ---- red banners either side of the board, and on the side walls ----
  for (const [x, z, ry, s] of [[-3.95, R.z0 + 0.09, 0, 1], [3.95, R.z0 + 0.09, 0, 2], [R.x1 - 0.09, -4.4, FACE.west, 3], [R.x0 + 0.09, 4.0, FACE.east, 4], [R.x0 + 0.09, -5.6, FACE.east, 5]]) {
    put(clothGeo(1.05, 2.5, s), M.cloth, x, 2.55, z, ry);
    put(new THREE.CylinderGeometry(0.03, 0.03, 1.3, 6), M.iron, x, 3.82, z, ry, 0, Math.PI / 2);
    const nx = Math.sin(ry), nz = Math.cos(ry);   // a skull in gold on each
    put(new THREE.CircleGeometry(0.2, 12), M.gold, x + nx * 0.075, 2.85, z + nz * 0.075, ry);
    put(new THREE.PlaneGeometry(0.22, 0.16), M.gold, x + nx * 0.075, 2.62, z + nz * 0.075, ry);
    for (const s2 of [-1, 1]) put(new THREE.CircleGeometry(0.055, 8), M.dark, x + nx * 0.08 + Math.cos(ry) * 0.075 * s2, 2.85, z + nz * 0.08 - Math.sin(ry) * 0.075 * s2, ry);
  }

  // ---- fire bowls: iron bowls on three legs, coals and flames ----
  const flames = [];
  for (const [x, z] of [[-3.95, -5.9], [3.95, -5.9], [-7.9, 6], [2.6, 6.2]]) {
    put(new THREE.CylinderGeometry(0.34, 0.2, 0.2, 10, 1), M.iron, x, 0.72, z);
    put(new THREE.TorusGeometry(0.34, 0.03, 5, 14), M.rust, x, 0.82, z, 0, Math.PI / 2);
    for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283; put(new THREE.CylinderGeometry(0.025, 0.035, 0.75, 5), M.iron, x + Math.cos(a) * 0.23, 0.36, z + Math.sin(a) * 0.23, -a, 0, -0.18); }
    for (let i = 0; i < 9; i++) put(new THREE.DodecahedronGeometry(0.07, 0), i % 3 ? M.ember : M.dark, x + (rnd() - 0.5) * 0.4, 0.82 + rnd() * 0.04, z + (rnd() - 0.5) * 0.4, rnd() * 6);
    round(x, z, 0.33, 0, 0.84); shade(x, z, 0.6, 0.6);
    for (let i = 0; i < 5; i++) flames.push({ x: x + (rnd() - 0.5) * 0.3, y: 0.82, z: z + (rnd() - 0.5) * 0.3, s: 0.7 + rnd() * 0.7, ph: rnd() * 9 });
  }

  // ---- the try-out range (east side): a rack along the wall, a rail, straw dummies ----
  box2(5.0, 0, 1.2, 7.4, 0.42, 1.42, M.wood);                                   // the rail you shoot over
  const dummies = [];
  const target = (x, z, ry, label) => {   // a burlap ape on a post, with a bullseye on its chest
    const g = new THREE.Group();
    const parts = [], o = new THREE.Object3D();   // (one mesh, coloured by its corners)
    const add = (geo, mat, px, py, pz, rx = 0, rz = 0) => {
      o.position.set(px, py, pz); o.rotation.set(rx, 0, rz); o.updateMatrix();
      const q = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(o.matrix), n = q.attributes.position.count;
      q.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => mat.color.toArray()[i % 3]), 3));
      parts.push(q);
    };
    add(new THREE.CylinderGeometry(0.035, 0.045, 0.95, 6), M.dark, 0, 0.47, -0.05);
    add(new THREE.CylinderGeometry(0.15, 0.19, 0.4, 9), M.burlap, 0, 0.42, 0);
    add(new THREE.SphereGeometry(0.13, 10, 8), M.burlap, 0, 0.76, 0);
    add(new THREE.TorusGeometry(0.1, 0.02, 5, 10), M.dark, 0, 0.635, 0, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.75, 7), M.burlap, 0, 0.55, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) add(new THREE.ConeGeometry(0.07, 0.16, 7), M.straw, s * 0.43, 0.55, 0, 0, s * Math.PI / 2);
    for (const s of [-1, 1]) for (const [a, b] of [[0.7, 1], [-0.7, 1]]) add(new THREE.BoxGeometry(0.055, 0.012, 0.012), M.dark, s * 0.05, 0.78, 0.125, 0, a * b);   // X eyes
    [[0.12, 0xe8dcc0], [0.085, 0xb02a20], [0.05, 0xe8dcc0], [0.02, 0xb02a20]].forEach(([r, c], k) => { add(new THREE.CircleGeometry(r, 18), lam(c), 0, 0.45, 0.19 + k * 0.004, -0.09); });
    g.add(new THREE.Mesh(mergeGeometries(parts), M.dummy));
    place(g, x, 0, z, ry);
    collide(x - 0.05, 0, z - 0.05, x + 0.05, 0.9, z + 0.05);
    shade(x, z, 0.5, 0.5);
    const lab = place(sign([{ text: label, size: 40 }], 0.62, 0.2, { bg: '#1c0f0a' }), x, 1.14, z, ry);
    const d = { g, lab, wob: 0, vel: 0, t: 0, x, z, shapes: [{ part: 'head', a: new THREE.Vector3(x, 0.76, z), b: new THREE.Vector3(x, 0.77, z), r: 0.14 }, { part: 'body', a: new THREE.Vector3(x, 0.28, z), b: new THREE.Vector3(x, 0.6, z), r: 0.19 }] };
    d.hit = (dmg) => { d.vel += Math.min(9, 2 + dmg * 0.08); d.t = 2.5; lab.redraw([{ text: `-${Math.round(dmg)}`, size: 48, color: '#ff6a3a' }]); };
    d.idle = () => lab.redraw([{ text: label, size: 40 }]);
    dummies.push(d);
  };
  target(5.6, -5.4, 0, 'SHOOT ME'); target(7.1, -6.0, 0, 'SHOOT ME'); target(8.1, -2.4, -0.7, 'HIT ME'); target(7.9, -0.4, -1.2, 'HIT ME');
  // the rack: a slanted board on the wall with hooks; the weapons stand on its shelf (arena/game.js, pads)
  box2(R.x1 - 0.42, 0, 2.0, R.x1 - 0.06, 0.34, 5.9, M.wood);
  box2(R.x1 - 0.1, 0.5, 2.0, R.x1, 1.7, 5.9, M.wood, false);
  for (const y of [0.55, 1.65]) box2(R.x1 - 0.14, y - 0.04, 1.95, R.x1 - 0.1, y + 0.04, 5.95, M.iron, false);
  shade(R.x1 - 0.24, 3.95, 0.4, 3.9);
  const rackSign = place(sign([{ text: 'TRY THEM OUT', size: 62, color: '#ffd77a' }, { text: 'GRIP: HOLD   TRIGGER: SHOOT', size: 34 }], 2.7, 0.6), R.x1 - 0.03, 2.1, 3.95, FACE.west);
  const pads = [['sword', 2.5], ['axe', 3.45], ['pistol', 4.45], ['shotgun', 5.4]].map(([kind, z]) => ({ kind, pos: new THREE.Vector3(R.x1 - 0.3, 0.56, z), wait: 4, still: true }));

  // ---- the board of who is here (west wall), the rules (south wall), the computer ----
  const scores = place(sign([], 3.4, 1.9, { bg: '#140c08' }), R.x0 + 0.05, 2.35, 0, FACE.east);
  box2(R.x0, 2.35 - 1.02, -1.78, R.x0 + 0.035, 2.35 + 1.02, 1.78, M.dark, false);
  let scoreKey = '';
  // list: [{ name, color, me, pts, deaths }], best first
  function drawScores(title, list) {
    const key = JSON.stringify([title, list]);
    if (key === scoreKey) return;
    scoreKey = key;
    scores.redraw([]);
    const tex = scores.material.map, c = tex.image, x = c.getContext('2d'), w = c.width;
    x.textAlign = 'center'; x.fillStyle = '#ffd77a'; x.font = 'bold 54px monospace'; x.fillText(title, w / 2, 56);
    x.fillStyle = '#c8922a'; x.fillRect(30, 92, w - 60, 4);
    const two = list.length > 10, rows = 10, cw = two ? (w - 60) / 2 : w - 60, rh = (c.height - 112) / rows;
    list.slice(0, 20).forEach((p, i) => {
      const cx = 30 + Math.floor(i / rows) * cw, cy = 102 + (i % rows) * rh + rh / 2;
      if (p.me) { x.fillStyle = 'rgba(216,160,64,0.2)'; x.fillRect(cx, cy - rh / 2 + 1, cw - 10, rh - 2); }
      x.fillStyle = '#' + new THREE.Color(p.color).getHexString(); x.beginPath(); x.arc(cx + 22, cy, 13, 0, 7); x.fill();
      x.textAlign = 'left'; x.fillStyle = '#f2e2b0'; x.font = 'bold 30px monospace'; x.fillText(p.name, cx + 46, cy + 1);
      if (p.pts != null) { x.textAlign = 'right'; x.fillStyle = i === 0 ? '#ffd77a' : '#f2e2b0'; x.fillText(two ? `${p.pts}` : `${p.pts} PTS  ${p.deaths} DEATHS`, cx + cw - 24, cy + 1); }
    });
    tex.needsUpdate = true;
  }
  place(sign([{ text: 'ARENA', size: 96, color: '#ff5030' }, { text: 'EVERY APE FOR ITSELF', size: 44, color: '#ffd77a' }, { text: 'FIND A WEAPON. MOST POINTS WINS', size: 34 }, { text: 'KILL AN APE: 1   KILL BONEGRIN: 3', size: 34 },
    { text: 'AFTER 1 MINUTE A BONE FRUIT GROWS', size: 34, color: '#ff8a70' }, { text: 'FIND IT, EAT IT, BECOME BONEGRIN', size: 34, color: '#ff8a70' }], 3.8, 1.7, { bg: '#1c0f0a' }), -1.2, 2.1, R.z1 - 0.03, FACE.north);
  box2(-1.2 - 1.98, 2.1 - 0.93, R.z1 - 0.02, -1.2 + 1.98, 2.1 + 0.93, R.z1, M.dark, false);

  // ---- the gate to the pit in the south-east corner: bars, spikes, sand blown in under them ----
  box2(5.6, 0, R.z1 - 0.2, 5.9, 3.0, R.z1, M.dark, false); box2(8.2, 0, R.z1 - 0.2, 8.5, 3.0, R.z1, M.dark, false); box2(5.6, 3.0, R.z1 - 0.2, 8.5, 3.3, R.z1, M.dark, false);
  put(new THREE.PlaneGeometry(2.3, 3.0), new THREE.MeshBasicMaterial({ map: canvas(64, 128, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#2a120a'); g.addColorStop(0.7, '#c8622a'); g.addColorStop(1, '#ffc880'); x.fillStyle = g; x.fillRect(0, 0, w, h); }), toneMapped: false }), 7.05, 1.5, R.z1 - 0.01, Math.PI);
  for (let i = 0; i < 7; i++) put(new THREE.CylinderGeometry(0.035, 0.035, 2.9, 6), M.iron, 6.08 + i * 0.325, 1.5, R.z1 - 0.1);
  for (const y of [0.5, 1.4, 2.3]) box(7.05, y, R.z1 - 0.1, 2.3, 0.07, 0.09, M.iron, false);

  // ---- benches, a weapon barrel, bones ----
  for (const [x, z, w, d] of [[-3.4, 3.2, 2.2, 0.5], [-7.7, -3.4, 0.5, 2.0]]) { box(x, 0.32, z, w, 0.09, d, M.wood); const lx = w > d, o = (lx ? w : d) / 2 - 0.2; for (const s of [-1, 1]) box(x + (lx ? s * o : 0), 0.137, z + (lx ? 0 : s * o), lx ? 0.12 : d - 0.1, 0.275, lx ? d - 0.1 : 0.12, M.dark); shade(x, z, w, d); }
  put(new THREE.CylinderGeometry(0.3, 0.26, 0.7, 10), M.wood, 4.3, 0.35, 3.4); put(new THREE.TorusGeometry(0.3, 0.025, 5, 14), M.iron, 4.3, 0.56, 3.4, 0, Math.PI / 2); round(4.3, 3.4, 0.3, 0, 0.7); shade(4.3, 3.4, 0.6, 0.6);
  for (let i = 0; i < 4; i++) put(new THREE.CylinderGeometry(0.018, 0.018, 1.2, 5), M.dark, 4.3 + Math.cos(i * 1.7) * 0.12, 0.85, 3.4 + Math.sin(i * 1.7) * 0.12, i, 0.12, 0.1 * (i - 1.5));
  scatterBones(B, M.bone, -7.6, -5.9, 9, 1.1, 3); scatterBones(B, M.bone, 4.0, 5.9, 6, 0.9, 8);
  splat(B, 3.4, -2.6, 1.5, 0.4); splat(B, -2.2, -3.9, 1.0, 2); splat(B, 6.6, -4.6, 1.2, 1);
  // a mosaic in the middle of the floor: a skull with two blades crossed behind it
  const mosaic = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, map: canvas(512, 512, (x, n) => {
    const c = n / 2;
    x.fillStyle = '#4a1a14'; x.beginPath(); x.arc(c, c, 250, 0, 7); x.fill();
    x.strokeStyle = '#c8922a'; x.lineWidth = 12; for (const r of [240, 196]) { x.beginPath(); x.arc(c, c, r, 0, 7); x.stroke(); }
    x.fillStyle = '#c8922a'; for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283; x.beginPath(); x.moveTo(c + Math.cos(a) * 232, c + Math.sin(a) * 232); x.lineTo(c + Math.cos(a - 0.08) * 204, c + Math.sin(a - 0.08) * 204); x.lineTo(c + Math.cos(a + 0.08) * 204, c + Math.sin(a + 0.08) * 204); x.fill(); }
    for (const s of [-1, 1]) { x.save(); x.translate(c, c); x.rotate(s * 0.78); x.fillStyle = '#a89c8c'; x.beginPath(); x.moveTo(-15, 90); x.lineTo(-15, -140); x.lineTo(0, -178); x.lineTo(15, -140); x.lineTo(15, 90); x.fill(); x.fillStyle = '#c8922a'; x.fillRect(-44, 90, 88, 16); x.fillStyle = '#2a1810'; x.fillRect(-9, 106, 18, 60); x.restore(); }
    x.fillStyle = '#e0d2b0'; x.beginPath(); x.ellipse(c, c - 12, 82, 74, 0, 0, 7); x.fill(); x.beginPath(); x.roundRect(c - 48, c + 30, 96, 56, 14); x.fill();
    x.fillStyle = '#2a100c'; for (const s of [-1, 1]) { x.beginPath(); x.ellipse(c + s * 33, c - 4, 22, 25, s * 0.3, 0, 7); x.fill(); } x.beginPath(); x.moveTo(c, c + 18); x.lineTo(c - 11, c + 40); x.lineTo(c + 11, c + 40); x.fill();
    for (let i = -3; i <= 3; i++) x.fillRect(c + i * 13 - 1.5, c + 54, 3, 32);
    x.globalCompositeOperation = 'source-atop'; x.strokeStyle = 'rgba(30,14,8,0.5)'; x.lineWidth = 2;   // laid in little stones
    for (let i = 0; i < n; i += 17) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, n); x.moveTo(0, i); x.lineTo(n, i); x.stroke(); }
  }) });
  put(new THREE.CircleGeometry(2.5, 48).rotateX(-Math.PI / 2), mosaic, 0, 0.004, 0);
  // chains from the beams
  for (const [x, z, n] of [[-3, 0, 7], [2.2, 0.05, 5], [3.1, 4.6, 6]]) for (let i = 0; i < n; i++) put(new THREE.TorusGeometry(0.05, 0.013, 4, 8).scale(0.7, 1.2, 1), M.iron, x, R.h - 0.66 - i * 0.095, z, i % 2 ? Math.PI / 2 : 0);

  B.finish();
  // the flames: one instanced mesh, licking up from the bowls
  const flameI = new THREE.InstancedMesh(new THREE.ConeGeometry(0.075, 0.4, 5).translate(0, 0.2, 0), M.flame.clone(), flames.length);
  flameI.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  flameI.material.color.setHex(0xff9a34);
  flameI.frustumCulled = false;
  group.add(flameI);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  let t = 0;
  function step(dt) {
    t += dt;
    flames.forEach((f, i) => { const k = 0.75 + 0.25 * Math.sin(t * 9 + f.ph) + 0.12 * Math.sin(t * 23 + f.ph * 2); flameI.setMatrixAt(i, _m.compose(_p.set(f.x + Math.sin(t * 5 + f.ph) * 0.02, f.y, f.z), _q, _s.set(f.s, f.s * k, f.s))); });
    flameI.instanceMatrix.needsUpdate = true;
    for (const d of dummies) {   // a hit dummy rocks back on its post and swings upright
      if (d.t > 0 && (d.t -= dt) <= 0) d.idle();
      if (Math.abs(d.wob) < 1e-3 && Math.abs(d.vel) < 1e-2) continue;
      d.vel += (-90 * d.wob - 5 * d.vel) * dt; d.wob += d.vel * dt;
      d.wob = THREE.MathUtils.clamp(d.wob, -0.7, 0.7);
      d.g.rotation.x = -d.wob; d.g.rotation.order = 'YXZ';
    }
  }
  step(0);

  return {
    ...B, name: 'lobby', step, drawVote, drawScores, touched, panels, dummies, pads, rackSign,
    spawns: [new THREE.Vector3(0, 0, 2.6)], spawnYaw: 0, fruit: [],
    terminal: { pos: new THREE.Vector3(R.x0 + 0.75, 0, 0), yaw: Math.PI / 2 },
    button: { pos: new THREE.Vector3(-5.2, 0, 6.3), yaw: Math.PI },
    env: { background: 0x0e0806, fog: [14, 40], hemi: 1.15, hemiColors: [0xe0c0a0, 0x402818] },
    lights: [[0, 3.5, 0, 0xffc890, 24, 15, 1.7], [-3.95, 1.6, -5.4, 0xff8a40, 7, 9, 1.8], [3.95, 1.6, -5.4, 0xff8a40, 7, 9, 1.8], [7, 2.6, 3, 0xffb870, 9, 9, 1.8]],
  };
}
