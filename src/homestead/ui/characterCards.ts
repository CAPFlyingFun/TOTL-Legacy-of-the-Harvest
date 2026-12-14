// ============================================================================================================
// characterCards.ts -- v0.3.109 THE CHARACTER CARDS (Joshua, 2026-12-14: "real little profile pictures of both of
// them that automatically update like the pre-battle loading game screen and other games (basically a character
// card) so you select one or both and can assign it tasks").
//
// One card per person: a live head-and-shoulders picture (drawn by the run, homesteadRun.ts `drawPortrait`, about
// once a second), their name, the 🎮 Manual / 🤖 Auto chip, what they are doing, and four small bars (food, water,
// bathroom, energy), and an ℹ️ that shows or hides their thought bubble (v0.3.109: what it tells, on ask). A tap on the card selects it (a gold edge); a tap on the other selects both; a tap on a selected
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
  bars: HTMLElement[];
  icons: HTMLElement[];
  last: string;
}

/**
 * v0.3.109 THE BARS' OWN ICONS, drawn in one colour (`currentColor`) so each can be tinted by its level (Joshua: "custom
 * icons that you can tint easily"): a fork and knife, a drop, a toilet, a battery.
 */
const ICONS: Record<'food' | 'water' | 'bath' | 'energy', string> = {
  food: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 2v7.2c0 1.2.8 2.2 2 2.6V22h2.2V11.8c1.2-.4 2-1.4 2-2.6V2h-1.6v6.4h-1V2H8.2v6.4h-1V2zM17.8 2c-2 1.3-3.2 4-3.2 7.4V14h2v8h2.2V2z"/></svg>',
  water: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.2C8.8 6.6 5.2 10.6 5.2 14.6a6.8 6.8 0 0 0 13.6 0c0-4-3.6-8-6.8-12.4z"/></svg>',
  // (a toilet from the side: its tank at the back, the seat and bowl reaching forward, the foot under it)
  bath: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="2" width="6" height="9.5" rx="1.2" fill="currentColor"/><rect x="8" y="9" width="13.5" height="2" rx="1" fill="currentColor"/><path fill="currentColor" d="M2.5 12.5h19c0 3.2-2.3 5.6-5.4 6l.4 3.5H8.5l.5-3.6C5.3 17.8 2.5 15.4 2.5 12.5z"/></svg>',
  // (a battery with a lightning bolt in it: power, not another bar)
  energy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="6" width="17" height="12" rx="2.4" fill="none" stroke="currentColor" stroke-width="2"/><rect x="19.8" y="9.6" width="2.6" height="4.8" rx="1" fill="currentColor"/><path fill="currentColor" d="M12.4 7.6 6.6 13h3.6l-1.6 3.6 5.9-5.6h-3.6z"/></svg>',
};

/**
 * v0.3.109 AN ICON'S TINT BY ITS LEVEL (Joshua's bands for the bathroom: 0-20 % neon green, 21-40 dark green, 41-60 neon
 * yellow, 61-80 orange, 81-100 neon red). The bathroom's rise with the urge; food, water and energy the other way
 * round (full is green, nearly empty is red).
 */
const TINTS = ['#39ff6a', '#1fa045', '#f2ff3a', '#ff9a2e', '#ff3b3b'];
export function tintOf(level: number, worseWhenHigh: boolean): string {
  const pc = Math.round(Math.max(0, Math.min(1, level)) * 100), bad = worseWhenHigh ? pc : 100 - pc;
  return TINTS[bad <= 20 ? 0 : bad <= 40 ? 1 : bad <= 60 ? 2 : bad <= 80 ? 3 : 4];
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
      barRow.className = 'hs-card-bars';
      // (each bar with its icon, as the vitals card shows it: Joshua, "I see the stat bars but no icons")
      const icons: HTMLElement[] = [];
      const bars = (['food', 'water', 'bath', 'energy'] as const).map((k) => {
        const cell = document.createElement('span');
        cell.className = 'hs-bar-cell';
        const em = document.createElement('em');
        em.className = 'hs-ico';
        em.innerHTML = ICONS[k];   // (our own fixed drawings, never data)
        icons.push(em);
        const i = document.createElement('i');
        i.className = `hs-bar hs-bar-${k}`;
        const b = document.createElement('b');
        i.appendChild(b);
        cell.append(em, i);
        barRow.appendChild(cell);
        return b;
      });
      el.append(canvas, head, doing, barRow);
      info.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); events.info(name); });
      // (the chip switches Manual / Auto; anywhere else on the card selects it)
      chip.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); events.mode(name); });
      el.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); events.select(name); });
      host.appendChild(el);
      this.cards.set(name, { el, canvas, ctx: canvas.getContext('2d'), chip, info, doing, bars, icons, last: '' });
    }
  }

  /** The picture's canvas and its 2D pen (the run draws the live picture into it). */
  face(name: string): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
    const c = this.cards.get(name);
    return c?.ctx ? { canvas: c.canvas, ctx: c.ctx } : null;
  }

  /** Where a card is on screen (for the task menu under it), or null. */
  rectOf(name: string): DOMRect | null { return this.cards.get(name)?.el.getBoundingClientRect() ?? null; }

  /** A card's words, chip, edge and bars. */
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
      c.bars[i].style.width = `${pc(v)}%`;
      c.icons[i].style.color = tintOf(v, i === 2);
    });
  }
}
