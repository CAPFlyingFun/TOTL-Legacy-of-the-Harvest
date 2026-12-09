/* Opt-in: compares AI vs AI with tactical avoidance ON and OFF (v0.3.25).
   TOURNAMENT=1 npx vitest run tools/avoidance-compare.test.ts
   Same seeds, same weapon / movement rules for both teams; only avoidOn changes. */
import { it } from 'vitest';
import { Match } from '../src/sim/match';
import { CONFIG } from '../src/sim/config';
import { TUNING } from '../src/sim/tuning';
import { WEAPONS, WEAPON_DEFAULTS, TEAM } from '../src/sim/config';
import { cellCenter } from '../src/sim/combat';

const SEEDS = Number(process.env.SEEDS || 10);
/** LEGACY=1: the v0.3.24 weapon (3x3 splash, 0.5 s with jitter, 30 balls) to see avoidance when the front moves. */
const LEGACY = !!process.env.LEGACY;
/** CLOSE=1: every 60 s, put both commanders 6 tiles apart on their own side of the front. */
const CLOSE = !!process.env.CLOSE;

function bringTogether(m: Match) {
  // find a row where orange and lettuce meet, put each commander 3 tiles back on its own colour
  const g = m.grid, row = 20 + Math.floor(m.rand() * (g.rows - 40));
  for (let col = 1; col < g.cols - 1; col++) {
    if (g.ownerAt(col, row) === TEAM.ORANGE && g.ownerAt(col + 1, row) === TEAM.LETTUCE) {
      const a = cellCenter(col - 3, row), b = cellCenter(col + 4, row);
      if (g.ownerAt(col - 3, row) !== TEAM.ORANGE || g.ownerAt(col + 4, row) !== TEAM.LETTUCE) return;
      const [o, l] = m.commanders;
      o.entity.x = o.mover.x = a.x; o.entity.y = o.mover.y = a.y;
      l.entity.x = l.mover.x = b.x; l.entity.y = l.mover.y = b.y;
      return;
    }
  }
}

function play(seed: number) {
  const m = new Match({ mode: 'auto', seed });
  const T = CONFIG.grid.tile, cs = m.commanders, dt = 1 / 30;
  let sepSum = 0, n = 0, near = 0, near25 = 0;
  const shots = cs.map(() => 0), prevAmmo = cs.map(c => c.weapon.ammo);
  const stuck = cs.map(() => 0), rev = cs.map(() => 0);
  const last = cs.map(c => ({ x: c.entity.x, y: c.entity.y, dx: 0, dy: 0 }));
  // coverage: 8x8-tile zones of the map where any tile changed colour
  const Z = 8, zc = Math.ceil(m.grid.cols / Z), zones = new Set<number>(), before = m.grid.owner.slice();
  while (m.phase === 'running') {
    if (CLOSE && m.ticks % (30 * 60) === 30 * 20) bringTogether(m);
    m.update(dt);
    const a = cs[0].entity, b = cs[1].entity, d = Math.hypot(a.x - b.x, a.y - b.y) / T;
    sepSum += d; n++; if (d < 12) near += dt; if (d < 25) near25 += dt;
    cs.forEach((c, k) => {
      if (c.weapon.ammo < prevAmmo[k]) shots[k] += prevAmmo[k] - c.weapon.ammo;
      prevAmmo[k] = c.weapon.ammo;
      const e = c.entity, L = last[k], dx = e.x - L.x, dy = e.y - L.y, dd = Math.hypot(dx, dy);
      // stuck: wants to walk (or is trapped) but barely moves
      const wants = Math.hypot(c.moveX, c.moveY) > 0.3 || Math.hypot(c.ai.state === 'hold' ? 0 : 1, 0) > 0 && c.ai.state !== 'hold';
      if (c.mover.trapped || (wants && dd < 0.2)) stuck[k] += dt;
      if (dd > 0.5) { if (L.dx * dx + L.dy * dy < -0.5 * Math.hypot(L.dx, L.dy) * dd) rev[k]++; L.dx = dx; L.dy = dy; }
      L.x = e.x; L.y = e.y;
    });
    if (m.ticks % 15 === 0) for (let i = 0; i < m.grid.size; i++) if (m.grid.owner[i] !== before[i]) { const col = i % m.grid.cols, row = (i / m.grid.cols) | 0; zones.add(((row / Z) | 0) * zc + ((col / Z) | 0)); before[i] = m.grid.owner[i]; }
  }
  const r = m.result!, zoneTotal = zc * Math.ceil(m.grid.rows / Z);
  return {
    sep: sepSum / n, near, near25, cover: zones.size / zoneTotal * 100,
    eff: (m.painted[1] + m.painted[2]) / Math.max(1, shots[0] + shots[1]),
    stuck: (stuck[0] + stuck[1]) / 2, rev: (rev[0] + rev[1]) / 2,
    o: r.orange, l: r.lettuce, winner: r.winner, contested: m.painted[1] + m.painted[2]
  };
}

function suite(on: boolean) {
  TUNING.avoidOn = on ? 1 : 0;
  if (process.env.AVOID_START) TUNING.avoidStart = Number(process.env.AVOID_START);
  if (process.env.AVOID_UNTIL) TUNING.avoidUntil = Number(process.env.AVOID_UNTIL);
  const rows = [] as ReturnType<typeof play>[];
  for (let s = 1; s <= SEEDS; s++) rows.push(play(s));
  const avg = (f: (r: ReturnType<typeof play>) => number) => rows.reduce((a, r) => a + f(r), 0) / rows.length;
  const w = { orange: 0, lettuce: 0, draw: 0 }; rows.forEach(r => w[r.winner]++);
  return {
    'avg separation (tiles)': avg(r => r.sep).toFixed(1),
    'time within 12 tiles (s/match)': avg(r => r.near).toFixed(0),
    'time within 25 tiles (s/match)': avg(r => r.near25).toFixed(0),
    'battlefield coverage (% of 8x8 zones painted)': avg(r => r.cover).toFixed(0),
    'tiles captured per match': avg(r => r.contested).toFixed(0),
    'painting efficiency (tiles per shot)': avg(r => r.eff).toFixed(2),
    'stuck (s per commander)': avg(r => r.stuck).toFixed(0),
    'direction reversals (per commander)': avg(r => r.rev).toFixed(0),
    'final score range (orange %)': `${Math.min(...rows.map(r => r.o)).toFixed(1)}–${Math.max(...rows.map(r => r.o)).toFixed(1)}`,
    'wins': JSON.stringify(w)
  };
}

it.runIf(!!process.env.TOURNAMENT)('avoidance on vs off', () => {
  const saved = TUNING.avoidOn, s0 = TUNING.avoidStart, s1 = TUNING.avoidUntil;
  if (LEGACY) Object.assign(WEAPONS.rapidGun, { magazine: 30, fireInterval: 0.5, fireIntervalAtBase: 0.3, fireJitter: 0.5, splash: 1 });
  try {
    const off = suite(false), on = suite(true);
    const out = [`AVOIDANCE (start ${TUNING.avoidStart} / until ${TUNING.avoidUntil} tiles) OFF vs ON (` + SEEDS + ' AI vs AI matches each, same seeds' + (LEGACY ? ', OLD v0.3.24 splash weapon' : ', Rapid Gun') + (CLOSE ? ', commanders put 7 tiles apart every minute' : '') + ')'];
    for (const k of Object.keys(on)) out.push(`  ${k.padEnd(46)} ${String((off as Record<string, string>)[k]).padEnd(14)} ${(on as Record<string, string>)[k]}`);
    console.log(out.join('\n'));
  } finally { TUNING.avoidOn = saved; TUNING.avoidStart = s0; TUNING.avoidUntil = s1; WEAPONS.rapidGun = { ...WEAPON_DEFAULTS.rapidGun }; }
}, 1800000);
