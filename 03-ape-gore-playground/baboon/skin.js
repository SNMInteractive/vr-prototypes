// The monsters' skin, seen from close up (Shady, Dec 23: "make bone grin less low poly so the blood on him is better").
//   smoother():  the model with every triangle cut in four and its corners rounded off, worked out once as it loads
//                (Loop's subdivision, the file stays as small as it was); from further off the old number is drawn
//   skinShader(): fine creases and pores over the whole body, and blood on it: what lands on him, runs down him and
//                dries is painted by gore/spatter.js into a picture of his own, laid out like his texture
//   bloodSkin(): what gore/spatter.js needs to know about him; bloodPlan(): the blood he already has on him
import * as THREE from 'three';
import { CLEAN, SPLAT, RUN, SPRAY, closest } from '../gore/spatter.js';

export const CLOSE = 5;   // m: nearer than this the finer one is drawn
const ROUND = 0.3;        // a corner moves at most this much of its edges' length: claws and teeth keep their points

// geo -> the smooth one; farOf(it): the triangles as they were, on the same points
const rough = new WeakMap();
export const farOf = (geo) => rough.get(geo) ?? null;
const breath = () => new Promise((go) => setTimeout(go));   // (a headset works on it for a while: in pieces, so no frame waits long)
export async function smoother(geo) {
  const P = geo.attributes.position, U = geo.attributes.uv, SI = geo.attributes.skinIndex, SW = geo.attributes.skinWeight, H = geo.attributes.aHead, ix = geo.index.array, nv = P.count, nt = ix.length / 3;
  // points in the same place (the texture's seams) count as one here
  const at = new Map(), W = new Uint32Array(nv);
  let nw = 0;
  for (let i = 0; i < nv; i++) {
    const k = `${Math.round(P.getX(i) * 2e5)},${Math.round(P.getY(i) * 2e5)},${Math.round(P.getZ(i) * 2e5)}`;
    let w = at.get(k);
    if (w === undefined) at.set(k, (w = nw++));
    W[i] = w;
  }
  const X = new Float64Array(nw * 3);
  for (let i = 0; i < nv; i++) { X[W[i] * 3] = P.getX(i); X[W[i] * 3 + 1] = P.getY(i); X[W[i] * 3 + 2] = P.getZ(i); }
  await breath();
  // edges: a, b, how many triangles, and the points across from it
  const edges = new Map(), E = [], triE = new Uint32Array(nt * 3);
  for (let t = 0; t < nt; t++) for (let c = 0; c < 3; c++) {
    const a = W[ix[t * 3 + c]], b = W[ix[t * 3 + (c + 1) % 3]], o = W[ix[t * 3 + (c + 2) % 3]], k = Math.min(a, b) * nw + Math.max(a, b);
    let e = edges.get(k);
    if (e === undefined) { edges.set(k, (e = E.length)); E.push({ a, b, n: 0, sum: [0, 0, 0] }); }
    const q = E[e]; q.n++;
    for (let d = 0; d < 3; d++) q.sum[d] += X[o * 3 + d];
    triE[t * 3 + c] = e;
  }
  await breath();
  const mid = new Float64Array(E.length * 3), sum = new Float64Array(nw * 3), num = new Uint16Array(nw), len = new Float64Array(nw), open = new Uint8Array(nw);
  E.forEach((q, e) => {
    const l = Math.hypot(X[q.a * 3] - X[q.b * 3], X[q.a * 3 + 1] - X[q.b * 3 + 1], X[q.a * 3 + 2] - X[q.b * 3 + 2]);
    for (let d = 0; d < 3; d++) {
      const a = X[q.a * 3 + d], b = X[q.b * 3 + d];
      mid[e * 3 + d] = q.n === 2 ? (a + b) * 0.375 + q.sum[d] * 0.125 : (a + b) / 2;
      sum[q.a * 3 + d] += b; sum[q.b * 3 + d] += a;
    }
    num[q.a]++; num[q.b]++; len[q.a] += l; len[q.b] += l;
    if (q.n !== 2) open[q.a] = open[q.b] = 1;
  });
  const Y = X.slice();
  for (let w = 0; w < nw; w++) {
    const n = num[w];
    if (open[w] || n < 3) continue;   // (an open edge stays where it is)
    const k = n === 3 ? 0.5625 : 0.375, m = [0, 1, 2].map((d) => (sum[w * 3 + d] / n - X[w * 3 + d]) * k), far = Math.hypot(...m), most = ROUND * len[w] / n, s = far > most ? most / far : 1;
    for (let d = 0; d < 3; d++) Y[w * 3 + d] += m[d] * s;
  }
  await breath();
  // the new points: one on each edge, two where a seam runs along it
  const pairs = new Map(), from = [], big = [], w4 = new Map();
  for (let t = 0; t < nt; t++) {
    const v = [ix[t * 3], ix[t * 3 + 1], ix[t * 3 + 2]], m = [0, 1, 2].map((c) => {
      const a = v[c], b = v[(c + 1) % 3], k = Math.min(a, b) * nv + Math.max(a, b);
      let i = pairs.get(k);
      if (i === undefined) { pairs.set(k, (i = nv + from.length)); from.push([a, b, triE[t * 3 + c]]); }
      return i;
    });
    big.push(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2]);
  }
  await breath();
  const N = nv + from.length, pos = new Float32Array(N * 3), uv = new Float32Array(N * 2), si = new Uint16Array(N * 4), sw = new Float32Array(N * 4), head = new Float32Array(N), same = new Uint32Array(N);
  for (let i = 0; i < nv; i++) {
    same[i] = W[i];
    pos.set([Y[W[i] * 3], Y[W[i] * 3 + 1], Y[W[i] * 3 + 2]], i * 3); uv[i * 2] = U.getX(i); uv[i * 2 + 1] = U.getY(i); head[i] = H.getX(i);
    for (let k = 0; k < 4; k++) { si[i * 4 + k] = SI.getComponent(i, k); sw[i * 4 + k] = SW.getComponent(i, k); }
  }
  for (let j = 0; j < from.length; j++) {
    if (j % 7000 === 6999) await breath();
    const [a, b, e] = from[j], i = nv + j;
    same[i] = nw + e;
    pos.set([mid[e * 3], mid[e * 3 + 1], mid[e * 3 + 2]], i * 3); uv[i * 2] = (uv[a * 2] + uv[b * 2]) / 2; uv[i * 2 + 1] = (uv[a * 2 + 1] + uv[b * 2 + 1]) / 2; head[i] = (head[a] + head[b]) / 2;
    w4.clear();   // the bones of both ends, the four that hold it most
    for (const o of [a, b]) for (let k = 0; k < 4; k++) if (sw[o * 4 + k] > 0) w4.set(si[o * 4 + k], (w4.get(si[o * 4 + k]) ?? 0) + sw[o * 4 + k]);
    const l = [...w4].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, 4), all = l.reduce((s, x) => s + x[1], 0) || 1;
    l.forEach(([bone, x], k) => { si[i * 4 + k] = bone; sw[i * 4 + k] = x / all; });
  }
  await breath();
  // which way it faces: round every point, over the seams
  const F = new Float64Array((nw + E.length) * 3), nor = new Float32Array(N * 3);
  for (let t = 0; t < big.length; t += 3) {
    const [a, b, c] = [big[t] * 3, big[t + 1] * 3, big[t + 2] * 3], x1 = pos[b] - pos[a], y1 = pos[b + 1] - pos[a + 1], z1 = pos[b + 2] - pos[a + 2], x2 = pos[c] - pos[a], y2 = pos[c + 1] - pos[a + 1], z2 = pos[c + 2] - pos[a + 2];
    const n = [y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2];
    for (const i of [big[t], big[t + 1], big[t + 2]]) for (let d = 0; d < 3; d++) F[same[i] * 3 + d] += n[d];
  }
  for (let i = 0; i < N; i++) { const o = same[i] * 3, l = Math.hypot(F[o], F[o + 1], F[o + 2]) || 1; for (let d = 0; d < 3; d++) nor[i * 3 + d] = F[o + d] / l; }
  const attrs = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nor, 3), uv: new THREE.BufferAttribute(uv, 2), skinIndex: new THREE.BufferAttribute(si, 4), skinWeight: new THREE.BufferAttribute(sw, 4), aHead: new THREE.BufferAttribute(head, 1) };
  const make = (index) => { const g = new THREE.BufferGeometry(); for (const k in attrs) g.setAttribute(k, attrs[k]); g.setIndex(index); return g; };
  const near = make(new THREE.BufferAttribute(new Uint32Array(big), 1));
  rough.set(near, make(geo.index));
  return near;
}

// ---------- creases and pores: a small picture that repeats. rg: which way they lean, b: how deep ----------
let leather = null;
function detail() {
  if (leather) return leather;
  const S = 256, C = 20, h = new Float32Array(S * S), px = [], hash = (x, y, k) => { const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) px.push([hash(x, y, 1), hash(x, y, 2), hash(x, y, 3)]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S * C, v = y / S * C, i = Math.floor(u), j = Math.floor(v);
    let a = 9, b = 9, t = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const q = px[((j + dy + C) % C) * C + (i + dx + C) % C], d = Math.hypot(i + dx + q[0] - u, j + dy + q[1] - v);
      if (d < a) { b = a; a = d; t = q[2]; } else if (d < b) b = d;
    }
    const crease = Math.min(1, (b - a) * 3.2), w = (k, n) => Math.sin((x * k + y * n) / S * Math.PI * 2);
    h[y * S + x] = Math.sqrt(crease) * (0.72 + 0.28 * t) + 0.05 * w(3, 7) * w(11, -4) + 0.04 * w(23, 9);
  }
  const d = new Uint8Array(S * S * 4), H = (x, y) => h[((y + S) % S) * S + (x + S) % S];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const o = (y * S + x) * 4, gx = (H(x - 1, y) - H(x + 1, y)) * 0.9, gy = (H(x, y - 1) - H(x, y + 1)) * 0.9;
    d[o] = 127.5 + 127 * Math.max(-1, Math.min(1, gx)); d[o + 1] = 127.5 + 127 * Math.max(-1, Math.min(1, gy)); d[o + 2] = 255 * Math.max(0, Math.min(1, H(x, y))); d[o + 3] = 255;
  }
  leather = new THREE.DataTexture(d, S, S);
  leather.wrapS = leather.wrapT = THREE.RepeatWrapping; leather.magFilter = THREE.LinearFilter; leather.minFilter = THREE.LinearMipmapLinearFilter; leather.generateMipmaps = true; leather.anisotropy = 4; leather.needsUpdate = true;
  return leather;
}

// s: a MeshStandardMaterial's shader as it is built. blood: uniform of his picture; fine: { tiles, deep } or null
export function skinShader(s, blood, fine) {
  s.uniforms.bloodMap = blood; s.uniforms.leather = { value: detail() };
  const T = (fine?.tiles ?? 24).toFixed(1);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D bloodMap, leather;\nfloat bLay = 0.0, bOn = 0.0;\nvec3 lea = vec3( 0.5 );')
    .replace('#include <map_fragment>', `#include <map_fragment>
	lea = texture2D( leather, vMapUv * ${T} ).rgb;
	${fine ? 'diffuseColor.rgb *= 0.86 + 0.19 * lea.b;' : ''}
	// blood: crisp, it lies in the creases first; thin and bright at the edge, dark where it is thick
	bLay = texture2D( bloodMap, vMapUv ).r;
	if ( bLay > 0.01 ) {
		float bW = clamp( fwidth( bLay ), 0.04, 0.25 );
		bOn = smoothstep( 0.3 - bW, 0.3 + bW, bLay + ( 0.6 - lea.b ) * 0.1 );
		diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.2, 0.0025, 0.005 ), vec3( 0.06, 0.0006, 0.002 ), smoothstep( 0.3, 0.85, bLay ) ) * ( 0.85 + 0.25 * lea.b ), bOn * 0.96 );
	}`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
	${fine ? 'roughnessFactor = clamp( roughnessFactor + ( 0.75 - lea.b ) * 0.3, 0.05, 1.0 );' : ''}
	roughnessFactor = mix( roughnessFactor, mix( 0.34, 0.16, smoothstep( 0.35, 0.8, bLay ) ), bOn );`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	{
		vec3 pX = dFdx( - vViewPosition ), pY = dFdy( - vViewPosition ), r1 = cross( pY, normal ), r2 = cross( normal, pX );
		float det = dot( pX, r1 );
		${fine ? `vec2 lx = dFdx( vMapUv ), ly = dFdy( vMapUv ), ln = ( lea.rg * 2.0 - 1.0 ) * ${fine.deep.toFixed(3)} * ( 1.0 - 0.7 * bOn );
		vec3 tX = r1 * lx.x + r2 * ly.x, tY = r1 * lx.y + r2 * ly.y;
		float tl = max( dot( tX, tX ), dot( tY, tY ) );
		if ( tl > 0.0 ) normal = normalize( normal + ( tX * ln.x + tY * ln.y ) * sign( det ) * inversesqrt( tl ) );` : ''}
		if ( bOn > 0.0 ) {   // it stands up from the skin
			float bH = smoothstep( 0.28, 0.6, bLay ) * 0.0025;
			normal = normalize( normal + bOn * clamp( - sign( det ) * ( dFdx( bH ) * r1 + dFdy( bH ) * r2 ) / max( abs( det ), 1e-9 ), vec3( -1.0 ), vec3( 1.0 ) ) );
		}
	}`);
}

// ---------- his skin for gore/spatter.js: in metres, standing as he was modelled ----------
const sizes = new WeakMap();
export function bloodSkin(mesh, S) {   // S: his scale
  const g = farOf(mesh.geometry) ?? mesh.geometry;
  let geometry = sizes.get(g);
  if (!geometry) {
    const P = g.attributes.position, n = P.count, p = new Float32Array(n * 3), tone = new Float32Array(n * 3).fill(1);
    for (let i = 0; i < n * 3; i++) p[i] = P.array[i] * S;
    geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(p, 3)); geometry.setAttribute('tone', new THREE.BufferAttribute(tone, 3));
    geometry.setAttribute('normal', g.attributes.normal); geometry.setAttribute('toneUv', g.attributes.uv); geometry.setAttribute('skinIndex', g.attributes.skinIndex); geometry.setAttribute('skinWeight', g.attributes.skinWeight);
    geometry.setIndex(g.index);
    sizes.set(g, geometry);
  }
  return { geometry, skeleton: mesh.skeleton, bindMatrix: mesh.bindMatrix.clone().multiply(new THREE.Matrix4().makeScale(1 / S, 1 / S, 1 / S)) };
}

// He has been at it before you met him: claws and forearms, the mouth, and what ran from it down his chest. Worked out
// once for each monster (before he is seen), then painted on every one of them. -> [{ bone, a, b, r, kind, thick }]
const plans = new WeakMap();
export function bloodPlan(skin) {
  const { geometry: g, skeleton } = skin;
  if (plans.has(g)) return plans.get(g);
  const P = g.attributes.position, N = g.attributes.normal, I = g.attributes.skinIndex, W = g.attributes.skinWeight, plan = [], on = new Map(), rnd = (a, b) => a + Math.random() * (b - a);
  for (let i = 0; i < P.count; i++) {
    let k = 0;
    for (let c = 1; c < 4; c++) if (W.getComponent(i, c) > W.getComponent(i, k)) k = c;
    const n = skeleton.bones[I.getComponent(i, k)].name;
    if (on.has(n)) on.get(n).push(i); else on.set(n, [i]);
  }
  const size = new Float32Array(P.count), ix = g.index, tri = new THREE.Triangle();   // how much skin each point stands for: blood falls evenly
  for (let t = 0; t < ix.count; t += 3) {
    tri.setFromAttributeAndIndices(P, ix.getX(t), ix.getX(t + 1), ix.getX(t + 2));
    const a = tri.getArea();
    for (let c = 0; c < 3; c++) size[ix.getX(t + c)] += a;
  }
  const p = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Vector3(), g0 = new THREE.Vector3(), side = new THREE.Vector3();
  const some = (names, ok = () => true) => {
    const l = names.flatMap((x) => on.get(x) ?? []).filter((i) => ok(P.getX(i), P.getY(i), P.getZ(i), N.getZ(i)));
    let all = 0;
    const upTo = l.map((i) => (all += size[i]));
    return () => { const x = Math.random() * all; return new THREE.Vector3().fromBufferAttribute(P, l[Math.max(0, upTo.findIndex((v) => v >= x))] ?? 0); };
  };
  const mark = (a, r, kind = SPLAT, thick = rnd(0.75, 0.95), b = a) => plan.push({ a: a.clone(), b: b.clone(), r, kind, thick });
  // a run: down the skin from a, thinner as it goes, a bead at its foot
  function drip(a, long, wide) {
    const last = a.clone();
    let sway = 0;
    p.copy(a);
    mark(a, wide * 1.8, RUN, 0.95);
    for (let s = 0; s < long; s += 0.012) {
      if (closest(g, p, q, n) > 0.02) break;
      p.copy(q);
      g0.set(0, -1, 0).addScaledVector(n, n.y);
      if (n.y < -0.85 || g0.length() < 0.15) break;
      g0.normalize(); side.crossVectors(n, g0);
      sway = sway * 0.8 + rnd(-0.25, 0.25);
      if (last.distanceTo(p) > 0.03) { mark(last, wide * (1 - 0.45 * s / long) * rnd(0.85, 1.2), RUN, rnd(0.65, 0.9), p); last.copy(p); }
      p.addScaledVector(g0, 0.012).addScaledVector(side, sway * 0.012);
    }
    mark(last, wide * 1.3, RUN, 0.95);
  }
  for (const s of ['L', 'R']) {
    const claws = some(['Thumb', 'Index', 'Mid', 'Ring', 'Pinky'].flatMap((f) => [1, 2, 3].map((k) => `${s}_${f}${k}`))), palm = some([`${s}_Hand`]), arm = some([`${s}_Forearm`, `${s}_ForearmTwist01`, `${s}_ForearmTwist02`]);
    for (let i = 0; i < 26; i++) mark(claws(), rnd(0.05, 0.12));
    for (let i = 0; i < 15; i++) mark(palm(), rnd(0.05, 0.13));
    for (let i = 0; i < 9; i++) { const a = arm(); mark(a, rnd(0.03, 0.09)); mark(a, rnd(0.08, 0.16), SPRAY); }
    for (let i = 0; i < 8; i++) drip(arm(), rnd(0.12, 0.45), rnd(0.006, 0.013));
  }
  const box = new THREE.Box3();
  for (const i of on.get('Head') ?? []) box.expandByPoint(p.fromBufferAttribute(P, i));
  const h = box.max.y - box.min.y, d = box.max.z - box.min.z, lips = some(['Head', 'Jaw', 'FacialBone'], (x, y, z) => y < box.min.y + h * 0.42 && z > box.min.z + d * 0.45), chin = some(['Head', 'Jaw'], (x, y, z) => y < box.min.y + h * 0.25 && z > box.min.z + d * 0.3);
  if (h > 0) {
    for (let i = 0; i < 16; i++) mark(lips(), rnd(0.02, 0.06));
    for (let i = 0; i < 12; i++) drip(i % 2 ? chin() : lips(), rnd(0.1, 0.4), rnd(0.005, 0.011));
    for (let i = 0; i < 3; i++) mark(lips(), rnd(0.1, 0.16), SPRAY);
  }
  const chest = some(['Spine01', 'Spine02', 'Waist'], (x, y, z, n) => n > 0.15), back = some(['Spine01', 'Spine02', 'L_Upperarm', 'R_Upperarm', 'L_UpperarmTwist01', 'R_UpperarmTwist01', 'L_Clavicle', 'R_Clavicle'], (x, y, z, n) => n < 0.3);
  for (let i = 0; i < 9; i++) { const a = chest(); mark(a, rnd(0.05, 0.12)); mark(a, rnd(0.14, 0.22), SPRAY); }
  for (let i = 0; i < 14; i++) drip(chest(), rnd(0.15, 0.5), rnd(0.006, 0.012));
  for (let i = 0; i < 9; i++) { const a = back(); mark(a, rnd(0.02, 0.06)); if (i % 2) mark(a, rnd(0.08, 0.18), SPRAY); else drip(a, rnd(0.1, 0.35), rnd(0.005, 0.01)); }
  plans.set(g, plan);
  return plan;
}
export { CLEAN };
