/* =====================================================================
   v0.3.91 BODIES AND SOLIDS (Joshua, Phase 1: "solid collisions for HQ
   pillars, reload tables, arena walls, ground equipment and all human
   competitors… account for their actual body size and belly shape while
   remaining performance-efficient").

   A competitor's body, seen from above, is one or two circles:
     • the TORSO, round where she stands (shoulders, arms at her sides);
     • her BELLY, a second circle in front of her (only when pregnant),
       its front edge where her belly's front really is (MEASURED on the
       live body in the game, metres in front of her middle at 0, 100,
       150 and 200 %: 0.081, 0.236, 0.295, 0.353).
   The game draws them from each competitor's look (render/humanUnits.ts
   tells the sim each frame); a test or a robot keeps the torso alone.

   SOLIDS are boxes nobody walks through and no straight shot flies
   through: each HQ's four corner pillars (the canopy itself is walked
   under: v0.3.44). The tables, equipment and the other team's HQ keep
   their own checks (match.ts keepInArena).

   Everything here is a few circles and boxes: cheap enough to check every
   step for every competitor and every shot.
   ===================================================================== */
import { CONFIG } from './config';

/** room units a metre (the human scale: 62 units = 1.70 m, as characters/humanMath.ts) */
export const U = 62 / 1.7;

/** GAME TUNING (metres unless said). */
export const BODY = {
  /** the torso circle's radius: half her shoulders plus her arms at her sides */
  torso: 0.24,
  /** a male body's (a little broader) */
  torsoMale: 0.26,
  /** the belly circle's radius (its width) */
  belly: 0.17,
  /** her belly's front, metres in front of her middle, by belly % (measured: see above) */
  front: [[0, 0.081], [100, 0.236], [150, 0.295], [200, 0.353]] as [number, number][],
  /** two people kept this far apart past touching (a hair: they look touching, never inside each other) */
  gap: 0.02,
};

/** One competitor's body seen from above (room units). bellyR 0: no belly circle. */
export interface BodyShape { r: number; bellyR: number; bellyFwd: number }
export const BODY_DEFAULT: BodyShape = Object.freeze({ r: BODY.torso * U, bellyR: 0, bellyFwd: 0 });

/** Her belly's front (metres in front of her middle) at `belly` %. */
export function bellyFront(belly: number): number {
  const t = BODY.front, b = Math.max(0, Math.min(200, belly));
  for (let k = 1; k < t.length; k++) if (b <= t[k][0]) { const [b0, f0] = t[k - 1], [b1, f1] = t[k]; return f0 + (f1 - f0) * (b - b0) / (b1 - b0); }
  return t[t.length - 1][1];
}

/**
 * The body of a look: the model's base ('male' / 'female'), pregnant or not, belly %. v0.3.103 `build`: how much wider
 * its build makes its torso circle (metres: characters/appearance/appearance.ts `buildSize`; the owner: "if the body is
 * bigger or smaller the skin and collisions need to adapt"). Bodies only: no damage hitboxes change.
 */
export function bodyShapeFor(male: boolean, pregnant: boolean, belly: number, build: { readonly radius: number } | null = null): BodyShape {
  const r = ((male ? BODY.torsoMale : BODY.torso) + (build?.radius ?? 0)) * U;
  if (male || !pregnant) return { r, bellyR: 0, bellyFwd: 0 };
  const front = bellyFront(belly) * U, br = BODY.belly * U;
  // (a belly that doesn't reach past the torso circle needs no circle of its own)
  if (front <= r + 0.5) return { r, bellyR: 0, bellyFwd: 0 };
  return { r, bellyR: br, bellyFwd: front - br };
}

/** The circles of a body at (x, y) facing `facing` (TOTL: 0 = up the field, −y): [x, y, r] each. */
export function bodyCircles(x: number, y: number, facing: number, s: BodyShape): [number, number, number][] {
  const out: [number, number, number][] = [[x, y, s.r]];
  if (s.bellyR > 0) out.push([x + Math.sin(facing) * s.bellyFwd, y - Math.cos(facing) * s.bellyFwd, s.bellyR]);
  return out;
}

/** A solid box (room units). */
export interface Solid { l: number; t: number; r: number; b: number; kind: 'pillar' }

/** HQ pillars: each base's four corner pillars (11 units square, 7 in from its corners: render/models.ts createBase). */
export const PILLAR = { size: 11, inset: 7 };
export function baseSolids(bases: readonly { col: number; row: number; w: number; h: number }[]): Solid[] {
  const g = CONFIG.grid, out: Solid[] = [], hs = PILLAR.size / 2;
  for (const b of bases) {
    const cx = g.originX + (b.col + b.w / 2) * g.tile, cy = g.originY + (b.row + b.h / 2) * g.tile;
    const ox = (b.w * g.tile) / 2 - PILLAR.inset, oy = (b.h * g.tile) / 2 - PILLAR.inset;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const px = cx + sx * ox, py = cy + sy * oy;
      out.push({ l: px - hs, t: py - hs, r: px + hs, b: py + hs, kind: 'pillar' });
    }
  }
  return out;
}

/** How far to move a circle (x, y, r) to get it out of box `s` (0, 0 when clear). */
export function circleOutOfBox(x: number, y: number, r: number, s: { l: number; t: number; r: number; b: number }): [number, number] {
  const nx = Math.max(s.l, Math.min(x, s.r)), ny = Math.max(s.t, Math.min(y, s.b));
  const dx = x - nx, dy = y - ny, d = Math.hypot(dx, dy);
  if (d >= r) return [0, 0];
  if (d < 1e-6) {   // its middle inside: out through the nearest side
    const opts: [number, number, number][] = [[x - s.l + r, -1, 0], [s.r - x + r, 1, 0], [y - s.t + r, 0, -1], [s.b - y + r, 0, 1]];
    opts.sort((a, z) => a[0] - z[0]);
    return [opts[0][1] * opts[0][0], opts[0][2] * opts[0][0]];
  }
  const k = (r - d) / d;
  return [dx * k, dy * k];
}

/** Where along a→b (0..1) the segment first enters circle (cx, cy, r), or null (a start inside counts as 0). */
export function segmentHitsCircle(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, r: number): number | null {
  const dx = bx - ax, dy = by - ay, fx = ax - cx, fy = ay - cy;
  const a = dx * dx + dy * dy, c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  if (a < 1e-9) return null;
  const b = 2 * (fx * dx + fy * dy), disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : null;
}

/** Where along a→b (0..1) the segment first enters box `s` (padded), or null (a start inside counts as 0). */
export function segmentHitsBox(ax: number, ay: number, bx: number, by: number, s: { l: number; t: number; r: number; b: number }, pad = 0): number | null {
  let t0 = 0, t1 = 1;
  for (const [o, d, lo, hi] of [[ax, bx - ax, s.l - pad, s.r + pad], [ay, by - ay, s.t - pad, s.b + pad]] as const) {
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return null; continue; }
    let u0 = (lo - o) / d, u1 = (hi - o) / d;
    if (u0 > u1) [u0, u1] = [u1, u0];
    t0 = Math.max(t0, u0); t1 = Math.min(t1, u1);
    if (t0 > t1) return null;
  }
  return t0;
}
