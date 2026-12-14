// ============================================================================
// skinDepth.ts -- v0.3.112 HER SKIN'S DEPTH, GDM's "hybrid" (Joshua, 2026-12-14: "add the skin detail").
//
// Word for word GDM's src/heroine/fast/skinTexture.ts (the Character Builder's numbers), on bare skin only:
//   1. HER OWN SKIN PICTURE'S DEPTH, 0.5 mm: GDM's skinHeight picture, baked by GDM's TOTL export into this model's
//      texture layout (`<id>-skin.png`, red), with GDM's own bare-skin test baked beside it (green: GDM reads it off
//      its roughness picture, under cloth, its waistband and front panels; the exported roughness picture no longer
//      carries that mark, so the export bakes the answer instead).
//   2. THE PORE AND CREASE TILE, 0.3 mm: the builder's tile (`skin-detail.png`, Char_B skin-detail-1024.png), laid on
//      from three sides by where her skin is at rest (GDM: `knitRest`; here the model's own rest points, `position`),
//      6 cm a tile, its pits 18 % darker.
// Nothing moves: only the light changes. Settings -> Skin depth turns it off (at once: no reload).
// ============================================================================
import * as THREE from 'three';
import { visual } from '../ui/visualSettings';
import { UNITS_PER_METRE } from './humanMath';

/** GDM's numbers (skinTexture.ts SKIN_TEXTURE, the builder's): kept as they are unless Joshua changes them. */
export const SKIN_TEXTURE = Object.freeze({
  /** metres one pore tile spans (its 40 x 40 pores 1.5 mm apart) */
  tileMetres: 0.06,
  /** the pore tile's depth, metres, highest to lowest */
  tileDepth: 0.0003,
  /** the depth of her own skin picture, metres, white above black */
  ownDepth: 0.0005,
  /** how much darker the tile's pits are (0 none) */
  cavity: 0.18,
});

/** On or off, read by every skin each frame (Settings -> Skin depth). */
const SKIN_ON = { get value(): number { return visual.skinDepth ? 1 : 0; } };

/**
 * Add her skin's depth to her body material. Chained after what is already patched in (the palette swap), with its own
 * cache key. `skin`: `<id>-skin.png` (red her own height, green bare skin), in her colour picture's layout. `tile`: the
 * shared pore tile (repeating). `unitsPerMetre`: her model's own units in a metre (the tile is laid on in those). The
 * depths are in the game's world units (GDM's world is in metres; TOTL's has UNITS_PER_METRE a metre), as the light
 * measures them.
 */
export function addSkinDepth(material: THREE.MeshStandardMaterial, skin: THREE.Texture, tile: THREE.Texture, unitsPerMetre: number): void {
  const uniforms = {
    skinOn: SKIN_ON,
    skinOwnMap: { value: skin },
    skinTileMap: { value: tile },
    skinTile: { value: SKIN_TEXTURE.tileMetres * unitsPerMetre },
    skinTileDepth: { value: SKIN_TEXTURE.tileDepth * UNITS_PER_METRE },
    skinOwnDepth: { value: SKIN_TEXTURE.ownDepth * UNITS_PER_METRE },
    skinCavity: { value: SKIN_TEXTURE.cavity },
  };
  const previous = material.onBeforeCompile, cacheKey = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSkinRest;\nvarying vec3 vSkinRestN;')
      .replace('#include <morphtarget_vertex>', '#include <morphtarget_vertex>\nvSkinRest = position;\nvSkinRestN = objectNormal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vSkinRest;
varying vec3 vSkinRestN;
uniform sampler2D skinOwnMap, skinTileMap;
uniform float skinOn, skinTile, skinTileDepth, skinOwnDepth, skinCavity;
// the pore tile's height here (0..1), from three sides, each weighted by how squarely her skin faces it (sharpened, as
// the builder's, so the three blend over only a narrow band)
float skinTileHeight() {
  vec3 w = pow(abs(normalize(vSkinRestN)), vec3(4.0));
  w /= max(1e-5, w.x + w.y + w.z);
  vec3 p = vSkinRest / skinTile;
  return texture2D(skinTileMap, p.zy).r * w.x + texture2D(skinTileMap, p.xz).r * w.y + texture2D(skinTileMap, p.xy).r * w.z;
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
#ifdef USE_MAP
  if (skinOn > 0.5) {
    // her own height (red) and how much of her is bare skin here (green): GDM's test, baked by the export
    vec2 skinOwn = texture2D(skinOwnMap, vMapUv).rg;
    float skinBare = skinOwn.g;
    // the two depths, in world units: the pore tile, and her own skin picture where her colour is
    float skinPores = skinTileHeight();
    float skinHeight = skinBare * (skinTileDepth * skinPores + skinOwnDepth * skinOwn.r);
    // the bump (Morten Mikkelsen's, as three.js's own), with each pixel step made 1 long so it never divides by nearly 0
    vec3 skinSX = dFdx(-vViewPosition), skinSY = dFdy(-vViewPosition);
    float skinLX = max(length(skinSX), 1e-7), skinLY = max(length(skinSY), 1e-7);
    vec3 skinR1 = cross(skinSY / skinLY, normal), skinR2 = cross(normal, skinSX / skinLX);
    float skinDet = dot(skinSX / skinLX, skinR1) * faceDirection;
    vec3 skinBumped = abs(skinDet) * normal - sign(skinDet) * (dFdx(skinHeight) / skinLX * skinR1 + dFdy(skinHeight) / skinLY * skinR2);
    if (abs(skinDet) > 0.02 && dot(skinBumped, skinBumped) > 1e-6) normal = normalize(skinBumped);
    // the pores' pits a little darker (only the pits: the skin's own colour stays as it was on average)
    diffuseColor.rgb *= 1.0 - skinCavity * skinBare * clamp((0.42 - skinPores) * 3.0, 0.0, 1.0);
  }
#endif`);
  };
  material.customProgramCacheKey = function () { return `${cacheKey.call(this)}|gdm-skin-hybrid-v1`; };
  material.needsUpdate = true;
}
