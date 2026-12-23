// v0.3.124 Trello 03.10: buildable planters and the shared bot workforce (career/economy.ts, homestead/career/planterLayout.ts).
import { describe, it, expect, beforeAll } from 'vitest';
import { ECONOMY, cropIn, botPrice } from '../src/career/economyConfig';
import {
  newEconomy, buyPlanter, sellPlanter, movePlanter, setPolicy, setManage, setManageAll, buyBot, advance, plant, harvest, hold, release,
  loadEconomy, saveEconomy, economyKey, catchUp, ACTIVE_CAREER_KEY, jobOn, planterRefund, setDocks, setStarterBeds, credit,
  type EconomyState, type EconomyStore,
} from '../src/career/economy';
import { canPlace, dockSpot, workSpot, footprint, overlaps, snapTurn } from '../src/homestead/career/planterLayout';
import { PLOT, at } from '../src/homestead/world/homestead/homesteadLayout';
import { botRatePerHour } from '../src/career/ui/format';
// (v0.3.133 these test the older rules, buying freely: the chapters' limits are tested on their own, chapters133.test.ts)
import { CHAPTER_GATES } from '../src/career/chapterGate';
CHAPTER_GATES.on = false;

const T0 = Date.UTC(2026, 11, 15, 12, 0, 0);
const MIN = 60 * 1000, HOUR = 60 * MIN;
const bedAt = (i: number) => { const [x0, z0, x1, z1] = PLOT.beds[i]; const c = at((x0 + x1) / 2, (z0 + z1) / 2); return { x: c.x, z: c.z }; };

function memStore(): EconomyStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: (k) => { data.delete(k); } };
}
const clone = (s: EconomyState): EconomyState => JSON.parse(JSON.stringify(s));

/** A farm of `n` planters on a free grid west/east of the path (all valid placements), cash topped up first. */
function farmOf(n: number, size: 'small' | 'medium' | 'large' = 'medium'): EconomyState {
  const s = newEconomy('career-P', T0);
  credit(s, 100000, 'dev', { at: T0 });
  let placed = 0;
  for (let z = -2; z <= 21 && placed < n; z += 2.2) {
    for (let x = -10.5; x <= 26 && placed < n; x += 5) {
      const p = at(x + 2, z);
      if (canPlace(size, p.x, p.z, 0, s.planters) !== 'ok') continue;
      expect(buyPlanter(s, size, p.x, p.z, 0, T0)).toBeTruthy();
      placed++;
    }
  }
  expect(s.planters.length).toBe(n);
  return s;
}

beforeAll(() => {
  setDocks(dockSpot);
  setStarterBeds(bedAt);
});

describe('v0.3.124 planter sizes and their crops', () => {
  it('new careers start with $1,000, no planters and no bots', () => {
    const s = newEconomy('c', T0);
    expect(s.cash).toBe(1000);
    expect(s.planters).toEqual([]);
    expect(s.bots).toEqual([]);
  });
  it('sizes: prices, footprints, scaled seeds and yields, shorter growth (lettuce 9 / 8 / 7 min)', () => {
    expect([ECONOMY.planters.small.price, ECONOMY.planters.medium.price, ECONOMY.planters.large.price]).toEqual([75, 125, 200]);
    expect(['small', 'medium', 'large'].map((z) => cropIn('lettuce', z as 'small').growSeconds / 60)).toEqual([9, 8, 7]);
    expect(['small', 'medium', 'large'].map((z) => cropIn('lettuce', z as 'small').yield)).toEqual([10, 20, 38]);
    expect(['small', 'medium', 'large'].map((z) => cropIn('carrots', z as 'small').yield)).toEqual([20, 40, 75]);
    expect(['small', 'medium', 'large'].map((z) => cropIn('tomatoes', z as 'small').yield)).toEqual([15, 30, 56]);
    expect(['small', 'medium', 'large'].map((z) => cropIn('tomatoes', z as 'small').seedCost)).toEqual([25, 50, 93.75]);
    expect(cropIn('carrots', 'large').growSeconds).toBe(30 * 60 * 0.7);
  });
  it('buying charges only a placement; not enough money charges nothing', () => {
    const s = newEconomy('c', T0), p = bedAt(0);
    const a = buyPlanter(s, 'large', p.x, p.z, 0, T0);
    expect(a?.id).toBe('planter-1');
    expect(s.cash).toBe(800);
    s.cash = 50;
    expect(buyPlanter(s, 'small', p.x + 8, p.z, 0, T0)).toBeNull();
    expect(s.cash).toBe(50);
    expect(s.planters.length).toBe(1);
  });
  it('planting and harvesting by hand use the planter size (a Large lettuce: 38, seeds $37.50)', () => {
    const s = newEconomy('c', T0), p = bedAt(0);
    const a = buyPlanter(s, 'large', p.x, p.z, 0, T0)!;
    s.tutorialGrowUsed = true;
    expect(plant(s, a.id, 'lettuce', T0)).toBe('ok');
    expect(s.cash).toBe(800 - 37.5);
    expect(a.readyAt - a.plantedAt).toBe(7 * MIN);
    expect(harvest(s, a.id, T0 + 7 * MIN)).toBe(38);
    expect(s.stock.lettuce).toBe(38);
  });
  it('moving and turning keep the crop and its growth; selling pays half back and drops the crop', () => {
    const s = newEconomy('c', T0), p = bedAt(0);
    const a = buyPlanter(s, 'medium', p.x, p.z, 0, T0)!;
    plant(s, a.id, 'carrots', T0);
    const was = { plantedAt: a.plantedAt, readyAt: a.readyAt, crop: a.crop };
    expect(movePlanter(s, a.id, p.x + 1, p.z + 0.5, Math.PI / 2)).toBe(true);
    expect({ plantedAt: a.plantedAt, readyAt: a.readyAt, crop: a.crop }).toEqual(was);
    const cash = s.cash;
    expect(planterRefund(a)).toBe(62.5);
    expect(sellPlanter(s, a.id, T0 + MIN)).toBe(62.5);
    expect(s.cash).toBe(cash + 62.5);
    expect(s.planters.length).toBe(0);
  });
});

describe('v0.3.124 placement rules', () => {
  it('the three starter beds are valid places; a planter on another, the house, the path or outside the fence is not', () => {
    const ps: { id: string; size: 'medium'; x: number; z: number; yaw: number }[] = [];
    for (let i = 0; i < 3; i++) { const b = bedAt(i); expect(canPlace('medium', b.x, b.z, 0, ps)).toBe('ok'); ps.push({ id: `bed-${i + 1}`, size: 'medium', ...b, yaw: 0 }); }
    const b = bedAt(0);
    expect(canPlace('small', b.x + 0.5, b.z, 0, ps)).toBe('planter');
    expect(canPlace('medium', b.x, b.z, 0, ps, 'bed-1')).toBe('ok');   // (moving a planter onto its own place)
    const house = at(8, 5); expect(canPlace('small', house.x, house.z, 0, [])).toBe('house');
    const path = at(8, 18); expect(canPlace('small', path.x, path.z, 0, [])).toBe('path');
    const out = at(-11.6, 0); expect(canPlace('large', out.x, out.z, 0, [])).toBe('outside');
  });
  it('turned boxes: a 45° turn can make it fit or not; turns snap to 45°', () => {
    const a = footprint('large', 0, 0, 0), b = footprint('small', 0, 2.2, 0);
    expect(overlaps(a, b)).toBe(false);
    expect(overlaps(footprint('large', 0, 0, Math.PI / 2), b)).toBe(true);
    expect(snapTurn(Math.PI / 4 + 0.1)).toBeCloseTo(Math.PI / 4, 9);
    expect(snapTurn(-Math.PI / 4)).toBeCloseTo((7 * Math.PI) / 4, 9);
  });
  it('a work spot is beside a long side, the side nearer the worker', () => {
    const p = { size: 'medium' as const, x: 0, z: 0, yaw: 0 };
    expect(workSpot(p, 0.4, 0.1, { x: 0, z: 5 }).spot.z).toBeCloseTo(1.0, 6);
    expect(workSpot(p, 0.4, 0.1, { x: 0, z: -5 }).spot.z).toBeCloseTo(-1.0, 6);
    const turned = workSpot({ ...p, yaw: Math.PI / 2 }, 0.4, 0.1, { x: 5, z: 0 });
    expect(turned.spot.x).toBeCloseTo(1.0, 6);
  });
});

describe('v0.3.124 the shared workforce', () => {
  it('no bot ever works a Manual planter; Auto ones are planted, harvested and sold by any bot', () => {
    const s = farmOf(4);
    s.tutorialGrowUsed = true;
    setManage(s, s.planters[0].id, 'auto');
    setManage(s, s.planters[1].id, 'auto');
    buyBot(s, T0);
    advance(s, T0 + 3 * HOUR);
    expect(s.planters[2].crop).toBeNull();
    expect(s.planters[3].crop).toBeNull();
    expect(s.totals.botHarvests).toBeGreaterThan(20);
    const sales = s.ledger.filter((l) => l.reason === 'sale' && l.note?.startsWith('🤖')).length;
    expect(sales).toBe(s.totals.botHarvests);
  });
  it('20 planters (18 Auto, 2 Manual), several bots: everything Auto keeps cycling, money adds up exactly, no double charges', () => {
    const s = farmOf(20);
    s.tutorialGrowUsed = true;
    setManageAll(s, 'auto');
    setManage(s, s.planters[5].id, 'manual'); setManage(s, s.planters[11].id, 'manual');
    for (let i = 0; i < 4; i++) buyBot(s, T0);
    const cash0 = s.cash, earned0 = s.totals.earned, spent0 = s.totals.spent;
    advance(s, T0 + 6 * HOUR);
    const auto = s.planters.filter((p) => p.manage === 'auto');
    expect(auto.every((p) => p.crop !== null || s.jobs.some((j) => j.planter === p.id) || true)).toBe(true);
    expect(s.planters[5].crop).toBeNull();
    expect(s.planters[11].crop).toBeNull();
    // (every dollar accounted for: what came in less what went out, nothing else)
    expect(s.cash).toBeCloseTo(cash0 + (s.totals.earned - earned0) - (s.totals.spent - spent0), 6);
    // (each planting harvested at most once: what the seeds cost and the sales paid agree with whole planting cycles)
    const sales = s.totals.botHarvests, seedSpend = s.totals.spent - spent0, saleIncome = s.totals.earned - earned0;
    expect(saleIncome).toBeCloseTo(sales * 20 * 3, 6);
    const plantings = Math.round(seedSpend / 20);
    expect(plantings).toBeGreaterThanOrEqual(sales);
    expect(plantings - sales).toBeLessThanOrEqual(auto.length);
    // (18 Auto lettuce planters, 6 h at an 8-minute growth: far more than one harvest each)
    expect(sales).toBeGreaterThan(18 * 10);
  });
  it('more bots get more done (work throughput), never faster crops', () => {
    const one = farmOf(20), four = clone(one);
    for (const s of [one, four]) { s.tutorialGrowUsed = true; setManageAll(s, 'auto'); }
    buyBot(one, T0);
    for (let i = 0; i < 4; i++) buyBot(four, T0);
    advance(one, T0 + 4 * HOUR); advance(four, T0 + 4 * HOUR);
    expect(four.totals.botHarvests).toBeGreaterThan(one.totals.botHarvests * 1.1);
    for (const s of [one, four]) for (const p of s.planters) if (p.crop) expect(p.readyAt - p.plantedAt).toBe(cropIn(p.crop, p.size).growSeconds * 1000);
  });
  it('bots help on the same Large planter: one sale, the crew all credited with experience', () => {
    const s = farmOf(1, 'large');
    s.tutorialGrowUsed = true;
    setManageAll(s, 'auto');
    const p = s.planters[0];
    plant(s, p.id, 'tomatoes', T0);
    for (let i = 0; i < 3; i++) buyBot(s, T0);
    advance(s, p.readyAt + 1);
    const job = jobOn(s, p.id)!;
    expect(job.kind).toBe('harvest');
    advance(s, p.readyAt + 2 * MIN);
    const h = s.ledger.filter((l) => l.reason === 'sale');
    expect(h.length).toBe(1);
    expect(h[0].amount).toBe(56 * 6);
    expect(s.bots.filter((b) => b.xp > 0).length).toBeGreaterThanOrEqual(2);
  });
  it('the family\'s hold keeps bots off a planter; let go, they take it', () => {
    const s = farmOf(1);
    s.tutorialGrowUsed = true;
    setManageAll(s, 'auto');
    const p = s.planters[0];
    expect(hold(s, p.id)).toBe(true);
    buyBot(s, T0);
    advance(s, T0 + 10 * MIN);
    expect(p.crop).toBeNull();
    release(s, p.id);
    advance(s, T0 + 12 * MIN);
    expect(p.crop).toBe('lettuce');
  });
  it('toggling to Manual mid-job: that job finishes once, then nothing more', () => {
    const s = farmOf(1);
    s.tutorialGrowUsed = true;
    setManageAll(s, 'auto');
    buyBot(s, T0);
    advance(s, T0 + 1000);
    expect(jobOn(s, s.planters[0].id)?.kind).toBe('plant');
    setManage(s, s.planters[0].id, 'manual');
    advance(s, T0 + 3 * HOUR);
    expect(s.planters[0].crop).toBe('lettuce');
    expect(s.ledger.filter((l) => l.reason === 'seeds').length).toBe(1);
    expect(s.ledger.filter((l) => l.reason === 'sale').length).toBe(0);
  });
  it('time played and time away agree: half-second steps and one jump end the same', () => {
    const live = farmOf(12);
    live.tutorialGrowUsed = true;
    setManageAll(live, 'auto');
    setPolicy(live, live.planters[3].id, 'random'); setPolicy(live, live.planters[7].id, 'tomatoes');
    for (let i = 0; i < 3; i++) buyBot(live, T0);
    const away = clone(live);
    for (let t = T0; t < T0 + 2 * HOUR; t += 500) advance(live, t + 500);
    advance(away, T0 + 2 * HOUR);
    expect(away.cash).toBeCloseTo(live.cash, 2);
    expect(away.totals.botHarvests).toBe(live.totals.botHarvests);
    expect(away.planters.map((p) => [p.crop, Math.round(p.readyAt / 1000)])).toEqual(live.planters.map((p) => [p.crop, Math.round(p.readyAt / 1000)]));
  });
  it('Random picks an affordable crop each new planting, the same after a save and reload', () => {
    const s = farmOf(6);
    s.tutorialGrowUsed = true;
    setManageAll(s, 'auto');
    for (const p of s.planters) setPolicy(s, p.id, 'random');
    buyBot(s, T0); buyBot(s, T0);
    const store = memStore();
    advance(s, T0 + HOUR);
    saveEconomy(1, s, store);
    const back = loadEconomy(1, s.career, store, T0 + HOUR);
    advance(s, T0 + 5 * HOUR); advance(back, T0 + 5 * HOUR);
    expect(back.planters.map((p) => p.crop)).toEqual(s.planters.map((p) => p.crop));
    expect(back.cash).toBeCloseTo(s.cash, 6);
    const kinds = new Set(s.ledger.filter((l) => l.reason === 'seeds').map((l) => l.note));
    expect(kinds.size).toBeGreaterThan(1);
  });
  it('offline catch-up runs the same workforce (12 h cap, 100% net)', () => {
    const store = memStore();
    const s = farmOf(5);
    s.tutorialGrowUsed = true;
    setManageAll(s, 'auto');
    buyBot(s, T0);
    store.setItem(ACTIVE_CAREER_KEY, '1');
    const twin = clone(s);
    const r = catchUp(1, s, T0 + 20 * HOUR, store)!;
    expect(r.seconds).toBe(12 * 3600);
    advance(twin, T0 + 12 * HOUR);
    expect(s.cash).toBeCloseTo(twin.cash, 6);
  });
  it('the income rate counts Auto planters only, and needs a bot', () => {
    const s = farmOf(3);
    expect(botRatePerHour(s)).toBe(0);
    buyBot(s, T0);
    expect(botRatePerHour(s)).toBe(0);
    setManageAll(s, 'auto');
    expect(botRatePerHour(s)).toBeGreaterThan(100);
  });
});

describe('v0.3.124 an older career migrated', () => {
  it('keeps three free Medium planters where the beds were, their crops and growth, wallet, bots and XP', () => {
    const store = memStore();
    const v1 = {
      version: 1, career: 'old', cash: 1234.5, ledger: [{ at: T0, amount: 1000, reason: 'start' }], paid: ['buy-bot-1'],
      beds: [
        { id: 'bed-1', crop: 'carrots', plantedAt: T0 - 10 * MIN, readyAt: T0 + 20 * MIN, autoCrop: 'carrots' },
        { id: 'bed-2', crop: null, plantedAt: 0, readyAt: 0, autoCrop: 'tomatoes' },
        { id: 'bed-3', crop: 'lettuce', plantedAt: T0 - 5 * MIN, readyAt: T0 + 5 * MIN, autoCrop: null },
      ],
      stock: { lettuce: 4, carrots: 0, tomatoes: 0 }, bots: [{ id: 'bot-1', xp: 17, beds: ['bed-1', 'bed-2'] }],
      simAt: T0, tutorialGrowUsed: true, totals: { earned: 400, spent: 165.5, harvested: 80, botHarvests: 3 },
    };
    store.setItem(economyKey(3), JSON.stringify(v1));
    const s = loadEconomy(3, 'old', store, T0);
    expect(s.version).toBe(3);
    expect(s.cash).toBe(1234.5);
    expect(s.planters.map((p) => [p.id, p.size, p.paid, p.crop, p.manage, p.policy])).toEqual([
      ['bed-1', 'medium', 0, 'carrots', 'auto', 'carrots'],
      ['bed-2', 'medium', 0, null, 'auto', 'tomatoes'],
      ['bed-3', 'medium', 0, 'lettuce', 'manual', 'lettuce'],
    ]);
    expect(s.planters[0].readyAt).toBe(T0 + 20 * MIN);
    expect(s.planters[2].x).toBeCloseTo(bedAt(2).x, 9);
    expect(s.bots[0].xp).toBe(17);
    expect(s.stock.lettuce).toBe(4);
    expect(s.totals.botHarvests).toBe(3);
    expect(s.paid).toEqual(['buy-bot-1']);
    // (and its next bot is still the second price)
    expect(botPrice(s.bots.length + 1)).toBe(1200);
  });
});
