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
  roamChance: number;     // AI (full Auto): chance per new target to head for a random front spot anywhere
  accelTime: number;      // v0.3.23 lerp: seconds from standing to full speed (0 = instant)
  stopTime: number;       // v0.3.23 lerp: seconds from full speed to a stop (0 = instant)
  smoothDraw: number;     // v0.3.23 lerp: 1 = draw commanders blended between sim steps, 0 = off
  wanderAngle: number;    // v0.3.23 Perlin: AI walking sway, max degrees either side (0 = straight lines)
  aimWobble: number;      // v0.3.23 Perlin: AI aim wobble, max tiles off the target (0 = exact)
}

export const TUNING_DEFAULTS: Tuning = {
  detectRange: 20,
  threatRange: 8,
  preferMin: 6,
  preferMax: 12,
  advanceBeyond: 16,
  retargetEvery: 0.2,
  roamChance: 0.03,
  accelTime: 0.15,
  stopTime: 0.15,
  smoothDraw: 1,
  wanderAngle: 25,
  aimWobble: 0.4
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
