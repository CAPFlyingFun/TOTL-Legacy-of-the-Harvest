/* =====================================================================
   Smooth turning (v0.3.50) — how fast a character's shown direction turns.
   ---------------------------------------------------------------------
   Joshua (2026-12-10): "The head and weapon whip around much too quickly."
     • a full 360° takes 3 s (Developer menu; smaller turns in proportion:
       45° 0.375 s, 90° 0.75 s, 180° 1.5 s — always the short way round)
     • the speed is a smooth hill: slow, medium, fast, medium, slow — a
       sinusoidal ease-in-out, not steps
     • a new direction mid-turn bends the turn already under way: the
       speed it has is kept (no restart from zero), and it slows down
       before it reverses
     • small aiming corrections stay quick (never less than `least` s)

   HOW: each turn is a planned curve from where it is to where it must go,
   over its proportional time: the sinusoid (1 − cos πs)/2, plus a Hermite
   term that carries the speed it already had and fades it out by the end
   (so the speed is continuous when the target moves). When the target
   moves, a new curve is planned from here and now. The curve is a function
   of time, so it looks the same at 30 and 60 frames a second.

   Third person and the AI's turning only; first person stays immediate
   (GDM's lesson: delay there feels laggy). Visual only: the game's own aim
   and shots are not touched here.
   ===================================================================== */

/** Developer setting (saved on this device): seconds for a full 360° turn. */
export const TURN_SMOOTH = { full: loadFull(), least: 0.12 };

function loadFull(): number {
  try { const v = Number(localStorage.getItem('tovl-turn360')); if (Number.isFinite(v) && v >= 0.5 && v <= 10) return v; } catch { /* no storage */ }
  return 3;
}
export function setTurnFull(seconds: number): void {
  TURN_SMOOTH.full = Math.max(0.5, Math.min(10, seconds));
  try { localStorage.setItem('tovl-turn360', String(TURN_SMOOTH.full)); } catch { /* no storage */ }
}

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
function wrap(a: number): number { a %= TAU; if (a > Math.PI) a -= TAU; if (a < -Math.PI) a += TAU; return a; }

export class TurnSmoother {
  /** the direction shown (radians, wrapped) and how fast it turns (rad/s) */
  angle = 0;
  vel = 0;
  private started = false;
  // the turn under way: from p0 (unwrapped) by d over T seconds, starting at speed v0; t seconds in
  private p0 = 0; private d = 0; private v0 = 0; private T = 0; private t = 0;
  /** the target that turn was planned for */
  private aimFor = 0;
  private cur = 0;   // unwrapped current angle

  reset(a: number): void {
    // (v0.3.69: the turn's start too: left where an old turn began, the next step jumped back there — 0 for a new
    //  character — so on the pre-battle screen of a resumed match, facing anywhere but ~0, her aim snapped to 0 every
    //  frame while her shoulders and gun faced the real way: her arms pushed through her body and jittered)
    this.angle = this.cur = this.aimFor = this.p0 = wrap(a);
    this.vel = this.v0 = this.d = 0; this.T = this.t = 0; this.started = true;
  }

  /** One frame: turn toward `target`; returns the shown direction. */
  step(dt: number, target: number): number {
    if (!this.started) { this.reset(target); return this.angle; }
    if (Math.abs(wrap(target - this.aimFor)) > 0.3 * DEG) this.plan(wrap(target));
    this.t = Math.min(this.T, this.t + dt);
    const s = this.T > 0 ? this.t / this.T : 1;
    if (s >= 1) { this.cur = this.p0 + this.d; this.vel = 0; }
    else {
      const h10 = s * s * s - 2 * s * s + s, dh10 = 3 * s * s - 4 * s + 1;
      this.cur = this.p0 + this.d * (1 - Math.cos(Math.PI * s)) / 2 + this.v0 * this.T * h10;
      this.vel = this.d * Math.PI / (2 * this.T) * Math.sin(Math.PI * s) + this.v0 * dh10;
    }
    this.angle = wrap(this.cur);
    return this.angle;
  }

  /** A new turn from here and now to `target`, carrying the speed it has. */
  private plan(target: number): void {
    this.aimFor = target;
    const d = wrap(target - this.cur);
    const k = TURN_SMOOTH.full / TAU;   // seconds per radian
    let T = Math.max(TURN_SMOOTH.least, k * Math.abs(d));
    // going the other way: time to slow down first
    if (this.vel * d < 0) T += Math.abs(this.vel) * k * 0.6;
    // already turning this way fast with little left: a shorter curve, so it doesn't swing past
    else if (Math.abs(this.vel) > 1e-3) T = Math.max(TURN_SMOOTH.least, Math.min(T, (2.2 * Math.abs(d)) / Math.abs(this.vel) + TURN_SMOOTH.least));
    this.p0 = this.cur; this.d = d; this.v0 = this.vel; this.T = T; this.t = 0;
  }
}
