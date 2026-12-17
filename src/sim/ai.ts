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
     2. Equipment (v0.3.29): by the TARGETING MODE (paint / equipment /
        balanced) — enemy gear a shot can actually reach. Characters are
        NEVER targets: they can't be damaged.
     3. Paint: a front-line tile (touching our colour) within detectRange,
        chosen by the current painting PATTERN (patterns.ts, v0.3.21:
        loose / runs / stripes / rings, switched about once a minute).
        Keeps that target until it's painted (no jittery switching).
   Movement (full Auto only):
     • farther than advanceBeyond (16) from enemy ground → walk to the front
       until within preferMax (12)
     • closer than preferMin (6) → back off to a safer distance
     • otherwise hold position and shoot
     • v0.3.25 TACTICAL AVOIDANCE: an enemy unit closer than avoidUntil (30
       tiles) → a gentle nudge away that grows as it closes in; closer than
       avoidStart (20) → slide away ALONG the front line toward enemy ground
       it can paint (not just retreat); keeps aiming and
       painting meanwhile, and may reposition during a reload. Each unit can
       have its own distances / strength, or ignore avoidance.
     • v0.3.25 CORRIDORS: with no splash the Rapid Gun paints one tile per hit,
       and the commander is ~2.4 tiles wide, so before walking on it paints
       every enemy tile its body would touch on the way (a 3-tile-wide lane).
   Cheap: one bounded tile scan every 0.2 s, no pathfinding.
   ===================================================================== */
import { ShotShare, wantUnits, unitsWhenNothingToPaint } from './shotShare';
import { CONFIG } from './config';
import { TUNING } from './tuning';
import type { Entity, Match } from './match';
import type { Commander } from './commander';
import { PatternState, pickByPattern } from './patterns';
import { Perlin } from './noise';
import { Coach } from './plays';
import { blockedUnder } from './movement';
import { pickFront } from './aimTargets';

/** v0.3.23 Perlin: how fast the walking sway and aim wobble change (cycles-ish per second). */
const SWAY_SPEED = 0.35, WOBBLE_SPEED = 0.6;

/** v0.3.24 brain: what it's doing is only dropped for an option scoring at least this ratio of it, plus this margin. */
const SWITCH_RATIO = 1.3, SWITCH_MARGIN = 8;
type MoveChoice = 'hold' | 'advance' | 'back' | 'roam' | 'play' | 'avoid';
const MOVE_CHOICES: MoveChoice[] = ['hold', 'advance', 'back', 'roam', 'play', 'avoid'];

/** v0.3.25: one unit's tactical-avoidance settings (tiles; strength 0 = ignore avoidance). */
export interface AvoidSettings { on: boolean; start: number; until: number; strength: number }
/** Avoidance tries this many walking directions (every 22.5°). */
const AVOID_HEADINGS = 16;
/** v0.3.22: no progress toward a walking goal for this long = give the goal up. */
const STUCK_SECONDS = 3;

export type TargetKind = 'rescue' | 'equip' | 'tile' | null;
type Pt = { x: number; y: number };

export interface AIOutput { moveX: number; moveY: number; target: Pt | null; kind: TargetKind }

/**
 * v0.3.132 GAME TUNING: how far Auto looks for tiles to paint. On (`markerRange`), its marker's own range -- a Rifle (80)
 * or a Launcher (100) picks targets far off, a Scatter Gun close in; off, as before v0.3.132: the marker's range or the
 * detection range (TUNING.detectRange, 20 tiles), whichever is shorter. `perMarker`: each marker's own `aiReach` (config.ts:
 * the Launcher 100, the Scatter Gun 20, the others 30), never past its range.
 */
export const AI_REACH = { markerRange: true, perMarker: false };
/**
 * v0.3.132 GAME TUNING (an experiment, off): Auto keeps its distance from the front by its marker's range -- the TUNING
 * distances (preferMin 6, preferMax 12, advanceBeyond 16, made for 20 tiles) times range / 20, at least 0.75 and at most 2
 * times: a Rifle or Launcher paints from farther back, a Scatter Gun closer in.
 */
export const AI_STANDOFF = { on: false };
export function standoffFor(range: number): { pMin: number; pMax: number; adv: number } {
  const k = AI_STANDOFF.on ? Math.max(0.75, Math.min(2, range / 20)) : 1;
  return { pMin: TUNING.preferMin * k, pMax: TUNING.preferMax * k, adv: TUNING.advanceBeyond * k };
}
/** v0.3.132 GAME TUNING: how far (tiles) Auto looks for the next tile the same way as its last (nextTheSameWay) */
const NEXT_REACH = 30;
export const aiReach = (range: number, own?: number): number =>
  (!AI_REACH.markerRange ? Math.min(TUNING.detectRange, range) : AI_REACH.perMarker && own ? Math.min(range, own) : range);

export class AIController {
  target: Pt | null = null;
  kind: TargetKind = null;
  /** Distance to the nearest enemy tile, in tiles (for the dev readout). */
  frontTiles = Infinity;
  state: 'hold' | 'advance' | 'back' | 'retreat' | 'roam' | 'play' | 'avoid' = 'hold';
  /**
   * v0.3.25: this unit's own avoidance settings (null = the shared ones in
   * 🛠 Tuning). Future units can keep a different distance, avoid harder or
   * softer, or ignore avoidance completely ({ on: false }).
   */
  avoidance: Partial<AvoidSettings> | null = null;
  /** Distance to the nearest enemy unit, in tiles (dev readout / tests). */
  foeTiles = Infinity;
  private avoidDir: Pt | null = null;
  /** v0.3.24: the coach calling plays (plays.ts). */
  readonly coach = new Coach();
  private stuckAt = -999;
  private playSeen = -1;
  private targetTile = -1;
  /** v0.3.29: uid of the enemy equipment being shot at (kind 'equip'). */
  targetUid = 0;
  /** Seconds before the paint/equipment choice may change again (no flip-flopping). */
  private modeHold = 0;
  /** v0.3.43: recent shots at units vs tiles (keeps the role's share). */
  readonly share = new ShotShare();
  /** Remember one shot the player fired at what the AI aimed for. */
  recordShot(): void { this.share.record(this.kind === 'equip'); }
  private timer = 0;
  /** v0.3.24: the last movement scores (dev readout). */
  scores: Record<MoveChoice, number> = { hold: 0, advance: 0, back: 0, roam: 0, play: 0, avoid: 0 };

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
  /** v0.3.83 match time until which it keeps working the area it walked to (no new roam or play walk) */
  private stayUntil = -1;
  /** (tests, Developer menu) still working the area it walked to */
  staying(m: Match): boolean { return m.elapsed < this.stayUntil; }
  private farTimer = 0;
  private move: Pt = { x: 0, y: 0 };
  /** v0.3.23: this brain's own smooth-random source (seeded from the match). */
  private noise: Perlin | null = null;

  reset(): void { this.noise = null; this.coach.reset(); this.resetRest(); }
  /** The avoidance settings in force for this unit. */
  avoidSettings(): AvoidSettings {
    const o = this.avoidance ?? {};
    return {
      on: o.on ?? TUNING.avoidOn > 0,
      start: o.start ?? TUNING.avoidStart,
      until: Math.max(o.until ?? TUNING.avoidUntil, o.start ?? TUNING.avoidStart),
      strength: o.strength ?? TUNING.avoidStrength
    };
  }
  private resetRest(): void { this.stayUntil = -1; this.avoidDir = null; this.roamTile = -1; this.roamGoal = null; this.far = null; this.farTimer = 0; this.target = null; this.kind = null; this.targetTile = -1; this.targetUid = 0; this.modeHold = 0; this.timer = 0; this.thinkLeft = 0; this.way = null; this.state = 'hold'; this.move = { x: 0, y: 0 }; }

  think(m: Match, me: Commander, dt: number, canMove: boolean): AIOutput {
    this.paint.tick(m, dt);
    this.coach.tick(m, me, dt, m.elapsed - this.stuckAt < 4);
    if (me.control === 'auto' && !me.modeLocked) me.targetMode = this.coach.mode;
    this.timer -= dt; this.modeHold -= dt; this.thinkLeft -= dt;
    if (this.timer <= 0 || !this.valid(m, me)) {
      this.timer = TUNING.retargetEvery;
      // v0.3.64 (Joshua): WHAT it aims at changes only every TUNING.thinkEvery seconds (it re-picked several times a
      //   second: every painted tile was a new target, her facing jumping each time). Its walking and everything else
      //   still update as before; between decisions it keeps its target, and a painted tile is followed by the next
      //   one the same way. Paint under its feet is answered at once (that is a rule, not a choice).
      const prev = { kind: this.kind, target: this.target, tile: this.targetTile, uid: this.targetUid }, play = this.coach.since;
      this.evaluate(m, me, canMove);
      // (the rules still decide at once: paint under its feet, a switch between painting and units (its own hold:
      //  CONFIG.targeting.holdSeconds, and the role's shot share), and a new play the coach calls)
      const switched = !!prev.kind && !!this.kind && (prev.kind === 'equip') !== (this.kind === 'equip');
      // (v0.3.83: a new play no longer forces a new target at once: it waits for the next decision like anything else)
      const due = this.thinkLeft <= 0 || TUNING.thinkEvery <= 0 || this.kind === 'rescue' || prev.kind === 'rescue' || switched;
      void play;
      if (due) { if (this.kind !== prev.kind || this.targetTile !== prev.tile || this.targetUid !== prev.uid) this.decided(me); }
      else if (prev.kind && prev.target) {
        if (this.stillGood(m, me, prev.kind, prev.tile, prev.uid)) this.hold(prev);
        else if (prev.kind === 'tile') {
          // its own next pick stands when it is roughly the same way (±60°: its painting patterns stay); further
          // round, the nearest tile along its line instead
          const c = me.entity, t = this.target;
          const way = this.way ?? Math.atan2(prev.target.x - c.x, -(prev.target.y - c.y));
          const near = this.kind === 'tile' && t && Math.hypot(t.x - c.x, t.y - c.y) > 1 &&
            Math.abs(Math.atan2(Math.sin(Math.atan2(t.x - c.x, -(t.y - c.y)) - way), Math.cos(Math.atan2(t.x - c.x, -(t.y - c.y)) - way))) <= Math.PI / 3;
          const next = near ? this.targetTile : this.nextTheSameWay(m, me, prev.target);
          if (next >= 0) this.setTile(m, next, 'tile');
          else this.decided(me);   // nothing more that way: the new choice stands
        } else this.decided(me);   // its unit is gone: the new choice stands
      } else if (this.kind) this.decided(me);   // had nothing: a first choice
    }
    // v0.3.22: stand still while the magazine reloads (only escaping enemy paint
    // underfoot still moves you — and, v0.3.25, getting away from an enemy unit:
    // a reload is a good moment to reposition)
    const still = me.weapon.reloading && this.state !== 'retreat' && this.state !== 'avoid';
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
    if (target && this.kind !== 'rescue' && this.kind !== 'equip' && TUNING.aimWobble > 0) {
      const w = TUNING.aimWobble * CONFIG.grid.tile;
      target = { x: target.x + clamp1(nz.noise1(t * WOBBLE_SPEED, 2) * 1.6) * w, y: target.y + clamp1(nz.noise1(t * WOBBLE_SPEED, 3) * 1.6) * w };
    }
    return { moveX: mx, moveY: my, target, kind: this.kind };
  }

  /**
   * v0.3.99 SEMI-AUTO: what it aims at is GDM's pick (aimTargets.ts pickFront: the target most in front of `yaw`),
   * chosen again every step as GDM's is every frame. Paint under its feet is still answered first (TOTL's rule).
   * True: it is that paint under its feet (v0.3.99: answered at once, whatever her reach or her head: Commander.step).
   */
  pickFront(m: Match, me: Commander, yaw: number): boolean {
    if (me.mover.grace.size) {
      let best = -1, bd = Infinity;
      for (const i of me.mover.grace.keys()) {
        const p = m.tileCenter(i), d = Math.hypot(p.x - me.entity.x, p.y - me.entity.y);
        if (d < bd) { bd = d; best = i; }
      }
      this.setTile(m, best, 'rescue');
      return true;
    }
    const cur = this.kind ? { tile: this.targetTile, uid: this.kind === 'equip' ? this.targetUid : 0 } : null;
    const p = pickFront(m, me, yaw, cur);
    if (!p) { this.kind = null; this.target = null; this.targetTile = -1; this.targetUid = 0; return false; }
    if (p.uid) { this.kind = 'equip'; this.targetUid = p.uid; this.targetTile = p.tile; this.target = m.tileCenter(p.tile); }
    else this.setTile(m, p.tile, 'tile');
    return false;
  }

  /** v0.3.91 its shot is blocked (a person or pillar in the way): choose again now (clearShot now sees them) */
  retarget(): void { this.timer = 0; this.thinkLeft = 0; this.target = null; this.kind = null; this.targetTile = -1; this.targetUid = 0; }
  /** v0.3.64 seconds until it may change what it aims at */
  private thinkLeft = 0;
  /** v0.3.64 the way it decided to aim (held until the next decision) */
  private way: number | null = null;
  private decided(me: Commander): void {
    this.thinkLeft = TUNING.thinkEvery;
    const c = me.entity, t = this.target;
    this.way = t && Math.hypot(t.x - c.x, t.y - c.y) > 1 ? Math.atan2(t.x - c.x, -(t.y - c.y)) : null;
  }
  private hold(p: { kind: TargetKind; target: Pt | null; tile: number; uid: number }): void {
    this.kind = p.kind; this.target = p.target; this.targetTile = p.tile; this.targetUid = p.uid;
  }
  /** v0.3.64 a held target still worth shooting (its tile not ours yet and reachable; its unit still there and in range) */
  private stillGood(m: Match, me: Commander, kind: TargetKind, tile: number, uid: number): boolean {
    const c = me.entity, T = CONFIG.grid.tile, reach = (me.weapon.stats.range + 0.5) * T;
    if (kind === 'equip') {
      const e = m.equipment.get(uid);
      if (!e || e.gone || me.targetMode === 'paint') return false;
      const t = m.equipment.nearestTileOf(e, c.x, c.y), p = m.tileCenter(t);
      return Math.hypot(p.x - c.x, p.y - c.y) <= reach;
    }
    if (tile < 0 || m.grid.owner[tile] === me.team || m.locked[tile]) return false;
    const p = m.tileCenter(tile);
    return Math.hypot(p.x - c.x, p.y - c.y) <= reach && m.clearShot(c.x, c.y, tile, me.team);
  }
  /** v0.3.64 the nearest tile it can paint the same way as its last one (±30°, else ±90°); -1 if none */
  private nextTheSameWay(m: Match, me: Commander, last: Pt): number {
    const c = me.entity, g = CONFIG.grid, grid = m.grid, T = g.tile;
    // (v0.3.132 the next tile the same way is looked for within NEXT_REACH at most: a long-range marker's far picks are
    //  evaluate's, which runs less often; scanning its whole 80-100 tiles here for every shot would cost the frame)
    const reach = Math.min(NEXT_REACH, aiReach(me.weapon.stats.range, me.weapon.stats.aiReach));
    const way = this.way ?? Math.atan2(last.x - c.x, -(last.y - c.y));
    const cx = (c.x - g.originX) / T - 0.5, cy = (c.y - g.originY) / T - 0.5;
    const r0 = Math.max(0, Math.floor(cy - reach)), r1 = Math.min(grid.rows - 1, Math.ceil(cy + reach));
    const c0 = Math.max(0, Math.floor(cx - reach)), c1 = Math.min(grid.cols - 1, Math.ceil(cx + reach));
    for (const cone of [Math.PI / 6, Math.PI / 2]) {
      // (along her line first: the tile closest to the way she aims, then the nearest: the nearest in the cone
      //  alternated left and right of her line, her aim swinging 10-30° with each one)
      const cand: [number, number][] = [];
      for (let r = r0; r <= r1; r++)
        for (let col = c0; col <= c1; col++) {
          const i = r * grid.cols + col;
          if (grid.owner[i] === me.team || m.locked[i]) continue;
          const d2 = (col - cx) ** 2 + (r - cy) ** 2;
          if (d2 > reach * reach || d2 < 1) continue;
          const a = Math.atan2(col - cx, -(r - cy));
          const off = Math.abs(Math.atan2(Math.sin(a - way), Math.cos(a - way)));
          if (off > cone) continue;
          cand.push([Math.round(off / (Math.PI / 36)) * 1e6 + d2, i]);   // (5° bands, nearest within each)
        }
      cand.sort((p, q) => p[0] - q[0]);
      for (let k = 0; k < cand.length && k < 40; k++) if (m.clearShot(c.x, c.y, cand[k][1], me.team)) return cand[k][1];
    }
    return -1;
  }
  /** Current target still worth shooting? (checked every step, cheap) */
  private valid(m: Match, me: Commander): boolean {
    if (me.mover.grace.size && this.kind !== 'rescue') return false; // paint under me: react now
    if (!this.kind) return true;
    if (this.kind === 'equip') { const e = m.equipment.get(this.targetUid); return !!e && !e.gone && me.targetMode !== 'paint'; }
    return this.targetTile >= 0 && m.grid.owner[this.targetTile] !== me.team;
  }

  private evaluate(m: Match, me: Commander, canMove: boolean): void {
    const T = CONFIG.grid.tile, c = me.entity, mv = me.mover;
    // v0.3.25: only pick tiles the gun can actually reach (detection range or the
    // weapon's effective range, whichever is shorter)
    const reach = aiReach(me.weapon.stats.range, me.weapon.stats.aiReach);
    let front = m.nearestEnemyTileIndex(me.team, c.x, c.y, me.lane);   // (v0.3.87: in its lane, 2v2; its lane all painted: anywhere)
    if (front < 0 && me.lane) front = m.nearestEnemyTileIndex(me.team, c.x, c.y);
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
      this.setMove(ax, ay, T * 1.5); this.state = 'retreat';   // (v0.3.98: off the paint: a short way)
      return;
    }

    // 2) v0.3.29 enemy EQUIPMENT by targeting mode (characters are never targets).
    //    The paint ↔ equipment choice is held for a moment so it doesn't flip-flop.
    const ws = me.weapon.stats;
    const mayPick = this.kind === 'equip' || this.modeHold <= 0;
    // v0.3.43: a unit only while this player's role allows (shot share, shotShare.ts)
    const eqT = mayPick && wantUnits(me.targetMode, ws.unitShare, this.share) ? m.equipment.pickEquipTarget(me.team, c.x, c.y, ws, m.shotAtk(me.team, ws), 'equipment') : null;
    if (eqT) {
      if (this.kind !== 'equip') this.modeHold = CONFIG.targeting.holdSeconds;
      this.kind = 'equip'; this.targetUid = eqT.e.uid; this.targetTile = eqT.tile; this.target = m.tileCenter(eqT.tile);
    }
    else {
      if (this.kind === 'equip') { this.modeHold = CONFIG.targeting.holdSeconds; this.kind = null; this.targetUid = 0; }
      // 3) paint the front line (v0.3.19): keep shooting the current target
      //    until it's painted; then pick a RANDOM enemy tile in range that
      //    touches our colour and can be hit. Falls back to the nearest
      //    reachable tile if nothing in range touches our colour.
      // a new play was called: pick a fresh target for it
      const newPlay = this.coach.since !== this.playSeen;
      this.playSeen = this.coach.since;
      const call = this.coach.call;
      const keepCur = !newPlay && this.kind === 'tile' && this.targetTile >= 0 && m.grid.owner[this.targetTile] !== me.team &&
        !m.locked[this.targetTile] && m.clearShot(c.x, c.y, this.targetTile, me.team) &&
        Math.hypot(m.tileCenter(this.targetTile).x - c.x, m.tileCenter(this.targetTile).y - c.y) / T <= reach;
      let inRange = keepCur ? this.targetTile : -1;
      if (inRange < 0 && this.frontTiles <= reach) {
        inRange = pickByPattern(m, this.paint, me.team, c.x, c.y, reach, call.focus);
        if (inRange < 0) inRange = m.nearestReachableEnemyTile(me.team, c.x, c.y, reach);
      }
      // Full Auto also roams: sometimes it picks a front-line spot ANYWHERE on the
      // map and walks there (shooting only once it's within detection range), so
      // the whole front gets contested instead of one corner.
      if (!canMove) this.roamTile = -1;
      else {
        if (this.roamTile >= 0 && m.grid.owner[this.roamTile] === me.team) this.roamTile = -1;   // that spot got painted
        if (this.roamTile < 0 && !keepCur && !this.staying(m) && this.rand(m) < TUNING.roamChance)
          this.roamTile = m.randomFrontTile(me.team, c.x, c.y, 300, me.lane);   // (v0.3.87: its lane)
          if (this.roamTile < 0 && me.lane) this.roamTile = m.randomFrontTile(me.team, c.x, c.y, 300);
      }
      if (canMove && this.roamTile >= 0 && m.grid.owner[this.roamTile] !== me.team) {
        const rp = m.tileCenter(this.roamTile), rd = Math.hypot(rp.x - c.x, rp.y - c.y) / T;
        if (rd > reach || !m.clearShot(c.x, c.y, this.roamTile, me.team)) {
          this.roamGoal = rp;          // walk there; keep shooting whatever is in range meanwhile
        } else { inRange = this.roamTile; this.roamTile = -1; this.roamGoal = null; }
      } else { this.roamTile = -1; this.roamGoal = null; }
      // v0.3.43: nothing it can paint in reach — a Hybrid / Hunter shoots a unit rather than stand idle
      const fb = inRange < 0 && unitsWhenNothingToPaint(me.targetMode, ws.unitShare) ? m.equipment.pickEquipTarget(me.team, c.x, c.y, ws, m.shotAtk(me.team, ws), 'equipment') : null;
      if (fb) { this.kind = 'equip'; this.targetUid = fb.e.uid; this.targetTile = fb.tile; this.target = m.tileCenter(fb.tile); this.far = null; }
      else if (inRange < 0) {
        this.kind = null; this.target = null; this.targetTile = -1;
        // v0.3.14 fix: nothing shootable nearby (e.g. every close tile hides
        // behind a base) → find the nearest reachable tile anywhere so Auto
        // walks to it instead of standing still. Checked once a second.
        this.farTimer -= TUNING.retargetEvery;
        if (this.farTimer <= 0 || !this.far) {
          this.farTimer = 1;
          let i = m.nearestReachableEnemyTile(me.team, c.x, c.y, 200, me.lane);   // (v0.3.87: its lane, else anywhere)
          if (i < 0 && me.lane) i = m.nearestReachableEnemyTile(me.team, c.x, c.y, 200);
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
    const sc: Record<MoveChoice, number> = { hold: 0, advance: 0, back: 0, roam: 0, play: 0, avoid: 0 };
    const near = Math.min(D, this.frontTiles);   // backing off is about the CLOSEST enemy ground
    // the called play can dare closer (fast break, press) or keep extra room (prevent defense)
    const call = this.coach.call, goal = call.goal;
    // (v0.3.132 its distances from the front, by its marker's range when AI_STANDOFF is on: standoffFor)
    const { pMin, pMax, adv } = standoffFor(me.weapon.stats.range);
    const minD = Math.max(1, Math.min(pMax - 1, pMin + call.backOff));
    const goalD = goal ? Math.hypot(goal.x - c.x, goal.y - c.y) / T : 0;
    sc.hold = this.kind ? 30 : 5;                                     // something to shoot: stay and shoot it
    if (!this.kind && (frontPt || this.far)) sc.advance = 50;         // nothing to shoot here: go find something
    if (D > adv) sc.advance = Math.max(sc.advance, 40 + (D - adv) * 3);
    else if (prevState === 'advance' && D > pMax) sc.advance = Math.max(sc.advance, 35);   // finish the walk in
    if (near < minD) sc.back = 60 + (minD - near) * 10;
    else if (prevState === 'back' && near < Math.min(minD + 2, pMax)) sc.back = 40;   // a little extra room
    // v0.3.87 2v2: out of its lane (past the overlap), it walks back into it (to its lane's front), before working an area
    const T0 = CONFIG.grid.tile, col = (c.x - CONFIG.grid.originX) / T0;
    const outOfLane = !!me.lane && canMove && (col < me.lane[0] - 2 || col > me.lane[1] + 2);
    if (outOfLane && !this.roamGoal) {
      const back = m.randomFrontTile(me.team, c.x, c.y, 300, me.lane);
      if (back >= 0) { this.roamTile = back; this.roamGoal = m.tileCenter(back); }
    }
    if (this.roamGoal) sc.roam = outOfLane ? 62 : 55;
    const stay = this.staying(m) && !outOfLane;   // v0.3.83 working the area it walked to: no new walk unless it must
    // the play wants us over there: walk until it's within shooting distance
    // (preferMax), then stop and paint — never all the way onto the front edge
    if (goal && goalD > pMax + 3) sc.play = 52;
    else if (goal && prevState === 'play' && goalD > pMax) sc.play = 40;   // finish getting there
    if (stay) { sc.play = 0; sc.roam = 0; if (this.kind) sc.advance = 0; }   // (nothing to shoot here at all: it still goes to find some)
    // v0.3.25 tactical avoidance, airplane style (Joshua's airplane/burger system):
    // the closer an enemy unit gets, the harder it steers away.
    //   avoidUntil..avoidStart: SOFT zone — a gentle nudge away is blended into
    //     whatever it's doing (grows as they close in; no state change, no stopping)
    //   inside avoidStart: the full AVOID move, scored higher the closer they are
    const av = this.avoidSettings();
    let foe: Entity | null = null, fd = Infinity;
    for (const e of m.entities) {
      if (e.team === me.team || (e.kind !== 'commander' && e.kind !== 'unit') || (e.hp ?? 1) <= 0) continue;
      const d = Math.hypot(e.x - c.x, e.y - c.y);
      if (d < fd) { fd = d; foe = e; }
    }
    const foeT = fd / T;
    this.foeTiles = foeT;
    if (canMove && av.on && av.strength > 0 && foe) {
      if (foeT < av.start) sc.avoid = Math.min(98, (60 + 38 * closeness(foeT, av.start)) * av.strength);
      else if (prevState === 'avoid' && foeT < av.start + 2) sc.avoid = 45 * av.strength;   // a little hysteresis
    }
    let best: MoveChoice = 'hold';
    for (const k of MOVE_CHOICES) if (sc[k] > sc[best]) best = k;
    let st: typeof this.state = best;
    if (prevState !== 'retreat') {
      const cur = prevState as MoveChoice, curScore = sc[cur];
      const emergency = (best === 'back' && near < minD - 2) ||
        (best === 'avoid' && foeT < av.start - 2);   // well inside avoidance range: go now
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
    // v0.3.83 (Joshua: "as soon as it got to a target it changed and it should keep moving in that same area"): arrived
    // where it was walking (it stops walking there to paint), it stays and works that area for stayMin..stayMax s
    const walking = (x: string) => x === 'roam' || x === 'advance' || x === 'play';
    if (walking(prevState) && st === 'hold') {
      const lo = Math.min(TUNING.stayMin, TUNING.stayMax), hi = Math.max(TUNING.stayMin, TUNING.stayMax);
      this.stayUntil = m.elapsed + lo + (hi - lo) * this.rand(m);
    }
    this.state = st;
    if (this.state === 'advance' && (this.target || this.far || frontPt)) {
      const goal = this.kind === 'tile' && this.target ? this.target : this.far ?? frontPt!;
      this.setMove(goal.x - c.x, goal.y - c.y);
    }
    else if (this.state === 'roam' && this.roamGoal) this.setMove(this.roamGoal.x - c.x, this.roamGoal.y - c.y);
    else if (this.state === 'play' && goal) this.setMove(goal.x - c.x, goal.y - c.y);
    // (v0.3.98: how far it still has to go -- back to its distance from the front, out to its avoidance distance)
    else if (this.state === 'back' && frontPt) this.setMove(c.x - frontPt.x, c.y - frontPt.y, Math.max(1, minD + 1 - near) * T);
    else if (this.state === 'avoid' && foe) { const d = this.avoidHeading(m, me, foe, frontPt); this.setMove(d.x, d.y, Math.max(1, av.until - foeT) * T); }
    else this.move = { x: 0, y: 0 };
    // soft zone: blend a nudge away into the current movement (weight 0 at
    // avoidUntil, growing to 0.6 x strength at avoidStart); standing still
    // becomes a slow drift away
    let nudged = false;
    if (canMove && foe && av.on && av.strength > 0 && this.state !== 'avoid' && foeT < av.until) {   // (retreat returned earlier)
      const span = Math.max(1, av.until - av.start);
      const k = Math.min(1, Math.max(0, (av.until - foeT) / span));
      const w = Math.min(0.9, 0.6 * av.strength * k * k);
      if (w > 0.02) {
        const d = this.avoidHeading(m, me, foe, frontPt);
        const x = this.move.x * (1 - w) + d.x * w, y = this.move.y * (1 - w) + d.y * w, l = Math.hypot(x, y);
        this.move = l > 1 ? { x: x / l, y: y / l } : { x, y };
        nudged = true;
      }
    }
    if (this.state !== 'avoid' && !nudged) this.avoidDir = null;

    // v0.3.25 CORRIDORS: walking somewhere (not escaping)? paint the enemy tiles
    // the body would touch on the way first, so the lane is wide enough
    if (canMove && this.kind !== 'rescue' && this.kind !== 'equip' && (this.move.x || this.move.y) &&
        (m.collisionMode === 'strict' || m.collisionMode === 'dash')) {
      const blocker = this.corridorBlocker(m, me);
      if (blocker >= 0) {
        if (this.targetTile !== blocker) this.setTile(m, blocker, 'tile');
        this.corridor = true;
        // right in front of us: wait for it to be painted instead of pushing into it
        // (but never stop while getting away from an enemy unit)
        if (this.state !== 'avoid' && this.blockedAt(m, me, 0.8)) this.move = { x: 0, y: 0 };
      } else this.corridor = false;
    } else this.corridor = false;
  }

  /** v0.3.25: true while the current target is a tile blocking our path. */
  corridor = false;

  /** Is the body blocked (enemy paint, base, arena edge) `tiles` ahead along the current move? */
  private blockedAt(m: Match, me: Commander, tiles: number): boolean {
    const T = CONFIG.grid.tile, c = me.entity;
    return this.blockedPoint(m, me, c.x + this.move.x * tiles * T, c.y + this.move.y * tiles * T);
  }
  private blockedPoint(m: Match, me: Commander, x: number, y: number): boolean {
    const g = CONFIG.grid, r = me.mover.r;
    if (x - r < g.originX || y - r < g.originY || x + r > g.originX + g.cols * g.tile || y + r > g.originY + g.rows * g.tile) return true;
    for (const b of m.bases) {
      const hw = (b.w ?? 0) * g.tile / 2 + r, hh = (b.h ?? 0) * g.tile / 2 + r;
      if (Math.abs(x - b.x) < hw && Math.abs(y - b.y) < hh) return true;
    }
    if (m.collisionMode !== 'strict' && m.collisionMode !== 'dash') return false;
    return blockedUnder(m.grid, m.locked, me.team, x, y, r, this.scratch).length > 0;
  }
  private readonly scratch: number[] = [];

  /** The nearest paintable enemy tile the body would touch walking 0.5–2.5 tiles ahead (-1 = path clear). */
  private corridorBlocker(m: Match, me: Commander): number {
    const T = CONFIG.grid.tile, c = me.entity, r = me.mover.r + 2;
    let best = -1, bd = Infinity;
    for (const k of [0.5, 1.5, 2.5]) {
      const x = c.x + this.move.x * k * T, y = c.y + this.move.y * k * T;
      for (const i of blockedUnder(m.grid, m.locked, me.team, x, y, r, this.scratch)) {
        if (m.locked[i]) continue;
        const p = m.tileCenter(i), d = Math.hypot(p.x - c.x, p.y - c.y);
        if (d < bd && m.clearShot(c.x, c.y, i, me.team)) { bd = d; best = i; }
      }
      if (best >= 0) return best;   // nearest stretch first
    }
    return best;
  }

  /**
   * v0.3.25 tactical avoidance: which way to walk away from `foe`. Tries 16
   * directions and prefers ones that (1) open the distance, (2) run ALONG the
   * front line rather than straight back, (3) lead toward enemy ground we can
   * paint, and (4) keep roughly the same heading as last time (no zig-zag).
   * Directions the body can't walk (enemy paint in Strict, a base, the arena
   * edge) are skipped.
   */
  private avoidHeading(m: Match, me: Commander, foe: Entity, frontPt: Pt | null): Pt {
    const T = CONFIG.grid.tile, c = me.entity;
    let ax = c.x - foe.x, ay = c.y - foe.y; const al = Math.hypot(ax, ay) || 1; ax /= al; ay /= al;
    let nx = 0, ny = 0;
    if (frontPt) { nx = frontPt.x - c.x; ny = frontPt.y - c.y; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; }
    let best: Pt | null = null, bs = -Infinity;
    for (let k = 0; k < AVOID_HEADINGS; k++) {
      const a = k / AVOID_HEADINGS * Math.PI * 2, hx = Math.cos(a), hy = Math.sin(a);
      if (this.blockedPoint(m, me, c.x + hx * 1.5 * T, c.y + hy * 1.5 * T) ||
          this.blockedPoint(m, me, c.x + hx * 3 * T, c.y + hy * 3 * T)) continue;
      const away = hx * ax + hy * ay;                       // opens the distance
      const along = frontPt ? 1 - Math.abs(hx * nx + hy * ny) : 0.5;   // parallel to the front
      const back = frontPt ? Math.max(0, -(hx * nx + hy * ny) - 0.3) : 0;   // straight retreat
      const p = { x: c.x + hx * 6 * T, y: c.y + hy * 6 * T };
      const avail = Math.min(1, m.frontTiles(me.team, p.x, p.y, 8).length / 20);   // enemy ground to paint over there
      const keep = this.avoidDir ? hx * this.avoidDir.x + hy * this.avoidDir.y : 0;
      const s = 1.0 * away + 0.8 * along + 0.9 * avail - 1.2 * back + 0.35 * keep;
      if (s > bs) { bs = s; best = { x: hx, y: hy }; }
    }
    this.avoidDir = best ?? { x: ax, y: ay };
    return this.avoidDir;
  }

  private setTile(m: Match, i: number, kind: TargetKind): void {
    this.kind = kind; this.targetTile = i; this.targetUid = 0;
    this.target = i >= 0 ? m.tileCenter(i) : null;
  }

  /** v0.3.98 how far away the place it is walking to is (world units): Auto's pace is picked by it (commander.ts) */
  moveDist = 0;
  private setMove(x: number, y: number, far?: number): void {
    const l = Math.hypot(x, y);
    this.moveDist = far ?? l;
    this.move = l > 1e-6 ? { x: x / l, y: y / l } : { x: 0, y: 0 };
  }
}

/** 0 at the edge of avoidance range → 1 when right on top of us. */
function closeness(d: number, start: number): number { return Math.min(1, Math.max(0, (start - d) / Math.max(1, start))); }

/** Clamp to -1..1 (noise rarely reaches ±1, so callers stretch it a bit first). */
function clamp1(v: number): number { return v < -1 ? -1 : v > 1 ? 1 : v; }
