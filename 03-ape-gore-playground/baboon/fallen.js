// The apes that didn't make it: a few dead ones lie about on the monster maps (each map says where: `fallen`). Take an
// arm off one if you lost yours (gore/graft.js), or lie down next to one and play dead (playdead.js).
// The same ones lie there on every screen: same places, coats and numbers (ids from 400000), so what is done to one of
// them goes over the net like any body. One is laid out at a time, so a new round doesn't stop the frame.
import * as THREE from 'three';

const FIRST = 400000, EVERY = 0.2;
const COATS = [0x7a4a2c, 0x8a6a3a, 0x5a5c66, 0x6a3a34, 0x3f5a50, 0x57486e, 0x9a5a2a];
const isTorso = (p) => p.name.startsWith('torso');

export function createFallen(G) {
  const queue = [], _v = new THREE.Vector3();
  let t = 0;
  const mine = (b) => b.ape?.id >= FIRST && b.ape.id < FIRST + 1000;
  // clear away what is left of the last ones and lay them out again (map i of the maps)
  function lay(map, i) {
    clear();
    (map.fallen ?? []).forEach(([x, z, yaw], k) => queue.push({ map, x, z, yaw, k, id: FIRST + i * 10 + k }));
    t = 0;
  }
  function clear() {
    queue.length = 0;
    for (const b of G.bodies.filter(mine)) if (!b.primary && !b.secondary) { G.disposeApe(b); G.removeBody(b); }
  }
  function step(dt) {
    if (!queue.length || (t -= dt) > 0) return;
    t = EVERY;
    put(queue.shift());
  }
  function put({ map, x, z, yaw, k, id }) {
    if (G.bodies.some((b) => b.ape?.id === id)) return;   // (somebody still carries what is left of it)
    const g = map.groundAt(x, z, 1.5), b = G.spawnApe(x, g, z, id, { yaw, color: COATS[(id * 7) % COATS.length] });
    // on its back or its side, just above the ground
    b.obj.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(k % 3 === 1 ? 1.45 : -1.45, 0, k % 3 === 2 ? 0.7 : -0.25)));
    b.obj.position.y = g + 0.26;
    b.obj.updateMatrixWorld(true);
    G.wounds.kill(b);
    b.spasm = 0;
    G.addDecal(x, g, z, 0.45 + (k % 3) * 0.12, { grow: 0.5, angle: yaw });
    const part = (n) => b.pieces.find((p) => p.name === n), off = [['upperarm_R', 'torso_R'], null, ['upperarm_L', 'torso_L'], ['head_L', 'torso_L']][k % 4];
    if (off) G.ripApe(b, null, null, part(off[0]), part(off[1]), { remote: true, quiet: true });   // (one is missing something: it lies next to it)
  }
  // the dead ape (anybody's) with its body nearest to a point, within r m along the ground; or null
  function near(at, r) {
    let best = null, bd = r;
    for (const b of G.bodies) {
      if (!b.ape?.dead || !b.pieces) continue;
      const p = b.pieces.find(isTorso);
      if (!p) continue;
      p.node.getWorldPosition(_v);
      const d = Math.hypot(_v.x - at.x, _v.z - at.z);
      if (d < bd && Math.abs(_v.y - at.y) < 1) { bd = d; best = b; }
    }
    return best;
  }
  return { lay, clear, step, near, get left() { return queue.length; } };
}
