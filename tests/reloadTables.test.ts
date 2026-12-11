/* v0.3.75 reload tables: a character's gun is refilled only at one of its own team's tables. */
import { describe, it, expect } from 'vitest';
import { Match } from '../src/sim/match';
import { CONFIG, TEAM, WEAPONS } from '../src/sim/config';
import { TABLES, ROUTINE_TOTAL, fixedTables, routineStep } from '../src/sim/reloadTables';

const T = CONFIG.grid.tile, g = CONFIG.grid;
const run = (m: Match, s: number) => { for (let i = 0; i < s * 30; i++) m.update(1 / 30); };
const inRoom = (x: number, y: number) => x > g.originX && x < g.originX + g.cols * T && y > g.originY && y < g.originY + g.rows * T;

describe('where the tables are', () => {
  it('three for each team (base + both side walls), all inside the room, none on a base or another table', () => {
    const list = fixedTables(), m = new Match({ bot: false });
    expect(list.filter(t => t.team === TEAM.ORANGE)).toHaveLength(3);
    expect(list.filter(t => t.team === TEAM.LETTUCE)).toHaveLength(3);
    for (const t of list) {
      expect(inRoom(t.x, t.y)).toBe(true);
      expect(inRoom(t.spot.x, t.spot.y)).toBe(true);
      for (let r = t.row; r < t.row + t.h; r++) for (let c = t.col; c < t.col + t.w; c++) expect(m.locked[m.grid.index(c, r)]).toBe(0);
    }
    for (const a of list) for (const b of list) if (a !== b) expect(a.col + a.w <= b.col || b.col + b.w <= a.col || a.row + a.h <= b.row || b.row + b.h <= a.row).toBe(true);
  });
  it('Team Lettuce\'s are Team Orange\'s turned round the middle (fair)', () => {
    const list = fixedTables(), cx = g.originX + g.cols * T / 2, cy = g.originY + g.rows * T / 2;
    for (const o of list.filter(t => t.team === TEAM.ORANGE)) {
      expect(list.some(l => l.team === TEAM.LETTUCE && Math.abs(l.x - (2 * cx - o.x)) < 0.01 && Math.abs(l.y - (2 * cy - o.y)) < 0.01)).toBe(true);
    }
  });
  it('the routine: drain then fill, about 3.5 s', () => {
    expect(ROUTINE_TOTAL).toBeCloseTo(3.5, 5);
    expect(routineStep(0.2).step).toBe('place');
    expect(routineStep(1).step).toBe('drain');
    expect(routineStep(2.5).step).toBe('fill');
    expect(routineStep(9).step).toBe('done');
  });
});

describe('going to reload', () => {
  it('Auto with an empty gun walks to its nearest own table, refills there, and is full again', () => {
    const m = new Match({ mode: 'auto', bot: false, seed: 5 });
    const c = m.player;
    run(m, 1);
    c.weapon.ammo = 0;
    let used = false, t = 0;
    while (t < 40 && c.weapon.ammo === 0) { m.update(1 / 30); t += 1 / 30; if (c.table.phase === 'using') used = true; }
    expect(used).toBe(true);
    expect(c.weapon.ammo).toBe(WEAPONS.rapidGun.magazine);
    expect(t).toBeLessThan(30);   // walked there and refilled
  });

  it('standing at a table with the gun under half starts the routine; a fuller gun walks on by', () => {
    const m = new Match({ bot: false }), c = m.player, t = m.tablesFor(TEAM.ORANGE)[0];
    c.entity.x = c.mover.x = t.spot.x; c.entity.y = c.mover.y = t.spot.y;
    c.weapon.ammo = 80; m.update(1 / 30);
    expect(c.table.phase).toBe('none');
    c.weapon.ammo = 20; m.update(1 / 30);
    expect(c.table.phase).toBe('using');
    expect(c.fire(0, -1)).toBe(false);                 // no shooting at the table
    run(m, ROUTINE_TOTAL + 0.2);
    expect(c.table.phase).toBe('none');
    expect(c.weapon.ammo).toBe(WEAPONS.rapidGun.magazine);
  });

  it('only your own team\'s tables work for you', () => {
    const m = new Match({ bot: false }), c = m.player, t = m.tablesFor(TEAM.LETTUCE)[0];
    c.entity.x = c.mover.x = t.spot.x; c.entity.y = c.mover.y = t.spot.y;
    c.weapon.ammo = 0; run(m, 1);
    expect(c.table.phase).not.toBe('using');
    expect(c.weapon.ammo).toBe(0);
  });

  it('nobody walks through a table', () => {
    const m = new Match({ bot: false }), c = m.player, t = m.tables.find(x => x.team === TEAM.ORANGE && x.w > x.h)!;
    const l = g.originX + t.col * T, top = g.originY + t.row * T;
    c.entity.x = c.mover.x = l - 30; c.entity.y = c.mover.y = t.y;   // to its left, walking right into it
    let inside = false;
    m.moveX = 1;
    for (let i = 0; i < 60; i++) { m.update(1 / 30); if (c.entity.x > l + 1 && c.entity.x < l + t.w * T - 1 && c.entity.y > top + 1 && c.entity.y < top + t.h * T - 1) inside = true; }
    expect(inside).toBe(false);
  });

  it('the player\'s marker shows the nearest table once the gun is down to a fifth', () => {
    const m = new Match({ bot: false }), c = m.player;
    c.weapon.ammo = 50; m.update(1 / 30);
    expect(c.table.hint).toBeNull();
    c.weapon.ammo = 15; m.update(1 / 30);
    expect(c.table.hint?.team).toBe(TEAM.ORANGE);
  });
});

describe('the Reload Table card', () => {
  function placed() {
    const m = new Match({ bot: false, seed: 4 });
    m.autoDeploy[TEAM.ORANGE] = false; m.autoDeploy[TEAM.LETTUCE] = false;
    for (let r = 70; r <= 76; r++) for (let c = 24; c <= 32; c++) m.grid.setCell(c, r, TEAM.ORANGE, 1);
    m.points[TEAM.ORANGE] = 20;
    const e = m.equipment.place(TEAM.ORANGE, 'reloadTable', 27, 72)!;
    return { m, e };
  }
  it('costs 2 energy and 1 slot, and becomes one of your tables', () => {
    const { m, e } = placed();
    expect(e).toBeTruthy();
    expect(m.points[TEAM.ORANGE]).toBe(18);
    expect(m.defs.reloadTable.slots).toBe(1);
    expect(m.tablesFor(TEAM.ORANGE).some(t => t.id === e.uid)).toBe(true);
    expect(m.tablesFor(TEAM.LETTUCE).some(t => t.id === e.uid)).toBe(false);
  });
  it('can be shot down (120 HP), and then it is gone from your tables — mid-reload, she stops', () => {
    const { m, e } = placed(), c = m.player, t = m.tablesFor(TEAM.ORANGE).find(x => x.id === e.uid)!;
    expect(e.maxHp).toBe(120);
    c.entity.x = c.mover.x = t.spot.x; c.entity.y = c.mover.y = t.spot.y;
    c.weapon.ammo = 0; m.update(1 / 30);
    expect(c.table.phase).toBe('using');
    m.equipment.damage(e.uid, 999, 0);
    run(m, 0.2);
    expect(m.tablesFor(TEAM.ORANGE).some(x => x.id === e.uid)).toBe(false);
    expect(c.table.phase).not.toBe('using');
    expect(c.weapon.ammo).toBe(0);
  });
  it('can\'t be placed on a fixed table', () => {
    const m = new Match({ bot: false });
    m.points[TEAM.ORANGE] = 20;
    const t = m.tables.find(x => x.team === TEAM.ORANGE)!;
    for (let r = t.row - 2; r <= t.row + 3; r++) for (let c = t.col - 2; c <= t.col + 4; c++) if (m.grid.inBounds(c, r)) m.grid.setCell(c, r, TEAM.ORANGE, 1);
    expect(m.equipment.placeError(TEAM.ORANGE, 'reloadTable', t.col, t.row)).toMatch(/table|equipment|base/i);
  });
  void TABLES;
});

describe('a match saved before the reload tables (v0.3.74 and older)', () => {
  it('resumes: its tables, its characters\' table state and table refills are given back on load', async () => {
    const { snapshot, restore } = await import('../src/sim/snapshot');
    const m = new Match({ mode: 'auto', bot: true, seed: 9 });
    run(m, 5);
    // make it look like an old save: none of the v0.3.75 fields
    const old = m as unknown as Record<string, unknown>;
    delete old.tables;
    delete (old.defs as Record<string, unknown>).reloadTable;
    for (const c of m.commanders) { const o = c as unknown as Record<string, unknown>; delete o.table; delete o.route; delete o.routeAge; delete o.routeFor; delete o.routeStall; delete o.routeBest; c.weapon.needsTable = false; }
    const back = restore<Match>(snapshot(m));
    expect(back.tables).toHaveLength(6);
    expect(back.defs.reloadTable).toBeTruthy();
    for (const c of back.commanders) { expect(c.table.phase).toBe('none'); expect(c.weapon.needsTable).toBe(true); }
    back.commanders[0].weapon.ammo = 0;
    let used = false;
    for (let i = 0; i < 30 * 30 && !used; i++) { back.update(1 / 30); if (back.commanders[0].table.phase === 'using') used = true; }
    expect(used).toBe(true);   // it plays on, and goes to a table
  });
});
