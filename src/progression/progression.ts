/* =====================================================================
   Permanent progression (v0.3.26) — what you OWN between competitions.

   • ⬢ coins: won in competitions, spent on upgrades between them
   • Global Paint ATK level (1 → 10): adds to every painting weapon's ATK
       effective paint ATK = weapon base ATK + global ATK level − 1
   • Global Tile HP level (1 → 10): every friendly tile starts with it, and
       every tile you capture gets it too
   • the equipped handheld weapon (everyone starts with the Rapid Gun)

   RULE: what you start a competition with is what you finish with. A match
   takes a LOCKED COPY of both sides' loadouts when it begins (lockLoadout);
   nothing bought or changed afterwards affects that match, and nothing can
   be bought while a competition is running.

   Rewards are paid once per COMPLETED competition (the clock ran out), never
   for an early end, and never twice for the same match.

   Pure TypeScript + a storage adapter, so the rules are unit-tested without
   a browser. Saved in this browser under 'tovl-progress-v1'.
   ===================================================================== */
import { CONFIG, WEAPON_DEFAULTS, STARTING_WEAPON } from '../sim/config';

export type UpgradeId = 'paintAtk' | 'tileHp';

export interface Progress {
  /** ⬢ coins to spend on upgrades. */
  coins: number;
  levels: Record<UpgradeId, number>;
  /** Equipped handheld weapon id (equipment database). */
  handheld: string;
  /** Matches already paid out (most recent ids), so a reward can't be paid twice. */
  rewarded: string[];
}

/** Everything a side brings into a competition — locked when it starts. */
export interface Loadout {
  readonly paintAtkLevel: number;
  readonly tileHpLevel: number;
  readonly handheld: string;
  /** Battle-point income per second before the territory bonus (future upgrade). */
  readonly baseIncome: number;
}

export interface Storage { get(): string | null; set(v: string): void }

const KEY = 'tovl-progress-v1';
const browserStorage: Storage = {
  get: () => { try { return globalThis.localStorage?.getItem(KEY) ?? null; } catch { return null; } },
  set: v => { try { globalThis.localStorage?.setItem(KEY, v); } catch { /* ignore */ } }
};

export function freshProgress(): Progress {
  return { coins: 0, levels: { paintAtk: 1, tileHp: 1 }, handheld: STARTING_WEAPON, rewarded: [] };
}

export class Progression {
  state: Progress;
  /** Set by the game while a competition is running: no purchases or equipment changes. */
  inCompetition = false;
  private listeners: (() => void)[] = [];

  constructor(private readonly store: Storage = browserStorage) {
    this.state = this.load();
  }

  private load(): Progress {
    const base = freshProgress();
    try {
      const s = JSON.parse(this.store.get() || 'null');
      if (!s || typeof s !== 'object') return base;
      const lv = (v: unknown, id: UpgradeId) =>
        Math.max(1, Math.min(CONFIG.upgrades[id].max, Math.floor(Number(v) || 1)));
      const hand = typeof s.handheld === 'string' && isEquippableHandheld(s.handheld) ? s.handheld : STARTING_WEAPON;
      return {
        coins: Math.max(0, Math.floor(Number(s.coins) || 0)),
        levels: { paintAtk: lv(s.levels?.paintAtk, 'paintAtk'), tileHp: lv(s.levels?.tileHp, 'tileHp') },
        handheld: hand,
        rewarded: Array.isArray(s.rewarded) ? s.rewarded.filter((x: unknown) => typeof x === 'string').slice(-50) : []
      };
    } catch { return base; }
  }

  private save(): void {
    this.store.set(JSON.stringify(this.state));
    for (const fn of this.listeners) fn();
  }
  onChange(fn: () => void): void { this.listeners.push(fn); }

  /* ---------------- upgrades (between competitions only) ---------------- */

  /** ⬢ cost of the next level, or null at max level. */
  nextCost(id: UpgradeId): number | null {
    const u = CONFIG.upgrades[id], lv = this.state.levels[id];
    return lv >= u.max ? null : u.costs[lv - 1] ?? null;
  }

  /** Why the next level can't be bought right now (null = it can). */
  blocker(id: UpgradeId): string | null {
    const cost = this.nextCost(id);
    if (cost === null) return 'Max level';
    if (this.inCompetition) return 'Locked during a competition';
    if (this.state.coins < cost) return 'Not enough ⬢';
    return null;
  }

  buy(id: UpgradeId): boolean {
    if (this.blocker(id)) return false;
    this.state.coins -= this.nextCost(id)!;
    this.state.levels[id]++;
    this.save();
    return true;
  }

  /** Equip a different handheld weapon (between competitions; only built ones). */
  equip(id: string): boolean {
    if (this.inCompetition || !isEquippableHandheld(id)) return false;
    this.state.handheld = id; this.save();
    return true;
  }

  /* ---------------- competitions ---------------- */

  /** A locked copy of the player's loadout for a competition that starts now. */
  lockLoadout(): Loadout {
    return Object.freeze({
      paintAtkLevel: this.state.levels.paintAtk,
      tileHpLevel: this.state.levels.tileHp,
      handheld: this.state.handheld,
      baseIncome: CONFIG.points.baseIncome
    });
  }

  /**
   * Pay the reward for a finished competition, once. Returns the coins paid
   * (0 if it ended early or was already paid).
   */
  award(matchId: string, result: { reason: string; winner: 'orange' | 'lettuce' | 'draw'; orange: number }, prize = CONFIG.rewards.prize): number {
    if ((result.reason !== 'time' && result.reason !== 'overtime') || this.state.rewarded.includes(matchId)) return 0;
    const coins = rewardFor(result.winner === 'orange' ? 'win' : result.winner === 'draw' ? 'draw' : 'loss', result.orange, prize);
    this.state.coins += coins;
    this.state.rewarded = [...this.state.rewarded, matchId].slice(-50);
    this.save();
    return coins;
  }

  /* ---------------- developer tools ---------------- */
  devAddCoins(n: number): void { this.state.coins = Math.max(0, this.state.coins + n); this.save(); }
  devSetLevel(id: UpgradeId, lv: number): void {
    this.state.levels[id] = Math.max(1, Math.min(CONFIG.upgrades[id].max, Math.floor(lv))); this.save();
  }
  devReset(): void { this.state = freshProgress(); this.save(); }
}

/**
 * Competition reward in ⬢ for one side.
 *   win  → 100% of the prize
 *   loss → 10% participation + 10% of your final territory share
 *          (35% territory of a 1,000 prize → 100 + 35 = 135)
 *   draw → the same as a loss (each side gets its participation share)
 */
export function rewardFor(outcome: 'win' | 'loss' | 'draw', territoryPct: number, prize = CONFIG.rewards.prize): number {
  if (outcome === 'win') return Math.round(prize);
  const r = CONFIG.rewards;
  return Math.round(prize * (r.loserBase + r.loserPerTerritory * Math.max(0, Math.min(100, territoryPct)) / 100));
}

/** Effective paint ATK of a weapon for a side: weapon base ATK + global ATK level − 1 (support gear stays 0). */
export function effectiveAtk(weaponId: string, paintAtkLevel: number): number {
  const w = WEAPON_DEFAULTS[weaponId];
  if (!w || !w.attacks) return 0;
  return w.atk + paintAtkLevel - 1;
}

/** Can this be equipped as a handheld weapon right now (handheld + built)? */
export function isEquippableHandheld(id: string): boolean {
  const w = WEAPON_DEFAULTS[id];
  return !!w && w.category === 'handheld' && w.status === 'live';
}

/** The opponent's starting stats (developer tools for now; tiers / personalities later). */
const OPP_KEY = 'tovl-opponent-v1';
export interface OpponentSetup { paintAtkLevel: number; tileHpLevel: number }
export function loadOpponent(): OpponentSetup {
  try {
    const s = JSON.parse(globalThis.localStorage?.getItem(OPP_KEY) || 'null') || {};
    const lv = (v: unknown, id: UpgradeId) => Math.max(1, Math.min(CONFIG.upgrades[id].max, Math.floor(Number(v) || 1)));
    return { paintAtkLevel: lv(s.paintAtkLevel, 'paintAtk'), tileHpLevel: lv(s.tileHpLevel, 'tileHp') };
  } catch { return { paintAtkLevel: 1, tileHpLevel: 1 }; }
}
export function saveOpponent(o: OpponentSetup): void {
  try { globalThis.localStorage?.setItem(OPP_KEY, JSON.stringify(o)); } catch { /* ignore */ }
}
export function opponentLoadout(o: OpponentSetup = loadOpponent()): Loadout {
  return Object.freeze({ paintAtkLevel: o.paintAtkLevel, tileHpLevel: o.tileHpLevel, handheld: STARTING_WEAPON, baseIncome: CONFIG.points.baseIncome });
}
