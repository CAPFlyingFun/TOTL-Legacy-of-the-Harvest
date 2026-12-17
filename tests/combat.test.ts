import { describe, it, expect, afterEach, onTestFinished } from 'vitest';
import { Match } from '../src/sim/match';
import { CONFIG, TEAM, WEAPONS, WEAPON_DEFAULTS } from '../src/sim/config';
// (v0.3.132 the 1-ATK test gun these tests were written with: tests/setup.ts)
const RAPID0 = { ...WEAPONS.rapidGun };
import { cellCenter, cellAt } from '../src/sim/combat';
import { Pace } from '../src/input/pace';
import { U } from '../src/sim/bodies';
import { TUNING } from '../src/sim/tuning';
import { Commander } from '../src/sim/commander';

const ROW = 50;
function setup(atk: number, lettuceHp: number) {
  const m = new Match({ bot: false, seed: 7 });   // fixed seed: AI picks are repeatable
  m.stats[TEAM.ORANGE].atk = atk;
  m.setTileHp(TEAM.LETTUCE, lettuceHp, true);
  const p = cellCenter(25, ROW);
  m.commander.x = p.x; m.commander.y = p.y;
  return m;
}
/** v0.3.75: the Color Collision rules are a dev mode now (off by default): these tests switch Strict on */
function setupStrict() { const m = setup(1, 1); m.collisionMode = 'strict'; return m; }
function run(m: Match, seconds: number) { for (let i = 0; i < seconds * 30; i++) m.update(1 / 30); }
const own = (m: Match, c: number, r: number) => m.grid.ownerAt(c, r);
const hp = (m: Match, c: number, r: number) => m.grid.hpAt(m.grid.index(c, r));

describe('sniper shots paint territory (design doc ATK / tile HP)', () => {
  // v0.3.25: the handheld Rapid Gun has NO splash — each hit paints single tiles by
  // ATK vs tile HP, leftover power carrying into the next enemy tile
  it('ATK 10 vs HP 5: flips 2 tiles in a row and stops (no splash)', () => {
    const m = setup(10, 5);
    expect(m.fire(1, 0)).toBe(true);
    run(m, 1);
    expect(own(m, 30, ROW)).toBe(TEAM.ORANGE);
    expect(own(m, 31, ROW)).toBe(TEAM.ORANGE);
    expect(own(m, 32, ROW)).toBe(TEAM.LETTUCE);   // power used up
    expect(own(m, 31, ROW - 1)).toBe(TEAM.LETTUCE);
    expect(own(m, 31, ROW + 1)).toBe(TEAM.LETTUCE);
    expect(m.grid.verifyCounts()).toBe(true);
  });

  it('ATK 10 vs HP 2: flips 5 tiles in a row', () => {
    const m = setup(10, 2);
    m.fire(1, 0); run(m, 1);
    for (let c = 30; c <= 34; c++) expect(own(m, c, ROW)).toBe(TEAM.ORANGE);
    expect(own(m, 35, ROW)).toBe(TEAM.LETTUCE);
  });

  it('ATK 3 vs HP 5: first tile is cracked to 2 HP and keeps its colour', () => {
    const m = setup(3, 5);
    m.fire(1, 0); run(m, 1);
    expect(own(m, 30, ROW)).toBe(TEAM.LETTUCE);
    expect(hp(m, 30, ROW)).toBe(2);
    expect(hp(m, 31, ROW)).toBe(5);              // no splash
    m.fire(1, 0); run(m, 1);                     // the damage stayed: 2 HP left, ATK 3 flips it
    expect(own(m, 30, ROW)).toBe(TEAM.ORANGE);
    expect(hp(m, 31, ROW)).toBe(4);              // leftover power 1 cracks the next one
  });

  it('ATK 1 vs HP 1: exactly one tile per hit', () => {
    const m = setup(1, 1);
    const before = m.grid.counts[TEAM.ORANGE];
    m.fire(1, 0); run(m, 1);
    expect(own(m, 30, ROW)).toBe(TEAM.ORANGE);
    expect(own(m, 31, ROW)).toBe(TEAM.LETTUCE);
    expect(own(m, 30, ROW - 1)).toBe(TEAM.LETTUCE);
    expect(own(m, 30, ROW + 1)).toBe(TEAM.LETTUCE);
    expect(m.grid.counts[TEAM.ORANGE]).toBe(before + 1);
  });

  it('own tiles are passed freely and never changed', () => {
    const m = setup(1, 1);
    m.fire(1, 0); run(m, 1);
    for (let c = 25; c < 30; c++) { expect(own(m, c, ROW)).toBe(TEAM.ORANGE); expect(hp(m, c, ROW)).toBe(1); }
  });

  it('predict() matches where the shot really lands', () => {
    const m = setup(10, 5);
    const p = m.predict(1, 0);
    expect(cellAt(p.x, p.y)).toEqual({ col: 31, row: ROW });
  });

  it('diagonal shots paint without skipping tiles', () => {
    const m = setup(1, 1);
    m.fire(1, 1); run(m, 1);
    expect(m.grid.counts[TEAM.ORANGE]).toBeGreaterThan(new Match({ bot: false }).grid.counts[TEAM.ORANGE]);
    expect(m.grid.verifyCounts()).toBe(true);
  });

  it('base tiles cannot be painted and stop shots', () => {
    const m = new Match({ bot: false });
    m.stats[TEAM.ORANGE].atk = 50;
    const lb = CONFIG.bases[1];
    const p = cellCenter(lb.col - 4, lb.row + 2);
    m.commander.x = p.x; m.commander.y = p.y;
    m.fire(1, 0); run(m, 1);
    expect(own(m, lb.col, lb.row + 2)).toBe(TEAM.NEUTRAL);        // base tiles are never owned
    expect(own(m, lb.col + 5, lb.row + 2)).toBe(TEAM.NEUTRAL);
    expect(own(m, lb.col + 6, lb.row + 2)).toBe(TEAM.LETTUCE);    // shot stopped at the base
    expect(own(m, lb.col - 1, lb.row + 2)).toBe(TEAM.ORANGE);
  });
});

describe('sniper reload', () => {
  // exact timing here; the random spread has its own tests below
  it('fire interval: 0.25 s between shots away from base', () => {
    const m = setup(1, 1);
    expect(m.fire(1, 0)).toBe(true); run(m, 0.1);
    expect(m.fire(1, 0)).toBe(false);
    expect(m.reload).toBeGreaterThan(0.1);
    run(m, WEAPONS.rapidGun.fireInterval);
    expect(m.fire(1, 0)).toBe(true);
  });

  it('fire interval: the same 0.25 s next to your own base (one steady rate)', () => {
    const m = new Match({ bot: false });
    const b = CONFIG.bases[0];
    const p = cellCenter(b.col + 2, b.row - 2);
    m.commander.x = p.x; m.commander.y = p.y;
    m.fire(0, -1); run(m, 0.05);
    expect(m.reload).toBeGreaterThan(0.15);
    expect(m.reload).toBeLessThanOrEqual(0.25);
    run(m, WEAPONS.rapidGun.fireIntervalAtBase);
    expect(m.reload).toBe(0);
  });
});

/** These tests check exact speeds: switch the v0.3.23 speed-up / slow-down off (restored after each test). */
let easeSaved: [number, number] | null = null;
/** v0.3.98: how far GDM's pace (input/pace.ts) carries her pushed fully for `seconds` from standing, world units */
function paceDistance(seconds: number): number { const p = new Pace(); let d = 0; for (let i = 0; i < seconds * 30; i++) { p.step(1 / 30, 1); d += p.speed * U / 30; } return d; }
function noEase() { easeSaved ??= [TUNING.accelTime, TUNING.stopTime]; TUNING.accelTime = 0; TUNING.stopTime = 0; }
afterEach(() => { if (easeSaved) { [TUNING.accelTime, TUNING.stopTime] = easeSaved; easeSaved = null; } });

describe('commander movement', () => {
  it('Off: walks at GDM\'s pace anywhere (v0.3.98)', () => {
    const m = setup(1, 1); m.collisionMode = 'off';
    const q = cellCenter(45, ROW); m.commander.x = q.x; m.commander.y = q.y;
    m.moveX = 1; run(m, 0.5);
    expect(m.commander.x - q.x).toBeCloseTo(paceDistance(0.5), 0);
  });

  it('Soft: full speed on own ground, 40% on enemy ground', () => {
    noEase();
    const m = setup(1, 1); m.collisionMode = 'soft';
    const x0 = m.commander.x;
    m.moveX = 1; run(m, 0.5);
    expect(m.commander.x - x0).toBeCloseTo(paceDistance(0.5), 0);
    const m2 = setup(1, 1); m2.collisionMode = 'soft';
    const q = cellCenter(45, ROW); m2.commander.x = q.x; m2.commander.y = q.y;
    m2.moveX = 1; run(m2, 0.5);
    expect(m2.commander.x - q.x).toBeCloseTo(paceDistance(0.5) * CONFIG.collision.softSpeedMult, 0);
  });
  it('cannot walk into the ENEMY base (v0.3.44)', () => {
    const m = new Match({ bot: false });
    const b = m.bases.find(x => x.team === TEAM.LETTUCE)!;
    for (let i = 0; i < m.grid.size; i++) m.grid.setTile(i, TEAM.ORANGE, 1);   // nothing slows the walk
    m.commander.x = m.player.mover.x = b.x; m.commander.y = m.player.mover.y = b.y + 120;
    m.moveY = -1; run(m, 3);
    const bottom = CONFIG.grid.originY + (b.row! + b.h!) * CONFIG.grid.tile;
    expect(m.commander.y).toBeGreaterThanOrEqual(bottom + m.player.body.r - 0.01);   // (v0.3.91: her body, not the old 17-unit circle)
  });

  it('starts in the middle of its own base and walks out and back in under the roof (v0.3.44)', () => {
    const m = new Match({ bot: false });
    const b = m.bases.find(x => x.team === TEAM.ORANGE)!;
    expect(m.commander.x).toBeCloseTo(b.x); expect(m.commander.y).toBeCloseTo(b.y);
    m.moveY = -1; run(m, 1.2); m.moveY = 0;
    const top = CONFIG.grid.originY + b.row! * CONFIG.grid.tile;
    expect(m.commander.y).toBeLessThan(top);            // walked out
    m.moveY = 1; run(m, 1.5); m.moveY = 0;
    expect(m.commander.y).toBeGreaterThan(top);         // and back in
  });

  it('shots fly out of your own base but stop at the enemy base (v0.3.44)', () => {
    const m = new Match({ bot: false });
    const ob = m.bases.find(x => x.team === TEAM.ORANGE)!, lb = m.bases.find(x => x.team === TEAM.LETTUCE)!;
    const out = m.tileCenter(m.grid.index(ob.col! + 3, ob.row! - 4));
    const inside = m.grid.index(ob.col! + 3, ob.row! + 3);
    expect(m.clearShot(ob.x, ob.y + 20, m.grid.index(ob.col! + 3, ob.row! - 4), TEAM.ORANGE)).toBe(true);
    expect(m.clearShot(ob.x, ob.y + 20, m.grid.index(ob.col! + 3, ob.row! - 4), TEAM.LETTUCE)).toBe(false);
    const behind = m.grid.index(lb.col! + 3, lb.row! - 1);
    expect(m.clearShot(lb.x, lb.y + 120, behind, TEAM.ORANGE)).toBe(false);   // the enemy base is cover
    void out; void inside;
  });

  it('stays inside the grid', () => {
    const m = new Match({ bot: false });
    m.moveX = -1; m.moveY = -1; run(m, 20);
    expect(m.commander.x).toBeGreaterThanOrEqual(CONFIG.grid.originX);
    expect(m.commander.y).toBeGreaterThanOrEqual(CONFIG.grid.originY);
  });

  it('faces where you aim', () => {
    const m = new Match({ bot: false });
    m.aim = { x: 1, y: 0 }; run(m, 0.1);
    expect(m.commander.facing).toBeCloseTo(Math.PI / 2, 5);
  });
});

describe('control modes + AI controller', () => {
  const HALF = new Match({ bot: false }).grid.counts[TEAM.ORANGE];
  it('handheld Rapid Gun defaults (v0.3.132 Joshua\'s five markers: ATK 0.5, 200 rounds, 0.1 s everywhere, 30 tiles; refilled at a reload table): no jitter, no splash', () => {
    const w = WEAPON_DEFAULTS.rapidGun;
    expect([w.atk, w.magazine, w.fireInterval, w.fireIntervalAtBase, w.fireJitter, w.reloadTime, w.splash, w.range]).toEqual([0.5, 200, 0.1, 0.1, 0, 5, 0, 30]);
    expect(CONFIG.teamStart).toEqual({ atk: 1, tileHp: 1 });
  });

  it('Manual: never fires by itself', () => {
    const m = setup(1, 1); m.mode = 'manual';
    run(m, 3);
    expect(m.grid.counts[TEAM.ORANGE]).toBe(HALF);
  });

  it('Semi-Auto: targets the nearest enemy tile and fires every reload', () => {
    const m = setup(1, 1); m.mode = 'semi';
    run(m, 0.3);
    const t = cellAt(m.autoTarget!.x, m.autoTarget!.y);
    expect(m.grid.ownerAt(t.col, t.row)).toBe(TEAM.LETTUCE);
    const a = m.grid.counts[TEAM.ORANGE];
    expect(a).toBeGreaterThan(HALF);
    run(m, WEAPONS.rapidGun.fireInterval + 0.3);
    expect(m.grid.counts[TEAM.ORANGE]).toBeGreaterThan(a);
  });

  it('Semi-Auto never moves the commander, but you still can', () => {
    const m = setup(1, 1); m.mode = 'semi';
    const x0 = m.commander.x, y0 = m.commander.y;
    run(m, 3);
    expect([m.commander.x, m.commander.y]).toEqual([x0, y0]);
    m.moveY = -1; run(m, 1);
    expect(m.commander.y).toBeLessThan(y0 - 40);
  });

  it('Semi-Auto ignores hand aiming (no FIRE button)', () => {
    const m = setup(1, 1); m.mode = 'semi';
    m.aim = { x: 0, y: -1 };
    run(m, 0.3);
    expect(m.grid.counts[TEAM.ORANGE]).toBeGreaterThan(HALF);
  });

  it('Auto: walks toward the front when farther than 16 tiles, stops within 12', () => {
    const m = setup(1, 1); m.mode = 'auto';
    const p = cellCenter(4, ROW); m.commander.x = p.x; m.commander.y = p.y;   // 26 tiles from enemy ground
    run(m, 1);   // (v0.3.98: GDM's pace, a walk first)
    expect(['advance', 'roam']).toContain(m.player.ai.state);   // either way it walks to the front
    expect(m.commander.x).toBeGreaterThan(p.x + 30);
    run(m, 6);
    const d = m.player.ai.frontTiles;
    expect(d).toBeLessThanOrEqual(TUNING.advanceBeyond);
  });

  it('Auto: backs off when closer than 6 tiles to enemy ground', () => {
    const m = setup(1, 1); m.mode = 'auto'; m.collisionMode = 'off';
    const p = cellCenter(28, ROW); m.commander.x = p.x; m.commander.y = p.y;
    run(m, 0.1);
    expect(m.player.ai.state).toBe('back');
    run(m, 0.4);
    expect(m.commander.x).toBeLessThan(p.x - 10);
  });

  it('Auto: enemy paint under you → shoots it / walks off it first (Strict)', () => {
    const m = setupStrict(); m.mode = 'auto';
    for (let c = 24; c <= 26; c++) for (let r = ROW - 1; r <= ROW + 1; r++) m.grid.setCell(c, r, TEAM.LETTUCE, 1);
    m.update(1 / 30); m.update(1 / 30);
    expect(m.player.ai.kind).toBe('rescue');
    run(m, 1.5);   // (v0.3.98: GDM's pace, a walk off the paint; within its 2 s grace)
    expect(m.mover.trapped).toBe(false);
    expect(m.mover.grace.size).toBe(0);
  });

  it('v0.3.29: characters are never targets — a nearby enemy unit is ignored, it keeps painting', () => {
    const m = setup(1, 1); m.mode = 'semi';
    const q = cellCenter(31, ROW - 2);
    m.entities.push({ id: 'dummy', kind: 'unit', team: TEAM.LETTUCE, x: q.x, y: q.y, r: 10, hp: 10 });
    run(m, 0.3);
    expect(m.player.ai.kind).toBe('tile');
  });

  it('skips tiles a base is blocking (no shooting at the base forever)', () => {
    const m = setup(1, 1); m.mode = 'semi';
    const lb = CONFIG.bases[1]; // Lettuce base, cols 42-47, rows 118-123
    for (let r = 0; r < CONFIG.grid.rows; r++) for (let c = 0; c < CONFIG.grid.cols; c++) m.grid.setCell(c, r, TEAM.ORANGE, 1);
    for (let r = lb.row; r < lb.row + lb.h; r++) m.grid.setCell(lb.col + lb.w, r, TEAM.LETTUCE, 1); // hidden behind the base
    const far = { col: 30, row: lb.row + 15 };
    m.grid.setCell(far.col, far.row, TEAM.LETTUCE, 1);                                      // reachable, farther away
    const p = cellCenter(lb.col - 3, lb.row + 3); m.commander.x = p.x; m.commander.y = p.y;
    run(m, 0.1);
    // (v0.3.99: what she picks; she aims at it once her head has come round to it, GDM's raiseWithin)
    const t = cellAt(m.player.ai.target!.x, m.player.ai.target!.y);
    expect(t).toEqual(far);
    run(m, 1);
    expect(m.grid.ownerAt(far.col, far.row)).toBe(TEAM.ORANGE);
  });

  it('nothing within 20 tiles → holds fire', () => {
    const m = setup(1, 1); m.mode = 'semi';
    const p = cellCenter(4, ROW); m.commander.x = p.x; m.commander.y = p.y;
    run(m, 1);
    expect(m.autoTarget).toBeNull();
    expect(m.grid.counts[TEAM.ORANGE]).toBe(HALF);
  });

  it('same rules for the other team: a Lettuce commander with the same AI paints green', () => {
    const m = setup(1, 1);
    const p = cellCenter(40, 60);
    const e = { id: 'bot', kind: 'commander' as const, team: TEAM.LETTUCE as 2, x: p.x, y: p.y, r: 17, hp: 100, maxHp: 100, facing: 0 };
    m.entities.push(e);
    const bot = new Commander(e); bot.control = 'auto';
    m.commanders.push(bot);
    run(m, 4);
    expect(m.grid.counts[TEAM.LETTUCE]).toBeGreaterThan(HALF);
  });
});

describe('Color Collision: Strict (a dev mode since v0.3.75)', () => {
  const edgeX = CONFIG.grid.originX + 30 * CONFIG.grid.tile; // first Lettuce column
  it('v0.3.75: off is the default (everyone walks the whole room)', () => { expect(new Match({ bot: false }).collisionMode).toBe('off'); });

  it('enemy tiles are walls: the body stops at the front line', () => {
    const m = setupStrict();
    m.moveX = 1; run(m, 3);
    expect(m.commander.x).toBeLessThanOrEqual(edgeX - m.commander.r + 0.01);
    expect(m.commander.x).toBeGreaterThan(edgeX - m.commander.r - 1);
  });

  it('slides along the wall when walking diagonally into it', () => {
    const m = setupStrict();
    m.moveX = 1; run(m, 2);
    const y0 = m.commander.y;
    m.moveY = -1; run(m, 0.5);
    expect(y0 - m.commander.y).toBeGreaterThan(30);
    expect(m.commander.x).toBeLessThanOrEqual(edgeX - m.commander.r + 0.01);
  });

  it('needs a painted path wide enough for its body (2 tiles no, 3 tiles yes)', () => {
    const paint = (m: Match, w: number) => { for (let c = 30; c < 40; c++) for (let r = 0; r < w; r++) m.grid.setCell(c, ROW - Math.floor((w - 1) / 2) + r, TEAM.ORANGE, 1); };
    const a = setupStrict(); paint(a, 2);
    a.commander.y = CONFIG.grid.originY + ROW * CONFIG.grid.tile; // centred on the 2-wide corridor
    a.moveX = 1; run(a, 2);
    expect(a.commander.x).toBeLessThan(edgeX);
    const b = setupStrict(); paint(b, 3);
    b.moveX = 1; run(b, 2);
    expect(b.commander.x).toBeGreaterThan(edgeX + 60);
  });

  it('neutral tiles are walkable', () => {
    const m = setupStrict();
    for (let c = 30; c < 40; c++) for (let r = ROW - 2; r <= ROW + 2; r++) m.grid.setCell(c, r, TEAM.NEUTRAL, 1);
    m.moveX = 1; run(m, 2);
    expect(m.commander.x).toBeGreaterThan(edgeX + 60);
  });

  it('enemy paint under you: 2 s to walk off it (no teleport)', () => {
    const m = setupStrict();
    const x0 = m.commander.x, y0 = m.commander.y;
    for (let c = 24; c <= 26; c++) for (let r = ROW - 1; r <= ROW + 1; r++) m.grid.setCell(c, r, TEAM.LETTUCE, 1);
    run(m, 0.1);
    expect([m.commander.x, m.commander.y]).toEqual([x0, y0]);
    expect(m.mover.trapped).toBe(false);
    m.moveX = -1; run(m, 1);
    expect(m.commander.x).toBeLessThan(x0 - 50);
    expect(m.mover.trapped).toBe(false);
  });

  it('after the grace period you are trapped until you repaint your tile', () => {
    const m = setupStrict();
    for (let c = 24; c <= 26; c++) for (let r = ROW - 1; r <= ROW + 1; r++) m.grid.setCell(c, r, TEAM.LETTUCE, 1);
    run(m, CONFIG.collision.graceSeconds + 0.2);
    expect(m.mover.trapped).toBe(true);
    const x0 = m.commander.x;
    m.moveX = -1; run(m, 0.5);
    expect(m.commander.x).toBe(x0);
    // no splash (v0.3.25): one shot per tile — repaint all 9 tiles under and around you
    // (the first shot paints the tile you stand on, each next one the neighbour that way)
    for (const [dx, dy] of [[0, -1], [0, -1], [1, 0], [-1, 0], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]]) {
      while (!m.fire(dx, dy)) run(m, 1 / 30);
      run(m, 0.1);
    }
    run(m, 0.3);
    expect(m.mover.trapped).toBe(false);
    run(m, 0.5);
    expect(m.commander.x).toBeLessThan(x0 - 20);
  });
});

describe('Color Collision: Strict + Dash', () => {
  it('a dash crosses enemy tiles, then cools down', () => {
    const m = setupStrict(); m.collisionMode = 'dash';
    m.moveX = 1; run(m, 2);
    const x0 = m.commander.x;
    m.dash(); run(m, 0.4);
    expect(m.commander.x).toBeGreaterThan(x0 + 80);
    expect(m.mover.dashCooldown).toBeGreaterThan(0);
  });
  it('dash does nothing in plain Strict', () => {
    const m = setupStrict();
    m.moveX = 1; run(m, 2);
    const x0 = m.commander.x;
    m.dash(); run(m, 0.4);
    expect(m.commander.x).toBeCloseTo(x0, 1);
  });
});

describe('magazines (handheld Rapid Gun)', () => {
  const MAG = WEAPONS.rapidGun.magazine;
  const empty = (m: Match) => { for (let i = 0; i < MAG; i++) { m.fire(0, -1); m.update(1 / 30); m.reload = 0; } };

  it('each shot uses one round', () => {
    const m = setup(1, 1);
    expect(m.weapon.ammo).toBe(MAG);
    m.fire(1, 0); run(m, 0.1);
    expect(m.weapon.ammo).toBe(MAG - 1);
  });

  it('v0.3.75: an empty gun stays empty (no reload of its own) and can\'t fire', () => {
    const m = setup(1, 1);
    empty(m);
    expect(m.weapon.ammo).toBe(0);
    expect(m.weapon.reloading).toBe(false);
    expect(m.fire(1, 0)).toBe(false);
    run(m, 8);
    expect(m.weapon.ammo).toBe(0);
  });

  it('v0.3.75: the reload key does nothing: a character\'s gun is refilled only at a table', () => {
    const m = setup(1, 1);
    m.fire(1, 0); run(m, 0.1);
    expect(m.reloadMagazine()).toBe(false);
  });

  it('you can still walk with an empty gun', () => {
    const m = setup(1, 1);
    empty(m);
    const y0 = m.commander.y;
    m.moveY = -1; run(m, 1);
    expect(m.commander.y).toBeLessThan(y0 - 40);
  });

  it('switching control modes keeps ammo', () => {
    const m2 = setup(1, 1);
    for (let i = 0; i < 5; i++) { m2.fire(0, -1); m2.update(1 / 30); m2.reload = 0; }
    m2.mode = 'auto'; m2.mode = 'manual';
    expect(m2.weapon.ammo).toBe(MAG - 5);
  });

  it('standing at your base does not refill the magazine', () => {
    const m = new Match({ bot: false });
    const b = CONFIG.bases[0];
    const p = cellCenter(b.col + 2, b.row - 2);
    m.commander.x = p.x; m.commander.y = p.y;
    for (let i = 0; i < 10; i++) { m.fire(0, -1); m.update(1 / 30); m.reload = 0; }
    run(m, 3);
    expect(m.weapon.ammo).toBe(MAG - 10);
  });

  it('a bot commander uses the same magazine rules', () => {
    const m = setup(1, 1);
    const q = cellCenter(40, 60);
    const e = { id: 'bot', kind: 'commander' as const, team: TEAM.LETTUCE as 2, x: q.x, y: q.y, r: 17, hp: 100, maxHp: 100, facing: 0 };
    m.entities.push(e);
    const bot = new Commander(e); bot.control = 'semi';
    m.commanders.push(bot);
    run(m, 16);
    expect(bot.weapon.reloading || bot.weapon.ammo < WEAPONS.rapidGun.magazine).toBe(true);
  });

  it('splash radius comes from the weapon (2 = 5x5)', () => {
    const m = setup(1, 1);
    m.defs.rapidGun.splash = 2;          // v0.3.29: the match's own (locked) table
    m.fire(1, 0); run(m, 1);
    expect(own(m, 32, ROW + 2)).toBe(TEAM.ORANGE);
    expect(own(m, 33, ROW)).toBe(TEAM.LETTUCE);
  });

  it('v0.3.29: equipment definitions are locked when the match starts', () => {
    const m = setup(1, 1);
    WEAPONS.rapidGun.splash = 2;
    try { m.fire(1, 0); run(m, 1); } finally { WEAPONS.rapidGun.splash = RAPID0.splash; }
    expect(m.defs.rapidGun.splash).toBe(0);
    expect(own(m, 32, ROW + 2)).toBe(TEAM.LETTUCE);   // no splash: the edit after the start didn't apply
  });
});

describe('scoring: bases are excluded', () => {
  it('each 6x6 base footprint is unowned and not counted', () => {
    const m = new Match({ bot: false });
    const s = m.scoreCounts();
    expect(s.total).toBe(CONFIG.grid.cols * CONFIG.grid.rows - 72);
    expect(s.orange + s.lettuce + s.neutral).toBe(s.total);
    expect(m.percents()).toEqual({ orange: 50, lettuce: 50, neutral: 0 });
  });

  it('a team can reach 100% of the paintable tiles', () => {
    const m = new Match({ bot: false });
    for (let i = 0; i < m.grid.size; i++) if (!m.locked[i]) m.grid.setTile(i, TEAM.ORANGE, 1);
    expect(m.percents()).toEqual({ orange: 100, lettuce: 0, neutral: 0 });
    m.end('dev');
    expect(m.result!.orangeTiles).toBe(m.scoreCounts().total);
  });

  it('even if a dev tool paints a base, it still does not count', () => {
    const m = new Match({ bot: false });
    for (let i = 0; i < m.grid.size; i++) m.grid.setTile(i, TEAM.LETTUCE, 1);
    expect(m.scoreCounts().lettuce).toBe(m.scoreCounts().total);
  });
});

describe('Auto never stalls (v0.3.14 fix)', () => {
  it('keeps shooting for a whole 7-minute match, even after nearby tiles hide behind the base', () => {
    // fixed seed (was random each run, so it was flaky); late in the match, with
    // ~88% painted, walking to the last few enemy tiles can take a few seconds
    const m = new Match({ mode: 'auto', bot: false, seed: 3 });
    let t = 0, last = 0, gap = 0, prev = m.weapon.ammo;
    for (let i = 0; i < 420 * 30 && m.phase === 'running'; i++) {
      m.update(1 / 30); t += 1 / 30;
      if (m.weapon.ammo < prev) { gap = Math.max(gap, t - last); last = t; }
      if (m.player.table.phase !== 'none' || m.weapon.ammo <= 0) last = t;   // (v0.3.75: a trip to the reload table isn't a stall)
      prev = m.weapon.ammo;
    }
    expect(gap).toBeLessThan(WEAPONS.rapidGun.reloadTime + 5);   // reload pauses + walking to far tiles, never a stall
    // v0.3.25: one tile per hit (no splash) paints slower: ~66% alone in 7 min (was 75%+ with the 3x3 splash)
    // v0.3.75: ~57% — the trips to a reload table take time (Joshua: "would add some extra time but that's realistic")
    expect(m.percents().orange).toBeGreaterThan(50);
  });

  it('walks toward ground it can hit when everything close is behind a base', () => {
    const m = setup(1, 1); m.mode = 'auto';
    const lb = CONFIG.bases[1];
    for (let r = 0; r < CONFIG.grid.rows; r++) for (let c = 0; c < CONFIG.grid.cols; c++) m.grid.setCell(c, r, TEAM.ORANGE, 1);
    for (let r = lb.row; r < lb.row + lb.h; r++) m.grid.setCell(lb.col + lb.w, r, TEAM.LETTUCE, 1); // hidden behind the base
    for (let r = 40; r < 44; r++) for (let c = 40; c < 44; c++) m.grid.setCell(c, r, TEAM.LETTUCE, 1); // far away, in the open
    const p = cellCenter(lb.col - 3, lb.row + 3); m.commander.x = p.x; m.commander.y = p.y;
    run(m, 20);
    expect(m.grid.ownerAt(41, 41)).toBe(TEAM.ORANGE);
  });
});

describe('AI vs AI (v0.3.18 Lettuce bot)', () => {
  it('the bot spawns above the Lettuce base with the same commander, Rapid Gun and AI', () => {
    const m = new Match({ mode: 'auto' });
    expect(m.bot).not.toBeNull();
    expect(m.bot!.team).toBe(TEAM.LETTUCE);
    expect(m.bot!.control).toBe('auto');
    expect(m.bot!.weapon.magazine).toBe(m.player.weapon.magazine);
    expect(m.commanders.length).toBe(2);
    expect(cellAt(m.bot!.entity.x, m.bot!.entity.y).col).toBe(CONFIG.bases[1].col + 3);
  });

  it('a full 7-minute Auto vs Auto match: both keep painting, nobody stalls, a fair fight', () => {
    const m = new Match({ mode: 'auto' });
    m.autoDeploy[TEAM.ORANGE] = true;   // v0.3.29: fair = both sides deploy equipment (the player's side does by hand)
    const gaps = [0, 0], last = [0, 0], prev = [30, 30];
    let t = 0;
    while (m.phase === 'running') {
      m.update(1 / 30); t += 1 / 30;
      m.commanders.forEach((c, k) => {
        if (c.weapon.ammo < prev[k]) { gaps[k] = Math.max(gaps[k], t - last[k]); last[k] = t; }
        if (c.table.phase !== 'none' || c.weapon.ammo <= 0) last[k] = t;   // (v0.3.75: a trip to the reload table isn't a stall)
        prev[k] = c.weapon.ammo;
      });
    }
    expect(m.result).not.toBeNull();
    expect(gaps[0]).toBeLessThan(WEAPONS.rapidGun.reloadTime + 3);
    expect(gaps[1]).toBeLessThan(WEAPONS.rapidGun.reloadTime + 3);
    const p = m.percents();
    expect(p.orange + p.lettuce + p.neutral).toBe(100);
    expect(Math.min(p.orange, p.lettuce)).toBeGreaterThan(20);   // neither side is wiped out by a bug
    expect(m.grid.verifyCounts()).toBe(true);
    console.log('AI vs AI result:', p, m.result!.winner);
  });
});

describe('front-line targeting (v0.3.19)', () => {
  it('picks random enemy tiles that touch its own colour', () => {
    const m = new Match({ mode: 'semi', bot: false, seed: 42 });
    const seen = new Set<number>();
    for (let k = 0; k < 40; k++) {
      const i = m.randomFrontTile(TEAM.ORANGE, m.commander.x, m.commander.y, 20);
      expect(i).toBeGreaterThanOrEqual(0);
      const c = i % m.grid.cols, r = (i / m.grid.cols) | 0;
      expect(m.grid.owner[i]).toBe(TEAM.LETTUCE);
      const touches = [[c - 1, r], [c + 1, r], [c, r - 1], [c, r + 1]].some(([x, y]) => m.grid.ownerAt(x, y) === TEAM.ORANGE);
      expect(touches).toBe(true);
      seen.add(i);
    }
    expect(seen.size).toBeGreaterThan(10);   // really spread out, not one tile
  });

  it('AI vs AI contests the whole front line, not one corner', () => {
    const m = new Match({ mode: 'auto', seed: 3 });
    const start = m.grid.owner.slice(), rowsTouched = new Set<number>();
    while (m.phase === 'running') {
      m.update(1 / 30);
      if (m.ticks % 30 === 0) for (let i = 0; i < m.grid.size; i++) if (m.grid.owner[i] !== start[i]) rowsTouched.add((i / m.grid.cols) | 0);
    }
    // v0.3.25: with one tile per hit the front moves much less than with the 3x3 splash (was 60%+)
    expect(rowsTouched.size).toBeGreaterThan(m.grid.rows * 0.4);   // still fighting along a big part of the map
  });
});

describe('random wait between shots (v0.3.19, off for the Rapid Gun since v0.3.25)', () => {
  // the Rapid Gun fires at one steady rate now; the spread still works for
  // weapons that set fireJitter (checked here with the dev override)
  afterEach(() => { WEAPONS.rapidGun.fireJitter = RAPID0.fireJitter; WEAPONS.rapidGun.fireInterval = RAPID0.fireInterval; });

  it('the Rapid Gun: always exactly 0.25 s, near the base too', async () => {
    const { Weapon } = await import('../src/sim/weapon');
    const w = new Weapon('rapidGun');
    for (let i = 0; i < 50; i++) {
      w.ammo = 10; w.consume(i % 2 === 0, false);
      expect(w.cooldown).toBe(0.25);
    }
  });

  it('a weapon with spread 0.5 waits 0.25, 0.30 … 0.75 s around 0.5 s', async () => {
    const { Weapon } = await import('../src/sim/weapon');
    WEAPONS.rapidGun.fireJitter = 0.5; WEAPONS.rapidGun.fireInterval = 0.5;
    const w = new Weapon('rapidGun'), seen = new Set<number>();
    let sum = 0, n = 0;
    for (let i = 0; i < 4000; i++) { w.ammo = 10; w.consume(false, false); seen.add(w.cooldown); sum += w.cooldown; n++; }
    expect([...seen].sort((a, b) => a - b)).toEqual([0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75]);
    expect(sum / n).toBeCloseTo(0.5, 1);
  });
});

describe('painting patterns (v0.3.21)', () => {
  it('every pattern picks a reachable front-line tile, 3+ tiles from its last pick', async () => {
    const { PAINT_PATTERNS, PatternState, pickByPattern } = await import('../src/sim/patterns');
    for (const p of PAINT_PATTERNS) {
      const m = new Match({ bot: false, seed: 5 });
      const st = new PatternState(); st.lock = p; st.tick(m, 0);
      let last: number[] | null = null;
      for (let k = 0; k < 6; k++) {
        const i = pickByPattern(m, st, TEAM.ORANGE, m.commander.x, m.commander.y, 20);
        expect(i, p).toBeGreaterThanOrEqual(0);
        expect(m.grid.owner[i]).toBe(TEAM.LETTUCE);
        expect(m.clearShot(m.commander.x, m.commander.y, i, TEAM.ORANGE)).toBe(true);   // (v0.3.44: from inside its own base)
        const c = i % m.grid.cols, r = (i / m.grid.cols) | 0;
        if (last && p !== 'loose') expect(Math.max(Math.abs(c - last[0]), Math.abs(r - last[1])), p).toBeGreaterThan(2);
        last = [c, r];
      }
    }
  });

  it('stripes sweep in order down (or up) the front', async () => {
    const { PatternState, pickByPattern } = await import('../src/sim/patterns');
    const m = new Match({ bot: false, seed: 5 });
    const st = new PatternState(); st.lock = 'stripes'; st.tick(m, 0); st.sweepDir = 1; st.diagonal = false;
    const rows: number[] = [];
    for (let k = 0; k < 5; k++) rows.push((pickByPattern(m, st, TEAM.ORANGE, m.commander.x, m.commander.y, 20) / m.grid.cols) | 0);
    // works the nearest stretch: goes down it in order, then turns round (at most once here)
    expect(rows[1]).toBeGreaterThan(rows[0]);
    let turns = 0;
    for (let k = 2; k < rows.length; k++) if (Math.sign(rows[k] - rows[k - 1]) !== Math.sign(rows[k - 1] - rows[k - 2])) turns++;
    expect(turns).toBeLessThanOrEqual(1);
  });

  it('mixed: each side switches to a different pattern about once a minute', () => {
    const m = new Match({ mode: 'auto', seed: 9 });
    const seen = [new Set<string>(), new Set<string>()];
    let switches = 0, prev = m.player.ai.paint.pattern;
    for (let i = 0; i < 30 * 360; i++) {
      m.update(1 / 30);
      m.commanders.forEach((c, k) => seen[k].add(c.ai.paint.pattern));
      if (m.player.ai.paint.pattern !== prev) { switches++; prev = m.player.ai.paint.pattern; }
    }
    expect(switches).toBeGreaterThanOrEqual(4);   // 6 minutes, a switch every 45–75 s
    expect(switches).toBeLessThanOrEqual(9);
    expect(seen[0].size).toBeGreaterThanOrEqual(3);
  });
});

describe('lerp + Perlin (v0.3.23)', () => {
  it('Perlin noise: same seed = same values, and nearby points stay close (smooth)', async () => {
    const { Perlin } = await import('../src/sim/noise');
    const a = new Perlin(42), b = new Perlin(42), c = new Perlin(43);
    let maxStep = 0, maxAbs = 0, diff = 0;
    for (let k = 0; k < 500; k++) {
      const x = k * 0.01, v = a.noise3(x, 1.3, 0.7);
      expect(v).toBe(b.noise3(x, 1.3, 0.7));
      if (k) maxStep = Math.max(maxStep, Math.abs(v - a.noise3(x - 0.01, 1.3, 0.7)));
      maxAbs = Math.max(maxAbs, Math.abs(v));
      diff += Math.abs(v - c.noise3(x, 1.3, 0.7));
    }
    expect(maxStep).toBeLessThan(0.05);   // 1% of a cell → tiny change: smooth
    expect(maxAbs).toBeLessThanOrEqual(1.01);
    expect(diff).toBeGreaterThan(1);      // a different seed gives different noise
  });

  it('by hand, GDM\'s pace: a full push walks, then jogs, runs and sprints; let go, she slows to a stop (v0.3.98)', () => {
    const m = setup(1, 1); m.mode = 'manual'; m.collisionMode = 'off';
    const p = m.player, e = p.entity;
    const speedOver = (steps: number) => { const y0 = e.y; for (let k = 0; k < steps; k++) m.update(1 / 30); return Math.abs(e.y - y0) / (steps / 30) / U; };
    p.moveX = 0; p.moveY = -1;
    expect(speedOver(1)).toBeLessThan(0.5);                      // still speeding up (6 m/s a second)
    expect(p.pace.name).toBe('WALK');
    speedOver(75);                                               // 2.5 s at the edge
    expect(p.pace.name).toBe('SPRINT');
    expect(speedOver(3)).toBeGreaterThan(5.5);                   // 6.05 m/s
    p.moveY = 0;
    expect(speedOver(1)).toBeGreaterThan(0);                     // slows (9 m/s a second)…
    speedOver(30);
    expect(speedOver(3)).toBe(0);                                // …then stops
  });

  it('smooth drawing blends between the last two sim steps', () => {
    const m = setup(1, 1); m.mode = 'manual';
    const p = m.player, e = p.entity;
    p.moveY = -1;
    for (let k = 0; k < 10; k++) m.update(1 / 30);
    m.update(0.5 / 30);   // half a step left over
    const d = m.drawPos(e);
    expect(d.y).toBeLessThan(e.py! + 1e-6);
    expect(d.y).toBeGreaterThan(e.y - 1e-6);
    TUNING.smoothDraw = 0;
    expect(m.drawPos(e)).toEqual({ x: e.x, y: e.y });
    TUNING.smoothDraw = 1;
  });
});

describe('the playbook (v0.3.24)', () => {
  /** AI vs AI match a little way in, with the coach ready to re-read the game. */
  function aiMatch(seconds = 3) {
    const m = new Match({ mode: 'auto', seed: 11 });
    run(m, seconds);
    return m;
  }
  const recall = (m: Match) => { m.player.ai.coach.since = -99; (m.player.ai.coach as any).timer = 0; m.update(1 / 30); return m.player.ai.coach.play; };

  it('fast break 🏀: called the moment the enemy starts a reload', () => {
    const m = aiMatch();
    const bw = m.bot!.weapon; bw.ammo = 0; bw.reloadLeft = 4;
    m.bot!.entity.x = m.player.entity.x + 20 * CONFIG.grid.tile; m.bot!.entity.y = m.player.entity.y - 10 * CONFIG.grid.tile;   // within 40 tiles
    m.player.weapon.ammo = 30;
    expect(recall(m)).toBe('fastbreak');
    const call = m.player.ai.coach.call;
    expect(call.backOff).toBeLessThan(0);   // dares closer
  });

  it('press ⏩ when behind late, prevent defense ⏱️ when ahead late', () => {
    const m = aiMatch();
    m.timeLeft = m.duration * 0.2;
    // Lettuce way ahead
    for (let i = 0; i < m.grid.size; i++) if (!m.locked[i] && (i % m.grid.cols) > 25) m.grid.setTile(i, TEAM.LETTUCE, 1);
    expect(recall(m)).toBe('press');
    for (let i = 0; i < m.grid.size; i++) if (!m.locked[i] && (i % m.grid.cols) < 35) m.grid.setTile(i, TEAM.ORANGE, 1);
    m.player.ai.coach.play = 'standard';
    expect(recall(m)).toBe('prevent');
    expect(m.player.ai.coach.call.backOff).toBeGreaterThan(0);   // keeps extra room
  });

  it('zone defense 🧱 when the enemy is stealing tiles near our base', () => {
    const m = aiMatch();
    const home = m.baseOf(TEAM.ORANGE);
    for (let k = 0; k < 8; k++) m.flips.push({ x: home.x + 60 + k * 14, y: home.y - 80, team: TEAM.LETTUCE, t: m.elapsed });
    // (enough for zone, not for man-to-man)
    expect(recall(m)).toBe('zone');
    const f = m.player.ai.coach.call.focus!;
    expect(Math.hypot(f.x - home.x, f.y - home.y) / CONFIG.grid.tile).toBeLessThan(25);
  });

  it('flank 🏈 when the enemy commander is right there', () => {
    const m = aiMatch();
    const e = m.bot!.entity, c = m.player.entity;
    e.x = c.x + 8 * CONFIG.grid.tile; e.y = c.y;
    const p = recall(m);
    expect(p).toBe('flank');
    const g = m.player.ai.coach.call.goal!;
    expect(Math.hypot(g.x - e.x, g.y - e.y)).toBeGreaterThan(Math.hypot(c.x - e.x, c.y - e.y));   // away from them
  });

  it('commitment: a play is held for a while instead of flip-flopping', () => {
    const m = aiMatch();
    const coach = m.player.ai.coach;
    coach.play = 'man'; coach.since = m.elapsed;
    // man-to-man still makes sense (they've been taking tiles, far from our base),
    // so standard (30) can't take over a fresh play straight away
    const far = m.baseOf(TEAM.LETTUCE);
    for (let k = 0; k < 10; k++) m.flips.push({ x: far.x - 200 - k * 14, y: far.y + 200, team: TEAM.LETTUCE, t: m.elapsed });
    for (let k = 0; k < 20; k++) m.update(1 / 30);
    expect(['man', 'fastbreak']).toContain(coach.play);
  });

  it('a locked play stays (dev menu / tests)', () => {
    const m = aiMatch();
    m.player.ai.coach.lock = 'cut';
    run(m, 2);
    expect(m.player.ai.coach.play).toBe('cut');
  });

  it('the coach beats "standard only" over a few full matches (old splash weapon)', () => {
    // v0.3.25: with the Rapid Gun (one tile per hit, same steady rate for both)
    // every shot trades 1-for-1, so NO strategy can change the score and most
    // matches are draws. The coach is checked with the old 3x3-splash weapon,
    // where where you paint matters.
    Object.assign(WEAPONS.rapidGun, { magazine: 30, fireInterval: 0.5, fireIntervalAtBase: 0.3, fireJitter: 0.5, splash: 1 });
    const ot = CONFIG.rules.overtime; CONFIG.rules.overtime = false;   // biggest share wins (pre-v0.3.27 rule)
    // (v0.3.83/84: the coach as it was when this was measured: no area stay, 5 s plays and aims)
    const tn = { stayMin: TUNING.stayMin, stayMax: TUNING.stayMax, playMin: TUNING.playMin, thinkEvery: TUNING.thinkEvery };
    Object.assign(TUNING, { stayMin: 0, stayMax: 0, playMin: 5, thinkEvery: 5 });
    onTestFinished(() => { WEAPONS.rapidGun = { ...RAPID0 }; CONFIG.rules.overtime = ot; Object.assign(TUNING, tn); });
    let coach = 0, std = 0;
    for (let s = 1; s <= 3; s++) {
      const m = new Match({ mode: 'auto', seed: 500 + s });
      m.bot!.ai.coach.lock = 'standard';
      m.autoDeploy[TEAM.LETTUCE] = false;   // commanders only (equipment is tested separately)
      for (const c of m.commanders) c.weapon.needsTable = false;   // (v0.3.75: the old self-reload, so this compares coaching only — the 30-ball splash gun would otherwise walk to a table every 15 s)
      while (m.phase === 'running') m.update(1 / 30);
      if (m.result!.winner === 'orange') coach++; else std++;
    }
    expect(coach).toBeGreaterThanOrEqual(2);
  });
});

describe('tactical avoidance + corridors (v0.3.25)', () => {
  /** Orange in Auto at its own side; a Lettuce commander `tiles` away up the field, both on their own colour. */
  function pair(tiles: number, mode: 'auto' | 'semi' = 'auto') {
    const m = new Match({ mode, seed: 21 });
    m.autoDeploy[TEAM.LETTUCE] = false;   // just the two characters
    const T = CONFIG.grid.tile, o = m.commanders[0], l = m.commanders[1];
    // orange half is cols 0–29: stand both well inside orange's colour column-wise, but the
    // bot needs its own colour: repaint a pad for it
    const a = cellCenter(15, 90), b = cellCenter(15, 90 - tiles);
    for (let c = 12; c <= 18; c++) for (let r = 87 - tiles; r <= 93 - tiles; r++) m.grid.setCell(c, r, TEAM.LETTUCE, 1);
    o.entity.x = o.mover.x = a.x; o.entity.y = o.mover.y = a.y;
    l.entity.x = l.mover.x = b.x; l.entity.y = l.mover.y = b.y;
    l.control = 'manual'; l.moveX = l.moveY = 0;      // the enemy stands still
    return { m, o, l, T, apart: () => Math.hypot(o.entity.x - l.entity.x, o.entity.y - l.entity.y) / T };
  }

  it('an enemy unit inside avoidStart → the AI walks away until avoidUntil, still shooting', () => {
    const { m, o, apart } = pair(10);
    o.ai.avoidance = { on: true, start: 14, until: 20, strength: 1 };
    const ammo0 = o.weapon.ammo;
    let sawAvoid = false, most = 0;
    // v0.3.29: characters are no longer shot at, so after getting clear it may
    // walk back in to paint the enemy's ground — check how far it got away
    for (let i = 0; i < 30 * 6; i++) { m.update(1 / 30); if (o.ai.state === 'avoid') sawAvoid = true; most = Math.max(most, apart()); }
    expect(sawAvoid).toBe(true);
    expect(most).toBeGreaterThanOrEqual(17.5);
    expect(o.weapon.ammo + (o.weapon.reloading ? WEAPONS.rapidGun.magazine : 0)).toBeLessThan(ammo0 + (o.weapon.reloading ? WEAPONS.rapidGun.magazine : 0));   // kept firing
  });

  it('soft zone (airplane style): a gentle nudge away grows as they close in, without switching to avoid', () => {
    const near = pair(16), far = pair(24);
    for (const p of [near, far]) p.o.ai.avoidance = { on: true, start: 12, until: 28, strength: 1 };
    const d0n = near.apart(), d0f = far.apart();
    run(near.m, 1.5); run(far.m, 1.5);
    expect(near.o.ai.state).not.toBe('avoid');
    expect(near.apart() - d0n).toBeGreaterThan(far.apart() - d0f);   // closer = pushed away harder
    expect(near.apart()).toBeGreaterThan(d0n);
  });

  it('a unit can ignore avoidance completely', () => {
    const { m, o } = pair(10);
    o.ai.avoidance = { on: false };
    for (let i = 0; i < 30 * 3; i++) { m.update(1 / 30); expect(o.ai.state).not.toBe('avoid'); }
  });

  it('Semi-Auto never moves the player (avoidance is AI movement only)', () => {
    const { m, o } = pair(8, 'semi');
    o.ai.avoidance = { on: true, start: 20, until: 30, strength: 2 };
    const x0 = o.entity.x, y0 = o.entity.y;
    run(m, 3);
    expect(o.entity.x).toBe(x0); expect(o.entity.y).toBe(y0);
    expect(o.ai.state).not.toBe('avoid');
  });

  it('v0.3.75: with an empty gun it walks away (to its reload table)', () => {
    const { m, o, apart } = pair(9);
    o.weapon.ammo = 0;
    const d0 = apart();
    run(m, 2);
    expect(o.table.phase === 'going' || o.table.phase === 'using').toBe(true);
    expect(apart()).not.toBeCloseTo(d0, 0);
  });

  it('corridors: walking toward enemy paint (Strict), it targets a tile its body would touch on the way', () => {
    const m = new Match({ mode: 'auto', bot: false, seed: 4 });
    const o = m.commanders[0], T = CONFIG.grid.tile;
    const p = cellCenter(26, ROW); o.entity.x = o.mover.x = p.x; o.entity.y = o.mover.y = p.y;
    const ai = o.ai as any;
    ai.move = { x: 1, y: 0 };                 // heading for the lettuce side (col 30+)
    const i = ai.corridorBlocker(m, o);
    expect(i).toBeGreaterThanOrEqual(0);
    const t = m.tileCenter(i);
    expect(Math.abs(t.y - p.y) / T).toBeLessThanOrEqual(2);   // inside the 3-tile-wide lane
    expect(t.x).toBeGreaterThan(p.x);                            // ahead, not behind
    // and it walks only once the lane is clear: paint the lane, now nothing blocks
    for (let c = 27; c <= 31; c++) for (let r = ROW - 2; r <= ROW + 2; r++) m.grid.setCell(c, r, TEAM.ORANGE, 1);
    expect(ai.corridorBlocker(m, o)).toBe(-1);
  });

  it('the AI never fires at targets beyond the Rapid Gun\'s effective range (20 tiles)', () => {
    const m = new Match({ mode: 'auto', bot: false, seed: 2 });
    const o = m.commanders[0], T = CONFIG.grid.tile;
    const before = o.weapon.ammo;
    o.autoTarget = null;
    (o.ai as any).think = () => ({ moveX: 0, moveY: 0, target: { x: o.entity.x, y: o.entity.y - 30 * T }, kind: 'tile' });
    run(m, 1);
    expect(o.weapon.ammo).toBe(before);           // 30 tiles away: holds fire
    (o.ai as any).think = () => ({ moveX: 0, moveY: 0, target: { x: o.entity.x, y: o.entity.y - 15 * T }, kind: 'tile' });
    run(m, 1);
    expect(o.weapon.ammo).toBeLessThan(before);   // 15 tiles: fires
  });
});
