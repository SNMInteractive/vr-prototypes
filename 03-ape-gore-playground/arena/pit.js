// Arena map 1, THE BONE PIT: a fighting pit of old sandstone under a low red sun. A sand floor with a skull
// altar in the middle, two stone bridges to fight on and under, broken pillars and walls for cover, and two
// steps of stands all round, with a dark gate in the middle of each side. The map is the same from each side
// (it repeats every quarter turn), so no start is better than another.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createBuilder, seeded, tiled, canvas, lam, speckle, scatterBones, splat, clothGeo } from './build.js';

const HALF = 20;                      // m, the sand is 40 x 40
const LOW = { d: 3, h: 1.5 }, HIGH = { d: 2.4, h: 3 };   // the stands: depth and height of each step
const GATE = 2;                       // m, half a gate's width
const WALL_H = 7.5;

export function buildPit(parent) {
  const B = createBuilder(parent, 'BonePit');
  const { group, put, round, shade } = B;
  const rnd = seeded(777);
  const stoneTex = (base, joint, seed) => tiled(256, (x, n) => {
    const r = seeded(seed);
    x.fillStyle = joint; x.fillRect(0, 0, n, n);
    for (let k = 0; k < 4; k++) for (let c = 0; c < 3; c++) {
      const w = n / 2, bx = c * w - (k % 2) * w / 2, v = r() * 26 - 10;
      x.fillStyle = `rgb(${base[0] + v},${base[1] + v},${base[2] + v * 0.8})`;
      x.beginPath(); x.roundRect(bx + 2, k * 64 + 2, w - 4, 60, 6); x.fill();
      x.fillStyle = 'rgba(255,235,200,0.14)'; x.fillRect(bx + 6, k * 64 + 4, w - 12, 4);
      x.fillStyle = 'rgba(60,25,10,0.22)'; x.fillRect(bx + 6, k * 64 + 54, w - 12, 6);
      if (r() < 0.35) { x.strokeStyle = 'rgba(50,25,12,0.6)'; x.lineWidth = 1.6; let px = bx + 20 + r() * (w - 40), py = k * 64 + 4; x.beginPath(); x.moveTo(px, py); for (let i = 0; i < 4; i++) { px += (r() - 0.5) * 22; py += 13; x.lineTo(px, py); } x.stroke(); }
    }
    speckle(x, n, r, [['#3a2010', 100, 1, 4, 0.22], ['#fff0d0', 70, 1, 3, 0.16]]);
  });
  const M = {
    sand: lam(0xffffff, { map: tiled(512, (x, n) => {
      x.fillStyle = '#c0915a'; x.fillRect(0, 0, n, n);
      for (let i = 0; i < 26; i++) {   // wind ripples (whole waves, so the edges meet)
        const y0 = (i + 0.5) * n / 26, a = 2 + rnd() * 5, ph = rnd() * 7, f = 1 + ((rnd() * 3) | 0);
        for (const [o, col] of [[0, 'rgba(110,70,34,0.22)'], [4, 'rgba(255,224,170,0.16)']]) { x.strokeStyle = col; x.lineWidth = 3 + rnd() * 3; x.beginPath(); for (let k = 0; k <= 32; k++) { const px = k / 32 * n, py = y0 + o + Math.sin(k / 32 * 6.2832 * f + ph) * a; k ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke(); }
      }
      speckle(x, n, rnd, [['#8a5a30', 260, 1, 4, 0.3], ['#e8c48a', 200, 1, 3, 0.3], ['#a87440', 40, 14, 46, 0.16]]);
    }) }),
    wall: lam(0xffffff, { map: stoneTex([168, 124, 84], '#5a3822', 5) }),
    step: lam(0xffffff, { map: stoneTex([186, 146, 104], '#6a462c', 9) }),
    dark: lam(0xffffff, { map: stoneTex([112, 78, 56], '#38211a', 13) }),
    wood: lam(0x5e3c22), iron: lam(0x2c2a2c), bone: lam(0xe6dcc2), cloth: lam(0x9a1f1a, { side: THREE.DoubleSide }), clothB: lam(0xc88a2a, { side: THREE.DoubleSide }),
    black: new THREE.MeshBasicMaterial({ color: 0x140806 }), ember: new THREE.MeshBasicMaterial({ color: 0xff8a2c, toneMapped: false }),
  };

  // everything below is laid out once and turned to the four sides (quarter turns keep boxes axis-aligned)
  const turn = (q, x, z) => (q === 0 ? [x, z] : q === 1 ? [-z, x] : q === 2 ? [-x, -z] : [z, -x]);
  const tbox = (q, x0, y0, z0, x1, y1, z1, mat, solid = true, tile = 2) => {
    const [a, b] = turn(q, x0, z0), [c, d] = turn(q, x1, z1);
    B.box2(Math.min(a, c), y0, Math.min(b, d), Math.max(a, c), y1, Math.max(b, d), mat, solid, tile);
  };
  const four = (fn) => { for (let q = 0; q < 4; q++) fn(q, -q * Math.PI / 2); };   // (ry that turns a thing with its side)

  const OUT = HALF + LOW.d + HIGH.d;
  B.box2(-OUT, -1, -OUT, OUT, 0, OUT, M.sand, true, 5);
  // the stands: two steps along each side, open at the gate; the corners are filled by the side that ends there
  four((q, ry) => {
    const z = -HALF;
    for (const s of [-1, 1]) {
      const a = s < 0 ? -HALF : GATE, b = s < 0 ? -GATE : HALF;
      tbox(q, a, 0, z - LOW.d, b, LOW.h, z, M.step);
      tbox(q, a, 0, z - LOW.d - HIGH.d, b, HIGH.h, z - LOW.d, M.step);
      tbox(q, a, LOW.h - 0.16, z, b, LOW.h, z + 0.08, M.dark, false);                       // a lip along each step
      tbox(q, a, HIGH.h - 0.16, z - LOW.d, b, HIGH.h, z - LOW.d + 0.08, M.dark, false);
      // steps up to the first stand beside each gate, and from there to the second
      const g0 = s * (GATE + 1.6);
      for (let i = 0; i < 3; i++) tbox(q, Math.min(g0, g0 + s * 1.8), 0, z, Math.max(g0, g0 + s * 1.8), LOW.h * (3 - i) / 4, z + 0.5 * (i + 1) + 0.08 * (i === 0 ? 0 : 0), M.dark);
      const g1 = s * 11.5;
      for (let i = 0; i < 3; i++) tbox(q, Math.min(g1, g1 + s * 1.8), LOW.h, z - LOW.d, Math.max(g1, g1 + s * 1.8), LOW.h + (HIGH.h - LOW.h) * (3 - i) / 4, z - LOW.d + 0.45 * (i + 1), M.dark);
    }
    // the corner block (this side's right end): as high as the second step, with a brazier tower on it
    tbox(q, HALF, 0, z - LOW.d - HIGH.d, HALF + LOW.d + HIGH.d, HIGH.h, z, M.step);
    tbox(q, HALF + 2.6, HIGH.h, z - 5.0, HALF + 5.0, HIGH.h + 1.3, z - 2.6, M.dark);
    // the outer wall, with battlements
    tbox(q, -OUT, 0, -OUT - 1, OUT + 1, WALL_H, -OUT, M.wall);
    for (let x = -OUT + 0.6; x < OUT; x += 2.6) tbox(q, x, WALL_H, -OUT - 1, x + 1.3, WALL_H + 0.7, -OUT, M.wall, false);
    // the gate: a stone room into the stands with a portcullis at the back; you can stand on its roof
    tbox(q, -GATE - 0.5, 0, z, -GATE, 2.9, z + 0.6, M.wall); tbox(q, GATE, 0, z, GATE + 0.5, 2.9, z + 0.6, M.wall);   // the door posts
    tbox(q, -GATE - 0.5, 2.4, z - 0.02, GATE + 0.5, 3.15, z + 0.62, M.dark);                                          // the lintel
    tbox(q, -GATE, 2.6, z - LOW.d - HIGH.d, GATE, 3, z - 0.02, M.step);                                               // the roof
    tbox(q, -GATE, 0, z - LOW.d - HIGH.d, GATE, 2.6, z - LOW.d - 1.4, M.black);
    for (let i = 0; i < 9; i++) { const [x, zz] = turn(q, -GATE + 0.25 + i * 0.44, z - LOW.d - 1.34); put(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6), M.iron, x, 1.3, zz); }
    for (const y of [0.6, 1.4, 2.2]) tbox(q, -GATE, y, z - LOW.d - 1.39, GATE, y + 0.07, z - LOW.d - 1.29, M.iron, false);
    { const [x, zz] = turn(q, 0, z + 0.64); put(new THREE.SphereGeometry(0.34, 10, 8), M.bone, x, 2.85, zz, ry, 0, 0, 1, 1.05, 0.6);   // a horned skull over the gate
      for (const s of [-1, 1]) {
        const [ex, ez] = turn(q, s * 0.13, z + 0.83); put(new THREE.SphereGeometry(0.09, 7, 6), M.black, ex, 2.88, ez);
        const [hx, hz] = turn(q, s * 0.52, z + 0.62); put(new THREE.ConeGeometry(0.1, 0.62, 6), M.bone, hx, 3.08, hz, ry, 0, -s * 1.0);
      }
      const [jx, jz] = turn(q, 0, z + 0.74); put(new THREE.BoxGeometry(0.34, 0.2, 0.22), M.bone, jx, 2.52, jz, ry); }
    // cloths down the outer wall
    for (const x of [-15, -8.5, 8.5, 15]) { const [cx, cz] = turn(q, x, -OUT + 0.09); put(clothGeo(1.7, 3.2, 20 + q * 7 + x), Math.abs(x) < 10 ? M.cloth : M.clothB, cx, 5.35, cz, ry); const [rx, rz] = turn(q, x, -OUT + 0.08); put(new THREE.CylinderGeometry(0.05, 0.05, 2.1, 6), M.wood, rx, 6.98, rz, ry, 0, Math.PI / 2); }
    // spikes leaning out from the foot of the stands, in the corners
    for (let i = 0; i < 5; i++) { const [sx, sz] = turn(q, HALF - 0.5 - i * 0.55, z + 0.25); put(new THREE.ConeGeometry(0.07, 1.1, 6), M.wood, sx, 0.45, sz, ry, 0.55, 0); }
  });

  // ---- the middle: the altar, a wide low step, four short pillars with fire bowls ----
  B.box(0, 0.2, 0, 8.4, 0.4, 8.4, M.step); B.box(0, 0.6, 0, 5.6, 0.4, 5.6, M.dark);
  shade(0, 0, 8.4, 8.4);
  const flames = [];
  const bowl = (x, z, y) => {
    put(new THREE.CylinderGeometry(0.42, 0.26, 0.26, 10, 1), M.iron, x, y + 0.13, z);
    for (let i = 0; i < 8; i++) put(new THREE.DodecahedronGeometry(0.09, 0), i % 3 ? M.ember : M.black, x + (rnd() - 0.5) * 0.5, y + 0.26, z + (rnd() - 0.5) * 0.5, rnd() * 6);
    for (let i = 0; i < 5; i++) flames.push({ x: x + (rnd() - 0.5) * 0.36, y: y + 0.24, z: z + (rnd() - 0.5) * 0.36, s: 1 + rnd() * 0.8, ph: rnd() * 9 });
  };
  for (const [x, z] of [[3.5, 3.5], [-3.5, 3.5], [3.5, -3.5], [-3.5, -3.5]]) { B.box(x, 0.95, z, 0.7, 1.1, 0.7, M.wall); bowl(x, z, 1.5); }
  four((q) => { const [x, z] = turn(q, HALF + 3.8, -HALF - 3.8); bowl(x, z, HIGH.h + 1.3); });
  const pile = { x: 0, z: 0, y: 0.8, s: 3.1 };   // Shady's skull pile, big, on the altar (model loads below)
  B.collide(-1.0, 0.8, -0.8, 1.0, 1.6, 0.8); B.collide(-0.55, 1.6, -0.45, 0.55, 1.95, 0.45);

  // ---- a pillar of drums; h: how much of it still stands; the rest lies beside it ----
  const drum = (r) => new THREE.CylinderGeometry(r, r, 1, 12);
  function pillar(x, z, h, whole) {
    B.box(x, 0.18, z, 1.5, 0.36, 1.5, M.dark);
    const r = 0.52;
    for (let y = 0.36; y < h - 0.01; y += 0.9) { const hh = Math.min(0.9, h - y); put(drum(r - (y > 0.4 ? 0.02 : 0)), M.wall, x, y + hh / 2, z, rnd() * 6, 0, 0, 1, hh - 0.03, 1); put(drum(r - 0.05), M.dark, x, y + hh - 0.02, z, 0, 0, 0, 1, 0.05, 1); }
    round(x, z, r, 0.36, h);
    if (whole) B.box(x, h + 0.2, z, 1.4, 0.4, 1.4, M.dark);
    shade(x, z, 1.5, 1.5);
  }
  // ---- each quarter: a bridge end, pillars, walls, a crate stack ----
  four((q, ry) => {
    const at = (x, z) => turn(q, x, z);
    let p = at(9.2, -9.2); pillar(p[0], p[1], 4.4, true);
    p = at(13.4, -5.4); pillar(p[0], p[1], 2.3 + 0.35 * q, false);
    // the drums that fell off it, lying on the sand
    const [fx, fz] = at(15.4, -6.6);
    put(new THREE.CylinderGeometry(0.5, 0.5, 1.7, 12), M.wall, fx, 0.48, fz, ry, 0, Math.PI / 2);
    { const [a, b] = at(14.55, -7.05), [c, d] = at(16.25, -6.15); B.collide(Math.min(a, c), 0, Math.min(b, d), Math.max(a, c), 0.93, Math.max(b, d)); }
    shade(fx, fz, q % 2 ? 1 : 1.8, q % 2 ? 1.8 : 1);
    // low broken walls: an L you can crouch behind
    tbox(q, 5.4, 0, -14.6, 8.6, 1.15, -14.05, M.wall); tbox(q, 5.4, 0, -14.05, 5.95, 0.75, -12.6, M.wall);
    tbox(q, 8.6, 0, -14.6, 9.3, 0.6, -14.05, M.wall);
    { const [a, b] = at(7.1, -14.3); shade(a, b, q % 2 ? 0.6 : 3.8, q % 2 ? 3.8 : 0.6); }
    // skulls on stakes by the wall
    for (const [sx, sh] of [[5.7, 0.62], [8.3, 0.5]]) { const [a, b] = at(sx, -14.3); put(new THREE.CylinderGeometry(0.02, 0.03, sh, 5), M.wood, a, 1.15 + sh / 2, b); put(new THREE.SphereGeometry(0.11, 8, 6), M.bone, a, 1.15 + sh, b, ry, 0, 0, 0.95, 0.95, 1.1); }
  });
  // two bridges, across the west and the east side: decks on stone piers, stairs at both ends
  for (const s of [-1, 1]) {
    const x = s * 11.2;
    B.box2(x - 1.1, 2.2, -4.2, x + 1.1, 2.6, 4.2, M.step);
    for (const z of [-3.6, 0, 3.6]) { B.box2(x - 1.0, 0, z - 0.45, x + 1.0, 2.2, z + 0.45, M.wall); shade(x, z, 2, 0.9); }
    for (const sx of [-1, 1]) for (const [a, b] of [[-4.2, -1.5], [1.5, 4.2]]) B.box2(x + sx * 1.1 - 0.12, 2.6, a, x + sx * 1.1 + 0.12, 3.0, b, M.dark);   // parapets, open in the middle
    B.stairs(x, 4.2 + 2.4, 'z-', 5, 0.48, 1.8, 2.12, M.dark); B.stairs(x, -4.2 - 2.4, 'z+', 5, 0.48, 1.8, 2.12, M.dark);
  }
  // north and south: a wrecked cart each, on its side
  for (const s of [-1, 1]) {
    const x = -s * 1.8, z = s * 11;
    B.box2(x - 1.3, 0, z - 0.12, x + 1.3, 1.25, z + 0.06, M.wood); B.box2(x - 1.3, 0.1, z + 0.06, x - 1.18, 1.15, z + 0.7, M.wood); B.box2(x + 1.18, 0.1, z + 0.06, x + 1.3, 1.15, z + 0.7, M.wood);
    for (let i = 0; i < 4; i++) B.box2(x - 1.32, 0.16 + i * 0.3, z - 0.15, x + 1.32, 0.2 + i * 0.3, z - 0.12, M.iron, false);
    for (const wx of [-0.85, 0.85]) { put(new THREE.TorusGeometry(0.42, 0.06, 6, 16), M.wood, x + wx, 0.62, z - 0.24); for (let k = 0; k < 4; k++) put(new THREE.BoxGeometry(0.8, 0.05, 0.05), M.wood, x + wx, 0.62, z - 0.24, 0, 0, k * Math.PI / 4); }
    shade(x, z + 0.2, 2.6, 0.9);
  }
  // old blood, bones
  for (let i = 0; i < 16; i++) { const a = rnd() * 6.283, d = 5.4 + rnd() * 13; splat(B, Math.cos(a) * d, Math.sin(a) * d, 1 + rnd() * 1.6, rnd() * 6); }
  for (const [x, z, n] of [[-17.5, -17.5, 12], [17.8, 17.2, 12], [4.8, 15.8, 8], [-16.5, 9.5, 8], [16, -12, 8], [-6.6, -6.2, 6], [1.2, -8, 5]]) scatterBones(B, M.bone, x, z, n, 1.7, 100 + x);
  B.finish();

  // ---- the sky: a red evening, a big low sun, far ruins as a dark skyline ----
  const sky = new THREE.Mesh(new THREE.SphereGeometry(36, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, map: canvas(1024, 512, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h * 0.56);
    g.addColorStop(0, '#2a1c3a'); g.addColorStop(0.45, '#6a3048'); g.addColorStop(0.75, '#c8583a'); g.addColorStop(1, '#ffb860');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    const sx = w * 0.62, sy = h * 0.37, s = x.createRadialGradient(sx, sy, 10, sx, sy, 190); s.addColorStop(0, 'rgba(255,236,180,1)'); s.addColorStop(0.17, 'rgba(255,214,130,1)'); s.addColorStop(0.2, 'rgba(255,170,90,0.55)'); s.addColorStop(1, 'rgba(255,120,60,0)');
    x.fillStyle = s; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '70,30,50' : '255,170,110'},${0.10 + rnd() * 0.14})`; x.beginPath(); x.ellipse(w * (0.18 + rnd() * 0.64), h * (0.16 + rnd() * 0.24), 50 + rnd() * 120, 3 + rnd() * 7, 0, 0, 7); x.fill(); }
  }) }));
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  group.add(sky);

  // Shady's skull pile and his statues (two by the altar steps' ends, guarding north and south gates)
  const loadModels = Promise.all([
    new GLTFLoader().loadAsync('assets/skull-pile.glb').then((g) => {
      const near = g.scene.getObjectByName('SkullPile'), mat = new THREE.MeshLambertMaterial({ map: near.material.map, normalMap: near.material.normalMap });
      const m = new THREE.Mesh(near.geometry, mat); m.position.set(pile.x, pile.y, pile.z); m.scale.setScalar(pile.s); group.add(m);
    }),
    new GLTFLoader().loadAsync('assets/statue.glb').then((g) => {
      const near = g.scene.getObjectByName('Statue'), far = g.scene.getObjectByName('Statue_far'), mat = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xffd8b0 });
      for (const [x, z, yaw] of STATUES) {
        const l = new THREE.LOD(); l.addLevel(new THREE.Mesh(near.geometry, mat), 0); l.addLevel(new THREE.Mesh(far.geometry, mat), 12);
        l.position.set(x, 0, z); l.rotation.y = yaw; l.scale.setScalar(2.5); group.add(l);
      }
    }),
  ]).catch((e) => console.warn('arena: pit models failed to load', e));
  const STATUES = [[-4.2, -17.6, 0], [4.2, 17.6, Math.PI], [17.6, -4.2, -Math.PI / 2], [-17.6, 4.2, Math.PI / 2]];
  for (const [x, z, yaw] of STATUES) {   // (quarter turns: the boxes fit the model, 0.58 x 0.64 at the foot, 0.42 x 0.62 above)
    const s = 2.5, side = Math.abs(Math.sin(yaw)) > 0.5, ext = (w, d) => (side ? [d * s / 2, w * s / 2] : [w * s / 2, d * s / 2]);
    const [a, b] = ext(0.56, 0.62), [c, d] = ext(0.4, 0.5);
    B.collide(x - a, 0, z - b, x + a, 0.4 * s, z + b); B.collide(x - c, 0.4 * s, z - d, x + c, 0.92 * s, z + d);
  }

  const flameI = new THREE.InstancedMesh(new THREE.ConeGeometry(0.1, 0.55, 5).translate(0, 0.27, 0), new THREE.MeshBasicMaterial({ color: 0xffa03a, toneMapped: false, fog: false }), flames.length);
  flameI.instanceMatrix.setUsage(THREE.DynamicDrawUsage); flameI.frustumCulled = false; group.add(flameI);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  let t = 0;
  // the sky stays round your eyes, inside the camera's 60 m
  function step(dt, eye) {
    t += dt;
    if (eye) sky.position.copy(eye);
    flames.forEach((f, i) => { const k = 0.8 + 0.25 * Math.sin(t * 8 + f.ph) + 0.12 * Math.sin(t * 21 + f.ph * 2); flameI.setMatrixAt(i, _m.compose(_p.set(f.x + Math.sin(t * 4 + f.ph) * 0.03, f.y, f.z), _q, _s.set(f.s, f.s * k, f.s))); });
    flameI.instanceMatrix.needsUpdate = true;
  }
  step(0);

  // where weapons lie, where you start, where the fruit can grow: each once per side
  const pads = [], spawns = [], fruit = [];
  const P = (kind, x, y, z) => pads.push({ kind, pos: new THREE.Vector3(x, y, z) });
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  four((q) => {
    let p = turn(q, 0, -15); P('sword', p[0], 0, p[1]);
    p = turn(q, 11.6, -12.2); P(q % 2 ? 'axe' : 'pistol', p[0], 0, p[1]);
    p = turn(q, 17, -17); P(q % 2 ? 'pistol' : 'axe', p[0], 0, p[1]);
    p = turn(q, -15, -21.5); P('pistol', p[0], LOW.h, p[1]);
    p = turn(q, 16, -1.6); spawns.push(V(p[0], 0, p[1]));
    p = turn(q, -13, -17.6); spawns.push(V(p[0], 0, p[1]));
    p = turn(q, 0, -21.6); spawns.push(V(p[0], 0, p[1]));
    p = turn(q, 14.6, -21.5); spawns.push(V(p[0], LOW.h, p[1]));
    p = turn(q, 7, -17.2); spawns.push(V(p[0], 0, p[1]));
    p = turn(q, 7, -13.55); fruit.push(V(p[0], 0, p[1]));              // behind a broken wall
    p = turn(q, 18.9, -18.9); fruit.push(V(p[0], 0, p[1]));            // deep in a corner
    p = turn(q, 1.4, -23.8); fruit.push(V(p[0], 0, p[1]));             // at the back of a gate
    p = turn(q, HALF + 1.2, -HALF - 4.6); fruit.push(V(p[0], HIGH.h, p[1]));   // up behind a corner tower
  });
  P('shotgun', 11.2, 2.6, 0); P('shotgun', -11.2, 2.6, 0);             // on the bridges
  P('shotgun', 0, 0.8, 2.2); P('axe', 0, 0.8, -2.2);                   // at the altar
  fruit.push(V(11.2, 0, 1.9), V(-11.2, 0, -1.9));                      // under the bridges
  return {
    ...B, name: 'THE BONE PIT', step, pads, spawns, fruit, loadModels,
    env: { background: 0xc8683c, fog: [16, 58], hemi: 1.15, hemiColors: [0xffd0b0, 0x6a4432] },
    // the low sun (a far light with no falloff), and fire light at the altar
    lights: [[24, 26, -34, 0xffb878, 2.3, 0, 0], [0, 3.6, 0, 0xff8a40, 12, 14, 1.6], [-20, 14, 26, 0x8a6ac8, 0.55, 0, 0]],
  };
}
