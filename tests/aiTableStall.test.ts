// v0.3.130 two bot bugs found by the marker balance study (Trello 03.12)
import { describe, expect, it } from 'vitest';
import { Match } from '../src/sim/match';
import { DRIVE, AIM_BEFORE_FIRE } from '../src/sim/commander';
import { TEAM } from '../src/sim/config';

describe('v0.3.130 bot fixes', () => {
  it('Auto no longer circles by its own reload table for the rest of a match (found with the Rifle, seed 1, from 18 s on; v0.3.132 the Mini Gun empties as often)', () => {
    const was = [DRIVE.on, AIM_BEFORE_FIRE.on];
    DRIVE.on = true; AIM_BEFORE_FIRE.on = true;
    try {
      const m = new Match({ mode: 'auto', format: '2v2', seed: 1, duration: 300, hour: 12, id: 'stall', roles: { 'orange-2': 'tower', 'lettuce-2': 'tower' }, loadouts: { [TEAM.ORANGE]: { handheld: 'miniGun' }, [TEAM.LETTUCE]: { handheld: 'rapidGun' } } as never });
      for (const t of [TEAM.ORANGE, TEAM.LETTUCE]) { m.autoDeploy[t] = true; m.autoRetire[t] = true; }
      const c = m.byId('orange-1')!;
      let emptyGoing = 0, worst = 0, uses = 0, last = 'none';
      while (m.elapsed < 90) {
        m.update(1 / 30); m.events.length = 0;
        if (c.weapon.ammo <= 0 && c.table.phase === 'going') worst = Math.max(worst, ++emptyGoing); else emptyGoing = 0;
        if (c.table.phase === 'using' && last !== 'using') uses++;
        last = c.table.phase;
      }
      expect(worst / 30).toBeLessThan(12);
      expect(uses).toBeGreaterThan(2);
    } finally { [DRIVE.on, AIM_BEFORE_FIRE.on] = was; }
  }, 60_000);
  it('a piece is never placed at a position that is not a number', () => {
    const m = new Match({ bot: false, seed: 1 });
    m.points[TEAM.ORANGE] = 9999;
    expect(m.equipment.place(TEAM.ORANGE, 'shieldWall', NaN, NaN, 0)).toBeNull();
    expect(m.equipment.list.some((e) => !Number.isFinite(e.x))).toBe(false);
  });
});
