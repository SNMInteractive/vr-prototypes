// How the maps' surfaces take light (the lobby, the playground, Bonegrin's map and the Arena).
// Three things are worked out once, when a map is built, so a frame only
// has to look them up:
//   - a light volume (a small 3D texture over the map): how closed in each spot is (soft dark in corners, under
//     bridges and belts), and how much of each lamp gets there round the walls and props
//   - for a map under the sun, one picture of its depth from the sun: sharp shadows
//   - a lamp picture seen from below, which wet floors mirror
// On top of that every material gets grain, stains, sand or dirt at its foot, and a shine where it is wet or
// metal. The light count never changes and nothing is drawn twice in a frame (see the Quest frame rate rules).
import * as THREE from 'three';
import { piece } from './pieces.js';
import { NOISE } from './textures.js';

const Q = new URLSearchParams(location.search).get('fx');
// 1 = everything; 0 = shadows and closed-in dark only. It drops to 0 by itself on a headset that can't keep up.
export const FX = { value: Q === 'low' ? 0 : 1 };
let slowT = 0, slowN = 0, slowS = 0;
export function watchFrameRate(dt, presenting) {
  if (Q || !presenting || !FX.value) return;
  slowT += dt; slowN++;
  if (slowT < 3) return;
  slowS = slowT / slowN > 1 / 58 ? slowS + 1 : 0;   // three slow stretches of 3 s in a row, not a hitch
  slowT = slowN = 0;
  if (slowS >= 3) FX.value = 0;
}

const HEAD = /* glsl */`
varying vec3 vAW;
uniform sampler2D aNoise;
uniform highp sampler3D aVol;
uniform vec3 aVol0, aVolS, aFootC;
uniform float aFX, aOff, aPower;   // (aPower: how far the lamps are on, 0..1: the light baked in and the ones mirrored)
uniform vec4 aSurf, aFoot;   // shine, bump, grain size (1/m), stains; sand or dirt: height (m), amount at the foot, amount on top, grain amount
uniform float aHard;
#ifdef A_SUN
uniform highp sampler2DShadow aSun;
uniform mat4 aSunM;
#endif
#ifdef A_GLOW
uniform highp sampler3D aGlow;
#endif
#ifdef A_WET
uniform float aWet;
#endif
#ifdef A_LAMPS
uniform sampler2D aLamps;
uniform vec4 aLampR;         // x0, z0, 1 / width, 1 / depth
uniform float aLampY;
#endif
`;
const SURFACE = /* glsl */`
vec3 aG = inverseTransformDirection( normal, viewMatrix );
vec4 aV = texture( aVol, ( vAW + aG * aOff - aVol0 ) * aVolS );
float aShine = aSurf.x, aPool = 0.0;
if ( aFX > 0.5 ) {
	vec2 aP = abs( aG.y ) > 0.6 ? vAW.xz : vec2( vAW.x + ( aG.x * aG.z > 0.02 ? - vAW.z : vAW.z ), vAW.y );   // (runs round corners and round things without stretching)
	vec4 n0 = texture2D( aNoise, aP * 0.083 ), n1 = texture2D( aNoise, aP * aSurf.z );
	#ifdef USE_NORMALMAP_TANGENTSPACE
		vec4 aN = texture2D( normalMap, vNormalMapUv );
		vec3 mapN = aN.xyz * 2.0 - 1.0;
		mapN.xy *= normalScale;
		normal = normalize( tbn * mapN );
		aShine *= aN.a;
	#else
		normal = normalize( normal + ( viewMatrix * vec4( n1.b - 0.5, n1.a - 0.5, 0.5 * ( n1.b - n1.a ), 0.0 ) ).xyz * aSurf.y );
		aShine *= 0.45 + 1.1 * n1.g;
	#endif
	diffuseColor.rgb *= max( 0.0, 1.0 + ( n0.r - 0.5 ) * aSurf.w + ( n1.g - 0.5 ) * aFoot.w );
	// sand blown (or dirt trodden) up the foot of walls and lying on top of things
	float side = 1.0 - smoothstep( 0.5, 0.8, abs( aG.y ) );
	float foot = side * aFoot.y * ( 1.0 - smoothstep( 0.0, aFoot.x, vAW.y + ( n0.g - 0.5 ) * aFoot.x * 1.3 ) );
	float top = aFoot.z * smoothstep( 0.6, 0.9, aG.y ) * smoothstep( 0.42, 0.62, n0.r * 0.65 + n1.r * 0.35 );
	float dirt = clamp( max( foot, top ), 0.0, 1.0 );
	diffuseColor.rgb = mix( diffuseColor.rgb, aFootC * ( 0.8 + 0.4 * n1.g ), dirt );
	aShine *= 1.0 - dirt;
	#ifdef A_WET
		aPool = aWet * smoothstep( 0.49, 0.56, n0.r * 0.8 + n0.g * 0.2 ) * step( 0.9, aG.y );   // standing water
		normal = normalize( mix( normal, ( viewMatrix * vec4( ( n1.b - 0.5 ) * 0.02, 1.0, ( n1.a - 0.5 ) * 0.02, 0.0 ) ).xyz, aPool * 0.96 ) );
		diffuseColor.rgb *= 1.0 - 0.6 * aPool;
		aShine = mix( aShine, 1.6, aPool );
	#endif
}
vec3 aSpec = vec3( 0.0 );
float aVis[ 8 ] = float[ 8 ]( 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0 );
#ifdef A_SUN
	{
		vec4 s = aSunM * vec4( vAW + aG * 0.07, 1.0 );
		s.xyz /= s.w;
		aVis[ A_SUN ] = texture( aSun, vec3( s.xy, s.z - 0.0004 ) );
	}
	#if A_SUN == 0
		aVis[ 1 ] = aV.b; aVis[ 2 ] = aV.g;
	#else
		aVis[ 0 ] = aV.b; aVis[ 1 ] = aV.a;
	#endif
#else
	aVis[ 0 ] = aV.g; aVis[ 1 ] = aV.b; aVis[ 2 ] = aV.a;
#endif
#ifdef A_GLOW
	aVis[ 3 ] = 0.0;   // (the fourth light goes round with you, for the apes: here its light is in the glow)
#endif
`;
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(
  /(getPointLightInfo\( pointLight, geometryPosition, directLight \);)([\s\S]*?)(RE_Direct\([^;]*;)/,
  `$1$2
		directLight.color *= aVis[ i ];
		$3
		#ifdef A_SHINE
		if ( aFX > 0.5 ) aSpec += directLight.color * ( pow( saturate( dot( geometryNormal, normalize( directLight.direction + geometryViewDir ) ) ), aHard * ( 1.0 + 7.0 * aPool ) ) * saturate( dot( geometryNormal, directLight.direction ) * 6.0 ) );
		#endif`);
const OCCLUDE = /* glsl */`
#ifdef A_SUN
	reflectedLight.indirectDiffuse *= aV.r * ( 0.62 + 0.38 * aV.g );
#else
	reflectedLight.indirectDiffuse *= aV.r;
#endif
reflectedLight.directDiffuse *= 0.55 + 0.45 * aV.r;
#ifdef A_GLOW
	{
		vec3 aE = texture( aGlow, ( vAW + aG * aOff - aVol0 ) * aVolS ).rgb;
		reflectedLight.directDiffuse += aE * aE * GLOW_MAX * aPower * ( 0.68 + 0.32 * inverseTransformDirection( normal, viewMatrix ).y ) * BRDF_Lambert( diffuseColor.rgb );
	}
#endif
`;
const SHINE = /* glsl */`
	#ifdef A_SHINE
	outgoingLight += aSpec * aShine * 0.16 * aV.r * mix( vec3( 1.0 ), diffuseColor.rgb * 2.2, 0.45 * ( 1.0 - aPool ) );
	#endif
	#ifdef A_LAMPS
	if ( aFX > 0.5 && aShine > 0.02 ) {   // the lamps overhead, mirrored
		vec3 nW = inverseTransformDirection( normal, viewMatrix ), eW = normalize( cameraPosition - vAW );
		vec3 r = reflect( - eW, nW );
		if ( r.y > 0.02 ) {
			vec2 q = vAW.xz + r.xz * ( ( aLampY - vAW.y ) / max( r.y, 0.06 ) );
			float f = 0.1 + 0.9 * pow( 1.0 - saturate( dot( nW, eW ) ), 3.0 );
			outgoingLight += texture2D( aLamps, ( q - aLampR.xy ) * aLampR.zw, ( 1.0 - aPool ) * 3.0 ).rgb * f * aPower * min( aShine, 1.0 ) * ( 0.35 + 1.25 * aPool ) * aV.r;
		}
	}
	#endif
`;

// what every material is made of: shine, how tight the shine is, bumps, grain (per metre, how strong), stains
const GLOW_MAX = 8;   // the brightest the glow can hold (kept as square roots, so the dark end has steps enough)
const PLAIN = { shine: 0.12, hard: 18, bump: 0.35, grain: 0.9, grainAmt: 0.5, stain: 0.35, foot: 1, top: 0, wet: 0, late: 0 };

// box: [x0, y0, z0, x1, y1, z1] of the map; cell: size of the light volume's cells (m)
// sun: which light (0 or 2) stands far off and throws sharp shadows; wide: the map is too big to see from where
// it stands, so its picture is taken flat, along its direction. foot: { color, height, amount } sand or dirt.
// glow: the map has more lamps than the light pool: bakeVolume also gets a list of them, and their light on the
// map is worked out once, into a second volume (a frame looks it up, however many there are)
export function createSurface({ box, cell, sun = -1, wide = false, foot, lamps = null, glow = false }) {
  const [x0, y0, z0, x1, y1, z1] = box;
  const nx = Math.ceil((x1 - x0) / cell), ny = Math.ceil((y1 - y0) / cell), nz = Math.ceil((z1 - z0) / cell);
  const data = new Uint8Array(nx * ny * nz * 4).fill(255);
  const vol = new THREE.Data3DTexture(data, nx, ny, nz);
  vol.minFilter = vol.magFilter = THREE.LinearFilter;
  vol.needsUpdate = true;
  const U = {
    aNoise: { value: NOISE.texture }, aVol: { value: vol }, aFX: FX, aPower: { value: 1 }, aOff: { value: cell * 0.85 },
    aVol0: { value: new THREE.Vector3(x0, y0, z0) }, aVolS: { value: new THREE.Vector3(1 / (nx * cell), 1 / (ny * cell), 1 / (nz * cell)) },
    aFootC: { value: new THREE.Color(foot.color) },
  };
  let glowData = null;
  if (glow) {
    glowData = new Uint8Array(nx * ny * nz * 4);
    const g = new THREE.Data3DTexture(glowData, nx, ny, nz);
    g.minFilter = g.magFilter = THREE.LinearFilter;
    g.needsUpdate = true;
    U.aGlow = { value: g };
  }
  let sunRT = null;
  const hasSun = sun >= 0;
  if (hasSun) {
    const depth = new THREE.DepthTexture(2048, 2048, THREE.UnsignedIntType);
    depth.compareFunction = THREE.LessEqualCompare;
    depth.minFilter = depth.magFilter = THREE.LinearFilter;
    sunRT = new THREE.WebGLRenderTarget(2048, 2048, { depthTexture: depth, generateMipmaps: false });
    Object.assign(U, { aSun: { value: depth }, aSunM: { value: new THREE.Matrix4() } });
  }
  if (lamps) Object.assign(U, { aLamps: { value: lamps.texture }, aLampR: { value: new THREE.Vector4(lamps.x0, lamps.z0, 1 / lamps.w, 1 / lamps.d) }, aLampY: { value: lamps.y } });

  // gives a Lambert material this map's light
  function dress(mat, o = {}) {
    const p = { ...PLAIN, ...o };
    const own = {
      aSurf: { value: new THREE.Vector4(p.shine, p.bump, p.grain, p.stain) }, aHard: { value: p.hard },
      aFoot: { value: new THREE.Vector4(foot.height, foot.amount * p.foot, p.top, p.grainAmt) }, aWet: { value: p.wet },
    };
    mat.userData.late = p.late;   // floors 2, walls 1: drawn after what stands in front of them, so hidden pixels cost nothing
    const shine = p.shine >= 0.2;   // (a dull surface skips the sums for its shine)
    const wet = p.wet > 0;
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U, own);
      const defs = (hasSun ? `#define A_SUN ${sun}\n` : '') + (glow ? `#define A_GLOW\n#define GLOW_MAX ${GLOW_MAX.toFixed(1)}\n` : '') + (wet ? '#define A_WET\n' : '') + (wet && lamps ? '#define A_LAMPS\n' : '') + (shine ? '#define A_SHINE\n' : '');
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAW;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\n#ifdef USE_BATCHING\nvAW = ( modelMatrix * batchingMatrix * vec4( transformed, 1.0 ) ).xyz;\n#else\nvAW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\n#endif');
      s.fragmentShader = defs + s.fragmentShader.replace('#include <normalmap_pars_fragment>', '#include <normalmap_pars_fragment>\n' + HEAD)
        .replace('#include <normal_fragment_maps>', SURFACE)
        .replace('#include <lights_fragment_begin>', LIGHTS)
        .replace('#include <aomap_fragment>', OCCLUDE)
        .replace('#include <envmap_fragment>', SHINE);
    };
    mat.customProgramCacheKey = () => `map-surface${hasSun ? `s${sun}` : ''}${glow ? 'e' : ''}${wet ? 'w' : ''}${wet && lamps ? 'l' : ''}${shine ? 'g' : ''}`;
    return mat;
  }
  // tex: { map, normalMap } from textures.js, or none for a plain colour
  const mat = (color, tex, o = {}, extra = {}) => dress(new THREE.MeshLambertMaterial({ color, ...(tex ?? {}), ...extra }), o);

  // ---- the light volume, from the colliders ----
  // glows: the lamps of a map with a glow, written like the lights: [x, y, z, colour, intensity, distance, decay]
  function bakeVolume(colliders, lights, glows = []) { piece(baking([...colliders], lights, glows)); }
  function* baking(colliders, lights, glows) {   // (yield: a frame may come in between, pieces.js)
    const N = nx * ny * nz, occ = new Float32Array(N), sx = 1, sy = nx, sz = nx * ny;
    const span = (a, b, o, n) => [Math.max(0, Math.floor((a - o) / cell)), Math.min(n - 1, Math.floor((b - o) / cell - 1e-4))];
    const part = (a, b, o, i) => Math.max(0, Math.min(b, o + (i + 1) * cell) - Math.max(a, o + i * cell)) / cell;
    for (const { min: a, max: b } of colliders) {
      const [i0, i1] = span(a.x, b.x, x0, nx), [j0, j1] = span(a.y, b.y, y0, ny), [k0, k1] = span(a.z, b.z, z0, nz);
      for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const v = part(a.x, b.x, x0, i) * part(a.y, b.y, y0, j) * part(a.z, b.z, z0, k), c = i + j * sy + k * sz;
        if (v > occ[c]) occ[c] = v;
      }
    }
    // box blur along one axis (edges repeat)
    const tmp = new Float32Array(Math.max(nx, ny, nz));
    const blur1 = (d, r, n, st, m1, s1, m2, s2) => {
      for (let b = 0; b < m2; b++) for (let a = 0; a < m1; a++) {
        const o = a * s1 + b * s2;
        let sum = 0;
        for (let i = 0; i < n; i++) tmp[i] = d[o + i * st];
        for (let i = -r; i <= r; i++) sum += tmp[Math.min(n - 1, Math.max(0, i))];
        for (let i = 0; i < n; i++) { d[o + i * st] = sum / (2 * r + 1); sum += tmp[Math.min(n - 1, i + r + 1)] - tmp[Math.max(0, i - r)]; }
      }
    };
    const blurH = (d, r) => { blur1(d, r, nx, sx, ny, sy, nz, sz); blur1(d, r, nz, sz, nx, sx, ny, sy); };
    const blur = (d, r) => { blurH(d, r); blur1(d, r, ny, sy, nx, sx, nz, sz); };
    yield;
    const near = occ.slice(), far = occ.slice();
    blur(near, 1); blur(near, 1);
    yield;
    blur(far, Math.max(2, Math.round(1.1 / cell))); blur(far, 1);
    const ss = THREE.MathUtils.smoothstep;
    for (let c = 0; c < N; c++) data[c * 4] = 255 * (1 - 0.62 * ss(near[c], 0.26, 0.8)) * (1 - 0.5 * ss(far[c], 0.3, 0.75));
    yield;
    // how much of a light gets to each cell: carried outward from the lamp, cell by cell, stopped by what is solid
    // (R: no further than this, in m; to(c, v): what to do with cell c)
    const out = new Float32Array(N);
    const flood = (l, R, to) => {
      const L = [l[0] - x0, l[1] - y0, l[2] - z0].map((v, i) => Math.min([nx, ny, nz][i] - 1, Math.max(0, Math.floor(v / cell))));
      const rc = Math.ceil(Math.min(R, 1e4) / cell);
      const order = (n, m) => { const a = [], e = Math.min(n, m + rc + 1), s = Math.max(0, m - rc); for (let i = m; i < e; i++) a.push(i); for (let i = m - 1; i >= s; i--) a.push(i); return a; };
      const I = order(nx, L[0]), J = order(ny, L[1]), K = order(nz, L[2]);
      for (const k of K) for (const j of J) for (const i of I) {
        const c = i + j * sy + k * sz, dx = i - L[0], dy = j - L[1], dz = k - L[2], w = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);
        let v = 1;
        if (w > 1) v = (Math.abs(dx) * (dx ? out[c - Math.sign(dx) * sx] : 0) + Math.abs(dy) * (dy ? out[c - Math.sign(dy) * sy] : 0) + Math.abs(dz) * (dz ? out[c - Math.sign(dz) * sz] : 0)) / w;
        to(c, Math.min(1, v * 1.25), i, j, k);
        out[c] = w > 2 ? v * (1 - occ[c]) : v;
      }
    };
    const seen = (l, ch) => flood(l, Infinity, (c, v) => { data[c * 4 + ch] = 255 * v; });
    if (hasSun) {
      const sky = new Float32Array(N);   // open to the sky, softly
      for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { let v = 1; for (let j = ny - 1; j >= 0; j--) { const c = i + j * sy + k * sz; sky[c] = v; v *= 1 - occ[c]; } }
      blurH(sky, 1); blurH(sky, 2);
      for (let c = 0; c < N; c++) data[c * 4 + 1] = 255 * Math.min(1, sky[c] * 1.15);
      if (sun === 0) { if (lights[1]) seen(lights[1], 2); } else { seen(lights[0], 2); yield; seen(lights[1], 3); }
    } else for (const [i, l] of lights.slice(0, 3).entries()) { seen(l, i + 1); yield; }
    vol.needsUpdate = true;
    if (!glow) return;
    yield;
    const E = new Float32Array(N * 3), col = new THREE.Color();
    for (const l of glows) {
      col.setHex(l[3]);
      flood(l, l[5], (c, v, i, j, k) => {   // (it falls off as three.js's point lights do)
        const d = Math.hypot(x0 + (i + 0.5) * cell - l[0], y0 + (j + 0.5) * cell - l[1], z0 + (k + 0.5) * cell - l[2]), f = Math.max(0, 1 - (d / l[5]) ** 4) ** 2;
        const e = v * l[4] * f / Math.max(0.5, d) ** l[6];
        E[c * 3] += col.r * e; E[c * 3 + 1] += col.g * e; E[c * 3 + 2] += col.b * e;
      });
    }
    for (let c = 0; c < N; c++) for (let q = 0; q < 3; q++) glowData[c * 4 + q] = 255 * Math.sqrt(Math.min(1, E[c * 3 + q] / GLOW_MAX));
    U.aGlow.value.needsUpdate = true;
  }

  // ---- the sun's picture of the map (drawn once, and once more when the models are in) ----
  function bakeSun(renderer, group, light) {
    if (!hasSun) return;
    const off = Math.hypot(light[0] - (x0 + x1) / 2, light[1], light[2] - (z0 + z1) / 2);   // (from the sun to the middle)
    const cam = wide ? new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 300) : new THREE.PerspectiveCamera(66, 1, off * 0.16, off * 1.85), scene = new THREE.Scene(), mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });
    cam.position.set(light[0], light[1], light[2]);
    cam.lookAt((x0 + x1) / 2, 0, (z0 + z1) / 2);
    cam.updateMatrixWorld();
    if (wide) {   // just big enough for the whole map
      const b = new THREE.Box3(), v = new THREE.Vector3();
      for (let i = 0; i < 8; i++) b.expandByPoint(v.set(i & 1 ? x0 : x1, i & 2 ? 0 : y1, i & 4 ? z0 : z1).applyMatrix4(cam.matrixWorldInverse));
      Object.assign(cam, { left: b.min.x, right: b.max.x, bottom: b.min.y, top: b.max.y, near: -b.max.z - 2, far: -b.min.z + 2 });
      cam.updateProjectionMatrix();
    }
    group.updateMatrixWorld(true);
    group.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.userData.noShadow || o.material.transparent || o.material.side === THREE.BackSide) return;
      if (o.parent?.isLOD && o.parent.levels[0].object !== o) return;
      const m = new THREE.Mesh(o.geometry, mat);
      m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); m.frustumCulled = false;
      scene.add(m);
    });
    const rt = renderer.getRenderTarget(), xr = renderer.xr.enabled;
    renderer.xr.enabled = false;
    renderer.setRenderTarget(sunRT);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(rt);
    renderer.xr.enabled = xr;
    U.aSunM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    mat.dispose();
  }
  return { power: U.aPower, mat, dress, bakeVolume, bakeSun };
}
