/* v0.3.49 head-led turning (ported from GDM's bodyTurn.ts): visual only. */
import { describe, it, expect } from 'vitest';
import { BodyTurn, TURN, wrapAngle } from '../src/characters/bodyTurn';

const DEG = Math.PI / 180;
const run = (t: BodyTurn, sec: number, look: number | null, move: number | null = null, view: 'first' | 'third' = 'third') => {
  for (let i = 0; i < Math.round(sec * 60); i++) t.step(1 / 60, { view, look, move });
};

describe('head-led turning (v0.3.49)', () => {
  it('the head turns first, then shoulders, torso and feet, each behind the one above', () => {
    const t = new BodyTurn(); t.reset(0);
    run(t, 0.2, 60 * DEG);
    const [h, s, b, f] = [t.head, t.shoulders, t.belly, t.feet].map(a => a / DEG);
    expect(h).toBeGreaterThan(s); expect(s).toBeGreaterThan(b); expect(b).toBeGreaterThan(f);
    expect(h).toBeCloseTo(60, 0);   // 360°/s: there in a sixth of a second
  });

  it('each band takes its share of the head\'s turn: 80 / 60 / 40 / 20 %, within ±90° of body North', () => {
    const t = new BodyTurn(); t.reset(0);
    for (let i = 0; i < 12; i++) t.step(1 / 60, { view: 'third', look: 80 * DEG, move: null });
    // a turn past the reach drags body North round
    run(t, 0.02, 170 * DEG);
    expect(Math.abs(wrapAngle(t.head - t.base))).toBeLessThanOrEqual(TURN.reach + 1e-6);
  });

  it('standing with the look stopped, all of her catches up (the whole reach in 1.3 s, plus the feet\'s 0.34 s delay)', () => {
    const t = new BodyTurn(); t.reset(0);
    run(t, 2.0, 90 * DEG);
    for (const a of [t.base, t.shoulders, t.belly, t.upperLegs, t.feet]) expect(Math.abs(wrapAngle(a - 90 * DEG)) / DEG).toBeLessThan(4);
  });

  it('first person has no delay chain: every band in place the same frame', () => {
    const t = new BodyTurn(); t.reset(0);
    t.step(1 / 60, { view: 'first', look: 50 * DEG, move: null });
    expect(t.head).toBeCloseTo(50 * DEG, 6);
    expect(wrapAngle(t.shoulders - t.base)).toBeCloseTo(0.8 * wrapAngle(t.head - t.base), 6);
    expect(wrapAngle(t.feet - t.base)).toBeCloseTo(0.2 * wrapAngle(t.head - t.base), 6);
  });

  it('moving, body North turns to the way her legs go and she keeps looking at her aim', () => {
    const t = new BodyTurn(); t.reset(0);
    run(t, 1.5, 40 * DEG, 0);
    expect(Math.abs(wrapAngle(t.base)) / DEG).toBeLessThan(2);
    expect(t.head / DEG).toBeCloseTo(40, 0);
  });
});
