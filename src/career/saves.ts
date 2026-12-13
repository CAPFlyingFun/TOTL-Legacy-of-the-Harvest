/* v0.3.101 CAREER SAVES (Phase 1): three independent career slots, each its own localStorage key
   (totl-career-1, totl-career-2, totl-career-3), as versioned JSON.

   KEEPING EXISTING PROGRESS SAFE: this module only ever reads or writes the three totl-career-N keys. It never
   touches 'tovl-shell-v1' (gems, coins, XP, research, settings), the upgrades, looks, training ('gdm.training.*'),
   vitals ('tovl-vitals*'), HUD layouts, 'totl-pace-cap' or anything else. Upgrades stay global for now.

   Pure functions over a Storage-like store (tests pass an in-memory one); every read and write is in try/catch, so a
   private window, a full disk or a damaged save never throws into the menu. */

export const CAREER_SLOTS = [1, 2, 3] as const;
export type CareerSlot = (typeof CAREER_SLOTS)[number];
export const CAREER_SAVE_VERSION = 1;
export const CAREER_NAME_MAX = 24;

export type Season = 'spring' | 'summer' | 'fall' | 'winter';

/** One career save (version 1). Day / season / year are placeholders until the farm (Phase 2) moves time on. */
export interface CareerSave {
  version: 1;
  slot: CareerSlot;
  /** the farm's name (typed on New Game) */
  name: string;
  /** ISO dates */
  created: string;
  lastPlayed: string;
  /** total seconds played in this career */
  playSeconds: number;
  day: number;
  season: Season;
  year: number;
}

/** What the saves need from localStorage (tests pass an in-memory one). */
export type CareerStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const careerKey = (slot: CareerSlot): string => `totl-career-${slot}`;
export const isCareerSlot = (n: unknown): n is CareerSlot => n === 1 || n === 2 || n === 3;

function defaultStore(): CareerStore | null {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

/** A farm name as typed: spaces tidied, at most CAREER_NAME_MAX characters ('' = nothing usable). */
export function cleanFarmName(raw: string): string {
  return String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, CAREER_NAME_MAX).trim();
}

const SEASONS: readonly Season[] = ['spring', 'summer', 'fall', 'winter'];

/** Read one slot; null when it is empty, unreadable or not a career save. */
export function readCareer(slot: CareerSlot, store: CareerStore | null = defaultStore()): CareerSave | null {
  if (!store) return null;
  try {
    const raw = store.getItem(careerKey(slot));
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<CareerSave> | null;
    if (!s || typeof s !== 'object' || typeof s.version !== 'number' || typeof s.name !== 'string') return null;
    // (a newer version written by a later build: shown as it is, the fields this build knows filled in)
    return {
      ...(s as CareerSave),
      slot,
      name: s.name,
      created: typeof s.created === 'string' ? s.created : new Date(0).toISOString(),
      lastPlayed: typeof s.lastPlayed === 'string' ? s.lastPlayed : (typeof s.created === 'string' ? s.created : new Date(0).toISOString()),
      playSeconds: Number.isFinite(s.playSeconds) ? Math.max(0, Number(s.playSeconds)) : 0,
      day: Number.isFinite(s.day) ? Number(s.day) : 1,
      season: SEASONS.includes(s.season as Season) ? (s.season as Season) : 'spring',
      year: Number.isFinite(s.year) ? Number(s.year) : 1
    };
  } catch { return null; }
}

/** All three slots, in order (null = empty). */
export function listCareers(store: CareerStore | null = defaultStore()): (CareerSave | null)[] {
  return CAREER_SLOTS.map(slot => readCareer(slot, store));
}

function write(save: CareerSave, store: CareerStore | null): boolean {
  if (!store) return false;
  try { store.setItem(careerKey(save.slot), JSON.stringify(save)); return true; } catch { return false; }
}

/** New Game: a fresh career in an EMPTY slot (an occupied slot is never overwritten; delete it first). */
export function createCareer(slot: CareerSlot, rawName: string, now: Date = new Date(), store: CareerStore | null = defaultStore()): CareerSave | null {
  const name = cleanFarmName(rawName);
  if (!name || readCareer(slot, store)) return null;
  const iso = now.toISOString();
  const save: CareerSave = { version: CAREER_SAVE_VERSION, slot, name, created: iso, lastPlayed: iso, playSeconds: 0, day: 1, season: 'spring', year: 1 };
  return write(save, store) ? save : null;
}

/** Continue / play time: lastPlayed set to now, and `addSeconds` added to the play time. */
export function touchCareer(slot: CareerSlot, now: Date = new Date(), addSeconds = 0, store: CareerStore | null = defaultStore()): CareerSave | null {
  const s = readCareer(slot, store);
  if (!s) return null;
  const next: CareerSave = { ...s, lastPlayed: now.toISOString(), playSeconds: Math.round(s.playSeconds + Math.max(0, addSeconds)) };
  return write(next, store) ? next : null;
}

/** Delete: the slot's key removed (only that key). */
export function deleteCareer(slot: CareerSlot, store: CareerStore | null = defaultStore()): boolean {
  if (!store) return false;
  try { store.removeItem(careerKey(slot)); return true; } catch { return false; }
}

/** "0m", "12m", "3h 05m" */
export function formatPlayTime(seconds: number): string {
  const m = Math.floor(Math.max(0, seconds) / 60), h = Math.floor(m / 60);
  return h ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
}

/** "Day 1 · Spring · Year 1" */
export function formatCalendar(s: Pick<CareerSave, 'day' | 'season' | 'year'>): string {
  return `Day ${s.day} · ${s.season[0].toUpperCase()}${s.season.slice(1)} · Year ${s.year}`;
}
