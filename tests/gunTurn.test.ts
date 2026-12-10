// v0.3.53: a shot leaves only once the gun has turned to within 10° of where it goes (Joshua's option 2).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Match } from '../src/sim/match';
import { AIM_BEFORE_FIRE, AIM_READY } from '../src/sim/commander';

const step = (m: Match, s: number) => { for (let i = 0; i < Math.round(s * 30); i++) m.update(1 / 30); };

describe('the gun turns before it fires', () => {
  beforeAll(() => { AIM_BEFORE_FIRE.on = true; });
  afterAll(() => { AIM_BEFORE_FIRE.on = false; });

  it('a shot straight ahead leaves at once', () => {
    const m = new Match({ bot: false, seed: 3 });
    m.commander.facing = 0; step(m, 0.5);
    const ammo = m.weapon.ammo;
    m.fire(0, -1); step(m, 1 / 30);
    expect(m.weapon.ammo).toBe(ammo - 1);
  });

  it('a shot 90° round waits for the gun, then leaves along its own line', () => {
    const m = new Match({ bot: false, seed: 3 });
    m.commander.facing = 0; step(m, 0.5);
    const ammo = m.weapon.ammo, cm = m.commanders[0];
    m.fire(1, 0); step(m, 0.1);
    expect(m.weapon.ammo).toBe(ammo);   // still turning
    let t = 0;
    while (m.weapon.ammo === ammo && t < 2) { step(m, 1 / 30); t += 1 / 30; }
    expect(m.weapon.ammo).toBe(ammo - 1);
    expect(t).toBeLessThan(1.2);
    expect(Math.abs(Math.atan2(Math.sin(cm.gunFacing - Math.PI / 2), Math.cos(cm.gunFacing - Math.PI / 2)))).toBeLessThanOrEqual(AIM_READY + 0.05);
  });

  it('Auto only shoots with the gun on its target', () => {
    const m = new Match({ bot: true, seed: 11 });
    m.mode = 'auto';
    let shots = 0, off = 0;
    for (let i = 0; i < 30 * 40; i++) {
      const before = m.commanders.map(c => c.weapon.ammo);
      m.update(1 / 30);
      m.commanders.forEach((c, k) => {
        if (c.weapon.ammo < before[k]) { shots++; if (Math.abs(Math.atan2(Math.sin(c.entity.facing! - c.gunFacing), Math.cos(c.entity.facing! - c.gunFacing))) > AIM_READY + 1e-6) off++; }
      });
    }
    expect(shots).toBeGreaterThan(10);
    expect(off).toBe(0);
  });
});
