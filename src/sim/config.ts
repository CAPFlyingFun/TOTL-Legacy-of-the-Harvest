/* =====================================================================
   GAME CONFIG — every gameplay number in one place.
   The design doc is the authority: if a number here disagrees with the
   doc, the doc wins. No page, canvas or Three.js code in sim/ files, so
   the rules run the same in tests, in 2D and in 3D.
   ===================================================================== */

/** Build version, injected from package.json by Vite (see vite.config.ts). */
export const VERSION: string = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

/** Team ids stored in the tile grid. 0 = nobody owns the tile. */
export const TEAM = { NEUTRAL: 0, ORANGE: 1, LETTUCE: 2 } as const;
export type TeamId = 0 | 1 | 2;

export const CONFIG = {
  /** The whole room in world units (1 unit = 1 px of the original 2D room). */
  room: { width: 1024, height: 1920 },

  /** 60 x 128 tiles of 14 units = 840 x 1792, with a 92/64 border for walls. */
  grid: { cols: 60, rows: 128, tile: 14, originX: 92, originY: 64 },

  match: {
    defaultDuration: 420, // seconds (7 minutes)
    stepHz: 30,           // fixed simulation steps per second
    maxCatchUpSteps: 8
  },

  tile: { startHp: 1 },

  /** Step 1 only DISPLAYS points. Income starts in Step 3. */
  points: { start: 5, cap: 20 },

  /** Bases: 6 x 6 tiles (v0.3.0) to match the square base artwork.
      col/row = top-left tile of the footprint. */
  bases: [
    { team: TEAM.ORANGE as TeamId, col: 12, row: 118, w: 6, h: 6 },
    { team: TEAM.LETTUCE as TeamId, col: 42, row: 118, w: 6, h: 6 }
  ],

  commander: {
    rowsAboveBase: 4,
    radius: 17,
    speed: 120,               // world units per second (~8.6 tiles/s). Undecided value.
    baseReloadRangeTiles: 2   // within 2 tiles of your base = faster reload
  },

  /** Player sniper (design doc "Player character and sniper"). Undecided values. */
  sniper: {
    // reload: away from base = WEAPONS.sniper.fireEvery (1.25 s), near base = TUNING.reloadAtBase (0.9 s)
    projectileSpeed: 1400,    // world units per second
    maxRange: 2200            // longer than the arena: effectively full range
  },

  /** Color Collision (experimental, v0.3.10). Switch modes in the dev menu. */
  collision: {
    defaultMode: 'strict' as 'off' | 'soft' | 'strict' | 'dash',
    softSpeedMult: 0.4,   // Soft: 40% speed on enemy ground
    graceSeconds: 2,      // enemy paint lands under you: 2 s to walk off it
    dashSeconds: 0.3,     // Strict + Dash: dash length…
    dashSpeedMult: 3.2,   // …at 3.2x speed (~8 tiles)
    dashCooldown: 5       // seconds between dashes
  },

  /** In-battle team stats. Start values; ATK / tile HP upgrades arrive in Step 3. */
  teamStart: { atk: 1, tileHp: 1 },

  camera: {
    maxTileScreenPx: 18,
    minMaxZoom: 2.5,
    buttonStep: 1.5,
    wheelStep: 1.12,
    followSpeed: 8,
    padding: 6,
    /** Portrait phones start zoomed to the grid's width (v0.2.1 fix). */
    startAtGridWidthInPortrait: true,
    /** Tactical (angled 3D) view: degrees above the ground and lens angle. */
    tacticalPitchDeg: 52,
    tacticalFovDeg: 38
  }
};

/** Weapon stats (design doc). UNDECIDED values for tuning; live from Step 4. */
export interface WeaponStats { name: string; cost: number; hp: number; damage: number; fireEvery: number }
export const WEAPON_DEFAULTS: Record<string, WeaponStats> = {
  sniper:     { name: 'Sniper (player)', cost: 0, hp: 100, damage: 60, fireEvery: 1.25 },
  rapidGun:   { name: 'Rapid Gun',       cost: 3, hp: 80,  damage: 8,  fireEvery: 0.25 },
  cannon:     { name: 'Cannon',          cost: 5, hp: 150, damage: 30, fireEvery: 3 },
  buzzSaw:    { name: 'Buzz Saw',        cost: 4, hp: 60,  damage: 40, fireEvery: 0 },
  minions:    { name: 'Minion Squad',    cost: 4, hp: 30,  damage: 6,  fireEvery: 0.5 },
  shieldWall: { name: 'Shield Wall',     cost: 3, hp: 250, damage: 0,  fireEvery: 0 }
};

const WEAPON_KEY = 'tovl-weapon-overrides';

/** Defaults + any developer-menu edits saved in this browser. */
export function loadWeapons(): Record<string, WeaponStats> {
  let overrides: Record<string, Partial<WeaponStats>> = {};
  try { overrides = JSON.parse(globalThis.localStorage?.getItem(WEAPON_KEY) || '{}') || {}; } catch { /* no storage */ }
  const out: Record<string, WeaponStats> = {};
  for (const id in WEAPON_DEFAULTS) out[id] = { ...WEAPON_DEFAULTS[id], ...(overrides[id] || {}) };
  return out;
}
export function saveWeaponOverride(id: string, key: keyof WeaponStats, value: number): void {
  try {
    const o = JSON.parse(localStorage.getItem(WEAPON_KEY) || '{}') || {};
    o[id] = { ...(o[id] || {}), [key]: value };
    localStorage.setItem(WEAPON_KEY, JSON.stringify(o));
  } catch { /* no storage */ }
}
export function resetWeaponOverrides(): void { try { localStorage.removeItem(WEAPON_KEY); } catch { /* ignore */ } }

/** Live weapon table (dev menu edits it in place). */
export const WEAPONS = loadWeapons();
