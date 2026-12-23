/* =====================================================================
   career/story/chapters.ts — THE STORY'S CHAPTERS, IN ORDER, AND WHAT ENDING ONE OPENS (v0.3.133, Trello 03.13).

   The story module (homestead/career/storyModule.ts) plays them one after another. A chapter is finished when its three
   goals are; the next then opens if it is built (chapterConfig.ts `built`) and has its story here. Adding Chapter 3: its
   file, a line in STORY_CHAPTERS, and `built: true`.
   ===================================================================== */
import { CHAPTERS, LAST_CHAPTER, chapterDef } from '../chapterConfig';
import type { EconomyState } from '../economy';
import { dollars } from '../league/leagueConfig';
import { CHAPTER1, chapter1Already } from './chapter1';
import { CHAPTER2, chapter2Already } from './chapter2';
import type { Chapter } from './storyTypes';

export const STORY_CHAPTERS: readonly { chapter: Chapter; already: (e: EconomyState) => Record<string, number> }[] = [
  { chapter: CHAPTER1, already: chapter1Already },
  { chapter: CHAPTER2, already: chapter2Already },
];

/** A chapter by its saved id (unknown or none: Chapter 1). */
export const storyChapter = (id: string | null): (typeof STORY_CHAPTERS)[number] => STORY_CHAPTERS.find((c) => c.chapter.id === id) ?? STORY_CHAPTERS[0];

/** The chapter after this one, or null (not made yet). */
export const chapterAfter = (c: Chapter): (typeof STORY_CHAPTERS)[number] | null =>
  (c.number < LAST_CHAPTER ? STORY_CHAPTERS.find((n) => n.chapter.number === c.number + 1) ?? null : null);

/** What finishing chapter `from` opens, line by line, as the "Chapter complete" card lists it (only what really rises). */
export function whatOpens(from: number): { icon: string; text: string; value: string }[] {
  const b = CHAPTERS.find((c) => c.number === from + 1);
  if (!b || from >= LAST_CHAPTER) return [];
  const a = chapterDef(from), out: { icon: string; text: string; value: string }[] = [];
  const up = (icon: string, text: string, was: number, now: number, show: (n: number) => string): void => { if (now > was) out.push({ icon, text, value: show(now) }); };
  up('🌱', 'Planters', a.limits.planters, b.limits.planters, (n) => `up to ${n}`);
  up('🤖', 'Farming Bots', a.limits.bots, b.limits.bots, (n) => `up to ${n}`);
  up('🏆', 'League prize', a.prize, b.prize, dollars);
  up('⬢', 'Paint ATK and Tile HP', a.limits.paintAtk, b.limits.paintAtk, (n) => `up to Lv ${n}`);
  up('🎟', 'Unit slots', a.limits.unitSlots, b.limits.unitSlots, (n) => `up to ${n}`);
  up('🎯', 'Marker upgrades', a.limits.marker, b.limits.marker, (n) => `up to Lv ${n}`);
  return out;
}
