import { describe, it, expect } from 'vitest';
import { HUMAN_DEFAULTS, clampBelly, parseHumanSettings } from '../src/characters/humanSettings';
import { bellyWeights } from '../src/characters/humanMath';

describe('human character settings (v0.3.33)', () => {
  it('humans are the default; you are Mary, the opponent John; pregnancy off, belly 0', () => {
    expect(HUMAN_DEFAULTS).toEqual({ on: true, player: { character: 'mary', pregnant: false, belly: 0 }, opponent: { character: 'john', pregnant: false, belly: 0 },
      mate: { character: 'john', pregnant: false, belly: 0 }, opponentMate: { character: 'mary', pregnant: false, belly: 0 } });   // (v0.3.88: the 2v2 teammates)
    expect(parseHumanSettings(null)).toEqual(HUMAN_DEFAULTS);
  });

  it('the belly keeps 1 % steps (never rounded to 5 %), 0–200', () => {
    expect([clampBelly(37), clampBelly(101), clampBelly(199), clampBelly(250), clampBelly(-3), clampBelly('x')]).toEqual([37, 101, 199, 200, 0, 0]);
    const s = parseHumanSettings({ on: true, player: { character: 'mary', pregnant: true, belly: 137 }, opponent: { character: 'mary', pregnant: false, belly: 3 } });
    expect([s.player.belly, s.opponent.belly]).toEqual([137, 3]);
    // the shape blends exactly between the 0/100/200 keys: 137 % = 63 % of key 100 + 37 % of key 200
    const w = bellyWeights([0, 100, 200], 137);
    expect(w.find(k => k.key === 100)!.weight).toBeCloseTo(0.63, 6);
    expect(w.find(k => k.key === 200)!.weight).toBeCloseTo(0.37, 6);
    expect(bellyWeights([0, 100, 200], 101)).not.toEqual(bellyWeights([0, 100, 200], 100));
  });

  it('each competitor has its own pregnancy and belly (two Marys can differ)', () => {
    const s = parseHumanSettings({ on: true, player: { character: 'mary', pregnant: true, belly: 0 }, opponent: { character: 'mary', pregnant: false, belly: 0 } });
    expect(s.player.pregnant).toBe(true);
    expect(s.opponent.pregnant).toBe(false);   // Pregnancy OFF and ON at 0 % stay different settings
  });

  it('the v0.3.30–v0.3.32 saved setting carries over to both looks', () => {
    const s = parseHumanSettings({ on: true, player: 'john', opponent: 'mary', pregnant: true, belly: 45 });
    expect(s).toEqual({ on: true, player: { character: 'john', pregnant: true, belly: 45 }, opponent: { character: 'mary', pregnant: true, belly: 45 },
      mate: { character: 'john', pregnant: false, belly: 0 }, opponentMate: { character: 'mary', pregnant: false, belly: 0 } });
  });
});

describe('2v2 looks (v0.3.88)', () => {
  it('each roster id has its own saved look; old settings get the teammates\' defaults', async () => {
    const { parseHumanSettings, LOOK_SLOT, competitorLabel } = await import('../src/characters/humanSettings');
    expect(LOOK_SLOT).toEqual({ 'orange-1': 'player', 'orange-2': 'mate', 'lettuce-1': 'opponent', 'lettuce-2': 'opponentMate' });
    const s = parseHumanSettings({ on: true, player: { character: 'mary', pregnant: true, belly: 80 }, opponent: { character: 'john' }, mate: { character: 'mary', pregnant: true, belly: 120 } });
    expect(s.mate).toEqual({ character: 'mary', pregnant: true, belly: 120 });
    expect(s.opponentMate).toEqual({ character: 'mary', pregnant: false, belly: 0 });
    expect(competitorLabel({ id: 'orange-1', team: 1 }, 'mary', 1)).toBe('Aurora');
    expect(competitorLabel({ id: 'orange-2', team: 1 }, 'john', 1)).toBe('Nathan');
    expect(competitorLabel({ id: 'lettuce-2', team: 2 }, 'mary', 1)).toBe('Opponent 2');
  });
});
