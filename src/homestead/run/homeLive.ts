/* =====================================================================
   homestead/run/homeLive.ts — AURORA'S LIVE BODY AT HOME (v0.3.103).

   Joshua: "Connect live-body behavior to the Homestead, including walking, sitting, lying down, sleeping and household
   interactions"; "Maintain one active live body, with other characters retaining their individually calculated frozen
   shapes"; "only one live female model, the male can keep the frozen body and still have breathing".

   As a match does (render/humanUnits.ts), the Homestead BORROWS the one live body opened at launch (live/liveSession.ts
   warmLiveBody, v0.3.78): a LiveSession with Aurora as its live target. GDM's way (heroine/fast/liveBody.ts: "she
   stands still in there; her real walking is the fast body's own"): the hidden builder body stands still in its room;
   its belly shape, kicks and springs go onto Aurora's drawn HumanCharacter, whatever pose the Homestead lays on her
   after (walking, sitting, lying, asleep under the duvet, eating, the shower, exercise: homeBody.ts `after`), because
   her shape is her points at rest and her kicks are laid on them before her bones move her.

   Until it has given her a reading she wears her shape kept on the device (shapeCache.ts), the frozen look. The FPS
   safety net is the match's own rule (live/fpsGuard.ts). Let go (`close`) when the Homestead is left: the body itself
   goes back to running between matches and is never opened twice.
   ===================================================================== */
import type * as THREE from 'three';
import type { HumanCharacter } from '../../characters/humanCharacter';
import type { LiveSession } from '../../characters/live/liveSession';
import { FpsGuard } from '../../characters/live/fpsGuard';

export class HomeLive {
  /** the borrowed session (null until its code is in, or after closing) */
  session: LiveSession | null = null;
  readonly guard = new FpsGuard();
  private closed = false;

  /** v0.3.104 her kept shape laid on (or found missing): the Homestead waits for it behind its loading screen */
  readonly shaped: Promise<void>;
  constructor(renderer: THREE.WebGLRenderer, readonly ch: HumanCharacter, belly: number, pregnant: boolean) {
    let shaped: () => void = () => {};
    this.shaped = new Promise<void>((r) => { shaped = r; });
    void (async () => {
      // her kept shape at once (the frozen look), then the live body borrowed
      const { keptShape } = await import('../../characters/live/shapeCache');
      const k = await keptShape(belly, pregnant, ch.buildKey);   // (v0.3.103: her kept shape is her build's)
      if (this.closed) return;
      if (k) ch.setLiveShape(k.points, k.normals);
      shaped();
      const { LiveSession } = await import('../../characters/live/liveSession');
      if (this.closed) return;
      this.session = new LiveSession(renderer, [{ ch, belly, pregnant, frozen: false, kept: !!k }]);
    })().catch((e) => console.warn('[homestead] live body', e)).finally(() => shaped());
  }

  /**
   * v0.3.123 AWAKE OR ASLEEP (Task 02.05-B, GDM main.ts LIVE_NEAR / setLiveAwake): always awake while she is the one
   * played; otherwise awake within LIVE_NEAR metres of the one played, asleep past LIVE_NEAR + 0.5. Asleep she is not
   * stepped at all: her shape and her kicks stay just as they were until someone comes near.
   */
  awake = true;

  /** Each frame, before she is drawn: the safety net, the live body stepped (or not), whose kicks she wears. */
  step(dt: number): void {
    this.guard.step(dt, true);
    const s = this.session;
    if (!s) { this.ch.kicksFromLive = false; return; }
    // (asleep: held as she is -- not stepped, and not handed back to run between matches either; her kicks frozen)
    if (!this.awake) { s.step(dt, false, false); return; }
    s.step(dt, true, !this.guard.off);
    this.ch.kicksFromLive = s.ch === this.ch && s.kicksLive;
  }

  /** Her belly or pregnancy changed at home: the live body follows. */
  setLook(belly: number, pregnant: boolean): void { this.session?.setLook(belly, pregnant); }

  /** For the readout: the live body's state, its step's ms, frames a second as the safety net sees them. */
  get text(): string {
    const s = this.session;
    return `live ${!this.awake ? 'asleep (far from the one played)' : s ? s.state : 'opening'}${this.guard.off ? ' (off: FPS)' : ''} · step ${s ? s.stepMs.toFixed(1) : '-'} ms · ${s?.readings ?? 0} readings · guard ${this.guard.fps.toFixed(0)} fps`;
  }

  /** Given back (leaving the Homestead): her shape stays as it is, the body runs between matches again. */
  close(): void {
    this.closed = true;
    this.session?.close(); this.session = null;
    this.ch.kicksFromLive = false;
  }
}
