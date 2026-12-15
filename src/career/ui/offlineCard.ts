/* =====================================================================
   career/ui/offlineCard.ts — "WHILE YOU WERE AWAY" (v0.3.119, Chapter 1; Trello C1.1).

   Shown once when a career opens and its bots worked during the time away (CareerContext.offline, with harvests):
   the time counted (and that it stopped at the 12-hour cap, when it did), the harvests by crop, the seeds the bots
   paid for, and the net earned. Anthill Airways' welcome-back card, in TOTL's look.

   COLLECT ONLY CONFIRMS: the catch-up (career/economy.ts catchUp) already wrote every sale and seed into the ledger,
   once. Nothing is paid here, so the money can never be paid twice. (Joshua's rules: 100% of the net, no bonus run.)
   ===================================================================== */
import { ECONOMY, cropDef } from '../economyConfig';
import type { ProductionReport } from '../economy';
import { duration, harvestsByCrop, money, signedMoney, wasCapped } from './format';

export class OfflineCard {
  readonly overlay: HTMLDivElement;

  /** @param onCollect called once, when Collect is tapped (the module raises the story's trigger) */
  constructor(ui: HTMLElement, report: ProductionReport, onCollect: () => void) {
    const o = document.createElement('div');
    o.className = 'cu-overlay cu-away-overlay';
    const capped = wasCapped(report);
    const rows = harvestsByCrop(report).map((t) => {
      const def = cropDef(t.crop);
      return `<div class="cu-row">
        <span class="cu-row-icon">${def.icon}</span>
        <span class="cu-row-main"><b>${def.name}</b><small>${t.harvests} harvest${t.harvests === 1 ? '' : 's'} · ${t.count.toLocaleString('en-US')} sold</small></span>
        <span class="cu-row-value">${money(t.dollars)}</span>
      </div>`;
    }).join('');
    const sold = report.harvests.reduce((a, h) => a + h.dollars, 0);
    o.innerHTML = `
      <div class="cu-away cu-glass" role="dialog" aria-label="While you were away">
        <h2>While you were away</h2>
        <div class="cu-away-time">Your bots kept farming for <em>${duration(report.seconds)}</em>${capped ? `<br>(the most counted: the ${ECONOMY.offline.maxHours}-hour cap)` : ''}</div>
        <div class="cu-away-list">${rows}</div>
        <div class="cu-away-sum">
          <span>Harvests sold</span><b>${signedMoney(sold)}</b>
          <span>Seeds paid</span><b>${signedMoney(-report.seedsBought)}</b>
        </div>
        <div class="cu-away-net${report.net < 0 ? ' is-out' : ''}">${signedMoney(report.net)}</div>
        <button type="button" class="cu-btn is-wide" data-act="collect">Collect</button>
      </div>`;
    const collect = o.querySelector<HTMLButtonElement>('[data-act="collect"]')!;
    collect.addEventListener('click', () => {
      if (o.hidden) return;
      o.hidden = true;
      onCollect();
      o.remove();
    }, { once: true });
    ui.appendChild(o);
    this.overlay = o;
  }

  get isOpen(): boolean { return this.overlay.isConnected && !this.overlay.hidden; }

  dispose(): void { this.overlay.remove(); }
}
