/* =====================================================================
   Human characters — the pure arithmetic (no Three.js, no page).
   ---------------------------------------------------------------------
   Everything here is plain numbers so Vitest can check it directly:

     • paceFor        which movement clip (idle, walk, jog, run, sprint) a
                      ground speed plays, and how fast to play it so the
                      feet keep their place on the ground
     • bodyYaw        where the LEGS point when the character walks one
                      way and aims another (strafe, backpedal), with the
                      upper body turning the rest of the way to the aim
     • LodChooser     near or far model, with a gap between the two
                      switch points so it never flickers at the border
     • teamPalette    team → palette (Team Orange = Bright Orange,
                      Team Lettuce = Neon Green), kept apart from the
                      character, outfit, weapon and belly
     • bellyWeights   which two belly keys a belly % sits between

   Units: METRES and SECONDS here. The battlefield works in room units
   (1 tile = 14); `UNITS_PER_METRE` converts.
   ===================================================================== */

/** Mary is drawn as tall as the robot commander (62 room units); John keeps his own 1.76 m on the same scale. */
export const HUMAN_MODEL_HEIGHT_UNITS = 62;
/** Mary's height in the export (metres). */
export const MARY_HEIGHT_M = 1.7;
/** Room units per metre for the human characters (62 / 1.70 = 36.5). */
export const UNITS_PER_METRE = HUMAN_MODEL_HEIGHT_UNITS / MARY_HEIGHT_M;

/** The movement clips and the ground speed each was made at (metres a second: the export's README). */
export const PACES = [
  { name: 'idle', speed: 0 },
  { name: 'walk', speed: 1.1 },
  { name: 'jog', speed: 2.64 },
  { name: 'run', speed: 4.18 },
  { name: 'sprint', speed: 6.05 },
] as const;
export type PaceName = (typeof PACES)[number]['name'];

/** Below this ground speed (m/s) the character stands (idle). */
export const STAND_BELOW = 0.25;
/** A clip is never played slower or faster than this share of its own speed (outside it the feet would look wrong). */
export const TIME_SCALE_RANGE = [0.4, 2.0] as const;   // (v0.3.60: wider, so her feet keep up with her: was 0.55-1.75)

/**
 * Which clip a ground speed plays, and its time scale. Each pace covers the
 * speeds nearest it (the switch is half way between two paces), and is played
 * at speed / its own speed so the feet do not slide.
 */
export function paceFor(speed: number): { name: PaceName; timeScale: number } {
  const s = Math.max(0, speed);
  if (s < STAND_BELOW) return { name: 'idle', timeScale: 1 };
  let best: (typeof PACES)[number] = PACES[1];
  for (let i = 1; i < PACES.length; i++) {
    const p = PACES[i], next = PACES[i + 1];
    best = p;
    if (!next || s < (p.speed + next.speed) / 2) break;
  }
  const ts = s / best.speed;
  return { name: best.name, timeScale: Math.min(TIME_SCALE_RANGE[1], Math.max(TIME_SCALE_RANGE[0], ts)) };
}

/**
 * v0.3.60 the pace with a dead band: she keeps the clip she is on until her speed is clearly past the line between it
 * and the next (PACE_STICK of the line), so she doesn't flip between two clips (each flip blends her feet: a slide).
 */
export const PACE_STICK = 0.15;
export function paceForSticky(speed: number, current: PaceName | null): { name: PaceName; timeScale: number } {
  const fresh = paceFor(speed);
  if (!current || current === fresh.name || current === 'idle' || fresh.name === 'idle') return fresh;
  const i = PACES.findIndex(p => p.name === current), j = PACES.findIndex(p => p.name === fresh.name);
  if (Math.abs(i - j) !== 1) return fresh;
  const line = (PACES[Math.min(i, j)].speed + PACES[Math.max(i, j)].speed) / 2;
  if (Math.abs(speed - line) > line * PACE_STICK) return fresh;
  const ts = speed / PACES[i].speed;
  return { name: current, timeScale: Math.min(TIME_SCALE_RANGE[1], Math.max(TIME_SCALE_RANGE[0], ts)) };
}

/** Wrap an angle to (-PI, PI]. */
export function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** The most the upper body (spine, chest) twists away from the legs, radians (70 degrees). */
export const TWIST_MOST = (70 * Math.PI) / 180;
/** Moving more than this far from the aim (radians, 110 degrees) the character BACKPEDALS (walks backwards, still aiming). */
export const BACKPEDAL_FROM = (110 * Math.PI) / 180;

/**
 * Where the legs point, given the aim (the way the shots go: TOTL's `facing`)
 * and the way the character is moving (null standing). Angles are TOTL's
 * facing angles (0 = up the field). Returns the legs' facing, whether the
 * movement clip plays backwards (backpedal), and the twist the upper body
 * adds to reach the aim (legs + twist = aim, the twist at most TWIST_MOST).
 */
export function bodyYaw(aim: number, move: number | null): { legs: number; backwards: boolean; twist: number } {
  if (move === null) return { legs: aim, backwards: false, twist: 0 };
  const rel = wrapAngle(move - aim);
  if (Math.abs(rel) > BACKPEDAL_FROM) {
    // walking away from the aim: the legs face the aim's side, played backwards
    const legs = wrapAngle(move + Math.PI);
    const twist = clampTwist(wrapAngle(aim - legs));
    return { legs: wrapAngle(aim - twist), backwards: true, twist };
  }
  // forwards or sideways: the legs go the way she moves, as far as the twist allows
  const twist = clampTwist(wrapAngle(aim - move));
  return { legs: wrapAngle(aim - twist), backwards: false, twist };
}
function clampTwist(t: number): number { return Math.max(-TWIST_MOST, Math.min(TWIST_MOST, t)); }

/**
 * NEAR OR FAR MODEL by how big a metre of the character is on screen
 * (pixels). Near from `nearAt` up, far from `farAt` down, the last choice kept
 * between (so a camera resting on the border does not flicker the model).
 */
export class LodChooser {
  near = true;
  constructor(readonly nearAt = 44, readonly farAt = 34) {}
  choose(pixelsPerMetre: number): boolean {
    if (this.near && pixelsPerMetre < this.farAt) this.near = false;
    else if (!this.near && pixelsPerMetre > this.nearAt) this.near = true;
    return this.near;
  }
}

/** The nine shared palettes (the same as GDM's and the export's palettes.json): the accent colour each wears. */
export const HUMAN_PALETTES = {
  electricBlue: { name: 'Electric Blue', accent: '#1a6dff' },
  brightOrange: { name: 'Bright Orange', accent: '#ff7a00' },
  red: { name: 'Red', accent: '#e0141c' },
  neonGreen: { name: 'Neon Green', accent: '#39ff14' },
  hunterGreen: { name: 'Hunter Green', accent: '#3a6b42' },
  purple: { name: 'Purple', accent: '#8b3dff' },
  gold: { name: 'Gold', accent: '#e0a92a' },
  whiteSilver: { name: 'White / Silver', accent: '#dde2ea' },
  blackStealth: { name: 'Black / Stealth', accent: '#3b3e46' },
} as const;
export type HumanPalette = keyof typeof HUMAN_PALETTES;

/**
 * A team's palette (Joshua, 2026-12-09: Bright Orange for Team Orange, Neon
 * Green for Team Lettuce). Only the TEAM decides it: never the character,
 * outfit, weapon or belly. Team ids are TOTL's (1 Orange, 2 Lettuce).
 */
export const TEAM_PALETTE: Record<number, HumanPalette> = { 1: 'brightOrange', 2: 'neonGreen' };
export function teamPalette(team: number): HumanPalette {
  return TEAM_PALETTE[team] ?? 'electricBlue';
}

/**
 * The two belly keys a belly % sits between and the weight of each (each
 * morph target is the whole change at its key, so a blend of the two is the
 * shape between). `keys` sorted, starting at the base (0 %).
 */
export function bellyWeights(keys: readonly number[], belly: number): { key: number; weight: number }[] {
  if (keys.length < 2) return [];
  const b = Math.max(keys[0], Math.min(keys[keys.length - 1], belly));
  for (let i = 0; i < keys.length - 1; i++) {
    const lo = keys[i], hi = keys[i + 1];
    if (b < lo || b > hi) continue;
    const t = (b - lo) / (hi - lo);
    const out: { key: number; weight: number }[] = [];
    if (i > 0 && t < 1) out.push({ key: lo, weight: 1 - t });
    if (t > 0) out.push({ key: hi, weight: t });
    return out;
  }
  return [];
}

/** Of the clip sets taken at these bellies, the one nearest `belly` (Mary's walk at 0, 100 and 200 %). */
export function nearestClipBelly(clipBellies: readonly number[], belly: number): number {
  return clipBellies.reduce((best, k) => (Math.abs(k - belly) < Math.abs(best - belly) ? k : best), clipBellies[0] ?? 0);
}

/**
 * The weapon's RELOAD as hand moves, from the sim's reload progress (0..1):
 * which stage the support hand is in and how far through it. The stages:
 * to the magazine, down to the belt with the old one, at the belt, back up
 * with the new one, home to the foregrip.
 */
export const RELOAD_STAGES = [
  { name: 'toMag', until: 0.14 },
  { name: 'toBelt', until: 0.34 },
  { name: 'atBelt', until: 0.52 },
  { name: 'toWell', until: 0.74 },
  { name: 'seat', until: 0.86 },
  { name: 'home', until: 1 },
] as const;
export type ReloadStage = (typeof RELOAD_STAGES)[number]['name'];
export function reloadStage(progress: number): { stage: ReloadStage; t: number } {
  const p = Math.max(0, Math.min(1, progress));
  let from = 0;
  for (const s of RELOAD_STAGES) {
    if (p <= s.until) return { stage: s.name, t: s.until > from ? (p - from) / (s.until - from) : 1 };
    from = s.until;
  }
  return { stage: 'home', t: 1 };
}

/** Smooth step 0..1 (ease in and out). */
export function ease(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}
