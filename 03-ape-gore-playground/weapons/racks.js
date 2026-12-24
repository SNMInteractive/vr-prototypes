// The racks the weapons hang on in the playground, both left of where you start: the first dozen things on one (Shady,
// Dec 22), "moreeeee weapons" (Dec 23) on the second. The Arena's lobby has the second one too (arena/lobby.js).
// The Jawsaw has a short one to itself.
// A rack faces +x: its back at x, its ends z0 and z1 (m), bench height, depth, board height.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { uvWorld } from '../lobby/lobby.js';

const LAY = Math.PI / 2;
// spots: where each hangs or stands: the middle of its grip, and how it is turned (x, y, z; its flat side to you)
// rests: [z, y, half the gap]: a rest on both sides under a guard; keepers: [z, y] round a blade; hooks: [y, z, out] under a gun
export const RACKS = [
  { x: -4.7, z0: -0.72, z1: 2.32, top: 0.4, deep: 0.46, high: 1.46, title: 'WEAPONS', lip: [-0.64, 0.24],
    spots: [
      ['katana', [0.1, 0.62, 2.02], [0, LAY, 0]], ['sword', [0.1, 0.62, 1.6], [0, LAY, 0]], ['axe', [0.1, 0.56, 1.16], [0, LAY, 0]], ['dagger', [0.1, 0.6, 0.86], [0, LAY, 0]],
      ['pistol', [0.1, 1.08, 0.52], [0, 0, 0]], ['shotgun', [0.1, 0.72, 0.58], [0, 0, 0]],
      ['molotov', [0.25, 0.48, 0.06], [0, 1.2, 0]], ['molotov', [0.25, 0.48, -0.2], [0, 1.9, 0]], ['molotov', [0.25, 0.48, -0.46], [0, 1.5, 0]],
      ['bloodglass', [0.1, 0.66, -0.2], [0, LAY, 0]],
    ],
    rests: [[2.02, 0.68, 0.06], [1.6, 0.665, 0.075], [1.16, 0.97, 0.05], [0.86, 0.655, 0.036], [-0.2, 0.712, 0.03]], keepers: [[2.02, 1.25], [1.6, 1.12], [-0.2, 1.3]], hooks: [[1.113, 0.36], [0.755, 0.28], [0.735, 0.68]] },
  { x: -4.7, z0: 2.62, z1: 7.32, top: 0.4, deep: 0.46, high: 1.9, title: 'MORE WEAPONS', lip: [6.6, 7.26],
    spots: [
      ['cleaver', [0.1, 0.62, 2.88], [0, LAY, 0]], ['scythe', [0.1, 0.92, 3.24], [0, LAY, 0]], ['spear', [0.1, 1.05, 3.52], [0, LAY, 0]], ['bat', [0.1, 0.62, 3.8], [0, LAY, 0]], ['hammer', [0.12, 0.68, 4.14], [0, LAY, 0]], ['disc', [0.1, 0.78, 4.56], [0, LAY, 0]],
      ['rifle', [0.1, 1.44, 5.78], [0, 0, 0]], ['smg', [0.1, 1.04, 5.34], [0, 0, 0]], ['flamer', [0.12, 1.04, 6.12], [0, 0, 0]], ['rocket', [0.12, 0.62, 5.56], [0, 0, 0]], ['crossbow', [0.29, 0.62, 6.4], [0, 0, 0]],
      ['grenade', [0.25, 0.451, 6.72], [0, 0.4, 0]], ['grenade', [0.25, 0.451, 6.93], [0, -0.3, 0]], ['grenade', [0.25, 0.451, 7.14], [0, 0.1, 0]],
    ],
    rests: [[2.88, 0.7, 0.036], [3.24, 1.62, 0.034], [3.52, 1.74, 0.034], [3.8, 0.95, 0.045], [4.14, 1.24, 0.036]], keepers: [], hooks: [[0.92, 4.56, 0.1, 0.035], [1.48, 5.2], [1.46, 5.66], [1.1, 5.12], [1.0, 5.5, 0.09], [1.08, 5.8, 0.12], [1.06, 6.16, 0.1], [0.65, 5.2, 0.14], [0.65, 5.74, 0.14], [0.64, 6.12, 0.3], [0.64, 6.46, 0.3]] },
  // the Jawsaw's own (Shady's model, Dec 23): it lies on two hooks under its bar, its nose toward where you start
  { x: -4.7, z0: 7.62, z1: 8.96, top: 0.4, deep: 0.46, high: 1.46, title: 'THE JAWSAW', sub: 'PULL THE CORD, THEN HOLD THE TRIGGER', lip: [7.68, 8.9],
    spots: [['jawsaw', [0.15, 1.0, 8.72], [0, 0, 0]]], rests: [], keepers: [], hooks: [[0.915, 8.08, 0.2], [0.9, 8.36, 0.2]] },
];
// z: moved along by so much (the copy in the Arena's lobby)
export const rackPads = ({ x, z = 0, spots }) => spots.map(([kind, at, rot]) => ({ kind, pos: new THREE.Vector3(x + at[0], at[1], z + at[2]), rot }));

// its boxes: box(x0, y0, z0, x1, y1, z1, iron or wood, solid)
export function rackBoxes({ x: X, z: Z = 0, z0, z1, top, deep, high, rests, keepers, hooks, lip }, put) {
  const zm = (z0 + z1) / 2, box = (x0, y0, a, x1, y1, b, iron, solid = false) => put(x0 + X, y0, a + Z, x1 + X, y1, b + Z, iron, solid);
  box(0, top - 0.09, z0, deep, top, z1, false, true);                                       // the bench
  for (const z of [z0 + 0.1, zm, z1 - 0.1]) box(0.03, 0, z - 0.06, deep - 0.04, top - 0.09, z + 0.06, false, true);
  box(-0.06, 0, z0, 0, high, z1, false, true);                                              // the board behind it
  for (const z of [z0 - 0.05, z1]) box(-0.09, 0, z, 0.04, high + 0.08, z + 0.05, true, true);
  box(-0.075, high, z0, 0.02, high + 0.05, z1, true, true);
  const hook = (y, z, out = 0.1, w = 0.03) => { box(0, y - 0.014, z - w / 2, out + 0.03, y + 0.014, z + w / 2, true); box(out + 0.012, y + 0.014, z - w / 2, out + 0.03, y + 0.04, z + w / 2, true); };
  for (const [z, y, gap] of rests) for (const s of [-1, 1]) hook(y - 0.03, z + s * gap, 0.1, 0.024);
  for (const [z, y] of keepers) box(0, y - 0.012, z - 0.06, 0.06, y + 0.012, z + 0.06, true);
  for (const [y, z, out = 0.09, w] of hooks) hook(y, z, out, w);
  const [a, b] = lip;   // a lip round what stands on the bench
  box(0.12, top, a, 0.38, top + 0.035, a + 0.04, true); box(0.12, top, b - 0.04, 0.38, top + 0.035, b, true); box(0.38, top, a, 0.405, top + 0.06, b, true);
}

// A rack in the playground: part of the room (index.html builds it with the other boxes, before the light is baked)
export function buildRack(world, colliders, look, TEX, rack) {
  const wood = look.mat(0xd0a070, TEX.planks(), { shine: 0.35, hard: 24, stain: 0.45 }), iron = look.mat(0x8a837a, TEX.steel(), { shine: 0.9, hard: 36, stain: 0.35 });
  const bins = new Map([[wood, []], [iron, []]]), { x: X, high } = rack, zm = (rack.z0 + rack.z1) / 2;
  rackBoxes(rack, (x0, y0, z0, x1, y1, z1, isIron, solid) => {
    const g = uvWorld(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), 1);
    bins.get(isIron ? iron : wood).push(g.index ? g.toNonIndexed() : g);
    if (solid) colliders.push({ min: new THREE.Vector3(x0, y0, z0), max: new THREE.Vector3(x1, y1, z1) });
  });
  const group = new THREE.Group();
  group.name = 'WeaponRack';
  for (const [mat, geos] of bins) { const m = new THREE.Mesh(mergeGeometries(geos), mat); m.renderOrder = mat.userData.late ?? 0; group.add(m); }
  const c = document.createElement('canvas'); c.width = 1024; c.height = 176;
  const x = c.getContext('2d');
  x.fillStyle = '#1c1512'; x.fillRect(0, 0, 1024, 176); x.strokeStyle = '#d8a040'; x.lineWidth = 8; x.strokeRect(10, 10, 1004, 156);
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffd77a'; x.font = 'bold 74px monospace'; x.fillText(rack.title, 512, 62);
  x.fillStyle = '#f2e2b0'; x.font = 'bold 34px monospace'; x.fillText(rack.sub ?? 'GRIP: HOLD    TRIGGER: SHOOT    LET GO: THROW', 512, 126);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const k = Math.min(1, (rack.z1 - rack.z0) / 2.2);   // (a short rack has a smaller sign)
  const up = high + (high < 1.5 ? 0.33 : 0.55);   // (the spear and the scythe reach over the second board)
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.1 * k, 0.361 * k), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  sign.position.set(X + 0.012, up, zm); sign.rotation.y = Math.PI / 2;
  const plate = new THREE.Mesh(uvWorld(new THREE.BoxGeometry(0.05, 0.43 * k, 2.18 * k).translate(X - 0.02, up, zm), 1), iron);
  for (const z of [zm - 0.8 * k, zm + 0.8 * k]) group.add(new THREE.Mesh(new THREE.BoxGeometry(0.03, up - high - 0.13, 0.05).translate(X - 0.025, (high + up - 0.13) / 2, z), iron));
  group.add(plate, sign);
  world.add(group);
  return { group };
}
