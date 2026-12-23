/* =====================================================================
   Equipment strategy (v0.3.27; v0.3.29 Phase 4B.3 rework) — how an AI side
   buys, places, points and retires fixed equipment. Same placement,
   capacity, point and retire rules as the player.

   v0.3.134 A FAIR START (Joshua, Dec 23 2026). The player's side used to take its first look 0.7 s after the other's, in
   every match; with a Cannon in the loadout that head start snowballed (32% wins against 64%). Looking at the very same
   moment is not fair either: one team is always handled first. So each side now looks at its OWN slightly random
   moments, the first and every one after it: someone is often a little quicker, and it is as likely to be either team.
   The moments come from the match's seed (the same seed still plays the same match).

   Every ~1.5 s it looks at its battle points (passive income + Capture
   Energy), free slots, the front line, its own gear and the ENEMY's gear,
   then does at most one thing, best first:
     1. RETIRE gear that has done nothing for a long while (no tiles, no
        damage, no hits taken) — only when the slots are wanted, and never
        two in a row (hysteresis), so it doesn't churn. No refund.
     2. COUNTER enemy attackers (turrets / cannons) that threaten its ground:
        a Cannon placed so they're inside its 25-tile range (lobbed shells
        fly over ground; 30 damage to every enemy gear in the blast).
     3. a SHIELD WALL between an attacker of ours and what is shooting it —
        only when it's under fire (hit in the last 10 s) or an enemy
        attacker can reach it — turned across the line of fire.
     4. a RAPID TURRET 3–8 tiles behind the front where it covers the most
        enemy tiles nobody else covers.
     5. a CANNON well behind the front where its blasts reach the most
        enemy ground (only once it already has turrets working).
   Points about to hit the cap are spent instead of wasted (lower bar).
   Targeting modes of its own gear: Balanced by default; its cannons switch
   to Equipment when the enemy has 3+ attackers (held 10 s at least).
   Cheap: a few dozen candidate spots, each scored with a small tile scan.
   ===================================================================== */
import { CONFIG, TEAM, type TeamId } from './config';
import { footprint, snapFootprint, type DeployKind, type Equip } from './equipment';
import { rngNext } from './scenarios';
import type { Match } from './match';

/** How often an AI side thinks about equipment (s), and how much sooner or later than that each look may come (its share). */
const THINK_EVERY = 1.5, THINK_VARY = 0.2;
/** v0.3.134 its first look: this long after the start (s), and up to this much later. */
const FIRST_LOOK = 2, FIRST_VARY = 0.7;
/** A new turret must cover at least this many enemy tiles that no friendly turret covers. */
const MIN_NEW_COVERAGE = 35;
/** Candidate spots tried per think. */
const CANDIDATES = 40;
/** Attackers that achieved nothing for this long (s) can be retired… */
const IDLE_RETIRE = 30;
/** …and after one retirement it waits this long before the next (s). */
const RETIRE_COOLDOWN = 20;
/** Shields with no hits for this long (s) can be retired. */
const SHIELD_IDLE_RETIRE = 45;
/** Own gear's mode changes are held at least this long (s). */
const MODE_HOLD = 10;

export class EquipmentAI {
  private timer: number;
  private lastRetire = -999;
  private modeSince = -999;
  /** Last decision, for the dev readout. */
  last = '';
  /** Counts for reports: what it did. */
  readonly did: Record<string, number> = {};

  /** v0.3.134 its own random stream (saved with the match), so its moments never disturb the match's other choices */
  private moments: { a: number };

  /** @param seed the match's: the two teams' streams differ by their team alone, whichever side the player is on */
  constructor(readonly team: TeamId, seed = 0) {
    this.moments = { a: (seed ^ Math.imul(team, 0x9e3779b1)) >>> 0 };
    this.timer = FIRST_LOOK + this.chance() * FIRST_VARY;
  }
  /** 0..1 (a match saved before v0.3.134 has no stream: one from its team) */
  private chance(): number { return rngNext(this.moments ??= { a: Math.imul(this.team, 0x9e3779b1) >>> 0 }); }

  /**
   * v0.3.31: `deploy` and `retire` are separate switches (the player can let
   * the AI do either, both or neither, in any control mode).
   */
  tick(m: Match, dt: number, deploy = true, retire = true): void {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = THINK_EVERY * (1 - THINK_VARY + 2 * THINK_VARY * this.chance());
    if (deploy && CONFIG.targeting.coachSwitches) this.setModes(m);   // v0.3.43: off — units keep their roles
    const near = this.points(m) >= m.pointCap - 1;   // about to waste income: spend
    if (retire && this.tryRetire(m, deploy)) return;
    if (!deploy) return;
    if (this.free(m) <= 0) { this.last = 'no free slots'; return; }
    if (this.tryCounter(m)) return;
    if (this.tryShield(m)) return;
    if (this.tryTable(m)) return;
    if (this.tryTurret(m, near)) return;
    this.tryCannonPaint(m, near);
  }

  private note(what: string, key: string): true { this.last = what; this.did[key] = (this.did[key] ?? 0) + 1; return true; }
  /** Energy / slots it may use: what the player set aside for a PLANNED piece is left alone. */
  private points(m: Match): number { return m.points[this.team] - m.reserved[this.team].cost; }
  private free(m: Match): number { return m.equipment.capacity() - m.equipment.slotsUsed(this.team) - m.reserved[this.team].slots; }
  private can(m: Match, kind: DeployKind): boolean {
    const s = m.defs[kind];
    return this.points(m) >= s.cost && this.free(m) >= s.slots;
  }
  private mine(m: Match): Equip[] { return m.equipment.list.filter(e => e.team === this.team); }
  private enemyAttackers(m: Match): Equip[] { return m.equipment.list.filter(e => e.team !== this.team && e.weapon); }

  /** Own gear's targeting modes (held MODE_HOLD s so they don't flip-flop). */
  private setModes(m: Match): void {
    if (m.elapsed - this.modeSince < MODE_HOLD) return;
    const heavy = this.enemyAttackers(m).length >= 3;
    let changed = false;
    for (const e of this.mine(m)) {
      if (!e.weapon) continue;
      const want = e.kind === 'cannon' && heavy ? 'equipment' : 'balanced';
      if (e.mode !== want) { e.mode = want; changed = true; }
    }
    if (changed) this.modeSince = m.elapsed;
  }

  /**
   * 1. Retire the least useful piece when its slots are wanted: an attacker
   * that has captured nothing and damaged nothing for IDLE_RETIRE s, or a
   * shield nobody has shot at for SHIELD_IDLE_RETIRE s. One at a time.
   */
  private tryRetire(m: Match, deploying: boolean): boolean {
    if (m.elapsed - this.lastRetire < RETIRE_COOLDOWN) return false;
    const cheapest = Math.min(m.defs.rapidGunTurret.cost, m.defs.shieldWall.cost);
    // only when its own deploying wants the slots (energy for a new piece, under 2 free);
    // retire-only (deploy off): an idle piece is retired once it has done nothing for long enough
    if (deploying && (this.free(m) >= 2 || this.points(m) < cheapest)) return false;
    let worst: Equip | null = null, worstIdle = 0;
    for (const e of this.mine(m)) {
      if (e.kind === 'reloadTable') continue;   // (v0.3.75: a reload table is never "idle": it is there for the trips)
      const limit = e.weapon ? IDLE_RETIRE : SHIELD_IDLE_RETIRE;
      if (e.st.time < limit || e.idle < limit) continue;
      if (e.idle > worstIdle) { worstIdle = e.idle; worst = e; }
    }
    if (!worst) return false;
    m.equipment.retire(worst.uid);
    this.lastRetire = m.elapsed;
    return this.note(`retired an idle ${m.defs[worst.kind].short} (${Math.round(worstIdle)} s without effect)`, 'retire');
  }

  /** Enemy attackers that threaten our ground: our nearest tile is inside their range. */
  private threats(m: Match): Equip[] {
    const T = CONFIG.grid.tile;
    return this.enemyAttackers(m).filter(e => {
      const r = m.defs[e.kind].range, f = m.nearestEnemyTileIndex(e.team, e.x, e.y);   // nearest tile THEY can paint = ours
      if (f < 0) return false;
      const p = m.tileCenter(f);
      return Math.hypot(p.x - e.x, p.y - e.y) / T <= r + 2;
    });
  }

  /** 2. A cannon that can reach the enemy attackers hurting us. */
  private tryCounter(m: Match): boolean {
    const threats = this.threats(m);
    if (!threats.length) return false;
    const T = CONFIG.grid.tile, R = m.defs.cannon.range;
    // a cannon of ours already reaching them? then nothing new
    const cannons = this.mine(m).filter(e => e.kind === 'cannon');
    const uncovered = threats.filter(t => !cannons.some(c => Math.hypot(c.x - t.x, c.y - t.y) / T <= R - 1));
    if (!uncovered.length) return false;
    if (!this.can(m, 'cannon')) {
      // save up for it (don't spend on lesser gear) when it's close
      if (this.free(m) >= m.defs.cannon.slots && this.points(m) >= m.defs.cannon.cost - 2) { this.last = 'saving for a cannon'; return true; }
      return false;
    }
    const home = m.baseOf(this.team), fp = footprint('cannon', 0, m.defs);
    let best: { col: number; row: number } | null = null, bestScore = 0;
    for (let n = 0; n < CANDIDATES; n++) {
      const t = uncovered[n % uncovered.length];
      // somewhere on our side, 12–22 tiles from the target, toward home
      const hx = home.x - t.x, hy = home.y - t.y, hl = Math.hypot(hx, hy) || 1;
      const back = 12 + m.rand() * 10, side = (m.rand() - 0.5) * 16;
      const px = t.x + (hx / hl * back - hy / hl * side) * T, py = t.y + (hy / hl * back + hx / hl * side) * T;
      const at = snapFootprint(px, py, fp.w, fp.h);
      if (m.equipment.placeError(this.team, 'cannon', at.col, at.row, 0, true, true)) continue;
      const cx = m.tileCenter(m.grid.index(at.col + 1, at.row + 1));
      let score = 0;
      for (const u of uncovered) if (Math.hypot(u.x - cx.x, u.y - cx.y) / T <= R - 1) score += 10;
      // farther from enemy ground = safer
      const f = m.nearestEnemyTileIndex(this.team, cx.x, cx.y);
      if (f >= 0) { const q = m.tileCenter(f); score += Math.min(8, Math.hypot(q.x - cx.x, q.y - cx.y) / T / 2); }
      if (score > bestScore) { bestScore = score; best = at; }
    }
    if (!best || bestScore < 10) return false;
    if (!m.equipment.place(this.team, 'cannon', best.col, best.row, 0)) return false;
    return this.note(`cannon to counter ${uncovered.length} enemy attacker${uncovered.length > 1 ? 's' : ''}`, 'counter');
  }

  /** 3. A shield wall in front of one of our attackers that has no shield yet. */
  private tryShield(m: Match): boolean {
    if (!this.can(m, 'shieldWall')) return false;
    const T = CONFIG.grid.tile, mine = this.mine(m);
    const guns = mine.filter(e => e.weapon), shields = mine.filter(e => e.kind === 'shieldWall');
    if (shields.length >= guns.length) return false;
    const foes = this.enemyAttackers(m);
    for (const t of guns) {
      if (shields.some(w => Math.hypot(w.x - t.x, w.y - t.y) < (t.w / 2 + 4) * T)) continue;   // already shielded
      // the danger: the nearest enemy attacker that can reach it, else (when it's
      // being shot at) the nearest enemy ground in its range
      let dx = 0, dy = 0, d = Infinity;
      for (const f of foes) {
        const fd = Math.hypot(f.x - t.x, f.y - t.y);
        if (fd / T <= m.defs[f.kind].range + 2 && fd < d) { d = fd; dx = f.x - t.x; dy = f.y - t.y; }
      }
      if (d === Infinity) {
        if (t.lastHit < 0 || m.elapsed - t.lastHit > 10) continue;   // nobody is shooting at it: no shield needed
        const fi = m.nearestEnemyTileIndex(this.team, t.x, t.y);
        if (fi < 0) continue;
        const f = m.tileCenter(fi); dx = f.x - t.x; dy = f.y - t.y; d = Math.hypot(dx, dy);
        if (d / T > m.defs[t.kind].range) continue;                // nothing to defend against yet
      }
      // (v0.3.130 the danger exactly on the gun's centre: no way to face, no wall — d = 0 gave NaN positions)
      if (!(d > 0.001) || !Number.isFinite(dx) || !Number.isFinite(dy)) continue;
      const rot = Math.abs(dx) > Math.abs(dy) ? 1 : 0;            // enemy left/right → wall stands vertical
      const off = t.w / 2 + 1;
      for (const k of [off + 0.5, off, off + 1, off + 1.5]) {
        const px = t.x + dx / d * k * T, py = t.y + dy / d * k * T;
        const fp = footprint('shieldWall', rot, m.defs), at = snapFootprint(px, py, fp.w, fp.h);
        if (m.equipment.place(this.team, 'shieldWall', at.col, at.row, rot)) return this.note(`shield wall in front of a ${m.defs[t.kind].short}`, 'shield');
      }
    }
    return false;
  }

  /**
   * v0.3.75 3b. A Reload Table (when it is in the loadout): one, where its character fights, once that is far from
   * every table it has — on its own ground, a few tiles back from the character toward its base.
   */
  private tryTable(m: Match): boolean {
    if (!m.hasUnit(this.team, 'reloadTable') || !this.can(m, 'reloadTable')) return false;
    if (this.mine(m).some(e => e.kind === 'reloadTable')) return false;
    const me = m.commanders.find(c => c.team === this.team);
    if (!me) return false;
    const T = CONFIG.grid.tile, c = me.entity, tables = m.tablesFor(this.team);
    const near = Math.min(...tables.map(t => Math.hypot(t.spot.x - c.x, t.spot.y - c.y))) / T;
    if (near < 25) return false;
    const back = this.team === TEAM.ORANGE ? 1 : -1;   // (Orange's base is down the field: +y)
    for (const k of [4, 6, 8, 3, 10]) for (const side of [0, -4, 4]) {
      const fp = footprint('reloadTable', 0, m.defs), at = snapFootprint(c.x + side * T, c.y + back * k * T, fp.w, fp.h);
      if (m.equipment.place(this.team, 'reloadTable', at.col, at.row, 0)) return this.note('a reload table near its character', 'table');
    }
    return false;
  }

  /** 4. A turret where it covers the most enemy ground nobody covers yet. */
  private tryTurret(m: Match, spendNow: boolean): boolean {
    const s = m.defs.rapidGunTurret;
    if (!this.can(m, 'rapidGunTurret')) { if (this.points(m) < s.cost) this.last = 'saving points'; return false; }
    const T = CONFIG.grid.tile, mine = this.mine(m).filter(e => e.kind === 'rapidGunTurret');
    const home = m.baseOf(this.team);
    const front = m.frontTiles(this.team, home.x, home.y, 400);
    if (!front.length) { this.last = 'no front'; return false; }
    const fp = footprint('rapidGunTurret', 0, m.defs);
    let best: { col: number; row: number } | null = null, bestScore = -1;
    for (let n = 0; n < CANDIDATES; n++) {
      const f = m.tileCenter(front[Math.floor(m.rand() * front.length)]);
      const hx = home.x - f.x, hy = home.y - f.y, hl = Math.hypot(hx, hy) || 1, back = 3 + m.rand() * 5;
      const at = snapFootprint(f.x + hx / hl * back * T, f.y + hy / hl * back * T, fp.w, fp.h);
      if (m.equipment.placeError(this.team, 'rapidGunTurret', at.col, at.row, 0, true, true)) continue;
      const score = this.newCoverage(m, at.col + fp.w / 2, at.row + fp.h / 2, s.range, mine);
      if (score > bestScore) { bestScore = score; best = at; }
    }
    const need = spendNow ? MIN_NEW_COVERAGE / 2 : MIN_NEW_COVERAGE;
    if (!best || bestScore < need) { this.last = `no good turret spot (${Math.max(0, bestScore)} new tiles)`; return false; }
    if (!m.equipment.place(this.team, 'rapidGunTurret', best.col, best.row, 0)) { this.last = 'placement failed'; return false; }
    return this.note(`turret covering ${bestScore} new enemy tiles`, 'turret');
  }

  /** 5. A cannon behind the front where its blasts reach the most enemy ground. */
  private tryCannonPaint(m: Match, spendNow: boolean): boolean {
    if (!this.can(m, 'cannon')) return false;
    const mine = this.mine(m);
    if (mine.filter(e => e.kind === 'rapidGunTurret').length < 2) return false;
    if (mine.filter(e => e.kind === 'cannon').length >= 2 && !spendNow) return false;
    const T = CONFIG.grid.tile, R = m.defs.cannon.range, home = m.baseOf(this.team);
    const front = m.frontTiles(this.team, home.x, home.y, 400);
    if (!front.length) return false;
    const fp = footprint('cannon', 0, m.defs), cannons = mine.filter(e => e.kind === 'cannon');
    let best: { col: number; row: number } | null = null, bestScore = -1;
    for (let n = 0; n < CANDIDATES; n++) {
      const f = m.tileCenter(front[Math.floor(m.rand() * front.length)]);
      const hx = home.x - f.x, hy = home.y - f.y, hl = Math.hypot(hx, hy) || 1, back = 8 + m.rand() * 8;
      const at = snapFootprint(f.x + hx / hl * back * T, f.y + hy / hl * back * T, fp.w, fp.h);
      if (m.equipment.placeError(this.team, 'cannon', at.col, at.row, 0, true, true)) continue;
      const score = this.newCoverage(m, at.col + fp.w / 2, at.row + fp.h / 2, R, cannons);
      if (score > bestScore) { bestScore = score; best = at; }
    }
    if (!best || bestScore < 60) return false;
    if (!m.equipment.place(this.team, 'cannon', best.col, best.row, 0)) return false;
    return this.note(`cannon reaching ${bestScore} enemy tiles`, 'cannon');
  }

  /** Enemy tiles within `range` of (cx,cy) (tile units) that none of `others` already covers. */
  private newCoverage(m: Match, cx: number, cy: number, range: number, others: Equip[]): number {
    const g = m.grid, T = CONFIG.grid.tile, r2 = range * range;
    const cov = others.map(t => ({ x: (t.x - CONFIG.grid.originX) / T, y: (t.y - CONFIG.grid.originY) / T }));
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
