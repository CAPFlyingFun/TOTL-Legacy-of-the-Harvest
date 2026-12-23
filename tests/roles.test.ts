/* v0.3.93 Phase 3: ROLES. 2v2: one Ground Commander and one Tower Operator a side (either character); 1v1: start on
 * the ground or in the tower. Switching hands the camera / controls over; the one you leave carries on its role under
 * the AI. Saves keep the roles. */
import { describe, it, expect } from 'vitest';
import { Match } from '../src/sim/match';
import { DRIVE } from '../src/sim/commander';
import { TEAM } from '../src/sim/config';
import { tripLength, TOWER } from '../src/sim/tower';
import { snapshot, restore } from '../src/sim/snapshot';

const DT = 1 / 30;
const run = (m: Match, sec: number) => { for (let i = 0; i < Math.round(sec * 30); i++) m.update(DT); };
const shotsBy = (m: Match, k: number, sec: number) => { let n = 0; for (let i = 0; i < Math.round(sec * 30); i++) { m.update(DT); for (const e of m.events) if (e.type === 'shot' && (e as { by?: number }).by === k) n++; m.events.length = 0; } return n; };

describe('roles', () => {
  it('2v2: the Tower Operators start seated; the Ground Commander alone on the ground has the whole field', () => {
    const m = new Match({ mode: 'auto', format: '2v2', seed: 2, roles: { 'orange-2': 'tower', 'lettuce-2': 'tower' } });
    for (const id of ['orange-2', 'lettuce-2']) { const c = m.byId(id)!; expect(c.role).toBe('tower'); expect(c.tw.at).toBe('seated'); }
    for (const id of ['orange-1', 'lettuce-1']) { const c = m.byId(id)!; expect(c.role).toBe('ground'); expect(c.tw.at).toBe('ground'); expect(c.lane).toBeNull(); }
    // both operators paint from their towers, both commanders from the ground
    m.autoDeploy[TEAM.ORANGE] = false; m.autoDeploy[TEAM.LETTUCE] = false;
    const k = m.commanders.indexOf(m.byId('orange-2')!), j = m.commanders.indexOf(m.byId('lettuce-2')!);
    let a = 0, b = 0;
    for (let i = 0; i < 15 * 30; i++) { m.update(DT); for (const e of m.events) if (e.type === 'shot') { const by = (e as { by?: number }).by; if (by === k) a++; if (by === j) b++; } m.events.length = 0; }
    expect(a).toBeGreaterThan(15); expect(b).toBeGreaterThan(15);
  });

  it('1v1: you can start in the tower, and come down by changing your role', () => {
    DRIVE.on = true;
    const m = new Match({ mode: 'auto', seed: 1, roles: { 'orange-1': 'tower' } });
    expect(m.player.tw.at).toBe('seated');
    expect(shotsBy(m, 0, 5)).toBeGreaterThan(5);
    m.setRole(m.player, 'ground');
    run(m, tripLength('down') + TOWER.rideSec + 2);   // (the lift comes up for her first)
    expect(m.player.tw.at).toBe('ground');
    m.setRole(m.player, 'tower');
    run(m, 25);
    expect(m.player.tw.at).toBe('seated');
    DRIVE.on = false;
  });

  it('switching: you take the Tower Operator (seated, the launcher yours); the Ground Commander you left goes on under the AI', () => {
    const m = new Match({ mode: 'manual', format: '2v2', seed: 3, roles: { 'orange-2': 'tower', 'lettuce-2': 'tower' } });
    const a = m.byId('orange-1')!, b = m.byId('orange-2')!;
    expect(m.switchControl()).toBe(true);
    expect(m.player).toBe(b);
    expect(b.control).toBe('manual'); expect(a.control).toBe('auto');
    expect(m.weapon).toBe(m.towerOf(TEAM.ORANGE).weapon);   // (your weapon now: the launcher)
    const T = m.towerOf(TEAM.ORANGE), y0 = T.launcher.yaw;
    m.moveX = 1; run(m, 0.5); m.moveX = 0;
    expect(T.launcher.yaw).not.toBeCloseTo(y0);              // your stick turns it
    const before = { x: a.entity.x, y: a.entity.y };
    // (v0.3.134 its farthest in 20 s: it may well stand and shoot for the first few, by the seed)
    let far = 0;
    for (let i = 0; i < 20; i++) { run(m, 1); far = Math.max(far, Math.hypot(a.entity.x - before.x, a.entity.y - before.y)); }
    expect(far).toBeGreaterThan(10);   // the AI walks the one you left
    // and back: the operator you leave keeps operating under the AI
    m.switchControl();
    expect(m.player).toBe(a);
    expect(b.tw.at).toBe('seated');
    expect(shotsBy(m, m.commanders.indexOf(b), 5)).toBeGreaterThan(5);
  });

  it('a save keeps everyone\'s role and place', () => {
    const m = new Match({ mode: 'auto', format: '2v2', seed: 4, roles: { 'orange-1': 'tower', 'lettuce-2': 'tower' } });
    run(m, 3);
    const back = restore<Match>(snapshot(m));
    expect(back.commanders.map(c => c.role)).toEqual(m.commanders.map(c => c.role));
    expect(back.byId('orange-1')!.tw.at).toBe('seated');
    expect(back.byId('orange-2')!.lane).toBeNull();
    run(back, 2);
    expect(back.byId('orange-1')!.tw.at).toBe('seated');
  });
});
