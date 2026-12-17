// ============================================================================================================
// characterCards.ts -- v0.3.109 THE CHARACTER CARDS (Joshua, 2026-12-14: "real little profile pictures of both of
// them that automatically update like the pre-battle loading game screen and other games (basically a character
// card) so you select one or both and can assign it tasks").
//
// One card per person: a live head-and-shoulders picture (drawn by the run, homesteadRun.ts `drawPortrait`, about
// once a second), their name, the 🎮 Manual / 🤖 Auto chip, what they are doing, and four meters shaped as what they
// measure (food, water, bathroom, energy: each fills and empties), and (v0.3.112) their picture opens their menu. A tap on the card selects it (a gold edge); a tap on the other selects both; a tap on a selected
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
  /** v0.3.112 their picture tapped: their menu (Watch, Take control, Stats, Thoughts, Look), under `at` (the picture) */
  menu(name: string, at: DOMRect): void;
  /** v0.3.109 a meter tapped: its level and how long until it runs out (or fills), for 3 seconds */
  meter(name: string, key: MeterKey): void;
}

/** What a card shows (written only when it changed: a page element written for nothing still costs a layout). */
export interface CardState {
  doing: string;
  auto: boolean;
  selected: boolean;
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
  doing: HTMLDivElement;
  /** each meter (its tint) and its front shape (cut to the level) */
  meters: HTMLElement[];
  fills: HTMLElement[];
  /** v0.3.109 the meter's tip (its % and ETA), under the card */
  tip: HTMLDivElement;
  /** v0.3.131 the Side Rail's portrait: the Auto / Manual dot and the thin needs strip */
  dot: HTMLSpanElement;
  needs: HTMLElement[];
  last: string;
}

/**
 * v0.3.109 THE METERS (Joshua: "combine the stat bars to the object's shape ... food will show a solid fill and as it
 * depletes, you will see it lower"; "one color per icon"; "make it pop out like a 3D icon button"): each sits on a small
 * bevelled tile, its shape drawn three times -- EMPTY behind (dark, edged), FULL in front (shaded in its colour, lit from
 * the top left with a shine), cut to its level (food, water and the bathroom fill from the bottom, the battery from the
 * left), and its marks on top (the plate's rim, the toilet's flush, the battery's bolt). Shaded SVG, sharp at any size.
 */
export type MeterKey = 'food' | 'water' | 'bath' | 'energy';
/** each shape, its fill left as FILL (the empty or the full shading); its marks drawn over whatever the level */
const SHAPES: Record<MeterKey, { shape: string; over: string }> = {
  food: {
    shape: '<path d="M1.5 2v6c0 1 .6 1.8 1.5 2.1V22h2V10.1c.9-.3 1.5-1.1 1.5-2.1V2H5.3v5H4.6V2H3.4v5h-.7V2z"/><circle cx="13.5" cy="12" r="6.7"/><path d="M22.5 2c-1.6.9-2.4 3-2.4 5.6V14h1.4v8h1z"/>',
    over: '<circle cx="13.5" cy="12" r="6.7" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width=".9"/><circle cx="13.5" cy="12" r="4.4" fill="none" stroke="#000" stroke-opacity=".25" stroke-width=".8"/>',
  },
  water: {
    shape: '<path d="M12 1.5C8.6 6.2 4.8 10.4 4.8 14.7a7.2 7.2 0 0 0 14.4 0c0-4.3-3.8-8.5-7.2-13.2z"/>',
    over: '<path d="M8.6 13.4c0 1.8.8 3.3 2.2 4.2" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.3" stroke-linecap="round"/>',
  },
  bath: {
    shape: '<rect x="2.5" y="1.5" width="6.5" height="10" rx="1.2"/><rect x="8" y="9" width="13.5" height="2.2" rx="1"/><path d="M2.5 12.5h19c0 3.2-2.3 5.6-5.4 6l.4 4H8.5l.5-4.1C5.3 17.8 2.5 15.4 2.5 12.5z"/>',
    over: '<rect x="4.3" y="3.2" width="2.9" height="1.4" rx=".6" fill="#000" fill-opacity=".35"/><path d="M5 14.2c.9 1.6 2.9 2.7 5.4 2.9" fill="none" stroke="#000" stroke-opacity=".18" stroke-width="1"/>',
  },
  energy: {
    shape: '<path d="M4 5.5h14a2.5 2.5 0 0 1 2.5 2.5v8a2.5 2.5 0 0 1-2.5 2.5H4A2.5 2.5 0 0 1 1.5 16V8A2.5 2.5 0 0 1 4 5.5z"/><rect x="21" y="9.3" width="2.3" height="5.4" rx="1"/>',
    over: '<path d="M12.6 7.2 6.4 13h3.8l-1.8 3.9 6.3-6h-3.8z" fill="#fff" stroke="#000" stroke-opacity=".45" stroke-width=".7" stroke-linejoin="round"/>',
  },
};
/** each meter's colour, light to dark (Joshua: food warm orange, water blue, the toilet porcelain white, energy green) */
const SHADES: Record<MeterKey, [string, string, string]> = {
  food: ['#ffe0b0', '#ffb35c', '#d9731c'],
  water: ['#c4f0ff', '#5cc8ff', '#1a78cc'],
  bath: ['#ffffff', '#eef2f7', '#9fabbb'],
  energy: ['#d4ffc4', '#7ee07e', '#2b9139'],
};
/** The shadings, once in the page (a defs-only svg: never inside a hidden card, which would keep it from drawing). */
function ensureDefs(): void {
  if (document.getElementById('totl-meter-defs')) return;
  const grad = (id: string, [a, b, c]: [string, string, string]) =>
    `<linearGradient id="${id}" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".45" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;
  const defs = (Object.keys(SHADES) as MeterKey[]).map((k) => grad(`totl-m-${k}`, SHADES[k])).join('')
    + grad('totl-m-empty', ['#3a4659', '#222c3b', '#141a24'])
    + '<radialGradient id="totl-m-shine" cx=".3" cy=".2" r=".55"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.id = 'totl-meter-defs';
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden');
  svg.innerHTML = `<defs>${defs}</defs>`;
  document.body.appendChild(svg);
}
const svgOf = (inner: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
/** empty: dark, with a dark edge */
const emptyOf = (k: MeterKey) => svgOf(`<g fill="url(#totl-m-empty)" stroke="#000" stroke-opacity=".6" stroke-width=".9">${SHAPES[k].shape}</g>`);
/** full: its shading, a fine edge, and the shine from the top left on it */
const fullOf = (k: MeterKey) => svgOf(`<g fill="url(#totl-m-${k})" stroke="#000" stroke-opacity=".45" stroke-width=".7">${SHAPES[k].shape}</g><g fill="url(#totl-m-shine)">${SHAPES[k].shape}</g>`);
const overOf = (k: MeterKey) => svgOf(SHAPES[k].over);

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
    ensureDefs();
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
      nameRow.append(nameEl);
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
        // (our own fixed drawings, never data)
        const back = document.createElement('span');
        back.className = 'hs-meter-back';
        back.innerHTML = emptyOf(k);
        const fill = document.createElement('span');
        fill.className = 'hs-meter-fill';
        fill.innerHTML = fullOf(k);
        const over = document.createElement('span');
        over.className = 'hs-meter-over';
        over.innerHTML = overOf(k);
        m.append(back, fill, over);
        barRow.appendChild(m);
        meters.push(m); fills.push(fill);
        m.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); events.meter(name, k); });
      }
      const tip = document.createElement('div');
      tip.className = 'hs-card-tip';
      tip.hidden = true;
      // (v0.3.131 the top bar's portrait: a dot for Auto / Manual, four thin bars for food, water, bathroom, energy)
      const dot = document.createElement('span');
      dot.className = 'hs-card-dot';
      const strip = document.createElement('div');
      strip.className = 'hs-card-needs';
      const needs: HTMLElement[] = [];
      for (const k of ['food', 'water', 'bath', 'energy'] as const) {
        const i = document.createElement('i');
        i.style.setProperty('--c', SHADES[k][1]);
        strip.appendChild(i); needs.push(i);
      }
      el.append(canvas, head, doing, barRow, strip, dot, tip);
      // (v0.3.112 Joshua: "tapping on their character image ... will show options like camera, settings ... like a
      //  dropdown menu list": the picture opens their menu; the rest of the card selects them)
      canvas.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); events.menu(name, canvas.getBoundingClientRect()); });
      // (the chip switches Manual / Auto; anywhere else on the card selects it)
      chip.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); events.mode(name); });
      el.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); events.select(name); });
      host.appendChild(el);
      this.cards.set(name, { el, canvas, ctx: canvas.getContext('2d'), chip, doing, meters, fills, tip, dot, needs, last: '' });
    }
  }

  /** The picture's canvas and its 2D pen (the run draws the live picture into it). */
  face(name: string): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
    const c = this.cards.get(name);
    return c?.ctx ? { canvas: c.canvas, ctx: c.ctx } : null;
  }

  /** v0.3.131 the card whose drawer is open, marked (null: none). */
  markOpen(name: string | null): void { for (const [n, c] of this.cards) c.el.classList.toggle('is-open', n === name); }

  /** Where a card is on screen (for the task menu under it), or null. */
  rectOf(name: string): DOMRect | null { return this.cards.get(name)?.el.getBoundingClientRect() ?? null; }

  /**
   * v0.3.109 A METER'S TIP under the card (Joshua: "tap like food it can show the % and ETA to empty like
   * '26% - ETA (2h:27m)'"), pointing at the meter; null hides it.
   */
  tip(name: string, key: MeterKey | null, text = ''): void {
    const c = this.cards.get(name);
    if (!c) return;
    if (!key) { c.tip.hidden = true; return; }
    const m = c.meters[(['food', 'water', 'bath', 'energy'] as const).indexOf(key)];
    if (c.tip.textContent !== text) c.tip.textContent = text;
    c.tip.hidden = false;
    c.tip.style.setProperty('--at', `${m.offsetLeft + m.offsetWidth / 2}px`);
  }

  /** A card's words, chip, edge and meters. */
  update(name: string, s: CardState): void {
    const c = this.cards.get(name);
    if (!c) return;
    const pc = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100);
    const key = `${s.doing}|${s.auto}|${s.selected}|${pc(s.food)}|${pc(s.water)}|${pc(s.bathroom)}|${pc(s.energy)}`;
    if (key === c.last) return;
    c.last = key;
    c.el.classList.toggle('is-selected', s.selected);
    c.chip.textContent = s.auto ? '🤖 Auto' : '🎮 Manual';
    c.chip.classList.toggle('is-auto', s.auto);
    c.doing.textContent = s.doing;
    [s.food, s.water, s.bathroom, s.energy].forEach((v, i) => {
      const left = 100 - pc(v);
      c.fills[i].style.clipPath = i === 3 ? `inset(0 ${left}% 0 0)` : `inset(${left}% 0 0 0)`;
      c.meters[i].classList.toggle('is-critical', critical(v, i === 2));
      // (the strip: how full, or for the bathroom how far from urgent)
      const shown = i === 2 ? 100 - pc(v) : pc(v);
      c.needs[i].style.setProperty('--v', `${shown}%`);
      c.needs[i].classList.toggle('is-low', critical(v, i === 2));
    });
    c.dot.classList.toggle('is-manual', !s.auto);
    c.el.classList.toggle('is-critical', [s.food, s.water, s.bathroom, s.energy].some((v, i) => critical(v, i === 2)));
  }
}
