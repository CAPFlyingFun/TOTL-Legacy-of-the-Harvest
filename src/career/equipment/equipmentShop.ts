/* =====================================================================
   career/equipment/equipmentShop.ts — BUYING FOR THE WORKSHOP, THROUGH THE CAREER'S LEDGER (v0.3.130, Trello 03.12).

   Every purchase is ONE economy transaction (career/economy.ts `transact`: checked first, then applied, a ledger line in
   its currency) and the equipment change that goes with it, made on the same EconomyState and so saved together. A
   purchase that cannot be paid changes nothing. Prices: equipmentConfig.ts.
     🎟 Tokens: a marker copy (the first unlocks its type) · ⬢ Shards: an upgrade level · 💵 Cash: terminal, berths,
     stations, course · ⬢ achievements: one-time, keyed, a higher tier also paying lower tiers not yet earned.
   v0.3.133 (Trello 03.13): a marker's level can be bought up to the career's chapter's limit (chapterConfig.ts).
   Nothing can be bought before the workshop is open; markers and upgrades are bought at the terminal (bought first).
   ===================================================================== */
import { transact, type EconomyState } from '../economy';
import { gateFor } from '../chapterGate';
import { WEAPONS } from '../../sim/config';
import { EQUIPMENT, STATION_IDS, berthPrice, type MarkerType, type StationId } from './equipmentConfig';
import {
  addCopy, allStations, levelOf, nextCopyPrice, nextLevelHelps, nextUpgradePrice, settle, wholeEquipment,
  type EquipmentState, type MarkerCopy,
} from './equipment';

/** The economy's equipment, made whole (and the starters given once) — the one way to read it. */
export function equipmentOf(econ: EconomyState, now: number = Date.now()): EquipmentState {
  const holder = econ as EconomyState & { equipment?: unknown };
  if (!holder.equipment || (holder.equipment as EquipmentState).version !== 1 || !(holder.equipment as { _whole?: boolean })._whole) {
    const e = wholeEquipment(holder.equipment);
    // (an older career that has played the League already has its workshop open: Trello 03.12 §2)
    if (!e.workshopOpen && econ.totals.competitions > 0 && holder.equipment === undefined) e.workshopOpen = true;
    Object.defineProperty(e, '_whole', { value: true, enumerable: false });
    holder.equipment = e;
  }
  const e = holder.equipment as EquipmentState;
  settle(e, now);
  return e;
}

export type BuyResult = 'ok' | 'closed' | 'no-terminal' | 'unavailable' | 'funds' | 'no-help' | 'chapter';

/** v0.3.133 "Opens in Chapter 2" when the chapter stops a type's next level (null: it may go on). */
export const markerGate = (econ: EconomyState, t: MarkerType): string | null => gateFor(econ.chapter, 'marker', levelOf(equipmentOf(econ), t) + 1);

const baseOf = (t: MarkerType) => ({ magazine: WEAPONS[t]?.magazine ?? 0, reloadTime: WEAPONS[t]?.reloadTime ?? 0 });
const NAMES: Record<MarkerType, string> = { rapidGun: 'Rapid Gun', rifle: 'Rifle', scatterGun: 'Scatter Gun', miniGun: 'Mini Gun', paintLauncher: 'Paint Launcher' };
export const markerName = (t: MarkerType): string => NAMES[t];

/** 🎟 A marker copy (the first of a type unlocks it). */
export function buyMarker(econ: EconomyState, t: MarkerType, now: number = Date.now()): { result: BuyResult; copy?: MarkerCopy } {
  const e = equipmentOf(econ, now);
  if (!e.workshopOpen) return { result: 'closed' };
  if (!e.facilities.terminal) return { result: 'no-terminal' };
  const price = nextCopyPrice(e, t);
  if (price === null) return { result: 'unavailable' };
  const first = !e.unlocked.includes(t);
  if (price > 0 && !transact(econ, [{ currency: 'tokens', amount: -price }], 'equipment', { note: `${NAMES[t]} ${first ? '(unlock)' : '(second copy)'}`, at: now })) return { result: 'funds' };
  return { result: 'ok', copy: addCopy(e, t) };
}

/** ⬢ The next upgrade level of a type (shared by its copies). Never sold if it would change nothing. */
export function buyUpgrade(econ: EconomyState, t: MarkerType, now: number = Date.now()): BuyResult {
  const e = equipmentOf(econ, now);
  if (!e.workshopOpen) return 'closed';
  if (!e.facilities.terminal) return 'no-terminal';
  if (!EQUIPMENT.markers[t].active) return 'unavailable';
  const price = nextUpgradePrice(e, t), level = levelOf(e, t);
  if (price === null) return 'unavailable';
  if (!nextLevelHelps(t, level, baseOf(t))) return 'no-help';
  if (markerGate(econ, t)) return 'chapter';
  if (!transact(econ, [{ currency: 'shards', amount: -price }], 'equipment', { note: `${NAMES[t]} Lv ${level + 1}`, at: now })) return 'funds';
  e.levels[t] = level + 1;
  return 'ok';
}

/** 💵 One facility. */
export type Facility = 'terminal' | 'berth' | StationId | 'course';
export function facilityPrice(e: EquipmentState, f: Facility): number | null {
  const F = EQUIPMENT.facilities;
  if (f === 'terminal') return e.facilities.terminal ? null : F.terminal;
  if (f === 'berth') return berthPrice(e.facilities.berths + 1);
  if (f === 'course') return e.facilities.course || !allStations(e) ? null : F.course;
  return e.facilities.stations[f] ? null : F.stations[f];
}
export function buyFacility(econ: EconomyState, f: Facility, now: number = Date.now()): BuyResult {
  const e = equipmentOf(econ, now);
  if (!e.workshopOpen) return 'closed';
  const price = facilityPrice(e, f);
  if (price === null) return 'unavailable';
  const note = f === 'berth' ? `Berth ${e.facilities.berths + 1}` : f === 'terminal' ? 'Equipment terminal' : f === 'course' ? 'Timed course' : `Station: ${f}`;
  if (!transact(econ, [{ currency: 'cash', amount: -price }], 'workshop', { note, at: now })) return 'funds';
  if (f === 'terminal') e.facilities.terminal = true;
  else if (f === 'berth') e.facilities.berths++;
  else if (f === 'course') e.facilities.course = true;
  else e.facilities.stations[f] = true;
  return 'ok';
}

/**
 * ⬢ A training achievement reached (tier 1 Bronze, 2 Silver, 3 Gold): every tier up to it not earned before is paid,
 * each once (its own ledger key). Returns the Shards paid (0: nothing new).
 */
export function earnAchievement(econ: EconomyState, what: StationId | 'course', tier: number, now: number = Date.now()): number {
  const e = equipmentOf(econ, now);
  const table = what === 'course' ? EQUIPMENT.achievements.course : EQUIPMENT.achievements.station;
  const had = Math.max(0, Math.min(3, Math.floor(Number(e.achievements[what]) || 0)));
  const to = Math.max(0, Math.min(table.length, Math.floor(tier)));
  let paid = 0;
  for (let t = had + 1; t <= to; t++) {
    const amount = table[t - 1];
    if (transact(econ, [{ currency: 'shards', amount }], 'training', { key: `training-${what}-${t}`, note: `🏅 ${what} ${['Bronze', 'Silver', 'Gold'][t - 1]}`, at: now })) paid += amount;
  }
  if (to > had) e.achievements[what] = to;
  return paid;
}

/** For tests and the totals shown: everything the facilities cost (berths with a price only). */
export const facilitiesTotal = (): number =>
  EQUIPMENT.facilities.terminal + EQUIPMENT.facilities.berths.reduce<number>((a, b) => a + (b ?? 0), 0) +
  STATION_IDS.reduce((a, s) => a + EQUIPMENT.facilities.stations[s], 0) + EQUIPMENT.facilities.course;
