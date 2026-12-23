// v0.3.134 A FAIR START ON AUTO (sim/equipAI.ts: neither side's unit planner has a head start) and MARKER CARE in the 🏆
// League card (career/equipment/equipment.ts markerCare / cleanNow).
import { describe, it, expect } from 'vitest';
import { EquipmentAI } from '../src/sim/equipAI';
import { Match } from '../src/sim/match';
import { careerMatchOptions } from '../src/career/rules';
import { TEAM } from '../src/sim/config';
import { cleanNow, markerCare, newEquipment, giveStarters, startCleaning, type EquipmentState } from '../src/career/equipment/equipment';
import { EQUIPMENT } from '../src/career/equipment/equipmentConfig';
import type { CharacterId } from '../src/characters/profiles';

const first = (a: EquipmentAI): number => (a as unknown as { timer: number }).timer;

describe('the unit planners\' first look', () => {
  it('is 2 to 2.7 s in, and either team is as likely to be first (it was always the opponent)', () => {
    let you = 0, n = 0;
    for (const side of ['orange', 'lettuce'] as const) for (let seed = 1; seed <= 300; seed++) {
      const m = new Match(careerMatchOptions('sterling-aurora', { id: 'x', seed, hour: 12 }, side));
      const a = first(m.equipAI[m.you]), b = first(m.equipAI[m.them]);
      for (const t of [a, b]) { expect(t).toBeGreaterThanOrEqual(2); expect(t).toBeLessThanOrEqual(2.7); }
      n++; if (a < b) you++;
    }
    expect(you / n).toBeGreaterThan(0.42);
    expect(you / n).toBeLessThan(0.58);
  });
  it('belongs to the team, not to the player\'s side, and the same seed plays the same', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const o = new Match(careerMatchOptions('sterling-aurora', { id: 'x', seed, hour: 12 }, 'orange')), l = new Match(careerMatchOptions('sterling-aurora', { id: 'x', seed, hour: 12 }, 'lettuce'));
      for (const t of [TEAM.ORANGE, TEAM.LETTUCE]) expect(first(o.equipAI[t])).toBe(first(l.equipAI[t]));
    }
    expect(first(new EquipmentAI(TEAM.ORANGE, 7))).toBe(first(new EquipmentAI(TEAM.ORANGE, 7)));
    expect(first(new EquipmentAI(TEAM.ORANGE, 7))).not.toBe(first(new EquipmentAI(TEAM.LETTUCE, 7)));
  });
  it('every look after it comes 1.2 to 1.8 s later, also for a match saved before this version', () => {
    const m = new Match(careerMatchOptions('sterling-aurora', { id: 'x', seed: 3, hour: 12 }));
    const ai = m.equipAI[m.you] as unknown as { timer: number; moments?: unknown; tick: EquipmentAI['tick'] };
    delete ai.moments;
    const gaps = new Set<number>();
    for (let i = 0; i < 40; i++) { ai.timer = 0; ai.tick(m, 0.01, false, false); expect(ai.timer).toBeGreaterThanOrEqual(1.2); expect(ai.timer).toBeLessThanOrEqual(1.8); gaps.add(ai.timer); }
    expect(gaps.size).toBeGreaterThan(30);
  });
});

describe('marker care', () => {
  const CAST: CharacterId[] = ['sterling-aurora', 'sterling-nathan'], T = 1_000_000_000_000, MIN = 60_000;
  const kit = (berths: number, a = 7800, b = 9725): EquipmentState => {
    const e = newEquipment(); giveStarters(e); e.workshopOpen = true; e.facilities.berths = berths;
    e.copies[0].condition = a; e.copies[1].condition = b;
    return e;
  };
  it('shows each Sterling\'s marker and says when it is worn (below 95 %), nothing before the workshop opens', () => {
    const e = kit(2), care = markerCare(e, CAST, T);
    expect(care.map((c) => [c.who, c.condition, c.worn, c.clean])).toEqual([['sterling-aurora', 7800, true, 'ok'], ['sterling-nathan', 9725, false, 'ok']]);
    expect(care[0].toFull).toBe(8 * MIN);   // (22 points at 2.75 a minute)
    e.workshopOpen = false;
    expect(markerCare(e, CAST, T)).toEqual([]);
  });
  it('one tap racks it and starts cleaning; it ends at 100 %, and is not called worn meanwhile', () => {
    const e = kit(1);
    expect(cleanNow(e, e.copies[0].id, T)).toBe('ok');
    expect(e.copies[0].berth).toBe(0);
    let c = markerCare(e, CAST, T + 4 * MIN)[0];
    expect([c.clean, c.worn, c.condition, c.left]).toEqual(['cleaning', false, 8900, 4 * MIN]);
    c = markerCare(e, CAST, T + 8 * MIN)[0];
    expect([c.clean, c.condition]).toEqual(['full', EQUIPMENT.condition.full]);
    expect(cleanNow(e, e.copies[0].id, T + 9 * MIN)).toBe('full');
  });
  it('with one berth: the second waits while it is in use, then takes the clean one\'s place', () => {
    const e = kit(1);
    cleanNow(e, e.copies[0].id, T);
    expect(markerCare(e, CAST, T + MIN)[1].clean).toBe('berths-full');
    expect(cleanNow(e, e.copies[1].id, T + MIN)).toBe('not-racked');
    expect(e.copies[0].berth).toBe(0);   // (the one being cleaned is never moved)
    expect(markerCare(e, CAST, T + 9 * MIN)[1].clean).toBe('ok');
    expect(cleanNow(e, e.copies[1].id, T + 9 * MIN)).toBe('ok');
    expect([e.copies[0].berth, e.copies[1].berth, e.copies[0].condition]).toEqual([null, 0, 10000]);
    expect(e.loadout['sterling-aurora']).toBe(e.copies[0].id);   // (still hers to carry)
  });
  it('with no berth it points to the Workshop, and a half-worn racked marker is never pushed out', () => {
    expect(markerCare(kit(0), CAST, T).map((c) => c.clean)).toEqual(['no-berth', 'no-berth']);
    const e = kit(1);
    e.copies[0].berth = 0;
    expect(markerCare(e, CAST, T).map((c) => c.clean)).toEqual(['ok', 'berths-full']);
    expect(startCleaning(e, e.copies[1].id, T)).toBe('not-racked');
  });
});
