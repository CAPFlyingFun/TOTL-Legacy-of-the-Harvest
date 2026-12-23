// v0.3.130 Trello 03.12: the career's paintball equipment — ownership, copies, upgrades, wear, cleaning, the match.
import { WEAPON_DEFAULTS } from '../src/sim/config';
import { describe, expect, it } from 'vitest';
import { newEconomy } from '../src/career/economy';
import { EQUIPMENT, cleanMsFor, restoredBy } from '../src/career/equipment/equipmentConfig';
import {
  carriedBy, choose, conditionAt, isCleaning, matchLoadout, newEquipment, nextLevelHelps, rack, startCleaning, statsAt,
  stopCleaning, wearForMatch, wholeEquipment, type EquipmentState,
} from '../src/career/equipment/equipment';
import { buyFacility, buyMarker, buyUpgrade, earnAchievement, equipmentOf, facilitiesTotal } from '../src/career/equipment/equipmentShop';
import { afterMatch, personalForMatch } from '../src/career/equipment/equipmentMatch';
import { Match } from '../src/sim/match';
import { WEAPONS } from '../src/sim/config';

const T0 = 1_800_000_000_000;
const MIN = 60_000;
const AURORA = 'sterling-aurora', NATHAN = 'sterling-nathan';

/** an open workshop with Tokens, Shards and Cash, the terminal bought */
function rich(): ReturnType<typeof newEconomy> {
  const econ = newEconomy('c1', T0);
  econ.cash = 100_000; econ.tokens = 100_000; econ.shards = 100_000;
  equipmentOf(econ, T0).workshopOpen = true;
  return econ;
}

describe('v0.3.130 starters', () => {
  it('gives one free Rapid Gun to Aurora and one to Nathan, exactly once', () => {
    const e = wholeEquipment(undefined);
    expect(e.copies.map((c) => [c.type, c.starterOf])).toEqual([['rapidGun', AURORA], ['rapidGun', NATHAN]]);
    expect(e.loadout[AURORA]).toBe(e.copies[0].id);
    expect(e.loadout[NATHAN]).toBe(e.copies[1].id);
    const again = wholeEquipment(JSON.parse(JSON.stringify(e)));
    expect(again.copies).toHaveLength(2);
    expect(again.copies.every((c) => c.condition === 10000)).toBe(true);
  });
  it('an older career (no equipment saved) gets them on load, free, and its workshop is open if it has played the League', () => {
    const econ = newEconomy('old', T0); econ.totals.competitions = 3; const tokens = econ.tokens;
    const e = equipmentOf(econ, T0);
    expect(e.copies).toHaveLength(2);
    expect(e.workshopOpen).toBe(true);
    expect(econ.tokens).toBe(tokens);
    const fresh = equipmentOf(newEconomy('new', T0), T0);
    expect(fresh.workshopOpen).toBe(false);
  });
  it('the Rapid Gun cannot be bought again (two copies already)', () => {
    const econ = rich(); buyFacility(econ, 'terminal', T0);
    expect(buyMarker(econ, 'rapidGun', T0).result).toBe('unavailable');
  });
});

describe('v0.3.130 buying', () => {
  it('nothing is for sale before the workshop is open; markers and upgrades need the terminal', () => {
    const econ = newEconomy('c', T0); econ.cash = 9999;
    expect(buyFacility(econ, 'terminal', T0)).toBe('closed');
    const r = rich();
    expect(buyUpgrade(r, 'rapidGun', T0)).toBe('no-terminal');
    expect(buyFacility(r, 'terminal', T0)).toBe('ok');
    expect(r.cash).toBe(100_000 - 500);
    expect(buyFacility(r, 'terminal', T0)).toBe('unavailable');
  });
  it('berths 1–8 cost 250…3000 in order; 9 and 10 have no price yet', () => {
    const econ = rich(); const paid: number[] = [];
    for (let i = 0; i < 8; i++) { const before = econ.cash; expect(buyFacility(econ, 'berth', T0)).toBe('ok'); paid.push(before - econ.cash); }
    expect(paid).toEqual([250, 400, 600, 900, 1300, 1800, 2400, 3000]);
    expect(buyFacility(econ, 'berth', T0)).toBe('unavailable');
    expect(paid.reduce((a, b) => a + b, 0)).toBe(10650);
    expect(facilitiesTotal()).toBe(17250);
  });
  it('stations one by one; the course only once all three are bought', () => {
    const econ = rich();
    expect(buyFacility(econ, 'course', T0)).toBe('unavailable');
    for (const s of ['precision', 'coverage', 'timedRun'] as const) expect(buyFacility(econ, s, T0)).toBe('ok');
    expect(100_000 - econ.cash).toBe(800 + 1200 + 1600);
    expect(buyFacility(econ, 'course', T0)).toBe('ok');
    expect(100_000 - econ.cash).toBe(6100);
  });
  it('not enough money changes nothing', () => {
    const econ = rich(); econ.cash = 100;
    const before = JSON.stringify(equipmentOf(econ));
    expect(buyFacility(econ, 'terminal', T0)).toBe('funds');
    expect(JSON.stringify(equipmentOf(econ))).toBe(before);
    expect(econ.cash).toBe(100);
  });
  it('the four other markers stay locked until they are switched on after the balance tests', () => {
    const econ = rich(); buyFacility(econ, 'terminal', T0);
    for (const t of ['rifle', 'scatterGun', 'miniGun', 'paintLauncher'] as const) expect(buyMarker(econ, t, T0).result).toBe('unavailable');
  });
  it('first copy / second copy Token prices (25 %), at most two (with the type switched on)', () => {
    const prices = EQUIPMENT.markers;
    expect([prices.rifle, prices.scatterGun, prices.miniGun, prices.paintLauncher].map((p) => [p.first, p.second])).toEqual([[800, 200], [1200, 300], [2000, 500], [3000, 750]]);
    for (const p of [prices.rifle, prices.scatterGun, prices.miniGun, prices.paintLauncher]) expect(p.second).toBe(p.first * 0.25);
    const m = EQUIPMENT.markers as unknown as Record<string, { active: boolean }>;
    m.rifle.active = true;
    try {
      const econ = rich(); buyFacility(econ, 'terminal', T0);
      expect(buyMarker(econ, 'rifle', T0).result).toBe('ok');
      expect(buyMarker(econ, 'rifle', T0).result).toBe('ok');
      expect(buyMarker(econ, 'rifle', T0).result).toBe('unavailable');
      expect(100_000 - econ.tokens).toBe(1000);
    } finally { m.rifle.active = false; }
  });
});

describe('v0.3.130 upgrades', () => {
  const base = (t: keyof typeof WEAPONS) => ({ magazine: WEAPONS[t].magazine, reloadTime: WEAPONS[t].reloadTime });
  it('+10 % of the base magazine a level, rounded up with whole numbers', () => {
    // (v0.3.132 the five markers' own Level 1 magazines)
    const mags = (t: string) => [1, 2, 3, 4, 5].map((l) => statsAt(t as never, l, { magazine: WEAPON_DEFAULTS[t].magazine, reloadTime: WEAPON_DEFAULTS[t].reloadTime }).magazine);
    expect(mags('rapidGun')).toEqual([200, 220, 240, 260, 280]);
    expect(mags('rifle')).toEqual([30, 33, 36, 39, 42]);
    expect(mags('scatterGun')).toEqual([10, 11, 12, 13, 14]);
    expect(mags('miniGun')).toEqual([125, 138, 150, 163, 175]);
  });
  it('every level sold changes something; the Paint Launcher gets one more shell a level (Option 1)', () => {
    for (const t of ['rapidGun', 'rifle', 'scatterGun', 'miniGun', 'paintLauncher'] as const)
      for (let l = 1; l < 5; l++) expect(nextLevelHelps(t, l, base(t)), `${t} ${l}`).toBe(true);
    expect([1, 2, 3, 4, 5].map((l) => statsAt('paintLauncher', l, base('paintLauncher')).magazine)).toEqual([2, 3, 4, 5, 6]);   // (v0.3.132 from 2 rounds)
    expect(statsAt('paintLauncher', 5, base('paintLauncher')).reloadTime).toBe(WEAPONS.paintLauncher.reloadTime);
  });
  it('costs 200 / 350 / 550 / 800 Shards, shared by the type, and stops at level 5', () => {
    const econ = rich(); buyFacility(econ, 'terminal', T0);
    for (let i = 0; i < 4; i++) expect(buyUpgrade(econ, 'rapidGun', T0)).toBe('ok');
    expect(100_000 - econ.shards).toBe(1900);
    expect(buyUpgrade(econ, 'rapidGun', T0)).toBe('unavailable');
    expect(equipmentOf(econ).levels.rapidGun).toBe(5);
  });
});

describe('v0.3.130 wear and cleaning', () => {
  const open = (): EquipmentState => { const e = wholeEquipment(undefined); e.workshopOpen = true; e.facilities.berths = 8; return e; };
  it('2.75 points per completed match used in, once per match, never below 50 %', () => {
    const e = open(), id = e.copies[0].id;
    expect(wearForMatch(e, 'm1', [id], T0)).toEqual([id]);
    expect(e.copies[0].condition).toBe(9725);
    expect(wearForMatch(e, 'm1', [id], T0)).toEqual([]);   // the same match again
    expect(e.copies[0].condition).toBe(9725);
    for (let i = 2; i <= 30; i++) wearForMatch(e, `m${i}`, [id], T0);
    expect(e.copies[0].condition).toBe(5000);
    expect(e.copies[1].condition).toBe(10000);   // not used: not worn
  });
  it('no wear before the workshop is open', () => {
    const e = wholeEquipment(undefined);
    expect(wearForMatch(e, 'm1', [e.copies[0].id], T0)).toEqual([]);
    expect(e.copies[0].condition).toBe(10000);
  });
  it('the first completed match opens the workshop and wears nothing; an early end does neither; a repeated end nothing twice', () => {
    const e = wholeEquipment(undefined), copies = { 'orange-1': e.copies[0].id };
    const shots = { handheldShots: { 'orange-1': 40 } };
    expect(afterMatch(e, 'quit', shots, copies, false, T0)).toEqual({ worn: [], opened: false });
    expect(afterMatch(e, 'first', shots, copies, true, T0)).toEqual({ worn: [], opened: true });
    expect(afterMatch(e, 'first', shots, copies, true, T0)).toEqual({ worn: [], opened: false });
    expect(e.copies[0].condition).toBe(10000);
    expect(afterMatch(e, 'second', shots, copies, true, T0).worn).toEqual([e.copies[0].id]);
    expect(afterMatch(e, 'third', { handheldShots: { 'orange-1': 0 } }, copies, true, T0).worn).toEqual([]);   // never fired: not used
  });
  it('one minute of cleaning per match: 97.25 → 100 in 60 s; ten matches 72.5 → 100 in 10 min', () => {
    expect(cleanMsFor(275)).toBe(MIN);
    expect(cleanMsFor(2750)).toBe(10 * MIN);
    expect(restoredBy(MIN)).toBe(275);
    const e = open(), c = e.copies[0];
    rack(e, c.id, 0, T0);
    for (let i = 1; i <= 10; i++) wearForMatch(e, `m${i}`, [c.id], T0);
    expect(c.condition).toBe(7250);
    expect(startCleaning(e, c.id, T0)).toBe('ok');
    expect(conditionAt(c, T0 + 5 * MIN)).toBe(8625);
    expect(isCleaning(c, T0 + 10 * MIN - 1000)).toBe(true);
    expect(conditionAt(c, T0 + 10 * MIN)).toBe(10000);
    expect(isCleaning(c, T0 + 10 * MIN)).toBe(false);
  });
  it('stopping keeps what was restored, to the second; resuming goes on from there', () => {
    const e = open(), c = e.copies[0];
    rack(e, c.id, 0, T0);
    wearForMatch(e, 'm1', [c.id], T0); wearForMatch(e, 'm2', [c.id], T0);   // 94.5 %
    startCleaning(e, c.id, T0);
    stopCleaning(e, c.id, T0 + 30_999);   // 30 whole seconds
    expect(c.condition).toBe(9450 + 137);
    expect(startCleaning(e, c.id, T0 + MIN)).toBe('ok');
    expect(conditionAt(c, T0 + MIN + cleanMsFor(10000 - c.condition))).toBe(10000);
  });
  it('cleaning needs a bought berth; several berths clean in parallel; offline counts', () => {
    const e = wholeEquipment(undefined); e.workshopOpen = true;
    const [a, b] = e.copies;
    wearForMatch(e, 'm1', [a.id, b.id], T0);
    expect(startCleaning(e, a.id, T0)).toBe('not-racked');
    e.facilities.berths = 2;
    rack(e, a.id, 0, T0); rack(e, b.id, 1, T0);
    expect(rack(e, a.id, 1, T0)).toBe(false);   // one marker a berth
    startCleaning(e, a.id, T0); startCleaning(e, b.id, T0);
    const later = T0 + 8 * 3600_000;   // the app closed for hours: the same wall clock
    expect([conditionAt(a, later), conditionAt(b, later)]).toEqual([10000, 10000]);
  });
});

describe('v0.3.130 loadouts', () => {
  it('a copy is in one pair of hands only; a cleaning copy is swapped for another, never blocking the League', () => {
    const e = wholeEquipment(undefined); e.workshopOpen = true; e.facilities.berths = 2;
    const [a, n] = e.copies;
    expect(choose(e, NATHAN, a.id, T0)).toBe('taken');
    wearForMatch(e, 'm1', [a.id], T0);
    rack(e, a.id, 0, T0); startCleaning(e, a.id, T0);
    expect(choose(e, AURORA, a.id, T0)).toBe('cleaning');
    // Aurora's own is cleaning and Nathan's is his: nothing free for her -> stop cleaning is offered (here: we stop it)
    const l = matchLoadout(e, [AURORA, NATHAN], T0 + 1000);
    expect(l[NATHAN]?.id).toBe(n.id);
    expect(l[AURORA]).toBeUndefined();
    stopCleaning(e, a.id, T0 + 1000);
    expect(matchLoadout(e, [AURORA, NATHAN], T0 + 1000)[AURORA]?.id).toBe(a.id);
    expect(carriedBy(e, AURORA, T0)).toBeTruthy();
  });
  it('the match gets each Sterling\'s type, upgraded magazine and condition; the Grays nothing', () => {
    const e = wholeEquipment(undefined); e.workshopOpen = true; e.levels.rapidGun = 3;
    wearForMatch(e, 'm1', [e.copies[0].id], T0);
    const cast = { 'orange-1': AURORA, 'orange-2': NATHAN, 'lettuce-1': 'gray-sue', 'lettuce-2': 'gray-jerry' };
    const { personal, copies } = personalForMatch(e, cast, T0);
    expect(Object.keys(personal).sort()).toEqual(['orange-1', 'orange-2']);
    expect(personal['orange-1']).toMatchObject({ handheld: 'rapidGun', magazine: 120, conditionBp: 9725 });
    expect(personal['orange-2'].conditionBp).toBe(10000);
    expect(copies['orange-1']).toBe(e.copies[0].id);
  });
});

describe('v0.3.130 the worn marker in a match: whole paint units, the fraction carried', () => {
  const fire = (conditionBp: number, shots: number, atkLevel = 1) => {
    const m = new Match({ bot: false, seed: 1, personal: { 'orange-1': { handheld: 'rapidGun', conditionBp } }, loadouts: { 1: { paintAtkLevel: atkLevel, tileHpLevel: 1, handheld: 'rapidGun', baseIncome: 0 } } as never });
    const c = m.commanders[0], powers: number[] = [];
    for (let i = 0; i < shots; i++) { m.spawnShot(c.team, c.entity.x, c.entity.y, 0, -1, c.weapon.stats, 0, 0, 0); powers.push(m.projectiles[m.projectiles.length - 1].power); }
    return { powers, m };
  };
  it('100 % is exactly the old behaviour', () => {
    expect(fire(10000, 50).powers.every((p) => p === 1)).toBe(true);
  });
  it('97.25 %: proportional on average, every shot whole, the first shots at full power', () => {
    const { powers } = fire(9725, 4000);
    expect(powers.every((p) => p === 0 || p === 1)).toBe(true);
    expect(powers.slice(0, 10).every((p) => p === 1)).toBe(true);
    const sum = powers.reduce((a, b) => a + b, 0);
    expect(Math.abs(sum - 4000 * 0.9725)).toBeLessThanOrEqual(1);
  });
  it('50 %: half the paint; with Global Paint ATK 3 a worn shot is 2 or 3, never a fraction', () => {
    const half = fire(5000, 1000).powers.reduce((a, b) => a + b, 0);
    expect(half).toBe(500);
    const { powers } = fire(9725, 1000, 3);
    expect(powers.every((p) => p === 2 || p === 3)).toBe(true);
    expect(Math.abs(powers.reduce((a, b) => a + b, 0) - 3000 * 0.9725)).toBeLessThanOrEqual(1);
  });
  it('counts the shots fired with her own handheld (for wear); its magazine is her upgraded one', () => {
    const m = new Match({ bot: false, seed: 1, personal: { 'orange-1': { handheld: 'rapidGun', magazine: 140 } } });
    const c = m.commanders[0];
    expect(c.weapon.magazine).toBe(140);
    expect(m.defs.rapidGun.magazine).toBe(100);   // the team's table untouched
    m.spawnShot(c.team, c.entity.x, c.entity.y, 0, -1, c.weapon.stats, 0, 0, 0);
    expect(c.handheldShots).toBe(1);
  });
});

describe('v0.3.130 training achievements', () => {
  it('Bronze / Silver / Gold 150 / 300 / 500 a station, 250 / 500 / 750 the course; a higher tier pays the lower ones once', () => {
    const econ = rich(); const s0 = econ.shards;
    expect(earnAchievement(econ, 'precision', 3, T0)).toBe(950);
    expect(earnAchievement(econ, 'precision', 3, T0)).toBe(0);
    expect(earnAchievement(econ, 'precision', 1, T0)).toBe(0);
    expect(earnAchievement(econ, 'coverage', 1, T0)).toBe(150);
    expect(earnAchievement(econ, 'coverage', 2, T0)).toBe(300);
    expect(earnAchievement(econ, 'course', 3, T0)).toBe(1500);
    expect(econ.shards - s0).toBe(950 + 450 + 1500);
    const total = 3 * EQUIPMENT.achievements.station.reduce((a, b) => a + b, 0) + EQUIPMENT.achievements.course.reduce((a, b) => a + b, 0);
    expect(total).toBe(4350);
  });
  it('the equipment survives a save and load of the economy', () => {
    const econ = rich(); buyFacility(econ, 'terminal', T0);
    const back = JSON.parse(JSON.stringify(econ));
    expect(equipmentOf(back, T0).facilities.terminal).toBe(true);
    expect(newEquipment().copies).toEqual([]);
  });
});

import { coveragePar, keepRecord, precisionDistances, rangeM, tierOf, recordsOf } from '../src/career/equipment/training';
describe('v0.3.130 Mini Paint training (first proposal)', () => {
  it('precision targets sit within each marker\'s own range (30–90 %), so the Scatter Gun reaches them too', () => {
    for (const t of ['rapidGun', 'rifle', 'scatterGun', 'miniGun', 'paintLauncher'] as const) {
      const d = precisionDistances(t);
      expect(d).toHaveLength(10);
      expect(Math.max(...d)).toBeLessThanOrEqual(rangeM(t) * 0.9 + 0.01);
      expect(Math.min(...d)).toBeGreaterThan(0);
    }
    expect(rangeM('rapidGun')).toBeCloseTo(7.67, 1);
    expect(rangeM('rifle')).toBeCloseTo(30.68, 1);   // (v0.3.132 80 tiles)
  });
  it('coverage par fits the marker: 36 for a one-tile shot, 1 for the Launcher\'s 8 x 8 burst, fewer with Paint ATK', () => {
    expect(coveragePar('rapidGun')).toBe(36);   // (the 1-ATK test gun: tests/setup.ts)
    expect(coveragePar('paintLauncher')).toBe(1);
    expect(coveragePar('scatterGun')).toBe(30);   // (12 pellets of 0.1)
    expect(coveragePar('rapidGun', 3)).toBe(12);
  });
  it('tiers and personal bests', () => {
    const base = { marker: 'rapidGun' as const, level: 1, condition: 10000 };
    expect(tierOf({ ...base, course: 'precision', hits: 7, seconds: 30 })).toBe(1);
    expect(tierOf({ ...base, course: 'precision', hits: 10, seconds: 30 })).toBe(3);
    expect(tierOf({ ...base, course: 'coverage', shots: 40, seconds: 30 })).toBe(2);
    expect(tierOf({ ...base, course: 'coverage', seconds: 30 })).toBe(0);
    expect(tierOf({ ...base, course: 'timedRun', seconds: 40, missed: 2 })).toBe(2);
    const e = wholeEquipment(undefined);
    expect(keepRecord(e, { ...base, course: 'precision', hits: 8, seconds: 40 })).toBe(true);
    expect(keepRecord(e, { ...base, course: 'precision', hits: 8, seconds: 45 })).toBe(false);
    expect(keepRecord(e, { ...base, course: 'precision', hits: 8, seconds: 35 })).toBe(true);
    expect(Object.keys(recordsOf(wholeEquipment(JSON.parse(JSON.stringify(e)))))).toEqual(['precision|rapidGun']);
  });
});

import { Practice } from '../src/career/equipment/practice';
// (v0.3.133 these test the older rules, buying freely: the chapters' limits are tested on their own, chapters133.test.ts)
import { CHAPTER_GATES } from '../src/career/chapterGate';
CHAPTER_GATES.on = false;
describe('v0.3.130 a practice attempt (the arena\'s own paint rules)', () => {
  const mk = (type: 'rapidGun' | 'paintLauncher', conditionBp = 10000) => ({ type, magazine: WEAPONS[type].magazine, level: 1, conditionBp, paintAtkLevel: 1 });
  it('precision: 10 targets, 30 shots, aimed shots paint them', () => {
    const p = new Practice('precision', mk('rapidGun')); p.start();
    for (const t of p.targets) { p.step(1); p.fire(0, 0, t.x, t.z); }
    expect(p.hits).toBe(10);
    expect(p.finished).toBe(true);
    expect(p.result()).toMatchObject({ course: 'precision', hits: 10 });
  });
  it('precision: the fire interval and the 30-shot limit hold', () => {
    const p = new Practice('precision', mk('rapidGun')); p.start();
    expect(p.fire(0, 0, 1, 0)).toBeTruthy();
    expect(p.fire(0, 0, 1, 0)).toBeNull();   // too soon
    for (let i = 0; i < 40; i++) { p.step(1); p.fire(0, 0, 1, 0); }
    expect(p.shots).toBe(30);
    expect(p.finished).toBe(true);
    expect(p.hits).toBe(0);
  });
  it('coverage: the Rapid Gun paints one tile a shot along a row; the pad is done at par', () => {
    const p = new Practice('coverage', mk('rapidGun')); p.start();
    const T = 14 / 36.5;
    for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) {
      // from the pad's west edge, along its row, at the tile's centre: each shot paints the next fresh tile
      p.step(1); p.fire(-3 * T - 2, (r - 2.5) * T, 1, 0);
    }
    expect(p.padLeft).toBe(0);
    expect(p.shots).toBe(36);
    expect(p.result().shots).toBe(p.par);
  });
  it('coverage: the Paint Launcher\'s splash covers the pad in a handful of shots', () => {
    const p = new Practice('coverage', mk('paintLauncher')); p.start();
    const T = 14 / 36.5;
    for (const [x, z] of [[-1, -1], [2, -1], [-1, 2], [2, 2]] as const) { p.step(5); if (!p.ammo) { p.startRefill(); p.step(5); } p.fire((x - 0.5) * T, z * T - 3, 0, 1); }
    expect(p.padLeft).toBeLessThan(36);
  });
  it('an empty magazine refills at the stand in the table routine time', () => {
    const p = new Practice('precision', mk('paintLauncher')); p.start();   // (v0.3.132 one burst covers the whole pad: the range)
    for (let i = 0; i < 4; i++) { p.step(13); p.fire(0, 0, 1, 0); }   // (two rounds, 12 s apart)
    expect(p.ammo).toBe(0);
    expect(p.canFire()).toBe(false);
    p.startRefill(); p.step(1);
    expect(p.canFire()).toBe(false);
    p.step(4);
    expect(p.ammo).toBe(2);
  });
  it('timed run: gates in order, missed targets counted', () => {
    const p = new Practice('timedRun', mk('rapidGun'), { gates: [{ x: 0, z: -5 }, { x: 0, z: -10 }], targets: [{ x: 2, z: -5 }, { x: -2, z: -8 }] });
    p.start(); p.step(3); p.moveTo(0, -10); expect(p.gatesPassed).toBe(0);
    p.moveTo(0, -5); p.fire(0, -5, 2, 0); p.step(4); p.moveTo(0.5, -10);
    expect(p.finished).toBe(true);
    expect(p.result()).toMatchObject({ missed: 1, seconds: 7 });
  });
  it('a worn marker paints in proportion, whole units only', () => {
    const p = new Practice('precision', mk('rapidGun', 5000)); p.start();
    let painted = 0;
    for (let i = 0; i < 10; i++) { p.step(1); const r = p.fire(0, 0, p.targets[i].x, p.targets[i].z); if (r && r.target >= 0) painted++; }
    expect(painted).toBe(5);
  });
});
