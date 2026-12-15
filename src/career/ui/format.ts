/* =====================================================================
   career/ui/format.ts — THE CAREER UI'S PURE HELPERS (v0.3.119, Chapter 1; Trello C1.1).

   Money, times, bot names and levels, and the bots' income rate, worked out without the page (tests call them
   directly). The money HUD, the Farm Office and the offline card all use these, so they always agree.
   ===================================================================== */
import { ECONOMY, botEfficiency, cropDef, xpToLevel, type CropId } from '../economyConfig';
import type { EconomyState, LedgerLine, ProductionReport } from '../economy';

/** "$1,240" (cents only when there are some: "$1,240.50"). Negative: "-$20". */
export function money(n: number): string {
  const v = Math.round(Math.abs(n) * 100) / 100;
  const whole = Number.isInteger(v);
  const s = v.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 });
  return `${n < 0 && v > 0 ? '-' : ''}$${s}`;
}

/** "+$60" / "−$20" (a true minus sign, for the ledger and the HUD's pop). */
export function signedMoney(n: number): string {
  return `${n < 0 ? '−' : '+'}${money(Math.abs(n))}`;
}

/** A length of time: "45s", "12m", "4h", "9h 12m". */
export function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** A ledger line's time: "3:05 PM" today, "Dec 14 3:05 PM" on another day. */
export function clockTime(at: number, now: number = Date.now()): string {
  const d = new Date(at), n = new Date(now);
  const t = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const sameDay = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  return sameDay ? t : `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} ${t}`;
}

/** "bot-3" → "Farming Bot 3". */
export function botName(id: string): string {
  const n = /(\d+)$/.exec(id)?.[1];
  return n ? `Farming Bot ${n}` : 'Farming Bot';
}

/** "bed-2" → "Bed 2". */
export function bedName(id: string): string {
  const n = /(\d+)$/.exec(id)?.[1];
  return n ? `Bed ${n}` : 'Bed';
}

/** A bot's level from its experience (economyConfig.ts xpToLevel): its level (0 = new), XP into it, XP the level needs. */
export interface BotLevel { level: number; into: number; need: number; efficiency: number; max: boolean }
export function botLevel(xp: number): BotLevel {
  let level = 0, left = Math.max(0, xp);
  while (left >= xpToLevel(level)) { left -= xpToLevel(level); level++; }
  const efficiency = botEfficiency(xp);
  return { level, into: left, need: xpToLevel(level), efficiency, max: efficiency >= ECONOMY.bots.efficiency.max - 1e-9 };
}

/**
 * THE BOTS' STEADY INCOME, dollars an hour: each bed a bot tends, replanting its chosen crop, earns
 * (yield × price − seeds) every (growSeconds + turnaroundSeconds) ÷ efficiency. A bed with no crop chosen earns nothing.
 * (Deterministic, as the simulation is: right from the moment a bot is bought, no measuring window to wait for.)
 */
export function botRatePerHour(state: Pick<EconomyState, 'bots' | 'beds'>): number {
  let rate = 0;
  for (const bot of state.bots) {
    const eff = botEfficiency(bot.xp);
    for (const bedId of bot.beds) {
      const bed = state.beds.find((b) => b.id === bedId);
      const crop = bed?.autoCrop;
      if (!crop) continue;
      const def = cropDef(crop);
      const cycle = (def.growSeconds + ECONOMY.bots.turnaroundSeconds) / eff;
      rate += ((def.yield * def.price - def.seedCost) * 3600) / cycle;
    }
  }
  return Math.round(rate * 100) / 100;
}

/** Is a ledger line the bots' own work (their sales and the seeds they bought: economy.ts `advance` marks them 🤖)? */
export const isBotLine = (l: LedgerLine): boolean => (l.reason === 'sale' || l.reason === 'seeds') && !!l.note?.startsWith('🤖');

/** What the bots actually netted in the last hour (from the ledger, offline catch-up included). */
export function lastHourBotNet(ledger: readonly LedgerLine[], now: number = Date.now()): number {
  const from = now - 3600 * 1000;
  let sum = 0;
  for (const l of ledger) if (l.at > from && l.at <= now && isBotLine(l)) sum += l.amount;
  return Math.round(sum * 100) / 100;
}

/** The offline card's harvests, by crop (in the crops' own order): how many harvests, items and dollars each. */
export interface CropTally { crop: CropId; harvests: number; count: number; dollars: number }
export function harvestsByCrop(report: ProductionReport): CropTally[] {
  const out: CropTally[] = [];
  for (const crop of Object.keys(ECONOMY.crops) as CropId[]) {
    const hs = report.harvests.filter((h) => h.crop === crop);
    if (!hs.length) continue;
    out.push({ crop, harvests: hs.length, count: hs.reduce((a, h) => a + h.count, 0), dollars: hs.reduce((a, h) => a + h.dollars, 0) });
  }
  return out;
}

/** Did the time away hit the offline cap (ECONOMY.offline.maxHours)? */
export const wasCapped = (report: ProductionReport): boolean => report.seconds >= ECONOMY.offline.maxHours * 3600 - 1;

/** The market value of the harvested stock (what Sell all would pay). */
export function stockValue(stock: Record<CropId, number>): number {
  let v = 0;
  for (const crop of Object.keys(ECONOMY.crops) as CropId[]) v += (stock[crop] ?? 0) * cropDef(crop).price;
  return Math.round(v * 100) / 100;
}
