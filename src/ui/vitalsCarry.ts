/* =====================================================================
   v0.3.100 THEIR VITALS CARRY OVER BETWEEN MATCHES (the owner,
   2026-12-13), and THE BATHROOM BEFORE A MATCH.

   • Each character's vitals (GDM's HeroineVitals: heart, stamina, food,
     water, stomach, bladder, sleepiness...) are kept on this device when
     a match ends, by the character's first name as their training is
     (ui/vitalsHud.ts trainingName), and given back to them when the next
     match starts. GDM has no save of its own for them, so TOTL's own
     match save does it (sim/snapshot.ts: the class's fields, its body
     included; its training is attached again by the game).
     Kept under localStorage KEY ('tovl-vitals-carry'): { name: save }.
     v0.3.119 while a career is played, its own: 'totl-career-<slot>-vitals-carry'
     (career/league/careerScope.ts); Test Battle keeps the global key.
   • THE GATE: no match while the played character's bathroom bar (the
     card's bathroom %) is over GATE (60 %). "Go" empties her at once, as a
     bathroom visit does (`bathroomVisit` + `relieve`), and the match
     starts. Bots over it go by themselves before the match.
     THE HOUSE (GDM's, for TOTL, later): `bathroomBeforeMatch` is the one
     place to send her there instead of emptying her at once.
   ===================================================================== */
import { HeroineVitals } from '../vitals/heroineVitals';
import { snapshot, restore } from '../sim/snapshot';
import { trainingName } from './vitalsHud';
import type { Commander } from '../sim/commander';
import type { Match } from '../sim/match';
import { scopedKey, SCOPED_NAMES } from '../career/league/careerScope';

/** where they are kept on this device */
export const CARRY_KEY = 'tovl-vitals-carry';
/** the bathroom bar over which she must go before a match (the owner's 60 %) */
export const GATE = 0.6;

/** The little of localStorage this needs (tests give their own). */
export interface KeepStore { getItem(key: string): string | null; setItem(key: string, value: string): void }
const deviceStore = (): KeepStore | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

function readAll(store: KeepStore | null): Record<string, string> {
  if (!store) return {};
  try { const v = JSON.parse(store.getItem(scopedKey(CARRY_KEY, SCOPED_NAMES.vitals)) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
function writeAll(store: KeepStore | null, all: Record<string, string>): void {
  if (!store) return;
  try { store.setItem(scopedKey(CARRY_KEY, SCOPED_NAMES.vitals), JSON.stringify(all)); } catch { /* full or blocked: they start fresh next time */ }
}

/** One character's vitals as last kept, or null (never played on this device, or unreadable). */
export function loadVitals(name: string, store: KeepStore | null = deviceStore()): HeroineVitals | null {
  const saved = readAll(store)[name];
  if (!saved) return null;
  try {
    const v = restore<HeroineVitals>(saved);
    return v instanceof HeroineVitals ? v : null;
  } catch { return null; }
}
/** One character's vitals kept. */
export function saveVitals(name: string, v: HeroineVitals, store: KeepStore | null = deviceStore()): void {
  const all = readAll(store);
  // (their training is the device's own, kept apart: not written into their vitals' save)
  const trained = (v as unknown as { trainedBy: unknown }).trainedBy;
  (v as unknown as { trainedBy: unknown }).trainedBy = null;
  try { all[name] = snapshot(v); } catch { return; } finally { (v as unknown as { trainedBy: unknown }).trainedBy = trained; }
  writeAll(store, all);
}

/** THE MATCH HAS ENDED: everyone's vitals kept, by name. */
export function keepMatchVitals(m: Match, store: KeepStore | null = deviceStore()): void {
  for (const c of m.commanders) saveVitals(trainingName(c), c.vitals, store);
}

/**
 * A NEW MATCH: everyone's own vitals given back (their body as the match made it: their weeks follow their look). Bots
 * over the GATE go first, by themselves (`bathroomBeforeMatch`).
 */
export function bringMatchVitals(m: Match, store: KeepStore | null = deviceStore()): void {
  for (const c of m.commanders) {
    const v = loadVitals(trainingName(c), store);
    if (v) c.vitals = v;
    if (c !== m.player && needsBathroom(c.vitals) !== null) bathroomBeforeMatch(c.vitals);
  }
}

/** Her bathroom bar if it is over the GATE (she must go first), else null. */
export function needsBathroom(v: HeroineVitals): number | null {
  const fill = v.reading.bathroom;
  return fill > GATE ? fill : null;
}

/**
 * THE BATHROOM BEFORE A MATCH (the stand-in for GDM's house): a visit, at once -- whatever her vitals say the visit is
 * (`bathroomVisit`: her bladder, and her bowels if they are at their urge), emptied as she gets up (`relieve`).
 * THE HOUSE: send her there from here instead.
 */
export function bathroomBeforeMatch(v: HeroineVitals): void {
  const visit = v.bathroomVisit();
  v.relieve(visit.bowels);
}

/** The played character's kept vitals over the GATE before a match: her name, her bar, and "Go" (her visit, kept). */
export function gateFor(name: string, store: KeepStore | null = deviceStore()): { name: string; fill: number; go(): void } | null {
  const v = loadVitals(name, store);
  const fill = v ? needsBathroom(v) : null;
  if (!v || fill === null) return null;
  return { name, fill, go: () => { bathroomBeforeMatch(v); saveVitals(name, v, store); } };
}

/** (for the game's start flow) the first name a commander's vitals are kept under */
export const carryName = (c: Commander): string => trainingName(c);
