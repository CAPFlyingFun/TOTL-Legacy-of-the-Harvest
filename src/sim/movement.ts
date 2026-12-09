/* =====================================================================
   Movement + Color Collision (experimental, v0.3.10).
   One set of rules for every walking unit (player now, bot and Minions
   later), so they all behave the same.

   Modes (switch in the 🛠 dev menu to compare):
     off    — walk anywhere at full speed
     soft   — enemy ground slows you to 40%
     strict — enemy-coloured tiles are walls (default for testing)
     dash   — strict, plus a short dash that can cross enemy tiles

   Rules:
   • You can walk on your own colour and on neutral tiles. Walking never paints.
   • Collision uses the unit's real size (a circle), so you need a painted
     path wide enough for your body. You slide along walls instead of
     sticking, and can't squeeze through diagonal corners.
   • If enemy paint lands UNDER you, you are not killed or moved: you get a
     2 s grace period to walk off it. After that you're trapped until you
     repaint those tiles (your shots hit the tile you stand on first).
   • Cheap: only the few tiles touching the unit are checked each step.
     No pathfinding.
   ===================================================================== */
import { CONFIG, TEAM, type TeamId } from './config';
import type { TileGrid } from './grid';

export type CollisionMode = 'off' | 'soft' | 'strict' | 'dash';
export const COLLISION_MODES: CollisionMode[] = ['off', 'soft', 'strict', 'dash'];

/** Per-unit movement state. */
export interface Mover {
  x: number; y: number; r: number; team: TeamId;
  /** tile index → seconds of grace left (enemy paint that landed under you). */
  grace: Map<number, number>;
  trapped: boolean;
  dashTime: number;      // > 0 while dashing
  dashCooldown: number;  // > 0 while recharging
  dashDir: { x: number; y: number };
}

export function newMover(x: number, y: number, r: number, team: TeamId): Mover {
  return { x, y, r, team, grace: new Map(), trapped: false, dashTime: 0, dashCooldown: 0, dashDir: { x: 0, y: -1 } };
}

/** Can this team stand on tile i? (own colour or neutral, never a base) */
export function walkable(grid: TileGrid, locked: Uint8Array, team: TeamId, i: number): boolean {
  if (locked[i]) return true; // bases are handled as solid boxes elsewhere
  const o = grid.owner[i];
  return o === team || o === TEAM.NEUTRAL;
}

/** Every blocked tile touched by a circle at (x,y). (exported v0.3.25: the AI checks its path) */
export function blockedUnder(grid: TileGrid, locked: Uint8Array, team: TeamId, x: number, y: number, r: number, out: number[]): number[] {
  out.length = 0;
  const g = CONFIG.grid, t = g.tile;
  const c0 = Math.max(0, Math.floor((x - r - g.originX) / t)), c1 = Math.min(grid.cols - 1, Math.floor((x + r - g.originX) / t));
  const r0 = Math.max(0, Math.floor((y - r - g.originY) / t)), r1 = Math.min(grid.rows - 1, Math.floor((y + r - g.originY) / t));
  for (let row = r0; row <= r1; row++)
    for (let col = c0; col <= c1; col++) {
      const i = row * grid.cols + col;
      if (walkable(grid, locked, team, i)) continue;
      const l = g.originX + col * t, tp = g.originY + row * t;
      const nx = Math.max(l, Math.min(x, l + t)), ny = Math.max(tp, Math.min(y, tp + t));
      const dx = x - nx, dy = y - ny;
      if (dx * dx + dy * dy < r * r - 1e-6) out.push(i);
    }
  return out;
}

const scratch: number[] = [];

/** Push a circle out of tile i (nearest-edge normal). Gives smooth sliding. */
function pushOut(m: Mover, grid: TileGrid, i: number, fromX: number, fromY: number): void {
  const g = CONFIG.grid, t = g.tile;
  const col = i % grid.cols, row = (i / grid.cols) | 0;
  const l = g.originX + col * t, tp = g.originY + row * t, rt = l + t, bt = tp + t;
  const nx = Math.max(l, Math.min(m.x, rt)), ny = Math.max(tp, Math.min(m.y, bt));
  let dx = m.x - nx, dy = m.y - ny;
  const d = Math.hypot(dx, dy);
  if (d > 1e-6) { m.x = nx + dx / d * m.r; m.y = ny + dy / d * m.r; return; }
  // centre inside the tile (only possible after a dash): back out toward where we came from
  dx = fromX - m.x; dy = fromY - m.y;
  if (Math.abs(dx) > Math.abs(dy)) m.x = dx > 0 ? rt + m.r : l - m.r;
  else m.y = dy > 0 ? bt + m.r : tp - m.r;
}

export interface MoveResult { moved: boolean; slowed: boolean }

/**
 * Move one unit for one fixed step. (mx,my) = wanted direction (-1..1),
 * speed in world units / s. Bases and the arena edge are handled by the caller.
 */
export function stepMover(m: Mover, mode: CollisionMode, grid: TileGrid, locked: Uint8Array,
  mx: number, my: number, speed: number, dt: number): MoveResult {
  const cc = CONFIG.collision;
  if (m.dashCooldown > 0) m.dashCooldown = Math.max(0, m.dashCooldown - dt);

  // ---- grace bookkeeping (strict + dash): enemy paint that landed under us
  const strict = mode === 'strict' || mode === 'dash';
  if (strict) {
    const under = blockedUnder(grid, locked, m.team, m.x, m.y, m.r, scratch);
    for (const i of [...m.grace.keys()]) if (!under.includes(i)) m.grace.delete(i);
    for (const i of under) {
      const left = m.grace.get(i);
      m.grace.set(i, left === undefined ? cc.graceSeconds : Math.max(0, left - dt));
    }
    m.trapped = m.dashTime <= 0 && [...m.grace.values()].some(v => v <= 0);
  } else { m.grace.clear(); m.trapped = false; }

  // ---- dash: short burst that ignores tile collision
  if (m.dashTime > 0) {
    m.dashTime = Math.max(0, m.dashTime - dt);
    const s = speed * cc.dashSpeedMult * dt;
    m.x += m.dashDir.x * s; m.y += m.dashDir.y * s;
    return { moved: true, slowed: false };
  }

  let len = Math.hypot(mx, my);
  if (len < 0.05) return { moved: false, slowed: false };
  if (len > 1) { mx /= len; my /= len; len = 1; }
  if (m.trapped) return { moved: false, slowed: false };

  // ---- soft: slower on enemy ground (tile under the centre)
  let mult = 1, slowed = false;
  if (mode === 'soft') {
    const g = CONFIG.grid;
    const col = Math.floor((m.x - g.originX) / g.tile), row = Math.floor((m.y - g.originY) / g.tile);
    if (grid.inBounds(col, row)) {
      const i = grid.index(col, row);
      if (!locked[i] && grid.owner[i] !== m.team && grid.owner[i] !== TEAM.NEUTRAL) { mult = cc.softSpeedMult; slowed = true; }
    }
  }

  const fromX = m.x, fromY = m.y;
  m.x += mx * speed * mult * dt;
  m.y += my * speed * mult * dt;

  // ---- strict: slide out of any blocked tile we're not already standing in
  if (strict) {
    for (let pass = 0; pass < 4; pass++) {
      const hits = blockedUnder(grid, locked, m.team, m.x, m.y, m.r, scratch);
      let pushed = false;
      for (const i of hits) {
        if (m.grace.has(i)) continue; // tile flipped under us: free to walk off it
        pushOut(m, grid, i, fromX, fromY);
        pushed = true;
      }
      if (!pushed) break;
    }
  }
  return { moved: Math.hypot(m.x - fromX, m.y - fromY) > 1e-4, slowed };
}

/** Start a dash in (dx,dy) if allowed. */
export function tryDash(m: Mover, mode: CollisionMode, dx: number, dy: number): boolean {
  if (mode !== 'dash' || m.dashCooldown > 0 || m.dashTime > 0) return false;
  const len = Math.hypot(dx, dy);
  if (len < 0.05) return false;
  m.dashDir = { x: dx / len, y: dy / len };
  m.dashTime = CONFIG.collision.dashSeconds;
  m.dashCooldown = CONFIG.collision.dashCooldown;
  m.grace.clear();
  m.trapped = false;
  return true;
}
