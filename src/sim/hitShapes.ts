/* =====================================================================
   Hit shapes (v0.3.43) — shots and bodies follow the unit's real shape.

   Before: a unit was hit (and walked into) only on its floor tiles (2 × 2
   turret, 3 × 3 cannon). The bases fill those tiles (92–96 %), but the
   TURNING parts stick out: the Rapid Turret's barrel reaches 21 units from
   its centre (its tiles stop at 14), the Cannon's barrel + muzzle about 29
   (tiles stop at 21) — shots flew through the barrel and you could walk
   through it.

   Now each unit's head is a set of rectangles seen from above, taken from
   the model in src/render/equipmentView.ts (build()), turning with the
   unit's aim (Equip.facing). The floor tiles still count as before (the
   base); these add the head and barrel. A test checks the numbers against
   the real model so they can't drift apart.

   Seen from above only: height doesn't count. Cannon shells fly over
   everything and still only hit where they land.

   Head-local axes (as in the model): x = right, z = forward is −z (the
   barrel points along −z). World: x = x, y = the model's z.
   ===================================================================== */
import { CONFIG } from './config';

/** A rectangle in head-local room units (x right, z with −z = where the barrel points). */
export interface Part { x0: number; x1: number; z0: number; z1: number }

/** Something with a head: where it stands, its footprint, kind and aim. */
export interface HasHead { kind: string; x: number; y: number; w: number; h: number; facing: number }

/** Cannon barrel tilt (gun.rotation.x in the model): seen from above it looks shorter by cos. */
const CANNON_TILT = 0.42;

/**
 * The turning parts of a unit, seen from above (empty for units that don't
 * turn — their base fills the floor tiles already). Numbers mirror build().
 */
export function headParts(kind: string, w: number, h: number): Part[] {
  const T = CONFIG.grid.tile, W = w * T, H = h * T;
  if (kind === 'rapidGunTurret') {
    const s = W * 0.62;                               // head box scale
    const hx = 0.55 * s / 2, hz = 0.62 * s / 2;        // head box half sizes
    const br = 0.07 * W * 0.55;                        // barrel radius
    return [
      { x0: -hx, x1: hx, z0: -hz, z1: hz },            // head
      { x0: -br, x1: br, z0: -21, z1: -3 }             // barrel: 18 long, centred 12 ahead
    ];
  }
  if (kind === 'cannon') {
    // tipped up: lengths look shorter by cos, and the round sides reach a bit further by r·sin
    const c = Math.cos(CANNON_TILT), sn = Math.sin(CANNON_TILT);
    const br = 0.56 * 13, mr = 0.66 * 13;              // barrel / muzzle radius
    return [
      { x0: -0.25 * W, x1: 0.25 * W, z0: -0.23 * H, z1: 0.23 * H },   // carriage
      { x0: -0.28 * W, x1: 0.28 * W, z0: -6, z1: 6 },                 // hub
      { x0: -br, x1: br, z0: -29 * c - br * sn, z1: 5 * c + br * sn }, // barrel (34 long, centred 12 ahead, tipped up)
      { x0: -mr, x1: mr, z0: -32 * c - mr * sn, z1: -26 * c + mr * sn } // muzzle ring
    ];
  }
  return [];
}

/** How far a unit's shape reaches from its centre (cheap first check). */
export function reach(e: HasHead): number {
  let r = Math.hypot(e.w, e.h) * CONFIG.grid.tile / 2;
  for (const p of headParts(e.kind, e.w, e.h)) r = Math.max(r, Math.hypot(Math.max(-p.x0, p.x1), Math.max(-p.z0, p.z1)));
  return r;
}

/** A world point in the unit's head-local frame. */
function toLocal(e: HasHead, x: number, y: number): { lx: number; lz: number } {
  // world = (lx cos f − lz sin f, lx sin f + lz cos f)  →  invert the rotation
  const dx = x - e.x, dy = y - e.y, c = Math.cos(e.facing), s = Math.sin(e.facing);
  return { lx: dx * c + dy * s, lz: -dx * s + dy * c };
}
/** A head-local point back in the world. */
export function toWorld(e: HasHead, lx: number, lz: number): { x: number; y: number } {
  const c = Math.cos(e.facing), s = Math.sin(e.facing);
  return { x: e.x + lx * c - lz * s, y: e.y + lx * s + lz * c };
}

/**
 * Where along the segment a→b (0..1) it first touches the unit's head, or
 * null. `pad` grows every part (the shot's own size).
 */
export function segmentHitsHead(e: HasHead, ax: number, ay: number, bx: number, by: number, pad = 0): number | null {
  const parts = headParts(e.kind, e.w, e.h);
  if (!parts.length) return null;
  const a = toLocal(e, ax, ay), b = toLocal(e, bx, by);
  const dx = b.lx - a.lx, dz = b.lz - a.lz;
  let best: number | null = null;
  for (const p of parts) {
    // slab test against the padded rectangle
    let t0 = 0, t1 = 1, ok = true;
    for (const [o, d, lo, hi] of [[a.lx, dx, p.x0 - pad, p.x1 + pad], [a.lz, dz, p.z0 - pad, p.z1 + pad]] as const) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { ok = false; break; } continue; }
      let u = (lo - o) / d, v = (hi - o) / d;
      if (u > v) [u, v] = [v, u];
      t0 = Math.max(t0, u); t1 = Math.min(t1, v);
      if (t0 > t1) { ok = false; break; }
    }
    if (ok && (best === null || t0 < best)) best = t0;
  }
  return best;
}

/** Push a round body (x, y, r) out of the unit's head parts (slides along them). */
export function pushOutOfHead(e: HasHead, c: { x: number; y: number; r: number }): void {
  for (const p of headParts(e.kind, e.w, e.h)) {
    const l = toLocal(e, c.x, c.y);
    const nx = Math.max(p.x0, Math.min(l.lx, p.x1)), nz = Math.max(p.z0, Math.min(l.lz, p.z1));
    let dx = l.lx - nx, dz = l.lz - nz;
    const d = Math.hypot(dx, dz);
    if (d >= c.r) continue;
    let ox: number, oz: number;
    if (d < 1e-6) {                                   // centre inside: out through the nearest side
      const opts: [number, number, number][] = [[l.lx - p.x0, p.x0 - c.r, l.lz], [p.x1 - l.lx, p.x1 + c.r, l.lz], [l.lz - p.z0, l.lx, p.z0 - c.r], [p.z1 - l.lz, l.lx, p.z1 + c.r]];
      opts.sort((a, z) => a[0] - z[0]);
      [, ox, oz] = opts[0];
    } else { dx /= d; dz /= d; ox = nx + dx * c.r; oz = nz + dz * c.r; }
    const w = toWorld(e, ox, oz);
    c.x = w.x; c.y = w.y;
  }
}

/** Outline corners of every head part in the world (the dev "show hit outlines" view). */
export function headOutline(e: HasHead): { x: number; y: number }[][] {
  return headParts(e.kind, e.w, e.h).map(p => [
    toWorld(e, p.x0, p.z0), toWorld(e, p.x1, p.z0), toWorld(e, p.x1, p.z1), toWorld(e, p.x0, p.z1)
  ]);
}
