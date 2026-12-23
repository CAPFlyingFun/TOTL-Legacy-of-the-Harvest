/* =====================================================================
   career/equipment/equipment.ts — A CAREER'S PAINTBALL EQUIPMENT (v0.3.130, Trello 03.12).

   What a career owns and how it is kept: the marker TYPES it has unlocked and their shared upgrade levels, every
   PHYSICAL copy (its condition, its berth, its cleaning), each Sterling's chosen copy, and the workshop's bought
   facilities. It lives inside the career's economy save (career/economy.ts `EconomyState.equipment`), so a purchase and
   the money it costs are saved together, and every price is paid through the economy's one `transact` (the ledger).
   All numbers: equipmentConfig.ts. All times are real wall-clock milliseconds (cleaning goes on while away).

   Rules (Joshua + ChatGPT, approved Dec 16 2026):
     • two starter Rapid Guns, one for Aurora and one for Nathan, given ONCE (an older career gets them on its next load)
     • a type unlocked once (Tokens); its levels shared by every copy; at most two copies; each copy is one thing, in one
       character's hands at most (never both at once)
     • wear: −2.75 points per completed eligible League battle the copy was USED in (it fired), once per match id, never
       below 50 %, and only once the workshop is open (the first match, which opens it, wears nothing)
     • cleaning: only in a bought berth, free, +2.75 points per 60 s to the second, stoppable at any moment keeping what
       was done, finished by itself at 100 %; a copy being cleaned is not used in a match (another copy, or stop it)
     • nothing here ever blocks the League: a copy can always be stopped and used
   ===================================================================== */
import type { CharacterId } from '../../characters/profiles';
import { EQUIPMENT, MARKER_TYPES, STATION_IDS, berthPrice, cleanMsFor, copyPrice, restoredBy, upgradePrice, type LevelStep, type MarkerType, type StationId } from './equipmentConfig';

/** One physical marker. */
export interface MarkerCopy {
  /** 'copy-1', 'copy-2'... (never reused) */
  readonly id: string;
  readonly type: MarkerType;
  /** hundredths of a percentage point (10000 = 100 %); while cleaning: what it was when cleaning started */
  condition: number;
  /** the berth it is kept in (0-based), or null (not racked: can be carried, not cleaned) */
  berth: number | null;
  /** cleaning since (ms), or null */
  cleaningSince: number | null;
  /** A.R.C.H.'s free starter, and whose (shown on its tag) */
  starterOf?: CharacterId;
}

/** The workshop's facilities bought. */
export interface Facilities {
  terminal: boolean;
  /** berths bought (the first n of the rack) */
  berths: number;
  stations: Record<StationId, boolean>;
  course: boolean;
}

export interface EquipmentState {
  version: 1;
  /** marker types unlocked (Tokens paid for a first copy, or given) */
  unlocked: MarkerType[];
  /** each type's shared upgrade level (1–5) */
  levels: Partial<Record<MarkerType, number>>;
  copies: MarkerCopy[];
  nextCopy: number;
  /** each Sterling's chosen copy (null: none chosen — the first usable one is taken) */
  loadout: Partial<Record<CharacterId, string | null>>;
  facilities: Facilities;
  /** the workshop's key handed over (after the first completed League match): wear counts from then on */
  workshopOpen: boolean;
  /** the completed League matches already worn (newest last) */
  worn: string[];
  /** v0.3.130 training achievement tiers earned (0..3) per station / 'course' */
  achievements: Partial<Record<StationId | 'course', number>>;
  /** v0.3.130 training personal bests by 'course|marker' (training.ts) */
  records?: Record<string, unknown>;
}

const C = EQUIPMENT.condition;
const clamp = (c: number): number => Math.max(C.floor, Math.min(C.full, Math.round(c)));

export function newEquipment(): EquipmentState {
  return {
    version: 1, unlocked: [], levels: {}, copies: [], nextCopy: 1, loadout: {},
    facilities: { terminal: false, berths: 0, stations: { precision: false, coverage: false, timedRun: false }, course: false },
    workshopOpen: false, worn: [], achievements: {}, records: {},
  };
}

/**
 * A saved state made whole (missing or damaged fields given safe values), and the starters given if this career has
 * never had them: ONE free Rapid Gun per Sterling, exactly once (a copy tagged `starterOf` is never given again, even
 * after it is sold or lost — nothing here sells copies, but the rule holds).
 */
export function wholeEquipment(raw: unknown): EquipmentState {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<EquipmentState>;
  const fresh = newEquipment();
  const types = new Set<string>(MARKER_TYPES);
  const copies = (Array.isArray(s.copies) ? s.copies : []).filter((c) => c && types.has(c.type)).map((c) => ({
    id: String(c.id), type: c.type,
    condition: clamp(Number.isFinite(c.condition) ? Number(c.condition) : C.full),
    berth: Number.isInteger(c.berth) ? Number(c.berth) : null,
    cleaningSince: Number.isFinite(c.cleaningSince) ? Number(c.cleaningSince) : null,
    ...(c.starterOf ? { starterOf: c.starterOf } : {}),
  }));
  const f = { ...fresh.facilities, ...(s.facilities ?? {}) };
  const e: EquipmentState = {
    version: 1,
    unlocked: (Array.isArray(s.unlocked) ? s.unlocked : []).filter((t) => types.has(t)),
    levels: {},
    copies,
    nextCopy: Math.max(1, Math.floor(Number(s.nextCopy) || 1)),
    loadout: { ...(s.loadout ?? {}) },
    facilities: {
      terminal: !!f.terminal,
      berths: Math.max(0, Math.min(EQUIPMENT.facilities.berths.length, Math.floor(Number(f.berths) || 0))),
      stations: { ...fresh.facilities.stations, ...(f.stations ?? {}) },
      course: !!f.course,
    },
    workshopOpen: !!s.workshopOpen,
    worn: Array.isArray(s.worn) ? s.worn.map(String) : [],
    achievements: { ...(s.achievements ?? {}) },
    records: s.records && typeof s.records === 'object' ? { ...s.records } : {},
  };
  for (const t of MARKER_TYPES) {
    const l = Math.floor(Number(s.levels?.[t]) || 1);
    e.levels[t] = Math.max(1, Math.min(EQUIPMENT.upgrades.maxLevel, l));
  }
  // (a copy in a berth that is not bought, or two in one berth: taken off the rack, nothing lost)
  const seen = new Set<number>();
  for (const c of e.copies) {
    if (c.berth !== null && (c.berth < 0 || c.berth >= e.facilities.berths || seen.has(c.berth))) { c.berth = null; c.cleaningSince = null; }
    if (c.berth !== null) seen.add(c.berth);
    if (c.berth === null) c.cleaningSince = null;
  }
  for (const n of copies) { const k = Number(n.id.replace('copy-', '')); if (k >= e.nextCopy) e.nextCopy = k + 1; }
  // (a choice of a copy that is gone, or one copy chosen by both: the later one let go)
  const held = new Set<string>();
  for (const who of EQUIPMENT.starterFor) {
    const id = e.loadout[who];
    if (id && (!e.copies.some((c) => c.id === id) || held.has(id))) e.loadout[who] = null;
    else if (id) held.add(id);
  }
  giveStarters(e);
  return e;
}

/** The starters, once: a Rapid Gun for each Sterling with none tagged as theirs. True if any was given. */
export function giveStarters(e: EquipmentState): boolean {
  let gave = false;
  for (const who of EQUIPMENT.starterFor) {
    if (e.copies.some((c) => c.starterOf === who)) continue;
    const copy: MarkerCopy = { id: `copy-${e.nextCopy++}`, type: EQUIPMENT.starter, condition: C.full, berth: null, cleaningSince: null, starterOf: who };
    e.copies.push(copy);
    if (!e.loadout[who]) e.loadout[who] = copy.id;
    gave = true;
  }
  if (gave && !e.unlocked.includes(EQUIPMENT.starter)) e.unlocked.push(EQUIPMENT.starter);
  return gave;
}

// ---- CONDITION AND CLEANING --------------------------------------------------------------------------------------------

/** A copy's condition at `now` (cleaning counted to the whole second, never above 100 %). */
export function conditionAt(c: MarkerCopy, now: number): number {
  if (c.cleaningSince === null) return c.condition;
  return Math.min(C.full, c.condition + restoredBy(now - c.cleaningSince));
}

/** Is it being cleaned at `now` (started and not yet full)? */
export const isCleaning = (c: MarkerCopy, now: number): boolean => c.cleaningSince !== null && conditionAt(c, now) < C.full;

/** ms of cleaning left (0: not cleaning or done). */
export const cleaningLeft = (c: MarkerCopy, now: number): number =>
  isCleaning(c, now) ? Math.max(0, cleanMsFor(C.full - c.condition) - (now - (c.cleaningSince ?? now))) : 0;

/** Cleanings that reached 100 % ended (their condition written down). Call before reading or changing state. */
export function settle(e: EquipmentState, now: number): void {
  for (const c of e.copies) if (c.cleaningSince !== null && conditionAt(c, now) >= C.full) { c.condition = C.full; c.cleaningSince = null; }
}

export type CleanResult = 'ok' | 'not-racked' | 'full' | 'already';
/** Start cleaning a racked copy (free). */
export function startCleaning(e: EquipmentState, copyId: string, now: number): CleanResult {
  settle(e, now);
  const c = copyOf(e, copyId);
  if (!c || c.berth === null) return 'not-racked';
  if (c.cleaningSince !== null) return 'already';
  if (c.condition >= C.full) return 'full';
  c.cleaningSince = now;
  return 'ok';
}

/** Stop cleaning: everything restored so far is kept (to the whole second). */
export function stopCleaning(e: EquipmentState, copyId: string, now: number): boolean {
  const c = copyOf(e, copyId);
  if (!c || c.cleaningSince === null) return false;
  c.condition = conditionAt(c, now);
  c.cleaningSince = null;
  return true;
}

// ---- WEAR ----------------------------------------------------------------------------------------------------------------

/**
 * A completed eligible League match: each copy that was USED in it loses 2.75 points once (to the floor). Only once the
 * workshop is open; only once per match id. Returns the copies worn. Cleaning copies are never in a match, so none is
 * cleaning here; if one is, its cleaning is stopped first (what it restored is kept).
 */
export function wearForMatch(e: EquipmentState, matchId: string, usedCopyIds: readonly string[], now: number): string[] {
  if (!e.workshopOpen || e.worn.includes(matchId)) return [];
  const worn: string[] = [];
  for (const id of new Set(usedCopyIds)) {
    const c = copyOf(e, id);
    if (!c) continue;
    if (c.cleaningSince !== null) stopCleaning(e, id, now);
    const before = c.condition;
    c.condition = clamp(c.condition - C.wearPerBattle);
    if (c.condition !== before) worn.push(id);
  }
  e.worn.push(matchId);
  if (e.worn.length > EQUIPMENT.wornKeep) e.worn.splice(0, e.worn.length - EQUIPMENT.wornKeep);
  return worn;
}

// ---- WHO CARRIES WHAT ----------------------------------------------------------------------------------------------------

export const copyOf = (e: EquipmentState, id: string | null | undefined): MarkerCopy | undefined => (id ? e.copies.find((c) => c.id === id) : undefined);
export const copiesOfType = (e: EquipmentState, t: MarkerType): MarkerCopy[] => e.copies.filter((c) => c.type === t);
/** who holds a copy (as chosen), or null */
export const holderOf = (e: EquipmentState, id: string): CharacterId | null =>
  (Object.keys(e.loadout) as CharacterId[]).find((w) => e.loadout[w] === id) ?? null;

/** Can this copy be carried into a League match now? (active type, not being cleaned) */
export const usable = (_e: EquipmentState, c: MarkerCopy, now: number): boolean => EQUIPMENT.markers[c.type].active && !isCleaning(c, now);

export type ChooseResult = 'ok' | 'no-copy' | 'taken' | 'cleaning' | 'locked';
/** Give a character a copy (null: none chosen). A copy held by the other Sterling is refused ('taken'). */
export function choose(e: EquipmentState, who: CharacterId, copyId: string | null, now: number): ChooseResult {
  if (copyId === null) { e.loadout[who] = null; return 'ok'; }
  const c = copyOf(e, copyId);
  if (!c) return 'no-copy';
  if (!EQUIPMENT.markers[c.type].active) return 'locked';
  const other = holderOf(e, copyId);
  if (other && other !== who) return 'taken';
  if (isCleaning(c, now)) return 'cleaning';
  e.loadout[who] = copyId;
  return 'ok';
}

/**
 * The copy a character carries into a match: their chosen one if usable, else the first usable copy nobody else carries
 * (their own starter first). Null only if they own nothing usable — which cannot happen while a starter can be stopped.
 * `taken` copies are left out (the teammate's).
 */
export function carriedBy(e: EquipmentState, who: CharacterId, now: number, taken: ReadonlySet<string> = new Set()): MarkerCopy | null {
  const mine = copyOf(e, e.loadout[who]);
  if (mine && usable(e, mine, now) && !taken.has(mine.id)) return mine;
  const free = e.copies.filter((c) => usable(e, c, now) && !taken.has(c.id) && (holderOf(e, c.id) === null || holderOf(e, c.id) === who));
  return free.find((c) => c.starterOf === who) ?? free[0] ?? null;
}

/** What each Sterling carries into a match, never the same copy twice. */
export function matchLoadout(e: EquipmentState, cast: readonly CharacterId[], now: number): Partial<Record<CharacterId, MarkerCopy>> {
  settle(e, now);
  const out: Partial<Record<CharacterId, MarkerCopy>> = {}, taken = new Set<string>();
  for (const who of cast) {
    const c = carriedBy(e, who, now, taken);
    if (c) { out[who] = c; taken.add(c.id); }
  }
  return out;
}

/** Before a match: who would carry nothing usable, and the copies that could free them (stop cleaning / swap). */
export function blockedBeforeMatch(e: EquipmentState, cast: readonly CharacterId[], now: number): CharacterId[] {
  const l = matchLoadout(e, cast, now);
  return cast.filter((w) => !l[w]);
}

// ---- MARKER CARE (v0.3.134: the 🏆 League card's UPGRADES tab, and its note on the EVENT tab) -----------------------------

/** One Sterling's marker as its care row shows it. */
export interface MarkerCare {
  who: CharacterId;
  copy: MarkerCopy;
  /** now, in hundredths */
  condition: number;
  /** below EQUIPMENT.condition.wornBelow and not being cleaned */
  worn: boolean;
  /** ms of cleaning left (0: not cleaning) */
  left: number;
  /** ms a full cleaning takes from here */
  toFull: number;
  /** can it be cleaned now? 'ok', 'full', 'cleaning', 'no-berth' (none bought) or 'berths-full' */
  clean: 'ok' | 'full' | 'cleaning' | 'no-berth' | 'berths-full';
}

/** The marker each Sterling has chosen (else the one they would carry), and what its care needs. Empty before the workshop opens: nothing wears yet. */
export function markerCare(e: EquipmentState, cast: readonly CharacterId[], now: number): MarkerCare[] {
  if (!e.workshopOpen) return [];
  const carried = matchLoadout(e, cast, now), out: MarkerCare[] = [];
  for (const who of cast) {
    const copy = copyOf(e, e.loadout[who]) ?? carried[who];
    if (!copy) continue;
    const condition = conditionAt(copy, now), cleaning = isCleaning(copy, now);
    out.push({
      who, copy, condition, left: cleaningLeft(copy, now), toFull: cleanMsFor(C.full - condition),
      worn: !cleaning && condition < C.wornBelow,
      clean: cleaning ? 'cleaning' : condition >= C.full ? 'full' : copy.berth !== null || berthToClean(e, now) !== null ? 'ok' : e.facilities.berths ? 'berths-full' : 'no-berth',
    });
  }
  return out;
}

/** A berth to clean in: a free one, else one whose marker is already clean (that one is taken off the rack: it can still be carried). */
function berthToClean(e: EquipmentState, now: number): number | null {
  const free = freeBerth(e);
  return free ?? e.copies.find((c) => c.berth !== null && !isCleaning(c, now) && conditionAt(c, now) >= C.full)?.berth ?? null;
}

/** Clean a copy from wherever it is: put in a berth first (`berthToClean`) if it is not in one. */
export function cleanNow(e: EquipmentState, copyId: string, now: number): CleanResult {
  const c = copyOf(e, copyId);
  if (!c) return 'not-racked';
  if (conditionAt(c, now) >= C.full) return 'full';
  if (c.berth === null) {
    const b = berthToClean(e, now), there = b === null ? undefined : e.copies.find((o) => o.berth === b);
    if (b === null) return 'not-racked';
    if (there) rack(e, there.id, null, now);
    if (!rack(e, copyId, b, now)) return 'not-racked';
  }
  return startCleaning(e, copyId, now);
}

// ---- UPGRADES --------------------------------------------------------------------------------------------------------------

export const levelOf = (e: EquipmentState, t: MarkerType): number => e.levels[t] ?? 1;

/** A type's magazine and reload at a level (the sim's base stats in). Plain types: +10 % of the base a level, rounded UP. */
export function statsAt(t: MarkerType, level: number, base: { magazine: number; reloadTime: number }): { magazine: number; reloadTime: number } {
  const L = Math.max(1, Math.min(EQUIPMENT.upgrades.maxLevel, Math.floor(level)));
  if (t === 'paintLauncher' && EQUIPMENT.upgrades.launcherLevels) {
    let magazine = base.magazine, reloadTime = base.reloadTime;
    for (let i = 0; i < L - 1; i++) {
      const s: LevelStep | undefined = EQUIPMENT.upgrades.launcherLevels[i];
      if (s?.magazine !== undefined) magazine = s.magazine;
      if (s?.reloadTime !== undefined) reloadTime = s.reloadTime;
    }
    return { magazine, reloadTime };
  }
  const pct = 100 + EQUIPMENT.upgrades.magazinePercentPerLevel * (L - 1);
  return { magazine: Math.floor((base.magazine * pct + 99) / 100), reloadTime: base.reloadTime };
}

/** Would the next level change anything? (a level that changes nothing is never sold) */
export function nextLevelHelps(t: MarkerType, level: number, base: { magazine: number; reloadTime: number }): boolean {
  if (t === 'paintLauncher' && !EQUIPMENT.upgrades.launcherLevels) return false;
  if (level >= EQUIPMENT.upgrades.maxLevel) return false;
  const a = statsAt(t, level, base), b = statsAt(t, level + 1, base);
  return b.magazine > a.magazine || b.reloadTime < a.reloadTime;
}

// ---- WHAT CAN BE BOUGHT (prices; the economy takes the money: equipmentShop.ts) ----------------------------------------

export const nextCopyPrice = (e: EquipmentState, t: MarkerType): number | null => copyPrice(t, copiesOfType(e, t).length);
export const nextUpgradePrice = (e: EquipmentState, t: MarkerType): number | null => (e.unlocked.includes(t) ? upgradePrice(levelOf(e, t)) : null);
export const nextBerthPrice = (e: EquipmentState): number | null => berthPrice(e.facilities.berths + 1);
export const allStations = (e: EquipmentState): boolean => STATION_IDS.every((s) => e.facilities.stations[s]);

/** The first free berth (0-based) or null. */
export function freeBerth(e: EquipmentState): number | null {
  for (let b = 0; b < e.facilities.berths; b++) if (!e.copies.some((c) => c.berth === b)) return b;
  return null;
}

/** Rack a copy in a free berth (or a given one), or take it off the rack (null). Cleaning stops when it leaves. */
export function rack(e: EquipmentState, copyId: string, berth: number | null, now: number): boolean {
  const c = copyOf(e, copyId);
  if (!c) return false;
  if (berth === null) { if (c.cleaningSince !== null) stopCleaning(e, copyId, now); c.berth = null; return true; }
  if (berth < 0 || berth >= e.facilities.berths || e.copies.some((o) => o !== c && o.berth === berth)) return false;
  c.berth = berth;
  return true;
}

/** A new physical copy (after its Tokens were paid). It goes into a free berth if there is one. */
export function addCopy(e: EquipmentState, t: MarkerType): MarkerCopy {
  const c: MarkerCopy = { id: `copy-${e.nextCopy++}`, type: t, condition: C.full, berth: freeBerth(e), cleaningSince: null };
  e.copies.push(c);
  if (!e.unlocked.includes(t)) e.unlocked.push(t);
  return c;
}
