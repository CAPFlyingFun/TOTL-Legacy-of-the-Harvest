/* =====================================================================
   Human characters (v0.3.30) — the pure arithmetic (src/characters/humanMath.ts).
   The drawing itself is checked in the preview (characters.html); these pin
   the rules it is built on: the clip for a speed, the legs and twist for an
   aim, near/far without flicker, the team's palette, the belly blend and
   the reload's stages. And that nothing here touches the game's rules.
   ===================================================================== */
import { describe, expect, it } from 'vitest';
import {
  BACKPEDAL_FROM, bellyWeights, bodyYaw, LodChooser, nearestClipBelly, paceFor, reloadStage, TEAM_PALETTE, teamPalette,
  TIME_SCALE_RANGE, TWIST_MOST, UNITS_PER_METRE, wrapAngle, HUMAN_PALETTES,
} from '../src/characters/humanMath';
import { HUMAN_WEAPON_IDS, weaponDef } from '../src/characters/weapons';
import { CONFIG, TEAM, WEAPONS } from '../src/sim/config';

const deg = Math.PI / 180;

describe('paceFor: the clip for a ground speed', () => {
  it('stands still below a quarter of a metre a second', () => {
    expect(paceFor(0).name).toBe('idle');
    expect(paceFor(0.2).name).toBe('idle');
  });
  it('picks the nearest pace, switching half way between two', () => {
    expect(paceFor(1.1).name).toBe('walk');
    expect(paceFor(1.86).name).toBe('walk');
    expect(paceFor(1.9).name).toBe('jog');
    expect(paceFor(4.18).name).toBe('run');
    expect(paceFor(9).name).toBe('sprint');
  });
  it('plays a clip at speed / its own speed so the feet keep their place, within limits', () => {
    expect(paceFor(2.64).timeScale).toBeCloseTo(1, 5);
    expect(paceFor(3.29).timeScale).toBeCloseTo(3.29 / 2.64, 5);   // the commander's 120 units/s
    expect(paceFor(20).timeScale).toBe(TIME_SCALE_RANGE[1]);
    expect(paceFor(0.3).timeScale).toBe(TIME_SCALE_RANGE[0]);
  });
  it("the commander's speed in metres a second is a jog", () => {
    expect(paceFor(CONFIG.commander.speed / UNITS_PER_METRE).name).toBe('jog');
  });
});

describe('bodyYaw: legs where she goes, the upper body to the aim', () => {
  it('standing: legs face the aim, no twist', () => {
    expect(bodyYaw(1, null)).toEqual({ legs: 1, backwards: false, twist: 0 });
  });
  it('moving where she aims: no twist', () => {
    const r = bodyYaw(0.5, 0.5);
    expect(r.backwards).toBe(false);
    expect(r.twist).toBeCloseTo(0, 6);
    expect(r.legs).toBeCloseTo(0.5, 6);
  });
  it('strafing: legs toward the move, the twist at most 70 degrees, legs + twist = aim', () => {
    const r = bodyYaw(0, 90 * deg);
    expect(r.backwards).toBe(false);
    expect(Math.abs(r.twist)).toBeLessThanOrEqual(TWIST_MOST + 1e-9);
    expect(wrapAngle(r.legs + r.twist)).toBeCloseTo(0, 6);
  });
  it('moving away from the aim: backpedal, still aiming', () => {
    const r = bodyYaw(0, 180 * deg);
    expect(r.backwards).toBe(true);
    expect(wrapAngle(r.legs + r.twist)).toBeCloseTo(0, 6);
    expect(Math.abs(wrapAngle(r.legs - 0))).toBeLessThanOrEqual(TWIST_MOST + 1e-9);
  });
  it('switches to backpedal past 110 degrees', () => {
    expect(bodyYaw(0, BACKPEDAL_FROM - 0.01).backwards).toBe(false);
    expect(bodyYaw(0, BACKPEDAL_FROM + 0.01).backwards).toBe(true);
  });
});

describe('LodChooser: near or far model without flicker', () => {
  it('keeps its choice between the two switch points', () => {
    const lod = new LodChooser(44, 34);
    expect(lod.choose(100)).toBe(true);
    expect(lod.choose(40)).toBe(true);   // between: still near
    expect(lod.choose(30)).toBe(false);
    expect(lod.choose(40)).toBe(false);  // between: still far
    expect(lod.choose(50)).toBe(true);
  });
});

describe('teamPalette: only the team decides the colour', () => {
  it('Team Orange wears Bright Orange, Team Lettuce Neon Green', () => {
    expect(teamPalette(TEAM.ORANGE)).toBe('brightOrange');
    expect(teamPalette(TEAM.LETTUCE)).toBe('neonGreen');
    expect(HUMAN_PALETTES[TEAM_PALETTE[TEAM.ORANGE]].accent).toBe('#ff7a00');
    expect(HUMAN_PALETTES[TEAM_PALETTE[TEAM.LETTUCE]].accent).toBe('#39ff14');
  });
  it('has all nine palettes', () => {
    expect(Object.keys(HUMAN_PALETTES)).toHaveLength(9);
  });
});

describe('bellyWeights: the two keys either side of her belly', () => {
  const keys = [0, 25, 50, 75, 100, 125, 150, 175, 200];
  it('at a key, that key alone (the base none)', () => {
    expect(bellyWeights(keys, 0)).toEqual([]);
    expect(bellyWeights(keys, 100)).toEqual([{ key: 100, weight: 1 }]);
    expect(bellyWeights(keys, 200)).toEqual([{ key: 200, weight: 1 }]);
  });
  it('between two keys, a blend adding up to one', () => {
    const w = bellyWeights(keys, 60);
    expect(w).toHaveLength(2);
    expect(w[0].key).toBe(50); expect(w[1].key).toBe(75);
    expect(w[0].weight + w[1].weight).toBeCloseTo(1, 9);
    expect(w[1].weight).toBeCloseTo(0.4, 9);
  });
  it('kept within 0-200 %', () => {
    expect(bellyWeights(keys, 250)).toEqual([{ key: 200, weight: 1 }]);
    expect(bellyWeights(keys, -5)).toEqual([]);
  });
  it('John (no keys): nothing', () => {
    expect(bellyWeights([], 100)).toEqual([]);
  });
  it('the clip set nearest her belly', () => {
    expect(nearestClipBelly([0, 100, 200], 30)).toBe(0);
    expect(nearestClipBelly([0, 100, 200], 60)).toBe(100);
    expect(nearestClipBelly([0, 100, 200], 160)).toBe(200);
    expect(nearestClipBelly([0], 160)).toBe(0);
  });
});

describe('reloadStage: the support hand through the reload', () => {
  it('runs in order from the magazine to the belt and home', () => {
    expect(reloadStage(0).stage).toBe('toMag');
    expect(reloadStage(0.3).stage).toBe('toBelt');
    expect(reloadStage(0.45).stage).toBe('atBelt');
    expect(reloadStage(0.6).stage).toBe('toWell');
    expect(reloadStage(0.8).stage).toBe('seat');
    expect(reloadStage(1).stage).toBe('home');
  });
});

describe('weapons: one model for every handheld, the stats untouched', () => {
  it('has a model for each of TOTL\'s handheld weapons', () => {
    const handheld = Object.entries(WEAPONS).filter(([, w]) => (w as { category?: string }).category === 'handheld').map(([id]) => id);
    expect(handheld.length).toBeGreaterThanOrEqual(5);
    for (const id of handheld) expect(HUMAN_WEAPON_IDS).toContain(id);
    expect(weaponDef('nonsense').id).toBe('rapidGun');
  });
  it('a weapon model carries no game stats (damage, magazine, reload stay in sim/config.ts)', () => {
    for (const id of HUMAN_WEAPON_IDS) {
      const d = weaponDef(id) as unknown as Record<string, unknown>;
      for (const stat of ['damage', 'magazine', 'reloadTime', 'fireInterval', 'range', 'projectileSpeed']) expect(d[stat]).toBeUndefined();
    }
  });
});
