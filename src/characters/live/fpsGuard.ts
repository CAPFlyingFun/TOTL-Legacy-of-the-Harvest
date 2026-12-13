// characters/live/fpsGuard.ts
// v0.3.103 the live body's FPS safety net, one rule for a match (render/humanUnits.ts) and the Homestead
// (homestead/run/homeLive.ts); kept apart from liveSession.ts so the arena's code needs none of the live code to use it.
/**
 * v0.3.58 FPS SAFETY NET (Joshua), v0.3.103 shared by a match (humanUnits.ts) and the Homestead: the live body is
 * switched off quietly when the frames drop below 25 a second for more than 3 s, and back on once they're above 30 for
 * more than 5 s. (Only while it counts: `on`; the frames are measured eased, so one slow frame doesn't count.)
 */
export class FpsGuard {
  /** true: the live body is off for now */
  off = false;
  fps = 60;
  private lowFor = 0; private goodFor = 0;
  step(dt: number, on: boolean): void {
    if (!on || dt <= 0 || (globalThis as { __TOTL_NO_FPS_GUARD__?: boolean }).__TOTL_NO_FPS_GUARD__) { this.lowFor = this.goodFor = 0; return; }
    this.fps += (Math.min(120, 1 / dt) - this.fps) * Math.min(1, dt * 2);
    if (!this.off) { this.lowFor = this.fps < 25 ? this.lowFor + dt : 0; if (this.lowFor > 3) { this.off = true; this.goodFor = 0; } }
    else { this.goodFor = this.fps > 30 ? this.goodFor + dt : 0; if (this.goodFor > 5) { this.off = false; this.lowFor = 0; } }
  }
}