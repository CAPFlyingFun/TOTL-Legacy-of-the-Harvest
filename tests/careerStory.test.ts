// v0.3.119 Chapter 1's story runner (career/story/storyRunner.ts) and its content (career/story/chapter1.ts).
import { describe, it, expect } from 'vitest';
import { StoryRunner, listenStory, loadStory, saveStory, newProgress, storyKey, type StoryStore } from '../src/career/story/storyRunner';
import { CHAPTER1, chapter1Already, keepOlderStory, GROW_TO } from '../src/career/story/chapter1';
import { STORY_EVENT, type Chapter, type StoryTrigger, type StoryTriggerType } from '../src/career/story/storyTypes';
import { newEconomy, plant, harvest, sell, buyBot, buyPlanter, setManage } from '../src/career/economy';
import { ECONOMY } from '../src/career/economyConfig';

const memory = (): StoryStore & { data: Record<string, string> } => {
  const data: Record<string, string> = {};
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; } };
};

/** A runner on Chapter 1, playing, its opening (and the choice's follow-up) read through. */
function begun(p = newProgress(CHAPTER1)): StoryRunner {
  const r = new StoryRunner(CHAPTER1, p);
  r.playing = true;
  r.start();
  readAll(r);
  return r;
}
/** Finish every waiting dialogue (the first choice taken). */
function readAll(r: StoryRunner): string[] {
  const read: string[] = [];
  for (let d = r.nextDialogue(), guard = 0; d && guard < 50; d = r.nextDialogue(), guard++) {
    read.push(d.id);
    r.finishDialogue(d.id, d.choices?.length ? 0 : null);
  }
  return read;
}
const t = (type: StoryTriggerType, what?: string): StoryTrigger => ({ type, what });

describe('Chapter 1 content', () => {
  it('every objective and dialogue reference is real, triggers are the shared ones', () => {
    const ids = new Set(CHAPTER1.objectives.map((o) => o.id));
    expect(CHAPTER1.dialogues[CHAPTER1.opening]).toBeTruthy();
    for (const o of CHAPTER1.objectives) {
      for (const a of o.after ?? []) expect(ids.has(a)).toBe(true);
      if (o.then) expect(CHAPTER1.dialogues[o.then]).toBeTruthy();
    }
    for (const d of Object.values(CHAPTER1.dialogues)) {
      expect(d.lines.length).toBeGreaterThan(0);
      for (const c of d.choices ?? []) if (c.next) expect(CHAPTER1.dialogues[c.next]).toBeTruthy();
      // (short lines for a phone; no family events)
      for (const l of d.lines) { expect(l.text.length).toBeLessThanOrEqual(110); expect(l.text).not.toMatch(/pregnan|baby/i); }
    }
    expect(CHAPTER1.objectives.map((o) => o.goal.trigger)).toEqual(
      ['planter-bought', 'planted', 'harvested', 'sold', 'bot-bought', 'auto-set', 'planter-bought', 'grid-opened', 'competition-entered', 'league-paid', 'exchange-opened', 'workshop-entered']);
  });

  it('its numbers come from ECONOMY', () => {
    const all = Object.values(CHAPTER1.dialogues).flatMap((d) => d.lines.map((l) => l.text)).join(' ');
    expect(all).toContain(`$${ECONOMY.bots.prices[0]}`);
    expect(all).toContain(`${ECONOMY.tutorial.firstGrowSeconds} seconds`);
    expect(all).toContain(`${Math.round(ECONOMY.bots.efficiency.start * 100)}%`);
  });
});

describe('the story runner', () => {
  it('plays the opening once, objectives only after it', () => {
    const r = new StoryRunner(CHAPTER1, newProgress(CHAPTER1));
    r.playing = true;
    r.start();
    expect(r.nextDialogue()?.id).toBe('opening');
    expect(r.current()).toBeNull();
    expect(r.trigger(t('planted', 'lettuce'))).toBe(false);   // (the opening not read yet)
    r.finishDialogue('opening', 1);
    expect(r.hasFlag('ch1-curious')).toBe(true);
    expect(r.nextDialogue()?.id).toBe('opening-beds');         // (the choice's follow-up, next)
    expect(r.current()?.id).toBe('planter-first');
    r.finishDialogue('opening-beds');
    // (started again: the opening is not played twice)
    r.start();
    expect(r.waiting).toBe(0);
  });

  it('the whole tutorial from a fake trigger sequence (v0.3.124: a planter first)', () => {
    const done: string[] = [];
    const r = new StoryRunner(CHAPTER1, newProgress(CHAPTER1), { completed: (o) => done.push(o.id) });
    r.playing = true; r.start(); readAll(r);
    expect(r.current()?.title).toBe('Build your first planter');
    r.trigger(t('planted', 'lettuce'));                         // (nothing to plant in yet: not this one's)
    r.trigger(t('planter-bought', 'medium'));
    expect(readAll(r)).toEqual(['planter-placed']);
    r.trigger(t('planted', 'lettuce'));
    expect(readAll(r)).toEqual(['planted']);
    expect(r.current()?.id).toBe('harvest-first');
    expect(r.view(r.current()!)).toMatchObject({ count: 0, goal: 1 });
    r.trigger(t('sold', 'lettuce'));                            // (not this one's trigger: nothing)
    expect(r.current()?.id).toBe('harvest-first');
    r.trigger(t('harvested', 'lettuce'));
    r.trigger(t('sold', 'lettuce'));
    expect(readAll(r)).toEqual(['harvested', 'sold']);
    r.trigger(t('bot-bought'));
    r.trigger(t('auto-set'));
    expect(readAll(r)).toEqual(['bot-bought', 'auto-set']);
    r.trigger(t('planter-bought', 'small'));
    expect(r.view(r.current()!)).toMatchObject({ count: 1, goal: GROW_TO });
    r.trigger(t('planter-bought', 'large')); r.trigger(t('planter-bought', 'small'));
    r.trigger(t('grid-opened'));
    expect(readAll(r)).toEqual(['farm-grown', 'grid-opened']);
    expect(r.current()?.id).toBe('league');
    expect(r.finished).toBe(false);
    r.trigger(t('competition-entered'));
    // (v0.3.126 Trello 03.11: a finished match introduces Shards and Tokens, then the Exchange)
    expect(r.current()?.id).toBe('league-paid');
    r.trigger(t('exchange-opened'));                             // (not open yet: nothing)
    r.trigger(t('league-paid', 'loss'));
    expect(readAll(r)).toEqual(['league-rewards']);
    expect(r.finished).toBe(false);
    r.trigger(t('exchange-opened'));
    expect(readAll(r)).toEqual(['exchange-seen']);
    // (v0.3.130 Trello 03.12: then the workshop, its key handed over with the first finished match)
    expect(r.finished).toBe(false);
    r.trigger(t('workshop-entered'));
    expect(readAll(r)).toEqual(['workshop-opened']);
    expect(r.finished).toBe(true);
    expect(done).toEqual(['planter-first', 'plant-first', 'harvest-first', 'sell-first', 'bot-first', 'auto-first', 'grow-farm', 'grid', 'league', 'league-paid', 'exchange', 'workshop']);
  });

  it('no double counting: one trigger once per objective, never past the goal, none for a locked objective', () => {
    const r = begun();
    r.trigger(t('planter-bought'));
    // ('grow-farm' wants planters too, but it was not open: it starts at 0)
    expect(r.view(r.objective('grow-farm')!).count).toBe(0);
    r.trigger(t('planted')); r.trigger(t('harvested')); r.trigger(t('sold')); r.trigger(t('bot-bought')); r.trigger(t('auto-set'));
    r.trigger(t('planter-bought'));
    expect(r.state.progress['grow-farm']).toBe(1);
    // (a done objective is not counted again)
    expect(r.state.progress['planter-first']).toBe(1);
    for (let i = 0; i < 5; i++) r.trigger(t('planter-bought'));
    expect(r.state.progress['grow-farm']).toBe(GROW_TO);
    expect(r.state.done.filter((d) => d === 'grow-farm')).toHaveLength(1);
  });

  it('a goal with `what` counts only that', () => {
    const ch: Chapter = {
      id: 'x', number: 1, title: 'X', goals: [], opening: 'o', dialogues: { o: { id: 'o', lines: [{ speaker: 'narrator', text: 'hi' }] } },
      objectives: [{ id: 'tom', title: 'Two tomatoes', goal: { trigger: 'harvested', what: 'tomatoes', count: 2 } }],
    };
    const r = new StoryRunner(ch, newProgress(ch));
    r.playing = true; r.start(); r.finishDialogue('o');
    r.trigger(t('harvested', 'lettuce'));
    r.trigger(t('harvested'));
    expect(r.state.progress.tom ?? 0).toBe(0);
    r.trigger(t('harvested', 'tomatoes')); r.trigger(t('harvested', 'tomatoes'));
    expect(r.isDone('tom')).toBe(true);
  });

  it('nothing counts while the career is not played', () => {
    const r = begun();
    r.playing = false;
    expect(r.trigger(t('planted'))).toBe(false);
    expect(r.atLeast('planter-first', 1)).toBe(false);
    expect(r.state.progress['planter-first'] ?? 0).toBe(0);
  });

  it('listens to the STORY_EVENT on its target, and stops', () => {
    const target = new EventTarget();
    const r = begun();
    const stop = listenStory(r, target);
    const raise = (d: StoryTrigger) => target.dispatchEvent(Object.assign(new Event(STORY_EVENT), { detail: d }));
    raise(t('planter-bought', 'medium'));
    expect(r.isDone('planter-first')).toBe(true);
    stop();
    raise(t('planted'));
    expect(r.isDone('plant-first')).toBe(false);
  });

  it('atLeast: what the farm already shows (planters owned before "Grow your farm" opened)', () => {
    const e = newEconomy('c', 0);
    const r = begun();
    const p1 = buyPlanter(e, 'medium', 0, 12, 0, 0)!; r.trigger(t('planter-bought'));
    plant(e, p1.id, 'lettuce', 0); r.trigger(t('planted'));
    buyPlanter(e, 'small', 6, 12, 0, 0); buyPlanter(e, 'small', -6, 12, 0, 0);   // (bought before their objective opened)
    harvest(e, p1.id, 60_000); r.trigger(t('harvested'));
    sell(e, 'lettuce', undefined, 60_000); r.trigger(t('sold'));
    e.cash = 5000; buyBot(e, 62_000);
    setManage(e, p1.id, 'auto');
    const already = chapter1Already(e);
    expect(already['grow-farm']).toBe(3);
    for (let k = 0; k < 4; k++) for (const o of r.open()) if (already[o.id]) r.atLeast(o.id, already[o.id]);
    expect(r.isDone('bot-first')).toBe(true);
    expect(r.isDone('auto-first')).toBe(true);
    expect(r.isDone('grow-farm')).toBe(true);
    // (atLeast never lowers)
    expect(r.atLeast('grid', 0)).toBe(false);
  });

  it('v0.3.124 an older career keeps its story: the new steps before what it did are done, their dialogues never played', () => {
    const old = { ...newProgress(CHAPTER1), done: ['plant-first', 'harvest-first', 'sell-first', 'plant-all', 'bot-first', 'grid'], seen: ['opening', 'planted', 'harvested', 'sold', 'planted-all', 'bot-bought', 'grid-opened'] };
    expect(keepOlderStory(old)).toBe(true);
    for (const id of ['planter-first', 'auto-first', 'grow-farm']) expect(old.done).toContain(id);
    const r = new StoryRunner(CHAPTER1, old);
    r.playing = true; r.start();
    expect(r.waiting).toBe(0);
    expect(r.current()?.id).toBe('league');
    // (an older career still before its bot: only the first planter's step is done for it)
    const early = { ...newProgress(CHAPTER1), done: ['plant-first', 'harvest-first'], seen: ['opening', 'planted', 'harvested'] };
    keepOlderStory(early);
    expect(early.done).toContain('planter-first');
    expect(early.done).not.toContain('auto-first');
    expect(keepOlderStory(early)).toBe(false);
  });
});

describe('story saves', () => {
  it('per slot, kept apart', () => {
    const store = memory();
    const a = begun(loadStory(1, 'career-a', CHAPTER1, store));
    a.trigger(t('planter-bought'));
    saveStory(1, 'career-a', a.state, store);
    expect(Object.keys(store.data)).toEqual([storyKey(1)]);
    expect(storyKey(1)).toBe('totl-career-1-story');
    const b = loadStory(2, 'career-b', CHAPTER1, store);
    expect(b.done).toEqual([]);
    expect(b.seen).toEqual([]);
    expect(loadStory(1, 'career-a', CHAPTER1, store).done).toEqual(['planter-first']);
  });

  it('a New Game in the slot (another `created`) starts fresh', () => {
    const store = memory();
    const a = begun();
    a.trigger(t('planted'));
    saveStory(1, 'old', a.state, store);
    expect(loadStory(1, 'new', CHAPTER1, store)).toEqual(newProgress(CHAPTER1));
  });

  it('a damaged save starts fresh, a missing store never throws', () => {
    const store = memory();
    store.data[storyKey(3)] = '{nope';
    expect(loadStory(3, 'c', CHAPTER1, store)).toEqual(newProgress(CHAPTER1));
    expect(loadStory(3, 'c', CHAPTER1, null)).toEqual(newProgress(CHAPTER1));
    expect(saveStory(3, 'c', newProgress(CHAPTER1), null)).toBe(false);
  });

  it('resumes mid-chapter: counts kept, an unseen `then` dialogue replayed, the opening not', () => {
    const store = memory();
    const r = begun();
    for (const k of ['planter-bought', 'planted', 'harvested', 'sold', 'bot-bought', 'auto-set'] as const) r.trigger(t(k));
    readAll(r);
    r.trigger(t('planter-bought'));         // (grow-farm 1/3)
    r.trigger(t('planter-bought'));         // (2/3)
    saveStory(1, 'c', r.state, store);
    const back = new StoryRunner(CHAPTER1, loadStory(1, 'c', CHAPTER1, store));
    back.playing = true; back.start();
    expect(back.waiting).toBe(0);
    expect(back.current()?.id).toBe('grow-farm');
    expect(back.view(back.current()!).count).toBe(2);
    back.trigger(t('planter-bought'));
    expect(back.isDone('grow-farm')).toBe(true);
    // (shut before the 'farm-grown' dialogue was read: it comes again on the next start)
    saveStory(1, 'c', back.state, store);
    const again = new StoryRunner(CHAPTER1, loadStory(1, 'c', CHAPTER1, store));
    again.playing = true; again.start();
    expect(again.nextDialogue()?.id).toBe('farm-grown');
    expect(again.current()?.id).toBe('grid');
  });
});
