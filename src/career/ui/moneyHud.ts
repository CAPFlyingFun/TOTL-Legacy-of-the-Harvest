/* =====================================================================
   career/ui/moneyHud.ts — THE CAREER'S MONEY, ALWAYS ON SCREEN (v0.3.119, Chapter 1; Trello C1.1).

   A compact sci-fi chip near the top of the Homestead: the career's cash ("$1,240") and, once a bot works, its income
   rate ("+$412/h"); "Farm Office" under the cash before that. Tapping it opens the Farm Office (farmOffice.ts).

   WHERE IT SITS: never over the character cards or the right-hand button rail. It is placed by measuring them (they
   move with the phone's turn and with Settings → Edit HUD): in the gap between the cards and the rail when it fits
   (landscape), else just under the cards, against the rail's side (portrait).

   ON A 'cash' EVENT the number counts up or down to the new balance (about 0.6 s), the chip glows green (in) or red
   (out), and the change floats under it ("+$60").
   ===================================================================== */
import { money, signedMoney } from './format';

/** How long the number takes to count to a new balance (seconds). */
const COUNT_SECONDS = 0.6;
/** Changes this close together (seconds) float as one sum. */
const POP_MERGE = 0.5;
/** How often the chip's place is measured again (seconds; and at once on a resize). */
const PLACE_EVERY = 0.5;

export class MoneyHud {
  readonly el: HTMLButtonElement;
  private cashEl: HTMLElement;
  private subEl: HTMLElement;
  /** the number shown, counting toward `target` */
  private shown: number;
  private from: number;
  private target: number;
  private t = 1;
  private flashTimer = 0;
  private placeT = PLACE_EVERY;
  private sub = '';
  private pop: HTMLElement | null = null;
  private popAt = 0;
  private popSum = 0;

  constructor(private ui: HTMLElement, cash: number, onTap: () => void) {
    this.shown = this.from = this.target = cash;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cu-money cu-glass';
    b.setAttribute('aria-label', 'Money: open your wallet');
    b.innerHTML = '<span class="cu-money-icon">$</span><span class="cu-money-text"><span class="cu-money-cash"></span><span class="cu-money-sub"></span></span>';
    this.cashEl = b.querySelector('.cu-money-cash')!;
    this.subEl = b.querySelector('.cu-money-sub')!;
    b.addEventListener('click', (e) => { e.stopPropagation(); onTap(); });
    ui.appendChild(b);
    this.el = b;
    this.cashEl.textContent = money(cash);
    this.setSub('Farm Office');
    addEventListener('resize', this.onResize);
    this.place();
  }

  /** The balance changed: count to it, glow and float the difference. */
  setCash(cash: number): void {
    if (Math.abs(cash - this.target) < 0.005) return;
    const delta = cash - this.target;
    this.from = this.shown;
    this.target = cash;
    this.t = 0;
    const up = delta > 0;
    this.el.classList.remove('is-up', 'is-down');
    void this.el.offsetWidth;   // (restarts the glow for a second change straight after the first)
    this.el.classList.add(up ? 'is-up' : 'is-down');
    clearTimeout(this.flashTimer);
    this.flashTimer = window.setTimeout(() => this.el.classList.remove('is-up', 'is-down'), 900);
    // (changes close together, a bot's sale and its seeds, float as one sum rather than on top of each other)
    const now = performance.now();
    if (this.pop?.isConnected && now - this.popAt < POP_MERGE * 1000) { this.pop.remove(); this.popSum += delta; }
    else this.popSum = delta;
    this.popAt = now;
    const pop = document.createElement('span');
    const sumUp = this.popSum >= 0;
    pop.className = `cu-money-pop ${sumUp ? 'is-up' : 'is-down'}`;
    pop.textContent = signedMoney(this.popSum);
    this.el.appendChild(pop);
    pop.addEventListener('animationend', () => pop.remove());
    this.pop = pop;
  }

  /** The small line under the cash (the income rate, or "Farm Office"). */
  setSub(text: string): void {
    if (text === this.sub) return;
    this.sub = text;
    this.subEl.textContent = text;
  }

  frame(dt: number): void {
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / COUNT_SECONDS);
      const k = 1 - Math.pow(1 - this.t, 3);   // (eases out: fast first, settling on the number)
      this.shown = this.t >= 1 ? this.target : this.from + (this.target - this.from) * k;
      // (whole dollars while counting; the exact balance at the end)
      this.cashEl.textContent = money(this.t >= 1 ? this.target : Math.round(this.shown));
    }
    this.placeT += dt;
    if (this.placeT >= PLACE_EVERY) this.place();
  }

  private onResize = (): void => { this.place(); };

  /** Beside the cards (if the gap to the rail holds it) or under them, never over either. */
  place(): void {
    this.placeT = 0;
    // (v0.3.131 in the Side Rail's top bar: laid out there by its CSS)
    if (this.ui.classList.contains('hs-wallet-slot')) { this.el.style.removeProperty('transform'); return; }
    const u = this.ui.getBoundingClientRect();
    if (!u.width) return;
    const rectOf = (sel: string): DOMRect | null => {
      const e = this.ui.querySelector<HTMLElement>(sel);
      if (!e || e.hidden) return null;
      const r = e.getBoundingClientRect();
      return r.width && r.height ? r : null;
    };
    const cards = rectOf('.hs-cards') ?? rectOf('.hs-back');
    const rail = rectOf('.hs-rail');
    const w = this.el.offsetWidth;
    const top0 = cards ? cards.top - u.top : 8;
    const leftEdge = (cards ? cards.right - u.left : 8) + 10;
    const rightEdge = (rail ? rail.left - u.left : u.width - 8) - 10;
    let x: number, y: number;
    if (rightEdge - leftEdge >= w) {
      // (landscape: in the top row, as near the middle of the screen as the gap allows)
      x = Math.max(leftEdge, Math.min(rightEdge - w, u.width / 2 - w / 2));
      y = top0;
    } else {
      // (portrait: under the cards, against the rail's side)
      x = Math.max(8, rightEdge - w);
      y = (cards ? cards.bottom - u.top : 8) + 8;
    }
    this.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  dispose(): void {
    removeEventListener('resize', this.onResize);
    clearTimeout(this.flashTimer);
    this.el.remove();
  }
}
