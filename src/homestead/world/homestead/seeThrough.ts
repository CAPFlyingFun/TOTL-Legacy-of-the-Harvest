// ============================================================================
// seeThrough.ts -- WHAT STANDS BETWEEN THE CAMERA AND HER GOES SEE-THROUGH, in the Homestead Lab (v0.2.207; Joshua,
// 2026-12-13, of the follow camera in the living room: "it was fighting with the roof, so, we can even limit the
// height/angle of the camera, or use what TOTL has for their objects and roof and make them transparent but still
// see-though so there is no issues and acts like the roof doesn't exist").
//
// WHY IT FOUGHT: the camera was kept under the ceiling over her AND the ceiling over itself, and the living room's vault
// (3.6 m) meets the 2.8 m ceilings there: crossing that line the camera was pulled down along its line of sight, which put
// it back under the vault, so it went out again; and the walls pulled it in on top of that (measured: jumps of a metre
// and more between frames).
//
// NOW, AS TOTL DOES (its src/render/seeThrough.ts and battlefield.ts `fadeRoofs`): the camera goes where it would on open
// ground (no ceilings, no house walls: main.ts), and
//   (1) EVERYTHING IN THE WAY -- a wall, a partition, a door frame, a cabinet, the sofa's back, the roof's edge -- is
//       drawn at TOTL's 22 % (SEE.keep) where it lies between the camera and her: in a CONE from the camera
//       (SEE.nearCamera round) to her middle (SEE.atHer round: her feet to the top of her head), stopping SEE.before short
//       of her (what she stands at, sits on or is behind stays solid), its edge soft. TOTL fades a whole piece (its pieces
//       are meshes of their own); the Homestead merges every piece of one material into ONE mesh (25 draws for the whole
//       house), so a whole-mesh fade would fade every wall of that colour at once: the cone is worked out PER PIXEL, in
//       the shader, and a pixel in it is kept or left out by a fixed 4 x 4 pattern (a DITHER: no sorting, nothing drawn
//       twice, the same on every frame so it does not crawl). On the phone's screen (drawn at two pixels a point, Settings'
//       sharpness) it reads as a fine see-through screen;
//   (2) THE ROOF, as TOTL's roofs: while she is inside and the camera is above the ceilings, the whole roof fades to 22 %
//       (eased, TOTL's 8 a second), so the rooms are seen through it: its slab, the living room's raised roof, the solar
//       panels, and the gable and header that stand over the ceilings (homesteadScene.ts: from above at a slant they hid
//       most of the living room). It wears its own copies of its materials (the walls share them), always drawn
//       see-through-capable so fading never makes the phone build a new shader.
// Floors are never cut (nothing under SEE.floor over her feet; the floor-only materials are not even given the test, so
// the iPhone's graphics chip keeps drawing them at full speed). Shadows are unchanged (they are drawn without it).
// Settings -> WORLD -> Homestead view from above: Auto and Cutaway use this; Roof on keeps the camera under the ceilings
// and off the walls as before (to compare).
// ============================================================================
import * as THREE from 'three';

/** GAME TUNING: how what is in the way is drawn. */
export const SEE = Object.freeze({
  /** how much of a piece in the way is still drawn (TOTL's roofs and pieces: 22 %) */
  keep: 0.22,
  /** the cone's radius at the camera, metres (a wall the camera is right up against is cut this far round) */
  nearCamera: 0.4,
  /** its radius at her middle, metres (her feet to the top of her head, with room) */
  atHer: 1.05,
  /** the cut stops this far short of her middle, metres */
  before: 0.45,
  /** ...easing back to solid over its last this many metres */
  endEase: 0.3,
  /** the share of the radius its edge fades over */
  soft: 0.35,
  /** metres over her feet: nothing lower is cut (the floor she stands on, the rugs) */
  floor: 0.06,
  /** how quickly it comes and goes (TOTL's roofs: eased at 8 a second) */
  speed: 8,
});

/** The uniforms every patched material shares (one set per house). */
export interface SeeUniforms {
  /** 0..1: how much it is on (eased in and out) */
  readonly uSeeAmount: { value: number };
  readonly uSeeCam: { value: THREE.Vector3 };
  /** unit, from the camera to her middle */
  readonly uSeeDir: { value: THREE.Vector3 };
  /** metres from the camera to her middle */
  readonly uSeeLen: { value: number };
  /** nothing lower is cut (world y) */
  readonly uSeeFloor: { value: number };
}

export function makeSeeUniforms(): SeeUniforms {
  return {
    uSeeAmount: { value: 0 },
    uSeeCam: { value: new THREE.Vector3() },
    uSeeDir: { value: new THREE.Vector3(0, 0, -1) },
    uSeeLen: { value: 1 },
    uSeeFloor: { value: -1e9 },
  };
}

const f = (v: number): string => v.toFixed(4);

/** The fragment test, after the clipping planes (before any lighting). */
const SEE_FRAGMENT = /* glsl */ `
#define SEE_KEEP ${f(SEE.keep)}
#define SEE_NEAR ${f(SEE.nearCamera)}
#define SEE_AT_HER ${f(SEE.atHer)}
#define SEE_BEFORE ${f(SEE.before)}
#define SEE_END ${f(SEE.endEase)}
#define SEE_SOFT ${f(SEE.soft)}
varying vec3 vSeeWorld;
uniform float uSeeAmount;
uniform vec3 uSeeCam;
uniform vec3 uSeeDir;
uniform float uSeeLen;
uniform float uSeeFloor;
// (a 4 x 4 ordered pattern: each pixel's place in it, 1/32 .. 31/32)
float seeBayer( vec2 p ) {
  const float B[ 16 ] = float[ 16 ]( 0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0 );
  ivec2 i = ivec2( mod( p, 4.0 ) );
  return ( B[ i.x + i.y * 4 ] + 0.5 ) / 16.0;
}
`;
const SEE_TEST = /* glsl */ `
if ( uSeeAmount > 0.001 && vSeeWorld.y > uSeeFloor ) {
  vec3 seeTo = vSeeWorld - uSeeCam;
  float seeS = dot( seeTo, uSeeDir );
  float seeStop = uSeeLen - SEE_BEFORE;
  if ( seeS > 0.0 && seeS < seeStop ) {
    // (the cone's radius here, how far in this pixel is, and the end near her eased back to solid)
    float seeR = mix( SEE_NEAR, SEE_AT_HER, seeS / uSeeLen );
    float seeD = length( seeTo - uSeeDir * seeS );
    float seeIn = 1.0 - smoothstep( seeR * ( 1.0 - SEE_SOFT ), seeR, seeD );
    seeIn *= 1.0 - smoothstep( seeStop - SEE_END, seeStop, seeS );
    float seeKeep = 1.0 - ( 1.0 - SEE_KEEP ) * seeIn * uSeeAmount;
    if ( seeBayer( gl_FragCoord.xy ) > seeKeep ) discard;
  }
}
`;

/**
 * Gives a material the cone (its shader patched where it is built; a material already given it is left alone). Works for
 * the standard and basic materials, instanced meshes too.
 */
export function seeThroughMaterial(material: THREE.Material, uniforms: SeeUniforms): void {
  const u = material.userData as { gdmSee?: boolean };
  if (u.gdmSee) return;
  u.gdmSee = true;
  const before = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSeeWorld;')
      .replace('#include <project_vertex>', `#include <project_vertex>
{
  vec4 seeP = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    seeP = instanceMatrix * seeP;
  #endif
  vSeeWorld = ( modelMatrix * seeP ).xyz;
}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SEE_FRAGMENT}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${SEE_TEST}`);
  };
  material.customProgramCacheKey = () => `${key()}|gdm-see`;
  material.needsUpdate = true;
}

/** Each frame: where the camera is and where her middle is, and whether it is on (eased). */
export function placeSeeThrough(uniforms: SeeUniforms, camera: THREE.Vector3, middle: THREE.Vector3, feetY: number, on: boolean, dt: number): void {
  const a = uniforms.uSeeAmount;
  a.value += ((on ? 1 : 0) - a.value) * Math.min(1, dt * SEE.speed);
  if (!on && a.value < 0.002) a.value = 0;
  uniforms.uSeeCam.value.copy(camera);
  const dir = uniforms.uSeeDir.value.copy(middle).sub(camera);
  const len = dir.length();
  if (len > 1e-4) dir.divideScalar(len); else dir.set(0, 0, -1);
  uniforms.uSeeLen.value = len;
  uniforms.uSeeFloor.value = feetY + SEE.floor;
}
