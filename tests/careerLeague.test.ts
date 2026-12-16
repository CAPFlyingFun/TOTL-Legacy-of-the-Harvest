// v0.3.119 Chapter 1, Trello C1.5: the Harvest League's prize (dollars, once, nothing for an early end), its kept story
// triggers, and each career's own battle upgrades / vitals / looks / training (career/league/careerScope.ts), with
// Developer → Test Battle left on the device's global saves.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { payLeaguePrize, queueTrigger, takeTriggers, prizeKey, completed } from '../src/career/league/league';
import { standardEvent, dollars } from '../src/career/league/leagueConfig';
import {
  careerScope, clearCareerScope, migrateCareerScopes, scopedKey, setCareerScope, onCareerScope, MIGRATED_KEY, type ScopeStore
} from '../src/career/league/careerScope';
import { loadEconomy, saveEconomy, newEconomy } from '../src/career/economy';
import { ECONOMY, careerPrize } from '../src/career/economyConfig';
import { CAREER_COMPETITION, careerMatchOptions } from '../src/career/rules';
import { Progression } from '../src/progression/progression';
import { loadProfiles, setAppearance } from '../src/characters/profiles';
import { CARRY_KEY } from '../src/ui/vitalsCarry';

/** An in-memory localStorage (key(i) and length too: the scope's first-run copy walks the keys). */
const memory = (): ScopeStore & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: (k) => { data.delete(k); },
    key: (i) => [...data.keys()][i] ?? null,
    get length() { return data.size; },
    clear: () => data.clear(),
  } as ScopeStore & { data: Map<string, string> };
};

let store: ReturnType<typeof memory>;
const g = globalThis as unknown as { localStorage?: unknown };
beforeEach(() => { store = memory(); g.localStorage = store; clearCareerScope(); });
afterEach(() => { clearCareerScope(); delete g.localStorage; });

const CAREER = '2026-12-15T12:00:00.000Z';
const win80 = { reason: 'time', winner: 'orange' as const, orange: 80 };

describe('Harvest League: the standard event', () => {
  it('is 2v2, five minutes, $1,000, always available (no schedule yet), from the shared config', () => {
    const ev = standardEvent();
    expect(ev).toMatchObject({ format: '2v2', minutes: 5, prize: ECONOMY.competition.prize, available: true });
    expect(CAREER_COMPETITION).toEqual({ mode: '2v2', minutes: 5 });
    const o = careerMatchOptions('sterling-aurora', { id: 'x' });
    expect(o).toMatchObject({ duration: 300, format: '2v2', label: 'CAREER / 2v2', id: 'x' });
    expect(o.cast).toEqual({ 'orange-1': 'sterling-aurora', 'orange-2': 'sterling-nathan', 'lettuce-1': 'gray-sue', 'lettuce-2': 'gray-jerry' });
  });
  it('shows dollars as dollars', () => {
    expect(dollars(1800)).toBe('$1,800');
    expect(dollars(1240.5)).toBe('$1,240.50');
  });
});

describe('Harvest League: the prize', () => {
  it('pays the winner prize × (1 + territory) in dollars into the slot economy, once (a second end event pays nothing)', () => {
    saveEconomy(1, newEconomy(CAREER), store);
    const a = payLeaguePrize(1, CAREER, 'm1', win80, { store });
    expect(a).toMatchObject({ outcome: 'win', amount: 1800, paid: true, early: false, balance: 2800 });
    const b = payLeaguePrize(1, CAREER, 'm1', win80, { store });
    expect(b).toMatchObject({ amount: 1800, paid: false, balance: 2800 });
    const e = loadEconomy(1, CAREER, store);
    expect(e.cash).toBe(2800);
    expect(e.paid).toContain(prizeKey('m1'));
    // (v0.3.126 one transaction: the cash, 1,000 ⬢ Shards and 800 🎟 Tokens, the same id on each line)
    const lines = e.ledger.filter((l) => l.reason === 'competition');
    expect(lines.map((l) => [l.currency ?? 'cash', l.amount])).toEqual([['cash', 1800], ['shards', 1000], ['tokens', 800]]);
    expect(new Set(lines.map((l) => l.txn)).size).toBe(1);
    expect([e.shards, e.tokens, e.totals.competitions]).toEqual([1000, 800, 1]);
  });
  it('pays the other side 10% × (1 + its territory); a draw the same rule', () => {
    expect(payLeaguePrize(2, CAREER, 'm2', { reason: 'time', winner: 'lettuce', orange: 20 }, { store }).amount).toBe(120);
    expect(payLeaguePrize(2, CAREER, 'm3', { reason: 'overtime', winner: 'draw', orange: 50 }, { store }).amount).toBe(careerPrize('draw', 50));
    expect(loadEconomy(2, CAREER, store).cash).toBe(ECONOMY.startCash + 120 + 150);
  });
  it('a match ended early (surrender, the developer) pays nothing', () => {
    for (const reason of ['surrender', 'dev']) {
      const p = payLeaguePrize(1, CAREER, `early-${reason}`, { reason, winner: 'orange', orange: 90 }, { store });
      expect(p).toMatchObject({ amount: 0, paid: false, early: true });
      expect(p.rule).toMatch(/ended early/);
    }
    expect(loadEconomy(1, CAREER, store).cash).toBe(ECONOMY.startCash);
    expect(completed('time') && completed('overtime') && !completed('surrender')).toBe(true);
  });
  it('never touches the global ⬢ coins (Test Battle progress)', () => {
    store.setItem('tovl-progress-v1', JSON.stringify({ coins: 77 }));
    payLeaguePrize(1, CAREER, 'm9', win80, { store });
    expect(JSON.parse(store.getItem('tovl-progress-v1')!).coins).toBe(77);
  });
});

describe('Harvest League: story triggers kept for home', () => {
  it('keeps them in order for the career and hands them over once', () => {
    queueTrigger(1, CAREER, { type: 'competition-finished', what: 'win', amount: 1800 }, store);
    queueTrigger(1, CAREER, { type: 'returned-home' }, store);
    expect(takeTriggers(1, CAREER, store).map((t) => t.type)).toEqual(['competition-finished', 'returned-home']);
    expect(takeTriggers(1, CAREER, store)).toEqual([]);
  });
  it('drops another career’s (a New Game in the slot)', () => {
    queueTrigger(1, 'old', { type: 'returned-home' }, store);
    expect(takeTriggers(1, CAREER, store)).toEqual([]);
  });
});

describe('Career isolation: each career its own saves', () => {
  it('scoped keys inside a career, the global ones outside it', () => {
    expect(scopedKey('tovl-progress-v1', 'progress')).toBe('tovl-progress-v1');
    setCareerScope(2, CAREER, store);
    expect(careerScope()).toEqual({ slot: 2, career: CAREER });
    expect(scopedKey('tovl-progress-v1', 'progress')).toBe('totl-career-2-progress');
    clearCareerScope();
    expect(scopedKey('tovl-progress-v1', 'progress')).toBe('tovl-progress-v1');
  });

  it('battle upgrades: a career starts from defaults, its ⬢ and buys never reach Test Battle’s, and back again', () => {
    store.setItem('tovl-progress-v1', JSON.stringify({ coins: 5000, levels: { paintAtk: 3, tileHp: 2 } }));
    const p = new Progression();
    expect(p.state.coins).toBe(5000);
    let heard = 0;
    p.onChange(() => { heard++; });
    setCareerScope(1, CAREER, store);
    expect(p.state.coins).toBe(0);
    expect(p.state.levels).toEqual({ paintAtk: 1, tileHp: 1 });
    expect(heard).toBe(1);
    p.devAddCoins(900);
    p.buy('paintAtk');
    expect(JSON.parse(store.getItem('totl-career-1-progress')!).levels.paintAtk).toBe(2);
    // Test Battle's untouched
    expect(JSON.parse(store.getItem('tovl-progress-v1')!)).toEqual({ coins: 5000, levels: { paintAtk: 3, tileHp: 2 } });
    // another career: its own
    setCareerScope(2, 'other', store);
    expect(p.state.levels.paintAtk).toBe(1);
    clearCareerScope();
    expect(p.state.coins).toBe(5000);
    expect(p.state.levels.paintAtk).toBe(3);
    // Test Battle's own wallet (v0.3.126: ⬢ Shards and 🎟 Tokens, once per completed match)
    expect(p.award('tb-1', { reason: 'time', winner: 'orange', orange: 60 })).toEqual({ shards: 1000, tokens: 600 });
    expect(p.award('tb-1', { reason: 'time', winner: 'orange', orange: 60 })).toEqual({ shards: 0, tokens: 0 });
    expect(p.award('tb-2', { reason: 'surrender', winner: 'orange', orange: 60 })).toEqual({ shards: 0, tokens: 0 });
    expect(JSON.parse(store.getItem('tovl-progress-v1')!).coins).toBe(6000);
    expect(JSON.parse(store.getItem('tovl-progress-v1')!).tokens).toBe(600);
  });

  it('a test Progression with its own store never follows the scope', () => {
    let saved: string | null = JSON.stringify({ coins: 12 });
    const p = new Progression({ get: () => saved, set: (v) => { saved = v; } });
    setCareerScope(1, CAREER, store);
    expect(p.state.coins).toBe(12);
  });

  it('appearance: a career’s looks are its own', () => {
    setAppearance(loadProfiles(), 'sterling-aurora', { pregnant: true, belly: 40 });
    expect(JSON.parse(store.getItem('totl-characters-v1')!)['sterling-aurora'].appearance.belly).toBe(40);
    setCareerScope(3, CAREER, store);
    expect(loadProfiles()['sterling-aurora'].appearance.pregnant).toBe(false);
    setAppearance(loadProfiles(), 'sterling-aurora', { pregnant: true, belly: 90 });
    expect(JSON.parse(store.getItem('totl-career-3-characters')!)['sterling-aurora'].appearance.belly).toBe(90);
    clearCareerScope();
    expect(loadProfiles()['sterling-aurora'].appearance.belly).toBe(40);
  });

  it('vitals and training keys follow the scope (the global keys outside a career)', () => {
    expect(scopedKey(CARRY_KEY, 'vitals-carry')).toBe('tovl-vitals-carry');
    expect(scopedKey('gdm.training.aurora', 'training.aurora')).toBe('gdm.training.aurora');
    setCareerScope(1, CAREER, store);
    expect(scopedKey(CARRY_KEY, 'vitals-carry')).toBe('totl-career-1-vitals-carry');
    expect(scopedKey('gdm.training.aurora', 'training.aurora')).toBe('totl-career-1-training.aurora');
  });

  it('first run: existing careers get a copy of the vitals, looks and training they shared (not the upgrades), once', () => {
    store.setItem('tovl-vitals-carry', '{"Aurora":"v"}');
    store.setItem('totl-characters-v1', '{"looks":1}');
    store.setItem('gdm.training.aurora', '{"xp":1}');
    store.setItem('gdm.training.nathan', '{"xp":2}');
    store.setItem('tovl-progress-v1', '{"coins":999}');
    expect(migrateCareerScopes([{ slot: 1, created: CAREER }, { slot: 3, created: 'c3' }], store)).toEqual([1, 3]);
    for (const s of [1, 3]) {
      expect(store.getItem(`totl-career-${s}-vitals-carry`)).toBe('{"Aurora":"v"}');
      expect(store.getItem(`totl-career-${s}-characters`)).toBe('{"looks":1}');
      expect(store.getItem(`totl-career-${s}-training.aurora`)).toBe('{"xp":1}');
      expect(store.getItem(`totl-career-${s}-training.nathan`)).toBe('{"xp":2}');
      expect(store.getItem(`totl-career-${s}-progress`)).toBeNull();
    }
    expect(store.getItem(MIGRATED_KEY)).not.toBeNull();
    // (once: a later run copies nothing, and a career made after starts from defaults)
    store.setItem('tovl-vitals-carry', '{"Aurora":"later"}');
    expect(migrateCareerScopes([{ slot: 2, created: 'new' }], store)).toEqual([]);
    expect(store.getItem('totl-career-2-vitals-carry')).toBeNull();
    // (the copied career keeps them when it opens: same owner)
    setCareerScope(1, CAREER, store);
    expect(store.getItem('totl-career-1-vitals-carry')).toBe('{"Aurora":"v"}');
  });

  it('a New Game in a used slot starts its own saves from defaults (another owner)', () => {
    setCareerScope(1, 'first', store);
    store.setItem('totl-career-1-progress', '{"coins":50}');
    store.setItem('totl-career-1-training.aurora', '{"xp":3}');
    saveEconomy(1, newEconomy('first'), store);
    clearCareerScope();
    setCareerScope(1, 'second', store);
    expect(store.getItem('totl-career-1-progress')).toBeNull();
    expect(store.getItem('totl-career-1-training.aurora')).toBeNull();
    // (not the scope's to clear: the economy keeps its own rule, the career's `created`)
    expect(store.getItem('totl-career-1-economy')).not.toBeNull();
  });

  it('listeners hear a change only', () => {
    let n = 0;
    const off = onCareerScope(() => { n++; });
    setCareerScope(1, CAREER, store); setCareerScope(1, CAREER, store);
    clearCareerScope(); clearCareerScope();
    off();
    expect(n).toBe(2);
  });
});

// v0.3.120 a Lettuce career plays Lettuce: the arena seats you on Lettuce, and the League pays by Lettuce's result
import { Match } from '../src/sim/match';
import { TEAM } from '../src/sim/config';
describe('v0.3.120 Lettuce careers play Lettuce', () => {
  it('seats you on Lettuce with Lettuce ids, the opponent on Orange', () => {
    const m = new Match({ ...careerMatchOptions('sterling-aurora', { seed: 1 }, 'lettuce') });
    expect(m.you).toBe(TEAM.LETTUCE);
    expect(m.player.entity.team).toBe(TEAM.LETTUCE);
    expect(m.player.id).toBe('lettuce-1');
    expect(m.byId('orange-1')?.entity.team).toBe(TEAM.ORANGE);
    expect(m.teamOf(TEAM.LETTUCE)).toHaveLength(2);
    expect(m.byId('lettuce-1')?.characterId).toBe('sterling-aurora');
    expect(m.autoDeploy[TEAM.ORANGE]).toBe(true);
  });
  it('Test Battle (no side) stays Orange', () => {
    const m = new Match({ seed: 1, format: '2v2' });
    expect(m.you).toBe(TEAM.ORANGE);
    expect(m.player.id).toBe('orange-1');
  });
  it('pays by the career side: Lettuce wins at 70% → $1,700', () => {
    const p = payLeaguePrize(3, 'lettuce-career', 'L1', { reason: 'time', winner: 'lettuce', orange: 30, lettuce: 70 }, { store, side: 'lettuce' });
    expect(p.outcome).toBe('win');
    expect(p.territory).toBe(70);
    expect(p.amount).toBe(1700);
  });
});
