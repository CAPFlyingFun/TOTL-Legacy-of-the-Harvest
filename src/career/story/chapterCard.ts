/* =====================================================================
   career/story/chapterCard.ts — THE "CHAPTER COMPLETE" CARD (v0.3.133, Trello 03.13).

   Shown once when a chapter's three goals are done: its name, what just opened, and one button on to the next chapter
   (or, when the next is not made yet, back to the farm). A veil under it takes every touch, as the dialogue's does.
   ===================================================================== */
import type { Chapter } from './storyTypes';
import { whatOpens } from './chapters';
import './story.css';

export class ChapterCard {
  private readonly veil: HTMLDivElement;

  /** @param next the chapter that opens (null: not made yet) @param done called once, when its button is tapped */
  constructor(host: HTMLElement, finished: Chapter, next: Chapter | null, done: () => void) {
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text = ''): HTMLElementTagNameMap[K] => {
      const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; parent.appendChild(e); return e;
    };
    const veil = (this.veil = document.createElement('div'));
    veil.className = 'st-veil st-chapter-veil';
    const card = el('div', 'st-chapter', veil);
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', `Chapter ${finished.number} complete`);
    el('div', 'st-chapter-kicker', card, `Chapter ${finished.number} complete`);
    el('h2', 'st-chapter-title', card, finished.title);
    const goals = el('div', 'st-chapter-goals', card);
    for (const g of finished.goals) el('span', '', goals, `${g.icon} ✓`).title = g.title;
    const opens = next ? whatOpens(finished.number) : [];
    if (opens.length) {
      el('div', 'st-chapter-sub', card, 'Now open');
      const list = el('div', 'st-chapter-list', card);
      for (const o of opens) {
        const row = el('div', 'st-chapter-row', list);
        el('span', 'st-chapter-icon', row, o.icon);
        el('span', 'st-chapter-what', row, o.text);
        el('b', '', row, o.value);
      }
    } else el('p', 'st-chapter-note', card, `Chapter ${finished.number + 1} is still being written. Your farm and the League stay open until then.`);
    const b = el('button', 'st-chapter-go', card, next ? `Begin Chapter ${next.number} · ${next.title}` : 'Back to the farm');
    b.type = 'button';
    for (const t of ['pointerdown', 'pointerup', 'pointermove', 'click', 'wheel', 'touchstart'] as const) veil.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    b.addEventListener('click', (e) => { e.stopPropagation(); this.dispose(); done(); }, { once: true });
    host.appendChild(veil);
  }

  dispose(): void { this.veil.remove(); }
}
