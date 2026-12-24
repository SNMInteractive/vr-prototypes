// Blood in the air, on the floor and on the walls (Shady, Dec 22: "make the gore the absolute best").
//
// In the air: every drop is a flat card that always faces you, with a drop drawn on it that is as round, long or broken
// up as its speed makes it, so a spurt is strings and beads instead of red marbles. Where it bursts out hard, sheets of
// blood open up and come apart into webs, strings and beads (assets/gore/burst.webp, tools/gore/make_burst.py). All of
// them are one draw. Puffs of fine spray hang in the air for a moment: a second one, only while there are any.
// On things: the shapes of assets/gore/blood.webp (tools/gore/make_blood.py), one draw for them all. A pool spreads
// along its own outline and grows as long as blood runs into it, runs creep down the walls, and it all dries slowly.
import * as THREE from 'three';
import { LIMITS } from './limits.js';

const MAXP = LIMITS.drops, MAXD = LIMITS.stains, MAXM = LIMITS.puffs;
const POOL = 0, SPLAT = 4, SMEAR = 6, SLANT = 8, RUN = 12, PRINT = 16;   // cells of the picture (4 across, 5 down)
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = THREE.MathUtils.clamp;
const POOL_MAX = 0.6;        // m, how far one pool can spread
const WET_MAX = 40, FEET_MAX = 14;   // places on walls that are getting wet; long runs that drip at their foot

// D: scene, hit(p, normal) -> how deep in a wall or floor (hit.last: which box), gravity(), low() reduced gore?,
// hand(p, size) -> true if it landed on your hand, walls() -> do the boxes of this map look like what they are,
// eye -> where you look from, touch(at, v, size, armed) -> 2 if it landed on somebody (gore/spatter.js)
export function createBlood(D) {
  const root = new THREE.Group();
  root.name = 'blood';
  D.scene.add(root);
  // ---------- drops ----------
  const pPos = new Float32Array(MAXP * 3).fill(-100), pVel = new Float32Array(MAXP * 3), pLife = new Float32Array(MAXP), pSize = new Float32Array(MAXP);
  const pSheet = new Uint8Array(MAXP), pSpan = new Float32Array(MAXP);   // a sheet: 1 + its cell of the burst picture, how long it lasts
  const pHeavy = new Uint8Array(MAXP);         // a heavy drip: it splashes where it lands
  const pOut = new Uint8Array(MAXP);           // has it been out in the air yet (it starts inside a wound)
  let pNext = 0;
  const flying = new Uint16Array(MAXP), inAir = new Uint8Array(MAXP);   // the slots in use: only these cost anything
  let nFly = 0;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.instanceCount = 0;
  const dyn = (n) => new THREE.InstancedBufferAttribute(new Float32Array(MAXP * n), n).setUsage(THREE.DynamicDrawUsage);
  const iPos = dyn(4), iVel = dyn(4);   // where, how thick; how fast, which one (0..1: a drop; 1 + cell + age: a sheet)
  geo.setAttribute('iPos', iPos); geo.setAttribute('iVel', iVel);
  const pic = new THREE.TextureLoader().load(new URL('../assets/gore/blood.webp', import.meta.url).href);
  pic.colorSpace = THREE.NoColorSpace; pic.anisotropy = 4;
  const burst = new THREE.TextureLoader().load(new URL('../assets/gore/burst.webp', import.meta.url).href);
  burst.colorSpace = THREE.NoColorSpace; burst.anisotropy = 2;
  const dropMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.07, metalness: 0, emissive: 0x0c0001, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide });
  dropMat.onBeforeCompile = (sh) => {
    sh.uniforms.bBurst = { value: burst };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 iPos; attribute vec4 iVel;
varying vec3 vDrop; varying vec3 vAlong; varying vec3 vAcross; varying vec3 vToEye;`)
      .replace('#include <begin_vertex>', `
  vec3 dEye = normalize( cameraPosition - iPos.xyz );
  vec3 dGo = iVel.xyz - dEye * dot( iVel.xyz, dEye );            // as it crosses your view
  float dFast = length( dGo );
  vec3 dA = dFast > 0.02 ? dGo / dFast : normalize( vec3( 0.0, 1.0, 0.0 ) - dEye * dEye.y + vec3( 0.001, 0.0, 0.0 ) );
  vec3 dB = cross( dA, dEye );
  float dLong = 1.0 + min( dFast * 0.0075 / iPos.w, 9.0 );        // it smears out along the way it flies
  float dThin = 1.0 / ( 1.0 + 0.3 * ( dLong - 1.0 ) );
  vec3 transformed = iPos.xyz + ( dB * position.x * dThin + dA * position.y * dLong ) * iPos.w * 1.25;
  vDrop = vec3( position.x, position.y * dLong / dThin, dLong / dThin );
  if ( iVel.w >= 1.0 ) {   // a sheet: a fan opens from where it came out, a crown round its middle
    float dFan = step( iVel.w, 2.999 );
    transformed = iPos.xyz + ( dB * position.x + dA * ( position.y + dFan * 0.9 ) * mix( 1.0, 1.25, dFan ) ) * iPos.w;
    vDrop = vec3( position.xy, 1.0 );
  }
  vAlong = ( viewMatrix * vec4( dA, 0.0 ) ).xyz; vAcross = ( viewMatrix * vec4( dB, 0.0 ) ).xyz; vToEye = ( viewMatrix * vec4( dEye, 0.0 ) ).xyz;`);
    sh.vertexShader = sh.vertexShader.replace('varying vec3 vToEye;', 'varying vec3 vToEye; flat varying float vSeed;').replace('vec3 dEye =', 'vSeed = iVel.w;\n  vec3 dEye =');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vDrop; varying vec3 vAlong; varying vec3 vAcross; varying vec3 vToEye; flat varying float vSeed;
uniform sampler2D bBurst;
// half as thick as this at y along a drop k long: round when slow, else a thread with beads strung on it, thin in places
float bWide( float y, float k ) {
  float e = max( 0.0, 1.0 - y * y / ( k * k ) );
  float w = 0.5 + 0.5 * sin( y * 1.9 + vSeed * 40.0 + 1.4 * sin( y * 0.8 + vSeed * 17.0 ) );
  float t = mix( 0.1, 0.62, w * w ) * ( 0.65 + 0.35 * y / k ) * pow( e, 0.3 );
  t -= 0.22 * smoothstep( 4.0, 9.0, k ) * smoothstep( 0.45, 1.0, sin( y * 1.3 + vSeed * 23.0 ) );
  return mix( 0.8 * sqrt( e ), t, smoothstep( 1.15, 2.3, k ) );
}`)
      .replace('#include <map_fragment>', `
  float bR = 0.0, bS = 0.0, bX = 0.0, bThick = 0.0;
  vec2 bLean = vec2( 0.0 );
  if ( vSeed >= 1.0 ) {   // a sheet: it tears into a web, the web into strings, the strings into beads
    float bCell = floor( vSeed - 1.0 ), bAge = fract( vSeed );
    vec2 bC = ( vec2( bCell, 1.0 ) + clamp( vDrop.yx * 0.5 + 0.5, 0.005, 0.995 ) ) * vec2( 0.25, 0.5 );
    const vec2 bE = vec2( 1.5 / 1024.0, 1.5 / 512.0 );
    float bF = texture2D( bBurst, bC ).r;
    bLean = ( bF - vec2( texture2D( bBurst, bC + vec2( 0.0, bE.y ) ).r, texture2D( bBurst, bC + vec2( bE.x, 0.0 ) ).r ) ) * 9.0;
    float bLevel = mix( 0.2, 0.8, bAge * bAge * 0.35 + bAge * 0.65 );
    diffuseColor.a = clamp( ( bF - bLevel ) / max( fwidth( bF ), 0.002 ) + 0.5, 0.0, 1.0 );
    bThick = ( bF - bLevel ) * 1.1;
  } else {
    bR = bWide( vDrop.y, vDrop.z );
    bS = clamp( ( bR - bWide( vDrop.y + 0.12, vDrop.z ) ) / 0.12, -1.4, 1.4 );
    bX = vDrop.x / max( bR, 0.001 );
    diffuseColor.a = clamp( ( bR - abs( vDrop.x ) ) / max( fwidth( vDrop.x ), 0.0001 ) + 0.5, 0.0, 1.0 );
    bThick = sqrt( max( 0.0, 1.0 - bX * bX ) ) * bR;
  }
  diffuseColor.rgb = mix( vec3( 0.42, 0.007, 0.012 ), vec3( 0.13, 0.0, 0.004 ), smoothstep( 0.05, 0.75, bThick ) );`)
      .replace('#include <normal_fragment_begin>', `
  float faceDirection = 1.0;
  vec3 normal = normalize( vAcross * ( bX + bLean.x ) + vAlong * ( bS + bLean.y ) + vToEye * ( sqrt( max( 0.0, 1.0 - bX * bX ) ) + 0.12 ) );
  vec3 nonPerturbedNormal = normal;`);
  };
  dropMat.customProgramCacheKey = () => 'blood-drop';
  const drops = new THREE.Mesh(geo, dropMat);
  drops.frustumCulled = false;
  root.add(drops);

  // ---------- mist: puffs of spray too fine to see the drops of ----------
  const mPos = new Float32Array(MAXM * 3), mVel = new Float32Array(MAXM * 3), mAge = new Float32Array(MAXM).fill(1), mSpan = new Float32Array(MAXM).fill(1), mBig = new Float32Array(MAXM), mThick = new Float32Array(MAXM);
  let mNext = 0;
  const mGeo = new THREE.InstancedBufferGeometry();
  mGeo.setAttribute('position', geo.attributes.position); mGeo.setIndex(geo.index); mGeo.instanceCount = 0;
  const mAt = (n) => new THREE.InstancedBufferAttribute(new Float32Array(MAXM * n), n).setUsage(THREE.DynamicDrawUsage), iPuff = mAt(4), iGo = mAt(4);   // where, how big; how fast, cell + how thick
  mGeo.setAttribute('iPuff', iPuff); mGeo.setAttribute('iGo', iGo);
  // lit once per corner: it covers a lot of picture for how little there is to see in it
  const mistMat = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), bBurst: { value: burst } },
    lights: true, fog: true, transparent: true, depthWrite: false,
    vertexShader: `#include <common>
#include <fog_pars_vertex>
#include <lights_pars_begin>
attribute vec4 iPuff; attribute vec4 iGo;
varying vec2 vMuv; varying vec4 vMist;
void main() {
  vec3 eye = normalize( cameraPosition - iPuff.xyz ), go = iGo.xyz - eye * dot( iGo.xyz, eye );
  float fast = length( go ), c = floor( iGo.w );
  vec3 a = fast > 0.02 ? go / fast : normalize( vec3( 0.0, 1.0, 0.0 ) - eye * eye.y + vec3( 0.001, 0.0, 0.0 ) ), b = cross( a, eye );
  vec4 mvPosition = viewMatrix * vec4( iPuff.xyz + ( b * position.x + a * position.y * ( 1.0 + min( fast * 0.35, 0.8 ) ) ) * iPuff.w, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  vMuv = ( vec2( c, 0.0 ) + position.xy * 0.495 + 0.5 ) * vec2( 0.25, 0.5 );
  vec3 at = mvPosition.xyz, lit = ambientLightColor, toEye = normalize( - at );
  IncidentLight L;
  #if NUM_POINT_LIGHTS > 0
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) { getPointLightInfo( pointLights[ i ], at, L ); lit += L.color * 0.6; }
  #pragma unroll_loop_end
  #endif
  #if NUM_SPOT_LIGHTS > 0
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) { getSpotLightInfo( spotLights[ i ], at, L ); lit += L.color * 0.6; }
  #pragma unroll_loop_end
  #endif
  #if NUM_DIR_LIGHTS > 0
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) { getDirectionalLightInfo( directionalLights[ i ], L ); lit += L.color * 0.6; }
  #pragma unroll_loop_end
  #endif
  #if NUM_HEMI_LIGHTS > 0
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) { lit += getHemisphereLightIrradiance( hemisphereLights[ i ], toEye ); }
  #pragma unroll_loop_end
  #endif
  vMist = vec4( lit * RECIPROCAL_PI * vec3( 0.36, 0.008, 0.014 ), fract( iGo.w ) );
  #include <fog_vertex>
}`,
    fragmentShader: `#include <common>
#include <fog_pars_fragment>
uniform sampler2D bBurst; varying vec2 vMuv; varying vec4 vMist;
void main() {
  gl_FragColor = vec4( vMist.rgb, texture2D( bBurst, vMuv ).r * vMist.a );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
  });
  const mists = new THREE.Mesh(mGeo, mistMat);
  mists.frustumCulled = false; mists.renderOrder = 3;
  root.add(mists);
  function puff(x, y, z, vx, vy, vz, big, thick) {
    const i = mNext, k = i * 3; mNext = (mNext + 1) % MAXM;
    mPos[k] = x; mPos[k + 1] = y; mPos[k + 2] = z; mVel[k] = vx; mVel[k + 1] = vy; mVel[k + 2] = vz;
    mAge[i] = 0; mSpan[i] = rnd(0.4, 0.8); mBig[i] = big; mThick[i] = thick;
  }
  function stepMist(dt) {
    let live = 0;
    for (let i = 0; i < MAXM; i++) {
      if (mAge[i] >= 1) continue;
      mAge[i] += dt / mSpan[i];
      if (mAge[i] >= 1) continue;
      const k = i * 3, o = live * 4, a = mAge[i], drag = Math.max(0, 1 - 4.5 * dt);
      mVel[k] *= drag; mVel[k + 1] = mVel[k + 1] * drag - 0.9 * dt; mVel[k + 2] *= drag;
      for (let c = 0; c < 3; c++) { mPos[k + c] += mVel[k + c] * dt; iPuff.array[o + c] = mPos[k + c]; iGo.array[o + c] = mVel[k + c]; }
      iPuff.array[o + 3] = mBig[i] * (0.4 + 0.75 * Math.sqrt(a));
      iGo.array[o + 3] = i % 4 + Math.min(0.99, mThick[i] * Math.min(1, a * 14) * (1 - a) ** 1.4);
      live++;
    }
    mGeo.instanceCount = live;
    mists.visible = live > 0;
    if (live) for (const at of [iPuff, iGo]) { at.clearUpdateRanges(); at.addUpdateRange(0, live * 4); at.needsUpdate = true; }
  }

  const scale = () => (D.low() ? 0.45 : 1);
  function put(pos, x, y, z, size) {
    const i = pNext, k = i * 3; pNext = (pNext + 1) % MAXP;
    if (!inAir[i]) { inAir[i] = 1; flying[nFly++] = i; }
    pPos[k] = pos.x; pPos[k + 1] = pos.y; pPos[k + 2] = pos.z;
    pVel[k] = x; pVel[k + 1] = y; pVel[k + 2] = z;
    pLife[i] = rnd(6, 10); pSize[i] = size; pSheet[i] = 0; pOut[i] = 0; pHeavy[i] = 0;
    return i;
  }
  const _e = new THREE.Vector3();
  function emit(pos, dir, count, speed, spread) {
    count = Math.max(1, Math.round(count * scale()));
    for (let n = 0; n < count; n++) {
      const sp = speed * rnd(0.4, 1.2), u = Math.random(), s = u < 0.6 ? rnd(0.0013, 0.0027) : u < 0.9 ? rnd(0.0026, 0.0048) : rnd(0.0046, 0.0085);
      put(pos, dir.x * sp + rnd(-0.5, 0.5) * spread, dir.y * sp + rnd(-0.5, 0.5) * spread, dir.z * sp + rnd(-0.5, 0.5) * spread, s);
    }
    const hard = clamp((speed - 0.9) / 2.2, 0, 1) * clamp(count / 30, 0.25, 1);
    // a hard burst: sheets of it, for a moment
    if (speed > 1.1 && count >= 8) {
      const at = _e.copy(D.eye).sub(pos).normalize().dot(dir) / Math.max(0.01, dir.length());   // (coming at you?)
      for (let n = 1 + Math.round(hard * 3 + Math.random()); n > 0; n--) {
        const sp = speed * rnd(0.12, 0.4), w = spread * 0.8, i = put(pos, dir.x * sp + rnd(-0.5, 0.5) * w, dir.y * sp + rnd(-0.5, 0.5) * w, dir.z * sp + rnd(-0.5, 0.5) * w, rnd(0.6, 1.15) * (0.035 + 0.1 * hard));
        pSheet[i] = 1 + (at > 0.75 ? 2 : 0) + (Math.random() * 2 | 0); pSpan[i] = pLife[i] = rnd(0.16, 0.3) + 0.1 * hard;
      }
    }
    // a hard hit tears some of it into mist
    if (speed > 1.5 && count >= 10) for (let n = 1 + Math.round(hard * 2); n > 0; n--) {
      const sp = speed * rnd(0.3, 0.9), w = spread * 1.2;
      puff(pos.x, pos.y, pos.z, dir.x * sp + rnd(-0.5, 0.5) * w, dir.y * sp + rnd(-0.5, 0.5) * w, dir.z * sp + rnd(-0.5, 0.5) * w, rnd(0.7, 1.2) * (0.07 + 0.13 * hard), 0.35 + 0.45 * hard);
    }
  }
  // a cut artery: one unbroken string of it, for as long as this is called. n: drops for this frame, dt: how long that was
  function jet(pos, dir, speed, n, thick, dt) {
    n *= scale();
    for (n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); n > 0; n--) {
      const sp = speed * rnd(0.93, 1.04), t = Math.random() * dt, i = put(pos, dir.x * sp + rnd(-0.07, 0.07), dir.y * sp + rnd(-0.07, 0.07), dir.z * sp + rnd(-0.07, 0.07), thick * rnd(0.55, 1.3));
      for (let c = 0; c < 3; c++) pPos[i * 3 + c] += pVel[i * 3 + c] * t;
    }
  }

  // one slow, heavy drop that has gathered somewhere and falls
  function drip(pos, size = rnd(0.0052, 0.0078), vy = 0) { const i = put(pos, rnd(-0.02, 0.02), vy - 0.05, rnd(-0.02, 0.02), size * (D.low() ? 0.8 : 1)); pHeavy[i] = 1; pOut[i] = 1; return i; }

  // ---------- on floors and walls ----------
  const time = { value: 0 };
  const flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);   // its picture: +x right, -z up
  const iD = new THREE.InstancedBufferAttribute(new Float32Array(MAXD * 4), 4).setUsage(THREE.DynamicDrawUsage);   // cell, when, how long it takes, how thick
  flat.setAttribute('iD', iD);
  const decalMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  decalMat.onBeforeCompile = (sh) => {
    sh.uniforms.bPic = { value: pic }; sh.uniforms.bTime = time;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 iD; varying vec2 vBuv; varying vec3 vBx; varying vec3 vBz; varying vec2 vBsize; flat varying vec4 vBd;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
  vBuv = uv; vBd = iD;
  vBsize = vec2( length( instanceMatrix[0].xyz ), length( instanceMatrix[2].xyz ) );
  vBx = ( viewMatrix * vec4( instanceMatrix[0].xyz / max( vBsize.x, 1e-5 ), 0.0 ) ).xyz; vBz = ( viewMatrix * vec4( instanceMatrix[2].xyz / max( vBsize.y, 1e-5 ), 0.0 ) ).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D bPic; uniform float bTime;
varying vec2 vBuv; varying vec3 vBx; varying vec3 vBz; varying vec2 vBsize; flat varying vec4 vBd;`)
      .replace('#include <map_fragment>', `
  vec2 bC = ( vec2( mod( vBd.x, 4.0 ), 4.0 - floor( vBd.x / 4.0 ) ) + vBuv ) / vec2( 4.0, 5.0 );
  float bF = texture2D( bPic, bC ).r;
  float bAge = bTime - vBd.y, bG = clamp( bAge / max( vBd.z, 0.01 ), 0.0, 1.0 );
  bG = 1.0 - ( 1.0 - bG ) * ( 1.0 - bG );
  float bPr = step( 15.5, vBd.x );                                              // (a hand print: the less blood was on the hand, the less of it shows)
  float bLevel = mix( 0.96, mix( 0.3, 0.74 - 0.44 * vBd.w, bPr ), bG ), bW = max( fwidth( bF ), 0.006 );
  float bA = smoothstep( bLevel - bW, bLevel + bW, bF );
  if ( bA < 0.01 ) discard;
  float bH = clamp( ( bF - bLevel ) / 0.7, 0.0, 1.0 ) * vBd.w;                 // how thick it lies
  const vec2 bE = vec2( 1.6 / 1024.0, 1.6 / 1280.0 );
  vec2 bDf = vec2( texture2D( bPic, bC + vec2( bE.x, 0.0 ) ).r, texture2D( bPic, bC + vec2( 0.0, bE.y ) ).r ) - bF;
  vec2 bSlope = bDf / 0.0125 * exp( - bH * 9.0 ) * 9.0 * 0.0013 / max( vBsize, vec2( 0.01 ) );   // round at the edge, flat in the middle
  float bDry = smoothstep( 15.0, 90.0, bAge ) * ( 1.0 - 0.75 * smoothstep( 0.1, 0.5, bH ) );
  diffuseColor.rgb = mix( vec3( 0.1, 0.0015, 0.004 ), vec3( 0.03, 0.0, 0.002 ), smoothstep( 0.0, 0.3, bH ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.055, 0.007, 0.005 ), bDry * 0.8 );
  diffuseColor.a = bA * mix( 0.86, 0.985, smoothstep( 0.0, 0.12, bH ) );`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( mix( 0.1, 0.3, bPr ), 0.6, bDry );')
      .replace('#include <normal_fragment_maps>', 'normal = normalize( normal - ( vBx * bSlope.x - vBz * bSlope.y ) * ( 1.0 - bDry * 0.7 ) * ( 1.0 - 0.8 * bPr ) );\n  vec2 bM = ( vBuv - 0.5 ) * vBsize * 2.0; normal = normalize( normal + ( vBx * sin( bM.x * 31.0 + bM.y * 17.0 + vBd.y ) + vBz * sin( bM.y * 37.0 - bM.x * 13.0 ) ) * 0.02 * smoothstep( 0.05, 0.3, bH ) );   // (not quite level: the shine breaks up)');
  };
  const lit = decalMat.onBeforeCompile;   // (the room mirrored in it, but as red as it is; seen flat across the floor it shines more, so a pool far off still looks wet)
  decalMat.onBeforeCompile = (sh) => { lit(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n  float bGr = 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ); bGr *= bGr * ( 1.0 - bDry );\n  reflectedLight.indirectSpecular *= mix( vec3( 0.5, 0.13, 0.12 ), vec3( 2.6, 1.5, 1.4 ), bGr ) * ( 0.35 + 0.65 * smoothstep( 0.0, 0.25, bH ) );'); };
  decalMat.customProgramCacheKey = () => 'blood-floor';
  const decals = new THREE.InstancedMesh(flat, decalMat, MAXD);
  decals.frustumCulled = false; decals.renderOrder = 1; decals.count = 0;
  decals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(decals);

  const decalP = new Float32Array(MAXD * 3), decalR = new Float32Array(MAXD);   // where the pools are (hands soak in them)
  const pools = new Map();     // decal -> { p, q, s: its size now, to: how big it will get }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), _x = new THREE.Vector3(), _z = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  let next = 0, used = 0;
  function set(i, m) { m.toArray(decals.instanceMatrix.array, i * 16); decals.instanceMatrix.addUpdateRange(i * 16, 16); decals.instanceMatrix.needsUpdate = true; }
  function place(cell, m, dur, thick, size) {
    const i = next; next = (next + 1) % MAXD; used = Math.max(used, i + 1); decals.count = used;
    pools.delete(i);
    set(i, m);
    iD.setXYZW(i, cell, time.value, dur, thick); iD.addUpdateRange(i * 4, 4); iD.needsUpdate = true;
    decalP[i * 3] = m.elements[12]; decalP[i * 3 + 1] = m.elements[13]; decalP[i * 3 + 2] = m.elements[14];
    decalR[i] = size > 0.03 ? size * 0.8 : 0;   // (dots and streaks are too small to soak a hand)
    return i;
  }
  const lift = () => 0.0015 + (next % 60) * 0.00003;
  // lying on a floor. angle: which way its picture's +x points
  function lay(cell, x, y, z, sx, sz, angle, dur, thick = 1) {
    return place(cell, _m.compose(_p.set(x, y + lift(), z), _q.setFromAxisAngle(UP, angle), _s.set(sx, 1, sz)), dur, thick, Math.min(sx, sz));
  }
  // r: how far it reaches (m). opts.stretch/opts.angle make a streak, opts.grow (s) makes it spread over time
  function addDecal(x, y, z, r, opts = {}) {
    r *= scale();
    const a = opts.angle ?? Math.random() * 6.2832;
    if (opts.stretch) return lay(SLANT + (Math.random() * 4 | 0), x, y, z, r * opts.stretch * 1.15, r * 1.5, a, opts.grow ?? 0.05, 0.7);
    if (r < 0.05) return lay(SPLAT + (Math.random() * 2 | 0), x, y, z, r * 1.7, r * 1.7, a, 0.05, 0.6);
    return lay(POOL + (Math.random() * 4 | 0), x, y, z, r * 1.12, r * rnd(0.85, 1.15), a, opts.grow ?? 0.3);
  }
  // blood runs into a pool that is there already, or starts one (sure: a steady stream always does)
  function pour(x, y, z, amount, clear = 1, sure = false) {
    for (const [i, o] of pools) {
      if (Math.abs(o.p.y - y) > 0.03) continue;
      const d = Math.hypot(o.p.x - x, o.p.z - z);
      if (d > o.s * 0.85 + 0.035) continue;
      if (o.to < Math.min(o.max, POOL_MAX * scale())) o.to += amount * 0.011 / (0.12 + o.to * 9);
      if (time.value - o.wet > 6) { o.wet = time.value; iD.setY(i, time.value - iD.getZ(i)); iD.addUpdateRange(i * 4, 4); iD.needsUpdate = true; }   // (fresh blood in it: it doesn't dry yet)
      return i;
    }
    if (!sure && Math.random() > 0.3) { const r = rnd(0.008, 0.026) * scale(); if (r < clear) addDecal(x, y, z, r); return -1; }
    const s = rnd(0.05, 0.1) * scale(), i = addDecal(x, y, z, s, { grow: rnd(1.2, 2.6) });
    pools.set(i, { p: new THREE.Vector3(x, y + lift(), z), q: new THREE.Quaternion().setFromAxisAngle(UP, Math.random() * 6.28), s, to: s, max: clear, wet: time.value, k: rnd(0.85, 1.15) });
    if (pools.size > 60) pools.delete(pools.keys().next().value);
    return i;
  }
  // on a wall: n points out of it; runs creep down it
  function wall(p, n, size, running, vel) {
    const cell = running ? RUN + (Math.random() * 4 | 0) : Math.random() < 0.5 ? SPLAT + (Math.random() * 2 | 0) : SLANT + (Math.random() * 4 | 0);
    _z.set(0, -1, 0);                                    // the picture's down
    if (!running) { _x.copy(vel).addScaledVector(n, -vel.dot(n)); if (_x.lengthSq() < 1e-4) _x.set(n.z, 0, -n.x); _x.normalize(); _z.crossVectors(_x, n).normalize(); }
    _x.crossVectors(n, _z).normalize();
    _m.makeBasis(_x, n, _z).scale(_s.set(size * (running ? 0.8 : 1), 1, size));
    _p.copy(p).addScaledVector(n, lift());
    if (running) _p.y -= size * 0.6;                     // (its splat sits near the top of the picture)
    _m.setPosition(_p);
    const i = place(cell, _m, running ? rnd(5, 14) : 0.05, 0.75, 0);
    return i;
  }
  // the more lands in one place on a wall, the longer the runs that go down from there; they drip on at the foot
  const wet = new Map(), feet = [];
  function soak(c, p, n, s) {
    const key = `${Math.round(p.x * 9)},${Math.round(p.y * 9)},${Math.round(p.z * 9)}`, k = (wet.get(key) ?? 0) + (s / 0.0028) ** 2;
    if (k < 9) { wet.set(key, k); if (wet.size > WET_MAX) wet.delete(wet.keys().next().value); return; }
    wet.delete(key);
    const size = rnd(0.24, 0.46) * scale(), foot = p.y - size * 1.4;
    if (c?.min && c.min.y > foot && c.min.y > 0.1) return;   // (the box ends before that)
    if (room(c, p, n) < 0.12) return;
    const i = wall(p, n, size, true);
    decalSpan(i, rnd(6, 11) * (0.6 + size));
    feet.push({ x: p.x + n.x * 0.012, y: Math.max(foot, (c?.min?.y ?? 0) + 0.04), z: p.z + n.z * 0.012, t: iD.getZ(i) * 0.75, n: 3 + (Math.random() * 5 | 0) });
    if (feet.length > FEET_MAX) feet.shift();
  }
  function decalSpan(i, s) { iD.setZ(i, s); iD.addUpdateRange(i * 4, 4); iD.needsUpdate = true; }
  function stepFeet(dt) {
    for (let i = feet.length - 1; i >= 0; i--) {
      const f = feet[i];
      if ((f.t -= dt) > 0) continue;
      drip(_e.set(f.x, f.y, f.z), rnd(0.004, 0.006));
      f.t = rnd(0.7, 1.6) * (1 + 3 / f.n);
      if (--f.n <= 0) feet.splice(i, 1);
    }
  }
  // a bloody hand was set down here. n: out of the surface, ahead: where its fingers point, right: is it the right hand,
  // k 0..1: how much blood is on it
  function print(p, n, ahead, right, size, k) {
    _z.copy(ahead).addScaledVector(n, -ahead.dot(n));
    if (_z.lengthSq() < 1e-6) return -1;
    _z.normalize().negate(); _x.crossVectors(n, _z).normalize();
    _m.makeBasis(_x, n, _z).scale(_s.set(size, 1, size));
    _m.setPosition(_p.copy(p).addScaledVector(n, lift()));
    return place(PRINT + (right ? 2 : 0) + (Math.random() * 2 | 0), _m, 0.05, clamp(k, 0.05, 1), 0);
  }
  // a bleeding body dragged over the floor
  function smear(x, y, z, dx, dz, wide) {
    lay(SMEAR + (Math.random() * 2 | 0), x, y, z, wide * rnd(1.1, 1.5), wide * rnd(0.7, 1), Math.atan2(-dz, dx), 0.05, 0.8);
  }
  function clearDecals() { used = next = 0; decals.count = 0; decalR.fill(0); pools.clear(); wet.clear(); feet.length = 0; }
  function clear() { pLife.fill(0); inAir.fill(0); nFly = 0; pPos.fill(-100); geo.instanceCount = 0; mAge.fill(1); clearDecals(); }

  const _b = new THREE.Vector3(), _v = new THREE.Vector3();
  // how far from the middle of the face it hit to its edge (m): nothing hangs over the end of a box
  function room(c, p, n) {
    if (!c?.max) return 1;
    let m = Infinity;
    for (const k of ['x', 'y', 'z']) if (Math.abs(n[k]) < 0.5) m = Math.min(m, p[k] - c.min[k], c.max[k] - p[k]);
    return m;
  }
  function land(i, depth) {
    const k = i * 3, s = pSize[i], hs = Math.hypot(pVel[k], pVel[k + 2]), roll = Math.random();
    _b.addScaledVector(_n, depth);
    const edge = room(D.hit.last, _b, _n), gs = scale();
    if (_n.y > 0.5 && pHeavy[i]) {                         // a heavy drip: a round spot or into the pool, and a little crown of beads
      if (edge > 0.05) pour(_b.x, _b.y, _b.z, 3.2, edge, roll < 0.6);
      else if (edge > s * 3) addDecal(_b.x, _b.y, _b.z, s * 3);
      const v = Math.min(1, -pVel[k + 1] / 3);
      if (v > 0.35) for (let j = 2 + (Math.random() * 4 | 0); j > 0; j--) { const a = rnd(0, 6.28), q = rnd(0.25, 0.6) * v; put(_p.copy(_b).addScaledVector(_n, 0.004), Math.cos(a) * q, rnd(0.5, 1.1) * v, Math.sin(a) * q, rnd(0.0009, 0.0019)); }
      return;
    }
    if (_n.y > 0.5) {
      if (s < 0.0015 && roll > 0.5) { if (roll < 0.12 && edge > 0.01) addDecal(_b.x, _b.y, _b.z, rnd(0.004, 0.009)); return; }
      if (roll < 0.3) { if (edge > 0.05) pour(_b.x, _b.y, _b.z, Math.min(5, (s / 0.0028) ** 2), edge); return; }
      if (roll > 0.62) return;
      const r = s * rnd(2.6, 5.5) * (s > 0.004 ? 0.8 : 1);
      if (edge < r) return;
      if (hs > 1.1) lay(SLANT + (Math.random() * 4 | 0), _b.x, _b.y, _b.z, Math.min(r * (1.6 + hs * 0.5), edge) * gs, r * 1.5 * gs, Math.atan2(-pVel[k + 2], pVel[k]), 0.05, 0.6);
      else lay(SPLAT + (Math.random() * 2 | 0), _b.x, _b.y, _b.z, r * 1.9 * gs, r * 1.9 * gs, Math.random() * 6.28, 0.05, 0.6);
    } else if (Math.abs(_n.y) < 0.5 && D.walls() && s > 0.0009 && roll < 0.5) {
      if (s > 0.002) soak(D.hit.last, _b, _n, s);
      const run = s > 0.0026 && roll < 0.2, size = (run ? rnd(0.1, 0.24) : Math.min(0.05, s * rnd(4, 9))) * gs;
      if (edge > size * (run ? 0.45 : 1) && _b.y > (run ? size * 1.4 : 0.02)) wall(_b, _n, size, run, _v.set(pVel[k], pVel[k + 1], pVel[k + 2]));
    }
  }
  let still = 0;
  function step(dt) {
    time.value += dt;
    const g = D.gravity() * dt, low = D.low() ? 0.8 : 1;
    let live = 0, looks = low < 1 ? 60 : 260;
    for (let f = nFly - 1; f >= 0; f--) {   // (from the end: a splash adds new ones behind the ones still to come)
      const i = flying[f], k = i * 3, sheet = pSheet[i], fall = sheet ? g * 0.35 : g, drag = Math.max(0, 1 - (sheet ? 3 : 0.12 + 0.0011 / pSize[i]) * dt);   // small ones are held up by the air
      pVel[k] *= drag; pVel[k + 1] = pVel[k + 1] * drag - fall; pVel[k + 2] *= drag;
      pPos[k] += pVel[k] * dt; pPos[k + 1] += pVel[k + 1] * dt; pPos[k + 2] += pVel[k + 2] * dt;
      pLife[i] -= dt;
      _b.set(pPos[k], pPos[k + 1], pPos[k + 2]);
      let gone = pLife[i] <= 0 || (!sheet && D.hand(_b, pSize[i]));
      // the big ones and some of the others land on bodies too
      if (!gone && !sheet && looks > 0 && (i % 2 === 0 || pSize[i] > 0.0042) && pSize[i] > 0.0012) {
        looks--;
        const t = D.touch(_b, _v.set(pVel[k], pVel[k + 1], pVel[k + 2]), pSize[i], pOut[i]);
        if (t === 0) pOut[i] = 1; else if (t === 2) gone = true;
      }
      if (!gone && !sheet) { const depth = D.hit(_b, _n); if (depth) { land(i, depth); gone = true; } }
      if (gone) { pLife[i] = 0; pPos[k + 1] = -100; inAir[i] = 0; flying[f] = flying[--nFly]; continue; }
      const o = live * 4, age = sheet ? 1 - pLife[i] / pSpan[i] : 0;
      iPos.array[o] = pPos[k]; iPos.array[o + 1] = pPos[k + 1]; iPos.array[o + 2] = pPos[k + 2]; iPos.array[o + 3] = pSize[i] * low * (sheet ? 0.3 + 0.75 * age ** 0.6 : 1);
      iVel.array[o] = pVel[k]; iVel.array[o + 1] = pVel[k + 1]; iVel.array[o + 2] = pVel[k + 2]; iVel.array[o + 3] = sheet ? sheet + Math.min(0.99, age) : (i * 0.618034) % 1;
      live++;
    }
    geo.instanceCount = live;
    drops.visible = live > 0;
    stepMist(dt); stepFeet(dt);
    if (live) for (const at of [iPos, iVel]) { at.clearUpdateRanges(); at.addUpdateRange(0, live * 4); at.needsUpdate = true; }
    // pools creep outward
    if ((still = (still + 1) % 3) === 0) for (const [i, o] of pools) {
      if (o.to - o.s < 0.0004) continue;
      o.s += (o.to - o.s) * Math.min(1, dt * 3 * 1.6);
      set(i, _m.compose(o.p, o.q, _s.set(o.s * 1.12, 1, o.s * o.k)));
      decalR[i] = o.s * 0.8;
    }
  }
  return { emit, jet, drip, print, step, addDecal, pour, wall, smear, clear, clearDecals, decalP, decalR, MAXD, pools, root, get live() { return geo.instanceCount; } };
}
