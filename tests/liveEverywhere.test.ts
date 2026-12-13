// v0.3.103 the live body everywhere (one, borrowed by a match or the Homestead), Aurora always the live one, everyone
// breathing from their own vitals, the FPS safety net at home.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import * as THREE from 'three';

// (the builder's hidden room can't open here: a stand-in live body, counted)
const opened = vi.hoisted(() => ({ n: 0 }));
vi.mock('../src/characters/live/liveBody', () => ({
  openLiveBody: async () => {
    opened.n++;
    return {
      openedIn: 0, pointsAtBase: new Float32Array(3), weightsAtBase: {},
      kickAt: [], kickDir: [],
      setBelly() {}, setPregnant() {}, readAgain() {}, step: () => 1, takeShape: () => null, kicking: () => 0,
    };
  },
}));

import { liveCompetitor, LIVE_CHARACTER } from '../src/render/humanUnits';
import { Match } from '../src/sim/match';
import { castFor } from '../src/characters/profiles';
import { LiveSession, liveStats } from '../src/characters/live/liveSession';
import { keepShape } from '../src/characters/live/shapeCache';
import { HomeLive } from '../src/homestead/run/homeLive';
import { FpsGuard } from '../src/characters/live/fpsGuard';
import { SkinBreath, HIS_MARKS } from '../src/characters/live/skinBreath';
import { HeroineVitals } from '../src/vitals/heroineVitals';
import { vitalsBodyOf } from '../src/sim/commander';

beforeAll(() => {
  const g = globalThis as Record<string, unknown>;
  g.requestAnimationFrame ??= () => 0;
  g.document ??= { hidden: false };
});
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };
const renderer = {} as THREE.WebGLRenderer;
/** a drawn character as LiveSession and HomeLive use it */
const fakeCh = () => ({ kicksFromLive: false, liveSkin: null, shapes: 0, setLiveShape(this: { shapes: number }) { this.shapes++; return true; } }) as unknown as import('../src/characters/humanCharacter').HumanCharacter & { shapes: number };

describe('Aurora is the live one, whoever you control (v0.3.103)', () => {
  const pregnantMary = { character: 'mary', pregnant: true, belly: 120 } as const;
  const look = (_m: Match, who: Record<string, object>) => (cm: { characterId: string }) => ({ character: 'john', pregnant: false, belly: 0, ...(who[cm.characterId] ?? {}) }) as never;
  it('2v2, you play Nathan: Aurora (your teammate) is live, not you, and not Sue', () => {
    const m = new Match({ bot: true, seed: 1, format: '2v2', cast: castFor('2v2', 'sterling-nathan') });
    const live = liveCompetitor(m, look(m, { 'sterling-aurora': pregnantMary, 'gray-sue': pregnantMary }));
    expect(live?.characterId).toBe(LIVE_CHARACTER);
    expect(live).not.toBe(m.player);
    expect(m.player.characterId).toBe('sterling-nathan');
  });
  it('2v2, you play Aurora: still her', () => {
    const m = new Match({ bot: true, seed: 1, format: '2v2', cast: castFor('2v2', 'sterling-aurora') });
    expect(liveCompetitor(m, look(m, { 'sterling-aurora': pregnantMary }))).toBe(m.player);
  });
  it('only Sue pregnant: nobody live (Sue is frozen)', () => {
    const m = new Match({ bot: true, seed: 1, format: '2v2', cast: castFor('2v2', 'sterling-nathan') });
    expect(liveCompetitor(m, look(m, { 'gray-sue': pregnantMary }))).toBe(null);
  });
});

describe('one live body, borrowed in turn (v0.3.103)', () => {
  it('a match, then the Homestead, then a Test Battle, then the Homestead: opened once, one borrower at a time', async () => {
    const arena = new LiveSession(renderer, [{ ch: fakeCh(), belly: 120, pregnant: true, frozen: false }]);
    await flush();
    expect(liveStats.holder).toBe(arena);
    expect(liveStats.borrowed).toBe(1);
    arena.close();   // (the match left)
    expect(liveStats.borrowed).toBe(0);
    const home = new HomeLive(renderer, fakeCh(), 120, true);
    await flush();
    expect(liveStats.holder).toBe(home.session);
    expect(liveStats.borrowed).toBe(1);
    // a Test Battle opened with the Homestead still holding it: the newest borrower takes it, the other let go
    const battle = new LiveSession(renderer, [{ ch: fakeCh(), belly: 120, pregnant: true, frozen: false }]);
    await flush();
    expect(home.session?.state).toBe('closed');
    expect(liveStats.holder).toBe(battle);
    expect(liveStats.borrowed).toBe(1);
    home.close(); battle.close();
    expect(liveStats.borrowed).toBe(0);
    const again = new HomeLive(renderer, fakeCh(), 120, true);
    await flush();
    expect(liveStats.borrowed).toBe(1);
    again.close();
    expect(liveStats.borrowed).toBe(0);
    expect(opened.n).toBe(1);
    expect(liveStats.opened).toBe(1);
  });
  it('her kept shape is laid on her at home before the live body reads her (the frozen look)', async () => {
    await keepShape(150, true, { points: new Float32Array(6), normals: new Float32Array(6) });
    const ch = fakeCh();
    const home = new HomeLive(renderer, ch, 150, true);
    await flush();
    expect(ch.shapes).toBe(1);
    home.close();
  });
});

describe('the FPS safety net runs at home too (v0.3.103)', () => {
  it('below 25 fps for over 3 s: live off (the session told not to run); above 30 for over 5 s: back on', async () => {
    const home = new HomeLive(renderer, fakeCh(), 120, true);
    await flush();
    const calls: boolean[] = [];
    home.session = { step: (_dt: number, _p: boolean, still: boolean) => { calls.push(still); }, ch: null, kicksLive: false, close() {} } as never;
    for (let t = 0; t < 4.5; t += 0.1) home.step(0.1);   // 10 fps
    expect(home.guard.off).toBe(true);
    expect(calls.at(-1)).toBe(false);
    for (let t = 0; t < 6; t += 1 / 60) home.step(1 / 60);
    expect(home.guard.off).toBe(false);
    expect(calls.at(-1)).toBe(true);
    home.close();
  });
  it('is the same rule the arena uses (one class)', async () => {
    const { HumanUnits } = await import('../src/render/humanUnits');
    const d = (globalThis as unknown as { document: Record<string, unknown> }).document, was = d.createElement;
    d.createElement = () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) });
    try {
      const h = new HumanUnits('');
      expect(h.guard).toBeInstanceOf(FpsGuard);
      for (let t = 0; t < 4.5; t += 0.1) (h as unknown as { fpsGuard(dt: number, p: boolean): void }).fpsGuard(0.1, true);
      expect(h.liveOff).toBe(true);
    } finally { d.createElement = was; }
  });
});

/** a stand-in body: a trunk 1.8 m tall (rings of points), arms off to the sides on their own bone, its hips at rest */
function body(): { root: THREE.Group; mesh: THREE.SkinnedMesh } {
  const pos: number[] = [], idx: number[] = [], si: number[] = [], sw: number[] = [];
  const ring = 24, rows = 40;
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
  const arm = new THREE.Bone(); arm.name = 'upperArm_L'; hips.add(arm);
  const mesh = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial());
  const root = new THREE.Group(); root.add(hips, mesh);
  mesh.bind(new THREE.Skeleton([hips, arm]));
  return { root, mesh };
}

describe('everyone breathes, from their own vitals (v0.3.103, the builder skin breath)', () => {
  const kinds = [
    { who: 'Nathan (male, frozen body)', male: true, id: 'sterling-nathan', weeks: 0 },
    { who: 'Jerry (male, AI)', male: true, id: 'gray-jerry', weeks: 0 },
    { who: 'Sue (woman, not pregnant)', male: false, id: 'gray-sue', weeks: 0 },
    { who: 'Aurora (woman, pregnant: live or frozen)', male: false, id: 'sterling-aurora', weeks: 30 },
  ];
  for (const k of kinds) {
    it(`${k.who}: her/his chest and belly move with each breath of her/his vitals`, () => {
      const { root, mesh } = body();
      const sb = new SkinBreath(mesh, root, k.male);
      sb.setWeeks(k.weeks);
      sb.lay(`test-${k.id}|0|0|n|keys`);
      const v = new HeroineVitals({ ...vitalsBodyOf(k.id), weeks: k.weeks });
      let chest = 0, belly = 0, least = Infinity;
      for (let t = 0; t < 12; t += 1 / 30) {
        v.step(1 / 30, { speed: 0, firing: false });
        sb.set(1 / 30, v.reading);
        chest = Math.max(chest, sb.moveMillimetres.chest); belly = Math.max(belly, sb.moveMillimetres.belly);
        least = Math.min(least, sb.moveMillimetres.chest);
      }
      expect(v.reading.breathsPerMinute).toBeGreaterThan(5);
      expect(chest).toBeGreaterThan(0.5);   // (millimetres at full breath)
      expect(belly).toBeGreaterThan(0.5);
      expect(least).toBeLessThan(chest * 0.2);   // (and back out: in and out in time with her breaths)
    });
  }
  it('her vitals held (pre-battle, countdown, pause, results): she breathes on at her vitals\' own rate', () => {
    const { root, mesh } = body();
    const sb = new SkinBreath(mesh, root, false);
    sb.lay('test-held|0|0|n|keys');
    const held = { breath: 0.3, breathLitres: 0.5, breathsPerMinute: 15, stomachMl: 0 };
    const seen: number[] = [];
    for (let t = 0; t < 6; t += 1 / 30) { sb.set(1 / 30, held); seen.push(sb.moveMillimetres.chest); }
    const late = seen.slice(30);
    expect(Math.max(...late) - Math.min(...late)).toBeGreaterThan(0.5);
  });
  it('his landmarks are his own (the builder measured them in him)', () => {
    const { root, mesh } = body();
    const sb = new SkinBreath(mesh, root, true);
    sb.lay('test-his|0|0|n|keys');
    expect(sb.uniforms.breathMarks.value.y).toBeCloseTo(HIS_MARKS.xiphoid, 4);
  });
});
