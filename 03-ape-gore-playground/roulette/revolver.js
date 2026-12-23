// The gun on the roulette table: a big cartoon revolver made of brass and bone, a little ape skull on its butt. Its drum is
// a piece of its own and turns a sixth with every pull. Same frame as the other guns (weapons/models.js): it points
// down -z, its top is +y, the origin is the middle of the fist. The ring round the muzzle shows if it points where it should.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

export const MUZZLE = new THREE.Vector3(0, 0.075, -0.235), DRUM_Y = 0.062;
const BRASS = 0xd09a34, IRON = 0x34353c, STEEL = 0xaeb2b8, BONE = 0xeadfc2, RED = 0xa8241e, DARK = 0x120c0a;

function part(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return toCreasedNormals(g, 1);
}
const cyl = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n), bx = (x, y, z) => new THREE.BoxGeometry(x, y, z), H = Math.PI / 2;

export function createRevolver(metalMat, matteMat) {
  const g = new THREE.Group(), drum = new THREE.Group(), hammer = new THREE.Group();
  g.name = 'Roulette_revolver';
  const metal = [part(cyl(0.021, 0.024, 0.15, 10), IRON, 0, 0.075, -0.155, H), part(cyl(0.029, 0.026, 0.026, 12), BRASS, 0, 0.075, -0.222, H), part(cyl(0.013, 0.013, 0.003, 12), DARK, 0, 0.075, -0.2352, H),
    part(bx(0.024, 0.02, 0.13), BRASS, 0, 0.042, -0.15), part(bx(0.026, 0.016, 0.13), BRASS, 0, 0.111, -0.03), part(bx(0.032, 0.086, 0.034), BRASS, 0, 0.066, 0.036), part(bx(0.03, 0.02, 0.1), BRASS, 0, 0.012, -0.024), part(bx(0.03, 0.09, 0.012), BRASS, 0, 0.062, -0.083),
    part(new THREE.TorusGeometry(0.023, 0.005, 6, 12, Math.PI), BRASS, 0, 0.004, -0.038, 0, H, Math.PI), part(bx(0.008, 0.024, 0.008), STEEL, 0, -0.004, -0.032, 0.3), part(bx(0.007, 0.018, 0.018), BRASS, 0, 0.108, -0.212)];
  const drumParts = [part(cyl(0.04, 0.04, 0.074, 18), STEEL, 0, 0, 0, H), part(cyl(0.012, 0.012, 0.082, 8), BRASS, 0, 0, 0, H)];
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; drumParts.push(part(cyl(0.0095, 0.0095, 0.0765, 8), DARK, Math.cos(a) * 0.026, Math.sin(a) * 0.026, 0, H), part(cyl(0.009, 0.009, 0.05, 6), IRON, Math.cos(a + 0.52) * 0.0405, Math.sin(a + 0.52) * 0.0405, -0.006, H)); }
  const grip = new THREE.CapsuleGeometry(0.019, 0.07, 4, 10).scale(0.95, 1, 1.25);
  const matte = [part(grip, BONE, 0, -0.03, 0.038, -0.42), part(new THREE.SphereGeometry(0.03, 12, 9).scale(0.95, 0.95, 1), BONE, 0, -0.088, 0.066), part(bx(0.026, 0.018, 0.022), BONE, 0, -0.108, 0.078)];
  for (const s of [-1, 1]) matte.push(part(new THREE.SphereGeometry(0.0085, 8, 6), DARK, s * 0.012, -0.087, 0.09), part(bx(0.003, 0.009, 0.002), DARK, s * 0.005, -0.11, 0.0895), part(cyl(0.006, 0.006, 0.004, 8), RED, s * 0.0185, -0.02, 0.034, 0, 0, H));
  g.add(new THREE.Mesh(mergeGeometries(metal), metalMat), new THREE.Mesh(mergeGeometries(matte), matteMat));
  drum.add(new THREE.Mesh(mergeGeometries(drumParts), metalMat)); drum.position.set(0, DRUM_Y, -0.032);
  hammer.add(new THREE.Mesh(mergeGeometries([part(bx(0.013, 0.036, 0.014), STEEL, 0, 0.018, 0, 0.25), part(bx(0.02, 0.008, 0.018), STEEL, 0, 0.036, 0.014)]), metalMat)); hammer.position.set(0, 0.1, 0.045);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.004, 6, 20), new THREE.MeshBasicMaterial({ color: 0xc03020, toneMapped: false }));
  ring.position.set(0, MUZZLE.y, MUZZLE.z + 0.012);
  g.add(drum, hammer, ring);
  return { mesh: g, drum, hammer, ring };
}
