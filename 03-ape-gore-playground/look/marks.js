// What a shot or a blade leaves on the map (Shady, Dec 23: "use projected decals on character meshes and nearby
// environments so wounds, slashes, and bullet holes appear exactly where the impact occurred"). The ones in bodies are
// in gore/holes.js.
//
// A mark is projected onto what you really see there: the triangles of the walls, floors and props round the spot are
// cut to the mark's square, so it bends round a corner and never hangs in the air past an edge.
//
// It is drawn as "how much darker or brighter": what is behind it times 0 to 2. So it takes the light, shadow and
// colour of whatever it is on, on every map, and costs no light of its own.
//
// All marks are one draw with room for MAX, made once; a new one takes the oldest one's place.
import * as THREE from 'three';
import { LIMITS } from '../gore/limits.js';

const MAX = LIMITS.marks, VERTS = 90;                 // marks; corners each
const WIDE = 4.2, DEEP = 0.09;               // the square round a hole, x its size; m in front of and behind the spot
const BLADE = 0.0032, SIDE = 5;              // m, half as wide as a blade's groove is; the strip round it, x that
const LIFT = 0.0015, REACH = [0.45, 0.6];    // m; how far before and past the solid box the surface you see is looked for
export const STONE = 0, METAL = 1, WOOD = 2, SOFT = 3;
const KIND = { steel: METAL, tread: METAL, stripe: METAL, planks: WOOD, crate: WOOD, bark: WOOD, sand: SOFT, mud: SOFT, cloth: SOFT, belt: SOFT };
const kindOf = (m) => KIND[m.map?.name] ?? STONE;

const material = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor,   // (2 x this x what is there)
  blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  vertexShader: `attribute vec4 info;
varying vec2 vH; varying vec3 vP; varying vec4 vI;
void main() { vH = uv; vI = info; vec4 p = viewMatrix * vec4( position, 1.0 ); vP = p.xyz; gl_Position = projectionMatrix * p; }`,
  fragmentShader: `varying vec2 vH; varying vec3 vP; varying vec4 vI;   // info: kind (+ 4: a blade's), seed, half its length, size (m)
float hash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float ns( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
void main() {
  float blade = step( 3.5, vI.x ), kind = floor( vI.x - 4.0 * blade + 0.5 ), s = vI.y * 57.0, k = 1.0;
  float metal = step( 0.5, kind ) * step( kind, 1.5 ), wood = step( 1.5, kind ) * step( kind, 2.5 ), soft = step( 2.5, kind );
  vec3 tint = mix( vec3( 1.0 ), vec3( 1.06, 1.0, 0.9 ), wood );
  if ( blade > 0.5 ) {
    float end = vI.z - abs( vH.x ), taper = smoothstep( 0.0, 5.0, end ), n = ns( vec2( vH.x * 0.35, 3.0 ) + s ), y = vH.y + ( n - 0.5 ) * 0.9;
    float w = taper * ( 0.55 + 0.6 * ns( vec2( vH.x * 0.6, 9.0 ) + s ) ), aw = max( fwidth( y ), 0.12 ), rag = ns( vH * vec2( 0.9, 1.3 ) + s );
    float cut = 1.0 - smoothstep( w - aw, w + aw, abs( y ) );
    float lip = smoothstep( w + 1.5 + 1.8 * rag, w + 0.4, abs( y ) ) * taper;              // chipped along both sides
    k = mix( 1.0, mix( mix( 1.38, 1.5, wood ), 1.05, soft ), lip * smoothstep( 0.3, 0.6, rag ) );
    k *= mix( 1.0, y > 0.0 ? 0.8 : 1.18, lip );                                            // the light comes from above
    k = mix( k, mix( mix( 0.2, 0.62, soft ), y > 0.0 ? 0.55 : 1.9, metal ), cut );         // (metal: a bright scratch)
  } else {
    float l = length( vH ), a = atan( vH.y, vH.x );
    vec2 d = vH / max( l, 1e-4 );
    float n1 = ns( d * 2.3 + s ), n2 = ns( vH * 2.4 + s * 1.7 ), n3 = ns( vH * 6.0 + s ), aa = clamp( fwidth( l ), 0.03, 0.8 );
    // your line of sight, along the surface: what lies deeper is seen shifted
    vec3 P1 = dFdx( vP ), P2 = dFdy( vP ), N = normalize( cross( P1, P2 ) ), C1 = cross( P2, N ), C2 = cross( N, P1 ), V = normalize( vP );
    vec2 u1 = dFdx( vH ), u2 = dFdy( vH );
    float det = dot( P1, C1 ); det = abs( det ) < 1e-12 ? 1e-12 : det;
    vec2 dv = vec2( dot( V, ( C1 * u1.x + C2 * u2.x ) / det ), dot( V, ( C1 * u1.y + C2 * u2.y ) / det ) ) * vI.w / max( abs( dot( V, N ) ), 0.25 );
    float core, chip, R;
    if ( metal > 0.5 ) {           // punched through: a bright turned edge, the sheet dented round it
      R = 0.92 + 0.12 * n1;
      k = mix( 0.62, 1.0, smoothstep( 1.0, 2.6, l + 0.3 * n2 ) );
      k *= 1.0 + 0.35 * d.y * - smoothstep( 2.3, 1.2, l );
      k = mix( k, 1.95 - 0.7 * step( 0.0, d.y ) * n1, smoothstep( R + 0.42, R + 0.2, l ) );
      core = 1.0;
    } else if ( soft > 0.5 ) {     // sand, mud, cloth: a dent
      R = 0.75 + 0.3 * n1;
      k = mix( 0.72, 1.0, smoothstep( 0.8, 1.9, l + ( n2 - 0.5 ) ) ) * ( 1.0 - 0.3 * d.y * smoothstep( 1.7, 1.1, l ) );
      core = 0.75;
    } else {
      vec2 g = mix( vH, vH * vec2( 1.5, 0.62 ), wood );                                    // wood splits along the board
      float lg = length( g ), edge = mix( 1.55 + 1.25 * n1 + 0.5 * ( n3 - 0.5 ), 1.3 + 1.7 * ns( vec2( vH.x * 3.0, step( 0.0, vH.y ) * 7.0 ) + s ), wood );
      chip = 1.0 - smoothstep( edge - 0.1 - aa, edge + 0.05, lg );
      k = mix( 0.74, 1.0, smoothstep( 1.2, 3.9, l + 0.9 * n2 ) );                          // dust and smoke
      float ang = a * 1.114 + s, sect = floor( ang ), ray = abs( fract( ang ) - 0.5 + ( ns( vec2( l * 1.6, sect ) + s ) - 0.5 ) * 0.42 ) * l, far = 1.9 + 2.2 * hash( vec2( sect, s ) );   // cracks
      k *= mix( 1.0, 0.42, ( 1.0 - wood ) * ( 1.0 - smoothstep( 0.03, 0.08 + aa * 0.6, ray ) ) * smoothstep( far, far - 0.7, l ) * step( 1.0, l ) );
      float relief = ( n2 - 0.5 ) * 0.5 + ( n3 - 0.5 ) * 0.35 - d.y * 0.42;                // the broken bowl: dark under its upper edge
      k = mix( k, clamp( 1.26 + relief, 0.55, 1.8 ), chip );
      k *= mix( 1.0, 0.7, smoothstep( 0.22, 0.0, abs( lg - edge ) ) * step( 0.0, d.y ) );
      R = 0.72 + 0.3 * n1; core = 1.0;
    }
    // the hole itself, and its far wall catching a little light
    float in1 = 1.0 - smoothstep( R - aa, R + aa * 0.5, l ), deep = length( vH + dv * 0.7 );
    k = mix( k, mix( 1.0, mix( 0.03, 0.62, smoothstep( R * 0.92, R * 1.25, deep ) ), core ), in1 );
  }
  // smaller than a dot of the screen: let it fade, not flicker
  gl_FragColor = vec4( clamp( mix( vec3( 1.0 ), tint, step( 1.02, k ) ) * k * 0.5, 0.0, 1.0 ), 1.0 );
}` });

// props: a group whose plain, unlit-by-surface.js things count too (the playground)
export function createMarks(scene, props = null) {
  const pos = new THREE.BufferAttribute(new Float32Array(MAX * VERTS * 3), 3), uv = new THREE.BufferAttribute(new Float32Array(MAX * VERTS * 2), 2), info = new THREE.BufferAttribute(new Float32Array(MAX * VERTS * 4), 4);
  const geo = new THREE.BufferGeometry().setAttribute('position', pos).setAttribute('uv', uv).setAttribute('info', info), mat = material();
  geo.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'marks'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.raycast = () => {}; mesh.visible = false;
  mesh.renderOrder = -1;                     // (before blood and smoke, after the solid things)
  scene.add(mesh);
  const queue = [];
  let next = 0, used = 0, solids = null, solidsAt = -1e9, warmed = 0;

  // ---------- the surfaces you see: everything that takes the maps' light (look/surface.js marks its materials) ----------
  function surfaces() {
    const t = performance.now();
    if (solids && t - solidsAt < 20000) return solids;
    solids = []; solidsAt = t; warmed = 0;
    const plain = (o) => o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !o.isBatchedMesh && !Array.isArray(o.material) && !o.material.transparent;
    scene.traverse((o) => { if (plain(o) && o.material.userData.late !== undefined) solids.push(o); });
    props?.traverse((o) => { if (plain(o) && o.material.isMeshLambertMaterial && o.material.userData.late === undefined) solids.push(o); });
    return solids;
  }
  // A map's walls are merged into a few big shapes, and a mark is wanted in the middle of a fight: so every RUN triangles in a
  // row have a box round them, and whole runs are passed over. Made a bit at a time once the map is there (step)
  const RUN = 48, runs = new WeakMap();
  function runsOf(g) {
    let r = runs.get(g);
    if (r) return r;
    const a = g.attributes.position.array, ix = g.index?.array, n = ix ? ix.length : g.attributes.position.count;
    r = new Float32Array(Math.ceil(n / 3 / RUN) * 6);
    for (let o = 0, t0 = 0; t0 < n; t0 += RUN * 3, o += 6) {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let t = t0, e = Math.min(n, t0 + RUN * 3); t < e; t++) { const i = (ix ? ix[t] : t) * 3, x = a[i], y = a[i + 1], z = a[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
      r[o] = x0; r[o + 1] = y0; r[o + 2] = z0; r[o + 3] = x1; r[o + 4] = y1; r[o + 5] = z1;
    }
    runs.set(g, r);
    return r;
  }
  function warm() {
    const list = surfaces();
    for (let left = 6000; warmed < list.length && left > 0; warmed++) {
      const g = list[warmed].geometry, p = g.attributes.position;
      if (p.isInterleavedBufferAttribute || runs.has(g) || !shown(list[warmed])) continue;
      if (!g.boundingBox) g.computeBoundingBox();
      runsOf(g); left -= p.count;
    }
  }
  const shown = (o) => { for (; o && o !== scene; o = o.parent) if (!o.visible) return false; return true; };
  const _i = new THREE.Matrix4(), _o = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _n = new THREE.Vector3(), _box = new THREE.Box3(), _c = new THREE.Vector3(), _up = new THREE.Vector3(), _q = new THREE.Vector3();
  const P = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  // every triangle of what is seen that comes into a box (world)
  function each(box, fn) {
    for (const m of surfaces()) {
      if (!shown(m)) continue;
      const g = m.geometry, p = g.attributes.position, ix = g.index?.array;
      if (!g.boundingBox) g.computeBoundingBox();
      _box.copy(box).applyMatrix4(_i.copy(m.matrixWorld).invert());     // (in the mesh's own frame)
      if (!g.boundingBox.intersectsBox(_box)) continue;
      const a = p.array, st = p.isInterleavedBufferAttribute ? 0 : 3, n = ix ? ix.length : p.count, lo = _box.min, hi = _box.max;
      if (!st) continue;
      const r = runsOf(g);
      for (let t = 0; t < n; t += 3) {
        if (t % (RUN * 3) === 0) { const o = t / (RUN * 3) * 6; if (r[o] > hi.x || r[o + 3] < lo.x || r[o + 1] > hi.y || r[o + 4] < lo.y || r[o + 2] > hi.z || r[o + 5] < lo.z) { t += RUN * 3 - 3; continue; } }
        const i = (ix ? ix[t] : t) * 3, j = (ix ? ix[t + 1] : t + 1) * 3, k = (ix ? ix[t + 2] : t + 2) * 3;
        if ((a[i] < lo.x && a[j] < lo.x && a[k] < lo.x) || (a[i] > hi.x && a[j] > hi.x && a[k] > hi.x) || (a[i + 1] < lo.y && a[j + 1] < lo.y && a[k + 1] < lo.y) || (a[i + 1] > hi.y && a[j + 1] > hi.y && a[k + 1] > hi.y)
          || (a[i + 2] < lo.z && a[j + 2] < lo.z && a[k + 2] < lo.z) || (a[i + 2] > hi.z && a[j + 2] > hi.z && a[k + 2] > hi.z)) continue;
        P[0].fromArray(a, i).applyMatrix4(m.matrixWorld); P[1].fromArray(a, j).applyMatrix4(m.matrixWorld); P[2].fromArray(a, k).applyMatrix4(m.matrixWorld);
        fn(m);
      }
    }
  }
  // the first surface along d near p: { at, n, kind } or null
  const _ray = new THREE.Ray(), _seg = new THREE.Box3();
  function seen(p, d) {
    _ray.origin.copy(p).addScaledVector(d, -REACH[0]); _ray.direction.copy(d);
    const far = REACH[0] + REACH[1];
    _seg.makeEmpty().expandByPoint(_ray.origin).expandByPoint(_e.copy(_ray.origin).addScaledVector(d, far));
    let best = far, hit = null;
    each(_seg, (m) => {
      if (!_ray.intersectTriangle(P[0], P[1], P[2], m.material.side !== THREE.DoubleSide, _q)) return;
      const t = _q.distanceTo(_ray.origin);
      if (t >= best) return;
      best = t;
      hit = { at: _q.clone(), n: _n.subVectors(P[1], P[0]).cross(_c.subVectors(P[2], P[0])).normalize().clone(), kind: kindOf(m.material) };
      if (hit.n.dot(d) > 0) hit.n.negate();
    });
    return hit;
  }

  // ---------- one mark ----------
  // a polygon (corners [x, y, z in the mark's frame]) cut off where s * its coordinate `ax` passes `max`
  function clip(poly, ax, s, max) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], da = s * a[ax] - max, db = s * b[ax] - max;
      if (da <= 0) out.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const k = da / (da - db); out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]); }
    }
    return out;
  }
  // at, n: the spot and the way it faces; X: across the mark; hx, hy: half its size (m); r: what 1 is in its uv (m)
  function put(at, n, X, hx, hy, r, kind, long) {
    const Y = _up.crossVectors(n, X), slot = next, o = slot * VERTS, seed = Math.random();
    let v = 0;
    _seg.makeEmpty();
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) _seg.expandByPoint(_e.copy(at).addScaledVector(X, a * hx).addScaledVector(Y, b * hy).addScaledVector(n, c * DEEP));
    each(_seg, () => {
      if (v >= VERTS - 2) return;
      _n.subVectors(P[1], P[0]).cross(_c.subVectors(P[2], P[0])).normalize();
      if (_n.dot(n) < 0.3) return;
      let poly = P.map((q) => { _c.subVectors(q, at); return [_c.dot(X), _c.dot(Y), _c.dot(n)]; });
      for (const [ax, max] of [[0, hx], [1, hy], [2, DEEP]]) for (const s of [1, -1]) { if (poly.length) poly = clip(poly, ax, s, max); }
      for (let i = 1; i < poly.length - 1 && v <= VERTS - 3; i++) for (const c of [poly[0], poly[i], poly[i + 1]]) {
        _c.copy(at).addScaledVector(X, c[0]).addScaledVector(Y, c[1]).addScaledVector(n, c[2]).addScaledVector(_n, LIFT);
        pos.setXYZ(o + v, _c.x, _c.y, _c.z); uv.setXY(o + v, c[0] / r, c[1] / r); info.setXYZW(o + v, kind, seed, long / r, r); v++;
      }
    });
    if (!v) return false;
    for (let i = v; i < VERTS; i++) pos.setXYZ(o + i, 0, -999, 0);
    for (const a of [pos, uv, info]) { a.addUpdateRange(o * a.itemSize, VERTS * a.itemSize); a.needsUpdate = true; }
    next = (next + 1) % MAX; used = Math.max(used, slot + 1);
    geo.setDrawRange(0, used * VERTS); mesh.visible = true;
    return true;
  }
  for (const a of [pos, uv, info]) a.setUsage(THREE.DynamicDrawUsage);

  const side = (n, along) => { const x = along.clone().addScaledVector(n, -along.dot(n)); return x.lengthSq() < 1e-6 ? null : x.normalize(); };
  const UP = new THREE.Vector3(0, 1, 0), EAST = new THREE.Vector3(1, 0, 0);
  function make(q) {
    if (q.b) {                               // a blade's: from a to b
      const mid = q.a.clone().add(q.b).multiplyScalar(0.5), h = seen(mid, q.n.clone().negate()), X = h && side(h.n, _d.subVectors(q.b, q.a));
      if (!X) return;
      const long = Math.min(0.5, q.a.distanceTo(q.b) / 2 + 0.012);
      if (X.x + X.z < 0) X.negate();         // (so its lower edge is the bright one)
      put(h.at, h.n, X, long, BLADE * SIDE, BLADE, h.kind + 4, long);
      return;
    }
    const h = seen(q.a, q.d);
    if (!h) return;
    const X = Math.abs(h.n.y) > 0.9 ? EAST.clone() : new THREE.Vector3().crossVectors(UP, h.n).normalize();
    put(h.at, h.n, side(h.n, X), q.r * WIDE, q.r * WIDE, q.r, h.kind, 0);
  }
  // one a frame: a load of shot fills up over the next few
  function step() { const q = queue.shift(); if (q) make(q); else if (!solids || warmed < solids.length) warm(); }
  const ok = (v) => Number.isFinite(v.x + v.y + v.z);
  // p: where the shot met a solid box; d: its way; r: the hole (m)
  function bullet(p, d, r) { if (queue.length < 60 && ok(p)) queue.push({ a: p.clone(), d: d.clone(), r }); }
  // the edge ran along something solid from a to b; n: the way that faces
  function slash(a, b, n) { if (queue.length < 60 && ok(a) && ok(b) && ok(n) && n.lengthSq() > 0.5) queue.push({ a: a.clone(), b: b.clone(), n: n.clone().normalize() }); }
  function clear() { queue.length = 0; next = used = 0; solids = null; geo.setDrawRange(0, 0); mesh.visible = false; }
  return { bullet, slash, step, clear, mat, mesh, get count() { return used; } };
}
