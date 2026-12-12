import { describe, it, expect } from 'vitest';
import { Match } from '../src/sim/match';
import { CONFIG, TEAM, WEAPONS } from '../src/sim/config';
import { cellCenter } from '../src/sim/combat';

const run = (m: Match, sec: number) => { for (let i = 0; i < Math.round(sec * 30); i++) m.update(1 / 30); };
/** Orange's half is columns 0–29, Lettuce 30–59 (rows 0–127). No bot. */
const fresh = () => { const m = new Match({ bot: false, seed: 3 }); m.points[TEAM.ORANGE] = 20; m.points[TEAM.LETTUCE] = 20; return m; };
const ROW = 64;
/** Put the Orange commander on a tile, standing still, Manual. */
const stand = (m: Match, col: number, row: number) => { const p = cellCenter(col, row); m.commander.x = m.player.mover.x = p.x; m.commander.y = m.player.mover.y = p.y; };
/** Make a block of tiles one team's. */
const paint = (m: Match, c0: number, r0: number, c1: number, r1: number, team: 1 | 2) => { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) m.grid.setCell(c, r, team, 1); };

describe('4B.2a equipment damage (characters are immune)', () => {
  it('a Rapid Gun shot that reaches enemy equipment does its effective ATK in damage (v0.3.92: 1 at ATK 1) and is used up', () => {
    const m = fresh();
    paint(m, 26, ROW - 2, 33, ROW + 2, TEAM.ORANGE);            // clear Orange ground up to the turret
    paint(m, 32, ROW - 1, 33, ROW, TEAM.LETTUCE);               // the turret's own pad
    const t = m.equipment.place(TEAM.LETTUCE, 'rapidGunTurret', 32, ROW - 1)!;
    expect(t).not.toBeNull();
    t.weapon!.ammo = 0; t.weapon!.reloadLeft = 99;               // keep it quiet
    stand(m, 25, ROW);
    m.fire(1, 0); run(m, 0.5);
    expect(t.hp).toBe(80 - 1);
    expect(m.grid.ownerAt(34, ROW)).toBe(TEAM.LETTUCE);         // the shot stopped on the turret
    expect(t.st.taken).toBe(1);
  });

  it('characters are never damaged; v0.3.91 a shot stops on a body (people are solid) without hurting it', () => {
    const m = new Match({ seed: 5 });
    m.autoDeploy[TEAM.LETTUCE] = false;
    const bot = m.bot!; bot.control = 'manual';
    paint(m, 20, ROW - 3, 29, ROW + 3, TEAM.ORANGE);
    const b = cellCenter(27, ROW); bot.entity.x = bot.mover.x = b.x; bot.entity.y = bot.mover.y = b.y;
    stand(m, 22, ROW);
    m.stats[TEAM.ORANGE].atk = 1;
    m.fire(1, 0); run(m, 0.5);
    expect(m.grid.ownerAt(30, ROW)).not.toBe(TEAM.ORANGE);       // (v0.3.91: stopped on the Lettuce commander's body)
    expect(bot.entity.hp).toBeUndefined();
    expect(m.commander.hp).toBeUndefined();
  });

  it('friendly shots pass through friendly equipment without hurting it', () => {
    const m = fresh();
    const w = m.equipment.place(TEAM.ORANGE, 'shieldWall', 27, ROW - 1, 1)!;   // 1 x 3 across the row
    stand(m, 22, ROW);
    m.fire(1, 0); run(m, 0.5);
    expect(w.hp).toBe(250);
    expect(m.grid.ownerAt(30, ROW)).toBe(TEAM.ORANGE);
  });

  it('a shield wall soaks up enemy turret fire (and protects what is behind it)', () => {
    const m = fresh();
    const tur = m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 20, ROW - 1)!;
    tur.mode = 'equipment';
    paint(m, 22, ROW - 3, 31, ROW + 3, TEAM.ORANGE);
    paint(m, 30, ROW - 2, 31, ROW + 2, TEAM.LETTUCE);
    const wall = m.equipment.place(TEAM.LETTUCE, 'shieldWall', 30, ROW - 2, 1)!;   // 1 x 3
    expect(wall).not.toBeNull();
    run(m, 3);
    expect(wall.hp).toBeLessThan(250);
    expect(wall.st.taken).toBe(250 - wall.hp);
  });

  it('at 0 HP equipment shuts down: removed, slots freed, stats and the kill kept', () => {
    const m = fresh();
    const tur = m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 20, ROW - 1)!;
    const wall = m.equipment.place(TEAM.LETTUCE, 'shieldWall', 34, ROW - 1, 1)!;
    expect(m.equipment.slotsUsed(TEAM.LETTUCE)).toBe(1);
    m.equipment.damage(wall.uid, 249, tur.uid);
    expect(m.equipment.list).toContain(wall);
    m.equipment.damage(wall.uid, 10, tur.uid);
    expect(m.equipment.list).not.toContain(wall);
    expect(wall.gone).toMatchObject({ reason: 'destroyed', by: tur.uid });
    expect(m.equipment.slotsUsed(TEAM.LETTUCE)).toBe(0);
    expect(m.equipment.all).toContain(wall);
    expect(tur.st).toMatchObject({ damage: 250, kills: 1 });
    expect(m.equipment.events.some(e => e.type === 'down' && e.e === wall)).toBe(true);
    expect(m.report.destroyed[TEAM.LETTUCE].shieldWall).toBe(1);
    // its tiles are free again
    expect(m.equipment.occupied[m.grid.index(34, ROW)]).toBe(0);
  });

  it('equipment never damages friendly equipment', () => {
    const m = fresh();
    const a = m.equipment.place(TEAM.ORANGE, 'shieldWall', 20, ROW, 0)!;
    const c = m.equipment.place(TEAM.ORANGE, 'cannon', 22, ROW + 2)!;
    expect(c).not.toBeNull();
    run(m, 6);
    expect(a.hp).toBe(250);
  });
});

describe('4B.3b Cannon', () => {
  it('stats from the spec', () => {
    const s = WEAPONS.cannon;
    expect([s.status, s.cost, s.slots, s.hp, s.atk, s.splash, s.damage, s.fireInterval, s.magazine, s.reloadTime, s.range, s.footW, s.footH])
      .toEqual(['live', 5, 2, 150, 3, 1, 30, 3, 6, 8, 25, 3, 3]);
  });

  it('a shell lands on its aim point: ATK 3 on every tile of the 3 x 3 blast (tile HP 3 flips)', () => {
    const m = fresh();
    m.setTileHp(TEAM.LETTUCE, 3, true);
    const c = m.equipment.place(TEAM.ORANGE, 'cannon', 18, ROW - 1)!;   // 20 tiles from the aim point (range 25)
    const target = m.grid.index(40, ROW);
    // force the aim: fire one shell by hand
    const t = m.tileCenter(target);
    m.spawnShot(TEAM.ORANGE, c.x, c.y, t.x - c.x, t.y - c.y, m.defs.cannon, c.uid, Math.hypot(t.x - c.x, t.y - c.y));
    c.weapon!.ammo = 0; c.weapon!.reloadLeft = 99;
    run(m, 1);
    for (let r = ROW - 1; r <= ROW + 1; r++) for (let col = 39; col <= 41; col++) expect(m.grid.ownerAt(col, r)).toBe(TEAM.ORANGE);
    expect(m.grid.ownerAt(37, ROW)).toBe(TEAM.LETTUCE);          // flew OVER the tiles on the way
    expect(m.grid.ownerAt(32, ROW)).toBe(TEAM.LETTUCE);
    expect(c.st.tiles).toBe(9);
  });

  it('its effective ATK (v0.3.92: 3 at ATK 1) to EACH enemy gear in the blast, once per blast; friendly gear unhurt; characters unhurt', () => {
    const m = fresh();
    const c = m.equipment.place(TEAM.ORANGE, 'cannon', 18, ROW - 1)!;   // 20 tiles from the aim point (range 25)
    c.weapon!.ammo = 0; c.weapon!.reloadLeft = 99;
    const a = m.equipment.place(TEAM.LETTUCE, 'shieldWall', 38, ROW - 1, 0)!;   // row 63, cols 38–40
    const b = m.equipment.place(TEAM.LETTUCE, 'shieldWall', 38, ROW + 1, 0)!;   // row 65
    const t = m.tileCenter(m.grid.index(39, ROW));
    m.spawnShot(TEAM.ORANGE, c.x, c.y, t.x - c.x, t.y - c.y, m.defs.cannon, c.uid, Math.hypot(t.x - c.x, t.y - c.y));
    run(m, 1);
    expect(a.hp).toBe(250 - 3);
    expect(b.hp).toBe(250 - 3);
    expect(c.st.damage).toBe(6);
  });

  it('can be deployed from its card (3 x 3, 2 slots, 5 ϟ) and fires by itself', () => {
    const m = fresh();
    const c = m.equipment.place(TEAM.ORANGE, 'cannon', 18, ROW)!;
    expect([c.w, c.h, c.slots, m.points[TEAM.ORANGE]]).toEqual([3, 3, 2, 15]);
    const before = m.grid.counts[TEAM.ORANGE];
    run(m, 4);
    expect(c.st.shots).toBeGreaterThan(0);
    expect(m.grid.counts[TEAM.ORANGE]).toBeGreaterThan(before + 5);
  });
});

describe('4B.3a Capture Energy', () => {
  it('+0.1 per converted tile (passive income tracked separately), capped at the maximum', () => {
    const m = fresh();
    m.points[TEAM.ORANGE] = 0;
    stand(m, 25, ROW);
    m.stats[TEAM.ORANGE].atk = 5;                 // flips 5 tiles in a row
    m.fire(1, 0);
    run(m, 0.3);
    expect(m.painted[TEAM.ORANGE]).toBeGreaterThan(0);
    expect(m.report.capture[TEAM.ORANGE]).toBeCloseTo(m.painted[TEAM.ORANGE] * 0.1, 5);
    expect(m.report.passive[TEAM.ORANGE]).toBeCloseTo(9 / 30, 5);
    m.points[TEAM.ORANGE] = m.pointCap;
    expect(m.gainCaptureEnergy(TEAM.ORANGE, 10)).toBe(0);    // full: nothing added
  });

  it('nothing for partial damage, base tiles or equipment hits; recaptures count again', () => {
    const m = fresh();
    m.setTileHp(TEAM.LETTUCE, 3, true);
    stand(m, 25, ROW); m.points[TEAM.ORANGE] = 0;
    m.fire(1, 0); run(m, 0.3);                    // ATK 1 vs HP 3: cracks only
    expect(m.report.capture[TEAM.ORANGE]).toBe(0);
    const m2 = fresh(); m2.points[TEAM.ORANGE] = 0;
    m2.equipment.place(TEAM.LETTUCE, 'shieldWall', 30, ROW - 1, 1);
    stand(m2, 25, ROW); m2.fire(1, 0); run(m2, 0.3);
    expect(m2.report.capture[TEAM.ORANGE]).toBe(0);           // hit the wall, no tile
    // recapture: flip, lose it, flip it back
    const m3 = fresh(); m3.points[TEAM.ORANGE] = 0;
    stand(m3, 25, ROW); m3.fire(1, 0); run(m3, 0.3);
    const once = m3.report.capture[TEAM.ORANGE];
    m3.grid.setCell(30, ROW, TEAM.LETTUCE, 1);
    m3.reload = 0; m3.fire(1, 0); run(m3, 0.3);
    expect(m3.report.capture[TEAM.ORANGE]).toBeCloseTo(once * 2, 5);
  });

  it('can be switched off (dev) — then only passive income', () => {
    CONFIG.captureEnergy.on = false;
    try {
      const m = fresh(); m.points[TEAM.ORANGE] = 0;
      stand(m, 25, ROW); m.fire(1, 0); run(m, 0.3);
      expect(m.grid.ownerAt(30, ROW)).toBe(TEAM.ORANGE);
      expect(m.report.capture[TEAM.ORANGE]).toBe(0);
    } finally { CONFIG.captureEnergy.on = true; }
  });

  it('equipment tracks the tiles and energy it earned', () => {
    const m = fresh();
    const t = m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 24, ROW)!;
    m.points[TEAM.ORANGE] = 0;
    run(m, 2);
    expect(t.st.tiles).toBeGreaterThan(3);
    expect(t.st.energy).toBeCloseTo(t.st.tiles * 0.1, 5);
  });
});

describe('4B.2b collision', () => {
  it('fixed equipment blocks walking: you slide along it instead of passing through', () => {
    const m = fresh();
    m.collisionMode = 'off';
    const w = m.equipment.place(TEAM.ORANGE, 'shieldWall', 10, 60, 0)!;   // row 60, cols 10–12
    stand(m, 11, 63);
    m.moveX = 0.4; m.moveY = -1;                      // up and a little right, into the wall
    run(m, 1.5);
    const T = CONFIG.grid.tile, g = CONFIG.grid;
    const top = g.originY + w.row * T, bottom = top + T;
    const e = m.commander;
    // never inside the wall's box
    expect(e.y >= bottom + e.r - 0.01 || e.y <= top - e.r + 0.01 || e.x <= g.originX + w.col * T - e.r + 0.01 || e.x >= g.originX + (w.col + w.w) * T + e.r - 0.01).toBe(true);
    expect(e.x).toBeGreaterThan(cellCenter(11, 63).x + T);   // slid sideways along it
  });

  it('Auto walks round equipment in its way', () => {
    const m = new Match({ mode: 'auto', seed: 8, bot: false });
    m.collisionMode = 'off';
    m.points[TEAM.ORANGE] = 1000; (m as unknown as { pointCap: number }).pointCap = 1000;
    // far from the front (column 30) with a wall of shields between
    stand(m, 4, ROW);
    for (const r of [ROW - 7, ROW - 4, ROW - 1, ROW + 2, ROW + 5]) expect(m.equipment.place(TEAM.ORANGE, 'shieldWall', 8, r, 1)).not.toBeNull();
    run(m, 8);
    expect(m.commander.x).toBeGreaterThan(cellCenter(12, ROW).x);   // got round the wall toward the front
  });

  it('placement may not trap a character', () => {
    const m = fresh();
    m.points[TEAM.ORANGE] = 1000; (m as unknown as { pointCap: number }).pointCap = 1000;
    CONFIG.equipment.capacity = 20;
    try {
      stand(m, 15, 40);
      // box it in with walls, leaving the last side for the test
      expect(m.equipment.place(TEAM.ORANGE, 'shieldWall', 13, 37, 1)).not.toBeNull();   // left: col 13, rows 37–39
      expect(m.equipment.place(TEAM.ORANGE, 'shieldWall', 13, 40, 1)).not.toBeNull();   // rows 40–42
      expect(m.equipment.place(TEAM.ORANGE, 'shieldWall', 17, 37, 1)).not.toBeNull();   // right: col 17
      expect(m.equipment.place(TEAM.ORANGE, 'shieldWall', 17, 40, 1)).not.toBeNull();
      expect(m.equipment.place(TEAM.ORANGE, 'shieldWall', 14, 36, 0)).not.toBeNull();   // top: row 36, cols 14–16
      expect(m.equipment.placeError(TEAM.ORANGE, 'shieldWall', 14, 43, 0)).toBe('Would trap a character');
      expect(m.equipment.place(TEAM.ORANGE, 'shieldWall', 14, 43, 0)).toBeNull();
    } finally { CONFIG.equipment.capacity = 10; }
  });

  it('movable-equipment collision is configuration data (no movable gear yet)', () => {
    expect(CONFIG.equipment.movable).toEqual({ blocks: true, flying: false });
  });
});

describe('4B.2c targeting modes and management', () => {
  function duel(mode: 'paint' | 'equipment' | 'balanced') {
    const m = fresh();
    paint(m, 22, ROW - 4, 33, ROW + 4, TEAM.ORANGE);
    paint(m, 32, ROW - 1, 33, ROW, TEAM.LETTUCE);
    const mine = m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 24, ROW - 1)!;
    const foe = m.equipment.place(TEAM.LETTUCE, 'rapidGunTurret', 32, ROW - 1)!;
    foe.weapon!.ammo = 0; foe.weapon!.reloadLeft = 99;
    mine.mode = mode;
    run(m, 2);
    return { mine, foe };
  }
  it('Paint never targets equipment', () => { const { foe, mine } = duel('paint'); expect(mine.targetUid).toBe(0); expect(foe.hp).toBe(80); });
  it('Equipment goes for enemy gear in reach', () => { const { foe, mine } = duel('equipment'); expect(mine.targetUid).toBe(foe.uid); expect(foe.hp).toBeLessThan(80); });
  it('Balanced (the default) goes for an enemy attacker in range', () => {
    expect(CONFIG.targeting.defaultMode).toBe('balanced');
    const { foe } = duel('balanced'); expect(foe.hp).toBeLessThan(80);
  });

  it('retire: frees the slots, no refund', () => {
    const m = fresh();
    const t = m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 20, ROW)!;
    const pts = m.points[TEAM.ORANGE];
    expect(m.equipment.retire(t.uid)).toBe(true);
    expect(m.points[TEAM.ORANGE]).toBe(pts);
    expect(m.equipment.slotsUsed(TEAM.ORANGE)).toBe(0);
    expect(t.gone?.reason).toBe('retired');
  });

  it('the coach picks a commander targeting mode and holds it (no flip-flopping)', () => {
    const m = new Match({ mode: 'auto', seed: 2 });
    m.autoDeploy[TEAM.ORANGE] = true;
    const seen: { t: number; mode: string }[] = [];
    let last = '';
    while (m.elapsed < 240) { m.update(1 / 30); const md = m.player.targetMode; if (md !== last) { seen.push({ t: m.elapsed, mode: md }); last = md; } }
    for (let i = 2; i < seen.length; i++) expect(seen[i].t - seen[i - 1].t).toBeGreaterThanOrEqual(9.9);   // [0] = the starting mode
  });
});

describe('4B.3c AI equipment strategy (same rules for both sides)', () => {
  it('deploys turrets, shields and cannons, never over capacity, retires at most once per 20 s', () => {
    const m = new Match({ mode: 'auto', seed: 4 });
    m.autoDeploy[TEAM.ORANGE] = true;
    let maxSlots = 0;
    const retires: number[] = [];
    const orig = m.equipment.retire.bind(m.equipment);
    m.equipment.retire = (uid: number) => { const e = m.equipment.get(uid); if (e?.team === TEAM.LETTUCE) retires.push(m.elapsed); return orig(uid); };
    while (m.phase === 'running') { m.update(1 / 30); maxSlots = Math.max(maxSlots, m.equipment.slotsUsed(TEAM.LETTUCE), m.equipment.slotsUsed(TEAM.ORANGE)); }
    expect(maxSlots).toBeLessThanOrEqual(CONFIG.equipment.capacity);
    const d = m.report.deployed;
    expect((d[1].rapidGunTurret ?? 0) + (d[2].rapidGunTurret ?? 0)).toBeGreaterThan(2);
    expect((d[1].cannon ?? 0) + (d[2].cannon ?? 0)).toBeGreaterThan(0);
    for (let i = 1; i < retires.length; i++) expect(retires[i] - retires[i - 1]).toBeGreaterThanOrEqual(19.9);
  });
});
