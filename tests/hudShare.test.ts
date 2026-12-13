// v0.3.100 Edit HUD: Export / Import, the bundled defaults (hudDefaults.json), and the vitals card's per-stat hiding.
import { describe, it, expect, beforeEach } from 'vitest';
import {
  HUD_CONTROLS, HUD_SHARE_FORMAT, HUD_SHARE_VERSION, VITALS_STAT_KEYS, buildShare, defaultShare, effectiveSet, limitsOf, loadLayouts,
  loadVitalsOptions, parseShare, sanitize, sanitizeShare, saveLayouts, saveShare, shareText, type HudShare, type VitalsStatKey
} from '../src/ui/hudLayout';
import defaultsJson from '../src/ui/hudDefaults.json';
import { HIDE_CLASS, statOfText, tagHidden } from '../src/ui/vitalsHide';
import { HeroineVitals } from '../src/vitals/heroineVitals';

// tiny in-memory localStorage for node
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: k => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); }, removeItem: k => { store.delete(k); },
  clear: () => store.clear(), key: () => null, length: 0
} as Storage;

describe('HUD defaults come from hudDefaults.json', () => {
  beforeEach(() => store.clear());

  it('the bundled file is a valid export of every control in both orientations', () => {
    const d = defaultShare();
    expect(d.format).toBe(HUD_SHARE_FORMAT);
    expect(d.version).toBe(HUD_SHARE_VERSION);
    // (checking it changes nothing: the file is already clean)
    expect(sanitizeShare(defaultsJson)).toEqual(d);
    for (const o of ['portrait', 'landscape'] as const) {
      expect(Object.keys(d[o].controls).sort()).toEqual(HUD_CONTROLS.map(c => c.id).sort());
      expect(d[o].controls).toEqual((defaultsJson as unknown as HudShare)[o].controls);
      // (v0.3.101 the owner's layout: the card's list, All, both units, nothing hidden)
      expect(d[o].vitals).toEqual({ style: 'list', shown: 'all', units: 'both', hidden: [] });
    }
    // v0.3.101 the owner's card: 70 % in both orientations
    expect(d.portrait.controls.vitals.scale).toBe(0.7);
    expect(d.landscape.controls.vitals.scale).toBe(0.7);
  });

  it('with nothing saved, each orientation is the defaults; a saved control is laid over them', () => {
    expect(effectiveSet('portrait')).toEqual(defaultShare().portrait);
    expect(effectiveSet('landscape')).toEqual(defaultShare().landscape);
    saveLayouts({ portrait: { fire: { x: 0.5, y: 0.5, scale: 1.2, opacity: 0.6 } } });
    const p = effectiveSet('portrait');
    expect(p.controls.fire).toEqual({ x: 0.5, y: 0.5, scale: 1.2, opacity: 0.6 });
    expect(p.controls.joystick).toEqual(defaultShare().portrait.controls.joystick);
    expect(effectiveSet('landscape')).toEqual(defaultShare().landscape);
  });

  it('the old Developer-menu choices move into the layout once (then Reset goes back to the file)', () => {
    store.set('tovl-vitals', JSON.stringify({ style: 'gauges', shown: 'all', units: 'metric' }));
    expect(effectiveSet('landscape').vitals).toEqual({ style: 'gauges', shown: 'all', units: 'metric', hidden: [] });
    expect(store.has('tovl-vitals')).toBe(false);
    expect(loadVitalsOptions('portrait')?.style).toBe('gauges');
  });
});

describe('Export / Import', () => {
  beforeEach(() => store.clear());

  const custom = (): HudShare => {
    const s = defaultShare();
    s.portrait.controls.joystick = { x: 0.2, y: 0.8, scale: 1.3, opacity: 0.7 };
    s.portrait.controls.vitals = { x: 0.05, y: 0.12, scale: 0.3, opacity: 0.9 };
    s.portrait.vitals = { style: 'gauges', shown: 'all', units: 'metric', hidden: ['fear', 'effort', 'chips'] };
    s.landscape.controls.supplies = { x: 0.6, y: 0.3, scale: 0.8, opacity: 0.5 };
    s.landscape.vitals = { style: 'list', shown: 'basics', units: 'imperial', hidden: ['heart'] };
    return s;
  };

  it('export → import round-trips both orientations exactly', () => {
    const s = custom();
    const text = shareText(buildShare({ portrait: s.portrait, landscape: s.landscape }, '0.3.100'));
    const back = parseShare(text);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.share.portrait).toEqual(s.portrait);
    expect(back.share.landscape).toEqual(s.landscape);
    expect(back.share.app).toBe('0.3.100');
    // ...and saved, it is what the game shows
    saveShare(back.share);
    expect(effectiveSet('portrait')).toEqual(s.portrait);
    expect(effectiveSet('landscape')).toEqual(s.landscape);
    expect(loadLayouts().landscape?.supplies).toEqual({ x: 0.6, y: 0.3, scale: 0.8, opacity: 0.5 });
  });

  it('rejects what is not a TOTL HUD layout', () => {
    for (const bad of ['', 'not json', '{"portrait": oops', '[]', '42', 'null', '{}', '{"format":"other","portrait":{}}', '{"version":99,"portrait":{}}', '{"landscape":"nope"}']) {
      const r = parseShare(bad);
      expect(r.ok, bad).toBe(false);
      if (!r.ok) expect(r.error.length).toBeGreaterThan(5);
    }
  });

  it('clamps numbers out of range, drops unknown controls and fills bad entries from the defaults', () => {
    const r = parseShare(JSON.stringify({
      format: 'totl-hud', version: 1,
      portrait: {
        controls: {
          joystick: { x: -3, y: 9, scale: 99, opacity: -1 },
          vitals: { x: 0.1, y: 0.1, scale: 0.01, opacity: 2 },
          fire: { x: 'left', y: 0.5, scale: 1, opacity: 1 },
          rocket: { x: 0.5, y: 0.5, scale: 1, opacity: 1 }
        },
        vitals: { style: 'fancy', shown: 'all', units: 'kelvin', hidden: ['fear', 'nope', 'fear', 7] }
      }
    }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const p = r.share.portrait, d = defaultShare();
    expect(p.controls.joystick).toEqual({ x: 0, y: 1, scale: 1.5, opacity: 0.2 });
    expect(p.controls.vitals).toEqual({ x: 0.1, y: 0.1, scale: 0.25, opacity: 1 });   // (the card goes down to 25 %)
    expect(p.controls.fire).toEqual(d.portrait.controls.fire);
    expect('rocket' in p.controls).toBe(false);
    expect(p.vitals).toEqual({ style: 'list', shown: 'all', units: 'both', hidden: ['fear'] });
    expect(r.share.landscape).toEqual(d.landscape);   // (left out: the defaults)
  });

  it('each control has its own size range: 60–150 % (25–150 % for the vitals card and OPEN SUPPLIES)', () => {
    expect(limitsOf('fire')).toEqual({ scaleMin: 0.6, scaleMax: 1.5 });
    expect(limitsOf('vitals')).toEqual({ scaleMin: 0.25, scaleMax: 1.5 });
    expect(limitsOf('supplies').scaleMin).toBe(0.25);
    expect(sanitize({ x: 0.5, y: 0.5, scale: 0.4, opacity: 1 }, 'vitals').scale).toBe(0.4);
    expect(sanitize({ x: 0.5, y: 0.5, scale: 0.4, opacity: 1 }, 'joystick').scale).toBe(0.6);
  });
});

/* ---- a small stand-in DOM, enough for GDM's VitalsPanel (src/vitals/vitalsPanel.ts) to build and draw ---- */
class FakeEl {
  children: FakeEl[] = [];
  parent: FakeEl | null = null;
  private text = '';
  private attrs = new Map<string, string>();
  hidden = false;
  style: Record<string, string> & { setProperty?: unknown } = {};
  constructor(readonly tagName: string, readonly isText = false) {}
  get className() { return this.attrs.get('class') ?? ''; }
  set className(v: string) { this.attrs.set('class', v); }
  get id() { return this.attrs.get('id') ?? ''; }
  set id(v: string) { this.attrs.set('id', v); }
  setAttribute(k: string, v: string) { this.attrs.set(k, v); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  get classList() {
    const get = () => this.className.split(/\s+/).filter(Boolean);
    return {
      contains: (c: string) => get().includes(c),
      add: (c: string) => { if (!get().includes(c)) this.className = [...get(), c].join(' '); },
      remove: (c: string) => { this.className = get().filter(x => x !== c).join(' '); },
      toggle: (c: string, on?: boolean) => { const has = get().includes(c), want = on ?? !has; if (want && !has) this.className = [...get(), c].join(' '); if (!want && has) this.className = get().filter(x => x !== c).join(' '); return want; }
    };
  }
  appendChild(c: FakeEl) { c.parent = this; this.children.push(c); return c; }
  append(...items: (FakeEl | string)[]) { for (const i of items) this.appendChild(typeof i === 'string' ? Object.assign(new FakeEl('#text', true), { textContent: i }) : i); }
  get textContent(): string { return this.isText ? this.text : this.text + this.children.map(c => c.textContent).join(''); }
  set textContent(v: string) { this.text = v; if (!this.isText) this.children = []; }
}
const fakeDocument = {
  head: new FakeEl('head'),
  getElementById: () => null,
  createElement: (t: string) => new FakeEl(t),
  createElementNS: (_ns: string, t: string) => new FakeEl(t)
};

describe('hidden stats are hidden (from outside GDM\'s panel)', () => {
  it('knows every stat by the emoji the panel writes', () => {
    expect(statOfText('❤️')).toBe('heart');
    expect(statOfText('🫁 14 br/min')).toBe('breaths');
    expect(statOfText('🏃‍♀️ 0.0 mph')).toBe('speed');
    expect(statOfText('⛑️')).toBe('health');
    expect(statOfText('⚡️')).toBe('stamina');
    for (const face of ['😄', '🙂', '😟', '😫']) expect(statOfText(face)).toBe('mood');
    expect(statOfText('🌡️')).toBe('temperature');
    expect(statOfText('')).toBeNull();
  });

  it('marks exactly the hidden stats\' rows, gauges and lines, in both styles, and shows them again', async () => {
    (globalThis as Record<string, unknown>).document = fakeDocument;
    (globalThis as Record<string, unknown>).HTMLElement = FakeEl;
    const { VitalsPanel } = await import('../src/vitals/vitalsPanel');
    const panel = new VitalsPanel();
    const root = panel.element as unknown as FakeEl;
    const reading = new HeroineVitals().reading;
    const all = (el: FakeEl, cls: string, out: FakeEl[] = []): FakeEl[] => { for (const c of el.children) { if (c.classList.contains(cls)) out.push(c); all(c, cls, out); } return out; };
    const off = (el: FakeEl) => el.classList.contains(HIDE_CLASS);
    const hidden = new Set<VitalsStatKey>(['heart', 'breaths', 'fear', 'mood', 'temperature', 'chips']);

    panel.setShown('all');
    // LIST
    panel.setStyle('list');
    panel.show(reading, { speed: 2, week: null, kick: false, winded: false });
    tagHidden(root, hidden);
    const rows = all(root, 'gd-vitals-row');
    expect(rows.length).toBe(3 + 11);
    for (const row of rows) {
      const k = statOfText(row.children[0].textContent)!;
      expect(VITALS_STAT_KEYS).toContain(k);
      expect(off(row), k).toBe(hidden.has(k));
    }
    expect(rows.filter(off).length).toBe(5);
    expect(off(all(root, 'gd-vitals-chips')[0])).toBe(true);

    // GAUGES (a new frame drawn: the panel redraws at most ten times a second)
    panel.setStyle('gauges');
    panel.show(reading, { speed: 2, week: null, kick: false, winded: false });
    tagHidden(root, hidden);
    const left = all(root, 'gd-vitals-left')[0].children;
    expect(left.map(off)).toEqual([true, true, false]);   // heart, breaths hidden; speed shown
    const mids = all(root, 'gd-vitals-mid'), svg = all(root, 'gd-vitals-gauges')[0].children[0];
    expect(mids.length).toBe(11);
    mids.forEach((mid, i) => {
      const k = statOfText(mid.children[0].textContent)!;
      expect(off(mid), k).toBe(hidden.has(k));
      expect(off(svg.children[2 * i]), k).toBe(hidden.has(k));
      expect(off(svg.children[2 * i + 1]), k).toBe(hidden.has(k));
    });
    expect(mids.filter(off).length).toBe(3);   // fear, mood, temperature

    // shown again
    tagHidden(root, new Set());
    expect(all(root, HIDE_CLASS).length).toBe(0);
    delete (globalThis as Record<string, unknown>).document;
    delete (globalThis as Record<string, unknown>).HTMLElement;
  });
});
