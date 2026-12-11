// characters/live/liveSession.ts
// ------------------------------------------------------------
// v0.3.56 (Phase 5) ONE LIVE BODY AT A TIME, and only while it is wanted (an iPhone closes the game on memory).
//
//   • ONE awake: a live body is about 200 MB while it runs. TOTL gives it to the character you play when she is a
//     pregnant woman (otherwise the other competitor, if she is); every other pregnant woman is the light model.
//   • FROZEN (no work a frame) whenever the match isn't running: at its start, on a win or a loss, while paused, off
//     the battle screen (humanUnits.ts passes `running`).
//   • LET GO completely when it is no longer needed (the match ends or is left, her pregnancy is turned off, another
//     character is chosen): the room disposed (its page listeners taken off: ccbsRoom.ts), nothing kept. The next time
//     it opens again from the files kept on the device (the service worker's `ccbs-files-v<version>` cache).
//   • The builder's code itself (ccbs/, a few MB) is only loaded the first time a live body is wanted.
// ------------------------------------------------------------
import type * as THREE from 'three';
import type { HumanCharacter } from '../humanCharacter';
import type { LiveBody } from './liveBody';

/** How many times a second the live body is stepped while awake. */
export const LIVE_HZ = 20;

export type LiveState = 'opening' | 'awake' | 'frozen' | 'failed' | 'closed';

export class LiveSession {
  state: LiveState = 'opening';
  /** why it failed (shown in the Developer menu) */
  error = '';
  /** what the room is doing while it opens */
  stage = '';
  /** ms the last step took (eased), seconds it took to open, readings applied */
  stepMs = 0;
  openedIn = 0;
  readings = 0;
  private body: LiveBody | null = null;
  /** the last reading applied (for tests and the Developer menu) */
  last: import('./liveBody').LiveShape | null = null;
  get pointsAtBase(): Float32Array | null { return this.body?.pointsAtBase ?? null; }
  get weightsAtBase(): Readonly<Record<string, number>> | null { return this.body?.weightsAtBase ?? null; }
  /** (tests) the builder's shader moves now */
  shaderMoves(): Float32Array | null { return this.body?.shaderMoves() ?? null; }
  /** (tests) the builder's game-skin weights at a belly */
  gameWeights(b: number): Record<string, number> | null { return this.body?.gameWeights(b) ?? null; }
  /** (tests) the hidden room's scene */
  get roomScene(): THREE.Scene | null { return this.body?.roomScene ?? null; }
  private closed = false;
  private owed = 0;
  private belly: number;
  private pregnant: boolean;

  constructor(readonly ch: HumanCharacter, renderer: THREE.WebGLRenderer, belly: number, pregnant: boolean) {
    this.belly = belly; this.pregnant = pregnant;
    // (the builder's code, loaded now: only a live body needs it)
    import('./liveBody').then((m) => m.openLiveBody(renderer, belly, pregnant, (s) => { this.stage = s; }))
      .then((body) => {
        if (this.closed) { body.dispose(); return; }
        this.body = body; this.openedIn = body.openedIn; this.state = 'frozen';
        body.setBelly(this.belly); body.setPregnant(this.pregnant);
      })
      .catch((e) => { this.state = 'failed'; this.error = String(e?.message ?? e); });
  }

  /** Her belly or pregnancy changed in the game: the live body follows (once it settles). */
  setLook(belly: number, pregnant: boolean): void {
    this.belly = belly; this.pregnant = pregnant;
    this.body?.setBelly(belly); this.body?.setPregnant(pregnant);
  }

  /** Each frame. `running`: the match is being played (otherwise frozen: no work at all). */
  step(dt: number, running: boolean): void {
    const b = this.body, skin = this.ch.liveSkin;
    if (!b || !skin || this.closed) return;
    if (!running) { if (this.state === 'awake') { this.state = 'frozen'; skin.setKicks(null, null); } return; }
    this.state = 'awake';
    // (at most LIVE_HZ steps a second: a step of the builder's whole room took 30-50 ms on the test machine, too much
    //  for every frame; her kicks and springs are slow enough for this)
    this.owed += dt;
    if (this.owed < 1 / LIVE_HZ) return;
    const step = Math.min(this.owed, 0.1); this.owed = 0;
    this.stepMs += (b.step(step) - this.stepMs) / 10;
    const shape = b.takeShape();
    if (shape) { this.ch.applyLive(shape, b.pointsAtBase, b.weightsAtBase, (P, N) => b.link(P, N)); this.readings++; this.last = { ...shape, points: shape.points.slice() }; }
    skin.setKicks(b.kickAt, b.kickDir);
  }

  /** How many kicks show on her now. */
  kicking(): number { return this.body?.kicking() ?? 0; }

  /** Let it go completely. */
  close(): void {
    if (this.closed) return;
    this.closed = true; this.state = 'closed';
    this.body?.dispose(); this.body = null;
    this.ch.liveSkin?.setKicks(null, null);
  }
}
