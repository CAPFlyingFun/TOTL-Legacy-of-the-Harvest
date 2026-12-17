// v0.3.103 Edit HUD for the Homestead: a second scene with its own portrait and landscape layouts, Export / Import
// version 3 holding all four, the Homestead's defaults where its CSS lays the controls out today, and the editor
// opened in the Homestead saving to the Homestead.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  HOMESTEAD_CONTROLS, HUD_CONTROLS, HUD_SHARE_VERSION, ORIENTATIONS, applyLayout, buildShare, commitDrafts, controlsOf, defaultSet, defaultShare,
  effectivePair, effectiveSet, isNatural, loadLayouts, loadVitalsOptions, naturalItem, parseShare, readCurrentLayout, saveLayouts, saveShare,
  saveVitalsOptions, shareText, type HudLayout, type HudScenePair
} from '../src/ui/hudLayout';
import { HudEditor } from '../src/ui/hudEditor';
import defaultsJson from '../src/ui/hudDefaults.json';

// tiny in-memory localStorage for node
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: k => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); }, removeItem: k => { store.delete(k); },
  clear: () => store.clear(), key: () => null, length: 0
} as Storage;

const ARENA_KEY = 'tovl-hud-layout', HOME_KEY = 'totl-hud-homestead-v2';
const HOME_IDS = ['move', 'prompt', 'swap', 'cards', 'auto', 'strategy', 'view', 'settings', 'leave', 'vitals', 'bath', 'notice', 'wallet', 'dock', 'objective'];

/** Today's Homestead (v0.3.131 the Side Rail, homestead.css), measured at 430x932 and 932x430: each control's spot in its safe area. */
const TODAY = {
  portrait: { move: [0.1304, 0.8865], prompt: [0.9903, 0.8668], swap: [0.9396, 0.2052], cards: [0.2379, 0.0262], auto: [0.9396, 0.2642], strategy: [0.9396, 0.0873], view: [0.9396, 0.1463], settings: [0.9517, 0.0262], leave: [0.0483, 0.0262], vitals: [0.1691, 0.0611], bath: [0.0749, 0.2904], notice: [0.5, 0.1924], wallet: [0.6341, 0.0262], dock: [0.0749, 0.1594], objective: [0.5, 0.9727] },
  landscape: { move: [0.059, 0.8889], prompt: [0.9956, 0.8454], swap: [0.9727, 0.3188], cards: [0.1075, 0.0531], auto: [0.9727, 0.4493], strategy: [0.9727, 0.058], view: [0.9727, 0.1884], settings: [0.4585, 0.0531], leave: [0.0218, 0.0531], vitals: [0.0764, 0.1256], bath: [0.0338, 0.5845], notice: [0.5, 0.2075], wallet: [0.3008, 0.0531], dock: [0.0338, 0.3213], objective: [0.4258, 0.9444] }
} as const;

/** A distinct Homestead pair: every control somewhere else, the card's options changed. */
function customHome(): HudScenePair {
  const p = structuredClone(defaultShare().homestead);
  HOMESTEAD_CONTROLS.forEach((d, i) => {
    p.portrait.controls[d.id] = { x: 0.1 + (i % 12) * 0.07, y: 0.85 - (i % 12) * 0.06 + (i >= 12 ? 0.03 : 0), scale: d.id === 'vitals' ? 0.5 : 1.2, opacity: 0.4 + (i % 12) * 0.05 };
    p.landscape.controls[d.id] = { x: 0.9 - (i % 12) * 0.07, y: 0.15 + (i % 12) * 0.06 + (i >= 12 ? 0.03 : 0), scale: 0.8, opacity: 1 - i * 0.03 };
  });
  p.portrait.vitals = { style: 'gauges', shown: 'basics', units: 'metric', hidden: ['water', 'chips'] };
  p.landscape.vitals = { style: 'list', shown: 'all', units: 'imperial', hidden: ['heart'] };
  return p;
}

describe('v0.3.103 two scenes, each with its own layouts', () => {
  beforeEach(() => store.clear());

  it('the Homestead has its own controls, every one placed from where its CSS lays it out', () => {
    expect(HOMESTEAD_CONTROLS.map(d => d.id)).toEqual(HOME_IDS);
    expect(controlsOf('homestead')).toBe(HOMESTEAD_CONTROLS);
    expect(controlsOf('arena')).toBe(HUD_CONTROLS);
    for (const d of HOMESTEAD_CONTROLS) {
      expect(d.mode, d.id).toBe('shift');
      expect(d.frame, d.id).toBe('homestead');
      expect(d.scene, d.id).toBe('homestead');
    }
  });

  it('saving the Homestead never touches the arena, and the other way round', () => {
    const arenaBefore = effectivePair('arena');
    saveLayouts({ portrait: { move: { x: 0.3, y: 0.7, scale: 1.4, opacity: 0.5 } } }, 'homestead');
    saveVitalsOptions('landscape', { style: 'gauges', shown: 'basics', units: 'metric', hidden: ['fear'] }, 'homestead');
    expect(store.has(ARENA_KEY)).toBe(false);
    expect(effectivePair('arena')).toEqual(arenaBefore);
    expect(effectiveSet('portrait', 'homestead').controls.move).toEqual({ x: 0.3, y: 0.7, scale: 1.4, opacity: 0.5 });
    expect(effectiveSet('landscape', 'homestead').vitals.style).toBe('gauges');

    const homeBefore = effectivePair('homestead');
    saveLayouts({ landscape: { fire: { x: 0.5, y: 0.5, scale: 1.2, opacity: 0.6 } } });
    saveVitalsOptions('portrait', { style: 'gauges', shown: 'all', units: 'both', hidden: [] });
    expect(effectivePair('homestead')).toEqual(homeBefore);
    expect(loadLayouts('arena').landscape?.fire).toEqual({ x: 0.5, y: 0.5, scale: 1.2, opacity: 0.6 });
    expect(loadVitalsOptions('portrait', 'homestead')).toBeNull();
    // (a control of one scene is not read into the other)
    expect(loadLayouts('homestead').landscape).toBeUndefined();
  });

  it('an arena layout saved before v0.3.103 (same key, same shape) still shows exactly as it did', () => {
    const v102 = { portrait: { joystick: { x: 0.2, y: 0.85, scale: 1.2, opacity: 0.8 } }, vitals: { landscape: { style: 'gauges', shown: 'all', units: 'metric', hidden: ['fear'] } } };
    store.set(ARENA_KEY, JSON.stringify(v102));
    expect(loadLayouts()).toEqual({ portrait: v102.portrait });
    expect(effectiveSet('portrait').controls.joystick).toEqual(v102.portrait.joystick);
    expect(effectiveSet('landscape').vitals).toEqual(v102.vitals.landscape);
    // ...and the Homestead, never saved, is its defaults
    expect(effectivePair('homestead')).toEqual(defaultShare().homestead);
    expect(JSON.parse(store.get(ARENA_KEY)!)).toEqual(v102);
  });
});

describe('v0.3.103 Export / Import version 3: all four layouts', () => {
  beforeEach(() => store.clear());

  /** The owner's v0.3.101 arena (the bundled defaults) as a version-2 export. */
  const v2 = () => {
    const d = defaultShare();
    d.portrait.controls.fire = { x: 0.7, y: 0.6, scale: 1.3, opacity: 0.8 };
    d.landscape.vitals = { style: 'gauges', shown: 'basics', units: 'metric', hidden: ['mood'] };
    return { format: 'totl-hud', version: 2, app: '0.3.101', portrait: d.portrait, landscape: d.landscape };
  };

  it('a version-2 export still imports: its arena as it was, the Homestead from the defaults (nothing saved here)', () => {
    const file = v2();
    const r = parseShare(JSON.stringify(file));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.share.version).toBe(HUD_SHARE_VERSION);
    expect(r.share.portrait).toEqual(file.portrait);
    expect(r.share.landscape).toEqual(file.landscape);
    expect(r.share.homestead).toEqual(defaultShare().homestead);
    expect(r.included).toEqual({ arena: ['portrait', 'landscape'], homestead: [] });
  });

  it('v0.3.104 a version-2 export keeps this device\'s saved Homestead layouts (an import no longer resets what it does not carry)', () => {
    const mine = { x: 0.5, y: 0.5, scale: 1, opacity: 1 };
    saveLayouts({ portrait: { swap: mine } }, 'homestead');
    saveVitalsOptions('landscape', { style: 'gauges', shown: 'all', units: 'metric', hidden: ['heart'] }, 'homestead');
    const before = effectivePair('homestead'), storedBefore = store.get(HOME_KEY);
    const file = v2();
    const r = parseShare(JSON.stringify(file));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.share.homestead).toEqual(before);
    saveShare(r.share, r.included);
    expect(effectiveSet('portrait').controls.fire).toEqual({ x: 0.7, y: 0.6, scale: 1.3, opacity: 0.8 });
    expect(effectiveSet('landscape').vitals).toEqual(file.landscape.vitals);
    expect(effectivePair('homestead')).toEqual(before);
    expect(effectiveSet('portrait', 'homestead').controls.swap).toEqual(mine);
    expect(store.get(HOME_KEY)).toBe(storedBefore);   // (not even rewritten)
  });

  it('v0.3.104 a file with one orientation keeps the other as saved, and fills its missing controls from what is saved', () => {
    // saved here: an arena portrait and landscape, the Homestead's landscape
    const p = effectiveSet('portrait'), l = effectiveSet('landscape');
    p.controls.joystick = { x: 0.3, y: 0.7, scale: 1.2, opacity: 0.9 }; p.controls.fire = { x: 0.8, y: 0.8, scale: 1.1, opacity: 1 };
    l.controls.joystick = { x: 0.15, y: 0.75, scale: 1, opacity: 0.6 };
    saveLayouts({ portrait: p.controls, landscape: l.controls });
    const home = customHome();
    saveLayouts({ landscape: home.landscape.controls }, 'homestead');
    saveVitalsOptions('landscape', home.landscape.vitals, 'homestead');
    // a version-1 file with only the arena's portrait, and only its joystick in it
    const r = parseShare(JSON.stringify({ format: 'totl-hud', version: 1, portrait: { controls: { joystick: { x: 0.2, y: 0.9, scale: 1.3, opacity: 1 } } } }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.included).toEqual({ arena: ['portrait'], homestead: [] });
    // its portrait: the file's joystick, the rest as saved here (fire), then the defaults (everything else)
    expect(r.share.portrait.controls.joystick).toEqual({ x: 0.2, y: 0.9, scale: 1.3, opacity: 1 });
    expect(r.share.portrait.controls.fire).toEqual({ x: 0.8, y: 0.8, scale: 1.1, opacity: 1 });
    expect(r.share.portrait.controls.tower).toEqual(defaultSet('portrait').controls.tower);
    saveShare(r.share, r.included);
    expect(effectiveSet('portrait').controls.joystick).toEqual({ x: 0.2, y: 0.9, scale: 1.3, opacity: 1 });
    expect(effectiveSet('portrait').controls.fire).toEqual({ x: 0.8, y: 0.8, scale: 1.1, opacity: 1 });
    expect(effectiveSet('landscape')).toEqual(l);
    expect(effectiveSet('landscape', 'homestead')).toEqual(home.landscape);
    expect(loadLayouts('homestead').portrait).toBeUndefined();   // (still following the defaults)
  });

  it('v0.3.104 a version-3 file with only the Homestead\'s portrait keeps the arena and the Homestead\'s landscape as saved', () => {
    const arena = effectiveSet('landscape');
    arena.controls.joystick = { x: 0.33, y: 0.66, scale: 1, opacity: 0.5 };
    saveLayouts({ landscape: arena.controls });
    const home = customHome();
    saveLayouts({ landscape: home.landscape.controls }, 'homestead');
    const r = parseShare(JSON.stringify({ format: 'totl-hud', version: 3, homestead: { portrait: { controls: { swap: { x: 0.4, y: 0.4, scale: 1, opacity: 1 } } } } }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.included).toEqual({ arena: [], homestead: ['portrait'] });
    saveShare(r.share, r.included);
    expect(effectiveSet('landscape')).toEqual(arena);
    expect(loadLayouts().portrait).toBeUndefined();
    expect(effectiveSet('landscape', 'homestead').controls).toEqual(home.landscape.controls);
    const hp = effectiveSet('portrait', 'homestead');
    expect(hp.controls.swap).toEqual({ x: 0.4, y: 0.4, scale: 1, opacity: 1 });
    expect(hp.controls.move).toEqual(defaultSet('portrait', 'homestead').controls.move);
  });

  it('a version-1 export too (the Homestead from the defaults)', () => {
    const r = parseShare(JSON.stringify({ format: 'totl-hud', version: 1, portrait: { controls: { joystick: { x: 0.2, y: 0.9, scale: 1.3, opacity: 1 } } } }));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.share.portrait.controls.joystick).toEqual({ x: 0.2, y: 0.9, scale: 1.3, opacity: 1 }); expect(r.share.homestead).toEqual(defaultShare().homestead); }
  });

  it('version 3 round-trips all four layouts exactly, and saved they are what each scene shows', () => {
    const arena = defaultShare();
    arena.portrait.controls.joystick = { x: 0.2, y: 0.8, scale: 1.3, opacity: 0.7 };
    arena.landscape.vitals = { style: 'list', shown: 'basics', units: 'imperial', hidden: ['heart'] };
    const home = customHome();
    const text = shareText(buildShare({ portrait: arena.portrait, landscape: arena.landscape }, '0.3.103', home));
    const json = JSON.parse(text);
    expect(json.format).toBe('totl-hud');
    expect(json.version).toBe(3);
    expect(Object.keys(json)).toEqual(['format', 'version', 'app', 'portrait', 'landscape', 'homestead']);
    expect(Object.keys(json.homestead)).toEqual(['portrait', 'landscape']);
    expect(Object.keys(json.homestead.portrait.controls)).toEqual(HOME_IDS);
    const back = parseShare(text);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.share.portrait).toEqual(arena.portrait);
    expect(back.share.landscape).toEqual(arena.landscape);
    for (const o of ORIENTATIONS) {
      expect(back.share.homestead[o].vitals).toEqual(home[o].vitals);
      for (const d of HOMESTEAD_CONTROLS) for (const k of ['x', 'y', 'scale', 'opacity'] as const)
        expect(back.share.homestead[o].controls[d.id][k], `${o} ${d.id} ${k}`).toBeCloseTo(home[o].controls[d.id][k], 4);
    }
    saveShare(back.share);
    expect(effectivePair('arena')).toEqual({ portrait: back.share.portrait, landscape: back.share.landscape });
    expect(effectivePair('homestead')).toEqual(back.share.homestead);
  });

  it('a file with only the Homestead imports too (the arena from the defaults); nothing at all is refused', () => {
    const r = parseShare(JSON.stringify({ format: 'totl-hud', version: 3, homestead: { landscape: { controls: { prompt: { x: 0.5, y: 0.5, scale: 1, opacity: 1 } } } } }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.share.homestead.landscape.controls.prompt).toEqual({ x: 0.5, y: 0.5, scale: 1, opacity: 1 });
      expect(r.share.homestead.portrait).toEqual(defaultShare().homestead.portrait);
      expect(r.share.portrait).toEqual(defaultShare().portrait);
    }
    expect(parseShare(JSON.stringify({ format: 'totl-hud', version: 3, homestead: {} })).ok).toBe(false);
    expect(parseShare(JSON.stringify({ format: 'totl-hud', version: 4, homestead: { portrait: {} } })).ok).toBe(false);
  });
});

describe('v0.3.103 the Homestead\'s defaults are today\'s look', () => {
  beforeEach(() => store.clear());

  it('every control at the spot its CSS gives it today, full size and opacity, in both orientations: nothing moved', () => {
    const d = defaultShare();
    expect(d.version).toBe(3);
    expect((defaultsJson as unknown as { homestead: unknown }).homestead).toBeTruthy();
    for (const o of ORIENTATIONS) {
      expect(Object.keys(d.homestead[o].controls)).toEqual(HOME_IDS);
      for (const id of HOME_IDS) {
        const it = d.homestead[o].controls[id], [x, y] = TODAY[o][id as keyof typeof TODAY['portrait']];
        expect(it, `${o} ${id}`).toEqual({ x, y, scale: 1, opacity: 1 });
        expect(naturalItem(o, id, 'homestead'), `${o} ${id}`).toEqual(it);
        expect(isNatural(o, id, it, 'homestead'), `${o} ${id}`).toBe(true);
      }
      // (today's card: GDM's list, All, both units, nothing hidden)
      expect(d.homestead[o].vitals).toEqual({ style: 'list', shown: 'all', units: 'both', hidden: [] });
      expect(defaultSet(o, 'homestead')).toEqual(d.homestead[o]);
    }
  });
});

/* ---- a small stand-in Homestead screen: its stage, its safe-area layer and controls with a natural box ---- */
interface Box { l: number; t: number; w: number; h: number }
class El {
  classes = new Set<string>();
  props = new Map<string, string>();
  children: El[] = [];
  parentElement: El | null = null;
  style = {
    setProperty: (k: string, v: string) => { this.props.set(k, v); },
    removeProperty: (k: string) => { this.props.delete(k); },
    getPropertyValue: (k: string) => this.props.get(k) ?? '',
    opacity: ''
  };
  classList = {
    add: (...c: string[]) => c.forEach(x => this.classes.add(x)),
    remove: (...c: string[]) => c.forEach(x => this.classes.delete(x)),
    contains: (c: string) => this.classes.has(c),
    toggle: (c: string, on?: boolean) => { const w = on ?? !this.classes.has(c); if (w) this.classes.add(c); else this.classes.delete(c); return w; }
  };
  constructor(public box: Box, public sel = '') {}
  add(c: El) { c.parentElement = this; this.children.push(c); return c; }
  getBoundingClientRect() {
    const s = Number(this.props.get('scale') ?? 1), [dx, dy] = (this.props.get('translate') ?? '0px 0px').split(' ').map(parseFloat), b = this.box;
    const cx = b.l + b.w / 2 + dx, cy = b.t + b.h / 2 + dy, w = b.w * s, h = b.h * s;
    return { left: cx - w / 2, top: cy - h / 2, right: cx + w / 2, bottom: cy + h / 2, width: w, height: h };
  }
  closest(sel: string): El | null {
    const c = sel.replace(/^\./, '');
    let e: El | null = this;
    while (e) { if (e.classes.has(c)) return e; e = e.parentElement; }
    return null;
  }
  querySelector(sel: string): El | null {
    for (const c of this.children) { if (c.sel === sel) return c; const f = c.querySelector(sel); if (f) return f; }
    return null;
  }
}

describe('v0.3.103 the Homestead\'s controls on its screen', () => {
  const g = globalThis as Record<string, unknown>;
  const saved: Record<string, unknown> = {};
  let ui: El, els: Record<string, El>;
  beforeEach(() => {
    store.clear();
    for (const k of ['document', 'getComputedStyle', 'innerWidth', 'innerHeight', 'removeEventListener']) saved[k] = g[k];
    // 430 x 932, the safe area 8 px in (homestead.css .hs-ui's padding)
    const stage = new El({ l: 0, t: 0, w: 430, h: 932 }, '.hs-stage');
    ui = stage.add(new El({ l: 0, t: 0, w: 430, h: 932 }, '.hs-stage .hs-ui'));
    const rail = ui.add(new El({ l: 378, t: 8, w: 44, h: 200 }));
    els = {
      leave: ui.add(new El({ l: 8, t: 8, w: 44, h: 44 }, '.hs-back')),
      vitals: ui.add(new El({ l: 58, t: 8, w: 282, h: 120 }, '.hs-vitals')),
      settings: rail.add(new El({ l: 378, t: 8, w: 44, h: 44 }, '.hs-settings')),
      swap: rail.add(new El({ l: 378, t: 161, w: 44, h: 44 }, '.hs-swap')),
      move: ui.add(new El({ l: 34, t: 798, w: 100, h: 100 }, '.hs-move')),
      prompt: ui.add(new El({ l: 230, t: 798, w: 180, h: 50 }, '.hs-prompt'))
    };
    g.document = {
      getElementById: () => null,
      querySelector: (s: string) => s === '.hs-stage' ? stage : s === '.hs-stage .hs-ui' ? ui : null
    };
    g.getComputedStyle = () => ({ position: 'absolute', paddingLeft: '8px', paddingTop: '8px', paddingRight: '8px', paddingBottom: '8px' });
    g.innerWidth = 430; g.innerHeight = 932;
    g.removeEventListener = () => {};
  });
  afterEach(() => { applyLayout(null, 'homestead'); for (const k of Object.keys(saved)) g[k] = saved[k]; });

  const layout = (extra: HudLayout): HudLayout => ({ ...defaultShare().homestead.portrait.controls, ...extra });

  it('at the defaults nothing is moved (today\'s look, on any screen)', () => {
    applyLayout(layout({}), 'homestead');
    for (const [id, e] of Object.entries(els)) {
      expect(e.classes.has('hud-moved'), id).toBe(false);
      expect(e.props.size, id).toBe(0);
    }
  });

  it('a moved control is placed in the Homestead\'s safe area, sized and faded; the arena\'s layout is not involved', () => {
    applyLayout(layout({ swap: { x: 0.5, y: 0.5, scale: 1.5, opacity: 0.6 } }), 'homestead');
    const r = els.swap.getBoundingClientRect();
    expect(r.left + r.width / 2).toBeCloseTo(8 + 0.5 * 414, 1);
    expect(r.top + r.height / 2).toBeCloseTo(8 + 0.5 * 916, 1);
    expect(r.width).toBeCloseTo(66, 1);
    expect(els.swap.classes.has('hud-moved')).toBe(true);
    expect(els.swap.props.get('filter')).toBe('opacity(0.6)');
    expect(els.settings.props.size).toBe(0);
    const cur = readCurrentLayout('homestead').swap;
    expect(cur.x).toBeCloseTo(0.5, 3); expect(cur.y).toBeCloseTo(0.5, 3); expect(cur.scale).toBe(1.5); expect(cur.opacity).toBe(0.6);
    // the vitals card by its top-left corner
    applyLayout(layout({ vitals: { x: 0.2, y: 0.3, scale: 0.5, opacity: 1 } }), 'homestead');
    const v = els.vitals.getBoundingClientRect();
    expect(v.left).toBeCloseTo(8 + 0.2 * 414, 1);
    expect(v.top).toBeCloseTo(8 + 0.3 * 916, 1);
    // back to the defaults: nothing left on them
    applyLayout(layout({}), 'homestead');
    expect(els.swap.props.size + els.vitals.props.size).toBe(0);
  });

  it('the editor opened in the Homestead saves to the Homestead (and the arena\'s to the arena)', () => {
    const closed: boolean[] = [];
    const ed = new HudEditor({ scene: 'homestead', ensureControls: () => {}, onClose: s => closed.push(s) });
    expect(ed.scene).toBe('homestead');
    // (as a drag and the card's options would leave it: a draft for portrait, edited; landscape reset)
    saveLayouts({ landscape: { prompt: { x: 0.4, y: 0.4, scale: 1, opacity: 1 } } }, 'homestead');
    const draft = effectiveSet('portrait', 'homestead');
    draft.controls.move = { x: 0.3, y: 0.75, scale: 1.25, opacity: 0.7 };
    draft.vitals = { ...draft.vitals, style: 'gauges', hidden: ['bathroom'] };
    const e = ed as unknown as { open: boolean; drafts: unknown; changed: unknown; finish(save: boolean): void };
    e.open = true;
    e.drafts = { portrait: draft };
    e.changed = { portrait: 'edited', landscape: 'reset' };
    e.finish(true);
    expect(closed).toEqual([true]);
    expect(loadLayouts('homestead').portrait?.move).toEqual({ x: 0.3, y: 0.75, scale: 1.25, opacity: 0.7 });
    expect(loadLayouts('homestead').landscape).toBeUndefined();   // (reset: back to the defaults)
    expect(effectiveSet('portrait', 'homestead').vitals).toEqual({ style: 'gauges', shown: 'all', units: 'both', hidden: ['bathroom'] });
    expect(store.has(ARENA_KEY)).toBe(false);
    expect(store.has(HOME_KEY)).toBe(true);
    // ...and on screen: the MOVE stick where it was put
    expect(els.move.classes.has('hud-moved')).toBe(true);

    // the arena's editor saves to the arena only
    const before = store.get(HOME_KEY);
    const arena = new HudEditor({ ensureControls: () => {}, onClose: () => {} });
    expect(arena.scene).toBe('arena');
    const a = arena as unknown as typeof e;
    const set = effectiveSet('portrait');
    set.controls.fire = { x: 0.6, y: 0.6, scale: 1.1, opacity: 0.9 };
    a.open = true; a.drafts = { portrait: set }; a.changed = { portrait: 'edited' };
    a.finish(true);
    expect(loadLayouts('arena').portrait?.fire).toEqual({ x: 0.6, y: 0.6, scale: 1.1, opacity: 0.9 });
    expect(store.get(HOME_KEY)).toBe(before);
  });

  it('commitDrafts with nothing changed saves nothing', () => {
    commitDrafts('homestead', { portrait: effectiveSet('portrait', 'homestead') }, {});
    expect(store.size).toBe(0);
  });
});
