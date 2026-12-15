/* =====================================================================
   career/ui/farmOffice.ts — THE FARM OFFICE: ONE PANEL, THREE TABS (v0.3.119, Chapter 1; Trello C1.1).

   Opened by tapping the money chip (moneyHud.ts). Closes with ✕ or a tap outside it.
     MARKET   — the harvested stock, a row a crop: how many, the price each, their value, Sell; Sell all at the foot.
     BOT DOCK — the bots' income rate (+$/h, worked out from the beds' cycles, and what they really made in the last
                hour); each bot: "Farming Bot 1", its level, efficiency and XP to the next level, its beds — what each
                grows now and the crop the bot replants there (the player picks it: the bed's `autoCrop`); then
                "Buy Farming Bot N · $600" (dimmed, its price still shown, when it can't be afforded).
     LEDGER   — the money's last lines, newest first: the time, what for, + in / − out.
   It only SHOWS the economy and asks the module (economyModule.ts) to act: the module moves the money (career/economy.ts),
   raises the story's triggers and saves. Big tap targets throughout (44 px and more).
   ===================================================================== */
import { ECONOMY, cropDef, type CropId } from '../economyConfig';
import { growth, isReady, nextBotPrice, type BedId, type EconomyState } from '../economy';
import { bedName, botLevel, botName, botRatePerHour, clockTime, lastHourBotNet, money, signedMoney, stockValue } from './format';

export type OfficeTab = 'market' | 'bots' | 'ledger';

/** What the office asks the module to do (the module moves the money, triggers the story and saves). */
export interface OfficeActions {
  sell(crop: CropId): void;
  sellAll(): void;
  buyBot(): void;
  setAutoCrop(bed: BedId, crop: CropId): void;
}

/** How many ledger lines the LEDGER tab shows. */
const LEDGER_SHOWN = 40;
/** How often the open office refreshes its growing beds and the last hour (seconds). */
const TICK = 1;

const CROPS = Object.keys(ECONOMY.crops) as CropId[];
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export class FarmOffice {
  readonly overlay: HTMLDivElement;
  private cashEl: HTMLElement;
  private body: HTMLElement;
  private tabs: HTMLButtonElement[];
  private tab: OfficeTab = 'market';
  private tickT = 0;

  constructor(ui: HTMLElement, private economy: EconomyState, private actions: OfficeActions) {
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
          <button type="button" class="cu-tab" data-tab="bots">BOT DOCK</button>
          <button type="button" class="cu-tab" data-tab="ledger">LEDGER</button>
        </div>
        <div class="cu-body"></div>
      </div>`;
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
    // (only the parts that change with time: the beds' growth and the last hour; the buttons stay put under a finger)
    if (this.tab === 'bots') {
      for (const e of this.body.querySelectorAll<HTMLElement>('[data-grow]')) e.textContent = this.bedLine(e.dataset.grow as BedId);
      const last = this.body.querySelector<HTMLElement>('[data-last-hour]');
      if (last) last.textContent = signedMoney(lastHourBotNet(this.economy.ledger));
    }
  }

  private onClick = (e: MouseEvent): void => {
    const t = e.target as HTMLElement;
    if (t === this.overlay) { this.close(); return; }
    const b = t.closest<HTMLElement>('[data-act], [data-tab]');
    if (!b || (b as HTMLButtonElement).disabled) return;
    if (b.dataset.tab) { this.tab = b.dataset.tab as OfficeTab; this.render(); this.body.scrollTop = 0; return; }
    switch (b.dataset.act) {
      case 'close': this.close(); break;
      case 'sell': this.actions.sell(b.dataset.crop as CropId); break;
      case 'sell-all': this.actions.sellAll(); break;
      case 'buy-bot': this.actions.buyBot(); break;
      case 'auto': this.actions.setAutoCrop(b.dataset.bed as BedId, b.dataset.crop as CropId); break;
    }
    // (the module's action changes the economy, whose events refresh this; drawn again here too for actions without one)
    this.refresh();
  };

  private render(): void {
    this.cashEl.textContent = money(this.economy.cash);
    for (const b of this.tabs) b.classList.toggle('is-on', b.dataset.tab === this.tab);
    this.body.innerHTML = this.tab === 'market' ? this.market() : this.tab === 'bots' ? this.bots() : this.ledger();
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
      ${total ? '' : '<div class="cu-empty">Nothing in stock yet. Harvest a ready bed and sell it here.<br>(Your bots sell their own harvests.)</div>'}
      <button type="button" class="cu-btn is-wide" data-act="sell-all" ${total ? '' : 'disabled'}>Sell all · ${money(total)}</button>`;
  }

  // ---- BOT DOCK --------------------------------------------------------------------------------------------------
  private bedLine(id: BedId): string {
    const bed = this.economy.beds.find((b) => b.id === id);
    if (!bed?.crop) return 'Empty';
    const def = cropDef(bed.crop);
    return isReady(bed) ? `${def.icon} ${def.name} · ready` : `${def.icon} ${def.name} · ${Math.floor(growth(bed) * 100)}% grown`;
  }

  private bots(): string {
    const s = this.economy;
    const rate = botRatePerHour(s);
    const out: string[] = [];
    out.push(`<div class="cu-rate">
      <div><small>Bots earn</small><b>${signedMoney(rate)}/h</b></div>
      <div><small>Last hour (net)</small><b data-last-hour>${signedMoney(lastHourBotNet(s.ledger))}</b></div>
    </div>`);
    if (!s.bots.length) out.push('<div class="cu-empty">No bots yet. A Farming Bot tends your beds by itself: it harvests, sells and replants, even while you are away.</div>');
    for (const bot of s.bots) {
      const lv = botLevel(bot.xp);
      const xpText = lv.max ? 'Top efficiency' : `${lv.into} / ${lv.need} XP to Lv ${lv.level + 1}`;
      const beds = bot.beds.map((id) => {
        const bed = s.beds.find((b) => b.id === id)!;
        const picks = CROPS.map((crop) => `<button type="button" class="cu-crop${bed.autoCrop === crop ? ' is-on' : ''}" data-act="auto" data-bed="${id}" data-crop="${crop}" aria-label="Replant ${esc(cropDef(crop).name)}" title="${esc(cropDef(crop).name)}">${cropDef(crop).icon}</button>`).join('');
        const replant = bed.autoCrop ? `Replants ${cropDef(bed.autoCrop).name}` : '<span class="cu-pick">Pick what it plants →</span>';
        return `<div class="cu-bed">
          <span class="cu-bed-name"><b>${bedName(id)}</b><small data-grow="${id}">${this.bedLine(id)}</small><small>${replant}</small></span>
          <span class="cu-crops">${picks}</span>
        </div>`;
      }).join('');
      out.push(`<div class="cu-bot">
        <div class="cu-bot-head">
          <span class="cu-row-icon">🤖</span>
          <span class="cu-row-main"><b>${botName(bot.id)} · Lv ${lv.level}</b><small>${Math.round(lv.efficiency * 100)}% efficiency · ${bot.beds.length} bed${bot.beds.length === 1 ? '' : 's'} tended</small></span>
        </div>
        <div class="cu-note">${xpText}</div>
        <div class="cu-xp"><i style="width:${lv.max ? 100 : Math.round((lv.into / lv.need) * 100)}%"></i></div>
        ${beds || '<div class="cu-note">No bed for it to tend yet.</div>'}
      </div>`);
    }
    const price = nextBotPrice(s);
    if (price === null) out.push('<button type="button" class="cu-btn is-wide" disabled>Every bot bought</button>');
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
      <b class="${l.amount >= 0 ? 'is-in' : 'is-out'}">${signedMoney(l.amount)}</b>
    </div>`).join('')}</div>`;
  }

  dispose(): void {
    this.overlay.removeEventListener('click', this.onClick);
    this.overlay.remove();
  }
}
