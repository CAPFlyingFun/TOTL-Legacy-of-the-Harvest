/* =====================================================================
   Head-led turning (v0.3.49) — ported from Galaxy Defenders: Motherlands
   (Game/src/input/bodyTurn.ts, GDM main v0.2.199), adapted to TOTL.
   ---------------------------------------------------------------------
   Joshua's rule (GDM, 2026-11-17 / 11-20): her body is five bands; each
   takes a share of her head's turn from BODY NORTH (the way she faces with
   nothing turned):

        band                    share     at the most
        head                    100 %     ±90°
        shoulders, arms         80 %      ±72°
        torso and belly         60 %      ±54°
        upper legs              40 %      ±36°
        lower legs and feet     20 %      ±18°

   * HER HEAD LEADS: each band below follows a moment behind the one above
     it (third person): shoulders 0.10 s, torso 0.18 s, upper legs 0.26 s,
     feet 0.34 s.
   * Past her head's reach, body North is pulled round after it (the feet
     step round).
   * Standing with the look stopped, body North comes round to where she
     looks — the whole reach in 1.3 s (GDM's current catch-up, down from 4 s).
   * Moving, body North turns to the way her legs go.
   * FIRST PERSON: every band where it is to be the same frame (no delay
     chain: GDM found it laggy) — for the first-person camera later.

   TOTL's angles are its own (0 = up the field, clockwise seen from above);
   the rule only uses differences, so it works the same. VISUAL ONLY: the
   game's real aim, movement and shots are never changed by any of this.
   Nothing allocates while the game runs.
   ===================================================================== */

const DEG = Math.PI / 180;

/** GAME TUNING (GDM's numbers). Angles in radians, times in seconds. */
export const TURN = {
  reach: 90 * DEG,
  shares: { shoulders: 0.8, belly: 0.6, upperLegs: 0.4, feet: 0.2 },
  catchUpSeconds: 1.3,
  stillBelow: 20 * DEG,
  lookSmooth: 0.1,
  bandLag: { shoulders: 0.1, belly: 0.18, upperLegs: 0.26, feet: 0.34 },
  headSpeed: 360 * DEG,
  dragSpeed: 240 * DEG,
  moveTurn: 7,
} as const;

export interface TurnInput {
  readonly view: 'first' | 'third';
  /** where she looks (her aim); null = the way she faces */
  readonly look: number | null;
  /** the way her legs go while she moves (TOTL's backpedal already folded in); null standing */
  readonly move: number | null;
  /**
   * v0.3.50: the look is already a smooth, slow turn (turnSmoother.ts): body North may come round WHILE it turns (at
   * its own 1.3 s pace) instead of waiting for it to stop — so the two don't stack into a long delay.
   */
  readonly smooth?: boolean;
}

export function wrapAngle(a: number): number {
  a %= Math.PI * 2;
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
function follow(from: number, to: number, seconds: number, dt: number): number {
  return wrapAngle(from + wrapAngle(to - from) * (1 - Math.exp(-dt / seconds)));
}
function turnToward(from: number, to: number, most: number): number {
  return wrapAngle(from + clamp(wrapAngle(to - from), -most, most));
}

export class BodyTurn {
  base = 0;
  head = 0;
  shoulders = 0;
  belly = 0;
  upperLegs = 0;
  feet = 0;
  private lastLook: number | null = null;
  private lookSpeed = 0;
  private started = false;

  reset(yaw: number): void {
    this.base = this.head = this.shoulders = this.belly = this.upperLegs = this.feet = wrapAngle(yaw);
    this.lastLook = null; this.lookSpeed = 0; this.started = true;
  }

  step(dt: number, input: TurnInput): void {
    if (!this.started) this.reset(input.look ?? input.move ?? 0);
    const reach = TURN.reach, first = input.view === 'first';
    // how fast the look turns: body North only catches up once it has calmed
    if (input.look !== null && this.lastLook !== null && dt > 0) {
      const speed = Math.abs(wrapAngle(input.look - this.lastLook)) / dt;
      this.lookSpeed += (speed - this.lookSpeed) * (1 - Math.exp(-dt / TURN.lookSmooth));
    } else if (input.look === null) this.lookSpeed = 0;
    this.lastLook = input.look;
    const calm = input.smooth ? 1 : 1 - clamp(this.lookSpeed / TURN.stillBelow, 0, 1);

    let headWant: number;
    if (input.move !== null) {
      // MOVING: body North turns to the way her legs go; she looks at her aim within her head's reach
      this.base = wrapAngle(this.base + wrapAngle(input.move - this.base) * (1 - Math.exp(-TURN.moveTurn * dt)));
      headWant = input.look ?? input.move;
    } else headWant = input.look ?? this.base;

    // body North pulled round by her head (standing, or first person): never more than her reach behind
    const behind = wrapAngle(headWant - this.base);
    if (Math.abs(behind) > reach && (first || input.move === null)) {
      const want = headWant - Math.sign(behind) * reach;
      this.base = first ? wrapAngle(want) : turnToward(this.base, want, TURN.dragSpeed * dt);
    }

    // her head: at once in first person, at its own speed in third; never past her reach
    this.head = first ? wrapAngle(headWant) : turnToward(this.head, headWant, TURN.headSpeed * dt);
    this.head = wrapAngle(this.base + clamp(wrapAngle(this.head - this.base), -reach, reach));

    // standing with the look stopped: body North comes round, the whole reach in catchUpSeconds
    if (input.move === null) {
      if (first) this.base = this.head;
      else this.base = turnToward(this.base, this.head, (reach / TURN.catchUpSeconds) * calm * dt);
    }

    // the bands: each its share of her head's turn, each a moment behind the band above (third person)
    const turned = wrapAngle(this.head - this.base), s = TURN.shares, lag = TURN.bandLag;
    if (first) {
      this.shoulders = wrapAngle(this.base + s.shoulders * turned);
      this.belly = wrapAngle(this.base + s.belly * turned);
      this.upperLegs = wrapAngle(this.base + s.upperLegs * turned);
      this.feet = wrapAngle(this.base + s.feet * turned);
    } else {
      this.shoulders = follow(this.shoulders, this.base + s.shoulders * turned, lag.shoulders, dt);
      this.belly = follow(this.belly, this.base + s.belly * turned, lag.belly, dt);
      this.upperLegs = follow(this.upperLegs, this.base + s.upperLegs * turned, lag.upperLegs, dt);
      this.feet = follow(this.feet, this.base + s.feet * turned, lag.feet, dt);
    }
  }
}
