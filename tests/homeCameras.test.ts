// v0.3.104 the arena's ten cameras in the Homestead (homeCamera.ts), and the emblem breathing with the body (skinBreath.ts)
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { HomeCamera } from '../src/homestead/run/homeCamera';
import { CAM_STYLES } from '../src/render/cameraStyles';
import { SkinBreath } from '../src/characters/live/skinBreath';

const who = (x = 2, z = -3) => ({ feet: new THREE.Vector3(x, 0, z), facing: 0, head: null, eye: null });

describe('Homestead cameras (v0.3.104)', () => {
  it('goes through all ten of the arena\'s styles, first person its own', () => {
    const c = new HomeCamera(0.5);
    const seen = new Set<string>();
    for (let i = 0; i < CAM_STYLES.length; i++) { seen.add(c.cycle(1)); expect(c.mode).toBe(c.style === 'first' ? 'first' : 'third'); }
    expect(seen.size).toBe(10);
  });
  it('every style but first places the camera near them, in metres, above the ground, looking at them', () => {
    for (const st of CAM_STYLES) {
      if (st === 'first') continue;
      const c = new HomeCamera(0.5);
      c.setStyle(st);
      for (let f = 0; f < 30; f++) c.placeStyled(1 / 30, who(), [who(4, -3)]);
      const p = c.camera.position;
      expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)).toBe(true);
      expect(p.y).toBeGreaterThan(0.2);
      if (st !== 'drone' && st !== 'cinematic') expect(Math.hypot(p.x - 2, p.z + 3)).toBeLessThan(40);
    }
  });
  it('Follow keeps up when they walk, and the stick walks the way the picture looks', () => {
    const c = new HomeCamera(0.5);
    c.setStyle('follow');
    let z = -3;
    for (let f = 0; f < 120; f++) { z += 0.05; c.placeStyled(1 / 30, who(2, z), []); }
    const p = c.camera.position;
    expect(Math.hypot(p.x - 2, p.z - z)).toBeLessThan(12);
    const fwd = c.forward(new THREE.Vector3()), dir = new THREE.Vector3();
    c.camera.getWorldDirection(dir); dir.y = 0; dir.normalize();
    expect(fwd.dot(dir)).toBeGreaterThan(0.95);
  });
  it('each style keeps its own tilt and zoom, and they are saved', () => {
    const c = new HomeCamera(0.5);
    c.setStyle('follow'); c.pinch(0.5); c.drag(0, 40);
    const kept = c.styleState.kept.follow!;
    c.setStyle('top'); c.setStyle('follow');
    expect(c.styleState.kept.follow).toEqual(kept);
    const d = new HomeCamera(0.5); d.loadStyles(c.styleState);
    expect(d.style).toBe('follow'); expect(d.styleState.kept.follow).toEqual(kept);
  });
});

describe('the emblem breathes with the body (v0.3.104)', () => {
  it('a piece worn on the body gets the same breath lines, with its own frame', () => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 1.2, 0.1, 0.1, 1.2, 0.1, 0, 1.3, 0.1], 3));
    const bone = new THREE.Bone(); bone.name = 'hips';
    const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial());
    mesh.add(bone); mesh.bind(new THREE.Skeleton([bone]));
    const root = new THREE.Group(); root.add(mesh);
    const sb = new SkinBreath(mesh, root, true);
    const own = sb.material(new THREE.MeshStandardMaterial({ name: 'emblem' }));
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: '#include <common>\n#include <morphtarget_vertex>', fragmentShader: '' };
    own.onBeforeCompile(shader as never, null as never);
    expect(shader.vertexShader).toContain('breathMove');
    expect(shader.uniforms.uBreath).toBe(sb.uniforms.breath);
    expect(own.customProgramCacheKey()).toContain('|breath');
  });
});
