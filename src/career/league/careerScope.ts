/* =====================================================================
   career/league/careerScope.ts — EACH CAREER KEEPS ITS OWN BATTLE UPGRADES, VITALS, LOOKS AND TRAINING (v0.3.119,
   Chapter 1, Trello C1.5; Joshua's decision 00.04: "each career independent ... Developer → Test Battle independent;
   graphics / camera / HUD settings shared").

   THE SCOPE: while a career is being played (its Homestead, its Harvest League match, its results), the few saves that
   belong to the career are read and written under that slot's own keys instead of the device's global ones:
       battle upgrades  'tovl-progress-v1'      → 'totl-career-<slot>-progress'        (progression/progression.ts)
       vitals           'tovl-vitals-carry'     → 'totl-career-<slot>-vitals-carry'    (ui/vitalsCarry.ts)
       appearance       'totl-characters-v1'    → 'totl-career-<slot>-characters'      (characters/profiles.ts)
       training         'gdm.training.<name>'   → 'totl-career-<slot>-training.<name>' (vitals/trainingKeeper.ts)
   Outside a career (the main menu, Developer → Test Battle, Settings from the menu) the scope is empty and every one of
   them uses its global key exactly as before. Graphics, cameras and HUD layouts never go through here: shared.

   WHO SETS IT: league/leagueMatch.ts `bindLeague` — a career opening ('tovl:homestead') sets it, a League match sets it
   again as it starts, and the main menu, the Career list or Test Battle clear it. Every keeper that caches a save hears
   the change (`onCareerScope`) and reloads (the upgrades) or lets its cache go (the training).

   A NEW GAME IN A USED SLOT: the slot's scoped keys belong to the career whose `created` is kept in
   'totl-career-<slot>-scope'; another career opening there finds a different owner and starts from defaults.

   FIRST RUN (migrateCareerScopes, once a device): careers made before this build played their Homestead with the
   GLOBAL vitals, looks and training, so each career that exists then gets a copy of those (nobody loses what they had).
   Battle upgrades were never used by a career (no career match existed), so careers start them from defaults: Test
   Battle's ⬢ and upgrades are never copied. Careers made after this start everything from defaults.

   No imports: the low-level keepers (progression, vitals, profiles, training) import this without a cycle.
   ===================================================================== */

/** The career being played now, or null (Test Battle, the menus). */
export interface CareerScope { readonly slot: number; readonly career: string }

let scope: CareerScope | null = null;
const listeners = new Set<(s: CareerScope | null) => void>();

/** The career whose saves are in use now (null: the device's global ones). */
export const careerScope = (): CareerScope | null => scope;

/** The key a keeper uses now: `globalKey` outside a career, `totl-career-<slot>-<name>` inside one. */
export function scopedKey(globalKey: string, name: string): string {
  return scope ? `totl-career-${scope.slot}-${name}` : globalKey;
}

/** Hear the scope change (a career opened, or left for the menus); returns the way to stop. */
export function onCareerScope(fn: (s: CareerScope | null) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The little of localStorage this needs (tests give an in-memory one). */
export type ScopeStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
const deviceStore = (): ScopeStore | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

/** The scoped saves' names (as in `scopedKey`), and the training's prefix (one key a character). */
export const SCOPED_NAMES = { progress: 'progress', vitals: 'vitals-carry', looks: 'characters', training: 'training.' } as const;
/** The global keys they come from (the first-run copy). */
const GLOBAL = { vitals: 'tovl-vitals-carry', looks: 'totl-characters-v1', training: 'gdm.training.' } as const;
const ownerKey = (slot: number): string => `totl-career-${slot}-scope`;
export const MIGRATED_KEY = 'totl-career-scope-migrated';

function keysOf(store: ScopeStore): string[] {
  const out: string[] = [];
  try { for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k !== null) out.push(k); } } catch { /* (none) */ }
  return out;
}

/** The slot's scoped saves removed (a New Game in it starts from defaults). Only the scope's own keys: never the
 *  slot's career, economy, Homestead or story saves. */
export function clearScopedSaves(slot: number, store: ScopeStore | null = deviceStore()): void {
  if (!store) return;
  const pre = `totl-career-${slot}-`;
  try {
    for (const n of [SCOPED_NAMES.progress, SCOPED_NAMES.vitals, SCOPED_NAMES.looks]) store.removeItem(pre + n);
    for (const k of keysOf(store)) if (k.startsWith(pre + SCOPED_NAMES.training)) store.removeItem(k);
  } catch { /* (no storage) */ }
}

/**
 * A CAREER OPENS (or its League match starts): its own saves in use from now on. A slot whose scoped saves belong to
 * another career (a New Game after a Delete) has them cleared first. Listeners hear it only when it changes.
 */
export function setCareerScope(slot: number, career: string, store: ScopeStore | null = deviceStore()): void {
  if (store) {
    try {
      const owner = store.getItem(ownerKey(slot));
      if (owner !== career) {
        if (owner !== null) clearScopedSaves(slot, store);
        store.setItem(ownerKey(slot), career);
      }
    } catch { /* (no storage: defaults for this visit) */ }
  }
  if (scope && scope.slot === slot && scope.career === career) return;
  scope = { slot, career };
  tell();
}

/** Back to the menus (or Test Battle): the global saves again. */
export function clearCareerScope(): void {
  if (!scope) return;
  scope = null;
  tell();
}

function tell(): void {
  for (const fn of [...listeners]) { try { fn(scope); } catch (e) { console.error('[career scope]', e); } }
}

/**
 * FIRST RUN ON A DEVICE (once): every career that exists now gets a copy of the global vitals, looks and training it
 * has been playing with (not the battle upgrades: see the header). Returns the slots copied into.
 */
export function migrateCareerScopes(careers: { slot: number; created: string }[], store: ScopeStore | null = deviceStore()): number[] {
  if (!store) return [];
  const done: number[] = [];
  try {
    if (store.getItem(MIGRATED_KEY)) return done;
    const all = keysOf(store);
    for (const c of careers) {
      if (store.getItem(ownerKey(c.slot)) !== null) continue;   // (already its own)
      const pre = `totl-career-${c.slot}-`;
      const copy = (from: string, to: string): void => { const v = store.getItem(from); if (v !== null) store.setItem(to, v); };
      copy(GLOBAL.vitals, pre + SCOPED_NAMES.vitals);
      copy(GLOBAL.looks, pre + SCOPED_NAMES.looks);
      for (const k of all) if (k.startsWith(GLOBAL.training)) copy(k, pre + SCOPED_NAMES.training + k.slice(GLOBAL.training.length));
      store.setItem(ownerKey(c.slot), c.created);
      done.push(c.slot);
    }
    store.setItem(MIGRATED_KEY, new Date().toISOString());
  } catch { /* (no storage: tried again next time) */ }
  return done;
}
