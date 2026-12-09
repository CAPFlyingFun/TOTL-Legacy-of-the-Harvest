/* =====================================================================
   Balance values we're still testing (v0.3.11). Editable in the 🛠 dev
   menu → Battle → Tuning, saved on this device. Distances are in TILES.
   The sniper's normal reload lives in WEAPONS.sniper.fireEvery (1.25 s).
   ===================================================================== */
export interface Tuning {
  reloadAtBase: number;   // sniper reload within 2 tiles of your base (s)
  detectRange: number;    // AI: notices enemy tiles / units within this range
  threatRange: number;    // AI: enemy units this close are attacked first
  preferMin: number;      // AI: preferred distance from enemy territory (min)…
  preferMax: number;      // …and max
  advanceBeyond: number;  // AI (full Auto): walk to the front if farther than this
  retargetEvery: number;  // AI: re-check targets this often (s)
}

export const TUNING_DEFAULTS: Tuning = {
  reloadAtBase: 0.9,
  detectRange: 20,
  threatRange: 8,
  preferMin: 6,
  preferMax: 12,
  advanceBeyond: 16,
  retargetEvery: 0.2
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
