/* Simulation tests: prove the TypeScript port behaves like v0.2.1.
   Run with:  npm test */
import { describe, it, expect } from 'vitest';
import { CONFIG, TEAM } from '../src/sim/config';
import { TileGrid } from '../src/sim/grid';
import { Match } from '../src/sim/match';
import { Scenarios } from '../src/sim/scenarios';
import { SpatialHash } from '../src/sim/spatial';

describe('TileGrid', () => {
  it('is 60 x 128 = 7,680 tiles', () => {
    const g = new TileGrid(CONFIG.grid.cols, CONFIG.grid.rows);
    expect(g.size).toBe(7680);
  });

  it('starts exactly 50/50 with Orange on the left', () => {
    const g = new TileGrid(60, 128);
    g.fillStartSplit(1);
    expect(g.counts).toEqual([0, 3840, 3840]);
    expect(g.ownerAt(0, 0)).toBe(TEAM.ORANGE);
    expect(g.ownerAt(29, 127)).toBe(TEAM.ORANGE);
    expect(g.ownerAt(30, 0)).toBe(TEAM.LETTUCE);
    expect(g.ownerAt(59, 127)).toBe(TEAM.LETTUCE);
    expect(g.verifyCounts()).toBe(true);
  });

  it('keeps running counts correct through random edits', () => {
    const g = new TileGrid(60, 128);
    g.fillStartSplit(1);
    Scenarios.scatter(g, 0.3, 42);
    for (let k = 0; k < 2000; k++) g.setTile((k * 7919) % g.size, (k % 3) as 0 | 1 | 2, 1);
    expect(g.verifyCounts()).toBe(true);
  });

  it('reports only changed tiles as dirty', () => {
    const g = new TileGrid(60, 128);
    g.fillStartSplit(1);
    g.consumeDirty(() => {});                // clear the full repaint
    g.setCell(5, 5, TEAM.LETTUCE, 1);
    g.setCell(5, 5, TEAM.LETTUCE, 1);        // no change → not listed twice
    let seen: number[] | null = null;
    g.consumeDirty((all, list) => { expect(all).toBe(false); seen = list; });
    expect(seen).toEqual([5 * 60 + 5]);
  });
});

describe('Scenarios', () => {
  it('frontLine gives Orange exactly the requested share', () => {
    const g = new TileGrid(60, 128);
    for (const share of [0, 0.25, 0.5, 0.65, 1]) {
      Scenarios.frontLine(g, share, 0.6, 11);
      expect(g.counts[TEAM.ORANGE]).toBe(Math.round(share * g.size));
      expect(g.verifyCounts()).toBe(true);
    }
  });
});

describe('Match', () => {
  it('starts at 7:00, 50% – 50%, 5 points of 20', () => {
    const m = new Match({ bot: false });
    expect(m.snapshot()).toMatchObject({ time: 420, orange: 50, lettuce: 50, points: 5, cap: 20, phase: 'running' });
  });

  it('has two 6 x 6 bases near the bottom of each half', () => {
    const m = new Match({ bot: false });
    const [o, l] = m.bases;
    expect([o.team, o.w, o.h, o.col]).toEqual([TEAM.ORANGE, 6, 6, 12]);
    expect([l.team, l.w, l.h, l.col]).toEqual([TEAM.LETTUCE, 6, 6, 42]);
    expect(o.row! + o.h!).toBeLessThanOrEqual(CONFIG.grid.rows);
    expect(o.x).toBeLessThan(CONFIG.grid.originX + 30 * 14);
    expect(l.x).toBeGreaterThan(CONFIG.grid.originX + 30 * 14);
  });

  it('counts down on a fixed timestep and ends on time', () => {
    const m = new Match({ duration: 3, bot: false });
    let result: unknown = null;
    m.onEnd(r => (result = r));
    for (let i = 0; i < 60; i++) m.update(1 / 60);     // 1 real second
    expect(m.ticks).toBe(30);
    expect(m.snapshot().time).toBe(2);
    // v0.3.27: nobody has 51% at the buzzer → overtime, then a draw after maxOvertime
    for (let i = 0; i < 200; i++) m.update(1 / 60);
    expect(m.phase).toBe('running');
    expect(m.overtime).toBe(true);
    expect(m.snapshot().overtime).toBe(true);
    for (let i = 0; i < (CONFIG.rules.maxOvertime + 1) * 60; i++) m.update(1 / 60);
    expect(m.phase).toBe('ended');
    expect(result).toMatchObject({ reason: 'overtime', winner: 'draw', orange: 50, lettuce: 50 });
  });

  it('with overtime off, a 50/50 match ends on time as a draw (old rule)', () => {
    const saved = CONFIG.rules.overtime; CONFIG.rules.overtime = false;
    try {
      const m = new Match({ duration: 2, bot: false });
      for (let i = 0; i < 200; i++) m.update(1 / 60);
      expect(m.result).toMatchObject({ reason: 'time', winner: 'draw' });
    } finally { CONFIG.rules.overtime = saved; }
  });

  it('does not advance while paused', () => {
    const m = new Match({ bot: false });
    m.paused = true;
    m.update(0.2);
    expect(m.timeLeft).toBe(420);
  });

  it('declares the bigger team the winner', () => {
    const m = new Match({ bot: false });
    Scenarios.frontLine(m.grid, 0.65, 0.6, 11);
    m.end('surrender');
    expect(m.result).toMatchObject({ winner: 'orange', reason: 'surrender' });
    // one decimal (v0.3.20), adding up to exactly 100
    expect(Math.round(m.result!.orange)).toBe(65);
    expect(m.result!.orange * 10 % 1).toBe(0);
    expect(m.result!.orange + m.result!.lettuce).toBeCloseTo(100, 6);
  });
});

describe('SpatialHash', () => {
  it('finds nearby entities and not far ones', () => {
    const h = new SpatialHash<{ x: number; y: number; r: number; id: string }>(112);
    const a = { x: 100, y: 100, r: 10, id: 'a' }, b = { x: 900, y: 1800, r: 10, id: 'b' };
    h.insert(a); h.insert(b);
    const found: string[] = [];
    h.query(120, 110, 30, e => found.push(e.id));
    expect(found).toEqual(['a']);
    a.x = 880; a.y = 1790; h.update(a);
    found.length = 0;
    h.query(890, 1795, 30, e => found.push(e.id));
    expect(found.sort()).toEqual(['a', 'b']);
  });
});
