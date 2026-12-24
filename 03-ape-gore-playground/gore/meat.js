// What the inside of a body looks like (Shady, Dec 22: "do everything you can to enhance the gore improve quality
// textures models whatever it takes just make the gore the absolute best").
//
// One material for all of it: muscle cut across or along the grain, fat, bone, marrow, gut. Which of the drawings in
// assets/gore/meat.webp a corner shows is in its attribute `gk`, so a cut face with its skin, fat, muscle and bone is one
// draw together with every other cut face, gib and bone end in the room (gore/batch.js). tools/gore/make_textures.py
// draws them (colour + height, and which way the surface leans).
//
//   gk.x  the drawing: MEAT.across, along, fat, bone, marrow, gut
//   gk.y  how near the skin's edge, only on `across`: 14 at the edge, 0 from 14 mm in. The shader lays the skin, the
//         fat under it and the white sheath of the muscle there, per pixel
//   gk.z  how dark: 0 in the open, 1 deep in a hole where no light gets
//   gk.w  how clean: 1 as it was cut, 0 covered in blood
// A shape without `gk` is plain muscle (a corner without it reads 0, 0, 0, 1).
//
// The organs are painted one by one instead (tools/blender/detail_organs.py): gk.x MEAT.organ and a uv of their own
// picture, assets/gore/organs.webp. Where a blade goes through one, what shows is CUT.*: gk.y again says how near the edge.
import * as THREE from 'three';

export const MEAT = { across: 0, along: 1, fat: 2, bone: 3, marrow: 4, gut: 5, organ: 6 };
export const CUT = { solid: 7, lung: 8, brain: 9, tube: 10, bone: 11, gristle: 12 };
// what is inside an organ, by the name of its material in ape-organs.glb
export const insideOf = (tissue = '') => (/heart/i.test(tissue) ? MEAT.across : /brain/i.test(tissue) ? CUT.brain : /lung/i.test(tissue) ? CUT.lung : /bone/i.test(tissue) ? CUT.bone
  : /cartilage/i.test(tissue) ? CUT.gristle : /gut|intestine|colon|stomach|bladder|gall|trachea/i.test(tissue) ? CUT.tube : CUT.solid);
// how much each organ shines, added to MEAT.organ (-0.4 .. 0.4): the liver like wet glass, the lungs dull and spongy
const GLOSS = [[/liver|spleen|gall/i, 0.34], [/kidney|bladder/i, 0.22], [/lung/i, -0.32], [/stomach|pancreas/i, 0.02], [/intestine|colon|gut/i, 0.12], [/brain|cerebell/i, -0.12]];
export const organTile = (tissue = '') => MEAT.organ + (GLOSS.find(([k]) => k.test(tissue))?.[1] ?? 0);
export const EDGE = 14;          // mm, see gk.y
const TILE = 1 / 0.16;           // the drawings are 16 cm wide; shapes give their uv in metres
const SIZE = 768, LAYERS = 6;

// painted slices of an organ: slices[CUT.brain](x, z) -> uv, x out from the middle line (0..1), z from back to front (-1..1)
export const slices = {};
const U = { goreMap: { value: null }, goreNor: { value: null }, organMap: { value: null }, organNor: { value: null }, goreLow: { value: 0 } };
function layers(data, w, h, format, srgb) {
  const t = new THREE.DataArrayTexture(data, w, h, LAYERS);
  t.format = format; t.type = THREE.UnsignedByteType;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
{ // plain colours until the pictures are there
  const plain = [[120, 14, 18], [120, 18, 18], [214, 178, 110], [214, 200, 166], [150, 80, 66], [206, 120, 110]];
  U.goreMap.value = layers(new Uint8Array(plain.flatMap((c) => [...c, 128])), 1, 1, THREE.RGBAFormat, true);
  U.goreNor.value = layers(new Uint8Array(LAYERS * 2).fill(128), 1, 1, THREE.RGFormat, false);
  for (const [k, c, s] of [['organMap', [150, 70, 64, 255], THREE.SRGBColorSpace], ['organNor', [128, 128, 255, 255], THREE.NoColorSpace]]) {
    const t = U[k].value = new THREE.DataTexture(new Uint8Array(c), 1, 1); t.colorSpace = s; t.needsUpdate = true;
  }
}
const picture = (url) => fetch(new URL(url, import.meta.url)).then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); })
  .then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
// the painted organs
export async function loadOrgans(renderer) {
  for (const [k, url, s] of [['organMap', '../assets/gore/organs.webp', THREE.SRGBColorSpace], ['organNor', '../assets/gore/organs-n.webp', THREE.NoColorSpace]]) {
    const t = new THREE.Texture(await picture(url)), old = U[k].value;
    t.flipY = false; t.colorSpace = s; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
    renderer?.initTexture(t);
    U[k].value = t; old.dispose();
    t.image.close?.();   // (on the graphics chip now)
  }
}
// a drawing at a time, so the phone chip in a headset never holds the whole strip twice
export async function loadMeat(renderer) {
  const [col, nor] = await Promise.all([picture('../assets/gore/meat.webp'), picture('../assets/gore/meat-n.webp')]);
  const c = document.createElement('canvas'); c.width = c.height = SIZE;
  const g = c.getContext('2d', { willReadFrequently: true }), cut = (img, x, y) => { g.drawImage(img, x, y, SIZE, SIZE, 0, 0, SIZE, SIZE); return g.getImageData(0, 0, SIZE, SIZE).data; };
  const n = SIZE * SIZE, A = new Uint8Array(n * 4 * LAYERS), B = new Uint8Array(n * 2 * LAYERS);
  for (let l = 0; l < LAYERS; l++) {
    const y = l * SIZE;
    A.set(cut(col, 0, y), l * n * 4);
    const nx = cut(nor, 0, y), ny = cut(nor, SIZE, y), h = cut(nor, SIZE * 2, y);
    for (let i = 0, a = l * n * 4, b = l * n * 2; i < n; i++, a += 4, b += 2) { A[a + 3] = h[i * 4]; B[b] = nx[i * 4]; B[b + 1] = ny[i * 4]; }
    await new Promise((r) => setTimeout(r));
  }
  col.close(); nor.close();
  const old = [U.goreMap.value, U.goreNor.value];
  U.goreMap.value = layers(A, SIZE, SIZE, THREE.RGBAFormat, true);
  U.goreNor.value = layers(B, SIZE, SIZE, THREE.RGFormat, false);
  for (const t of [U.goreMap.value, U.goreNor.value]) { t.anisotropy = 4; renderer?.initTexture(t); }
  for (const t of old) t.dispose();
}
export function reduceGore(on) { U.goreLow.value = on ? 1 : 0; }

const VERT = `
attribute vec4 gk;
varying vec2 vGuv;
varying vec3 vGk;
flat varying float vGt;`;
const FRAG = `
uniform mediump sampler2DArray goreMap;
uniform mediump sampler2DArray goreNor;
uniform mediump sampler2D organMap;
uniform mediump sampler2D organNor;
uniform float goreLow;
varying vec2 vGuv;
varying vec3 vGk;
flat varying float vGt;
vec3 gFilmN;                 // the film of blood over it lies smoother than the meat
float gFilm, gHeight, gFar;  // how wet, how high, how far away (0 near .. 1: no small detail left)
vec3 gSss;
float gBand( float x, float a, float b, float w ) { return smoothstep( a - w, a + w, x ) * ( 1.0 - smoothstep( b - w, b + w, x ) ); }`;
// the colour, wetness and lie of the meat at this point
const COLOUR = `
  vec2 gDx = dFdx( vGuv ), gDy = dFdy( vGuv );
  float gT = goreLow > 0.5 && ( vGt < 5.5 || vGt > 6.5 ) ? min( vGt, 1.0 ) : vGt;
  bool gOrgan = gT > 5.5 && gT < 6.5;
  float gLayer = gT < 5.5 ? gT : gOrgan ? 5.0 : gT > 10.5 && gT < 11.5 ? 3.0 : gT > 9.5 && gT < 10.5 ? 5.0 : 4.0;   // (inside an organ: the spongy one, mostly)
  float gZoom = gOrgan ? 9.0 : gT > 6.5 ? 1.6 : 1.0;
  vec4 gC = textureGrad( goreMap, vec3( vGuv * gZoom, gLayer ), gDx * gZoom, gDy * gZoom );
  vec3 gCol = gC.rgb;
  gHeight = gC.a;
  gFar = smoothstep( 0.012, 0.09, gZoom * max( length( gDx ), length( gDy ) ) );
  vec3 gOn = vec3( 0.5, 0.5, 1.0 );
  if ( gOrgan ) {   // painted: its own colours, the finest grain from the drawing of gut
    gOn = textureGrad( organNor, vGuv, gDx, gDy ).xyz;
    gCol = textureGrad( organMap, vGuv, gDx, gDy ).rgb * mix( 0.86 + 0.28 * gC.a, 1.0, gFar );
    gHeight = 0.5 + 0.2 * gC.a;
  }
  float gGloss = gOrgan ? gT - 6.0 : 0.0;   // (each organ its own shine: GLOSS)
  gFilm = gT < 2.5 ? 1.0 : gT < 3.5 ? 0.4 : gT < 4.5 ? 0.75 : gOrgan ? gOn.z : 1.0;
  gSss = gT < 1.5 ? vec3( 1.0, 0.24, 0.2 ) : gT < 2.5 ? vec3( 0.9, 0.55, 0.3 ) : gT < 4.5 ? vec3( 0.6, 0.42, 0.32 ) : vec3( 1.0, 0.4, 0.34 );
  float gFlat = 0.0;
  if ( vGk.x > 0.01 && gT < 0.5 ) {
    // from the skin inwards: the skin, the fat under it, the white sheath, the muscle. Every border wanders
    float gN = textureGrad( goreMap, vec3( vGuv * 0.43 + 0.37, 0.0 ), gDx * 0.43, gDy * 0.43 ).a;
    float gMm = 14.0 - vGk.x + ( gN - 0.5 ) * 4.2 + ( gHeight - 0.5 ) * 1.6;
    float gW = max( 0.18, fwidth( vGk.x ) * 0.7 );
    float gThick = 0.8 + 3.0 * smoothstep( 0.2, 0.75, gN );
    vec4 gF = textureGrad( goreMap, vec3( vGuv * 1.7 + 0.2, 2.0 ), gDx * 1.7, gDy * 1.7 );
    float gMus = smoothstep( -gW, gW, gMm - gThick - 1.5 );
    float gShe = gMus * ( 1.0 - smoothstep( 0.35, 0.35 + gW * 2.0, gMm - gThick - 1.6 ) );
    float gDer = 1.0 - smoothstep( -gW, gW, gMm - 0.9 );
    vec3 gFat = gF.rgb * mix( vec3( 0.82, 0.36, 0.26 ), vec3( 0.98, 0.76, 0.62 ), gF.a );
    vec3 gE = mix( gFat, vec3( 0.52, 0.2, 0.16 ), gDer );
    gE = mix( gE, vec3( 0.62, 0.36, 0.31 ), gShe * 0.75 );
    float gK = max( 1.0 - gMus, gShe * 0.75 );
    if ( goreLow < 0.5 ) { gCol = mix( gCol, gE, gK ); gHeight = mix( gHeight, 0.35 + 0.5 * gF.a, gK ); gSss = mix( gSss, vec3( 0.95, 0.5, 0.32 ), gK ); }
    gFlat = gK * 0.35;
  }
  if ( gT > 6.5 ) {   // an organ cut through: mm in from its edge, which wanders a little
    float gN = textureGrad( goreMap, vec3( vGuv * 0.43 + 0.37, 0.0 ), gDx * 0.43, gDy * 0.43 ).a, gA = gC.a;
    float gMm = 14.0 - vGk.x + ( gN - 0.5 ) * 1.6, gW = max( 0.12, fwidth( vGk.x ) * 0.6 );
    if ( gT < 7.5 ) {          // liver, kidney, spleen: dark and spongy in a thin pale skin
      gCol = mix( vec3( 0.045, 0.004, 0.003 ), vec3( 0.2, 0.032, 0.02 ), smoothstep( 0.2, 0.8, gA ) );
      gCol = mix( gCol, vec3( 0.3, 0.1, 0.075 ), 1.0 - smoothstep( 0.5, 0.5 + gW * 3.0, gMm ) );
    } else if ( gT < 8.5 ) {   // lung: pink froth
      gCol = mix( vec3( 0.16, 0.012, 0.018 ), vec3( 0.56, 0.17, 0.17 ), smoothstep( 0.15, 0.6, gA ) );
    } else if ( gT < 9.5 ) {   // brain: a grey rind that follows the folds in, white inside
      float gF = textureGrad( goreMap, vec3( vGuv * 0.62 + 0.11, 0.0 ), gDx * 0.62, gDy * 0.62 ).a;
      float gDeep = abs( gF - 0.5 ) * 26.0 + max( 0.0, gMm - 8.0 ) * 1.4;
      float gRind = 1.0 - smoothstep( 2.6 - gW, 3.2 + gW, min( gMm, gDeep ) ), gSul = 1.0 - smoothstep( 0.3, 0.9 + gW, gDeep );
      gCol = mix( vec3( 0.8, 0.62, 0.48 ), vec3( 0.66, 0.42, 0.32 ), smoothstep( 0.35, 0.7, gN ) );
      gCol = mix( gCol, vec3( 0.4, 0.16, 0.145 ), gRind );
      gCol = mix( gCol, vec3( 0.05, 0.002, 0.004 ), gSul );
      gHeight = mix( 0.62, 0.25, gSul );
    } else if ( gT < 10.5 ) {  // gut, stomach, windpipe: a wall in layers round a dark hollow
      float gWall = 1.0 - smoothstep( 2.2 - gW, 2.2 + gW, gMm );
      gCol = mix( vec3( 0.62, 0.2, 0.15 ), vec3( 0.8, 0.45, 0.32 ), gBand( gMm, 0.6, 1.2, gW ) );
      gCol = mix( gCol, vec3( 0.42, 0.06, 0.05 ), smoothstep( 1.3 - gW, 1.4 + gW, gMm ) );
      gCol = mix( mix( vec3( 0.012, 0.001, 0.001 ), vec3( 0.1, 0.012, 0.008 ), gN ), gCol, gWall );
      gHeight = mix( 0.35, 0.65, gWall );
    } else if ( gT < 11.5 ) {  // bone: hard outside, marrow inside
      vec4 gM = textureGrad( goreMap, vec3( vGuv * 1.6, 4.0 ), gDx * 1.6, gDy * 1.6 );
      float gHard = 1.0 - smoothstep( 1.1 - gW, 1.3 + gW, gMm );
      gCol = mix( gM.rgb, gCol, gHard ); gHeight = mix( gM.a, gA, gHard ); gFilm = mix( 0.8, 0.4, gHard );
    } else {                   // gristle
      gCol = mix( vec3( 0.5, 0.5, 0.42 ), vec3( 0.68, 0.7, 0.62 ), gN ); gHeight = 0.6;
    }
    gSss = gT < 7.5 ? vec3( 0.8, 0.2, 0.14 ) : gT < 9.5 ? vec3( 0.9, 0.42, 0.34 ) : gT < 10.5 ? vec3( 1.0, 0.4, 0.34 ) : vec3( 0.6, 0.42, 0.32 );
  }
  // blood runs together in the low places and shines there
  float gLow = 1.0 - smoothstep( 0.2, 0.46, gHeight + 0.14 * ( 1.0 - gFar ) * sin( vGuv.x * 9.0 + sin( vGuv.y * 7.0 ) * 1.7 ) );
  float gBlood = gT > 2.5 ? gLow * 0.55 : gLow * 0.8;
  gBlood = max( gBlood, smoothstep( 0.0, 0.35, ( 1.0 - vGk.z ) * 1.35 - gHeight * 0.55 ) );
  // and lies over all of it in sheets that ran together, so a face is never the same all over
  if ( goreLow < 0.5 ) {
    float gWn = textureGrad( goreMap, vec3( vGuv.yx * vec2( 0.29, 0.21 ) + 0.13, 0.0 ), gDx.yx * vec2( 0.29, 0.21 ), gDy.yx * vec2( 0.29, 0.21 ) ).a;
    float gWash = smoothstep( 0.44, 0.56, gWn + 0.1 * ( 0.5 - gHeight ) + 0.13 * ( 1.0 - vGk.z ) );
    // the pale things (fat, bone, brain, the organs) are never clean: a thin red film that gathers in the folds
    if ( gT > 1.5 ) {
      vec2 gFu = vec2( 0.93, 1.21 );
      float gFn = textureGrad( goreMap, vec3( vGuv * gFu + 0.37, 0.0 ), gDx * gFu, gDy * gFu ).a, gThin = smoothstep( 0.36, 0.56, gWn * 0.5 + gFn * 0.5 + 0.16 * ( 0.5 - gHeight ) );
      gCol = mix( gCol, gCol * vec3( 0.74, 0.25, 0.22 ) + vec3( 0.022, 0.0, 0.0005 ), gOrgan ? 0.14 + 0.5 * gThin : 0.3 + 0.6 * gThin );
      gBlood = max( gBlood, 0.72 * smoothstep( 0.5, 0.6, gFn * 0.62 + gWn * 0.38 + 0.1 * ( 0.5 - gHeight ) ) );
    }
    gBlood = max( gBlood, gWash * ( gT < 2.5 ? 0.92 : gOrgan ? 0.55 : gT < 4.5 ? 0.6 : 0.7 ) );
  }
  // blood runs down and stands in what faces up, the deeper in the body the more of it
  float gUp = dot( normalize( vNormal ) * ( gl_FrontFacing ? 1.0 : - 1.0 ), ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
  if ( goreLow < 0.5 ) gBlood = max( gBlood, smoothstep( 0.25, 0.85, gUp ) * smoothstep( 0.34, 0.6, 0.75 * vGk.y + 0.5 * ( 1.0 - vGk.z ) + 0.55 * ( 0.62 - gHeight ) + ( gOrgan ? 0.16 : 0.1 ) ) * ( gT > 6.5 ? 0.4 : 0.95 ) );
  gCol = mix( gCol, gCol * vec3( 0.36, 0.05, 0.05 ) + vec3( 0.03, 0.0003, 0.0008 ), gBlood * ( 0.8 + 0.2 * gHeight ) );
  gFilm = mix( gFilm * ( 1.0 + 2.2 * gGloss ), 1.15, gBlood );
  if ( gT > 6.5 ) { gFilm *= 0.4; gFlat = max( gFlat, 0.7 ); }   // (what a blade laid open is smooth: no glitter in the light)
  gFlat = max( gFlat, gBlood * 0.75 );
  float gOpen = 1.0 - clamp( vGk.y, 0.0, 1.0 );
  gCol *= mix( vec3( 0.13, 0.055, 0.06 ), vec3( 1.0 ), gOpen * gOpen );
  gFilm *= 0.25 + 0.75 * gOpen;
  if ( goreLow > 0.5 ) gCol = vec3( dot( gCol, vec3( 0.3, 0.6, 0.1 ) ) ) * vec3( 0.62, 0.42, 0.42 );
  diffuseColor.rgb *= gCol;`;
const NORMAL = `
  {
    vec3 gQ0 = dFdx( - vViewPosition ), gQ1 = dFdy( - vViewPosition );
    vec3 gQ1p = cross( gQ1, normal ), gQ0p = cross( normal, gQ0 );
    vec3 gTa = gQ1p * gDx.x + gQ0p * gDy.x, gBi = gQ1p * gDx.y + gQ0p * gDy.y;
    float gDet = max( dot( gTa, gTa ), dot( gBi, gBi ) );
    float gSc = gDet == 0.0 ? 0.0 : faceDirection * inversesqrt( gDet );
    vec2 gNm = ( textureGrad( goreNor, vec3( vGuv * gZoom, gLayer ), gDx * gZoom, gDy * gZoom ).xy * 2.0 - 1.0 ) * ( 1.0 - gFlat );
    if ( gOrgan ) gNm = gNm * 0.35 * ( 1.0 - gFar ) + ( gOn.xy * 2.0 - 1.0 );
    else if ( gT > 6.5 ) gNm *= 0.6;
    vec3 gBase = normal;
    normal = normalize( gBase * sqrt( max( 0.05, 1.0 - dot( gNm, gNm ) ) ) + ( gTa * gNm.x + gBi * gNm.y ) * gSc );
    gFilmN = normalize( gBase + ( gTa * gNm.x + gBi * gNm.y ) * gSc * 0.5 );
  }`;
// light: soaks into the meat and comes back out red past the shadow's edge; a sharp second shine off the film
const DIRECT = `reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
  {
    float gWrap = saturate( ( dot( geometryNormal, directLight.direction ) + 0.45 ) / 1.45 );
    reflectedLight.directDiffuse += max( gWrap - dotNL, 0.0 ) * directLight.color * BRDF_Lambert( material.diffuseColor ) * gSss;
    vec3 gHv = normalize( directLight.direction + geometryViewDir );
    float gNh = saturate( dot( gFilmN, gHv ) ), gNl = saturate( dot( gFilmN, directLight.direction ) );
    float gP = mix( 420.0, 60.0, gFar );
    float gFr = 0.03 + 0.97 * pow( 1.0 - saturate( dot( geometryViewDir, gHv ) ), 5.0 );
    reflectedLight.directSpecular += directLight.color * gNl * gFilm * gFr * pow( gNh, gP ) * ( gP + 2.0 ) * 0.0398;
  }`;
// right under a lamp the shine must not turn wet meat into white metal: it levels off, and deep inside a body it is weak
const SHINE = `#include <aomap_fragment>
  {
    vec3 gS = reflectedLight.directSpecular;
    gS *= mix( vec3( 1.0, 0.8, 0.75 ), vec3( 0.24, 0.12, 0.1 ), clamp( vGk.y, 0.0, 1.0 ) );
    reflectedLight.directSpecular = gS / ( 1.0 + 1.9 * max( gS.r, max( gS.g, gS.b ) ) );
  }`;
const LAST = `{
    float gRim = 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) );
    outgoingLight += diffuseColor.rgb * gSss * gRim * gRim * 0.22;
  }
  #include <opaque_fragment>`;

export function meatShader(mat) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>' + VERT)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n  vGuv = uv * ${TILE.toFixed(4)}; vGk = gk.yzw; vGt = gk.x;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>' + FRAG)
      .replace('#include <map_fragment>', COLOUR)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix( mix( 0.62, 0.36, gHeight ), 0.16, gBlood * 0.8 ) + gFar * 0.1 - gGloss * 0.45 * ( 1.0 - gBlood );`)
      .replace('#include <normal_fragment_maps>', NORMAL)
      .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(
        'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );', DIRECT))
      .replace('#include <aomap_fragment>', SHINE)
      .replace('#include <opaque_fragment>', LAST);
  };
  mat.customProgramCacheKey = () => 'meat';
  mat.userData.meat = true;
  return mat;
}
export const meat = (o = {}) => meatShader(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0, emissive: 0x0a0102, side: THREE.DoubleSide, ...o }));

// give a whole shape one drawing, darkness and amount of blood
export function paint(geo, tile, dark = 0, blood = 0, skin = 0) {
  const n = geo.attributes.position.count, a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { a[i * 4] = tile; a[i * 4 + 1] = skin; a[i * 4 + 2] = dark; a[i * 4 + 3] = 1 - blood; }
  geo.setAttribute('gk', new THREE.BufferAttribute(a, 4));
  return geo;
}
