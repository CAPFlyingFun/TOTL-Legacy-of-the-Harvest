import { describe, it, expect } from 'vitest';
import { CameraRig } from '../src/render/cameraRig';
import { CONFIG } from '../src/sim/config';

/** The iPhone 15 Plus arena box from Joshua's performance screen (406 x 512 CSS px). */
function phoneRig() {
  const g = CONFIG.grid;
  const r = new CameraRig(g.originX * 2 + g.cols * g.tile, g.originY * 2 + g.rows * g.tile);
  r.setViewport(406, 512);
  return r;
}

describe('tactical camera (v0.3.33)', () => {
  it('maximum zoom is double the old limit (about 9.88x on the iPhone 15 Plus; was 4.94x)', () => {
    const r = phoneRig();
    const old = CONFIG.camera.maxTileScreenPx / (CONFIG.grid.tile * r.fitScale);
    expect(old).toBeCloseTo(4.94, 1);
    expect(r.maxZoom).toBeCloseTo(old * 2, 6);
  });

  it('tilt is limited between low third-person and straight overhead', () => {
    const r = phoneRig(); r.mode = 'tactical';
    r.setPitch(-30); expect(r.pitch).toBe(CONFIG.camera.minPitchDeg);
    r.setPitch(120); expect(r.pitch).toBe(CONFIG.camera.maxPitchDeg);
  });

  it('full 360° turn, and the camera never goes below the floor or into a character', () => {
    const r = phoneRig(); r.mode = 'tactical';
    r.zoom = r.maxZoom;
    for (const pitch of [CONFIG.camera.minPitchDeg, 30, 52, 89])
      for (let k = 0; k < 8; k++) {
        r.setPitch(pitch); r.setYaw(k * Math.PI / 4); r.apply();
        const p = r.persp.position, d = Math.hypot(p.x - r.cx, p.z - r.cz, p.y);
        expect(p.y).toBeGreaterThan(20);                                 // above the floor (and above a character's knees)
        expect(d).toBeGreaterThanOrEqual(CONFIG.camera.minCameraDistance - 1);
      }
  });

  it('Fit restores the full-arena view: zoom 1, straight up the field, standard tilt', () => {
    const r = phoneRig(); r.mode = 'tactical';
    r.zoom = 6; r.setYaw(2); r.setPitch(20);
    r.fit();
    expect([r.zoom, r.yaw, r.pitch]).toEqual([1, 0, CONFIG.camera.tacticalPitchDeg]);
  });
});
