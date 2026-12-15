// v0.3.119 Chapter 1's economy UI helpers (career/ui/format.ts): money, times, bot levels, the +$/h rate, the offline card.
import { describe, it, expect } from 'vitest';
import { money, signedMoney, duration, botName, bedName, botLevel, botRatePerHour, lastHourBotNet, harvestsByCrop, wasCapped, stockValue, isBotLine } from '../src/career/ui/format';
import { newEconomy, buyBot, advance, plant, harvest, sell, type ProductionReport } from '../src/career/economy';
import { ECONOMY, cropIn, xpToLevel } from '../src/career/economyConfig';

import { buyPlanter, setManageAll, setManage, type EconomyState } from '../src/career/economy';
import { PLOT, at } from '../src/homestead/world/homestead/homesteadLayout';
/** (v0.3.124) the three starter beds' places as Medium planters, given free (cash put back) */
function starter(s: EconomyState): EconomyState {
  const cash = s.cash, ledger = s.ledger.length, spent = s.totals.spent;
  for (const [x0, z0, x1, z1] of PLOT.beds) { const c = at((x0 + x1) / 2, (z0 + z1) / 2); s.cash += 125; buyPlanter(s, 'medium', c.x, c.z, 0, s.simAt); }
  s.cash = cash; s.ledger.length = ledger; s.totals.spent = spent;
  return s;
}
const T0 = Date.UTC(2026, 11, 15, 12);
const HOUR = 3_600_000;

describe('career UI formatting', () => {
  it('money as dollars', () => {
    expect(money(1240)).toBe('$1,240');
    expect(money(1240.5)).toBe('$1,240.50');
    expect(money(0)).toBe('$0');
    expect(money(-20)).toBe('-$20');
    expect(money(100000)).toBe('$100,000');
  });

  it('signed money for the ledger and the pops', () => {
    expect(signedMoney(60)).toBe('+$60');
    expect(signedMoney(-20)).toBe('−$20');
    expect(signedMoney(0)).toBe('+$0');
  });

  it('durations', () => {
    expect(duration(45)).toBe('45s');
    expect(duration(12 * 60)).toBe('12m');
    expect(duration(4 * 3600)).toBe('4h');
    expect(duration(9 * 3600 + 12 * 60 + 30)).toBe('9h 12m');
  });

  it('names', () => {
    expect(botName('bot-1')).toBe('Farming Bot 1');
    expect(botName('bot-12')).toBe('Farming Bot 12');
    expect(bedName('bed-3')).toBe('Bed 3');
  });

  it('a bot level: XP into it and to the next, efficiency, MAX at the top', () => {
    const fresh = botLevel(0);
    expect(fresh).toMatchObject({ level: 0, into: 0, need: xpToLevel(0), max: false });
    expect(fresh.efficiency).toBeCloseTo(ECONOMY.bots.efficiency.start);
    const one = botLevel(xpToLevel(0) + 2);
    expect(one.level).toBe(1);
    expect(one.into).toBe(2);
    expect(one.need).toBe(xpToLevel(1));
    expect(one.efficiency).toBeCloseTo(ECONOMY.bots.efficiency.start + ECONOMY.bots.xp.perLevel);
    expect(botLevel(1e6).max).toBe(true);
  });

  it('stock value', () => {
    expect(stockValue({ lettuce: 20, carrots: 40, tomatoes: 0 })).toBe(20 * 3 + 40 * 2.5);
  });
});

describe('the bots\' income rate', () => {
  it('nothing without a bot or without a crop picked', () => {
    const s = newEconomy('c', T0);
    expect(botRatePerHour(s)).toBe(0);
    buyBot(s, T0);
    expect(botRatePerHour(s)).toBe(0);
  });

  it('worked out from the Auto planters\' cycles at the bots\' efficiency (v0.3.124: growth its own, work ÷ efficiency)', () => {
    const s = starter(newEconomy('c', T0));
    buyBot(s, T0);
    setManage(s, 'planter-1', 'auto');
    const d = cropIn('lettuce', 'medium');
    const cycle = d.growSeconds + (ECONOMY.bots.work.harvestSeconds + ECONOMY.bots.work.plantSeconds) / ECONOMY.bots.efficiency.start + 12;
    expect(botRatePerHour(s)).toBeCloseTo(((d.yield * d.price - d.seedCost) * 3600) / cycle, 1);
    setManage(s, 'planter-2', 'auto');
    expect(botRatePerHour(s)).toBeGreaterThan(((d.yield * d.price - d.seedCost) * 3600) / cycle);
  });

  it('agrees with the simulation over a long run (within the first cycle\'s start-up)', () => {
    const s = starter(newEconomy('c', T0));
    s.tutorialGrowUsed = true;
    buyBot(s, T0);
    setManageAll(s, 'auto');
    const predicted = botRatePerHour(s);
    const r = advance(s, T0 + 6 * HOUR);
    // (the bots learn as they go, so the real run earns a little more than the starting rate)
    expect(r.net).toBeGreaterThan(predicted * 6 * 0.85);
    expect(r.net).toBeLessThan(predicted * 6 * 1.35);
  });

  it('the last hour, from the bots\' own ledger lines only', () => {
    const s = starter(newEconomy('c', T0));
    s.tutorialGrowUsed = true;
    // (a hand sale: not the bots')
    plant(s, 'planter-1', 'lettuce', T0);
    harvest(s, 'planter-1', T0 + HOUR);
    sell(s, 'lettuce', undefined, T0 + HOUR);
    buyBot(s, T0 + HOUR);
    setManageAll(s, 'auto');
    advance(s, T0 + 3 * HOUR);
    const now = T0 + 3 * HOUR;
    const expected = s.ledger.filter((l) => l.at > now - HOUR && isBotLine(l)).reduce((a, l) => a + l.amount, 0);
    expect(lastHourBotNet(s.ledger, now)).toBeCloseTo(expected, 2);
    expect(lastHourBotNet(s.ledger, now)).toBeGreaterThan(0);
    expect(isBotLine({ at: 0, amount: 60, reason: 'sale', note: '20 🥬 Lettuce' })).toBe(false);
  });
});

describe('the offline card', () => {
  const report: ProductionReport = {
    seconds: 12 * 3600, seedsBought: 70, net: 150,
    harvests: [
      { bed: 'bed-1', crop: 'lettuce', count: 20, dollars: 60, byBot: true },
      { bed: 'bed-2', crop: 'carrots', count: 40, dollars: 100, byBot: true },
      { bed: 'bed-1', crop: 'lettuce', count: 20, dollars: 60, byBot: true },
    ],
  };
  it('harvests by crop, in the crops\' order', () => {
    expect(harvestsByCrop(report)).toEqual([
      { crop: 'lettuce', harvests: 2, count: 40, dollars: 120 },
      { crop: 'carrots', harvests: 1, count: 40, dollars: 100 },
    ]);
  });
  it('capped at 12 h, or not', () => {
    expect(wasCapped(report)).toBe(true);
    expect(wasCapped({ ...report, seconds: 3 * 3600 })).toBe(false);
  });
});
