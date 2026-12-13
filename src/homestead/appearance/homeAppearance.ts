/* =====================================================================
   homestead/appearance/homeAppearance.ts — AURORA'S AND NATHAN'S EYES, BROWS, SKIN AND HAIR COLOUR IN THE HOMESTEAD
   (TOTL Homestead, 2026-12-13; Trello 02.01 "Simple character customization", the GDM agent's export kit).

   GDM v0.2.205 made appearance for its Mary and John with nothing baked again, and exported the same recipe for TOTL
   (exports/totl-legacy/appearance + totlAppearance.ts, copied here and to public/assets/characters/appearance/): a FACE
   MASK says which texels are her iris's outer colour, its inner ring and her brows, a SKIN MASK where her bare skin is;
   the shader moves each share from the colour baked to the one chosen. Her hair picture is redrawn on a new colour's
   ramp. All live, two small texture reads a pixel.

   WHERE IT IS KEPT: the character's own profile, `appearance.extra` (characters/profiles.ts: kept for these settings),
   in GDM's form: { eyes, brows, skin, hair: { style, colour }, height, width, shape } by the kit's keys. Not set: as
   made. So the arena (which does not read `extra` yet) and the Homestead look the same until the player chooses.

   HOW IT REACHES THE MODEL WITHOUT TOUCHING THE ARENA: TOTL's library shares one set of materials per palette colour
   between every character on a body (characters/library.ts `materials`). The Homestead asks for its own palette, the
   team's colour with its last digit moved by one (`homeAccent`: no eye can tell), so its set is the Homestead's alone;
   that set's body and hair materials are wrapped once (kept in `wrapped`), and a palette change, the live body's own
   copy (liveSkin.ts kickMaterial chains the shared one's shader) and every later visit find them wrapped already.

   WHAT NEEDS EXPORT WORK (not here): a hair STYLE (each style its own file, bound to TOTL's skeleton; Nathan's GLB has
   no hair at all, so his hair colour shows only in his brows), HEIGHT, WIDTH and BODY SHAPE (the builder's build as
   morph targets in the GLB), and her live body following them.
   ===================================================================== */
import * as THREE from 'three';
import { SHARED_OF } from '../../characters/live/skinBreath';
import type { HumanCharacter } from '../../characters/humanCharacter';
import { HUMAN_PALETTES, type HumanPalette } from '../../characters/humanMath';
import { characterUrl } from '../../pwa/deviceFiles';
import { addAppearance, addHairColour, loadAppearanceKit, type AppearanceColours, type AppearanceKit, type HairColourChoice } from './totlAppearance';

/** One choice of the kit (appearance.json): its key, name and colour(s). */
export interface ColourChoice { readonly key: string; readonly name: string; readonly colour: string; readonly inner?: string }
/** The kit's choices, read from appearance.json. */
export interface AppearanceChoices {
  readonly eyes: readonly ColourChoice[];
  readonly brows: readonly ColourChoice[];
  readonly skin: readonly ColourChoice[];
  readonly hair: readonly HairColourChoice[];
  /** the TOTL defaults (Aurora and Nathan Sterling, both with medium-to-dark brown hair) */
  readonly sterling: { readonly aurora: HomeLook; readonly nathan: HomeLook };
}
/** A look as kept in `appearance.extra` (GDM's form; keys of the kit's lists, 'own' as made). */
export interface HomeLook {
  eyes?: string;
  brows?: string;          // 'own', 'hair' (follow the hair colour), or a brow colour's key
  skin?: string;
  hair?: { style?: string; colour?: string };
  height?: number;
  width?: number;
  shape?: string;
}

/** The Homestead's own palette: the team's colour, its blue moved by one (its own material set; see the top). */
export function homeAccent(palette: HumanPalette | string): string {
  const hex = palette in HUMAN_PALETTES ? HUMAN_PALETTES[palette as HumanPalette].accent : palette;
  const c = new THREE.Color(hex);
  const b = Math.round(c.b * 255);
  c.b = (b >= 255 ? b - 1 : b + 1) / 255;
  return '#' + c.getHexString();
}

/** The material set's wraps: each wrapped once, ever (a later visit finds them). */
const wrapped = new WeakMap<THREE.Material, { body?: ReturnType<typeof addAppearance>; hair?: ReturnType<typeof addHairColour> }>();
const kits = new Map<'mary' | 'john', Promise<AppearanceKit | null>>();
let choices: Promise<AppearanceChoices | null> | null = null;

/** A body's kit (its masks and colours as baked), loaded once; null if its files cannot be had. */
function kitFor(body: 'mary' | 'john'): Promise<AppearanceKit | null> {
  let k = kits.get(body);
  if (!k) {
    const dir = `${import.meta.env.BASE_URL}assets/characters/`;
    k = loadAppearanceKit((file) => characterUrl(dir, file), body).catch(() => null);
    kits.set(body, k);
  }
  return k;
}

/** The kit's lists, loaded once. */
export function appearanceChoices(): Promise<AppearanceChoices | null> {
  choices ??= (async () => {
    try {
      const dir = `${import.meta.env.BASE_URL}assets/characters/`;
      const doc = await (await fetch(characterUrl(dir, 'appearance/appearance.json'))).json();
      const eyes = (doc.eyes as { key: string; name: string; outer: string; inner: string }[]).map((e) => ({ key: e.key, name: e.name, colour: e.outer, inner: e.inner }));
      return {
        eyes, brows: doc.brows, skin: doc.skin, hair: doc.hair.colours,
        sterling: { aurora: doc.defaults.aurora.appearance, nathan: doc.defaults.nathan.appearance },
      } as AppearanceChoices;
    } catch { return null; }
  })();
  return choices;
}

/** A look's colours by the kit's lists (any left out: as made). */
function coloursOf(look: HomeLook | undefined, c: AppearanceChoices): { face: AppearanceColours; hair: HairColourChoice | null } {
  const eye = c.eyes.find((e) => e.key === look?.eyes);
  const hair = c.hair.find((h) => h.key === look?.hair?.colour) ?? null;
  const brow = look?.brows === 'hair' ? (hair ? hair.brows : null) : c.brows.find((b) => b.key === look?.brows)?.colour ?? null;
  const skin = c.skin.find((s) => s.key === look?.skin)?.colour ?? null;
  return { face: { eyesOuter: eye?.colour ?? null, eyesInner: eye?.inner ?? null, brows: brow, skin }, hair };
}

/**
 * THE HOMESTEAD'S MATERIAL SET WRAPPED, before its character is made (so her live body's own copy, made from the shared
 * body material as she is made, takes the wrap too). `asset` is the library's body (library.ts HumanAsset).
 */
export async function prepareLooks(asset: { materials(palette: string): Map<string, THREE.Material> }, accent: string, body: 'mary' | 'john'): Promise<void> {
  const kit = await kitFor(body);
  if (!kit) return;
  const set = asset.materials(accent);
  for (const name of ['body', 'hair'] as const) {
    const m = set.get(name) as THREE.MeshStandardMaterial | undefined;
    if (!m) continue;
    let w = wrapped.get(m);
    if (!w) { w = {}; wrapped.set(m, w); }
    if (name === 'body') w.body ??= addAppearance(m, kit);
    else if (kit.hairBaked) w.hair ??= addHairColour(m, kit);
  }
}

/**
 * Lays a look on one Homestead character, live: its current body and hair materials (the Homestead's own set, already
 * made by its palette) wrapped if they are not yet, then set. Call again after a palette change (the set changes).
 */
export async function dressLook(ch: HumanCharacter, body: 'mary' | 'john', look: HomeLook | undefined): Promise<void> {
  const [kit, c] = await Promise.all([kitFor(body), appearanceChoices()]);
  if (!kit || !c) return;
  const { face, hair } = coloursOf(look, c);
  const seen = new Set<THREE.Material>();
  ch.root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const name = (mesh.userData.materialName as string | undefined) ?? (mesh.material as THREE.Material).name;
    if (name !== 'body' && name !== 'hair') return;
    // (v0.3.103: a body's own breathing or kick copy is patched through the shared material it was made from: its
    //  shader already calls that one's, so patching the copy too would add the lines twice)
    const m = (SHARED_OF.get(mesh.material as THREE.Material) ?? mesh.material) as THREE.MeshStandardMaterial;
    if (seen.has(m)) return;
    seen.add(m);
    let w = wrapped.get(m);
    if (!w) { w = {}; wrapped.set(m, w); }
    if (name === 'body') { w.body ??= addAppearance(m, kit); w.body.set(face); }
    else if (kit.hairBaked) { w.hair ??= addHairColour(m, kit); w.hair.set(hair); }
  });
}

/** A random look from the kit's lists (eyes, skin, a natural hair colour, brows following it). */
export function randomLook(c: AppearanceChoices, rng: () => number = Math.random): HomeLook {
  const pick = <T>(a: readonly T[]): T => a[Math.floor(rng() * a.length)];
  const natural = c.hair.filter((h) => !['burgundy', 'pink', 'teal', 'purple'].includes(h.key));
  return { eyes: pick(c.eyes).key, skin: pick(c.skin).key, brows: 'hair', hair: { colour: pick(natural).key } };
}
