/* =====================================================================
   homestead/career/leagueModule.ts — THE HARVEST LEAGUE ON THE FARM (v0.3.119, Chapter 1, Trello C1.5).

   A CareerModule (careerLink.ts MODULES): one 🏆 LEAGUE button on the Homestead's HUD, just under the right-hand rail
   (clear of the character cards top left, the rail itself, the money near the top and both bottom corners), that opens
   the standard event's card: 2v2, five minutes, the $1,000 prize and its rule (winner prize × (1 + territory %), the
   others 10% of that), and "Enter". Chapter 1 has no schedule: the event is there while leagueConfig.ts says so.

   ENTER: the farm saved (ctx.saveNow), 'competition-entered' raised while the Story is listening, then
   'totl:league-enter' to career/league/leagueMatch.ts, which leaves the Homestead cleanly and starts the match.
   HOME AGAIN: the triggers kept while the Homestead was closed ('competition-finished', 'returned-home':
   career/league/league.ts) are raised on this module's FIRST FRAME, once every module (the Story's too) is open.
   v0.3.125 UPGRADES (Joshua: "in the leagues tab, you can also upgrade your equipment and stats without having to be in
   battle"): the card's second tab, the career's own battle upgrades (careerScope.ts keeps them apart from Test Battle's):
   Global Paint ATK, Global Tile HP and unit slots, and the loadout (the unit cards brought into a match). Never during a
   match: the battle's own Upgrades panel stays locked while one runs.
   v0.3.126 (Trello 03.11) ONE CURRENCY EACH, FROM THE CAREER'S WALLET: ATK and HP cost ⬢ Shards, unit slots 🎟 Tokens
   (no dollar buttons). The third tab, EXCHANGE, is the A.R.C.H. Exchange (economy.ts `exchange`): the five recipes, a
   whole number of Crystals, the gross, the fee and the net shown before Confirm; no limits. It opens after the
   career's first completed League match.
   v0.3.134 (Joshua: "add a note and make an easy place to find ... under 🏆 upgrades") MARKER CARE: the UPGRADES tab opens
   with each Sterling's marker, its condition and one tap to clean it (racked by itself; no berth yet: the way to the
   Workshop's facilities); the EVENT tab says so when a carried marker is worn, with a button to it.
   Its own elements only; all removed on close.
   ===================================================================== */
import '../../career/league/league.css';
import type { CareerContext, CareerModule } from './careerLink';
import { storyTrigger } from '../../career/story/storyTypes';
import { takeTriggers } from '../../career/league/league';
import { LEAGUE, dollars, standardEvent } from '../../career/league/leagueConfig';
import { LEAGUE_ENTER, type LeagueEnter } from '../../career/league/leagueMatch';
import { CONFIG, WEAPON_DEFAULTS } from '../../sim/config';
import { ECONOMY } from '../../career/economyConfig';
import { CHAPTER2_GOALS, LEAGUE_POINTS } from '../../career/chapterConfig';
import { CURRENCY, EXCHANGE_OPS, chapterPoints, exchange, exchangeMax, exchangeOpen, exchangeQuote, transact, type Currency, type ExchangeOp, type Leg } from '../../career/economy';
import { storyTrigger as raise } from '../../career/story/storyTypes';
import { LOADOUT_UNITS, READY_UNITS, effectiveAtk, sharedProgression, type UpgradeId } from '../../progression/progression';
import { STERLINGS, firstName, loadProfiles, type CharacterId } from '../../characters/profiles';
import { equipmentOf, markerName } from '../../career/equipment/equipmentShop';
import { cleanNow, cleaningLeft, conditionAt, copyOf, holderOf, isCleaning, markerCare, matchLoadout, stopCleaning, usable, choose } from '../../career/equipment/equipment';
import { EQUIPMENT, conditionText } from '../../career/equipment/equipmentConfig';

type El = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => HTMLElementTagNameMap[K];

/** GAME TUNING: the gap under the rail's last button, and the fewest pixels kept above the bottom-right prompt. */
const BELOW_RAIL = 10, ABOVE_PROMPT = 10;

/** A HUD button as the Homestead's own (stage.ts `tap`): acts on the finger going down, never a drag of the view. */
function tap(b: HTMLButtonElement, fn: () => void): void {
  b.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); if (!b.disabled) fn(); });
}

class LeagueModule implements CareerModule {
  readonly id = 'league';
  private button: HTMLButtonElement | null = null;
  private card: HTMLDivElement | null = null;
  private first = true;
  private placeT = 0;
  private entering = false;
  /** v0.3.125 the card's tab */
  private tab: 'event' | 'upgrades' | 'exchange' = 'event';
  /** v0.3.126 the Exchange form's recipe and quantity */
  private op: ExchangeOp = 'buy';
  private qty = 1;

  /** v0.3.131 where its card goes: the Side Rail's drawer place, or (no rail) the HUD */
  private host(ctx: CareerContext): HTMLElement { return ctx.rail?.drawerHost ?? ctx.ui; }

  open(ctx: CareerContext): void {
    this.first = true; this.entering = false;
    // (v0.3.131 the Side Rail's 🏆 League opens it as a drawer: no button of its own)
    if (ctx.rail) {
      ctx.rail.register('league', {
        open: (tab) => {
          const t = tab === 'event' || tab === 'upgrades' || tab === 'exchange' ? tab : null;
          if (t) this.tab = t;
          if (this.tab === 'exchange' && exchangeOpen(ctx.economy)) raise({ type: 'exchange-opened' });
          if (this.card) this.redraw(ctx); else this.toggle(ctx);
        },
        close: () => { if (this.card) this.toggle(ctx); },
        isOpen: () => !!this.card,
      });
      return;
    }
    const b = (this.button = document.createElement('button'));
    b.type = 'button';
    b.className = 'hs-button hs-league';
    b.title = `${LEAGUE.name}: enter a competition`;
    b.setAttribute('aria-label', `${LEAGUE.name}: enter a competition`);
    b.innerHTML = '<span aria-hidden="true">🏆</span><small>LEAGUE</small>';
    tap(b, () => this.toggle(ctx));
    ctx.ui.appendChild(b);
    this.place(ctx);
  }

  frame(dt: number, ctx: CareerContext): void {
    // (home again: the triggers kept while the match was played, raised now that the Story is listening)
    if (this.first) {
      this.first = false;
      for (const t of takeTriggers(ctx.slot, ctx.career.created)) storyTrigger(t);
    }
    if ((this.placeT -= dt) <= 0) { this.placeT = 0.5; this.place(ctx); }
    // (v0.3.130 a marker being cleaned: its countdown on the event card, once a second)
    if (this.card && this.tab !== 'exchange' && this.cleaningShown && (this.tickT -= dt) <= 0) { this.tickT = 1; this.redraw(ctx); }
  }
  private cleaningShown = false;
  private tickT = 1;

  close(): void {
    this.button?.remove(); this.button = null;
    this.card?.remove(); this.card = null;
  }

  /** Under the rail's last shown button (the rail grows and shrinks: the 🚽 comes and goes), right-aligned with it. */
  private place(ctx: CareerContext): void {
    const b = this.button;
    if (!b) return;   // (v0.3.131 none with the Side Rail)
    const rail = ctx.ui.querySelector<HTMLElement>('.hs-rail');
    const ui = ctx.ui.getBoundingClientRect();
    let top = 300, right = 8;
    if (rail) {
      let bottom = 0;
      for (const c of Array.from(rail.children) as HTMLElement[]) if (!c.hidden && c.offsetParent !== null) bottom = Math.max(bottom, c.getBoundingClientRect().bottom);
      const r = rail.getBoundingClientRect();
      top = (bottom || r.bottom) - ui.top + BELOW_RAIL;
      right = ui.right - r.right;
    }
    // (never down into the bottom-right prompt: beside the rail instead when the screen is short)
    const prompt = ctx.ui.querySelector<HTMLElement>('.hs-prompt');
    const floor = prompt && !prompt.hidden && prompt.offsetParent !== null ? prompt.getBoundingClientRect().top - ui.top - ABOVE_PROMPT : ui.height - 120;
    if (top + 44 > floor && rail) { top = rail.getBoundingClientRect().top - ui.top; right = ui.right - rail.getBoundingClientRect().left + 8; }
    b.style.top = `${Math.round(top)}px`;
    b.style.right = `${Math.round(right)}px`;
    if (this.card) this.placeCard(ctx);
  }

  private placeCard(ctx: CareerContext): void {
    const b = this.button, c = this.card;
    if (!b || !c) return;   // (v0.3.131 in the Side Rail's drawer: its CSS places it)
    const ui = ctx.ui.getBoundingClientRect(), br = b.getBoundingClientRect();
    // (to the left of the button, its top level with it, kept on screen)
    const right = ui.right - br.left + 8;
    const top = Math.max(8, Math.min(br.top - ui.top, ui.height - c.offsetHeight - 8));
    c.style.right = `${Math.round(Math.min(right, ui.width - c.offsetWidth - 8))}px`;
    c.style.top = `${Math.round(top)}px`;
  }

  private toggle(ctx: CareerContext): void {
    if (this.card) { this.card.remove(); this.card = null; this.button?.classList.remove('is-on'); return; }
    this.card = this.makeCard(ctx);
    this.host(ctx).appendChild(this.card);
    this.button?.classList.add('is-on');
    this.placeCard(ctx);
  }

  private makeCard(ctx: CareerContext): HTMLDivElement {
    const ev = standardEvent(ctx.economy.chapter);
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text) e.textContent = text;
      return e;
    };
    const card = el('div', 'lg-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', `${LEAGUE.name}: ${ev.title}`);
    card.append(el('div', 'lg-eyebrow', `🏆 ${LEAGUE.name}`));
    // (v0.3.125 two tabs: the event, and the career's upgrades between matches)
    const tabs = el('div', 'lg-tabs');
    const open = exchangeOpen(ctx.economy);
    for (const [id, label] of [['event', 'EVENT'], ['upgrades', 'UPGRADES'], ['exchange', open ? 'EXCHANGE' : '🔒 EXCHANGE']] as const) {
      const b = el('button', `lg-tab${this.tab === id ? ' is-on' : ''}`, label);
      b.type = 'button';
      tap(b, () => {
        this.tab = id; this.redraw(ctx);
        if (id === 'exchange' && exchangeOpen(ctx.economy)) raise({ type: 'exchange-opened' });
      });
      tabs.append(b);
    }
    card.append(tabs);
    this.cleaningShown = false;
    if (this.tab !== 'event') {
      card.append(this.wallet(ctx, el));
      if (this.tab === 'upgrades') { this.care(ctx, card, el); this.upgrades(ctx, card, el); } else this.exchangeTab(ctx, card, el);
      for (const t of ['pointerdown', 'touchstart', 'wheel'] as const) card.addEventListener(t, (e) => e.stopPropagation());
      return card;
    }
    card.append(el('div', 'lg-title', ev.title));
    this.wornNote(ctx, card, el);
    const facts = el('div', 'lg-facts');
    const fact = (value: string, label: string, cls = ''): HTMLElement => { const f = el('div', 'lg-fact ' + cls); f.append(el('b', '', value), el('span', '', label)); return f; };
    facts.append(fact(ev.format, 'Teams'), fact(`${ev.minutes} min`, 'Match'), fact(dollars(ev.prize), 'Prize', 'lg-money'));
    card.append(facts);
    const rule = el('p', 'lg-rule');
    rule.innerHTML = `Winner: <b>${dollars(ev.prize)} × (1 + territory %)</b>. Others: <b>${Math.round(ev.loserBase * 100)}%</b> of that. `
      + `At 80–20 the winner takes ${dollars(ev.prize * 1.8)}, the other side ${dollars(ev.prize * ev.loserBase * 1.2)}. A match ended early pays nothing.`;
    card.append(rule);
    // (v0.3.126 the battle currencies a finished match pays too)
    const cur = ECONOMY.currencies;
    card.append(el('p', 'lg-rule', `Every finished match also pays ⬢ ${cur.shardsPerMatch.toLocaleString()} Shards, win or lose, and 🎟 ${cur.tokensPerTerritoryPoint} Tokens per point of your team's territory.`));
    // (v0.3.133 Trello 03.13: League Points, the chapter's arena goal)
    if (ctx.economy.chapter === 2) {
      const pts = el('div', 'lg-balance is-points');
      pts.append(el('span', '', '🏅 League Points'), el('b', '', `${Math.min(CHAPTER2_GOALS.leaguePoints, chapterPoints(ctx.economy))}/${CHAPTER2_GOALS.leaguePoints}`));
      card.append(pts, el('p', 'lg-rule', `A win earns ${LEAGUE_POINTS.win}, a draw ${LEAGUE_POINTS.draw}, a loss ${LEAGUE_POINTS.loss}.`));
    }
    // (the farm's money now: what a prize adds to)
    const bal = el('div', 'lg-balance');
    bal.append(el('span', '', `${ctx.career.name} balance`), el('b', '', dollars(ctx.economy.cash)));
    card.append(bal);
    if (!ev.available) card.append(el('p', 'lg-closed', 'No competition is open right now.'));
    const blocked = this.markers(ctx, card, el);
    const actions = el('div', 'lg-actions');
    const go = el('button', 'lg-enter', '▶ Enter');
    go.type = 'button'; go.disabled = !ev.available || blocked;
    tap(go, () => this.enter(ctx));
    const no = el('button', '', 'Not now');
    no.type = 'button';
    tap(no, () => this.toggle(ctx));
    actions.append(go, no);
    card.append(actions);
    // (a finger on the card never turns the view under it)
    for (const t of ['pointerdown', 'touchstart', 'wheel'] as const) card.addEventListener(t, (e) => e.stopPropagation());
    return card;
  }

  /** v0.3.125 the open card drawn again (a tab changed, something bought) */
  private redraw(ctx: CareerContext, top = false): void {
    if (!this.card) return;
    const keep = top ? 0 : this.card.scrollTop;
    this.card.remove();
    this.card = this.makeCard(ctx);
    this.host(ctx).appendChild(this.card);
    this.placeCard(ctx);
    this.card.scrollTop = keep;
  }

  /**
   * v0.3.130 THE MARKERS (Trello 03.12): what Aurora and Nathan will carry, its condition, and — when a chosen marker is
   * being cleaned — the way on: carry another usable one, or stop cleaning (keeping what it restored). Returns true while
   * someone would carry nothing (then ▶ Enter waits for "Stop cleaning"; it never needs a purchase).
   */
  private markers(ctx: CareerContext, card: HTMLDivElement, el: El): boolean {
    const now = Date.now(), e = equipmentOf(ctx.economy, now), names = loadProfiles();
    const cast = [...STERLINGS].sort((a) => (a === 'sterling-aurora' ? -1 : 1)) as CharacterId[];
    const carried = matchLoadout(e, cast, now);
    const box = el('div', 'lg-markers');
    box.append(el('div', 'lg-markers-h', '🎯 Markers'));
    let blocked = false;
    for (const who of cast) {
      const name = names[who] ? firstName(names[who]) : who;
      const chosen = copyOf(e, e.loadout[who]), take = carried[who];
      const row = el('div', 'lg-up'), info = el('div', 'lg-up-info');
      const cond = (c: NonNullable<typeof take>): string => (e.workshopOpen ? ` · ${conditionText(conditionAt(c, now))}` : '');
      info.append(el('b', '', `${name} · ${take ? markerName(take.type) + cond(take) : 'no marker free'}`));
      if (chosen && isCleaning(chosen, now)) {
        this.cleaningShown = true;
        const left = Math.ceil(cleaningLeft(chosen, now) / 1000);
        info.append(el('small', '', `🧽 ${markerName(chosen.type)} is cleaning: ${conditionText(conditionAt(chosen, now))}, ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left`
          + (take ? ` — carrying ${take.id === chosen.id ? 'it' : 'another ' + markerName(take.type)} instead` : '')));
        const stop = el('button', 'lg-buy-btn', 'Stop cleaning'); stop.type = 'button';
        stop.title = 'Keeps everything it has restored so far';
        tap(stop, () => { stopCleaning(e, chosen.id, Date.now()); ctx.saveNow(); ctx.notice(`🧽 ${name}'s ${markerName(chosen.type)}: cleaning stopped at ${conditionText(chosen.condition)}`, 2); this.redraw(ctx); });
        const b = el('div', 'lg-buy'); b.append(stop); row.append(info, b);
      } else {
        // (another usable copy nobody else carries: offered as a swap)
        const others = e.copies.filter((c) => c.id !== take?.id && usable(e, c, now) && (holderOf(e, c.id) === null || holderOf(e, c.id) === who) && !Object.values(carried).some((t) => t?.id === c.id));
        row.append(info);
        if (others.length) {
          const next = others[0];
          const sw = el('button', 'lg-buy-btn', `Use ${markerName(next.type)}`); sw.type = 'button';
          tap(sw, () => { if (choose(e, who, next.id, Date.now()) === 'ok') { ctx.saveNow(); this.redraw(ctx); } });
          const b = el('div', 'lg-buy'); b.append(sw); row.append(b);
        }
      }
      if (!take) blocked = true;
      box.append(row);
    }
    if (blocked) box.append(el('p', 'lg-closed', 'Stop a cleaning to play now (it keeps what it has restored).'));
    card.append(box);
    return blocked;
  }

  /** v0.3.134 the Sterlings, Aurora first, and their first names */
  private family(): { cast: CharacterId[]; name: (w: CharacterId) => string } {
    const names = loadProfiles();
    return { cast: [...STERLINGS].sort((a) => (a === 'sterling-aurora' ? -1 : 1)) as CharacterId[], name: (w) => (names[w] ? firstName(names[w]) : w) };
  }

  /** v0.3.134 THE NOTE on the event card: a carried marker is worn (never blocks ▶ Enter) */
  private wornNote(ctx: CareerContext, card: HTMLDivElement, el: El): void {
    const { cast, name } = this.family();
    const worn = markerCare(equipmentOf(ctx.economy), cast, Date.now()).filter((c) => c.worn);
    if (!worn.length) return;
    const box = el('div', 'lg-worn'), words = el('div', 'lg-worn-words');
    words.append(el('b', '', worn.length > 1 ? '🧽 Your markers are worn' : `🧽 ${name(worn[0].who)}'s marker is worn`),
      el('small', '', `${worn.map((c) => `${name(c.who)} ${conditionText(c.condition)}`).join(' · ')}. Worn markers paint less, so clean them first.`));
    const go = el('button', 'lg-buy-btn is-cash', 'Clean'); go.type = 'button';
    tap(go, () => { this.tab = 'upgrades'; this.redraw(ctx, true); });
    box.append(words, go);
    card.append(box);
  }

  /** v0.3.134 MARKER CARE, first on the UPGRADES tab: each Sterling's marker, its condition, and one tap to clean it. */
  private care(ctx: CareerContext, card: HTMLDivElement, el: El): void {
    const e = equipmentOf(ctx.economy), { cast, name } = this.family(), rows = markerCare(e, cast, Date.now());
    if (!rows.length) return;   // (before the workshop opens nothing wears)
    const clock = (ms: number): string => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    const box = el('div', 'lg-care');
    box.append(el('div', 'lg-markers-h', '🧽 Marker care'));
    for (const c of rows) {
      const row = el('div', 'lg-up'), info = el('div', 'lg-up-info'), low = c.condition < EQUIPMENT.condition.wornBelow;
      info.append(el('b', '', `${name(c.who)} · ${markerName(c.copy.type)} · ${conditionText(c.condition)}`));
      const bar = el('div', `lg-cond${low ? ' is-low' : ''}`), fill = el('i'); fill.style.width = `${c.condition / 100}%`; bar.append(fill);
      info.append(bar, el('small', '', c.clean === 'cleaning' ? `Cleaning: ${clock(c.left)} left, even while you're away` : c.clean === 'full' ? 'Spotless' : c.clean === 'no-berth' ? 'Needs a cleaning berth' : c.clean === 'berths-full' ? 'Every berth is in use' : `Free · takes ${clock(c.toFull)}`));
      row.append(info);
      const side = el('div', 'lg-buy');
      if (c.clean === 'ok') {
        const b = el('button', 'lg-buy-btn is-cash', 'Clean'); b.type = 'button';
        tap(b, () => { if (cleanNow(e, c.copy.id, Date.now()) === 'ok') { ctx.saveNow(); ctx.notice(`🧽 ${name(c.who)}'s ${markerName(c.copy.type)}: cleaning started`, 2); } this.redraw(ctx); });
        side.append(b);
      } else if (c.clean === 'cleaning') {
        this.cleaningShown = true;
        const b = el('button', 'lg-buy-btn', 'Stop'); b.type = 'button'; b.title = 'Keeps everything it has restored so far';
        tap(b, () => { stopCleaning(e, c.copy.id, Date.now()); ctx.saveNow(); this.redraw(ctx); });
        side.append(b);
      } else if (c.clean === 'full') side.append(el('span', 'lg-max', '✓'));
      row.append(side);
      box.append(row);
    }
    // (no berth, or none free: they are built in the Workshop's facilities)
    if (rows.some((c) => c.clean === 'no-berth' || c.clean === 'berths-full') && ctx.rail) {
      const b = el('button', 'lg-buy-btn lg-care-go', '🛠️ Build a berth in the Workshop'); b.type = 'button';
      tap(b, () => ctx.rail!.open('workshop', 'facilities'));
      box.append(b);
    }
    box.append(el('p', 'lg-rule', `Each finished match wears a marker by ${EQUIPMENT.condition.wearPerBattle / 100}%. Cleaning is free. A marker being cleaned can't be carried, but you can stop anytime and keep what it restored.`));
    card.append(box);
  }

  /** v0.3.126 the career's four balances */
  private wallet(ctx: CareerContext, el: El): HTMLElement {
    const e = ctx.economy, w = el('div', 'lg-wallet');
    const cell = (c: Currency, text: string): void => { const b = el('b', `lg-cur is-${c}`, text); b.title = CURRENCY[c].name; w.append(b); };
    cell('cash', dollars(e.cash));
    cell('shards', `⬢ ${e.shards.toLocaleString()}`);
    cell('tokens', `🎟 ${e.tokens.toLocaleString()}`);
    cell('crystals', `💎 ${e.crystals.toLocaleString()}`);
    return w;
  }

  /** v0.3.125 THE UPGRADES TAB (v0.3.126: ATK and HP for ⬢ Shards, unit slots for 🎟 Tokens, from the career's wallet) */
  private upgrades(ctx: CareerContext, card: HTMLDivElement, el: El): void {
    const p = sharedProgression();
    if (!p) { card.append(el('p', 'lg-closed', 'Upgrades are not available right now.')); return; }
    const st = p.state, e = ctx.economy;
    const pay = (c: 'shards' | 'tokens', what: string) => (cost: number): boolean => {
      const ok = transact(e, [{ currency: c, amount: -cost }], 'upgrade', { note: `⬆ ${what}` }) !== null;
      if (ok) ctx.saveNow(); else ctx.notice(`Not enough ${CURRENCY[c].icon} ${CURRENCY[c].name} for ${what}`, 2);
      return ok;
    };
    const button = (row: HTMLElement, c: 'shards' | 'tokens', cost: number | null, gate: string | null, what: string, buy: (pay: (n: number) => boolean) => boolean): void => {
      const box = el('div', 'lg-buy');
      if (cost === null) { box.append(el('span', 'lg-max', 'MAX')); row.append(box); return; }
      // (v0.3.133 the chapter's limit: why, in place of the price)
      if (gate) { box.append(el('span', 'lg-gate', `🔒 ${gate}`)); row.append(box); return; }
      const short = Math.max(0, cost - e[c]);
      const b = el('button', `lg-buy-btn is-${c}`, `${CURRENCY[c].icon} ${cost.toLocaleString()}`); b.type = 'button';
      b.disabled = p.inCompetition || short > 0;
      if (short > 0) b.title = `Need ${short.toLocaleString()} more ${CURRENCY[c].name}`;
      tap(b, () => { if (buy(pay(c, what))) { ctx.notice(`⬆ ${what}`, 1.6); this.redraw(ctx); } });
      box.append(b);
      if (short > 0) box.append(el('small', 'lg-short', `need ${short.toLocaleString()} more`));
      row.append(box);
    };
    const pips = (n: number, max: number): HTMLElement => { const d = el('div', 'lg-pips'); for (let i = 0; i < max; i++) d.append(el('i', i < n ? 'on' : '')); return d; };
    const hand = WEAPON_DEFAULTS[st.handheld];
    const stat = (id: UpgradeId, effect: string): void => {
      const u = CONFIG.upgrades[id], lv = st.levels[id], row = el('div', 'lg-up');
      const info = el('div', 'lg-up-info');
      info.append(el('b', '', `${u.name} · Lv ${lv}/${u.max}`), pips(lv, u.max), el('small', '', effect));
      row.append(info);
      button(row, 'shards', p.nextCost(id), p.chapterGate(id), `${u.name} Lv ${lv + 1}`, (f) => p.buyWith(id, f));
      card.append(row);
    };
    stat('paintAtk', `${hand?.name ?? 'Your weapon'} hits with ATK ${effectiveAtk(st.handheld, st.levels.paintAtk)}.`);
    stat('tileHp', `Your tiles start with ${st.levels.tileHp} HP.`);
    {
      const max = CONFIG.unitSlots.max, row = el('div', 'lg-up'), info = el('div', 'lg-up-info');
      info.append(el('b', '', `Unit slots · ${st.unitSlots}/${max}`), pips(st.unitSlots, max), el('small', '', 'How many unit cards you bring into a match.'));
      row.append(info);
      button(row, 'tokens', p.nextSlotCost(), p.chapterGate('unitSlots'), `Unit slot ${st.unitSlots + 1}`, (f) => p.buySlotWith(f));
      card.append(row);
    }
    // (the loadout: tap a unit to bring it or leave it)
    card.append(el('div', 'lg-sub', `Loadout · ${st.loadout.length}/${st.unitSlots}`));
    const units = el('div', 'lg-units');
    for (const k of LOADOUT_UNITS) {
      const inIt = st.loadout.includes(k), ready = READY_UNITS.includes(k), why = p.loadoutBlocker(k);
      const b = el('button', `lg-unit${inIt ? ' is-on' : ''}`, `${inIt ? '✓ ' : ''}${WEAPON_DEFAULTS[k]?.short ?? k}`);
      b.type = 'button';
      b.disabled = !ready || (!inIt && !!why);
      tap(b, () => { if (p.toggleLoadout(k)) this.redraw(ctx); });
      units.append(b);
    }
    card.append(units);
    card.append(el('p', 'lg-rule', `⬢ Shards buy ATK and HP; 🎟 Tokens unlock unit slots. Finished League matches pay both. This career's upgrades are its own: Test Battle keeps its own.`));
    this.closeRow(ctx, card, el);
  }

  /** v0.3.126 THE A.R.C.H. EXCHANGE TAB: a recipe, a whole number of Crystals, the quote (gross, fee, net), Confirm. */
  private exchangeTab(ctx: CareerContext, card: HTMLDivElement, el: El): void {
    const e = ctx.economy;
    if (!exchangeOpen(e)) {
      card.append(el('div', 'lg-title', '🔒 A.R.C.H. Exchange'));
      card.append(el('p', 'lg-rule', 'A.R.C.H. opens its Exchange to farms that have finished a League match. Play one to the final whistle.'));
      this.closeRow(ctx, card, el);
      return;
    }
    const fee = Math.round(ECONOMY.exchange.fee * 100);
    card.append(el('div', 'lg-title', '💎 A.R.C.H. Exchange'));
    const LABEL: Record<ExchangeOp, string> = { refine: 'Refine', buy: 'Buy', cashOut: 'Cash out', toShards: '→ Shards', toTokens: '→ Tokens' };
    const SUB: Record<ExchangeOp, string> = { refine: '⬢ + 🎟 → 💎', buy: '$ → 💎', cashOut: '💎 → $', toShards: '💎 → ⬢', toTokens: '💎 → 🎟' };
    const ops = el('div', 'lg-ex-ops');
    for (const op of EXCHANGE_OPS) {
      const b = el('button', `lg-ex-op${this.op === op ? ' is-on' : ''}`); b.type = 'button';
      b.append(el('b', '', LABEL[op]), el('small', '', SUB[op]));
      tap(b, () => { this.op = op; this.qty = Math.max(1, Math.min(this.qty, exchangeMax(e, op) || 1)); this.redraw(ctx); });
      ops.append(b);
    }
    card.append(ops);
    const max = exchangeMax(e, this.op);
    // (the quantity: whole Crystals, no upper limit but the balance)
    const row = el('div', 'lg-ex-qty');
    const minus = el('button', 'lg-ex-step', '−'); minus.type = 'button';
    const input = el('input', 'lg-ex-input');
    input.type = 'number'; input.min = '1'; input.step = '1'; input.inputMode = 'numeric'; input.value = String(this.qty);
    input.setAttribute('aria-label', 'Crystals');
    const plus = el('button', 'lg-ex-step', '+'); plus.type = 'button';
    const all = el('button', 'lg-ex-step is-max', `Max ${max.toLocaleString()}`); all.type = 'button'; all.disabled = max < 1;
    row.append(minus, input, el('span', 'lg-ex-unit', '💎'), plus, all);
    card.append(row);
    const quote = el('div', 'lg-ex-quote');
    card.append(quote);
    const confirm = el('button', 'lg-enter lg-ex-go', 'Confirm'); confirm.type = 'button';
    const fmt = (l: Leg): string => (l.currency === 'cash' ? dollars(l.amount) : `${CURRENCY[l.currency].icon} ${l.amount.toLocaleString()}`);
    const show = (): void => {
      const q = exchangeQuote(this.op, this.qty);
      quote.replaceChildren();
      if (!q) { quote.append(el('p', 'lg-short', 'Enter a whole number of Crystals (1 or more).')); confirm.disabled = true; return; }
      const line = (label: string, value: string, cls = ''): void => { const r = el('div', 'lg-ex-line ' + cls); r.append(el('span', '', label), el('b', '', value)); quote.append(r); };
      const paying = this.op === 'refine' || this.op === 'buy';
      line('Gross', q.gross.map(fmt).join(' + '));
      line(`A.R.C.H. fee (${fee}%)`, (paying ? '+' : '−') + q.fee.map(fmt).join(' + '), 'is-fee');
      line('You pay', q.pay.map(fmt).join(' + '), 'is-pay');
      line('You get', fmt(q.get), 'is-get');
      const short = q.pay.filter((l) => (l.currency === 'cash' ? e.cash + 1e-9 < l.amount : e[l.currency] < l.amount));
      confirm.disabled = short.length > 0;
      confirm.textContent = `Confirm · ${LABEL[this.op]} ${q.crystals.toLocaleString()} 💎`;
      if (short.length) quote.append(el('p', 'lg-short', `Not enough ${short.map((l) => `${CURRENCY[l.currency].icon} ${CURRENCY[l.currency].name}`).join(' and ')}: you have ${short.map((l) => fmt({ currency: l.currency, amount: l.currency === 'cash' ? e.cash : e[l.currency] })).join(' and ')}.`));
    };
    const set = (n: number): void => { this.qty = Math.max(1, Math.floor(n) || 1); input.value = String(this.qty); show(); };
    tap(minus, () => set(this.qty - 1));
    tap(plus, () => set(this.qty + 1));
    tap(all, () => set(max));
    input.addEventListener('input', () => { const n = Number(input.value); this.qty = Number.isInteger(n) && n >= 1 ? n : 0; show(); });
    input.addEventListener('change', () => set(Number(input.value)));
    input.addEventListener('keydown', (ev) => ev.stopPropagation());
    tap(confirm, () => {
      const q = exchange(e, this.op, this.qty);
      if (!q) { ctx.notice('The exchange could not be made', 2); show(); return; }
      ctx.saveNow();
      ctx.notice(`💎 ${LABEL[this.op]}: ${q.pay.map(fmt).join(' + ')} → ${fmt(q.get)}`, 2.4);
      this.redraw(ctx);
    });
    show();
    card.append(el('p', 'lg-rule', `1 💎 Crystal = ${dollars(ECONOMY.exchange.crystalValue)} = ${ECONOMY.exchange.crystalValue} Shards and Tokens. A.R.C.H. keeps ${fee}% of every exchange; each Crystal turns into one currency.`));
    const actions = el('div', 'lg-actions');
    const close = el('button', '', 'Close'); close.type = 'button';
    tap(close, () => this.toggle(ctx));
    actions.append(confirm, close);
    card.append(actions);
  }

  private closeRow(ctx: CareerContext, card: HTMLDivElement, el: El): void {
    const close = el('button', '', 'Close'); close.type = 'button';
    tap(close, () => this.toggle(ctx));
    const actions = el('div', 'lg-actions'); actions.append(close);
    card.append(actions);
  }

  /** ENTER: the farm saved, the Story told, and the League takes it from here (leagueMatch.ts). */
  private enter(ctx: CareerContext): void {
    if (this.entering || !standardEvent().available) return;
    this.entering = true;
    ctx.saveNow();
    storyTrigger({ type: 'competition-entered', what: 'standard' });
    const detail: LeagueEnter = { slot: ctx.slot, career: ctx.career };
    dispatchEvent(new CustomEvent(LEAGUE_ENTER, { detail }));
  }
}

export const leagueModule: CareerModule = new LeagueModule();
