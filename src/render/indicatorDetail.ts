/* =====================================================================
   Indicator detail tiers (v0.3.46, Option D).

   How much detail an HP bar / ammo ring / floating number shows depends on
   how big ONE arena tile looks on screen at that spot (CSS px) — not on the
   zoom number — so it works on any phone, tablet, orientation or camera tilt.

     0 FIT / DISTANT : thin bar, no heart, no %, thin ring
     1 NORMAL        : medium bar, small heart, thin-medium ring
     2 CLOSE-UP      : bigger bar (capped), heart, % in the middle

   Every bar in the same tier has EXACTLY the same width, height, border,
   corner radius, heart and font size; the piece's size only decides WHERE
   the bar sits. Hysteresis (different up / down thresholds) stops a bar
   from flickering between two tiers at the boundary.
   ===================================================================== */

export type Tier = 0 | 1 | 2;

/** Tile size on screen (CSS px) to go UP into a tier, and to drop back DOWN out of it. */
export const TIER_UP = [0, 7.5, 17] as const;
export const TIER_DOWN = [0, 6.5, 15] as const;

/** Bar look per tier (CSS px). `pct` = room for the % inside. */
export const BAR = [
  { w: 22, h: 3, border: 1, radius: 1.5, heart: 0, font: 0 },
  { w: 32, h: 5, border: 1, radius: 2, heart: 7, font: 0 },
  { w: 44, h: 10, border: 1, radius: 2.5, heart: 10, font: 8.5 },
] as const;
/** Same bar when "Percentages: Always" asks for text in the NORMAL tier. */
export const BAR_NORMAL_PCT = { w: 36, h: 9, border: 1, radius: 2.5, heart: 8, font: 7.5 } as const;

/** Ring band width on screen (CSS px) per tier — capped, so max zoom never makes it fat. */
export const RING_PX = [1.6, 2.4, 3.2] as const;

/** Floating numbers: size per tier (× the player's text size setting). */
export const NUMBER_SCALE = [0.62, 0.82, 1] as const;

/** Next tier for a tile size, given the current one (with hysteresis). */
export function nextTier(cur: Tier, tilePx: number): Tier {
  let t = cur;
  while (t < 2 && tilePx >= TIER_UP[t + 1]) t = (t + 1) as Tier;
  while (t > 0 && tilePx < TIER_DOWN[t]) t = (t - 1) as Tier;
  return t;
}

/** Remembers each thing's tier between frames (keyed by any id). */
export class TierMemory {
  private m = new Map<string | number, Tier>();
  get(key: string | number, tilePx: number, fallback: Tier = 1): Tier {
    const t = nextTier(this.m.get(key) ?? startTier(tilePx, fallback), tilePx);
    this.m.set(key, t);
    return t;
  }
  forget(keep: Set<string | number>): void { for (const k of this.m.keys()) if (!keep.has(k)) this.m.delete(k); }
  clear(): void { this.m.clear(); }
}

function startTier(tilePx: number, _fallback: Tier): Tier {
  return tilePx >= TIER_UP[2] ? 2 : tilePx >= TIER_UP[1] ? 1 : 0;
}

/** Do two screen rectangles overlap, and by how much of `a`'s area (0..1)? */
export function overlapFrac(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / Math.max(1, a.w * a.h);
}
export interface Rect { x: number; y: number; w: number; h: number }
