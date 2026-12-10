/* v0.3.51 planted feet (GDM's footGround standing rules). Visual only. */
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { FootPlant, FOOT } from '../src/characters/footPlant';

const U = 36.5, DEG = Math.PI / 180;
/** her stance at a yaw: feet 10 cm either side of (0,0), turned with her */
function stance(yaw: number): [THREE.Vector3, THREE.Vector3] {
  const fwd = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw)), left = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), fwd);
  return [left.clone().multiplyScalar(0.1 * U), left.clone().multiplyScalar(-0.1 * U)];
}
function frame(fp: FootPlant, dt: number, yaw: number, standing = true) {
  const fwd = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw)), left = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), fwd);
  fp.step(dt, standing, stance(yaw), yaw, fwd, left, U);
}

describe('planted feet (v0.3.51)', () => {
  it('standing still, the feet never move', () => {
    const fp = new FootPlant();
    for (let i = 0; i < 120; i++) frame(fp, 1 / 60, 0);
    const [a, b] = fp.feet.map(f => [f.x, f.z]);
    for (let i = 0; i < 120; i++) frame(fp, 1 / 60, 0);
    expect(fp.feet[0].x).toBeCloseTo(a[0], 6); expect(fp.feet[1].z).toBeCloseTo(b[1], 6);
    expect(fp.steps).toBe(0);
  });

  it('a small turn (under 15°) keeps both feet planted where they were', () => {
    const fp = new FootPlant();
    for (let i = 0; i < 30; i++) frame(fp, 1 / 60, 0);
    const x0 = fp.feet[0].x;
    for (let i = 0; i < 30; i++) frame(fp, 1 / 60, (10 * DEG * i) / 30);
    expect(fp.feet[0].x).toBe(x0); expect(fp.steps).toBe(0);
  });

  it('turning right: the right foot steps first (out and back, toes turned), then the left once past 40°', () => {
    const fp = new FootPlant();
    for (let i = 0; i < 30; i++) frame(fp, 1 / 60, 0);
    const order: number[] = [];
    let was = [false, false];
    for (let i = 0; i <= 90; i++) {
      frame(fp, 1 / 60, (60 * DEG * Math.min(i, 60)) / 60);
      fp.feet.forEach((f, k) => { if (f.stepping && !was[k]) order.push(k); });
      was = fp.feet.map(f => f.stepping);
    }
    expect(order.slice(0, 2)).toEqual([1, 0]);
  });

  it('a step lifts the foot and lands it within the step time', () => {
    const fp = new FootPlant();
    for (let i = 0; i < 30; i++) frame(fp, 1 / 60, 0);
    let maxLift = 0, frames = 0;
    for (let i = 0; i < 60; i++) { frame(fp, 1 / 60, 20 * DEG); maxLift = Math.max(maxLift, fp.lift(1)); if (fp.feet[1].stepping) frames++; }
    expect(maxLift).toBeGreaterThan(FOOT.stepHeight * 0.9);
    expect(frames / 60).toBeLessThanOrEqual(FOOT.stepSeconds + 0.02);
  });

  it('still for a second after a turn, she squares up her feet', () => {
    const fp = new FootPlant();
    for (let i = 0; i < 30; i++) frame(fp, 1 / 60, 0);
    for (let i = 0; i < 30; i++) frame(fp, 1 / 60, (25 * DEG * i) / 30);
    for (let i = 0; i < 180; i++) frame(fp, 1 / 60, 25 * DEG);
    const home = stance(25 * DEG);
    for (let k = 0; k < 2; k++) expect(Math.hypot(fp.feet[k].x - home[k].x, fp.feet[k].z - home[k].z) / U).toBeLessThan(0.013);
  });

  it('setting off hands the feet back to the walk', () => {
    const fp = new FootPlant();
    for (let i = 0; i < 30; i++) frame(fp, 1 / 60, 0);
    for (let i = 0; i < 40; i++) frame(fp, 1 / 60, 0, false);
    expect(fp.weight).toBe(0); expect(fp.feet[0].planted).toBe(false);
  });
});
