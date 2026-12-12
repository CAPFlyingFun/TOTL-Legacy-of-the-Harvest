/* =====================================================================
   Balance values we're still testing (v0.3.11). Editable in the 🛠 dev
   menu → Battle → Tuning, saved on this device. Distances are in TILES.
   Weapon numbers (fire interval, magazine, reload) live in WEAPONS (config.ts).
   ===================================================================== */
export interface Tuning {
  detectRange: number;    // AI: notices enemy tiles / units within this range
  threatRange: number;    // AI: enemy units this close are attacked first
  preferMin: number;      // AI: preferred distance from enemy territory (min)…
  preferMax: number;      // …and max
  advanceBeyond: number;  // AI (full Auto): walk to the front if farther than this
  retargetEvery: number;  // AI: re-check targets this often (s)
  thinkEvery: number;     // v0.3.64 AI: change WHAT it aims at only this often (s); between, the next tile the same way
  roamChance: number;     // AI (full Auto): chance per new target to head for a random front spot anywhere
  accelTime: number;      // v0.3.23 lerp: seconds from standing to full speed (0 = instant)
  stopTime: number;       // v0.3.23 lerp: seconds from full speed to a stop (0 = instant)
  smoothDraw: number;     // v0.3.23 lerp: 1 = draw commanders blended between sim steps, 0 = off
  wanderAngle: number;    // v0.3.23 Perlin: AI walking sway, max degrees either side (0 = straight lines)
  aimWobble: number;      // v0.3.23 Perlin: AI aim wobble, max tiles off the target (0 = exact)
  avoidOn: number;        // v0.3.25 tactical avoidance: 1 = AI keeps its distance from enemy units, 0 = off
  avoidStart: number;     // v0.3.25: start avoiding when an enemy unit is closer than this (tiles)
  avoidUntil: number;     // v0.3.25: keep separating until at least this far apart (tiles)
  avoidStrength: number;  // v0.3.25: how much avoidance matters (0 = never, 1 = normal, 2 = strong)
  turnStand: number;      // v0.3.82 Auto's car steering: degrees a second it turns standing / very slow…
  turnWalk: number;       // …at half its speed…
  turnFull: number;       // …and at full speed (wide arcs); between them, blended by its speed now
  stayMin: number;        // v0.3.83 Auto: once it gets where it was walking, it stays and paints that area at least…
  stayMax: number;        // …and at most this long (s, random between) before walking somewhere new
  playMin: number;        // v0.3.83 the coach keeps a play at least this long (s)
}

export const TUNING_DEFAULTS: Tuning = {
  detectRange: 20,
  threatRange: 8,
  preferMin: 6,
  preferMax: 12,
  advanceBeyond: 16,
  retargetEvery: 0.2,
  thinkEvery: 8,
  roamChance: 0.03,
  accelTime: 0.15,
  stopTime: 0.15,
  smoothDraw: 1,
  wanderAngle: 25,
  aimWobble: 0.4,
  avoidOn: 1,
  avoidStart: 20,   // v0.3.25: tested 12/18, 18/25, 20/30, 25/35 — 20/30 spread them out best
  avoidUntil: 30,   // without the stop-and-go (see tools/avoidance-compare.test.ts)
  avoidStrength: 1,
  turnStand: 270,   // v0.3.84: Joshua's tuned numbers (were 180 / 120 / 60, stay 10)
  turnWalk: 200,
  turnFull: 90,
  stayMin: 12,
  stayMax: 15,
  playMin: 12
};

const KEY = 'tovl-tuning';

function load(): Tuning {
  let saved: Partial<Tuning> = {};
  try { saved = JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}') || {}; } catch { /* no storage */ }
  const out = { ...TUNING_DEFAULTS };
  for (const k of Object.keys(out) as (keyof Tuning)[])
    if (typeof saved[k] === 'number' && isFinite(saved[k] as number)) out[k] = saved[k] as number;
  return out;
}

export const TUNING: Tuning = load();

export function saveTuning(key: keyof Tuning, value: number): void {
  TUNING[key] = value;
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify(TUNING)); } catch { /* ignore */ }
}

export function resetTuning(): void {
  Object.assign(TUNING, TUNING_DEFAULTS);
  try { globalThis.localStorage?.removeItem(KEY); } catch { /* ignore */ }
}
