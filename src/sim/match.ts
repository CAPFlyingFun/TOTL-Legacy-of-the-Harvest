/* =====================================================================
   Match — one battle's simulation (the rules of the game).
   Never touches the page, canvas or Three.js. Renderers READ a match;
   the UI shows its snapshot().
   Fixed timestep: the game always advances in identical 1/30 s steps,
   however fast the phone draws.
   ===================================================================== */
import { CONFIG, TEAM, WEAPONS, type TeamId } from './config';
import { TileGrid } from './grid';
import { SpatialHash } from './spatial';

export type ControlMode = 'manual' | 'assisted' | 'auto';
export type EndReason = 'time' | 'surrender' | 'dev';

export interface Entity {
  id: string;
  kind: 'base' | 'commander';
  team: TeamId;
  /** World position in room units (y = down the screen in top view). */
  x: number; y: number; r: number;
  col?: number; row?: number; w?: number; h?: number;
  hp?: number; maxHp?: number;
  /** Facing angle in radians (0 = up the field). */
  facing?: number;
}

export interface MatchOptions { duration?: number; difficulty?: string; mode?: ControlMode; label?: string }

export interface MatchResult {
  reason: EndReason;
  winner: 'orange' | 'lettuce' | 'draw';
  orangeTiles: number; lettuceTiles: number;
  orange: number; lettuce: number; neutral: number;
  elapsed: number;
}

export interface Snapshot {
  time: number; orange: number; lettuce: number;
  points: number; cap: number; mode: ControlMode; paused: boolean; phase: 'running' | 'ended';
}

export class Match {
  readonly duration: number;
  readonly difficulty: string;
  mode: ControlMode;
  readonly label: string;

  timeLeft: number;
  elapsed = 0;
  ticks = 0;
  phase: 'running' | 'ended' = 'running';
  paused = false;
  speed = 1;
  result: MatchResult | null = null;

  readonly grid: TileGrid;
  readonly points: Record<number, number>;
  readonly pointCap: number;
  readonly spatial = new SpatialHash<Entity>(112);
  readonly entities: Entity[] = [];
  readonly bases: Entity[];
  readonly commander: Entity;

  private readonly step = 1 / CONFIG.match.stepHz;
  private acc = 0;
  private endListeners: ((r: MatchResult) => void)[] = [];

  constructor(opts: MatchOptions = {}) {
    const g = CONFIG.grid;
    this.duration = opts.duration || CONFIG.match.defaultDuration;
    this.difficulty = opts.difficulty || 'Normal';
    this.mode = opts.mode || 'manual';
    this.label = opts.label || 'QUICK / 1v1';
    this.timeLeft = this.duration;

    this.grid = new TileGrid(g.cols, g.rows);
    this.grid.fillStartSplit(CONFIG.tile.startHp);

    this.points = { [TEAM.ORANGE]: CONFIG.points.start, [TEAM.LETTUCE]: CONFIG.points.start };
    this.pointCap = CONFIG.points.cap;

    this.bases = CONFIG.bases.map((b, n) => this.add({
      id: 'base-' + n, kind: 'base', team: b.team,
      col: b.col, row: b.row, w: b.w, h: b.h,
      x: g.originX + (b.col + b.w / 2) * g.tile,
      y: g.originY + (b.row + b.h / 2) * g.tile,
      r: Math.max(b.w, b.h) * g.tile / 2
    }));

    const home = this.bases.find(b => b.team === TEAM.ORANGE)!;
    this.commander = this.add({
      id: 'commander', kind: 'commander', team: TEAM.ORANGE,
      x: home.x,
      y: home.y - (home.h! / 2 + CONFIG.commander.rowsAboveBase) * g.tile,
      r: CONFIG.commander.radius,
      hp: WEAPONS.sniper.hp, maxHp: WEAPONS.sniper.hp,
      facing: 0
    });
  }

  private add(e: Entity): Entity { this.entities.push(e); this.spatial.insert(e); return e; }

  onEnd(fn: (r: MatchResult) => void): void { this.endListeners.push(fn); }

  /** Called once per drawn frame with real elapsed seconds. */
  update(realDt: number): void {
    if (this.phase !== 'running' || this.paused) return;
    this.acc += Math.min(realDt, 0.25) * this.speed;
    const maxSteps = CONFIG.match.maxCatchUpSteps * this.speed;
    let steps = 0;
    while (this.acc >= this.step && steps < maxSteps) {
      this.fixedStep(this.step);
      this.acc -= this.step;
      steps++;
      if (this.phase !== 'running') break;
    }
    if (steps >= maxSteps) this.acc = 0;
  }

  /** One identical slice of game time. All future rules go in here. */
  private fixedStep(dt: number): void {
    this.ticks++;
    this.elapsed += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) this.end('time');
  }

  /** Whole-number percentages that always add up correctly. */
  percents() {
    const c = this.grid.counts, n = this.grid.size;
    const orange = Math.round(c[TEAM.ORANGE] / n * 100);
    const neutral = Math.round(c[TEAM.NEUTRAL] / n * 100);
    const lettuce = c[TEAM.NEUTRAL] === 0 ? 100 - orange : Math.round(c[TEAM.LETTUCE] / n * 100);
    return { orange, lettuce, neutral };
  }

  end(reason: EndReason = 'time'): void {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    const c = this.grid.counts, o = c[TEAM.ORANGE], l = c[TEAM.LETTUCE];
    this.result = {
      reason, winner: o > l ? 'orange' : l > o ? 'lettuce' : 'draw',
      orangeTiles: o, lettuceTiles: l, ...this.percents(), elapsed: this.elapsed
    };
    for (const fn of this.endListeners) fn(this.result);
  }

  snapshot(): Snapshot {
    const p = this.percents();
    return {
      // tiny epsilon: 30 steps of 1/30 s can land at 2.0000000000000004
      time: Math.ceil(this.timeLeft - 1e-6), orange: p.orange, lettuce: p.lettuce,
      points: this.points[TEAM.ORANGE], cap: this.pointCap,
      mode: this.mode, paused: this.paused, phase: this.phase
    };
  }
}
