/* =====================================================================
   v0.3.89 CHARACTER PROFILES (Trello 03.01 / 03.03, Joshua 2026-12-12).
   ---------------------------------------------------------------------
   The four recurring characters, each with a PERMANENT internal id that
   never changes with their name, look, team, roster place or who controls
   them:

     sterling-nathan  Nathan Sterling   the player's male character
     sterling-aurora  Aurora Sterling   the player's female character
     gray-jerry       Jerry Gray        the rival male character
     gray-sue         Sue Gray          the rival female character

   The Sterlings always play for the team the player picks, the Grays for
   the other; only their team colours change. Every name shown anywhere
   (HUD, switch button, pre-battle, results, later the story) comes from
   here. The Sterlings' looks are the player's to change (Profile → My
   Characters; v0.3.90: appearance only, no renaming for now), with "restore default appearance" that leaves the
   identity (and later skills and progression) alone.

   A look's BASE is the Character Builder's male or female body (TOTL draws
   them with the GDM-made models; their GDM names are never shown).
   `appearance.extra` is kept for the GDM agent's appearance settings (hair,
   eyes, brows, skin, height, width, build: Trello 02.01), stored as given,
   so nothing here duplicates that work.

   Saved on this device ('totl-characters-v1').
   ===================================================================== */
import type { HumanId } from './library';
import { onCareerScope, scopedKey, SCOPED_NAMES } from '../career/league/careerScope';

export type CharacterId = 'sterling-nathan' | 'sterling-aurora' | 'gray-jerry' | 'gray-sue';
export type BodyBase = 'male' | 'female';

export interface Appearance {
  /** pregnancy on/off (female) */
  pregnant: boolean;
  /** belly 0–200 % in 1 % steps (female) */
  belly: number;
  /**
   * v0.3.103 THE APPEARANCE (GDM's form: { hair: { style, colour }, eyes, brows, skin, height, width, shape }; Trello
   * 02.01): characters/appearance/appearance.ts reads it (`appearanceOfProfile`). Absent: the character as made.
   */
  extra?: Record<string, unknown>;
}

export interface CharacterProfile {
  readonly id: CharacterId;
  name: string;
  readonly family: 'sterling' | 'gray';
  readonly base: BodyBase;
  appearance: Appearance;
}

export const CHARACTER_IDS: readonly CharacterId[] = ['sterling-nathan', 'sterling-aurora', 'gray-jerry', 'gray-sue'];
/** the player's two (always on the team the player picks) */
export const STERLINGS: readonly CharacterId[] = ['sterling-nathan', 'sterling-aurora'];
/** the rivals (always the other team) */
export const GRAYS: readonly CharacterId[] = ['gray-jerry', 'gray-sue'];

const DEFAULT_LOOK: Appearance = { pregnant: false, belly: 0 };
export const PROFILE_DEFAULTS: Readonly<Record<CharacterId, CharacterProfile>> = {
  'sterling-nathan': { id: 'sterling-nathan', name: 'Nathan Sterling', family: 'sterling', base: 'male', appearance: { ...DEFAULT_LOOK } },
  'sterling-aurora': { id: 'sterling-aurora', name: 'Aurora Sterling', family: 'sterling', base: 'female', appearance: { ...DEFAULT_LOOK } },
  'gray-jerry': { id: 'gray-jerry', name: 'Jerry Gray', family: 'gray', base: 'male', appearance: { ...DEFAULT_LOOK } },
  'gray-sue': { id: 'gray-sue', name: 'Sue Gray', family: 'gray', base: 'female', appearance: { ...DEFAULT_LOOK } },
};

const KEY = 'totl-characters-v1';
/** v0.3.119 the looks of the career being played are its own ('totl-career-<slot>-characters': career/league/careerScope.ts);
 *  the menus and Test Battle keep the global key */
const keyNow = (): string => scopedKey(KEY, SCOPED_NAMES.looks);
const clampBelly = (v: unknown): number => Math.max(0, Math.min(200, Math.round(Number(v) || 0)));
const isId = (v: unknown): v is CharacterId => typeof v === 'string' && (CHARACTER_IDS as readonly string[]).includes(v);

/** The base body's model in TOTL (the GDM-made female / male bodies). */
export const modelOf = (base: BodyBase): HumanId => (base === 'female' ? 'mary' : 'john');

function clean(id: CharacterId, v: unknown): CharacterProfile {
  const d = PROFILE_DEFAULTS[id], o = (v && typeof v === 'object' ? v : {}) as Partial<CharacterProfile>;
  const a = (o.appearance && typeof o.appearance === 'object' ? o.appearance : {}) as Partial<Appearance>;
  // (v0.3.90 Joshua: no renaming for now: the names are the characters' own)
  const name = d.name;
  const appearance: Appearance = { pregnant: d.base === 'female' && !!a.pregnant, belly: d.base === 'female' ? clampBelly(a.belly) : 0 };
  if (a.extra && typeof a.extra === 'object') appearance.extra = { ...a.extra };
  return { id, family: d.family, base: d.base, name, appearance };
}

/** Every profile as saved (defaults for anything missing). */
export function loadProfiles(): Record<CharacterId, CharacterProfile> {
  let raw: Record<string, unknown> = {};
  try { const s = localStorage.getItem(keyNow()); if (s) raw = JSON.parse(s) as Record<string, unknown>; } catch { /* defaults */ }
  return Object.fromEntries(CHARACTER_IDS.map(id => [id, clean(id, raw[id])])) as Record<CharacterId, CharacterProfile>;
}

/**
 * v0.3.103 ONE APPEARANCE EVERYWHERE: everyone who draws the characters (the arena's HumanUnits, the Homestead) hears
 * each save, so a change made in one place shows in every other (Settings → My Characters is the one editor).
 */
const listeners = new Set<(p: Record<CharacterId, CharacterProfile>) => void>();
export function onProfilesSaved(cb: (p: Record<CharacterId, CharacterProfile>) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

// (v0.3.119 a career opened or left: everyone drawing the characters takes that career's looks, as after a save)
onCareerScope(() => {
  const p = loadProfiles();
  for (const cb of [...listeners]) { try { cb(p); } catch (e) { console.error('[profiles]', e); } }
});

export function saveProfiles(p: Record<CharacterId, CharacterProfile>): void {
  try { localStorage.setItem(keyNow(), JSON.stringify(p)); } catch { /* no storage */ }
  for (const cb of [...listeners]) { try { cb(p); } catch (e) { console.error('[profiles]', e); } }
}

/** Change one's look (only what is given). */
export function setAppearance(p: Record<CharacterId, CharacterProfile>, id: CharacterId, a: Partial<Appearance>): void {
  p[id] = clean(id, { ...p[id], appearance: { ...p[id].appearance, ...a } });
  saveProfiles(p);
}

/** Restore one's DEFAULT APPEARANCE: the look only (name and identity, later skills and progression, are kept). */
export function restoreAppearance(p: Record<CharacterId, CharacterProfile>, id: CharacterId): void {
  p[id] = { ...p[id], appearance: { ...PROFILE_DEFAULTS[id].appearance } };
  saveProfiles(p);
}

/** The first name (for tight places: the switch button). */
export const firstName = (p: CharacterProfile): string => p.name.split(/\s+/)[0] || p.name;

/**
 * WHO PLAYS IN A COMPETITION, by roster place (orange-1, orange-2, lettuce-1, lettuce-2). The Sterlings take the
 * player's team, the Grays the other. 1v1: the Sterling the player picks, against the Gray of the same base (Nathan vs
 * Jerry, Aurora vs Sue). 2v2: both Sterlings (the one picked to control first takes place 1) against both Grays (the
 * same base as place 1 first).
 */
export function castFor(format: '1v1' | '2v2', pick: CharacterId, yourTeam: 'orange' | 'lettuce' = 'orange'): Record<string, CharacterId> {
  const me = (STERLINGS as readonly string[]).includes(pick) ? pick : 'sterling-aurora';
  const mate: CharacterId = me === 'sterling-aurora' ? 'sterling-nathan' : 'sterling-aurora';
  const rival: CharacterId = me === 'sterling-aurora' ? 'gray-sue' : 'gray-jerry';
  const rivalMate: CharacterId = rival === 'gray-sue' ? 'gray-jerry' : 'gray-sue';
  const them = yourTeam === 'orange' ? 'lettuce' : 'orange';
  const cast: Record<string, CharacterId> = { [`${yourTeam}-1`]: me, [`${them}-1`]: rival };
  if (format === '2v2') { cast[`${yourTeam}-2`] = mate; cast[`${them}-2`] = rivalMate; }
  return cast;
}

export { isId as isCharacterId };
