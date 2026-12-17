import { describe, it, expect } from 'vitest';
import { Match } from '../src/sim/match';
import { CONFIG, TEAM, WEAPON_DEFAULTS, equipmentIn } from '../src/sim/config';
import { Progression, rewardFor, effectiveAtk, isEquippableHandheld, type Storage } from '../src/progression/progression';
import { cellCenter } from '../src/sim/combat';

const mem = (): Storage & { v: string | null } => { const s = { v: null as string | null, get: () => s.v, set: (x: string) => { s.v = x; } }; return s; };
const run = (m: Match, sec: number) => { for (let i = 0; i < Math.round(sec * 30); i++) m.update(1 / 30); };

describe('equipment database (v0.3.26)', () => {
  it('three categories with the planned items', () => {
    expect(equipmentIn('handheld')).toEqual(['rapidGun', 'rifle', 'scatterGun', 'miniGun', 'paintLauncher']);
    expect(equipmentIn('movable')).toEqual(['scout', 'buzzSaw', 'minions', 'potatoTank', 'supplyDrone', 'repairRobot']);
    expect(equipmentIn('fixed')).toEqual(['rapidGunTurret', 'cannon', 'shieldWall', 'reloadTable', 'paintReversalShield', 'supplyStation']);
  });
  it('only the handheld Rapid Gun is equippable now; support gear never attacks', () => {
    expect(isEquippableHandheld('rapidGun')).toBe(true);
    for (const id of ['rifle', 'miniGun', 'rapidGunTurret', 'scout']) expect(isEquippableHandheld(id)).toBe(false);
    for (const id of ['supplyDrone', 'repairRobot', 'shieldWall', 'paintReversalShield', 'supplyStation', 'scout'])
      expect(WEAPON_DEFAULTS[id].attacks).toBe(false);
    expect(effectiveAtk('supplyDrone', 10)).toBe(0);
    expect(WEAPON_DEFAULTS.rapidGunTurret.short).toBe('Rapid Turret');
  });
});

describe('competition rewards (v0.3.26)', () => {
  it('winner 100%; loser 10% + 10% of territory (65/35 of 1,000 → 1,000 and 135)', () => {
    expect(rewardFor('win', 65, 1000)).toBe(1000);
    expect(rewardFor('loss', 35, 1000)).toBe(135);
    expect(rewardFor('draw', 50, 1000)).toBe(150);
  });
  it('paid once per completed competition, never for an early end', () => {
    const p = new Progression(mem());
    // (v0.3.126 Trello 03.11: 1,000 ⬢ Shards win or lose, 10 🎟 Tokens per territory point of the side played)
    expect(p.award('a', { reason: 'time', winner: 'orange', orange: 65 })).toEqual({ shards: 1000, tokens: 650 });
    expect(p.award('a', { reason: 'time', winner: 'orange', orange: 65 })).toEqual({ shards: 0, tokens: 0 });   // same match again
    expect(p.award('b', { reason: 'surrender', winner: 'lettuce', orange: 40 })).toEqual({ shards: 0, tokens: 0 });
    expect(p.award('c', { reason: 'time', winner: 'lettuce', orange: 35 })).toEqual({ shards: 1000, tokens: 350 });
    // (played as Lettuce: its own territory, either outcome)
    expect(p.award('d', { reason: 'time', winner: 'lettuce', orange: 35, lettuce: 65 }, 'lettuce')).toEqual({ shards: 1000, tokens: 650 });
    expect(p.award('e', { reason: 'overtime', winner: 'orange', orange: 57.4, lettuce: 42.6 }, 'lettuce')).toEqual({ shards: 1000, tokens: 426 });
    expect(p.state.coins).toBe(4000);
    expect(p.state.tokens).toBe(650 + 350 + 650 + 426);
  });
});

describe('permanent upgrades (v0.3.26)', () => {
  it('start at level 1, buy between competitions, max 10, saved locally', () => {
    const store = mem(), p = new Progression(store);
    expect(p.state.levels).toEqual({ paintAtk: 1, tileHp: 1 });
    expect(p.buy('paintAtk')).toBe(false);                  // no coins
    p.devAddCoins(100000);
    expect(p.buy('paintAtk')).toBe(true);
    expect(p.state.levels.paintAtk).toBe(2);
    expect(p.state.coins).toBe(100000 - CONFIG.upgrades.paintAtk.costs[0]);
    for (let i = 0; i < 20; i++) p.buy('paintAtk');
    expect(p.state.levels.paintAtk).toBe(10);
    expect(p.nextCost('paintAtk')).toBeNull();
    expect(new Progression(store).state.levels.paintAtk).toBe(10);   // reloaded from storage
  });
  it('nothing can be bought while a competition is running', () => {
    const p = new Progression(mem()); p.devAddCoins(5000);
    p.inCompetition = true;
    expect(p.blocker('tileHp')).toBe('Locked during a competition');
    expect(p.buy('tileHp')).toBe(false);
    p.inCompetition = false;
    expect(p.buy('tileHp')).toBe(true);
  });
  it('effective paint ATK = weapon base ATK + global level − 1', () => {
    expect(effectiveAtk('rapidGun', 1)).toBe(0.5);   // (v0.3.132 the Rapid Gun's base ATK 0.5)
    expect(effectiveAtk('rapidGun', 4)).toBe(3.5);
    expect(effectiveAtk('cannon', 4)).toBe(6);
  });
});

describe('locked loadouts in a match (v0.3.26)', () => {
  it('the loadout is locked when the competition begins: later purchases do not change it', () => {
    const p = new Progression(mem()); p.devAddCoins(100000);
    const m = new Match({ bot: false, loadouts: { [TEAM.ORANGE]: p.lockLoadout() } });
    p.inCompetition = false; p.buy('paintAtk'); p.buy('tileHp');
    expect(m.loadouts[TEAM.ORANGE].paintAtkLevel).toBe(1);
    expect(m.stats[TEAM.ORANGE]).toEqual({ atk: 1, tileHp: 1 });
    expect(Object.isFrozen(m.loadouts[TEAM.ORANGE])).toBe(true);
  });
  it('Tile HP level: every friendly tile starts with it, and captured tiles get it too', () => {
    const m = new Match({ bot: false, loadouts: { [TEAM.ORANGE]: { paintAtkLevel: 1, tileHpLevel: 3, handheld: 'rapidGun', baseIncome: 1 } } });
    const g = m.grid;
    for (let i = 0; i < g.size; i++) if (g.owner[i] === TEAM.ORANGE) expect(g.hpAt(i)).toBe(3);
    for (let i = 0; i < g.size; i++) if (g.owner[i] === TEAM.LETTUCE) { expect(g.hpAt(i)).toBe(1); break; }
    const p = cellCenter(25, 64); m.commander.x = p.x; m.commander.y = p.y;
    m.fire(1, 0); run(m, 1);
    expect(g.ownerAt(30, 64)).toBe(TEAM.ORANGE);
    expect(g.hpAt(g.index(30, 64))).toBe(3);
  });
  it('Paint ATK level: a level-3 Rapid Gun flips 3 enemy tiles in a row (ATK 3 vs HP 1)', () => {
    const m = new Match({ bot: false, loadouts: { [TEAM.ORANGE]: { paintAtkLevel: 3, tileHpLevel: 1, handheld: 'rapidGun', baseIncome: 1 } } });
    const p = cellCenter(25, 64); m.commander.x = p.x; m.commander.y = p.y;
    m.fire(1, 0); run(m, 1);
    for (const c of [30, 31, 32]) expect(m.grid.ownerAt(c, 64)).toBe(TEAM.ORANGE);
    expect(m.grid.ownerAt(33, 64)).toBe(TEAM.LETTUCE);
  });
  it('the AI opponent follows the same rules with its own locked stats', () => {
    const m = new Match({ mode: 'auto', seed: 3, loadouts: { [TEAM.LETTUCE]: { paintAtkLevel: 2, tileHpLevel: 2, handheld: 'rapidGun', baseIncome: 1 } } });
    expect(m.stats[TEAM.LETTUCE]).toEqual({ atk: 2, tileHp: 2 });
    expect(m.bot!.weapon.stats).toBe(m.player.weapon.stats);   // same Rapid Gun
    run(m, 30);
    expect(m.stats[TEAM.LETTUCE]).toEqual({ atk: 2, tileHp: 2 });   // nothing changes mid-match
    expect(m.stats[TEAM.ORANGE]).toEqual({ atk: 1, tileHp: 1 });
  });
  it('an opponent with Tile HP 2 wins against level-1 stats (upgrades matter)', () => {
    const m = new Match({ mode: 'auto', seed: 5, loadouts: { [TEAM.LETTUCE]: { paintAtkLevel: 1, tileHpLevel: 2, handheld: 'rapidGun', baseIncome: 1 } } });
    while (m.phase === 'running') m.update(1 / 30);
    expect(m.result!.winner).toBe('lettuce');
  });
});

describe('battle points (v0.3.26)', () => {
  it('start at 5, earn 1/s, cap at 20, reset every match', () => {
    const m = new Match({ bot: false });
    expect(m.points[TEAM.ORANGE]).toBe(5);
    run(m, 4);
    expect(m.points[TEAM.ORANGE]).toBeCloseTo(9, 1);
    run(m, 30);
    expect(m.points[TEAM.ORANGE]).toBe(20);
    expect(new Match({ bot: false }).points[TEAM.ORANGE]).toBe(5);
  });
  it('+0.1/s for every FULL 10 points above 50%', () => {
    const m = new Match({ bot: false });
    const set = (pct: number) => {
      const g = m.grid, want = Math.round(pct / 100 * (g.counts[1] + g.counts[2]));
      let have = g.counts[1];
      for (let i = 0; i < g.size && have < want; i++) if (!m.locked[i] && g.owner[i] === TEAM.LETTUCE) { g.setTile(i, TEAM.ORANGE, 1); have++; }
    };
    expect(m.pointIncome(TEAM.ORANGE)).toBeCloseTo(1, 5);
    set(59.5); expect(m.pointIncome(TEAM.ORANGE)).toBeCloseTo(1, 5);
    set(60.2); expect(m.pointIncome(TEAM.ORANGE)).toBeCloseTo(1.1, 5);
    set(75); expect(m.pointIncome(TEAM.ORANGE)).toBeCloseTo(1.2, 5);
    expect(m.pointIncome(TEAM.LETTUCE)).toBeCloseTo(1, 5);   // below 50%: base income only
  });
});
