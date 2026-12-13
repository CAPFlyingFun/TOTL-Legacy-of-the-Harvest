/* =====================================================================
   moveStick.ts — v0.3.98: Galaxy Defenders' MOVE stick, ported as it is
   (GDM main Game/src/ui/hud.ts: the MOVE stick, `wireStick`, the five
   rings, `makePaceArc`, `makeLockLane`, `laneAt`, `setPace`, `showLane`,
   `setPaceCap`; Game/src/input/controls.ts: the lock's `autoRun` and its
   cancel; hud.css: the stick's, rings', curve's and lane's look).

   Joshua, 2026-12-12: "port over the same joystick, speed control for
   manual, and system... Everything exactly as GDM, no deviations."

   Built inside TOTL's own #joystick element, so TOTL's control layout
   (Edit controls) still places and sizes it. TOTL's own: the stick's push
   is read by game.ts as TOTL's sticks always were (x right, y DOWN the
   screen, -1..1), and the lock reads as a push straight up.
   ===================================================================== */
import { PACE_TUNING } from '../input/pace';
import './moveStick.css';

/**
 * The MOVE stick's travel: 100 pixels from its middle to its edge, so each of its five rings is 20 pixels deep
 * (Joshua, 2026-11-17: "every 20 pixels is 1/5"). moveStick.css draws the stick to match (.gd-walk-stick).
 */
const MOVE_TRAVEL = 100;

/** v0.3.98 TOTL shows GDM's stick at this share of its size (Joshua: "about 60% smaller"). GAME TUNING. */
const STICK_SHOWN = 0.4;

/** The top pace's four choices, slowest first (input/pace.ts PACES). */
const PACE_CAP_NAMES = ['WALK', 'JOG', 'RUN', 'SPRINT'] as const;
/**
 * THE TOP PACE'S CURVE OVER THE MOVE STICK (GDM v0.2.169/170; GAME TUNING). Measured in px at the stick's own size
 * (200 px across, its middle at 0, 0), angles in degrees round its middle (0 to its right, 90 straight up, going round
 * to the left). inner/outer: the band's edges from the stick's middle; from/to: where the band begins and ends; gap:
 * the space between two sections; share: each section's share of the band, by its word's length.
 */
const PACE_ARC = { inner: 106, outer: 146, from: 77, to: -45, gap: 2.5, share: [6, 5, 5, 8] } as const;
/** The stick's own size the curve is measured at, px. */
const PACE_ARC_STICK = 200;
/** The picture's half-size, px at that size: it reaches the band's outer edge with a little to spare. */
const PACE_ARC_HALF = 150;
/**
 * THE LOCK'S LANE (GDM v0.2.170; TRADDOMIUM's first version): push the MOVE stick up PAST ITS RIM and a lane of
 * chevrons rises from its top with a 🔒 at its end; let go ON the lock and she runs ahead by herself. Distances in the
 * stick's own radius. GAME TUNING.
 */
const LOCK_LANE = { from: 1.1, lock: 1.55, cone: 35 } as const;
/**
 * How far ahead or back the stick must be pushed to take her back from the lock, 0..1 (and more ahead or back than to
 * the side). GDM controls.ts AUTO_RUN_CANCEL (TRADDOMIUM's own number).
 */
const AUTO_RUN_CANCEL = 0.45;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent: HTMLElement, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  if (text) e.textContent = text;
  parent.appendChild(e);
  return e;
}

function makeLockLane(stick: HTMLElement): { lane: HTMLElement; chevrons: HTMLElement[] } {
  const lane = element('div', 'gd-lock-lane', stick);
  element('span', 'gd-lock-lane-lock', lane, '🔒');
  const chevrons = [0, 1, 2].map(() => element('span', 'gd-lock-lane-chevron', lane, '▲'));
  return { lane, chevrons };
}

/** Where a thumb is in the lock's lane, in the stick's own radii (x right, y UP): 'none', 'arming' or 'ready'. */
function laneAt(x: number, y: number): 'none' | 'arming' | 'ready' {
  const reach = Math.hypot(x, y);
  if (reach < LOCK_LANE.from) return 'none';
  if (y / reach < Math.cos((LOCK_LANE.cone * Math.PI) / 180)) return 'none';
  return reach >= LOCK_LANE.lock ? 'ready' : 'arming';
}

function arcPoint(radius: number, degrees: number): string {
  const a = (degrees * Math.PI) / 180;
  return `${(radius * Math.cos(a)).toFixed(2)} ${(-radius * Math.sin(a)).toFixed(2)}`;
}

function makePaceArc(stick: HTMLElement): { arc: SVGSVGElement; sections: SVGGElement[] } {
  const SVG = 'http://www.w3.org/2000/svg';
  const arc = document.createElementNS(SVG, 'svg');
  arc.setAttribute('class', 'gd-pace-arc');
  arc.setAttribute('viewBox', `${-PACE_ARC_HALF} ${-PACE_ARC_HALF} ${PACE_ARC_HALF * 2} ${PACE_ARC_HALF * 2}`);
  arc.style.setProperty('--arc-size', `${((PACE_ARC_HALF * 2) / PACE_ARC_STICK) * 100}%`);
  arc.style.setProperty('--arc-at', `${(-(PACE_ARC_HALF * 2 - PACE_ARC_STICK) / 2 / PACE_ARC_STICK) * 100}%`);
  const { inner, outer, from, to, gap, share } = PACE_ARC;
  const middle = (inner + outer) / 2;
  const total = share.reduce((a, b) => a + b, 0);
  const room = from - to - gap * (share.length - 1);
  let start = from;
  const sections = PACE_CAP_NAMES.map((name, i) => {
    const end = start - (room * share[i]) / total;
    const g = document.createElementNS(SVG, 'g');
    g.setAttribute('class', 'gd-pace-seg');
    const shape = document.createElementNS(SVG, 'path');
    shape.setAttribute('class', 'gd-pace-seg-shape');
    shape.setAttribute('d', `M${arcPoint(outer, start)} A${outer} ${outer} 0 0 1 ${arcPoint(outer, end)} L${arcPoint(inner, end)} A${inner} ${inner} 0 0 0 ${arcPoint(inner, start)} Z`);
    g.appendChild(shape);
    const id = `gd-pace-arc-${i}`;
    const line = document.createElementNS(SVG, 'path');
    line.setAttribute('id', id);
    line.setAttribute('d', `M${arcPoint(middle, start)} A${middle} ${middle} 0 0 1 ${arcPoint(middle, end)}`);
    line.setAttribute('fill', 'none');
    g.appendChild(line);
    const text = document.createElementNS(SVG, 'text');
    text.setAttribute('class', 'gd-pace-seg-text');
    text.setAttribute('dy', '0.35em');
    const along = document.createElementNS(SVG, 'textPath');
    along.setAttribute('href', `#${id}`);
    along.setAttribute('startOffset', '50%');
    along.setAttribute('text-anchor', 'middle');
    along.textContent = name;
    text.appendChild(along);
    g.appendChild(text);
    arc.appendChild(g);
    start = end - gap;
    return g;
  });
  stick.appendChild(arc);
  return { arc, sections };
}

/** GDM hud.ts SAME_TAP_MS: a phone's click after a tap already answered is ignored for this long */
const SAME_TAP_MS = 700;
/** GDM hud.ts `tapButton`: answered on pointerdown (a second finger's tap is never a click), a keyboard click too. */
function tapButton(button: HTMLElement | SVGElement, tap: () => void): void {
  let answeredAt = -Infinity;
  button.addEventListener('pointerdown', (e) => {
    const event = e as PointerEvent;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    answeredAt = performance.now();
    tap();
  });
  button.addEventListener('click', (e) => {
    const event = e as MouseEvent;
    if (event.detail === 0 && performance.now() - answeredAt > SAME_TAP_MS) tap();
  });
}

/** The top pace chosen, kept on this device (GDM `gdm.paceCap`: 1 walk .. 4 sprint, 4 at first). */
const PACE_CAP_KEY = 'totl-pace-cap';

export class MoveStick {
  /** The stick's push, -1..1: x right, y DOWN the screen (TOTL's sticks). 0, 0 let go. */
  stickX = 0;
  stickY = 0;
  /** THE LOCK (GDM Controls `autoRun`): she runs ahead by herself, as if the stick were held full forward. */
  autoRun = false;
  /** The top pace chosen (1 walk .. 4 sprint). */
  paceCap = 4;
  private readonly rings: HTMLElement[];
  private readonly arc: SVGSVGElement;
  private readonly capOptions: SVGGElement[];
  private readonly lane: HTMLElement;
  private readonly knob: HTMLElement;
  private moveHeld = false;
  private laneNow: 'none' | 'arming' | 'ready' = 'none';
  private shownPace = '';
  private shownRing = -1;
  private shownLocked = false;

  private readonly stick: HTMLElement;
  /**
   * @param holder TOTL's #joystick: it keeps its place in TOTL's layout, STICK_SHOWN of GDM's size (Joshua, 2026-12-12:
   *   "way too big... about 60% smaller"); GDM's stick is drawn inside it at its own 200 px and scaled down to fit, so
   *   every ring, the curve and the lane keep GDM's proportions and a full push is still its rim
   */
  constructor(holder: HTMLElement) {
    try { const v = Number(localStorage.getItem(PACE_CAP_KEY)); if (v >= 1 && v <= 4) this.paceCap = Math.round(v); } catch { /* (no storage: 4) */ }
    holder.replaceChildren();
    holder.classList.add('gd-move-holder');
    holder.style.setProperty('--gd-shown', String(STICK_SHOWN));
    const stick = this.stick = element('div', 'gd-stick gd-walk-stick', holder);
    element('span', 'gd-stick-label', stick, 'MOVE');
    // THE FIVE RINGS (input/pace.ts): four circles, one where each ring begins
    this.rings = PACE_TUNING.ringsFrom.map((from) => {
      const ring = element('div', 'gd-stick-ring', stick);
      const across = from * MOVE_TRAVEL * 2;
      ring.style.width = ring.style.height = `${across}px`;
      ring.style.margin = `${-across / 2}px 0 0 ${-across / 2}px`;
      return ring;
    });
    // THE TOP PACE, a curve over the stick: the one chosen lit gold, the pace she is at ringed teal
    const pa = makePaceArc(stick);
    this.arc = pa.arc;
    this.capOptions = pa.sections.map((section, i) => {
      // (a section is inside the stick: its touch must not ALSO grab the stick and move her)
      section.addEventListener('pointerdown', (event) => event.stopPropagation());
      tapButton(section, () => this.setPaceCap(i + 1));
      return section;
    });
    this.setPaceCap(this.paceCap);
    this.lane = makeLockLane(stick).lane;
    this.knob = element('div', 'gd-stick-knob', stick);
    this.wire();
  }

  /** GDM hud.ts `wireStick` (the MOVE stick's, with its lock lane hooks). */
  private wire(): void {
    const stick = this.stick, knob = this.knob, travel = MOVE_TRAVEL;
    const release = () => {
      knob.style.transform = '';
      this.stickX = 0; this.stickY = 0;
      this.moveHeld = false;
      if (this.laneNow === 'ready') this.autoRun = true;
      this.showLane('none');
      this.shownLocked = !this.autoRun;
    };
    const move = (event: PointerEvent) => {
      const box = stick.getBoundingClientRect();
      // (a stick made bigger or smaller in Edit controls: measured in its OWN size, so its rim is a full push)
      const scale = box.width / Math.max(1, stick.offsetWidth) || 1;
      let dx = (event.clientX - (box.left + box.width / 2)) / scale;
      let dy = (event.clientY - (box.top + box.height / 2)) / scale;
      this.moveHeld = true;
      this.showLane(laneAt(dx / travel, -dy / travel));
      const length = Math.hypot(dx, dy);
      if (length > travel) { dx *= travel / length; dy *= travel / length; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.stickX = dx / travel; this.stickY = dy / travel;
    };
    // (stopped here: TOTL's #joystick around it has its own pointer handling, which would take the thumb from it)
    stick.addEventListener('pointerdown', (event) => { event.stopPropagation(); stick.setPointerCapture(event.pointerId); move(event); event.preventDefault(); });
    stick.addEventListener('pointermove', (event) => { if (stick.hasPointerCapture(event.pointerId) && !stick.hidden) move(event); });
    stick.addEventListener('pointerup', release);
    stick.addEventListener('pointercancel', release);
    stick.addEventListener('lostpointercapture', release);
  }

  /**
   * The push to move by this frame (GDM Controls `sample`, the MOVE stick's part), x right and y down the screen:
   * locked, a clear push ahead or back (or a key) takes her back by hand; otherwise full ahead, nothing aside.
   */
  sample(keyX: number, keyY: number): { x: number; y: number } {
    let sx = this.stickX, sy = this.stickY;
    const far = Math.hypot(sx, sy);
    if (far > 1) { sx /= far; sy /= far; }
    let x = Math.max(-1, Math.min(1, sx + keyX)), y = Math.max(-1, Math.min(1, sy + keyY));
    if (this.autoRun) {
      if ((Math.abs(sy) > AUTO_RUN_CANCEL && Math.abs(sy) > Math.abs(sx)) || keyY !== 0) this.autoRun = false;
      else { x = 0; y = -1; }
    }
    return { x, y };
  }

  /** Show her pace on the stick: the pace she is at ringed in the curve, and which ring the thumb is in. */
  setPace(name: string, ring: number): void {
    if (name !== this.shownPace) {
      this.shownPace = name;
      const now = PACE_CAP_NAMES.findIndex((n) => n === name.toUpperCase());
      this.capOptions.forEach((option, k) => option.classList.toggle('is-now', k === now));
      this.arc.classList.toggle('is-winded', name.toUpperCase() === 'WINDED');
    }
    const locked = this.autoRun;
    if (locked !== this.shownLocked) {
      this.shownLocked = locked;
      this.lane.classList.toggle('is-locked', locked);
      this.stick.classList.toggle('is-locked', locked);
      if (!this.moveHeld) this.knob.style.transform = locked ? `translate(0px, ${-MOVE_TRAVEL * 0.72}px)` : '';
    }
    if (ring !== this.shownRing) {
      this.shownRing = ring;
      this.rings.forEach((circle, k) => circle.classList.toggle('is-on', k === ring - 1));
    }
  }

  private showLane(where: 'none' | 'arming' | 'ready'): void {
    if (where === this.laneNow) return;
    this.laneNow = where;
    this.lane.classList.toggle('is-arming', where === 'arming');
    this.lane.classList.toggle('is-ready', where === 'ready');
  }

  /** Light the top pace chosen (1 walk .. 4 sprint), and keep it. */
  setPaceCap(cap: number): void {
    this.paceCap = Math.max(1, Math.min(4, Math.round(cap)));
    try { localStorage.setItem(PACE_CAP_KEY, String(this.paceCap)); } catch { /* (kept for this match only) */ }
    this.capOptions.forEach((option, k) => option.classList.toggle('is-on', k === this.paceCap - 1));
  }

  /** Let go (the match ended, the view changed): no push, no lock. */
  reset(): void { this.stickX = 0; this.stickY = 0; this.autoRun = false; this.knob.style.transform = ''; this.showLane('none'); }
}
