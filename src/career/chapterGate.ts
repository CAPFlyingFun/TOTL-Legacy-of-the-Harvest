/* =====================================================================
   career/chapterGate.ts — WHICH CHAPTER'S LIMITS ARE IN FORCE NOW (v0.3.133, Trello 03.13).

   The career's chapter is kept in its economy save (economy.ts EconomyState.chapter), so the functions that take an
   EconomyState read it there. The battle upgrades (progression.ts) know nothing of the economy: the Homestead's career
   link tells this module the chapter when a career opens and when a chapter does, and `limitsNow` answers for the career
   whose saves are in use (league/careerScope.ts). Outside a career (Test Battle, the menus): no limits at all.
   ===================================================================== */
import { careerScope } from './league/careerScope';
import { opensIn, type LimitId } from './chapterConfig';

/** The gates' switch (on in the game; tests of older rules switch it off to buy freely). */
export const CHAPTER_GATES = { on: true };

let now: { slot: number; career: string; chapter: number } | null = null;

/** The chapter a career is in (told when it opens and when its next chapter does). */
export function setChapterNow(slot: number, career: string, chapter: number): void { now = { slot, career, chapter }; }

/** The chapter of the career whose saves are in use (one never told: Chapter 1, the strictest), or null outside a career. */
export function chapterNow(): number | null {
  const s = careerScope();
  if (!s) return null;
  return now && now.slot === s.slot && now.career === s.career ? now.chapter : 1;
}

/** Why a career in `chapter` must wait to buy up to `to` (null: it may). */
export const gateFor = (chapter: number, id: LimitId, to: number): string | null => (CHAPTER_GATES.on ? opensIn(chapter, id, to) : null);

/** The same for the career in use now (null outside a career: Test Battle has no limits). */
export function gateNow(id: LimitId, to: number): string | null {
  const c = chapterNow();
  return c === null ? null : gateFor(c, id, to);
}
