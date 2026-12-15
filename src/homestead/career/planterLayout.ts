/* =====================================================================
   homestead/career/planterLayout.ts — WHERE A PLANTER MAY STAND (v0.3.124, Trello 03.10 "buildable smart planters").

   Pure geometry, no three.js and no page (tests/careerPlanters.test.ts calls it directly). A planter is a box on the
   ground: its middle (world metres), its size's length and width (economyConfig.ts ECONOMY.planters) and its turn
   (radians round the up axis; 0: its length along x). The rules a placement must keep, in the Homestead's residential
   plot (homesteadLayout.ts PLOT, 40 × 40 m round the house; the developed farm sections later):
     • wholly inside the plot, FENCE_CLEAR inside its fence;
     • off the house and its doors (HOUSE_CLEAR round the house's walls), the porch's path to the gate (PATH_CLEAR either
       side of it) and the orange trees' trunks (TREE_CLEAR round each);
     • ACCESS apart from every other planter (room for whoever works it to stand and pass), and clear of the bots' docks.
   It also says where someone stands to work a planter (`workSpot`) and where the bots rest (`dockSpot`).
   ===================================================================== */
import { ECONOMY, planterDef, type PlanterSize } from '../../career/economyConfig';
import { PLOT, at } from '../world/homestead/homesteadLayout';

/** GAME TUNING (metres): the clearances a placement keeps. */
export const PLACE = Object.freeze({
  FENCE_CLEAR: 0.9,
  HOUSE_CLEAR: 1.6,
  PATH_CLEAR: 0.9,
  TREE_CLEAR: 1.0,
  /** between two planters: room to stand and pass */
  ACCESS: 0.9,
  /** round each bot dock */
  DOCK_CLEAR: 0.8,
  /** a dragged planter's middle snaps to this grid, and its turn to this step (radians) */
  SNAP: 0.25,
  TURN: Math.PI / 4,
});

/** The house's footprint (blueprint 0..16 × 0..10, homesteadLayout.ts W and D). */
const HOUSE = { x0: 0, z0: 0, x1: 16, z1: 10 } as const;

/** A box on the ground: its middle, half its length and width in its own frame, and its turn. */
export interface Footprint { cx: number; cz: number; hx: number; hz: number; yaw: number }

/** A planter's footprint (its size's length and width; world metres). */
export function footprint(size: PlanterSize, x: number, z: number, yaw: number, grow = 0): Footprint {
  const d = planterDef(size);
  return { cx: x, cz: z, hx: d.w / 2 + grow, hz: d.d / 2 + grow, yaw };
}

/**
 * Its local axes in the world (three.js turns by `rotation.y = yaw`: local +x goes to (cos, −sin), local +z to (sin, cos)).
 */
export function axes(yaw: number): { ux: number; uz: number; vx: number; vz: number } {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { ux: c, uz: -s, vx: s, vz: c };
}

/** A local point (along its length lx, across it lz) in the world. */
export function toWorld(f: Pick<Footprint, 'cx' | 'cz' | 'yaw'>, lx: number, lz: number): { x: number; z: number } {
  const a = axes(f.yaw);
  return { x: f.cx + a.ux * lx + a.vx * lz, z: f.cz + a.uz * lx + a.vz * lz };
}

/** Its four corners (world). */
export function corners(f: Footprint): { x: number; z: number }[] {
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => toWorld(f, sx * f.hx, sz * f.hz));
}

/** Do two turned boxes overlap (separating axes)? */
export function overlaps(a: Footprint, b: Footprint): boolean {
  const ca = corners(a), cb = corners(b);
  for (const f of [a, b]) {
    const ax = axes(f.yaw);
    for (const [nx, nz] of [[ax.ux, ax.uz], [ax.vx, ax.vz]]) {
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const p of ca) { const d = p.x * nx + p.z * nz; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
      for (const p of cb) { const d = p.x * nx + p.z * nz; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
      if (a1 <= b0 || b1 <= a0) return false;
    }
  }
  return true;
}

/** Is a point inside a box (grown by `grow`)? */
export function inside(f: Footprint, x: number, z: number, grow = 0): boolean {
  const a = axes(f.yaw), dx = x - f.cx, dz = z - f.cz;
  return Math.abs(dx * a.ux + dz * a.uz) <= f.hx + grow && Math.abs(dx * a.vx + dz * a.vz) <= f.hz + grow;
}

/** An upright box from blueprint corners (world). */
function rectBox(x0: number, z0: number, x1: number, z1: number, grow = 0): Footprint {
  const a = at(x0, z0), b = at(x1, z1);
  return { cx: (a.x + b.x) / 2, cz: (a.z + b.z) / 2, hx: Math.abs(b.x - a.x) / 2 + grow, hz: Math.abs(b.z - a.z) / 2 + grow, yaw: 0 };
}

/** THE PLACES A PLANTER MAY NOT TOUCH (world boxes; trees as small boxes grown by their clearance). */
export function keepOut(): Footprint[] {
  const out: Footprint[] = [rectBox(HOUSE.x0, HOUSE.z0, HOUSE.x1, HOUSE.z1, PLACE.HOUSE_CLEAR)];
  // (the porch's path to the gate, and the gate's own width)
  out.push(rectBox(PLOT.path[0], HOUSE.z1, PLOT.path[1], PLOT.z1, PLACE.PATH_CLEAR));
  out.push(rectBox(PLOT.gate[0], PLOT.z1 - 2, PLOT.gate[1], PLOT.z1));
  for (const [x, z] of PLOT.trees) out.push(rectBox(x, z, x, z, 0.2 + PLACE.TREE_CLEAR));
  for (let i = 0; i < ECONOMY.bots.prices.length; i++) { const d = dockSpot(i); out.push({ cx: d.x, cz: d.z, hx: PLACE.DOCK_CLEAR, hz: PLACE.DOCK_CLEAR, yaw: 0 }); }
  return out;
}

/** The area planters may stand in (world): the residential plot inside its fence. */
export function placeArea(): { x0: number; z0: number; x1: number; z1: number } {
  const a = at(PLOT.x0, PLOT.z0), b = at(PLOT.x1, PLOT.z1);
  return { x0: a.x + PLACE.FENCE_CLEAR, z0: a.z + PLACE.FENCE_CLEAR, x1: b.x - PLACE.FENCE_CLEAR, z1: b.z - PLACE.FENCE_CLEAR };
}

/** Where the bots rest (world): a row by the house's south-west corner, on the lawn west of the path. */
export function dockSpot(i: number): { x: number; z: number } {
  const p = at(-1.6 - (i % 4) * 1.0, HOUSE.z1 + 1.2 + Math.floor(i / 4) * 1.0);
  return { x: p.x, z: p.z };
}

export type PlaceWhy = 'ok' | 'outside' | 'house' | 'path' | 'tree' | 'dock' | 'planter';
const WHY_TEXT: Record<PlaceWhy, string> = {
  ok: 'Fits here', outside: 'Inside the fence, please', house: 'Too close to the house', path: 'Keep the path clear',
  tree: 'Too close to a tree', dock: 'Too close to the bot dock', planter: 'Too close to another planter',
};
export const whyText = (w: PlaceWhy): string => WHY_TEXT[w];

/**
 * Can a planter of `size` stand at (x, z) turned `yaw`, among `others` (the farm's planters, the one being moved left
 * out)? Returns 'ok' or the first rule it breaks.
 */
export function canPlace(size: PlanterSize, x: number, z: number, yaw: number, others: readonly { id: string; size: PlanterSize; x: number; z: number; yaw: number }[], skip: string | null = null): PlaceWhy {
  const f = footprint(size, x, z, yaw), area = placeArea();
  for (const c of corners(f)) if (c.x < area.x0 || c.x > area.x1 || c.z < area.z0 || c.z > area.z1) return 'outside';
  const keep = keepOut();
  if (overlaps(f, keep[0])) return 'house';
  if (overlaps(f, keep[1]) || overlaps(f, keep[2])) return 'path';
  const trees = PLOT.trees.length;
  for (let i = 3; i < 3 + trees; i++) if (overlaps(f, keep[i])) return 'tree';
  for (let i = 3 + trees; i < keep.length; i++) if (overlaps(f, keep[i])) return 'dock';
  const grown = footprint(size, x, z, yaw, PLACE.ACCESS);
  for (const o of others) if (o.id !== skip && overlaps(grown, footprint(o.size, o.x, o.z, o.yaw))) return 'planter';
  return 'ok';
}

/** A dragged point snapped to the placement grid. */
export const snap = (v: number): number => Math.round(v / PLACE.SNAP) * PLACE.SNAP;
/** A turn snapped to the turning step, kept in [0, 2π). */
export function snapTurn(yaw: number): number {
  const s = Math.round(yaw / PLACE.TURN) * PLACE.TURN, full = Math.PI * 2;
  return ((s % full) + full) % full;
}

/**
 * Where someone stands to work a planter, and the soil they reach for: beside one of its long sides, `standOff` out
 * (the side nearer `from`, when given), reaching `reachIn` in over its frame.
 */
export function workSpot(p: { size: PlanterSize; x: number; z: number; yaw: number }, standOff: number, reachIn: number, from?: { x: number; z: number }): { spot: { x: number; z: number }; at: { x: number; z: number } } {
  const f = footprint(p.size, p.x, p.z, p.yaw);
  const sides = [-1, 1].map((s) => ({ spot: toWorld(f, 0, s * (f.hz + standOff)), at: toWorld(f, 0, s * (f.hz - reachIn)) }));
  // (no `from`: the side toward the house, the smaller z, as the beds were worked before)
  if (!from) return sides[0].spot.z <= sides[1].spot.z ? sides[0] : sides[1];
  const d = (s: { spot: { x: number; z: number } }) => Math.hypot(s.spot.x - from.x, s.spot.z - from.z);
  return d(sides[0]) <= d(sides[1]) ? sides[0] : sides[1];
}
