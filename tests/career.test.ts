/* v0.3.101 Career (Phase 1): three independent save slots, existing progress kept safe, the career competition rules,
   and the main menu / Settings → Developer → Test Battle layout in index.html. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  careerKey, cleanFarmName, createCareer, deleteCareer, formatCalendar, formatPlayTime, listCareers, readCareer, touchCareer,
  type CareerStore
} from '../src/career/saves';
import { CAREER_COMPETITION, careerMatchOptions } from '../src/career/rules';

/** An in-memory localStorage. */
function memoryStore(init: Record<string, string> = {}): CareerStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(init));
  return {
    data,
    getItem: k => (data.has(k) ? data.get(k)! : null),
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: k => { data.delete(k); }
  };
}

/** A player's save from before the career existed (shell progress, upgrades, looks, training, vitals, HUD, pace cap). */
const EXISTING: Record<string, string> = {
  'tovl-shell-v1': JSON.stringify({ gems: 4321, coins: 98765, xp: 1234, levels: { auto: 3, hp: 2, atk: 3, income: 1, cannon: 2, minion: 3 }, settings: { sfx: 35, music: 10, quality: 'Ultra', leftHand: true }, unlocks: { tower: true } }),
  'gdm.training.aurora': '{"sessions":12}',
  'tovl-vitals': '{"bladder":0.42}',
  'tovl-vitals-nathan': '{"bladder":0.1}',
  'totl-pace-cap': '1.5',
  'tovl-hud-portrait': '{"fire":{"x":0.8,"y":0.9}}'
};

describe('career saves', () => {
  it('three slots start empty', () => {
    expect(listCareers(memoryStore())).toEqual([null, null, null]);
  });

  it('New Game makes a versioned save under its own key', () => {
    const st = memoryStore();
    const now = new Date('2026-12-13T10:00:00Z');
    const s = createCareer(2, '  Sunny   Acres ', now, st)!;
    expect(s).toMatchObject({ version: 1, slot: 2, name: 'Sunny Acres', created: now.toISOString(), lastPlayed: now.toISOString(), playSeconds: 0, day: 1, season: 'spring', year: 1 });
    expect([...st.data.keys()]).toEqual(['totl-career-2']);
    expect(JSON.parse(st.data.get('totl-career-2')!).version).toBe(1);
    expect(listCareers(st).map(c => c?.name ?? null)).toEqual([null, 'Sunny Acres', null]);
  });

  it('slots are independent; an occupied slot is never overwritten; an empty name is refused', () => {
    const st = memoryStore();
    createCareer(1, 'One', new Date(), st);
    createCareer(3, 'Three', new Date(), st);
    expect(createCareer(1, 'Again', new Date(), st)).toBeNull();
    expect(createCareer(2, '   ', new Date(), st)).toBeNull();
    expect(readCareer(1, st)!.name).toBe('One');
    deleteCareer(1, st);
    expect(listCareers(st).map(c => c?.name ?? null)).toEqual([null, null, 'Three']);
  });

  it('Continue updates lastPlayed and adds play time', () => {
    const st = memoryStore();
    createCareer(1, 'Farm', new Date('2026-12-01T00:00:00Z'), st);
    const t = touchCareer(1, new Date('2026-12-13T12:00:00Z'), 125.4, st)!;
    expect(t.lastPlayed).toBe('2026-12-13T12:00:00.000Z');
    expect(t.created).toBe('2026-12-01T00:00:00.000Z');
    expect(t.playSeconds).toBe(125);
    expect(touchCareer(2, new Date(), 10, st)).toBeNull();   // (an empty slot stays empty)
  });

  it('a damaged save reads as empty and nothing throws without storage', () => {
    const st = memoryStore({ 'totl-career-1': '{not json', 'totl-career-2': '"text"' });
    expect(listCareers(st)).toEqual([null, null, null]);
    expect(listCareers(null)).toEqual([null, null, null]);
    expect(createCareer(1, 'x', new Date(), null)).toBeNull();
    const throwing: CareerStore = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('blocked'); } };
    expect(readCareer(1, throwing)).toBeNull();
    expect(createCareer(1, 'x', new Date(), throwing)).toBeNull();
    expect(deleteCareer(1, throwing)).toBe(false);
  });

  it('names and labels', () => {
    expect(cleanFarmName('a'.repeat(40))).toHaveLength(24);
    expect(careerKey(3)).toBe('totl-career-3');
    expect(formatPlayTime(0)).toBe('0m');
    expect(formatPlayTime(3 * 3600 + 5 * 60 + 9)).toBe('3h 05m');
    expect(formatCalendar({ day: 1, season: 'spring', year: 1 })).toBe('Day 1 · Spring · Year 1');
  });
});

describe('existing progress is kept safe', () => {
  it('tovl-shell-v1 and every other existing key are untouched by creating, continuing and deleting careers', () => {
    const st = memoryStore(EXISTING);
    const before = new Map(st.data);
    // the menus read the slots (visiting Career), then every action on every slot
    listCareers(st);
    for (const slot of [1, 2, 3] as const) createCareer(slot, `Farm ${slot}`, new Date(), st);
    for (const slot of [1, 2, 3] as const) touchCareer(slot, new Date(), 60, st);
    listCareers(st);
    deleteCareer(2, st);
    createCareer(2, 'Again', new Date(), st);
    for (const slot of [1, 2, 3] as const) deleteCareer(slot, st);
    // only the career keys were ever written, and they are gone again
    expect(new Map(st.data)).toEqual(before);
    expect(st.data.get('tovl-shell-v1')).toBe(EXISTING['tovl-shell-v1']);
  });

  it('career saves only ever use the three totl-career keys', () => {
    const st = memoryStore(EXISTING);
    for (const slot of [1, 2, 3] as const) { createCareer(slot, 'F', new Date(), st); touchCareer(slot, new Date(), 5, st); }
    const added = [...st.data.keys()].filter(k => !(k in EXISTING));
    expect(added.sort()).toEqual(['totl-career-1', 'totl-career-2', 'totl-career-3']);
    for (const k of Object.keys(EXISTING)) expect(st.data.get(k)).toBe(EXISTING[k]);
  });
});

describe('career competition rules', () => {
  it('the standard career competition is 2v2, five minutes', () => {
    expect(CAREER_COMPETITION).toEqual({ mode: '2v2', minutes: 5 });
    const o = careerMatchOptions();
    expect(o.duration).toBe(300);
    expect(o.format).toBe('2v2');
    expect(Object.keys(o.cast!).sort()).toEqual(['lettuce-1', 'lettuce-2', 'orange-1', 'orange-2']);
    expect(o.roles).toEqual({ 'orange-2': 'tower', 'lettuce-2': 'tower' });
    expect(o.testLooks).toBe(false);
    expect(careerMatchOptions('sterling-nathan', { seed: 7 }).seed).toBe(7);
  });
});

describe('main menu and Test Battle (index.html)', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const home = html.slice(html.indexOf('<div class="home-menu">'), html.indexOf('</div>', html.indexOf('<div class="home-menu">')));
  it('the home menu is Career (green), Upgrades, Settings', () => {
    expect([...home.matchAll(/data-go="([^"]+)"/g)].map(m => m[1])).toEqual(['career', 'upgrades', 'settings']);
    expect(home).toMatch(/class="menu green" data-go="career"/);
  });
  it('the campaign screen and its mission previews are gone', () => {
    expect(html).not.toMatch(/id="campaign"|data-mission|\.mission\b|data-go="campaign"/);
  });
  it('Settings → Developer opens the Test Battle setup (orange), with all its options kept', () => {
    const dev = html.slice(html.indexOf('data-setting-page="dev"'));
    expect(dev.slice(0, 600)).toMatch(/class="menu orange test-battle" data-go="quick"/);
    const quick = html.slice(html.indexOf('<section id="quick"'), html.indexOf('</section>', html.indexOf('<section id="quick"')));
    expect(quick).toMatch(/<h1>Test Battle<\/h1>/);
    for (const v of ['180', '300', '420', '600']) expect(quick).toContain(`<option value="${v}"`);
    for (const id of ['format2v2', 'testLooks', 'qb-character', 'qb-role', 'difficulty', 'startmode', 'fresh-start', 'mid-start']) expect(quick).toContain(`id="${id}"`);
  });
  it('the Career screens are there', () => {
    expect(html).toContain('<section id="career" class="screen">');
    expect(html).toContain('id="career-slots"');
    expect(html).toContain('<section id="career-home" class="screen">');
    expect(html).not.toMatch(/You start a quick battle/);
  });
});
