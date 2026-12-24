// How much gore may be moving at once, so the frames keep coming in the headset (Shady, Dec 23: "Use object pooling for
// blood decals and particles, and limit active physics-enabled gibs to prevent frame drops in VR").
//
// Everything that flies, drips or stains has a fixed number of slots, made at load; when they are full the oldest one is
// used again. New kinds of gore take their number from here, or go through gore/blood.js and gore/gibs.js.
// Torn-off parts are never deleted: all of them can lie about. Only how many are worked out in full at the same time
// is limited (createLoose), and what lies on the floor beyond that comes to rest sooner.
import * as THREE from 'three';

export const LIMITS = {
  drops: 3000,      // drops of blood in the air
  puffs: 28,        // puffs of mist
  stains: 600,      // blood on floors and walls
  marks: 110,       // bullet holes and blade marks on the map (look/marks.js)
  gibs: 40,         // bits of meat
  webs: 72,         // thin skins between the organs of open bodies (gore/hold.js)
  loose: 26,        // moving parts of torn bodies worked out in full (a whole body is 8 or so)
  looseSlow: 14,    // the same when the frame rate has dropped (look/surface.js: the cheaper mode)
  rest: 0.05,       // s between looks for whether the bone of a part that nobody threw goes into a body (a thrown one looks every frame)
};

// D: bodies, eye(out) -> where you look from, slow() -> has the frame rate dropped?
// Once a frame: b.thrift = true for the torn bodies beyond the limit. The nearest ones to you come first, and what is
// in a hand, on a blade or stuck in something is always worked out in full, and so is a dummy that moves by itself.
export function createLoose(D) {
  const eye = new THREE.Vector3(), list = [];
  const state = { full: 0, thrift: 0 };
  function step() {
    list.length = 0;
    let room = D.slow() ? LIMITS.looseSlow : LIMITS.loose;
    state.full = state.thrift = 0;
    for (const b of D.bodies) {
      if (!b.rag) continue;
      b.thrift = false;
      if (b.sleeping || b.netHeld || (b.pinned && !b.stand)) continue;
      if (b.primary || b.secondary || b.lodge || b.spit || b.stabPins || b.pinned || b.drive) { room -= b.rag.links.length; state.full++; continue; }
      list.push(b);
    }
    if (!list.length) return;
    D.eye(eye);
    for (const b of list) b.looseD = b.obj.position.distanceToSquared(eye);
    list.sort((a, b) => a.looseD - b.looseD);
    for (const b of list) {
      room -= b.rag.links.length;
      b.thrift = room < 0;
      if (b.thrift) state.thrift++; else state.full++;
    }
  }
  return { step, state };
}

// Which boxes are near a point, without going through all of the map's. The floor of the map is cut into squares, each
// with the boxes that reach over it or come within PAD of it, in the map's own order; boxes as big as a room are in
// every square.
const CELL = 0.75, WIDE = 160, PAD = 0.6;
export function createBoxFinder() {
  let from = null, count = -1, sum = 0, age = 0, x0 = 0, z0 = 0, nx = 0, nz = 0, cells = [], none = [];
  const sumOf = (boxes) => { let t = 0; for (const { min: a, max: b } of boxes) t += a.x * 3 + a.y * 5 + a.z * 7 + b.x * 11 + b.y * 13 + b.z * 17; return t; };
  function build(boxes) {
    from = boxes; count = boxes.length; sum = sumOf(boxes); age = 0;
    const small = [], order = new Map();
    none = [];
    let x1 = -Infinity, z1 = -Infinity;
    x0 = z0 = Infinity;
    boxes.forEach((c, i) => {
      order.set(c, i);
      if (((c.max.x - c.min.x) / CELL + 1) * ((c.max.z - c.min.z) / CELL + 1) > WIDE) { none.push(c); return; }
      small.push(c);
      x0 = Math.min(x0, c.min.x - PAD); z0 = Math.min(z0, c.min.z - PAD); x1 = Math.max(x1, c.max.x + PAD); z1 = Math.max(z1, c.max.z + PAD);
    });
    nx = small.length ? Math.floor((x1 - x0) / CELL) + 1 : 0; nz = small.length ? Math.floor((z1 - z0) / CELL) + 1 : 0;
    cells = new Array(nx * nz).fill(none);
    for (const c of small) {
      const a = Math.floor((c.min.x - PAD - x0) / CELL), b = Math.floor((c.max.x + PAD - x0) / CELL), d = Math.floor((c.min.z - PAD - z0) / CELL), e = Math.floor((c.max.z + PAD - z0) / CELL);
      for (let i = a; i <= b; i++) for (let k = d; k <= e; k++) {
        const n = i * nz + k;
        if (cells[n] === none) cells[n] = none.slice();
        cells[n].push(c);
      }
    }
    for (const l of cells) if (l !== none) l.sort((a, b) => order.get(a) - order.get(b));
  }
  return {
    pad: PAD,
    // once a frame. Now and then: has a box been moved? (some are when their model comes in)
    step(dt) { if ((age += dt) > 1) { age = 0; if (from && sumOf(from) !== sum) from = null; } },
    near(boxes, x, z) {
      if (boxes !== from || boxes.length !== count) build(boxes);
      const i = Math.floor((x - x0) / CELL), k = Math.floor((z - z0) / CELL);
      return i >= 0 && k >= 0 && i < nx && k < nz ? cells[i * nz + k] : none;
    },
  };
}
