/* =====================================================================
   Deployed equipment — FIXED gear placed with battle points:
   the Rapid Turret, the Shield Wall and (v0.3.29) the Cannon.

   PLACEMENT (the same rules for both teams):
     • never on top of a character (v0.3.28) and never so that it TRAPS one
       (v0.3.29: every character must still be able to walk to most of the map)
     • costs the item's battle points, taken only when placement succeeds
     • takes its capacity slots (team capacity: CONFIG.equipment.capacity = 10)
     • the whole footprint must be on the team's OWN territory, inside the
       arena, off the bases and not overlapping any other equipment
     • a Shield Wall (3 x 1) can be rotated 90° before placing
   WHILE DEPLOYED (v0.3.29, Phase 4B):
     • has its own HP. OPPOSING shots that reach it stop there and do their
       equipment damage (handheld Rapid Gun 2, Rapid Turret 2, Cannon 30 to
       every enemy gear in its 3x3 blast, once each). Friendly shots pass.
       Characters never take damage and never block shots.
     • at 0 HP it shuts down (effect) and is removed; its slots are freed
     • blocks walking for everyone (characters slide along it)
     • Rapid Turret / Cannon pick targets by their TARGETING MODE
       (paint / equipment / balanced — balanced by default)
     • Shield Wall never attacks; it soaks up enemy shots (250 HP)
     • keeps its stats (tiles, energy, damage, kills, time) after removal
   Definitions come from the match's LOCKED table (m.defs).
   ===================================================================== */
import { CONFIG, TEAM, type TeamId, type WeaponStats } from './config';
import { Weapon } from './weapon';
import type { Match } from './match';
import { ShotShare, wantUnits, unitsWhenNothingToPaint } from './shotShare';
import { pushOutOfHead } from './hitShapes';

/** Equipment kinds that can be deployed (v0.3.29: + Cannon). */
export const DEPLOYABLE = ['rapidGunTurret', 'shieldWall', 'cannon', 'reloadTable'] as const;   // (v0.3.75: + Reload Table)
export type DeployKind = typeof DEPLOYABLE[number];
export const isDeployable = (k: string): k is DeployKind => (DEPLOYABLE as readonly string[]).includes(k);

export type TargetMode = 'paint' | 'equipment' | 'balanced';
export const TARGET_MODES: { id: TargetMode; name: string }[] = [
  // v0.3.43 labels: Paint (Painter) · Hunt (Hunter) · Auto (the unit type's role, shotShare.ts)
  { id: 'paint', name: 'Paint' }, { id: 'equipment', name: 'Hunt' }, { id: 'balanced', name: 'Auto' }
];

/** What one piece of equipment has done (kept after it's gone). */
export interface EquipStats {
  /** Tiles converted to its team's colour by its shots. */
  tiles: number;
  /** Capture Energy those tiles earned. */
  energy: number;
  /** Equipment damage dealt / taken. */
  damage: number; taken: number;
  /** Enemy equipment it finished off. */
  kills: number;
  shots: number;
  /** Seconds deployed. */
  time: number;
}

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
  /** Turret / cannon only. */
  weapon: Weapon | null;
  /** Facing angle (0 = up the field), current target tile. */
  facing: number;
  target: number;
  /** uid of the enemy equipment being targeted (0 = painting). */
  targetUid: number;
  retarget: number;
  /** Seconds the current kind of target (paint / equipment) is held for. */
  hold: number;
  mode: TargetMode;
  /** v0.3.43: its recent shots at units vs tiles (keeps its role's share). */
  share: ShotShare;
  st: EquipStats;
  /** Seconds since its last tile or damage (AI retires idle gear). */
  idle: number;
  /** Sim time when placed / last damaged (-1 = never). */
  born: number;
  lastHit: number;
  /** Set when removed: how and when. */
  gone?: { reason: 'destroyed' | 'retired'; t: number; by?: number };
}

/** Footprint size for a kind and rotation (0 or 1 = turned 90°). */
export function footprint(kind: DeployKind, rot: number, defs?: Record<string, WeaponStats>): { w: number; h: number } {
  const s = (defs ?? FOOT)[kind] as { footW: number; footH: number };
  return rot % 2 ? { w: s.footH, h: s.footW } : { w: s.footW, h: s.footH };
}
/** Footprints never change (dev menu can't edit them), so a plain table works outside a match. */
const FOOT: Record<string, { footW: number; footH: number }> = {
  rapidGunTurret: { footW: 2, footH: 2 }, shieldWall: { footW: 3, footH: 1 }, cannon: { footW: 3, footH: 3 }, reloadTable: { footW: 3, footH: 2 }
};

/** Top-left tile for a footprint centred on a world point (snapped to the grid). */
export function snapFootprint(x: number, y: number, w: number, h: number): { col: number; row: number } {
  const g = CONFIG.grid;
  return { col: Math.round((x - g.originX) / g.tile - w / 2), row: Math.round((y - g.originY) / g.tile - h / 2) };
}

export type EquipEvent =
  | { type: 'deployed'; e: Equip }
  | { type: 'hit'; e: Equip; amount: number }
  | { type: 'down'; e: Equip };

export class EquipmentSystem {
  readonly list: Equip[] = [];
  /** Every piece ever deployed this match (removed ones keep their stats). */
  readonly all: Equip[] = [];
  /** Per tile: team of the equipment standing on it (0 = none). Enemy shots stop there. */
  readonly teamAt: Uint8Array;
  /** Per tile: uid of the equipment standing on it (0 = free). */
  readonly occupied: Int32Array;
  /** Effects for the renderer (drained by it). */
  readonly events: EquipEvent[] = [];
  /** Bumped on every place / removal (cache key for the trap check). */
  version = 0;
  private nextUid = 1;
  private readonly byUid = new Map<number, Equip>();
  private trapCache = new Map<string, boolean>();

  constructor(private readonly m: Match) {
    this.teamAt = new Uint8Array(m.grid.size);
    this.occupied = new Int32Array(m.grid.size);
  }

  get defs(): Record<string, WeaponStats> { return this.m.defs; }
  /** @deprecated v0.3.27 name — every enemy equipment tile now stops shots. */
  get shieldAt(): Uint8Array { return this.teamAt; }

  get(uid: number): Equip | undefined { return this.byUid.get(uid); }
  slotsUsed(team: TeamId): number { let n = 0; for (const e of this.list) if (e.team === team) n += e.slots; return n; }
  capacity(): number { return CONFIG.equipment.capacity; }
  count(team: TeamId, kind: DeployKind): number { return this.list.filter(e => e.team === team && e.kind === kind).length; }
  /** Equipment standing on a tile index (or undefined). */
  at(i: number): Equip | undefined { const u = this.occupied[i]; return u ? this.byUid.get(u) : undefined; }

  /**
   * Why `team` can't place `kind` with its footprint at (col,row) — or null
   * if it can. Checks points and slots too unless `ignoreCost`. `quick` skips
   * the (slower) trap check — used only to score candidate spots.
   */
  placeError(team: TeamId, kind: DeployKind, col: number, row: number, rot = 0, ignoreCost = false, quick = false): string | null {
    const m = this.m, s: WeaponStats = this.defs[kind], { w, h } = footprint(kind, rot, this.defs), grid = m.grid;
    if (!m.hasUnit(team, kind)) return 'Not in your loadout';   // v0.3.43
    if (!ignoreCost) {
      // v0.3.31: energy and slots are told apart
      if (m.points[team] < s.cost) return `Not enough energy (needs ϟ${s.cost})`;
      if (this.slotsUsed(team) + s.slots > this.capacity()) return `Not enough slots (needs ${s.slots}, ${Math.max(0, this.capacity() - this.slotsUsed(team))} free)`;
    }
    if (col < 0 || row < 0 || col + w > grid.cols || row + h > grid.rows) return 'Outside the arena';
    for (let r = row; r < row + h; r++)
      for (let c = col; c < col + w; c++) {
        const i = grid.index(c, r);
        if (m.locked[i]) return 'Too close to a base';
        if (this.occupied[i]) return 'Overlaps other equipment';
        if (m.tableAt(c, r)) return 'Overlaps a reload table';   // (v0.3.75: the fixed ones)
        if (grid.owner[i] !== team) return 'Must be on your own territory';
      }
    // v0.3.28: never on top of a character (either team) — any overlap with a body
    const g = CONFIG.grid, l = g.originX + col * g.tile, t = g.originY + row * g.tile, r = l + w * g.tile, b = t + h * g.tile;
    for (const c of m.commanders) {
      const e = c.entity, nx = Math.max(l, Math.min(e.x, r)), ny = Math.max(t, Math.min(e.y, b));
      if ((e.x - nx) ** 2 + (e.y - ny) ** 2 < e.r * e.r) return 'A character is standing there';
    }
    if (!quick && this.wouldTrap(col, row, w, h)) return 'Would trap a character';
    return null;
  }

  /**
   * v0.3.29: would a footprint at (col,row,w,h) shut any character into a
   * small pocket? A character needs a 3-tile-wide gap to walk through, so a
   * tile counts as walkable when it and its 8 neighbours are free of bases,
   * equipment and the arena edge. Each character must still reach at least
   * half of all walkable tiles. Cached per spot until equipment changes.
   */
  wouldTrap(col: number, row: number, w: number, h: number): boolean {
    const key = `${this.version}:${col},${row},${w},${h}:${this.m.commanders.map(c => this.cellOf(c.entity.x, c.entity.y)).join(',')}`;
    const hit = this.trapCache.get(key);
    if (hit !== undefined) return hit;
    if (this.trapCache.size > 400) this.trapCache.clear();
    const grid = this.m.grid, cols = grid.cols, rows = grid.rows, n = grid.size;
    const solid = new Uint8Array(n);
    // v0.3.44: bases aren't walls here — a team walks under its own base (it starts there), and a
    // base never encloses ground the other team needs; only equipment can trap
    for (let i = 0; i < n; i++) solid[i] = this.occupied[i] ? 1 : 0;
    for (let r = row; r < row + h; r++) for (let c = col; c < col + w; c++) if (grid.inBounds(c, r)) solid[grid.index(c, r)] = 1;
    const walk = new Uint8Array(n);
    let total = 0;
    for (let r = 1; r < rows - 1; r++)
      for (let c = 1; c < cols - 1; c++) {
        let ok = 1;
        for (let dr = -1; dr <= 1 && ok; dr++) for (let dc = -1; dc <= 1; dc++) if (solid[(r + dr) * cols + c + dc]) { ok = 0; break; }
        if (ok) { walk[r * cols + c] = 1; total++; }
      }
    let trapped = false;
    const seen = new Uint8Array(n), q = new Int32Array(n);
    for (const cm of this.m.commanders) {
      // start on the nearest walkable tile within 2 tiles of the character
      const c0 = Math.floor((cm.entity.x - CONFIG.grid.originX) / CONFIG.grid.tile), r0 = Math.floor((cm.entity.y - CONFIG.grid.originY) / CONFIG.grid.tile);
      let start = -1;
      for (let d = 0; d <= 2 && start < 0; d++)
        for (let dr = -d; dr <= d && start < 0; dr++)
          for (let dc = -d; dc <= d; dc++) {
            const c = c0 + dc, r = r0 + dr;
            if (c >= 0 && r >= 0 && c < cols && r < rows && walk[r * cols + c]) { start = r * cols + c; break; }
          }
      if (start < 0) { trapped = true; break; }
      if (seen[start]) continue;   // same region as a character already checked (and passed)
      let head = 0, tail = 0, count = 0;
      q[tail++] = start; seen[start] = 1;
      while (head < tail) {
        const i = q[head++]; count++;
        const c = i % cols;
        if (c > 0 && walk[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; q[tail++] = i - 1; }
        if (c < cols - 1 && walk[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; q[tail++] = i + 1; }
        if (i >= cols && walk[i - cols] && !seen[i - cols]) { seen[i - cols] = 1; q[tail++] = i - cols; }
        if (i + cols < n && walk[i + cols] && !seen[i + cols]) { seen[i + cols] = 1; q[tail++] = i + cols; }
      }
      if (count < total / 2) { trapped = true; break; }
    }
    this.trapCache.set(key, trapped);
    return trapped;
  }

  private cellOf(x: number, y: number): number {
    const g = CONFIG.grid;
    return Math.floor((y - g.originY) / g.tile) * this.m.grid.cols + Math.floor((x - g.originX) / g.tile);
  }

  /** Place it (points are taken only if it succeeds). Returns the new equipment or null. */
  place(team: TeamId, kind: DeployKind, col: number, row: number, rot = 0): Equip | null {
    // (v0.3.130 never a piece at a position that is not a number: it turned every commander's position into NaN)
    if (!Number.isFinite(col) || !Number.isFinite(row) || !Number.isFinite(rot)) return null;
    if (this.placeError(team, kind, col, row, rot)) return null;
    const m = this.m, s = this.defs[kind], { w, h } = footprint(kind, rot, this.defs), g = CONFIG.grid;
    m.points[team] -= s.cost;
    const e: Equip = {
      uid: this.nextUid++, kind, team, col, row, w, h,
      x: g.originX + (col + w / 2) * g.tile, y: g.originY + (row + h / 2) * g.tile,
      hp: s.hp, maxHp: s.hp, slots: s.slots,
      weapon: s.attacks ? new Weapon(kind, this.defs) : null,
      facing: team === TEAM.ORANGE ? 0 : Math.PI, target: -1, targetUid: 0, retarget: 0, hold: 0,
      mode: CONFIG.targeting.defaultMode, share: new ShotShare(),
      st: { tiles: 0, energy: 0, damage: 0, taken: 0, kills: 0, shots: 0, time: 0 },
      idle: 0, born: m.elapsed, lastHit: -1
    };
    this.list.push(e); this.all.push(e); this.byUid.set(e.uid, e);
    this.mark(e, true);
    m.report.deployed[team][kind] = (m.report.deployed[team][kind] ?? 0) + 1;
    this.events.push({ type: 'deployed', e });
    return e;
  }

  /** Retire (remove) one piece of equipment: frees its slots, NO refund. */
  retire(uid: number): boolean {
    const e = this.list.find(x => x.uid === uid);
    if (!e) return false;
    this.remove(e, 'retired');
    return true;
  }

  /**
   * Damage one piece of equipment (v0.3.29). `src` = uid of the equipment
   * that dealt it (0 = a character's handheld gun). Returns damage dealt.
   */
  damage(uid: number, amount: number, src: number): number {
    const e = this.byUid.get(uid);
    if (!e || e.gone || amount <= 0) return 0;
    const dealt = Math.min(e.hp, amount);
    e.hp = Math.round((e.hp - dealt) * 100) / 100; e.st.taken += dealt; e.lastHit = this.m.elapsed;   // (v0.3.132 kept to the hundredth: ten 0.1 hits are 1 HP)
    if (!e.weapon) e.idle = 0;            // a shield soaking up shots is doing its job
    const from = src ? this.byUid.get(src) : undefined;
    if (from) { from.st.damage += dealt; from.idle = 0; }
    this.m.report.damage[e.team === TEAM.ORANGE ? TEAM.LETTUCE : TEAM.ORANGE] += dealt;
    this.events.push({ type: 'hit', e, amount: dealt });
    if (e.hp <= 0) {
      if (from) from.st.kills++;
      this.remove(e, 'destroyed', src);
    }
    return dealt;
  }

  private remove(e: Equip, reason: 'destroyed' | 'retired', by?: number): void {
    const k = this.list.indexOf(e);
    if (k < 0) return;
    this.mark(e, false);
    this.list.splice(k, 1);
    e.gone = { reason, t: this.m.elapsed, by };
    const r = this.m.report, bucket = reason === 'destroyed' ? r.destroyed : r.retired;
    bucket[e.team][e.kind] = (bucket[e.team][e.kind] ?? 0) + 1;
    this.events.push({ type: 'down', e });
    // anything aiming at it picks something else next step
    for (const o of this.list) if (o.targetUid === e.uid) { o.targetUid = 0; o.target = -1; }
  }

  private mark(e: Equip, on: boolean): void {
    const grid = this.m.grid;
    for (let r = e.row; r < e.row + e.h; r++)
      for (let c = e.col; c < e.col + e.w; c++) {
        const i = grid.index(c, r);
        this.occupied[i] = on ? e.uid : 0;
        this.teamAt[i] = on ? e.team : 0;
      }
    this.version++;
  }

  /**
   * Keep a body out of every piece of equipment (circle vs box push-out — it
   * slides along the side instead of stopping dead, and corners round off).
   */
  pushOut(c: { x: number; y: number; r: number }): void {
    const g = CONFIG.grid;
    for (const e of this.list) {
      const l = g.originX + e.col * g.tile, t = g.originY + e.row * g.tile, r = l + e.w * g.tile, b = t + e.h * g.tile;
      if (c.x < l - c.r || c.x > r + c.r || c.y < t - c.r || c.y > b + c.r) continue;
      const nx = Math.max(l, Math.min(c.x, r)), ny = Math.max(t, Math.min(c.y, b));
      const dx = c.x - nx, dy = c.y - ny, d = Math.hypot(dx, dy);
      if (d >= c.r) continue;
      if (d < 1e-6) {   // centre inside: out through the nearest side
        const opts: [number, number, number][] = [[c.x - l, -1, 0], [r - c.x, 1, 0], [c.y - t, 0, -1], [b - c.y, 0, 1]];
        opts.sort((a, z) => a[0] - z[0]);
        const [, ox, oy] = opts[0];
        if (ox) c.x = ox < 0 ? l - c.r : r + c.r; else c.y = oy < 0 ? t - c.r : b + c.r;
      } else { c.x = nx + dx / d * c.r; c.y = ny + dy / d * c.r; }
    }
    // v0.3.43: and out of the turning head / barrel that sticks out past the tiles
    for (const e of this.list) if (e.weapon && Math.abs(c.x - e.x) < 60 && Math.abs(c.y - e.y) < 60) pushOutOfHead(e, c);
  }

  /** Is a world point inside (or within `pad` of) any equipment? */
  blockedAt(x: number, y: number, pad: number): boolean {
    const g = CONFIG.grid;
    for (const e of this.list) {
      const l = g.originX + e.col * g.tile - pad, t = g.originY + e.row * g.tile - pad;
      if (x >= l && y >= t && x <= l + e.w * g.tile + 2 * pad && y <= t + e.h * g.tile + 2 * pad) return true;
    }
    return false;
  }

  /** Nearest tile of a piece of equipment's footprint to a point (where to aim at it). */
  nearestTileOf(e: Equip, x: number, y: number): number {
    const g = CONFIG.grid, grid = this.m.grid;
    const c = Math.max(e.col, Math.min(e.col + e.w - 1, Math.floor((x - g.originX) / g.tile)));
    const r = Math.max(e.row, Math.min(e.row + e.h - 1, Math.floor((y - g.originY) / g.tile)));
    return grid.index(c, r);
  }

  /**
   * The enemy equipment a shooter at (x,y) should go for under `mode`, or null.
   * Only gear a shot can actually reach (bases, other gear and — for direct
   * shots — enemy ground in the way are checked).
   */
  pickEquipTarget(team: TeamId, x: number, y: number, s: WeaponStats, atk: number, mode: TargetMode): { e: Equip; tile: number } | null {
    if (mode === 'paint') return null;
    const T = CONFIG.grid.tile, range = (s.range + 0.5) * T;
    let best: { e: Equip; tile: number } | null = null, bestScore = -Infinity;
    for (const e of this.list) {
      if (e.team === team) continue;
      const tile = this.nearestTileOf(e, x, y), p = this.m.tileCenter(tile), d = Math.hypot(p.x - x, p.y - y);
      if (d > range) continue;
      const attacker = !!e.weapon;
      if (mode === 'balanced' && !attacker && d > CONFIG.targeting.balancedNear * s.range * T) continue;
      if (!this.m.canHit(x, y, tile, team, atk, !!s.lob, e.uid)) continue;
      // closer, more dangerous and more damaged gear first
      const score = -d / T + (attacker ? 6 : 0) + (1 - e.hp / e.maxHp) * 8;
      if (score > bestScore) { bestScore = score; best = { e, tile }; }
    }
    return best;
  }

  /** One sim step: shooters aim and fire (shared projectile system); time / idle counters. */
  step(dt: number): void {
    const m = this.m, T = CONFIG.grid.tile;
    if (this.events.length > 200) this.events.splice(0, this.events.length - 200);   // nobody drawing (tests)
    for (const e of this.list) {
      e.st.time += dt; e.idle += dt;
      const w = e.weapon;
      if (!w) continue;
      w.tick(dt, m.instantReload);
      const s = w.stats, atk = m.shotAtk(e.team, s);
      e.retarget -= dt; e.hold -= dt;
      // is the current target still good?
      let bad: boolean;
      if (e.targetUid) {
        const t = this.byUid.get(e.targetUid);
        bad = !t || !!t.gone || e.mode === 'paint';
      } else {
        bad = e.target < 0 || m.grid.owner[e.target] === e.team || !!m.locked[e.target] || !!this.occupied[e.target] ||
          Math.hypot(m.tileCenter(e.target).x - e.x, m.tileCenter(e.target).y - e.y) > (s.range + 0.5) * T;
        if (!bad && s.lob && e.retarget <= 0) bad = this.blastValue(e.team, e.target) < 3;   // the blast area got painted
      }
      // v0.3.43: aiming at a unit but already over its share → rethink right now
      const over = !!e.targetUid && !wantUnits(e.mode, s.unitShare, e.share);
      if (bad || e.retarget <= 0 || over) {
        e.retarget = 0.5;
        // v0.3.43: a unit only while its role's shot share allows (shotShare.ts);
        // otherwise paint. Paint ↔ unit switches are held a moment (no flip-flop).
        const canSwitch = bad || e.hold <= 0;
        const units = wantUnits(e.mode, s.unitShare, e.share);
        const eqT = units && (canSwitch || e.targetUid) ? this.pickEquipTarget(e.team, e.x, e.y, s, atk, 'equipment') : null;
        if (eqT && (eqT.e.uid !== e.targetUid || bad)) {
          if (!e.targetUid) e.hold = CONFIG.targeting.holdSeconds;
          e.targetUid = eqT.e.uid; e.target = eqT.tile;
        } else if (eqT) e.target = eqT.tile;
        else if (bad || e.targetUid) {
          if (e.targetUid) e.hold = CONFIG.targeting.holdSeconds;
          e.targetUid = 0;
          e.target = s.lob ? this.pickBlastTile(e, s) : m.nearestReachableEnemyTile(e.team, e.x, e.y, s.range);
          // nothing it can paint: a Hybrid / Hunter shoots a unit rather than stand idle
          if (e.target < 0 && unitsWhenNothingToPaint(e.mode, s.unitShare)) {
            const f = this.pickEquipTarget(e.team, e.x, e.y, s, atk, 'equipment');
            if (f) { e.targetUid = f.e.uid; e.target = f.tile; }
          }
        }
      }
      if (e.target < 0) continue;
      const t = m.tileCenter(e.target), dx = t.x - e.x, dy = t.y - e.y;
      e.facing = Math.atan2(dx, -dy);
      if (w.canFire()) {
        m.spawnShot(e.team, e.x, e.y, dx, dy, s, e.uid, s.lob ? Math.hypot(dx, dy) : 0);
        e.st.shots++;
        e.share.record(!!e.targetUid);
        w.consume(false, m.instantReload, m.rand);
      }
    }
  }

  /** Enemy (paintable) tiles in the 3x3 around tile i — how much a cannon blast there would take. */
  blastValue(team: TeamId, i: number): number {
    const grid = this.m.grid, c0 = i % grid.cols, r0 = (i / grid.cols) | 0;
    let n = 0;
    for (let r = r0 - 1; r <= r0 + 1; r++)
      for (let c = c0 - 1; c <= c0 + 1; c++) {
        if (!grid.inBounds(c, r)) continue;
        const j = grid.index(c, r);
        if (!this.m.locked[j] && grid.owner[j] !== team) n++;
      }
    return n;
  }

  /** Cannon paint target: the reachable spot in range whose 3x3 blast takes the most enemy tiles. */
  private pickBlastTile(e: Equip, s: WeaponStats): number {
    const m = this.m, grid = m.grid, T = CONFIG.grid.tile, g = CONFIG.grid;
    const cx = (e.x - g.originX) / T, cy = (e.y - g.originY) / T, R = s.range, R2 = R * R;
    const cand: number[] = [];
    for (let r = Math.max(0, Math.floor(cy - R)); r <= Math.min(grid.rows - 1, Math.ceil(cy + R)); r++)
      for (let c = Math.max(0, Math.floor(cx - R)); c <= Math.min(grid.cols - 1, Math.ceil(cx + R)); c++) {
        if ((c + 0.5 - cx) ** 2 + (r + 0.5 - cy) ** 2 > R2) continue;
        const i = r * grid.cols + c;
        if (grid.owner[i] !== e.team && !m.locked[i] && !this.occupied[i]) cand.push(i);
      }
    if (!cand.length) return -1;
    let best = -1, bestV = 0;
    for (let k = 0; k < 40; k++) {
      const i = cand[Math.floor(m.rand() * cand.length)], v = this.blastValue(e.team, i);
      if (v > bestV && m.canHit(e.x, e.y, i, e.team, 0, true, 0)) { bestV = v; best = i; if (v >= 9) break; }
    }
    return best;
  }
}
