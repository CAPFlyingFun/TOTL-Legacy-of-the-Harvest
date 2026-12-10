import { describe, it, expect } from 'vitest';
import { Match } from '../src/sim/match';
import { CONFIG, TEAM, WEAPONS } from '../src/sim/config';
import { cellCenter } from '../src/sim/combat';

const run = (m: Match, sec: number) => { for (let i = 0; i < Math.round(sec * 30); i++) m.update(1 / 30); };
/** Orange's half is columns 0–29, Lettuce 30–59 (rows 0–127). */
const fresh = () => { const m = new Match({ bot: false }); m.points[TEAM.ORANGE] = 20; return m; };

describe('placing fixed equipment (Phase 4A)', () => {
  it('Rapid Turret and Shield Wall stats', () => {
    const t = WEAPONS.rapidGunTurret, s = WEAPONS.shieldWall;
    expect([t.cost, t.hp, t.atk, t.damage, t.fireInterval, t.magazine, t.reloadTime, t.range, t.splash, t.slots]).toEqual([3, 80, 1, 2, 0.25, 20, 3, 12, 0, 1]);
    expect([s.cost, s.hp, s.footW, s.footH, s.attacks, s.slots]).toEqual([3, 250, 3, 1, false, 1]);
    expect(WEAPONS.cannon.slots).toBe(2);
    expect(CONFIG.equipment.capacity).toBe(10);
  });

  it('must fit entirely on your own territory, inside the arena, off bases, without overlaps', () => {
    const m = fresh(), eq = m.equipment;
    expect(eq.placeError(TEAM.ORANGE, 'rapidGunTurret', 20, 60)).toBeNull();
    expect(eq.placeError(TEAM.ORANGE, 'rapidGunTurret', 29, 60)).toBe('Must be on your own territory');   // half over the line
    expect(eq.placeError(TEAM.ORANGE, 'rapidGunTurret', -1, 60)).toBe('Outside the arena');
    const b = CONFIG.bases[0];
    expect(eq.placeError(TEAM.ORANGE, 'rapidGunTurret', b.col + 1, b.row + 1)).toBe('Too close to a base');
    expect(eq.place(TEAM.ORANGE, 'rapidGunTurret', 20, 60)).not.toBeNull();
    expect(eq.placeError(TEAM.ORANGE, 'shieldWall', 19, 61)).toBe('Overlaps other equipment');
  });

  it('cannot be placed on top of a character (either team)', () => {
    const m = new Match({ mode: 'auto', seed: 1 }); m.points[TEAM.ORANGE] = 20; m.points[TEAM.LETTUCE] = 20;
    const T = CONFIG.grid.tile, g = CONFIG.grid, me = m.commander;
    // (v0.3.44 characters start inside their base: step out in front of it first)
    for (const c of [m.player, m.bot!]) {
      const b = m.baseOf(c.entity.team), dir = b.y > g.originY + g.rows * T / 2 ? -1 : 1;
      c.entity.y = c.mover.y = b.y + dir * (b.h! / 2 + CONFIG.commander.rowsAboveBase) * T;
    }
    const col = Math.floor((me.x - g.originX) / T), row = Math.floor((me.y - g.originY) / T);
    expect(m.equipment.placeError(TEAM.ORANGE, 'rapidGunTurret', col - 1, row - 1)).toBe('A character is standing there');
    expect(m.equipment.placeError(TEAM.ORANGE, 'shieldWall', col - 1, row)).toBe('A character is standing there');
    expect(m.equipment.placeError(TEAM.ORANGE, 'rapidGunTurret', col - 1, row - 6)).toBeNull();   // a few tiles away is fine
    const bot = m.bot!.entity, bc = Math.floor((bot.x - g.originX) / T), br = Math.floor((bot.y - g.originY) / T);
    expect(m.equipment.placeError(TEAM.LETTUCE, 'rapidGunTurret', bc - 1, br - 1)).toBe('A character is standing there');
  });

  it('battle points are taken only when placement succeeds', () => {
    const m = fresh(), eq = m.equipment;
    expect(eq.place(TEAM.ORANGE, 'rapidGunTurret', 40, 60)).toBeNull();       // enemy ground
    expect(m.points[TEAM.ORANGE]).toBe(20);
    expect(eq.place(TEAM.ORANGE, 'rapidGunTurret', 20, 60)).not.toBeNull();
    expect(m.points[TEAM.ORANGE]).toBe(17);
    m.points[TEAM.ORANGE] = 2;
    expect(eq.placeError(TEAM.ORANGE, 'shieldWall', 10, 30)).toBe('Not enough energy (needs ϟ3)');
    expect(eq.place(TEAM.ORANGE, 'shieldWall', 10, 30)).toBeNull();
    expect(m.points[TEAM.ORANGE]).toBe(2);
  });

  it('a Shield Wall rotates from 3 x 1 to 1 x 3', () => {
    const m = fresh();
    const a = m.equipment.place(TEAM.ORANGE, 'shieldWall', 10, 40, 0)!, b = m.equipment.place(TEAM.ORANGE, 'shieldWall', 10, 50, 1)!;
    expect([a.w, a.h, b.w, b.h]).toEqual([3, 1, 1, 3]);
  });

  it('capacity: 10 slots; retiring frees them', () => {
    const m = fresh(), eq = m.equipment;
    m.points[TEAM.ORANGE] = 1000; (m as unknown as { pointCap: number }).pointCap = 1000;
    let n = 0;
    for (let r = 4; r < 120 && n < 12; r += 6) if (eq.place(TEAM.ORANGE, 'rapidGunTurret', 4, r)) n++;
    expect(n).toBe(10);
    expect(eq.slotsUsed(TEAM.ORANGE)).toBe(10);
    expect(eq.placeError(TEAM.ORANGE, 'shieldWall', 20, 20)).toMatch(/^Not enough slots/);
    eq.retire(eq.list[0].uid);
    expect(eq.slotsUsed(TEAM.ORANGE)).toBe(9);
    expect(eq.placeError(TEAM.ORANGE, 'shieldWall', 20, 20)).toBeNull();
    expect(m.snapshot()).toMatchObject({ slots: 9, slotCap: 10 });
  });
});

describe('Rapid Turret and Shield Wall at work', () => {
  it('the turret paints enemy tiles within 12 tiles by itself, one tile per hit', () => {
    const m = fresh();
    const t = m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 24, 60)!;   // front at column 30
    const before = m.grid.counts[TEAM.ORANGE];
    run(m, 3);
    expect(m.grid.counts[TEAM.ORANGE]).toBeGreaterThan(before + 8);
    // nothing painted beyond its range
    const T = CONFIG.grid.tile;
    for (let i = 0; i < m.grid.size; i++) {
      if (m.grid.owner[i] !== TEAM.ORANGE || (i % m.grid.cols) < 30) continue;
      const p = m.tileCenter(i);
      expect(Math.hypot(p.x - t.x, p.y - t.y) / T).toBeLessThanOrEqual(12.8);
    }
  });

  it('Global Paint ATK applies to the turret\'s paint (ATK level 3 → 3 tiles per shot)', () => {
    const m = new Match({ bot: false, loadouts: { [TEAM.ORANGE]: { paintAtkLevel: 3, tileHpLevel: 1, handheld: 'rapidGun', baseIncome: 1 } } });
    m.points[TEAM.ORANGE] = 20;
    m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 24, 60);
    const before = m.grid.counts[TEAM.ORANGE];
    run(m, 0.1);   // one shot
    expect(m.grid.counts[TEAM.ORANGE] - before).toBe(3);
  });

  it('a shield wall blocks OPPOSING shots; friendly shots pass', () => {
    const m = fresh(), ROW = 64;
    // Lettuce wall across row 64 at columns 33–35, Orange commander shooting right along the row
    m.points[TEAM.LETTUCE] = 20;
    expect(m.equipment.place(TEAM.LETTUCE, 'shieldWall', 33, ROW - 1, 1)).not.toBeNull();   // 1 x 3 standing across the row
    m.stats[TEAM.ORANGE].atk = 10;
    const p = cellCenter(25, ROW); m.commander.x = p.x; m.commander.y = p.y;
    m.fire(1, 0); run(m, 1);
    expect(m.grid.ownerAt(30, ROW)).toBe(TEAM.ORANGE);
    expect(m.grid.ownerAt(32, ROW)).toBe(TEAM.ORANGE);
    expect(m.grid.ownerAt(33, ROW)).toBe(TEAM.LETTUCE);   // the wall's tile is protected
    expect(m.grid.ownerAt(34, ROW)).toBe(TEAM.LETTUCE);   // and everything behind it
    // the same wall doesn't stop a Lettuce shot
    expect(m.clearShot(cellCenter(36, ROW).x, cellCenter(36, ROW).y, m.grid.index(30, ROW), TEAM.LETTUCE)).toBe(true);
    expect(m.clearShot(p.x, p.y, m.grid.index(36, ROW), TEAM.ORANGE)).toBe(false);
  });

  it('equipment keeps working when the ground under it changes colour', () => {
    const m = fresh();
    const t = m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 24, 60)!;
    for (let r = 60; r < 62; r++) for (let c = 24; c < 26; c++) m.grid.setCell(c, r, TEAM.LETTUCE, 1);
    const before = t.weapon!.ammo;
    run(m, 1);
    expect(m.equipment.list).toContain(t);
    expect(t.weapon!.ammo).not.toBe(before);
  });
});

describe('bot equipment strategy', () => {
  it('buys and places valid equipment, never over capacity, never stacking turrets', () => {
    const m = new Match({ mode: 'auto', seed: 4 });
    let maxSlots = 0;
    for (let s = 0; s < 120; s++) { run(m, 1); maxSlots = Math.max(maxSlots, m.equipment.slotsUsed(TEAM.LETTUCE)); }
    const mine = m.equipment.list.filter(e => e.team === TEAM.LETTUCE);
    const turrets = mine.filter(e => e.kind === 'rapidGunTurret'), walls = mine.filter(e => e.kind === 'shieldWall');
    expect(turrets.length).toBeGreaterThanOrEqual(3);
    expect(walls.length).toBeLessThanOrEqual(turrets.length);
    expect(maxSlots).toBeLessThanOrEqual(CONFIG.equipment.capacity);
    const T = CONFIG.grid.tile;
    for (const a of turrets) for (const b of turrets) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y) / T).toBeGreaterThan(3);
    expect(m.equipment.list.filter(e => e.team === TEAM.ORANGE).length).toBe(0);   // the player's side deploys by hand
  });

  it('both teams follow identical rules: Orange\'s AI deploys the same way when switched on', () => {
    const m = new Match({ mode: 'auto', seed: 4 });
    m.autoDeploy[TEAM.ORANGE] = true;
    run(m, 60);
    expect(m.equipment.list.filter(e => e.team === TEAM.ORANGE).length).toBeGreaterThan(0);
  });
});

describe('51% rule and overtime (configurable)', () => {
  it('in overtime the first team to reach 51% wins', () => {
    const m = new Match({ duration: 1, bot: false });
    run(m, 1.2);
    expect(m.overtime).toBe(true);
    let n = 0;
    for (let i = 0; i < m.grid.size && n < 200; i++) if (!m.locked[i] && m.grid.owner[i] === TEAM.LETTUCE) { m.grid.setTile(i, TEAM.ORANGE, 1); n++; }
    run(m, 0.1);
    expect(m.result).toMatchObject({ reason: 'overtime', winner: 'orange' });
  });
  it('51% or more at the buzzer wins outright, no overtime', () => {
    const m = new Match({ duration: 1, bot: false });
    let n = 0;
    for (let i = 0; i < m.grid.size && n < 200; i++) if (!m.locked[i] && m.grid.owner[i] === TEAM.ORANGE) { m.grid.setTile(i, TEAM.LETTUCE, 1); n++; }
    run(m, 1.2);
    expect(m.result).toMatchObject({ reason: 'time', winner: 'lettuce' });
  });
});
