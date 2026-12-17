/* =====================================================================
   homestead/run/stage.ts — THE HOMESTEAD'S SCREEN: its picture and its controls (TOTL Homestead, 2026-12-13).

   One full-screen layer over TOTL's own screens while the Homestead is open (the Career's `#career-home` screen stays
   the one TOTL's shell has on, so its play time and its Back work as its agent made them). It holds:
     the PICTURE     TOTL's own 3D canvas, borrowed from the arena while the Homestead is open (as the pre-battle screen
                     borrows it: battlefield.ts `presentOn`), so the Sterlings' models and every picture they wear are
                     sent to the graphics chip once and serve both places
     v0.3.131 THE SIDE RAIL (Joshua's approved Homestead HUD; homestead/ui/rail.ts):
     TOP BAR         ‹ (back to the Career menu, saved), the two portraits (characterCards.ts), the wallet, ⚙
     LEFT RAIL       🌱 Farm, 🛠️ Workshop, 🏆 League: each opens its drawer beside the rail (the 🚽 under it)
     RIGHT           🗺️ MAP (the strategy view and the places), CAM, 🔄 switch, 🤖 AUTO
     BOTTOM          the objective chip (tap: the Tasks drawer), the MOVE stick and the prompt over it
     DRAWERS         one at a time, never modal; Settings is the one window in the middle, the HUD hidden behind it
     The vitals card (played by hand) sits beside the rail, under the top bar.
   A drag on the picture turns the view, two fingers pinch the zoom, a quick tap on someone shows or hides their
   thoughts (GDM v0.2.207). On a computer: WASD, the mouse dragged, the wheel, E use, T thoughts, V view, M map, Q
   switch, Esc back.
   v0.3.103 every control here is an Edit HUD control (ui/hudLayout.ts HOMESTEAD_CONTROLS, by these class names):
   Settings → Edit HUD moves, sizes and fades them, the Homestead's own layout (portrait and landscape).
   ===================================================================== */
import './homestead.css';
import type { DrawerEntry, DrawerId } from '../ui/rail';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', parent?: HTMLElement, text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  parent?.appendChild(e);
  return e;
};

/** What the stage tells the run. */
export interface StageEvents {
  back(): void;
  settings(): void;
  strategy(): void;
  view(): void;
  /** v0.3.104 CAM held: its list */
  viewList(): void;
  swap(): void;
  /** v0.3.108 AUTO: the one played lives by their mind too (both on their own), or taken back */
  auto(): void;
  use(): void;
  more(): void;
  bathroom(): void;
  key(key: string): void;
  /** v0.3.131 the route bar's Clear */
  clearRoute(): void;
}

/** A finger or the mouse on the picture this frame (the run reads and clears it). */
export interface ViewInput { dragX: number; dragY: number; pinch: number;
  /** v0.3.113 two fingers: their middle moved (pixels), and turned (radians, clockwise on the screen) */
  panX: number; panY: number; twist: number; taps: { x: number; y: number }[]; hover: { x: number; y: number } | null }

/** GAME TUNING (GDM Controls): a tap moves under this many pixels and lifts within this long. */
const TAP_SLOP = 12, TAP_SECONDS = 0.35;

export class HomesteadStage {
  readonly root: HTMLDivElement;
  readonly ui: HTMLDivElement;
  /** v0.3.131 the Side Rail: the top bar's wallet slot, the drawers' place, the left rail, the objective chip, the route bar */
  readonly walletSlot: HTMLDivElement;
  readonly drawerHost: HTMLDivElement;
  readonly dock: HTMLDivElement;
  private readonly objectiveChip: HTMLButtonElement;
  private readonly objectiveTitle: HTMLElement;
  private readonly objectiveSub: HTMLElement;
  private readonly route: HTMLDivElement;
  private readonly routeText: HTMLSpanElement;
  private readonly toastEl: HTMLDivElement;
  private readonly modalBack: HTMLDivElement;
  readonly vitalsSlot: HTMLDivElement;
  readonly moveHolder: HTMLDivElement;
  readonly panel: HTMLDivElement;
  readonly loading: HTMLDivElement;
  private readonly loadingText: HTMLDivElement;
  private readonly promptButton: HTMLButtonElement;
  private readonly promptWord: HTMLSpanElement;
  private readonly promptMore: HTMLSpanElement;
  private readonly notice: HTMLDivElement;
  private readonly bathButton: HTMLButtonElement;
  readonly strategyButton: HTMLButtonElement;
  readonly viewButton: HTMLButtonElement;
  /** v0.3.104 CAM's list (held) */
  private readonly camList: HTMLDivElement;
  readonly swapButton: HTMLButtonElement;
  /** v0.3.109 the character cards' holder, and the task menu */
  readonly cardsHost: HTMLDivElement;
  /** v0.3.112 a card's 📊 Stats under the cards, and its title */
  readonly statsHost: HTMLDivElement;
  readonly statsTitle: HTMLDivElement;
  readonly taskMenu: HTMLDivElement;
  /** v0.3.108 AUTO: both live on their own */
  readonly autoButton: HTMLButtonElement;
  private readonly readout: HTMLDivElement;
  private noticeTimer = 0;
  /** the canvas while it is here, and where it came from */
  private canvasHome: { canvas: HTMLCanvasElement; parent: Node; next: Node | null } | null = null;

  /** the input on the picture since it was last read */
  private readonly input: ViewInput = { dragX: 0, dragY: 0, pinch: 0, panX: 0, panY: 0, twist: 0, taps: [], hover: null };
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private tapFrom: { id: number; x: number; y: number; t: number } | null = null;
  private pinchFrom = 0;
  /** keys held (WASD) */
  readonly keys = new Set<string>();
  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.root.isConnected || this.root.hidden || this.hudEditing) return;
    const t = e.target as HTMLElement | null;
    if (t && t.closest('input, textarea, select')) return;
    const k = e.key.toLowerCase();
    this.keys.add(k);
    if (!e.repeat) this.events.key(k);
  };
  private readonly onKeyUp = (e: KeyboardEvent): void => { this.keys.delete(e.key.toLowerCase()); };
  private readonly onBlur = (): void => { this.keys.clear(); this.pointers.clear(); this.tapFrom = null; };

  constructor(private readonly events: StageEvents) {
    this.root = el('div', 'hs-stage');
    this.root.hidden = true;
    this.ui = el('div', 'hs-ui', this.root);
    // v0.3.131 THE SIDE RAIL (Joshua's approved Homestead HUD): the TOP BAR -- ‹ leave, the two portraits, the wallet, ⚙
    const top = el('div', 'hs-topbar', this.ui);
    const back = el('button', 'hs-button hs-back', top, '‹');
    back.type = 'button'; back.title = 'Back to the Career menu (saved)'; back.setAttribute('aria-label', 'Back to the Career menu');
    tap(back, () => this.events.back());
    this.cardsHost = el('div', 'hs-cards', top);
    this.walletSlot = el('div', 'hs-wallet-slot', top);
    const settings = el('button', 'hs-button hs-settings', top, '⚙');
    settings.type = 'button'; settings.setAttribute('aria-label', 'Homestead settings');
    tap(settings, () => this.events.settings());
    // THE LEFT RAIL: Farm, Workshop, League (each its drawer), and the 🚽 when it is needed
    this.dock = el('div', 'hs-dock', this.ui);
    for (const [id, icon, word] of [['farm', '🌱', 'Farm'], ['workshop', '🛠️', 'Workshop'], ['league', '🏆', 'League']] as const) {
      const b = el('button', 'hs-dock-btn', this.dock);
      b.type = 'button'; b.dataset.drawer = id; b.setAttribute('aria-label', word);
      el('span', 'hs-dock-icon', b, icon); el('span', 'hs-dock-word', b, word);
      tap(b, () => this.toggle(id));
      this.dockButtons.set(id, b);
    }
    this.bathButton = el('button', 'hs-button hs-bath', this.ui, '🚽');
    this.bathButton.type = 'button'; this.bathButton.hidden = true; this.bathButton.setAttribute('aria-label', 'Go to the bathroom');
    tap(this.bathButton, () => this.events.bathroom());
    // THE VIEW TOOLS, right: MAP, CAM, switch, AUTO
    const rail = el('div', 'hs-rail', this.ui);
    this.strategyButton = el('button', 'hs-button hs-tool hs-strategy', rail);
    this.strategyButton.type = 'button'; this.strategyButton.setAttribute('aria-label', 'Map: the strategy view and the places to find');
    el('span', '', this.strategyButton, '🗺️'); el('small', '', this.strategyButton, 'MAP');
    tap(this.strategyButton, () => this.events.strategy());
    this.viewButton = el('button', 'hs-button hs-word hs-view hs-cam', rail, 'CAM');
    this.viewButton.type = 'button'; this.viewButton.setAttribute('aria-label', 'Camera: tap for the next one, hold for the list');
    // v0.3.104 the arena's CAM: tap for the next camera, hold for the list
    {
      let held: number | null = null, opened = false;
      this.viewButton.addEventListener('pointerdown', (e) => {
        e.stopPropagation(); e.preventDefault(); opened = false;
        held = window.setTimeout(() => { held = null; opened = true; this.events.viewList(); }, 450);
      });
      const up = (e: Event, go: boolean) => {
        e.stopPropagation();
        if (held !== null) { clearTimeout(held); held = null; if (go && !opened) this.events.view(); }
      };
      this.viewButton.addEventListener('pointerup', (e) => up(e, true));
      for (const ev of ['pointerleave', 'pointercancel']) this.viewButton.addEventListener(ev, (e) => up(e, false));
      this.viewButton.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    this.camList = el('div', 'hs-cam-list', this.ui);
    this.camList.hidden = true;
    this.swapButton = el('button', 'hs-button hs-tool hs-swap', rail);
    this.swapButton.type = 'button'; this.swapButton.setAttribute('aria-label', 'Switch character');
    el('span', '', this.swapButton, '🔄'); el('small', '', this.swapButton, 'SWAP');
    tap(this.swapButton, () => this.events.swap());
    // v0.3.108 AUTO (Joshua: "turns both characters into AI so you can watch them on their own"): the one played lives
    //   by their mind too; tap again, or push the MOVE stick, to take them back
    this.autoButton = el('button', 'hs-button hs-tool hs-auto', rail);
    this.autoButton.type = 'button'; this.autoButton.setAttribute('aria-label', 'Auto: both live on their own');
    el('span', '', this.autoButton, '🤖'); el('small', '', this.autoButton, 'AUTO');
    tap(this.autoButton, () => this.events.auto());
    // the vitals card (played by hand), and a character's full stats (asked for from their drawer), under the top bar
    this.vitalsSlot = el('div', 'hs-vitals', this.ui);
    this.statsHost = el('div', 'hs-stats', this.ui);
    this.statsTitle = el('div', 'hs-stats-title', this.statsHost, '');
    this.statsHost.hidden = true;
    // BOTTOM LEFT: the MOVE stick (built by the run: TOTL's MoveStick in this holder)
    this.moveHolder = el('div', 'hs-move', this.ui);
    // BOTTOM RIGHT: the prompt
    this.promptButton = el('button', 'hs-button hs-prompt', this.ui);
    this.promptButton.type = 'button'; this.promptButton.hidden = true;
    this.promptWord = el('span', '', this.promptButton);
    this.promptMore = el('span', 'hs-more', this.promptButton, '⇄');
    this.promptButton.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); e.preventDefault();
      // (the ⇄ part goes round the choices; the rest does the one shown)
      if (e.target === this.promptMore) this.events.more(); else this.events.use();
    });
    // THE OBJECTIVE CHIP along the bottom (tap: the Tasks drawer), and the route bar over it
    this.objectiveChip = el('button', 'hs-objective', this.ui);
    this.objectiveChip.type = 'button'; this.objectiveChip.hidden = true; this.objectiveChip.setAttribute('aria-label', 'Objective: open your tasks');
    el('i', 'hs-objective-mark', this.objectiveChip);
    const words = el('span', 'hs-objective-words', this.objectiveChip);
    this.objectiveTitle = el('strong', '', words);
    this.objectiveSub = el('small', '', words);
    el('span', 'hs-objective-chev', this.objectiveChip, '›');
    tap(this.objectiveChip, () => this.toggle('tasks'));
    this.route = el('div', 'hs-route', this.ui);
    this.route.hidden = true;
    this.routeText = el('span', '', this.route);
    const clear = el('button', '', this.route, 'Clear');
    clear.type = 'button';
    tap(clear, () => this.events.clearRoute());
    // THE DRAWERS' place (beside the rail, over the bottom chip)
    this.drawerHost = el('div', 'hs-drawers', this.ui);
    // v0.3.109 the task menu
    this.taskMenu = el('div', 'hs-task-menu', this.ui);
    this.taskMenu.hidden = true;
    this.notice = el('div', 'hs-notice', this.ui);
    this.toastEl = el('div', 'hs-toast', this.ui);
    this.readout = el('div', 'hs-readout', this.ui);
    // THE SETTINGS: a window in the middle; the HUD hidden behind it
    this.modalBack = el('div', 'hs-modal-back', this.ui);
    this.modalBack.hidden = true;
    tap(this.modalBack, () => this.events.settings());
    this.panel = el('div', 'hs-panel', this.ui);
    this.panel.hidden = true;
    this.panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    new MutationObserver(() => {
      const on = !this.panel.hidden;
      this.modalBack.hidden = !on;
      this.root.classList.toggle('hs-modal-open', on);
      if (on) this.closeAll();
    }).observe(this.panel, { attributes: true, attributeFilter: ['hidden'] });
    this.loading = el('div', 'hs-loading', this.root);
    el('div', 'hs-loading-title', this.loading, 'The Homestead');
    this.loadingText = el('div', 'hs-loading-text', this.loading, 'Opening the farm…');
    this.wireView();
  }

  // ---- v0.3.131 THE SIDE RAIL's drawers (homestead/ui/rail.ts RailApi) -------------------------------------------------

  private readonly drawers = new Map<DrawerId, DrawerEntry>();
  private readonly dockButtons = new Map<DrawerId, HTMLButtonElement>();
  register(id: DrawerId, entry: DrawerEntry): void { this.drawers.set(id, entry); }
  unregister(id: DrawerId): void { this.drawers.delete(id); }
  /** Every drawer let go (the Homestead left): the career's next visit registers its own. */
  clearDrawers(): void {
    for (const d of this.drawers.values()) if (d.isOpen()) d.close();
    this.drawers.clear();
    this.drawerHost.replaceChildren();
    this.objective(null);
    this.setRoute(null);
    this.syncDock();
  }
  drawer(id: DrawerId, tab?: string): void {
    for (const [k, d] of this.drawers) if (k !== id && d.isOpen()) d.close();
    this.hideTaskMenu();
    this.drawers.get(id)?.open(tab);
    this.syncDock();
  }
  toggle(id: DrawerId, tab?: string): void {
    const d = this.drawers.get(id);
    if (d?.isOpen() && !tab) { d.close(); this.syncDock(); return; }
    this.drawer(id, tab);
  }
  closeAll(): void {
    for (const d of this.drawers.values()) if (d.isOpen()) d.close();
    this.syncDock();
  }
  /** Which drawer is open (null: none). */
  drawerOn(): DrawerId | null {
    for (const [k, d] of this.drawers) if (d.isOpen()) return k;
    return null;
  }
  /** The rail's buttons lit for the drawer open (a card closed by its own button too: called every frame). */
  syncDock(): void {
    const on = this.drawerOn();
    for (const [k, b] of this.dockButtons) { b.classList.toggle('is-on', k === on); b.hidden = !this.drawers.has(k); }
    this.objectiveChip.classList.toggle('is-on', on === 'tasks');
    this.ui.classList.toggle('hs-drawer-open', on !== null);
  }
  objective(title: string | null, sub = ''): void {
    this.objectiveChip.hidden = title === null;
    if (title === null) return;
    if (this.objectiveTitle.textContent !== title) this.objectiveTitle.textContent = title;
    if (this.objectiveSub.textContent !== sub) this.objectiveSub.textContent = sub;
  }
  flashObjective(): void {
    const c = this.objectiveChip;
    c.classList.remove('is-flash'); void c.offsetWidth; c.classList.add('is-flash');
  }
  /** The route bar: "Aurora walking to the A.R.C.H. Workshop" (null hides it). */
  setRoute(text: string | null): void {
    this.route.hidden = text === null;
    if (text !== null && this.routeText.textContent !== text) this.routeText.textContent = text;
  }
  toast(text: string, seconds = 2.2): void {
    const t = this.toastEl;
    t.textContent = text;
    t.classList.add('is-on');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => t.classList.remove('is-on'), seconds * 1000);
  }
  private toastTimer = 0;

  // ---- showing it ----------------------------------------------------------------------------------------------------

  /** On screen, with TOTL's canvas borrowed into it. */
  open(canvas: HTMLCanvasElement): void {
    if (!this.root.isConnected) document.body.appendChild(this.root);
    if (!this.canvasHome) {
      this.canvasHome = { canvas, parent: canvas.parentNode!, next: canvas.nextSibling };
      canvas.classList.add('hs-canvas');
      this.root.prepend(canvas);
    }
    this.root.hidden = false;
    addEventListener('keydown', this.onKeyDown);
    addEventListener('keyup', this.onKeyUp);
    addEventListener('blur', this.onBlur);
  }
  /** Off screen, the canvas given back to the arena where it was. */
  close(): void {
    this.root.hidden = true;
    const h = this.canvasHome;
    if (h) {
      h.canvas.classList.remove('hs-canvas');
      h.parent.insertBefore(h.canvas, h.next && h.next.parentNode === h.parent ? h.next : null);
      this.canvasHome = null;
    }
    removeEventListener('keydown', this.onKeyDown);
    removeEventListener('keyup', this.onKeyUp);
    removeEventListener('blur', this.onBlur);
    this.keys.clear(); this.pointers.clear(); this.tapFrom = null;
    this.panel.hidden = true;
  }
  /** v0.3.103 Edit HUD open over it: every control shown (the 🚽 and the prompt too), the keys and the picture let go. */
  get hudEditing(): boolean { return this.root.classList.contains('hs-hud-editing'); }
  setHudEditing(on: boolean): void {
    this.root.classList.toggle('hs-hud-editing', on);
    if (on) { this.panel.hidden = true; this.keys.clear(); this.pointers.clear(); this.tapFrom = null; }
  }
  setLoading(text: string | null): void {
    this.loading.hidden = text === null;
    if (text !== null) this.loadingText.textContent = text;
  }

  // ---- what it shows -------------------------------------------------------------------------------------------------

  /** The prompt's word (null: hidden), and "2/3" when there is more than one choice. */
  setPrompt(word: string | null, more: string | null = null): void {
    this.promptButton.hidden = word === null;
    if (word === null) return;
    if (this.promptWord.textContent !== word) this.promptWord.textContent = word;
    this.promptMore.hidden = more === null;
    if (more !== null) this.promptMore.textContent = `⇄ ${more}`;
  }
  setBathroom(urge: 0 | 1 | 2 | null): void {
    this.bathButton.hidden = !urge;
    this.bathButton.classList.toggle('is-strong', urge === 2);
  }
  showNotice(text: string, seconds = 2): void {
    this.notice.textContent = text;
    this.notice.classList.add('is-on');
    clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => this.notice.classList.remove('is-on'), seconds * 1000);
  }
  setReadout(lines: readonly string[] | null): void {
    this.readout.hidden = !lines;
    if (lines) { const t = lines.join('\n'); if (this.readout.textContent !== t) this.readout.textContent = t; }
  }

  // ---- the picture as an input ---------------------------------------------------------------------------------------

  /** The drag, pinch, taps and hover since the last frame (then cleared). */
  takeInput(): ViewInput {
    const out: ViewInput = { ...this.input, taps: [...this.input.taps] };
    this.input.dragX = 0; this.input.dragY = 0; this.input.pinch = 0; this.input.panX = 0; this.input.panY = 0; this.input.twist = 0; this.input.taps.length = 0;
    return out;
  }

  private wireView(): void {
    const r = this.root;
    const at = (e: PointerEvent | WheelEvent) => { const b = r.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    r.addEventListener('pointerdown', (e) => {
      if (e.target !== r && !(e.target as HTMLElement).classList.contains('hs-canvas') && !(e.target as HTMLElement).classList.contains('hs-ui')) return;
      // (a new touch with no finger left anywhere: anything kept from a lost finger is let go -- GDM v0.2.157)
      if (e.isPrimary) this.pointers.clear();
      try { r.setPointerCapture(e.pointerId); } catch { /* (not capturable) */ }
      const p = at(e);
      this.pointers.set(e.pointerId, p);
      if (this.pointers.size === 1) this.tapFrom = { id: e.pointerId, x: p.x, y: p.y, t: performance.now() };
      else { this.tapFrom = null; this.pinchFrom = this.spread(); }
      e.preventDefault();
    });
    r.addEventListener('pointermove', (e) => {
      const p = at(e);
      if (e.pointerType === 'mouse') this.input.hover = p;
      const was = this.pointers.get(e.pointerId);
      if (!was) return;
      if (this.pointers.size === 1) { this.input.dragX += p.x - was.x; this.input.dragY += p.y - was.y; }
      // (v0.3.113 two fingers: their middle's move pans, their turn twists)
      const pair = this.pointers.size === 2 ? this.pairNow() : null;
      this.pointers.set(e.pointerId, p);
      if (pair) {
        const now = this.pairNow();
        this.input.panX += now.x - pair.x; this.input.panY += now.y - pair.y;
        let turn = now.angle - pair.angle;
        if (turn > Math.PI) turn -= 2 * Math.PI; else if (turn < -Math.PI) turn += 2 * Math.PI;
        this.input.twist += turn;
      }
      if (this.pointers.size === 2) {
        const now = this.spread();
        if (this.pinchFrom > 0 && now > 0) this.input.pinch += Math.log(this.pinchFrom / now);
        this.pinchFrom = now;
      }
      if (this.tapFrom && this.tapFrom.id === e.pointerId && Math.hypot(p.x - this.tapFrom.x, p.y - this.tapFrom.y) > TAP_SLOP) this.tapFrom = null;
    });
    const up = (e: PointerEvent) => {
      const t = this.tapFrom;
      if (t && t.id === e.pointerId && (performance.now() - t.t) / 1000 <= TAP_SECONDS) this.input.taps.push({ x: t.x, y: t.y });
      if (t && t.id === e.pointerId) this.tapFrom = null;
      this.pointers.delete(e.pointerId);
      this.pinchFrom = this.pointers.size === 2 ? this.spread() : 0;
    };
    r.addEventListener('pointerup', up);
    r.addEventListener('pointercancel', (e) => { this.pointers.delete(e.pointerId); this.tapFrom = null; });
    r.addEventListener('lostpointercapture', (e) => { this.pointers.delete(e.pointerId); });
    r.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.input.hover = null; });
    r.addEventListener('wheel', (e) => { e.preventDefault(); this.input.pinch += Math.sign(e.deltaY) * 0.12; }, { passive: false });
    r.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  /** The two fingers' middle and the angle from one to the other. */
  private pairNow(): { x: number; y: number; angle: number } {
    const [a, b] = [...this.pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, angle: Math.atan2(b.y - a.y, b.x - a.x) };
  }
  private spread(): number {
    const ps = [...this.pointers.values()];
    return ps.length >= 2 ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) : 0;
  }

  dispose(): void {
    this.close();
    this.root.remove();
  }

  /**
   * v0.3.109 THE TASK MENU at a point of the picture (a card selected, then a thing tapped): a title and its choices;
   * a pick (or a touch anywhere else) closes it.
   */
  showTaskMenu(x: number, y: number, title: string, items: { word: string; go: () => void }[]): void {
    const m = this.taskMenu;
    const head = el('div', 'hs-task-title', m, title);
    m.replaceChildren(head, ...items.map((it) => {
      const b = el('button', 'hs-task-item', m, it.word);
      b.type = 'button';
      b.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); this.hideTaskMenu(); it.go(); });
      return b;
    }));
    m.hidden = false;
    const w = this.ui.clientWidth, h = this.ui.clientHeight, mw = m.offsetWidth, mh = m.offsetHeight;
    m.style.left = `${Math.round(Math.max(6, Math.min(w - mw - 6, x - mw / 2)))}px`;
    m.style.top = `${Math.round(Math.max(6, Math.min(h - mh - 6, y + 12)))}px`;
    this.menuAway ??= (e: PointerEvent) => { if (!this.taskMenu.contains(e.target as Node)) this.hideTaskMenu(); };
    removeEventListener('pointerdown', this.menuAway, true);
    setTimeout(() => { if (!this.taskMenu.hidden && this.menuAway) addEventListener('pointerdown', this.menuAway, true); }, 0);
  }
  /** v0.3.109 on Auto the character cards where the vitals card is; played by hand, the vitals card. */
  setAutoLook(auto: boolean): void {
    // (v0.3.131 the portraits are always in the top bar; the vitals card shows under it only when played by hand)
    this.vitalsSlot.classList.toggle('is-away', auto);
    if (!auto) this.hideTaskMenu();
  }
  hideTaskMenu(): void {
    this.taskMenu.hidden = true;
    if (this.menuAway) removeEventListener('pointerdown', this.menuAway, true);
  }
  private menuAway: ((e: PointerEvent) => void) | null = null;

  /** v0.3.104 CAM held: the ten cameras listed just under it (the one on marked); a pick closes it. */
  showCamList(items: { id: string; name: string }[], on: string, pick: (id: string) => void): void {
    const list = this.camList;
    list.replaceChildren(...items.map((it) => {
      const b = el('button', it.id === on ? 'hs-cam-item is-on' : 'hs-cam-item', list, it.name);
      b.type = 'button';
      b.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); list.hidden = true; pick(it.id); });
      return b;
    }));
    const r = this.viewButton.getBoundingClientRect(), w = this.ui.getBoundingClientRect();
    list.style.top = `${Math.round(r.bottom - w.top + 4)}px`;
    list.style.right = `${Math.max(4, Math.round(w.right - r.left + 6))}px`;
    list.hidden = false;
    const away = (e: PointerEvent) => { if (!list.contains(e.target as Node)) { list.hidden = true; removeEventListener('pointerdown', away, true); } };
    setTimeout(() => addEventListener('pointerdown', away, true), 0);
  }
}

/** A button that acts on the touch going down (and stops it reaching the picture). */
function tap(b: HTMLElement, fn: () => void): void {
  b.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); fn(); });
}
