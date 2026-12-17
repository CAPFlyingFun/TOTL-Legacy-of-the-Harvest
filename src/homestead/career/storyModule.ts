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
import { RailDrawer, mk, placeOf, railButton, railItem, type DrawerId, type PlaceId } from '../ui/rail';

/**
 * v0.3.131 WHERE EACH OBJECTIVE IS DONE (the Side Rail's objective chip and Tasks drawer): the place to find on the farm,
 * and the drawer (and its tab) to open for it.
 */
const WHERE: Record<string, { place?: PlaceId; drawer?: DrawerId; tab?: string; label?: string }> = {
  'planter-first': { place: 'planters', drawer: 'farm', tab: 'build', label: '🌱 Open Farm · Build' },
  'plant-first': { place: 'planters' },
  'harvest-first': { place: 'planters' },
  'sell-first': { drawer: 'farm', tab: 'market', label: '🌱 Open Farm · Market' },
  'bot-first': { drawer: 'farm', tab: 'bots', label: '🌱 Open Farm · Bots' },
  'auto-first': { place: 'planters', drawer: 'farm', tab: 'planters', label: '🌱 Open Farm · Planters' },
  'grow-farm': { place: 'planters', drawer: 'farm', tab: 'build', label: '🌱 Open Farm · Build' },
  'grid': { drawer: 'map', label: '🗺️ Open the map' },
  'league': { drawer: 'league', tab: 'event', label: '🏆 Open the League' },
  'league-paid': { drawer: 'league', tab: 'event', label: '🏆 Open the League' },
  'exchange': { drawer: 'league', tab: 'exchange', label: '💎 Open the A.R.C.H. Exchange' },
  'workshop': { place: 'workshop', drawer: 'workshop', label: '🛠️ Open the Workshop' },
};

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
  /** v0.3.131 the Side Rail's Tasks drawer */
  private drawer: RailDrawer | null = null;
  private chipKey = '';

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
      changed: () => { saveStory(ctx.slot, career, runner.state); this.tracker?.update(); this.tellGoal(ctx); this.chip(ctx); this.drawer?.refresh(); },
      completed: (o) => { this.tracker?.flash(); ctx.rail?.flashObjective(); ctx.notice(`✓ ${o.title}`, 2.2); },
    });
    this.runner = runner;
    const profiles = (() => { try { return loadProfiles(); } catch { return PROFILE_DEFAULTS; } })();
    this.ui = new DialogueUi(ctx.ui, { speaker: (id) => this.speaker(id, ctx, profiles) });
    // (v0.3.131 with the Side Rail: the objective chip along the bottom and the Tasks drawer, in place of the tracker)
    if (ctx.rail) {
      const rail = ctx.rail;
      this.drawer = new RailDrawer(rail.drawerHost, 'Career', 'Tasks & objectives', [], (body) => this.tasks(ctx, body));
      rail.register('tasks', this.drawer);
      this.chipKey = '';
    } else this.tracker = new ObjectiveTracker(ctx.ui, runner);
    this.wait = FIRST_DELAY;
    this.checkIn = 0;
    this.gridWas = ctx.strategyOn();
    runner.playing = true;
    this.stop = listenStory(runner);
    runner.start();
    saveStory(ctx.slot, career, runner.state);
    this.tracker?.update();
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
    this.drawer?.dispose(); this.drawer = null;
    ctx.rail?.objective(null);
    this.runner = null;
    if (import.meta.env?.DEV) delete (globalThis as unknown as { totlStory?: unknown }).totlStory;
  }

  /** v0.3.131 the Side Rail's objective chip: the current goal, and how to get on with it. */
  private chip(ctx: CareerContext): void {
    const r = this.runner, rail = ctx.rail;
    if (!r || !rail) return;
    const cur = r.current();
    if (!cur) {
      const key = r.list().length ? 'all' : 'none';
      if (key !== this.chipKey) { this.chipKey = key; rail.objective(key === 'all' ? 'Chapter 1 complete' : null, 'Tap to see your tasks'); }
      return;
    }
    const v = r.view(cur), w = WHERE[cur.id];
    const sub = `${v.goal > 1 ? `${v.count}/${v.goal} · ` : ''}${w?.place ? 'Tap to locate' : 'Tap for your tasks'}`;
    const key = `${cur.title}|${sub}`;
    if (key !== this.chipKey) { this.chipKey = key; rail.objective(cur.title, sub); }
  }

  /** v0.3.131 THE TASKS DRAWER: the objective and how to get there, the latest farm news, and what is done. */
  private tasks(ctx: CareerContext, body: HTMLElement): void {
    const r = this.runner, rail = ctx.rail;
    if (!r || !rail) return;
    const cur = r.current();
    if (cur) {
      const v = r.view(cur), w = WHERE[cur.id];
      mk('span', 'hs-tag is-amber', body, 'ACTIVE OBJECTIVE');
      mk('h3', 'hs-obj-title', body, cur.title);
      if (cur.hint) mk('p', '', body, cur.hint);
      if (v.goal > 1) {
        const m = mk('div', 'hs-meter-row', body);
        mk('span', 'hs-ml', m, 'Progress');
        mk('span', 'hs-mb', m).appendChild(mk('i', '')).style.width = `${Math.round((v.count / v.goal) * 100)}%`;
        mk('b', '', m, `${v.count}/${v.goal}`);
      }
      if (w?.place) {
        const p = placeOf(w.place);
        const box = mk('div', 'hs-box', body);
        mk('strong', '', box, `📍 ${p.name}`);
        mk('div', 'hs-muted', box, p.blurb);
        const acts = mk('div', 'hs-acts', box);
        railButton(acts, '◎ Locate', () => { rail.closeAll(); rail.locate(w.place!); }, 'flat');
        railButton(acts, '↗ Go there', () => { rail.closeAll(); rail.goTo(w.place!); }, 'gold');
      }
      if (w?.drawer && w.label) {
        const b = railButton(body, w.label, () => rail.open(w.drawer!, w.tab));
        b.classList.add('hs-wide');
      }
    } else mk('p', '', body, r.list().length ? '✓ Every Chapter 1 objective is done. More is on its way!' : 'Your story begins in a moment.');
    // (the farm's news: the jobs moving on, money in and out)
    if (ctx.log) {
      mk('h3', '', body, 'Recent');
      ctx.log.shownCount = 6;
      body.appendChild(ctx.log.root);
      ctx.log.draw(Date.now());
      if (ctx.log.root.hidden) mk('p', 'hs-muted', body, 'Nothing yet: the farm news shows here.');
    }
    const done = r.list().filter((x) => x.done).reverse();
    if (done.length) {
      mk('h3', '', body, 'Completed');
      for (const d of done) {
        const { side } = railItem(body, '✓', d.objective.title, '', 'is-done');
        mk('span', 'hs-tag', side, 'Done');
      }
    }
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
