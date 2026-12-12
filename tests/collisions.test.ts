/* v0.3.91 Phase 1: solid bodies and pillars (src/sim/bodies.ts). People don't walk through each other, the HQ pillars
 * or the tables; straight shots stop on bodies and pillars (people take nothing); Auto won't shoot through someone,
 * waits its turn at a busy reload table and gets itself unstuck. */
import { describe, it, expect } from 'vitest';
import { Match } from '../src/sim/match';
import { Commander, DRIVE } from '../src/sim/commander';
import { TEAM, CONFIG } from '../src/sim/config';
import { cellCenter } from '../src/sim/combat';
import { bodyShapeFor, bodyCircles, bellyFront, segmentHitsCircle, U } from '../src/sim/bodies';
import { snapshot, restore } from '../src/sim/snapshot';

const DT = 1 / 30;
const run = (m: Match, sec: number) => { for (let i = 0; i < Math.round(sec * 30); i++) m.update(DT); };
const place = (cm: Commander, x: number, y: number) => { cm.entity.x = cm.mover.x = x; cm.entity.y = cm.mover.y = y; };
const paintAll = (m: Match, team: 1 | 2) => { for (let i = 0; i < m.grid.size; i++) m.grid.setTile(i, team, 1); };
/** the smallest gap between two competitors' bodies (negative: inside each other) */
const gapOf = (a: Commander, b: Commander) => {
  let best = Infinity;
  for (const [x1, y1, r1] of bodyCircles(a.entity.x, a.entity.y, a.entity.facing ?? 0, a.body))
    for (const [x2, y2, r2] of bodyCircles(b.entity.x, b.entity.y, b.entity.facing ?? 0, b.body)) best = Math.min(best, Math.hypot(x2 - x1, y2 - y1) - r1 - r2);
  return best;
};

describe('bodies', () => {
  it('her belly circle reaches her measured belly front (0.081 m at 0 %, 0.353 m at 200 %)', () => {
    expect(bellyFront(0)).toBeCloseTo(0.081);
    expect(bellyFront(200)).toBeCloseTo(0.353);
    const s = bodyShapeFor(false, true, 200);
    expect((s.bellyFwd + s.bellyR) / U).toBeCloseTo(0.353, 3);
    expect(bodyShapeFor(false, false, 200).bellyR).toBe(0);   // (not pregnant: no belly)
    expect(bodyShapeFor(true, true, 200).bellyR).toBe(0);     // (male)
  });
});

describe('collisions', () => {
  it('nobody walks through an HQ pillar (her own HQ is still walked under)', () => {
    const m = new Match({ bot: false });
    paintAll(m, TEAM.ORANGE);
    const p = m.solids[0], cx = (p.l + p.r) / 2, cy = (p.t + p.b) / 2;
    place(m.player, cx, cy - 60);   // (in front of a front pillar, walking back toward it)
    m.moveY = 1; run(m, 2);
    const s = m.player.body.r;
    expect(p.t - m.commander.y).toBeGreaterThanOrEqual(s - 0.5);   // stopped against it
  });

  it('two competitors never stand inside each other, a 200 % belly included', () => {
    const m = new Match({ mode: 'manual', format: '2v2', seed: 4 });
    paintAll(m, TEAM.ORANGE);
    const a = m.byId('orange-1')!, b = m.byId('orange-2')!;
    a.body = bodyShapeFor(false, true, 200); b.body = bodyShapeFor(true, false, 0);
    place(a, 400, 900); place(b, 400, 860); a.entity.facing = 0; b.entity.facing = Math.PI;   // face to face
    m.moveY = -1;   // she walks into him
    let worst = Infinity;
    for (let i = 0; i < 60; i++) { m.update(DT); worst = Math.min(worst, gapOf(a, b)); }
    expect(worst).toBeGreaterThan(-0.5);
  });

  it('a straight shot stops on an HQ pillar', () => {
    const m = new Match({ bot: false });
    const p = m.solids.find(s => s.t > 1000)!, cy = (p.t + p.b) / 2;
    place(m.player, p.l - 100, cy); m.commander.facing = Math.PI / 2;
    m.fire(1, 0); run(m, 0.6);
    const imp = m.events.filter(e => e.type === 'impact') as { x: number }[];
    expect(imp.length).toBeGreaterThan(0);
    expect(Math.max(...imp.map(e => e.x))).toBeLessThanOrEqual(p.l + 0.5);
  });
});

describe('Auto and other people', () => {
  it('never fires through a teammate standing between it and its target: it finds a clear line instead', () => {
    const m = new Match({ mode: 'auto', format: '2v2', seed: 6 });
    m.autoDeploy[TEAM.LETTUCE] = false;
    const a = m.byId('orange-1')!, b = m.byId('orange-2')!;
    b.control = 'manual'; m.byId('lettuce-1')!.control = 'manual'; m.byId('lettuce-2')!.control = 'manual';
    // only one enemy tile, straight ahead of her, with her teammate in the line
    paintAll(m, TEAM.ORANGE);
    const tile = cellCenter(30, 60); m.grid.setCell(30, 60, TEAM.LETTUCE, 1);
    place(a, tile.x, tile.y + 8 * CONFIG.grid.tile); place(b, tile.x, tile.y + 4 * CONFIG.grid.tile);
    a.entity.facing = 0; b.entity.facing = 0;
    let through = 0;
    for (let i = 0; i < 8 * 30; i++) {
      m.update(DT);
      // (a shot of hers that has gone past her teammate along a line through his body)
      for (const pr of m.projectiles) if (pr.by === m.commanders.indexOf(a)) {
        const sx = pr.x - pr.dx * pr.traveled, sy = pr.y - pr.dy * pr.traveled;
        const t = segmentHitsCircle(sx, sy, pr.x, pr.y, b.entity.x, b.entity.y, b.body.r);
        if (t !== null && t < 1) through++;
      }
    }
    expect(through).toBe(0);
    expect(m.grid.ownerAt(30, 60)).toBe(TEAM.ORANGE);   // it got a clear line (another spot) and painted it
  });

  it('waits its turn at a busy reload table (never two using one, never inside each other)', () => {
    DRIVE.on = true;
    const m = new Match({ mode: 'auto', format: '2v2', seed: 2 });
    m.autoDeploy[TEAM.LETTUCE] = false;
    const a = m.byId('orange-1')!, b = m.byId('orange-2')!;
    const t = m.tablesFor(TEAM.ORANGE)[0];
    // only that table: the others pushed off the map for this test
    const all = m.tables as unknown as { team: number }[];
    for (let k = all.length - 1; k >= 0; k--) if (all[k].team === TEAM.ORANGE && all[k] !== (t as unknown)) all.splice(k, 1);
    place(a, t.spot.x - 30, t.spot.y + 40); place(b, t.spot.x + 30, t.spot.y + 40);
    a.weapon.ammo = 0; b.weapon.ammo = 0;
    let both = 0, worst = Infinity, waited = 0;
    const refills = [0, 0], last = [0, 0];
    for (let i = 0; i < 20 * 30; i++) {
      m.update(DT);
      [a, b].forEach((c, k) => { if (c.weapon.ammo > last[k] + 10) refills[k]++; last[k] = c.weapon.ammo; });
      if (a.table.phase === 'using' && b.table.phase === 'using' && a.table.at === b.table.at) both++;
      if ((a.table.phase === 'using') !== (b.table.phase === 'using')) waited++;
      worst = Math.min(worst, gapOf(a, b));
    }
    DRIVE.on = false;
    expect(both).toBe(0);
    expect(waited).toBeGreaterThan(0);
    expect(worst).toBeGreaterThan(-0.5);
    expect(refills).toEqual([1, 1]);   // both refilled, in turn
  });

  it('a full 7-minute 2v2 Auto match: nobody inside anybody, nobody stuck for long, saves keep their bodies', () => {
    DRIVE.on = true;
    for (const seed of [1, 2]) {
      const m = new Match({ mode: 'auto', format: '2v2', seed });
      m.autoDeploy[TEAM.ORANGE] = true;
      m.commanders.forEach((c, k) => { c.body = bodyShapeFor(k % 2 === 1, k % 2 === 0, k === 0 ? 200 : 100); });
      let worst = Infinity, stillMost = 0;
      const still = m.commanders.map(() => 0), was = m.commanders.map(c => ({ x: c.entity.x, y: c.entity.y }));
      for (let i = 0; i < 7 * 60 * 30 && m.phase === 'running'; i++) {
        m.update(DT);
        for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) worst = Math.min(worst, gapOf(m.commanders[a], m.commanders[b]));
        m.commanders.forEach((c, k) => {
          const wants = c.table.phase === 'going';
          const d = Math.hypot(c.entity.x - was[k].x, c.entity.y - was[k].y);
          still[k] = wants && d < 0.05 ? still[k] + DT : 0; stillMost = Math.max(stillMost, still[k]);
          was[k] = { x: c.entity.x, y: c.entity.y };
        });
        if (i === 3 * 60 * 30) {
          const back = restore<Match>(snapshot(m));
          expect(back.commanders.map(c => c.body.bellyR)).toEqual(m.commanders.map(c => c.body.bellyR));
          expect(back.solids.length).toBe(8);
        }
      }
      console.log(`seed ${seed}: closest ${(worst / U * 100).toFixed(1)} cm, longest stuck ${stillMost.toFixed(1)} s, unstuck ${m.commanders.map(c => c.unstuck).join('/')}, ${m.percents().orange}%`);
      expect(worst).toBeGreaterThan(-1);
      expect(stillMost).toBeLessThan(3);
    }
    DRIVE.on = false;
  });
});
