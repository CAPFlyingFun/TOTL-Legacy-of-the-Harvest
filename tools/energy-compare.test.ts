import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { Match } from '../src/sim/match';
import { CONFIG, TEAM } from '../src/sim/config';

/*
  v0.3.29 Phase 4B report: AI vs AI with Capture Energy ON vs OFF.
  Both sides drive their commander in Auto AND deploy equipment (same rules).
  Slow: only runs when asked:
    ENERGY=1 npx vitest run tools/energy-compare.test.ts
  Optional: SEEDS=20  OUT=/path/report.json
*/
const MOVING = new Set(['advance', 'roam', 'play', 'back', 'avoid', 'retreat']);

function game(capture: boolean, seed: number) {
  CONFIG.captureEnergy.on = capture;
  const m = new Match({ mode: 'auto', seed });
  m.autoDeploy[TEAM.ORANGE] = true; m.autoDeploy[TEAM.LETTUCE] = true; m.autoRetire[TEAM.ORANGE] = true;
  const stuck = [0, 0], prev = m.commanders.map(c => ({ x: c.entity.x, y: c.entity.y }));
  const dt = 1 / 30, slow = CONFIG.commander.speed * dt * 0.1;
  const t0 = performance.now();
  while (m.phase === 'running') {
    m.update(dt);
    m.commanders.forEach((c, k) => {
      const moved = Math.hypot(c.entity.x - prev[k].x, c.entity.y - prev[k].y);
      if (MOVING.has(c.ai.state) && !c.weapon.reloading && moved < slow) stuck[k] += dt;
      prev[k] = { x: c.entity.x, y: c.entity.y };
    });
  }
  const ms = performance.now() - t0;
  CONFIG.captureEnergy.on = true;
  const r = m.result!;
  return { seed, winner: r.winner, reason: r.reason, orange: r.orange, lettuce: r.lettuce, elapsed: r.elapsed, report: m.report, painted: { ...m.painted }, stuck, ms };
}

type G = ReturnType<typeof game>;
const KINDS = ['rapidGunTurret', 'cannon', 'shieldWall'];
const sumK = (gs: G[], pick: (g: G) => Record<number, Record<string, number>>, k: string) => gs.reduce((a, g) => a + (pick(g)[1][k] ?? 0) + (pick(g)[2][k] ?? 0), 0);
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

function summary(label: string, gs: G[]) {
  const n = gs.length, w = { orange: 0, lettuce: 0, draw: 0 };
  for (const g of gs) w[g.winner]++;
  const per = (x: number) => (x / n).toFixed(1);
  const lines = [
    `### Capture Energy ${label} (${n} matches, 7 min, both sides deploy)`,
    `wins 🍊 ${w.orange} · 🥬 ${w.lettuce} · draws ${w.draw}; overtime ${gs.filter(g => g.reason === 'overtime').length}/${n}`,
    `territory at the end: 🍊 ${avg(gs.map(g => g.orange)).toFixed(1)}% avg · margin ${avg(gs.map(g => Math.abs(g.orange - g.lettuce))).toFixed(1)} pts avg (min ${Math.min(...gs.map(g => g.orange)).toFixed(1)}%, max ${Math.max(...gs.map(g => g.orange)).toFixed(1)}%)`,
    `deployed per match: ` + KINDS.map(k => `${k} ${per(sumK(gs, g => g.report.deployed, k))}`).join(' · '),
    `destroyed per match: ` + KINDS.map(k => `${k} ${per(sumK(gs, g => g.report.destroyed, k))}`).join(' · '),
    `retired per match: ` + KINDS.map(k => `${k} ${per(sumK(gs, g => g.report.retired, k))}`).join(' · '),
    `energy per side per match: passive ${avg(gs.flatMap(g => [g.report.passive[1], g.report.passive[2]])).toFixed(1)} ϟ · capture ${avg(gs.flatMap(g => [g.report.capture[1], g.report.capture[2]])).toFixed(1)} ϟ`,
    `equipment damage per side per match: ${avg(gs.flatMap(g => [g.report.damage[1], g.report.damage[2]])).toFixed(0)}`,
    `tiles captured per side per match: ${avg(gs.flatMap(g => [g.painted[1], g.painted[2]])).toFixed(0)}`,
    `time stuck per commander per match: ${avg(gs.flatMap(g => g.stuck)).toFixed(1)} s (max ${Math.max(...gs.flatMap(g => g.stuck)).toFixed(1)} s)`,
    `sim cost: ${avg(gs.map(g => g.ms)).toFixed(0)} ms per 7-minute match (${(avg(gs.map(g => g.ms)) / (420 * 30) * 1000).toFixed(1)} µs per step)`
  ];
  return { lines, w, n };
}

it.runIf(!!process.env.ENERGY)('Capture Energy on vs off (AI vs AI)', () => {
  const seeds = Number(process.env.SEEDS || 12);
  const on: G[] = [], off: G[] = [];
  for (let s = 1; s <= seeds; s++) { on.push(game(true, s)); off.push(game(false, s)); }
  const a = summary('ON', on), b = summary('OFF', off);
  console.log([...a.lines, '', ...b.lines].join('\n'));
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ on, off }, null, 1));
}, 900_000);
