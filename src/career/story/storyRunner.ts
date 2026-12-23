/* =====================================================================
   career/story/storyRunner.ts — THE STORY RUNNER: PLAYS A CHAPTER'S DIALOGUES AND OBJECTIVES (v0.3.119, Chapter 1
   "A New Beginning"; Trello C1.3).

   REUSABLE: it knows nothing of farming. It is given a Chapter (storyTypes.ts) and the career's StoryProgress, and:
     • plays the chapter's OPENING dialogue once;
     • then opens its OBJECTIVES in order (an objective shows once every objective in its `after` is done; none: from the
       start), counts the STORY TRIGGERS raised by the game toward each OPEN objective's goal (its `what` must match
       when the goal names one), completes it at its count, queues its `then` dialogue and sets the dialogues' flags.
   Pure logic: it never touches the page. The UI (dialogueUi.ts) asks it for the next dialogue to show (`nextDialogue`)
   and tells it when one is finished (`finishDialogue`); the career module (homestead/career/storyModule.ts) feeds it
   the triggers and saves it.

   NEVER WHILE THE CAREER IS NOT PLAYED: a trigger counts only while the runner is `playing` (set by the career module
   between open and close). Offline catch-up raises no triggers (career/economy.ts), and even if one came while the
   career is shut it would be ignored here.

   v0.3.133 CHAPTERS (Trello 03.13): a chapter may have a CLOSING dialogue, played once every objective is done; the chapter
   is `over` when its objectives are done and every dialogue of it has been read. A finished chapter's progress is KEPT
   (`past`, by its id) when the next one begins (`beginChapter`), so nothing of it is ever lost or played again.

   SAVED PER CAREER SLOT under `totl-career-<slot>-story`, with the career's `created` (like economy.ts), so a New Game
   in the same slot starts the story afresh. Every read and write is in try/catch (a private window never throws).
   ===================================================================== */
import { STORY_EVENT, type Chapter, type ChapterGoal, type Dialogue, type Objective, type StoryProgress, type StoryTrigger } from './storyTypes';

// ---- SAVING (per career slot) -----------------------------------------------------------------------------------------

export type StoryStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const storeOf = (): StoryStore | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
export const storyKey = (slot: number): string => `totl-career-${slot}-story`;

/** What is written: the chapter's progress, which career it belongs to (its `created`), and the finished chapters'. */
interface SavedStory extends StoryProgress { career: string; past?: Record<string, StoryProgress> }

/** A chapter's progress from its start. */
export function newProgress(chapter: Chapter): StoryProgress {
  return { version: 1, chapter: chapter.id, flags: [], progress: {}, done: [], seen: [] };
}

const strings = (a: unknown): string[] => (Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string') : []);

/** A saved chapter's progress made whole. */
function wholeProgress(s: Partial<StoryProgress>, id: string): StoryProgress {
  const progress: Record<string, number> = {};
  for (const [k, v] of Object.entries(s.progress ?? {})) if (Number.isFinite(v)) progress[k] = Math.max(0, Number(v));
  return { version: 1, chapter: id, flags: strings(s.flags), progress, done: strings(s.done), seen: strings(s.seen) };
}

/** The slot's saved story if it is this career's, or null (none, unreadable, another career's). */
function readStory(slot: number, career: string, store: StoryStore | null): SavedStory | null {
  try {
    const s = JSON.parse(store?.getItem(storyKey(slot)) || 'null') as Partial<SavedStory> | null;
    if (!s || s.version !== 1 || s.career !== career || typeof s.chapter !== 'string') return null;
    const past: Record<string, StoryProgress> = {};
    if (s.past && typeof s.past === 'object') for (const [id, p] of Object.entries(s.past)) if (p && typeof p === 'object') past[id] = wholeProgress(p, id);
    return { ...wholeProgress(s, s.chapter), career, past };
  } catch { return null; }   // (a damaged save: a fresh start)
}

/** The id of the chapter the slot's story is in (null: no story saved for this career). */
export const savedChapter = (slot: number, career: string, store: StoryStore | null = storeOf()): string | null => readStory(slot, career, store)?.chapter ?? null;

/** The slot's story progress in this chapter -- the one being played, or a finished one's record -- or a fresh one (no save, unreadable, another career, never begun). */
export function loadStory(slot: number, career: string, chapter: Chapter, store: StoryStore | null = storeOf()): StoryProgress {
  const s = readStory(slot, career, store);
  if (!s) return newProgress(chapter);
  if (s.chapter === chapter.id) return wholeProgress(s, chapter.id);
  return s.past?.[chapter.id] ?? newProgress(chapter);
}

/** Save the chapter being played (the finished chapters' records kept as they are). */
export function saveStory(slot: number, career: string, p: StoryProgress, store: StoryStore | null = storeOf()): boolean {
  const past = { ...(readStory(slot, career, store)?.past ?? {}) };
  delete past[p.chapter];
  return writeStory(slot, { ...p, career, ...(Object.keys(past).length ? { past } : {}) }, store);
}

/** v0.3.133 The next chapter begins: the finished one's progress put away under its id, the new one's saved, in one write. */
export function beginChapter(slot: number, career: string, finished: StoryProgress, next: Chapter, store: StoryStore | null = storeOf()): StoryProgress {
  const past = { ...(readStory(slot, career, store)?.past ?? {}), [finished.chapter]: finished };
  const p = newProgress(next);
  writeStory(slot, { ...p, career, past }, store);
  return p;
}

function writeStory(slot: number, s: SavedStory, store: StoryStore | null): boolean {
  try { store?.setItem(storyKey(slot), JSON.stringify(s)); return !!store; } catch { return false; }
}

export function clearStory(slot: number, store: StoryStore | null = storeOf()): void {
  try { store?.removeItem(storyKey(slot)); } catch { /* (no storage) */ }
}

// ---- THE RUNNER -------------------------------------------------------------------------------------------------------

/** What the runner tells whoever shows it (all optional). */
export interface StoryHooks {
  /** progress changed (an objective counted, completed or opened; a dialogue finished): save, redraw the tracker */
  changed?(): void;
  /** a dialogue is waiting to be shown (the UI pulls it with `nextDialogue`) */
  dialogueReady?(): void;
  /** an objective was completed */
  completed?(o: Objective): void;
}

/** How far an objective is (for the tracker). */
export interface ObjectiveView {
  objective: Objective;
  count: number;
  goal: number;
  done: boolean;
}

const goalOf = (o: Objective): number => Math.max(1, Math.floor(o.goal.count ?? 1));

export class StoryRunner {
  /** triggers count only while true (the career module sets it between open and close) */
  playing = false;
  /** dialogues waiting to be shown, in order */
  private readonly queue: string[] = [];

  constructor(readonly chapter: Chapter, readonly state: StoryProgress, private readonly hooks: StoryHooks = {}) {}

  /**
   * Begin (or resume): the opening dialogue if it was never finished; a completed objective's `then` dialogue that was
   * never finished (the game shut mid-way); then any objective already counted to its goal is completed.
   */
  start(): void {
    if (!this.seen(this.chapter.opening)) this.enqueue(this.chapter.opening);
    for (const o of this.chapter.objectives) {
      if (this.isDone(o.id) && o.then && !this.seen(o.then)) this.enqueue(o.then);
    }
    this.settle();
  }

  // ---- reading --------------------------------------------------------------------------------------------------------

  seen(dialogueId: string): boolean { return this.state.seen.includes(dialogueId); }
  isDone(objectiveId: string): boolean { return this.state.done.includes(objectiveId); }
  hasFlag(flag: string): boolean { return this.state.flags.includes(flag); }
  /** the objectives are open only once the opening dialogue has been seen */
  get begun(): boolean { return this.seen(this.chapter.opening); }

  /** Is this objective open (shown, counting): begun, not done, everything in its `after` done? */
  isOpen(o: Objective): boolean {
    return this.begun && !this.isDone(o.id) && (o.after ?? []).every((a) => this.isDone(a));
  }

  /** The open objectives, in the chapter's order. */
  open(): Objective[] { return this.chapter.objectives.filter((o) => this.isOpen(o)); }

  /** The first open objective (the tracker's chip), or null (not begun, or all done). */
  current(): Objective | null { return this.open()[0] ?? null; }

  /** The done and open objectives, in the chapter's order (the tracker's list). */
  list(): ObjectiveView[] {
    return this.chapter.objectives
      .filter((o) => this.isDone(o.id) || this.isOpen(o))
      .map((o) => this.view(o));
  }

  view(o: Objective): ObjectiveView {
    const goal = goalOf(o), done = this.isDone(o.id);
    return { objective: o, goal, done, count: done ? goal : Math.min(goal, this.state.progress[o.id] ?? 0) };
  }

  objective(id: string): Objective | undefined { return this.chapter.objectives.find((o) => o.id === id); }
  dialogue(id: string): Dialogue | undefined { return this.chapter.dialogues[id]; }

  /** Is every objective of the chapter done? */
  get finished(): boolean { return this.chapter.objectives.every((o) => this.isDone(o.id)); }

  /** v0.3.133 Is the chapter over: every objective done, its closing read and no dialogue of it waiting? */
  get over(): boolean { return this.finished && !this.queue.length && (!this.chapter.closing || this.seen(this.chapter.closing)); }

  /** v0.3.133 How far one of the chapter's goals is: `at` 0..1, and its steps done of how many. */
  goal(g: ChapterGoal): { at: number; done: number; of: number; complete: boolean } {
    const steps = [
      ...(g.objectives ?? []).map((id) => { const o = this.objective(id); const v = o ? this.view(o) : null; return v ? v.count / v.goal : 0; }),
      ...(g.scenes ?? []).map((id) => (this.seen(id) ? 1 : 0)),
    ];
    const done = steps.filter((x) => x >= 1).length;
    return { at: steps.length ? steps.reduce((a, b) => a + b, 0) / steps.length : 0, done, of: steps.length, complete: done === steps.length };
  }

  // ---- the triggers ---------------------------------------------------------------------------------------------------

  /**
   * A trigger raised by the game: one count to every OPEN objective whose goal it matches (one trigger counts once per
   * objective; an objective not yet open, or done, is not counted). Ignored while not playing. Returns whether it counted.
   */
  trigger(t: StoryTrigger): boolean {
    if (!this.playing || !t || typeof t.type !== 'string') return false;
    let counted = false;
    for (const o of this.open()) {
      if (o.goal.trigger !== t.type || o.goal.state) continue;
      if (o.goal.what !== undefined && o.goal.what !== t.what) continue;
      this.state.progress[o.id] = Math.min(goalOf(o), (this.state.progress[o.id] ?? 0) + 1);
      counted = true;
    }
    if (counted) { this.settle(); this.hooks.changed?.(); }
    return counted;
  }

  /**
   * Raise an OPEN objective's count to at least `n` (never lowers it): for a chapter that can tell from the game's own
   * state that something was already done (three beds already planted when "plant all three" opens). Ignored while
   * not playing, or when the objective is not open. (v0.3.133 a goal counted from the state follows it down too, until
   * it is reached: a planter sold is one fewer owned.)
   */
  atLeast(objectiveId: string, n: number): boolean {
    const o = this.objective(objectiveId);
    if (!this.playing || !o || !this.isOpen(o)) return false;
    const now = this.state.progress[o.id] ?? 0, to = Math.min(goalOf(o), Math.floor(n));
    if (to === now || (to < now && !o.goal.state)) return false;
    this.state.progress[o.id] = to;
    this.settle();
    this.hooks.changed?.();
    return true;
  }

  /** Complete every open objective that has reached its goal (and any it opens that already has). */
  private settle(): void {
    for (let guard = 0; guard < 100; guard++) {
      const ready = this.open().find((o) => (this.state.progress[o.id] ?? 0) >= goalOf(o));
      if (!ready) break;
      this.complete(ready);
    }
    // (v0.3.133 every objective done: the chapter's closing, after the last one's own dialogue)
    const c = this.chapter.closing;
    if (c && this.begun && this.finished && !this.seen(c)) this.enqueue(c);
  }

  private complete(o: Objective): void {
    if (this.isDone(o.id)) return;
    this.state.done.push(o.id);
    this.state.progress[o.id] = goalOf(o);
    if (o.then) this.enqueue(o.then);
    this.hooks.completed?.(o);
  }

  // ---- the dialogues --------------------------------------------------------------------------------------------------

  private enqueue(id: string): void {
    if (!this.chapter.dialogues[id] || this.queue.includes(id)) return;
    this.queue.push(id);
    this.hooks.dialogueReady?.();
  }

  /** The next dialogue waiting to be shown (it stays waiting until `finishDialogue`), or null. */
  nextDialogue(): Dialogue | null {
    const id = this.queue[0];
    return id ? this.chapter.dialogues[id] ?? null : null;
  }

  /** How many dialogues are waiting. */
  get waiting(): number { return this.queue.length; }

  /**
   * A dialogue was shown to its end (or skipped: `choice` null). Marks it seen, sets its flags and the choice's, and
   * queues the choice's next dialogue right after it. The opening finished opens the first objectives.
   */
  finishDialogue(id: string, choice: number | null = null): void {
    const d = this.chapter.dialogues[id];
    const at = this.queue.indexOf(id);
    if (at >= 0) this.queue.splice(at, 1);
    if (!d) return;
    if (!this.seen(id)) this.state.seen.push(id);
    for (const f of d.sets ?? []) this.flag(f);
    const c = choice !== null ? d.choices?.[choice] : undefined;
    if (c) {
      for (const f of c.sets ?? []) this.flag(f);
      if (c.next && this.chapter.dialogues[c.next] && !this.queue.includes(c.next)) {
        this.queue.unshift(c.next);
        this.hooks.dialogueReady?.();
      }
    }
    this.settle();
    this.hooks.changed?.();
  }

  /** v0.3.133 A flag set by whoever plays the story (a card shown), and saved. */
  mark(f: string): void { if (!this.hasFlag(f)) { this.flag(f); this.hooks.changed?.(); } }

  private flag(f: string): void { if (!this.hasFlag(f)) this.state.flags.push(f); }
}

// ---- LISTENING ---------------------------------------------------------------------------------------------------------

/**
 * Feed the STORY_EVENT triggers raised on `target` (the window by default) to the runner; returns the way to stop.
 * (The runner itself still ignores them while it is not `playing`.)
 */
export function listenStory(runner: StoryRunner, target: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> | null = globalThis as unknown as EventTarget): () => void {
  if (!target?.addEventListener) return () => {};
  const h = (ev: Event): void => {
    const t = (ev as CustomEvent<StoryTrigger>).detail;
    if (t && typeof t === 'object') runner.trigger(t);
  };
  target.addEventListener(STORY_EVENT, h);
  return () => target.removeEventListener(STORY_EVENT, h);
}
