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
    // v0.3.22: Lettuce at the top right — an exact 180° mirror of Orange's spot
    { team: TEAM.LETTUCE as TeamId, col: 42, row: 4, w: 6, h: 6 }
  ],

  commander: {
    rowsAboveBase: 4,
    radius: 17,
    speed: 120,               // world units per second (~8.6 tiles/s). Undecided value.
    baseReloadRangeTiles: 2   // within 2 tiles of your base = faster firing (fireIntervalAtBase)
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
    tacticalFovDeg: 38,
    /** Manual + 3D: how fast the camera turns to face your aim (per second). */
    orbitSpeed: 4
  }
};

/**
 * Weapon stats (v0.3.13 reusable weapon system). Every weapon — the player's
 * the handheld Rapid Gun now; turrets, cannons, minions later — uses the same fields:
 *   atk            paint power per shot (team ATK upgrades add on top)
 *   magazine       rounds per magazine (0 = never needs reloading)
 *   fireInterval   seconds between shots
 *   fireIntervalAtBase  seconds between shots within 2 tiles of your base
 *   fireJitter     random spread of each wait between shots (0.5 = ±50% in 11 even steps,
 *                  so 0.5 s becomes one of 0.25, 0.30 … 0.75 s; 0 = always exact)
 *   reloadTime     seconds to reload an empty (or manually reloaded) magazine
 *   splash         splash radius in tiles where a shot stops (1 = 3x3, 0 = none)
 *   range          max shot distance in tiles
 *   projectileSpeed  world units per second
 * Reserve ammo is unlimited. Values for units other than the handheld Rapid Gun are
 * placeholders until Step 4. cost / hp / damage kept from the design doc.
 */
export interface WeaponStats {
  name: string; cost: number; hp: number; damage: number;
  atk: number; magazine: number; fireInterval: number; fireIntervalAtBase: number;
  reloadTime: number; splash: number; range: number; projectileSpeed: number;
  fireJitter: number;
  /** In the weapon database for later, but not built / usable yet. */
  future?: boolean;
}
export const WEAPON_DEFAULTS: Record<string, WeaponStats> = {
  // v0.3.25 STARTING WEAPON — the handheld Rapid Gun every commander carries.
  // One steady, recognizable rate (0.25 s everywhere, no jitter); each hit
  // paints ONE tile by ATK vs tile HP (no splash — splash is for specialized
  // weapons like the cannon); 60-ball magazine, 5 s reload; effective range
  // 20 tiles (experiment, adjustable in 🛠). ATK and tile HP can be upgraded
  // in battle; the firing rate never changes.
  rapidGun:       { name: 'Rapid Gun (handheld)', cost: 0, hp: 100, damage: 60, atk: 1, magazine: 60, fireInterval: 0.25, fireIntervalAtBase: 0.25, reloadTime: 5, splash: 0, range: 20, projectileSpeed: 1400, fireJitter: 0 },
  // the deployable card (a turret you place), NOT the handheld gun
  rapidGunTurret: { name: 'Rapid Gun Turret (deployable)', cost: 3, hp: 80, damage: 8, atk: 1, magazine: 20, fireInterval: 0.25, fireIntervalAtBase: 0.25, reloadTime: 3, splash: 0, range: 12, projectileSpeed: 1200, fireJitter: 0 },
  cannon:     { name: 'Cannon',       cost: 5, hp: 150, damage: 30, atk: 3, magazine: 1,  fireInterval: 3,    fireIntervalAtBase: 3,    reloadTime: 3, splash: 2, range: 18, projectileSpeed: 900, fireJitter: 0 },
  buzzSaw:    { name: 'Buzz Saw',     cost: 4, hp: 60,  damage: 40, atk: 2, magazine: 0,  fireInterval: 0,    fireIntervalAtBase: 0,    reloadTime: 0, splash: 0, range: 1,  projectileSpeed: 0, fireJitter: 0 },
  minions:    { name: 'Minion Squad', cost: 4, hp: 30,  damage: 6,  atk: 1, magazine: 10, fireInterval: 0.5,  fireIntervalAtBase: 0.5,  reloadTime: 4, splash: 0, range: 6,  projectileSpeed: 1000, fireJitter: 0 },
  // FUTURE weapon database entry — not built / not usable yet (placeholder numbers)
  rifle:      { name: 'Rifle (future, not built)', cost: 0, hp: 100, damage: 60, atk: 1, magazine: 30, fireInterval: 0.5, fireIntervalAtBase: 0.5, reloadTime: 5, splash: 0, range: 40, projectileSpeed: 1600, fireJitter: 0, future: true },
  shieldWall: { name: 'Shield Wall',  cost: 3, hp: 250, damage: 0,  atk: 0, magazine: 0,  fireInterval: 0,    fireIntervalAtBase: 0,    reloadTime: 0, splash: 0, range: 0,  projectileSpeed: 0, fireJitter: 0 }
};

/** The weapon every commander carries. */
export const STARTING_WEAPON = 'rapidGun';

const WEAPON_KEY = 'tovl-weapon-overrides';

/**
 * A saved developer-menu edit. v0.3.25: each edit remembers the DEFAULT it
 * was made against (`base`). When we change a default in a new version, an
 * edit made against the old default no longer applies, so old edits can
 * never silently keep the previous settings. (Edits saved before v0.3.25
 * were plain numbers with no `base` and are dropped the same way.)
 */
type SavedEdit = { v: number; base: number };

/** Defaults + any developer-menu edits saved in this browser that still apply. */
export function loadWeapons(): Record<string, WeaponStats> {
  let saved: Record<string, Record<string, unknown>> = {};
  try { saved = JSON.parse(globalThis.localStorage?.getItem(WEAPON_KEY) || '{}') || {}; } catch { /* no storage */ }
  const out: Record<string, WeaponStats> = {}, keep: Record<string, Record<string, SavedEdit>> = {};
  let dropped = false;
  for (const id in WEAPON_DEFAULTS) {
    const w: WeaponStats = { ...WEAPON_DEFAULTS[id] };
    for (const [k, e] of Object.entries(saved[id] || {})) {
      const def = (WEAPON_DEFAULTS[id] as unknown as Record<string, unknown>)[k];
      const ok = typeof def === 'number' && !!e && typeof e === 'object' &&
        typeof (e as SavedEdit).v === 'number' && (e as SavedEdit).base === def;
      if (ok) { (w as unknown as Record<string, number>)[k] = (e as SavedEdit).v; (keep[id] ??= {})[k] = e as SavedEdit; }
      else dropped = true;   // made against an old default (or old format): use the new default
    }
    out[id] = w;
  }
  if (dropped) try { globalThis.localStorage?.setItem(WEAPON_KEY, JSON.stringify(keep)); } catch { /* ignore */ }
  return out;
}
export function saveWeaponOverride(id: string, key: keyof WeaponStats, value: number): void {
  try {
    const o = JSON.parse(localStorage.getItem(WEAPON_KEY) || '{}') || {};
    const base = (WEAPON_DEFAULTS[id] as unknown as Record<string, number>)[key];
    o[id] = { ...(o[id] || {}), [key]: { v: value, base } };
    localStorage.setItem(WEAPON_KEY, JSON.stringify(o));
  } catch { /* no storage */ }
}
export function resetWeaponOverrides(): void { try { localStorage.removeItem(WEAPON_KEY); } catch { /* ignore */ } }

/** Live weapon table (dev menu edits it in place). */
export const WEAPONS = loadWeapons();
