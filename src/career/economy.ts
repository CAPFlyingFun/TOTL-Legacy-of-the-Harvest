/* =====================================================================
   career/economy.ts — THE CAREER'S FARM ECONOMY: ITS STATE, ITS ONE LEDGER, ITS PRODUCTION AND OFFLINE CATCH-UP
   (v0.3.119, Chapter 1 "A New Beginning"; the shared contract every career agent builds on — Trello 00.04).

   ONE STATE A CAREER SLOT, kept beside the slot's other saves under `totl-career-<slot>-economy` (career/saves.ts keeps
   the slot's name and calendar, homestead/run/homesteadSave.ts its Homestead): the money, the ledger, the beds, the
   harvested stock, the bots and the time it was last simulated to.

   THE RULES THAT KEEP IT HONEST
     • MONEY MOVES ONLY THROUGH `credit` / `debit`. Each line is written to the ledger with its reason; a one-time key
       (a match's id, the offline catch-up's time) can be paid once only, so nothing is ever paid twice.
     • PRODUCTION IS ONE DETERMINISTIC SIMULATION (`advance`), from the last simulated time to a later one. The same code
       runs every frame while playing and once for the time away, so offline can never earn what playing would not.
     • OFFLINE (`catchUp`): 100% of the simulated net (seeds bought by the bots taken off), up to ECONOMY.offline.maxHours;
       time past the cap is PAUSED, not lost (every timer moves on by it, partial growth kept); only the career played
       last earns: opening another slot pauses its time away; offline touches nothing but this state (no story, no
       family, no vitals).
   Pure functions over the state (tests pass one in), plus `loadEconomy` / `saveEconomy` for localStorage, every read and
   write in try/catch (a private window or a full disk never throws into the game).
   ===================================================================== */
import { ECONOMY, botEfficiency, botPrice, cropDef, type CropId } from './economyConfig';

export type BedId = (typeof ECONOMY.beds)[number];

export interface BedState {
  id: BedId;
  /** what grows in it now (null: empty) */
  crop: CropId | null;
  /** when it was planted and when it is ready (ms since 1970: Date.now()'s) */
  plantedAt: number;
  readyAt: number;
  /** the crop a bot plants here when it replants (the player's choice; the last crop planted by default) */
  autoCrop: CropId | null;
}

export interface BotState {
  /** 'bot-1'... in the order bought */
  id: string;
  /** experience from its work (economyConfig.ts botEfficiency) */
  xp: number;
  /** the beds it tends */
  beds: BedId[];
}

export interface LedgerLine {
  /** ms */
  at: number;
  /** + in, − out */
  amount: number;
  /** what for: 'sale', 'seeds', 'bot', 'competition', 'offline', 'dev'... */
  reason: string;
  /** a short note shown in the ledger ('20 🥬 Lettuce', 'Bot 1'...) */
  note?: string;
}

export interface EconomyState {
  version: 1;
  /** the career's `created` (career/saves.ts): a New Game in the same slot starts afresh */
  career: string;
  cash: number;
  ledger: LedgerLine[];
  /** one-time keys already paid (newest last) */
  paid: string[];
  beds: BedState[];
  /** harvested by hand and not yet sold */
  stock: Record<CropId, number>;
  bots: BotState[];
  /** the time production was last simulated to (ms) */
  simAt: number;
  /** the tutorial's short first growth is used once */
  tutorialGrowUsed: boolean;
  /** lifetime totals */
  totals: { earned: number; spent: number; harvested: number; botHarvests: number };
}

/** What a stretch of simulated time did (shown by the offline card and the HUD). */
export interface ProductionReport {
  seconds: number;
  harvests: { bed: BedId; crop: CropId; count: number; dollars: number; byBot: boolean }[];
  seedsBought: number;
  net: number;
}

// ---- THE STATE --------------------------------------------------------------------------------------------------------

export function newEconomy(career: string, now: number = Date.now()): EconomyState {
  return {
    version: 1,
    career,
    cash: ECONOMY.startCash,
    ledger: [{ at: now, amount: ECONOMY.startCash, reason: 'start', note: 'Starting balance' }],
    paid: [],
    beds: ECONOMY.beds.map((id) => ({ id, crop: null, plantedAt: 0, readyAt: 0, autoCrop: null })),
    stock: { lettuce: 0, carrots: 0, tomatoes: 0 },
    bots: [],
    simAt: now,
    tutorialGrowUsed: false,
    totals: { earned: 0, spent: 0, harvested: 0, botHarvests: 0 },
  };
}

export type EconomyStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const storeOf = (): EconomyStore | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
export const economyKey = (slot: number): string => `totl-career-${slot}-economy`;
/** the career slot played last: the only one that earns offline */
export const ACTIVE_CAREER_KEY = 'totl-career-active';

/** The slot's economy, or a new one (no save yet, unreadable, or another career in the slot). */
export function loadEconomy(slot: number, career: string, store: EconomyStore | null = storeOf(), now: number = Date.now()): EconomyState {
  try {
    const raw = store?.getItem(economyKey(slot));
    if (raw) {
      const s = JSON.parse(raw) as Partial<EconomyState>;
      if (s && s.version === 1 && s.career === career && Number.isFinite(s.cash)) {
        const fresh = newEconomy(career, now);
        return {
          ...fresh, ...s,
          beds: fresh.beds.map((b) => ({ ...b, ...(s.beds ?? []).find((x) => x.id === b.id) })),
          stock: { ...fresh.stock, ...s.stock },
          totals: { ...fresh.totals, ...s.totals },
          ledger: Array.isArray(s.ledger) ? s.ledger : fresh.ledger,
          paid: Array.isArray(s.paid) ? s.paid : [],
          bots: Array.isArray(s.bots) ? s.bots : [],
          simAt: Number.isFinite(s.simAt) ? Number(s.simAt) : now,
        } as EconomyState;
      }
    }
  } catch { /* (a damaged save: a new one) */ }
  return newEconomy(career, now);
}

export function saveEconomy(slot: number, state: EconomyState, store: EconomyStore | null = storeOf()): boolean {
  try { store?.setItem(economyKey(slot), JSON.stringify(state)); return !!store; } catch { return false; }
}

export function clearEconomy(slot: number, store: EconomyStore | null = storeOf()): void {
  try { store?.removeItem(economyKey(slot)); } catch { /* (no storage) */ }
}

// ---- THE LEDGER: the only way money moves ------------------------------------------------------------------------------

function line(state: EconomyState, amount: number, reason: string, note: string | undefined, at: number): void {
  state.ledger.push({ at, amount, reason, note });
  if (state.ledger.length > ECONOMY.ledgerKeep) state.ledger.splice(0, state.ledger.length - ECONOMY.ledgerKeep);
}

/** Has this one-time key been paid? */
export const wasPaid = (state: EconomyState, key: string): boolean => state.paid.includes(key);

function markPaid(state: EconomyState, key: string): void {
  state.paid.push(key);
  if (state.paid.length > ECONOMY.paidKeysKeep) state.paid.splice(0, state.paid.length - ECONOMY.paidKeysKeep);
}

/** Pay money in. With a `key`, once only: false (and nothing paid) if that key was paid before. */
export function credit(state: EconomyState, amount: number, reason: string, opts: { key?: string; note?: string; at?: number } = {}): boolean {
  if (!(amount > 0)) return false;
  if (opts.key) { if (wasPaid(state, opts.key)) return false; markPaid(state, opts.key); }
  state.cash = round2(state.cash + amount);
  state.totals.earned = round2(state.totals.earned + amount);
  line(state, round2(amount), reason, opts.note, opts.at ?? Date.now());
  emit({ type: 'cash' });
  return true;
}

/** Take money out; false (and nothing taken) if there is not enough, or the key was taken before. */
export function debit(state: EconomyState, amount: number, reason: string, opts: { key?: string; note?: string; at?: number } = {}): boolean {
  if (!(amount > 0) || state.cash + 1e-9 < amount) return false;
  if (opts.key) { if (wasPaid(state, opts.key)) return false; markPaid(state, opts.key); }
  state.cash = round2(state.cash - amount);
  state.totals.spent = round2(state.totals.spent + amount);
  line(state, -round2(amount), reason, opts.note, opts.at ?? Date.now());
  emit({ type: 'cash' });
  return true;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

// ---- THE PLAYER'S ACTIONS ---------------------------------------------------------------------------------------------

export const bedOf = (state: EconomyState, id: BedId): BedState => state.beds.find((b) => b.id === id)!;
export const botFor = (state: EconomyState, bed: BedId): BotState | null => state.bots.find((b) => b.beds.includes(bed)) ?? null;

/** Ready to harvest? */
export const isReady = (bed: BedState, now: number = Date.now()): boolean => bed.crop !== null && now >= bed.readyAt;
/** 0..1 grown. */
export function growth(bed: BedState, now: number = Date.now()): number {
  if (!bed.crop) return 0;
  const span = bed.readyAt - bed.plantedAt;
  return span <= 0 ? 1 : Math.max(0, Math.min(1, (now - bed.plantedAt) / span));
}

/** Plant an empty bed by hand (seeds paid). 'tutorial': the career's first planting grows in the tutorial's time. */
export function plant(state: EconomyState, bedId: BedId, crop: CropId, now: number = Date.now()): 'ok' | 'busy' | 'cash' {
  const bed = bedOf(state, bedId), def = cropDef(crop);
  if (bed.crop) return 'busy';
  if (!debit(state, def.seedCost, 'seeds', { note: `${def.icon} ${def.name} seeds`, at: now })) return 'cash';
  let grow = def.growSeconds;
  if (!state.tutorialGrowUsed) { grow = Math.min(grow, ECONOMY.tutorial.firstGrowSeconds); state.tutorialGrowUsed = true; }
  Object.assign(bed, { crop, plantedAt: now, readyAt: now + grow * 1000, autoCrop: crop });
  emit({ type: 'bed', bed: bedId });
  return 'ok';
}

/** Harvest a ready bed by hand into the stock (sold later at the market). Returns how many came in (0: not ready). */
export function harvest(state: EconomyState, bedId: BedId, now: number = Date.now()): number {
  const bed = bedOf(state, bedId);
  if (!bed.crop || now < bed.readyAt) return 0;
  const def = cropDef(bed.crop);
  state.stock[bed.crop] += def.yield;
  state.totals.harvested += def.yield;
  Object.assign(bed, { crop: null, plantedAt: 0, readyAt: 0 });
  emit({ type: 'bed', bed: bedId });
  return def.yield;
}

/** Sell harvested stock (all of a crop, or `count`). Returns the dollars paid. */
export function sell(state: EconomyState, crop: CropId, count: number = state.stock[crop], now: number = Date.now()): number {
  const n = Math.max(0, Math.min(Math.floor(count), state.stock[crop]));
  if (!n) return 0;
  const def = cropDef(crop), dollars = n * def.price;
  state.stock[crop] -= n;
  credit(state, dollars, 'sale', { note: `${n} ${def.icon} ${def.name}`, at: now });
  return dollars;
}

/** v0.3.119 The crop a bot replants in a bed (the player's pick; the Farm Office and the bed card): told to every part. */
export function setAutoCrop(state: EconomyState, bedId: BedId, crop: CropId | null): void {
  const bed = bedOf(state, bedId);
  if (bed.autoCrop === crop) return;
  bed.autoCrop = crop;
  emit({ type: 'bed', bed: bedId });
}

/** The price of the next bot, or null when all eight are bought. */
export const nextBotPrice = (state: EconomyState): number | null => botPrice(state.bots.length + 1);

/** Buy the next bot; it tends the starter beds no bot tends yet (up to ECONOMY.bots.bedsEach). */
export function buyBot(state: EconomyState, now: number = Date.now()): BotState | null {
  const price = nextBotPrice(state);
  const id = `bot-${state.bots.length + 1}`;
  if (price === null || !debit(state, price, 'bot', { note: `Farming Bot ${state.bots.length + 1}`, key: `buy-${id}`, at: now })) return null;
  const free = state.beds.filter((b) => !botFor(state, b.id)).slice(0, ECONOMY.bots.bedsEach).map((b) => b.id);
  const bot: BotState = { id, xp: 0, beds: free };
  state.bots.push(bot);
  emit({ type: 'bots' });
  return bot;
}

// ---- PRODUCTION: one simulation, live and offline ---------------------------------------------------------------------

/**
 * Simulate the bots' work from `state.simAt` to `to` (ms), in time order: a ready bed a bot tends is harvested and its
 * crop sold `turnaroundSeconds / efficiency` after it is ready, then replanted with its `autoCrop` (seeds paid; left
 * empty if there is not the money), growing for growSeconds / efficiency. An empty bed a bot tends is planted at once.
 * Beds tended by hand only grow (their timers are time itself): nothing to simulate. Returns what happened.
 */
export function advance(state: EconomyState, to: number): ProductionReport {
  const report: ProductionReport = { seconds: Math.max(0, (to - state.simAt) / 1000), harvests: [], seedsBought: 0, net: 0 };
  if (to <= state.simAt) return report;
  const before = state.cash;
  let t = state.simAt;
  // (beds a bot could not replant for want of money: tried again after the next sale)
  const stuck = new Set<BedId>();
  // (each pass takes the bot-tended bed whose next job comes first, until none falls before `to`)
  for (let guard = 0; guard < 100000; guard++) {
    let next: { bed: BedState; bot: BotState; at: number; job: 'plant' | 'harvest' } | null = null;
    for (const bed of state.beds) {
      const bot = botFor(state, bed.id);
      if (!bot) continue;
      const eff = botEfficiency(bot.xp);
      const job = bed.crop ? 'harvest' : 'plant';
      if (job === 'plant' && (!bed.autoCrop || stuck.has(bed.id))) continue;
      const at = job === 'harvest' ? bed.readyAt + (ECONOMY.bots.turnaroundSeconds / eff) * 1000 : t;
      if (at <= to && (!next || at < next.at)) next = { bed, bot, at: Math.max(at, t), job };
    }
    if (!next) break;
    t = next.at;
    const { bed, bot } = next;
    if (next.job === 'harvest') {
      const crop = bed.crop!, def = cropDef(crop), dollars = def.yield * def.price;
      Object.assign(bed, { crop: null, plantedAt: 0, readyAt: 0 });
      credit(state, dollars, 'sale', { note: `🤖 ${def.yield} ${def.icon} ${def.name}`, at: t });
      state.totals.harvested += def.yield;
      state.totals.botHarvests += 1;
      bot.xp += ECONOMY.bots.xp.perHarvest;
      report.harvests.push({ bed: bed.id, crop, count: def.yield, dollars, byBot: true });
      stuck.clear();
    }
    // (planting: straight after a harvest, or an empty bed a bot was given)
    const crop = bed.autoCrop;
    if (crop) {
      const def = cropDef(crop), eff = botEfficiency(bot.xp);
      if (debit(state, def.seedCost, 'seeds', { note: `🤖 ${def.icon} ${def.name} seeds`, at: t })) {
        Object.assign(bed, { crop, plantedAt: t, readyAt: t + (def.growSeconds / eff) * 1000 });
        report.seedsBought += def.seedCost;
      } else stuck.add(bed.id);   // (no money for seeds: left empty until there is)
    }
  }
  state.simAt = to;
  report.net = round2(state.cash - before);
  if (report.harvests.length) emit({ type: 'production', report });
  return report;
}

/** Move every timer on by `ms` (time that must not count: past the offline cap, or while another career was played). */
export function pauseFor(state: EconomyState, ms: number): void {
  if (!(ms > 0)) return;
  for (const b of state.beds) if (b.crop) { b.plantedAt += ms; b.readyAt += ms; }
  state.simAt += ms;
}

/**
 * OPENING A CAREER: its time away caught up, once. Only the career played last earns (another slot's time away is
 * paused); up to ECONOMY.offline.maxHours count, the rest paused; ECONOMY.offline.share of the net paid (1: all of it).
 * Marks this slot the active one. Returns the report (null: nothing counted).
 */
export function catchUp(slot: number, state: EconomyState, now: number = Date.now(), store: EconomyStore | null = storeOf()): ProductionReport | null {
  let active: string | null = null;
  try { active = store?.getItem(ACTIVE_CAREER_KEY) ?? null; } catch { /* (none) */ }
  try { store?.setItem(ACTIVE_CAREER_KEY, String(slot)); } catch { /* (none) */ }
  const away = now - state.simAt;
  if (away <= 0) return null;
  if (active !== String(slot) || away < ECONOMY.offline.minAwaySeconds * 1000) { pauseFor(state, away); return null; }
  const counted = Math.min(away, ECONOMY.offline.maxHours * 3600 * 1000);
  const report = advance(state, state.simAt + counted);
  pauseFor(state, away - counted);
  // (a share under 100%: the part not earned taken back, once, as its own line)
  const keep = ECONOMY.offline.share;
  if (keep < 1 && report.net > 0) debit(state, round2(report.net * (1 - keep)), 'offline', { note: 'Away share', key: `offline-${now}`, at: now });
  if (report.harvests.length) emit({ type: 'offline', report });
  return report;
}

/** Leaving a career (to the menu, another slot): simulated up to now and saved. */
export function leave(slot: number, state: EconomyState, now: number = Date.now(), store: EconomyStore | null = storeOf()): void {
  advance(state, now);
  saveEconomy(slot, state, store);
}

// ---- EVENTS (every part of the career listens here: HUD, farm, story) ------------------------------------------------

export type EconomyEvent =
  | { type: 'bed'; bed: BedId }
  | { type: 'bots' }
  | { type: 'production'; report: ProductionReport }
  | { type: 'offline'; report: ProductionReport }
  | { type: 'cash' };

export const ECONOMY_EVENT = 'totl:economy';

function emit(e: EconomyEvent): void {
  try { globalThis.dispatchEvent?.(new CustomEvent(ECONOMY_EVENT, { detail: e })); } catch { /* (no window: tests) */ }
}

/** Listen to the economy's events; returns the way to stop. */
export function onEconomy(fn: (e: EconomyEvent) => void): () => void {
  const h = (ev: Event): void => fn((ev as CustomEvent<EconomyEvent>).detail);
  globalThis.addEventListener?.(ECONOMY_EVENT, h);
  return () => globalThis.removeEventListener?.(ECONOMY_EVENT, h);
}

