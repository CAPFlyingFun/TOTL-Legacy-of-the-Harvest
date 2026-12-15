/* =====================================================================
   homestead/career/activityLog.ts — THE CAREER'S ACTIVITY LOG (v0.3.122).

   Joshua, 2026-12-15: "if the bed is already planted, why is that message still up? Maybe create like the money log,
   but a task, notification log that shows the last 3 things and it would combine your two separate task
   notifications". ONE place, upper left under the objective, for what the career tells you:
     • a FARM JOB is one entry that moves on in place -- waiting for someone free → heading out → planting (its bar) →
       ✓ planted, ready in 45 s (farmBeds.ts, by the job's id);
     • every other career message (a goal done, a bot bought, "not enough cash") is a short entry
       (CareerContext `notice`, which comes here instead of the pop-up line in the middle).
   The last LOG_SHOWN entries are shown; it is open while something is under way or for LOG_OPEN_MS after the last
   change, then folds into a small 🔔 chip (the latest line) -- tap it to see the last ones again.
   ===================================================================== */

export type LogState = 'wait' | 'go' | 'work' | 'done' | 'note' | 'warn';

export interface LogEntry {
  /** the icon at its left (a crop, ✓, 🤖...) */
  icon: string;
  /** its first line: who (and where), or what */
  title: string;
  /** its second line */
  text: string;
  state: LogState;
  /** 0..1 while working (its bar), else null */
  bar: number | null;
}

/** GAME TUNING: how many entries show, how long it stays open after the last change, how many are kept */
export const LOG_SHOWN = 3, LOG_OPEN_MS = 7000, LOG_KEPT = 20;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', parent?: HTMLElement, text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  parent?.appendChild(e);
  return e;
};

export class ActivityLog {
  readonly root: HTMLDivElement;
  private readonly list: HTMLDivElement;
  private readonly chip: HTMLButtonElement;
  /** newest last; an entry with an id is updated in place (and moves to the newest) */
  private entries: (LogEntry & { id: string; at: number })[] = [];
  private changedAt = 0;
  /** opened by a tap on the chip: open until this time */
  private openUntil = 0;
  private drawn = '';
  private seq = 0;

  constructor(ui: HTMLElement) {
    this.root = el('div', 'al-log');
    this.root.setAttribute('aria-live', 'polite');
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.chip = el('button', 'al-chip', this.root);
    this.chip.type = 'button';
    this.chip.addEventListener('click', (e) => { e.stopPropagation(); this.openUntil = this.openUntil > Date.now() ? 0 : Date.now() + LOG_OPEN_MS; this.draw(Date.now()); });
    this.list = el('div', 'al-list', this.root);
    ui.appendChild(this.root);
    this.root.hidden = true;
  }

  /** An entry, new or (same id) moved on; it becomes the newest when its words change. */
  set(id: string, e: LogEntry): void {
    const now = Date.now(), had = this.entries.find((x) => x.id === id);
    if (had) {
      const moved = had.state !== e.state || had.text !== e.text || had.title !== e.title;
      Object.assign(had, e);
      if (moved) { had.at = now; this.changedAt = now; this.entries = [...this.entries.filter((x) => x !== had), had]; }
    } else {
      this.entries.push({ ...e, id, at: now });
      this.changedAt = now;
      if (this.entries.length > LOG_KEPT) this.entries.splice(0, this.entries.length - LOG_KEPT);
    }
  }

  /** A short message (a career notice): its own entry. */
  note(text: string, state: LogState = 'note'): void {
    // (a leading emoji or tick is its icon)
    const m = /^(\p{Extended_Pictographic}️?|✓)\s*(.*)$/u.exec(text);
    this.set(`note-${++this.seq}`, { icon: m ? m[1] : state === 'warn' ? '⚠️' : '🔔', title: m ? m[2] : text, text: m?.[1] === '✓' ? 'Goal complete' : '', state, bar: null });
  }

  /** An entry gone (a job dropped without a trace). */
  remove(id: string): void { this.entries = this.entries.filter((x) => x.id !== id); this.changedAt = Date.now(); }

  /** Drawn as it is now (rows rebuilt only when something changed; the bars every call). */
  draw(now: number): void {
    const busy = this.entries.some((x) => x.state === 'wait' || x.state === 'go' || x.state === 'work');
    const open = busy || now - this.changedAt < LOG_OPEN_MS || now < this.openUntil;
    const shown = this.entries.slice(-LOG_SHOWN).reverse();
    const last = this.entries[this.entries.length - 1];
    const key = `${open}|${shown.map((x) => `${x.id}${x.state}${x.title}${x.text}`).join('/')}`;
    this.root.hidden = !this.entries.length;
    if (key !== this.drawn) {
      this.drawn = key;
      this.root.classList.toggle('is-open', open);
      this.chip.replaceChildren();
      el('span', 'al-chip-bell', this.chip, '🔔');
      el('span', 'al-chip-text', this.chip, last ? `${last.title}${last.text ? ` · ${last.text}` : ''}` : '');
      this.list.replaceChildren();
      for (const x of shown) {
        const r = el('div', 'al-row', this.list);
        r.dataset.state = x.state;
        el('span', 'al-icon', r, x.icon);
        const t = el('div', 'al-text', r);
        el('b', '', t, x.title);
        if (x.text) el('span', '', t, x.text);
        if (x.state === 'work') el('i', 'al-bar', t).appendChild(el('i', ''));
      }
    }
    const bars = this.list.querySelectorAll<HTMLElement>('.al-bar > i');
    let k = 0;
    for (const x of shown) if (x.state === 'work' && bars[k]) bars[k++].style.width = `${Math.round((x.bar ?? 0) * 100)}%`;
  }

  dispose(): void { this.root.remove(); }
}
