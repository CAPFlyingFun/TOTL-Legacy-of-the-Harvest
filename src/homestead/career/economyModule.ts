/* =====================================================================
   homestead/career/economyModule.ts — THE CAREER'S MONEY ON SCREEN: HUD, FARM OFFICE, OFFLINE CARD
   (v0.3.119, Chapter 1 "A New Beginning"; Trello C1.1, a CareerModule in careerLink.ts MODULES).

   What it adds to the Homestead (career/ui/):
     • the MONEY CHIP (moneyHud.ts): the cash always shown, counting up and down on the economy's 'cash' events;
       tapping it opens…
     • the FARM OFFICE (farmOffice.ts): MARKET (sell the harvested stock), BUILD (place a planter), PLANTERS (Manual /
       Auto Bot and crop policy each, Auto all / Manual all), BOTS (the shared workforce, buy the next bot, the +$/h
       rate), LEDGER (the money's last lines);
     • the OFFLINE CARD (offlineCard.ts), once, when the career opened with bot harvests from the time away.
   It is the one place the player's money actions happen (career/economy.ts sell / buyBot, a bed's autoCrop), so it
   raises their STORY TRIGGERS ('sold', 'bot-bought', 'offline-collected') — only for what the player does while
   playing, never for the catch-up itself — and SAVES every economy change (the economy alone: saveEconomy, cheap, a
   moment after the last change; the whole slot's ctx.saveNow is left to the Homestead's own saves).
   ===================================================================== */
import '../../career/ui/careerUi.css';
import { ECONOMY, type CropId } from '../../career/economyConfig';
import { botGate, buyBot, onEconomy, saveEconomy, sell, setManage, setManageAll, setPolicy, type BedId, type CropPolicy, type Manage } from '../../career/economy';
import type { PlanterSize } from '../../career/economyConfig';
import { FARM_BUILD_EVENT } from './farmBeds';
import { storyTrigger } from '../../career/story/storyTypes';
import { MoneyHud } from '../../career/ui/moneyHud';
import { FarmOffice } from '../../career/ui/farmOffice';
import { OfflineCard } from '../../career/ui/offlineCard';
import { botName, botRatePerHour, money, signedMoney } from '../../career/ui/format';
import type { CareerContext, CareerModule } from './careerLink';
import { CURRENCY } from '../../career/economy';
import { RailDrawer, mk, railButton } from '../ui/rail';
import type { OfficeTab } from '../../career/ui/farmOffice';

/** Seconds after the last economy change before it is saved (many changes in a row: one save). */
const SAVE_AFTER = 0.8;
/** How often the chip's income line is worked out again (seconds; the bots' efficiency grows with their work). */
const RATE_EVERY = 2;

class EconomyModule implements CareerModule {
  readonly id = 'economy';
  private hud: MoneyHud | null = null;
  private office: FarmOffice | null = null;
  /** v0.3.131 the Side Rail's wallet drawer */
  private wallet: RailDrawer | null = null;
  private away: OfflineCard | null = null;
  private stop: (() => void) | null = null;
  private saveTimer = 0;
  private rateT = RATE_EVERY;
  /** the offline card waits for the Homestead's loading screen to go */
  private awayPending = false;

  open(ctx: CareerContext): void {
    const s = ctx.economy, rail = ctx.rail;
    this.office = new FarmOffice(rail?.drawerHost ?? ctx.ui, s, {
      sell: (crop) => this.sell(ctx, [crop]),
      sellAll: () => this.sell(ctx, Object.keys(ECONOMY.crops) as CropId[]),
      buyBot: () => this.buyBot(ctx),
      // (v0.3.124 the farm places it: build mode, charged when placed)
      build: (size: PlanterSize) => dispatchEvent(new CustomEvent(FARM_BUILD_EVENT, { detail: { size } })),
      setManage: (id: BedId, m: Manage) => { setManage(ctx.economy, id, m); this.changed(ctx); },
      setManageAll: (m: Manage, ids: BedId[]) => { setManageAll(ctx.economy, m, ids); this.changed(ctx); },
      setPolicy: (id: BedId, p: CropPolicy) => { setPolicy(ctx.economy, id, p); this.changed(ctx); },
    }, rail ? { label: '📍 Locate the planters', go: () => { rail.closeAll(); rail.locate('planters'); } } : undefined);
    // (v0.3.131 the Side Rail: the money in the top bar opens the wallet; 🌱 Farm on the left rail opens the office)
    if (rail) {
      const office = this.office;
      rail.register('farm', { open: (tab) => office.open(tab as OfficeTab | undefined), close: () => office.close(), isOpen: () => office.isOpen });
      this.wallet = new RailDrawer(rail.drawerHost, 'Economy', 'Your wallet', [], (body) => this.walletBody(ctx, body));
      rail.register('wallet', this.wallet);
    }
    this.hud = new MoneyHud(rail?.walletSlot ?? ctx.ui, s.cash, () => (rail ? rail.toggle('wallet') : this.office?.open()));
    // (the economy's events: the chip counts, the open office redraws, every change saved a moment later)
    this.stop = onEconomy((e) => {
      // (v0.3.133 a planter, a bot or the field bought too: each showed on the top bar only at the next sale. The bots' own
      //  seeds stay quiet until then, as before)
      if (e.type === 'cash' || e.type === 'planters' || e.type === 'bots' || e.type === 'field') this.hud?.setCash(s.cash);
      if (e.type === 'bots' || e.type === 'bed' || e.type === 'planters') this.rateT = RATE_EVERY;
      this.office?.refresh();
      this.wallet?.refresh();
      this.saveSoon(ctx);
    });
    // (the time away: shown once, as soon as the Homestead's loading screen is down; see frame)
    this.awayPending = !!(ctx.offline && ctx.offline.harvests.length);
  }

  /** The offline card, once: its money is already in the ledger, so Collect only confirms (and tells the story). */
  private showAway(ctx: CareerContext): void {
    const off = ctx.offline;
    this.awayPending = false;
    if (!off) return;
    this.away = new OfflineCard(ctx.ui, off, () => {
      this.away = null;
      storyTrigger({ type: 'offline-collected', amount: off.net });
    });
  }

  frame(dt: number, ctx: CareerContext): void {
    if (this.awayPending) {
      const loading = ctx.ui.parentElement?.querySelector<HTMLElement>('.hs-loading');
      if (!loading || loading.hidden) this.showAway(ctx);
    }
    this.hud?.frame(dt);
    this.office?.frame(dt);
    this.rateT += dt;
    if (this.rateT >= RATE_EVERY && this.hud) {
      this.rateT = 0;
      const rate = botRatePerHour(ctx.economy);
      this.hud.setSub(rate > 0 ? `${signedMoney(rate)}/h` : ctx.rail ? 'Wallet' : 'Farm Office');
    }
  }

  close(ctx: CareerContext): void {
    this.stop?.(); this.stop = null;
    this.awayPending = false;
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = 0; saveEconomy(ctx.slot, ctx.economy); }
    this.hud?.dispose(); this.hud = null;
    this.office?.dispose(); this.office = null;
    this.wallet?.dispose(); this.wallet = null;
    this.away?.dispose(); this.away = null;
  }

  /** v0.3.131 THE WALLET DRAWER: the four currencies, what the bots earn, and the way to the Exchange. */
  private walletBody(ctx: CareerContext, body: HTMLElement): void {
    const e = ctx.economy, rail = ctx.rail;
    const grid = mk('div', 'hs-walletgrid', body);
    for (const [c, v] of [['cash', money(e.cash)], ['shards', e.shards.toLocaleString()], ['tokens', e.tokens.toLocaleString()], ['crystals', e.crystals.toLocaleString()]] as const) {
      const d = mk('div', '', grid);
      mk('small', '', d, `${CURRENCY[c].icon} ${CURRENCY[c].name}`);
      mk('strong', '', d, v);
    }
    const rate = botRatePerHour(e);
    mk('p', '', body, rate > 0 ? `Your Farming Bots earn about ${signedMoney(rate)} an hour, even while you're away.` : 'Cash comes from selling your harvest. Farming Bots earn it while you are away.');
    mk('p', '', body, '⬢ Shards and 🎟 Tokens come from finished League matches; 💎 Crystals from the A.R.C.H. Exchange.');
    if (rail) {
      railButton(body, '💎 Open the A.R.C.H. Exchange', () => rail.open('league', 'exchange')).classList.add('hs-wide');
      railButton(body, '🌱 Farm Office: market, bots, ledger', () => rail.open('farm'), 'flat').classList.add('hs-wide');
    }
  }

  // ---- THE PLAYER'S MONEY ACTIONS (each one a story trigger, each one saved) ---------------------------------------

  private sell(ctx: CareerContext, crops: CropId[]): void {
    let total = 0;
    for (const crop of crops) {
      const dollars = sell(ctx.economy, crop);
      if (dollars > 0) { total += dollars; storyTrigger({ type: 'sold', what: crop, amount: dollars }); }
    }
    if (total > 0) ctx.notice(`Sold for ${money(total)}`, 1.6);
    this.saveSoon(ctx);
  }

  private buyBot(ctx: CareerContext): void {
    const gate = botGate(ctx.economy), bot = buyBot(ctx.economy);
    if (!bot && gate) { ctx.notice(`🔒 More Farming Bots: ${gate}`, 2.4); return; }
    if (!bot) { ctx.notice('Not enough money for the next bot yet', 2); return; }
    storyTrigger({ type: 'bot-bought', what: bot.id });
    const auto = ctx.economy.planters.some((p) => p.manage === 'auto');
    ctx.notice(auto ? `${botName(bot.id)} is at work!` : `${botName(bot.id)} bought: set planters to Auto Bot`, 2.4);
    this.saveSoon(ctx);
  }

  /** v0.3.124 a planter's management or crop policy changed: the rate worked out again, saved, the story told. */
  private changed(ctx: CareerContext): void {
    this.rateT = RATE_EVERY;
    if (ctx.economy.planters.some((p) => p.manage === 'auto')) storyTrigger({ type: 'auto-set' });
    this.saveSoon(ctx);
  }

  /** The economy saved a moment after its last change (its own key only: cheap). */
  private saveSoon(ctx: CareerContext): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => { this.saveTimer = 0; saveEconomy(ctx.slot, ctx.economy); }, SAVE_AFTER * 1000);
  }
}

export const economyModule: CareerModule = new EconomyModule();
