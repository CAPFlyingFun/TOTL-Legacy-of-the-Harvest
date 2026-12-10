// v0.3.54: what stands between the camera and her goes see-through, then comes back.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { SeeThrough, SEE } from '../src/render/seeThrough';

function scene() {
  const shared = new THREE.MeshStandardMaterial();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(40, 100, 10), shared); wall.position.set(0, 50, 50);
  const other = new THREE.Mesh(new THREE.BoxGeometry(40, 100, 10), shared); other.position.set(300, 50, 50);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2), shared);
  const root = new THREE.Group(); root.add(wall, other, floor); root.updateMatrixWorld(true);
  const cam = new THREE.PerspectiveCamera(); cam.position.set(0, 50, 150); cam.updateMatrixWorld(true);
  return { shared, wall, other, floor, root, cam, pts: [new THREE.Vector3(0, 5, 0), new THREE.Vector3(0, 40, 0), new THREE.Vector3(0, 60, 0)] };
}
const frames = (s: SeeThrough, n: number, a: ReturnType<typeof scene>, on = true) => { for (let i = 0; i < n; i++) s.update(1 / 30, a.cam, [a.root], a.pts, 0, on); };

describe('see-through (v0.3.54)', () => {
  it('a wall between the camera and her fades to the roofs\' 22 %, with its own material (the shared one untouched)', () => {
    const a = scene(), s = new SeeThrough();
    frames(s, 60, a);
    expect(s.faded).toBe(1);
    expect(a.wall.material).not.toBe(a.shared);
    expect((a.wall.material as THREE.Material).opacity).toBeCloseTo(SEE.opacity, 2);
    expect(a.other.material).toBe(a.shared);
    expect(a.floor.material).toBe(a.shared);
    expect(a.shared.opacity).toBe(1);
  });
  it('comes back solid (and back to the shared material) once the way is clear', () => {
    const a = scene(), s = new SeeThrough();
    frames(s, 30, a);
    a.cam.position.set(-200, 50, 150); a.cam.updateMatrixWorld(true);
    frames(s, 90, a);
    expect(a.wall.material).toBe(a.shared);
    expect(s.faded).toBe(0);
  });
  it('a camera right up against a piece fades it too', () => {
    const a = scene(), s = new SeeThrough();
    a.cam.position.set(300, 50, 62); a.cam.updateMatrixWorld(true);   // just behind the other wall, not looking past it at her
    for (let i = 0; i < 60; i++) s.update(1 / 30, a.cam, [a.root], a.pts, 15, true);
    expect(a.other.material).not.toBe(a.shared);
  });
  it('switched off: everything solid', () => {
    const a = scene(), s = new SeeThrough();
    frames(s, 30, a); frames(s, 90, a, false);
    expect(a.wall.material).toBe(a.shared);
  });
});

describe('see-through: pieces inside a group placed elsewhere (v0.3.54 fix)', () => {
  it('a pillar in a base group that was moved before it was ever drawn still fades (its box is where it really is)', () => {
    const shared = new THREE.MeshStandardMaterial();
    const base = new THREE.Group(); const pillar = new THREE.Mesh(new THREE.BoxGeometry(11, 80, 11), shared);
    pillar.position.set(0, 40, 20); base.add(pillar);
    base.position.set(500, 0, 900);   // (moved, never rendered: its matrices are still the old ones)
    const cam = new THREE.PerspectiveCamera(); cam.position.set(500, 40, 1000); cam.updateMatrixWorld(true);
    const s = new SeeThrough(), pts = [new THREE.Vector3(500, 40, 900)];
    for (let i = 0; i < 60; i++) s.update(1 / 30, cam, [base], pts, 0, true);
    expect(pillar.material).not.toBe(shared);
    expect((pillar.material as THREE.Material).opacity).toBeCloseTo(0.22, 2);
  });
});
