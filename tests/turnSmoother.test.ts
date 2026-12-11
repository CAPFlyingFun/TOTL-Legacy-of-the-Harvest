/* v0.3.50 smooth turning: 3 s per 360° in proportion, slow-fast-slow, short way, bends mid-turn. Visual only. */
import { describe, it, expect, beforeEach } from 'vitest';
import { TurnSmoother, TURN_SMOOTH } from '../src/characters/turnSmoother';

const DEG = Math.PI / 180;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** run at `fps` until within 0.5° (or `most` s); returns seconds taken and the speed seen each frame */
function turnTime(from: number, to: number, fps = 60, most = 5) {
  const t = new TurnSmoother(); t.reset(from);
  const speeds: number[] = []; let s = 0;
  while (s < most) { t.step(1 / fps, to); s += 1 / fps; speeds.push(Math.abs(t.vel) / DEG); if (Math.abs(wrap(t.angle - to)) < 0.5 * DEG && Math.abs(t.vel) < 1e-6) break; }
  return { s, speeds, t };
}

beforeEach(() => { TURN_SMOOTH.full = 3; });

describe('smooth turning (v0.3.50)', () => {
  it('turn time is in proportion to the angle: 45° 0.375 s, 90° 0.75 s, 180° 1.5 s', () => {
    for (const [deg, sec] of [[45, 0.375], [90, 0.75], [180, 1.5]]) expect(turnTime(0, deg * DEG).s).toBeCloseTo(sec, 1);
  });

  it('speed is a smooth hill: slow at both ends, fastest in the middle', () => {
    const { speeds } = turnTime(0, 180 * DEG);
    const n = speeds.length, peak = Math.max(...speeds), at = speeds.indexOf(peak) / n;
    expect(at).toBeGreaterThan(0.4); expect(at).toBeLessThan(0.6);
    expect(speeds[Math.floor(n * 0.05)]).toBeLessThan(peak * 0.25);
    expect(speeds[Math.floor(n * 0.95)]).toBeLessThan(peak * 0.25);
    // no jumps: frame to frame the speed changes gently
    for (let i = 1; i < n; i++) expect(Math.abs(speeds[i] - speeds[i - 1])).toBeLessThan(peak * 0.06);
  });

  it('goes the short way across 0° / 360°', () => {
    const { t } = turnTime(170 * DEG, -170 * DEG);
    expect(Math.abs(wrap(t.angle + 170 * DEG)) / DEG).toBeLessThan(0.5);
    expect(turnTime(170 * DEG, -170 * DEG).s).toBeLessThan(0.3);   // 20°, not 340°
  });

  it('a reversal mid-turn slows down first: no snap, the angle stays continuous', () => {
    const t = new TurnSmoother(); t.reset(0);
    for (let i = 0; i < 30; i++) t.step(1 / 60, 120 * DEG);   // half a second toward 120°
    let prev = t.angle, maxJump = 0;
    const v0 = t.vel; expect(v0).toBeGreaterThan(0);
    for (let i = 0; i < 180; i++) { t.step(1 / 60, -60 * DEG); maxJump = Math.max(maxJump, Math.abs(wrap(t.angle - prev))); prev = t.angle; }
    expect(maxJump / DEG).toBeLessThan(4);                       // never more than a few degrees a frame
    expect(Math.abs(wrap(t.angle + 60 * DEG)) / DEG).toBeLessThan(1);
  });

  it('small corrections stay quick', () => {
    expect(turnTime(0, 5 * DEG).s).toBeLessThanOrEqual(0.14);
  });

  it('the same turn looks the same at 30 and 60 frames a second', () => {
    const a = turnTime(0, 90 * DEG, 30), b = turnTime(0, 90 * DEG, 60);
    expect(Math.abs(a.s - b.s)).toBeLessThan(0.05);
  });

  it('tracking a target that circles at 90°/s keeps up without going faster than the 3 s rule allows', () => {
    const t = new TurnSmoother(); t.reset(0);
    let target = 0, peak = 0;
    for (let i = 0; i < 600; i++) { target += 90 * DEG / 60; t.step(1 / 60, target); peak = Math.max(peak, Math.abs(t.vel)); }
    expect(Math.abs(wrap(target - t.angle)) / DEG).toBeLessThan(25);
    expect(peak / DEG).toBeLessThan(200);   // a 180° turn peaks at ~188°/s
  });

  it('the full-turn time is adjustable', () => {
    TURN_SMOOTH.full = 6;
    expect(turnTime(0, 90 * DEG).s).toBeCloseTo(1.5, 1);
  });
  it('v0.3.69: after a reset it stays where it was reset to (it had jumped back to where an old turn began)', () => {
    const t = new TurnSmoother(); t.reset(0); for (let i = 0; i < 60; i++) t.step(1 / 60, 0);
    for (const a of [2, -2, 3, 1.34]) { t.reset(a); expect(t.step(1 / 60, a)).toBeCloseTo(a, 6); }
    // reset every frame (the pre-battle screen's faceAll), as a resumed match facing 115 degrees
    for (let i = 0; i < 30; i++) { t.reset(2); expect(t.step(1 / 60, 2)).toBeCloseTo(2, 6); }
  });
});
