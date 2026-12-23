/* =====================================================================
   career/story/chapter2.ts — CHAPTER 2 "GROWING ROOTS" (v0.3.133, Trello 03.13).

   *** THE LINES ARE A DRAFT until Joshua approves them. ***

   The farm, the arena and the story together (their numbers: chapterConfig.ts CHAPTER2_GOALS, FIRST_FIELD, CHAPTERS):
     FARM   own 10 planters and 2 Farming Bots, then pay for the first field's development on the strategy grid;
     ARENA  earn 10 League Points (3 a win, 2 a draw, 1 a loss: losing every match still gets there);
     STORY  an opening, a short scene after each goal and a closing that leads into Chapter 3.
   The farm's and the arena's objectives are open side by side, in any order. Nathan, Aurora, A.R.C.H., and Jerry and Sue
   Gray as friendly rivals. No pregnancy or family events. Every number in the words is read from the config.
   ===================================================================== */
import { CHAPTER2_GOALS as G, CHAPTERS, FIRST_FIELD, LEAGUE_POINTS as P } from '../chapterConfig';
import { chapterPoints, type EconomyState } from '../economy';
import type { Chapter, DialogueLine } from './storyTypes';

const NATHAN = 'sterling-nathan', AURORA = 'sterling-aurora', JERRY = 'gray-jerry', SUE = 'gray-sue', ARCH = 'arch', NARRATOR = 'narrator';
const money = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
const price = money(FIRST_FIELD.price), prize = money(CHAPTERS[1].prize);
const pointsLine: DialogueLine = { speaker: ARCH, text: `Earn ${G.leaguePoints} League Points: ${P.win} for a win, ${P.draw} for a draw, ${P.loss} for a loss.` };

export const CHAPTER2: Chapter = {
  id: 'ch2-growing-roots',
  number: 2,
  title: CHAPTERS[1].title,
  opening: 'ch2-opening',
  closing: 'ch2-closing',
  goals: [
    { id: 'farm', icon: '🌱', title: 'Develop your first field', objectives: ['ch2-planters', 'ch2-bots', 'ch2-field'], listed: true },
    { id: 'arena', icon: '🏆', title: `Earn ${G.leaguePoints} League Points`, objectives: ['ch2-points'] },
    { id: 'story', icon: '📖', title: 'Put down roots', scenes: ['ch2-opening', 'ch2-field-paid', 'ch2-points-won', 'ch2-closing'] },
  ],
  dialogues: {
    'ch2-opening': {
      id: 'ch2-opening',
      lines: [
        { speaker: NARRATOR, text: 'Morning at the homestead. The planters are green, and the bot is already humming.' },
        { speaker: AURORA, text: 'Look at it, Nathan. We actually did this.', mood: 'happy' },
        { speaker: NATHAN, text: 'A few planters and one very hardworking bot.' },
        { speaker: JERRY, text: 'Morning, neighbors! Thought we\'d come see the farm behind the team.' },
        { speaker: SUE, text: 'Jerry means he wants a closer look at your planters.' },
        { speaker: JERRY, text: 'I was admiring them. Quietly.' },
        { speaker: ARCH, text: 'Sterlings: your homestead qualifies for its first field.' },
        { speaker: ARCH, text: `Own ${G.planters} planters and ${G.bots} Farming Bots, then fund the development: ${price}.` },
        { speaker: NATHAN, text: 'That\'s a lot of lettuce.', mood: 'thinking' },
        { speaker: AURORA, text: 'Then we\'d better plant a lot of lettuce.', mood: 'happy' },
        { speaker: ARCH, text: `Your League standing has grown too. The standard prize is now ${prize}.` },
        { speaker: SUE, text: 'So, what comes first? The farm or the arena?' },
      ],
      choices: [
        { text: 'See you in the arena!', next: 'ch2-open-arena', sets: ['ch2-arena-first'] },
        { text: 'The field comes first.', next: 'ch2-open-farm', sets: ['ch2-field-first'] },
      ],
    },
    'ch2-open-arena': {
      id: 'ch2-open-arena',
      lines: [
        { speaker: JERRY, text: 'Ha! I like them.' },
        pointsLine,
        { speaker: AURORA, text: 'So every match we finish counts.', mood: 'happy' },
      ],
    },
    'ch2-open-farm': {
      id: 'ch2-open-farm',
      lines: [
        { speaker: SUE, text: 'Smart. Roots first, then trophies.' },
        { speaker: NATHAN, text: 'And a League match when we need to stretch our legs.' },
        pointsLine,
      ],
    },
    'ch2-field-paid': {
      id: 'ch2-field-paid',
      lines: [
        { speaker: NARRATOR, text: 'Survey stakes go up along the edge of the field.' },
        { speaker: NATHAN, text: 'There it is. Our first real field.', mood: 'happy' },
        { speaker: AURORA, text: 'It\'s stakes and string, Nathan.' },
        { speaker: NATHAN, text: 'It\'s the best string I\'ve ever seen.', mood: 'happy' },
        { speaker: ARCH, text: 'Payment received. Your first field is now in development.' },
        { speaker: SUE, text: 'We saw the flags from the road. Congratulations, you two!' },
        { speaker: JERRY, text: 'Need advice about soil? Sue has some. I have opinions.' },
      ],
    },
    'ch2-points-won': {
      id: 'ch2-points-won',
      lines: [
        { speaker: ARCH, text: `${G.leaguePoints} League Points recorded. Your farm is a League regular now.` },
        { speaker: JERRY, text: 'Win some, lose some. You kept showing up. That\'s what counts.' },
        { speaker: SUE, text: 'That\'s the most sincere thing he\'s said all year.' },
        { speaker: NATHAN, text: 'You two make us better.', mood: 'happy' },
        { speaker: AURORA, text: 'Same time next match?', mood: 'happy' },
        { speaker: JERRY, text: 'Wouldn\'t miss it.' },
      ],
    },
    'ch2-closing': {
      id: 'ch2-closing',
      lines: [
        { speaker: NARRATOR, text: 'Evening. Four chairs on the porch, and gold light over the survey stakes.' },
        { speaker: SUE, text: 'When we started, we had one planter and a bucket.' },
        { speaker: JERRY, text: 'I still have the bucket.' },
        { speaker: AURORA, text: 'We had a gravel drive and a lot of nerve.' },
        { speaker: NATHAN, text: 'And now there\'s a field out there with our name on it.', mood: 'happy' },
        { speaker: ARCH, text: 'Survey complete, Sterlings. The ground is good. Preparation comes next.' },
        { speaker: AURORA, text: 'What do we plant first?' },
        { speaker: NATHAN, text: 'That\'s a question for tomorrow.' },
      ],
    },
  },
  objectives: [
    {
      id: 'ch2-planters', title: `Own ${G.planters} planters`,
      hint: 'Tap 🌱 Farm, then BUILD. Any sizes count.',
      goal: { trigger: 'planter-bought', count: G.planters, state: true },
    },
    {
      id: 'ch2-bots', title: `Own ${G.bots} Farming Bots`,
      hint: 'Tap 🌱 Farm, then BOTS. Two bots share the work of every Auto Bot planter.',
      goal: { trigger: 'bot-bought', count: G.bots, state: true },
    },
    {
      id: 'ch2-field', title: `Fund your first field · ${price}`,
      hint: 'Show the field on the map, then pay for its development on its card.',
      goal: { trigger: 'field-developed', state: true }, after: ['ch2-planters', 'ch2-bots'], then: 'ch2-field-paid',
    },
    {
      id: 'ch2-points', title: `Earn ${G.leaguePoints} League Points`,
      hint: `Finish League matches: ${P.win} points for a win, ${P.draw} for a draw, ${P.loss} for a loss. Leaving early earns none.`,
      goal: { trigger: 'league-paid', count: G.leaguePoints, state: true }, then: 'ch2-points-won',
    },
  ],
};

/**
 * What the career already shows for Chapter 2 (as chapter1.ts chapter1Already). These counts come ONLY from here (the
 * career's own save), never from the triggers: a planter owned before the chapter counts, and a match's points are its
 * League Points, not one a match.
 */
export function chapter2Already(e: EconomyState): Record<string, number> {
  return {
    'ch2-planters': e.planters.length,
    'ch2-bots': e.bots.length,
    'ch2-field': e.field ? 1 : 0,
    'ch2-points': chapterPoints(e),
  };
}
