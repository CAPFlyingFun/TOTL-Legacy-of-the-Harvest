/* =====================================================================
   homestead/ui/rail.ts — THE SIDE RAIL HUD (v0.3.131, Joshua's approved "TOTL Homestead Side Rail" design).

   What the Homestead's HUD offers the rest of the game (stage.ts builds it, the run and the career modules fill it):
     • DRAWERS beside the left rail (Farm, Workshop, League, Tasks, Wallet, Character, Map): one open at a time, none of
       them modal, so the rail, the top bar and the view tools stay usable; each module registers its own drawer
       (`register`) and draws its own card into `drawerHost`;
     • the WALLET slot in the top bar (the money chip, career/ui/moneyHud.ts);
     • the OBJECTIVE chip along the bottom (the story's current goal: tap it for the Tasks drawer);
     • PLACES to find: `locate` flies the map view to one and marks it, `goTo` walks the selected character there (the
       route bar shows it until they arrive or it is cleared);
     • a short TOAST over the bottom for career messages.
   ===================================================================== */

/** The drawers, in the rail's order (the first three are the rail's own buttons). */
export type DrawerId = 'farm' | 'workshop' | 'league' | 'tasks' | 'wallet' | 'character' | 'map';

/** A drawer as its owner draws it. */
export interface DrawerEntry {
  /** shown (a tab asked for, or the one it was on) */
  open(tab?: string): void;
  close(): void;
  isOpen(): boolean;
}

/** The places the HUD can find on the farm. */
export type PlaceId = 'homestead' | 'planters' | 'workshop' | 'garage' | 'field';

export interface Place {
  readonly id: PlaceId;
  readonly name: string;
  readonly icon: string;
  readonly blurb: string;
}

export const PLACES: readonly Place[] = [
  { id: 'homestead', name: 'Homestead', icon: '🏡', blurb: 'The family home: food, rest and the bathroom' },
  { id: 'planters', name: 'Planters & bot dock', icon: '🌱', blurb: 'The yard planters and the Farming Bots' },
  { id: 'workshop', name: 'A.R.C.H. Workshop', icon: '🛠️', blurb: 'Markers, maintenance and Mini Paint practice' },
  { id: 'garage', name: 'Garage', icon: '🚜', blurb: 'The farm garage, by the workshop' },
];
/** v0.3.133 the first field (Chapter 2, Trello 03.13): found from its objective, not one of the map's everyday places */
const FIELD_PLACE: Place = { id: 'field', name: 'First field', icon: '🌾', blurb: 'The land just past the house, ready to be developed' };
export const placeOf = (id: PlaceId): Place => PLACES.find((p) => p.id === id) ?? FIELD_PLACE;

/** What the HUD offers (CareerContext `rail`). */
export interface RailApi {
  /** where a drawer's card goes (positioned beside the rail, above the objective chip) */
  readonly drawerHost: HTMLElement;
  /** the top bar's wallet slot (the money chip goes in it) */
  readonly walletSlot: HTMLElement;
  register(id: DrawerId, entry: DrawerEntry): void;
  /** opens one drawer (every other one closed first) */
  open(id: DrawerId, tab?: string): void;
  /** closes it if open, else opens it */
  toggle(id: DrawerId, tab?: string): void;
  closeAll(): void;
  /** the objective chip: its line and the small line under it (null hides it) */
  objective(title: string | null, sub?: string): void;
  /** the chip glows (an objective completed) */
  flashObjective(): void;
  /** the map view over a place, a beacon on it */
  locate(place: PlaceId): void;
  /** the selected character (or the one played) walks there */
  goTo(place: PlaceId): void;
  /** a short message over the bottom */
  toast(text: string, seconds?: number): void;
}

/** A small DOM maker for the drawers' contents. */
export const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', parent?: HTMLElement | null, text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  parent?.appendChild(e);
  return e;
};

/** A button that acts on the finger going down and never turns the view under it. */
export function press(b: HTMLElement, fn: () => void): void {
  b.addEventListener('pointerdown', (e) => {
    e.stopPropagation(); e.preventDefault();
    if ((b as HTMLButtonElement).disabled) return;
    fn();
  });
}

/**
 * A DRAWER of the rail's own look (Tasks, Wallet, Character, Map, the locked Workshop): a kicker over its title, ✕,
 * optional tabs, and a scrolling body. `render` fills the body for the tab on; `refresh` draws it again.
 */
export class RailDrawer implements DrawerEntry {
  readonly root: HTMLDivElement;
  readonly body: HTMLDivElement;
  private readonly tabsEl: HTMLDivElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly kickerEl: HTMLDivElement;
  tab: string;

  constructor(private readonly host: HTMLElement, kicker: string, title: string,
    private readonly tabs: readonly { id: string; label: string }[],
    private readonly render: (body: HTMLElement, tab: string) => void,
    private readonly onClose: () => void = () => undefined) {
    this.tab = tabs[0]?.id ?? '';
    const r = (this.root = mk('div', 'hs-drawer'));
    r.setAttribute('role', 'dialog');
    r.hidden = true;
    const head = mk('div', 'hs-drawer-head', r);
    const words = mk('div', 'hs-drawer-words', head);
    this.kickerEl = mk('div', 'hs-drawer-kicker', words, kicker);
    this.titleEl = mk('h2', 'hs-drawer-title', words, title);
    const x = mk('button', 'hs-drawer-close', head, '✕');
    x.type = 'button'; x.setAttribute('aria-label', 'Close');
    press(x, () => this.close());
    this.tabsEl = mk('div', 'hs-drawer-tabs', r);
    this.tabsEl.hidden = tabs.length < 2;
    this.body = mk('div', 'hs-drawer-body', r);
    for (const t of ['pointerdown', 'touchstart', 'wheel'] as const) r.addEventListener(t, (e) => e.stopPropagation());
    host.appendChild(r);
  }

  setTitle(kicker: string, title: string): void {
    if (this.kickerEl.textContent !== kicker) this.kickerEl.textContent = kicker;
    if (this.titleEl.textContent !== title) this.titleEl.textContent = title;
  }

  isOpen(): boolean { return !this.root.hidden; }
  open(tab?: string): void {
    if (tab && this.tabs.some((t) => t.id === tab)) this.tab = tab;
    if (!this.root.isConnected) this.host.appendChild(this.root);
    this.root.hidden = false;
    this.refresh(true);
  }
  close(): void {
    if (this.root.hidden) return;
    this.root.hidden = true;
    this.onClose();
  }
  /** Drawn again (the scroll kept unless `top`). */
  refresh(top = false): void {
    if (this.root.hidden) return;
    const keep = this.body.scrollTop;
    this.tabsEl.replaceChildren(...this.tabs.map((t) => {
      const b = mk('button', `hs-drawer-tab${t.id === this.tab ? ' is-on' : ''}`, null, t.label);
      b.type = 'button';
      press(b, () => { this.tab = t.id; this.refresh(true); });
      return b;
    }));
    this.body.replaceChildren();
    this.render(this.body, this.tab);
    this.body.scrollTop = top ? 0 : keep;
  }
  dispose(): void { this.root.remove(); }
}

/** One row of a drawer: an icon, a name and a small line, and its buttons on the right. */
export function railItem(parent: HTMLElement, icon: string, name: string, small: string, cls = ''): { row: HTMLDivElement; side: HTMLDivElement } {
  const row = mk('div', `hs-item${cls ? ` ${cls}` : ''}`, parent);
  mk('div', 'hs-item-icon', row, icon);
  const info = mk('div', 'hs-item-info', row);
  mk('strong', '', info, name);
  if (small) mk('small', '', info, small);
  const side = mk('div', 'hs-item-side', row);
  return { row, side };
}

/** A drawer button: 'teal' (default), 'gold' (spend or go), 'flat'. */
export function railButton(parent: HTMLElement | null, label: string, fn: () => void, kind: 'teal' | 'gold' | 'flat' = 'teal', disabled = false): HTMLButtonElement {
  const b = mk('button', `hs-act is-${kind}`, parent, label);
  b.type = 'button';
  b.disabled = disabled;
  press(b, fn);
  return b;
}
