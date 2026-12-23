/* =====================================================================
   homestead/career/workshopModule.ts — THE A.R.C.H. WORKSHOP ON THE FARM (v0.3.130, Trello 03.12).

   A CareerModule (careerLink.ts MODULES). While the workshop is open (its key handed over with the career's first
   completed League match: career/equipment/equipmentMatch.ts) and someone of the family is inside it:
     • the Story hears 'workshop-entered' once a visit (Chapter 1's "Open the A.R.C.H. Workshop");
     • a 🛠 WORKSHOP button shows on the HUD, opening the workshop's card:
         MARKERS — each type: owned or 🔒, its shared level and magazine, its copies (condition, berth, cleaning countdown,
           who carries it) with Buy (🎟), Upgrade (⬢), Rack / Clean / Stop and "give to Aurora / Nathan";
         FACILITIES — the terminal, the next berth, the three training stations and the course, each with its 💵 price.
       Markers and upgrades are bought at the terminal (so it is bought first); cleaning needs a bought berth.
   Everything bought is paid through the economy's one `transact` and saved with ctx.saveNow (equipmentShop.ts).
   Its own elements only; all removed on close.
   ===================================================================== */
import '../../career/league/league.css';
import type { CareerContext, CareerModule } from './careerLink';
import { storyTrigger } from '../../career/story/storyTypes';
import { CURRENCY } from '../../career/economy';
import { insideWorkshop } from '../world/farm/workshopInterior';
import { STERLINGS, firstName, loadProfiles, type CharacterId } from '../../characters/profiles';
import { WEAPONS } from '../../sim/config';
import { EQUIPMENT, MARKER_TYPES, STATION_IDS, conditionText, type StationId } from '../../career/equipment/equipmentConfig';
import {
  choose, cleaningLeft, conditionAt, copiesOfType, freeBerth, holderOf, isCleaning, levelOf, nextCopyPrice, nextLevelHelps,
  nextUpgradePrice, rack, startCleaning, statsAt, stopCleaning, type EquipmentState, type MarkerCopy,
} from '../../career/equipment/equipment';
import { buyFacility, buyMarker, buyUpgrade, equipmentOf, facilityPrice, markerGate, markerName, type Facility } from '../../career/equipment/equipmentShop';
import { resetWorkshopSync, syncWorkshop } from './workshopFurnish';
import { railButton } from '../ui/rail';

/** v0.3.131 has this career's family been inside the workshop since its key came? (the Side Rail's first-visit card) */
const VISIT_KEY = (ctx: CareerContext): string => `totl-workshop-visited-${ctx.slot}-${ctx.career.created}`;
function visited(ctx: CareerContext): boolean { try { return localStorage.getItem(VISIT_KEY(ctx)) === '1'; } catch { return true; } }
function markVisited(ctx: CareerContext): void { try { localStorage.setItem(VISIT_KEY(ctx), '1'); } catch { /* (no storage) */ } }

type El = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => HTMLElementTagNameMap[K];
const el: El = (tag, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
function tap(b: HTMLElement, fn: () => void): void {
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
}
const STATION_NAMES: Record<StationId, string> = { precision: 'Precision Range', coverage: 'Coverage Pad', timedRun: 'Timed Run' };
const mmss = (ms: number): string => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Is (x, z) inside the workshop's walls? */
export const inWorkshop = (p: { x: number; z: number }): boolean => insideWorkshop(p.x, p.z);

class WorkshopModule implements CareerModule {
  readonly id = 'workshop';
  private button: HTMLButtonElement | null = null;
  private card: HTMLDivElement | null = null;
  private tab: 'markers' | 'facilities' = 'markers';
  private wasInside = false;
  private tickT = 0;
  private syncT = 0;

  /** v0.3.131 where its card goes: the Side Rail's drawer place, or (no rail) the HUD */
  private host(ctx: CareerContext): HTMLElement { return ctx.rail?.drawerHost ?? ctx.ui; }

  open(ctx: CareerContext): void {
    this.wasInside = false;
    resetWorkshopSync();
    syncWorkshop(equipmentOf(ctx.economy));
    // (v0.3.131 the Side Rail's 🛠️ Workshop opens it from anywhere: locked until the key, then a first visit, then the card)
    if (ctx.rail) {
      ctx.rail.register('workshop', {
        open: (tab) => { if (tab === 'markers' || tab === 'facilities') this.tab = tab; if (this.card) this.redraw(ctx); else this.toggle(ctx); },
        close: () => this.close2(),
        isOpen: () => !!this.card,
      });
      return;
    }
    const b = (this.button = document.createElement('button'));
    b.type = 'button';
    b.className = 'hs-button hs-league hs-workshop';
    b.title = 'A.R.C.H. Workshop'; b.setAttribute('aria-label', 'A.R.C.H. Workshop');
    b.innerHTML = '🛠<small>WORKSHOP</small>';
    b.hidden = true;
    tap(b, () => this.toggle(ctx));
    ctx.ui.appendChild(b);
  }

  frame(dt: number, ctx: CareerContext): void {
    const e = equipmentOf(ctx.economy);
    const inside = e.workshopOpen && inWorkshop(ctx.playerAt());
    if (inside && !this.wasInside) {
      storyTrigger({ type: 'workshop-entered' });
      if (ctx.rail && !visited(ctx)) { markVisited(ctx); if (this.card) this.redraw(ctx); ctx.notice('🛠️ Workshop unlocked! Equipment and Build are in 🛠️ Workshop on the left rail', 3); }
    }
    this.wasInside = inside;
    if (this.button) {
      this.button.hidden = !inside;
      // (below the League's button)
      const league = ctx.ui.querySelector('.hs-league:not(.hs-workshop)') as HTMLElement | null;
      if (league) { this.button.style.right = league.style.right; this.button.style.top = `${(parseFloat(league.style.top) || 0) + 52}px`; }
    }
    if (!inside && this.card && !ctx.rail) this.close2();
    // (cleaning countdowns, and cleanings that finished while open)
    if ((this.syncT -= dt) <= 0) { this.syncT = 1; syncWorkshop(e); }
    if (this.card && (this.tickT -= dt) <= 0) { this.tickT = 1; if (e.copies.some((c) => c.cleaningSince !== null)) this.redraw(ctx); }
  }

  close(): void {
    this.button?.remove(); this.button = null;
    this.close2();
  }
  private close2(): void { this.card?.remove(); this.card = null; this.button?.classList.remove('is-on'); }

  private toggle(ctx: CareerContext): void {
    if (this.card) { this.close2(); return; }
    this.card = this.makeCard(ctx);
    this.host(ctx).appendChild(this.card);
    this.button?.classList.add('is-on');
  }
  private redraw(ctx: CareerContext): void {
    if (!this.card) return;
    const keep = this.card.scrollTop;
    this.card.remove();
    this.card = this.makeCard(ctx);
    this.host(ctx).appendChild(this.card);
    this.card.scrollTop = keep;
  }
  /** after a change: saved, the workshop's look brought up to date, the card drawn again */
  private changed(ctx: CareerContext, note?: string): void {
    ctx.saveNow();
    syncWorkshop(equipmentOf(ctx.economy));
    if (note) ctx.notice(note, 1.8);
    this.redraw(ctx);
  }

  private makeCard(ctx: CareerContext): HTMLDivElement {
    const e = equipmentOf(ctx.economy), card = el('div', 'lg-card ws-card');
    card.append(el('div', 'lg-eyebrow', '🛠 A.R.C.H. Workshop'));
    for (const t of ['pointerdown', 'touchstart', 'wheel'] as const) card.addEventListener(t, (ev) => ev.stopPropagation());
    // (v0.3.131 the Side Rail: locked until the key, then the first visit, before the workshop's own card)
    const rail = ctx.rail;
    if (rail && (!e.workshopOpen || !visited(ctx))) {
      if (e.workshopOpen && (this.wasInside || inWorkshop(ctx.playerAt()))) markVisited(ctx);
      else {
        const locked = !e.workshopOpen;
        card.append(el('span', `hs-tag${locked ? '' : ' is-amber'}`, locked ? '🔒 LOCKED' : 'KEY READY · FIRST VISIT'));
        card.append(el('div', 'lg-title', locked ? 'The workshop is locked' : 'Visit the workshop'));
        card.append(el('p', 'lg-rule', locked
          ? 'A.R.C.H. hands over the workshop key after your first finished League match. Then markers, maintenance and Mini Paint practice open here.'
          : 'A.R.C.H. has issued the key. Walk in through the big door once to unlock equipment, maintenance and training here.'));
        const acts = el('div', 'hs-acts');
        railButton(acts, '◎ Locate', () => { rail.closeAll(); rail.locate('workshop'); }, 'flat');
        if (locked) railButton(acts, '🏆 League', () => rail.open('league', 'event'));
        else railButton(acts, '↗ Go there', () => { rail.closeAll(); rail.goTo('workshop'); }, 'gold');
        card.append(acts);
        return card;
      }
    }
    const tabs = el('div', 'lg-tabs');
    for (const [id, label] of [['markers', 'MARKERS'], ['facilities', 'FACILITIES']] as const) {
      const b = el('button', `lg-tab${this.tab === id ? ' is-on' : ''}`, label); b.type = 'button';
      tap(b, () => { this.tab = id; this.redraw(ctx); });
      tabs.append(b);
    }
    card.append(tabs, this.wallet(ctx));
    if (this.tab === 'markers') this.markers(ctx, e, card); else this.facilities(ctx, e, card);
    const close = el('button', '', 'Close'); close.type = 'button';
    tap(close, () => this.close2());
    const actions = el('div', 'lg-actions'); actions.append(close); card.append(actions);
    return card;
  }

  private wallet(ctx: CareerContext): HTMLElement {
    const w = el('div', 'lg-wallet'), x = ctx.economy;
    for (const [c, t] of [['cash', `$${Math.floor(x.cash).toLocaleString()}`], ['shards', `⬢ ${x.shards.toLocaleString()}`], ['tokens', `🎟 ${x.tokens.toLocaleString()}`]] as const) {
      const b = el('b', `lg-cur is-${c}`, t); b.title = CURRENCY[c].name; w.append(b);
    }
    return w;
  }

  private buyButton(label: string, cls: string, disabled: boolean, title: string, fn: () => void): HTMLElement {
    const box = el('div', 'lg-buy'), b = el('button', `lg-buy-btn ${cls}`, label); b.type = 'button';
    b.disabled = disabled; if (title) b.title = title;
    tap(b, () => { if (!b.disabled) fn(); });
    box.append(b);
    return box;
  }

  // ---- MARKERS ----
  private markers(ctx: CareerContext, e: EquipmentState, card: HTMLElement): void {
    const now = Date.now(), names = loadProfiles();
    const nameOf = (w: CharacterId): string => (names[w] ? firstName(names[w]) : w);
    if (!e.facilities.terminal) card.append(el('p', 'lg-closed', `Buy the equipment terminal (FACILITIES) to buy and upgrade markers. Berths let markers clean themselves for free.`));
    for (const t of MARKER_TYPES) {
      const p = EQUIPMENT.markers[t], copies = copiesOfType(e, t), level = levelOf(e, t);
      const base = { magazine: WEAPONS[t]?.magazine ?? 0, reloadTime: WEAPONS[t]?.reloadTime ?? 0 };
      const now5 = statsAt(t, level, base), row = el('div', 'lg-up'), info = el('div', 'lg-up-info');
      info.append(el('b', '', `${p.active ? '' : '🔒 '}${markerName(t)}${copies.length ? ` · Lv ${level}/${EQUIPMENT.upgrades.maxLevel}` : ''}`));
      if (!p.active) info.append(el('small', '', `🎟 ${p.first.toLocaleString()} · in balance testing, coming soon`));
      else info.append(el('small', '', `Magazine ${now5.magazine}${now5.reloadTime !== base.reloadTime ? ` · reload ${now5.reloadTime}s` : ''} · ${copies.length}/${EQUIPMENT.maxCopies} owned`));
      row.append(info);
      // buy a copy (🎟)
      const cp = nextCopyPrice(e, t);
      if (cp !== null && cp > 0) {
        const short = cp - ctx.economy.tokens;
        row.append(this.buyButton(`🎟 ${cp.toLocaleString()}`, 'is-tokens', !e.facilities.terminal || short > 0, short > 0 ? `Need ${short} more Tokens` : copies.length ? 'Second copy' : 'Unlock',
          () => { if (buyMarker(ctx.economy, t).result === 'ok') this.changed(ctx, `🎯 ${markerName(t)} bought`); }));
      }
      // upgrade (⬢)
      const up = nextUpgradePrice(e, t);
      if (copies.length && p.active && up !== null) {
        const helps = nextLevelHelps(t, level, base), short = up - ctx.economy.shards;
        const next = statsAt(t, level + 1, base), gate = helps ? markerGate(ctx.economy, t) : null;
        // (v0.3.133 the chapter's limit: why, in place of the price)
        if (gate) row.append(el('span', 'lg-gate', `🔒 ${gate}`));
        else row.append(this.buyButton(helps ? `⬢ ${up.toLocaleString()}` : '—', 'is-shards', !e.facilities.terminal || !helps || short > 0,
          helps ? `Lv ${level + 1}: magazine ${next.magazine}${next.reloadTime !== now5.reloadTime ? `, reload ${next.reloadTime}s` : ''}` : 'Not available yet',
          () => { if (buyUpgrade(ctx.economy, t) === 'ok') this.changed(ctx, `⬆ ${markerName(t)} Lv ${level + 1}`); }));
      }
      card.append(row);
      for (const c of copies) card.append(this.copyRow(ctx, e, c, now, nameOf));
    }
  }

  private copyRow(ctx: CareerContext, e: EquipmentState, c: MarkerCopy, now: number, nameOf: (w: CharacterId) => string): HTMLElement {
    const row = el('div', 'lg-up ws-copy'), info = el('div', 'lg-up-info');
    const holder = holderOf(e, c.id), cond = conditionAt(c, now);
    const where = c.berth !== null ? `berth ${c.berth + 1}` : 'not racked';
    info.append(el('b', '', `${c.starterOf ? `${nameOf(c.starterOf)}'s starter` : markerName(c.type)} · ${conditionText(cond)}`));
    info.append(el('small', '', isCleaning(c, now) ? `🧽 cleaning in ${where}: ${mmss(cleaningLeft(c, now))} left` : `${where}${holder ? ` · carried by ${nameOf(holder)}` : ''}`));
    row.append(info);
    const buttons = el('div', 'lg-buy');
    const btn = (label: string, title: string, fn: () => void, disabled = false): void => {
      const b = el('button', 'lg-buy-btn', label); b.type = 'button'; b.title = title; b.disabled = disabled;
      tap(b, () => { if (!b.disabled) fn(); }); buttons.append(b);
    };
    if (c.cleaningSince !== null) btn('Stop', 'Stop cleaning (keeps what it restored)', () => { stopCleaning(e, c.id, Date.now()); this.changed(ctx); });
    else if (c.berth === null) {
      const free = freeBerth(e);
      btn('Rack', free === null ? 'Buy a berth first (FACILITIES)' : `Put it in berth ${free + 1}`, () => { if (free !== null && rack(e, c.id, free, Date.now())) this.changed(ctx); }, free === null);
    } else {
      if (cond < EQUIPMENT.condition.full) btn('Clean', 'Free: +2.75 points a minute, even while you are away', () => { if (startCleaning(e, c.id, Date.now()) === 'ok') this.changed(ctx, '🧽 Cleaning started'); });
      btn('Unrack', 'Take it off the rack', () => { rack(e, c.id, null, Date.now()); this.changed(ctx); });
    }
    // (give it to a Sterling: one copy in one pair of hands)
    for (const who of STERLINGS) {
      if (holder === who || !EQUIPMENT.markers[c.type].active) continue;
      btn(`→ ${nameOf(who)}`, `${nameOf(who)} carries it in the League`, () => {
        if (holder && holder !== who) e.loadout[holder] = null;
        if (choose(e, who, c.id, Date.now()) === 'ok') this.changed(ctx);
      }, isCleaning(c, now));
    }
    row.append(buttons);
    return row;
  }

  // ---- FACILITIES ----
  private facilities(ctx: CareerContext, e: EquipmentState, card: HTMLElement): void {
    const item = (f: Facility, name: string, what: string, done: string | null): void => {
      const row = el('div', 'lg-up'), info = el('div', 'lg-up-info');
      info.append(el('b', '', name), el('small', '', done ?? what));
      row.append(info);
      const price = facilityPrice(e, f);
      if (price !== null) {
        const short = price - ctx.economy.cash;
        row.append(this.buyButton(`$${price.toLocaleString()}`, 'is-cash', short > 0, short > 0 ? `Need $${Math.ceil(short).toLocaleString()} more` : '',
          () => { if (buyFacility(ctx.economy, f) === 'ok') this.changed(ctx, `🛠 ${name} built`); }));
      } else if (!done) row.append(el('span', 'lg-max', '—'));
      card.append(row);
    };
    const F = e.facilities;
    item('terminal', 'Equipment terminal', 'Buy, upgrade and hand out markers.', F.terminal ? '✓ Built' : null);
    const nb = F.berths;
    item('berth', `Berths · ${nb}/${EQUIPMENT.facilities.berths.length}`, `Berth ${nb + 1}: holds one marker and cleans it for free.`,
      facilityPrice(e, 'berth') === null ? (nb >= 8 ? '8 built · berths 9 and 10 coming later' : null) : null);
    for (const s of STATION_IDS) item(s, STATION_NAMES[s], 'A Mini Paint training station: free, unlimited practice.', F.stations[s] ? '✓ Built' : null);
    item('course', 'Full timed course', 'Gates, timing boards and results for one run through all three stations.',
      F.course ? '✓ Built' : STATION_IDS.every((s) => F.stations[s]) ? null : 'Needs all three stations first.');
  }
}

export const workshopModule: CareerModule = new WorkshopModule();
