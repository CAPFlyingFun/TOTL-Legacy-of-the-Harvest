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
  /** v0.3.29: equipment damage on a hit (separate from paint ATK; humans never take damage). */
  damage: number;
  /** v0.3.29: equipment uid that fired it (0 = a character's handheld weapon) — for its stats. */
  src: number;
  /** v0.3.29: a lobbed shell (cannon): flies over tiles and paints only where it lands. */
  lob?: boolean;
  /** v0.3.31: index in match.commanders of the character that fired it (-1 = equipment). */
  by?: number;
  /** v0.3.132 one of a Scatter round's pellets (drawn smaller) */
  pellet?: boolean;
  /** v0.3.132 an AREA shot (tiles a side): bursts on the first tile it can paint and paints that square (paintArea) */
  area?: number;
  /** v0.3.92 fired from up high (the HQ tower's launcher, room units): only the last of its way is low enough to meet a person or pillar */
  high?: number;
  traveled: number;
  maxRange: number;
  lastCell: number;            // tile index it was last in (-1 = none yet)
  alive: boolean;
}

export interface Impact {
  x: number; y: number; col: number; row: number; team: TeamId; flipped: number;
  /** v0.3.29: uid of the enemy equipment it hit directly (0 = none). */
  hitEquip: number;
  src: number; splash: number; damage: number;
  /** v0.3.31: character that fired it (-1 = none) and tile HP knocked off tiles that did NOT change colour. */
  by: number; cracked: number;
  /** v0.3.72: how many of the flipped tiles were the OTHER team's (taken from them, not neutral): its sound */
  stolen?: number;
  /** v0.3.132 an area burst: its square (first col and row, tiles a side) and how many tiles it reached */
  area?: { col: number; row: number; n: number; tiles: number };
}

/** v0.3.31: tile HP damage on tiles that kept their colour, counted while a shot is resolved. */
let crackAcc = 0;
/** v0.3.72: tiles taken from the other team (not neutral) while a shot is resolved. */
let stealAcc = 0;

/**
 * v0.3.29: called for every tile a shot enters. Return the uid of OPPOSING
 * equipment standing there (the shot stops on it), or 0. Characters are never
 * reported: they don't stop or absorb shots.
 */
export type EquipmentHit = (tile: number, p: Projectile) => number;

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

/** Paint power in hundredths (fixed point: 0.5 ATK = 50, 0.1 = 10), the tiles' own unit (TileGrid.hpC). */
export const toC = (v: number): number => Math.round(v * 100);

/**
 * v0.3.132 HOW WEAR TAKES PAINT (GAME TUNING): 'step' (the game) -- a worn shot is full strength or one step weaker
 * (wearStep), the fraction carried, so over a match it is exactly in proportion and no tile ever needs one more hit for a
 * sliver of HP; 'exact' -- every shot is its ATK x condition to the hundredth (a 0.5 shot at 97.25 % is 0.48 or 0.49), the
 * fraction carried (a study switch).
 */
export const WEAR = { mode: 'step' as 'step' | 'exact' };
/** v0.3.132 a worn shot's step, hundredths (Match.wornAtk): 1 ATK when its ATK is whole, else the whole shot. */
export const wearStep = (atkC: number): number => (atkC > 0 && atkC % 100 === 0 ? 100 : Math.max(1, atkC));

/**
 * Hit one tile with `power` (ATK, kept to the hundredth). Returns the power left after it (0 = stop).
 * v0.3.132 IN FIXED POINT: the tile's HP and the power are both counted in hundredths, so partial damage is kept exactly
 * (0.5 ATK on a fresh 1-HP tile leaves it 0.5 HP; ten 0.1 pellets take it) and what is left over goes on, exactly.
 */
function hitTile(grid: TileGrid, i: number, team: TeamId, power: number, stats: TeamStats): { left: number; flipped: boolean } {
  if (grid.owner[i] === team) return { left: power, flipped: false };
  const hp = grid.hpC[i], pw = toC(power);
  if (pw <= 0) return { left: 0, flipped: false };
  if (pw >= hp) {
    if (grid.owner[i] !== 0) stealAcc++;
    grid.setTile(i, team, stats.tileHp);
    return { left: (pw - hp) / 100, flipped: true };
  }
  grid.setTileC(i, grid.owner[i] as TeamId, hp - pw); // cracked, keeps its colour
  crackAcc += pw / 100;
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
 * v0.3.132 AN AREA BURST: an n × n square from the tile the shot burst on, every tile taking the full ATK on its own (no
 * piercing), clipped at the room's edges and both bases -- n² tiles at most (8 × 8 = 64). It lies AHEAD of the burst along
 * the way the shot mostly went (that tile its near edge: the paint lands on their side, not back on its own), and centred
 * across it (an even square one tile further the way the shot leaned). Returns the tiles flipped and the square (the
 * tiles it reached, at most n²).
 */
export function paintArea(grid: TileGrid, locked: Uint8Array, col: number, row: number, team: TeamId, atk: number, stats: TeamStats, n: number, dx: number, dy: number): { flipped: number; area: { col: number; row: number; n: number; tiles: number } } {
  const N = Math.max(1, Math.floor(n)), back = Math.floor((N - 1) / 2);
  const across = (at: number, d: number) => at - (N % 2 === 0 && d < 0 ? N - 1 - back : back);
  const ahead = (at: number, d: number) => (d >= 0 ? at : at - N + 1);
  const alongX = Math.abs(dx) >= Math.abs(dy);
  const c0 = alongX ? ahead(col, dx) : across(col, dx), r0 = alongX ? across(row, dy) : ahead(row, dy);
  let flipped = 0, tiles = 0;
  for (let r = r0; r < r0 + N; r++)
    for (let c = c0; c < c0 + N; c++) {
      if (!grid.inBounds(c, r)) continue;
      const i = grid.index(c, r);
      if (locked[i]) continue;
      tiles++;
      if (hitTile(grid, i, team, atk, stats).flipped) flipped++;
    }
  return { flipped, area: { col: c0, row: r0, n: N, tiles } };
}

/**
 * Move a projectile forward by `dist`, painting as it goes.
 * Returns an Impact when it stops this step, otherwise null.
 */
export function advanceProjectile(p: Projectile, dist: number, grid: TileGrid, locked: Uint8Array, stats: TeamStats, hitEquip?: EquipmentHit): Impact | null {
  const step = Math.min(dist, p.maxRange - p.traveled);
  const nx = p.x + p.dx * step, ny = p.y + p.dy * step;
  let stop: { col: number; row: number } | null = null;
  let prev: { col: number; row: number } | null = null;
  let flipped = 0, hit = 0;
  crackAcc = 0; stealAcc = 0;
  // (v0.3.132 an area shot never bursts on the tile it is fired from: at her feet it flies on)
  const from = p.area && p.traveled === 0 ? cellAt(p.x, p.y) : null;

  walkCells(p.x, p.y, nx, ny, (col, row) => {
    const i = grid.inBounds(col, row) ? grid.index(col, row) : -1;
    if (i === p.lastCell) return true;                        // already handled this tile
    if (i < 0 || (locked[i] && locked[i] !== p.team)) { stop = prev || cellAt(p.x, p.y); return false; } // wall or ENEMY base (v0.3.44: own base lets shots out)
    // v0.3.29: OPPOSING equipment (shield walls, turrets, cannons) stops the shot
    // and takes its equipment damage; the shot is used up (one hit, never twice).
    // Friendly equipment lets friendly shots through.
    const e = hitEquip ? hitEquip(i, p) : 0;
    if (e) { hit = e; stop = { col, row }; p.lastCell = i; p.power = 0; return false; }
    p.lastCell = i;
    if (p.lob) { prev = { col, row }; return true; }          // shell in the air: passes over tiles
    // v0.3.132 an area shot bursts on the first tile it can paint (its own team's it flies over)
    if (p.area && !locked[i] && grid.owner[i] !== p.team && !(from && from.col === col && from.row === row)) { stop = { col, row }; p.power = 0; return false; }
    if (p.area) { prev = { col, row }; return true; }        // (an area shell flies over until it bursts)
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
    // a shell that lands (didn't hit gear or a wall) hits its own tile with full ATK too
    if (p.lob && !hit && grid.inBounds(s.col, s.row)) {
      const i = grid.index(s.col, s.row);
      if (!locked[i] && hitTile(grid, i, p.team, p.atk, stats).flipped) flipped++;
    }
    flipped += splash(grid, locked, s.col, s.row, p.team, p.atk, stats, p.splash);
    let area: Impact['area'];
    if (p.area) { const a = paintArea(grid, locked, s.col, s.row, p.team, p.atk, stats, p.area, p.dx, p.dy); flipped += a.flipped; area = a.area; }
    const c = cellCenter(s.col, s.row);
    p.x = c.x; p.y = c.y;
    return { x: c.x, y: c.y, col: s.col, row: s.row, team: p.team, flipped, hitEquip: hit, src: p.src, splash: p.splash, damage: p.damage, by: p.by ?? -1, cracked: crackAcc, stolen: stealAcc, ...(area ? { area } : {}) };
  }
  p.x = nx; p.y = ny;
  return null;
}

/**
 * Where would a shot from (x,y) in direction (dx,dy) stop right now?
 * Same rules as advanceProjectile but changes nothing (for the aim reticle).
 */
export function traceShot(x: number, y: number, dx: number, dy: number, team: TeamId, atk: number, grid: TileGrid, locked: Uint8Array, range = 160 * CONFIG.grid.tile, equipTeam?: Uint8Array, area = 0): { x: number; y: number } {
  let power = toC(atk), stop: { col: number; row: number } | null = null, prev: { col: number; row: number } | null = null;   // (v0.3.132 hundredths, as the tiles)
  const from = area ? cellAt(x, y) : null;
  walkCells(x, y, x + dx * range, y + dy * range, (col, row) => {
    if (!grid.inBounds(col, row)) { stop = prev || cellAt(x, y); return false; }
    const i = grid.index(col, row);
    if (locked[i] && locked[i] !== team) { stop = prev || cellAt(x, y); return false; }   // v0.3.44: own base lets shots out
    if (equipTeam && equipTeam[i] && equipTeam[i] !== team) { stop = { col, row }; return false; }   // enemy equipment
    prev = { col, row };
    if (area && !locked[i] && grid.owner[i] !== team && !(from && from.col === col && from.row === row)) { stop = { col, row }; return false; }
    if (area) return true;   // (v0.3.132 an area shot bursts here)
    if (grid.owner[i] !== team) {
      const hp = grid.hpC[i];
      power = power >= hp ? power - hp : 0;
      if (power <= 0) { stop = { col, row }; return false; }
    }
    return true;
  });
  const s = (stop || prev || cellAt(x, y)) as { col: number; row: number };
  return cellCenter(s.col, s.row);
}
