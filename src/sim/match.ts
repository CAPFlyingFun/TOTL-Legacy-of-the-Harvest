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
import { newMover, stepMover, tryDash, type CollisionMode, type Mover } from './movement';
import { advanceProjectile, traceShot, type Impact, type Projectile, type TeamStats } from './combat';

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

/** Things that happened this step, for sounds / effects. Renderer drains them. */
export type MatchEvent =
  | { type: 'shot'; team: TeamId; x: number; y: number; dx: number; dy: number }
  | ({ type: 'impact' } & Impact);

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

  /** Per-team ATK and the HP new tiles get. Step 3 upgrades change these. */
  readonly stats: Record<number, TeamStats> = {
    [TEAM.ORANGE]: { ...CONFIG.teamStart }, [TEAM.LETTUCE]: { ...CONFIG.teamStart }
  };
  /** 1 = tile can't be painted (base footprints). Shots stop on it. */
  readonly locked: Uint8Array;
  readonly projectiles: Projectile[] = [];
  readonly events: MatchEvent[] = [];

  /** Player input, set by the controls every frame (-1..1 each axis). */
  moveX = 0; moveY = 0;
  /** Aim direction while aiming (unit vector), or null. */
  aim: { x: number; y: number } | null = null;
  /** Seconds until the sniper can fire again. */
  reload = 0;
  reloadTotal = WEAPONS.sniper.fireEvery;
  /** Dev: no reload wait. */
  instantReload = false;
  moving = false;
  /** Color Collision mode (dev menu). Same rules for player and bot. */
  collisionMode: CollisionMode = CONFIG.collision.defaultMode;
  /** Movement state for the player's commander (bot gets its own later). */
  readonly mover: Mover;
  private dashQueued = false;
  /** Auto mode's current target tile centre (room coords), or null. */
  autoTarget: { x: number; y: number } | null = null;
  private fireQueued: { x: number; y: number } | null = null;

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

    this.mover = newMover(this.commander.x, this.commander.y, this.commander.r, this.commander.team);

    this.locked = new Uint8Array(this.grid.size);
    for (const b of CONFIG.bases)
      for (let r = b.row; r < b.row + b.h; r++)
        for (let c = b.col; c < b.col + b.w; c++) this.locked[this.grid.index(c, r)] = 1;
  }

  // ---------------------------------------------------------------- player

  /** Ask to fire in a direction (or the way you're facing). Runs next step. */
  fire(dirX?: number, dirY?: number): boolean {
    if (this.phase !== 'running' || this.reload > 0) return false;
    let x = dirX ?? 0, y = dirY ?? 0;
    if (dirX === undefined || Math.hypot(x, y) < 1e-6) {
      const f = this.commander.facing || 0;
      x = Math.sin(f); y = -Math.cos(f);
    }
    const len = Math.hypot(x, y);
    this.fireQueued = { x: x / len, y: y / len };
    return true;
  }

  /** Where the next shot would land along a direction (aim reticle). */
  predict(dirX: number, dirY: number): { x: number; y: number } {
    const c = this.commander, len = Math.hypot(dirX, dirY) || 1;
    return traceShot(c.x, c.y, dirX / len, dirY / len, c.team, this.stats[c.team].atk, this.grid, this.locked);
  }

  /** Is (x,y) within `tiles` tiles of this team's base footprint? */
  nearBase(team: TeamId, x: number, y: number, tiles: number): boolean {
    const g = CONFIG.grid, b = this.bases.find(e => e.team === team)!;
    const pad = tiles * g.tile;
    const left = g.originX + b.col! * g.tile - pad, top = g.originY + b.row! * g.tile - pad;
    const right = g.originX + (b.col! + b.w!) * g.tile + pad, bottom = g.originY + (b.row! + b.h!) * g.tile + pad;
    return x >= left && x <= right && y >= top && y <= bottom;
  }

  /** Set a team's tile HP and (optionally) apply it to all its tiles now. Dev tool. */
  setTileHp(team: TeamId, hp: number, applyExisting: boolean): void {
    this.stats[team].tileHp = hp;
    if (!applyExisting) return;
    for (let i = 0; i < this.grid.size; i++) if (this.grid.owner[i] === team) this.grid.setTile(i, team, hp);
  }

  /** Centre of the nearest tile this team can paint (enemy or neutral, not a base), or null. */
  nearestEnemyTile(team: TeamId, x: number, y: number): { x: number; y: number } | null {
    const g = CONFIG.grid, grid = this.grid;
    const cx = (x - g.originX) / g.tile - 0.5, cy = (y - g.originY) / g.tile - 0.5;
    let best = -1, bestD = Infinity;
    for (let r = 0; r < grid.rows; r++) {
      const dy = r - cy, dy2 = dy * dy;
      if (dy2 >= bestD) continue;
      const row = r * grid.cols;
      for (let c = 0; c < grid.cols; c++) {
        const i = row + c;
        if (grid.owner[i] === team || this.locked[i]) continue;
        const dx = c - cx, d = dx * dx + dy2;
        if (d < bestD) { bestD = d; best = i; }
      }
    }
    if (best < 0) return null;
    const col = best % grid.cols, row = (best / grid.cols) | 0;
    return { x: g.originX + (col + 0.5) * g.tile, y: g.originY + (row + 0.5) * g.tile };
  }

  /**
   * Auto mode: aim at the nearest enemy tile and fire every time the sniper
   * is ready (aim → shoot → reload → repeat). Your own aim always wins.
   */
  private stepAuto(): void {
    const c = this.commander;
    if (this.mode !== 'auto' || this.aim) { this.autoTarget = null; return; }
    if (this.ticks % 3 === 0 || !this.autoTarget) this.autoTarget = this.nearestEnemyTile(c.team, c.x, c.y);
    const t = this.autoTarget;
    if (!t) return;
    const dx = t.x - c.x, dy = t.y - c.y;
    if (Math.hypot(dx, dy) < 1e-3) return;
    if (!this.moving) c.facing = Math.atan2(dx, -dy);
    if (this.reload <= 0 && !this.fireQueued) this.fire(dx, dy);
  }

  /** Strict + Dash mode: dash the way you're walking (or facing). */
  dash(): void { this.dashQueued = true; }

  private stepCommander(dt: number): void {
    const c = this.commander, g = CONFIG.grid, cc = CONFIG.commander, mv = this.mover;
    let mx = this.moveX, my = this.moveY;
    const m = Math.hypot(mx, my);
    if (m > 1) { mx /= m; my /= m; }
    if (this.dashQueued) {
      this.dashQueued = false;
      const f = c.facing || 0;
      tryDash(mv, this.collisionMode, m > 0.05 ? mx : Math.sin(f), m > 0.05 ? my : -Math.cos(f));
    }
    // dev tools may move the commander directly; keep the mover in sync
    mv.x = c.x; mv.y = c.y;
    const res = stepMover(mv, this.collisionMode, this.grid, this.locked, mx, my, cc.speed, dt);
    this.moving = res.moved;
    if (res.moved) {
      c.x = mv.x; c.y = mv.y;
      // stay on the grid
      const minX = g.originX + c.r, maxX = g.originX + g.cols * g.tile - c.r;
      const minY = g.originY + c.r, maxY = g.originY + g.rows * g.tile - c.r;
      c.x = Math.min(maxX, Math.max(minX, c.x));
      c.y = Math.min(maxY, Math.max(minY, c.y));
      // can't walk through bases: push out of each footprint (circle vs box)
      for (const b of this.bases) {
        const l = g.originX + b.col! * g.tile, t = g.originY + b.row! * g.tile;
        const r = l + b.w! * g.tile, bt = t + b.h! * g.tile;
        const nx = Math.max(l, Math.min(c.x, r)), ny = Math.max(t, Math.min(c.y, bt));
        let dx = c.x - nx, dy = c.y - ny;
        const d = Math.hypot(dx, dy);
        if (d < c.r) {
          if (d < 1e-6) { // centre inside the box: push out the nearest side
            const opts = [[c.x - l, -1, 0], [r - c.x, 1, 0], [c.y - t, 0, -1], [bt - c.y, 0, 1]];
            opts.sort((a, b2) => a[0] - b2[0]);
            dx = opts[0][1]; dy = opts[0][2];
            c.x = dx ? (dx < 0 ? l - c.r : r + c.r) : c.x;
            c.y = dy ? (dy < 0 ? t - c.r : bt + c.r) : c.y;
          } else {
            c.x = nx + dx / d * c.r; c.y = ny + dy / d * c.r;
          }
        }
      }
      mv.x = c.x; mv.y = c.y;
      this.spatial.update(c);
    }
    // face the aim, otherwise the way you're walking
    if (this.aim) c.facing = Math.atan2(this.aim.x, -this.aim.y);
    else if (this.moving) c.facing = Math.atan2(mx, -my);

    // sniper reload: faster near your own base
    const atBase = this.nearBase(c.team, c.x, c.y, cc.baseReloadRangeTiles);
    this.reloadTotal = atBase ? CONFIG.sniper.reloadAtBase : WEAPONS.sniper.fireEvery;
    if (this.instantReload) this.reload = 0;
    else if (this.reload > 0) this.reload = Math.max(0, this.reload - dt * (WEAPONS.sniper.fireEvery / this.reloadTotal));

    this.stepAuto();

    if (this.fireQueued && this.reload <= 0) {
      const d = this.fireQueued, s = this.stats[c.team];
      c.facing = Math.atan2(d.x, -d.y);
      this.projectiles.push({
        team: c.team, x: c.x, y: c.y, dx: d.x, dy: d.y,
        speed: CONFIG.sniper.projectileSpeed, power: s.atk, atk: s.atk,
        traveled: 0, maxRange: CONFIG.sniper.maxRange, lastCell: -1, alive: true
      });
      this.events.push({ type: 'shot', team: c.team, x: c.x, y: c.y, dx: d.x, dy: d.y });
      this.reload = this.instantReload ? 0 : WEAPONS.sniper.fireEvery;
    }
    this.fireQueued = null;
  }

  private stepProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      const hit = advanceProjectile(p, p.speed * dt, this.grid, this.locked, this.stats[p.team]);
      if (hit) this.events.push({ type: 'impact', ...hit });
    }
    for (let i = this.projectiles.length - 1; i >= 0; i--) if (!this.projectiles[i].alive) this.projectiles.splice(i, 1);
    if (this.events.length > 200) this.events.splice(0, this.events.length - 200);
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
    this.stepCommander(dt);
    this.stepProjectiles(dt);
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
