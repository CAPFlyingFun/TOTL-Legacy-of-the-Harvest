// v0.3.100 GDM's vitals-linked needs in TOTL (src/sim/bodyNeeds.ts): the winded bend's weight, eating and drinking,
// the bathroom (relieve, mustGoNow forcing it), threat raising her heart, the AI's needs at its reload table, the game
// clock, the table's supplies refilling what she carries.
import { describe, it, expect } from 'vitest';
import { Match } from '../src/sim/match';
import { Pace, PACE_TUNING } from '../src/input/pace';
import { HeroineVitals } from '../src/vitals/heroineVitals';
import { CONFIG } from '../src/sim/config';
import { snapshot, restore } from '../src/sim/snapshot';
import { MATCH_CLOCK_SPEED } from '../src/sim/match';
import { CARRY_KEY, GATE, bringMatchVitals, gateFor, keepMatchVitals, loadVitals, saveVitals, type KeepStore } from '../src/ui/vitalsCarry';
import { trainingName } from '../src/ui/vitalsHud';
import { CARRIED_START, INTAKE, NPC_PREFERENCES, THREAT, WINDED_IN, startVisit, supplyItems, takeSupply, threatOf, useCarried, windedWeightOf } from '../src/sim/bodyNeeds';
import { needsFromReading } from '../src/vitals/food/mindBridge';
import { FOOD_ITEMS } from '../src/vitals/food/food';

const step = (m: Match, seconds: number) => { for (let t = 0; t < seconds; t += 1 / 30) m.update(1 / 30); };
/** everyone kept still and out of the fight (the player manual, standing; the others manual too) */
const still = (m: Match) => { for (const c of m.commanders) { c.control = 'manual'; c.moveX = 0; c.moveY = 0; } m.moveX = 0; m.moveY = 0; };

describe("GDM's needs (v0.3.100)", () => {
  it('winded weight: 0 fresh, eased in over WINDED_IN (0.6 s), 1 bent over, eased out over the rise', () => {
    const p = new Pace();
    expect(windedWeightOf(p)).toBe(0);
    p.holdLeft = 3; p.windedFor = WINDED_IN / 2; p.riseLeft = -1;
    expect(windedWeightOf(p)).toBeCloseTo(0.5, 6);
    p.windedFor = 4;
    expect(windedWeightOf(p)).toBe(1);
    p.riseLeft = PACE_TUNING.windedRiseSeconds / 4;
    expect(windedWeightOf(p)).toBeCloseTo(0.25, 6);
    p.holdLeft = 0;
    expect(windedWeightOf(p)).toBe(0);
  });

  it('in a match, the commander carries the bend weight from its pace (all modes)', () => {
    const m = new Match({ bot: false, seed: 4 });
    still(m);
    const pl = m.player;
    pl.pace.holdLeft = 5; pl.pace.windedFor = 5; pl.pace.riseLeft = -1; pl.pace.winded = true;
    step(m, 1 / 30);
    expect(pl.windedWeight).toBeGreaterThan(0.9);
  });

  it('eating and drinking: a portion goes in over its seconds and raises her food and water', () => {
    const m = new Match({ bot: false, seed: 2 });
    still(m);
    const pl = m.player, v = pl.vitals;
    v.setFoodBar(0.25); v.setWaterBar(0.25);
    const food0 = v.reading.food, water0 = v.reading.water, stomach0 = v.reading.stomachMl;
    expect(useCarried(pl, 'snack')).toBe(true);
    expect(useCarried(pl, 'canteen')).toBe(true);
    expect(pl.eating.seconds).toBeCloseTo(INTAKE.snack.seconds + INTAKE.canteen.seconds, 6);
    step(m, 12);
    expect(pl.eating.seconds).toBe(0);
    expect(v.reading.food).toBeGreaterThan(food0);
    expect(v.reading.water).toBeGreaterThan(water0 + 0.1);
    expect(v.reading.stomachMl).toBeGreaterThan(stomach0 + 500);
    // (one of each carried: used up, then nothing until a table)
    expect(useCarried(pl, 'snack')).toBe(false);
    expect(pl.carried.snack).toBe(0);
  });

  it('the bathroom (the house, later: paused off): she squats where she stands, no shots, and is emptied as it ends', () => {
    const m = new Match({ bot: false, seed: 6 });
    m.bathroomPaused = false;
    still(m);
    const pl = m.player, v = pl.vitals;
    v.setBladder(400);
    expect(v.reading.bathroom).toBeGreaterThan(0.5);
    startVisit(pl);
    expect(pl.bathroomLeft).toBe(5);   // (GDM BATHROOM_VISIT: 5 s her bladder only)
    const x = pl.entity.x, y = pl.entity.y;
    m.moveX = 1; m.moveY = 0;          // (the stick pushed: she stays)
    step(m, 2);
    expect(Math.hypot(pl.entity.x - x, pl.entity.y - y)).toBeLessThan(1);
    expect(pl.fire(0, -1)).toBe(false);
    m.moveX = 0;
    step(m, 3.5);
    expect(pl.bathroomLeft).toBe(0);
    expect(v.reading.bathroom).toBeLessThan(0.1);
  });

  it("mustGoNow: her vitals' countdown at 0 makes her go, once the reload table's routine has ended", () => {
    const m = new Match({ bot: false, seed: 8 });
    m.bathroomPaused = false;
    still(m);
    const pl = m.player, v = pl.vitals;
    v.setBladder(5000);   // (full: her countdown at 0 -- "at 0:00 she goes wherever she is")
    expect(v.reading.bathroomEta).toBe(0);
    let went = -1;
    for (let i = 0; i < 30 * 2 && went < 0; i++) { m.update(1 / 30); if (pl.bathroomLeft > 0) went = i; }
    expect(went).toBeGreaterThanOrEqual(0);
    step(m, 6);
    expect(v.reading.bathroomEta).toBeNull();
    // and while busy at a table, it waits for the routine to end first (GDM: "she goes once nothing is running")
    const m2 = new Match({ bot: false, seed: 8 });
    m2.bathroomPaused = false;
    still(m2);
    const p2 = m2.player, t = m2.tablesFor(p2.team)[0];
    p2.entity.x = t.spot.x; p2.entity.y = t.spot.y; p2.mover.x = t.spot.x; p2.mover.y = t.spot.y;
    p2.weapon.ammo = 0;
    m2.update(1 / 30);
    expect(p2.table.phase).toBe('using');
    p2.mustGoNow = true;
    m2.update(1 / 30);
    expect(p2.bathroomLeft).toBe(0);
    step(m2, 4);
    expect(p2.table.phase).toBe('none');
    expect(p2.bathroomLeft).toBeGreaterThan(0);
  });

  it('threat: an enemy close by, or an enemy shot on her body, frightens her and raises her heart', () => {
    const m = new Match({ bot: true, seed: 9 });
    still(m);
    const pl = m.player, bot = m.bot!;
    // (far apart: no threat)
    expect(threatOf(m, pl)).toBe(0);
    // the enemy right beside her: GDM's hurt-section 0.6 at most
    bot.entity.x = pl.entity.x + CONFIG.grid.tile * 1.5; bot.entity.y = pl.entity.y; bot.mover.x = bot.entity.x; bot.mover.y = bot.entity.y;
    const near = threatOf(m, pl);
    expect(near).toBeGreaterThan(0.3);
    expect(near).toBeLessThanOrEqual(THREAT.near);
    // a hit: a breach, 1
    pl.hitAt = m.elapsed;
    expect(threatOf(m, pl)).toBe(1);
    // her heart, against the same body kept calm
    const calm = new HeroineVitals({ age: 28 });
    const heart0 = pl.vitals.reading.heartRate;
    for (let i = 0; i < 30 * 5; i++) { pl.hitAt = m.elapsed; m.update(1 / 30); calm.step(1 / 30, { speed: 0, firing: false }); }
    expect(pl.vitals.reading.fear).toBeGreaterThan(0.8);
    expect(pl.vitals.reading.heartRate).toBeGreaterThan(calm.reading.heartRate + 10);
    expect(pl.vitals.reading.heartRate).toBeGreaterThan(heart0);
  });

  it("an enemy shot stopped on her body is recorded as a hit (her threat's breach)", () => {
    const m = new Match({ bot: true, seed: 10 });
    still(m);
    const pl = m.player, bot = m.bot!;
    bot.entity.x = pl.entity.x; bot.entity.y = pl.entity.y - CONFIG.grid.tile * 3; bot.mover.x = bot.entity.x; bot.mover.y = bot.entity.y;
    m.spawnShot(bot.team, bot.entity.x, bot.entity.y, 0, 1, bot.weapon.stats, 0, 0, m.commanders.indexOf(bot));
    step(m, 1);
    expect(pl.hitAt).toBeGreaterThan(0);
  });

  it("the AI's needs (GDM NeedsRoutine): bathroom first (paused off), thirsty bots go to their reload table and drink there", () => {
    const m = new Match({ bot: true, seed: 11 });
    m.bathroomPaused = false;
    const bot = m.bot!;
    expect(bot.control).toBe('auto');
    // the bathroom at GDM's 83 %: it goes (mustGoNow, then a squat where it stands)
    bot.vitals.setBladder(520);
    expect(needsFromReading(bot.vitals.reading).bathroom).toBeGreaterThanOrEqual(NPC_PREFERENCES.bathroomHigh);
    let squatted = false;
    for (let i = 0; i < 30 * 3 && !squatted; i++) { m.update(1 / 30); squatted = bot.bathroomLeft > 0; }
    expect(squatted).toBe(true);
    expect(bot.needs.thought).toContain('🚽');
    step(m, 13);
    // thirsty: the reload table is its water (the owner's choice), it walks there and drinks GDM's 250 mL
    bot.vitals.setWaterBar(0.2);
    bot.threat = 0;
    let need = false;
    for (let i = 0; i < 30 && !need; i++) { m.update(1 / 30); need = bot.tableNeed === 'water'; }
    expect(need).toBe(true);
    const water0 = bot.vitals.reading.water;
    let drank = false;
    for (let i = 0; i < 30 * 40 && !drank; i++) { m.update(1 / 30); drank = bot.tableNeed === null && bot.table.phase === 'using'; }
    expect(drank).toBe(true);
    step(m, 3);
    expect(bot.vitals.reading.water).toBeGreaterThan(water0);
  });

  it("the reload table's supplies: her carried items refilled as she uses it; a pick eaten from its stock", () => {
    const m = new Match({ bot: false, seed: 12 });
    still(m);
    const pl = m.player, t = m.tablesFor(pl.team)[0];
    pl.carried = { snack: 0, bottle: 0, canteen: 0 };
    pl.entity.x = t.spot.x; pl.entity.y = t.spot.y; pl.mover.x = t.spot.x; pl.mover.y = t.spot.y;
    pl.weapon.ammo = 0;
    m.update(1 / 30);
    expect(pl.table.phase).toBe('using');
    expect(pl.carried).toEqual(CARRIED_START);
    // GDM's fridge and pantry, every item
    const items = supplyItems(m, t.id);
    expect(items.length).toBe(FOOD_ITEMS.length);
    const sandwich = items.find(i => i.item.id === 'sandwich')!;
    expect(takeSupply(m, pl, t.id, sandwich.item)).toBe(true);
    expect(supplyItems(m, t.id).find(i => i.item.id === 'sandwich')!.count).toBe(sandwich.count - 1);
    expect(pl.eating.food).toBe(400);
    expect(pl.eating.seconds).toBe(INTAKE.smallMeal.seconds);
  });

  it("GDM's game clock runs at x1 in a match and sets everyone's slow clocks; it and the needs come back with a saved match", () => {
    const m = new Match({ bot: true, seed: 13, hour: 7 });   // (v0.3.123: else it starts at the device's time of day)
    still(m);
    step(m, 10);
    expect(m.clock.speed).toBe(MATCH_CLOCK_SPEED);
    expect(MATCH_CLOCK_SPEED).toBe(1);
    expect(m.clock.hour).toBeCloseTo(7 + 10 / 3600, 4);
    for (const c of m.commanders) expect(c.vitals.gameHoursPerSecond).toBeCloseTo(1 / 3600, 9);
    m.player.mustGoNow = true; m.player.carried.snack = 0;
    const back = restore<Match>(snapshot(m));
    expect(back.clock.hour).toBeCloseTo(m.clock.hour, 9);
    expect(back.player.mustGoNow).toBe(true);
    expect(back.player.carried.snack).toBe(0);
  });

  it('IN BATTLE (x1): her bladder rises only a few percent over a whole match, and there is no 🚽, must-go or visit', () => {
    const m = new Match({ bot: true, seed: 14 });
    expect(m.bathroomPaused).toBe(true);
    for (const c of m.commanders) c.vitals.setBladder(250);
    const before = m.commanders.map(c => ({ bath: c.vitals.reading.bathroom, food: c.vitals.reading.stomachMl }));
    let visits = 0, must = 0;
    for (let i = 0; i < 30 * 60 * 10 && m.phase === 'running'; i++) {
      m.update(1 / 30);
      for (const c of m.commanders) { if (c.bathroomLeft > 0) visits++; if (c.mustGoNow) must++; }
    }
    expect(m.phase).toBe('ended');
    m.commanders.forEach((c, k) => {
      const rise = c.vitals.reading.bathroom - before[k].bath;
      expect(rise).toBeGreaterThan(0);
      expect(rise).toBeLessThan(0.06);
      expect(c.vitals.reading.stomachMl).not.toBe(before[k].food);   // (digestion goes on)
    });
    expect(visits).toBe(0);
    expect(must).toBe(0);
  });
});

/** a store on its own (localStorage's two calls) */
const memStore = (): KeepStore & { data: Map<string, string> } => { const data = new Map<string, string>(); return { data, getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); } }; };

describe('vitals carried between matches, and the bathroom before one (v0.3.100)', () => {
  const cast = { 'orange-1': 'sterling-aurora', 'lettuce-1': 'gray-sue' } as Record<string, string>;

  it("each character's vitals are kept as a match ends and given back as the next starts", () => {
    const store = memStore();
    const m1 = new Match({ bot: true, seed: 21, cast });
    m1.player.vitals.setFoodBar(0.2); m1.player.vitals.setBladder(300); m1.player.vitals.setWaterBar(0.4);
    step(m1, 2);
    const name = trainingName(m1.player), food = m1.player.vitals.reading.food, bath = m1.player.vitals.reading.bathroom;
    keepMatchVitals(m1, store);
    expect(store.data.has(CARRY_KEY)).toBe(true);
    expect(Object.keys(JSON.parse(store.data.get(CARRY_KEY)!))).toContain(name);
    const m2 = new Match({ bot: true, seed: 22, cast });
    expect(m2.player.vitals.reading.food).not.toBeCloseTo(food, 3);   // (a fresh one, before)
    bringMatchVitals(m2, store);
    expect(m2.player.vitals.reading.food).toBeCloseTo(food, 6);
    expect(m2.player.vitals.reading.bathroom).toBeCloseTo(bath, 6);
    step(m2, 1);   // (and it carries on in the new match)
    expect(m2.player.vitals.reading.food).toBeLessThanOrEqual(food + 1e-9);
  });

  it('the gate: over 60 % she must go first; Go empties her and lets the match start', () => {
    const store = memStore();
    const m = new Match({ bot: true, seed: 23, cast });
    const name = trainingName(m.player);
    m.player.vitals.setBladder(450);
    expect(m.player.vitals.reading.bathroom).toBeGreaterThan(GATE);
    saveVitals(name, m.player.vitals, store);
    const gate = gateFor(name, store)!;
    expect(gate).not.toBeNull();
    expect(gate.fill).toBeGreaterThan(GATE);
    gate.go();
    expect(gateFor(name, store)).toBeNull();
    expect(loadVitals(name, store)!.reading.bathroom).toBeLessThan(0.1);
    // (under it: no gate)
    m.player.vitals.setBladder(150); saveVitals(name, m.player.vitals, store);
    expect(gateFor(name, store)).toBeNull();
  });

  it('bots over 60 % go by themselves before the match; the player is left to the gate', () => {
    const store = memStore();
    const m1 = new Match({ bot: true, seed: 24, cast });
    for (const c of m1.commanders) c.vitals.setBladder(450);
    keepMatchVitals(m1, store);
    const m2 = new Match({ bot: true, seed: 25, cast });
    bringMatchVitals(m2, store);
    expect(m2.bot!.vitals.reading.bathroom).toBeLessThan(0.1);
    expect(m2.player.vitals.reading.bathroom).toBeGreaterThan(GATE);
  });
});
