/* =====================================================================
   v0.3.99 SEMI'S BODY TURN, IN THE SIM -- GDM's input/bodyTurn.ts, as-is
   ---------------------------------------------------------------------
   Ported verbatim from Galaxy Defenders: Motherlands (GDM main v0.2.204,
   Game/src/input/bodyTurn.ts; Joshua: "Everything exactly as GDM, no
   deviations"). The whole of GDM's BodyTurn: her head's reach (90 deg),
   the five bands' shares and lags, the catch-up, the head's own speed,
   `headLead` (third person, moving with nothing to aim at), first person
   moving (backing up), holding (`hold`, `grip`), `aimHold` (8 deg) and
   `raiseWithin` (30 deg).

   USED ONLY FOR SEMI'S DECISIONS (Commander.step):
     * the pick's way in third person: her SHOULDERS (GDM main.ts 2b:
       `targets.pick(..., cameraFollows ? rig.viewYaw : turn.shoulders)`);
     * `aimed`: whether she aims, fires and has her arms up (GDM main.ts
       4. Aim / 5. Fire: `turn.aimed`).
   It is not what is DRAWN: her drawn head and bands are TOTL's own
   (characters/bodyTurn.ts, humanCharacter.ts), left as they were.

   Angles are TOTL's (0 = up the field, clockwise seen from above). GDM's
   are compass angles (0 = +Z, toward +X); the rule only uses differences
   of angles, so it works the same. Pure numbers: deterministic, no
   allocation, saved with the match (snapshot.ts CLASSES).
   ===================================================================== */

const DEG = Math.PI / 180;
/** No band below her head follows its turn (holding on: see `grip`). */
const NO_SHARES = { shoulders: 0, belly: 0, upperLegs: 0, feet: 0 } as const;

/** GAME TUNING for her turning (GDM's, verbatim). Angles in radians, times in seconds. */
export const TURN = {
  /** How far her head turns from body North, each way (Joshua: 90 degrees). */
  reach: 90 * DEG,
  /** What share of her head's turn each band below it takes: at her head's full 90 degrees 72, 54, 36 and 18. */
  shares: { shoulders: 0.8, belly: 0.6, upperLegs: 0.4, feet: 0.2 },
  /** Once the looking stops, body North comes round the whole reach in this long; less to go takes less. */
  catchUpSeconds: 1.3,
  /** The look counts as stopped when it turns slower than this each second; faster than that body North waits. */
  stillBelow: 20 * DEG,
  /** How long the look's turning speed is read over. */
  lookSmooth: 0.1,
  /** HER HEAD LEADS: each band below her head reaches its own turn about this long behind (s). */
  bandLag: { shoulders: 0.1, belly: 0.18, upperLegs: 0.26, feet: 0.34 },
  /** THIRD PERSON, MOVING with nothing to aim at: how quickly her head turns to the way she goes (bigger is snappier). */
  headLead: 14,
  /** THIRD PERSON: how fast her head turns to a target, each second. */
  headSpeed: 360 * DEG,
  /** THIRD PERSON: the fastest her head pulls body North round after it, each second. */
  dragSpeed: 240 * DEG,
  /** MOVING: how quickly body North turns to the way she goes (bigger is snappier). */
  moveTurn: 7,
  /** FIRST PERSON, MOVING: she backs up past `backFrom` round from where she looks, forward again within `backUntil`. */
  backFrom: 105 * DEG,
  backUntil: 95 * DEG,
  /** THIRD PERSON, MOVING: a target she already aims at is kept this far past her reach before she lets it go. */
  aimHold: 8 * DEG,
  /** THIRD PERSON, STANDING: her arms come up to aim once her head is within this of the target. */
  raiseWithin: 30 * DEG,
} as const;

/** What the game tells her turning each step. */
export interface TurnInput {
  /** First person (the look is the camera, followed at once) or third (the look is a target her head turns to). */
  view: 'first' | 'third';
  /** Where she looks; null when there is nothing to look at (she looks the way she faces). */
  look: number | null;
  /** The way she is moving over the ground; null while she stands. */
  move: number | null;
  /** KEEP FACING THIS WAY, whichever way she moves (GDM: holding a door). Null or left out: as usual. */
  hold?: number | null;
  /** HOLDING ON: her head alone turns, up to `reach` from body North. */
  grip?: boolean;
}

/** An angle brought into -180°..180°. */
export function wrapAngle(angle: number): number {
  let a = angle % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** `from` eased toward `to` the short way round, about two thirds of the way in `seconds` (the same at any frame rate). */
function follow(from: number, to: number, seconds: number, dt: number): number {
  return wrapAngle(from + wrapAngle(to - from) * (1 - Math.exp(-dt / seconds)));
}
/** `from` turned toward `to` the short way round, by no more than `most`. */
function turnToward(from: number, to: number, most: number): number {
  return wrapAngle(from + clamp(wrapAngle(to - from), -most, most));
}

export class SimBodyTurn {
  /** BODY NORTH: the way she faces with nothing of her turned. */
  base = 0;
  /** Which way her head points. */
  head = 0;
  /** Which way her shoulders, arms and hands point (and her guns). */
  shoulders = 0;
  /** Which way her belly and torso face. */
  belly = 0;
  /** Which way her upper legs face. */
  upperLegs = 0;
  /** Which way her lower legs and feet face. */
  feet = 0;
  /** She is aiming at what she looks at (false: it is too far round, or there is nothing; her arms come down). */
  aimed = false;
  /** FIRST PERSON, MOVING: she is backing up. */
  backing = false;

  /** Where she looked last step, and how fast the look is turning (each second, smoothed). */
  private lastLook: number | null = null;
  private lookSpeed = 0;

  /** Stand her facing one way, all of her. */
  reset(yaw: number): void {
    this.base = this.head = this.shoulders = this.belly = this.upperLegs = this.feet = wrapAngle(yaw);
    this.aimed = false;
    this.backing = false;
    this.lastLook = null;
    this.lookSpeed = 0;
  }

  /** One step of `dt` seconds. */
  step(dt: number, input: TurnInput): void {
    const reach = TURN.reach, first = input.view === 'first';

    // How fast the look is turning: body North only comes round to match once it has stopped.
    if (input.look !== null && this.lastLook !== null && dt > 0) {
      const speed = Math.abs(wrapAngle(input.look - this.lastLook)) / dt;
      this.lookSpeed += (speed - this.lookSpeed) * (1 - Math.exp(-dt / TURN.lookSmooth));
    } else if (input.look === null) this.lookSpeed = 0;
    this.lastLook = input.look;
    /** 1 when the look is still, 0 when it turns at `stillBelow` or faster. */
    const calm = 1 - clamp(this.lookSpeed / TURN.stillBelow, 0, 1);

    // ---- where her head wants to point, and where body North wants to be ----
    let headWant: number;
    if (input.hold !== undefined && input.hold !== null) {
      // HELD FACING ONE WAY
      this.backing = false;
      this.base = wrapAngle(this.base + wrapAngle(input.hold - this.base) * (1 - Math.exp(-TURN.moveTurn * dt)));
      headWant = input.look ?? input.hold;
      this.aimed = false;
    } else if (input.move !== null) {
      // MOVING
      if (first && input.look !== null) {
        // First person: body North turns to the way she moves, or away from it when she backs up, no further than
        // her head's reach from where she looks.
        const round = Math.abs(wrapAngle(input.move - input.look));
        if (this.backing ? round < TURN.backUntil : round > TURN.backFrom) this.backing = !this.backing;
        const stepping = this.backing ? input.move + Math.PI : input.move;
        const baseWant = input.look + clamp(wrapAngle(stepping - input.look), -reach, reach);
        this.base = wrapAngle(this.base + wrapAngle(baseWant - this.base) * (1 - Math.exp(-TURN.moveTurn * dt)));
        headWant = input.look;
        this.aimed = true;
      } else {
        // Third person: body North is the way she runs; she looks at a target within her head's reach of that.
        this.backing = false;
        this.base = wrapAngle(this.base + wrapAngle(input.move - this.base) * (1 - Math.exp(-TURN.moveTurn * dt)));
        // (how far round the target is from the way she RUNS: body North is still turning to it when she sets off)
        const off = input.look === null ? Infinity : Math.abs(wrapAngle(input.look - input.move));
        this.aimed = off <= reach + (this.aimed ? TURN.aimHold : 0);
        // (nothing to aim at: her head looks the way she is going, and gets there before her body: `headLead`)
        headWant = this.aimed && input.look !== null ? input.look : input.move;
      }
    } else {
      // STANDING: she turns her head to what she looks at; body North stays until it is pulled round (below).
      this.backing = false;
      headWant = input.look ?? this.base;
      this.aimed = input.look !== null;
    }

    // ---- body North pulled round by her head: never more than her head's reach behind where it is to point ----
    const behind = wrapAngle(headWant - this.base);
    const held = input.hold !== undefined && input.hold !== null;
    if (Math.abs(behind) > reach && (first || input.move === null) && !held) {
      const want = headWant - Math.sign(behind) * reach;
      this.base = first ? wrapAngle(want) : turnToward(this.base, want, TURN.dragSpeed * dt);
    }

    // ---- her head: at once in first person; at its own speed in third; never past its reach from body North ----
    const leading = !first && input.move !== null && !this.aimed && (input.hold === undefined || input.hold === null);
    this.head = first ? wrapAngle(headWant)
      : leading ? wrapAngle(this.head + wrapAngle(headWant - this.head) * (1 - Math.exp(-TURN.headLead * dt)))
      : turnToward(this.head, headWant, TURN.headSpeed * dt);
    this.head = wrapAngle(this.base + clamp(wrapAngle(this.head - this.base), -reach, reach));

    // ---- standing with the look stopped: body North comes round to match, the whole reach in `catchUpSeconds` ----
    if (input.move === null && !held) {
      if (first) this.base = this.head;
      else {
        const pace = (reach / TURN.catchUpSeconds) * calm;
        this.base = turnToward(this.base, this.head, pace * dt);
      }
    }

    // ---- the bands below her head: each its share of her head's turn, each a moment behind the band above it ----
    const turned = wrapAngle(this.head - this.base);
    const lag = TURN.bandLag;
    const shares = input.grip ? NO_SHARES : TURN.shares;
    if (first) {
      this.shoulders = wrapAngle(this.base + shares.shoulders * turned);
      this.belly = wrapAngle(this.base + shares.belly * turned);
      this.upperLegs = wrapAngle(this.base + shares.upperLegs * turned);
      this.feet = wrapAngle(this.base + shares.feet * turned);
    } else {
      this.shoulders = follow(this.shoulders, this.base + shares.shoulders * turned, lag.shoulders, dt);
      this.belly = follow(this.belly, this.base + shares.belly * turned, lag.belly, dt);
      this.upperLegs = follow(this.upperLegs, this.base + shares.upperLegs * turned, lag.upperLegs, dt);
      this.feet = follow(this.feet, this.base + shares.feet * turned, lag.feet, dt);
    }

    // (third person, standing: her arms come up once her head has nearly turned to the target)
    if (!first && input.move === null && input.look !== null) this.aimed = Math.abs(wrapAngle(input.look - this.head)) <= TURN.raiseWithin;
  }
}
