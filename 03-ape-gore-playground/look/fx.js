// Things that move in the maps' air, done in the shader so a frame costs one draw each: fire (flames, glow,
// embers) with dust floating by, the pit's evening sky, and the light hanging under the Meatworks' lamps.
import * as THREE from 'three';
import { NOISE } from './textures.js';
import { FX } from './surface.js';

const noise = { value: NOISE.texture };

// What fires and dust are drawn with: quads, each a place + size (aAt) and what it is (aKind.x: 0 a flame, 1 a round
// glow, 2 an ember, 3 dust, 4 a glow lying on the ground; then three random numbers). Also used by weapons/fire.js.
const flameUniforms = (dust) => ({ t: { value: 0 }, lit: { value: 1 }, eye: { value: new THREE.Vector3() }, aNoise: noise, dustC: { value: new THREE.Color(dust?.color ?? 0) }, dustB: { value: new THREE.Vector3(...(dust?.box ?? [1, 1, 1])) } });
export function flameMaterial(dust = null) {
  return new THREE.ShaderMaterial({
    uniforms: flameUniforms(dust), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: /* glsl */`
attribute vec4 aAt, aKind;
uniform float t;
uniform vec3 eye, dustB;
varying vec2 vU;
varying vec4 vK;
varying float vA;
void main() {
	vU = uv; vK = aKind; vA = 1.0;
	vec3 p = aAt.xyz;
	vec2 c = position.xy * aAt.w;
	if ( aKind.x < 0.5 ) {
		c = vec2( position.x * aAt.w, ( position.y + 0.5 ) * aAt.w * 1.75 * ( 0.9 + 0.12 * sin( t * 5.0 + aKind.y * 40.0 ) ) );
	} else if ( aKind.x < 1.5 ) {
		vA = 0.86 + 0.09 * sin( t * 7.0 + aKind.y * 30.0 ) + 0.05 * sin( t * 17.0 + aKind.z * 30.0 );
	} else if ( aKind.x < 2.5 ) {   // an ember: up, swaying, dying
		float k = fract( t * ( 0.22 + 0.25 * aKind.y ) + aKind.z );
		p += vec3( ( aKind.w - 0.5 ) * aAt.w * 0.9 + sin( k * 9.0 + aKind.y * 20.0 ) * 0.13 * k, k * ( 1.0 + 1.4 * aKind.w ) * ( 0.7 + aAt.w ), ( aKind.y - 0.5 ) * aAt.w * 0.9 + cos( k * 8.0 + aKind.z * 20.0 ) * 0.13 * k );
		c = position.xy * 0.02 * ( 1.0 - 0.6 * k );
		vA = ( 1.0 - k ) * smoothstep( 0.0, 0.08, k );
	} else if ( aKind.x > 4.5 ) {   // 5: a rolling ball of fire (aKind: seed, 0 new .. 1 gone, turn), 6: the glow of a big one
		vA = 1.0;
	} else if ( aKind.x > 3.5 ) {
		vA = 0.8 + 0.12 * sin( t * 6.0 + aKind.y * 30.0 ) + 0.08 * sin( t * 15.0 + aKind.z * 30.0 );
	} else {
		vec3 d = aKind.yzw * dustB + vec3( t * 0.09, - t * 0.025, t * 0.05 ) + 0.2 * sin( t * 0.4 + aKind.zwy * 20.0 );
		p = eye + mod( d - eye, dustB ) - 0.5 * dustB;
		float far = length( ( p - eye ) / dustB ) * 2.0;
		vA = ( 1.0 - smoothstep( 0.6, 1.0, far ) ) * smoothstep( 0.06, 0.16, far );
	}
	vec4 mv = viewMatrix * vec4( p, 1.0 );
	if ( aKind.x < 0.5 ) {   // flames stand upright and turn to you
		vec3 to = cameraPosition - p;
		vec3 side = normalize( vec3( to.z, 0.0, - to.x ) + vec3( 1e-4, 0.0, 0.0 ) );
		mv = viewMatrix * vec4( p + side * c.x + vec3( 0.0, c.y, 0.0 ), 1.0 );
	} else if ( aKind.x > 3.5 && aKind.x < 4.5 ) mv = viewMatrix * vec4( p + vec3( c.x, 0.0, c.y ), 1.0 );
	else mv.xy += c;
	if ( aKind.x > 4.5 ) mv.xyz *= 1.0 - min( 0.6, 0.5 * aAt.w / max( 0.1, length( mv.xyz ) ) );   // (drawn nearer, the same size to the eye: the floor doesn't cut it off)
	gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: /* glsl */`
uniform float t, lit;   // lit: how far the fires burn (0: blown out)
uniform sampler2D aNoise;
uniform vec3 dustC;
varying vec2 vU;
varying vec4 vK;
varying float vA;
void main() {
	vec2 q = vU - 0.5;
	vec3 col;
	if ( vK.x < 0.5 ) {
		float y = vU.y, sp = 0.85 + 0.3 * vK.z;
		float n = texture2D( aNoise, vec2( vU.x * 0.16 + vK.y, y * 0.13 - t * 0.24 * sp ) ).r;
		float m = texture2D( aNoise, vec2( vU.x * 0.3 + vK.w, y * 0.2 - t * 0.5 * sp ) ).g;
		float x = q.x + ( n - 0.5 ) * 0.62 * y;
		float w = 0.36 * sqrt( smoothstep( 0.0, 0.14, y ) ) * pow( 1.0 - y, 0.75 );
		float f = smoothstep( 0.0, 1.0, ( w - abs( x ) ) / max( w, 0.02 ) + ( m - 0.62 ) * 1.5 * y ) * step( 0.001, w );
		f *= smoothstep( 1.0, 0.72, y );
		float heat = clamp( f * ( 1.45 - y * 0.95 ), 0.0, 1.0 );
		col = ( vec3( 1.0, 0.16, 0.02 ) * smoothstep( 0.0, 0.4, heat ) + vec3( 0.35, 0.36, 0.03 ) * smoothstep( 0.25, 0.75, heat ) + vec3( 0.0, 0.2, 0.32 ) * smoothstep( 0.7, 1.0, heat ) ) * 0.72;
	} else if ( vK.x > 4.5 && vK.x < 5.5 ) {
		float s = sin( vK.w * 6.28 ), c = cos( vK.w * 6.28 ), age = vK.z;
		vec2 u = mat2( c, s, - s, c ) * q;
		float n = texture2D( aNoise, u * 0.42 + vK.y + vec2( 0.0, t * 0.11 ) ).r, m = texture2D( aNoise, u * 0.95 + vK.wy - vec2( t * 0.17, 0.0 ) ).g;
		float d = 1.0 - 2.0 * length( q ) + ( n - 0.5 ) * 0.75 + ( m - 0.5 ) * 0.45;
		float f = smoothstep( 0.02 + 0.45 * age, 0.55 + 0.5 * age, d ) * smoothstep( 0.5, 0.36, length( q ) ), heat = clamp( f * ( 1.25 - 0.95 * age ), 0.0, 1.0 );
		col = ( vec3( 0.9, 0.13, 0.015 ) * smoothstep( 0.0, 0.45, heat ) + vec3( 0.3, 0.3, 0.02 ) * smoothstep( 0.3, 0.8, heat ) + vec3( 0.0, 0.16, 0.2 ) * smoothstep( 0.75, 1.0, heat ) ) * 0.25 * ( 1.0 - 0.4 * age );
	} else if ( vK.x < 1.5 || vK.x > 3.5 ) {
		float d = max( 0.0, 1.0 - 2.0 * length( q ) );
		col = vec3( 1.0, 0.36, 0.09 ) * d * d * d * 0.42 * vA;
	} else {
		float d = smoothstep( 0.5, 0.1, length( q ) );
		col = ( vK.x < 2.5 ? vec3( 1.0, 0.5, 0.14 ) : dustC ) * d * vA;
	}
	if ( vK.x < 2.5 ) col *= lit;
	gl_FragColor = vec4( col, 1.0 );
	#include <colorspace_fragment>
}`,
  });
}

// fires: [{ x, y, z, s, candle }] (s: width of the fire in metres; candle: one small flame, no embers); dust: { n, color, box } motes that stay round your eyes
export function createAir(parent, fires, dust = null) {
  const at = [], kind = [];   // a quad each: place + size, and [what, seed, seed, seed]
  let sd = 1;
  const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  for (const f of fires) {
    if (f.candle) { at.push([f.x, f.y - 0.01, f.z, f.s]); kind.push([0, r(), r(), r()]); continue; }
    at.push([f.x, f.y + f.s * 0.5, f.z, f.s * 4.6]); kind.push([1, r(), r(), r()]);
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + r(); at.push([f.x + Math.cos(a) * f.s * 0.17, f.y - 0.03, f.z + Math.sin(a) * f.s * 0.17, f.s * (0.85 + r() * 0.35)]); kind.push([0, r(), r(), r()]); }
    for (let i = 0; i < 7; i++) { at.push([f.x, f.y + 0.1, f.z, f.s]); kind.push([2, r(), r(), r()]); }
  }
  for (let i = 0; i < (dust?.n ?? 0); i++) { at.push([0, 0, 0, 0.006 + r() * 0.009]); kind.push([3, r(), r(), r()]); }
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
  g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv;
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at.flat()), 4));
  g.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(kind.flat()), 4));
  g.instanceCount = at.length;
  const mat = flameMaterial(dust), U = mat.uniforms;
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false; m.renderOrder = 5; m.userData.noShadow = true;
  parent.add(m);
  const step = (dt, eye) => { U.t.value += dt; if (eye) U.eye.value.copy(eye); g.instanceCount = FX.value > 0 ? at.length : at.length - (dust?.n ?? 0); };
  step.lit = U.lit;
  return step;
}

// the evening over the pit: a low sun behind torn clouds that drift, far ridges and ruins against the glow
export function createSky(parent, sun) {
  const U = { t: { value: 0 }, sun: { value: new THREE.Vector3(...sun).normalize() }, aNoise: noise };
  const m = new THREE.Mesh(new THREE.SphereGeometry(36, 32, 16), new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD;\nvoid main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); gl_Position.z = gl_Position.w * 0.99999; }',
    fragmentShader: /* glsl */`
uniform float t;
uniform vec3 sun;
uniform sampler2D aNoise;
varying vec3 vD;
void main() {
	vec3 d = normalize( vD );
	float up = d.y, s = max( 0.0, dot( d, sun ) );
	vec3 col = mix( vec3( 0.78, 0.27, 0.09 ), vec3( 0.36, 0.085, 0.09 ), smoothstep( 0.0, 0.32, up ) );
	col = mix( col, vec3( 0.045, 0.022, 0.07 ), smoothstep( 0.22, 0.85, up ) );
	col += vec3( 1.0, 0.42, 0.12 ) * ( 0.5 * pow( s, 7.0 ) + 0.5 * pow( s, 60.0 ) );
	// clouds on a flat ceiling high up: two layers sliding past each other, lit from the sun's side
	vec2 c = d.xz / ( max( up, 0.0 ) + 0.22 ), w1 = vec2( t * 0.0011, t * 0.0004 );
	vec4 a = texture2D( aNoise, c * 0.075 + w1 ), b = texture2D( aNoise, c * 0.21 + w1 * 2.0 + 0.3 );
	float e = texture2D( aNoise, ( c + normalize( sun.xz ) * 0.35 ) * 0.075 + w1 ).r;
	float body = a.r * 0.62 + b.r * 0.3 + b.g * 0.12;
	float den = smoothstep( 0.46, 0.66, body ) * smoothstep( 0.02, 0.16, up );
	float lit = clamp( 0.4 + ( a.r - e ) * 2.6 + ( 0.62 - body ) * 1.6, 0.0, 1.0 );
	vec3 cloud = mix( vec3( 0.085, 0.024, 0.05 ), vec3( 0.95, 0.32, 0.12 ), lit * ( 0.3 + 0.7 * pow( s, 2.0 ) ) );
	float disc = smoothstep( 0.9968, 0.9977, s );
	col = mix( col + disc * vec3( 1.6, 1.1, 0.6 ), cloud + pow( s, 24.0 ) * vec3( 0.5, 0.2, 0.05 ), den * 0.88 );
	// two ridges, the near one with broken walls and stumps of towers on it
	vec2 az = normalize( d.xz );
	float far = 0.045 + 0.10 * texture2D( aNoise, az * 0.21 + 0.3 ).r, near = 0.03 + 0.07 * texture2D( aNoise, az * 0.33 + 0.7 ).r;
	float k = atan( d.z, d.x ) * 9.0, id = floor( k ), h = fract( sin( id * 91.7 ) * 437.5 ), u = fract( k );
	float broken = texture2D( aNoise, vec2( floor( k * 24.0 ) / 24.0 * 0.37, 0.5 ) ).g;
	near += step( 0.45, h ) * step( 0.2, u ) * step( u, 0.45 + 0.35 * h ) * ( 0.012 + 0.03 * broken + step( u, 0.32 ) * 0.028 * fract( h * 13.0 ) );
	col = mix( col, vec3( 0.42, 0.13, 0.07 ) + 0.3 * pow( s, 6.0 ), smoothstep( far + 0.003, far - 0.003, up ) );
	col = mix( col, vec3( 0.17, 0.055, 0.045 ) + 0.12 * pow( s, 6.0 ), smoothstep( near + 0.002, near - 0.002, up ) );
	gl_FragColor = vec4( col, 1.0 );
	#include <colorspace_fragment>
}`,
  }));
  m.renderOrder = 3; m.frustumCulled = false;   // last, and behind everything: only the pixels nothing covers m.userData.noShadow = true;
  parent.add(m);
  return (dt, eye) => { U.t.value += dt; if (eye) m.position.copy(eye); };
}

// the night over Bonegrin's woods: black at the edge (where the fog ends), torn clouds round a cold moon, stars
export function createNight(parent, moon, edge) {
  const U = { t: { value: 0 }, moon: { value: new THREE.Vector3(...moon).normalize() }, edge: { value: new THREE.Color(edge) }, aNoise: noise };
  const m = new THREE.Mesh(new THREE.SphereGeometry(36, 32, 16), new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD;\nvoid main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); gl_Position.z = gl_Position.w * 0.99999; }',
    fragmentShader: /* glsl */`
uniform float t;
uniform vec3 moon, edge;
uniform sampler2D aNoise;
varying vec3 vD;
void main() {
	vec3 d = normalize( vD );
	float up = max( d.y, 0.0 ), s = max( 0.0, dot( d, moon ) );
	vec2 c = d.xz / ( up + 0.25 ), w = vec2( t * 0.002, t * 0.0008 );
	float a = texture2D( aNoise, c * 0.08 + w ).r, b = texture2D( aNoise, c * 0.23 + w * 2.0 ).r;
	float den = smoothstep( 0.4, 0.66, a * 0.68 + b * 0.36 );
	vec3 sky = vec3( 0.006, 0.009, 0.018 ) + vec3( 0.05, 0.065, 0.10 ) * pow( s, 10.0 );
	vec2 g = c * 14.0, id = floor( g );   // stars: one tiny dot in some squares of a grid
	vec2 h = fract( sin( vec2( dot( id, vec2( 127.1, 311.7 ) ), dot( id, vec2( 269.5, 183.3 ) ) ) ) * 43758.5 );
	sky += vec3( 0.6, 0.66, 0.8 ) * step( 0.72, h.x ) * smoothstep( 0.075, 0.0, length( fract( g ) - 0.2 - 0.6 * h ) ) * ( 0.25 + 0.75 * h.y );
	vec2 q = vec2( dot( d, normalize( cross( moon, vec3( 0.0, 1.0, 0.0 ) ) ) ), d.y - moon.y );
	sky += smoothstep( 0.9975, 0.9981, s ) * vec3( 0.75, 0.8, 0.86 ) * ( 0.62 + 0.55 * texture2D( aNoise, q * 1.6 ).r );
	vec3 cloud = vec3( 0.010, 0.013, 0.022 ) + vec3( 0.20, 0.24, 0.32 ) * pow( s, 9.0 ) * ( 0.4 + 0.9 * ( 1.0 - a ) );
	vec3 col = mix( sky, cloud, den * 0.9 );
	gl_FragColor = vec4( mix( edge, col, smoothstep( 0.10, 0.42, d.y ) ), 1.0 );
	#include <colorspace_fragment>
}`,
  }));
  m.renderOrder = 3; m.frustumCulled = false; m.userData.noShadow = true;
  parent.add(m);
  return (dt, eye) => { U.t.value += dt; if (eye) m.position.copy(eye); };
}

// the haze lit under a lamp: a soft hanging cone each. lamps: [{ x, y, z, w, d, h, color }] (w, d: the tube's size)
export function createBeams(parent, lamps) {
  const pos = [], nrm = [], uv = [], col = [], idx = [], N = 36, c = new THREE.Color();
  for (const l of lamps) {
    const o = pos.length / 3;
    c.set(l.color);
    for (let j = 0; j < 2; j++) for (let i = 0; i <= N; i++) {
      const a = i / N * Math.PI * 2, k = j ? 1.25 : 0;
      pos.push(l.x + Math.cos(a) * (l.w / 2 + k), l.y - j * l.h, l.z + Math.sin(a) * (l.d / 2 + k)); nrm.push(Math.cos(a), 0, Math.sin(a)); uv.push(i / N, j); col.push(c.r, c.g, c.b);
    }
    for (let i = 0; i < N; i++) { const a = o + i, b = a + N + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const U = { t: { value: 0 }, on: { value: 1 }, aNoise: noise };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: U, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, fog: false,
    vertexShader: 'varying vec3 vW, vN, vC;\nvarying vec2 vU;\nvoid main() { vU = uv; vN = normal; vC = color; vW = ( modelMatrix * vec4( position, 1.0 ) ).xyz; gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); }',
    fragmentShader: /* glsl */`
uniform float t, on;
uniform sampler2D aNoise;
varying vec3 vW, vN, vC;
varying vec2 vU;
void main() {
	vec3 e = cameraPosition - vW;
	float f = abs( dot( normalize( e.xz ), normalize( vN.xz ) ) ), k = 1.0 - vU.y;
	float n = texture2D( aNoise, vec2( vW.x + vW.z, vW.y ) * 0.09 + vec2( t * 0.012, t * 0.006 ) ).r;
	float near = smoothstep( 0.4, 2.2, length( e ) );   // (never a wall of light in your face)
	gl_FragColor = vec4( vC * f * f * k * k * ( 0.35 + n ) * 0.17 * near * on, 1.0 );
	#include <colorspace_fragment>
}`,
  }));
  m.renderOrder = 4; m.userData.noShadow = true;
  parent.add(m);
  return { step: (dt) => { U.t.value += dt; m.visible = FX.value > 0; }, set on(v) { U.on.value = v; } };
}
