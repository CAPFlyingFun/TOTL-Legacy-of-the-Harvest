/* =====================================================================
   career/league/leagueConfig.ts — THE HARVEST LEAGUE'S SETTINGS (v0.3.119, Chapter 1, Trello C1.5).

   Chapter 1 has ONE event, the standard competition: 2v2, five minutes (career/rules.ts CAREER_COMPETITION), its prize
   ECONOMY.competition.prize ($1,000) paid by economyConfig.ts careerPrize. No schedule and no cooldown yet: the event
   is simply there while `available` is true (Joshua designs how competitions progress later). Nothing here repeats a
   number kept elsewhere: the format, the minutes and the prize are read from their own homes.
   v0.3.133 (Trello 03.13): the event's base prize follows the career's chapter (chapterConfig.ts); its formula does not.
   ===================================================================== */
import { CAREER_COMPETITION } from '../rules';
import { ECONOMY } from '../economyConfig';
import { chapterDef } from '../chapterConfig';

export const LEAGUE = {
  /** the League's name on the HUD and the results */
  name: 'Harvest League',
  standard: {
    title: 'Standard Competition',
    /** whether the event can be entered now (Chapter 1: always) */
    available: true,
  },
} as const;

/** The standard event as the HUD shows it. */
export interface LeagueEvent {
  title: string;
  format: string;
  minutes: number;
  prize: number;
  loserBase: number;
  available: boolean;
}

/** (the career's chapter: its prize) */
export function standardEvent(chapter = 1): LeagueEvent {
  return {
    title: LEAGUE.standard.title,
    format: CAREER_COMPETITION.mode,
    minutes: CAREER_COMPETITION.minutes,
    prize: chapterDef(chapter).prize,
    loserBase: ECONOMY.competition.loserBase,
    available: LEAGUE.standard.available,
  };
}

/** "$1,240" (whole dollars; cents shown only when there are some). */
export function dollars(n: number): string {
  const cents = Math.round(n * 100) % 100 !== 0;
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 })}`;
}
