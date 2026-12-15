/* v0.3.101 CAREER COMPETITION RULES. In the career, competitions are entered from the farm when an event is on (not
   from the main menu). The standard career competition is 2v2, five minutes. Developer → Test Battle keeps its own
   options (1v1 / 2v2, 3 to 10 minutes, test looks...) and does not read these.
   Not reachable from the UI yet: the farm (Phase 2) calls careerMatchOptions() when it offers an event. */
import type { MatchOptions } from '../sim/match';
import { castFor, type CharacterId } from '../characters/profiles';

export const CAREER_COMPETITION = { mode: '2v2', minutes: 5 } as const;

/** The match settings for a standard career competition: 2v2, 5 minutes; the Sterlings (the one picked controlled
 *  first) against the Grays; one Ground Commander and one Tower Operator a side (your teammate up the tower). */
export function careerMatchOptions(pick: CharacterId = 'sterling-aurora', extra: Partial<MatchOptions> = {}, side: 'orange' | 'lettuce' = 'orange'): MatchOptions {
  const format = CAREER_COMPETITION.mode;
  return {
    duration: CAREER_COMPETITION.minutes * 60,
    difficulty: 'Normal',
    mode: 'auto',
    format,
    cast: castFor(format, pick, side),
    side,
    roles: { 'orange-2': 'tower', 'lettuce-2': 'tower' },
    testLooks: false,
    label: `CAREER / ${format}`,
    ...extra
  };
}
