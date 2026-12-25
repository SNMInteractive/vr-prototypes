// Blood on bodies (Shady, Dec 22: "keep going better and better"). Every ape that gets bloody has a picture of its own,
// laid out like the painting of its fur (toneUv), and blood is painted into it where it lands: splats with a tail the way
// they flew, fine spray, and runs that find their way down the skin, over the chest and round the belly, and drip off
// where it turns under. toneMat (index.html) draws it: crisp, wet, over the fur. It stays wherever the body goes, also
// when that is cut and torn.
//
// Players have one too (addHost): what you do to others ends up on you, and dries off over some minutes.
//
// The picture has four layers: red = how thick the blood lies, green = when it got there (so it darkens and dries, newer
// blood over older), blue = bruises, which come up over some seconds and swell the skin, alpha = open wounds (no swelling
// there: it would close over them).
//
// Only the few triangles round a splat are drawn into the picture, all splats of a frame at once, one ape a frame.
import * as THREE from 'three';

const SIZE = 1024, TRIS = 1500, RUNS = 26;   // (runs down the skin at once)
const DRY = 200;               // s until a player is clean again
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = THREE.MathUtils.clamp;
const CLEAN = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat); CLEAN.needsUpdate = true;   // (no blood on it)
export { CLEAN };
export const SPLAT = 0, RUN = 1, SPRAY = 2, SOAK = 3, BRUISE = 4;
export const SPAN = 180;       // s, the green layer's whole range (toneMat reads how old the blood is from it)
const MIPS = 8;                // frames between two makings of a picture's smaller copies
const BRUISES = 40;             // how many come up at once

// ---------- where a skin is: its triangles, by the 4 cm cube they lie in ----------
const CELL = 0.04, SKIRT = 0.008, grids = new WeakMap();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _tri = new THREE.Triangle(), _q = new THREE.Vector3(), _d = new THREE.Vector3();
const key = (x, y, z) => ((x + 64) << 14) | ((y + 64) << 7) | (z + 64);
function gridOf(geo) {
  const P = geo.attributes.position;
  let g = grids.get(P);
  if (g) return g;
  const ix = geo.index, n = (ix ? ix.count : P.count) / 3, ball = new Float32Array(n * 4), cells = new Map(), tris = new Float32Array(n * 9), T = geo.attributes.tone, U = geo.attributes.toneUv;
  for (let t = 0; t < n; t++) {
    const i = ix ? ix.getX(t * 3) : t * 3, j = ix ? ix.getX(t * 3 + 1) : t * 3 + 1, k = ix ? ix.getX(t * 3 + 2) : t * 3 + 2;
    _a.fromBufferAttribute(P, i); _b.fromBufferAttribute(P, j); _c.fromBufferAttribute(P, k);
    tris.set([_a.x, _a.y, _a.z, _b.x, _b.y, _b.z, _c.x, _c.y, _c.z], t * 9);
    ball[t * 4 + 3] = -1;
    if (T.getZ(i) < 0.5 || (U.getX(i) === U.getX(j) && U.getY(i) === U.getY(j))) continue;     // (not his painted skin: the inside of the mouth, a cut's lining)
    const x0 = Math.min(_a.x, _b.x, _c.x), x1 = Math.max(_a.x, _b.x, _c.x), y0 = Math.min(_a.y, _b.y, _c.y), y1 = Math.max(_a.y, _b.y, _c.y), z0 = Math.min(_a.z, _b.z, _c.z), z1 = Math.max(_a.z, _b.z, _c.z);
    ball[t * 4] = (x0 + x1) / 2; ball[t * 4 + 1] = (y0 + y1) / 2; ball[t * 4 + 2] = (z0 + z1) / 2;
    ball[t * 4 + 3] = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2;
    const f = (v) => Math.floor(v / CELL);
    for (let x = f(x0 - SKIRT); x <= f(x1 + SKIRT); x++) for (let y = f(y0 - SKIRT); y <= f(y1 + SKIRT); y++) for (let z = f(z0 - SKIRT); z <= f(z1 + SKIRT); z++) {
      const h = key(x, y, z), l = cells.get(h);
      if (l) l.push(t); else cells.set(h, [t]);
    }
  }
  g = { n, ball, cells, ix, P, tris };
  grids.set(P, g);
  return g;
}
// the nearest place on this skin (at: in the ape's resting shape) -> how far, less than 0 inside; out: the place, nor: which way it faces
let near = -1;                 // (which triangle that was)
export function closest(geo, at, out, nor) {
  const g = gridOf(geo), l = g.cells.get(key(Math.floor(at.x / CELL), Math.floor(at.y / CELL), Math.floor(at.z / CELL)));
  if (!l) return Infinity;
  // (plain numbers all the way: this is asked for every drop in the air near a body)
  const T = g.tris, px = at.x, py = at.y, pz = at.z;
  let best = Infinity, bx = 0, by = 0, bz = 0;
  for (let q = 0; q < l.length; q++) {
    const o = l[q] * 9, ax = T[o], ay = T[o + 1], az = T[o + 2], ux = T[o + 3] - ax, uy = T[o + 4] - ay, uz = T[o + 5] - az, vx = T[o + 6] - ax, vy = T[o + 7] - ay, vz = T[o + 8] - az;
    // the nearest place on this triangle: a corner, a side or its face (as in three.js Triangle.closestPointToPoint): a + u * one side + v * the other
    let wx = px - ax, wy = py - ay, wz = pz - az, u = 0, v = 0;
    const d1 = ux * wx + uy * wy + uz * wz, d2 = vx * wx + vy * wy + vz * wz;
    if (d1 > 0 || d2 > 0) {
      wx = px - T[o + 3]; wy = py - T[o + 4]; wz = pz - T[o + 5];
      const d3 = ux * wx + uy * wy + uz * wz, d4 = vx * wx + vy * wy + vz * wz;
      if (d3 >= 0 && d4 <= d3) u = 1;
      else {
        const vc = d1 * d4 - d3 * d2;
        if (vc <= 0 && d1 >= 0 && d3 <= 0) u = d1 / (d1 - d3);
        else {
          wx = px - T[o + 6]; wy = py - T[o + 7]; wz = pz - T[o + 8];
          const d5 = ux * wx + uy * wy + uz * wz, d6 = vx * wx + vy * wy + vz * wz;
          if (d6 >= 0 && d5 <= d6) v = 1;
          else {
            const vb = d5 * d2 - d1 * d6;
            if (vb <= 0 && d2 >= 0 && d6 <= 0) v = d2 / (d2 - d6);
            else {
              const va = d3 * d6 - d5 * d4;
              if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { v = (d4 - d3) / (d4 - d3 + (d5 - d6)); u = 1 - v; }
              else { const k = 1 / (va + vb + vc); u = vb * k; v = vc * k; }
            }
          }
        }
      }
    }
    const cx = ax + ux * u + vx * v, cy = ay + uy * u + vy * v, cz = az + uz * u + vz * v, d = (cx - px) ** 2 + (cy - py) ** 2 + (cz - pz) ** 2;
    if (d < best) { best = d; near = l[q]; bx = cx; by = cy; bz = cz; }
  }
  out.set(bx, by, bz);
  const o = near * 9;
  _tri.a.fromArray(T, o); _tri.b.fromArray(T, o + 3); _tri.c.fromArray(T, o + 6);
  _tri.getNormal(nor);
  best = Math.sqrt(best);
  return _d.subVectors(at, out).dot(nor) < 0 ? -best : best;
}

// D: renderer, skins(), toneMat, blood(), low(), playSound, clean(player): the blood on them is gone
export function createSpatter(D) {
  // ---------- the brush ----------
  const geo = new THREE.InstancedBufferGeometry(), dyn = (n) => new THREE.BufferAttribute(new Float32Array(TRIS * 3 * n), n).setUsage(THREE.DynamicDrawUsage);
  const at = { position: dyn(3), uv: dyn(2), sA: dyn(4), sB: dyn(4), sK: dyn(2) };
  for (const k in at) geo.setAttribute(k, at[k]);
  // (drawn five times, a dot apart: so it also covers the dots just past the edge of each patch of the layout)
  geo.setAttribute('off', new THREE.InstancedBufferAttribute(new Float32Array([0, 0, 1, 1, -1, 1, 1, -1, -1, -1]), 2));
  geo.instanceCount = 5;
  const brush = new THREE.RawShaderMaterial({
    uniforms: { wide: { value: 1.6 / SIZE }, uNow: { value: 0 } },
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, forceSinglePass: true,
    blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: `precision highp float;
in vec3 position; in vec2 uv; in vec4 sA; in vec4 sB; in vec2 sK; in vec2 off; uniform float wide;
out vec3 vP; flat out vec4 vA; flat out vec4 vB; flat out vec2 vK;
void main() { vP = position; vA = sA; vB = sB; vK = sK; gl_Position = vec4( uv * 2.0 - 1.0 + off * wide, 0.0, 1.0 ); }`,
    fragmentShader: `precision highp float;
in vec3 vP; flat in vec4 vA; flat in vec4 vB; flat in vec2 vK; out vec4 col;
uniform float uNow;
vec3 h3( vec3 p ) { p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.xxy + p.yxx ) * p.zyx ); }
float ns( vec3 p ) { vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( h3( i ).x, h3( i + vec3( 1, 0, 0 ) ).x, f.x ), mix( h3( i + vec3( 0, 1, 0 ) ).x, h3( i + vec3( 1, 1, 0 ) ).x, f.x ), f.y ),
    mix( mix( h3( i + vec3( 0, 0, 1 ) ).x, h3( i + vec3( 1, 0, 1 ) ).x, f.x ), mix( h3( i + vec3( 0, 1, 1 ) ).x, h3( i + vec3( 1, 1, 1 ) ).x, f.x ), f.y ), f.z ); }
// round drops, one in some of the cubes of side c. few: 0..1 how many are missing
float dots( vec3 p, float c, float few ) {
  vec3 q = p / c + vK.y * 7.0, i = floor( q ), h = h3( i + 50.0 ), k = h3( i + 91.0 );
  float r = 0.1 + 0.2 * k.y * k.y;
  return k.x < few ? 0.0 : smoothstep( r, r * 0.45, length( fract( q ) - 0.5 - ( h - 0.5 ) * 0.4 ) );
}
void main() {
  float r = vA.w, v = 0.0;
  vec3 ab = vB.xyz - vA.xyz;
  float h = clamp( dot( vP - vA.xyz, ab ) / max( dot( ab, ab ), 1e-9 ), 0.0, 1.0 ), away = length( vP - vA.xyz - ab * h ), d = away / r;
  if ( vB.w < 0.5 ) {          // a splat, its tail along ab
    d = away / ( r * ( 1.0 - 0.78 * h ) );
    float n = ns( vP * 1.7 / r + vK.y * 31.0 ) * 0.6 + ns( vP * 4.6 / r + vK.y * 17.0 ) * 0.4;
    v = smoothstep( 1.0, 0.3, d + ( n - 0.5 ) * 0.7 );
    float o = length( vP - vA.xyz - ab * 0.6 ) / ( r + length( ab ) * 0.5 );
    v = max( v, 0.85 * dots( vP, max( 0.0045, r * 0.42 ), 0.25 + o * 0.36 ) );
  } else if ( vB.w < 1.5 ) {   // a piece of a run
    v = smoothstep( 1.0, 0.35, d );
  } else if ( vB.w < 2.5 ) {   // fine spray
    v = max( dots( vP, 0.0085, 0.35 + 0.65 * d ), 0.8 * dots( vP + 3.0, 0.005, 0.2 + 0.8 * d ) );
  } else if ( vB.w > 3.5 ) {   // a bruise: blotchy, deepest where it was hit, its edge ragged
    float n = ns( vP * 1.5 / r + vK.y * 31.0 ) * 0.6 + ns( vP * 4.0 / r + vK.y * 11.0 ) * 0.4;
    v = smoothstep( 1.0, 0.1, d + ( n - 0.5 ) * 0.55 ) * ( 0.86 + 0.28 * n );
  } else {                     // soaked through
    float n = ns( vP * 70.0 + vK.y * 31.0 ) * 0.5 + ns( vP * vec3( 190.0, 40.0, 190.0 ) ) * 0.5;
    v = smoothstep( 1.0, 0.15, d + ( n - 0.5 ) * 0.9 );
  }
  if ( v * vK.x < 0.02 ) discard;
  v = min( 1.0, v * vK.x );
  col = vB.w > 3.5 ? vec4( 0.0, 0.0, v, 0.0 ) : vec4( v, smoothstep( 0.08, 0.24, v ) * uNow, 0.0, vB.w > 2.5 ? v : 0.0 );
}` });
  const mesh = new THREE.Mesh(geo, brush), scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  mesh.frustumCulled = false; scene.add(mesh); scene.matrixWorldAutoUpdate = false;

  // a little less of some layers everywhere: a player's blood and bruises go away, and the time starts over
  const dryer = new THREE.Scene(), veil = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.ReverseSubtractEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: 'in vec3 position; void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }', uniforms: { uLess: { value: new THREE.Vector4() } }, fragmentShader: 'precision highp float; uniform vec4 uLess; out vec4 col; void main() { col = uLess; }' }));
  const less = veil.material.uniforms.uLess.value;
  veil.frustumCulled = false; dryer.add(veil); dryer.matrixWorldAutoUpdate = false;

  // The blood a kind of monster always has on it (addHost dress): hundreds of marks, so they are painted once, into a
  // picture of their own, while nobody looks. Every such monster then starts from a copy of that
  const coats = new Map();                     // its marks -> { rt, todo, fresh, done }
  const copy = new THREE.Mesh(veil.geometry, new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: 'in vec3 position; void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }', uniforms: { from: { value: null } }, fragmentShader: 'precision highp float; uniform sampler2D from; out vec4 col; void main() { col = texelFetch( from, ivec2( gl_FragCoord.xy ), 0 ); }' })), copier = new THREE.Scene();
  copy.frustumCulled = false; copier.add(copy); copier.matrixWorldAutoUpdate = false;
  function coatOf(H) {
    let c = coats.get(H.dress);
    if (!c) {
      const rt = picture(H.size), p = H.parts[0].p;
      rt.texture.generateMipmaps = false; rt.texture.minFilter = THREE.LinearFilter;
      coats.set(H.dress, c = { rt, todo: H.dress.map((m) => ({ ...m, p, seed: Math.random() })), fresh: true, done: false });
    }
    return c;
  }

  // ---------- one picture for each bloody ape ----------
  const pics = new Map(), spare = [];          // ape -> { rt, mat, todo }
  // (a monster's is bigger and has the red layer only: old blood, no bruises)
  const picture = (size = SIZE) => new THREE.WebGLRenderTarget(size, size, { format: size > SIZE ? THREE.RedFormat : THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 2 });
  // both brushes used once while the page loads, so their shaders are there when the first drop lands
  function warm() {
    const g = D.renderer, rt = g.getRenderTarget(), p = picture();
    geo.setDrawRange(0, 3);
    copy.material.uniforms.from.value = CLEAN;
    g.setRenderTarget(p); g.render(scene, cam); g.render(dryer, cam); g.render(copier, cam); g.setRenderTarget(rt);
    spare.push(p);
  }
  function picOf(ape) {
    let e = pics.get(ape);
    if (e) return e;
    const S = ape.host ? null : D.skins().apes.get(ape);
    if (!S && !ape.host) return null;
    const rt = ape.size ? picture(ape.size) : spare.pop() ?? picture();
    e = { rt, mat: S ? S.mesh.material.userData.bloody(rt.texture) : null, todo: [], fresh: true, coat: ape.dress ? coatOf(ape) : null, mips: 0, dry: 0, left: DRY, born: now - 1 };
    e.at = (S ? [e.mat] : ape.mats).map((m) => m.userData.bloodNow).filter(Boolean);
    pics.set(ape, e);
    if (S) S.mesh.material = e.mat; else for (const m of ape.mats) m.userData.bloodMap.value = rt.texture;
    return e;
  }
  const matOf = (ape) => pics.get(ape)?.mat ?? null;
  function drop(ape) {
    if (ape.host) D.clean(ape);
    const e = pics.get(ape);
    if (!e) return;
    pics.delete(ape);
    if (ape.host) for (const m of ape.mats) m.userData.bloodMap.value = CLEAN; else e.mat.dispose();
    if (spare.length < 4 && !ape.size) spare.push(e.rt); else e.rt.dispose();
    for (let i = runs.length - 1; i >= 0; i--) if (runs[i].ape === ape) runs.splice(i, 1);
    for (let i = bruises.length - 1; i >= 0; i--) if (bruises[i].p.ape === ape) bruises.splice(i, 1);
  }
  // the first skin of this part met from `from` (resting shape) going back (-z) this far
  function skin(p, from, far) {
    const at = _l.copy(from), geo = p.skins[0].geometry;
    for (let s = 0; s < far; s += 0.005, at.z -= 0.005) { const d = closest(geo, at, _o, _n); if (d < 0.0045) return _o.clone(); }
    return null;
  }
  // blood at `a` (in the ape's resting shape), r wide, as far as `b`
  function mark(p, a, r, kind = SPLAT, thick = 0.9, b = a) {
    const e = picOf(p.ape);
    if (!e || e.todo.length > (p.ape.dress ? 900 : 90)) return;
    e.left = DRY;
    e.todo.push({ p, a: a.clone(), b: b.clone(), r, kind, thick, seed: Math.random() });
  }
  let now = 0;
  const stamp = (e) => (now - e.born) / SPAN;             // (what green is painted with now)
  const old = new THREE.Color();
  function draw() {
    let e = null, dry = false;
    for (const x of pics.values()) if (stamp(x) > 0.97) { x.born += SPAN / 2; for (const u of x.at) u.value = stamp(x); if (!x.fresh) { begin(x); smaller(x, true); less.set(0, 0.5, 0, 0); D.renderer.render(dryer, cam); end(); } return; }
    const g = D.renderer;
    for (const x of pics.values()) if (x.coat?.done) {   // its own blood, all at once
      begin(x); wipe(x); smaller(x, true);
      copy.material.uniforms.from.value = x.coat.rt.texture; x.coat = null;
      g.render(copier, cam); end();
      return;
    }
    for (const [ape, x] of pics) {
      if (x.todo.length && (!e || x.todo.length > e.todo.length)) e = x;
      if (ape.host && x.dry > DRY / 160 && !e) { e = x; dry = true; }
    }
    if ((!e || tick % 2) && !D.low()) for (const c of coats.values()) if (!c.done) {
      const n = strokes(c);
      begin(c); wipe(c); ink(c, n); g.render(scene, cam); end();
      c.done = !c.todo.length;
      return;
    }
    if (!e) {   // nothing new: what was painted last is not in the smaller copies yet
      for (const x of pics.values()) if (x.mips) { begin(x); geo.setDrawRange(0, 0); smaller(x, true); g.render(scene, cam); end(); return; }
      return;
    }
    if (e.todo.length) dry = false;
    const n = strokes(e);
    begin(e);
    smaller(e, wipe(e));
    ink(e, n);
    if (dry) { e.dry = 0; less.set(1.02 / 255, 0, 1.02 / 255, 0); g.render(dryer, cam); } else { brush.uniforms.uNow.value = stamp(e); g.render(scene, cam); }
    end();
  }
  // as many of the marks that wait as fit into one go
  function strokes(e) {
    let n = 0;
    while (e.todo.length && n < TRIS - 400) {
      const m = stroke(e.todo[0], n);
      if (m >= TRIS && n > 0) break;   // (it doesn't fit any more: whole, next time)
      n = m; e.todo.shift();
    }
    return n;
  }
  function ink(e, n) {
    brush.uniforms.wide.value = (e.rt.width > SIZE ? 1 : 1.6) / e.rt.width;
    geo.setDrawRange(0, n * 3);
    if (n) for (const k in at) { at[k].clearUpdateRanges(); at[k].addUpdateRange(0, n * 3 * at[k].itemSize); at[k].needsUpdate = true; }
  }
  function wipe(e) {
    if (!e.fresh) return false;
    const g = D.renderer, a = g.getClearAlpha();
    e.fresh = false; g.getClearColor(old); g.setClearColor(0x000000, 0); g.clear(true, false, false); g.setClearColor(old, a);
    return true;
  }
  // The smaller copies of a picture (for further off) cost far more than a few marks do, so they are made anew every few
  // frames while blood runs, and once it stands still
  function smaller(e, sure) { const t = e.rt.texture; t.generateMipmaps = sure || ++e.mips >= MIPS; if (t.generateMipmaps) e.mips = 0; }
  const was = { rt: null, xr: false, auto: true };
  function begin(e) { const g = D.renderer; was.rt = g.getRenderTarget(); was.xr = g.xr.enabled; was.auto = g.autoClear; g.xr.enabled = false; g.autoClear = false; g.setRenderTarget(e.rt); }
  function end() { const g = D.renderer; g.setRenderTarget(was.rt); g.xr.enabled = was.xr; g.autoClear = was.auto; }
  const mates = (p) => { if (p.ape.host) return p.ape.skinsOf; const l = [p]; for (const j of p.ape.joints) { if (j.a === p) l.push(j.b); else if (j.b === p) l.push(j.a); } return l; };
  // the triangles whose cubes a ball reaches -> some (each once)
  const some = [];
  let turn = 0;
  function round(g, x, y, z, far) {
    some.length = 0; turn++;
    g.seen ??= new Uint32Array(g.n);
    const f = (v) => Math.floor(v / CELL), X = f(x + far), Y = f(y + far), Z = f(z + far);
    for (let i = f(x - far); i <= X; i++) for (let j = f(y - far); j <= Y; j++) for (let k = f(z - far); k <= Z; k++) {
      const l = g.cells.get(key(i, j, k));
      if (l) for (const t of l) if (g.seen[t] !== turn) { g.seen[t] = turn; some.push(t); }
    }
  }
  function stroke(o, n) {
    const reach = o.r * (o.kind === SPLAT ? 2.4 : o.kind >= SOAK ? 1.35 : 1.05);
    for (const p of mates(o.p)) for (const m of p.skins ?? []) {
      const G = m.geometry, g = gridOf(G), U = G.attributes.toneUv, x = (o.a.x + o.b.x) / 2, y = (o.a.y + o.b.y) / 2, z = (o.a.z + o.b.z) / 2, far = reach + o.a.distanceTo(o.b) / 2;
      round(g, x, y, z, far);
      for (let q = 0; q < some.length && n < TRIS; q++) {
        const t = some[q], w = g.ball[t * 4 + 3];
        const dx = g.ball[t * 4] - x, dy = g.ball[t * 4 + 1] - y, dz = g.ball[t * 4 + 2] - z;
        if (dx * dx + dy * dy + dz * dz > (far + w) ** 2) continue;
        for (let c = 0; c < 3; c++) {
          const i = g.ix ? g.ix.getX(t * 3 + c) : t * 3 + c, v = n * 3 + c;
          at.position.setXYZ(v, g.P.getX(i), g.P.getY(i), g.P.getZ(i)); at.uv.setXY(v, U.getX(i), U.getY(i));
          at.sA.setXYZW(v, o.a.x, o.a.y, o.a.z, o.r); at.sB.setXYZW(v, o.b.x, o.b.y, o.b.z, o.kind); at.sK.setXY(v, o.thick, o.seed);
        }
        n++;
      }
    }
    return n;
  }

  // ---------- drops that hit somebody ----------
  let tick = 0;
  const _s = new THREE.Vector3(), _t = new THREE.Vector3(), _w = new THREE.Vector3(), _l = new THREE.Vector3(), _o = new THREE.Vector3(), _n = new THREE.Vector3(), _bo = new THREE.Vector3(), _bn = new THREE.Vector3(), _v = new THREE.Vector3(), _e = new THREE.Vector3();
  const found = { p: null, d: Infinity };   // (s: that part here, t: the triangle)
  // the skin nearest to a point in the world -> found.p, _bo (where, resting shape), _bn (facing), found.d
  function seek(at, pad = 0.02) {
    found.p = null; found.d = Infinity;
    for (const S of D.skins().apes.values()) look(S, S.mesh.boundingSphere, at, pad);
    for (const S of hosts.values()) if (S.shown()) look(S, S.ball(), at, pad);
    return found.p;
  }
  function look(S, b, at, pad) {
    if (b.center.distanceToSquared(at) < b.radius * b.radius) {
      for (const s of S.parts) {
        if (!s.shown || !s.p.node.visible) continue;
        if (s.invAt !== tick) { s.invAt = tick; if (S.host) S.pose(s.p); (s.inv ??= new THREE.Matrix4()).copy(s.p.node.matrixWorld).invert(); }
        _l.copy(at).applyMatrix4(s.inv);
        const x = s.p.kit.box;
        if (_l.x < x.min.x - pad || _l.x > x.max.x + pad || _l.y < x.min.y - pad || _l.y > x.max.y + pad || _l.z < x.min.z - pad || _l.z > x.max.z + pad) continue;
        const d = closest(s.geo, _l.add(s.p.kit.center), _o, _n);
        if (Math.abs(d) < Math.abs(found.d) && (!S.host || S.of(s.geo, near) === s.p)) { found.d = d; found.p = s.p; found.s = s; found.t = near; _bo.copy(_o); _bn.copy(_n); }
      }
    }
  }
  // the same on one player only
  function on(H, at, pad = 0.02) { found.p = null; found.d = Infinity; look(H, H.ball(), at, pad); return found.p; }
  // a drop at `at`, flying v, this thick. armed: it has been out in the air. -> 0 nothing near, 1 in or at a body, 2 it landed
  function touch(at, v, size, armed) {
    if (!seek(at) || found.d > 0.007) return 0;
    if (!armed || found.d < -0.045) return 1;
    _v.copy(v).transformDirection(found.s.inv);          // which way it flew, over the skin
    const speed = v.length(), into = -_v.dot(_bn);
    if (into < -0.2) return 1;
    _v.addScaledVector(_bn, into);
    const r = clamp(size * rnd(2.8, 5.8), 0.0055, 0.027), tail = speed > 0.8 ? r * rnd(0.5, 1.6) * clamp(speed / 2, 0.4, 1.6) * _v.length() : 0;
    mark(found.p, _bo, r, SPLAT, rnd(0.7, 1), _e.copy(_bo).addScaledVector(_v.normalize(), tail));
    if (speed > 1.4 && Math.random() < 0.5) mark(found.p, _bo, rnd(0.02, 0.05), SPRAY, rnd(0.6, 1));
    if (size > 0.0034 && Math.random() < 0.5) run(found.p, _bo, size * 26);
    return 2;
  }

  // ---------- blood running down the skin ----------
  const runs = [];
  // from a (resting shape), as long as this (m)
  function run(p, a, long, wide = rnd(0.0024, 0.0042)) {
    if (runs.length >= RUNS || D.low() || !(p.ape.host || D.skins().apes.has(p.ape))) return;
    runs.push({ ape: p.ape, p, a: a.clone(), last: a.clone(), left: long * rnd(0.6, 1.4), v: 0, top: rnd(0.05, 0.16), wide, wait: rnd(0, 0.35), sway: rnd(-1, 1) });
  }
  const _g = new THREE.Vector3(), _i = new THREE.Matrix4();
  function flow(o, dt) {
    if ((o.wait -= dt) > 0) return true;
    if (o.ape.host ? !hosts.has(o.ape.key) || !o.ape.shown() : !o.p.node.parent || !D.skins().apes.has(o.ape)) return false;
    if (o.ape.host) o.ape.pose(o.p);
    _g.set(0, -1, 0).transformDirection(_i.copy(o.p.node.matrixWorld).invert());
    // where it is now, on this part or the next
    let best = Infinity, on = null;
    for (const p of mates(o.p)) for (const m of p.skins ?? []) { const d = Math.abs(closest(m.geometry, o.a, _o, _n)); if (d < best) { best = d; on = o.ape.host ? o.ape.of(m.geometry, near) : p; _bo.copy(_o); _bn.copy(_n); } }
    if (best > 0.02) return false;
    if (!on) return false;
    if (o.ape.host && on !== o.p) o.ape.pose(on);
    o.p = on; o.a.copy(_bo);
    const under = _bn.dot(_g);
    if (o.last.distanceToSquared(o.a) > 0.000025 || o.first !== false) { o.first = false; mark(on, o.last, o.wide * rnd(0.85, 1.2), RUN, clamp(0.55 + o.left * 3, 0.55, 0.95), o.a); o.last.copy(o.a); }
    _g.addScaledVector(_bn, -under);                     // down, along the skin
    const steep = _g.length();
    if (under > 0.8 || steep < 0.12) {                   // nowhere further down: it gathers, and drips
      if (under > 0.4 && Math.random() < dt * 2.5) { D.blood().emit(on.node.localToWorld(_w.copy(o.a).sub(on.kit.center)), _v.set(0, -1, 0), 1, 0.05, 0.03); o.left -= 0.02; }
      return (o.left -= dt * 0.012) > 0;
    }
    if (Math.random() < dt * 1.3) { o.wait = rnd(0.05, 0.6); mark(on, o.a, o.wide * rnd(1.35, 1.9), RUN, 0.95); }   // (it stops, fills up, and goes on)
    o.v += (o.top * steep - o.v) * Math.min(1, dt * 3);
    o.sway = clamp(o.sway * (1 - 2 * dt) + rnd(-1, 1) * Math.sqrt(dt) * 1.6, -1, 1);
    o.a.addScaledVector(_g, o.v * dt / steep).addScaledVector(_v.crossVectors(_bn, _g), o.sway * 0.35 * o.v * dt / steep);
    o.top *= 1 - dt * 0.25;
    if ((o.left -= o.v * dt) > 0) return true;
    mark(on, o.a, o.wide * 1.7, RUN, 0.95);              // the bead at its foot
    return false;
  }
  // a fresh wound w (piece, pts, n), its edge as the cut's outline: soaked round it, and it runs
  function wound(p, rim, k = 1) {
    const step = Math.max(1, Math.floor(rim.length / 12));
    for (let i = 0; i < rim.length; i += step) mark(p, rim[i], rnd(0.018, 0.034) * (0.7 + 0.3 * k), i % 2 ? SOAK : SPLAT, 0.95);
    for (let i = 0; i < 2 + 3 * k; i++) run(p, rim[(Math.random() * rim.length) | 0], rnd(0.06, 0.26) * (0.6 + 0.4 * k));
  }
  // holes and gashes in the skin (pts: in the part's frame), about this wide
  function hurt(p, pts, r, k = 0.5) {
    const n = Math.min(pts.length, 8), P = (i) => pts[Math.min(pts.length - 1, Math.floor((i + 0.5) / n * pts.length))].clone().add(p.kit.center);
    for (let i = 0; i < n; i++) { const a = P(i); mark(p, a, r * rnd(0.9, 1.3), SOAK, 0.95); mark(p, a, r * rnd(0.5, 0.8), SPLAT, 0.95); }
    mark(p, P(n >> 1), 0.045 + r, SPRAY, 0.9);
    for (let i = 0; i < 1.5 + 2.5 * k; i++) run(p, P((Math.random() * n) | 0), rnd(0.07, 0.24) * (0.6 + 0.5 * k), rnd(0.003, 0.0052));
  }
  // ---------- bruises (Shady, Dec 23: "skin bruises and swells where punched") ----------
  // A red mark at once, then it darkens and swells for some seconds. Hit again in the same place, it gets worse.
  const bruises = [];          // { p, a, r, k: how bad it will be, on: how bad it is, t }
  function bruise(p, a, k) {
    let b = bruises.find((o) => o.p.ape === p.ape && o.a.distanceToSquared(a) < 0.0022);
    if (b) { b.k = Math.min(1, Math.max(b.k, 0.3) + 0.45 * k); b.r = Math.min(0.075, b.r + 0.007 * k); b.t = 0; return b.k; }
    b = { p, a: a.clone(), r: 0.034 + 0.022 * k, k: 0.32 + 0.5 * k, on: 0.2, t: 0 };
    if (bruises.push(b) > BRUISES) bruises.shift();
    return b.k;
  }
  function stepBruises(dt) {
    for (const b of bruises) {
      if ((b.t -= dt) > 0 || b.on >= b.k) continue;
      b.t = 0.55; b.on = Math.min(b.k, b.on + 0.075);
      mark(b.p, b.a, b.r * (0.75 + 0.45 * b.on), BRUISE, b.on);
    }
  }
  // a fist landed at about `at` (world), going d: on a body or a player. A bad one splits the skin
  function punched(at, d, k) {
    for (let s = -0.1; s < 0.16; s += 0.012) {
      if (!seek(_s.copy(at).addScaledVector(d, s)) || found.d > 0.01) continue;
      const p = found.p, a = _bo.clone(), bad = bruise(p, a, k);
      if (bad > 0.7 && k > 0.45) {
        mark(p, a, rnd(0.007, 0.011), SPLAT, 0.95);
        for (let i = 0; i < 2; i++) run(p, a, rnd(0.05, 0.14), rnd(0.0026, 0.004));
      }
      return p;
    }
    return null;
  }
  // the same on a player who was hit at about `at` (world), from the way d
  function hit(at, d, r = 0.02, k = 0.5) {
    for (let s = -0.14; s < 0.34; s += 0.015) {
      found.p = null; found.d = Infinity;
      for (const S of hosts.values()) if (S.shown()) look(S, S.ball(), _s.copy(at).addScaledVector(d, s), 0.02);
      if (found.p && found.d < 0.012) { hurt(found.p, [_bo.clone().sub(found.p.kit.center)], r, k); return; }
    }
  }

  // a wound that bursts at arm's length: whoever stands there gets it over them, face and chest. k 0..1 how badly
  function shower(at, k) {
    if (D.low()) return;
    for (const S of hosts.values()) {
      if (!S.shown()) continue;
      const c = S.ball().center, far = c.distanceTo(at);
      for (let i = Math.round(18 * k * clamp(S.near - far, 0, 1)); i > 0; i--) {
        _t.set(c.x + rnd(-0.3, 0.3), c.y + rnd(-0.25, 0.45), c.z + rnd(-0.3, 0.3)).sub(at).normalize();
        for (let s = 0; s < far + 0.3; s += 0.025) {
          found.p = null; found.d = Infinity;
          look(S, S.ball(), _s.copy(at).addScaledVector(_t, s), 0.02);
          if (!found.p || found.d > 0.014) continue;
          _v.copy(_t).transformDirection(found.s.inv).addScaledVector(_bn, -_v.dot(_bn));
          const r = rnd(0.008, 0.026) * (0.7 + 0.5 * k);
          mark(found.p, _bo, r, SPLAT, rnd(0.75, 1), _e.copy(_bo).addScaledVector(_v, r * 1.6));
          mark(found.p, _bo, rnd(0.035, 0.075), SPRAY, rnd(0.7, 1));
          if (Math.random() < 0.3) run(found.p, _bo, rnd(0.05, 0.16));
          break;
        }
      }
    }
  }

  // ---------- players ----------
  // Their skins bend with many bones: each bone counts as a part, with the skin it moves most. One bone's frame here is
  // the skin's resting shape, moved the way that bone has moved.
  const hosts = new Map();
  // meshes: skinned, painted with toneMat; mats: their materials; shown() -> are they in play as an ape
  // o, for a monster (baboon/skin.js): size of the picture, middle: the bone its middle is at, round: m from there to its
  // furthest, near: m a burst reaches it from, dress: the marks that are on it from the start [{ a, b, r, kind, thick }], and it never dries off
  function addHost(key, meshes, mats, shown, o = {}) {
    removeHost(key);
    const H = { host: true, key, mats, shown, meshes, size: o.size, near: o.near ?? 1.5, dress: o.dress, parts: [], skinsOf: [], joints: [] }, owner = new Map(), sphere = new THREE.Sphere(new THREE.Vector3(), o.round ?? 1.05), middle = Math.max(0, meshes[0].skeleton?.bones.findIndex((b) => b.name === o.middle) ?? 0), zero = new THREE.Vector3(), v = new THREE.Vector3();
    for (const m of meshes) {
      const geometry = m.geometry, P = geometry.attributes.position, n = P.count, best = new Uint8Array(n), boxes = [], own = [];
      gridOf(geometry);
      const I = geometry.attributes.skinIndex, W = geometry.attributes.skinWeight;
      for (let i = 0; i < n; i++) {
        let b = 0;
        if (I) for (let k = 1; k < 4; k++) if (W.getComponent(i, k) > W.getComponent(i, b)) b = k;
        best[i] = I ? I.getComponent(i, b) : 0;
        (boxes[best[i]] ??= new THREE.Box3()).expandByPoint(v.fromBufferAttribute(P, i));
      }
      boxes.forEach((box, b) => {
        const node = new THREE.Object3D(), p = { ape: H, kind: 'player', node, kit: { center: zero, box }, skins: [{ geometry }], mesh: m, bone: m.skeleton ? b : -1 };
        node.matrixAutoUpdate = node.matrixWorldAutoUpdate = false;
        own[b] = p; H.parts.push({ p, geo: geometry, shown: true });
      });
      owner.set(geometry, { best, own }); H.skinsOf.push(own.find((p) => p));
    }
    H.pose = (p) => { const m = p.mesh, M = p.node.matrixWorld; if (p.bone < 0) M.copy(m.matrixWorld); else M.multiplyMatrices(m.skeleton.bones[p.bone].matrixWorld, m.skeleton.boneInverses[p.bone]).multiply(m.bindMatrix); };
    H.of = (geo, t) => { const o = owner.get(geo), ix = geo.index; return o?.own[o.best[ix ? ix.getX(t * 3) : t * 3]] ?? null; };
    H.ball = () => { const m = meshes[0]; sphere.center.setFromMatrixPosition(m.skeleton ? m.skeleton.bones[middle].matrixWorld : m.matrixWorld); return sphere; };
    H.boneOf = (geo, i) => owner.get(geo).best[i];
    hosts.set(key, H);
    if (H.dress) coatOf(H);
    return H;
  }
  function removeHost(key) { const H = hosts.get(key); if (H) { drop(H); hosts.delete(key); } }
  function wash() { for (const H of hosts.values()) drop(H); }
  function step(dt) {
    tick++; now += dt;
    for (const H of hosts.values()) if (H.dress && !D.low() && H.shown() && !pics.has(H)) picOf(H);
    for (const e of pics.values()) for (const u of e.at) u.value = stamp(e);
    stepBruises(dt);
    for (const [ape, e] of pics) if (ape.host) { if (ape.dress) e.left = DRY; else e.dry += dt; if ((e.left -= dt) < 0 || !ape.shown()) drop(ape); }   // (dead or gone: a clean body comes back)
    for (let i = runs.length - 1; i >= 0; i--) if ((i + tick) % 2 === 0 && !flow(runs[i], dt * 2)) runs.splice(i, 1);
  }
  return { touch, seek, on, found, skin, mark, run, wound, hurt, bruise, punched, bruises, step, draw, warm, drop, matOf, hit, shower, addHost, removeHost, wash, hosts, pics, runs, get at() { return _bo; }, get facing() { return _bn; } };
}
