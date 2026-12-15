// v0.3.119 C1.2 Farm Gameplay: the pure helpers behind the beds, the bots and the strategy grid.
import { describe, it, expect } from 'vitest';
import { newEconomy, plant, harvest, buyPlanter, type EconomyState } from '../src/career/economy';
import { ECONOMY, cropIn } from '../src/career/economyConfig';
import { stageOf, bedPlaces, nearestBed, money, growTime, timeLeft, cropMoney, plantSlots, STAGE_FROM, SOIL_TOP, growStep, GROW_STEPS } from '../src/homestead/career/farmBeds';
import { crewSlot } from '../src/homestead/career/farmBot';
import { placeArea, dockSpot, canPlace } from '../src/homestead/career/planterLayout';
import { activeSections, sectionState, sectionInfo, teamLabel, sectionKey, LOCKED_ZONES } from '../src/homestead/career/farmGrid';
import { FARM, zoneOf } from '../src/homestead/world/farm/farmLayout';
import { PLOT, at } from '../src/homestead/world/homestead/homesteadLayout';

const T0 = Date.UTC(2026, 11, 15, 12);
/** (v0.3.124) the three starter beds' places as Medium planters, given free (cash put back): planter-1/2/3 */
function starter(s: EconomyState = newEconomy('c', T0)): EconomyState {
  const cash = s.cash, ledger = s.ledger.length, spent = s.totals.spent;
  for (const [x0, z0, x1, z1] of PLOT.beds) { const c = at((x0 + x1) / 2, (z0 + z1) / 2); s.cash += 125; buyPlanter(s, 'medium', c.x, c.z, 0, s.simAt); }
  s.cash = cash; s.ledger.length = ledger; s.totals.spent = spent;
  return s;
}

describe('farm beds: stages', () => {
  it('empty, then seedlings, young, full and ready from the economy growth', () => {
    const s = starter();
    s.tutorialGrowUsed = true;   // (the crop's own time: lettuce 8 min in a Medium planter)
    const bed = s.planters[0];
    expect(stageOf(bed, T0)).toBe('empty');
    plant(s, 'planter-1', 'lettuce', T0);
    const span = bed.readyAt - bed.plantedAt;
    expect(span).toBe(cropIn('lettuce', 'medium').growSeconds * 1000);
    expect(stageOf(bed, T0)).toBe('seedling');
    expect(stageOf(bed, T0 + span * (STAGE_FROM.young - 0.01))).toBe('seedling');
    expect(stageOf(bed, T0 + span * STAGE_FROM.young)).toBe('young');
    expect(stageOf(bed, T0 + span * STAGE_FROM.full)).toBe('full');
    expect(stageOf(bed, T0 + span - 1)).toBe('full');
    expect(stageOf(bed, T0 + span)).toBe('ready');
    harvest(s, 'planter-1', T0 + span);
    expect(stageOf(bed, T0 + span)).toBe('empty');
  });

  it('the tutorial planting goes through every stage in its short time', () => {
    const s = starter();
    plant(s, 'planter-2', 'tomatoes', T0);
    const ms = ECONOMY.tutorial.firstGrowSeconds * 1000;
    expect(stageOf(s.planters[1], T0 + ms * 0.5)).toBe('young');
    expect(stageOf(s.planters[1], T0 + ms)).toBe('ready');
  });

  it('v0.3.120 grows gradually: a step every 1/GROW_STEPS of its saved growth, ready last, empty after harvest', () => {
    const s = starter();
    s.tutorialGrowUsed = true;
    const bed = s.planters[0];
    expect(growStep(bed, T0)).toBe(-1);
    plant(s, 'planter-1', 'carrots', T0);
    const span = bed.readyAt - bed.plantedAt;
    let last = -1;
    for (let k = 0; k < GROW_STEPS; k++) {
      const step = growStep(bed, T0 + span * ((k + 0.5) / GROW_STEPS));
      expect(step).toBe(k);
      expect(step).toBeGreaterThan(last);
      last = step;
    }
    expect(growStep(bed, T0 + span)).toBe(GROW_STEPS);
    // (offline: the saved times alone say how far on it is, hours later too)
    expect(growStep(bed, T0 + span * 5)).toBe(GROW_STEPS);
    harvest(s, 'planter-1', T0 + span);
    expect(growStep(bed, T0 + span)).toBe(-1);
  });
});

describe('v0.3.124 farm planters in the world', () => {
  it('a planter stands where it was placed, its size\'s length and width, named Planter N', () => {
    const p = bedPlaces(starter());
    expect(p.map((b) => b.id)).toEqual(['planter-1', 'planter-2', 'planter-3']);
    PLOT.beds.forEach(([x0, z0, x1, z1], i) => {
      const c = at((x0 + x1) / 2, (z0 + z1) / 2);
      expect(p[i].x).toBeCloseTo(c.x);
      expect(p[i].z).toBeCloseTo(c.z);
      expect(p[i].w).toBeCloseTo(x1 - x0);
      expect(p[i].d).toBeCloseTo(z1 - z0);
    });
    expect(p.map((b) => b.name)).toEqual(['Planter 1', 'Planter 2', 'Planter 3']);
    expect(SOIL_TOP).toBeCloseTo(0.39);
  });

  it('the card opens by the nearest planter within 1.3 m of its frame (a long Large one too)', () => {
    const s = starter();
    const p = bedPlaces(s);
    expect(nearestBed(p, { x: p[0].x, z: p[0].z - 0.6 - 1.2 })?.id).toBe('planter-1');
    expect(nearestBed(p, { x: p[2].x + 2 + 1.2, z: p[2].z })?.id).toBe('planter-3');
    expect(nearestBed(p, { x: 0, z: 0 })).toBeNull();
    // (walking down the path to the gate opens no card)
    for (let z = 8; z < 20; z += 0.5) expect(nearestBed(p, { x: 0, z })).toBeNull();
  });

  it('plants stand in the soil of every size', () => {
    for (const size of ['small', 'medium', 'large'] as const) {
      const { w, d } = ECONOMY.planters[size];
      for (const crop of ['lettuce', 'carrots', 'tomatoes'] as const) {
        const slots = plantSlots(crop, w, d);
        expect(slots.length).toBeGreaterThan(0);
        for (const q of slots) { expect(Math.abs(q.x)).toBeLessThan(w / 2 - 0.2); expect(Math.abs(q.z)).toBeLessThan(d / 2 - 0.1); }
      }
      expect(plantSlots('tomatoes', w, d).length).toBeLessThan(plantSlots('lettuce', w, d).length);
    }
    expect(plantSlots('lettuce', 6, 1.5).length).toBeGreaterThan(plantSlots('lettuce', 2, 1.2).length);
  });
});

describe('farm beds: what the card shows', () => {
  it('money, times and each crop\'s profit from ECONOMY', () => {
    expect(money(1240)).toBe('$1,240');
    expect(money(2.5)).toBe('$2.50');
    expect(money(20)).toBe('$20');
    expect(growTime(45)).toBe('45 s');
    expect(growTime(600)).toBe('10 min');
    expect(growTime(3600)).toBe('1 h');
    expect(timeLeft(52.2)).toBe('53s');
    expect(timeLeft(247)).toBe('4m 07s');
    expect(timeLeft(3720)).toBe('1h 02m');
    expect(cropMoney('lettuce')).toEqual({ sale: 60, profit: 40 });
    expect(cropMoney('carrots')).toEqual({ sale: 100, profit: 70 });
    expect(cropMoney('tomatoes')).toEqual({ sale: 180, profit: 130 });
    // (v0.3.124 by planter size: Small half, Large 1.875× seeds and 38 / 75 / 56 items)
    expect(cropMoney('lettuce', 'small')).toEqual({ sale: 30, profit: 20 });
    expect(cropMoney('lettuce', 'large')).toEqual({ sale: 114, profit: 76.5 });
    expect(cropMoney('tomatoes', 'large')).toEqual({ sale: 336, profit: 242.25 });
  });
});

describe('v0.3.124 farm bots: where they are', () => {
  it('a crew shares a planter\'s length, each at its own place', () => {
    expect(crewSlot(0, 1, 4)).toBe(0);
    expect([crewSlot(0, 2, 4), crewSlot(1, 2, 4)]).toEqual([-1, 1]);
    expect([0, 1, 2].map((i) => crewSlot(i, 3, 6))).toEqual([-2, 0, 2]);
  });
  it('the docks are in the plot, and no planter may be placed on them', () => {
    const a = placeArea();
    for (let i = 0; i < 8; i++) {
      const d = dockSpot(i);
      expect(d.x).toBeGreaterThan(a.x0); expect(d.x).toBeLessThan(a.x1); expect(d.z).toBeGreaterThan(a.z0); expect(d.z).toBeLessThan(a.z1);
      expect(canPlace('small', d.x, d.z, 0, [])).not.toBe('ok');
    }
  });
});

describe('farm grid: the sections in Chapter 1', () => {
  const active = activeSections([placeArea()]);

  it('the residential plot\'s sections are active; the agricultural land locked; the rest owned', () => {
    expect(active.size).toBeGreaterThan(0);
    for (const k of active) { const [c, r] = k.split(',').map(Number); expect(zoneOf(c, r)).toBe('H'); }
    let locked = 0, owned = 0;
    for (let r = 0; r < FARM.rows; r++) for (let c = 0; c < FARM.columns; c++) {
      const s = sectionState(c, r, active);
      if (active.has(sectionKey(c, r))) expect(s).toBe('active');
      else if (LOCKED_ZONES.includes(zoneOf(c, r))) { expect(s).toBe('locked'); locked++; }
      else { expect(s).toBe('owned'); owned++; }
    }
    expect(locked + owned + active.size).toBe(100);
    expect(locked).toBeGreaterThan(40);
  });

  it('names on each team\'s own map, and a locked section\'s future use', () => {
    expect(teamLabel(0, 0, 'orange')).toBe('A1');
    expect(teamLabel(0, 0, 'lettuce')).toBe('J10');
    const orchard = sectionInfo(0, 0, 'orange', active);
    expect(orchard).toMatchObject({ label: 'A1', name: 'Orange orchard', state: 'locked' });
    expect(orchard.future).toBe('Orange orchard — development in a later chapter');
    const field = sectionInfo(9, 0, 'lettuce', active);
    expect(field.name).toBe('Lettuce field');
    expect(field.future).toBe('Lettuce field — development in a later chapter');
    const [c, r] = [...active][0].split(',').map(Number);
    expect(sectionInfo(c, r, 'orange', active)).toMatchObject({ state: 'active', future: null, name: 'Homestead' });
    expect(sectionInfo(9, 9, 'orange', active)).toMatchObject({ state: 'owned', name: 'Scenic land', future: null });
  });
});

// v0.3.122 farm jobs are walked to: the Homestead's yard is a place the ways reach, through the doors to the outside
import { HomeRoutes } from '../src/homestead/world/home/homeRoutes';
import { homesteadLayout } from '../src/homestead/world/homestead/homesteadLayout';
import { bedWorkSpot } from '../src/homestead/career/farmBeds';
describe('v0.3.122 the yard: a way out to each planter', () => {
  it('reaches every planter\'s work spot from inside the house, never one outside door to another', () => {
    const layout = homesteadLayout(), routes = new HomeRoutes(layout);
    const inside = layout.spawns[Object.keys(layout.spawns)[0]];
    for (const p of bedPlaces(starter())) {
      const r = routes.route(inside, bedWorkSpot(p).spot);
      expect(r).not.toBeNull();
      expect(r!.length).toBeLessThan(40);
    }
    // (two rooms inside: still the same way as without a yard)
    const plain = new HomeRoutes({ ...layout, yard: undefined });
    const a = layout.rooms[0].rect, b = layout.rooms[layout.rooms.length - 1].rect;
    const pa = { x: (a.x0 + a.x1) / 2, z: (a.z0 + a.z1) / 2 }, pb = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 };
    expect(routes.distance(pa, pb)).toBeCloseTo(plain.distance(pa, pb)!, 5);
  });
});
