import { describe, it, expect, beforeEach } from 'vitest';
import { HUD_CONTROLS, loadLayouts, saveLayouts, sanitize } from '../src/ui/hudLayout';

// tiny in-memory localStorage for node
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: k => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); }, removeItem: k => { store.delete(k); },
  clear: () => store.clear(), key: () => null, length: 0
} as Storage;

describe('HUD layout storage', () => {
  beforeEach(() => store.clear());

  it('v0.3.101 every battle HUD element is customizable; adding more is one line', () => {
    expect(HUD_CONTROLS.map(c => c.id)).toEqual(['joystick', 'fire', 'vitals', 'supplies', 'score', 'pause', 'mission', 'timer', 'modechip',
      'maptools', 'cam', 'dev', 'ammo', 'tower', 'switch', 'energy', 'deck', 'buttons', 'status']);
  });

  it('keeps size within 60–150% and opacity within 20–100%, positions 0..1', () => {
    expect(sanitize({ x: -1, y: 2, scale: 3, opacity: 0 })).toEqual({ x: 0, y: 1, scale: 1.5, opacity: 0.2 });
    expect(sanitize({ x: 0.4, y: 0.6, scale: 0.1, opacity: 5 })).toEqual({ x: 0.4, y: 0.6, scale: 0.6, opacity: 1 });
  });

  it('portrait and landscape are saved separately and proportionally', () => {
    saveLayouts({
      portrait: { joystick: { x: 0.2, y: 0.85, scale: 1.2, opacity: 0.8 } },
      landscape: { fire: { x: 0.9, y: 0.7, scale: 0.8, opacity: 0.5 } }
    });
    const l = loadLayouts();
    expect(l.portrait).toEqual({ joystick: { x: 0.2, y: 0.85, scale: 1.2, opacity: 0.8 } });
    expect(l.landscape).toEqual({ fire: { x: 0.9, y: 0.7, scale: 0.8, opacity: 0.5 } });
  });

  it('reset (empty) removes the saved layout; bad data is ignored', () => {
    saveLayouts({ portrait: { ammo: { x: 0.5, y: 0.9, scale: 1, opacity: 1 } } });
    saveLayouts({});
    expect(store.has('tovl-hud-layout')).toBe(false);
    store.set('tovl-hud-layout', '{"portrait":{"fire":{"x":"oops"}},"landscape":5}');
    expect(loadLayouts()).toEqual({});
    store.set('tovl-hud-layout', 'not json');
    expect(loadLayouts()).toEqual({});
  });
});
