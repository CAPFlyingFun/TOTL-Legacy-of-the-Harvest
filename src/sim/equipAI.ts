/* =====================================================================
   Equipment strategy (v0.3.27, Phase 4A) — how an AI side buys and places
   fixed equipment. Same placement, capacity and point rules as the player.

   Every ~1.5 s it looks at:
     • battle points and free equipment slots
     • where enemy ground is (the front line)
     • what its existing turrets already cover (no stacking them up)
     • defensive needs (turrets with no shield wall in front of them)
     • valid spots only (own territory, off bases, no overlaps)
   and buys at most one thing:
     1. a SHIELD WALL in front of an unshielded turret that faces enemy
        ground (one shield per turret), or else
     2. a RAPID TURRET 3–8 tiles behind the front where it would cover the
        most enemy tiles nobody else covers — only if that's enough to be
        worth it (no overlapping or pointless turrets).
   Cheap: a few dozen candidate spots, each scored with a small tile scan.
   ===================================================================== */
import { CONFIG, WEAPONS, type TeamId } from './config';
import { footprint, snapFootprint, type Equip } from './equipment';
import type { Match } from './match';

/** How often an AI side thinks about equipment (s). */
const THINK_EVERY = 1.5;
/** A new turret must cover at least this many enemy tiles that no friendly turret covers. */
const MIN_NEW_COVERAGE = 35;
/** Candidate turret spots tried per think. */
const CANDIDATES = 40;

export class EquipmentAI {
  private timer: number;
  /** Last decision, for the dev readout. */
  last = '';

  constructor(readonly team: TeamId, offset = 0) { this.timer = 2 + offset; }

  tick(m: Match, dt: number): void {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = THINK_EVERY;
    const sys = m.equipment, free = sys.capacity() - sys.slotsUsed(this.team);
    if (free <= 0) { this.last = 'no free slots'; return; }
    if (this.tryShield(m)) return;
    this.tryTurret(m);
  }

  /** A shield wall in front of a turret that has enemy ground in range and no shield yet. */
  private tryShield(m: Match): boolean {
    const s = WEAPONS.shieldWall, sys = m.equipment;
    if (m.points[this.team] < s.cost || sys.slotsUsed(this.team) + s.slots > sys.capacity()) return false;
    const mine = sys.list.filter(e => e.team === this.team);
    const turrets = mine.filter(e => e.kind === 'rapidGunTurret'), shields = mine.filter(e => e.kind === 'shieldWall');
    if (shields.length >= turrets.length) return false;
    const T = CONFIG.grid.tile;
    for (const t of turrets) {
      if (shields.some(w => Math.hypot(w.x - t.x, w.y - t.y) < 5 * T)) continue;   // already shielded
      const fi = m.nearestEnemyTileIndex(this.team, t.x, t.y);
      if (fi < 0) continue;
      const f = m.tileCenter(fi), dx = f.x - t.x, dy = f.y - t.y, d = Math.hypot(dx, dy);
      if (d / T > WEAPONS.rapidGunTurret.range) continue;          // nothing to defend against yet
      // 2–3 tiles toward the enemy, turned across the line of fire
      const rot = Math.abs(dx) > Math.abs(dy) ? 1 : 0;            // enemy left/right → wall stands vertical
      for (const k of [2.5, 2, 3, 1.5]) {
        const px = t.x + dx / d * k * T, py = t.y + dy / d * k * T;
        const fp = footprint('shieldWall', rot), at = snapFootprint(px, py, fp.w, fp.h);
        if (sys.place(this.team, 'shieldWall', at.col, at.row, rot)) { this.last = 'shield wall in front of a turret'; return true; }
      }
    }
    return false;
  }

  /** A turret where it covers the most enemy ground nobody covers yet. */
  private tryTurret(m: Match): boolean {
    const s = WEAPONS.rapidGunTurret, sys = m.equipment;
    if (m.points[this.team] < s.cost) { this.last = 'saving points'; return false; }
    if (sys.slotsUsed(this.team) + s.slots > sys.capacity()) return false;
    const T = CONFIG.grid.tile, mine = sys.list.filter(e => e.team === this.team && e.kind === 'rapidGunTurret');
    const front = m.frontTiles(this.team, m.bases.find(b => b.team === this.team)!.x, m.bases.find(b => b.team === this.team)!.y, 400);
    if (!front.length) { this.last = 'no front'; return false; }
    const home = m.baseOf(this.team), fp = footprint('rapidGunTurret', 0);
    let best: { col: number; row: number } | null = null, bestScore = -1;
    for (let n = 0; n < CANDIDATES; n++) {
      const f = m.tileCenter(front[Math.floor(m.rand() * front.length)]);
      // step back from the front toward home, 3–8 tiles
      const hx = home.x - f.x, hy = home.y - f.y, hl = Math.hypot(hx, hy) || 1, back = 3 + m.rand() * 5;
      const px = f.x + hx / hl * back * T, py = f.y + hy / hl * back * T;
      const at = snapFootprint(px, py, fp.w, fp.h);
      if (sys.placeError(this.team, 'rapidGunTurret', at.col, at.row, 0, true)) continue;
      const score = this.newCoverage(m, at.col + fp.w / 2, at.row + fp.h / 2, s.range, mine);
      if (score > bestScore) { bestScore = score; best = at; }
    }
    if (!best || bestScore < MIN_NEW_COVERAGE) { this.last = `no good turret spot (${Math.max(0, bestScore)} new tiles)`; return false; }
    const ok = !!sys.place(this.team, 'rapidGunTurret', best.col, best.row, 0);
    this.last = ok ? `turret covering ${bestScore} new enemy tiles` : 'placement failed';
    return ok;
  }

  /** Enemy tiles within `range` of (cx,cy) (tile units) that no friendly turret already covers. */
  private newCoverage(m: Match, cx: number, cy: number, range: number, turrets: Equip[]): number {
    const g = m.grid, T = CONFIG.grid.tile, r2 = range * range;
    const cov = turrets.map(t => ({ x: (t.x - CONFIG.grid.originX) / T, y: (t.y - CONFIG.grid.originY) / T }));
    let n = 0;
    for (let r = Math.max(0, Math.floor(cy - range)); r <= Math.min(g.rows - 1, Math.ceil(cy + range)); r += 1)
      for (let c = Math.max(0, Math.floor(cx - range)); c <= Math.min(g.cols - 1, Math.ceil(cx + range)); c += 1) {
        const dx = c + 0.5 - cx, dy = r + 0.5 - cy;
        if (dx * dx + dy * dy > r2) continue;
        const i = r * g.cols + c, o = g.owner[i];
        if (o === this.team || m.locked[i]) continue;
        if (cov.some(t => (c + 0.5 - t.x) ** 2 + (r + 0.5 - t.y) ** 2 <= r2)) continue;
        n++;
      }
    return n;
  }
}
