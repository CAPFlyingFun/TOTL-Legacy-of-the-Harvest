/* =====================================================================
   v0.3.100 GDM's VITALS-LINKED BODY NEEDS, in TOTL's sim — the rest of
   what GDM's main.ts does with her vitals (v0.3.99 brought the vitals
   themselves, src/vitals/, and their pace limits):

     • WINDED, bent over (GDM main.ts `windedWeight`, WINDED_IN): how far
       she is bent over from her pace's winded hold, all modes;
     • EATING AND DRINKING (GDM `INTAKE`, `eating`, `vitals.consume`): a
       portion goes into her evenly over its seconds;
     • THE BATHROOM (GDM `startVisit`, `bathroomLeft`, `relieve`, and
       `mustGoNow`: from her vitals' countdown, or the 🚽): she stays where
       she is, no aim, no fire, and squats; her bladder (and bowels) are
       emptied as it ends;
     • THREAT (GDM: the dome's worst section, `0.6 * (1 - hp/max)`, broken
       through 1) — TOTL has no dome: the closest enemy commander within her
       gun's reach stands for a hurt section (`0.6 * (1 - d/reach)`), an
       enemy shot stopped on her body for a breach (1, held THREAT.hitHold);
     • WET and WATER DEPTH, the GROUND's slope (GDM island): from a map's
       `terrain` when one has it (Match.terrain; none of TOTL's do yet);
     • THE AI's NEEDS (GDM npc/routines.ts `NeedsRoutine`, its marks as
       GDM has them): the bathroom first (at 83%, at once at 97%), then,
       out of danger, water and food at her team's RELOAD TABLE (the
       owner's choice, 2026-12-13: the tables are TOTL's food and water
       source, GDM's fridge), then rest (no bed in TOTL: nothing);
     • WHAT SHE CARRIES (the owner's: a snack, a bottle, a canteen,
       refilled at a reload table).
   ===================================================================== */
import { CONFIG } from './config';
import { U } from './bodies';
import { PACE_TUNING, type Pace } from '../input/pace';
import { needsFromReading } from '../vitals/food/mindBridge';
import { FOOD_ITEMS, START_STOCK, type FoodItem } from '../vitals/food/food';
import type { Commander } from './commander';
import type { Match } from './match';

/** GDM main.ts WINDED_IN: she bends over in this long, seconds (she straightens up over PACE_TUNING.windedRiseSeconds). */
export const WINDED_IN = 0.6;

/**
 * GDM main.ts `windedWeight` (the player's and the one standing by's, the same sum): how far she is bent over, 0..1,
 * eased in over WINDED_IN and straightened up over the windedRiseSeconds after.
 */
export function windedWeightOf(pace: Pace): number {
  const left = pace.holdLeft, rise = PACE_TUNING.windedRiseSeconds;
  return left > 0 ? Math.min(1, pace.windedFor / WINDED_IN) * (pace.riseLeft >= 0 ? Math.min(1, pace.riseLeft / rise) : 1) : 0;
}

/** GDM main.ts INTAKE (Settings -> FOOD & DRINK): ordinary portions, millilitres, eaten or drunk over `seconds`. */
export const INTAKE: Record<'snack' | 'smallMeal' | 'fullMeal' | 'sip' | 'bottle' | 'canteen', { food: number; water: number; seconds: number }> = {
  snack: { food: 150, water: 0, seconds: 3 },
  smallMeal: { food: 400, water: 0, seconds: 6 },
  fullMeal: { food: 700, water: 0, seconds: 10 },
  sip: { food: 0, water: 100, seconds: 1.5 },
  bottle: { food: 0, water: 500, seconds: 5 },
  canteen: { food: 0, water: 1000, seconds: 8 },
};
/** GDM ui/hud.ts `IntakeAction`: what Settings -> FOOD & DRINK can do (main.ts `intake`). */
export type IntakeAction = 'snack' | 'smallMeal' | 'fullMeal' | 'sip' | 'bottle' | 'canteen' | 'hungry' | 'thirsty' | 'needToGo' | 'needToGo2' | 'mustGo' | 'bathroom' | 'tired' | 'sleep8' | 'restock';

/**
 * WHAT SHE CARRIES (the owner, 2026-12-13: "refill her carried items (snack, bottle, canteen)"): one of each, used up
 * as she has it, all three refilled when she uses a reload table. GDM keeps no count of them (its are test buttons).
 */
export type CarriedItem = 'snack' | 'bottle' | 'canteen';
export const CARRIED_START: Readonly<Record<CarriedItem, number>> = Object.freeze({ snack: 1, bottle: 1, canteen: 1 });

/** GDM main.ts WET_HOLD, WET_DRY: wet fully for 2 minutes out of the water, then drying over 30 s. */
export const WET_HOLD = 120, WET_DRY = 30;

/** GDM npc/routines.ts DEFAULT_PREFERENCES (as GDM has them). */
export const NPC_PREFERENCES = Object.freeze({ foodLow: 0.3, waterLow: 0.3, bathroomHigh: 0.83, energyLow: 0.23, checkEverySeconds: 0.5 });
/** GDM npc/routines.ts: the bathroom at once from here (priority 99), and needs wait while the danger is over `dangerWait`. */
export const NPC_URGENT = 0.97, NPC_DANGER_WAIT = 0.4;
/** GDM npc/routines.ts: what a water or food station gives (`drink` 250 mL in 2 s, `eat` 150 mL in 2 s). */
export const NPC_STATION = Object.freeze({ water: { food: 0, water: 250, seconds: 2 }, food: { food: 150, water: 0, seconds: 2 } });

/**
 * THREAT (GDM main.ts 5b: `max(0.6 * (1 - hp/max))`, a breach 1): `near` the share an enemy right beside her stands for
 * (GDM's hurt-section 0.6), fading to 0 at her enemy's gun's reach; a hit on her (an enemy shot stopped on her body)
 * counts as a breach, 1, for `hitHold` seconds (TOTL: people take no damage, so it is held a moment, as fear needs to rise).
 */
export const THREAT = Object.freeze({ near: 0.6, hitHold: 1 });

/** A map's ground and water (metres; room units in, as the sim's): none of TOTL's maps has any yet. */
export interface Terrain {
  /** the ground's height at (x, y), metres */
  groundAt(x: number, y: number): number;
  /** a pond's or stream's surface there, metres, or null */
  waterAt(x: number, y: number): number | null;
  /** the sea's level, metres (-Infinity: no sea) */
  readonly seaLevel: number;
}

/** What eating or drinking is still to go into her (GDM kit `eating`). */
export interface Eating { food: number; water: number; seconds: number }

/** The AI's needs routine (GDM NeedsRoutine): its clock and what it thinks (for show). */
export interface NeedsState { since: number; thought: string }
export const freshNeeds = (): NeedsState => ({ since: 0, thought: '' });

/** GDM main.ts `intake`'s portions: one more portion to eat or drink (over its seconds, added to what is under way). */
export function startEating(e: Eating, portion: { food: number; water: number; seconds: number }): void {
  e.food += portion.food;
  e.water += portion.water;
  e.seconds = Math.max(e.seconds, 0) + portion.seconds;
}

/** GDM main.ts: what she is eating or drinking goes in a little each step, evenly over its seconds. */
export function stepEating(cm: Commander, dt: number): void {
  const e = cm.eating;
  if (e.seconds > 0) {
    const share = Math.min(1, dt / e.seconds);
    const food = e.food * share, water = e.water * share;
    cm.vitals.consume(food, water);
    e.food -= food; e.water -= water; e.seconds -= dt;
    if (e.seconds <= 0) { e.food = 0; e.water = 0; e.seconds = 0; }
  }
}

/** Busy with something that runs to its own end (GDM `busyNow()`): the reload table's routine, the tower's lift or seat. */
export function busyNow(cm: Commander): boolean { return cm.table.phase === 'using' || cm.tw.at !== 'ground'; }

/**
 * A BATHROOM VISIT (GDM main.ts `startVisit`): there is no pop-up toilet in TOTL, so she SQUATS where she stands (GDM's
 * own way where a toilet does not fit); as long as her vitals say (`bathroomVisit`: 5 s her bladder, 12 s her bowels too).
 */
export function startVisit(cm: Commander): void {
  const visit = cm.vitals.bathroomVisit();
  cm.bathroomLeft = visit.seconds; cm.bathroomBowels = visit.bowels;
}

/** The threat she feels now (see THREAT), 0..1. */
export function threatOf(m: Match, cm: Commander): number {
  if (m.elapsed - cm.hitAt <= THREAT.hitHold) return 1;
  let threat = 0;
  const c = cm.entity, T = CONFIG.grid.tile;
  for (const o of m.commanders) {
    if (o === cm || o.team === cm.team || o.tw.at !== 'ground') continue;
    const reach = (o.weapon.stats.range + 0.5) * T, d = Math.hypot(o.entity.x - c.x, o.entity.y - c.y);
    if (d < reach) threat = Math.max(threat, THREAT.near * (1 - d / reach));
  }
  return threat;
}

/**
 * HER VITALS-LINKED NEEDS, ONE STEP (GDM main.ts 5b for the one played; "7. THE BATHROOM" and "9. THEIR VITALS" for the
 * one standing by), in GDM's order: threat; what she eats goes in; the bathroom's squat counts down (emptied at its end);
 * she can hold it no longer (`mustGoNow`): she goes as soon as nothing is running; wet; her vitals stepped with all of
 * it; played, her vitals' countdown at 0 makes her go; the AI's needs routine (not played).
 */
export function stepBodyNeeds(m: Match, cm: Commander, dt: number, fired: boolean, speed: number, played: boolean): void {
  const threat = cm.threat = threatOf(m, cm);
  const paused = m.bathroomPaused;
  stepEating(cm, dt);
  // (the squat runs out and empties her -- in battle only from the Developer menu's Bathroom: a test)
  if (cm.bathroomLeft > 0) { cm.bathroomLeft -= dt; if (cm.bathroomLeft <= 0) { cm.bathroomLeft = 0; cm.vitals.relieve(cm.bathroomBowels); cm.bathroomHold = null; } }
  // SHE CAN HOLD IT NO LONGER: whatever she is doing ends first (the table's routine, the tower: she comes down, Commander
  // towerStep), and she goes where she is (v0.3.100: never in battle -- the bathroom is paused there)
  if (paused) cm.mustGoNow = false;
  if (cm.mustGoNow && cm.bathroomLeft <= 0 && !busyNow(cm)) { cm.mustGoNow = false; startVisit(cm); }
  // (v0.3.100 THE BATHROOM PAUSED IN BATTLE: her bladder and bowels as they were when it started, kept so round her step)
  const hold = paused ? (cm.bathroomHold ??= gutHold(cm)) : null;
  // (ground and water: a map's terrain, if it has one; TOTL's arenas are flat and dry)
  const e = cm.entity, ter = m.terrain;
  let ground: { x: number; z: number; y: number } | undefined;
  if (ter) {
    const x = e.x / U, z = e.y / U, gy = ter.groundAt(e.x, e.y), surface = Math.max(ter.waterAt(e.x, e.y) ?? -Infinity, ter.seaLevel);
    ground = { x, z, y: gy };
    cm.waterDepthNow = Number.isFinite(gy) ? Math.max(0, surface - gy) : 0;
  } else cm.waterDepthNow = 0;
  cm.wetFor = cm.waterDepthNow > 0.02 ? 0 : cm.wetFor + dt;
  const wet = cm.wetFor <= WET_HOLD ? 1 : Math.max(0, 1 - (cm.wetFor - WET_HOLD) / WET_DRY);
  // (asleep: TOTL has no bed, so never in play: the Developer menu's Sleep 8 hours passes the time at once, as GDM's)
  cm.vitals.step(dt, { speed, firing: fired, threat, ground, waterDepth: cm.waterDepthNow, wet, seated: cm.tw.at === 'seated', asleep: false });
  if (hold) holdGut(cm, hold);
  if (!paused && played && cm.vitals.reading.bathroomEta === 0 && cm.bathroomLeft <= 0) cm.mustGoNow = true;
  if (!played) needsRoutine(m, cm, dt);
}

/**
 * v0.3.100 THE BATHROOM PAUSED (the owner, 2026-12-13: "the bathroom doesn't fit during a competition; the house will be
 * the only place she goes"): while `Match.bathroomPaused`, her bladder and her bowels are held at what they were when the
 * match started -- put back after each step of her vitals (GDM's vitals file is kept as it is: this goes round it) --
 * and the ETA's filling rate with them, so the urge, the countdown and the bathroom bar stand still. Her stomach, her
 * water and everything else go on. (Her vitals' own fields, reached here only: `gut`, `lastBathroom`, `bathroomRate`.)
 */
export interface GutHold { bladderMl: number; rectumMl: number }
type VitalsInside = { gut: { bladderMl: number; rectumMl: number }; lastBathroom: number; bathroomRate: number };
function gutHold(cm: Commander): GutHold {
  const g = (cm.vitals as unknown as VitalsInside).gut;
  return { bladderMl: g.bladderMl, rectumMl: g.rectumMl };
}
function holdGut(cm: Commander, hold: GutHold): void {
  const v = cm.vitals, inside = v as unknown as VitalsInside;
  if (inside.gut.bladderMl !== hold.bladderMl) v.setBladder(hold.bladderMl);
  if (inside.gut.rectumMl !== hold.rectumMl) v.setRectum(hold.rectumMl);
  // (not filling: no countdown; the next step measures from here)
  inside.bathroomRate = 0;
  inside.lastBathroom = v.reading.bathroom;
}

/**
 * GDM npc/routines.ts NeedsRoutine.tick, for a TOTL bot (anyone not played): every `checkEverySeconds`, THE BATHROOM
 * first even in danger (from `bathroomHigh`, its guns away and a squat where it stands: here GDM's `mustGoNow` path, which
 * puts down whatever it does first); in danger (over NPC_DANGER_WAIT) the rest waits; then water, food, rest, each only
 * with a place for it: water and food at its team's reload table (Auto walks there: Commander.useTable `need`), rest
 * none (no bed in TOTL).
 */
export function needsRoutine(m: Match, cm: Commander, dt: number): void {
  const st = cm.needs;
  st.since += dt;
  if (st.since < NPC_PREFERENCES.checkEverySeconds) return;
  st.since = 0;
  const p = NPC_PREFERENCES, n = needsFromReading(cm.vitals.reading);
  const pct = (v: number): string => `${Math.round(v * 100)}%`;
  // (v0.3.100: not in battle -- the bathroom is paused there, for players and bots alike)
  if (!m.bathroomPaused && n.bathroom >= p.bathroomHigh) {
    st.thought = `🚽 ${pct(n.bathroom)}: has to go${n.bathroom >= NPC_URGENT ? ' NOW' : ''}`;
    if (cm.bathroomLeft <= 0) cm.mustGoNow = true;
    return;
  }
  if (cm.threat > NPC_DANGER_WAIT) { st.thought = 'Danger: needs can wait'; return; }
  const tables = cm.control === 'auto' && m.tablesFor(cm.team).length > 0;
  st.thought = n.water < p.waterLow ? `💧 ${pct(n.water)}: thirsty${tables ? '' : ', no water here'}`
    : n.food < p.foodLow ? `🍽️ ${pct(n.food)}: hungry${tables ? '' : ', no food here'}`
    : n.energy < p.energyLow ? `🔋 ${pct(n.energy)}: tired, no bed here`
    : 'Needs are fine';
  if (!tables) { cm.tableNeed = null; return; }
  cm.tableNeed = n.water < p.waterLow ? 'water' : n.food < p.foodLow ? 'food' : null;
}

/**
 * AT A RELOAD TABLE (the owner's choice: TOTL's food and water source, GDM's fridge), as she starts using it: what she
 * carries is refilled, and a bot that came for water or food has GDM's station portion (NPC_STATION) there.
 */
export function atTable(cm: Commander): void {
  cm.carried = { ...CARRIED_START };
  const need = cm.tableNeed;
  if (need) { startEating(cm.eating, NPC_STATION[need]); cm.tableNeed = null; }
}

/** The played one (or a test) has one of the carried items: false when she has none left. */
export function useCarried(cm: Commander, item: CarriedItem): boolean {
  if ((cm.carried[item] ?? 0) <= 0) return false;
  cm.carried[item]--;
  startEating(cm.eating, INTAKE[item]);
  return true;
}

/** A reload table's food and drink (Match.supplies): GDM's fridge and pantry together, as they start (START_STOCK). */
export function suppliesOf(m: Match, tableId: number): Record<string, number> {
  return (m.supplies[tableId] ??= { ...START_STOCK.fridge, ...START_STOCK.cabinet });
}
/** GDM Settings -> FOOD & DRINK -> Restock fridge: every table's food and drink filled back to how it started. */
export function restockSupplies(m: Match): void {
  for (const id of Object.keys(m.supplies)) m.supplies[Number(id)] = { ...START_STOCK.fridge, ...START_STOCK.cabinet };
}
/** The panel's tiles for a table (GDM foodPanel.ts `PanelItem`): every item it keeps, in GDM's order, with what is left. */
export function supplyItems(m: Match, tableId: number): { item: FoodItem; count: number }[] {
  const stock = suppliesOf(m, tableId);
  return FOOD_ITEMS.filter(i => i.id in stock).map(item => ({ item, count: stock[item.id] ?? 0 }));
}
/**
 * HOW LONG AN ITEM TAKES (GDM has its items eaten by the home's mind over game minutes; TOTL has no mind): as long as
 * GDM's INTAKE portion of its size takes -- 150 mL of food a snack's 3 s, 400 a small meal's 6, 700 a full meal's 10 --
 * and a drink at the bottle's pace (500 mL in 5 s).
 */
export function itemSeconds(item: FoodItem): number {
  if (item.kind === 'drink') return item.waterMl * (INTAKE.bottle.seconds / INTAKE.bottle.water);
  return item.foodMl >= INTAKE.fullMeal.food ? INTAKE.fullMeal.seconds : item.foodMl >= INTAKE.smallMeal.food ? INTAKE.smallMeal.seconds : INTAKE.snack.seconds;
}
/** The player picked a tile at her table (GDM foodPanel `onPick` -> the mind's `eatItem`): one taken, eaten or drunk now. */
export function takeSupply(m: Match, cm: Commander, tableId: number, item: FoodItem): boolean {
  const stock = suppliesOf(m, tableId);
  if ((stock[item.id] ?? 0) <= 0) return false;
  stock[item.id]--;
  startEating(cm.eating, { food: item.foodMl, water: item.waterMl, seconds: itemSeconds(item) });
  return true;
}
/** The reload table she stands at now (its spot within its use radius, on the ground), or null: where SUPPLIES shows. */
export function tableAtHand(m: Match, cm: Commander, radius: number): { id: number } | null {
  if (cm.tw.at !== 'ground') return null;
  const c = cm.entity;
  if (cm.table.phase === 'using' && cm.table.at) return cm.table.at;
  for (const t of m.tablesFor(cm.team)) if (Math.hypot(t.spot.x - c.x, t.spot.y - c.y) <= radius) return t;
  return null;
}
