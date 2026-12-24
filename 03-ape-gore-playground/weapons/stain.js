// Blood that builds up on a weapon (Shady, Dec 23: "gradually apply a blood-mask shader to the player's melee weapons ...
// based on the depth and frequency of hits"). Every weapon that has touched blood gets a small mask laid over its side view
// (across x along): how much blood is where, and how dry it is. A light graze leaves specks on the edge where it hit;
// deeper cuts reach further across the blade; hit after hit it closes up and creeps on to the handle. Blow on blow in quick
// succession soaks it faster: the blood hasn't had time to dry. Left alone it darkens, dulls and at last flakes off.
import * as THREE from 'three';

export const STAIN = {
  hit: [0.13, 0.5],           // how much of what is still clean one hit covers: the lightest and the deepest
  up: [0.045, 0.17],         // m along the edge from where it hit, half of it
  reach: [0.024, 0.08],     // m in from the edge
  haft: [0.015, 0.1],        // what flies off it over the rest of the weapon near there
  splash: 0.2,               // on a weapon that is only close by
  same: 0.3, rest: 0.3,      // s: still the same swing going through more of them, and x as much for that
  quick: 3, more: 1.5,       // s since the last hit, and x as much then
  dry: [12, 95],             // s: starts to dry, dry (as on bodies: index.html toneMat)
  stays: 90, fade: 170,      // s: then it comes off, slower and slower
};
const NU = 24, NV = 64, EVERY = 0.4;   // the mask, and s between two looks at how dry it is
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep, mix = THREE.MathUtils.lerp;

// ---------- the shader ----------
const NONE = new THREE.DataTexture(new Uint8Array(4), 1, 1);
NONE.needsUpdate = true;
// x, y: the corner of the mask (m), z, w: 1 / its size; w 0: clean. side: 1 seen along the barrel (guns: up x forward)
export const CLEAN = { mask: { value: NONE }, box: { value: new THREE.Vector4() }, side: { value: 0 } };
export const STAIN_PARS = 'uniform sampler2D aMask;\nuniform vec4 aBox;\nuniform float aSide;';
// needs vOb, vOn (the weapon's own frame), aNoise and oP; leaves gOn (0..1: blood here) and gDry
export const STAIN_COLOR = `
	float gOn = 0.0, gDry = 0.0;
	if ( aBox.w > 0.0 ) {
		vec2 gM = texture2D( aMask, ( mix( vOb.xy, vec2( vOb.y, - vOb.z ), aSide ) - aBox.xy ) * aBox.zw ).rg;
		if ( gM.r > 0.004 ) {   // smeared along the blade, thin and red at the edges, thick and dark where it gathers; each side its own
			vec2 gP = oP + sign( vOn.z ) * vec2( 0.13, 0.31 );
			vec4 gA = texture2D( aNoise, gP * vec2( 11.0, 2.1 ) + 0.21 ), gB = texture2D( aNoise, gP * 9.0 + 0.7 );
			float gT = pow( gM.r, 0.72 ) * 1.1 - clamp( ( gA.r * 0.5 + gB.r * 0.35 + gB.g * 0.15 - 0.5 ) * 3.0 + 0.5, 0.06, 1.0 );
			gOn = smoothstep( -0.02, 0.04, gT );
			gDry = clamp( gM.g + 0.35 * ( 1.0 - smoothstep( 0.0, 0.12, gT ) ) * step( 0.02, gM.g ), 0.0, 1.0 );   // (thin edges dry first)
			float gK = smoothstep( 0.0, 0.45, gT );
			diffuseColor.rgb = mix( diffuseColor.rgb, mix( mix( vec3( 0.27, 0.005, 0.01 ), vec3( 0.085, 0.001, 0.004 ), gK ), mix( vec3( 0.085, 0.011, 0.007 ), vec3( 0.028, 0.003, 0.003 ), gK ), gDry ), gOn * 0.97 );
		}
	}`;

// ---------- the mask of one weapon ----------
// spec: its numbers (models.js), geos: its shapes, metal: the one with the blade
const layouts = new Map();
export function layout(kind, spec, geos, metal) {
  let L = layouts.get(kind);
  if (L) return L;
  const gun = !!spec.gun, box = new THREE.Box3();
  for (const g of geos) { g.computeBoundingBox(); box.union(g.boundingBox); }
  const u0 = (gun ? box.min.y : box.min.x) - 0.01, u1 = (gun ? box.max.y : box.max.x) + 0.01, v0 = (gun ? -box.max.z : box.min.y) - 0.01, v1 = (gun ? -box.min.z : box.max.y) + 0.01;
  L = { gun, u0, v0, du: (u1 - u0) / NU, dv: (v1 - v0) / NV, front: null, back: null };
  layouts.set(kind, L);
  if (!spec.blade || spec.line || spec.club || !metal) return L;
  // where the blade's edge and back are at each height: cuts start at the edge
  L.front = new Float32Array(NV).fill(-Infinity); L.back = new Float32Array(NV).fill(Infinity);
  const p = metal.attributes.position, ix = metal.index, n = ix ? ix.count : p.count;
  for (let i = 0; i < n; i += 3) for (let e = 0; e < 3; e++) {
    const a = ix ? ix.getX(i + e) : i + e, b = ix ? ix.getX(i + (e + 1) % 3) : i + (e + 1) % 3, xa = p.getX(a), xb = p.getX(b), ya = p.getY(a), yb = p.getY(b);
    const j0 = Math.max(0, Math.ceil((Math.min(ya, yb) - v0) / L.dv - 0.5)), j1 = Math.min(NV - 1, Math.floor((Math.max(ya, yb) - v0) / L.dv - 0.5));
    for (let j = j0; j <= j1; j++) {
      const y = v0 + (j + 0.5) * L.dv, x = Math.abs(yb - ya) < 1e-6 ? Math.max(xa, xb) : xa + (xb - xa) * (y - ya) / (yb - ya);
      L.front[j] = Math.max(L.front[j], x); L.back[j] = Math.min(L.back[j], x);
    }
  }
  return L;
}

export function createMask(L, spec) {
  const N = NU * NV, amt = new Float32Array(N), age = new Float32Array(N), data = new Uint8Array(N * 4), tex = new THREE.DataTexture(data, NU, NV);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  const uniforms = { mask: { value: tex }, box: { value: new THREE.Vector4(L.u0, L.v0, 1 / (NU * L.du), 0) }, side: { value: L.gun ? 1 : 0 } };
  let clock = 0, last = -99, seen = 0, stale = false;
  const pts = [];                        // u, v: the middle line of a stroke
  const row = (v) => clamp(Math.floor((v - L.v0) / L.dv), 0, NV - 1);
  // blood along pts, r wide on either side; k: how much of what is clean there it covers
  function stroke(r, k) {
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
      const u = L.u0 + (i + 0.5) * L.du, v = L.v0 + (j + 0.5) * L.dv;
      let d = Infinity;
      for (let q = 0; q < pts.length; q += 2) d = Math.min(d, (u - pts[q]) ** 2 + (v - pts[q + 1]) ** 2);
      const f = k * (1 - smooth(Math.sqrt(d), r * 0.25, r));
      if (f <= 0.002) continue;
      const n = j * NU + i, more = (1 - amt[n]) * f;
      if (!amt[n]) age[n] = 0;                // (clean till now: how old the blood there once was doesn't count)
      amt[n] += more;
      age[n] *= 1 - Math.min(1, f * 2.5);   // (wet again)
    }
    stale = true;
  }
  let swing = -99;                       // when the swing it is in began to hit
  const quick = () => { const t = clock - last, q = t < STAIN.same && clock > swing ? STAIN.rest : t < STAIN.quick ? STAIN.more : 1; if (t >= STAIN.same) swing = clock; last = clock; return q; };
  const spot = (p) => { pts.length = 0; pts.push(L.gun ? p.y : p.x, clamp(L.gun ? -p.z : p.y, L.v0, L.v0 + NV * L.dv)); };
  // it hit something at p (its own frame), deep: 0 a graze .. 1 right through
  function hit(p, deep) {
    deep = clamp(deep, 0, 1);
    const q = quick(), k = Math.min(0.8, mix(...STAIN.hit, deep) * q), h = mix(...STAIN.up, deep), r = mix(...STAIN.reach, deep), B = spec.blade;
    pts.length = 0;
    if (spec.club) { spot(p); stroke(0.03 + 0.09 * deep, k); }
    else if (spec.line) {                // (its edge lies across)
      const [[x0, y0], [x1, y1]] = spec.line, len = Math.hypot(x1 - x0, y1 - y0), t = clamp(((p.x - x0) * (x1 - x0) + (p.y - y0) * (y1 - y0)) / len ** 2, 0, 1);
      for (let s = -h; s <= h; s += 0.012) { const q = clamp(t + s / len, 0, 1); pts.push(x0 + (x1 - x0) * q, y0 + (y1 - y0) * q); }
      stroke(r * 1.4, k);
    } else if (L.front) {
      const v = clamp(p.y, B[0], B[1]), a = row(Math.max(B[0], v - h)), b = row(Math.min(B[1], v + h));
      for (let j = a; j <= b; j++) if (L.front[j] > -9) pts.push(L.front[j], L.v0 + (j + 0.5) * L.dv);
      if (pts.length) stroke(r, k);
    } else { spot(p); stroke(0.04 + 0.08 * deep, k); }
    spot(p); stroke(0.1 + 0.3 * deep, mix(...STAIN.haft, deep) * Math.min(1, q));
  }
  // the point went in, len m of it
  function stab(len, k) {
    if (!L.front) return;
    pts.length = 0;
    const end = spec.blade[1], q = Math.min(0.8, k * quick());
    for (let j = row(Math.max(spec.blade[0], end - len)); j <= row(end); j++) if (L.front[j] > -9) for (const f of [0.15, 0.5, 0.85]) pts.push(mix(L.back[j], L.front[j], f), L.v0 + (j + 0.5) * L.dv);
    if (pts.length) stroke(0.028, q);
  }
  function splash(p, k) { spot(p); stroke(0.16, STAIN.splash * k); }
  function all(k) { for (let n = 0; n < N; n++) { amt[n] += (1 - amt[n]) * k; age[n] *= 1 - k; } stale = true; }
  function copy(o) { amt.set(o.amt); age.set(o.age); stale = true; }
  function step(dt) {
    clock += dt; seen += dt;
    if (!stale && (seen < EVERY || !uniforms.box.value.w)) return;
    let any = false;
    for (let n = 0; n < N; n++) {
      if (!amt[n]) continue;
      if ((age[n] += seen) > STAIN.stays) amt[n] *= Math.exp(-seen / STAIN.fade);
      if (amt[n] < 0.02 && age[n] > STAIN.stays) { amt[n] = 0; data[n * 4] = 0; continue; }
      any = true;
      data[n * 4] = Math.round(amt[n] * 255);
      data[n * 4 + 1] = Math.round(smooth(age[n], ...STAIN.dry) * 255);
    }
    seen = 0; stale = false;
    tex.needsUpdate = true;
    uniforms.box.value.w = any ? 1 / (NV * L.dv) : 0;
  }
  const mean = () => amt.reduce((a, b) => a + b, 0) / N;
  return { uniforms, amt, age, hit, stab, splash, all, copy, step, mean, dispose: () => tex.dispose() };
}
