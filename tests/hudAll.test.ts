// v0.3.101 Edit HUD: every battle HUD element is a control. Export / Import version 2 (version 1 still read), the
// owner's layout as the built-in default, and the 'shift' controls placed on the page.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  HUD_CONTROLS, HUD_SHARE_VERSION, applyLayout, defaultShare, effectiveSet, isNatural, limitsOf, naturalItem, parseShare,
  readCurrentLayout, saveLayouts, shareText, buildShare, type HudItem, type HudLayout
} from '../src/ui/hudLayout';
import naturalJson from '../src/ui/hudNatural.json';

// tiny in-memory localStorage for node
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: k => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); }, removeItem: k => { store.delete(k); },
  clear: () => store.clear(), key: () => null, length: 0
} as Storage;

/** The owner's export from v0.3.100 (his phone), as he sent it. */
const OWNER_V1 = {
  format: 'totl-hud', version: 1, app: '0.3.100',
  portrait: {
    controls: {
      joystick: { x: 0.1182, y: 0.9174, scale: 1.3, opacity: 1 },
      fire: { x: 0.8954, y: 0.6896, scale: 1, opacity: 1 },
      vitals: { x: 0.5241, y: 0.0071, scale: 0.7, opacity: 1 },
      supplies: { x: 0.7109, y: 0.1917, scale: 0.4, opacity: 1 }
    },
    vitals: { style: 'list', shown: 'all', units: 'both', hidden: [] }
  },
  landscape: {
    controls: {
      joystick: { x: 0.0723, y: 0.8542, scale: 1.35, opacity: 1 },
      fire: { x: 0.9541, y: 0.7342, scale: 1.15, opacity: 1 },
      vitals: { x: 0.5463, y: 0.0987, scale: 0.7, opacity: 1 },
      supplies: { x: 0.282, y: 0.1394, scale: 0.7, opacity: 1 }
    },
    vitals: { style: 'list', shown: 'all', units: 'both', hidden: [] }
  }
};
const OWNER_IDS = ['joystick', 'fire', 'vitals', 'supplies'] as const;
const NEW_IDS = HUD_CONTROLS.map(d => d.id).filter(id => !(OWNER_IDS as readonly string[]).includes(id));

describe('v0.3.101 every HUD element, in Export / Import', () => {
  beforeEach(() => store.clear());

  it('every on-screen battle element is a control, each with its own sensible size range', () => {
    for (const id of ['score', 'mission', 'timer', 'modechip', 'pause', 'cam', 'dev', 'ammo', 'tower', 'energy', 'deck', 'buttons', 'switch'])
      expect(HUD_CONTROLS.some(d => d.id === id), id).toBe(true);
    for (const d of HUD_CONTROLS) {
      const l = limitsOf(d.id);
      expect(l.scaleMin, d.id).toBeGreaterThanOrEqual(0.25);
      expect(l.scaleMin, d.id).toBeLessThan(1);
      expect(l.scaleMax, d.id).toBeGreaterThan(1);
      expect(l.scaleMax, d.id).toBeLessThanOrEqual(2.5);
    }
  });

  it('every control round-trips through export and import, in both orientations', () => {
    const s = defaultShare();
    HUD_CONTROLS.forEach((d, i) => {
      const l = limitsOf(d.id);
      // (a distinct value for each control, inside its range, with 4 decimals like an export)
      s.portrait.controls[d.id] = { x: 0.05 + i * 0.045, y: 0.9 - i * 0.04, scale: Math.round((l.scaleMin + 0.05) * 100) / 100, opacity: 0.25 + i * 0.03 };
      s.landscape.controls[d.id] = { x: 0.95 - i * 0.045, y: 0.1 + i * 0.04, scale: l.scaleMax, opacity: 1 - i * 0.02 };
    });
    const text = shareText(buildShare({ portrait: s.portrait, landscape: s.landscape }, '0.3.101'));
    expect(JSON.parse(text).version).toBe(3);   // (v0.3.103: version 3, with the Homestead's layouts)
    const back = parseShare(text);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    for (const o of ['portrait', 'landscape'] as const) for (const d of HUD_CONTROLS) {
      const a = back.share[o].controls[d.id], b = s[o].controls[d.id];
      for (const k of ['x', 'y', 'scale', 'opacity'] as const) expect(a[k], `${o} ${d.id} ${k}`).toBeCloseTo(b[k], 4);
    }
  });

  it('a version-1 export still imports, the new controls filled from the defaults (v0.3.103: read as version 3)', () => {
    expect(HUD_SHARE_VERSION).toBe(3);
    const r = parseShare(JSON.stringify(OWNER_V1));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.share.version).toBe(3);
    const d = defaultShare();
    for (const o of ['portrait', 'landscape'] as const) {
      for (const id of OWNER_IDS) expect(r.share[o].controls[id]).toEqual(OWNER_V1[o].controls[id]);
      for (const id of NEW_IDS) expect(r.share[o].controls[id], `${o} ${id}`).toEqual(d[o].controls[id]);
      expect(r.share[o].vitals).toEqual(OWNER_V1[o].vitals);
    }
    // ...and a version-4 one (a newer game) is refused
    expect(parseShare(JSON.stringify({ ...OWNER_V1, version: 4 })).ok).toBe(false);
  });
});

describe('v0.3.101 the owner\'s layout is the built-in default', () => {
  beforeEach(() => store.clear());

  it('his joystick, FIRE, vitals card and OPEN SUPPLIES, and his card\'s options, in both orientations', () => {
    const d = defaultShare();
    for (const o of ['portrait', 'landscape'] as const) {
      // (v0.3.123 Joshua: the view tools and CAM back up top; his card under them, shown only while he controls someone)
      for (const id of OWNER_IDS) expect(d[o].controls[id], `${o} ${id}`).toEqual(o === 'portrait' && id === 'vitals' ? { ...OWNER_V1[o].controls[id], y: 0.07 } : OWNER_V1[o].controls[id]);
      expect(d[o].vitals).toEqual({ style: 'list', shown: 'all', units: 'both', hidden: [] });
    }
  });

  it('the new controls are where the page puts them today, except CAM, dev and the view tools: out from under his card', () => {
    const d = defaultShare(), nat = naturalJson as unknown as Record<'portrait' | 'landscape', Record<string, HudItem>>;
    for (const o of ['portrait', 'landscape'] as const) for (const id of NEW_IDS) {
      expect(nat[o][id], `${o} ${id} measured`).toBeTruthy();
      const moved = (o === 'portrait' && ['maptools', 'cam', 'dev'].includes(id)) || (o === 'landscape' && id === 'maptools');
      expect(isNatural(o, id, d[o].controls[id]), `${o} ${id}`).toBe(!moved);
    }
    // portrait (v0.3.123): CAM and dev at the top, his card below them, at the right edge
    const p = d.portrait.controls;
    expect(p.cam.y).toBeLessThan(p.vitals.y);
    expect(p.dev.y).toBeCloseTo(p.cam.y, 4);
    expect(p.dev.x).toBeGreaterThan(0.9);
  });

  it('a layout saved before v0.3.101 keeps its controls; the new ones stay where the page puts them', () => {
    saveLayouts({ portrait: { vitals: { x: 0.02, y: 0.16, scale: 0.4, opacity: 1 } } });
    const p = effectiveSet('portrait');
    expect(p.controls.vitals).toEqual({ x: 0.02, y: 0.16, scale: 0.4, opacity: 1 });
    expect(p.controls.cam).toEqual(naturalItem('portrait', 'cam'));
    expect(p.controls.dev).toEqual(naturalItem('portrait', 'dev'));
    // (nothing saved: the defaults, CAM moved)
    expect(effectiveSet('landscape')).toEqual(defaultShare().landscape);
    store.clear();
    expect(effectiveSet('portrait').controls.cam).toEqual(defaultShare().portrait.controls.cam);
  });
});

/* ---- a small stand-in page: the battle screen, the arena, and elements with a natural box ---- */
interface Box { l: number; t: number; w: number; h: number }
class El {
  classes = new Set<string>();
  props = new Map<string, string>();
  children: El[] = [];
  parentElement: El | null = null;
  position = 'absolute';
  clientLeft = 0; clientTop = 0;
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
  get clientWidth() { return this.box.w; }
  get clientHeight() { return this.box.h; }
  get offsetWidth() { return this.box.w; }
  get offsetHeight() { return this.box.h; }
  add(c: El) { c.parentElement = this; this.children.push(c); return c; }
  /** its translate, and its parents' (they move it with them) */
  private shift(): [number, number] {
    const [x, y] = (this.props.get('translate') ?? '0px 0px').split(' ').map(parseFloat);
    const [px, py] = this.parentElement ? this.parentElement.shift() : [0, 0];
    return [x + px, y + py];
  }
  getBoundingClientRect() {
    const s = Number(this.props.get('scale') ?? 1), [dx, dy] = this.shift(), b = this.box;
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

describe('v0.3.101 the new controls are placed on the page', () => {
  let battle: El, arena: El, timer: El, tools: El, cam: El, pause: El;
  const g = globalThis as Record<string, unknown>;
  const saved: Record<string, unknown> = {};
  beforeEach(() => {
    store.clear();
    for (const k of ['document', 'getComputedStyle', 'innerWidth', 'innerHeight']) saved[k] = g[k];
    battle = new El({ l: 0, t: 0, w: 430, h: 932 }, '#battle');
    arena = battle.add(new El({ l: 10, t: 97, w: 410, h: 609 }, '#arena-wrap'));
    timer = battle.add(new El({ l: 177, t: 59, w: 90, h: 31 }, '#timer'));
    timer.position = 'static';
    pause = battle.add(new El({ l: 389, t: 8, w: 40, h: 40 }, '#pause'));
    tools = arena.add(new El({ l: 172, t: 106, w: 239, h: 30 }, '.map-tools'));
    cam = tools.add(new El({ l: 333, t: 106, w: 48, h: 30 }, '#cam-toggle'));
    const ids: Record<string, El> = { battle, 'arena-wrap': arena };
    g.document = { getElementById: (id: string) => ids[id] ?? null, querySelector: () => null };
    g.getComputedStyle = (e: El) => ({ position: e.position });
    g.innerWidth = 430; g.innerHeight = 932;
  });
  afterEach(() => { for (const k of Object.keys(saved)) g[k] = saved[k]; });

  const centre = (e: El) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const layout = (extra: HudLayout): HudLayout => ({ ...defaultShare().portrait.controls, ...extra });

  it('a control at its natural spot is not moved at all (today\'s look)', () => {
    applyLayout(layout({}));
    expect(timer.props.has('translate')).toBe(false);
    expect(timer.classes.has('hud-moved')).toBe(false);
    expect(pause.props.has('translate')).toBe(false);
  });

  it('the timer moves to its place in the battle screen, scaled and faded; static elements are lifted over the arena', () => {
    applyLayout(layout({ timer: { x: 0.5, y: 0.5, scale: 1.5, opacity: 0.6 } }));
    const [x, y] = centre(timer);
    expect(x).toBeCloseTo(215, 1);
    expect(y).toBeCloseTo(466, 1);
    expect(timer.getBoundingClientRect().width).toBeCloseTo(135, 1);
    expect(timer.classes.has('hud-moved')).toBe(true);
    expect(timer.classes.has('hud-rel')).toBe(true);
    expect(timer.props.get('filter')).toBe('opacity(0.6)');
    // ...and reads back as the same place
    const cur = readCurrentLayout().timer;
    expect(cur.x).toBeCloseTo(0.5, 3); expect(cur.y).toBeCloseTo(0.5, 3); expect(cur.scale).toBe(1.5); expect(cur.opacity).toBe(0.6);
    // back to its natural spot: nothing left on it
    applyLayout(layout({}));
    expect(timer.props.has('translate') || timer.props.has('scale') || timer.props.has('filter')).toBe(false);
  });

  it('kept fully inside its box', () => {
    applyLayout(layout({ pause: { x: 1, y: 0, scale: 1, opacity: 1 } }));
    const r = pause.getBoundingClientRect();
    expect(r.right).toBeCloseTo(426, 1);
    expect(r.top).toBeCloseTo(4, 1);
  });

  it('portrait defaults: the view tools and CAM move down out from under the card; CAM stays on its spot in the row', () => {
    applyLayout(layout({}));
    expect(tools.classes.has('hud-moved')).toBe(true);
    expect(cam.classes.has('hud-moved')).toBe(true);
    const d = defaultShare().portrait.controls;
    const ar = arena.getBoundingClientRect();
    const [cx, cy] = centre(cam);
    expect((cx - ar.left) / 410).toBeCloseTo(d.cam.x, 3);
    expect((cy - ar.top) / 609).toBeCloseTo(d.cam.y, 3);
    // (the row's top-right corner where the defaults say)
    const tr = tools.getBoundingClientRect();
    expect((tr.right - ar.left) / 410).toBeCloseTo(d.maptools.x, 3);
    expect((tr.top - ar.top) / 609).toBeCloseTo(d.maptools.y, 3);
  });
});

