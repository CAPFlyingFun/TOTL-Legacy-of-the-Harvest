/* =====================================================================
   homestead/career/activityLog.ts — THE CAREER'S TASKS PANEL (v0.3.122).

   Joshua, 2026-12-15: "a task, notification log that shows the last 3 things and it would combine your two separate
   task notifications ... look at Beyond Extinction's Quest Cards and see how it does it". As Beyond Extinction's quest
   tracker (SurvivalHud.ts `renderTracker`, styles.css `.be-sh-tracker`): ONE panel, upper left, a small title and the
   rows inside it -- each a line of text, a thin progress bar and a small status line under it; done ones turn green.
     • THE GOAL first (the story's current objective, its count and hint: storyModule.ts `goal`), in place of the
       separate objective chip, as Beyond Extinction's tracker replaces its objective card;
     • then the LAST_SHOWN latest things: each FARM JOB is one row that moves on in place (waiting → heading out →
       planting, its bar filling → complete, ready in 45 s; farmBeds.ts), and every other career message (a bot bought,
       sold, "not enough cash") is a row of its own (CareerContext `notice` comes here, not the pop-up line).
   A tap on the title folds it down to the title and the goal; another opens it again.
   ===================================================================== */

export type LogState = 'wait' | 'go' | 'work' | 'done' | 'note' | 'warn' | 'goal';

export interface LogEntry {
  /** a small mark before its text (a crop, 🤖...) */
  icon: string;
  /** its line: who and what */
  title: string;
  /** its status line under the bar ("Heading out", "62%", "Complete · ready in 45 s") */
  text: string;
  state: LogState;
  /** 0..1 its bar (null: no bar -- a plain message) */
  bar: number | null;
}

/** The story's current goal, pinned first (null: none open). */
export interface LogGoal { title: string; count: number; goal: number; hint: string; done: boolean }

/** GAME TUNING: how many of the latest things show under the goal, and how many are kept */
export const LOG_SHOWN = 3, LOG_KEPT = 20;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', parent?: HTMLElement, text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  parent?.appendChild(e);
  return e;
};

const FOLD_KEY = 'totl-tasks-folded';

export class ActivityLog {
  readonly root: HTMLDivElement;
  private readonly head: HTMLButtonElement;
  private readonly list: HTMLDivElement;
  /** newest last; an entry with an id is updated in place (and moves to the newest when it moves on) */
  private entries: (LogEntry & { id: string; at: number })[] = [];
  private goalNow: LogGoal | null = null;
  private folded = false;
  private drawn = '';
  private seq = 0;
  /** v0.3.131 the goal pinned first (not in the Side Rail's Tasks drawer: the drawer shows it itself) */
  showGoal = true;
  /** v0.3.131 how many of the latest show (more in the Tasks drawer) */
  shownCount = LOG_SHOWN;

  constructor(private readonly ui: HTMLElement) {
    this.root = el('div', 'al-log');
    this.root.setAttribute('aria-live', 'polite');
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.head = el('button', 'al-head', this.root);
    this.head.type = 'button';
    this.head.addEventListener('click', (e) => {
      e.stopPropagation();
      this.folded = !this.folded;
      try { localStorage.setItem(FOLD_KEY, this.folded ? '1' : '0'); } catch { /* (no storage) */ }
      this.drawn = '';
      this.draw(Date.now());
    });
    this.list = el('div', 'al-list', this.root);
    try { this.folded = localStorage.getItem(FOLD_KEY) === '1'; } catch { /* (no storage) */ }
    // (the separate objective chip gives way to this panel: story.css)
    ui.classList.add('has-tasks');
    ui.appendChild(this.root);
    this.root.hidden = true;
  }

  /** The story's current goal (or null). */
  goal(g: LogGoal | null): void { this.goalNow = g; }

  /** An entry, new or (same id) moved on; it becomes the newest when its words change. */
  set(id: string, e: LogEntry): void {
    const now = Date.now(), had = this.entries.find((x) => x.id === id);
    if (had) {
      const moved = had.state !== e.state || had.title !== e.title || (had.state !== 'work' && had.text !== e.text);
      Object.assign(had, e);
      if (moved) { had.at = now; this.entries = [...this.entries.filter((x) => x !== had), had]; }
    } else {
      this.entries.push({ ...e, id, at: now });
      if (this.entries.length > LOG_KEPT) this.entries.splice(0, this.entries.length - LOG_KEPT);
    }
  }

  /** A short message (a career notice): its own row. */
  note(text: string, state: LogState = 'note'): void {
    // (a leading emoji or tick is its mark)
    const m = /^(\p{Extended_Pictographic}️?|✓)\s*(.*)$/u.exec(text);
    const tick = m?.[1] === '✓';
    this.set(`note-${++this.seq}`, { icon: tick ? '' : m ? m[1] : state === 'warn' ? '⚠️' : '', title: m ? m[2] : text, text: tick ? 'Goal complete' : state === 'warn' ? 'Not done' : '', state: tick ? 'done' : state, bar: tick ? 1 : null });
  }

  /** An entry gone. */
  remove(id: string): void { this.entries = this.entries.filter((x) => x.id !== id); }

  /** Drawn as it is now (rows rebuilt only when something changed; the bars every call). */
  draw(_now: number): void {
    const shown = this.folded && this.showGoal ? [] : this.entries.slice(-this.shownCount).reverse();
    const g = this.showGoal ? this.goalNow : null;
    const key = `${this.folded}|${g ? `${g.title}${g.count}${g.goal}${g.done}` : ''}|${shown.map((x) => `${x.id}${x.state}${x.title}${x.text}`).join('/')}`;
    this.root.hidden = !g && !this.entries.length;
    if (!this.root.isConnected) return;
    if (key !== this.drawn) {
      this.drawn = key;
      this.root.classList.toggle('is-folded', this.folded);
      this.head.replaceChildren();
      el('span', 'al-title', this.head, 'Tasks');
      el('span', 'al-fold', this.head, this.folded ? '▸' : '▾');
      this.list.replaceChildren();
      if (g) this.row({ icon: '◆', title: g.title, text: g.done ? 'Complete' : `${g.count}/${g.goal}${g.hint ? ` · ${g.hint}` : ''}`, state: g.done ? 'done' : 'goal', bar: g.goal > 0 ? g.count / g.goal : 0 }, true);
      for (const x of shown) this.row(x, false);
    }
    // (the farm jobs' bars and percents every call)
    const rows = this.list.querySelectorAll<HTMLElement>('.al-row[data-id]');
    for (const r of rows) {
      const x = this.entries.find((e) => e.id === r.dataset.id);
      if (!x || x.bar === null) continue;
      const fill = r.querySelector<HTMLElement>('.al-bar > i'), pct = r.querySelector<HTMLElement>('.al-status');
      if (fill) fill.style.width = `${Math.round(x.bar * 100)}%`;
      if (pct && x.state === 'work') pct.textContent = x.text;
    }
  }

  private row(x: LogEntry & { id?: string }, goal: boolean): void {
    const r = el('div', `al-row${goal ? ' is-goal' : ''}`, this.list);
    r.dataset.state = x.state;
    if (x.id) r.dataset.id = x.id;
    const line = el('div', 'al-line', r);
    if (x.icon) el('span', 'al-mark', line, x.icon);
    el('span', 'al-text', line, x.title);
    if (x.bar !== null) el('div', 'al-bar', r).appendChild(el('i', ''));
    if (x.text) el('div', 'al-status', r, x.text);
    const fill = r.querySelector<HTMLElement>('.al-bar > i');
    if (fill) fill.style.width = `${Math.round((x.bar ?? 0) * 100)}%`;
  }

  dispose(): void { this.root.remove(); this.ui.classList.remove('has-tasks'); }
}
