// v0.3.56 Phase 5: who gets the one live body.
import { describe, it, expect } from 'vitest';
import { liveCompetitor } from '../src/render/humanUnits';
import { Match } from '../src/sim/match';

const m = new Match({ bot: true, seed: 1 });
const looks = (player: object, opponent: object) => (cm: unknown) => ({ character: 'john', pregnant: false, belly: 0, ...(cm === m.player ? player : opponent) }) as never;

describe('the live body goes to one pregnant woman (v0.3.56)', () => {
  it('you, when you play a pregnant woman', () => {
    expect(liveCompetitor(m, looks({ character: 'mary', pregnant: true }, { character: 'mary', pregnant: true }))).toBe(m.player);
  });
  it('the other competitor, when only she is', () => {
    const cm = liveCompetitor(m, looks({ character: 'mary', pregnant: false }, { character: 'mary', pregnant: true }));
    expect(cm).toBeTruthy(); expect(cm).not.toBe(m.player);
  });
  it('nobody without pregnancy on (the light model, unchanged)', () => {
    expect(liveCompetitor(m, looks({ character: 'mary', pregnant: false, belly: 150 }, { character: 'john' }))).toBe(null);
  });
});
