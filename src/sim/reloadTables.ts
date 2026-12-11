/* =====================================================================
   Reload tables (v0.3.75) — Joshua: "have a table with unlimited ammo
   (GDM's way)… two holders: one to discard and another to reload. They
   place it on the holder and it automatically discharges it, they lift it
   up and place on the loaded one to reload."

   A character's Rapid Gun (100 shots) no longer refills itself: when it
   is empty they go to one of THEIR OWN team's tables, set the gun on the
   DRAIN holder (the old paint drains), lift it to the FILL holder (fresh
   paint), and lift it full. Turrets and cannons keep their own reload.

   Tables:
     • one at each base (beside it, on the room's middle side)
     • two more on each team's half, by the side walls, halfway up it
     • the "Reload Table" card: placed like a unit (cost 2, 1 slot,
       120 HP — the other team can shoot it down; the fixed ones can't
       be hurt and shots fly over them)
   Each table has a SPOT where the character stands to use it, and the
   way they face there (TOTL facing: 0 = up the field, −y).
   ===================================================================== */
import { CONFIG, TEAM, type TeamId } from './config';

/** GAME TUNING. */
export const TABLES = {
  /** a table's size in tiles (wide × deep, before turning) */
  footW: 3, footH: 2,
  /** the spot: this far back from the table's near edge (room units, ~19 cm: she stands right at it; walking, her
   *  17-unit body is kept off it, so she steps in for the routine) */
  standBack: 7,
  /** close enough to the spot to start using it (room units: more than her body's radius, as walking keeps her off) */
  useRadius: 22,
  /** at the table (seconds): set the gun on the drain holder, drain, lift it across, fill, lift it up */
  routine: { place: 0.5, drain: 1.0, shift: 0.4, fill: 1.2, lift: 0.4 },
  /** walking up to a table with less than this share of the magazine left starts a reload (a full-ish gun walks by) */
  startBelow: 0.5,
  /** the AI goes to a table when empty, or when this close to one (tiles) with less than startBelow left */
  aiDetourTiles: 4,
};
export const ROUTINE_TOTAL = Object.values(TABLES.routine).reduce((a, b) => a + b, 0);

export interface ReloadTable {
  /** fixed tables: negative ids; card tables: the unit's uid */
  id: number;
  team: TeamId;
  /** footprint (tiles) and centre (room units) */
  col: number; row: number; w: number; h: number;
  x: number; y: number;
  /** the way a character faces using it, and where they stand */
  facing: number;
  spot: { x: number; y: number };
  fixed: boolean;
}

/** where the character stands for a table facing `facing` */
function spotFor(x: number, y: number, w: number, h: number, facing: number): { x: number; y: number } {
  const T = CONFIG.grid.tile, fx = Math.sin(facing), fy = -Math.cos(facing);
  // half the table's depth along the facing, then standBack more (behind it, the way they face away from)
  const half = Math.abs(fx) > 0.5 ? (w * T) / 2 : (h * T) / 2;
  return { x: x - fx * (half + TABLES.standBack), y: y - fy * (half + TABLES.standBack) };
}

export function makeTable(id: number, team: TeamId, col: number, row: number, w: number, h: number, facing: number, fixed: boolean): ReloadTable {
  const g = CONFIG.grid, x = g.originX + (col + w / 2) * g.tile, y = g.originY + (row + h / 2) * g.tile;
  return { id, team, col, row, w, h, x, y, facing, spot: spotFor(x, y, w, h, facing), fixed };
}

/**
 * The fixed tables: Team Orange's worked out from its base and half, Team Lettuce's the same turned round the
 * middle of the room (the bases already are: Orange bottom-left, Lettuce top-right).
 */
export function fixedTables(): ReloadTable[] {
  const g = CONFIG.grid, base = CONFIG.bases.find(b => b.team === TEAM.ORANGE)!;
  const W = TABLES.footW, H = TABLES.footH;
  const half = Math.floor((g.rows / 2 + g.rows) / 2);   // halfway up Orange's half
  const orange: [number, number, number, number, number][] = [
    // col, row, w, h, facing — the base table: BESIDE the base on the room's middle side (not in front: that is the
    //   base's way in and out), used facing up the field
    [base.col + base.w + 1, base.row + 1, W, H, 0],
    // by the left wall (turned: long side along the wall), used facing the wall
    [1, half - 1, H, W, -Math.PI / 2],
    // by the right wall
    [g.cols - 1 - H, half - 1, H, W, Math.PI / 2],
  ];
  const out: ReloadTable[] = [];
  let id = -1;
  for (const [c, r, w, h, f] of orange) {
    out.push(makeTable(id--, TEAM.ORANGE, c, r, w, h, f, true));
    // Lettuce: turned round the room's middle
    out.push(makeTable(id--, TEAM.LETTUCE, g.cols - c - w, g.rows - r - h, w, h, f + Math.PI, true));
  }
  return out;
}

/** a card table's own facing: used from the side toward its team's base (turned: from the side toward the room's middle) */
export function cardFacing(team: TeamId, rot: number): number {
  const along = rot % 2 === 0;
  if (team === TEAM.ORANGE) return along ? 0 : Math.PI / 2;
  return along ? Math.PI : -Math.PI / 2;
}

/** The nearest of `tables` (one team's) to (x, y), by its spot, or null. */
export function nearestTable(tables: readonly ReloadTable[], x: number, y: number): ReloadTable | null {
  let best: ReloadTable | null = null, bd = Infinity;
  for (const t of tables) { const d = Math.hypot(t.spot.x - x, t.spot.y - y); if (d < bd) { bd = d; best = t; } }
  return best;
}

/** Where in the routine `t` seconds is: its step and how far through it (0..1). */
export function routineStep(t: number): { step: keyof typeof TABLES.routine | 'done'; k: number } {
  let from = 0;
  for (const [step, len] of Object.entries(TABLES.routine) as [keyof typeof TABLES.routine, number][]) {
    if (t < from + len) return { step, k: (t - from) / len };
    from += len;
  }
  return { step: 'done', k: 1 };
}

/** Push a round body out of a table's footprint (it slides along it). */
export function pushOutOfTable(t: ReloadTable, c: { x: number; y: number; r: number }): void {
  const g = CONFIG.grid, l = g.originX + t.col * g.tile, tp = g.originY + t.row * g.tile, r = l + t.w * g.tile, b = tp + t.h * g.tile;
  const nx = Math.max(l, Math.min(c.x, r)), ny = Math.max(tp, Math.min(c.y, b));
  let dx = c.x - nx, dy = c.y - ny;
  const d = Math.hypot(dx, dy);
  if (d >= c.r) return;
  if (d < 1e-6) {   // centre inside: out the nearest side
    const opts: [number, number, number][] = [[c.x - l, l - c.r, c.y], [r - c.x, r + c.r, c.y], [c.y - tp, c.x, tp - c.r], [b - c.y, c.x, b + c.r]];
    opts.sort((a, z) => a[0] - z[0]);
    c.x = opts[0][1]; c.y = opts[0][2];
    return;
  }
  dx /= d; dy /= d;
  c.x = nx + dx * c.r; c.y = ny + dy * c.r;
}
