/* =====================================================================
   AIController — the "brain" for any mobile shooter (v0.3.11).
   Used now by the player's commander in Semi-Auto and Auto; the bot's
   commander and future mobile units will use the same class, so both
   teams follow identical rules. It only DECIDES (where to walk, what to
   shoot); the Commander still obeys the normal movement, collision and
   reload rules.

   Priorities, re-checked every TUNING.retargetEvery (0.2 s):
     1. Rescue: enemy paint under me → shoot that tile (and, in Auto,
        walk away from it).
     2. Threat: an enemy unit within threatRange (8 tiles) → shoot it.
        If enemy ground is in the way the shot paints through it, which
        captures the blocking tiles first.
     3. Paint: a front-line tile (touching our colour) within detectRange,
        chosen by the current painting PATTERN (patterns.ts, v0.3.21:
        loose / runs / stripes / rings, switched about once a minute).
        Keeps that target until it's painted (no jittery switching).
   Movement (full Auto only):
     • farther than advanceBeyond (16) from enemy ground → walk to the front
       until within preferMax (12)
     • closer than preferMin (6) → back off to a safer distance
     • otherwise hold position and shoot
   Cheap: one bounded tile scan every 0.2 s, no pathfinding.
   ===================================================================== */
import { CONFIG } from './config';
import { TUNING } from './tuning';
import type { Entity, Match } from './match';
import type { Commander } from './commander';
import { PatternState, pickByPattern } from './patterns';
import { Perlin } from './noise';
import { Coach } from './plays';

/** v0.3.23 Perlin: how fast the walking sway and aim wobble change (cycles-ish per second). */
const SWAY_SPEED = 0.35, WOBBLE_SPEED = 0.6;

/** v0.3.24 brain: what it's doing is only dropped for an option scoring at least this ratio of it, plus this margin. */
const SWITCH_RATIO = 1.3, SWITCH_MARGIN = 8;
type MoveChoice = 'hold' | 'advance' | 'back' | 'roam' | 'play';
const MOVE_CHOICES: MoveChoice[] = ['hold', 'advance', 'back', 'roam', 'play'];
/** v0.3.22: no progress toward a walking goal for this long = give the goal up. */
const STUCK_SECONDS = 3;

export type TargetKind = 'rescue' | 'unit' | 'tile' | null;
type Pt = { x: number; y: number };

export interface AIOutput { moveX: number; moveY: number; target: Pt | null; kind: TargetKind }

export class AIController {
  target: Pt | null = null;
  kind: TargetKind = null;
  /** Distance to the nearest enemy tile, in tiles (for the dev readout). */
  frontTiles = Infinity;
  state: 'hold' | 'advance' | 'back' | 'retreat' | 'roam' | 'play' = 'hold';
  /** v0.3.24: the coach calling plays (plays.ts). */
  readonly coach = new Coach();
  private stuckAt = -999;
  private playSeen = -1;
  private targetTile = -1;
  private targetUnit: Entity | null = null;
  private timer = 0;
  /** v0.3.24: the last movement scores (dev readout). */
  scores: Record<MoveChoice, number> = { hold: 0, advance: 0, back: 0, roam: 0, play: 0 };

  private bestDist = Infinity;
  private stuckSince = 0;
  /** Auto: a reachable enemy tile farther than detection range to walk toward. */
  private far: { x: number; y: number } | null = null;
  /** Painting pattern (loose / runs / stripes / rings), switched about once a minute. */
  readonly paint = new PatternState();
  /** Auto roaming: a front-line tile anywhere on the map we're walking toward. */
  private roamTile = -1;
  private roamGoal: { x: number; y: number } | null = null;
  private rand(m: Match): number { return m.rand(); }
  private farTimer = 0;
  private move: Pt = { x: 0, y: 0 };
  /** v0.3.23: this brain's own smooth-random source (seeded from the match). */
  private noise: Perlin | null = null;

  reset(): void { this.noise = null; this.coach.reset(); this.resetRest(); }
  private resetRest(): void { this.roamTile = -1; this.roamGoal = null; this.far = null; this.farTimer = 0; this.target = null; this.kind = null; this.targetTile = -1; this.targetUnit = null; this.timer = 0; this.state = 'hold'; this.move = { x: 0, y: 0 }; }

  think(m: Match, me: Commander, dt: number, canMove: boolean): AIOutput {
    this.paint.tick(m, dt);
    this.coach.tick(m, me, dt, m.elapsed - this.stuckAt < 4);
    this.timer -= dt;
    if (this.timer <= 0 || !this.valid(m, me)) {
      this.timer = TUNING.retargetEvery;
      this.evaluate(m, me, canMove);
    }
    if (this.kind === 'unit' && this.targetUnit) this.target = { x: this.targetUnit.x, y: this.targetUnit.y };
    // v0.3.22: stand still while the magazine reloads (only escaping enemy paint
    // underfoot still moves you)
    const still = me.weapon.reloading && this.state !== 'retreat';
    const go = canMove && !still;
    let mx = go ? this.move.x : 0, my = go ? this.move.y : 0;
    const nz = this.noise ??= new Perlin(Math.floor(m.rand() * 4294967296));
    const t = m.elapsed;
    // v0.3.23 Perlin walking sway: turn the walking direction a little left or
    // right, smoothly over time, so it walks in gentle curves (not when escaping)
    if ((mx || my) && this.state !== 'retreat' && TUNING.wanderAngle > 0) {
      const a = clamp1(nz.noise1(t * SWAY_SPEED, 1) * 1.6) * TUNING.wanderAngle * Math.PI / 180;
      const cs = Math.cos(a), sn = Math.sin(a);
      [mx, my] = [mx * cs - my * sn, mx * sn + my * cs];
    }
    // v0.3.23 Perlin aim wobble: aim a little off the exact target (never when
    // rescuing the tile under its own feet)
    let target = this.target;
    if (target && this.kind !== 'rescue' && TUNING.aimWobble > 0) {
      const w = TUNING.aimWobble * CONFIG.grid.tile;
      target = { x: target.x + clamp1(nz.noise1(t * WOBBLE_SPEED, 2) * 1.6) * w, y: target.y + clamp1(nz.noise1(t * WOBBLE_SPEED, 3) * 1.6) * w };
    }
    return { moveX: mx, moveY: my, target, kind: this.kind };
  }

  /** Current target still worth shooting? (checked every step, cheap) */
  private valid(m: Match, me: Commander): boolean {
    if (me.mover.grace.size && this.kind !== 'rescue') return false; // paint under me: react now
    if (!this.kind) return true;
    if (this.kind === 'unit') return !!this.targetUnit && (this.targetUnit.hp ?? 1) > 0;
    return this.targetTile >= 0 && m.grid.owner[this.targetTile] !== me.team;
  }

  private evaluate(m: Match, me: Commander, canMove: boolean): void {
    const T = CONFIG.grid.tile, c = me.entity, mv = me.mover;
    const front = m.nearestEnemyTileIndex(me.team, c.x, c.y);
    const frontPt = front >= 0 ? m.tileCenter(front) : null;
    this.frontTiles = frontPt ? Math.hypot(frontPt.x - c.x, frontPt.y - c.y) / T : Infinity;

    // 1) rescue: enemy paint landed under me
    if (mv.grace.size) {
      let best = -1, bd = Infinity;
      for (const i of mv.grace.keys()) {
        const p = m.tileCenter(i), d = Math.hypot(p.x - c.x, p.y - c.y);
        if (d < bd) { bd = d; best = i; }
      }
      this.setTile(m, best, 'rescue');
      // walk away from the paint under me (toward my own ground)
      let ax = 0, ay = 0;
      for (const i of mv.grace.keys()) { const p = m.tileCenter(i); ax += c.x - p.x; ay += c.y - p.y; }
      if (Math.hypot(ax, ay) < 1e-3) { const b = m.baseOf(me.team); ax = b.x - c.x; ay = b.y - c.y; }
      this.setMove(ax, ay); this.state = 'retreat';
      return;
    }

    // 2) threats: enemy units within threat range
    let threat: Entity | null = null, td = TUNING.threatRange * T;
    for (const e of m.entities) {
      if (e.team === me.team || (e.kind !== 'commander' && e.kind !== 'unit') || (e.hp ?? 1) <= 0) continue;
      const d = Math.hypot(e.x - c.x, e.y - c.y);
      if (d <= td) { td = d; threat = e; }
    }
    if (threat) { this.kind = 'unit'; this.targetUnit = threat; this.targetTile = -1; this.target = { x: threat.x, y: threat.y }; }
    else {
      // 3) paint the front line (v0.3.19): keep shooting the current target
      //    until it's painted; then pick a RANDOM enemy tile in range that
      //    touches our colour and can be hit. Falls back to the nearest
      //    reachable tile if nothing in range touches our colour.
      // a new play was called: pick a fresh target for it
      const newPlay = this.coach.since !== this.playSeen;
      this.playSeen = this.coach.since;
      const call = this.coach.call;
      const keepCur = !newPlay && this.kind === 'tile' && this.targetTile >= 0 && m.grid.owner[this.targetTile] !== me.team &&
        !m.locked[this.targetTile] && m.clearShot(c.x, c.y, this.targetTile) &&
        Math.hypot(m.tileCenter(this.targetTile).x - c.x, m.tileCenter(this.targetTile).y - c.y) / T <= TUNING.detectRange;
      let inRange = keepCur ? this.targetTile : -1;
      if (inRange < 0 && this.frontTiles <= TUNING.detectRange) {
        inRange = pickByPattern(m, this.paint, me.team, c.x, c.y, TUNING.detectRange, call.focus);
        if (inRange < 0) inRange = m.nearestReachableEnemyTile(me.team, c.x, c.y, TUNING.detectRange);
      }
      // Full Auto also roams: sometimes it picks a front-line spot ANYWHERE on the
      // map and walks there (shooting only once it's within detection range), so
      // the whole front gets contested instead of one corner.
      if (!canMove) this.roamTile = -1;
      else {
        if (this.roamTile >= 0 && m.grid.owner[this.roamTile] === me.team) this.roamTile = -1;   // that spot got painted
        if (this.roamTile < 0 && !keepCur && this.rand(m) < TUNING.roamChance)
          this.roamTile = m.randomFrontTile(me.team, c.x, c.y, 300);
      }
      if (canMove && this.roamTile >= 0 && m.grid.owner[this.roamTile] !== me.team) {
        const rp = m.tileCenter(this.roamTile), rd = Math.hypot(rp.x - c.x, rp.y - c.y) / T;
        if (rd > TUNING.detectRange || !m.clearShot(c.x, c.y, this.roamTile)) {
          this.roamGoal = rp;          // walk there; keep shooting whatever is in range meanwhile
        } else { inRange = this.roamTile; this.roamTile = -1; this.roamGoal = null; }
      } else { this.roamTile = -1; this.roamGoal = null; }
      if (inRange < 0) {
        this.kind = null; this.target = null; this.targetTile = -1;
        // v0.3.14 fix: nothing shootable nearby (e.g. every close tile hides
        // behind a base) → find the nearest reachable tile anywhere so Auto
        // walks to it instead of standing still. Checked once a second.
        this.farTimer -= TUNING.retargetEvery;
        if (this.farTimer <= 0 || !this.far) {
          this.farTimer = 1;
          const i = m.nearestReachableEnemyTile(me.team, c.x, c.y, 200);
          this.far = i >= 0 ? m.tileCenter(i) : null;
        }
      } else this.far = null;
      if (inRange >= 0 && !keepCur) this.setTile(m, inRange, 'tile');
    }

    // movement (only used in full Auto)
    // distance to the ground we can actually shoot (falls back to the nearest enemy tile)
    const D = this.kind === 'tile' && this.target ? Math.hypot(this.target.x - c.x, this.target.y - c.y) / T
      : this.far ? Math.hypot(this.far.x - c.x, this.far.y - c.y) / T : this.frontTiles;
    const prevState = this.state;
    // v0.3.24 BRAIN (from Galaxy Defenders' mind.ts): every movement option
    // scores itself 0–100; the best one wins, but what it's already doing is
    // HELD TO (commitment): it only switches when another option clearly beats
    // it (SWITCH_RATIO x its score + SWITCH_MARGIN), or in an emergency.
    const sc: Record<MoveChoice, number> = { hold: 0, advance: 0, back: 0, roam: 0, play: 0 };
    const near = Math.min(D, this.frontTiles);   // backing off is about the CLOSEST enemy ground
    // the called play can dare closer (fast break, press) or keep extra room (prevent defense)
    const call = this.coach.call, goal = call.goal;
    const minD = Math.max(1, Math.min(TUNING.preferMax - 1, TUNING.preferMin + call.backOff));
    const goalD = goal ? Math.hypot(goal.x - c.x, goal.y - c.y) / T : 0;
    sc.hold = this.kind ? 30 : 5;                                     // something to shoot: stay and shoot it
    if (!this.kind && (frontPt || this.far)) sc.advance = 50;         // nothing to shoot here: go find something
    if (D > TUNING.advanceBeyond) sc.advance = Math.max(sc.advance, 40 + (D - TUNING.advanceBeyond) * 3);
    else if (prevState === 'advance' && D > TUNING.preferMax) sc.advance = Math.max(sc.advance, 35);   // finish the walk in
    if (near < minD) sc.back = 60 + (minD - near) * 10;
    else if (prevState === 'back' && near < Math.min(minD + 2, TUNING.preferMax)) sc.back = 40;   // a little extra room
    if (this.roamGoal) sc.roam = 55;
    // the play wants us over there: walk until it's within shooting distance
    // (preferMax), then stop and paint — never all the way onto the front edge
    if (goal && goalD > TUNING.preferMax + 3) sc.play = 52;
    else if (goal && prevState === 'play' && goalD > TUNING.preferMax) sc.play = 40;   // finish getting there
    let best: MoveChoice = 'hold';
    for (const k of MOVE_CHOICES) if (sc[k] > sc[best]) best = k;
    let st: typeof this.state = best;
    if (prevState !== 'retreat') {
      const cur = prevState as MoveChoice, curScore = sc[cur];
      const emergency = best === 'back' && near < minD - 2;
      if (curScore > 0 && !emergency && sc[best] < curScore * SWITCH_RATIO + SWITCH_MARGIN) st = cur;   // held to
    }
    if (st === 'back' && this.roamGoal) { this.roamTile = -1; this.roamGoal = null; }   // backing off ends a roam
    this.scores = sc;
    // walking but not getting anywhere (e.g. a base in the way)? give up that
    // goal after a few seconds instead of pushing against it all match (v0.3.22)
    const moving = st === 'roam' || st === 'advance' || st === 'play';
    if (moving) {
      const g = st === 'roam' ? this.roamGoal : st === 'play' ? goal : (this.far ?? this.target ?? frontPt);
      const dist = g ? Math.hypot(g.x - c.x, g.y - c.y) : 0;
      if (dist < this.bestDist - T) { this.bestDist = dist; this.stuckSince = m.elapsed; }
      else if (m.elapsed - this.stuckSince > STUCK_SECONDS) {
        this.roamTile = -1; this.roamGoal = null; this.far = null; this.farTimer = 0;
        this.bestDist = Infinity; this.stuckSince = m.elapsed;
        st = 'hold'; this.stuckAt = m.elapsed;   // (the coach hears about it: cut-through)
      }
    } else { this.bestDist = Infinity; this.stuckSince = m.elapsed; }
    this.state = st;
    const tooCloseUnit = threat && td < TUNING.preferMin * T;

    if (tooCloseUnit) this.setMove(c.x - threat!.x, c.y - threat!.y);
    else if (this.state === 'advance' && (this.target || this.far || frontPt)) {
      const goal = this.kind === 'tile' && this.target ? this.target : this.far ?? frontPt!;
      this.setMove(goal.x - c.x, goal.y - c.y);
    }
    else if (this.state === 'roam' && this.roamGoal) this.setMove(this.roamGoal.x - c.x, this.roamGoal.y - c.y);
    else if (this.state === 'play' && goal) this.setMove(goal.x - c.x, goal.y - c.y);
    else if (this.state === 'back' && frontPt) this.setMove(c.x - frontPt.x, c.y - frontPt.y);
    else this.move = { x: 0, y: 0 };
  }

  private setTile(m: Match, i: number, kind: TargetKind): void {
    this.kind = kind; this.targetTile = i; this.targetUnit = null;
    this.target = i >= 0 ? m.tileCenter(i) : null;
  }

  private setMove(x: number, y: number): void {
    const l = Math.hypot(x, y);
    this.move = l > 1e-6 ? { x: x / l, y: y / l } : { x: 0, y: 0 };
  }
}

/** Clamp to -1..1 (noise rarely reaches ±1, so callers stretch it a bit first). */
function clamp1(v: number): number { return v < -1 ? -1 : v > 1 ? 1 : v; }
