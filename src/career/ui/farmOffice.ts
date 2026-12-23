/* =====================================================================
   career/ui/farmOffice.ts — THE FARM OFFICE: ONE PANEL, FIVE TABS (v0.3.119, Chapter 1; Trello C1.1; v0.3.124 Trello 03.10).

   Opened by tapping the money chip (moneyHud.ts). Closes with ✕ or a tap outside it.
     MARKET   — the harvested stock, a row a crop: how many, the price each, their value, Sell; Sell all at the foot.
     BUILD    — v0.3.124 the three planter sizes (price, footprint, crop per harvest, growth): "Place" closes the office and
                starts build mode at the farm (the ghost planter to drag, turn and confirm: homestead/career/farmBeds.ts);
                charged only when it is placed.
     PLANTERS — v0.3.124 every planter: what grows in it, its Manual / Auto Bot switch and what an Auto Bot plants next
                (a crop or 🎲 Random); filters (All, Auto, Manual, Ready, Empty) and Auto All / Manual All.
     BOTS     — the bots' income rate (+$/h, worked out from the Auto planters, and what they really made in the last hour);
                each bot: "Farming Bot 1", its level, efficiency and XP, and what it is doing now (the shared workforce: no
                planters of its own); then "Buy Farming Bot N · $600".
     LEDGER   — the money's last lines, newest first: the time, what for, + in / − out.
   It only SHOWS the economy and asks the module (economyModule.ts) to act: the module moves the money (career/economy.ts),
   raises the story's triggers and saves. Big tap targets throughout (44 px and more).
   ===================================================================== */
import { ECONOMY, cropDef, cropIn, planterDef, type CropId, type PlanterSize } from '../economyConfig';
import { botAt, botGate, growth, isReady, nextBotPrice, planterGate, type BedId, type CropPolicy, type EconomyState, type Manage, type PlanterState } from '../economy';
import { chapterDef } from '../chapterConfig';
import { CHAPTER_GATES } from '../chapterGate';
import { bedName, botLevel, botName, botRatePerHour, clockTime, duration, lastHourBotNet, money, signedMoney, signedAmount, stockValue } from './format';

export type OfficeTab = 'market' | 'build' | 'planters' | 'bots' | 'ledger';
export type PlanterFilter = 'all' | 'auto' | 'manual' | 'ready' | 'empty';

/** What the office asks the module to do (the module moves the money, triggers the story and saves). */
export interface OfficeActions {
  sell(crop: CropId): void;
  sellAll(): void;
  buyBot(): void;
  /** v0.3.124 start placing a planter of this size (the office closes) */
  build(size: PlanterSize): void;
  setManage(id: BedId, m: Manage): void;
  /** v0.3.124 every planter shown (`ids`) set to one management */
  setManageAll(m: Manage, ids: BedId[]): void;
  setPolicy(id: BedId, p: CropPolicy): void;
}

/** How many ledger lines the LEDGER tab shows. */
const LEDGER_SHOWN = 40;
/** How often the open office refreshes its growing planters, its bots and the last hour (seconds). */
const TICK = 1;

const CROPS = Object.keys(ECONOMY.crops) as CropId[];
const SIZES = Object.keys(ECONOMY.planters) as PlanterSize[];
const POLICIES: CropPolicy[] = ['lettuce', 'carrots', 'tomatoes', 'random'];
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const policyIcon = (p: CropPolicy): string => (p === 'random' ? '🎲' : cropDef(p).icon);
const policyName = (p: CropPolicy): string => (p === 'random' ? 'Random' : cropDef(p).name);

/** A planter's line in the office: what it holds now. */
export function planterLine(s: EconomyState, p: PlanterState, now: number = Date.now()): string {
  const job = s.jobs.find((j) => j.planter === p.id);
  if (job) return `🤖 ${job.kind === 'harvest' ? 'Harvesting' : 'Planting'} ${cropDef(job.crop).name.toLowerCase()}`;
  if (!p.crop) return 'Empty';
  const def = cropDef(p.crop);
  return isReady(p, now) ? `${def.icon} ${def.name} · ready` : `${def.icon} ${def.name} · ${Math.floor(growth(p, now) * 100)}%`;
}

/** The planters a filter shows. */
export function filterPlanters(s: EconomyState, f: PlanterFilter, now: number = Date.now()): PlanterState[] {
  return s.planters.filter((p) => f === 'all' || (f === 'auto' && p.manage === 'auto') || (f === 'manual' && p.manage === 'manual')
    || (f === 'ready' && isReady(p, now)) || (f === 'empty' && !p.crop));
}

/** What a bot is doing now, in words. */
export function botDoing(s: EconomyState, botId: string, now: number = Date.now()): string {
  const b = s.bots.find((x) => x.id === botId);
  if (!b) return '';
  const job = b.job ? s.jobs.find((j) => j.id === b.job) : undefined;
  if (job) {
    const where = bedName(job.planter);
    if (now < b.arriveAt) return `Flying to ${where}`;
    return `${job.kind === 'harvest' ? 'Harvesting' : 'Planting'} ${where}`;
  }
  const p = botAt(b, now);
  return Math.hypot(p.x - b.toX, p.z - b.toZ) > 0.05 ? 'Heading to its dock' : 'Resting at its dock';
}

export class FarmOffice {
  readonly overlay: HTMLDivElement;
  private cashEl: HTMLElement;
  private body: HTMLElement;
  private tabs: HTMLButtonElement[];
  private tab: OfficeTab = 'market';
  private filter: PlanterFilter = 'all';
  private tickT = 0;

  /**
   * @param foot v0.3.131 a button along the office's foot (the Side Rail: "📍 Locate the planters"), or none
   */
  constructor(ui: HTMLElement, private economy: EconomyState, private actions: OfficeActions, foot?: { label: string; go: () => void }) {
    const o = document.createElement('div');
    o.className = 'cu-overlay cu-office-overlay';
    o.hidden = true;
    o.innerHTML = `
      <div class="cu-office cu-glass" role="dialog" aria-label="Farm Office">
        <div class="cu-office-head">
          <div class="cu-office-title"><b>FARM OFFICE</b><span class="cu-office-cash"></span></div>
          <button type="button" class="cu-close" data-act="close" aria-label="Close">✕</button>
        </div>
        <div class="cu-tabs">
          <button type="button" class="cu-tab" data-tab="market">MARKET</button>
          <button type="button" class="cu-tab" data-tab="build">BUILD</button>
          <button type="button" class="cu-tab" data-tab="planters">PLANTERS</button>
          <button type="button" class="cu-tab" data-tab="bots">BOTS</button>
          <button type="button" class="cu-tab" data-tab="ledger">LEDGER</button>
        </div>
        <div class="cu-body"></div>
      </div>`;
    if (foot) {
      const f = document.createElement('div');
      f.className = 'cu-office-foot';
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'hs-act is-flat'; b.textContent = foot.label;
      b.addEventListener('click', (e) => { e.stopPropagation(); foot.go(); });
      f.appendChild(b);
      o.querySelector('.cu-office')!.appendChild(f);
    }
    this.cashEl = o.querySelector('.cu-office-cash')!;
    this.body = o.querySelector('.cu-body')!;
    this.tabs = [...o.querySelectorAll<HTMLButtonElement>('.cu-tab')];
    // (one listener for every button in it; a tap on the dim backdrop itself closes it)
    o.addEventListener('click', this.onClick);
    ui.appendChild(o);
    this.overlay = o;
  }

  get isOpen(): boolean { return !this.overlay.hidden; }

  open(tab: OfficeTab = this.tab): void {
    this.tab = tab;
    this.overlay.hidden = false;
    this.render();
  }

  close(): void { this.overlay.hidden = true; }

  /** The economy changed: shown again if open. */
  refresh(): void { if (this.isOpen) this.render(); }

  frame(dt: number): void {
    if (!this.isOpen) return;
    this.tickT += dt;
    if (this.tickT < TICK) return;
    this.tickT = 0;
    // (only the parts that change with time: growth, the bots' doings and the last hour; the buttons stay put under a finger)
    const now = Date.now();
    for (const e of this.body.querySelectorAll<HTMLElement>('[data-grow]')) {
      const p = this.economy.planters.find((x) => x.id === e.dataset.grow);
      if (p) e.textContent = planterLine(this.economy, p, now);
    }
    for (const e of this.body.querySelectorAll<HTMLElement>('[data-doing]')) e.textContent = botDoing(this.economy, e.dataset.doing!, now);
    const last = this.body.querySelector<HTMLElement>('[data-last-hour]');
    if (last) last.textContent = signedMoney(lastHourBotNet(this.economy.ledger));
  }

  private onClick = (e: MouseEvent): void => {
    const t = e.target as HTMLElement;
    if (t === this.overlay) { this.close(); return; }
    const b = t.closest<HTMLElement>('[data-act], [data-tab], [data-filter]');
    if (!b || (b as HTMLButtonElement).disabled) return;
    if (b.dataset.tab) { this.tab = b.dataset.tab as OfficeTab; this.render(); this.body.scrollTop = 0; return; }
    if (b.dataset.filter) { this.filter = b.dataset.filter as PlanterFilter; this.render(); return; }
    switch (b.dataset.act) {
      case 'close': this.close(); break;
      case 'sell': this.actions.sell(b.dataset.crop as CropId); break;
      case 'sell-all': this.actions.sellAll(); break;
      case 'buy-bot': this.actions.buyBot(); break;
      case 'build': this.close(); this.actions.build(b.dataset.size as PlanterSize); return;
      case 'manage': this.actions.setManage(b.dataset.id!, b.dataset.m as Manage); break;
      case 'manage-all': this.actions.setManageAll(b.dataset.m as Manage, filterPlanters(this.economy, this.filter).map((p) => p.id)); break;
      case 'policy': this.actions.setPolicy(b.dataset.id!, b.dataset.p as CropPolicy); break;
    }
    // (the module's action changes the economy, whose events refresh this; drawn again here too for actions without one)
    const keep = this.body.scrollTop;
    this.refresh();
    this.body.scrollTop = keep;
  };

  private render(): void {
    this.cashEl.textContent = money(this.economy.cash);
    for (const b of this.tabs) b.classList.toggle('is-on', b.dataset.tab === this.tab);
    const keep = this.body.scrollTop;
    this.body.innerHTML = this.tab === 'market' ? this.market() : this.tab === 'build' ? this.build() : this.tab === 'planters' ? this.planters()
      : this.tab === 'bots' ? this.bots() : this.ledger();
    this.body.scrollTop = keep;
  }

  // ---- MARKET ----------------------------------------------------------------------------------------------------
  private market(): string {
    const s = this.economy;
    const rows = CROPS.map((crop) => {
      const def = cropDef(crop), n = s.stock[crop] ?? 0;
      return `<div class="cu-row">
        <span class="cu-row-icon">${def.icon}</span>
        <span class="cu-row-main"><b>${def.name}</b><small>${n.toLocaleString('en-US')} in stock · ${money(def.price)} each</small></span>
        <span class="cu-row-value">${money(n * def.price)}</span>
        <button type="button" class="cu-btn" data-act="sell" data-crop="${crop}" ${n ? '' : 'disabled'}>Sell</button>
      </div>`;
    }).join('');
    const total = stockValue(s.stock);
    return `${rows}
      ${total ? '' : '<div class="cu-empty">Nothing in stock yet. Harvest a ready planter and sell it here.<br>(Your bots sell their own harvests.)</div>'}
      <button type="button" class="cu-btn is-wide" data-act="sell-all" ${total ? '' : 'disabled'}>Sell all · ${money(total)}</button>`;
  }

  // ---- BUILD (v0.3.124) ------------------------------------------------------------------------------------------
  private build(): string {
    const s = this.economy;
    const owned = (size: PlanterSize) => s.planters.filter((p) => p.size === size).length;
    // (v0.3.133 the farm full, or the chapter's limit reached: "Opens in Chapter 2")
    const gate = planterGate(s), full = gate !== null;
    const cards = SIZES.map((size) => {
      const d = planterDef(size), can = !full && s.cash + 1e-9 >= d.price;
      const crops = CROPS.map((c) => { const x = cropIn(c, size); return `${x.icon} ${x.yield} · ${duration(x.growSeconds)}`; }).join(' &nbsp; ');
      return `<div class="cu-build">
        <div class="cu-build-head">
          <span class="cu-build-pic is-${size}"><i></i></span>
          <span class="cu-row-main"><b>${d.name} planter</b><small>${d.w} × ${d.d} m · crops grow ${Math.round(d.growthCut * 100)}% faster · ${owned(size)} owned</small></span>
          <span class="cu-row-value">${money(d.price)}</span>
        </div>
        <div class="cu-note">Each harvest: ${crops}</div>
        <button type="button" class="cu-btn is-wide is-cyan${gate ? ' is-gated' : ''}" data-act="build" data-size="${size}" ${can ? '' : 'disabled'}>${gate ? `🔒 ${gate}` : can ? `Place a ${d.name.toLowerCase()} planter` : `Need ${money(d.price - s.cash)} more`}</button>
      </div>`;
    }).join('');
    const limit = chapterDef(s.chapter).limits.planters;
    return `${CHAPTER_GATES.on ? this.limitLine('🌱 Planters', s.planters.length, limit) : ''}<div class="cu-note">Drag it where you want it, turn it with ⟳, and place it. You pay when it's placed. Press and hold a planter to move, turn or sell it.</div>${cards}`;
  }

  /** v0.3.133 how many of the chapter's limit are owned (more than it, in an older career: all kept) */
  private limitLine(what: string, have: number, limit: number): string {
    return `<div class="cu-limit"><b>${what} ${have.toLocaleString('en-US')}/${limit}</b><span>Chapter ${chapterDef(this.economy.chapter).number} limit</span></div>`;
  }

  // ---- PLANTERS (v0.3.124) ---------------------------------------------------------------------------------------
  private planters(): string {
    const s = this.economy, now = Date.now();
    if (!s.planters.length) return '<div class="cu-empty">No planters yet.<br>Buy and place one from the BUILD tab.</div>';
    const filters: [PlanterFilter, string][] = [['all', 'All'], ['auto', '🤖 Auto'], ['manual', '✋ Manual'], ['ready', 'Ready'], ['empty', 'Empty']];
    const shown = filterPlanters(s, this.filter, now);
    const autoN = s.planters.filter((p) => p.manage === 'auto').length;
    const out: string[] = [];
    out.push(`<div class="cu-filters">${filters.map(([f, label]) => `<button type="button" class="cu-chip${this.filter === f ? ' is-on' : ''}" data-filter="${f}">${label}</button>`).join('')}</div>`);
    out.push(`<div class="cu-all">
      <span class="cu-note">${autoN} of ${s.planters.length} on Auto Bot${s.bots.length ? ` · ${s.bots.length} bot${s.bots.length === 1 ? '' : 's'}` : ' · no bots yet'}</span>
      <button type="button" class="cu-btn is-cyan" data-act="manage-all" data-m="auto" ${shown.length ? '' : 'disabled'}>Auto all</button>
      <button type="button" class="cu-btn" data-act="manage-all" data-m="manual" ${shown.length ? '' : 'disabled'}>Manual all</button>
    </div>`);
    if (!shown.length) out.push('<div class="cu-empty">None match this filter.</div>');
    for (const p of shown) {
      const seg = (['manual', 'auto'] as const).map((m) => `<button type="button" class="cu-seg${p.manage === m ? ' is-on' : ''}" data-act="manage" data-id="${p.id}" data-m="${m}">${m === 'manual' ? '✋' : '🤖'}</button>`).join('');
      const picks = POLICIES.map((pol) => `<button type="button" class="cu-crop${p.policy === pol ? ' is-on' : ''}" data-act="policy" data-id="${p.id}" data-p="${pol}" aria-label="Bots plant ${esc(policyName(pol))}" title="${esc(policyName(pol))}">${policyIcon(pol)}</button>`).join('');
      out.push(`<div class="cu-bed">
        <span class="cu-bed-name"><b>${bedName(p.id)} · ${planterDef(p.size).name}</b><small data-grow="${p.id}">${planterLine(s, p, now)}</small><small>${p.manage === 'auto' ? `Bots plant ${policyName(p.policy)}` : 'Manual · family only'}</small></span>
        <span class="cu-segs">${seg}</span>
        <span class="cu-crops">${picks}</span>
      </div>`);
    }
    return out.join('');
  }

  // ---- BOTS ------------------------------------------------------------------------------------------------------
  private bots(): string {
    const s = this.economy, now = Date.now();
    const rate = botRatePerHour(s);
    const out: string[] = [];
    out.push(`<div class="cu-rate">
      <div><small>Bots earn</small><b>${signedMoney(rate)}/h</b></div>
      <div><small>Last hour (net)</small><b data-last-hour>${signedMoney(lastHourBotNet(s.ledger))}</b></div>
    </div>`);
    const autoN = s.planters.filter((p) => p.manage === 'auto').length;
    out.push(`<div class="cu-note">The bots share the work of every Auto Bot planter (${autoN} now): any free bot plants, harvests and sells, even while you're away. More bots get more done.</div>`);
    if (!s.bots.length) out.push('<div class="cu-empty">No bots yet. A Farming Bot works your Auto Bot planters by itself.</div>');
    for (const bot of s.bots) {
      const lv = botLevel(bot.xp);
      const xpText = lv.max ? 'Top efficiency' : `${lv.into} / ${lv.need} XP to Lv ${lv.level + 1}`;
      out.push(`<div class="cu-bot">
        <div class="cu-bot-head">
          <span class="cu-row-icon">🤖</span>
          <span class="cu-row-main"><b>${botName(bot.id)} · Lv ${lv.level}</b><small>${Math.round(lv.efficiency * 100)}% efficiency · <span data-doing="${bot.id}">${botDoing(s, bot.id, now)}</span></small></span>
        </div>
        <div class="cu-note">${xpText}</div>
        <div class="cu-xp"><i style="width:${lv.max ? 100 : Math.round((lv.into / lv.need) * 100)}%"></i></div>
      </div>`);
    }
    if (CHAPTER_GATES.on) out.push(this.limitLine('🤖 Farming Bots', s.bots.length, chapterDef(s.chapter).limits.bots));
    const price = nextBotPrice(s), gate = botGate(s);
    if (price === null) out.push('<button type="button" class="cu-btn is-wide" disabled>Every bot bought</button>');
    else if (gate) out.push(`<button type="button" class="cu-btn is-wide is-gated" disabled>🔒 ${botName(`bot-${s.bots.length + 1}`)} · ${money(price)} · ${gate}</button>`);
    else {
      const name = botName(`bot-${s.bots.length + 1}`);
      const can = s.cash + 1e-9 >= price;
      out.push(`<button type="button" class="cu-btn is-wide is-cyan" data-act="buy-bot" ${can ? '' : 'disabled'}>${can ? `Buy ${name} · ${money(price)}` : `${name} · ${money(price)} (need ${money(price - s.cash)} more)`}</button>`);
    }
    return out.join('');
  }

  // ---- LEDGER ----------------------------------------------------------------------------------------------------
  private ledger(): string {
    const lines = this.economy.ledger.slice(-LEDGER_SHOWN).reverse();
    if (!lines.length) return '<div class="cu-empty">No money moved yet.</div>';
    const now = Date.now();
    return `<div class="cu-ledger">${lines.map((l) => `<div class="cu-line">
      <time>${clockTime(l.at, now)}</time>
      <span>${esc(l.note ?? l.reason)}</span>
      <b class="${l.amount >= 0 ? 'is-in' : 'is-out'}">${signedAmount(l)}</b>
    </div>`).join('')}</div>`;
  }

  dispose(): void {
    this.overlay.removeEventListener('click', this.onClick);
    this.overlay.remove();
  }
}
