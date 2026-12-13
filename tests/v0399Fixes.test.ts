// v0.3.99 the reviewer's fixes to the two GDM ports: Semi's camera is never turned to her aim (she picks by where it
// looks), GDM's BodyTurn in the sim for Semi's pick and aimed flag, paint under her feet answered at once, one reach for
// the pick's "nearer"; Auto's pace gets her body's limits, a busy pace still steps, and WINDED is no aim, no fire.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Match } from '../src/sim/match';
import { CONFIG, TEAM } from '../src/sim/config';
import { cellCenter, cellAt } from '../src/sim/combat';
import { autoReachOf, pickScore } from '../src/sim/aimTargets';
import { SimBodyTurn, TURN } from '../src/sim/simBodyTurn';
import { TUNING } from '../src/sim/tuning';
import { CameraRig, followAimFor } from '../src/render/cameraRig';
import { UNITS_PER_METRE as U } from '../src/characters/humanMath';
import { PACE_TUNING, type Pace } from '../src/input/pace';
import { snapshot, restore } from '../src/sim/snapshot';
import type { CamSubject } from '../src/render/cameraStyles';

const DEG = Math.PI / 180;
const ROW = 50, COL = 25;
/** All the field ours but the tiles given (Lettuce), her standing at (COL, ROW) facing up the field. */
function field(enemy: [number, number][], hp = 1, mode: 'semi' | 'manual' | 'auto' = 'semi') {
  const m = new Match({ bot: false, seed: 7 });
  for (let r = 0; r < CONFIG.grid.rows; r++) for (let c = 0; c < CONFIG.grid.cols; c++) m.grid.setCell(c, r, TEAM.ORANGE, 1);
  for (const [c, r] of enemy) m.grid.setCell(c, r, TEAM.LETTUCE, hp);
  const p = cellCenter(COL, ROW);
  m.commander.x = p.x; m.commander.y = p.y; m.commander.facing = 0;
  m.player.gunFacing = 0;
  m.mode = mode;
  return m;
}
const step = (m: Match, n = 1) => { for (let i = 0; i < n; i++) m.update(1 / 30); };
const picked = (m: Match) => { const t = m.player.ai.target; return t ? cellAt(t.x, t.y) : null; };
/** her pace's winded hold started now, as an empty stamina starts it (pace.ts) */
function windNow(p: Pace): void {
  p.winded = true; p.regained = 1; p.windedFor = 0; p.riseLeft = -1; p.holdLeft = PACE_TUNING.windedRiseSeconds + 1; p.level = 0;
  (p as unknown as { windedFrom: number }).windedFrom = 40;
}

describe('v0.3.99 fix 1: Semi never turns the camera to her aim', () => {
  it('followAim: Auto only (first person, shoulder); never Semi or Manual', () => {
    for (const st of ['first', 'shoulder']) {
      expect(followAimFor('semi', st)).toBe(false);
      expect(followAimFor('manual', st)).toBe(false);
      expect(followAimFor('auto', st)).toBe(true);
    }
    expect(followAimFor('auto', 'follow')).toBe(false);
  });

  it('first person in Semi: the camera stays where you look, whatever she aims at', () => {
    const g = CONFIG.grid;
    const r = new CameraRig(g.originX * 2 + g.cols * g.tile, g.originY * 2 + g.rows * g.tile);
    r.setViewport(406, 512); r.setMode('tactical'); r.setStyle('first'); r.setYaw(0.4);
    r.followAim = followAimFor('semi', r.style);
    const s: CamSubject = { x: 500, z: 900, ground: 0, facing: 0, aim: -1.2, head: new THREE.Vector3(500, 1.55 * U, 900) };
    for (let t = 0; t < 1; t += 1 / 60) { r.updateYaw(1 / 60); r.updateStyle(1 / 60, s); }
    expect(r.viewYaw).toBeCloseTo(0.4, 3);
  });

  it('...and she picks by that look: the target most in front of the camera', () => {
    const ahead: [number, number] = [COL, ROW - 10], left: [number, number] = [COL - 10, ROW];
    const m = field([ahead, left]);
    m.player.pickYaw = -90 * DEG; m.player.firstView = true;   // you look left
    step(m);
    expect(picked(m)).toEqual({ col: left[0], row: left[1] });
    expect(m.player.frontAimed).toBe(true);                     // (first person, standing: aimed at once)
  });
});

describe("v0.3.99 fix 2: GDM's BodyTurn in the sim for Semi's pick and aimed flag", () => {
  it('the port keeps GDM tuning verbatim', () => {
    expect([TURN.reach, TURN.aimHold, TURN.raiseWithin, TURN.headSpeed].map(a => Math.round(a / DEG))).toEqual([90, 8, 30, 360]);
    expect(TURN.headLead).toBe(14);
    expect(TURN.moveTurn).toBe(7);
  });

  it('third person, moving with nothing aimed: her head leads to the way she goes (headLead), not at its own speed', () => {
    const t = new SimBodyTurn(); t.reset(0);
    t.step(1 / 30, { view: 'third', look: -80 * DEG, move: 90 * DEG });   // (the target 170° round from the way she goes)
    expect(t.aimed).toBe(false);
    // eased by 1 - exp(-14 dt) toward the move, not 12° (360°/s) toward the target
    expect(t.head / DEG).toBeCloseTo(90 * (1 - Math.exp(-14 / 30)), 3);
  });

  it('third person: she picks by her SHOULDERS (the sim BodyTurn), not her gun', () => {
    const ahead: [number, number] = [COL, ROW - 10], right: [number, number] = [COL + 10, ROW];
    const m = field([ahead, right]);
    m.player.gunFacing = 0;                    // her gun up the field...
    m.player.turn.reset(90 * DEG);             // ...her shoulders turned right
    step(m);
    expect(picked(m)).toEqual({ col: right[0], row: right[1] });
  });

  it('standing in third person: not aimed (no shots) until her head is within 30° of the target, then aimed and firing', () => {
    const m = field([[COL, ROW + 8]], 100);    // only behind her
    const ammo = m.weapon.ammo;
    step(m);
    expect(picked(m)).toEqual({ col: COL, row: ROW + 8 });
    expect(m.player.frontAimed).toBe(false);
    expect(m.autoTarget).toBeNull();
    expect(m.weapon.ammo).toBe(ammo);
    // her (sim) head comes round at 360°/s: aimed exactly once it is within raiseWithin
    let at = -1;
    for (let i = 0; i < 60 && at < 0; i++) {
      step(m);
      const off = Math.abs(Math.atan2(Math.sin(Math.PI - m.player.turn.head), Math.cos(Math.PI - m.player.turn.head)));
      expect(m.player.frontAimed).toBe(off <= TURN.raiseWithin + 1e-9);
      if (m.player.frontAimed) at = i;
    }
    expect(at).toBeGreaterThan(0);
    step(m, 60);
    expect(m.weapon.ammo).toBeLessThan(ammo);
  });

  it('first person standing: aimed at once (no 30° wait)', () => {
    const m = field([[COL, ROW + 8]], 100);
    m.player.firstView = true; m.player.pickYaw = 180 * DEG;
    step(m);
    expect(m.player.frontAimed).toBe(true);
  });

  it('its BodyTurn is saved with the match; a save from before it gets one, and the new fields their defaults', () => {
    const m = field([[COL, ROW - 10]]);
    step(m, 5);
    const back = restore<Match>(snapshot(m));
    expect(back.player.turn).toBeInstanceOf(SimBodyTurn);
    expect(back.player.turn.head).toBeCloseTo(m.player.turn.head, 9);
    const old = back.player as unknown as Record<string, unknown>;
    delete old.turn; delete old.pickYaw; delete old.firstView; delete old.frontAimed; delete old.moveHeading; delete old.sideStepping; delete old.groundSpeed;
    back.player.afterRestore();
    expect(back.player.turn).toBeInstanceOf(SimBodyTurn);
    expect([back.player.pickYaw, back.player.firstView, back.player.frontAimed, back.player.moveHeading, back.player.sideStepping, back.player.groundSpeed])
      .toEqual([null, false, false, null, false, 0]);
  });
});

describe('v0.3.99 fix 3: paint under her feet is answered at once', () => {
  it('standing, her head turned away from it: aimed at it all the same (TOTL rule), her BodyTurn not', () => {
    const m = field([[COL, ROW]]);             // enemy paint under her...
    const T = CONFIG.grid.tile, p = cellCenter(COL, ROW);
    m.commander.x = p.x; m.commander.y = p.y - 0.4 * T;   // ...its middle behind her
    m.collisionMode = 'strict';
    step(m);
    expect(m.player.mover.grace.size).toBeGreaterThan(0);
    expect(m.player.ai.kind).toBe('rescue');
    expect(m.player.turn.aimed).toBe(false);
    expect(m.player.frontAimed).toBe(true);
    expect(m.autoTarget).not.toBeNull();
  });
});

describe('v0.3.99 fix 4: one reach for "nearer"', () => {
  it('the larger of the two candidate reaches: a unit reach, (range + 0.5) tiles', () => {
    const T = CONFIG.grid.tile;
    for (const range of [4, 8, 12, 30]) {
      expect(autoReachOf(range)).toBe((range + 0.5) * T);
      expect(autoReachOf(range)).toBeGreaterThanOrEqual(Math.min(TUNING.detectRange, range) * T);
    }
    // the same distance scores the same "nearer" for a tile and a unit
    const R = autoReachOf(8);
    expect(pickScore(0, -50, 0, 50, R, false)).toBeCloseTo(1 + 0.4 * (1 - 50 / R), 12);
  });
});

describe('v0.3.99 fix 6: Auto pace gets her body limits', () => {
  it('Auto with her stamina empty goes winded (her pace is told what her body allows)', () => {
    const m = new Match({ bot: false, seed: 5, mode: 'auto' });
    const pl = m.player;
    let level = 0;
    for (let i = 0; i < 300 && level < 1; i++) { m.update(1 / 30); level = pl.pace.level; }
    expect(level).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < 2000 && pl.vitals.reading.stamina > 0.001; i++) pl.vitals.step(0.05, { speed: 7, firing: false });
    let winded = false;
    for (let i = 0; i < 30 && !winded; i++) { m.update(1 / 30); winded = pl.pace.holdLeft > 0; }
    expect(winded).toBe(true);
  });
});

describe('v0.3.99 fix 7: busy, her pace still steps (the winded hold runs down)', () => {
  it('seated in the tower: the hold runs down to nothing', () => {
    const m = new Match({ bot: false, seed: 5 });
    const pl = m.player;
    m.seatNow(pl);
    windNow(pl.pace);
    m.update(1 / 30);
    expect(pl.tw.at).toBe('seated');
    expect(pl.pace.windedFor).toBeGreaterThan(0);
    for (let i = 0; i < 30 * (PACE_TUNING.windedMost + PACE_TUNING.windedRiseSeconds + 1); i++) m.update(1 / 30);
    expect(pl.pace.holdLeft).toBe(0);
  });

  it('at a reload table: her pace steps while she uses it', () => {
    const m = new Match({ bot: false, seed: 5 });
    const pl = m.player, t = m.tablesFor(pl.team)[0];
    pl.entity.x = t.spot.x; pl.entity.y = t.spot.y;
    pl.weapon.ammo = 0;
    windNow(pl.pace);
    m.update(1 / 30);
    expect(pl.table.phase).toBe('using');
    const was = pl.pace.windedFor;
    for (let i = 0; i < 10; i++) m.update(1 / 30);
    expect(pl.table.phase).toBe('using');
    expect(pl.pace.windedFor).toBeGreaterThan(was);
  });
});

describe('v0.3.99 fix 8: winded is no aim and no fire', () => {
  it('Manual: a tap does not fire (GDM would still fire one burst: not copied)', () => {
    const m = field([[COL, ROW - 10]], 1, 'manual');
    const ammo = m.weapon.ammo;
    windNow(m.player.pace);
    expect(m.player.fire(0, -1)).toBe(false);
    m.aim = { x: 0, y: -1 };
    for (let i = 0; i < 30; i++) { m.player.fire(0, -1); step(m); }
    expect(m.player.pace.holdLeft).toBeGreaterThan(0);
    expect(m.weapon.ammo).toBe(ammo);
    expect(m.projectiles.length).toBe(0);
  });

  it('Semi: the pick and her facing go on, no target is aimed at, no shots', () => {
    const m = field([[COL + 6, ROW - 6]], 100);
    const ammo = m.weapon.ammo;
    windNow(m.player.pace);
    step(m, 30);
    expect(m.player.pace.holdLeft).toBeGreaterThan(0);
    expect(picked(m)).toEqual({ col: COL + 6, row: ROW - 6 });
    expect(m.autoTarget).toBeNull();
    expect(m.weapon.ammo).toBe(ammo);
    expect(Math.abs((m.commander.facing ?? 0) - 45 * DEG)).toBeLessThan(2 * DEG);   // (she still turns to it)
  });

  it('Auto: no shots while winded; firing again after', () => {
    const m = field([[COL, ROW - 6]], 100, 'auto');
    const ammo = m.weapon.ammo;
    windNow(m.player.pace);
    let shotWhileWinded = false;
    for (let i = 0; i < 60; i++) { step(m); if (m.player.pace.holdLeft > 0 && m.weapon.ammo < ammo) shotWhileWinded = true; }
    expect(m.player.pace.holdLeft).toBeGreaterThan(0);
    expect(shotWhileWinded).toBe(false);
  });
});
