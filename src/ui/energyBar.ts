/* =====================================================================
   Energy bar (v0.3.29) — 10 slanted segments drawn as SVG polygons.

   The old bar skewed a row of boxes with CSS and faked partial segments
   with a gradient, so a partly filled segment didn't keep its slant (its
   left corner looked unfinished until the segment was full).

   Now every segment is a real parallelogram, and the FILL is a
   parallelogram too: its leading and trailing edges have exactly the same
   slant as the segment. Each segment = cap / 10 energy (2 at the max of
   20), so 5 energy shows exactly 2.5 filled segments. The shown value
   glides toward the real value every frame (smooth up and down), and the
   DOM is only touched when what's shown actually changes.
   ===================================================================== */

const SEGMENTS = 10, GAP = 3, SLANT_DEG = 15;
const NS = 'http://www.w3.org/2000/svg';

export class EnergyBar {
  private svg: SVGSVGElement | null = null;
  private fills: SVGPolygonElement[] = [];
  private backs: SVGPolygonElement[] = [];
  private shown = -1;
  private w = 0; private h = 0;
  private lastDrawn = '';

  constructor(private readonly track: HTMLElement) {}

  /** Call every frame with the real energy and its cap. */
  update(points: number, cap: number, dt: number): void {
    if (!this.track.isConnected) return;
    if (!this.svg || this.track.firstElementChild !== this.svg) this.build();
    const W = this.track.clientWidth, H = this.track.clientHeight || 12;
    if (W !== this.w || H !== this.h) { this.w = W; this.h = H; this.layout(); this.lastDrawn = ''; }
    // glide toward the real value (fast, frame-rate independent)
    const target = Math.max(0, Math.min(cap, points));
    this.shown = this.shown < 0 ? target : this.shown + (target - this.shown) * (1 - Math.exp(-10 * dt));
    if (Math.abs(this.shown - target) < 0.005) this.shown = target;
    const key = `${(this.shown / cap).toFixed(4)}|${W}|${H}`;
    if (key === this.lastDrawn) return;
    this.lastDrawn = key;
    this.draw(this.shown / cap * SEGMENTS);
  }

  /** Back to the shell's own bar (demo battles). */
  release(): void { this.svg = null; this.shown = -1; this.lastDrawn = ''; this.track.classList.remove('svg'); }

  private build(): void {
    this.track.classList.add('svg');
    this.track.innerHTML = '';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'energy-svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = `<defs><linearGradient id="energy-grad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#a0f8ff"/><stop offset="1" stop-color="#17b7e7"/></linearGradient></defs>`;
    const backs = document.createElementNS(NS, 'g'), fills = document.createElementNS(NS, 'g');
    fills.setAttribute('class', 'energy-fills');
    this.backs = []; this.fills = [];
    for (let i = 0; i < SEGMENTS; i++) {
      const b = document.createElementNS(NS, 'polygon'); b.setAttribute('class', 'energy-back');
      const f = document.createElementNS(NS, 'polygon'); f.setAttribute('class', 'energy-fill');
      backs.appendChild(b); fills.appendChild(f);
      this.backs.push(b); this.fills.push(f);
    }
    svg.append(backs, fills);
    this.track.appendChild(svg);
    this.svg = svg;
    this.w = this.h = 0;
  }

  /** Segment k: a parallelogram leaning right (top edge shifted by the slant). */
  private seg(k: number, from = 0, to = 1): string {
    const s = Math.tan(SLANT_DEG * Math.PI / 180) * this.h;
    const segW = (this.w - s - GAP * (SEGMENTS - 1)) / SEGMENTS;
    const x0 = k * (segW + GAP), a = x0 + segW * from, b = x0 + segW * to;
    const H = this.h, r = (v: number) => v.toFixed(2);
    return `${r(a + s)},0.5 ${r(b + s)},0.5 ${r(b)},${r(H - 0.5)} ${r(a)},${r(H - 0.5)}`;
  }

  private layout(): void {
    if (!this.svg) return;
    this.svg.setAttribute('viewBox', `0 0 ${this.w} ${this.h}`);
    this.svg.setAttribute('width', String(this.w));
    this.svg.setAttribute('height', String(this.h));
    this.backs.forEach((b, k) => b.setAttribute('points', this.seg(k)));
  }

  /** filled = 0..10 segments (fractions fill part of one, with the same slant). */
  private draw(filled: number): void {
    this.fills.forEach((f, k) => {
      const part = Math.max(0, Math.min(1, filled - k));
      if (part <= 0.002) { f.setAttribute('visibility', 'hidden'); return; }
      f.setAttribute('visibility', 'visible');
      f.setAttribute('points', this.seg(k, 0, part));
    });
  }
}
