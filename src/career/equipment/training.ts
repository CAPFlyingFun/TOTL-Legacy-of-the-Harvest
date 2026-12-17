/* =====================================================================
   career/equipment/training.ts — MINI PAINT TRAINING: THE RULES, THE SCORES, THE RECORDS (v0.3.130, Trello 03.12 §7).

   The workshop's indoor stations, as numbers (the playing itself is the Homestead's: homestead/career/training*):
     PRECISION RANGE  10 targets at distances set by the marker's own effective range (30–90 % of it), 30 shots; the
                      score is the targets painted, the time breaks ties.
     COVERAGE PAD     a 6 × 6-tile pad of 1-HP tiles to paint completely; the score is the shots used against a PAR made
                      for the marker (its tiles per shot: its effective ATK along its line, or its splash square).
     TIMED RUN        gates and six targets; the score is the time plus 5 s for each target missed.
     FULL COURSE      the three in one run (once the course is built), time plus penalties.
   Free and unlimited once a station is bought. No League money and no wear. Personal bests are kept per station and per
   marker type (with the marker's condition and level, for fair comparison); the one-time Bronze / Silver / Gold Shards
   come from equipmentShop.ts earnAchievement (each tier once a career).
   The tiers and pars here are a FIRST PROPOSAL for Joshua's review (equipmentConfig.ts EQUIPMENT.training).
   ===================================================================== */
import { CONFIG, WEAPONS } from '../../sim/config';
import { EQUIPMENT, type MarkerType, type StationId } from './equipmentConfig';
import type { EquipmentState } from './equipment';

const TR = EQUIPMENT.training;
export type CourseId = StationId | 'course';

/** A tile's width in metres (the arena's tile: 14 room units, 36.5 units a metre). */
export const TILE_M = CONFIG.grid.tile / 36.5;
/** A marker's effective range in metres. */
export const rangeM = (t: MarkerType): number => (WEAPONS[t]?.range ?? 20) * TILE_M;

/** The Precision Range's target distances (metres) for a marker: evenly from 30 % to 90 % of its range. */
export function precisionDistances(t: MarkerType): number[] {
  const r = rangeM(t), n = TR.precision.targets;
  return Array.from({ length: n }, (_, i) => +(r * (TR.precision.near + ((TR.precision.far - TR.precision.near) * i) / (n - 1))).toFixed(2));
}

/** Tiles one shot of this marker paints on fresh 1-HP tiles (its splash square, or its effective ATK along its line). */
export function tilesPerShot(t: MarkerType, paintAtkLevel = 1): number {
  const w = WEAPONS[t];
  if (!w) return 1;
  // v0.3.132 a round's paint on fresh 1-HP tiles: an area burst its square; a straight shot its ATK along its line (a 0.5
  //   ATK shot is half a tile), each pellet of a Scatter round the same
  const atk = Math.max(0.01, w.atk + paintAtkLevel - 1);
  if (w.area) return w.area ** 2;
  const per = w.splash > 0 ? Math.max(atk, (2 * w.splash + 1) ** 2) : atk;
  return per * Math.max(1, w.pellets ?? 1);
}

/** The Coverage Pad's par in shots for a marker. */
export const coveragePar = (t: MarkerType, paintAtkLevel = 1): number => Math.ceil((TR.coverage.size ** 2) / tilesPerShot(t, paintAtkLevel));

/** One attempt's result. `seconds`: time taken (penalties not added). */
export interface Attempt { course: CourseId; marker: MarkerType; hits?: number; shots?: number; seconds: number; missed?: number; level: number; condition: number; paintAtkLevel?: number }

/** The tier an attempt reached: 0 none, 1 Bronze, 2 Silver, 3 Gold. */
export function tierOf(a: Attempt): number {
  switch (a.course) {
    case 'precision': return TR.precision.tiers.filter((n) => (a.hits ?? 0) >= n).length;
    case 'coverage': {
      if (a.shots === undefined) return 0;   // (not finished: the pad not fully painted)
      const par = coveragePar(a.marker, a.paintAtkLevel);
      return TR.coverage.over.filter((o) => a.shots! <= par + o).length;
    }
    case 'timedRun': return TR.timedRun.tiers.filter((s) => scoreSeconds(a) <= s).length;
    case 'course': return TR.course.tiers.filter((s) => scoreSeconds(a) <= s).length;
  }
}

/** Time plus penalties (timed run, course). */
export const scoreSeconds = (a: Attempt): number =>
  a.seconds + (a.missed ?? 0) * (a.course === 'course' ? TR.course.penaltySeconds : TR.timedRun.penaltySeconds);

/** Is `a` better than `b`? (precision: more hits, then quicker; coverage: fewer shots, then quicker; runs: lower score) */
export function better(a: Attempt, b: Attempt | undefined): boolean {
  if (!b) return true;
  if (a.course === 'precision') return (a.hits ?? 0) > (b.hits ?? 0) || ((a.hits ?? 0) === (b.hits ?? 0) && a.seconds < b.seconds);
  if (a.course === 'coverage') {
    if (a.shots === undefined) return false;
    if (b.shots === undefined) return true;
    return a.shots < b.shots || (a.shots === b.shots && a.seconds < b.seconds);
  }
  return scoreSeconds(a) < scoreSeconds(b);
}

/** The personal bests (in the equipment state), by `course|marker`. */
export type Records = Record<string, Attempt>;
export const recordKey = (course: CourseId, marker: MarkerType): string => `${course}|${marker}`;
export function recordsOf(e: EquipmentState): Records {
  if (!e.records || typeof e.records !== 'object') e.records = {};
  return e.records as Records;
}

/** Keep an attempt if it is a personal best. Returns whether it was. */
export function keepRecord(e: EquipmentState, a: Attempt): boolean {
  const r = recordsOf(e), k = recordKey(a.course, a.marker);
  if (!better(a, r[k])) return false;
  r[k] = { ...a };
  return true;
}
