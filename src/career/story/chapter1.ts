/* =====================================================================
   career/story/chapter1.ts — CHAPTER 1 "A NEW BEGINNING" (v0.3.119; Trello C1.3, Joshua's decisions in 00.04).

   Nathan and Aurora Sterling (married) arrive at their new homestead: a whole property of their own, a fresh start.
   A.R.C.H. ("Agricultural Research and Competitive Harvesting") runs The Harvest League. Warm, light, grounded; short
   lines for a phone screen; no pregnancy or family events.

   THE TUTORIAL, manual farming first:
     plant a bed ('planted') → it grows fast the first time → harvest it ('harvested') → sell at the Farm Office market
     ('sold') → plant all three beds (lettuce quick, tomatoes slower and bigger) → buy the first Farming Bot
     ('bot-bought') → look at the strategy grid ('grid-opened') → The Harvest League ('competition-entered': left open;
     the League's agent raises it).
   Every number in the words is read from ECONOMY (economyConfig.ts), so balancing never leaves the story wrong.

   Speakers: a character's id (characters/profiles.ts), 'arch' (A.R.C.H.'s messages) or 'narrator'.
   Each line may carry a `voice` id later (recordings); none yet.
   ===================================================================== */
import { ECONOMY, botPrice, cropDef } from '../economyConfig';
import type { EconomyState } from '../economy';
import type { Chapter } from './storyTypes';

const NATHAN = 'sterling-nathan', AURORA = 'sterling-aurora', ARCH = 'arch', NARRATOR = 'narrator';

const money = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
const lettuce = cropDef('lettuce'), tomatoes = cropDef('tomatoes');
const minutes = (s: number): string => (s % 3600 === 0 ? `${s / 3600 === 1 ? 'an' : s / 3600} hour${s / 3600 === 1 ? '' : 's'}` : `${Math.round(s / 60)} minutes`);
const bedValue = (c: typeof lettuce): string => money(c.yield * c.price);
const firstBot = money(botPrice(1) ?? 600);
const startPct = `${Math.round(ECONOMY.bots.efficiency.start * 100)}%`;

export const CHAPTER1: Chapter = {
  id: 'ch1-new-beginning',
  title: 'A New Beginning',
  opening: 'opening',
  dialogues: {
    opening: {
      id: 'opening',
      lines: [
        { speaker: NARRATOR, text: 'Spring. A long gravel drive, and at the end of it: home.' },
        { speaker: AURORA, text: 'Nathan... it\'s really ours. All of it.', mood: 'happy' },
        { speaker: NATHAN, text: 'Every acre. No landlord, no lease. Just us.', mood: 'happy' },
        { speaker: AURORA, text: 'A fresh start.' },
        { speaker: NATHAN, text: 'A fresh start. And a lot of work.' },
        { speaker: AURORA, text: 'Good. I like work I can see.' },
        { speaker: ARCH, text: 'Welcome, Sterlings. A.R.C.H. has registered your homestead.' },
        { speaker: ARCH, text: 'Agricultural Research and Competitive Harvesting. We run The Harvest League.' },
        { speaker: NATHAN, text: 'No pressure, then.', mood: 'thinking' },
        { speaker: AURORA, text: 'Let\'s start small. Three raised beds, right by the house.' },
        { speaker: AURORA, text: 'Where do you want to begin?' },
      ],
      choices: [
        { text: 'Let\'s get planting!', next: 'opening-plant', sets: ['ch1-eager'] },
        { text: 'Tell me about the beds first.', next: 'opening-beds', sets: ['ch1-curious'] },
      ],
    },
    'opening-plant': {
      id: 'opening-plant',
      lines: [
        { speaker: NATHAN, text: 'That\'s the spirit.', mood: 'happy' },
        { speaker: AURORA, text: 'Pick a bed and plant something. I\'ll find the watering can.' },
      ],
    },
    'opening-beds': {
      id: 'opening-beds',
      lines: [
        { speaker: NATHAN, text: 'Each bed grows one crop at a time: lettuce, carrots or tomatoes.' },
        { speaker: NATHAN, text: 'Seeds cost a little up front. The harvest pays it back.' },
        { speaker: AURORA, text: 'Then let\'s plant one and see. Pick a bed.' },
      ],
    },
    planted: {
      id: 'planted',
      lines: [
        { speaker: NATHAN, text: 'Seeds in. Now we wait.' },
        { speaker: AURORA, text: `Not for long. This soil is rich: the first ones should be up in about ${ECONOMY.tutorial.firstGrowSeconds} seconds.` },
      ],
    },
    harvested: {
      id: 'harvested',
      lines: [
        { speaker: AURORA, text: 'Look at that! Our very first harvest.', mood: 'happy' },
        { speaker: NATHAN, text: 'Let\'s take it to the Farm Office. The market there buys what we grow.' },
      ],
    },
    sold: {
      id: 'sold',
      lines: [
        { speaker: NATHAN, text: 'Our first sale. Small, but it\'s ours.', mood: 'happy' },
        { speaker: AURORA, text: 'Now let\'s fill all three beds.' },
        { speaker: AURORA, text: `Lettuce is quick: ${minutes(lettuce.growSeconds)}, about ${bedValue(lettuce)} a bed.` },
        { speaker: NATHAN, text: `Tomatoes take ${minutes(tomatoes.growSeconds)}, but a bed sells for about ${bedValue(tomatoes)}.` },
        { speaker: AURORA, text: 'Quick and steady, or slow and bigger. Mix them if you like.' },
      ],
    },
    'planted-all': {
      id: 'planted-all',
      lines: [
        { speaker: NATHAN, text: 'Three beds growing. Now that looks like a farm.', mood: 'happy' },
        { speaker: AURORA, text: 'We can\'t stand over them all day, though.' },
        { speaker: NATHAN, text: `That's what a Farming Bot is for. The Farm Office sells them: ${firstBot}.` },
      ],
    },
    'bot-bought': {
      id: 'bot-bought',
      lines: [
        { speaker: AURORA, text: 'Our first bot! Hello there, little helper.', mood: 'happy' },
        { speaker: NATHAN, text: 'It plants, harvests and sells. It keeps working even while we\'re away.' },
        { speaker: AURORA, text: `It starts at ${startPct} efficiency. It gets better with experience.` },
        { speaker: NATHAN, text: 'Like us, then.', mood: 'happy' },
        { speaker: NATHAN, text: 'Come on. Let\'s look at the rest of the land on the strategy grid.' },
      ],
    },
    'grid-opened': {
      id: 'grid-opened',
      lines: [
        { speaker: AURORA, text: 'There it is. The whole property.' },
        { speaker: NATHAN, text: 'Fields, room for orchards... it\'s all ours to explore.' },
        { speaker: AURORA, text: 'We\'ll develop the rest later. One step at a time.' },
        { speaker: ARCH, text: 'Sterlings: The Harvest League is open to new farms.' },
        { speaker: ARCH, text: 'Your first competition awaits.' },
        { speaker: AURORA, text: 'Shall we show them what we\'ve got?', mood: 'happy' },
      ],
    },
  },
  objectives: [
    {
      id: 'plant-first', title: 'Plant your first bed',
      hint: 'Walk to a raised bed and plant lettuce, carrots or tomatoes.',
      goal: { trigger: 'planted' }, then: 'planted',
    },
    {
      id: 'harvest-first', title: 'Harvest your first crop',
      hint: `The first planting grows in ${ECONOMY.tutorial.firstGrowSeconds} seconds. Harvest it when it's ready.`,
      goal: { trigger: 'harvested' }, after: ['plant-first'], then: 'harvested',
    },
    {
      id: 'sell-first', title: 'Sell your harvest',
      hint: 'Take it to the market at the Farm Office.',
      goal: { trigger: 'sold' }, after: ['harvest-first'], then: 'sold',
    },
    {
      id: 'plant-all', title: 'Plant all three beds',
      hint: 'Quick lettuce, or slower and bigger tomatoes: your choice.',
      goal: { trigger: 'planted', count: ECONOMY.beds.length }, after: ['sell-first'], then: 'planted-all',
    },
    {
      id: 'bot-first', title: 'Buy your first Farming Bot',
      hint: `${firstBot} at the Farm Office. It works while you're away.`,
      goal: { trigger: 'bot-bought' }, after: ['plant-all'], then: 'bot-bought',
    },
    {
      id: 'grid', title: 'Check the strategy grid',
      hint: 'Tap 🗺️ to see your whole property.',
      goal: { trigger: 'grid-opened' }, after: ['bot-first'], then: 'grid-opened',
    },
    {
      id: 'league', title: 'Enter The Harvest League',
      hint: 'Your first competition awaits.',
      goal: { trigger: 'competition-entered' }, after: ['grid'],
    },
  ],
};

/**
 * WHAT THE FARM ALREADY SHOWS (for an objective opened after the thing was done: three beds already planted when
 * "Plant all three beds" opens, a bot already bought). The career module raises each open objective's count to at
 * least this (StoryRunner.atLeast), only while the career is played; triggers still count as usual.
 */
export function chapter1Already(e: EconomyState): Record<string, number> {
  const planted = e.beds.filter((b) => b.crop !== null).length;
  return {
    'plant-first': planted > 0 || e.totals.harvested > 0 ? 1 : 0,
    'harvest-first': e.totals.harvested > 0 ? 1 : 0,
    'sell-first': e.ledger.some((l) => l.reason === 'sale') ? 1 : 0,
    'plant-all': planted,
    'bot-first': e.bots.length,
  };
}
