import { describe, expect, it } from 'vitest';
import { PRE_DESIGNS, STAND, orientOf, preUrl } from '../src/render/preBattle';
import { existsSync } from 'node:fs';

describe('v0.3.59 pre-battle screen', () => {
  it('has a portrait and a landscape picture for every design', () => {
    for (const d of PRE_DESIGNS) for (const o of ['portrait', 'landscape'] as const) expect(existsSync(`public/${preUrl(d, o)}`)).toBe(true);
  });
  it('picks the orientation by the screen', () => {
    expect(orientOf(430, 932)).toBe('portrait');
    expect(orientOf(932, 430)).toBe('landscape');
  });
  it('stands every competitor on the picture: feet below the horizon, on screen, both sides apart', () => {
    for (const d of PRE_DESIGNS) for (const o of ['portrait', 'landscape'] as const) {
      const s = STAND[d][o];
      expect(s.feet).toBeGreaterThan(s.horizon);
      expect(s.feet).toBeLessThan(1);
      expect(s.feet - s.tall).toBeGreaterThan(0.05);   // (heads below the match info)
      expect(s.apart).toBeGreaterThan(0.2);
      expect(s.apart).toBeLessThan(0.8);
    }
  });
});
