// The wall run's practice wall (Shady, Dec 22: "make the model be able to lucio run"): hand prints and arrows
// painted along the playground's back wall, spaced like the slaps of a run (move/wallrun.js), and a sign over
// where you start that says how. Paint only: nothing to bump into, one draw for the paint and one for the sign.
import * as THREE from 'three';

const UNIT = 5, HIGH = 1.7, PX = 1024;                 // m of wall and px per piece of the pattern: four slaps
const PAINT = '#e6c478';

function seeded(s) { return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

// an ape's hand (two fingers and a thumb), fingers up and leaning the way you run; s: 1 a right hand, -1 a left
function print(x, px, py, s, R) {
  x.save();
  x.translate(px, py); x.rotate(0.32); x.scale(1.2 * s, 1.2);
  x.lineCap = 'round'; x.strokeStyle = x.fillStyle = PAINT;
  x.beginPath(); x.ellipse(0, 8, 21, 25, 0, 0, 7); x.fill();
  for (const [x0, y0, x1, y1, w] of [[-9, -14, -14, -56, 19], [11, -14, 15, -54, 19], [-18, 6, -44, -14, 17]]) { x.lineWidth = w; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); }
  x.restore();
  for (let i = 0; i < 4; i++) {   // the paint ran down
    const dx = px - 18 + R() * 36, l = 14 + R() * 44;
    x.strokeStyle = PAINT; x.lineCap = 'round'; x.lineWidth = 2.5 + R() * 2.5;
    x.beginPath(); x.moveTo(dx, py + 14); x.lineTo(dx, py + 28 + l); x.stroke();
  }
}

function paint() {
  const c = document.createElement('canvas');
  c.width = PX; c.height = Math.round(PX * HIGH / UNIT);
  const x = c.getContext('2d'), R = seeded(77), W = c.width, H = c.height;
  for (let i = 0; i < 4; i++) print(x, W * (i + 0.5) / 4, H * (i % 2 ? 0.36 : 0.5), i % 2 ? 1 : -1, R);
  x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = PAINT; x.lineWidth = 11;   // the way to run
  for (let i = 0; i < 4; i++) for (const d of [-13, 13]) { const cx = W * ((i + 1) % 4 || 4) / 4 - (i === 3 ? W * 0.02 : 0) + d, cy = H * 0.45; if (i === 3 && d > 0) continue; x.beginPath(); x.moveTo(cx - 9, cy - 20); x.lineTo(cx + 9, cy); x.lineTo(cx - 9, cy + 20); x.stroke(); }
  // old paint: flaked off in small bits, thin where the wall is rough
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 2600; i++) { x.globalAlpha = 0.25 + R() * 0.75; x.beginPath(); x.ellipse(R() * W, R() * H, 0.6 + R() * R() * 5, 0.5 + R() * 2.2, R() * 6.3, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

function signTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 200;
  const x = c.getContext('2d');
  x.fillStyle = '#1c1512'; x.fillRect(0, 0, 1024, 200); x.strokeStyle = '#d8a040'; x.lineWidth = 8; x.strokeRect(10, 10, 1004, 180);
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffd77a'; x.font = 'bold 78px monospace'; x.fillText('WALL RUN >>>', 512, 70);
  x.fillStyle = '#f2e2b0'; x.font = 'bold 34px monospace'; x.fillText('JUMP ALONG THE WALL, THEN SLAP IT:', 512, 124); x.fillText('LEFT, RIGHT, LEFT, RIGHT', 512, 162);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// wall: { x0 -> x1: where the run starts and ends, z: the wall's face, n: which way it looks along z (-1 or 1) }
export function buildWallTrail(world, { x0, x1, z, n, y = 0.55, sign = 2.75 }) {
  const long = Math.abs(x1 - x0), yaw = n < 0 ? Math.PI : 0, group = new THREE.Group();
  group.name = 'WallRunTrail';
  const geo = new THREE.PlaneGeometry(long, HIGH), uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * long / UNIT);
  const trail = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: paint(), color: 0xffffff, emissive: 0x4a3a1c, transparent: true, opacity: 0.95, depthWrite: false }));
  trail.position.set((x0 + x1) / 2, y + HIGH / 2, z + n * 0.012); trail.rotation.y = yaw;
  trail.renderOrder = 3;   // (after the wall)
  const board = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6 * 200 / 1024), new THREE.MeshBasicMaterial({ map: signTexture(), toneMapped: false }));
  const to = Math.sign(x1 - x0);
  board.position.set(x0 + to * 1.6, sign, z + n * 0.03); board.rotation.y = yaw;
  group.add(trail, board);
  world.add(group);
  return { group };
}
