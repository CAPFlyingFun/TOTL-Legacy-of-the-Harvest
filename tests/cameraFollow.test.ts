import { describe, it, expect, vi, afterEach } from 'vitest';
import { CameraRig, FOLLOW_RESUME_MS } from '../src/render/cameraRig';

/** v0.3.32 camera follow modes: On always, Off never, Auto pauses 3 s after each press. */
afterEach(() => vi.useRealTimers());

function rig() {
  vi.useFakeTimers({ toFake: ['performance'] });
  const r = new CameraRig(1000, 2000);
  r.zoom = 2;                         // following only matters when zoomed in
  return r;
}
const step = (r: CameraRig, n = 60) => { for (let i = 0; i < n; i++) r.follow(100, 100, 1 / 30); };

describe('camera follow modes (v0.3.32)', () => {
  it('Auto is the default and follows when nothing is pressed', () => {
    const r = rig();
    expect(r.followMode).toBe('auto');
    const x0 = r.cx; step(r);
    expect(r.cx).toBeLessThan(x0 - 50);
  });

  it('Auto: a press pauses following, it resumes 3 s after the LAST press', () => {
    const r = rig();
    r.holdFollow();
    const x0 = r.cx; step(r);
    expect(r.cx).toBe(x0);
    vi.advanceTimersByTime(2000); r.holdFollow();          // pressed again: the 3 s start over
    vi.advanceTimersByTime(FOLLOW_RESUME_MS - 100); step(r, 5);
    expect(r.cx).toBe(x0);
    vi.advanceTimersByTime(200); step(r);
    expect(r.cx).toBeLessThan(x0 - 50);
  });

  it('On: always follows, even right after a pan/press', () => {
    const r = rig(); r.followMode = 'on';
    r.following = false; r.holdFollow();
    const x0 = r.cx; step(r);
    expect(r.cx).toBeLessThan(x0 - 50);
  });

  it('Off: never follows', () => {
    const r = rig(); r.followMode = 'off';
    const x0 = r.cx; vi.advanceTimersByTime(10_000); step(r);
    expect(r.cx).toBe(x0);
  });
});
