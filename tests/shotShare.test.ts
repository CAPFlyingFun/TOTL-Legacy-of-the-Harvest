import { describe, it, expect } from 'vitest';
import { Match } from '../src/sim/match';
import { TEAM, WEAPONS } from '../src/sim/config';
import { cellCenter } from '../src/sim/combat';
import { ShotShare, wantUnits, unitLimit, SHARE_WINDOW } from '../src/sim/shotShare';
import type { Equip } from '../src/sim/equipment';

/** v0.3.43 roles: % of shots an automatic shooter spends on enemy units (the rest paint). */
const run = (m: Match, sec: number) => { for (let i = 0; i < Math.round(sec * 30); i++) m.update(1 / 30); };
const ROW = 64;

/** Count every shot a unit fires: at a unit or at a tile. */
function tally(e: Equip) {
  const t = { units: 0, tiles: 0 };
  const rec = e.share.record.bind(e.share);
  e.share.record = (u: boolean) => { if (u) t.units++; else t.tiles++; rec(u); };
  return t;
}

/** An Orange Rapid Turret facing a tough, quiet Lettuce turret, with Lettuce ground all around. */
function duel(mode?: 'paint' | 'equipment' | 'balanced') {
  const m = new Match({ bot: false, seed: 7 });
  m.points[TEAM.ORANGE] = 20; m.points[TEAM.LETTUCE] = 20;
  m.autoDeploy[TEAM.ORANGE] = false; m.autoDeploy[TEAM.LETTUCE] = false;
  for (let r = ROW - 2; r <= ROW + 2; r++) for (let c = 24; c <= 27; c++) m.grid.setCell(c, r, TEAM.ORANGE, 1);
  const me = m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 24, ROW)!;
  for (let r = ROW - 1; r <= ROW + 1; r++) for (let c = 31; c <= 33; c++) m.grid.setCell(c, r, TEAM.LETTUCE, 1);
  const foe = m.equipment.place(TEAM.LETTUCE, 'rapidGunTurret', 31, ROW)!;
  expect(me).toBeTruthy(); expect(foe).toBeTruthy();
  foe.hp = foe.maxHp = 1e9;                                   // it never breaks
  foe.weapon!.ammo = 0; foe.weapon!.reloadLeft = 1e9;          // and never shoots back
  if (mode) me.mode = mode;
  return { m, me, foe };
}

describe('shot share rules (v0.3.43)', () => {
  it('Paint = 0 %, Hunt = 100 %, Auto = the unit type\'s role', () => {
    expect(unitLimit('paint', 30)).toBe(0);
    expect(unitLimit('equipment', 30)).toBe(1);
    expect(unitLimit('balanced', 30)).toBeCloseTo(0.3);
    expect(unitLimit('balanced', 10)).toBeCloseTo(0.1);
  });

  it('a Hybrid may go for a unit only while it is under its share of the last 20 shots', () => {
    const s = new ShotShare();
    expect(wantUnits('balanced', 30, s)).toBe(true);           // nothing fired yet
    for (let i = 0; i < 6; i++) s.record(true);
    for (let i = 0; i < 14; i++) s.record(false);              // 6 / 20 = 30 %: at the limit
    expect(wantUnits('balanced', 30, s)).toBe(false);
    s.record(false);                                            // 5 / 20 = 25 % (oldest unit shot dropped)
    expect(s.shots).toBe(SHARE_WINDOW);
    expect(wantUnits('balanced', 30, s)).toBe(true);
    expect(wantUnits('paint', 30, s)).toBe(false);
    expect(wantUnits('equipment', 30, s)).toBe(true);
  });

  it('starting roles: players and Rapid Turret 30 %, Cannon 10 %, Minions Painter, Buzz Saw Hunter, supports 0', () => {
    expect(WEAPONS.rapidGun.unitShare).toBe(30);
    expect(WEAPONS.rapidGunTurret.unitShare).toBe(30);
    expect(WEAPONS.cannon.unitShare).toBe(10);
    expect(WEAPONS.minions.unitShare).toBe(0);
    expect(WEAPONS.buzzSaw.unitShare).toBe(100);
    expect(WEAPONS.shieldWall.unitShare).toBe(0);
  });
});

describe('units keep their role in a real fight (v0.3.43)', () => {
  it('Auto (Hybrid 30 %): about 70 % of its shots paint tiles, 30 % hit the enemy unit', () => {
    const { m, me } = duel();
    const t = tally(me);
    run(m, 45);                 // (after ~55 s it has painted everything in range and only the unit is left)
    const total = t.units + t.tiles;
    expect(total).toBeGreaterThan(80);
    expect(t.units).toBeGreaterThan(0);                         // it does fight back
    expect(t.units / total).toBeGreaterThan(0.18);
    expect(t.units / total).toBeLessThan(0.36);                 // but mostly paints
  });

  it('Paint (Painter): never shoots the enemy unit on purpose', () => {
    const { m, me } = duel('paint');
    const t = tally(me);
    run(m, 30);
    expect(t.tiles).toBeGreaterThan(40);
    expect(t.units).toBe(0);
  });

  it('Hunt (Hunter): goes after the enemy unit while one is in reach', () => {
    const { m, me } = duel('equipment');
    const t = tally(me);
    run(m, 30);
    expect(t.units / (t.units + t.tiles)).toBeGreaterThan(0.9);
  });

  it('a Hunter with no enemy unit in reach paints instead of standing idle', () => {
    const { m, me, foe } = duel('equipment');
    m.equipment.retire(foe.uid);
    const t = tally(me);
    run(m, 20);
    expect(t.tiles).toBeGreaterThan(20);
  });
});

describe('players the AI aims for keep the 70 / 30 too (v0.3.43)', () => {
  it('Semi-Auto player near an enemy turret: mostly paints, still hits the turret', () => {
    const { m, me } = duel();
    me.weapon!.ammo = 0; me.weapon!.reloadLeft = 1e9;           // only the player shoots in this test
    m.player.control = 'semi';
    const p = cellCenter(25, ROW + 4); m.commander.x = m.player.mover.x = p.x; m.commander.y = m.player.mover.y = p.y;
    const s = (m.player as unknown as { ai: { share: ShotShare } }).ai.share;
    let units = 0, tiles = 0;
    const rec = s.record.bind(s);
    s.record = (u: boolean) => { if (u) units++; else tiles++; rec(u); };
    run(m, 60);
    expect(units + tiles).toBeGreaterThan(80);
    expect(units).toBeGreaterThan(0);
    expect(units / (units + tiles)).toBeLessThan(0.36);
  });
});
