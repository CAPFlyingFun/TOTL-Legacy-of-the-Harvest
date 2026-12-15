// v0.3.125 a career's battle upgrades bought between League matches with ⬢ or the farm's dollars (progression.ts).
import { describe, it, expect } from 'vitest';
import { Progression, rewardFor } from '../src/progression/progression';
import { CONFIG } from '../src/sim/config';
import { ECONOMY } from '../src/career/economyConfig';
import { newEconomy, debit } from '../src/career/economy';

const mem = () => { let v: string | null = null; return { get: () => v, set: (x: string) => { v = x; } }; };

describe('v0.3.125 career upgrades: ⬢ or dollars', () => {
  it('a level bought with dollars costs its ⬢ price × dollarsPerCoin from the farm, and nothing on failure', () => {
    const p = new Progression(mem()), e = newEconomy('c', 0);
    const cost = CONFIG.upgrades.paintAtk.costs[0], rate = ECONOMY.battleUpgrades.dollarsPerCoin;
    const pay = (c: number) => debit(e, c * rate, 'upgrade', { at: 0 });
    expect(p.buyWith('paintAtk', pay)).toBe(true);
    expect(p.state.levels.paintAtk).toBe(2);
    expect(e.cash).toBe(1000 - cost * rate);
    e.cash = 10;
    expect(p.buyWith('paintAtk', pay)).toBe(false);
    expect(p.state.levels.paintAtk).toBe(2);
    expect(e.cash).toBe(10);
  });
  it('never during a match, and not past the top level', () => {
    const p = new Progression(mem());
    p.inCompetition = true;
    expect(p.buyWith('tileHp', () => true)).toBe(false);
    p.inCompetition = false;
    for (let i = 0; i < 20; i++) p.buyWith('tileHp', () => true);
    expect(p.state.levels.tileHp).toBe(CONFIG.upgrades.tileHp.max);
    expect(p.nextCost('tileHp')).toBeNull();
  });
  it('unit slots with dollars too', () => {
    const p = new Progression(mem());
    expect(p.buySlotWith(() => true)).toBe(true);
    expect(p.state.unitSlots).toBe(CONFIG.unitSlots.start + 1);
  });
  it('a League match pays ⬢ once, by Test Battle\'s rule', () => {
    const p = new Progression(mem());
    const coins = rewardFor('win', 70);
    expect(p.awardCoins('league-m1', coins)).toBe(coins);
    expect(p.awardCoins('league-m1', coins)).toBe(0);
    expect(p.state.coins).toBe(coins);
    expect(rewardFor('loss', 30)).toBe(130);
  });
});
