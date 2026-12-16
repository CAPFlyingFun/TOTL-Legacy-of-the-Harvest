import { describe, it, expect } from 'vitest';
import { Progression, opponentLoadout, botUnits, cleanLoadout } from '../src/progression/progression';
import { Match } from '../src/sim/match';
import { CONFIG, TEAM } from '../src/sim/config';
import { cellCenter } from '../src/sim/combat';

/** v0.3.43 unit slots (2 at the start; 3rd ⬢1,200, 4th ⬢2,000, 5th ⬢5,000) and the loadout. */
function mem(init: unknown = null) { let v = init === null ? null : JSON.stringify(init); return { get: () => v, set: (x: string) => { v = x; } }; }

describe('unit slots (v0.3.43)', () => {
  it('a new player has 2 slots with Rapid Turret + Shield Wall', () => {
    const p = new Progression(mem());
    expect(p.state.unitSlots).toBe(2);
    expect(p.state.loadout).toEqual(['rapidGunTurret', 'shieldWall']);
  });

  it('an old save (from before slots) starts at 2 too and keeps its coins', () => {
    const p = new Progression(mem({ coins: 504, levels: { paintAtk: 7, tileHp: 1 }, handheld: 'rapidGun', rewarded: [] }));
    expect(p.state.unitSlots).toBe(2);
    expect(p.state.coins).toBe(504);
  });

  it('the 3rd, 4th and 5th slots cost 🎟1,200, 🎟2,000 and 🎟5,000 (v0.3.126 Tokens)', () => {
    const p = new Progression(mem());
    p.devAddCoins(10_000);
    p.devAddTokens(10_000);
    expect(p.nextSlotCost()).toBe(1200); expect(p.buySlot()).toBe(true);
    expect(p.nextSlotCost()).toBe(2000); expect(p.buySlot()).toBe(true);
    expect(p.nextSlotCost()).toBe(5000); expect(p.buySlot()).toBe(true);
    expect(p.state.unitSlots).toBe(5);
    expect(p.state.tokens).toBe(10_000 - 8200);
    expect(p.state.coins).toBe(10_000);
    expect(p.nextSlotCost()).toBeNull();
    expect(p.buySlot()).toBe(false);
  });

  it('not enough 🎟, or a competition running: no purchase', () => {
    const p = new Progression(mem());
    p.devAddCoins(5000);
    p.devAddTokens(1199);
    expect(p.slotBlocker()).toBe('Not enough 🎟');
    p.devAddTokens(1);
    p.inCompetition = true;
    expect(p.buySlot()).toBe(false);
  });
});

describe('loadout (v0.3.43)', () => {
  it('add / remove units, never more than your slots, never a unit that isn\'t ready', () => {
    const p = new Progression(mem());
    expect(p.toggleLoadout('cannon')).toBe(false);              // both slots full
    expect(p.toggleLoadout('shieldWall')).toBe(true);           // take it out
    expect(p.toggleLoadout('cannon')).toBe(true);               // put the cannon in
    expect(p.state.loadout).toEqual(['rapidGunTurret', 'cannon']);
    p.devSetUnitSlots(5);
    expect(p.toggleLoadout('scout')).toBe(false);               // coming soon
    expect(p.loadoutBlocker('scout')).toBe('Coming soon');
  });

  it('a saved loadout is cleaned: unknown units and repeats dropped, cut to the slots owned', () => {
    expect(cleanLoadout(['cannon', 'cannon', 'laser', 'shieldWall', 'rapidGunTurret'], 2)).toEqual(['cannon', 'shieldWall']);
  });

  it('the loadout is locked into the battle: only those units can be placed', () => {
    const p = new Progression(mem());
    const m = new Match({ bot: false, seed: 3, loadouts: { [TEAM.ORANGE]: p.lockLoadout() } });
    m.points[TEAM.ORANGE] = 20;
    const c = 20, r = 60;
    for (let y = r - 1; y <= r + 4; y++) for (let x = c - 1; x <= c + 4; x++) m.grid.setCell(x, y, TEAM.ORANGE, 1);
    const far = cellCenter(5, 5); m.commander.x = m.player.mover.x = far.x; m.commander.y = m.player.mover.y = far.y;
    expect(m.equipment.placeError(TEAM.ORANGE, 'cannon', c, r)).toBe('Not in your loadout');
    expect(m.equipment.placeError(TEAM.ORANGE, 'rapidGunTurret', c, r)).toBeNull();
  });

  it('the bot gets as many unit slots as you, with its own picks', () => {
    expect(botUnits(2)).toEqual(['rapidGunTurret', 'shieldWall']);
    expect(botUnits(3)).toEqual(['rapidGunTurret', 'shieldWall', 'cannon']);
    expect(opponentLoadout(undefined, 2).units).toEqual(['rapidGunTurret', 'shieldWall']);
    expect(CONFIG.unitSlots.botMatchesPlayer).toBe(true);
  });

  it('a bot limited to 2 units never deploys a cannon', () => {
    const m = new Match({ seed: 9, loadouts: { [TEAM.LETTUCE]: opponentLoadout(undefined, 2) } });
    for (let i = 0; i < 30 * 90; i++) m.update(1 / 30);
    const kinds = new Set(m.equipment.list.filter(e => e.team === TEAM.LETTUCE).map(e => e.kind));
    expect(kinds.size).toBeGreaterThan(0);
    expect(kinds.has('cannon')).toBe(false);
  });
});
