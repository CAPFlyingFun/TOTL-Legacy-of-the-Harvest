// ============================================================================
// thoughtBubble.ts -- A THOUGHT BUBBLE over someone: what their brain is thinking.
//
// Joshua, 2026-11-21: "maybe draw over John his state of mind 🧠 that way I can know what it's 'Thinking' and if it's
// working." A small dark card with a tail, drawn over the head of whoever is NOT being played (npc/thoughts.ts writes
// its lines). Settings -> TEST TOOLS -> AI thoughts: Show, COMPACT (v0.2.184, Joshua 2026-11-28: "a smaller/compressed
// chat/thought bubble": smaller letters, two lines, `setCompact`) or Hide (`gdm.npcThoughts`, `?thoughts=compact|off`).
// EACH PERSON HAS THEIR OWN BUBBLE (v0.2.207; Joshua, 2026-12-13): a TAP on someone, or T with the mouse over them on a
// computer, shows or hides theirs, and T anywhere else everyone's (main.ts `characterAt`, `flipThoughts`).
//
// How it is drawn: it is a plain page element (not part of the 3D scene, so it costs nearly nothing), moved every
// frame to where their head is on screen. Each frame main.ts gives it a point in the world (just above their head);
// that point is turned into screen pixels with the camera, the same way the 3D picture is made:
//   1. into the camera's own space: if it is BEHIND the camera, they are not in view;
//   2. projected: -1..1 across and up the screen, then into pixels of the game's area.
// ALWAYS OVER THEM, AND ONLY WHILE THEY ARE IN VIEW (v0.2.207; Joshua, 2026-12-13: "always float over the character and
// if out of camera view, not show"): while their head is on the screen the bubble sits over it, its tail pointing at
// them, kept just inside the screen's edges so its words can be read; off the screen (to the side, behind the camera,
// or very far) it is HIDDEN. (Before, it was kept above 55 % of the screen's height and, out of view, DOCKED at the top
// middle with an arrow their way; two docked bubbles would have sat on each other.)
// It never takes a touch, and it sits UNDER every control (it is put in before the HUD), so near the bottom of the
// screen the sticks and buttons are drawn over it and still work.
// Its words are written 10 times a second (writing page text every frame would cost more than it shows).
// ============================================================================
import * as THREE from 'three';
import './thoughtBubble.css';

/** How often its words are rewritten, seconds. */
const WORDS_EVERY = 0.1;
/** Space kept from the screen's edges, pixels. */
const EDGE = 6;
/** Past this far from the camera, metres, it is hidden (they are only a few pixels tall: there is no head to point at). */
const FARTHEST = 80;

export class ThoughtBubble {
  private readonly card: HTMLDivElement;
  private readonly text: HTMLPreElement;
  private readonly point = new THREE.Vector3();
  private shownText = '';
  private sinceWords = WORDS_EVERY;
  private shown = false;
  private lastX = NaN;
  private lastY = NaN;

  /**
   * @param host  the game's UI layer (#ui): the bubble is put in FIRST, so the HUD made after it draws over it
   */
  constructor(private readonly host: HTMLElement, onMode?: () => void) {
    this.card = document.createElement('div');
    this.card.className = 'gd-thought';
    this.card.hidden = true;
    // v0.3.108 (Joshua: "add auto/manual to their thought bubble"): a chip at its top, the one part of the bubble that
    //   takes a touch -- 🎮 Manual (you play them) or 🤖 Auto (they live by their mind); a tap switches it
    if (onMode) {
      this.chip = document.createElement('button');
      this.chip.type = 'button';
      this.chip.className = 'gd-thought-mode';
      this.chip.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); onMode(); });
      this.card.appendChild(this.chip);
    }
    this.text = document.createElement('pre');
    this.card.appendChild(this.text);
    host.prepend(this.card);
  }

  private chip: HTMLButtonElement | null = null;
  private chipAuto: boolean | null = null;
  /** v0.3.108 the chip: 🤖 Auto (they live by their mind) or 🎮 Manual (played by you) */
  setMode(auto: boolean): void {
    if (!this.chip || this.chipAuto === auto) return;
    this.chipAuto = auto;
    this.chip.textContent = auto ? '🤖 Auto' : '🎮 Manual';
    this.chip.classList.toggle('is-auto', auto);
    this.lastX = NaN;
  }

  /** COMPACT (Settings -> AI thoughts -> Compact): smaller letters and a narrower card (thoughtBubble.css). */
  setCompact(on: boolean): void {
    if (this.card.classList.contains('is-compact') === on) return;
    this.card.classList.toggle('is-compact', on);
    this.shownText = '';           // (its words written again at once, and it is placed again for its new size)
    this.sinceWords = WORDS_EVERY;
    this.lastX = NaN;
  }

  /** Hide it (they are played, their thoughts are hidden, or they are out of view). */
  hide(): void {
    if (!this.shown) return;
    this.card.hidden = true;
    this.shown = false;
  }

  /**
   * Show it over a point in the world (just above their head), with these lines, if that point is in view; hide it if
   * not. Call once a frame, after the camera has moved for the frame.
   * @param dt      seconds since the last frame (for writing its words 10 times a second)
   * @param camera  the camera the game is drawn with
   * @param at      the world point the bubble's tail points at
   * @param words   its lines (only asked for when they are about to be written: `() => thoughtLines(...)`)
   */
  update(dt: number, camera: THREE.Camera, at: THREE.Vector3, words: () => readonly string[]): void {
    // 1. INTO THE CAMERA'S SPACE (x to the right, y up, the camera looking down -z): behind the camera or too far, not
    //    in view
    const p = this.point.copy(at).applyMatrix4(camera.matrixWorldInverse);
    if (p.z > -0.05 || -p.z > FARTHEST) { this.hide(); return; }
    // 2. ONTO THE SCREEN: -1..1 across and up, then pixels of the game's area (a perspective divide follows:
    //    applyMatrix4 does it for a Vector3). Off the screen: not in view.
    p.applyMatrix4(camera.projectionMatrix);
    const width = this.host.clientWidth, height = this.host.clientHeight;
    let x = (p.x + 1) / 2 * width;
    let y = (1 - p.y) / 2 * height;
    if (!(x >= 0 && x <= width && y >= 0 && y <= height)) { this.hide(); return; }
    // (its words first, so its size is right for keeping it on screen)
    this.sinceWords += dt;
    if (this.sinceWords >= WORDS_EVERY || !this.shown) {
      this.sinceWords = 0;
      const text = words().join('\n');
      if (text !== this.shownText) { this.text.textContent = text; this.shownText = text; }
    }
    if (!this.shown) { this.card.hidden = false; this.shown = true; this.lastX = NaN; }
    // 3. WHERE IT GOES: over their head (its tail is at its bottom middle), kept just inside the screen's sides and top
    //    so its words can be read
    const w = this.card.offsetWidth, h = this.card.offsetHeight;
    x = Math.min(width - EDGE - w / 2, Math.max(EDGE + w / 2, x));
    y = Math.max(EDGE + h, y);
    // (moved only when it has moved half a pixel: a page element moved for nothing still costs a layout)
    if (Math.abs(x - this.lastX) < 0.5 && Math.abs(y - this.lastY) < 0.5) return;
    this.lastX = x;
    this.lastY = y;
    this.card.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
  }
}
