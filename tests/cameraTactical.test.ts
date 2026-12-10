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
  it('maximum zoom is 4x the original limit (v0.3.43: about 19.8x on the iPhone 15 Plus; v0.3.33 9.88x, before 4.94x)', () => {
    const r = phoneRig();
    const old = CONFIG.camera.maxTileScreenPx / (CONFIG.grid.tile * r.fitScale);
    expect(old).toBeCloseTo(4.94, 1);
    expect(r.maxZoom).toBeCloseTo(old * 4, 6);
  });

  it('the whole new zoom range really zooms in 3D (camera stays above its minimum distance)', () => {
    const r = phoneRig(); r.mode = 'tactical';
    r.zoom = r.maxZoom; r.cx = 500; r.cz = 900; r.apply();
    const d = Math.hypot(r.persp.position.x - r.cx, r.persp.position.y, r.persp.position.z - r.cz);
    expect(d).toBeGreaterThan(CONFIG.camera.minCameraDistance);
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

describe('camera never freezes (v0.3.34)', () => {
  it('low tilt: panning with fingers above the horizon still moves the camera', () => {
    const r = phoneRig(); r.mode = 'tactical';
    r.zoom = 3; r.setPitch(CONFIG.camera.minPitchDeg); r.setYaw(0.5);
    r.cx = 500; r.cz = 1000; r.apply();
    expect(r.screenToGround(200, 2)).toBeNull();          // the top of the screen is sky
    const x0 = r.cx, z0 = r.cz;
    r.pan(200, 2, 260, 40);
    expect(Math.hypot(r.cx - x0, r.cz - z0)).toBeGreaterThan(5);
  });

  it('low tilt: zooming at a point near the horizon zooms without throwing the camera away', () => {
    const r = phoneRig(); r.mode = 'tactical';
    r.zoom = 3; r.setPitch(CONFIG.camera.minPitchDeg); r.cx = 500; r.cz = 1000; r.apply();
    r.zoomAt(1.5, 200, 30);
    expect(r.zoom).toBeCloseTo(4.5, 6);
    expect(Math.hypot(r.cx - 500, r.cz - 1000)).toBeLessThan(200);  // eases toward the point, never flies
    r.zoomAt(1 / 1.5, 200, 30);
    expect(r.zoom).toBeCloseTo(3, 6);
  });

  it('low tilt: a short drag near the horizon moves a short way (no fling)', () => {
    const r = phoneRig(); r.mode = 'tactical';
    r.zoom = 3; r.setPitch(CONFIG.camera.minPitchDeg); r.cx = 500; r.cz = 1000; r.apply();
    for (let i = 0; i < 6; i++) r.pan(200, 80 + i * 10, 200, 90 + i * 10);
    const moved = Math.hypot(r.cx - 500, r.cz - 1000);
    expect(moved).toBeGreaterThan(5);
    expect(moved).toBeLessThan(300);
  });

  it('a broken number is repaired instead of freezing the camera', () => {
    const r = phoneRig(); r.mode = 'tactical';
    r.zoom = NaN; r.cx = NaN; r.apply();
    expect(Number.isFinite(r.zoom) && Number.isFinite(r.cx)).toBe(true);
    r.zoomCenter(2);
    expect(r.zoom).toBeCloseTo(2, 6);
  });
});
