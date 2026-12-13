// ============================================================================
// totlAppearance.ts -- EYES, BROWS AND SKIN IN ANY COLOUR on the exported Mary and John (mary.glb, john.glb), with
// nothing baked again: the same recipe Galaxy Defenders: Motherlands uses in play (its heroine/fast/faceColours.ts).
// three.js only. README.md, "Appearance", says what the files are.
//
//   import { loadAppearanceKit, addAppearance } from './totlAppearance';
//   const kit = await loadAppearanceKit('/characters/', 'mary');           // appearance.json, the face and skin masks
//   const look = addAppearance(bodyMaterial, kit);                          // the GLB's 'body' material
//   look.set({ eyesOuter: '#3f74b0', eyesInner: '#87acd6', brows: '#3a2a20', skin: '#9c6c48' });   // any time, live
//   look.set(null);                                                         // back to as made
//   const hair = addHairColour(hairMaterial, kit);                          // the GLB's 'hair' material (Mary's)
//   hair.set(kit.hairColours.find((c) => c.key === 'chestnut') ?? null);    // any of appearance.json's colours, live
//
// HOW IT WORKS (in the fragment shader, right after the colour picture is read, in linear light):
//   EYES AND BROWS  the FACE MASK says, for the few patches of the texture layout her eyes and brows lie on, how much of
//                   each texel is her iris's outer colour (red), its inner ring (green) and her brows (blue); each share
//                   is moved from the colour baked to the one chosen, so soft edges and the iris's own pattern stay.
//   SKIN            the SKIN MASK says where her bare skin is; there (less her irises and brows, and less anything nearly
//                   grey: her eye whites) the colour is scaled channel by channel from her skin as baked to the tone
//                   chosen, so her lips, freckles, cheeks and creases go with it in proportion.
//   BROWS OVER SKIN brows are see-through over skin: their share is taken off first, the skin under them toned, then the
//                   new brow colour put back.
// The cost: two small texture reads and a few lines, per pixel of her body.
// ============================================================================
import * as THREE from 'three';

/** The colours chosen (sRGB '#rrggbb'); any left out stay as made. */
export interface AppearanceColours {
  eyesOuter?: string | null;
  eyesInner?: string | null;
  brows?: string | null;
  skin?: string | null;
}

/** A hair colour's ramp: four stops, LINEAR light (the builder's hairRamp, written into appearance.json). */
export interface HairRamp { readonly dark: readonly number[]; readonly mid: readonly number[]; readonly light: readonly number[]; readonly glint: readonly number[] }
/** One of appearance.json's hair colours. */
export interface HairColourChoice { readonly key: string; readonly name: string; readonly colour: string; readonly brows: string; readonly ramp: HairRamp }

/** One body's kit: its face mask and patches, its skin mask, and its colours as baked into the GLB. */
export interface AppearanceKit {
  readonly faceMask: THREE.Texture;
  readonly skinMask: THREE.Texture;
  /** each patch: where it lies in the GLB's texture places (x, y, width, height; y from the picture's top) and where in the atlas */
  readonly patches: readonly { readonly rect: readonly number[]; readonly atlas: readonly number[] }[];
  readonly baked: { readonly eyesOuter: string; readonly eyesInner: string; readonly brows: string; readonly skin: string };
  /** the ramp its hair picture was drawn in (null: no hair in its GLB, John's) */
  readonly hairBaked: HairRamp | null;
  /** every hair colour offered, with its ramp and the brows that go with it */
  readonly hairColours: readonly HairColourChoice[];
}

/** The most patches a face mask may have (Mary's and John's have four). */
const MOST_PATCHES = 6;

/**
 * Loads `appearance.json` and one body's masks. `base` is the folder the export is served from ('/characters/'), or a
 * function that gives each file's address from its path in the export ('appearance/mary-face.png').
 */
export async function loadAppearanceKit(base: string | ((file: string) => string), body: 'mary' | 'john'): Promise<AppearanceKit> {
  const at = typeof base === 'string' ? (file: string) => `${base}${file}` : base;
  const doc = await (await fetch(at('appearance/appearance.json'))).json();
  const b = doc.bodies[body];
  const face = await (await fetch(at(b.faceMaskJson))).json();
  const loader = new THREE.TextureLoader();
  const [faceMask, skinMask] = await Promise.all([loader.loadAsync(at(b.faceMask)), loader.loadAsync(at(b.skinMask))]);
  for (const t of [faceMask, skinMask]) {
    // (the GLB's own pictures are laid without a flip, so the masks are too; plain numbers, not colours)
    t.flipY = false;
    t.colorSpace = THREE.NoColorSpace;
    t.generateMipmaps = false;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
  }
  return { faceMask, skinMask, patches: face.patches, baked: b.baked, hairBaked: b.hairBaked?.ramp ?? null, hairColours: doc.hair.colours };
}

/** Where the ramp reaches its mid and light stops (the builder's HAIR_TONE: dark is 0, glint 1). */
const HAIR_MID_AT = 0.35, HAIR_LIGHT_AT = 0.8;

/**
 * Recolours the GLB's 'hair' material, live, exactly as GDM does: each texel's place on the ramp its picture was drawn
 * in is read back from its red (which rises along every ramp), and drawn at that place on the chosen colour's ramp.
 * `set(null)` is the hair as made. A body with no hair in its GLB (`kit.hairBaked` null) is left alone.
 */
export function addHairColour(material: THREE.MeshStandardMaterial, kit: AppearanceKit): { set(colour: HairColourChoice | null): void } {
  const baked = kit.hairBaked;
  if (!baked) return { set: () => {} };
  const v = (c: readonly number[]): THREE.Vector3 => new THREE.Vector3(c[0], c[1], c[2]);
  const u = {
    totlHairOn: { value: 0 },
    totlHairFrom: { value: new THREE.Vector4(baked.dark[0], baked.mid[0], baked.light[0], baked.glint[0]) },
    totlHairDark: { value: v(baked.dark) }, totlHairMid: { value: v(baked.mid) }, totlHairLight: { value: v(baked.light) }, totlHairGlint: { value: v(baked.glint) },
  };
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    Object.assign(shader.uniforms, u);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float totlHairOn;
uniform vec4 totlHairFrom;
uniform vec3 totlHairDark, totlHairMid, totlHairLight, totlHairGlint;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  if (totlHairOn > 0.5) {
    // (the texel's place on the baked ramp, from its linear red: the ramp's four stops' reds rise)
    float r = diffuseColor.r;
    float t = r < totlHairFrom.y ? ${HAIR_MID_AT.toFixed(2)} * clamp((r - totlHairFrom.x) / max(totlHairFrom.y - totlHairFrom.x, 1e-5), 0.0, 1.0)
      : r < totlHairFrom.z ? ${HAIR_MID_AT.toFixed(2)} + ${(HAIR_LIGHT_AT - HAIR_MID_AT).toFixed(2)} * (r - totlHairFrom.y) / max(totlHairFrom.z - totlHairFrom.y, 1e-5)
      : ${HAIR_LIGHT_AT.toFixed(2)} + ${(1 - HAIR_LIGHT_AT).toFixed(2)} * clamp((r - totlHairFrom.z) / max(totlHairFrom.w - totlHairFrom.z, 1e-5), 0.0, 1.0);
    diffuseColor.rgb = t < ${HAIR_MID_AT.toFixed(2)} ? mix(totlHairDark, totlHairMid, t / ${HAIR_MID_AT.toFixed(2)})
      : t < ${HAIR_LIGHT_AT.toFixed(2)} ? mix(totlHairMid, totlHairLight, (t - ${HAIR_MID_AT.toFixed(2)}) / ${(HAIR_LIGHT_AT - HAIR_MID_AT).toFixed(2)})
      : mix(totlHairLight, totlHairGlint, (t - ${HAIR_LIGHT_AT.toFixed(2)}) / ${(1 - HAIR_LIGHT_AT).toFixed(2)});
  }`);
  };
  const key = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => `${key ? key() : ''}|totl-hair-colour-v1`;
  material.needsUpdate = true;
  return {
    set(colour: HairColourChoice | null): void {
      u.totlHairOn.value = colour ? 1 : 0;
      if (!colour) return;
      u.totlHairDark.value.copy(v(colour.ramp.dark)); u.totlHairMid.value.copy(v(colour.ramp.mid));
      u.totlHairLight.value.copy(v(colour.ramp.light)); u.totlHairGlint.value.copy(v(colour.ramp.glint));
    },
  };
}

/** A colour in linear light. */
const linear = (hex: string): THREE.Color => new THREE.Color(hex);

/**
 * Patches the GLB's 'body' material (a MeshStandardMaterial with its colour picture) for the kit's colours. Returns
 * `set`, to change them live.
 */
export function addAppearance(material: THREE.MeshStandardMaterial, kit: AppearanceKit): { set(colours: AppearanceColours | null): void } {
  const rects = Array.from({ length: MOST_PATCHES }, (_, i) => new THREE.Vector4(...((kit.patches[i]?.rect ?? [2, 2, 0, 0]) as [number, number, number, number])));
  const atlas = Array.from({ length: MOST_PATCHES }, (_, i) => new THREE.Vector4(...((kit.patches[i]?.atlas ?? [0, 0, 0, 0]) as [number, number, number, number])));
  const u = {
    totlFaceMask: { value: kit.faceMask }, totlSkinMask: { value: kit.skinMask },
    totlRects: { value: rects }, totlAtlas: { value: atlas },
    totlEyeShift: { value: new THREE.Vector3() }, totlInnerShift: { value: new THREE.Vector3() },
    totlBrowBaked: { value: linear(kit.baked.brows) }, totlBrowNew: { value: linear(kit.baked.brows) },
    totlSkinRatio: { value: new THREE.Vector3(1, 1, 1) },
  };
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    Object.assign(shader.uniforms, u);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D totlFaceMask, totlSkinMask;
uniform vec4 totlRects[${MOST_PATCHES}], totlAtlas[${MOST_PATCHES}];
uniform vec3 totlEyeShift, totlInnerShift, totlBrowBaked, totlBrowNew, totlSkinRatio;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
    vec3 share = vec3(0.0);
    for (int i = 0; i < ${MOST_PATCHES}; i++) {
      vec2 at = (vMapUv - totlRects[i].xy) / totlRects[i].zw;
      if (at.x >= 0.0 && at.y >= 0.0 && at.x <= 1.0 && at.y <= 1.0) share = texture2D(totlFaceMask, totlAtlas[i].xy + at * totlAtlas[i].zw).rgb;
    }
    diffuseColor.rgb = max(diffuseColor.rgb + share.r * totlEyeShift + share.g * totlInnerShift - share.b * totlBrowBaked, vec3(0.0));
    float hi = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), lo = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
    float saturation = hi > 1e-4 ? (hi - lo) / hi : 0.0;
    float skin = texture2D(totlSkinMask, vMapUv).r * (1.0 - max(share.r, share.g)) * smoothstep(0.12, 0.25, saturation);
    diffuseColor.rgb *= mix(vec3(1.0), totlSkinRatio, skin);
    diffuseColor.rgb += share.b * totlBrowNew;
  }`);
  };
  const key = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => `${key ? key() : ''}|totl-appearance-v1`;
  material.needsUpdate = true;
  return {
    set(colours: AppearanceColours | null): void {
      const c = colours ?? {};
      const shift = (to: string | null | undefined, from: string, out: THREE.Vector3): void => {
        if (!to) { out.set(0, 0, 0); return; }
        const a = linear(to), b = linear(from);
        out.set(a.r - b.r, a.g - b.g, a.b - b.b);
      };
      shift(c.eyesOuter, kit.baked.eyesOuter, u.totlEyeShift.value);
      shift(c.eyesInner, kit.baked.eyesInner, u.totlInnerShift.value);
      u.totlBrowNew.value.copy(linear(c.brows ?? kit.baked.brows));
      if (c.skin) {
        const a = linear(c.skin), b = linear(kit.baked.skin);
        u.totlSkinRatio.value.set(a.r / Math.max(1e-4, b.r), a.g / Math.max(1e-4, b.g), a.b / Math.max(1e-4, b.b));
      } else u.totlSkinRatio.value.set(1, 1, 1);
    },
  };
}
