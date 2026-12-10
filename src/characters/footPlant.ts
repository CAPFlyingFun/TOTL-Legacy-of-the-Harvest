/* =====================================================================
   Planted feet and turning steps (v0.3.51) — after Galaxy Defenders'
   footGround.ts (GDM main v0.2.199), the standing part, adapted to TOTL.
   ---------------------------------------------------------------------
   Joshua (2026-12-10): "the feet didn't copy over so when standing still,
   it looks weird". TOTL's walk / run clips already move her feet while she
   goes; STANDING, her body turned on its middle and her feet swung round
   with it (sliding about 20 cm a second). Now, standing (GDM's rules):

     • A PLANTED FOOT STAYS WHERE IT WAS PUT DOWN, facing the way it landed;
       her leg reaches down to it each frame (hip, knee, ankle).
     • TURNING ON THE SPOT, A STEP AT A TIME: once she has turned 15° from the
       way her feet were set, the foot on the side she turns to steps OUT to
       its side (4 cm) and a little BACK (6 cm), toes turned 15° further
       round; once she has turned 40°, her other foot comes in under its
       shoulder (2 cm back), turned her new way — and again while she turns.
     • A foot more than 15 cm from where her stance puts it, or turned more
       than 55° from her body (an ankle turns only so far), steps home.
     • STILL for 1 s, a foot left out of place is squared up: both end side
       by side, square to her.
     • Each step is lifted 3.5 cm and takes 0.32 s, one foot at a time.
     • Setting off, the clip takes her feet back over 0.15 s; stopping, they
       are planted where they are.

   Visual only. Nothing allocates while the game runs.
   ===================================================================== */
import * as THREE from 'three';

/** GDM's numbers (metres, seconds, radians). */
export const FOOT = {
  turnStepAt: (15 * Math.PI) / 180,
  turnTrailAt: (40 * Math.PI) / 180,
  turnOut: 0.04, turnBack: 0.06, trailBack: 0.02,
  toeOut: (15 * Math.PI) / 180,
  stepSeconds: 0.32, stepHeight: 0.035,
  lockMost: 0.15,   // (GDM standing holds a planted foot well out: its standLockMost)
  faceMost: (55 * Math.PI) / 180,
  turnStill: (3 * Math.PI) / 180,
  settle: 1.0, settleOffset: 0.012,
  blend: 0.15,
};

const wrap = (a: number) => { a %= Math.PI * 2; if (a > Math.PI) a -= Math.PI * 2; if (a < -Math.PI) a += Math.PI * 2; return a; };

export interface FootState {
  planted: boolean;
  /** where it stands (world x, z) and which way it faces (TOTL angle) */
  x: number; z: number; heading: number;
  /** a step under way */
  stepping: boolean; t: number; fx: number; fz: number; fh: number; tx: number; tz: number; th: number;
}

export class FootPlant {
  readonly feet: [FootState, FootState] = [mk(), mk()];   // 0 left, 1 right
  /** how much the plants count (0 moving: the clip's feet; 1 standing) */
  weight = 0;
  /** the body's way when her feet were last set square, and which foot stepped first this turn */
  private setYaw = 0;
  private leadDone = -1;
  private still = 0;
  private lastYaw: number | null = null;
  /** test read-back: steps taken */
  steps = 0;

  release(): void { for (const f of this.feet) { f.planted = false; f.stepping = false; } this.leadDone = -1; this.lastYaw = null; }

  /**
   * One frame. `home[i]` is where her stance (the clip's pose) puts foot i now (world x, z); `yaw` her body's way
   * (TOTL angle); `fwd` / `left` her body's forward and left on the ground (world, unit); `unit` world units a metre.
   * Returns nothing: read `feet` (where to reach each leg to, and the lift) after.
   */
  step(dt: number, standing: boolean, home: readonly [THREE.Vector3, THREE.Vector3], yaw: number, fwd: THREE.Vector3, left: THREE.Vector3, unit: number): void {
    this.weight += ((standing ? 1 : 0) - this.weight) * (1 - Math.exp(-dt / FOOT.blend * 3));
    if (!standing && this.weight < 0.02) { this.release(); this.weight = 0; return; }
    if (!standing) return;   // easing back to the clip: hold the plants while the weight fades
    // first frame standing: plant both where the pose stands them, square
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i];
      if (!f.planted) { f.planted = true; f.x = home[i].x; f.z = home[i].z; f.heading = yaw; f.stepping = false; this.setYaw = yaw; }
    }
    // turning rate → still
    const rate = this.lastYaw === null ? 0 : Math.abs(wrap(yaw - this.lastYaw)) / Math.max(dt, 1e-4);
    this.lastYaw = yaw;
    this.still = rate < FOOT.turnStill ? this.still + dt : 0;

    // steps under way
    let busy = false;
    for (const f of this.feet) if (f.stepping) {
      f.t = Math.min(1, f.t + dt / FOOT.stepSeconds);
      const e = f.t * f.t * (3 - 2 * f.t);
      f.x = f.fx + (f.tx - f.fx) * e; f.z = f.fz + (f.tz - f.fz) * e; f.heading = wrap(f.fh + wrap(f.th - f.fh) * e);
      if (f.t >= 1) f.stepping = false; else busy = true;
    }
    if (busy) return;

    const turned = wrap(yaw - this.setYaw);
    // TOTL angles grow clockwise seen from above = turning to her RIGHT: the right foot (1) leads a right turn
    const lead = turned > 0 ? 1 : 0, trail = 1 - lead;
    const side = (i: number) => (i === 0 ? 1 : -1);   // her left is +left
    const go = (i: number, tx: number, tz: number, th: number) => {
      const f = this.feet[i];
      f.stepping = true; f.t = 0; f.fx = f.x; f.fz = f.z; f.fh = f.heading; f.tx = tx; f.tz = tz; f.th = th; this.steps++;
    };
    const u = unit;
    if (Math.abs(turned) >= FOOT.turnTrailAt && this.leadDone === lead) {
      // the other foot comes in under its shoulder, a little back, square to her new way
      go(trail, home[trail].x - fwd.x * FOOT.trailBack * u, home[trail].z - fwd.z * FOOT.trailBack * u, yaw);
      this.setYaw = yaw; this.leadDone = -1;
      return;
    }
    if (Math.abs(turned) >= FOOT.turnStepAt && this.leadDone !== lead) {
      // the lead foot out to its side and a little back, toes turned further round
      const s = side(lead) * FOOT.turnOut * u;
      go(lead, home[lead].x + left.x * s - fwd.x * FOOT.turnBack * u, home[lead].z + left.z * s - fwd.z * FOOT.turnBack * u, yaw + Math.sign(turned) * FOOT.toeOut);
      this.leadDone = lead;
      return;
    }
    // a foot dragged too far from its home, or turned past what an ankle allows, steps home
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i];
      const off = Math.hypot(f.x - home[i].x, f.z - home[i].z) / u;
      if (off > FOOT.lockMost || Math.abs(wrap(f.heading - yaw)) > FOOT.faceMost) { go(i, home[i].x, home[i].z, yaw); return; }
    }
    // still for a while: square up, one foot at a time
    if (this.still >= FOOT.settle) {
      for (let i = 0; i < 2; i++) {
        const f = this.feet[i];
        const off = Math.hypot(f.x - home[i].x, f.z - home[i].z) / u;
        if (off > FOOT.settleOffset || Math.abs(wrap(f.heading - yaw)) > 0.05) { go(i, home[i].x, home[i].z, yaw); this.setYaw = yaw; this.leadDone = -1; return; }
      }
      this.setYaw = yaw; this.leadDone = -1;
    }
  }

  /** How high a foot is lifted in its step (metres). */
  lift(i: number): number { const f = this.feet[i]; return f.stepping ? Math.sin(Math.PI * f.t) * FOOT.stepHeight : 0; }
}

function mk(): FootState { return { planted: false, x: 0, z: 0, heading: 0, stepping: false, t: 0, fx: 0, fz: 0, fh: 0, tx: 0, tz: 0, th: 0 }; }
