// How things push each other (Shady, Dec 26: "improve the physics to match that of games like physix sandbox and bonelab ...
// i mean how objects interact with other objects or bodies"; moving yourself is not to feel any different).
//
// One world of solid things, worked out by Rapier (rapier.js + rapier.wasm: every contact between them, with weight, friction and
// stacking). In it are:
//   props      the loose things of a map (props.js): crates, barrels, bricks, balls, what hangs or tips on a hinge. Wood and
//              stone break when a knock is hard enough for them (tough); their pieces are props too
//   items      weapons that were dropped or thrown (weapons/arms.js), in their own shapes
//   apes       every part of every body. How a body hangs together, tears and lies on the map is still the ragdoll in
//              index.html (stepRagdoll); this world only tells it what ran into it. Each part goes in with the speed the
//              ragdoll gave it, and comes out with the speed the things it touched left it, so a body thrown on a stack knocks
//              it over, bodies pile up, and a crate that lands on one pushes it down
//   you        your hands, your body and the weapon in your hand push things, with no more than an arm's force (DRIVE)
// Nothing here moves you, except that what stands still and is big enough can be stood on and pushed off like the map
// (surface(), used by resolveSphere in index.html).
//
// Online: every screen works all of it out by itself. Whoever touched a thing last says where it is until it lies still
// (out() / fromNet(), sent with the poses in net/net.js), and the others' copies are steered there.
import * as THREE from 'three';

export const PHYS = {
  gravity: 9,                  // m/s2 for props and items (the bodies keep the game's own)
  step: 1 / 72, most: 3,       // s of one step, and at most so many a frame
  grab: 0.1,                   // m from a thing's skin a hand still takes it
  arm: 520, twist: 42,         // N and Nm one hand can put into what it holds: a brick follows it exactly, a full barrel hangs behind
  lose: 0.75,                  // m it may be behind the hand before it slips out
  hand: { r: 0.042, m: 3, slow: 24, full: 420, v: [0.35, 1.8] },   // your open hand: its size, weight, and how hard it pushes (N) moving slowly and at speed (m/s)
  slap: 1.1,                   // m/s an open hand has to move to push a body
  body: { r: 0.17, m: 40, full: 520 },                                // your own body
  weapon: { full: 480 },
  stand: { m: 5, side: 38, v: 0.75 },   // kg from which you can stand on it; from which its side stops you; m/s it may move at
  me: 42,                      // kg you weigh on what you stand on
  hurt: { v: 2.4, p: [5, 60] },   // m/s and kg m/s a thing needs to hurt a living ape: the least, and a full blow
  topple: 34,                  // kg m/s that knock a standing dummy off its spot
  foe: { v: 3.2, dmg: [6, 45] },   // a thrown thing hitting a player: m/s, damage
  shove: { from: 3, step: 15, over: 62, fade: 2.2 },   // kg m/s a standing dummy takes from pushes (they fade, a second's part): it sways, stumbles a step, goes over
  break: { from: 0.35, most: 48, burst: 1.5 },          // part of a thing's `tough` a knock needs to hurt it at all; loose pieces about; m/s they fly apart
  swing: 2.6,                  // m/s from which the weapon in your hand hits and doesn't just push
  wake: 0.35,                  // m/s of something near it that wakes a body lying still
  far: 14,                     // m from you: bodies further off are only solid when something moves there
};
// who is in the world, and what each of them runs into (Rapier: member bits << 16 | the bits it meets)
const PROP = 1 << 10, ITEM = 1 << 11, MAP = 1 << 12, HAND = 1 << 13, YOU = 1 << 14, APES = 0x3ff;
const G_ = (member, meets) => ((member << 16) | meets) >>> 0;
const GROUP = {
  map: G_(MAP, PROP | ITEM), prop: G_(PROP, PROP | ITEM | MAP | APES | HAND | YOU), held: G_(PROP, PROP | ITEM | MAP | APES), item: G_(ITEM, PROP | ITEM | MAP | APES),
  hand: G_(HAND, PROP), slap: G_(HAND, PROP | APES), you: G_(YOU, PROP), off: 0,
};
const apeGroup = (id) => { const bit = 1 << (Math.abs(id | 0) % 10); return G_(bit, PROP | ITEM | HAND | (APES & ~bit)); };   // (the parts of one ape don't push each other: its ragdoll does that)
const FELT = 140;                      // N between two things from which the engine tells about it (knocks())
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;

// D: scene, hands, bodies, camera, rig, HOOKS, colliders(), map(), edges() (extra boxes round the map), gravity(), ragFromNodes(body),
// sound(kind, at, loud), pulse, feel, hitApe(body, link, at, dir, k, power), topple(body), foes() (a map's `punch`, or null), net() ({ me, master } or null),
// heft(kind) (how much harder than its weight a weapon hits), dust(kind, at, dir, n), shoved(body, link, dir, k),
// place(hand, position, quaternion) (puts the hand you see somewhere), alone(body) (nothing should push it now)
export function createPhysics(D) {
  let R = null, W = null, events = null, on = false, errors = 0, time = 0, jumps = -1;
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), s1 = new THREE.Vector3(), eye = new THREE.Vector3();
  const ZERO = { x: 0, y: 0, z: 0 };
  const things = new Map();            // key -> prop or item (props: -1, -2, ...; items: their id)
  const byCol = new Map();             // collider handle -> the thing, or { b, L } for a part of an ape
  const sets = new Map();              // map name -> its props' list (props.js)
  const apes = new Map();              // body -> { rag, parts: [{ L, rb, col }], mode }
  let here = null, props = 0, waiting = [];                     // the map whose props are in the world
  const drives = new Map();            // collider handle -> what of yours it is (youIn)
  const bits = [];                     // the pieces of what broke, oldest first
  let cleared = -1e9;                  // when everything was last put back (ms)
  const near = [];                     // props you could be standing on this frame

  // ---------- the map ----------
  let mapRb = null, mapFrom = null, mapCount = -1, mapSum = 0, mapAge = 0;
  const sumOf = (list) => { let t = 0; for (const { min: a, max: b } of list) t += a.x * 3 + a.y * 5 + a.z * 7 + b.x * 11 + b.y * 13 + b.z * 17; return t; };
  function stepMap(dt) {
    const list = D.colliders();
    mapAge += dt;
    if (list === mapFrom && list.length === mapCount && (mapAge < 1 || sumOf(list) === mapSum)) { if (mapAge >= 1) mapAge = 0; return; }
    if (mapRb) W.removeRigidBody(mapRb);
    mapRb = W.createRigidBody(R.RigidBodyDesc.fixed());
    for (const { min: a, max: b } of [...list, ...(D.edges?.() ?? [])]) {
      const x = (b.x - a.x) / 2, y = (b.y - a.y) / 2, z = (b.z - a.z) / 2;
      if (!(x > 1e-4 && y > 1e-4 && z > 1e-4)) continue;
      W.createCollider(R.ColliderDesc.cuboid(x, y, z).setTranslation(a.x + x, a.y + y, a.z + z).setFriction(0.75).setRestitution(0.15).setCollisionGroups(GROUP.map), mapRb);
    }
    mapFrom = list; mapCount = list.length; mapSum = sumOf(list); mapAge = 0;
    for (const T of things.values()) if (T.rb && !T.prop) T.rb.wakeUp();
  }

  // ---------- things ----------
  // shape: [{ t: 'box', h: [x, y, z] } | { t: 'cyl', h, r } | { t: 'ball', r } | { t: 'hull', p: Float32Array }, at?: [x, y, z]]
  // the skin round these points. The engine makes no shape of points that all lie in a plane or on a line (a thin slice cut off a
  // dummy), and only says so with an error once it is used: then it is the box round them
  function hull(p, round = 0) {
    const desc = round ? R.ColliderDesc.roundConvexHull(p, round) : R.ColliderDesc.convexHull(p);
    let raw = null;
    try { raw = desc?.shape.intoRaw(); } catch (e) { /* the box */ }
    if (raw) { desc.shape.intoRaw = () => raw; return desc; }     // (made once, and used by createCollider)
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p[i]); hi[i % 3] = Math.max(hi[i % 3], p[i]); }
    if (!lo.every(Number.isFinite) || !hi.every(Number.isFinite)) return R.ColliderDesc.ball(0.03);
    return R.ColliderDesc.cuboid(...lo.map((a, k) => Math.max(0.008, (hi[k] - a) / 2))).setTranslation(...lo.map((a, k) => (a + hi[k]) / 2));
  }
  function descOf(s) {
    const c = s.t === 'box' ? R.ColliderDesc.roundCuboid(s.h[0] - 0.008, s.h[1] - 0.008, s.h[2] - 0.008, 0.008)
      : s.t === 'cyl' ? R.ColliderDesc.roundCylinder(s.h - 0.01, s.r - 0.01, 0.01)
        : s.t === 'ball' ? R.ColliderDesc.ball(s.r) : hull(s.p, 0.004);
    if (s.at) c.setTranslation(...s.at);
    return c;
  }
  const volume = (s) => (s.t === 'box' ? 8 * s.h[0] * s.h[1] * s.h[2] : s.t === 'cyl' ? 2 * s.h * Math.PI * s.r * s.r : s.t === 'ball' ? 4.19 * s.r ** 3 : s.vol ?? 1);
  function build(T, pos, quat) {
    T.rb = W.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setRotation(quat).setLinearDamping(T.damp ?? 0.05).setAngularDamping(T.spinDamp ?? 0.25).setGravityScale(1).setCcdEnabled(true));
    const all = T.shape.reduce((n, s) => n + volume(s), 0);
    T.cols = T.shape.map((s) => {
      const c = W.createCollider(descOf(s).setMass(T.mass * volume(s) / all).setFriction(T.friction ?? 0.7).setRestitution(T.bounce ?? 0.1).setCollisionGroups(T.prop ? GROUP.prop : GROUP.item).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(FELT), T.rb);
      byCol.set(c.handle, T);
      return c;
    });
    T.v = new THREE.Vector3(); T.was = new THREE.Vector3(); T.knock = 0; T.group = null; T.g1 = 1;
  }
  function unbuild(T) {
    for (const c of T.cols ?? []) byCol.delete(c.handle);
    if (T.rb) W.removeRigidBody(T.rb);
    T.rb = null; T.cols = null; T.joint = null;
  }
  // a map's loose things: called as the map is made, before or after the engine is here
  function addProps(name, list) {
    const base = 1 + 100 * ['playground', 'lobby', 'THE BONE PIT', 'THE MEATWORKS'].indexOf(name);   // (every map's things have keys of their own: a message that comes late can't move another map's)
    list.forEach((p, i) => { p.key = -base - i; p.prop = true; p.held = []; p.owner = null; p.home = { p: p.mesh.position.clone(), q: p.mesh.quaternion.clone() }; p.reach = p.reach ?? reachOf(p.shape); p.harm = 0; });
    sets.set(name, list);
    if (here === name) here = null;
  }
  const reachOf = (shape) => Math.max(...shape.map((s) => v1.fromArray(s.at ?? [0, 0, 0]).length() + (s.t === 'box' ? Math.hypot(...s.h) : s.t === 'cyl' ? Math.hypot(s.h, s.r) : s.r)));
  function enter(name) {
    if (here === name) return;
    for (const p of [...bits]) sweep(p);
    for (const T of [...things.values()]) if (T.prop) { unbuild(T); for (const H of T.held) H.h.thing = null; T.held.length = 0; mend(T); things.delete(T.key); }
    here = name; props = (sets.get(name) ?? []).length;
    for (const p of sets.get(name) ?? []) {
      things.set(p.key, p);
      build(p, p.home.p, p.home.q);
      hinge(p);
      home(p);
    }
  }
  function hinge(p) {
    if (!p.hinge) return;
    const h = p.hinge, w = W.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(...h.at)), data = h.axis ? R.JointData.revolute(ZERO, v(h.arm), v(h.axis)) : R.JointData.spherical(ZERO, v(h.arm));
    if (h.limits) { data.limitsEnabled = true; data.limits = h.limits; }
    p.joint = W.createImpulseJoint(data, w, p.rb, true);
  }
  const v = (a) => ({ x: a[0], y: a[1], z: a[2] });
  function home(p) {
    if (p.broken) { mend(p); build(p, p.home.p, p.home.q); hinge(p); }
    p.harm = 0; p.sure = null;
    for (const H of p.held) H.h.thing = null;
    p.held.length = 0; p.owner = null; p.moved = false; p.aim = null; p.said = true;
    if (!p.rb) return;
    weigh(p);
    p.rb.setTranslation(p.home.p, true); p.rb.setRotation(p.home.q, true); p.rb.setLinvel(ZERO, true); p.rb.setAngvel(ZERO, true);
    p.mesh.position.copy(p.home.p); p.mesh.quaternion.copy(p.home.q); p.mesh.updateMatrixWorld(true);
    p.v.set(0, 0, 0); p.rb.sleep();
  }
  // ---------- breaking ----------
  // T.bits: what it falls into, [{ geo, p, q, shape, mass }] (props.js), each a loose thing of its own from then on. Their keys follow
  // from its own, so every screen means the same piece by one
  const mend = (T) => { T.broken = false; T.tell = 0; T.mesh.visible = true; };
  function sweep(p) {                                           // a piece goes away
    for (const H of p.held) H.h.thing = null;
    p.held.length = 0; unbuild(p); p.mesh.removeFromParent(); things.delete(p.key);
    const i = bits.indexOf(p); if (i >= 0) bits.splice(i, 1);
  }
  function hurt(T, k) { if (T.bits && !T.broken && T.rb && k > 0 && (T.owner === me() || (T.owner == null && master()))) { T.harm += k; if (T.harm >= 1 && !breaking.includes(T)) breaking.push(T); } }
  const breaking = [];
  // in someone else's hand it hangs from what they say; else it falls (T.aim goes in many places, so this is asked every step)
  function weigh(T) { const g = T.aim?.held && !T.held.length ? 0 : 1; if (g !== T.g1) { T.g1 = g; T.rb.setGravityScale(g, true); } }
  function shatter(T, mine = true) {
    if (T.broken || !T.rb || !T.bits) return;
    for (const H of [...T.held]) { release(H.h); if (mine) { D.feel.play(H.h, 'chop', 0.7); D.pulse(H.h, 0.8, 70); } }
    const from = mine ? me() : T.owner, lv = new THREE.Vector3().copy(T.rb.linvel()), av = new THREE.Vector3().copy(T.rb.angvel()), hit = T.hitDir ?? new THREE.Vector3();
    if (lv.length() > 3) lv.multiplyScalar((3 + (lv.length() - 3) * 0.35) / lv.length());   // (breaking took the rest of it)
    show(T);
    unbuild(T);
    T.broken = true; T.mesh.visible = false; T.v.set(0, 0, 0); T.aim = null; T.moved = true; T.said = true; T.tell = mine ? 4 : 0; T.harm = 0;
    while (bits.length && bits.length + T.bits.length > PHYS.break.most) sweep(bits.find((p) => !p.held.length && p.rb?.isSleeping()) ?? bits.find((p) => !p.held.length) ?? bits[0]);
    T.bits.forEach((b, i) => {
      const mesh = new THREE.Mesh(b.geo, T.mesh.material);
      mesh.quaternion.copy(T.mesh.quaternion).multiply(b.q); mesh.position.copy(b.p).applyQuaternion(T.mesh.quaternion).add(T.mesh.position);
      T.mesh.parent.add(mesh); mesh.updateMatrixWorld(true); T.show?.(mesh);
      const p = { key: T.key * 1000 - i, prop: true, piece: true, held: [], owner: from, by: T.by, mesh, kind: T.kind, mass: b.mass, friction: 0.7, bounce: T.kind === 'wood' ? 0.18 : 0.08, spinDamp: 0.5, shape: b.shape, reach: reachOf(b.shape), moved: true, said: false, harm: 0 };
      build(p, mesh.position, mesh.quaternion);
      const r = v5.copy(mesh.position).sub(T.mesh.position), out = v3.copy(r).normalize().multiplyScalar(PHYS.break.burst * (0.6 + 0.8 * Math.random()));
      out.add(lv).add(v2.copy(av).cross(r)).addScaledVector(hit, 1.6 * Math.random());
      p.rb.setLinvel(out, true); p.v.copy(out);
      p.rb.setAngvel(v2.set(rnd(), rnd(), rnd()).multiplyScalar(5), true);
      things.set(p.key, p); bits.push(p);
    });
    D.sound(T.kind === 'wood' ? 'crack' : 'crumble', T.mesh.position, clamp(0.45 + T.mass / 40, 0.5, 1));
    D.dust(T.kind, T.mesh.position, hit, T.mass > 9 ? 16 : 9);
    T.hitDir = null;
  }
  function reset() { waiting.length = 0; later = null; for (const p of [...bits]) sweep(p); breaking.length = 0; cleared = performance.now(); for (const T of things.values()) if (T.prop) home(T); }

  // a weapon let go of (weapons/arms.js): it: { p, v, mesh }, slices: its shape. mine: thrown from here
  function addItem(it, slices, { mass = 2, quat, spin, mine = false, from = null, bounce = 0.12, friction = 0.6 }) {
    if (!on || !slices?.length) return null;
    dropItem(it);
    const T = { key: it.id, item: it, mass, bounce, friction, shape: slices.map((p) => { const b = new THREE.Box3().setFromArray(p).getSize(v1); return { t: 'hull', p: new Float32Array(p), vol: Math.max(1e-6, (b.x + 0.008) * (b.y + 0.008) * (b.z + 0.008)) }; }), held: [], owner: mine ? me() : from, spinDamp: 0.6, moved: true };
    build(T, it.p, quat);
    T.rb.setLinvel(it.v, true); if (spin) T.rb.setAngvel(spin, true);
    T.v.copy(it.v);
    things.set(T.key, T);
    return T;
  }
  function dropItem(it) { const T = things.get(it.id); if (T && !T.prop && T.item === it) { unbuild(T); things.delete(it.id); } it.body = null; }

  // ---------- bodies ----------
  function hullOf(L) {
    const p = new Float32Array(L.samples.length * 3);
    L.samples.forEach((s, i) => { p[i * 3] = s.x; p[i * 3 + 1] = s.y; p[i * 3 + 2] = s.z; });
    return L.samples.length > 3 ? hull(p) : R.ColliderDesc.ball(0.03);
  }
  function makeApe(b) {
    if (b.pinned && !b.stand) D.ragFromNodes(b);
    const A = { rag: b.rag, mode: '', parts: [], group: apeGroup(b.ape.id) };
    for (const L of b.rag.links) {
      const I = L.invI, rb = W.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(L.x.x, L.x.y, L.x.z).setRotation(L.q).setGravityScale(0).setAdditionalMassProperties(L.mass, ZERO, { x: 1 / I.x, y: 1 / I.y, z: 1 / I.z }, { x: 0, y: 0, z: 0, w: 1 }).setCanSleep(true));
      const col = W.createCollider(hullOf(L).setDensity(0).setFriction(0.8).setRestitution(0).setCollisionGroups(A.group).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(FELT), rb);
      const P = { b, L, rb, col, p0: new THREE.Vector3(), v0: new THREE.Vector3(), w0: new THREE.Vector3(), g: 0 };
      byCol.set(col.handle, P); A.parts.push(P);
      L.touch = 0;
    }
    apes.set(b, A);
    return A;
  }
  function unApe(b, A) { for (const P of A.parts) { byCol.delete(P.col.handle); W.removeRigidBody(P.rb); } apes.delete(b); }
  // still: it stands or lies there, like a wall; free: its ragdoll moves it and gets pushed; led: something else says where it is
  const modeOf = (b) => (b.netHeld || b.lodge || b.spit ? 'led' : (b.pinned && !b.stand) || (b.sleeping && !b.primary) ? 'still' : b.pinned || b.drive ? 'led' : 'free');
  function apesIn(dt) {
    const live = new Set();
    for (const b of D.bodies) {
      if (!b.ape || !b.rag || !b.pieces) continue;
      let A = apes.get(b);
      if (A && A.rag !== b.rag) { unApe(b, A); A = null; }
      if (!A) { if (b.obj.position.distanceTo(eye) > PHYS.far) continue; A = makeApe(b); }
      live.add(b);
      const mode = modeOf(b), group = D.alone(b) ? GROUP.off : A.group;
      if (group !== A.now) { A.now = group; for (const P of A.parts) P.col.setCollisionGroups(group); }
      if (mode !== A.mode) {
        A.mode = mode;
        for (const P of A.parts) P.rb.setBodyType(mode === 'still' ? R.RigidBodyType.Fixed : mode === 'led' ? R.RigidBodyType.KinematicVelocityBased : R.RigidBodyType.Dynamic, true);
        A.fresh = true;
      }
      if (mode === 'still' && !A.fresh) { if (b.obj.position.distanceToSquared(A.at) > 1e-6) A.fresh = true; else { for (const P of A.parts) P.L.touch = 0; continue; } }
      if (mode === 'still') (A.at ??= new THREE.Vector3()).copy(b.obj.position);
      for (const P of A.parts) {
        const { L, rb } = P;
        P.lead = mode !== 'free' || L.kin;
        if (mode === 'led' && !A.fresh) {   // (it gets there within the step, so what it runs into is pushed and not jumped over)
          v1.copy(L.x).sub(rb.translation()).divideScalar(dt);
          if (v1.lengthSq() < 400) { rb.setLinvel(v1, true); rb.setAngvel(turnTo(rb.rotation(), L.q, dt, v2), true); P.v0.copy(v1); continue; }
        }
        rb.setTranslation(L.x, false); rb.setRotation(L.q, false);
        if (mode === 'still') continue;
        P.p0.copy(L.x);
        if (mode === 'led') { rb.setLinvel(ZERO, true); rb.setAngvel(ZERO, true); continue; }
        P.g = !P.lead && L.touch > 0 ? D.gravity() : 0;      // (what lies on something is pulled down here instead of in the ragdoll, or it would sink in and come out every frame)
        rb.setGravityScale(P.g / PHYS.gravity, false);
        P.v0.copy(L.v); P.w0.copy(L.w);
        rb.setLinvel(L.v, true); rb.setAngvel(L.w, true);
      }
      A.fresh = false;
    }
    for (const [b, A] of apes) if (!live.has(b)) unApe(b, A);
  }
  function apesOut(dt) {
    for (const [b, A] of apes) {
      if (A.mode !== 'free') continue;
      let met = false;
      for (const P of A.parts) {
        const { L, rb } = P;
        L.touch = Math.max(0, (L.touch ?? 0) - 1);
        if (P.lead) continue;
        const lv = rb.linvel(), av = rb.angvel();
        const dx = lv.x - P.v0.x, dy = lv.y - P.v0.y + P.g * dt, dz = lv.z - P.v0.z;
        if (dx * dx + dy * dy + dz * dz < 1e-6 && (av.x - P.w0.x) ** 2 + (av.y - P.w0.y) ** 2 + (av.z - P.w0.z) ** 2 < 1e-5) { if (P.g) L.v.y -= P.g * dt; continue; }
        L.touch = 4; met = true;
        const t = rb.translation();                          // pushed out of what it was in: that is no speed
        v1.set(t.x, t.y, t.z).sub(P.p0).addScaledVector(v2.set(lv.x, lv.y, lv.z), -dt).clampLength(0, 1.5 * dt);
        L.x.add(v1);
        L.v.set(lv.x, lv.y, lv.z).clampLength(0, 12); L.w.set(av.x, av.y, av.z).clampLength(0, 22);
        if (L.v.lengthSq() < 0.12) { L.v.multiplyScalar(0.94); L.w.multiplyScalar(0.88); }   // (piled up and nearly still: it comes to rest)
      }
      if (met) b.sleeping = false;
    }
  }
  // a body lying still wakes up when something moves right by it (it may be what it lies on, or land on it)
  function wakeApes() {
    for (const [b, A] of apes) {
      if (!b.sleeping || b.pinned || b.netHeld) continue;
      const at = b.obj.position, close = (p, r, sp) => sp > PHYS.wake && p.distanceToSquared(at) < (r + 0.55) ** 2;
      let up = false;
      for (const T of things.values()) if (T.rb && T.mass > 0.5 && !T.rb.isSleeping() && close(T.prop ? T.mesh.position : T.item.p, T.reach ?? 0.3, T.v.length())) { up = true; break; }
      if (!up) for (const [o, B] of apes) if (o !== b && o.ape !== b.ape && B.mode === 'free' && !o.sleeping && B.parts.some((P) => close(P.L.x, 0.05, P.L.v.length()))) { up = true; break; }
      if (up) b.sleeping = false;
    }
  }

  // ---------- what you push with: a few solid things steered to where you really are, with an arm's force and no more ----------
  const drivers = new Map();   // name -> { rb, cols, at, m }
  function driver(name, make, mass) {
    let d = drivers.get(name);
    if (d) return d;
    const rb = W.createRigidBody(R.RigidBodyDesc.dynamic().setGravityScale(0).setCanSleep(false).setCcdEnabled(true));
    d = { rb, cols: make().map((c) => W.createCollider(c.setFriction(0.9).setCollisionGroups(GROUP.off), rb)), m: mass, group: GROUP.off, fresh: true, name, way: new THREE.Vector3() };
    for (const c of d.cols) drives.set(c.handle, d);
    drivers.set(name, d);
    return d;
  }
  function undrive(name) { const d = drivers.get(name); if (d) { for (const c of d.cols) drives.delete(c.handle); W.removeRigidBody(d.rb); drivers.delete(name); } }
  function setGroup(d, g) { if (d.group !== g) { d.group = g; for (const c of d.cols) c.setCollisionGroups(g); } }
  // toward p (and q), at most `force` newtons; the speed it is coming at goes along
  function steer(d, p, q, force, dt) {
    const t = d.rb.translation();
    v1.copy(p).sub(t);
    if (d.fresh || v1.lengthSq() > 0.16) { d.rb.setTranslation(p, true); if (q) d.rb.setRotation(q, true); d.rb.setLinvel(ZERO, true); d.rb.setAngvel(ZERO, true); d.fresh = false; d.way.set(0, 0, 0); return; }
    v1.divideScalar(dt).clampLength(0, 14);
    d.way.copy(v1);                                          // (how fast it wants to go there)
    const lv = d.rb.linvel();
    v2.set(v1.x - lv.x, v1.y - lv.y, v1.z - lv.z).clampLength(0, force * dt / d.m);
    d.rb.setLinvel(v3.set(lv.x + v2.x, lv.y + v2.y, lv.z + v2.z), true);
    if (q) d.rb.setAngvel(turnTo(d.rb.rotation(), q, dt, v3).clampLength(0, 25), true);
  }
  function turnTo(from, to, dt, out) {
    q1.set(-from.x, -from.y, -from.z, from.w).premultiply(to);
    const s = q1.w < 0 ? -1 : 1, l = Math.hypot(q1.x, q1.y, q1.z), a = 2 * Math.atan2(l, q1.w * s);
    return l < 1e-7 ? out.set(0, 0, 0) : out.set(q1.x, q1.y, q1.z).multiplyScalar(s * a / (l * dt));
  }
  const busy = (h) => !!(h.held || h.eye || h.holdingApe || holds(h) || D.HOOKS.handGrip?.(h));
  function youIn(dt, first, h1 = dt) {                                  // first: of this frame's steps
    const jumped = first && jumps !== D.HOOKS.jumps;
    jumps = D.HOOKS.jumps;
    for (const h of D.hands) {
      const d = driver(`hand${h.i}`, () => [R.ColliderDesc.ball(PHYS.hand.r).setMass(PHYS.hand.m)], PHYS.hand.m), H = PHYS.hand;
      d.h = h;
      h.grip.getWorldPosition(v4);
      const sp = d.last && !jumped ? v5.subVectors(v4, d.last).length() / dt : 0;
      (d.last ??= new THREE.Vector3()).copy(v4);
      if (first) d.sp = (d.sp ?? 0) + (Math.min(sp, 12) - (d.sp ?? 0)) * Math.min(1, dt * 30);
      const works = h.source && !D.lost(h) && !D.big() && !busy(h);
      if (!works || jumped || sp > 25) { setGroup(d, GROUP.off); d.fresh = true; }
      else setGroup(d, d.sp > PHYS.slap && !h.squeeze ? GROUP.slap : GROUP.hand);
      steer(d, v4, null, H.slow + (H.full - H.slow) * smooth(d.sp, H.v[0], H.v[1]), h1);
    }
    const y = driver('you', () => [R.ColliderDesc.capsule(0.08, PHYS.body.r).setMass(PHYS.body.m)], PHYS.body.m);
    if (jumped || !D.playing() || D.big()) { setGroup(y, GROUP.off); y.fresh = true; } else setGroup(y, GROUP.you);
    v4.copy(eye).setY(Math.max(D.rig.position.y + 0.26, eye.y - 0.24));
    steer(y, v4, null, PHYS.body.full, h1);
    // the weapon in each hand
    if (!props) { undrive('armL'); undrive('armR'); return; }
    for (const S of ['L', 'R']) {
      const H = D.weapon(S), name = `arm${S}`, was = drivers.get(name);
      if (was && was.of !== H) undrive(name);
      if (!H) continue;
      const slices = D.shapeOf(H.kind);
      if (!slices?.length) continue;
      const d = driver(name, () => slices.map((p) => hull(new Float32Array(p), 0.006).setMass(3 / slices.length)), 3);
      if (!d.of) { d.of = H; d.t = 0; d.h = H.h; d.heft = D.heft(H.kind); }
      if (first) d.t += dt;
      H.mesh.updateWorldMatrix(true, false);
      H.mesh.matrixWorld.decompose(v4, q2, s1);
      if (jumped || d.t < 0.15) d.fresh = true;
      setGroup(d, jumped || d.t < 0.15 ? GROUP.off : GROUP.hand);
      steer(d, v4, q2, PHYS.weapon.full, h1);
    }
  }

  // ---------- things in your hands ----------
  const holds = (h) => h.thing ?? null;
  const local = (T, p, out) => { const t = T.rb.translation(), q = T.rb.rotation(); return out.copy(p).sub(t).applyQuaternion(q1.set(-q.x, -q.y, -q.z, q.w)); };
  // how far p (in the thing's own frame) is from its skin; n: which way is out
  function skin(s, p, n) {
    v5.copy(p); if (s.at) v5.x -= s.at[0], v5.y -= s.at[1], v5.z -= s.at[2];
    if (s.t === 'ball') { const d = v5.length(); n.copy(v5).divideScalar(d || 1); return d - s.r; }
    if (s.t === 'cyl') {
      const r = Math.hypot(v5.x, v5.z), dr = r - s.r, dy = Math.abs(v5.y) - s.h, sy = Math.sign(v5.y) || 1;
      if (dr > 0 && dy > 0) { const d = Math.hypot(dr, dy); n.set(v5.x / r * dr / d, sy * dy / d, v5.z / r * dr / d); return d; }
      if (dr > dy) { n.set(v5.x / (r || 1), 0, v5.z / (r || 1)); return dr; }
      n.set(0, sy, 0); return dy;
    }
    const x = Math.abs(v5.x) - s.h[0], y = Math.abs(v5.y) - s.h[1], z = Math.abs(v5.z) - s.h[2];
    if (x > 0 || y > 0 || z > 0) { n.set(Math.max(0, x) * Math.sign(v5.x), Math.max(0, y) * Math.sign(v5.y), Math.max(0, z) * Math.sign(v5.z)); const d = n.length(); n.divideScalar(d); return d; }
    if (x > y && x > z) n.set(Math.sign(v5.x) || 1, 0, 0); else if (y > z) n.set(0, Math.sign(v5.y) || 1, 0); else n.set(0, 0, Math.sign(v5.z) || 1);
    return Math.max(x, y, z);
  }
  // a grip closes; than: how near something else is that it could take (a board lies flat on the floor, further under your palm: its reach is longer)
  function grab(h, than = Infinity) {
    if (!on || h.thing || D.big()) return false;
    let best = null, bestD = Math.min(PHYS.grab, than);
    for (const T of things.values()) {
      if (!T.prop || !T.rb || T.mesh.position.distanceTo(h.pos) > T.reach + 0.2) continue;
      local(T, h.pos, v4);
      for (const s of T.shape) { const d = skin(s, v4, v3) - (T.piece ? 0.05 : 0); if (d < bestD) { bestD = d; best = T; } }
    }
    if (!best) return false;
    take(best, h);
    D.sound(best.kind, h.pos, 0.35); D.feel.play(h, 'grab', 0.3);
    return true;
  }
  function take(T, h) {
    h.grip.updateWorldMatrix(true, false);
    const t = T.rb.translation(), q = T.rb.rotation(), H = { h, off: new THREE.Matrix4().compose(v1.copy(t), q1.copy(q), s1.set(1, 1, 1)).premultiply(m1.copy(h.grip.matrixWorld).invert()), at: local(T, h.pos, new THREE.Vector3()) };
    // (Bonegrin's bigger hands are never here, so the grip has no scale)
    H.back = new THREE.Matrix4().copy(H.off).invert();
    T.held.push(H); h.thing = T; claim(T);
    T.rb.wakeUp();
    regroup(T);
  }
  function regroup(T) { const g = T.held.length || time < (T.freeAt ?? 0) ? GROUP.held : GROUP.prop; if (g !== T.group) { T.group = g; for (const c of T.cols) c.setCollisionGroups(g); } }
  function release(h, teleporting = false) {
    const T = h.thing;
    if (!T) return false;
    h.thing = null;
    T.held = T.held.filter((H) => H.h !== h);
    if (!T.rb || T.held.length) return true;
    T.by = h; T.freeAt = time + 0.3;                                    // (your own hand doesn't stop it as it leaves)
    if (teleporting) T.rb.setLinvel(ZERO, true);
    else if (!T.joint) {
      const light = clamp(1.25 - T.mass / 60, 0.45, 1.2), lv = T.rb.linvel();   // a brick flies like you threw it, a barrel as fast as you had got it
      v1.copy(h.vel).multiplyScalar(light); if (v1.lengthSq() > lv.x ** 2 + lv.y ** 2 + lv.z ** 2 || T.mass < 12) T.rb.setLinvel(v1.clampLength(0, 14), true);
      if (T.mass < 25) T.rb.setAngvel(v2.copy(h.ang).clampLength(0, 16), true);
    }
    claim(T);
    return true;
  }
  function carry(T, dt, jumped) {
    if (jumped && !T.joint) {                                 // (you turned or came up somewhere else: it comes along)
      m1.multiplyMatrices(T.held[0].h.grip.matrixWorld, T.held[0].off).decompose(v4, q2, s1);
      T.rb.setTranslation(v4, true); T.rb.setRotation(q2, true); T.rb.setLinvel(ZERO, true); T.rb.setAngvel(ZERO, true);
    }
    const n = T.held.length;
    for (const H of T.held) {
      m1.multiplyMatrices(H.h.grip.matrixWorld, H.off).decompose(v4, q2, s1);
      const t = T.rb.translation(), q = T.rb.rotation();
      // where the held spot is and where the hand wants it
      v5.copy(H.at).applyQuaternion(q1.copy(q)).add(t); v3.copy(H.at).applyQuaternion(q2).add(v4);
      H.gap = v3.distanceTo(v5);
      if (H.gap > PHYS.lose && !T.joint || H.gap > 1.3) { H.slip = true; continue; }
      const lv = T.rb.linvel(), av = T.rb.angvel(), r = v5.clone().sub(t);
      v1.copy(v3).sub(v5).multiplyScalar(0.8 / dt).clampLength(0, 12).sub(lv).sub(v2.set(av.x, av.y, av.z).cross(r));   // (the speed the spot is short of)
      v1.y += PHYS.gravity * dt / n;
      v1.multiplyScalar(T.mass / n * (T.joint ? 0.7 : 1)).clampLength(0, PHYS.arm * dt);
      if (n > 1 || T.joint) { T.rb.applyImpulseAtPoint(v1.multiplyScalar(0.75), v5, true); }
      else T.rb.applyImpulse(v1, true);
      if (T.joint) continue;
      const w = turnTo(q, q2, dt, v2).multiplyScalar(0.7).clampLength(0, 20), a = T.rb.angvel(), I = T.mass * T.reach * T.reach * 0.3;
      w.x -= a.x; w.y -= a.y; w.z -= a.z;
      w.multiplyScalar(n > 1 ? 0.35 : 1).clampLength(0, PHYS.twist * dt / I);
      T.rb.setAngvel(v3.set(a.x + w.x, a.y + w.y, a.z + w.z), true);
    }
    for (const H of T.held.filter((x) => x.slip)) { release(H.h, false); D.pulse(H.h, 0.4, 40); }
  }
  // the hand you see stays on what it holds, when that is stopped by something or too heavy to keep up
  function handsOn() {
    for (const h of D.hands) {
      const T = h.thing;
      if (!T) continue;
      const H = T.held.find((x) => x.h === h);
      if (!H || !h.source) { release(h); continue; }
      m2.compose(v4.copy(T.rb.translation()), q2.copy(T.rb.rotation()), s1.set(1, 1, 1)).multiply(H.back).decompose(v4, q2, s1);
      if (v4.distanceTo(v1.setFromMatrixPosition(h.grip.matrixWorld)) > 0.004 || q2.angleTo(h.grip.getWorldQuaternion(q1)) > 0.03) D.place(h, v4, q2);
    }
  }

  // ---------- standing on things ----------
  const firm = (T) => T.prop && T.rb && !T.held.length && T.mass >= PHYS.stand.m && T.v.lengthSq() < PHYS.stand.v ** 2;
  // a ball (your hand, your body) in one of them: pushed out like out of the map's boxes. hit: what the map said
  const sN = new THREE.Vector3(), sP = new THREE.Vector3(), sC = new THREE.Vector3();
  function surface(p, r, hit) {
    if (!near.length) return hit;
    sC.copy(p); if (hit) sC.add(hit.push);
    for (const T of near) {
      if (!T.rb || T.mesh.position.distanceToSquared(sC) > (T.reach + r) ** 2) continue;
      for (const s of T.shape) {
        sP.copy(sC).sub(T.mesh.position).applyQuaternion(q1.copy(T.mesh.quaternion).invert());
        const d = r - skin(s, sP, sN);
        if (d <= 0) continue;
        sN.applyQuaternion(T.mesh.quaternion);
        if (sN.y < -0.15) continue;                              // (nothing loose pushes you down into the floor)
        let out = d;
        if (sN.y < 0.55 && T.mass < PHYS.stand.side && (r < 0.2 || (out -= 0.1) <= 0)) continue;   // (its side: it is pushed away instead; only your body stops there when it can't get away)
        sC.addScaledVector(sN, out);
        hit ??= { push: new THREE.Vector3(), normal: new THREE.Vector3(0, -2, 0) };
        hit.push.addScaledVector(sN, out);
        if (sN.y > hit.normal.y) { hit.normal.copy(sN); hit.prop = T; }
      }
    }
    return hit;
  }
  const loads = [];
  // you lean on it here (k: with how much of your weight)
  function load(T, at, k = 1) { if (T?.rb && loads.length < 4) loads.push({ T, at: at.clone(), k }); }
  const still = (T) => near.includes(T);

  // how deep p is in one of them (n: the way out), for the bits and organs that fall on them (stepBody in index.html). about: those near
  // the bit (nearBy), so its every point doesn't ask all of them
  const abouts = [];
  function nearBy(p, r) {
    abouts.length = 0;
    if (on && things.size) for (const T of things.values()) if (T.prop && T.rb && T.mass > 0.5 && T.mesh.position.distanceToSquared(p) < (T.reach + r) ** 2) abouts.push(T);
    return abouts;
  }
  function inside(p, n, least = 0) {
    let best = least, who = null;
    for (const T of abouts) {
      sP.copy(p).sub(T.mesh.position).applyQuaternion(q1.copy(T.mesh.quaternion).invert());
      for (const s of T.shape) { const d = -skin(s, sP, sN); if (d > best) { best = d; who = T; n.copy(sN).applyQuaternion(T.mesh.quaternion); } }
    }
    inside.depth = best;
    return who;
  }

  // ---------- shots, blasts ----------
  const ray = { t: 0, n: new THREE.Vector3(), T: null };
  // the first thing on the way, nearer than max: { t, n, T } or null
  function cast(o, d, max) {
    if (!on || !things.size) return null;
    let some = false;
    for (const T of things.values()) if (T.rb && T.prop) { some = true; break; }
    if (!some) return null;
    const h = W.castRayAndGetNormal(new R.Ray(o, d), max, true, undefined, G_(0xffff, PROP));
    const T = h && byCol.get(h.collider.handle);
    if (!T) return null;
    ray.t = h.timeOfImpact; ray.n.copy(h.normal); ray.T = T;
    return ray;
  }
  function shot(T, at, d, push) {                              // push in kg m/s
    if (!T?.rb) return;
    claim(T); (T.hitDir ??= new THREE.Vector3()).copy(d); hurt(T, T.tough ? push / T.tough * 1.25 : 0); D.dust(T.kind, at, v2.copy(d).negate(), 5); T.rb.applyImpulseAtPoint(v1.copy(d).multiplyScalar(push), at, true);
    D.sound(T.kind, at, 0.6);
  }
  function blast(p, r, mine) {
    if (!on) return;
    for (const T of things.values()) {
      if (!T.rb) continue;
      const t = T.rb.translation();
      v1.copy(t).sub(p); const d = v1.length(); if (d > r * 1.25) continue;
      const k = 1 - d / (r * 1.25);
      v1.normalize().multiplyScalar(9 * k).y += 4.5 * k;
      T.rb.applyImpulse(v1.multiplyScalar(T.mass * clamp(9 / Math.sqrt(T.mass), 0.7, 1.35)), true);
      T.rb.setAngvel(v2.set(rnd(), rnd(), rnd()).multiplyScalar(14 * k), true);
      if (mine) { claim(T); (T.hitDir ??= new THREE.Vector3()).copy(v1).normalize(); hurt(T, 2.6 * k * k); }
    }
  }
  const rnd = () => Math.random() * 2 - 1;

  // ---------- knocks: what the engine felt between two things in the last step ----------
  const felt = [];
  let feltN = 0;
  const jolt = new Map();                                       // hand -> when it was last shaken
  function shake(h, p) {
    if (!h || p < 1.6 || time - (jolt.get(h) ?? -1) < 0.07) return;
    jolt.set(h, time); D.pulse(h, clamp(p / 34, 0.08, 1), 18 + Math.min(50, p * 1.6));
  }
  function knocks(h) {
    feltN = 0;
    events.drainContactForceEvents((e) => { const f = (felt[feltN] ??= { a: 0, b: 0, p: 0, side: 0 }); f.a = e.collider1(); f.b = e.collider2(); f.p = e.totalForceMagnitude() * h; const F = e.totalForce(); f.side = Math.hypot(F.x, F.z) * h; if (!(f.p >= 0) || !(f.side >= 0)) { return; } feltN++; });
    for (let i = 0; i < feltN; i++) {
      const f = felt[i]; touch(f.a, f.b, f.p, f.side); touch(f.b, f.a, f.p, f.side);
    }
    for (const T of breaking.splice(0, 2)) shatter(T);          // (a blast breaks many at once: a few each step, or the frame would hang)
  }
  // a was knocked by b with p kg m/s (a is a collider of a thing, a body or of yours)
  function touch(a, b, p, side) {
    const A = byCol.get(a), B = byCol.get(b), d = drives.get(b);
    if (!A) return;
    if (A.L) { if (d || B) push(A, B, d, side); return; }
    const swing = d?.heft && d.way.length() > PHYS.swing && time - (d.hitAt ?? -9) > 0.3;
    if (d) {
      shake(d.h, p * 0.8);
      if (swing) {                                              // (a hammer is more than its 3 kg here)
        d.hitAt = time; claim(A);
        v1.copy(d.way).clampLength(0, 9).multiplyScalar(Math.min(d.heft * 3, A.mass * 0.8)); (A.hitDir ??= new THREE.Vector3()).copy(d.way).normalize();
        A.rb.applyImpulseAtPoint(v1, d.rb.translation(), true);
        D.sound(A.kind, d.rb.translation(), clamp(d.way.length() / 9, 0.2, 1)); D.dust(A.kind, v2.copy(d.rb.translation()), v3.copy(A.hitDir).negate(), 5);
        p += v1.length();
      }
    }
    if (A.held.length) for (const H of A.held) if (p > 2.4 * (A.press ?? 0) + 1.2) shake(H.h, p);
    A.press = (A.press ?? 0) + (p - (A.press ?? 0)) * 0.2;
    if (A.tough && d?.name !== 'you') { const k = p / A.tough - PHYS.break.from; if (k > 0) { if (d && d.name !== 'you' && !swing) (A.hitDir ??= new THREE.Vector3()).copy(d.way).normalize(); hurt(A, k); } }
  }
  // something leans on a standing dummy: it sways, stumbles, goes over
  function push(P, B, d, p) {
    const b = P.b, A = apes.get(b);
    if (!A || !b.ape?.lives || b.ape.dead || !(b.pinned || b.drive) || b.netHeld || b.primary || !(p >= 0.4)) return;
    const from = d ? d.rb.translation() : B.L ? B.L.x : B.rb.translation(), way = v1.set(P.L.x.x - from.x, 0, P.L.x.z - from.z);
    if (d) way.addScaledVector(v2.copy(d.way).setY(0), 0.06);
    if (way.lengthSq() < 1e-6) return;
    way.normalize();
    if (!d && !B.held?.length && v2.copy(B.L ? B.L.v : B.v).dot(way) < 0.4) return;   // (it walked into that, or it only leans there)
    (A.lean ??= new THREE.Vector3()).addScaledVector(way, p); A.leanAt = P; A.byMe = !!d || B?.owner === me() || master();
    if (d) shake(d.h, p * 0.6);
  }
  function balance(dt) {
    for (const [b, A] of apes) {
      if (!A.lean) continue;
      const k = A.lean.length(), S = PHYS.shove;
      if (k < 0.3 || !(b.pinned || b.drive) || b.primary) { A.lean = null; continue; }
      if (A.byMe && k > S.from && b.ape && !b.ape.dead && (b.pinned || b.drive)) {
        const dir = v3.copy(A.lean).divideScalar(k).clone();
        if (k > S.over) { A.lean = null; D.shoved(b, A.leanAt.L, dir, 1); fell(b, A.leanAt.L, dir, 1.5); continue; }
        const at = k > S.step ? 0.5 : 0.1 + 0.25 * k / S.step;
        if (time - (A.swayT ?? -9) > 0.45 || (at === 0.5 && A.sway < 0.5)) { A.swayT = time; A.sway = at; D.shoved(b, A.leanAt.L, dir, at); }
      }
      A.lean.multiplyScalar(Math.exp(-S.fade * dt));
    }
  }
  // off its feet, thrown along dir with v m/s
  function fell(b, L0, dir, v) {
    D.topple(b);
    for (const L of b.rag.links) { L.v.copy(dir).multiplyScalar(v * (L === L0 ? 1.3 : 0.85)); L.w.set(dir.z, 0, -dir.x).multiplyScalar(2.2); }
  }

  // ---------- sliding and rolling: quiet little knocks, so many a metre ----------
  function drag(T, dt, up) {
    if (up < 0.45 || T.item) { return; }                          // (nothing under it)
    const sp = Math.hypot(T.v.x, T.v.z);
    if (sp < 0.3) return;
    const av = T.rb.angvel(), round = T.shape[0].t !== 'box' && T.shape[0].t !== 'hull', rolls = round && Math.hypot(av.x, av.z) > sp * 1.5;
    T.way = (T.way ?? 0) + sp * dt;
    if (T.way < (rolls ? 0.16 : 0.055) || time - (T.rasp ?? -1) < 0.045) return;
    T.way = 0; T.rasp = time;
    D.sound(T.kind, T.mesh.position, clamp(sp / 5, 0.03, 0.2) * clamp(0.3 + T.mass / 25, 0.3, 1), rolls ? 0.8 : 1.25);
    for (const H of T.held) D.pulse(H.h, clamp(sp / 9, 0.05, 0.3), 14);
  }

  // it trembles on an edge without getting anywhere: 1.5 s of that and it lies still
  function creeps(T) {
    if (T.held.length || T.aim || T.joint) return false;
    const t = T.rb.translation(), q = T.rb.rotation(), M = (T.mark ??= { p: new THREE.Vector3(1e6, 0, 0), q: new THREE.Quaternion(), t: 0 });
    if (M.p.distanceToSquared(t) > 0.0002 || Math.abs(M.q.x * q.x + M.q.y * q.y + M.q.z * q.z + M.q.w * q.w) < 0.9995) { M.p.copy(t); M.q.copy(q); M.t = time; return false; }
    return time - M.t > 1.5;
  }

  // ---------- hits ----------
  const saidAt = new Map(), cool = new Map();
  function impacts(dt) {
    let sounds = 0;
    for (const T of things.values()) {
      if (!T.rb || T.rb.isSleeping()) { T.v?.set(0, 0, 0); T.quiet = 0; if (T.mark) T.mark.t = time; continue; }   // (its rest starts anew: counted on, the next knock was over before it began)
      const lv = T.rb.linvel(), dv = v1.set(lv.x, lv.y, lv.z).sub(T.was); dv.y += PHYS.gravity * dt;
      drag(T, dt, dv.y / (PHYS.gravity * dt));
      const k = T.held.length ? 0 : dv.length(), was = v2.copy(T.was), speed = was.length();
      T.v.set(lv.x, lv.y, lv.z);
      const av = T.rb.angvel();                               // (at rest a little sooner than the engine would have it)
      T.quiet = !T.held.length && !T.aim && T.v.lengthSq() < 0.0012 && av.x * av.x + av.y * av.y + av.z * av.z < 0.02 ? (T.quiet ?? 0) + dt : 0;
      if (T.quiet > 0.4 || creeps(T)) { T.quiet = 0; T.rb.sleep(); T.v.set(0, 0, 0); continue; }
      if (T.item && k > (T.item.knock ?? 0)) { T.item.knock = k; (T.item.knockN ??= new THREE.Vector3()).copy(dv).normalize(); }
      const met = T.held.length ? T.v.length() > PHYS.hurt.v : k > 0.7;
      if (!met) continue;
      if (k > 0.9 && time - (saidAt.get(T) ?? -1) > 0.12 && sounds < 4) { saidAt.set(T, time); sounds++; D.sound(T.kind ?? 'metal', T.prop ? T.mesh.position : T.item.p, clamp((k - 0.6) / 5, 0.05, 1) * clamp(0.45 + T.mass / 25, 0.5, 1)); }
      if (Math.max(speed, k) < PHYS.hurt.v) continue;
      let P = null;
      for (const c of T.cols) W.contactPairsWith(c, (o) => { const x = byCol.get(o.handle); if (x?.L && !P) W.contactPair(c, o, (m) => { if (m.numContacts() > 0) P = x; }); });
      if (P && (T.owner === me() || (T.owner == null && master()))) strike(T, P, T.held.length ? v3.copy(T.v) : was, T.held.length ? T.v.length() : k);
      else if (P && !P.b.pinned) P.b.sleeping = false;
    }
  }
  function strike(T, P, way, dv) {
    const key = `${T.key}:${P.b.ape.id}`, p = dv * T.mass;
    if (time - (cool.get(key) ?? -9) < 0.45 || p < PHYS.hurt.p[0]) return;
    cool.set(key, time); if (cool.size > 60) cool.delete(cool.keys().next().value);
    const at = v4.copy(T.prop ? T.mesh.position : T.item.p), dir = v5.copy(way).normalize(), k = clamp((p - PHYS.hurt.p[0]) / (PHYS.hurt.p[1] - PHYS.hurt.p[0]), 0, 1);
    D.hitApe(P.b, P.L, at.clone(), dir.clone(), k, T);
    if ((P.b.pinned || P.b.drive) && p > PHYS.topple && !P.b.primary) {
      fell(P.b, P.L, dir.clone(), Math.min(4.5, p / P.b.rag.links.reduce((n, L) => n + L.mass, 0)));
    }
  }
  // a thing you threw against the other players: their shapes are this screen's (the map's own game takes it from there)
  function foes() {
    const X = D.foes();
    if (!X?.on()) return;
    for (const T of things.values()) {
      if (!T.rb || !T.prop || T.owner !== me() || T.v.length() < PHYS.foe.v || T.mass < 0.8) continue;
      const pos = T.mesh.position, r = T.reach * 0.6;
      for (const nr of X.foes()) {
        const key = `${T.key}>${nr}`;
        if (time - (cool.get(key) ?? -9) < 0.8) continue;
        let part = null;
        for (const s of X.shapes(nr)) {
          v1.subVectors(s.b, s.a); const L = v1.lengthSq(), t = L > 1e-9 ? clamp(v2.subVectors(pos, s.a).dot(v1) / L, 0, 1) : 0;
          if (v2.copy(s.a).addScaledVector(v1, t).distanceTo(pos) < s.r + r && (part !== 'head')) part = s.part;
        }
        if (!part) continue;
        cool.set(key, time);
        const k = clamp((T.v.length() * T.mass - 4) / 70, 0, 1), dir = v3.copy(T.v).normalize().clone();
        X.hit(nr, { n: Math.round(PHYS.foe.dmg[0] + (PHYS.foe.dmg[1] - PHYS.foe.dmg[0]) * k), p: part, k }, pos.clone(), dir, T.by ?? D.hands[0]);
        D.sound('flesh', pos, 0.4 + 0.6 * k);
        T.rb.setLinvel(v1.copy(T.v).multiplyScalar(-0.15), true);
      }
    }
  }

  // ---------- online ----------
  const me = () => D.net()?.me ?? 0, master = () => { const n = D.net(); return !n || n.master === n.me; };
  function claim(T) {                                           // yours: you say where it is from now on
    if (T.owner !== me() && T.aim?.held && time - T.aim.t < 0.4) return;   // (it is in somebody's hand)
    T.owner = me(); T.aim = null; T.moved = true; T.said = false;
  }
  // Something nobody has their hands on was knocked about here and not where it counts (at the room's first ape, or whoever last moved it):
  // once it lies still it goes back to where they said it is
  function settle(T, dt) {
    const at = T.sure ?? (T.piece ? null : T.home);
    if (!at || T.owner != null || !T.rb.isSleeping()) { T.lost = 0; return; }
    if (at.p.distanceToSquared(T.rb.translation()) < 0.0004) return;
    if ((T.lost = (T.lost ?? 0) + dt) < 0.6) return;
    T.lost = 0; T.rb.setTranslation(at.p, false); T.rb.setRotation(at.q, false); T.rb.sleep(); show(T);
  }
  function owners(dt) {
    for (const d of drivers.values()) if (d.group !== GROUP.off) for (const c of d.cols) W.contactPairsWith(c, (o) => { const T = byCol.get(o.handle); if (T?.prop && T.owner !== me() && !T.rb.isSleeping()) W.contactPair(c, o, (m) => { if (m.numContacts() > 0) claim(T); }); });
    const sees = !master();
    for (const T of things.values()) {
      if (T.rb && T.prop && sees) settle(T, dt);
      if (T.held.length && T.owner !== me()) claim(T);           // (you took it while it was in their hand: yours when they let go)
      if (!T.rb || T.rb.isSleeping()) continue;
      T.moved = true; T.said = false;
      if (T.owner !== me()) { if (T.owner != null && time - (T.aim?.t ?? -9) > 2) T.owner = null; continue; }
      for (const c of T.cols) W.contactPairsWith(c, (o) => { const X = byCol.get(o.handle); if (X?.rb && X.cols && X.owner == null && X.v.lengthSq() > 0.02) claim(X); });
    }
  }
  const mm = (x) => Math.round(x * 1000), q4 = (x) => Math.round(x * 1e4), cm = (x) => Math.round(x * 100);
  function pack(T, state) {
    const t = T.rb.translation(), q = T.rb.rotation(), l = T.rb.linvel(), a = T.rb.angvel();
    return [T.key, state, mm(t.x), mm(t.y), mm(t.z), q4(q.x), q4(q.y), q4(q.z), q4(q.w), ...(state === 1 ? [] : [cm(l.x), cm(l.y), cm(l.z), cm(a.x), cm(a.y), cm(a.z)])];
  }
  let turn = 0;
  // what to send now: yours that move (and once more when they have come to rest). At most 14 a time, one after the other
  function out() {
    if (!on) return null;
    const list = [], msg = [];
    for (const T of things.values()) if (T.tell > 0) { T.tell--; msg.push(gone(T)); }   // (it broke: said a few times, one may get lost)
    for (const T of things.values()) if (T.rb && !T.said && (T.owner === me() || (T.owner == null && master()))) list.push(T);
    if (!list.length) return msg.length ? msg : null;
    const n = Math.min(14, list.length);
    for (let i = 0; i < n; i++) {
      const T = list[(turn + i) % list.length], done = T.rb.isSleeping();
      msg.push(pack(T, done ? 1 : T.held.length ? 2 : 0));
      if (done) { T.said = true; T.owner = null; T.sure = { p: new THREE.Vector3().copy(T.rb.translation()), q: new THREE.Quaternion().copy(T.rb.rotation()) }; }
    }
    turn += n;
    return msg;
  }
  const gone = (T) => { const t = T.mesh.position, q = T.mesh.quaternion; return [T.key, 3, mm(t.x), mm(t.y), mm(t.z), q4(q.x), q4(q.y), q4(q.z), q4(q.w)]; };
  const all = () => [...things.values()].filter((T) => T.prop && T.moved && (T.rb || T.broken)).map((T) => (T.broken ? gone(T) : pack(T, 1)));   // for someone who joins
  // how everything lies, told to someone who has just come in. What is on another of the mode's maps waits until you get there
  let later = null;
  function catchUp(list, from) {
    if (!Array.isArray(list)) return;
    cleared = -1e9;                                             // (what is broken there is no late message from before a reset)
    later = [list, from];
    if (on && here === D.map()) fromNet(...later);
  }
  function fromNet(list, from) {
    if (!Array.isArray(list)) return;
    if (!on || here !== D.map()) { waiting.push([list, from]); if (waiting.length > 200) waiting.splice(1, 1); return; }   // (the first one says how everything lies when you join)
    for (const e of list) {
      if (!Array.isArray(e) || e.length < (e[1] === 1 || e[1] === 3 ? 9 : 15) || !e.every(Number.isFinite)) continue;
      const whole = things.get(e[1] === 3 ? e[0] : Math.trunc(e[0] / 1000));   // (a piece of something that is still whole here: that broke too)
      if (whole?.bits && !whole.broken && (e[1] === 3 || (e[0] <= -1000 && !things.has(e[0]))) && performance.now() - cleared > 300) {
        whole.owner = from;
        if (e[1] === 3) { whole.rb.setTranslation(v1.set(e[2], e[3], e[4]).divideScalar(1000), true); whole.rb.setRotation(q2.set(e[5], e[6], e[7], e[8]).normalize(), true); }
        shatter(whole, false);
      }
      const T = things.get(e[0]);
      if (!T?.rb || e[1] === 3) continue;
      const state = e[1], held = state === 2;
      if (T.owner === me() && from !== me()) {                  // both of you at it: whoever holds it, else the lower number
        if (T.held.length ? !(held && from < me()) : !held && me() < from && !T.rb.isSleeping()) continue;
        for (const H of [...T.held]) release(H.h, true);
      }
      T.owner = from; T.moved = true; T.said = true;
      const p = new THREE.Vector3(e[2], e[3], e[4]).divideScalar(1000), q = new THREE.Quaternion(e[5], e[6], e[7], e[8]).normalize();
      T.sure = { p, q };
      if (state === 1) { T.aim = null; weigh(T); T.rb.setTranslation(p, true); T.rb.setRotation(q, true); T.rb.setLinvel(ZERO, true); T.rb.setAngvel(ZERO, true); T.rb.sleep(); T.owner = null; T.v.set(0, 0, 0); show(T); continue; }
      T.aim = { p, q, v: new THREE.Vector3(e[9], e[10], e[11]).divideScalar(100), w: new THREE.Vector3(e[12], e[13], e[14]).divideScalar(100), t: time, held };
      if (p.distanceTo(T.rb.translation()) > 0.8) { T.rb.setTranslation(p, true); T.rb.setRotation(q, true); }
      T.rb.setLinvel(T.aim.v, true); T.rb.setAngvel(T.aim.w, true);
    }
  }
  function follow(T, dt) {                                      // someone else's: on to where they say it is by now
    const A = T.aim, age = time - A.t;
    if (age > 0.6) { T.aim = null; weigh(T); return; }
    const t = T.rb.translation(), k = A.held ? 9 : 5;
    v1.copy(A.p).addScaledVector(A.v, Math.min(age, 0.15)); if (!A.held) v1.y -= 0.5 * PHYS.gravity * Math.min(age, 0.15) ** 2 * (Math.abs(A.v.y) > 0.4 ? 1 : 0);
    v1.sub(t).multiplyScalar(k);
    const lv = T.rb.linvel(), f = Math.min(1, dt * 14);
    if (A.held) T.rb.setLinvel(v2.copy(A.v).add(v1), true);
    else T.rb.setLinvel(v2.set(lv.x + v1.x * f, lv.y + v1.y * f, lv.z + v1.z * f), true);
    turnTo(T.rb.rotation(), A.q, 1 / k, v3).clampLength(0, 8);
    if (A.held || age < 0.05) T.rb.setAngvel(v3.add(A.w), true);
  }

  // ---------- a frame ----------
  function show(T) {
    const t = T.rb.translation(), q = T.rb.rotation();
    if (T.prop) { T.mesh.position.set(t.x, t.y, t.z); T.mesh.quaternion.set(q.x, q.y, q.z, q.w); T.mesh.updateMatrixWorld(true); T.onMove?.(T); }
    else if (T.item) T.item.p.set(t.x, t.y, t.z), T.item.mesh.position.copy(T.item.p), T.item.mesh.quaternion.set(q.x, q.y, q.z, q.w);
  }
  function step(dt) {
    if (!on || !(dt > 0)) return;
    try { work(dt); } catch (e) { if (!errors++) console.error('FRAME ERROR physics', e?.stack ?? e); if (errors > 5) { on = false; for (const h of D.hands) h.thing = null; near.length = 0; } }
  }
  function work(dt) {
    time += dt;
    D.camera.getWorldPosition(eye);
    stepMap(dt);
    if (here !== D.map()) { enter(D.map()); if (later) fromNet(...later); }
    if (waiting.length) for (const w of waiting.splice(0)) fromNet(...w);
    const n = Math.min(PHYS.most, Math.max(1, Math.round(dt / PHYS.step))), h = dt / n;
    W.timestep = h;
    for (const { T, at, k } of loads) if (T.rb) T.rb.applyImpulseAtPoint(v1.set(0, -PHYS.me * PHYS.gravity * dt * k, 0), at, true);
    loads.length = 0;
    wakeApes();
    for (let i = 0; i < n; i++) {
      const jumped = !i && jumps !== D.HOOKS.jumps;
      youIn(dt, !i, h);
      for (const T of things.values()) {
        if (!T.rb) continue;
        if (T.prop) regroup(T);
        weigh(T);
        if (T.held.length) carry(T, h, jumped); else if (T.aim) follow(T, h);
        if (!T.rb.isSleeping()) T.was.copy(T.rb.linvel()); else T.was.set(0, 0, 0);
      }
      apesIn(h);
      W.step(events);
      knocks(h);
      impacts(h);
      apesOut(h);
    }
    balance(dt);
    near.length = 0;
    for (const T of things.values()) {
      if (!T.rb) continue;
      if (!T.rb.isSleeping() || T.item) show(T);
      const t = T.rb.translation();
      if (t.y < -4 || !Number.isFinite(t.x + t.y + t.z)) { if (T.piece) sweep(T); else if (T.prop) home(T); else T.rb.setTranslation({ x: eye.x, y: 0.3, z: eye.z }, true); continue; }
      if (firm(T) && T.mesh.position.distanceTo(eye) < T.reach + 2.2) near.push(T);
    }
    handsOn();
    foes();
    owners(dt);
  }
  // the engine comes in while you are in the lobby; until then things lie where they are and dropped weapons fall the old way
  const ready = import('./rapier.js').then(async (m) => {
    await m.init();
    R = m; W = new R.World({ x: 0, y: -PHYS.gravity, z: 0 });
    W.numSolverIterations = 6;
    events = new R.EventQueue(true);
    on = true;
  }).catch((e) => console.warn('no physics engine', e));

  return {
    PHYS, ready, step, addProps, reset, addItem, dropItem, grab, release, holds, surface, still, load, cast, shot, blast, out, all, fromNet, catchUp, things, apes, sets, take, nearBy, inside, shatter, hurt, bits,
    get on() { return on; }, get world() { return W; }, get near() { return near; },
    get time() { return time; },
  };
}
