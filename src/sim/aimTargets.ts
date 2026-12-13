/* =====================================================================
   v0.3.99 SEMI'S AUTO-AIM: WHAT SHE AIMS AT, AND WHETHER SHE IS AIMED
   ---------------------------------------------------------------------
   Ported from Galaxy Defenders: Motherlands (GDM main v0.2.204), as-is
   (Joshua: "Everything exactly as GDM, no deviations"):

   1. THE PICK  (GDM Game/src/mission/waveSim.ts `pick`, the enemies'
      version of Game/src/world/targets.ts `AimTargets.pick`)
        the target most in front of someone at (x, y) facing `yaw`, within
        its reach:
          score = (how much of the way to it points the way she faces,
                   1 = dead ahead)
                + 0.4 x (1 - distance / reach)       (a nearer one a little)
                + 0.1 for the one she already aims at (no flicking)
        `yaw` (GDM main.ts 2b): first person and over the shoulder, the way
        the CAMERA looks (`viewYaw`); otherwise the way she is turned
        (GDM `turn.shoulders`; here the gun's own heading, `gunFacing`,
        which turns with her drawn shoulders).

   2. AIMED  (GDM Game/src/input/bodyTurn.ts `aimed`, TURN.reach/aimHold)
        nothing picked             : not aimed
        moving, first person       : aimed
        moving, third person       : aimed while the target is within her
                                     head's reach (90°) of the way she
                                     goes, plus 8° once she is aimed
                                     (aimHold, so she doesn't flick)
        standing                   : aimed (her arms come up once her head
                                     is within 30° of it: TURN.raiseWithin,
                                     drawn in characters/humanCharacter.ts)
        Not aimed: no aim, no shots, her arms come down.

   In TOTL the candidates are the enemy TILES her gun can reach (enemy
   ground, not a base, a clear shot) and the enemy UNITS (equipment) it can
   reach, by TOTL's own reach and line-of-fire rules; which of them count is
   TOTL's targeting mode / shot share, as before. Deterministic: sim only;
   the camera's yaw comes in as the player's input (like the stick).
   ===================================================================== */
import { CONFIG } from './config';
import { TUNING } from './tuning';
import { wantUnits, unitsWhenNothingToPaint } from './shotShare';
import type { Match } from './match';
import type { Commander } from './commander';

const DEG = Math.PI / 180;

/** GAME TUNING, GDM's numbers verbatim. */
export const AIM_PICK = {
  /** waveSim.ts pick: a nearer target scores up to this much more (`0.4 * (1 - far / GUN.autoReach)`) */
  nearer: 0.4,
  /** waveSim.ts pick: the target she already aims at scores this much more (`e.slot === this.aimed ? 0.1 : 0`) */
  current: 0.1,
} as const;
export const AIM_TURN = {
  /** bodyTurn.ts TURN.reach: how far her head turns from body North, each way */
  reach: 90 * DEG,
  /** bodyTurn.ts TURN.aimHold: THIRD PERSON, MOVING: a target she already aims at is kept this far past her reach */
  aimHold: 8 * DEG,
  /** bodyTurn.ts TURN.raiseWithin: THIRD PERSON, STANDING: her arms come up once her head is within this of the target */
  raiseWithin: 30 * DEG,
} as const;
/** (TOTL) how many of the best-scoring tiles are tried for a clear shot before giving up (ai.ts nextTheSameWay's 40) */
const CLEAR_TRIES = 40;

/** GDM bodyTurn.ts wrapAngle: an angle brought into -180°..180°. */
export function wrapAngle(angle: number): number {
  let a = angle % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * GDM waveSim.ts pick's score for one target, in TOTL's angles (0 = up the field, clockwise; facing = (sin, -cos)).
 * `far` is the distance to it, `reach` the farthest it may be, `current` it is the one she already aims at.
 */
export function pickScore(dx: number, dy: number, yaw: number, far: number, reach: number, current: boolean): number {
  const fx = Math.sin(yaw), fy = -Math.cos(yaw);
  return (dx * fx + dy * fy) / (Math.hypot(dx, dy) || 1) + AIM_PICK.nearer * (1 - far / reach) + (current ? AIM_PICK.current : 0);
}

/**
 * GDM bodyTurn.ts `aimed`, for one step. `look`: the way to the picked target (null: nothing picked); `move`: the
 * way she goes over the ground (null standing); `first`: first person; `was`: aimed last step.
 */
export function aimedNow(was: boolean, first: boolean, look: number | null, move: number | null): boolean {
  if (look === null) return false;
  if (move !== null) {
    if (first) return true;
    const off = Math.abs(wrapAngle(look - move));
    return off <= AIM_TURN.reach + (was ? AIM_TURN.aimHold : 0);
  }
  return true;
}

/** What the pick chose: a tile (`uid` 0) or a unit (`uid` its equipment, `tile` the tile of it nearest her). */
export interface FrontPick { tile: number; uid: number }

const _score: number[] = [], _tile: number[] = [], _uid: number[] = [];

/**
 * GDM's pick over TOTL's candidates for commander `me` facing `yaw`. `cur` is what she aimed at last (for its bonus).
 * Null: nothing to aim at.
 */
export function pickFront(m: Match, me: Commander, yaw: number, cur: FrontPick | null): FrontPick | null {
  const ws = me.weapon.stats;
  // (TOTL's targeting mode / shot share decide whether units count, as its AI does; with no tile to paint a Hybrid
  //  or Hunter takes a unit rather than stand idle)
  const units = wantUnits(me.targetMode, ws.unitShare, me.ai.share);
  return pickAmong(m, me, yaw, cur, true, units) ??
    (!units && unitsWhenNothingToPaint(me.targetMode, ws.unitShare) ? pickAmong(m, me, yaw, cur, false, true) : null);
}

function pickAmong(m: Match, me: Commander, yaw: number, cur: FrontPick | null, tiles: boolean, units: boolean): FrontPick | null {
  const c = me.entity, team = c.team, g = CONFIG.grid, grid = m.grid, T = g.tile, ws = me.weapon.stats;
  _score.length = 0; _tile.length = 0; _uid.length = 0;
  if (tiles) {
    // enemy ground within the AI's tile reach (ai.ts evaluate: the shorter of detection range and the gun's range)
    const reachT = Math.min(TUNING.detectRange, ws.range), reach = reachT * T;
    const cx = (c.x - g.originX) / T - 0.5, cy = (c.y - g.originY) / T - 0.5;
    const r0 = Math.max(0, Math.floor(cy - reachT)), r1 = Math.min(grid.rows - 1, Math.ceil(cy + reachT));
    const c0 = Math.max(0, Math.floor(cx - reachT)), c1 = Math.min(grid.cols - 1, Math.ceil(cx + reachT));
    for (let r = r0; r <= r1; r++)
      for (let col = c0; col <= c1; col++) {
        const i = r * grid.cols + col;
        if (grid.owner[i] === team || m.locked[i]) continue;
        const dx = (col - cx) * T, dy = (r - cy) * T, far = Math.hypot(dx, dy);
        if (far > reach) continue;
        _score.push(pickScore(dx, dy, yaw, far, reach, !!cur && cur.uid === 0 && cur.tile === i));
        _tile.push(i); _uid.push(0);
      }
  }
  if (units) {
    // enemy units the gun reaches (equipment.ts pickEquipTarget: their nearest tile, a shot that gets there)
    const reach = (ws.range + 0.5) * T, atk = m.shotAtk(team, ws);
    for (const e of m.equipment.list) {
      if (e.team === team || e.gone) continue;
      const tile = m.equipment.nearestTileOf(e, c.x, c.y), p = m.tileCenter(tile), dx = p.x - c.x, dy = p.y - c.y, far = Math.hypot(dx, dy);
      if (far > reach || !m.canHit(c.x, c.y, tile, team, atk, !!ws.lob, e.uid)) continue;
      _score.push(pickScore(dx, dy, yaw, far, reach, !!cur && cur.uid === e.uid));
      _tile.push(tile); _uid.push(e.uid);
    }
  }
  // the best score whose shot is clear (a tile hidden behind a base, gear or someone is no target)
  for (let tries = 0; tries < CLEAR_TRIES; tries++) {
    let best = -1, bestScore = -Infinity;
    for (let k = 0; k < _score.length; k++) if (_score[k] > bestScore) { bestScore = _score[k]; best = k; }
    if (best < 0) return null;
    if (_uid[best] || m.clearShot(c.x, c.y, _tile[best], team)) return { tile: _tile[best], uid: _uid[best] };
    _score[best] = -Infinity;
  }
  return null;
}
