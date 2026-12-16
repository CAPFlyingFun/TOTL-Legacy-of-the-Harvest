/* =====================================================================
   career/economyConfig.ts — CHAPTER 1 ECONOMY TUNING, ALL IN ONE PLACE (v0.3.119, Joshua 2026-12-15).

   Every number of the career's farm economy lives here, so balancing never means hunting through code. Nothing
   else may hard-code a price, a growth time, a yield, a bot price or an offline rule: read ECONOMY.

   v0.3.124 BUILDABLE PLANTERS AND A SHARED BOT WORKFORCE (Joshua + ChatGPT, Trello 03.10, 2026-12-15): a new career
   starts with $1,000 and no planters: each is bought (Small $75, Medium $125, Large $200) and placed; a planter's size
   scales its crop's seed cost and yield and shortens the crop's growth (10 / 20 / 30 %); bots are no longer given beds,
   they share the work of every planter set to Auto Bot (see `planters` and `bots.work` below).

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
/** v0.3.124 a planter's size (Trello 03.10) */
export type PlanterSize = 'small' | 'medium' | 'large';

/** v0.3.124 one planter size: its price, its footprint, how much it grows against a Medium, how much faster. */
export interface PlanterDef {
  readonly id: PlanterSize;
  readonly name: string;
  /** dollars to buy (and place) one */
  readonly price: number;
  /** its length (along its own x) and width, metres */
  readonly w: number;
  readonly d: number;
  /** its crop capacity against a Medium (seed cost and yield are scaled by it) */
  readonly capacity: number;
  /** how much shorter a crop's growth is in it (0.2: 20% shorter) */
  readonly growthCut: number;
}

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

  /** THE CROPS (their BASE numbers: a Medium planter's seed cost and yield; the base growth time before a planter's cut) */
  crops: {
    lettuce: { id: 'lettuce', name: 'Lettuce', icon: '🥬', seedCost: 20, growSeconds: 10 * 60, yield: 20, price: 3 },
    carrots: { id: 'carrots', name: 'Carrots', icon: '🥕', seedCost: 30, growSeconds: 30 * 60, yield: 40, price: 2.5 },
    tomatoes: { id: 'tomatoes', name: 'Tomatoes', icon: '🍅', seedCost: 50, growSeconds: 60 * 60, yield: 30, price: 6 },
  } satisfies Record<CropId, CropDef>,

  /** THE STARTER BEDS (v0.3.119-0.3.123): the three raised beds an existing career keeps as free Medium planters
   *  (economy.ts migration; homesteadLayout.ts PLOT.beds, in that order). A new career starts with none. */
  beds: ['bed-1', 'bed-2', 'bed-3'] as const,

  /**
   * v0.3.124 THE PLANTERS (Trello 03.10). Capacity scales seed cost and yield (Large: 9 m² / 4.8 m² = 1.875); growth time
   * is the crop's base time × (1 − growthCut). ROUNDING: seed cost to the cent, yield to the nearest whole item (half
   * up): lettuce 10 / 20 / 38, carrots 20 / 40 / 75, tomatoes 15 / 30 / 56; lettuce grows 9 / 8 / 7 minutes.
   */
  planters: {
    small: { id: 'small', name: 'Small', price: 75, w: 2, d: 1.2, capacity: 0.5, growthCut: 0.1 },
    medium: { id: 'medium', name: 'Medium', price: 125, w: 4, d: 1.2, capacity: 1, growthCut: 0.2 },
    large: { id: 'large', name: 'Large', price: 200, w: 6, d: 1.5, capacity: 9 / 4.8, growthCut: 0.3 },
  } satisfies Record<PlanterSize, PlanterDef>,
  /** v0.3.124 selling a planter pays back this share of what was paid for it */
  planterRefund: 0.5,
  /** v0.3.124 the most planters a farm can have (the walk grid's room for them) */
  maxPlanters: 60,

  /** THE TUTORIAL: its first planting grows in this many seconds (whatever the crop), once per career */
  tutorial: { firstGrowSeconds: 45 },

  /** THE FARMING BOTS */
  bots: {
    /** the nth bot bought costs prices[n - 1] */
    prices: [600, 1200, 2500, 5000, 10000, 25000, 50000, 100000] as readonly number[],
    /** work efficiency (v0.3.124: its WORK RATE only, never the crops' growth): a job takes its work ÷ efficiency */
    efficiency: { start: 0.8, max: 1.0 },
    /** experience: one point per harvest it brings in; each level +`perLevel` efficiency, levels at `xpToLevel(n)` */
    xp: { perHarvest: 1, perLevel: 0.02, base: 5, growth: 1.35 },
    /** seconds a bot took to harvest, sell and replant a bed once it was ready (at 100% efficiency; before v0.3.124) */
    turnaroundSeconds: 20,
    /**
     * v0.3.124 THE SHARED WORKFORCE: a job's work (seconds at 100% efficiency, for a Medium planter, × its capacity):
     * harvesting and selling, then planting (together the old 20 s turnaround); how fast a bot flies between jobs (m/s);
     * how many bots can work one planter at once, by size; and the most a choice between equal jobs is swayed (seconds).
     */
    work: { harvestSeconds: 12, plantSeconds: 8, speed: 1.3, crew: { small: 1, medium: 2, large: 3 } as Record<PlanterSize, number>, jitter: 2 },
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

  /**
   * v0.3.126 THE FOUR CURRENCIES (Trello 03.11, approved Dec 15 2026). 💵 Cash: the farm's (above). ⬢ Shards: a flat
   * amount for every completed eligible League match, win or lose (battle upgrades: Global Paint ATK / Tile HP).
   * 🎟 Tokens: so many per point of the team's own territory % (unit slots). 💎 Crystals: from the A.R.C.H. Exchange only.
   * Test Battle uses the same Shard / Token rewards and prices with balances of its own (progression.ts).
   */
  currencies: { shardsPerMatch: 1000, tokensPerTerritoryPoint: 10 },

  /**
   * v0.3.126 THE A.R.C.H. EXCHANGE (Trello 03.11): one Crystal is worth `crystalValue` (dollars, or Shards and Tokens
   * together, half each when refined); every exchange pays the A.R.C.H. fee on top (buying, refining) or has it withheld
   * (cashing out, breaking down). No limits, no cooldowns. With 100 and 8%: refine 54 ⬢ + 54 🎟 → 1 💎; buy $108 → 1 💎;
   * cash out 1 💎 → $92; break down 1 💎 → 92 ⬢ or 92 🎟. Batches are exact multiples.
   */
  exchange: { crystalValue: 100, fee: 0.08 },

  /** how many ledger lines and one-time keys a career keeps (oldest dropped) */  /** how many ledger lines and one-time keys a career keeps (oldest dropped) */
  ledgerKeep: 200,
  paidKeysKeep: 500,
} as const;

/** A crop's definition (a typed lookup). */
export const cropDef = (id: CropId): CropDef => ECONOMY.crops[id];

/** v0.3.124 a planter size's definition */
export const planterDef = (size: PlanterSize): PlanterDef => ECONOMY.planters[size];

const cents = (n: number): number => Math.round(n * 100) / 100;

/**
 * v0.3.124 A CROP IN A PLANTER OF A SIZE (Trello 03.10): its seed cost and yield scaled by the planter's capacity
 * (cost to the cent, yield to the nearest whole item), its growth shortened by the planter's cut. The crop's own
 * definition with those three changed.
 */
export function cropIn(id: CropId, size: PlanterSize): CropDef {
  const c = cropDef(id), p = planterDef(size);
  return { ...c, seedCost: cents(c.seedCost * p.capacity), yield: Math.round(c.yield * p.capacity), growSeconds: Math.round(c.growSeconds * (1 - p.growthCut)) };
}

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
