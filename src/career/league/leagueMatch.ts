/* =====================================================================
   career/league/leagueMatch.ts — A HARVEST LEAGUE MATCH, FROM THE FARM AND BACK (v0.3.119, Chapter 1, Trello C1.5).

   main.ts calls `bindLeague(game)` once. It owns the part of the League that lives OUTSIDE the Homestead:
     ENTERING ('totl:league-enter', sent by the League's Homestead module, homestead/career/leagueModule.ts, after it
       saved the farm and raised 'competition-entered'): the Homestead left by its own clean way out
       ('tovl:homestead-leave' → HomesteadRun.leave: saved, modules closed, everything disposed), the career's saves
       kept in use (careerScope.ts), and the match started with career/rules.ts careerMatchOptions (2v2, five minutes,
       the Sterlings against the Grays; the one played at home controlled first) through Game.startCareerMatch.
     THE END (Game calls the hook): the prize paid ONCE in dollars into the slot's economy (league.ts payLeaguePrize,
       never Test Battle's ⬢), the results screen given the League's panel (the dollars, the rule, the new balance) and
       a "Return home" button; 'competition-finished' kept for the Story (league.ts queueTrigger).
     QUIT (the pause menu's Main menu): nothing paid, straight back home.
     HOME: 'returned-home' kept, and the same career's Homestead opened again as the Career screen does
       (careerScreen.ts startCareer: its play time, its save touched, 'tovl:homestead'); the League's module raises
       the kept triggers on its first frame there, when the Story is listening.
   It also keeps the CAREER SCOPE (careerScope.ts): a career opening sets it; the main menu, the Career list and Test
   Battle clear it (first-run copy: `migrateCareerScopes`).
   ===================================================================== */
import './league.css';
import type { CareerMatchHook, Game } from '../../game';
import type { Match, MatchResult } from '../../sim/match';
import { shell } from '../../shell/shellApi';
import { careerMatchOptions } from '../rules';
import { isCareerSlot, listCareers, type CareerSave } from '../saves';
import { startCareer } from '../careerScreen';
import { readHomestead } from '../../homestead/run/homesteadSave';
import { clearCareerScope, migrateCareerScopes, setCareerScope } from './careerScope';
import { payLeaguePrize, queueTrigger, type LeaguePayout } from './league';
import { LEAGUE, dollars, standardEvent } from './leagueConfig';
import { loadEconomy, saveEconomy } from '../economy';
import { equipmentOf } from '../equipment/equipmentShop';
import { afterMatch, personalForMatch, type PlaceCopies } from '../equipment/equipmentMatch';
import { completed } from './league';

/** The event the League's Homestead module sends to enter the standard competition. */
export const LEAGUE_ENTER = 'totl:league-enter';
export interface LeagueEnter { slot: number; career: CareerSave }

/** Screens that are the device's own, not a career's: going to one leaves the career's saves. */
const OUTSIDE = new Set(['home', 'career', 'quick']);

let bound = false;

export function bindLeague(game: Game): void {
  if (bound) return;
  bound = true;
  // FIRST RUN: the careers that exist now keep the vitals, looks and training they have been playing with
  migrateCareerScopes(listCareers().filter((c): c is CareerSave => !!c).map((c) => ({ slot: c.slot, created: c.created })));
  // a career opening: its own saves from now on
  addEventListener('tovl:homestead', (e) => {
    const d = (e as CustomEvent<{ slot: number; save: CareerSave }>).detail;
    if (d?.save) setCareerScope(d.slot, d.save.created);
  });
  // the menus and Test Battle: the device's saves; the results screen given back to Test Battle once left
  addEventListener('tovl:action', (e) => {
    const d = (e as CustomEvent).detail;
    if (d?.type !== 'navigate') return;
    const page = String(d.payload?.page ?? '');
    if (OUTSIDE.has(page)) clearCareerScope();
    if (page !== 'results') setResultsMode(false);
  });
  addEventListener(LEAGUE_ENTER, (e) => {
    const d = (e as CustomEvent<LeagueEnter>).detail;
    if (d && isCareerSlot(d.slot) && d.career) enter(game, d.slot, d.career);
  });
}

/** THE STANDARD COMPETITION ENTERED from the farm (the farm already saved by the module). */
function enter(game: Game, slot: number, career: CareerSave): void {
  const home = readHomestead(slot, career.created);
  // (the Homestead's clean way out: saved, its modules closed, everything it made disposed; it shows the Career list)
  dispatchEvent(new CustomEvent('tovl:homestead-leave'));
  // (this career's battle upgrades, vitals, looks and training for the match: set again after the Career list cleared them)
  setCareerScope(slot, career.created);
  const matchId = `league-${slot}-${Date.now().toString(36)}`;
  // the one played at home controlled first, on the career's own team (v0.3.120: a Lettuce career plays Lettuce)
  const pick = home?.played === 'john' ? 'sterling-nathan' : 'sterling-aurora';
  const team = home?.team ?? 'orange';
  // (v0.3.123 the match starts at the Homestead's time of day: the arena's sky goes on from there at x1)
  const hour = home?.clock ? home.clock.secondOfDay / 3600 : undefined;
  const base = careerMatchOptions(pick, { id: matchId, hour }, team);
  // (v0.3.130 Trello 03.12: each Sterling carries their own marker copy, its upgrades and condition; the Grays at 100 %)
  let copies: PlaceCopies = {};
  let opts = base;
  // (v0.3.133 the event as it was entered: its prize is this one whatever the career's chapter is by the end)
  let event = standardEvent();
  try {
    const econ = loadEconomy(slot, career.created);
    event = standardEvent(econ.chapter);
    const own = personalForMatch(equipmentOf(econ), base.cast ?? {}, Date.now());
    copies = own.copies;
    opts = { ...base, personal: own.personal };
    saveEconomy(slot, econ);   // (the starters given to an older career are kept)
  } catch { /* (no equipment: the team's handheld, as before) */ }
  let shown = false, equipDone = false;
  const hook: CareerMatchHook = {
    slot, matchId,
    finished: (m: Match, r: MatchResult) => {
      // (paid once whatever happens: the ledger's one-time key; the panel and the Story's trigger once too)
      const payout = payLeaguePrize(slot, career.created, m.id, r, { side: team, prize: event.prize, loserBase: event.loserBase });
      // (v0.3.130 the markers used are worn once, from the second completed match on; the first opens the workshop)
      if (!equipDone) {
        equipDone = true;
        try {
          const econ = loadEconomy(slot, career.created);
          afterMatch(equipmentOf(econ), m.id, r, copies, completed(r.reason), Date.now());
          saveEconomy(slot, econ);
        } catch { /* (no storage) */ }
      }
      if (shown) return;
      shown = true;
      queueTrigger(slot, career.created, { type: 'competition-finished', what: payout.outcome, amount: payout.amount });
      if (payout.paid) queueTrigger(slot, career.created, { type: 'league-paid', what: payout.outcome, amount: payout.shards });
      showLeagueResults(slot, career, team, payout);
    },
    abandoned: () => {
      // (the shell goes to the main menu straight after this: home is opened after it)
      window.setTimeout(() => returnHome(slot, career), 0);
    },
  };
  game.startCareerMatch(opts, hook);
}

/** Back to the same career's Homestead, as the Career screen opens it. */
export function returnHome(slot: number, career: CareerSave): void {
  setResultsMode(false);
  queueTrigger(slot, career.created, { type: 'returned-home' });
  if (isCareerSlot(slot)) startCareer(slot);
}

// ---- THE RESULTS SCREEN'S LEAGUE PANEL ------------------------------------------------------------------------------

/** The results screen in League mode: Test Battle's ⬢ panel and buttons hidden, the League's panel shown. */
function setResultsMode(on: boolean): void {
  const results = document.getElementById('results');
  if (!results) return;
  results.classList.toggle('league-mode', on);
  if (!on) results.querySelector('.league-result')?.remove();
}

function showLeagueResults(slot: number, career: CareerSave, team: 'orange' | 'lettuce', p: LeaguePayout): void {
  const results = document.getElementById('results'), box = results?.querySelector('.result');
  if (!results || !box) return;
  results.querySelector('.league-result')?.remove();
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  };
  const panel = el('div', 'league-result');
  panel.append(el('div', 'league-eyebrow', `🏆 ${LEAGUE.name} · ${career.name} · Team ${team === 'lettuce' ? 'Lettuce' : 'Orange'}`));
  const row = (label: string, value: string, cls = ''): HTMLElement => {
    const r = el('div', 'league-row ' + cls);
    r.append(el('span', '', label), el('strong', '', value));
    return r;
  };
  panel.append(row('Prize', p.amount > 0 ? `+${dollars(p.amount)}` : dollars(0), 'league-prize'));
  // (v0.3.126 Trello 03.11: ⬢ Shards for every completed match, 🎟 Tokens for the territory held; spent from the 🏆 League card)
  if (p.shards > 0) panel.append(row('⬢ Shards', `+${p.shards.toLocaleString()}`, 'league-prize'));
  if (p.tokens > 0) panel.append(row('🎟 Tokens', `+${p.tokens.toLocaleString()}`, 'league-prize'));
  // (v0.3.133 Trello 03.13: League Points, the chapter's arena goal)
  if (p.goal && p.points > 0) panel.append(row('🏅 League Points', `+${p.points} · ${p.goal.have}/${p.goal.need}`, 'league-prize'));
  panel.append(el('p', 'league-rule', p.rule));
  panel.append(row(`${career.name} balance`, dollars(p.balance), 'league-balance'));
  const home = el('button', 'primary green league-home', '🏡 Return home');
  home.type = 'button';
  home.onclick = () => { home.disabled = true; returnHome(slot, career); };
  panel.append(home);
  // (under the score, above the detailed statistics)
  const details = box.querySelector('#result-details');
  if (details) details.before(panel); else box.append(panel);
  results.classList.add('league-mode');
  // (the results screen is already up: the shell showed it before the hook ran)
  if (shell().currentScreen() !== 'results') shell().navigate('results');
}
