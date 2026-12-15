// v0.3.119 Chapter 1's story runner (career/story/storyRunner.ts) and its content (career/story/chapter1.ts).
import { describe, it, expect } from 'vitest';
import { StoryRunner, listenStory, loadStory, saveStory, newProgress, storyKey, type StoryStore } from '../src/career/story/storyRunner';
import { CHAPTER1, chapter1Already } from '../src/career/story/chapter1';
import { STORY_EVENT, type Chapter, type StoryTrigger, type StoryTriggerType } from '../src/career/story/storyTypes';
import { newEconomy, plant, harvest, sell, buyBot } from '../src/career/economy';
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
      ['planted', 'harvested', 'sold', 'planted', 'bot-bought', 'grid-opened', 'competition-entered']);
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
    expect(r.current()?.id).toBe('plant-first');
    r.finishDialogue('opening-beds');
    // (started again: the opening is not played twice)
    r.start();
    expect(r.waiting).toBe(0);
  });

  it('the whole tutorial from a fake trigger sequence', () => {
    const done: string[] = [];
    const r = new StoryRunner(CHAPTER1, newProgress(CHAPTER1), { completed: (o) => done.push(o.id) });
    r.playing = true; r.start(); readAll(r);
    expect(r.current()?.title).toBe('Plant your first bed');
    r.trigger(t('planted', 'lettuce'));
    expect(readAll(r)).toEqual(['planted']);
    expect(r.current()?.id).toBe('harvest-first');
    expect(r.view(r.current()!)).toMatchObject({ count: 0, goal: 1 });
    r.trigger(t('sold', 'lettuce'));                            // (not this one's trigger: nothing)
    expect(r.current()?.id).toBe('harvest-first');
    r.trigger(t('harvested', 'lettuce'));
    r.trigger(t('sold', 'lettuce'));
    expect(readAll(r)).toEqual(['harvested', 'sold']);
    r.trigger(t('planted', 'lettuce'));
    r.trigger(t('planted', 'tomatoes'));
    expect(r.view(r.current()!)).toMatchObject({ count: 2, goal: 3 });
    r.trigger(t('planted', 'carrots'));
    r.trigger(t('bot-bought'));
    r.trigger(t('grid-opened'));
    expect(readAll(r)).toEqual(['planted-all', 'bot-bought', 'grid-opened']);
    expect(r.current()?.id).toBe('league');
    expect(r.finished).toBe(false);
    r.trigger(t('competition-entered'));
    expect(r.finished).toBe(true);
    expect(done).toEqual(['plant-first', 'harvest-first', 'sell-first', 'plant-all', 'bot-first', 'grid', 'league']);
  });

  it('no double counting: one trigger once per objective, never past the goal, none for a locked objective', () => {
    const r = begun();
    r.trigger(t('planted', 'lettuce'));
    // ('plant-all' wants plantings too, but it was not open: it starts at 0)
    r.trigger(t('harvested')); r.trigger(t('sold'));
    expect(r.view(r.objective('plant-all')!).count).toBe(0);
    r.trigger(t('planted'));
    expect(r.state.progress['plant-all']).toBe(1);
    // (a done objective is not counted again)
    expect(r.state.progress['plant-first']).toBe(1);
    r.trigger(t('planted')); r.trigger(t('planted')); r.trigger(t('planted'));
    expect(r.state.progress['plant-all']).toBe(3);
    expect(r.state.done.filter((d) => d === 'plant-all')).toHaveLength(1);
  });

  it('a goal with `what` counts only that', () => {
    const ch: Chapter = {
      id: 'x', title: 'X', opening: 'o', dialogues: { o: { id: 'o', lines: [{ speaker: 'narrator', text: 'hi' }] } },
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
    expect(r.atLeast('plant-first', 1)).toBe(false);
    expect(r.state.progress['plant-first'] ?? 0).toBe(0);
  });

  it('listens to the STORY_EVENT on its target, and stops', () => {
    const target = new EventTarget();
    const r = begun();
    const stop = listenStory(r, target);
    const raise = (d: StoryTrigger) => target.dispatchEvent(Object.assign(new Event(STORY_EVENT), { detail: d }));
    raise(t('planted', 'carrots'));
    expect(r.isDone('plant-first')).toBe(true);
    stop();
    raise(t('harvested'));
    expect(r.isDone('harvest-first')).toBe(false);
  });

  it('atLeast: what the farm already shows (three beds planted before "plant all three" opened)', () => {
    const e = newEconomy('c', 0);
    const r = begun();
    plant(e, 'bed-1', 'lettuce', 0); r.trigger(t('planted'));
    plant(e, 'bed-2', 'carrots', 0); plant(e, 'bed-3', 'tomatoes', 0);   // (planted before their objective opened)
    harvest(e, 'bed-1', 60_000); r.trigger(t('harvested'));
    sell(e, 'lettuce', undefined, 60_000); r.trigger(t('sold'));
    expect(r.current()?.id).toBe('plant-all');
    plant(e, 'bed-1', 'lettuce', 61_000); r.trigger(t('planted'));
    const already = chapter1Already(e);
    expect(already['plant-all']).toBe(3);
    for (const o of r.open()) if (already[o.id]) r.atLeast(o.id, already[o.id]);
    expect(r.isDone('plant-all')).toBe(true);
    // (a bot bought: the next one too)
    e.cash = 5000; buyBot(e, 62_000);
    const a2 = chapter1Already(e);
    for (const o of r.open()) if (a2[o.id]) r.atLeast(o.id, a2[o.id]);
    expect(r.isDone('bot-first')).toBe(true);
    // (atLeast never lowers)
    expect(r.atLeast('grid', 0)).toBe(false);
  });
});

describe('story saves', () => {
  it('per slot, kept apart', () => {
    const store = memory();
    const a = begun(loadStory(1, 'career-a', CHAPTER1, store));
    a.trigger(t('planted'));
    saveStory(1, 'career-a', a.state, store);
    expect(Object.keys(store.data)).toEqual([storyKey(1)]);
    expect(storyKey(1)).toBe('totl-career-1-story');
    const b = loadStory(2, 'career-b', CHAPTER1, store);
    expect(b.done).toEqual([]);
    expect(b.seen).toEqual([]);
    expect(loadStory(1, 'career-a', CHAPTER1, store).done).toEqual(['plant-first']);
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
    r.trigger(t('planted')); readAll(r);
    r.trigger(t('harvested'));              // ('harvested' dialogue queued, the game shut before it was read)
    r.trigger(t('sold'));
    readAll(r);                             // (read 'harvested' and 'sold'...)
    r.trigger(t('planted'));                // (plant-all 1/3)
    r.trigger(t('planted'));                // (2/3)
    saveStory(1, 'c', r.state, store);
    const back = new StoryRunner(CHAPTER1, loadStory(1, 'c', CHAPTER1, store));
    back.playing = true; back.start();
    expect(back.waiting).toBe(0);
    expect(back.current()?.id).toBe('plant-all');
    expect(back.view(back.current()!).count).toBe(2);
    back.trigger(t('planted'));
    expect(back.isDone('plant-all')).toBe(true);
    // (shut before the 'planted-all' dialogue was read: it comes again on the next start)
    saveStory(1, 'c', back.state, store);
    const again = new StoryRunner(CHAPTER1, loadStory(1, 'c', CHAPTER1, store));
    again.playing = true; again.start();
    expect(again.nextDialogue()?.id).toBe('planted-all');
    expect(again.current()?.id).toBe('bot-first');
  });
});
