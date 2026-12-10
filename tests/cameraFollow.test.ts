import { describe, it, expect } from 'vitest';
import { CameraRig } from '../src/render/cameraRig';

/**
 * v0.3.35 camera follow: follows your character by default; sliding the
 * camera or Fit disconnects it, the Follow button (resumeFollow) reconnects.
 * Zooming and turning / tilting keep it connected. No timers.
 */
function rig() {
  const r = new CameraRig(1000, 2000);
  r.zoom = 2;                         // following only matters when zoomed in
  r.apply();
  return r;
}
const step = (r: CameraRig, n = 60) => { for (let i = 0; i < n; i++) r.follow(100, 100, 1 / 30); };

describe('camera follow (v0.3.35)', () => {
  it('follows your character by default', () => {
    const r = rig();
    expect(r.following).toBe(true);
    const x0 = r.cx; step(r);
    expect(r.cx).toBeLessThan(x0 - 50);
  });

  it('sliding the camera disconnects it — and it stays put (no 3 s snap back)', () => {
    const r = rig();
    r.pan(500, 500, 400, 450);
    expect(r.following).toBe(false);
    const x0 = r.cx, z0 = r.cz; step(r, 600);          // 20 s of frames
    expect(r.cx).toBe(x0); expect(r.cz).toBe(z0);
  });

  it('Fit disconnects it', () => {
    const r = rig();
    r.fit();
    expect(r.following).toBe(false);
  });

  it('zooming and turning / tilting keep following', () => {
    const r = rig(); r.mode = 'tactical';
    r.zoomBy(1.5); r.zoomCenter(1.2); r.setYaw(0.8); r.setPitch(30);
    expect(r.following).toBe(true);
  });

  it('the Follow button reconnects and the camera glides back', () => {
    const r = rig();
    r.detach();
    const x0 = r.cx; step(r);
    expect(r.cx).toBe(x0);
    r.resumeFollow();
    step(r);
    expect(r.cx).toBeLessThan(x0 - 50);
  });
});
