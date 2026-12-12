/* v0.3.87 Stage 1 of 2v2 (Trello 03.01): the roster in the game rules. 1v1 stays as it was; 2v2 has two competitors a
 * team, each with its own weapon, ammo, table trips, movement and AI, sharing their team's energy, ground and slots;
 * you switch which of yours you control; the AI teammates keep to their lanes and leave each other's reload table. */
import { describe, it, expect } from 'vitest';
import { Match } from '../src/sim/match';
import { DRIVE } from '../src/sim/commander';
import { TEAM, CONFIG } from '../src/sim/config';
import { snapshot, restore } from '../src/sim/snapshot';

const DT = 1 / 30;

describe('roster', () => {
  it('1v1 is as it was: you (orange-1) and one opponent (lettuce-1)', () => {
    const m = new Match({ mode: 'manual', seed: 1 });
    expect(m.format).toBe('1v1');
    expect(m.commanders.map(c => c.id)).toEqual(['orange-1', 'lettuce-1']);
    expect(m.player.id).toBe('orange-1');
    expect(m.switchControl()).toBe(false);
    expect(m.commanders.every(c => c.lane === null)).toBe(true);
  });

  it('2v2: two a team, each with its own weapon and ammo, in its own base, the team sharing energy and slots', () => {
    const m = new Match({ mode: 'manual', seed: 1, format: '2v2' });
    expect(m.commanders.map(c => c.id).sort()).toEqual(['lettuce-1', 'lettuce-2', 'orange-1', 'orange-2']);
    expect(m.teamOf(TEAM.ORANGE).map(c => c.id)).toEqual(['orange-1', 'orange-2']);
    const [a, b] = m.teamOf(TEAM.ORANGE);
    expect(a.weapon).not.toBe(b.weapon);
    a.weapon.ammo = 3;
    expect(b.weapon.ammo).toBe(b.weapon.magazine);
    expect(m.byId('orange-2')!.control).toBe('auto');
    expect(m.byId('lettuce-2')!.control).toBe('auto');
    const base = m.baseOf(TEAM.ORANGE);
    for (const c of m.teamOf(TEAM.ORANGE)) expect(Math.hypot(c.entity.x - base.x, c.entity.y - base.y)).toBeLessThan(base.r);
    expect(Math.abs(a.entity.x - b.entity.x)).toBeGreaterThan(CONFIG.commander.radius * 2);   // (side by side, not on top of each other)
    // (energy is the team's: one number for both)
    expect(Object.keys(m.points).length).toBe(2);
  });

  it('switching: the one you take gets your mode, the one you leave is driven by the AI; the HUD reads the new one', () => {
    const m = new Match({ mode: 'manual', seed: 1, format: '2v2' });
    const was = m.player;
    expect(m.switchControl()).toBe(true);
    expect(m.player.id).toBe('orange-2');
    expect(m.player.control).toBe('manual');
    expect(was.control).toBe('auto');
    expect(m.commander).toBe(m.player.entity);
    m.player.weapon.ammo = 7;
    expect(m.weapon.ammo).toBe(7);
    expect(m.switchControl('orange-1')).toBe(true);
    expect(m.player).toBe(was);
    expect(m.switchControl('lettuce-1')).toBe(false);   // (never the other team's)
  });

  it('saved and resumed: roster ids, lanes and who you control come back', () => {
    const m = new Match({ mode: 'manual', seed: 2, format: '2v2' });
    for (let i = 0; i < 60; i++) m.update(DT);
    m.switchControl();
    const back = restore<Match>(snapshot(m));
    expect(back.format).toBe('2v2');
    expect(back.commanders.map(c => c.id).sort()).toEqual(['lettuce-1', 'lettuce-2', 'orange-1', 'orange-2']);
    expect(back.player.id).toBe('orange-2');
    expect(back.byId('orange-1')!.lane).toEqual(m.byId('orange-1')!.lane);
    expect(back.switchControl()).toBe(true);
    expect(back.player.id).toBe('orange-1');
  });

  it('a full 7-minute 2v2, everyone on Auto: nobody stuck, everyone reloads, teammates keep to their lanes and never share a table', () => {
    DRIVE.on = true;
    try {
      for (const seed of [1, 2]) {
        const m = new Match({ mode: 'auto', seed, format: '2v2' });
        m.autoDeploy[TEAM.ORANGE] = true; m.autoRetire[TEAM.ORANGE] = true;   // (both teams' gear by the AI: a fair fight to watch)
        const n = m.commanders.length, trips = new Array(n).fill(0), inLane = new Array(n).fill(0), samples = new Array(n).fill(0);
        const still = new Array(n).fill(0), stuck = new Array(n).fill(0), was = m.commanders.map(c => ({ x: c.entity.x, y: c.entity.y, p: c.table.phase }));
        let shared = 0;
        for (let i = 0; i < CONFIG.match.defaultDuration / DT && m.phase !== 'ended'; i++) {
          m.update(DT);
          m.commanders.forEach((c, k) => {
            const d = Math.hypot(c.entity.x - was[k].x, c.entity.y - was[k].y);
            if (c.table.phase === 'using' && was[k].p !== 'using') trips[k]++;
            still[k] = d < 0.01 && c.table.phase === 'going' ? still[k] + DT : 0; stuck[k] = Math.max(stuck[k], still[k]);
            if (c.lane) { const col = (c.entity.x - CONFIG.grid.originX) / CONFIG.grid.tile; samples[k]++; if (col >= c.lane[0] - 2 && col <= c.lane[1] + 2) inLane[k]++; }
            was[k] = { x: c.entity.x, y: c.entity.y, p: c.table.phase };
          });
          for (const team of [TEAM.ORANGE, TEAM.LETTUCE]) {
            const [a, b] = m.teamOf(team);
            if (a.table.phase === 'using' && b.table.phase === 'using' && a.table.at === b.table.at) shared++;
          }
        }
        console.log(`2v2 seed ${seed}: orange ${m.exactPercents().orange.toFixed(0)}%`, m.commanders.map((c, k) => `${c.id} trips ${trips[k]} in lane ${(inLane[k] / samples[k] * 100).toFixed(0)}% stuck ${stuck[k].toFixed(1)}s`).join(' · '));
        for (let k = 0; k < n; k++) {
          expect(trips[k]).toBeGreaterThan(2);
          expect(stuck[k]).toBeLessThan(5);
          expect(inLane[k] / samples[k]).toBeGreaterThan(0.6);
        }
        expect(shared).toBe(0);
        const p = m.exactPercents();
        expect(p.orange + p.lettuce).toBeGreaterThan(60);   // (the field gets painted)
      }
    } finally { DRIVE.on = false; }
  }, 120000);
});
