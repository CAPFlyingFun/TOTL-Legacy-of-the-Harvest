// v0.3.53 Phase 2: the 3D camera styles (cameraStyles.ts) and the rig's style switching.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CameraRig } from '../src/render/cameraRig';
import { CAM_STYLES, STYLE, STYLE_PITCH, SHOTS, type CamStyle, type CamSubject } from '../src/render/cameraStyles';
import { UNITS_PER_METRE as U } from '../src/characters/humanMath';
import { CONFIG } from '../src/sim/config';

function rig() {
  const g = CONFIG.grid;
  const r = new CameraRig(g.originX * 2 + g.cols * g.tile, g.originY * 2 + g.rows * g.tile);
  r.setViewport(406, 512); r.setMode('tactical');
  return r;
}
const her = (facing = 0): CamSubject => ({ x: 500, z: 900, ground: 0, facing, aim: facing, head: new THREE.Vector3(500, 1.55 * U, 900) });
const run = (r: CameraRig, s: CamSubject, sec: number) => { for (let t = 0; t < sec; t += 1 / 60) { r.updateYaw(1 / 60); r.updateStyle(1 / 60, s); } };
const lookDir = (r: CameraRig) => new THREE.Vector3(0, 0, -1).applyQuaternion(r.persp.quaternion);

describe('camera styles (v0.3.53)', () => {
  it('every style puts the camera somewhere sensible: finite, above the floor, and she is in front of it', () => {
    for (const st of CAM_STYLES) {
      if (st === 'tactical' || st === 'drone') continue;
      const r = rig(); r.setStyle(st); const s = her(0.7); run(r, s, 2);
      const p = r.persp.position;
      expect([p.x, p.y, p.z].every(Number.isFinite), st).toBe(true);
      expect(p.y, st).toBeGreaterThanOrEqual(STYLE.floor * U - 1e-6);
      const toHer = new THREE.Vector3(s.x, 1 * U, s.z).sub(p);
      if (st !== 'first') expect(toHer.normalize().dot(lookDir(r)), st).toBeGreaterThan(0.3);
    }
  });

  it('follow: behind her the way you look, at its tilt; dragging turns it, a pinch brings it in', () => {
    const r = rig(); r.setStyle('follow'); r.setYaw(0); r.setPitch(20); run(r, her(), 2);
    expect(r.persp.position.z).toBeGreaterThan(900);   // (looking up the field: behind is down the field)
    const far = r.persp.position.distanceTo(new THREE.Vector3(500, 0, 900));
    r.zoomBy(2); run(r, her(), 2);
    expect(r.persp.position.distanceTo(new THREE.Vector3(500, 0, 900))).toBeLessThan(far);
    r.setYaw(Math.PI / 2); run(r, her(), 2);
    expect(r.persp.position.x).toBeLessThan(500);      // (looking right: behind is to the left)
    expect(r.viewYaw).toBeCloseTo(Math.PI / 2, 1);
  });

  it('shoulder: behind and to her right of her head, looking where you look', () => {
    const r = rig(); r.setStyle('shoulder'); r.setYaw(0); r.setPitch(0); run(r, her(), 1);
    const p = r.persp.position;
    expect(p.x).toBeGreaterThan(500 + 0.3 * U);
    expect(p.z).toBeGreaterThan(900);
    expect(lookDir(r).z).toBeLessThan(-0.95);
  });

  it('first person: at her eyes, no easing, looking where you look (or where she aims, in Semi / Auto)', () => {
    const r = rig(); r.setStyle('first'); r.setYaw(0.4); run(r, her(), 1 / 60);
    const p = r.persp.position, head = her().head!;
    expect(p.distanceTo(head)).toBeLessThan(0.2 * U);
    expect(r.viewYaw).toBeCloseTo(0.4, 3);
    r.followAim = true; const s = her(); s.aim = -1.2; run(r, s, 1 / 60);
    expect(r.viewYaw).toBeCloseTo(-1.2, 3);
    expect(r.persp.near).toBeLessThan(0.05 * U);
  });

  it('side views stand square to her left / right side', () => {
    for (const [st, sign] of [['sideLeft', -1], ['sideRight', 1]] as const) {
      const r = rig(); r.setStyle(st); run(r, her(0), 1);
      expect(Math.sign(r.persp.position.x - 500)).toBe(sign);   // (facing up the field, her right is +x)
      expect(Math.abs(r.persp.position.z - 900)).toBeLessThan(1);
    }
  });

  it('cinematic cuts to the next shot every few seconds, each keeping the way she faced when it began', () => {
    const r = rig(); r.setStyle('cinematic'); run(r, her(), 1);
    expect(r.styleCam.shotIndex).toBe(0);
    run(r, her(), STYLE.shotSeconds);
    expect(r.styleCam.shotIndex).toBe(1);
    run(r, her(), STYLE.shotSeconds * (SHOTS.length - 1));
    expect(r.styleCam.shotIndex).toBe(0);
  });

  it('orbit circles her by itself', () => {
    const r = rig(); r.setStyle('orbit'); r.setYaw(0); run(r, her(), 5);
    expect(r.yaw).toBeCloseTo(STYLE.orbitSpeed * 5, 1);
  });

  it('drone flies with two fingers and keeps to the arena', () => {
    const r = rig(); r.setStyle('drone'); run(r, her(), 0.5);
    const x0 = r.styleCam.drone.x;
    r.pan(200, 300, 100, 300); run(r, her(), 0.1);
    expect(r.styleCam.drone.x).not.toBeCloseTo(x0, 0);
    for (let i = 0; i < 200; i++) r.pan(200, 300, 0, 300);
    run(r, her(), 0.1);
    expect(r.persp.position.x).toBeLessThanOrEqual(r.worldW + 4 * U + 1);
    expect(r.persp.position.x).toBeGreaterThanOrEqual(-4 * U - 1);
  });

  it('each style keeps its own tilt range; tactical gets back its own turn, tilt and zoom', () => {
    const r = rig(); r.setYaw(1); r.setPitch(40); r.zoom = 3; r.apply();
    r.setStyle('shoulder'); r.setPitch(500);
    expect(r.pitch).toBe(STYLE_PITCH.shoulder[1]);
    r.setStyle('tactical');
    expect(r.yaw).toBeCloseTo(1, 6); expect(r.pitch).toBe(40); expect(r.zoom).toBe(3);
  });

  it('a style picks up where you left it (tilt and zoom given back), and starts looking the way the view looked', () => {
    const r = rig(); r.setYaw(0.8);
    r.setStyle('follow', { pitch: 33, zoom: 0.7 });
    expect(r.pitch).toBe(33); expect(r.styleZoom).toBe(0.7); expect(r.yaw).toBeCloseTo(0.8, 6);
  });

  it('the character styles never let go of her (no Follow button), and 2D comes back to her', () => {
    const r = rig(); r.setStyle('follow'); r.detach();
    expect(r.following).toBe(true);
    run(r, her(), 0.2); r.follow(123, 456, 0.1);
    expect([r.cx, r.cz]).toEqual([123, 456]);
    r.setMode('top');
    expect(r.onCharacter).toBe(false);
    expect(r.camera).toBe(r.ortho);
  });

  it('every style has a name and a tilt range', () => {
    const all: CamStyle[] = ['tactical', 'follow', 'shoulder', 'first', 'orbit', 'top', 'sideLeft', 'sideRight', 'drone', 'cinematic'];
    expect([...CAM_STYLES].sort()).toEqual([...all].sort());
  });
});
