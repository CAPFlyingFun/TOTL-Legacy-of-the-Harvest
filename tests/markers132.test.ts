// v0.3.132 Joshua's five markers (2026-12-17): fixed-point paint, the Scatter Gun's 12 pellets, the Paint Launcher's
// 8 x 8 burst, wear in whole paint steps, the marker's own reload at a table, and Auto looking as far as its marker shoots.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { TEAM, WEAPON_DEFAULTS, WEAPONS, CONFIG, type TeamId } from '../src/sim/config';
import { TileGrid } from '../src/sim/grid';
import { advanceProjectile, cellCenter, paintArea, type Projectile } from '../src/sim/combat';
import { Match } from '../src/sim/match';
import { MARKER_RELOAD, ROUTINE_TOTAL, reloadSeconds, routineRate } from '../src/sim/reloadTables';
import { AI_REACH, aiReach } from '../src/sim/ai';
import { TUNING } from '../src/sim/tuning';
import { snapshot, restore } from '../src/sim/snapshot';

const T = CONFIG.grid.tile;
/** a small room: Orange's left half, Lettuce's right half, all at `hp` */
function room(hp = 1, cols = 40, rows = 40): { g: TileGrid; locked: Uint8Array } {
  const g = new TileGrid(cols, rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) g.setTile(g.index(c, r), c < cols / 2 ? TEAM.ORANGE : TEAM.LETTUCE, hp);
  return { g, locked: new Uint8Array(g.size) };
}
/** a shot from (col, row) toward +x */
function shot(col: number, row: number, atk: number, extra: Partial<Projectile> = {}): Projectile {
  const p = cellCenter(col, row);
  return { team: TEAM.ORANGE as TeamId, x: p.x, y: p.y, dx: 1, dy: 0, speed: 1, power: atk, atk, splash: 0, damage: atk, src: 0, traveled: 0, maxRange: 60 * T, lastCell: -1, alive: true, ...extra };
}
const STATS = { atk: 1, tileHp: 1 };

describe('v0.3.132 the five markers\' Level 1 stats (config.ts, one table)', () => {
  it('are Joshua\'s', () => {
    // (Joshua's original base stats, 2026-12-17: ATK, magazine, fire interval, reload, range, pellets, area, movement;
    //  movement is off in play: MARKER_MOBILITY)
    const row = (id: string) => { const w = WEAPON_DEFAULTS[id]; return [w.atk, w.magazine, w.fireInterval, w.reloadTime, w.range, w.pellets ?? 1, w.area ?? 0, w.moveMult ?? 1]; };
    expect(row('rapidGun')).toEqual([0.5, 200, 0.1, 5, 30, 1, 0, 1]);
    expect(row('rifle')).toEqual([3, 30, 3, 7, 80, 1, 0, 0.95]);
    expect(row('scatterGun')).toEqual([0.1, 10, 4, 5, 20, 12, 0, 1]);
    expect(row('miniGun')).toEqual([0.5, 125, 0.2, 5, 40, 1, 0, 0.85]);
    expect(row('paintLauncher')).toEqual([4, 2, 12, 7, 100, 1, 8, 0.9]);
    for (const id of ['rifle', 'scatterGun', 'miniGun', 'paintLauncher']) expect(WEAPON_DEFAULTS[id].status, id).toBe('future');   // (still locked)
  });
});

describe('v0.3.132 paint in fixed point (hundredths)', () => {
  it('a 0.5 hit on a fresh 1-HP tile leaves it at 0.5 HP, its colour kept; a second flips it', () => {
    const { g, locked } = room(1), i = g.index(20, 5);
    advanceProjectile(shot(18, 5, 0.5), 60 * T, g, locked, STATS);
    expect(g.owner[i]).toBe(TEAM.LETTUCE);
    expect(g.hpAt(i)).toBe(0.5);
    advanceProjectile(shot(18, 5, 0.5), 60 * T, g, locked, STATS);
    expect(g.owner[i]).toBe(TEAM.ORANGE);
    expect(g.hpAt(i)).toBe(1);
    expect(g.owner[g.index(21, 5)]).toBe(TEAM.LETTUCE);   // (nothing left over)
  });
  it('ten 0.1 hits take a 1-HP tile exactly (no rounding drift)', () => {
    const { g, locked } = room(1), i = g.index(20, 5);
    for (let k = 0; k < 9; k++) advanceProjectile(shot(18, 5, 0.1), 60 * T, g, locked, STATS);
    expect(g.owner[i]).toBe(TEAM.LETTUCE);
    expect(g.hpAt(i)).toBeCloseTo(0.1, 10);
    advanceProjectile(shot(18, 5, 0.1), 60 * T, g, locked, STATS);
    expect(g.owner[i]).toBe(TEAM.ORANGE);
  });
  it('excess power goes on down the line: 3 ATK takes three 1-HP tiles; on 2-HP tiles one, and cracks the next to 1', () => {
    let { g, locked } = room(1);
    advanceProjectile(shot(18, 5, 3), 60 * T, g, locked, STATS);
    expect([20, 21, 22, 23].map((c) => g.owner[g.index(c, 5)])).toEqual([TEAM.ORANGE, TEAM.ORANGE, TEAM.ORANGE, TEAM.LETTUCE]);
    ({ g, locked } = room(2));
    advanceProjectile(shot(18, 5, 3), 60 * T, g, locked, { atk: 1, tileHp: 2 });
    expect(g.owner[g.index(20, 5)]).toBe(TEAM.ORANGE);
    expect(g.owner[g.index(21, 5)]).toBe(TEAM.LETTUCE);
    expect(g.hpAt(g.index(21, 5))).toBe(1);
  });
  it('a match saved before v0.3.132 (whole-HP tiles) plays on with the same HP', () => {
    const m = new Match({ bot: false, seed: 3 });
    m.setTileHp(TEAM.LETTUCE, 3, true);
    const data = JSON.parse(snapshot(m));
    // (make it look like the old format: an `hp` byte array instead of hpC)
    const findGrid = (o: any): any => { if (!o || typeof o !== 'object') return null; if (o.$c === 'TileGrid') return o; for (const v of Object.values(o)) { const f = findGrid(v); if (f) return f; } return null; };
    const grid = findGrid(data.root);
    const hpC = grid.f.hpC; delete grid.f.hpC;
    const bytes = Uint8Array.from(atob(hpC.d), (ch) => ch.charCodeAt(0)), words = new Uint16Array(bytes.buffer);
    const old = new Uint8Array(words.length); for (let i = 0; i < words.length; i++) old[i] = words[i] / 100;
    grid.f.hp = { $i: hpC.$i, $t: 'Uint8Array', d: btoa(String.fromCharCode(...old)) };
    const back = restore<Match>(JSON.stringify(data));
    const i = back.grid.owner.findIndex((o) => o === TEAM.LETTUCE);
    expect(back.grid.hpAt(i)).toBe(3);
  });
});

describe('v0.3.132 the Scatter Gun: 12 pellets a round', () => {
  it('one round uses one ball and sends 12 pellets evenly across 30 degrees, each 0.1 ATK', () => {
    const m = new Match({ bot: false, seed: 1, personal: { 'orange-1': { handheld: 'scatterGun' } } } as never);
    const c = m.byId('orange-1')!, w = c.weapon.stats;
    const before = m.projectiles.length;
    m.spawnShot(TEAM.ORANGE, c.entity.x, c.entity.y, 0, -1, w, 0, 0, m.commanders.indexOf(c));
    const ps = m.projectiles.slice(before);
    expect(ps).toHaveLength(12);
    for (const p of ps) expect(p.atk).toBe(0.1);
    const angles = ps.map((p) => Math.atan2(p.dx, -p.dy) * 180 / Math.PI);
    expect(angles[0]).toBeCloseTo(-15, 5);
    expect(angles[11]).toBeCloseTo(15, 5);
    for (let k = 1; k < 12; k++) expect(angles[k] - angles[k - 1]).toBeCloseTo(30 / 11, 5);
    expect(c.handheldShots).toBe(1);   // (one round for its wear)
  });
  it('the pellets crack the first enemy tile on each of their lines (12 lines at the edge of the spread)', () => {
    const { g, locked } = room(1, 60, 60);
    const n = 12, spread = 30 * Math.PI / 180, hit = new Set<number>();
    for (let k = 0; k < n; k++) {
      const a = -spread / 2 + (spread * k) / (n - 1), p = shot(12, 30, 0.1, { dx: Math.cos(a), dy: Math.sin(a), maxRange: 20 * T });
      const imp = advanceProjectile(p, 20 * T, g, locked, STATS);
      if (imp) hit.add(g.index(imp.col, imp.row));
    }
    expect(hit.size).toBeGreaterThanOrEqual(8);   // (the far ones apart; neighbours may share a tile)
    let taken = 0;
    for (const i of hit) taken += 1 - g.hpAt(i);
    expect(taken).toBeCloseTo(1.2, 10);   // (12 x 0.1, every bit of it kept)
  });
});

describe('v0.3.132 the Paint Launcher: an 8 x 8 burst', () => {
  it('bursts on the first tile it can paint and paints 64 tiles there, every one with the full ATK', () => {
    const { g, locked } = room(1, 60, 60);
    const imp = advanceProjectile(shot(10, 30, 4, { area: 8 }), 60 * T, g, locked, STATS)!;
    expect(imp.area).toMatchObject({ n: 8, tiles: 64 });
    expect(imp.col).toBe(30);   // (the first Lettuce tile)
    expect(imp.flipped).toBe(64);
    // (ahead of the burst, across its line centred)
    expect(imp.area!.col).toBe(30);
    for (let r = imp.area!.row; r < imp.area!.row + 8; r++) for (let c = 30; c < 38; c++) expect(g.owner[g.index(c, r)]).toBe(TEAM.ORANGE);
    expect(g.owner[g.index(38, 30)]).toBe(TEAM.LETTUCE);
  });
  it('is clipped at the room\'s edge and never paints a base', () => {
    const { g, locked } = room(1, 40, 40);
    for (let r = 0; r < 3; r++) for (let c = 22; c < 25; c++) locked[g.index(c, r)] = TEAM.LETTUCE;
    const a = paintArea(g, locked, 22, 0, TEAM.ORANGE, 4, STATS, 8, 1, 0);
    expect(a.area.tiles).toBe(8 * 5 - 9);   // (rows -3..-1 off the room; the 3 x 3 base left out)
    expect(a.area.tiles).toBeLessThanOrEqual(64);
    for (let r = 0; r < 3; r++) for (let c = 22; c < 25; c++) expect(g.owner[g.index(c, r)]).toBe(TEAM.LETTUCE);
  });
  it('4 ATK on 5-HP tiles cracks the whole square to 1 HP; a second burst takes it', () => {
    const { g, locked } = room(5, 60, 60);
    const st = { atk: 1, tileHp: 5 };
    advanceProjectile(shot(10, 30, 4, { area: 8 }), 60 * T, g, locked, st);
    expect(g.owner[g.index(33, 30)]).toBe(TEAM.LETTUCE);
    expect(g.hpAt(g.index(33, 30))).toBe(1);
    advanceProjectile(shot(10, 30, 4, { area: 8 }), 60 * T, g, locked, st);
    expect(g.owner[g.index(33, 30)]).toBe(TEAM.ORANGE);
  });
});

describe('v0.3.132 wear in whole paint steps', () => {
  const worn = (atk: number, bp: number, shots: number) => {
    const m = new Match({ bot: false, seed: 1 });
    const c = m.commanders[0];
    c.conditionBp = bp; c.atkCarry = Math.max(1, Math.min(100, Math.round(atk * 100))) * 5000;
    return Array.from({ length: shots }, () => m.wornAtk(c, atk));
  };
  it('a 0.5 shot at 97.25 % is 0.5 or nothing (about one in 36), never a sliver less', () => {
    const out = worn(0.5, 9725, 3600);
    expect(new Set(out)).toEqual(new Set([0.5, 0]));
    const sum = out.reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(0.5 * 3600 * 0.9725, 0);
    expect(out.slice(0, 18).every((v) => v === 0.5)).toBe(true);
  });
  it('a 0.1 pellet is 0.1 or nothing; a 3-ATK shot 3 or 2; a 4-ATK burst 4 or 3', () => {
    expect(new Set(worn(0.1, 9725, 400))).toEqual(new Set([0.1, 0]));
    expect(new Set(worn(3, 9725, 400))).toEqual(new Set([3, 2]));
    expect(new Set(worn(4, 9725, 400))).toEqual(new Set([4, 3]));
  });
  it('100 % is exactly the marker\'s ATK', () => {
    for (const a of [0.1, 0.5, 3, 4]) expect(new Set(worn(a, 10000, 50))).toEqual(new Set([a]));
  });
});

describe('v0.3.132 the marker\'s own reload and range', () => {
  let was: [boolean, boolean];
  beforeAll(() => { was = [MARKER_RELOAD.on, AI_REACH.markerRange]; MARKER_RELOAD.on = true; AI_REACH.markerRange = true; });
  afterAll(() => { [MARKER_RELOAD.on, AI_REACH.markerRange] = was; });
  it('the routine at a table takes the marker\'s reloadTime (its steps stretched); off, its own 3.5 s', () => {
    expect(reloadSeconds(WEAPON_DEFAULTS.rifle.reloadTime)).toBe(7);
    expect(routineRate(7) * 7).toBeCloseTo(ROUTINE_TOTAL, 10);
    MARKER_RELOAD.on = false;
    expect(reloadSeconds(7)).toBe(ROUTINE_TOTAL);
    MARKER_RELOAD.on = true;
  });
  it('Auto looks as far as its marker shoots (off: the 20-tile detection range caps it)', () => {
    expect(aiReach(80)).toBe(80);
    AI_REACH.markerRange = false;
    expect(aiReach(80)).toBe(TUNING.detectRange);
    AI_REACH.markerRange = true;
  });
  it('the game\'s table: WEAPONS starts from WEAPON_DEFAULTS (the older tests\' 1-ATK gun aside)', () => {
    for (const id of ['rifle', 'scatterGun', 'miniGun', 'paintLauncher']) expect(WEAPONS[id].atk).toBe(WEAPON_DEFAULTS[id].atk);
  });
});

describe('v0.3.132 review fixes', () => {
  it('a worn shot is never more than the shot (1.5 and 1.1 ATK with an upgrade: all or nothing)', () => {
    const m = new Match({ bot: false, seed: 1 }), c = m.commanders[0];
    for (const atk of [1.5, 1.1, 2.5]) {
      c.conditionBp = 9725; c.atkCarry = Math.round(atk * 100) * 5000;
      const out = Array.from({ length: 1000 }, () => m.wornAtk(c, atk));
      expect(Math.max(...out), String(atk)).toBe(atk);
      expect(new Set(out), String(atk)).toEqual(new Set([atk, 0]));
    }
  });
  it('a Launcher shell fired from a tile it could paint flies on instead of bursting at her feet', () => {
    const { g, locked } = room(1, 60, 60);
    const imp = advanceProjectile(shot(32, 30, 4, { area: 8 }), 60 * T, g, locked, STATS)!;   // (fired from a Lettuce tile)
    expect(imp.col).toBe(33);
  });
  it('a Launcher shell stopped by enemy gear still bursts there (the match\'s own path)', () => {
    const m = new Match({ bot: false, seed: 4 });
    m.points[TEAM.LETTUCE] = 9999;
    const wall = m.equipment.place(TEAM.LETTUCE, 'shieldWall', 30, 60, 0)!;
    expect(wall).toBeTruthy();
    // (Orange's colour up to the wall, so the shell meets the wall first)
    for (let r = 50; r < 70; r++) for (let c = 0; c < 30; c++) m.grid.setCell(c, r, TEAM.ORANGE, 1);
    const p0 = cellCenter(20, 60), before = m.grid.counts[TEAM.ORANGE];
    m.spawnShot(TEAM.ORANGE, p0.x, p0.y, 1, 0, WEAPON_DEFAULTS.paintLauncher, 0, 0, -1);
    for (let k = 0; k < 60 && m.projectiles.length; k++) m.update(1 / 30);
    const imp = m.events.find((e) => e.type === 'impact' && (e as { area?: unknown }).area);
    expect(m.grid.counts[TEAM.ORANGE]).toBeGreaterThan(before);
    void imp;
  });
  it('the predicted line counts in hundredths too (3 ATK through 0.9, 0.9, 0.9 and then 0.3 HP takes all four)', () => {
    const { g, locked } = room(1, 60, 60);
    for (const c of [30, 31, 32]) g.setTileC(g.index(c, 30), TEAM.LETTUCE, 90);
    g.setTileC(g.index(33, 30), TEAM.LETTUCE, 30);
    const p = advanceProjectile(shot(25, 30, 3), 60 * T, g, locked, STATS)!;
    expect(p.flipped).toBe(4);
  });
});

import { MARKER_MOBILITY } from '../src/sim/commander';
import { WEAR } from '../src/sim/combat';
import { UPGRADE_RULE, atkOf, tileHpOf } from '../src/sim/match';
describe('v0.3.132 second direction: mobility, wear modes, upgrade rules', () => {
  it('a marker slows her by its moveMult on her own speed; switched off, every marker moves alike', () => {
    // (the same seeded Auto match: the Mini Gun carrier's top speed over 20 s, mobility on and off)
    const walked = (on: boolean) => {
      const was = MARKER_MOBILITY.on; MARKER_MOBILITY.on = on;
      try {
        const m = new Match({ mode: 'auto', bot: false, seed: 5, personal: { 'orange-1': { handheld: 'miniGun' } } } as never);
        const c = m.byId('orange-1')!;
        let d = 0, x = c.entity.x, y = c.entity.y;
        for (let k = 0; k < 600; k++) { m.update(1 / 30); d = Math.max(d, Math.hypot(c.entity.x - x, c.entity.y - y)); x = c.entity.x; y = c.entity.y; }
        return d;
      } finally { MARKER_MOBILITY.on = was; }
    };
    const on = walked(true), off = walked(false);
    expect(on / off).toBeCloseTo(0.85, 1);
  });
  it('exact wear gives every shot its ATK x condition to the hundredth (study switch); step stays the game\'s', () => {
    expect(WEAR.mode).toBe('step');
    const m = new Match({ bot: false, seed: 1 }), c = m.commanders[0];
    WEAR.mode = 'exact';
    try {
      c.conditionBp = 9725; c.atkCarry = 5000;
      const out = Array.from({ length: 100 }, () => m.wornAtk(c, 0.5));
      expect(new Set(out)).toEqual(new Set([0.48, 0.49]));
      expect(out.reduce((a, b) => a + b, 0)).toBeCloseTo(48.625, 1);
    } finally { WEAR.mode = 'step'; }
  });
  it('upgrades: flat as the game (+1 ATK, L HP); percent multiplies the marker\'s own ATK (study switch)', () => {
    expect(atkOf(0.5, 10)).toBe(9.5);
    expect(tileHpOf(10)).toBe(10);
    UPGRADE_RULE.atk = 'percent'; UPGRADE_RULE.hp = 'percent';
    try {
      expect(atkOf(0.5, 10)).toBe(1.63);   // (0.5 x 3.25 = 1.625, to the hundredth)
      expect(atkOf(3, 5)).toBe(6);
      expect(tileHpOf(10)).toBe(3.25);
    } finally { UPGRADE_RULE.atk = 'flat'; UPGRADE_RULE.hp = 'flat'; }
  });
});

describe('v0.3.132 second direction: what the paint may and may not reach', () => {
  it('a Rifle shot pierces only into tiles it may paint: it stops at an enemy base, its own colour costs nothing', () => {
    const { g, locked } = room(1, 60, 60);
    // (two Orange tiles inside Lettuce ground, then a Lettuce base 3 tiles on)
    g.setTile(g.index(31, 30), TEAM.ORANGE, 1);
    for (let r = 28; r < 33; r++) for (let c = 33; c < 36; c++) locked[g.index(c, r)] = TEAM.LETTUCE;
    advanceProjectile(shot(28, 30, 3), 60 * T, g, locked, STATS);
    expect(g.owner[g.index(30, 30)]).toBe(TEAM.ORANGE);   // (1 HP of its 3)
    expect(g.owner[g.index(32, 30)]).toBe(TEAM.ORANGE);   // (over its own tile at 31 for free: 2 of 3)
    expect(g.owner[g.index(36, 30)]).toBe(TEAM.LETTUCE);  // (the base stops the last unit: nothing beyond it)
    expect(g.owner[g.index(33, 30)]).toBe(TEAM.LETTUCE);  // (and the base itself is never painted: as it was)
  });
  it('each marker\'s reload at a table is its own reload time', () => {
    const was = MARKER_RELOAD.on; MARKER_RELOAD.on = true;
    try { for (const id of ['rapidGun', 'rifle', 'scatterGun', 'miniGun', 'paintLauncher']) expect(reloadSeconds(WEAPON_DEFAULTS[id].reloadTime), id).toBe(WEAPON_DEFAULTS[id].reloadTime); }
    finally { MARKER_RELOAD.on = was; }
    expect(WEAPON_DEFAULTS.rifle.reloadTime).toBe(7);
  });
});

describe('v0.3.132 movement by marker', () => {
  it('is off in play (original base stats); the switch and the multipliers stay for later', () => {
    expect(MARKER_MOBILITY.on).toBe(false);
  });
});
