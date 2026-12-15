/* =====================================================================
   career/economyConfig.ts — CHAPTER 1 ECONOMY TUNING, ALL IN ONE PLACE (v0.3.119, Joshua 2026-12-15).

   Every number of the career's farm economy lives here, so balancing never means hunting through code. Nothing
   else may hard-code a price, a growth time, a yield, a bot price or an offline rule: read ECONOMY.

   Joshua's decisions (Trello 00.04, 2026-12-15):
     • $1,000 starting balance; the three raised beds the only production unlocked in Chapter 1
     • crops as proposed (lettuce 10 min, carrots 30 min, tomatoes 60 min), a different crop in each bed allowed
     • the first tutorial harvest shortened, so the whole cycle is seen in the first few minutes
     • bots: $600, $1,200, $2,500, $5,000, $10,000, $25,000, $50,000, $100,000; start at 80% efficiency, better with
       experience from working (manual hardware upgrades later)
     • offline: 100% of simulated NET earnings (supplies paid automatically), a 12-hour cap (configurable), no minimum
       time away, partial progress kept, only the last active career earns, no story or family progress offline
     • competitions keep TOTL's variable prize: winner 100% of the prize plus its territory % as a bonus, loser 10% of
       the prize plus its territory % as a bonus on that ($1,000 at 80–20: winner $1,800, loser $120); draws as before
   ===================================================================== */

export type CropId = 'lettuce' | 'carrots' | 'tomatoes';

export interface CropDef {
  readonly id: CropId;
  readonly name: string;
  readonly icon: string;
  /** dollars of seed and supplies for one bed's planting, paid when it is planted (by hand or by a bot) */
  readonly seedCost: number;
  /** real seconds from planting to ready (a bot's own work slows it: see bots.efficiency) */
  readonly growSeconds: number;
  /** what one bed gives at harvest */
  readonly yield: number;
  /** dollars each, sold */
  readonly price: number;
}

export const ECONOMY = {
  /** the career's money at New Game */
  startCash: 1000,

  /** THE CROPS (per bed: a 4 × 1.2 m raised bed) */
  crops: {
    lettuce: { id: 'lettuce', name: 'Lettuce', icon: '🥬', seedCost: 20, growSeconds: 10 * 60, yield: 20, price: 3 },
    carrots: { id: 'carrots', name: 'Carrots', icon: '🥕', seedCost: 30, growSeconds: 30 * 60, yield: 40, price: 2.5 },
    tomatoes: { id: 'tomatoes', name: 'Tomatoes', icon: '🍅', seedCost: 50, growSeconds: 60 * 60, yield: 30, price: 6 },
  } satisfies Record<CropId, CropDef>,

  /** THE STARTER BEDS: the Homestead's three raised beds (homesteadLayout.ts PLOT.beds, in that order) */
  beds: ['bed-1', 'bed-2', 'bed-3'] as const,

  /** THE TUTORIAL: its first planting grows in this many seconds (whatever the crop), once per career */
  tutorial: { firstGrowSeconds: 45 },

  /** THE FARMING BOTS */
  bots: {
    /** the nth bot bought costs prices[n - 1] */
    prices: [600, 1200, 2500, 5000, 10000, 25000, 50000, 100000] as readonly number[],
    /** beds one bot tends (Chapter 1: the first bot tends all three starter beds) */
    bedsEach: 3,
    /** work efficiency: a bot's crop cycle takes growSeconds / efficiency; it starts at `start` */
    efficiency: { start: 0.8, max: 1.0 },
    /** experience: one point per harvest it brings in; each level +`perLevel` efficiency, levels at `xpToLevel(n)` */
    xp: { perHarvest: 1, perLevel: 0.02, base: 5, growth: 1.35 },
    /** seconds a bot takes to harvest, sell and replant a bed once it is ready (at 100% efficiency) */
    turnaroundSeconds: 20,
  },

  /** OFFLINE (Anthill Airways' 💤 rules, Joshua's numbers) */
  offline: {
    /** share of the simulated net earnings paid (1 = 100%) */
    share: 1,
    /** most hours counted while away; production beyond it is paused, not lost (timers shift on) */
    maxHours: 12,
    /** shortest time away that counts (0 = any) */
    minAwaySeconds: 0,
  },

  /** COMPETITIONS (the career's; Developer → Test Battle keeps its own ⬢ rules) */
  competition: {
    /** the standard event's prize in dollars (later events vary, up to $1,000,000) */
    prize: 1000,
    /** the loser's (and a draw's) share of the prize before its territory bonus */
    loserBase: 0.10,
  },

  /** how many ledger lines and one-time keys a career keeps (oldest dropped) */
  ledgerKeep: 200,
  paidKeysKeep: 500,
} as const;

/** A crop's definition (a typed lookup). */
export const cropDef = (id: CropId): CropDef => ECONOMY.crops[id];

/** The price of the nth bot (1-based), or null past the last. */
export function botPrice(n: number): number | null {
  return ECONOMY.bots.prices[n - 1] ?? null;
}

/** Experience needed for a bot to go from level `level` to the next (level 0 = new). */
export function xpToLevel(level: number): number {
  return Math.round(ECONOMY.bots.xp.base * Math.pow(ECONOMY.bots.xp.growth, level));
}

/** A bot's efficiency for its experience (start + perLevel a level, at most max). */
export function botEfficiency(xp: number): number {
  let level = 0, left = xp;
  while (left >= xpToLevel(level)) { left -= xpToLevel(level); level++; }
  const e = ECONOMY.bots.efficiency;
  return Math.min(e.max, e.start + level * ECONOMY.bots.xp.perLevel);
}

/**
 * A career competition's dollars for one side (Joshua's rule): winner prize × (1 + territory%), loser prize × loserBase
 * × (1 + territory%), a draw paid the loser's rule to both. Territory is that side's final percentage, 0..100.
 */
export function careerPrize(outcome: 'win' | 'loss' | 'draw', territoryPct: number, prize: number = ECONOMY.competition.prize): number {
  const t = Math.max(0, Math.min(100, territoryPct)) / 100;
  return Math.round(outcome === 'win' ? prize * (1 + t) : prize * ECONOMY.competition.loserBase * (1 + t));
}
