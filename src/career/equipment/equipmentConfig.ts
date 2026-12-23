/* =====================================================================
   career/equipment/equipmentConfig.ts — THE WORKSHOP'S EQUIPMENT NUMBERS, ALL IN ONE PLACE (v0.3.130, Trello 03.12).

   Approved by Joshua + ChatGPT, Dec 16 2026 (Layout B+ / workshop, equipment maintenance & Mini Paint). Nothing else
   may hard-code a marker price, an upgrade cost, a wear or cleaning rate, a facility price or a reward: read EQUIPMENT.

   • OWNERSHIP: A.R.C.H. gives one free Rapid Gun to Aurora and one to Nathan (two starter copies a career, given once).
     A marker TYPE is unlocked once (Tokens) and its upgrades are shared by every copy of it; each PHYSICAL copy has its
     own condition, berth and cleaning. At most two copies of a type; the second costs 25 % of the first.
   • UPGRADES: levels 1–5 per type (Shards), the magazine +10 % of the BASE a level, rounded UP with whole-number
     arithmetic. Every paid level must change something: a level that would change nothing is never sold (the Paint
     Launcher's plan waits for Joshua's choice: `launcherLevels`).
   • CONDITION (percentage points, kept in hundredths: 10000 = 100.00 %): −2.75 points for each completed eligible League
     battle the copy was used in (once, not compounded), never below 50 %; no wear before the workshop opens, from
     practice, from an aborted match or from time away. FREE cleaning in a bought berth: +2.75 points every 60 real
     seconds (in proportion, to the second), to 100 %, while playing, elsewhere or offline; stopping keeps what was done.
   • CASH buys the workshop's facilities; TOKENS unlock and buy markers; SHARDS upgrade them; CRYSTALS are for future
     rare technology (nothing here).
   ===================================================================== */

/** The handheld markers a career can own (the sim's ids, src/sim/config.ts). */
export type MarkerType = 'rapidGun' | 'rifle' | 'scatterGun' | 'miniGun' | 'paintLauncher';
export const MARKER_TYPES: readonly MarkerType[] = ['rapidGun', 'rifle', 'scatterGun', 'miniGun', 'paintLauncher'];

export interface MarkerPrice {
  /** 🎟 Tokens for the first copy (which also unlocks the type) */
  readonly first: number;
  /** 🎟 Tokens for a second copy */
  readonly second: number;
  /**
   * can it be bought and used in the League yet? Only the Rapid Gun at the start: the four others wait for the
   * bot-vs-bot balance tests and Joshua's approval (Trello 03.12 §3) before they are switched on here.
   */
  readonly active: boolean;
}

/** The Paint Launcher's levels 2–5 (Joshua's choice pending): what each level gives. */
export interface LevelStep { readonly magazine?: number; readonly reloadTime?: number }

export const EQUIPMENT = {
  /** the marker A.R.C.H. gives each Sterling, free, once a career */
  starter: 'rapidGun' as MarkerType,
  /** who gets a starter copy (characters/profiles.ts ids) */
  starterFor: ['sterling-aurora', 'sterling-nathan'] as const,

  /** 🎟 TOKEN PRICES (first copy / second copy = 25 % of the first) */
  markers: {
    rapidGun: { first: 0, second: 0, active: true },
    rifle: { first: 800, second: 200, active: false },
    scatterGun: { first: 1200, second: 300, active: false },
    miniGun: { first: 2000, second: 500, active: false },
    paintLauncher: { first: 3000, second: 750, active: false },
  } satisfies Record<MarkerType, MarkerPrice>,
  /** the most physical copies of one type */
  maxCopies: 2,

  /** ⬢ UPGRADES (shared by every copy of a type) */
  upgrades: {
    maxLevel: 5,
    /** Shards for levels 2, 3, 4, 5 */
    shards: [200, 350, 550, 800] as readonly number[],
    /** the magazine grows by this many percent of the BASE magazine each level (rounded up) */
    magazinePercentPerLevel: 10,
    /**
     * v0.3.130 THE PAINT LAUNCHER (base magazine 4): the plain +10 % rounded up gives 4 → 5 → 5 → 6 → 6, two levels that
     * would change nothing. Joshua chose Option 1 (Dec 16 2026): one more shell every level, 5 → 6 → 7 → 8. (Option 2's
     * reload steps were dropped: the arena refills handheld markers only at reload tables, so reload time changes nothing.)
     */
    launcherLevels: [{ magazine: 3 }, { magazine: 4 }, { magazine: 5 }, { magazine: 6 }] as readonly LevelStep[] | null,   // (v0.3.132 PROPOSAL for the 2-round Launcher: one more round a level, as Option 1 was; +10 % would stop at 3 from Level 2)
  },

  /** CONDITION, in hundredths of a percentage point (10000 = 100.00 %) */
  condition: {
    full: 10000,
    /** taken for each completed eligible League battle the copy was used in */
    wearPerBattle: 275,
    /** never below */
    floor: 5000,
    /** cleaning gives back `restorePoints` every `restoreSeconds` real seconds (in proportion, to the second) */
    restorePoints: 275,
    restoreSeconds: 60,
    /** v0.3.134 below this, a carried marker counts as worn: the League's event card says to clean it first (two battles) */
    wornBelow: 9500,
  },

  /** 💵 THE WORKSHOP'S FACILITIES (Cash) */
  facilities: {
    terminal: 500,
    /** berths 1–8 in the order bought; 9 and 10 have room on the rack but no price yet (null: not for sale) */
    berths: [250, 400, 600, 900, 1300, 1800, 2400, 3000, null, null] as readonly (number | null)[],
    stations: { precision: 800, coverage: 1200, timedRun: 1600 },
    /** the full timed course: gates, timing boards and a results screen, once all three stations are bought */
    course: 2500,
  },

  /** ⬢ ONE-TIME TRAINING ACHIEVEMENTS (Bronze, Silver, Gold); a higher tier also pays any lower tier not yet earned */
  achievements: {
    station: [150, 300, 500] as readonly number[],
    course: [250, 500, 750] as readonly number[],
  },

  /**
   * v0.3.130 MINI PAINT TRAINING — approved by Joshua (Dec 16 2026: "Sounds good"). Distances are shares of the marker's
   * own effective range, so every marker (the Scatter Gun's 3.8 m too) can reach every target.
   */
  training: {
    precision: {
      targets: 10, shots: 30,
      /** the targets' distances: from `near` to `far` of the marker's range, evenly */
      near: 0.3, far: 0.9,
      /** targets painted for Bronze, Silver, Gold (time breaks ties for records) */
      tiers: [6, 8, 10] as readonly number[],
    },
    coverage: {
      /** the pad: 6 x 6 arena tiles, 1 HP each */
      size: 6,
      /** shots over par still allowed for Bronze, Silver (Gold: at or under par) */
      over: [12, 6, 0] as readonly number[],
    },
    timedRun: {
      targets: 6, penaltySeconds: 5,
      /** seconds (time + penalties) at most for Bronze, Silver, Gold */
      tiers: [90, 60, 45] as readonly number[],
    },
    course: {
      penaltySeconds: 5,
      tiers: [240, 180, 135] as readonly number[],
    },
  },

  /** how many completed League matches' ids are kept to refuse wearing the same match twice */
  wornKeep: 100,
} as const;

export type StationId = keyof typeof EQUIPMENT.facilities.stations;
export const STATION_IDS: readonly StationId[] = ['precision', 'coverage', 'timedRun'];

/** The Tokens for the next copy of a type (null: none can be bought — not active, or already two). */
export function copyPrice(type: MarkerType, owned: number): number | null {
  const p = EQUIPMENT.markers[type];
  if (!p.active || owned >= EQUIPMENT.maxCopies) return null;
  return owned === 0 ? p.first : p.second;
}

/** The Shards to go from `level` to the next (null: at the top). */
export function upgradePrice(level: number): number | null {
  return level >= 1 && level < EQUIPMENT.upgrades.maxLevel ? EQUIPMENT.upgrades.shards[level - 1] ?? null : null;
}

/** The Cash for the berth bought `n`-th (1-based); null: no price yet (9, 10) or past the rack. */
export const berthPrice = (n: number): number | null => EQUIPMENT.facilities.berths[n - 1] ?? null;

/** Cleaning time (ms, whole seconds) to restore `points` hundredths. */
export const cleanMsFor = (points: number): number =>
  Math.ceil((Math.max(0, points) * EQUIPMENT.condition.restoreSeconds) / EQUIPMENT.condition.restorePoints) * 1000;

/** Hundredths restored by `ms` of cleaning, counted to the whole second (Trello 03.12 §6: "down to the second"). */
export const restoredBy = (ms: number): number =>
  Math.floor((Math.floor(Math.max(0, ms) / 1000) * EQUIPMENT.condition.restorePoints) / EQUIPMENT.condition.restoreSeconds);

/** A condition (hundredths) as text: "97.25%" */
export const conditionText = (c: number): string => `${(c / 100).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}%`;
