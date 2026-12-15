/* =====================================================================
   homestead/career/economyModule.ts — THE CAREER'S MONEY ON SCREEN: HUD, FARM OFFICE, OFFLINE CARD
   (v0.3.119, Chapter 1 "A New Beginning"; Trello C1.1, a CareerModule in careerLink.ts MODULES).

   What it adds to the Homestead (career/ui/):
     • the MONEY CHIP (moneyHud.ts): the cash always shown, counting up and down on the economy's 'cash' events;
       tapping it opens…
     • the FARM OFFICE (farmOffice.ts): MARKET (sell the harvested stock), BOT DOCK (the bots, their beds' replant crop,
       buy the next bot, the +$/h rate), LEDGER (the money's last lines);
     • the OFFLINE CARD (offlineCard.ts), once, when the career opened with bot harvests from the time away.
   It is the one place the player's money actions happen (career/economy.ts sell / buyBot, a bed's autoCrop), so it
   raises their STORY TRIGGERS ('sold', 'bot-bought', 'offline-collected') — only for what the player does while
   playing, never for the catch-up itself — and SAVES every economy change (the economy alone: saveEconomy, cheap, a
   moment after the last change; the whole slot's ctx.saveNow is left to the Homestead's own saves).
   ===================================================================== */
import '../../career/ui/careerUi.css';
import { ECONOMY, type CropId } from '../../career/economyConfig';
import { bedOf, botFor, buyBot, onEconomy, saveEconomy, sell, setAutoCrop, type BedId } from '../../career/economy';
import { storyTrigger } from '../../career/story/storyTypes';
import { MoneyHud } from '../../career/ui/moneyHud';
import { FarmOffice } from '../../career/ui/farmOffice';
import { OfflineCard } from '../../career/ui/offlineCard';
import { botName, botRatePerHour, money, signedMoney } from '../../career/ui/format';
import type { CareerContext, CareerModule } from './careerLink';

/** Seconds after the last economy change before it is saved (many changes in a row: one save). */
const SAVE_AFTER = 0.8;
/** How often the chip's income line is worked out again (seconds; the bots' efficiency grows with their work). */
const RATE_EVERY = 2;

class EconomyModule implements CareerModule {
  readonly id = 'economy';
  private hud: MoneyHud | null = null;
  private office: FarmOffice | null = null;
  private away: OfflineCard | null = null;
  private stop: (() => void) | null = null;
  private saveTimer = 0;
  private rateT = RATE_EVERY;
  /** the offline card waits for the Homestead's loading screen to go */
  private awayPending = false;

  open(ctx: CareerContext): void {
    const s = ctx.economy;
    this.office = new FarmOffice(ctx.ui, s, {
      sell: (crop) => this.sell(ctx, [crop]),
      sellAll: () => this.sell(ctx, Object.keys(ECONOMY.crops) as CropId[]),
      buyBot: () => this.buyBot(ctx),
      setAutoCrop: (bed, crop) => this.setAutoCrop(ctx, bed, crop),
    });
    this.hud = new MoneyHud(ctx.ui, s.cash, () => this.office?.open());
    // (the economy's events: the chip counts, the open office redraws, every change saved a moment later)
    this.stop = onEconomy((e) => {
      if (e.type === 'cash') this.hud?.setCash(s.cash);
      if (e.type === 'bots' || e.type === 'bed') this.rateT = RATE_EVERY;
      this.office?.refresh();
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
      this.hud.setSub(rate > 0 ? `${signedMoney(rate)}/h` : 'Farm Office');
    }
  }

  close(ctx: CareerContext): void {
    this.stop?.(); this.stop = null;
    this.awayPending = false;
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = 0; saveEconomy(ctx.slot, ctx.economy); }
    this.hud?.dispose(); this.hud = null;
    this.office?.dispose(); this.office = null;
    this.away?.dispose(); this.away = null;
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
    const bot = buyBot(ctx.economy);
    if (!bot) { ctx.notice('Not enough money for the next bot yet', 2); return; }
    storyTrigger({ type: 'bot-bought', what: bot.id });
    const unpicked = bot.beds.some((id) => !bedOf(ctx.economy, id).autoCrop);
    ctx.notice(unpicked ? `${botName(bot.id)} bought: pick its crops` : `${botName(bot.id)} is at work!`, 2.4);
    this.saveSoon(ctx);
  }

  /** The crop a bot replants in a bed (the economy has no event for this: saved straight away). */
  private setAutoCrop(ctx: CareerContext, bed: BedId, crop: CropId): void {
    if (!botFor(ctx.economy, bed)) return;
    setAutoCrop(ctx.economy, bed, crop);   // (the contract's setter: the beds hear it)
    this.rateT = RATE_EVERY;
    this.saveSoon(ctx);
  }

  /** The economy saved a moment after its last change (its own key only: cheap). */
  private saveSoon(ctx: CareerContext): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => { this.saveTimer = 0; saveEconomy(ctx.slot, ctx.economy); }, SAVE_AFTER * 1000);
  }
}

export const economyModule: CareerModule = new EconomyModule();
