/* =====================================================================
   The Playbook (v0.3.24) — the AI's COACH calls plays, like football or
   basketball, instead of just painting the nearest front.

   Every ~0.5 s the coach reads the game (score, time left, where the enemy
   commander is, whether they're reloading, what they just took from us)
   and every play SCORES ITSELF 0–100. The best play is called, and then
   HELD TO (same commitment rule as the movement brain, from Galaxy
   Defenders' mind.ts): it only changes for a play that clearly beats it,
   or when the current play stops making sense (its score drops to 0).

     standard     🎨 paint the nearest stretch of the front (the old way)
     fastbreak    🏀 enemy is reloading → push in and paint deep while
                     they can't answer
     flank        🏈 enemy commander is close → paint the part of the
                     front far from them (run away from the defense)
     man          🛡️ man-to-man: shadow the enemy commander and repaint
                     what they just took
     zone         🧱 zone defense: they're stealing tiles near our base →
                     win those back first
     press        ⏩ behind late in the match → push hard toward their base
     prevent      ⏱️ ahead late → play safe, keep distance, protect the lead
     cut          🎯 cut-through (Strict collision): can't reach the fight
                     → paint a straight lane into enemy ground and walk it

   A play only says WHERE: a FOCUS point (which front tiles to paint — the
   painting pattern still decides the order) and a GOAL (where to walk),
   plus how close to dare go to enemy ground (backOff). Safety rules in
   ai.ts (paint under you, enemy right next to you) still come first.
   Pure functions over the match: no page or Three.js code.
   ===================================================================== */
import { CONFIG, TEAM } from './config';
import type { TargetMode } from './equipment';
/** v0.3.29: a targeting-mode call is kept at least this long (s). */
const MODE_MIN_SECONDS = 10;
import { TUNING } from './tuning';
import type { Match } from './match';
import type { Commander } from './commander';

export type Play = 'standard' | 'fastbreak' | 'flank' | 'man' | 'zone' | 'press' | 'prevent' | 'cut';
export const PLAYS: Play[] = ['standard', 'fastbreak', 'flank', 'man', 'zone', 'press', 'prevent', 'cut'];

export const PLAY_INFO: Record<Play, { emoji: string; name: string }> = {
  standard: { emoji: '🎨', name: 'Standard' },
  fastbreak: { emoji: '🏀', name: 'Fast break' },
  flank: { emoji: '🏈', name: 'Flank' },
  man: { emoji: '🛡️', name: 'Man-to-man' },
  zone: { emoji: '🧱', name: 'Zone defense' },
  press: { emoji: '⏩', name: 'Press' },
  prevent: { emoji: '⏱️', name: 'Prevent defense' },
  cut: { emoji: '🎯', name: 'Cut-through' }
};

type Pt = { x: number; y: number };

/** What the called play asks of the AI. */
export interface PlayCall {
  /** Paint the front tiles nearest this point (null = nearest to me). */
  focus: Pt | null;
  /** Walk toward this point (null = normal movement). */
  goal: Pt | null;
  /** Tiles added to the preferred minimum distance from enemy ground (− = bolder, + = safer). */
  backOff: number;
}

/** Re-read the game this often (s). */
const COACH_EVERY = 0.5;
// (v0.3.83: a play's least time is TUNING.playMin, Developer menu; it was PLAY_MIN_SECONDS 5)
/** Same commitment rule as the movement brain. */
const SWITCH_RATIO = 1.3, SWITCH_MARGIN = 8;
/** "Late in the match" = this share of the time left or less. */
const LATE_SHARE = 0.4;
/** A play's walking goal only moves if the new one is at least this far away (tiles). */
const GOAL_STICK_TILES = 10;
/** Recent enemy steals count for this long (s). */
const STEAL_WINDOW = 8;

const NONE: PlayCall = { focus: null, goal: null, backOff: 0 };

export class Coach {
  play: Play = 'standard';
  /** Dev / tests: force one play (null = the coach decides). */
  lock: Play | null = null;
  /** Last scores (dev readout). */
  scores: Record<Play, number> = blankScores();
  call: PlayCall = NONE;
  /** When the current play was called (match seconds). */
  since = 0;
  private timer = 0;
  /**
   * v0.3.29: the targeting mode the coach wants (paint / equipment / balanced).
   * Re-read with the plays, but only changed after MODE_MIN_SECONDS.
   */
  mode: TargetMode = CONFIG.targeting.defaultMode;
  modeSince = -999;

  reset(): void { this.play = 'standard'; this.call = NONE; this.timer = 0; this.since = 0; this.scores = blankScores(); this.mode = CONFIG.targeting.defaultMode; this.modeSince = -999; }

  /**
   * v0.3.29 targeting call:
   *   lots of enemy attacking gear (3+)        → equipment (break their setup)
   *   behind on territory with little enemy gear → paint (catch up)
   *   otherwise                                  → balanced
   * Held for at least MODE_MIN_SECONDS so it never flip-flops.
   */
  private pickMode(m: Match, me: Commander): void {
    // v0.3.43: the coach no longer flips modes — every shooter keeps its own
    // role (Auto = its type's shot share, src/sim/shotShare.ts). The old call
    // is kept below, switched off by CONFIG.targeting.coachSwitches.
    if (!CONFIG.targeting.coachSwitches) { this.mode = 'balanced'; return; }
    if (m.elapsed - this.modeSince < MODE_MIN_SECONDS) return;
    const foes = m.equipment.list.filter(e => e.team !== me.team && e.weapon).length;
    const p = m.exactPercents(), mine = me.team === TEAM.ORANGE ? p.orange : p.lettuce;
    const want: TargetMode = foes >= 3 ? 'equipment' : (mine < 45 && foes < 2) ? 'paint' : 'balanced';
    if (want !== this.mode) { this.mode = want; this.modeSince = m.elapsed; }
  }

  /** Called by the AI every step; re-reads the game every COACH_EVERY seconds. */
  tick(m: Match, me: Commander, dt: number, stuck: boolean): void {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = COACH_EVERY;
    this.pickMode(m, me);
    const ctx = read(m, me, stuck);
    const sc = blankScores();
    for (const p of PLAYS) sc[p] = scorePlay(p, ctx);
    this.scores = sc;
    let next: Play;
    if (this.lock) next = this.lock;
    else {
      let best: Play = 'standard';
      for (const p of PLAYS) if (sc[p] > sc[best]) best = p;
      next = this.play;
      const cur = sc[this.play];
      const tooSoon = m.elapsed - this.since < TUNING.playMin;   // (v0.3.83: Developer menu, was PLAY_MIN_SECONDS 5)
      if (cur <= 0) next = best;                                            // current play no longer makes sense
      else if (best === 'fastbreak' && this.play !== 'fastbreak') next = best;   // an opening: take it now
      else if (!tooSoon && sc[best] >= cur * SWITCH_RATIO + SWITCH_MARGIN) next = best;
    }
    const changed = next !== this.play;
    if (changed) { this.play = next; this.since = m.elapsed; }
    const call = callFor(this.play, ctx);
    // a STEADY goal: the same play keeps its walking goal unless the new one is
    // far from it (goals jumping about every half second = tennis again)
    const old = this.call.goal, T = CONFIG.grid.tile;
    if (!changed && old && call.goal && Math.hypot(call.goal.x - old.x, call.goal.y - old.y) < GOAL_STICK_TILES * T) call.goal = old;
    this.call = call;
  }
}

function blankScores(): Record<Play, number> {
  return { standard: 0, fastbreak: 0, flank: 0, man: 0, zone: 0, press: 0, prevent: 0, cut: 0 };
}

/* ---------------- reading the game ---------------- */

interface Ctx {
  m: Match; me: Commander;
  enemy: Commander | null;
  /** my % minus their % (points) */
  lead: number;
  late: boolean;
  /** seconds of enemy reload left (0 = they can shoot) */
  enemyReload: number;
  /** I have a decent magazine */
  ready: boolean;
  /** tiles between me and the enemy commander */
  enemyDist: number;
  /** enemy steals (tiles they flipped from us) in the last few seconds: all, and within 25 tiles of our base */
  steals: Pt[]; stealsNearBase: Pt[];
  myBase: Pt; theirBase: Pt;
  /** tiles to the nearest enemy ground */
  front: number;
  strict: boolean;
  stuck: boolean;
}

function read(m: Match, me: Commander, stuck: boolean): Ctx {
  const T = CONFIG.grid.tile, c = me.entity;
  const enemy = m.commanders.find(o => o.team !== me.team) ?? null;
  const p = m.percents(), mine = me.team === 1 ? p.orange : p.lettuce, theirs = me.team === 1 ? p.lettuce : p.orange;
  const myBase = m.baseOf(me.team), theirBase = m.bases.find(b => b.team !== me.team)!;
  const steals = m.flips.filter(f => f.team !== me.team && m.elapsed - f.t <= STEAL_WINDOW);
  const fi = m.nearestEnemyTileIndex(me.team, c.x, c.y), fp = fi >= 0 ? m.tileCenter(fi) : null;
  return {
    m, me, enemy, lead: mine - theirs, late: m.timeLeft <= m.duration * LATE_SHARE,
    enemyReload: enemy && enemy.weapon.reloading ? enemy.weapon.reloadLeft : 0,
    ready: !me.weapon.reloading && me.weapon.ammo >= 8,
    enemyDist: enemy ? Math.hypot(enemy.entity.x - c.x, enemy.entity.y - c.y) / T : Infinity,
    steals, stealsNearBase: steals.filter(s => Math.hypot(s.x - myBase.x, s.y - myBase.y) / T <= 25),
    myBase, theirBase,
    front: fp ? Math.hypot(fp.x - c.x, fp.y - c.y) / T : Infinity,
    strict: m.collisionMode === 'strict' || m.collisionMode === 'dash',
    stuck
  };
}

/* ---------------- how much each play fits right now (0–100) ---------------- */

function scorePlay(p: Play, x: Ctx): number {
  switch (p) {
    case 'standard': return 30;
    case 'fastbreak':
      return x.enemy && x.enemyReload >= 1.5 && x.ready && x.enemyDist < 40 ? 85 : 0;
    case 'flank':
      // head-on with their commander: go paint somewhere they aren't
      return x.enemy && x.enemyDist < 18 ? 45 + (18 - x.enemyDist) * 2 : 0;
    case 'man':
      // they're busy taking our tiles: mark them
      return x.enemy && x.steals.length >= 8 ? Math.min(65, 25 + x.steals.length * 1.5) : 0;
    case 'zone':
      // they're taking tiles near our base: defend home first
      return x.stealsNearBase.length >= 4 ? Math.min(80, 30 + x.stealsNearBase.length * 3) : 0;
    case 'press':
      return x.late && x.lead < -0.5 ? Math.min(90, 55 + -x.lead * 6) : 0;
    case 'prevent':
      return x.late && x.lead > 0.5 ? Math.min(90, 55 + x.lead * 6) : 0;
    case 'cut':
      // Strict collision and the fight is out of reach (or we got stuck walking)
      return x.strict && (x.stuck || x.front > TUNING.advanceBeyond + 4) ? 60 : 0;
  }
}

/* ---------------- what each play asks for ---------------- */

function callFor(p: Play, x: Ctx): PlayCall {
  const T = CONFIG.grid.tile, c = x.me.entity, m = x.m;
  const toward = (from: Pt, to: Pt, tiles: number): Pt => {
    const dx = to.x - from.x, dy = to.y - from.y, l = Math.hypot(dx, dy) || 1;
    return { x: from.x + dx / l * tiles * T, y: from.y + dy / l * tiles * T };
  };
  // the front-line tile (within 40 tiles of me) closest to a point: Strict
  // collision means we can't walk INTO enemy ground, so plays aim at the
  // edge of it in that direction and paint their way in
  const frontNear = (pt: Pt): Pt | null => {
    const pool = m.frontTiles(x.me.team, c.x, c.y, 40);
    let best: Pt | null = null, bd = Infinity;
    for (let k = 0; k < pool.length; k += Math.max(1, Math.floor(pool.length / 150))) {
      const t = m.tileCenter(pool[k]), d = Math.hypot(t.x - pt.x, t.y - pt.y);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  };
  switch (p) {
    case 'standard': return NONE;

    case 'fastbreak': {
      // paint deep: aim past the front toward their base, and dare closer
      const fi = m.nearestEnemyTileIndex(x.me.team, c.x, c.y);
      const front = fi >= 0 ? m.tileCenter(fi) : c;
      return { focus: toward(front, x.theirBase, 6), goal: front, backOff: -3 };
    }

    case 'flank': {
      // the front tile (within 45 tiles) farthest from their commander, not too far from me
      if (!x.enemy) return NONE;
      const e = x.enemy.entity;
      const pool = m.frontTiles(x.me.team, c.x, c.y, 45);
      let best: Pt | null = null, bs = -Infinity;
      for (let k = 0; k < pool.length; k += Math.max(1, Math.floor(pool.length / 120))) {
        const t = m.tileCenter(pool[k]);
        const s = Math.hypot(t.x - e.x, t.y - e.y) - 0.6 * Math.hypot(t.x - c.x, t.y - c.y);
        if (s > bs) { bs = s; best = t; }
      }
      return best ? { focus: best, goal: best, backOff: 0 } : NONE;
    }

    case 'man': {
      // repaint what they just took, staying close to them
      if (!x.enemy) return NONE;
      const e = x.enemy.entity;
      const last = x.steals[x.steals.length - 1] ?? { x: e.x, y: e.y };
      // v0.3.25: shadow from outside tactical-avoidance range (else it would walk
      // in, avoid, walk in again… tennis)
      const keep = x.me.ai.avoidSettings().on ? Math.max(TUNING.preferMax, x.me.ai.avoidSettings().until) : TUNING.preferMax;
      return { focus: last, goal: toward(e, c, keep), backOff: 0 };
    }

    case 'zone': {
      // the stolen tile nearest our base, and stand between it and home
      if (!x.stealsNearBase.length) return NONE;
      let best = x.stealsNearBase[0], bd = Infinity;
      for (const s of x.stealsNearBase) { const d = Math.hypot(s.x - x.myBase.x, s.y - x.myBase.y); if (d < bd) { bd = d; best = s; } }
      return { focus: best, goal: toward(best, x.myBase, TUNING.preferMax), backOff: 0 };
    }

    case 'press': {
      // push toward their base: work the front edge that points at it, and dare closer
      const f = frontNear(toward(c, x.theirBase, 6));
      return f ? { focus: f, goal: null, backOff: -2 } : NONE;
    }

    case 'prevent': {
      // protect the lead: repaint anything they took (else the front nearest home), keep extra distance
      const s = x.steals[x.steals.length - 1];
      if (s) return { focus: s, goal: null, backOff: 2 };
      const fi = m.nearestEnemyTileIndex(x.me.team, x.myBase.x, x.myBase.y);
      return { focus: fi >= 0 ? m.tileCenter(fi) : null, goal: null, backOff: 2 };
    }

    case 'cut': {
      // a straight lane toward their base: keep painting the front edge in that
      // direction, so a path opens that we can walk down
      const f = frontNear(toward(c, x.theirBase, 6));
      return f ? { focus: toward(c, x.theirBase, 8), goal: f, backOff: -2 } : NONE;
    }
  }
}
