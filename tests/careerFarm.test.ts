// v0.3.119 C1.2 Farm Gameplay: the pure helpers behind the beds, the bots and the strategy grid.
import { describe, it, expect } from 'vitest';
import { newEconomy, plant, harvest } from '../src/career/economy';
import { ECONOMY } from '../src/career/economyConfig';
import { stageOf, bedPlaces, nearestBed, money, growTime, timeLeft, cropMoney, plantSlots, STAGE_FROM, SOIL_TOP, growStep, GROW_STEPS } from '../src/homestead/career/farmBeds';
import { corridorZ, workSpot, dockSpot, bedToWatch, GO_AT } from '../src/homestead/career/farmBot';
import { activeSections, sectionState, sectionInfo, teamLabel, sectionKey, LOCKED_ZONES } from '../src/homestead/career/farmGrid';
import { FARM, zoneOf } from '../src/homestead/world/farm/farmLayout';
import { PLOT, at } from '../src/homestead/world/homestead/homesteadLayout';

const T0 = Date.UTC(2026, 11, 15, 12);

describe('farm beds: stages', () => {
  it('empty, then seedlings, young, full and ready from the economy growth', () => {
    const s = newEconomy('c', T0);
    s.tutorialGrowUsed = true;   // (the crop's own time: lettuce 10 min)
    const bed = s.beds[0];
    expect(stageOf(bed, T0)).toBe('empty');
    plant(s, 'bed-1', 'lettuce', T0);
    const span = bed.readyAt - bed.plantedAt;
    expect(span).toBe(ECONOMY.crops.lettuce.growSeconds * 1000);
    expect(stageOf(bed, T0)).toBe('seedling');
    expect(stageOf(bed, T0 + span * (STAGE_FROM.young - 0.01))).toBe('seedling');
    expect(stageOf(bed, T0 + span * STAGE_FROM.young)).toBe('young');
    expect(stageOf(bed, T0 + span * STAGE_FROM.full)).toBe('full');
    expect(stageOf(bed, T0 + span - 1)).toBe('full');
    expect(stageOf(bed, T0 + span)).toBe('ready');
    harvest(s, 'bed-1', T0 + span);
    expect(stageOf(bed, T0 + span)).toBe('empty');
  });

  it('the tutorial planting goes through every stage in its short time', () => {
    const s = newEconomy('c', T0);
    plant(s, 'bed-2', 'tomatoes', T0);
    const ms = ECONOMY.tutorial.firstGrowSeconds * 1000;
    expect(stageOf(s.beds[1], T0 + ms * 0.5)).toBe('young');
    expect(stageOf(s.beds[1], T0 + ms)).toBe('ready');
  });

  it('v0.3.120 grows gradually: a step every 1/GROW_STEPS of its saved growth, ready last, empty after harvest', () => {
    const s = newEconomy('c', T0);
    s.tutorialGrowUsed = true;
    const bed = s.beds[0];
    expect(growStep(bed, T0)).toBe(-1);
    plant(s, 'bed-1', 'carrots', T0);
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
    harvest(s, 'bed-1', T0 + span);
    expect(growStep(bed, T0 + span)).toBe(-1);
  });
});

describe('farm beds: the three beds in the world', () => {
  it('bed-1/2/3 are PLOT.beds in order, at the blueprint place', () => {
    const p = bedPlaces();
    expect(p.map((b) => b.id)).toEqual([...ECONOMY.beds]);
    PLOT.beds.forEach(([x0, z0, x1, z1], i) => {
      const c = at((x0 + x1) / 2, (z0 + z1) / 2);
      expect(p[i].x).toBeCloseTo(c.x);
      expect(p[i].z).toBeCloseTo(c.z);
      expect(p[i].w).toBeCloseTo(x1 - x0);
      expect(p[i].d).toBeCloseTo(z1 - z0);
    });
    expect(p.map((b) => b.name)).toEqual(['Bed 1', 'Bed 2', 'Bed 3']);
    expect(SOIL_TOP).toBeCloseTo(0.39);
  });

  it('the card opens by the nearest bed within 2.5 m of its middle', () => {
    const p = bedPlaces();
    expect(nearestBed(p, { x: p[0].x, z: p[0].z + 1.2 })?.id).toBe('bed-1');
    expect(nearestBed(p, { x: p[2].x + 2.4, z: p[2].z })?.id).toBe('bed-3');
    expect(nearestBed(p, { x: 0, z: 0 })).toBeNull();
    // (walking down the path to the gate opens no card)
    for (let z = 8; z < 20; z += 0.5) expect(nearestBed(p, { x: 0, z })).toBeNull();
  });

  it('plants stand between the decorative lettuce rows, inside the soil', () => {
    const p = bedPlaces()[0];
    for (const crop of ['lettuce', 'carrots', 'tomatoes'] as const) {
      const slots = plantSlots(crop, p.w, p.d);
      expect(slots.length).toBeGreaterThan(0);
      for (const s of slots) {
        expect(Math.abs(s.x)).toBeLessThan(p.w / 2 - 0.2);
        expect(Math.abs(s.z)).toBeLessThan(p.d / 2 - 0.1);
        // (the decorative heads are every 0.5 m from 0.3 m in: ours a quarter metre off them)
        const k = (s.x + p.w / 2 - 0.3) / 0.5;
        expect(Math.abs(k - Math.round(k))).toBeCloseTo(0.5);
      }
    }
    expect(plantSlots('tomatoes', p.w, p.d).length).toBeLessThan(plantSlots('lettuce', p.w, p.d).length);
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
  });
});

describe('farm bots: where they go', () => {
  it('work spots and docks stay out of every bed', () => {
    const p = bedPlaces(), c = corridorZ(p);
    const inBed = (x: number, z: number): boolean => p.some((b) => x > b.x0 - 0.25 && x < b.x1 + 0.25 && z > b.z0 - 0.25 && z < b.z1 + 0.25);
    expect(c).toBeGreaterThan(p[0].z1);
    expect(c).toBeLessThan(p[1].z0);
    for (const b of p) for (const a of [0, 0.5, 1]) { const s = workSpot(b, c, a); expect(inBed(s.x, s.z)).toBe(false); }
    for (let i = 0; i < 8; i++) { const d = dockSpot(i, p); expect(inBed(d.x, d.z)).toBe(false); expect(Math.abs(d.x)).toBeGreaterThan(1.2); }
    // (the corridor itself is clear of the beds all along)
    for (let x = -8; x <= 8; x += 0.25) expect(inBed(x, c)).toBe(false);
  });

  it('a bot watches the readiest bed once it is nearly grown', () => {
    expect(bedToWatch([{ id: 'bed-1', crop: 'lettuce', g: 0.5, ready: false }])).toBeNull();
    expect(bedToWatch([{ id: 'bed-1', crop: 'lettuce', g: GO_AT, ready: false }, { id: 'bed-2', crop: 'carrots', g: 1, ready: true }])).toBe('bed-2');
    expect(bedToWatch([{ id: 'bed-1', crop: null, g: 1, ready: false }])).toBeNull();
  });
});

describe('farm grid: the sections in Chapter 1', () => {
  const active = activeSections(bedPlaces());

  it('the starter beds\' sections are active; the agricultural land locked; the rest owned', () => {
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
describe('v0.3.122 the yard: a way out to each bed', () => {
  it('reaches every bed\'s work spot from inside the house, never one outside door to another', () => {
    const layout = homesteadLayout(), routes = new HomeRoutes(layout);
    const inside = layout.spawns[Object.keys(layout.spawns)[0]];
    for (const p of bedPlaces()) {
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
