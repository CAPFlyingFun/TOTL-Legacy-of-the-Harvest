/* =====================================================================
   career/story/objectiveTracker.ts — THE OBJECTIVE CHIP (v0.3.119, Chapter 1 "A New Beginning"; Trello C1.3).

   A compact chip in the HUD: the current objective's title and its count ("Harvest your first crop 0/1"). A tap opens
   the list of the chapter's done (✓) and open objectives, each open one with its hint; another tap closes it.

   WHERE IT SITS (story.css `.st-obj`): upper left, under the character cards (they are top left, the rail of buttons
   top right, the money chip near the top). Its place is two CSS variables, `--st-obj-left` and `--st-obj-top` (set
   for portrait and for landscape in story.css), so moving it is one line.
   ===================================================================== */
import type { StoryRunner } from './storyRunner';
import './story.css';

export class ObjectiveTracker {
  private readonly root: HTMLDivElement;
  private readonly chip: HTMLButtonElement;
  private readonly title: HTMLSpanElement;
  private readonly count: HTMLSpanElement;
  private readonly listEl: HTMLDivElement;
  private last = '';
  private flashT = 0;

  constructor(host: HTMLElement, private readonly runner: StoryRunner) {
    this.root = document.createElement('div');
    this.root.className = 'st-obj';
    this.chip = document.createElement('button');
    this.chip.type = 'button';
    this.chip.className = 'st-obj-chip';
    this.chip.setAttribute('aria-label', 'Objectives');
    const mark = document.createElement('span');
    mark.className = 'st-obj-mark';
    mark.textContent = '◆';
    this.title = document.createElement('span');
    this.title.className = 'st-obj-title';
    this.count = document.createElement('span');
    this.count.className = 'st-obj-count';
    this.chip.append(mark, this.title, this.count);
    this.listEl = document.createElement('div');
    this.listEl.className = 'st-obj-list';
    this.listEl.hidden = true;
    this.root.append(this.chip, this.listEl);
    host.appendChild(this.root);
    // (its own touches only: the game behind gets none of them)
    this.root.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); this.toggle(); });
    this.update();
  }

  /** Open or close the list. */
  toggle(open: boolean = this.listEl.hidden): void {
    this.listEl.hidden = !open;
    this.root.classList.toggle('is-open', open);
    this.last = '';
    this.update();
  }

  /** A short glow: an objective was just completed. */
  flash(): void { this.flashT = 1.6; this.root.classList.add('is-flash'); }

  frame(dt: number): void {
    if (this.flashT > 0 && (this.flashT -= dt) <= 0) this.root.classList.remove('is-flash');
  }

  /** Redraw from the runner (written only when something changed). */
  update(): void {
    const cur = this.runner.current();
    const list = this.runner.list();
    const key = `${cur?.id}|${list.map((v) => `${v.objective.id}:${v.count}:${v.done}`).join(',')}|${this.listEl.hidden}`;
    if (key === this.last) return;
    this.last = key;
    // (nothing open: before the opening dialogue, or the chapter done)
    this.root.hidden = !cur && !list.length;
    if (cur) {
      const v = this.runner.view(cur);
      this.title.textContent = cur.title;
      this.count.textContent = `${v.count}/${v.goal}`;
      this.root.classList.remove('is-complete');
    } else {
      this.title.textContent = `${this.runner.chapter.title}: complete`;
      this.count.textContent = '✓';
      this.root.classList.add('is-complete');
    }
    if (this.listEl.hidden) return;
    this.listEl.replaceChildren();
    const head = document.createElement('div');
    head.className = 'st-obj-head';
    head.textContent = `Chapter ${this.runner.chapter.number} · ${this.runner.chapter.title}`;
    this.listEl.appendChild(head);
    for (const v of list) {
      const row = document.createElement('div');
      row.className = `st-obj-row${v.done ? ' is-done' : ''}${cur && v.objective.id === cur.id ? ' is-current' : ''}`;
      const top = document.createElement('div');
      top.className = 'st-obj-row-top';
      const tick = document.createElement('span');
      tick.className = 'st-obj-tick';
      tick.textContent = v.done ? '✓' : '◆';
      const t = document.createElement('span');
      t.className = 'st-obj-row-title';
      t.textContent = v.objective.title;
      const c = document.createElement('span');
      c.className = 'st-obj-count';
      c.textContent = `${v.count}/${v.goal}`;
      top.append(tick, t, c);
      row.appendChild(top);
      if (!v.done && v.objective.hint) {
        const h = document.createElement('div');
        h.className = 'st-obj-hint';
        h.textContent = v.objective.hint;
        row.appendChild(h);
      }
      this.listEl.appendChild(row);
    }
  }

  dispose(): void { this.root.remove(); }
}
