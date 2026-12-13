// v0.3.103 the look and live branches together: each character's own material carries its appearance AND its breathing,
// each shader chunk once, one program key per combination; the live body never copies one build's shape onto another.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import * as THREE from 'three';

// (the builder's hidden room can't open here: a stand-in live body whose every step gives a reading)
vi.mock('../src/characters/live/liveBody', () => ({
  openLiveBody: async () => ({
    openedIn: 0, pointsAtBase: new Float32Array(3), weightsAtBase: {},
    kickAt: [], kickDir: [],
    setBelly() {}, setPregnant() {}, readAgain() {}, step: () => 1,
    takeShape: () => ({ points: new Float32Array(3), normals: new Float32Array(3) }), kicking: () => 0,
  }),
}));

import { ownCopy } from '../src/characters/appearance/characterLook';
import { addAppearance, type AppearanceKit } from '../src/characters/appearance/totlAppearance';
import { SkinBreath, SHARED_OF } from '../src/characters/live/skinBreath';
import { LiveSession } from '../src/characters/live/liveSession';

beforeAll(() => {
  const g = globalThis as Record<string, unknown>;
  g.requestAnimationFrame ??= () => 0;
  g.document ??= { hidden: false };
});
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };

const kit = (): AppearanceKit => ({
  faceMask: new THREE.Texture(), skinMask: new THREE.Texture(), patches: [{ rect: [0, 0, 1, 1], atlas: [0, 0, 1, 1] }],
  baked: { eyesOuter: '#6c7a42', eyesInner: '#bf8f45', brows: '#4a2b1d', skin: '#dfb1a1' }, hairBaked: null, hairColours: [],
});

/** a small skinned trunk with its hips at rest (what SkinBreath measures) */
function body(): { root: THREE.Group; mesh: THREE.SkinnedMesh } {
  const pos: number[] = [], idx: number[] = [], si: number[] = [], sw: number[] = [];
  const ring = 12, rows = 20;
  for (let r = 0; r <= rows; r++) {
    const y = (r / rows) * 1.8;
    for (let k = 0; k < ring; k++) { const a = (k / ring) * Math.PI * 2; pos.push(Math.sin(a) * 0.16, y, Math.cos(a) * 0.12); si.push(0, 0, 0, 0); sw.push(1, 0, 0, 0); }
  }
  for (let r = 0; r < rows; r++) for (let k = 0; k < ring; k++) {
    const a = r * ring + k, b = r * ring + ((k + 1) % ring), c = a + ring, d = b + ring;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  const hips = new THREE.Bone(); hips.name = 'hips';
  const mesh = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial());
  const root = new THREE.Group(); root.add(hips, mesh);
  mesh.bind(new THREE.Skeleton([hips]));
  return { root, mesh };
}

const compile = (m: THREE.Material) => {
  const shader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: '#include <common>\n#include <morphtarget_vertex>',
    fragmentShader: '#include <common>\n#include <map_fragment>',
  };
  m.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer);
  return shader;
};
const count = (s: string, part: string) => s.split(part).length - 1;

describe('appearance and breathing on one character\'s own material (v0.3.103 merge)', () => {
  it('palette -> own copy + appearance -> breathing copy: the palette swap, the kit and the breath each once', () => {
    const shared = new THREE.MeshStandardMaterial({ name: 'body' });
    let swapped = 0;
    shared.onBeforeCompile = () => { swapped++; };
    shared.customProgramCacheKey = () => 'totl-human-palette';
    // her own copy, wrapped with the kit's colours (characterLook.ts dressMaterials)
    const own = ownCopy(shared);
    addAppearance(own as THREE.MeshStandardMaterial, kit()).set({ skin: '#583626', eyesOuter: '#3f74b0' });
    // her breathing copy made over it (humanCharacter.ts layBodyCopies)
    const { root, mesh } = body();
    const sb = new SkinBreath(mesh, root, false);
    sb.lay('merge-test|0|0|n|keys|b:');
    const breathing = sb.material(own);
    const sh = compile(breathing);
    expect(swapped).toBe(1);
    expect(sh.uniforms.totlSkinRatio).toBeDefined();   // (her colours)
    expect(sh.uniforms.uBreath).toBeDefined();         // (her breath)
    expect(count(sh.vertexShader, 'uniform mat4 uBreathRest')).toBe(1);
    expect(count(sh.vertexShader, 'breathMove(')).toBeGreaterThanOrEqual(1);
    // her colours' fragment lines once (the kit's own uniform declared once)
    expect(count(sh.fragmentShader, 'uniform sampler2D totlFaceMask')).toBe(1);
    // the cache keys stack: one program per combination
    const keys = new Set([shared.customProgramCacheKey(), own.customProgramCacheKey(), breathing.customProgramCacheKey()]);
    expect(keys.size).toBe(3);
    expect(breathing.customProgramCacheKey()).toBe('totl-human-palette|totl-appearance-v1|breath');
    // the kit is told to wrap the material under a breathing copy, never the copy itself
    expect(SHARED_OF.get(breathing)).toBe(own);
  });
  it('a breathing copy made BEFORE the kit wrapped her material misses her colours: why the copies are made again', () => {
    const shared = new THREE.MeshStandardMaterial({ name: 'body' });
    shared.customProgramCacheKey = () => 'p';
    const own = ownCopy(shared);
    const { root, mesh } = body();
    const sb = new SkinBreath(mesh, root, false);
    const early = sb.material(own);
    addAppearance(own as THREE.MeshStandardMaterial, kit());
    expect(compile(early).uniforms.totlSkinRatio).toBeUndefined();
    const again = sb.material(own);
    expect(compile(again).uniforms.totlSkinRatio).toBeDefined();
    expect(again.customProgramCacheKey()).not.toBe(early.customProgramCacheKey());
  });
});

describe('the live body never lays one build\'s shape on another (liveSession.ts next)', () => {
  const ch = (buildKey: string) => {
    const c = {
      buildKey, kicksFromLive: false, copied: 0, applied: 0,
      liveSkin: { shape: () => ({ points: new Float32Array(3), normals: new Float32Array(3) }), setKicks() {} },
      setLiveShape() { c.copied++; return true; },
      applyLive() { c.applied++; },
    };
    return c;
  };
  const run = async (a: ReturnType<typeof ch>, b: ReturnType<typeof ch>) => {
    const s = new LiveSession({} as THREE.WebGLRenderer, [
      { ch: a as never, belly: 120, pregnant: true, frozen: true },
      { ch: b as never, belly: 120, pregnant: true, frozen: true },
    ]);
    await flush();
    for (let i = 0; i < 20; i++) s.step(0.2, true, true);
    s.close();
  };
  it('same build, same belly: the second takes the first one\'s shape as it is', async () => {
    const a = ch(''), b = ch('');
    await run(a, b);
    expect(b.copied).toBe(1);
    expect(b.applied).toBe(0);
  });
  it('a different build (a tall Nathan-height Aurora): she is read afresh, nothing copied', async () => {
    const a = ch(''), b = ch('h190|s1.00|w1.00|p1.00');
    await run(a, b);
    expect(b.copied).toBe(0);
    expect(b.applied).toBeGreaterThan(0);
  });
});
