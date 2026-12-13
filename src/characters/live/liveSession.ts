// characters/live/liveSession.ts
// ------------------------------------------------------------
// v0.3.56 (Phase 5) ONE LIVE BODY AT A TIME, and only while it is wanted (an iPhone closes the game on memory).
// v0.3.58 (Joshua: "only the main character … should be live, everyone else would be frozen"; "it runs live only while
// idle and not moving"):
//
//   • ONE hidden Character Builder body, in one room, shapes every pregnant Mary in the match, in turn (`targets`):
//       FROZEN first (the others): her shape read once at her belly (its two settled readings), laid on her, and kept
//         on the device (shapeCache.ts), so the next match takes it from there without opening the builder for her;
//       LIVE last (yours): her shape follows the live body, and her baby's kicks come from it.
//     With no live target (you aren't a pregnant Mary) the room is let go of as soon as the frozen ones are shaped.
//   • YOURS RUNS ONLY WHILE SHE STANDS STILL (`still`, humanUnits.ts): walking or dashing, it waits (her shape kept;
//     the game's own kicks take over: kickSim.ts); and only while the match is played (frozen otherwise).
//   • LET GO completely when no longer needed (the match ends or is left, her look changes who it's for): the room
//     disposed (its page listeners taken off: ccbsRoom.ts), nothing kept but the shapes.
//   • The builder's code itself (ccbs/, a few MB) is only loaded the first time a live body is wanted.
// ------------------------------------------------------------
import type * as THREE from 'three';
import type { HumanCharacter } from '../humanCharacter';
import type { LiveBody } from './liveBody';
import { keepShape } from './shapeCache';

/** How many times a second the live body is stepped while awake. */
export const LIVE_HZ = 20;
/** A target's shape is taken once this many settled readings of it are in (the builder's 0.2 s and 0.9 s readings). */
const READINGS = 2;

export type LiveState = 'opening' | 'awake' | 'frozen' | 'failed' | 'closed';

/** A pregnant Mary shaped by the live body: frozen (shaped once) or live (followed while she stands still). */
export interface LiveTarget {
  ch: HumanCharacter; belly: number; pregnant: boolean; frozen: boolean;
  /** v0.3.58: her shape at this look is already on her (kept on the device): its first readings are the same, so they
   *  aren't laid on again (laying one on stops the page a moment); later ones (her belly changing) are */
  kept?: boolean;
}

export class LiveSession {
  state: LiveState = 'opening';
  /** why it failed (shown in the Developer menu) */
  error = '';
  /** what the room is doing while it opens */
  stage = '';
  /** ms the last step took (eased), seconds it took to open, readings applied (to the live target) */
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
  private borrowing = false;
  private owed = 0;
  /** the targets still to shape (frozen first), the one being shaped, and its readings so far */
  private queue: LiveTarget[];
  private at: LiveTarget | null = null;
  private taken = 0;
  /** your own character (the live target), or null */
  readonly ch: HumanCharacter | null;
  /** her kicks from the live body are on her now (false: the game's own kicks, kickSim.ts) */
  kicksLive = false;

  constructor(renderer: THREE.WebGLRenderer, targets: LiveTarget[]) {
    // (frozen ones first: they're shaped behind the start screen, and the room is then the live one's)
    this.queue = [...targets.filter(t => t.frozen), ...targets.filter(t => !t.frozen)];
    this.ch = targets.find(t => !t.frozen)?.ch ?? null;
    const first = this.queue[0];
    // (v0.3.78: the one live body, opened at launch and kept: warmLiveBody)
    warmLiveBody(renderer, first?.belly ?? 0, first?.pregnant ?? true, (s) => { this.stage = s; })
      .then((body) => {
        if (this.closed) return;
        // (v0.3.103 ONE BORROWER AT A TIME: a match and the Homestead never step her one body together; the one before
        //  is let go -- its character keeps the shape she has, frozen)
        if (holder && holder !== this) holder.close();
        holder = this;
        borrowed++; this.borrowing = true;
        this.body = body; this.openedIn = body.openedIn; this.state = 'frozen';
        this.next();
      })
      .catch((e) => { this.state = 'failed'; this.error = String(e?.message ?? e); });
  }

  /** what is still to come before it's done shaping (for the start screen), '' when nothing is */
  get waiting(): string {
    if (this.closed || this.state === 'failed') return '';
    if (this.state === 'opening') return 'Opening the Character Builder…';
    if (this.at?.frozen || this.queue.some(t => t.frozen)) return 'Shaping the other characters…';
    if (this.at && !this.at.frozen && this.taken < READINGS) return 'Getting the live body ready…';
    return '';
  }

  /** On to the next target (the room set to her look). */
  private next(): void {
    const b = this.body;
    if (!b) return;
    const was = this.at;
    this.at = this.queue.shift() ?? null;
    this.taken = 0;
    if (!this.at) { if (!this.ch) this.close(); return; }   // (no live one: the room is let go of)
    // the room is already in her look (the one before had the same belly): no new readings would come, so she takes
    // that one's shape as it is -- (v0.3.103) only when both have the same build: the shape taken is the drawn one, on
    // her height, width and body shape (characterBuild.ts), so another build's would be the wrong body; she is read
    // afresh instead
    if (was && was !== this.at && was.belly === this.at.belly && was.pregnant === this.at.pregnant && was.ch.liveSkin && this.at.ch.liveSkin && was.ch.buildKey === this.at.ch.buildKey) {
      const sh = was.ch.liveSkin.shape();
      this.at.ch.setLiveShape(sh.points, sh.normals);
      if (this.at.frozen) { this.next(); return; }
      this.taken = READINGS;
    }
    b.setBelly(this.at.belly); b.setPregnant(this.at.pregnant);
    b.readAgain();   // (v0.3.78: the kept live body may already be in her look: no change would read her)
  }

  /** Her belly or pregnancy changed in the game (the live one): the live body follows (once it settles). */
  setLook(belly: number, pregnant: boolean): void {
    const live = this.at && !this.at.frozen ? this.at : null;
    if (live) { live.belly = belly; live.pregnant = pregnant; this.taken = 0; live.kept = false; }
    if (live) { this.body?.setBelly(belly); this.body?.setPregnant(pregnant); }
  }
  /** v0.3.58: another one to shape once (a frozen character's look changed, with no shape kept for it) */
  shapeAlso(t: LiveTarget): void {
    if (this.closed) return;
    const live = this.at && !this.at.frozen ? this.at : null;
    this.queue.unshift(t);
    if (live) { this.queue.push(live); this.next(); }
    else if (!this.at && this.body) this.next();
  }

  /**
   * Each frame. `playing`: the match is being played (or held for its start); `still`: your character stands still and
   * the device keeps up (humanUnits.ts). Frozen targets are shaped whenever it plays; yours runs only while still too.
   */
  step(dt: number, playing: boolean, still: boolean): void {
    const b = this.body, t = this.at;
    if (!b || this.closed || !t) { this.kicksLive = false; return; }
    lastStepAt = performance.now();
    const run = playing && (t.frozen || still);
    const skin = t.ch.liveSkin;
    if (!run || !skin) {
      if (this.state === 'awake') this.state = 'frozen';
      this.kicksLive = false;
      return;
    }
    this.state = 'awake';
    // (at most LIVE_HZ steps a second: a step of the builder's whole room took 30-50 ms on the test machine, too much
    //  for every frame; her kicks and springs are slow enough for this)
    this.owed += dt;
    if (this.owed < 1 / LIVE_HZ) return;
    const step = Math.min(this.owed, 0.1); this.owed = 0;
    this.stepMs += (b.step(step) - this.stepMs) / 10;
    const shape = b.takeShape();
    if (shape) {
      if (!(t.kept && this.taken < READINGS)) t.ch.applyLive(shape, b.pointsAtBase, b.weightsAtBase);
      this.taken++;
      if (!t.frozen) { this.readings++; this.last = { ...shape, points: shape.points.slice() }; }
      if (this.taken === READINGS) {
        if (!t.kept) void keepShape(t.belly, t.pregnant, t.ch.liveSkin!.shape(), t.ch.buildKey);
        if (t.frozen) { this.next(); return; }
      }
    }
    // (her baby's kicks from the live body: yours only; a frozen one has the game's own)
    if (!t.frozen) { skin.setKicks(b.kickAt, b.kickDir); this.kicksLive = true; }
  }

  /** How many kicks show on her now. */
  kicking(): number { return this.body?.kicking() ?? 0; }

  /** Let it go completely. */
  close(): void {
    if (this.closed) return;
    this.closed = true; this.state = 'closed'; this.kicksLive = false;
    this.body = null;   // (v0.3.78: the live body itself is kept open for the next match: warmLiveBody)
    if (this.borrowing) { this.borrowing = false; borrowed--; }   // (back to running between matches)
    if (holder === this) holder = null;
  }
}

/** v0.3.103 the session borrowing her live body now (a match's or the Homestead's), or null */
let holder: LiveSession | null = null;
/** (tests, the Developer menu) how many live bodies were opened (one, ever, unless it failed), how many borrow it now,
 *  and how many steps it has had in the background (between matches, or while its borrower draws no one) */
export const liveStats = { opened: 0, background: 0, get borrowed(): number { return borrowed; }, get holder(): LiveSession | null { return holder; } };



/**
 * v0.3.78 (Joshua: "turn live on at the beginning (first game launch and always run in the background)"): her live body
 * opens once, when the game starts, and is kept for every match after (a match's LiveSession borrows it); the FPS
 * safety net still turns it off in a match when the device can't keep up (humanUnits.ts fpsGuard).
 */
let shared: Promise<LiveBody> | null = null;
let sharedStage = '';
const stageWatchers = new Set<(s: string) => void>();
export function warmLiveBody(renderer: THREE.WebGLRenderer, belly = 0, pregnant = true, onStage?: (s: string) => void): Promise<LiveBody> {
  if (onStage) { stageWatchers.add(onStage); if (sharedStage) onStage(sharedStage); }
  if (!shared) {
    liveStats.opened++;
    shared = import('./liveBody').then((m) => m.openLiveBody(renderer, belly, pregnant, (s) => { sharedStage = s; for (const w of stageWatchers) w(s); }));
    shared.catch(() => { shared = null; });   // (failed: tried again by the next match)
    void shared.finally(() => stageWatchers.clear());
    void shared.then(runBetweenMatches, () => { /* (failed) */ });
  }
  return shared;
}

/**
 * v0.3.78 (Joshua: "I want Live to run across menu and games"): between matches (menus, loading, results) nobody
 * borrows her live body, so it is stepped here, LIVE_HZ times a second, her baby and springs going on as in a match;
 * its readings are let go (a match reads its own once it borrows it). Not while the page is hidden.
 */
let borrowed = 0;
/** v0.3.103 when the borrower last stepped her (a match on its results screen keeps her borrowed but draws no one) */
let lastStepAt = 0;
/** v0.3.103 a borrower that hasn't stepped her for this long (ms) is not drawing her: she runs here meanwhile */
const IDLE_BORROWER_MS = 1500;
function runBetweenMatches(body: LiveBody): void {
  let last = performance.now(), owed = 0;
  const tick = (now: number) => {
    const dt = Math.min(0.25, (now - last) / 1000); last = now;
    if ((!borrowed || now - lastStepAt > IDLE_BORROWER_MS) && !document.hidden) {
      owed += dt;
      if (owed >= 1 / LIVE_HZ) { body.step(Math.min(owed, 0.1)); body.takeShape(); owed = 0; liveStats.background++; }
    } else owed = 0;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
