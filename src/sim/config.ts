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

  /**
   * Phase 3 battle points (v0.3.26): reset every match, spent to deploy
   * equipment in Phase 4. Income = baseIncome + bonusPer10 for every FULL 10
   * percentage points of territory above 50% (60% → +0.1/s, 70% → +0.2/s).
   */
  points: { start: 5, cap: 20, baseIncome: 1, bonusPer10: 0.1 },

  /**
   * Competition rewards and permanent upgrades (v0.3.26). Upgrades are bought
   * BETWEEN competitions with ⬢ coins won in competitions — never during one.
   *   winner gets 100% of the prize; loser gets loserBase (10%) + loserPerTerritory
   *   (10%) of their final territory share; a draw pays both the loser formula
   *   upgrade cost to go from level L to L+1 = costs[L-1]
   */
  rewards: { prize: 1000, loserBase: 0.10, loserPerTerritory: 0.10 },

  /** v0.3.27 Phase 4A: active equipment capacity per team (destroyed / retired gear frees its slots). */
  equipment: {
    capacity: 10,
    /**
     * v0.3.29 (4B.2b) movable-equipment collision rules — DATA ONLY for now
     * (no movable equipment exists yet). Fixed equipment always blocks walking.
     *   blocks: do other units bump into it · flying: ignores ground blockers
     */
    movable: { blocks: true, flying: false } as { blocks: boolean; flying: boolean },
    /** Equipment destroyed or retired: how long the shutdown effect shows (s). */
    shutdownFx: 1.2
  },

  /**
   * v0.3.29 Phase 4B.3 Capture Energy: every tile converted to your colour
   * (by any of your shots or equipment) earns perTile battle points on top of
   * passive income, up to the cap. Partial damage, base tiles, equipment hits
   * and planning objects earn nothing; recaptured tiles count again.
   */
  captureEnergy: { on: true, perTile: 0.1 },

  /**
   * v0.3.29 Phase 4B.2 targeting modes: what automatic shooters pick.
   *   paint     — "Paint": enemy tiles only (shots still stop on enemy gear in the way)
   *   equipment — "Hunt": enemy equipment first, paint when none is in reach
   *   balanced  — "Auto" (default): the unit type's role — v0.3.43 shot share
   *               (WeaponStats.unitShare, src/sim/shotShare.ts)
   * holdSeconds: a pick isn't changed for this long (no flip-flopping).
   */
  targeting: { defaultMode: 'balanced' as 'paint' | 'equipment' | 'balanced', balancedNear: 0.7, holdSeconds: 2, coachSwitches: false },

  /**
   * v0.3.27 competition rule (to review — configurable for testing):
   * at least winPct (51%) at the end of regulation wins; if nobody has it and
   * overtime is on, play on and the FIRST team to reach winPct wins. After
   * maxOvertime seconds with nobody there, the match is a draw.
   */
  rules: { winPct: 51, overtime: true, maxOvertime: 60 },
  /**
   * v0.3.43 unit slots + loadout: how many unit cards you bring into a battle.
   * You start with 2 and buy the 3rd / 4th / 5th with ⬢ between competitions;
   * you choose which units fill them on the Upgrades screen (Loadout).
   * In Quick Battle the bot gets as many slots as you (botMatchesPlayer) and
   * picks its own units in botOrder.
   */
  unitSlots: { start: 2, max: 5, costs: [1200, 2000, 5000], defaultLoadout: ['rapidGunTurret', 'shieldWall'], botOrder: ['rapidGunTurret', 'shieldWall', 'cannon', 'reloadTable', 'scout'], botMatchesPlayer: true },

  upgrades: {
    paintAtk: { name: 'Global Paint ATK', max: 10, costs: [300, 450, 650, 900, 1200, 1550, 1950, 2400, 2900] },
    tileHp:   { name: 'Global Tile HP',   max: 10, costs: [300, 450, 650, 900, 1200, 1550, 1950, 2400, 2900] }
  },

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

  /** Color Collision (experimental, v0.3.10). Switch modes in the dev menu.
   *  v0.3.75 (Joshua): OFF by default — everyone walks the whole room, not just their own colour (and a character
   *  with an empty gun can always reach a reload table). The other modes stay in the dev menu. */
  collision: {
    defaultMode: 'off' as 'off' | 'soft' | 'strict' | 'dash',
    softSpeedMult: 0.4,   // Soft: 40% speed on enemy ground
    graceSeconds: 2,      // enemy paint lands under you: 2 s to walk off it
    dashSeconds: 0.3,     // Strict + Dash: dash length…
    dashSpeedMult: 3.2,   // …at 3.2x speed (~8 tiles)
    dashCooldown: 5,      // seconds between dashes
    /** v0.3.98 (Joshua, 2026-12-12): the double-tap dash is off in play, kept for later: true brings it back */
    dashOn: false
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
    orbitSpeed: 4,
    /** v0.3.33: the closest zoom is this many times the old limit (2 = double). */
    zoomBoost: 4,   // v0.3.43: doubled again (v0.3.33: 2)
    /** v0.3.33 tactical tilt range (degrees above the ground): low = close third-person, 89 = straight down. */
    minPitchDeg: 14,
    maxPitchDeg: 89,
    /** v0.3.33: the 3D camera never comes closer than this to what it looks at (room units, 36.5 = 1 m) — no clipping into characters or the floor. */
    minCameraDistance: 105
  }
};

/**
 * EQUIPMENT DATABASE (v0.3.26; started as the v0.3.13 weapon system).
 * Characters are separate from what they carry: every commander equips ONE
 * handheld weapon (all start with the Rapid Gun). Three categories:
 *   handheld  carried by a character   (Rapid Gun, Rifle, Scatter Gun, Mini Gun, Paint Launcher)
 *   movable   deployed units that move (Scout, Buzz Saw, Minion Squad, Potato Tank, Supply Drone, Repair Robot)
 *   fixed     deployed, stays put       (Rapid Turret, Cannon, Shield Wall, Paint Reversal Shield, Supply Station)
 * status: live   = in the game now
 *         card   = has a battle card, not working yet (Phase 4 deploys it)
 *         future = in the database for later, not built
 * Every item uses the same fields:
 *   atk            paint power per shot (Global Paint ATK level adds on top: base + level - 1)
 *   magazine       rounds per magazine (0 = never needs reloading)
 *   fireInterval   seconds between shots — FIXED per weapon, never upgraded
 *   fireIntervalAtBase  seconds between shots within 2 tiles of your base
 *   fireJitter     random spread of each wait (0.5 = ±50% in 11 even steps; 0 = always exact)
 *   reloadTime     seconds to reload an empty (or manually reloaded) magazine
 *   splash         splash radius in tiles where a shot stops (1 = 3x3, 0 = none)
 *   range          effective shot distance in tiles
 *   projectileSpeed  world units per second
 *   attacks        false = support equipment that never paints / attacks
 *   damage / hp    equipment-vs-equipment damage and the item's own HP — separate
 *                  stats for later (players themselves never take damage)
 *   cost           battle points to deploy (movable / fixed; Phase 4)
 * Numbers for anything not live are placeholders.
 */
export type EquipmentCategory = 'handheld' | 'movable' | 'fixed' | 'tower';   // (v0.3.92: + the HQ tower's launcher)
export type EquipmentStatus = 'live' | 'card' | 'future';
export const EQUIPMENT_CATEGORIES: { id: EquipmentCategory; name: string }[] = [
  { id: 'handheld', name: 'Handheld' }, { id: 'movable', name: 'Movable' }, { id: 'fixed', name: 'Fixed' }, { id: 'tower', name: 'Tower' }
];
export interface WeaponStats {
  name: string;
  /** Short label for cards and the HUD. */
  short: string;
  category: EquipmentCategory;
  status: EquipmentStatus;
  attacks: boolean;
  cost: number; hp: number; damage: number;
  atk: number; magazine: number; fireInterval: number; fireIntervalAtBase: number;
  reloadTime: number; splash: number; range: number; projectileSpeed: number;
  fireJitter: number;
  /** v0.3.27: equipment capacity slots it takes while deployed (handheld: 0). */
  slots: number;
  /** v0.3.27: footprint in tiles (before rotation). */
  footW: number; footH: number;
  /**
   * v0.3.29: 1 = the shot flies OVER tiles to its aim point (cannon shell) and
   * paints only where it lands (+ splash) — enemy equipment and bases still stop it.
   */
  lob: number;
  /**
   * v0.3.43 role: % of its shots an automatic shooter may spend on enemy
   * units (0 = Painter, 30 = Hybrid, 100 = Hunter); the rest paint tiles.
   * See src/sim/shotShare.ts.
   */
  unitShare: number;
  /**
   * v0.3.132 PELLETS: one magazine round fires this many pellets at once (default 1), each its own shot with the full
   * ATK, fanned evenly across `spreadDeg` degrees (the outer two on its edges): the Scatter Gun's 12.
   */
  pellets?: number;
  spreadDeg?: number;
  /**
   * v0.3.132 AREA (tiles a side): the shot bursts on the first tile it can paint (or enemy gear, or the end of its range)
   * and paints an area × area square there, every tile taking the full ATK (no piercing), clipped at the room's edges
   * and the bases: the Paint Launcher's 8 × 8 = 64 tiles at most. 0: none (a straight shot that pierces with what is left).
   */
  area?: number;
  /**
   * v0.3.132 MOBILITY: her movement speed times this while she carries it (1: as she is; the Mini Gun 0.85). A multiplier
   * on each character's own speed, never a replacement; switched off by MARKER_MOBILITY (commander.ts).
   */
  moveMult?: number;
  /** v0.3.132 how far (tiles) Auto looks for tiles to paint with it, when AI_REACH is 'perMarker' (ai.ts); else its range */
  aiReach?: number;
}
/** Shorthand for the table below. */
const eq = (name: string, short: string, category: EquipmentCategory, status: EquipmentStatus, attacks: boolean,
  n: Pick<WeaponStats, 'cost' | 'hp' | 'damage' | 'atk' | 'magazine' | 'fireInterval' | 'fireIntervalAtBase' | 'reloadTime' | 'splash' | 'range' | 'projectileSpeed' | 'fireJitter'> & Partial<Pick<WeaponStats, 'slots' | 'footW' | 'footH' | 'lob' | 'unitShare' | 'pellets' | 'spreadDeg' | 'area' | 'moveMult' | 'aiReach'>>): WeaponStats =>
  ({ name, short, category, status, attacks, slots: category === 'handheld' ? 0 : 1, footW: 1, footH: 1, lob: 0, unitShare: attacks ? 30 : 0, ...n });
const SUPPORT = { atk: 0, magazine: 0, fireInterval: 0, fireIntervalAtBase: 0, reloadTime: 0, splash: 0, range: 0, projectileSpeed: 0, fireJitter: 0 };

export const WEAPON_DEFAULTS: Record<string, WeaponStats> = {
  /* ---------------- handheld ---------------- */
  // v0.3.132 THE FIVE MARKERS, each its own way to play -- Joshua's ORIGINAL base stats (2026-12-17: "each marker has its own
  // specialty, strengths and weaknesses"; tuned by real gameplay from here, not by win rates). Trello 03.12 (classes for a
  // non-violent territory game; "starting points for testing, not necessarily the final stats"). ATK is paint power, kept
  // to the hundredth (a 0.5 hit leaves a fresh 1-HP tile at 0.5 HP); what a shot has left after a tile goes on into the
  // next one in its line (the Rifle's precision line), except an AREA shot, which bursts on the first tile it can paint.
  // A character's magazine is refilled at a RELOAD TABLE: the routine there takes the marker's reloadTime
  // (reloadTables.ts MARKER_RELOAD). moveMult: her speed carrying it (commander.ts MARKER_MOBILITY).
  //   Rapid Gun       lightweight, reliable, fast-firing all-rounder; the free starter
  //   Rifle           long-range precision; straight-line piercing with its leftover paint
  //   Scatter Gun     close-range coverage: 12 pellets a round across 30 degrees
  //   Mini Gun        heavy support: big magazine, fastest fire, low ATK a ball, slower to move, longest reload
  //   Paint Launcher  an 8 x 8 burst (64 tiles at most), slow, two rounds
  // (the first study's stats, v0.3.132 balance-study-1: Rifle 3 s, Scatter 0.1 a pellet, Mini 0.5 / 125 / 0.2 s / 5 s)
  rapidGun:       eq('Rapid Gun', 'Rapid Gun', 'handheld', 'live', true, { cost: 0, hp: 100, damage: 2, atk: 0.5, magazine: 200, fireInterval: 0.1, fireIntervalAtBase: 0.1, reloadTime: 5, splash: 0, range: 30, projectileSpeed: 1400, fireJitter: 0, moveMult: 1, aiReach: 30 }),
  rifle:          eq('Rifle', 'Rifle', 'handheld', 'future', true, { cost: 0, hp: 100, damage: 60, atk: 3, magazine: 30, fireInterval: 3, fireIntervalAtBase: 3, reloadTime: 7, splash: 0, range: 80, projectileSpeed: 1600, fireJitter: 0, moveMult: 0.95, aiReach: 30 }),
  scatterGun:     eq('Scatter Gun', 'Scatter Gun', 'handheld', 'future', true, { cost: 0, hp: 100, damage: 60, atk: 0.1, magazine: 10, fireInterval: 4, fireIntervalAtBase: 4, reloadTime: 5, splash: 0, range: 20, projectileSpeed: 1200, fireJitter: 0, pellets: 12, spreadDeg: 30, moveMult: 1, aiReach: 20 }),
  miniGun:        eq('Mini Gun', 'Mini Gun', 'handheld', 'future', true, { cost: 0, hp: 100, damage: 60, atk: 0.5, magazine: 125, fireInterval: 0.2, fireIntervalAtBase: 0.2, reloadTime: 5, splash: 0, range: 40, projectileSpeed: 1400, fireJitter: 0, moveMult: 0.85, aiReach: 30 }),
  paintLauncher:  eq('Paint Launcher', 'Launcher', 'handheld', 'future', true, { cost: 0, hp: 100, damage: 60, atk: 4, magazine: 2, fireInterval: 12, fireIntervalAtBase: 12, reloadTime: 7, splash: 0, range: 100, projectileSpeed: 900, fireJitter: 0, area: 8, moveMult: 0.9, aiReach: 100 }),
  /* ---------------- movable (deployed units) ---------------- */
  scout:          eq('Scout', 'Scout', 'movable', 'card', false, { cost: 2, hp: 50, damage: 0, ...SUPPORT }),
  buzzSaw:        eq('Buzz Saw', 'Buzz Saw', 'movable', 'future', true, { cost: 4, hp: 60, damage: 40, atk: 2, magazine: 0, fireInterval: 0, fireIntervalAtBase: 0, reloadTime: 0, splash: 0, range: 1, projectileSpeed: 0, fireJitter: 0, unitShare: 100 }),
  minions:        eq('Minion Squad', 'Minions', 'movable', 'future', true, { cost: 4, hp: 30, damage: 6, atk: 1, magazine: 10, fireInterval: 0.5, fireIntervalAtBase: 0.5, reloadTime: 4, splash: 0, range: 6, projectileSpeed: 1000, fireJitter: 0, unitShare: 0 }),
  potatoTank:     eq('Potato Tank', 'Potato Tank', 'movable', 'future', true, { cost: 6, hp: 200, damage: 25, atk: 2, magazine: 8, fireInterval: 1, fireIntervalAtBase: 1, reloadTime: 5, splash: 1, range: 14, projectileSpeed: 1000, fireJitter: 0 }),
  supplyDrone:    eq('Supply Drone', 'Supply Drone', 'movable', 'future', false, { cost: 3, hp: 40, damage: 0, ...SUPPORT }),
  repairRobot:    eq('Repair Robot', 'Repair Bot', 'movable', 'future', false, { cost: 3, hp: 60, damage: 0, ...SUPPORT }),
  /* ---------------- fixed (deployed, stays put) ---------------- */
  // the deployable card (a turret you place), NOT the handheld Rapid Gun
  // v0.3.27 Phase 4A — LIVE: automatic turret, paints with ATK 1 (+ Global Paint ATK);
  // equipment damage 2 is for equipment-vs-equipment combat (Phase 4B)
  rapidGunTurret: eq('Rapid Gun Turret', 'Rapid Turret', 'fixed', 'live', true, { cost: 3, hp: 80, damage: 2, atk: 1, magazine: 20, fireInterval: 0.25, fireIntervalAtBase: 0.25, reloadTime: 3, splash: 0, range: 12, projectileSpeed: 1200, fireJitter: 0, slots: 1, footW: 2, footH: 2 }),
  // v0.3.29 Phase 4B.3: lobs a shell that lands on its aim point: ATK 3 on
  // every tile of the 3x3 blast, 30 damage to each enemy gear it touches.
  cannon:         eq('Cannon', 'Cannon', 'fixed', 'live', true, { cost: 5, hp: 150, damage: 30, atk: 3, magazine: 6, fireInterval: 3, fireIntervalAtBase: 3, reloadTime: 8, splash: 1, range: 25, projectileSpeed: 700, fireJitter: 0, slots: 2, footW: 3, footH: 3, lob: 1, unitShare: 10 }),
  // v0.3.27 Phase 4A — LIVE: 3 x 1 wall (rotatable) that blocks opposing shots; never attacks
  shieldWall:     eq('Shield Wall', 'Shield Wall', 'fixed', 'live', false, { cost: 3, hp: 250, damage: 0, ...SUPPORT, slots: 1, footW: 3, footH: 1 }),
  // v0.3.75 LIVE: a reload table you place (sim/reloadTables.ts) — your characters refill their guns at it; it can be shot down
  reloadTable:    eq('Reload Table', 'Reload Table', 'fixed', 'live', false, { cost: 2, hp: 120, damage: 0, ...SUPPORT, slots: 1, footW: 3, footH: 2 }),
  /* ---------------- tower (v0.3.92: the HQ command tower's rooftop launcher, sim/tower.ts) ---------------- */
  // Joshua: reaches the whole arena, fires at half the Rapid Gun's rate (0.5 s), the same paint per shot (ATK 1, one
  // tile); v0.3.92 (Joshua): UNLIMITED ammo for now (magazine 0 = no magazine; the reload delay kept for later). Its shot flies from the
  // launcher to the aim point (travel time kept) and lands there; a person or pillar in its way near the end stops it.
  towerLauncher:  eq('Rooftop Paint Launcher', 'Rooftop Launcher', 'tower', 'live', true, { cost: 0, hp: 0, damage: 2, atk: 1, magazine: 0, fireInterval: 0.5, fireIntervalAtBase: 0.5, reloadTime: 4, splash: 0, range: 160, projectileSpeed: 1400, fireJitter: 0, lob: 1, unitShare: 0, slots: 0 }),
  paintReversalShield: eq('Paint Reversal Shield', 'Reversal Shield', 'fixed', 'future', false, { cost: 5, hp: 120, damage: 0, ...SUPPORT }),
  supplyStation:  eq('Supply Station', 'Supply Station', 'fixed', 'future', false, { cost: 4, hp: 150, damage: 0, ...SUPPORT })
};

/** All equipment of one category, in database order. */
export function equipmentIn(cat: EquipmentCategory): string[] {
  return Object.keys(WEAPON_DEFAULTS).filter(id => WEAPON_DEFAULTS[id].category === cat);
}

/** The handheld weapon every commander starts with. */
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
