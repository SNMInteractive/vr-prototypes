// Bullet holes (Shady, Dec 23: "when you shoot at some one they have a realistic bullet hole"). Before this a shot left
// a raised red flower on the dummies, and nothing but blood on a player who was still alive.
//
// A hole is a small patch laid on the skin that bends with it. Its shader looks into the hole: for every dot it works
// out where the line from your eye meets the wall of the way the bullet took, so it has real depth, in both eyes and as
// you move, without a hole in the mesh.
//   going in: round and clean, the skin scraped raw and dark round it, longer when the shot came in at a slant
//   coming out: bigger, torn open in points that stand out from the skin, flesh showing
//
// On a body (weapons/flesh.js) the patches are among its wounds (p.shapes, hole: true): they are cut and torn with it.
// Living players have them too: every screen follows the pellets of a shot into the ape it hit (shot), so nothing new
// goes over the net. A blade's gash (cut) lies in the plane the blade went through, and bends round the body with the skin.
// They stay until the blood has dried off (gore/spatter.js) or the ape dies: then its body has them.
import * as THREE from 'three';
import { closest } from './spatter.js';

const MAX = 24;                                  // on one player; more replace the oldest
export const MOUTH = { in: 0.64, out: 0.62 };    // the open part of a hole, x the size the weapon gives
// rings of the patch: how far out (x the mouth), how high (m): the points round an exit stand up
const RINGS = { in: [[0.95, 0], [1.35, 0], [1.9, 0], [2.6, -0.0003]], out: [[0.9, 0.0012], [1.2, 0.0026], [1.75, 0.0008], [2.6, -0.0003]] }, SEG = 14, LIFT = 0.0009;
const _a = new THREE.Vector3(), _o = new THREE.Vector3(), _n = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _e = new THREE.Vector3(), _f = new THREE.Vector3();

// The patch of one hole. geos: the skins it may lie on; at, n: where and which way the skin faces; way: how the bullet
// flew (all in the resting shape); r: the mouth (m). -> a shape as in flesh.js addShape, less c (the part's middle)
export function patch(geos, at, n, way, r, out, seed, c) {
  // longer the way it flew, when that is along the skin
  const into = Math.abs(way.dot(n)), slant = out ? 1 : Math.min(1.8, 1 / Math.max(0.3, into));
  _x.copy(way).addScaledVector(n, -way.dot(n));
  if (_x.lengthSq() < 0.01) _x.set(Math.abs(n.y) < 0.8 ? 0 : 1, Math.abs(n.y) < 0.8 ? 1 : 0, 0).addScaledVector(n, -(Math.abs(n.y) < 0.8 ? n.y : n.x));
  _x.normalize(); _y.crossVectors(n, _x);
  const pos = [], uv = [], col = [], idx = [], list = RINGS[out ? 'out' : 'in'];
  const put = (u, v, h) => {
    _a.copy(at).addScaledVector(_x, u * r * slant).addScaledVector(_y, v * r);
    let best = 0.02, bx = _a.x, by = _a.y, bz = _a.z, nx = n.x, ny = n.y, nz = n.z;
    for (const g of geos) { const d = Math.abs(closest(g, _a, _o, _n)); if (d < best && _n.dot(n) > 0.2) { best = d; bx = _o.x; by = _o.y; bz = _o.z; nx = _n.x; ny = _n.y; nz = _n.z; } }
    const up = LIFT + h * Math.min(1.4, r / 0.011);
    pos.push(bx + nx * up - c.x, by + ny * up - c.y, bz + nz * up - c.z); uv.push(u, v); col.push(seed, out ? 1 : 0, r * 20);
  };
  put(0, 0, out ? 0.0006 : 0);
  list.forEach(([k, h], j) => { for (let i = 0; i < SEG; i++) { const w = (i + (j % 2) / 2) / SEG * Math.PI * 2; put(Math.cos(w) * k, Math.sin(w) * k, h); } });
  for (let i = 0; i < SEG; i++) idx.push(0, 1 + i, 1 + (i + 1) % SEG);
  for (let j = 1; j < list.length; j++) for (let i = 0; i < SEG; i++) {
    const e = (i + 1) % SEG, A = 1 + (j - 1) * SEG, B = 1 + j * SEG;
    if (j % 2) idx.push(A + i, B + i, A + e, A + e, B + i, B + e); else idx.push(A + i, B + i, B + e, A + i, B + e, A + e);
  }
  // smooth: the light comes from the shader's own slopes
  const nor = new Float32Array(pos.length);
  for (let i = 0; i < idx.length; i += 3) {
    const [p, q, s] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
    _e.set(pos[q] - pos[p], pos[q + 1] - pos[p + 1], pos[q + 2] - pos[p + 2]).cross(_f.set(pos[s] - pos[p], pos[s + 1] - pos[p + 1], pos[s + 2] - pos[p + 2]));
    for (const k of [p, q, s]) { nor[k] += _e.x; nor[k + 1] += _e.y; nor[k + 2] += _e.z; }
  }
  for (let i = 0; i < nor.length; i += 3) { _e.set(nor[i], nor[i + 1], nor[i + 2]).normalize(); nor[i] = _e.x; nor[i + 1] = _e.y; nor[i + 2] = _e.z; }
  return { pos, uv, col, idx, nor, hole: true };
}

// The patch of a cut (Shady, Dec 23: "realistic layering"): the same trick for a blade's gash. How deep it went decides
// what shows in it: skin and fat, then muscle, then bone.
// line: [{ s (m along it from the middle), p, n }] on the skin, less c; len, wide: how long, half how wide (m); deep: 0..1;
// where: what lies under the skin there, GASH.belly ... ; b: across it, for every point
export const GASH = { belly: 0, chest: 1, limb: 2, head: 3 };
const ACROSS = [-2.5, -1.45, -0.8, 0, 0.8, 1.45, 2.5];
export function slash(geos, line, len, wide, deep, where, seed, c) {
  const pos = [], nor = [], uv = [], col = [], idx = [], m = ACROSS.length, t = _x, b = _y;
  line.forEach((L, i) => {
    const A = line[Math.max(0, i - 1)], B = line[Math.min(line.length - 1, i + 1)];
    _e.copy(A.n).add(L.n).add(B.n).normalize();
    t.subVectors(B.p, A.p).normalize(); b.crossVectors(_e, t).normalize();
    const N = _f.copy(_e);
    for (const k of ACROSS) {
      _a.copy(L.p).add(c).addScaledVector(b, k * wide);
      let best = 0.02, px = _a.x, py = _a.y, pz = _a.z, nx = N.x, ny = N.y, nz = N.z;
      for (const g of geos) { const d = Math.abs(closest(g, _a, _o, _n)); if (d < best && _n.dot(N) > 0.2) { best = d; px = _o.x; py = _o.y; pz = _o.z; nx = _n.x; ny = _n.y; nz = _n.z; } }
      const lip = Math.abs(Math.abs(k) - 1.45) < 0.1 ? 0.0011 * Math.max(0, 1 - (L.s / len * 2) ** 2) : 0, up = LIFT + lip;   // (the skin beside it stands up a little)
      // (halfway between that triangle and the line's own normal: no facets in the shine)
      nor.push(nx + N.x, ny + N.y, nz + N.z);
      pos.push(px + nx * up - c.x, py + ny * up - c.y, pz + nz * up - c.z);
      uv.push(L.s / len * 2.16, k); col.push(where + 0.05 + 0.9 * seed, 2 + 0.98 * deep, Math.round(len * 200) + Math.min(0.98, wide * 20));
    }
    if (i) for (let j = 0; j < m - 1; j++) { const q = (i - 1) * m + j, r = i * m + j; idx.push(q, r, q + 1, q + 1, r, r + 1); }
  });
  for (let i = 0; i < nor.length; i += 3) { const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1; for (let k = 0; k < 3; k++) nor[i + k] /= l; }
  return { pos, uv, col, idx, nor: Float32Array.from(nor), hole: true };
}

// uv: from the hole's middle, 1 = the edge of its mouth; color: (seed, 1 coming out, mouth in 5 cm)
// a cut: uv.x along it (1 = its end), uv.y across (1 = its half width); color: (where + seed, 2 + how deep, half width in 5 cm + its length in 5 mm)
export function holeMaterial() {
  const mat = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 color;\nvarying vec2 vH;\nvarying vec3 vK;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = uv; vK = color;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec2 vH;
varying vec3 vK;
float hWet = 0.0;
vec3 hGlint = vec3( 0.0 );
float hHash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float hNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hHash( i ), hHash( i + vec2( 1, 0 ) ), f.x ), mix( hHash( i + vec2( 0, 1 ) ), hHash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
// how far out the torn edge is, by the direction from the middle
float hEdge( vec2 d, float s, float o ) {
  float n = hNoise( d * 2.6 + s * 41.0 ) - 0.5, m = hNoise( d * 6.5 + s * 73.0 ) - 0.5;
  return 1.0 + mix( n * 0.16 + m * 0.10, n * 0.75 + m * 0.5, o );
}
// half the width of a cut at u along it (in its half widths)
float gWide( float u, float s ) { return pow( max( 1.0 - u * u, 0.0 ), 0.62 ) * ( 0.8 + 0.3 * hNoise( vec2( u * 4.0, s * 37.0 ) ) ); }
// ... z mm deep, when it is d mm deep: it narrows down to a crease, or (b: 1) to a flat bed of bone
float gIn( float z, float d, float b ) { return 1.0 - pow( clamp( z / d, 0.0, 1.0 ), mix( 0.75, 1.25, b ) ); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if ( vK.y > 1.5 ) {   // ---------- a cut ----------
  float s = fract( vK.x ), where = floor( vK.x ), deep = ( vK.y - 2.0 ) / 0.98, W = fract( vK.z ) * 50.0, u = vH.x, v = vH.y, per = 2.16 / ( floor( vK.z ) * 5.0 );   // (W: mm; per: u for a mm)
  vec3 P1 = dFdx( - vViewPosition ), P2 = dFdy( - vViewPosition ), C1 = cross( P2, normal ), C2 = cross( normal, P1 );
  vec2 u1 = dFdx( vH ), u2 = dFdy( vH );
  float det = dot( P1, C1 );
  det = abs( det ) < 1e-12 ? 1e-12 : det;
  vec3 T = ( C1 * u1.x + C2 * u2.x ) / det, B = ( C1 * u1.y + C2 * u2.y ) / det;
  vec3 Bn = B / max( length( B ), 1e-6 ), Tn = normalize( cross( Bn, normal ) );   // (from one triangle to the next only the smooth normal turns)
  Bn = normalize( cross( normal, Tn ) ); if ( dot( Tn, T ) < 0.0 ) Tn = - Tn;
  float along = u / per;                               // mm along it
  float w = gWide( u, s ) + 0.0001, rag = ( hNoise( vec2( along * 0.35, sign( v ) * 3.0 + s * 19.0 ) ) - 0.5 ) * 0.1;
  float e = ( abs( v ) - w - rag * step( 0.05, w ) ) * W, ae = clamp( fwidth( v ) * W, 0.05, 3.0 );   // mm outside its edge
  float end = max( abs( u ) - 1.0, 0.0 ) / per;
  if ( end > 0.0 ) e = max( e, end );
  float g1 = hNoise( vec2( along * 0.16, v * W * 0.16 ) + s * 17.0 ), g2 = hNoise( vec2( along * 0.6, v * W * 0.6 ) + s * 29.0 );
  // the skin beside it: a pale swollen lip, scraped red, then blood soaked in
  vec3 col = mix( vec3( 0.36, 0.09, 0.07 ), vec3( 0.13, 0.006, 0.008 ), smoothstep( 0.3, 1.8, e + g2 * 1.2 - 0.4 ) );
  float a = 1.0 - smoothstep( 1.2, W * 0.75 + 1.4, e + ( g1 - 0.5 ) * W * 0.8 + ( g2 - 0.5 ) * 1.6 );
  float wet = 0.45 + 0.4 * g1;
  vec3 N = normalize( normal - Bn * sign( v ) * 0.5 * smoothstep( 2.4, 0.4, e ) + ( Bn * ( g2 - 0.5 ) + Tn * ( g1 - 0.5 ) ) * 0.5 );
  float in1 = 1.0 - smoothstep( - ae, ae * 0.4, e );
  if ( in1 > 0.0 ) {
    // what lies under the skin here, mm down: where the fat ends, where bone is
    float fat = where < 0.5 ? 7.5 : where < 1.5 ? 4.8 : where < 2.5 ? 3.6 : 2.2, bone = where < 0.5 ? 90.0 : where < 1.5 ? 16.5 : where < 2.5 ? 15.0 : 6.0;
    fat *= 0.8 + 0.4 * hNoise( vec2( along * 0.07, s * 11.0 ) );
    float goes = mix( 4.5, where < 0.5 ? 30.0 : 24.0, deep ) * ( 0.35 + 0.65 * min( w, 1.0 ) );
    if ( where > 0.5 && where < 1.5 ) bone += 40.0 * smoothstep( 0.3, 0.5, abs( fract( along / 38.0 + s ) - 0.5 ) * 2.0 );   // (between two ribs it goes on)
    float hard = smoothstep( bone - 1.0, bone + 1.0, goes ), d = min( goes, bone );
    // where your line of sight meets a side of it
    vec3 V = normalize( - vViewPosition );
    float dz = max( - dot( V, normal ), 0.05 );
    vec2 dv = vec2( dot( V, Tn ), dot( V, Bn ) ) / dz;                                // mm along and across for a mm down
    float z = 0.0, st = d / 12.0;
    for ( int i = 0; i < 12; i ++ ) { float zz = z + st; if ( abs( v * W + dv.y * zz ) > gWide( u + dv.x * zz * per, s ) * W * gIn( zz, d, hard ) ) break; z = zz; }
    for ( int i = 0; i < 5; i ++ ) { st *= 0.5; float zz = z + st; if ( zz < d && abs( v * W + dv.y * zz ) < gWide( u + dv.x * zz * per, s ) * W * gIn( zz, d, hard ) ) z = zz; }
    float x = along + dv.x * z, y = v * W + dv.y * z, side = sign( y );
    float f1 = hNoise( vec2( x * 0.22, z * 0.3 + side * 9.0 ) + s * 61.0 ), f2 = hNoise( vec2( x * 0.85, z * 0.95 + side * 5.0 ) + s * 31.0 ), grain = hNoise( vec2( x * 0.12 + z * 0.1, z * 2.6 + side * 7.0 ) + s * 13.0 );
    float zz = z + ( f1 - 0.5 ) * 1.6 + ( f2 - 0.5 ) * 0.6;
    float az = clamp( fwidth( zz ), 0.1, 1.2 ) * 0.7;
    vec3 wall = mix( vec3( 0.62, 0.34, 0.27 ), vec3( 0.5, 0.17, 0.12 ), f2 );          // the skin cut through
    float lobe = smoothstep( 0.1, 0.55, abs( f2 - 0.5 ) * 2.0 + 0.25 * f1 );           // fat: yellow lumps in a net of red
    wall = mix( wall, mix( vec3( 0.42, 0.1, 0.035 ), vec3( 0.78, 0.44, 0.11 ), lobe ), smoothstep( 1.3 - az, 1.3 + az, zz ) );
    wall = mix( wall, vec3( 0.62, 0.44, 0.38 ), smoothstep( fat - 0.5 - az, fat - 0.5 + az, zz ) );   // the white sheath
    wall = mix( wall, mix( vec3( 0.1, 0.002, 0.004 ), vec3( 0.36, 0.022, 0.02 ), smoothstep( 0.25, 0.8, grain ) ), smoothstep( fat + 0.2 - az, fat + 0.2 + az, zz ) );   // muscle
    float bed = hard * smoothstep( bone - 1.3, bone - 0.6, z + ( f2 - 0.5 ) * 0.8 );
    wall = mix( wall, mix( vec3( 0.42, 0.22, 0.12 ), vec3( 0.7, 0.55, 0.36 ), 0.2 + 0.8 * f1 ), bed );
    // blood: down the sides in runs, and gathered in the bottom
    float low = smoothstep( d * 0.7, d * 0.98, z + ( f1 - 0.5 ) * 3.0 ) * ( 1.0 - 0.55 * bed ), run = smoothstep( 0.58, 0.74, hNoise( vec2( x * 0.45, side * 5.0 + s * 71.0 ) ) + 0.14 * f2 );
    wall = mix( wall, wall * vec3( 0.5, 0.06, 0.05 ) + vec3( 0.035, 0.0, 0.001 ), max( low, run * 0.85 ) * 0.72 + 0.26 );
    wall *= mix( 1.0, 0.42, smoothstep( 0.0, 22.0, z ) );                              // less light down there
    vec3 Nw = normalize( normal * mix( 0.9, 2.0, max( bed, low ) ) - Bn * side + ( Bn * ( f2 - 0.5 ) + Tn * ( f1 - 0.5 ) ) * 0.55 );
    col = mix( col, wall, in1 ); N = normalize( mix( N, Nw, in1 ) );
    wet = mix( wet, 0.3 + 0.55 * max( low, run ), in1 ); a = max( a, in1 );
  }
  if ( a < 0.01 ) discard;
  normal = N; hWet = wet;
  diffuseColor = vec4( col, a );
} else {
  float o = step( 0.5, vK.y ), s = vK.x, l = length( vH );
  vec2 dir = vH / max( l, 1e-4 );
  float R = hEdge( dir, s, o ), q = l / R, aq = clamp( fwidth( q ), 0.02, 0.6 );
  // the skin's own directions, as you see them
  vec3 P1 = dFdx( - vViewPosition ), P2 = dFdy( - vViewPosition ), C1 = cross( P2, normal ), C2 = cross( normal, P1 );
  vec2 u1 = dFdx( vH ), u2 = dFdy( vH );
  float det = dot( P1, C1 );
  det = abs( det ) < 1e-12 ? 1e-12 : det;
  vec3 T = ( C1 * u1.x + C2 * u2.x ) / det, B = ( C1 * u1.y + C2 * u2.y ) / det;    // (how fast vH grows, per m)
  vec3 Rv = T * dir.x + B * dir.y;
  Rv /= max( length( Rv ), 1e-6 );                                                    // away from the middle
  float g1 = hNoise( vH * 5.0 + s * 17.0 ), g2 = hNoise( vH * 13.0 + s * 29.0 ), fib = hNoise( vec2( atan( dir.y, dir.x ) * 9.0, l * 1.7 ) + s * 53.0 );

  // ---- round the hole ----
  vec3 raw = mix( vec3( 0.46, 0.10, 0.07 ), vec3( 0.2, 0.018, 0.016 ), g1 );        // skin scraped off
  vec3 col = mix( vec3( 0.022, 0.006, 0.006 ), raw, smoothstep( 1.02, 1.3 + 0.2 * g1, q ) );
  col = mix( col, vec3( 0.075, 0.003, 0.005 ), smoothstep( 1.45, 1.8, q ) * 0.8 );   // blood in the fur
  float a = 1.0 - smoothstep( 1.5, 2.05, q + ( g1 - 0.5 ) * 0.75 + ( g2 - 0.5 ) * 0.3 );
  float slope = - 0.75 * smoothstep( 1.55, 1.05, q );                                // pressed in
  float wet = 0.35 + 0.5 * g1;
  if ( o > 0.5 ) {                                                                    // torn open from inside: flesh, in points
    float rim = smoothstep( 1.0, 1.1, q ) * smoothstep( 1.42, 1.16, q );
    col = mix( vec3( 0.2, 0.008, 0.01 ), vec3( 0.42, 0.05, 0.04 ), fib ) * ( 0.55 + 0.6 * g2 );
    col = mix( col, vec3( 0.42, 0.13, 0.10 ), rim * ( 0.15 + 0.5 * fib ) );          // the skin's torn edge, turned out
    col = mix( col, vec3( 0.085, 0.002, 0.005 ), smoothstep( 1.3, 1.75, q + ( fib - 0.5 ) * 0.6 ) );
    a = 1.0 - smoothstep( 1.55, 2.25, q + ( fib - 0.5 ) * 0.9 + ( g2 - 0.5 ) * 0.3 );
    slope = mix( - 0.9, 0.85, smoothstep( 1.02, 1.28, q ) ) * smoothstep( 2.0, 1.4, q );
    wet = 0.85;
  }
  vec3 N = normalize( normal + Rv * slope + ( T * ( g2 - 0.5 ) + B * ( g1 - 0.5 ) ) / max( length( T ), 1e-6 ) * 0.45 );

  // ---- in the hole: where your line of sight meets its wall ----
  float in1 = 1.0 - smoothstep( 1.0 - aq, 1.0 + aq * 0.4, q );
  if ( in1 > 0.0 ) {
    vec3 V = normalize( - vViewPosition );
    vec2 dv = vec2( dot( V, T ), dot( V, B ) );
    float dz = max( - dot( V, normal ), 0.02 ) / ( vK.z * 0.05 );                     // (deeper, in mouths per m)
    dv /= dz;                                                                         // sideways for one mouth of depth
    float A = max( dot( dv, dv ), 1e-5 ), Bq = dot( vH, dv ), W = R * 1.02, Cq = min( dot( vH, vH ) - W * W, 0.0 );
    float D = ( - Bq + sqrt( Bq * Bq - A * Cq ) ) / A;                                // how deep
    vec2 h = vH + dv * D, hd = h / max( length( h ), 1e-4 );
    float f = hNoise( vec2( atan( hd.y, hd.x ) * 5.0, D * 2.2 ) + s * 61.0 );
    float k = D + ( f - 0.5 ) * 0.25;
    vec3 wall = mix( vec3( 0.40, 0.11, 0.085 ), vec3( 0.42, 0.21, 0.09 ), smoothstep( 0.10, 0.24, k ) );   // skin, a little fat, meat
    wall = mix( wall, mix( vec3( 0.26, 0.008, 0.012 ), vec3( 0.12, 0.002, 0.005 ), f ), smoothstep( 0.26, 0.48, k ) );
    wall = mix( wall, vec3( 0.14, 0.003, 0.006 ), 0.45 );                             // blood over all of it
    wall *= exp( - max( D - 0.15, 0.0 ) * mix( 1.35, 0.95, o ) );                      // and no light further in
    vec3 Nw = normalize( normal * 0.45 - ( T * hd.x + B * hd.y ) / max( length( T * hd.x + B * hd.y ), 1e-6 ) );
    col = mix( col, wall, in1 ); N = normalize( mix( N, Nw, in1 ) );
    wet = mix( wet, exp( - D * 1.5 ), in1 ); a = max( a, in1 );
  }
  if ( a < 0.01 ) discard;
  normal = N; hWet = wet;
  diffuseColor = vec4( col, a );
}`)
      .replace('#include <lights_lambert_pars_fragment>', THREE.ShaderChunk.lights_lambert_pars_fragment.replace('reflectedLight.directDiffuse +=', `hGlint += directLight.color * ( dotNL * pow( saturate( dot( geometryNormal, normalize( directLight.direction + geometryViewDir ) ) ), 55.0 ) );
          reflectedLight.directDiffuse +=`))
      .replace('#include <opaque_fragment>', 'outgoingLight += hGlint * hWet * vec3( 0.26, 0.2, 0.19 );\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => 'bulletHole';
  return mat;
}

// D: mat, spatter, skins, emitBlood, flesh()
export function createHoles(D) {
  const worn = new Map();        // player (gore/spatter.js addHost) -> { list, meshes: Map(their mesh -> ours) }
  const queue = [];              // shots still to be followed into somebody: one a frame
  const ZERO = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), EAST = new THREE.Vector3(1, 0, 0), _s = new THREE.Vector3(), _d = new THREE.Vector3(), _w = new THREE.Vector3();

  // The skins along a line, from s0 to s1 m: the first it goes in through and the last it comes out of
  const mark = () => { const f = D.spatter.found; return { s: 0, off: Math.abs(f.d), at: D.spatter.at.clone(), n: D.spatter.facing.clone(), mesh: f.p.mesh, p: f.p, tri: f.t, way: _d.clone() }; };
  function follow(H, o, d, s0, s1) {
    let first = null, last = null;
    for (let s = s0; s < s1; s += 0.01) {
      if (!D.spatter.on(H, _s.copy(o).addScaledVector(d, s)) || Math.abs(D.spatter.found.d) > 0.009) continue;
      _d.copy(d).transformDirection(D.spatter.found.s.inv);
      const f = _d.dot(D.spatter.facing), off = Math.abs(D.spatter.found.d);
      if (f < -0.08 && (!first || (s - first.s < 0.025 && off < first.off))) { const was = first?.s ?? s; first = mark(); first.s = was; }
      else if (f > 0.08 && first && s > first.s + 0.02) { if (!last || s - last.s > 0.025 || off < last.off) { last = mark(); last.s = s; } }
    }
    return first && { first, last };
  }
  // follow, and when that misses: -> { first, last, d (the way it went) } or null
  function meet(H, o, d, s0, s1) {
    let f = follow(H, o, d, s0, s1);
    if (!f) {   // (what a shot can hit is a little rounder than the ape is: then the part it passed closest)
      let best = Infinity;
      const to = new THREE.Vector3();
      for (const { p } of H.parts) {
        H.pose(p);
        p.kit.box.getCenter(_w).applyMatrix4(p.node.matrixWorld);
        const s = Math.max(0, _s.subVectors(_w, o).dot(d)), far = _s.copy(o).addScaledVector(d, s).distanceToSquared(_w);
        if (far < best) { best = far; to.copy(_w); }
      }
      d = to.clone().sub(o).normalize();
      const s = to.distanceTo(o);
      f = follow(H, o, d, Math.max(-0.12, s - 0.3), s + 0.5);
    }
    return f && Object.assign(f, { d });
  }
  function place({ H, o, d, r, exit, mine }) {
    const mid = _w.subVectors(H.ball().center, o).dot(d), f = meet(H, o, d, Math.max(-0.12, mid - 0.75), mid + 0.75);
    if (!f) return;
    d = f.d;
    wear(H, f.first, r * MOUTH.in, false);
    if (exit && f.last) wear(H, f.last, exit * MOUTH.out, true);
    for (const [q, out] of [[f.first, false], [exit ? f.last : null, true]]) {
      if (!q) continue;
      D.spatter.hurt(q.p, [q.at.clone().sub(q.p.kit.center)], out ? 0.019 : 0.0115, out ? 0.7 : 0.45);
      if (out || !mine) D.emitBlood(_w.copy(q.at).applyMatrix4(q.p.node.matrixWorld), out ? d : _s.copy(d).negate(), out ? 22 : 9, out ? 3 : 1.5, 0.7);
    }
  }
  // ---------- a blade's gash ----------
  const STEP = 0.012, _t = new THREE.Vector3(), _N = new THREE.Vector3(), _pw = new THREE.Vector3(), _nw = new THREE.Vector3(), _go = new THREE.Vector3();
  // From where the blade met the skin (f), along the skin in the blade's own plane (_N: its side), `far` m the way of `way`
  function along(H, f, way, far) {
    const out = [];
    let last = f.at, gone = 0;
    _go.copy(way);
    _pw.copy(f.at).applyMatrix4(f.p.node.matrixWorld); _nw.copy(f.n).transformDirection(f.p.node.matrixWorld);
    while (gone < far) {
      _t.crossVectors(_N, _nw);
      if (_t.lengthSq() < 0.05) break;
      _t.normalize(); if (_t.dot(_go) < 0) _t.negate();
      _go.copy(_t);                                              // (it goes on the way it was going, round the body)
      if (!D.spatter.on(H, _s.copy(_pw).addScaledVector(_t, STEP), 0.03)) break;
      const q = D.spatter.found, at = D.spatter.at, L = at.distanceTo(last);
      if (Math.abs(q.d) > 0.011 || q.p.mesh !== f.mesh || L > STEP * 2 || L < STEP * 0.2) break;   // (the skin ends, or it is another part's: an arm held against the body)
      _w.copy(D.spatter.facing).transformDirection(q.p.node.matrixWorld);
      if (_w.dot(_nw) < 0.35) break;
      gone += L; last = at.clone();
      out.push({ p: last, n: D.spatter.facing.clone(), gone, tri: q.t, part: q.p });
      _nw.copy(_w); _pw.copy(at).applyMatrix4(q.p.node.matrixWorld);
    }
    return out;
  }
  function gash({ H, at, way, edge, into, k, where, blunt, mine }) {
    if (into.lengthSq() < 0.25 || into.dot(way) < -0.3) into = way;   // (it was past the middle already when we looked)
    const f = meet(H, at.clone().addScaledVector(into, -0.3), into, 0, 0.62);
    if (!f) return;
    const q = f.first, small = where === GASH.limb, len = (small ? 0.07 : 0.1 + 0.15 * k) * (blunt ? 0.75 : 1), wide = (0.007 + 0.008 * k) * (small ? 0.7 : 1) * (blunt ? 1.4 : 1);   // (as on a body: weapons/flesh.js hits)
    _N.crossVectors(edge, way);
    if (_N.lengthSq() < 0.04) _N.crossVectors(way, Math.abs(way.y) < 0.8 ? UP : EAST);     // (point first)
    _N.normalize();
    // it starts where the edge first touched and runs on the way the blade went
    const fore = along(H, q, way, len * 0.82), back = along(H, q, way.clone().negate(), len * 0.18);
    const line = [...back.reverse().map((e) => ({ ...e, s: -e.gone })), { p: q.at, n: q.n, s: 0, tri: q.tri, part: q.p }, ...fore.map((e) => ({ ...e, s: e.gone }))];
    if (line.length < 3) return;
    const a = line[0].s, long = line.at(-1).s - a, three = [line[0], line[line.length >> 1], line.at(-1)], mid = three[1];
    for (const e of line) e.s -= a + long / 2;
    const uvs = three.map((e) => paintAt(q.mesh, e.tri, e.p));
    add(H, q.mesh, { sh: slash([...new Set(H.parts.map((s) => s.geo))], line, long, wide, k, where, seedOf(q.at), ZERO), uv: uvs[1], ends: [uvs[0], uvs[2]], len: long, wide, k, out: false });
    D.spatter.hurt(mid.part, line.map((e) => e.p.clone().sub(mid.part.kit.center)), wide * 0.6 + 0.012, Math.min(1, 0.3 + line.length * 0.05));
    for (const e of three) D.emitBlood(_w.copy(e.p).applyMatrix4(e.part.node.matrixWorld), _s.copy(e.n).transformDirection(e.part.node.matrixWorld).addScaledVector(way, 0.8).normalize(), (mine ? 6 : 8) + 8 * k, 1.4 + 1.6 * k, 0.6);
  }

  const seedOf = (at) => Math.abs(Math.sin(at.x * 971 + at.y * 613 + at.z * 377));
  // where on the ape's painting a spot of its skin is: a dead body has the same one, that is how it gets the same wounds (onto)
  function paintAt(mesh, tri, at) {
    const g = mesh.geometry, ix = g.index, T = [0, 1, 2].map((k) => (ix ? ix.getX(tri * 3 + k) : tri * 3 + k)), P = g.attributes.position, U = g.attributes.toneUv;
    return THREE.Triangle.getInterpolation(at, ...T.map((i) => new THREE.Vector3().fromBufferAttribute(P, i)), ...T.map((i) => new THREE.Vector2().fromBufferAttribute(U, i)), new THREE.Vector2());
  }
  function wear(H, q, r, out) {
    const sh = patch([...new Set(H.parts.map((s) => s.geo))], q.at, q.n, q.way, r, out, seedOf(q.at), ZERO);
    add(H, q.mesh, { sh, uv: paintAt(q.mesh, q.tri, q.at), way: q.way, r, out });
  }
  function add(H, mesh, e) {
    let W = worn.get(H);
    if (!W) worn.set(H, (W = { list: [], meshes: new Map() }));
    D.skins.weigh(e.sh, { kit: { center: ZERO } }, mesh);
    W.list.push({ ...e, mesh });
    if (W.list.length > MAX) W.list.shift();
    for (const m of new Set([...W.meshes.keys(), mesh])) draw(W, m);
  }
  function draw(W, m) {      // all holes in one of a player's skins: one mesh on the same bones
    const list = W.list.filter((e) => e.mesh === m), g = new THREE.BufferGeometry(), idx = [];
    let v = 0;
    for (const { sh } of list) { for (const i of sh.idx) idx.push(i + v); v += sh.pos.length / 3; }
    const at = (k, n, A = Float32Array) => { const a = new A(v * n); let i = 0; for (const { sh } of list) { a.set(sh[k], i); i += sh[k].length; } return new THREE.BufferAttribute(a, n); };
    for (const [name, k, n, A] of [['position', 'pos', 3], ['normal', 'nor', 3], ['color', 'col', 3], ['uv', 'uv', 2], ['skinIndex', 'si', 4, Uint16Array], ['skinWeight', 'sw', 4]]) g.setAttribute(name, at(k, n, A));
    g.setIndex(idx);
    let o = W.meshes.get(m);
    if (!o) {
      o = new THREE.SkinnedMesh(g, D.mat);
      o.name = 'bullet holes'; o.frustumCulled = false; o.raycast = () => {};
      o.layers.mask = m.layers.mask; o.bindMode = m.bindMode;
      m.add(o);              // (goes where the skin goes, and is hidden with it)
      o.bind(m.skeleton, m.bindMatrix);
      W.meshes.set(m, o);
    } else o.geometry.dispose();
    o.geometry = g; o.visible = idx.length > 0;
  }
  function clear(H) {
    const W = worn.get(H);
    if (!W) return;
    for (const o of W.meshes.values()) { o.removeFromParent(); o.geometry.dispose(); }
    worn.delete(H);
  }

  // a pellet hit player `key` ('me' or their number): from o, flying d; r, exit: the weapon's holes (m; exit 0: it stays in)
  function shot(key, o, d, r, exit, mine) {
    const H = D.spatter.hosts.get(key);
    if (H?.shown() && queue.length < 40) queue.push({ H, o: o.clone(), d: d.clone(), r, exit, mine });
  }
  // a blade met player `key` at `at`: way, edge, into: how it flew, how it lay, and which way the middle of them is; k: how
  // hard (0..1), where: GASH, blunt: an axe, a cleaver. -> will there be a gash?
  function cut(key, c) {
    const H = D.spatter.hosts.get(key);
    if (!H?.shown() || queue.length >= 40) return false;
    queue.push({ ...c, H, cut: true });
    return true;
  }
  function run(q) { if (D.spatter.hosts.get(q.H.key) === q.H) (q.cut ? gash : place)(q); }
  function step() { const q = queue.shift(); if (q?.H.shown()) run(q); }

  // Player `key` died of a `kind`: body b, which lies there from now on, gets their holes and gashes where they were.
  // -> how many bullet holes
  function onto(b, key, kind) {
    const H = D.spatter.hosts.get(key);
    if (!H) return 0;
    for (let i = 0; i < queue.length; i++) if (queue[i].H === H) run(queue.splice(i--, 1)[0]);   // (the shot that killed them)
    const list = worn.get(H)?.list ?? [];
    if (D.flesh().remakes(kind)) list.pop();   // (the blow that killed them: the body is cut through there)
    let n = 0;
    b.obj.updateMatrixWorld(true);
    for (const e of list) {
      const q = find(b, e.uv);
      if (!q) continue;
      if (e.ends) {
        const [a, c] = e.ends.map((uv) => find(b, uv)).map((x) => x && x.at.add(x.p.kit.center)), m = q.at.clone().add(q.p.kit.center), u = (c ?? m).clone().sub(a ?? m);
        u.addScaledVector(q.n, -u.dot(q.n));
        if (u.lengthSq() > 1e-6) D.flesh().gash(b, q.p, q.at, q.n, u.normalize(), e.len, e.wide, e.k);
        continue;
      }
      D.flesh().hole(b, q.p, q.at, q.n, e.way.clone().set(-e.way.x, e.way.y, -e.way.z), e.r / (e.out ? MOUTH.out : MOUTH.in), e.out);   // (a body's shape faces the other way: index.html flipV)
      n++;
    }
    b.ape.holed = n;
    clear(H);
    return n;
  }
  const _p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], _b = new THREE.Vector3(), _z = new THREE.Vector3();
  function find(b, uv) {     // where on this body's skin that spot of the painting is
    let best = null, bd = 0.012;
    for (const p of b.pieces) for (const { geometry: g } of p.skins ?? []) {
      const U = g.attributes.toneUv, Z = g.attributes.tone, P = g.attributes.position, ix = g.index, n = (ix ? ix.count : P.count) / 3;
      for (let t = 0; t < n; t++) {
        const [i, j, k] = [0, 1, 2].map((c) => (ix ? ix.getX(t * 3 + c) : t * 3 + c));
        if (Z.getZ(i) < 0.5) continue;
        const x0 = U.getX(i), y0 = U.getY(i), x1 = U.getX(j), y1 = U.getY(j), x2 = U.getX(k), y2 = U.getY(k);
        const far = Math.max(Math.min(x0, x1, x2) - uv.x, uv.x - Math.max(x0, x1, x2), Math.min(y0, y1, y2) - uv.y, uv.y - Math.max(y0, y1, y2), 0);
        if (far > bd) continue;
        const det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
        if (Math.abs(det) < 1e-12) continue;
        let a = ((y1 - y2) * (uv.x - x2) + (x2 - x1) * (uv.y - y2)) / det, c = ((y2 - y0) * (uv.x - x2) + (x0 - x2) * (uv.y - y2)) / det, e = 1 - a - c;
        const inside = a >= -0.001 && c >= -0.001 && e >= -0.001;
        if (!inside) { a = Math.max(0, a); c = Math.max(0, c); e = Math.max(0, e); const w = a + c + e; a /= w; c /= w; e /= w; }
        const d = inside ? 0 : Math.hypot(a * x0 + c * x1 + e * x2 - uv.x, a * y0 + c * y1 + e * y2 - uv.y);
        if (d > bd || (best && d >= bd)) continue;
        bd = d;
        [i, j, k].forEach((v, q) => _p[q].fromBufferAttribute(P, v));
        best = { p, at: new THREE.Vector3().addScaledVector(_p[0], a).addScaledVector(_p[1], c).addScaledVector(_p[2], e).sub(p.kit.center), n: _b.subVectors(_p[1], _p[0]).cross(_z.subVectors(_p[2], _p[0])).normalize().clone() };
        if (inside) return best;
      }
    }
    return best;
  }
  return { shot, cut, step, onto, clear, worn, queue };
}
