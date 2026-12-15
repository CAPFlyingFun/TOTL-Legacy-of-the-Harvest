// v0.3.116 the Free camera tilts by orbiting (Joshua: "the camera is zooming backwards when trying to tilt at one spot")
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { StrategyCamera, FREE_CAMERA } from '../src/homestead/camera/strategyCamera';

const none = { dragX: 0, dragY: 0, pinch: 0, moveX: 0, moveY: 0, lookX: 0, lookY: 0 };
const cam = () => new THREE.PerspectiveCamera(60, 0.5, 0.05, 1000);

describe('the Free camera tilts round the spot it looks at', () => {
  it('keeps its distance from the spot while it tilts, from level to straight down', () => {
    const s = new StrategyCamera(FREE_CAMERA);
    const c = cam();
    s.steer(1 / 60, c, 900, none);
    const start = s.height / Math.sin(s.tilt);
    for (const by of [-0.2, -0.2, -0.2, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3]) {
      s.steer(1 / 60, c, 900, { ...none, tiltBy: by });
      expect(s.height / Math.sin(s.tilt)).toBeCloseTo(start, 4);
    }
  });
  it('the camera never stands further back than its distance (it was 51 m back at 10 degrees from 9 m up)', () => {
    const s = new StrategyCamera(FREE_CAMERA);
    const c = cam();
    s.steer(1 / 60, c, 900, none);
    const dist = s.height / Math.sin(s.tilt);
    s.steer(1 / 60, c, 900, { ...none, tiltBy: -10 });   // as level as it goes
    for (let f = 0; f < 120; f++) s.place(1 / 30, c);
    const spot = new THREE.Vector3(s.focus.x, 0, s.focus.y);
    expect(c.position.distanceTo(spot)).toBeLessThan(dist + 1);
  });
  it('zoomed right in, tilting toward level swings it down round the spot instead of backing away (v0.3.117)', () => {
    const s = new StrategyCamera(FREE_CAMERA);
    const c = cam();
    s.steer(1 / 60, c, 900, { ...none, pinch: -10 });   // (as close as it comes)
    const dist = s.height / Math.sin(s.tilt);
    expect(dist).toBeCloseTo(FREE_CAMERA.lowest, 3);
    for (let f = 0; f < 20; f++) {
      s.steer(1 / 60, c, 900, { ...none, tiltBy: -0.05 });
      expect(s.height / Math.sin(s.tilt)).toBeCloseTo(dist, 3);
    }
    expect(s.tilt).toBeCloseTo(FREE_CAMERA.tiltLeast, 4);
  });
  it('a pinch still zooms, and a drag still pans', () => {
    const s = new StrategyCamera(FREE_CAMERA);
    const c = cam();
    const h = s.height;
    s.steer(1 / 60, c, 900, { ...none, pinch: -0.5 });
    expect(s.height).toBeLessThan(h);   // (apart is less than 0: nearer)
    const x = s.focus.x;
    s.steer(1 / 60, c, 900, { ...none, dragX: 100 });
    expect(s.focus.x).not.toBe(x);
  });
});
