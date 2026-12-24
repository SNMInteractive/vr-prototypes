// The flashlight in a hand, yours and the other players': Shady's model, its glass lit up, and the glare you see
// when it points at you. How bright the glass is and how big the glare gets come from the angle between the beam
// and the eye, worked out in the shaders, so each eye and every mirror gets its own and no code runs per frame.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const LENGTH = 0.145;   // m (17 cm before the hands got smaller)
// the torch in a fist (grip space: a rod held in the fist runs along its -z, out past the thumb and index finger)
export const TORCH_IN_FIST = new THREE.Vector3(0, 0, 0.01);
// The model's glass is a bumpy dish sunk ~1.7 cm into the octagonal head (axis at y 0.245, z 0, in model units). The lit
// glass is a thin bowl inside the model's frame, laid 0.004 units over the dish's highest bumps at each radius: a flat
// disc at the rim floated in front of it (Shady, Dec 13: "there is space"), and a bowl at the dish's average depth sat
// mostly under the bumps, so the lens looked dark with a few bright spots when you looked into it. [r, -x of the bumps]
const GLASS = [[0, 0.401], [0.02, 0.402], [0.04, 0.408], [0.06, 0.417], [0.08, 0.428], [0.10, 0.443], [0.12, 0.464], [0.14, 0.476], [0.158, 0.492]];
const AXIS_Y = 0.245;

// facing: 1 looking straight into the beam, 0 from the side or behind
const FACING = /* glsl */`
float torchFacing( vec3 at, vec3 beam ) { return clamp( dot( normalize( cameraPosition - at ), beam ), 0.0, 1.0 ); }`;

// the lit glass: a white-hot bulb in a warm reflector from the side, all of it white from the front
const glassMat = new THREE.ShaderMaterial({
  name: 'TorchGlass', side: THREE.DoubleSide, fog: true, uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
  vertexShader: /* glsl */`
#include <fog_pars_vertex>
${FACING}
varying float vR, vFace;
void main() {
	vR = length( vec2( position.y - ${AXIS_Y}, position.z ) ) / 0.158;
	vec4 w = modelMatrix * vec4( position, 1.0 );
	vFace = torchFacing( w.xyz, normalize( ( modelMatrix * vec4( -1.0, 0.0, 0.0, 0.0 ) ).xyz ) );
	vec4 mvPosition = viewMatrix * w;
	gl_Position = projectionMatrix * mvPosition;
	#include <fog_vertex>
}`,
  fragmentShader: /* glsl */`
#include <fog_pars_fragment>
varying float vR, vFace;
void main() {
	float bulb = 1.0 - smoothstep( 0.12, 0.42, vR );
	float ring = 0.5 + 0.5 * cos( vR * 26.0 );   // the reflector's rings
	vec3 c = mix( vec3( 1.0, 0.62, 0.24 ) * ( 0.5 + 0.22 * ring ), vec3( 1.0, 0.97, 0.88 ), bulb );
	c = mix( c, vec3( 1.0, 0.985, 0.94 ), smoothstep( 0.45, 0.9, vFace ) * ( 1.0 - 0.35 * smoothstep( 0.8, 1.0, vR ) ) );
	gl_FragColor = vec4( c, 1.0 );
	#include <colorspace_fragment>
	#include <fog_fragment>
}`,
});

// the glare: a quad turned to the eye, a little in front of the glass so the torch's rim doesn't cut it. It is
// about 12 cm in radius in your own hand and grows with distance, so a torch across the map still shines at you.
const glareMat = new THREE.ShaderMaterial({
  name: 'TorchGlare', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true, uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
  vertexShader: /* glsl */`
#include <fog_pars_vertex>
${FACING}
varying vec2 vU;
varying float vA;
void main() {
	vU = position.xy * 2.0;
	vec4 w = modelMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
	float f = torchFacing( w.xyz, normalize( ( modelMatrix * vec4( 0.0, 0.0, -1.0, 0.0 ) ).xyz ) );
	vA = 0.22 * smoothstep( 0.15, 0.8, f ) + 0.68 * smoothstep( 0.8, 0.985, f );
	vec4 mvPosition = viewMatrix * w;
	float d = length( mvPosition.xyz );
	float r = min( 0.09 + 0.07 * d, 0.8 ) * ( 0.55 + 0.45 * smoothstep( 0.5, 0.97, f ) );
	mvPosition.xyz *= 1.0 - min( 0.035, d * 0.3 ) / max( d, 0.001 );
	mvPosition.xy += position.xy * 2.0 * r;
	gl_Position = projectionMatrix * mvPosition;
	if ( vA < 0.004 ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );   // seen from behind: nothing to draw
	#include <fog_vertex>
}`,
  fragmentShader: /* glsl */`
#include <fog_pars_fragment>
varying vec2 vU;
varying float vA;
void main() {
	float r = length( vU );
	if ( r > 1.0 ) discard;
	float a = atan( vU.y, vU.x ), edge = ( 1.0 - r ) * ( 1.0 - r );
	float core = exp( -r * r * 22.0 ), halo = 0.5 * exp( -r * 2.6 );
	float rays = 0.3 * exp( -r * 3.6 ) * pow( 0.5 + 0.5 * cos( a * 6.0 + 0.6 ), 14.0 ) + 0.16 * exp( -r * 4.4 ) * pow( 0.5 + 0.5 * cos( a * 10.0 + 2.0 ), 10.0 );
	vec3 c = ( vec3( 1.0, 0.96, 0.86 ) * core + vec3( 1.0, 0.8, 0.52 ) * ( halo + rays ) * edge ) * vA;
	#ifdef USE_FOG
		c *= 1.0 - smoothstep( fogNear, fogFar, vFogDepth );   // (it adds light, so far off it fades out instead of taking the fog's colour)
	#endif
	gl_FragColor = vec4( c, 1.0 );
	#include <colorspace_fragment>
}`,
});
export const TORCH_MATS = [glassMat, glareMat];   // (built at load: index.html prewarmShaders)

const GLARE_GEO = new THREE.PlaneGeometry(1, 1);
function glare(at) {
  const m = new THREE.Mesh(GLARE_GEO, glareMat);
  m.position.copy(at);
  m.frustumCulled = false;   // (its size is only known in the shader)
  m.renderOrder = 5;
  return m;
}

// Shady's flashlight model (made with Tripo; tools/flashlight/shrink_flashlight.py): 1 unit long down its x axis,
// its glass at -x (the wide octagonal head), standing on y = 0. Turned so the beam goes down -z.
// (PR 36 had it the other way round: Shady saw the lens facing him.)
// -> { make(): a torch to put in a hand (all share one mesh and its materials), light: where its light sits }
let loading = null;
export function loadTorch() {
  return (loading ??= new GLTFLoader().loadAsync('assets/flashlight.glb').then((gltf) => {
    const m = gltf.scene;
    m.traverse((o) => { if (o.isMesh) { o.material.side = THREE.FrontSide; if (o.material.normalMap) o.material.normalScale.set(0.5, 0.5); } });
    const box = new THREE.Box3().setFromObject(m), c = box.getCenter(new THREE.Vector3());
    m.position.copy(c).negate();
    const geo = new THREE.LatheGeometry(GLASS.map(([r, x]) => new THREE.Vector2(r, x + 0.004)), 24);
    geo.rotateZ(Math.PI / 2);   // lathe axis +y -> model -x (the lens end)
    geo.translate(0, AXIS_Y, 0);
    m.add(new THREE.Mesh(geo, glassMat));
    const holder = new THREE.Group(), k = LENGTH / Math.max(0.01, box.max.x - box.min.x);
    holder.add(m);
    holder.scale.setScalar(k);
    holder.rotation.y = -Math.PI / 2;   // -x (the lens) to -z
    holder.position.z = -0.03;
    const light = new THREE.Vector3(0, (AXIS_Y - c.y) * k, holder.position.z + (-GLASS[0][1] - 0.006 - c.x) * k);   // the glass's centre
    const root = new THREE.Group();
    root.add(holder, glare(light));
    return { make: () => root.clone(), light };
  }));
}
