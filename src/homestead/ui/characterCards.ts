// ============================================================================================================
// characterCards.ts -- v0.3.109 THE CHARACTER CARDS (Joshua, 2026-12-14: "real little profile pictures of both of
// them that automatically update like the pre-battle loading game screen and other games (basically a character
// card) so you select one or both and can assign it tasks").
//
// One card per person: a live head-and-shoulders picture (drawn by the run, homesteadRun.ts `drawPortrait`, about
// once a second), their name, the 🎮 Manual / 🤖 Auto chip, what they are doing, and four meters shaped as what they
// measure (food, water, bathroom, energy: each fills and empties), and an ℹ️ that shows or hides their thought bubble (v0.3.109: what it tells, on ask). A tap on the card selects it (a gold edge); a tap on the other selects both; a tap on a selected
// card lets it go. With a card selected, a tap on the floor walks them there and a tap on a thing offers what can be
// done with it (homesteadRun.ts `assignTap`).
//
// Only the cards take touches (the holder lets them through to the picture), each acts on the touch going down.
// ============================================================================================================

export interface CardEvents {
  /** the card tapped: selected, or let go */
  select(name: string): void;
  /** its 🎮 / 🤖 chip tapped (homesteadRun.ts `modeTap`) */
  mode(name: string): void;
  /** its ℹ️ tapped: their thoughts shown or hidden (what the thought bubble tells, on ask) */
  info(name: string): void;
}

/** What a card shows (written only when it changed: a page element written for nothing still costs a layout). */
export interface CardState {
  doing: string;
  auto: boolean;
  selected: boolean;
  /** their thoughts shown (the ℹ️ lit) */
  info: boolean;
  /** 0..1 each: how full (food, water, energy) or how urgent (bathroom) */
  food: number;
  water: number;
  bathroom: number;
  energy: number;
}

interface Card {
  el: HTMLDivElement;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  chip: HTMLButtonElement;
  info: HTMLButtonElement;
  doing: HTMLDivElement;
  /** each meter (its tint) and its front shape (cut to the level) */
  meters: HTMLElement[];
  fills: HTMLElement[];
  last: string;
}

/**
 * v0.3.109 THE METERS (Joshua: "combine the stat bars to the object's shape ... food will show a solid fill and as it
 * depletes, you will see it lower"): each a solid shape in one colour (`currentColor`), drawn twice -- faint behind, and
 * tinted in front, cut to its level (food, water and the bathroom fill from the bottom, the battery from the left). A
 * plate between a fork and a knife, a drop, a toilet from the side, a battery with a bolt through it.
 */
const ICONS: Record<'food' | 'water' | 'bath' | 'energy', string> = {
  food: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M1.5 2v6c0 1 .6 1.8 1.5 2.1V22h2V10.1c.9-.3 1.5-1.1 1.5-2.1V2H5.3v5H4.6V2H3.4v5h-.7V2z"/><circle cx="13.5" cy="12" r="6.5" fill="currentColor"/><path fill="currentColor" d="M22.5 2c-1.6.9-2.4 3-2.4 5.6V14h1.4v8h1z"/></svg>',
  water: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 1.5C8.6 6.2 4.8 10.4 4.8 14.7a7.2 7.2 0 0 0 14.4 0c0-4.3-3.8-8.5-7.2-13.2z"/></svg>',
  bath: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="1.5" width="6.5" height="10" rx="1.2" fill="currentColor"/><rect x="8" y="9" width="13.5" height="2.2" rx="1" fill="currentColor"/><path fill="currentColor" d="M2.5 12.5h19c0 3.2-2.3 5.6-5.4 6l.4 4H8.5l.5-4.1C5.3 17.8 2.5 15.4 2.5 12.5z"/></svg>',
  energy: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M4 5.5h14a2.5 2.5 0 0 1 2.5 2.5v8a2.5 2.5 0 0 1-2.5 2.5H4A2.5 2.5 0 0 1 1.5 16V8A2.5 2.5 0 0 1 4 5.5zM12.6 7.4 6.6 13h3.7l-1.7 3.8 6.1-5.8h-3.7z"/><rect x="21" y="9.3" width="2.3" height="5.4" rx="1" fill="currentColor"/></svg>',
};

/**
 * v0.3.109 ONE COLOUR PER METER (Joshua: "assign one color per icon ... too colorful like a Christmas tree"): food warm
 * orange, water blue (the vitals card's own), the toilet white (porcelain: sanitation), energy green.
 */
const METER_COLOURS = ['#ffb35c', '#5cc8ff', '#f4f7fb', '#7ee07e'] as const;
/**
 * A meter is CRITICAL (a soft red glow, pulsing slowly): food, water or energy under 20 %, the bathroom over 80 %.
 */
export function critical(level: number, worseWhenHigh: boolean): boolean {
  const pc = Math.round(Math.max(0, Math.min(1, level)) * 100);
  return worseWhenHigh ? pc > 80 : pc < 20;
}

/** The picture's size on screen, CSS pixels (its canvas holds twice as many on a sharp screen). */
export const PORTRAIT_CSS = 44;

export class CharacterCards {
  private readonly cards = new Map<string, Card>();

  /** @param host the stage's `.hs-cards` holder (its old cards, from another visit, are let go) */
  constructor(host: HTMLElement, names: readonly string[], events: CardEvents) {
    host.replaceChildren();
    for (const name of names) {
      const el = document.createElement('div');
      el.className = 'hs-card';
      const canvas = document.createElement('canvas');
      canvas.className = 'hs-card-face';
      canvas.width = canvas.height = PORTRAIT_CSS * 2;
      const head = document.createElement('div');
      head.className = 'hs-card-head';
      const nameEl = document.createElement('b');
      nameEl.textContent = name;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'hs-card-mode';
      // (their name, and the ℹ️ just right of it)
      const nameRow = document.createElement('div');
      nameRow.className = 'hs-card-name';
      const info = document.createElement('button');
      info.type = 'button';
      info.className = 'hs-card-info';
      info.textContent = 'ℹ️';
      info.setAttribute('aria-label', `${name}'s thoughts`);
      nameRow.append(nameEl, info);
      head.append(nameRow, chip);
      const doing = document.createElement('div');
      doing.className = 'hs-card-doing';
      const barRow = document.createElement('div');
      barRow.className = 'hs-card-meters';
      const meters: HTMLElement[] = [], fills: HTMLElement[] = [];
      for (const k of ['food', 'water', 'bath', 'energy'] as const) {
        const m = document.createElement('span');
        m.className = `hs-meter hs-meter-${k}`;
        m.title = { food: 'Food', water: 'Water', bath: 'Bathroom', energy: 'Energy' }[k];
        const back = document.createElement('span');
        back.className = 'hs-meter-back';
        back.innerHTML = ICONS[k];   // (our own fixed drawings, never data)
        const fill = document.createElement('span');
        fill.className = 'hs-meter-fill';
        fill.innerHTML = ICONS[k];
        m.append(back, fill);
        barRow.appendChild(m);
        meters.push(m); fills.push(fill);
      }
      el.append(canvas, head, doing, barRow);
      info.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); events.info(name); });
      // (the chip switches Manual / Auto; anywhere else on the card selects it)
      chip.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); events.mode(name); });
      el.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); events.select(name); });
      host.appendChild(el);
      this.cards.set(name, { el, canvas, ctx: canvas.getContext('2d'), chip, info, doing, meters, fills, last: '' });
    }
  }

  /** The picture's canvas and its 2D pen (the run draws the live picture into it). */
  face(name: string): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
    const c = this.cards.get(name);
    return c?.ctx ? { canvas: c.canvas, ctx: c.ctx } : null;
  }

  /** Where a card is on screen (for the task menu under it), or null. */
  rectOf(name: string): DOMRect | null { return this.cards.get(name)?.el.getBoundingClientRect() ?? null; }

  /** A card's words, chip, edge and meters. */
  update(name: string, s: CardState): void {
    const c = this.cards.get(name);
    if (!c) return;
    const pc = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100);
    const key = `${s.doing}|${s.auto}|${s.selected}|${s.info}|${pc(s.food)}|${pc(s.water)}|${pc(s.bathroom)}|${pc(s.energy)}`;
    if (key === c.last) return;
    c.last = key;
    c.el.classList.toggle('is-selected', s.selected);
    c.info.classList.toggle('is-on', s.info);
    c.chip.textContent = s.auto ? '🤖 Auto' : '🎮 Manual';
    c.chip.classList.toggle('is-auto', s.auto);
    c.doing.textContent = s.doing;
    [s.food, s.water, s.bathroom, s.energy].forEach((v, i) => {
      const left = 100 - pc(v);
      c.fills[i].style.clipPath = i === 3 ? `inset(0 ${left}% 0 0)` : `inset(${left}% 0 0 0)`;
      c.meters[i].style.color = METER_COLOURS[i];
      c.meters[i].classList.toggle('is-critical', critical(v, i === 2));
    });
  }
}
