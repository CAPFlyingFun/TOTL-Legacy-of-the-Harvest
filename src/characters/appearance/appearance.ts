/* =====================================================================
   v0.3.103 ONE APPEARANCE FOR EACH CHARACTER, EVERYWHERE (Joshua, 2026-12-13: "Finish integrating GDM's character
   customization features, including Nathan's hair, hairstyles, hair colors, eyes, brows, skin, height, width, body
   shapes and the additional CCBS controls. Consolidate character customization so appearances remain consistent
   throughout the entire game.")
   ---------------------------------------------------------------------
   GDM v0.2.205's `heroine/looks/appearance.ts` and `looks/hairChoices.ts`, ported (pure: no three.js, no DOM). One
   record a character, kept in its profile (characters/profiles.ts `appearance.extra`) in GDM's own form:

     { hair: { style, colour }, eyes, brows, skin, height, width, shape }

   and read by everything that draws them: the arena, pre-battle, results and the Homestead (characterLook.ts lays it on
   a HumanCharacter). Settings → My Characters is the one editor (ui/appearanceEditor.ts).

   'own' anywhere: that part as the GLB was made (Aurora's wavy low ponytail as baked into mary.glb, her hazel eyes and
   fair skin; Nathan's blue-gray eyes). A profile with NO record shows its character AS MADE (`madeLook`): every part
   its own, except Nathan, who has hair by default (Joshua, Trello 02.01: "Nathan should have hair by default"): GDM's
   side part, dark brown (TOTL_DEFAULTS).
   ===================================================================== */
import { roleOf } from '../outfits/outfitRoles';
import { HAIR_COLOURS } from '@ccbs/sarahlab/hairColours';
import type { CharacterId } from '../profiles';

/** The part as it was made. */
export const OWN = 'own';

/** An eye colour: the iris's outer colour and the ring round its pupil, sRGB. (GDM EYE_COLOURS) */
export interface EyeColour { readonly key: string; readonly name: string; readonly outer: string; readonly inner: string }
export const EYE_COLOURS: readonly EyeColour[] = Object.freeze([
  { key: 'dark-brown', name: 'Dark brown', outer: '#2e1c12', inner: '#1e120b' },
  { key: 'brown', name: 'Brown', outer: '#5a3820', inner: '#3a2412' },
  { key: 'amber', name: 'Amber', outer: '#9a6a28', inner: '#c79a4a' },
  { key: 'hazel', name: 'Hazel', outer: '#6c7a42', inner: '#bf8f45' },
  { key: 'green', name: 'Green', outer: '#4a7a46', inner: '#8fa25a' },
  { key: 'blue', name: 'Blue', outer: '#3f74b0', inner: '#87acd6' },
  { key: 'blue-gray', name: 'Blue-gray', outer: '#7f97a6', inner: '#8c9092' },
  { key: 'gray', name: 'Gray', outer: '#868c92', inner: '#a8adb2' },
].map((c) => Object.freeze(c)));

/** A colour on offer for brows or skin. */
export interface ColourChoice { readonly key: string; readonly name: string; readonly colour: string }
/** BROWS of their own colour. 'hair' follows the hair (the builder's `browFromHair`); 'own' is as baked. (GDM BROW_COLOURS) */
export const BROW_COLOURS: readonly ColourChoice[] = Object.freeze([
  { key: 'black', name: 'Black', colour: '#141214' },
  { key: 'dark-brown', name: 'Dark brown', colour: '#2e1d13' },
  { key: 'brown', name: 'Brown', colour: '#4a2f1f' },
  { key: 'light-brown', name: 'Light brown', colour: '#6e5038' },
  { key: 'auburn', name: 'Auburn', colour: '#5e2a17' },
  { key: 'blonde', name: 'Blonde', colour: '#8f7450' },
  { key: 'gray', name: 'Gray', colour: '#6f6f72' },
].map((c) => Object.freeze(c)));
export const BROWS_FROM_HAIR = 'hair';

/** SKIN TONES, light to deep. (GDM SKIN_TONES) */
export const SKIN_TONES: readonly ColourChoice[] = Object.freeze([
  { key: 'porcelain', name: 'Porcelain', colour: '#f2d3c4' },
  { key: 'fair', name: 'Fair', colour: '#e4b5a5' },
  { key: 'light', name: 'Light', colour: '#d9a988' },
  { key: 'medium', name: 'Medium', colour: '#c4906a' },
  { key: 'olive', name: 'Olive', colour: '#b08760' },
  { key: 'tan', name: 'Tan', colour: '#9c6c48' },
  { key: 'brown', name: 'Brown', colour: '#7a4f35' },
  { key: 'deep', name: 'Deep', colour: '#583626' },
].map((c) => Object.freeze(c)));

/** The builder's five build profiles (ccbs actor/bodyBuild.ts BUILD_PROFILES), by id. */
export const BODY_SHAPES: readonly { readonly key: string; readonly name: string }[] = Object.freeze([
  { key: 'hourglass', name: 'Hourglass' },
  { key: 'pear', name: 'Pear' },
  { key: 'apple', name: 'Apple' },
  { key: 'rectangle', name: 'Rectangle' },
  { key: 'invertedTriangle', name: 'Inverted triangle' },
].map((s) => Object.freeze(s)));

/** GAME TUNING (GDM): height ±12 cm, width ±10 steps, so seats, beds and doors made for the bodies still fit. */
export const HEIGHT_RANGE = Object.freeze({ min: -12, max: 12, step: 1 });
export const WIDTH_RANGE = Object.freeze({ min: -10, max: 10, step: 1 });
/** Per WIDTH step: shoulders in cm, waist and hips in % (GDM WIDTH_PER_STEP). */
export const WIDTH_PER_STEP = Object.freeze({ shoulders: 0.3, waist: 1.2, hips: 1.0 });

// ---- hair (GDM looks/hairChoices.ts) ----

/** A hairstyle on offer: its key (what is kept), its name, the builder's style id, and whether its file is from HIS folder. */
export interface HairStyleChoice { readonly key: string; readonly name: string; readonly style: string; readonly his: boolean }
/** Her six (GDM MARY_HAIR_STYLES: "All hairstyles - no bald"). 'own' is her wavy low ponytail as baked into mary.glb. */
export const FEMALE_HAIR_STYLES: readonly HairStyleChoice[] = Object.freeze([
  { key: 'ponytail', name: 'Ponytail', style: 'ponytail', his: false },
  { key: 'wavy-ponytail', name: 'Wavy low ponytail', style: 'wavy-ponytail', his: false },
  { key: 'long-loose', name: 'Long loose hair', style: 'long-loose', his: false },
  { key: 'braid', name: 'Braid', style: 'braid', his: false },
  { key: 'high-bun', name: 'High bun', style: 'high-bun', his: false },
  { key: 'bob', name: 'Bob', style: 'bob', his: false },
].map((s) => Object.freeze(s)));
/** His six (GDM JOHN_HAIR_STYLES). 'own' is the GLB's: bald. */
export const MALE_HAIR_STYLES: readonly HairStyleChoice[] = Object.freeze([
  { key: 'crew', name: 'Crew cut', style: 'crew', his: true },
  { key: 'buzz', name: 'Buzz cut', style: 'buzz', his: true },
  { key: 'side-part', name: 'Side part', style: 'side-part', his: true },
  { key: 'slicked-back', name: 'Slicked back', style: 'slicked-back', his: true },
  { key: 'curly-top', name: 'Curly top', style: 'curly-top', his: true },
  { key: 'man-bun', name: 'Man bun', style: 'man-bun', his: true },
].map((s) => Object.freeze(s)));
export const hairStylesOf = (male: boolean): readonly HairStyleChoice[] => (male ? MALE_HAIR_STYLES : FEMALE_HAIR_STYLES);
export const hairStyleOf = (key: string | null | undefined, male: boolean): HairStyleChoice | null => hairStylesOf(male).find((s) => s.key === key) ?? null;

/** The builder's sixteen swatches (natural twelve, then four bright). */
export interface HairColourChoice { readonly key: string; readonly name: string; readonly colour: string }
export const HAIR_COLOUR_CHOICES: readonly HairColourChoice[] = Object.freeze(HAIR_COLOURS.map((c) => Object.freeze({ key: c.id, name: c.name, colour: c.colour })));
export const hairColourOf = (key: string | null | undefined): string | null => HAIR_COLOUR_CHOICES.find((c) => c.key === key)?.colour ?? null;
/** Her hair as baked into mary.glb (public/assets/characters/appearance/appearance.json `bodies.mary.hairBaked.colour`). */
export const FEMALE_OWN_HAIR_COLOUR = '#4e2716';
/** His hair's colour when a style is chosen and no colour (GDM JOHN_OWN_HAIR_COLOUR: the dark brown his head was saved with). */
export const MALE_OWN_HAIR_COLOUR = '#2b211c';

// ---- the record ----

export interface Appearance {
  readonly hair: { readonly style: string; readonly colour: string };
  readonly eyes: string;
  readonly brows: string;
  readonly skin: string;
  readonly height: number;
  readonly width: number;
  readonly shape: string;
  /**
   * v0.3.129 THE OUTFITS WORN (Trello 02.05-C; Joshua, 2026-12-16): one AT HOME (the Homestead) and one IN COMBAT (the
   * arena). Each is an outfit of the clothing library by its folder (characters/outfits/outfitRoles.ts says which are
   * home and which combat), 'own' (the built-in suit her body was made in) or 'random' (one of that kind kept on the
   * device, picked again each day or each visit: `outfitRandom`). An outfit not kept on the device is not worn: she wears
   * her built-in suit. (v0.3.127's single `outfit` is read into the kind it is.)
   */
  readonly home: string;
  readonly combat: string;
  readonly outfitRandom: OutfitRandom;
}

/** Every part as made. */
export const APPEARANCE_OWN: Appearance = Object.freeze({
  hair: Object.freeze({ style: OWN, colour: OWN }),
  eyes: OWN, brows: OWN, skin: OWN, height: 0, width: 0, shape: OWN, home: OWN, combat: OWN, outfitRandom: 'day',
});

/**
 * TOTL'S MAIN COUPLE, ⭐ (GDM TOTL_DEFAULTS, exports/totl-legacy/appearance.json `defaults`), with one change for TOTL
 * (the owner, 2026-12-13: "Aurora's default is her current baked look, wavy low ponytail"): her hair STYLE is her own
 * (the baked wavy low ponytail), coloured chestnut as GDM chose; GDM's own pick for her was long loose hair.
 */
export const STERLING_DEFAULTS: Readonly<Record<'aurora' | 'nathan', Appearance>> = Object.freeze({
  aurora: Object.freeze({ hair: Object.freeze({ style: OWN, colour: 'chestnut' }), eyes: 'green', brows: BROWS_FROM_HAIR, skin: 'light', height: 2, width: 0, shape: OWN, home: OWN, combat: OWN, outfitRandom: 'day' }),
  nathan: Object.freeze({ hair: Object.freeze({ style: 'side-part', colour: 'dark-brown' }), eyes: 'brown', brows: BROWS_FROM_HAIR, skin: 'medium', height: 3, width: 1, shape: OWN, home: OWN, combat: OWN, outfitRandom: 'day' }),
});

/** Nathan's hair by default (TOTL_DEFAULTS' side part, dark brown), the rest as made. */
const NATHAN_MADE: Appearance = Object.freeze({ ...APPEARANCE_OWN, hair: Object.freeze({ style: 'side-part', colour: 'dark-brown' }), brows: BROWS_FROM_HAIR });
/**
 * v0.3.104 JERRY'S HAIR BY DEFAULT (the owner, 2026-12-13: "Give Jerry a different default hairstyle from Nathan,
 * perhaps a dark crew cut"): the builder's crew cut (GDM JOHN_HAIR_STYLES 'crew', the shortest of his six bar the
 * buzz), in the kit's black (#1c1b1d), so the two men never read alike across a field; brows follow it, as Nathan's do.
 * Its files ship with John's, as Nathan's side part does (vite.config.ts): Jerry plays in every 2v2 and in a 1v1 with
 * Nathan.
 */
const JERRY_MADE: Appearance = Object.freeze({ ...APPEARANCE_OWN, hair: Object.freeze({ style: 'crew', colour: 'black' }), brows: BROWS_FROM_HAIR });

/** A character AS MADE (no record kept): every part its own, Nathan with his side part, Jerry with his crew cut. */
export function madeLook(id: CharacterId | string | undefined): Appearance {
  return id === 'sterling-nathan' ? NATHAN_MADE : id === 'gray-jerry' ? JERRY_MADE : APPEARANCE_OWN;
}
/** ⭐ for a character: the Sterlings' TOTL defaults; the Grays have none (as made: Jerry's crew cut). */
export function starLook(id: CharacterId | string | undefined): Appearance {
  return id === 'sterling-nathan' ? STERLING_DEFAULTS.nathan : id === 'sterling-aurora' ? STERLING_DEFAULTS.aurora : madeLook(id);
}

const clampTo = (v: unknown, r: { min: number; max: number }): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? Math.min(r.max, Math.max(r.min, Math.round(n))) : 0;
};
/** v0.3.129 how 'random' picks: again each (real) day, or each visit (arriving home, starting a match) */
export type OutfitRandom = 'day' | 'visit';
export const RANDOM_OUTFIT = 'random';
/** Where a character is: at home (the Homestead) or in combat (the arena). */
export type OutfitPlace = 'home' | 'combat';
/** v0.3.127 an outfit's folder for this body ('Female/...' hers, 'Male/...' his), or 'own'. */
export const outfitFolderOk = (v: unknown, male: boolean): v is string =>
  typeof v === 'string' && new RegExp(`^${male ? 'Male' : 'Female'}/[A-Za-z0-9][A-Za-z0-9-]*$`).test(v);
/** What an appearance wears at a place: an outfit's folder, 'random', or null (her built-in suit). */
export function outfitOf(a: Appearance | null | undefined, male: boolean, place: OutfitPlace): string | null {
  const v = a ? (place === 'home' ? a.home : a.combat) : null;
  if (v === RANDOM_OUTFIT) return v;
  return outfitFolderOk(v, male) && roleOf(v) === place ? v : null;
}
/** v0.3.127's one outfit, if it is of this kind and nothing newer was chosen for that kind */
const legacy = (r: { outfit?: unknown; home?: unknown; combat?: unknown }, place: OutfitPlace): string | undefined => {
  const now = place === 'home' ? r.home : r.combat;
  return (now === undefined || now === OWN) && typeof r.outfit === 'string' && roleOf(r.outfit) === place ? r.outfit : undefined;
};
const outfitChoice = (v: unknown, male: boolean, place: OutfitPlace): string =>
  v === RANDOM_OUTFIT ? v : outfitFolderOk(v, male) && roleOf(v) === place ? v : OWN;
const keyIn = (v: unknown, list: readonly { key: string }[], extra: readonly string[]): string =>
  (typeof v === 'string' && (extra.includes(v) || list.some((c) => c.key === v)) ? v : OWN);

/** Any record brought into range for a body (GDM cleanAppearance): an unknown part is its own, a number held to its range. */
export function cleanAppearance(raw: unknown, male: boolean): Appearance {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Appearance | 'outfit', unknown>>;   // ('outfit': v0.3.127's)
  const hair = (r.hair && typeof r.hair === 'object' ? r.hair : {}) as { style?: unknown; colour?: unknown };
  return Object.freeze({
    hair: Object.freeze({
      style: typeof hair.style === 'string' && hairStyleOf(hair.style, male) ? hair.style : OWN,
      colour: typeof hair.colour === 'string' && hairColourOf(hair.colour) ? hair.colour : OWN,
    }),
    eyes: keyIn(r.eyes, EYE_COLOURS, [OWN]),
    brows: keyIn(r.brows, BROW_COLOURS, [OWN, BROWS_FROM_HAIR]),
    skin: keyIn(r.skin, SKIN_TONES, [OWN]),
    height: clampTo(r.height, HEIGHT_RANGE),
    width: clampTo(r.width, WIDTH_RANGE),
    shape: keyIn(r.shape, BODY_SHAPES, [OWN]),
    // (v0.3.127's one outfit goes to the kind it is; one not offered any more is her built-in suit)
    home: outfitChoice(legacy(r, 'home') ?? r.home, male, 'home'),
    combat: outfitChoice(legacy(r, 'combat') ?? r.combat, male, 'combat'),
    outfitRandom: r.outfitRandom === 'visit' ? 'visit' : 'day',
  });
}

/**
 * THE LOOK A PROFILE SHOWS: its kept record (`appearance.extra`), or AS MADE when it has none (an old save, or ↺). A
 * part the record does not name is as made (v0.3.102's Homestead kept only the colours it offered: Nathan keeps his
 * side part); a part it names 'own' is that part as the GLB has it (Nathan bald, if chosen).
 */
export function appearanceOfProfile(p: { readonly id: string; readonly base: 'male' | 'female'; readonly appearance: { readonly extra?: Record<string, unknown> } }): Appearance {
  const extra = p.appearance.extra, made = madeLook(p.id);
  if (!extra || typeof extra !== 'object' || !Object.keys(extra).length) return made;
  const e = extra as Partial<Record<keyof Appearance, unknown>>;
  const hair = (e.hair && typeof e.hair === 'object' ? e.hair : {}) as Record<string, unknown>;
  return cleanAppearance({ ...made, ...e, hair: { ...made.hair, ...hair } }, p.base === 'male');
}

/** The record as kept in a profile (plain JSON). */
export function toExtra(a: Appearance): Record<string, unknown> {
  return { hair: { style: a.hair.style, colour: a.hair.colour }, eyes: a.eyes, brows: a.brows, skin: a.skin, height: a.height, width: a.width, shape: a.shape, home: a.home, combat: a.combat, outfitRandom: a.outfitRandom };
}

/** 🎲 (GDM randomAppearance): a style and natural colour of hair, eyes, brows following the hair, a skin tone, and a
 *  height, width and shape near the middle. */
export function randomAppearance(male: boolean, random: () => number = Math.random): Appearance {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length) % list.length];
  const spread = (r: { min: number; max: number }, share: number): number => Math.round(((random() + random()) / 2 - 0.5) * 2 * r.max * share);
  return cleanAppearance({
    hair: { style: pick(hairStylesOf(male)).key, colour: pick(HAIR_COLOUR_CHOICES.slice(0, 12)).key },
    eyes: pick(EYE_COLOURS).key,
    brows: BROWS_FROM_HAIR,
    skin: pick(SKIN_TONES).key,
    height: spread(HEIGHT_RANGE, 0.8),
    width: spread(WIDTH_RANGE, 0.7),
    shape: random() < 0.4 ? OWN : pick(BODY_SHAPES).key,
  }, male);
}

/** The hair worn: the builder's style (null: the GLB's own hair, baked or bald) and its colour ('#rrggbb'; null as baked). */
export interface HairWorn { readonly style: HairStyleChoice | null; readonly colour: string | null }
export function hairWorn(a: Appearance, male: boolean): HairWorn {
  const style = hairStyleOf(a.hair.style, male), colour = hairColourOf(a.hair.colour);
  // (a style chosen with no colour: the colour the body was made with; his GLB has none, so GDM's dark brown)
  return { style, colour: colour ?? (style ? (male ? MALE_OWN_HAIR_COLOUR : FEMALE_OWN_HAIR_COLOUR) : null) };
}

/** What the face and skin shader is told ('#rrggbb', null: as baked). `browsFromHair` is the builder's rule. */
export interface AppearanceColours { readonly eyesOuter: string | null; readonly eyesInner: string | null; readonly brows: string | null; readonly skin: string | null }
export function appearanceColours(a: Appearance, male: boolean, browsFromHair: (hair: string) => string): AppearanceColours {
  const eye = EYE_COLOURS.find((c) => c.key === a.eyes) ?? null;
  // (brows following the hair follow the hair WORN: Nathan's side part's dark brown with no colour chosen too)
  const hairColour = hairColourOf(a.hair.colour) ?? (hairStyleOf(a.hair.style, male) ? (male ? MALE_OWN_HAIR_COLOUR : FEMALE_OWN_HAIR_COLOUR) : null);
  const brows = a.brows === BROWS_FROM_HAIR ? (hairColour ? browsFromHair(hairColour) : null) : (BROW_COLOURS.find((c) => c.key === a.brows)?.colour ?? null);
  return Object.freeze({ eyesOuter: eye?.outer ?? null, eyesInner: eye?.inner ?? null, brows, skin: SKIN_TONES.find((c) => c.key === a.skin)?.colour ?? null });
}

/** The builder's build controls an appearance asks for (height cm, shoulders cm, waist %, hips %), or null: as made. (GDM) */
export type BuildControls = Readonly<{ height: number; shoulders: number; waist: number; hips: number }>;
export function appearanceBuild(a: Appearance, profiles: readonly { id: string; values: Readonly<Record<string, number | undefined>> }[]): BuildControls | null {
  const profile = profiles.find((p) => p.id === a.shape)?.values ?? {};
  const shoulders = (profile.shoulders ?? 0) + a.width * WIDTH_PER_STEP.shoulders;
  const waist = (profile.waist ?? 0) + a.width * WIDTH_PER_STEP.waist;
  const hips = (profile.hips ?? 0) + a.width * WIDTH_PER_STEP.hips;
  if (!a.height && !shoulders && !waist && !hips) return null;
  return Object.freeze({ height: a.height, shoulders, waist, hips });
}
/** A short key for a build ('' as made): whether a body already has it, and its kept live shapes' key. (GDM buildKeyOf) */
export const buildKeyOf = (b: BuildControls | null): string => (b ? `h${b.height}|s${b.shoulders.toFixed(2)}|w${b.waist.toFixed(2)}|p${b.hips.toFixed(2)}` : '');

/**
 * THE BODY'S SIZE IN THE SIM (the owner: "if the body is bigger or smaller the skin and collisions need to adapt";
 * no damage hitboxes). How much wider (its circle's radius, metres) and taller (metres) a build makes a body: half its
 * shoulders' change across (the torso circle is half the shoulders plus the arms at the sides), and its height.
 * Waist and hips are inside that circle and leave it alone. GAME TUNING.
 */
export function buildSize(b: BuildControls | null): { readonly radius: number; readonly height: number } {
  if (!b) return { radius: 0, height: 0 };
  return { radius: b.shoulders / 100 / 2 + Math.max(0, b.hips) * 0.0006, height: b.height / 100 };
}
