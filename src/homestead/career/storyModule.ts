/* =====================================================================
   homestead/career/storyModule.ts — THE STORY IN THE HOMESTEAD (v0.3.119, Chapter 1 "A New Beginning"; Trello C1.3).

   The career module (careerLink.ts) that plays the story while a career is played:
     • loads the slot's story progress (career/story/storyRunner.ts; a New Game in the slot starts it afresh), starts
       the runner, listens to the STORY TRIGGERS the game raises (`storyTrigger`) and saves on every change;
     • shows the waiting dialogues one after another in the dialogue panel (career/story/dialogueUi.ts), the first a
       moment after the Homestead opens (the loading screen gone, the cards' pictures drawn);
     • keeps the objective chip (career/story/objectiveTracker.ts) up to date;
     • twice a second, raises each open objective to what the farm already shows (chapter1.ts `chapter1Already`:
       planters already owned when "Grow your farm" opens), and raises 'grid-opened' when the strategy (🗺️) view is
       opened; v0.3.124 an older career's progress kept (chapter1.ts `keepOlderStory`).
   The runner counts only between open and close (`playing`): nothing moves the story while the career is not played,
   and offline catch-up raises no triggers.
   ===================================================================== */
import type { CareerContext, CareerModule } from './careerLink';
import { CHAPTER1, chapter1Already, keepOlderStory } from '../../career/story/chapter1';
import { StoryRunner, listenStory, loadStory, saveStory } from '../../career/story/storyRunner';
import { DialogueUi, type SpeakerLook } from '../../career/story/dialogueUi';
import { ObjectiveTracker } from '../../career/story/objectiveTracker';
import { storyTrigger } from '../../career/story/storyTypes';
import { PROFILE_DEFAULTS, firstName, isCharacterId, loadProfiles } from '../../characters/profiles';

/** Seconds after the Homestead opens before the first dialogue shows. */
const FIRST_DELAY = 1.2;
/** Seconds between two dialogues (a breath between them). */
const BETWEEN = 0.35;
/** How often the farm's own state is read for the open objectives. */
const CHECK_EVERY = 0.5;

class StoryModule implements CareerModule {
  readonly id = 'story';
  private runner: StoryRunner | null = null;
  private ui: DialogueUi | null = null;
  private tracker: ObjectiveTracker | null = null;
  private stop: (() => void) | null = null;
  private wait = FIRST_DELAY;
  private checkIn = 0;
  private gridWas = false;

  /** v0.3.122 the current objective, pinned first in the career's Tasks panel (activityLog.ts) */
  private tellGoal(ctx: CareerContext): void {
    const r = this.runner;
    if (!r || !ctx.log) return;
    const cur = r.current();
    if (!cur) { ctx.log.goal(null); return; }
    const v = r.view(cur);
    ctx.log.goal({ title: cur.title, count: v.count, goal: v.goal, hint: cur.hint ?? '', done: false });
  }

  open(ctx: CareerContext): void {
    const career = ctx.career.created;
    const progress = loadStory(ctx.slot, career, CHAPTER1);
    // (v0.3.124 an older career: the new steps before what it already did are done, their dialogues never played)
    keepOlderStory(progress);
    const runner = new StoryRunner(CHAPTER1, progress, {
      changed: () => { saveStory(ctx.slot, career, runner.state); this.tracker?.update(); this.tellGoal(ctx); },
      completed: (o) => { this.tracker?.flash(); ctx.notice(`✓ ${o.title}`, 2.2); },
    });
    this.runner = runner;
    const profiles = (() => { try { return loadProfiles(); } catch { return PROFILE_DEFAULTS; } })();
    this.ui = new DialogueUi(ctx.ui, { speaker: (id) => this.speaker(id, ctx, profiles) });
    this.tracker = new ObjectiveTracker(ctx.ui, runner);
    this.wait = FIRST_DELAY;
    this.checkIn = 0;
    this.gridWas = ctx.strategyOn();
    runner.playing = true;
    this.stop = listenStory(runner);
    runner.start();
    saveStory(ctx.slot, career, runner.state);
    this.tracker.update();
    this.tellGoal(ctx);
    if (import.meta.env?.DEV) (globalThis as unknown as { totlStory?: unknown }).totlStory = { runner, ui: this.ui, tracker: this.tracker };
  }

  frame(dt: number, ctx: CareerContext): void {
    const runner = this.runner, ui = this.ui;
    if (!runner || !ui) return;
    ui.frame(dt);
    this.tracker?.frame(dt);
    // (the next dialogue waiting, once none is showing and the pause before it is over)
    if (!ui.isOpen && this.wait > 0) this.wait -= dt;
    if (!ui.isOpen && runner.waiting) {
      if (this.wait <= 0) {
        const d = runner.nextDialogue();
        if (d) ui.play(d, (choice) => { this.wait = BETWEEN; runner.finishDialogue(d.id, choice); });
      }
    }
    // (the strategy view opened: the grid looked at)
    const grid = ctx.strategyOn();
    if (grid && !this.gridWas) storyTrigger({ type: 'grid-opened' });
    this.gridWas = grid;
    // (what the farm already shows, for the open objectives)
    this.checkIn -= dt;
    if (this.checkIn <= 0) {
      this.checkIn = CHECK_EVERY;
      const already = chapter1Already(ctx.economy);
      for (const o of runner.open()) if (already[o.id]) runner.atLeast(o.id, already[o.id]);
    }
  }

  close(ctx: CareerContext): void {
    const runner = this.runner;
    if (runner) { runner.playing = false; saveStory(ctx.slot, ctx.career.created, runner.state); }
    this.stop?.(); this.stop = null;
    this.ui?.dispose(); this.ui = null;
    this.tracker?.dispose(); this.tracker = null;
    this.runner = null;
    if (import.meta.env?.DEV) delete (globalThis as unknown as { totlStory?: unknown }).totlStory;
  }

  /** Who speaks: Nathan and Aurora with their character cards' live pictures, A.R.C.H., the narrator. */
  private speaker(id: string, ctx: CareerContext, profiles: ReturnType<typeof loadProfiles>): SpeakerLook {
    if (id === 'narrator') return { name: '', initial: '', portrait: null, kind: 'narrator' };
    if (id === 'arch') return { name: 'A.R.C.H.', initial: 'ARC', portrait: null, kind: 'arch' };
    if (id === 'system') return { name: 'System', initial: 'i', portrait: null, kind: 'arch' };
    const p = isCharacterId(id) ? profiles[id] ?? PROFILE_DEFAULTS[id] : null;
    const name = p ? firstName(p) : id;
    // (their card's picture: the card whose name is theirs)
    let portrait: HTMLCanvasElement | null = null;
    for (const card of ctx.ui.querySelectorAll<HTMLElement>('.hs-card')) {
      if (card.querySelector('.hs-card-head b')?.textContent === name) { portrait = card.querySelector('canvas.hs-card-face'); break; }
    }
    return { name, initial: name.charAt(0).toUpperCase(), portrait, kind: 'cast' };
  }
}

export const storyModule: CareerModule = new StoryModule();
