/* v0.3.46 Option D indicators: detail tiers, identical bars per tier, stagger,
   safe areas, ring arc rules. Visual only — nothing here touches the game rules. */
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { Match } from '../src/sim/match';
import { TEAM } from '../src/sim/config';
import { Weapon } from '../src/sim/weapon';
import { visual, VISUAL_DEFAULTS } from '../src/ui/visualSettings';
import { nextTier, BAR, TierMemory } from '../src/render/indicatorDetail';
import { IndicatorRings, ammoRingColor, ammoRingProgress } from '../src/render/indicatorRings';

function fakeEl(): Record<string, unknown> {
  const el: Record<string, unknown> = {
    style: {}, hidden: false, textContent: '', className: '', innerHTML: '', children: [] as unknown[],
    setAttribute() { /* */ }, appendChild(c: unknown) { (el.children as unknown[]).push(c); return c; },
    classList: { toggle() { /* */ } }, querySelector: () => fakeEl(), firstElementChild: { style: {} }
  };
  return el;
}
beforeAll(() => { (globalThis as Record<string, unknown>).document = { createElement: () => fakeEl() }; });
afterEach(() => { Object.assign(visual, VISUAL_DEFAULTS); });
const { CombatOverlay } = await import('../src/render/combatOverlay');

const fresh = () => { const m = new Match({ bot: false, seed: 3 }); m.points[1] = 100; m.pointCap = 100; return m; };
/** a flat top-down "camera": 1 world unit = k px */
const cam = (k: number) => (x: number, _h: number, y: number) => ({ x: x * k, y: y * k });

describe('detail tiers (v0.3.46)', () => {
  it('go up and down at different sizes, so a bar never flickers at the edge', () => {
    expect(nextTier(0, 7.0)).toBe(0);
    expect(nextTier(0, 7.6)).toBe(1);
    expect(nextTier(1, 7.0)).toBe(1);   // still 1 between the two thresholds
    expect(nextTier(1, 6.4)).toBe(0);
    expect(nextTier(1, 17.2)).toBe(2);
    expect(nextTier(2, 16)).toBe(2);
    expect(nextTier(2, 14.9)).toBe(1);
    const mem = new TierMemory();
    const seq = [7.4, 7.6, 7.2, 7.4, 7.1, 7.3].map(px => mem.get('a', px));
    expect(seq).toEqual([0, 1, 1, 1, 1, 1]);
  });

  it('every bar in the same tier has the same size, whatever the piece', () => {
    const m = fresh();
    const a = m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 4, 20)!;
    const b = m.equipment.place(TEAM.ORANGE, 'cannon', 20, 20)!;
    const c = m.equipment.place(TEAM.ORANGE, 'shieldWall', 12, 30)!;
    const o = new CombatOverlay(fakeEl() as unknown as HTMLElement); o.setMatch(m);
    for (const [px, tier] of [[4, '0'], [12, '1'], [30, '2']] as const) {
      const ov = new CombatOverlay(fakeEl() as unknown as HTMLElement); ov.setMatch(m);
      ov.update(1 / 60, cam(2), 0, 0, 0, { tilePx: () => px });
      const s = [a, b, c].map(e => ov.barState(e.uid)!);
      expect(s.every(q => q.tier === tier)).toBe(true);
      expect(new Set(s.map(q => q.w)).size).toBe(1);
      expect(new Set(s.map(q => q.h)).size).toBe(1);
      expect(s[0].w).toBe(`${BAR[+tier].w.toFixed(1)}px`);
    }
    void o;
  });

  it('the % shows only in the close-up tier on Auto, everywhere readable on Always, never on Off', () => {
    const m = fresh(); const e = m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 4, 20)!;
    const at = (px: number) => { const ov = new CombatOverlay(fakeEl() as unknown as HTMLElement); ov.setMatch(m); ov.update(1 / 60, cam(2), 0, 0, 0, { tilePx: () => px }); return ov.barState(e.uid)!.pct; };
    expect([at(4), at(12), at(30)]).toEqual([false, false, true]);
    visual.hpPct = 'always'; expect([at(4), at(12), at(30)]).toEqual([false, true, true]);
    visual.hpPct = 'off'; expect([at(4), at(12), at(30)]).toEqual([false, false, false]);
  });
});

describe('bar placement (v0.3.46)', () => {
  it('sits above the WHOLE model (barrel included), not on it', () => {
    const m = fresh(); const e = m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 20, 40)!;
    const ov = new CombatOverlay(fakeEl() as unknown as HTMLElement); ov.setMatch(m);
    const k = 3, r = 21;   // the turret's barrel reaches ~21 units out
    ov.update(1 / 60, cam(k), 0, 0, 0, { tilePx: () => 30, bounds: () => ({ r, top: 32 }) });
    const st = ov.barState(e.uid)!;
    expect(st.y + parseFloat(st.h)).toBeLessThan((e.y - r) * k);   // bottom of the bar above the model's top edge
  });

  it('crowded bars are staggered instead of drawn on top of each other', () => {
    const m = fresh();
    const a = m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 20, 40)!;
    const b = m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 22, 40)!;   // right next to it
    const ov = new CombatOverlay(fakeEl() as unknown as HTMLElement); ov.setMatch(m);
    ov.update(1 / 60, cam(1), 0, 0, 0, { tilePx: () => 12, bounds: () => ({ r: 8, top: 30 }) });
    const sa = ov.barState(a.uid)!, sb = ov.barState(b.uid)!;
    expect([sa.level, sb.level].sort()).toEqual([0, 1]);
    expect(sa.hidden || sb.hidden).toBe(false);
  });

  it('the selected piece keeps the normal spot in a crowd', () => {
    const m = fresh();
    const a = m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 20, 40)!;
    const b = m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 22, 40)!;
    const ov = new CombatOverlay(fakeEl() as unknown as HTMLElement); ov.setMatch(m);
    ov.update(1 / 60, cam(1), 0, 0, 0, { tilePx: () => 12, bounds: () => ({ r: 8, top: 30 }) });
    ov.update(1 / 60, cam(1), 0, 0, b.uid, { tilePx: () => 12, bounds: () => ({ r: 8, top: 30 }) });
    for (let i = 0; i < 40; i++) ov.update(1 / 30, cam(1), 0, 0, b.uid, { tilePx: () => 12, bounds: () => ({ r: 8, top: 30 }) });
    expect(ov.barState(b.uid)!.level).toBe(0);
    expect(ov.barState(a.uid)!.level).toBe(1);
  });

  it('under the toolbar it moves just below its piece', () => {
    const m = fresh(); const e = m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 20, 40)!;
    const ov = new CombatOverlay(fakeEl() as unknown as HTMLElement); ov.setMatch(m);
    const top = (e.y - 8), safe = [{ x: 0, y: 0, w: 2000, h: top }];   // a toolbar band right above the model
    ov.update(1 / 60, cam(1), 0, 0, 0, { tilePx: () => 12, bounds: () => ({ r: 8, top: 30 }), safe });
    expect(ov.barState(e.uid)!.y).toBeGreaterThan(e.y + 8);
  });

  it('opponent bars follow the Opponent indicators switch', () => {
    const m = fresh(); m.points[2] = 100;
    const e = m.equipment.place(TEAM.LETTUCE, 'rapidGunTurret', 45, 20)!;
    const ov = new CombatOverlay(fakeEl() as unknown as HTMLElement); ov.setMatch(m);
    ov.update(1 / 60, cam(1), 0, 0, 0, { tilePx: () => 12 });
    expect(ov.barState(e.uid)).not.toBeNull();
    visual.oppIndicators = false;
    ov.update(1 / 60, cam(1), 0, 0, 0, { tilePx: () => 12 });
    expect(ov.barState(e.uid)).toBeNull();
  });
});

describe('ammo / reload ring (v0.3.46)', () => {
  it('full = whole circle, shrinks as it shoots, then fills clockwise from empty while reloading', () => {
    const w = new Weapon('rapidGun');
    expect(ammoRingProgress(w)).toEqual({ progress: 1, reloading: false });
    const seen: number[] = [];
    let guard = 0;
    while (!w.reloading && guard++ < 500) { w.cooldown = 0; if (w.canFire()) w.consume(false, false, () => 0.5); w.tick(0); seen.push(ammoRingProgress(w).progress); }
    for (let i = 1; i < seen.length - 1; i++) expect(seen[i]).toBeLessThanOrEqual(seen[i - 1]);   // only ever shrinks
    expect(w.reloading).toBe(true);
    const r0 = ammoRingProgress(w);
    expect(r0.reloading).toBe(true); expect(r0.progress).toBeLessThan(0.05);   // starts empty
    let last = r0.progress;
    while (w.reloading) { w.tick(0.1); const r = ammoRingProgress(w); if (r.reloading) { expect(r.progress).toBeGreaterThanOrEqual(last); last = r.progress; } }
    expect(ammoRingProgress(w)).toEqual({ progress: 1, reloading: false });   // full again
  });

  it('colours: cyan, yellow at a third, red at a sixth, amber while reloading', () => {
    expect(ammoRingColor(1, false)).toBe(0x5fe8ff);
    expect(ammoRingColor(0.33, false)).toBe(0xffe14a);
    expect(ammoRingColor(0.16, false)).toBe(0xff4436);
    expect(ammoRingColor(0.5, true)).toBe(0xffb94a);
  });

  it('one instanced draw for all rings; the band is set in screen px, capped when zoomed right in', () => {
    const R = new IndicatorRings();
    R.begin();
    R.add({ x: 0, y: 0, h: 0, r: 13, progress: 0.5, color: 0x5fe8ff, strokePx: 3.2, pxPerUnit: 0.3 });
    R.add({ x: 0, y: 0, h: 14, r: 22, progress: 1, color: 0x5fe8ff, strokePx: 3.2, pxPerUnit: 8 });
    R.end();
    expect(R.mesh.count).toBe(2);
    expect(R.progressOf(0)).toBe(0.5);
    const inner = R.mesh.geometry.getAttribute('aInner');
    expect(inner.getX(0)).toBeCloseTo(1 - 13 * 0.45 / 13, 3);   // far away: capped at 45 % of the radius
    expect(inner.getX(1)).toBeCloseTo(1 - (3.2 / 8) / 22, 3);   // close: exactly 3.2 px wide
    expect((R.mesh.material as import('three').Material).depthTest).toBe(true);                // hidden behind models in front of it
  });
});
