// v0.3.99 GDM's vitals (src/vitals/, unchanged) wired to GDM's pace as GDM's main.ts does: her stamina drains while she
// sprints, she goes WINDED at empty (the stick does nothing), and her vitals are saved with the match.
import { describe, it, expect } from 'vitest';
import { Match } from '../src/sim/match';
import { Pace, PACES } from '../src/input/pace';
import { HeroineVitals } from '../src/vitals/heroineVitals';
import { vitalsBodyOf } from '../src/sim/commander';
import { snapshot, restore } from '../src/sim/snapshot';

describe("GDM's vitals (v0.3.99)", () => {
  it('stamina drains at a sprint, and at empty she is winded until her breathing is down (GDM main.ts loop)', () => {
    const pace = new Pace(), v = new HeroineVitals({ age: 28 });
    const dt = 1 / 30;
    let limits = v.reading, t = 0, windedAt = -1;
    // the stick at its edge: a walk at once, then up to a sprint, until she runs out
    while (t < 120) {
      pace.step(dt, 1, limits);
      v.step(dt, { speed: pace.speed, firing: false });
      limits = v.reading;
      t += dt;
      if (pace.holdLeft > 0) { windedAt = t; break; }
    }
    // (a sprint empties a fresh 100-point pool in about 40 s: GDM's -2.5 points a second)
    expect(windedAt).toBeGreaterThan(30);
    expect(windedAt).toBeLessThan(60);
    expect(v.reading.stamina).toBeLessThan(0.01);
    expect(pace.name).toBe('Winded');
    // bent over: the stick does nothing, she stops
    for (let i = 0; i < 60; i++) { pace.step(dt, 1, limits); v.step(dt, { speed: pace.speed, firing: false }); limits = v.reading; }
    expect(pace.level).toBe(0);
    expect(pace.speed).toBeLessThan(PACES[0].speed);
    // held at least `windedLeast` (5 s), then she straightens up and moves again
    let free = -1;
    for (let i = 0; i < 30 * 40 && free < 0; i++) {
      pace.step(dt, 1, limits); v.step(dt, { speed: pace.speed, firing: false }); limits = v.reading;
      if (pace.holdLeft <= 0) free = i * dt + 2;
    }
    expect(free).toBeGreaterThan(5);
    for (let i = 0; i < 10; i++) { pace.step(dt, 1, limits); v.step(dt, { speed: pace.speed, firing: false }); limits = v.reading; }
    expect(pace.level).toBeGreaterThanOrEqual(1);
  });

  it("each commander has its own character's vitals; a man's are his (no pregnancy)", () => {
    const m = new Match({ bot: true, seed: 3, cast: { 'orange-1': 'sterling-nathan', 'lettuce-1': 'gray-sue' } as Record<string, string> });
    expect(vitalsBodyOf('sterling-nathan').male).toBe(true);
    expect(vitalsBodyOf('gray-sue').male).toBeFalsy();
    for (const c of m.commanders) expect(c.vitals).toBeInstanceOf(HeroineVitals);
    expect(m.commanders[0].vitals).not.toBe(m.commanders[1].vitals);
  });

  it('in a match, the player sprinting to empty goes winded and stops; her vitals come back with a saved match', () => {
    const m = new Match({ bot: false, seed: 5 });
    const pl = m.player;
    m.moveX = 0; m.moveY = -1;
    for (let i = 0; i < 45; i++) m.update(1 / 30);
    expect(pl.pace.level).toBeGreaterThan(2);
    // stamina used up (as 40 s of sprinting would), her vitals stepped at a sprint outside the match
    for (let i = 0; i < 2000 && pl.vitals.reading.stamina > 0.001; i++) pl.vitals.step(0.05, { speed: PACES[3].speed, firing: false });
    expect(pl.vitals.reading.stamina).toBeLessThanOrEqual(0.001);
    m.update(1 / 30);
    expect(pl.pace.holdLeft).toBeGreaterThan(0);
    expect(pl.pace.name).toBe('Winded');
    for (let i = 0; i < 30; i++) m.update(1 / 30);
    expect(pl.pace.speed).toBeLessThan(0.5);
    // saved and loaded: the same vitals carry on
    const back = restore<Match>(snapshot(m));
    expect(back.player.vitals).toBeInstanceOf(HeroineVitals);
    expect(back.player.vitals.reading.stamina).toBeCloseTo(pl.vitals.reading.stamina, 6);
    expect(back.player.vitals.reading.heartRate).toBeCloseTo(pl.vitals.reading.heartRate, 6);
    expect(back.player.pace.holdLeft).toBeCloseTo(pl.pace.holdLeft, 6);
  });
});
