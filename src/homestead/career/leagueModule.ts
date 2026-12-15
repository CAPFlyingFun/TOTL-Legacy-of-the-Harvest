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
   Its own elements only; all removed on close.
   ===================================================================== */
import '../../career/league/league.css';
import type { CareerContext, CareerModule } from './careerLink';
import { storyTrigger } from '../../career/story/storyTypes';
import { takeTriggers } from '../../career/league/league';
import { LEAGUE, dollars, standardEvent } from '../../career/league/leagueConfig';
import { LEAGUE_ENTER, type LeagueEnter } from '../../career/league/leagueMatch';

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

  open(ctx: CareerContext): void {
    this.first = true; this.entering = false;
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
  }

  close(): void {
    this.button?.remove(); this.button = null;
    this.card?.remove(); this.card = null;
  }

  /** Under the rail's last shown button (the rail grows and shrinks: the 🚽 comes and goes), right-aligned with it. */
  private place(ctx: CareerContext): void {
    const b = this.button;
    if (!b) return;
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
    if (!b || !c) return;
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
    ctx.ui.appendChild(this.card);
    this.button?.classList.add('is-on');
    this.placeCard(ctx);
  }

  private makeCard(ctx: CareerContext): HTMLDivElement {
    const ev = standardEvent();
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text) e.textContent = text;
      return e;
    };
    const card = el('div', 'lg-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', `${LEAGUE.name}: ${ev.title}`);
    card.append(el('div', 'lg-eyebrow', `🏆 ${LEAGUE.name}`), el('div', 'lg-title', ev.title));
    const facts = el('div', 'lg-facts');
    const fact = (value: string, label: string, cls = ''): HTMLElement => { const f = el('div', 'lg-fact ' + cls); f.append(el('b', '', value), el('span', '', label)); return f; };
    facts.append(fact(ev.format, 'Teams'), fact(`${ev.minutes} min`, 'Match'), fact(dollars(ev.prize), 'Prize', 'lg-money'));
    card.append(facts);
    const rule = el('p', 'lg-rule');
    rule.innerHTML = `Winner: <b>${dollars(ev.prize)} × (1 + territory %)</b>. Others: <b>${Math.round(ev.loserBase * 100)}%</b> of that. `
      + `At 80–20 the winner takes ${dollars(ev.prize * 1.8)}, the other side ${dollars(ev.prize * ev.loserBase * 1.2)}. A match ended early pays nothing.`;
    card.append(rule);
    // (the farm's money now: what a prize adds to)
    const bal = el('div', 'lg-balance');
    bal.append(el('span', '', `${ctx.career.name} balance`), el('b', '', dollars(ctx.economy.cash)));
    card.append(bal);
    if (!ev.available) card.append(el('p', 'lg-closed', 'No competition is open right now.'));
    const actions = el('div', 'lg-actions');
    const go = el('button', 'lg-enter', '▶ Enter');
    go.type = 'button'; go.disabled = !ev.available;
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
