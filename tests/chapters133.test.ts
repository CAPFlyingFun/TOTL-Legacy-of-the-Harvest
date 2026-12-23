// v0.3.133 (Trello 03.13) CHAPTER GATES AND CHAPTER 2 "GROWING ROOTS": the limits in the purchase functions, the League's
// chapter prize and its points paid once, the first field, the story's chapters kept and moved on, older saves.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { CHAPTERS, CHAPTER2_GOALS, FIRST_FIELD, LAST_CHAPTER, LEAGUE_POINTS, opensIn } from '../src/career/chapterConfig';
import { chapterNow, setChapterNow } from '../src/career/chapterGate';
import { ECONOMY, careerPrize } from '../src/career/economyConfig';
import {
  advance, botGate, buyBot, buyPlanter, catchUp, chapterPoints, developField, economyKey, exchange, exchangeMax, fieldBlock, loadEconomy, newEconomy,
  openChapter, planterGate, saveEconomy, sellPlanter, transact, type EconomyState,
} from '../src/career/economy';
import { payLeaguePrize } from '../src/career/league/league';
import { standardEvent } from '../src/career/league/leagueConfig';
import { clearCareerScope, setCareerScope, type ScopeStore } from '../src/career/league/careerScope';
import { Progression } from '../src/progression/progression';
import { buyFacility, buyUpgrade, equipmentOf, markerGate } from '../src/career/equipment/equipmentShop';
import { StoryRunner, beginChapter, loadStory, newProgress, saveStory, savedChapter, storyKey } from '../src/career/story/storyRunner';
import { CHAPTER1, keepOlderStory } from '../src/career/story/chapter1';
import { CHAPTER2, chapter2Already } from '../src/career/story/chapter2';
import { STORY_CHAPTERS, chapterAfter, storyChapter, whatOpens } from '../src/career/story/chapters';
import { activeSections, isFirstField, sectionInfo, sectionState, teamLabel, LOCKED_ZONES } from '../src/homestead/career/farmGrid';
import { placeArea } from '../src/homestead/career/planterLayout';
import { zoneOf } from '../src/homestead/world/farm/farmLayout';

const memory = (): ScopeStore & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, String(v)); }, removeItem: (k: string) => { data.delete(k); },
    key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; }, clear: () => data.clear() } as ScopeStore & { data: Map<string, string> };
};
let store: ReturnType<typeof memory>;
const g = globalThis as unknown as { localStorage?: unknown };
beforeEach(() => { store = memory(); g.localStorage = store; clearCareerScope(); });
afterEach(() => { clearCareerScope(); delete g.localStorage; });

const T0 = Date.UTC(2026, 11, 23, 12), C = 'career-a';
/** a career with a million dollars, unlimited Crystals and the Exchange and workshop open */
function rich(chapter = 1): EconomyState {
  const e = newEconomy(C, T0);
  transact(e, [{ currency: 'cash', amount: 1_000_000 }, { currency: 'crystals', amount: 1_000_000 }], 'dev', { at: T0 });
  e.totals.competitions = 1;
  e.chapter = chapter;
  return e;
}
const plantAll = (e: EconomyState): number => { let n = 0; while (n < 100 && buyPlanter(e, 'large', n * 7, 0, 0, T0)) n++; return e.planters.length; };
const botAll = (e: EconomyState): number => { let n = 0; while (n++ < 100 && buyBot(e, T0)); return e.bots.length; };

describe('the chapters\' numbers (chapterConfig.ts)', () => {
  it('are the card\'s, Chapter 1\'s prize the one that was approved, and Chapter 3 is not built', () => {
    expect(CHAPTERS.map((c) => [c.limits.planters, c.limits.bots, c.prize, c.limits.paintAtk, c.limits.tileHp, c.limits.unitSlots, c.limits.marker]))
      .toEqual([[3, 1, 1000, 3, 3, 3, 2], [10, 2, 7500, 5, 5, 4, 3], [20, 4, 12000, 7, 7, 5, 4]]);
    expect(CHAPTERS[0].prize).toBe(ECONOMY.competition.prize);
    expect(LAST_CHAPTER).toBe(2);
    expect(LEAGUE_POINTS).toEqual({ win: 3, draw: 2, loss: 1 });
    expect(FIRST_FIELD.price).toBe(50000);
  });
  it('approved prices, currencies, the fee and the offline rules are as they were', () => {
    expect(Object.values(ECONOMY.planters).map((p) => p.price)).toEqual([75, 125, 200]);
    expect(ECONOMY.bots.prices).toEqual([600, 1200, 2500, 5000, 10000, 25000, 50000, 100000]);
    expect(ECONOMY.currencies).toEqual({ shardsPerMatch: 1000, tokensPerTerritoryPoint: 10 });
    expect(ECONOMY.exchange).toEqual({ crystalValue: 100, fee: 0.08 });
    expect(ECONOMY.offline).toEqual({ share: 1, maxHours: 12, minAwaySeconds: 0 });
  });
  it('a locked purchase says which chapter opens it', () => {
    expect(opensIn(1, 'planters', 3)).toBeNull();
    expect(opensIn(1, 'planters', 4)).toBe('Opens in Chapter 2');
    expect(opensIn(1, 'planters', 11)).toBe('Opens in Chapter 3');
    expect(opensIn(2, 'paintAtk', 6)).toBe('Opens in Chapter 3');
    expect(opensIn(2, 'paintAtk', 8)).toBe('Opens in a later chapter');
  });
});

describe('the limits hold in the purchases themselves', () => {
  for (const [chapter, planters, bots, level, slots, marker] of [[1, 3, 1, 3, 3, 2], [2, 10, 2, 5, 4, 3]] as const) {
    it(`Chapter ${chapter}: $1,000,000 and a million Crystals still stop at ${planters} planters, ${bots} bot(s), Lv ${level}, ${slots} slots, marker Lv ${marker}`, () => {
      const e = rich(chapter);
      expect(plantAll(e)).toBe(planters);
      expect(planterGate(e)).toBe(`Opens in Chapter ${chapter + 1}`);
      expect(botAll(e)).toBe(bots);
      expect(botGate(e)).toBe(`Opens in Chapter ${chapter + 1}`);
      // (the unlimited Exchange still gives any amount of Shards and Tokens)
      expect(exchangeMax(e, 'toShards')).toBe(1_000_000);
      expect(exchange(e, 'toShards', 5000, { at: T0 })).toBeTruthy();
      expect(exchange(e, 'toTokens', 5000, { at: T0 })).toBeTruthy();
      setCareerScope(1, C, store); setChapterNow(1, C, e.chapter);
      const p = new Progression();
      const pay = (c: 'shards' | 'tokens') => (n: number) => transact(e, [{ currency: c, amount: -n }], 'upgrade', { at: T0 }) !== null;
      const had = { shards: e.shards, tokens: e.tokens };
      let spent = 0;
      for (let i = 0; i < 20; i++) for (const id of ['paintAtk', 'tileHp'] as const) { const cost = p.nextCost(id) ?? 0; if (p.buyWith(id, pay('shards'))) spent += cost; }
      for (let i = 0; i < 20; i++) p.buySlotWith(pay('tokens'));
      expect(p.state.levels).toEqual({ paintAtk: level, tileHp: level });
      expect(p.state.unitSlots).toBe(slots);
      expect(had.shards - e.shards).toBe(spent);   // (nothing taken for a level refused)
      expect(p.chapterGate('paintAtk')).toBe(`Opens in Chapter ${chapter + 1}`);
      // (nor by the battle's own panel, with any ⬢ given by the developer's tools)
      p.devAddCoins(1e6); p.devAddTokens(1e6);
      expect(p.buy('paintAtk')).toBe(false);
      expect(p.blocker('paintAtk')).toBe(`Opens in Chapter ${chapter + 1}`);
      expect(p.buySlot()).toBe(false);
      equipmentOf(e, T0).workshopOpen = true;
      expect(buyFacility(e, 'terminal', T0)).toBe('ok');
      for (let i = 0; i < 10; i++) buyUpgrade(e, 'rapidGun', T0);
      expect(equipmentOf(e, T0).levels.rapidGun).toBe(marker);
      const shards = e.shards;
      expect(buyUpgrade(e, 'rapidGun', T0)).toBe('chapter');
      expect(e.shards).toBe(shards);
      expect(markerGate(e, 'rapidGun')).toBe(`Opens in Chapter ${chapter + 1}`);
    });
  }
  it('Test Battle has no chapter limits', () => {
    expect(chapterNow()).toBeNull();
    const p = new Progression();
    p.devAddCoins(1e6); p.devAddTokens(1e6);
    for (let i = 0; i < 20; i++) { p.buy('paintAtk'); p.buy('tileHp'); p.buySlot(); }
    expect(p.state.levels).toEqual({ paintAtk: 10, tileHp: 10 });
    expect(p.state.unitSlots).toBe(5);
  });
  it('a career above a limit keeps everything, buys no more, and goes on once its chapter allows it', () => {
    const e = rich(2);
    plantAll(e); botAll(e);
    // (an older save: more than Chapter 1 allows, no chapter in it)
    const old = JSON.parse(JSON.stringify(e)) as Record<string, unknown>;
    delete old.chapter; delete old.league; delete old.field;
    store.setItem(economyKey(1), JSON.stringify(old));
    const back = loadEconomy(1, C, store, T0);
    expect([back.chapter, back.planters.length, back.bots.length, back.cash]).toEqual([1, 10, 2, e.cash]);
    expect(back.league).toEqual({ points: 0, from: 0 });
    expect(back.field).toBeNull();
    expect(buyPlanter(back, 'small', 0, 0, 0, T0)).toBeNull();
    expect(buyBot(back, T0)).toBeNull();
    expect([back.planters.length, back.bots.length, back.cash]).toEqual([10, 2, e.cash]);
    expect(sellPlanter(back, back.planters[0].id, T0)).toBe(100);
    expect(buyPlanter(back, 'small', 0, 0, 0, T0)).toBeNull();   // (9 owned, Chapter 1 stops at 3)
    openChapter(back, 2);
    expect(buyPlanter(back, 'small', 0, 0, 0, T0)).toBeTruthy();
    // (and battle upgrades above the limit are read back as they were)
    setCareerScope(1, C, store); setChapterNow(1, C, 1);
    store.setItem('totl-career-1-progress', JSON.stringify({ coins: 0, tokens: 0, levels: { paintAtk: 9, tileHp: 7 }, unitSlots: 5 }));
    const p = new Progression();
    expect([p.state.levels.paintAtk, p.state.levels.tileHp, p.state.unitSlots]).toEqual([9, 7, 5]);
    expect(p.buyWith('tileHp', () => true)).toBe(false);
  });
});

describe('the League by chapter', () => {
  const end = (winner: 'orange' | 'lettuce' | 'draw', reason = 'time') => ({ reason, winner, orange: winner === 'orange' ? 60 : 40, lettuce: winner === 'orange' ? 40 : 60 });
  it('the base prize follows the chapter; the formula does not change', () => {
    expect([standardEvent().prize, standardEvent(1).prize, standardEvent(2).prize]).toEqual([1000, 1000, 7500]);
    const e = newEconomy(C, T0); e.chapter = 2; saveEconomy(1, e, store);
    const p = payLeaguePrize(1, C, 'm1', end('orange'), { store, now: T0, prize: standardEvent(2).prize });
    expect(p.amount).toBe(careerPrize('win', 60, 7500));
    expect(p.amount).toBe(12000);
    expect(p.rule).toContain('$7,500');
  });
  it('the prize is the one the match was entered for, whatever the chapter is by its end', () => {
    const e = newEconomy(C, T0); saveEconomy(1, e, store);
    const entered = standardEvent(e.chapter);
    e.chapter = 2; saveEconomy(1, e, store);
    expect(payLeaguePrize(1, C, 'm1', end('orange'), { store, now: T0, prize: entered.prize, loserBase: entered.loserBase }).amount).toBe(1600);
  });
  it('points: 3 a win, 2 a draw, 1 a loss, none for an early exit, once a match (reloads too), either team', () => {
    const e = newEconomy(C, T0); openChapter(e, 2); saveEconomy(1, e, store);
    const pay = (id: string, r: ReturnType<typeof end>, side: 'orange' | 'lettuce' = 'orange') => payLeaguePrize(1, C, id, r, { store, now: T0, prize: 7500, side });
    expect(pay('a', end('orange'))).toMatchObject({ points: 3, goal: { have: 3, need: 10 } });
    expect(pay('a', end('orange')).paid).toBe(false);
    expect(pay('b', end('draw')).points).toBe(2);
    expect(pay('c', end('lettuce')).points).toBe(1);
    expect(pay('d', end('orange', 'surrender'))).toMatchObject({ points: 0, amount: 0, paid: false });
    expect(pay('e', end('lettuce'), 'lettuce').points).toBe(3);
    expect(loadEconomy(1, C, store, T0).league).toEqual({ points: 9, from: 0 });
    expect(pay('e', end('lettuce'), 'lettuce').paid).toBe(false);
    expect(loadEconomy(1, C, store, T0).league.points).toBe(9);
  });
  it('points count from the chapter\'s opening', () => {
    const e = newEconomy(C, T0); saveEconomy(1, e, store);
    payLeaguePrize(1, C, 'a', end('orange'), { store, now: T0 });
    const f = loadEconomy(1, C, store, T0);
    expect(chapterPoints(f)).toBe(3);
    expect(openChapter(f, 2)).toBe(true);
    expect(chapterPoints(f)).toBe(0);
    expect(openChapter(f, 2)).toBe(false);   // (never twice)
    expect(openChapter(f, 1)).toBe(false);   // (never back)
    expect(openChapter(f, 3)).toBe(false);   // (not built)
  });
});

describe('the first field', () => {
  it('needs Chapter 2, 10 planters, 2 bots and $50,000; paid once, saved, never charged again', () => {
    const e = rich(1);
    expect(fieldBlock(e)).toBe('chapter');
    openChapter(e, 2);
    expect(fieldBlock(e)).toBe('farm');
    expect(developField(e, T0)).toBe(false);
    plantAll(e); botAll(e);
    const cash = e.cash;
    e.cash = 49_999.99;
    expect(fieldBlock(e)).toBe('cash');
    expect(developField(e, T0)).toBe(false);
    e.cash = cash;
    expect(developField(e, T0)).toBe(true);
    expect(e.cash).toBe(cash - 50_000);
    expect(developField(e, T0)).toBe(false);
    saveEconomy(1, e, store);
    const back = loadEconomy(1, C, store, T0);
    expect(back.field).toEqual({ at: T0 });
    expect(developField(back, T0)).toBe(false);
    expect(back.cash).toBe(e.cash);
  });
  it('is a locked field block next to the house, "In development" once paid, on both teams\' maps', () => {
    const active = activeSections([placeArea()]), { column, row } = FIRST_FIELD;
    expect(LOCKED_ZONES).toContain(zoneOf(column, row));
    expect(zoneOf(column, row + 1)).toBe('H');
    expect(sectionState(column, row, active)).toBe('locked');
    expect(sectionState(column, row, active, true)).toBe('developing');
    expect(sectionState(column - 1, row, active, true)).toBe('locked');   // (only that one)
    expect([teamLabel(column, row, 'orange'), teamLabel(column, row, 'lettuce')]).toEqual(['E4', 'F7']);
    for (const team of ['orange', 'lettuce'] as const) expect(sectionInfo(column, row, team, active, true).stateText).toContain('In development');
    expect(isFirstField(column, row)).toBe(true);
  });
});

// ---- THE STORY ------------------------------------------------------------------------------------------------------------
function readAll(r: StoryRunner): string[] {
  const read: string[] = [];
  for (let d = r.nextDialogue(), n = 0; d && n < 50; d = r.nextDialogue(), n++) { read.push(d.id); r.finishDialogue(d.id, d.choices?.length ? 0 : null); }
  return read;
}
const show = (r: StoryRunner, e: EconomyState): void => { const a = chapter2Already(e); for (let i = 0; i < 3; i++) for (const o of r.open()) if (a[o.id] !== undefined) r.atLeast(o.id, a[o.id]); };
function play(p = newProgress(CHAPTER2)): StoryRunner { const r = new StoryRunner(CHAPTER2, p); r.playing = true; r.start(); return r; }

describe('Chapter 2 "Growing Roots"', () => {
  it('its content holds together: real references, short lines, no family events, numbers from the config', () => {
    for (const { chapter: c } of STORY_CHAPTERS) {
      const ids = new Set(c.objectives.map((o) => o.id));
      expect(c.dialogues[c.opening]).toBeTruthy();
      if (c.closing) expect(c.dialogues[c.closing]).toBeTruthy();
      expect(c.goals.map((x) => x.id)).toEqual(['farm', 'arena', 'story']);
      expect(c.goals.flatMap((x) => x.objectives ?? []).sort()).toEqual([...ids].sort());   // (every objective in one goal)
      for (const x of c.goals) for (const s of x.scenes ?? []) expect(c.dialogues[s]).toBeTruthy();
      for (const o of c.objectives) { for (const a of o.after ?? []) expect(ids.has(a)).toBe(true); if (o.then) expect(c.dialogues[o.then]).toBeTruthy(); }
      for (const d of Object.values(c.dialogues)) {
        for (const ch of d.choices ?? []) if (ch.next) expect(c.dialogues[ch.next]).toBeTruthy();
        for (const l of d.lines) { expect(l.text.length).toBeLessThanOrEqual(110); expect(l.text).not.toMatch(/pregnan|baby|child/i); }
      }
    }
    const words = JSON.stringify(CHAPTER2.dialogues);
    for (const w of ['$50,000', '$7,500', '10 planters', '2 Farming Bots', '10 League Points']) expect(words).toContain(w);
    expect(new Set(Object.values(CHAPTER2.dialogues).flatMap((d) => d.lines.map((l) => l.speaker)))).toEqual(new Set(['narrator', 'sterling-aurora', 'sterling-nathan', 'gray-jerry', 'gray-sue', 'arch']));
  });

  it('either goal first: a scene after each, then the closing, then it is over', () => {
    for (const farmFirst of [true, false]) {
      const e = rich(2), r = play();
      expect(readAll(r)).toEqual(['ch2-opening', 'ch2-open-arena']);
      expect(r.open().map((o) => o.id)).toEqual(['ch2-planters', 'ch2-bots', 'ch2-points']);
      const farm = () => { plantAll(e); botAll(e); show(r, e); expect(r.isOpen(r.objective('ch2-field')!)).toBe(true); expect(readAll(r)).toEqual([]); developField(e, T0); show(r, e); };
      const arena = () => { e.league.points = 10; show(r, e); };
      if (farmFirst) farm(); else arena();
      expect(readAll(r)).toEqual([farmFirst ? 'ch2-field-paid' : 'ch2-points-won']);
      expect(r.finished).toBe(false);
      if (farmFirst) arena(); else farm();
      expect(r.finished).toBe(true);
      expect(r.over).toBe(false);
      expect(readAll(r)).toEqual([farmFirst ? 'ch2-points-won' : 'ch2-field-paid', 'ch2-closing']);
      expect(r.over).toBe(true);
      expect(CHAPTER2.goals.map((x) => r.goal(x).complete)).toEqual([true, true, true]);
      // (started again after a reload: nothing said twice)
      expect(readAll(play(JSON.parse(JSON.stringify(r.state))))).toEqual([]);
    }
  });

  it('counts what is owned now: buying and selling one planter over and over never reaches ten', () => {
    const e = rich(2), r = play();
    readAll(r);
    for (let i = 0; i < 9; i++) buyPlanter(e, 'small', i * 3, 0, 0, T0);
    show(r, e);
    for (let i = 0; i < 5; i++) {
      sellPlanter(e, e.planters[0].id, T0); show(r, e);
      expect(r.view(r.objective('ch2-planters')!).count).toBe(8);
      buyPlanter(e, 'small', 0, 0, 0, T0);
      r.trigger({ type: 'planter-bought', what: 'small' }); show(r, e);
      expect(r.view(r.objective('ch2-planters')!)).toMatchObject({ count: 9, done: false });
    }
    buyPlanter(e, 'small', 0, 9, 0, T0); show(r, e);
    expect(r.isDone('ch2-planters')).toBe(true);
  });

  it('losing every match still finishes it (ten losses are ten points)', () => {
    const e = newEconomy(C, T0); openChapter(e, 2); saveEconomy(1, e, store);
    const r = play(); readAll(r);
    for (let i = 0; i < CHAPTER2_GOALS.leaguePoints; i++) {
      expect(r.isDone('ch2-points')).toBe(false);
      payLeaguePrize(1, C, `loss-${i}`, { reason: 'time', winner: 'lettuce', orange: 5 }, { store, now: T0, prize: 7500 });
      r.trigger({ type: 'league-paid', what: 'loss' });
      show(r, loadEconomy(1, C, store, T0));
    }
    expect(r.isDone('ch2-points')).toBe(true);
    expect(readAll(r)).toEqual(['ch2-points-won']);
  });

  it('time away never moves it: offline changes neither the chapter, the points nor the field', () => {
    const e = rich(2); plantAll(e); botAll(e);
    for (const p of e.planters) p.manage = 'auto';
    store.setItem('totl-career-active', '1');
    expect(catchUp(1, e, T0 + 12 * 3600_000, store)!.net).toBeGreaterThan(0);
    expect([e.chapter, e.league, e.field]).toEqual([2, { points: 0, from: 0 }, null]);
  });
});

describe('the story\'s chapters saved', () => {
  const ch1Done = (upTo = CHAPTER1.objectives.length) => {
    const p = newProgress(CHAPTER1);
    p.seen.push('opening', 'opening-plant');
    for (const o of CHAPTER1.objectives.slice(0, upTo)) { p.done.push(o.id); p.progress[o.id] = o.goal.count ?? 1; if (o.then) p.seen.push(o.then); }
    return p;
  };
  /** as v0.3.132 wrote it: no `past` */
  const oldSave = (slot: number, p: ReturnType<typeof newProgress>, career = C) => store.setItem(storyKey(slot), JSON.stringify({ ...p, career }));

  it('an old save in the middle of Chapter 1 goes on where it was', () => {
    oldSave(1, ch1Done(5));
    expect(savedChapter(1, C, store)).toBe('ch1-new-beginning');
    const p = loadStory(1, C, storyChapter(savedChapter(1, C, store)).chapter, store);
    keepOlderStory(p);
    const r = new StoryRunner(CHAPTER1, p); r.playing = true; r.start();
    expect(r.current()?.id).toBe('auto-first');
    expect([r.waiting, r.over]).toEqual([0, false]);
  });

  it('an old save that finished Chapter 1 is over at once: Chapter 2 begins, Chapter 1 is kept', () => {
    oldSave(1, ch1Done());
    const r = new StoryRunner(CHAPTER1, loadStory(1, C, CHAPTER1, store)); r.playing = true; r.start();
    expect(r.over).toBe(true);
    expect(chapterAfter(CHAPTER1)?.chapter).toBe(CHAPTER2);
    expect(chapterAfter(CHAPTER2)).toBeNull();
    beginChapter(1, C, r.state, CHAPTER2, store);
    expect(savedChapter(1, C, store)).toBe('ch2-growing-roots');
    expect(loadStory(1, C, CHAPTER1, store).done).toHaveLength(12);
    const p = loadStory(1, C, CHAPTER2, store);
    expect(p).toEqual(newProgress(CHAPTER2));
    // (played on, saved many times: Chapter 1's record is still there)
    p.seen.push('ch2-opening'); saveStory(1, C, p, store); saveStory(1, C, p, store);
    expect(loadStory(1, C, CHAPTER2, store).seen).toEqual(['ch2-opening']);
    expect(loadStory(1, C, CHAPTER1, store).done).toHaveLength(12);
  });

  it('three slots stay separate, and a New Game in a slot starts the story afresh', () => {
    for (const slot of [1, 2, 3]) oldSave(slot, ch1Done(slot === 1 ? 12 : slot), `career-${slot}`);
    beginChapter(1, 'career-1', loadStory(1, 'career-1', CHAPTER1, store), CHAPTER2, store);
    expect([1, 2, 3].map((s) => savedChapter(s, `career-${s}`, store))).toEqual(['ch2-growing-roots', 'ch1-new-beginning', 'ch1-new-beginning']);
    expect([2, 3].map((s) => loadStory(s, `career-${s}`, CHAPTER1, store).done.length)).toEqual([2, 3]);
    expect(savedChapter(1, 'a new career', store)).toBeNull();
    expect(loadStory(1, 'a new career', CHAPTER1, store).done).toEqual([]);
    // (the limits too: slot 1's chapter is never slot 2's)
    setChapterNow(1, 'career-1', 2);
    setCareerScope(2, 'career-2', store);
    expect(chapterNow()).toBe(1);
    setCareerScope(1, 'career-1', store);
    expect(chapterNow()).toBe(2);
  });

  it('the "Chapter complete" card lists what really opens, and nothing for a chapter not made yet', () => {
    expect(whatOpens(1).map((o) => `${o.text}: ${o.value}`)).toEqual([
      'Planters: up to 10', 'Farming Bots: up to 2', 'League prize: $7,500', 'Paint ATK and Tile HP: up to Lv 5', 'Unit slots: up to 4', 'Marker upgrades: up to Lv 3']);
    expect(whatOpens(2)).toEqual([]);
  });
});

it('the bots\' simulation still runs the same with the gates (a sanity check on advance)', () => {
  const e = rich(2); plantAll(e); botAll(e);
  for (const p of e.planters) p.manage = 'auto';
  expect(advance(e, T0 + 3600_000).harvests.length).toBeGreaterThan(20);
});
