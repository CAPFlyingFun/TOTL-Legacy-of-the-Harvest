/* =====================================================================
   v0.3.103 A CHARACTER'S COLOURS ON ITS OWN MATERIALS (eyes, brows, skin, the baked hair's colour).
   ---------------------------------------------------------------------
   GDM's TOTL kit (totlAppearance.ts, public/assets/characters/appearance/: the face and skin masks, appearance.json)
   recolours the GLB's 'body' and 'hair' materials in their shaders. TOTL's library shares ONE material set per palette
   between every character on a body (library.ts `materials`), so two characters on one palette (Aurora and Sue on the
   same team in a test, the Homestead's two) would share colours. GDM's note for the TOTL agent (docs/HOMESTEAD.md,
   item 1): "per-character colours need a set per character". So each character with an appearance wears its OWN
   copies of the palette's 'body' and 'hair' materials (`ownCopy`: the palette swap chained, nothing else changed),
   wrapped once with the kit's shader (`dressMaterials`); its high-detail, middle and far models share those copies, so
   the same look is on all three, and the dither fade and first-person head hiding are made from them.

   (Was homestead/appearance/homeAppearance.ts, the Homestead's alone on its own palette `homeAccent`.)
   ===================================================================== */
import * as THREE from 'three';
import { browFromHair } from '@ccbs/sarahlab/hairColours';
import { characterUrl } from '../../pwa/deviceFiles';
import { addAppearance, addHairColour, loadAppearanceKit, type AppearanceKit } from './totlAppearance';
import { appearanceColours, type Appearance } from './appearance';
import { SHARED_OF } from '../live/skinBreath';
import { kitForOutfit, type LoadedOutfit } from '../outfits/outfitWear';

const kits = new Map<'mary' | 'john', Promise<AppearanceKit | null>>();

/** A body's kit (its masks and colours as baked), loaded once; null if its files cannot be had. */
export function kitFor(body: 'mary' | 'john'): Promise<AppearanceKit | null> {
  let k = kits.get(body);
  if (!k) {
    const base = typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : './';
    const dir = `${base}assets/characters/`;
    k = loadAppearanceKit((file) => characterUrl(dir, file), body).catch(() => null);
    kits.set(body, k);
  }
  return k;
}

/**
 * A character's OWN copy of a palette's shared material: the same picture and settings, its shader the shared one's
 * (the palette swap) and the same program (the same cache key until the kit's wrap adds its own).
 */
export function ownCopy(shared: THREE.Material): THREE.Material {
  const own = shared.clone();
  const before = shared.onBeforeCompile, key = shared.customProgramCacheKey;
  own.onBeforeCompile = (shader, renderer) => before.call(shared, shader, renderer);
  own.customProgramCacheKey = () => key.call(shared);
  own.userData = { ...shared.userData, ownOf: shared.uuid };
  return own;
}

const wraps = new WeakMap<THREE.Material, { set(c: unknown): void }>();

/**
 * Lay an appearance's colours on a character's own 'body' and 'hair' materials (wrapped once each; later calls only set
 * the uniforms). Returns true if a material was wrapped now (its program changes: copies made from it must be made
 * again). `bakedHair`: the GLB's own hair is worn (Aurora's), so its colour is the appearance's.
 */
export async function dressMaterials(body: 'mary' | 'john', a: Appearance, materials: { body: THREE.Material | null; hair: THREE.Material | null }, outfit: LoadedOutfit | null = null): Promise<boolean> {
  const bodyKit = await kitFor(body);
  if (!bodyKit) return false;
  // (v0.3.127 an outfit of the clothing library leaves her skin bare in its own places: its own skin mask, Trello 02.05-C)
  const kit = outfit ? kitForOutfit(bodyKit, outfit) : bodyKit;
  let wrapped = false;
  const male = body === 'john';
  const face = appearanceColours(a, male, browFromHair);
  // (v0.3.103, ported from the live branch's homeAppearance.ts dressLook: a body's own BREATHING or KICK copy is never
  //  wrapped itself -- its shader already calls the material it was made from, so wrapping the copy too would add the
  //  kit's lines twice; the material under it is wrapped, and the copies are made again over it: humanCharacter.ts
  //  refreshCopies / layBodyCopies)
  const source = (m: THREE.Material | null): THREE.Material | null => (m ? SHARED_OF.get(m) ?? m : null);
  materials = { body: source(materials.body), hair: source(materials.hair) };
  if (materials.body) {
    let w = wraps.get(materials.body);
    if (!w) { w = addAppearance(materials.body as THREE.MeshStandardMaterial, kit) as { set(c: unknown): void }; wraps.set(materials.body, w); wrapped = true; }
    w.set(face);
  }
  if (materials.hair && kit.hairBaked) {
    let w = wraps.get(materials.hair);
    const colour = kit.hairColours.find((c) => c.key === a.hair.colour) ?? null;
    if (!w && colour) { w = addHairColour(materials.hair as THREE.MeshStandardMaterial, kit) as { set(c: unknown): void }; wraps.set(materials.hair, w); wrapped = true; }
    w?.set(colour);
  }
  return wrapped;
}
