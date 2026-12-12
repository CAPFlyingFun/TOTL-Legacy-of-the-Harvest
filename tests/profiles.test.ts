/* v0.3.89 the permanent characters (src/characters/profiles.ts): ids, names, looks, the cast of a competition, and a
 * saved match keeping who played. */
import { describe, it, expect, beforeEach } from 'vitest';
import { castFor, loadProfiles, renameCharacter, setAppearance, restoreAppearance, firstName, modelOf, PROFILE_DEFAULTS } from '../src/characters/profiles';
import { Match } from '../src/sim/match';
import { snapshot, restore } from '../src/sim/snapshot';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k), clear: () => store.clear(), key: () => null, length: 0,
  } as Storage;
});

describe('character profiles', () => {
  it('four permanent ids with their default names and bases', () => {
    const p = loadProfiles();
    expect(Object.keys(p)).toEqual(['sterling-nathan', 'sterling-aurora', 'gray-jerry', 'gray-sue']);
    expect(p['sterling-nathan'].name).toBe('Nathan Sterling');
    expect(p['sterling-aurora'].name).toBe('Aurora Sterling');
    expect(p['gray-jerry'].name).toBe('Jerry Gray');
    expect(p['gray-sue'].name).toBe('Sue Gray');
    expect(modelOf(p['sterling-aurora'].base)).toBe('mary');
    expect(modelOf(p['sterling-nathan'].base)).toBe('john');
  });
  it('rename and look are saved; restoring the look keeps the name and id', () => {
    const p = loadProfiles();
    renameCharacter(p, 'sterling-aurora', '  Rory Sterling ');
    setAppearance(p, 'sterling-aurora', { pregnant: true, belly: 250 });
    const back = loadProfiles();
    expect(back['sterling-aurora'].name).toBe('Rory Sterling');
    expect(firstName(back['sterling-aurora'])).toBe('Rory');
    expect(back['sterling-aurora'].appearance).toEqual({ pregnant: true, belly: 200 });
    restoreAppearance(back, 'sterling-aurora');
    const again = loadProfiles();
    expect(again['sterling-aurora'].appearance).toEqual(PROFILE_DEFAULTS['sterling-aurora'].appearance);
    expect(again['sterling-aurora'].name).toBe('Rory Sterling');
    expect(again['sterling-aurora'].id).toBe('sterling-aurora');
    renameCharacter(again, 'sterling-aurora', '   ');
    expect(loadProfiles()['sterling-aurora'].name).toBe('Aurora Sterling');
  });
  it('a male character has no pregnancy or belly', () => {
    const p = loadProfiles();
    setAppearance(p, 'sterling-nathan', { pregnant: true, belly: 90 });
    expect(loadProfiles()['sterling-nathan'].appearance).toEqual({ pregnant: false, belly: 0 });
  });
});

describe('the cast of a competition', () => {
  it('1v1: your pick against the Gray of the same base', () => {
    expect(castFor('1v1', 'sterling-aurora')).toEqual({ 'orange-1': 'sterling-aurora', 'lettuce-1': 'gray-sue' });
    expect(castFor('1v1', 'sterling-nathan')).toEqual({ 'orange-1': 'sterling-nathan', 'lettuce-1': 'gray-jerry' });
  });
  it('2v2: both Sterlings (the pick controlled first) against both Grays; your team is whichever you choose', () => {
    expect(castFor('2v2', 'sterling-nathan')).toEqual({ 'orange-1': 'sterling-nathan', 'orange-2': 'sterling-aurora', 'lettuce-1': 'gray-jerry', 'lettuce-2': 'gray-sue' });
    expect(castFor('2v2', 'sterling-aurora', 'lettuce')).toEqual({ 'lettuce-1': 'sterling-aurora', 'lettuce-2': 'sterling-nathan', 'orange-1': 'gray-sue', 'orange-2': 'gray-jerry' });
  });
  it('the match keeps who plays where, through switching and a save', () => {
    const m = new Match({ mode: 'manual', seed: 3, format: '2v2', cast: castFor('2v2', 'sterling-aurora') });
    expect(['orange-1', 'orange-2', 'lettuce-1', 'lettuce-2'].map(id => m.byId(id)!.characterId)).toEqual(['sterling-aurora', 'sterling-nathan', 'gray-sue', 'gray-jerry']);
    expect(m.player.characterId).toBe('sterling-aurora');
    expect(m.switchControl()).toBe(true);
    expect(m.player.characterId).toBe('sterling-nathan');
    expect(m.testLooks).toBe(false);
    const back = restore<Match>(snapshot(m));
    expect(back.player.characterId).toBe('sterling-nathan');
    expect(back.byId('orange-1')!.characterId).toBe('sterling-aurora');
    expect(back.byId('lettuce-2')!.characterId).toBe('gray-jerry');
    expect(back.testLooks).toBe(false);
  });
});
