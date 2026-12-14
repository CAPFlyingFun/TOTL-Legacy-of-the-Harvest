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
  last: string;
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
      head.append(nameEl, chip);
      const info = document.createElement('button');
      info.type = 'button';
      info.className = 'hs-card-info';
      info.textContent = 'ℹ️';
      info.setAttribute('aria-label', `${name}'s thoughts`);
      const doing = document.createElement('div');
      doing.className = 'hs-card-doing';
      const barRow = document.createElement('div');
      barRow.className = 'hs-card-bars';
      // (each bar with its icon, as the vitals card shows it: Joshua, "I see the stat bars but no icons")
      const bars = ([['food', '🍽️'], ['water', '💧'], ['bath', '🚽'], ['energy', '🔋']] as const).map(([k, icon]) => {
        const cell = document.createElement('span');
        cell.className = 'hs-bar-cell';
        const em = document.createElement('em');
        em.textContent = icon;
        const i = document.createElement('i');
        i.className = `hs-bar hs-bar-${k}`;
        const b = document.createElement('b');
        i.appendChild(b);
        cell.append(em, i);
        barRow.appendChild(cell);
        return b;
      });
      el.append(canvas, head, doing, barRow, info);
      info.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); events.info(name); });
      // (the chip switches Manual / Auto; anywhere else on the card selects it)
      chip.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); events.mode(name); });
      el.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); events.select(name); });
      host.appendChild(el);
      this.cards.set(name, { el, canvas, ctx: canvas.getContext('2d'), chip, info, doing, bars, last: '' });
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
    [s.food, s.water, s.bathroom, s.energy].forEach((v, i) => { c.bars[i].style.width = `${pc(v)}%`; });
  }
}
