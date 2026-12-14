// v0.3.103 review fixes.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { HumanCharacter } from '../src/characters/humanCharacter';

describe('a built character lets go of every point it owns (v0.3.103 review)', () => {
  it('her baked hair, put away while a hairstyle is worn, has its built points disposed with her', () => {
    const built = (): THREE.Mesh => {
      const g = new THREE.BufferGeometry(); g.userData.ownBuild = true;
      return new THREE.Mesh(g, new THREE.MeshStandardMaterial());
    };
    const body = built(), bakedNear = built(), bakedMid = built();
    const disposed = new Set<THREE.BufferGeometry>();
    for (const m of [body, bakedNear, bakedMid]) m.geometry.addEventListener('dispose', () => disposed.add(m.geometry));
    const root = new THREE.Object3D();
    // (just what dispose() reads: a character with a build, her body drawn, her baked hair put away for a style)
    const ch = Object.assign(Object.create(HumanCharacter.prototype), {
      root, near: root, mixer: { stopAllAction() {}, uncacheRoot() {} },
      nearMeshes: [body], midMeshes: [], farMeshes: [],
      fadeOwn: new Map(), liveSkin: null, kickOwn: null, breathOwn: [], headOwn: new Map(),
      dressToken: 0, hair: null, ownMaterials: new Map(),
      laid: { near: {}, mid: null, far: null },
      bakedHair: [{ mesh: bakedNear, list: [], parent: root }, { mesh: bakedMid, list: [], parent: root }],
    }) as HumanCharacter;
    ch.dispose();
    expect(disposed.has(body.geometry)).toBe(true);
    expect(disposed.has(bakedNear.geometry)).toBe(true);
    expect(disposed.has(bakedMid.geometry)).toBe(true);
  });
});
