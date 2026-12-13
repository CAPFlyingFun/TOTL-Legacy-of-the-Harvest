/* v0.3.81 Auto drives like a car (Joshua): forward or back along its heading only, turning at most 90° a second, turning
 * on the spot for big turns, and turning to a target standing before it fires. Manual stays free. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Match } from '../src/sim/match';
import { WEAPONS } from '../src/sim/config';
import { DRIVE, turnRate } from '../src/sim/commander';
import { TUNING } from '../src/sim/tuning';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const DT = 1 / 30;

describe('Auto drives like a car', () => {
  beforeAll(() => { DRIVE.on = true; });
  afterAll(() => { DRIVE.on = false; });

  it('never slides: every step it moves along its heading (forward or back), and turns no faster than its speed allows', () => {
    for (const seed of [1, 2, 3]) {
      const m = new Match({ mode: 'auto', bot: true, seed });
      let worstSide = 0, worstTurn = 0, moved = 0;
      const was = m.commanders.map(c => ({ x: c.entity.x, y: c.entity.y, h: c.heading, sp: 0 }));
      for (let i = 0; i < 60 * 30; i++) {
        m.update(DT);
        m.commanders.forEach((c, k) => {
          const p = was[k], dx = c.entity.x - p.x, dy = c.entity.y - p.y, d = Math.hypot(dx, dy);
          if (c.control === 'auto' && c.heading !== null && p.h !== null && c.table.phase !== 'using') {
            worstTurn = Math.max(worstTurn, Math.abs(wrap(c.heading - p.h)) / DT - turnRate(p.sp));   // (over what its speed allowed)
            if (d > 0.5 && c.moving) {
              // (a push by a shot or another body is not walking: count her own walking only; along a wall up to
              //  DRIVE.slideMostDeg as her body turns to it)
              const off = Math.abs(wrap(Math.atan2(dx, -dy) - c.heading)), side = Math.min(off, Math.PI - off);
              worstSide = Math.max(worstSide, side); moved++;
            }
          }
          was[k] = { x: c.entity.x, y: c.entity.y, h: c.heading, sp: c.speedNow };
        });
      }
      expect(moved).toBeGreaterThan(50);
      expect(worstTurn * 180 / Math.PI).toBeLessThanOrEqual(0.5);
      expect(worstSide * 180 / Math.PI).toBeLessThanOrEqual(DRIVE.slideMostDeg + 0.5);
    }
  });

  it('turns fast standing, in wide arcs at speed (Developer menu numbers)', () => {
    expect(turnRate(0) * 180 / Math.PI).toBeCloseTo(TUNING.turnStand);
    expect(turnRate(0.5) * 180 / Math.PI).toBeCloseTo(TUNING.turnWalk);
    expect(turnRate(1) * 180 / Math.PI).toBeCloseTo(TUNING.turnFull);
    expect(turnRate(0.25)).toBeGreaterThan(turnRate(0.75));
  });

  it('faces the way it is turned: facing = heading (within the firing cone as a shot leaves)', () => {
    const m = new Match({ mode: 'auto', bot: true, seed: 4 });
    for (let i = 0; i < 20 * 30; i++) {
      m.update(DT);
      for (const c of m.commanders) if (c.control === 'auto' && c.heading !== null && c.table.phase !== 'using') expect(Math.abs(wrap((c.entity.facing ?? 0) - c.heading))).toBeLessThanOrEqual(DRIVE.fireWithinDeg * Math.PI / 180 + 1e-6);   // (a shot points it at its target, within the firing cone)
    }
  });

  it('still fights and still reloads: shots fired, and an empty gun walks to a table and refills', () => {
    const m = new Match({ mode: 'auto', bot: false, seed: 5 });
    const c = m.player;
    let t = 0;
    for (; t < 1; t += DT) m.update(DT);
    c.weapon.ammo = 0;
    let used = false;
    for (t = 0; t < 45 && c.weapon.ammo === 0; t += DT) { m.update(DT); if (c.table.phase === 'using') used = true; }
    expect(used).toBe(true);
    expect(c.weapon.ammo).toBe(WEAPONS.rapidGun.magazine);
    const before = c.weapon.ammo;
    for (t = 0; t < 30; t += DT) m.update(DT);
    expect(c.weapon.ammo).toBeLessThan(before);   // it turned to targets and fired
  });

  it('walks to a reload table forward, never backing up', () => {
    for (const seed of [1, 2, 3, 4]) {
      const m = new Match({ mode: 'auto', bot: true, seed });
      const was = m.commanders.map(c => ({ x: c.entity.x, y: c.entity.y }));
      let back = 0, fwd = 0;
      for (let i = 0; i < 90 * 30; i++) {
        m.update(DT);
        m.commanders.forEach((c, k) => {
          const dx = c.entity.x - was[k].x, dy = c.entity.y - was[k].y;
          if (c.table.phase === 'going' && c.moving && c.heading !== null && Math.hypot(dx, dy) > 0.5 && !(c as unknown as { unstick: unknown }).unstick && c.pace.level >= 1) {   // (v0.3.98: while she walks -- a nudge from someone while she turns on the spot is not backing up)   // (v0.3.91: not while getting itself unstuck)
            if (Math.abs(wrap(Math.atan2(dx, -dy) - c.heading)) > Math.PI / 2) back++; else fwd++;
          }
          was[k] = { x: c.entity.x, y: c.entity.y };
        });
      }
      expect(fwd).toBeGreaterThan(0);
      expect(back).toBe(0);
    }
  });
});

describe('Auto works an area before walking somewhere new (v0.3.83)', () => {
  it('once it gets where it was walking, it stays (no new roam or play walk) for at least stayMin', () => {
    DRIVE.on = true;
    let arrivals = 0;
    for (const seed of [1, 2, 3]) {
      const m = new Match({ mode: 'auto', bot: true, seed });
      const ai = m.commanders.map(c => (c as unknown as { ai: { state: string; staying(m: Match): boolean } }).ai);
      const since = m.commanders.map(() => -1);
      for (let i = 0; i < 90 * 30; i++) {
        m.update(DT);
        ai.forEach((a, k) => {
          if (a.staying(m) && since[k] < 0) { since[k] = m.elapsed; arrivals++; }
          if (!a.staying(m)) since[k] = -1;
          if (since[k] >= 0 && m.elapsed - since[k] < TUNING.stayMin - 0.1) expect(['roam', 'play']).not.toContain(a.state);
        });
      }
    }
    DRIVE.on = false;
    expect(arrivals).toBeGreaterThan(0);
  });
});

describe('backing up (v0.3.84)', () => {
  it('backs up at most about two steps in one go, then turns and walks forward', () => {
    DRIVE.on = true;
    const most = DRIVE.reverseMostTiles * 14 + 28;   // (two tiles' slack: the last steps finish past the line as she slows)
    for (const seed of [1, 2, 3, 4, 5]) {
      const m = new Match({ mode: 'auto', bot: true, seed });
      const was = m.commanders.map(c => ({ x: c.entity.x, y: c.entity.y })), run = m.commanders.map(() => 0);
      for (let i = 0; i < 90 * 30; i++) {
        m.update(DT);
        m.commanders.forEach((c, k) => {
          const dx = c.entity.x - was[k].x, dy = c.entity.y - was[k].y, d = Math.hypot(dx, dy);
          // (v0.3.99: a stop -- turning on the spot -- ends a run back; see the v0.3.99 report: her `reversed` count starts
          //  again the moment she turns, so after a stop she may back up again)
          if (!c.moving) run[k] = 0;
          if (c.moving && c.heading !== null && d > 0.3) {
            if (Math.abs(wrap(Math.atan2(dx, -dy) - c.heading)) > Math.PI / 2) run[k] += d; else run[k] = 0;
            expect(run[k]).toBeLessThan(most);
          }
          was[k] = { x: c.entity.x, y: c.entity.y };
        });
      }
    }
    DRIVE.on = false;
  });
});
