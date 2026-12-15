// v0.3.119 Chapter 1's economy contract (career/economy.ts): one ledger, deterministic production, offline rules.
import { describe, it, expect } from 'vitest';
import { newEconomy, plant, harvest, sell, buyBot, advance, catchUp, credit, loadEconomy, saveEconomy, ACTIVE_CAREER_KEY, isReady, type EconomyStore } from '../src/career/economy';
import { ECONOMY, careerPrize, botEfficiency } from '../src/career/economyConfig';

const memory = (): EconomyStore & { data: Record<string, string> } => {
  const data: Record<string, string> = {};
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; } };
};
const T0 = Date.UTC(2026, 11, 15, 12);
const MIN = 60_000, HOUR = 3_600_000;

describe('Chapter 1 economy', () => {
  it('starts with $1,000', () => {
    expect(newEconomy('c', T0).cash).toBe(1000);
  });

  it('plant → grow → harvest → sell by hand, the first planting short for the tutorial', () => {
    const s = newEconomy('c', T0);
    expect(plant(s, 'bed-1', 'lettuce', T0)).toBe('ok');
    expect(s.cash).toBe(980);
    expect(isReady(s.beds[0], T0 + ECONOMY.tutorial.firstGrowSeconds * 1000)).toBe(true);
    expect(harvest(s, 'bed-1', T0 + MIN)).toBe(20);
    expect(sell(s, 'lettuce', undefined, T0 + MIN)).toBe(60);
    expect(s.cash).toBe(1040);
    // (the second planting takes the crop's own time)
    plant(s, 'bed-2', 'carrots', T0 + MIN);
    expect(isReady(s.beds[1], T0 + 2 * MIN)).toBe(false);
    expect(isReady(s.beds[1], T0 + 31 * MIN)).toBe(true);
  });

  it('different crops in each bed', () => {
    const s = newEconomy('c', T0);
    plant(s, 'bed-1', 'lettuce', T0); plant(s, 'bed-2', 'carrots', T0); plant(s, 'bed-3', 'tomatoes', T0);
    expect(s.beds.map((b) => b.crop)).toEqual(['lettuce', 'carrots', 'tomatoes']);
  });

  it('a one-time key pays once', () => {
    const s = newEconomy('c', T0);
    expect(credit(s, 1800, 'competition', { key: 'match-1' })).toBe(true);
    expect(credit(s, 1800, 'competition', { key: 'match-1' })).toBe(false);
    expect(s.cash).toBe(2800);
  });

  it('bot prices in order, and the first is affordable at once', () => {
    const s = newEconomy('c', T0);
    expect(buyBot(s, T0)?.beds).toEqual(['bed-1', 'bed-2', 'bed-3']);
    expect(s.cash).toBe(400);
    s.cash = 1e6;
    const paid: number[] = [];
    for (let i = 0; i < 8; i++) { const c = s.cash; if (buyBot(s, T0)) paid.push(Math.round(c - s.cash)); }
    expect(paid).toEqual([1200, 2500, 5000, 10000, 25000, 50000, 100000]);
  });

  it('a bot farms lettuce on three beds at 80%, net of seeds, and learns', () => {
    const s = newEconomy('c', T0);
    s.tutorialGrowUsed = true;
    buyBot(s, T0);
    for (const b of s.beds) b.autoCrop = 'lettuce';
    const r = advance(s, T0 + HOUR);
    // (a cycle: 600 s / 0.8 = 750 s growing + 25 s turnaround ≈ 12.9 min: 4 an hour a bed, $40 net each)
    expect(r.harvests.length).toBeGreaterThanOrEqual(12);
    expect(r.net).toBeGreaterThan(400);
    expect(r.net).toBeLessThan(720);
    expect(botEfficiency(s.bots[0].xp)).toBeGreaterThan(0.8);
  });

  it('offline: 100% of the net, at most 12 hours, the rest paused with growth kept', () => {
    const store = memory();
    const s = newEconomy('c', T0);
    s.tutorialGrowUsed = true;
    buyBot(s, T0);
    for (const b of s.beds) b.autoCrop = 'tomatoes';
    store.setItem(ACTIVE_CAREER_KEY, '1');
    const twelve = newEconomy('c', T0); Object.assign(twelve, structuredClone(s));
    const r12 = catchUp(1, twelve, T0 + 12 * HOUR, store)!;
    const r30 = catchUp(1, s, T0 + 30 * HOUR, store)!;
    expect(r30.net).toBeCloseTo(r12.net, 2);
    // (the cap's partial growth: the timers moved on by the 18 paused hours, so the beds are where 12 h left them)
    expect(s.beds.map((b) => b.readyAt - (T0 + 30 * HOUR))).toEqual(twelve.beds.map((b) => b.readyAt - (T0 + 12 * HOUR)));
  });

  it('only the career played last earns offline', () => {
    const store = memory();
    const s = newEconomy('c', T0);
    s.tutorialGrowUsed = true;
    buyBot(s, T0);
    for (const b of s.beds) b.autoCrop = 'lettuce';
    store.setItem(ACTIVE_CAREER_KEY, '2');
    expect(catchUp(1, s, T0 + 5 * HOUR, store)).toBeNull();
    expect(s.cash).toBe(400);
    expect(store.getItem(ACTIVE_CAREER_KEY)).toBe('1');
  });

  it('saves and loads per slot; another career in the slot starts afresh', () => {
    const store = memory();
    const s = newEconomy('career-A', T0); plant(s, 'bed-1', 'carrots', T0);
    saveEconomy(2, s, store);
    expect(loadEconomy(2, 'career-A', store, T0).beds[0].crop).toBe('carrots');
    expect(loadEconomy(2, 'career-B', store, T0).cash).toBe(1000);
  });

  it("competition prize: Joshua's rule", () => {
    expect(careerPrize('win', 80)).toBe(1800);
    expect(careerPrize('loss', 20)).toBe(120);
  });
});
