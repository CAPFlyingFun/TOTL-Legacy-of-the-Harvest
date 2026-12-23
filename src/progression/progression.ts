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

   v0.3.119 EACH CAREER ITS OWN (Trello C1.5): while a career is played (career/league/careerScope.ts) the browser's
   progress is read and written under 'totl-career-<slot>-progress' instead, and the game's one Progression reloads
   when the career opens or is left. Test Battle keeps 'tovl-progress-v1' and its ⬢ rules exactly as before.

   v0.3.126 THE FOUR CURRENCIES (Trello 03.11): `coins` are ⬢ SHARDS (an old save's ⬢ are its Shards, 1 : 1) and `tokens`
   are 🎟 TOKENS (0 in an old save). A completed match pays 1,000 Shards, win or lose, and 10 Tokens per territory point
   of the side played (either faction; ECONOMY.currencies). Upgrades cost Shards (300 … 2,900), unit slots Tokens
   (1,200 / 2,000 / 5,000). This is Test Battle's own wallet; a career's battle upgrades are paid from the career's wallet
   (the 🏆 League card, `buyWith` / `buySlotWith`) and its old ⬢ were moved into that wallet (economy.ts toV3).

   v0.3.133 CHAPTER GATES (Trello 03.13): in a career, the chapter limits how far each upgrade and the unit slots may be
   bought (career/chapterGate.ts); levels already owned above a limit stay. Test Battle has no limits.
   ===================================================================== */
import { CONFIG, WEAPON_DEFAULTS, STARTING_WEAPON } from '../sim/config';
import { ECONOMY } from '../career/economyConfig';
import { gateNow } from '../career/chapterGate';
import { onCareerScope, scopedKey, SCOPED_NAMES } from '../career/league/careerScope';

export type UpgradeId = 'paintAtk' | 'tileHp';

export interface Progress {
  /** ⬢ Shards to spend on upgrades (v0.3.126: the old ⬢ coins, 1 : 1). */
  coins: number;
  /** v0.3.126 🎟 Tokens to spend on unit slots. */
  tokens: number;
  levels: Record<UpgradeId, number>;
  /** Equipped handheld weapon id (equipment database). */
  handheld: string;
  /** Matches already paid out (most recent ids), so a reward can't be paid twice. */
  rewarded: string[];
  /** v0.3.43: unit slots owned (2 → 5) and the units in them, in order. */
  unitSlots: number;
  loadout: string[];
}

/** Everything a side brings into a competition — locked when it starts. */
export interface Loadout {
  readonly paintAtkLevel: number;
  readonly tileHpLevel: number;
  readonly handheld: string;
  /** Battle-point income per second before the territory bonus (future upgrade). */
  readonly baseIncome: number;
  /** v0.3.43: the unit cards brought into this battle (equipment kinds). Missing = every unit (tests, old saves). */
  readonly units?: readonly string[];
}

/** v0.3.43: every unit that can go in a loadout, in card order (Scout is listed but not deployable yet). */
export const LOADOUT_UNITS = ['rapidGunTurret', 'shieldWall', 'cannon', 'reloadTable', 'scout'] as const;
/** Units that actually work in battle today. */
export const READY_UNITS: readonly string[] = ['rapidGunTurret', 'shieldWall', 'cannon', 'reloadTable'];

export interface Storage { get(): string | null; set(v: string): void }

const KEY = 'tovl-progress-v1';
/** (v0.3.119 the global key, or the career's own while one is played) */
const keyNow = (): string => scopedKey(KEY, SCOPED_NAMES.progress);
const browserStorage: Storage = {
  get: () => { try { return globalThis.localStorage?.getItem(keyNow()) ?? null; } catch { return null; } },
  set: v => { try { globalThis.localStorage?.setItem(keyNow(), v); } catch { /* ignore */ } }
};

export function freshProgress(): Progress {
  return { coins: 0, tokens: 0, levels: { paintAtk: 1, tileHp: 1 }, handheld: STARTING_WEAPON, rewarded: [], unitSlots: CONFIG.unitSlots.start, loadout: [...CONFIG.unitSlots.defaultLoadout] };
}

export class Progression {
  state: Progress;
  /** Set by the game while a competition is running: no purchases or equipment changes. */
  inCompetition = false;
  private listeners: (() => void)[] = [];
  /** v0.3.119 true while the listeners hear a RELOAD (another career's upgrades shown), not a change made here */
  reloading = false;

  constructor(private readonly store: Storage = browserStorage) {
    this.state = this.load();
    // (v0.3.119 the browser's progress follows the career being played; a test's own store never does)
    if (store === browserStorage) onCareerScope(() => this.reload());
  }

  /** v0.3.119 Read again from the store (a career opened or left): its listeners told, nothing written. */
  reload(): void {
    this.state = this.load();
    this.reloading = true;
    try { for (const fn of this.listeners) fn(); } finally { this.reloading = false; }
  }

  private load(): Progress {
    const base = freshProgress();
    try {
      const s = JSON.parse(this.store.get() || 'null');
      if (!s || typeof s !== 'object') return base;
      const lv = (v: unknown, id: UpgradeId) =>
        Math.max(1, Math.min(CONFIG.upgrades[id].max, Math.floor(Number(v) || 1)));
      const hand = typeof s.handheld === 'string' && isEquippableHandheld(s.handheld) ? s.handheld : STARTING_WEAPON;
      const slots = Math.max(CONFIG.unitSlots.start, Math.min(CONFIG.unitSlots.max, Math.floor(Number(s.unitSlots) || CONFIG.unitSlots.start)));
      return {
        coins: Math.max(0, Math.floor(Number(s.coins) || 0)),
        tokens: Math.max(0, Math.floor(Number(s.tokens) || 0)),
        levels: { paintAtk: lv(s.levels?.paintAtk, 'paintAtk'), tileHp: lv(s.levels?.tileHp, 'tileHp') },
        handheld: hand,
        rewarded: Array.isArray(s.rewarded) ? s.rewarded.filter((x: unknown) => typeof x === 'string').slice(-50) : [],
        unitSlots: slots,
        loadout: cleanLoadout(s.loadout, slots)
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

  /** v0.3.133 "Opens in Chapter 2" when the career's chapter stops here (null: it may go on; Test Battle: always null). */
  chapterGate(id: UpgradeId | 'unitSlots'): string | null {
    const next = id === 'unitSlots' ? this.state.unitSlots + 1 : this.state.levels[id] + 1;
    return (id === 'unitSlots' ? this.nextSlotCost() : this.nextCost(id)) === null ? null : gateNow(id, next);
  }

  /** Why the next level can't be bought right now (null = it can). */
  blocker(id: UpgradeId): string | null {
    const cost = this.nextCost(id);
    if (cost === null) return 'Max level';
    const gate = this.chapterGate(id);
    if (gate) return gate;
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

  /* ---------------- v0.3.43 unit slots + loadout ---------------- */

  /** 🎟 price of the next unit slot (v0.3.126 Tokens), or null when all are owned. */
  nextSlotCost(): number | null {
    const i = this.state.unitSlots - CONFIG.unitSlots.start;
    return this.state.unitSlots >= CONFIG.unitSlots.max ? null : CONFIG.unitSlots.costs[i] ?? null;
  }
  /** Why the next unit slot can't be bought right now (null = it can). */
  slotBlocker(): string | null {
    const cost = this.nextSlotCost();
    if (cost === null) return 'All slots unlocked';
    const gate = this.chapterGate('unitSlots');
    if (gate) return gate;
    if (this.inCompetition) return 'Locked during a competition';
    if (this.state.tokens < cost) return 'Not enough 🎟';
    return null;
  }
  buySlot(): boolean {
    if (this.slotBlocker()) return false;
    this.state.tokens -= this.nextSlotCost()!;
    this.state.unitSlots++;
    this.save();
    return true;
  }
  /** Why `kind` can't be added to the loadout right now (null = it can). */
  loadoutBlocker(kind: string): string | null {
    if (this.inCompetition) return 'Locked during a competition';
    if (!READY_UNITS.includes(kind)) return 'Coming soon';
    if (this.state.loadout.includes(kind)) return null;
    if (this.state.loadout.length >= this.state.unitSlots) return 'All slots full';
    return null;
  }
  /** Add a unit to the loadout, or take it out if it's already in (between competitions). */
  toggleLoadout(kind: string): boolean {
    if (this.inCompetition) return false;
    const lo = this.state.loadout, at = lo.indexOf(kind);
    if (at >= 0) { lo.splice(at, 1); this.save(); return true; }
    if (this.loadoutBlocker(kind)) return false;
    lo.push(kind); this.save();
    return true;
  }

  /* ---------------- competitions ---------------- */

  /** A locked copy of the player's loadout for a competition that starts now. */
  lockLoadout(): Loadout {
    return Object.freeze({
      paintAtkLevel: this.state.levels.paintAtk,
      tileHpLevel: this.state.levels.tileHp,
      handheld: this.state.handheld,
      baseIncome: CONFIG.points.baseIncome,
      units: Object.freeze([...this.state.loadout])
    });
  }

  /**
   * Pay the reward for a finished competition, once (v0.3.126): ⬢ Shards and 🎟 Tokens for the side played (`side`,
   * either faction). Nothing for an early end or a match already paid.
   */
  award(matchId: string, result: { reason: string; winner: 'orange' | 'lettuce' | 'draw'; orange: number; lettuce?: number }, side: 'orange' | 'lettuce' = 'orange'): { shards: number; tokens: number } {
    if ((result.reason !== 'time' && result.reason !== 'overtime') || this.state.rewarded.includes(matchId)) return { shards: 0, tokens: 0 };
    const territory = side === 'lettuce' ? (result.lettuce ?? 100 - result.orange) : result.orange;
    const r = matchReward(territory);
    this.state.coins += r.shards;
    this.state.tokens += r.tokens;
    this.state.rewarded = [...this.state.rewarded, matchId].slice(-50);
    this.save();
    return r;
  }

  /* ---------------- v0.3.125 a career's upgrades, between League matches (the 🏆 League card) ---------------- */

  /** v0.3.125 Buy the next level paid another way (v0.3.126: the career wallet's Shards): `pay(cost)` takes it, false if it can't. */
  buyWith(id: UpgradeId, pay: (coinCost: number) => boolean): boolean {
    const cost = this.nextCost(id);
    if (cost === null || this.inCompetition || this.chapterGate(id) || !pay(cost)) return false;
    this.state.levels[id]++;
    this.save();
    return true;
  }

  /** v0.3.125 The next unit slot paid another way (v0.3.126: the career wallet's Tokens), as `buyWith`. */
  buySlotWith(pay: (coinCost: number) => boolean): boolean {
    const cost = this.nextSlotCost();
    if (cost === null || this.inCompetition || this.chapterGate('unitSlots') || !pay(cost)) return false;
    this.state.unitSlots++;
    this.save();
    return true;
  }

  /* ---------------- developer tools ---------------- */
  devAddCoins(n: number): void { this.state.coins = Math.max(0, this.state.coins + n); this.save(); }
  /** v0.3.126 dev: 🎟 Tokens */
  devAddTokens(n: number): void { this.state.tokens = Math.max(0, this.state.tokens + n); this.save(); }
  devSetLevel(id: UpgradeId, lv: number): void {
    this.state.levels[id] = Math.max(1, Math.min(CONFIG.upgrades[id].max, Math.floor(lv))); this.save();
  }
  devReset(): void { this.state = freshProgress(); this.save(); }
  /** v0.3.43 dev: own every unit slot (or go back to the start). */
  devSetUnitSlots(n: number): void {
    this.state.unitSlots = Math.max(CONFIG.unitSlots.start, Math.min(CONFIG.unitSlots.max, Math.floor(n)));
    this.state.loadout = cleanLoadout(this.state.loadout, this.state.unitSlots);
    this.save();
  }
}

/** v0.3.126 a completed match's reward (Trello 03.11): Shards win or lose, Tokens by the side's territory. */
export function matchReward(territoryPct: number): { shards: number; tokens: number } {
  const c = ECONOMY.currencies, t = Math.max(0, Math.min(100, Number(territoryPct) || 0));
  return { shards: c.shardsPerMatch, tokens: Math.round(t * c.tokensPerTerritoryPoint) };
}

/**
 * (before v0.3.126) Competition reward in ⬢ for one side.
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
export function opponentLoadout(o: OpponentSetup = loadOpponent(), slots: number = CONFIG.unitSlots.max): Loadout {
  return Object.freeze({ paintAtkLevel: o.paintAtkLevel, tileHpLevel: o.tileHpLevel, handheld: STARTING_WEAPON, baseIncome: CONFIG.points.baseIncome,
    units: Object.freeze(botUnits(slots)) });
}

/** v0.3.43: the bot's units for this many slots (its own picks, in CONFIG.unitSlots.botOrder). */
export function botUnits(slots: number): string[] {
  return CONFIG.unitSlots.botOrder.slice(0, Math.max(0, slots));
}

/** A saved loadout made valid: known units, no repeats, no more than the slots owned. */
export function cleanLoadout(v: unknown, slots: number): string[] {
  if (!Array.isArray(v)) return [...CONFIG.unitSlots.defaultLoadout].slice(0, slots);
  const out: string[] = [];
  for (const k of v) if (typeof k === 'string' && (LOADOUT_UNITS as readonly string[]).includes(k) && !out.includes(k)) out.push(k);
  return out.slice(0, slots);
}

/** v0.3.125 the game's own Progression (game.ts sets it): the League card reads and buys a career's upgrades through it. */
let shared: Progression | null = null;
export function setSharedProgression(p: Progression): void { shared = p; }
export const sharedProgression = (): Progression | null => shared;
