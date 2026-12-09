/* =====================================================================
   Deployed equipment (v0.3.27, Phase 4A) — FIXED gear placed with battle
   points: the Rapid Turret and the Shield Wall.

   PLACEMENT (the same rules for both teams):
     • never on top of a character (v0.3.28)
     • costs the item's battle points, taken only when placement succeeds
     • takes its capacity slots (team capacity: CONFIG.equipment.capacity = 10)
     • the whole footprint must be on the team's OWN territory, inside the
       arena, off the bases and not overlapping any other equipment
     • a Shield Wall (3 x 1) can be rotated 90° before placing
   WHILE DEPLOYED:
     • Rapid Turret: automatic — picks the nearest enemy tile it can reach
       within range (12) and paints it with the SHARED projectile system
       (same shots, same rules as the handheld gun; Global Paint ATK adds to
       its paint ATK). Equipment damage (2) waits for Phase 4B.
     • Shield Wall: blocks OPPOSING shots (they stop in front of it); friendly
       shots pass. Never attacks.
     • keeps working if the ground under it changes colour (for now)
     • destroyed (Phase 4B) or retired gear frees its slots
   Cheap: one list per match, shared Weapon logic, a per-tile shield map.
   ===================================================================== */
import { CONFIG, TEAM, WEAPONS, type TeamId, type WeaponStats } from './config';
import { Weapon } from './weapon';
import type { Match } from './match';

/** Equipment kinds that can be deployed in Phase 4A. */
export const DEPLOYABLE = ['rapidGunTurret', 'shieldWall'] as const;
export type DeployKind = typeof DEPLOYABLE[number];
export const isDeployable = (k: string): k is DeployKind => (DEPLOYABLE as readonly string[]).includes(k);

export interface Equip {
  uid: number;
  kind: DeployKind;
  team: TeamId;
  /** Footprint: top-left tile and size in tiles (after rotation). */
  col: number; row: number; w: number; h: number;
  /** Centre in world units. */
  x: number; y: number;
  hp: number; maxHp: number;
  slots: number;
  /** Turret only. */
  weapon: Weapon | null;
  /** Turret: facing angle (0 = up the field), current target tile. */
  facing: number;
  target: number;
  retarget: number;
}

/** Footprint size for a kind and rotation (0 or 1 = turned 90°). */
export function footprint(kind: DeployKind, rot: number): { w: number; h: number } {
  const s = WEAPONS[kind];
  return rot % 2 ? { w: s.footH, h: s.footW } : { w: s.footW, h: s.footH };
}

/** Top-left tile for a footprint centred on a world point (snapped to the grid). */
export function snapFootprint(x: number, y: number, w: number, h: number): { col: number; row: number } {
  const g = CONFIG.grid;
  return { col: Math.round((x - g.originX) / g.tile - w / 2), row: Math.round((y - g.originY) / g.tile - h / 2) };
}

export class EquipmentSystem {
  readonly list: Equip[] = [];
  /** Per tile: team id of a SHIELD standing on it (0 = none). Shots of the other team stop there. */
  readonly shieldAt: Uint8Array;
  /** Per tile: uid of any equipment standing on it (0 = free) — overlap checks. */
  private readonly occupied: Int32Array;
  private nextUid = 1;

  constructor(private readonly m: Match) {
    this.shieldAt = new Uint8Array(m.grid.size);
    this.occupied = new Int32Array(m.grid.size);
  }

  slotsUsed(team: TeamId): number { let n = 0; for (const e of this.list) if (e.team === team) n += e.slots; return n; }
  capacity(): number { return CONFIG.equipment.capacity; }
  count(team: TeamId, kind: DeployKind): number { return this.list.filter(e => e.team === team && e.kind === kind).length; }

  /**
   * Why `team` can't place `kind` with its footprint at (col,row) — or null
   * if it can. Checks points and slots too unless `ignoreCost`.
   */
  placeError(team: TeamId, kind: DeployKind, col: number, row: number, rot = 0, ignoreCost = false): string | null {
    const m = this.m, s: WeaponStats = WEAPONS[kind], { w, h } = footprint(kind, rot), grid = m.grid;
    if (!ignoreCost) {
      if (m.points[team] < s.cost) return `Needs ${s.cost} ϟ`;
      if (this.slotsUsed(team) + s.slots > this.capacity()) return 'No free equipment slots';
    }
    if (col < 0 || row < 0 || col + w > grid.cols || row + h > grid.rows) return 'Outside the arena';
    for (let r = row; r < row + h; r++)
      for (let c = col; c < col + w; c++) {
        const i = grid.index(c, r);
        if (m.locked[i]) return 'Too close to a base';
        if (this.occupied[i]) return 'Overlaps other equipment';
        if (grid.owner[i] !== team) return 'Must be on your own territory';
      }
    // v0.3.28: never on top of a character (either team) — any overlap with a body
    const g = CONFIG.grid, l = g.originX + col * g.tile, t = g.originY + row * g.tile, r = l + w * g.tile, b = t + h * g.tile;
    for (const c of m.commanders) {
      const e = c.entity, nx = Math.max(l, Math.min(e.x, r)), ny = Math.max(t, Math.min(e.y, b));
      if ((e.x - nx) ** 2 + (e.y - ny) ** 2 < e.r * e.r) return 'A character is standing there';
    }
    return null;
  }

  /** Place it (points are taken only if it succeeds). Returns the new equipment or null. */
  place(team: TeamId, kind: DeployKind, col: number, row: number, rot = 0): Equip | null {
    if (this.placeError(team, kind, col, row, rot)) return null;
    const m = this.m, s = WEAPONS[kind], { w, h } = footprint(kind, rot), g = CONFIG.grid;
    m.points[team] -= s.cost;
    const e: Equip = {
      uid: this.nextUid++, kind, team, col, row, w, h,
      x: g.originX + (col + w / 2) * g.tile, y: g.originY + (row + h / 2) * g.tile,
      hp: s.hp, maxHp: s.hp, slots: s.slots,
      weapon: s.attacks ? new Weapon(kind) : null,
      facing: team === TEAM.ORANGE ? 0 : Math.PI, target: -1, retarget: 0
    };
    this.list.push(e);
    this.mark(e, true);
    return e;
  }

  /** Retire (remove) one piece of equipment: frees its slots, no refund. */
  retire(uid: number): boolean {
    const k = this.list.findIndex(e => e.uid === uid);
    if (k < 0) return false;
    this.mark(this.list[k], false);
    this.list.splice(k, 1);
    return true;
  }

  private mark(e: Equip, on: boolean): void {
    const grid = this.m.grid;
    for (let r = e.row; r < e.row + e.h; r++)
      for (let c = e.col; c < e.col + e.w; c++) {
        const i = grid.index(c, r);
        this.occupied[i] = on ? e.uid : 0;
        if (e.kind === 'shieldWall') this.shieldAt[i] = on ? e.team : 0;
      }
  }

  /** One sim step: turrets aim and fire (shared projectile system). */
  step(dt: number): void {
    const m = this.m, T = CONFIG.grid.tile;
    for (const e of this.list) {
      const w = e.weapon;
      if (!w) continue;
      w.tick(dt, m.instantReload);
      const s = w.stats;
      e.retarget -= dt;
      const bad = e.target < 0 || m.grid.owner[e.target] === e.team || m.locked[e.target] ||
        Math.hypot(m.tileCenter(e.target).x - e.x, m.tileCenter(e.target).y - e.y) > (s.range + 0.5) * T;
      if (bad || e.retarget <= 0) {
        if (bad) e.target = m.nearestReachableEnemyTile(e.team, e.x, e.y, s.range);
        e.retarget = 0.5;
      }
      if (e.target < 0) continue;
      const t = m.tileCenter(e.target), dx = t.x - e.x, dy = t.y - e.y;
      e.facing = Math.atan2(dx, -dy);
      if (w.canFire()) {
        m.spawnShot(e.team, e.x, e.y, dx, dy, s);
        w.consume(false, m.instantReload, m.rand);
      }
    }
  }
}
