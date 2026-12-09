/* =====================================================================
   Commander — one mobile shooter (the player now; the bot's commander
   uses the same class later, so both teams follow identical rules).

   Each fixed step:
     1. control mode decides who drives:
          manual : player moves, aims and fires
          semi   : player moves; AI picks targets, aims and fires
          auto   : AI moves, picks targets, aims, fires and retreats
     2. walk (Color Collision rules in movement.ts, arena edge, bases)
     3. reload (faster near your own base)
     4. fire if a shot was asked for and the sniper is ready
   ===================================================================== */
import { CONFIG, WEAPONS, type TeamId } from './config';
import { TUNING } from './tuning';
import { newMover, stepMover, tryDash, type Mover } from './movement';
import { AIController } from './ai';
import type { ControlMode, Entity, Match } from './match';

type Pt = { x: number; y: number };

export class Commander {
  readonly mover: Mover;
  readonly ai = new AIController();
  control: ControlMode = 'manual';

  /** Player input (-1..1 each axis). Ignored in Auto. */
  moveX = 0; moveY = 0;
  /** Player aim (unit vector) or null. Only used in Manual. */
  aim: Pt | null = null;
  /** Seconds until the sniper can fire again (counts down faster near base). */
  reload = 0;
  reloadTotal = WEAPONS.sniper.fireEvery;
  moving = false;
  /** What the AI is aiming at (Semi-Auto / Auto), for the aim line. */
  autoTarget: Pt | null = null;

  private fireQueued: Pt | null = null;
  private dashQueued = false;

  constructor(readonly entity: Entity) {
    this.mover = newMover(entity.x, entity.y, entity.r, entity.team);
  }

  get team(): TeamId { return this.entity.team; }

  /** Ask to fire in a direction (or the way you're facing). Runs next step. */
  fire(dirX?: number, dirY?: number): boolean {
    if (this.reload > 0) return false;
    let x = dirX ?? 0, y = dirY ?? 0;
    if (dirX === undefined || Math.hypot(x, y) < 1e-6) {
      const f = this.entity.facing || 0;
      x = Math.sin(f); y = -Math.cos(f);
    }
    const len = Math.hypot(x, y);
    this.fireQueued = { x: x / len, y: y / len };
    return true;
  }

  dash(): void { this.dashQueued = true; }

  step(m: Match, dt: number): void {
    const c = this.entity, cc = CONFIG.commander, mv = this.mover;

    // ---- 1) who drives
    const ai = this.control !== 'manual';
    let mx = this.moveX, my = this.moveY;
    if (ai) {
      const out = this.ai.think(m, this, dt, this.control === 'auto');
      if (this.control === 'auto') { mx = out.moveX; my = out.moveY; }
      this.autoTarget = out.target;
    } else { this.autoTarget = null; this.ai.reset(); }
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }

    // ---- 2) walk
    if (this.dashQueued) {
      this.dashQueued = false;
      const f = c.facing || 0;
      tryDash(mv, m.collisionMode, ml > 0.05 ? mx : Math.sin(f), ml > 0.05 ? my : -Math.cos(f));
    }
    mv.x = c.x; mv.y = c.y; // dev tools may move the commander directly
    const res = stepMover(mv, m.collisionMode, m.grid, m.locked, mx, my, cc.speed, dt);
    this.moving = res.moved;
    if (res.moved) {
      c.x = mv.x; c.y = mv.y;
      m.keepInArena(c);
      mv.x = c.x; mv.y = c.y;
      m.spatial.update(c);
    }

    // facing: manual aim → AI target → walking direction
    const t = this.autoTarget;
    if (!ai && this.aim) c.facing = Math.atan2(this.aim.x, -this.aim.y);
    else if (ai && t && Math.hypot(t.x - c.x, t.y - c.y) > 1) c.facing = Math.atan2(t.x - c.x, -(t.y - c.y));
    else if (this.moving) c.facing = Math.atan2(mx, -my);

    // ---- 3) reload: faster near your own base
    const atBase = m.nearBase(c.team, c.x, c.y, cc.baseReloadRangeTiles);
    const full = WEAPONS.sniper.fireEvery;
    this.reloadTotal = atBase ? Math.min(full, TUNING.reloadAtBase) : full;
    if (m.instantReload) this.reload = 0;
    else if (this.reload > 0) this.reload = Math.max(0, this.reload - dt * (full / this.reloadTotal));

    // ---- 4) AI pulls the trigger when ready
    if (ai && t && this.reload <= 0 && !this.fireQueued) {
      const dx = t.x - c.x, dy = t.y - c.y;
      this.fire(Math.hypot(dx, dy) > 1 ? dx : undefined, Math.hypot(dx, dy) > 1 ? dy : undefined);
    }

    if (this.fireQueued && this.reload <= 0) {
      const d = this.fireQueued;
      c.facing = Math.atan2(d.x, -d.y);
      m.spawnShot(c.team, c.x, c.y, d.x, d.y);
      this.reload = m.instantReload ? 0 : full;
    }
    this.fireQueued = null;
  }
}
