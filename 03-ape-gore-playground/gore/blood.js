// Blood in the air, on the floor and on the walls (Shady, Dec 22: "make the gore the absolute best").
//
// In the air: every drop is a flat card that always faces you, with a drop drawn on it that is as round, long or broken
// up as its speed makes it, so a spurt is strings and beads and mist instead of red marbles. Where it bursts out hard, a
// few torn sheets of blood open up for a moment before they come apart. All of them are one draw.
// On things: the shapes of assets/gore/blood.webp (tools/gore/make_blood.py), one draw for them all. A pool spreads
// along its own outline and grows as long as blood runs into it, runs creep down the walls, and it all dries slowly.
import * as THREE from 'three';

const MAXP = 3000, MAXD = 600;
const POOL = 0, SPLAT = 4, SMEAR = 6, SLANT = 8, RUN = 12;   // cells of the picture
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = THREE.MathUtils.clamp;
const POOL_MAX = 0.42;       // m, how far one pool can spread

// D: scene, hit(p, normal) -> how deep in a wall or floor (hit.last: which box), gravity(), low() reduced gore?,
// hand(p, size) -> true if it landed on your hand, walls() -> do the boxes of this map look like what they are
export function createBlood(D) {
  const root = new THREE.Group();
  root.name = 'blood';
  D.scene.add(root);
  // ---------- drops ----------
  const pPos = new Float32Array(MAXP * 3).fill(-100), pVel = new Float32Array(MAXP * 3), pLife = new Float32Array(MAXP), pSize = new Float32Array(MAXP);
  const pSheet = new Uint8Array(MAXP), pSpan = new Float32Array(MAXP);   // a sheet: 1 + its cell of the picture, how long it lasts
  let pNext = 0;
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
  const dropMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.07, metalness: 0, emissive: 0x0c0001, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide });
  dropMat.onBeforeCompile = (sh) => {
    sh.uniforms.bPic = { value: pic };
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
  if ( iVel.w >= 1.0 ) {
    transformed = iPos.xyz + ( dB * position.x + dA * position.y * ( 1.0 + min( dFast * 0.3, 1.1 ) ) ) * iPos.w;
    vDrop = vec3( position.xy, 1.0 );
  }
  vAlong = ( viewMatrix * vec4( dA, 0.0 ) ).xyz; vAcross = ( viewMatrix * vec4( dB, 0.0 ) ).xyz; vToEye = ( viewMatrix * vec4( dEye, 0.0 ) ).xyz;`);
    sh.vertexShader = sh.vertexShader.replace('varying vec3 vToEye;', 'varying vec3 vToEye; flat varying float vSeed;').replace('vec3 dEye =', 'vSeed = iVel.w;\n  vec3 dEye =');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vDrop; varying vec3 vAlong; varying vec3 vAcross; varying vec3 vToEye; flat varying float vSeed;
uniform sampler2D bPic;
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
  if ( vSeed >= 1.0 ) {   // a sheet: holes open in it and eat it up
    float bCell = floor( vSeed - 1.0 ), bAge = fract( vSeed );
    vec2 bC = ( vec2( mod( bCell, 4.0 ), 3.0 - floor( bCell / 4.0 ) ) + clamp( vDrop.yx * 0.5 + 0.5, 0.01, 0.99 ) ) / 4.0;
    const float bE = 1.5 / 1024.0;
    vec2 bT = ( vec2( 2.0 + step( 9.5, bCell ), 2.0 ) + clamp( vDrop.yx * vec2( 0.45, 0.33 ) + 0.5, 0.01, 0.99 ) ) / 4.0;   // (streaks: it tears lengthwise)
    float bTear = 0.55 + 0.45 * bAge;
    float bF = texture2D( bPic, bC ).r * mix( 1.0, texture2D( bPic, bT ).r * 1.2, bTear );
    bLean = vec2( texture2D( bPic, bC + vec2( 0.0, bE ) ).r * mix( 1.0, texture2D( bPic, bT + vec2( 0.0, bE ) ).r * 1.2, bTear ), texture2D( bPic, bC + vec2( bE, 0.0 ) ).r * mix( 1.0, texture2D( bPic, bT + vec2( bE, 0.0 ) ).r * 1.2, bTear ) ) - bF;
    bLean = - bLean * 11.0;
    float bLevel = mix( 0.2, 0.9, bAge );
    diffuseColor.a = clamp( ( bF - bLevel ) / max( fwidth( bF ), 0.002 ) + 0.5, 0.0, 1.0 );
    bThick = ( bF - bLevel ) * 1.3;
  } else {
    bR = bWide( vDrop.y, vDrop.z );
    bS = clamp( ( bR - bWide( vDrop.y + 0.12, vDrop.z ) ) / 0.12, -1.4, 1.4 );
    bX = vDrop.x / max( bR, 0.001 );
    diffuseColor.a = clamp( ( bR - abs( vDrop.x ) ) / max( fwidth( vDrop.x ), 0.0001 ) + 0.5, 0.0, 1.0 );
    bThick = sqrt( max( 0.0, 1.0 - bX * bX ) ) * bR;
  }
  diffuseColor.rgb = mix( vec3( 0.34, 0.006, 0.012 ), vec3( 0.1, 0.0, 0.004 ), smoothstep( 0.1, 0.75, bThick ) );`)
      .replace('#include <normal_fragment_begin>', `
  float faceDirection = 1.0;
  vec3 normal = normalize( vAcross * ( bX + bLean.x ) + vAlong * ( bS + bLean.y ) + vToEye * ( sqrt( max( 0.0, 1.0 - bX * bX ) ) + 0.12 ) );
  vec3 nonPerturbedNormal = normal;`);
  };
  dropMat.customProgramCacheKey = () => 'blood-drop';
  const drops = new THREE.Mesh(geo, dropMat);
  drops.frustumCulled = false;
  root.add(drops);

  const scale = () => (D.low() ? 0.45 : 1);
  function put(pos, x, y, z, size) {
    const i = pNext, k = i * 3; pNext = (pNext + 1) % MAXP;
    pPos[k] = pos.x; pPos[k + 1] = pos.y; pPos[k + 2] = pos.z;
    pVel[k] = x; pVel[k + 1] = y; pVel[k + 2] = z;
    pLife[i] = rnd(6, 10); pSize[i] = size; pSheet[i] = 0;
    return i;
  }
  function emit(pos, dir, count, speed, spread) {
    count = Math.max(1, Math.round(count * scale()));
    for (let n = 0; n < count; n++) {
      const sp = speed * rnd(0.4, 1.2), u = Math.random(), s = u < 0.66 ? rnd(0.001, 0.0021) : u < 0.95 ? rnd(0.002, 0.0036) : rnd(0.0034, 0.0052);
      put(pos, dir.x * sp + rnd(-0.5, 0.5) * spread, dir.y * sp + rnd(-0.5, 0.5) * spread, dir.z * sp + rnd(-0.5, 0.5) * spread, s);
    }
    // a hard burst: sheets of it, for a moment
    if (speed > 1.1 && count >= 10) for (let n = Math.min(7, Math.ceil(count * 0.09)); n > 0; n--) {
      const sp = speed * rnd(0.25, 0.75), i = put(pos, dir.x * sp + rnd(-0.5, 0.5) * spread, dir.y * sp + rnd(-0.5, 0.5) * spread, dir.z * sp + rnd(-0.5, 0.5) * spread, rnd(0.011, 0.026) * Math.min(1.4, 0.65 + count / 70));
      pSheet[i] = 1 + (Math.random() < 0.6 ? SLANT + (Math.random() * 4 | 0) : SPLAT + (Math.random() * 2 | 0)); pSpan[i] = pLife[i] = rnd(0.1, 0.22);
    }
    // a hard hit tears some of it into mist
    if (speed > 1.9 && count >= 12) for (let n = Math.min(60, count) * 0.6 | 0; n > 0; n--) {
      const sp = speed * rnd(0.6, 1.7), w = spread * 1.7 + 0.5;
      put(pos, dir.x * sp + rnd(-0.5, 0.5) * w, dir.y * sp + rnd(-0.5, 0.5) * w, dir.z * sp + rnd(-0.5, 0.5) * w, rnd(0.0005, 0.001));
    }
  }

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
  vec2 bC = ( vec2( mod( vBd.x, 4.0 ), 3.0 - floor( vBd.x / 4.0 ) ) + vBuv ) / 4.0;
  float bF = texture2D( bPic, bC ).r;
  float bAge = bTime - vBd.y, bG = clamp( bAge / max( vBd.z, 0.01 ), 0.0, 1.0 );
  bG = 1.0 - ( 1.0 - bG ) * ( 1.0 - bG );
  float bLevel = mix( 0.96, 0.3, bG ), bW = max( fwidth( bF ), 0.006 );
  float bA = smoothstep( bLevel - bW, bLevel + bW, bF );
  if ( bA < 0.01 ) discard;
  float bH = clamp( ( bF - bLevel ) / 0.7, 0.0, 1.0 ) * vBd.w;                 // how thick it lies
  const float bE = 1.6 / 1024.0;
  vec2 bDf = vec2( texture2D( bPic, bC + vec2( bE, 0.0 ) ).r, texture2D( bPic, bC + vec2( 0.0, bE ) ).r ) - bF;
  vec2 bSlope = bDf / bE / 8.0 * exp( - bH * 9.0 ) * 9.0 * 0.0013 / max( vBsize, vec2( 0.01 ) );   // round at the edge, flat in the middle
  float bDry = smoothstep( 15.0, 90.0, bAge ) * ( 1.0 - 0.75 * smoothstep( 0.1, 0.5, bH ) );
  diffuseColor.rgb = mix( vec3( 0.1, 0.0015, 0.004 ), vec3( 0.03, 0.0, 0.002 ), smoothstep( 0.0, 0.3, bH ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.055, 0.007, 0.005 ), bDry * 0.8 );
  diffuseColor.a = bA * mix( 0.86, 0.985, smoothstep( 0.0, 0.12, bH ) );`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( 0.1, 0.6, bDry );')
      .replace('#include <normal_fragment_maps>', 'normal = normalize( normal - ( vBx * bSlope.x - vBz * bSlope.y ) * ( 1.0 - bDry * 0.7 ) );');
  };
  const lit = decalMat.onBeforeCompile;   // (the room mirrored in it, but as red as it is)
  decalMat.onBeforeCompile = (sh) => { lit(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n  reflectedLight.indirectSpecular *= vec3( 0.5, 0.13, 0.12 ) * ( 0.35 + 0.65 * smoothstep( 0.0, 0.25, bH ) );'); };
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
  // blood runs into a pool that is there already, or starts one
  function pour(x, y, z, amount, clear = 1) {
    for (const [i, o] of pools) {
      if (Math.abs(o.p.y - y) > 0.03) continue;
      const d = Math.hypot(o.p.x - x, o.p.z - z);
      if (d > o.s * 0.85 + 0.035) continue;
      if (o.to < Math.min(o.max, POOL_MAX * scale())) o.to += amount * 0.011 / (0.12 + o.to * 9);
      return i;
    }
    if (Math.random() > 0.3) { const r = rnd(0.008, 0.026) * scale(); if (r < clear) addDecal(x, y, z, r); return -1; }
    const s = rnd(0.05, 0.1) * scale(), i = addDecal(x, y, z, s, { grow: rnd(1.2, 2.6) });
    pools.set(i, { p: new THREE.Vector3(x, y + lift(), z), q: new THREE.Quaternion().setFromAxisAngle(UP, Math.random() * 6.28), s, to: s, max: clear, k: rnd(0.85, 1.15) });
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
  // a bleeding body dragged over the floor
  function smear(x, y, z, dx, dz, wide) {
    lay(SMEAR + (Math.random() * 2 | 0), x, y, z, wide * rnd(1.1, 1.5), wide * rnd(0.7, 1), Math.atan2(-dz, dx), 0.05, 0.8);
  }
  function clearDecals() { used = next = 0; decals.count = 0; decalR.fill(0); pools.clear(); }
  function clear() { pLife.fill(0); pPos.fill(-100); geo.instanceCount = 0; clearDecals(); }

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
    if (_n.y > 0.5) {
      if (s < 0.001) { if (roll < 0.12 && edge > 0.01) addDecal(_b.x, _b.y, _b.z, rnd(0.004, 0.009)); return; }
      if (roll < 0.3) { if (edge > 0.05) pour(_b.x, _b.y, _b.z, (s / 0.002) ** 2, edge); return; }
      if (roll > 0.62) return;
      const r = s * rnd(2.6, 5.5);
      if (edge < r) return;
      if (hs > 1.1) lay(SLANT + (Math.random() * 4 | 0), _b.x, _b.y, _b.z, Math.min(r * (1.6 + hs * 0.5), edge) * gs, r * 1.5 * gs, Math.atan2(-pVel[k + 2], pVel[k]), 0.05, 0.6);
      else lay(SPLAT + (Math.random() * 2 | 0), _b.x, _b.y, _b.z, r * 1.9 * gs, r * 1.9 * gs, Math.random() * 6.28, 0.05, 0.6);
    } else if (Math.abs(_n.y) < 0.5 && D.walls() && s > 0.0009 && roll < 0.5) {
      const run = s > 0.0026 && roll < 0.2, size = (run ? rnd(0.1, 0.24) : s * rnd(4, 9)) * gs;
      if (edge > size * (run ? 0.45 : 1) && _b.y > (run ? size * 1.4 : 0.02)) wall(_b, _n, size, run, _v.set(pVel[k], pVel[k + 1], pVel[k + 2]));
    }
  }
  let still = 0;
  function step(dt) {
    time.value += dt;
    const g = D.gravity() * dt, low = D.low() ? 0.8 : 1;
    let live = 0;
    for (let i = 0; i < MAXP; i++) {
      if (pLife[i] <= 0) continue;
      const k = i * 3, sheet = pSheet[i], drag = Math.max(0, 1 - (sheet ? 3 : 0.12 + 0.0011 / pSize[i]) * dt);   // small ones are held up by the air
      pVel[k] *= drag; pVel[k + 1] = pVel[k + 1] * drag - g; pVel[k + 2] *= drag;
      pPos[k] += pVel[k] * dt; pPos[k + 1] += pVel[k + 1] * dt; pPos[k + 2] += pVel[k + 2] * dt;
      pLife[i] -= dt;
      _b.set(pPos[k], pPos[k + 1], pPos[k + 2]);
      let gone = pLife[i] <= 0 || (!sheet && D.hand(_b, pSize[i]));
      if (!gone && !sheet) { const depth = D.hit(_b, _n); if (depth) { land(i, depth); gone = true; } }
      if (gone) { pLife[i] = 0; pPos[k + 1] = -100; continue; }
      const o = live * 4, age = sheet ? 1 - pLife[i] / pSpan[i] : 0;
      iPos.array[o] = pPos[k]; iPos.array[o + 1] = pPos[k + 1]; iPos.array[o + 2] = pPos[k + 2]; iPos.array[o + 3] = pSize[i] * low * (sheet ? 0.45 + 0.75 * Math.sqrt(age) : 1);
      iVel.array[o] = pVel[k]; iVel.array[o + 1] = pVel[k + 1]; iVel.array[o + 2] = pVel[k + 2]; iVel.array[o + 3] = sheet ? sheet + Math.min(0.99, age) : (i * 0.618034) % 1;
      live++;
    }
    geo.instanceCount = live;
    drops.visible = live > 0;
    if (live) for (const at of [iPos, iVel]) { at.clearUpdateRanges(); at.addUpdateRange(0, live * 4); at.needsUpdate = true; }
    // pools creep outward
    if ((still = (still + 1) % 3) === 0) for (const [i, o] of pools) {
      if (o.to - o.s < 0.0004) continue;
      o.s += (o.to - o.s) * Math.min(1, dt * 3 * 1.6);
      set(i, _m.compose(o.p, o.q, _s.set(o.s * 1.12, 1, o.s * o.k)));
      decalR[i] = o.s * 0.8;
    }
  }
  return { emit, step, addDecal, pour, wall, smear, clear, clearDecals, decalP, decalR, MAXD, pools, root, get live() { return geo.instanceCount; } };
}
