/* =====================================================================
   career/economy.ts — THE CAREER'S FARM ECONOMY: ITS STATE, ITS ONE LEDGER, ITS PRODUCTION AND OFFLINE CATCH-UP
   (v0.3.119, Chapter 1 "A New Beginning"; the shared contract every career agent builds on — Trello 00.04).

   v0.3.124 (Trello 03.10, BUILDABLE PLANTERS AND A SHARED WORKFORCE): the beds are now PLANTERS the player buys and
   places (any number, three sizes, each with its own place, turn, crop policy and Manual / Auto Bot management), and the
   bots are a SHARED WORKFORCE: no bot owns a planter; each free bot takes the most useful job among the Auto Bot
   planters (an unclaimed harvest first, the nearest, a seeded random tie-break), flies there, works it and is free
   again; up to a crew per planter (by size) work one job together, which only makes the job quicker: one harvest, one
   sale, one charge for seeds, whoever helped. Work, flights and money are all in `advance`, the one simulation, so the
   time away and the time played earn exactly alike. A version-1 save (three beds, bots given beds) is migrated once:
   three free Medium planters where the beds were, their crops and growth kept, the beds a bot tended set to Auto Bot.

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
import { ECONOMY, botEfficiency, botPrice, cropDef, cropIn, planterDef, type CropId, type PlanterSize } from './economyConfig';

/** A planter's id: 'planter-N' (v0.3.124), or 'bed-1/2/3' for the starter beds an older career kept. */
export type BedId = string;
/** v0.3.124 what a planter's Auto Bot plants next: a crop, or a new random (affordable) one each time */
export type CropPolicy = CropId | 'random';
/** v0.3.124 who looks after a planter: only the family (manual), or the bots too (auto) */
export type Manage = 'manual' | 'auto';

export interface PlanterState {
  id: BedId;
  /** v0.3.124 its size (economyConfig.ts ECONOMY.planters) */
  size: PlanterSize;
  /** v0.3.124 where it stands (world metres, its middle) and its turn (radians round the up axis; 0: its length along x) */
  x: number;
  z: number;
  yaw: number;
  /** v0.3.124 what was paid for it (selling pays back ECONOMY.planterRefund of it; a kept starter bed: 0) */
  paid: number;
  /** what grows in it now (null: empty) */
  crop: CropId | null;
  /** when it was planted and when it is ready (ms since 1970: Date.now()'s) */
  plantedAt: number;
  readyAt: number;
  /** v0.3.124 what an Auto Bot plants here next (the player's choice; never changes what is growing) */
  policy: CropPolicy;
  /** v0.3.124 Manual (the family only) or Auto Bot (any bot may plant and harvest it; the family still can) */
  manage: Manage;
}
/** (the name the beds had before v0.3.124: the same thing) */
export type BedState = PlanterState;

export interface BotState {
  /** 'bot-1'... in the order bought */
  id: string;
  /** experience from its work (economyConfig.ts botEfficiency) */
  xp: number;
  /** v0.3.124 where it last set off from and where it is going (world metres), and when it left and arrives (ms) */
  fromX: number; fromZ: number;
  toX: number; toZ: number;
  leftAt: number; arriveAt: number;
  /** v0.3.124 the job it is on (null: free: at its dock, or on its way there) */
  job: string | null;
}

/** v0.3.124 a job on a planter, shared by the bots on it (one harvest and sale, or one planting) */
export interface WorkJob {
  id: string;
  planter: BedId;
  kind: 'harvest' | 'plant';
  /** the crop harvested, or the one being planted (chosen when the job was made: Random picks then) */
  crop: CropId;
  /** work left (seconds at 100% efficiency) */
  work: number;
  /** the bots on it, in the order they joined */
  bots: string[];
}

export interface LedgerLine {
  /** ms */
  at: number;
  /** + in, − out */
  amount: number;
  /** what for: 'sale', 'seeds', 'bot', 'planter', 'competition', 'offline', 'dev'... */
  reason: string;
  /** a short note shown in the ledger ('20 🥬 Lettuce', 'Bot 1'...) */
  note?: string;
}

export interface EconomyState {
  version: 2;
  /** the career's `created` (career/saves.ts): a New Game in the same slot starts afresh */
  career: string;
  cash: number;
  ledger: LedgerLine[];
  /** one-time keys already paid (newest last) */
  paid: string[];
  /** v0.3.124 the farm's planters, in the order bought */
  planters: PlanterState[];
  /** harvested by hand and not yet sold */
  stock: Record<CropId, number>;
  bots: BotState[];
  /** v0.3.124 the bots' jobs in hand */
  jobs: WorkJob[];
  /** v0.3.124 the next planter's and job's numbers */
  nextPlanter: number;
  nextJob: number;
  /** v0.3.124 the saved random state (Random crops, ties between equal jobs): the same choices after a reload or offline */
  rng: number;
  /** v0.3.124 planters the family is working on right now (no bot starts a job there); not kept between visits */
  holds: BedId[];
  /** v0.3.124 Auto planters a bot could not plant for want of money: tried again after the next sale */
  waitCash: BedId[];
  /**
   * v0.3.124 something changed that free bots should think again about (the player's own action: a bot bought, a planter
   * placed, moved, sold or set, money in): they look for work at the next simulated moment. Otherwise they only do so
   * when something happens in the simulation itself -- so half-second steps of play and one jump for the time away make
   * exactly the same choices.
   */
  rethink: boolean;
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
  harvests: { bed: BedId; crop: CropId; count: number; dollars: number; byBot: boolean; bots?: string[] }[];
  seedsBought: number;
  net: number;
}

// ---- THE STATE --------------------------------------------------------------------------------------------------------

/** v0.3.124 the bots' docks: where a free bot rests (world metres; set by the farm from the Homestead's layout) */
let dockAt: (i: number) => { x: number; z: number } = (i) => ({ x: -1 + i * 0.9, z: 8 });
export function setDocks(fn: (i: number) => { x: number; z: number }): void { dockAt = fn; }
export const dockOf = (i: number): { x: number; z: number } => dockAt(i);

/** v0.3.124 where the starter beds stood (world metres, their middles; set by the farm from the Homestead's layout) */
let starterAt: (i: number) => { x: number; z: number } = (i) => ({ x: 3 + i * 5, z: 16 });
export function setStarterBeds(fn: (i: number) => { x: number; z: number }): void { starterAt = fn; }

export function newEconomy(career: string, now: number = Date.now()): EconomyState {
  return {
    version: 2,
    career,
    cash: ECONOMY.startCash,
    ledger: [{ at: now, amount: ECONOMY.startCash, reason: 'start', note: 'Starting balance' }],
    paid: [],
    planters: [],
    stock: { lettuce: 0, carrots: 0, tomatoes: 0 },
    bots: [],
    jobs: [],
    nextPlanter: 1,
    nextJob: 1,
    rng: hashSeed(career),
    holds: [],
    waitCash: [],
    rethink: true,
    simAt: now,
    tutorialGrowUsed: false,
    totals: { earned: 0, spent: 0, harvested: 0, botHarvests: 0 },
  };
}

function hashSeed(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h || 1;
}

/** The saved random state's next number, 0..1 (mulberry32: the same sequence after any reload). */
function rand(state: EconomyState): number {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export type EconomyStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const storeOf = (): EconomyStore | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
export const economyKey = (slot: number): string => `totl-career-${slot}-economy`;
/** the career slot played last: the only one that earns offline */
export const ACTIVE_CAREER_KEY = 'totl-career-active';

/** A bot as bought: resting at its dock. */
function newBot(id: string, i: number, at: number): BotState {
  const d = dockOf(i);
  return { id, xp: 0, fromX: d.x, fromZ: d.z, toX: d.x, toZ: d.z, leftAt: at, arriveAt: at, job: null };
}

/**
 * v0.3.124 A VERSION-1 SAVE MIGRATED (Trello 03.10 §4): its three beds kept as free Medium planters where the beds stood
 * (their crops, planting and ready times as they were: the growth fraction kept exactly), each bed a bot tended set to
 * Auto Bot with the crop it replanted (none chosen: lettuce), the rest Manual; the bots kept (their experience), at
 * their docks, free. Money, ledger, stock and totals untouched; nothing charged.
 */
function migrateV1(s: Record<string, unknown>, career: string, now: number): EconomyState {
  const fresh = newEconomy(career, now);
  const oldBeds = (Array.isArray(s.beds) ? s.beds : []) as { id?: string; crop?: CropId | null; plantedAt?: number; readyAt?: number; autoCrop?: CropId | null }[];
  const oldBots = (Array.isArray(s.bots) ? s.bots : []) as { id?: string; xp?: number; beds?: string[] }[];
  const tended = new Set(oldBots.flatMap((b) => (Array.isArray(b.beds) ? b.beds : [])));
  const planters: PlanterState[] = ECONOMY.beds.map((id, i) => {
    const b = oldBeds.find((x) => x.id === id) ?? {};
    const p = starterAt(i);
    const crop = b.crop && b.crop in ECONOMY.crops ? b.crop : null;
    return {
      id, size: 'medium', x: p.x, z: p.z, yaw: 0, paid: 0,
      crop, plantedAt: crop ? Number(b.plantedAt) || 0 : 0, readyAt: crop ? Number(b.readyAt) || 0 : 0,
      policy: b.autoCrop && b.autoCrop in ECONOMY.crops ? b.autoCrop : 'lettuce',
      manage: tended.has(id) ? 'auto' : 'manual',
    };
  });
  const at = Number.isFinite(s.simAt) ? Number(s.simAt) : now;
  return {
    ...fresh,
    cash: Number(s.cash),
    ledger: Array.isArray(s.ledger) ? (s.ledger as LedgerLine[]) : fresh.ledger,
    paid: Array.isArray(s.paid) ? (s.paid as string[]) : [],
    planters,
    stock: { ...fresh.stock, ...(s.stock as Record<CropId, number> | undefined) },
    bots: oldBots.map((b, i) => ({ ...newBot(String(b.id ?? `bot-${i + 1}`), i, at), xp: Number(b.xp) || 0 })),
    nextPlanter: 1,
    simAt: at,
    tutorialGrowUsed: !!s.tutorialGrowUsed,
    totals: { ...fresh.totals, ...(s.totals as EconomyState['totals'] | undefined) },
  };
}

/** The slot's economy, or a new one (no save yet, unreadable, or another career in the slot). */
export function loadEconomy(slot: number, career: string, store: EconomyStore | null = storeOf(), now: number = Date.now()): EconomyState {
  try {
    const raw = store?.getItem(economyKey(slot));
    if (raw) {
      const s = JSON.parse(raw) as Record<string, unknown>;
      if (s && s.career === career && Number.isFinite(s.cash)) {
        if (s.version === 1) return migrateV1(s, career, now);
        if (s.version === 2) {
          const fresh = newEconomy(career, now), t = s as unknown as Partial<EconomyState>;
          return {
            ...fresh, ...t,
            planters: Array.isArray(t.planters) ? t.planters.map((p) => ({ ...p })) : [],
            stock: { ...fresh.stock, ...t.stock },
            totals: { ...fresh.totals, ...t.totals },
            ledger: Array.isArray(t.ledger) ? t.ledger : fresh.ledger,
            paid: Array.isArray(t.paid) ? t.paid : [],
            bots: Array.isArray(t.bots) ? t.bots : [],
            jobs: Array.isArray(t.jobs) ? t.jobs : [],
            holds: [],
            waitCash: Array.isArray(t.waitCash) ? t.waitCash : [],
            rethink: true,
            nextPlanter: Number.isFinite(t.nextPlanter) ? Number(t.nextPlanter) : 1,
            nextJob: Number.isFinite(t.nextJob) ? Number(t.nextJob) : 1,
            rng: Number.isFinite(t.rng) ? Number(t.rng) >>> 0 : fresh.rng,
            simAt: Number.isFinite(t.simAt) ? Number(t.simAt) : now,
          } as EconomyState;
        }
      }
    }
  } catch { /* (a damaged save: a new one) */ }
  return newEconomy(career, now);
}

export function saveEconomy(slot: number, state: EconomyState, store: EconomyStore | null = storeOf()): boolean {
  try { store?.setItem(economyKey(slot), JSON.stringify({ ...state, holds: [] })); return !!store; } catch { return false; }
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
  if (state.waitCash.length) state.waitCash = [];
  state.rethink = true;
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

// ---- THE PLANTERS: bought, placed, moved, turned, sold ----------------------------------------------------------------

export const planterOf = (state: EconomyState, id: BedId): PlanterState | undefined => state.planters.find((b) => b.id === id);
/** (the older name) */
export const bedOf = (state: EconomyState, id: BedId): PlanterState => planterOf(state, id)!;
/** A planter's crop as it grows there (its size's seed cost, yield and growth). */
export const cropFor = (p: Pick<PlanterState, 'size'>, crop: CropId) => cropIn(crop, p.size);

/** v0.3.124 Buy and place a planter (charged only now, when it is placed). Null: not enough money, or too many. */
export function buyPlanter(state: EconomyState, size: PlanterSize, x: number, z: number, yaw: number, now: number = Date.now()): PlanterState | null {
  state.rethink = true;
  const def = planterDef(size);
  if (state.planters.length >= ECONOMY.maxPlanters) return null;
  const id = `planter-${state.nextPlanter}`;
  if (!debit(state, def.price, 'planter', { note: `${def.name} planter`, key: `buy-${id}`, at: now })) return null;
  state.nextPlanter++;
  const p: PlanterState = { id, size, x, z, yaw, paid: def.price, crop: null, plantedAt: 0, readyAt: 0, policy: lastPolicy(state), manage: 'manual' };
  state.planters.push(p);
  emit({ type: 'planters' });
  return p;
}
/** (a new planter's crop policy: the last one bought's, so a row of them is quick to set up) */
const lastPolicy = (state: EconomyState): CropPolicy => state.planters[state.planters.length - 1]?.policy ?? 'lettuce';

/** v0.3.124 Move and/or turn a planter (free; its crop and growth kept exactly). */
export function movePlanter(state: EconomyState, id: BedId, x: number, z: number, yaw: number): boolean {
  state.rethink = true;
  const p = planterOf(state, id);
  if (!p) return false;
  Object.assign(p, { x, z, yaw });
  emit({ type: 'planters' });
  return true;
}

/** v0.3.124 What selling a planter pays back. */
export const planterRefund = (p: Pick<PlanterState, 'paid'>): number => round2(p.paid * ECONOMY.planterRefund);

/** v0.3.124 Sell a planter: ECONOMY.planterRefund of what was paid back, its crop (if any) lost, any bot job on it let go (nothing charged for it). */
export function sellPlanter(state: EconomyState, id: BedId, now: number = Date.now()): number | null {
  state.rethink = true;
  const i = state.planters.findIndex((b) => b.id === id);
  if (i < 0) return null;
  const p = state.planters[i], back = planterRefund(p);
  for (const j of state.jobs.filter((j) => j.planter === id)) dropJob(state, j, now);
  state.planters.splice(i, 1);
  state.holds = state.holds.filter((h) => h !== id);
  if (back > 0) credit(state, back, 'planter', { note: `Sold ${planterDef(p.size).name.toLowerCase()} planter`, key: `sell-${id}`, at: now });
  emit({ type: 'planters' });
  return back;
}

/** v0.3.124 A planter's crop policy (what an Auto Bot plants next; never touches what is growing). */
export function setPolicy(state: EconomyState, id: BedId, policy: CropPolicy): void {
  state.rethink = true;
  const p = planterOf(state, id);
  if (!p || p.policy === policy) return;
  p.policy = policy;
  emit({ type: 'bed', bed: id });
}

/** v0.3.124 A planter's management (Manual / Auto Bot); a bot job already on it finishes. */
export function setManage(state: EconomyState, id: BedId, manage: Manage): void {
  state.rethink = true;
  const p = planterOf(state, id);
  if (!p || p.manage === manage) return;
  p.manage = manage;
  emit({ type: 'bed', bed: id });
}

/** v0.3.124 Every planter (or those `ids`) set to one management at once (Auto All / Manual All). */
export function setManageAll(state: EconomyState, manage: Manage, ids?: readonly BedId[]): number {
  state.rethink = true;
  let n = 0;
  for (const p of state.planters) if ((!ids || ids.includes(p.id)) && p.manage !== manage) { p.manage = manage; n++; }
  if (n) emit({ type: 'planters' });
  return n;
}

/** v0.3.124 The family is working a planter (no bot starts a job there until `release`). False: a bot job is already on it. */
export function hold(state: EconomyState, id: BedId): boolean {
  if (state.jobs.some((j) => j.planter === id)) return false;
  if (!state.holds.includes(id)) state.holds.push(id);
  return true;
}
export function release(state: EconomyState, id: BedId): void { state.holds = state.holds.filter((h) => h !== id); state.rethink = true; }
/** v0.3.124 the bot job on a planter now, if any */
export const jobOn = (state: EconomyState, id: BedId): WorkJob | undefined => state.jobs.find((j) => j.planter === id);

// ---- THE PLAYER'S ACTIONS ---------------------------------------------------------------------------------------------

/** Ready to harvest? */
export const isReady = (bed: Pick<PlanterState, 'crop' | 'readyAt'>, now: number = Date.now()): boolean => bed.crop !== null && now >= bed.readyAt;
/** 0..1 grown. */
export function growth(bed: Pick<PlanterState, 'crop' | 'readyAt' | 'plantedAt'>, now: number = Date.now()): number {
  if (!bed.crop) return 0;
  const span = bed.readyAt - bed.plantedAt;
  return span <= 0 ? 1 : Math.max(0, Math.min(1, (now - bed.plantedAt) / span));
}

/** Plant an empty planter by hand (seeds paid). The career's first planting grows in the tutorial's time. */
export function plant(state: EconomyState, bedId: BedId, crop: CropId, now: number = Date.now()): 'ok' | 'busy' | 'cash' {
  state.rethink = true;
  const bed = planterOf(state, bedId);
  if (!bed || bed.crop) return 'busy';
  const def = cropFor(bed, crop);
  if (!debit(state, def.seedCost, 'seeds', { note: `${def.icon} ${def.name} seeds`, at: now })) return 'cash';
  let grow = def.growSeconds;
  if (!state.tutorialGrowUsed) { grow = Math.min(grow, ECONOMY.tutorial.firstGrowSeconds); state.tutorialGrowUsed = true; }
  Object.assign(bed, { crop, plantedAt: now, readyAt: now + grow * 1000 });
  emit({ type: 'bed', bed: bedId });
  return 'ok';
}

/** Harvest a ready planter by hand into the stock (sold later at the market). Returns how many came in (0: not ready). */
export function harvest(state: EconomyState, bedId: BedId, now: number = Date.now()): number {
  state.rethink = true;
  const bed = planterOf(state, bedId);
  if (!bed || !bed.crop || now < bed.readyAt) return 0;
  const def = cropFor(bed, bed.crop);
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
  const def = cropDef(crop), dollars = round2(n * def.price);
  state.stock[crop] -= n;
  credit(state, dollars, 'sale', { note: `${n} ${def.icon} ${def.name}`, at: now });
  return dollars;
}

/** (before v0.3.124: the crop a bot replants in a bed: now the planter's policy) */
export function setAutoCrop(state: EconomyState, bedId: BedId, crop: CropId | null): void { if (crop) setPolicy(state, bedId, crop); }

/** The price of the next bot, or null when all eight are bought. */
export const nextBotPrice = (state: EconomyState): number | null => botPrice(state.bots.length + 1);

/** Buy the next bot; it joins the shared workforce at its dock (v0.3.124: no planter of its own). */
export function buyBot(state: EconomyState, now: number = Date.now()): BotState | null {
  state.rethink = true;
  const price = nextBotPrice(state);
  const id = `bot-${state.bots.length + 1}`;
  if (price === null || !debit(state, price, 'bot', { note: `Farming Bot ${state.bots.length + 1}`, key: `buy-${id}`, at: now })) return null;
  const bot = newBot(id, state.bots.length, Math.max(now, state.simAt));
  state.bots.push(bot);
  emit({ type: 'bots' });
  return bot;
}

// ---- THE SHARED WORKFORCE: one simulation, live and offline -----------------------------------------------------------

/** A job's whole work (seconds at 100% efficiency) on a planter of a size. */
export function jobWork(kind: 'harvest' | 'plant', size: PlanterSize): number {
  const w = ECONOMY.bots.work;
  return (kind === 'harvest' ? w.harvestSeconds : w.plantSeconds) * planterDef(size).capacity;
}

/** Where a bot is at time t (on its way: between where it left and where it goes). */
export function botAt(b: BotState, t: number): { x: number; z: number } {
  if (t >= b.arriveAt || b.arriveAt <= b.leftAt) return { x: b.toX, z: b.toZ };
  const k = Math.max(0, (t - b.leftAt) / (b.arriveAt - b.leftAt));
  return { x: b.fromX + (b.toX - b.fromX) * k, z: b.fromZ + (b.toZ - b.fromZ) * k };
}

/** Send a bot from where it is at t to (x, z). */
function fly(b: BotState, t: number, x: number, z: number): void {
  const p = botAt(b, t), d = Math.hypot(x - p.x, z - p.z);
  Object.assign(b, { fromX: p.x, fromZ: p.z, toX: x, toZ: z, leftAt: t, arriveAt: t + (d / ECONOMY.bots.work.speed) * 1000 });
}

/** A job given up (its planter sold): its bots free, nothing charged or paid. */
function dropJob(state: EconomyState, j: WorkJob, t: number): void {
  state.jobs = state.jobs.filter((o) => o !== j);
  state.bots.forEach((b, i) => { if (b.job === j.id) { b.job = null; const d = dockOf(i); fly(b, t, d.x, d.z); } });
}

/** Seeds already promised to plantings in hand (so no two jobs count on the same dollars). */
const promised = (state: EconomyState): number => state.jobs.reduce((a, j) => a + (j.kind === 'plant' ? cropFor(planterOf(state, j.planter)!, j.crop).seedCost : 0), 0);

/** The crop an Auto Bot would plant in a planter now with `cash` to spend (Random: one affordable crop, from the saved random state). */
function pickCrop(state: EconomyState, p: PlanterState, cash: number, draw: boolean): CropId | null {
  const can = (c: CropId) => cash + 1e-9 >= cropFor(p, c).seedCost;
  if (p.policy !== 'random') return can(p.policy) ? p.policy : null;
  const ok = (Object.keys(ECONOMY.crops) as CropId[]).filter(can);
  if (!ok.length) return null;
  return draw ? ok[Math.min(ok.length - 1, Math.floor(rand(state) * ok.length))] : ok[0];
}

/**
 * THE BOTS' WORK from `state.simAt` to `to` (ms), in time order, the same code live and for the time away:
 *   • a FREE bot takes the best job going among the Auto Bot planters no one in the family is working: a new harvest
 *     (a ready crop) or a new planting (an empty planter whose crop it can afford, seeds already promised counted) first,
 *     else helping a job under way that is short of its crew (by size) and would really finish sooner for it; nearer is
 *     better, a harvest before a planting, ties swayed by the saved random state. It flies there (ECONOMY.bots.work.speed);
 *   • a job's work is done at the summed efficiency of the bots there; when it is done: a HARVEST is sold at once
 *     (credited once, whoever helped; each bot on it gains experience) and the planter is empty; a PLANTING pays its
 *     seeds then (not enough money any more: left empty, tried again after the next sale) and the crop starts growing
 *     for its own growth time (bots never speed growth);
 *   • a bot with nothing to do flies back to its dock.
 * Hand-tended planters just grow (their timers are time itself). Returns what happened.
 */
export function advance(state: EconomyState, to: number): ProductionReport {
  const report: ProductionReport = { seconds: Math.max(0, (to - state.simAt) / 1000), harvests: [], seedsBought: 0, net: 0 };
  if (to <= state.simAt) return report;
  const before = state.cash;
  let t = state.simAt;
  const effOf = new Map<string, number>();
  const eff = (b: BotState): number => { let e = effOf.get(b.id); if (e === undefined) { e = botEfficiency(b.xp); effOf.set(b.id, e); } return e; };
  const botsOn = (j: WorkJob) => state.bots.filter((b) => b.job === j.id);
  const rate = (j: WorkJob, at: number) => botsOn(j).reduce((a, b) => a + (b.arriveAt <= at ? eff(b) : 0), 0);
  for (let guard = 0; guard < 200000; guard++) {
    // 1. FREE BOTS TAKE JOBS (in the order bought): after something happened, or the player changed something
    if (state.rethink && state.bots.some((b) => !b.job)) assign(state, t, eff);
    state.rethink = false;
    // (a free bot with nothing to take goes back to its dock)
    state.bots.forEach((b, i) => { if (!b.job) { const d = dockOf(i); if (b.toX !== d.x || b.toZ !== d.z) fly(b, t, d.x, d.z); } });
    // 2. THE NEXT THING THAT HAPPENS: a bot arriving, a job done, a crop coming ready
    let next = Infinity;
    for (const b of state.bots) if (b.job && b.arriveAt > t) next = Math.min(next, b.arriveAt);
    for (const j of state.jobs) { const r = rate(j, t); if (r > 0) next = Math.min(next, t + (j.work / r) * 1000); }
    if (state.bots.length) for (const p of state.planters) if (p.manage === 'auto' && p.crop && p.readyAt > t) next = Math.min(next, p.readyAt);
    if (!(next <= to)) {
      // (nothing more happens before `to`: the work done up to it still counts)
      for (const j of state.jobs) { const r = rate(j, t); if (r > 0) j.work = Math.max(0, j.work - (r * (to - t)) / 1000); }
      break;
    }
    // 3. ON TO IT: the work done meanwhile, then what is finished
    for (const j of state.jobs) { const r = rate(j, t); if (r > 0) j.work = Math.max(0, j.work - (r * (next - t)) / 1000); }
    t = next;
    state.rethink = true;
    for (const j of [...state.jobs]) {
      if (j.work > 1e-6) continue;
      const p = planterOf(state, j.planter), crew = botsOn(j);
      state.jobs = state.jobs.filter((o) => o !== j);
      for (const b of crew) b.job = null;
      if (!p) continue;
      if (j.kind === 'harvest' && p.crop) {
        const def = cropFor(p, p.crop), dollars = round2(def.yield * def.price);
        Object.assign(p, { crop: null, plantedAt: 0, readyAt: 0 });
        credit(state, dollars, 'sale', { note: `🤖 ${def.yield} ${def.icon} ${def.name}`, at: t });
        state.totals.harvested += def.yield;
        state.totals.botHarvests += 1;
        for (const b of crew) { b.xp += ECONOMY.bots.xp.perHarvest; effOf.delete(b.id); }
        report.harvests.push({ bed: p.id, crop: def.id, count: def.yield, dollars, byBot: true, bots: crew.map((b) => b.id) });
        emit({ type: 'bed', bed: p.id });
      } else if (j.kind === 'plant' && !p.crop) {
        const def = cropFor(p, j.crop);
        if (debit(state, def.seedCost, 'seeds', { note: `🤖 ${def.icon} ${def.name} seeds`, at: t })) {
          Object.assign(p, { crop: j.crop, plantedAt: t, readyAt: t + def.growSeconds * 1000 });
          report.seedsBought += def.seedCost;
          emit({ type: 'bed', bed: p.id });
        } else if (!state.waitCash.includes(p.id)) state.waitCash.push(p.id);
      }
    }
  }
  state.simAt = to;
  report.net = round2(state.cash - before);
  if (report.harvests.length) emit({ type: 'production', report });
  return report;
}

/** A tie-break number 0..1 from a seed, a bot, a planter and a moment (the same every time it is asked). */
function tie(seed: number, bot: number, planter: string, t: number): number {
  let h = (seed ^ Math.imul(bot + 1, 0x9e3779b1)) >>> 0;
  for (let k = 0; k < planter.length; k++) h = Math.imul(h ^ planter.charCodeAt(k), 16777619) >>> 0;
  h = Math.imul(h ^ (Math.floor(t) >>> 0), 2246822519) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 3266489917) >>> 0; h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Free bots take jobs at time t (see `advance`). */
function assign(state: EconomyState, t: number, eff: (b: BotState) => number): void {
  const W = ECONOMY.bots.work;
  state.bots.forEach((b, i) => {
    if (b.job) return;
    const at = botAt(b, t);
    let best: { score: number; planter: PlanterState; join: WorkJob | null; kind: 'harvest' | 'plant' } | null = null;
    const consider = (score: number, planter: PlanterState, join: WorkJob | null, kind: 'harvest' | 'plant'): void => {
      // (the tie-break: from the saved random state, this bot, this planter and this moment, without using it up -- so
      //  asking again at the same moment, as the half-second steps of play do, always gives the same answer)
      score += tie(state.rng, i, planter.id, t) * W.jitter;
      if (!best || score < best.score) best = { score, planter, join, kind };
    };
    const cash = state.cash - promised(state);
    for (const p of state.planters) {
      if (p.manage !== 'auto' || state.holds.includes(p.id)) continue;
      const travel = Math.hypot(p.x - at.x, p.z - at.z) / W.speed;
      const job = state.jobs.find((j) => j.planter === p.id);
      if (job) {
        // (helping: only short of its crew, and only if it would really finish sooner)
        const crew = state.bots.filter((o) => o.job === job.id);
        if (crew.length >= W.crew[p.size]) continue;
        const r = crew.reduce((a, o) => a + eff(o), 0) || 1e-9;
        const left = job.work / r, arrive = travel;
        if (left <= arrive + 2) continue;
        // (a join is worth less than a job no one has: after every new job near enough)
        consider(1000 + travel + (left > 60 ? 0 : 30), p, job, job.kind);
        continue;
      }
      if (p.crop && p.readyAt <= t) consider(travel, p, null, 'harvest');
      else if (!p.crop && !state.waitCash.includes(p.id) && pickCrop(state, p, cash, false)) consider(travel + 15, p, null, 'plant');
    }
    if (!best) return;
    const pick = best as { planter: PlanterState; join: WorkJob | null; kind: 'harvest' | 'plant' };
    let job = pick.join;
    if (!job) {
      const crop = pick.kind === 'harvest' ? pick.planter.crop! : pickCrop(state, pick.planter, state.cash - promised(state), true);
      if (!crop) return;
      job = { id: `job-${state.nextJob++}`, planter: pick.planter.id, kind: pick.kind, crop, work: jobWork(pick.kind, pick.planter.size), bots: [] };
      state.jobs.push(job);
    }
    job.bots.push(b.id);
    b.job = job.id;
    // (to its place along the planter: each of the crew a little apart)
    fly(b, t, pick.planter.x, pick.planter.z);
    void i;
  });
}

/** Move every timer on by `ms` (time that must not count: past the offline cap, or while another career was played). */
export function pauseFor(state: EconomyState, ms: number): void {
  if (!(ms > 0)) return;
  for (const b of state.planters) if (b.crop) { b.plantedAt += ms; b.readyAt += ms; }
  for (const b of state.bots) { b.leftAt += ms; b.arriveAt += ms; }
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
  | { type: 'planters' }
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

