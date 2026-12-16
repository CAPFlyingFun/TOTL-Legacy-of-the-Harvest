/* v0.3.103 ONE APPEARANCE EVERYWHERE (characters/appearance/): the profile's record, the arena and the Homestead reading
 * the same one, each character's own materials, hair hung by bone, the build's body size, and saves from before. */
import { describe, it, expect, beforeEach } from 'vitest';
import * as THREE from 'three';
import { loadProfiles, setAppearance, onProfilesSaved, PROFILE_DEFAULTS } from '../src/characters/profiles';
import {
  APPEARANCE_OWN, BODY_SHAPES, appearanceBuild, appearanceOfProfile, buildKeyOf, buildSize, cleanAppearance, hairWorn, madeLook,
  outfitOf, randomAppearance, starLook, toExtra,
} from '../src/characters/appearance/appearance';
import { BUILD_PROFILES } from '@ccbs/actor/bodyBuild';
import { ownCopy } from '../src/characters/appearance/characterLook';
import { addAppearance, type AppearanceKit } from '../src/characters/appearance/totlAppearance';
import { hang, pairBones, parentsOf } from '../src/characters/appearance/characterHair';
import { bodyShapeFor, U } from '../src/sim/bodies';
import { HomeWalls, block, BODY_RADIUS } from '../src/homestead/world/home/homeBlocks';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k), clear: () => store.clear(), key: () => null, length: 0,
  } as Storage;
});

describe('the appearance record (appearance.extra, GDM form)', () => {
  it('round-trips through the profile: kept, loaded and read back the same', () => {
    const a = cleanAppearance({ hair: { style: 'bob', colour: 'auburn' }, eyes: 'blue', brows: 'hair', skin: 'tan', height: 7, width: -4, shape: 'pear', home: 'Female/Utility-Romper-Casual-M4', combat: 'random', outfitRandom: 'visit' }, false);
    const p = loadProfiles();
    setAppearance(p, 'sterling-aurora', { extra: toExtra(a) });
    const back = loadProfiles()['sterling-aurora'];
    expect(back.appearance.extra).toEqual({ hair: { style: 'bob', colour: 'auburn' }, eyes: 'blue', brows: 'hair', skin: 'tan', height: 7, width: -4, shape: 'pear', home: 'Female/Utility-Romper-Casual-M4', combat: 'random', outfitRandom: 'visit' });
    expect(appearanceOfProfile(back)).toEqual(a);
    // (pregnancy and belly are their own, kept alongside)
    setAppearance(p, 'sterling-aurora', { pregnant: true, belly: 120 });
    expect(appearanceOfProfile(loadProfiles()['sterling-aurora'])).toEqual(a);
    expect(loadProfiles()['sterling-aurora'].appearance.belly).toBe(120);
  });
  it('v0.3.129 keeps a home and a combat outfit, each of its own body and kind (others: the built-in suit)', () => {
    const c = (r: Record<string, unknown>, male = false) => cleanAppearance(r, male);
    expect(c({ home: 'Female/Tech-Tee-And-Leggings-Casual-M1', combat: 'Female/Stealth-Operative-M3' })).toMatchObject({ home: 'Female/Tech-Tee-And-Leggings-Casual-M1', combat: 'Female/Stealth-Operative-M3', outfitRandom: 'day' });
    // (the wrong kind, the wrong body, a hidden outfit, nonsense)
    expect(c({ home: 'Female/Stealth-Operative-M3', combat: 'Female/Tech-Tee-And-Leggings-Casual-M1' })).toMatchObject({ home: 'own', combat: 'own' });
    expect(c({ combat: 'Female/ARCH-Research-Suit-M1' }, true).combat).toBe('own');
    expect(c({ combat: 'Male/Black-Suit-Any-Colour' }, true).combat).toBe('Male/Black-Suit-Any-Colour');
    expect(c({ combat: 'Female/Gold-Catsuit-Low-Neck' }).combat).toBe('own');
    expect(c({ home: '../../evil', combat: 'random' })).toMatchObject({ home: 'own', combat: 'random' });
    expect(c({})).toMatchObject({ home: 'own', combat: 'own', outfitRandom: 'day' });
    // (v0.3.127's one outfit goes to its kind)
    expect(c({ outfit: 'Female/ARCH-Research-Suit-M1' })).toMatchObject({ home: 'own', combat: 'Female/ARCH-Research-Suit-M1' });
    expect(c({ outfit: 'Female/Field-Casual-Casual-M6' })).toMatchObject({ home: 'Female/Field-Casual-Casual-M6', combat: 'own' });
    expect(c({ outfit: 'Female/Gold-Catsuit-Low-Neck' })).toMatchObject({ home: 'own', combat: 'own' });
    expect(outfitOf(c({ combat: 'Female/Stealth-Operative-M3' }), false, 'combat')).toBe('Female/Stealth-Operative-M3');
    expect(outfitOf(c({ combat: 'Female/Stealth-Operative-M3' }), false, 'home')).toBeNull();
    expect(outfitOf(c({ home: 'random' }), false, 'home')).toBe('random');
  });
  it('holds every part to its range and its body (a man\'s style on her is her own; numbers clamped)', () => {
    const a = cleanAppearance({ hair: { style: 'side-part', colour: 'nope' }, eyes: 3, height: 99, width: -40, shape: 'blob' }, false);
    expect(a).toEqual({ ...APPEARANCE_OWN, height: 12, width: -10 });
    expect(cleanAppearance({ hair: { style: 'side-part' } }, true).hair.style).toBe('side-part');
  });
  it('⭐, 🎲 and ↺: Nathan with hair by default, Aurora her own wavy low ponytail', () => {
    expect(madeLook('sterling-nathan').hair).toEqual({ style: 'side-part', colour: 'dark-brown' });
    expect(madeLook('sterling-aurora').hair.style).toBe('own');
    // (v0.3.104 Jerry has his own default too: a black crew cut, v0104.test.ts; Sue is as made)
    expect(madeLook('gray-jerry')).toEqual({ ...APPEARANCE_OWN, hair: { style: 'crew', colour: 'black' }, brows: 'hair' });
    expect(madeLook('gray-sue')).toEqual(APPEARANCE_OWN);
    expect(starLook('sterling-aurora').hair.style).toBe('own');
    expect(starLook('sterling-nathan').hair.style).toBe('side-part');
    let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 20; k++) { const r = randomAppearance(k % 2 === 0, rnd); expect(cleanAppearance(r, k % 2 === 0)).toEqual(r); }
    expect(hairWorn(madeLook('sterling-nathan'), true).style?.key).toBe('side-part');
    expect(hairWorn(APPEARANCE_OWN, false)).toEqual({ style: null, colour: null });
  });
});

describe('old saves', () => {
  it('a profile without extra shows as made; v0.3.102\'s Homestead colours keep the rest as made', () => {
    localStorage.setItem('totl-characters-v1', JSON.stringify({
      'sterling-nathan': { appearance: { pregnant: false, belly: 0 } },
      'sterling-aurora': { appearance: { pregnant: true, belly: 80, extra: { eyes: 'green', skin: 'light', hair: { colour: 'chestnut' } } } },
    }));
    const p = loadProfiles();
    expect(appearanceOfProfile(p['sterling-nathan'])).toEqual(madeLook('sterling-nathan'));
    const aurora = appearanceOfProfile(p['sterling-aurora']);
    expect(aurora).toEqual({ ...APPEARANCE_OWN, eyes: 'green', skin: 'light', hair: { style: 'own', colour: 'chestnut' } });
    expect(p['sterling-aurora'].appearance.belly).toBe(80);
    // (Nathan's old colours alone keep his side part)
    localStorage.setItem('totl-characters-v1', JSON.stringify({ 'sterling-nathan': { appearance: { extra: { eyes: 'blue' } } } }));
    expect(appearanceOfProfile(loadProfiles()['sterling-nathan']).hair.style).toBe('side-part');
    // (junk is as made)
    localStorage.setItem('totl-characters-v1', '{"sterling-aurora":{"appearance":{"extra":"x"}}}');
    expect(appearanceOfProfile(loadProfiles()['sterling-aurora'])).toEqual(madeLook('sterling-aurora'));
    expect(PROFILE_DEFAULTS['sterling-aurora'].appearance.extra).toBeUndefined();
  });
});

describe('the arena and the Homestead read the same profile', () => {
  it('HumanUnits hears every save, and its look is the profile\'s appearance (the Homestead reads appearanceOfProfile too)', async () => {
    (globalThis as unknown as { document: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, fillStyle: '' }) }) };
    const { HumanUnits } = await import('../src/render/humanUnits');
    const units = new HumanUnits('./');
    expect(units.lookOfCharacter('sterling-nathan').appearance).toEqual(appearanceOfProfile(loadProfiles()['sterling-nathan']));
    // a choice made in the Homestead's editor (a fresh load, kept): the arena's copy follows
    const p = loadProfiles();
    const want = cleanAppearance({ hair: { style: 'crew', colour: 'black' }, eyes: 'gray', height: 5 }, true);
    let heard = 0;
    const off = onProfilesSaved(() => heard++);
    setAppearance(p, 'sterling-nathan', { extra: toExtra(want) });
    off();
    expect(heard).toBe(1);
    expect(units.lookOfCharacter('sterling-nathan').appearance).toEqual(want);
    expect(appearanceOfProfile(loadProfiles()['sterling-nathan'])).toEqual(want);
  });
});

describe('each character\'s own materials', () => {
  const kit = (): AppearanceKit => ({
    faceMask: new THREE.Texture(), skinMask: new THREE.Texture(), patches: [{ rect: [0, 0, 1, 1], atlas: [0, 0, 1, 1] }],
    baked: { eyesOuter: '#6c7a42', eyesInner: '#bf8f45', brows: '#4a2b1d', skin: '#dfb1a1' }, hairBaked: null, hairColours: [],
  });
  it('two characters on one palette: their colours never reach each other or the shared set', () => {
    const shared = new THREE.MeshStandardMaterial({ name: 'body' });
    let swapped = 0;
    shared.onBeforeCompile = () => { swapped++; };
    shared.customProgramCacheKey = () => 'totl-human-palette';
    const a = ownCopy(shared), b = ownCopy(shared);
    expect(a).not.toBe(b);
    const la = addAppearance(a as THREE.MeshStandardMaterial, kit()), lb = addAppearance(b as THREE.MeshStandardMaterial, kit());
    la.set({ skin: '#583626', eyesOuter: '#3f74b0' });
    lb.set({ skin: '#f2d3c4' });
    const uniformsOf = (m: THREE.Material): Record<string, { value: unknown }> => {
      const shader = { uniforms: {} as Record<string, { value: unknown }>, fragmentShader: '#include <common>\n#include <map_fragment>', vertexShader: '' };
      m.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer);
      return shader.uniforms;
    };
    const ua = uniformsOf(a), ub = uniformsOf(b);
    expect(swapped).toBe(2);   // (the palette swap chained under each)
    expect((ua.totlSkinRatio.value as THREE.Vector3).equals(ub.totlSkinRatio.value as THREE.Vector3)).toBe(false);
    expect((ub.totlEyeShift.value as THREE.Vector3).length()).toBe(0);
    // the shared material is untouched: its own shader and program key
    expect(shared.customProgramCacheKey()).toBe('totl-human-palette');
    const us = uniformsOf(shared);
    expect(us.totlSkinRatio).toBeUndefined();
    expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey());   // (one compiled program for both)
  });
});

describe('hair hangs on the skeleton by bone', () => {
  /** a little human-shaped skeleton: root > hips > spine > neck > head, hips > leg; the names given */
  const skeleton = (names: string[]): THREE.Bone[] => {
    const bones = names.map((n) => { const b = new THREE.Bone(); b.name = n; return b; });
    bones[0].add(bones[1]); bones[1].add(bones[2]); bones[2].add(bones[3]); bones[3].add(bones[4]); bones[1].add(bones[5]);
    bones[2].position.y = 0.3; bones[3].position.y = 0.3; bones[4].position.y = 0.1; bones[5].position.x = 0.1;
    bones[0].updateMatrixWorld(true);
    return bones;
  };
  const skinned = (bones: THREE.Bone[]): THREE.SkinnedMesh => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1.6, 0, 0, 1.7, 0, 0.1, 1.6, 0], 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([4, 0, 0, 0, 4, 0, 0, 0, 3, 0, 0, 0], 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
    const m = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial());
    m.add(bones[0]);
    m.updateMatrixWorld(true);
    m.bind(new THREE.Skeleton(bones));
    return m;
  };
  it('the builder\'s Bone_NNN paired with TOTL\'s role names by the skeleton\'s shape, the body\'s own bones driving it', () => {
    const body = skinned(skeleton(['root', 'hips', 'spine', 'neck', 'head', 'upperLeg_L']));
    // (the HD model's hip half-turn after them: not part of the pairing)
    const half = new THREE.Bone(); half.name = 'hipHalf_L'; body.skeleton.bones.push(half); body.skeleton.boneInverses.push(new THREE.Matrix4());
    const file = skinned(skeleton(['Bone_000', 'Bone_001', 'Bone_004', 'Bone_017', 'Bone_015', 'Bone_061']));
    const paired = pairBones(parentsOf(file.skeleton.bones), body.skeleton.bones)!;
    expect(paired.map((b) => b.name)).toEqual(['root', 'hips', 'spine', 'neck', 'head', 'upperLeg_L']);
    const worn = hang({ mesh: file, parents: parentsOf(file.skeleton.bones) }, body, new THREE.MeshStandardMaterial())!;
    expect(worn.mesh.skeleton.bones[4]).toBe(body.skeleton.bones[4]);   // (the body's head bone itself)
    expect(worn.spreadMm).toBeLessThan(0.01);
    // turning the body's head turns the hair on it
    const before = worn.mesh.getVertexPosition(1, new THREE.Vector3());
    body.skeleton.bones[4].rotation.z = 0.5; body.skeleton.bones[0].updateMatrixWorld(true);
    worn.mesh.skeleton.update();
    expect(worn.mesh.getVertexPosition(1, new THREE.Vector3()).distanceTo(before)).toBeGreaterThan(0.01);
  });
  it('a file whose skeleton has another shape is not worn', () => {
    const body = skinned(skeleton(['root', 'hips', 'spine', 'neck', 'head', 'upperLeg_L']));
    const other = skeleton(['a', 'b', 'c', 'd', 'e', 'f']);
    other[5].removeFromParent(); other[4].add(other[5]);   // (its last bone hangs off the head instead)
    expect(pairBones(parentsOf(other), body.skeleton.bones)).toBeNull();
  });
});

describe('a build changes the body\'s size in the sim (no damage hitboxes)', () => {
  const build = (width: number, shape = 'own', height = 0) => appearanceBuild(cleanAppearance({ width, shape, height }, false), BUILD_PROFILES);
  it('the torso circle widens and narrows with the build', () => {
    const made = bodyShapeFor(false, false, 0), wide = bodyShapeFor(false, false, 0, buildSize(build(10, 'invertedTriangle'))), slim = bodyShapeFor(false, false, 0, buildSize(build(-10)));
    expect(wide.r).toBeGreaterThan(made.r);
    expect(slim.r).toBeLessThan(made.r);
    expect(bodyShapeFor(false, false, 0, buildSize(null)).r).toBe(made.r);
    expect((wide.r - made.r) / U).toBeLessThan(0.05);   // (a few centimetres: the builder's ±10 steps)
    expect(buildSize(build(0, 'own', 12)).height).toBeCloseTo(0.12);
    expect(buildKeyOf(build(0))).toBe('');
    expect(BODY_SHAPES.map((s) => s.key)).toEqual(BUILD_PROFILES.map((p) => p.id));
  });
  it('the Homestead keeps a wider body further off the furniture', () => {
    const blocks = [block(0, 0, 1, 1, 0, false, undefined, 'table')];
    const at = (radius: number): number => {
      const w = new HomeWalls(blocks, { x: 0, z: 0 });
      w.radius = radius;
      const out = { x: 0, z: 0 };
      w.move(1.5, 0, -1, 0, out);
      return out.x;
    };
    expect(at(BODY_RADIUS)).toBeCloseTo(0.5 + BODY_RADIUS, 3);
    expect(at(BODY_RADIUS + 0.03)).toBeCloseTo(0.5 + BODY_RADIUS + 0.03, 3);
  });
});
