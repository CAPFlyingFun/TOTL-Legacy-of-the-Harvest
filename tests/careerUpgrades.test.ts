// v0.3.125 a career's battle upgrades bought between League matches (progression.ts); v0.3.126 (Trello 03.11) paid from the
// career's wallet in one currency each: ATK / HP in ⬢ Shards, unit slots in 🎟 Tokens.
import { describe, it, expect } from 'vitest';
import { Progression } from '../src/progression/progression';
import { CONFIG } from '../src/sim/config';
import { newEconomy, transact } from '../src/career/economy';

const mem = () => { let v: string | null = null; return { get: () => v, set: (x: string) => { v = x; } }; };

describe('career upgrades from the career wallet', () => {
  it('a level costs its Shards price (300 … 2,900) from the wallet, and nothing on failure', () => {
    const p = new Progression(mem()), e = newEconomy('c', 0);
    expect(CONFIG.upgrades.paintAtk.costs).toEqual([300, 450, 650, 900, 1200, 1550, 1950, 2400, 2900]);
    e.shards = 760;
    const pay = (c: number) => transact(e, [{ currency: 'shards', amount: -c }], 'upgrade', { at: 0 }) !== null;
    expect(p.buyWith('paintAtk', pay)).toBe(true);
    expect(p.buyWith('paintAtk', pay)).toBe(true);
    expect(p.state.levels.paintAtk).toBe(3);
    expect(e.shards).toBe(10);
    expect(p.buyWith('paintAtk', pay)).toBe(false);
    expect(p.state.levels.paintAtk).toBe(3);
    expect(e.shards).toBe(10);
    expect(e.cash).toBe(1000);   // (never Cash)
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
  it('unit slots cost Tokens: 1,200 / 2,000 / 5,000', () => {
    const p = new Progression(mem()), e = newEconomy('c', 0);
    e.tokens = 8199;
    const pay = (c: number) => transact(e, [{ currency: 'tokens', amount: -c }], 'upgrade', { at: 0 }) !== null;
    expect(CONFIG.unitSlots.costs).toEqual([1200, 2000, 5000]);
    expect(p.buySlotWith(pay)).toBe(true);
    expect(p.buySlotWith(pay)).toBe(true);
    expect(p.buySlotWith(pay)).toBe(false);   // (4,999 left)
    expect(p.state.unitSlots).toBe(CONFIG.unitSlots.start + 2);
    expect(e.tokens).toBe(4999);
    e.tokens += 1;
    expect(p.buySlotWith(pay)).toBe(true);
    expect(e.tokens).toBe(0);
    expect(p.buySlotWith(pay)).toBe(false);   // (all owned)
  });
});
