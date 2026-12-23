/* =====================================================================
   career/story/storyTypes.ts — THE STORY'S SHARED SHAPES (v0.3.119, Chapter 1 "A New Beginning"; Trello 00.04).

   A reusable dialogue and objective system: text first, voice recordings later (each line may name a `voice` clip,
   played when it exists). The Story agent builds the runner and the UI behind these; every other part of the career
   only raises STORY TRIGGERS (`storyTrigger`) and reads the objective list. Story progress is the career's own (kept
   per slot) and moves only while the career is played: offline catch-up never raises a trigger.
   ===================================================================== */

/** Who speaks a line: a character's id (characters/profiles.ts), or 'narrator' / 'system'. */
export type Speaker = string;

export interface DialogueLine {
  speaker: Speaker;
  text: string;
  /** a voice clip's id, for later (played when present; text shown either way) */
  voice?: string;
  /** a portrait mood ('happy', 'thinking'...), optional */
  mood?: string;
}

export interface DialogueChoice {
  text: string;
  /** the dialogue it leads to, or null to end */
  next: string | null;
  /** story flags it sets */
  sets?: string[];
}

export interface Dialogue {
  id: string;
  lines: DialogueLine[];
  /** shown after the last line (none: it simply ends) */
  choices?: DialogueChoice[];
  /** flags set when it finishes */
  sets?: string[];
}

/** What finishes an objective: a trigger raised by the game (with a count, `count` times). */
export interface ObjectiveGoal {
  trigger: StoryTriggerType;
  /** e.g. a crop id, a bed id: the trigger's `what` must match when given */
  what?: string;
  count?: number;
  /** v0.3.133 counted only from the career's own state (planters owned now, League Points), never from triggers: exact, up or down, until it is reached */
  state?: boolean;
}

export interface Objective {
  id: string;
  title: string;
  /** one line of help under it */
  hint?: string;
  goal: ObjectiveGoal;
  /** shown once these objectives are done (none: from the chapter's start) */
  after?: string[];
  /** a dialogue played when it completes */
  then?: string;
}

/** v0.3.133 one of a chapter's three goals (Trello 03.13: the farm, the arena, the story), as the Tasks drawer shows it. */
export interface ChapterGoal {
  id: 'farm' | 'arena' | 'story';
  icon: string;
  title: string;
  /** the objectives that make it up */
  objectives?: string[];
  /** the story's: the dialogues to have been seen */
  scenes?: string[];
  /** its objectives listed under it, each with its count (a goal worked on in any order) */
  listed?: boolean;
}

export interface Chapter {
  id: string;
  /** v0.3.133 its number: its limits and prize are chapterConfig.ts's */
  number: number;
  title: string;
  /** the dialogue that opens it */
  opening: string;
  dialogues: Record<string, Dialogue>;
  objectives: Objective[];
  /** v0.3.133 its three goals */
  goals: ChapterGoal[];
  /** v0.3.133 the dialogue that ends it, once every objective is done (none: it ends with the last objective's) */
  closing?: string;
}

/** THE TRIGGERS the game raises (the farm, the economy, the League). */
export type StoryTriggerType =
  | 'career-opened'
  | 'planter-bought'
  | 'auto-set'
  | 'planted'
  | 'harvested'
  | 'sold'
  | 'bot-bought'
  | 'offline-collected'
  | 'competition-entered'
  | 'competition-finished'
  | 'returned-home'
  | 'grid-opened'
  /** v0.3.126 a completed League match paid (cash, Shards, Tokens) */
  | 'league-paid'
  /** v0.3.126 the A.R.C.H. Exchange opened (the 🏆 League card's EXCHANGE tab) */
  | 'exchange-opened'
  /** v0.3.130 someone walked into the open A.R.C.H. Workshop (Trello 03.12) */
  | 'workshop-entered'
  /** v0.3.133 the first field's development paid for (Trello 03.13) */
  | 'field-developed';

export interface StoryTrigger {
  type: StoryTriggerType;
  /** what it was about (a crop, a bed...) */
  what?: string;
  /** how many (a harvest's count, a sale's dollars...) */
  amount?: number;
}

/** Each career's own story progress in one chapter (saved per slot; v0.3.133 a finished chapter's kept beside it). */
export interface StoryProgress {
  version: 1;
  chapter: string;
  flags: string[];
  /** objective id → progress count */
  progress: Record<string, number>;
  done: string[];
  /** dialogues seen */
  seen: string[];
}

export const STORY_EVENT = 'totl:story';

/** Raise a story trigger (the story runner, when running, listens; offline catch-up never calls this). */
export function storyTrigger(t: StoryTrigger): void {
  try { globalThis.dispatchEvent?.(new CustomEvent(STORY_EVENT, { detail: t })); } catch { /* (no window: tests) */ }
}
