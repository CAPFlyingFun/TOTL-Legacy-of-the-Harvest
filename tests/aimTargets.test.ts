// v0.3.99 Semi-Auto's auto-aim, GDM's (sim/aimTargets.ts): the pick most in front, the camera's yaw in first
// person / shoulder, not aimed beyond her reach of the way she goes, and the hysteresis that keeps her on one.
import { describe, it, expect } from 'vitest';
import { Match } from '../src/sim/match';
import { CONFIG, TEAM } from '../src/sim/config';
import { cellCenter, cellAt } from '../src/sim/combat';
import { AIM_PICK, AIM_TURN, aimedNow, pickScore } from '../src/sim/aimTargets';

const DEG = Math.PI / 180;
const ROW = 50, COL = 25;
/** All the field ours but the tiles given (Lettuce), her standing at (COL, ROW) facing up the field, in Semi. */
function field(enemy: [number, number][], hp = 1) {
  const m = new Match({ bot: false, seed: 7 });
  for (let r = 0; r < CONFIG.grid.rows; r++) for (let c = 0; c < CONFIG.grid.cols; c++) m.grid.setCell(c, r, TEAM.ORANGE, 1);
  for (const [c, r] of enemy) m.grid.setCell(c, r, TEAM.LETTUCE, hp);
  const p = cellCenter(COL, ROW);
  m.commander.x = p.x; m.commander.y = p.y; m.commander.facing = 0;
  m.player.gunFacing = 0;
  m.mode = 'semi';
  return m;
}
const step = (m: Match, n = 1) => { for (let i = 0; i < n; i++) m.update(1 / 30); };
const picked = (m: Match) => { const t = m.player.ai.target; return t ? cellAt(t.x, t.y) : null; };

describe("Semi's auto-aim is GDM's (v0.3.99)", () => {
  it("GDM's score: how much of the way to it points the way she faces, a little for nearer, a little for the current one", () => {
    // dead ahead at half the reach: 1 + 0.4 x 0.5
    expect(pickScore(0, -10, 0, 10, 20, false)).toBeCloseTo(1.2, 9);
    // square to her side, at the reach: 0 + 0
    expect(pickScore(10, 0, 0, 20, 20, false)).toBeCloseTo(0, 9);
    // the one she aims at already
    expect(pickScore(10, 0, 0, 20, 20, true)).toBeCloseTo(AIM_PICK.current, 9);
    expect([AIM_PICK.nearer, AIM_PICK.current]).toEqual([0.4, 0.1]);
    expect([AIM_TURN.reach, AIM_TURN.aimHold, AIM_TURN.raiseWithin].map(a => Math.round(a / DEG))).toEqual([90, 8, 30]);
  });

  it('picks the target most in front of her, not the nearest one behind her', () => {
    const m = field([[COL, ROW - 10], [COL, ROW + 6]]);   // ahead 10 tiles; behind, nearer, 6 tiles
    step(m);
    expect(picked(m)).toEqual({ col: COL, row: ROW - 10 });
    expect(m.player.frontAimed).toBe(true);
    expect(m.autoTarget).not.toBeNull();
  });

  it('first person / shoulder: picks the one most in front of the CAMERA, whichever way her gun points', () => {
    const ahead: [number, number] = [COL, ROW - 10], right: [number, number] = [COL + 10, ROW];
    const a = field([ahead, right]);
    step(a);
    expect(picked(a)).toEqual({ col: ahead[0], row: ahead[1] });   // (no camera: the way her gun points, up the field)
    const b = field([ahead, right]);
    b.player.pickYaw = 90 * DEG; b.player.firstView = true;          // the camera looks right
    step(b);
    expect(picked(b)).toEqual({ col: right[0], row: right[1] });
  });

  it('moving (third person): a target further round than her reach of the way she goes is not aimed at: no aim, no shots', () => {
    const m = field([[COL, ROW + 6]]);   // only behind her
    const ammo = m.weapon.ammo;
    m.moveY = -1;                         // she runs up the field, away from it
    step(m, 30);
    expect(m.player.moveHeading).not.toBeNull();
    expect(picked(m)).toEqual({ col: COL, row: ROW + 6 });   // (it is still her pick...)
    expect(m.player.frontAimed).toBe(false);                 // (...but not aimed at)
    expect(m.autoTarget).toBeNull();
    expect(m.weapon.ammo).toBe(ammo);
    // standing again she turns to it, aims and fires (and paints it)
    m.moveY = 0;
    let aimed = false;
    for (let i = 0; i < 120; i++) { step(m); if (m.player.moveHeading === null && m.player.frontAimed) aimed = true; }
    expect(aimed).toBe(true);
    expect(m.weapon.ammo).toBeLessThan(ammo);
    expect(m.grid.ownerAt(COL, ROW + 6)).toBe(TEAM.ORANGE);
  });

  it('first person, moving: aimed at whatever is picked (GDM: the camera is her look)', () => {
    expect(aimedNow(false, true, 180 * DEG, 0)).toBe(true);
    expect(aimedNow(false, false, 180 * DEG, 0)).toBe(false);
    expect(aimedNow(false, false, 0, null)).toBe(true);    // standing: aimed (her arms rise within 30° of it: drawn)
    expect(aimedNow(true, false, null, 0)).toBe(false);    // nothing picked
  });

  it('hysteresis: once aimed, kept 8° past her 90° reach; not aimed yet, not until within 90°', () => {
    expect(aimedNow(false, false, 89 * DEG, 0)).toBe(true);
    expect(aimedNow(false, false, 95 * DEG, 0)).toBe(false);
    expect(aimedNow(true, false, 95 * DEG, 0)).toBe(true);
    expect(aimedNow(true, false, -97.9 * DEG, 0)).toBe(true);
    expect(aimedNow(true, false, 98.1 * DEG, 0)).toBe(false);
  });

  it('hysteresis: the target she aims at keeps her over an equal one beside it (no flicking)', () => {
    // two tiles mirror images left and right of her line: whichever she has, she keeps
    const L: [number, number] = [COL - 5, ROW - 10], R: [number, number] = [COL + 5, ROW - 10];
    const m = field([L, R], 100);   // (tiles that hold out: they stay targets)
    step(m);
    const first = picked(m)!;
    for (let i = 0; i < 10; i++) { step(m); expect(picked(m)).toEqual(first); }
    // ...even with her gun turned a little toward the other one (less than the 0.1 bonus)
    const other = first.col === L[0] ? R : L;
    m.player.pickYaw = (other === R ? 3 : -3) * DEG;
    step(m);
    expect(picked(m)).toEqual(first);
  });
});
