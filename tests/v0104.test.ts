/* v0.3.104 FOUNDATIONS (the owner, 2026-12-13: "Let's get the foundational systems stable before moving on to farming
 * gameplay"): Jerry's own default hair, the first-person eyes read off each body's irises, and a match's own 3D let go
 * when it goes (the HUD import's kept layouts are in hudHomestead.test.ts). */
import { describe, it, expect, beforeEach } from 'vitest';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { APPEARANCE_OWN, appearanceOfProfile, hairWorn, madeLook, starLook } from '../src/characters/appearance/appearance';
import { loadProfiles, PROFILE_DEFAULTS } from '../src/characters/profiles';
import { EYE_UV } from '../src/characters/humanCharacter';
import { ModelLibrary } from '../src/render/models';
import { buildReloadTable } from '../src/render/reloadTableModel';
import { isTowerShared } from '../src/render/towerModel';
import { own, release } from '../src/render/release';
import { TEAM } from '../src/sim/config';

const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: k => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); }, removeItem: k => { store.delete(k); },
  clear: () => store.clear(), key: () => null, length: 0
} as Storage;

describe('v0.3.104 Jerry\'s default hair: a dark crew cut', () => {
  beforeEach(() => store.clear());
  it('as made, Jerry wears the crew cut in black (Nathan keeps his dark brown side part; the women as made)', () => {
    expect(madeLook('gray-jerry').hair).toEqual({ style: 'crew', colour: 'black' });
    expect(madeLook('gray-jerry').brows).toBe('hair');
    expect(madeLook('sterling-nathan').hair).toEqual({ style: 'side-part', colour: 'dark-brown' });
    expect(madeLook('gray-sue')).toEqual(APPEARANCE_OWN);
    expect(starLook('gray-jerry')).toEqual(madeLook('gray-jerry'));
    const worn = hairWorn(madeLook('gray-jerry'), true);
    expect(worn.style?.key).toBe('crew');
    expect(worn.colour).toBe('#1c1b1d');
  });
  it('an existing profile with no record gets it, and one whose record names no hair keeps it', () => {
    expect(appearanceOfProfile(loadProfiles()['gray-jerry']).hair).toEqual({ style: 'crew', colour: 'black' });
    store.set('totl-characters-v1', JSON.stringify({ 'gray-jerry': { appearance: { extra: { eyes: 'gray' } } } }));
    const a = appearanceOfProfile(loadProfiles()['gray-jerry']);
    expect(a.hair).toEqual({ style: 'crew', colour: 'black' });
    expect(a.eyes).toBe('gray');
    expect(PROFILE_DEFAULTS['gray-jerry'].appearance.extra).toBeUndefined();
  });
});

describe('v0.3.104 first-person eyes: each body\'s irises, from the face masks', () => {
  for (const body of ['mary', 'john'] as const) it(`${body}: the two iris patches of ${body}-face.json (not its brows)`, () => {
    const face = JSON.parse(readFileSync(resolve(__dirname, `../public/assets/characters/appearance/${body}-face.json`), 'utf8')) as { patches: { rect: number[] }[] };
    const rects = face.patches.map((p) => p.rect);
    expect(EYE_UV[body]).toHaveLength(2);
    for (const r of EYE_UV[body]) {
      expect(rects).toContainEqual([...r]);
      // (an iris patch is about square; a brow's is long one way)
      expect(Math.max(r[2], r[3]) / Math.min(r[2], r[3])).toBeLessThan(1.4);
    }
  });
});

describe('v0.3.104 a match\'s own 3D is let go with it; what every match shares is kept', () => {
  /** every geometry and material under a root */
  const parts = (root: THREE.Object3D): Set<THREE.BufferGeometry | THREE.Material> => {
    const out = new Set<THREE.BufferGeometry | THREE.Material>();
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) out.add(m.geometry);
      if (m.material) for (const x of Array.isArray(m.material) ? m.material : [m.material]) out.add(x);
    });
    return out;
  };

  it('four matches of HQs and reload tables: nothing of a match is left after it, and the shared parts survive', () => {
    const lib = new ModelLibrary();
    const alive = new Set<THREE.BufferGeometry | THREE.Material>();
    const counts: number[] = [];
    const matchLayer = (): THREE.Group => {
      const layer = new THREE.Group();
      layer.add(lib.createBase(TEAM.ORANGE, 6, 6), lib.createBase(TEAM.LETTUCE, 6, 6));
      for (let k = 0; k < 4; k++) layer.add(buildReloadTable(k % 2 ? TEAM.ORANGE : TEAM.LETTUCE, 42, 28));
      // (an HP bar's own pieces, as the battlefield marks them)
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(40, 5), new THREE.MeshBasicMaterial());
      layer.add(own(bar, bar.geometry, bar.material as THREE.Material));
      return layer;
    };
    // what every match shares: in two matches built side by side, the very same objects
    const a = matchLayer(), b = matchLayer(), inB = parts(b);
    const shared = new Set([...parts(a)].filter((x) => inB.has(x)));
    expect([...shared].filter((x) => isTowerShared(x)).length).toBeGreaterThan(2);
    for (const l of [a, b]) for (const o of l.children) release(o);
    for (let match = 0; match < 4; match++) {
      const layer = matchLayer();
      for (const x of parts(layer)) {
        if (shared.has(x)) continue;
        alive.add(x); x.addEventListener('dispose', () => alive.delete(x));
      }
      const before = alive.size;
      expect(before).toBeGreaterThan(20);   // (each match makes its own: two HQs' canopies and towers, the glows)
      for (const o of layer.children) release(o);
      layer.clear();
      counts.push(alive.size);
    }
    expect(counts).toEqual([0, 0, 0, 0]);
    // the shared ones (the tower's unit box and cylinder and its materials, the tables' boxes) were never disposed
    let sharedDisposed = 0;
    for (const x of shared) x.addEventListener('dispose', () => sharedDisposed++);
    const again = new THREE.Group(); again.add(lib.createBase(TEAM.ORANGE, 6, 6));
    release(again.children[0]);
    expect(sharedDisposed).toBe(0);
  });

  it('release is idempotent and lets go of each owned piece once', () => {
    const g = new THREE.BufferGeometry(), m = new THREE.MeshBasicMaterial();
    let n = 0; g.addEventListener('dispose', () => n++); m.addEventListener('dispose', () => n++);
    const o = own(new THREE.Mesh(g, m), g, m, g);
    release(o); release(o);
    expect(n).toBe(2);
  });
});
