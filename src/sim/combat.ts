/* =====================================================================
   Combat rules: projectiles that paint territory (design doc
   "Tile HP and projectile ATK").

   • A projectile carries POWER = the shooter's ATK.
   • Over its own team's tiles it flies freely.
   • Each enemy (or neutral) tile it enters costs that tile's HP from its
     power and flips to the shooter's colour (taking the shooter's tile
     HP level). If power is lower than the tile's HP, the tile keeps its
     colour with the HP that's left ("cracked") and the shot stops.
   • When power hits 0 the shot stops there and SPLASHES the 8 tiles
     around it: each takes the full ATK on its own (no piercing).
   • Base footprints are locked: they can't be painted and stop shots.

   Pure functions over a TileGrid, so they're easy to test and can be
   reused by turrets in Step 4. No page or Three.js code.
   ===================================================================== */
import { CONFIG, type TeamId } from './config';
import type { TileGrid } from './grid';

export interface TeamStats { atk: number; tileHp: number }

export interface Projectile {
  team: TeamId;
  x: number; y: number;        // world position (room units)
  dx: number; dy: number;      // unit direction
  speed: number;
  power: number;               // remaining ATK
  atk: number;                 // ATK it was fired with (for the splash)
  splash: number;              // splash radius in tiles where it stops (1 = 3x3)
  traveled: number;
  maxRange: number;
  lastCell: number;            // tile index it was last in (-1 = none yet)
  alive: boolean;
}

export interface Impact { x: number; y: number; col: number; row: number; team: TeamId; flipped: number }

const G = () => CONFIG.grid;

/** World position → tile (col,row); may be outside the grid. */
export function cellAt(x: number, y: number): { col: number; row: number } {
  const g = G();
  return { col: Math.floor((x - g.originX) / g.tile), row: Math.floor((y - g.originY) / g.tile) };
}
export function cellCenter(col: number, row: number): { x: number; y: number } {
  const g = G();
  return { x: g.originX + (col + 0.5) * g.tile, y: g.originY + (row + 0.5) * g.tile };
}

/**
 * Visit every tile a straight line passes through, in order
 * (Amanatides–Woo grid walk, so no tile is ever skipped).
 * visit(col,row) returns false to stop early.
 */
export function walkCells(x0: number, y0: number, x1: number, y1: number, visit: (col: number, row: number) => boolean): void {
  const g = G(), t = g.tile;
  let gx = (x0 - g.originX) / t, gy = (y0 - g.originY) / t;
  const ex = (x1 - g.originX) / t, ey = (y1 - g.originY) / t;
  let col = Math.floor(gx), row = Math.floor(gy);
  const endCol = Math.floor(ex), endRow = Math.floor(ey);
  const dx = ex - gx, dy = ey - gy;
  const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1;
  const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity, tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  let tMaxX = dx !== 0 ? (stepX > 0 ? Math.floor(gx) + 1 - gx : gx - Math.floor(gx)) * tDeltaX : Infinity;
  let tMaxY = dy !== 0 ? (stepY > 0 ? Math.floor(gy) + 1 - gy : gy - Math.floor(gy)) * tDeltaY : Infinity;
  for (let guard = 0; guard < 4096; guard++) {
    if (!visit(col, row)) return;
    if (col === endCol && row === endRow) return;
    if (tMaxX < tMaxY) { if (tMaxX > 1) return; col += stepX; tMaxX += tDeltaX; }
    else { if (tMaxY > 1) return; row += stepY; tMaxY += tDeltaY; }
  }
  void gx; void gy;
}

/** Hit one tile with `power`. Returns power left after it (0 = stop). */
function hitTile(grid: TileGrid, i: number, team: TeamId, power: number, stats: TeamStats): { left: number; flipped: boolean } {
  if (grid.owner[i] === team) return { left: power, flipped: false };
  const hp = grid.hp[i];
  if (power >= hp) {
    grid.setTile(i, team, stats.tileHp);
    return { left: power - hp, flipped: true };
  }
  grid.setTile(i, grid.owner[i] as TeamId, hp - power); // cracked, keeps its colour
  return { left: 0, flipped: false };
}

/** Splash the tiles around (col,row) within `radius` tiles (1 = the 8 neighbours): each takes the full ATK. */
export function splash(grid: TileGrid, locked: Uint8Array, col: number, row: number, team: TeamId, atk: number, stats: TeamStats, radius = 1): number {
  let flipped = 0;
  const R = Math.max(0, Math.floor(radius));
  for (let r = row - R; r <= row + R; r++)
    for (let c = col - R; c <= col + R; c++) {
      if ((c === col && r === row) || !grid.inBounds(c, r)) continue;
      const i = grid.index(c, r);
      if (locked[i]) continue;
      if (hitTile(grid, i, team, atk, stats).flipped) flipped++;
    }
  return flipped;
}

/**
 * Move a projectile forward by `dist`, painting as it goes.
 * Returns an Impact when it stops this step, otherwise null.
 */
export function advanceProjectile(p: Projectile, dist: number, grid: TileGrid, locked: Uint8Array, stats: TeamStats, shields?: Uint8Array): Impact | null {
  const step = Math.min(dist, p.maxRange - p.traveled);
  const nx = p.x + p.dx * step, ny = p.y + p.dy * step;
  let stop: { col: number; row: number } | null = null;
  let prev: { col: number; row: number } | null = null;
  let flipped = 0;

  walkCells(p.x, p.y, nx, ny, (col, row) => {
    const i = grid.inBounds(col, row) ? grid.index(col, row) : -1;
    if (i === p.lastCell) return true;                        // already handled this tile
    if (i < 0 || locked[i]) { stop = prev || cellAt(p.x, p.y); return false; } // wall or base
    // v0.3.27: an OPPOSING shield wall stops the shot in front of it (friendly shots pass)
    if (shields && shields[i] && shields[i] !== p.team) { stop = prev || cellAt(p.x, p.y); p.power = 0; return false; }
    p.lastCell = i;
    const res = hitTile(grid, i, p.team, p.power, stats);
    if (res.flipped) flipped++;
    p.power = res.left;
    prev = { col, row };
    if (p.power <= 0) { stop = { col, row }; return false; }
    return true;
  });

  p.traveled += step;
  if (!stop && p.traveled >= p.maxRange) stop = cellAt(nx, ny);

  if (stop) {
    const s = stop as { col: number; row: number };
    p.alive = false;
    flipped += splash(grid, locked, s.col, s.row, p.team, p.atk, stats, p.splash);
    const c = cellCenter(s.col, s.row);
    p.x = c.x; p.y = c.y;
    return { x: c.x, y: c.y, col: s.col, row: s.row, team: p.team, flipped };
  }
  p.x = nx; p.y = ny;
  return null;
}

/**
 * Where would a shot from (x,y) in direction (dx,dy) stop right now?
 * Same rules as advanceProjectile but changes nothing (for the aim reticle).
 */
export function traceShot(x: number, y: number, dx: number, dy: number, team: TeamId, atk: number, grid: TileGrid, locked: Uint8Array, range = 160 * CONFIG.grid.tile, shields?: Uint8Array): { x: number; y: number } {
  let power = atk, stop: { col: number; row: number } | null = null, prev: { col: number; row: number } | null = null;
  walkCells(x, y, x + dx * range, y + dy * range, (col, row) => {
    if (!grid.inBounds(col, row)) { stop = prev || cellAt(x, y); return false; }
    const i = grid.index(col, row);
    if (locked[i] || (shields && shields[i] && shields[i] !== team)) { stop = prev || cellAt(x, y); return false; }
    prev = { col, row };
    if (grid.owner[i] !== team) {
      const hp = grid.hp[i];
      power = power >= hp ? power - hp : 0;
      if (power <= 0) { stop = { col, row }; return false; }
    }
    return true;
  });
  const s = (stop || prev || cellAt(x, y)) as { col: number; row: number };
  return cellCenter(s.col, s.row);
}
