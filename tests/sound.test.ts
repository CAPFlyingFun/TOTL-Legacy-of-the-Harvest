/* v0.3.72 the match's sounds: which sound each event makes, quieter further away, never a wall of noise. */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { hearMatch, distanceLevel, type Listener } from '../src/audio/matchSounds';
import { SoundGate, SOUNDS, type SoundId } from '../src/audio/sound';
import { Match } from '../src/sim/match';
import { CONFIG, TEAM } from '../src/sim/config';

const T = CONFIG.grid.tile;
const me = (kinds: Record<number, string> = {}): Listener => ({ x: 0, y: 0, team: 1, index: 0, tile: T, kindOf: (u) => kinds[u] });
const shot = (o: object) => ({ type: 'shot' as const, team: 1 as const, x: 0, y: 0, dx: 0, dy: -1, ...o });
const impact = (o: object) => ({ type: 'impact' as const, x: 0, y: 0, col: 0, row: 0, team: 1 as const, flipped: 0, hitEquip: 0, src: 0, splash: 0, damage: 0, by: 0, cracked: 0, ...o });

describe('what the match sounds like', () => {
  it('your shot is full, the opponent’s quieter; units by kind', () => {
    const h = hearMatch([shot({ src: 0, by: 0 }), shot({ src: 0, by: 1, team: 2 }), shot({ src: 5 }), shot({ src: 6 })], [], me({ 5: 'rapidGunTurret', 6: 'cannon' }));
    expect(h.map(x => x.id)).toEqual(['rapid-gun-shot', 'rapid-gun-shot', 'turret-shot', 'cannon-shot']);
    expect(h[0].level).toBe(1);
    expect(h[1].level).toBeLessThan(0.7);
  });
  it('your paint flipping tiles chimes; theirs taking yours swooshes; a splat otherwise; a cannon shell its own', () => {
    const ids = hearMatch([impact({ stolen: 2, flipped: 3 }), impact({ flipped: 2 }), impact({}), impact({ team: 2, flipped: 4, stolen: 4 }), impact({ team: 2 }), impact({ splash: 2 })], [], me()).map(x => x.id);
    expect(ids).toEqual(['tile-capture', 'tile-capture', 'paint-splat', 'tile-steal', 'paint-splat', 'cannon-impact']);
  });
  it('a shield wall: up when placed, its own hit sound (no splat on top)', () => {
    const wall = { kind: 'shieldWall', x: 0, y: 0 } as never;
    const ids = hearMatch([impact({ hitEquip: 9 })], [{ type: 'deployed', e: wall }, { type: 'hit', e: wall, amount: 2 }], me({ 9: 'shieldWall' })).map(x => x.id);
    expect(ids).toEqual(['shield-wall-up', 'shield-hit']);
  });
  it('destroyed units break apart; retired ones (the AI tidying up) make no crash', () => {
    const gone = (reason: string) => ({ type: 'down' as const, e: { kind: 'cannon', x: 0, y: 0, gone: { reason, t: 0 } } as never });
    expect(hearMatch([], [gone('destroyed'), gone('retired')], me()).map(x => x.id)).toEqual(['unit-destroyed']);
  });
  it('further is quieter: full within 8 tiles, never below 12 %', () => {
    expect(distanceLevel(5 * T, 0, T)).toBe(1);
    expect(distanceLevel(30 * T, 0, T)).toBeLessThan(0.6);
    expect(distanceLevel(200 * T, 0, T)).toBe(0.12);
  });
});

describe('never a wall of noise', () => {
  it('each sound keeps its spacing and its most-at-once', () => {
    const g = new SoundGate();
    let n = 0;
    for (let t = 0; t < 0.55; t += 0.01) if (g.take('paint-splat', t, 0.6)) n++;   // (all still sounding: 0.6 s each)
    expect(n).toBeLessThanOrEqual(SOUNDS['paint-splat'].most);   // 4 at once at most, however many shots land
    expect(g.take('go-horn', 0, 1.5)).toBe(true);
    expect(g.take('go-horn', 0.5, 1.5)).toBe(false);
  });
});

describe('the sound files', () => {
  it('every sound the game plays has its file, and its entry in the ElevenLabs list', () => {
    const list = JSON.parse(readFileSync('sounds/sfx-list.json', 'utf8')) as { sounds: { id: string }[] };
    const listed = new Set(list.sounds.map(s => s.id));
    for (const id of Object.keys(SOUNDS) as SoundId[]) {
      expect(listed.has(id), id).toBe(true);
      expect(existsSync(`public/audio/sfx/${id}.mp3`), id).toBe(true);
    }
  });
});

describe('the match tells which tiles were taken from the other team', () => {
  it('a real match: some impacts take enemy tiles (stolen), and every shot says who fired it', () => {
    const m = new Match({ bot: true, seed: 3 });
    let stolen = 0, shots = 0, said = 0;
    for (let i = 0; i < 60 * 40; i++) {
      m.update(1 / 60);
      for (const ev of m.events) {
        if (ev.type === 'impact') stolen += ev.stolen ?? 0;
        if (ev.type === 'shot') { shots++; if (ev.src !== undefined && ev.by !== undefined) said++; }
      }
      m.events.length = 0; m.equipment.events.length = 0;
      if (m.phase !== 'running') break;
    }
    expect(shots).toBeGreaterThan(0);
    expect(said).toBe(shots);
    expect(stolen).toBeGreaterThan(0);
    void TEAM;
  });
});
