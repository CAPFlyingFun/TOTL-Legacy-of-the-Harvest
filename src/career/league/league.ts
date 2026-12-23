/* =====================================================================
   career/league/league.ts — THE HARVEST LEAGUE'S RULES: THE PRIZE, PAID ONCE, AND THE STORY'S TRIGGERS KEPT FOR HOME
   (v0.3.119, Chapter 1, Trello C1.5). Pure functions over a Storage-like store (tests pass an in-memory one).

   THE PRIZE (Joshua, 00.04; economyConfig.ts careerPrize): the winner gets prize × (1 + its territory %), the loser
   (and a draw) 10% of the prize × (1 + its territory %). It is paid in DOLLARS into the slot's own EconomyState, through
   the one ledger, with the one-time key `match-<matchId>`: a second end event for the same match pays nothing. It is
   never paid into Test Battle's ⬢ coins. v0.3.126 (Trello 03.11): with it, in the same one-time transaction, 1,000 ⬢ Shards
   (win or lose) and 10 🎟 Tokens per territory point of the career's side (ECONOMY.currencies). As Test Battle's ⬢ (progression.ts `award`), only a COMPLETED competition
   pays: one ended early (surrender, the developer's end) or left from the pause menu pays nothing.

   v0.3.133 LEAGUE POINTS (Trello 03.13): a completed match earns 3 for a win, 2 for a draw, 1 for a loss (chapterConfig.ts),
   added only when that same one-time transaction goes through, so a reload can never pay them twice.

   THE STORY'S TRIGGERS: the Story module lives in the Homestead, which is closed while the match is played. So
   'competition-finished' and 'returned-home' are kept for the slot (`totl-career-<slot>-league-pending`) and raised
   by the League's Homestead module on the first frame after the Homestead opens again (homestead/career/leagueModule.ts),
   when every career module, the Story's included, is listening. They belong to the career that queued them: a New
   Game in the slot drops them.
   ===================================================================== */
import { ECONOMY, careerPrize } from '../economyConfig';
import { CHAPTER2_GOALS, LEAGUE_POINTS } from '../chapterConfig';
import { chapterPoints, loadEconomy, saveEconomy, transact, type EconomyStore, type Leg } from '../economy';
import { matchReward } from '../../progression/progression';
import type { StoryTrigger } from '../story/storyTypes';
import { dollars } from './leagueConfig';

/** What the end of a match tells the League (sim/match.ts MatchResult, the part it needs). */
export interface LeagueResult {
  reason: string;
  winner: 'orange' | 'lettuce' | 'draw';
  /** Orange's final territory % */
  orange: number;
  /** Lettuce's final territory % (v0.3.120: read when the career plays Lettuce) */
  lettuce?: number;
}

export type LeagueOutcome = 'win' | 'loss' | 'draw';

export interface LeaguePayout {
  outcome: LeagueOutcome;
  /** the career's side's territory %, 0..100 */
  territory: number;
  /** the dollars this match is worth (0: ended early) */
  amount: number;
  /** paid now (false: ended early, or already paid by an earlier end event) */
  paid: boolean;
  early: boolean;
  /** the rule, in words, as the results show it */
  rule: string;
  /** the slot's balance after it */
  balance: number;
  /** v0.3.126 ⬢ Shards and 🎟 Tokens this match is worth (0: ended early) */
  shards: number;
  tokens: number;
  /** v0.3.133 League Points this match is worth (0: ended early), and the chapter's goal after it (null: it has none) */
  points: number;
  goal: { have: number; need: number } | null;
}

/** v0.3.126 a completed match's Shards (win or lose) and Tokens (so many per territory point of the career's side) */
export const matchCurrencies = (territory: number): { shards: number; tokens: number } => matchReward(territory);

/** Only a competition whose clock ran out (or its overtime) pays, as Test Battle's ⬢ (progression.ts award). */
export const completed = (reason: string): boolean => reason === 'time' || reason === 'overtime';

/** won, drawn or lost by the career's side (v0.3.120: a Lettuce career plays Lettuce) */
export const outcomeOf = (r: LeagueResult, side: 'orange' | 'lettuce' = 'orange'): LeagueOutcome => (r.winner === side ? 'win' : r.winner === 'draw' ? 'draw' : 'loss');
/** the career's side's final territory % */
export const territoryOf = (r: LeagueResult, side: 'orange' | 'lettuce' = 'orange'): number =>
  Math.max(0, Math.min(100, Number(side === 'lettuce' ? (r.lettuce ?? 100 - r.orange) : r.orange) || 0));

/** The ledger's one-time key for a match's prize. */
export const prizeKey = (matchId: string): string => `match-${matchId}`;

/** The prize rule in words ("Winner: $1,000 × (1 + 80.0% territory)"). */
export function prizeRule(outcome: LeagueOutcome, territory: number, early: boolean, prize: number, loserBase: number): string {
  if (early) return 'No prize: the competition ended early';
  const t = `(1 + ${territory.toFixed(1)}% territory)`;
  if (outcome === 'win') return `Winner: ${dollars(prize)} × ${t}`;
  return `${outcome === 'draw' ? 'Draw' : 'Runner-up'}: ${Math.round(loserBase * 100)}% of ${dollars(prize)} × ${t}`;
}

/**
 * THE END OF A CAREER MATCH: its prize paid ONCE into the slot's economy (nothing for an early end) and saved.
 * `prize` / `loserBase`: the event's (ECONOMY.competition by default, through careerPrize).
 */
export function payLeaguePrize(slot: number, career: string, matchId: string, r: LeagueResult,
  opts: { prize?: number; loserBase?: number; store?: EconomyStore | null; now?: number; side?: 'orange' | 'lettuce' } = {}): LeaguePayout {
  const outcome = outcomeOf(r, opts.side), territory = territoryOf(r, opts.side);
  const early = !completed(r.reason);
  const prize = opts.prize ?? ECONOMY.competition.prize, loserBase = opts.loserBase ?? ECONOMY.competition.loserBase;
  const amount = early ? 0 : careerPrize(outcome, territory, prize);
  const points = early ? 0 : LEAGUE_POINTS[outcome];
  const { shards, tokens } = early ? { shards: 0, tokens: 0 } : matchCurrencies(territory);
  const econ = loadEconomy(slot, career, opts.store, opts.now);
  let paid = false;
  if (!early) {
    // (v0.3.126 the cash prize, the Shards and the Tokens: one transaction, one key, paid once)
    const legs: Leg[] = [];
    if (amount > 0) legs.push({ currency: 'cash', amount });
    if (shards > 0) legs.push({ currency: 'shards', amount: shards });
    if (tokens > 0) legs.push({ currency: 'tokens', amount: tokens });
    paid = transact(econ, legs, 'competition', { key: prizeKey(matchId), note: `🏆 Harvest League · ${outcome}`, at: opts.now }) !== null;
    if (paid) { econ.totals.competitions++; econ.league.points += points; saveEconomy(slot, econ, opts.store); }
  }
  return { outcome, territory, amount, paid, early, rule: prizeRule(outcome, territory, early, prize, loserBase), balance: econ.cash, shards, tokens,
    points, goal: econ.chapter === 2 ? { have: Math.min(CHAPTER2_GOALS.leaguePoints, chapterPoints(econ)), need: CHAPTER2_GOALS.leaguePoints } : null };
}

// ---- THE STORY'S TRIGGERS, KEPT FOR HOME ------------------------------------------------------------------------------

type PendingStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const deviceStore = (): PendingStore | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
export const pendingKey = (slot: number): string => `totl-career-${slot}-league-pending`;

interface Pending { career: string; triggers: StoryTrigger[] }

function readPending(slot: number, store: PendingStore | null): Pending | null {
  try {
    const p = JSON.parse(store?.getItem(pendingKey(slot)) || 'null') as Pending | null;
    return p && typeof p.career === 'string' && Array.isArray(p.triggers) ? p : null;
  } catch { return null; }
}

/** Keep a trigger for the career's next Homestead visit. */
export function queueTrigger(slot: number, career: string, t: StoryTrigger, store: PendingStore | null = deviceStore()): void {
  const p = readPending(slot, store);
  const triggers = p && p.career === career ? p.triggers : [];
  triggers.push(t);
  try { store?.setItem(pendingKey(slot), JSON.stringify({ career, triggers: triggers.slice(-20) })); } catch { /* (no storage) */ }
}

/** The career's kept triggers, in order, taken (each raised once); another career's are dropped. */
export function takeTriggers(slot: number, career: string, store: PendingStore | null = deviceStore()): StoryTrigger[] {
  const p = readPending(slot, store);
  try { store?.removeItem(pendingKey(slot)); } catch { /* (no storage) */ }
  return p && p.career === career ? p.triggers : [];
}
