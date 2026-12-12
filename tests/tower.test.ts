/* v0.3.92 Phase 2: the HQ command tower (src/sim/tower.ts). Both factions: walk to the lift, ride up, sit, paint the
 * field with the rooftop launcher (its own muzzle, its own magazine, half the Rapid Gun's rate, the whole arena), ride
 * back down; one rider at a time; saves mid-ride and seated. */
import { describe, it, expect } from 'vitest';
import { Match } from '../src/sim/match';
import { DRIVE } from '../src/sim/commander';
import { TEAM, CONFIG } from '../src/sim/config';
import { TOWER, TOWER_LOCAL, roomFloor, tripLength } from '../src/sim/tower';
import { snapshot, restore } from '../src/sim/snapshot';
import { bodyShapeFor, bodyCircles } from '../src/sim/bodies';

const DT = 1 / 30;
const run = (m: Match, sec: number) => { for (let i = 0; i < Math.round(sec * 30); i++) m.update(DT); };

describe('the HQ tower', () => {
  for (const team of [TEAM.ORANGE, TEAM.LETTUCE]) {
    it(`${team === TEAM.ORANGE ? 'Orange' : 'Lettuce'}: Auto walks to the lift, rides up, sits, paints from the roof and comes back down`, () => {
      DRIVE.on = true;
      const m = new Match({ mode: 'auto', seed: 3 });
      m.autoDeploy[TEAM.ORANGE] = false; m.autoDeploy[TEAM.LETTUCE] = false;
      const cm = m.commanders.find(c => c.team === team)!;
      cm.body = bodyShapeFor(false, true, 200);
      m.setRole(cm, 'tower');
      let rode = -1, seatedAt = -1, topZ = 0;
      for (let i = 0; i < 30 * 30 && seatedAt < 0; i++) {
        m.update(DT);
        if (cm.tw.at === 'trip' && rode < 0) rode = i * DT;
        topZ = Math.max(topZ, cm.entity.z ?? 0);
        if (cm.tw.at === 'seated') seatedAt = i * DT;
      }
      expect(rode).toBeGreaterThanOrEqual(0);
      expect(seatedAt - rode).toBeCloseTo(tripLength('up'), 0);
      expect(topZ).toBeCloseTo(roomFloor(), 3);
      const T = m.towerOf(team);
      expect(T.launcher.operator).toBe(m.commanders.indexOf(cm));
      // it paints from up there: shots leave the launcher's muzzle, half the Rapid Gun's rate
      const shots: number[] = [];
      let flipped = 0;
      const mz = T.muzzle();
      for (let i = 0; i < 20 * 30; i++) {
        m.update(DT);
        for (const e of m.events) if (e.type === 'shot' && (e as { by?: number }).by === m.commanders.indexOf(cm) && !shots.includes(m.ticks)) {
          shots.push(m.ticks);
          const s = e as unknown as { x: number; y: number };
          expect(Math.hypot(s.x - T.muzzle().x, s.y - T.muzzle().y)).toBeLessThan(40);
        }
        for (const e of m.events) if (e.type === 'impact' && (e as { by?: number }).by === m.commanders.indexOf(cm)) flipped += (e as { flipped: number }).flipped;
        m.events.length = 0;
      }
      void mz;
      expect(shots.length).toBeGreaterThan(20);
      const gaps = shots.slice(1).map((t, k) => (t - shots[k]) * DT);
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(m.defs.towerLauncher.fireInterval - 0.04);
      expect(flipped).toBeGreaterThan(10);   // its shots painted the field
      // back down
      m.setRole(cm, 'ground');
      run(m, tripLength('down') + 1);
      expect(cm.tw.at).toBe('ground');
      expect(cm.entity.z).toBe(0);
      DRIVE.on = false;
    });
  }

  it('one rider at a time: the second waits at the call spot, then the lift is fetched for it', () => {
    DRIVE.on = true;
    const m = new Match({ mode: 'auto', format: '2v2', seed: 4 });
    m.autoDeploy[TEAM.ORANGE] = false; m.autoDeploy[TEAM.LETTUCE] = false;
    const a = m.byId('orange-1')!, b = m.byId('orange-2')!;
    m.setRole(a, 'tower');
    run(m, 4);
    m.setRole(b, 'tower');
    let both = 0;
    for (let i = 0; i < 40 * 30; i++) { m.update(DT); if (a.tw.at === 'trip' && b.tw.at === 'trip') both++; }
    expect(both).toBe(0);
    expect(a.tw.at).toBe('seated');
    expect(b.tw.at).toBe('seated');
    DRIVE.on = false;
  });

  it('a manual operator turns the launcher and fires it at the aim; unlimited ammo (never reloads)', () => {
    const m = new Match({ mode: 'manual', seed: 1 });
    const p = m.player, T = m.towerOf(TEAM.ORANGE);
    m.setRole(p, 'tower');
    run(m, 20);
    expect(p.tw.at).toBe('seated');
    const y0 = T.launcher.yaw;
    p.moveX = 1; run(m, 0.5); p.moveX = 0;
    expect(T.launcher.yaw).toBeGreaterThan(y0 + 0.5);
    // (v0.3.92 Joshua: unlimited ammo in the tower for now: it never runs dry or reloads)
    expect(T.weapon.unlimited).toBe(true);
    let fired = 0;
    for (let k = 0; k < 150; k++) { m.fire(0, -1); const n = m.projectiles.length; run(m, 0.5); if (m.projectiles.length > 0 || n > 0) fired++; }
    expect(fired).toBeGreaterThan(100);
    expect(T.weapon.reloading).toBe(false);
    expect(p.weapon.ammo).toBe(p.weapon.magazine);   // (her own gun untouched)
  });

  it('a saved match comes back mid-ride and seated', () => {
    const m = new Match({ mode: 'auto', format: '2v2', seed: 2 });
    const a = m.byId('orange-1')!;
    m.setRole(a, 'tower');
    let i = 0;
    while (!(a.tw.at === 'trip' && a.tw.t > 4) && i++ < 30 * 30) m.update(DT);
    const back = restore<Match>(snapshot(m));
    const b = back.byId('orange-1')!;
    expect(b.tw.at).toBe('trip');
    expect(back.towerOf(TEAM.ORANGE).lift.rider).toBe(back.commanders.indexOf(b));
    run(back, TOWER.rideSec + 5);
    expect(b.tw.at).toBe('seated');
    const again = restore<Match>(snapshot(back));
    expect(again.byId('orange-1')!.tw.at).toBe('seated');
    run(again, 2);
    expect(again.byId('orange-1')!.tw.at).toBe('seated');
  });

  it('a shot from the tower lands far across the arena (the whole field is in reach)', () => {
    const m = new Match({ mode: 'manual', seed: 1 });
    expect(m.defs.towerLauncher.range * CONFIG.grid.tile).toBeGreaterThan(Math.hypot(CONFIG.grid.cols, CONFIG.grid.rows) * CONFIG.grid.tile);
  });

  it('the cab fits her body all the way up, at 0, 100, 150 and 200 % (her torso and belly inside its glass)', () => {
    for (const belly of [0, 100, 150, 200]) {
      const m = new Match({ mode: 'auto', seed: 1, bot: false });
      const cm = m.player, T = m.towerOf(TEAM.ORANGE), S = TOWER_LOCAL.shaft;
      cm.body = bodyShapeFor(false, belly > 0, belly);
      m.setRole(cm, 'tower');
      let worst = Infinity, rode = false;
      for (let i = 0; i < 30 * 30 && cm.tw.at !== 'seated'; i++) {
        m.update(DT);
        const p = (cm as unknown as { tw: { at: string } }).tw.at === 'trip' ? cm.entity : null;
        if (!p || !((p.z ?? 0) > 1 && (p.z ?? 0) < roomFloor() - 1)) continue;   // (riding)
        rode = true;
        for (const [x, y, r] of bodyCircles(p.x, p.y, p.facing ?? 0, cm.body)) {
          const lx = (x - T.frame.x) * T.frame.m, lz = (y - T.frame.y) * T.frame.m;
          const inner = 2.4 / 2 + 0.8 + 1.2;   // (post, gap, glass)
          worst = Math.min(worst, lx - r - (S.x0 + inner), S.x1 - inner - (lx + r), lz - r - (S.z0 + inner), S.z1 - inner - (lz + r));
        }
      }
      expect(rode).toBe(true);
      expect(worst).toBeGreaterThan(0);
    }
  });
});
