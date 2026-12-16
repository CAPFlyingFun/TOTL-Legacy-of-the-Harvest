// v0.3.126 (Trello 03.11) THE FOUR CURRENCIES: the career wallet (economy.ts transact), the A.R.C.H. Exchange, the League
// payout in Cash + Shards + Tokens, the migration of older saves, and the isolation of slots and Test Battle.
import { describe, it, expect, beforeAll } from 'vitest';
import { ECONOMY } from '../src/career/economyConfig';
import {
  newEconomy, loadEconomy, saveEconomy, economyKey, careerProgressKey, transact, credit, debit, exchange, exchangeQuote, exchangeMax,
  exchangeOpen, EXCHANGE_OPS, ACTIVE_CAREER_KEY, buyPlanter, setManageAll, buyBot, advance, catchUp, setDocks, setStarterBeds,
  type EconomyState, type EconomyStore, type ExchangeOp,
} from '../src/career/economy';
import { payLeaguePrize, prizeKey } from '../src/career/league/league';
import { Progression } from '../src/progression/progression';
import { canPlace, dockSpot } from '../src/homestead/career/planterLayout';
import { PLOT, at } from '../src/homestead/world/homestead/homesteadLayout';
import { cropIn, botPrice } from '../src/career/economyConfig';

const T0 = Date.UTC(2026, 11, 15, 12, 0, 0);
const MIN = 60_000, HOUR = 60 * MIN;
const bedAt = (i: number) => { const [x0, z0, x1, z1] = PLOT.beds[i]; const c = at((x0 + x1) / 2, (z0 + z1) / 2); return { x: c.x, z: c.z }; };
function memStore(): EconomyStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: (k) => { data.delete(k); } };
}
const clone = (s: EconomyState): EconomyState => JSON.parse(JSON.stringify(s));
/** a career that has finished one League match (the Exchange open) */
function opened(cash = 1000, shards = 0, tokens = 0, crystals = 0): EconomyState {
  const e = newEconomy('c', T0);
  e.totals.competitions = 1;
  e.cash = cash; e.shards = shards; e.tokens = tokens; e.crystals = crystals;
  return e;
}
/** the wallet's worth at the base rate: $1 = 1 Shard = 1 Token, 1 Crystal = 100 */
const worth = (e: EconomyState): number => e.cash + e.shards + e.tokens + e.crystals * ECONOMY.exchange.crystalValue;
const win = (orange: number, reason = 'time') => ({ reason, winner: (orange >= 50 ? 'orange' : 'lettuce') as 'orange' | 'lettuce', orange, lettuce: 100 - orange });

beforeAll(() => { setDocks(dockSpot); setStarterBeds(bedAt); });

describe('the config (every value configurable, the approved numbers)', () => {
  it('rates, fee, rewards and the unchanged starter prices', () => {
    expect(ECONOMY.currencies).toEqual({ shardsPerMatch: 1000, tokensPerTerritoryPoint: 10 });
    expect(ECONOMY.exchange).toEqual({ crystalValue: 100, fee: 0.08 });
    expect(ECONOMY.startCash).toBe(1000);
    expect([ECONOMY.planters.small.price, ECONOMY.planters.medium.price, ECONOMY.planters.large.price]).toEqual([75, 125, 200]);
    expect(ECONOMY.competition.prize).toBe(1000);
  });
});

describe('the wallet: one ledger, atomic transactions', () => {
  it('Cash to the exact cent (stored as cents), the others whole', () => {
    const e = newEconomy('c', T0);
    for (let i = 0; i < 10; i++) credit(e, 0.1, 'sale', { at: T0 });
    expect(e.cash).toBe(1001);
    debit(e, 0.3, 'seeds', { at: T0 });
    expect(e.cash).toBe(1000.7);
    const store = memStore();
    saveEconomy(1, e, store);
    expect(JSON.parse(store.getItem(economyKey(1))!).cashCents).toBe(100070);
    expect(loadEconomy(1, 'c', store, T0).cash).toBe(1000.7);
    // (cents in the save are the authority over a float)
    store.setItem(economyKey(1), JSON.stringify({ ...JSON.parse(store.getItem(economyKey(1))!), cash: 999.999999, cashCents: 12345 }));
    expect(loadEconomy(1, 'c', store, T0).cash).toBe(123.45);
  });
  it('every leg checked first: one bad leg and nothing moves', () => {
    const e = newEconomy('c', T0);
    e.shards = 50;
    const before = clone(e);
    expect(transact(e, [{ currency: 'cash', amount: -10 }, { currency: 'shards', amount: -51 }], 'x', { at: T0 })).toBeNull();
    expect(transact(e, [{ currency: 'tokens', amount: 1.5 }], 'x', { at: T0 })).toBeNull();          // (whole Tokens only)
    expect(transact(e, [{ currency: 'shards', amount: NaN }], 'x', { at: T0 })).toBeNull();
    expect(transact(e, [{ currency: 'cash', amount: Infinity }], 'x', { at: T0 })).toBeNull();
    expect(transact(e, [{ currency: 'crystals', amount: 0 }], 'x', { at: T0 })).toBeNull();
    expect(transact(e, [], 'x', { at: T0 })).toBeNull();
    expect(transact(e, [{ currency: 'shards', amount: -30 }, { currency: 'shards', amount: -30 }], 'x', { at: T0 })).toBeNull();   // (legs added up)
    expect(credit(e, -5, 'x', { at: T0 })).toBe(false);
    expect(debit(e, -5, 'x', { at: T0 })).toBe(false);
    expect(e).toEqual(before);
  });
  it('unique transaction ids, one per transaction on each of its lines; a one-time key never pays twice', () => {
    const e = newEconomy('c', T0);
    const a = transact(e, [{ currency: 'shards', amount: 5 }, { currency: 'tokens', amount: 6 }], 'gift', { key: 'k1', at: T0 });
    const b = transact(e, [{ currency: 'shards', amount: 5 }], 'gift', { key: 'k1', at: T0 });
    const c = transact(e, [{ currency: 'shards', amount: 5 }], 'gift', { at: T0 });
    expect(a).toBeTruthy(); expect(b).toBeNull(); expect(c).toBeTruthy(); expect(a).not.toBe(c);
    expect(e.ledger.filter((l) => l.txn === a).map((l) => l.currency)).toEqual(['shards', 'tokens']);
    expect([e.shards, e.tokens]).toEqual([10, 6]);
  });
});

describe('the A.R.C.H. Exchange: five recipes, an 8% fee', () => {
  it('one Crystal each way, exactly as approved', () => {
    const q = (op: ExchangeOp) => exchangeQuote(op, 1)!;
    expect(q('refine').pay).toEqual([{ currency: 'shards', amount: 54 }, { currency: 'tokens', amount: 54 }]);
    expect(q('refine').fee).toEqual([{ currency: 'shards', amount: 4 }, { currency: 'tokens', amount: 4 }]);
    expect(q('buy').pay).toEqual([{ currency: 'cash', amount: 108 }]);
    expect(q('buy').fee).toEqual([{ currency: 'cash', amount: 8 }]);
    expect(q('cashOut').get).toEqual({ currency: 'cash', amount: 92 });
    expect(q('toShards').get).toEqual({ currency: 'shards', amount: 92 });
    expect(q('toTokens').get).toEqual({ currency: 'tokens', amount: 92 });
    for (const op of EXCHANGE_OPS) expect(q(op).gross.reduce((a, l) => a + l.amount, 0)).toBe(100);
  });
  it('batches scale exactly; only whole Crystals of 1 or more', () => {
    for (const n of [1, 2, 7, 37, 250]) {
      expect(exchangeQuote('refine', n)!.pay.map((l) => l.amount)).toEqual([54 * n, 54 * n]);
      expect(exchangeQuote('buy', n)!.pay[0].amount).toBe(108 * n);
      expect(exchangeQuote('cashOut', n)!.get.amount).toBe(92 * n);
      expect(exchangeQuote('toTokens', n)!.get.amount).toBe(92 * n);
    }
    for (const bad of [0, -1, 1.5, NaN, Infinity]) expect(exchangeQuote('buy', bad)).toBeNull();
  });
  it('each recipe moves the right balances, in one transaction', () => {
    const e = opened(1000, 200, 200, 0);
    expect(exchange(e, 'refine', 3, { at: T0 })).toBeTruthy();
    expect([e.shards, e.tokens, e.crystals]).toEqual([200 - 162, 200 - 162, 3]);
    expect(exchange(e, 'buy', 2, { at: T0 })).toBeTruthy();
    expect([e.cash, e.crystals]).toEqual([784, 5]);
    expect(exchange(e, 'cashOut', 1, { at: T0 })).toBeTruthy();
    expect([e.cash, e.crystals]).toEqual([876, 4]);
    expect(exchange(e, 'toShards', 2, { at: T0 })).toBeTruthy();
    expect(exchange(e, 'toTokens', 2, { at: T0 })).toBeTruthy();
    expect([e.shards, e.tokens, e.crystals]).toEqual([38 + 184, 38 + 184, 0]);
    // (each exchange is one transaction: its lines share one id)
    const ex = e.ledger.filter((l) => l.reason === 'exchange');
    expect(new Set(ex.map((l) => l.txn)).size).toBe(5);
  });
  it('$108 → 1 💎 → $92, and 108 Shards/Tokens → 1 💎 → 92 of one', () => {
    const e = opened(108);
    exchange(e, 'buy', 1, { at: T0 }); exchange(e, 'cashOut', 1, { at: T0 });
    expect(e.cash).toBe(92);
    const f = opened(0, 54, 54);
    exchange(f, 'refine', 1, { at: T0 }); exchange(f, 'toShards', 1, { at: T0 });
    expect([f.shards, f.tokens, f.crystals]).toEqual([92, 0, 0]);
  });
  it('no profitable loop: 5,000 random exchanges never raise the wallet\'s worth', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
    const e = opened(5000, 3000, 3000, 10);
    let w = worth(e);
    for (let i = 0; i < 5000; i++) {
      const op = EXCHANGE_OPS[Math.floor(rnd() * 5)], max = exchangeMax(e, op);
      if (max < 1) continue;
      exchange(e, op, 1 + Math.floor(rnd() * Math.min(max, 5)), { at: T0 });
      const now = worth(e);
      expect(now).toBeLessThanOrEqual(w + 1e-9);
      w = now;
    }
  });
  it('no limits: 40 purchases at the same moment, as many as the money allows', () => {
    const e = opened(108 * 40 + 50);
    for (let i = 0; i < 40; i++) expect(exchange(e, 'buy', 1, { at: T0 })).toBeTruthy();
    expect(e.crystals).toBe(40);
    expect(e.cash).toBe(50);
    expect(exchange(e, 'buy', 1, { at: T0 })).toBeNull();   // (only the balance stops it)
    expect(exchangeMax(e, 'buy')).toBe(0);
    expect(exchangeMax(opened(10_000_000), 'buy')).toBe(Math.floor(10_000_000 / 108));
  });
  it('not enough of anything: nothing changes', () => {
    const e = opened(107.99, 53, 1000, 0);
    const before = clone(e);
    expect(exchange(e, 'buy', 1, { at: T0 })).toBeNull();
    expect(exchange(e, 'refine', 1, { at: T0 })).toBeNull();
    expect(exchange(e, 'cashOut', 1, { at: T0 })).toBeNull();
    expect(exchange(e, 'toTokens', 1, { at: T0 })).toBeNull();
    expect(e).toEqual(before);
  });
  it('locked until the career finishes a League match', () => {
    const e = newEconomy('c', T0);
    e.shards = 500; e.tokens = 500;
    expect(exchangeOpen(e)).toBe(false);
    expect(exchange(e, 'refine', 1, { at: T0 })).toBeNull();
    const store = memStore();
    saveEconomy(1, e, store);
    payLeaguePrize(1, 'c', 'm1', win(30), { store, now: T0 });
    expect(exchangeOpen(loadEconomy(1, 'c', store, T0))).toBe(true);
  });
});

describe('the League pays Cash, Shards and Tokens once', () => {
  it('both factions, Tokens from the actual team\'s territory; the Cash prize as before', () => {
    const store = memStore();
    const o = payLeaguePrize(1, 'a', 'm1', win(63.4), { store, now: T0, side: 'orange' });
    expect(o).toMatchObject({ outcome: 'win', amount: 1634, shards: 1000, tokens: 634, paid: true });
    const l = payLeaguePrize(2, 'b', 'm2', win(63.4), { store, now: T0, side: 'lettuce' });
    expect(l).toMatchObject({ outcome: 'loss', amount: Math.round(1000 * 0.1 * 1.366), shards: 1000, tokens: 366, paid: true });
    const lw = payLeaguePrize(3, 'c', 'm3', win(20), { store, now: T0, side: 'lettuce' });
    expect(lw).toMatchObject({ outcome: 'win', amount: 1800, shards: 1000, tokens: 800 });
    // (Joshua's example: 80–20 → $1,800 and $120)
    expect(payLeaguePrize(4, 'd', 'm4', win(80), { store, now: T0, side: 'lettuce' })).toMatchObject({ amount: 120, tokens: 200 });
    const draw = payLeaguePrize(5, 'e', 'm5', { reason: 'overtime', winner: 'draw', orange: 50, lettuce: 50 }, { store, now: T0 });
    expect(draw).toMatchObject({ outcome: 'draw', amount: 150, shards: 1000, tokens: 500 });
  });
  it('a second end event pays nothing; an early end pays nothing at all', () => {
    const store = memStore();
    payLeaguePrize(1, 'a', 'm1', win(70), { store, now: T0 });
    const again = payLeaguePrize(1, 'a', 'm1', win(70), { store, now: T0 });
    expect(again.paid).toBe(false);
    const early = payLeaguePrize(1, 'a', 'm2', win(70, 'surrender'), { store, now: T0 });
    expect(early).toMatchObject({ paid: false, early: true, amount: 0, shards: 0, tokens: 0 });
    const e = loadEconomy(1, 'a', store, T0);
    expect([e.cash, e.shards, e.tokens, e.totals.competitions]).toEqual([2700, 1000, 700, 1]);
    expect(e.paid).toContain(prizeKey('m1'));
  });
  it('each slot its own wallet; Test Battle\'s never touched', () => {
    const store = memStore();
    let tb: string | null = JSON.stringify({ coins: 5000, tokens: 40 });
    const p = new Progression({ get: () => tb, set: (v) => { tb = v; } });
    payLeaguePrize(1, 'a', 'm1', win(70), { store, now: T0 });
    expect(loadEconomy(2, 'b', store, T0)).toMatchObject({ cash: 1000, shards: 0, tokens: 0, crystals: 0 });
    expect([p.state.coins, p.state.tokens]).toEqual([5000, 40]);
    expect(JSON.parse(tb!)).toEqual({ coins: 5000, tokens: 40 });
  });
});

describe('older saves migrated once', () => {
  const v2 = (store: EconomyStore, slot: number) => {
    const e = newEconomy('old', T0) as unknown as Record<string, unknown>;
    delete e.shards; delete e.tokens; delete e.crystals; delete e.nextTxn;
    e.version = 2; e.cash = 1234.57;
    e.paid = ['buy-bot-1', 'match-league-1-abc', 'match-league-1-def'];
    e.totals = { earned: 400, spent: 165.43, harvested: 80, botHarvests: 3 };
    e.ledger = [{ at: T0, amount: 1000, reason: 'start' }, { at: T0, amount: 1800, reason: 'competition' }];
    store.setItem(economyKey(slot), JSON.stringify(e));
    store.setItem(careerProgressKey(slot), JSON.stringify({ coins: 4321, levels: { paintAtk: 6, tileHp: 4 }, unitSlots: 4, loadout: ['cannon'], rewarded: ['league-x'] }));
  };
  it('dollars exact, old ⬢ become Shards 1 : 1, Tokens and Crystals 0, upgrades and slots kept, matches counted', () => {
    const store = memStore();
    v2(store, 2);
    const e = loadEconomy(2, 'old', store, T0);
    expect(e.version).toBe(3);
    expect([e.cash, e.shards, e.tokens, e.crystals]).toEqual([1234.57, 4321, 0, 0]);
    expect(e.totals.competitions).toBe(2);
    expect(exchangeOpen(e)).toBe(true);
    expect(e.ledger.slice(0, 2).map((l) => l.amount)).toEqual([1000, 1800]);
    const prog = JSON.parse(store.getItem(careerProgressKey(2))!);
    expect(prog).toMatchObject({ coins: 0, levels: { paintAtk: 6, tileHp: 4 }, unitSlots: 4, loadout: ['cannon'] });
  });
  it('idempotent: saved and loaded again, nothing counted twice', () => {
    const store = memStore();
    v2(store, 2);
    const e = loadEconomy(2, 'old', store, T0);
    saveEconomy(2, e, store);
    // (even if the old coins came back somehow, a v3 save never reads them)
    store.setItem(careerProgressKey(2), JSON.stringify({ coins: 4321 }));
    const f = loadEconomy(2, 'old', store, T0);
    expect([f.cash, f.shards, f.tokens, f.crystals]).toEqual([1234.57, 4321, 0, 0]);
    expect(f.ledger.filter((l) => l.reason === 'migrated')).toHaveLength(1);
  });
  it('the migration saves itself: loaded twice without the game saving, nothing lost, nothing doubled', () => {
    const store = memStore();
    v2(store, 2);
    const a = loadEconomy(2, 'old', store, T0);
    const b = loadEconomy(2, 'old', store, T0);
    expect([a.shards, b.shards]).toEqual([4321, 4321]);
    expect(b.ledger.filter((l) => l.reason === 'migrated')).toHaveLength(1);
  });
  it('a version-1 save comes through both migrations', () => {
    const store = memStore();
    store.setItem(economyKey(3), JSON.stringify({
      version: 1, career: 'old', cash: 50.5, ledger: [], paid: [],
      beds: [{ id: 'bed-1', crop: null, plantedAt: 0, readyAt: 0, autoCrop: null }],
      stock: { lettuce: 0, carrots: 0, tomatoes: 0 }, bots: [], simAt: T0, tutorialGrowUsed: true,
      totals: { earned: 0, spent: 0, harvested: 0, botHarvests: 0 },
    }));
    store.setItem(careerProgressKey(3), JSON.stringify({ coins: 77 }));
    const e = loadEconomy(3, 'old', store, T0);
    expect([e.version, e.cash, e.shards, e.planters.length]).toEqual([3, 50.5, 77, 3]);   // (v0.3.124: three free planters)
  });
  it('Test Battle: its ⬢ stay as Shards, Tokens start at 0, levels and slots kept', () => {
    let tb: string | null = JSON.stringify({ coins: 2750, levels: { paintAtk: 10, tileHp: 10 }, unitSlots: 5 });
    const p = new Progression({ get: () => tb, set: (v) => { tb = v; } });
    expect([p.state.coins, p.state.tokens, p.state.levels.paintAtk, p.state.unitSlots]).toEqual([2750, 0, 10, 5]);
  });
});

describe('the farm unchanged by the currencies (03.10 parity)', () => {
  function farm(n: number): EconomyState {
    const s = newEconomy('P', T0);
    credit(s, 100_000, 'dev', { at: T0 });
    let placed = 0;
    for (let z = -2; z <= 21 && placed < n; z += 2.2) for (let x = -10.5; x <= 26 && placed < n; x += 5) {
      const p = at(x + 2, z);
      if (canPlace('medium', p.x, p.z, 0, s.planters) !== 'ok') continue;
      buyPlanter(s, 'medium', p.x, p.z, 0, T0); placed++;
    }
    s.tutorialGrowUsed = true;
    setManageAll(s, 'auto');
    for (let i = 0; i < 4; i++) buyBot(s, T0);
    return s;
  }
  it('live half-second steps and one offline jump agree to the cent; Shards, Tokens and Crystals untouched', () => {
    const live = farm(12), off = clone(live);
    live.shards = off.shards = 123; live.crystals = off.crystals = 4;
    for (let t = T0; t < T0 + 2 * HOUR; t += 500) advance(live, t + 500);
    advance(off, T0 + 2 * HOUR);
    expect(live.cash).toBe(off.cash);
    expect(live.totals.botHarvests).toBe(off.totals.botHarvests);
    expect([off.shards, off.tokens, off.crystals]).toEqual([123, 0, 4]);
  });
  it('offline catch-up: capped at 12 hours, Cash only', () => {
    const store = memStore();
    const s = farm(6);
    saveEconomy(1, s, store);
    const e = loadEconomy(1, 'P', store, T0);
    store.setItem(ACTIVE_CAREER_KEY, '1');   // (only the career played last earns offline)
    const r = catchUp(1, e, T0 + 30 * HOUR, store)!;
    expect(r.seconds).toBe(ECONOMY.offline.maxHours * 3600);
    expect([e.shards, e.tokens, e.crystals]).toEqual([0, 0, 0]);
  });
  it('20+ planters, 12 hours away: what it earns (the numbers for tuning later)', () => {
    const rows: string[] = [];
    for (const [n, bots] of [[20, 4], [24, 6], [40, 6]] as const) {
      const s = farm(n);
      for (let i = 4; i < bots; i++) buyBot(s, T0);
      const cash0 = s.cash;
      advance(s, T0 + 12 * HOUR);
      const net = s.cash - cash0;
      rows.push(`${n} medium lettuce planters, ${bots} bots: +$${net.toFixed(2)} in 12 h ($${(net / 12).toFixed(0)}/h)`);
      expect(net).toBeGreaterThan(0);
    }
    // (for the report: one League win pays $1,000–2,000 + 1,000 ⬢ + up to 1,000 🎟)
    console.log('[economy sim]\n  ' + rows.join('\n  ') + `\n  bot prices: ${[1, 2, 3, 4, 5, 6].map((i) => botPrice(i)).join(', ')}; lettuce medium: seed $${cropIn('lettuce', 'medium').seedCost}`);
  });
});
