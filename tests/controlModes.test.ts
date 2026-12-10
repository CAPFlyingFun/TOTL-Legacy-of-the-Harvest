// v0.3.55 Phase 4: Manual → Semi → Auto starts each mode clean.
import { describe, it, expect } from 'vitest';
import { Match } from '../src/sim/match';

describe('control modes start clean (v0.3.55)', () => {
  it('switching clears walking, aim and a queued shot left from the last mode', () => {
    const m = new Match({ bot: false, seed: 5 });
    m.moveX = 1; m.moveY = -1; m.aim = { x: 1, y: 0 }; m.fire(1, 0);
    m.player.clearInput();
    expect([m.moveX, m.moveY, m.aim]).toEqual([0, 0, null]);
    const ammo = m.weapon.ammo, x = m.commander.x, y = m.commander.y;
    for (let i = 0; i < 30; i++) m.update(1 / 30);
    expect(m.weapon.ammo).toBe(ammo);              // the old shot never left
    expect(Math.hypot(m.commander.x - x, m.commander.y - y)).toBeLessThan(1);   // and she didn't walk off
  });
});
