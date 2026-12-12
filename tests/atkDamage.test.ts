/* v0.3.92 (Joshua): a hit on ENEMY equipment takes the shot's EFFECTIVE ATK in HP — the weapon's base ATK plus the
 * team's ATK upgrades — the same number that paints. Both teams, characters, deployed units, the tower's launcher;
 * people never hurt; friendly gear never hurt; a blast hurts each piece once. */
import { describe, it, expect } from 'vitest';
import { Match } from '../src/sim/match';
import { TEAM, type TeamId } from '../src/sim/config';
import { cellCenter } from '../src/sim/combat';

const run = (m: Match, sec: number) => { for (let i = 0; i < Math.round(sec * 30); i++) m.update(1 / 30); };
const ROW = 64;
const fresh = (atk: number, team: TeamId) => {
  const m = new Match({ bot: false, seed: 3 });
  m.points[TEAM.ORANGE] = 20; m.points[TEAM.LETTUCE] = 20;
  m.stats[team].atk = atk;
  for (let r = ROW - 3; r <= ROW + 3; r++) for (let c = 10; c <= 50; c++) m.grid.setCell(c, r, team, 1);   // its own ground: nothing soaks the shot up
  return m;
};
const other = (t: TeamId): TeamId => (t === TEAM.ORANGE ? TEAM.LETTUCE : TEAM.ORANGE);
/** a shield wall (rot 1: 1 x 3 down; rot 0: 3 x 1 across) on its own team's ground */
const wallAt = (m: Match, team: TeamId, col: number, row: number, rot: number) => {
  const [w, h] = rot ? [1, 3] : [3, 1];
  for (let r = row; r < row + h; r++) for (let c = col; c < col + w; c++) m.grid.setCell(c, r, team, 1);
  m.points[team] = 20;
  const e = m.equipment.place(team, 'shieldWall', col, row, rot);
  if (!e) throw new Error('could not place');
  return e;
};

describe('equipment damage = effective ATK', () => {
  for (const team of [TEAM.ORANGE, TEAM.LETTUCE] as TeamId[]) {
    for (let atk = 1; atk <= 10; atk++) {
      it(`${team === TEAM.ORANGE ? 'Orange' : 'Lettuce'} character's Rapid Gun at ATK ${atk}: ${atk} HP a hit`, () => {
        const m = fresh(atk, team);
        const wall = wallAt(m, other(team), 34, ROW - 1, 1);   // 1 x 3 across the row
        const from = cellCenter(24, ROW), to = cellCenter(34, ROW);
        m.spawnShot(team, from.x, from.y, to.x - from.x, to.y - from.y, m.defs.rapidGun, 0, 0, 0);
        run(m, 0.6);
        expect(wall.maxHp - wall.hp).toBe(m.shotAtk(team, m.defs.rapidGun));
        expect(wall.maxHp - wall.hp).toBe(atk);
      });
    }
  }

  it('deployed units and the tower launcher use their own base ATK plus the upgrades', () => {
    for (const [weapon, base] of [['rapidGunTurret', 1], ['towerLauncher', 1]] as const) {
      for (const atk of [1, 5, 10]) {
        const m = fresh(atk, TEAM.ORANGE);
        const wall = wallAt(m, TEAM.LETTUCE, 34, ROW - 1, 1);
        const from = cellCenter(24, ROW), to = cellCenter(34, ROW), w = m.defs[weapon];
        m.spawnShot(TEAM.ORANGE, from.x, from.y, to.x - from.x, to.y - from.y, w, 0, Math.hypot(to.x - from.x, to.y - from.y), -1);
        run(m, 0.6);
        expect(wall.maxHp - wall.hp).toBe(base + atk - 1);
      }
    }
  });

  it('a cannon blast hurts each enemy piece in it once (its effective ATK), never friendly gear', () => {
    for (const atk of [1, 4, 10]) {
      const m = fresh(atk, TEAM.ORANGE);
      const a = wallAt(m, TEAM.LETTUCE, 38, ROW - 1, 0);
      const b = wallAt(m, TEAM.LETTUCE, 38, ROW + 1, 0);
      const mine = wallAt(m, TEAM.ORANGE, 38, ROW, 0);
      const from = cellCenter(18, ROW), t = m.tileCenter(m.grid.index(39, ROW));
      m.spawnShot(TEAM.ORANGE, from.x, from.y, t.x - from.x, t.y - from.y, m.defs.cannon, 0, Math.hypot(t.x - from.x, t.y - from.y), -1);
      run(m, 1);
      const dmg = m.shotAtk(TEAM.ORANGE, m.defs.cannon);
      expect(a.maxHp - a.hp).toBe(dmg);
      expect(b.maxHp - b.hp).toBe(dmg);
      expect(mine.hp).toBe(mine.maxHp);
    }
  });

  it('people are never hurt, whatever the ATK', () => {
    const m = new Match({ seed: 5 });
    m.stats[TEAM.ORANGE].atk = 10;
    const bot = m.bot!; bot.control = 'manual';
    const b = cellCenter(27, ROW); bot.entity.x = bot.mover.x = b.x; bot.entity.y = bot.mover.y = b.y;
    const p = cellCenter(22, ROW); m.commander.x = m.player.mover.x = p.x; m.commander.y = m.player.mover.y = p.y;
    m.fire(1, 0); run(m, 0.5);
    expect(bot.entity.hp).toBeUndefined();
  });
});
