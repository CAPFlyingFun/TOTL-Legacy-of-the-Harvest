/* =====================================================================
   career/story/chapter1.ts — CHAPTER 1 "A NEW BEGINNING" (v0.3.119; Trello C1.3, Joshua's decisions in 00.04).

   Nathan and Aurora Sterling (married) arrive at their new homestead: a whole property of their own, a fresh start.
   A.R.C.H. ("Agricultural Research and Competitive Harvesting") runs The Harvest League. Warm, light, grounded; short
   lines for a phone screen; no pregnancy or family events.

   THE TUTORIAL, manual farming first (v0.3.124, Trello 03.10: the farm starts with no planters):
     buy and place a first planter ('planter-bought') → plant it ('planted') → it grows fast the first time → harvest it
     ('harvested') → sell at the Farm Office market ('sold') → buy the first Farming Bot ('bot-bought') → put a planter
     on Auto Bot ('auto-set') → grow the farm to three planters, as money allows ('planter-bought', or already owned) →
     look at the strategy grid ('grid-opened') → The Harvest League ('competition-entered': left open; the League's agent
     raises it) → v0.3.126 (Trello 03.11) finish a League match ('league-paid': ⬢ Shards and 🎟 Tokens introduced) →
     visit the A.R.C.H. Exchange ('exchange-opened', open after that first paid match). An older career keeps what it did: storyModule.ts marks the new steps done, without their dialogues,
     where a later step already is.
   Every number in the words is read from ECONOMY (economyConfig.ts), so balancing never leaves the story wrong.

   Speakers: a character's id (characters/profiles.ts), 'arch' (A.R.C.H.'s messages) or 'narrator'.
   Each line may carry a `voice` id later (recordings); none yet.
   ===================================================================== */
import { ECONOMY, botPrice, cropDef, cropIn } from '../economyConfig';
import type { EconomyState } from '../economy';
import type { Chapter } from './storyTypes';
import { EQUIPMENT } from '../equipment/equipmentConfig';

const NATHAN = 'sterling-nathan', AURORA = 'sterling-aurora', ARCH = 'arch', NARRATOR = 'narrator';

const money = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
const lettuce = cropIn('lettuce', 'medium'), tomatoes = cropIn('tomatoes', 'medium');
const medium = money(ECONOMY.planters.medium.price), small = money(ECONOMY.planters.small.price), large = money(ECONOMY.planters.large.price);
/** v0.3.124 how many planters "grow the farm" asks for */
export const GROW_TO = 3;
void cropDef;
const minutes = (s: number): string => (s % 3600 === 0 ? `${s / 3600 === 1 ? 'an' : s / 3600} hour${s / 3600 === 1 ? '' : 's'}` : `${Math.round(s / 60)} minutes`);
const bedValue = (c: typeof lettuce): string => money(c.yield * c.price);
const firstBot = money(botPrice(1) ?? 600);
const startPct = `${Math.round(ECONOMY.bots.efficiency.start * 100)}%`;
const shards = ECONOMY.currencies.shardsPerMatch.toLocaleString('en-US'), tokensPer = ECONOMY.currencies.tokensPerTerritoryPoint;
const feePct = `${Math.round(ECONOMY.exchange.fee * 100)}%`, crystal = money(ECONOMY.exchange.crystalValue);
const wearPts = (EQUIPMENT.condition.wearPerBattle / 100).toString(), floorPct = `${EQUIPMENT.condition.floor / 100}%`;

export const CHAPTER1: Chapter = {
  id: 'ch1-new-beginning',
  number: 1,
  title: 'A New Beginning',
  opening: 'opening',
  // (v0.3.133 Trello 03.13: the same twelve objectives, shown as the chapter's three goals)
  goals: [
    { id: 'farm', icon: '🌱', title: 'Get the farm growing', objectives: ['planter-first', 'plant-first', 'harvest-first', 'sell-first', 'bot-first', 'auto-first', 'grow-farm'] },
    { id: 'arena', icon: '🏆', title: 'Join The Harvest League', objectives: ['league', 'league-paid'] },
    { id: 'story', icon: '📖', title: 'Get to know your new home', objectives: ['grid', 'exchange', 'workshop'] },
  ],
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
        { speaker: AURORA, text: 'Let\'s start small. A planter or two, right by the house.' },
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
        { speaker: AURORA, text: `First we need somewhere to grow. The Farm Office sells planters: a medium one is ${medium}.` },
        { speaker: AURORA, text: 'Tap our money to open it, then BUILD. I\'ll find the watering can.' },
      ],
    },
    'opening-beds': {
      id: 'opening-beds',
      lines: [
        { speaker: NATHAN, text: `Planters come in three sizes: small ${small}, medium ${medium}, large ${large}.` },
        { speaker: NATHAN, text: 'Bigger ones hold more, and crops grow a little faster in them.' },
        { speaker: NATHAN, text: 'Each grows one crop at a time: lettuce, carrots or tomatoes. Seeds up front, the harvest pays it back.' },
        { speaker: AURORA, text: 'Then let\'s buy one and see. The Farm Office: tap our money, then BUILD.' },
      ],
    },
    'planter-placed': {
      id: 'planter-placed',
      lines: [
        { speaker: NATHAN, text: 'There. Our very first planter.', mood: 'happy' },
        { speaker: AURORA, text: 'Now let\'s put something in it. Walk over to it, or tap it.' },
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
        { speaker: AURORA, text: `Lettuce is quick: ${minutes(lettuce.growSeconds)}, about ${bedValue(lettuce)} a medium planter.` },
        { speaker: NATHAN, text: `Tomatoes take ${minutes(tomatoes.growSeconds)}, but sell for about ${bedValue(tomatoes)}.` },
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
        { speaker: NATHAN, text: 'It only works planters we set to Auto Bot. The rest stay ours.' },
        { speaker: AURORA, text: 'Tap a planter, or open PLANTERS in the Farm Office, and switch it to Auto Bot.' },
      ],
    },
    'auto-set': {
      id: 'auto-set',
      lines: [
        { speaker: AURORA, text: 'There it goes. Any free bot will look after it now.', mood: 'happy' },
        { speaker: NATHAN, text: 'And we can still plant and harvest it ourselves whenever we like.' },
        { speaker: AURORA, text: 'Let\'s grow the farm. A few more planters, as the money comes in.' },
        { speaker: NATHAN, text: 'Small ones are cheap. Big ones pay back more. Our call.' },
      ],
    },
    'farm-grown': {
      id: 'farm-grown',
      lines: [
        { speaker: NATHAN, text: 'Now that looks like a farm.', mood: 'happy' },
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
    'league-rewards': {
      id: 'league-rewards',
      lines: [
        { speaker: ARCH, text: `Match complete. Every finished League match pays ⬢ ${shards} Shards, win or lose.` },
        { speaker: ARCH, text: `And 🎟 ${tokensPer} Tokens for every point of territory your team held.` },
        { speaker: NATHAN, text: 'Shards for our ATK and HP upgrades, Tokens for more unit slots.' },
        { speaker: AURORA, text: 'All in the 🏆 League card. And the prize money goes to the farm, as always.', mood: 'happy' },
        { speaker: ARCH, text: 'League farms may now use the A.R.C.H. Exchange. Open EXCHANGE in the League card.' },
        { speaker: ARCH, text: 'One more thing, Sterlings: the key to your farm\'s workshop is yours. It is empty, for now.' },
      ],
    },
    'workshop-opened': {
      id: 'workshop-opened',
      lines: [
        { speaker: NATHAN, text: 'So this is the workshop. Room for machines at the front...' },
        { speaker: AURORA, text: '...and a whole training hall at the back. We could practise in here!', mood: 'happy' },
        { speaker: ARCH, text: `Markers wear a little in every League match: ${wearPts} points each, never below ${floorPct}.` },
        { speaker: ARCH, text: `Rack them in a berth and they clean themselves for free: ${wearPts} points a minute, even while you're away.` },
        { speaker: NATHAN, text: 'Racks, a terminal, training stations... we\'ll build it up as the money comes in.' },
      ],
    },
    'exchange-seen': {
      id: 'exchange-seen',
      lines: [
        { speaker: ARCH, text: `💎 Crystals are worth ${crystal}. Buy them with Cash, or refine them from Shards and Tokens.` },
        { speaker: ARCH, text: `Cash them out, or break them down into Shards or Tokens. A.R.C.H. keeps ${feePct} of each exchange.` },
        { speaker: AURORA, text: 'So the farm can pay for the arena, and the arena for the farm.' },
        { speaker: NATHAN, text: 'With a little off the top. Let\'s spend it wisely.', mood: 'happy' },
      ],
    },
  },
  objectives: [
    {
      id: 'planter-first', title: 'Build your first planter',
      hint: `Tap 🌱 Farm on the left rail, then BUILD. A medium planter is ${medium}.`,
      goal: { trigger: 'planter-bought' }, then: 'planter-placed',
    },
    {
      id: 'plant-first', title: 'Plant your first crop',
      hint: 'Walk to your planter, or tap it, and plant lettuce, carrots or tomatoes.',
      goal: { trigger: 'planted' }, after: ['planter-first'], then: 'planted',
    },
    {
      id: 'harvest-first', title: 'Harvest your first crop',
      hint: `The first planting grows in ${ECONOMY.tutorial.firstGrowSeconds} seconds. Harvest it when it's ready.`,
      goal: { trigger: 'harvested' }, after: ['plant-first'], then: 'harvested',
    },
    {
      id: 'sell-first', title: 'Sell your harvest',
      hint: 'Tap 🌱 Farm, then MARKET.',
      goal: { trigger: 'sold' }, after: ['harvest-first'], then: 'sold',
    },
    {
      id: 'bot-first', title: 'Buy your first Farming Bot',
      hint: `${firstBot} in 🌱 Farm (BOTS). It works while you're away.`,
      goal: { trigger: 'bot-bought' }, after: ['sell-first'], then: 'bot-bought',
    },
    {
      id: 'auto-first', title: 'Put a planter on Auto Bot',
      hint: 'Tap a planter and choose 🤖 Auto Bot, or use 🌱 Farm, PLANTERS.',
      goal: { trigger: 'auto-set' }, after: ['bot-first'], then: 'auto-set',
    },
    {
      id: 'grow-farm', title: `Grow your farm to ${GROW_TO} planters`,
      hint: 'Build more planters as the money comes in: any sizes you like.',
      goal: { trigger: 'planter-bought', count: GROW_TO }, after: ['auto-first'], then: 'farm-grown',
    },
    {
      id: 'grid', title: 'Check the strategy grid',
      hint: 'Tap 🗺️ MAP to see your whole property.',
      goal: { trigger: 'grid-opened' }, after: ['grow-farm'], then: 'grid-opened',
    },
    {
      id: 'league', title: 'Enter The Harvest League',
      hint: 'Your first competition awaits.',
      goal: { trigger: 'competition-entered' }, after: ['grid'],
    },
    {
      id: 'league-paid', title: 'Finish a League match',
      hint: 'Play to the final whistle: a finished match pays ⬢ Shards and 🎟 Tokens.',
      goal: { trigger: 'league-paid' }, after: ['league'], then: 'league-rewards',
    },
    {
      id: 'exchange', title: 'Visit the A.R.C.H. Exchange',
      hint: 'Tap 🏆 League on the left rail, then EXCHANGE.',
      goal: { trigger: 'exchange-opened' }, after: ['league-paid'], then: 'exchange-seen',
    },
    {
      id: 'workshop', title: 'Open the A.R.C.H. Workshop',
      hint: 'Your key is ready. Tap the objective, then Go there: walk in through the big workshop door.',
      goal: { trigger: 'workshop-entered' }, after: ['exchange'], then: 'workshop-opened',
    },
  ],
};

/**
 * WHAT THE FARM ALREADY SHOWS (for an objective opened after the thing was done: planters already owned when "Grow your
 * farm" opens, a bot already bought). The career module raises each open objective's count to at least this
 * (StoryRunner.atLeast), only while the career is played; triggers still count as usual.
 */
export function chapter1Already(e: EconomyState): Record<string, number> {
  const planted = e.planters.filter((b) => b.crop !== null).length;
  return {
    'planter-first': e.planters.length ? 1 : 0,
    'plant-first': planted > 0 || e.totals.harvested > 0 ? 1 : 0,
    'harvest-first': e.totals.harvested > 0 ? 1 : 0,
    'sell-first': e.ledger.some((l) => l.reason === 'sale') ? 1 : 0,
    'bot-first': e.bots.length,
    'auto-first': e.planters.some((p) => p.manage === 'auto') ? 1 : 0,
    'grow-farm': e.planters.length,
    'league-paid': e.totals.competitions ?? 0,
  };
}

/**
 * v0.3.124 AN OLDER CAREER'S STORY KEPT (Trello 03.10 §4): a step added in v0.3.124 that comes before a step the career
 * has already done is marked done, its dialogue marked seen (never played): nothing repeated, no reward twice. Returns
 * whether anything changed.
 */
export function keepOlderStory(p: { done: string[]; seen: string[] }): boolean {
  let changed = false;
  const list = CHAPTER1.objectives;
  list.forEach((o, i) => {
    if (p.done.includes(o.id)) return;
    if (!list.slice(i + 1).some((later) => p.done.includes(later.id))) return;
    p.done.push(o.id);
    if (o.then && !p.seen.includes(o.then)) p.seen.push(o.then);
    changed = true;
  });
  // ('plant-all', Plant all three beds, is gone: an older career that did it has its first planter too)
  if (p.done.includes('plant-all') && !p.done.includes('planter-first')) { p.done.push('planter-first'); p.seen.push('planter-placed'); changed = true; }
  return changed;
}
