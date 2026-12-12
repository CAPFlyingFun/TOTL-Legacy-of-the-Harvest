/* v0.3.85 Auto fires only once a ray down the gun drawn in her hands hits its target (Joshua: "Just because the head is
 * aiming means the gun is also… it needs their own ray cast"). */
import { describe, it, expect } from 'vitest';
import { Match } from '../src/sim/match';
import { BARREL } from '../src/sim/commander';

const DT = 1 / 30;

/** an Auto match; `point` lays her barrel each step (null: nothing drawn) */
function run(point: (c: Match['player'], t: { x: number; y: number }) => { dx: number; dy: number } | null, seconds: number) {
  const m = new Match({ mode: 'auto', bot: false, seed: 9 });
  const c = m.player;
  let shots = 0, ammo = c.weapon.ammo;
  for (let i = 0; i < seconds / DT; i++) {
    const t = c.autoTarget;
    const d = t ? point(c, t) : null;
    c.barrel = d ? { x: c.entity.x, y: c.entity.y, dx: d.dx, dy: d.dy, at: m.elapsed } : null;
    m.update(DT);
    if (c.weapon.ammo < ammo) shots += ammo - c.weapon.ammo;
    ammo = c.weapon.ammo;
  }
  return shots;
}
const at = (c: Match['player'], t: { x: number; y: number }) => { const dx = t.x - c.entity.x, dy = t.y - c.entity.y, l = Math.hypot(dx, dy) || 1; return { dx: dx / l, dy: dy / l }; };

describe('Auto fires down its drawn barrel', () => {
  it('a barrel pointed at the target fires as freely as with nothing drawn', () => {
    const free = run(() => null, 20), aimed = run(at, 20);
    expect(free).toBeGreaterThan(10);
    expect(aimed).toBeGreaterThan(free * 0.8);
  });

  it('a barrel pointed away holds the shot, and gives up (fires as before) only after waitMost', () => {
    const before = BARREL.gaveUp;
    const away = run((c, t) => { const a = at(c, t); return { dx: -a.dx, dy: -a.dy }; }, 20);
    const free = run(() => null, 20);
    expect(away).toBeLessThan(free * 0.5);   // (every shot waited 1.5 s first)
    expect(BARREL.gaveUp).toBeGreaterThan(before);
  });

  it('a stale barrel report (the drawing stopped) does not hold anything', () => {
    const m = new Match({ mode: 'auto', bot: false, seed: 9 });
    const c = m.player;
    c.barrel = { x: c.entity.x, y: c.entity.y, dx: 1, dy: 0, at: -10 };
    let ammo = c.weapon.ammo, shots = 0;
    for (let i = 0; i < 20 / DT; i++) { m.update(DT); if (c.weapon.ammo < ammo) shots++; ammo = c.weapon.ammo; }
    expect(shots).toBeGreaterThan(10);
  });
});
