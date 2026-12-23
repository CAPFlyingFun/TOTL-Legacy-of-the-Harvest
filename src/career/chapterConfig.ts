/* =====================================================================
   career/chapterConfig.ts — THE CHAPTERS' NUMBERS, ALL IN ONE PLACE (v0.3.133, Trello 03.13 "Chapter gates + Chapter 2").

   The farm, the arena and the story progress together: each chapter has one farm goal, one arena goal and one story;
   finishing all three opens the next chapter, which raises the limits below. Nothing else may hard-code a chapter's
   limit, its League prize, League Points or the field's price: read CHAPTERS / LEAGUE_POINTS / FIRST_FIELD.
   (STARTING VALUES, to tune by playing: Joshua approves the final numbers.)

   • LIMITS only stop BUYING more: whatever a career already owns above one it keeps, nothing refunded, reset or charged
     again. They are checked in the purchase functions themselves (economy.ts buyPlanter / buyBot / developField,
     progression.ts, equipment/equipmentShop.ts), as well as shown on the buttons.
   • The Exchange, every price and the prize formula (economyConfig.ts careerPrize) are unchanged: only the event's base
     prize follows the chapter. PRIZE RULE: one win pays about two hours of that chapter's farm income.
   • Test Battle has no chapters and no limits (chapterGate.ts limitsNow: null outside a career).
   • Chapter 3 is here so the config has room for it: `built: false` keeps a career that finished Chapter 2 in Chapter 2's
     limits until its story and its field are made; then it opens by itself.
   ===================================================================== */
import { ECONOMY } from './economyConfig';

/** The most a career may BUY UP TO in a chapter. */
export interface ChapterLimits {
  readonly planters: number;
  readonly bots: number;
  /** Global Paint ATK and Global Tile HP levels */
  readonly paintAtk: number;
  readonly tileHp: number;
  readonly unitSlots: number;
  /** a marker type's shared upgrade level */
  readonly marker: number;
}
export type LimitId = keyof ChapterLimits;

export interface ChapterDef {
  readonly number: number;
  readonly title: string;
  /** can it be played yet? */
  readonly built: boolean;
  readonly limits: ChapterLimits;
  /** the standard League event's base prize, in dollars */
  readonly prize: number;
}

export const CHAPTERS: readonly ChapterDef[] = [
  { number: 1, title: 'A New Beginning', built: true, prize: ECONOMY.competition.prize,
    limits: { planters: 3, bots: 1, paintAtk: 3, tileHp: 3, unitSlots: 3, marker: 2 } },
  { number: 2, title: 'Growing Roots', built: true, prize: 7500,
    limits: { planters: 10, bots: 2, paintAtk: 5, tileHp: 5, unitSlots: 4, marker: 3 } },
  { number: 3, title: 'Chapter 3', built: false, prize: 12000,
    limits: { planters: 20, bots: 4, paintAtk: 7, tileHp: 7, unitSlots: 5, marker: 4 } },
];

/** LEAGUE POINTS a completed match earns (an early exit: none). */
export const LEAGUE_POINTS = { win: 3, draw: 2, loss: 1 } as const;

/** CHAPTER 2's GOALS (its story: story/chapter2.ts). */
export const CHAPTER2_GOALS = {
  planters: 10,
  bots: 2,
  /** League Points earned since the chapter opened */
  leaguePoints: 10,
} as const;

/**
 * THE FIRST FIELD: the farm section developed in Chapter 2 (Orange's map's column and row, 0-based: E4, the field block
 * just north of the house; F7 on Lettuce's map) and what it costs. The working field itself is Chapter 3's.
 */
export const FIRST_FIELD = { column: 4, row: 3, price: 50000, chapter: 2 } as const;

/** The last chapter that can be played. */
export const LAST_CHAPTER = Math.max(...CHAPTERS.filter((c) => c.built).map((c) => c.number));

/** A chapter by its number (clamped to the playable ones). */
export function chapterDef(n: number): ChapterDef {
  const k = Math.max(1, Math.min(LAST_CHAPTER, Math.floor(Number(n) || 1)));
  return CHAPTERS.find((c) => c.number === k)!;
}
export const chapterLimits = (n: number): ChapterLimits => chapterDef(n).limits;

/**
 * Why buying up to `to` (so many planters, that level...) must wait, in the player's words: "Opens in Chapter 2"; past
 * every chapter in the table "Opens in a later chapter". Null: this chapter allows it.
 */
export function opensIn(chapter: number, id: LimitId, to: number): string | null {
  if (to <= chapterLimits(chapter)[id]) return null;
  const c = CHAPTERS.find((d) => d.number > chapterDef(chapter).number && to <= d.limits[id]);
  return c ? `Opens in Chapter ${c.number}` : 'Opens in a later chapter';
}
