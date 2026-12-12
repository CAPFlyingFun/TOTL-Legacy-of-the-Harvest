import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { Match } from '../src/sim/match';
import { CONFIG, TEAM } from '../src/sim/config';
import { cellCenter } from '../src/sim/combat';
import { visual, VISUAL_DEFAULTS } from '../src/ui/visualSettings';
import { reportRows } from '../src/ui/battleReport';

/* ---- a tiny stand-in for the browser DOM (the overlay only needs a few things) ---- */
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
const project = (x: number, _h: number, y: number) => ({ x, y });
const run = (m: Match, sec: number) => { for (let i = 0; i < Math.round(sec * 30); i++) m.update(1 / 30); };
const fresh = () => { const m = new Match({ bot: false, seed: 3 }); m.points[1] = 20; m.points[2] = 20; return m; };
const ROW = 64;

function overlayFor(m: Match) {
  visual.hpBars = 'off';
  const o = new CombatOverlay(fakeEl() as unknown as HTMLElement);
  o.setMatch(m);
  /** Feed what the battlefield feeds each frame, then advance the overlay. */
  const frame = (dt: number) => {
    o.matchEvents(m.events); m.events.length = 0;
    o.equipEvents(m.equipment.events); m.equipment.events.length = 0;
    o.update(dt, project, 0, 0, 0);
  };
  return { o, frame };
}

describe('4B.4 slots: energy and capacity told apart', () => {
  it('3 Cannons + 2 Rapid Turrets = 8 slots but 5 pieces', () => {
    const m = fresh(); m.points[1] = 100; m.pointCap = 100;
    for (const [c, r] of [[2, 10], [6, 10], [10, 10]]) expect(m.equipment.place(TEAM.ORANGE, 'cannon', c, r)).not.toBeNull();
    for (const [c, r] of [[2, 20], [6, 20]]) expect(m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', c, r)).not.toBeNull();
    const s = m.snapshot();
    expect([s.slots, s.slotCap, s.deployed]).toEqual([8, 10, 5]);
  });

  it('not enough energy and not enough slots are different reasons', () => {
    const m = fresh();
    m.points[1] = 2;
    expect(m.equipment.placeError(TEAM.ORANGE, 'shieldWall', 10, 30)).toBe('Not enough energy (needs ϟ3)');
    m.points[1] = 100; m.pointCap = 100;
    for (let k = 0; k < 9; k++) m.equipment.place(TEAM.ORANGE, 'shieldWall', 2 + (k % 3) * 4, 10 + Math.floor(k / 3) * 3);
    expect(m.equipment.slotsUsed(TEAM.ORANGE)).toBe(9);
    expect(m.equipment.placeError(TEAM.ORANGE, 'cannon', 10, 40)).toBe('Not enough slots (needs 2, 1 free)');
    expect(m.equipment.placeError(TEAM.ORANGE, 'shieldWall', 10, 40)).toBeNull();
  });

  it('slot requirements come from the (dev-editable) equipment table', () => {
    const m = fresh();
    m.defs.cannon.slots = 3;
    expect(m.equipment.place(TEAM.ORANGE, 'cannon', 4, 10)!.slots).toBe(3);
  });
});

describe('4B.4 cumulative floating numbers (visual only)', () => {
  it('equipment damage adds up on ONE number per piece, from every attacker', () => {
    const m = fresh();
    const { o, frame } = overlayFor(m);
    const t = m.equipment.place(TEAM.LETTUCE, 'rapidGunTurret', 40, ROW)!;
    const a = m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 20, ROW)!;
    for (let k = 0; k < 4; k++) { m.equipment.damage(t.uid, 2, k % 2 ? a.uid : 0); frame(0.25); }
    expect(o.counterText(`d${t.uid}`)).toBe('−8');
    expect(o.created).toBe(1);
    // fades after linger (1 s) + fade (0.3 s) with no more hits, then a new sequence starts at zero
    frame(1.0); expect(o.counterText(`d${t.uid}`)).toBe('−8');
    frame(0.35); expect(o.counterText(`d${t.uid}`)).toBeNull();
    m.equipment.damage(t.uid, 2, 0); frame(0.1);
    expect(o.counterText(`d${t.uid}`)).toBe('−2');
  });

  it('shows the HP actually lost (no overkill); the final number stays where the piece was; DISABLED in orange', () => {
    const m = fresh();
    const { o, frame } = overlayFor(m);
    const w = m.equipment.place(TEAM.LETTUCE, 'shieldWall', 40, ROW, 0)!;
    m.equipment.damage(w.uid, 240, 0); frame(0.1);
    m.equipment.damage(w.uid, 30, 0); frame(0.1);           // only 10 HP were left
    expect(w.gone?.reason).toBe('destroyed');
    expect(o.counterText(`d${w.uid}`)).toBe('−250');
    expect(o.counterText(`x${w.uid}`)).toBe('DISABLED');
  });

  it('a cannon blast hitting several pieces gives each its own number', () => {
    const m = fresh();
    const { o, frame } = overlayFor(m);
    const c = m.equipment.place(TEAM.ORANGE, 'cannon', 18, ROW - 1)!;
    c.weapon!.ammo = 0; c.weapon!.reloadLeft = 99;
    const a = m.equipment.place(TEAM.LETTUCE, 'shieldWall', 38, ROW - 1, 0)!;
    const b = m.equipment.place(TEAM.LETTUCE, 'shieldWall', 38, ROW + 1, 0)!;
    const tc = m.tileCenter(m.grid.index(39, ROW));
    m.spawnShot(TEAM.ORANGE, c.x, c.y, tc.x - c.x, tc.y - c.y, m.defs.cannon, c.uid, Math.hypot(tc.x - c.x, tc.y - c.y));
    for (let i = 0; i < 30; i++) { m.update(1 / 30); frame(1 / 30); }
    expect(o.counterText(`d${a.uid}`)).toBe('−3');   // (v0.3.92: the cannon's effective ATK at ATK 1)
    expect(o.counterText(`d${b.uid}`)).toBe('−3');
  });

  it('Capture Energy: one number per source, only what was CREDITED (nothing at the cap)', () => {
    const m = fresh();
    const { o, frame } = overlayFor(m);
    const t = m.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 24, ROW)!;
    m.points[1] = 0;
    for (let i = 0; i < 45; i++) { m.update(1 / 30); frame(1 / 30); }
    const txt = o.counterText(`e${t.uid}`);
    expect(txt).toMatch(/^\+\d+\.\dϟ$/);
    expect(Number(txt!.slice(1, -1))).toBeCloseTo(t.st.energy, 1);
    // full energy pool: the turret still converts tiles but nothing is credited → no new number
    const m2 = fresh(); const ov = overlayFor(m2);
    const t2 = m2.equipment.place(TEAM.ORANGE, 'rapidGunTurret', 24, ROW)!;
    m2.points[1] = m2.pointCap;
    for (let i = 0; i < 45; i++) { m2.points[1] = m2.pointCap; m2.update(1 / 30); ov.frame(1 / 30); }
    expect(t2.st.tiles).toBeGreaterThan(0);
    expect(ov.o.counterText(`e${t2.uid}`)).toBeNull();
  });

  it("a character's Capture Energy follows that character", () => {
    const m = fresh();
    const { o, frame } = overlayFor(m);
    m.points[1] = 0;
    const p = cellCenter(25, ROW); m.commander.x = m.player.mover.x = p.x; m.commander.y = m.player.mover.y = p.y;
    m.fire(1, 0);
    for (let i = 0; i < 10; i++) { m.update(1 / 30); frame(1 / 30); }
    expect(o.counterText('c0')).toMatch(/^\+0\.\dϟ$/);
  });

  it('tile damage numbers are off by default; on, they add up per patch', () => {
    const m = fresh();
    m.setTileHp(TEAM.LETTUCE, 5, true);
    const { o, frame } = overlayFor(m);
    const p = cellCenter(25, ROW); m.commander.x = m.player.mover.x = p.x; m.commander.y = m.player.mover.y = p.y;
    m.fire(1, 0); for (let i = 0; i < 9; i++) { m.update(1 / 30); frame(1 / 30); }
    expect(o.active).toBe(0);                 // cracks only: nothing flipped, nothing credited, tile numbers off
    expect(o.counterText('c0')).toBeNull();
    visual.tiles = true;
    m.reload = 0; m.fire(1, 0); for (let i = 0; i < 9; i++) { m.update(1 / 30); frame(1 / 30); }
    m.reload = 0; m.fire(1, 0); for (let i = 0; i < 9; i++) { m.update(1 / 30); frame(1 / 30); }
    expect(o.counterText(`t${TEAM.ORANGE}:7,16`)).toBe('−2');
  });

  it('switches: damage numbers off → none; opponent off → their energy hidden', () => {
    const m = fresh();
    const { o, frame } = overlayFor(m);
    visual.damage = false;
    const t = m.equipment.place(TEAM.LETTUCE, 'rapidGunTurret', 40, ROW)!;
    m.equipment.damage(t.uid, 2, 0); frame(0.1);
    expect(o.counterText(`d${t.uid}`)).toBeNull();
    visual.opponent = false;
    m.events.push({ type: 'energy', team: TEAM.LETTUCE, amount: 0.3, src: t.uid, by: -1 }); frame(0.1);
    expect(o.counterText(`e${t.uid}`)).toBeNull();
  });

  it('reuses its text objects: hundreds of hits never grow the pool past its limit', () => {
    const m = fresh(); m.points[2] = 1000; m.pointCap = 1000; CONFIG.equipment.capacity = 60;
    try {
      const { o, frame } = overlayFor(m);
      const list = [];
      for (let k = 0; k < 40; k++) { const e = m.equipment.place(TEAM.LETTUCE, 'shieldWall', 31 + (k % 9) * 3, 4 + 8 + Math.floor(k / 9) * 3, 0); if (e) list.push(e); }
      for (let round = 0; round < 10; round++) { for (const e of list) m.equipment.damage(e.uid, 1, 0); frame(0.2); }
      expect(o.active + o.pooled).toBeLessThanOrEqual(48);
      for (let i = 0; i < 20; i++) frame(0.2);
      expect(o.active).toBe(0);
    } finally { CONFIG.equipment.capacity = 10; }
  });
});

describe('4B.4 equipment automation (independent of the control mode)', () => {
  it('both switches are OFF by default: your team never deploys by itself, even in Auto', () => {
    const m = new Match({ mode: 'auto', seed: 2 });
    expect([m.autoDeploy[TEAM.ORANGE], m.autoRetire[TEAM.ORANGE]]).toEqual([false, false]);
    run(m, 20);
    expect(m.equipment.list.filter(e => e.team === TEAM.ORANGE)).toHaveLength(0);
  });

  it('Manual character + AI deployment: the AI places equipment while you drive', () => {
    const m = new Match({ mode: 'manual', seed: 2 });
    m.autoDeploy[TEAM.ORANGE] = true;
    run(m, 20);
    expect(m.equipment.list.filter(e => e.team === TEAM.ORANGE).length).toBeGreaterThan(0);
    // your own retiring and deploying still work
    const first = m.equipment.list.find(e => e.team === TEAM.ORANGE)!;
    expect(m.equipment.retire(first.uid)).toBe(true);
    m.autoDeploy[TEAM.ORANGE] = false;     // so it doesn't refill the slot before we do
    m.points[1] = 20;
    let mine = null;
    for (let d = 0; d < 20 && !mine; d++) mine = m.equipment.place(TEAM.ORANGE, 'shieldWall', 2 + (d % 4) * 5, 96 - Math.floor(d / 4) * 4, 0);
    expect(mine).not.toBeNull();
  });

  it('a planned piece keeps its energy: the AI never spends it first', () => {
    const m = new Match({ mode: 'manual', seed: 2 });
    m.autoDeploy[TEAM.ORANGE] = true;
    m.reserved[TEAM.ORANGE] = { cost: 5, slots: 2 };          // you are planning a Cannon
    const after: number[] = [];
    const orig = m.equipment.place.bind(m.equipment);
    m.equipment.place = (t, k, c, r, rot = 0) => { const e = orig(t, k, c, r, rot); if (e && t === TEAM.ORANGE) after.push(m.points[t]); return e; };
    run(m, 40);
    expect(after.length).toBeGreaterThan(0);                  // it did deploy…
    for (const p of after) expect(p).toBeGreaterThanOrEqual(5 - 1e-9);   // …but always left the Cannon's 5 ϟ
    expect(m.equipment.slotsUsed(TEAM.ORANGE)).toBeLessThanOrEqual(CONFIG.equipment.capacity - 2);
  });

  it('v0.3.36: a pending piece keeps its slots — the AI only fits smaller ones in what is left', () => {
    const m = new Match({ mode: 'auto', seed: 2 });
    m.autoDeploy[TEAM.ORANGE] = true;
    const cap = CONFIG.equipment.capacity, placed: number[] = [];
    const orig = m.equipment.place.bind(m.equipment);
    m.equipment.place = (t, k, c, r, rot = 0) => { const e = orig(t, k, c, r, rot); if (e && t === TEAM.ORANGE) placed.push(m.defs[k].slots); return e; };
    // your pending piece needs every free slot → the AI places nothing
    m.reserved[TEAM.ORANGE] = { cost: 0, slots: cap };
    run(m, 20);
    expect(placed.length).toBe(0);
    // your pending 2-slot piece with 3 slots free → only 1-slot pieces from the AI
    m.reserved[TEAM.ORANGE] = { cost: 0, slots: cap - 1 };
    run(m, 20);
    for (const sl of placed) expect(sl).toBe(1);
    expect(m.equipment.slotsUsed(TEAM.ORANGE)).toBeLessThanOrEqual(1);
    // you cancel → it may use the slots again
    m.reserved[TEAM.ORANGE] = { cost: 0, slots: 0 };
    const before = placed.length;
    run(m, 30);
    expect(placed.length).toBeGreaterThan(before);
  });

  it('retirement on its own: idle equipment is retired, nothing new is placed', () => {
    const m = new Match({ mode: 'manual', seed: 2, bot: false });
    m.autoRetire[TEAM.ORANGE] = true;
    const w = m.equipment.place(TEAM.ORANGE, 'shieldWall', 4, 100, 0)!;   // far back: nobody ever shoots it
    run(m, 50);
    expect(w.gone?.reason).toBe('retired');
    expect(m.report.deployed[TEAM.ORANGE].rapidGunTurret ?? 0).toBe(0);
  });
});

describe('4B.4 Battle Report details', () => {
  it('energy credited + lost to the cap = energy generated; slots average ≤ peak ≤ capacity', () => {
    const m = new Match({ mode: 'auto', seed: 5 });
    m.autoDeploy[TEAM.ORANGE] = true;
    while (m.phase === 'running') m.update(1 / 30);
    const r = m.result!, rp = m.report;
    for (const t of [1, 2]) {
      const gen = rp.passiveGen[t] + rp.captureGen[t], got = rp.passive[t] + rp.capture[t];
      expect(gen).toBeGreaterThanOrEqual(got - 1e-6);
      expect(rp.slotTime[t] / r.elapsed).toBeLessThanOrEqual(rp.slotPeak[t] + 1e-9);
      expect(rp.slotPeak[t]).toBeLessThanOrEqual(CONFIG.equipment.capacity);
    }
    const rows = reportRows(m, r);
    expect(rows.map(x => x.label)).toEqual(['Tiles captured', 'Final territory', 'Passive energy earned', 'Capture Energy earned', 'Energy generated',
      'Energy lost to the cap', 'Equipment deployed', 'Equipment disabled', 'Equipment retired', 'Equipment damage dealt', 'Average slots occupied', 'Peak slots occupied']);
    expect(rows[0].orange).toBe(String(m.painted[1]));
  });
});
