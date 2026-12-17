import { describe, it, expect } from 'vitest';
import { Match } from '../src/sim/match';
import { TEAM } from '../src/sim/config';
import { snapshot, restore } from '../src/sim/snapshot';
import { Progression, opponentLoadout } from '../src/progression/progression';

/** v0.3.45: a match saved mid-way carries on EXACTLY as if it had never stopped. */
const run = (m: Match, sec: number) => { for (let i = 0; i < Math.round(sec * 30); i++) m.update(1 / 30); };
const mem = () => { let v: string | null = null; return { get: () => v, set: (x: string) => { v = x; } }; };

/** Everything that matters about where a match stands. */
function state(m: Match) {
  let h = 0;
  for (let i = 0; i < m.grid.size; i++) h = (h * 31 + m.grid.owner[i] * 7 + m.grid.hpC[i]) | 0;
  return {
    tiles: h, time: m.timeLeft.toFixed(4), ticks: m.ticks,
    points: [m.points[1].toFixed(4), m.points[2].toFixed(4)],
    me: [m.commander.x.toFixed(3), m.commander.y.toFixed(3)],
    bot: m.bot ? [m.bot.entity.x.toFixed(3), m.bot.entity.y.toFixed(3)] : null,
    gear: m.equipment.list.map(e => `${e.team}:${e.kind}@${e.col},${e.row} hp${e.hp.toFixed(2)} ${e.facing.toFixed(3)}`).join('|'),
    shots: m.projectiles.length, rng: m.rngState.a
  };
}

function busyMatch(mode: 'auto' | 'semi' = 'auto') {
  const p = new Progression(mem());
  p.devSetUnitSlots(3); p.toggleLoadout('cannon');
  const m = new Match({ seed: 11, mode, duration: 180, loadouts: { [TEAM.ORANGE]: p.lockLoadout(), [TEAM.LETTUCE]: opponentLoadout(undefined, 3) } });
  run(m, 40);            // a real fight: units out, shots in the air, both AIs busy
  return m;
}

describe('saving a match (v0.3.45)', () => {
  it('a saved and loaded match carries on exactly like the original', () => {
    const a = busyMatch();
    expect(a.equipment.list.length).toBeGreaterThan(2);
    const b = restore<Match>(snapshot(a));
    expect(state(b)).toEqual(state(a));             // the same moment
    run(a, 25); run(b, 25);
    expect(state(b)).toEqual(state(a));             // and the same future
  });

  it('works for Semi-Auto too (you drive, the AI aims)', () => {
    const a = busyMatch('semi');
    a.moveX = 1;
    const b = restore<Match>(snapshot(a));
    run(a, 10); run(b, 10);
    expect(state(b)).toEqual(state(a));
  });

  it('shared links come back as the same object (no copies)', () => {
    const b = restore<Match>(snapshot(busyMatch()));
    expect(b.player.entity).toBe(b.commander);
    expect(b.entities).toContain(b.commander);
    const e = b.equipment.list[0];
    expect(b.equipment.get(e.uid)).toBe(e);
    expect((b.equipment as unknown as { m: Match }).m).toBe(b);
  });

  it('the loaded match can still end and tell the game', () => {
    const b = restore<Match>(snapshot(busyMatch()));
    let ended = false;
    b.onEnd(() => { ended = true; });
    run(b, 200);
    expect(b.phase).toBe('ended');
    expect(ended).toBe(true);
  });

  it('the save is a reasonable size for the phone', () => {
    const s = snapshot(busyMatch());
    expect(s.length).toBeLessThan(600_000);
  });

  it('a class that isn\'t registered can\'t be silently lost', () => {
    class Mystery { x = 1; }
    expect(() => snapshot({ a: new Mystery() })).toThrow(/isn't registered/);
  });
});
